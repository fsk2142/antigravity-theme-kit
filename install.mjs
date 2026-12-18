#!/usr/bin/env node
/**
 * Antigravity Theme Kit — 统一一键安装 / 卸载 / 状态检查器 (v1.0.0)
 *
 * 完整部署 core/ 底座 + themes/ 全部主题包 + plugins/atk-rhythm-stats/ 官方 Sidecar 插件。
 * 用法：
 *   node install.mjs install    # 一键安装并启动后台轻量 CDP 守护（含 Windows 看门狗）
 *   node install.mjs status     # 查看安装状态、已加载主题数与守护进程状态
 *   node install.mjs inject     # 手动立即向已打开窗口注入一次
 *   node install.mjs relaunch   # 修补快捷方式并带参平滑重启 Antigravity（更新后立即生效）
 *   node install.mjs uninstall  # 完整卸载（实时还原窗口 + 移除原生插件 + 清理自启 + 还原快捷方式）
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const VERSION = '1.1.1';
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
const LAUNCHER_VBS = path.join(INSTALL_DIR, 'launch-daemon.vbs');
const SCHEDULED_TASK_NAME = 'AntigravityThemeKitDaemon';

function isPidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; } catch { return false; }
}

function queryOurDaemonPidState(pid) {
  if (!isPidAlive(pid)) return 'no';
  try {
    if (process.platform === 'win32') {
      const out = execFileSync('powershell.exe', [
        '-NoProfile', '-NonInteractive', '-Command',
        `(Get-CimInstance Win32_Process -Filter "ProcessId = ${pid}" -ErrorAction SilentlyContinue).CommandLine`,
      ], { encoding: 'utf8', timeout: 3000, windowsHide: true }).trim();
      if (!out) return 'unknown';
      return /daemon\.mjs/i.test(out) ? 'yes' : 'no';
    }
    const cmdlinePath = `/proc/${pid}/cmdline`;
    if (fs.existsSync(cmdlinePath)) {
      return /daemon\.mjs/i.test(fs.readFileSync(cmdlinePath, 'utf8')) ? 'yes' : 'no';
    }
  } catch {
    return 'unknown';
  }
  return 'unknown';
}

function isOurDaemonPid(pid) {
  return queryOurDaemonPidState(pid) === 'yes';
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

function isNodeProcessWindows(pid) {
  if (process.platform !== 'win32' || !Number.isInteger(pid) || pid <= 0) return false;
  try {
    const out = execFileSync('tasklist.exe', ['/FI', `PID eq ${pid}`, '/FO', 'CSV', '/NH'], {
      encoding: 'utf8', timeout: 2500, windowsHide: true,
    }).trim();
    return /"node\.exe"/i.test(out);
  } catch {
    return false;
  }
}

function forceKillPid(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return;
  try { process.kill(pid, 'SIGKILL'); } catch {}
  if (process.platform === 'win32' && isPidAlive(pid)) {
    try {
      execFileSync('taskkill.exe', ['/F', '/PID', String(pid)], {
        timeout: 3000, windowsHide: true, stdio: 'ignore',
      });
    } catch {}
  }
}

function stopDaemon() {
  // 写入停止哨兵，防止看门狗在停止期间自动拉起新守护
  try {
    fs.mkdirSync(INSTALL_DIR, { recursive: true });
    fs.writeFileSync(STOP_FILE, String(Date.now()), 'utf8');
  } catch {}

  const pid = readDaemonPid();
  const pidState = pid ? queryOurDaemonPidState(pid) : 'no';
  const canKill = pid && (pidState === 'yes' || (pidState === 'unknown' && isNodeProcessWindows(pid)));
  if (canKill) {
    try { process.kill(pid, 'SIGTERM'); } catch {}
    // 等待旧守护进程真正退出并释放本地 18765 端口，避免新进程回退随机端口导致底栏遥测失联显示「待机中」
    const deadline = Date.now() + 1800;
    while (Date.now() < deadline && isPidAlive(pid)) {
      sleepSync(60);
    }
    if (isPidAlive(pid)) {
      forceKillPid(pid);
      sleepSync(180);
    }
  }
  stopWatchdogAndOrphansWindows();
  const stillAlive = Boolean(pid && isPidAlive(pid) && queryOurDaemonPidState(pid) !== 'no');
  if (!stillAlive) {
    try { if (fs.existsSync(PID_FILE)) fs.unlinkSync(PID_FILE); } catch {}
  }
  return { stopped: !stillAlive, remainingPid: stillAlive ? pid : null };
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

// 精简双件套：单次静默拉起脚本（供 Windows 计划任务调用，0 黑框闪现、不常驻 wscript.exe）
function writeLauncherVbs() {
  if (process.platform !== 'win32') return false;
  fs.mkdirSync(INSTALL_DIR, { recursive: true });
  const nodeExe = process.execPath.replace(/"/g, '""');
  const daemonPath = path.join(INSTALL_DIR, 'core', 'daemon.mjs').replace(/"/g, '""');
  const stopPath = STOP_FILE.replace(/"/g, '""');
  const vbs = [
    'Set WshShell = CreateObject("WScript.Shell")',
    'Set fso = CreateObject("Scripting.FileSystemObject")',
    `stopFile = "${stopPath}"`,
    `cmd = """${nodeExe}"" ""${daemonPath}"""`,
    'If Not fso.FileExists(stopFile) Then',
    '  WshShell.Run cmd, 0, False',
    'End If',
    '',
  ].join('\r\n');
  const u16 = Buffer.concat([Buffer.from([0xFF, 0xFE]), Buffer.from(vbs, 'utf16le')]);
  fs.writeFileSync(LAUNCHER_VBS, u16);
  return true;
}

// 非提权 Windows 计划任务：登录自启 + 每 5 分钟周期保活（显式 StopAtDurationEnd=$false 并回读校验）
function registerScheduledTask() {
  if (process.platform !== 'win32') return false;
  try {
    writeLauncherVbs();
    const ps = `
$ErrorActionPreference = 'Stop'
$taskName = '${SCHEDULED_TASK_NAME}'
$q = [char]34
$launcher = $env:ATK_LAUNCHER_VBS
$action = New-ScheduledTaskAction -Execute 'wscript.exe' -Argument "//B //Nologo $q$launcher$q"
$user = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
$t1 = New-ScheduledTaskTrigger -AtLogOn -User $user
$t2 = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 5)
$t2.Repetition.StopAtDurationEnd = $false
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Minutes 0) -MultipleInstances IgnoreNew
$principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
Register-ScheduledTask -TaskName $taskName -Action $action -Trigger @($t1, $t2) -Settings $settings -Principal $principal -Force | Out-Null
$verify = Get-ScheduledTask -TaskName $taskName
$hasPt5m = $false
foreach ($tr in @($verify.Triggers)) {
  if ($tr.Repetition -and $tr.Repetition.Interval -eq 'PT5M' -and ($tr.Repetition.StopAtDurationEnd -eq $false)) {
    $hasPt5m = $true
  }
}
if ($hasPt5m) { Write-Output 'VERIFIED_OK' } else { Write-Output 'VERIFY_FAIL' }
`;
    const out = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], {
      encoding: 'utf8', timeout: 8000, windowsHide: true,
      env: { ...process.env, ATK_LAUNCHER_VBS: LAUNCHER_VBS },
    }).trim();
    if (out.includes('VERIFIED_OK')) return true;
    unregisterScheduledTask();
    return false;
  } catch {
    try { unregisterScheduledTask(); } catch {}
    return false;
  }
}

function getScheduledTaskState() {
  if (process.platform !== 'win32') return 'NO';
  try {
    const out = execFileSync('powershell.exe', [
      '-NoProfile', '-NonInteractive', '-Command',
      `try { if (Get-ScheduledTask -TaskName '${SCHEDULED_TASK_NAME}' -ErrorAction Stop) { 'YES' } } catch { if ($_.Exception.Message -match 'No MSFT_ScheduledTask|找不到|not found') { 'NO' } else { 'UNKNOWN' } }`,
    ], { encoding: 'utf8', timeout: 4000, windowsHide: true }).trim();
    if (out === 'YES' || out === 'NO') return out;
    return 'UNKNOWN';
  } catch {
    return 'UNKNOWN';
  }
}

function isScheduledTaskRegistered() {
  return getScheduledTaskState() === 'YES';
}

function unregisterScheduledTask() {
  if (process.platform !== 'win32') return { removed: true, state: 'NO' };
  const before = getScheduledTaskState();
  if (before === 'NO') return { removed: true, state: 'NO' };
  try {
    execFileSync('powershell.exe', [
      '-NoProfile', '-NonInteractive', '-Command',
      `Unregister-ScheduledTask -TaskName '${SCHEDULED_TASK_NAME}' -Confirm:$false -ErrorAction SilentlyContinue`,
    ], { timeout: 6000, windowsHide: true, stdio: 'ignore' });
  } catch {}
  const after = getScheduledTaskState();
  return { removed: after === 'NO', state: after };
}

function triggerScheduledTaskNow() {
  if (process.platform !== 'win32') return false;
  try {
    execFileSync('powershell.exe', [
      '-NoProfile', '-NonInteractive', '-Command',
      `Start-ScheduledTask -TaskName '${SCHEDULED_TASK_NAME}' -ErrorAction Stop`,
    ], { timeout: 5000, windowsHide: true, stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

function patchWindowsShortcuts() {
  if (process.platform !== 'win32') return { patched: [], skipped: [], failedShortcuts: [] };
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
        if ($hasPort -and $hasDataDir) {
          $results += [PSCustomObject]@{ path = $_.FullName; action = 'already_has_cdp'; origArgs = $origArgs }
        } else {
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
  try {
    const b64 = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', psScript], {
      encoding: 'utf8', timeout: 8000, windowsHide: true,
    }).trim();
    if (!b64) return { patched: [], skipped: [], failedShortcuts: [], error: 'PowerShell shortcut patch returned empty output' };
    const parsed = JSON.parse(Buffer.from(b64, 'base64').toString('utf8'));
    const arr = Array.isArray(parsed) ? parsed : (parsed ? [parsed] : []);
    const backups = fs.existsSync(LNK_BACKUP_FILE) ? JSON.parse(fs.readFileSync(LNK_BACKUP_FILE, 'utf8')) : {};
    const patched = [], skipped = [], failedShortcuts = [];
    for (const item of arr) {
      if (!item || !item.path) continue;
      if (item.action === 'patched') {
        if (!(item.path in backups)) backups[item.path] = item.origArgs;
        patched.push(item.path);
      } else if (item.action === 'failed') {
        failedShortcuts.push(item.path);
      } else skipped.push(item.path);
    }
    fs.writeFileSync(LNK_BACKUP_FILE, JSON.stringify(backups, null, 2), 'utf8');
    return { patched, skipped, failedShortcuts };
  } catch (err) {
    return { patched: [], skipped: [], failedShortcuts: [], error: String(err?.stderr || err?.message || err) };
  }
}

// 精确剥离本工具追加的两个参数，保留更新器或用户后续添加的其他参数
function restoreWindowsShortcuts() {
  if (process.platform !== 'win32' || !fs.existsSync(LNK_BACKUP_FILE)) return { restored: [], failed: [] };
  try {
    const backups = JSON.parse(fs.readFileSync(LNK_BACKUP_FILE, 'utf8'));
    const restored = [];
    const failed = [];
    const ps = `
$ErrorActionPreference = 'Stop'
$wsh = New-Object -ComObject WScript.Shell
$sc = $wsh.CreateShortcut($env:ATK_LNK_PATH)
$cleaned = [string]$sc.Arguments
if ($env:ATK_STRIP_PORT -eq '1') {
  $cleaned = [regex]::Replace($cleaned, '(?:^|\\s)--remote-debugging-port=${DEFAULT_CDP_PORT}(?=\\s|$)', '')
}
if ($env:ATK_STRIP_DATADIR -eq '1') {
  $cleaned = [regex]::Replace($cleaned, '(?:^|\\s)--user-data-dir=(?:"[^"]*"|\\S+)(?=\\s|$)', '')
}
$sc.Arguments = $cleaned.Trim()
$sc.Save()
Write-Output 'OK'
`;
    for (const [lnkPath, origArgs] of Object.entries(backups)) {
      if (!fs.existsSync(lnkPath)) continue;
      const orig = String(origArgs || '');
      const stripPort = !/--remote-debugging-port=/i.test(orig);
      const stripDataDir = !/--user-data-dir=/i.test(orig);
      try {
        const out = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], {
          encoding: 'utf8', timeout: 5000, windowsHide: true,
          env: {
            ...process.env,
            ATK_LNK_PATH: lnkPath,
            ATK_STRIP_PORT: stripPort ? '1' : '0',
            ATK_STRIP_DATADIR: stripDataDir ? '1' : '0',
          },
        }).trim();
        if (out.includes('OK')) restored.push(lnkPath);
        else failed.push(lnkPath);
      } catch {
        failed.push(lnkPath);
      }
    }
    return { restored, failed };
  } catch {
    return { restored: [], failed: [] };
  }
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

function startDaemonDetached(useTaskScheduler = false) {
  try { if (fs.existsSync(STOP_FILE)) fs.unlinkSync(STOP_FILE); } catch {}

  // 优先通过 Limited 计划任务拉起守护进程；useTaskScheduler=true 时严禁回退直接 spawn，避免继承管理员令牌
  if (process.platform === 'win32' && useTaskScheduler) {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      triggerScheduledTaskNow();
      const deadline = Date.now() + (attempt === 0 ? 4500 : 3500);
      while (Date.now() < deadline) {
        const pid = readDaemonPid();
        if (pid && isOurDaemonPid(pid)) return pid;
        sleepSync(150);
      }
    }
    const finalPid = readDaemonPid();
    if (finalPid && queryOurDaemonPidState(finalPid) !== 'no') return finalPid;
    return null;
  }

  if (process.platform === 'win32' && !useTaskScheduler && STARTUP_VBS && fs.existsSync(STARTUP_VBS)) {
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
  const stopRes = stopDaemon();
  if (!stopRes.stopped) {
    // 安装中止时立即撤销刚写入的停止哨兵，避免后续计划任务被永久锁死
    try { if (fs.existsSync(STOP_FILE)) fs.unlinkSync(STOP_FILE); } catch {}
    console.log(JSON.stringify({
      ok: false, action: 'install',
      error: `无法停止正在运行的旧守护进程 (pid=${stopRes.remainingPid})，可能由管理员权限启动，请以管理员身份重试。`,
    }, null, 2));
    return;
  }
  let started = false;
  try {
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
  const scheduledTaskEnabled = registerScheduledTask();
  let startupInstalled = false;
  if (scheduledTaskEnabled) {
    // 计划任务已接管登录自启 + 5 分钟保活，清理旧版常驻 VBS 避免重复拉起
    if (STARTUP_VBS && fs.existsSync(STARTUP_VBS)) { try { fs.unlinkSync(STARTUP_VBS); } catch {} }
  } else {
    startupInstalled = writeStartupVbs();
  }
  const shortcuts = patchWindowsShortcuts();
  const daemonPid = startDaemonDetached(scheduledTaskEnabled);
  started = true;
  sleepSync(300);
  const liveInject = runDaemonFlag('--once');

  const [nvMaj, nvMin] = String(process.versions.node || '0.0').split('.').map(Number);
  const nodeVersionWarning = (nvMaj < 22 || (nvMaj === 22 && nvMin < 13))
    ? `当前 Node.js 为 v${process.versions.node}；主题配色可正常使用，但离线 SQLite 用量统计与实时速度胶囊需要 Node.js >= 22.13.0。`
    : null;

  console.log(JSON.stringify({
    ok: true, action: 'install', version: VERSION, installDir: INSTALL_DIR,
    ...(nodeVersionWarning ? { nodeVersionWarning } : {}),
    daemonPid, scheduledTaskEnabled, watchdogEnabled: Boolean(scheduledTaskEnabled || startupInstalled),
    shortcutAutoHeal: true, logFile: LOG_FILE,
    nativePlugin, startupInstalled,
    shortcutsPatched: shortcuts.patched, shortcutsAlreadyWithCdp: shortcuts.skipped,
    ...(shortcuts.failedShortcuts && shortcuts.failedShortcuts.length > 0 ? { failedShortcuts: shortcuts.failedShortcuts } : {}),
    ...(shortcuts.error ? { shortcutPatchError: shortcuts.error } : {}),
    ...(scheduledTaskEnabled && !daemonPid ? { daemonStartWarning: '计划任务已注册但本次未在等待窗口内确认守护进程 PID，请稍候由计划任务自动拉起或运行 status 核验（已禁止提权直接 spawn）。' } : {}),
    liveInject,
    tip: liveInject && liveInject.targetsFound > 0
      ? '已直接注入运行中的 Antigravity，立即生效（原生用量统计插件需重启一次 Antigravity 加载）！'
      : '请通过桌面或开始菜单快捷方式重启一次 Antigravity 即可自动生效。',
  }, null, 2));
  } finally {
    if (!started) {
      try { if (fs.existsSync(STOP_FILE)) fs.unlinkSync(STOP_FILE); } catch {}
    }
  }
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
    scheduledTaskEnabled: isScheduledTaskRegistered(),
    shortcutAutoHeal: true,
    startupAutoLaunch: Boolean(STARTUP_VBS && fs.existsSync(STARTUP_VBS)),
  }, null, 2));
}

function cmdUninstall() {
  const liveRemove = runDaemonFlag('--remove');
  const stopRes = stopDaemon();
  const nativePluginRemoved = uninstallNativeSidecarPlugin();
  const shortcutRestore = restoreWindowsShortcuts();
  const scheduledTaskResult = unregisterScheduledTask();
  if (STARTUP_VBS && fs.existsSync(STARTUP_VBS)) { try { fs.unlinkSync(STARTUP_VBS); } catch {} }
  const statsIdx = path.join(os.homedir(), '.gemini', 'antigravity', '.atk-stats-index.json');
  if (fs.existsSync(statsIdx)) { try { fs.unlinkSync(statsIdx); } catch {} }
  const canRemoveDir = stopRes.stopped && scheduledTaskResult.removed;
  if (canRemoveDir && fs.existsSync(INSTALL_DIR)) {
    try { fs.rmSync(INSTALL_DIR, { recursive: true, force: true }); } catch {}
  }
  const warnings = [];
  if (!stopRes.stopped) warnings.push(`旧守护进程 (pid=${stopRes.remainingPid}) 未能终止（可能为管理员权限启动），已保留安装目录，请以管理员身份重新执行 uninstall。`);
  if (!scheduledTaskResult.removed) warnings.push(`计划任务 ${SCHEDULED_TASK_NAME} 未能注销 (state=${scheduledTaskResult.state})，已保留安装目录以防计划任务周期报错，请以管理员身份重新执行 uninstall。`);
  if (shortcutRestore.failed.length > 0) warnings.push(`以下快捷方式还原失败：${shortcutRestore.failed.join(', ')}`);
  console.log(JSON.stringify({
    ok: canRemoveDir && shortcutRestore.failed.length === 0,
    action: 'uninstall', version: VERSION,
    liveRemove, nativePluginRemoved,
    daemonStopped: stopRes.stopped,
    scheduledTaskRemoved: scheduledTaskResult.removed,
    restoredShortcuts: shortcutRestore.restored,
    failedShortcuts: shortcutRestore.failed,
    removedDir: canRemoveDir ? INSTALL_DIR : null,
    ...(warnings.length > 0 ? { warnings } : {}),
  }, null, 2));
}

function findAntigravityExeWindows() {
  if (process.platform !== 'win32') return null;
  try {
    const psProc = "[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false); $p = (Get-CimInstance Win32_Process -Filter \"Name = 'Antigravity.exe'\" -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty ExecutablePath); if ($p) { [Convert]::ToBase64String([System.Text.Encoding]::UTF8.GetBytes([string]$p)) }";
    const b64 = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', psProc], {
      encoding: 'utf8', timeout: 4000, windowsHide: true,
    }).trim();
    if (b64) {
      const out = Buffer.from(b64, 'base64').toString('utf8').trim();
      if (out && fs.existsSync(out)) return out;
    }
  } catch {}
  try {
    if (fs.existsSync(LNK_BACKUP_FILE)) {
      const backups = JSON.parse(fs.readFileSync(LNK_BACKUP_FILE, 'utf8'));
      const ps = "[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false); $wsh = New-Object -ComObject WScript.Shell; $sc = $wsh.CreateShortcut($env:ATK_LNK_PATH); if ($sc.TargetPath) { [Convert]::ToBase64String([System.Text.Encoding]::UTF8.GetBytes([string]$sc.TargetPath)) }";
      for (const lnkPath of Object.keys(backups)) {
        if (!fs.existsSync(lnkPath)) continue;
        try {
          const b64 = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], {
            encoding: 'utf8', timeout: 3000, windowsHide: true,
            env: { ...process.env, ATK_LNK_PATH: lnkPath },
          }).trim();
          if (b64) {
            const target = Buffer.from(b64, 'base64').toString('utf8').trim();
            if (target && fs.existsSync(target)) return target;
          }
        } catch {}
      }
    }
  } catch {}
  const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  const candidates = [
    path.join(localAppData, 'Programs', 'Antigravity', 'Antigravity.exe'),
    path.join(localAppData, 'Antigravity', 'Antigravity.exe'),
    path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Antigravity', 'Antigravity.exe'),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return null;
}

function probeCdpPortSync(port) {
  try {
    const script = `fetch('http://127.0.0.1:${port}/json/version',{signal:AbortSignal.timeout(600)}).then(r=>console.log(r.ok?'OK':'')).catch(()=>{})`;
    const out = execFileSync(process.execPath, ['-e', script], {
      encoding: 'utf8', timeout: 1200, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    return out === 'OK';
  } catch {
    return false;
  }
}

async function cmdRelaunch() {
  if (process.platform !== 'win32') {
    console.log(JSON.stringify({ ok: false, action: 'relaunch', error: '当前 relaunch 命令仅支持 Windows 平台。' }, null, 2));
    return;
  }
  const shortcuts = patchWindowsShortcuts();
  const exePath = findAntigravityExeWindows();
  if (!exePath || !fs.existsSync(exePath)) {
    console.log(JSON.stringify({ ok: false, action: 'relaunch', error: '未找到 Antigravity.exe 路径，请手动通过快捷方式重新打开。', shortcutsPatched: shortcuts.patched }, null, 2));
    return;
  }
  // 温和关闭当前 Antigravity 窗口，超时后再兜底结束进程
  const closePs = `
$ErrorActionPreference = 'SilentlyContinue'
$procs = Get-Process -Name 'Antigravity' -ErrorAction SilentlyContinue
if ($procs) {
  $procs | ForEach-Object { $_.CloseMainWindow() | Out-Null }
  $deadline = (Get-Date).AddSeconds(3)
  while ((Get-Date) -lt $deadline -and (Get-Process -Name 'Antigravity' -ErrorAction SilentlyContinue)) {
    Start-Sleep -Milliseconds 150
  }
  Get-Process -Name 'Antigravity' -ErrorAction SilentlyContinue | Stop-Process -Force
}
`;
  try {
    execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', closePs], {
      timeout: 7000, windowsHide: true, stdio: 'ignore',
    });
  } catch {}
  sleepSync(800);

  if (!fs.existsSync(exePath)) {
    console.log(JSON.stringify({ ok: false, action: 'relaunch', error: 'Antigravity.exe 在重启期间被替换或移除，请稍后重试或通过快捷方式打开。', exePath }, null, 2));
    return;
  }

  // 清除 ELECTRON_RUN_AS_NODE 等宿主变量，防止在 Electron 终端内执行时把 Antigravity 当纯 Node 启动后立即退出
  const cleanEnv = { ...process.env };
  for (const k of Object.keys(cleanEnv)) {
    if (/^(ELECTRON_RUN_AS_NODE|ELECTRON_NO_ATTACH_CONSOLE|ELECTRON_NO_ASAR|NODE_OPTIONS)$/i.test(k)) {
      delete cleanEnv[k];
    }
  }

  const userDataDir = path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), 'Antigravity');
  let spawnErr = null;
  let earlyExitCode = null;
  const child = spawn(exePath, [`--remote-debugging-port=${DEFAULT_CDP_PORT}`, `--user-data-dir=${userDataDir}`], {
    detached: true, stdio: 'ignore', windowsHide: false, env: cleanEnv,
  });
  child.on('error', (err) => { spawnErr = err; });
  child.on('exit', (code) => { earlyExitCode = code; });
  child.unref();

  // 确保守护进程存活（WMI 查询 unknown 时不盲目起双实例）
  const pid = readDaemonPid();
  const pidState = pid ? queryOurDaemonPidState(pid) : 'no';
  if (pidState === 'no') {
    startDaemonDetached(isScheduledTaskRegistered());
  }

  // 异步轮询等待 CDP 端口就绪（最长 8s），不阻塞事件循环，确保 error/exit 事件立即触发
  let cdpReady = false;
  const readyDeadline = Date.now() + 8000;
  while (Date.now() < readyDeadline) {
    if (spawnErr || earlyExitCode !== null || child.exitCode !== null) break;
    if (probeCdpPortSync(DEFAULT_CDP_PORT)) { cdpReady = true; break; }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  const finalExitCode = earlyExitCode !== null ? earlyExitCode : child.exitCode;
  const liveInject = (!spawnErr && finalExitCode === null && cdpReady) ? runDaemonFlag('--once') : null;
  console.log(JSON.stringify({
    ok: !spawnErr && finalExitCode === null && cdpReady,
    action: 'relaunch', exePath,
    cdpPort: DEFAULT_CDP_PORT, userDataDir, cdpReady,
    ...(spawnErr ? { error: String(spawnErr.message || spawnErr) } : {}),
    ...(finalExitCode !== null ? { earlyExitCode: finalExitCode } : {}),
    shortcutsPatched: shortcuts.patched,
    ...(shortcuts.failedShortcuts && shortcuts.failedShortcuts.length > 0 ? { failedShortcuts: shortcuts.failedShortcuts } : {}),
    ...(shortcuts.error ? { shortcutPatchError: shortcuts.error } : {}),
    liveInject,
  }, null, 2));
}

const cmd = (process.argv[2] || 'help').toLowerCase();
if (cmd === 'install') cmdInstall();
else if (cmd === 'status') cmdStatus();
else if (cmd === 'uninstall') cmdUninstall();
else if (cmd === 'inject') console.log(JSON.stringify(runDaemonFlag('--once'), null, 2));
else if (cmd === 'relaunch') await cmdRelaunch();
else {
  console.log(`Antigravity Theme Kit · 轻量可扩展主题框架安装器 (v${VERSION})
用法：
  node install.mjs install    一键安装底座、全部主题与原生用量统计插件
  node install.mjs status     查看安装状态、已加载主题列表与守护进程
  node install.mjs inject     立即向已打开的 Antigravity 注入一次
  node install.mjs relaunch   修补快捷方式并带参平滑重启 Antigravity（更新后立即生效）
  node install.mjs uninstall  完整卸载并还原窗口、原生插件与快捷方式`);
}
