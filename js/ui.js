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
      help: document.getElementById('help'),
      mini: document.getElementById('minimap')
    };
    this.miniCtx = this.el.mini.getContext('2d');
    this.lastBanner = '';
    document.getElementById('btnCombine').onclick = () => g.combine();
    document.getElementById('btnBag').onclick = () => this.toggleBag();
    document.getElementById('btnHelp').onclick = () => this.el.help.classList.toggle('hidden');
    // 背包面板：点一下就能换装（事件委托，面板重绘后依然有效）
    this.el.baglist.onclick = ev => {
      const row = ev.target.closest('.bagrow');
      if (!row || !row.dataset.uid) return;
      const p = this.g.player;
      const ok = row.dataset.eq === '1'
        ? p.unequip(row.dataset.uid)
        : p.equipFromBag(row.dataset.uid);
      if (!ok) return;
      this._slotKey = '';
      this.renderBag();
      if (F.SFX) F.SFX.pickup();
    };
    addEventListener('keydown', e => {
      const k = e.key.toLowerCase();
      if (k === 'c') g.combine();
      if (k === 'b') this.toggleBag();
      if (k === 'p') { g.paused = !g.paused; this.banner(g.paused ? '已暂停' : '继续'); }
      if (k === 'm') this.banner(F.SFX.toggle() ? '音效开' : '音效关');
      if (k === 'escape') { this.el.bag.classList.add('hidden'); this.el.help.classList.add('hidden'); }
    });
  },

  toggleBag() {
    const el = this.el.bag;
    el.classList.toggle('hidden');
    if (!el.classList.contains('hidden')) this.renderBag();
  },

  renderBag() {
    const g = this.g, p = g.player;
    const items = [...p.petals.map(x => ({ ...x, eq: true })), ...p.inventory.map(x => ({ ...x, eq: false }))];
    this.el.bagcount.textContent = `${items.length} 片 · 槽位 ${p.petals.length}/${p.slots}`;
    const statOf = v => {
      if (v.dmg) return `伤害 ${Math.round(v.dmg * 10) / 10}`;
      if (v.armor) return `护甲 ${Math.round(v.armor * 100)}%`;
      if (v.regen) return `回血 ${v.regen}/s`;
      if (v.speed) return `速度 +${v.speed}`;
      return '';
    };
    const rows = items.map(it => {
      const def = F.petal(it.pid);
      const R = F.RARITY[it.rarity];
      const v = F.petalStats(it);
      const durPct = Math.round(100 * it.dur / it.maxDur);
      return `<div class="bagrow${it.eq ? ' eq' : ''}" data-uid="${it.uid}" data-eq="${it.eq ? 1 : 0}">
        <span class="dot" style="background:${R.c};box-shadow:0 0 8px ${R.c}66"></span>
        <span class="nm">${def.n}</span>
        <span class="rt" style="color:${R.c}">${R.cn}</span>
        <span class="st">${statOf(v)}</span>
        <span class="du">${it.eq ? durPct + '%' : '—'}</span>
        <span class="act">${it.eq ? '卸下' : '装备'}</span>
      </div>`;
    }).join('');
    this.el.baglist.innerHTML = (rows || '<div class="bagrow"><span class="nm">背包空空</span></div>')
      + '<div class="baghint">点击「装备」的花瓣即刻上阵；点击「卸下」收回背包</div>';
  },

  banner(text) {
    const b = this.el.banner;
    b.textContent = text;
    b.classList.add('show');
    clearTimeout(this._bt);
    this._bt = setTimeout(() => b.classList.remove('show'), 2400);
  },

  update(dt) {
    const g = this.g, p = g.player;
    if (!p) return;
    const e = this.el;

    e.lvl.textContent = p.level;
    const hpPct = Math.max(0, p.hp / p.maxHp);
    e.hpfill.style.transform = `scaleX(${hpPct})`;
    e.hptext.textContent = `${Math.max(0, Math.ceil(p.hp))} / ${p.maxHp}`;
    const expPct = Math.min(1, p.exp / p.expNeeded);
    e.expfill.style.transform = `scaleX(${expPct})`;
    e.reg.textContent = p.region ? p.region.n : '荒野';
    e.kills.textContent = g.kills;

    // 花瓣槽：结构只在集合变化时重建，耐久条每帧只改 transform（避免 60fps 重排整块 DOM）
    const key = p.petals.map(x => x.uid).join(',') + '|' + p.inventory.length + '|' + p.slots;
    if (key !== this._slotKey) {
      this._slotKey = key;
      let html = '';
      for (let i = 0; i < p.slots; i++) {
        const it = p.petals[i];
        if (it) {
          const col = F.RARITY[it.rarity].c;
          const legend = F.rIdx(it.rarity) >= 4 ? ' legend' : '';
          html += `<div class="slot${legend}">
              <span class="dot" style="background:${col};box-shadow:0 0 8px ${col}"></span>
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
    } else {
      e.death.classList.add('hidden');
    }

    // Boss 血条
    const bb = document.getElementById('bossbar');
    if (bb) {
      let boss = null;
      for (const m of g.mobs) {
        if (m.boss && !m.dead && g.cam.visible(m.x, m.y, 260)) { boss = m; break; }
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
      this.banner(g.eventMsg);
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

    for (const r of F.REGIONS) {
      ctx.fillStyle = r.safe ? 'rgba(90,200,120,.35)'
        : r.id === 'core' ? 'rgba(160,90,200,.32)'
        : r.id === 'desert' ? 'rgba(190,150,80,.28)'
        : r.id === 'wetland' ? 'rgba(70,150,180,.28)'
        : r.id === 'forest' ? 'rgba(60,120,90,.28)'
        : 'rgba(90,150,80,.28)';
      ctx.fillRect((r.x - ox) * sc, (r.y - oy) * sc, r.w * sc, r.h * sc);
    }
    // Boss
    for (const m of g.mobs) {
      if (!m.boss) continue;
      const bx = (m.x - ox) * sc, by = (m.y - oy) * sc;
      ctx.fillStyle = '#FF2B75';
      ctx.beginPath(); ctx.arc(bx, by, 4, 0, 6.28); ctx.fill();
      ctx.strokeStyle = 'rgba(255,43,117,.55)';
      ctx.beginPath(); ctx.arc(bx, by, 7, 0, 6.28); ctx.stroke();
    }
    // 生物点
    for (const m of g.mobs) {
      if (m.boss) continue;
      ctx.fillStyle = 'rgba(255,120,140,.5)';
      ctx.fillRect((m.x - ox) * sc - 1, (m.y - oy) * sc - 1, 2, 2);
    }
    // 玩家
    ctx.fillStyle = '#5ee7ff';
    ctx.beginPath();
    ctx.arc((p.x - ox) * sc, (p.y - oy) * sc, 3.2, 0, 6.28);
    ctx.fill();
    ctx.strokeStyle = 'rgba(94,231,255,.5)';
    ctx.beginPath();
    ctx.arc((p.x - ox) * sc, (p.y - oy) * sc, 6.5, 0, 6.28);
    ctx.stroke();
  }
};
