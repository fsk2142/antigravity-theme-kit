/**
 * summer-rain (夏日听雨) 主题动效渲染器 · 基于 core/ambient.js v3.0.0
 *   - 氛围飘落：粗圆线条卡通风萌闪电 + 斜雨丝（半透填充不遮文字）
 *   - 输入框顶边巡游：完整全身侧面起跳小青蛙 + 3 只摆尾小蝌蚪 + 队尾迷你蛙蹼印
 */
;(() => {
  const reg = window.__ATK_EXTRAS_REGISTRY__ || (window.__ATK_EXTRAS_REGISTRY__ = {});
  reg['summer-rain'] = (api) => {
    const engine = window.__ATK_AMBIENT_ENGINE__;
    if (!engine || typeof engine.mount !== 'function') return () => {};

    const shadow = (ctx, rx, d, alpha = 0.14) => {
      ctx.save();
      ctx.fillStyle = d ? `rgba(0,0,0,${(alpha * 2.2).toFixed(2)})` : `rgba(15,23,42,${alpha.toFixed(2)})`;
      ctx.beginPath(); ctx.ellipse(0, 1.3, rx, 1.8, 0, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    };
    const sparkleEye = (ctx, x, y, r = 1.35, color = '#1E293B', iris = null) => {
      ctx.fillStyle = color;
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
      if (iris) {
        ctx.fillStyle = iris;
        ctx.beginPath(); ctx.arc(x + r * 0.1, y + r * 0.15, r * 0.56, 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath(); ctx.arc(x - r * 0.34, y - r * 0.36, r * 0.42, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(x + r * 0.34, y + r * 0.32, r * 0.2, 0, Math.PI * 2); ctx.fill();
    };
    const blush = (ctx, x, y, rx = 1.6, ry = 0.9) => {
      const g = ctx.createRadialGradient(x, y, 0.2, x, y, rx);
      g.addColorStop(0, 'rgba(255, 118, 150, 0.62)');
      g.addColorStop(1, 'rgba(255, 118, 150, 0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
    };
    const drawVeilTadpole = (ctx, phase, c1, c2, d, sc) => {
      ctx.save(); ctx.scale(sc, sc);
      shadow(ctx, 5.5, d, 0.08);
      const wag = Math.sin(phase * 1.9) * 3.0;
      const fg = ctx.createLinearGradient(-1, -10, -15, -10);
      fg.addColorStop(0, 'rgba(110,231,183,0.48)'); fg.addColorStop(1, 'rgba(110,231,183,0.04)');
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.moveTo(-1.5, -13.0);
      ctx.quadraticCurveTo(-8.5, -13.8 + wag, -14.8, -10.5 - wag * 0.7);
      ctx.quadraticCurveTo(-8.5, -7.2 + wag, -1.5, -8.0);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = c2; ctx.lineWidth = 1.3; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-1.5, -10.5); ctx.quadraticCurveTo(-8.2, -10.5 + wag, -13.8, -10.5 - wag * 0.7); ctx.stroke();
      const hg = ctx.createRadialGradient(2.2, -12.6, 0.8, 2, -10.5, 5.6);
      hg.addColorStop(0, '#D1FAE5'); hg.addColorStop(0.45, c1); hg.addColorStop(1, c2);
      ctx.fillStyle = hg; ctx.strokeStyle = d ? '#0F3D2B' : '#166534'; ctx.lineWidth = 0.95;
      ctx.beginPath(); ctx.ellipse(2, -10.5, 5.1, 4.0, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.68)';
      ctx.beginPath(); ctx.ellipse(0.4, -12.3, 1.8, 0.85, -0.3, 0, Math.PI * 2); ctx.fill();
      blush(ctx, 3.6, -9.2, 1.1, 0.55);
      sparkleEye(ctx, 4.5, -11.2, 1.1, '#0F291E');
      ctx.restore();
    };

    return engine.mount(api, {
      kind: 'summer',
      baseAmbientCount: 26,
      resetAmbient: (n, w, h, randomY) => {
        const layer = Math.random() < 0.42 ? 0 : (Math.random() < 0.72 ? 1 : 2);
        n.layer = layer;
        n.x = 18 + Math.random() * Math.max(40, w - 36);
        n.y = randomY ? Math.random() * h : -22 - Math.random() * 36;
        n.vy = layer === 0 ? (1.15 + Math.random() * 0.55) : layer === 1 ? (2.0 + Math.random() * 0.85) : (1.35 + Math.random() * 0.55);
        n.vx = layer === 2 ? -0.35 : -0.62;
        n.phase = Math.random() * Math.PI * 2;
        n.rot = 0;
        n.vrot = 0;
        n.size = layer === 0 ? (0.65 + Math.random() * 0.30) : layer === 1 ? (0.78 + Math.random() * 0.28) : (0.78 + Math.random() * 0.25);
        n.alpha = layer === 0 ? (0.30 + Math.random() * 0.20) : layer === 1 ? (0.56 + Math.random() * 0.22) : (0.72 + Math.random() * 0.20);
        return n;
      },
      stepAmbient: (p, spd) => {
        p.x += p.vx * spd;
        p.y += p.vy * spd;
      },
      drawAmbient: (() => {
        const cache = {};
        const mk = (sz, fn) => {
          const cv = document.createElement('canvas'); cv.width = sz; cv.height = sz;
          const c = cv.getContext('2d'); c.translate(sz / 2, sz / 2); fn(c); return cv;
        };
        const get = (dark) => {
          const k = dark ? 'd' : 'l';
          if (cache[k]) return cache[k];
          const far = mk(28, (c) => {
            const g = c.createLinearGradient(5, -12, -5, 12);
            g.addColorStop(0, 'rgba(125,211,252,0)');
            g.addColorStop(1, dark ? 'rgba(94,234,212,0.55)' : 'rgba(56,189,248,0.52)');
            c.strokeStyle = g; c.lineWidth = 1.0; c.lineCap = 'round';
            c.beginPath(); c.moveTo(4, -10); c.lineTo(-4, 10); c.stroke();
          });
          const mid = mk(36, (c) => {
            const g = c.createLinearGradient(6, -15, -6, 15);
            g.addColorStop(0, 'rgba(56,189,248,0)');
            g.addColorStop(0.7, dark ? 'rgba(94,234,212,0.65)' : 'rgba(14,165,233,0.55)');
            g.addColorStop(1, '#FFFFFF');
            c.strokeStyle = g; c.lineWidth = 1.45; c.lineCap = 'round';
            c.beginPath(); c.moveTo(5, -14); c.lineTo(-5, 14); c.stroke();
          });
          const near = mk(28, (c) => {
            const g = c.createRadialGradient(-1.5, 1, 0.6, 0, 2, 7.5);
            g.addColorStop(0, '#FFFFFF');
            g.addColorStop(0.45, dark ? 'rgba(153,246,228,0.75)' : 'rgba(125,211,252,0.78)');
            g.addColorStop(1, dark ? 'rgba(20,184,166,0.45)' : 'rgba(2,132,199,0.55)');
            c.fillStyle = g;
            c.beginPath(); c.moveTo(0, -8.5); c.bezierCurveTo(5, -1, 5.5, 4.5, 0, 7.5); c.bezierCurveTo(-5.5, 4.5, -5, -1, 0, -8.5); c.fill();
            c.fillStyle = '#FFFFFF'; c.beginPath(); c.arc(-1.6, 2.2, 1.3, 0, Math.PI * 2); c.fill();
          });
          return (cache[k] = [far, mid, near]);
        };
        return (ctx, n, isDark) => {
          const sp = get(isDark)[n.layer || 0];
          const dw = sp.width * n.size, dh = sp.height * n.size;
          ctx.drawImage(sp, -dw / 2, -dh / 2, dw, dh);
        };
      })(),
      drawFootprint: (ctx, d) => {
        ctx.strokeStyle = d ? 'rgba(94,234,212,0.72)' : 'rgba(14,165,164,0.68)';
        ctx.lineWidth = 0.85; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.ellipse(0, 0, 3.8, 1.8, 0, 0, Math.PI * 2); ctx.stroke();
        ctx.strokeStyle = d ? 'rgba(94,234,212,0.35)' : 'rgba(14,165,164,0.30)';
        ctx.beginPath(); ctx.ellipse(0, 0, 5.6, 2.5, 0, 0, Math.PI * 2); ctx.stroke();
        ctx.strokeStyle = d ? 'rgba(94,234,212,0.85)' : 'rgba(14,165,164,0.80)';
        ctx.beginPath(); ctx.moveTo(-1.4, 0); ctx.lineTo(1.8, -1.2); ctx.moveTo(-1.4, 0); ctx.lineTo(2.4, 0); ctx.moveTo(-1.4, 0); ctx.lineTo(1.8, 1.2); ctx.stroke();
      },
      parade: [
        {
          offset: 0, bounce: 5.0, tilt: 0.08,
          draw: (ctx, phase, d) => {
            const stretch = Math.abs(Math.sin(phase)) * 2.4;
            const ink = d ? '#0F3D2B' : '#16593F';
            shadow(ctx, 11.5, d, 0.14);
            ctx.strokeStyle = ink; ctx.lineWidth = 1.05; ctx.lineCap = 'round'; ctx.lineJoin = 'round';

            ctx.fillStyle = '#22966A';
            ctx.beginPath(); ctx.moveTo(-11, -6); ctx.bezierCurveTo(-16 - stretch, -2, -14 - stretch, 0, -8, 0); ctx.fill(); ctx.stroke();
            const lg = ctx.createLinearGradient(-13, -11, -4, -4);
            lg.addColorStop(0, '#6EE7B7'); lg.addColorStop(1, '#1E8A60');
            ctx.fillStyle = lg;
            ctx.beginPath(); ctx.ellipse(-8.5, -7.5, 5.6, 4.1, -0.35, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

            const bg = ctx.createRadialGradient(2, -16.5, 2, 0.5, -12.5, 12.2);
            bg.addColorStop(0, '#A7F3D0'); bg.addColorStop(0.5, '#34D399'); bg.addColorStop(1, '#15803D');
            ctx.fillStyle = bg;
            ctx.beginPath(); ctx.ellipse(0.5, -12.5, 11.6, 7.6, -0.2, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
            ctx.fillStyle = 'rgba(255,255,255,0.22)';
            ctx.beginPath(); ctx.ellipse(-2.5, -16.2, 3.2, 1.3, -0.25, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = '#ECFCCB';
            ctx.beginPath(); ctx.ellipse(2.5, -9.5, 7, 3.8, -0.2, 0, Math.PI * 2); ctx.fill();

            ctx.lineWidth = 1.7;
            ctx.beginPath(); ctx.moveTo(8, -8); ctx.lineTo(12, -1); ctx.lineTo(15.2, -1); ctx.stroke();

            ctx.lineWidth = 1.05; ctx.fillStyle = '#FFFFFF';
            ctx.beginPath(); ctx.arc(9, -19.5, 3.7, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
            sparkleEye(ctx, 10.1, -19.5, 1.6, '#132A1F');
            blush(ctx, 7.6, -14.2, 1.7, 0.9);
            ctx.strokeStyle = ink; ctx.lineWidth = 1.0;
            ctx.beginPath(); ctx.moveTo(7.5, -12.5); ctx.quadraticCurveTo(11, -11.0, 13.2, -13.0); ctx.stroke();

            ctx.strokeStyle = '#15803D'; ctx.lineWidth = 1.25;
            ctx.beginPath(); ctx.moveTo(-2.5, -18.5); ctx.quadraticCurveTo(-4.0, -24.5, -2.0, -28.0); ctx.stroke();
            const ug = ctx.createLinearGradient(-13, -31, 9, -25);
            ug.addColorStop(0, '#86EFAC'); ug.addColorStop(0.5, '#22C55E'); ug.addColorStop(1, '#15803D');
            ctx.fillStyle = ug; ctx.strokeStyle = '#14532D'; ctx.lineWidth = 0.85;
            ctx.beginPath(); ctx.ellipse(-1.5, -27.8, 10.5, 3.2, -0.08, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
            ctx.strokeStyle = 'rgba(220,252,231,0.7)'; ctx.lineWidth = 0.65;
            ctx.beginPath(); ctx.moveTo(-1.5, -27.8); ctx.lineTo(-9.5, -27.2); ctx.moveTo(-1.5, -27.8); ctx.lineTo(6.5, -28.4); ctx.stroke();
            ctx.fillStyle = '#E0F2FE'; ctx.strokeStyle = '#38BDF8'; ctx.lineWidth = 0.5;
            ctx.beginPath(); ctx.arc(3.4, -29.2, 1.3, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
            ctx.fillStyle = '#FFFFFF'; ctx.beginPath(); ctx.arc(3.0, -29.5, 0.42, 0, Math.PI * 2); ctx.fill();
          },
        },
        { offset: 38, float: true, bounce: 3.0, draw: (ctx, ph, d) => drawVeilTadpole(ctx, ph, '#6EE7B7', '#1E8E63', d, 1.0) },
        { offset: 72, float: true, bounce: 3.4, draw: (ctx, ph, d) => drawVeilTadpole(ctx, ph + 1.1, '#86EFAC', '#22966A', d, 0.94) },
        { offset: 104, float: true, bounce: 2.8, draw: (ctx, ph, d) => drawVeilTadpole(ctx, ph + 2.2, '#6EE7B7', '#1E8E63', d, 0.90) },
      ],
    });
  };
})();
