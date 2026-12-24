/* =========================================================================
 * 《花游 · Flora.io》 核心逻辑
 * - 11 档稀有度 / 掉落双重封顶 / 合成 / 死亡掉落
 * - 26 种生物行为（含 5 个区域 Boss）
 * - 与渲染、DOM 完全解耦，可在 Node 中直接模拟测试
 * ========================================================================= */
(function (global) {
  'use strict';

  const D = global.DATA;
  const P = D.PLAYER;
  const TAU = Math.PI * 2;
  const DEG = Math.PI / 180;

  /* --------------------------------- 工具 --------------------------------- */
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);
  const dist2 = (ax, ay, bx, by) => (ax - bx) * (ax - bx) + (ay - by) * (ay - by);
  const angDiff = (a, b) => {
    let d = (a - b) % TAU;
    if (d > Math.PI) d -= TAU;
    if (d < -Math.PI) d += TAU;
    return Math.abs(d);
  };
  const rarityOf = (k) => (typeof k === 'number' ? D.RARITIES[k] : D.RARITY_BY_KEY[k]);
  const isNum = (v) => typeof v === 'number' && !isNaN(v);

  const SPIN_MODES = new Set(['spin', 'status_poison', 'status_tear', 'status_grab', 'knockback', 'slow']);
  const PROJECTILE_MODES = new Set(['line', 'pierce_line', 'dart', 'boom', 'homing', 'venom_shot', 'spore', 'boulder']);
  const ATTACK_MODES = new Set([...SPIN_MODES, ...PROJECTILE_MODES, 'nova', 'scythe']);

  // 数值倍率：哪些字段随稀有度成长
  const SCALE_KEYS = new Set(['dmg', 'dot', 'armor', 'dur', 'regen', 'absorb', 'luck', 'thorns', 'lifesteal', 'speed', 'rot', 'vision']);
  const ROUND_KEYS = new Set(['dmg', 'dot', 'armor', 'dur', 'regen', 'absorb', 'luck']);

  function petalStats(def, rarity) {
    const rarityIdx = typeof rarity === 'number' ? rarity : rarityOf(rarity).index;
    const mult = D.RARITIES[rarityIdx].mult;
    const out = {};
    for (const k in def.base) {
      const v = def.base[k];
      if (k === 'allstat' || k === 'hp' || k === 'dodge' || k === 'slow' || k === 'slowAura' ||
          k === 'tear' || k === 'water' || k === 'phase' || k === 'range' || k === 'push' ||
          k === 'grab' || k === 'save' || k === 'invuln' || k === 'hitInterrupt') {
        out[k] = v;
      } else if (SCALE_KEYS.has(k)) {
        out[k] = ROUND_KEYS.has(k) ? Math.round(v * mult) : v * mult;
      } else {
        out[k] = v;
      }
    }
    if (out.slow !== undefined) out.slow = Math.min(0.85, out.slow);
    return out;
  }

  function fmt(n) {
    if (!isNum(n)) return String(n);
    return Math.abs(n) >= 1000 ? Math.round(n).toLocaleString('zh-CN') : String(Math.round(n * 10) / 10);
  }

  /* --------------------------------- 游戏 --------------------------------- */
  class Game {
    constructor(options = {}) {
      this.options = options;
      this.seed = options.seed != null ? options.seed : (Math.random() * 1e9) | 0;
      this.rng = mulberry32(this.seed);
      this.time = 0;
      this.clock = 0;
      this.uid = 1;
      this.floors = [
        ...D.REGIONS.map((r) => ({ ...r.rect, region: r.id })),
        ...D.CORRIDORS.map((c) => ({ ...c.rect, corridor: c.id })),
      ];
      this.creatures = [];
      this.projectiles = [];
      this.pickups = [];
      this.hazards = [];
      this.fx = [];
      this.particles = [];
      this.texts = [];
      this.logs = [];
      this.uiEvents = [];
      this.sfxQueue = [];
      this.spawnTimers = {};
      this.kills = 0;
      this.shake = 0;
      this.worldFirstKill = false;
      this.regionId = 'village';
      this.activeBossId = null;
      this.stats = this.freshStats();
      this.eventState = {
        nextStormAt: D.EVENTS.storm.firstAt,
        nextMigrationAt: D.EVENTS.migration.firstAt,
        storm: null,
        migration: null,
      };
      this.swarm = [];
      this.initPlayer();
      this.initCreatures();
      this.addLog('欢迎来到花海。WASD / 方向键移动，花瓣会自动攻击。', '#ffe0a3');
    }

    freshStats() {
      return {
        kills: 0, deaths: 0, petalsCollected: 0,
        combineAttempts: 0, combineSuccess: 0,
        bossKills: {}, visited: { village: true },
        rainbows: 0, worldEvents: 0, blessings: 0, maxRarity: 0,
      };
    }

    noteRarity(idx) {
      if (idx > (this.stats.maxRarity || 0)) this.stats.maxRarity = idx;
    }

    /* ------------------------------ 随机 ------------------------------ */
    rand(a, b) { return a + this.rng() * (b - a); }
    randInt(a, b) { return Math.floor(this.rand(a, b + 1)); }
    chance(p) { return this.rng() < p; }
    pick(arr) { return arr.length ? arr[Math.floor(this.rng() * arr.length)] : null; }
    weightedPick(table) {
      let total = 0;
      for (const [, w] of table) total += w;
      let r = this.rng() * total;
      for (const [key, w] of table) { r -= w; if (r <= 0) return key; }
      return table[table.length - 1][0];
    }

    /* ------------------------------ 玩家 ------------------------------ */
    initPlayer() {
      const reg = D.REGION_BY_ID.village;
      this.player = {
        x: reg.spawnPoint.x, y: reg.spawnPoint.y,
        r: P.bodyRadius,
        level: 1, exp: 0, expNeed: D.expToNext(1),
        hp: P.baseHP, maxHp: P.baseHP, baseMaxHp: P.baseHP,
        speed: P.baseSpeed, rotSpeed: P.petalRotSpeed, orbit: P.orbitRadius,
        armor: 0, armorPoints: 0, luck: 0, critChance: 0, critMult: P.critMult,
        regen: P.regenRate, regenBonus: 0, vision: 0, lifesteal: 0, thorns: 0,
        dodge: 0, allstat: 0, hpMult: 0, shield: 0, shieldMax: 0,
        bubbleMax: 0, bubbleCharges: 0, bubbleCd: 0, laststand: false,
        phase: false, phaseReady: false, phaseCd: 0, waterBoost: 0, slowAura: 0, sandHeart: false, sandCd: 0,
        slots: P.slotStart, petals: [], bag: [], materials: {},
        angle: 0, invuln: 1.5, dead: false, respawnT: 0,
        lastCombat: -99, hitFlash: 0, kills: 0,
        status: { slow: { amt: 0, t: 0 }, poison: { dps: 0, t: 0 }, grab: { t: 0 }, sandstorm: { t: 0 } },
        timedLuck: { amt: 0, t: 0 },
      };
      // 初始装备：4 片全部锁定（1 级免费锁 4 片）
      const starters = [['p01', 0], ['p01', 0], ['p17', 0], ['p31', 1]];
      for (const [id, rarity] of starters) {
        const it = this.makePetal(id, rarity, { locked: true });
        this.player.petals.push(it);
        this.noteRarity(it.rarity);
      }
      this.recalc();
      this.player.hp = this.player.maxHp;
    }

    makePetal(id, rarity, opts = {}) {
      const def = D.PETAL_BY_ID[id];
      if (!def) return null;
      const idx = clamp(typeof rarity === 'number' ? rarity : rarityOf(rarity).index, 0, 10);
      const it = {
        uid: this.uid++, id, rarity: idx,
        locked: !!opts.locked,
        dur: 0, maxDur: 0,
        nextHit: {}, fireCd: this.rand(0, 0.4), hitFx: 0,
        phaseCd: 0, blockCd: 0,
        stolen: false,
      };
      it.stats = petalStats(def, idx);
      if (it.stats.dur) { it.maxDur = it.stats.dur; it.dur = it.stats.dur; }
      if (opts.dur != null) it.dur = opts.dur;
      return it;
    }

    recalc() {
      const p = this.player;
      let armorPts = 0, speedMult = 0, rotMult = 0, regenBonus = 0, luck = 0,
        vision = 0, lifesteal = 0, thorns = 0, dodge = 0, allstat = 0, hpMult = 0,
        shieldMax = 0, bubbleMax = 0, waterBoost = 0, slowAura = 0;
      let laststand = false, phase = false, sandHeart = false;
      const hadPhase = !!p.phase;

      for (const it of p.petals) {
        const def = D.PETAL_BY_ID[it.id];
        if (!def) continue;
        it.stats = petalStats(def, it.rarity);
        const s = it.stats;
        switch (def.mode) {
          case 'armor':
            armorPts += s.armor || 0;
            speedMult += s.speed || 0;
            dodge += s.dodge || 0;
            allstat += s.allstat || 0;
            if (s.slowAura) slowAura = Math.max(slowAura, s.slowAura);
            if (s.dur) { if (it.maxDur !== s.dur) { it.maxDur = s.dur; it.dur = s.dur; } }
            break;
          case 'thorns': thorns += s.thorns || 0; break;
          case 'shield': shieldMax += s.absorb || 0; break;
          case 'bubble': bubbleMax += s.blocks || 1; break;
          case 'regen': regenBonus += s.regen || 0; break;
          case 'speed': speedMult += s.speed || 0; waterBoost += s.water || 0; break;
          case 'rotspeed': rotMult += s.rot || 0; break;
          case 'luck':
            // 幸运花粉（trigger=pickup）不提供常驻属性，拾取时进入 30s 临时增益。
            if (def.trigger !== 'pickup') luck += s.luck || 0;
            break;
          case 'vision': vision += s.vision || 0; break;
          case 'lifesteal': lifesteal += s.lifesteal || 0; break;
          case 'phase': speedMult += s.speed || 0; phase = true; break;
          case 'laststand': laststand = true; break;
          case 'hp_aura': hpMult += s.hp || 0; sandHeart = true; break;
          case 'allstat': allstat += s.allstat || 0; break;
          default: break;
        }
      }

      p.armorPoints = Math.min(90, armorPts * (1 + allstat));
      p.armor = Math.min(0.9, p.armorPoints / 100);
      p.speed = P.baseSpeed * (1 + speedMult + allstat * 0.5);
      p.rotSpeed = P.petalRotSpeed * (1 + rotMult);
      const timedLuck = p.timedLuck && p.timedLuck.t > 0 ? p.timedLuck.amt : 0;
      p.luck = Math.round((luck + timedLuck) * (1 + allstat * 0.5));
      p.critChance = (p.luck / 100) * 0.05;
      p.regen = P.regenRate + regenBonus * (1 + allstat * 0.5);
      p.vision = vision;
      p.lifesteal = Math.min(0.6, lifesteal);
      p.thorns = thorns;
      p.dodge = Math.min(0.75, dodge);
      p.allstat = allstat;
      p.hpMult = hpMult;
      p.shieldMax = Math.round(shieldMax * (1 + allstat * 0.5));
      p.shield = Math.min(p.shield, p.shieldMax);
      if (p.shieldMax > 0 && p.shield <= 0 && this.time - p.lastCombat > 3) p.shield = p.shieldMax;
      p.bubbleMax = bubbleMax;
      p.bubbleCharges = Math.min(p.bubbleCharges, p.bubbleMax);
      if (p.bubbleMax > 0 && p.bubbleCharges === 0 && p.bubbleCd <= 0) p.bubbleCharges = p.bubbleMax;
      p.waterBoost = waterBoost;
      p.slowAura = slowAura;
      p.laststand = laststand;
      p.phase = phase;
      p.sandHeart = sandHeart;
      if (phase && !hadPhase) { p.phaseReady = true; p.phaseCd = 0; }
      if (!phase) { p.phaseReady = false; p.phaseCd = 0; }
      const newMax = Math.round((P.baseHP + P.hpPerLevel * (p.level - 1)) * (1 + hpMult + allstat));
      const diff = newMax - p.maxHp;
      p.maxHp = newMax;
      p.baseMaxHp = P.baseHP + P.hpPerLevel * (p.level - 1);
      if (diff > 0) p.hp += diff;
      p.hp = Math.min(p.hp, p.maxHp);
    }

    /* ------------------------------ 装备操作 ------------------------------ */
    equip(it) {
      const p = this.player;
      if (p.petals.length >= p.slots) return false;
      const idx = p.bag.findIndex((b) => b.uid === it.uid);
      if (idx >= 0) p.bag.splice(idx, 1);
      if (!p.petals.some((b) => b.uid === it.uid)) p.petals.push(it);
      if (it.maxDur > 0 && it.dur <= 0) it.dur = it.maxDur;
      this.recalc();
      return true;
    }

    unequip(uid) {
      const p = this.player;
      const idx = p.petals.findIndex((b) => b.uid === uid);
      if (idx < 0) return false;
      const [it] = p.petals.splice(idx, 1);
      it.locked = false;
      p.bag.push(it);
      this.recalc();
      return true;
    }

    toggleLock(uid) {
      const p = this.player;
      const it = p.petals.find((b) => b.uid === uid) || p.bag.find((b) => b.uid === uid);
      if (!it) return { ok: false, msg: '未找到花瓣' };
      if (!it.locked) {
        const used = [...p.petals, ...p.bag].filter((x) => x.locked).length;
        if (used >= P.freeLocks) return { ok: false, msg: `免费锁链已用完（${P.freeLocks} 片）` };
        it.locked = true;
        return { ok: true, msg: '已锁定' };
      }
      it.locked = false;
      return { ok: true, msg: '已解锁' };
    }

    addPetalToInventory(it) {
      const p = this.player;
      if (p.petals.length < p.slots) {
        p.petals.push(it);
        this.recalc();
        return 'equipped';
      }
      p.bag.push(it);
      return 'bag';
    }

    grantPetal(id, rarity, opts = {}) {
      const def = D.PETAL_BY_ID[id];
      if (!def) return;
      const it = this.makePetal(id, rarity);
      const place = this.addPetalToInventory(it);
      this.noteRarity(it.rarity);
      const rar = D.RARITIES[it.rarity];
      this.ui({ type: 'toast', kind: 'petal', text: `获得 ${rar.name}·${def.name}`, rarity: it.rarity, place });
      this.addLog(`拾取 ${rar.name}·${def.name}${place === 'bag' ? '（背包）' : ''}`, rar.color);
      this.sfx('pickup');
      if (opts.fromPickup && def.trigger === 'pickup' && it.stats.luck) {
        this.player.timedLuck = { amt: it.stats.luck, t: def.dur || 30 };
        this.recalc();
        this.addText(this.player.x, this.player.y - 42, `幸运 +${this.player.luck} · 30s`, 2, false, rar.color);
        this.addLog(`幸运花粉绽放：幸运 +${this.player.luck}，持续 30 秒`, rar.color);
      }
    }

    grantMaterial(mid) {
      const m = D.MATERIAL_BY_ID[mid];
      if (!m) return;
      this.player.materials[mid] = (this.player.materials[mid] || 0) + 1;
      this.ui({ type: 'toast', kind: 'material', text: `获得材料 ${m.name}`, color: m.color });
      this.addLog(`获得材料 ${m.name}`, m.color);
      this.sfx('pickup');
    }

    /* ------------------------------ 合成 ------------------------------ */
    combineProgress(includeEquipped = false) {
      const p = this.player;
      const all = (includeEquipped ? [...p.bag, ...p.petals] : [...p.bag])
        .filter((it) => !it.locked && it.rarity < 10);
      const groups = {};
      const coreCounts = {};
      for (const it of all) {
        if (it.id === 'p36') coreCounts[it.rarity] = (coreCounts[it.rarity] || 0) + 1;
        const key = `${it.rarity}:${it.id}`;
        (groups[key] = groups[key] || []).push(it);
      }
      const out = [];
      for (const [key, items] of Object.entries(groups)) {
        const [rStr, id] = key.split(':');
        const rarity = Number(rStr);
        const def = D.PETAL_BY_ID[id];
        if (!def || rarity >= 10) continue;
        const count = items.length;
        const coreCount = coreCounts[rarity] || 0;
        // 花瓣核只能替代“同种花瓣缺的那 1 片”：必须已有 4 片同名花瓣 + 1 枚同档核。
        const coreUsed = id !== 'p36' && count === 4 && coreCount > 0;
        const have = coreUsed ? 5 : Math.min(5, count);
        out.push({
          rarity, id, name: def.name, color: def.color, count,
          coreCount, coreUsed, have, can: have >= 5,
          targetRarity: rarity + 1, targetColor: D.RARITIES[rarity + 1]?.color || def.color,
        });
      }
      out.sort((a, b) =>
        (Number(b.can) - Number(a.can)) || (b.rarity - a.rarity) ||
        (b.count - a.count) || a.id.localeCompare(b.id));
      return out;
    }

    combineGroups(includeEquipped = false) {
      return this.combineProgress(includeEquipped).filter((g) => g.can);
    }

    /** 合成：5 片同名同档 → 1 片高一档；仅能混入 1 枚同档花瓣核；默认只消耗背包 */
    combine(rarityIdx, includeEquipped = false, petalId = null) {
      const p = this.player;
      if (rarityIdx >= 10) return { success: false, reason: '已是最高档稀有度' };
      const ready = this.combineGroups(includeEquipped).filter((rec) => rec.rarity === rarityIdx);
      if (!petalId) petalId = ready[0]?.id || null;
      const recipe = petalId ? ready.find((rec) => rec.id === petalId) : null;
      if (!recipe) {
        return {
          success: false,
          reason: '需要 5 片同名同档花瓣（或 4 片同名 + 1 枚同档花瓣核）；已锁定花瓣不参与',
        };
      }
      const list = (includeEquipped ? [...p.bag, ...p.petals] : [...p.bag])
        .filter((it) => it.rarity === rarityIdx && !it.locked);
      const normal = list.filter((it) => it.id === petalId);
      const cores = list.filter((it) => it.id === 'p36');
      let selected;
      if (normal.length >= 5) selected = normal.slice(0, 5);
      else if (petalId !== 'p36' && normal.length === 4 && cores.length) selected = [cores[0], ...normal];
      if (!selected) return { success: false, reason: '合成材料不足' };

      const usedCore = selected.some((it) => it.id === 'p36' && petalId !== 'p36');
      this.stats.combineAttempts = (this.stats.combineAttempts || 0) + 1;
      const success = this.rng() < 0.6;
      let newPetal = null;
      const baseId = petalId;
      if (success) {
        for (const it of selected) this.removePetal(it.uid);
        const it = this.makePetal(baseId, rarityIdx + 1);
        const place = this.addPetalToInventory(it);
        newPetal = it;
        this.stats.combineSuccess = (this.stats.combineSuccess || 0) + 1;
        this.noteRarity(it.rarity);
        const def = D.PETAL_BY_ID[baseId];
        this.ui({ type: 'toast', kind: 'combine', text: `合成成功：${D.RARITIES[rarityIdx + 1].name}·${def.name}`, rarity: rarityIdx + 1 });
        this.addLog(`合成成功 → ${D.RARITIES[rarityIdx + 1].name}·${def.name}${place === 'bag' ? '（背包）' : ''}`, D.RARITIES[rarityIdx + 1].color);
        this.sfx('combine');
      } else {
        for (const it of selected.slice(0, 2)) this.removePetal(it.uid);
        this.ui({ type: 'toast', kind: 'combine', text: '合成失败：损失 2 片，保留 3 片' });
        this.addLog('合成失败，损失 2 片花瓣', '#ff8a8a');
        this.sfx('fail');
      }
      this.recalc();
      return { success, newPetal, baseId, usedCore };
    }

    /** 把背包花瓣换到指定槽位（槽位满时替换） */
    swapIntoSlot(uid, slotIndex) {
      const p = this.player;
      if (slotIndex < 0 || slotIndex >= p.slots) return { ok: false, reason: '槽位不存在' };
      const idx = p.bag.findIndex((it) => it.uid === uid);
      if (idx < 0) return { ok: false, reason: '花瓣不在背包' };
      const it = p.bag[idx];
      if (it.maxDur > 0 && it.dur <= 0) it.dur = it.maxDur;
      p.bag.splice(idx, 1);
      let replaced = null;
      if (slotIndex < p.petals.length) {
        replaced = p.petals[slotIndex];
        // 锁链跟随槽位：被替换的锁定花瓣把保护转给新花瓣
        if (replaced.locked) { replaced.locked = false; it.locked = true; }
        p.petals[slotIndex] = it;
        p.bag.push(replaced);
      } else {
        p.petals.push(it);
      }
      this.recalc();
      return { ok: true, item: it, replaced };
    }

    /** 按稀有度自动整理：背包与装备合并后取前 slots 片 */
    autoEquipBest() {
      const p = this.player;
      const typeScore = { attack: 3, defense: 2, support: 1.5, special: 1 };
      const all = [...p.petals, ...p.bag];
      all.sort((a, b) => {
        if (b.rarity !== a.rarity) return b.rarity - a.rarity;
        const ta = typeScore[D.PETAL_BY_ID[a.id].type] || 0;
        const tb = typeScore[D.PETAL_BY_ID[b.id].type] || 0;
        if (tb !== ta) return tb - ta;
        return a.uid - b.uid;
      });
      p.petals = all.slice(0, p.slots);
      p.bag = all.slice(p.slots);
      // 锁链只作用于装备栏，进入背包后解除
      for (const it of p.bag) it.locked = false;
      this.recalc();
      return { equipped: p.petals.length, bag: p.bag.length };
    }

    removePetal(uid) {
      const p = this.player;
      let i = p.petals.findIndex((it) => it.uid === uid);
      if (i >= 0) { p.petals.splice(i, 1); return true; }
      i = p.bag.findIndex((it) => it.uid === uid);
      if (i >= 0) { p.bag.splice(i, 1); return true; }
      return false;
    }

    /* ------------------------------ 经验 ------------------------------ */
    gainExp(amount) {
      const p = this.player;
      if (p.level >= P.maxLevel) return;
      p.exp += amount;
      this.addText(p.x, p.y - 30, `+${Math.round(amount)} XP`, 0, false, '#a8ffce');
      while (p.level < P.maxLevel && p.exp >= D.expToNext(p.level)) {
        p.exp -= D.expToNext(p.level);
        p.level++;
        const oldSlots = p.slots;
        p.slots = Math.min(P.slotMax, P.slotStart + Math.floor(p.level / 5));
        this.recalc();
        p.hp = Math.min(p.maxHp, p.hp + 20);
        this.sfx('levelup');
        this.ui({ type: 'levelup', level: p.level });
        this.addLog(`升到 ${p.level} 级${p.slots > oldSlots ? ` · 花瓣槽 +1（${p.slots}）` : ''}`, '#ffe066');
        this.addFx({ kind: 'levelup', x: p.x, y: p.y, life: 1.2, r: 30 });
        // 新槽位自动装备背包花瓣
        while (p.petals.length < p.slots && p.bag.length) {
          const it = p.bag.shift();
          p.petals.push(it);
          if (it.maxDur > 0 && it.dur <= 0) it.dur = it.maxDur;
        }
        this.recalc();
      }
      p.expNeed = D.expToNext(p.level);
      if (p.level >= P.maxLevel) p.exp = 0;
    }

    /* ------------------------------ 提示 ------------------------------ */
    ui(ev) {
      if (this.uiEvents.length > 24) this.uiEvents.shift();
      this.uiEvents.push({ ...ev, t: this.time });
    }
    sfx(name) {
      if (this.sfxQueue.length > 16) return;
      this.sfxQueue.push(name);
    }
    addLog(text, color = '#d9d3e0') {
      this.logs.push({ text, color, t: this.time });
      if (this.logs.length > 40) this.logs.shift();
    }
    addText(x, y, txt, rarity = 0, crit = false, color = null) {
      this.texts.push({
        x, y, txt, t: 0, life: crit ? 1.05 : 0.8,
        color: color || D.RARITIES[rarity].color, size: crit ? 20 : 14, crit,
      });
      if (this.texts.length > 90) this.texts.shift();
    }
    addFx(o) {
      this.fx.push({ t: 0, life: 0.5, ...o });
      if (this.fx.length > 120) this.fx.shift();
    }
    burst(x, y, color, n = 6, speed = 60) {
      for (let i = 0; i < n; i++) {
        const a = this.rand(0, TAU);
        const s = this.rand(0.4, 1) * speed;
        this.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, t: 0, life: this.rand(0.3, 0.7), color, size: this.rand(1.5, 3.4) });
      }
      if (this.particles.length > 260) this.particles.splice(0, this.particles.length - 260);
    }

    /* ------------------------------ 世界查询 ------------------------------ */
    regionAt(x, y) {
      for (const r of D.REGIONS) {
        const b = r.rect;
        if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return r;
      }
      return null;
    }
    canStand(x, y, r) {
      for (const f of this.floors) {
        if (x > f.x + r && x < f.x + f.w - r && y > f.y + r && y < f.y + f.h - r) return true;
      }
      return false;
    }
    isNight() { return (this.clock % 300) > 185; }
    inWater(x, y) {
      const reg = this.regionAt(x, y);
      return !!reg && reg.id === 'wetland' && y > 3820;
    }
    canHit(c) {
      return c && !c.dead && !c.untargetable && c.hp > 0;
    }
    getPetalLayout() {
      const p = this.player;
      const n = p.petals.length;
      if (!n) return [];
      const step = TAU / n;
      const base = p.angle * DEG;
      const out = [];
      for (let i = 0; i < n; i++) {
        const it = p.petals[i];
        const def = D.PETAL_BY_ID[it.id];
        const range = (it.stats && it.stats.range) || 0;
        const ang = base + i * step;
        out.push({
          it, def, index: i, ang,
          x: p.x + Math.cos(ang) * (p.orbit + range),
          y: p.y + Math.sin(ang) * (p.orbit + range),
        });
      }
      return out;
    }
    getBoss() {
      let best = null, bd = 1e9;
      for (const c of this.creatures) {
        if (!c.def.boss || c.dead) continue;
        const d = dist(c.x, c.y, this.player.x, this.player.y);
        const engaged = c.hp < c.maxHp && d < 1000;
        if ((d < 620 || engaged) && d < bd) { bd = d; best = c; }
      }
      return best;
    }

    /* ------------------------------ 花迹旅程 ------------------------------ */
    journeyState() {
      const s = this.stats || this.freshStats();
      const bossTotal = Object.values(s.bossKills || {}).reduce((a, b) => a + b, 0);
      const values = {
        enterMeadow: s.visited && s.visited.meadow ? 1 : 0,
        firstKill: s.kills || 0,
        collector: s.petalsCollected || 0,
        combine: s.combineSuccess || 0,
        enterForest: s.visited && s.visited.forest ? 1 : 0,
        firstBoss: bossTotal,
        enterWetland: s.visited && s.visited.wetland ? 1 : 0,
        enterDesert: s.visited && s.visited.desert ? 1 : 0,
        enterCore: s.visited && s.visited.core ? 1 : 0,
        worldbloom: s.bossKills && s.bossKills.worldbloom ? 1 : 0,
      };
      const steps = D.JOURNEY.map((def) => {
        const raw = values[def.id] || 0;
        const now = Math.min(def.goal, raw);
        return { ...def, now, raw, done: raw >= def.goal };
      });
      const done = steps.filter((x) => x.done).length;
      return {
        steps, done, total: steps.length, pct: Math.round(done / steps.length * 100),
        next: steps.find((x) => !x.done) || null,
      };
    }

    /* ------------------------------ 世界事件 ------------------------------ */
    activeEvent() {
      return this.eventState.storm || this.eventState.migration || null;
    }

    startStorm(regionId) {
      const cfg = D.EVENTS.storm;
      let reg = regionId ? D.REGION_BY_ID[regionId] : null;
      if (!reg || reg.safe) reg = this.pick(D.REGIONS.filter((r) => !r.safe));
      this.eventState.storm = {
        key: 'storm', region: reg.id, startAt: this.time,
        endsAt: this.time + cfg.duration, dropAcc: 0, drops: 0,
      };
      this.eventState.nextStormAt = this.time + cfg.interval;
      this.stats.worldEvents = (this.stats.worldEvents || 0) + 1;
      this.addLog(`【${cfg.name}】${reg.name}卷起漫天花瓣，区域生物伤害 ×${cfg.enrage}，持续 ${cfg.duration}s！`, cfg.color);
      this.ui({ type: 'worldEvent', phase: 'start', event: 'storm', name: cfg.name, region: reg.id, text: reg.name });
      this.sfx('event');
      return this.eventState.storm;
    }

    endStorm() {
      const ev = this.eventState.storm;
      if (!ev) return;
      this.eventState.storm = null;
      const reg = D.REGION_BY_ID[ev.region];
      this.addLog(`${reg.name}的花瓣风暴平息了。`, D.EVENTS.storm.color);
      this.ui({ type: 'worldEvent', phase: 'end', event: 'storm', name: D.EVENTS.storm.name, text: reg.name });
      this.sfx('eventEnd');
    }

    spawnStormPetal(storm) {
      const cfg = D.EVENTS.storm;
      const rarity = this.weightedPick(cfg.rarities);
      const pool = D.PETALS.filter((p) =>
        rarityOf(p.min).index <= rarity && rarity <= rarityOf(p.max).index);
      const def = this.pick(pool);
      if (!def) return;
      const b = D.REGION_BY_ID[storm.region].rect;
      let x, y;
      if (this.regionId === storm.region && !this.player.dead) {
        x = this.player.x + this.rand(-420, 420);
        y = this.player.y + this.rand(-320, 320);
      } else {
        x = this.rand(b.x + 40, b.x + b.w - 40);
        y = this.rand(b.y + 40, b.y + b.h - 40);
      }
      x = clamp(x, b.x + 24, b.x + b.w - 24);
      y = clamp(y, b.y + 24, b.y + b.h - 24);
      this.spawnPickup(def.id, rarity, x, y);
      storm.drops++;
    }

    startMigration(regionId) {
      const cfg = D.EVENTS.migration;
      let reg = regionId ? D.REGION_BY_ID[regionId] : null;
      if (!reg || reg.safe) reg = this.pick(D.REGIONS.filter((r) => !r.safe));
      const b = reg.rect;
      const dir = this.chance(0.5) ? 1 : -1;
      const startX = dir > 0 ? b.x + 44 : b.x + b.w - 44;
      const baseAngle = dir > 0 ? 0 : Math.PI;
      this.swarm = [];
      for (let i = 0; i < cfg.count; i++) {
        const y = b.y + b.h * 0.22 + (i + 0.5) / cfg.count * b.h * 0.56 + this.rand(-24, 24);
        this.swarm.push({
          id: this.uid++, x: startX + dir * i * 22, y,
          angle: baseAngle, baseAngle, dir, phase: this.rand(0, TAU),
          speed: cfg.speed + this.rand(-14, 22), hitCd: 0, dead: false, region: reg.id,
        });
      }
      this.eventState.migration = {
        key: 'migration', region: reg.id, startAt: this.time,
        endsAt: this.time + cfg.duration, collisions: 0, escaped: 0,
      };
      this.eventState.nextMigrationAt = this.time + this.rand(cfg.minInterval, cfg.maxInterval);
      this.stats.worldEvents = (this.stats.worldEvents || 0) + 1;
      this.addLog(`【${cfg.name}】${reg.name}上空掠来一群迁徙蜂！靠近会引来它们，引去撞击野生生物可造成 ${cfg.collideDamage} 伤害。`, cfg.color);
      this.ui({ type: 'worldEvent', phase: 'start', event: 'migration', name: cfg.name, region: reg.id, text: reg.name });
      this.sfx('event');
      return this.eventState.migration;
    }

    endMigration() {
      const ev = this.eventState.migration;
      if (!ev) return;
      this.eventState.migration = null;
      for (const sw of this.swarm) sw.dead = true;
      this.swarm = [];
      const reg = D.REGION_BY_ID[ev.region];
      const extra = ev.collisions ? ` · 共撞伤生物 ${ev.collisions} 次` : '';
      this.addLog(`${reg.name}的迁徙蜂群散去了${extra}。`, D.EVENTS.migration.color);
      this.ui({ type: 'worldEvent', phase: 'end', event: 'migration', name: D.EVENTS.migration.name, text: reg.name });
      this.sfx('eventEnd');
    }

    updateSwarm(dt) {
      if (!this.swarm.length) return;
      const cfg = D.EVENTS.migration;
      const p = this.player;
      const ev = this.eventState.migration;
      for (const sw of this.swarm) {
        if (sw.dead) continue;
        sw.hitCd = Math.max(0, sw.hitCd - dt);
        const dp = dist(sw.x, sw.y, p.x, p.y);
        let desired = sw.baseAngle;
        if (!p.dead && dp < cfg.chase) desired = Math.atan2(p.y - sw.y, p.x - sw.x);
        let diff = (desired - sw.angle) % TAU;
        if (diff > Math.PI) diff -= TAU;
        if (diff < -Math.PI) diff += TAU;
        sw.angle += clamp(diff, -2.4 * dt, 2.4 * dt);
        const boost = (!p.dead && dp < cfg.chase) ? 1.12 : 1;
        sw.x += Math.cos(sw.angle) * sw.speed * boost * dt;
        sw.y += Math.sin(sw.angle) * sw.speed * boost * dt + Math.sin(this.time * 5 + sw.phase) * 12 * dt;

        for (const c of this.creatures) {
          if (!this.canHit(c)) continue;
          if (dist(sw.x, sw.y, c.x, c.y) > c.r + 9) continue;
          this.damageCreature(c, cfg.collideDamage, { noScale: true, silent: false });
          this.addText(sw.x, sw.y - 16, `蜂群冲撞 ${cfg.collideDamage}`, 4, false, cfg.color);
          this.burst(sw.x, sw.y, cfg.color, 12, 110);
          this.addFx({ kind: 'ring', x: sw.x, y: sw.y, r: 30, life: 0.35, color: cfg.color });
          sw.dead = true;
          if (ev) ev.collisions++;
          break;
        }
        if (sw.dead) continue;

        if (!p.dead && dist(sw.x, sw.y, p.x, p.y) < p.r + 9 && sw.hitCd <= 0) {
          sw.hitCd = 0.9;
          this.hurtPlayer(cfg.aggression, null);
          this.knockPlayer(sw.angle, 26);
          this.burst(sw.x, sw.y, cfg.color, 8, 80);
        }
        const reg = this.regionAt(sw.x, sw.y);
        if (!reg || reg.id !== sw.region) { sw.dead = true; if (ev) ev.escaped++; }
      }
      this.swarm = this.swarm.filter((sw) => !sw.dead);
    }

    updateEvents(dt) {
      const ev = this.eventState;
      const cfg = D.EVENTS;
      if (!ev.storm && !ev.migration) {
        if (this.time >= ev.nextStormAt) this.startStorm();
        else if (this.time >= ev.nextMigrationAt) this.startMigration();
      }
      if (ev.storm) {
        if (this.time >= ev.storm.endsAt) {
          this.endStorm();
        } else {
          ev.storm.dropAcc += dt;
          while (ev.storm.dropAcc >= cfg.storm.dropEvery && ev.storm.drops < cfg.storm.maxDrops) {
            ev.storm.dropAcc -= cfg.storm.dropEvery;
            this.spawnStormPetal(ev.storm);
          }
          if (ev.storm.dropAcc > cfg.storm.dropEvery) ev.storm.dropAcc = 0;
        }
      }
      this.updateSwarm(dt);
      if (ev.migration && (this.time >= ev.migration.endsAt || this.swarm.length === 0)) this.endMigration();
    }

    /* ------------------------------ 主循环 ------------------------------ */
    update(dt, input) {
      dt = Math.min(dt, 0.05);
      this.time += dt;
      this.clock += dt;
      if (this.player.phase && !this.player.phaseReady) {
        this.player.phaseCd -= dt;
        if (this.player.phaseCd <= 0) { this.player.phaseReady = true; this.player.phaseCd = 0; }
      }
      this.updatePlayer(dt, input || {});
      this.updatePetals(dt);
      this.updateCreatures(dt);
      this.updateProjectiles(dt);
      this.updateHazards(dt);
      this.updateEvents(dt);
      this.updatePickups(dt);
      this.updateFx(dt);
      this.updateSpawns(dt);
      this.shake = Math.max(0, this.shake - dt * 22);
      this.creatures = this.creatures.filter((c) => !c.dead);
    }

    /* ------------------------------ 玩家更新 ------------------------------ */
    updatePlayer(dt, input) {
      const p = this.player;
      if (p.dead) {
        p.respawnT -= dt;
        if (p.respawnT <= 0) this.respawn();
        return;
      }
      p.invuln = Math.max(0, p.invuln - dt);
      p.hitFlash = Math.max(0, p.hitFlash - dt);
      p.sandCd = Math.max(0, p.sandCd - dt);
      p.angle = (p.angle + p.rotSpeed * dt) % 360;
      if (p.timedLuck.t > 0) {
        p.timedLuck.t -= dt;
        if (p.timedLuck.t <= 0) {
          p.timedLuck = { amt: 0, t: 0 };
          this.recalc();
        }
      }

      const reg = this.regionAt(p.x, p.y);
      if (reg && reg.id !== this.regionId) {
        const prev = D.REGION_BY_ID[this.regionId];
        this.regionId = reg.id;
        this.stats.visited[reg.id] = true;
        this.ui({ type: 'region', region: reg.id });
        if (!reg.safe && reg.level[0] > p.level) {
          this.addLog(`⚠ 危险区域：${reg.name}（推荐 ${reg.level[0]}-${reg.level[1]} 级）`, '#ff8a8a');
          this.sfx('warn');
        } else if (prev && prev.id !== reg.id) {
          this.addLog(`进入 ${reg.name}`, '#cbb6ff');
        }
      }

      // 状态（安全区净化）
      const st = p.status;
      if (reg && reg.safe) {
        st.poison.t = 0; st.slow.t = 0; st.grab.t = 0; st.sandstorm.t = 0; st.slow.amt = 0;
      }
      if (st.poison.t > 0) {
        st.poison.t -= dt;
        p.hp -= st.poison.dps * dt;
        if (p.hp <= 0) { this.playerDie(); return; }
      }
      if (st.slow.t > 0) st.slow.t -= dt; else st.slow.amt = 0;
      if (st.grab.t > 0) st.grab.t -= dt;
      if (st.sandstorm.t > 0) st.sandstorm.t -= dt;

      // 移动
      let mx = input.moveX || 0, my = input.moveY || 0;
      const len = Math.hypot(mx, my);
      if (len > 1) { mx /= len; my /= len; }
      if (st.grab.t > 0) { mx = 0; my = 0; }
      let sp = p.speed * (1 - st.slow.amt) * (st.sandstorm.t > 0 ? 0.8 : 1);
      if (this.inWater(p.x, p.y)) sp *= 1 + p.waterBoost;
      if (mx || my) {
        const nx = p.x + mx * sp * dt;
        if (this.canStand(nx, p.y, p.r)) p.x = nx;
        const ny = p.y + my * sp * dt;
        if (this.canStand(p.x, ny, p.r)) p.y = ny;
      }

      // 回血：脱战 5s 后
      const safe = reg && reg.safe;
      const combatAge = this.time - p.lastCombat;
      if (safe) {
        p.hp = Math.min(p.maxHp, p.hp + p.maxHp * 0.08 * dt);
      } else if (combatAge > P.regenDelay) {
        p.hp = Math.min(p.maxHp, p.hp + p.regen * dt);
      }
      // 护盾缓慢再生
      if (p.shieldMax > 0 && combatAge > 3) p.shield = Math.min(p.shieldMax, p.shield + p.shieldMax * 0.08 * dt);
      // 气泡充能
      if (p.bubbleCd > 0) {
        p.bubbleCd -= dt;
        if (p.bubbleCd <= 0 && p.bubbleCharges < p.bubbleMax) {
          p.bubbleCharges++;
          p.bubbleCd = 10;
          this.addText(p.x, p.y - 32, '气泡充盈', 2, false, '#9fe8ff');
        }
      }

      // 拾取
      for (const pk of this.pickups) {
        if (pk.taken) continue;
        const d = dist(pk.x, pk.y, p.x, p.y);
        if (d < 120) {
          const a = Math.atan2(p.y - pk.y, p.x - pk.x);
          pk.x += Math.cos(a) * 160 * dt;
          pk.y += Math.sin(a) * 160 * dt;
        }
        if (d < P.pickupRadius && (!pk.ownerOnly || pk.owner === 'player' || pk.protect <= 0)) {
          pk.taken = true;
          if (pk.kind === 'petal') {
            this.stats.petalsCollected = (this.stats.petalsCollected || 0) + 1;
            this.noteRarity(pk.rarity);
            this.grantPetal(pk.petalId, pk.rarity, { fromPickup: true });
          } else {
            this.grantMaterial(pk.materialId);
          }
        }
      }

      // 沙壳减速光环
      if (p.slowAura > 0) {
        for (const c of this.creatures) {
          if (c.dead) continue;
          if (dist(c.x, c.y, p.x, p.y) < 90) c.status.slow = { amt: p.slowAura, t: 0.3 };
        }
      }
    }

    /* ------------------------------ 花瓣 ------------------------------ */
    updatePetals(dt) {
      const p = this.player;
      if (p.dead) return;
      const layout = this.getPetalLayout();
      for (const L of layout) {
        const { it, def, x, y } = L;
        it.hitFx = Math.max(0, it.hitFx - dt);
        if (it.fireCd > 0) it.fireCd -= dt;
        if (def.mode === 'material' || !ATTACK_MODES.has(def.mode)) continue;

        if (SPIN_MODES.has(def.mode)) {
          for (const c of this.creatures) {
            if (!this.canHit(c)) continue;
            if (dist2(x, y, c.x, c.y) > (c.r + P.petalRadius) ** 2) continue;
            if ((it.nextHit[c.id] || 0) > this.time) continue;
            it.nextHit[c.id] = this.time + (def.cd || 0.5);
            it.hitFx = 0.3;
            if (def.mode === 'knockback') {
              const a = Math.atan2(c.y - p.y, c.x - p.x);
              this.knockCreature(c, a, it.stats.push || 80);
              this.burst(c.x, c.y, '#fff3b0', 4, 50);
            } else if (def.mode === 'slow') {
              c.status.slow = { amt: it.stats.slow, t: it.stats.slowDur };
              this.addText(c.x, c.y - c.r, '减速', 0, false, '#cfd6ff');
            } else {
              this.playerHitCreature(c, def.base.dmg, it, {});
              this.applyStatus(c, def, it.stats);
            }
          }
        } else {
          if (it.fireCd > 0) continue;
          const range = def.mode === 'nova' ? 90 : def.mode === 'scythe' ? 95 : def.mode === 'homing' ? 520 : 460;
          let target = null, bd = range * range;
          for (const c of this.creatures) {
            if (!this.canHit(c)) continue;
            const d2 = dist2(x, y, c.x, c.y);
            if (d2 < bd) { bd = d2; target = c; }
          }
          if (target) this.firePetal(it, def, target);
        }
      }
      // 清理过期的命中记录
      if (this.time % 5 < dt) {
        for (const it of p.petals) {
          for (const k in it.nextHit) if (it.nextHit[k] < this.time) delete it.nextHit[k];
        }
      }
    }

    firePetal(it, def, target) {
      const p = this.player;
      const s = it.stats;
      const ang = Math.atan2(target.y - p.y, target.x - p.x);
      it.fireCd = def.cd || 1;

      if (def.mode === 'nova' || def.mode === 'scythe') {
        const radius = s.radius || (def.mode === 'nova' ? 70 : 72);
        const arc = (s.arc || 90) * DEG;
        const hitList = [];
        for (const c of this.creatures) {
          if (!this.canHit(c)) continue;
          if (dist(c.x, c.y, p.x, p.y) > radius + c.r) continue;
          if (def.mode === 'scythe' && angDiff(Math.atan2(c.y - p.y, c.x - p.x), ang) > arc / 2) continue;
          hitList.push(c);
        }
        for (const c of hitList) {
          this.playerHitCreature(c, def.base.dmg, it, {});
          this.applyStatus(c, def, s);
        }
        this.addFx({ kind: def.mode === 'nova' ? 'nova' : 'slash', x: p.x, y: p.y, ang, r: radius, life: 0.45, color: def.color });
        this.shake = Math.max(this.shake, 3);
        this.sfx('nova');
        return;
      }

      const speedMap = { line: 470, pierce_line: 540, dart: 660, homing: 410, venom_shot: 530, spore: 360, boulder: 310, boom: 520 };
      const speed = speedMap[def.mode] || 450;
      const proj = {
        id: this.uid++, friendly: true, mode: def.mode, petalId: def.id, rarity: it.rarity,
        x: p.x + Math.cos(ang) * 22, y: p.y + Math.sin(ang) * 22,
        vx: Math.cos(ang) * speed, vy: Math.sin(ang) * speed,
        r: def.mode === 'boulder' ? 11 : def.mode === 'boom' ? 8 : 5,
        dmg: def.base.dmg, life: 1.2, angle: ang, hits: new Set(), leg: 0,
        pierce: def.mode === 'pierce_line',
        color: def.color, t: 0, targetId: def.mode === 'homing' ? target.id : null,
        fuse: def.mode === 'spore' ? 1.5 : 0,
      };
      // 规格：去程 1.2s 后折返，去程 / 回程各结算一次伤害。
      if (def.mode === 'boom') { proj.life = 3.2; proj.outTime = 1.2; }
      if (def.mode === 'dart') proj.life = 0.9;
      if (def.mode === 'boulder') proj.life = 1.1;
      if (def.mode === 'spore') {
        proj.life = 5; proj.fuse = 1.5;
        proj.targetX = target.x; proj.targetY = target.y;
        proj.vx = Math.cos(ang) * 330; proj.vy = Math.sin(ang) * 330;
      }
      this.projectiles.push(proj);
      this.sfx('shoot');
    }

    applyStatus(c, def, s) {
      if (!c || c.dead) return;
      switch (def.mode) {
        case 'status_poison':
          c.status.poison = { dps: s.dot || 5, t: s.dotDur || 3 };
          break;
        case 'status_tear':
          c.status.tear = s.tearDur || 5;
          break;
        case 'status_grab':
          if (!c.def.boss) c.status.grab = s.grab || 1;
          c.status.poison = { dps: s.dot || 20, t: s.dotDur || 1 };
          break;
        case 'venom_shot':
          c.status.slow = { amt: s.slow || 0.4, t: 2 };
          c.status.poison = { dps: s.dot || 6, t: s.dotDur || 3 };
          break;
        case 'slow':
          c.status.slow = { amt: s.slow, t: s.slowDur };
          break;
        default: break;
      }
    }

    /* ------------------------------ 伤害 ------------------------------ */
    playerHitCreature(c, baseDmg, it, opts) {
      const p = this.player;
      const crit = this.rng() < p.critChance;
      const dealt = this.damageCreature(c, baseDmg, {
        rarity: it.rarity, crit, petalId: it.id,
      });
      if (p.lifesteal > 0 && dealt > 0) {
        this.healPlayer(dealt * p.lifesteal);
      }
      if (crit) this.sfx('crit');
      return dealt;
    }

    damageCreature(c, baseDmg, opts = {}) {
      if (!c || c.dead || c.untargetable) return 0;
      const p = this.player;
      let dmg = baseDmg;
      if (!opts.noScale) {
        dmg *= D.RARITIES[opts.rarity || 0].mult * (1 + p.allstat * 0.5);
        if (opts.crit) dmg *= P.critMult;
        if (c.status.tear > 0) dmg *= 1.2;
        if (c.type === 'worldbloom' && c.phase === 3) dmg *= 2;
        if (c.def.id === 'ladybug' && c.shellT > 0) dmg *= 0.5;
      }
      dmg = Math.max(1, dmg);
      c.lastCombat = this.time;
      c.hitFlash = 0.15;
      c.awake = true;
      if (c.def.id === 'ladybug') c.shellT = 2;
      if (c.parts) {
        this.damageSegments(c, dmg);
      } else {
        c.hp -= dmg;
      }
      if (!opts.silent) {
        this.addText(c.x + this.rand(-6, 6), c.y - c.r - 4, Math.round(dmg), opts.rarity || 0, !!opts.crit);
        this.burst(c.x, c.y, opts.crit ? '#fff2a8' : '#ffd8c0', opts.crit ? 8 : 4, 70);
        this.sfx(c.def.boss ? 'hitBoss' : 'hit');
      }
      if (c.hp <= 0) this.killCreature(c);
      else if (c.def.id === 'vine' && !opts.noScale && p.hp > 0) {
        // 受击反击
        this.hurtPlayer(8, c);
      }
      return dmg;
    }

    damageSegments(c, dmg) {
      let remaining = dmg;
      let guard = 0;
      while (remaining > 0 && guard++ < 40) {
        const part = [...c.parts].reverse().find((pt) => pt.alive);
        if (!part) break;
        const applied = Math.min(part.hp, remaining);
        part.hp -= applied;
        remaining -= applied;
        if (part.hp <= 0.001) {
          part.hp = 0;
          part.alive = false;
          this.onSegmentBreak(c, part);
        }
      }
      c.hp = c.parts.reduce((sum, pt) => sum + (pt.alive ? pt.hp : 0), 0);
      if (c.hp <= 0) this.killCreature(c);
    }

    onSegmentBreak(c, part) {
      const rar = this.rollRarity(this.player, c.def, D.PETAL_BY_ID.p06);
      this.spawnPickup('p06', rar, c.x + this.rand(-24, 24), c.y + this.rand(-24, 24));
      // 规格 5.2：蜈蚣每节独立受击掉落“蜈蚣节”。
      this.spawnMaterial('m02', c.x + this.rand(-24, 24), c.y + this.rand(-24, 24));
      this.burst(c.x, c.y, '#c07b4a', 10, 80);
      this.addFx({ kind: 'ring', x: c.x, y: c.y, r: 26, life: 0.4, color: '#ffd2a2' });
      this.addText(c.x, c.y - 20, '节断裂', 0, false, '#ffbe82');
    }

    knockCreature(c, ang, distPx) {
      if (c.def.boss) return;
      const reg = D.REGION_BY_ID[c.def.region].rect;
      c.x = clamp(c.x + Math.cos(ang) * distPx, reg.x + c.r, reg.x + reg.w - c.r);
      c.y = clamp(c.y + Math.sin(ang) * distPx, reg.y + c.r, reg.y + reg.h - c.r);
    }

    killCreature(c) {
      if (c.dead) return;
      c.dead = true;
      c.hp = 0;
      this.kills++;
      this.player.kills++;
      this.stats.kills = (this.stats.kills || 0) + 1;
      if (c.def.boss) this.stats.bossKills[c.type] = (this.stats.bossKills[c.type] || 0) + 1;
      const exp = Math.max(1, c.maxHp * 0.3);
      const firstWorld = c.type === 'worldbloom' && !this.worldFirstKill;
      if (firstWorld) this.worldFirstKill = true;
      this.gainExp(exp);
      this.dropLoot(c, firstWorld);
      this.burst(c.x, c.y, c.def.color, c.def.boss ? 40 : 14, c.def.boss ? 160 : 90);
      this.addFx({ kind: 'ring', x: c.x, y: c.y, r: c.r * (c.def.boss ? 3 : 1.4), life: 0.6, color: c.def.color });
      this.sfx(c.def.boss ? 'bossDown' : 'kill');
      if (c.def.boss) {
        this.addLog(`击败 ${c.def.name}！`, '#ffd76e');
        this.ui({ type: 'bossDown', name: c.def.name });
      }
      if (c.stolen) {
        this.spawnPickup(c.stolen.id, c.stolen.rarity, c.x, c.y);
        c.stolen = null;
      }
      if (firstWorld) {
        this.addLog('世界之花首杀！创世花瓣已经绽放。', '#ffffff');
      }
      this.spawnTimers[c.def.id] = c.def.respawn;
    }

    dropLoot(c, firstWorld = false) {
      // 世界之花首杀：创世花瓣必定掉落（唯一）
      if (firstWorld) {
        this.spawnPickup('p40', 10, c.x, c.y - 20);
        this.addLog('创世花瓣从世界之花的残瓣中浮现。', '#ffffff');
      }
      // 彩虹瓢虫：击杀必掉 1 片随机史诗花瓣。
      if (c.rainbow) {
        const r = D.EVENTS.rainbow.epicRarity;
        const pool = D.PETALS.filter((p) => rarityOf(p.min).index <= r && r <= rarityOf(p.max).index);
        const gift = this.pick(pool);
        if (gift) {
          this.spawnPickup(gift.id, r, c.x + this.rand(-18, 18), c.y - 12);
          this.stats.rainbows = (this.stats.rainbows || 0) + 1;
          this.addLog(`彩虹瓢虫的祝福：史诗·${gift.name}`, D.RARITIES[r].color);
          this.ui({ type: 'toast', kind: 'rainbow', text: `彩虹瓢虫必掉：史诗·${gift.name}`, rarity: r });
        }
      }
      // 世界之花：单人即伤害榜 top1，额外获得 1 片随机 omega 花瓣（花神馈赠）。
      if (c.type === 'worldbloom') {
        const b = D.EVENTS.blessing;
        const pool = D.PETALS.filter((p) =>
          rarityOf(p.min).index <= b.rarity && b.rarity <= rarityOf(p.max).index);
        const gift = this.pick(pool);
        if (gift) {
          this.spawnPickup(gift.id, b.rarity, c.x + this.rand(-24, 24), c.y + 16);
          this.stats.blessings = (this.stats.blessings || 0) + 1;
          this.addLog(`花神馈赠降临：${D.RARITIES[b.rarity].name}·${gift.name}`, b.color);
          this.ui({ type: 'worldEvent', phase: 'blessing', event: 'blessing', name: b.name,
            text: `花神馈赠降临：${D.RARITIES[b.rarity].name}·${gift.name}`, rarity: b.rarity });
        }
      }
      const count = 1 + Math.floor(this.rand(0, 3));
      for (let i = 0; i < count; i++) {
        const key = this.weightedPick(c.def.drops);
        if (key.startsWith('m')) {
          this.spawnMaterial(key, c.x + this.rand(-26, 26), c.y + this.rand(-26, 26));
        } else {
          if (key === 'p40') continue;
          const def = D.PETAL_BY_ID[key];
          const rarity = this.rollRarity(this.player, c.def, def);
          this.spawnPickup(key, rarity, c.x + this.rand(-26, 26), c.y + this.rand(-26, 26));
        }
      }
    }

    rollRarity(killer, target, petalDef) {
      const cap = Math.min(rarityOf(target.maxRarity).index, rarityOf(petalDef.max).index);
      const floor = rarityOf(petalDef.min).index;
      const luckBonus = 1 + (killer.luck || 0) / 200;
      for (let idx = cap; idx >= floor; idx--) {
        const chance = D.RARITIES[idx].baseDrop * luckBonus;
        if (this.rng() < chance) return idx;
      }
      return floor;
    }

    spawnPickup(petalId, rarity, x, y) {
      const reg = this.regionAt(x, y);
      if (reg) {
        const b = reg.rect;
        x = clamp(x, b.x + 14, b.x + b.w - 14);
        y = clamp(y, b.y + 14, b.y + b.h - 14);
      }
      const a = this.rand(0, TAU), s = this.rand(20, 55);
      this.pickups.push({
        id: this.uid++, kind: 'petal', petalId, rarity, x, y,
        vx: Math.cos(a) * s, vy: Math.sin(a) * s,
        t: 0, ownerOnly: true, owner: 'player', protect: P.pickupProtect, taken: false,
      });
    }

    spawnMaterial(mid, x, y) {
      this.pickups.push({
        id: this.uid++, kind: 'material', materialId: mid, rarity: 2, x, y,
        vx: this.rand(-30, 30), vy: this.rand(-30, 30),
        t: 0, ownerOnly: true, owner: 'player', protect: P.pickupProtect, taken: false,
      });
    }

    /* ------------------------------ 玩家受伤 ------------------------------ */
    hurtPlayer(amount, source, opts = {}) {
      const p = this.player;
      if (p.dead || p.invuln > 0) return 0;
      const reg = this.regionAt(p.x, p.y);
      if (reg && reg.safe) return 0;
      if (reg && this.eventState.storm && this.eventState.storm.region === reg.id) {
        amount *= D.EVENTS.storm.enrage;
      }
      if (!opts.dot) {
        if (p.dodge > 0 && this.rng() < p.dodge) {
          this.addText(p.x, p.y - 26, '闪避', 1);
          return 0;
        }
        if (p.phase && p.phaseReady) {
          p.phaseReady = false; p.phaseCd = 20; p.invuln = 0.4;
          this.addText(p.x, p.y - 26, '相位闪避', 8);
          this.burst(p.x, p.y, '#ff9de0', 12, 90);
          return 0;
        }
        if (p.bubbleCharges > 0) {
          p.bubbleCharges--;
          p.bubbleCd = 10;
          this.addText(p.x, p.y - 26, '气泡格挡', 2);
          this.addFx({ kind: 'ring', x: p.x, y: p.y, r: 34, life: 0.4, color: '#9fe8ff' });
          this.sfx('block');
          return 0;
        }
      }
      let dmg = amount;
      if (p.shield > 0) {
        const absorbed = Math.min(p.shield, dmg);
        p.shield -= absorbed;
        dmg -= absorbed;
        if (p.shield <= 0.01) this.onShieldBreak();
        if (dmg <= 0.001) {
          p.lastCombat = this.time;
          this.addText(p.x, p.y - 26, '护盾吸收', 3, false, '#ffcf5c');
          return 0;
        }
      }
      if (!opts.ignoreArmor) dmg *= 1 - p.armor;
      dmg = Math.max(dmg, opts.dot ? dmg : 1);
      if (!opts.dot) this.damageDurability(dmg * (p.armor > 0 ? 1 : 0.2));
      if (dmg >= p.hp && p.laststand) {
        p.laststand = false;
        p.hp = 1;
        p.invuln = 2;
        this.removePetalByMode('laststand');
        this.addText(p.x, p.y - 30, '深潭之泪 · 免死', 5);
        this.addFx({ kind: 'ring', x: p.x, y: p.y, r: 46, life: 0.8, color: '#7fe3ff' });
        this.sfx('laststand');
        this.recalc();
        return 0;
      }
      p.hp -= dmg;
      p.lastCombat = this.time;
      p.hitFlash = 0.2;
      if (p.sandHeart && p.sandCd <= 0 && !opts.dot) {
        p.sandCd = 1;
        this.addFx({ kind: 'ring', x: p.x, y: p.y, r: 110, life: 0.45, color: '#e6c68f' });
        for (const c of this.creatures) {
          if (c.dead) continue;
          if (dist(c.x, c.y, p.x, p.y) < 110 + c.r) {
            this.damageCreature(c, 20, { noScale: true, silent: true });
            c.status.slow = { amt: 0.4, t: 2 };
          }
        }
      }
      this.shake = Math.max(this.shake, Math.min(9, 2 + dmg * 0.12));
      if (!opts.dot) {
        this.addText(p.x, p.y - 26, Math.round(dmg), 0, false, '#ff8a8a');
        this.sfx('hurt');
        if (p.thorns > 0 && source && !source.dead) {
          this.damageCreature(source, dmg * p.thorns, { noScale: true, silent: true });
        }
      }
      if (p.hp <= 0) this.playerDie();
      return dmg;
    }

    onShieldBreak() {
      const p = this.player;
      this.addFx({ kind: 'ring', x: p.x, y: p.y, r: 80, life: 0.5, color: '#ffcf5c' });
      this.addText(p.x, p.y - 34, '蜜盾破碎', 3);
      for (const c of this.creatures) {
        if (c.dead) continue;
        if (dist(c.x, c.y, p.x, p.y) < 100) c.status.slow = { amt: 0.4, t: 2 };
      }
    }

    damageDurability(amount) {
      const p = this.player;
      const armors = p.petals.filter((it) => {
        const def = D.PETAL_BY_ID[it.id];
        return def.mode === 'armor' && it.maxDur > 0;
      });
      if (!armors.length) return;
      const totalArmor = armors.reduce((s, it) => s + (it.stats.armor || 0), 0) || 1;
      for (const it of armors) {
        it.dur -= amount * ((it.stats.armor || 0) / totalArmor);
        if (it.dur <= 0) {
          const def = D.PETAL_BY_ID[it.id];
          this.removePetal(it.uid);
          this.recalc();
          this.addLog(`${D.RARITIES[it.rarity].name}·${def.name} 耐久耗尽破碎`, '#ff9a9a');
          this.ui({ type: 'toast', kind: 'break', text: `${def.name} 破碎了` });
          this.sfx('break');
        }
      }
    }

    removePetalByMode(mode) {
      const p = this.player;
      const idx = p.petals.findIndex((it) => D.PETAL_BY_ID[it.id].mode === mode);
      if (idx >= 0) { p.petals.splice(idx, 1); return true; }
      return false;
    }

    healPlayer(n) {
      const p = this.player;
      if (p.dead) return;
      p.hp = Math.min(p.maxHp, p.hp + n);
    }

    knockPlayer(ang, distPx) {
      const p = this.player;
      const nx = p.x + Math.cos(ang) * distPx;
      if (this.canStand(nx, p.y, p.r)) p.x = nx;
      const ny = p.y + Math.sin(ang) * distPx;
      if (this.canStand(p.x, ny, p.r)) p.y = ny;
    }

    playerDie() {
      const p = this.player;
      if (p.dead) return;
      p.dead = true;
      p.hp = 0;
      p.respawnT = P.respawnTime;
      this.stats.deaths = (this.stats.deaths || 0) + 1;
      p.status = { slow: { amt: 0, t: 0 }, poison: { dps: 0, t: 0 }, grab: { t: 0 }, sandstorm: { t: 0 } };
      this.addFx({ kind: 'playerDeath', x: p.x, y: p.y, r: 40, life: 1.2 });
      this.burst(p.x, p.y, '#ffd0e0', 30, 120);
      this.sfx('death');
      // 掉落 50% 未锁定装备花瓣
      const droppable = p.petals.filter((it) => !it.locked);
      const n = Math.floor(droppable.length * 0.5);
      for (let i = 0; i < n; i++) {
        const it = droppable.splice(Math.floor(this.rng() * droppable.length), 1)[0];
        this.removePetal(it.uid);
        const a = this.rand(0, TAU), r = this.rand(10, 60);
        this.spawnPickup(it.id, it.rarity, p.x + Math.cos(a) * r, p.y + Math.sin(a) * r);
      }
      this.recalc();
      this.addLog(`你凋零了…… ${P.respawnTime}s 后在花之村庄复活，掉落 ${n} 片未锁定花瓣`, '#ff8a8a');
      this.ui({ type: 'death' });
    }

    respawn() {
      const p = this.player;
      const reg = D.REGION_BY_ID.village;
      p.dead = false;
      p.x = reg.spawnPoint.x + this.rand(-40, 40);
      p.y = reg.spawnPoint.y + this.rand(-30, 30);
      p.hp = Math.round(p.maxHp * P.respawnHP);
      p.invuln = P.safeRespawnInvuln;
      p.status = { slow: { amt: 0, t: 0 }, poison: { dps: 0, t: 0 }, grab: { t: 0 }, sandstorm: { t: 0 } };
      this.regionId = 'village';
      this.addFx({ kind: 'levelup', x: p.x, y: p.y, r: 30, life: 1.0 });
      this.sfx('respawn');
      this.ui({ type: 'respawn' });
    }

    /* ------------------------------ 生物 ------------------------------ */
    initCreatures() {
      for (const def of D.CREATURES) {
        if (def.nightOnly && !this.isNight()) continue;
        const n = def.spawn || 1;
        for (let i = 0; i < n; i++) {
          const waterOnly = def.id === 'frog' || def.id === 'strider';
          const pos = def.boss ? D.REGION_BY_ID[def.region].bossSpawn : this.randomSpot(def.region, 140, waterOnly);
          this.spawnCreature(def.id, pos.x, pos.y);
        }
      }
    }

    randomSpot(regionId, inset = 140, waterOnly = false) {
      const b = D.REGION_BY_ID[regionId].rect;
      for (let i = 0; i < 30; i++) {
        const x = this.rand(b.x + inset, b.x + b.w - inset);
        let y;
        if (waterOnly) y = this.rand(Math.max(b.y + inset, 3830), b.y + b.h - inset);
        else y = this.rand(b.y + inset, b.y + b.h - inset);
        if (this.canStand(x, y, 18)) return { x, y };
      }
      return { x: b.x + b.w / 2, y: waterOnly ? b.y + b.h - 200 : b.y + b.h / 2 };
    }

    spawnCreature(typeId, x, y, opts = {}) {
      const def = D.CREATURE_BY_ID[typeId];
      if (!def) return null;
      const rainbow = typeId === 'ladybug' && (opts.rainbow === true ||
        (opts.rainbow == null && this.chance(D.EVENTS.rainbow.chance)));
      const c = {
        id: this.uid++, type: typeId, def,
        x, y, home: { x, y }, r: def.r * (opts.scale || 1),
        hp: opts.hp || def.hp, maxHp: opts.hp || def.hp,
        dmg: opts.dmg || def.dmg, speed: def.speed * (opts.scale ? 1.15 : 1),
        maxRarity: def.maxRarity, behavior: def.behavior,
        state: 'idle', t: 0, t2: this.rand(0.5, 2.5), cd: this.rand(0.5, 2),
        cd2: this.rand(1.5, 4), atkCd: 0, contactCd: 0,
        wander: this.rand(0, TAU), vx: 0, vy: 0, z: 0,
        aggro: def.id === 'bee' ? 180 : def.id === 'moth' ? 150 : def.behavior === 'passive' ? 100 : 200,
        hitFlash: 0, dead: false, untargetable: false,
        awake: false, shellT: 0, chaseT: 0,
        phase: 1, phaseTriggered: {}, enraged: false,
        status: { poison: { dps: 0, t: 0 }, slow: { amt: 0, t: 0 }, tear: 0, grab: 0 },
        parts: null, segTrail: [],
        stolen: null, carried: false,
        name: opts.name || (rainbow ? D.EVENTS.rainbow.name : def.name), boss: !!def.boss,
        rainbow,
      };
      if (def.parts) {
        c.parts = Array.from({ length: def.parts }, () => ({ hp: 50, max: 50, alive: true }));
        c.segTrail = Array.from({ length: def.parts }, (_, i) => ({ x: x - i * 14, y }));
      }
      if (def.behavior === 'boss_centipede') {
        c.parts = Array.from({ length: 12 }, () => ({ hp: 1250, max: 1250, alive: true }));
        c.hp = 15000;
        c.maxHp = 15000;
        c.segTrail = Array.from({ length: 12 }, (_, i) => ({ x: x - i * 20, y }));
      }
      if (def.boss) c.untargetable = false;
      this.creatures.push(c);
      return c;
    }

    countType(typeId) {
      let n = 0;
      for (const c of this.creatures) if (!c.dead && c.type === typeId) n++;
      return n;
    }

    updateSpawns(dt) {
      const p = this.player;
      const night = this.isNight();
      for (const def of D.CREATURES) {
        if (def.nightOnly && !night) continue;
        let desired = def.spawn || 1;
        if (def.id === 'scorpion' && night) desired *= 2;
        const alive = this.countType(def.id);
        if (alive >= desired) continue;
        const reg = D.REGION_BY_ID[def.region];
        const b = reg.rect;
        const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
        if (dist(cx, cy, p.x, p.y) > 2200) continue;
        const key = def.id;
        if (this.spawnTimers[key] == null) this.spawnTimers[key] = def.respawn * 0.6;
        this.spawnTimers[key] -= dt;
        if (this.spawnTimers[key] > 0) continue;
        const waterOnly = def.id === 'frog' || def.id === 'strider';
        const pos = def.boss ? reg.bossSpawn : this.randomSpot(def.region, 140, waterOnly);
        if (dist(pos.x, pos.y, p.x, p.y) < (def.boss ? 500 : 260)) continue;
        this.spawnCreature(def.id, pos.x, pos.y);
        this.spawnTimers[key] = def.respawn * 0.6;
      }
    }

    updateCreatures(dt) {
      const p = this.player;
      for (const c of this.creatures) {
        if (c.dead) continue;
        const d = dist(c.x, c.y, p.x, p.y);
        if (d > 2000) {
          if (c.hp < c.maxHp && this.time - (c.lastCombat || 0) > 5) c.hp = Math.min(c.maxHp, c.hp + c.maxHp * 0.05 * dt);
          continue;
        }
        c.t += dt;
        c.t2 -= dt;
        c.cd -= dt;
        c.cd2 -= dt;
        c.atkCd -= dt;
        c.contactCd -= dt;
        c.hitFlash = Math.max(0, c.hitFlash - dt);
        c.shellT = Math.max(0, c.shellT - dt);
        if (c.status.tear > 0) c.status.tear -= dt;
        if (c.status.slow.t > 0) c.status.slow.t -= dt; else c.status.slow.amt = 0;
        if (c.status.grab > 0) c.status.grab -= dt;
        if (c.status.poison.t > 0) {
          c.status.poison.t -= dt;
          c.dotAcc = (c.dotAcc || 0) + c.status.poison.dps * dt;
          if (c.dotAcc >= 6) {
            const dmg = Math.floor(c.dotAcc);
            c.dotAcc = 0;
            this.damageCreature(c, dmg, { silent: true, noScale: true });
            this.addText(c.x, c.y - c.r, Math.round(dmg), 6, false, '#b6ff5e');
            if (c.dead) continue;
          }
        }
        if (c.status.grab > 0) {
          // 被禁锢：不移动
        } else {
          this.runBehavior(c, dt, d);
        }
        // 通用接触伤害
        if (!p.dead && c.def.id !== 'prisma' && c.behavior !== 'passive' && !c.untargetable) {
          if (d < c.r + p.r + 2 && c.contactCd <= 0) {
            c.contactCd = 1.2;
            this.hurtPlayer(c.dmg, c);
            if (c.def.poison) {
              p.status.poison = { dps: c.def.poison, t: 5 };
              this.addText(p.x, p.y - 34, '中毒', 6);
            }
          }
        }
        // 脱战回血
        if (this.time - (c.lastCombat || 0) > 5 && c.hp < c.maxHp && d > 300) {
          c.hp = Math.min(c.maxHp, c.hp + c.maxHp * 0.05 * dt);
        }
      }
    }

    runBehavior(c, dt, d) {
      const p = this.player;
      // 首领只在玩家进入其区域（或极近距离）时行动，避免跨区远程攻击
      if (c.def.boss) {
        const reg = this.regionAt(p.x, p.y);
        if (!(reg && reg.id === c.def.region) && d > 700) {
          if (dist(c.x, c.y, c.home.x, c.home.y) > 36) this.moveToward(c, c.home.x, c.home.y, 0.7, dt);
          return;
        }
      }
      switch (c.behavior) {
        case 'patrol': {
          if (c.state === 'chase') {
            this.moveToward(c, p.x, p.y, 1, dt);
            if (d > 320 || p.dead) { c.state = 'return'; }
          } else if (c.state === 'return') {
            this.moveToward(c, c.home.x, c.home.y, 0.8, dt);
            if (dist(c.x, c.y, c.home.x, c.home.y) < 24) c.state = 'idle';
          } else {
            if (c.t2 <= 0) { c.t2 = this.rand(1.6, 3.4); c.wander = this.rand(0, TAU); }
            const sp = c.speed * 0.35;
            this.moveCreature(c, Math.cos(c.wander) * sp * dt, Math.sin(c.wander) * sp * dt);
            if (d < c.aggro) c.state = 'chase';
          }
          break;
        }
        case 'chaser': {
          if (c.state !== 'return' && (d < c.aggro || c.state === 'chase')) {
            c.state = 'chase';
            c.chaseT += dt;
            this.moveToward(c, p.x, p.y, 1, dt);
            if (c.def.id === 'bee' && c.chaseT > 5) { c.state = 'return'; c.chaseT = 0; }
          } else if (c.state === 'return') {
            this.moveToward(c, c.home.x, c.home.y, 0.9, dt);
            if (dist(c.x, c.y, c.home.x, c.home.y) < 22) { c.state = 'idle'; c.chaseT = 0; }
          } else {
            if (c.t2 <= 0) { c.t2 = this.rand(2, 4); c.wander = this.rand(0, TAU); }
            const sp = c.speed * 0.25;
            this.moveCreature(c, Math.cos(c.wander) * sp * dt, Math.sin(c.wander) * sp * dt);
          }
          break;
        }
        case 'flee': {
          if (d < 170) {
            const a = Math.atan2(c.y - p.y, c.x - p.x);
            const hop = c.def.id === 'hopper' && c.cd <= 0;
            if (hop) { c.cd = 0.8; c.burst = 1; }
            const sp = c.speed * (hop ? 1.7 : 1.05);
            this.moveCreature(c, Math.cos(a) * sp * dt, Math.sin(a) * sp * dt);
            c.z = Math.max(0, Math.sin(this.time * 12) * (hop ? 10 : 3));
          } else {
            if (c.t2 <= 0) { c.t2 = this.rand(1.5, 3); c.wander = this.rand(0, TAU); }
            const sp = c.speed * 0.25;
            this.moveCreature(c, Math.cos(c.wander) * sp * dt, Math.sin(c.wander) * sp * dt);
          }
          break;
        }
        case 'passive': {
          if (d < 150) {
            const a = Math.atan2(c.y - p.y, c.x - p.x);
            this.moveCreature(c, Math.cos(a) * c.speed * 1.2 * dt, Math.sin(a) * c.speed * 1.2 * dt);
            c.z = 12 + Math.sin(this.time * 8) * 4;
          } else {
            if (c.t2 <= 0) { c.t2 = this.rand(2, 4); c.wander = this.rand(0, TAU); }
            const sp = c.speed * 0.3;
            this.moveCreature(c, Math.cos(c.wander) * sp * dt, Math.sin(c.wander) * sp * dt);
            c.z = 10 + Math.sin(this.time * 5 + c.id) * 8;
          }
          break;
        }
        case 'burrow': {
          if (c.state === 'idle') {
            if (c.t2 <= 0 && d < 420) { c.state = 'dig'; c.t2 = 2; c.untargetable = true; this.addFx({ kind: 'ring', x: c.x, y: c.y, r: 20, life: 0.5, color: '#7a5f46' }); }
            else if (c.t2 <= 0) c.t2 = 1;
          } else if (c.state === 'dig') {
            this.moveToward(c, p.x, p.y, 1.4, dt);
            if (c.t2 <= 0) {
              c.state = 'idle'; c.t2 = this.rand(2.5, 4); c.untargetable = false;
              c.x = p.x + this.rand(-10, 10); c.y = p.y + this.rand(-10, 10);
              this.shockwave(c.x, c.y, 55, c.dmg, 60, '#c9a06a');
            }
          }
          break;
        }
        case 'boss_queen': {
          const enraged = c.hp < c.maxHp * 0.3;
          if (!c.enraged && enraged) {
            c.enraged = true;
            this.addLog('巨型蜂后进入狂暴：弹幕 5 发，召唤间隔 6s', '#ffcf5c');
            this.shake = 8;
          }
          const anchor = d > 260 ? { x: p.x, y: p.y } : c.home;
          if (dist(c.x, c.y, anchor.x, anchor.y) > 120) this.moveToward(c, anchor.x, anchor.y, enraged ? 1.4 : 1, dt);
          c.z = 12 + Math.sin(c.t * 3) * 6;
          if (c.cd <= 0) {
            c.cd = enraged ? 6 : 10;
            const adds = this.creatures.filter((x) => x.type === 'ant' && !x.dead && x.summoned).length;
            if (adds < 12) {
              for (let i = 0; i < 4; i++) {
                const a = (i / 4) * TAU;
                const add = this.spawnCreature('ant', c.x + Math.cos(a) * 50, c.y + Math.sin(a) * 50);
                if (add) add.summoned = true;
              }
            }
            this.addFx({ kind: 'ring', x: c.x, y: c.y, r: 60, life: 0.5, color: '#ffd75e' });
          }
          if (c.cd2 <= 0) {
            c.cd2 = enraged ? 2.2 : 3.2;
            const n = enraged ? 5 : 3;
            const base = Math.atan2(p.y - c.y, p.x - c.x);
            for (let i = 0; i < n; i++) {
              const a = base + (i - (n - 1) / 2) * 0.22;
              this.shootEnemy(c.x, c.y, a, 260, 15, { kind: 'sting', color: '#ffd75e' });
            }
            this.sfx('shoot');
          }
          break;
        }
        case 'charge': {
          if (c.state === 'idle') {
            if (d < 380 && c.cd <= 0) { c.state = 'wind'; c.t2 = 0.6; c.dashAngle = Math.atan2(p.y - c.y, p.x - c.x); this.addFx({ kind: 'line', x: c.x, y: c.y, ang: c.dashAngle, r: 240, life: 0.6, color: '#ff9a6a' }); }
            else this.moveToward(c, p.x, p.y, 0.5, dt);
          } else if (c.state === 'wind') {
            if (c.t2 <= 0) { c.state = 'dash'; c.t2 = 0.55; }
          } else if (c.state === 'dash') {
            this.moveCreature(c, Math.cos(c.dashAngle) * c.speed * 4 * dt, Math.sin(c.dashAngle) * c.speed * 4 * dt);
            if (c.t2 <= 0) { c.state = 'rest'; c.t2 = 1.2; c.cd = 2.5; }
          } else {
            if (c.t2 <= 0) c.state = 'idle';
          }
          break;
        }
        case 'weave': {
          if (c.state === 'dash') {
            this.moveCreature(c, Math.cos(c.dashAngle) * c.speed * 3 * dt, Math.sin(c.dashAngle) * c.speed * 3 * dt);
            if (c.t2 <= 0) { c.state = 'orbit'; c.cd = 2.2; }
          } else {
            const rad = 160;
            const ang = Math.atan2(c.y - p.y, c.x - p.x) + 0.9 * dt;
            const tx = p.x + Math.cos(ang) * rad;
            const ty = p.y + Math.sin(ang) * rad;
            this.moveToward(c, tx, ty, 1.2, dt);
            if (c.cd <= 0) { c.state = 'dash'; c.t2 = 0.35; c.dashAngle = Math.atan2(p.y - c.y, p.x - c.x); }
          }
          break;
        }
        case 'web': {
          if (d > 240) this.moveToward(c, p.x, p.y, 1, dt);
          else if (d < 150) {
            const a = Math.atan2(c.y - p.y, c.x - p.x);
            this.moveCreature(c, Math.cos(a) * c.speed * dt, Math.sin(a) * c.speed * dt);
          }
          if (c.cd <= 0 && d < 380) {
            c.cd = 2.6;
            const a = Math.atan2(p.y - c.y, p.x - c.x);
            this.shootEnemy(c.x, c.y, a, 300, 0, { kind: 'web', color: '#d8d8e6', slow: 0.4, slowDur: 2 });
          }
          break;
        }
        case 'segment': {
          this.moveToward(c, p.x, p.y, 0.7, dt);
          this.updateTrail(c, 15);
          break;
        }
        case 'ranged': {
          if (d > 420) this.moveToward(c, p.x, p.y, 1, dt);
          else if (d < 220) {
            const a = Math.atan2(c.y - p.y, c.x - p.x);
            this.moveCreature(c, Math.cos(a) * c.speed * dt, Math.sin(a) * c.speed * dt);
          }
          if (c.cd <= 0 && d < 520) {
            c.cd = 2.6;
            this.addHazard({
              kind: 'spore', x: p.x, y: p.y, r: 60, delay: 1.5, dmg: c.dmg,
              color: '#b9e08a', source: c,
            });
          }
          break;
        }
        case 'boss_centipede': {
          if (c.t2 <= 0) {
            c.t2 = 5;
            c.mode = c.mode === 'charge' ? 'circle' : 'charge';
            if (c.mode === 'charge') {
              c.dashAngle = Math.atan2(p.y - c.y, p.x - c.x);
              this.addFx({ kind: 'line', x: c.x, y: c.y, ang: c.dashAngle, r: 380, life: 0.5, color: '#ffb28a' });
            }
          }
          if (c.mode === 'charge') {
            this.moveCreature(c, Math.cos(c.dashAngle) * c.speed * 3.2 * dt, Math.sin(c.dashAngle) * c.speed * 3.2 * dt);
          } else {
            const ang = Math.atan2(c.y - p.y, c.x - p.x) + 1.2 * dt;
            this.moveToward(c, p.x + Math.cos(ang) * 220, p.y + Math.sin(ang) * 220, 1.8, dt);
          }
          this.updateTrail(c, 20);
          for (const frac of [0.75, 0.5, 0.25]) {
            if (c.hp < c.maxHp * frac && !c.phaseTriggered[frac]) {
              c.phaseTriggered[frac] = true;
              this.addLog('千足之王碎裂出小蜈蚣！', '#ffbe82');
              for (let i = 0; i < 3; i++) {
                const add = this.spawnCreature('centipede', c.x + this.rand(-60, 60), c.y + this.rand(-60, 60), { hp: 50, dmg: 15, scale: 0.55, name: '小蜈蚣' });
                if (add) add.parts = null;
              }
            }
          }
          break;
        }
        case 'jump': {
          if (c.state === 'jump') {
            const prog = 1 - Math.max(0, c.t2) / 0.7;
            c.z = Math.sin(Math.min(1, prog) * Math.PI) * 46;
            this.moveCreature(c, Math.cos(c.jumpAngle) * c.speed * 3 * dt, Math.sin(c.jumpAngle) * c.speed * 3 * dt);
            if (c.t2 <= 0) {
              c.state = 'idle'; c.z = 0;
              this.shockwave(c.x, c.y, 60, c.dmg, 90, '#9fe8c0');
              c.cd = 1.5;
            }
          } else if (c.cd <= 0 && d < 360) {
            c.state = 'jump'; c.t2 = 0.7; c.jumpAngle = Math.atan2(p.y - c.y, p.x - c.x);
            this.addFx({ kind: 'line', x: c.x, y: c.y, ang: c.jumpAngle, r: 220, life: 0.5, color: '#9fe8c0' });
          } else {
            this.moveToward(c, p.x, p.y, 0.6, dt);
          }
          break;
        }
        case 'water': {
          if (c.state === 'dash') {
            this.moveCreature(c, Math.cos(c.dashAngle) * c.speed * 3 * dt, Math.sin(c.dashAngle) * c.speed * 3 * dt);
            if (c.t2 <= 0) { c.state = 'orbit'; c.cd = 2; }
          } else {
            const ang = Math.atan2(c.y - p.y, c.x - p.x) + 1.6 * dt;
            this.moveToward(c, p.x + Math.cos(ang) * 130, p.y + Math.sin(ang) * 130, 1.4, dt);
            if (c.cd <= 0) { c.state = 'dash'; c.t2 = 0.3; c.dashAngle = Math.atan2(p.y - c.y, p.x - c.x); }
          }
          break;
        }
        case 'leech': {
          if (c.attached) {
            c.x = p.x + Math.cos(c.t * 2) * 12;
            c.y = p.y + Math.sin(c.t * 2) * 12;
            p.hp -= 10 * dt;
            p.lastCombat = this.time;
            if (p.hp <= 0) { this.playerDie(); return; }
            if (c.t2 <= 0) { c.attached = false; c.cd = 3; }
          } else {
            this.moveToward(c, p.x, p.y, 1.1, dt);
            if (d < c.r + p.r + 4 && c.cd <= 0) {
              c.attached = true; c.t2 = 4;
              this.addText(p.x, p.y - 34, '水蛭吸附', 5);
            }
          }
          break;
        }
        case 'sweep': {
          if (c.state === 'wind') {
            if (c.t2 <= 0) {
              const a = Math.atan2(p.y - c.y, p.x - c.x);
              if (d < 95 && angDiff(a, c.sweepAngle) < 55 * DEG) this.hurtPlayer(c.dmg, c);
              this.addFx({ kind: 'slash', x: c.x, y: c.y, ang: c.sweepAngle, r: 90, life: 0.3, color: '#9ee6c2' });
              c.state = 'rest'; c.t2 = 1.2;
            }
          } else if (c.state === 'rest') {
            if (c.t2 <= 0) c.state = 'idle';
          } else {
            this.moveToward(c, p.x, p.y, 1, dt);
            if (d < 110 && c.cd <= 0) {
              c.state = 'wind'; c.t2 = 0.9; c.sweepAngle = Math.atan2(p.y - c.y, p.x - c.x); c.cd = 2.4;
              this.addFx({ kind: 'slash', x: c.x, y: c.y, ang: c.sweepAngle, r: 95, life: 0.9, color: '#9ee6c2' });
            }
          }
          break;
        }
        case 'boss_frog': {
          if (c.state === 'stun') {
            if (c.t2 <= 0) { c.state = 'idle'; c.jumps = 0; }
          } else if (c.state === 'jump') {
            const prog = 1 - Math.max(0, c.t2) / 0.8;
            c.z = Math.sin(Math.min(1, prog) * Math.PI) * 80;
            this.moveCreature(c, Math.cos(c.jumpAngle) * c.speed * 2.5 * dt, Math.sin(c.jumpAngle) * c.speed * 2.5 * dt);
            if (c.t2 <= 0) {
              c.z = 0;
              this.shockwave(c.x, c.y, 120, c.dmg, 140, '#7fe0d6');
              c.jumps = (c.jumps || 0) + 1;
              if (c.jumps >= 3) { c.state = 'stun'; c.t2 = 2; this.addLog('深潭巨蛙力竭，出现输出窗口！', '#9fe8ff'); }
              else { c.state = 'idle'; c.cd = 0.4; }
            }
          } else if (c.cd <= 0) {
            c.state = 'jump'; c.t2 = 0.8; c.jumpAngle = Math.atan2(p.y - c.y, p.x - c.x);
            this.addFx({ kind: 'line', x: c.x, y: c.y, ang: c.jumpAngle, r: 200, life: 0.7, color: '#7fe0d6' });
          }
          break;
        }
        case 'roll': {
          this.moveToward(c, p.x, p.y, 1.6, dt);
          c.rollAngle = (c.rollAngle || 0) + dt * 8;
          break;
        }
        case 'vshot': {
          if (d > 260) this.moveToward(c, p.x, p.y, 1, dt);
          else if (d < 180) {
            const a = Math.atan2(c.y - p.y, c.x - p.x);
            this.moveCreature(c, Math.cos(a) * c.speed * dt, Math.sin(a) * c.speed * dt);
          }
          if (c.cd <= 0 && d < 480) {
            c.cd = 3;
            const base = Math.atan2(p.y - c.y, p.x - c.x);
            for (let i = -1; i <= 1; i++) {
              this.shootEnemy(c.x, c.y, base + i * 0.2, 300, 20, { kind: 'poison', color: '#8fff9e', slow: 0.25, dot: 6 });
            }
            this.sfx('shoot');
          }
          break;
        }
        case 'steal': {
          if (c.carried) {
            this.moveToward(c, c.home.x, c.home.y, 1.4, dt);
            c.z = 40;
            if (dist(c.x, c.y, c.home.x, c.home.y) < 30) {
              if (c.stolen) this.spawnPickup(c.stolen.id, c.stolen.rarity, c.home.x, c.home.y);
              c.carried = false; c.stolen = null; c.z = 0; c.state = 'idle';
            }
          } else if (c.state === 'dive') {
            this.moveCreature(c, Math.cos(c.dashAngle) * c.speed * 3.2 * dt, Math.sin(c.dashAngle) * c.speed * 3.2 * dt);
            if (d < c.r + p.r + 6) {
              const stolen = this.stealPetal();
              if (stolen) {
                c.stolen = stolen;
                c.carried = true;
                this.addText(p.x, p.y - 40, `被叼走 ${D.PETAL_BY_ID[stolen.id].name}`, 4);
                this.addLog(`秃鹫叼走了 ${D.RARITIES[stolen.rarity].name}·${D.PETAL_BY_ID[stolen.id].name}！击杀它可夺回`, '#ff9a9a');
              }
              c.state = 'idle'; c.cd = 4;
            }
            if (c.t2 <= 0) { c.state = 'idle'; c.cd = 4; }
          } else {
            const ang = Math.atan2(c.y - p.y, c.x - p.x) + 0.5 * dt;
            this.moveToward(c, p.x + Math.cos(ang) * 200, p.y + Math.sin(ang) * 200, 1, dt);
            if (c.cd <= 0 && d < 350) {
              c.state = 'dive'; c.t2 = 0.8; c.dashAngle = Math.atan2(p.y - c.y, p.x - c.x);
              this.addFx({ kind: 'line', x: c.x, y: c.y, ang: c.dashAngle, r: 320, life: 0.8, color: '#e1d3bb' });
            }
          }
          break;
        }
        case 'trap': {
          if (c.cd <= 0 && d < 420) {
            c.cd = 5;
            this.addHazard({ kind: 'sandpit', x: p.x, y: p.y, r: 70, delay: 0.55, life: 3, tick: 0.5, dmg: 8, slow: 0.4, color: '#d9b06a' });
          }
          break;
        }
        case 'turret': {
          c.beamAngle = (c.beamAngle == null ? Math.atan2(p.y - c.y, p.x - c.x) - 1.2 : c.beamAngle) + dt * 1.1;
          const a = Math.atan2(p.y - c.y, p.x - c.x);
          if (d < 150 && angDiff(a, c.beamAngle) < 0.5 && c.atkCd <= 0) {
            c.atkCd = 1.2;
            this.hurtPlayer(c.dmg, c);
          }
          break;
        }
        case 'guard': {
          if (c.state === 'dash') {
            this.moveCreature(c, Math.cos(c.dashAngle) * c.speed * 3.4 * dt, Math.sin(c.dashAngle) * c.speed * 3.4 * dt);
            if (c.t2 <= 0) { c.state = 'idle'; c.cd = 3; }
          } else {
            this.moveToward(c, p.x, p.y, 1, dt);
            if (c.cd <= 0 && d < 420) {
              c.state = 'dash'; c.t2 = 0.45; c.dashAngle = Math.atan2(p.y - c.y, p.x - c.x); c.cd = 4;
              this.addFx({ kind: 'line', x: c.x, y: c.y, ang: c.dashAngle, r: 300, life: 0.5, color: '#c7b3ff' });
            }
            if (c.cd2 <= 0 && d < 600) {
              c.cd2 = 6;
              for (let i = 0; i < 3; i++) {
                const a = Math.atan2(p.y - c.y, p.x - c.x) + (i - 1) * 0.4;
                this.shootEnemy(c.x, c.y, a, 240, 25, { kind: 'sword', color: '#c7b3ff', homing: true });
              }
            }
          }
          break;
        }
        case 'swallow': {
          if (c.state === 'wind') {
            if (c.t2 <= 0) {
              const a = Math.atan2(p.y - c.y, p.x - c.x);
              if (d < 110 && angDiff(a, c.biteAngle) < 50 * DEG) {
                p.status.grab = { t: 3 };
                this.addText(p.x, p.y - 36, '被吞入！', 5);
                this.addLog('被食人花吞入，3s 内无法移动', '#ff9a9a');
              }
              c.state = 'idle'; c.cd = 5;
            }
          } else if (c.cd <= 0 && d < 120) {
            c.state = 'wind'; c.t2 = 0.8; c.biteAngle = Math.atan2(p.y - c.y, p.x - c.x);
            this.addFx({ kind: 'line', x: c.x, y: c.y, ang: c.biteAngle, r: 110, life: 0.8, color: '#ff7a8a' });
          } else if (c.state === 'idle' && p.status.grab.t > 0) {
            p.hp -= 20 * dt;
            p.lastCombat = this.time;
            if (p.hp <= 0) this.playerDie();
          }
          break;
        }
        case 'boss_worm': {
          if (c.state === 'dive') {
            c.untargetable = true;
            this.moveToward(c, p.x, p.y, 2, dt);
            c.z = 0;
            if (c.t2 <= 0) {
              c.untargetable = false;
              c.x = p.x; c.y = p.y;
              this.shockwave(c.x, c.y, 90, 80, 120, '#e6c68f');
              c.state = 'surface'; c.t2 = 6;
            }
          } else if (c.state === 'surface') {
            this.moveToward(c, p.x, p.y, 1, dt);
            if (c.t2 <= 0) {
              c.state = 'dive'; c.t2 = 3;
              this.addLog('沙虫王潜入沙下……', '#e6c68f');
              this.addFx({ kind: 'ring', x: c.x, y: c.y, r: 60, life: 0.6, color: '#e6c68f' });
            }
          } else {
            c.state = 'surface'; c.t2 = 6;
          }
          if (c.cd <= 0) {
            c.cd = 30;
            p.status.sandstorm = { t: 10 };
            this.addLog('沙虫王扬起沙暴：全场减速 20%，持续 10s', '#e6c68f');
            this.ui({ type: 'sandstorm' });
            this.addFx({ kind: 'sandstorm', x: p.x, y: p.y, r: 260, life: 10 });
          }
          break;
        }
        case 'boss_world': {
          const ratio = c.hp / c.maxHp;
          if (ratio <= 0.6 && c.phase === 1) {
            c.phase = 2;
            this.addLog('世界之花 · 第二阶段：花妖守卫苏醒', '#ffb7f0');
            this.shake = 10;
            for (let i = 0; i < 4; i++) {
              const a = (i / 4) * TAU;
              this.spawnCreature('guard', c.x + Math.cos(a) * 120, c.y + Math.sin(a) * 120);
            }
          }
          if (ratio <= 0.2 && c.phase === 2) {
            c.phase = 3;
            this.addLog('世界之花 · 最终阶段：花芯暴露，受到伤害 ×2！', '#ffffff');
            this.shake = 14;
          }
          if (c.phase === 1) {
            if (c.cd <= 0) {
              c.cd = 1.8;
              for (let i = 0; i < 3; i++) {
                this.addHazard({
                  kind: 'rain', x: p.x + this.rand(-120, 120), y: p.y + this.rand(-120, 120),
                  r: 42, delay: 1.1, dmg: c.dmg, color: '#ffb7f0', source: c,
                });
              }
            }
          } else if (c.phase === 3) {
            if (c.cd2 <= 0) {
              c.cd2 = 0.5;
              if (d < 170) this.hurtPlayer(30, c);
            }
          }
          break;
        }
        default:
          break;
      }
    }

    updateTrail(c, spacing) {
      if (!c.segTrail || !c.segTrail.length) return;
      c.segTrail[0].x = c.x;
      c.segTrail[0].y = c.y;
      for (let i = 1; i < c.segTrail.length; i++) {
        const prev = c.segTrail[i - 1], cur = c.segTrail[i];
        const a = Math.atan2(cur.y - prev.y, cur.x - prev.x);
        const dd = Math.hypot(cur.x - prev.x, cur.y - prev.y);
        if (dd > spacing) {
          cur.x = prev.x + Math.cos(a) * spacing;
          cur.y = prev.y + Math.sin(a) * spacing;
        }
      }
    }

    moveToward(c, tx, ty, mult, dt) {
      const a = Math.atan2(ty - c.y, tx - c.x);
      const sp = c.speed * mult * (1 - (c.status.slow.amt || 0));
      this.moveCreature(c, Math.cos(a) * sp * dt, Math.sin(a) * sp * dt);
    }

    moveCreature(c, dx, dy) {
      const b = D.REGION_BY_ID[c.def.region].rect;
      c.x = clamp(c.x + dx, b.x + c.r * 0.6, b.x + b.w - c.r * 0.6);
      c.y = clamp(c.y + dy, b.y + c.r * 0.6, b.y + b.h - c.r * 0.6);
    }

    stealPetal() {
      const p = this.player;
      const list = p.petals.filter((it) => !it.locked);
      if (!list.length) return null;
      const it = this.pick(list);
      this.removePetal(it.uid);
      this.recalc();
      return it;
    }

    /* ------------------------------ 敌方攻击 ------------------------------ */
    shootEnemy(x, y, ang, speed, dmg, opts = {}) {
      this.projectiles.push({
        id: this.uid++, friendly: false, kind: opts.kind || 'bolt',
        x, y, vx: Math.cos(ang) * speed, vy: Math.sin(ang) * speed,
        r: opts.r || 6, dmg, life: opts.life || 3, t: 0, angle: ang,
        color: opts.color || '#ff8a8a', slow: opts.slow || 0, slowDur: opts.slowDur || 2,
        dot: opts.dot || 0, homing: !!opts.homing,
        hits: new Set(),
      });
    }

    addHazard(h) {
      this.hazards.push({ id: this.uid++, t: 0, life: 0, tick: 0, tickT: 0, initialDelay: h.delay || 0, ...h });
    }

    shockwave(x, y, radius, dmg, knockback, color) {
      this.addFx({ kind: 'ring', x, y, r: radius, life: 0.45, color });
      this.addFx({ kind: 'ring', x, y, r: radius * 0.5, life: 0.35, color });
      const p = this.player;
      const d = dist(x, y, p.x, p.y);
      if (d < radius + p.r) {
        this.hurtPlayer(dmg, null);
        const a = Math.atan2(p.y - y, p.x - x);
        this.knockPlayer(a, knockback || 80);
      }
      this.shake = Math.max(this.shake, 4);
      this.sfx('boom');
    }

    /* ------------------------------ 弹道 ------------------------------ */
    updateProjectiles(dt) {
      const p = this.player;
      for (const pr of this.projectiles) {
        if (pr.dead) continue;
        pr.t += dt;
        pr.life -= dt;

        if (pr.friendly) {
          if (pr.mode === 'boom') {
            if (pr.t > (pr.outTime || 0.6) && pr.leg === 0) {
              pr.leg = 1;
              pr.hits.clear();
            }
            if (pr.leg === 1) {
              const a = Math.atan2(p.y - pr.y, p.x - pr.x);
              pr.vx = Math.cos(a) * 520;
              pr.vy = Math.sin(a) * 520;
              if (dist(pr.x, pr.y, p.x, p.y) < 26) { pr.dead = true; continue; }
            }
          }
          if (pr.mode === 'homing') {
            let target = this.creatures.find((c) => c.id === pr.targetId && this.canHit(c));
            if (!target) {
              let bd = 1e9;
              for (const c of this.creatures) {
                if (!this.canHit(c)) continue;
                const d2 = dist2(pr.x, pr.y, c.x, c.y);
                if (d2 < bd) { bd = d2; target = c; }
              }
              if (target) pr.targetId = target.id;
            }
            if (target) {
              const a = Math.atan2(target.y - pr.y, target.x - pr.x);
              pr.vx = lerp(pr.vx, Math.cos(a) * 420, 0.12);
              pr.vy = lerp(pr.vy, Math.sin(a) * 420, 0.12);
            }
          }
          if (pr.mode === 'spore') {
            const dx = pr.targetX - pr.x, dy = pr.targetY - pr.y;
            const dd = Math.hypot(dx, dy);
            if (dd > 8) { pr.vx = dx / dd * 330; pr.vy = dy / dd * 330; }
            else { pr.vx = 0; pr.vy = 0; }
            pr.x += pr.vx * dt;
            pr.y += pr.vy * dt;
            pr.fuse -= dt;
            pr.angle = Math.atan2(dy, dx);
            if (pr.fuse <= 0) {
              this.addHazard({
                kind: 'spore', x: pr.targetX, y: pr.targetY, r: 60, delay: 0.15,
                dmg: pr.dmg, color: '#b9e08a', friendly: true, rarity: pr.rarity, petalId: pr.petalId,
              });
              pr.dead = true;
            }
            continue;
          }
          pr.x += pr.vx * dt;
          pr.y += pr.vy * dt;
          pr.angle = Math.atan2(pr.vy, pr.vx);

          if (pr.mode !== 'spore') {
            for (const c of this.creatures) {
              if (!this.canHit(c)) continue;
              if (dist(pr.x, pr.y, c.x, c.y) > c.r + pr.r) continue;
              const key = pr.mode === 'boom' ? `${c.id}:${pr.leg}` : String(c.id);
              if (pr.hits.has(key)) continue;
              pr.hits.add(key);
              this.playerHitCreature(c, pr.dmg, { rarity: pr.rarity, id: pr.petalId }, {});
              const def = D.PETAL_BY_ID[pr.petalId];
              if (def) this.applyStatus(c, def, petalStats(def, pr.rarity));
              this.burst(pr.x, pr.y, pr.color, 5, 60);
              if (!pr.pierce && pr.mode !== 'boom') { pr.dead = true; break; }
            }
            if (pr.mode === 'boulder' && pr.dead) {
              this.addFx({ kind: 'ring', x: pr.x, y: pr.y, r: 18, life: 0.3, color: pr.color });
            }
          }
          if (pr.life <= 0) pr.dead = true;
        } else {
          // 敌方弹道
          if (pr.homing) {
            const a = Math.atan2(p.y - pr.y, p.x - pr.x);
            const sp = Math.hypot(pr.vx, pr.vy) || 240;
            pr.vx = lerp(pr.vx, Math.cos(a) * sp, 0.06);
            pr.vy = lerp(pr.vy, Math.sin(a) * sp, 0.06);
          }
          pr.x += pr.vx * dt;
          pr.y += pr.vy * dt;
          pr.angle = Math.atan2(pr.vy, pr.vx);
          if (!p.dead && dist(pr.x, pr.y, p.x, p.y) < p.r + pr.r) {
            if (pr.slow) p.status.slow = { amt: pr.slow, t: pr.slowDur || 2 };
            if (pr.dot) p.status.poison = { dps: pr.dot, t: 4 };
            this.hurtPlayer(pr.dmg, null);
            this.burst(pr.x, pr.y, pr.color, 6, 50);
            pr.dead = true;
            continue;
          }
          if (pr.life <= 0) pr.dead = true;
        }
      }
      this.projectiles = this.projectiles.filter((pr) => !pr.dead);
    }

    /* ------------------------------ 危险区域 ------------------------------ */
    updateHazards(dt) {
      const p = this.player;
      for (const h of this.hazards) {
        h.t += dt;
        if (h.delay > 0) {
          h.delay -= dt;
          if (h.delay <= 0) {
            if (h.kind === 'spore' || h.kind === 'rain' || h.kind === 'sandpit') {
              this.addFx({ kind: 'ring', x: h.x, y: h.y, r: h.r, life: 0.4, color: h.color || '#ffb7f0' });
              if (h.kind !== 'sandpit') {
                if (h.friendly) {
                  for (const c of this.creatures) {
                    if (!this.canHit(c)) continue;
                    if (dist(h.x, h.y, c.x, c.y) > h.r + c.r) continue;
                    this.playerHitCreature(c, h.dmg, { rarity: h.rarity || 0, id: h.petalId || 'p09' }, {});
                  }
                } else if (dist(h.x, h.y, p.x, p.y) < h.r + p.r) {
                  this.hurtPlayer(h.dmg, h.source || null);
                }
              }
              this.shake = Math.max(this.shake, 3);
            }
          }
        }
        if (h.delay <= 0 && h.life > 0) {
          h.life -= dt;
          if (h.kind === 'sandpit') {
            if (dist(h.x, h.y, p.x, p.y) < h.r) {
              p.status.slow = { amt: h.slow, t: 0.4 };
              h.tickT -= dt;
              if (h.tickT <= 0) { h.tickT = h.tick || 0.5; this.hurtPlayer(h.dmg, h.source || null, { dot: true }); }
            }
          }
        }
      }
      this.hazards = this.hazards.filter((h) => !(h.delay <= 0 && h.life <= 0 && h.kind !== 'sandpit') && h.t < 30);
      this.hazards = this.hazards.filter((h) => h.kind !== 'sandpit' || h.life > 0);
    }

    /* ------------------------------ 拾取物 ------------------------------ */
    updatePickups(dt) {
      for (const pk of this.pickups) {
        if (pk.taken) continue;
        pk.t += dt;
        if (pk.protect > 0) pk.protect -= dt;
        pk.x += pk.vx * dt;
        pk.y += pk.vy * dt;
        pk.vx *= Math.max(0, 1 - 4 * dt);
        pk.vy *= Math.max(0, 1 - 4 * dt);
        if (!this.canStand(pk.x, pk.y, 10)) {
          const reg = this.regionAt(pk.x, pk.y);
          if (reg) {
            const b = reg.rect;
            pk.x = clamp(pk.x, b.x + 10, b.x + b.w - 10);
            pk.y = clamp(pk.y, b.y + 10, b.y + b.h - 10);
          }
        }
      }
      this.pickups = this.pickups.filter((pk) => !pk.taken && pk.t < 120);
    }

    /* ------------------------------ 特效 ------------------------------ */
    updateFx(dt) {
      for (const f of this.fx) f.t += dt;
      this.fx = this.fx.filter((f) => f.t < f.life);
      for (const f of this.particles) {
        f.t += dt;
        f.x += f.vx * dt;
        f.y += f.vy * dt;
        f.vx *= 0.94;
        f.vy *= 0.94;
      }
      this.particles = this.particles.filter((f) => f.t < f.life);
      for (const tx of this.texts) {
        tx.t += dt;
        tx.y -= 26 * dt;
      }
      this.texts = this.texts.filter((tx) => tx.t < tx.life);
    }

    /* ------------------------------ 存档 ------------------------------ */
    serialize() {
      const p = this.player;
      const pack = (it) => ({ id: it.id, rarity: it.rarity, locked: it.locked, dur: it.dur });
      return {
        v: 2,
        level: p.level, exp: p.exp, hp: p.hp, kills: p.kills,
        petals: p.petals.map(pack), bag: p.bag.map(pack),
        materials: { ...p.materials },
        stats: JSON.parse(JSON.stringify(this.stats || this.freshStats())),
        nextStormAt: this.eventState.nextStormAt,
        nextMigrationAt: this.eventState.nextMigrationAt,
        timedLuck: { ...p.timedLuck },
        worldFirstKill: this.worldFirstKill,
        pos: { x: p.x, y: p.y },
        seed: this.seed,
      };
    }

    loadState(s) {
      if (!s || (s.v !== 1 && s.v !== 2)) return false;
      const p = this.player;
      p.level = clamp(s.level || 1, 1, P.maxLevel);
      p.exp = s.exp || 0;
      p.slots = Math.min(P.slotMax, P.slotStart + Math.floor(p.level / 5));
      p.petals = [];
      p.bag = [];
      const mk = (d) => {
        const it = this.makePetal(d.id, d.rarity, { locked: !!d.locked });
        if (!it) return null;
        if (d.dur != null && it.maxDur > 0) it.dur = clamp(d.dur, 0.01, it.maxDur);
        return it;
      };
      for (const d of s.petals || []) { const it = mk(d); if (it && p.petals.length < p.slots) p.petals.push(it); }
      for (const d of s.bag || []) { const it = mk(d); if (it) { it.locked = false; p.bag.push(it); } }
      p.materials = { ...(s.materials || {}) };
      p.kills = s.kills || 0;
      const defaults = this.freshStats();
      this.stats = {
        ...defaults, ...(s.stats || {}),
        bossKills: { ...(s.stats && s.stats.bossKills || {}) },
        visited: { ...defaults.visited, ...(s.stats && s.stats.visited || {}) },
        kills: (s.stats && s.stats.kills != null) ? s.stats.kills : (s.kills || 0),
      };
      p.timedLuck = s.timedLuck && s.timedLuck.t > 0
        ? { amt: Number(s.timedLuck.amt) || 0, t: Number(s.timedLuck.t) || 0 }
        : { amt: 0, t: 0 };
      if (s.v === 2) {
        if (Number.isFinite(s.nextStormAt)) this.eventState.nextStormAt = Math.max(D.EVENTS.storm.firstAt, s.nextStormAt);
        if (Number.isFinite(s.nextMigrationAt)) this.eventState.nextMigrationAt = Math.max(D.EVENTS.migration.firstAt, s.nextMigrationAt);
      }
      this.worldFirstKill = !!s.worldFirstKill;
      this.recalc();
      p.hp = clamp(s.hp || p.maxHp, 1, p.maxHp);
      if (s.pos && this.canStand(s.pos.x, s.pos.y, p.r)) { p.x = s.pos.x; p.y = s.pos.y; }
      p.expNeed = D.expToNext(p.level);
      this.regionId = this.regionAt(p.x, p.y)?.id || 'village';
      this.stats.visited[this.regionId] = true;
      for (const it of [...p.petals, ...p.bag]) this.noteRarity(it.rarity);
      return true;
    }
  }

  global.Flora = { Game, petalStats, rarityOf, fmt, dist, clamp, TAU, DEG };
})(typeof window !== 'undefined' ? window : globalThis);
