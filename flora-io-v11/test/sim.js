/* Node 逻辑验收：直接加载浏览器脚本，模拟游戏循环 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
for (const f of ['js/data.js', 'js/game.js']) {
  vm.runInThisContext(fs.readFileSync(path.join(root, f), 'utf8'), { filename: f });
}
const { Game } = globalThis.Flora;
const D = globalThis.DATA;

let passed = 0, failed = 0;
function ok(cond, msg) {
  if (cond) { passed++; console.log('  ✓ ' + msg); }
  else { failed++; console.error('  ✗ ' + msg); }
}
function section(t) { console.log('\n== ' + t + ' =='); }
function step(g, seconds, input = { moveX: 0, moveY: 0 }) {
  const n = Math.round(seconds * 60);
  for (let i = 0; i < n; i++) g.update(1 / 60, input);
}
function newGame(seed = 42) {
  return new Game({ seed });
}

section('初始状态');
{
  const g = newGame();
  ok(g.player.petals.length === 4, '初始装备 4 片花瓣');
  ok(g.player.slots === 4, '初始 4 个花瓣槽');
  ok(g.player.maxHp === 100, '初始 100 HP');
  ok(g.player.petals.every((p) => p.locked), '初始 4 片全部锁定');
  ok(g.creatures.filter((c) => c.def.boss).length === 5, '5 个区域 Boss 均已生成');
  ok(g.creatures.every((c) => D.REGION_BY_ID[c.def.region].rect.x <= c.x), '生物生成于所属区域');
}

section('世界连通性（村庄 → 五区域中心）');
{
  const g = newGame();
  const stepPx = 8;
  const seen = new Set();
  const q = [[Math.round(g.player.x / stepPx), Math.round(g.player.y / stepPx)]];
  const key = (x, y) => x + ',' + y;
  seen.add(key(q[0][0], q[0][1]));
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const target = D.REGIONS.map((r) => ({
    id: r.id,
    x: r.rect.x + r.rect.w / 2,
    y: r.rect.y + r.rect.h / 2,
  }));
  const reached = new Set();
  let guard = 0;
  while (q.length && guard++ < 400000) {
    const [cx, cy] = q.shift();
    const wx = cx * stepPx, wy = cy * stepPx;
    for (const t of target) {
      if (Math.abs(wx - t.x) < 30 && Math.abs(wy - t.y) < 30) reached.add(t.id);
    }
    for (const [dx, dy] of dirs) {
      const nx = cx + dx, ny = cy + dy;
      if (seen.has(key(nx, ny))) continue;
      if (!g.canStand(nx * stepPx, ny * stepPx, 12)) continue;
      seen.add(key(nx, ny));
      q.push([nx, ny]);
    }
  }
  for (const r of D.REGIONS) ok(reached.has(r.id), `可步行到达：${r.name}`);
  console.log(`    可达节点 ${seen.size}`);
}

section('旋转花瓣战斗与掉落');
{
  const g = newGame(7);
  const ant = g.creatures.find((c) => c.type === 'ant');
  g.player.x = ant.x + 30;
  g.player.y = ant.y;
  g.player.invuln = 9999;
  ant.speed = 0;
  const hp0 = ant.hp;
  let t = 0;
  while (!ant.dead && t < 20) { g.update(1 / 60, { moveX: 0, moveY: 0 }); t += 1 / 60; }
  ok(ant.hp < hp0, '花瓣对生物造成伤害');
  ok(ant.dead, `20s 内击杀工蚁（用时 ${t.toFixed(1)}s）`);
  ok(g.player.exp > 0, '获得经验');
  ok(g.pickups.length > 0, '按表掉落花瓣');
  const pk = g.pickups[0];
  ok(pk.kind === 'petal' && !!D.PETAL_BY_ID[pk.petalId], '掉落物是合法花瓣');
}

section('稀有度双重封顶');
{
  const g = newGame(11);
  const ant = D.CREATURE_BY_ID.ant;       // maxRarity rare
  const p01 = D.PETAL_BY_ID.p01;          // common~epic
  const p03 = D.PETAL_BY_ID.p03;          // unusual~legendary
  const seen1 = new Set(), seen3 = new Set();
  for (let i = 0; i < 40000; i++) {
    seen1.add(g.rollRarity(g.player, ant, p01));
    seen3.add(g.rollRarity(g.player, ant, p03));
  }
  ok(Math.max(...seen1) <= 2, '生物上限 rare 封顶 p01（不出现 epic）');
  ok(Math.min(...seen1) === 0, 'p01 可掉 common');
  ok(Math.max(...seen3) <= 2, '生物上限 rare 封顶 p03（不出现 legendary）');
  ok(Math.min(...seen3) === 1, 'p03 不会低于自身 unusual 下限');
  const wb = D.CREATURE_BY_ID.worldbloom;
  const p40 = D.PETAL_BY_ID.p40;
  let allUnique = true;
  for (let i = 0; i < 500; i++) if (g.rollRarity(g.player, wb, p40) !== 10) allUnique = false;
  ok(allUnique, '创世花瓣只能以 unique 掉落');
}

section('拾取与属性生效');
{
  const g = newGame(3);
  g.player.petals = [];
  g.player.bag = [];
  g.recalc();
  const baseSpeed = g.player.speed;
  g.grantPetal('p31', 2); // 蚱蜢腿稀有
  ok(g.player.petals.length === 1, '拾取后自动装备');
  ok(g.player.speed > baseSpeed, '移速加成实时生效');
  g.grantPetal('p17', 1);
  ok(g.player.armor > 0, '护甲加成实时生效');
  g.grantPetal('p33', 2);
  ok(g.player.rotSpeed > 180, '花瓣转速加成生效');
  const before = g.player.luck;
  g.grantPetal('p35', 1);
  ok(g.player.luck > before, '幸运加成生效');
  ok(g.player.critChance > 0, '暴击率由幸运换算');
}

section('花瓣槽与升级');
{
  const g = newGame(5);
  g.gainExp(100000);
  ok(g.player.level > 5, `大量经验可连续升级（Lv.${g.player.level}）`);
  ok(g.player.slots === Math.min(12, 4 + Math.floor(g.player.level / 5)), '槽位按每 5 级 +1 扩展');
  ok(g.player.maxHp === 100 + 10 * (g.player.level - 1), '生命成长符合 hpPerLevel');
  g.gainExp(1e9);
  ok(g.player.level <= 60, '等级不超过 60');
}

section('合成系统');
{
  const g = newGame(9);
  g.player.petals = [g.makePetal('p01', 2)];
  g.player.bag = [];
  const keep = g.player.petals[0];
  for (let i = 0; i < 5; i++) g.player.bag.push(g.makePetal('p01', 2));
  g.recalc();
  g.rng = () => 0.1; // 成功
  const r = g.combine(2);
  ok(r.success, '5 片同档合成成功');
  ok(g.player.petals.includes(keep) && keep.rarity === 2, '默认只消耗背包，不误吃已装备花瓣');
  ok(g.player.petals.concat(g.player.bag).some((p) => p.id === 'p01' && p.rarity === 3), 'id 不变、稀有度 +1');
  ok(g.player.petals.concat(g.player.bag).length === 2, '成功消耗 5 片，保留原装备');
  const g2 = newGame(10);
  g2.player.petals = [];
  g2.player.bag = [];
  for (let i = 0; i < 5; i++) g2.player.bag.push(g2.makePetal('p01', 2));
  g2.recalc();
  g2.rng = () => 0.9; // 失败
  const r2 = g2.combine(2);
  ok(!r2.success, '合成失败');
  ok(g2.player.petals.concat(g2.player.bag).length === 3, '失败消耗 2 片、保留 3 片');
  const g3 = newGame(11);
  g3.player.petals = [];
  g3.player.bag = [];
  for (let i = 0; i < 5; i++) g3.player.bag.push(g3.makePetal('p02', 2));
  g3.recalc();
  g3.rng = () => 0.1;
  const r3 = g3.combine(2, true);
  ok(r3.success, '勾选“包含已装备”时可用装备栏合成');
  ok(g3.combine(10).success === false, 'unique 不可继续合成');
}

section('花瓣槽快捷替换 / 一键最强');
{
  const g = newGame(12);
  g.player.bag = [];
  g.player.petals = [g.makePetal('p01', 0), g.makePetal('p02', 0), g.makePetal('p17', 0), g.makePetal('p31', 1)];
  g.recalc();
  const bagIt = g.makePetal('p05', 4);
  g.player.bag.push(bagIt);
  const r = g.swapIntoSlot(bagIt.uid, 1);
  ok(r.ok && g.player.petals[1] === bagIt, '背包花瓣可替换指定槽位');
  ok(g.player.bag.length === 1 && g.player.bag[0].id === 'p02', '被替换的花瓣回到背包');
  ok(g.player.petals.length === 4, '替换不改变槽位数量');
  // 锁链跟随槽位：被替换的锁定花瓣把锁转给新花瓣
  const gLock = newGame(121);
  gLock.player.petals = [gLock.makePetal('p01', 0), gLock.makePetal('p17', 0)];
  gLock.player.petals.forEach((p) => { p.locked = true; });
  gLock.player.bag = [];
  const newIt = gLock.makePetal('p03', 2);
  gLock.player.bag.push(newIt);
  gLock.swapIntoSlot(newIt.uid, 0);
  ok(gLock.player.petals[0] === newIt && newIt.locked, '锁定槽位替换后锁链转移到新花瓣');
  ok(gLock.player.bag.every((p) => !p.locked), '进入背包的花瓣解除锁定');
  g.player.bag.push(g.makePetal('p15', 3));
  g.autoEquipBest();
  ok(g.player.petals[0].rarity >= 4, '一键最强优先装备高稀有度花瓣');
  ok(g.player.petals.length <= g.player.slots, '一键最强不超过槽位上限');
}

section('死亡掉落与复活');
{
  const g = newGame(13);
  g.player.x = 3300; g.player.y = 4200;
  g.player.petals = [];
  g.player.bag = [];
  for (let i = 0; i < 8; i++) g.grantPetal('p01', 1);
  for (const it of g.player.petals) it.locked = false;
  const before = g.player.petals.length;
  g.player.hp = 10;
  g.player.invuln = 0;
  g.player.laststand = false;
  g.player.dodge = 0;
  g.hurtPlayer(999, null);
  ok(g.player.dead, '生命归零后死亡');
  ok(g.pickups.length === Math.floor(before * 0.5), `掉落 50% 未锁定花瓣（${g.pickups.length}/${before}）`);
  ok(g.player.petals.length === before - g.pickups.length, '掉落花瓣从装备栏移除');
  let waited = 0;
  while (g.player.dead && waited < 5) { g.update(1 / 60, {}); waited += 1 / 60; }
  ok(!g.player.dead, `3s 后复活（${waited.toFixed(2)}s）`);
  ok(g.player.hp === Math.round(g.player.maxHp * 0.5), '复活血量 50%');
  const reg = g.regionAt(g.player.x, g.player.y);
  ok(reg && reg.id === 'village', '在花之村庄复活');
  ok(g.player.invuln > 0, '复活后短暂无敌');
}

section('安全区与区域边界');
{
  const g = newGame(17);
  g.player.x = 3300; g.player.y = 4850;
  const hp0 = g.player.hp;
  g.hurtPlayer(50, null);
  ok(g.player.hp === hp0, '安全区内不受伤');
  // 从村庄向上走出通道到草原，再尝试越界
  g.player.x = 3280; g.player.y = 4500;
  g.player.invuln = 1e9;
  step(g, 20, { moveX: 0, moveY: -1 });
  const reg = g.regionAt(g.player.x, g.player.y);
  ok(reg && !reg.safe, '可离开村庄进入野外');
  ok(g.canStand(g.player.x, g.player.y, g.player.r), '玩家始终位于可行走地面');
  // 向世界外冲
  step(g, 20, { moveX: 1, moveY: 0 });
  ok(g.canStand(g.player.x, g.player.y, g.player.r), '边界阻挡生效');
  ok(g.player.x < 5600 && g.player.y < 5400, '不会走出世界');
}

section('生物 AI 全量运行（60s × 5 区域）');
{
  for (const region of D.REGIONS.filter((r) => !r.safe)) {
    const g = newGame(21);
    g.player.petals = [];
    g.player.maxHp = 1e7;
    g.player.hp = 1e7;
    g.player.invuln = 1e9;
    g.player.x = region.rect.x + region.rect.w / 2;
    g.player.y = region.rect.y + region.rect.h / 2;
    // 强制唤醒该区域所有生物
    for (const c of g.creatures) {
      if (c.def.region === region.id) { c.speed = Math.max(c.speed, 50); }
    }
    let err = null;
    try { step(g, 60, { moveX: 0, moveY: 0 }); } catch (e) { err = e; }
    ok(!err, `${region.name} 60s AI 无异常${err ? '：' + err.message : ''}`);
  }
}

section('Boss 阶段');
{
  const g = newGame(23);
  const wb = g.creatures.find((c) => c.type === 'worldbloom');
  g.player.x = wb.x + 200; g.player.y = wb.y;
  g.player.invuln = 1e9;
  g.player.petals = [];
  g.update(1 / 60, {});
  wb.hp = wb.maxHp * 0.55;
  g.update(1 / 60, {});
  ok(wb.phase === 2, '世界之花 60% 进入 P2');
  ok(g.creatures.filter((c) => c.type === 'guard').length >= 4, 'P2 召唤花妖守卫');
  wb.hp = wb.maxHp * 0.15;
  g.update(1 / 60, {});
  ok(wb.phase === 3, '世界之花 20% 进入 P3');
  const dmgNormal = g.damageCreature(wb, 100, { rarity: 0, silent: true });
  ok(dmgNormal >= 190, 'P3 受到伤害 ×2');
  const frog = g.creatures.find((c) => c.type === 'giantfrog');
  frog.hp = frog.maxHp;
  for (let i = 0; i < 1200; i++) g.update(1 / 60, {});
  ok(true, '深潭巨蛙三连跳流程未崩溃');
  const queen = g.creatures.find((c) => c.type === 'queenbee');
  g.player.x = queen.x + 180; g.player.y = queen.y;
  queen.hp = queen.maxHp * 0.2;
  g.update(1 / 60, {});
  ok(queen.enraged, '蜂后 30% 以下进入狂暴');
}

section('存档往返');
{
  const g = newGame(29);
  g.grantPetal('p15', 4);
  g.player.level = 9;
  g.player.exp = 123;
  const data = JSON.parse(JSON.stringify(g.serialize()));
  const g2 = newGame(30);
  ok(g2.loadState(data), '读档成功');
  ok(g2.player.level === 9, '等级恢复');
  ok(g2.player.exp === 123, '经验恢复');
  ok(g2.player.petals.concat(g2.player.bag).some((p) => p.id === 'p15' && p.rarity === 4), '花瓣与稀有度恢复');
}

section('掉落概率方向性（幸运）');
{
  const g = newGame(31);
  const ant = D.CREATURE_BY_ID.ant;
  const p01 = D.PETAL_BY_ID.p01;
  g.player.luck = 0;
  let highLow = 0;
  for (let i = 0; i < 50000; i++) if (g.rollRarity(g.player, ant, p01) > 0) highLow++;
  g.player.luck = 300;
  let highHigh = 0;
  for (let i = 0; i < 50000; i++) if (g.rollRarity(g.player, ant, p01) > 0) highHigh++;
  ok(highHigh > highLow, `幸运提高高品质概率（${highLow} → ${highHigh}）`);
}

console.log(`\n结果：${passed} 通过，${failed} 失败`);
if (failed) process.exit(1);
