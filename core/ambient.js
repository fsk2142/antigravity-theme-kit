/**
 * Antigravity Theme Kit · 统一动效与多锚点巡游引擎 (core/ambient.js · v3.2.0)
 * 新增：WebP Sprite Sheet 异步解码 (createAtlas) + directDraw 直绘零离屏烘焙 +
 *      顶边脏矩形局部擦除 + 全屏氛围 DPR 1.0 锁定 + CSS 合成器零 CPU 飘落模式 +
 *      多动作角色导演机 (sceneDirector: 1-3 角色动态出场/独行优先/多状态动作机)
 *
 * 集中管理全部 5 套主题的公共生命周期（彻底消除各主题重复代码）：
 *   1. 可靠工作状态检测（仅信可见未禁用的停止键与真实加载指示器，杜绝误判）
 *   2. 多锚点池（主窗口与任意子 Agent 面板各自独立运行输入框顶边 Q 版巡游小队）
 *   3. 支持多角色巡游小队（parade）与顶边自定义动画（drawCustomDock，如随机开花）
 *   4. 全局缓进缓出 + 左右 28px 边缘柔化淡入淡出
 *   5. 插件面板 iframe 自动避让（打开「用量统计」等插件面板时自动缓出停帧，零穿透）
 *   6. 会话切换感知与 220ms 切换暂停 + 独立 1s Watchdog 自恢复
 */
;(() => {
  const COMPOSER_SEL = '#antigravity\\.agentSidePanelInputBox, [id="antigravity.agentSidePanelInputBox"], .surface-composer, [data-side-panel-composer], [data-testid="side-question-tab-composer"]';
  const STOP_BTN_SEL = [
    'button[data-testid="input-cancel-button"]',
    'button[data-testid*="cancel" i]:not([aria-label*="取消编辑" i]):not([aria-label*="Cancel edit" i])',
    'button[data-testid*="stop" i]:not([aria-label*="录音" i]):not([aria-label*="Record" i])',
    'button[aria-label*="停止" i]:not([aria-label*="录音" i]):not([aria-label*="转录" i])',
    'button[aria-label*="中断" i]',
    'button[aria-label*="Stop" i]:not([aria-label*="Record" i]):not([aria-label*="transcript" i])',
    'button[aria-label*="Cancel" i]:not([aria-label*="Cancel edit" i]):not([aria-label*="recording" i])',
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
    let btns = document.querySelectorAll('button[data-testid="input-cancel-button"]');
    if (btns.length === 0) btns = document.querySelectorAll(STOP_BTN_SEL);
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
        if (!hasBgTask && (findWorkingComposers._bgTick = ((findWorkingComposers._bgTick || 0) + 1) % 3) === 1) {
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
      if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
        try { Promise.resolve(ctx.resume()).catch(() => {}); } catch {}
      }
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

  /**
   * 轻量 WebP Sprite Sheet / 单图图集加载器（优先 createImageBitmap 异步后台解码 + 1:1 预缩放，
   * 规避主线程解码卡顿与运行时重采样；切主题调用 release() 立即 .close() 释放显存）
   */
  const createAtlas = (opts = {}) => {
    const cols = Math.max(1, Number(opts.cols) || 1);
    const rows = Math.max(1, Number(opts.rows) || 1);
    let source = null;
    let loading = false;
    let failed = false;
    let released = false;
    let cellW = Number(opts.cellW) || 0;
    let cellH = Number(opts.cellH) || 0;

    const finalizeSource = (img) => {
      if (released) {
        if (img && typeof img.close === 'function') { try { img.close(); } catch {} }
        return;
      }
      source = img;
      loading = false;
      const nw = img.width || img.naturalWidth || 0;
      const nh = img.height || img.naturalHeight || 0;
      if (!cellW && nw > 0) cellW = nw / cols;
      if (!cellH && nh > 0) cellH = nh / rows;
    };

    const loadViaImage = (url) => {
      try {
        const im = new Image();
        im.decoding = 'async';
        im.onload = () => {
          if (im.naturalWidth > 0 && im.naturalHeight > 0) finalizeSource(im);
          else { loading = false; failed = true; }
        };
        im.onerror = () => { loading = false; failed = true; };
        im.src = url;
      } catch {
        loading = false;
        failed = true;
      }
    };

    const ensureLoaded = () => {
      if (source || loading || failed || released) return;
      const url = opts.src || opts.url;
      if (!url) { failed = true; return; }
      loading = true;
      if (typeof fetch === 'function' && typeof createImageBitmap === 'function') {
        fetch(url).then((r) => {
          if (!r.ok) throw new Error('HTTP ' + r.status);
          return r.blob();
        }).then((blob) => {
          const bmpOpts = {};
          if (Number(opts.resizeWidth) > 0) bmpOpts.resizeWidth = Math.round(Number(opts.resizeWidth));
          if (Number(opts.resizeHeight) > 0) bmpOpts.resizeHeight = Math.round(Number(opts.resizeHeight));
          if (bmpOpts.resizeWidth || bmpOpts.resizeHeight) bmpOpts.resizeQuality = 'high';
          return Object.keys(bmpOpts).length ? createImageBitmap(blob, bmpOpts) : createImageBitmap(blob);
        }).then(finalizeSource).catch(() => {
          if (!released) loadViaImage(url);
        });
      } else {
        loadViaImage(url);
      }
    };

    return {
      preload: ensureLoaded,
      isReady: () => {
        if (!source && !loading && !failed && !released) ensureLoaded();
        return Boolean(source);
      },
      drawCell: (ctx, col, row, dx, dy, dw, dh, flipX = false) => {
        if (!source) {
          ensureLoaded();
          return false;
        }
        const cw = cellW || ((source.width || source.naturalWidth || 0) / cols);
        const ch = cellH || ((source.height || source.naturalHeight || 0) / rows);
        if (cw <= 0 || ch <= 0) return false;
        const cIdx = ((col % cols) + cols) % cols;
        const rIdx = ((row % rows) + rows) % rows;
        const rx = Math.round(dx);
        const ry = Math.round(dy);
        const rw = Math.max(1, Math.round(dw));
        const rh = Math.max(1, Math.round(dh));
        if (flipX) {
          ctx.save();
          ctx.translate(rx + rw, ry);
          ctx.scale(-1, 1);
          ctx.drawImage(source, cIdx * cw, rIdx * ch, cw, ch, 0, 0, rw, rh);
          ctx.restore();
        } else {
          ctx.drawImage(source, cIdx * cw, rIdx * ch, cw, ch, rx, ry, rw, rh);
        }
        return true;
      },
      release: () => {
        released = true;
        if (source) {
          if (typeof source.close === 'function') { try { source.close(); } catch {} }
          else if ('src' in source) { try { source.src = ''; } catch {} }
          source = null;
        }
        loading = false;
      },
    };
  };

  let activeMountDispose = null;
  let captureSpecTarget = null;

  const mount = (api, spec) => {
    if (captureSpecTarget) {
      captureSpecTarget.spec = spec;
      return () => {};
    }
    if (!api || !api.IS_TOP_WINDOW || !document.body) return () => {};
    if (typeof activeMountDispose === 'function') {
      try { activeMountDispose(); } catch {}
      activeMountDispose = null;
    }
    let disposed = false;
    let rafId = 0;
    let pollTimer = 0;
    let resizeTimer = 0;
    let switchResumeTimer = 0;
    let lastTs = 0;
    let tick = 0;
    let switchPauseUntil = 0;

    const isDirectorMode = Boolean(spec.sceneDirector && Array.isArray(spec.sceneDirector.actors) && spec.sceneDirector.actors.length > 0);
    const isParadeMode = !isDirectorMode && Array.isArray(spec.parade) && spec.parade.length > 0;
    const isCssAmbientMode = Boolean(spec.cssAmbient && typeof spec.cssAmbient.buildNodes === 'function');
    const ambientCapable = isCssAmbientMode || (typeof spec.drawAmbient === 'function' && typeof spec.resetAmbient === 'function');
    const dockCapable = Boolean(
      spec && (
        (spec.sceneDirector && typeof spec.sceneDirector === 'object') ||
        (Array.isArray(spec.parade) && spec.parade.length > 0) ||
        typeof spec.drawCustomDock === 'function' ||
        typeof spec.drawEq === 'function' ||
        typeof spec.resetEq === 'function'
      )
    );
    const EQ_H = isDirectorMode ? (spec.sceneDirector.height || spec.paradeHeight || 54) : (isParadeMode ? (spec.paradeHeight || 48) : (spec.eqHeight || 62));
    const GROUND_Y = (isDirectorMode || isParadeMode) ? (EQ_H - 5) : (EQ_H - 4);
    let consecutiveErrors = 0;
    let cssAmbientLayer = null;
    const EQ_GRACE_MS = 900;

    let cachedWantAmbient = true;
    let cachedEqOn = dockCapable;
    let cachedWatchStream = true;
    let cachedActorsOn = true;
    let cachedWeatherOn = true;
    let cachedDensity = 2.5;
    let cachedScale = 2.5;
    let cachedSpeed = 1.0;
    let cachedOpacity = 0.6;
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
    // 原生高刷渲染（仅低配模式或窗口失焦且无活跃动效时降频至 30fps）
    // 巡游小队 & 足迹离屏精灵图集缓存（静态角色 1 帧，动态角色 4π 周期 12 槽位、最高 1.5x 懒烘焙；切走或超限自动释放显存）
    const SPR_W = 68;
    const SPR_H = 64;
    const SPR_OX = 34;
    const SPR_OY = 52;
    const FP_W = 18;
    const FP_H = 12;
    const FP_OX = 9;
    const FP_OY = 6;
    const ANIM_SLOTS = Math.max(1, Math.min(16, Number(spec.paradeSlots) || 12));
    const ANIM_PERIOD = Number(spec.paradePeriod) > 0 ? Number(spec.paradePeriod) : (Math.PI * 4);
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
      const bakeDpr = cachedLowSpec ? 1 : Math.min(2.0, Math.max(dpr, 1));
      const key = `${idx}|${dark ? 1 : 0}|${bakeDpr}|${slot}`;
      let cv = paradeSpriteCache.get(key);
      if (cv) return cv;
      cv = document.createElement('canvas');
      cv.width = Math.max(1, Math.round(SPR_W * bakeDpr));
      cv.height = Math.max(1, Math.round(SPR_H * bakeDpr));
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
      if (paradeSpriteCache.size > 120) {
        for (const oldCv of paradeSpriteCache.values()) { oldCv.width = 0; oldCv.height = 0; }
        paradeSpriteCache.clear();
      }
      paradeSpriteCache.set(key, cv);
      return cv;
    };

    const getFootprintSprite = (dark, step, dpr) => {
      const parity = step & 1;
      const key = `fp|${dark ? 1 : 0}|${dpr}|${parity}`;
      let cv = paradeSpriteCache.get(key);
      if (cv) return cv;
      cv = document.createElement('canvas');
      cv.width = Math.max(1, Math.round(FP_W * dpr));
      cv.height = Math.max(1, Math.round(FP_H * dpr));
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
    const pulseMeta = new WeakMap();
    const activePulseBtns = new Set();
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
      const targetScale = cachedLowSpec ? 0.75 : Math.min(window.devicePixelRatio || 1, 2.0);
      if (wsW !== wr.width || wsH !== wr.height || lastAmbScale !== targetScale) {
        wsW = wr.width;
        wsH = wr.height;
        lastAmbScale = targetScale;
        ambientCanvas.style.width = `${wr.width}px`;
        ambientCanvas.style.height = `${wr.height}px`;
        const bw = Math.max(1, Math.round(wr.width * targetScale));
        const bh = Math.max(1, Math.round(wr.height * targetScale));
        if (ambientCanvas.width !== bw || ambientCanvas.height !== bh) {
          ambientCanvas.width = bw;
          ambientCanvas.height = bh;
        }
        if (ambientCtx) {
          ambientCtx.setTransform(targetScale, 0, 0, targetScale, 0, 0);
          ambientCtx.imageSmoothingEnabled = true;
          try { ambientCtx.imageSmoothingQuality = 'high'; } catch {}
        }
        ambNeedFullClear = true;
      }
    };

    let ambRectTick = 0;
    const ensureCssAmbientLayer = () => {
      const wr = getMainWorkspaceRect();
      if (!wr) {
        if (cssAmbientLayer) cssAmbientLayer.style.display = 'none';
        wsVisible = false;
        return;
      }
      wsVisible = true;
      const wantZ = cachedHolidayYield ? '18' : '42';
      if (!cssAmbientLayer || !cssAmbientLayer.isConnected) {
        cssAmbientLayer = api.markNode(document.createElement('div'));
        cssAmbientLayer.id = 'atk-ambient-css-layer';
        cssAmbientLayer.setAttribute('aria-hidden', 'true');
        cssAmbientLayer.style.cssText = `position:fixed;overflow:hidden;pointer-events:none;z-index:${wantZ};contain:strict;`;
        document.body.appendChild(cssAmbientLayer);
        const baseCount = spec.baseAmbientCount || 14;
        const lowMul = cachedLowSpec ? 0.5 : 1;
        const holidayMul = cachedHolidayYield ? 0.38 : 1;
        const wantCount = Math.min(32, Math.max(3, Math.round(baseCount * cachedDensity * lowMul * holidayMul)));
        try { spec.cssAmbient.buildNodes(cssAmbientLayer, wantCount, cachedDark, cachedSpeed); } catch {}
      }
      cssAmbientLayer.style.display = 'block';
      cssAmbientLayer.style.zIndex = wantZ;
      cssAmbientLayer.style.left = `${wr.left}px`;
      cssAmbientLayer.style.top = `${wr.top}px`;
      cssAmbientLayer.style.width = `${wr.width}px`;
      cssAmbientLayer.style.height = `${wr.height}px`;
    };

    const destroyCssAmbientLayer = () => {
      if (cssAmbientLayer) { cssAmbientLayer.remove(); cssAmbientLayer = null; }
    };

    const ensureAmbientCanvas = (forceRect = false) => {
      if (isCssAmbientMode) { ensureCssAmbientLayer(); return; }
      if (typeof spec.drawAmbient !== 'function' || typeof spec.resetAmbient !== 'function') return;
      const baseCount = spec.baseAmbientCount || 15;
      const lowMul = cachedLowSpec ? 0.5 : 1;
      const holidayMul = cachedHolidayYield ? 0.38 : 1;
      const wantCount = Math.min(160, Math.max(3, Math.round(baseCount * cachedDensity * lowMul * holidayMul)));
      const wantZ = cachedHolidayYield ? '18' : '42';
      if (!ambientCanvas || !ambientCanvas.isConnected) {
        ambientCanvas = api.markNode(document.createElement('canvas'));
        ambientCanvas.id = 'atk-ambient-canvas';
        ambientCanvas.style.cssText = `display:none;position:fixed;pointer-events:none;z-index:${wantZ};transform:translateZ(0);will-change:transform;contain:strict;`;
        lastAmbZ = wantZ;
        wsL = -1; wsT = -1; wsW = 0; wsH = 0; wsVisible = false;
        document.body.appendChild(ambientCanvas);
        ambientCtx = ambientCanvas.getContext('2d', { alpha: true }) || ambientCanvas.getContext('2d');
        syncAmbientRect();
        ambRectTick = 0;
        particles = Array.from({ length: wantCount }, () => spec.resetAmbient({}, Math.max(wsW, 480), Math.max(wsH, 320), true));
      } else {
        if (lastAmbZ !== wantZ) { lastAmbZ = wantZ; ambientCanvas.style.zIndex = wantZ; }
        ambRectTick = (ambRectTick + 1) % 4;
        if (forceRect || !wsVisible || ambRectTick === 0) syncAmbientRect();
        if (particles.length !== wantCount) {
          if (particles.length > wantCount) { particles.length = wantCount; ambNeedFullClear = true; }
          while (particles.length < wantCount) particles.push(spec.resetAmbient({}, Math.max(wsW, 480), Math.max(wsH, 320), true));
        }
      }
    };

    const destroyAmbientCanvas = () => {
      destroyCssAmbientLayer();
      if (ambientCanvas) { ambientCanvas.width = 0; ambientCanvas.height = 0; ambientCanvas.remove(); ambientCanvas = null; ambientCtx = null; }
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
        const pw = Math.max(1, Math.round(w * dpr));
        const ph = Math.max(1, Math.round(EQ_H * dpr));
        if (entry.canvas.width !== pw || entry.canvas.height !== ph) {
          entry.canvas.width = pw;
          entry.canvas.height = ph;
        }
        if (entry.ctx) {
          entry.ctx.imageSmoothingEnabled = true;
          try { entry.ctx.imageSmoothingQuality = 'high'; } catch {}
          entry.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        }
        entry.needFullClear = true;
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
        cv.style.cssText = 'display:none;position:fixed;pointer-events:none;z-index:45;transform:translateZ(0);will-change:transform;contain:strict;';
        document.body.appendChild(cv);
        const c2d = cv.getContext('2d', { alpha: true }) || cv.getContext('2d');
        entry = {
          canvas: cv,
          ctx: c2d,
          paradeX: -24,
          paradePhase: 0,
          prints: [],
          lastPrintX: -999,
          printStep: 0,
          geomW: 240,
          active: true,
          graceUntil: now + EQ_GRACE_MS,
          alpha: 0,
          dirtyBoxes: [],
          needFullClear: true,
          director: null,
        };
        eqPool.set(anchor, entry);
        positionEqEntry(anchor, entry);
      } else {
        entry.active = true;
        entry.graceUntil = now + EQ_GRACE_MS;
        positionEqEntry(anchor, entry);
      }
      return entry;
    };

    // 当工作态舞台自带地面/水体/草坪（drawStageBg 或 drawCustomDock）时，同步淡出底层静态 .atk-composer-top-art 避免双层重影
    const stageReplacesTopDecor = Boolean(
      (isDirectorMode && typeof spec.sceneDirector?.drawStageBg === 'function')
      || typeof spec.drawCustomDock === 'function'
    );
    const findTopArtForAnchor = (anchor) => {
      if (!anchor || !anchor.isConnected) return null;
      const direct = anchor.querySelector?.(':scope > .atk-composer-top-art');
      if (direct) return direct;
      const host = anchor.closest?.('[data-atk-composer-host="1"]');
      if (host) return host.querySelector?.(':scope > .atk-composer-top-art') || null;
      return anchor.querySelector?.('.atk-composer-top-art') || null;
    };
    const restoreTopArtFade = (entry) => {
      if (!entry) return;
      const el = entry.topArtEl;
      if (el && el.isConnected && el.style.opacity !== '') el.style.opacity = '';
      entry.topArtEl = null;
      entry.lastTopArtOp = '';
    };
    const syncTopArtFade = (anchor, entry) => {
      if (!stageReplacesTopDecor) return;
      let el = entry.topArtEl;
      if (!el || !el.isConnected) {
        el = findTopArtForAnchor(anchor);
        entry.topArtEl = el;
        entry.lastTopArtOp = '';
      }
      if (!el) return;
      const opStr = entry.alpha <= 0.008 ? '' : Math.max(0, Math.min(1, 1 - entry.alpha)).toFixed(3);
      if (entry.lastTopArtOp !== opStr) {
        entry.lastTopArtOp = opStr;
        el.style.opacity = opStr;
      }
    };

    const clearEqPool = () => {
      for (const entry of eqPool.values()) {
        restoreTopArtFade(entry);
        if (entry.canvas) {
          entry.canvas.width = 0;
          entry.canvas.height = 0;
          entry.canvas.remove();
        }
      }
      eqPool.clear();
      if (document.documentElement) document.documentElement.removeAttribute('data-atk-streaming');
    };

    const ensureLoopRunning = () => {
      if (disposed || document.hidden || cachedBlocked || rafId) return;
      if (Date.now() < switchPauseUntil) return;
      const needAmbient = !isCssAmbientMode && ((cachedWantAmbient && wsVisible) || ambientAlpha > 0.01);
      const needEq = eqPool.size > 0;
      if (needAmbient || needEq) {
        lastTs = 0;
        rafId = requestAnimationFrame(frame);
      }
    };

    const drawParadeSquad = (ctx, entry, w, spd) => {
      if (!cachedActorsOn) return;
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
            const fx = Math.round(fp.x - fw * 0.5);
            const fy = Math.round(fp.y - fh * 0.5);
            ctx.globalAlpha = fpAlpha;
            ctx.drawImage(fpSpr, fx, fy, fw, fh);
            entry.dirtyBoxes.push(fx - 2, fy - 2, fw + 4, fh + 4);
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
        const drawX = Math.round(ax);
        const drawY = Math.round(GROUND_Y + hopY);

        ctx.save();
        ctx.globalAlpha = finalA;
        ctx.translate(drawX, drawY);
        if (actor.tilt) {
          ctx.rotate(Math.sin(phase) * actor.tilt);
        }
        // 陆地行走角色叠加克制的 ±2.7% 弹性挤压拉伸，悬浮角色保持平稳
        if (!actor.float && bounceAmp > 0.5) {
          const stretch = (hopSin - 0.45) * 0.055;
          ctx.scale(1 - stretch, 1 + stretch);
        }
        if (actor.directDraw) {
          // WebP 位图直绘快路径：跳过冗余离屏画布烘焙，零中间显存拷贝
          actor.draw(ctx, phase, cachedDark, rrect);
        } else {
          const spr = getParadeSprite(i, actor, phase, cachedDark, entry.lastDpr || 1);
          ctx.drawImage(spr, -SPR_OX, -SPR_OY, SPR_W, SPR_H);
        }
        ctx.restore();
        entry.dirtyBoxes.push(drawX - SPR_OX - 6, drawY - SPR_OY - 6, SPR_W + 12, SPR_H + 12);
      }
      ctx.globalAlpha = 1;
    };

    // 多动作角色导演机（支持 1-3 角色全舞台任意位置互动、慢走/小跑/疾跑变速与丝滑加减速、双/三角色群戏剧本）
    let pendingForceScene = null;
    const pickPaceProfile = (forced) => {
      if (forced === 'dash') return { name: 'dash', mul: 2.05 + Math.random() * 0.35 };
      const r = Math.random();
      if (r < 0.24) return { name: 'stroll', mul: 0.72 + Math.random() * 0.16 };
      if (r < 0.72) return { name: 'trot', mul: 1.05 + Math.random() * 0.30 };
      return { name: 'dash', mul: 1.80 + Math.random() * 0.50 };
    };

    const spawnDirectorOuting = (st, w, forcedScene = null) => {
      const cfg = spec.sceneDirector;
      const pool = cfg.actors;
      const maxConc = Math.max(1, Math.min(3, Number(cfg.maxConcurrent) || 3, pool.length));
      const soloW = cfg.soloWeight != null ? Number(cfg.soloWeight) : 0.72;
      const duoW = cfg.duoWeight != null ? Number(cfg.duoWeight) : 0.20;

      let count = 1;
      let groupType = null;
      if (forcedScene === 'solo' || forcedScene === 'dash') {
        count = 1;
      } else if (forcedScene === 'meet' || forcedScene === 'toss') {
        count = Math.min(2, maxConc);
        groupType = forcedScene;
      } else if (forcedScene === 'party') {
        count = Math.min(3, maxConc);
        groupType = count >= 3 ? 'party' : 'meet';
      } else if (forcedScene === 'chase') {
        count = Math.min(2 + (Math.random() < 0.4 ? 1 : 0), maxConc);
        groupType = 'chase';
      } else {
        const roll = Math.random();
        if (maxConc >= 3 && roll > soloW + duoW) count = 3;
        else if (maxConc >= 2 && roll > soloW) count = 2;
      }

      const indices = pool.map((_, idx) => idx);
      if (count === 1 && pool.length > 1 && st.lastSoloIdx >= 0) {
        const filtered = indices.filter((i) => i !== st.lastSoloIdx);
        const picked = filtered[Math.floor(Math.random() * filtered.length)];
        st.lastSoloIdx = picked;
        indices.length = 0;
        indices.push(picked);
      } else {
        for (let i = indices.length - 1; i > 0; i -= 1) {
          const j = Math.floor(Math.random() * (i + 1));
          const tmp = indices[i]; indices[i] = indices[j]; indices[j] = tmp;
        }
        indices.length = count;
      }

      const gap = Number(cfg.spacing) || 46;
      const baseSpeed = Number(cfg.speed) || 0.96;
      const stopPool = Array.isArray(cfg.stopActions) && cfg.stopActions.length ? cfg.stopActions : ['look', 'hop', 'idle'];

      if (!groupType && count >= 2 && w > 220 && cfg.enableGroupEvents !== false) {
        if (count === 3) {
          groupType = Math.random() < 0.72 ? 'party' : 'chase';
        } else {
          const r = Math.random();
          groupType = r < 0.42 ? 'meet' : (r < 0.78 ? 'toss' : 'chase');
        }
      }

      // 全舞台任意位置触发互动（14% ~ 86%，并做安全边距钳制防止出界）
      const rawMeetX = Math.round(w * (0.14 + Math.random() * 0.72));
      const safePad = groupType === 'party' ? 76 : 56;
      const meetX = Math.max(safePad, Math.min(w - safePad, rawMeetX));
      const baseDir = (cfg.allowBidirectional !== false && Math.random() < 0.38) ? -1 : 1;
      const pace = pickPaceProfile(forcedScene === 'dash' ? 'dash' : null);

      if (groupType === 'meet' && count >= 2) {
        const approachMul = 0.95 + Math.random() * 0.65; // 进场可慢可快
        st.group = { type: 'meet', phase: 'approach', timer: 0, meetX, durA: 1.35, durB: 1.65 };
        st.cast = indices.map((actorIdx, slot) => {
          const actor = pool[actorIdx];
          const dir = slot === 0 ? 1 : -1;
          const targetX = slot === 0 ? (meetX - 24) : (meetX + 24);
          const sp = (actor.speed || baseSpeed) * approachMul * (0.95 + Math.random() * 0.18);
          return {
            actor, actorIdx,
            x: dir === 1 ? -24 : (w + 24),
            dir, facing: dir,
            speed: sp, curSpeed: sp,
            state: 'enter', stateTimer: 0, phase: slot * 0.9,
            targetX, arrived: false,
            pauseX: -9999, didPause: true, pauseAction: 'sniff', pauseDur: 0,
            burstX: -9999, didBurst: true,
            done: false,
          };
        });
        return;
      }

      if (groupType === 'toss' && count >= 2) {
        const dir = baseDir;
        const approachMul = 0.95 + Math.random() * 0.60;
        st.group = { type: 'toss', phase: 'approach', timer: 0, meetX, dur: 3.0, dir };
        st.cast = indices.map((actorIdx, slot) => {
          const actor = pool[actorIdx];
          const targetX = slot === 0 ? (meetX + dir * 28) : (meetX - dir * 28);
          const sp = (actor.speed || baseSpeed) * approachMul * (slot === 0 ? 1.06 : 1.02);
          return {
            actor, actorIdx,
            x: dir === 1 ? (-24 - slot * (gap + 14)) : (w + 24 + slot * (gap + 14)),
            dir, facing: dir,
            speed: sp, curSpeed: sp,
            state: 'enter', stateTimer: 0, phase: slot * 0.8,
            targetX, arrived: false,
            pauseX: -9999, didPause: true, pauseAction: 'dig', pauseDur: 0,
            burstX: -9999, didBurst: true,
            done: false,
          };
        });
        return;
      }

      if (groupType === 'party' && count >= 3) {
        const approachMul = 1.05 + Math.random() * 0.55;
        st.group = { type: 'party', phase: 'approach', timer: 0, meetX, durA: 0.95, durB: 2.75 };
        const slotsCfg = [
          { dir: 1, startX: -24, targetX: meetX - 44, faceIn: 1 },
          { dir: -1, startX: w + 24, targetX: meetX + 44, faceIn: -1 },
          { dir: 1, startX: -76, targetX: meetX, faceIn: -1 },
        ];
        st.cast = indices.map((actorIdx, slot) => {
          const actor = pool[actorIdx];
          const sc = slotsCfg[slot] || slotsCfg[0];
          const sp = (actor.speed || baseSpeed) * approachMul * (slot === 2 ? 1.15 : 1.02);
          return {
            actor, actorIdx,
            x: sc.startX,
            dir: sc.dir, facing: sc.dir, faceIn: sc.faceIn,
            speed: sp, curSpeed: sp,
            state: 'enter', stateTimer: 0, phase: slot * 1.1,
            targetX: sc.targetX, arrived: false,
            pauseX: -9999, didPause: true, pauseAction: 'hop', pauseDur: 0,
            burstX: -9999, didBurst: true,
            done: false,
          };
        });
        return;
      }

      // 单只独行（含慢走 / 常规小跑 / 疾跑狂飙 / 中途突然加速）或 加速反超追逐 (chase)
      const isDashSolo = !groupType && pace.name === 'dash';
      st.group = groupType === 'chase' ? { type: 'chase', phase: 'run', timer: 0, triggerX: meetX, boosted: false } : null;
      st.cast = indices.map((actorIdx, slot) => {
        const actor = pool[actorIdx];
        const startX = baseDir === 1 ? (-24 - slot * gap) : (w + 24 + slot * gap);
        const willPause = !groupType && !isDashSolo && w > 200 && Math.random() < 0.62;
        const pauseX = willPause ? Math.max(46, Math.min(w - 46, Math.round(w * (0.12 + Math.random() * 0.76)))) : -9999;
        // 慢走/小跑时有 35% 概率中途突然加速狂飙
        const willBurst = !groupType && !isDashSolo && w > 240 && Math.random() < 0.35;
        const burstX = willBurst ? Math.round(w * (0.28 + Math.random() * 0.44)) : -9999;
        const actorStops = Array.isArray(actor.actions) && actor.actions.length ? actor.actions : stopPool;
        const sp = (actor.speed || baseSpeed) * (groupType === 'chase' ? (1.12 + slot * 0.1) : pace.mul);
        return {
          actor, actorIdx,
          x: startX,
          dir: baseDir, facing: baseDir,
          speed: sp, curSpeed: sp,
          paceName: groupType ? 'chase' : pace.name,
          state: isDashSolo ? 'chase' : 'enter', stateTimer: 0, phase: slot * 0.85,
          pauseX, didPause: false,
          burstX, didBurst: false,
          pauseAction: actorStops[Math.floor(Math.random() * actorStops.length)],
          pauseDur: 1.3 + Math.random() * 1.5,
          done: false,
        };
      });
    };

    const drawDirectorScene = (ctx, entry, w, spd, isPrimaryDock = true) => {
      if (!entry.director) {
        entry.director = { cast: [], cooldown: 0, lastSoloIdx: -1, group: null };
        spawnDirectorOuting(entry.director, w, pendingForceScene);
        pendingForceScene = null;
      } else if (pendingForceScene) {
        spawnDirectorOuting(entry.director, w, pendingForceScene);
        pendingForceScene = null;
        entry.needFullClear = true;
      }
      const st = entry.director;
      const dtSec = spd * (16.67 / 1000);
      const stageDtSec = isPrimaryDock ? dtSec : 0;
      if (spec.sceneDirector.fullRedraw) entry.needFullClear = true;
      if (!cachedActorsOn) {
        if (st.cast.length > 0) entry.needFullClear = true;
        st.cast = [];
        st.group = null;
      }
      if (typeof spec.sceneDirector.drawStageBg === 'function' && entry.alpha > 0.02) {
        ctx.save();
        ctx.globalAlpha = entry.alpha;
        spec.sceneDirector.drawStageBg(ctx, w, EQ_H, GROUND_Y, stageDtSec, cachedDark, st.cast, st);
        ctx.restore();
      }
      if (!cachedActorsOn) {
        if (typeof spec.sceneDirector.drawStageFg === 'function' && entry.alpha > 0.02) {
          ctx.save();
          ctx.globalAlpha = entry.alpha;
          spec.sceneDirector.drawStageFg(ctx, w, EQ_H, GROUND_Y, stageDtSec, cachedDark, st.cast, st);
          ctx.restore();
        }
        ctx.globalAlpha = 1;
        return;
      }
      if (st.cast.length === 0) {
        st.cooldown -= dtSec;
        if (st.cooldown <= 0) spawnDirectorOuting(st, w);
        if (typeof spec.sceneDirector.drawStageFg === 'function' && entry.alpha > 0.02) {
          ctx.save();
          ctx.globalAlpha = entry.alpha;
          spec.sceneDirector.drawStageFg(ctx, w, EQ_H, GROUND_Y, stageDtSec, cachedDark, st.cast, st);
          ctx.restore();
        }
        return;
      }

      // 推进多角色群戏剧本状态机
      const g = st.group;
      if (g && (g.type === 'meet' || g.type === 'toss' || g.type === 'party')) {
        if (g.phase === 'approach') {
          let allArrived = true;
          for (let i = 0; i < st.cast.length; i += 1) {
            const c = st.cast[i];
            if (!c.arrived) {
              const dist = Math.abs(c.targetX - c.x);
              // 接近目标点 42px 内平滑减速刹停
              c.curSpeed = dist < 42 ? Math.max(0.35, c.speed * (dist / 42)) : c.speed;
              const reached = (c.dir === 1 && c.x >= c.targetX) || (c.dir === -1 && c.x <= c.targetX);
              if (reached) {
                c.x = c.targetX;
                c.curSpeed = 0;
                c.arrived = true;
                c.state = g.type === 'meet' ? 'sniff' : 'look';
                c.stateTimer = 0;
                if (g.type === 'toss' && i === 0) c.facing = -c.dir;
                if (g.type === 'party' && c.faceIn) c.facing = c.faceIn;
              } else {
                allArrived = false;
              }
            }
          }
          if (allArrived) {
            g.phase = 'actA';
            g.timer = 0;
            for (let i = 0; i < st.cast.length; i += 1) {
              const c = st.cast[i];
              c.stateTimer = 0;
              if (g.type === 'meet') c.state = 'sniff';
              else if (g.type === 'toss') c.state = i === 0 ? 'dig' : 'hop';
              else if (g.type === 'party') c.state = 'look';
            }
          }
        } else if (g.phase === 'actA') {
          g.timer += dtSec;
          if (g.type === 'meet' && g.timer >= g.durA) {
            g.phase = 'actB';
            g.timer = 0;
            for (const c of st.cast) { c.state = 'hop'; c.stateTimer = 0; }
          } else if (g.type === 'toss') {
            const beat = Math.floor(g.timer / 0.85) % 2;
            if (st.cast[0]) st.cast[0].state = beat === 0 ? 'dig' : 'hop';
            if (st.cast[1]) st.cast[1].state = beat === 0 ? 'hop' : 'dig';
            if (g.timer >= g.dur) {
              g.phase = 'depart';
              g.timer = 0;
              for (const c of st.cast) {
                c.dir = g.dir;
                c.facing = g.dir;
                c.state = 'chase';
                c.speed = Math.max(c.speed * 1.45, 1.85);
                c.curSpeed = 0.6;
                c.stateTimer = 0;
              }
            }
          } else if (g.type === 'party' && g.timer >= g.durA) {
            g.phase = 'actB';
            g.timer = 0;
            for (let i = 0; i < st.cast.length; i += 1) {
              st.cast[i].state = i === 1 ? 'dig' : 'hop';
              st.cast[i].stateTimer = 0;
            }
          }
        } else if (g.phase === 'actB') {
          g.timer += dtSec;
          if (g.type === 'party') {
            const beat = Math.floor(g.timer / 0.7) % 2;
            if (st.cast[0]) st.cast[0].state = beat === 0 ? 'hop' : 'dig';
            if (st.cast[1]) st.cast[1].state = beat === 0 ? 'dig' : 'hop';
            if (st.cast[2]) {
              st.cast[2].state = 'hop';
              st.cast[2].facing = beat === 0 ? 1 : -1;
            }
          }
          if (g.timer >= g.durB) {
            g.phase = 'depart';
            g.timer = 0;
            const togetherDir = Math.random() < 0.55 ? 1 : -1;
            for (let i = 0; i < st.cast.length; i += 1) {
              const c = st.cast[i];
              if (g.type === 'meet') {
                c.dir = Math.random() < 0.65 ? togetherDir : c.dir;
              } else if (g.type === 'party') {
                c.dir = i === 0 ? -1 : (i === 1 ? 1 : (Math.random() < 0.5 ? 1 : -1));
              }
              c.facing = c.dir;
              c.state = 'chase';
              c.speed = Math.max(c.speed * 1.45, 1.85);
              c.curSpeed = 0.6;
              c.stateTimer = 0;
            }
          }
        }
      } else if (g && g.type === 'chase' && !g.boosted && st.cast.length >= 2) {
        const leader = st.cast[0];
        if ((leader.dir === 1 && leader.x >= g.triggerX) || (leader.dir === -1 && leader.x <= g.triggerX)) {
          g.boosted = true;
          g.timer = 0;
          for (let i = 0; i < st.cast.length; i += 1) {
            const c = st.cast[i];
            c.state = 'chase';
            c.speed = Math.max(c.speed * (i === 0 ? 1.35 : 1.72), i === 0 ? 1.75 : 2.15);
            c.stateTimer = 0;
          }
        }
      } else if (g && g.type === 'chase' && g.boosted) {
        g.timer += dtSec;
      }

      const fadeZone = 28;
      let allDone = true;
      let minFxX = w;
      let maxFxX = 0;
      for (let i = st.cast.length - 1; i >= 0; i -= 1) {
        const c = st.cast[i];
        if (c.done) continue;
        allDone = false;
        c.stateTimer += dtSec;
        const inGroupHold = Boolean(g && (g.type === 'meet' || g.type === 'toss' || g.type === 'party') && (g.phase === 'actA' || g.phase === 'actB' || (g.phase === 'approach' && c.arrived)));
        const moving = !inGroupHold && (c.state === 'enter' || c.state === 'run' || c.state === 'chase' || c.state === 'exit');
        if (moving) {
          // 丝滑加减速：起步渐快，接近单只停步点时缓刹
          let targetSp = c.speed;
          if (!c.didPause && c.pauseX > 0) {
            const distP = Math.abs(c.pauseX - c.x);
            if (distP < 38) targetSp = Math.max(0.32, c.speed * (distP / 38));
          }
          c.curSpeed += (targetSp - (c.curSpeed || 0)) * Math.min(1, 0.14 * spd);
          c.x += c.dir * c.curSpeed * spd;
          // 步频与真实移动速度强绑定，杜绝滑步感
          c.phase += (0.045 + c.curSpeed * 0.115) * spd;

          if (c.state === 'enter' && ((c.dir === 1 && c.x > 16) || (c.dir === -1 && c.x < w - 16))) {
            c.state = (st.cast.length > 1 && i > 0) || c.paceName === 'dash' ? 'chase' : 'run';
            c.stateTimer = 0;
          }
          // 单只途中偶发突然加速冲刺
          if (!c.didBurst && c.burstX > 0 && ((c.dir === 1 && c.x >= c.burstX) || (c.dir === -1 && c.x <= c.burstX))) {
            c.didBurst = true;
            c.speed = Math.max(c.speed * 1.75, 2.05);
            c.state = 'chase';
            c.didPause = true; // 冲刺起来就不停步了，直接嗖地跑过去
            c.stateTimer = 0;
          }
          if (c.wantShake && c.x > w * 0.14 && c.x < w * 0.86) {
            c.wantShake = false;
            c.curSpeed = 0;
            c.state = 'shake';
            c.pauseDur = 1.18;
            c.stateTimer = 0;
          } else if (!c.didPause && c.pauseX > 0 && ((c.dir === 1 && c.x >= c.pauseX) || (c.dir === -1 && c.x <= c.pauseX))) {
            c.didPause = true;
            c.curSpeed = 0;
            c.state = c.pauseAction;
            c.stateTimer = 0;
          }
          if ((c.dir === 1 && c.x > w + 34) || (c.dir === -1 && c.x < -34)) {
            c.done = true;
            continue;
          }
          if ((!g || g.phase === 'depart' || g.type === 'chase') && ((c.dir === 1 && c.x > w - 24) || (c.dir === -1 && c.x < 24))) {
            c.state = 'exit';
          }
        } else {
          c.curSpeed = 0;
          c.phase += (c.state === 'shake' ? 0.22 : (c.state === 'dig' || c.state === 'hop' ? 0.13 : 0.085)) * spd;
          if (!inGroupHold && c.stateTimer >= c.pauseDur) {
            // 停步结束后有 40% 概率欢快加速跑走，60% 正常小跑离开
            if (Math.random() < 0.40) {
              c.speed = Math.max(c.speed * 1.55, 1.78);
              c.state = 'chase';
            } else {
              c.state = 'run';
            }
            c.curSpeed = 0.45;
            c.stateTimer = 0;
          }
        }

        if (c.x < -34 || c.x > w + 34) continue;
        if (c.x < minFxX) minFxX = c.x;
        if (c.x > maxFxX) maxFxX = c.x;
        let edgeAlpha = 1;
        if (c.x < fadeZone) edgeAlpha = smoothstep((c.x + 16) / (fadeZone + 16));
        else if (c.x > w - fadeZone) edgeAlpha = smoothstep((w + 16 - c.x) / (fadeZone + 16));
        const finalA = edgeAlpha * entry.alpha;
        if (finalA <= 0.015) continue;

        const actor = c.actor;
        const bounceAmp = moving ? (actor.bounce != null ? actor.bounce : 1.2) : (c.state === 'hop' ? 5.6 : 0);
        const hopSin = Math.abs(Math.sin(c.phase * (c.state === 'hop' ? 1.35 : 1)));
        const hopY = actor.float ? (-5 - Math.sin(c.phase) * bounceAmp) : (-hopSin * bounceAmp);
        const drawX = c.x;
        const drawY = GROUND_Y + hopY + (c.sinkY || 0);
        const faceDir = c.facing || c.dir;

        ctx.save();
        ctx.globalAlpha = finalA;
        ctx.translate(drawX, drawY);
        if (faceDir < 0 && actor.autoFlip !== false) ctx.scale(-1, 1);
        if (moving && actor.tilt) ctx.rotate(Math.sin(c.phase) * actor.tilt);
        if (typeof actor.drawAction === 'function') {
          actor.drawAction(ctx, c.state, c.phase, cachedDark, faceDir, rrect, c.stateTimer, c.curSpeed, c);
        } else if (typeof actor.draw === 'function') {
          actor.draw(ctx, c.phase, cachedDark, rrect);
        }
        ctx.restore();
        entry.dirtyBoxes.push(Math.floor(drawX) - SPR_OX - 18, Math.floor(drawY) - SPR_OY - 18, SPR_W + 36, SPR_H + 28);
      }

      if (g && typeof spec.sceneDirector.drawGroupFx === 'function' && entry.alpha > 0.02) {
        ctx.save();
        ctx.globalAlpha = entry.alpha;
        spec.sceneDirector.drawGroupFx(ctx, st.cast, g, GROUND_Y, cachedDark, rrect);
        ctx.restore();
        if (maxFxX >= minFxX) {
          entry.dirtyBoxes.push(Math.round(minFxX) - 48, 0, Math.round(maxFxX - minFxX) + 96, EQ_H);
        }
      }
      if (typeof spec.sceneDirector.drawStageFg === 'function' && entry.alpha > 0.02) {
        ctx.save();
        ctx.globalAlpha = entry.alpha;
        spec.sceneDirector.drawStageFg(ctx, w, EQ_H, GROUND_Y, stageDtSec, cachedDark, st.cast, st);
        ctx.restore();
      }

      ctx.globalAlpha = 1;
      if (allDone) {
        st.cast = [];
        st.group = null;
        const gapMin = Number(spec.sceneDirector.cooldownMin) || 0.4;
        const gapMax = Number(spec.sceneDirector.cooldownMax) || 1.2;
        st.cooldown = gapMin + Math.random() * Math.max(0, gapMax - gapMin);
      }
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
      const hasActiveDock = eqPool.size > 0;
      // 原生匹配显示器刷新率（60Hz / 120Hz / 144Hz / 240Hz 零人为跳帧），仅低配模式降频至 30fps
      const minFrameMs = cachedLowSpec ? 31 : (hasActiveDock ? 0 : (!windowFocused ? 31 : 0));
      if (minFrameMs > 0 && lastTs && ts - lastTs < minFrameMs) {
        rafId = requestAnimationFrame(frame);
        return;
      }
      const rawGap = lastTs ? (ts - lastTs) : 16.67;
      const dt = lastTs ? Math.min(2.0, Math.max(0.06, rawGap / 16.67)) : 1;
      lastTs = ts;
      const spd = cachedSpeed * dt;
      tick += 0.02 * spd;

      try {
      // 1. 氛围飘落层缓进缓出（CSS 合成器模式下零 JS 逐帧开销）
      const targetAmb = (!isCssAmbientMode && cachedWantAmbient && wsVisible) ? 1 : 0;
      const stepAmb = dt * (targetAmb > ambientAlpha ? 0.045 : 0.055);
      if (ambientAlpha < targetAmb) ambientAlpha = Math.min(1, ambientAlpha + stepAmb);
      else if (ambientAlpha > targetAmb) ambientAlpha = Math.max(0, ambientAlpha - stepAmb);

      if (ambientAlpha > 0.008 && ambientCtx && ambientCanvas && wsVisible) {
        const w = wsW;
        const h = wsH;
        const invW = w > 0 ? (1 / w) : 0;
        const opacityScale = 0.20 + cachedOpacity * 0.80;
        const baseMul = ambientAlpha * opacityScale * (cachedDark ? 0.94 : 0.88) * (cachedHolidayYield ? 0.55 : 1);
        const hasStep = typeof spec.stepAmbient === 'function';
        const sc = lastAmbScale;
        ambientCtx.setTransform(sc, 0, 0, sc, 0, 0);
        if (ambNeedFullClear || particles.length > 56 || cachedScale > 2.0) {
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
            spec.stepAmbient(p, dSpd, tick, w, h);
          } else {
            p.x += (p.vx + Math.sin(tick + p.phase) * 0.28) * dSpd;
            p.y += p.vy * dSpd;
            p.rot += (p.vrot || 0) * dSpd;
          }
          const boundPad = Math.max(72, Math.ceil(32 * cachedScale));
          if (p.y > h + boundPad || p.x < -boundPad || p.x > w + boundPad) {
            spec.resetAmbient(p, w, h, false);
          }
          // 全屏飘落柔和系数 + 中央正文阅读区自动淡化 + 景深矩阵缩放（零 save/restore）
          const nx = invW > 0 ? Math.abs(p.x * invW - 0.5) * 2 : 1;
          const edgeT = nx > 0.52 ? Math.min(1, (nx - 0.52) * 2.0833) : 0;
          const readZoneMul = 0.62 + 0.38 * edgeT * edgeT;
          const pAlpha = Math.min(1, (p.alpha || 0.36) * baseMul * readZoneMul * p._depthAlpha);
          if (pAlpha <= 0.015) { p._pr = 0; continue; }
          ambientCtx.globalAlpha = pAlpha;
          const dsc = sc * p._depth * cachedScale;
          if (p.rot) {
            const c = Math.cos(p.rot) * dsc;
            const s = Math.sin(p.rot) * dsc;
            ambientCtx.setTransform(c, s, -s, c, p.x * sc, p.y * sc);
          } else {
            ambientCtx.setTransform(dsc, 0, 0, dsc, p.x * sc, p.y * sc);
          }
          spec.drawAmbient(ambientCtx, p, cachedDark, rrect, dsc);
          p._px = Math.floor(p.x);
          p._py = Math.floor(p.y);
          p._pr = Math.ceil(((p.size > 4 ? p.size * 2.2 : (p.size || 1) * 32) * p._depth * cachedScale) + 10);
        }
        ambientCtx.setTransform(sc, 0, 0, sc, 0, 0);
        ambientCtx.globalAlpha = 1;
      } else if (!cachedWantAmbient && ambientAlpha <= 0.008 && ambientCanvas) {
        destroyAmbientCanvas();
      } else if (ambientAlpha <= 0.008 && !ambNeedFullClear && ambientCtx && ambientCanvas) {
        ambientCtx.setTransform(lastAmbScale, 0, 0, lastAmbScale, 0, 0);
        ambientCtx.clearRect(0, 0, wsW, wsH);
        ambNeedFullClear = true;
      }

      // 2. 多锚点顶边巡游 / 跃出层（以最宽可见锚点为主舞台，避免窄子面板抢占主舞台坐标系）
      let primaryDockEntry = null;
      let primaryDockW = -1;
      for (const [pAnchor, pEntry] of eqPool.entries()) {
        if (!pAnchor.isConnected || !pEntry.ctx || pEntry.canvas.style.display === 'none') continue;
        const pWant = cachedEqOn && (pEntry.active || now < pEntry.graceUntil);
        if (!pWant && pEntry.alpha <= 0.008) continue;
        const pw = pEntry.geomW || 0;
        if (pw > primaryDockW) {
          primaryDockW = pw;
          primaryDockEntry = pEntry;
        }
      }
      for (const [anchor, entry] of eqPool.entries()) {
        if (!anchor.isConnected) {
          restoreTopArtFade(entry);
          entry.canvas.width = 0;
          entry.canvas.height = 0;
          entry.canvas.remove();
          eqPool.delete(anchor);
          if (eqPool.size === 0 && !cachedEqOn && !cachedWantAmbient) syncPollTimer();
          continue;
        }
        const wantThis = cachedEqOn && (entry.active || now < entry.graceUntil);
        const targetA = wantThis ? 1 : 0;
        const stepA = dt * (targetA > entry.alpha ? 0.065 : 0.045);
        if (entry.alpha < targetA) entry.alpha = Math.min(1, entry.alpha + stepA);
        else if (entry.alpha > targetA) entry.alpha = Math.max(0, entry.alpha - stepA);

        if (entry.alpha <= 0.008 && !wantThis) {
          restoreTopArtFade(entry);
          entry.canvas.width = 0;
          entry.canvas.height = 0;
          entry.canvas.remove();
          eqPool.delete(anchor);
          if (eqPool.size === 0 && !cachedEqOn && !cachedWantAmbient) syncPollTimer();
          continue;
        }
        syncTopArtFade(anchor, entry);
        entry._actorsOn = cachedActorsOn;
        entry._weatherOn = cachedWeatherOn;
        if (entry.ctx && entry.canvas.style.display !== 'none' && entry.alpha > 0.008) {
          const w = entry.geomW;
          const isPrimaryDock = primaryDockEntry ? (entry === primaryDockEntry) : true;
          if (isDirectorMode || isParadeMode) {
            if (entry.needFullClear) {
              entry.ctx.clearRect(0, 0, w, EQ_H);
              entry.needFullClear = false;
            } else if (entry.dirtyBoxes && entry.dirtyBoxes.length > 0) {
              const db = entry.dirtyBoxes;
              for (let bi = 0; bi < db.length; bi += 4) {
                const rx = Math.max(0, db[bi]);
                const ry = Math.max(0, db[bi + 1]);
                const rw = Math.min(w, db[bi] + db[bi + 2]) - rx;
                const rh = Math.min(EQ_H, db[bi + 1] + db[bi + 3]) - ry;
                if (rw > 0 && rh > 0) entry.ctx.clearRect(rx, ry, rw, rh);
              }
            }
            entry.dirtyBoxes.length = 0;
            if (isDirectorMode) drawDirectorScene(entry.ctx, entry, w, dt, isPrimaryDock);
            else drawParadeSquad(entry.ctx, entry, w, dt);
          } else if (typeof spec.drawCustomDock === 'function') {
            entry.ctx.clearRect(0, 0, w, EQ_H);
            spec.drawCustomDock(entry.ctx, entry, w, EQ_H, isPrimaryDock ? dt : 0, cachedDark);
          }
        }
      }
      consecutiveErrors = 0;
      } catch {
        consecutiveErrors += 1;
        if (consecutiveErrors >= 5) { rafId = 0; return; }
      }

      const keepRunning = (!isCssAmbientMode && ((cachedWantAmbient && wsVisible) || ambientAlpha > 0.01)) || eqPool.size > 0;
      if (keepRunning) {
        rafId = requestAnimationFrame(frame);
      } else {
        rafId = 0;
      }
    };

    const sync = () => {
      if (disposed || document.hidden) return;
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
      cachedWantAmbient = ambientCapable && api.getSetting('ambientFx') && !reduced && !pluginOpen && !hole;
      cachedEqOn = dockCapable && api.getSetting('eqDock') && !reduced && !pluginOpen && !hole;
      cachedActorsOn = api.getSetting('stageActors') !== false;
      cachedWeatherOn = api.getSetting('stageWeather') !== false;
      cachedDensity = typeof api.getAmbientDensity === 'function' ? api.getAmbientDensity() : 2.5;
      const nextScale = typeof api.getAmbientScale === 'function' ? api.getAmbientScale() : 2.5;
      if (Math.abs(nextScale - cachedScale) > 0.01) ambNeedFullClear = true;
      cachedScale = nextScale;
      cachedSpeed = typeof api.getAmbientSpeed === 'function' ? api.getAmbientSpeed() : 1.0;
      cachedOpacity = typeof api.getAmbientOpacity === 'function' ? api.getAmbientOpacity() : 0.6;
      const _atkModeAttr = document.documentElement?.getAttribute('data-atk-mode');
      cachedDark = _atkModeAttr ? (_atkModeAttr === 'dark') : (typeof api.getMode === 'function' ? api.getMode() === 'dark' : false);

      if (cachedWantAmbient) {
        ensureAmbientCanvas();
      } else if (ambientCanvas || cssAmbientLayer) {
        destroyAmbientCanvas();
      }

      cachedWatchStream = cachedEqOn || Boolean(api.getSetting('completionSound')) || (Boolean(api.getSetting('playStopBtn')) && Boolean(api.getSetting('playBtnPulse')) && !cachedLowSpec);
      const workingList = cachedWatchStream ? findWorkingComposers() : [];
      const workingSet = new Set(cachedEqOn ? workingList : []);
      if (cachedEqOn) {
        for (const anchor of workingList) {
          ensureEqEntry(anchor, now);
        }
      }
      for (const [anchor, entry] of eqPool.entries()) {
        if (!workingSet.has(anchor)) {
          entry.active = false;
          if (!anchor.isConnected || hole) {
            restoreTopArtFade(entry);
            entry.canvas.width = 0;
            entry.canvas.height = 0;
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
        if (wasStreaming) {
          if (api.getSetting('completionSound') && (now - streamingStartedAt) >= 2000) {
            playCompletionChime();
          }
          if (api.getSetting('playStopBtn') && api.getSetting('playBtnPulse') && !cachedLowSpec) {
            try {
              const sendBtns = document.querySelectorAll('button[data-testid="send-button"], .agy-send-button, .surface-composer button[data-testid*="send" i]:not([data-atk-owned="1"]):not([aria-haspopup]):not([aria-expanded])');
              for (let bi = 0; bi < sendBtns.length; bi += 1) {
                const sb = sendBtns[bi];
                if (!sb || sb.tagName !== 'BUTTON') continue;
                const prev = pulseMeta.get(sb);
                const gen = (prev ? prev.gen : 0) + 1;
                if (prev) {
                  if (prev.timer) clearTimeout(prev.timer);
                  if (prev.onAnimEnd) sb.removeEventListener('animationend', prev.onAnimEnd);
                }
                sb.classList.remove('atk-settle-pulse');
                void sb.offsetWidth;
                sb.classList.add('atk-settle-pulse');
                const cleanupPulse = () => {
                  const cur = pulseMeta.get(sb);
                  if (!cur || cur.gen !== gen) return;
                  sb.classList.remove('atk-settle-pulse');
                  if (cur.timer) { clearTimeout(cur.timer); cur.timer = 0; }
                  if (cur.onAnimEnd) sb.removeEventListener('animationend', cur.onAnimEnd);
                  activePulseBtns.delete(sb);
                };
                const onAnimEnd = (ev) => {
                  if (ev && ev.animationName && ev.animationName !== 'atk-settle-ring') return;
                  cleanupPulse();
                };
                sb.addEventListener('animationend', onAnimEnd);
                const timer = setTimeout(cleanupPulse, 420);
                pulseMeta.set(sb, { gen, timer, onAnimEnd });
                activePulseBtns.add(sb);
              }
            } catch {}
          }
        }
        wasStreaming = false;
        if (document.documentElement) document.documentElement.removeAttribute('data-atk-streaming');
      }

      if (typeof spec.onSyncExtra === 'function') {
        try { spec.onSyncExtra(api); } catch {}
      }

      if ((isCssAmbientMode || (!(cachedWantAmbient && wsVisible) && ambientAlpha <= 0.01)) && eqPool.size === 0 && rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      ensureLoopRunning();
      syncPollTimer();
    };

    const syncPollTimer = () => {
      const needPoll = !disposed && !document.hidden && (((cachedWantAmbient || cachedEqOn || cachedWatchStream) && wsVisible) || eqPool.size > 0 || ambientAlpha > 0.01);
      if (needPoll && !pollTimer) {
        pollTimer = setInterval(sync, 2500);
      } else if (!needPoll && pollTimer) {
        clearInterval(pollTimer);
        pollTimer = 0;
      }
    };

    const onVisibility = () => {
      if (disposed) return;
      lastTs = 0;
      windowFocused = !document.hidden && (typeof document.hasFocus === 'function' ? document.hasFocus() : true);
      if (document.hidden) {
        if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
        syncPollTimer();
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
        if (!wsVisible && (cachedWantAmbient || cachedEqOn || cachedWatchStream)) sync();
      }, 120);
    };
    window.addEventListener('resize', onResize, { passive: true });
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', onFocus);
    window.addEventListener('blur', onBlur);

    const refreshFn = (opts) => {
      if (disposed) return;
      if (opts && opts.forceScene) { pendingForceScene = opts.forceScene; }
      if (opts && opts.workspaceVisibleChanged) {
        if (ambientCanvas) syncAmbientRect();
        else if (isCssAmbientMode) ensureCssAmbientLayer();
        else wsVisible = Boolean(getMainWorkspaceRect());
      }
      if (opts && typeof spec.onRefreshOpts === 'function') { try { spec.onRefreshOpts(opts); } catch {} }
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
              if (wsW > 0 && wsH > 0) {
                particles = particles.map(() => spec.resetAmbient({}, wsW, wsH, true));
              }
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
    window.__ATK_EXTRAS_REFRESH__ = refreshFn;

    sync();

    const disposeFn = () => {
      if (disposed) return;
      disposed = true;
      if (activeMountDispose === disposeFn) activeMountDispose = null;
      if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
      if (pollTimer) { clearInterval(pollTimer); pollTimer = 0; }
      if (switchResumeTimer) { clearTimeout(switchResumeTimer); switchResumeTimer = 0; }
      if (resizeTimer) { clearTimeout(resizeTimer); resizeTimer = 0; }
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('blur', onBlur);
      for (const sb of activePulseBtns) {
        const cur = pulseMeta.get(sb);
        if (cur) {
          if (cur.timer) clearTimeout(cur.timer);
          if (cur.onAnimEnd) sb.removeEventListener('animationend', cur.onAnimEnd);
          pulseMeta.delete(sb);
        }
        try { sb.classList.remove('atk-settle-pulse'); } catch {}
      }
      activePulseBtns.clear();
      destroyAmbientCanvas();
      clearEqPool();
      for (const oldCv of paradeSpriteCache.values()) { oldCv.width = 0; oldCv.height = 0; }
      paradeSpriteCache.clear();
      if (typeof spec.onDisposeExtra === 'function') {
        try { spec.onDisposeExtra(); } catch {}
      }
      if (window.__ATK_EXTRAS_REFRESH__ === refreshFn) delete window.__ATK_EXTRAS_REFRESH__;
    };
    activeMountDispose = disposeFn;
    return disposeFn;
  };

  const mountPair = (api, ambientFactory, stageFactory) => {
    if (!api || !api.IS_TOP_WINDOW || !document.body) return null;
    if (!ambientFactory && !stageFactory) {
      if (typeof activeMountDispose === 'function') {
        try { activeMountDispose(); } catch {}
        activeMountDispose = null;
      }
      return null;
    }
    if (ambientFactory && ambientFactory === stageFactory) {
      return ambientFactory(api);
    }
    const captureOne = (factory) => {
      if (typeof factory !== 'function') return null;
      const box = { spec: null };
      const prev = captureSpecTarget;
      captureSpecTarget = box;
      try {
        factory(api);
      } catch {
      } finally {
        captureSpecTarget = prev;
      }
      return box.spec;
    };
    const ambSpec = captureOne(ambientFactory);
    const stgSpec = captureOne(stageFactory);
    if (!ambSpec && !stgSpec) {
      if (typeof activeMountDispose === 'function') {
        try { activeMountDispose(); } catch {}
        activeMountDispose = null;
      }
      return null;
    }
    const combined = {};
    if (ambSpec) {
      combined.kind = ambSpec.kind || 'mixed';
      if (ambSpec.baseAmbientCount !== undefined) combined.baseAmbientCount = ambSpec.baseAmbientCount;
      if (typeof ambSpec.resetAmbient === 'function') combined.resetAmbient = ambSpec.resetAmbient;
      if (typeof ambSpec.stepAmbient === 'function') combined.stepAmbient = ambSpec.stepAmbient;
      if (typeof ambSpec.drawAmbient === 'function') combined.drawAmbient = ambSpec.drawAmbient;
      if (ambSpec.cssAmbient) combined.cssAmbient = ambSpec.cssAmbient;
    }
    if (stgSpec) {
      if (!combined.kind) combined.kind = stgSpec.kind || 'mixed';
      const stageKeys = [
        'sceneDirector', 'parade', 'paradeHeight', 'paradeSlots', 'paradePeriod',
        'paradeSpacing', 'paradeSpeed', 'drawFootprint', 'footprintGap',
        'eqHeight', 'baseEqCount', 'resetEq', 'drawEq', 'drawCustomDock'
      ];
      for (let i = 0; i < stageKeys.length; i += 1) {
        const k = stageKeys[i];
        if (stgSpec[k] !== undefined) combined[k] = stgSpec[k];
      }
    }
    const hookSpecs = [];
    if (ambSpec) hookSpecs.push(ambSpec);
    if (stgSpec && stgSpec !== ambSpec) hookSpecs.push(stgSpec);
    combined.onSyncExtra = (a) => {
      for (let i = 0; i < hookSpecs.length; i += 1) {
        if (typeof hookSpecs[i].onSyncExtra === 'function') { try { hookSpecs[i].onSyncExtra(a); } catch {} }
      }
    };
    combined.onRefreshOpts = (o) => {
      for (let i = 0; i < hookSpecs.length; i += 1) {
        if (typeof hookSpecs[i].onRefreshOpts === 'function') { try { hookSpecs[i].onRefreshOpts(o); } catch {} }
      }
    };
    combined.onDisposeExtra = () => {
      for (let i = 0; i < hookSpecs.length; i += 1) {
        if (typeof hookSpecs[i].onDisposeExtra === 'function') { try { hookSpecs[i].onDisposeExtra(); } catch {} }
      }
    };
    return mount(api, combined);
  };

  /**
   * 原生反重力主题专属动效：
   * 三层景深失重反重力粒子（远景失重引力微光 + 中景四芒星辉 + 近景微型反重力星环体）逆重力缓缓浮升，
   * 全部预渲染至离屏 Sprite 缓存，零逐帧渐变分配，不创建顶边舞台角色与空 EQ canvas。
   */
  const createNativeAntigravityExtras = (api) => {
    return mount(api, {
      kind: 'native',
      baseAmbientCount: 28,
      resetAmbient: (n, w, h, randomY) => {
        const safeW = (w && w > 0) ? w : 1200;
        const safeH = (h && h > 0) ? h : 900;
        const rnd = Math.random();
        const layer = rnd < 0.42 ? 0 : (rnd < 0.78 ? 1 : 2);
        n._w = safeW;
        n._h = safeH;
        n.layer = layer;
        n.x = 18 + Math.random() * Math.max(60, safeW - 36);
        n.y = randomY ? Math.random() * safeH : (safeH + 18 + Math.random() * 52);
        n.vx = (Math.random() - 0.5) * 0.16;
        n.vy = -(0.32 + layer * 0.22 + Math.random() * 0.20);
        n.phase = Math.random() * Math.PI * 2;
        n.swayFreq = 0.55 + Math.random() * 0.55;
        n.rot = layer === 2 ? ((Math.random() - 0.5) * 0.45) : (layer === 1 ? Math.random() * Math.PI : 0);
        n.vrot = layer === 1 ? ((Math.random() < 0.5 ? -1 : 1) * (0.008 + Math.random() * 0.010)) : (layer === 2 ? ((Math.random() - 0.5) * 0.004) : 0);
        n.r = layer === 0 ? (2.6 + Math.random() * 1.4) : layer === 1 ? (5.2 + Math.random() * 2.6) : (8.5 + Math.random() * 3.2);
        n.size = n.r / 8;
        n.alpha = layer === 0 ? 0.40 : layer === 1 ? 0.58 : 0.72;
        return n;
      },
      stepAmbient: (p, dSpd, tick, w, h) => {
        const curW = (w && w > 0) ? w : (p._w || 1200);
        const curH = (h && h > 0) ? h : (p._h || 900);
        if (p._h && p._h > 0 && Math.abs(curH - p._h) > 2) {
          p.y = Math.max(-32, Math.min(curH + 44, (p.y / p._h) * curH));
          p._h = curH;
        } else if (!p._h) {
          p._h = curH;
        }
        if (p._w && p._w > 0 && Math.abs(curW - p._w) > 2) {
          p.x = Math.max(12, Math.min(curW - 12, (p.x / p._w) * curW));
          p._w = curW;
        } else if (!p._w) {
          p._w = curW;
        }
        p.x += (p.vx + Math.sin(tick * (p.swayFreq || 0.8) + p.phase) * 0.28) * dSpd;
        p.y += p.vy * dSpd;
        if (p.vrot) p.rot = (p.rot || 0) + p.vrot * dSpd;
        if (p.y < -36) {
          p.y = curH + 18 + Math.random() * 52;
          p.x = 18 + Math.random() * Math.max(60, curW - 36);
        }
      },
      drawAmbient: (() => {
        const spriteCache = new Map();
        const getZeroGSprite = (dark, layer) => {
          const kind = layer === 2 ? 2 : (layer === 1 ? 1 : 0);
          const key = (dark ? 'd' : 'l') + '_' + kind;
          const hit = spriteCache.get(key);
          if (hit) return hit;
          const size = kind === 2 ? 64 : (kind === 1 ? 48 : 36);
          const off = document.createElement('canvas');
          off.width = size;
          off.height = size;
          const octx = off.getContext('2d');
          if (!octx) return null;
          const cx = size / 2;
          const cy = size / 2;

          if (kind === 0) {
            // 远景：失重引力子微光点 + 极轻逆重力上升尾迹
            const tail = octx.createLinearGradient(cx, cy - 2, cx, cy + 13);
            tail.addColorStop(0, dark ? 'rgba(147, 197, 253, 0.55)' : 'rgba(59, 130, 246, 0.42)');
            tail.addColorStop(1, 'rgba(59, 130, 246, 0)');
            octx.strokeStyle = tail;
            octx.lineWidth = 2.0;
            octx.lineCap = 'round';
            octx.beginPath();
            octx.moveTo(cx, cy);
            octx.lineTo(cx, cy + 12);
            octx.stroke();

            const halo = octx.createRadialGradient(cx, cy, 0.5, cx, cy, 8);
            if (dark) {
              halo.addColorStop(0, 'rgba(224, 242, 254, 0.95)');
              halo.addColorStop(0.45, 'rgba(96, 165, 250, 0.48)');
              halo.addColorStop(1, 'rgba(59, 130, 246, 0)');
            } else {
              halo.addColorStop(0, 'rgba(37, 99, 235, 0.85)');
              halo.addColorStop(0.45, 'rgba(56, 189, 248, 0.36)');
              halo.addColorStop(1, 'rgba(56, 189, 248, 0)');
            }
            octx.fillStyle = halo;
            octx.beginPath();
            octx.arc(cx, cy, 8, 0, Math.PI * 2);
            octx.fill();
          } else if (kind === 1) {
            // 中景：失重四芒星辉（Antigravity 4-Point Starlight Spark）
            const halo = octx.createRadialGradient(cx, cy, 1, cx, cy, 18);
            halo.addColorStop(0, dark ? 'rgba(125, 211, 252, 0.42)' : 'rgba(59, 130, 246, 0.24)');
            halo.addColorStop(1, 'rgba(59, 130, 246, 0)');
            octx.fillStyle = halo;
            octx.beginPath();
            octx.arc(cx, cy, 18, 0, Math.PI * 2);
            octx.fill();

            const R = 15;
            const inner = 3.2;
            octx.beginPath();
            octx.moveTo(cx, cy - R);
            octx.quadraticCurveTo(cx + inner * 0.7, cy - inner * 0.7, cx + R, cy);
            octx.quadraticCurveTo(cx + inner * 0.7, cy + inner * 0.7, cx, cy + R);
            octx.quadraticCurveTo(cx - inner * 0.7, cy + inner * 0.7, cx - R, cy);
            octx.quadraticCurveTo(cx - inner * 0.7, cy - inner * 0.7, cx, cy - R);
            octx.closePath();
            const sg = octx.createLinearGradient(cx - R, cy - R, cx + R, cy + R);
            if (dark) {
              sg.addColorStop(0, '#E0F2FE');
              sg.addColorStop(0.5, '#7DD3FC');
              sg.addColorStop(1, '#818CF8');
            } else {
              sg.addColorStop(0, '#38BDF8');
              sg.addColorStop(0.5, '#2563EB');
              sg.addColorStop(1, '#6366F1');
            }
            octx.fillStyle = sg;
            octx.fill();
            octx.beginPath();
            octx.arc(cx, cy, 2.2, 0, Math.PI * 2);
            octx.fillStyle = dark ? '#FFFFFF' : 'rgba(255, 255, 255, 0.92)';
            octx.fill();
          } else {
            // 近景：微型反重力星环体（呼应原生反重力星环徽标）
            const coreR = 9.5;
            const ringRx = 23;
            const ringRy = 8.2;
            const tilt = -0.38;

            // 1) 后半段星环轨道
            octx.save();
            octx.translate(cx, cy);
            octx.rotate(tilt);
            const ringGrad = octx.createLinearGradient(-ringRx, 0, ringRx, 0);
            if (dark) {
              ringGrad.addColorStop(0, '#38BDF8');
              ringGrad.addColorStop(0.5, '#A5B4FC');
              ringGrad.addColorStop(1, '#60A5FA');
            } else {
              ringGrad.addColorStop(0, '#0284C7');
              ringGrad.addColorStop(0.5, '#6366F1');
              ringGrad.addColorStop(1, '#2563EB');
            }
            octx.strokeStyle = ringGrad;
            octx.lineWidth = 2.6;
            octx.beginPath();
            octx.ellipse(0, 0, ringRx, ringRy, 0, Math.PI, Math.PI * 2);
            octx.stroke();
            octx.restore();

            // 2) 星核微光球
            const cg = octx.createRadialGradient(cx - 3, cy - 3, 1.2, cx, cy, coreR);
            if (dark) {
              cg.addColorStop(0, '#BAE6FD');
              cg.addColorStop(0.55, '#3B82F6');
              cg.addColorStop(1, '#1E3A8A');
            } else {
              cg.addColorStop(0, '#93C5FD');
              cg.addColorStop(0.55, '#2563EB');
              cg.addColorStop(1, '#1D4ED8');
            }
            octx.fillStyle = cg;
            octx.beginPath();
            octx.arc(cx, cy, coreR, 0, Math.PI * 2);
            octx.fill();

            // 3) 前半段高亮星环 + 微型伴星点
            octx.save();
            octx.translate(cx, cy);
            octx.rotate(tilt);
            octx.strokeStyle = ringGrad;
            octx.lineWidth = 2.8;
            octx.lineCap = 'round';
            octx.beginPath();
            octx.ellipse(0, 0, ringRx, ringRy, 0, 0, Math.PI);
            octx.stroke();
            octx.fillStyle = dark ? '#7DD3FC' : '#0EA5E9';
            octx.beginPath();
            octx.arc(ringRx * 0.82, -ringRy * 0.56, 2.5, 0, Math.PI * 2);
            octx.fill();
            octx.restore();
          }

          const entry = { canvas: off, scale: kind === 2 ? 2.6 : (kind === 1 ? 2.4 : 2.8) };
          spriteCache.set(key, entry);
          return entry;
        };
        return (ctx, p, dark) => {
          const r = p.r || 4;
          const spr = getZeroGSprite(dark, p.layer);
          if (spr && spr.canvas) {
            const drawSize = r * spr.scale;
            ctx.drawImage(spr.canvas, -drawSize / 2, -drawSize / 2, drawSize, drawSize);
          }
        };
      })(),
      stage: null
    });
  };

  window.__ATK_AMBIENT_ENGINE__ = { mount, mountPair, createNativeAntigravityExtras, rrect, createAtlas };
})();
