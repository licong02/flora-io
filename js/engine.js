/* =========================================================
   花游 · Flora.io — 引擎层（相机、绘制、粒子、输入）
   ========================================================= */
window.F = window.F || {};

F.Util = {
  dist2(ax, ay, bx, by) { const dx = ax - bx, dy = ay - by; return dx * dx + dy * dy; },
  dist(ax, ay, bx, by) { return Math.sqrt(F.Util.dist2(ax, ay, bx, by)); },
  clamp(v, a, b) { return v < a ? a : v > b ? b : v; },
  lerp(a, b, t) { return a + (b - a) * t; },
  rand(a, b) { return a + Math.random() * (b - a); },
  randInt(a, b) { return Math.floor(F.Util.rand(a, b + 1)); },
  pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; },
  angDiff(a, b) { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; },
  /* 稳定的二维伪随机：同一格子永远得到同一个数，地形滚动时不跳 */
  hash2(x, y) {
    let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }
};

F.Camera = class {
  constructor() {
    this.x = 0; this.y = 0; this.zoom = 1.3; this.w = 0; this.h = 0;
    this.shake = 0; this.sx = 0; this.sy = 0; this.shakeT = 0;
  }
  follow(tx, ty, dt) {
    this.x = F.Util.lerp(this.x, tx, Math.min(1, dt * 6));
    this.y = F.Util.lerp(this.y, ty, Math.min(1, dt * 6));
    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - dt * 30);
      // 每帧只抖一次：同一帧内所有物体必须共用同一偏移，否则相互错位
      this.shakeT += dt;
      if (this.shakeT > 0.03) {
        this.shakeT = 0;
        this.sx = F.Util.rand(-this.shake, this.shake);
        this.sy = F.Util.rand(-this.shake, this.shake);
      }
    } else { this.sx = 0; this.sy = 0; }
  }
  worldToScreen(x, y) {
    return {
      x: (x - this.x) * this.zoom + this.w / 2 + this.sx,
      y: (y - this.y) * this.zoom + this.h / 2 + this.sy
    };
  }
  screenToWorld(sx, sy) {
    return { x: (sx - this.w / 2) / this.zoom + this.x, y: (sy - this.h / 2) / this.zoom + this.y };
  }
  visible(x, y, pad = 80) {
    const sx = (x - this.x) * this.zoom + this.w / 2 + this.sx;
    if (sx < -pad || sx > this.w + pad) return false;
    const sy = (y - this.y) * this.zoom + this.h / 2 + this.sy;
    return sy > -pad && sy < this.h + pad;
  }
};

/* ---------- 粒子 ---------- */
F.Particles = class {
  constructor() { this.list = []; }
  spawn(x, y, opt = {}) {
    const n = opt.n || 6;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = F.Util.rand(opt.spMin || 30, opt.spMax || 140);
      this.list.push({
        x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        life: 1, decay: F.Util.rand(1.2, 2.4),
        size: F.Util.rand(1.5, 3.6), color: opt.color || '#fff',
        gravity: opt.gravity || 0
      });
    }
  }
  update(dt) {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const p = this.list[i];
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.vy += p.gravity * dt;
      p.vx *= 0.98; p.vy *= 0.98;
      p.life -= p.decay * dt;
      if (p.life <= 0) this.list.splice(i, 1);
    }
  }
  draw(ctx, cam) {
    for (const p of this.list) {
      if (!cam.visible(p.x, p.y, 40)) continue;
      const s = cam.worldToScreen(p.x, p.y);
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(s.x, s.y, p.size * p.life, 0, 6.2832);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
};

/* ---------- 飘字 ---------- */
F.FloatText = class {
  constructor() { this.list = []; }
  add(x, y, text, color = '#fff', size = 13) {
    this.list.push({ x, y, text, color, size, life: 1, vy: -34 });
  }
  update(dt) {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const f = this.list[i];
      f.y += f.vy * dt; f.vy *= 0.94; f.life -= dt * 0.9;
      if (f.life <= 0) this.list.splice(i, 1);
    }
  }
  draw(ctx, cam) {
    for (const f of this.list) {
      const s = cam.worldToScreen(f.x, f.y);
      ctx.globalAlpha = Math.min(1, f.life * 1.4);
      ctx.font = `700 ${f.size}px -apple-system,"PingFang SC",sans-serif`;
      ctx.textAlign = 'center';
      // 先描一圈深色底，飘字压在亮背景（草、花瓣、特效）上也读得清
      ctx.lineWidth = Math.max(2.2, f.size * 0.24);
      ctx.strokeStyle = 'rgba(6,10,14,0.62)';
      ctx.lineJoin = 'round';
      ctx.strokeText(f.text, s.x, s.y);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, s.x, s.y);
    }
    ctx.globalAlpha = 1;
    ctx.textAlign = 'left';
  }
};

/* ---------- 输入 ---------- */
F.Input = class {
  constructor(canvas, cam) {
    this.keys = {};
    this.mouse = { x: 0, y: 0, down: false, worldX: 0, worldY: 0 };
    this.joystick = { active: false, ox: 0, oy: 0, dx: 0, dy: 0, id: null };
    this.touchMove = { active: false, x: 0, y: 0 };
    this.cam = cam;

    addEventListener('keydown', e => {
      this.keys[e.key.toLowerCase()] = true;
      if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(e.key.toLowerCase())) e.preventDefault();
    });
    addEventListener('keyup', e => { this.keys[e.key.toLowerCase()] = false; });

    const setMouse = e => {
      const r = canvas.getBoundingClientRect();
      this.mouse.x = e.clientX - r.left;
      this.mouse.y = e.clientY - r.top;
    };
    canvas.addEventListener('mousemove', setMouse);
    canvas.addEventListener('mousedown', e => { setMouse(e); this.mouse.down = true; });
    addEventListener('mouseup', () => { this.mouse.down = false; });

    // 触摸摇杆（左半屏）
    canvas.addEventListener('touchstart', e => {
      for (const t of e.changedTouches) {
        const r = canvas.getBoundingClientRect();
        const x = t.clientX - r.left, y = t.clientY - r.top;
        if (x < canvas.clientWidth * 0.5 && !this.joystick.active) {
          this.joystick = { active: true, ox: x, oy: y, dx: 0, dy: 0, id: t.identifier };
        }
      }
      e.preventDefault();
    }, { passive: false });

    canvas.addEventListener('touchmove', e => {
      for (const t of e.changedTouches) {
        if (t.identifier === this.joystick.id) {
          const r = canvas.getBoundingClientRect();
          const x = t.clientX - r.left, y = t.clientY - r.top;
          let dx = x - this.joystick.ox, dy = y - this.joystick.oy;
          const len = Math.hypot(dx, dy), max = 52;
          if (len > max) { dx = dx / len * max; dy = dy / len * max; }
          this.joystick.dx = dx; this.joystick.dy = dy;
        }
      }
      e.preventDefault();
    }, { passive: false });

    const endTouch = e => {
      for (const t of e.changedTouches) {
        if (t.identifier === this.joystick.id) {
          this.joystick = { active: false, ox: 0, oy: 0, dx: 0, dy: 0, id: null };
        }
      }
    };
    canvas.addEventListener('touchend', endTouch);
    canvas.addEventListener('touchcancel', endTouch);
  }

  /* 归一化移动向量 */
  moveVector() {
    let x = 0, y = 0;
    if (this.keys['w'] || this.keys['arrowup']) y -= 1;
    if (this.keys['s'] || this.keys['arrowdown']) y += 1;
    if (this.keys['a'] || this.keys['arrowleft']) x -= 1;
    if (this.keys['d'] || this.keys['arrowright']) x += 1;
    if (x || y) { const l = Math.hypot(x, y); return { x: x / l, y: y / l }; }
    if (this.joystick.active) {
      const l = Math.hypot(this.joystick.dx, this.joystick.dy);
      if (l > 8) return { x: this.joystick.dx / l, y: this.joystick.dy / l };
    }
    return { x: 0, y: 0 };
  }
};

/* ---------- 绘制辅助 ---------- */
F.Draw = {
  poly(ctx, cx, cy, r, sides, rot = 0, squash = 1) {
    ctx.beginPath();
    for (let i = 0; i < sides; i++) {
      const a = rot + i * (Math.PI * 2 / sides);
      const x = cx + Math.cos(a) * r;
      const y = cy + Math.sin(a) * r * squash;
      i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    }
    ctx.closePath();
  },
  petalShape(ctx, cx, cy, r, rot) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 1.55, r * 0.85, 0, 0, 6.2832);
    ctx.restore();
  },
  glow(ctx, x, y, r, color, alpha = 0.5) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = alpha;
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, r, 0, 6.2832); ctx.fill();
    ctx.globalAlpha = 1;
  }
};
