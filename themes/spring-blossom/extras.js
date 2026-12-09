/**
 * spring-blossom (春日鸢尾) 主题动效渲染器 · 基于 core/ambient.js v3.0.0
 *   - 氛围飘落：粗圆线条卡通风圆肚香水瓶 + 圆瓣鸢尾花（半透填充不遮文字）
 *   - 输入框顶边巡游：长耳小白兔（前后统一短圆绒腿）+ 鸢尾花、双翅蝴蝶、露珠嫩芽 + 队尾迷你兔爪印
 */
;(() => {
  const reg = window.__ATK_EXTRAS_REGISTRY__ || (window.__ATK_EXTRAS_REGISTRY__ = {});
  reg['spring-blossom'] = (api) => {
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
      kind: 'spring',
      baseAmbientCount: 22,
      resetAmbient: (n, w, h, randomY) => {
        const layer = Math.random() < 0.38 ? 0 : (Math.random() < 0.65 ? 1 : 2);
        n.layer = layer;
        n.x = 18 + Math.random() * Math.max(40, w - 36);
        n.y = randomY ? Math.random() * h : -22 - Math.random() * 36;
        n.vy = layer === 0 ? (0.24 + Math.random() * 0.24) : layer === 1 ? (0.46 + Math.random() * 0.38) : (0.68 + Math.random() * 0.40);
        n.vx = (Math.random() - 0.5) * 0.28;
        n.phase = Math.random() * Math.PI * 2;
        n.rot = Math.random() * Math.PI * 2;
        n.vrot = (Math.random() - 0.5) * (layer === 2 ? 0.022 : 0.014);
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
            g.addColorStop(0, dark ? 'rgba(249,168,212,0.75)' : 'rgba(167,139,250,0.58)');
            g.addColorStop(1, 'rgba(167,139,250,0)');
            c.fillStyle = g; c.beginPath(); c.arc(0, 0, 8.5, 0, Math.PI * 2); c.fill();
          });
          const mid = mk(34, (c) => {
            const g = c.createLinearGradient(-7, -9, 7, 9);
            g.addColorStop(0, dark ? '#E9D5FF' : '#C4B5FD');
            g.addColorStop(1, dark ? '#8B5CF6' : '#7C3AED');
            c.fillStyle = g;
            c.beginPath(); c.moveTo(0, -10); c.bezierCurveTo(7.5, -6, 8, 4, 0, 9.5); c.bezierCurveTo(-8, 4, -7.5, -6, 0, -10); c.fill();
            c.strokeStyle = 'rgba(255,255,255,0.55)'; c.lineWidth = 0.7;
            c.beginPath(); c.moveTo(0, -6.5); c.lineTo(0, 6); c.stroke();
          });
          const near = mk(36, (c) => {
            const g = c.createLinearGradient(-8, -9, 8, 9);
            g.addColorStop(0, '#FFF1F7'); g.addColorStop(0.55, '#F9A8D4'); g.addColorStop(1, '#C084FC');
            c.fillStyle = g;
            c.beginPath();
            c.moveTo(0, -7.5); c.bezierCurveTo(3.5, -12, 9.5, -6, 7.5, 1.5);
            c.bezierCurveTo(5.5, 7.5, 1.5, 10, 0, 10.5);
            c.bezierCurveTo(-1.5, 10, -5.5, 7.5, -7.5, 1.5);
            c.bezierCurveTo(-9.5, -6, -3.5, -12, 0, -7.5);
            c.fill();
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
        ctx.fillStyle = d ? 'rgba(196,181,253,0.78)' : 'rgba(139,92,246,0.65)';
        ctx.beginPath(); ctx.ellipse(0, 0, 2.2, 1.3, 0, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(3.0, -1.2, 0.85, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(3.0, 1.2, 0.85, 0, Math.PI * 2); ctx.fill();
      },
      parade: [
        {
          offset: 0, bounce: 3.4, tilt: 0.06,
          draw: (ctx, phase, d) => {
            const hop = Math.sin(phase) * 2.3;
            const earSwing = Math.sin(phase - 0.6) * 0.14;
            const ink = d ? '#5B4B8A' : '#6A5A9A';
            shadow(ctx, 10.5, d, 0.13);
            ctx.strokeStyle = ink; ctx.lineWidth = 1.0; ctx.lineCap = 'round'; ctx.lineJoin = 'round';

            ctx.fillStyle = '#FFFFFF';
            ctx.beginPath(); ctx.arc(-11.2, -10.2, 3.3, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

            const bg = ctx.createRadialGradient(-3, -13.5, 1.5, -1.5, -10.5, 10.5);
            bg.addColorStop(0, '#FFFFFF'); bg.addColorStop(0.75, '#F5F1FC'); bg.addColorStop(1, '#E5DDF5');
            ctx.fillStyle = bg;
            ctx.beginPath(); ctx.ellipse(-1.5, -10.5, 10.0, 7.6, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

            ctx.fillStyle = '#FFFFFF';
            ctx.beginPath(); ctx.ellipse(-6 - hop * 0.5, -2.3, 3.2, 2.0, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
            ctx.beginPath(); ctx.ellipse(5 + hop * 0.5, -2.3, 3.2, 2.0, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

            ctx.fillStyle = '#A78BFA'; ctx.strokeStyle = '#6D28D9'; ctx.lineWidth = 0.7;
            ctx.beginPath(); ctx.ellipse(3.6, -12.6, 2.3, 1.35, -0.35, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
            ctx.beginPath(); ctx.ellipse(6.8, -12.2, 2.3, 1.35, 0.35, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
            ctx.fillStyle = '#DDD6FE'; ctx.beginPath(); ctx.arc(5.2, -12.4, 1.0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

            ctx.strokeStyle = ink; ctx.lineWidth = 1.0;
            ctx.save(); ctx.translate(5.0, -21.5); ctx.rotate(-0.22 + earSwing);
            ctx.fillStyle = bg; ctx.beginPath(); ctx.ellipse(0, -6.0, 2.6, 6.4, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
            ctx.fillStyle = '#FBCFE8'; ctx.beginPath(); ctx.ellipse(0, -5.8, 1.15, 4.1, 0, 0, Math.PI * 2); ctx.fill();
            ctx.restore();

            ctx.save(); ctx.translate(9.4, -21.5); ctx.rotate(0.14 - earSwing * 0.8);
            ctx.fillStyle = '#FFFFFF'; ctx.beginPath(); ctx.ellipse(0, -5.8, 2.6, 6.1, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
            ctx.fillStyle = '#FBCFE8'; ctx.beginPath(); ctx.ellipse(0, -5.6, 1.1, 3.8, 0, 0, Math.PI * 2); ctx.fill();
            ctx.restore();

            const hg = ctx.createRadialGradient(6.5, -19.8, 1, 8, -17.5, 6.8);
            hg.addColorStop(0, '#FFFFFF'); hg.addColorStop(0.78, '#F6F2FD'); hg.addColorStop(1, '#E6DDF7');
            ctx.fillStyle = hg;
            ctx.beginPath(); ctx.arc(8, -17.5, 6.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
            blush(ctx, 9.6, -15.6, 1.65, 0.88);
            sparkleEye(ctx, 10.6, -18.4, 1.35, '#3E325C');
            ctx.fillStyle = '#F472B6';
            ctx.beginPath(); ctx.ellipse(14.1, -16.9, 1.05, 0.78, 0, 0, Math.PI * 2); ctx.fill();
            ctx.strokeStyle = ink; ctx.lineWidth = 0.75;
            ctx.beginPath(); ctx.arc(13.2, -15.9, 1.0, 0.1, Math.PI * 0.9); ctx.stroke();
          },
        },
        {
          offset: 38, bounce: 2.8, tilt: 0.08,
          draw: (ctx, _p, d) => {
            shadow(ctx, 5.2, d, 0.09);
            ctx.lineCap = 'round'; ctx.strokeStyle = '#3FA368'; ctx.lineWidth = 1.6;
            ctx.beginPath(); ctx.moveTo(0, -1); ctx.lineTo(0, -11); ctx.stroke();
            ctx.fillStyle = '#52B77A';
            ctx.beginPath(); ctx.moveTo(0, -3); ctx.quadraticCurveTo(-5, -7, -3.5, -11); ctx.quadraticCurveTo(-1.5, -7.5, 0, -5); ctx.fill();
            const g1 = ctx.createLinearGradient(0, -21, 0, -11);
            g1.addColorStop(0, '#EDE9FE'); g1.addColorStop(1, '#7C3AED');
            const g2 = ctx.createLinearGradient(-6, -15, 6, -10);
            g2.addColorStop(0, '#C4B5FD'); g2.addColorStop(1, '#5B21B6');
            ctx.strokeStyle = d ? '#4C1D95' : '#5B21B6'; ctx.lineWidth = 0.85;
            ctx.fillStyle = g2;
            ctx.beginPath(); ctx.ellipse(-4.4, -12.8, 4.0, 2.7, -0.32, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
            ctx.beginPath(); ctx.ellipse(4.4, -12.8, 4.0, 2.7, 0.32, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
            ctx.fillStyle = g1;
            ctx.beginPath(); ctx.ellipse(0, -17.4, 3.4, 4.3, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
            ctx.fillStyle = '#FEF08A'; ctx.strokeStyle = '#EAB308'; ctx.lineWidth = 0.5;
            ctx.beginPath(); ctx.ellipse(0, -13.0, 1.5, 2.0, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
          },
        },
        {
          offset: 74, float: true, bounce: 4.0, tilt: 0.1,
          draw: (ctx, phase, d) => {
            shadow(ctx, 5.5, d, 0.07);
            const flap = 0.68 + Math.abs(Math.sin(phase * 1.6)) * 0.38;
            const g1 = ctx.createLinearGradient(-6, -17, 6, -9);
            g1.addColorStop(0, '#F3E8FF'); g1.addColorStop(0.5, '#C084FC'); g1.addColorStop(1, '#7C3AED');
            const g2 = ctx.createLinearGradient(-4, -9, 4, -4);
            g2.addColorStop(0, '#FEF08A'); g2.addColorStop(1, '#F472B6');
            ctx.strokeStyle = d ? '#5B21B6' : '#6D28D9'; ctx.lineWidth = 0.85;
            ctx.fillStyle = g1;
            ctx.beginPath(); ctx.ellipse(-5.2 * flap, -13.4, 5.4 * flap, 3.8, -0.38, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
            ctx.beginPath(); ctx.ellipse(5.2 * flap, -13.4, 5.4 * flap, 3.8, 0.38, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
            ctx.fillStyle = 'rgba(255,255,255,0.78)';
            ctx.beginPath(); ctx.arc(-6.8 * flap, -14.8, 0.9 * flap, 0, Math.PI * 2); ctx.arc(6.8 * flap, -14.8, 0.9 * flap, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = g2;
            ctx.beginPath(); ctx.ellipse(-3.6 * flap, -7.4, 3.5 * flap, 2.7, 0.25, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
            ctx.beginPath(); ctx.ellipse(3.6 * flap, -7.4, 3.5 * flap, 2.7, -0.25, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
            ctx.lineWidth = 0.7; ctx.lineCap = 'round';
            ctx.beginPath(); ctx.moveTo(-0.4, -14.5); ctx.quadraticCurveTo(-2.2, -17.5, -3.2, -17.2); ctx.moveTo(0.4, -14.5); ctx.quadraticCurveTo(2.2, -17.5, 3.2, -17.2); ctx.stroke();
            ctx.lineWidth = 1.5;
            ctx.beginPath(); ctx.moveTo(0, -14.8); ctx.lineTo(0, -5.2); ctx.stroke();
          },
        },
        {
          offset: 108, bounce: 2.6, tilt: 0.08,
          draw: (ctx, _p, d) => {
            shadow(ctx, 5, d, 0.09);
            ctx.strokeStyle = d ? '#166534' : '#227245'; ctx.lineWidth = 1.1; ctx.lineCap = 'round';
            ctx.beginPath(); ctx.moveTo(0, -1); ctx.lineTo(0, -11); ctx.stroke();
            const g1 = ctx.createLinearGradient(-8, -12, 0, -4);
            g1.addColorStop(0, '#BBF7D0'); g1.addColorStop(1, '#22C55E');
            ctx.fillStyle = g1;
            ctx.beginPath(); ctx.moveTo(0, -9); ctx.bezierCurveTo(-7.5, -13, -9.5, -6.5, -3, -4.5); ctx.closePath(); ctx.fill(); ctx.stroke();
            const g2 = ctx.createLinearGradient(0, -15, 9, -7);
            g2.addColorStop(0, '#86EFAC'); g2.addColorStop(1, '#10B981');
            ctx.fillStyle = g2;
            ctx.beginPath(); ctx.moveTo(0, -11); ctx.bezierCurveTo(7.5, -16, 9.5, -9.5, 3, -7.5); ctx.closePath(); ctx.fill(); ctx.stroke();
            ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 0.6;
            ctx.beginPath(); ctx.moveTo(1.2, -10.5); ctx.quadraticCurveTo(4.2, -11.5, 6.2, -10.2); ctx.stroke();
            const dg = ctx.createRadialGradient(4.5, -12.0, 0.3, 5.0, -11.4, 1.8);
            dg.addColorStop(0, '#FFFFFF'); dg.addColorStop(0.55, '#BAE6FD'); dg.addColorStop(1, '#0284C7');
            ctx.fillStyle = dg; ctx.strokeStyle = '#0284C7'; ctx.lineWidth = 0.5;
            ctx.beginPath(); ctx.arc(5.0, -11.4, 1.65, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
            ctx.fillStyle = '#FFFFFF'; ctx.beginPath(); ctx.arc(4.5, -11.9, 0.52, 0, Math.PI * 2); ctx.fill();
          },
        },
      ],
    });
  };
})();
