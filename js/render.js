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

/* 各区域地面斑块的两组色调（亮斑 / 暗斑），只加氛围不加对比度 */
// 每块斑要叠 3 层做羽化，所以单层 alpha 取原来的 0.45 倍：中心 ≈1.35x，边缘 0.45x
const GROUND_TINT = {
  meadow:  ['rgba(150,220,130,0.014)', 'rgba(4,20,10,0.029)'],
  forest:  ['rgba(70,140,90,0.013)',   'rgba(0,8,6,0.040)'],
  wetland: ['rgba(110,200,230,0.013)', 'rgba(0,10,18,0.029)'],
  desert:  ['rgba(235,205,140,0.013)', 'rgba(0,0,0,0.025)'],
  core:    ['rgba(190,120,255,0.013)', 'rgba(6,0,14,0.036)'],
  village: ['rgba(255,255,255,0.009)', 'rgba(0,0,0,0.018)']
};

F.Render = {
  clear(g) {
    const { ctx, W, H } = g;
    const grd = ctx.createLinearGradient(0, 0, 0, H);
    grd.addColorStop(0, '#16241c');
    grd.addColorStop(1, '#101a16');
    ctx.fillStyle = grd;
    ctx.fillRect(0, 0, W, H);
  },

  world(g) {
    const { ctx, cam } = g;
    // 安全区（村庄）画在草原之后：它在草原矩形内部，先画会被草原底色盖掉
    const order = F.REGIONS.slice().sort((a, b) => (a.safe ? 1 : 0) - (b.safe ? 1 : 0));
    for (const r of order) {
      const tl = cam.worldToScreen(r.x, r.y);
      const br = cam.worldToScreen(r.x + r.w, r.y + r.h);
      // 区域底色
      ctx.fillStyle = r.safe ? '#22331f' : r.bg;
      ctx.globalAlpha = 0.78;
      ctx.fillRect(tl.x, tl.y, br.x - tl.x, br.y - tl.y);
      ctx.globalAlpha = 1;

      // 地面斑块 + 内边缘压暗：平铺色块看起来像原型，软斑块给一点地面质感
      this._patches(g, r, tl, br);

      // 网格
      ctx.strokeStyle = 'rgba(255,255,255,0.022)';
      ctx.lineWidth = 1;
      const step = 100 * cam.zoom;
      ctx.beginPath();
      for (let x = tl.x; x < br.x; x += step) { ctx.moveTo(x, tl.y); ctx.lineTo(x, br.y); }
      for (let y = tl.y; y < br.y; y += step) { ctx.moveTo(tl.x, y); ctx.lineTo(br.x, y); }
      ctx.stroke();

      // 边界（安全区：细线 + 内发光；普通区域：很淡的线）
      if (r.safe) {
        ctx.strokeStyle = 'rgba(140,235,165,0.07)';
        ctx.lineWidth = 9;
        ctx.strokeRect(tl.x, tl.y, br.x - tl.x, br.y - tl.y);
        ctx.strokeStyle = 'rgba(150,240,175,0.42)';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(tl.x, tl.y, br.x - tl.x, br.y - tl.y);
      } else {
        ctx.strokeStyle = 'rgba(255,255,255,0.05)';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(tl.x, tl.y, br.x - tl.x, br.y - tl.y);
      }

      // 区域名（带胶囊底，压在任何底色上都看得清）
      ctx.font = '700 12px -apple-system,"PingFang SC",sans-serif';
      ctx.textAlign = 'center';
      const cx = (tl.x + br.x) / 2, ly = tl.y + 14;
      const tw = ctx.measureText(r.n).width;
      ctx.fillStyle = 'rgba(6,10,14,0.42)';
      ctx.beginPath(); ctx.roundRect(cx - tw / 2 - 10, ly, tw + 20, 21, 10.5); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.46)';
      ctx.fillText(r.n, cx, ly + 15);
      ctx.textAlign = 'left';
      if (r.safe) this._plaza(g, r);
    }
  },

  /* 区域地面：190px 格子的软色斑（哈希决定位置/大小/明暗，滚动不闪） */
  _patches(g, r, tl, br) {
    const { ctx, cam } = g;
    const z = cam.zoom, S = 190, H2 = F.Util.hash2;
    const tints = GROUND_TINT[r.id] || GROUND_TINT.meadow;
    const vx0 = cam.x - cam.w / 2 / z, vx1 = cam.x + cam.w / 2 / z;
    const vy0 = cam.y - cam.h / 2 / z, vy1 = cam.y + cam.h / 2 / z;
    const x0 = Math.max(Math.floor(r.x / S), Math.floor(vx0 / S) - 1);
    const x1 = Math.min(Math.floor((r.x + r.w) / S), Math.ceil(vx1 / S) + 1);
    const y0 = Math.max(Math.floor(r.y / S), Math.floor(vy0 / S) - 1);
    const y1 = Math.min(Math.floor((r.y + r.h) / S), Math.ceil(vy1 / S) + 1);
    if (x1 < x0 || y1 < y0) return;
    ctx.save();
    ctx.beginPath(); ctx.rect(tl.x, tl.y, br.x - tl.x, br.y - tl.y); ctx.clip();
    for (let tx = x0; tx <= x1; tx++) {
      for (let ty = y0; ty <= y1; ty++) {
        if (H2(tx + 41, ty + 17) < 0.18) continue;
        const px = tx * S + H2(tx + 11, ty + 7) * S;
        const py = ty * S + H2(tx + 3, ty + 17) * S;
        if (px < r.x || px > r.x + r.w || py < r.y || py > r.y + r.h) continue;
        const s = cam.worldToScreen(px, py);
        const rad = (42 + H2(tx + 5, ty + 9) * 74) * z;
        const ry = rad * (0.55 + H2(tx + 7, ty + 3) * 0.35);
        const rot = H2(tx + 9, ty + 1) * 3;
        ctx.fillStyle = H2(tx + 1, ty + 2) < 0.55 ? tints[0] : tints[1];
        // 三层同心椭圆叠出羽化边：单层硬边椭圆看起来像贴纸
        for (const k of [1, 0.74, 0.48]) {
          ctx.beginPath();
          ctx.ellipse(s.x, s.y, rad * k, ry * k, rot, 0, 6.2832);
          ctx.fill();
        }
      }
    }
    // 内边缘压暗：四边往里收一点阴影，区域有「厚」感
    ctx.strokeStyle = 'rgba(0,0,0,0.10)'; ctx.lineWidth = 12;
    ctx.strokeRect(tl.x + 4, tl.y + 4, br.x - tl.x - 8, br.y - tl.y - 8);
    ctx.strokeStyle = 'rgba(0,0,0,0.07)'; ctx.lineWidth = 14;
    ctx.strokeRect(tl.x + 13, tl.y + 13, br.x - tl.x - 26, br.y - tl.y - 26);
    ctx.restore();
  },

  /* 村庄中心的小广场：铺石环 + 花瓣纹 + 四盏灯，给安全区一个视觉焦点 */
  _plaza(g, r) {
    const { ctx, cam } = g;
    const cx = r.x + r.w / 2, cy = r.y + r.h / 2, z = cam.zoom;
    const c = cam.worldToScreen(cx, cy);
    const t = performance.now() / 1000;
    ctx.save();
    // 铺石圆盘：浅色底 + 两圈石环
    const grd = ctx.createRadialGradient(c.x, c.y, 0, c.x, c.y, 92 * z);
    grd.addColorStop(0, 'rgba(210,235,215,0.085)');
    grd.addColorStop(0.72, 'rgba(200,225,205,0.045)');
    grd.addColorStop(1, 'rgba(200,225,205,0)');
    ctx.fillStyle = grd;
    ctx.beginPath(); ctx.arc(c.x, c.y, 92 * z, 0, 6.2832); ctx.fill();
    ctx.strokeStyle = 'rgba(190,235,205,0.22)'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(c.x, c.y, 88 * z, 0, 6.2832); ctx.stroke();
    ctx.setLineDash([6 * z, 8 * z]);
    ctx.strokeStyle = 'rgba(190,235,205,0.14)';
    ctx.beginPath(); ctx.arc(c.x, c.y, 64 * z, 0, 6.2832); ctx.stroke();
    ctx.setLineDash([]);
    // 石板缝：16 条短放射线
    ctx.strokeStyle = 'rgba(190,235,205,0.07)'; ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 0; i < 16; i++) {
      const a = i / 16 * 6.2832 + 0.1;
      ctx.moveTo(c.x + Math.cos(a) * 66 * z, c.y + Math.sin(a) * 66 * z);
      ctx.lineTo(c.x + Math.cos(a) * 86 * z, c.y + Math.sin(a) * 86 * z);
    }
    ctx.stroke();
    // 中心花瓣纹：8 片圆瓣
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * 6.2832 + t * 0.04;
      const px = c.x + Math.cos(a) * 22 * z, py = c.y + Math.sin(a) * 22 * z;
      ctx.fillStyle = i % 2 ? 'rgba(255,225,150,0.10)' : 'rgba(255,225,150,0.055)';
      ctx.beginPath();
      ctx.ellipse(px, py, 17 * z, 8.5 * z, a, 0, 6.2832);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(255,236,170,0.16)';
    ctx.beginPath(); ctx.arc(c.x, c.y, 5.5 * z, 0, 6.2832); ctx.fill();
    // 四盏灯：灯杆 + 暖光（原来只有一个 2.6px 的点，像灰尘）
    for (let i = 0; i < 4; i++) {
      const a = Math.PI / 4 + i * Math.PI / 2;
      const lx = c.x + Math.cos(a) * 78 * z, ly = c.y + Math.sin(a) * 78 * z;
      const flick = 0.85 + 0.15 * Math.sin(t * 2.2 + i * 1.9);
      ctx.strokeStyle = 'rgba(30,40,34,0.75)'; ctx.lineWidth = 2.4 * z;
      ctx.beginPath(); ctx.moveTo(lx, ly + 13 * z); ctx.lineTo(lx, ly + 2 * z); ctx.stroke();
      F.Draw.glow(ctx, lx, ly, 26 * z, '#ffe2a0', 0.30 * flick);
      ctx.fillStyle = '#fff0c4';
      ctx.beginPath(); ctx.arc(lx, ly, 3.1 * z, 0, 6.2832); ctx.fill();
      ctx.strokeStyle = 'rgba(60,48,28,0.8)'; ctx.lineWidth = 1.5 * z;
      ctx.beginPath(); ctx.arc(lx, ly, 4.6 * z, 0, 6.2832); ctx.stroke();
    }
    ctx.restore();
  },

  /* 地图外的荒原边界：一排深色荆棘团，读作「走不过去」 */
  voidWall(g) {
    const { ctx, cam } = g;
    if (!g.voidWall || !g.voidWall.length) return;
    const z = cam.zoom;
    for (const d of g.voidWall) {
      const s = cam.worldToScreen(d.x, d.y);
      if (s.x < -24 || s.y < -24 || s.x > g.W + 24 || s.y > g.H + 24) continue;
      const r = 10.5 * d.s * z;
      ctx.fillStyle = 'rgba(9,16,12,0.94)';
      ctx.beginPath(); ctx.arc(s.x, s.y, r, 0, 6.2832); ctx.fill();
      ctx.strokeStyle = 'rgba(150,205,160,0.13)';
      ctx.lineWidth = 1;
      ctx.stroke();
      // 两笔小刺，和区域内的装饰区分开
      ctx.beginPath();
      ctx.moveTo(s.x - r * 0.45, s.y - r * 0.3); ctx.lineTo(s.x - r * 1.25, s.y - r * 1.0);
      ctx.moveTo(s.x + r * 0.35, s.y - r * 0.5); ctx.lineTo(s.x + r * 1.05, s.y - r * 1.25);
      ctx.stroke();
    }
  },

  /* 地形装饰：按 140px 格子程序化生成，各区域有自己的植被与地貌。
     同一格子永远画出同一束草/同一块石子，滚动时不会闪。*/
  decor(g) {
    const { ctx, cam } = g;
    const T = 140, z = cam.zoom;
    const hw = cam.w / 2 / z, hh = cam.h / 2 / z;
    const x0 = Math.floor((cam.x - hw) / T) - 1, x1 = Math.ceil((cam.x + hw) / T) + 1;
    const y0 = Math.floor((cam.y - hh) / T) - 1, y1 = Math.ceil((cam.y + hh) / T) + 1;
    const tt = performance.now() / 1000;
    const H2 = F.Util.hash2;

    for (let tx = x0; tx <= x1; tx++) {
      for (let ty = y0; ty <= y1; ty++) {
        const base = H2(tx, ty);
        if (base < 0.06) continue;
        for (let k = 0; k < 2; k++) {
          const wx = tx * T + H2(tx + 7 + k * 11, ty + 3 + k * 5) * T;
          const wy = ty * T + H2(tx + 13 + k * 3, ty + 19 + k * 7) * T;
          const reg = F.regionAt(wx, wy);
          if (!reg) continue;
          const p = cam.worldToScreen(wx, wy);
          if (p.x < -70 || p.y < -70 || p.x > cam.w + 70 || p.y > cam.h + 70) continue;
          const a = H2(tx + 31 + k * 17, ty + 17 + k * 9);
          const b = H2(tx + 5 + k * 23, ty + 41 + k * 3);
          if (reg.id === 'meadow') this.decorMeadow(ctx, p, a, b, z);
          else if (reg.id === 'forest') this.decorForest(ctx, p, a, b, z);
          else if (reg.id === 'wetland') this.decorWetland(ctx, p, a, b, z);
          else if (reg.id === 'desert') this.decorDesert(ctx, p, a, b, z);
          else if (reg.id === 'core') this.decorCore(ctx, p, a, b, z, tt);
          else if (reg.id === 'village') this.decorVillage(ctx, p, a, b, z);
        }
      }
    }
    // 稀疏「地标」：约 1/8 的格子放一个大件（灌木/倒木/芦苇/岩堆/晶簇），给每个区域一点记忆点
    for (let tx = x0; tx <= x1; tx++) {
      for (let ty = y0; ty <= y1; ty++) {
        if (H2(tx * 5 + 3, ty * 11 + 7) > 0.13) continue;
        const wx = tx * T + T * 0.5 + (H2(tx + 19, ty + 4) - 0.5) * T * 0.55;
        const wy = ty * T + T * 0.5 + (H2(tx + 2, ty + 23) - 0.5) * T * 0.55;
        const reg = F.regionAt(wx, wy);
        if (!reg) continue;
        const p = cam.worldToScreen(wx, wy);
        if (p.x < -110 || p.y < -110 || p.x > cam.w + 110 || p.y > cam.h + 110) continue;
        if (reg.id === 'village') continue;
        this.landmark(ctx, p, reg.id, H2(tx + 3, ty + 17), z);
      }
    }
  },

  /* 区域地标：都是贴地的低对比色块，只做「这个地方有点东西」的层次，不抢角色 */
  landmark(ctx, p, id, r, z) {
    const x = p.x, y = p.y;
    if (id === 'meadow') {
      // 灌木丛 + 几粒小黄花
      ctx.fillStyle = 'rgba(8,20,12,0.22)';
      ctx.beginPath(); ctx.ellipse(x, y + 6 * z, 30 * z, 9 * z, 0, 0, 6.283); ctx.fill();
      ctx.fillStyle = 'rgba(54,104,62,0.34)';
      for (const b of [[-12, 0, 12], [10, -3, 13], [0, -9, 11]]) {
        ctx.beginPath(); ctx.arc(x + b[0] * z, y + b[1] * z, b[2] * z, 0, 6.283); ctx.fill();
      }
      ctx.fillStyle = 'rgba(255,236,150,0.45)';
      for (let i = 0; i < 5; i++) {
        ctx.beginPath();
        ctx.arc(x + (-18 + i * 9 + r * 5) * z, y + (-8 + ((i * 7) % 11)) * z, 1.6 * z, 0, 6.283);
        ctx.fill();
      }
    } else if (id === 'forest') {
      // 倒木
      ctx.fillStyle = 'rgba(8,14,10,0.28)';
      ctx.beginPath(); ctx.ellipse(x, y + 7 * z, 34 * z, 7 * z, 0, 0, 6.283); ctx.fill();
      ctx.fillStyle = 'rgba(58,44,32,0.55)';
      ctx.beginPath(); ctx.roundRect(x - 30 * z, y - 7 * z, 60 * z, 12 * z, 6 * z); ctx.fill();
      ctx.fillStyle = 'rgba(110,88,56,0.28)';
      ctx.beginPath(); ctx.roundRect(x - 25 * z, y - 5 * z, 44 * z, 3.5 * z, 2 * z); ctx.fill();
      ctx.fillStyle = 'rgba(58,44,32,0.6)';
      ctx.beginPath(); ctx.ellipse(x + 31 * z, y - 1 * z, 4 * z, 6 * z, 0, 0, 6.283); ctx.fill();
      // 两朵小蘑菇
      ctx.fillStyle = 'rgba(190,80,86,0.5)';
      ctx.beginPath(); ctx.ellipse(x - 14 * z, y + 10 * z, 5 * z, 3 * z, 0, Math.PI, 0); ctx.fill();
      ctx.beginPath(); ctx.ellipse(x + 4 * z, y + 14 * z, 3.5 * z, 2.2 * z, 0, Math.PI, 0); ctx.fill();
    } else if (id === 'wetland') {
      // 芦苇丛
      ctx.strokeStyle = 'rgba(150,200,140,0.30)';
      ctx.lineWidth = 1.6 * z;
      ctx.beginPath();
      for (let i = 0; i < 9; i++) {
        const bx = x + (i - 4) * 4.2 * z + (r * 3 - 1.5) * z;
        const h = (16 + ((i * 5 + r * 9) % 11)) * z;
        ctx.moveTo(bx, y + 2 * z);
        ctx.quadraticCurveTo(bx + 2 * z, y - h * 0.6, bx + (i - 4) * 0.9 * z, y - h);
      }
      ctx.stroke();
      ctx.fillStyle = 'rgba(120,170,120,0.22)';
      ctx.beginPath(); ctx.ellipse(x, y + 3 * z, 26 * z, 7 * z, 0, 0, 6.283); ctx.fill();
    } else if (id === 'desert') {
      // 岩堆
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.beginPath(); ctx.ellipse(x, y + 6 * z, 26 * z, 7 * z, 0, 0, 6.283); ctx.fill();
      ctx.fillStyle = 'rgba(120,100,72,0.42)';
      ctx.beginPath(); ctx.ellipse(x - 9 * z, y - 2 * z, 15 * z, 10 * z, 0.2, 0, 6.283); ctx.fill();
      ctx.fillStyle = 'rgba(150,128,92,0.36)';
      ctx.beginPath(); ctx.ellipse(x + 11 * z, y - 5 * z, 12 * z, 9 * z, -0.3, 0, 6.283); ctx.fill();
      ctx.fillStyle = 'rgba(170,148,110,0.22)';
      ctx.beginPath(); ctx.ellipse(x + 2 * z, y + 3 * z, 20 * z, 6 * z, 0, 0, 6.283); ctx.fill();
    } else if (id === 'core') {
      // 紫晶簇
      const pulse = 0.75 + 0.25 * Math.sin(performance.now() / 900 + r * 7);
      F.Draw.glow(ctx, x, y - 6 * z, 30 * z, '#b98cff', 0.16 * pulse);
      for (const c of [[-10, 0, 9, 22], [6, -4, 8, 28], [16, 4, 6, 16]]) {
        const cx2 = x + c[0] * z, cy2 = y + c[1] * z, w = c[2] * z, h = c[3] * z;
        ctx.fillStyle = `rgba(170,120,255,${(0.32 * pulse).toFixed(3)})`;
        ctx.beginPath();
        ctx.moveTo(cx2, cy2 - h); ctx.lineTo(cx2 + w, cy2); ctx.lineTo(cx2, cy2 + 5 * z); ctx.lineTo(cx2 - w, cy2);
        ctx.closePath(); ctx.fill();
      }
    }
  },

  decorMeadow(ctx, p, r, r3, z) {
    if (r < 0.54) {
      const n = 2 + ((r3 * 3) | 0);
      ctx.strokeStyle = 'rgba(160,235,140,0.30)';
      ctx.lineWidth = 1.8 * z;
      ctx.beginPath();
      for (let i = 0; i < n; i++) {
        const dx = (i - n / 2) * 4 * z, hh = (7 + r3 * 6) * z;
        ctx.moveTo(p.x + dx, p.y);
        ctx.quadraticCurveTo(p.x + dx - 2 * z, p.y - hh * 0.6, p.x + dx - 3.5 * z, p.y - hh);
      }
      ctx.stroke();
    } else if (r < 0.79) {
      const R = (2.2 + r3 * 1.3) * z;
      ctx.fillStyle = 'rgba(245,250,240,0.40)';
      for (let i = 0; i < 5; i++) {
        const ang = i / 5 * 6.283;
        ctx.beginPath();
        ctx.arc(p.x + Math.cos(ang) * R * 1.25, p.y + Math.sin(ang) * R * 1.25, R * 0.85, 0, 6.283);
        ctx.fill();
      }
      ctx.fillStyle = 'rgba(255,214,102,0.55)';
      ctx.beginPath(); ctx.arc(p.x, p.y, R * 0.75, 0, 6.283); ctx.fill();
    } else {
      ctx.fillStyle = 'rgba(140,150,150,0.20)';
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, (5 + r3 * 4) * z, (3.4 + r3 * 2.4) * z, r * 3, 0, 6.283);
      ctx.fill();
    }
  },

  decorForest(ctx, p, r, r3, z) {
    if (r < 0.44) {
      const H = (26 + r3 * 22) * z;
      ctx.fillStyle = 'rgba(26,42,32,0.55)';
      ctx.fillRect(p.x - 2 * z, p.y - H * 0.45, 4 * z, H * 0.45);
      const R = (11 + r3 * 6) * z;
      ctx.fillStyle = 'rgba(58,110,74,0.30)';
      ctx.beginPath(); ctx.arc(p.x, p.y - H * 0.45, R, 0, 6.283); ctx.fill();
      ctx.beginPath(); ctx.arc(p.x - R * 0.72, p.y - H * 0.45 + R * 0.42, R * 0.72, 0, 6.283); ctx.fill();
      ctx.beginPath(); ctx.arc(p.x + R * 0.72, p.y - H * 0.45 + R * 0.42, R * 0.72, 0, 6.283); ctx.fill();
    } else if (r < 0.74) {
      const R = (3 + r3 * 2.2) * z;
      ctx.fillStyle = 'rgba(210,200,180,0.32)';
      ctx.fillRect(p.x - R * 0.32, p.y - R * 1.1, R * 0.64, R * 1.1);
      ctx.fillStyle = 'rgba(190,110,110,0.42)';
      ctx.beginPath();
      ctx.ellipse(p.x, p.y - R * 1.1, R, R * 0.72, 0, Math.PI, 0);
      ctx.fill();
    } else {
      ctx.fillStyle = 'rgba(120,110,70,0.22)';
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, (4 + r3 * 3) * z, (2 + r3 * 1.4) * z, r * 2, 0, 6.283);
      ctx.fill();
    }
  },

  decorWetland(ctx, p, r, r3, z) {
    if (r < 0.5) {
      const R = (10 + r3 * 14) * z;
      ctx.fillStyle = 'rgba(110,190,215,0.13)';
      ctx.beginPath(); ctx.ellipse(p.x, p.y, R, R * 0.55, r * 3, 0, 6.283); ctx.fill();
      ctx.strokeStyle = 'rgba(170,230,245,0.15)';
      ctx.lineWidth = 1 * z;
      ctx.beginPath();
      ctx.ellipse(p.x - R * 0.25, p.y - R * 0.1, R * 0.4, R * 0.2, r * 3, 0, 6.283);
      ctx.stroke();
    } else if (r < 0.82) {
      ctx.strokeStyle = 'rgba(120,175,120,0.26)';
      ctx.lineWidth = 1.2 * z;
      ctx.beginPath();
      for (let i = 0; i < 3; i++) {
        const dx = (i - 1) * 3.5 * z, H = (12 + r3 * 10 + i * 3) * z;
        ctx.moveTo(p.x + dx, p.y);
        ctx.lineTo(p.x + dx * 1.4 + 2 * z, p.y - H);
      }
      ctx.stroke();
      ctx.fillStyle = 'rgba(160,140,90,0.34)';
      ctx.beginPath();
      ctx.ellipse(p.x + 2 * z, p.y - (13 + r3 * 10) * z, 1.6 * z, 3 * z, 0.2, 0, 6.283);
      ctx.fill();
    } else {
      ctx.fillStyle = 'rgba(90,170,110,0.20)';
      for (let i = 0; i < 3; i++) {
        const ang = i * 2.1 + r;
        ctx.beginPath();
        ctx.arc(p.x + Math.cos(ang) * 6 * z, p.y + Math.sin(ang) * 4 * z, 2.2 * z, 0, 6.283);
        ctx.fill();
      }
    }
  },

  decorDesert(ctx, p, r, r3, z) {
    if (r < 0.5) {
      ctx.strokeStyle = 'rgba(230,200,140,0.16)';
      ctx.lineWidth = 1.6 * z;
      ctx.beginPath();
      ctx.moveTo(p.x - 16 * z, p.y);
      ctx.quadraticCurveTo(p.x, p.y - 7 * z, p.x + 16 * z, p.y);
      ctx.stroke();
    } else if (r < 0.78) {
      const H = (11 + r3 * 7) * z;
      ctx.fillStyle = 'rgba(110,150,100,0.32)';
      ctx.beginPath(); ctx.roundRect(p.x - 2 * z, p.y - H, 4 * z, H, 2 * z); ctx.fill();
      ctx.beginPath(); ctx.roundRect(p.x - 7 * z, p.y - H * 0.72, 5 * z, 2.6 * z, 1.3 * z); ctx.fill();
    } else {
      ctx.fillStyle = 'rgba(180,160,120,0.24)';
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, (3 + r3 * 3) * z, (2 + r3 * 2) * z, r * 4, 0, 6.283);
      ctx.fill();
    }
  },

  decorCore(ctx, p, r, r3, z, t) {
    if (r < 0.55) {
      ctx.strokeStyle = 'rgba(190,130,255,0.15)';
      ctx.lineWidth = 1.4 * z;
      ctx.beginPath();
      ctx.moveTo(p.x - 14 * z, p.y + (r3 - 0.5) * 10 * z);
      ctx.quadraticCurveTo(p.x, p.y - 8 * z, p.x + 14 * z, p.y + (r3 - 0.5) * 10 * z);
      ctx.stroke();
    } else {
      const R = (3 + r3 * 3) * z;
      const pulse = 0.6 + 0.4 * Math.sin(t * 1.6 + r * 9);
      ctx.fillStyle = 'rgba(255,150,255,' + (0.09 + pulse * 0.11).toFixed(3) + ')';
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - R * 2);
      ctx.lineTo(p.x + R, p.y);
      ctx.lineTo(p.x, p.y + R * 0.6);
      ctx.lineTo(p.x - R, p.y);
      ctx.closePath(); ctx.fill();
    }
  },

  decorVillage(ctx, p, r, r3, z) {
    if (r < 0.58) {
      ctx.fillStyle = 'rgba(160,172,160,0.22)';
      ctx.beginPath();
      ctx.roundRect(p.x - 5 * z, p.y - 3.5 * z, 10 * z, 7 * z, 1.5 * z);
      ctx.fill();
    } else {
      ctx.fillStyle = 'rgba(96,84,72,0.34)';
      ctx.beginPath();
      ctx.roundRect(p.x - 7 * z, p.y - 3 * z, 14 * z, 6 * z, 2 * z);
      ctx.fill();
      const cols = ['#ff9fb3', '#ffd166', '#9be7ff'];
      for (let i = 0; i < 3; i++) {
        ctx.fillStyle = cols[((r3 * 3 + i) | 0) % 3];
        ctx.globalAlpha = 0.5;
        ctx.beginPath();
        ctx.arc(p.x - 4.5 * z + i * 4.5 * z, p.y - 4.5 * z, 1.7 * z, 0, 6.283);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
  },

  hazards(g) {
    const { ctx, cam } = g;
    const z = cam.zoom;    // 命中判定用的是世界坐标半径，绘制也要乘 zoom
    for (const h of g.hazards) {
      if (h.global) continue;
      const s = cam.worldToScreen(h.x, h.y);
      if (h.type === 'web') {
        const r = h.r * z;
        ctx.strokeStyle = 'rgba(220,220,255,0.35)';
        ctx.lineWidth = 1;
        for (let i = 0; i < 8; i++) {
          const a = i / 8 * 6.28;
          ctx.beginPath();
          ctx.moveTo(s.x, s.y);
          ctx.lineTo(s.x + Math.cos(a) * r, s.y + Math.sin(a) * r);
          ctx.stroke();
        }
        ctx.beginPath(); ctx.arc(s.x, s.y, r, 0, 6.28); ctx.stroke();
      } else if (h.type === 'trap') {
        ctx.fillStyle = 'rgba(200,160,90,0.18)';
        ctx.beginPath(); ctx.arc(s.x, s.y, h.r * z, 0, 6.28); ctx.fill();
        ctx.strokeStyle = 'rgba(200,160,90,0.5)';
        ctx.stroke();
      } else if (h.type === 'spore' || h.type === 'rain') {
        const k = Math.min(1, h.t / (h.delay || 1));
        const r = h.r * z;
        ctx.strokeStyle = h.type === 'rain' ? 'rgba(255,107,168,0.7)' : 'rgba(99,230,168,0.7)';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(s.x, s.y, r * k, 0, 6.28); ctx.stroke();
        ctx.fillStyle = h.type === 'rain' ? 'rgba(255,107,168,0.16)' : 'rgba(99,230,168,0.16)';
        ctx.fill();
      } else if (h.type === 'wave') {
        const k = h.t / h.life;
        ctx.strokeStyle = `rgba(94,231,255,${0.8 * (1 - k)})`;
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(s.x, s.y, h.r * k * z, 0, 6.28); ctx.stroke();
      }
    }
  },

  /* 经验光球：florr 式的小绿光点，飞向玩家的路上带一串拖尾 */
  orbs(g) {
    const { ctx, cam } = g;
    const t = g.t;
    for (const o of g.orbs) {
      if (!cam.visible(o.x, o.y, 40)) continue;
      const s = cam.worldToScreen(o.x, o.y);
      const r = o.big ? 5.5 : 4;
      const pulse = 0.8 + 0.2 * Math.sin(t * 9 + o.x * 0.05);
      F.Draw.glow(ctx, s.x, s.y, r * 4.2, '#9dff6b', 0.32);
      ctx.fillStyle = 'rgba(157,255,107,0.35)';
      ctx.beginPath(); ctx.arc(s.x - o.vx * 0.035, s.y - o.vy * 0.035, r * 0.9, 0, 6.28); ctx.fill();
      ctx.fillStyle = '#9dff6b';
      ctx.beginPath(); ctx.arc(s.x, s.y, r * pulse, 0, 6.28); ctx.fill();
      ctx.fillStyle = '#efffd6';
      ctx.beginPath(); ctx.arc(s.x - r * 0.25, s.y - r * 0.25, r * 0.42, 0, 6.28); ctx.fill();
    }
  },

  pickups(g) {
    const { ctx, cam } = g;
    for (const pk of g.pickups) {
      if (!cam.visible(pk.x, pk.y, 70)) continue;
      const s = cam.worldToScreen(pk.x, pk.y);
      const col = F.RARITY[pk.rarity].c;
      const def = F.petal(pk.pid);
      const bob = Math.sin(pk.t) * 3;
      const cy = s.y + bob;
      F.Draw.glow(ctx, s.x, cy, 22, col, 0.42);
      // florr 式「卡片」：圆角方框 + 稀有度描边 + 中间花瓣图标 + 下方名字
      const W = 11;
      ctx.save();
      ctx.translate(s.x, cy);
      ctx.fillStyle = 'rgba(12,18,26,0.72)';
      ctx.strokeStyle = col;
      ctx.lineWidth = 2;
      this.roundRect(ctx, -W, -W, W * 2, W * 2, 5);
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.ellipse(0, 0, 6.4, 4, 0, 0, 6.28);
      ctx.fill();
      ctx.restore();
      // 名字：白字深描边，太小就只画卡片
      ctx.save();
      ctx.font = '700 10px system-ui,sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 2.6;
      ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(6,10,14,0.7)';
      ctx.fillStyle = '#eaf2ff';
      ctx.strokeText(def.n, s.x, cy + W + 11);
      ctx.fillText(def.n, s.x, cy + W + 11);
      ctx.restore();
      if (pk.protect > 0) {
        ctx.strokeStyle = 'rgba(255,255,255,0.3)';
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.arc(s.x, cy, 17, 0, 6.28); ctx.stroke();
      }
    }
  },

  /* 圆角矩形路径工具 */
  roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  },

  /* 新手引导的世界内箭头（florr 教程同款：从玩家指向当前目标） */
  tutArrow(g) {
    const T = F.Tutorial;
    if (!T || T.done) return;
    const tgt = T.target(g);
    const p = g.player;
    if (!tgt || !p || p.dead) return;
    const { ctx, cam } = g;
    const s = cam.worldToScreen(p.x, p.y);
    const ts = cam.worldToScreen(tgt.x, tgt.y);
    let dx = ts.x - s.x, dy = ts.y - s.y;
    const d = Math.hypot(dx, dy);
    if (d < 46) return;
    dx /= d; dy /= d;
    const L = Math.min(175, d - 40);
    ctx.save();
    ctx.translate(s.x + dx * 30, s.y + dy * 30);
    ctx.rotate(Math.atan2(dy, dx));
    ctx.globalAlpha = 0.3 + 0.08 * Math.sin(g.t * 5);
    ctx.fillStyle = '#0c2a18';
    ctx.fillRect(0, -6, L - 16, 12);
    ctx.beginPath();
    ctx.moveTo(L, 0);
    ctx.lineTo(L - 22, -15);
    ctx.lineTo(L - 22, 15);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  },

  mobs(g) {
    const { ctx, cam } = g;
    for (const m of g.mobs) {
      if (!cam.visible(m.x, m.y, 120)) continue;
      const s = cam.worldToScreen(m.x, m.y);
      const look = F.MOB_LOOK[m.id] || { c: '#999', c2: '#444', s: 'round' };
      // 视觉半径略大于碰撞半径：小怪才装得下腿和眼睛
      const R = Math.max(13, m.r * cam.zoom * 1.18);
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

      // 名牌 + 血条（florr.io 式：名字在上、细血条紧随其下，谁都能一眼看清）
      {
        const frac = Math.max(0, m.hp / m.maxHp);
        const hurt = frac < 1 || m.boss;
        // 远处名字淡一点；顶到左上/右上 HUD 区域就不画，别和血条文字打架
        const dP = Math.hypot(m.x - g.player.x, m.y - g.player.y);
        const fade = m.boss ? 1 : Math.max(0.35, Math.min(1, 1.25 - dP / 520));
        const nmY0 = s.y - R - (hurt ? 24 : 16);
        if (!m.boss && (nmY0 < 66 || (s.x < 300 && nmY0 < 96)
            || (s.x > cam.w - 240 && nmY0 < 230)
            || (s.x > cam.w - 160 && nmY0 > cam.h - 360 && nmY0 < cam.h - 30))) {
          // 被 HUD 挡住的名字跳过（仍会画下面的预警/毒点）
        } else {
        ctx.save();
        ctx.globalAlpha = fade;
        ctx.font = `700 ${m.boss ? 12 : 10.5}px -apple-system,"PingFang SC",sans-serif`;
        ctx.textAlign = 'center';
        ctx.lineJoin = 'round';
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(6,10,14,0.72)';
        const nmY = s.y - R - (hurt ? 24 : 16);
        ctx.strokeText(m.name, s.x, nmY);
        ctx.fillStyle = m.boss ? '#ffd0da' : 'rgba(255,255,255,0.94)';
        ctx.fillText(m.name, s.x, nmY);
        if (hurt) {
          const bw = Math.min(84, Math.max(26, ctx.measureText(m.name).width));
          ctx.fillStyle = 'rgba(0,0,0,0.55)';
          ctx.fillRect(s.x - bw / 2, nmY + 5, bw, 4);
          ctx.fillStyle = m.boss ? '#ff5f7e' : frac > 0.5 ? '#7EEF6D' : frac > 0.25 ? '#FFE65D' : '#DE1F1F';
          ctx.fillRect(s.x - bw / 2, nmY + 5, bw * frac, 4);
        }
        ctx.restore();
        }
      }
      if (m.poisonT > 0) {
        ctx.fillStyle = 'rgba(157,255,107,0.85)';
        ctx.beginPath(); ctx.arc(s.x + R * 0.7, s.y - R * 0.7, 3, 0, 6.28); ctx.fill();
      }

      // ---- 敌人技能预警（红圈/扇形，和实际判定半径一致，乘 zoom）----
      const z = cam.zoom;
      if (m.state === 'jump' && m.jumpTo) {
        // 跳跃落点：落地一圈冲击波
        const rad = (m.ai === 'boss_frog' ? 120 : 60) * z;
        const k = Math.min(1, m.stateT / (m.ai === 'boss_frog' ? 0.55 : 0.6));
        const w = cam.worldToScreen(m.jumpTo.x, m.jumpTo.y);
        ctx.save();
        ctx.strokeStyle = `rgba(255,96,120,${(0.25 + 0.55 * k).toFixed(3)})`;
        ctx.fillStyle = `rgba(255,96,120,${(0.05 + 0.10 * k).toFixed(3)})`;
        ctx.lineWidth = 2;
        ctx.setLineDash([7, 6]);
        ctx.beginPath(); ctx.arc(w.x, w.y, rad, 0, 6.28); ctx.fill(); ctx.stroke();
        ctx.restore();
      } else if (m.state === 'wind' && m.ai === 'sweep' && m.sweepAng != null) {
        // 螳螂横扫：1 秒蓄力，扇形 120px / ±45°
        const k = Math.min(1, m.stateT / 1.0);
        ctx.save();
        ctx.translate(s.x, s.y);
        ctx.fillStyle = `rgba(255,96,120,${(0.06 + 0.12 * k).toFixed(3)})`;
        ctx.strokeStyle = `rgba(255,96,120,${(0.3 + 0.45 * k).toFixed(3)})`;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, 120 * z, m.sweepAng - Math.PI / 4, m.sweepAng + Math.PI / 4);
        ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.restore();
      } else if (m.state === 'erupt' && m.ai === 'boss_worm') {
        // 沙虫王破土：站位就是落点，半径 100
        const k = Math.min(1, m.stateT / 0.3);
        ctx.save();
        ctx.strokeStyle = `rgba(255,150,90,${(0.3 + 0.5 * k).toFixed(3)})`;
        ctx.fillStyle = `rgba(255,150,90,${(0.06 + 0.14 * k).toFixed(3)})`;
        ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.arc(s.x, s.y, 100 * z, 0, 6.28); ctx.fill(); ctx.stroke();
        ctx.restore();
      }
    }
  },

  /* 小小的眼睛：所有生物通用，是「像一只虫」和「像一个圆」的分界线 */
  eye(ctx, x, y, r) {
    ctx.fillStyle = '#f7f9ff';
    ctx.beginPath(); ctx.arc(x, y, r, 0, 6.28); ctx.fill();
    ctx.fillStyle = '#0d0f16';
    ctx.beginPath(); ctx.arc(x + r * 0.16, y, r * 0.54, 0, 6.28); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath(); ctx.arc(x - r * 0.26, y - r * 0.32, r * 0.2, 0, 6.28); ctx.fill();
  },

  shape(ctx, kind, R, m, look) {
    const t = performance.now() / 1000;
    const c2 = look.c2;
    const eye = (x, y, s) => this.eye(ctx, x * R, y * R, s * R);
    const lw = Math.max(1, R * 0.1);

    switch (kind) {
      /* 瓢虫：半球壳 + 中线 + 斑点 + 黑头 */
      case 'dot': {
        ctx.beginPath(); ctx.ellipse(0, R * 0.08, R * 1.02, R * 0.94, 0, 0, 6.28); ctx.fill();
        ctx.fillStyle = c2; ctx.strokeStyle = c2; ctx.lineWidth = lw * 1.2;
        ctx.beginPath(); ctx.moveTo(0, -R * 0.8); ctx.lineTo(0, R * 0.98); ctx.stroke();
        for (const d of [[-0.42, -0.12], [0.42, -0.12], [-0.3, 0.5], [0.3, 0.5]]) {
          ctx.beginPath(); ctx.arc(d[0] * R, d[1] * R, R * 0.16, 0, 6.28); ctx.fill();
        }
        ctx.beginPath(); ctx.arc(0, -R * 0.9, R * 0.44, 0, 6.28); ctx.fill();
        eye(-0.17, -0.92, 0.1); eye(0.17, -0.92, 0.1);
        break;
      }
      /* 蚂蚁：头胸腹三段 + 六条腿 + 触角 */
      case 'tri': {
        ctx.strokeStyle = c2; ctx.lineWidth = lw;
        ctx.beginPath();
        for (let i = 0; i < 3; i++) {
          const y = -R * 0.18 + i * R * 0.4;
          ctx.moveTo(-R * 0.22, y); ctx.lineTo(-R * 1.0, y - R * 0.32);
          ctx.moveTo(R * 0.22, y); ctx.lineTo(R * 1.0, y - R * 0.32);
        }
        ctx.stroke();
        ctx.beginPath(); ctx.ellipse(0, R * 0.6, R * 0.5, R * 0.58, 0, 0, 6.28); ctx.fill();
        ctx.beginPath(); ctx.ellipse(0, R * 0.04, R * 0.36, R * 0.42, 0, 0, 6.28); ctx.fill();
        ctx.fillStyle = c2;
        ctx.beginPath(); ctx.arc(0, -R * 0.6, R * 0.44, 0, 6.28); ctx.fill();
        ctx.strokeStyle = c2; ctx.lineWidth = lw * 0.8;
        ctx.beginPath();
        ctx.moveTo(-R * 0.16, -R * 0.92); ctx.quadraticCurveTo(-R * 0.42, -R * 1.35, -R * 0.66, -R * 1.4);
        ctx.moveTo(R * 0.16, -R * 0.92); ctx.quadraticCurveTo(R * 0.42, -R * 1.35, R * 0.66, -R * 1.4);
        ctx.stroke();
        eye(-0.19, -0.64, 0.12); eye(0.19, -0.64, 0.12);
        break;
      }
      /* 蜜蜂：毛绒身体 + 条纹 + 双翅 */
      case 'bee': {
        ctx.fillStyle = 'rgba(230,245,255,0.55)';
        const flap = 0.5 + Math.sin(t * 26) * 0.25;
        ctx.beginPath(); ctx.ellipse(-R * 0.5, -R * 0.5, R * 0.62, R * 0.3, -0.7 * flap, 0, 6.28); ctx.fill();
        ctx.beginPath(); ctx.ellipse(R * 0.5, -R * 0.5, R * 0.62, R * 0.3, 0.7 * flap, 0, 6.28); ctx.fill();
        ctx.fillStyle = look.c;
        ctx.beginPath(); ctx.ellipse(0, R * 0.1, R * 0.86, R * 1.0, 0, 0, 6.28); ctx.fill();
        ctx.fillStyle = c2;
        for (let i = 0; i < 3; i++) {
          ctx.beginPath();
          ctx.ellipse(0, R * (0.28 + i * 0.3), R * 0.84 * (1 - i * 0.12), R * 0.1,
            0, 0, 6.28);
          ctx.fill();
        }
        ctx.beginPath(); ctx.arc(0, -R * 0.72, R * 0.42, 0, 6.28); ctx.fill();
        eye(-0.18, -0.76, 0.11); eye(0.18, -0.76, 0.11);
        break;
      }
      /* 蚱蜢：细长身 + 折起的后腿 */
      case 'lean': {
        ctx.strokeStyle = c2; ctx.lineWidth = lw * 1.1;
        ctx.beginPath();
        ctx.moveTo(-R * 0.3, R * 0.2); ctx.lineTo(-R * 1.35, R * 0.85); ctx.lineTo(-R * 0.55, R * 0.9);
        ctx.moveTo(R * 0.3, R * 0.2); ctx.lineTo(R * 1.35, R * 0.85); ctx.lineTo(R * 0.55, R * 0.9);
        ctx.stroke();
        ctx.beginPath(); ctx.ellipse(0, 0, R * 1.18, R * 0.52, 0, 0, 6.28); ctx.fill();
        ctx.fillStyle = c2;
        ctx.beginPath(); ctx.arc(0, -R * 0.42, R * 0.36, 0, 6.28); ctx.fill();
        ctx.strokeStyle = c2; ctx.lineWidth = lw * 0.7;
        ctx.beginPath();
        ctx.moveTo(-R * 0.12, -R * 0.7); ctx.lineTo(-R * 0.34, -R * 1.15);
        ctx.moveTo(R * 0.12, -R * 0.7); ctx.lineTo(R * 0.34, -R * 1.15);
        ctx.stroke();
        eye(-0.15, -0.46, 0.11); eye(0.15, -0.46, 0.11);
        break;
      }
      /* 蝴蝶 / 飞蛾：四片翅膀 + 触角 */
      case 'wing': {
        const flap = 0.55 + Math.sin(t * 7) * 0.28;
        for (const sgn of [-1, 1]) {
          ctx.beginPath();
          ctx.ellipse(sgn * R * 0.62, -R * 0.3, R * 0.72, R * 0.95, sgn * 0.45 * flap, 0, 6.28);
          ctx.fill();
          ctx.beginPath();
          ctx.ellipse(sgn * R * 0.5, R * 0.55, R * 0.5, R * 0.58, sgn * 0.8 * flap, 0, 6.28);
          ctx.fill();
        }
        ctx.fillStyle = c2;
        ctx.beginPath(); ctx.ellipse(0, R * 0.05, R * 0.19, R * 0.78, 0, 0, 6.28); ctx.fill();
        ctx.strokeStyle = c2; ctx.lineWidth = lw * 0.7;
        ctx.beginPath();
        ctx.moveTo(-R * 0.1, -R * 0.65); ctx.quadraticCurveTo(-R * 0.4, -R * 1.25, -R * 0.7, -R * 1.3);
        ctx.moveTo(R * 0.1, -R * 0.65); ctx.quadraticCurveTo(R * 0.4, -R * 1.25, R * 0.7, -R * 1.3);
        ctx.stroke();
        eye(-0.11, -0.62, 0.09); eye(0.11, -0.62, 0.09);
        break;
      }
      /* 甲虫：硬壳 + 中缝 + 头 */
      case 'shell': {
        ctx.beginPath(); ctx.ellipse(0, R * 0.12, R * 1.08, R * 0.88, 0, 0, 6.28); ctx.fill();
        ctx.strokeStyle = c2; ctx.lineWidth = lw * 1.1;
        ctx.beginPath(); ctx.moveTo(0, -R * 0.7); ctx.lineTo(0, R * 0.98); ctx.stroke();
        ctx.fillStyle = c2;
        ctx.beginPath(); ctx.arc(0, -R * 0.78, R * 0.46, 0, 6.28); ctx.fill();
        ctx.strokeStyle = c2; ctx.lineWidth = lw * 0.8;
        ctx.beginPath();
        ctx.moveTo(-R * 0.3, -R * 1.0); ctx.lineTo(-R * 0.75, -R * 0.75);
        ctx.moveTo(R * 0.3, -R * 1.0); ctx.lineTo(R * 0.75, -R * 0.75);
        ctx.stroke();
        eye(-0.19, -0.8, 0.12); eye(0.19, -0.8, 0.12);
        break;
      }
      /* 蜘蛛：八条腿 + 两节身体 */
      case 'legs': {
        ctx.strokeStyle = c2; ctx.lineWidth = lw * 0.9;
        ctx.beginPath();
        for (let i = 0; i < 4; i++) {
          const y = -R * 0.45 + i * R * 0.32;
          const bend = i < 2 ? -R * 0.5 : R * 0.32;
          ctx.moveTo(-R * 0.4, y); ctx.lineTo(-R * 1.15, y + bend); ctx.lineTo(-R * 1.7, y + bend * 0.4);
          ctx.moveTo(R * 0.4, y); ctx.lineTo(R * 1.15, y + bend); ctx.lineTo(R * 1.7, y + bend * 0.4);
        }
        ctx.stroke();
        ctx.beginPath(); ctx.ellipse(0, R * 0.34, R * 0.72, R * 0.66, 0, 0, 6.28); ctx.fill();
        ctx.fillStyle = c2;
        ctx.beginPath(); ctx.ellipse(0, -R * 0.42, R * 0.5, R * 0.44, 0, 0, 6.28); ctx.fill();
        ctx.fillStyle = 'rgba(180,255,120,0.9)';
        ctx.beginPath(); ctx.arc(-R * 0.22, -R * 0.5, R * 0.1, 0, 6.28); ctx.fill();
        ctx.beginPath(); ctx.arc(R * 0.22, -R * 0.5, R * 0.1, 0, 6.28); ctx.fill();
        break;
      }
      /* 蜈蚣主节 */
      case 'seg': {
        ctx.beginPath(); ctx.arc(0, 0, R, 0, 6.28); ctx.fill();
        ctx.fillStyle = c2;
        ctx.beginPath(); ctx.arc(-R * 0.28, -R * 0.3, R * 0.16, 0, 6.28); ctx.fill();
        ctx.beginPath(); ctx.arc(R * 0.28, -R * 0.3, R * 0.16, 0, 6.28); ctx.fill();
        ctx.fillStyle = 'rgba(255,240,200,0.9)';
        ctx.beginPath(); ctx.arc(-R * 0.3, -R * 0.34, R * 0.06, 0, 6.28); ctx.fill();
        ctx.beginPath(); ctx.arc(R * 0.26, -R * 0.34, R * 0.06, 0, 6.28); ctx.fill();
        break;
      }
      /* 古树 / 藤蔓 */
      case 'tree': {
        ctx.fillStyle = c2;
        ctx.beginPath(); ctx.arc(0, 0, R * 1.3, 0, 6.28); ctx.fill();
        ctx.fillStyle = look.c;
        ctx.beginPath(); ctx.arc(0, 0, R * 0.95, 0, 6.28); ctx.fill();
        itLeaf(ctx, R, look);
        ctx.fillStyle = c2;
        ctx.beginPath(); ctx.arc(0, R * 0.1, R * 0.26, 0, 6.28); ctx.fill();
        ctx.fillStyle = 'rgba(255,240,200,0.95)';
        ctx.beginPath(); ctx.arc(-R * 0.11, R * 0.02, R * 0.07, 0, 6.28); ctx.fill();
        ctx.beginPath(); ctx.arc(R * 0.11, R * 0.02, R * 0.07, 0, 6.28); ctx.fill();
        break;
      }
      /* 青蛙：鼓眼 + 背线 */
      case 'frog': {
        ctx.beginPath(); ctx.ellipse(0, R * 0.08, R * 1.12, R * 0.92, 0, 0, 6.28); ctx.fill();
        ctx.strokeStyle = c2; ctx.lineWidth = lw * 0.9;
        ctx.beginPath(); ctx.moveTo(-R * 0.5, R * 0.55); ctx.quadraticCurveTo(0, R * 0.2, R * 0.5, R * 0.55); ctx.stroke();
        ctx.fillStyle = look.c;
        ctx.beginPath(); ctx.arc(-R * 0.5, -R * 0.62, R * 0.34, 0, 6.28); ctx.fill();
        ctx.beginPath(); ctx.arc(R * 0.5, -R * 0.62, R * 0.34, 0, 6.28); ctx.fill();
        eye(-0.5, -0.66, 0.18); eye(0.5, -0.66, 0.18);
        break;
      }
      /* 水蛭 / 蠕虫：环纹 + 吸盘 */
      case 'worm': {
        const n = 4;
        for (let i = n - 1; i >= 0; i--) {
          const k = i / n;
          ctx.fillStyle = i % 2 ? c2 : look.c;
          ctx.beginPath();
          ctx.ellipse(R * (0.7 - k * 1.3), Math.sin(t * 3 + i) * R * 0.12,
            R * (0.62 - k * 0.16), R * (0.56 - k * 0.14), 0, 0, 6.28);
          ctx.fill();
        }
        ctx.fillStyle = c2;
        ctx.beginPath(); ctx.arc(R * 0.78, 0, R * 0.16, 0, 6.28); ctx.fill();
        break;
      }
      /* 螳螂：镰刀前肢 */
      case 'scythe': {
        ctx.strokeStyle = c2; ctx.lineWidth = lw * 1.3;
        ctx.beginPath();
        ctx.moveTo(-R * 0.2, R * 0.1); ctx.lineTo(-R * 1.0, -R * 0.7); ctx.lineTo(-R * 0.35, -R * 1.25);
        ctx.moveTo(R * 0.2, R * 0.1); ctx.lineTo(R * 1.0, -R * 0.7); ctx.lineTo(R * 0.35, -R * 1.25);
        ctx.stroke();
        ctx.beginPath(); ctx.ellipse(0, R * 0.2, R * 0.62, R * 0.95, 0, 0, 6.28); ctx.fill();
        ctx.fillStyle = c2;
        ctx.beginPath(); ctx.arc(0, -R * 0.68, R * 0.42, 0, 6.28); ctx.fill();
        eye(-0.17, -0.72, 0.12); eye(0.17, -0.72, 0.12);
        break;
      }
      /* 蝎子：双钳 + 上翘尾钩 */
      case 'tail': {
        ctx.strokeStyle = c2; ctx.lineWidth = lw * 1.4;
        ctx.beginPath();
        ctx.moveTo(-R * 0.5, R * 0.1);
        ctx.quadraticCurveTo(-R * 1.5, -R * 1.3, -R * 0.2, -R * 1.75);
        ctx.stroke();
        ctx.fillStyle = c2;
        ctx.beginPath(); ctx.arc(-R * 0.18, -R * 1.75, R * 0.2, 0, 6.28); ctx.fill();
        ctx.beginPath(); ctx.ellipse(R * 0.55, -R * 0.5, R * 0.32, R * 0.22, -0.5, 0, 6.28); ctx.fill();
        ctx.beginPath(); ctx.ellipse(R * 0.55, R * 0.2, R * 0.32, R * 0.22, 0.5, 0, 6.28); ctx.fill();
        ctx.fillStyle = look.c;
        ctx.beginPath(); ctx.ellipse(0, R * 0.3, R * 0.86, R * 0.7, 0, 0, 6.28); ctx.fill();
        ctx.fillStyle = c2;
        ctx.beginPath(); ctx.arc(0, -R * 0.28, R * 0.4, 0, 6.28); ctx.fill();
        eye(-0.16, -0.32, 0.11); eye(0.16, -0.32, 0.11);
        break;
      }
      /* 蛇：盘曲身体 + 斑纹 */
      case 'snake': {
        ctx.strokeStyle = look.c; ctx.lineWidth = R * 0.62;
        ctx.lineCap = 'round';
        ctx.beginPath();
        for (let i = 0; i <= 10; i++) {
          const k = i / 10;
          const x = -R * 1.3 + k * R * 2.4;
          const y = Math.sin(k * Math.PI * 2.2 + t * 2.2) * R * 0.42;
          i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
        }
        ctx.stroke();
        ctx.lineCap = 'butt';
        ctx.fillStyle = c2;
        ctx.beginPath(); ctx.arc(R * 1.05, Math.sin(Math.PI * 2.2 + t * 2.2) * R * 0.42, R * 0.3, 0, 6.28); ctx.fill();
        break;
      }
      /* 蚂蚁狮 / 食人花：大颚 */
      case 'trap': {
        ctx.beginPath(); ctx.arc(0, 0, R * 0.86, 0, 6.28); ctx.fill();
        ctx.fillStyle = c2;
        for (let i = 0; i < 8; i++) {
          const a = i / 8 * 6.28 + t * 0.4;
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * R * 0.75, Math.sin(a) * R * 0.75);
          ctx.lineTo(Math.cos(a + 0.16) * R * 1.45, Math.sin(a + 0.16) * R * 1.45);
          ctx.lineTo(Math.cos(a + 0.32) * R * 0.78, Math.sin(a + 0.32) * R * 0.78);
          ctx.closePath(); ctx.fill();
        }
        ctx.fillStyle = 'rgba(255,235,120,0.9)';
        ctx.beginPath(); ctx.arc(0, 0, R * 0.3, 0, 6.28); ctx.fill();
        break;
      }
      /* 鼹鼠 / 守卫：圆身 + 鼻尖 */
      case 'round': {
        ctx.beginPath(); ctx.arc(0, 0, R, 0, 6.28); ctx.fill();
        ctx.fillStyle = c2;
        ctx.beginPath(); ctx.ellipse(0, R * 0.72, R * 0.42, R * 0.24, 0, 0, 6.28); ctx.fill();
        eye(-0.34, -0.24, 0.15); eye(0.34, -0.24, 0.15);
        break;
      }
      /* Boss：外环 + 核心 + 眼 */
      case 'boss': {
        F.Draw.glow(ctx, 0, 0, R * 2.2, look.c, 0.32);
        ctx.beginPath(); ctx.arc(0, 0, R, 0, 6.28); ctx.fill();
        ctx.strokeStyle = c2; ctx.lineWidth = Math.max(2, R * 0.12);
        ctx.beginPath(); ctx.arc(0, 0, R * 0.72, 0, 6.28); ctx.stroke();
        ctx.fillStyle = c2;
        ctx.beginPath(); ctx.arc(0, 0, R * 0.32, 0, 6.28); ctx.fill();
        eye(-0.42, -0.34, 0.15); eye(0.42, -0.34, 0.15);
        break;
      }
      default:
        ctx.beginPath(); ctx.arc(0, 0, R, 0, 6.28); ctx.fill();
        eye(-0.3, -0.2, 0.14); eye(0.3, -0.2, 0.14);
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
      ctx.arc(0, 0, 90 * cam.zoom, -s.arc * Math.PI / 180 / 2, s.arc * Math.PI / 180 / 2);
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
    const R = p.r * cam.zoom * 1.06;   // 稍微画大一点点，脸和轮廓才立得住

    if (p.invuln > 0 && Math.floor(g.t * 10) % 2 === 0) ctx.globalAlpha = 0.5;

    // 光晕
    F.Draw.glow(ctx, s.x, s.y, R * 3.2, '#5ee7ff', 0.22);

    // 延伸状态：在轨道上画一圈淡淡的虚线，看得出来在「伸」
    if ((p.extendT || 0) > 0.05) {
      ctx.save();
      ctx.globalAlpha = 0.16 * p.extendT;
      ctx.strokeStyle = '#9fe8ff';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 6]);
      ctx.beginPath();
      ctx.arc(s.x, s.y, F.C.PLAYER.orbitRadius * (1 + 0.4 * p.extendT) * cam.zoom, 0, 6.2832);
      ctx.stroke();
      ctx.restore();
    }
    // 花瓣（耐久越低越小、越暗；充能中不绘制）
    // 轨道半径要和判定一致：世界坐标 24 + 花瓣 range，再乘 zoom（原来没乘 zoom 也没算 range）
    const MELEE = ['spin', 'status_poison', 'status_tear', 'status_grab', 'knockback', 'slow', 'lifesteal'];
    const n = p.petals.length;
    p.petals.forEach((inst, i) => {
      if (inst.recharge > 0) return;
      const a = p.angle + (i * 360 / Math.max(1, n)) * Math.PI / 180;
      const def = F.petal(inst.pid);
      const rr = F.orbitRadius(p, inst) * cam.zoom;   // 基础 24 + range，按住 Shift 时 ×1.4
      const px = s.x + Math.cos(a) * rr;
      const py = s.y + Math.sin(a) * rr;
      const col = F.RARITY[inst.rarity].c;
      const dr = inst.maxDur ? Math.max(0, inst.dur) / inst.maxDur : 1;
      const sc = 0.5 + 0.5 * dr;
      // 近战旋转类：身后一段渐隐弧线，看得出来在转
      if (MELEE.includes(def.m)) {
        ctx.save();
        ctx.globalAlpha = 0.15 + 0.10 * dr;
        ctx.strokeStyle = col;
        ctx.lineWidth = 7 * sc;
        ctx.lineCap = 'round';
        ctx.beginPath(); ctx.arc(s.x, s.y, rr, a - 0.62, a - 0.08); ctx.stroke();
        ctx.restore();
      }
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
    // 深色描边 + 左上高光：像 florr 那样有一圈「勾线」，在草地上才不糊
    ctx.strokeStyle = 'rgba(10,14,18,0.55)';
    ctx.lineWidth = Math.max(1.6, R * 0.11);
    ctx.beginPath(); ctx.arc(s.x, s.y, R, 0, 6.28); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.42)';
    ctx.lineWidth = Math.max(1.2, R * 0.09);
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(s.x, s.y, R * 0.74, Math.PI * 1.06, Math.PI * 1.44); ctx.stroke();

    // 花心
    ctx.fillStyle = 'rgba(120,80,0,0.35)';
    ctx.beginPath(); ctx.arc(s.x, s.y, R * 0.42, 0, 6.28); ctx.fill();

    // 那张脸（florr 式的笑脸花）：眼睛看向花瓣瞄准的方向，偶尔眨一下，挨打时张嘴
    {
      const ang = p.angle || 0;
      const lx = Math.cos(ang) * R * 0.14, ly = Math.sin(ang) * R * 0.10;
      const eyeY = s.y - R * 0.12, eyeX = R * 0.34;
      const ink = '#3a2500';
      if ((g.t + 1.3) % 3.8 < 0.12) {          // 眨眼
        ctx.strokeStyle = ink; ctx.lineWidth = Math.max(1.5, R * 0.10); ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(s.x - eyeX - R * 0.13, eyeY); ctx.lineTo(s.x - eyeX + R * 0.13, eyeY);
        ctx.moveTo(s.x + eyeX - R * 0.13, eyeY); ctx.lineTo(s.x + eyeX + R * 0.13, eyeY);
        ctx.stroke();
      } else {
        for (const sg of [-1, 1]) {
          const ex = s.x + sg * eyeX + lx, ey = eyeY + ly;
          ctx.fillStyle = ink;
          ctx.beginPath(); ctx.ellipse(ex, ey, R * 0.15, R * 0.21, 0, 0, 6.28); ctx.fill();
          ctx.fillStyle = 'rgba(255,255,255,0.92)';
          ctx.beginPath(); ctx.arc(ex - R * 0.05, ey - R * 0.08, R * 0.055, 0, 6.28); ctx.fill();
        }
      }
      ctx.strokeStyle = ink; ctx.fillStyle = ink;
      ctx.lineWidth = Math.max(1.5, R * 0.10); ctx.lineCap = 'round';
      if (p.hitFlash > 0) {                    // 挨打：吃惊的 O 型嘴
        ctx.beginPath(); ctx.ellipse(s.x + lx * 0.5, s.y + R * 0.30, R * 0.15, R * 0.19, 0, 0, 6.28); ctx.fill();
      } else {
        ctx.beginPath(); ctx.arc(s.x + lx * 0.5, s.y + R * 0.04, R * 0.44, Math.PI * 0.2, Math.PI * 0.8); ctx.stroke();
      }
    }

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
    const ink = () => {
      ctx.strokeStyle = 'rgba(8,12,16,0.42)';
      ctx.lineWidth = 1.5;
      ctx.lineJoin = 'round';
      ctx.stroke();
    };
    if (t === 'defense') {
      F.Draw.poly(ctx, 0, 0, 8.6 * sc, 6, 0);
      ctx.fill();
      ink();
      ctx.strokeStyle = 'rgba(255,255,255,0.42)';
      ctx.lineWidth = 1.1;
      ctx.stroke();
      return;
    }
    if (t === 'support') {
      ctx.beginPath();
      ctx.ellipse(0, 0, 10 * sc, 6.4 * sc, 0, 0, 6.28);
      ctx.fill();
      ink();
      ctx.fillStyle = 'rgba(255,255,255,0.42)';
      ctx.beginPath();
      ctx.ellipse(-2 * sc, -1.7 * sc, 3.6 * sc, 1.7 * sc, 0, 0, 6.28);
      ctx.fill();
      return;
    }
    if (t === 'special') {
      F.Draw.poly(ctx, 0, 0, 10.5 * sc, 5, -Math.PI / 2);
      ctx.fill();
      ink();
      return;
    }
    // attack
    if (['line', 'pierce_line', 'dart', 'boom', 'homing', 'boulder'].includes(m)) {
      ctx.beginPath();
      ctx.moveTo(11 * sc, 0);
      ctx.lineTo(0, 5.4 * sc);
      ctx.lineTo(-7.6 * sc, 0);
      ctx.lineTo(0, -5.4 * sc);
      ctx.closePath();
      ctx.fill();
      ink();
      return;
    }
    ctx.beginPath();
    ctx.moveTo(12 * sc, 0);
    ctx.lineTo(-6.4 * sc, 5.4 * sc);
    ctx.lineTo(-6.4 * sc, -5.4 * sc);
    ctx.closePath();
    ctx.fill();
    ink();
  },

  /* 白天飘着的花粉微粒：给静止的地面一点空气感（夜里换成 nightOverlay 里的萤火虫） */
  pollen(g) {
    const day = 1 - (g.nightMix || 0);
    if (day < 0.3) return;
    const { ctx, cam, W, H } = g;
    const t = performance.now() / 1000;
    const spanX = cam.w / cam.zoom + 220, spanY = cam.h / cam.zoom + 200;
    for (let i = 0; i < 16; i++) {
      const h1 = F.Util.hash2(i * 13 + 7, 5), h2 = F.Util.hash2(i * 5 + 3, 29);
      const bx = cam.x + (h1 - 0.5) * spanX + Math.sin(t * 0.22 + i * 1.7) * 34;
      const by = cam.y + (h2 - 0.5) * spanY + Math.cos(t * 0.18 + i * 1.3) * 24;
      const s = cam.worldToScreen(bx, by);
      if (s.x < -10 || s.y < -10 || s.x > W + 10 || s.y > H + 10) continue;
      const tw = Math.max(0, Math.sin(t * (0.6 + (i % 4) * 0.14) + i * 2.1));
      ctx.globalAlpha = tw * 0.42 * day;
      ctx.fillStyle = i % 3 ? '#fff2c2' : '#dcffb0';
      ctx.beginPath(); ctx.arc(s.x, s.y, 1.2 + (i % 3) * 0.45, 0, 6.2832); ctx.fill();
    }
    ctx.globalAlpha = 1;
  },

  /* 环形冲击波（升级 / Boss 激怒 / Boss 击杀） */
  rings(g) {
    const { ctx, cam } = g;
    for (const r of g.rings) {
      const k = Math.min(1, r.t / r.life);
      const e = 1 - Math.pow(1 - k, 3);
      const rad = (r.r0 + (r.r1 - r.r0) * e) * cam.zoom;
      const s = cam.worldToScreen(r.x, r.y);
      ctx.save();
      ctx.strokeStyle = r.color;
      ctx.globalAlpha = 0.85 * (1 - k);
      ctx.lineWidth = r.w * (1 - k * 0.6);
      ctx.beginPath(); ctx.arc(s.x, s.y, rad, 0, 6.2832); ctx.stroke();
      ctx.restore();
    }
  },

  /* 残血警示：红色边缘随心跳呼吸 */
  lowHp(g) {
    const p = g.player;
    if (!p || p.dead) return;
    const k = p.hp / p.maxHp;
    if (k >= 0.34) return;
    const a = (0.34 - k) / 0.34;
    const pulse = 0.6 + 0.4 * Math.sin(performance.now() / 170);
    const { ctx, W, H } = g;
    const gr = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.30, W / 2, H / 2, Math.max(W, H) * 0.72);
    gr.addColorStop(0, 'rgba(255,40,70,0)');
    gr.addColorStop(1, `rgba(255,30,60,${(0.52 * a * pulse).toFixed(3)})`);
    ctx.fillStyle = gr;
    ctx.fillRect(0, 0, W, H);
  },

  /* 触屏摇杆：按住左半屏时的底座 + 摇杆头（只有触摸时才有） */
  joystick(g) {
    const j = g.input.joystick;
    if (!j || !j.active) return;
    const { ctx } = g;
    ctx.save();
    ctx.globalAlpha = 0.22;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(j.ox, j.oy, 52, 0, 6.2832); ctx.fill();
    ctx.globalAlpha = 0.45;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(j.ox, j.oy, 52, 0, 6.2832); ctx.stroke();
    ctx.globalAlpha = 0.85;
    ctx.fillStyle = '#5ee7ff';
    ctx.beginPath(); ctx.arc(j.ox + j.dx, j.oy + j.dy, 21, 0, 6.2832); ctx.fill();
    ctx.restore();
  },

  /* 全局调色：顶部一点暖光、底部压冷，画面有上下层次（很淡） */
  grade(g) {
    const { ctx, W, H } = g;
    const gr = ctx.createLinearGradient(0, 0, 0, H);
    gr.addColorStop(0, 'rgba(255,244,206,0.05)');
    gr.addColorStop(0.42, 'rgba(255,244,206,0)');
    gr.addColorStop(1, 'rgba(4,12,18,0.20)');
    ctx.fillStyle = gr;
    ctx.fillRect(0, 0, W, H);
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
    const mx = g.nightMix || 0;
    if (mx < 0.01) return;
    const { ctx, W, H, cam } = g;
    ctx.fillStyle = `rgba(18,26,58,${(0.34 * mx).toFixed(3)})`;
    ctx.fillRect(0, 0, W, H);
    // 萤火虫（沙漠和核心没有）
    const t = performance.now() / 1000;
    const spanX = cam.w / cam.zoom + 260, spanY = cam.h / cam.zoom + 220;
    for (let i = 0; i < 20; i++) {
      const bx = cam.x + (F.Util.hash2(i * 7 + 1, 3) - 0.5) * spanX;
      const by = cam.y + (F.Util.hash2(i * 3 + 5, 11) - 0.5) * spanY;
      const reg = F.regionAt(bx, by);
      if (!reg || reg.id === 'desert' || reg.id === 'core') continue;
      const fx = bx + Math.sin(t * 0.45 + i * 1.7) * 26 + Math.sin(t * 0.21 + i) * 10;
      const fy = by + Math.cos(t * 0.38 + i * 2.3) * 18;
      const blink = 0.25 + 0.75 * Math.max(0, Math.sin(t * (0.8 + (i % 5) * 0.17) + i * 3.1));
      const s = cam.worldToScreen(fx, fy);
      if (s.x < -20 || s.y < -20 || s.x > W + 20 || s.y > H + 20) continue;
      ctx.globalAlpha = 0.20 * mx * blink;
      ctx.fillStyle = '#d8ff8a';
      ctx.beginPath(); ctx.arc(s.x, s.y, 7, 0, 6.2832); ctx.fill();
      ctx.globalAlpha = 0.95 * mx * blink;
      ctx.fillStyle = '#f6ffd0';
      ctx.beginPath(); ctx.arc(s.x, s.y, 1.7, 0, 6.2832); ctx.fill();
    }
    ctx.globalAlpha = 1;
  },

  sandOverlay(g) {
    if (!g.hazards.some(h => h.global && h.type === 'sand')) return;
    const { ctx, W, H } = g;
    const t = performance.now() / 1000;
    ctx.fillStyle = 'rgba(210,180,120,0.10)';
    ctx.fillRect(0, 0, W, H);
    // 斜向飞沙（原来只有一层纯色罩，完全看不出在刮风）
    ctx.strokeStyle = 'rgba(255,232,180,0.13)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let i = 0; i < 26; i++) {
      const sp = 360 + (i % 5) * 90;
      const x = ((i * 173 + t * sp * 1.35) % (W + 160)) - 80;
      const y = ((i * 97 + t * sp * 0.5) % (H + 120)) - 60;
      ctx.moveTo(x, y);
      ctx.lineTo(x - 44, y + 16);
    }
    ctx.stroke();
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
