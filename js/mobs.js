/* =========================================================
   花游 · Flora.io — 生物层（AI 状态机）
   ========================================================= */
window.F = window.F || {};

F.Mob = class {
  constructor(def, x, y) {
    this.uid = UID++;
    this.def = def;
    this.id = def.id;
    this.name = def.n;
    this.x = x; this.y = y;
    this.spawnX = x; this.spawnY = y;
    this.homeReg = (F.regionAt(x, y) || {}).id || null;
    this.maxHp = def.hp; this.hp = def.hp;
    this.dmg = def.dmg;
    this.spd = def.spd;
    this.ai = def.ai;
    this.boss = !!def.boss;
    this.r = def.boss ? (def.hp > 100000 ? 46 : def.hp > 10000 ? 34 : 26) : Math.max(9, Math.min(20, def.hp / 12));
    this.dead = false;
    this.hitFlash = 0;
    this.state = 'idle';
    this.stateT = 0;
    this.cd = 0;
    this.skillCd = 0;          // 独立技能计时器（不和接触伤害共用 cd）
    this.ang = Math.random() * 6.28;
    this.wander = Math.random() * 6.28;
    this.stunT = 0; this.slowT = 0; this.slowMul = 1;
    this.poisonT = 0; this.poisonDps = 0;
    this.vulnT = 0;
    this.aggro = false;
    this.lastHurt = -99;
    this.combo = 0;
    this.phase = 1;
    this.segments = [];
    this.legs = 0;
    if (this.ai === 'segment' || this.ai === 'boss_centipede') {
      const n = this.ai === 'segment' ? 9 : 14;
      for (let i = 0; i < n; i++) this.segments.push({ x, y });
    }
  }

  get alive() { return !this.dead; }

  hurt(dmg, src, crit) {
    if (this.dead) return 0;
    let d = dmg * (this.vulnT > 0 ? 1.2 : 1);
    this.hp -= d;
    this.hitFlash = 0.14;
    this.lastHurt = F.game.t;
    if (this.boss && !this.aggro && F.game) {
      F.game.banner(this.name + ' 被激怒了！', 'danger');
      F.game.ring(this.x, this.y, { r0: 24, r1: 190, life: 0.5, color: '#ff5f7e', w: 5 });
    }
    this.aggro = true;
    if (this.hp <= 0) { this.dead = true; F.game.killMob(this, src); }
    return d;
  }

  update(dt, p) {
    if (this.dead) return;
    // 脱战：玩家跑远了就放弃（florr 手感，避免被无限追着磨血）
    if (!this.boss && this.aggro) {
      const dToP = Math.hypot(p.x - this.x, p.y - this.y);
      if (dToP > 460 && this.t - this.lastHurt > 3) this.aggro = false;
      if (dToP > 900) this.aggro = false;
    }
    // Boss 资格门槛：等级不够的玩家不触发 Boss 的主动追击（但打它就会被还手）。
    // 用 Boss 自己的 bossLv，而不是区域最低等级 —— 草原 lv[0]=1，导致 1 级
    // 出村就被 3000 血的蜂后追着打。
    if (this.boss && !this.aggro) {
      const reg = F.REGIONS.find(r => r.id === this.def.reg);
      const minLv = this.def.bossLv || (reg && reg.lv ? reg.lv[0] : 1);
      if (p.level < minLv) return;
    }
    // Boss 领地硬约束：跳跃/冲锋会把位置瞬移过去，必须在每帧末尾钳回来
    if (this.boss) {
      const bx = this.x - this.spawnX, by = this.y - this.spawnY;
      const bd = Math.hypot(bx, by);
      const lim = 460;
      if (bd > lim) {
        this.x = this.spawnX + bx / bd * lim;
        this.y = this.spawnY + by / bd * lim;
        this.returning = true;
      }
    }
    // 区域牵制：离家太远就返回（Boss 放宽）
    const homeD = Math.hypot(this.x - this.spawnX, this.y - this.spawnY);
    const leash = this.boss ? 700 : 380;
    if (homeD > leash) this.returning = true;
    else if (homeD < leash * 0.72) this.returning = false;
    // 区域牵制：出了自家区域就回家（普通怪不过界，草原不会混进核心的幻彩蝶）
    if (!this.boss && this.homeReg) {
      const rNow = F.regionAt(this.x, this.y);
      if (!rNow || rNow.id !== this.homeReg) this.returning = true;
    }
    if (this.returning && this.state !== 'dive' && this.state !== 'erupt') {
      const a = Math.atan2(this.spawnY - this.y, this.spawnX - this.x);
      this.x += Math.cos(a) * this.spd * 1.6 * dt;
      this.y += Math.sin(a) * this.spd * 1.6 * dt;
      if (homeD > leash * 1.6) { this.hp = this.maxHp; this.aggro = false; }
      return;
    }
    // 安全区排斥：生物不能进入花之村庄
    const here = F.regionAt(this.x, this.y);
    if (here && here.safe) {
      const a = Math.atan2(this.spawnY - this.y, this.spawnX - this.x);
      this.x += Math.cos(a) * Math.max(60, this.spd) * dt * 1.4;
      this.y += Math.sin(a) * Math.max(60, this.spd) * dt * 1.4;
      return;
    }
    this.stateT += dt;
    this.cd = Math.max(0, this.cd - dt);
    this.skillCd = Math.max(0, this.skillCd - dt);
    this.hitFlash = Math.max(0, this.hitFlash - dt);
    this.stunT = Math.max(0, this.stunT - dt);
    this.slowT = Math.max(0, this.slowT - dt);
    if (this.slowT <= 0) this.slowMul = 1;
    this.vulnT = Math.max(0, this.vulnT - dt);

    if (this.poisonT > 0) {
      this.poisonT -= dt;
      this.hp -= this.poisonDps * dt;
      if (this.hp <= 0) { this.dead = true; F.game.killMob(this, p); return; }
    }

    const dx = p.x - this.x, dy = p.y - this.y;
    const dist = Math.hypot(dx, dy) || 1;
    const toward = Math.atan2(dy, dx);
    const canAct = this.stunT <= 0 && !p.dead;

    switch (this.ai) {
      case 'patrol': {
        if (dist < F.C.AGGRO.active) { this.aggro = true; }
        if (this.aggro) this.moveTo(dt, p.x, p.y, 1);
        else this.wanderStep(dt, 0.5);
        this.touchDamage(p, dist);
        break;
      }
      case 'chaser': {
        if (dist < F.C.AGGRO.active || this.aggro) this.moveTo(dt, p.x, p.y, 1.15);
        else this.wanderStep(dt, 0.4);
        this.touchDamage(p, dist);
        break;
      }
      case 'passive': {
        if (dist < F.C.AGGRO.passive * 1.5 && canAct) {
          this.moveTo(dt, this.x - dx * 3, this.y - dy * 3, 1);
        } else this.wanderStep(dt, 0.7);
        break;
      }
      case 'flee': {
        this.wanderStep(dt, 0.6);
        this.touchDamage(p, dist);
        break;
      }
      case 'shell': {
        if (this.state === 'shell') {
          this.stateT += dt;
          if (this.stateT > 2) { this.state = 'idle'; }
        } else {
          if (dist < F.C.AGGRO.active) this.moveTo(dt, p.x, p.y, 0.6);
          else this.wanderStep(dt, 0.3);
        }
        this.touchDamage(p, dist);
        break;
      }
      case 'burrow': {
        if (this.state === 'idle') {
          this.moveTo(dt, p.x, p.y, 0.7);
          if (dist < 140 && this.cd <= 0) { this.state = 'dive'; this.stateT = 0; }
        } else if (this.state === 'dive') {
          if (this.stateT > 1.2) {
            // 破土位置偏离玩家 28px（原来直接传送到玩家脚下 —— 正好落在花瓣轨道内侧，
            // 之后 moveTo 的死区让它永远停在怀里，玩家打不到、它一直咬）
            const a = Math.random() * 6.28;
            this.state = 'rise'; this.x = p.x + Math.cos(a) * 28; this.y = p.y + Math.sin(a) * 28;
            this.stateT = 0;
            F.game.particles.spawn(this.x, this.y, { n: 14, color: '#8b6b3f', spMax: 180 });
          }
        } else if (this.state === 'rise') {
          if (this.stateT > 0.35) { this.state = 'idle'; this.cd = 5; }
        }
        this.touchDamage(p, dist);
        break;
      }
      case 'charge': {
        if (this.state === 'idle') {
          this.moveTo(dt, p.x, p.y, 0.55);
          if (dist < 260 && this.cd <= 0) { this.state = 'wind'; this.stateT = 0; this.chargeAng = toward; }
        } else if (this.state === 'wind') {
          if (this.stateT > 0.7) { this.state = 'dash'; this.stateT = 0; }
        } else if (this.state === 'dash') {
          this.x += Math.cos(this.chargeAng) * 420 * dt;
          this.y += Math.sin(this.chargeAng) * 420 * dt;
          if (this.stateT > 0.55) { this.state = 'idle'; this.cd = 3; }
        }
        this.touchDamage(p, dist);
        break;
      }
      case 'weave': {
        if (dist < 320) {
          const orbit = toward + Math.PI / 2;
          const w = this.state === 'dash' ? 0 : 1;
          this.x += Math.cos(orbit) * this.spd * 0.75 * dt * w;
          this.y += Math.sin(orbit) * this.spd * 0.75 * dt * w;
          if (this.cd <= 0) { this.state = 'dash'; this.stateT = 0; this.cd = 2.6; this.dashAng = toward; }
          if (this.state === 'dash') {
            this.x += Math.cos(this.dashAng) * 380 * dt;
            this.y += Math.sin(this.dashAng) * 380 * dt;
            if (this.stateT > 0.4) this.state = 'idle';
          }
        } else this.wanderStep(dt, 0.6);
        this.touchDamage(p, dist);
        break;
      }
      case 'web': {
        if (dist < 300) {
          if (dist > 120) this.moveTo(dt, p.x, p.y, 0.8);
          if (this.cd <= 0) {
            this.cd = 4;
            F.game.spawnWeb(this.x, this.y, toward);
          }
        } else this.wanderStep(dt, 0.5);
        this.touchDamage(p, dist);
        break;
      }
      case 'segment': {
        this.moveTo(dt, p.x, p.y, 1);
        this.followSegments(dt);
        this.touchDamage(p, dist);
        break;
      }
      case 'ranged': {
        if (dist < 420) {
          if (dist < 260) this.moveTo(dt, this.x - dx, this.y - dy, 0.8);
          else if (dist > 360) this.moveTo(dt, p.x, p.y, 0.6);
          if (this.cd <= 0) { this.cd = 3; F.game.spawnSpore(this.x, this.y, p.x, p.y); }
        } else this.wanderStep(dt, 0.4);
        break;
      }
      case 'jump': {
        if (this.state === 'idle') {
          this.wanderStep(dt, 0.5);
          if (dist < 250 && this.cd <= 0) {
            this.state = 'jump'; this.stateT = 0; this.cd = 2.2;
            this.jumpFrom = { x: this.x, y: this.y };
            this.jumpTo = { x: p.x, y: p.y };
          }
        } else if (this.state === 'jump') {
          const k = Math.min(1, this.stateT / 0.6);
          this.x = F.Util.lerp(this.jumpFrom.x, this.jumpTo.x, k);
          this.y = F.Util.lerp(this.jumpFrom.y, this.jumpTo.y, k);
          this.hop = Math.sin(k * Math.PI) * 22;
          if (k >= 1) {
            this.state = 'idle'; this.hop = 0;
            F.game.shockwave(this.x, this.y, 60, this.dmg, p);
          }
        }
        this.touchDamage(p, dist);
        break;
      }
      case 'water': {
        if (dist < 340) {
          const orbit = toward + Math.PI / 2;
          this.x += Math.cos(orbit) * this.spd * dt;
          this.y += Math.sin(orbit) * this.spd * dt;
          if (this.cd <= 0 && dist < 150) { this.cd = 2; }
        } else this.wanderStep(dt, 0.8);
        this.touchDamage(p, dist);
        break;
      }
      case 'leech': {
        this.moveTo(dt, p.x, p.y, 0.9);
        if (dist < this.r + p.r + 6) {
          this.slowT = 0.1;
          if (this.cd <= 0) { this.cd = 0.5; p.takeDamage(this.dmg * 0.5, this); this.hp = Math.min(this.maxHp, this.hp + this.dmg * 0.5); }
        }
        this.touchDamage(p, dist);
        break;
      }
      case 'sweep': {
        if (this.state === 'idle') {
          if (dist > 70) this.moveTo(dt, p.x, p.y, 0.9);
          if (dist < 110 && this.cd <= 0) { this.state = 'wind'; this.stateT = 0; this.cd = 3.2; this.sweepAng = toward; }
        } else if (this.state === 'wind') {
          if (this.stateT > 1.0) {
            this.state = 'slash'; this.stateT = 0;
            const inArc = Math.abs(F.Util.angDiff(this.sweepAng, toward)) < Math.PI / 4;
            if (dist < 120 && inArc) p.takeDamage(this.dmg, this);
            F.game.spawnSlash(this.x, this.y, this.sweepAng);
          }
        } else if (this.state === 'slash') {
          if (this.stateT > 0.25) this.state = 'idle';
        }
        break;
      }
      case 'roll': {
        if (this.state === 'idle') {
          this.moveTo(dt, p.x, p.y, 0.8);
          if (dist < 300 && this.cd <= 0) { this.state = 'roll'; this.stateT = 0; this.cd = 3.5; this.rollAng = toward; }
        } else if (this.state === 'roll') {
          this.x += Math.cos(this.rollAng) * 360 * dt;
          this.y += Math.sin(this.rollAng) * 360 * dt;
          if (this.stateT > 0.8) this.state = 'idle';
        }
        this.touchDamage(p, dist);
        break;
      }
      case 'vshot': {
        if (dist < 400) {
          if (dist < 180) this.moveTo(dt, this.x - dx, this.y - dy, 0.5);
          if (this.cd <= 0) {
            this.cd = 2.8;
            for (let i = -1; i <= 1; i++) F.game.spawnVenom(this.x, this.y, toward + i * 0.32);
          }
        } else this.wanderStep(dt, 0.5);
        this.touchDamage(p, dist);
        break;
      }
      case 'steal': {
        if (this.state === 'idle') {
          if (dist < 340 && this.cd <= 0) { this.state = 'dive'; this.stateT = 0; this.diveFrom = { x: this.x, y: this.y }; }
          else this.wanderStep(dt, 0.7);
        } else if (this.state === 'dive') {
          const k = Math.min(1, this.stateT / 0.55);
          this.x = F.Util.lerp(this.diveFrom.x, p.x, k);
          this.y = F.Util.lerp(this.diveFrom.y, p.y, k);
          if (k >= 1) {
            this.state = 'away'; this.stateT = 0; this.cd = 7;
            if (p.petals.length && Math.random() < 0.5) {
              const i = F.Util.randInt(0, p.petals.length - 1);
              if (!p.petals[i].locked) {
                p.inventory.push(p.petals.splice(i, 1)[0]);
                p.recompute();
                F.game.floats.add(p.x, p.y - 26, '花瓣被叼走!', '#ff9f43', 14);
              }
            }
          }
        } else if (this.state === 'away') {
          this.x += (this.diveFrom.x - this.x) * dt * 1.6;
          this.y += (this.diveFrom.y - this.y) * dt * 1.6;
          if (this.stateT > 2) this.state = 'idle';
        }
        break;
      }
      case 'trap': {
        if (dist < 320 && this.cd <= 0) {
          this.cd = 5;
          F.game.spawnTrap(p.x, p.y, this.dmg);
        }
        break;
      }
      case 'turret': {
        if (dist < 200 && this.cd <= 0) { this.cd = 0.9; p.takeDamage(this.dmg * 0.35, this); }
        break;
      }
      case 'guard': {
        if (dist < 420) {
          if (this.state === 'idle') {
            this.moveTo(dt, p.x, p.y, 0.9);
            if (dist < 300 && this.cd <= 0) { this.state = 'dash'; this.stateT = 0; this.cd = 3.4; this.dashAng = toward; }
          } else if (this.state === 'dash') {
            this.x += Math.cos(this.dashAng) * 460 * dt;
            this.y += Math.sin(this.dashAng) * 460 * dt;
            if (this.stateT > 0.45) {
              this.state = 'idle';
              for (let i = 0; i < 3; i++) F.game.spawnSword(this.x, this.y, toward + (i - 1) * 0.7);
            }
          }
        } else this.wanderStep(dt, 0.5);
        this.touchDamage(p, dist);
        break;
      }
      case 'swallow': {
        if (this.state === 'idle') {
          if (dist < 130 && this.cd <= 0) { this.state = 'bite'; this.stateT = 0; this.cd = 5; this.biteAng = toward; }
        } else if (this.state === 'bite') {
          if (this.stateT > 0.5) {
            this.state = 'cd'; this.stateT = 0;
            if (dist < 140 && Math.abs(F.Util.angDiff(this.biteAng, toward)) < Math.PI / 4) {
              p.takeDamage(this.dmg, this);
              p.stunT = 1;
            }
          }
        } else if (this.state === 'cd') { if (this.stateT > 1.2) this.state = 'idle'; }
        break;
      }
      case 'boss_queen': {
        this.bossTick(dt, p, dist, toward);
        // 技能用独立计时器：cd 会被 touchDamage / 反伤重置，贴在玩家身上时
        // 技能反而永远放不出来，脱战后又每 1 秒狂召 4 只蚂蚁（草原变蚁窝）
        if (this.skillCd <= 0 && (this.aggro || dist < 520)) {
          this.skillCd = this.hp / this.maxHp < 0.3 ? 6 : 10;
          // 召唤上限：同区域最多 10 只工蚁，满了就不再召，避免无限累积
          const ants = F.game.mobs.filter(m => m.id === 'ant' && m.def.reg === this.def.reg).length;
          const room = Math.max(0, 10 - ants);
          for (let i = 0; i < Math.min(4, room); i++) {
            const a = Math.random() * 6.28;
            F.game.spawnMob('ant', this.x + Math.cos(a) * 60, this.y + Math.sin(a) * 60);
          }
          const shots = this.hp / this.maxHp < 0.3 ? 5 : 3;
          for (let i = 0; i < shots; i++) F.game.spawnVenom(this.x, this.y, toward + (i - (shots - 1) / 2) * 0.3);
        }
        this.touchDamage(p, dist);
        break;
      }
      case 'boss_centipede': {
        this.bossTick(dt, p, dist, toward);
        if (this.state === 'idle') {
          if (this.stateT > 5) {
            this.state = Math.random() < 0.5 ? 'charge' : 'circle';
            this.stateT = 0;
          }
          this.moveTo(dt, p.x, p.y, 1);
        } else if (this.state === 'charge') {
          this.x += Math.cos(this.stateT * 1) * 0 + Math.cos(toward) * 520 * dt;
          this.y += Math.sin(toward) * 520 * dt;
          if (this.stateT > 1.2) { this.state = 'idle'; this.stateT = 0; }
        } else if (this.state === 'circle') {
          const orbit = toward + Math.PI / 2;
          this.x += Math.cos(orbit) * 340 * dt;
          this.y += Math.sin(orbit) * 340 * dt;
          if (this.stateT > 5) { this.state = 'idle'; this.stateT = 0; }
        }
        this.followSegments(dt);
        this.touchDamage(p, dist);
        break;
      }
      case 'boss_frog': {
        this.bossTick(dt, p, dist, toward);
        if (this.state === 'idle') {
          if (this.stateT > 3.5 && dist < 460) { this.state = 'jump'; this.stateT = 0; this.jumpFrom = { x: this.x, y: this.y }; this.jumpTo = { x: p.x, y: p.y }; this.jumpN = (this.jumpN || 0) + 1; }
        } else if (this.state === 'jump') {
          const k = Math.min(1, this.stateT / 0.55);
          this.x = F.Util.lerp(this.jumpFrom.x, this.jumpTo.x, k);
          this.y = F.Util.lerp(this.jumpFrom.y, this.jumpTo.y, k);
          this.hop = Math.sin(k * Math.PI) * 40;
          if (k >= 1) {
            this.hop = 0; this.state = 'idle'; this.stateT = 0;
            F.game.shockwave(this.x, this.y, 120, this.dmg, p);
            if (this.jumpN >= 3) { this.state = 'rest'; this.stateT = 0; this.jumpN = 0; }
          }
        } else if (this.state === 'rest') {
          if (this.stateT > 2) { this.state = 'idle'; this.stateT = 0; }
        }
        this.touchDamage(p, dist);
        break;
      }
      case 'boss_worm': {
        this.bossTick(dt, p, dist, toward);
        if (this.state === 'idle') {
          if (this.stateT > 3) { this.state = 'dive'; this.stateT = 0; }
          else this.moveTo(dt, p.x, p.y, 0.6);
        } else if (this.state === 'dive') {
          if (this.stateT > 1.5) { this.state = 'erupt'; this.stateT = 0; this.x = p.x; this.y = p.y; }
        } else if (this.state === 'erupt') {
          if (this.stateT > 0.3) {
            this.state = 'idle'; this.stateT = 0;
            if (F.Util.dist(this.x, this.y, p.x, p.y) < 100) p.takeDamage(this.dmg, this);
            F.game.particles.spawn(this.x, this.y, { n: 26, color: '#d9b26a', spMax: 260 });
          }
        }
        if (this.skillCd <= 0 && (this.aggro || dist < 700)) { this.skillCd = 30; F.game.sandstorm(); }
        this.touchDamage(p, dist);
        break;
      }
      case 'boss_world': {
        const ratio = this.hp / this.maxHp;
        const ph = ratio > 0.6 ? 1 : ratio > 0.2 ? 2 : 3;
        if (ph !== this.phase) {
          this.phase = ph;
          F.game.floats.add(this.x, this.y - 70, 'P' + ph, '#fff', 22);
          if (ph === 2) for (let i = 0; i < 4; i++) {
            const a = i / 4 * 6.28;
            F.game.spawnMob('guard', this.x + Math.cos(a) * 140, this.y + Math.sin(a) * 140);
          }
        }
        if (ph === 1 && this.cd <= 0) {
          this.cd = 2.2;
          for (let i = 0; i < 5; i++) F.game.spawnPetalRain(this.x + F.Util.rand(-220, 220), this.y + F.Util.rand(-220, 220));
        }
        if (ph === 3 && this.cd <= 0) {
          this.cd = 1.4;
          F.game.shockwave(this.x, this.y, 160, 25, p);
        }
        break;
      }
    }
  }

  bossTick(dt, p, dist, toward) {
    if (this.boss && dist < 60) p.takeDamage(this.dmg * 0.02, this);
  }

  moveTo(dt, tx, ty, mul) {
    const dx = tx - this.x, dy = ty - this.y;
    const d = Math.hypot(dx, dy) || 1;
    // 死区：已经贴身就不再挪动，否则角度每帧翻转会原地抽搐
    if (d < this.r * 1.15) { this.ang = Math.atan2(dy, dx); return; }
    const a = Math.atan2(dy, dx);
    // 转向限速：突然的侧向目标也不会瞬间掉头
    if (this.moveAng === undefined) this.moveAng = a;
    const da = F.Util.angDiff(this.moveAng, a);
    this.moveAng += Math.sign(da) * Math.min(Math.abs(da), 9 * dt);
    const sp = this.spd * mul * this.slowMul * Math.min(1, d / (this.r * 2.2));
    this.x += Math.cos(this.moveAng) * sp * dt;
    this.y += Math.sin(this.moveAng) * sp * dt;
    this.ang = this.moveAng;
  }

  wanderStep(dt, mul) {
    // 目标方向每隔一段时间才换，之后按限速平滑转向（原来是每帧加随机 → 高频抖动）
    this.wanderT = (this.wanderT || 0) - dt;
    if (this.wanderT <= 0) {
      this.wanderT = F.Util.rand(0.9, 2.4);
      this.wanderTarget = Math.random() * Math.PI * 2;
    }
    const d = F.Util.angDiff(this.wander, this.wanderTarget);
    this.wander += Math.sign(d) * Math.min(Math.abs(d), 2.2 * dt);

    const sp = this.spd * mul * this.slowMul;
    const nx = this.x + Math.cos(this.wander) * sp * dt;
    const ny = this.y + Math.sin(this.wander) * sp * dt;
    if (F.Util.dist(nx, ny, this.spawnX, this.spawnY) < 260) { this.x = nx; this.y = ny; }
    else this.wanderTarget = Math.atan2(this.spawnY - this.y, this.spawnX - this.x);
    this.ang = this.wander;
  }

  followSegments(dt) {
    let px = this.x, py = this.y;
    const spacing = Math.max(6, this.r * 0.55);
    for (const s of this.segments) {
      const dx = px - s.x, dy = py - s.y;
      const d = Math.hypot(dx, dy) || 1;
      if (d > spacing) {
        // 只补足超出间距的那部分，避免每帧定长位移造成的过冲震荡
        const k = Math.min(1, (d - spacing) / d) * Math.min(1, 14 * dt);
        s.x += dx * k;
        s.y += dy * k;
      }
      px = s.x; py = s.y;
    }
  }

  touchDamage(p, dist) {
    if (p.dead) return;
    if (dist < this.r + p.r + 2) {
      if (this.cd <= 0) {
        this.cd = 1.15;
        p.takeDamage(this.dmg, this);
        // 荆棘反伤
        if (p.s.reflect > 0) this.hurt(this.dmg * p.s.reflect, p);
        // 蒲公英击退
      }
    }
  }
};
