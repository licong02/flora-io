/* =========================================================
   花游 · Flora.io — 渲染层
   ========================================================= */
window.F = window.F || {};

F.MOB_LOOK = {
  ant:       { c:'#8d6e4b', c2:'#5d4630', s:'tri' },
  ladybug:   { c:'#e8483d', c2:'#1a1a1a', s:'dot' },
  bee:       { c:'#ffc93c', c2:'#2b2b2b', s:'bee' },
  hopper:    { c:'#7bd66b', c2:'#3d7a33', s:'lean' },
  butterfly: { c:'#c86bff', c2:'#7d4dcc', s:'wing' },
  mole:      { c:'#6b5a4a', c2:'#3d3229', s:'round' },
  queenbee:  { c:'#ffb340', c2:'#7a4a00', s:'boss' },
  beetle:    { c:'#3f6b8f', c2:'#1f3547', s:'shell' },
  hornet:    { c:'#ffd93c', c2:'#8a1e1e', s:'bee' },
  spider:    { c:'#4a3a5c', c2:'#241a2e', s:'legs' },
  moth:      { c:'#b9a9d6', c2:'#6a5a86', s:'wing' },
  centipede: { c:'#c0503f', c2:'#5e2418', s:'seg' },
  treant:    { c:'#4b7a4a', c2:'#24401f', s:'tree' },
  centiking: { c:'#e0633f', c2:'#5e2418', s:'boss' },
  frog:      { c:'#6fc46f', c2:'#2e6b2e', s:'frog' },
  strider:   { c:'#7fd4e8', c2:'#2e6b7a', s:'lean' },
  leech:     { c:'#a83a5a', c2:'#5a1a2e', s:'worm' },
  dragonfly: { c:'#4ad6d6', c2:'#1a6b6b', s:'wing' },
  mantis:    { c:'#7ac46f', c2:'#2e5c29', s:'scythe' },
  giantfrog: { c:'#3a8a5a', c2:'#123a22', s:'boss' },
  scorpion:  { c:'#c9a15a', c2:'#6b4a1e', s:'tail' },
  rollbeetle:{ c:'#8a7b5a', c2:'#3d3527', s:'shell' },
  snake:     { c:'#b8a04a', c2:'#5e4a12', s:'snake' },
  vulture:   { c:'#6b5a5a', c2:'#2e2424', s:'wing' },
  antlion:   { c:'#a07b4a', c2:'#4a3418', s:'trap' },
  sandworm:  { c:'#d9b26a', c2:'#6b4a1e', s:'boss' },
  vine:      { c:'#3a7a4a', c2:'#123a1e', s:'tree' },
  guard:     { c:'#c86bff', c2:'#4a1e6b', s:'round' },
  prisma:    { c:'#ff6bd6', c2:'#7a1e6b', s:'wing' },
  carnivore: { c:'#d63d6b', c2:'#5a0e29', s:'trap' },
  worldbloom:{ c:'#ffffff', c2:'#9d6bff', s:'boss' }
};

F.Render = {
  clear(g) {
    const { ctx, W, H } = g;
    const grd = ctx.createLinearGradient(0, 0, 0, H);
    grd.addColorStop(0, '#111c18');
    grd.addColorStop(1, '#0b1210');
    ctx.fillStyle = grd;
    ctx.fillRect(0, 0, W, H);
  },

  world(g) {
    const { ctx, cam } = g;
    for (const r of F.REGIONS) {
      const tl = cam.worldToScreen(r.x, r.y);
      const br = cam.worldToScreen(r.x + r.w, r.y + r.h);
      // 区域底色
      ctx.fillStyle = r.safe ? '#20301f' : r.bg;
      ctx.globalAlpha = 0.55;
      ctx.fillRect(tl.x, tl.y, br.x - tl.x, br.y - tl.y);
      ctx.globalAlpha = 1;

      // 网格
      ctx.strokeStyle = 'rgba(255,255,255,0.035)';
      ctx.lineWidth = 1;
      const step = 100 * cam.zoom;
      ctx.beginPath();
      for (let x = tl.x; x < br.x; x += step) { ctx.moveTo(x, tl.y); ctx.lineTo(x, br.y); }
      for (let y = tl.y; y < br.y; y += step) { ctx.moveTo(tl.x, y); ctx.lineTo(br.x, y); }
      ctx.stroke();

      // 边界
      ctx.strokeStyle = r.safe ? 'rgba(120,230,140,0.5)' : 'rgba(255,255,255,0.12)';
      ctx.lineWidth = 2;
      ctx.strokeRect(tl.x, tl.y, br.x - tl.x, br.y - tl.y);

      // 区域名
      ctx.fillStyle = 'rgba(255,255,255,0.24)';
      ctx.font = '700 12px -apple-system,"PingFang SC",sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(r.n, (tl.x + br.x) / 2, tl.y + 26);
      ctx.textAlign = 'left';
    }
  },

  /* 环境装饰：按区域类型分批绘制，每帧最多 6 次样式切换 */
  decor(g) {
    if (!g.decor || !g.decor.length) return;
    const { ctx, cam } = g;
    const bucket = {};
    for (const d of g.decor) {
      if (!cam.visible(d.x, d.y, 16)) continue;
      (bucket[d.t] || (bucket[d.t] = [])).push(d);
    }
    for (const t in bucket) {
      const list = bucket[t];
      const s = cam.zoom;
      if (t === 'meadow') {
        ctx.strokeStyle = 'rgba(126,239,109,0.085)';
        ctx.lineWidth = 1.4 * s;
        ctx.beginPath();
        for (const d of list) {
          const w = cam.worldToScreen(d.x, d.y);
          const len = d.r * 2.6 * s;
          ctx.moveTo(w.x, w.y);
          ctx.lineTo(w.x + Math.cos(d.a) * len * 0.3, w.y - len);
        }
        ctx.stroke();
      } else if (t === 'forest') {
        // 树影用小圆点，别做成会被误认成生物的大圆
        ctx.fillStyle = 'rgba(46,104,70,0.10)';
        for (const d of list) {
          const w = cam.worldToScreen(d.x, d.y);
          ctx.beginPath(); ctx.arc(w.x, w.y, d.r * 0.9 * s, 0, 6.28); ctx.fill();
        }
      } else if (t === 'wetland') {
        ctx.fillStyle = 'rgba(120,200,225,0.05)';
        for (const d of list) {
          const w = cam.worldToScreen(d.x, d.y);
          ctx.beginPath();
          ctx.ellipse(w.x, w.y, d.r * 2.2 * s, d.r * 0.85 * s, d.a, 0, 6.28);
          ctx.fill();
        }
      } else if (t === 'desert') {
        ctx.fillStyle = 'rgba(214,180,120,0.075)';
        for (const d of list) {
          const w = cam.worldToScreen(d.x, d.y);
          ctx.beginPath(); ctx.arc(w.x, w.y, d.r * 0.9 * s, 0, 6.28); ctx.fill();
        }
      } else if (t === 'core') {
        for (const d of list) {
          const w = cam.worldToScreen(d.x, d.y);
          const R = d.r * 1.1 * s;
          ctx.fillStyle = `rgba(255,150,255,${0.04 + d.s * 0.06})`;
          ctx.beginPath(); ctx.arc(w.x, w.y, R, 0, 6.28); ctx.fill();
        }
      } else {
        ctx.fillStyle = 'rgba(180,220,180,0.07)';
        for (const d of list) {
          const w = cam.worldToScreen(d.x, d.y);
          ctx.fillRect(w.x, w.y, d.r * 1.4 * s, d.r * 1.4 * s);
        }
      }
    }
  },

  hazards(g) {
    const { ctx, cam } = g;
    for (const h of g.hazards) {
      if (h.global) continue;
      const s = cam.worldToScreen(h.x, h.y);
      if (h.type === 'web') {
        ctx.strokeStyle = 'rgba(220,220,255,0.35)';
        ctx.lineWidth = 1;
        for (let i = 0; i < 8; i++) {
          const a = i / 8 * 6.28;
          ctx.beginPath();
          ctx.moveTo(s.x, s.y);
          ctx.lineTo(s.x + Math.cos(a) * h.r, s.y + Math.sin(a) * h.r);
          ctx.stroke();
        }
        ctx.beginPath(); ctx.arc(s.x, s.y, h.r, 0, 6.28); ctx.stroke();
      } else if (h.type === 'trap') {
        ctx.fillStyle = 'rgba(200,160,90,0.18)';
        ctx.beginPath(); ctx.arc(s.x, s.y, h.r, 0, 6.28); ctx.fill();
        ctx.strokeStyle = 'rgba(200,160,90,0.5)';
        ctx.stroke();
      } else if (h.type === 'spore' || h.type === 'rain') {
        const k = Math.min(1, h.t / (h.delay || 1));
        ctx.strokeStyle = h.type === 'rain' ? 'rgba(255,107,168,0.7)' : 'rgba(99,230,168,0.7)';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(s.x, s.y, h.r * k, 0, 6.28); ctx.stroke();
        ctx.fillStyle = h.type === 'rain' ? 'rgba(255,107,168,0.16)' : 'rgba(99,230,168,0.16)';
        ctx.fill();
      } else if (h.type === 'wave') {
        const k = h.t / h.life;
        ctx.strokeStyle = `rgba(94,231,255,${0.8 * (1 - k)})`;
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(s.x, s.y, h.r * k, 0, 6.28); ctx.stroke();
      }
    }
  },

  pickups(g) {
    const { ctx, cam } = g;
    for (const pk of g.pickups) {
      if (!cam.visible(pk.x, pk.y, 60)) continue;
      const s = cam.worldToScreen(pk.x, pk.y);
      const col = F.RARITY[pk.rarity].c;
      const bob = Math.sin(pk.t) * 3;
      F.Draw.glow(ctx, s.x, s.y + bob, 18, col, 0.45);
      ctx.save();
      ctx.translate(s.x, s.y + bob);
      ctx.rotate(pk.t * 0.6);
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.ellipse(0, 0, 8, 4.5, 0, 0, 6.28);
      ctx.fill();
      ctx.restore();
      if (pk.protect > 0) {
        ctx.strokeStyle = 'rgba(255,255,255,0.25)';
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.arc(s.x, s.y + bob, 13, 0, 6.28); ctx.stroke();
      }
    }
  },

  mobs(g) {
    const { ctx, cam } = g;
    for (const m of g.mobs) {
      if (!cam.visible(m.x, m.y, 120)) continue;
      const s = cam.worldToScreen(m.x, m.y);
      const look = F.MOB_LOOK[m.id] || { c: '#999', c2: '#444', s: 'round' };
      const R = m.r * cam.zoom;
      const flash = m.hitFlash > 0;

      // 影子
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.beginPath();
      ctx.ellipse(s.x, s.y + R * 0.85, R * 0.85, R * 0.3, 0, 0, 6.28);
      ctx.fill();

      ctx.save();
      ctx.translate(s.x, s.y - (m.hop || 0));

      // 分节身体
      if (m.segments.length) {
        for (let i = m.segments.length - 1; i >= 0; i--) {
          const sg = m.segments[i];
          const ss = cam.worldToScreen(sg.x, sg.y);
          ctx.fillStyle = i % 2 ? look.c2 : look.c;
          ctx.beginPath();
          ctx.arc(ss.x, ss.y, R * (0.8 - i * 0.035), 0, 6.28);
          ctx.fill();
        }
      }

      ctx.fillStyle = flash ? '#fff' : look.c;
      this.shape(ctx, look.s, R, m, look);
      ctx.restore();

      // 血条
      if (m.hp < m.maxHp) {
        const w = Math.max(20, R * 2.2);
        const hp = Math.max(0, m.hp / m.maxHp);
        ctx.fillStyle = 'rgba(0,0,0,0.5)';
        ctx.fillRect(s.x - w / 2, s.y - R - 12, w, 4);
        ctx.fillStyle = m.boss ? '#ff5f7e' : hp > 0.5 ? '#63e6a8' : hp > 0.25 ? '#ffd166' : '#ff5f7e';
        ctx.fillRect(s.x - w / 2, s.y - R - 12, w * hp, 4);
      }
      if (m.boss) {
        ctx.fillStyle = 'rgba(255,255,255,0.8)';
        ctx.font = '700 11px -apple-system,"PingFang SC",sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(m.name, s.x, s.y - R - 18);
        ctx.textAlign = 'left';
      }
      if (m.poisonT > 0) {
        ctx.fillStyle = 'rgba(157,255,107,0.85)';
        ctx.beginPath(); ctx.arc(s.x + R * 0.7, s.y - R * 0.7, 3, 0, 6.28); ctx.fill();
      }
    }
  },

  shape(ctx, kind, R, m, look) {
    const t = performance.now() / 1000;
    switch (kind) {
      case 'dot':
        ctx.beginPath(); ctx.arc(0, 0, R, 0, 6.28); ctx.fill();
        ctx.fillStyle = look.c2;
        for (let i = 0; i < 4; i++) {
          const a = i / 4 * 6.28 + 0.4;
          ctx.beginPath(); ctx.arc(Math.cos(a) * R * 0.45, Math.sin(a) * R * 0.45, R * 0.2, 0, 6.28); ctx.fill();
        }
        break;
      case 'bee':
        ctx.beginPath(); ctx.ellipse(0, 0, R * 1.05, R * 0.8, 0, 0, 6.28); ctx.fill();
        ctx.fillStyle = look.c2;
        for (let i = -1; i <= 1; i++) ctx.fillRect(i * R * 0.42 - R * 0.09, -R * 0.72, R * 0.18, R * 1.44);
        break;
      case 'tri':
        ctx.beginPath();
        ctx.moveTo(R, 0); ctx.lineTo(-R * 0.75, R * 0.8); ctx.lineTo(-R * 0.75, -R * 0.8);
        ctx.closePath(); ctx.fill();
        break;
      case 'lean':
        ctx.beginPath(); ctx.ellipse(0, 0, R * 1.25, R * 0.62, 0, 0, 6.28); ctx.fill();
        break;
      case 'wing':
        ctx.beginPath(); ctx.ellipse(-R * 0.55, 0, R * 0.75, R * 1.05, -0.4 + Math.sin(t * 9) * 0.2, 0, 6.28); ctx.fill();
        ctx.beginPath(); ctx.ellipse(R * 0.55, 0, R * 0.75, R * 1.05, 0.4 - Math.sin(t * 9) * 0.2, 0, 6.28); ctx.fill();
        ctx.fillStyle = look.c2;
        ctx.beginPath(); ctx.ellipse(0, 0, R * 0.22, R * 0.7, 0, 0, 6.28); ctx.fill();
        break;
      case 'shell':
        ctx.beginPath(); ctx.ellipse(0, 0, R * 1.1, R * 0.9, 0, 0, 6.28); ctx.fill();
        ctx.strokeStyle = look.c2; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(0, -R * 0.9); ctx.lineTo(0, R * 0.9); ctx.stroke();
        break;
      case 'legs':
        ctx.strokeStyle = look.c2; ctx.lineWidth = 2;
        for (let i = 0; i < 4; i++) {
          const y = -R * 0.6 + i * R * 0.4;
          ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(-R * 1.6, y - R * 0.25); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(R * 1.6, y - R * 0.25); ctx.stroke();
        }
        ctx.fillStyle = look.c;
        ctx.beginPath(); ctx.arc(0, 0, R, 0, 6.28); ctx.fill();
        break;
      case 'seg':
        ctx.beginPath(); ctx.arc(0, 0, R, 0, 6.28); ctx.fill();
        break;
      case 'tree':
        ctx.fillStyle = look.c2;
        ctx.beginPath(); ctx.arc(0, 0, R * 1.25, 0, 6.28); ctx.fill();
        ctx.fillStyle = look.c;
        ctx.beginPath(); ctx.arc(0, 0, R * 0.9, 0, 6.28); ctx.fill();
        itLeaf(ctx, R, look);
        break;
      case 'frog':
        ctx.beginPath(); ctx.ellipse(0, 0, R * 1.15, R * 0.95, 0, 0, 6.28); ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.beginPath(); ctx.arc(-R * 0.45, -R * 0.5, R * 0.24, 0, 6.28); ctx.fill();
        ctx.beginPath(); ctx.arc(R * 0.45, -R * 0.5, R * 0.24, 0, 6.28); ctx.fill();
        ctx.fillStyle = '#111';
        ctx.beginPath(); ctx.arc(-R * 0.45, -R * 0.5, R * 0.11, 0, 6.28); ctx.fill();
        ctx.beginPath(); ctx.arc(R * 0.45, -R * 0.5, R * 0.11, 0, 6.28); ctx.fill();
        break;
      case 'worm':
        ctx.beginPath(); ctx.ellipse(0, 0, R * 1.3, R * 0.7, 0, 0, 6.28); ctx.fill();
        break;
      case 'scythe':
        ctx.beginPath(); ctx.ellipse(0, 0, R * 0.7, R * 1.1, 0, 0, 6.28); ctx.fill();
        ctx.strokeStyle = look.c2; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(R * 0.5, -R * 0.4); ctx.lineTo(R * 1.7, -R * 0.9); ctx.stroke();
        break;
      case 'tail':
        ctx.beginPath(); ctx.ellipse(0, 0, R * 1.1, R * 0.85, 0, 0, 6.28); ctx.fill();
        ctx.strokeStyle = look.c2; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(-R * 0.9, 0); ctx.quadraticCurveTo(-R * 1.8, -R * 1.4, -R * 0.4, -R * 1.9); ctx.stroke();
        break;
      case 'snake':
        ctx.beginPath(); ctx.ellipse(0, 0, R * 1.5, R * 0.62, 0, 0, 6.28); ctx.fill();
        break;
      case 'trap':
        ctx.beginPath(); ctx.arc(0, 0, R, 0, 6.28); ctx.fill();
        ctx.fillStyle = look.c2;
        for (let i = 0; i < 6; i++) {
          const a = i / 6 * 6.28;
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * R * 0.4, Math.sin(a) * R * 0.4);
          ctx.lineTo(Math.cos(a) * R * 1.5, Math.sin(a) * R * 1.5);
          ctx.lineTo(Math.cos(a + 0.35) * R * 0.5, Math.sin(a + 0.35) * R * 0.5);
          ctx.fill();
        }
        break;
      case 'boss':
        F.Draw.glow(ctx, 0, 0, R * 2.2, look.c, 0.32);
        ctx.beginPath(); ctx.arc(0, 0, R, 0, 6.28); ctx.fill();
        ctx.strokeStyle = look.c2; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(0, 0, R * 0.72, 0, 6.28); ctx.stroke();
        ctx.fillStyle = look.c2;
        ctx.beginPath(); ctx.arc(0, 0, R * 0.34, 0, 6.28); ctx.fill();
        break;
      default:
        ctx.beginPath(); ctx.arc(0, 0, R, 0, 6.28); ctx.fill();
    }
  },

  projectiles(g) {
    const { ctx, cam } = g;
    for (const p of g.projectiles) {
      const s = cam.worldToScreen(p.x, p.y);
      const col = p.color || '#fff';
      ctx.save();
      ctx.shadowColor = col; ctx.shadowBlur = 12;
      ctx.fillStyle = col;
      ctx.translate(s.x, s.y);
      if (p.mode === 'boulder') {
        ctx.rotate(p.spin);
        F.Draw.poly(ctx, 0, 0, p.r, 6, 0);
      } else {
        ctx.rotate(Math.atan2(p.vy, p.vx));
        ctx.beginPath(); ctx.ellipse(0, 0, p.r * 1.8, p.r * 0.7, 0, 0, 6.28);
      }
      ctx.fill();
      ctx.restore();
    }
    for (const s of g.slashes) {
      const k = s.t / 0.3;
      const w = cam.worldToScreen(s.x, s.y);
      ctx.save();
      ctx.translate(w.x, w.y);
      ctx.rotate(s.ang);
      ctx.globalAlpha = Math.max(0, 1 - k);
      ctx.strokeStyle = s.color;
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(0, 0, 90, -s.arc * Math.PI / 180 / 2, s.arc * Math.PI / 180 / 2);
      ctx.stroke();
      ctx.restore();
      ctx.globalAlpha = 1;
    }
  },

  player(g) {
    const { ctx, cam } = g;
    const p = g.player;
    if (!p || p.dead) return;
    const s = cam.worldToScreen(p.x, p.y);
    const R = p.r * cam.zoom;

    if (p.invuln > 0 && Math.floor(g.t * 10) % 2 === 0) ctx.globalAlpha = 0.5;

    // 光晕
    F.Draw.glow(ctx, s.x, s.y, R * 3.2, '#5ee7ff', 0.22);

    // 花瓣（耐久越低越小、越暗；充能中不绘制）
    const n = p.petals.length;
    p.petals.forEach((inst, i) => {
      if (inst.recharge > 0) return;
      const a = p.angle + (i * 360 / Math.max(1, n)) * Math.PI / 180;
      const def = F.petal(inst.pid);
      const rr = F.C.PLAYER.orbitRadius;
      const px = s.x + Math.cos(a) * rr;
      const py = s.y + Math.sin(a) * rr;
      const col = F.RARITY[inst.rarity].c;
      const dr = inst.maxDur ? Math.max(0, inst.dur) / inst.maxDur : 1;
      const sc = 0.5 + 0.5 * dr;
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(a);
      ctx.globalAlpha = 0.55 + 0.45 * dr;
      ctx.fillStyle = col;
      ctx.shadowColor = col; ctx.shadowBlur = 6 + 10 * dr;
      this.petalShape(ctx, def, sc);
      ctx.restore();
      // 高稀有度外环
      if (F.rIdx(inst.rarity) >= 3) {
        ctx.save();
        ctx.globalAlpha = 0.55;
        ctx.strokeStyle = col; ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.ellipse(px, py, 12 * sc, 8 * sc, a, 0, 6.28); ctx.stroke();
        ctx.restore();
      }
    });
    ctx.globalAlpha = 1;

    // 本体
    ctx.save();
    ctx.shadowColor = '#5ee7ff'; ctx.shadowBlur = 18;
    const grd = ctx.createRadialGradient(s.x - R * 0.3, s.y - R * 0.3, R * 0.2, s.x, s.y, R);
    grd.addColorStop(0, p.hitFlash > 0 ? '#fff' : '#ffe98a');
    grd.addColorStop(1, p.hitFlash > 0 ? '#ff9aa8' : '#f2b705');
    ctx.fillStyle = grd;
    ctx.beginPath(); ctx.arc(s.x, s.y, R, 0, 6.28); ctx.fill();
    ctx.restore();

    // 花心
    ctx.fillStyle = 'rgba(120,80,0,0.35)';
    ctx.beginPath(); ctx.arc(s.x, s.y, R * 0.42, 0, 6.28); ctx.fill();

    // 护盾
    if (p.shieldHp > 0) {
      ctx.strokeStyle = 'rgba(255,95,126,0.7)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(s.x, s.y, R + 6, 0, 6.28); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  },

  /* 按花瓣类型区分外形：攻击=尖刺/箭，防御=壳，辅助=叶，特殊=星 */
  petalShape(ctx, def, sc) {
    const m = def.m, t = def.t;
    if (t === 'defense') {
      F.Draw.poly(ctx, 0, 0, 8 * sc, 6, 0);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.55)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      return;
    }
    if (t === 'support') {
      ctx.beginPath();
      ctx.ellipse(0, 0, 9.5 * sc, 6 * sc, 0, 0, 6.28);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.4)';
      ctx.beginPath();
      ctx.ellipse(-2 * sc, -1.5 * sc, 3.4 * sc, 1.6 * sc, 0, 0, 6.28);
      ctx.fill();
      return;
    }
    if (t === 'special') {
      F.Draw.poly(ctx, 0, 0, 10 * sc, 5, -Math.PI / 2);
      ctx.fill();
      return;
    }
    // attack
    if (['line', 'pierce_line', 'dart', 'boom', 'homing', 'boulder'].includes(m)) {
      ctx.beginPath();
      ctx.moveTo(10 * sc, 0);
      ctx.lineTo(0, 5 * sc);
      ctx.lineTo(-7 * sc, 0);
      ctx.lineTo(0, -5 * sc);
      ctx.closePath();
      ctx.fill();
      return;
    }
    ctx.beginPath();
    ctx.moveTo(11 * sc, 0);
    ctx.lineTo(-6 * sc, 5 * sc);
    ctx.lineTo(-6 * sc, -5 * sc);
    ctx.closePath();
    ctx.fill();
  },

  vignette(g) {
    const { ctx, W, H } = g;
    const gr = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.75);
    gr.addColorStop(0, 'rgba(0,0,0,0)');
    gr.addColorStop(1, 'rgba(0,0,0,0.55)');
    ctx.fillStyle = gr;
    ctx.fillRect(0, 0, W, H);
  },

  nightOverlay(g) {
    if (!g.isNight) return;
    const { ctx, W, H } = g;
    ctx.fillStyle = 'rgba(18,26,58,0.34)';
    ctx.fillRect(0, 0, W, H);
  },

  sandOverlay(g) {
    if (!g.hazards.some(h => h.global && h.type === 'sand')) return;
    g.ctx.fillStyle = 'rgba(210,180,120,0.10)';
    g.ctx.fillRect(0, 0, g.W, g.H);
  }
};

function itLeaf(ctx, R, look) {
  ctx.fillStyle = look.c;
  for (let i = 0; i < 5; i++) {
    const a = i / 5 * 6.28;
    ctx.beginPath();
    ctx.ellipse(Math.cos(a) * R * 1.1, Math.sin(a) * R * 1.1, R * 0.5, R * 0.3, a, 0, 6.28);
    ctx.fill();
  }
}
