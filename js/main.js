/* =========================================================
   花游 · Flora.io — 入口
   ========================================================= */
(() => {
  const canvas = document.getElementById('c');
  F.SFX.init();
  const g = new F.Game(canvas);
  g.reset();
  F.UI.init(g);

  addEventListener('resize', () => { g.resize(); });

  let last = performance.now();
  let acc = 0;
  const STEP = 1 / 60;

  function loop(now) {
    let dt = (now - last) / 1000;
    last = now;
    if (dt > 0.25) dt = 0.25;        // 切后台回来不要一次补太多
    // 固定步长推进：帧率抖动不会让生物位移忽大忽小（视觉抖动的主因之一）
    acc += dt;
    let guard = 0;
    while (acc >= STEP && guard++ < 6) {
      g.update(STEP);
      acc -= STEP;
    }

    // 渲染
    F.Render.clear(g);
    F.Render.world(g);
    F.Render.voidWall(g);
    F.Render.decor(g);
    F.Render.pollen(g);
    F.Render.hazards(g);
    F.Render.pickups(g);
    F.Render.orbs(g);
    F.Render.mobs(g);
    F.Render.projectiles(g);
    F.Render.rings(g);
    F.Render.player(g);
    F.Render.tutArrow(g);
    g.particles.draw(g.ctx, g.cam);
    F.Render.nightOverlay(g);
    F.Render.sandOverlay(g);
    F.Render.grade(g);
    F.Render.vignette(g);
    F.Render.lowHp(g);
    F.Render.joystick(g);
    g.floats.draw(g.ctx, g.cam);

    F.UI.update(dt);

    // 无键盘时的移动提示
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);

  // 暴露给调试
  window.__game = g;
})();
