/* 单测：40 种花瓣效果 / 26 种生物行为 / 防御与特殊机制 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const root = path.join(__dirname, '..');
for (const f of ['js/data.js', 'js/game.js']) {
  vm.runInThisContext(fs.readFileSync(path.join(root, f), 'utf8'), { filename: f });
}
const D = globalThis.DATA;
const { Game, petalStats } = globalThis.Flora;

let passed = 0, failed = 0;
function ok(cond, msg) {
  if (cond) { passed++; console.log('  ✓ ' + msg); }
  else { failed++; console.error('  ✗ ' + msg); }
}
function section(t) { console.log('\n== ' + t + ' =='); }
function step(g, seconds) { for (let i = 0; i < Math.round(seconds * 60); i++) g.update(1 / 60, {}); }

function fresh(seed = 1) {
  const g = new Game({ seed });
  g.updateSpawns = () => {};
  g.creatures = [];
  g.player.x = 3300; g.player.y = 3600;
  g.player.invuln = 1e9;
  g.player.petals = []; g.player.bag = [];
  g.recalc();
  return g;
}
function dummy(g, dist = 34) {
  const c = g.spawnCreature('ant', g.player.x + dist, g.player.y);
  c.speed = 0; c.dmg = 0; c.hp = 100000; c.maxHp = 100000;
  return c;
}

section('花瓣数值：稀有度倍率');
{
  const p01 = D.PETAL_BY_ID.p01;
  ok(petalStats(p01, 0).dmg === 10, '普通尖刺 10 伤害');
  ok(petalStats(p01, 3).dmg === 32, '史诗尖刺 32 伤害（×3.2）');
  const p17 = D.PETAL_BY_ID.p17;
  ok(petalStats(p17, 4).armor === 68, '传说甲壳护甲 68（15×4.5 取整）');
  const p30 = D.PETAL_BY_ID.p30;
  ok(petalStats(p30, 4).vision > 0.4, '荧光稀有度提升视野');
}

section('40 种花瓣逐一生效');
{
  const attackModes = new Set(['spin', 'pierce_line', 'line', 'dart', 'status_poison', 'boom', 'nova', 'spore', 'scythe', 'boulder', 'venom_shot', 'status_tear', 'homing', 'status_grab']);
  for (const def of D.PETALS) {
    const g = fresh(500 + def.id.charCodeAt(2));
    const rarity = Math.min(D.RARITY_BY_KEY[def.max].index, D.RARITY_BY_KEY[def.min].index + 1);
    const it = g.makePetal(def.id, rarity);
    g.player.petals = [it];
    g.recalc();
    const c = dummy(g, 34);
    const hp0 = c.hp;
    let err = null;
    try { step(g, 3.2); } catch (e) { err = e; }
    if (err) { ok(false, `${def.id} ${def.name} 运行异常：${err.message}`); continue; }
    if (attackModes.has(def.mode)) {
      const did = c.hp < hp0 || c.status.poison.t > 0 || c.status.slow.amt > 0 || c.status.tear > 0;
      ok(did, `${def.id} ${def.name}（${def.mode}）命中生效`);
    } else {
      ok(true, `${def.id} ${def.name}（${def.mode}）装备无异常`);
    }
  }
}

section('防御 / 辅助 / 特殊属性');
{
  const checks = [
    ['p17', (g) => g.player.armor > 0, '护甲生效'],
    ['p18', (g) => g.player.armor > 0 && g.player.speed < D.PLAYER.baseSpeed, '石瓣护甲 + 减速'],
    ['p19', (g) => g.player.thorns > 0, '荆棘反伤'],
    ['p20', (g) => g.player.shieldMax > 0 && g.player.shield > 0, '蜜盾护盾值'],
    ['p21', (g) => g.player.bubbleCharges > 0, '气泡初始格挡'],
    ['p22', (g) => g.player.dodge > 0, '蛙皮闪避'],
    ['p23', (g) => g.player.slowAura > 0, '沙壳减速光环'],
    ['p24', (g) => g.player.allstat > 0 && g.player.armor > 0, '世界花冠全属性'],
    ['p25', (g) => g.player.regen > D.PLAYER.regenRate, '蜜回复'],
    ['p26', (g) => g.player.regen > 40, '绿叶强回复'],
    ['p27', (g) => g.player.petals.length === 1, '蒲公英可装备'],
    ['p28', (g) => g.player.petals.length === 1, '蛛丝可装备'],
    ['p30', (g) => g.player.vision > 0, '荧光视野'],
    ['p31', (g) => g.player.speed > D.PLAYER.baseSpeed, '蚱蜢腿加速'],
    ['p32', (g) => g.player.waterBoost > 0, '水翼水面加速'],
    ['p33', (g) => g.player.rotSpeed > D.PLAYER.petalRotSpeed, '蜻蜓翅转速'],
    ['p34', (g) => g.player.lifesteal > 0, '吸血瓣'],
    ['p35', (g) => g.player.luck >= 50, '四叶草幸运'],
    ['p37', (g) => g.player.phase && g.player.speed > D.PLAYER.baseSpeed, '幻彩翼相位 + 加速'],
    ['p38', (g) => g.player.laststand, '深潭之泪免死就绪'],
    ['p39', (g) => g.player.maxHp > 100, '沙漠之心提升最大生命'],
    ['p40', (g) => g.player.allstat > 0, '创世花瓣全属性'],
  ];
  for (const [id, fn, label] of checks) {
    const g = fresh(700);
    g.player.petals = [g.makePetal(id, D.RARITY_BY_KEY[D.PETAL_BY_ID[id].max].index)];
    g.recalc();
    ok(fn(g), `${id} ${D.PETAL_BY_ID[id].name}：${label}`);
  }
}

section('特殊机制');
{
  // 幸运花粉：只有拾取瞬间触发 30s 临时增益（拾取路径见 features.js）
  const gl = fresh(800);
  gl.player.petals = [gl.makePetal('p29', 2)];
  gl.recalc();
  ok(gl.player.luck === 0, '幸运花粉不提供常驻幸运');

  // 荆棘反伤
  const g = fresh(801);
  g.player.petals = [g.makePetal('p19', 2)];
  g.player.invuln = 0;
  g.recalc();
  const c = dummy(g, 40);
  const hp0 = c.hp;
  g.hurtPlayer(50, c);
  ok(c.hp < hp0, '荆棘甲反弹伤害给攻击者');

  // 蜜盾吸收
  const g2 = fresh(802);
  g2.player.petals = [g2.makePetal('p20', 4)];
  g2.player.invuln = 0;
  g2.recalc();
  g2.player.lastCombat = -99;
  g2.player.shield = g2.player.shieldMax;
  g2.hurtPlayer(30, null);
  ok(g2.player.hp === g2.player.maxHp, '蜜盾优先吸收伤害');

  // 气泡格挡
  const g3 = fresh(803);
  g3.player.petals = [g3.makePetal('p21', 2)];
  g3.player.invuln = 0;
  g3.recalc();
  g3.hurtPlayer(30, null);
  ok(g3.player.hp === g3.player.maxHp, '气泡格挡一次伤害');
  ok(g3.player.bubbleCharges === 0, '格挡后气泡消耗');

  // 免死
  const g4 = fresh(804);
  g4.player.petals = [g4.makePetal('p38', 5)];
  g4.player.invuln = 0;
  g4.recalc();
  g4.player.hp = 10;
  g4.hurtPlayer(999, null);
  ok(!g4.player.dead && g4.player.hp === 1, '深潭之泪触发免死保留 1HP');
  ok(g4.player.invuln >= 1.9, '免死后 2s 无敌');

  // 相位闪避
  const g5 = fresh(805);
  g5.player.petals = [g5.makePetal('p37', 4)];
  g5.player.invuln = 0;
  g5.recalc();
  g5.hurtPlayer(30, null);
  ok(g5.player.hp === g5.player.maxHp, '幻彩翼相位闪避一次伤害');

  // 吸血
  const g6 = fresh(806);
  g6.player.petals = [g6.makePetal('p34', 4), g6.makePetal('p01', 3)];
  g6.player.hp = 50;
  g6.recalc();
  const c6 = dummy(g6, 34);
  c6.hp = 100000;
  step(g6, 3);
  ok(g6.player.hp > 50, '吸血瓣命中回血');

  // 状态：中毒 / 撕裂 / 减速 / 击退
  const g7 = fresh(807);
  g7.player.petals = [g7.makePetal('p06', 4)];
  g7.recalc();
  const c7 = dummy(g7, 34);
  step(g7, 1.2);
  ok(c7.status.poison.t > 0 || c7.hp < c7.maxHp, '毒刺附加中毒');
  const g8 = fresh(808);
  g8.player.petals = [g8.makePetal('p14', 4)];
  g8.recalc();
  const c8 = dummy(g8, 34);
  step(g8, 1.2);
  ok(c8.status.tear > 0, '沙颚附加撕裂');
  const g9 = fresh(809);
  g9.player.petals = [g9.makePetal('p28', 4)];
  g9.recalc();
  const c9 = dummy(g9, 34);
  step(g9, 2);
  ok(c9.status.slow.amt > 0, '蛛丝减速');
  const g10 = fresh(810);
  g10.player.petals = [g10.makePetal('p27', 4)];
  g10.recalc();
  const c10 = dummy(g10, 34);
  const x0 = c10.x;
  step(g10, 3);
  ok(Math.abs(c10.x - x0) > 2 || c10.status.slow.amt > 0, '蒲公英击退');
}

section('锁链规则');
{
  const g = new Game({ seed: 1200 });
  const bag = g.makePetal('p02', 1);
  g.player.bag.push(bag);
  const r1 = g.toggleLock(bag.uid);
  ok(!r1.ok, '免费锁已用满时不能再锁');
  const unlocked = g.player.petals.find((p) => !p.locked) || g.player.petals[0];
  unlocked.locked = false;
  const r2 = g.toggleLock(unlocked.uid);
  ok(r2.ok && unlocked.locked, '释放锁后可锁定其他花瓣');
  const totalLocked = g.player.petals.concat(g.player.bag).filter((p) => p.locked).length;
  ok(totalLocked <= D.PLAYER.freeLocks, '锁定数量不超过免费锁上限');
  const r3 = g.toggleLock(bag.uid);
  ok(!r3.ok, '上限已满仍无法锁定');
}

section('26 种生物行为单独运行');
{
  for (const def of D.CREATURES) {
    const reg = D.REGION_BY_ID[def.region];
    const g = fresh(900 + def.id.length);
    g.player.x = reg.rect.x + reg.rect.w / 2;
    g.player.y = reg.rect.y + reg.rect.h / 2;
    g.player.petals = [];
    g.recalc();
    const c = g.spawnCreature(def.id, g.player.x + 180, g.player.y);
    c.hp = c.maxHp;
    let err = null;
    try { step(g, 6); } catch (e) { err = e; }
    ok(!err, `${def.name}（${def.behavior}）6s 无异常${err ? '：' + err.message : ''}`);
  }
}

section('Boss 战完整击杀流程');
{
  const g = fresh(1001);
  g.player.petals = [g.makePetal('p01', 10), g.makePetal('p01', 10)];
  g.recalc();
  const queen = g.spawnCreature('queenbee', 3300, 3500);
  g.player.x = queen.x + 40; g.player.y = queen.y;
  let t = 0;
  while (!queen.dead && t < 120) { g.update(1 / 60, {}); t += 1 / 60; }
  ok(queen.dead, `蜂后可在 ${t.toFixed(1)}s 内被击杀（HP ${queen.hp}）`);
  ok(g.pickups.length > 0, '蜂后掉落生成');
}

console.log(`\n结果：${passed} 通过，${failed} 失败`);
if (failed) process.exit(1);
