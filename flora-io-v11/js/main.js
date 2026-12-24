/* =========================================================================
 * 《花游 · Flora.io》 启动 / 输入 / HUD / 音效 / 存档
 * ========================================================================= */
(function () {
  'use strict';
  const D = window.DATA;
  const F = window.Flora;
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => Array.from(document.querySelectorAll(s));
  const SAVE_KEY = 'flora_io_save_v1';

  const canvas = $('#game');
  const minimap = $('#minimap');
  const panelEl = $('#panel');
  const panelBody = $('#panelBody');
  const deathOverlay = $('#deathOverlay');
  const startOverlay = $('#startOverlay');

  let game, renderer;
  let started = false;
  let panelOpen = false;
  let currentTab = 'bag';
  let last = performance.now();
  let saveTimer = 0;
  let lastHud = 0;
  let lastLogLen = -1;
  let dockSig = '';
  let panelSig = '';
  let regionSig = '';
  let buffSig = '';
  let journeySig = '';
  let eventSig = '';
  let codexBuilt = false;
  const GOD = /[?&]god=1/.test(location.search);
  let codexHTML = '';
  let selectedSlot = 0;
  let includeEquipped = false;
  let lastBagLen = 0;
  const tips = { firstPickup: false, bagFull: false, death: false };

  const input = { moveX: 0, moveY: 0 };
  const keys = new Set();
  const mouse = { x: window.innerWidth / 2, y: window.innerHeight / 2, down: false };
  const touch = { active: false, id: null, ox: 0, oy: 0, x: 0, y: 0 };

  /* --------------------------------- 音效 --------------------------------- */
  const Sound = {
    ctx: null, master: null, muted: false,
    init() {
      if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.32;
      this.master.connect(this.ctx.destination);
    },
    tone(freq, dur, type = 'sine', vol = 0.06, slideTo = null) {
      if (!this.ctx || this.muted) return;
      const t = this.ctx.currentTime;
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = type;
      o.frequency.setValueAtTime(freq, t);
      if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t + dur);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(this.master);
      o.start(t); o.stop(t + dur + 0.03);
    },
    play(name) {
      if (!this.ctx || this.muted) return;
      switch (name) {
        case 'hit': this.tone(200, 0.05, 'square', 0.035, 130); break;
        case 'hitBoss': this.tone(150, 0.07, 'square', 0.04, 90); break;
        case 'crit': this.tone(620, 0.09, 'triangle', 0.05, 320); break;
        case 'hurt': this.tone(120, 0.16, 'sawtooth', 0.06, 55); break;
        case 'pickup': this.tone(660, 0.1, 'sine', 0.05, 990); break;
        case 'kill': this.tone(300, 0.1, 'triangle', 0.045, 150); break;
        case 'shoot': this.tone(760, 0.04, 'sine', 0.02, 520); break;
        case 'levelup': [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => this.tone(f, 0.22, 'sine', 0.05), i * 90)); break;
        case 'combine': [440, 554, 659].forEach((f, i) => setTimeout(() => this.tone(f, 0.25, 'triangle', 0.05), i * 80)); break;
        case 'fail': this.tone(220, 0.22, 'sawtooth', 0.045, 120); break;
        case 'block': this.tone(880, 0.08, 'sine', 0.045, 1200); break;
        case 'boom': this.tone(90, 0.24, 'sawtooth', 0.06, 40); break;
        case 'death': this.tone(240, 0.7, 'sine', 0.07, 60); break;
        case 'respawn': [392, 523, 659].forEach((f, i) => setTimeout(() => this.tone(f, 0.3, 'sine', 0.045), i * 110)); break;
        case 'warn': this.tone(440, 0.18, 'square', 0.03, 330); break;
        case 'break': this.tone(160, 0.2, 'sawtooth', 0.05, 70); break;
        case 'bossDown': [262, 330, 392, 523].forEach((f, i) => setTimeout(() => this.tone(f, 0.4, 'triangle', 0.055), i * 120)); break;
        case 'laststand': this.tone(880, 0.5, 'sine', 0.05, 440); break;
        case 'nova': this.tone(520, 0.18, 'triangle', 0.04, 260); break;
        case 'event': [392, 523, 659, 784].forEach((f, i) => setTimeout(() => this.tone(f, 0.3, 'triangle', 0.04), i * 90)); break;
        case 'eventEnd': [659, 523, 392].forEach((f, i) => setTimeout(() => this.tone(f, 0.28, 'sine', 0.035), i * 100)); break;
        default: break;
      }
    },
  };

  /* -------------------------------- 初始化 -------------------------------- */
  window.addEventListener('error', (e) => {
    const box = document.getElementById('errlog') || (() => {
      const d = document.createElement('div');
      d.id = 'errlog';
      d.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:9999;color:#ff8a8a;font:11px monospace;white-space:pre-wrap;max-width:90vw;pointer-events:none';
      document.body.appendChild(d);
      return d;
    })();
    box.textContent += 'ERROR: ' + (e.message || e.error) + ' @ ' + (e.filename || '') + ':' + (e.lineno || '') + '\n';
  });
  window.addEventListener('unhandledrejection', (e) => {
    const box = document.getElementById('errlog');
    if (box) box.textContent += 'REJECT: ' + (e.reason && e.reason.message || e.reason) + '\n';
  });

  function boot() {
    const saved = loadSave();
    game = new F.Game(saved ? { seed: saved.seed } : {});
    if (saved) {
      try { game.loadState(saved); } catch (e) { console.warn('存档损坏，已重置', e); }
    }
    const posMatch = location.search.match(/pos=([0-9.]+),([0-9.]+)/);
    if (posMatch) { game.player.x = Number(posMatch[1]); game.player.y = Number(posMatch[2]); game.regionId = (game.regionAt(game.player.x, game.player.y) || {}).id || 'village'; }
    game.selectedSlot = 0;
    renderer = new window.FloraRenderer(canvas, game, minimap);
    bindEvents();
    setStartControls();
    syncDock(true);
    updateHud(true);
    if (saved) {
      $('#startNote').textContent = `已载入上次的旅程 · Lv.${game.player.level} · ${game.player.kills} 次击杀`;
    }
    window.__flora = {
      get game() { return game; },
      get renderer() { return renderer; },
      get started() { return started; },
      get panelOpen() { return panelOpen; },
      get selectedSlot() { return selectedSlot; },
      startGame, togglePanel, setTab, showToast, save, selectSlot, cycleSlot, autoBest, clampSlot,
      refresh: () => { refreshPanel(true); syncDock(true); updateHud(true); },
      triggerEvent: (kind, region) => {
        if (kind === 'storm') return game.startStorm(region);
        if (kind === 'migration') return game.startMigration(region);
        if (kind === 'rainbow') {
          return game.spawnCreature('ladybug', game.player.x + 46, game.player.y, { rainbow: true });
        }
        return null;
      },
    };
    requestAnimationFrame(loop);
    if (/[?&]start=1/.test(location.search)) setTimeout(startGame, 120);
    if (/[?&]panel=1/.test(location.search)) setTimeout(() => togglePanel(true, 'bag'), 200);
  }

  /* -------------------------------- 主循环 -------------------------------- */
  function loop(now) {
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    if (started && !panelOpen && !document.hidden) {
      updateInput();
      if (GOD) { game.player.invuln = 999; game.player.hp = game.player.maxHp; }
      game.update(dt, input);
      consumeEvents();
      saveTimer += dt;
      if (saveTimer > 8) { saveTimer = 0; save(); }
    }
    renderer.render(dt);
    if (now - lastHud > 60) {
      lastHud = now;
      updateHud();
    }
    updateDeathOverlay();
    requestAnimationFrame(loop);
  }

  /* --------------------------------- 输入 --------------------------------- */
  function updateInput() {
    let mx = 0, my = 0;
    if (keys.has('a') || keys.has('arrowleft')) mx -= 1;
    if (keys.has('d') || keys.has('arrowright')) mx += 1;
    if (keys.has('w') || keys.has('arrowup')) my -= 1;
    if (keys.has('s') || keys.has('arrowdown')) my += 1;
    if (touch.active) {
      mx = touch.x; my = touch.y;
    } else if (mouse.down && !game.player.dead) {
      const w = renderer.screenToWorld(mouse.x, mouse.y);
      const dx = w.x - game.player.x, dy = w.y - game.player.y;
      const l = Math.hypot(dx, dy);
      if (l > 12) { mx = dx / l; my = dy / l; }
    }
    const l = Math.hypot(mx, my);
    if (l > 1) { mx /= l; my /= l; }
    input.moveX = mx; input.moveY = my;
  }

  function bindEvents() {
    window.addEventListener('keydown', (e) => {
      const k = e.key.toLowerCase();
      if (k === 'tab') {
        e.preventDefault();
        if (!started) return;
        togglePanel(undefined, 'bag');
        return;
      }
      if (k === 'escape') { closePanel(); return; }
      if (k === 'm') { toggleSound(); return; }
      if (!started) {
        if (k === 'enter' || k === ' ') { e.preventDefault(); startGame(); }
        return;
      }
      if (/^[1-9]$/.test(k)) { e.preventDefault(); selectSlot(Number(k) - 1); return; }
      if (k === 'q') { cycleSlot(-1); return; }
      if (k === 'e') { cycleSlot(1); return; }
      if (k === 'x') { autoBest(); return; }
      if (k === 'c') { togglePanel(true, 'combine'); return; }
      if (k === 'b' || k === 'z') { togglePanel(true, 'bag'); return; }
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
      keys.add(k);
    });
    window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
    window.addEventListener('blur', () => { keys.clear(); mouse.down = false; });

    canvas.addEventListener('mousemove', (e) => { mouse.x = e.clientX; mouse.y = e.clientY; });
    canvas.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      if (!started) return;
      mouse.down = true;
      mouse.x = e.clientX; mouse.y = e.clientY;
      Sound.init();
    });
    window.addEventListener('mouseup', () => { mouse.down = false; });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    // 移动端摇杆
    canvas.addEventListener('touchstart', (e) => {
      if (!started || panelOpen) return;
      const t = e.changedTouches[0];
      if (t.clientX > window.innerWidth * 0.62) return;
      touch.active = true; touch.id = t.identifier;
      touch.ox = t.clientX; touch.oy = t.clientY;
      touch.x = 0; touch.y = 0;
      const st = $('#stick');
      st.classList.remove('hidden');
      st.style.left = t.clientX + 'px';
      st.style.top = t.clientY + 'px';
      st.querySelector('.stick-knob').style.transform = 'translate(-50%,-50%)';
      e.preventDefault();
    }, { passive: false });
    canvas.addEventListener('touchmove', (e) => {
      if (!touch.active) return;
      const t = Array.from(e.changedTouches).find((x) => x.identifier === touch.id);
      if (!t) return;
      let dx = t.clientX - touch.ox, dy = t.clientY - touch.oy;
      const max = 48;
      const l = Math.hypot(dx, dy);
      if (l > max) { dx = dx / l * max; dy = dy / l * max; }
      touch.x = dx / max; touch.y = dy / max;
      const knob = $('#stick .stick-knob');
      if (knob) knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
      e.preventDefault();
    }, { passive: false });
    const endTouch = (e) => {
      if (!touch.active) return;
      if (Array.from(e.changedTouches).some((x) => x.identifier === touch.id)) {
        touch.active = false; touch.id = null; touch.x = 0; touch.y = 0;
        $('#stick').classList.add('hidden');
        input.moveX = 0; input.moveY = 0;
      }
    };
    canvas.addEventListener('touchend', endTouch);
    canvas.addEventListener('touchcancel', endTouch);

    window.addEventListener('resize', () => {
      renderer.resize();
      setStartControls();
    });
    window.addEventListener('beforeunload', save);
    document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });

    // UI
    $('#btnStart').addEventListener('click', startGame);
    $('#btnBag').addEventListener('click', () => { if (started && !game.player.dead) togglePanel(true, 'bag'); });
    $('#btnSound').addEventListener('click', toggleSound);
    const journeyCard = $('#journeyCard');
    if (journeyCard) journeyCard.addEventListener('click', () => {
      if (started && !game.player.dead) togglePanel(true, 'journey');
    });
    $('#panelClose').addEventListener('click', closePanel);
    $$('.tab').forEach((el) => el.addEventListener('click', () => setTab(el.dataset.tab)));
    $('#btnReset').addEventListener('click', () => {
      if (!confirm('确定要清除本地存档并重新开始吗？')) return;
      // 先停掉存档闸门：beforeunload 仍会触发，否则刚删掉的存档会被重新写回。
      started = false;
      localStorage.removeItem(SAVE_KEY);
      location.reload();
    });

    panelBody.addEventListener('click', (e) => {
      const lock = e.target.closest('.lockbtn');
      if (lock) {
        e.stopPropagation();
        const r = game.toggleLock(Number(lock.dataset.lock));
        showToast(r.msg, { kind: r.ok ? 'info' : 'bad' });
        refreshPanel(true);
        syncDock(true);
        save();
        return;
      }
      if (e.target.closest('[data-auto]')) { autoBest(); return; }
      const combineBtn = e.target.closest('button[data-combine]');
      if (combineBtn) {
        const rarity = Number(combineBtn.dataset.combine);
        const r = game.combine(rarity, includeEquipped, combineBtn.dataset.pid || null);
        if (!r.success && r.reason) showToast(r.reason, { kind: 'bad' });
        refreshPanel(true);
        syncDock(true);
        save();
        return;
      }
      const empty = e.target.closest('.item.empty[data-slot]');
      if (empty) { selectSlot(Number(empty.dataset.slot)); return; }
      const item = e.target.closest('.item[data-uid]');
      if (!item) return;
      const uid = Number(item.dataset.uid);
      const equipped = item.dataset.eq === '1';
      if (equipped) {
        const slot = Number(item.dataset.slot);
        if (slot === selectedSlot) {
          if (game.unequip(uid)) {
            showToast('已卸下花瓣到背包', { kind: 'info' });
            // 自动选中刚空出的槽位，方便直接放入背包花瓣
            clampSlot(game.player.petals.length);
            refreshPanel(true); syncDock(true); save();
          }
        } else {
          selectSlot(slot);
        }
      } else {
        const it = game.player.bag.find((x) => x.uid === uid);
        if (!it) return;
        const r = game.swapIntoSlot(uid, selectedSlot);
        if (r.ok) {
          const name = `${D.RARITIES[it.rarity].name}·${D.PETAL_BY_ID[it.id].name}`;
          showToast(r.replaced ? `第 ${selectedSlot + 1} 槽已替换为 ${name}` : `已装备到第 ${selectedSlot + 1} 槽：${name}`, { kind: 'info', rarity: it.rarity });
          refreshPanel(true); syncDock(true); save();
        } else {
          showToast(r.reason || '替换失败', { kind: 'bad' });
        }
      }
    });
    panelBody.addEventListener('change', (e) => {
      if (e.target && e.target.id === 'combineAll') {
        includeEquipped = !!e.target.checked;
        refreshPanel(true);
      }
    });
  }


  function setStartControls() {
    if (started) return;
    const sc = document.querySelector('.start-controls');
    if (!sc) return;
    const isTouch = ('ontouchstart' in window) || (navigator.maxTouchPoints || 0) > 0 ||
      (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) || window.innerWidth < 700;
    if (isTouch) {
      sc.innerHTML = '<div><kbd>左侧拖动</kbd><span>移动</span></div>' +
        '<div><kbd>点击花瓣</kbd><span>选中 / 替换</span></div>' +
        '<div><kbd>背包</kbd><span>锁定 / 合成</span></div>';
    } else {
      sc.innerHTML = '<div><kbd>W A S D</kbd><span>移动</span></div>' +
        '<div><kbd>鼠标按住</kbd><span>朝指针移动</span></div>' +
        '<div><kbd>Tab</kbd><span>背包 / 装备</span></div>' +
        '<div><kbd>C</kbd><span>稀有度合成</span></div>' +
        '<div><kbd>1-9 / X</kbd><span>选槽 / 一键最强</span></div>';
    }
  }

  function startGame() {
    if (started) return;
    started = true;
    startOverlay.classList.add('hidden');
    Sound.init();
    try { localStorage.removeItem('flora_onboard'); } catch (e) { /* ignore */ }
    showToast('进入花海 · 从村庄北门进入晨曦草原', { kind: 'info' });
    last = performance.now();
  }

  function toggleSound() {
    Sound.init();
    Sound.muted = !Sound.muted;
    const btn = $('#btnSound');
    btn.classList.toggle('off', Sound.muted);
    btn.innerHTML = `<span>${Sound.muted ? '♪̸' : '♪'}</span>${Sound.muted ? '静音' : '音效'}`;
    showToast(Sound.muted ? '音效已关闭' : '音效已开启', { kind: 'info' });
  }

  /* -------------------------------- 槽位选择 -------------------------------- */
  function clampSlot(i) {
    const max = Math.max(0, game.player.slots - 1);
    let idx = Math.max(0, Math.min(max, Math.floor(i) || 0));
    // 空槽位按顺序填充：选中超过“下一个空位”的编号时，收敛到下一个空位
    if (idx > game.player.petals.length) idx = game.player.petals.length;
    selectedSlot = idx;
    game.selectedSlot = selectedSlot;
    return selectedSlot;
  }

  function selectSlot(i, opts = {}) {
    clampSlot(i);
    if (opts.open) { togglePanel(true, 'bag'); syncDock(true); }
    else { refreshPanel(true); syncDock(true); }
    if (opts.toast) showToast(`已选择第 ${selectedSlot + 1} 槽 · 点击背包花瓣替换`, { kind: 'info' });
  }

  function cycleSlot(dir) {
    const slots = game.player.slots;
    selectSlot((selectedSlot + dir + slots) % slots);
    showToast(`第 ${selectedSlot + 1} 槽`, { kind: 'info' });
  }

  function autoBest() {
    if (!started || game.player.dead) return;
    const r = game.autoEquipBest();
    clampSlot(selectedSlot);
    refreshPanel(true);
    syncDock(true);
    save();
    showToast(`已按稀有度整理：装备 ${r.equipped} 片，背包 ${r.bag} 片`, { kind: 'info', glyph: '✦' });
  }

  /* --------------------------------- 侧栏 --------------------------------- */
  function togglePanel(open, tab) {
    const next = open === undefined ? !panelOpen : open;
    if (next && game.player.dead) return;
    panelOpen = next;
    if (panelOpen) {
      touch.active = false; touch.id = null; touch.x = 0; touch.y = 0;
      const st = $('#stick');
      if (st) st.classList.add('hidden');
    }
    if (tab) currentTab = tab;
    panelEl.classList.toggle('hidden', !panelOpen);
    if (panelOpen) {
      mouse.down = false;
      input.moveX = 0; input.moveY = 0;
      setTab(currentTab);
      refreshPanel(true);
      document.querySelector('.log').classList.add('hidden');
    } else {
      document.querySelector('.log').classList.remove('hidden');
    }
  }
  function closePanel() { togglePanel(false); }
  function setTab(tab) {
    currentTab = tab;
    $$('.tab').forEach((el) => el.classList.toggle('active', el.dataset.tab === tab));
    refreshPanel(true);
    if (tab === 'combine' && !tips.combine) {
      const groups = game.combineGroups(false);
      if (groups.length) {
        tips.combine = true;
        showToast('合成默认只消耗背包花瓣；勾选“包含已装备”才会用身上的', { kind: 'info', glyph: '⚗' });
      }
    }
  }

  function statLine(it) {
    const def = D.PETAL_BY_ID[it.id];
    const s = F.petalStats(def, it.rarity);
    const p = [];
    if (s.dmg) p.push(`伤害 ${s.dmg}`);
    if (s.dot) p.push(`中毒 ${s.dot}/s`);
    if (s.armor) p.push(`护甲 +${s.armor}%${s.armor >= 90 ? '（上限90）' : ''}`);
    if (s.dur) p.push(`耐久 ${it.dur != null ? Math.ceil(it.dur) : s.dur}/${s.dur}`);
    if (s.speed) p.push(`移速 ${s.speed > 0 ? '+' : ''}${Math.round(s.speed * 100)}%`);
    if (s.regen) p.push(`回复 +${s.regen}/s`);
    if (s.luck) p.push(`幸运 +${s.luck}`);
    if (s.thorns) p.push(`反伤 ${Math.round(s.thorns * 100)}%`);
    if (s.absorb) p.push(`护盾 ${s.absorb}`);
    if (s.lifesteal) p.push(`吸血 ${Math.round(s.lifesteal * 100)}%`);
    if (s.rot) p.push(`转速 +${Math.round(s.rot * 100)}%`);
    if (s.slow) p.push(`减速 ${Math.round(s.slow * 100)}%`);
    if (s.push) p.push(`击退 ${s.push}px`);
    if (s.vision) p.push(`视野 +${Math.round(s.vision * 100)}%`);
    if (s.blocks) p.push(`格挡 ${s.blocks} 次`);
    if (s.dodge) p.push(`闪避 ${Math.round(s.dodge * 100)}%`);
    if (s.water) p.push(`水面 +${Math.round(s.water * 100)}%`);
    if (s.tear) p.push(`撕裂 +${Math.round(s.tear * 100)}%`);
    if (s.grab) p.push(`禁锢 ${s.grab}s`);
    if (s.allstat) p.push(`全属性 +${Math.round(s.allstat * 100)}%`);
    if (s.hp) p.push(`生命 +${Math.round(s.hp * 100)}%`);
    if (s.phase) p.push(`相位闪避 ${s.phase}s`);
    return p.length ? p.slice(0, 2).join(' · ') : def.desc;
  }

  function itemHTML(it, equipped, slotIndex = -1) {
    const def = D.PETAL_BY_ID[it.id];
    const rar = D.RARITIES[it.rarity];
    const durPct = it.maxDur > 0 ? Math.max(0, it.dur / it.maxDur) : 0;
    const selected = equipped && slotIndex === selectedSlot;
    const typeLabel = def.type === 'attack' ? '攻' : def.type === 'defense' ? '防' : def.type === 'support' ? '辅' : '特';
    const hint = equipped ? '点击选择槽位；再点一次卸下' : '点击替换选中槽位';
    return `<div class="item${it.locked ? ' locked' : ''}${selected ? ' selected' : ''}" data-uid="${it.uid}" data-eq="${equipped ? 1 : 0}" data-slot="${equipped ? slotIndex : ''}"
      style="--rc:${rar.color};--rg:${rar.glow};--pc:${def.color}"
      title="${rar.name} · ${def.name}\n${def.desc}\n${hint}\n来源：${def.src}">
      <div class="icon">${def.name.slice(0, 1)}</div>
      <div class="meta">
        <div class="name">${rar.name}·${def.name}</div>
        <div class="sub">${statLine(it)}</div>
      </div>
      <div class="tag">${equipped ? `槽 ${slotIndex + 1} · ` : ''}${typeLabel}</div>
      ${equipped ? `<button class="lockbtn" data-lock="${it.uid}" title="${it.locked ? '解锁' : '锁定（免费锁 4 片）'}">${it.locked ? '🔒' : '🔓'}</button>` : ''}
      ${it.maxDur > 0 ? `<div class="dur" style="width:${Math.round(durPct * 100)}%"></div>` : ''}
    </div>`;
  }

  function refreshPanel(force) {
    if (!panelOpen) return;
    const p = game.player;
    if (selectedSlot > p.slots - 1) { selectedSlot = Math.max(0, p.slots - 1); game.selectedSlot = selectedSlot; }
    const sig = [
      p.level, p.slots, p.petals.map((x) => x.uid + ':' + x.rarity + ':' + x.locked + ':' + Math.round(x.dur)).join(','),
      p.bag.map((x) => x.uid + ':' + x.rarity).join(','),
      Object.entries(p.materials).map(([k, v]) => k + v).join(','),
      currentTab, selectedSlot, includeEquipped ? 1 : 0,
      JSON.stringify(game.stats || {}), game.worldFirstKill ? 1 : 0,
    ].join('|');
    if (!force && sig === panelSig) return;
    panelSig = sig;

    if (currentTab === 'bag') {
      const bagSorted = [...p.bag].sort((a, b) => b.rarity - a.rarity || a.id.localeCompare(b.id) || a.uid - b.uid);
      let html = `<div class="section-title">已装备<small>${p.petals.length} / ${p.slots} 槽位 · 已选第 ${selectedSlot + 1} 槽</small><div class="rule"></div></div><div class="item-grid">`;
      p.petals.forEach((it, i) => { html += itemHTML(it, true, i); });
      for (let i = p.petals.length; i < p.slots; i++) {
        html += `<div class="item empty${selectedSlot === i ? ' selected' : ''}" data-slot="${i}">
          <div class="icon">＋</div><div class="meta"><div class="name">第 ${i + 1} 槽 · 空</div><div class="sub">选中后点击背包花瓣</div></div></div>`;
      }
      html += '</div>';
      html += `<div class="section-title">背包<small>${p.bag.length} 片 · 点击替换第 ${selectedSlot + 1} 槽</small><div class="rule"></div><button class="mini-btn" data-auto="1">一键最强</button></div><div class="item-grid">`;
      if (!p.bag.length) html += '<div class="hint-box" style="grid-column:1/-1;margin:0">背包空空如也。<br />击杀生物会掉落花瓣，靠近会自动拾取；槽位满时进入背包。</div>';
      for (const it of bagSorted) html += itemHTML(it, false);
      html += '</div>';
      const mats = Object.entries(p.materials).filter(([, v]) => v > 0);
      if (mats.length) {
        html += `<div class="section-title">藏品材料<small>首领掉落</small><div class="rule"></div></div>`;
        for (const [mid, n] of mats) {
          const m = D.MATERIAL_BY_ID[mid];
          html += `<div class="mat-row"><span style="color:${m.color}">${m.name}</span><b>× ${n}</b></div>`;
        }
      }
      html += `<div class="hint-box">已选中第 <b>${selectedSlot + 1}</b> 槽：点击背包花瓣会<b>替换</b>该槽；再点一次已选中的装备可卸下。<br />快捷键 <b>1-9</b> 选槽 · <b>Q/E</b> 切换 · <b>X</b> 一键最强。锁定保护装备栏，死亡只掉未锁定的 50%。</div>`;
      panelBody.innerHTML = html;
    } else if (currentTab === 'combine') {
      const groups = game.combineProgress(includeEquipped);
      let html = `<div class="section-title">花瓣合成<small>5 片同名同档 → 1 片高一档</small><div class="rule"></div></div>`;
      html += `<label class="check-line"><input type="checkbox" id="combineAll" ${includeEquipped ? 'checked' : ''}><span>包含已装备花瓣</span><em>默认只消耗背包；锁定的花瓣不参与</em></label>`;
      if (!groups.length) html += '<div class="hint-box">背包里还没有可参与合成的花瓣。<br />同一种花瓣攒够 5 片（同档）即可合成；也可以勾选“包含已装备”把身上的花瓣一起算。</div>';
      for (const gr of groups) {
        const rar = D.RARITIES[gr.rarity];
        const next = D.RARITIES[gr.targetRarity];
        const materials = gr.coreUsed ? `同名 ×${gr.count} + 花瓣核 ×1` : `${gr.count} 片同名`;
        const lack = gr.can ? '' : (gr.count === 4 && gr.coreCount === 0 ? ' · 还差 1 片同名或 1 枚花瓣核' : '');
        html += `<div class="combine-row">
          <span class="rc-dot" style="background:${rar.color};color:${rar.color}"></span>
          <div style="min-width:0">
            <div class="cname" style="color:${rar.color}">${rar.name}·${gr.name}</div>
            <div class="ccount">${includeEquipped ? '背包 + 装备栏' : '背包'} · ${materials}${lack}</div>
            <div class="ccount">目标 → <span style="color:${next.color}">${next.name}·${gr.name}</span></div>
          </div>
          <button data-combine="${gr.rarity}" data-pid="${gr.id}" ${gr.can ? '' : 'disabled'}>${gr.can ? '合 成' : `还差 ${Math.max(0, 5 - gr.count)} 片`}</button></div>`;
      }
      html += `<div class="hint-box">成功率 <b>60%</b>：5 片<b>同名同档</b>花瓣合成 1 片高一档，结果保持原花瓣 ID。成功消耗 5 片；失败消耗 2 片、保留 3 片。<br />花瓣核（p36）可顶替 1 片同名材料（须已有 4 片同名花瓣）。<b>unique</b> 为最高档。</div>`;
      const mats = Object.entries(p.materials).filter(([, v]) => v > 0);
      if (mats.length) {
        html += `<div class="section-title">藏品材料<small>仅作收藏</small><div class="rule"></div></div>`;
        for (const [mid, n] of mats) {
          const m = D.MATERIAL_BY_ID[mid];
          html += `<div class="mat-row"><span style="color:${m.color}">${m.name}</span><b>× ${n}</b></div>`;
        }
      }
      panelBody.innerHTML = html;
    } else if (currentTab === 'journey') {
      panelBody.innerHTML = journeyPanelHTML();
    } else {
      if (!codexBuilt) {
        let html = '';
        codexHTML = '';
        const types = [['attack', '攻击'], ['defense', '防御'], ['support', '辅助'], ['special', '特殊']];
        for (const [type, label] of types) {
          html += `<div class="section-title">${label}花瓣<small>${D.PETALS.filter((x) => x.type === type).length} 种</small><div class="rule"></div></div><div class="codex-group">`;
          for (const def of D.PETALS.filter((x) => x.type === type)) {
            const a = D.RARITY_BY_KEY[def.min], b = D.RARITY_BY_KEY[def.max];
            html += `<div class="codex-item"><span class="cid">${def.id}</span><span class="cn" style="color:${def.color}">${def.name}</span><span style="flex:1;color:#9d92aa;font-size:8px">${def.desc}</span><span class="cr"><span style="color:${a.color}">${a.name}</span> ~ <span style="color:${b.color}">${b.name}</span></span></div>`;
          }
          html += '</div>';
        }
        html += `<div class="section-title">生物<small>${D.CREATURES.length} 种 · 上限</small><div class="rule"></div></div><div class="codex-group">`;
        for (const reg of D.REGIONS.filter((r) => !r.safe)) {
          for (const c of D.CREATURES.filter((x) => x.region === reg.id)) {
            const cap = D.RARITY_BY_KEY[c.maxRarity];
            html += `<div class="codex-item"><span class="cid">${reg.name.slice(0, 2)}</span><span class="cn" style="color:${c.color}">${c.name}${c.boss ? ' · 首领' : ''}</span><span style="flex:1;color:#9d92aa;font-size:8px">${c.hp} HP · ${c.behavior}</span><span class="cr" style="color:${cap.color}">${cap.name}</span></div>`;
          }
        }
        html += '</div>';
        codexHTML = html;
        codexBuilt = true;
      }
      panelBody.innerHTML = codexHTML;
    }
  }

  function journeyPanelHTML() {
    const js = game.journeyState();
    const st = game.stats || {};
    const next = js.next;
    const bossTotal = Object.values(st.bossKills || {}).reduce((a, b) => a + b, 0);
    const topRar = D.RARITIES[st.maxRarity || 0];
    let html = `<div class="journey-hero">
      <div class="jh-num">${js.done}<small>/ ${js.total}</small></div>
      <div><b>花迹旅程 · ${js.pct}%</b><p>${next
        ? `下一站「${next.title}」：${next.desc}`
        : '世界之花已经绽放。花海仍会再次盛开，去收集十一档稀有度吧。'}</p></div>
    </div>`;
    html += `<div class="journey-stats">
      <div class="journey-stat"><b>${st.kills || 0}</b><small>击败生物</small></div>
      <div class="journey-stat"><b>${st.petalsCollected || 0}</b><small>采集花瓣</small></div>
      <div class="journey-stat"><b style="color:${topRar.color}">${topRar.name}</b><small>最高稀有度</small></div>
      <div class="journey-stat"><b>${st.combineSuccess || 0}</b><small>合成成功</small></div>
      <div class="journey-stat"><b>${bossTotal}</b><small>讨伐首领</small></div>
      <div class="journey-stat"><b>${st.worldEvents || 0}</b><small>经历世界事件</small></div>
    </div>`;

    html += `<div class="section-title">五域足迹<small>${D.REGIONS.filter((r) => !r.safe).filter((r) => st.visited && st.visited[r.id]).length} / 5</small><div class="rule"></div></div><div class="region-grid">`;
    for (const reg of D.REGIONS.filter((r) => !r.safe)) {
      const visited = !!(st.visited && st.visited[reg.id]);
      html += `<div class="region-tile${visited ? ' visited' : ''}"><b style="color:${reg.palette.accent}">${reg.name}</b>
        <small>${visited ? '✓ 已踏足' : '尚未踏足'} · Lv.${reg.level[0]}–${reg.level[1]}</small></div>`;
    }
    html += '</div>';

    html += `<div class="section-title">区域首领<small>已讨伐 ${Object.keys(st.bossKills || {}).filter((k) => st.bossKills[k] > 0).length} / 5</small><div class="rule"></div></div><div class="boss-progress">`;
    for (const id of D.BOSS_ORDER) {
      const def = D.CREATURE_BY_ID[id];
      const reg = D.REGION_BY_ID[def.region];
      const n = (st.bossKills && st.bossKills[id]) || 0;
      html += `<div class="boss-tile${n ? ' killed' : ''}"><span class="bt-dot"></span><div>
        <b>${def.name}</b><small>${reg.name} · ${n ? `已讨伐 ×${n}` : `${D.RARITY_BY_KEY[def.maxRarity].name} 上限`}</small></div></div>`;
    }
    html += '</div>';

    html += `<div class="section-title">里程碑<small>按旅程顺序</small><div class="rule"></div></div>`;
    for (const step of js.steps) {
      const cls = step.done ? ' done' : (next && next.id === step.id ? ' next' : '');
      html += `<div class="journey-step${cls}">
        <span class="js-mark">${step.done ? '✓' : step.glyph}</span>
        <div class="js-body"><b>${step.title}</b><small>${step.desc}</small></div>
        <em>${step.done ? '已达成' : `${step.now} / ${step.goal}`}</em></div>`;
    }

    html += `<div class="hint-box">世界正在呼吸：<b>花瓣风暴</b>每 30 分钟席卷一处野地（60s，区域内生物伤害 ×1.5）；<b>迁徙蜂群</b>可被引向野生生物；<b>彩虹瓢虫</b>必掉史诗；击败世界之花的 top1 将获得<b>花神馈赠</b>——随机 omega 花瓣。</div>`;
    return html;
  }

  /* --------------------------------- Dock --------------------------------- */
  function syncDock(force) {
    const p = game.player;
    const sig = p.slots + '|' + selectedSlot + '|' + p.bag.length + '|' +
      p.petals.map((x) => x.uid + ':' + x.rarity + ':' + x.locked).join(',');
    if (!force && sig === dockSig) return;
    dockSig = sig;
    const dock = $('#petalDock');
    let html = '';
    p.petals.forEach((it, i) => {
      const def = D.PETAL_BY_ID[it.id];
      const rar = D.RARITIES[it.rarity];
      const dur = it.maxDur > 0 ? ` · ${Math.ceil(it.dur)}/${it.maxDur}` : '';
      html += `<div class="dock-petal${selectedSlot === i ? ' selected' : ''}" data-slot="${i}" title="第 ${i + 1} 槽 · ${rar.name}·${def.name}\n${def.desc}${dur}"
        style="--rc:${rar.color};--rg:${rar.glow};--pc:${def.color}">
        <span class="glyph">${def.name.slice(0, 1)}</span>
        <span class="lv">${i + 1}</span>
        ${it.locked ? '<span class="lock">🔒</span>' : ''}
        <span class="rar-dot"></span>
      </div>`;
    });
    for (let i = p.petals.length; i < Math.min(p.slots, 8); i++) {
      html += `<div class="dock-empty${selectedSlot === i ? ' selected' : ''}" data-slot="${i}" title="第 ${i + 1} 槽 · 空">${i + 1}</div>`;
    }
    if (p.bag.length) html += `<span class="dock-more" title="打开背包">背包 +${p.bag.length}</span>`;
    dock.innerHTML = html;
    $('#dockCount').textContent = `${p.petals.length} / ${p.slots}`;
    dock.querySelectorAll('[data-slot]').forEach((el) => {
      el.addEventListener('click', () => selectSlot(Number(el.dataset.slot), { open: true }));
    });
    dock.querySelectorAll('.dock-more').forEach((el) => el.addEventListener('click', () => togglePanel(true, 'bag')));
  }

  /* --------------------------------- HUD --------------------------------- */
  function setText(el, text) {
    if (!el) return;
    if (el.textContent !== text) el.textContent = text;
  }

  function updateHud(force) {
    const p = game.player;
    const hpPct = Math.max(0, p.hp / p.maxHp * 100);
    const xpPct = Math.min(100, p.exp / D.expToNext(p.level) * 100);
    $('#hpFill').style.width = hpPct + '%';
    $('#xpFill').style.width = xpPct + '%';
    setText($('#hpText'), `${Math.ceil(p.hp)} / ${p.maxHp}`);
    setText($('#hpPct'), Math.ceil(hpPct) + '%');
    setText($('#xpText'), `${Math.floor(p.exp)} / ${Math.floor(D.expToNext(p.level))} XP`);
    setText($('#xpPct'), p.level >= 60 ? 'MAX' : '');
    setText($('#statLevel'), String(p.level));
    setText($('#statSlots'), `花瓣槽 ${p.petals.length} / ${p.slots}`);
    setText($('#statLuck'), String(p.luck));
    setText($('#statArmor'), Math.round(p.armor * 100) + '%');
    setText($('#statSpeed'), String(Math.round(p.speed)));
    setText($('#statCrit'), (p.critChance * 100).toFixed(1) + '%');
    setText($('#statRot'), String(Math.round(p.rotSpeed)));

    const reg = game.regionAt(p.x, p.y) || D.REGION_BY_ID.village;
    setText($('#statRegion'), reg.name);
    const rsig = reg.id + ':' + (reg.level[0] > p.level);
    if (rsig !== regionSig || force) {
      regionSig = rsig;
      $('.region-name').textContent = reg.name;
      $('.region-sub').textContent = reg.safe ? '安全区 · 无敌' : `推荐等级 ${reg.level[0]} - ${reg.level[1]}`;
      $('#regionBanner').classList.toggle('danger', !reg.safe && reg.level[0] > p.level);
    }

    // buffs
    const st = p.status;
    const buffs = [];
    if (st.poison.t > 0) buffs.push(`<span class="buff">中毒 ${st.poison.t.toFixed(0)}s</span>`);
    if (st.slow.t > 0) buffs.push(`<span class="buff slow">减速 ${(st.slow.amt * 100).toFixed(0)}%</span>`);
    if (st.grab.t > 0) buffs.push(`<span class="buff">禁锢 ${st.grab.t.toFixed(1)}s</span>`);
    if (st.sandstorm.t > 0) buffs.push(`<span class="buff sand">沙暴 ${st.sandstorm.t.toFixed(0)}s</span>`);
    if (reg.id === 'forest') buffs.push(`<span class="buff slow">林冠遮蔽 · 视野 -30%</span>`);
    if (p.laststand) buffs.push(`<span class="buff sand">免死就绪</span>`);
    if (p.phaseReady) buffs.push(`<span class="buff slow">相位就绪</span>`);
    if (p.timedLuck && p.timedLuck.t > 0) buffs.push(`<span class="buff luck">幸运 +${Math.round(p.timedLuck.amt * (1 + p.allstat * 0.5))} · ${p.timedLuck.t.toFixed(0)}s</span>`);
    const bsig = buffs.join('');
    if (bsig !== buffSig || force) {
      buffSig = bsig;
      $('#buffRow').innerHTML = bsig;
    }

    const totalPetals = p.petals.length + p.bag.length;
    if (totalPetals > lastBagLen) {
      const wrap = document.querySelector('.dock-wrap');
      if (wrap) {
        wrap.classList.remove('pulse');
        void wrap.offsetWidth;
        wrap.classList.add('pulse');
        setTimeout(() => wrap.classList.remove('pulse'), 700);
      }
    }
    lastBagLen = totalPetals;

    // boss bar
    const boss = game.getBoss();
    const bossBar = $('#bossBar');
    if (boss) {
      bossBar.classList.remove('hidden');
      setText($('#bossName'), boss.def.name);
      const phase = boss.type === 'worldbloom' ? `阶段 ${boss.phase} / 3` : boss.enraged ? '狂暴' : boss.untargetable ? '潜行中' : '';
      setText($('#bossPhase'), phase);
      $('#bossFill').style.width = Math.max(0, boss.hp / boss.maxHp * 100) + '%';
    } else {
      bossBar.classList.add('hidden');
    }
    $('#hud').classList.toggle('boss-on', !!boss);
    updateEventHud(force);
    updateJourneyHud(force);

    if (force) syncDock(true);
    else syncDock(false);
    if (panelOpen) refreshPanel(false);

    // 事件日志
    if (game.logs.length !== lastLogLen || force) {
      lastLogLen = game.logs.length;
      const recent = game.logs.slice(-6);
      $('#log').innerHTML = recent.map((l) => `<div class="log-line" style="color:${l.color}">${escapeHtml(l.text)}</div>`).join('');
    }
    setText($('#mapCoord'), `${Math.round(p.x)}, ${Math.round(p.y)}`);
  }

  function updateJourneyHud(force) {
    const card = $('#journeyCard');
    if (!card) return;
    const js = game.journeyState();
    const next = js.next;
    const sig = js.done + '|' + js.total + '|' + (next ? next.id + ':' + next.now : 'complete');
    if (!force && sig === journeySig) return;
    journeySig = sig;
    setText($('#jcCount'), `${js.done} / ${js.total}`);
    if (next) {
      setText($('#jcGlyph'), next.glyph);
      setText($('#jcTitle'), next.title);
      setText($('#jcDesc'), next.desc);
      setText($('#jcGoal'), `${next.now} / ${next.goal}`);
    } else {
      setText($('#jcGlyph'), '✺');
      setText($('#jcTitle'), '花海尽头');
      setText($('#jcDesc'), '世界之花已败，花海仍会再次盛开。');
      setText($('#jcGoal'), '完成');
    }
    $('#jcFill').style.width = js.pct + '%';
    card.classList.toggle('complete', !next);
  }

  function updateEventHud(force) {
    const banner = $('#worldEvent');
    const hud = $('#hud');
    if (!banner || !hud) return;
    const ev = game.activeEvent();
    if (!ev) {
      banner.classList.add('hidden');
      hud.classList.remove('has-event');
      eventSig = '';
      return;
    }
    const cfg = ev.key === 'storm' ? D.EVENTS.storm : D.EVENTS.migration;
    const reg = D.REGION_BY_ID[ev.region];
    const remain = Math.max(0, Math.ceil(ev.endsAt - game.time));
    const sig = ev.key + '|' + ev.region + '|' + remain;
    if (force || sig !== eventSig) {
      eventSig = sig;
      banner.style.setProperty('--ec', cfg.color);
      setText($('#eventGlyph'), cfg.glyph);
      setText($('#eventName'), cfg.name);
      setText($('#eventDesc'), `${reg ? reg.name : ''} · ${cfg.desc}`);
      setText($('#eventTimer'), `${remain}s`);
    }
    banner.classList.remove('hidden');
    hud.classList.add('has-event');
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  /* ------------------------------- 事件 / Toast ------------------------------- */
  function consumeEvents() {
    while (game.uiEvents.length) {
      const ev = game.uiEvents.shift();
      if (ev.type === 'toast') {
        if (ev.kind === 'petal') {
          if (!tips.firstPickup) {
            tips.firstPickup = true;
            showToast(`${ev.text} · 打开背包可管理花瓣`, { kind: 'info', rarity: ev.rarity });
          } else if (ev.rarity >= 2) {
            showToast(ev.text, { kind: 'info', rarity: ev.rarity });
          }
          if (ev.place === 'bag' && !tips.bagFull) {
            tips.bagFull = true;
            showToast('槽位已满：点击槽位后再点背包花瓣即可替换', { kind: 'info', glyph: '⇄' });
          }
        } else {
          showToast(ev.text, { kind: ev.kind === 'combine' ? 'level' : 'info', rarity: ev.rarity, color: ev.color });
        }
      } else if (ev.type === 'levelup') {
        showToast(`升级！Lv.${ev.level}`, { kind: 'level', glyph: '✿' });
        syncDock(true);
      } else if (ev.type === 'death') {
        showToast('你凋零了……', { kind: 'bad', glyph: '❀' });
        if (panelOpen) closePanel();
      } else if (ev.type === 'bossDown') {
        showToast(`击败首领 ${ev.name}`, { kind: 'level', glyph: '♛' });
      } else if (ev.type === 'sandstorm') {
        showToast('沙暴来袭：移速降低 20%', { kind: 'bad', glyph: '≈' });
      } else if (ev.type === 'worldEvent') {
        if (ev.phase === 'start') {
          showToast(`${ev.name} · ${ev.text || ''}`, { kind: 'level', glyph: ev.event === 'storm' ? '✿' : '༄' });
        } else if (ev.phase === 'end') {
          showToast(`${ev.name}已散去`, { kind: 'info', glyph: '·' });
        } else if (ev.phase === 'blessing') {
          showToast(ev.text, { kind: 'level', glyph: '♛', rarity: ev.rarity });
        }
      } else if (ev.type === 'region') {
        // 区域横幅由 HUD 更新
      }
    }
    while (game.sfxQueue.length) Sound.play(game.sfxQueue.shift());
  }

  let toastCount = 0;
  function showToast(text, opts = {}) {
    if (!text) return;
    const box = $('#toasts');
    if (toastCount >= 3 && box.firstElementChild) { box.firstElementChild.remove(); toastCount--; }
    const el = document.createElement('div');
    el.className = 'toast' + (opts.kind === 'level' ? ' level' : opts.kind === 'bad' ? ' bad' : '');
    const color = opts.color || (opts.rarity != null ? D.RARITIES[opts.rarity].color : '#f3cf8f');
    el.innerHTML = `<span class="glyph" style="color:${color}">${opts.glyph || '✦'}</span><span>${escapeHtml(text)}</span>`;
    box.appendChild(el);
    toastCount++;
    setTimeout(() => {
      if (!el.isConnected) return;
      el.remove();
      toastCount = Math.max(0, toastCount - 1);
    }, 3100);
  }

  function updateDeathOverlay() {
    if (game.player.dead) {
      deathOverlay.classList.remove('hidden');
      setText($('#respawnCount'), Math.max(1, Math.ceil(game.player.respawnT)).toString());
    } else {
      deathOverlay.classList.add('hidden');
    }
  }

  /* --------------------------------- 存档 --------------------------------- */
  function save() {
    if (!game || !started) return;
    if (game.player.dead) return;
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(game.serialize()));
      const d = new Date();
      setText($('#saveHint'), `已保存 ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`);
    } catch (e) { /* 存储不可用 */ }
  }
  function loadSave() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return null;
      const data = JSON.parse(raw);
      return data && (data.v === 1 || data.v === 2) ? data : null;
    } catch (e) { return null; }
  }

  boot();
})();
