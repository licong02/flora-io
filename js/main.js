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

  function loop(now) {
    let dt = (now - last) / 1000;
    last = now;
    if (dt > 0.1) dt = 0.1;          // 防止切后台后大跳
    g.update(dt);

    // 渲染
    F.Render.clear(g);
    F.Render.world(g);
    F.Render.hazards(g);
    F.Render.pickups(g);
    F.Render.mobs(g);
    F.Render.projectiles(g);
    F.Render.player(g);
    g.particles.draw(g.ctx, g.cam);
    F.Render.sandOverlay(g);
    F.Render.vignette(g);
    g.floats.draw(g.ctx, g.cam);

    F.UI.update(dt);

    // 无键盘时的移动提示
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);

  // 暴露给调试
  window.__game = g;
})();
