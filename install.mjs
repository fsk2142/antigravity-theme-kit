#!/usr/bin/env node
/**
 * Antigravity Theme Kit — 统一一键安装 / 卸载 / 状态检查器 (v1.0.0)
 *
 * 完整部署 core/ 底座 + themes/ 全部主题包 + plugins/atk-rhythm-stats/ 官方 Sidecar 插件。
 * 用法：
 *   node install.mjs install    # 一键安装并启动后台轻量 CDP 守护（含 Windows 看门狗）
 *   node install.mjs status     # 查看安装状态、已加载主题数与守护进程状态
 *   node install.mjs inject     # 手动立即向已打开窗口注入一次
 *   node install.mjs uninstall  # 完整卸载（实时还原窗口 + 移除原生插件 + 清理自启 + 还原快捷方式）
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const VERSION = '1.0.0';
const INSTALL_DIR = path.join(os.homedir(), '.antigravity-theme-kit');
const MANIFEST_FILE = path.join(INSTALL_DIR, '.kit-manifest.json');
const PID_FILE = path.join(INSTALL_DIR, 'daemon.pid');
const STOP_FILE = path.join(INSTALL_DIR, 'daemon.stop');
const LOG_FILE = path.join(INSTALL_DIR, 'daemon.log');
const LNK_BACKUP_FILE = path.join(INSTALL_DIR, '.lnk-backups.json');
const HOST_PLUGINS_DIR = path.join(os.homedir(), '.gemini', 'config', 'plugins');
const NATIVE_PLUGIN_NAME = 'atk-rhythm-stats';
const NATIVE_PLUGIN_DEST = path.join(HOST_PLUGINS_DIR, NATIVE_PLUGIN_NAME);
const DEFAULT_CDP_PORT = 9222;

const STARTUP_DIR =
  process.platform === 'win32'
    ? path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup')
    : '';
const STARTUP_VBS = STARTUP_DIR ? path.join(STARTUP_DIR, 'AntigravityThemeKit.vbs') : '';

function isPidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; } catch { return false; }
}

function isOurDaemonPid(pid) {
  if (!isPidAlive(pid)) return false;
  try {
    if (process.platform === 'win32') {
      const out = execFileSync('powershell.exe', [
        '-NoProfile', '-NonInteractive', '-Command',
        `(Get-CimInstance Win32_Process -Filter "ProcessId = ${pid}" -ErrorAction SilentlyContinue).CommandLine`,
      ], { encoding: 'utf8', timeout: 3000, windowsHide: true }).trim();
      return /daemon\.mjs/i.test(out);
    }
    const cmdlinePath = `/proc/${pid}/cmdline`;
    if (fs.existsSync(cmdlinePath)) {
      return /daemon\.mjs/i.test(fs.readFileSync(cmdlinePath, 'utf8'));
    }
  } catch {}
  return false;
}

function readDaemonPid() {
  try {
    if (!fs.existsSync(PID_FILE)) return null;
    const pid = Number(fs.readFileSync(PID_FILE, 'utf8').trim());
    return Number.isInteger(pid) && pid > 0 ? pid : null;
  } catch { return null; }
}

function sleepSync(ms) {
  try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); } catch {}
}

function stopWatchdogAndOrphansWindows() {
  if (process.platform !== 'win32') return;
  const ps = `
$ErrorActionPreference = 'SilentlyContinue'
Get-CimInstance Win32_Process -Filter "Name = 'wscript.exe'" |
  Where-Object { $_.CommandLine -like '*AntigravityThemeKit.vbs*' } |
  ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" |
  Where-Object { $_.CommandLine -like '*.antigravity-theme-kit*daemon.mjs*' } |
  ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
`;
  try {
    execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], {
      timeout: 5000, windowsHide: true, stdio: 'ignore',
    });
  } catch {}
}

function stopDaemon() {
  // 写入停止哨兵，防止看门狗在停止期间自动拉起新守护
  try {
    fs.mkdirSync(INSTALL_DIR, { recursive: true });
    fs.writeFileSync(STOP_FILE, String(Date.now()), 'utf8');
  } catch {}

  const pid = readDaemonPid();
  if (pid && isOurDaemonPid(pid)) {
    try { process.kill(pid, 'SIGTERM'); } catch {}
    // 等待旧守护进程真正退出并释放本地 18765 端口，避免新进程回退随机端口导致底栏遥测失联显示「待机中」
    const deadline = Date.now() + 1800;
    while (Date.now() < deadline && isPidAlive(pid)) {
      sleepSync(60);
    }
    if (isPidAlive(pid)) {
      try { process.kill(pid, 'SIGKILL'); } catch {}
      sleepSync(120);
    }
  }
  stopWatchdogAndOrphansWindows();
  try { if (fs.existsSync(PID_FILE)) fs.unlinkSync(PID_FILE); } catch {}
}

function copyDirRecursive(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const ent of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, ent.name);
    const d = path.join(dst, ent.name);
    if (ent.isDirectory()) copyDirRecursive(s, d);
    else if (ent.isFile()) fs.copyFileSync(s, d);
  }
}

// 方案 C：Windows 静默看门狗循环，守护进程若意外退出 3 秒后自动拉起；
// 当 daemon.stop 存在（主动停止/卸载）或返回码为 42（已有活跃实例）时立即退出。
function writeStartupVbs() {
  if (process.platform !== 'win32' || !STARTUP_DIR) return false;
  fs.mkdirSync(STARTUP_DIR, { recursive: true });
  const nodeExe = process.execPath.replace(/"/g, '""');
  const daemonPath = path.join(INSTALL_DIR, 'core', 'daemon.mjs').replace(/"/g, '""');
  const stopPath = STOP_FILE.replace(/"/g, '""');
  const vbs = [
    'Set WshShell = CreateObject("WScript.Shell")',
    'Set fso = CreateObject("Scripting.FileSystemObject")',
    `stopFile = "${stopPath}"`,
    `cmd = """${nodeExe}"" ""${daemonPath}"""`,
    'Do While Not fso.FileExists(stopFile)',
    '  rc = WshShell.Run(cmd, 0, True)',
    '  If fso.FileExists(stopFile) Or rc = 42 Then Exit Do',
    '  WScript.Sleep 3000',
    'Loop',
    '',
  ].join('\r\n');
  // 使用 UTF-16LE + BOM 写入，防止中文用户名路径在 Windows WSH 中乱码
  const u16 = Buffer.concat([Buffer.from([0xFF, 0xFE]), Buffer.from(vbs, 'utf16le')]);
  fs.writeFileSync(STARTUP_VBS, u16);
  return true;
}

function patchWindowsShortcuts() {
  if (process.platform !== 'win32') return { patched: [], skipped: [] };
  const psScript = `
$ErrorActionPreference = 'SilentlyContinue'
$wsh = New-Object -ComObject WScript.Shell
$roots = @(
  [Environment]::GetFolderPath('Desktop'),
  [Environment]::GetFolderPath('Programs'),
  (Join-Path $env:APPDATA 'Microsoft\\Internet Explorer\\Quick Launch\\User Pinned\\TaskBar')
) | Where-Object { $_ -and (Test-Path $_) }
$results = @()
foreach ($r in $roots) {
  Get-ChildItem -Path $r -Filter '*Antigravity*.lnk' -Recurse -ErrorAction SilentlyContinue | ForEach-Object {
    try {
      $sc = $wsh.CreateShortcut($_.FullName)
      if ([string]$sc.TargetPath -match 'Antigravity.*\\.exe$') {
        $origArgs = [string]$sc.Arguments
        if ($origArgs -match '--remote-debugging-port=') {
          $results += [PSCustomObject]@{ path = $_.FullName; action = 'already_has_cdp'; origArgs = $origArgs }
        } else {
          $newArgs = if ([string]::IsNullOrWhiteSpace($origArgs)) { "--remote-debugging-port=${DEFAULT_CDP_PORT}" } else { "$origArgs --remote-debugging-port=${DEFAULT_CDP_PORT}" }
          $sc.Arguments = $newArgs
          $sc.Save()
          $results += [PSCustomObject]@{ path = $_.FullName; action = 'patched'; origArgs = $origArgs }
        }
      }
    } catch {}
  }
}
$results | ConvertTo-Json -Compress
`;
  try {
    const out = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', psScript], {
      encoding: 'utf8', timeout: 8000, windowsHide: true,
    }).trim();
    if (!out) return { patched: [], skipped: [] };
    const parsed = JSON.parse(out);
    const arr = Array.isArray(parsed) ? parsed : [parsed];
    const backups = fs.existsSync(LNK_BACKUP_FILE) ? JSON.parse(fs.readFileSync(LNK_BACKUP_FILE, 'utf8')) : {};
    const patched = [], skipped = [];
    for (const item of arr) {
      if (item.action === 'patched') {
        if (!(item.path in backups)) backups[item.path] = item.origArgs;
        patched.push(item.path);
      } else skipped.push(item.path);
    }
    fs.writeFileSync(LNK_BACKUP_FILE, JSON.stringify(backups, null, 2), 'utf8');
    return { patched, skipped };
  } catch {
    return { patched: [], skipped: [] };
  }
}

function restoreWindowsShortcuts() {
  if (process.platform !== 'win32' || !fs.existsSync(LNK_BACKUP_FILE)) return [];
  try {
    const backups = JSON.parse(fs.readFileSync(LNK_BACKUP_FILE, 'utf8'));
    const restored = [];
    for (const [lnkPath, origArgs] of Object.entries(backups)) {
      if (!fs.existsSync(lnkPath)) continue;
      const ps = '$wsh = New-Object -ComObject WScript.Shell; $sc = $wsh.CreateShortcut($env:ATK_LNK_PATH); $sc.Arguments = $env:ATK_LNK_ARGS; $sc.Save()';
      try {
        execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], {
          timeout: 5000, windowsHide: true,
          env: { ...process.env, ATK_LNK_PATH: lnkPath, ATK_LNK_ARGS: String(origArgs || '') },
        });
        restored.push(lnkPath);
      } catch {}
    }
    return restored;
  } catch { return []; }
}


// 镜像同步目录：先清空旧文件再复制，避免升级后废弃文件残留
function syncDirMirror(src, dst) {
  if (fs.existsSync(dst)) {
    try { fs.rmSync(dst, { recursive: true, force: true }); } catch {}
  }
  copyDirRecursive(src, dst);
}

// 同步内置主题：清理上次安装记录中已废弃的内置主题，同时保留用户自建的自定义主题目录
function syncBundledThemes(srcThemesDir, dstThemesDir) {
  fs.mkdirSync(dstThemesDir, { recursive: true });
  let prevBundled = [];
  if (fs.existsSync(MANIFEST_FILE)) {
    try {
      const m = JSON.parse(fs.readFileSync(MANIFEST_FILE, 'utf8'));
      if (Array.isArray(m.bundledThemes)) prevBundled = m.bundledThemes;
    } catch {}
  }
  const LEGACY_THEME_DIRS = new Set(['netease-red', 'meadow-soft', 'spring-blossom', 'summer-rain', 'autumn-maple', 'winter-snow']);
  const allSrcDirs = fs.readdirSync(srcThemesDir, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name);
  const hasRenamedThemes = allSrcDirs.some((n) => ['crimson-vinyl', 'violet-bloom', 'willow-rain', 'autumn-grove', 'snow-sled'].includes(n));
  const nextBundled = hasRenamedThemes ? allSrcDirs.filter((n) => !LEGACY_THEME_DIRS.has(n)) : allSrcDirs;

  // 若本地源码目录覆盖安装了新名主题，顺手清理旧名主题目录防止重复注册
  if (hasRenamedThemes) {
    for (const legacyName of LEGACY_THEME_DIRS) {
      const legacyDst = path.join(dstThemesDir, legacyName);
      if (fs.existsSync(legacyDst)) {
        try { fs.rmSync(legacyDst, { recursive: true, force: true }); } catch {}
      }
      // 仅清理安装目录中的旧名主题，不修改源码仓库目录
    }
  }

  for (const oldName of prevBundled) {
    if (!nextBundled.includes(oldName)) {
      try { fs.rmSync(path.join(dstThemesDir, oldName), { recursive: true, force: true }); } catch {}
    }
  }
  for (const name of nextBundled) {
    syncDirMirror(path.join(srcThemesDir, name), path.join(dstThemesDir, name));
  }
  fs.writeFileSync(MANIFEST_FILE, JSON.stringify({ version: VERSION, bundledThemes: nextBundled }, null, 2), 'utf8');
}

function installNativeSidecarPlugin() {
  const srcDir = path.join(__dirname, 'plugins', NATIVE_PLUGIN_NAME);
  if (!fs.existsSync(srcDir)) return { installed: false };
  try {
    syncDirMirror(srcDir, NATIVE_PLUGIN_DEST);
    const sj = path.join(NATIVE_PLUGIN_DEST, 'sidecars', 'rhythm_stats', 'sidecar.json');
    // Windows 下写入精确 Node 路径，彻底绕开 Antigravity 2.38.0+ agy-node.cmd 中文用户名路径截断问题
    if (process.platform === 'win32' && fs.existsSync(sj)) {
      const parsed = JSON.parse(fs.readFileSync(sj, 'utf8'));
      parsed.command = process.execPath;
      fs.writeFileSync(sj, JSON.stringify(parsed, null, 2) + '\n', 'utf8');
    }
    return { installed: true, dest: NATIVE_PLUGIN_DEST };
  } catch (err) {
    return { installed: false, error: String(err?.message || err) };
  }
}

function uninstallNativeSidecarPlugin() {
  if (!fs.existsSync(NATIVE_PLUGIN_DEST)) return false;
  try { fs.rmSync(NATIVE_PLUGIN_DEST, { recursive: true, force: true }); return true; } catch { return false; }
}

function startDaemonDetached() {
  try { if (fs.existsSync(STOP_FILE)) fs.unlinkSync(STOP_FILE); } catch {}
  try { if (fs.existsSync(PID_FILE)) fs.unlinkSync(PID_FILE); } catch {}

  if (process.platform === 'win32' && STARTUP_VBS && fs.existsSync(STARTUP_VBS)) {
    const child = spawn('wscript.exe', ['//B', '//Nologo', STARTUP_VBS], {
      cwd: INSTALL_DIR, detached: true, stdio: 'ignore', windowsHide: true,
    });
    child.unref();
    const deadline = Date.now() + 4000;
    while (Date.now() < deadline) {
      const pid = readDaemonPid();
      if (pid && isOurDaemonPid(pid)) return pid;
      sleepSync(120);
    }
    return readDaemonPid() || null;
  }

  const daemonPath = path.join(INSTALL_DIR, 'core', 'daemon.mjs');
  const child = spawn(process.execPath, [daemonPath], {
    cwd: INSTALL_DIR, detached: true, stdio: 'ignore', windowsHide: true,
  });
  child.unref();
  const deadline = Date.now() + 1500;
  while (Date.now() < deadline) {
    const pid = readDaemonPid();
    if (pid && isPidAlive(pid)) return pid;
    sleepSync(100);
  }
  return child.pid;
}

function runDaemonFlag(flag) {
  const daemonPath = fs.existsSync(path.join(INSTALL_DIR, 'core', 'daemon.mjs'))
    ? path.join(INSTALL_DIR, 'core', 'daemon.mjs')
    : path.join(__dirname, 'core', 'daemon.mjs');
  try {
    const out = execFileSync(process.execPath, [daemonPath, flag], {
      encoding: 'utf8', timeout: 10000, windowsHide: true,
    }).trim();
    return out ? JSON.parse(out) : null;
  } catch { return null; }
}

function cmdInstall() {
  stopDaemon();
  fs.mkdirSync(INSTALL_DIR, { recursive: true });
  syncDirMirror(path.join(__dirname, 'core'), path.join(INSTALL_DIR, 'core'));
  syncBundledThemes(path.join(__dirname, 'themes'), path.join(INSTALL_DIR, 'themes'));
  if (fs.existsSync(path.join(__dirname, 'package.json'))) {
    fs.copyFileSync(path.join(__dirname, 'package.json'), path.join(INSTALL_DIR, 'package.json'));
  }
  // 复制 install.mjs 到安装目录，确保即使删掉源码仓库也能执行卸载/状态检查
  try {
    const selfDst = path.join(INSTALL_DIR, 'install.mjs');
    if (path.resolve(__filename) !== path.resolve(selfDst)) fs.copyFileSync(__filename, selfDst);
  } catch {}
  const nativePlugin = installNativeSidecarPlugin();
  const startupInstalled = writeStartupVbs();
  const shortcuts = patchWindowsShortcuts();
  const daemonPid = startDaemonDetached();
  sleepSync(300);
  const liveInject = runDaemonFlag('--once');

  const [nvMaj, nvMin] = String(process.versions.node || '0.0').split('.').map(Number);
  const nodeVersionWarning = (nvMaj < 22 || (nvMaj === 22 && nvMin < 13))
    ? `当前 Node.js 为 v${process.versions.node}；主题配色可正常使用，但离线 SQLite 用量统计与实时速度胶囊需要 Node.js >= 22.13.0。`
    : null;

  console.log(JSON.stringify({
    ok: true, action: 'install', version: VERSION, installDir: INSTALL_DIR,
    ...(nodeVersionWarning ? { nodeVersionWarning } : {}),
    daemonPid, watchdogEnabled: Boolean(startupInstalled), logFile: LOG_FILE,
    nativePlugin, startupInstalled,
    shortcutsPatched: shortcuts.patched, shortcutsAlreadyWithCdp: shortcuts.skipped,
    liveInject,
    tip: liveInject && liveInject.targetsFound > 0
      ? '已直接注入运行中的 Antigravity，立即生效（原生用量统计插件需重启一次 Antigravity 加载）！'
      : '请通过桌面或开始菜单快捷方式重启一次 Antigravity 即可自动生效。',
  }, null, 2));
}

function cmdStatus() {
  const installed = fs.existsSync(path.join(INSTALL_DIR, 'core', 'daemon.mjs'));
  const pid = readDaemonPid();
  const themesDir = path.join(INSTALL_DIR, 'themes');
  const installedThemes = fs.existsSync(themesDir)
    ? fs.readdirSync(themesDir, { withFileTypes: true }).filter((d) => d.isDirectory() && fs.existsSync(path.join(themesDir, d.name, 'theme.json'))).map((d) => d.name)
    : [];
  console.log(JSON.stringify({
    ok: installed && Boolean(pid && isPidAlive(pid)),
    action: 'status', version: VERSION, installed, installDir: INSTALL_DIR,
    installedThemes, daemonPid: pid, daemonAlive: Boolean(pid && isPidAlive(pid)),
    logFile: LOG_FILE, logExists: fs.existsSync(LOG_FILE),
    nativePluginInstalled: fs.existsSync(path.join(NATIVE_PLUGIN_DEST, 'plugin.json')),
    startupAutoLaunch: Boolean(STARTUP_VBS && fs.existsSync(STARTUP_VBS)),
  }, null, 2));
}

function cmdUninstall() {
  const liveRemove = runDaemonFlag('--remove');
  stopDaemon();
  const nativePluginRemoved = uninstallNativeSidecarPlugin();
  const restoredShortcuts = restoreWindowsShortcuts();
  if (STARTUP_VBS && fs.existsSync(STARTUP_VBS)) { try { fs.unlinkSync(STARTUP_VBS); } catch {} }
  const statsIdx = path.join(os.homedir(), '.gemini', 'antigravity', '.atk-stats-index.json');
  if (fs.existsSync(statsIdx)) { try { fs.unlinkSync(statsIdx); } catch {} }
  if (fs.existsSync(INSTALL_DIR)) { try { fs.rmSync(INSTALL_DIR, { recursive: true, force: true }); } catch {} }
  console.log(JSON.stringify({
    ok: true, action: 'uninstall', version: VERSION,
    liveRemove, nativePluginRemoved, restoredShortcuts, removedDir: INSTALL_DIR,
  }, null, 2));
}

const cmd = (process.argv[2] || 'help').toLowerCase();
if (cmd === 'install') cmdInstall();
else if (cmd === 'status') cmdStatus();
else if (cmd === 'uninstall') cmdUninstall();
else if (cmd === 'inject') console.log(JSON.stringify(runDaemonFlag('--once'), null, 2));
else {
  console.log(`Antigravity Theme Kit · 轻量可扩展主题框架安装器 (v${VERSION})
用法：
  node install.mjs install    一键安装底座、全部主题与原生用量统计插件
  node install.mjs status     查看安装状态、已加载主题列表与守护进程
  node install.mjs inject     立即向已打开的 Antigravity 注入一次
  node install.mjs uninstall  完整卸载并还原窗口、原生插件与快捷方式`);
}
