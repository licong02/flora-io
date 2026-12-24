/* v1.1 验收：同名合成 / 世界事件 / 花迹旅程 / 细节修复 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const root = path.join(__dirname, '..');
for (const f of ['js/data.js', 'js/game.js']) {
  vm.runInThisContext(fs.readFileSync(path.join(root, f), 'utf8'), { filename: f });
}
const D = globalThis.DATA;
const { Game } = globalThis.Flora;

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
  g.creatures = []; g.pickups = []; g.hazards = []; g.projectiles = [];
  g.fx = []; g.texts = []; g.logs = []; g.uiEvents = []; g.sfxQueue = [];
  g.player.petals = []; g.player.bag = [];
  g.player.x = 3300; g.player.y = 3600; g.player.invuln = 1e9;
  g.recalc();
  return g;
}
function withBag(g, id, rarity, n) {
  for (let i = 0; i < n; i++) g.player.bag.push(g.makePetal(id, rarity));
}

section('同名同档合成与花瓣核');
{
  const g = fresh(501);
  withBag(g, 'p01', 2, 4); withBag(g, 'p02', 2, 1);
  g.recalc();
  ok(!g.combine(2).success, '同档但不同名不能合成');
  ok(g.combineProgress(false).every((r) => !r.can), '无同名 5 片时没有可合成的配方');

  withBag(g, 'p36', 2, 1);
  g.recalc();
  const rec = g.combineProgress(false).find((r) => r.id === 'p01');
  ok(rec && rec.can && rec.coreUsed, '4 片同名 + 1 枚同档花瓣核成为可用配方');
  g.rng = () => 0.1;
  const before = g.player.bag.length + g.player.petals.length;
  const r = g.combine(2, false, 'p01');
  const all = g.player.petals.concat(g.player.bag);
  ok(r.success && r.usedCore === true, '花瓣核顶替 1 片材料并成功');
  ok(all.some((p) => p.id === 'p01' && p.rarity === 3), '结果保持花瓣 ID，稀有度 +1');
  ok(!all.some((p) => p.id === 'p36'), '成功时消耗了那枚花瓣核');
  ok(all.some((p) => p.id === 'p02' && p.rarity === 2), '其他花瓣未被吃掉');
  ok(all.length === before - 4, '5 片材料换 1 片结果，总量 -4');

  const g2 = fresh(502);
  withBag(g2, 'p01', 2, 3); withBag(g2, 'p36', 2, 2); g2.recalc();
  ok(!g2.combine(2, false, 'p01').success, '花瓣核不能替代超过 1 片材料');

  const g3 = fresh(503);
  withBag(g3, 'p01', 2, 4); withBag(g3, 'p36', 2, 1); g3.recalc(); g3.rng = () => 0.99;
  const fail = g3.combine(2, false, 'p01');
  const left = g3.player.petals.concat(g3.player.bag);
  ok(!fail.success, '同名核配方也遵守 60% 失败概率');
  ok(left.filter((p) => p.id === 'p01').length === 3 && left.every((p) => p.id !== 'p36'), '失败消耗核 + 1 片同名，保留 3 片材料');
  ok(g3.stats.combineAttempts === 1 && g3.stats.combineSuccess === 0, '合成统计记录次数与成功数');
}

section('幸运花粉的拾取时限');
{
  const g = fresh(504);
  g.grantPetal('p29', 2);
  ok(g.player.luck === 0, '仅持有幸运花粉不提供常驻幸运');
  const g2 = fresh(505);
  g2.grantPetal('p29', 2, { fromPickup: true });
  ok(g2.player.luck === Math.round(30 * D.RARITIES[2].mult), '拾取幸运花粉立刻获得幸运加成');
  ok(g2.player.timedLuck.t === 30, '幸运增益初始持续 30 秒');
  step(g2, 29.5);
  ok(g2.player.luck > 0, '30 秒内保持生效');
  step(g2, 1.0);
  ok(g2.player.luck === 0 && g2.player.timedLuck.t <= 0, '30 秒后幸运增益消失');
}

section('世界事件：彩虹瓢虫');
{
  const g = fresh(510);
  const c = g.spawnCreature('ladybug', g.player.x + 40, g.player.y, { rainbow: true });
  ok(c.rainbow && c.name === '彩虹瓢虫', '彩虹瓢虫以独立外观与名字生成');
  g.killCreature(c);
  const epic = g.pickups.filter((p) => p.kind === 'petal' && p.rarity === 3);
  ok(epic.length === 1, '击杀彩虹瓢虫必掉 1 片史诗花瓣');
  ok(epic.every((p) => {
    const def = D.PETAL_BY_ID[p.petalId];
    return D.RARITY_BY_KEY[def.min].index <= 3 && 3 <= D.RARITY_BY_KEY[def.max].index;
  }), '史诗掉落满足花瓣自身稀有度范围');
  ok(g.stats.rainbows === 1, '彩虹瓢虫统计生效');
}

section('世界事件：花瓣风暴');
{
  const g = fresh(511);
  g.player.invuln = 0; g.player.hp = g.player.maxHp;
  const ev = g.startStorm('meadow');
  ok(ev && g.eventState.storm.region === 'meadow', '花瓣风暴可在指定区域启动');
  ok(g.stats.worldEvents === 1, '世界事件计数 +1');
  g.hurtPlayer(10, null);
  ok(Math.abs((g.player.maxHp - g.player.hp) - 15) < 0.01, '风暴区域内生物伤害 ×1.5');
  g.player.hp = g.player.maxHp; g.player.invuln = 1e9;
  step(g, 1.1);
  ok(ev.drops >= 2, '风暴期间持续落下花瓣');
  ok(g.pickups.some((p) => p.kind === 'petal' && p.rarity <= 2), '风暴只掉落 common~rare 花瓣');
  g.time = ev.endsAt + 0.02;
  g.update(1 / 60, {});
  ok(g.eventState.storm === null, '60 秒后花瓣风暴结束');
}

section('世界事件：迁徙蜂群');
{
  const g = fresh(512);
  const ev = g.startMigration('meadow');
  ok(g.swarm.length === D.EVENTS.migration.count, '迁徙蜂群生成完整队形');
  const sw = g.swarm[0];
  const c = g.spawnCreature('ant', sw.x + 4, sw.y);
  c.speed = 0; c.hp = 1000; c.maxHp = 1000;
  step(g, 0.05);
  ok(c.hp <= 1000 - D.EVENTS.migration.collideDamage + 0.01, '蜂群撞到生物造成 150 伤害');
  ok(ev.collisions === 1, '撞怪成功计数');
  ok(g.swarm.length === D.EVENTS.migration.count - 1, '撞怪后的蜂群消散');

  const g2 = fresh(513);
  g2.player.invuln = 0;
  g2.startMigration('meadow');
  const sw2 = g2.swarm[0];
  sw2.x = g2.player.x; sw2.y = g2.player.y; sw2.angle = 0; sw2.baseAngle = 0;
  const hp0 = g2.player.hp;
  step(g2, 0.05);
  ok(g2.player.hp < hp0, '蜂群碰到玩家造成高额伤害');

  g2.time = g2.eventState.migration.endsAt + 0.02;
  g2.update(1 / 60, {});
  ok(g2.eventState.migration === null && g2.swarm.length === 0, '持续 42 秒后蜂群事件结束并清场');
}

section('世界事件：花神馈赠 / 世界之花奖励');
{
  const g = fresh(514);
  const c = g.spawnCreature('worldbloom', 3000, 2500);
  g.killCreature(c);
  const pk = g.pickups.filter((p) => p.kind === 'petal');
  ok(pk.some((p) => p.petalId === 'p40' && p.rarity === 10), '世界之花首杀掉落 unique 创世花瓣');
  ok(pk.some((p) => p.rarity === 9), '每次击杀世界之花 top1 额外获得 omega 花瓣');
  ok(g.stats.blessings === 1, '花神馈赠计数 +1');
  g.pickups = [];
  const c2 = g.spawnCreature('worldbloom', 3000, 2500);
  g.killCreature(c2);
  const pk2 = g.pickups.filter((p) => p.kind === 'petal');
  ok(pk2.some((p) => p.rarity === 9), '再次击杀仍有 omega 馈赠');
  ok(!pk2.some((p) => p.petalId === 'p40'), '创世花瓣只在首次击杀掉落');
}

section('花迹旅程');
{
  const g = fresh(515);
  g.player.x = 3300; g.player.y = 4000;
  g.update(1 / 60, {});
  ok(g.stats.visited.meadow === true, '进入新区域记入足迹');
  let js = g.journeyState();
  ok(js.steps.find((s) => s.id === 'enterMeadow').done, '旅程第一步自动达成');
  ok(js.next && js.next.id === 'firstKill', '旅程自动指向下一项目标');
  g.stats.kills = 1; g.stats.petalsCollected = 5; g.stats.combineSuccess = 1;
  g.stats.visited.forest = true; g.stats.visited.wetland = true;
  g.stats.visited.desert = true; g.stats.visited.core = true;
  g.stats.bossKills.queenbee = 1;
  js = g.journeyState();
  ok(js.done === 9 && js.next.id === 'worldbloom', '九项旅程完成，指向世界之花');
  g.stats.bossKills.worldbloom = 1;
  js = g.journeyState();
  ok(js.done === 10 && js.pct === 100 && js.next === null, '击败世界之花后旅程 100%');
}

section('新存档与细节修复');
{
  const g = fresh(520);
  g.stats.kills = 12; g.stats.visited.forest = true; g.stats.bossKills.ant = 2;
  g.player.timedLuck = { amt: 66, t: 17 };
  g.eventState.nextStormAt = 123; g.eventState.nextMigrationAt = 321;
  const s = JSON.parse(JSON.stringify(g.serialize()));
  const g2 = fresh(521);
  ok(s.v === 2 && g2.loadState(s), 'v2 存档可往返');
  ok(g2.stats.kills === 12 && g2.stats.visited.forest && g2.stats.bossKills.ant === 2, '旅程统计随存档保存');
  ok(g2.player.timedLuck.t === 17 && g2.player.luck > 0, '幸运增益剩余时间保存');
  ok(g2.eventState.nextStormAt === 123, '下一次世界事件时间保存');
  const old = { v: 1, level: 1, petals: [], bag: [], kills: 3 };
  ok(g2.loadState(old), '仍可读取旧版 v1 存档');
  ok(g2.stats.kills === 3, '旧档击杀统计迁移');

  const p = fresh(522);
  p.player.petals = [p.makePetal('p37', 4)]; p.recalc();
  p.player.invuln = 0; p.player.hp = p.player.maxHp;
  ok(p.player.phaseReady, '幻彩翼初始相位就绪');
  p.hurtPlayer(5, null);
  ok(!p.player.phaseReady, '相位闪避已消耗');
  p.recalc();
  ok(!p.player.phaseReady, 'recalc 不会错误重置相位冷却');
  const hpAfter = p.player.hp;
  p.player.invuln = 0;
  p.hurtPlayer(5, null);
  ok(p.player.hp < hpAfter, '相位冷却期间伤害正常结算');

  const b = fresh(523);
  b.player.petals = [b.makePetal('p21', 2), b.makePetal('p21', 2)]; b.recalc();
  b.player.invuln = 0; b.player.hp = b.player.maxHp;
  ok(b.player.bubbleCharges === 2, '两枚气泡初始拥有 2 次格挡');
  b.hurtPlayer(5, null); b.hurtPlayer(5, null);
  ok(b.player.bubbleCharges === 0, '两次格挡后气泡耗尽');
  step(b, 10.15);
  ok(b.player.bubbleCharges === 1, '10 秒后第一枚气泡重新充盈');
  step(b, 10.15);
  ok(b.player.bubbleCharges === 2, '再过 10 秒第二枚气泡也能继续充盈');

  const e = fresh(524);
  e.player.petals = [e.makePetal('p07', 3)]; e.recalc();
  const c = e.spawnCreature('ant', e.player.x + 60, e.player.y); c.speed = 0;
  e.firePetal(e.player.petals[0], D.PETAL_BY_ID.p07, c);
  const pr = e.projectiles[e.projectiles.length - 1];
  ok(Math.abs(pr.outTime - 1.2) < 1e-9, '回旋花去程严格为 1.2 秒');
}

console.log(`\n结果：${passed} 通过，${failed} 失败`);
if (failed) process.exit(1);
