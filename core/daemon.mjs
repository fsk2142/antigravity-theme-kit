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
import net from 'node:net';
import path from 'node:path';
import { execFile, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { collectAntigravityStats, collectLiveTelemetry } from './stats-reader.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const THEMES_DIR = path.join(ROOT_DIR, 'themes');
const PID_FILE = path.join(ROOT_DIR, 'daemon.pid');
const LOG_FILE = path.join(ROOT_DIR, 'daemon.log');

const VERSION = '1.0.0';
const DEFAULT_PORTS = [9222, 9223, 9229, 9333];
const POLL_INTERVAL_MS = 3500;
const PROC_SCAN_INTERVAL_MS = 15000;
const LOG_MAX_BYTES = 512 * 1024;
const LOG_KEEP_BYTES = 256 * 1024;
const DUPLICATE_DAEMON_EXIT_CODE = 42;
const STATS_CACHE_TTL_MS = 60_000;
const LIVE_CACHE_TTL_MS = 2_000;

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

function discoverRunningAntigravityPorts(force = false) {
  const now = Date.now();
  if (!force && now - lastProcScanAt < PROC_SCAN_INTERVAL_MS) return Promise.resolve(cachedProcPorts);
  lastProcScanAt = now;
  if (process.platform !== 'win32') return Promise.resolve([]);
  return new Promise((resolve) => {
    const ps = "Get-CimInstance Win32_Process -Filter \"Name LIKE 'Antigravity%'\" | Select-Object -ExpandProperty CommandLine";
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], {
      encoding: 'utf8', timeout: 3500, windowsHide: true,
    }, (err, stdout) => {
      if (err || !stdout) {
        resolve(cachedProcPorts);
        return;
      }
      const ports = new Set();
      const re = /--remote-debugging-port=(\d{2,5})/gi;
      let m;
      while ((m = re.exec(stdout)) !== null) {
        const p = Number(m[1]);
        if (p > 0 && p < 65536) ports.add(p);
      }
      cachedProcPorts = Array.from(ports);
      resolve(cachedProcPorts);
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

function startLocalStatsServer(preferredPort = 18765, retriesLeft = 3) {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
      res.setHeader('Access-Control-Allow-Private-Network', 'true');
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }
      try {
        const u = new URL(req.url || '/', 'http://127.0.0.1');
        const nocache = u.searchParams.get('nocache') === '1';
        if (u.pathname === '/atk-stats') {
          const { json, cached } = getCachedStatsJson(u.searchParams.get('days') || '30', nocache);
          res.setHeader('X-ATK-Cache', cached ? 'HIT' : 'MISS');
          res.writeHead(200);
          res.end(json);
          return;
        }
        if (u.pathname === '/atk-live') {
          const { json, cached } = getCachedLiveJson(u.searchParams.get('cid') || '', nocache);
          res.setHeader('X-ATK-Cache', cached ? 'HIT' : 'MISS');
          res.writeHead(200);
          res.end(json);
          return;
        }
        if (u.pathname === '/atk-prefs') {
          const prefsFile = path.join(ROOT_DIR, 'prefs.json');
          if (req.method === 'POST') {
            let body = '';
            let tooLarge = false;
            req.on('data', (chunk) => {
              body += chunk;
              if (body.length > 65536) tooLarge = true;
            });
            req.on('end', () => {
              if (tooLarge) { res.writeHead(413); res.end('{"ok":false,"error":"payload_too_large"}'); return; }
              try {
                const parsed = JSON.parse(body || '{}');
                if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
                  res.writeHead(400); res.end('{"ok":false,"error":"invalid_json"}'); return;
                }
                const payloadStr = JSON.stringify(parsed, null, 2);
                const tmpFile = `${prefsFile}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}.tmp`;
                try {
                  fs.writeFileSync(tmpFile, payloadStr, 'utf8');
                  fs.renameSync(tmpFile, prefsFile);
                } catch {
                  try { fs.rmSync(tmpFile, { force: true }); } catch {}
                  fs.writeFileSync(prefsFile, payloadStr, 'utf8');
                }
                res.writeHead(200); res.end('{"ok":true}');
              } catch (e) {
                res.writeHead(400); res.end(JSON.stringify({ ok: false, error: String(e?.message || e) }));
              }
            });
            return;
          }
          try {
            const raw = fs.existsSync(prefsFile) ? fs.readFileSync(prefsFile, 'utf8') : '{}';
            JSON.parse(raw);
            res.writeHead(200); res.end(raw);
          } catch {
            res.writeHead(200); res.end('{}');
          }
          return;
        }
        if (u.pathname === '/health') {
          res.writeHead(200);
          res.end(JSON.stringify({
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
        res.writeHead(500);
        res.end(JSON.stringify({ ok: false, error: String(err?.message || err) }));
        return;
      }
      res.writeHead(404);
      res.end(JSON.stringify({ ok: false, error: 'not_found' }));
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
function scanThemes() {
  const themes = [];
  const extrasScripts = [];
  if (!fs.existsSync(THEMES_DIR)) return { themes, extrasScripts };
  const dirs = fs.readdirSync(THEMES_DIR, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort();
  // 优先读取各主题 theme.json 中的可选 order 字段，未配置时回退默认内置顺序 + 字母序，新增主题无需改动核心代码
  const defaultOrder = ['netease-red', 'meadow-soft', 'spring-blossom', 'summer-rain', 'autumn-maple', 'winter-snow'];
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
          extrasScripts.push(`try {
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
  return { themes, extrasScripts };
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
  if (_payloadCache && (now - _lastPayloadStatAt) < 10_000) return _payloadCache;
  _lastPayloadStatAt = now;
  const sig = computePayloadFileSig();
  if (_payloadCache && sig === _payloadFileSig) return _payloadCache;
  const baseCss = fs.readFileSync(path.join(__dirname, 'base.css'), 'utf8');
  const ambientPath = path.join(__dirname, 'ambient.js');
  const ambientJs = fs.existsSync(ambientPath) ? fs.readFileSync(ambientPath, 'utf8') : '';
  const runtimeJs = fs.readFileSync(path.join(__dirname, 'runtime.js'), 'utf8');
  const { themes, extrasScripts } = scanThemes();
  const basePort = statsServerPort || 18765;
  const bundle = {
    version: VERSION,
    baseCss,
    themes,
    statsUrl: `http://127.0.0.1:${basePort}/atk-stats`,
    liveUrl: `http://127.0.0.1:${basePort}/atk-live`,
    prefsUrl: `http://127.0.0.1:${basePort}/atk-prefs`,
  };
  const bundleJson = JSON.stringify(bundle);
  const extrasCode = extrasScripts.join('\n;\n');
  const hash = crypto.createHash('sha256').update(bundleJson).update('\n').update(ambientJs).update('\n').update(extrasCode).update('\n').update(runtimeJs).digest('hex').slice(0, 16);

  const expr = `(() => {
    if (window.__ATK_HASH__ === ${JSON.stringify(hash)} && document.getElementById('atk-base-style')) {
      return 'already';
    }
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
  return 'removed';
})();`;

let knownWorkingPorts = new Set();

async function discoverActiveTargets(extraPorts, forceProcScan = false, scanAllPorts = true) {
  const procPorts = await discoverRunningAntigravityPorts(forceProcScan);
  const fullPorts = [...new Set([...extraPorts, ...procPorts, ...DEFAULT_PORTS])];
  const probePorts = (!scanAllPorts && knownWorkingPorts.size > 0)
    ? [...new Set([...extraPorts, ...knownWorkingPorts])]
    : fullPorts;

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

  let { out, hitPorts } = await probe(probePorts);
  if (out.length === 0 && probePorts.length < fullPorts.length) {
    ({ out, hitPorts } = await probe(fullPorts));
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

// 方案 A：校验 oldPid 对应的进程命令行确实为本框架的 daemon.mjs，防止 Windows PID 复用导致新守护静默自杀
function isDaemonProcess(pid) {
  if (!isPidAlive(pid)) return false;
  if (process.platform === 'win32') {
    try {
      const ps = `Get-CimInstance Win32_Process -Filter "ProcessId = ${pid}" | Select-Object -ExpandProperty CommandLine`;
      const out = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], {
        encoding: 'utf8', timeout: 2500, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'],
      }).trim();
      if (!out) return false;
      return /daemon\.mjs/i.test(out);
    } catch {
      return true;
    }
  }
  try {
    const cmdlinePath = `/proc/${pid}/cmdline`;
    if (fs.existsSync(cmdlinePath)) {
      const raw = fs.readFileSync(cmdlinePath, 'utf8').replace(/\0/g, ' ');
      return /daemon\.mjs/i.test(raw);
    }
  } catch {}
  return true;
}

function acquirePidLock() {
  try {
    if (fs.existsSync(PID_FILE)) {
      const oldPid = Number(fs.readFileSync(PID_FILE, 'utf8').trim());
      if (oldPid && oldPid !== process.pid) {
        if (isDaemonProcess(oldPid)) {
          logDaemon('WARN', `acquirePidLock: active daemon already running (pid=${oldPid}), exiting duplicate with code ${DUPLICATE_DAEMON_EXIT_CODE}`);
          process.exit(DUPLICATE_DAEMON_EXIT_CODE);
        } else {
          logDaemon('INFO', `acquirePidLock: ignoring stale or reused pid=${oldPid}, taking over with pid=${process.pid}`);
        }
      }
    }
    fs.writeFileSync(PID_FILE, String(process.pid), 'utf8');
  } catch (err) {
    logDaemon('ERROR', `acquirePidLock write failed: ${err?.message || err}`);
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
  let cachedPayload = null;
  let tickRunning = false;
  let lastTickErr = '';
  const injectedMap = new Map();
  let heartbeatTick = 0;

  const tick = async () => {
    if (tickRunning) return;
    tickRunning = true;
    try {
      const next = loadPayload();
      if (!cachedPayload || next.hash !== cachedPayload.hash) {
        cachedPayload = next;
        injectedMap.clear();
        logDaemon('INFO', `payload loaded (hash=${next.hash}, themes=${next.themeCount})`);
      }
      const hits = await discoverActiveTargets(extraPorts, false, heartbeatTick === 0);
      const aliveIds = new Set();
      heartbeatTick = (heartbeatTick + 1) % 5;
      const expectedLiveUrl = `http://127.0.0.1:${statsServerPort || 18765}/atk-live`;
      for (const { target } of hits) {
        const tid = target.id || target.webSocketDebuggerUrl;
        aliveIds.add(tid);
        // 已注入且 hash 一致的窗口每 5 轮（~17.5s）做一次 CDP 探活，减少 80% 主线程 WebSocket 打断
        if (injectedMap.get(tid) === cachedPayload.hash && heartbeatTick !== 0) {
          continue;
        }
        let pageState = null;
        try {
          pageState = await cdpEvaluate(
            target.webSocketDebuggerUrl,
            `(() => ({ hash: window.__ATK_HASH__ || '', hasStyle: Boolean(document.getElementById('atk-base-style')), liveUrl: (window.__ATK_BUNDLE__ && window.__ATK_BUNDLE__.liveUrl) || '' }))()`
          );
        } catch {
          pageState = null;
        }
        if (pageState && pageState.hash === cachedPayload.hash && pageState.hasStyle && pageState.liveUrl === expectedLiveUrl) {
          injectedMap.set(tid, cachedPayload.hash);
          continue;
        }
        try {
          const res = await cdpEvaluate(target.webSocketDebuggerUrl, cachedPayload.expr);
          if (res === 'injected' || res === 'already') {
            injectedMap.set(tid, cachedPayload.hash);
            logDaemon('INFO', `synced target ${tid} (${res}, prevHash=${pageState?.hash || 'empty'}, prevUrl=${pageState?.liveUrl || 'none'} -> hash=${cachedPayload.hash})`);
          }
        } catch (injErr) {
          injectedMap.delete(tid);
          logDaemon('WARN', `inject failed ${tid}: ${injErr?.message || injErr}`);
        }
      }
      for (const tid of injectedMap.keys()) {
        if (!aliveIds.has(tid)) injectedMap.delete(tid);
      }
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
  setInterval(tick, POLL_INTERVAL_MS);
}

const { mode, extraPorts } = parseArgs(process.argv);
if (mode === 'once') runOnce(extraPorts).then((r) => console.log(JSON.stringify(r, null, 2)));
else if (mode === 'remove') runRemove(extraPorts).then((r) => console.log(JSON.stringify(r, null, 2)));
else runDaemon(extraPorts);
