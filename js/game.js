/* =========================================================
   花游 · Flora.io — 世界管理器
   ========================================================= */
window.F = window.F || {};

F.Game = class {
  constructor(canvas) {
    this.cv = canvas;
    this.ctx = canvas.getContext('2d');
    this.cam = new F.Camera();
    this.input = new F.Input(canvas, this.cam);
    this.particles = new F.Particles();
    this.floats = new F.FloatText();
    this.t = 0;
    this.mobs = [];
    this.projectiles = [];
    this.pickups = [];
    this.hazards = [];     // 网/沙坑/水波
    this.slashes = [];     // 视觉
    this.rings = [];       // 环形冲击波（升级 / Boss 激怒 / 击杀）
    this.orbs = [];        // 经验光球（florr 式：击杀后掉出来、飞到你身上）
    this.codex = {};       // 怪物图鉴：id → 累计击杀数
    this.daily = null;     // 每日悬赏 { date, quests }
    this.paused = false;
    this.spawnTimer = 0;
    this.buildDecor();
    this.buildVoidWall();
    this.modalPause = false;   // 打开背包/帮助/账号面板时暂停世界
    this.kills = 0;
    this.picked = 0;           // 累计拾取的花瓣数（引导用）
    this.combined = 0;         // 累计合成成功次数（引导用）
    this.nightT = 0;
    this.isNight = false;
    this.nightMix = 0;         // 夜色过渡 0..1（平滑淡入淡出）
    this.eventMsg = '';
    this.eventType = '';
    this.eventT = 0;
    this.lastDeath = null;
    F.game = this;
    this.resize();
  }

  /* ---------- 存档 ---------- */
  collectSave() {
    const p = this.player;
    if (!p) return null;
    return {
      v: 1,
      level: p.level,
      exp: Math.round(p.exp),
      hp: Math.round(p.hp),
      x: Math.round(p.x),
      y: Math.round(p.y),
      kills: this.kills,
      playtime: Math.round(this.t),
      codex: this.codex,
      daily: this.daily,
      talents: p.talents,
      talentPts: p.talentPts,
      reserve: p.reserve.map(o => o ? { pid: o.pid, rarity: o.rarity, dur: Math.round(o.dur) } : null),
      petals: p.petals.map(o => ({ pid: o.pid, rarity: o.rarity, dur: Math.round(o.dur) })),
      inventory: p.inventory.map(o => ({ pid: o.pid, rarity: o.rarity }))
    };
  }

  applySave(s) {
    if (!s || s.v !== 1) return false;
    const p = this.player;
    if (!p) return false;
    p.level = Math.max(1, Math.min(F.C.PLAYER.maxLevel, s.level || 1));
    p.exp = s.exp || 0;
    const rebuild = o => {
      if (!o || !F.petal(o.pid)) return null;
      return F.makePetal(o.pid, o.rarity || 'common');
    };
    const pet = (s.petals || []).map(rebuild).filter(Boolean);
    if (pet.length) {
      pet.forEach((inst, i) => {
        const d = (s.petals[i] || {}).dur;
        if (d != null) inst.dur = Math.max(1, Math.min(inst.maxDur, d));
      });
      p.petals = pet.slice(0, p.slots);
    }
    p.inventory = (s.inventory || []).map(rebuild).filter(Boolean);
    p.reserve = (s.reserve || []).slice(0, 5).map(o => o ? rebuild(o) : null);
    while (p.reserve.length < 5) p.reserve.push(null);
    p.recompute();
    p.hp = Math.max(1, Math.min(p.maxHp, s.hp || p.maxHp));
    p.x = s.x != null ? s.x : -40;
    p.y = s.y != null ? s.y : 1130;
    p.dead = false;
    // 读档不把你丢在野地里：登录瞬间不该有死亡风险，非安全区直接回村庄
    const homeReg = F.regionAt(p.x, p.y);
    if (!homeReg || !homeReg.safe) { p.x = -40; p.y = 1130; }
    p.invuln = 5;
    this.kills = s.kills || 0;
    this.codex = s.codex || {};
    this.daily = s.daily || null;
    this.ensureDaily();
    p.talents = Object.assign({}, s.talents || {});
    // 老存档没存过天赋点：按等级补发（已升的级每级 1 点，减去已投的点）
    const spent = Object.values(p.talents).reduce((a, b) => a + b, 0);
    p.talentPts = s.talentPts != null ? s.talentPts : Math.max(0, (p.level - 1) - spent);
    p.recompute();   // 天赋在 recompute 之后才赋值的，这里补一次，别让读档后天赋不生效
    this.cam.x = p.x;
    this.cam.y = p.y;
    this.cam.follow(p.x, p.y, 1);
    return true;
  }

  reset() {
    this.t = 0; this.mobs = []; this.projectiles = []; this.pickups = [];
    this.hazards = []; this.slashes = []; this.rings = []; this.orbs = []; this.kills = 0;
    this.picked = 0; this.combined = 0;
    this.codex = {};
    this.player = new F.Player(-40, 1130);
    this.cam.x = this.player.x; this.cam.y = this.player.y;
    // 起始花瓣
    // 起始配置参考 florr.io：给满起始槽位，纯输出为主 + 一片甲壳
    this.player.equip(F.makePetal('p01', 'common'));
    this.player.equip(F.makePetal('p01', 'common'));
    this.player.equip(F.makePetal('p02', 'common'));
    this.player.equip(F.makePetal('p17', 'common'));
    this.spawnInitial();
    this.spawnBosses();
  }

  /* 环境装饰：确定性伪随机，只在初始化时生成一次 */
  buildDecor() {
    this.decor = [];
    let seed = 20261210;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (const reg of F.REGIONS) {
      const n = Math.max(14, Math.round(reg.w * reg.h / 26000));
      for (let i = 0; i < n; i++) {
        this.decor.push({
          x: reg.x + rnd() * reg.w,
          y: reg.y + rnd() * reg.h,
          t: reg.id,
          r: 1.2 + rnd() * 3.4,
          a: rnd() * 6.28,
          s: 0.55 + rnd() * 0.9
        });
      }
    }
  }

  /* 地图边界：区域并集之外是荒原，沿交界生成一圈荆棘墙（只生成一次） */
  buildVoidWall() {
    this.voidWall = [];
    const seen = new Set();
    const tryAdd = (x, y) => {
      if (F.regionAt(x, y)) return;                     // 邻接区里，不是边界
      if (!(F.regionAt(x - 12, y) || F.regionAt(x + 12, y) || F.regionAt(x, y - 12) || F.regionAt(x, y + 12))) return;
      const k = Math.round(x / 20) + ',' + Math.round(y / 20);
      if (seen.has(k)) return;
      seen.add(k);
      this.voidWall.push({ x, y, s: 0.72 + F.Util.hash2(Math.round(x / 20) + 3, Math.round(y / 20) + 7) * 0.6 });
    };
    for (const r of F.REGIONS) {
      for (let x = r.x; x <= r.x + r.w; x += 20) { tryAdd(x, r.y - 10); tryAdd(x, r.y + r.h + 10); }
      for (let y = r.y; y <= r.y + r.h; y += 20) { tryAdd(r.x - 10, y); tryAdd(r.x + r.w + 10, y); }
    }
  }

  resize() {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    this.W = innerWidth; this.H = innerHeight;
    this.cv.width = this.W * dpr; this.cv.height = this.H * dpr;
    this.cv.style.width = this.W + 'px'; this.cv.style.height = this.H + 'px';
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.cam.w = this.W; this.cam.h = this.H;
  }

  /* ---------- 刷怪 ---------- */
  spawnInitial() {
    for (const reg of F.REGIONS) {
      if (!reg.mobs) continue;
      const n = F.regionMobTarget(reg);
      for (let i = 0; i < n; i++) {
        const id = F.Util.pick(reg.mobs);
        let x, y, tries = 0;
        do {
          x = reg.x + F.Util.rand(60, reg.w - 60);
          y = reg.y + F.Util.rand(60, reg.h - 60);
          tries++;
        } while (tries < 24 && (
          F.Util.dist(x, y, -40, 1130) < 460 ||
          (F.regionAt(x, y) || {}).id !== reg.id
        ));
        const at = F.regionAt(x, y);
        if (!at || at.id !== reg.id) continue;
        this.spawnMob(id, x, y);
      }
    }
  }

  spawnBosses() {
    this.bossAt = {};
    for (const reg in F.BOSS_SPAWN) {
      const b = F.BOSS_SPAWN[reg];
      const m = this.spawnMob(b.id, b.x, b.y);
      if (m) this.bossAt[reg] = m.uid;
    }
  }

  spawnMob(id, x, y) {
    const def = F.mob(id);
    if (!def) return null;
    if (id === 'moth' && !this.isNight) return null;   // 飞蛾只在夜里出现
    const m = new F.Mob(def, x, y);
    if (this.isNight && id === 'scorpion') { m.dmg *= 2; m.night = true; }
    if (this.isNight && id === 'moth') m.dmg *= 1.5;
    this.mobs.push(m);
    return m;
  }

  /* ---------- 主循环 ---------- */
  update(dt) {
    if (this.paused || this.modalPause || !this.player) return;
    this.t += dt;

    const p = this.player;
    if (p.dead) {
      if (this.t >= p.respawnAt) this.respawn();
    } else {
      this.movePlayer(dt);
      // 兜底：万一被挤出了所有区域（理论上 regionAt 拦着走不出去），送回花之村庄
      if (!F.regionAt(p.x, p.y)) {
        p.x = -40; p.y = 1130;
        this.banner('好像出界了，已把你送回花之村庄', 'warn');
      }
      this.updatePetals(dt);
      // 回血
      if (this.t - p.lastHurt > F.C.PLAYER.regenDelay) {
        p.hp = Math.min(p.maxHp, p.hp + p.s.regen * dt);
      }
      if (p.bubbleReady > 0) p.bubbleReady -= dt;
      if (p.invuln > 0) p.invuln -= dt;
      if (p.iframe > 0) p.iframe -= dt;
      if (p.slowT > 0) p.slowT -= dt;
      if (p.stunT > 0) p.stunT -= dt;
      // 中毒（敌方毒弹）：持续掉血，安全区内不结算
      if (p.poisonT > 0) {
        p.poisonT -= dt;
        if (!(p.region && p.region.safe)) {
          p.hp -= p.poisonDps * dt;
          if (p.hp <= 0) { this.killPlayer(p, null); }
        }
        if (p.poisonT <= 0) p.poisonDps = 0;
      }
      // 脱战 3 秒后花瓣缓慢自愈（约 7 秒回满），安全区则是 1.5 秒
      if (this.t - p.lastHurt > 3) {
        for (const inst of p.petals) {
          if (inst.recharge > 0 || inst.dur >= inst.maxDur) continue;
          const rate = (p.region && p.region.safe) ? 1.5 : 7;
          inst.dur = Math.min(inst.maxDur, inst.dur + inst.maxDur * dt / rate);
        }
      }
      // 回到安全区自动修花（耐久 1.5 秒回满），鼓励回城补给
      const inSafe = p.region && p.region.safe;
      if (inSafe) {
        for (const inst of p.petals) {
          if (inst.recharge > 0) { inst.recharge -= dt * 2; continue; }
          if (inst.dur < inst.maxDur) inst.dur = Math.min(inst.maxDur, inst.dur + inst.maxDur * dt / 1.5);
        }
      }
      if (p.hitFlash > 0) p.hitFlash -= dt;
    }

    for (const m of this.mobs) m.update(dt, p);
    this.mobs = this.mobs.filter(m => !m.dead);

    this.updateProjectiles(dt);
    this.updateHazards(dt);
    for (const s of this.slashes) s.t += dt;
    if (this.slashes.length) this.slashes = this.slashes.filter(s => s.t < 0.32);
    for (const r of this.rings) r.t += dt;
    if (this.rings.length) this.rings = this.rings.filter(r => r.t < r.life);
    this.updatePickups(dt);
    this.updateOrbs(dt);
    this.particles.update(dt);
    this.floats.update(dt);

    // 昼夜
    this.nightT += dt;
    if (this.nightT > 300) {
      this.nightT = 0;
      this.isNight = !this.isNight;
      this.banner(this.isNight ? '夜幕降临 · 沙蝎伤害翻倍 · 飞蛾出没' : '黎明 · 沙蝎归巢', this.isNight ? 'warn' : '');
      if (F.SFX) F.SFX.boss();
      if (this.isNight) this.spawnNightMoths(p);
    }
    // 夜色淡入淡出（原来是一帧切换，太生硬）
    const nightTarget = this.isNight ? 1 : 0;
    if (Math.abs(this.nightMix - nightTarget) > 0.002) {
      this.nightMix += (nightTarget - this.nightMix) * Math.min(1, dt * 1.2);
    }
    // Boss 重生
    if (this.bossRespawnAt) {
      for (const reg in this.bossRespawnAt) {
        if (this.t >= this.bossRespawnAt[reg]) {
          const b = F.BOSS_SPAWN[reg];
          if (b && this.spawnMob(b.id, b.x, b.y)) {
            this.banner(F.mob(b.id).n + ' 再度苏醒', 'danger');
            delete this.bossRespawnAt[reg];
          }
        }
      }
    }

    // 补怪
    this.spawnTimer += dt;
    if (this.spawnTimer > 2.5) { this.spawnTimer = 0; this.topUpMobs(); }

    this.cam.follow(p.x, p.y, dt);
    if (this.eventT > 0) this.eventT -= dt;
  }

  /* 夜幕降临：给有飞蛾的区域各补 2 只（区域常驻怪满了，不补就永远等不到「飞蛾出没」） */
  spawnNightMoths(p) {
    for (const r of F.REGIONS) {
      if (!r.mobs || !r.mobs.includes('moth')) continue;
      for (let k = 0; k < 2; k++) {
        for (let tries = 0; tries < 24; tries++) {
          const x = r.x + Math.random() * r.w, y = r.y + Math.random() * r.h;
          if (F.regionAt(x, y) !== r) continue;
          if (Math.hypot(x - p.x, y - p.y) < 500) continue;
          this.spawnMob('moth', x, y);
          break;
        }
      }
    }
  }

  topUpMobs() {
    if (this.mobs.length > 90) return;
    for (const r of F.REGIONS) {
      if (!r.mobs) continue;
      const cnt = this.mobs.filter(m => m.def && m.def.reg === r.id).length;
      const target = F.regionMobTarget(r);
      if (cnt >= target) continue;
      const id = F.Util.pick(r.mobs);
      let x, y, tries = 0;
      do {
        x = r.x + F.Util.rand(60, r.w - 60);
        y = r.y + F.Util.rand(60, r.h - 60);
        tries++;
      } while (tries < 20 && (
        F.Util.dist(x, y, -40, 1130) < 420 ||
        (F.regionAt(x, y) || {}).id !== r.id
      ));
      const at = F.regionAt(x, y);
      if (!at || at.id !== r.id) continue;
      this.spawnMob(id, x, y);
    }
  }

  movePlayer(dt) {
    const p = this.player;
    p.region = F.regionAt(p.x, p.y);
    // 按住 Shift 延伸花瓣（florr 的 hold-to-extend）：轨道 ×1.4、转速 ×0.8
    const wantExt = this.input && this.input.keys && this.input.keys['shift'] ? 1 : 0;
    p.extendT = (p.extendT || 0) + (wantExt - (p.extendT || 0)) * Math.min(1, dt * 10);
    if (p.stunT > 0) return;   // 被食人花禁锢：只能原地挨打
    const mv = this.input.moveVector();
    let vx = mv.x, vy = mv.y;
    // 鼠标/触摸方向（无键盘时）
    if (!vx && !vy && this.input.mouse.down) {
      const w = this.cam.screenToWorld(this.input.mouse.x, this.input.mouse.y);
      const a = Math.atan2(w.y - p.y, w.x - p.x);
      if (F.Util.dist(w.x, w.y, p.x, p.y) > 14) { vx = Math.cos(a); vy = Math.sin(a); }
    }
    if (vx || vy) {
      // 蛛网 / 沙暴：减速 45%（slowT 由 hazard 每帧点亮）
      const sp = p.s.speed * (p.slowT > 0 ? 0.55 : 1);
      const nx = p.x + vx * sp * dt, ny = p.y + vy * sp * dt;
      if (F.regionAt(nx, ny)) {
        p.x = nx; p.y = ny;
      } else {
        // 世界边界：只能走在区域并集里（地图外是未开垦的迷雾荒原）。
        // 贴边时按轴分开尝试，可以顺着边界滑着走，不会粘住。
        if (F.regionAt(nx, p.y)) p.x = nx;
        if (F.regionAt(p.x, ny)) p.y = ny;
        if (this.t - (this._edgeHintT || -99) > 4) {
          this._edgeHintT = this.t;
          this.banner('前面是未开垦的迷雾荒原，先探索地图里的区域吧', 'warn');
        }
      }
      p.facing = Math.atan2(vy, vx);
    }
    p.region = F.regionAt(p.x, p.y);
  }

  /* ---------- 花瓣攻击 ---------- */
  updatePetals(dt) {
    const p = this.player;
    if (p.dead) return;
    p.angle += p.s.rot * (1 - 0.2 * (p.extendT || 0)) * dt;   // 延伸时转速 ×0.8
    const n = p.petals.length;
    p.petalPos = [];

    p.petals.forEach((inst, i) => {
      const def = F.petal(inst.pid);
      if (!inst.maxDur) { inst.maxDur = F.petalMaxDur(inst); inst.dur = inst.maxDur; }
      // 耐久归零 → 收拢充能，期间不可见也不攻击（参考 florr 的 petal respawn）
      if (inst.recharge > 0) {
        inst.recharge -= dt;
        if (inst.recharge <= 0) inst.dur = inst.maxDur;
        return;
      }
      const baseAng = p.angle + (i * 360 / Math.max(1, n)) * Math.PI / 180;
      const radius = F.orbitRadius(p, inst);
      const px = p.x + Math.cos(baseAng) * radius;
      const py = p.y + Math.sin(baseAng) * radius;
      p.petalPos.push({ x: px, y: py, ang: baseAng, inst });

      inst.t += dt;
      inst.cd = Math.max(0, inst.cd - dt);
      for (const k in inst.cdMap) {
        inst.cdMap[k] -= dt;
        if (inst.cdMap[k] <= 0) delete inst.cdMap[k];
      }

      const mode = def.m;
      const v = F.petalStats(inst);

      // 近战类：每帧碰撞
      if (['spin', 'status_poison', 'status_tear', 'status_grab', 'knockback', 'slow', 'lifesteal'].includes(mode) || def.t === 'attack' && mode === 'spin') {
        for (const m of this.mobs) {
          if (m.dead || inst.cdMap[m.uid] > 0) continue;
          // 贴到身上的怪（距离 < 自身半径 + 怪半径）也算命中：花瓣轨道半径 24，
          // 小怪（鼹鼠 r=9）钻到怀里时在轨道内侧，纯按花瓣坐标判定永远打不到
          const hit = F.Util.dist(px, py, m.x, m.y) < F.C.PLAYER.petalRadius + m.r
            || F.Util.dist(p.x, p.y, m.x, m.y) < p.r + m.r;
          if (hit) {
            // 辅助花瓣（蒲公英/蛛丝/吸血瓣）的 def.cd 是 0：不能拿它当命中冷却，
            // 否则 cdMap=0 每帧都判定命中 → 每秒 60 次伤害 + 耐久瞬间磨光
            const hitCd = def.cd > 0 ? def.cd : 0.7;
            inst.cdMap[m.uid] = hitCd;
            this.hitMob(m, (v.dmg || 10) * F.durFactor(inst), inst, p);
            if (v.dot) { m.poisonT = v.dotDur || 3; m.poisonDps = v.dot; }
            if (v.vuln) { m.vulnT = 5; }
            if (mode === 'knockback') { const a = Math.atan2(m.y - p.y, m.x - p.x); m.x += Math.cos(a) * 26; m.y += Math.sin(a) * 26; }
            if (mode === 'slow') { m.slowT = 2; m.slowMul = 0.6; }
            if (v.lifesteal) { p.hp = Math.min(p.maxHp, p.hp + (v.dmg || 10) * v.lifesteal); }
            if (mode === 'status_grab') { m.stunT = 1; }
            this.wearPetal(inst, m);
            this.fxHit(px, py);
            break;
          }
        }
        return;
      }

      // 发射类
      if (def.t !== 'attack') return;
      if (inst.cd > 0) return;
      const target = this.nearestMob(p.x, p.y, 420);
      if (!target) return;

      const a = Math.atan2(target.y - p.y, target.x - p.x);
      inst.cd = def.cd;

      switch (mode) {
        case 'line': case 'pierce_line': case 'dart': case 'venom_shot': {
          const sp = mode === 'dart' ? 620 : mode === 'pierce_line' ? 700 : 480;
          this.projectiles.push(new F.Projectile({
            x: px, y: py, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
            dmg: v.dmg, pierce: mode === 'pierce_line', r: 8,
            color: F.RARITY[inst.rarity].c, owner: p, life: 1.6,
            mode: mode === 'pierce_line' ? 'pierce' : 'line',
            status: mode === 'venom_shot' ? 'venom' : null,
            rarity: inst.rarity
          }));
          break;
        }
        case 'boom': {
          this.projectiles.push(new F.Projectile({
            x: px, y: py, vx: Math.cos(a) * 420, vy: Math.sin(a) * 420,
            dmg: v.dmg, r: 9, color: '#ffb340', owner: p, life: 3,
            mode: 'boom', rarity: inst.rarity
          }));
          break;
        }
        case 'nova': {
          for (const m of this.mobs) {
            if (F.Util.dist(p.x, p.y, m.x, m.y) < (v.radius || 70)) this.hitMob(m, v.dmg, inst, p);
          }
          this.particles.spawn(p.x, p.y, { n: 24, color: '#ff6ba8', spMax: 320 });
          this.cam.shake = 6;
          break;
        }
        case 'spore': {
          this.hazards.push({ type: 'spore', x: target.x, y: target.y, t: 0, delay: v.delay || 1.5, r: v.radius || 60, dmg: v.dmg, owner: p });
          this.projectiles.push(new F.Projectile({
            x: px, y: py, vx: Math.cos(a) * 300, vy: Math.sin(a) * 300,
            dmg: 0, r: 6, color: '#63e6a8', owner: p, life: 0.6, mode: 'visual', rarity: inst.rarity
          }));
          break;
        }
        case 'scythe': {
          const inArc = this.mobs.filter(m => {
            const da = Math.abs(F.Util.angDiff(a, Math.atan2(m.y - p.y, m.x - p.x)));
            return da < (v.arc || 90) * Math.PI / 180 / 2 && F.Util.dist(p.x, p.y, m.x, m.y) < 130;
          });
          for (const m of inArc) this.hitMob(m, v.dmg, inst, p);
          this.slashes.push({ x: p.x, y: p.y, ang: a, t: 0, arc: v.arc || 90, color: '#b06bff' });
          break;
        }
        case 'boulder': {
          this.projectiles.push(new F.Projectile({
            x: px, y: py, vx: Math.cos(a) * 320, vy: Math.sin(a) * 320,
            dmg: v.dmg, r: 13, color: '#a08a6b', owner: p, life: 2.4, mode: 'boulder', rarity: inst.rarity
          }));
          break;
        }
        case 'homing': {
          this.projectiles.push(new F.Projectile({
            x: px, y: py, vx: Math.cos(a) * 300, vy: Math.sin(a) * 300,
            dmg: v.dmg, r: 9, color: '#ffd166', owner: p, life: 4,
            mode: 'homing', homing: true, target, rarity: inst.rarity
          }));
          break;
        }
      }
    });
  }

  nearestMob(x, y, range) {
    const p = this.player;
    let best = null, bd = range * range;
    for (const m of this.mobs) {
      if (m.dead) continue;
      // 等级没到 Boss 门槛时不自动瞄准它：否则远程花瓣会从 420px 外把蜂后「拉」过来
      if (m.boss && p && p.level < (m.def.bossLv || 1)) continue;
      const d = F.Util.dist2(x, y, m.x, m.y);
      if (d < bd) { bd = d; best = m; }
    }
    return best;
  }

  hitMob(m, dmg, inst, p) {
    dmg = dmg * (p.s.dmgMult || 1);          // 「锋锐」天赋
    const crit = Math.random() < p.s.crit;
    const finalDmg = dmg * (crit ? F.C.CRIT_MULT : 1);
    m.hurt(finalDmg, p, crit);
    if (F.SFX) F.SFX.hit();
    // 命中火花：暴击更大更亮，给「打到了」一点实感
    this.particles.spawn(m.x, m.y, {
      n: crit ? 6 : 2, color: crit ? '#ffe14d' : '#ffffff',
      spMax: crit ? 240 : 120, spMin: 40
    });
    this.floats.add(m.x + F.Util.rand(-22, 22), m.y - m.r - 2 - Math.random() * 24,
      Math.round(finalDmg) + (crit ? '!' : ''), crit ? '#ffe14d' : '#fff', crit ? 16 : 12);
    if (p.s.lifesteal && finalDmg > 0) p.hp = Math.min(p.maxHp, p.hp + finalDmg * p.s.lifesteal * 0.35);
  }

  /* 花瓣承受伤害（florr 式耐久）：甲壳类更耐打，攻击型被打得快 */
  wearPetal(inst, m) {
    const def = F.petal(inst.pid);
    const k = def.t === 'defense' ? 0.18 : def.m === 'spin' ? 0.5 : 0.38;
    this.damagePetal(inst, Math.max(1, (m.dmg || 5) * k));
  }

  damagePetal(inst, amount) {
    const def = F.petal(inst.pid);
    inst.dur -= amount;
    if (inst.dur <= 0) {
      inst.dur = 0;
      inst.recharge = (def.cd || 1) * 1.8 + 0.7 + Math.random() * 0.9;
      const p = this.player;
      this.floats.add(p.x, p.y - 36, '花瓣碎裂', F.RARITY[inst.rarity].c, 12);
      this.particles.spawn(p.x, p.y, { n: 9, color: F.RARITY[inst.rarity].c, spMax: 170 });
      if (F.SFX) F.SFX.crack();
    }
  }

  fxHit(x, y) {
    if (Math.random() < 0.5) this.particles.spawn(x, y, { n: 3, color: '#fff', spMax: 90, spMin: 20 });
  }

  /* ---------- 弹道 ---------- */
  updateProjectiles(dt) {
    const p = this.player;
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      pr.update(dt, this.mobs);
      let remove = pr.life <= 0;

      // 敌方弹道（毒弹 / 飞剑）：只打玩家。之前这里没有分支，敌弹会穿过玩家去
      // 误伤怪物、对玩家零威胁 —— 蛇和守卫的远程攻击形同虚设
      if (!remove && pr.mode === 'enemy') {
        if (!p.dead && F.Util.dist(pr.x, pr.y, p.x, p.y) < pr.r + p.r) {
          p.takeDamage(pr.dmg, pr);
          if (pr.status === 'venom' && !p.dead) {
            p.poisonT = 3;
            p.poisonDps = Math.max(p.poisonDps || 0, pr.dmg * 0.25);
            this.floats.add(p.x, p.y - 24, '中毒', '#9dff6b', 12);
          }
          this.fxHit(pr.x, pr.y);
          remove = true;
        }
      } else if (!remove && pr.dmg > 0) {
        for (const m of this.mobs) {
          if (m.dead || pr.hitSet.has(m.uid)) continue;
          if (pr.hits(m)) {
            pr.hitSet.add(m.uid);
            // pr.dmg 在生成时已经乘过稀有度（F.petalStats），不能再乘一次
            m.hurt(pr.dmg * ((pr.owner && pr.owner.s && pr.owner.s.dmgMult) || 1), pr.owner);
            this.floats.add(m.x, m.y - m.r - 4, Math.round(pr.dmg), '#9fe8ff', 12);
            if (pr.status === 'venom') { m.poisonT = 3; m.poisonDps = pr.dmg * 0.25; m.slowT = 2; m.slowMul = 0.6; }
            this.fxHit(pr.x, pr.y);
            if (!pr.pierce && pr.mode !== 'boom') { remove = true; break; }
          }
        }
      }
      if (remove) this.projectiles.splice(i, 1);
    }
  }

  /* ---------- 危险区域 ---------- */
  spawnWeb(x, y, ang) {
    this.hazards.push({ type: 'web', x: x + Math.cos(ang) * 70, y: y + Math.sin(ang) * 70, t: 0, life: 8, r: 48, dmg: 6 });
  }
  spawnTrap(x, y, dmg) {
    this.hazards.push({ type: 'trap', x, y, t: 0, life: 10, r: 55, dmg });
  }
  spawnSpore(x, y, tx, ty) {
    const a = Math.atan2(ty - y, tx - x);
    this.projectiles.push(new F.Projectile({
      x, y, vx: Math.cos(a) * 240, vy: Math.sin(a) * 240, dmg: 0, r: 9,
      color: '#63e6a8', life: 1.2, mode: 'visual'
    }));
    this.hazards.push({ type: 'spore', x: x + Math.cos(a) * 200, y: y + Math.sin(a) * 200, t: 0, delay: 1.5, r: 60, dmg: 35 });
  }
  spawnVenom(x, y, ang) {
    this.projectiles.push(new F.Projectile({
      x, y, vx: Math.cos(ang) * 260, vy: Math.sin(ang) * 260, dmg: 15, r: 7,
      color: '#9dff6b', life: 2.6, mode: 'enemy', status: 'venom'
    }));
  }
  spawnSword(x, y, ang) {
    this.projectiles.push(new F.Projectile({
      x, y, vx: Math.cos(ang) * 380, vy: Math.sin(ang) * 380, dmg: 18, r: 8,
      color: '#ff5f7e', life: 1.4, mode: 'enemy'
    }));
  }
  spawnSlash(x, y, ang) {
    this.slashes.push({ x, y, ang, t: 0, arc: 90, color: '#ff6ba8' });
  }
  spawnPetalRain(x, y) {
    this.hazards.push({ type: 'rain', x, y, t: 0, delay: 0.9, r: 40, dmg: 100 });
  }
  shockwave(x, y, r, dmg, p) {
    this.hazards.push({ type: 'wave', x, y, t: 0, life: 0.5, r, dmg, hit: false });
    this.particles.spawn(x, y, { n: 16, color: '#5ee7ff', spMax: 220 });
  }
  sandstorm() {
    this.banner('沙暴 · 全场减速', 'warn');
    this.hazards.push({ type: 'sand', x: 0, y: 0, t: 0, life: 10, global: true });
  }

  updateHazards(dt) {
    const p = this.player;
    for (let i = this.hazards.length - 1; i >= 0; i--) {
      const h = this.hazards[i];
      h.t += dt;
      if (h.global) {
        // 沙暴：全场减速（slowT 每帧续 0.12s，离开沙暴立刻恢复）
        if (h.type === 'sand' && !p.dead) p.slowT = Math.max(p.slowT, 0.12);
        if (h.t > h.life) this.hazards.splice(i, 1);
        continue;
      }
      if (h.type === 'spore' || h.type === 'rain') {
        if (h.t >= (h.delay || 1)) {
          // 玩家自己的孢子瓣（带 owner）炸怪；怪物孢子 / 花瓣雨（无 owner）才炸玩家
          if (h.owner) {
            for (const m of this.mobs) {
              if (m.dead) continue;
              if (F.Util.dist(h.x, h.y, m.x, m.y) < h.r + m.r) this.hitMob(m, h.dmg, null, p);
            }
          } else if (!p.dead && F.Util.dist(h.x, h.y, p.x, p.y) < h.r) {
            p.takeDamage(h.dmg, null);
          }
          this.particles.spawn(h.x, h.y, { n: 18, color: h.type === 'rain' ? '#ff6ba8' : '#63e6a8', spMax: 240 });
          this.hazards.splice(i, 1);
        }
        continue;
      }
      if (h.type === 'wave') {
        if (!h.hit && !p.dead && F.Util.dist(h.x, h.y, p.x, p.y) < h.r) {
          h.hit = true;
          p.takeDamage(h.dmg, null);
        }
        if (h.t > h.life) this.hazards.splice(i, 1);
        continue;
      }
      if (h.type === 'web' || h.type === 'trap') {
        if (!p.dead && F.Util.dist(h.x, h.y, p.x, p.y) < h.r) {
          if (h.type === 'web') { p.slowT = 0.3; }
          if (h.type === 'trap' && h.t % 0.5 < dt) p.takeDamage(h.dmg * 0.12, null);
        }
        if (h.t > (h.life || 8)) this.hazards.splice(i, 1);
      }
    }
  }

  /* ---------- 掉落 ---------- */
  /* 击杀掉落经验光球：先四散 0.22 秒，然后加速追向玩家 */
  spawnExpOrbs(x, y, total, big) {
    if (total <= 0) return;
    const n = big ? Math.min(10, Math.max(6, Math.round(total / 60)))
      : Math.min(4, Math.max(1, Math.round(total / 10)));
    const each = total / n;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.283, sp = F.Util.rand(60, 150);
      this.orbs.push({
        x: x + F.Util.rand(-6, 6), y: y + F.Util.rand(-6, 6),
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        val: each, t: 0, big: !!big
      });
    }
    if (this.orbs.length > 160) this.orbs.splice(0, this.orbs.length - 160);
  }

  updateOrbs(dt) {
    const p = this.player;
    for (let i = this.orbs.length - 1; i >= 0; i--) {
      const o = this.orbs[i];
      o.t += dt;
      if (o.t > 0.22 && p && !p.dead) {
        const dx = p.x - o.x, dy = p.y - o.y, d = Math.hypot(dx, dy) || 1;
        const sp = 170 + Math.min(430, o.t * 520);
        o.vx += (dx / d * sp - o.vx) * Math.min(1, dt * 9);
        o.vy += (dy / d * sp - o.vy) * Math.min(1, dt * 9);
        if (d < p.r + 10) {
          p.gainExp(o.val);
          this.particles.spawn(o.x, o.y, { n: 2, color: '#b6ff7a', spMax: 80 });
          this.orbs.splice(i, 1);
          continue;
        }
      } else {
        const k = Math.pow(0.02, dt);
        o.vx *= k; o.vy *= k;
      }
      o.x += o.vx * dt; o.y += o.vy * dt;
      if (o.t > 14) this.orbs.splice(i, 1);   // 兜底：别让孤儿球永远留在场上
    }
  }

  updatePickups(dt) {
    const p = this.player;
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const pk = this.pickups[i];
      pk.update(dt);
      if (p.dead) continue;
      if (pk.canPick(p) && F.Util.dist(pk.x, pk.y, p.x, p.y) < 26 * (p.s.pickR || 1)) {
        const inst = F.makePetal(pk.pid, pk.rarity);
        p.equip(inst);
        const def = F.petal(pk.pid);
        this.floats.add(p.x + F.Util.rand(-16, 16), p.y - 32 - Math.random() * 26,
          `${def.n} ${F.RARITY[pk.rarity].cn}`, F.RARITY[pk.rarity].c, 13);
        this.particles.spawn(pk.x, pk.y, { n: 10, color: F.RARITY[pk.rarity].c, spMax: 160 });
        this.pickups.splice(i, 1);
        this.picked++;
        if (F.rIdx(pk.rarity) >= 2) this.dailyAdd('rare', 1);
        if (F.SFX) F.SFX.pickup();
      }
    }
  }

  killMob(m, killer) {
    this.kills++;
    const p = this.player;
    this.codex[m.id] = (this.codex[m.id] || 0) + 1;
    this.dailyAdd('kill', 1);
    if (m.boss) this.dailyAdd('boss', 1);
    // 经验不再直接进账：掉一地小光球，飞到你身上才算（florr.io 的做法，击杀更有反馈）
    this.spawnExpOrbs(m.x, m.y, Math.round(m.maxHp * 0.3), m.boss);

    const n = F.Util.randInt(F.C.DROP_COUNT[0], F.C.DROP_COUNT[1]) + (m.boss ? 3 : 0);
    for (let i = 0; i < n; i++) {
      const pid = F.pickByWeight(m.def.drop);
      const rarity = F.rollRarity(p, m.def, F.petal(pid));
      this.pickups.push(new F.Pickup(
        m.x + F.Util.rand(-18, 18), m.y + F.Util.rand(-18, 18), pid, rarity, p.uid
      ));
    }
    this.particles.spawn(m.x, m.y, { n: m.boss ? 40 : 12, color: '#ff8fa3', spMax: m.boss ? 300 : 180 });
    if (m.boss) {
      this.bossRespawnAt = this.bossRespawnAt || {};
      this.bossRespawnAt[m.def.reg] = this.t + F.BOSS_RESPAWN;
    }
    if (F.SFX) m.boss ? F.SFX.boss() : F.SFX.kill();
    if (m.boss) { this.cam.shake = 14; this.banner(m.name + ' 已被击败', 'good'); this.ring(m.x, m.y, { r0: 30, r1: 430, life: 0.9, color: '#ff8fb3', w: 6 }); }
  }

  killPlayer(p, src) {
    if (p.dead) return;
    p.dead = true;
    p.hp = 0;
    p.respawnAt = this.t + F.C.PLAYER.respawnTime;
    // 掉落 50% 未锁定花瓣（向下取整，至少留 1 片）
    const droppable = p.petals.filter(x => !x.locked);
    const dropCount = Math.min(droppable.length, Math.floor(p.petals.length / 2));
    const shuffled = droppable.slice().sort(() => Math.random() - 0.5);
    const dropping = shuffled.slice(0, dropCount);
    p.petals = p.petals.filter(x => !dropping.includes(x));
    for (const inst of dropping) {
      this.pickups.push(new F.Pickup(
        p.x + F.Util.rand(-60, 60), p.y + F.Util.rand(-60, 60),
        inst.pid, inst.rarity, -1
      ));
    }
    p.recompute();
    this.particles.spawn(p.x, p.y, { n: 30, color: '#ff6b81', spMax: 260 });
    if (F.SFX) F.SFX.death();
    this.lastDeath = { drop: dropCount };
    this.banner('你凋零了 · ' + Math.ceil(F.C.PLAYER.respawnTime) + 's 后复活', 'danger');
  }

  respawn() {
    const p = this.player;
    p.dead = false;
    p.hp = p.maxHp * F.C.PLAYER.respawnHP;
    p.laststandUsed = false;   // 每条命有一次免死
    p.x = -40; p.y = 1130;
    p.invuln = 3; p.lastHurt = this.t - 10;
    if (!p.petals.length) { p.equip(F.makePetal('p01', 'common')); p.recompute(); }
    this.cam.x = p.x; this.cam.y = p.y;
  }

  /* ---------- 每日悬赏（参考 florr.io 的 Challenge：每天 3 个小目标） ---------- */
  todayKey() {
    const d = new Date();
    return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
  }

  ensureDaily() {
    const key = this.todayKey();
    if (this.daily && this.daily.date === key) return this.daily;
    // 日期做种子：同一天不管刷新几次，拿到的都是同一组悬赏
    let seed = 0;
    for (const ch of key) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
    const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    const lvl = this.player ? this.player.level : 1;
    const pool = [
      { kind: 'kill', title: '清剿', goal: 20 + Math.floor(rnd() * 3) * 10, desc: n => `击杀任意生物 ${n} 只` },
      { kind: 'combine', title: '炼成', goal: 2 + Math.floor(rnd() * 2), desc: n => `成功合成花瓣 ${n} 次` },
      { kind: 'rare', title: '寻珍', goal: 2 + Math.floor(rnd() * 2), desc: n => `拾取稀有及以上花瓣 ${n} 片` },
      { kind: 'level', title: '绽放', goal: 1, desc: () => '升 1 级' },
      // Boss 悬赏只给 6 级以上的玩家（蜂后门槛），免得新手接到打不过的任务
      { kind: 'boss', title: '讨伐', goal: 1, desc: () => '击败任意一只 Boss' }
    ].filter(q => q.kind !== 'boss' || lvl >= 6);
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    const quests = pool.slice(0, 3).map(q => ({
      kind: q.kind, title: q.title, goal: q.goal, desc: q.desc(q.goal),
      prog: 0, done: false, claimed: false
    }));
    this.daily = { date: key, quests };
    return this.daily;
  }

  dailyAdd(kind, n = 1) {
    if (n <= 0) return;
    const d = this.ensureDaily();
    let finished = false;
    for (const q of d.quests) {
      if (q.kind !== kind || q.claimed || q.prog >= q.goal) continue;
      q.prog = Math.min(q.goal, q.prog + n);
      if (q.prog >= q.goal) { q.done = true; finished = true; }
    }
    if (finished) this.banner('悬赏可领取：按 K 打开悬赏面板', 'good');
  }

  /* 重置天赋：把已投的点全部退回 */
  resetTalents() {
    const p = this.player;
    const spent = Object.values(p.talents || {}).reduce((a, b) => a + b, 0);
    if (!spent) return 0;
    p.talentPts += spent;
    p.talents = {};
    p.recompute();
    this.banner(`天赋已重置，返还 ${spent} 点`, 'good');
    return spent;
  }

  /* 花 1 点天赋点：某条天赋 +1 级，立刻重算属性 */
  spendTalent(id) {
    const p = this.player;
    const def = F.TALENTS.find(t => t.id === id);
    if (!def || !p || p.talentPts <= 0) return false;
    const cur = p.talents[id] || 0;
    if (cur >= def.max) return false;
    p.talents[id] = cur + 1;
    p.talentPts--;
    p.recompute();
    if (F.SFX) F.SFX.pickup();
    this.floats.add(p.x + F.Util.rand(-10, 10), p.y - 40, def.n + ' Lv.' + (cur + 1), '#8fe3ff', 14);
    return true;
  }

  claimQuest(i) {
    const d = this.ensureDaily();
    const q = d.quests[i];
    const p = this.player;
    if (!q || !q.done || q.claimed || !p) return null;
    q.claimed = true;
    const exp = 80 + p.level * 20;
    p.gainExp(exp);
    const defs = F.PETALS;
    const pid = defs[Math.floor(Math.random() * defs.length)].id;
    const inst = F.makePetal(pid, 'unusual');
    p.inventory.push(inst);
    p.recompute();
    this._slotKey = '';    // 让花瓣槽重绘（+N 计数变化）
    this.floats.add(p.x, p.y - 34, '悬赏完成', '#ffd166', 15);
    this.particles.spawn(p.x, p.y, { n: 20, color: '#ffd166', spMax: 200 });
    if (F.SFX) F.SFX.levelup();
    // 奖励横幅放在最后：gainExp 可能顺手弹了「升级」，别把它顶掉
    this.banner(`悬赏奖励：+${exp} 经验 · ${F.petal(pid).n}（少见）`, 'good');
    return { exp, pid };
  }

  banner(msg, type) {
    this.eventMsg = msg; this.eventT = 3; this.eventType = type || '';
    if (F.UI && F.UI.el && F.UI.el.banner) F.UI.banner(msg, type);
  }

  /* 环形冲击波特效（只是一圈扩散描边，r 用世界坐标） */
  ring(x, y, opt = {}) {
    this.rings.push({
      x, y, t: 0, life: opt.life || 0.5,
      r0: opt.r0 || 10, r1: opt.r1 || 120,
      color: opt.color || '#ffffff', w: opt.w || 4
    });
  }

  /* ---------- 合成 ---------- */
  combine(silent) {
    const p = this.player;
    const all = [...p.petals, ...p.inventory].filter(x => F.rIdx(x.rarity) < 10);
    const byR = {};
    for (const x of all) (byR[x.rarity] = byR[x.rarity] || []).push(x);
    // 找最低档能凑 5 的
    for (const r of F.RARITY_ORDER) {
      const group = byR[r];
      if (group && group.length >= 5) {
        const use = group.slice(0, 5);
        // 移除
        for (const u of use) {
          let i = p.petals.indexOf(u); if (i >= 0) { p.petals.splice(i, 1); continue; }
          i = p.inventory.indexOf(u); if (i >= 0) p.inventory.splice(i, 1);
        }
        const nextR = F.RARITY_ORDER[F.rIdx(r) + 1];
        if (Math.random() < 0.6) {
          const inst = F.makePetal(use[0].pid, nextR);
          p.equip(inst);
          p.recompute();
          this.dailyAdd('combine', 1);
          this.combined++;
          if (!silent) this.banner(`合成成功：${F.petal(inst.pid).n} → ${F.RARITY[nextR].cn}`, 'good');
          this._lastOk = true;
        } else {
          // 规格：失败只损失 2 片，另外 3 片退回
          for (let k = 0; k < 3; k++) p.equip(use[k]);
          p.recompute();
          if (!silent) this.banner('合成失败 · 损失 2 片', 'warn');
          this._lastOk = false;
        }
        if (!silent) p.fillSlots();
        return true;
      }
    }
    if (!silent) this.banner('没有可合成的 5 片同档花瓣');
    return false;
  }

  /* 一键合成：反复调用 combine，直到凑不出 5 片同档（每次净减 ≥2 片，必然收敛） */
  combineAll() {
    let ok = 0, fail = 0, guard = 0;
    while (guard++ < 2000 && this.combine(true)) {
      if (this._lastOk) ok++; else fail++;
    }
    if (ok + fail === 0) {
      this.banner('没有可合成的花瓣（要 5 片同档）', 'warn');
      return { ok: 0, fail: 0 };
    }
    // 批量合成会用掉上阵的花瓣、结果又被保底规则挡回背包，结束后把空槽补满
    this.player.fillSlots();
    if (F.SFX) F.SFX.levelup();
    this.banner(`一键合成：成功 ${ok} 次${fail ? '，失败 ' + fail + ' 次' : ''}`, fail ? '' : 'good');
    return { ok, fail };
  }
};
