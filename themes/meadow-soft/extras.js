/**
 * meadow-soft (青砚微绿) 主题动效渲染器 · 基于 core/ambient.js v3.0.0
 *   - 氛围飘落：粗圆线条卡通风 Q 版毛笔 + 胖书卷（半透填充不遮文字）
 *   - 输入框顶边巡游：展开竹简 + 无脚悬浮笔/墨/纸/砚 + 队尾淡雅消隐小墨滴
 */
;(() => {
  const reg = window.__ATK_EXTRAS_REGISTRY__ || (window.__ATK_EXTRAS_REGISTRY__ = {});
  reg['meadow-soft'] = (api) => {
    const engine = window.__ATK_AMBIENT_ENGINE__;
    if (!engine || typeof engine.mount !== 'function') return () => {};

    const shadow = (ctx, rx, d, alpha = 0.14) => {
      ctx.save();
      ctx.fillStyle = d ? `rgba(0,0,0,${(alpha * 2.2).toFixed(2)})` : `rgba(15,23,42,${alpha.toFixed(2)})`;
      ctx.beginPath(); ctx.ellipse(0, 1.3, rx, 1.8, 0, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    };

    return engine.mount(api, {
      kind: 'meadow',
      baseAmbientCount: 22,
      resetAmbient: (n, w, h, randomY) => {
        const layer = Math.random() < 0.38 ? 0 : (Math.random() < 0.65 ? 1 : 2);
        n.layer = layer;
        n.x = 18 + Math.random() * Math.max(40, w - 36);
        n.y = randomY ? Math.random() * h : -22 - Math.random() * 36;
        n.vy = layer === 0 ? (0.24 + Math.random() * 0.24) : layer === 1 ? (0.44 + Math.random() * 0.36) : (0.64 + Math.random() * 0.38);
        n.vx = (Math.random() - 0.5) * 0.26;
        n.phase = Math.random() * Math.PI * 2;
        n.rot = (Math.random() - 0.5) * 0.55;
        n.vrot = (Math.random() - 0.5) * (layer === 2 ? 0.016 : 0.012);
        n.size = layer === 0 ? (0.55 + Math.random() * 0.35) : layer === 1 ? (0.72 + Math.random() * 0.28) : (0.80 + Math.random() * 0.25);
        n.alpha = layer === 0 ? (0.28 + Math.random() * 0.20) : layer === 1 ? (0.54 + Math.random() * 0.22) : (0.68 + Math.random() * 0.20);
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
          const far = mk(22, (c) => {
            const g = c.createRadialGradient(0, 0, 0.5, 0, 0, 9.5);
            g.addColorStop(0, dark ? 'rgba(212,216,221,0.50)' : 'rgba(20,22,24,0.36)');
            g.addColorStop(0.55, dark ? 'rgba(212,216,221,0.16)' : 'rgba(20,22,24,0.12)');
            g.addColorStop(1, 'rgba(20,22,24,0)');
            c.fillStyle = g; c.beginPath(); c.arc(0, 0, 9.5, 0, Math.PI * 2); c.fill();
          });
          const mid = mk(34, (c) => {
            const g = c.createLinearGradient(-10, -4, 10, 4);
            g.addColorStop(0, dark ? '#6EE7B7' : '#58B97F');
            g.addColorStop(1, dark ? '#2F8F6B' : '#2D6A4F');
            c.fillStyle = g;
            c.beginPath(); c.moveTo(-11, 2); c.quadraticCurveTo(-2, -6.5, 11, -1.5); c.quadraticCurveTo(1, 5.5, -11, 2); c.fill();
            c.strokeStyle = 'rgba(255,255,255,0.52)'; c.lineWidth = 0.75; c.lineCap = 'round';
            c.beginPath(); c.moveTo(-8.5, 1.2); c.quadraticCurveTo(0, -1.2, 8.5, -1.0); c.stroke();
          });
          const near = mk(36, (c) => {
            const g = c.createRadialGradient(-1, -1, 1, 0, 0, 12);
            g.addColorStop(0, dark ? 'rgba(235,238,242,0.72)' : 'rgba(18,20,22,0.68)');
            g.addColorStop(0.45, dark ? 'rgba(200,206,214,0.32)' : 'rgba(32,36,40,0.28)');
            g.addColorStop(1, 'rgba(20,22,24,0)');
            c.fillStyle = g;
            c.beginPath(); c.moveTo(0, -10); c.bezierCurveTo(6.5, -2, 8, 5, 0, 9); c.bezierCurveTo(-8, 5, -6.5, -2, 0, -10); c.fill();
            c.fillStyle = 'rgba(255,255,255,0.45)';
            c.beginPath(); c.ellipse(-2.2, 1.2, 1.4, 2.6, 0.25, 0, Math.PI * 2); c.fill();
          });
          return (cache[k] = [far, mid, near]);
        };
        return (ctx, n, isDark) => {
          const sp = get(isDark)[n.layer || 0];
          const dw = sp.width * n.size, dh = sp.height * n.size;
          ctx.drawImage(sp, -dw / 2, -dh / 2, dw, dh);
        };
      })(),
      drawFootprint: (ctx, d, step) => {
        const r = step % 2 === 0 ? 2.6 : 2.0;
        const g = ctx.createRadialGradient(0, 0, 0.3, 0, 0, r);
        g.addColorStop(0, d ? 'rgba(218,222,228,0.75)' : 'rgba(18,20,22,0.72)');
        g.addColorStop(0.58, d ? 'rgba(218,222,228,0.22)' : 'rgba(18,20,22,0.18)');
        g.addColorStop(1, 'rgba(18,20,22,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
      },
      parade: [
        {
          offset: 0, float: true, bounce: 2.8, tilt: 0.04,
          draw: (ctx, _p, d, rrect) => {
            shadow(ctx, 13.5, d, 0.10);
            const ink = d ? '#1A3A27' : '#254D35';
            ctx.lineWidth = 0.95; ctx.strokeStyle = ink;
            for (let i = 0; i < 5; i++) {
              const x = -15 + i * 6;
              const g = ctx.createLinearGradient(x, -29, x + 6, -4);
              g.addColorStop(0, i % 2 === 0 ? '#E8F5DA' : '#D5EBC2');
              g.addColorStop(1, i % 2 === 0 ? '#AED194' : '#9BC280');
              ctx.fillStyle = g;
              ctx.beginPath(); rrect(ctx, x, -29, 6, 25, 1.8); ctx.fill(); ctx.stroke();
              ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 0.6;
              ctx.beginPath(); ctx.moveTo(x + 1.0, -27.5); ctx.lineTo(x + 1.0, -6.0); ctx.stroke();
              ctx.fillStyle = 'rgba(20,22,24,0.52)';
              ctx.fillRect(x + 2.3, -20.6, 1.4, 2.0);
              ctx.fillRect(x + 2.1, -17.4, 1.7, 2.8);
              ctx.fillRect(x + 2.4, -13.4, 1.3, 1.9);
              ctx.strokeStyle = ink; ctx.lineWidth = 0.95;
            }
            ctx.strokeStyle = '#9C6B3B'; ctx.lineWidth = 1.35;
            ctx.beginPath(); ctx.moveTo(-15.5, -23); ctx.lineTo(15.5, -23); ctx.moveTo(-15.5, -9.5); ctx.lineTo(15.5, -9.5); ctx.stroke();
            ctx.fillStyle = '#B45309';
            ctx.beginPath(); ctx.arc(-15, -23, 1.2, 0, Math.PI * 2); ctx.arc(15, -23, 1.2, 0, Math.PI * 2); ctx.fill();
          },
        },
        {
          offset: 36, float: true, bounce: 3.2, tilt: 0.08,
          draw: (ctx, _p, d) => {
            shadow(ctx, 6.5, d, 0.09);
            ctx.lineCap = 'round';
            const bg = ctx.createLinearGradient(-5, -5, 8, -18);
            bg.addColorStop(0, '#A87932'); bg.addColorStop(0.5, '#F5D996'); bg.addColorStop(1, '#8C6223');
            ctx.strokeStyle = d ? '#1E3A2A' : '#365842'; ctx.lineWidth = 4.0;
            ctx.beginPath(); ctx.moveTo(-4.8, -5.2); ctx.lineTo(8.2, -18.2); ctx.stroke();
            ctx.strokeStyle = bg; ctx.lineWidth = 2.5;
            ctx.beginPath(); ctx.moveTo(-4.8, -5.2); ctx.lineTo(8.2, -18.2); ctx.stroke();
            ctx.strokeStyle = '#4ADE80'; ctx.lineWidth = 3.2;
            ctx.beginPath(); ctx.moveTo(-4.5, -5.5); ctx.lineTo(-3.6, -6.4); ctx.stroke();
            const tip = ctx.createLinearGradient(-4.5, -5.2, -10.5, 0);
            tip.addColorStop(0, '#F5F0E6'); tip.addColorStop(0.42, '#2B2F33'); tip.addColorStop(1, '#0F1113');
            ctx.fillStyle = tip;
            ctx.beginPath(); ctx.moveTo(-4.8, -5.2); ctx.quadraticCurveTo(-9.6, -4.0, -10.6, 0.2); ctx.quadraticCurveTo(-5.8, -0.4, -3.5, -3.2); ctx.closePath(); ctx.fill();
          },
        },
        {
          offset: 68, float: true, bounce: 2.8, tilt: 0.05,
          draw: (ctx, _p, d, rrect) => {
            shadow(ctx, 7.5, d, 0.09);
            const g = ctx.createLinearGradient(-8, -13.5, 8, -3.5);
            g.addColorStop(0, '#454B52'); g.addColorStop(0.5, '#1D2024'); g.addColorStop(1, '#0C0D0F');
            ctx.fillStyle = g; ctx.strokeStyle = '#090A0B'; ctx.lineWidth = 0.95;
            ctx.beginPath(); rrect(ctx, -8.2, -13.4, 16.4, 9.4, 2.4); ctx.fill(); ctx.stroke();
            ctx.strokeStyle = 'rgba(253,224,138,0.65)'; ctx.lineWidth = 0.65;
            ctx.beginPath(); rrect(ctx, -6.5, -11.8, 13, 6.2, 1.3); ctx.stroke();
            const gg = ctx.createLinearGradient(-3, -10.5, 3, -6.5);
            gg.addColorStop(0, '#FEF08A'); gg.addColorStop(1, '#C9953B');
            ctx.fillStyle = gg; ctx.beginPath(); rrect(ctx, -3.0, -10.2, 6.0, 3.2, 0.8); ctx.fill();
          },
        },
        {
          offset: 100, float: true, bounce: 3.4, tilt: 0.06,
          draw: (ctx, _p, d, rrect) => {
            shadow(ctx, 8.5, d, 0.09);
            const g = ctx.createLinearGradient(-9, -17, 9, -3);
            g.addColorStop(0, '#FFFDF7'); g.addColorStop(1, '#EAE3D0');
            ctx.fillStyle = g; ctx.strokeStyle = d ? '#336345' : '#3C6B4E'; ctx.lineWidth = 0.95; ctx.lineJoin = 'round';
            ctx.beginPath(); ctx.moveTo(-8.8, -15); ctx.quadraticCurveTo(0, -17.6, 8.8, -15); ctx.lineTo(8.8, -3.4); ctx.quadraticCurveTo(0, -5.8, -8.8, -3.4); ctx.closePath(); ctx.fill(); ctx.stroke();
            ctx.fillStyle = '#7C3E24';
            ctx.beginPath(); rrect(ctx, -10.0, -15.4, 1.6, 12.4, 0.8); ctx.fill();
            ctx.beginPath(); rrect(ctx, 8.4, -15.4, 1.6, 12.4, 0.8); ctx.fill();
            ctx.fillStyle = 'rgba(20,22,24,0.16)';
            ctx.beginPath(); ctx.moveTo(-6.5, -7.8); ctx.quadraticCurveTo(-2.5, -13.6, 1.5, -7.8); ctx.quadraticCurveTo(4.2, -11.8, 6.8, -7.8); ctx.closePath(); ctx.fill();
            ctx.strokeStyle = 'rgba(20,22,24,0.45)'; ctx.lineWidth = 0.8; ctx.lineCap = 'round';
            ctx.beginPath(); ctx.moveTo(-6.5, -7.8); ctx.quadraticCurveTo(-2.5, -13.6, 1.5, -7.8); ctx.quadraticCurveTo(4.2, -11.8, 6.8, -7.8); ctx.stroke();
          },
        },
        {
          offset: 132, float: true, bounce: 2.6, tilt: 0.04,
          draw: (ctx, _p, d, rrect) => {
            shadow(ctx, 8.8, d, 0.09);
            const g = ctx.createLinearGradient(-9, -14.5, 9, -3);
            g.addColorStop(0, '#72B98D'); g.addColorStop(0.55, '#41805B'); g.addColorStop(1, '#265239');
            ctx.fillStyle = g; ctx.strokeStyle = d ? '#1A3A27' : '#234A32'; ctx.lineWidth = 0.95;
            ctx.beginPath(); rrect(ctx, -9.6, -14.2, 19.2, 10.8, 3.0); ctx.fill(); ctx.stroke();
            ctx.strokeStyle = 'rgba(209,250,229,0.5)'; ctx.lineWidth = 0.65;
            ctx.beginPath(); rrect(ctx, -8.2, -12.8, 16.4, 8.0, 2.0); ctx.stroke();
            ctx.fillStyle = '#121416';
            ctx.beginPath(); ctx.ellipse(-2.0, -8.8, 4.7, 2.8, 0, 0, Math.PI * 2); ctx.fill();
            ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 0.75; ctx.lineCap = 'round';
            ctx.beginPath(); ctx.arc(-2.4, -9.0, 2.4, Math.PI * 1.12, Math.PI * 1.75); ctx.stroke();
          },
        },
      ],
    });
  };
})();
