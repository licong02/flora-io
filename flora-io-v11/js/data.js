/* =========================================================================
 * 《花游 · Flora.io》 数据层
 * 严格转写规格书 v3.0 的第 2 / 4 / 5 / 7 章。
 * 所有数值均为最终规格，逻辑层只读取本文件，不允许在别处硬编码。
 * ========================================================================= */
(function (global) {
  'use strict';

  /* ------------------------------ 全局常量 ------------------------------ */
  const PLAYER = {
    baseHP: 100,
    hpPerLevel: 10,
    baseSpeed: 80,
    bodyRadius: 12,
    petalRadius: 6,
    petalRotSpeed: 180,
    slotStart: 4,
    slotPer5Level: 1,
    slotMax: 12,
    maxLevel: 60,
    respawnTime: 3,
    respawnHP: 0.5,
    regenDelay: 5,
    regenRate: 10,
    orbitRadius: 24,
    critMult: 1.5,
    freeLocks: 4,
    pickupRadius: 30,
    pickupProtect: 5,
    safeRespawnInvuln: 2,
  };

  /* ------------------------------ 稀有度 11 档 ------------------------------ */
  const RARITIES = [
    { key: 'common',    name: '普通', index: 0,  mult: 1.0,  baseDrop: 1.0,     color: '#c6d1d6', glow: 'rgba(198,209,214,.55)' },
    { key: 'unusual',   name: '罕见', index: 1,  mult: 1.5,  baseDrop: 0.15,    color: '#69e07a', glow: 'rgba(105,224,122,.55)' },
    { key: 'rare',      name: '稀有', index: 2,  mult: 2.2,  baseDrop: 0.04,    color: '#4aa8ff', glow: 'rgba(74,168,255,.55)' },
    { key: 'epic',      name: '史诗', index: 3,  mult: 3.2,  baseDrop: 0.008,   color: '#b06bff', glow: 'rgba(176,107,255,.6)' },
    { key: 'legendary', name: '传说', index: 4,  mult: 4.5,  baseDrop: 0.0015,  color: '#ffb545', glow: 'rgba(255,181,69,.65)' },
    { key: 'mythic',    name: '神话', index: 5,  mult: 6.0,  baseDrop: 0.0002,  color: '#ff5fa2', glow: 'rgba(255,95,162,.65)' },
    { key: 'ultra',     name: '超维', index: 6,  mult: 8.0,  baseDrop: 0.00003, color: '#ff3d5a', glow: 'rgba(255,61,90,.7)' },
    { key: 'super',     name: '超级', index: 7,  mult: 10.5, baseDrop: 0,       color: '#2ef2d0', glow: 'rgba(46,242,208,.7)' },
    { key: 'hyper',     name: '超限', index: 8,  mult: 13.0, baseDrop: 0,       color: '#ffe14a', glow: 'rgba(255,225,74,.75)' },
    { key: 'omega',     name: '欧米伽', index: 9, mult: 16.0, baseDrop: 0,      color: '#ff8a2a', glow: 'rgba(255,138,42,.8)' },
    { key: 'unique',    name: '唯一', index: 10, mult: 20.0, baseDrop: 0,       color: '#f5f0ff', glow: 'rgba(245,240,255,.9)' },
  ];
  const RARITY_BY_KEY = Object.fromEntries(RARITIES.map((r) => [r.key, r]));
  const RARITY_NAMES = RARITIES.map((r) => r.name);

  /* ------------------------------ 花瓣 40 种 ------------------------------ */
  // base：基础值（面板显示 × 稀有度倍率）；cd：命中/施放冷却（秒）
  const PETALS = [
    { id: 'p01', name: '尖刺', type: 'attack', mode: 'spin', min: 'common', max: 'epic', base: { dmg: 10 }, cd: 0.5, color: '#f0c987', shape: 'spike', desc: '基础旋转攻击', src: 'ant, hopper' },
    { id: 'p02', name: '叶刃', type: 'attack', mode: 'spin', min: 'common', max: 'rare', base: { dmg: 14, range: 8 }, cd: 0.5, color: '#8fd97a', shape: 'leaf', desc: '旋转范围略大', src: 'ant' },
    { id: 'p03', name: '蜂刺', type: 'attack', mode: 'pierce_line', min: 'unusual', max: 'legendary', base: { dmg: 20 }, cd: 1.0, color: '#ffd75e', shape: 'stinger', desc: '直线穿透', src: 'bee, hornet, queenbee' },
    { id: 'p04', name: '飞羽', type: 'attack', mode: 'line', min: 'unusual', max: 'mythic', base: { dmg: 25 }, cd: 2.0, color: '#a9d8ff', shape: 'feather', desc: '直线飞行命中消失', src: 'butterfly, dragonfly, vulture' },
    { id: 'p05', name: '花瓣镖', type: 'attack', mode: 'dart', min: 'rare', max: 'hyper', base: { dmg: 15 }, cd: 0.3, color: '#ff9ec4', shape: 'dart', desc: '快速直线弹', src: 'guard, carnivore' },
    { id: 'p06', name: '毒刺', type: 'attack', mode: 'status_poison', min: 'rare', max: 'legendary', base: { dmg: 12, dot: 5, dotDur: 3 }, cd: 1.0, color: '#b6ff5e', shape: 'thorn', desc: '附加中毒', src: 'hornet, scorpion, snake' },
    { id: 'p07', name: '回旋花', type: 'attack', mode: 'boom', min: 'epic', max: 'hyper', base: { dmg: 30 }, cd: 3.0, color: '#ffb3d9', shape: 'boom', desc: '去程 + 回程双段', src: 'guard' },
    { id: 'p08', name: '樱花斩', type: 'attack', mode: 'nova', min: 'epic', max: 'omega', base: { dmg: 40, radius: 70 }, cd: 8.0, color: '#ffc2e2', shape: 'blossom', desc: '360° 爆发', src: 'core_drop' },
    { id: 'p09', name: '孢子瓣', type: 'attack', mode: 'spore', min: 'rare', max: 'mythic', base: { dmg: 35, radius: 60, delay: 1.5 }, cd: 3.0, color: '#b9e08a', shape: 'spore', desc: '延时爆炸', src: 'treant' },
    { id: 'p10', name: '螳螂镰', type: 'attack', mode: 'scythe', min: 'epic', max: 'mythic', base: { dmg: 45, arc: 90, radius: 72 }, cd: 4.0, color: '#9ee6c2', shape: 'scythe', desc: '扇形斩击', src: 'mantis' },
    { id: 'p11', name: '滚石瓣', type: 'attack', mode: 'boulder', min: 'epic', max: 'mythic', base: { dmg: 40 }, cd: 2.5, color: '#c9b79a', shape: 'rock', desc: '滚动冲撞', src: 'rollbeetle' },
    { id: 'p12', name: '毒牙', type: 'attack', mode: 'venom_shot', min: 'epic', max: 'legendary', base: { dmg: 30, slow: 0.4, dot: 6, dotDur: 3 }, cd: 3.0, color: '#8fff9e', shape: 'fang', desc: '远程毒弹，附加减速与中毒', src: 'snake' },
    { id: 'p13', name: '秃鹫羽', type: 'attack', mode: 'pierce_line', min: 'epic', max: 'mythic', base: { dmg: 35 }, cd: 3.0, color: '#e1d3bb', shape: 'claw', desc: '长距离贯穿', src: 'vulture' },
    { id: 'p14', name: '沙颚', type: 'attack', mode: 'status_tear', min: 'epic', max: 'super', base: { dmg: 25, tear: 0.2, tearDur: 5 }, cd: 1.5, color: '#e6c98f', shape: 'jaw', desc: '撕裂：受到伤害 +20% / 5s', src: 'antlion' },
    { id: 'p15', name: '花妖剑', type: 'attack', mode: 'homing', min: 'epic', max: 'hyper', base: { dmg: 50 }, cd: 5.0, color: '#c7b3ff', shape: 'sword', desc: '自动追踪飞剑', src: 'guard' },
    { id: 'p16', name: '食人花芯', type: 'attack', mode: 'status_grab', min: 'epic', max: 'hyper', base: { dmg: 30, dot: 20, dotDur: 1, grab: 1 }, cd: 6.0, color: '#ff7a8a', shape: 'maw', desc: '禁锢 1s + 持续伤害', src: 'carnivore' },
    { id: 'p17', name: '甲壳', type: 'defense', mode: 'armor', min: 'common', max: 'legendary', base: { armor: 15, dur: 100 }, cd: null, color: '#b98d63', shape: 'shell', desc: '减伤', src: 'ladybug, beetle, leech' },
    { id: 'p18', name: '石瓣', type: 'defense', mode: 'armor', min: 'common', max: 'mythic', base: { armor: 25, dur: 200, speed: -0.05 }, cd: null, color: '#9aa3a8', shape: 'stone', desc: '高耐久，移速 -5%', src: 'ladybug, beetle, rollbeetle' },
    { id: 'p19', name: '荆棘甲', type: 'defense', mode: 'thorns', min: 'rare', max: 'hyper', base: { thorns: 0.3 }, cd: null, color: '#7fd16a', shape: 'bramble', desc: '反弹伤害', src: 'vine' },
    { id: 'p20', name: '蜜盾', type: 'defense', mode: 'shield', min: 'rare', max: 'legendary', base: { absorb: 80 }, cd: null, color: '#ffcf5c', shape: 'honey', desc: '护盾破碎时减速周围', src: 'queenbee' },
    { id: 'p21', name: '气泡', type: 'defense', mode: 'bubble', min: 'rare', max: 'super', base: { blocks: 1, recharge: 10 }, cd: 10, color: '#9fe8ff', shape: 'bubble', desc: '每 10s 挡一次伤害', src: 'frog, giantfrog' },
    { id: 'p22', name: '蛙皮', type: 'defense', mode: 'armor', min: 'rare', max: 'super', base: { armor: 12, dodge: 0.1 }, cd: null, color: '#7fbf6a', shape: 'frogskin', desc: '+12 护甲，10% 闪避', src: 'frog, giantfrog' },
    { id: 'p23', name: '沙壳', type: 'defense', mode: 'armor', min: 'rare', max: 'super', base: { armor: 20, dur: 150, slowAura: 0.25 }, cd: null, color: '#d8bb85', shape: 'sand', desc: '沙尘减速附近', src: 'scorpion, antlion' },
    { id: 'p24', name: '世界花冠', type: 'defense', mode: 'armor', min: 'mythic', max: 'unique', base: { armor: 50, allstat: 0.1 }, cd: null, color: '#ffd9f2', shape: 'crown', desc: '+50 护甲，全属性 +10%', src: 'worldbloom' },
    { id: 'p25', name: '蜜', type: 'support', mode: 'regen', min: 'unusual', max: 'legendary', base: { regen: 20 }, cd: null, color: '#ffbe4f', shape: 'nectar', desc: '脱战恢复 +20/s', src: 'bee, queenbee' },
    { id: 'p26', name: '绿叶', type: 'support', mode: 'regen', min: 'unusual', max: 'mythic', base: { regen: 35, hitInterrupt: 3 }, cd: null, color: '#7ce07c', shape: 'leaf2', desc: '强恢复，受击打断 3s', src: 'treant, mantis' },
    { id: 'p27', name: '蒲公英', type: 'support', mode: 'knockback', min: 'unusual', max: 'legendary', base: { push: 80 }, cd: 1.0, color: '#fff3b0', shape: 'dandelion', desc: '命中击退', src: 'meadow_drop' },
    { id: 'p28', name: '蛛丝', type: 'support', mode: 'slow', min: 'rare', max: 'mythic', base: { slow: 0.4, slowDur: 2 }, cd: 1.2, color: '#d8d8e6', shape: 'silk', desc: '命中减速 40% / 2s', src: 'spider' },
    { id: 'p29', name: '幸运花粉', type: 'support', mode: 'luck', min: 'rare', max: 'hyper', base: { luck: 30 }, cd: null, color: '#ffe066', shape: 'pollen', desc: '拾取时幸运 +30，持续 30 秒', src: 'butterfly, prisma', trigger: 'pickup', dur: 30 },
    { id: 'p30', name: '荧光', type: 'support', mode: 'vision', min: 'unusual', max: 'legendary', base: { vision: 0.4 }, cd: null, color: '#b6ffe9', shape: 'glow', desc: '视野 +40%', src: 'moth' },
    { id: 'p31', name: '蚱蜢腿', type: 'support', mode: 'speed', min: 'unusual', max: 'epic', base: { speed: 0.15 }, cd: null, color: '#9ee06b', shape: 'leg', desc: '常驻移速 +15%', src: 'hopper' },
    { id: 'p32', name: '水翼', type: 'support', mode: 'speed', min: 'rare', max: 'mythic', base: { speed: 0.1, water: 0.3 }, cd: null, color: '#8fe4ff', shape: 'fin', desc: '移速 +10%，水面 +30%', src: 'strider' },
    { id: 'p33', name: '蜻蜓翅', type: 'support', mode: 'rotspeed', min: 'rare', max: 'mythic', base: { rot: 0.25 }, cd: null, color: '#a9f0ff', shape: 'wing', desc: '花瓣转速 +25%', src: 'dragonfly' },
    { id: 'p34', name: '吸血瓣', type: 'support', mode: 'lifesteal', min: 'epic', max: 'mythic', base: { lifesteal: 0.2 }, cd: null, color: '#ff6b81', shape: 'fangs', desc: '命中吸血 20%', src: 'leech' },
    { id: 'p35', name: '四叶草', type: 'special', mode: 'luck', min: 'rare', max: 'omega', base: { luck: 50 }, cd: null, color: '#5be08a', shape: 'clover', desc: '常驻幸运 +50', src: 'wild_spawn' },
    { id: 'p36', name: '花瓣核', type: 'special', mode: 'material', min: 'common', max: 'epic', base: {}, cd: null, color: '#ffd1e8', shape: 'core', desc: '合成材料（可替代 1 片）', src: 'any_low' },
    { id: 'p37', name: '幻彩翼', type: 'special', mode: 'phase', min: 'legendary', max: 'hyper', base: { speed: 0.2, phase: 20 }, cd: 20, color: '#ff9de0', shape: 'iridescent', desc: '移速 +20%，每 20s 闪避一次', src: 'prisma' },
    { id: 'p38', name: '深潭之泪', type: 'special', mode: 'laststand', min: 'mythic', max: 'super', base: { save: 1, invuln: 2 }, cd: null, color: '#7fe3ff', shape: 'tear', desc: '免死一次，保留 1HP + 2s 无敌', src: 'giantfrog' },
    { id: 'p39', name: '沙漠之心', type: 'special', mode: 'hp_aura', min: 'super', max: 'hyper', base: { hp: 0.3 }, cd: null, color: '#ffb45c', shape: 'heart', desc: '最大生命 +30%，受击触发沙暴反击', src: 'sandworm' },
    { id: 'p40', name: '创世花瓣', type: 'special', mode: 'allstat', min: 'unique', max: 'unique', base: { allstat: 0.3 }, cd: null, color: '#ffffff', shape: 'genesis', desc: '全属性 +30%（唯一装备）', src: 'worldbloom_first' },
  ];
  const PETAL_BY_ID = Object.fromEntries(PETALS.map((p) => [p.id, p]));

  /* ------------------------------ 收集材料 ------------------------------ */
  const MATERIALS = [
    { id: 'm01', name: '蜂后针', color: '#ffd75e', desc: '巨型蜂后的尾针，藏品' },
    { id: 'm02', name: '蜈蚣节', color: '#d3a06a', desc: '蜈蚣的甲节，藏品' },
    { id: 'm03', name: '千足冠', color: '#c88bff', desc: '千足之王的冠冕，藏品' },
    { id: 'm04', name: '蛙王皮', color: '#84d59a', desc: '深潭巨蛙的皮膜，藏品' },
    { id: 'm05', name: '荆棘', color: '#7fd16a', desc: '花冠核心的荆棘，藏品' },
    { id: 'm06', name: '沙虫王牙', color: '#ffd9a0', desc: '沙虫王的利牙，藏品' },
  ];
  const MATERIAL_BY_ID = Object.fromEntries(MATERIALS.map((m) => [m.id, m]));

  /* ------------------------------ 区域与地图 ------------------------------ */
  // 坐标系：以花冠核心为原点区域，Y 轴向下。世界 5600×5400。
  const REGIONS = [
    {
      id: 'village', name: '花之村庄', safe: true, level: [1, 60], rect: { x: 2700, y: 4500, w: 1200, h: 700 },
      palette: { a: '#3a3446', b: '#272232', accent: '#ffcf8a', fog: 'rgba(60,40,70,0)' },
      spawnPoint: { x: 3300, y: 4850 }, desc: '出生与复活点 · 无敌安全区',
    },
    {
      id: 'meadow', name: '晨曦草原', safe: false, level: [1, 12], rect: { x: 2700, y: 3200, w: 1200, h: 1200 },
      palette: { a: '#3d7a45', b: '#2c5d38', accent: '#ffe08a', fog: 'rgba(20,50,30,0)' },
      spawnPoint: { x: 3300, y: 4300 }, bossSpawn: { x: 3050, y: 3500 }, desc: '蜂巢与低阶虫群',
    },
    {
      id: 'forest', name: '幽暗森林', safe: false, level: [10, 25], rect: { x: 900, y: 800, w: 1500, h: 1400 },
      palette: { a: '#243d33', b: '#17291f', accent: '#b6ffe0', fog: 'rgba(4,16,12,.34)' },
      spawnPoint: { x: 2350, y: 2050 }, bossSpawn: { x: 1600, y: 1500 }, desc: '树冠遮蔽视野 · 蜈蚣王巢穴',
    },
    {
      id: 'wetland', name: '幽谷湿地', safe: false, level: [20, 35], rect: { x: 1100, y: 3300, w: 1400, h: 1300 },
      palette: { a: '#2b5a5f', b: '#1c3c46', accent: '#9fe8ff', fog: 'rgba(8,30,38,.18)' },
      spawnPoint: { x: 2450, y: 3350 }, bossSpawn: { x: 1700, y: 3950 }, desc: '水面加速 · 深潭巨蛙',
    },
    {
      id: 'desert', name: '烈日沙漠', safe: false, level: [30, 45], rect: { x: 3600, y: 900, w: 1600, h: 1500 },
      palette: { a: '#8a6a3a', b: '#6b4f2b', accent: '#ffdfa0', fog: 'rgba(80,50,20,.12)' },
      spawnPoint: { x: 3700, y: 2300 }, bossSpawn: { x: 4400, y: 1650 }, desc: '沙丘遮挡 · 昼夜交替',
    },
    {
      id: 'core', name: '花冠核心', safe: false, level: [40, 60], rect: { x: 2500, y: 2000, w: 1000, h: 1000 },
      palette: { a: '#4a2a58', b: '#331b40', accent: '#ffb7f0', fog: 'rgba(40,10,50,.2)' },
      spawnPoint: { x: 3050, y: 2950 }, bossSpawn: { x: 3000, y: 2500 }, desc: '世界之花 · 三阶段首领',
    },
  ];
  const REGION_BY_ID = Object.fromEntries(REGIONS.map((r) => [r.id, r]));

  // 走廊 / 通道（可通行地面的并集）
  const CORRIDORS = [
    { id: 'c-core-meadow', from: 'core', to: 'meadow', rect: { x: 3000, y: 2950, w: 140, h: 300 }, kind: 'path' },
    { id: 'c-core-forest', from: 'core', to: 'forest', rect: { x: 2350, y: 1950, w: 200, h: 160 }, kind: 'path' },
    { id: 'c-core-wetland', from: 'core', to: 'wetland', rect: { x: 2400, y: 2950, w: 200, h: 400 }, kind: 'stone' },
    { id: 'c-core-desert', from: 'core', to: 'desert', rect: { x: 3450, y: 1900, w: 200, h: 200 }, kind: 'sand' },
    { id: 'c-meadow-village', from: 'meadow', to: 'village', rect: { x: 3200, y: 4350, w: 160, h: 200 }, kind: 'path' },
  ];

  /* ------------------------------ 生物 26 种 ------------------------------ */
  // spawn：同屏维持数量；respawn：被击杀后重生秒数；boss：是否首领
  const CREATURES = [
    // 区域一 晨曦草原 1-12
    { id: 'ant', name: '工蚁', region: 'meadow', hp: 30, dmg: 5, speed: 50, behavior: 'patrol', maxRarity: 'rare', r: 9, color: '#b4764a', shape: 'ant', spawn: 7, respawn: 7, drops: [['p01', 60], ['p02', 40]] },
    { id: 'ladybug', name: '瓢虫', region: 'meadow', hp: 50, dmg: 8, speed: 35, behavior: 'patrol', maxRarity: 'rare', r: 11, color: '#d94848', shape: 'ladybug', spawn: 4, respawn: 10, drops: [['p17', 50], ['p18', 15]] },
    { id: 'bee', name: '蜜蜂', region: 'meadow', hp: 40, dmg: 10, speed: 90, behavior: 'chaser', maxRarity: 'rare', r: 9, color: '#ffd45e', shape: 'bee', spawn: 4, respawn: 8, drops: [['p03', 20], ['p25', 10]] },
    { id: 'hopper', name: '蚱蜢', region: 'meadow', hp: 25, dmg: 4, speed: 130, behavior: 'flee', maxRarity: 'rare', r: 8, color: '#9ed05a', shape: 'hopper', spawn: 5, respawn: 7, drops: [['p31', 5], ['p01', 40]] },
    { id: 'butterfly', name: '蝴蝶', region: 'meadow', hp: 20, dmg: 2, speed: 110, behavior: 'passive', maxRarity: 'legendary', r: 8, color: '#ff9edb', shape: 'butterfly', spawn: 3, respawn: 14, drops: [['p04', 8], ['p29', 5]] },
    { id: 'mole', name: '草原鼹鼠', region: 'meadow', hp: 60, dmg: 12, speed: 60, behavior: 'burrow', maxRarity: 'rare', r: 12, color: '#8b7a6a', shape: 'mole', spawn: 2, respawn: 12, drops: [['p27', 10], ['p17', 10]] },
    { id: 'queenbee', name: '巨型蜂后', region: 'meadow', hp: 3000, dmg: 30, speed: 60, behavior: 'boss_queen', maxRarity: 'legendary', r: 34, color: '#ffc93c', shape: 'bossbee', spawn: 1, respawn: 240, boss: true, drops: [['m01', 100], ['p25', 30], ['p03', 20]] },

    // 区域二 幽暗森林 10-25
    { id: 'beetle', name: '甲虫', region: 'forest', hp: 200, dmg: 25, speed: 40, behavior: 'charge', maxRarity: 'legendary', r: 15, color: '#6e5a8f', shape: 'beetle', spawn: 4, respawn: 12, drops: [['p17', 25], ['p18', 15]] },
    { id: 'hornet', name: '黄蜂', region: 'forest', hp: 120, dmg: 30, speed: 120, behavior: 'weave', maxRarity: 'legendary', r: 11, color: '#f2b63d', shape: 'hornet', spawn: 4, respawn: 10, drops: [['p03', 15], ['p06', 10]] },
    { id: 'spider', name: '蜘蛛', region: 'forest', hp: 90, dmg: 20, speed: 70, behavior: 'web', maxRarity: 'legendary', r: 13, color: '#8a7ba8', shape: 'spider', spawn: 4, respawn: 10, drops: [['p28', 15], ['p06', 10]] },
    { id: 'moth', name: '飞蛾', region: 'forest', hp: 60, dmg: 12, speed: 100, behavior: 'chaser', maxRarity: 'legendary', r: 9, color: '#d9d2b0', shape: 'moth', spawn: 3, respawn: 12, drops: [['p30', 8], ['p04', 10]], nightOnly: true },
    { id: 'centipede', name: '蜈蚣', region: 'forest', hp: 500, dmg: 35, speed: 70, behavior: 'segment', maxRarity: 'mythic', r: 14, color: '#c07b4a', shape: 'centipede', spawn: 2, respawn: 18, drops: [['m02', 12], ['p06', 8]], parts: 10 },
    { id: 'treant', name: '古树守卫', region: 'forest', hp: 400, dmg: 22, speed: 35, behavior: 'ranged', maxRarity: 'mythic', r: 20, color: '#5f8f57', shape: 'treant', spawn: 3, respawn: 16, drops: [['p09', 8], ['p26', 10]] },
    { id: 'centiking', name: '千足之王', region: 'forest', hp: 15000, dmg: 50, speed: 90, behavior: 'boss_centipede', maxRarity: 'ultra', r: 40, color: '#b0563c', shape: 'bosscent', spawn: 1, respawn: 480, boss: true, drops: [['m03', 100], ['m02', 40], ['p06', 15]] },

    // 区域三 幽谷湿地 20-35
    { id: 'frog', name: '青蛙', region: 'wetland', hp: 150, dmg: 25, speed: 50, behavior: 'jump', maxRarity: 'mythic', r: 14, color: '#6fbf6a', shape: 'frog', spawn: 4, respawn: 12, drops: [['p22', 12], ['p21', 10]] },
    { id: 'strider', name: '水黾', region: 'wetland', hp: 80, dmg: 15, speed: 110, behavior: 'water', maxRarity: 'mythic', r: 10, color: '#7fd6cf', shape: 'strider', spawn: 5, respawn: 9, drops: [['p32', 8], ['p01', 15]] },
    { id: 'leech', name: '水蛭', region: 'wetland', hp: 180, dmg: 18, speed: 65, behavior: 'leech', maxRarity: 'mythic', r: 10, color: '#8a3d55', shape: 'leech', spawn: 4, respawn: 12, drops: [['p34', 8], ['p17', 12]] },
    { id: 'dragonfly', name: '蜻蜓', region: 'wetland', hp: 130, dmg: 28, speed: 130, behavior: 'weave', maxRarity: 'mythic', r: 12, color: '#7fe0d6', shape: 'dragonfly', spawn: 4, respawn: 11, drops: [['p33', 10], ['p04', 10]] },
    { id: 'mantis', name: '螳螂', region: 'wetland', hp: 300, dmg: 40, speed: 70, behavior: 'sweep', maxRarity: 'mythic', r: 16, color: '#7fc98d', shape: 'mantis', spawn: 3, respawn: 16, drops: [['p10', 8], ['p26', 10]] },
    { id: 'giantfrog', name: '深潭巨蛙', region: 'wetland', hp: 30000, dmg: 60, speed: 55, behavior: 'boss_frog', maxRarity: 'super', r: 38, color: '#4f9f66', shape: 'bossfrog', spawn: 1, respawn: 420, boss: true, drops: [['m04', 100], ['p38', 100], ['p21', 15]] },

    // 区域四 烈日沙漠 30-45
    { id: 'scorpion', name: '沙蝎', region: 'desert', hp: 220, dmg: 30, speed: 70, behavior: 'chaser', maxRarity: 'mythic', r: 13, color: '#c98b4a', shape: 'scorpion', spawn: 5, respawn: 12, drops: [['p06', 12], ['p23', 10]], poison: 5 },
    { id: 'rollbeetle', name: '滚甲虫', region: 'desert', hp: 350, dmg: 35, speed: 70, behavior: 'roll', maxRarity: 'mythic', r: 16, color: '#8a6842', shape: 'rollbeetle', spawn: 4, respawn: 14, drops: [['p11', 8], ['p18', 12]] },
    { id: 'snake', name: '响尾蛇', region: 'desert', hp: 400, dmg: 30, speed: 45, behavior: 'vshot', maxRarity: 'mythic', r: 15, color: '#c9a24a', shape: 'snake', spawn: 4, respawn: 14, drops: [['p12', 8], ['p06', 10]] },
    { id: 'vulture', name: '秃鹫', region: 'desert', hp: 280, dmg: 30, speed: 105, behavior: 'steal', maxRarity: 'mythic', r: 16, color: '#7a6a5c', shape: 'vulture', spawn: 3, respawn: 18, drops: [['p13', 8], ['p04', 10]] },
    { id: 'antlion', name: '蚁狮', region: 'desert', hp: 800, dmg: 45, speed: 20, behavior: 'trap', maxRarity: 'super', r: 20, color: '#d9b06a', shape: 'antlion', spawn: 2, respawn: 22, drops: [['p14', 6], ['p23', 10]] },
    { id: 'sandworm', name: '沙虫王', region: 'desert', hp: 50000, dmg: 80, speed: 75, behavior: 'boss_worm', maxRarity: 'hyper', r: 44, color: '#c9a46a', shape: 'bossworm', spawn: 1, respawn: 600, boss: true, drops: [['m06', 80], ['p39', 50], ['p11', 15]] },

    // 区域五 花冠核心 40-60
    { id: 'vine', name: '荆棘藤蔓', region: 'core', hp: 500, dmg: 35, speed: 0, behavior: 'turret', maxRarity: 'hyper', r: 22, color: '#5faf5a', shape: 'vine', spawn: 5, respawn: 20, drops: [['m05', 8], ['p01', 15]] },
    { id: 'guard', name: '花妖守卫', region: 'core', hp: 700, dmg: 45, speed: 100, behavior: 'guard', maxRarity: 'hyper', r: 15, color: '#c79bd9', shape: 'guard', spawn: 4, respawn: 20, drops: [['p15', 6], ['p05', 12]] },
    { id: 'prisma', name: '幻彩蝶', region: 'core', hp: 150, dmg: 5, speed: 140, behavior: 'passive', maxRarity: 'hyper', r: 12, color: '#ff9de0', shape: 'prisma', spawn: 1, respawn: 900, drops: [['p37', 80], ['p29', 20]] },
    { id: 'carnivore', name: '食人花', region: 'core', hp: 1200, dmg: 60, speed: 0, behavior: 'swallow', maxRarity: 'hyper', r: 26, color: '#d94f6a', shape: 'carnivore', spawn: 2, respawn: 30, drops: [['p16', 6], ['p05', 10]] },
    { id: 'worldbloom', name: '世界之花', region: 'core', hp: 200000, dmg: 100, speed: 0, behavior: 'boss_world', maxRarity: 'unique', r: 60, color: '#ffd9f2', shape: 'bossflower', spawn: 1, respawn: 900, boss: true, drops: [['p24', 100], ['p40', 1], ['p15', 10]] },
  ];
  const CREATURE_BY_ID = Object.fromEntries(CREATURES.map((c) => [c.id, c]));

  const BOSS_ORDER = ['queenbee', 'centiking', 'giantfrog', 'sandworm', 'worldbloom'];

  /* ------------------------------ 世界事件 ------------------------------ */
  // 单机版把“全服活动”折叠为本地世界事件。风暴首轮提前到 90s 让新玩家也能见到，
  // 此后严格按 30 分钟循环；其余事件同样有不等的首轮宽限。
  const EVENTS = {
    storm: {
      key: 'storm', name: '花瓣风暴', glyph: '✿', color: '#ffb7d5',
      firstAt: 90, interval: 1800, duration: 60, dropEvery: 0.4, maxDrops: 150,
      rarities: [[0, 0.6], [1, 0.3], [2, 0.1]], enrage: 1.5,
      desc: '花瓣漫卷 · 区域内生物伤害 +50%',
    },
    migration: {
      key: 'migration', name: '迁徙蜂群', glyph: '༄', color: '#ffd75e',
      firstAt: 300, minInterval: 360, maxInterval: 660, duration: 42, count: 7,
      speed: 108, chase: 280, aggression: 22, collideDamage: 150,
      desc: '引蜂撞怪 · 小心蜂群的高伤冲撞',
    },
    rainbow: { chance: 0.04, epicRarity: 3, name: '彩虹瓢虫' },
    blessing: { name: '花神馈赠', rarity: 9, color: '#ff8a2a' },
  };

  /* ------------------------------ 花迹旅程 ------------------------------ */
  // 以单机可完成的顺序排列；判定函数集中在 Game.journeyState，避免 UI 层埋规则。
  const JOURNEY = [
    { id: 'enterMeadow', title: '草原之门', desc: '从花之村庄北门走进晨曦草原', goal: 1, glyph: '✿' },
    { id: 'firstKill', title: '初露锋芒', desc: '击败第一只野生生物', goal: 1, glyph: '✧' },
    { id: 'collector', title: '采撷花语', desc: '拾取 5 片掉落花瓣', goal: 5, glyph: '❀' },
    { id: 'combine', title: '花瓣匠人', desc: '成功合成一次高一档花瓣', goal: 1, glyph: '⚗' },
    { id: 'enterForest', title: '林间来客', desc: '踏足幽暗森林', goal: 1, glyph: '♠' },
    { id: 'firstBoss', title: '弑王序曲', desc: '击败任意一位区域首领', goal: 1, glyph: '♛' },
    { id: 'enterWetland', title: '涉水而行', desc: '踏足幽谷湿地', goal: 1, glyph: '≈' },
    { id: 'enterDesert', title: '沙海行旅', desc: '踏足烈日沙漠', goal: 1, glyph: '☼' },
    { id: 'enterCore', title: '花冠之下', desc: '进入花冠核心', goal: 1, glyph: '✺' },
    { id: 'worldbloom', title: '世界之花', desc: '击败花冠核心的世界之花', goal: 1, glyph: '♕' },
  ];

  /* ------------------------------ 等级经验 ------------------------------ */
  const expToNext = (level) => 100 * Math.pow(level, 1.35);

  /* ------------------------------ 导出 ------------------------------ */
  global.DATA = {
    PLAYER, RARITIES, RARITY_BY_KEY, RARITY_NAMES,
    PETALS, PETAL_BY_ID, MATERIALS, MATERIAL_BY_ID,
    REGIONS, REGION_BY_ID, CORRIDORS, CREATURES, CREATURE_BY_ID, BOSS_ORDER,
    EVENTS, JOURNEY,
    expToNext,
  };
})(typeof window !== 'undefined' ? window : globalThis);
