/**
 * autumn-maple (秋日红枫) 主题动效渲染器 · 基于 core/ambient.js v3.0.0
 *   - 氛围飘落：粗圆线条卡通风圆角枫叶 + 弯曲枯树枝（半透填充不遮文字）
 *   - 输入框顶边巡游：蓬松大尾双耳小松鼠 + 板栗、榛子、南瓜 + 队尾迷你松鼠爪印
 */
;(() => {
  const reg = window.__ATK_EXTRAS_REGISTRY__ || (window.__ATK_EXTRAS_REGISTRY__ = {});
  reg['autumn-maple'] = (api) => {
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

    return engine.mount(api, {
      kind: 'autumn',
      baseAmbientCount: 22,
      resetAmbient: (n, w, h, randomY) => {
        const layer = Math.random() < 0.38 ? 0 : (Math.random() < 0.65 ? 1 : 2);
        n.layer = layer;
        n.x = 18 + Math.random() * Math.max(40, w - 36);
        n.y = randomY ? Math.random() * h : -22 - Math.random() * 36;
        n.vy = layer === 0 ? (0.24 + Math.random() * 0.24) : layer === 1 ? (0.46 + Math.random() * 0.38) : (0.68 + Math.random() * 0.40);
        n.vx = (Math.random() - 0.5) * 0.32;
        n.phase = Math.random() * Math.PI * 2;
        n.rot = Math.random() * Math.PI * 2;
        n.vrot = (Math.random() - 0.5) * (layer === 2 ? 0.020 : 0.014);
        n.size = layer === 0 ? (0.55 + Math.random() * 0.35) : layer === 1 ? (0.72 + Math.random() * 0.28) : (0.82 + Math.random() * 0.26);
        n.alpha = layer === 0 ? (0.28 + Math.random() * 0.20) : layer === 1 ? (0.56 + Math.random() * 0.22) : (0.74 + Math.random() * 0.20);
        return n;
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
          const far = mk(20, (c) => {
            const g = c.createRadialGradient(0, 0, 0.5, 0, 0, 8.5);
            g.addColorStop(0, dark ? 'rgba(253,224,71,0.68)' : 'rgba(249,115,22,0.52)');
            g.addColorStop(1, 'rgba(234,88,12,0)');
            c.fillStyle = g; c.beginPath(); c.arc(0, 0, 8.5, 0, Math.PI * 2); c.fill();
          });
          const mid = mk(36, (c) => {
            const g = c.createLinearGradient(-9, -10, 9, 10);
            g.addColorStop(0, '#FB923C'); g.addColorStop(0.55, '#EA580C'); g.addColorStop(1, '#B91C1C');
            c.fillStyle = g;
            c.beginPath();
            c.moveTo(0, -11); c.lineTo(2.6, -4.4); c.lineTo(9.2, -6.0);
            c.lineTo(5.4, -0.4); c.lineTo(9.6, 3.8); c.lineTo(2.8, 3.4);
            c.lineTo(1.2, 7.2); c.lineTo(0, 5.2); c.lineTo(-1.2, 7.2);
            c.lineTo(-2.8, 3.4); c.lineTo(-9.6, 3.8); c.lineTo(-5.4, -0.4);
            c.lineTo(-9.2, -6.0); c.lineTo(-2.6, -4.4); c.closePath();
            c.fill();
            c.strokeStyle = 'rgba(254,243,199,0.75)'; c.lineWidth = 0.75; c.lineCap = 'round';
            c.beginPath(); c.moveTo(0, -6); c.lineTo(0, 10.5); c.moveTo(0, 1.5); c.lineTo(-5, -1.5); c.moveTo(0, 1.5); c.lineTo(5, -1.5); c.stroke();
          });
          const near = mk(34, (c) => {
            const g = c.createLinearGradient(0, -10, 0, 9);
            g.addColorStop(0, '#FDE68A'); g.addColorStop(0.6, '#F59E0B'); g.addColorStop(1, '#D97706');
            c.fillStyle = g;
            c.beginPath();
            c.moveTo(0, 7); c.bezierCurveTo(-11, 2, -10, -8, -1.5, -9.5);
            c.lineTo(0, -5.5); c.lineTo(1.5, -9.5);
            c.bezierCurveTo(10, -8, 11, 2, 0, 7);
            c.fill();
            c.strokeStyle = '#B45309'; c.lineWidth = 1.0; c.lineCap = 'round';
            c.beginPath(); c.moveTo(0, 6); c.lineTo(0, 11.5); c.stroke();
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
        ctx.fillStyle = d ? 'rgba(251,146,60,0.80)' : 'rgba(234,88,12,0.72)';
        ctx.beginPath(); ctx.arc(0, 0, 1.45, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(2.6, -1.2, 0.8, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(3.0, 0.2, 0.8, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(2.2, 1.5, 0.8, 0, Math.PI * 2); ctx.fill();
      },
      parade: [
        {
          offset: 0, bounce: 3.2, tilt: 0.06,
          draw: (ctx, phase, d) => {
            const stride = Math.sin(phase) * 2.2;
            const tailBob = Math.sin(phase * 1.4) * 1.2;
            const ink = d ? '#521D0B' : '#6B2610';
            shadow(ctx, 10.5, d, 0.14);
            ctx.strokeStyle = ink; ctx.lineWidth = 1.05; ctx.lineCap = 'round'; ctx.lineJoin = 'round';

            const tg = ctx.createLinearGradient(-18, -31, -4, -8);
            tg.addColorStop(0, '#FEF3C7'); tg.addColorStop(0.28, '#FDBA74'); tg.addColorStop(0.65, '#EA6428'); tg.addColorStop(1, '#B83B14');
            ctx.fillStyle = tg;
            ctx.beginPath();
            ctx.moveTo(-6, -8); ctx.bezierCurveTo(-18.5, -10, -19.5, -29.5 + tailBob, -8, -30.5 + tailBob);
            ctx.bezierCurveTo(-1.8, -30.2 + tailBob, -1.2, -22, -6, -19); ctx.bezierCurveTo(-10, -17, -10, -12, -4, -10);
            ctx.closePath(); ctx.fill(); ctx.stroke();
            ctx.strokeStyle = 'rgba(255,251,235,0.72)'; ctx.lineWidth = 1.0;
            ctx.beginPath(); ctx.moveTo(-14.2, -23.5 + tailBob * 0.8); ctx.quadraticCurveTo(-12.5, -28.0 + tailBob, -7.8, -28.0 + tailBob); ctx.stroke();

            ctx.strokeStyle = ink; ctx.lineWidth = 1.05;
            const bg = ctx.createLinearGradient(-6, -16, 6, -4);
            bg.addColorStop(0, '#F58549'); bg.addColorStop(1, '#C2410C');
            ctx.fillStyle = bg;
            ctx.beginPath(); ctx.ellipse(0, -10.5, 7.6, 6.6, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
            ctx.fillStyle = '#FEF3C7';
            ctx.beginPath(); ctx.ellipse(2.4, -9.5, 4.2, 4.5, 0, 0, Math.PI * 2); ctx.fill();

            ctx.fillStyle = '#D9572B';
            ctx.beginPath(); ctx.ellipse(-3 - stride * 0.5, -2.3, 2.9, 1.85, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
            ctx.beginPath(); ctx.ellipse(4.8 + stride * 0.5, -2.3, 2.9, 1.85, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

            ctx.fillStyle = '#B45309'; ctx.strokeStyle = '#5E2A14'; ctx.lineWidth = 0.75;
            ctx.beginPath(); ctx.ellipse(8.2, -9.6, 2.5, 2.9, 0.25, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
            ctx.fillStyle = '#78350F';
            ctx.beginPath(); ctx.ellipse(8.8, -11.5, 2.7, 1.3, 0.25, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
            ctx.fillStyle = 'rgba(255,255,255,0.6)'; ctx.beginPath(); ctx.arc(7.3, -9.4, 0.65, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = '#EA6428'; ctx.strokeStyle = ink; ctx.lineWidth = 0.85;
            ctx.beginPath(); ctx.ellipse(6.5, -9.8, 1.7, 1.1, 0.2, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

            ctx.lineWidth = 1.05;
            ctx.fillStyle = '#D9572B';
            ctx.beginPath(); ctx.ellipse(3.6, -24.8, 2.1, 3.4, -0.24, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
            ctx.fillStyle = '#F58549';
            ctx.beginPath(); ctx.ellipse(8.8, -24.8, 2.1, 3.4, 0.24, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
            ctx.strokeStyle = '#EA580C'; ctx.lineWidth = 0.9;
            ctx.beginPath(); ctx.moveTo(2.8, -28.0); ctx.lineTo(2.2, -29.6); ctx.moveTo(9.6, -28.0); ctx.lineTo(10.2, -29.6); ctx.stroke();

            ctx.strokeStyle = ink; ctx.lineWidth = 1.05;
            const hg = ctx.createRadialGradient(5.5, -20.8, 1, 7, -18.5, 6.4);
            hg.addColorStop(0, '#FDBA74'); hg.addColorStop(0.5, '#E66434'); hg.addColorStop(1, '#C2410C');
            ctx.fillStyle = hg;
            ctx.beginPath(); ctx.arc(7, -18.5, 6.0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
            blush(ctx, 8.8, -16.8, 1.5, 0.82);
            sparkleEye(ctx, 9.3, -19.3, 1.28, '#2A1610');
            ctx.fillStyle = '#5E2110';
            ctx.beginPath(); ctx.ellipse(12.7, -17.8, 1.0, 0.75, 0, 0, Math.PI * 2); ctx.fill();
          },
        },
        {
          offset: 38, bounce: 3.0, tilt: 0.1,
          draw: (ctx, _p, d) => {
            shadow(ctx, 6.2, d, 0.10);
            const g = ctx.createRadialGradient(-2, -10.5, 1, 0, -8, 8.2);
            g.addColorStop(0, '#D97242'); g.addColorStop(0.55, '#9A3412'); g.addColorStop(1, '#5E1F0A');
            ctx.fillStyle = g; ctx.strokeStyle = d ? '#421A0A' : '#5E2A14'; ctx.lineWidth = 1.0; ctx.lineJoin = 'round';
            ctx.beginPath(); ctx.moveTo(0, -15.4); ctx.bezierCurveTo(6.6, -12, 8.6, -6, 6.2, -2); ctx.lineTo(-6.2, -2); ctx.bezierCurveTo(-8.6, -6, -6.6, -12, 0, -15.4); ctx.closePath(); ctx.fill(); ctx.stroke();
            ctx.fillStyle = '#F3DFC1'; ctx.beginPath(); ctx.ellipse(0, -3.2, 5.2, 1.9, 0, 0, Math.PI * 2); ctx.fill();
            ctx.strokeStyle = 'rgba(255,255,255,0.62)'; ctx.lineWidth = 1.0; ctx.lineCap = 'round';
            ctx.beginPath(); ctx.moveTo(-3.4, -9.6); ctx.quadraticCurveTo(-1.8, -12.0, -0.3, -12.6); ctx.stroke();
          },
        },
        {
          offset: 74, bounce: 2.8, tilt: 0.08,
          draw: (ctx, _p, d) => {
            shadow(ctx, 5.5, d, 0.10);
            const g = ctx.createRadialGradient(-1.8, -9.2, 1, 0, -7.5, 6.6);
            g.addColorStop(0, '#F0B672'); g.addColorStop(0.6, '#C27435'); g.addColorStop(1, '#8C4A19');
            ctx.fillStyle = g; ctx.strokeStyle = d ? '#4B2810' : '#6B3B18'; ctx.lineWidth = 1.0; ctx.lineJoin = 'round';
            ctx.beginPath(); ctx.ellipse(0, -7.5, 5.6, 6.5, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
            const cg = ctx.createLinearGradient(0, -15, 0, -7);
            cg.addColorStop(0, '#B07240'); cg.addColorStop(1, '#6E3F1C');
            ctx.fillStyle = cg;
            ctx.beginPath(); ctx.moveTo(-6.2, -10.4); ctx.quadraticCurveTo(0, -15.6, 6.2, -10.4); ctx.lineTo(4.2, -6.8); ctx.lineTo(-4.2, -6.8); ctx.closePath(); ctx.fill(); ctx.stroke();
            ctx.strokeStyle = 'rgba(254,243,199,0.45)'; ctx.lineWidth = 0.6;
            ctx.beginPath(); ctx.moveTo(-3, -11.8); ctx.lineTo(0, -8.0); ctx.moveTo(3, -11.8); ctx.lineTo(0, -8.0); ctx.stroke();
            ctx.strokeStyle = '#5E2A14'; ctx.lineWidth = 1.3; ctx.lineCap = 'round';
            ctx.beginPath(); ctx.moveTo(0, -13.2); ctx.lineTo(1.2, -15.6); ctx.stroke();
          },
        },
        {
          offset: 110, bounce: 2.6, tilt: 0.08,
          draw: (ctx, _p, d) => {
            shadow(ctx, 7.8, d, 0.11);
            ctx.strokeStyle = '#3F7A48'; ctx.lineWidth = 1.8; ctx.lineCap = 'round';
            ctx.beginPath(); ctx.moveTo(0, -14.2); ctx.quadraticCurveTo(2, -18.0, 4.8, -16.2); ctx.stroke();
            ctx.fillStyle = '#4ADE80'; ctx.strokeStyle = '#166534'; ctx.lineWidth = 0.65;
            ctx.beginPath(); ctx.ellipse(-3.2, -15.6, 2.4, 1.3, -0.4, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
            const g1 = ctx.createLinearGradient(-8, -14, 8, -2);
            g1.addColorStop(0, '#FDBA74'); g1.addColorStop(1, '#C2410C');
            ctx.strokeStyle = d ? '#662409' : '#8F340E'; ctx.lineWidth = 0.95; ctx.fillStyle = g1;
            ctx.beginPath(); ctx.ellipse(-5.0, -8, 4.2, 5.9, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
            ctx.beginPath(); ctx.ellipse(5.0, -8, 4.2, 5.9, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
            const g2 = ctx.createLinearGradient(0, -14.5, 0, -1.5);
            g2.addColorStop(0, '#FEF08A'); g2.addColorStop(0.35, '#FB923C'); g2.addColorStop(1, '#D95D24');
            ctx.fillStyle = g2;
            ctx.beginPath(); ctx.ellipse(-2.4, -8, 4.0, 6.4, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
            ctx.beginPath(); ctx.ellipse(2.4, -8, 4.0, 6.4, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
            ctx.beginPath(); ctx.ellipse(0, -8, 3.8, 6.6, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
            ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 0.85;
            ctx.beginPath(); ctx.moveTo(-1.2, -12.6); ctx.quadraticCurveTo(-1.8, -10.2, -1.4, -8.2); ctx.stroke();
          },
        },
      ],
    });
  };
})();
