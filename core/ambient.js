/**
 * Antigravity Theme Kit · 统一动效与多锚点巡游引擎 (core/ambient.js · v3.0.0)
 *
 * 集中管理全部 6 套主题的公共生命周期（彻底消除各主题重复代码）：
 *   1. 可靠工作状态检测（仅信可见未禁用的停止键与真实加载指示器，杜绝误判）
 *   2. 多锚点池（主窗口与任意子 Agent 面板各自独立运行输入框顶边 Q 版巡游小队）
 *   3. 严格统一巡游尺寸：领队高度 ~35px、随从高度 ~22px，切换主题零大小跳变
 *   4. 全局缓进缓出 + 左右 28px 边缘柔化淡入淡出
 *   5. 插件面板 iframe 自动避让（打开「用量统计」等插件面板时自动缓出停帧，零穿透）
 *   6. 会话切换感知与 220ms 切换暂停 + 独立 1s Watchdog 自恢复
 */
;(() => {
  const COMPOSER_SEL = '#antigravity\\.agentSidePanelInputBox, [id="antigravity.agentSidePanelInputBox"], .surface-composer, [data-side-panel-composer], [data-testid="side-question-tab-composer"]';
  const STOP_BTN_SEL = [
    'button[data-testid="input-cancel-button"]',
    'button[data-testid*="cancel" i]',
    'button[data-testid*="stop" i]',
    'button[aria-label*="停止" i]',
    'button[aria-label*="中断" i]',
    'button[aria-label*="Stop" i]',
    'button[aria-label*="Cancel" i]',
  ].join(',');

  const rrect = (c, x, y, w, h, r) => {
    if (typeof c.roundRect === 'function') { c.roundRect(x, y, w, h, r); return; }
    const rr = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
    c.moveTo(x + rr, y);
    c.arcTo(x + w, y, x + w, y + h, rr);
    c.arcTo(x + w, y + h, x, y + h, rr);
    c.arcTo(x, y + h, x, y, rr);
    c.arcTo(x, y, x + w, y, rr);
    c.closePath();
  };

  const isReducedMotion = () => {
    try { return Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); }
    catch { return false; }
  };

  const hasBrowserHole = () => {
    const b = document.body;
    if (!b) return false;
    return b.getAttribute('data-has-browser-hole') === 'true' ||
           b.getAttribute('data-has-drawer-browser-hole') === 'true' ||
           b.getAttribute('data-has-three-layer-browser-hole') === 'true';
  };

  const isPluginPanelVisible = () => {
    const allIframes = document.getElementsByTagName('iframe');
    if (!allIframes || allIframes.length === 0) return false;
    const iframes = document.querySelectorAll('iframe[src*="plugin://"]');
    for (let i = 0; i < iframes.length; i += 1) {
      const f = iframes[i];
      const src = String(f.getAttribute('src') || '');
      if (/^plugin:\/\/swarm--/i.test(src)) continue;
      const r = f.getBoundingClientRect();
      if (r.width >= 120 && r.height >= 120) return true;
    }
    return false;
  };

  const getMainWorkspaceRect = () => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    // 1. 优先直接锚定稳定的对话区容器 [data-testid="conversation-view"]（分屏时取最大可见对话区）
    const views = document.querySelectorAll('[data-testid="conversation-view"]');
    let bestView = null;
    let bestViewArea = 0;
    for (let i = 0; i < views.length; i += 1) {
      const vr = views[i].getBoundingClientRect();
      const cl = Math.max(0, vr.left);
      const cr2 = Math.min(vw, vr.right);
      const ct = Math.max(0, vr.top);
      const cb = Math.min(vh, vr.bottom);
      const visW = cr2 - cl;
      const visH = cb - ct;
      if (visW >= 200 && visH >= 120) {
        const area = visW * visH;
        if (area > bestViewArea) {
          bestViewArea = area;
          bestView = { el: views[i], left: cl, right: cr2, top: ct, bottom: cb };
        }
      }
    }
    if (bestView) {
      let bottom = bestView.bottom;
      const innerBoxes = bestView.el.querySelectorAll(COMPOSER_SEL);
      for (let i = 0; i < innerBoxes.length; i += 1) {
        const br = innerBoxes[i].getBoundingClientRect();
        if (br.width >= 160 && br.height >= 24 && br.top > bestView.top + 80 && br.top < bestView.bottom) {
          bottom = Math.min(bottom, br.top - 6);
        }
      }
      const left = Math.round(bestView.left);
      const top = Math.round(bestView.top);
      const width = Math.round(bestView.right - bestView.left);
      const height = Math.round(bottom - bestView.top);
      if (width >= 200 && height >= 80) {
        return { left, top, width, height };
      }
    }

    // 2. 兜底：从主输入框向上找合理包裹容器（严格校验左右边界包含输入框，杜绝视口右边缘污染）
    const boxes = document.querySelectorAll(COMPOSER_SEL);
    let best = null;
    let bestArea = 0;
    for (let i = 0; i < boxes.length; i += 1) {
      const r = boxes[i].getBoundingClientRect();
      if (r.width >= 160 && r.height >= 24 && r.bottom > 0 && r.top > 40 && r.top < vh && r.left < vw - 120 && r.right > 120) {
        const area = r.width * r.height;
        if (area > bestArea) { bestArea = area; best = { el: boxes[i], rect: r }; }
      }
    }
    if (!best) return null;
    const cr = best.rect;
    let left = Math.max(0, cr.left - 32);
    let right = Math.min(vw, cr.right + 32);
    let top = 0;
    let cur = best.el.parentElement;
    while (cur && cur !== document.body && cur !== document.documentElement) {
      const pr = cur.getBoundingClientRect();
      // 父容器必须真正在水平方向包住输入框，且不能越过视口右边缘
      const enclosesX = pr.left <= cr.left + 8 && pr.right >= cr.right - 8;
      if (enclosesX && pr.height >= vh * 0.45 && pr.width >= cr.width && pr.left >= cr.left - 360) {
        if (cr.left > 140 && pr.left <= 4 && pr.width > vw * 0.92) break;
        const candLeft = Math.max(0, pr.left);
        const candRight = Math.min(vw, pr.right);
        if (candRight - candLeft >= cr.width) {
          left = candLeft;
          right = candRight;
          top = Math.max(0, pr.top);
        }
      }
      cur = cur.parentElement;
    }
    const bottom = Math.round(cr.top - 6);
    const width = Math.round(right - left);
    const height = Math.round(bottom - top);
    if (width < 200 || height < 60) return null;
    return { left: Math.round(left), top: Math.round(top), width, height };
  };

  const findWorkingComposers = () => {
    const found = [];
    const seen = new Set();
    const btns = document.querySelectorAll(STOP_BTN_SEL);
    for (let i = 0; i < btns.length; i += 1) {
      const btn = btns[i];
      if (btn.closest?.('[data-atk-owned="1"]') || btn.disabled) continue;
      const r = btn.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) continue;
      const box = btn.closest?.(COMPOSER_SEL);
      if (box && !seen.has(box)) {
        const br = box.getBoundingClientRect();
        if (br.width >= 120 && br.height >= 20 && br.bottom > 0 && br.top < window.innerHeight) {
          seen.add(box);
          found.push(box);
        }
      }
    }
    const getMainVisibleComposer = () => {
      const byId = document.getElementById('antigravity.agentSidePanelInputBox');
      const mainBox = byId || document.querySelector(COMPOSER_SEL);
      if (!mainBox) return null;
      const mr = mainBox.getBoundingClientRect();
      return (mr.width >= 160 && mr.height >= 24 && mr.bottom > 0 && mr.top < window.innerHeight) ? mainBox : null;
    };

    if (found.length === 0) {
      const spinner = document.querySelector('[data-testid="agent-loading"], [data-testid="agent-message-bubble"] [data-testid="status-loading-spinner"]');
      if (spinner) {
        const sr = spinner.getBoundingClientRect();
        if (sr.width > 0 && sr.height > 0) {
          const mainBox = getMainVisibleComposer();
          if (mainBox) found.push(mainBox);
        }
      }
    }

    // 信号 3：后台任务/子任务运行中
    // 避开全量聊天区 <span> 截断问题：1) 仅扫描输入框紧邻上方兄弟条带；2) 倒序扫描全局轻量控件/状态栏，排除对话气泡防误报
    if (found.length === 0) {
      const ZERO_TASK_RE = /(?:(?:^|\s)0\s*(?:个|tasks?|background)|已完成|completed|finished)/i;
      const BG_TASK_RE = /(?:[1-9]\d*\s*(?:个(?:后台|子)任务(?:正在运行|运行中)?|个任务(?:正在运行|运行中)|个后台进程|tasks?\s*(?:running|in\s+background)|background\s+tasks?(?:\s+running)?|running\s+tasks?)|(?:后台任务|子任务)(?:正在运行|运行中)|正在后台运行|后台运行中|running\s+in\s+background)/i;
      const CHAT_BUBBLE_SEL = '[data-atk-owned="1"], [data-testid="agent-message-bubble"], [data-testid="user-message-bubble"], .agy-user-bubble, .prose, pre, code, aside, nav, [role="navigation"], [data-testid*="sidebar" i]';
      const isBgTaskEl = (el) => {
        if (!el || el.childElementCount > 8 || el.getAttribute('aria-hidden') === 'true') return false;
        const txt = String(el.textContent || '').trim();
        const aria = String(el.getAttribute('aria-label') || el.getAttribute('title') || '').trim();
        const raw = aria ? `${txt} ${aria}`.trim() : txt;
        if (!raw || raw.length > 96) return false;
        if (
          raw.indexOf('运行') === -1 && raw.indexOf('后台') === -1 &&
          raw.indexOf('running') === -1 && raw.indexOf('Running') === -1 &&
          raw.indexOf('background') === -1 && raw.indexOf('Background') === -1 &&
          raw.indexOf('task') === -1 && raw.indexOf('Task') === -1
        ) return false;
        if (ZERO_TASK_RE.test(raw) || !BG_TASK_RE.test(raw)) return false;
        if (el.closest?.(CHAT_BUBBLE_SEL)) return false;
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < window.innerHeight;
      };
      const mainBox = getMainVisibleComposer();
      if (mainBox) {
        let hasBgTask = false;
        // 3A：优先检查输入框紧邻上方的兄弟容器（折叠式「N 个后台任务正在运行」栏，兼容 div/button/span）
        const nearRoots = [
          mainBox.previousElementSibling,
          mainBox.parentElement?.previousElementSibling,
          mainBox.parentElement?.parentElement?.previousElementSibling,
        ].filter(Boolean);
        for (let k = 0; k < nearRoots.length && !hasBgTask; k += 1) {
          const root = nearRoots[k];
          if (root.closest?.(CHAT_BUBBLE_SEL)) continue;
          if (isBgTaskEl(root)) { hasBgTask = true; break; }
          const sub = root.querySelectorAll('button, [role="button"], [role="status"], div, span');
          const subLim = Math.min(sub.length, 48);
          for (let j = 0; j < subLim; j += 1) {
            if (isBgTaskEl(sub[j])) { hasBgTask = true; break; }
          }
        }
        // 3C：优先扫描最新一条 Agent 回复末尾的原生状态行（仅限最后一条气泡及其紧邻后继节点，绝不扫描整页父列表，零长对话内存抖动）
        if (!hasBgTask) {
          const NON_PROSE_EXCL = '[data-atk-owned="1"], [data-testid="user-message-bubble"], .agy-user-bubble, [data-markdown-root], .prose, .markdown, pre, code, blockquote, table, aside, nav, [role="navigation"], [data-testid*="sidebar" i]';
          const isTurnStatusBgEl = (el) => {
            if (!el || el.childElementCount > 4 || el.getAttribute('aria-hidden') === 'true') return false;
            const txt = String(el.textContent || '').trim();
            if (!txt || txt.length > 64) return false;
            if (
              txt.indexOf('运行') === -1 && txt.indexOf('后台') === -1 &&
              txt.indexOf('running') === -1 && txt.indexOf('Running') === -1 &&
              txt.indexOf('background') === -1 && txt.indexOf('Background') === -1
            ) return false;
            if (ZERO_TASK_RE.test(txt) || !BG_TASK_RE.test(txt)) return false;
            if (el.closest?.(NON_PROSE_EXCL)) return false;
            const r = el.getBoundingClientRect();
            return r.width > 0 && r.height > 0 && r.right > 0 && r.left < window.innerWidth;
          };
          const bubbles = document.querySelectorAll('[data-testid="agent-message-bubble"]');
          const tailRoots = [];
          if (bubbles.length > 0) {
            const lastBubble = bubbles[bubbles.length - 1];
            tailRoots.push(lastBubble);
            if (lastBubble.nextElementSibling) tailRoots.push(lastBubble.nextElementSibling);
          } else {
            let cur = mainBox.parentElement;
            for (let up = 0; up < 4 && cur && cur !== document.body; up += 1) {
              if (cur.previousElementSibling) { tailRoots.push(cur.previousElementSibling); break; }
              cur = cur.parentElement;
            }
          }
          for (let t = 0; t < tailRoots.length && !hasBgTask; t += 1) {
            const root = tailRoots[t];
            if (isTurnStatusBgEl(root)) { hasBgTask = true; break; }
            const nodes = root.querySelectorAll('div, span, p, button, [role="status"]');
            const startIdx = Math.max(0, nodes.length - 48);
            for (let j = nodes.length - 1; j >= startIdx; j -= 1) {
              if (isTurnStatusBgEl(nodes[j])) {
                hasBgTask = true;
                break;
              }
            }
          }
        }
        // 3B：倒序扫描全局轻量状态控件（空闲时降频至每 3 秒一次，降低全文档选择器开销）
        if (!hasBgTask && (findWorkingComposers._bgTick = ((findWorkingComposers._bgTick || 0) + 1) % 2) === 1) {
          const controls = document.querySelectorAll(
            'button, [role="button"], [role="status"], [data-testid*="task" i], [data-testid*="background" i], [data-testid*="running" i], [data-testid*="process" i], [aria-label*="后台" i], [aria-label*="background" i]'
          );
          const stopAt = Math.max(0, controls.length - 120);
          for (let i = controls.length - 1; i >= stopAt; i -= 1) {
            if (isBgTaskEl(controls[i])) {
              hasBgTask = true;
              break;
            }
          }
        }
        if (hasBgTask) found.push(mainBox);
      }
    }
    return found;
  };

  // 全主题共享柔和双音完成提示音（仅当用户开启 completionSound 且流式时长 >= 2s）
  const playCompletionChime = () => {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const ctx = new AC();
      const now = ctx.currentTime;
      const notes = [587.33, 880.0];
      notes.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + i * 0.11);
        gain.gain.setValueAtTime(0.0001, now + i * 0.11);
        gain.gain.exponentialRampToValueAtTime(0.045, now + i * 0.11 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.11 + 0.28);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + i * 0.11);
        osc.stop(now + i * 0.11 + 0.3);
      });
      setTimeout(() => { try { ctx.close(); } catch {} }, 600);
    } catch {}
  };

  const mount = (api, spec) => {
    if (!api || !api.IS_TOP_WINDOW || !document.body) return () => {};
    let disposed = false;
    let rafId = 0;
    let pollTimer = 0;
    let watchdogTimer = 0;
    let resizeTimer = 0;
    let switchResumeTimer = 0;
    let lastTs = 0;
    let tick = 0;
    let switchPauseUntil = 0;

    const isParadeMode = Array.isArray(spec.parade) && spec.parade.length > 0;
    const EQ_H = isParadeMode ? (spec.paradeHeight || 48) : (spec.eqHeight || 62);
    const GROUND_Y = isParadeMode ? (EQ_H - 5) : (EQ_H - 4);
    const EQ_GRACE_MS = 900;

    let cachedWantAmbient = true;
    let cachedEqOn = true;
    let cachedDensity = 1.0;
    let cachedSpeed = 1.0;
    let cachedDark = false;
    let cachedBlocked = false;
    let cachedLowSpec = false;
    let cachedHolidayYield = false;
    let windowFocused = typeof document.hasFocus === 'function' ? document.hasFocus() : true;

    // 氛围飘落层
    let ambientCanvas = null;
    let ambientCtx = null;
    let ambientAlpha = 0;
    let particles = [];
    let wsW = 480;
    let wsH = 420;
    let wsL = -1;
    let wsT = -1;
    let wsVisible = false;
    let lastAmbScale = 1;
    let lastAmbZ = '';
    let ambNeedFullClear = true;
    // 老机流畅度护航：滚轮/滚动/打字期间 260ms 交互让步 + 掉帧自动稳锁 30fps
    let interactYieldUntil = 0;
    let emaFrameMs = 16.7;
    let autoCap30 = false;
    let slowFrames = 0;
    let fastFrames = 0;
    // 巡游小队 & 足迹离屏精灵图集缓存（静态角色 1 帧，动态角色 4π 周期 32 帧懒烘焙，之后 100% 纯 drawImage 零渐变分配）
    const SPR_W = 68;
    const SPR_H = 64;
    const SPR_OX = 34;
    const SPR_OY = 52;
    const FP_W = 18;
    const FP_H = 12;
    const FP_OX = 9;
    const FP_OY = 6;
    const ANIM_SLOTS = 48;
    const ANIM_PERIOD = Math.PI * 4;
    const paradeSpriteCache = new Map();
    const actorIsStatic = isParadeMode
      ? spec.parade.map((a) => /^\s*(?:function\s*)?\([^,)]*,\s*_/.test(String(a.draw)))
      : [];
    const smoothstep = (t) => {
      const x = Math.max(0, Math.min(1, t));
      return x * x * (3 - 2 * x);
    };

    const getParadeSprite = (idx, actor, phase, dark, dpr) => {
      const isStatic = actorIsStatic[idx];
      let slot = 0;
      if (!isStatic) {
        const norm = ((phase % ANIM_PERIOD) + ANIM_PERIOD) % ANIM_PERIOD;
        slot = Math.floor((norm / ANIM_PERIOD) * ANIM_SLOTS) % ANIM_SLOTS;
      }
      // 离屏超采样烘焙（非低配最低 1.5x、最高 2x），确保高光眼睛/渐变腮红/毛发细节在所有屏幕都像 Retina 矢量图般锐利
      const bakeDpr = cachedLowSpec ? 1 : Math.min(2, Math.max(dpr, 1.5));
      const key = `${idx}|${dark ? 1 : 0}|${bakeDpr}|${slot}`;
      let cv = paradeSpriteCache.get(key);
      if (cv) return cv;
      cv = document.createElement('canvas');
      cv.width = Math.round(SPR_W * bakeDpr);
      cv.height = Math.round(SPR_H * bakeDpr);
      const c2 = cv.getContext('2d');
      if (c2) {
        c2.imageSmoothingEnabled = true;
        c2.imageSmoothingQuality = 'high';
        c2.setTransform(bakeDpr, 0, 0, bakeDpr, 0, 0);
        c2.translate(SPR_OX, SPR_OY);
        const bakePhase = isStatic ? 0 : (slot / ANIM_SLOTS) * ANIM_PERIOD;
        const ready = actor.draw(c2, bakePhase, dark, rrect);
        if (ready === false) return cv;
      }
      if (paradeSpriteCache.size > 360) paradeSpriteCache.clear();
      paradeSpriteCache.set(key, cv);
      return cv;
    };

    const getFootprintSprite = (dark, step, dpr) => {
      const parity = step & 1;
      const key = `fp|${dark ? 1 : 0}|${dpr}|${parity}`;
      let cv = paradeSpriteCache.get(key);
      if (cv) return cv;
      cv = document.createElement('canvas');
      cv.width = Math.round(FP_W * dpr);
      cv.height = Math.round(FP_H * dpr);
      const c2 = cv.getContext('2d');
      if (c2) {
        c2.setTransform(dpr, 0, 0, dpr, 0, 0);
        c2.translate(FP_OX, FP_OY);
        spec.drawFootprint(c2, dark, parity);
      }
      paradeSpriteCache.set(key, cv);
      return cv;
    };

    // 多锚点池：Map<Element, { canvas, ctx, items, paradeX, paradePhase, geomW, active, graceUntil, alpha }>
    const eqPool = new Map();
    let streamingStartedAt = 0;
    let wasStreaming = false;

    const syncAmbientRect = () => {
      if (!ambientCanvas) return;
      const wr = getMainWorkspaceRect();
      if (!wr) {
        if (wsVisible) {
          wsVisible = false;
          ambientCanvas.style.display = 'none';
        }
        return;
      }
      if (!wsVisible) {
        wsVisible = true;
        ambientCanvas.style.display = 'block';
      }
      if (wsL !== wr.left) { wsL = wr.left; ambientCanvas.style.left = `${wr.left}px`; }
      if (wsT !== wr.top) { wsT = wr.top; ambientCanvas.style.top = `${wr.top}px`; }
      const targetScale = cachedLowSpec ? 0.75 : Math.min(window.devicePixelRatio || 1, 1.5);
      if (wsW !== wr.width || wsH !== wr.height || lastAmbScale !== targetScale) {
        wsW = wr.width;
        wsH = wr.height;
        lastAmbScale = targetScale;
        ambientCanvas.style.width = `${wr.width}px`;
        ambientCanvas.style.height = `${wr.height}px`;
        // 正常 1x / 低配 0.75x 内部光栅缓冲（低配模式像素填充与 GPU 上传带宽直降 44%）
        const bw = Math.max(1, Math.round(wr.width * targetScale));
        const bh = Math.max(1, Math.round(wr.height * targetScale));
        if (ambientCanvas.width !== bw || ambientCanvas.height !== bh) {
          ambientCanvas.width = bw;
          ambientCanvas.height = bh;
        }
        if (ambientCtx) ambientCtx.setTransform(targetScale, 0, 0, targetScale, 0, 0);
        ambNeedFullClear = true;
      }
    };

    let ambRectTick = 0;
    const ensureAmbientCanvas = (forceRect = false) => {
      if (typeof spec.drawAmbient !== 'function' || typeof spec.resetAmbient !== 'function') return;
      const baseCount = spec.baseAmbientCount || 15;
      const lowMul = cachedLowSpec ? 0.5 : 1;
      const holidayMul = cachedHolidayYield ? 0.38 : 1;
      const wantCount = Math.min(48, Math.max(3, Math.round(baseCount * cachedDensity * lowMul * holidayMul)));
      const wantZ = cachedHolidayYield ? '18' : '42';
      if (!ambientCanvas || !ambientCanvas.isConnected) {
        ambientCanvas = api.markNode(document.createElement('canvas'));
        ambientCanvas.id = 'atk-ambient-canvas';
        ambientCanvas.style.cssText = `position:fixed;pointer-events:none;z-index:${wantZ};transform:translateZ(0);will-change:transform;contain:strict;`;
        lastAmbZ = wantZ;
        wsL = -1; wsT = -1; wsW = 0; wsH = 0; wsVisible = false;
        document.body.appendChild(ambientCanvas);
        ambientCtx = ambientCanvas.getContext('2d', { alpha: true, desynchronized: true }) || ambientCanvas.getContext('2d');
        syncAmbientRect();
        ambRectTick = 0;
        particles = Array.from({ length: wantCount }, () => spec.resetAmbient({}, wsW, wsH, true));
      } else {
        if (lastAmbZ !== wantZ) { lastAmbZ = wantZ; ambientCanvas.style.zIndex = wantZ; }
        ambRectTick = (ambRectTick + 1) % 4;
        if (forceRect || !wsVisible || ambRectTick === 0) syncAmbientRect();
        if (particles.length !== wantCount) {
          if (particles.length > wantCount) { particles.length = wantCount; ambNeedFullClear = true; }
          while (particles.length < wantCount) particles.push(spec.resetAmbient({}, wsW, wsH, true));
        }
      }
    };

    const destroyAmbientCanvas = () => {
      if (ambientCanvas) { ambientCanvas.remove(); ambientCanvas = null; ambientCtx = null; }
      particles = [];
      ambientAlpha = 0;
      wsVisible = false;
      wsL = -1; wsT = -1; lastAmbZ = '';
    };

    const positionEqEntry = (anchor, entry) => {
      if (!anchor || !anchor.isConnected) return false;
      const r = anchor.getBoundingClientRect();
      if (r.width < 120 || r.height < 20 || r.bottom <= 0 || r.top >= window.innerHeight) {
        if (entry.lastDisp !== 'none') {
          entry.lastDisp = 'none';
          entry.canvas.style.display = 'none';
        }
        return false;
      }
      const w = Math.max(120, Math.round(r.width - 20));
      const leftPx = Math.round(r.left + 10);
      const topPx = Math.max(4, Math.round(r.top - EQ_H + 3));
      const dpr = cachedLowSpec ? 1 : Math.min(window.devicePixelRatio || 1, 2);
      if (entry.lastDisp !== 'block') { entry.lastDisp = 'block'; entry.canvas.style.display = 'block'; }
      if (entry.lastL !== leftPx) { entry.lastL = leftPx; entry.canvas.style.left = `${leftPx}px`; }
      if (entry.lastT !== topPx) { entry.lastT = topPx; entry.canvas.style.top = `${topPx}px`; }
      if (entry.lastW !== w || entry.lastDpr !== dpr) {
        entry.lastW = w;
        entry.lastDpr = dpr;
        entry.canvas.style.width = `${w}px`;
        entry.canvas.style.height = `${EQ_H}px`;
        const pw = Math.round(w * dpr);
        const ph = Math.round(EQ_H * dpr);
        if (entry.canvas.width !== pw || entry.canvas.height !== ph) {
          entry.canvas.width = pw;
          entry.canvas.height = ph;
        }
        if (entry.ctx) {
          entry.ctx.imageSmoothingEnabled = true;
          entry.ctx.imageSmoothingQuality = 'high';
          entry.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        }
      }
      entry.geomW = w;
      return true;
    };

    const ensureEqEntry = (anchor, now) => {
      let entry = eqPool.get(anchor);
      if (!entry || !entry.canvas.isConnected) {
        const cv = api.markNode(document.createElement('canvas'));
        cv.className = 'atk-eq-canvas';
        cv.setAttribute('aria-hidden', 'true');
        cv.style.cssText = 'position:fixed;pointer-events:none;z-index:45;transform:translateZ(0);will-change:transform;contain:strict;';
        document.body.appendChild(cv);
        const c2d = cv.getContext('2d');
        entry = {
          canvas: cv,
          ctx: c2d,
          items: [],
          paradeX: -24,
          paradePhase: 0,
          prints: [],
          lastPrintX: -999,
          printStep: 0,
          geomW: 240,
          active: true,
          graceUntil: now + EQ_GRACE_MS,
          alpha: 0,
        };
        eqPool.set(anchor, entry);
        positionEqEntry(anchor, entry);
        if (!isParadeMode && typeof spec.resetEq === 'function') {
          const baseEq = spec.baseEqCount || 16;
          const wantCnt = Math.min(28, Math.max(5, Math.round(baseEq * cachedDensity)));
          entry.items = Array.from({ length: wantCnt }, () => spec.resetEq({}, entry.geomW, EQ_H, true));
        }
      } else {
        entry.active = true;
        entry.graceUntil = now + EQ_GRACE_MS;
        positionEqEntry(anchor, entry);
        if (!isParadeMode && typeof spec.resetEq === 'function') {
          const baseEq = spec.baseEqCount || 16;
          const wantCnt = Math.min(28, Math.max(5, Math.round(baseEq * cachedDensity)));
          if (entry.items.length !== wantCnt) {
            if (entry.items.length > wantCnt) entry.items.length = wantCnt;
            while (entry.items.length < wantCnt) entry.items.push(spec.resetEq({}, entry.geomW, EQ_H, false));
          }
        }
      }
      return entry;
    };

    const clearEqPool = () => {
      for (const entry of eqPool.values()) {
        if (entry.canvas) entry.canvas.remove();
      }
      eqPool.clear();
      if (document.documentElement) document.documentElement.removeAttribute('data-atk-streaming');
    };

    const ensureLoopRunning = () => {
      if (disposed || document.hidden || cachedBlocked || rafId) return;
      if (Date.now() < switchPauseUntil) return;
      const needAmbient = (cachedWantAmbient && wsVisible) || ambientAlpha > 0.01;
      const needEq = eqPool.size > 0;
      if (needAmbient || needEq) {
        lastTs = 0;
        rafId = requestAnimationFrame(frame);
      }
    };

    const drawParadeSquad = (ctx, entry, w, spd) => {
      const actors = spec.parade;
      const spacing = spec.paradeSpacing || 34;
      const walkSpeed = (spec.paradeSpeed || 0.92) * spd;
      const lastActor = actors[actors.length - 1];
      const lastOffset = lastActor && lastActor.offset != null ? lastActor.offset : (actors.length - 1) * spacing;
      const squadSpan = lastOffset + 42;
      entry.paradeX += walkSpeed;
      entry.paradePhase += 0.11 * spd;
      if (entry.paradeX - squadSpan > w + 26) {
        entry.paradeX = -22;
        entry.lastPrintX = -999;
      }
      const fadeZone = 28;
      // 仅在小队最末尾身后留下迷你逐渐消隐脚印（大图标与小图标之间不加脚印）
      if (typeof spec.drawFootprint === 'function') {
        const tailX = entry.paradeX - lastOffset - 10;
        const stepGap = spec.footprintGap || 18;
        if (tailX > 6 && tailX < w - 6 && (entry.lastPrintX < -100 || tailX - entry.lastPrintX >= stepGap)) {
          entry.lastPrintX = tailX;
          entry.printStep = (entry.printStep || 0) + 1;
          entry.prints.push({
            x: tailX,
            y: GROUND_Y + (entry.printStep % 2 === 0 ? 1.2 : -1.2),
            life: 1.0,
            step: entry.printStep,
          });
          if (entry.prints.length > 16) entry.prints.shift();
        }
        for (let pi = entry.prints.length - 1; pi >= 0; pi -= 1) {
          const fp = entry.prints[pi];
          fp.life -= 0.011 * spd;
          if (fp.life <= 0.02) {
            entry.prints.splice(pi, 1);
            continue;
          }
          let fpEdge = 1;
          if (fp.x < fadeZone) fpEdge = smoothstep(fp.x / fadeZone);
          else if (fp.x > w - fadeZone) fpEdge = smoothstep((w - fp.x) / fadeZone);
          const fpLifeEase = fp.life * fp.life;
          const fpAlpha = fpLifeEase * 0.76 * fpEdge * entry.alpha;
          if (fpAlpha > 0.015) {
            const fpSpr = getFootprintSprite(cachedDark, fp.step, entry.lastDpr || 1);
            const fpScale = 0.82 + 0.18 * fp.life;
            const fw = FP_W * fpScale;
            const fh = FP_H * fpScale;
            ctx.globalAlpha = fpAlpha;
            ctx.drawImage(fpSpr, fp.x - fw * 0.5, fp.y - fh * 0.5, fw, fh);
          }
        }
      }
      for (let i = actors.length - 1; i >= 0; i -= 1) {
        const actor = actors[i];
        const offset = actor.offset != null ? actor.offset : (i * spacing);
        const ax = entry.paradeX - offset;
        if (ax < -28 || ax > w + 28) continue;
        let edgeAlpha = 1;
        if (ax < fadeZone) edgeAlpha = smoothstep((ax + 16) / (fadeZone + 16));
        else if (ax > w - fadeZone) edgeAlpha = smoothstep((w + 16 - ax) / (fadeZone + 16));
        const finalA = edgeAlpha * entry.alpha;
        if (finalA <= 0.015) continue;

        const phase = entry.paradePhase - i * 0.72;
        const bounceAmp = actor.bounce != null ? actor.bounce : (actor.float ? 3.2 : 2.6);
        const hopSin = Math.abs(Math.sin(phase));
        const hopY = actor.float
          ? -5 - Math.sin(phase) * bounceAmp
          : -hopSin * bounceAmp;

        const spr = getParadeSprite(i, actor, phase, cachedDark, entry.lastDpr || 1);
        ctx.save();
        ctx.globalAlpha = finalA;
        ctx.translate(ax, GROUND_Y + hopY);
        if (actor.tilt) {
          ctx.rotate(Math.sin(phase) * actor.tilt);
        }
        // 陆地行走角色叠加克制的 ±2.7% 弹性挤压拉伸，悬浮角色保持平稳
        if (!actor.float && bounceAmp > 0.5) {
          const stretch = (hopSin - 0.45) * 0.055;
          ctx.scale(1 - stretch, 1 + stretch);
        }
        ctx.drawImage(spr, -SPR_OX, -SPR_OY, SPR_W, SPR_H);
        ctx.restore();
      }
      ctx.globalAlpha = 1;
    };

    const frame = (ts) => {
      if (disposed || document.hidden || cachedBlocked) {
        rafId = 0;
        return;
      }
      const now = Date.now();
      if (now < switchPauseUntil) {
        rafId = 0;
        return;
      }
      // 窗口可见期间无论是否聚焦均保持正常流畅帧率（仅最小化/隐藏由 document.hidden 彻底停帧）；
      // 仅在低配模式、滚动/打字 260ms 交互让步期或持续掉帧时做平滑降频
      const interacting = now < interactYieldUntil;
      const minFrameMs = cachedLowSpec ? 40 : (interacting ? 40 : (autoCap30 ? 32 : 0));
      if (minFrameMs > 0 && lastTs && ts - lastTs < minFrameMs) {
        rafId = requestAnimationFrame(frame);
        return;
      }
      const rawGap = lastTs ? (ts - lastTs) : 16.67;
      if (!cachedLowSpec && !interacting && lastTs && rawGap < 120) {
        emaFrameMs = emaFrameMs * 0.88 + rawGap * 0.12;
        if (!autoCap30) {
          if (emaFrameMs > 25) { slowFrames += 1; if (slowFrames >= 18) { autoCap30 = true; slowFrames = 0; } }
          else slowFrames = Math.max(0, slowFrames - 1);
        } else {
          if (rawGap <= 36) { fastFrames += 1; if (fastFrames >= 120) { autoCap30 = false; fastFrames = 0; emaFrameMs = 18; } }
          else fastFrames = 0;
        }
      }
      const dt = lastTs ? Math.min(2.0, Math.max(0.25, rawGap / 16.67)) : 1;
      lastTs = ts;
      const spd = cachedSpeed * dt;
      tick += 0.02 * spd;

      // 1. 氛围飘落层缓进缓出
      const targetAmb = (cachedWantAmbient && wsVisible) ? 1 : 0;
      const stepAmb = dt * (targetAmb > ambientAlpha ? 0.045 : 0.055);
      if (ambientAlpha < targetAmb) ambientAlpha = Math.min(1, ambientAlpha + stepAmb);
      else if (ambientAlpha > targetAmb) ambientAlpha = Math.max(0, ambientAlpha - stepAmb);

      if (ambientAlpha > 0.008 && ambientCtx && ambientCanvas && wsVisible) {
        const w = wsW;
        const h = wsH;
        const invW = w > 0 ? (1 / w) : 0;
        const baseMul = ambientAlpha * (cachedDark ? 0.48 : 0.42) * (cachedHolidayYield ? 0.55 : 1);
        const hasStep = typeof spec.stepAmbient === 'function';
        const sc = lastAmbScale;
        ambientCtx.setTransform(sc, 0, 0, sc, 0, 0);
        if (ambNeedFullClear) {
          ambientCtx.clearRect(0, 0, w, h);
          ambNeedFullClear = false;
        } else {
          // 脏矩形局部擦除（裁剪到视口，零越界零残影，像素填充带宽降低 ~90%）
          for (let i = 0; i < particles.length; i += 1) {
            const p = particles[i];
            if (p._pr > 0) {
              const rx = Math.max(0, p._px - p._pr);
              const ry = Math.max(0, p._py - p._pr);
              const rw = Math.min(w, p._px + p._pr) - rx;
              const rh = Math.min(h, p._py + p._pr) - ry;
              if (rw > 0 && rh > 0) ambientCtx.clearRect(rx, ry, rw, rh);
            }
          }
        }
        for (let i = 0; i < particles.length; i += 1) {
          const p = particles[i];
          // 三层景深视差（远 0.74 / 中 1.0 / 近 1.22）：按层微调飘速、尺寸与通透度
          if (!p._depth) {
            const tier = i % 3;
            p._depth = tier === 0 ? 0.74 : (tier === 1 ? 1.0 : 1.22);
            p._depthAlpha = tier === 0 ? 0.72 : (tier === 1 ? 1.0 : 1.12);
          }
          const dSpd = spd * (0.76 + 0.24 * p._depth);
          if (hasStep) {
            spec.stepAmbient(p, dSpd, tick);
          } else {
            p.x += (p.vx + Math.sin(tick + p.phase) * 0.28) * dSpd;
            p.y += p.vy * dSpd;
            p.rot += (p.vrot || 0) * dSpd;
          }
          if (p.y > h + 30 || p.x < -38 || p.x > w + 38) {
            spec.resetAmbient(p, w, h, false);
          }
          // 全屏飘落柔和系数 + 中央正文阅读区自动淡化 + 景深矩阵缩放（零 save/restore）
          const nx = invW > 0 ? Math.abs(p.x * invW - 0.5) * 2 : 1;
          const edgeT = nx > 0.52 ? Math.min(1, (nx - 0.52) * 2.0833) : 0;
          const readZoneMul = 0.62 + 0.38 * edgeT * edgeT;
          ambientCtx.globalAlpha = Math.min(1, (p.alpha || 0.36) * baseMul * readZoneMul * p._depthAlpha);
          const dsc = sc * p._depth;
          if (p.rot) {
            const c = Math.cos(p.rot) * dsc;
            const s = Math.sin(p.rot) * dsc;
            ambientCtx.setTransform(c, s, -s, c, p.x * sc, p.y * sc);
          } else {
            ambientCtx.setTransform(dsc, 0, 0, dsc, p.x * sc, p.y * sc);
          }
          spec.drawAmbient(ambientCtx, p, cachedDark, rrect);
          p._px = Math.floor(p.x);
          p._py = Math.floor(p.y);
          p._pr = Math.ceil(((p.size > 4 ? p.size * 2.2 : (p.size || 1) * 32) * p._depth) + 8);
        }
        ambientCtx.setTransform(sc, 0, 0, sc, 0, 0);
        ambientCtx.globalAlpha = 1;
      } else if (!cachedWantAmbient && ambientAlpha <= 0.008 && ambientCanvas) {
        destroyAmbientCanvas();
      }

      // 2. 多锚点顶边巡游 / 跃出层
      for (const [anchor, entry] of eqPool.entries()) {
        if (!anchor.isConnected) {
          entry.canvas.remove();
          eqPool.delete(anchor);
          continue;
        }
        const wantThis = cachedEqOn && (entry.active || now < entry.graceUntil);
        const targetA = wantThis ? 1 : 0;
        const stepA = dt * (targetA > entry.alpha ? 0.065 : 0.045);
        if (entry.alpha < targetA) entry.alpha = Math.min(1, entry.alpha + stepA);
        else if (entry.alpha > targetA) entry.alpha = Math.max(0, entry.alpha - stepA);

        if (entry.alpha <= 0.008 && !wantThis) {
          entry.canvas.remove();
          eqPool.delete(anchor);
          continue;
        }
        if (entry.ctx && entry.canvas.style.display !== 'none' && entry.alpha > 0.008) {
          const w = entry.geomW;
          entry.ctx.clearRect(0, 0, w, EQ_H);
          if (isParadeMode) {
            drawParadeSquad(entry.ctx, entry, w, spd);
          } else if (typeof spec.drawEq === 'function') {
            const items = entry.items;
            const eqDt = spd * 0.55;
            for (let i = 0; i < items.length; i += 1) {
              const it = items[i];
              if (it.delay > 0) { it.delay -= eqDt; continue; }
              it.age = (it.age || 0) + eqDt;
              it.x += (it.vx + Math.sin(it.age * 0.14 + (it.phase || 0)) * 0.25 * (it.sway || 0.4)) * eqDt;
              it.y += it.vy * eqDt;
              it.vy += (it.g || 0.11) * eqDt;
              it.rot += (it.vrot || 0) * eqDt;
              const maxA = it.maxAlpha || it.alpha || 0.85;
              let pAlpha = maxA;
              if (it.age < 4.5) pAlpha = (it.age / 4.5) * maxA;
              else if (it.vy > 0 && it.y > EQ_H * 0.62) {
                pAlpha = Math.max(0, maxA * (1 - (it.y - EQ_H * 0.62) / (EQ_H * 0.38)));
              }
              if (it.y > EQ_H + 8 || it.x < -16 || it.x > w + 16) {
                spec.resetEq(it, w, EQ_H, false);
                continue;
              }
              const alpha = Math.max(0, Math.min(1, pAlpha * entry.alpha));
              if (alpha > 0.015) {
                entry.ctx.save();
                entry.ctx.globalAlpha = alpha;
                entry.ctx.translate(it.x, it.y);
                if (it.rot) entry.ctx.rotate(it.rot);
                spec.drawEq(entry.ctx, it, cachedDark, rrect);
                entry.ctx.restore();
              }
            }
          }
        }
      }

      const keepRunning = ((cachedWantAmbient && wsVisible) || ambientAlpha > 0.01) || eqPool.size > 0;
      if (keepRunning) {
        rafId = requestAnimationFrame(frame);
      } else {
        rafId = 0;
      }
    };

    const sync = () => {
      if (disposed) return;
      const now = Date.now();
      const reduced = isReducedMotion();
      const pluginOpen = isPluginPanelVisible();
      const hole = hasBrowserHole();
      cachedBlocked = hole;
      cachedLowSpec = Boolean(api.getSetting('lowSpecMode'));

      cachedHolidayYield = Boolean(
        api.getSetting('holidayAutoYield') &&
        typeof api.isOfficialHolidayActive === 'function' &&
        api.isOfficialHolidayActive()
      );
      // 节日避让表现为降密/降透/降层轻柔退让，不销毁飘落画布
      cachedWantAmbient = api.getSetting('ambientFx') && !reduced && !pluginOpen && !hole;
      cachedEqOn = api.getSetting('eqDock') && !reduced && !pluginOpen && !hole;
      cachedDensity = typeof api.getAmbientDensity === 'function' ? api.getAmbientDensity() : 1.0;
      cachedSpeed = typeof api.getAmbientSpeed === 'function' ? api.getAmbientSpeed() : 1.0;
      cachedDark = document.documentElement?.getAttribute('data-atk-mode') === 'dark';

      if (cachedWantAmbient) {
        ensureAmbientCanvas();
      } else if (ambientCanvas) {
        destroyAmbientCanvas();
      }

      const workingList = cachedEqOn ? findWorkingComposers() : [];
      const workingSet = new Set(workingList);
      for (const anchor of workingList) {
        ensureEqEntry(anchor, now);
      }
      for (const [anchor, entry] of eqPool.entries()) {
        if (!workingSet.has(anchor)) {
          entry.active = false;
          if (!anchor.isConnected || hole) {
            entry.canvas.remove();
            eqPool.delete(anchor);
          } else {
            positionEqEntry(anchor, entry);
          }
        }
      }

      const isStreamingNow = workingList.length > 0;
      if (isStreamingNow) {
        if (!wasStreaming) streamingStartedAt = now;
        wasStreaming = true;
        if (document.documentElement) document.documentElement.setAttribute('data-atk-streaming', '1');
      } else {
        if (wasStreaming && api.getSetting('completionSound') && (now - streamingStartedAt) >= 2000) {
          playCompletionChime();
        }
        wasStreaming = false;
        if (document.documentElement) document.documentElement.removeAttribute('data-atk-streaming');
      }

      if (typeof spec.onSyncExtra === 'function') {
        try { spec.onSyncExtra(api); } catch {}
      }

      if (!(cachedWantAmbient && wsVisible) && ambientAlpha <= 0.01 && eqPool.size === 0 && rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      ensureLoopRunning();
    };

    const onVisibility = () => {
      if (disposed) return;
      lastTs = 0;
      windowFocused = !document.hidden && (typeof document.hasFocus === 'function' ? document.hasFocus() : true);
      if (document.hidden) {
        if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
      } else {
        if (ambientCanvas) syncAmbientRect();
        sync();
      }
    };
    const onFocus = () => { windowFocused = true; ensureLoopRunning(); };
    const onBlur = () => { windowFocused = false; };

    const onResize = () => {
      if (disposed) return;
      if (resizeTimer) clearTimeout(resizeTimer);
      // 120ms 防抖：拖拽缩放窗口期间避免逐像素反复销毁重建全屏 Canvas GPU 纹理
      resizeTimer = setTimeout(() => {
        resizeTimer = 0;
        if (disposed || document.hidden) return;
        if (ambientCanvas) syncAmbientRect();
        for (const [anchor, entry] of eqPool.entries()) positionEqEntry(anchor, entry);
      }, 120);
    };

    const onUserInteract = () => { interactYieldUntil = Date.now() + 260; };
    window.addEventListener('resize', onResize, { passive: true });
    window.addEventListener('wheel', onUserInteract, { passive: true, capture: true });
    document.addEventListener('scroll', onUserInteract, { passive: true, capture: true });
    document.addEventListener('keydown', onUserInteract, { passive: true, capture: true });
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', onFocus);
    window.addEventListener('blur', onBlur);

    window.__ATK_EXTRAS_REFRESH__ = (opts) => {
      if (disposed) return;
      if (opts && opts.conversationChanged) {
        clearEqPool();
        wasStreaming = false;
        ambientAlpha = 0;
        ambNeedFullClear = true; if (ambientCtx && ambientCanvas) ambientCtx.clearRect(0, 0, wsW, wsH);
        if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
        switchPauseUntil = Date.now() + 220;
        if (switchResumeTimer) clearTimeout(switchResumeTimer);
        switchResumeTimer = setTimeout(() => {
          switchResumeTimer = 0;
          if (!disposed) {
            if (ambientCanvas) {
              syncAmbientRect();
              particles = particles.map(() => spec.resetAmbient({}, wsW, wsH, true));
            }
            sync();
          }
        }, 230);
        return;
      }
      if ((!opts || !opts.__fromApplyAll) && typeof api.syncFeatureSettings === 'function') {
        try { api.syncFeatureSettings(); } catch {}
      }
      sync();
    };

    sync();
    pollTimer = setInterval(sync, 1500);

    return () => {
      disposed = true;
      if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
      if (pollTimer) { clearInterval(pollTimer); pollTimer = 0; }
      if (watchdogTimer) { clearInterval(watchdogTimer); watchdogTimer = 0; }
      if (switchResumeTimer) { clearTimeout(switchResumeTimer); switchResumeTimer = 0; }
      if (resizeTimer) { clearTimeout(resizeTimer); resizeTimer = 0; }
      window.removeEventListener('resize', onResize);
      window.removeEventListener('wheel', onUserInteract, true);
      document.removeEventListener('scroll', onUserInteract, true);
      document.removeEventListener('keydown', onUserInteract, true);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('blur', onBlur);
      destroyAmbientCanvas();
      clearEqPool();
      paradeSpriteCache.clear();
      if (typeof spec.onDisposeExtra === 'function') {
        try { spec.onDisposeExtra(); } catch {}
      }
      delete window.__ATK_EXTRAS_REFRESH__;
    };
  };

  window.__ATK_AMBIENT_ENGINE__ = { mount, rrect };
})();
