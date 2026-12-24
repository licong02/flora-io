/* =========================================================
   花游 · Flora.io — UI 层
   ========================================================= */
window.F = window.F || {};

F.UI = {
  init(g) {
    this.g = g;
    this.el = {
      lvl: document.getElementById('lvl'),
      hpfill: document.getElementById('hpfill'),
      hptext: document.getElementById('hptext'),
      expfill: document.getElementById('expfill'),
      reg: document.getElementById('reg'),
      kills: document.getElementById('kills'),
      petals: document.getElementById('petals'),
      banner: document.getElementById('banner'),
      death: document.getElementById('death'),
      deathinfo: document.getElementById('deathinfo'),
      bag: document.getElementById('bag'),
      baglist: document.getElementById('baglist'),
      bagcount: document.getElementById('bagcount'),
      codex: document.getElementById('codex'),
      codexgrid: document.getElementById('codexgrid'),
      codexcount: document.getElementById('codexcount'),
      daily: document.getElementById('daily'),
      dailylist: document.getElementById('dailylist'),
      dailycount: document.getElementById('dailycount'),
      talent: document.getElementById('talent'),
      talentlist: document.getElementById('talentlist'),
      talentpts: document.getElementById('talentpts'),
      talentstats: document.getElementById('talentstats'),
      reserve: document.getElementById('reserve'),
      craft: document.getElementById('craft'),
      craftview: document.getElementById('craftview'),
      craftrate: document.getElementById('craftrate'),
      help: document.getElementById('help'),
      mini: document.getElementById('minimap')
    };
    this.miniCtx = this.el.mini.getContext('2d');
    this.lastBanner = '';
    document.getElementById('btnCombine').onclick = () => this.toggleCraft();
    document.getElementById('btnCombineAll').onclick = () => { g.combineAll(); if (!this.el.craft.classList.contains('hidden')) this.renderCraft(); };
    document.getElementById('craftOne').onclick = () => { g.combine(); this.renderCraft(); };
    document.getElementById('craftAll').onclick = () => { g.combineAll(); this.renderCraft(); };
    document.getElementById('talentReset').onclick = () => { if (g.resetTalents()) this.renderTalent(); };
    // 备用槽：点一下与主槽对调
    this.el.reserve.onclick = ev => {
      const rs = ev.target.closest('.rslot');
      if (!rs || rs.classList.contains('empty')) return;
      const i = +rs.dataset.i;
      if (g.player.swapReserve(i)) {
        this._slotKey = '';
        this.banner(`备用槽 ${i + 1} ↔ 主槽 ${i + 1}`);
        if (!this.el.bag.classList.contains('hidden')) this.renderBag();
      }
    };
    document.getElementById('btnBag').onclick = () => this.toggleBag();
    document.getElementById('btnCodex').onclick = () => this.toggleCodex();
    document.getElementById('btnDaily').onclick = () => this.toggleDaily();
    document.getElementById('btnTalent').onclick = () => this.toggleTalent();
    document.getElementById('btnHelp').onclick = () => this.el.help.classList.toggle('hidden');
    // 新手引导：下一步 / 跳过；红点徽标 → 天赋面板
    document.getElementById('tutnext').onclick = () => { if (F.Tutorial) F.Tutorial.next(); };
    document.getElementById('tutskip').onclick = () => { if (F.Tutorial) F.Tutorial.skip(); };
    document.getElementById('ptsbadge').onclick = () => this.toggleTalent();
    // 背包面板：点一下就能换装（事件委托，面板重绘后依然有效）
    this.el.baglist.onclick = ev => {
      const row = ev.target.closest('.bagrow');
      if (!row || !row.dataset.uid) return;
      const p = this.g.player;
      const uid = row.dataset.uid;
      // 「备用」小按钮：背包 ↔ 备用槽；备用槽的行点一下 = 取回背包
      if (ev.target.closest('.rsvbtn') || row.dataset.rsv === '1') {
        const okr = p.toggleReserve(uid);
        if (okr) { this._slotKey = ''; this.renderBag(); if (F.SFX) F.SFX.pickup(); }
        else this.banner('备用槽满了（5 格），先取回一片');
        return;
      }
      const ok = row.dataset.eq === '1'
        ? p.unequip(uid)
        : p.equipFromBag(uid);
      if (!ok) return;
      this._slotKey = '';
      this.renderBag();
      if (F.SFX) F.SFX.pickup();
    };
    this.el.petals.addEventListener('click', ev => {
      const slot = ev.target.closest('.slot');
      if (!slot) return;
      const idx = [...this.el.petals.children].indexOf(slot);
      const it = this.g.player.petals[idx];
      if (it) this.banner(this.petalTitle(it));
    });
    addEventListener('keydown', e => {
      // 在用户名/密码框里打字时不要触发 C/X/B/P/M 快捷键
      const tag = (e.target && e.target.tagName) || '';
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      const k = e.key.toLowerCase();
      if (k >= '1' && k <= '5') {
        const i = +k - 1;
        if (g.player.swapReserve(i)) {
          this._slotKey = '';
          this.banner(`备用槽 ${k} ↔ 主槽 ${k}`);
          if (!this.el.bag.classList.contains('hidden')) this.renderBag();
        }
        return;
      }
      if (k === 'c') { g.combine(); if (!this.el.craft.classList.contains('hidden')) this.renderCraft(); }
      if (k === 'x') g.combineAll();
      if (k === 'b') this.toggleBag();
      if (k === 'n') this.toggleCodex();
      if (k === 'k') this.toggleDaily();
      if (k === 't') this.toggleTalent();
      if (k === 'p') { g.paused = !g.paused; this.banner(g.paused ? '已暂停' : '继续'); }
      if (k === 'm') this.banner(F.SFX.toggle() ? '音效开' : '音效关');
      if (k === 'escape') {
        this.el.bag.classList.add('hidden');
        this.el.codex.classList.add('hidden');
        this.el.daily.classList.add('hidden');
        this.el.talent.classList.add('hidden');
        this.el.craft.classList.add('hidden');
        this.el.help.classList.add('hidden');
        document.getElementById('auth').classList.add('hidden');
      }
    });
    this.initAuth(g);
  },

  /* ---------- 账号 ---------- */
  initAuth(g) {
    this.authEl = document.getElementById('auth');
    this.authForm = document.getElementById('authForm');
    this.authAcc = document.getElementById('authAccount');
    this.authMode = 'login';
    this._saveT = 0;
    this._wasDead = false;

    document.querySelectorAll('.authtabs .tab').forEach(b => {
      b.onclick = () => {
        this.authMode = b.dataset.mode;
        document.querySelectorAll('.authtabs .tab').forEach(x => x.classList.toggle('on', x === b));
        document.getElementById('authPw2').classList.toggle('hidden', this.authMode !== 'register');
        document.getElementById('authGo').textContent = this.authMode === 'login' ? '登录' : '注册并开始';
        this.authMsg('');
      };
    });

    const submit = () => this.submitAuth();
    document.getElementById('authGo').onclick = submit;
    ['authName', 'authPw', 'authPw2'].forEach(id => {
      document.getElementById(id).onkeydown = e => { if (e.key === 'Enter') submit(); };
    });
    document.getElementById('authSkip').onclick = () => { this.authEl.classList.add('hidden'); this.maybeShowHelp(); };
    document.getElementById('authX').onclick = () => { this.authEl.classList.add('hidden'); this.maybeShowHelp(); };
    document.getElementById('userline').onclick = () => this.openAccount();
    document.getElementById('accSave').onclick = () => this.doSave(true);
    document.getElementById('accLogout').onclick = () => {
      this.doSave(false);
      F.Account.logout();
      location.reload();
    };
    // 迁移码：导出把账号+存档编成一段字符串，导入时写回本机
    const codeBox = document.getElementById('codeBox');
    const codeText = document.getElementById('codeText');
    const codeHint = document.getElementById('codeHint');

    document.getElementById('accExport').onclick = () => {
      const code = F.Account.exportCode();
      if (!code) { this.banner('先登录才能导出'); return; }
      codeText.value = code;
      codeText.readOnly = true;
      codeHint.textContent = '复制这段码存好（备忘录 / 微信收藏都行）。换设备时点「导入存档码」粘进来，账号和进度都会回来。';
      codeBox.classList.remove('hidden');
      codeText.focus(); codeText.select();
    };

    document.getElementById('accImport').onclick = () => {
      codeText.value = '';
      codeText.readOnly = false;
      codeHint.textContent = '把之前导出的存档码粘贴到这里，点「完成」。会覆盖本机同名账号。';
      codeBox.classList.remove('hidden');
      codeText.focus();
    };

    document.getElementById('codeCopy').onclick = async () => {
      const v = codeText.value;
      if (!v) return;
      try {
        await navigator.clipboard.writeText(v);
        this.banner('已复制到剪贴板');
      } catch (e) {
        codeText.focus(); codeText.select();
        try { document.execCommand('copy'); this.banner('已复制'); }
        catch (e2) { this.banner('复制失败，请手动选中复制'); }
      }
    };

    document.getElementById('codeOk').onclick = () => {
      if (codeText.readOnly) { codeBox.classList.add('hidden'); return; }
      const r = F.Account.importCode(codeText.value);
      if (!r.ok) { this.banner(r.msg); return; }
      this.banner((r.existed ? '已覆盖本机同名账号' : '导入成功') + '，正在重新载入…');
      setTimeout(() => location.reload(), 800);
    };

    document.getElementById('accWipe').onclick = () => {
      if (!confirm('删除这个账号的存档？当前等级和花瓣会全部丢失。')) return;
      F.Account.wipeSave();
      this.banner('存档已删除');
      this.openAccount();
    };

    addEventListener('beforeunload', () => {
      if (F.Account.current() && !F.Account._noSave) F.Account.save(this.g.collectSave());
    });

    this.refreshUser();
    if (F.Account.current()) {
      const save = F.Account.load();
      if (save && g.applySave(save)) this.banner(`欢迎回来，${F.Account.current()} · Lv.${save.level}`);
      // 有存档的老玩家不用再弹一次帮助
      try { localStorage.setItem('flora.helpSeen', '1'); } catch (e) {}
    } else {
      this.authEl.classList.remove('hidden');
    }
  },

  /* 第一次进游戏（本机没看过帮助）自动弹一次帮助面板，读完点「开始」即可 */
  maybeShowHelp() {
    try {
      if (localStorage.getItem('flora.helpSeen')) return;
      localStorage.setItem('flora.helpSeen', '1');
    } catch (e) { return; }
    this.el.help.classList.remove('hidden');
  },

  authMsg(t, ok) {
    const m = document.getElementById('authMsg');
    m.textContent = t || '';
    m.classList.toggle('ok', !!ok);
  },

  submitAuth() {
    const name = (document.getElementById('authName').value || '').trim();
    const pw = document.getElementById('authPw').value || '';
    const pw2 = document.getElementById('authPw2').value || '';
    this.authMsg('处理中…', true);
    const isReg = this.authMode === 'register';
    const p = isReg ? F.Account.register(name, pw, pw2) : F.Account.login(name, pw);
    p.then(r => {
      if (!r.ok) { this.authMsg(r.msg); return; }
      this.afterAuth(r.name);
    }).catch(() => this.authMsg('出错了，刷新页面再试'));
  },

  afterAuth(name) {
    const g = this.g;
    const save = F.Account.load();
    let loaded = false;
    if (save) loaded = g.applySave(save);
    this.refreshUser();
    this.authEl.classList.add('hidden');
    if (loaded) this.banner(`欢迎回来，${name} · Lv.${g.player.level}`);
    else {
      this.banner(`欢迎，${name}`);
      F.Account.save(g.collectSave());
    }
    this.setSaved(true);
    this._slotKey = '';
    this.maybeShowHelp();
  },

  refreshUser() {
    const name = F.Account.current();
    document.getElementById('uname').textContent = name || '未登录';
    const dot = document.getElementById('savedot');
    dot.className = name ? 'on' : '';
    dot.title = name ? '已登录，自动保存中' : '未登录，进度不会保存';
  },

  setSaved(ok) {
    const dot = document.getElementById('savedot');
    if (!F.Account.current()) { dot.className = ''; return; }
    dot.className = ok ? 'on' : 'off';
  },

  doSave(notify) {
    if (!F.Account.current()) {
      if (notify) this.banner('未登录，进度不会保存');
      return;
    }
    const ok = F.Account.save(this.g.collectSave());
    this.setSaved(ok);
    if (notify) this.banner(ok ? '已保存' : '保存失败（可能是存储空间满了）');
  },

  openAccount() {
    const name = F.Account.current();
    if (!name) {
      this.authForm.classList.remove('hidden');
      this.authAcc.classList.add('hidden');
    } else {
      this.authForm.classList.add('hidden');
      this.authAcc.classList.remove('hidden');
      document.getElementById('accName').textContent = name;
      const save = F.Account.load();
      document.getElementById('accMeta').textContent = save
        ? `Lv.${save.level} · ${save.kills} 击杀 · ${Math.floor((save.playtime || 0) / 60)} 分钟 · 上次保存 ${new Date(save.savedAt).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}`
        : '还没有存档';
    }
    this.authEl.classList.remove('hidden');
  },

  /* 花瓣槽提示：悬停看 title，点一下在横幅里看（手机也能用） */
  petalTitle(it) {
    const def = F.petal(it.pid), R = F.RARITY[it.rarity], v = F.petalStats(it);
    const bits = [];
    if (v.dmg) bits.push('伤害 ' + Math.round(v.dmg * 10) / 10);
    if (v.armor) bits.push('护甲 ' + Math.round(v.armor * 100) + '%');
    if (v.regen) bits.push('回血 ' + v.regen + '/s');
    if (v.speed) bits.push('速度 +' + Math.round(v.speed * 100) + '%');
    if (v.lifesteal) bits.push('吸血 ' + Math.round(v.lifesteal * 100) + '%');
    if (v.luck) bits.push('幸运 ' + v.luck);
    if (v.push) bits.push('击退 ' + v.push);
    return `${def.n} · ${R.cn}${bits.length ? ' · ' + bits.join(' · ') : ''}`;
  },

  toggleBag() {
    const el = this.el.bag;
    el.classList.toggle('hidden');
    if (!el.classList.contains('hidden')) this.renderBag();
  },

  renderBag() {
    const g = this.g, p = g.player;
    // 背包里按战力从高到低排：几十片的时候不用翻半天找能用的
    const bag = p.inventory.slice().sort((a, b) => p.score(b) - p.score(a));
    const rsv = (p.reserve || []).map((x, i) => x ? { ...x, rsv: true, ri: i } : null).filter(Boolean)
      .sort((a, b) => p.score(b) - p.score(a));
    const items = [...p.petals.map(x => ({ ...x, eq: true })), ...rsv, ...bag.map(x => ({ ...x, eq: false }))];
    this.el.bagcount.textContent = `${items.length} 片 · 槽位 ${p.petals.length}/${p.slots} · 备用 ${rsv.length}/5`;
    const statOf = v => {
      if (v.dmg) return `伤害 ${Math.round(v.dmg * 10) / 10}`;
      if (v.armor) return `护甲 ${Math.round(v.armor * 100)}%`;
      if (v.regen) return `回血 ${v.regen}/s`;
      if (v.speed) return `速度 ${v.speed > 0 ? '+' : ''}${Math.round(v.speed * 100)}%`;
      if (v.slow) return `减速 ${Math.round(v.slow * 100)}%`;
      if (v.push) return `击退 ${v.push}`;
      if (v.reflect) return `反伤 ${Math.round(v.reflect * 100)}%`;
      if (v.dodge) return `闪避 ${Math.round(v.dodge * 100)}%`;
      if (v.lifesteal) return `吸血 ${Math.round(v.lifesteal * 100)}%`;
      if (v.absorb) return `护盾 ${v.absorb}`;
      if (v.luck) return `幸运 +${v.luck}`;
      if (v.block) return `格挡 1 次`;
      if (v.vision) return `视野 +${Math.round(v.vision * 100)}%`;
      return '';
    };
    // 同名同档的重复片：在名字后面标个 ×N（florr 背包也是这么叠的）
    const dup = {};
    items.forEach(it => { const k = it.pid + '|' + it.rarity; dup[k] = (dup[k] || 0) + 1; });
    const shown = {};
    const rows = items.map(it => {
      const def = F.petal(it.pid);
      const R = F.RARITY[it.rarity];
      const v = F.petalStats(it);
      const durPct = Math.round(100 * it.dur / it.maxDur);
      const dk = it.pid + '|' + it.rarity;
      const cntTxt = dup[dk] > 1 && !shown[dk] ? `<span class="dup">×${dup[dk]}</span>` : '';
      shown[dk] = 1;
      const actExtra = (!it.eq && !it.rsv) ? `<span class="act rsvbtn">备用</span>` : '';
      return `<div class="bagrow${it.eq ? ' eq' : ''}${it.rsv ? ' rsv' : ''}" data-uid="${it.uid}" data-eq="${it.eq ? 1 : 0}" data-rsv="${it.rsv ? 1 : 0}" style="box-shadow:inset 3px 0 0 ${R.c}">`
        + `
        <span class="dot" style="background:${R.c};box-shadow:0 0 8px ${R.c}66"></span>
        <span class="nm">${def.n}${cntTxt}${it.rsv ? `<em class="rtag">备用${it.ri + 1}</em>` : ''}</span>
        <span class="rt" style="color:${R.c}">${R.cn}</span>
        <span class="st">${statOf(v)}</span>
        <span class="du">${it.eq || it.rsv ? durPct + '%' : '—'}</span>
        ${actExtra}
        <span class="act">${it.eq ? '卸下' : it.rsv ? '取回' : '装备'}</span>
      </div>`;
    }).join('');
    this.el.baglist.innerHTML = (rows || '<div class="bagrow"><span class="nm">背包空空</span></div>')
      + '<div class="baghint">点击「装备」的花瓣即刻上阵；点击「卸下」收回背包</div>';
  },

  toggleCodex() {
    const el = this.el.codex;
    el.classList.toggle('hidden');
    if (!el.classList.contains('hidden')) this.renderCodex();
  },

  /* 怪物图鉴：每格一个小画布，用世界里的同一套画法把生物画成 48px 图标 */
  renderCodex() {
    const g = this.g, codex = g.codex || {};
    const seen = F.MOBS.filter(d => (codex[d.id] || 0) > 0).length;
    this.el.codexcount.textContent = `已发现 ${seen} / ${F.MOBS.length}`;
    this.el.codexgrid.innerHTML = F.MOBS.map(d => {
      const n = codex[d.id] || 0;
      const reg = F.REGIONS.find(r => r.id === d.reg);
      return `<div class="cximg${n ? '' : ' unk'}" data-mid="${d.id}">
        <canvas width="48" height="48"></canvas>
        <span class="nm">${n ? d.n : '？？？'}</span>
        <span class="ct">${n ? '×' + n : '未发现'}</span>
        <span class="rg">${reg ? reg.n : ''}${d.boss ? ' · Boss' : ''}</span>
      </div>`;
    }).join('');
    for (const cell of this.el.codexgrid.querySelectorAll('.cximg')) {
      const id = cell.dataset.mid;
      const n = codex[id] || 0;
      const c = cell.querySelector('canvas').getContext('2d');
      const look = F.MOB_LOOK[id] || { c: '#8a93a3', c2: '#3a404c', s: 'round' };
      c.clearRect(0, 0, 48, 48);
      if (n) {
        c.save();
        c.translate(24, 27);
        c.fillStyle = look.c;
        F.Render.shape(c, look.s, 15, { id, hop: 0, state: 'idle', stateT: 0, phase: 1, legs: 0, segments: [] }, look);
        c.restore();
      } else {
        c.fillStyle = 'rgba(120,135,160,0.22)';
        c.beginPath(); c.ellipse(24, 27, 15, 13, 0, 0, 6.28); c.fill();
        c.fillStyle = 'rgba(160,175,200,0.5)';
        c.font = '700 18px -apple-system,"PingFang SC",sans-serif';
        c.textAlign = 'center';
        c.fillText('?', 24, 33);
      }
    }
  },

  toggleDaily() {
    const el = this.el.daily;
    el.classList.toggle('hidden');
    if (!el.classList.contains('hidden')) this.renderDaily();
  },

  renderDaily() {
    const g = this.g;
    const d = g.ensureDaily();
    const doneN = d.quests.filter(q => q.claimed).length;
    this.el.dailycount.textContent = `已完成 ${doneN} / ${d.quests.length}`;
    this.el.dailylist.innerHTML = d.quests.map((q, i) => {
      const pct = Math.min(1, q.prog / q.goal);
      const right = q.claimed ? '<span class="dok">已领取</span>'
        : q.done ? `<button class="claim" data-i="${i}">领取</button>`
        : `<span class="dnum">${q.prog}/${q.goal}</span>`;
      return `<div class="drow${q.claimed ? ' done' : ''}${q.done && !q.claimed ? ' ready' : ''}">
        <div class="dtop"><b>${q.title}</b><span class="ddesc">${q.desc}</span>${right}</div>
        <div class="dbar"><i style="transform:scaleX(${pct.toFixed(3)})"></i></div>
      </div>`;
    }).join('');
    this.el.dailylist.querySelectorAll('button.claim').forEach(b => {
      b.onclick = () => {
        const r = g.claimQuest(+b.dataset.i);
        if (r) this.renderDaily();
      };
    });
  },

  /* ---------- 合成面板（摆出 5 片 + 成功率 + 背包网格） ---------- */
  toggleCraft() {
    const el = this.el.craft;
    el.classList.toggle('hidden');
    if (!el.classList.contains('hidden')) this.renderCraft();
  },

  renderCraft() {
    const p = this.g.player;
    const all = [...p.petals, ...p.inventory].filter(x => F.rIdx(x.rarity) < 10);
    const byR = {};
    for (const x of all) (byR[x.rarity] = byR[x.rarity] || []).push(x);
    let pick = null;
    for (const r of F.RARITY_ORDER) {
      if (byR[r] && byR[r].length >= 5) { pick = { r, list: byR[r].slice(0, 5), n: byR[r].length }; break; }
    }
    this.el.craftrate.textContent = pick ? `成功率 60% · 失败损失 2 片` : '还凑不出 5 片同档';
    let head = '';
    if (pick) {
      const R = F.RARITY[pick.r], d0 = F.petal(pick.list[0].pid);
      const ni = Math.min(F.RARITY_ORDER.length - 1, F.rIdx(pick.r) + 1);
      const NR = F.RARITY[F.RARITY_ORDER[ni]];
      const slots = pick.list.map(it => `<div class="cslot" style="border-color:${R.c}66">`
        + `<span class="dot ty-${F.petal(it.pid).t}" style="background:${R.c};--c:${R.c}"></span>`
        + `<span class="cn">${F.petal(it.pid).n}</span></div>`).join('');
      head = `<div class="c5">${slots}<div class="carrow">→</div>`
        + `<div class="cslot next" style="border-color:${NR.c}88"><span class="dot ty-${d0.t}" style="background:${NR.c};--c:${NR.c}"></span>`
        + `<span class="cn" style="color:${NR.c}">${NR.cn}</span></div></div>`
        + `<div class="cnote">${R.cn} ${d0.n} × 5（现有 ${pick.n} 片同档）</div>`;
    } else {
      head = `<div class="cempty">没有能凑满 5 片的同档花瓣</div>`;
    }
    // 背包网格：按 (种类+档位) 叠起来
    const groups = {};
    for (const x of all) {
      const k = x.pid + '|' + x.rarity;
      if (!groups[k]) groups[k] = { pid: x.pid, rarity: x.rarity, n: 0, eq: 0 };
      groups[k].n++;
      if (x.eq) groups[k].eq++;
    }
    const tiles = Object.values(groups).sort((a, b) => F.rIdx(b.rarity) - F.rIdx(a.rarity) || b.n - a.n);
    const grid = tiles.map(t => {
      const R = F.RARITY[t.rarity], d = F.petal(t.pid);
      return `<div class="ctile" style="border-left-color:${R.c}">`
        + `<span class="dot ty-${d.t}" style="background:${R.c};--c:${R.c}"></span>`
        + `<span class="tn">${d.n}</span><span class="tc">×${t.n}</span>`
        + (pick && t.rarity === pick.r && t.n >= 5 ? '<i class="cpick">将消耗</i>' : '')
        + `</div>`;
    }).join('');
    this.el.craftview.innerHTML = head + `<div class="cgrid">${grid || '<div class="cempty">背包是空的</div>'}</div>`;
  },

  toggleTalent() {
    const el = this.el.talent;
    el.classList.toggle('hidden');
    if (!el.classList.contains('hidden')) this.renderTalent();
  },

  renderTalent() {
    const p = this.g.player;
    const pts = p.talentPts || 0;
    this.el.talentpts.textContent = `可用天赋点 ${pts}`;
    const st = p.s || {};
    this.el.talentstats.innerHTML =
      `<span>伤害 <b>×${(st.dmgMult || 1).toFixed(2)}</b></span>`
      + `<span>生命 <b>${p.maxHp}</b></span>`
      + `<span>移速 <b>${Math.round(st.speed || 0)}</b></span>`
      + `<span>减伤 <b>${Math.round((st.armor || 0) * 100)}%</b></span>`
      + `<span>暴击 <b>${((st.crit || 0) * 100).toFixed(1)}%</b></span>`
      + `<span>幸运 <b>${Math.round(st.luck || 0)}</b></span>`
      + `<span>经验 <b>×${(st.expMult || 1).toFixed(2)}</b></span>`;
    this.el.talentlist.innerHTML = F.TALENTS.map(t => {
      const lv = (p.talents && p.talents[t.id]) || 0;
      const capped = lv >= t.max;
      const can = pts > 0 && !capped;
      let dots = '';
      for (let i = 0; i < t.max; i++) dots += `<i class="${i < lv ? 'on' : ''}"></i>`;
      return `<div class="trow${can ? '' : ' dim'}">
        <div class="ttop">
          <b>${t.n}</b><span class="tlv">${lv}/${t.max}</span>
          <button class="tadd" data-id="${t.id}" ${can ? '' : 'disabled'}>+</button>
        </div>
        <div class="tbar">${dots}</div>
        <div class="tdesc">${t.d}</div>
      </div>`;
    }).join('');
    this.el.talentlist.querySelectorAll('button.tadd').forEach(b => {
      b.onclick = () => { if (this.g.spendTalent(b.dataset.id)) this.renderTalent(); };
    });
  },

  banner(text, type) {
    const b = this.el.banner;
    b.textContent = text;
    b.classList.remove('good', 'warn', 'danger');
    if (type) b.classList.add(type);
    b.classList.add('show');
    clearTimeout(this._bt);
    this._bt = setTimeout(() => b.classList.remove('show'), type === 'danger' ? 3200 : 2400);
  },

  update(dt) {
    const g = this.g, p = g.player;
    if (!p) return;
    const e = this.el;

    // 打开背包/帮助/账号面板（以及死亡倒计时）时暂停世界：单机游戏，
    // 别让玩家低头换装那几秒被野怪打死（实测打开背包 2 秒就掉过 20 血）
    g.modalPause = ['bag', 'help', 'auth', 'codex', 'daily', 'talent', 'craft'].some(id => {
      const el = document.getElementById(id);
      return el && !el.classList.contains('hidden');
    });

    // 「合成」按钮提示：凑够 5 片同档就发光（每 0.25s 算一次，别每帧遍历背包）
    this._readyT = (this._readyT || 0) + dt;
    if (this._readyT >= 0.25) {
      this._readyT = 0;
      const cnt = {};
      for (const it of p.petals) if (F.rIdx(it.rarity) < 10) cnt[it.rarity] = (cnt[it.rarity] || 0) + 1;
      for (const it of p.inventory) if (F.rIdx(it.rarity) < 10) cnt[it.rarity] = (cnt[it.rarity] || 0) + 1;
      let can = false;
      for (const k in cnt) if (cnt[k] >= 5) { can = true; break; }
      if (!this._bC) { this._bC = document.getElementById('btnCombine'); this._bCA = document.getElementById('btnCombineAll'); }
      if (this._bC) this._bC.classList.toggle('ready', can);
      if (this._bCA) this._bCA.classList.toggle('ready', can);
      if (!this._bT) this._bT = document.getElementById('btnTalent');
      if (this._bT) this._bT.classList.toggle('ready', p.talentPts > 0);
    }

    // 自动存档：每 8 秒一次，死亡瞬间补存一次
    if (F.Account.current()) {
      this._saveT = (this._saveT || 0) + dt;
      if (this._saveT > 8 && !F.Account._noSave) { this._saveT = 0; this.doSave(false); }
      if (p.dead && !this._wasDead) { this._wasDead = true; this.doSave(false); }
      if (!p.dead) this._wasDead = false;
    }

    e.lvl.textContent = p.level;
    const expPctAll = Math.min(1, p.exp / p.expNeeded);
    e.lvl.style.setProperty('--exp', Math.round(expPctAll * 100));
    const hpPct = Math.max(0, p.hp / p.maxHp);
    e.hpfill.style.transform = `scaleX(${hpPct})`;
    if (!this._hpBar) this._hpBar = document.querySelector('.bar.hp');
    if (this._hpBar) {
      const st = hpPct < 0.25 ? 'low' : hpPct < 0.5 ? 'mid' : '';
      if (this._hpCls !== st) {
        this._hpCls = st;
        this._hpBar.classList.remove('low', 'mid');
        if (st) this._hpBar.classList.add(st);
      }
    }
    e.hptext.textContent = `${Math.max(0, Math.ceil(p.hp))} / ${p.maxHp}`;
    const expPct = Math.min(1, p.exp / p.expNeeded);
    e.expfill.style.transform = `scaleX(${expPct})`;
    const reg = p.region;
    if (reg) {
      // 走进远高于自身等级的区域时，在右上角标出推荐等级（红字提醒）
      const danger = !reg.safe && reg.lv && p.level < reg.lv[0];
      e.reg.textContent = danger ? `${reg.n} · 推荐 Lv.${reg.lv[0]}+` : reg.n;
      e.reg.style.color = danger ? '#ff9fb3' : '';
    } else {
      e.reg.textContent = '荒野';
      e.reg.style.color = '';
    }
    e.kills.textContent = g.kills;

    // 天赋点角标（红圈数字，点它开面板）
    if (!this._ptsB) { this._ptsB = document.getElementById('ptsbadge'); this._ptsN = document.getElementById('ptsnum'); }
    if (this._ptsB) {
      const show = p.talentPts > 0;
      if (this._ptsShow !== show) { this._ptsShow = show; this._ptsB.classList.toggle('hidden', !show); }
      if (show && this._ptsN.textContent !== String(p.talentPts)) this._ptsN.textContent = p.talentPts;
    }
    // 新手引导推进（在 UI.update 里跑：面板暂停时也要能推进条件）
    if (F.Tutorial) F.Tutorial.update(g, dt);

    // 花瓣槽：结构只在集合变化时重建，耐久条每帧只改 transform（避免 60fps 重排整块 DOM）
    const key = p.petals.map(x => x.uid).join(',') + '|' + p.inventory.length + '|' + p.slots
      + '|' + (p.reserve || []).map(x => x ? x.uid : '-').join(',');
    if (key !== this._slotKey) {
      this._slotKey = key;
      let html = '';
      for (let i = 0; i < p.slots; i++) {
        const it = p.petals[i];
        if (it) {
          const col = F.RARITY[it.rarity].c;
          const legend = F.rIdx(it.rarity) >= 4 ? ' legend' : '';
          const def = F.petal(it.pid);
          html += `<div class="slot${legend}" title="${this.petalTitle(it)}">
              <span class="dot ty-${def.t}" style="background:${col};--c:${col};box-shadow:0 0 8px ${col}"></span>
              <i class="dur"></i></div>`;
        } else {
          html += `<div class="slot empty"></div>`;
        }
      }
      if (p.inventory.length) {
        html += `<div class="slot"><span class="dot" style="background:#6b7a94"></span>
          <span class="cnt">+${p.inventory.length}</span></div>`;
      }
      e.petals.innerHTML = html;
      this._durEls = [...e.petals.querySelectorAll('.dur')];
      this._dotEls = [...e.petals.querySelectorAll('.slot .dot')];
      // 备用槽 5 格（数字键 1-5）
      let rhtml = '';
      for (let i = 0; i < 5; i++) {
        const it = (p.reserve || [])[i];
        if (it) {
          const col = F.RARITY[it.rarity].c, def = F.petal(it.pid);
          rhtml += `<div class="rslot" data-i="${i}" title="${this.petalTitle(it)} · 按 ${i + 1} 与主槽对调">`
            + `<span class="k">${i + 1}</span><span class="dot ty-${def.t}" style="background:${col};--c:${col};box-shadow:0 0 6px ${col}"></span></div>`;
        } else {
          rhtml += `<div class="rslot empty"><span class="k">${i + 1}</span></div>`;
        }
      }
      e.reserve.innerHTML = rhtml;
    }
    // 每帧刷新耐久条
    const durs = this._durEls || [];
    const dots = this._dotEls || [];
    for (let i = 0; i < durs.length; i++) {
      const it = p.petals[i];
      if (!it) continue;
      const recharging = it.recharge > 0;
      const dr = recharging ? 0 : Math.max(0, it.dur) / Math.max(1, it.maxDur);
      durs[i].style.transform = `scaleX(${dr})`;
      durs[i].style.background = dr > 0.5 ? '#7EEF6D' : dr > 0.25 ? '#FFE65D' : '#DE1F1F';
      if (dots[i]) dots[i].style.opacity = recharging ? 0.22 : 1;
    }

    // 死亡
    if (p.dead) {
      e.death.classList.remove('hidden');
      const left = Math.max(0, p.respawnAt - g.t);
      e.deathinfo.textContent = `${left.toFixed(1)} 秒后在花之村庄复活`;
      const sub = document.getElementById('deathsub');
      if (sub) sub.textContent = g.lastDeath
        ? `掉落 ${g.lastDeath.drop} 片花瓣在倒下的地方 · 当前 ${g.kills} 击杀`
        : '';
    } else {
      e.death.classList.add('hidden');
    }

    // Boss 血条
    const bb = document.getElementById('bossbar');
    if (bb) {
      let boss = null;
      for (const m of g.mobs) {
        // 血条只在「打起来了 / 就在附近」时出现：远远看见就挂一条满血条没意义
        if (m.boss && !m.dead && g.cam.visible(m.x, m.y, 260)
            && (m.aggro || m.hp < m.maxHp || F.Util.dist(m.x, m.y, p.x, p.y) < 320)) { boss = m; break; }
      }
      if (boss) {
        bb.classList.add('show');
        const ratio = Math.max(0, boss.hp / boss.maxHp);
        bb.querySelector('.bn').textContent = `${boss.name}  ${Math.round(boss.hp)}/${boss.maxHp}`;
        const fill = bb.querySelector('.fill');
        fill.style.transform = `scaleX(${ratio})`;
        fill.style.background = ratio > 0.5 ? 'linear-gradient(90deg,#DE1F1F,#FF2B75)'
          : ratio > 0.2 ? 'linear-gradient(90deg,#DE1F1F,#FFE65D)'
          : 'linear-gradient(90deg,#FF2B75,#2BFFA3)';
      } else {
        bb.classList.remove('show');
      }
    }

    if (g.eventT > 0 && g.eventMsg && g.eventMsg !== this.lastBanner) {
      this.lastBanner = g.eventMsg;
      this.banner(g.eventMsg, g.eventType);
    }
    if (g.eventT <= 0) this.lastBanner = '';

    this.drawMinimap();
  },

  drawMinimap() {
    const g = this.g, p = g.player, ctx = this.miniCtx;
    const S = this.el.mini.width;
    const W = 4000, Hh = 3200, ox = -1500, oy = -1500;
    ctx.clearRect(0, 0, S, S);
    const sc = S / Math.max(W, Hh);
    ctx.fillStyle = 'rgba(7,11,10,0.9)';
    ctx.fillRect(0, 0, S, S);

    for (const r of F.REGIONS) {
      ctx.fillStyle = r.safe ? 'rgba(90,200,120,.35)'
        : r.id === 'core' ? 'rgba(160,90,200,.32)'
        : r.id === 'desert' ? 'rgba(190,150,80,.28)'
        : r.id === 'wetland' ? 'rgba(70,150,180,.28)'
        : r.id === 'forest' ? 'rgba(60,120,90,.28)'
        : 'rgba(90,150,80,.28)';
      ctx.fillRect((r.x - ox) * sc, (r.y - oy) * sc, r.w * sc, r.h * sc);
      ctx.strokeStyle = 'rgba(255,255,255,.10)';
      ctx.lineWidth = 1;
      ctx.strokeRect((r.x - ox) * sc, (r.y - oy) * sc, r.w * sc, r.h * sc);
    }
    // 当前视野框
    const hw = g.W / 2 / g.cam.zoom, hh2 = g.H / 2 / g.cam.zoom;
    ctx.strokeStyle = 'rgba(255,255,255,.55)';
    ctx.lineWidth = 1;
    ctx.strokeRect((g.cam.x - hw - ox) * sc, (g.cam.y - hh2 - oy) * sc, hw * 2 * sc, hh2 * 2 * sc);

    // Boss（呼吸圈）
    const pulse = 0.5 + 0.5 * Math.sin(g.t * 3.2);
    for (const m of g.mobs) {
      if (!m.boss) continue;
      const bx = (m.x - ox) * sc, by = (m.y - oy) * sc;
      ctx.fillStyle = '#FF2B75';
      ctx.beginPath(); ctx.arc(bx, by, 3.6, 0, 6.28); ctx.fill();
      ctx.strokeStyle = `rgba(255,43,117,${(0.25 + 0.4 * pulse).toFixed(3)})`;
      ctx.beginPath(); ctx.arc(bx, by, 6.5 + pulse * 2, 0, 6.28); ctx.stroke();
    }
    // 生物点
    for (const m of g.mobs) {
      if (m.boss) continue;
      ctx.fillStyle = 'rgba(255,120,140,.5)';
      ctx.fillRect((m.x - ox) * sc - 1, (m.y - oy) * sc - 1, 2, 2);
    }
    // 玩家 + 扩散圈
    const px = (p.x - ox) * sc, py = (p.y - oy) * sc;
    ctx.fillStyle = '#5ee7ff';
    ctx.beginPath();
    ctx.arc(px, py, 3.2, 0, 6.28);
    ctx.fill();
    const ph = (g.t % 1.6) / 1.6;
    ctx.strokeStyle = `rgba(94,231,255,${(0.75 * (1 - ph)).toFixed(3)})`;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(px, py, 3.2 + ph * 9, 0, 6.28);
    ctx.stroke();
  }
};
