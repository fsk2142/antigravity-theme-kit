/**
 * 网易云音乐标准红主题 — Antigravity 本地 SQLite 离线被动统计读取器 (v1.0.0)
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
const fileCache = new Map(); // dbPath -> { sig, mtimeMs, dateStr, calls, inTok, cacheRead, outTok, thinkTok, models }

function parseProtoAll(buf) {
  const fields = [];
  if (!buf || typeof buf.length !== 'number' || buf.length === 0) return fields;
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
      if (shift > 35) return fields;
    }
    const fn = tag >>> 3;
    const wt = tag & 7;
    if (fn <= 0 || fn > 10000) break;
    if (wt === 0) {
      let val = 0;
      let m = 1;
      while (i < n) {
        const b = buf[i++];
        val += (b & 0x7f) * m;
        if (!(b & 0x80)) break;
        m *= 128;
        if (m > 2 ** 64) return fields;
      }
      fields.push({ f: fn, w: 0, v: val });
    } else if (wt === 2) {
      let len = 0;
      let s = 0;
      while (i < n) {
        const b = buf[i++];
        len |= (b & 0x7f) << s;
        if (!(b & 0x80)) break;
        s += 7;
        if (s > 35) return fields;
      }
      if (len < 0 || i + len > n) break;
      fields.push({ f: fn, w: 2, buf: buf.subarray(i, i + len) });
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
  return fields;
}

function parseProto(buf) {
  const out = new Map();
  for (const fld of parseProtoAll(buf)) {
    out.set(fld.f, fld.w === 0 ? fld.v : fld.buf);
  }
  return out;
}

function toLocalDateStr(ms) {
  const d = new Date(ms);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function normalizeModelName(slug) {
  const s = String(slug || '').trim();
  if (!s) return 'Unknown Model';
  return s.replace(/^models\//i, '');
}

function parseSingleDb(dbPath, stat) {
  const sig = `${stat.mtimeMs}:${stat.size}`;
  const cached = fileCache.get(dbPath);
  if (cached && cached.sig === sig) return cached;

  const dateStr = toLocalDateStr(stat.mtimeMs);
  const entry = {
    sig,
    mtimeMs: stat.mtimeMs,
    dateStr,
    calls: 0,
    inTok: 0,
    cacheRead: 0,
    outTok: 0,
    thinkTok: 0,
    models: {}, // model -> { calls, inTok, cacheRead, outTok }
  };

  let db = null;
  try {
    db = new DatabaseSync(dbPath, { readOnly: true, timeout: 40 });
    const rows = db.prepare('SELECT idx, data FROM gen_metadata ORDER BY idx ASC').all();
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

      entry.calls += 1;
      entry.inTok += inTok;
      entry.cacheRead += cacheRead;
      entry.outTok += outTok;
      entry.thinkTok += thinkTok;

      if (!entry.models[model]) {
        entry.models[model] = { calls: 0, inTok: 0, cacheRead: 0, outTok: 0 };
      }
      entry.models[model].calls += 1;
      entry.models[model].inTok += inTok;
      entry.models[model].cacheRead += cacheRead;
      entry.models[model].outTok += outTok;
    }
  } catch {
    // 忽略正在写入锁库或非标准库，不缓存错误结果以便下次重读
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
  const candidates = [
    path.join(home, '.gemini', 'antigravity', 'conversations'),
    path.join(home, '.gemini', 'antigravity-insiders', 'conversations'),
  ];
  return candidates.filter((d) => {
    try { return fs.existsSync(d) && fs.statSync(d).isDirectory(); } catch { return false; }
  });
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

  const dirs = getConversationDirs();
  const parsedList = [];
  for (const dir of dirs) {
    let entries = [];
    try { entries = fs.readdirSync(dir); } catch { continue; }
    for (const name of entries) {
      if (!UUID_DB_RE.test(name)) continue;
      const full = path.join(dir, name);
      let stat;
      try { stat = fs.statSync(full); } catch { continue; }
      if (!stat.isFile() || stat.size === 0) continue;
      const item = parseSingleDb(full, stat);
      if (item.calls > 0) parsedList.push(item);
    }
  }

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

  for (const item of parsedList) {
    const itemTotal = item.inTok + item.cacheRead + item.outTok;
    if (item.dateStr === todayStr) {
      todayTokens += itemTotal;
      todayCalls += item.calls;
    }

    // 90 天热力图始终聚合近 90 天
    if (item.mtimeMs >= heatmapCutoffMs) {
      const hm = heatmapMap.get(item.dateStr) || { date: item.dateStr, totalTokens: 0, calls: 0 };
      hm.totalTokens += itemTotal;
      hm.calls += item.calls;
      heatmapMap.set(item.dateStr, hm);
    }

    if (cutoffMs > 0 && item.mtimeMs < cutoffMs) continue;

    totalIn += item.inTok;
    totalCache += item.cacheRead;
    totalOut += item.outTok;
    totalCalls += item.calls;
    totalSessions += 1;

    const dRow = dailyMap.get(item.dateStr) || {
      date: item.dateStr,
      inTok: 0,
      cacheRead: 0,
      outTok: 0,
      totalTokens: 0,
      calls: 0,
    };
    dRow.inTok += item.inTok;
    dRow.cacheRead += item.cacheRead;
    dRow.outTok += item.outTok;
    dRow.totalTokens += itemTotal;
    dRow.calls += item.calls;
    dailyMap.set(item.dateStr, dRow);

    for (const [mName, mStat] of Object.entries(item.models)) {
      const acc = modelMap.get(mName) || { model: mName, calls: 0, inTok: 0, cacheRead: 0, outTok: 0, totalTokens: 0 };
      acc.calls += mStat.calls;
      acc.inTok += mStat.inTok;
      acc.cacheRead += mStat.cacheRead;
      acc.outTok += mStat.outTok;
      acc.totalTokens += mStat.inTok + mStat.cacheRead + mStat.outTok;
      modelMap.set(mName, acc);
    }
  }

  const totalTokens = totalIn + totalCache + totalOut;
  const cacheBase = totalIn + totalCache;
  const cacheHitRate = cacheBase > 0 ? Math.round((totalCache / cacheBase) * 10000) / 100 : 0;
  const daily = Array.from(dailyMap.values()).sort((a, b) => a.date.localeCompare(b.date));
  const activeDays = daily.length;
  const avgPerDay = activeDays > 0 ? Math.round(totalTokens / activeDays) : 0;

  // 生成完整 90 天热力图序列（含 0 值空白日）
  const heatmap = [];
  for (let i = 89; i >= 0; i -= 1) {
    const ds = toLocalDateStr(nowMs - i * 86400 * 1000);
    const hit = heatmapMap.get(ds);
    heatmap.push(hit || { date: ds, totalTokens: 0, calls: 0 });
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
