'use strict';
globalThis.SU5 = globalThis.SU5 || {};

SU5.ui = (function () {
  const U = SU5.util, G = SU5.game, D = SU5.data, R = SU5.render, S = SU5.sfx;

  let app = null; // shared app state from main.js
  const el = {};

  function $(id) { return document.getElementById(id); }

  function init(appState) {
    app = appState;
    ['topbar', 'sidepanel', 'bottombar', 'unit-cards', 'order-buttons', 'order-hint',
      'objectives', 'log', 'mission-title', 'round-info', 'doom-info', 'btn-execute',
      'btn-rewind', 'btn-restart', 'btn-abort', 'btn-sound', 'hoverinfo']
      .forEach(id => el[id] = $(id));

    el['btn-execute'].addEventListener('click', () => execute());
    el['btn-rewind'].addEventListener('click', () => {
      if (app.game && app.game.state === 'plan' && G.rewind(app.game)) {
        app.sel = null; app.reach = null; R.clearFx();
        refresh();
      }
    });
    el['btn-restart'].addEventListener('click', () => app.restartMission());
    el['btn-abort'].addEventListener('click', () => app.toMenu());
    el['btn-sound'].addEventListener('click', () => {
      const m = S.toggleMute();
      el['btn-sound'].textContent = m ? '♪̸' : '♪';
      el['btn-sound'].classList.toggle('off', m);
    });

    const cv = $('game');
    let drag = null;
    cv.addEventListener('pointerdown', e => {
      drag = { x: e.clientX, y: e.clientY, ox: R.camera.ox, oy: R.camera.oy, moved: false };
      cv.setPointerCapture(e.pointerId);
    });
    cv.addEventListener('pointermove', e => {
      if (drag) {
        const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
        if (Math.hypot(dx, dy) > 6) drag.moved = true;
        if (drag.moved) {
          const dpr = R.camera.dpr || 1;
          R.camera.ox = drag.ox + dx * dpr;
          R.camera.oy = drag.oy + dy * dpr;
        }
      }
      app.hover = R.screenToTile(e.clientX, e.clientY);
      updateHoverInfo(e);
    });
    cv.addEventListener('pointerup', e => {
      const wasDrag = drag && drag.moved;
      drag = null;
      if (!wasDrag) onTap(e);
    });
    cv.addEventListener('pointercancel', () => { drag = null; });
    cv.addEventListener('wheel', e => {
      e.preventDefault();
      const f = e.deltaY < 0 ? 1.12 : 0.89;
      const ns = U.clamp(R.camera.scale * f, 0.35, 3);
      const rect = cv.getBoundingClientRect();
      const dpr = R.camera.dpr || 1;
      const mx = (e.clientX - rect.left) * dpr, my = (e.clientY - rect.top) * dpr;
      R.camera.ox = mx - (mx - R.camera.ox) * (ns / R.camera.scale);
      R.camera.oy = my - (my - R.camera.oy) * (ns / R.camera.scale);
      R.camera.scale = ns;
    }, { passive: false });

    window.addEventListener('keydown', e => {
      if (!app.game || app.game.state !== 'plan' || app.overlayOpen) return;
      const squad = app.game.liveSquad();
      if (e.key >= '1' && e.key <= '4') {
        const u = app.game.squad()[Number(e.key) - 1];
        if (u && u.alive) select(u);
      } else if (e.key === 'Enter' || e.key === 'e') execute();
      else if (e.key === 'Escape') { app.sel = null; app.reach = null; refresh(); }
      else if (e.key === 'Tab') {
        e.preventDefault();
        const i = app.sel ? squad.indexOf(app.sel) : -1;
        select(squad[(i + 1) % squad.length]);
      }
    });
  }

  // ---- selection & orders -------------------------------------------------
  function select(u) {
    app.sel = u;
    app.pending = null;
    app.reach = u ? G.moveFlood(app.game, u) : null;
    S.click();
    refresh();
  }

  function hint(text) { el['order-hint'].textContent = text; }

  function onTap(e) {
    const game = app.game;
    if (!game || game.state !== 'plan' || app.overlayOpen) return;
    const t = R.screenToTile(e.clientX, e.clientY);
    if (!game.inBounds(t.x, t.y)) return;
    const clicked = game.unitAt(t.x, t.y);

    // satchel targeting mode
    if (app.pending === 'satchel' && app.sel) {
      const end = G.plannedEnd(app.sel);
      if (U.dist(end.x, end.y, t.x, t.y) > D.SATCHEL.throwRange) {
        hint('Too far to throw — pick a tile within ' + D.SATCHEL.throwRange + ' of the end of the move.');
        return;
      }
      app.sel.order = Object.assign({}, app.sel.order,
        { type: 'satchel', x: t.x, y: t.y, path: (app.sel.order && app.sel.order.path) || [] });
      app.pending = null;
      S.click();
      refresh();
      return;
    }

    if (clicked && clicked.side === 'squad') { select(clicked); return; }

    if (clicked && clicked.side === 'enemy' && app.sel) {
      const end = G.plannedEnd(app.sel);
      const info = G.hitInfo(game, app.sel, end.x, end.y, clicked, clicked.x, clicked.y);
      if (!info) { hint('No line of fire on ' + clicked.label + ' from the planned position.'); return; }
      const o = app.sel.order;
      if (o && o.path && o.path.length) {
        app.sel.order = { type: 'move', path: o.path, attackId: clicked.id, interactId: null };
      } else {
        app.sel.order = { type: 'attack', targetId: clicked.id };
      }
      S.click();
      refresh();
      return;
    }

    // move order
    if (app.sel && app.reach) {
      const k = U.key(t.x, t.y);
      if (app.reach.cost.has(k) && game.tileAt(t.x, t.y).walk) {
        const occ = game.unitAt(t.x, t.y);
        if (occ && occ !== app.sel) { hint('That tile is occupied.'); return; }
        const path = SU5.path.extract(app.reach, t.x, t.y);
        const prev = app.sel.order;
        const order = { type: 'move', path };
        // keep a previously planned attack if still valid from the new endpoint
        const keepId = prev && (prev.attackId || (prev.type === 'attack' && prev.targetId));
        if (keepId) {
          const tgt = game.byId(keepId);
          if (tgt && tgt.alive && G.hitInfo(game, app.sel, t.x, t.y, tgt, tgt.x, tgt.y)) order.attackId = keepId;
        }
        app.sel.order = order;
        S.click();
        refresh();
      }
    }
  }

  function updateHoverInfo(e) {
    const game = app.game;
    const box = el['hoverinfo'];
    if (!game || game.state !== 'plan' || !app.hover || app.overlayOpen) { box.classList.add('hidden'); return; }
    const u = game.inBounds(app.hover.x, app.hover.y) ? game.unitAt(app.hover.x, app.hover.y) : null;
    if (!u || u.side !== 'enemy') { box.classList.add('hidden'); return; }
    let html = `<b>${u.label}</b> — HP ${u.hp}/${u.maxHp} · ${u.state}`;
    if (u.ethereal) html += '<br><span class="occ">Ethereal — only warded weapons harm it</span>';
    if (app.sel) {
      const end = G.plannedEnd(app.sel);
      const info = G.hitInfo(game, app.sel, end.x, end.y, u, u.x, u.y);
      html += '<br>' + (info
        ? (info.immune ? `${app.sel.nick}: no effect (immune)` : `${app.sel.nick}: ${info.p}% to hit${info.cover ? ' (in cover)' : ''}, ${info.dmg} dmg`)
        : `${app.sel.nick}: no shot from planned position`);
    }
    box.innerHTML = html;
    box.classList.remove('hidden');
    box.style.left = Math.min(window.innerWidth - 240, e.clientX + 16) + 'px';
    box.style.top = (e.clientY + 16) + 'px';
  }

  // ---- order buttons ------------------------------------------------------
  function orderButtons() {
    const c = el['order-buttons'];
    c.innerHTML = '';
    const u = app.sel;
    if (!u) { hint('Select an operative (tap them, or keys 1–4).'); return; }
    const game = app.game;

    const mk = (label, title, fn, cls) => {
      const b = document.createElement('button');
      b.textContent = label;
      b.title = title || '';
      if (cls) b.className = cls;
      b.addEventListener('click', fn);
      c.appendChild(b);
      return b;
    };

    mk('◉ Overwatch', 'Stay put; fire on the first enemy that moves through your sights.', () => {
      u.order = { type: 'overwatch' };
      app.pending = null;
      S.click(); refresh();
    });

    // interact with an active objective in reach
    for (const o of game.objectives) {
      if (o.x === undefined || o.done || !G.objectiveActive(game, o) || o.type === 'extract') continue;
      const verb = o.type === 'demolish' ? '✷ Sabotage' : '✋ Seize';
      mk(verb, o.label, () => {
        // path to the closest reachable tile adjacent to the objective
        let best = null, bestCost = Infinity;
        for (const k of app.reach.cost.keys()) {
          const [x, y] = k.split(',').map(Number);
          if (U.cheb(x, y, o.x, o.y) <= 1 && app.reach.cost.get(k) < bestCost) {
            bestCost = app.reach.cost.get(k); best = { x, y };
          }
        }
        if (!best) { hint('Cannot reach ' + o.label + ' this round — move closer first.'); return; }
        const path = (best.x === u.x && best.y === u.y) ? [] : SU5.path.extract(app.reach, best.x, best.y);
        u.order = { type: 'move', path: path || [], interactId: o.id };
        S.click(); refresh();
      });
    }

    if (u.cls === 'sapper') {
      mk(`💣 Satchel (${u.satchels})`, 'Throw a satchel charge at a tile. Big bang, no friends nearby please.', () => {
        if (u.satchels <= 0) { hint('No satchel charges left.'); return; }
        app.pending = 'satchel';
        hint('Pick a target tile within ' + D.SATCHEL.throwRange + ' tiles of ' + u.nick + "'s final position.");
      });
    }
    if (u.cls === 'occultist') {
      mk(`🜁 Veil (${u.veils})`, 'Once per mission: every enemy forgets the hunt and returns to patrol.', () => {
        if (u.veils <= 0) { hint('The Veil has already been spent.'); return; }
        u.order = { type: 'veil' };
        S.click(); refresh();
      });
    }
    mk('✕ Clear', 'Clear this operative\'s orders.', () => {
      u.order = null;
      app.pending = null;
      S.click(); refresh();
    }, 'ghost');

    hint(orderSummary(u) || 'Tap a tile to move, an enemy to attack.');
  }

  function orderSummary(u) {
    const o = u.order;
    if (!o) return u.alive ? '' : 'KIA';
    const game = app.game;
    const bits = [];
    if (o.path && o.path.length) bits.push('Move ' + o.path.length);
    if (o.type === 'attack' || o.attackId) {
      const t = game.byId(o.type === 'attack' ? o.targetId : o.attackId);
      if (t) {
        const end = G.plannedEnd(u);
        const info = G.hitInfo(game, u, end.x, end.y, t, t.x, t.y);
        bits.push('Fire at ' + t.label + (info ? ` (${info.immune ? 'immune!' : info.p + '%'})` : ' (no shot!)'));
      }
    }
    if (o.type === 'overwatch') bits.push('Overwatch');
    if (o.type === 'satchel') bits.push('Satchel → blast zone');
    if (o.type === 'veil') bits.push('Cast the Grey Veil');
    if (o.interactId) {
      const obj = game.objectives.find(t => t.id === o.interactId);
      if (obj) bits.push(obj.type === 'demolish' ? 'Sabotage: ' + obj.label : 'Seize: ' + obj.label);
    }
    return bits.join(' → ') || 'Hold';
  }

  // ---- panels -------------------------------------------------------------
  function refresh() {
    const game = app.game;
    if (!game) return;

    el['mission-title'].textContent = game.mission.name;
    el['round-info'].textContent = 'Round ' + game.round;
    if (game.doom !== null) {
      el['doom-info'].textContent = '☠ ' + game.mission.doom.label + ' ' + Math.max(0, game.doom);
      el['doom-info'].classList.remove('hidden');
      el['doom-info'].classList.toggle('critical', game.doom <= 3);
    } else el['doom-info'].classList.add('hidden');

    // unit cards
    const cards = el['unit-cards'];
    cards.innerHTML = '';
    for (const u of game.squad()) {
      const d = document.createElement('div');
      d.className = 'unit-card' + (app.sel === u ? ' selected' : '') + (u.alive ? '' : ' dead');
      const pips = Array.from({ length: u.maxHp }, (_, i) =>
        `<i class="${i < u.hp ? 'on' : ''}"></i>`).join('');
      d.innerHTML = `
        <div class="portrait" style="background:${u.color}">${u.nick[0]}</div>
        <div class="meta">
          <div class="name">${u.nick} <span>${D.CLASSES[u.cls].label}</span></div>
          <div class="pips">${pips}</div>
          <div class="ord">${u.alive ? (orderSummary(u) || 'No orders') : 'KIA'}</div>
        </div>`;
      if (u.alive) d.addEventListener('click', () => select(u));
      cards.appendChild(d);
    }

    // objectives
    el['objectives'].innerHTML = '';
    for (const o of game.objectives) {
      const li = document.createElement('li');
      const active = G.objectiveActive(game, o);
      li.className = o.done ? 'done' : (active ? 'active' : 'locked');
      li.textContent = (o.done ? '☑ ' : active ? '☐ ' : '◌ ') + o.label;
      el['objectives'].appendChild(li);
    }

    // log
    const lg = el['log'];
    lg.innerHTML = game.log.slice(-40).map(l =>
      `<div class="line ${l.kind}"><span>R${l.round}</span> ${l.text}</div>`).join('');
    lg.scrollTop = lg.scrollHeight;

    const playing = game.state === 'playing';
    el['btn-execute'].disabled = playing || game.state !== 'plan';
    el['btn-execute'].textContent = playing ? '… IN PROGRESS' : '▶ EXECUTE';
    el['btn-rewind'].disabled = playing || !game.snapshotData;

    orderButtons();
  }

  // ---- execution ----------------------------------------------------------
  function execute() {
    const game = app.game;
    if (!game || game.state !== 'plan') return;
    app.pending = null;
    app.sel = null;
    app.reach = null;
    G.snapshot(game);
    SU5.ai.planEnemies(game);
    game.state = 'playing';
    game.addLog('— Round ' + game.round + ': execute. —', 'meta');
    app.executor = SU5.sim.makeExecutor(game);
    app.nextStepAt = performance.now() + 300;
    refresh();
  }

  // called from the main loop
  function pump(now) {
    const game = app.game;
    if (!game || game.state !== 'playing' || !app.executor) return;
    if (now < app.nextStepAt) return;
    const r = SU5.sim.step(app.executor);
    for (const ev of r.events) handleEvent(ev);
    app.nextStepAt = now + r.delay;
    if (r.done) {
      app.executor = null;
      refresh();
      app.afterRound();
    } else if (r.events.length) refresh();
  }

  function handleEvent(ev) {
    if (ev.type === 'shot') {
      const w = ev.from.weapon;
      if (w.occult) S.hexbolt(); else S.shot(w.noise <= 4);
      R.addFx({ type: 'tracer', x1: ev.from.x, y1: ev.from.y, x2: ev.to.x, y2: ev.to.y, occult: !!w.occult, dur: 280 });
      if (ev.target) {
        if (ev.immune && ev.hit) {
          R.addFx({ type: 'text', x: ev.target.x, y: ev.target.y, str: 'IMMUNE', color: 'rgba(126,224,192,%A%)', dur: 800 });
        } else if (ev.hit) {
          S.hit();
          R.addFx({ type: 'text', x: ev.target.x, y: ev.target.y, str: '-' + ev.dmg, color: 'rgba(255,120,100,%A%)', dur: 700 });
          if (ev.killed) S.death();
        } else {
          R.addFx({ type: 'text', x: ev.target.x, y: ev.target.y, str: 'miss', color: 'rgba(200,200,200,%A%)', dur: 600 });
        }
      }
    } else if (ev.type === 'alert') {
      S.alert();
      R.addFx({ type: 'text', x: ev.unit.x, y: ev.unit.y, str: 'ALARM!', color: 'rgba(255,90,72,%A%)', dur: 900 });
    } else if (ev.type === 'blast') {
      S.blast();
      R.addFx({ type: 'blast', x: ev.x, y: ev.y, r: ev.r, dur: 650 });
    } else if (ev.type === 'veil') {
      S.veil();
      R.addFx({ type: 'veil', x: ev.unit.x, y: ev.unit.y, dur: 1200 });
    } else if (ev.type === 'interact') {
      S.click();
      R.addFx({ type: 'text', x: ev.unit.x, y: ev.unit.y, str: '✓ ' + ev.obj.label, color: 'rgba(212,185,106,%A%)', dur: 1100 });
    }
  }

  return { init, refresh, pump, select };
})();
