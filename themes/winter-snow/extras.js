/**
 * winter-snow (冬日飘雪) 主题动效渲染器 · 基于 core/ambient.js v3.0.0
 *   - 氛围飘落：粗圆线条卡通风雪花 + 萌系圆角冰块（半透填充不遮文字）
 *   - 输入框顶边巡游：爱斯基摩人 + 雪橇三傻（哈士奇、阿拉斯加、萨摩耶：灵动曲腿小跑 + 萨摩耶带轮廓蓬松大卷尾）+ 队尾雪地狗爪印
 */
;(() => {
  const reg = window.__ATK_EXTRAS_REGISTRY__ || (window.__ATK_EXTRAS_REGISTRY__ = {});
  reg['winter-snow'] = (api) => {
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
    const drawHeroDog = (ctx, phase, o, d) => {
      const stride = Math.sin(phase) * 2.5;
      const wag = Math.sin(phase * 1.8) * 1.8;
      ctx.save();
      if (o.scale && o.scale !== 1) ctx.scale(o.scale, o.scale);
      shadow(ctx, 9.8, d, 0.14);
      ctx.strokeStyle = o.stroke; ctx.lineWidth = 1.05; ctx.lineCap = 'round'; ctx.lineJoin = 'round';

      const tg = ctx.createLinearGradient(-16, -21, -7, -8);
      tg.addColorStop(0, o.tailTip || '#FFFFFF'); tg.addColorStop(0.55, o.coatLight); tg.addColorStop(1, o.coat);
      ctx.fillStyle = tg;
      ctx.beginPath();
      ctx.moveTo(-7.2, -9.5);
      ctx.bezierCurveTo(-15.5, -10.5 + wag * 0.4, -17.2, -21.5 + wag, -9.8, -20.2 + wag * 0.6);
      ctx.bezierCurveTo(-5.8, -19.2 + wag * 0.4, -5.8, -13.2, -7.2, -9.5);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 0.75;
      ctx.beginPath(); ctx.moveTo(-13.2, -16.8 + wag * 0.6); ctx.quadraticCurveTo(-11.8, -19.2 + wag * 0.6, -9.2, -18.5 + wag * 0.4); ctx.stroke();

      ctx.strokeStyle = o.stroke; ctx.lineWidth = 1.05;
      ctx.fillStyle = o.coat;
      ctx.beginPath(); ctx.ellipse(-5.5 - stride * 0.5, -3.4, 2.3, 2.4, 0.15, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath(); ctx.ellipse(-5.2 - stride * 0.5, -1.7, 2.2, 1.35, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

      const bg = ctx.createLinearGradient(-2, -15, 0, -3);
      bg.addColorStop(0, o.coatLight); bg.addColorStop(0.58, o.coat); bg.addColorStop(1, o.coatDark || o.coat);
      ctx.fillStyle = bg;
      ctx.beginPath(); ctx.ellipse(-1.0, -8.8, 8.4, 5.6, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = o.belly || '#FFFFFF';
      ctx.beginPath(); ctx.ellipse(1.2, -6.5, 5.6, 3.1, -0.06, 0, Math.PI * 2); ctx.fill();
      if (o.fluffChest) {
        ctx.beginPath();
        ctx.arc(5.4, -8.4, 2.2, 0, Math.PI * 2);
        ctx.arc(6.6, -6.8, 1.9, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = 'rgba(255,255,255,0.52)'; ctx.lineWidth = 0.85;
      ctx.beginPath(); ctx.arc(-1.8, -9.6, 4.9, Math.PI * 1.15, Math.PI * 1.72); ctx.stroke();

      ctx.strokeStyle = o.stroke; ctx.lineWidth = 1.05;
      ctx.fillStyle = o.belly || '#FFFFFF';
      ctx.beginPath(); ctx.ellipse(4.4 + stride * 0.5, -2.0, 2.3, 1.55, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

      if (o.collar) {
        ctx.strokeStyle = o.collar; ctx.lineWidth = 1.9;
        ctx.beginPath(); ctx.moveTo(2.4, -11.4); ctx.quadraticCurveTo(5.6, -9.4, 8.2, -10.8); ctx.stroke();
        if (o.bell) {
          ctx.fillStyle = '#FDE047'; ctx.strokeStyle = '#B45309'; ctx.lineWidth = 0.65;
          ctx.beginPath(); ctx.arc(6.2, -9.2, 1.45, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
          ctx.fillStyle = '#FFFFFF'; ctx.beginPath(); ctx.arc(5.8, -9.6, 0.45, 0, Math.PI * 2); ctx.fill();
        }
      }

      const earBob = Math.sin(phase) * 0.6;
      ctx.strokeStyle = o.stroke; ctx.lineWidth = 1.05;
      ctx.fillStyle = o.coat;
      ctx.beginPath(); ctx.moveTo(3.5, -18.2); ctx.lineTo(2.0, -23.6 + earBob); ctx.lineTo(6.6, -19.8); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = o.coatLight;
      ctx.beginPath(); ctx.moveTo(7.4, -18.8); ctx.lineTo(9.8, -23.8 - earBob * 0.5); ctx.lineTo(10.8, -18.2); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(249,168,212,0.75)';
      ctx.beginPath(); ctx.moveTo(8.1, -19.2); ctx.lineTo(9.5, -22.2 - earBob * 0.5); ctx.lineTo(10.0, -18.9); ctx.closePath(); ctx.fill();

      const hg = ctx.createRadialGradient(6.0, -17.0, 1.0, 7.2, -14.8, 6.2);
      hg.addColorStop(0, o.coatLight); hg.addColorStop(0.75, o.coat); hg.addColorStop(1, o.coatDark || o.coat);
      ctx.fillStyle = hg;
      ctx.beginPath(); ctx.arc(7.2, -14.8, 5.3, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

      if (o.belly) {
        ctx.fillStyle = o.belly;
        ctx.beginPath(); ctx.ellipse(9.2, -13.2, 3.4, 2.7, 0, 0, Math.PI * 2); ctx.fill();
      }
      if (o.huskyFlame) {
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.moveTo(7.4, -18.8); ctx.lineTo(8.5, -15.8); ctx.lineTo(9.4, -18.4); ctx.lineTo(10.3, -16.4); ctx.lineTo(9.6, -14.6); ctx.lineTo(7.0, -15.2);
        ctx.closePath(); ctx.fill();
      }

      blush(ctx, 7.7, -12.5, 1.45, 0.78);
      if (o.happyEye) {
        ctx.strokeStyle = o.stroke; ctx.lineWidth = 1.25;
        ctx.beginPath(); ctx.arc(8.9, -14.9, 1.35, Math.PI * 1.12, Math.PI * 1.88); ctx.stroke();
      } else {
        sparkleEye(ctx, 8.9, -15.4, 1.25, '#1E293B', o.iris);
      }
      if (o.tongue) {
        ctx.fillStyle = '#FB7185'; ctx.strokeStyle = '#BE123C'; ctx.lineWidth = 0.55;
        ctx.beginPath(); ctx.ellipse(11.3, -11.9, 1.0, 1.25, 0.15, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }
      ctx.fillStyle = '#1E293B';
      ctx.beginPath(); ctx.ellipse(12.3, -13.8, 1.1, 0.82, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.65)';
      ctx.beginPath(); ctx.arc(12.0, -14.1, 0.32, 0, Math.PI * 2); ctx.fill();
      if (o.smile) {
        ctx.strokeStyle = o.stroke; ctx.lineWidth = 0.85;
        ctx.beginPath(); ctx.arc(10.5, -12.9, 1.4, 0.15, Math.PI * 0.85); ctx.stroke();
      }
      ctx.restore();
    };

    return engine.mount(api, {
      kind: 'winter',
      baseAmbientCount: 22,
      resetAmbient: (n, w, h, randomY) => {
        const layer = Math.random() < 0.38 ? 0 : (Math.random() < 0.65 ? 1 : 2);
        n.layer = layer;
        n.x = 18 + Math.random() * Math.max(40, w - 36);
        n.y = randomY ? Math.random() * h : -22 - Math.random() * 36;
        n.vy = layer === 0 ? (0.24 + Math.random() * 0.24) : layer === 1 ? (0.46 + Math.random() * 0.36) : (0.68 + Math.random() * 0.40);
        n.vx = (Math.random() - 0.5) * 0.28;
        n.phase = Math.random() * Math.PI * 2;
        n.rot = Math.random() * Math.PI * 2;
        n.vrot = (Math.random() - 0.5) * (layer === 2 ? 0.020 : 0.013);
        n.size = layer === 0 ? (0.55 + Math.random() * 0.35) : layer === 1 ? (0.70 + Math.random() * 0.28) : (0.82 + Math.random() * 0.26);
        n.alpha = layer === 0 ? (0.28 + Math.random() * 0.20) : layer === 1 ? (0.54 + Math.random() * 0.22) : (0.72 + Math.random() * 0.20);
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
            g.addColorStop(0, dark ? 'rgba(224,242,254,0.85)' : 'rgba(135,190,248,0.65)');
            g.addColorStop(0.5, dark ? 'rgba(147,197,253,0.35)' : 'rgba(186,220,254,0.28)');
            g.addColorStop(1, 'rgba(147,197,253,0)');
            c.fillStyle = g; c.beginPath(); c.arc(0, 0, 8.5, 0, Math.PI * 2); c.fill();
          });
          const mid = mk(36, (c) => {
            const col = dark ? '#CBE7FF' : '#589BE8';
            const g = c.createRadialGradient(0, 0, 1, 0, 0, 13);
            g.addColorStop(0, dark ? 'rgba(255,255,255,0.42)' : 'rgba(191,222,254,0.42)');
            g.addColorStop(1, 'rgba(147,197,253,0)');
            c.fillStyle = g; c.beginPath(); c.arc(0, 0, 13, 0, Math.PI * 2); c.fill();
            c.strokeStyle = col; c.lineCap = 'round';
            for (let i = 0; i < 6; i += 1) {
              c.save(); c.rotate(i * Math.PI / 3);
              c.lineWidth = 1.25; c.beginPath(); c.moveTo(0, 0); c.lineTo(0, -11.5); c.stroke();
              c.lineWidth = 0.95;
              c.beginPath(); c.moveTo(-2.6, -6.2); c.lineTo(0, -8.4); c.lineTo(2.6, -6.2); c.stroke();
              c.beginPath(); c.moveTo(-1.8, -9.2); c.lineTo(0, -10.8); c.lineTo(1.8, -9.2); c.stroke();
              c.restore();
            }
            c.fillStyle = '#FFFFFF'; c.beginPath(); c.arc(0, 0, 2.0, 0, Math.PI * 2); c.fill();
          });
          const near = mk(40, (c) => {
            const col = dark ? '#E0F2FE' : '#3B82F6';
            const g = c.createRadialGradient(0, 0, 1, 0, 0, 16);
            g.addColorStop(0, dark ? 'rgba(255,255,255,0.55)' : 'rgba(147,197,253,0.45)');
            g.addColorStop(1, 'rgba(147,197,253,0)');
            c.fillStyle = g; c.beginPath(); c.arc(0, 0, 16, 0, Math.PI * 2); c.fill();
            c.strokeStyle = col; c.lineCap = 'round';
            for (let i = 0; i < 6; i += 1) {
              c.save(); c.rotate(i * Math.PI / 3);
              c.lineWidth = 1.35; c.beginPath(); c.moveTo(0, 0); c.lineTo(0, -13.5); c.stroke();
              c.lineWidth = 1.0;
              c.beginPath(); c.moveTo(-3.2, -5.5); c.lineTo(0, -8.2); c.lineTo(3.2, -5.5); c.stroke();
              c.beginPath(); c.moveTo(-2.4, -9.5); c.lineTo(0, -11.6); c.lineTo(2.4, -9.5); c.stroke();
              c.restore();
            }
            c.fillStyle = '#FFFFFF'; c.strokeStyle = col; c.lineWidth = 0.9;
            c.beginPath(); c.arc(0, 0, 2.6, 0, Math.PI * 2); c.fill(); c.stroke();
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
        ctx.fillStyle = d ? 'rgba(147,197,253,0.75)' : 'rgba(96,165,250,0.65)';
        ctx.beginPath(); ctx.arc(0, 0, 1.5, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(2.6, -1.4, 0.85, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(3.2, 0.1, 0.85, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(2.3, 1.5, 0.85, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.82)';
        ctx.beginPath(); ctx.arc(-0.4, -0.4, 0.55, 0, Math.PI * 2); ctx.fill();
      },
      parade: [
        {
          offset: 0, bounce: 2.5, tilt: 0.05,
          draw: (ctx, phase, d, rrect) => {
            const stride = Math.sin(phase) * 2.4;
            const sway = Math.sin(phase * 1.4) * 1.9;
            const ink = d ? '#1E3A5F' : '#254E7A';
            shadow(ctx, 9.8, d, 0.15);
            ctx.strokeStyle = ink; ctx.lineWidth = 1.05; ctx.lineCap = 'round'; ctx.lineJoin = 'round';

            const bg = ctx.createLinearGradient(0, -4, 0, 0);
            bg.addColorStop(0, '#A8744F'); bg.addColorStop(1, '#6B4226');
            ctx.fillStyle = bg;
            ctx.beginPath(); ctx.ellipse(-4 - stride * 0.5, -1.9, 3.2, 1.85, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
            ctx.beginPath(); ctx.ellipse(4 + stride * 0.5, -1.9, 3.2, 1.85, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

            const cg = ctx.createLinearGradient(-8, -19, 8, -4);
            cg.addColorStop(0, '#BAE6FD'); cg.addColorStop(0.45, '#5BA0E8'); cg.addColorStop(1, '#2563EB');
            ctx.fillStyle = cg;
            ctx.beginPath(); ctx.moveTo(-9.2, -4.6); ctx.quadraticCurveTo(-8.4, -12, -6.8, -18.5); ctx.lineTo(6.8, -18.5); ctx.quadraticCurveTo(8.4, -12, 9.2, -4.6); ctx.closePath(); ctx.fill(); ctx.stroke();

            ctx.strokeStyle = 'rgba(255,255,255,0.68)'; ctx.lineWidth = 0.7;
            ctx.beginPath();
            for (let dx = -6; dx <= 6; dx += 4) {
              ctx.moveTo(dx, -10.8); ctx.lineTo(dx + 1.5, -9.2); ctx.lineTo(dx, -7.6); ctx.lineTo(dx - 1.5, -9.2); ctx.closePath();
            }
            ctx.stroke();

            ctx.fillStyle = '#F8FBFF'; ctx.strokeStyle = ink; ctx.lineWidth = 0.95;
            ctx.beginPath();
            for (let dx = -7.8; dx <= 7.8; dx += 3.9) ctx.arc(dx, -5.6, 2.2, 0, Math.PI * 2);
            ctx.fill(); ctx.stroke();
            ctx.fillStyle = '#FFFFFF';
            ctx.beginPath(); rrect(ctx, -8.8, -7.0, 17.6, 2.6, 1.3); ctx.fill();

            ctx.fillStyle = '#F8FBFF'; ctx.strokeStyle = ink; ctx.lineWidth = 0.9;
            ctx.beginPath(); ctx.arc(6.6 + stride * 0.25, -12.6, 2.2, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

            const sg = ctx.createLinearGradient(-13, -17, -2, -13);
            sg.addColorStop(0, '#F87171'); sg.addColorStop(1, '#DC2626');
            ctx.fillStyle = sg; ctx.strokeStyle = '#991B1B'; ctx.lineWidth = 0.8;
            ctx.beginPath(); ctx.moveTo(-3.6, -17.8); ctx.quadraticCurveTo(-9.5, -17.0 + sway, -13.0, -14.2 + sway); ctx.lineTo(-11.2, -12.4 + sway); ctx.quadraticCurveTo(-8.0, -14.8 + sway, -2.8, -15.8); ctx.closePath(); ctx.fill(); ctx.stroke();
            ctx.strokeStyle = '#FDE047'; ctx.lineWidth = 0.85;
            ctx.beginPath(); ctx.moveTo(-12.2, -13.4 + sway); ctx.lineTo(-14.2, -12.4 + sway); ctx.moveTo(-11.6, -12.7 + sway); ctx.lineTo(-13.4, -11.4 + sway); ctx.stroke();

            ctx.strokeStyle = ink; ctx.lineWidth = 1.05;
            const hg = ctx.createRadialGradient(-2, -26.8, 1.5, 0, -24, 8.2);
            hg.addColorStop(0, '#E0F2FE'); hg.addColorStop(0.5, '#60A5FA'); hg.addColorStop(1, '#2563EB');
            ctx.fillStyle = hg;
            ctx.beginPath(); ctx.arc(0, -24, 7.6, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
            ctx.fillStyle = '#FFFFFF'; ctx.strokeStyle = '#93C5FD'; ctx.lineWidth = 0.7;
            for (let a = 0; a < 10; a++) {
              const ang = a * Math.PI * 2 / 10;
              ctx.beginPath(); ctx.arc(1.2 + Math.cos(ang) * 5.0, -24 + Math.sin(ang) * 5.0, 1.55, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
            }
            ctx.fillStyle = '#FFFFFF';
            ctx.beginPath(); ctx.arc(1.2, -24, 4.9, 0, Math.PI * 2); ctx.fill();
            const fg = ctx.createRadialGradient(1.2, -25.2, 0.8, 1.8, -24, 4.4);
            fg.addColorStop(0, '#FFF5EC'); fg.addColorStop(1, '#F9CCA8');
            ctx.fillStyle = fg;
            ctx.beginPath(); ctx.arc(1.8, -24, 4.2, 0, Math.PI * 2); ctx.fill();
            blush(ctx, 2.3, -22.5, 1.35, 0.72);
            sparkleEye(ctx, 3.4, -24.6, 1.1, '#1E293B');

            const breath = (Math.sin(phase * 0.45) + 1) * 0.5;
            if (breath > 0.55) {
              const ba = (breath - 0.55) * 1.4;
              ctx.fillStyle = `rgba(224,242,254,${(ba * 0.65).toFixed(2)})`;
              ctx.beginPath(); ctx.arc(8.4 + ba * 3.5, -23.0 - ba * 2.2, 1.2 + ba * 0.9, 0, Math.PI * 2); ctx.fill();
              ctx.beginPath(); ctx.arc(10.0 + ba * 4.5, -24.2 - ba * 3.0, 0.8 + ba * 0.6, 0, Math.PI * 2); ctx.fill();
            }
          },
        },
        {
          offset: 40, bounce: 3.0, tilt: 0.05,
          draw: (ctx, ph, d) => drawHeroDog(ctx, ph, { coat: '#475569', coatLight: '#94A3B8', coatDark: '#334155', belly: '#F8FAFC', tailTip: '#F8FAFC', stroke: d ? '#1E293B' : '#334155', iris: '#38BDF8', huskyFlame: true, tongue: true, collar: '#EF4444', scale: 0.96 }, d),
        },
        {
          offset: 78, bounce: 2.8, tilt: 0.04,
          draw: (ctx, ph, d) => drawHeroDog(ctx, ph + 0.9, { coat: '#786052', coatLight: '#B8A090', coatDark: '#574236', belly: '#FAF6F0', tailTip: '#FAF6F0', stroke: d ? '#2E231D' : '#4A3930', iris: '#92400E', fluffChest: true, happyEye: true, collar: '#3B82F6', scale: 1.03 }, d),
        },
        {
          offset: 118, bounce: 3.2, tilt: 0.06,
          draw: (ctx, ph, d) => drawHeroDog(ctx, ph + 1.8, { coat: '#E6EFF8', coatLight: '#FFFFFF', coatDark: '#CFE0F2', tailTip: '#FFFFFF', belly: '#FFFFFF', stroke: d ? '#6EA2D6' : '#648AB3', fluffChest: true, happyEye: true, tongue: true, smile: true, collar: '#F59E0B', bell: true, scale: 0.98 }, d),
        },
      ],
    });
  };
})();
