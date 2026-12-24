/* =========================================================
   新手引导（参考 florr.io 的门控教程：一步一条件 + 世界内箭头）
   —— 6 步：移动 → 击杀 → 拾取 → 升级 → 天赋 → 合成
   —— 条件达成后「下一步」亮起，1 秒后自动前进；也可点「跳过引导」
   ========================================================= */
(() => {
  const KEY = 'floraTut.v1';
  const load = () => { try { return localStorage.getItem(KEY) === '1'; } catch (e) { return false; } };
  const save = () => { try { localStorage.setItem(KEY, '1'); } catch (e) {} };

  const T = F.Tutorial = {
    idx: 0,
    done: load(),
    ready: false,
    wait: 0,
    shown: -1,
    moved: 0,
    lx: null,
    ly: null,
    _box: null,

    steps: [
      {
        t: '移动',
        d: '用 <b>WASD / 方向键</b> 移动（手机在左半屏拖动）；也可以按住鼠标，花会朝光标方向走。先走两步。',
        ok: (g, s) => s.moved > 220,
      },
      {
        t: '击杀',
        d: '那些虫子是你的敌人。花会自己攻击最近的目标——把花挪过去，<b>撞死一只</b>。',
        ok: g => g.kills >= 1,
        at: g => T.nearest(g, g.mobs, 900),
      },
      {
        t: '拾取',
        d: '打死敌人会掉花瓣。走过去把它<b>捡起来</b>（5 秒内只有你能捡）。',
        ok: g => g.picked >= 1,
        at: g => T.nearest(g, g.pickups, 900),
      },
      {
        t: '升级',
        d: '地上的绿色小点是经验，走到身上才算进账。升到 <b>2 级</b>，就能拿到第 1 点天赋点。',
        ok: g => g.player.level >= 2,
        at: g => T.nearest(g, g.orbs, 900),
      },
      {
        t: '天赋',
        d: '每升 1 级送 1 点天赋点。按 <b>T</b>（或点底部那个红点）打开天赋面板，点「+」把它用掉。',
        ok: g => T.spent(g) >= 1,
      },
      {
        t: '合成',
        d: '凑齐 5 片同档花瓣，按 <b>C</b>（或点「合成」）合一次：成功率 60%，失败只损失 2 片。',
        ok: g => g.combined >= 1,
      },
    ],

    box() { if (!this._box) this._box = document.getElementById('tut'); return this._box; },

    spent(g) {
      const p = g.player; let n = 0;
      for (const k in (p.talents || {})) n += p.talents[k] || 0;
      return n;
    },

    nearest(g, arr, maxD) {
      if (!arr || !arr.length) return null;
      const p = g.player; let best = null, bd = maxD;
      for (const o of arr) {
        if (o.dead || (o.canPick && !o.canPick(p))) continue;
        const d = Math.hypot(o.x - p.x, o.y - p.y);
        if (d < bd) { bd = d; best = o; }
      }
      return best;
    },

    /* 当前步要指向的目标（render 里的箭头用） */
    target(g) {
      if (this.done) return null;
      const st = this.steps[this.idx];
      return st && st.at ? st.at(g) : null;
    },

    update(g, dt) {
      const p = g.player;
      if (!p) return;
      if (this.lx != null && !p.dead && !g.modalPause) {
        this.moved += Math.hypot(p.x - this.lx, p.y - this.ly);
      }
      this.lx = p.x; this.ly = p.y;
      const box = this.box();
      if (!box) return;
      if (this.done) { if (!box.classList.contains('hidden')) box.classList.add('hidden'); return; }
      if (box.classList.contains('hidden')) box.classList.remove('hidden');
      const st = this.steps[this.idx];
      if (!st) { this.finish(); return; }
      if (this.shown !== this.idx) {
        this.shown = this.idx;
        box.querySelector('#tutpt').textContent = (this.idx + 1) + ' / ' + this.steps.length;
        box.querySelector('#tuttext').innerHTML = st.d;
        const btn = box.querySelector('#tutnext');
        btn.disabled = true; btn.textContent = '下一步';
        this.ready = false; this.wait = 0;
      }
      if (!this.ready && st.ok(g, this)) {
        this.ready = true;
        const btn = box.querySelector('#tutnext');
        btn.disabled = false; btn.textContent = '继续';
      }
      if (this.ready) {
        this.wait += dt;
        if (this.wait > 1.0) this.next();
      }
    },

    next() {
      if (!this.ready || this.done) return;
      this.idx++; this.ready = false; this.wait = 0; this.shown = -1;
      if (this.idx >= this.steps.length) this.finish();
    },

    skip() { this.finish(); },

    finish() {
      this.done = true; save();
      const box = this.box();
      if (box) box.classList.add('hidden');
      if (F.UI && F.UI.banner) F.UI.banner('引导完成！按 ? 随时看操作说明', 'good');
    },
  };
})();
