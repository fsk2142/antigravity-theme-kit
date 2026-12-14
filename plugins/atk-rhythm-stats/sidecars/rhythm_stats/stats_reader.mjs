/**
 * Antigravity Theme Kit — 本地 SQLite 离线被动统计与实时遥测读取器 (v1.0.0)
 *
 * 100% 离线只读解析 ~/.gemini/antigravity/conversations/<uuid>.db
 * 零网络请求、零外部依赖（基于 Node 22.13+ 内置 node:sqlite DatabaseSync）
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

let DatabaseSync = null;
try {
  const sqliteMod = await import('node:sqlite');
  if (sqliteMod && typeof sqliteMod.DatabaseSync === 'function') {
    DatabaseSync = sqliteMod.DatabaseSync;
  }
} catch {
  DatabaseSync = null;
}

const UUID_DB_RE = /^[0-9a-f-]{36}\.db$/i;
const textDecoder = new TextDecoder('utf-8', { fatal: false });
const fileCache = new Map();
const liveSessionCache = new Map();
const INDEX_VERSION = 3;
let indexLoaded = false;

function getStatsIndexPath() {
  return path.join(os.homedir(), '.gemini', 'antigravity', '.atk-stats-index.json');
}

function loadDiskStatsIndex() {
  if (indexLoaded) return;
  indexLoaded = true;
  try {
    const idxFile = getStatsIndexPath();
    if (!fs.existsSync(idxFile)) return;
    const raw = JSON.parse(fs.readFileSync(idxFile, 'utf8'));
    if (!raw || raw.v !== INDEX_VERSION || !raw.entries || typeof raw.entries !== 'object') return;
    for (const [k, v] of Object.entries(raw.entries)) {
      if (v && typeof v.sig === 'string') fileCache.set(k, v);
    }
  } catch {}
}

function saveDiskStatsIndex() {
  try {
    const idxFile = getStatsIndexPath();
    const dir = path.dirname(idxFile);
    if (!fs.existsSync(dir)) return;
    const entries = {};
    for (const [k, v] of fileCache.entries()) {
      entries[k] = v;
    }
    const tmp = `${idxFile}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify({ v: INDEX_VERSION, entries }), 'utf8');
    fs.renameSync(tmp, idxFile);
  } catch {}
}

// 单遍零中间数组 protobuf 解码，避免成千上万个临时 {f, w, buf} 对象分配
function parseProto(buf) {
  const out = new Map();
  if (!buf || typeof buf.length !== 'number' || buf.length === 0) return out;
  let i = 0;
  const n = buf.length;
  while (i < n) {
    let tag = 0;
    let shift = 0;
    while (i < n) {
      const b = buf[i++];
      tag |= (b & 0x7f) << shift;
      if (!(b & 0x80)) break;
      shift += 7;
      if (shift > 35) return out;
    }
    const fn = tag >>> 3;
    const wt = tag & 7;
    if (fn <= 0 || fn > 10000) break;
    if (wt === 0) {
      let val = 0n;
      let shift64 = 0n;
      while (i < n) {
        const b = buf[i++];
        val |= BigInt(b & 0x7f) << shift64;
        if (!(b & 0x80)) break;
        shift64 += 7n;
        if (shift64 > 63n) return out;
      }
      out.set(fn, val <= 9007199254740991n ? Number(val) : val);
    } else if (wt === 2) {
      let len = 0;
      let s = 0;
      while (i < n) {
        const b = buf[i++];
        len |= (b & 0x7f) << s;
        if (!(b & 0x80)) break;
        s += 7;
        if (s > 35) return out;
      }
      if (len < 0 || i + len > n) break;
      out.set(fn, buf.subarray(i, i + len));
      i += len;
    } else if (wt === 1) {
      if (i + 8 > n) break;
      i += 8;
    } else if (wt === 5) {
      if (i + 4 > n) break;
      i += 4;
    } else {
      break;
    }
  }
  return out;
}

function toLocalDateStr(ms) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function normalizeModelName(slug) {
  const s = String(slug || '').trim();
  return s ? s.replace(/^models\//i, '') : 'Unknown Model';
}

function normalizeEpochToMs(v) {
  if (typeof v === 'bigint') {
    if (v >= 1_577_836_800_000_000_000n && v <= 2_524_608_000_000_000_000n) return Number(v / 1_000_000n);
    if (v >= 1_577_836_800_000_000n && v <= 2_524_608_000_000_000n) return Number(v / 1_000n);
    if (v >= 1_577_836_800_000n && v <= 2_524_608_000_000n) return Number(v);
    if (v >= 1_577_836_800n && v <= 2_524_608_000n) return Number(v * 1_000n);
    return 0;
  }
  if (typeof v === 'number' && Number.isFinite(v)) {
    if (v >= 1_577_836_800_000_000 && v <= 2_524_608_000_000_000) return Math.floor(v / 1000);
    if (v >= 1_577_836_800_000 && v <= 2_524_608_000_000) return Math.floor(v);
    if (v >= 1_577_836_800 && v <= 2_524_608_000) return Math.floor(v * 1000);
  }
  return 0;
}

function extractTimestampFromMap(map) {
  if (!map || !(map instanceof Map)) return 0;
  for (const [fn, v] of map.entries()) {
    if (fn === 4 || fn === 11 || fn === 12 || fn === 19) continue;
    const direct = normalizeEpochToMs(v);
    if (direct > 0) return direct;
    if (v instanceof Uint8Array && v.length >= 4 && v.length <= 24) {
      const sub = parseProto(v);
      const sec = sub.get(1);
      const secMs = normalizeEpochToMs(sec);
      if (secMs > 0) {
        const nanos = Number(sub.get(2) || 0);
        if (nanos >= 0 && nanos < 1_000_000_000) return secMs + Math.floor(nanos / 1_000_000);
        return secMs;
      }
    }
  }
  return 0;
}

function extractRecordTimestampMs(top, chat, fallbackMs) {
  const fromChat = extractTimestampFromMap(chat);
  if (fromChat > 0) return fromChat;
  const fromTop = extractTimestampFromMap(top);
  if (fromTop > 0) return fromTop;
  return fallbackMs;
}

// steps.metadata 顶层字段 1 是生成时间戳：field 1=秒，field 2=纳秒。
// gen_metadata.idx 与 steps.idx 一一对应；这是目前在真实会话库中验证过的逐条时间来源。
function extractStepMetadataTimestampMs(metaBuf) {
  if (!(metaBuf instanceof Uint8Array) || metaBuf.length === 0) return 0;
  try {
    const meta = parseProto(metaBuf);
    const stamp = meta.get(1);
    if (!(stamp instanceof Uint8Array)) return 0;
    const t = parseProto(stamp);
    const sec = Number(t.get(1) || 0);
    const nanos = Number(t.get(2) || 0);
    if (!Number.isFinite(sec) || sec < 1577836800 || sec > 2524608000) return 0;
    return sec * 1000 + (Number.isFinite(nanos) ? Math.floor(nanos / 1e6) : 0);
  } catch {
    return 0;
  }
}

function parseSingleDb(dbPath, stat) {
  let walSig = '0:0';
  let effectiveMtimeMs = stat.mtimeMs;
  try {
    const wst = fs.statSync(`${dbPath}-wal`);
    walSig = `${wst.mtimeMs}:${wst.size}`;
    if (wst.mtimeMs > effectiveMtimeMs) effectiveMtimeMs = wst.mtimeMs;
  } catch {}
  const sig = `${stat.mtimeMs}:${stat.size}|${walSig}`;
  const cached = fileCache.get(dbPath);
  if (cached && cached.sig === sig) return cached;

  const entry = {
    sig,
    mtimeMs: effectiveMtimeMs,
    dateStr: toLocalDateStr(effectiveMtimeMs),
    calls: 0,
    inTok: 0,
    cacheRead: 0,
    outTok: 0,
    thinkTok: 0,
    lastSpeedTps: 0,
    lastTtftSec: 0,
    lastModel: '',
    lastCtxTok: 0,
    models: {},
    byDay: {},
  };

  let db = null;
  try {
    db = new DatabaseSync(dbPath, { readOnly: true, timeout: 40 });
    let rows;
    try {
      rows = db.prepare('SELECT g.idx AS idx, g.data AS data, s.metadata AS stepMeta FROM gen_metadata g LEFT JOIN steps s ON s.idx = g.idx ORDER BY g.idx ASC').all();
    } catch {
      rows = db.prepare('SELECT idx, data FROM gen_metadata ORDER BY idx ASC').all();
    }
    for (let i = 0; i < rows.length; i += 1) {
      const top = parseProto(rows[i].data);
      const chatRaw = top.get(1);
      if (!(chatRaw instanceof Uint8Array)) continue;
      const chat = parseProto(chatRaw);
      const usageRaw = chat.get(4);
      if (!(usageRaw instanceof Uint8Array)) continue;
      const usage = parseProto(usageRaw);

      const inTok = Number(usage.get(2) || 0);
      const outTok = Number(usage.get(3) || 0);
      const cacheRead = Number(usage.get(5) || 0);
      const thinkTok = Number(usage.get(9) || 0);
      if (inTok + cacheRead + outTok <= 0) continue;

      const slugRaw = chat.get(19);
      const model = normalizeModelName(slugRaw instanceof Uint8Array ? textDecoder.decode(slugRaw) : '');

      const ttftRaw = chat.get(11);
      const ttftMap = ttftRaw instanceof Uint8Array ? parseProto(ttftRaw) : new Map();
      const streamRaw = chat.get(12);
      const streamMap = streamRaw instanceof Uint8Array ? parseProto(streamRaw) : new Map();
      const ttftSec = Number(ttftMap.get(1) || 0) + Number(ttftMap.get(2) || 0) / 1e9;
      const streamSec = Number(streamMap.get(1) || 0) + Number(streamMap.get(2) || 0) / 1e9;

      entry.calls += 1;
      entry.inTok += inTok;
      entry.cacheRead += cacheRead;
      entry.outTok += outTok;
      entry.thinkTok += thinkTok;
      entry.lastModel = model;
      entry.lastCtxTok = inTok + cacheRead;
      entry.lastTtftSec = Math.round(ttftSec * 100) / 100;
      entry.lastSpeedTps = streamSec > 0.05 && outTok > 0 ? Math.round((outTok / streamSec) * 10) / 10 : entry.lastSpeedTps;

      if (!entry.models[model]) {
        entry.models[model] = { calls: 0, inTok: 0, cacheRead: 0, outTok: 0 };
      }
      entry.models[model].calls += 1;
      entry.models[model].inTok += inTok;
      entry.models[model].cacheRead += cacheRead;
      entry.models[model].outTok += outTok;

      const stepMs = extractStepMetadataTimestampMs(rows[i].stepMeta);
      const recMs = stepMs > 0 ? stepMs : extractRecordTimestampMs(top, chat, effectiveMtimeMs);
      const recDay = toLocalDateStr(recMs);
      if (!entry.byDay[recDay]) {
        entry.byDay[recDay] = { calls: 0, inTok: 0, cacheRead: 0, outTok: 0, thinkTok: 0, models: {} };
      }
      const bd = entry.byDay[recDay];
      bd.calls += 1;
      bd.inTok += inTok;
      bd.cacheRead += cacheRead;
      bd.outTok += outTok;
      bd.thinkTok += thinkTok;
      if (!bd.models[model]) bd.models[model] = { calls: 0, inTok: 0, cacheRead: 0, outTok: 0 };
      bd.models[model].calls += 1;
      bd.models[model].inTok += inTok;
      bd.models[model].cacheRead += cacheRead;
      bd.models[model].outTok += outTok;
    }
  } catch {
    return entry;
  } finally {
    if (db) {
      try { db.close(); } catch {}
    }
  }

  fileCache.set(dbPath, entry);
  return entry;
}

function getConversationDirs() {
  const home = os.homedir();
  return [
    path.join(home, '.gemini', 'antigravity', 'conversations'),
    path.join(home, '.gemini', 'antigravity-insiders', 'conversations'),
  ].filter((d) => {
    try { return fs.existsSync(d) && fs.statSync(d).isDirectory(); } catch { return false; }
  });
}

// 实时遥测接口：读取当前会话（优先 cid 对应库，否则最近修改库）的完整当前轮次 + 会话汇总 + 上下文窗口指标
export function collectLiveTelemetry(cid = '') {
  if (!DatabaseSync) {
    return { ok: false, sqliteAvailable: false, nodeVersion: process.version };
  }
  const dirs = getConversationDirs();
  let target = null;
  const cleanCid = /^[0-9a-f-]{36}$/i.test(String(cid || '').trim()) ? String(cid).trim() : '';

  // 无有效会话 ID（如新建空白对话页）时明确返回无会话，绝不回退读取其他旧会话
  if (!cleanCid) {
    return { ok: true, sqliteAvailable: true, hasSession: false };
  }

  for (const dir of dirs) {
    const full = path.join(dir, `${cleanCid}.db`);
    try {
      const stat = fs.statSync(full);
      if (stat.isFile() && stat.size > 0) {
        target = { full, stat };
        break;
      }
    } catch {}
  }

  if (!target) {
    return { ok: true, sqliteAvailable: true, hasSession: false };
  }

  // 同时检查主 .db 与 -wal 文件指纹：文件未变时 0ms 直接命中内存缓存；文件增长时仅增量解码 idx > lastIdx 的新行
  let walSig = '0:0';
  try {
    const wst = fs.statSync(`${target.full}-wal`);
    walSig = `${wst.mtimeMs}:${wst.size}`;
  } catch {}
  const liveSig = `${target.stat.mtimeMs}:${target.stat.size}|${walSig}`;
  const cachedLive = liveSessionCache.get(target.full);
  if (cachedLive && cachedLive.sig === liveSig) {
    return cachedLive.data;
  }

  let db = null;
  try {
    db = new DatabaseSync(target.full, { readOnly: true, timeout: 40 });
    let turns = 0;
    try {
      const tRow = db.prepare('SELECT COUNT(*) AS cnt FROM steps WHERE step_type = 14').get();
      turns = Number(tRow?.cnt || 0);
    } catch {}

    let acc = cachedLive && cachedLive.acc ? { ...cachedLive.acc } : null;
    let rows = null;
    if (acc && acc.maxIdx >= 0) {
      const maxRow = db.prepare('SELECT MAX(idx) AS mx FROM gen_metadata').get();
      const dbMaxIdx = maxRow && maxRow.mx != null ? Number(maxRow.mx) : -1;
      if (dbMaxIdx >= acc.maxIdx) {
        rows = dbMaxIdx > acc.maxIdx
          ? db.prepare('SELECT idx, data FROM gen_metadata WHERE idx > ? ORDER BY idx ASC').all(acc.maxIdx)
          : [];
      } else {
        acc = null;
      }
    }
    if (!acc) {
      acc = {
        maxIdx: -1,
        calls: 0, totalIn: 0, totalCache: 0, totalOut: 0, totalStreamSec: 0, totalDurSec: 0,
        lastModel: '', lastIn: 0, lastCache: 0, lastOut: 0, lastThink: 0, lastResp: 0,
        lastTtft: 0, lastStream: 0, lastCtxTok: 0, lastMaxCtx: 1000000,
      };
      rows = db.prepare('SELECT idx, data FROM gen_metadata ORDER BY idx ASC').all();
    }

    let {
      calls, totalIn, totalCache, totalOut, totalStreamSec, totalDurSec,
      lastModel, lastIn, lastCache, lastOut, lastThink, lastResp,
      lastTtft, lastStream, lastCtxTok, lastMaxCtx, maxIdx,
    } = acc;

    for (let i = 0; i < rows.length; i += 1) {
      const rowIdx = Number(rows[i].idx);
      if (Number.isFinite(rowIdx) && rowIdx > maxIdx) maxIdx = rowIdx;
      const top = parseProto(rows[i].data);
      const chatRaw = top.get(1);
      if (!(chatRaw instanceof Uint8Array)) continue;
      const chat = parseProto(chatRaw);
      const usageRaw = chat.get(4);
      if (!(usageRaw instanceof Uint8Array)) continue;
      const usage = parseProto(usageRaw);

      const inTok = Number(usage.get(2) || 0);
      const outTok = Number(usage.get(3) || 0);
      const cacheRead = Number(usage.get(5) || 0);
      const thinkTok = Number(usage.get(9) || 0);
      const respTok = Number(usage.get(10) || 0);
      if (inTok + cacheRead + outTok <= 0) continue;

      const chatStartRaw = chat.get(9);
      const chatStart = chatStartRaw instanceof Uint8Array ? parseProto(chatStartRaw) : new Map();
      const ctxWinRaw = chatStart.get(10);
      const ctxWin = ctxWinRaw instanceof Uint8Array ? parseProto(ctxWinRaw) : new Map();
      const estCtx = Number(ctxWin.get(1) || 0);
      const maxCtx = Number(ctxWin.get(4) || 0);

      const ttftRaw = chat.get(11);
      const ttftMap = ttftRaw instanceof Uint8Array ? parseProto(ttftRaw) : new Map();
      const streamRaw = chat.get(12);
      const streamMap = streamRaw instanceof Uint8Array ? parseProto(streamRaw) : new Map();
      const ttftSec = Number(ttftMap.get(1) || 0) + Number(ttftMap.get(2) || 0) / 1e9;
      const streamSec = Number(streamMap.get(1) || 0) + Number(streamMap.get(2) || 0) / 1e9;

      const slugRaw = chat.get(19);
      const model = normalizeModelName(slugRaw instanceof Uint8Array ? textDecoder.decode(slugRaw) : '');

      calls += 1;
      totalIn += inTok;
      totalCache += cacheRead;
      totalOut += outTok;
      totalStreamSec += streamSec;
      totalDurSec += ttftSec + streamSec;

      lastModel = model;
      lastIn = inTok;
      lastCache = cacheRead;
      lastOut = outTok;
      lastThink = thinkTok;
      lastResp = respTok > 0 ? respTok : Math.max(0, outTok - thinkTok);
      lastTtft = ttftSec;
      lastStream = streamSec;
      lastCtxTok = estCtx > 0 ? estCtx : (inTok + cacheRead);
      if (maxCtx > 0) lastMaxCtx = maxCtx;
    }

    if (calls === 0) {
      return { ok: true, sqliteAvailable: true, hasSession: false };
    }
    if (turns <= 0) turns = Math.max(1, calls);

    const totalTokens = totalIn + totalCache + totalOut;
    const cacheBase = totalIn + totalCache;
    const cacheHitRate = cacheBase > 0 ? Math.round((totalCache / cacheBase) * 10000) / 100 : 0;
    const avgSpeedTps = totalStreamSec > 0.05 ? Math.round((totalOut / totalStreamSec) * 10) / 10 : 0;

    const turnStreamSpeed = lastStream > 0.05 && lastOut > 0 ? Math.round((lastOut / lastStream) * 10) / 10 : 0;
    const turnTotalSec = lastTtft + lastStream;
    const turnE2eSpeed = turnTotalSec > 0.05 && lastOut > 0 ? Math.round((lastOut / turnTotalSec) * 10) / 10 : 0;
    const turnCacheBase = lastIn + lastCache;
    const turnCacheRate = turnCacheBase > 0 ? Math.round((lastCache / turnCacheBase) * 10000) / 100 : 0;
    const thinkBase = lastThink + lastResp;
    const thinkPct = thinkBase > 0 ? Math.round((lastThink / thinkBase) * 100) : 0;
    const respPct = thinkBase > 0 ? Math.max(0, 100 - thinkPct) : 100;
    const ctxPct = lastMaxCtx > 0 ? Math.min(100, Math.round((lastCtxTok / lastMaxCtx) * 100)) : 0;

    const liveResult = {
      ok: true,
      sqliteAvailable: true,
      hasSession: true,
      model: lastModel,
      turns,
      calls,
      totalTokens,
      totalIn,
      totalCache,
      totalOut,
      cacheHitRate,
      avgSpeedTps,
      totalDurSec: Math.round(totalDurSec),
      ctxTok: lastCtxTok,
      maxCtx: lastMaxCtx,
      ctxPct,
      turn: {
        streamSpeedTps: turnStreamSpeed,
        e2eSpeedTps: turnE2eSpeed,
        ttftSec: Math.round(lastTtft * 100) / 100,
        streamSec: Math.round(lastStream * 100) / 100,
        totalSec: Math.round(turnTotalSec * 10) / 10,
        netNewTok: lastIn + lastOut,
        cacheRate: turnCacheRate,
        thinkPct,
        respPct,
      },
    };
    if (liveSessionCache.size > 16) liveSessionCache.clear();
    liveSessionCache.set(target.full, {
      sig: liveSig,
      data: liveResult,
      acc: {
        maxIdx, calls, totalIn, totalCache, totalOut, totalStreamSec, totalDurSec,
        lastModel, lastIn, lastCache, lastOut, lastThink, lastResp,
        lastTtft, lastStream, lastCtxTok, lastMaxCtx,
      },
    });
    return liveResult;
  } catch {
    return { ok: true, sqliteAvailable: true, hasSession: false };
  } finally {
    if (db) { try { db.close(); } catch {} }
  }
}

export function collectAntigravityStats(daysParam = 30) {
  const todayStr = toLocalDateStr(Date.now());
  if (!DatabaseSync) {
    return {
      ok: false,
      sqliteAvailable: false,
      nodeVersion: process.version,
      reason: `当前 Node 版本为 ${process.version}，需要 Node 22.13+ 以启用内置 node:sqlite 读取本地统计数据库。`,
      todayStr,
      summary: { totalTokens: 0, inTok: 0, cacheRead: 0, outTok: 0, calls: 0, sessions: 0, cacheHitRate: 0, activeDays: 0, avgPerDay: 0, todayTokens: 0, todayCalls: 0 },
      daily: [],
      heatmap: [],
      models: [],
    };
  }

  loadDiskStatsIndex();
  const dirs = getConversationDirs();
  const parsedList = [];
  const seenPaths = new Set();
  let indexDirty = false;
  for (const dir of dirs) {
    let entries = [];
    try { entries = fs.readdirSync(dir); } catch { continue; }
    for (const name of entries) {
      if (!UUID_DB_RE.test(name)) continue;
      const full = path.join(dir, name);
      let stat;
      try { stat = fs.statSync(full); } catch { continue; }
      if (!stat.isFile() || stat.size === 0) continue;
      seenPaths.add(full);
      const prevSig = fileCache.get(full)?.sig;
      const item = parseSingleDb(full, stat);
      if (fileCache.get(full)?.sig === item.sig && item.sig !== prevSig) indexDirty = true;
      if (item.calls > 0) parsedList.push(item);
    }
  }
  for (const k of fileCache.keys()) {
    if (!seenPaths.has(k)) {
      fileCache.delete(k);
      indexDirty = true;
    }
  }
  if (indexDirty) saveDiskStatsIndex();

  const days = daysParam === 'all' || Number(daysParam) <= 0 ? 0 : Number(daysParam);
  const nowMs = Date.now();
  const todayStartMs = new Date(nowMs).setHours(0, 0, 0, 0);
  const cutoffMs = days === 1 ? todayStartMs : (days > 1 ? nowMs - days * 86400 * 1000 : 0);
  const heatmapCutoffMs = nowMs - 90 * 86400 * 1000;

  const dailyMap = new Map();
  const heatmapMap = new Map();
  const modelMap = new Map();

  let totalIn = 0;
  let totalCache = 0;
  let totalOut = 0;
  let totalCalls = 0;
  let totalSessions = 0;
  let todayTokens = 0;
  let todayCalls = 0;

  const cutoffDateStr = cutoffMs > 0 ? toLocalDateStr(cutoffMs) : '';
  const heatmapCutoffDateStr = toLocalDateStr(heatmapCutoffMs);

  for (const item of parsedList) {
    const dayBuckets = (item.byDay && Object.keys(item.byDay).length > 0)
      ? item.byDay
      : { [item.dateStr]: { calls: item.calls, inTok: item.inTok, cacheRead: item.cacheRead, outTok: item.outTok, models: item.models } };

    let sessionInWindow = false;
    for (const [dayStr, b] of Object.entries(dayBuckets)) {
      const bTotal = b.inTok + b.cacheRead + b.outTok;
      if (dayStr === todayStr) {
        todayTokens += bTotal;
        todayCalls += b.calls;
      }
      if (dayStr >= heatmapCutoffDateStr) {
        const hm = heatmapMap.get(dayStr) || { date: dayStr, totalTokens: 0, calls: 0 };
        hm.totalTokens += bTotal;
        hm.calls += b.calls;
        heatmapMap.set(dayStr, hm);
      }
      if (cutoffDateStr && dayStr < cutoffDateStr) continue;
      sessionInWindow = true;

      totalIn += b.inTok;
      totalCache += b.cacheRead;
      totalOut += b.outTok;
      totalCalls += b.calls;

      const dRow = dailyMap.get(dayStr) || { date: dayStr, inTok: 0, cacheRead: 0, outTok: 0, totalTokens: 0, calls: 0 };
      dRow.inTok += b.inTok;
      dRow.cacheRead += b.cacheRead;
      dRow.outTok += b.outTok;
      dRow.totalTokens += bTotal;
      dRow.calls += b.calls;
      dailyMap.set(dayStr, dRow);

      for (const [mName, mStat] of Object.entries(b.models || {})) {
        const acc = modelMap.get(mName) || { model: mName, calls: 0, inTok: 0, cacheRead: 0, outTok: 0, totalTokens: 0 };
        acc.calls += mStat.calls;
        acc.inTok += mStat.inTok;
        acc.cacheRead += mStat.cacheRead;
        acc.outTok += mStat.outTok;
        acc.totalTokens += mStat.inTok + mStat.cacheRead + mStat.outTok;
        modelMap.set(mName, acc);
      }
    }
    if (sessionInWindow) totalSessions += 1;
  }

  const totalTokens = totalIn + totalCache + totalOut;
  const cacheBase = totalIn + totalCache;
  const cacheHitRate = cacheBase > 0 ? Math.round((totalCache / cacheBase) * 10000) / 100 : 0;
  const daily = Array.from(dailyMap.values()).sort((a, b) => a.date.localeCompare(b.date));
  const activeDays = daily.length;
  const avgPerDay = activeDays > 0 ? Math.round(totalTokens / activeDays) : 0;

  const heatmap = [];
  for (let i = 89; i >= 0; i -= 1) {
    const ds = toLocalDateStr(nowMs - i * 86400 * 1000);
    heatmap.push(heatmapMap.get(ds) || { date: ds, totalTokens: 0, calls: 0 });
  }
  const models = Array.from(modelMap.values()).sort((a, b) => b.totalTokens - a.totalTokens);

  return {
    ok: true,
    sqliteAvailable: true,
    nodeVersion: process.version,
    todayStr,
    days: days || 'all',
    summary: {
      totalTokens,
      inTok: totalIn,
      cacheRead: totalCache,
      outTok: totalOut,
      calls: totalCalls,
      sessions: totalSessions,
      cacheHitRate,
      activeDays,
      avgPerDay,
      todayTokens,
      todayCalls,
    },
    daily,
    heatmap,
    models,
  };
}
