/* =========================================================
   花游 · Flora.io  —  数据层
   规格书 v3.0 直接转写，数值不做改动
   ========================================================= */
window.F = window.F || {};

/* ---------- 2. 全局常量 ---------- */
F.C = {
  PLAYER: {
    baseHP: 100, hpPerLevel: 10, baseSpeed: 80, bodyRadius: 12, petalRadius: 6,
    petalRotSpeed: 180, slotStart: 4, slotPer5Level: 1, slotMax: 12,
    maxLevel: 60, respawnTime: 3, respawnHP: 0.5, regenDelay: 5, regenRate: 10,
    orbitRadius: 24
  },
  EXP_BASE: 100,
  EXP_POW: 1.35,
  AGGRO: { passive: 100, active: 200 },
  LEASH: 300, REGION_LEASH: 100,
  DROP_COUNT: [1, 3],
  PICKUP_PROTECT: 5,
  CRIT_PER_LUCK: 0.05,
  CRIT_MULT: 1.5
};

F.expFor = n => Math.floor(F.C.EXP_BASE * Math.pow(n, F.C.EXP_POW));

/* ---------- 稀有度 11 档 ---------- */
/* 天赋（参考 florr.io 的 talent：每次升级得 1 点，按 T 打开分配） */
F.TALENTS = [
  { id: 'pow',   n: '锋锐', d: '所有伤害 +6% / 级', max: 10 },
  { id: 'vig',   n: '生机', d: '最大生命 +8% / 级', max: 10 },
  { id: 'swift', n: '轻快', d: '移动速度 +3% / 级', max: 8 },
  { id: 'rot',   n: '旋舞', d: '花瓣转速 +5% / 级', max: 6 },
  { id: 'luck',  n: '福缘', d: '幸运 +10 / 级（暴击率与掉落品质）', max: 8 },
  { id: 'guard', n: '护体', d: '减伤 +2% / 级', max: 8 },
  { id: 'greed', n: '丰饶', d: '经验获取 +8% / 级', max: 8 },
  { id: 'pick',  n: '拾荒', d: '拾取范围 +12% / 级', max: 4 }
];

F.RARITY_ORDER = ['common','unusual','rare','epic','legendary','mythic','ultra','super','hyper','omega','unique'];
/* 配色取自 florr.io 官方 colors.txt，便于一眼识别品质 */
F.RARITY = {
  common:    { i:0,  mult:1.0,  drop:1.0,    c:'#7EEF6D', cn:'普通' },
  unusual:   { i:1,  mult:1.5,  drop:0.15,   c:'#FFE65D', cn:'少见' },
  rare:      { i:2,  mult:2.2,  drop:0.04,   c:'#4D52E3', cn:'稀有' },
  epic:      { i:3,  mult:3.2,  drop:0.008,  c:'#861FDE', cn:'史诗' },
  legendary: { i:4,  mult:4.5,  drop:0.0015, c:'#DE1F1F', cn:'传说' },
  mythic:    { i:5,  mult:6.0,  drop:0.0002, c:'#1FDBDE', cn:'神话' },
  ultra:     { i:6,  mult:8.0,  drop:0.00003,c:'#FF2B75', cn:'超维' },
  super:     { i:7,  mult:10.5, drop:0,      c:'#2BFFA3', cn:'超级' },
  hyper:     { i:8,  mult:13.0, drop:0,      c:'#EEEEEE', cn:'极耀' },
  omega:     { i:9,  mult:16.0, drop:0,      c:'#FFE763', cn:'欧米伽' },
  unique:    { i:10, mult:20.0, drop:0,      c:'#555555', cn:'唯一' }
};
F.rIdx = r => (F.RARITY[r] ? F.RARITY[r].i : 0);
F.rName = r => (F.RARITY[r] ? F.RARITY[r].cn : r);

/* ---------- 4. 花瓣表（40 种） ---------- */
/* t: attack/defense/support/special   m: mode   r: [minRarity,maxRarity]   v: 基础值 */
F.PETALS = [
  { id:'p01', n:'尖刺', t:'attack', m:'spin',          r:['common','epic'],        v:{dmg:10}, cd:0.5, d:'基础旋转攻击', src:'ant,hopper' },
  { id:'p02', n:'叶刃', t:'attack', m:'spin',          r:['common','rare'],        v:{dmg:14, range:8}, cd:0.5, d:'旋转范围略大', src:'ant' },
  { id:'p03', n:'蜂刺', t:'attack', m:'pierce_line',   r:['unusual','legendary'],  v:{dmg:20}, cd:1.0, d:'直线穿透', src:'bee,hornet,queenbee' },
  { id:'p04', n:'飞羽', t:'attack', m:'line',          r:['unusual','mythic'],     v:{dmg:25}, cd:2.0, d:'直线飞行命中消失', src:'butterfly,dragonfly,vulture' },
  { id:'p05', n:'花瓣镖', t:'attack', m:'dart',        r:['rare','hyper'],         v:{dmg:15}, cd:0.3, d:'快速直线弹', src:'guard,carnivore' },
  { id:'p06', n:'毒刺', t:'attack', m:'status_poison', r:['rare','legendary'],     v:{dmg:12, dot:5, dotDur:3}, cd:1.0, d:'附加中毒', src:'hornet,scorpion,snake' },
  { id:'p07', n:'回旋花', t:'attack', m:'boom',        r:['epic','hyper'],         v:{dmg:30}, cd:3.0, d:'去程+回程双段', src:'guard' },
  { id:'p08', n:'樱花斩', t:'attack', m:'nova',        r:['epic','omega'],         v:{dmg:40, radius:70}, cd:8.0, d:'360°爆发', src:'core_drop' },
  { id:'p09', n:'孢子瓣', t:'attack', m:'spore',       r:['rare','mythic'],        v:{dmg:35, radius:60, delay:1.5}, cd:3.0, d:'延时爆炸', src:'treant' },
  { id:'p10', n:'螳螂镰', t:'attack', m:'scythe',      r:['epic','mythic'],        v:{dmg:45, arc:90}, cd:4.0, d:'扇形斩击', src:'mantis' },
  { id:'p11', n:'滚石瓣', t:'attack', m:'boulder',     r:['epic','mythic'],        v:{dmg:40}, cd:2.5, d:'滚动冲撞', src:'rollbeetle' },
  { id:'p12', n:'毒牙', t:'attack', m:'venom_shot',    r:['epic','legendary'],     v:{dmg:30}, cd:3.0, d:'远程毒弹', src:'snake' },
  { id:'p13', n:'秃鹫羽', t:'attack', m:'pierce_line', r:['epic','mythic'],        v:{dmg:35, multi:true}, cd:3.0, d:'长距离贯穿', src:'vulture' },
  { id:'p14', n:'沙颚', t:'attack', m:'status_tear',   r:['epic','super'],         v:{dmg:25, vuln:0.2}, cd:1.5, d:'撕裂增伤', src:'antlion' },
  { id:'p15', n:'花妖剑', t:'attack', m:'homing',      r:['epic','hyper'],         v:{dmg:50}, cd:5.0, d:'自动追踪飞剑', src:'guard' },
  { id:'p16', n:'食人花芯', t:'attack', m:'status_grab', r:['epic','hyper'],       v:{dmg:30, dot:20, dotDur:1}, cd:6.0, d:'禁锢1s+持续伤害', src:'carnivore' },

  { id:'p17', n:'甲壳', t:'defense', m:'armor',  r:['common','legendary'], v:{armor:0.15, dur:100}, cd:0, d:'减伤', src:'ladybug,beetle,leech' },
  { id:'p18', n:'石瓣', t:'defense', m:'armor',  r:['common','mythic'],    v:{armor:0.25, dur:200, speed:-0.05}, cd:0, d:'高耐久', src:'ladybug,beetle,rollbeetle' },
  { id:'p19', n:'荆棘甲', t:'defense', m:'thorns', r:['rare','hyper'],     v:{reflect:0.3}, cd:0, d:'反弹伤害', src:'vine' },
  { id:'p20', n:'蜜盾', t:'defense', m:'shield', r:['rare','legendary'],   v:{absorb:80}, cd:0, d:'破碎减速周围', src:'queenbee' },
  { id:'p21', n:'气泡', t:'defense', m:'bubble', r:['rare','super'],       v:{block:1}, cd:10, d:'挡一次伤害', src:'frog,giantfrog' },
  { id:'p22', n:'蛙皮', t:'defense', m:'armor',  r:['rare','super'],       v:{armor:0.12, dodge:0.10}, cd:0, d:'概率闪避', src:'frog,giantfrog' },
  { id:'p23', n:'沙壳', t:'defense', m:'armor',  r:['rare','super'],       v:{armor:0.20, dur:150, slowAura:true}, cd:0, d:'沙尘减速附近', src:'scorpion,antlion' },
  { id:'p24', n:'世界花冠', t:'defense', m:'armor', r:['mythic','unique'], v:{armor:0.50, allstat:0.10}, cd:0, d:'世界Boss', src:'worldbloom' },

  { id:'p25', n:'蜜', t:'support', m:'regen',     r:['unusual','legendary'], v:{regen:20}, cd:0, d:'脱战恢复', src:'bee,queenbee' },
  { id:'p26', n:'绿叶', t:'support', m:'regen',   r:['unusual','mythic'],    v:{regen:35, interrupt:3}, cd:0, d:'强恢复', src:'treant,mantis' },
  { id:'p27', n:'蒲公英', t:'support', m:'knockback', r:['unusual','legendary'], v:{push:80}, cd:0, d:'命中击退', src:'mole' },
  { id:'p28', n:'蛛丝', t:'support', m:'slow',    r:['rare','mythic'],       v:{slow:0.40, dur:2}, cd:0, d:'减速', src:'spider' },
  { id:'p29', n:'幸运花粉', t:'support', m:'luck', r:['rare','hyper'],       v:{luck:30, dur:30}, cd:0, d:'拾取生效', src:'butterfly,prisma' },
  { id:'p30', n:'荧光', t:'support', m:'vision',  r:['unusual','legendary'], v:{vision:0.40}, cd:0, d:'视野', src:'moth' },
  { id:'p31', n:'蚱蜢腿', t:'support', m:'speed', r:['unusual','epic'],      v:{speed:0.15}, cd:0, d:'常驻加速', src:'hopper' },
  { id:'p32', n:'水翼', t:'support', m:'speed',   r:['rare','mythic'],       v:{speed:0.10, water:0.30}, cd:0, d:'水上加速', src:'strider' },
  { id:'p33', n:'蜻蜓翅', t:'support', m:'rotspeed', r:['rare','mythic'],    v:{rot:0.25}, cd:0, d:'旋转加速', src:'dragonfly' },
  { id:'p34', n:'吸血瓣', t:'support', m:'lifesteal', r:['epic','mythic'],   v:{lifesteal:0.20}, cd:0, d:'命中吸血', src:'leech' },

  { id:'p35', n:'四叶草', t:'special', m:'luck',    r:['rare','omega'],        v:{luck:50}, cd:0, d:'常驻幸运', src:'wild_spawn' },
  { id:'p36', n:'花瓣核', t:'special', m:'material', r:['common','epic'],      v:{}, cd:0, d:'合成材料', src:'any_low' },
  { id:'p37', n:'幻彩翼', t:'special', m:'speed_phase', r:['legendary','hyper'], v:{speed:0.20, dodge:0.20}, cd:20, d:'相位闪避', src:'prisma' },
  { id:'p38', n:'深潭之泪', t:'special', m:'laststand', r:['mythic','super'],  v:{invuln:2}, cd:0, d:'免死一次', src:'giantfrog' },
  { id:'p39', n:'沙漠之心', t:'special', m:'hp_aura', r:['super','hyper'],     v:{maxHp:0.30}, cd:0, d:'沙暴反击', src:'sandworm' },
  { id:'p40', n:'创世花瓣', t:'special', m:'allstat', r:['unique','unique'],   v:{allstat:0.30}, cd:0, d:'唯一装备', src:'worldbloom_first' }
];

/* ---------- 5. 生物表 ---------- */
/* hp, dmg, spd, ai, cap(maxRarity), drop: [[petalId, weight], ...] */
F.MOBS = [
  /* 区域一：晨曦草原 */
  { id:'ant', n:'工蚁', reg:'meadow', hp:30, dmg:5, spd:50, ai:'patrol', cap:'rare', drop:[['p01',60],['p02',40]] },
  { id:'ladybug', n:'瓢虫', reg:'meadow', hp:50, dmg:8, spd:35, ai:'shell', cap:'rare', drop:[['p17',50],['p18',15]] },
  { id:'bee', n:'蜜蜂', reg:'meadow', hp:40, dmg:10, spd:90, ai:'chaser', cap:'rare', drop:[['p03',20],['p25',10]] },
  { id:'hopper', n:'蚱蜢', reg:'meadow', hp:25, dmg:4, spd:130, ai:'flee', cap:'rare', drop:[['p31',5],['p01',40]] },
  { id:'butterfly', n:'蝴蝶', reg:'meadow', hp:20, dmg:2, spd:110, ai:'passive', cap:'legendary', drop:[['p04',8],['p29',5]] },
  { id:'mole', n:'草原鼹鼠', reg:'meadow', hp:60, dmg:12, spd:60, ai:'burrow', cap:'rare', drop:[['p27',10],['p17',10]] },
  { id:'queenbee', n:'巨型蜂后', reg:'meadow', hp:3000, dmg:30, spd:60, ai:'boss_queen', cap:'legendary', boss:true, bossLv:6, drop:[['p03',100],['p25',30],['p20',20]] },

  /* 区域二：幽暗森林 */
  { id:'beetle', n:'甲虫', reg:'forest', hp:200, dmg:25, spd:40, ai:'charge', cap:'legendary', drop:[['p17',25],['p18',15]] },
  { id:'hornet', n:'黄蜂', reg:'forest', hp:120, dmg:30, spd:120, ai:'weave', cap:'legendary', drop:[['p03',15],['p06',10]] },
  { id:'spider', n:'蜘蛛', reg:'forest', hp:90, dmg:20, spd:70, ai:'web', cap:'legendary', drop:[['p28',15],['p06',10]] },
  { id:'moth', n:'飞蛾', reg:'forest', hp:60, dmg:12, spd:100, ai:'chaser', cap:'legendary', drop:[['p30',8],['p04',10]] },
  { id:'centipede', n:'蜈蚣', reg:'forest', hp:500, dmg:35, spd:70, ai:'segment', cap:'mythic', drop:[['p06',8]] },
  { id:'treant', n:'古树守卫', reg:'forest', hp:400, dmg:22, spd:35, ai:'ranged', cap:'mythic', drop:[['p09',8],['p26',10]] },
  { id:'centiking', n:'千足之王', reg:'forest', hp:15000, dmg:50, spd:90, ai:'boss_centipede', cap:'ultra', boss:true, bossLv:15, drop:[['p06',40],['p03',15]] },

  /* 区域三：幽谷湿地 */
  { id:'frog', n:'青蛙', reg:'wetland', hp:150, dmg:25, spd:50, ai:'jump', cap:'mythic', drop:[['p22',12],['p21',10]] },
  { id:'strider', n:'水黾', reg:'wetland', hp:80, dmg:15, spd:110, ai:'water', cap:'mythic', drop:[['p32',8],['p01',15]] },
  { id:'leech', n:'水蛭', reg:'wetland', hp:180, dmg:18, spd:65, ai:'leech', cap:'mythic', drop:[['p34',8],['p17',12]] },
  { id:'dragonfly', n:'蜻蜓', reg:'wetland', hp:130, dmg:28, spd:130, ai:'weave', cap:'mythic', drop:[['p33',10],['p04',10]] },
  { id:'mantis', n:'螳螂', reg:'wetland', hp:300, dmg:40, spd:70, ai:'sweep', cap:'mythic', drop:[['p10',8],['p26',10]] },
  { id:'giantfrog', n:'深潭巨蛙', reg:'wetland', hp:30000, dmg:60, spd:55, ai:'boss_frog', cap:'super', boss:true, bossLv:25, drop:[['p38',100],['p21',15]] },

  /* 区域四：烈日沙漠 */
  { id:'scorpion', n:'沙蝎', reg:'desert', hp:220, dmg:30, spd:70, ai:'chaser', cap:'mythic', drop:[['p06',12],['p23',10]] },
  { id:'rollbeetle', n:'滚甲虫', reg:'desert', hp:350, dmg:35, spd:70, ai:'roll', cap:'mythic', drop:[['p11',8],['p18',12]] },
  { id:'snake', n:'响尾蛇', reg:'desert', hp:400, dmg:30, spd:45, ai:'vshot', cap:'mythic', drop:[['p12',8],['p06',10]] },
  { id:'vulture', n:'秃鹫', reg:'desert', hp:280, dmg:30, spd:105, ai:'steal', cap:'mythic', drop:[['p13',8],['p04',10]] },
  { id:'antlion', n:'蚁狮', reg:'desert', hp:800, dmg:45, spd:20, ai:'trap', cap:'super', drop:[['p14',6],['p23',10]] },
  { id:'sandworm', n:'沙虫王', reg:'desert', hp:50000, dmg:80, spd:75, ai:'boss_worm', cap:'hyper', boss:true, bossLv:35, drop:[['p39',50],['p11',15]] },

  /* 区域五：花冠核心 */
  { id:'vine', n:'荆棘藤蔓', reg:'core', hp:500, dmg:35, spd:0, ai:'turret', cap:'hyper', drop:[['p19',8],['p01',15]] },
  { id:'guard', n:'花妖守卫', reg:'core', hp:700, dmg:45, spd:100, ai:'guard', cap:'hyper', drop:[['p15',6],['p05',12]] },
  { id:'prisma', n:'幻彩蝶', reg:'core', hp:150, dmg:5, spd:140, ai:'passive', cap:'hyper', drop:[['p37',80],['p29',20]] },
  { id:'carnivore', n:'食人花', reg:'core', hp:1200, dmg:60, spd:0, ai:'swallow', cap:'hyper', drop:[['p16',6],['p05',10]] },
  { id:'worldbloom', n:'世界之花', reg:'core', hp:200000, dmg:100, spd:0, ai:'boss_world', cap:'omega', boss:true, bossLv:45, drop:[['p24',100],['p15',10]] }
];

/* Boss 不在区域 mobs 数组里，需单独刷新 */
F.BOSS_SPAWN = {
  meadow:  { id: 'queenbee',  x: 330,   y: 270 },
  forest:  { id: 'centiking', x: -820,  y: -620 },
  wetland: { id: 'giantfrog', x: -1040, y: 1500 },
  desert:  { id: 'sandworm',  x: 1420,  y: -420 },
  core:    { id: 'worldbloom',x: 0,     y: -160 }
};
F.BOSS_RESPAWN = 420;   // 秒

F.mob = id => F.MOBS.find(m => m.id === id);
F.petal = id => F.PETALS.find(p => p.id === id);

/* ---------- 7. 区域 ---------- */
/* 以花冠核心为原点，x 向右、y 向下 */
F.REGIONS = [
  { id:'village', n:'安全区·花之村庄', x:-260, y:1000, w:520, h:260, lv:[1,60], safe:true, bg:'#2a3b2e' },
  /* 区域必须互不重叠：重叠会让湿地螳螂刷进草原，也会让 regionAt 判错 */
  { id:'meadow',  n:'晨曦草原', x:-600,  y:200,  w:1200, h:1200, lv:[1,12],  bg:'#2f4a2e', mobs:['ant','ladybug','bee','hopper','butterfly','mole'] },
  { id:'forest',  n:'幽暗森林', x:-1400, y:-1400,w:900,  h:1600, lv:[10,25], bg:'#1b2b24', mobs:['beetle','hornet','spider','moth','centipede','treant'], dark:0.3 },
  { id:'wetland', n:'幽谷湿地', x:-1400, y:200,  w:800,  h:1400, lv:[20,35], bg:'#1e3540', mobs:['frog','strider','leech','dragonfly','mantis'] },
  { id:'desert',  n:'烈日沙漠', x:600,   y:-1200,w:1800, h:1800, lv:[30,45], bg:'#4a3d24', mobs:['scorpion','rollbeetle','snake','vulture','antlion'] },
  { id:'core',    n:'花冠核心', x:-500,  y:-700, w:1000, h:900,  lv:[40,60], bg:'#33203a', mobs:['vine','guard','prisma','carnivore'] }
];

F.regionAt = (x, y) => {
  for (const r of F.REGIONS) {
    if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) return r;
  }
  return null;
};

/* 每个区域的常驻怪量按面积给：固定 13 只时，1800×1800 的荒漠比草原空旷 2 倍多 */
F.regionMobTarget = r => Math.max(9, Math.min(26, Math.round(r.w * r.h / 110000)));

/* ---------- 6. 掉落判定 ---------- */
F.rollRarity = (killer, mob, petal) => {
  const cap = Math.min(F.rIdx(mob.cap), F.rIdx(petal.r[1]));
  const floor = F.rIdx(petal.r[0]);
  // killer 传进来的是 Player 对象，幸运值在 killer.s.luck 里（以前读 killer.luck 永远是 undefined → 幸运对掉落完全无效）
  const luck = killer ? (killer.luck != null ? killer.luck : (killer.s && killer.s.luck) || 0) : 0;
  const luckMul = 1 + luck / 200;
  for (let i = cap; i >= floor; i--) {
    const name = F.RARITY_ORDER[i];
    const p = F.RARITY[name].drop * luckMul;
    if (Math.random() < p) return name;
  }
  return F.RARITY_ORDER[floor];
};

F.pickByWeight = table => {
  let total = 0;
  for (const [, w] of table) total += w;
  let r = Math.random() * total;
  for (const [id, w] of table) { r -= w; if (r <= 0) return id; }
  return table[0][0];
};

/* ---------- 花瓣耐久（参考 florr.io 的 durability） ----------
   耐久随稀有度倍增；碰撞时花瓣自身也会受伤，越残缺打出的伤害越低。 */
F.petalDurBase = def => {
  if (def.dur) return def.dur;
  if (def.t === 'defense') return 190;
  if (def.t === 'support') return 120;
  if (def.m === 'spin' || def.t === 'attack') return 100;
  return 100;
};
F.petalMaxDur = inst => {
  const def = F.petal(inst.pid);
  return Math.round(F.petalDurBase(def) * F.RARITY[inst.rarity].mult);
};
/* 耐久残量对伤害的衰减：满耐久 100%，见底 35% */
F.durFactor = inst => 0.55 + 0.45 * Math.max(0, inst.dur) / Math.max(1, inst.maxDur);

/* 花瓣实例的最终数值 */
/* 花瓣绕玩家的轨道半径：基础 24 + 花瓣 range；按住 Shift 延伸时整体 ×1.4（见 F.PLAYER.extendT） */
F.orbitRadius = (p, inst) => (F.C.PLAYER.orbitRadius + (F.petalStats(inst).range || 0)) * (1 + 0.4 * ((p && p.extendT) || 0));

F.petalStats = inst => {
  const def = F.petal(inst.pid);
  const mult = F.RARITY[inst.rarity].mult;
  const out = {};
  for (const k in def.v) {
    const base = def.v[k];
    if (typeof base !== 'number') { out[k] = base; continue; }
    // 百分比类不乘（armor/dodge/reflect/slow/lifesteal/allstat/vision/rot/speed/luck 等保持原义）
    const isPct = ['armor','dodge','reflect','slow','lifesteal','allstat','vision','rot','speed','water','interrupt','vuln','maxHp'].includes(k);
    out[k] = isPct ? base : Math.round(base * mult * 10) / 10;
  }
  return out;
};
