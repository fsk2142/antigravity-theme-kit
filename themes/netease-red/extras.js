/**
 * netease-red (音乐律动) 主题动效渲染器 · 基于 core/ambient.js v3.0.0
 *   - 氛围飘落：粗圆线条卡通风单八分音符 + 双连音符（半透填充不遮文字）
 *   - 输入框顶边巡游：迈步红金留声机 + 4 个蹦跳红金音符 + 队尾渐隐小步点
 */
;(() => {
  const reg = window.__ATK_EXTRAS_REGISTRY__ || (window.__ATK_EXTRAS_REGISTRY__ = {});
  reg['netease-red'] = (api) => {
    const engine = window.__ATK_AMBIENT_ENGINE__;
    if (!engine || typeof engine.mount !== 'function') return () => {};

    const shadow = (ctx, rx, d, alpha = 0.14) => {
      ctx.save();
      ctx.fillStyle = d ? `rgba(0,0,0,${(alpha * 2.2).toFixed(2)})` : `rgba(15,23,42,${alpha.toFixed(2)})`;
      ctx.beginPath(); ctx.ellipse(0, 1.3, rx, 1.8, 0, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    };
    const drawGemNote = (ctx, c1, c2, c3, stroke, dbl, sc, d) => {
      ctx.save(); ctx.scale(sc, sc);
      shadow(ctx, dbl ? 7.6 : 5.2, d, 0.11);
      const g = ctx.createLinearGradient(-6, -18, 8, -2);
      g.addColorStop(0, c1); g.addColorStop(0.55, c2); g.addColorStop(1, c3);
      ctx.fillStyle = g; ctx.strokeStyle = stroke; ctx.lineWidth = 0.9; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      const drawHead = (hx, hy, rx, ry) => {
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.ellipse(hx, hy, rx, ry, -0.32, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.72)';
        ctx.beginPath(); ctx.ellipse(hx - rx * 0.28, hy - ry * 0.28, rx * 0.34, ry * 0.22, -0.32, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 0.65;
        ctx.beginPath(); ctx.arc(hx + 0.5, hy + 0.4, ry * 0.65, 0.2, 1.4); ctx.stroke();
        ctx.strokeStyle = stroke; ctx.lineWidth = 0.9;
      };
      if (!dbl) {
        drawHead(-1.5, -5.2, 4.4, 3.2);
        ctx.strokeStyle = g; ctx.lineWidth = 2.0;
        ctx.beginPath(); ctx.moveTo(2.4, -6.0); ctx.lineTo(2.4, -18.5); ctx.bezierCurveTo(7.5, -17.5, 9.2, -14.2, 7.2, -11.2); ctx.stroke();
      } else {
        drawHead(-5.2, -4.8, 3.8, 2.8);
        drawHead(4.8, -6.4, 3.8, 2.8);
        ctx.strokeStyle = g; ctx.lineWidth = 1.9;
        ctx.beginPath(); ctx.moveTo(-1.8, -5.6); ctx.lineTo(-1.8, -16.8); ctx.lineTo(8.2, -18.8); ctx.lineTo(8.2, -7.2); ctx.stroke();
        ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 0.7;
        ctx.beginPath(); ctx.moveTo(-1.2, -15.4); ctx.lineTo(7.4, -17.1); ctx.stroke();
      }
      ctx.restore();
    };

    return engine.mount(api, {
      kind: 'music',
      baseAmbientCount: 22,
      resetAmbient: (n, w, h, randomY) => {
        const layer = Math.random() < 0.38 ? 0 : (Math.random() < 0.65 ? 1 : 2);
        n.layer = layer;
        n.x = 18 + Math.random() * Math.max(40, w - 36);
        n.y = randomY ? Math.random() * h : -22 - Math.random() * 36;
        n.vy = layer === 0 ? (0.26 + Math.random() * 0.24) : layer === 1 ? (0.48 + Math.random() * 0.38) : (0.70 + Math.random() * 0.40);
        n.vx = (Math.random() - 0.5) * 0.30;
        n.phase = Math.random() * Math.PI * 2;
        n.rot = (Math.random() - 0.5) * 0.45;
        n.vrot = (Math.random() - 0.5) * (layer === 2 ? 0.018 : 0.012);
        n.size = layer === 0 ? (0.55 + Math.random() * 0.35) : layer === 1 ? (0.72 + Math.random() * 0.28) : (0.82 + Math.random() * 0.26);
        n.alpha = layer === 0 ? (0.28 + Math.random() * 0.20) : layer === 1 ? (0.56 + Math.random() * 0.22) : (0.72 + Math.random() * 0.20);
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
            g.addColorStop(0, dark ? 'rgba(253,224,138,0.75)' : 'rgba(244,114,114,0.55)');
            g.addColorStop(1, 'rgba(236,65,65,0)');
            c.fillStyle = g; c.beginPath(); c.arc(0, 0, 8.5, 0, Math.PI * 2); c.fill();
          });
          const mid = mk(34, (c) => {
            const g = c.createLinearGradient(-6, -10, 8, 10);
            g.addColorStop(0, dark ? '#FF9494' : '#F45B5B');
            g.addColorStop(1, dark ? '#E03E3E' : '#C81E1E');
            c.fillStyle = g; c.strokeStyle = g; c.lineCap = 'round';
            c.beginPath(); c.ellipse(-2.8, 6.2, 4.2, 3.0, -0.35, 0, Math.PI * 2); c.fill();
            c.lineWidth = 2.0;
            c.beginPath(); c.moveTo(0.8, 5.4); c.lineTo(0.8, -8.6); c.quadraticCurveTo(6.6, -7.2, 6.0, -2.0); c.stroke();
            c.fillStyle = 'rgba(255,255,255,0.55)';
            c.beginPath(); c.ellipse(-4.0, 5.3, 1.3, 0.7, -0.35, 0, Math.PI * 2); c.fill();
          });
          const near = mk(38, (c) => {
            const g = c.createLinearGradient(-8, -10, 10, 10);
            g.addColorStop(0, '#FDE68A'); g.addColorStop(0.55, '#F59E0B'); g.addColorStop(1, '#EC4141');
            c.fillStyle = g; c.strokeStyle = g; c.lineCap = 'round'; c.lineJoin = 'round';
            c.beginPath(); c.ellipse(-5.5, 6.8, 3.8, 2.7, -0.3, 0, Math.PI * 2); c.fill();
            c.beginPath(); c.ellipse(4.5, 4.8, 3.8, 2.7, -0.3, 0, Math.PI * 2); c.fill();
            c.lineWidth = 1.9;
            c.beginPath(); c.moveTo(-2.2, 6.0); c.lineTo(-2.2, -7.2); c.lineTo(7.8, -9.2); c.lineTo(7.8, 4.0); c.stroke();
            c.fillStyle = 'rgba(255,255,255,0.6)';
            c.beginPath(); c.ellipse(-6.5, 6.0, 1.1, 0.6, -0.3, 0, Math.PI * 2); c.fill();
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
        const g = ctx.createRadialGradient(0, 0, 0.3, 0, 0, 2.8);
        g.addColorStop(0, d ? 'rgba(255,148,148,0.88)' : 'rgba(236,65,65,0.78)');
        g.addColorStop(1, 'rgba(236,65,65,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(0, 0, 2.8, 1.5, 0, 0, Math.PI * 2); ctx.fill();
      },
      parade: [
        {
          offset: 0, bounce: 2.6, tilt: 0.06,
          draw: (ctx, phase, d, rrect) => {
            const stride = Math.sin(phase) * 3.2;
            const ink = d ? '#4A1212' : '#6B1B1B';
            shadow(ctx, 11, d, 0.14);
            ctx.lineCap = 'round'; ctx.lineJoin = 'round';

            ctx.strokeStyle = ink; ctx.lineWidth = 1.7;
            ctx.beginPath(); ctx.moveTo(-4.5, -3); ctx.lineTo(-5.2 - stride, -0.5); ctx.moveTo(4.5, -3); ctx.lineTo(5.2 + stride, -0.5); ctx.stroke();
            ctx.fillStyle = '#B91C1C'; ctx.lineWidth = 0.9;
            ctx.beginPath(); ctx.ellipse(-4.6 - stride, -0.2, 2.3, 1.25, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
            ctx.beginPath(); ctx.ellipse(5.8 + stride, -0.2, 2.3, 1.25, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

            const bg = ctx.createLinearGradient(-10, -13, 10, -3);
            bg.addColorStop(0, '#F45858'); bg.addColorStop(0.5, '#D42222'); bg.addColorStop(1, '#991111');
            ctx.fillStyle = bg; ctx.strokeStyle = ink; ctx.lineWidth = 1.05;
            ctx.beginPath(); rrect(ctx, -11, -13, 22, 10, 3); ctx.fill(); ctx.stroke();

            ctx.fillStyle = 'rgba(255,255,255,0.22)';
            ctx.beginPath(); ctx.moveTo(-8, -12.5); ctx.lineTo(-2, -12.5); ctx.lineTo(-5, -3.5); ctx.lineTo(-9.5, -3.5); ctx.closePath(); ctx.fill();
            const gg = ctx.createLinearGradient(-7.5, -9, 7.5, -7);
            gg.addColorStop(0, '#FEF08A'); gg.addColorStop(0.5, '#F59E0B'); gg.addColorStop(1, '#FEF08A');
            ctx.fillStyle = gg; ctx.beginPath(); rrect(ctx, -7.6, -9.2, 15.2, 2.2, 1.1); ctx.fill();
            ctx.strokeStyle = '#E5A93C'; ctx.lineWidth = 1.2;
            ctx.beginPath(); ctx.moveTo(11, -8.2); ctx.lineTo(13.2, -8.2); ctx.lineTo(13.2, -6.2); ctx.stroke();

            ctx.fillStyle = '#1C1A22'; ctx.strokeStyle = ink; ctx.lineWidth = 0.95;
            ctx.beginPath(); ctx.ellipse(0, -14.0, 9.4, 2.8, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
            ctx.fillStyle = '#EC4141'; ctx.beginPath(); ctx.ellipse(0, -14.0, 2.8, 0.9, 0, 0, Math.PI * 2); ctx.fill();
            ctx.strokeStyle = 'rgba(255,255,255,0.42)'; ctx.lineWidth = 0.8;
            ctx.beginPath(); ctx.ellipse(0, -14.0, 6.4, 1.6, 0, Math.PI * 1.12, Math.PI * 1.82); ctx.stroke();

            ctx.strokeStyle = '#E5A93C'; ctx.lineWidth = 2.1;
            ctx.beginPath(); ctx.moveTo(-6, -15); ctx.bezierCurveTo(-9, -21, -6, -25, 0, -25); ctx.stroke();

            const hg = ctx.createLinearGradient(0, -25, 13, -31);
            hg.addColorStop(0, '#991B1B'); hg.addColorStop(0.5, '#EC4141'); hg.addColorStop(1, '#FF8A8A');
            ctx.fillStyle = hg; ctx.strokeStyle = ink; ctx.lineWidth = 1.0;
            ctx.beginPath(); ctx.moveTo(0, -25); ctx.lineTo(12.6, -32.2); ctx.quadraticCurveTo(15.2, -26, 11.4, -19.8); ctx.lineTo(5.8, -19.0); ctx.closePath(); ctx.fill(); ctx.stroke();
            const mg = ctx.createRadialGradient(11.4, -26.2, 0.6, 11.6, -25.8, 5.6);
            mg.addColorStop(0, '#FFFBEB'); mg.addColorStop(0.5, '#F5C451'); mg.addColorStop(1, '#B45309');
            ctx.fillStyle = mg;
            ctx.beginPath(); ctx.ellipse(11.6, -25.8, 2.6, 5.6, 0.32, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

            const sp = (Math.sin(phase * 1.5) + 1) * 0.5;
            ctx.fillStyle = `rgba(253,224,71,${(0.35 + sp * 0.55).toFixed(2)})`;
            ctx.beginPath(); ctx.arc(16.2 + sp * 2.5, -27.5 - sp * 2.0, 1.1, 0, Math.PI * 2); ctx.fill();
          },
        },
        { offset: 36, bounce: 4.5, tilt: 0.1, draw: (ctx, _p, d) => drawGemNote(ctx, '#FFA3A3', '#EC4141', '#991B1B', d ? '#4A1212' : '#7F1D1D', false, 1.0, d) },
        { offset: 68, bounce: 3.8, tilt: 0.08, draw: (ctx, _p, d) => drawGemNote(ctx, '#FEF3C7', '#F59E0B', '#B45309', d ? '#523005' : '#78350F', true, 0.96, d) },
        { offset: 100, bounce: 4.2, tilt: 0.1, draw: (ctx, _p, d) => drawGemNote(ctx, '#FECACA', '#F43F5E', '#BE123C', d ? '#4A1212' : '#7F1D1D', false, 0.92, d) },
        { offset: 130, bounce: 3.6, tilt: 0.08, draw: (ctx, _p, d) => drawGemNote(ctx, '#FEF08A', '#FB923C', '#C2410C', d ? '#523005' : '#78350F', true, 0.9, d) },
      ],
    });
  };
})();
