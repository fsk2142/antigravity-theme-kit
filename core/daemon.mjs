#!/usr/bin/env node
/**
 * Antigravity Theme Kit — 轻量通用 CDP 注入、主题扫描与热重载守护进程 (v1.0.0)
 *
 * 自动扫描 themes/<id>/theme.json（及可选 extras.css / extras.js），
 * 打包下发至 Antigravity 主窗口与 Swarm 帧，同时提供本地回环统计与实时遥测接口：
 *   - GET http://127.0.0.1:18765/atk-stats?days=30  （离线 SQLite 用量统计，60s 内存缓存）
 *   - GET http://127.0.0.1:18765/atk-live           （当前活跃会话实时速度/上下文/缓存率，2s 微缓存）
 *   - GET http://127.0.0.1:18765/health             （健康检查）
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { execFile, execFileSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { collectAntigravityStats, collectLiveTelemetry } from './stats-reader.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const THEMES_DIR = path.join(ROOT_DIR, 'themes');
const PID_FILE = path.join(ROOT_DIR, 'daemon.pid');
const LOG_FILE = path.join(ROOT_DIR, 'daemon.log');

const VERSION = '1.1.1';
const DEFAULT_PORTS = [9222, 9223, 9229, 9333];
const POLL_INTERVAL_MS = 3500;
const IDLE_POLL_INTERVAL_MS = 500;
const POST_INJECT_VERIFY_MS = 8000;
const PROC_SCAN_INTERVAL_MS = 300000;
const NO_CDP_PROC_SCAN_INTERVAL_MS = 12000;
const LNK_BACKUP_FILE = path.join(ROOT_DIR, '.lnk-backups.json');
const UPGRADE_STATE_FILE = path.join(ROOT_DIR, '.upgrade-state.json');
const UPGRADE_RELAUNCH_COOLDOWN_MS = 60 * 1000;
const DEFAULT_CDP_PORT = 9222;
const SHORTCUT_HEAL_COOLDOWN_MS = 5 * 60 * 1000;
const API_TOKEN_FILE = path.join(ROOT_DIR, '.api-token');
function loadOrCreateApiToken() {
  const readExisting = () => {
    try {
      const existing = fs.readFileSync(API_TOKEN_FILE, 'utf8').trim();
      if (/^[0-9a-f]{32,128}$/i.test(existing)) return existing;
    } catch {}
    return '';
  };
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const existing = readExisting();
    if (existing) return existing;
    const fresh = crypto.randomBytes(24).toString('hex');
    try {
      fs.mkdirSync(ROOT_DIR, { recursive: true });
      // 'wx' 原子创建：若并发进程已抢先写入，则下一轮回读同一 token，避免 daemon 与 --once 各持一份
      fs.writeFileSync(API_TOKEN_FILE, fresh + '\n', { encoding: 'utf8', mode: 0o600, flag: 'wx' });
      return fresh;
    } catch (err) {
      if (!err || err.code !== 'EEXIST') return fresh;
    }
  }
  return readExisting() || crypto.randomBytes(24).toString('hex');
}
const API_TOKEN = loadOrCreateApiToken();
let lastNocacheAt = 0;
const LOG_MAX_BYTES = 512 * 1024;
const LOG_KEEP_BYTES = 256 * 1024;
const DUPLICATE_DAEMON_EXIT_CODE = 42;
const STATS_CACHE_TTL_MS = 60_000;
const LIVE_CACHE_TTL_MS = 2_000;
const QUOTA_CACHE_TTL_MS = 5_000;

function logDaemon(level, msg) {
  try {
    if (fs.existsSync(LOG_FILE)) {
      const st = fs.statSync(LOG_FILE);
      if (st.size > LOG_MAX_BYTES) {
        const buf = fs.readFileSync(LOG_FILE);
        let tail = buf.subarray(Math.max(0, buf.length - LOG_KEEP_BYTES));
        const nl = tail.indexOf(0x0a);
        if (nl !== -1 && nl + 1 < tail.length) tail = tail.subarray(nl + 1);
        fs.writeFileSync(LOG_FILE, tail);
      }
    }
    const line = `[${new Date().toISOString()}] [${level}] [pid=${process.pid}] ${msg}\n`;
    fs.appendFileSync(LOG_FILE, line, 'utf8');
  } catch {}
}

function parseArgs(argv) {
  const args = argv.slice(2);
  let mode = 'daemon';
  const extraPorts = [];
  for (let i = 0; i < args.length; i += 1) {
    const a = args[i];
    if (a === '--once') mode = 'once';
    else if (a === '--remove') mode = 'remove';
    else if (a === '--port' && i + 1 < args.length) {
      const p = Number(args[i + 1]);
      if (Number.isInteger(p) && p > 0 && p < 65536) extraPorts.push(p);
      i += 1;
    } else if (a.startsWith('--port=')) {
      const p = Number(a.slice('--port='.length));
      if (Number.isInteger(p) && p > 0 && p < 65536) extraPorts.push(p);
    }
  }
  return { mode, extraPorts };
}

let cachedProcPorts = [];
let lastProcScanAt = 0;
let lastSeenAntigravityProcRunning = false;
let lastSeenAntigravityExePath = '';
let upgradeRelaunchInFlight = false;

function discoverRunningAntigravityPorts(force = false, noCdpMode = false) {
  const now = Date.now();
  const interval = noCdpMode ? NO_CDP_PROC_SCAN_INTERVAL_MS : PROC_SCAN_INTERVAL_MS;
  if (!force && now - lastProcScanAt < interval) return Promise.resolve(cachedProcPorts);
  lastProcScanAt = now;
  if (process.platform !== 'win32') return Promise.resolve([]);
  return new Promise((resolve) => {
    const ps = "[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false); $p = @(Get-CimInstance Win32_Process -Filter \"Name LIKE 'Antigravity%'\" -ErrorAction SilentlyContinue | Select-Object ExecutablePath, CommandLine); $j = if ($p.Count -gt 0) { $p | ConvertTo-Json -Compress } else { '[]' }; [Convert]::ToBase64String([System.Text.Encoding]::UTF8.GetBytes($j))";
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], {
      encoding: 'utf8', timeout: 3500, windowsHide: true,
    }, (err, stdout) => {
      if (err) {
        resolve(cachedProcPorts);
        return;
      }
      const b64 = String(stdout || '').trim();
      if (!b64) {
        resolve(cachedProcPorts);
        return;
      }
      try {
        const parsed = JSON.parse(Buffer.from(b64, 'base64').toString('utf8'));
        const list = Array.isArray(parsed) ? parsed : (parsed ? [parsed] : []);
        lastSeenAntigravityProcRunning = list.length > 0;
        if (list.length === 0) {
          cachedProcPorts = [];
          resolve(cachedProcPorts);
          return;
        }
        const ports = new Set();
        let exeFound = '';
        for (const item of list) {
          if (!exeFound && item && item.ExecutablePath && /antigravity\.exe$/i.test(String(item.ExecutablePath))) {
            exeFound = String(item.ExecutablePath);
          }
          const cmd = String((item && item.CommandLine) || '');
          const re = /--remote-debugging-port=(\d{2,5})/gi;
          let m;
          while ((m = re.exec(cmd)) !== null) {
            const p = Number(m[1]);
            if (p > 0 && p < 65536) ports.add(p);
          }
        }
        if (exeFound) lastSeenAntigravityExePath = exeFound;
        cachedProcPorts = Array.from(ports);
        resolve(cachedProcPorts);
      } catch {
        resolve(cachedProcPorts);
      }
    });
  });
}

function readUpgradeState() {
  try {
    if (!fs.existsSync(UPGRADE_STATE_FILE)) return {};
    const parsed = JSON.parse(fs.readFileSync(UPGRADE_STATE_FILE, 'utf8'));
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch { return {}; }
}

function writeUpgradeState(next) {
  try {
    fs.writeFileSync(UPGRADE_STATE_FILE, JSON.stringify(next, null, 2), 'utf8');
  } catch {}
}

function computeExeSignature(exePath) {
  if (!exePath) return '';
  try {
    const st = fs.statSync(exePath);
    return `${exePath.toLowerCase()}|${st.size}|${Math.round(st.mtimeMs)}`;
  } catch { return ''; }
}

function isAutoRelaunchOnUpgradeEnabled() {
  try {
    const prefsFile = path.join(ROOT_DIR, 'prefs.json');
    if (!fs.existsSync(prefsFile)) return true;
    const parsed = JSON.parse(fs.readFileSync(prefsFile, 'utf8'));
    if (parsed && parsed.settings && typeof parsed.settings.autoRelaunchOnUpgrade === 'boolean') {
      return parsed.settings.autoRelaunchOnUpgrade;
    }
  } catch {}
  return true;
}


function recordHealthyExeBaseline() {
  if (process.platform !== 'win32') return;
  const candidates = [
    lastSeenAntigravityExePath,
    path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'Programs', 'Antigravity', 'Antigravity.exe'),
    path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'Antigravity', 'Antigravity.exe'),
  ].filter(Boolean);
  const exePath = candidates.find((p) => { try { return fs.existsSync(p); } catch { return false; } });
  const sig = computeExeSignature(exePath);
  if (!sig) return;
  const st = readUpgradeState();
  if (st.lastExeSignature !== sig) {
    writeUpgradeState({ ...st, lastExeSignature: sig, lastHealthyAt: Date.now() });
  }
}

async function maybeAutoRelaunchAfterUpgrade() {
  if (process.platform !== 'win32' || upgradeRelaunchInFlight) return;
  if (!isAutoRelaunchOnUpgradeEnabled()) return;
  const exePath = lastSeenAntigravityExePath;
  const sig = computeExeSignature(exePath);
  if (!sig) return;
  const st = readUpgradeState();
  // 仅当检测到 Antigravity.exe 二进制发生变化（刚完成版本升级）且本次升级尚未自动重启过时触发，严防死循环
  if (!st.lastExeSignature || st.lastExeSignature === sig) return;
  if (st.lastRelaunchedSignature === sig) return;
  if (st.lastRelaunchAt && Date.now() - st.lastRelaunchAt < UPGRADE_RELAUNCH_COOLDOWN_MS) return;
  const installScript = path.join(ROOT_DIR, 'install.mjs');
  if (!fs.existsSync(installScript)) return;

  upgradeRelaunchInFlight = true;
  try {
    logDaemon('INFO', `detected Antigravity upgrade without CDP (exe=${exePath}), healing shortcuts and scheduling auto-relaunch in 4s`);
    await maybeHealWindowsShortcuts('upgrade_detected', true);
    await new Promise((r) => setTimeout(r, 4000));
    if (!fs.existsSync(exePath)) return;
    writeUpgradeState({ ...st, lastRelaunchedSignature: sig, lastRelaunchAt: Date.now() });
    const child = spawn(process.execPath, [installScript, 'relaunch'], {
      cwd: ROOT_DIR, detached: true, stdio: 'ignore', windowsHide: true,
    });
    child.unref();
  } catch (err) {
    logDaemon('WARN', `auto-relaunch after upgrade failed: ${err?.message || err}`);
  } finally {
    upgradeRelaunchInFlight = false;
  }
}

// Windows 快捷方式更新后自愈（纯当前用户目录、Base64 UTF-8 防中文乱码、事件触发零空闲开销）
const knownShortcutMtimes = new Map();
let lastShortcutHealAt = 0;
let shortcutHealRunning = false;
let shortcutHealPending = false;

function getUserShortcutRoots() {
  if (process.platform !== 'win32') return [];
  const home = os.homedir();
  const appData = process.env.APPDATA || path.join(home, 'AppData', 'Roaming');
  const programData = process.env.ProgramData || 'C:\\ProgramData';
  const publicDir = process.env.PUBLIC || 'C:\\Users\\Public';
  const candidates = [
    path.join(home, 'Desktop'),
    path.join(home, 'OneDrive', 'Desktop'),
    process.env.OneDrive ? path.join(process.env.OneDrive, 'Desktop') : '',
    path.join(publicDir, 'Desktop'),
    path.join(appData, 'Microsoft', 'Windows', 'Start Menu', 'Programs'),
    path.join(programData, 'Microsoft', 'Windows', 'Start Menu', 'Programs'),
    path.join(appData, 'Microsoft', 'Internet Explorer', 'Quick Launch', 'User Pinned', 'TaskBar'),
    path.join(appData, 'Microsoft', 'Internet Explorer', 'Quick Launch', 'User Pinned', 'StartMenu'),
  ].filter(Boolean);
  return [...new Set(candidates)].filter((d) => { try { return fs.existsSync(d); } catch { return false; } });
}

function collectUserAntigravityLnks(maxDepth = 2) {
  const found = new Set(Object.keys(readShortcutBackups()));
  const walk = (dir, depth) => {
    if (depth > maxDepth) return;
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const ent of entries) {
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        if (depth < maxDepth) walk(full, depth + 1);
      } else if (ent.isFile() && /antigravity.*\.lnk$/i.test(ent.name)) {
        found.add(full);
      }
    }
  };
  for (const r of getUserShortcutRoots()) walk(r, 0);
  return Array.from(found);
}

function readShortcutBackups() {
  try {
    if (!fs.existsSync(LNK_BACKUP_FILE)) return {};
    const parsed = JSON.parse(fs.readFileSync(LNK_BACKUP_FILE, 'utf8'));
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function snapshotKnownShortcutMtimes() {
  if (process.platform !== 'win32') return;
  const lnks = collectUserAntigravityLnks(2);
  for (const lnkPath of lnks) {
    try {
      const st = fs.statSync(lnkPath);
      knownShortcutMtimes.set(lnkPath, st.mtimeMs);
    } catch {
      knownShortcutMtimes.delete(lnkPath);
    }
  }
}

function hasKnownShortcutChanged() {
  if (process.platform !== 'win32') return false;
  const lnks = collectUserAntigravityLnks(2);
  for (const lnkPath of lnks) {
    try {
      const st = fs.statSync(lnkPath);
      const prev = knownShortcutMtimes.get(lnkPath);
      if (prev === undefined || Math.abs(st.mtimeMs - prev) > 500) {
        return true;
      }
    } catch {}
  }
  return false;
}

function maybeHealWindowsShortcuts(reason, force = false) {
  if (process.platform !== 'win32') return Promise.resolve({ patched: [], failedShortcuts: [] });
  const now = Date.now();
  if (shortcutHealRunning) {
    shortcutHealPending = true;
    return Promise.resolve({ patched: [], failedShortcuts: [] });
  }
  if (!force && now - lastShortcutHealAt < SHORTCUT_HEAL_COOLDOWN_MS) return Promise.resolve({ patched: [], failedShortcuts: [] });
  shortcutHealRunning = true;
  shortcutHealPending = false;
  const psScript = `
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
$wsh = New-Object -ComObject WScript.Shell
$roots = @([Environment]::GetFolderPath('Desktop'), [Environment]::GetFolderPath('CommonDesktopDirectory'))
if ($env:OneDrive) { $roots += Join-Path $env:OneDrive 'Desktop' }
if ($env:USERPROFILE) { $roots += Join-Path $env:USERPROFILE 'OneDrive\\Desktop' }
$roots += [Environment]::GetFolderPath('Programs')
$roots += [Environment]::GetFolderPath('CommonPrograms')
if ($env:APPDATA) {
  $roots += Join-Path $env:APPDATA 'Microsoft\\Internet Explorer\\Quick Launch\\User Pinned\\TaskBar'
  $roots += Join-Path $env:APPDATA 'Microsoft\\Internet Explorer\\Quick Launch\\User Pinned\\StartMenu'
}
$roots = @($roots | Where-Object { $_ -and (Test-Path $_) } | Select-Object -Unique)
$results = @()
foreach ($r in $roots) {
  Get-ChildItem -Path $r -Filter '*Antigravity*.lnk' -Recurse -ErrorAction SilentlyContinue | ForEach-Object {
    try {
      $ErrorActionPreference = 'Stop'
      $sc = $wsh.CreateShortcut($_.FullName)
      if ([string]$sc.TargetPath -match 'Antigravity.*\\.exe$') {
        $origArgs = [string]$sc.Arguments
        $hasPort = $origArgs -match '--remote-debugging-port='
        $hasDataDir = $origArgs -match '--user-data-dir='
        if (-not ($hasPort -and $hasDataDir)) {
          $newArgs = $origArgs.Trim()
          if (-not $hasPort) {
            $newArgs = if ([string]::IsNullOrWhiteSpace($newArgs)) { "--remote-debugging-port=${DEFAULT_CDP_PORT}" } else { "$newArgs --remote-debugging-port=${DEFAULT_CDP_PORT}" }
          }
          if (-not $hasDataDir) {
            $q = [char]34
            $userDataDir = Join-Path $env:APPDATA 'Antigravity'
            $newArgs = "$newArgs --user-data-dir=$q$userDataDir$q"
          }
          $sc.Arguments = $newArgs
          $sc.Save()
          $verify = $wsh.CreateShortcut($_.FullName)
          $vArgs = [string]$verify.Arguments
          if (($vArgs -match '--remote-debugging-port=') -and ($vArgs -match '--user-data-dir=')) {
            $results += [PSCustomObject]@{ path = $_.FullName; action = 'patched'; origArgs = $origArgs }
          } else {
            $results += [PSCustomObject]@{ path = $_.FullName; action = 'failed'; origArgs = $origArgs }
          }
        }
      }
    } catch {
      $results += [PSCustomObject]@{ path = $_.FullName; action = 'failed'; origArgs = '' }
    }
  }
}
$json = if ($results.Count -gt 0) { $results | ConvertTo-Json -Compress } else { '[]' }
[Convert]::ToBase64String([System.Text.Encoding]::UTF8.GetBytes($json))
`;
  return new Promise((resolve) => {
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', psScript], {
      encoding: 'utf8', timeout: 8000, windowsHide: true,
    }, (err, stdout) => {
      shortcutHealRunning = false;
      const shouldRetryPending = shortcutHealPending;
      shortcutHealPending = false;
      if (!err) lastShortcutHealAt = Date.now();
      const b64 = String(stdout || '').trim();
      const psFailed = Boolean(err || !b64);
      const finalize = (res) => {
        if (!psFailed && !shouldRetryPending) snapshotKnownShortcutMtimes();
        if (shouldRetryPending) {
          setTimeout(() => { maybeHealWindowsShortcuts('pending_mtime', true).catch(() => {}); }, 250);
        }
        resolve(res);
      };
      if (psFailed) {
        logDaemon('WARN', `shortcut auto-heal PowerShell failed (reason=${reason}): ${err ? String(err.message || err) : 'empty output'}`);
        finalize({ patched: [], failedShortcuts: [], error: err ? String(err.message || err) : 'empty output' });
        return;
      }
      try {
        const jsonStr = Buffer.from(b64, 'base64').toString('utf8');
        const parsed = JSON.parse(jsonStr);
        const arr = Array.isArray(parsed) ? parsed : [parsed];
        const backups = readShortcutBackups();
        const patched = [];
        const failedShortcuts = [];
        for (const item of arr) {
          if (!item || !item.path) continue;
          if (item.action === 'failed') {
            failedShortcuts.push(item.path);
            continue;
          }
          if (!(item.path in backups)) backups[item.path] = String(item.origArgs || '');
          patched.push(item.path);
        }
        if (failedShortcuts.length > 0) {
          logDaemon('WARN', `shortcut auto-heal failed for ${failedShortcuts.length} shortcut(s): ${failedShortcuts.join(', ')}`);
        }
        if (patched.length > 0) {
          fs.writeFileSync(LNK_BACKUP_FILE, JSON.stringify(backups, null, 2), 'utf8');
          logDaemon('INFO', `auto-healed ${patched.length} Antigravity shortcut(s) [reason=${reason}]: ${patched.join(', ')}`);
        }
        finalize({ patched, failedShortcuts });
      } catch {
        finalize({ patched: [], failedShortcuts: [] });
      }
    });
  });
}

const LOCAL_HTTP_AGENT = new http.Agent({ keepAlive: true, maxSockets: 8, keepAliveMsecs: 15000 });

function httpGetJson(url, timeoutMs = 1200) {
  return new Promise((resolve) => {
    const req = http.get(url, { timeout: timeoutMs, agent: LOCAL_HTTP_AGENT }, (res) => {
      if (res.statusCode !== 200) { res.resume(); resolve(null); return; }
      let data = '';
      res.setEncoding('utf8');
      res.on('data', (c) => { data += c; });
      res.on('end', () => { try { resolve(JSON.parse(data)); } catch { resolve(null); } });
    });
    req.on('error', () => resolve(null));
    req.on('timeout', () => { req.destroy(); resolve(null); });
  });
}

function cdpEvaluateNativeWs(wsUrl, expression, timeoutMs = 4500) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const done = (err, val) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try { ws.close(); } catch {}
      if (err) reject(err); else resolve(val);
    };
    const ws = new globalThis.WebSocket(wsUrl);
    const timer = setTimeout(() => done(new Error('CDP WebSocket timeout')), timeoutMs);
    ws.addEventListener('open', () => {
      ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression, returnByValue: true, awaitPromise: false } }));
    });
    ws.addEventListener('message', (ev) => {
      try {
        const msg = JSON.parse(String(ev.data || ''));
        if (msg.id === 1) {
          if (msg.error) done(new Error(msg.error.message || 'CDP error'));
          else done(null, msg.result?.result?.value);
        }
      } catch {}
    });
    ws.addEventListener('error', () => done(new Error('CDP WebSocket error')));
    ws.addEventListener('close', () => done(new Error('CDP WebSocket closed')));
  });
}

function encodeWsTextFrame(str) {
  const payload = Buffer.from(str, 'utf8');
  const len = payload.length;
  const mask = crypto.randomBytes(4);
  let header;
  if (len < 126) {
    header = Buffer.alloc(6);
    header[0] = 0x81; header[1] = 0x80 | len; mask.copy(header, 2);
  } else if (len < 65536) {
    header = Buffer.alloc(8);
    header[0] = 0x81; header[1] = 0x80 | 126; header.writeUInt16BE(len, 2); mask.copy(header, 4);
  } else {
    header = Buffer.alloc(14);
    header[0] = 0x81; header[1] = 0x80 | 127; header.writeBigUInt64BE(BigInt(len), 2); mask.copy(header, 10);
  }
  const masked = Buffer.allocUnsafe(len);
  for (let i = 0; i < len; i += 1) masked[i] = payload[i] ^ mask[i & 3];
  return Buffer.concat([header, masked]);
}

function cdpEvaluateRawSocket(wsUrl, expression, timeoutMs = 4500) {
  return new Promise((resolve, reject) => {
    const u = new URL(wsUrl);
    const key = crypto.randomBytes(16).toString('base64');
    const socket = net.createConnection({ host: u.hostname, port: Number(u.port) || 80 });
    let settled = false, upgraded = false, buf = Buffer.alloc(0);
    const done = (err, val) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try { socket.destroy(); } catch {}
      if (err) reject(err); else resolve(val);
    };
    const timer = setTimeout(() => done(new Error('CDP raw socket timeout')), timeoutMs);
    socket.on('connect', () => {
      socket.write([
        `GET ${u.pathname}${u.search} HTTP/1.1`, `Host: ${u.host}`,
        'Upgrade: websocket', 'Connection: Upgrade',
        `Sec-WebSocket-Key: ${key}`, 'Sec-WebSocket-Version: 13', '', '',
      ].join('\r\n'));
    });
    socket.on('data', (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      if (!upgraded) {
        const sep = buf.indexOf('\r\n\r\n');
        if (sep === -1) return;
        if (!buf.slice(0, sep).toString('utf8').includes('101')) { done(new Error('WS upgrade failed')); return; }
        upgraded = true;
        buf = buf.slice(sep + 4);
        socket.write(encodeWsTextFrame(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression, returnByValue: true, awaitPromise: false } })));
      }
      while (buf.length >= 2) {
        const opcode = buf[0] & 0x0f;
        let payloadLen = buf[1] & 0x7f, offset = 2;
        if (payloadLen === 126) { if (buf.length < 4) return; payloadLen = buf.readUInt16BE(2); offset = 4; }
        else if (payloadLen === 127) { if (buf.length < 10) return; payloadLen = Number(buf.readBigUInt64BE(2)); offset = 10; }
        if (buf.length < offset + payloadLen) return;
        const payload = buf.slice(offset, offset + payloadLen);
        buf = buf.slice(offset + payloadLen);
        if (opcode === 0x01) {
          try {
            const parsed = JSON.parse(payload.toString('utf8'));
            if (parsed.id === 1) {
              if (parsed.error) done(new Error(parsed.error.message || 'CDP error'));
              else done(null, parsed.result?.result?.value);
              return;
            }
          } catch {}
        }
      }
    });
    socket.on('error', (err) => done(err));
  });
}


function cdpEvaluate(wsUrl, expression) {
  return typeof globalThis.WebSocket === 'function' ? cdpEvaluateNativeWs(wsUrl, expression) : cdpEvaluateRawSocket(wsUrl, expression);
}

function isAntigravityTarget(t) {
  if (!t || !t.webSocketDebuggerUrl) return false;
  const url = String(t.url || '');
  if (!url || url.startsWith('devtools://') || url.startsWith('chrome-devtools://')) return false;
  if (url.startsWith('http://') || url.startsWith('https://')) {
    if (!/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//i.test(url) || /devtools/i.test(url)) return false;
  }
  if (t.type === 'page') {
    if (/^(file|vscode-file|app|antigravity|jetski):\/\//i.test(url) || /antigravity/i.test(String(t.title || ''))) return true;
    // 应用刚打开时 document.title 可能还没写上；本地应用的会话/侧栏/入口 URL 已经可作为早期识别信号
    if (/^https?:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?\/(?:c\/[0-9a-f-]{36}|view\/|settings(?:\/|\?|$)|index\.html(?:$|\?))/i.test(url)) return true;
  }
  if (t.type === 'iframe' && /^plugin:\/\/swarm--/i.test(url)) return true;
  return false;
}

let statsServerPort = 0;
const statsCache = new Map();
const liveCache = new Map();

function getCachedStatsJson(days, bypass = false) {
  const key = String(days || '30');
  const now = Date.now();
  if (!bypass) {
    const hit = statsCache.get(key);
    if (hit && now - hit.ts < STATS_CACHE_TTL_MS) {
      return { json: hit.json, cached: true };
    }
  }
  const json = JSON.stringify(collectAntigravityStats(key));
  if (statsCache.size >= 16) statsCache.clear();
  statsCache.set(key, { ts: now, json });
  return { json, cached: false };
}

function getCachedLiveJson(cid, bypass = false) {
  const key = String(cid || '');
  const now = Date.now();
  if (!bypass) {
    const hit = liveCache.get(key);
    if (hit && now - hit.ts < LIVE_CACHE_TTL_MS) {
      return { json: hit.json, cached: true };
    }
  }
  const json = JSON.stringify(collectLiveTelemetry(key));
  if (liveCache.size >= 16) liveCache.clear();
  liveCache.set(key, { ts: now, json });
  return { json, cached: false };
}


let quotaCache = { ts: 0, json: '' };
let quotaInFlight = null;

function isLocalPidAlive(pid) {
  const n = Number(pid);
  if (!Number.isInteger(n) || n <= 0) return false;
  try { process.kill(n, 0); return true; } catch (e) { return e && e.code === 'EPERM'; }
}

function formatResetCountdownZh(resetTime) {
  if (!resetTime) return '';
  let targetMs = 0;
  if (typeof resetTime === 'string') {
    targetMs = Date.parse(resetTime);
  } else if (typeof resetTime === 'number') {
    targetMs = resetTime > 1e12 ? resetTime : resetTime * 1000;
  } else if (typeof resetTime === 'object' && resetTime.seconds != null) {
    targetMs = Number(resetTime.seconds) * 1000;
  }
  if (!Number.isFinite(targetMs) || targetMs <= 0) return '';
  const diffMin = Math.max(0, Math.round((targetMs - Date.now()) / 60000));
  if (diffMin <= 0) return '即将重置';
  const days = Math.floor(diffMin / 1440);
  const hours = Math.floor((diffMin % 1440) / 60);
  const mins = diffMin % 60;
  if (days > 0) return hours > 0 ? `${days} 天 ${hours} 小时后重置` : `${days} 天后重置`;
  if (hours > 0) return mins > 0 ? `${hours} 小时 ${mins} 分钟后重置` : `${hours} 小时后重置`;
  return `${mins} 分钟后重置`;
}

function parseQuotaSummaryPayload(data) {
  const root = data?.response || data?.quotaSummary || data;
  const rawGroups = Array.isArray(root?.groups) ? root.groups : [];
  if (rawGroups.length > 0) {
    const quotas = [];
    for (const g of rawGroups) {
      const rawTitle = String(g?.displayName || g?.title || g?.id || '').trim();
      const title = /gemini/i.test(rawTitle)
        ? 'Gemini 模型'
        : (/claude|gpt|3p|third/i.test(rawTitle) ? 'Claude 与 GPT 模型' : (rawTitle || '模型额度'));
      const rawBuckets = Array.isArray(g?.buckets) ? g.buckets : [];
      const items = [];
      for (const b of rawBuckets) {
        const key = `${b?.bucketId || ''} ${b?.window || ''} ${b?.displayName || ''}`;
        const label = /week/i.test(key)
          ? '每周限额'
          : (/5\s*h|five/i.test(key) ? '5 小时限额' : String(b?.displayName || b?.window || '限额'));
        let pct = null;
        if (b?.remainingFraction != null && Number.isFinite(Number(b.remainingFraction))) {
          pct = Math.max(0, Math.min(100, Math.round(Number(b.remainingFraction) * 100)));
        } else if (b?.remainingPercentage != null && Number.isFinite(Number(b.remainingPercentage))) {
          pct = Math.max(0, Math.min(100, Math.round(Number(b.remainingPercentage))));
        }
        if (pct == null) continue;
        const resetText = pct < 100 ? formatResetCountdownZh(b?.resetTime) : '';
        items.push({ label, pct, resetText });
      }
      // 保持 每周限额 在前、5 小时限额 在后，与官方弹窗顺序一致
      items.sort((a, b) => (a.label.includes('每周') ? 0 : 1) - (b.label.includes('每周') ? 0 : 1));
      if (items.length > 0) quotas.push({ group: title, title, items });
    }
    if (quotas.length > 0) return quotas;
  }
  // 兜底解析 GetUserStatus 中的模型配置余量（仅 5h 窗口）
  const configs = data?.userStatus?.cascadeModelConfigData?.clientModelConfigs;
  if (Array.isArray(configs) && configs.length > 0) {
    let gemMin = null;
    let gemReset = '';
    let tpMin = null;
    let tpReset = '';
    for (const c of configs) {
      const qi = c?.quotaInfo;
      if (!qi || qi.remainingFraction == null) continue;
      const pct = Math.max(0, Math.min(100, Math.round(Number(qi.remainingFraction) * 100)));
      const name = String(c?.label || c?.modelOrAlias?.model || '');
      if (/gemini/i.test(name)) {
        if (gemMin === null || pct < gemMin) { gemMin = pct; gemReset = qi.resetTime || ''; }
      } else if (/claude|gpt/i.test(name)) {
        if (tpMin === null || pct < tpMin) { tpMin = pct; tpReset = qi.resetTime || ''; }
      }
    }
    const quotas = [];
    if (gemMin !== null) {
      quotas.push({ group: 'Gemini 模型', title: 'Gemini 模型', items: [{ label: '5 小时限额', pct: gemMin, resetText: gemMin < 100 ? formatResetCountdownZh(gemReset) : '' }] });
    }
    if (tpMin !== null) {
      quotas.push({ group: 'Claude 与 GPT 模型', title: 'Claude 与 GPT 模型', items: [{ label: '5 小时限额', pct: tpMin, resetText: tpMin < 100 ? formatResetCountdownZh(tpReset) : '' }] });
    }
    if (quotas.length > 0) return quotas;
  }
  return null;
}

function discoverQuotaEndpointsFromFiles() {
  const home = os.homedir();
  const dirs = [
    path.join(home, '.gemini', 'antigravity', 'daemon'),
    path.join(home, '.gemini', 'antigravity-cli', 'daemon'),
  ];
  const entries = [];
  for (const dir of dirs) {
    try {
      if (!fs.existsSync(dir)) continue;
      for (const name of fs.readdirSync(dir)) {
        if (!name.endsWith('.json')) continue;
        const full = path.join(dir, name);
        try {
          const st = fs.statSync(full);
          const obj = JSON.parse(fs.readFileSync(full, 'utf8'));
          if (!obj || typeof obj !== 'object') continue;
          const pid = Number(obj.pid || obj.processId || 0);
          if (pid > 0 && !isLocalPidAlive(pid)) continue;
          const csrfToken = String(obj.csrfToken || obj.csrf_token || obj.token || '').trim();
          const httpPorts = [obj.httpPort, obj.http_port, obj.extensionServerPort, obj.extension_server_port, obj.port]
            .map((v) => Number(v)).filter((v) => Number.isInteger(v) && v > 0 && v < 65536);
          const httpsPorts = [obj.httpsPort, obj.https_port, obj.connectPort, obj.connect_port]
            .map((v) => Number(v)).filter((v) => Number.isInteger(v) && v > 0 && v < 65536);
          if (httpPorts.length === 0 && httpsPorts.length === 0) continue;
          entries.push({ mtimeMs: st.mtimeMs || 0, csrfToken, httpPorts: [...new Set(httpPorts)], httpsPorts: [...new Set(httpsPorts)] });
        } catch {}
      }
    } catch {}
  }
  entries.sort((a, b) => b.mtimeMs - a.mtimeMs);
  return entries;
}

function discoverQuotaEndpointsViaPs() {
  return new Promise((resolve) => {
    if (process.platform !== 'win32') { resolve([]); return; }
    const ps = [
      '$procs = Get-CimInstance Win32_Process | Where-Object { $_.Name -match "language_server|agy" -and $_.CommandLine -match "csrf_token|extension_server_port" }',
      '$out = @()',
      'foreach ($p in $procs) {',
      '  $tok = if ($p.CommandLine -match "--csrf_token[=\\s]+([^\\s\\x22\\x27]+)") { $matches[1] } else { "" }',
      '  $ports = @(Get-NetTCPConnection -OwningProcess $p.ProcessId -State Listen -ErrorAction SilentlyContinue | Select-Object -ExpandProperty LocalPort -Unique)',
      '  if ($ports.Count -gt 0) { $out += [pscustomobject]@{ csrfToken = $tok; ports = $ports } }',
      '}',
      '$out | ConvertTo-Json -Compress -Depth 3',
    ].join('; ');
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { timeout: 3000, windowsHide: true }, (err, stdout) => {
      if (err || !stdout || !stdout.trim()) { resolve([]); return; }
      try {
        const parsed = JSON.parse(stdout.trim());
        const arr = Array.isArray(parsed) ? parsed : [parsed];
        resolve(arr.map((x) => {
          const ports = (Array.isArray(x?.ports) ? x.ports : [x?.ports]).map(Number).filter((v) => v > 0 && v < 65536);
          return { mtimeMs: Date.now(), csrfToken: String(x?.csrfToken || ''), httpPorts: ports, httpsPorts: ports };
        }).filter((x) => x.httpPorts.length > 0));
      } catch { resolve([]); }
    });
  });
}

function postLocalConnectRpc(scheme, port, rpcPath, csrfToken, bodyObj) {
  return new Promise((resolve) => {
    const payload = JSON.stringify(bodyObj || {});
    const headers = {
      'Content-Type': 'application/json',
      'Content-Length': Buffer.byteLength(payload),
      'Connect-Protocol-Version': '1',
    };
    if (csrfToken) headers['X-Codeium-Csrf-Token'] = csrfToken;
    const mod = scheme === 'https' ? https : http;
    const opts = {
      hostname: '127.0.0.1',
      port,
      path: rpcPath,
      method: 'POST',
      headers,
      timeout: 2200,
      ...(scheme === 'https' ? { rejectUnauthorized: false } : {}),
    };
    const req = mod.request(opts, (res) => {
      if (res.statusCode !== 200) {
        res.resume();
        resolve(null);
        return;
      }
      let data = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => {
        data += chunk;
        if (data.length > 512 * 1024) { try { req.destroy(); } catch {} }
      });
      res.on('end', () => {
        try { resolve(JSON.parse(data)); } catch { resolve(null); }
      });
    });
    req.on('timeout', () => { try { req.destroy(); } catch {} resolve(null); });
    req.on('error', () => resolve(null));
    req.write(payload);
    req.end();
  });
}

let lastGoodQuotaEp = null;
let lastQuotaPsScanAt = 0;
const QUOTA_PS_COOLDOWN_MS = 20_000;

async function fetchLocalAntigravityQuota() {
  const rpcSummary = '/exa.language_server_pb.LanguageServerService/RetrieveUserQuotaSummary';
  const rpcStatus = '/exa.language_server_pb.LanguageServerService/GetUserStatus';
  const statusBody = { metadata: { ideName: 'antigravity', extensionName: 'antigravity', locale: 'zh-CN' } };

  // 快速路径：优先直连上次命中的有效端点（单次本地回环请求，零磁盘扫描、零死端口试探）
  if (lastGoodQuotaEp) {
    const { scheme, port, rpcPath, csrfToken, body, source } = lastGoodQuotaEp;
    const resp = await postLocalConnectRpc(scheme, port, rpcPath, csrfToken, body);
    if (resp) {
      const quotas = parseQuotaSummaryPayload(resp);
      if (quotas && quotas.length > 0) {
        return { ok: true, source, ts: Date.now(), quotas };
      }
    }
    lastGoodQuotaEp = null;
  }

  let endpoints = discoverQuotaEndpointsFromFiles();
  if (endpoints.length === 0) {
    const now = Date.now();
    if (now - lastQuotaPsScanAt >= QUOTA_PS_COOLDOWN_MS) {
      lastQuotaPsScanAt = now;
      endpoints = await discoverQuotaEndpointsViaPs();
    }
  }

  for (const ep of endpoints) {
    const attempts = [];
    for (const p of ep.httpPorts) attempts.push(['http', p]);
    for (const p of ep.httpsPorts) attempts.push(['https', p]);
    for (const [scheme, port] of attempts) {
      const resp = await postLocalConnectRpc(scheme, port, rpcSummary, ep.csrfToken, {});
      if (resp) {
        const quotas = parseQuotaSummaryPayload(resp);
        if (quotas && quotas.length > 0) {
          lastGoodQuotaEp = { scheme, port, rpcPath: rpcSummary, csrfToken: ep.csrfToken, body: {}, source: 'local-rpc' };
          return { ok: true, source: 'local-rpc', ts: Date.now(), quotas };
        }
      }
    }
    for (const [scheme, port] of attempts) {
      const resp = await postLocalConnectRpc(scheme, port, rpcStatus, ep.csrfToken, statusBody);
      if (resp) {
        const quotas = parseQuotaSummaryPayload(resp);
        if (quotas && quotas.length > 0) {
          lastGoodQuotaEp = { scheme, port, rpcPath: rpcStatus, csrfToken: ep.csrfToken, body: statusBody, source: 'local-rpc-status' };
          return { ok: true, source: 'local-rpc-status', ts: Date.now(), quotas };
        }
      }
    }
  }
  return { ok: false, source: 'none', ts: Date.now(), quotas: [] };
}

async function getCachedQuotaJson(bypass = false) {
  const now = Date.now();
  if (!bypass && quotaCache.json && (now - quotaCache.ts) < QUOTA_CACHE_TTL_MS) {
    return { json: quotaCache.json, cached: true };
  }
  if (!quotaInFlight) {
    quotaInFlight = fetchLocalAntigravityQuota()
      .then((res) => {
        const json = JSON.stringify(res);
        if (res.ok) quotaCache = { ts: Date.now(), json };
        return json;
      })
      .finally(() => { quotaInFlight = null; });
  }
  const json = await quotaInFlight;
  return { json, cached: false };
}

const ASSET_MIME = {
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
};

function sendRes(res, status, body = '', contentType = 'application/json; charset=utf-8', extraHeaders = null) {
  if (!res || res.headersSent || res.writableEnded || res.destroyed) return;
  try {
    if (contentType) res.setHeader('Content-Type', contentType);
    if (extraHeaders) {
      for (const [k, v] of Object.entries(extraHeaders)) res.setHeader(k, v);
    }
    res.writeHead(status);
    res.end(body);
  } catch {}
}

function startLocalStatsServer(preferredPort = 18765, retriesLeft = 3) {
  return new Promise((resolve) => {
    const isAllowedOrigin = (origin) => {
      if (!origin || origin === 'null') return true;
      return /^(https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?|app:\/\/|vscode-webview:\/\/|plugin:\/\/|file:\/\/)/i.test(origin);
    };
    const isTokenValid = (req, u) => {
      const hdr = String(req.headers['x-atk-token'] || '');
      const qry = String(u.searchParams.get('token') || '');
      const provided = hdr || qry;
      if (!provided || provided.length !== API_TOKEN.length) return false;
      try {
        return crypto.timingSafeEqual(Buffer.from(provided, 'utf8'), Buffer.from(API_TOKEN, 'utf8'));
      } catch {
        return false;
      }
    };
    const srv = http.createServer((req, res) => {
      const origin = String(req.headers.origin || '');
      if (origin && !isAllowedOrigin(origin)) {
        sendRes(res, 403, '{"ok":false,"error":"forbidden_origin"}');
        return;
      }
      if (origin) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
      }
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-ATK-Token');
      if (req.method === 'OPTIONS') { sendRes(res, 204, '', ''); return; }
      try {
        const u = new URL(req.url || '/', 'http://127.0.0.1');
        if (u.pathname === '/atk-stats' || u.pathname === '/atk-live' || u.pathname === '/atk-quota' || u.pathname === '/atk-prefs') {
          if (!isTokenValid(req, u)) {
            sendRes(res, 401, '{"ok":false,"error":"unauthorized"}');
            return;
          }
        }
        let nocache = u.searchParams.get('nocache') === '1';
        if (nocache) {
          const nowNc = Date.now();
          if (nowNc - lastNocacheAt < 2000) nocache = false;
          else lastNocacheAt = nowNc;
        }
        if (u.pathname === '/atk-stats') {
          const { json, cached } = getCachedStatsJson(u.searchParams.get('days') || '30', nocache);
          sendRes(res, 200, json, 'application/json; charset=utf-8', { 'X-ATK-Cache': cached ? 'HIT' : 'MISS' });
          return;
        }
        if (u.pathname === '/atk-live') {
          const { json, cached } = getCachedLiveJson(u.searchParams.get('cid') || '', nocache);
          sendRes(res, 200, json, 'application/json; charset=utf-8', { 'X-ATK-Cache': cached ? 'HIT' : 'MISS' });
          return;
        }
        if (u.pathname === '/atk-quota') {
          getCachedQuotaJson(nocache).then(({ json, cached }) => {
            sendRes(res, 200, json, 'application/json; charset=utf-8', { 'X-ATK-Cache': cached ? 'HIT' : 'MISS' });
          }).catch((e) => {
            sendRes(res, 500, JSON.stringify({ ok: false, error: String(e?.message || e), quotas: [] }));
          });
          return;
        }
        // 只读主题静态资源路由：支持按需懒加载 WebP Sprite Sheet，避免撑爆 CDP 注入脚本体积
        if (u.pathname.startsWith('/atk-asset/') && req.method === 'GET') {
          const parts = u.pathname.slice('/atk-asset/'.length).split('/');
          if (parts.length !== 2) { sendRes(res, 400, '{"ok":false,"error":"invalid_asset_path"}'); return; }
          const [themeId, fileName] = parts;
          if (!/^[a-z0-9_-]{1,64}$/i.test(themeId) || !/^[a-z0-9._-]{1,128}\.(webp|png|jpe?g|svg|json)$/i.test(fileName)) {
            sendRes(res, 400, '{"ok":false,"error":"invalid_asset_name"}');
            return;
          }
          const baseDir = path.resolve(THEMES_DIR, themeId, 'assets');
          const filePath = path.resolve(baseDir, fileName);
          if (!filePath.startsWith(baseDir + path.sep) || !fs.existsSync(filePath)) {
            sendRes(res, 404, '{"ok":false,"error":"asset_not_found"}');
            return;
          }
          const ext = path.extname(fileName).toLowerCase();
          const buf = fs.readFileSync(filePath);
          sendRes(res, 200, buf, ASSET_MIME[ext] || 'application/octet-stream', {
            'Cache-Control': 'public, max-age=3600',
          });
          return;
        }
        if (u.pathname === '/atk-prefs') {
          const prefsFile = path.join(ROOT_DIR, 'prefs.json');
          if (req.method === 'POST') {
            let body = '';
            let tooLarge = false;
            req.on('error', () => {
              sendRes(res, 400, '{"ok":false,"error":"request_stream_error"}');
            });
            req.on('data', (chunk) => {
              if (tooLarge) return;
              body += chunk;
              if (body.length > 65536) {
                tooLarge = true;
                sendRes(res, 413, '{"ok":false,"error":"payload_too_large"}');
                try { req.destroy(); } catch {}
              }
            });
            req.on('end', () => {
              if (tooLarge) return;
              try {
                const parsed = JSON.parse(body || '{}');
                if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
                  sendRes(res, 400, '{"ok":false,"error":"invalid_json"}');
                  return;
                }
                let existing = {};
                try {
                  if (fs.existsSync(prefsFile)) {
                    const prev = JSON.parse(fs.readFileSync(prefsFile, 'utf8'));
                    if (prev && typeof prev === 'object' && !Array.isArray(prev)) existing = prev;
                  }
                } catch {}
                const merged = { ...existing };
                const prevStTs = Number(existing.stateUpdatedAt) || 0;
                const nextStTs = Number(parsed.stateUpdatedAt) || 0;
                if (parsed.state && typeof parsed.state === 'object' && (nextStTs >= prevStTs || !existing.state)) {
                  merged.state = parsed.state;
                  merged.stateUpdatedAt = nextStTs || Date.now();
                }
                const prevCfgTs = Number(existing.settingsUpdatedAt) || 0;
                const nextCfgTs = Number(parsed.settingsUpdatedAt) || 0;
                if (parsed.settings && typeof parsed.settings === 'object' && (nextCfgTs >= prevCfgTs || !existing.settings)) {
                  merged.settings = parsed.settings;
                  merged.settingsUpdatedAt = nextCfgTs || Date.now();
                }
                const payloadStr = JSON.stringify(merged, null, 2);
                const tmpFile = `${prefsFile}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}.tmp`;
                try {
                  fs.writeFileSync(tmpFile, payloadStr, 'utf8');
                  fs.renameSync(tmpFile, prefsFile);
                } catch {
                  try { fs.rmSync(tmpFile, { force: true }); } catch {}
                  fs.writeFileSync(prefsFile, payloadStr, 'utf8');
                }
                sendRes(res, 200, '{"ok":true}');
              } catch (e) {
                sendRes(res, 400, JSON.stringify({ ok: false, error: String(e?.message || e) }));
              }
            });
            return;
          }
          try {
            const raw = fs.existsSync(prefsFile) ? fs.readFileSync(prefsFile, 'utf8') : '{}';
            JSON.parse(raw);
            sendRes(res, 200, raw);
          } catch {
            sendRes(res, 200, '{}');
          }
          return;
        }
        if (u.pathname === '/health') {
          sendRes(res, 200, JSON.stringify({
            ok: true,
            version: VERSION,
            pid: process.pid,
            port: statsServerPort,
            uptimeSec: Math.floor(process.uptime()),
          }));
          return;
        }
      } catch (err) {
        logDaemon('ERROR', `HTTP handler error (${req.url}): ${err?.stack || err}`);
        sendRes(res, 500, JSON.stringify({ ok: false, error: String(err?.message || err) }));
        return;
      }
      sendRes(res, 404, JSON.stringify({ ok: false, error: 'not_found' }));
    });
    srv.on('error', (err) => {
      if (preferredPort !== 0 && retriesLeft > 0) {
        logDaemon('WARN', `Port ${preferredPort} bind failed (${err?.code || err?.message}), retrying (${retriesLeft} left)...`);
        setTimeout(() => {
          startLocalStatsServer(preferredPort, retriesLeft - 1).then(resolve);
        }, 500);
      } else if (preferredPort !== 0) {
        logDaemon('WARN', `Port ${preferredPort} unavailable after retries, falling back to ephemeral port`);
        startLocalStatsServer(0, 0).then(resolve);
      } else {
        logDaemon('ERROR', `Failed to bind ephemeral stats port: ${err?.message || err}`);
        resolve(0);
      }
    });
    srv.listen(preferredPort, '127.0.0.1', () => {
      const addr = srv.address();
      statsServerPort = addr && typeof addr === 'object' ? addr.port : 0;
      logDaemon('INFO', `HTTP stats server listening on http://127.0.0.1:${statsServerPort}`);
      resolve(statsServerPort);
    });
  });
}

// 扫描 themes/<id>/ 目录，加载所有可插拔主题：
//   - extras.js 先用 new Function 预检语法并包裹独立 try/catch，单主题出错绝不拖垮整个框架
//   - theme.json 缺失字段自动以默认基线补齐并打印告警，杜绝生成 undefined 无效 CSS
const LEGACY_THEME_ID_MAP = {
  'netease-red': 'crimson-vinyl',
  'meadow-soft': 'willow-rain',
  'celadon-ink': 'willow-rain',
  'spring-blossom': 'violet-bloom',
  'summer-rain': 'willow-rain',
  'autumn-maple': 'autumn-grove',
  'winter-snow': 'snow-sled',
};


function scanThemes() {
  const themes = [];
  const extrasMap = new Map();
  if (!fs.existsSync(THEMES_DIR)) return { themes, extrasMap };
  const dirs = fs.readdirSync(THEMES_DIR, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort();
  // 优先读取各主题 theme.json 中的可选 order 字段，未配置时回退默认内置顺序 + 字母序，新增主题无需改动核心代码
  const defaultOrder = ['crimson-vinyl', 'violet-bloom', 'willow-rain', 'autumn-grove', 'snow-sled'];
  const readOrder = (dName) => {
    try {
      const raw = JSON.parse(fs.readFileSync(path.join(THEMES_DIR, dName, 'theme.json'), 'utf8'));
      if (Number.isFinite(Number(raw.order))) return Number(raw.order);
    } catch {}
    const idx = defaultOrder.indexOf(dName);
    return idx !== -1 ? idx * 10 : 999;
  };
  dirs.sort((a, b) => {
    const oa = readOrder(a);
    const ob = readOrder(b);
    if (oa !== ob) return oa - ob;
    return a.localeCompare(b);
  });

  let baselineLight = null;
  let baselineDark = null;

  for (const name of dirs) {
    const dir = path.join(THEMES_DIR, name);
    const jsonPath = path.join(dir, 'theme.json');
    if (!fs.existsSync(jsonPath)) continue;
    try {
      const meta = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
      const id = meta.id || name;
      let light = meta.light && typeof meta.light === 'object' ? { ...meta.light } : {};
      let dark = meta.dark && typeof meta.dark === 'object' ? { ...meta.dark } : {};

      if (!baselineLight && Object.keys(light).length > 0) baselineLight = light;
      if (!baselineDark && Object.keys(dark).length > 0) baselineDark = dark;

      // 缺字段检测与基线自动回退
      const fillFromBase = (target, base, label) => {
        if (!base) return target;
        const missing = [];
        for (const [k, v] of Object.entries(base)) {
          if (target[k] == null || target[k] === '') {
            target[k] = v;
            missing.push(k);
          }
        }
        if (missing.length > 0) {
          console.warn(`[ATK] 主题 "${id}" (${label}) 缺失 ${missing.length} 个字段，已自动用基线补齐: ${missing.slice(0, 6).join(', ')}${missing.length > 6 ? '...' : ''}`);
        }
        return target;
      };
      light = fillFromBase(light, baselineLight, 'light');
      dark = fillFromBase(dark, baselineDark, 'dark');

      const cssPath = path.join(dir, 'extras.css');
      const jsPath = path.join(dir, 'extras.js');
      const extrasCss = fs.existsSync(cssPath) ? fs.readFileSync(cssPath, 'utf8') : '';

      let hasValidJs = false;
      if (fs.existsSync(jsPath)) {
        const rawJs = fs.readFileSync(jsPath, 'utf8');
        try {
          // 语法预检：单主题脚本语法错误时仅跳过该主题，绝不破坏整个注入表达式
          new Function(rawJs);
          extrasMap.set(id, `try {
${rawJs}
} catch (e) { console.warn('[ATK] extras "${id}" runtime error:', e); }`);
          hasValidJs = true;
        } catch (syntaxErr) {
          console.warn(`[ATK] 跳过存在语法错误的主题脚本 themes/${name}/extras.js:`, syntaxErr.message);
        }
      }

      themes.push({
        id,
        name: meta.name || name,
        description: meta.description || '',
        hasExtras: hasValidJs,
        iconMotion: meta.iconMotion === 'spin' ? 'spin' : 'sway',
        iconSvg: meta.iconSvg || '',
        workspaceIconOpenSvg: meta.workspaceIconOpenSvg || '',
        workspaceIconClosedSvg: meta.workspaceIconClosedSvg || '',
        runningIconSvg: meta.runningIconSvg || '',
        light,
        dark,
        extrasCss,
      });
    } catch (err) {
      console.warn(`[ATK] 跳过无效主题目录 themes/${name}:`, err.message);
    }
  }
  return { themes, extrasMap };
}

let _payloadFileSig = '';
let _payloadCache = null;
let _lastPayloadStatAt = 0;

function computePayloadFileSig() {
  const parts = [];
  for (const f of ['base.css', 'ambient.js', 'runtime.js']) {
    try {
      const st = fs.statSync(path.join(__dirname, f));
      parts.push(`${f}:${st.mtimeMs}:${st.size}`);
    } catch {}
  }
  try {
    const dirs = fs.readdirSync(THEMES_DIR, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort();
    for (const dName of dirs) {
      for (const f of ['theme.json', 'extras.css', 'extras.js']) {
        try {
          const st = fs.statSync(path.join(THEMES_DIR, dName, f));
          parts.push(`${dName}/${f}:${st.mtimeMs}:${st.size}`);
        } catch {}
      }
    }
  } catch {}
  parts.push(`port:${statsServerPort || 18765}`);
  return parts.join('|');
}

function loadPayload() {
  const now = Date.now();
  if (_payloadCache && (now - _lastPayloadStatAt) < 2_500) return _payloadCache;
  _lastPayloadStatAt = now;
  const sig = computePayloadFileSig();
  if (_payloadCache && sig === _payloadFileSig) return _payloadCache;
  const baseCss = fs.readFileSync(path.join(__dirname, 'base.css'), 'utf8');
  const ambientPath = path.join(__dirname, 'ambient.js');
  const ambientJs = fs.existsSync(ambientPath) ? fs.readFileSync(ambientPath, 'utf8') : '';
  const runtimeJs = fs.readFileSync(path.join(__dirname, 'runtime.js'), 'utf8');
  const { themes, extrasMap } = scanThemes();
  const basePort = statsServerPort || 18765;
  // 预加载全部 5 套主题的动效渲染器（各主题位图均已实现按需懒解码与切走释放，无额外显存常驻，切主题零延迟且无需动态注入）
  const extrasCode = [...extrasMap.values()].join('\n');
  const bundle = {
    version: VERSION,
    baseCss,
    themes,
    statsUrl: `http://127.0.0.1:${basePort}/atk-stats`,
    liveUrl: `http://127.0.0.1:${basePort}/atk-live`,
    quotaUrl: `http://127.0.0.1:${basePort}/atk-quota`,
    prefsUrl: `http://127.0.0.1:${basePort}/atk-prefs`,
    assetBaseUrl: `http://127.0.0.1:${basePort}/atk-asset`,
    apiToken: API_TOKEN,
  };
  const bundleJson = JSON.stringify(bundle);
  const hash = crypto.createHash('sha256').update(bundleJson).update('\n').update(ambientJs).update('\n').update(extrasCode).update('\n').update(runtimeJs).digest('hex').slice(0, 16);

  const expr = `(() => {
    if (window.__ATK_HASH__ === ${JSON.stringify(hash)} && document.getElementById('atk-base-style')) {
      return 'already';
    }
    if (typeof window.__ATK_DISPOSE__ === 'function') {
      try { window.__ATK_DISPOSE__(); } catch {}
    }
    window.__ATK_EXTRAS_REGISTRY__ = {};
    window.__ATK_BUNDLE__ = ${bundleJson};
    window.__ATK_HASH__ = ${JSON.stringify(hash)};
    ${ambientJs}
    ${extrasCode}
    ${runtimeJs}
    return 'injected';
  })();`;
  _payloadFileSig = sig;
  _payloadCache = { hash, expr, themeCount: themes.length };
  return _payloadCache;
}

const REMOVE_EXPR = `(() => {
  if (typeof window.__ATK_DISPOSE__ === 'function') window.__ATK_DISPOSE__();
  delete window.__ATK_BUNDLE__;
  delete window.__ATK_HASH__;
  delete window.__ATK_EXTRAS_REGISTRY__;
  delete window.__ATK_AMBIENT_ENGINE__;
  delete window.__ATK_EXTRAS_REFRESH__;
  delete window.__ATK_DISPOSE__;
  return 'removed';
})();`;

let knownWorkingPorts = new Set();
let activeExtraPorts = [];

async function discoverActiveTargets(extraPorts, forceProcScan = false, scanAllPorts = true) {
  const probe = async (ports) => {
    const lists = await Promise.all(
      ports.map(async (port) => {
        const list = await httpGetJson(`http://127.0.0.1:${port}/json/list`, 350);
        return { port, list };
      })
    );
    const out = [];
    const hitPorts = new Set();
    for (const { port, list } of lists) {
      if (!Array.isArray(list)) continue;
      for (const t of list) {
        if (isAntigravityTarget(t)) {
          out.push({ port, target: t });
          hitPorts.add(port);
        }
      }
    }
    return { out, hitPorts };
  };

  // 优先直接探测已知活跃端口或默认端口，避免在 9222 正常连接时反复拉起 PowerShell WMI 进程
  const fastPorts = (!scanAllPorts && knownWorkingPorts.size > 0)
    ? [...new Set([...extraPorts, ...knownWorkingPorts])]
    : [...new Set([...extraPorts, ...knownWorkingPorts, ...cachedProcPorts, ...DEFAULT_PORTS])];

  let { out, hitPorts } = await probe(fastPorts);

  if (out.length === 0) {
    const defaultPorts = [...new Set([...extraPorts, ...cachedProcPorts, ...DEFAULT_PORTS])];
    if (defaultPorts.length > fastPorts.length) {
      ({ out, hitPorts } = await probe(defaultPorts));
    }
  }

  // 仅在显式强制扫描或常规端口全未命中时才回退到 PowerShell 进程命令行扫描
  if (forceProcScan || out.length === 0) {
    const procPorts = await discoverRunningAntigravityPorts(forceProcScan, out.length === 0);
    const extraDiscovered = procPorts.filter((p) => !fastPorts.includes(p));
    if (extraDiscovered.length > 0 || (out.length === 0 && procPorts.length > 0)) {
      const merged = [...new Set([...extraPorts, ...procPorts, ...DEFAULT_PORTS])];
      const res = await probe(merged);
      if (res.out.length > 0) {
        out = res.out;
        hitPorts = res.hitPorts;
      }
    }
  }

  if (hitPorts.size > 0) knownWorkingPorts = hitPorts;
  return out;
}

async function runOnce(extraPorts) {
  const { hash, expr, themeCount } = loadPayload();
  const hits = await discoverActiveTargets(extraPorts, true);
  let injected = 0, already = 0;
  for (const { target } of hits) {
    try {
      const res = await cdpEvaluate(target.webSocketDebuggerUrl, expr);
      if (res === 'injected') injected += 1;
      else if (res === 'already') already += 1;
    } catch {}
  }
  return { ok: true, version: VERSION, hash, themeCount, targetsFound: hits.length, injected, already };
}

async function runRemove(extraPorts) {
  const hits = await discoverActiveTargets(extraPorts, true);
  let removed = 0;
  for (const { target } of hits) {
    try {
      const res = await cdpEvaluate(target.webSocketDebuggerUrl, REMOVE_EXPR);
      if (res === 'removed') removed += 1;
    } catch {}
  }
  return { ok: true, version: VERSION, targetsFound: hits.length, removed };
}

function isPidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; } catch { return false; }
}

// 方案 A：校验 oldPid 对应的进程命令行确实为本框架的 daemon.mjs，区分 yes/no/unknown
function queryDaemonProcessState(pid) {
  if (!isPidAlive(pid)) return 'no';
  if (process.platform === 'win32') {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const ps = `Get-CimInstance Win32_Process -Filter "ProcessId = ${pid}" | Select-Object -ExpandProperty CommandLine`;
        const out = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], {
          encoding: 'utf8', timeout: 2500, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'],
        }).trim();
        if (!out) continue;
        return /daemon\.mjs/i.test(out) ? 'yes' : 'no';
      } catch {}
    }
    return 'unknown';
  }
  try {
    const cmdlinePath = `/proc/${pid}/cmdline`;
    if (fs.existsSync(cmdlinePath)) {
      const raw = fs.readFileSync(cmdlinePath, 'utf8').replace(/\0/g, ' ');
      return /daemon\.mjs/i.test(raw) ? 'yes' : 'no';
    }
  } catch {}
  return 'unknown';
}

function probeLocalHealthPidSync() {
  try {
    const script = "fetch('http://127.0.0.1:18765/health',{signal:AbortSignal.timeout(800)}).then(r=>r.json()).then(j=>console.log(j.pid||'')).catch(()=>{})";
    const out = execFileSync(process.execPath, ['-e', script], {
      encoding: 'utf8', timeout: 1500, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    const p = Number(out);
    return Number.isInteger(p) && p > 0 ? p : null;
  } catch {
    return null;
  }
}

function acquirePidLock() {
  const sleepLockMs = (ms) => {
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); } catch {}
  };
  let acquired = false;
  const deadline = Date.now() + 2000;
  while (Date.now() < deadline) {
    try {
      const fd = fs.openSync(PID_FILE, 'wx');
      try { fs.writeFileSync(fd, String(process.pid), 'utf8'); } finally { fs.closeSync(fd); }
      const written = Number(fs.readFileSync(PID_FILE, 'utf8').trim());
      if (written === process.pid) {
        acquired = true;
        break;
      }
      sleepLockMs(100);
      continue;
    } catch (err) {
      if (!err || err.code !== 'EEXIST') {
        logDaemon('ERROR', `acquirePidLock write failed: ${err?.message || err}`);
        process.exit(DUPLICATE_DAEMON_EXIT_CODE);
      }
      let oldPid = null;
      try {
        const n = Number(fs.readFileSync(PID_FILE, 'utf8').trim());
        if (Number.isInteger(n) && n > 0) oldPid = n;
      } catch {}
      if (!oldPid) {
        try {
          const st = fs.statSync(PID_FILE);
          if (Date.now() - st.mtimeMs < 1500) {
            sleepLockMs(150);
            continue;
          }
        } catch {
          sleepLockMs(100);
          continue;
        }
      }
      if (oldPid && oldPid !== process.pid) {
        let state = queryDaemonProcessState(oldPid);
        if (state === 'unknown') {
          const healthPid = probeLocalHealthPidSync();
          if (healthPid === oldPid) state = 'yes';
        }
        if (state === 'yes') {
          logDaemon('WARN', `acquirePidLock: active daemon already running (pid=${oldPid}), exiting duplicate with code ${DUPLICATE_DAEMON_EXIT_CODE}`);
          process.exit(DUPLICATE_DAEMON_EXIT_CODE);
        }
        if (state === 'unknown') {
          logDaemon('WARN', `acquirePidLock: pid=${oldPid} is alive but command line/health unconfirmed (unknown), waiting conservatively`);
          sleepLockMs(250);
          continue;
        }
        logDaemon('INFO', `acquirePidLock: clearing stale or reused pid=${oldPid}, taking over with pid=${process.pid}`);
      }
      try { fs.unlinkSync(PID_FILE); } catch {}
    }
  }
  if (!acquired) {
    logDaemon('ERROR', `acquirePidLock: failed to acquire lock before deadline, refusing unlocked start (code=${DUPLICATE_DAEMON_EXIT_CODE})`);
    process.exit(DUPLICATE_DAEMON_EXIT_CODE);
  }
  const cleanup = () => {
    try {
      if (fs.existsSync(PID_FILE) && Number(fs.readFileSync(PID_FILE, 'utf8').trim()) === process.pid) {
        fs.unlinkSync(PID_FILE);
      }
    } catch {}
  };
  process.on('exit', (code) => {
    cleanup();
    logDaemon('INFO', `daemon exited (code=${code})`);
  });
  process.on('SIGINT', () => {
    logDaemon('INFO', 'received SIGINT, shutting down');
    cleanup();
    process.exit(0);
  });
  process.on('SIGTERM', () => {
    logDaemon('INFO', 'received SIGTERM, shutting down');
    cleanup();
    process.exit(0);
  });
}

async function runDaemon(extraPorts) {
  activeExtraPorts = Array.isArray(extraPorts) ? extraPorts : [];
  logDaemon('INFO', `starting daemon v${VERSION} (node ${process.version}, platform ${process.platform})`);

  // 方案 B：捕获未处理异常与未处理 Promise 拒绝，写日志但不退出进程
  process.on('uncaughtException', (err) => {
    logDaemon('ERROR', `uncaughtException: ${err?.stack || err}`);
  });
  process.on('unhandledRejection', (reason) => {
    logDaemon('ERROR', `unhandledRejection: ${reason?.stack || reason}`);
  });

  acquirePidLock();
  await startLocalStatsServer(18765, 3);
  snapshotKnownShortcutMtimes();
  maybeHealWindowsShortcuts('startup', true).catch(() => {});
  let cachedPayload = null;
  let tickRunning = false;
  let lastTickErr = '';
  const injectedMap = new Map();
  const injectedAt = new Map();
  let heartbeatTick = 0;
  let lastTargetCount = 0;
  let fastUntil = 0;

  const tick = async () => {
    if (tickRunning) return;
    tickRunning = true;
    try {
      const next = loadPayload();
      const hashChanged = !cachedPayload || next.hash !== cachedPayload.hash;
      cachedPayload = next;
      if (hashChanged) {
        injectedMap.clear();
        injectedAt.clear();
        logDaemon('INFO', `payload loaded (hash=${next.hash}, themes=${next.themeCount})`);
      }
      const hits = await discoverActiveTargets(extraPorts, false, heartbeatTick === 0);
      lastTargetCount = hits.length;
      if (hits.length > 0) {
        recordHealthyExeBaseline();
      }
      if (hits.length === 0 && lastSeenAntigravityProcRunning) {
        maybeHealWindowsShortcuts('proc_no_cdp').catch(() => {});
        maybeAutoRelaunchAfterUpgrade().catch(() => {});
      } else if (heartbeatTick === 0 && hasKnownShortcutChanged()) {
        maybeHealWindowsShortcuts('lnk_mtime_changed', true).catch(() => {});
      }
      const aliveIds = new Set();
      heartbeatTick = (heartbeatTick + 1) % 10;
      const expectedLiveUrl = `http://127.0.0.1:${statsServerPort || 18765}/atk-live`;
      const expectedQuotaUrl = `http://127.0.0.1:${statsServerPort || 18765}/atk-quota`;
      let didInject = false;
      for (const { target } of hits) {
        const tid = target.id || target.webSocketDebuggerUrl;
        aliveIds.add(tid);
        // 已注入且 hash 一致的窗口常规每 10 轮（~35s）探活一次；
        // 注入后的 8s 内每轮都确认一次，捕获启动阶段的页面重载/导航导致注入丢失。
        const lastInjectedAt = injectedAt.get(tid) || 0;
        const verifying = lastInjectedAt > 0 && (Date.now() - lastInjectedAt) < POST_INJECT_VERIFY_MS;
        if (injectedMap.get(tid) === cachedPayload.hash && !verifying && heartbeatTick !== 0) {
          continue;
        }
        let pageState = null;
        try {
          pageState = await cdpEvaluate(
            target.webSocketDebuggerUrl,
            `(() => ({ hash: window.__ATK_HASH__ || '', hasStyle: Boolean(document.getElementById('atk-base-style')), liveUrl: (window.__ATK_BUNDLE__ && window.__ATK_BUNDLE__.liveUrl) || '', quotaUrl: (window.__ATK_BUNDLE__ && window.__ATK_BUNDLE__.quotaUrl) || '' }))()`
          );
        } catch {
          pageState = null;
        }
        if (pageState && pageState.hash === cachedPayload.hash && pageState.hasStyle && pageState.liveUrl === expectedLiveUrl && pageState.quotaUrl === expectedQuotaUrl) {
          injectedMap.set(tid, cachedPayload.hash);
          if (!injectedAt.has(tid)) injectedAt.set(tid, Date.now());
          continue;
        }
        try {
          const res = await cdpEvaluate(target.webSocketDebuggerUrl, cachedPayload.expr);
          if (res === 'injected' || res === 'already') {
            injectedMap.set(tid, cachedPayload.hash);
            injectedAt.set(tid, Date.now());
            didInject = true;
            logDaemon('INFO', `synced target ${tid} (${res}, prevHash=${pageState?.hash || 'empty'}, prevUrl=${pageState?.liveUrl || 'none'} -> hash=${cachedPayload.hash})`);
          }
        } catch (injErr) {
          injectedMap.delete(tid);
          logDaemon('WARN', `inject failed ${tid}: ${injErr?.message || injErr}`);
        }
      }
      for (const tid of injectedMap.keys()) {
        if (!aliveIds.has(tid)) {
          injectedMap.delete(tid);
          injectedAt.delete(tid);
        }
      }
      if (didInject) fastUntil = Math.max(fastUntil, Date.now() + POST_INJECT_VERIFY_MS);
      lastTickErr = '';
    } catch (err) {
      const msg = String(err?.stack || err);
      if (msg !== lastTickErr) {
        lastTickErr = msg;
        logDaemon('ERROR', `tick error: ${msg}`);
      }
    } finally {
      tickRunning = false;
    }
  };

  await tick();
  // 没有窗口时快速轮询（~0.9s），缩短打开 Antigravity 后等待注入的时间；
  // 已注入窗口回到 3.5s 常规节奏，注入后 8s 内保持 ~0.8s 的快速复核。
  const scheduleNext = () => {
    let delay = POLL_INTERVAL_MS;
    if (lastTargetCount === 0) delay = IDLE_POLL_INTERVAL_MS;
    else if (Date.now() < fastUntil) delay = 800;
    setTimeout(async () => {
      await tick();
      scheduleNext();
    }, delay);
  };
  scheduleNext();
}

const { mode, extraPorts } = parseArgs(process.argv);
if (mode === 'once') runOnce(extraPorts).then((r) => console.log(JSON.stringify(r, null, 2)));
else if (mode === 'remove') runRemove(extraPorts).then((r) => console.log(JSON.stringify(r, null, 2)));
else runDaemon(extraPorts);
