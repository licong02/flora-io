/* =========================================================
   花游 · Flora.io — 实体层（玩家 / 花瓣 / 弹道 / 掉落）
   ========================================================= */
window.F = window.F || {};

let UID = 1;

/* =================== 玩家 =================== */
F.Player = class {
  constructor(x, y) {
    const C = F.C.PLAYER;
    this.uid = UID++;
    this.x = x; this.y = y;
    this.r = C.bodyRadius;
    this.level = 1;
    this.exp = 0;
    this.talents = {};      // 天赋：id → 已投点数
    this.talentPts = 0;     // 可用天赋点（每升 1 级 +1）
    this.reserve = [null, null, null, null, null];   // 备用花瓣槽（数字键 1-5 与主槽对调）
    this.extendT = 0;       // 按住 Shift 延伸花瓣的插值 0..1
    this.maxHp = C.baseHP;
    this.hp = this.maxHp;
    this.petals = [];          // 装备中的花瓣实例
    this.inventory = [];       // 背包（未装备）
    this.facing = 0;           // 鼠标方向
    this.angle = 0;            // 花瓣旋转角
    this.lastHurt = -99;
    this.dead = false;
    this.respawnAt = 0;
    this.invuln = 0;
    this.slowT = 0;            // 蛛网 / 沙暴减速
    this.stunT = 0;            // 食人花禁锢
    this.poisonT = 0;          // 敌方毒弹中毒
    this.poisonDps = 0;
    this.shieldHp = 0;
    this.bubbleReady = 0;
    this.iframe = 0;
    this.laststandUsed = false;
    this.hitFlash = 0;
    this.recompute();
    this.hp = this.maxHp;
  }

  get slots() {
    const C = F.C.PLAYER;
    return Math.min(C.slotMax, C.slotStart + Math.floor(this.level / 5));
  }

  /* 汇总所有花瓣的属性加成 */
  recompute() {
    const C = F.C.PLAYER;
    const s = { armor: 0, speed: C.baseSpeed, regen: C.regenRate, luck: 0,
                crit: 0, lifesteal: 0, rot: C.petalRotSpeed, vision: 1,
                dodge: 0, reflect: 0, maxHp: this.maxHp };
    let hpBonus = 1;
    for (const p of this.petals) {
      const def = F.petal(p.pid);
      const v = F.petalStats(p);
      const m = def.m;
      if (m === 'armor') { s.armor += v.armor || 0; if (v.speed) s.speed *= (1 + v.speed); }
      if (m === 'thorns') s.reflect += v.reflect || 0;
      if (m === 'shield') s.shieldMax = (s.shieldMax || 0) + (v.absorb || 0);
      if (m === 'bubble') { s.hasBubble = true; s.bubbleCd = def.cd; }
      if (v.dodge) s.dodge += v.dodge;
      if (m === 'regen') s.regen += v.regen || 0;
      if (m === 'luck') s.luck += v.luck || 0;
      if (m === 'vision') s.vision += v.vision || 0;
      if (m === 'speed' || m === 'speed_phase') s.speed *= (1 + (v.speed || 0));
      if (m === 'rotspeed') s.rot *= (1 + (v.rot || 0));
      if (m === 'lifesteal') s.lifesteal += v.lifesteal || 0;
      if (m === 'hp_aura') hpBonus += v.maxHp || 0;
      if (m === 'allstat') { hpBonus += v.allstat || 0; s.speed *= (1 + (v.allstat || 0)); s.armor += (v.allstat || 0); }
      if (v.allstat && m === 'armor') hpBonus += v.allstat;
    }
    // 天赋加成（按 T 分配，立刻生效）
    const T = this.talents || {};
    const tl = id => T[id] || 0;
    s.dmgMult = 1 + 0.06 * tl('pow');
    hpBonus *= 1 + 0.08 * tl('vig');
    s.speed *= 1 + 0.03 * tl('swift');
    s.rot *= 1 + 0.05 * tl('rot');
    s.luck += 10 * tl('luck');
    s.armor += 0.02 * tl('guard');
    s.expMult = 1 + 0.08 * tl('greed');
    s.pickR = 1 + 0.12 * tl('pick');
    s.armor = Math.min(0.9, s.armor);
    // 免死（深潭之泪）：原来只在 takeDamage 里读 this.laststand，却没人给它赋值 → 永远不触发
    this.laststand = this.petals.some(p => F.petal(p.pid).m === 'laststand');
    if (!this.laststand) this.laststandUsed = false;
    s.crit = (s.luck / 100) * F.C.CRIT_PER_LUCK * 100 / 100 * 5 / 100 * 100; // luck/100*5%
    s.crit = Math.min(0.75, (s.luck / 100) * 5);
    const newMax = Math.floor(C.baseHP + (this.level - 1) * C.hpPerLevel) * hpBonus;
    if (newMax !== this.maxHp) { this.maxHp = Math.max(1, Math.round(newMax + 1e-6)); this.hp = Math.min(this.hp, this.maxHp); }
    this.s = s;
  }

  get expNeeded() { return F.expFor(this.level); }

  gainExp(n) {
    if (this.level >= F.C.PLAYER.maxLevel) return;
    const levelBefore = this.level, slotsBefore = this.slots;
    this.exp += n * (this.s.expMult || 1);
    while (this.exp >= this.expNeeded && this.level < F.C.PLAYER.maxLevel) {
      this.exp -= this.expNeeded;
      this.level++;
      this.recompute();
      this.hp = this.maxHp;
      if (F.game) {
        F.game.floats.add(this.x, this.y - 30, 'LV ' + this.level, '#ffe14d', 16);
        F.game.particles.spawn(this.x, this.y, { n: 18, color: '#ffe14d', spMax: 200 });
        if (F.SFX) F.SFX.levelup();
      }
    }
    if (this.level !== levelBefore && F.game) {
      if (this.slots > slotsBefore) this.fillSlots();   // 新槽位直接从背包补上最好的一片
      if (F.game.dailyAdd) F.game.dailyAdd('level', 1);
      F.game.ring(this.x, this.y, { r0: 16, r1: 180, life: 0.6, color: '#ffe14d', w: 5 });
      this.talentPts += this.level - levelBefore;
      const slotTxt = this.slots > slotsBefore ? ` · 花瓣槽 +${this.slots - slotsBefore}（${this.slots}）` : '';
      F.game.banner(`升级！Lv.${this.level}${slotTxt} · 天赋点 +${this.level - levelBefore}（T）`, 'good');
    }
  }

  /* 装备花瓣 */
  /* 战力评分：稀有度优先，同档再比实际数值。
     注意换算要按「等效输出」而不是按点数：1 点护甲（0.25 = 25% 减伤）远不如
     1 点伤害（10 = 每 0.5 秒 10 伤害）。早先 armor×120 让拾到一片甲壳就把
     攻击花瓣全顶掉，玩家手里只剩防御件、一只怪也打不死。 */
  score(inst) {
    const v = F.petalStats(inst);
    return F.rIdx(inst.rarity) * 1000
      + Math.round((v.dmg || 0) * 6 + (v.armor || 0) * 60 + (v.regen || 0) * 4
        + (v.speed || 0) * 100 + (v.lifesteal || 0) * 100 + (v.luck || 0) * 0.5
        + (v.push || 0) * 0.3);
  }

  equip(inst) {
    const isAtk = x => { const d = F.petal(x.pid); return d && d.t === 'attack'; };
    if (this.petals.length >= this.slots) {
      // 槽满：换掉战力最低的一片（同稀有度也按实际数值比）
      let worst = 0;
      for (let i = 1; i < this.petals.length; i++) {
        if (this.score(this.petals[i]) < this.score(this.petals[worst])) worst = i;
      }
      if (isAtk(inst)) {
        // 新来的攻击花瓣优先顶替最弱的非攻击槽，输出位比辅助值钱
        for (let i = 0; i < this.petals.length; i++) {
          if (!isAtk(this.petals[i]) && this.score(this.petals[i]) < this.score(this.petals[worst])) worst = i;
        }
      } else {
        // 自动换装不允许把攻击花瓣换到少于 2 片（否则拾到防御件就再也打不死怪）
        const atkCount = this.petals.filter(isAtk).length;
        if (isAtk(this.petals[worst]) && atkCount <= 2) { this.inventory.push(inst); return false; }
      }
      if (this.score(inst) <= this.score(this.petals[worst])) {
        this.inventory.push(inst); return false;
      }
      this.inventory.push(this.petals[worst]);
      this.petals[worst] = inst;
    } else {
      this.petals.push(inst);
    }
    this.recompute();
    return true;
  }

  /* 把背包里战力最高的花瓣补进空槽（一键合成用完上阵花瓣后，别留下空槽） */
  fillSlots() {
    let changed = false;
    while (this.petals.length < this.slots && this.inventory.length) {
      let bi = 0;
      for (let i = 1; i < this.inventory.length; i++) {
        if (this.score(this.inventory[i]) > this.score(this.inventory[bi])) bi = i;
      }
      this.petals.push(this.inventory.splice(bi, 1)[0]);
      changed = true;
    }
    if (changed) this.recompute();
    return changed;
  }

  /* 手动切换：从背包装备一片（槽满则与指定槽位交换，默认换战力最低的） */
  equipFromBag(uid, slotIdx) {
    const i = this.inventory.findIndex(x => String(x.uid) === String(uid));
    if (i < 0) return false;
    const inst = this.inventory.splice(i, 1)[0];
    if (this.petals.length < this.slots) {
      this.petals.push(inst);
    } else {
      let k = slotIdx;
      if (k == null || k < 0 || k >= this.petals.length) {
        k = 0;
        for (let j = 1; j < this.petals.length; j++) {
          if (this.score(this.petals[j]) < this.score(this.petals[k])) k = j;
        }
      }
      this.inventory.push(this.petals[k]);
      this.petals[k] = inst;
    }
    this.recompute();
    if (this.hp > this.maxHp) this.hp = this.maxHp;
    return true;
  }

  /* ---------- 备用槽（数字键 1-5 与主槽快速对调） ---------- */
  /* 背包 → 备用槽，或备用槽 → 背包 */
  toggleReserve(uid) {
    const r = this.reserve.findIndex(x => x && String(x.uid) === String(uid));
    if (r >= 0) { this.inventory.push(this.reserve[r]); this.reserve[r] = null; return true; }
    const i = this.inventory.findIndex(x => String(x.uid) === String(uid));
    if (i < 0) return false;
    const k = this.reserve.findIndex(x => !x);
    if (k < 0) return false;
    this.reserve[k] = this.inventory.splice(i, 1)[0];
    return true;
  }

  /* 数字键 1-5：备用槽 i 与主槽 i 对调（主槽空着就直接放上去） */
  swapReserve(i) {
    if (i < 0 || i >= this.reserve.length) return false;
    const b = this.reserve[i];
    if (!b) return false;
    const a = this.petals[i] || null;
    this.reserve[i] = a;
    if (a) this.petals[i] = b; else this.petals.push(b);
    this.recompute();
    if (this.hp > this.maxHp) this.hp = this.maxHp;
    return true;
  }

  /* 手动切换：卸下槽位里的花瓣回背包 */
  unequip(uid) {
    const i = this.petals.findIndex(x => String(x.uid) === String(uid));
    if (i < 0) return false;
    this.inventory.push(this.petals.splice(i, 1)[0]);
    this.recompute();
    if (this.hp > this.maxHp) this.hp = this.maxHp;
    return true;
  }

  takeDamage(dmg, source) {
    if (this.dead || this.invuln > 0) return;
    const reg = F.regionAt(this.x, this.y);
    if (reg && reg.safe) return;   // 安全区免伤
    // 受击硬直：同一次接触窗口内的多段伤害只吃一次（参考 florr 的花瓣挡伤节奏）
    if (this.iframe > 0) return;
    this.iframe = 0.22;
    if (F.SFX) F.SFX.hurt();

    // 花瓣格挡（florr 核心）：朝向攻击来源的花瓣先承受伤害并损耗耐久
    if (source && typeof source.x === 'number' && this.petalPos && this.petalPos.length) {
      const raw = dmg;
      const angToSrc = Math.atan2(source.y - this.y, source.x - this.x);
      for (const pp of this.petalPos) {
        const inst = pp.inst;
        if (!inst || inst.recharge > 0) continue;
        if (Math.abs(F.Util.angDiff(angToSrc, pp.ang)) > 0.7) continue;
        if (F.game && F.game.damagePetal) F.game.damagePetal(inst, dmg * 0.85);
        dmg *= 0.3;
        if (F.game && raw >= 3) F.game.floats.add(this.x, this.y - 26, '格挡', '#7EEF6D', 11);
        break;
      }
    }
    if (this.s.dodge && Math.random() < this.s.dodge) {
      F.game.floats.add(this.x, this.y - 20, 'MISS', '#9fe8ff', 13);
      return;
    }
    dmg *= (1 - this.s.armor);
    if (this.shieldHp > 0) {
      const absorbed = Math.min(this.shieldHp, dmg);
      this.shieldHp -= absorbed; dmg -= absorbed;
      if (this.shieldHp <= 0 && this.shieldMax) {
        F.game.particles.spawn(this.x, this.y, { n: 20, color: '#ff5f7e', spMax: 220 });
      }
    }
    if (this.s.hasBubble && this.bubbleReady <= 0) {
      this.bubbleReady = this.s.bubbleCd; dmg = 0;
      F.game.floats.add(this.x, this.y - 24, 'BLOCK', '#5ee7ff', 14);
    }
    if (this.laststand && !this.laststandUsed && this.hp - dmg <= 0) {
      dmg = Math.max(0, this.hp - 1);
      this.laststandUsed = true; this.invuln = 2;
      F.game.floats.add(this.x, this.y - 30, '免死!', '#ffe14d', 16);
    }
    this.hp -= dmg;
    this.lastHurt = F.game.t;
    this.hitFlash = 0.18;
    if (dmg > 0) {
      const shown = Math.round(dmg);
      if (shown > 0 && F.game) F.game.floats.add(this.x + F.Util.rand(-6, 6), this.y - 16, '-' + shown, '#ff6b81', 13);
    }
    if (this.hp <= 0) F.game.killPlayer(this, source);
  }
};

/* =================== 花瓣实例 =================== */
F.makePetal = (pid, rarity) => {
  const inst = { uid: UID++, pid, rarity, cdMap: {}, cd: 0, t: 0, shrink: 0, recharge: 0 };
  inst.maxDur = F.petalMaxDur(inst);
  inst.dur = inst.maxDur;
  return inst;
};

/* =================== 弹道 =================== */
F.Projectile = class {
  constructor(opt) {
    Object.assign(this, {
      x: 0, y: 0, vx: 0, vy: 0, r: 7, dmg: 20, life: 2, color: '#ffd166',
      pierce: false, hitSet: new Set(), mode: 'line', owner: null,
      homing: false, target: null, status: null, rarity: 'common', spin: 0, phase: 'out'
    }, opt);
    this.startX = this.x; this.startY = this.y;
  }
  update(dt, mobs) {
    this.life -= dt; this.spin += dt * 12;
    if (this.homing && this.target && !this.target.dead) {
      const a = Math.atan2(this.target.y - this.y, this.target.x - this.x);
      const sp = Math.hypot(this.vx, this.vy);
      this.vx = F.Util.lerp(this.vx, Math.cos(a) * sp, dt * 6);
      this.vy = F.Util.lerp(this.vy, Math.sin(a) * sp, dt * 6);
    }
    this.x += this.vx * dt; this.y += this.vy * dt;

    // boom 回程
    if (this.mode === 'boom') {
      const distHome = F.Util.dist(this.x, this.y, this.owner.x, this.owner.y);
      // 只在“出→回”翻转的那一帧清空命中表（回程可以再打一次）；
      // 之前放在 phase==='back' 里每帧清 → 贴着的怪每帧吃一次伤害
      if (this.phase === 'out' && distHome > 170) { this.phase = 'back'; this.hitSet.clear(); }
      if (this.phase === 'back') {
        const a = Math.atan2(this.owner.y - this.y, this.owner.x - this.x);
        const sp = 420;
        this.vx = Math.cos(a) * sp; this.vy = Math.sin(a) * sp;
        if (distHome < 26) this.life = 0;
      }
    }
  }
  hits(m) {
    return F.Util.dist(this.x, this.y, m.x, m.y) < this.r + m.r;
  }
};

/* =================== 掉落物 =================== */
F.Pickup = class {
  constructor(x, y, pid, rarity, ownerUid) {
    this.uid = UID++;
    this.x = x; this.y = y;
    this.pid = pid; this.rarity = rarity;
    this.ownerUid = ownerUid;
    this.protect = F.C.PICKUP_PROTECT;
    this.t = Math.random() * 6.28;
    this.vx = F.Util.rand(-40, 40); this.vy = F.Util.rand(-40, 40);
  }
  update(dt) {
    this.t += dt * 3;
    this.protect = Math.max(0, this.protect - dt);
    this.x += this.vx * dt; this.y += this.vy * dt;
    this.vx *= 0.9; this.vy *= 0.9;
  }
  canPick(p) { return this.protect <= 0 || this.ownerUid === p.uid; }
};
