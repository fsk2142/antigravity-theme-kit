/**
 * Antigravity 官方 Sidecar UI 插件后端 — 用量统计 (v1.0.0)
 *
 * - 在 Antigravity 宿主中：自动使用官方 `sidecar_sdk`（`SidecarApp`），挂载 /pane（右栏）与 /global（左侧扩展栏）
 * - 本地独立调试：`node main.mjs --standalone [--port 18766]`
 */

import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { collectAntigravityStats } from './stats_reader.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const readIndexHtml = () => fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');

function handleStats(query) {
  const q = query || {};
  const days = q.days !== undefined && q.days !== '' ? q.days : 30;
  return collectAntigravityStats(days);
}

const isStandalone = process.argv.includes('--standalone') || !process.env.ANTIGRAVITY_SIDECAR_WEB_PORT;

if (!isStandalone) {
  // 热升级自退机制：当文件被覆盖更新后，3s 内优雅退出由 Antigravity (restart_policy: always) 自动拉起新版
  const watched = ['main.mjs', 'stats_reader.mjs', 'index.html'].map((f) => path.join(__dirname, f));
  const readSig = () =>
    watched
      .map((p) => {
        try {
          const st = fs.statSync(p);
          return `${Math.floor(st.mtimeMs)}:${st.size}`;
        } catch {
          return 'missing';
        }
      })
      .join('|');
  const bootSig = readSig();
  const watchTimer = setInterval(() => {
    const cur = readSig();
    if (cur !== bootSig && !cur.includes('missing')) {
      process.exit(0);
    }
  }, 3000);
  if (typeof watchTimer.unref === 'function') watchTimer.unref();

  const { SidecarApp } = await import('sidecar_sdk');
  const app = new SidecarApp();

  app.page('/', () => readIndexHtml());
  app.page('/pane', () => readIndexHtml());
  app.page('/global', () => readIndexHtml());

  app.api('/api/health', () => ({ ok: true, version: '1.0.0', nodeVersion: process.version }), 'GET');
  app.api('/api/stats', (data) => handleStats(data), 'GET');

  await app.run();
} else {
  const portIdx = process.argv.indexOf('--port');
  const port = portIdx >= 0 ? Number(process.argv[portIdx + 1]) || 0 : 0;
  const server = http.createServer((req, res) => {
    const u = new URL(req.url || '/', 'http://127.0.0.1');
    if (u.pathname === '/' || u.pathname === '/pane' || u.pathname === '/global' || u.pathname === '/index.html') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(readIndexHtml());
      return;
    }
    if (u.pathname === '/api/health') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: true, version: '1.0.0', nodeVersion: process.version }));
      return;
    }
    if (u.pathname === '/api/stats') {
      const q = Object.fromEntries(u.searchParams.entries());
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(handleStats(q)));
      return;
    }
    res.writeHead(404);
    res.end('Not found');
  });
  server.listen(port, '127.0.0.1', () => {
    const addr = server.address();
    console.log(`[ncm-rhythm-stats standalone] http://127.0.0.1:${addr.port}/global`);
  });
}
