/* =========================================================================
 * 《花游 · Flora.io》 Canvas 渲染层
 * 全程序化美术：区域地形、植被、建筑、生物、花瓣、粒子、光照与小地图
 * ========================================================================= */
(function (global) {
  'use strict';
  const D = global.DATA;
  const TAU = Math.PI * 2;
  const DEG = Math.PI / 180;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const dist2 = (ax, ay, bx, by) => (ax - bx) * (ax - bx) + (ay - by) * (ay - by);

  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function hexToRgb(hex) {
    const h = hex.replace('#', '');
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }
  function rgba(hex, a) {
    const [r, g, b] = hexToRgb(hex);
    return `rgba(${r},${g},${b},${a})`;
  }
  function shade(hex, amt) {
    const [r, g, b] = hexToRgb(hex);
    return `rgb(${clamp(r + amt, 0, 255)},${clamp(g + amt, 0, 255)},${clamp(b + amt, 0, 255)})`;
  }
  function mix(hexA, hexB, t) {
    const a = hexToRgb(hexA), b = hexToRgb(hexB);
    return `rgb(${Math.round(lerp(a[0], b[0], t))},${Math.round(lerp(a[1], b[1], t))},${Math.round(lerp(a[2], b[2], t))})`;
  }
  function ellipse(ctx, x, y, rx, ry, rot = 0) {
    ctx.beginPath();
    ctx.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), rot, 0, TAU);
    ctx.fill();
  }
  function circle(ctx, x, y, r) {
    ctx.beginPath();
    ctx.arc(x, y, Math.max(0.1, r), 0, TAU);
    ctx.fill();
  }
  function glow(ctx, x, y, r, color, alpha = 0.5) {
    if (r <= 0) return;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, rgba(color, alpha));
    g.addColorStop(0.45, rgba(color, alpha * 0.45));
    g.addColorStop(1, rgba(color, 0));
    ctx.fillStyle = g;
    circle(ctx, x, y, r);
  }
  function petalPath(ctx, len, wid) {
    ctx.beginPath();
    ctx.moveTo(0, -len);
    ctx.bezierCurveTo(wid, -len * 0.45, wid * 0.9, len * 0.45, 0, len * 0.62);
    ctx.bezierCurveTo(-wid * 0.9, len * 0.45, -wid, -len * 0.45, 0, -len);
    ctx.closePath();
  }
  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  class Renderer {
    constructor(canvas, game, minimap) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.game = game;
      this.minimap = minimap;
      this.mctx = minimap ? minimap.getContext('2d') : null;
      this.cam = { x: game.player.x, y: game.player.y, zoom: 1 };
      this.time = 0;
      this.resize();
      this.decor = this.buildDecor();
      this.gradCache = {};
      this.patternCache = {};
      this._lastPlayer = { x: game.player.x, y: game.player.y };
      this.rays = Array.from({ length: 26 }, () => ({
        x: Math.random(), y: Math.random(), s: 0.3 + Math.random(), ph: Math.random() * TAU,
      }));
      this.minimapAcc = 0;
      this.drawMinimap();
    }

    /* ------------------------------- 基础 ------------------------------- */
    resize() {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = window.innerWidth, h = window.innerHeight;
      this.dpr = dpr; this.w = w; this.h = h;
      this.canvas.width = Math.floor(w * dpr);
      this.canvas.height = Math.floor(h * dpr);
      this.canvas.style.width = w + 'px';
      this.canvas.style.height = h + 'px';
      this.baseZoom = clamp(Math.min(w / 1400, h / 840), 0.7, 1.2);
    }

    screenToWorld(sx, sy) {
      const z = this.cam.zoom;
      return { x: (sx - this.w / 2) / z + this.cam.x, y: (sy - this.h / 2) / z + this.cam.y };
    }

    isVisible(x, y, m = 100) {
      const z = this.cam.zoom;
      const hw = this.w / (2 * z) + m, hh = this.h / (2 * z) + m;
      return Math.abs(x - this.cam.x) < hw && Math.abs(y - this.cam.y) < hh;
    }

    /* ------------------------------- 装饰生成 ------------------------------- */
    buildDecor() {
      const rng = mulberry32(0x1f10a);
      const list = [];
      const counts = { village: 150, meadow: 520, forest: 230, wetland: 280, desert: 250, core: 240 };
      for (const reg of D.REGIONS) {
        const b = reg.rect;
        const n = counts[reg.id] || 80;
        for (let i = 0; i < n; i++) {
          const x = b.x + 30 + rng() * (b.w - 60);
          const y = b.y + 30 + rng() * (b.h - 60);
          if (reg.id === 'village' && Math.hypot(x - 3300, y - 4830) < 290) continue;
          let type;
          if (reg.id === 'meadow') type = rng() < 0.46 ? 'grass' : rng() < 0.5 ? 'flower' : rng() < 0.4 ? 'bush' : rng() < 0.5 ? 'rock' : 'flower';
          else if (reg.id === 'forest') type = rng() < 0.42 ? 'tree' : rng() < 0.55 ? 'fern' : rng() < 0.4 ? 'mushroom' : 'root';
          else if (reg.id === 'wetland') type = rng() < 0.4 ? 'reed' : rng() < 0.4 ? 'lily' : rng() < 0.45 ? 'pool' : 'rock';
          else if (reg.id === 'desert') type = rng() < 0.42 ? 'dune' : rng() < 0.45 ? 'rock' : rng() < 0.4 ? 'bone' : 'shrub';
          else if (reg.id === 'core') type = rng() < 0.4 ? 'giantpetal' : rng() < 0.45 ? 'rune' : rng() < 0.5 ? 'thorn' : 'sparkle';
          else type = rng() < 0.34 ? 'flowerbed' : rng() < 0.26 ? 'lantern' : rng() < 0.2 ? 'bush' : rng() < 0.16 ? 'tree' : 'crate';
          list.push({
            type, x, y, s: 0.55 + rng() * 0.9, rot: rng() * TAU,
            c: rng(), ph: rng() * TAU, region: reg.id,
          });
        }
        // 大块地表色斑，打散纯色地面
        const patches = reg.id === 'meadow' ? 46 : reg.id === 'forest' ? 36 : reg.id === 'wetland' ? 18 : reg.id === 'desert' ? 26 : reg.id === 'core' ? 26 : 14;
        for (let i = 0; i < patches; i++) {
          list.push({
            type: 'patch', x: b.x + 40 + rng() * (b.w - 80), y: b.y + 40 + rng() * (b.h - 80),
            s: 0.7 + rng() * 1.8, rot: rng() * TAU, c: rng(), ph: rng() * TAU, region: reg.id,
          });
        }
      }
      // 区域外缘的暗色植被/岩石，柔化黑色硬边
      for (const reg of D.REGIONS) {
        const b = reg.rect;
        const step = 58;
        const nearCorridor = (x, y) => D.CORRIDORS.some((c) =>
          x > c.rect.x - 34 && x < c.rect.x + c.rect.w + 34 &&
          y > c.rect.y - 34 && y < c.rect.y + c.rect.h + 34);
        const spots = [];
        for (let x = b.x + 20; x <= b.x + b.w - 20; x += step) {
          spots.push([x + rng() * 20 - 10, b.y - 12 - rng() * 26]);
          spots.push([x + rng() * 20 - 10, b.y + b.h + 12 + rng() * 26]);
        }
        for (let y = b.y + 20; y <= b.y + b.h - 20; y += step) {
          spots.push([b.x - 12 - rng() * 26, y + rng() * 20 - 10]);
          spots.push([b.x + b.w + 12 + rng() * 26, y + rng() * 20 - 10]);
        }
        for (const [x, y] of spots) {
          if (nearCorridor(x, y)) continue;
          if (rng() < 0.22) continue;
          list.push({
            type: 'edge', x, y, s: 0.7 + rng() * 1.5, rot: rng() * TAU,
            c: rng(), ph: rng() * TAU, region: reg.id,
          });
        }
      }

      // 村庄集市与栅栏
      list.push({ type: 'stall', x: 3060, y: 4760, s: 1, region: 'village' });
      list.push({ type: 'stall', x: 3540, y: 4760, s: 1, region: 'village' });
      list.push({ type: 'bench', x: 3150, y: 4900, s: 1, region: 'village' });
      list.push({ type: 'bench', x: 3450, y: 4900, s: 1, region: 'village' });
      // 村庄建筑
      const houses = [
        { x: 2820, y: 4620, w: 130, h: 92, roof: '#8f5a5a' },
        { x: 3620, y: 4600, w: 120, h: 86, roof: '#6f5a8a' },
        { x: 2800, y: 4980, w: 140, h: 96, roof: '#7d6a4a' },
        { x: 3660, y: 4980, w: 126, h: 90, roof: '#5f7a6a' },
      ];
      for (const h of houses) list.push({ type: 'house', ...h, region: 'village' });
      list.push({ type: 'well', x: 3120, y: 4700, s: 1, region: 'village' });
      list.push({ type: 'sign', x: 3300, y: 4520, s: 1, region: 'village' });
      // 地标
      list.push({ type: 'hive', x: 3060, y: 3520, s: 1, region: 'meadow' });
      list.push({ type: 'nest', x: 1650, y: 1500, s: 1, region: 'forest' });
      list.push({ type: 'deepwater', x: 1700, y: 3940, s: 1, region: 'wetland' });
      list.push({ type: 'ruins', x: 4380, y: 1640, s: 1, region: 'desert' });
      list.push({ type: 'altar', x: 3000, y: 2500, s: 1, region: 'core' });
      return list;
    }

    ensureGrad(reg) {
      if (this.gradCache[reg.id]) return this.gradCache[reg.id];
      const b = reg.rect;
      const g = this.ctx.createLinearGradient(b.x, b.y, b.x + b.w, b.y + b.h);
      g.addColorStop(0, reg.palette.a);
      g.addColorStop(0.55, mix(reg.palette.a, reg.palette.b, 0.5));
      g.addColorStop(1, reg.palette.b);
      this.gradCache[reg.id] = g;
      return g;
    }

    ensurePattern(reg) {
      if (this.patternCache[reg.id]) return this.patternCache[reg.id];
      const c = document.createElement('canvas');
      c.width = 128; c.height = 128;
      const g = c.getContext('2d');
      const rng = mulberry32(reg.id.length * 991 + reg.id.charCodeAt(0));
      g.fillStyle = rgba(reg.palette.accent, 0.05);
      for (let i = 0; i < 90; i++) {
        const x = rng() * 128, y = rng() * 128;
        g.globalAlpha = 0.25 + rng() * 0.5;
        g.beginPath();
        g.arc(x, y, 0.4 + rng() * 1.4, 0, TAU);
        g.fill();
      }
      g.globalAlpha = 0.05;
      g.strokeStyle = reg.palette.accent;
      for (let i = 0; i < 6; i++) {
        g.beginPath();
        g.moveTo(rng() * 128, 0);
        g.bezierCurveTo(rng() * 128, 40, rng() * 128, 80, rng() * 128, 128);
        g.stroke();
      }
      const pat = this.ctx.createPattern(c, 'repeat');
      this.patternCache[reg.id] = pat;
      return pat;
    }

    /* ------------------------------- 主渲染 ------------------------------- */
    render(dt) {
      this.time += dt;
      const g = this.game;
      this.updateCamera(dt);
      const ctx = this.ctx;
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      ctx.clearRect(0, 0, this.w, this.h);
      this.drawBackdrop();
      const shake = g.shake;
      const sx = shake ? (Math.random() - 0.5) * shake * 1.6 : 0;
      const sy = shake ? (Math.random() - 0.5) * shake * 1.6 : 0;
      ctx.save();
      ctx.translate(this.w / 2 + sx, this.h / 2 + sy);
      ctx.scale(this.cam.zoom, this.cam.zoom);
      ctx.translate(-this.cam.x, -this.cam.y);
      this.drawWorld();
      ctx.restore();
      this.drawScreenFx();
      this.minimapAcc += dt;
      if (this.minimapAcc > 0.1) { this.minimapAcc = 0; this.drawMinimap(); }
    }

    updateCamera(dt) {
      const p = this.game.player;
      const reg = this.game.regionAt(p.x, p.y);
      // 规格 §7.3：树冠遮挡让幽暗森林的视野半径 -30%（等效于拉近镜头）。
      let sight = p.vision || 0;
      if (reg && reg.id === 'forest') sight -= 0.65;
      sight = clamp(sight, -0.6, 0.8);
      let targetZoom = this.baseZoom / (1 + sight * 0.45);
      if (this.w < 700 && reg) {
        // 竖屏：让当前区域铺满高度，避免大面积黑边
        targetZoom = Math.max(targetZoom, Math.min(1.6, Math.max(this.w / reg.rect.w, this.h / reg.rect.h)));
      }
      this.cam.zoom = lerp(this.cam.zoom || targetZoom, targetZoom, 1 - Math.exp(-3 * dt));
      const k = 1 - Math.exp(-7 * dt);
      this.cam.x = lerp(this.cam.x, p.x, k);
      this.cam.y = lerp(this.cam.y, p.y, k);
      if (this.w < 700 && reg) {
        const hw = this.w / (2 * this.cam.zoom), hh = this.h / (2 * this.cam.zoom);
        this.cam.x = reg.rect.w > hw * 2
          ? clamp(this.cam.x, reg.rect.x + hw, reg.rect.x + reg.rect.w - hw)
          : reg.rect.x + reg.rect.w / 2;
        this.cam.y = reg.rect.h > hh * 2
          ? clamp(this.cam.y, reg.rect.y + hh, reg.rect.y + reg.rect.h - hh)
          : reg.rect.y + reg.rect.h / 2;
      }
    }

    drawBackdrop() {
      const ctx = this.ctx;
      const g = ctx.createRadialGradient(this.w / 2, this.h / 2, 0, this.w / 2, this.h / 2, Math.max(this.w, this.h) * 0.8);
      g.addColorStop(0, '#161020');
      g.addColorStop(1, '#08060d');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, this.w, this.h);
    }

    drawWorld() {
      this.drawFloors();
      this.drawRegionBorders();
      this.drawCorridors();
      this.drawWater();
      this.drawVillageHub();
      this.drawDecor();
      this.drawLandmarks();
      glow(this.ctx, this.game.player.x, this.game.player.y, 260, '#ffd9b0', 0.05);
      this.drawRegionLabels();
      this.drawStorm();
      this.drawHazards();
      this.drawPickups();
      this.drawEntities();
      this.drawSwarm();
      this.drawProjectiles();
      this.drawTexts();
      this.drawFx();
    }

    /* ------------------------------- 地形 ------------------------------- */
    viewBounds(m = 120) {
      const z = this.cam.zoom;
      return {
        x0: this.cam.x - this.w / (2 * z) - m,
        x1: this.cam.x + this.w / (2 * z) + m,
        y0: this.cam.y - this.h / (2 * z) - m,
        y1: this.cam.y + this.h / (2 * z) + m,
      };
    }

    drawFloors() {
      const ctx = this.ctx;
      const vb = this.viewBounds(400);
      for (const reg of D.REGIONS) {
        const b = reg.rect;
        if (b.x > vb.x1 || b.x + b.w < vb.x0 || b.y > vb.y1 || b.y + b.h < vb.y0) continue;
        ctx.fillStyle = this.ensureGrad(reg);
        ctx.fillRect(b.x, b.y, b.w, b.h);
        ctx.save();
        ctx.globalAlpha = 0.5;
        ctx.fillStyle = this.ensurePattern(reg);
        ctx.fillRect(b.x, b.y, b.w, b.h);
        ctx.restore();
        // 地面中央柔光
        if (reg.id === 'core' || reg.id === 'village') {
          const gr = ctx.createRadialGradient(b.x + b.w / 2, b.y + b.h / 2, 10, b.x + b.w / 2, b.y + b.h / 2, b.w * 0.55);
          gr.addColorStop(0, rgba(reg.palette.accent, reg.id === 'core' ? 0.13 : 0.08));
          gr.addColorStop(1, rgba(reg.palette.accent, 0));
          ctx.fillStyle = gr;
          ctx.fillRect(b.x, b.y, b.w, b.h);
        }
      }
    }

    drawCorridors() {
      const ctx = this.ctx;
      for (const c of D.CORRIDORS) {
        const b = c.rect;
        let base = '#4a4034', edge = '#2a231c', accent = '#7a6a52';
        if (c.kind === 'stone') { base = '#47464f'; edge = '#2a2930'; accent = '#6f6e7c'; }
        if (c.kind === 'sand') { base = '#8b7048'; edge = '#5d4a2e'; accent = '#b99a68'; }
        ctx.fillStyle = base;
        roundRect(ctx, b.x, b.y, b.w, b.h, 10);
        ctx.fill();
        ctx.strokeStyle = edge;
        ctx.lineWidth = 8;
        ctx.stroke();
        // 路肩植被与磨损
        const vertical = b.h > b.w;
        const len = vertical ? b.h : b.w;
        for (let i = 8; i < len; i += 26) {
          const side = (i / 26) % 2 === 0 ? -1 : 1;
          const bx = vertical ? b.x + (side < 0 ? 4 : b.w - 4) : b.x + i;
          const by = vertical ? b.y + i : b.y + (side < 0 ? 4 : b.h - 4);
          ctx.fillStyle = 'rgba(30,60,36,.5)';
          circle(ctx, bx, by, 4 + (i % 7));
          ctx.fillStyle = 'rgba(80,130,80,.25)';
          circle(ctx, bx - 2, by - 2, 2.5);
        }
        ctx.strokeStyle = rgba(accent, 0.4);
        ctx.lineWidth = 2;
        for (let i = 0; i < 5; i++) {
          const t = (i + 0.5) / 5;
          ctx.beginPath();
          if (b.w > b.h) {
            ctx.moveTo(b.x + 12, b.y + b.h * t);
            ctx.lineTo(b.x + b.w - 12, b.y + b.h * t + Math.sin(i) * 6);
          } else {
            ctx.moveTo(b.x + b.w * t, b.y + 12);
            ctx.lineTo(b.x + b.w * t + Math.cos(i) * 6, b.y + b.h - 12);
          }
          ctx.stroke();
        }
      }
    }

    drawRegionBorders() {
      const ctx = this.ctx;
      const vb = this.viewBounds(200);
      for (const reg of D.REGIONS) {
        const b = reg.rect;
        if (b.x > vb.x1 || b.x + b.w < vb.x0 || b.y > vb.y1 || b.y + b.h < vb.y0) continue;
        // 内部阴影
        const g = ctx.createLinearGradient(0, b.y, 0, b.y + 90);
        g.addColorStop(0, 'rgba(0,0,0,.32)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.fillRect(b.x, b.y, b.w, 90);
        ctx.strokeStyle = 'rgba(10,8,14,.85)';
        ctx.lineWidth = 16;
        ctx.strokeRect(b.x, b.y, b.w, b.h);
        ctx.strokeStyle = rgba(reg.palette.accent, 0.18);
        ctx.lineWidth = 2;
        ctx.strokeRect(b.x + 9, b.y + 9, b.w - 18, b.h - 18);
        // 边界雾带：让区域自然融入黑暗
        const fog = 'rgba(5,5,9,';
        const top = ctx.createLinearGradient(0, b.y - 150, 0, b.y + 6);
        top.addColorStop(0, fog + '0)'); top.addColorStop(1, fog + '.88)');
        ctx.fillStyle = top;
        ctx.fillRect(b.x - 30, b.y - 150, b.w + 60, 156);
        const bot = ctx.createLinearGradient(0, b.y + b.h + 150, 0, b.y + b.h - 6);
        bot.addColorStop(0, fog + '0)'); bot.addColorStop(1, fog + '.88)');
        ctx.fillStyle = bot;
        ctx.fillRect(b.x - 30, b.y + b.h - 6, b.w + 60, 156);
        const left = ctx.createLinearGradient(b.x - 150, 0, b.x + 6, 0);
        left.addColorStop(0, fog + '0)'); left.addColorStop(1, fog + '.88)');
        ctx.fillStyle = left;
        ctx.fillRect(b.x - 150, b.y - 20, 156, b.h + 40);
        const right = ctx.createLinearGradient(b.x + b.w + 150, 0, b.x + b.w - 6, 0);
        right.addColorStop(0, fog + '0)'); right.addColorStop(1, fog + '.88)');
        ctx.fillStyle = right;
        ctx.fillRect(b.x + b.w - 6, b.y - 20, 156, b.h + 40);
      }
    }

    drawRegionLabels() {
      const ctx = this.ctx;
      for (const reg of D.REGIONS) {
        if (reg.id === 'village') continue;
        if (!this.isVisible(reg.rect.x + reg.rect.w / 2, reg.rect.y + 110, 300)) continue;
        ctx.save();
        ctx.globalAlpha = 0.16;
        ctx.fillStyle = reg.palette.accent;
        ctx.textAlign = 'center';
        ctx.font = '700 44px "Songti SC", "Noto Serif SC", serif';
        ctx.fillText(reg.name, reg.rect.x + reg.rect.w / 2, reg.rect.y + 100);
        ctx.font = '500 15px "Songti SC", serif';
        ctx.fillText(`Lv.${reg.level[0]} - ${reg.level[1]}`, reg.rect.x + reg.rect.w / 2, reg.rect.y + 126);
        ctx.restore();
      }
    }

    drawWater() {
      const ctx = this.ctx;
      const reg = D.REGION_BY_ID.wetland;
      const b = reg.rect;
      if (!this.isVisible(b.x + b.w / 2, b.y + b.h / 2, 900)) return;
      const waterY = 3820;
      const g = ctx.createLinearGradient(0, waterY, 0, b.y + b.h);
      g.addColorStop(0, 'rgba(40,110,120,.18)');
      g.addColorStop(1, 'rgba(16,60,80,.5)');
      ctx.fillStyle = g;
      ctx.fillRect(b.x + 2, waterY, b.w - 4, b.y + b.h - waterY - 2);
      // 水波
      ctx.strokeStyle = 'rgba(180,240,255,.14)';
      ctx.lineWidth = 1.4;
      for (let i = 0; i < 22; i++) {
        const yy = waterY + 20 + (i * 37) % (b.h - (waterY - b.y) - 40);
        const xx = b.x + 40 + ((i * 173) % (b.w - 80));
        ctx.beginPath();
        ctx.ellipse(xx, yy, 30 + (i % 4) * 10, 6, 0, 0, Math.PI);
        ctx.stroke();
      }
      // 岸边
      ctx.strokeStyle = 'rgba(180,240,220,.25)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(b.x + 4, waterY + Math.sin(this.time * 0.7) * 2);
      for (let x = b.x + 4; x <= b.x + b.w - 4; x += 24) {
        ctx.lineTo(x, waterY + Math.sin(x * 0.02 + this.time * 0.8) * 3);
      }
      ctx.stroke();
    }

    /* ------------------------------- 装饰 ------------------------------- */
    drawDecor() {
      const ctx = this.ctx;
      const vb = this.viewBounds(80);
      for (const d of this.decor) {
        if (d.x < vb.x0 || d.x > vb.x1 || d.y < vb.y0 || d.y > vb.y1) continue;
        const s = d.s;
        switch (d.type) {
          case 'grass': {
            ctx.strokeStyle = 'rgba(190,230,140,.4)';
            ctx.lineWidth = 1.4;
            for (let i = -1; i <= 1; i++) {
              ctx.beginPath();
              ctx.moveTo(d.x + i * 3, d.y);
              ctx.quadraticCurveTo(d.x + i * 5, d.y - 8 * s, d.x + i * 7, d.y - 14 * s);
              ctx.stroke();
            }
            break;
          }
          case 'flower': {
            const cols = ['#ffe08a', '#ffb7d5', '#f7f2ff', '#ff9d6e'];
            const col = cols[Math.floor(d.c * cols.length)];
            ctx.fillStyle = 'rgba(140,190,120,.5)';
            ctx.fillRect(d.x - 1, d.y - 7 * s, 2, 7 * s);
            ctx.fillStyle = col;
            for (let i = 0; i < 4; i++) {
              const a = (i / 4) * TAU + this.time * 0.15;
              circle(ctx, d.x + Math.cos(a) * 3.4 * s, d.y - 8 * s + Math.sin(a) * 3.4 * s, 2.4 * s);
            }
            ctx.fillStyle = '#ffd45e';
            circle(ctx, d.x, d.y - 8 * s, 2 * s);
            break;
          }
          case 'bush': {
            ctx.fillStyle = 'rgba(24,60,36,.65)';
            circle(ctx, d.x, d.y, 12 * s);
            ctx.fillStyle = 'rgba(60,120,66,.7)';
            circle(ctx, d.x - 5 * s, d.y - 3 * s, 8 * s);
            circle(ctx, d.x + 6 * s, d.y - 2 * s, 7 * s);
            break;
          }
          case 'rock': {
            ctx.fillStyle = d.region === 'desert' ? '#8b7654' : '#5a5a62';
            ellipse(ctx, d.x, d.y, 9 * s, 6 * s, d.rot);
            ctx.fillStyle = 'rgba(255,255,255,.15)';
            ellipse(ctx, d.x - 2 * s, d.y - 2 * s, 4 * s, 2.4 * s);
            break;
          }
          case 'tree': {
            this.drawTree(d.x, d.y, s, d.c);
            break;
          }
          case 'fern': {
            ctx.strokeStyle = 'rgba(110,180,125,.4)';
            ctx.lineWidth = 1.6;
            for (let i = 0; i < 5; i++) {
              const a = -Math.PI / 2 + (i - 2) * 0.34;
              ctx.beginPath();
              ctx.moveTo(d.x, d.y);
              ctx.quadraticCurveTo(d.x + Math.cos(a) * 12 * s, d.y + Math.sin(a) * 16 * s, d.x + Math.cos(a) * 18 * s, d.y + Math.sin(a) * 22 * s);
              ctx.stroke();
            }
            break;
          }
          case 'mushroom': {
            const glowA = 0.35 + Math.sin(this.time * 2 + d.ph) * 0.15;
            glow(ctx, d.x, d.y - 4, 14 * s, '#7fe0ff', glowA);
            ctx.fillStyle = '#d8f6ff';
            ellipse(ctx, d.x, d.y - 5 * s, 4 * s, 2.6 * s);
            ctx.fillStyle = 'rgba(120,230,255,.8)';
            ctx.fillRect(d.x - 1, d.y - 4 * s, 2, 6 * s);
            break;
          }
          case 'root': {
            ctx.strokeStyle = 'rgba(60,40,30,.6)';
            ctx.lineWidth = 5 * s;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(d.x - 18 * s, d.y);
            ctx.quadraticCurveTo(d.x, d.y - 12 * s, d.x + 18 * s, d.y + 2);
            ctx.stroke();
            break;
          }
          case 'reed': {
            ctx.strokeStyle = 'rgba(150,200,150,.5)';
            ctx.lineWidth = 2;
            for (let i = 0; i < 3; i++) {
              ctx.beginPath();
              ctx.moveTo(d.x + i * 3, d.y + 4);
              ctx.quadraticCurveTo(d.x + i * 5, d.y - 14 * s, d.x + i * 2 + Math.sin(this.time + d.ph) * 3, d.y - 24 * s);
              ctx.stroke();
            }
            break;
          }
          case 'lily': {
            ctx.fillStyle = 'rgba(70,140,100,.7)';
            ellipse(ctx, d.x, d.y, 9 * s, 6 * s, d.rot);
            ctx.fillStyle = 'rgba(255,200,230,.9)';
            circle(ctx, d.x + 3, d.y - 3, 2.4 * s);
            break;
          }
          case 'pool': {
            ctx.fillStyle = 'rgba(20,60,70,.45)';
            ellipse(ctx, d.x, d.y, 26 * s, 14 * s, d.rot);
            ctx.strokeStyle = 'rgba(150,240,255,.2)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.ellipse(d.x, d.y, 22 * s, 11 * s, d.rot, 0, TAU);
            ctx.stroke();
            break;
          }
          case 'dune': {
            ctx.strokeStyle = 'rgba(240,210,150,.2)';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(d.x, d.y + 20 * s, 40 * s, Math.PI * 1.15, Math.PI * 1.85);
            ctx.stroke();
            ctx.strokeStyle = 'rgba(90,60,30,.2)';
            ctx.beginPath();
            ctx.arc(d.x, d.y + 26 * s, 40 * s, Math.PI * 1.15, Math.PI * 1.85);
            ctx.stroke();
            break;
          }
          case 'bone': {
            ctx.strokeStyle = 'rgba(230,220,200,.5)';
            ctx.lineWidth = 3 * s;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(d.x - 8 * s, d.y + 3);
            ctx.quadraticCurveTo(d.x, d.y - 4 * s, d.x + 9 * s, d.y + 2);
            ctx.stroke();
            circle(ctx, d.x - 9 * s, d.y + 3, 2 * s);
            circle(ctx, d.x + 10 * s, d.y + 2, 2 * s);
            break;
          }
          case 'shrub': {
            ctx.strokeStyle = 'rgba(150,120,70,.55)';
            ctx.lineWidth = 1.6;
            for (let i = 0; i < 5; i++) {
              const a = -Math.PI / 2 + (i - 2) * 0.4;
              ctx.beginPath();
              ctx.moveTo(d.x, d.y);
              ctx.lineTo(d.x + Math.cos(a) * 10 * s, d.y + Math.sin(a) * 13 * s);
              ctx.stroke();
            }
            break;
          }
          case 'giantpetal': {
            const col = ['#ffb7e8', '#e3c2ff', '#ffd6a8'][Math.floor(d.c * 3)];
            ctx.save();
            ctx.translate(d.x, d.y);
            ctx.rotate(d.rot);
            ctx.globalAlpha = 0.65;
            ctx.fillStyle = col;
            petalPath(ctx, 22 * s, 10 * s);
            ctx.fill();
            ctx.restore();
            break;
          }
          case 'rune': {
            const a = 0.18 + Math.sin(this.time * 1.2 + d.ph) * 0.1;
            ctx.strokeStyle = rgba('#ffb7f0', a);
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.arc(d.x, d.y, 16 * s, 0, TAU);
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(d.x - 8 * s, d.y);
            ctx.lineTo(d.x, d.y - 9 * s);
            ctx.lineTo(d.x + 8 * s, d.y);
            ctx.stroke();
            break;
          }
          case 'thorn': {
            ctx.strokeStyle = 'rgba(90,60,80,.7)';
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.moveTo(d.x - 14, d.y);
            ctx.quadraticCurveTo(d.x, d.y - 10 * s, d.x + 14, d.y + 4);
            ctx.stroke();
            ctx.fillStyle = 'rgba(180,120,160,.6)';
            for (let i = -1; i <= 1; i++) {
              ctx.beginPath();
              ctx.moveTo(d.x + i * 7, d.y - 2);
              ctx.lineTo(d.x + i * 7 + 3, d.y - 9);
              ctx.lineTo(d.x + i * 7 + 5, d.y - 2);
              ctx.fill();
            }
            break;
          }
          case 'sparkle': {
            const a = 0.3 + Math.sin(this.time * 2 + d.ph) * 0.25;
            ctx.fillStyle = rgba('#ffe6ff', a);
            circle(ctx, d.x, d.y, 1.6 * s);
            break;
          }
          case 'flowerbed': {
            ctx.fillStyle = 'rgba(30,25,40,.5)';
            roundRect(ctx, d.x - 18 * s, d.y - 10 * s, 36 * s, 20 * s, 4);
            ctx.fill();
            ctx.fillStyle = ['#ffb7d5', '#ffe08a', '#c9b6ff'][Math.floor(d.c * 3)];
            for (let i = 0; i < 6; i++) circle(ctx, d.x - 13 * s + i * 5 * s, d.y + Math.sin(i * 2) * 3, 2.4);
            break;
          }
          case 'lantern': {
            const fl = 0.6 + Math.sin(this.time * 5 + d.ph) * 0.2;
            glow(ctx, d.x, d.y - 20, 34 * s, '#ffb45c', 0.25 * fl);
            ctx.strokeStyle = '#3a2f2a';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(d.x, d.y);
            ctx.lineTo(d.x, d.y - 18 * s);
            ctx.stroke();
            ctx.fillStyle = '#ffcf7a';
            roundRect(ctx, d.x - 4 * s, d.y - 24 * s, 8 * s, 10 * s, 3);
            ctx.fill();
            break;
          }
          case 'crate': {
            ctx.fillStyle = '#4a3a2c';
            roundRect(ctx, d.x - 8 * s, d.y - 8 * s, 16 * s, 16 * s, 2);
            ctx.fill();
            ctx.strokeStyle = '#6d5540';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.moveTo(d.x - 8 * s, d.y);
            ctx.lineTo(d.x + 8 * s, d.y);
            ctx.stroke();
            break;
          }
          case 'patch': {
            const cols = { meadow: '#9fdc7a', forest: '#173a28', wetland: '#2b7f86', desert: '#d2ad70', core: '#c66bb8', village: '#b7a08a' };
            const col = cols[d.region] || '#ffffff';
            const rad = 50 * s;
            const g = ctx.createRadialGradient(d.x, d.y, 4, d.x, d.y, rad);
            g.addColorStop(0, rgba(col, 0.13));
            g.addColorStop(0.6, rgba(col, 0.07));
            g.addColorStop(1, rgba(col, 0));
            ctx.fillStyle = g;
            ellipse(ctx, d.x, d.y, rad, rad * 0.62, d.rot);
            break;
          }
          case 'edge': {
            const cols = { meadow: '#163a22', forest: '#0f2419', wetland: '#123238', desert: '#3a2c18', core: '#2b1535', village: '#1d1725' };
            const col = cols[d.region] || '#15121c';
            ctx.globalAlpha = 0.8;
            ctx.fillStyle = col;
            circle(ctx, d.x, d.y, 17 * s);
            circle(ctx, d.x - 10 * s, d.y + 2, 12 * s);
            circle(ctx, d.x + 10 * s, d.y + 1, 13 * s);
            ctx.globalAlpha = 0.35;
            ctx.fillStyle = 'rgba(160,200,160,.25)';
            circle(ctx, d.x - 4 * s, d.y - 5 * s, 5 * s);
            ctx.globalAlpha = 1;
            break;
          }
          case 'house': this.drawHouse(d); break;
          case 'well': this.drawWell(d.x, d.y); break;
          case 'sign': this.drawSign(d.x, d.y); break;
          case 'stall': this.drawStall(d.x, d.y); break;
          case 'bench': this.drawBench(d.x, d.y, d.rot); break;
          default: break;
        }
      }
    }

    drawTree(x, y, s, variant) {
      const ctx = this.ctx;
      const sway = Math.sin(this.time * 0.7 + x * 0.01) * 2;
      ctx.fillStyle = 'rgba(0,0,0,.25)';
      ellipse(ctx, x + 4, y + 4, 20 * s, 8 * s);
      ctx.fillStyle = '#3b2b21';
      ctx.fillRect(x - 3 * s, y - 22 * s, 6 * s, 24 * s);
      const cols = variant > 0.5 ? ['#1c3a2a', '#25503a', '#2f6647'] : ['#1a3328', '#22452f', '#2c5a3c'];
      const blobs = [[0, -32, 17], [-12, -24, 12], [12, -25, 13], [-4, -42, 11]];
      for (let i = 0; i < blobs.length; i++) {
        ctx.fillStyle = cols[i % cols.length];
        circle(ctx, x + blobs[i][0] * s + sway, y + blobs[i][1] * s, blobs[i][2] * s);
      }
      ctx.fillStyle = 'rgba(150,220,160,.08)';
      circle(ctx, x - 5 * s + sway, y - 40 * s, 8 * s);
    }

    drawLandmarks() {
      const ctx = this.ctx;
      const t = this.time;
      // 蜂巢
      const hive = { x: 3060, y: 3520 };
      if (this.isVisible(hive.x, hive.y, 300)) {
        glow(ctx, hive.x, hive.y, 120, '#ffcf5c', 0.12);
        ctx.fillStyle = '#7a5526';
        ellipse(ctx, hive.x, hive.y + 6, 52, 20, 0);
        for (let ring = 0; ring < 3; ring++) {
          for (let i = 0; i < 4 + ring * 2; i++) {
            const a = (i / (4 + ring * 2)) * Math.PI - Math.PI;
            const hx = hive.x + Math.cos(a) * (12 + ring * 13);
            const hy = hive.y + Math.sin(a) * (7 + ring * 7);
            ctx.fillStyle = ring % 2 ? '#c99536' : '#e0ae4b';
            this.hexagon(hx, hy, 8 - ring * 0.8);
          }
        }
        ctx.fillStyle = '#2a1c10';
        ellipse(ctx, hive.x, hive.y + 16, 7, 4);
      }
      // 蜈蚣王巢
      const nest = { x: 1650, y: 1500 };
      if (this.isVisible(nest.x, nest.y, 400)) {
        ctx.strokeStyle = 'rgba(140,180,150,.18)';
        ctx.lineWidth = 2;
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * TAU;
          ctx.beginPath();
          ctx.moveTo(nest.x + Math.cos(a) * 60, nest.y + Math.sin(a) * 60);
          ctx.lineTo(nest.x + Math.cos(a + 0.4) * 240, nest.y + Math.sin(a + 0.4) * 240);
          ctx.stroke();
        }
        ctx.strokeStyle = 'rgba(200,220,190,.2)';
        for (let i = 0; i < 5; i++) {
          circle(ctx, nest.x, nest.y, 30 + i * 26);
          ctx.stroke();
        }
        ctx.fillStyle = 'rgba(10,20,14,.5)';
        ellipse(ctx, nest.x, nest.y, 60, 46);
      }
      // 深潭
      const dw = { x: 1700, y: 3940 };
      if (this.isVisible(dw.x, dw.y, 400)) {
        ctx.fillStyle = 'rgba(10,40,55,.55)';
        ellipse(ctx, dw.x, dw.y, 130, 90);
        ctx.strokeStyle = 'rgba(120,220,255,.15)';
        ctx.lineWidth = 2;
        for (let i = 0; i < 4; i++) {
          const r = 30 + i * 22 + Math.sin(t * 0.8 + i) * 4;
          ctx.beginPath();
          ctx.ellipse(dw.x, dw.y, r, r * 0.68, 0, 0, TAU);
          ctx.stroke();
        }
      }
      // 沙漠遗迹
      const ru = { x: 4380, y: 1640 };
      if (this.isVisible(ru.x, ru.y, 400)) {
        ctx.fillStyle = 'rgba(60,42,26,.55)';
        ellipse(ctx, ru.x, ru.y, 110, 46);
        ctx.fillStyle = '#8a7146';
        for (let i = -1; i <= 1; i++) {
          const px = ru.x + i * 70;
          ctx.fillRect(px - 9, ru.y - 70 + Math.abs(i) * 14, 18, 70 - Math.abs(i) * 14);
          ctx.fillStyle = 'rgba(30,20,10,.35)';
          ctx.fillRect(px - 9, ru.y - 70 + Math.abs(i) * 14, 6, 70 - Math.abs(i) * 14);
          ctx.fillStyle = '#8a7146';
        }
      }
      // 花冠祭坛
      const al = { x: 3000, y: 2500 };
      if (this.isVisible(al.x, al.y, 500)) {
        glow(ctx, al.x, al.y, 260, '#ffb7f0', 0.1);
        ctx.strokeStyle = 'rgba(255,190,240,.22)';
        ctx.lineWidth = 2;
        for (let i = 0; i < 3; i++) {
          ctx.beginPath();
          ctx.arc(al.x, al.y, 120 + i * 34, 0, TAU);
          ctx.stroke();
        }
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * TAU + t * 0.03;
          const px = al.x + Math.cos(a) * 120;
          const py = al.y + Math.sin(a) * 120;
          ctx.save();
          ctx.translate(px, py);
          ctx.rotate(a);
          ctx.fillStyle = 'rgba(255,183,240,.28)';
          petalPath(ctx, 18, 8);
          ctx.fill();
          ctx.restore();
        }
      }
    }

    drawVillageHub() {
      const ctx = this.ctx;
      const cx = 3300, cy = 4830;
      const t = this.time;
      // 石板路
      const paths = [
        [3300, 4480, 3300, 4720],
        [3300, 4780, 2900, 4630], [3300, 4780, 3600, 4610],
        [3300, 4900, 2880, 5000], [3300, 4900, 3620, 5010],
      ];
      ctx.lineCap = 'round';
      for (const [x1, y1, x2, y2] of paths) {
        ctx.strokeStyle = 'rgba(18,14,22,.35)';
        ctx.lineWidth = 46;
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
        ctx.strokeStyle = 'rgba(150,134,118,.22)';
        ctx.lineWidth = 36;
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
        ctx.strokeStyle = 'rgba(214,192,164,.13)';
        ctx.lineWidth = 2;
        ctx.setLineDash([9, 9]);
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
        ctx.setLineDash([]);
      }
      // 广场
      const g = ctx.createRadialGradient(cx, cy, 20, cx, cy, 280);
      g.addColorStop(0, 'rgba(255,205,140,.13)');
      g.addColorStop(0.65, 'rgba(190,165,145,.09)');
      g.addColorStop(1, 'rgba(120,100,90,0)');
      ctx.fillStyle = g;
      circle(ctx, cx, cy, 280);
      ctx.fillStyle = 'rgba(122,106,96,.16)';
      circle(ctx, cx, cy, 210);
      ctx.strokeStyle = 'rgba(230,208,180,.09)';
      ctx.lineWidth = 2;
      for (let i = 0; i < 4; i++) {
        ctx.beginPath();
        ctx.arc(cx, cy, 52 + i * 46, 0, TAU);
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(230,208,180,.07)';
      for (let i = 0; i < 10; i++) {
        const a = (i / 16) * TAU;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * 52, cy + Math.sin(a) * 52);
        ctx.lineTo(cx + Math.cos(a) * 205, cy + Math.sin(a) * 205);
        ctx.stroke();
      }
      // 苔藓
      ctx.fillStyle = 'rgba(110,150,110,.08)';
      for (let i = 0; i < 10; i++) {
        const a = i * 2.4;
        ellipse(ctx, cx + Math.cos(a) * (60 + (i * 37) % 150), cy + Math.sin(a) * (50 + (i * 23) % 120), 22, 10, a);
      }
      // 篝火
      const fx = cx, fy = cy - 26;
      glow(ctx, fx, fy, 120, '#ff9a4a', 0.18);
      ctx.fillStyle = '#3a2a22';
      ellipse(ctx, fx, fy, 26, 11);
      ctx.fillStyle = '#5a4436';
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU;
        circle(ctx, fx + Math.cos(a) * 24, fy + Math.sin(a) * 11, 4);
      }
      const fl = 0.7 + Math.sin(t * 9) * 0.3;
      ctx.fillStyle = `rgba(255,150,60,${0.55 + fl * 0.25})`;
      ctx.beginPath();
      ctx.moveTo(fx - 9, fy);
      ctx.quadraticCurveTo(fx, fy - 40 * fl, fx + 9, fy);
      ctx.fill();
      ctx.fillStyle = `rgba(255,232,150,${fl})`;
      ctx.beginPath();
      ctx.moveTo(fx - 4, fy);
      ctx.quadraticCurveTo(fx, fy - 20 * fl, fx + 4, fy);
      ctx.fill();
      // 入口木门
      const gx = 3300, gy = 4510;
      ctx.fillStyle = '#3a2b22';
      ctx.fillRect(gx - 74, gy - 58, 12, 72);
      ctx.fillRect(gx + 62, gy - 58, 12, 72);
      ctx.fillStyle = '#4d3a2c';
      ctx.fillRect(gx - 84, gy - 66, 168, 12);
      ctx.strokeStyle = 'rgba(255,205,140,.28)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(gx - 84, gy - 66, 168, 12);
      ctx.fillStyle = '#ffda9a';
      for (const sx of [-46, 0, 46]) {
        glow(ctx, gx + sx, gy - 52, 26, '#ffc66e', 0.5);
        circle(ctx, gx + sx, gy - 52, 2.6);
      }
    }

    drawHouse(d) {
      const ctx = this.ctx;
      const { x, y, w, h } = d;
      ctx.fillStyle = 'rgba(0,0,0,.35)';
      ellipse(ctx, x + 6, y + h * 0.5, w * 0.62, h * 0.2);
      // 墙体
      const wall = ctx.createLinearGradient(0, y - h * 0.45, 0, y + h * 0.5);
      wall.addColorStop(0, '#6a5665');
      wall.addColorStop(1, '#3b2f3d');
      ctx.fillStyle = wall;
      roundRect(ctx, x - w / 2, y - h * 0.42, w, h * 0.9, 3);
      ctx.fill();
      // 木梁
      ctx.strokeStyle = 'rgba(30,20,26,.55)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(x - w / 2 + 4, y - h * 0.42);
      ctx.lineTo(x - w / 2 + 4, y + h * 0.48);
      ctx.moveTo(x + w / 2 - 4, y - h * 0.42);
      ctx.lineTo(x + w / 2 - 4, y + h * 0.48);
      ctx.stroke();
      // 屋顶
      const rh = h * 0.62;
      ctx.fillStyle = shade(d.roof, -28);
      ctx.beginPath();
      ctx.moveTo(x - w / 2 - 14, y - h * 0.36);
      ctx.lineTo(x, y - h * 0.36 - rh);
      ctx.lineTo(x + w / 2 + 14, y - h * 0.36);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = d.roof;
      ctx.beginPath();
      ctx.moveTo(x - w / 2 - 10, y - h * 0.38);
      ctx.lineTo(x, y - h * 0.38 - rh * 0.88);
      ctx.lineTo(x + w / 2 + 10, y - h * 0.38);
      ctx.lineTo(x + w / 2 - 4, y - h * 0.3);
      ctx.lineTo(x, y - h * 0.3 - rh * 0.6);
      ctx.lineTo(x - w / 2 + 4, y - h * 0.3);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,240,220,.16)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(x - w / 2 - 4, y - h * 0.38);
      ctx.lineTo(x, y - h * 0.38 - rh * 0.8);
      ctx.stroke();
      // 门
      ctx.fillStyle = '#2a1f26';
      ctx.beginPath();
      ctx.moveTo(x - 15, y + h * 0.48);
      ctx.lineTo(x - 15, y + h * 0.1);
      ctx.quadraticCurveTo(x, y - h * 0.02, x + 15, y + h * 0.1);
      ctx.lineTo(x + 15, y + h * 0.48);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(255,190,110,.18)';
      ctx.fillRect(x - 12, y + h * 0.16, 24, h * 0.3);
      // 窗
      for (const sx of [-1, 1]) {
        const wx = x + sx * w * 0.3;
        glow(ctx, wx, y - h * 0.16, 24, '#ffc66e', 0.4);
        ctx.fillStyle = '#ffd88a';
        ctx.fillRect(wx - 8, y - h * 0.22, 16, 12);
        ctx.strokeStyle = '#33241f';
        ctx.lineWidth = 1.4;
        ctx.strokeRect(wx - 8, y - h * 0.22, 16, 12);
        ctx.beginPath();
        ctx.moveTo(wx, y - h * 0.22);
        ctx.lineTo(wx, y - h * 0.22 + 12);
        ctx.stroke();
      }
      // 花箱
      ctx.fillStyle = '#3c5a3a';
      ctx.fillRect(x - 22, y - h * 0.06, 44, 6);
      for (let i = 0; i < 5; i++) {
        ctx.fillStyle = ['#ff9ec4', '#ffe08a', '#ffb7d5'][i % 3];
        circle(ctx, x - 18 + i * 9, y - h * 0.09, 2.6);
      }
    }

    drawWell(x, y) {
      const ctx = this.ctx;
      ctx.fillStyle = 'rgba(0,0,0,.3)';
      ellipse(ctx, x + 4, y + 12, 34, 14);
      ctx.fillStyle = '#4a4448';
      ellipse(ctx, x, y + 8, 30, 16);
      ctx.fillStyle = '#2b2629';
      ellipse(ctx, x, y + 8, 22, 10);
      ctx.strokeStyle = '#6f686a';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.ellipse(x, y + 8, 30, 16, 0, 0, TAU);
      ctx.stroke();
      ctx.fillStyle = '#3a2b22';
      ctx.fillRect(x - 22, y - 34, 5, 44);
      ctx.fillRect(x + 17, y - 34, 5, 44);
      ctx.fillStyle = '#5b4230';
      ctx.beginPath();
      ctx.moveTo(x - 32, y - 34);
      ctx.lineTo(x, y - 54);
      ctx.lineTo(x + 32, y - 34);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,220,160,.25)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(x, y + 8, 22, 0, TAU * 0.7);
      ctx.stroke();
    }

    drawSign(x, y) {
      const ctx = this.ctx;
      ctx.strokeStyle = '#3a2b22';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(x, y + 10);
      ctx.lineTo(x, y - 44);
      ctx.stroke();
      ctx.fillStyle = '#5a4432';
      roundRect(ctx, x - 42, y - 62, 84, 24, 4);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,220,170,.35)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = '#ffe3b0';
      ctx.textAlign = 'center';
      ctx.font = '600 10px "Songti SC", serif';
      ctx.fillText('安 全 区', x, y - 46);
    }

    drawStall(x, y) {
      const ctx = this.ctx;
      ctx.fillStyle = 'rgba(0,0,0,.28)';
      ellipse(ctx, x + 3, y + 16, 38, 10);
      ctx.fillStyle = '#4a3628';
      ctx.fillRect(x - 34, y, 68, 4);
      ctx.fillRect(x - 34, y + 4, 4, 18);
      ctx.fillRect(x + 30, y + 4, 4, 18);
      // 条纹遮阳棚
      for (let i = 0; i < 6; i++) {
        ctx.fillStyle = i % 2 ? '#c96a72' : '#f0d6b0';
        ctx.beginPath();
        ctx.moveTo(x - 38 + i * 13, y - 26);
        ctx.lineTo(x - 38 + (i + 1) * 13, y - 26);
        ctx.lineTo(x - 32 + (i + 1) * 13, y - 8);
        ctx.lineTo(x - 32 + i * 13, y - 8);
        ctx.closePath();
        ctx.fill();
      }
      ctx.fillStyle = '#6a4a34';
      ctx.fillRect(x - 36, y - 30, 72, 5);
      // 货品
      const cols = ['#ff9ec4', '#ffe08a', '#9fe8ff', '#b6ff9e'];
      for (let i = 0; i < 4; i++) {
        ctx.fillStyle = cols[i];
        circle(ctx, x - 24 + i * 15, y - 2, 4);
      }
      glow(ctx, x, y - 18, 40, '#ffcf8a', 0.18);
    }

    drawBench(x, y, rot) {
      const ctx = this.ctx;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate((rot || 0) * 0.1);
      ctx.fillStyle = 'rgba(0,0,0,.25)';
      ellipse(ctx, 3, 8, 28, 8);
      ctx.fillStyle = '#5a4432';
      roundRect(ctx, -26, -4, 52, 8, 2);
      ctx.fill();
      ctx.fillStyle = '#443326';
      ctx.fillRect(-22, 4, 4, 8);
      ctx.fillRect(18, 4, 4, 8);
      ctx.restore();
    }

    hexagon(x, y, r) {
      const ctx = this.ctx;
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU + Math.PI / 6;
        const px = x + Math.cos(a) * r, py = y + Math.sin(a) * r;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
    }

    /* ------------------------------ 世界事件视觉 ------------------------------ */
    drawStorm() {
      const ev = this.game.eventState && this.game.eventState.storm;
      if (!ev) return;
      const reg = D.REGION_BY_ID[ev.region];
      if (!reg) return;
      const b = reg.rect, vb = this.viewBounds(120), ctx = this.ctx, t = this.time;
      if (b.x > vb.x1 || b.x + b.w < vb.x0 || b.y > vb.y1 || b.y + b.h < vb.y0) return;
      ctx.save();
      ctx.beginPath();
      ctx.rect(b.x + 2, b.y + 2, b.w - 4, b.h - 4);
      ctx.clip();
      const g = ctx.createLinearGradient(b.x, b.y, b.x + b.w, b.y + b.h);
      g.addColorStop(0, 'rgba(255,160,210,.10)');
      g.addColorStop(0.5, 'rgba(255,210,150,.055)');
      g.addColorStop(1, 'rgba(190,150,255,.10)');
      ctx.fillStyle = g;
      ctx.fillRect(b.x, b.y, b.w, b.h);
      const cols = ['#ffb7d5', '#ffe08a', '#c9acff', '#fff1e2', '#ffc39d'];
      for (let i = 0; i < 58; i++) {
        // 固定种子 + 时间驱动的花瓣流；不进入游戏逻辑，可随帧自由飘动。
        const dir = i % 3 === 0 ? -1 : 1;
        const sp = 34 + (i % 7) * 13;
        const x = b.x + ((((i * 97.13) + t * sp * dir) % b.w) + b.w) % b.w;
        const y = ((((i * 137.3 + Math.sin(t * 0.8 + i) * 64 + t * 20) % b.h) + b.h) % b.h) + b.y;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(t * 1.1 * dir + i);
        ctx.scale(0.65 + (i % 4) * 0.18, 0.65 + (i % 4) * 0.18);
        ctx.globalAlpha = 0.42;
        ctx.fillStyle = cols[i % cols.length];
        petalPath(ctx, 9, 4.6);
        ctx.fill();
        ctx.restore();
      }
      ctx.strokeStyle = 'rgba(255,220,235,.10)';
      ctx.lineWidth = 1.2;
      for (let i = 0; i < 12; i++) {
        const y = b.y + ((i * 127 + t * 56) % b.h);
        ctx.beginPath();
        ctx.moveTo(b.x + ((i * 211) % b.w), y);
        ctx.quadraticCurveTo(b.x + b.w / 2, y - 24, b.x + b.w, y - 36);
        ctx.stroke();
      }
      ctx.restore();
    }

    drawSwarm() {
      const list = this.game.swarm || [];
      if (!list.length) return;
      const ctx = this.ctx, t = this.time;
      for (const sw of list) {
        if (sw.dead || !this.isVisible(sw.x, sw.y, 60)) continue;
        const wing = Math.sin(t * 42 + sw.phase) * 0.5;
        // 飞行拖尾
        const tg = ctx.createLinearGradient(sw.x, sw.y, sw.x - Math.cos(sw.angle) * 32, sw.y - Math.sin(sw.angle) * 32);
        tg.addColorStop(0, 'rgba(255,215,94,.32)');
        tg.addColorStop(1, 'rgba(255,215,94,0)');
        ctx.strokeStyle = tg;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(sw.x, sw.y);
        ctx.lineTo(sw.x - Math.cos(sw.angle) * 32, sw.y - Math.sin(sw.angle) * 32);
        ctx.stroke();
        ctx.save();
        ctx.translate(sw.x, sw.y);
        ctx.rotate(sw.angle);
        glow(ctx, 0, 0, 18, '#ffd75e', 0.28);
        ctx.fillStyle = 'rgba(255,250,220,.55)';
        ellipse(ctx, -1, -6, 8, 4, -0.5 + wing);
        ellipse(ctx, -1, 6, 8, 4, 0.5 - wing);
        ctx.fillStyle = '#ffd75e';
        ellipse(ctx, 0, 0, 9, 5.5, 0);
        ctx.fillStyle = '#3b2b20';
        ctx.fillRect(-3, -4.8, 2.2, 9.6);
        ctx.fillRect(2.2, -4.6, 2.2, 9.2);
        ctx.beginPath();
        ctx.moveTo(-8, 0); ctx.lineTo(-15, 0); ctx.lineTo(-8, 2.6); ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#ffe9a0';
        circle(ctx, 8.5, 0, 3.8);
        ctx.fillStyle = '#2b1b18';
        circle(ctx, 10.2, 0, 1.2);
        ctx.restore();
      }
    }

    /* ------------------------------- 生物绘制 ------------------------------- */
    drawEntities() {
      const g = this.game;
      const list = [];
      for (const c of g.creatures) {
        if (c.dead || !this.isVisible(c.x, c.y, 140)) continue;
        list.push({ y: c.y, kind: 'c', o: c });
      }
      if (!g.player.dead) list.push({ y: g.player.y, kind: 'p', o: g.player });
      list.sort((a, b) => a.y - b.y);
      for (const item of list) {
        if (item.kind === 'c') this.drawCreature(item.o);
        else this.drawPlayer(item.o);
      }
    }

    drawCreature(c) {
      const ctx = this.ctx;
      const t = this.time;
      const bob = c.z || 0;
      const hover = c.behavior === 'passive' ? 0 : Math.sin(t * 3 + c.id) * 1.2;
      // 阴影
      ctx.fillStyle = `rgba(0,0,0,${0.25 - bob * 0.002})`;
      ellipse(ctx, c.x + 3, c.y + c.r * 0.55, c.r * 0.95, c.r * 0.36);
      if (c.rainbow) {
        const hue = ((t * 72 + c.id * 31) % 360 + 360) % 360;
        const rg = ctx.createRadialGradient(c.x, c.y - bob, c.r * 0.4, c.x, c.y - bob, c.r + 22);
        rg.addColorStop(0, `hsla(${hue},100%,72%,.22)`);
        rg.addColorStop(1, `hsla(${hue},100%,72%,0)`);
        ctx.fillStyle = rg;
        circle(ctx, c.x, c.y - bob, c.r + 22);
        ctx.lineWidth = 2.4;
        ctx.strokeStyle = `hsla(${hue},95%,72%,.82)`;
        ctx.beginPath();
        ctx.arc(c.x, c.y - bob, c.r + 7 + Math.sin(t * 3 + c.id) * 1.5, 0, TAU);
        ctx.stroke();
        for (let k = 0; k < 6; k++) {
          const a = t * 1.4 + k * TAU / 6;
          ctx.fillStyle = `hsla(${(hue + k * 61) % 360},100%,75%,.78)`;
          circle(ctx, c.x + Math.cos(a) * (c.r + 12), c.y - bob + Math.sin(a) * (c.r + 12), 2.2);
        }
      }
      if (c.def.boss) {
        ctx.strokeStyle = rgba(c.def.color, 0.2);
        ctx.lineWidth = 2;
        const pr = c.r * 1.35 + Math.sin(t * 2) * 4;
        ctx.beginPath();
        ctx.arc(c.x, c.y, pr, 0, TAU);
        ctx.stroke();
      }
      const face = c.def.id === 'prisma' || c.behavior === 'passive'
        ? Math.atan2(c.y - this.game.player.y, c.x - this.game.player.x)
        : Math.atan2(this.game.player.y - c.y, this.game.player.x - c.x);
      ctx.save();
      ctx.translate(c.x, c.y - bob + hover);
      if (c.type === 'centipede' || c.type === 'centiking') {
        this.drawCentipede(c, face);
      } else {
        ctx.rotate(face + Math.PI / 2);
        this.creatureBody(c, t);
      }
      ctx.restore();
      if (c.hitFlash > 0) {
        ctx.globalAlpha = Math.min(0.65, c.hitFlash * 3);
        ctx.fillStyle = '#fff';
        circle(ctx, c.x, c.y - bob + hover, c.r * 0.9);
        ctx.globalAlpha = 1;
      }
      if (c.status.poison.t > 0) {
        ctx.fillStyle = 'rgba(150,255,90,.8)';
        for (let i = 0; i < 3; i++) {
          const a = t * 3 + i * 2.1;
          circle(ctx, c.x + Math.cos(a) * c.r * 0.7, c.y - c.r - 8 + Math.sin(a) * 3, 1.8);
        }
      }
      if (c.status.slow.amt > 0) {
        ctx.strokeStyle = 'rgba(150,220,255,.5)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(c.x, c.y, c.r + 3, 0, TAU);
        ctx.stroke();
      }
      // 血条
      if (!c.boss && (c.hp < c.maxHp || c.def.maxRarity === 'mythic' || c.rainbow)) {
        const w = Math.max(26, c.r * 2);
        const x = c.x - w / 2, y = c.y - c.r - bob - 12;
        ctx.fillStyle = 'rgba(0,0,0,.55)';
        roundRect(ctx, x, y, w, 4, 2);
        ctx.fill();
        ctx.fillStyle = c.hp / c.maxHp > 0.5 ? '#8fe07a' : c.hp / c.maxHp > 0.25 ? '#ffcf5c' : '#ff6b6b';
        roundRect(ctx, x, y, Math.max(0, w * (c.hp / c.maxHp)), 4, 2);
        ctx.fill();
      }
      const label = c.def.boss || c.def.id === 'prisma' || c.boss || c.rainbow;
      if (label) {
        ctx.textAlign = 'center';
        ctx.font = c.def.boss ? '700 13px "Songti SC", serif' : '500 11px "Songti SC", serif';
        const labelText = c.name || c.def.name;
        ctx.fillStyle = 'rgba(0,0,0,.5)';
        ctx.fillText(labelText, c.x + 1, c.y - c.r - bob - 18);
        ctx.fillStyle = c.rainbow ? '#ffeaa7' : c.def.color;
        ctx.fillText(labelText, c.x, c.y - c.r - bob - 19);
      }
    }

    creatureBody(c, t) {
      const ctx = this.ctx;
      const r = c.r;
      const col = c.def.color;
      const dark = shade(col, -45);
      const light = shade(col, 38);
      const legWiggle = Math.sin(t * 9 + c.id) * 0.4;
      switch (c.def.shape) {
        case 'ant': {
          ctx.strokeStyle = dark;
          ctx.lineWidth = Math.max(1.2, r * 0.14);
          for (let i = -1; i <= 1; i++) {
            for (const side of [-1, 1]) {
              ctx.beginPath();
              ctx.moveTo(i * r * 0.3, 0);
              ctx.lineTo(side * r * 0.9, i * r * 0.45 + legWiggle * 2);
              ctx.stroke();
            }
          }
          ctx.fillStyle = col;
          ellipse(ctx, 0, r * 0.35, r * 0.55, r * 0.62);
          circle(ctx, 0, -r * 0.45, r * 0.5);
          ctx.strokeStyle = dark;
          ctx.beginPath();
          ctx.moveTo(-r * 0.2, -r * 0.8);
          ctx.lineTo(-r * 0.55, -r * 1.25);
          ctx.moveTo(r * 0.2, -r * 0.8);
          ctx.lineTo(r * 0.55, -r * 1.25);
          ctx.stroke();
          break;
        }
        case 'ladybug': {
          ctx.fillStyle = dark;
          circle(ctx, 0, -r * 0.55, r * 0.42);
          ctx.fillStyle = col;
          ellipse(ctx, 0, r * 0.15, r * 0.85, r * 0.9);
          ctx.strokeStyle = dark;
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(0, -r * 0.7);
          ctx.lineTo(0, r * 1.0);
          ctx.stroke();
          ctx.fillStyle = '#1a1a20';
          for (const [sx, sy] of [[-0.45, -0.1], [0.45, -0.1], [-0.35, 0.45], [0.35, 0.45], [0, 0.2]]) {
            circle(ctx, sx * r, sy * r, r * 0.16);
          }
          ctx.fillStyle = light;
          ellipse(ctx, -r * 0.25, -r * 0.45, r * 0.18, r * 0.1);
          break;
        }
        case 'bee': {
          const flap = Math.sin(t * 30) * 0.4;
          ctx.fillStyle = 'rgba(220,240,255,.5)';
          ellipse(ctx, -r * 0.6, -r * 0.2, r * 0.65, r * 0.3, -0.5 + flap);
          ellipse(ctx, r * 0.6, -r * 0.2, r * 0.65, r * 0.3, 0.5 - flap);
          ctx.fillStyle = col;
          ellipse(ctx, 0, 0, r * 0.62, r * 0.9);
          ctx.fillStyle = '#2a2118';
          for (let i = -1; i <= 1; i++) {
            ctx.save();
            ctx.beginPath();
            ctx.ellipse(0, 0, r * 0.62, r * 0.9, 0, 0, TAU);
            ctx.clip();
            ctx.fillRect(-r, i * r * 0.42 - r * 0.1, r * 2, r * 0.22);
            ctx.restore();
          }
          ctx.fillStyle = '#2a2118';
          circle(ctx, 0, -r * 0.85, r * 0.36);
          ctx.fillStyle = col;
          circle(ctx, -r * 0.12, -r * 0.9, r * 0.1);
          circle(ctx, r * 0.12, -r * 0.9, r * 0.1);
          break;
        }
        case 'hopper': {
          ctx.fillStyle = col;
          ellipse(ctx, 0, 0, r * 0.42, r * 0.85);
          ctx.fillStyle = dark;
          ctx.beginPath();
          ctx.moveTo(-r * 0.25, r * 0.1);
          ctx.lineTo(-r * 1.1, r * 0.7);
          ctx.lineTo(-r * 0.3, r * 0.75);
          ctx.fill();
          ctx.beginPath();
          ctx.moveTo(r * 0.25, r * 0.1);
          ctx.lineTo(r * 1.1, r * 0.7);
          ctx.lineTo(r * 0.3, r * 0.75);
          ctx.fill();
          circle(ctx, 0, -r * 0.65, r * 0.34);
          ctx.fillStyle = '#202a14';
          circle(ctx, -r * 0.12, -r * 0.72, r * 0.09);
          circle(ctx, r * 0.12, -r * 0.72, r * 0.09);
          break;
        }
        case 'butterfly':
        case 'moth':
        case 'prisma': {
          const flap = Math.sin(t * 7 + c.id) * 0.55;
          const wingCol = c.def.shape === 'moth' ? '#d9d2b0' : col;
          for (const side of [-1, 1]) {
            ctx.save();
            ctx.scale(side, 1);
            ctx.rotate(flap * 0.3);
            const wg = ctx.createLinearGradient(0, 0, r * 1.6, 0);
            wg.addColorStop(0, rgba(wingCol, 0.95));
            wg.addColorStop(1, rgba(wingCol, 0.35));
            ctx.fillStyle = wg;
            ellipse(ctx, r * 0.8, -r * 0.35, r * 0.85, r * 0.55, -0.3);
            ellipse(ctx, r * 0.65, r * 0.3, r * 0.65, r * 0.45, 0.3);
            ctx.restore();
          }
          ctx.fillStyle = dark;
          ellipse(ctx, 0, 0, r * 0.14, r * 0.7);
          if (c.def.shape === 'prisma') {
            for (let i = 0; i < 4; i++) {
              ctx.fillStyle = rgba(['#ff9de0', '#ffe08a', '#9fe8ff', '#c7b3ff'][i], 0.8);
              circle(ctx, Math.cos(t * 2 + i) * r, Math.sin(t * 2 + i) * r * 0.6, 1.8);
            }
          }
          break;
        }
        case 'mole': {
          ctx.fillStyle = col;
          ellipse(ctx, 0, 0, r * 0.85, r * 1.0);
          ctx.fillStyle = dark;
          ellipse(ctx, 0, r * 0.75, r * 0.5, r * 0.2);
          ctx.fillStyle = '#e0a0a0';
          circle(ctx, 0, -r * 0.95, r * 0.18);
          ctx.strokeStyle = '#e8d8c0';
          ctx.lineWidth = 1.6;
          for (const side of [-1, 1]) {
            for (let i = 0; i < 3; i++) {
              ctx.beginPath();
              ctx.moveTo(side * r * 0.5, r * 0.4);
              ctx.lineTo(side * (r * 0.9 + i * 3), r * 0.3 + i * 4);
              ctx.stroke();
            }
          }
          ctx.fillStyle = '#1a1510';
          circle(ctx, -r * 0.18, -r * 0.45, r * 0.07);
          circle(ctx, r * 0.18, -r * 0.45, r * 0.07);
          break;
        }
        case 'bossbee': {
          const flap = Math.sin(t * 26) * 0.5;
          glow(ctx, 0, 0, r * 2.2, '#ffcf5c', 0.12);
          ctx.fillStyle = 'rgba(240,250,255,.4)';
          ellipse(ctx, -r * 0.7, -r * 0.2, r * 0.8, r * 0.4, -0.5 + flap);
          ellipse(ctx, r * 0.7, -r * 0.2, r * 0.8, r * 0.4, 0.5 - flap);
          ctx.fillStyle = col;
          ellipse(ctx, 0, 0, r * 0.7, r);
          ctx.save();
          ctx.beginPath();
          ctx.ellipse(0, 0, r * 0.7, r, 0, 0, TAU);
          ctx.clip();
          ctx.fillStyle = '#2a2118';
          for (let i = 0; i < 4; i++) ctx.fillRect(-r, -r + i * r * 0.45, r * 2, r * 0.18);
          ctx.restore();
          ctx.fillStyle = '#2a2118';
          circle(ctx, 0, -r * 0.9, r * 0.32);
          ctx.fillStyle = '#ffe066';
          for (let i = -1; i <= 1; i++) {
            ctx.beginPath();
            ctx.moveTo(i * r * 0.22, -r * 1.18);
            ctx.lineTo(i * r * 0.32, -r * 1.5);
            ctx.lineTo(i * r * 0.42, -r * 1.14);
            ctx.fill();
          }
          break;
        }
        case 'beetle': {
          ctx.fillStyle = dark;
          ellipse(ctx, 0, 0, r * 0.95, r * 1.05);
          ctx.fillStyle = col;
          ellipse(ctx, 0, -r * 0.1, r * 0.85, r * 0.85);
          ctx.strokeStyle = light;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(0, -r * 0.9);
          ctx.lineTo(0, r * 0.7);
          ctx.stroke();
          ctx.fillStyle = dark;
          ctx.beginPath();
          ctx.moveTo(-r * 0.2, -r * 1.0);
          ctx.lineTo(0, -r * 1.5);
          ctx.lineTo(r * 0.2, -r * 1.0);
          ctx.fill();
          break;
        }
        case 'hornet': {
          const flap = Math.sin(t * 32) * 0.5;
          ctx.fillStyle = 'rgba(230,240,255,.35)';
          ellipse(ctx, -r * 0.55, -r * 0.1, r * 0.55, r * 0.25, -0.6 + flap);
          ellipse(ctx, r * 0.55, -r * 0.1, r * 0.55, r * 0.25, 0.6 - flap);
          ctx.fillStyle = col;
          ellipse(ctx, 0, 0, r * 0.45, r * 1.05);
          ctx.fillStyle = '#2a2118';
          for (let i = 0; i < 3; i++) {
            ctx.save();
            ctx.beginPath(); ctx.ellipse(0, 0, r * 0.45, r * 1.05, 0, 0, TAU); ctx.clip();
            ctx.fillRect(-r, -r * 0.7 + i * r * 0.5, r * 2, r * 0.14);
            ctx.restore();
          }
          ctx.fillStyle = '#2a2118';
          circle(ctx, 0, -r * 1.0, r * 0.28);
          break;
        }
        case 'spider': {
          ctx.strokeStyle = dark;
          ctx.lineWidth = Math.max(1.2, r * 0.1);
          for (let i = 0; i < 4; i++) {
            for (const side of [-1, 1]) {
              const a = -0.7 + i * 0.45 + legWiggle * 0.2;
              ctx.beginPath();
              ctx.moveTo(0, 0);
              ctx.quadraticCurveTo(side * r * 0.8, -r * 0.4 + i * r * 0.25, side * r * 1.2, Math.sin(a) * r * 0.9);
              ctx.stroke();
            }
          }
          ctx.fillStyle = col;
          ellipse(ctx, 0, r * 0.25, r * 0.6, r * 0.75);
          circle(ctx, 0, -r * 0.5, r * 0.4);
          ctx.fillStyle = '#ffd75e';
          for (const sx of [-0.12, 0.12]) {
            circle(ctx, sx * r, -r * 0.65, r * 0.07);
          }
          break;
        }
        case 'treant': {
          ctx.fillStyle = '#3a2a1e';
          ctx.fillRect(-r * 0.18, -r * 0.2, r * 0.36, r * 1.0);
          ctx.fillStyle = col;
          circle(ctx, 0, -r * 0.35, r * 0.75);
          ctx.fillStyle = shade(col, 30);
          circle(ctx, -r * 0.35, -r * 0.55, r * 0.4);
          circle(ctx, r * 0.35, -r * 0.45, r * 0.42);
          ctx.fillStyle = '#ffe9a8';
          circle(ctx, -r * 0.18, -r * 0.25, r * 0.08);
          circle(ctx, r * 0.18, -r * 0.25, r * 0.08);
          ctx.strokeStyle = 'rgba(40,70,40,.6)';
          ctx.lineWidth = 2;
          for (let i = 0; i < 3; i++) {
            ctx.beginPath();
            ctx.moveTo(-r * 0.6, r * 0.4 + i * 4);
            ctx.quadraticCurveTo(0, r * 0.6 + i * 5, r * 0.6, r * 0.3 + i * 4);
            ctx.stroke();
          }
          break;
        }
        case 'frog':
        case 'bossfrog': {
          const isBoss = c.def.shape === 'bossfrog';
          const rr = r;
          if (isBoss) glow(ctx, 0, 0, r * 1.8, '#7fe0d6', 0.12);
          ctx.fillStyle = col;
          ellipse(ctx, 0, r * 0.1, rr * 0.95, rr * 0.85);
          ctx.fillStyle = light;
          ellipse(ctx, 0, r * 0.15, rr * 0.6, rr * 0.5);
          ctx.fillStyle = '#fff';
          circle(ctx, -rr * 0.38, -rr * 0.55, rr * 0.3);
          circle(ctx, rr * 0.38, -rr * 0.55, rr * 0.3);
          ctx.fillStyle = '#1a2214';
          circle(ctx, -rr * 0.38, -rr * 0.58, rr * 0.14);
          circle(ctx, rr * 0.38, -rr * 0.58, rr * 0.14);
          ctx.strokeStyle = dark;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(0, rr * 0.15, rr * 0.35, 0.2, Math.PI - 0.2);
          ctx.stroke();
          if (isBoss) {
            ctx.fillStyle = '#ffe066';
            for (let i = -1; i <= 1; i++) {
              ctx.beginPath();
              ctx.moveTo(i * rr * 0.25 - rr * 0.1, -rr * 0.95);
              ctx.lineTo(i * rr * 0.25, -rr * 1.25);
              ctx.lineTo(i * rr * 0.25 + rr * 0.1, -rr * 0.95);
              ctx.fill();
            }
          }
          break;
        }
        case 'strider': {
          ctx.strokeStyle = dark;
          ctx.lineWidth = 1.4;
          for (let i = 0; i < 3; i++) {
            for (const side of [-1, 1]) {
              ctx.beginPath();
              ctx.moveTo(0, 0);
              ctx.lineTo(side * r * (0.8 + i * 0.2), (i - 1) * r * 0.5 + Math.sin(t * 8 + i) * 2);
              ctx.stroke();
            }
          }
          ctx.fillStyle = col;
          ellipse(ctx, 0, 0, r * 0.28, r * 0.75);
          circle(ctx, 0, -r * 0.65, r * 0.22);
          break;
        }
        case 'leech': {
          ctx.fillStyle = col;
          for (let i = 0; i < 4; i++) {
            circle(ctx, Math.sin(t * 4 + i) * 2, r * (0.5 - i * 0.3), r * (0.42 - i * 0.05));
          }
          ctx.fillStyle = dark;
          circle(ctx, 0, -r * 0.55, r * 0.12);
          break;
        }
        case 'dragonfly': {
          const flap = Math.sin(t * 40) * 0.6;
          ctx.fillStyle = 'rgba(200,255,255,.35)';
          ellipse(ctx, -r * 0.7, -r * 0.2, r * 0.85, r * 0.22, -0.4 + flap);
          ellipse(ctx, r * 0.7, -r * 0.2, r * 0.85, r * 0.22, 0.4 - flap);
          ellipse(ctx, -r * 0.55, r * 0.15, r * 0.6, r * 0.18, -0.3 - flap);
          ellipse(ctx, r * 0.55, r * 0.15, r * 0.6, r * 0.18, 0.3 + flap);
          ctx.fillStyle = col;
          ellipse(ctx, 0, 0, r * 0.2, r * 0.95);
          circle(ctx, 0, -r * 0.95, r * 0.26);
          break;
        }
        case 'mantis': {
          ctx.fillStyle = col;
          ellipse(ctx, 0, r * 0.1, r * 0.35, r * 0.9);
          ctx.fillStyle = light;
          ctx.beginPath();
          ctx.moveTo(-r * 0.2, -r * 0.2);
          ctx.lineTo(-r * 0.9, -r * 0.9);
          ctx.lineTo(-r * 0.5, -r * 0.1);
          ctx.fill();
          ctx.beginPath();
          ctx.moveTo(r * 0.2, -r * 0.2);
          ctx.lineTo(r * 0.9, -r * 0.9);
          ctx.lineTo(r * 0.5, -r * 0.1);
          ctx.fill();
          ctx.fillStyle = dark;
          circle(ctx, 0, -r * 0.6, r * 0.28);
          ctx.fillStyle = '#d8ffb0';
          circle(ctx, -r * 0.1, -r * 0.66, r * 0.07);
          circle(ctx, r * 0.1, -r * 0.66, r * 0.07);
          break;
        }
        case 'scorpion': {
          ctx.strokeStyle = col;
          ctx.lineWidth = r * 0.22;
          ctx.beginPath();
          ctx.moveTo(0, r * 0.4);
          ctx.quadraticCurveTo(r * 0.9, r * 0.5, r * 0.9, -r * 0.6);
          ctx.stroke();
          ctx.fillStyle = col;
          ctx.beginPath();
          ctx.moveTo(r * 0.9, -r * 0.7);
          ctx.lineTo(r * 1.15, -r * 1.0);
          ctx.lineTo(r * 0.7, -r * 0.95);
          ctx.fill();
          ellipse(ctx, 0, 0, r * 0.55, r * 0.8);
          ctx.strokeStyle = dark;
          ctx.lineWidth = 1.4;
          for (let i = 0; i < 3; i++) {
            for (const side of [-1, 1]) {
              ctx.beginPath();
              ctx.moveTo(side * r * 0.3, r * 0.2);
              ctx.lineTo(side * r * (0.8 + i * 0.1), r * (0.3 + i * 0.15));
              ctx.stroke();
            }
          }
          ctx.fillStyle = '#ffe066';
          circle(ctx, -r * 0.15, -r * 0.5, r * 0.07);
          circle(ctx, r * 0.15, -r * 0.5, r * 0.07);
          break;
        }
        case 'rollbeetle': {
          ctx.fillStyle = col;
          circle(ctx, 0, 0, r * 0.95);
          ctx.strokeStyle = dark;
          ctx.lineWidth = 1.6;
          for (let i = 0; i < 3; i++) {
            ctx.beginPath();
            ctx.arc(0, 0, r * (0.3 + i * 0.25), 0.2, Math.PI - 0.2);
            ctx.stroke();
          }
          ctx.fillStyle = light;
          circle(ctx, -r * 0.25, -r * 0.3, r * 0.2);
          break;
        }
        case 'snake': {
          ctx.strokeStyle = col;
          ctx.lineWidth = r * 0.55;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(0, r * 1.2);
          ctx.bezierCurveTo(-r, r * 0.7, r, r * 0.2, 0, -r * 0.2);
          ctx.stroke();
          ctx.fillStyle = col;
          ellipse(ctx, 0, -r * 0.6, r * 0.5, r * 0.42);
          ctx.fillStyle = '#2a1f14';
          circle(ctx, -r * 0.18, -r * 0.7, r * 0.07);
          circle(ctx, r * 0.18, -r * 0.7, r * 0.07);
          ctx.strokeStyle = '#ff7a8a';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(0, -r * 0.95);
          ctx.lineTo(0, -r * 1.15);
          ctx.stroke();
          break;
        }
        case 'vulture': {
          const flap = Math.sin(t * 6) * 0.25;
          ctx.fillStyle = dark;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.quadraticCurveTo(-r * 1.4, -r * 0.5 - flap * r, -r * 1.5, r * 0.4);
          ctx.quadraticCurveTo(-r * 0.6, r * 0.2, 0, r * 0.3);
          ctx.fill();
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.quadraticCurveTo(r * 1.4, -r * 0.5 - flap * r, r * 1.5, r * 0.4);
          ctx.quadraticCurveTo(r * 0.6, r * 0.2, 0, r * 0.3);
          ctx.fill();
          ctx.fillStyle = col;
          ellipse(ctx, 0, 0, r * 0.4, r * 0.7);
          ctx.fillStyle = '#e8b060';
          ctx.beginPath();
          ctx.moveTo(0, -r * 0.6);
          ctx.lineTo(-r * 0.14, -r * 0.85);
          ctx.lineTo(r * 0.14, -r * 0.85);
          ctx.fill();
          break;
        }
        case 'antlion': {
          ctx.fillStyle = 'rgba(80,60,30,.55)';
          ellipse(ctx, 0, r * 0.5, r * 1.3, r * 0.55);
          ctx.fillStyle = col;
          ellipse(ctx, 0, 0, r * 0.7, r * 0.6);
          ctx.fillStyle = dark;
          for (const side of [-1, 1]) {
            ctx.beginPath();
            ctx.moveTo(side * r * 0.3, -r * 0.2);
            ctx.lineTo(side * r * 0.95, -r * 0.85);
            ctx.lineTo(side * r * 0.55, r * 0.05);
            ctx.fill();
          }
          break;
        }
        case 'bossworm': {
          const hidden = c.untargetable;
          if (hidden) {
            ctx.fillStyle = 'rgba(150,110,60,.5)';
            for (let i = 0; i < 3; i++) ellipse(ctx, Math.sin(t * 3 + i) * 10, r * 0.8 + i * 6, r * 0.6 - i * 8, 8);
          } else {
            ctx.fillStyle = col;
            for (let i = 3; i >= 0; i--) {
              circle(ctx, Math.sin(t * 2 + i) * 4, r * (0.3 - i * 0.22), r * (0.85 - i * 0.12));
            }
            ctx.fillStyle = '#3a2414';
            ellipse(ctx, 0, -r * 0.55, r * 0.4, r * 0.32);
            ctx.fillStyle = '#ffe066';
            for (const sx of [-0.18, 0.18]) circle(ctx, sx * r, -r * 0.62, r * 0.07);
            ctx.fillStyle = '#f5e0b0';
            for (let i = -2; i <= 2; i++) {
              ctx.beginPath();
              ctx.moveTo(i * r * 0.16, -r * 0.8);
              ctx.lineTo(i * r * 0.16 + r * 0.06, -r * 0.98);
              ctx.lineTo(i * r * 0.16 + r * 0.12, -r * 0.8);
              ctx.fill();
            }
          }
          break;
        }
        case 'vine': {
          ctx.strokeStyle = col;
          ctx.lineWidth = 5;
          ctx.beginPath();
          ctx.arc(0, 0, r * 0.8, 0, TAU);
          ctx.stroke();
          ctx.strokeStyle = dark;
          ctx.lineWidth = 2;
          for (let i = 0; i < 8; i++) {
            const a = (i / 8) * TAU + t * 0.2;
            ctx.beginPath();
            ctx.moveTo(Math.cos(a) * r * 0.5, Math.sin(a) * r * 0.5);
            ctx.lineTo(Math.cos(a) * r * 1.1, Math.sin(a) * r * 1.1);
            ctx.stroke();
          }
          ctx.fillStyle = '#ff7a8a';
          circle(ctx, 0, 0, r * 0.28);
          break;
        }
        case 'guard': {
          ctx.fillStyle = col;
          ellipse(ctx, 0, r * 0.15, r * 0.45, r * 0.75);
          ctx.fillStyle = '#e8d8ff';
          circle(ctx, 0, -r * 0.55, r * 0.35);
          ctx.fillStyle = '#7a5aa0';
          ctx.beginPath();
          ctx.moveTo(-r * 0.4, -r * 0.75);
          ctx.lineTo(0, -r * 1.15);
          ctx.lineTo(r * 0.4, -r * 0.75);
          ctx.fill();
          ctx.strokeStyle = '#e8d8ff';
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.moveTo(r * 0.55, r * 0.4);
          ctx.lineTo(r * 0.95, -r * 0.75);
          ctx.stroke();
          break;
        }
        case 'carnivore': {
          ctx.fillStyle = col;
          for (let i = 0; i < 8; i++) {
            const a = (i / 8) * TAU + t * 0.1;
            ctx.save();
            ctx.rotate(a);
            ctx.fillStyle = i % 2 ? col : dark;
            petalPath(ctx, r * 0.95, r * 0.32);
            ctx.fill();
            ctx.restore();
          }
          ctx.fillStyle = '#2a0e18';
          circle(ctx, 0, 0, r * 0.55);
          ctx.fillStyle = '#ffe0e8';
          for (let i = 0; i < 8; i++) {
            const a = (i / 8) * TAU;
            ctx.beginPath();
            ctx.moveTo(Math.cos(a) * r * 0.5, Math.sin(a) * r * 0.5);
            ctx.lineTo(Math.cos(a + 0.15) * r * 0.28, Math.sin(a + 0.15) * r * 0.28);
            ctx.lineTo(Math.cos(a - 0.15) * r * 0.28, Math.sin(a - 0.15) * r * 0.28);
            ctx.fill();
          }
          break;
        }
        case 'bossflower': {
          this.drawGiantFlower(0, 0, 1, c);
          break;
        }
        default: {
          ctx.fillStyle = col;
          circle(ctx, 0, 0, r);
          break;
        }
      }
    }

    drawGiantFlower(x, y, s, c) {
      const ctx = this.ctx;
      const t = this.time;
      const r = (c && c.r) || 60;
      const phase = c ? c.phase : 1;
      ctx.save();
      ctx.translate(x, y);
      glow(ctx, 0, 0, r * 2.2, phase === 3 ? '#ffffff' : '#ffb7f0', 0.1);
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * TAU + Math.sin(t * 0.2 + i) * 0.05;
        ctx.save();
        ctx.rotate(a);
        ctx.fillStyle = i % 2 ? 'rgba(255,183,240,.65)' : 'rgba(220,150,255,.55)';
        petalPath(ctx, r * 1.1, r * 0.38);
        ctx.fill();
        ctx.restore();
      }
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU - t * 0.1;
        ctx.save();
        ctx.rotate(a);
        ctx.fillStyle = 'rgba(255,220,250,.7)';
        petalPath(ctx, r * 0.65, r * 0.28);
        ctx.fill();
        ctx.restore();
      }
      const coreCol = phase === 3 ? '#fff6c8' : '#ffd9f2';
      glow(ctx, 0, 0, r * 0.8, coreCol, 0.8);
      ctx.fillStyle = coreCol;
      circle(ctx, 0, 0, r * 0.36);
      if (phase === 3) {
        ctx.strokeStyle = 'rgba(255,255,255,.6)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.5 + Math.sin(t * 4) * 6, 0, TAU);
        ctx.stroke();
      }
      ctx.restore();
    }

    drawCentipede(c, face) {
      const ctx = this.ctx;
      const segs = c.segTrail;
      if (!segs || !segs.length) return;
      const aliveCount = c.parts ? c.parts.filter((x) => x.alive).length : segs.length;
      const drawCount = c.parts ? Math.min(segs.length, Math.max(2, aliveCount)) : segs.length;
      for (let i = drawCount - 1; i >= 1; i--) {
        const s = segs[i];
        const alive = c.parts ? c.parts[c.parts.length - 1 - (i % c.parts.length)] : null;
        const rad = c.r * 0.55 * (1 - i * 0.035);
        ctx.fillStyle = i % 2 ? shade(c.def.color, -25) : c.def.color;
        ctx.globalAlpha = 0.9;
        ellipse(ctx, s.x - c.x, s.y - c.y, rad, rad * 0.8);
        ctx.globalAlpha = 1;
        ctx.strokeStyle = 'rgba(0,0,0,.4)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(s.x - c.x - rad, s.y - c.y);
        ctx.lineTo(s.x - c.x + rad, s.y - c.y);
        ctx.stroke();
      }
      // 头
      ctx.fillStyle = c.def.color;
      ellipse(ctx, 0, 0, c.r * 0.75, c.r * 0.6);
      ctx.fillStyle = '#2a1a10';
      circle(ctx, -c.r * 0.25, -c.r * 0.3, c.r * 0.12);
      circle(ctx, c.r * 0.25, -c.r * 0.3, c.r * 0.12);
      ctx.strokeStyle = '#e0b070';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-c.r * 0.4, c.r * 0.2);
      ctx.lineTo(-c.r * 0.9, c.r * 0.6);
      ctx.moveTo(c.r * 0.4, c.r * 0.2);
      ctx.lineTo(c.r * 0.9, c.r * 0.6);
      ctx.stroke();
      if (c.def.boss) {
        ctx.fillStyle = '#ffe066';
        for (let i = -1; i <= 1; i++) circle(ctx, i * c.r * 0.3, -c.r * 0.7, c.r * 0.1);
      }
    }

    /* ------------------------------- 玩家 ------------------------------- */
    drawPlayer(p) {
      const ctx = this.ctx;
      const t = this.time;
      if (p.dead) return;
      // 阴影
      ctx.fillStyle = 'rgba(0,0,0,.3)';
      ellipse(ctx, p.x + 3, p.y + 10, 16, 7);
      // 护盾
      if (p.shield > 0 || p.bubbleCharges > 0) {
        ctx.strokeStyle = 'rgba(160,230,255,.45)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 26 + Math.sin(t * 3) * 2, 0, TAU);
        ctx.stroke();
        ctx.fillStyle = 'rgba(160,230,255,.05)';
        circle(ctx, p.x, p.y, 26);
      }
      // 无敌闪烁
      const blink = p.invuln > 0 && Math.floor(t * 12) % 2 === 0;
      ctx.save();
      ctx.translate(p.x, p.y - 4);
      ctx.globalAlpha = blink ? 0.55 : 1;
      // 底部叶片
      ctx.fillStyle = '#4f9a5e';
      for (let i = 0; i < 6; i++) {
        ctx.save();
        ctx.rotate((i / 6) * TAU + Math.sin(t * 1.2) * 0.04);
        ctx.beginPath();
        ctx.ellipse(0, 15, 4.5, 9, 0, 0, TAU);
        ctx.fill();
        ctx.restore();
      }
      // 花身
      const cols = ['#ffd6ea', '#ffc0dd', '#ffe3f2', '#ffb3d6'];
      for (let i = 0; i < 8; i++) {
        ctx.save();
        ctx.rotate((i / 8) * TAU + t * 0.25);
        ctx.fillStyle = cols[i % cols.length];
        petalPath(ctx, 15, 9);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,.25)';
        ctx.lineWidth = 0.8;
        ctx.stroke();
        ctx.restore();
      }
      glow(ctx, 0, 0, 16, '#ffe0a3', 0.45);
      ctx.fillStyle = '#ffd45e';
      circle(ctx, 0, 0, 6.5);
      ctx.fillStyle = '#fff3c4';
      circle(ctx, -2, -2, 2.4);
      if (p.hitFlash > 0) {
        ctx.globalAlpha = p.hitFlash * 2;
        ctx.fillStyle = '#ff6b6b';
        circle(ctx, 0, 0, 18);
      }
      ctx.restore();
      // 状态
      if (p.status.grab.t > 0) {
        ctx.strokeStyle = 'rgba(180,80,110,.7)';
        ctx.lineWidth = 3;
        for (let i = 0; i < 4; i++) {
          const a = t * 2 + (i / 4) * TAU;
          ctx.beginPath();
          ctx.arc(p.x, p.y, 22, a, a + 0.8);
          ctx.stroke();
        }
      }
      if (p.phaseReady) {
        ctx.strokeStyle = 'rgba(255,157,224,.35)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 30, t, t + 2.2);
        ctx.stroke();
      }
      // 花瓣
      this.drawPetals(p);
    }

    drawPetals(p) {
      const ctx = this.ctx;
      const layout = this.game.getPetalLayout();
      for (const L of layout) {
        const { it, def, x, y, ang } = L;
        const rar = D.RARITIES[it.rarity];
        const scale = (it.hitFx > 0 ? 0.72 : 1) * (1.32 + it.rarity * 0.008);
        // 高稀有度尾迹
        if (it.rarity >= 5) {
          for (let k = 1; k <= 3; k++) {
            const a2 = ang - k * 0.18;
            ctx.fillStyle = rgba(rar.color, 0.16 / k);
            circle(ctx, p.x + Math.cos(a2) * 24, p.y + Math.sin(a2) * 24, 3.4);
          }
        }
        if (this.game.selectedSlot === L.index) {
          ctx.strokeStyle = 'rgba(255, 226, 168, .85)';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(x, y, 12, 0, TAU);
          ctx.stroke();
        }
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(ang + Math.PI / 2);
        ctx.scale(scale, scale);
        if (it.rarity >= 3) {
          glow(ctx, 0, 0, 16, rar.color, 0.35);
        }
        const col = def.color;
        ctx.fillStyle = col;
        petalPath(ctx, 8.5, 5.2);
        ctx.fill();
        ctx.strokeStyle = rar.color;
        ctx.lineWidth = 1.4;
        ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,.35)';
        ellipse(ctx, -1.4, -2, 1.5, 3.5, 0.4);
        // 材料花瓣核
        if (def.mode === 'material') {
          ctx.strokeStyle = '#fff';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.arc(0, 0, 2.4, 0, TAU);
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    /* ------------------------------- 拾取 / 投射 / 特效 ------------------------------- */
    drawPickups() {
      const ctx = this.ctx;
      const t = this.time;
      for (const pk of this.game.pickups) {
        if (!this.isVisible(pk.x, pk.y, 50)) continue;
        const bob = Math.sin(t * 3 + pk.id) * 3;
        if (pk.kind === 'petal') {
          const rar = D.RARITIES[pk.rarity];
          glow(ctx, pk.x, pk.y, 16 + pk.rarity * 1.5, rar.color, 0.35);
          const def = D.PETAL_BY_ID[pk.petalId];
          ctx.save();
          ctx.translate(pk.x, pk.y - 4 + bob);
          ctx.rotate(t * 0.8 + pk.id);
          ctx.fillStyle = def ? def.color : '#fff';
          petalPath(ctx, 7, 4);
          ctx.fill();
          ctx.strokeStyle = rar.color;
          ctx.lineWidth = 1.6;
          ctx.stroke();
          ctx.restore();
          // 光柱
          const g = ctx.createLinearGradient(pk.x, pk.y - 30, pk.x, pk.y + 6);
          g.addColorStop(0, rgba(rar.color, 0));
          g.addColorStop(1, rgba(rar.color, 0.18));
          ctx.fillStyle = g;
          ctx.fillRect(pk.x - 2, pk.y - 30, 4, 36);
          if (pk.rarity >= 3 || dist2(pk.x, pk.y, this.game.player.x, this.game.player.y) < 140 * 140) {
            ctx.textAlign = 'center';
            ctx.font = '500 10px "Songti SC", serif';
            ctx.fillStyle = rar.color;
            ctx.fillText(`${rar.name}·${def.name}`, pk.x, pk.y - 20 + bob);
          }
        } else {
          const m = D.MATERIAL_BY_ID[pk.materialId];
          glow(ctx, pk.x, pk.y, 14, m.color, 0.4);
          ctx.fillStyle = m.color;
          ctx.save();
          ctx.translate(pk.x, pk.y - 3 + bob);
          ctx.rotate(t);
          ctx.fillRect(-3, -3, 6, 6);
          ctx.restore();
          ctx.textAlign = 'center';
          ctx.font = '500 10px "Songti SC", serif';
          ctx.fillStyle = m.color;
          ctx.fillText(m.name, pk.x, pk.y - 16 + bob);
        }
      }
    }

    drawHazards() {
      const ctx = this.ctx;
      const t = this.time;
      for (const h of this.game.hazards) {
        if (!this.isVisible(h.x, h.y, h.r + 50)) continue;
        const prog = h.delay > 0 ? 1 - h.delay / (h.initialDelay || h.delay + 0.0001) : 1;
        if (h.kind === 'rain') {
          const pulse = 0.5 + Math.sin(t * 8) * 0.2;
          ctx.strokeStyle = rgba('#ff8acb', 0.6);
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(h.x, h.y, h.r, 0, TAU);
          ctx.stroke();
          ctx.fillStyle = rgba('#ff8acb', 0.12);
          circle(ctx, h.x, h.y, h.r);
          ctx.fillStyle = rgba('#ffb7f0', 0.5 * pulse);
          circle(ctx, h.x, h.y, h.r * (0.3 + 0.7 * prog));
          for (let i = 0; i < 3; i++) {
            const a = (i / 3) * TAU + t;
            ctx.fillStyle = 'rgba(255,183,240,.7)';
            ctx.save();
            ctx.translate(h.x + Math.cos(a) * h.r * 0.5, h.y + Math.sin(a) * h.r * 0.5 - (t * 40 % 40));
            ctx.rotate(a);
            petalPath(ctx, 5, 3);
            ctx.fill();
            ctx.restore();
          }
        } else if (h.kind === 'sandpit') {
          const g = ctx.createRadialGradient(h.x, h.y, 4, h.x, h.y, h.r);
          g.addColorStop(0, 'rgba(60,40,20,.55)');
          g.addColorStop(0.7, 'rgba(120,90,50,.3)');
          g.addColorStop(1, 'rgba(120,90,50,0)');
          ctx.fillStyle = g;
          circle(ctx, h.x, h.y, h.r);
          ctx.strokeStyle = 'rgba(240,210,150,.3)';
          ctx.lineWidth = 1.5;
          for (let i = 0; i < 3; i++) {
            ctx.beginPath();
            ctx.arc(h.x, h.y, h.r * (0.3 + i * 0.25), t * 1.2 + i, t * 1.2 + i + 2.2);
            ctx.stroke();
          }
        } else if (h.kind === 'spore') {
          ctx.strokeStyle = rgba(h.color || '#b9e08a', 0.6);
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(h.x, h.y, h.r, 0, TAU);
          ctx.stroke();
          ctx.fillStyle = rgba(h.color || '#b9e08a', 0.1);
          circle(ctx, h.x, h.y, h.r);
          ctx.fillStyle = rgba(h.color || '#b9e08a', 0.35);
          circle(ctx, h.x, h.y, h.r * 0.4 + Math.sin(t * 6) * 3);
        }
      }
    }

    drawProjectiles() {
      const ctx = this.ctx;
      const t = this.time;
      for (const pr of this.game.projectiles) {
        if (!this.isVisible(pr.x, pr.y, 60)) continue;
        const col = pr.color || '#ffd8a0';
        glow(ctx, pr.x, pr.y, pr.r * 4, col, 0.32);
        ctx.save();
        ctx.translate(pr.x, pr.y);
        ctx.rotate(pr.angle + Math.PI / 2);
        if (pr.friendly) {
          if (pr.mode === 'homing') {
            ctx.fillStyle = col;
            ctx.beginPath();
            ctx.moveTo(0, -10);
            ctx.lineTo(3.5, 4);
            ctx.lineTo(0, 2);
            ctx.lineTo(-3.5, 4);
            ctx.fill();
            ctx.strokeStyle = 'rgba(255,255,255,.6)';
            ctx.lineWidth = 1;
            ctx.stroke();
          } else if (pr.mode === 'boulder') {
            ctx.fillStyle = col;
            circle(ctx, 0, 0, pr.r);
            ctx.fillStyle = 'rgba(255,255,255,.18)';
            circle(ctx, -3, -3, pr.r * 0.4);
          } else if (pr.mode === 'spore') {
            ctx.fillStyle = col;
            circle(ctx, 0, 0, pr.r + Math.sin(t * 10) * 1.5);
            ctx.fillStyle = 'rgba(255,255,255,.5)';
            circle(ctx, -2, -2, pr.r * 0.35);
          } else {
            ctx.fillStyle = col;
            petalPath(ctx, 8, 4.5);
            ctx.fill();
            ctx.strokeStyle = 'rgba(255,255,255,.55)';
            ctx.lineWidth = 1;
            ctx.stroke();
          }
        } else {
          ctx.fillStyle = col;
          circle(ctx, 0, 0, pr.r);
          ctx.fillStyle = 'rgba(255,255,255,.55)';
          circle(ctx, -pr.r * 0.3, -pr.r * 0.3, pr.r * 0.35);
          if (pr.kind === 'web') {
            ctx.strokeStyle = 'rgba(240,240,255,.7)';
            ctx.lineWidth = 1;
            for (let i = 0; i < 4; i++) {
              const a = (i / 4) * TAU;
              ctx.beginPath();
              ctx.moveTo(0, 0);
              ctx.lineTo(Math.cos(a) * pr.r * 1.8, Math.sin(a) * pr.r * 1.8);
              ctx.stroke();
            }
          }
        }
        ctx.restore();
        // 尾迹
        if (pr.mode === 'dart' || pr.mode === 'line' || pr.mode === 'pierce_line' || pr.kind === 'sword') {
          ctx.strokeStyle = rgba(col, 0.35);
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(pr.x, pr.y);
          ctx.lineTo(pr.x - pr.vx * 0.03, pr.y - pr.vy * 0.03);
          ctx.stroke();
        }
      }
    }

    drawFx() {
      const ctx = this.ctx;
      const g = this.game;
      for (const f of g.fx) {
        const k = f.t / f.life;
        const a = 1 - k;
        if (!this.isVisible(f.x, f.y, f.r + 100)) continue;
        if (f.kind === 'ring') {
          ctx.strokeStyle = rgba(f.color || '#fff', a * 0.8);
          ctx.lineWidth = 2 + (1 - k) * 3;
          ctx.beginPath();
          ctx.arc(f.x, f.y, f.r * (0.3 + k * 0.9), 0, TAU);
          ctx.stroke();
        } else if (f.kind === 'nova') {
          ctx.fillStyle = rgba(f.color || '#ffc2e2', a * 0.25);
          circle(ctx, f.x, f.y, f.r * (0.3 + k * 0.9));
          ctx.strokeStyle = rgba('#fff', a * 0.7);
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(f.x, f.y, f.r * (0.3 + k * 0.9), 0, TAU);
          ctx.stroke();
        } else if (f.kind === 'slash') {
          ctx.fillStyle = rgba(f.color || '#9ee6c2', a * 0.35);
          ctx.beginPath();
          ctx.moveTo(f.x, f.y);
          ctx.arc(f.x, f.y, f.r, f.ang - 0.78, f.ang + 0.78);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = rgba('#fff', a * 0.6);
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(f.x, f.y, f.r * (0.5 + k * 0.5), f.ang - 0.7, f.ang + 0.7);
          ctx.stroke();
        } else if (f.kind === 'line') {
          ctx.strokeStyle = rgba(f.color || '#ff9a6a', a * 0.5);
          ctx.lineWidth = 4;
          ctx.setLineDash([10, 8]);
          ctx.beginPath();
          ctx.moveTo(f.x, f.y);
          ctx.lineTo(f.x + Math.cos(f.ang) * f.r, f.y + Math.sin(f.ang) * f.r);
          ctx.stroke();
          ctx.setLineDash([]);
        } else if (f.kind === 'levelup') {
          for (let i = 0; i < 3; i++) {
            const kk = clamp(k - i * 0.12, 0, 1);
            if (kk <= 0) continue;
            ctx.strokeStyle = rgba('#ffe066', (1 - kk) * 0.8);
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.ellipse(f.x, f.y + 10, 20 + kk * 50, 8 + kk * 20, 0, 0, TAU);
            ctx.stroke();
          }
        } else if (f.kind === 'playerDeath') {
          ctx.fillStyle = rgba('#ff6b81', a * 0.3);
          circle(ctx, f.x, f.y, f.r * (0.5 + k * 2));
        } else if (f.kind === 'sandstorm') {
          ctx.strokeStyle = `rgba(230,198,143,${a * 0.15})`;
          ctx.lineWidth = 2;
          for (let i = 0; i < 5; i++) {
            ctx.beginPath();
            ctx.arc(f.x, f.y, f.r * (0.3 + i * 0.18), g.time + i, g.time + i + 1.4);
            ctx.stroke();
          }
        }
      }
      // 粒子
      for (const p of g.particles) {
        const a = 1 - p.t / p.life;
        ctx.globalAlpha = a;
        ctx.fillStyle = p.color;
        circle(ctx, p.x, p.y, p.size * a);
      }
      ctx.globalAlpha = 1;
    }

    drawTexts() {
      const ctx = this.ctx;
      for (const tx of this.game.texts) {
        const k = tx.t / tx.life;
        ctx.globalAlpha = k > 0.7 ? (1 - k) / 0.3 : 1;
        ctx.textAlign = 'center';
        ctx.font = `${tx.crit ? '800' : '700'} ${tx.crit ? 22 : 14}px "Songti SC", "Noto Serif SC", serif`;
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(20,10,25,.75)';
        ctx.strokeText(tx.txt, tx.x, tx.y);
        ctx.fillStyle = tx.color;
        ctx.fillText(tx.txt, tx.x, tx.y);
        if (tx.crit) {
          ctx.font = '700 10px sans-serif';
          ctx.fillStyle = '#ffe066';
          ctx.fillText('暴击', tx.x, tx.y - 20);
        }
      }
      ctx.globalAlpha = 1;
    }

    /* ------------------------------- 屏幕特效 ------------------------------- */
    drawScreenFx() {
      const ctx = this.ctx;
      const g = this.game;
      const p = g.player;
      // 暗角
      const vg = ctx.createRadialGradient(this.w / 2, this.h / 2, Math.min(this.w, this.h) * 0.35, this.w / 2, this.h / 2, Math.max(this.w, this.h) * 0.72);
      vg.addColorStop(0, 'rgba(0,0,0,0)');
      vg.addColorStop(1, 'rgba(5,2,10,.55)');
      ctx.fillStyle = vg;
      ctx.fillRect(0, 0, this.w, this.h);
      // 夜晚
      if (g.isNight()) {
        ctx.fillStyle = 'rgba(14,18,52,.28)';
        ctx.fillRect(0, 0, this.w, this.h);
      }
      // 森林湿气
      const reg = g.regionAt(p.x, p.y);
      if (reg && reg.id === 'forest') {
        ctx.fillStyle = 'rgba(6,20,14,.22)';
        ctx.fillRect(0, 0, this.w, this.h);
        for (let i = 0; i < 5; i++) {
          const x = ((this.time * 8 + i * 350) % (this.w + 400)) - 200;
          const y = 100 + i * 150;
          const fg = ctx.createRadialGradient(x, y, 0, x, y, 260);
          fg.addColorStop(0, 'rgba(140,190,170,.05)');
          fg.addColorStop(1, 'rgba(140,190,170,0)');
          ctx.fillStyle = fg;
          ctx.fillRect(x - 260, y - 260, 520, 520);
        }
      }
      // 沙暴
      if (p.status.sandstorm.t > 0) {
        ctx.fillStyle = 'rgba(190,150,90,.14)';
        ctx.fillRect(0, 0, this.w, this.h);
      }
      // 受伤 / 低血
      if (p.hitFlash > 0) {
        const a = p.hitFlash * 0.8;
        const dg = ctx.createRadialGradient(this.w / 2, this.h / 2, Math.min(this.w, this.h) * 0.2, this.w / 2, this.h / 2, Math.max(this.w, this.h) * 0.75);
        dg.addColorStop(0, 'rgba(255,40,60,0)');
        dg.addColorStop(1, `rgba(255,40,60,${a})`);
        ctx.fillStyle = dg;
        ctx.fillRect(0, 0, this.w, this.h);
      } else if (!p.dead && p.hp / p.maxHp < 0.25) {
        const a = 0.12 + Math.sin(this.time * 4) * 0.06;
        const dg = ctx.createRadialGradient(this.w / 2, this.h / 2, Math.min(this.w, this.h) * 0.3, this.w / 2, this.h / 2, Math.max(this.w, this.h) * 0.75);
        dg.addColorStop(0, 'rgba(255,30,50,0)');
        dg.addColorStop(1, `rgba(255,30,50,${a})`);
        ctx.fillStyle = dg;
        ctx.fillRect(0, 0, this.w, this.h);
      }
      // 漂浮花粉
      ctx.fillStyle = 'rgba(255,240,200,.22)';
      for (const r of this.rays) {
        const x = (r.x * this.w + Math.sin(this.time * r.s + r.ph) * 30 + this.time * 6) % this.w;
        const y = (r.y * this.h + Math.cos(this.time * r.s * 0.7 + r.ph) * 20) % this.h;
        circle(ctx, x, y, 1.4);
      }
    }

    /* ------------------------------- 小地图 ------------------------------- */
    drawMinimap() {
      if (!this.mctx) return;
      const ctx = this.mctx;
      const W = this.minimap.width, H = this.minimap.height;
      const pad = 6;
      const worldW = 5600, worldH = 5400;
      const sc = Math.min((W - pad * 2) / worldW, (H - pad * 2) / worldH);
      const ox = (W - worldW * sc) / 2, oy = (H - worldH * sc) / 2;
      ctx.clearRect(0, 0, W, H);
      ctx.fillStyle = 'rgba(14,10,20,.82)';
      roundRect(ctx, 0, 0, W, H, 10);
      ctx.fill();
      for (const c of D.CORRIDORS) {
        ctx.fillStyle = 'rgba(140,120,100,.5)';
        ctx.fillRect(ox + c.rect.x * sc, oy + c.rect.y * sc, c.rect.w * sc, c.rect.h * sc);
      }
      for (const r of D.REGIONS) {
        const b = r.rect;
        ctx.fillStyle = rgba(r.palette.a, 0.75);
        roundRect(ctx, ox + b.x * sc, oy + b.y * sc, b.w * sc, b.h * sc, 3);
        ctx.fill();
        ctx.strokeStyle = rgba(r.palette.accent, 0.5);
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      const storm = this.game.eventState && this.game.eventState.storm;
      if (storm) {
        const r = D.REGION_BY_ID[storm.region];
        if (r) {
          const b = r.rect;
          ctx.save();
          ctx.strokeStyle = `rgba(255,183,213,${0.62 + Math.sin(this.time * 5) * 0.25})`;
          ctx.lineWidth = 1.8;
          ctx.setLineDash([4, 2]);
          roundRect(ctx, ox + b.x * sc - 2, oy + b.y * sc - 2, b.w * sc + 4, b.h * sc + 4, 4);
          ctx.stroke();
          ctx.restore();
        }
      }
      // 生物点
      for (const c of this.game.creatures) {
        if (c.dead) continue;
        ctx.fillStyle = c.rainbow ? '#ffe06e' : c.def.boss ? '#ff5f6d' : 'rgba(255,190,150,.55)';
        const rr = c.rainbow ? 2.2 : c.def.boss ? 2.6 : 1.1;
        circle(ctx, ox + c.x * sc, oy + c.y * sc, rr);
      }
      for (const sw of this.game.swarm || []) {
        if (sw.dead) continue;
        ctx.fillStyle = '#ffd75e';
        circle(ctx, ox + sw.x * sc, oy + sw.y * sc, 1.7);
      }
      // 玩家
      const p = this.game.player;
      const px = ox + p.x * sc, py = oy + p.y * sc;
      ctx.fillStyle = '#fff3c4';
      ctx.strokeStyle = 'rgba(0,0,0,.5)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(px, py, 3.2, 0, TAU);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,243,196,.35)';
      ctx.beginPath();
      ctx.arc(px, py, 7 + Math.sin(this.time * 3) * 2, 0, TAU);
      ctx.stroke();
    }
  }

  Renderer.helpers = { rgba, shade, mix, glow, petalPath, circle, ellipse, roundRect };
  global.FloraRenderer = Renderer;
})(typeof window !== 'undefined' ? window : globalThis);
