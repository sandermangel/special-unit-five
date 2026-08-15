'use strict';
globalThis.SU5 = globalThis.SU5 || {};

// Round executor. Advances the round in small steps so the UI can animate
// each one. Every step() returns { events, delay, done }.
SU5.sim = (function () {
  const U = SU5.util, G = SU5.game, D = SU5.data, P = SU5.path;

  function makeExecutor(game) {
    const ex = {
      game,
      phase: 'start',
      tick: 0,
      maxTicks: 0,
      shooters: [],   // queued action-phase shooters
      done: false,
    };

    // Freeze paths and overwatch ammo.
    for (const u of game.units) {
      if (!u.alive) continue;
      u.waits = 0;
      const o = u.order;
      u.execPath = (o && (o.type === 'move' || o.type === 'attack_move') && o.path) ? o.path.slice()
        : (o && o.path ? o.path.slice() : []);
      u.execStep = 0;
      u.owShotsLeft = (o && o.type === 'overwatch') ? (u.weapon.owShots || 1) : 0;
      if (u.execPath.length) ex.maxTicks = Math.max(ex.maxTicks, u.execPath.length);
    }
    ex.maxTicks = Math.min(ex.maxTicks, 12);
    return ex;
  }

  function fire(game, shooter, target, opts) {
    opts = opts || {};
    const events = [];
    const info = G.hitInfo(game, shooter, shooter.x, shooter.y, target, target.x, target.y, opts);
    G.setFacingToward(shooter, target.x, target.y);
    G.makeNoise(game, shooter.x, shooter.y, shooter.weapon.noise, shooter.side);
    if (shooter.side === 'enemy') {
      // squad hears/spots the shooter implicitly; enemy commits to combat
      shooter.state = 'combat';
    }
    if (!info) {
      events.push({ type: 'shot', from: shooter, to: { x: target.x, y: target.y }, hit: false, text: 'no line' });
      return events;
    }
    const hit = U.roll(info.p);
    const ev = {
      type: 'shot', from: shooter, target, to: { x: target.x, y: target.y },
      hit, dmg: 0, killed: false, immune: info.immune, ow: !!opts.overwatch,
    };
    if (hit && info.immune) {
      ev.dmg = 0;
      game.addLog(`${shortName(shooter)} hits the ${target.label} — the rounds pass straight through.`, 'bad');
    } else if (hit) {
      ev.dmg = info.dmg;
      target.hp -= info.dmg;
      if (target.hp <= 0) {
        target.hp = 0;
        target.alive = false;
        ev.killed = true;
      }
      game.addLog(`${shortName(shooter)}${opts.overwatch ? ' (overwatch)' : ''} hits ${shortName(target)} for ${info.dmg}${ev.killed ? ' — KILLED' : ''}.`, shooter.side === 'squad' ? 'good' : 'bad');
    } else {
      game.addLog(`${shortName(shooter)}${opts.overwatch ? ' (overwatch)' : ''} fires at ${shortName(target)} — miss.`, 'info');
    }
    // being shot at reveals the shooter to the victim's side
    if (shooter.side === 'squad' && target.alive && target.side === 'enemy') {
      target.state = 'combat';
      target.lastSeen = { x: shooter.x, y: shooter.y };
    }
    events.push(ev);
    return events;
  }

  function shortName(u) {
    return u.side === 'squad' ? (u.nick || u.label) : u.label;
  }

  function overwatchChecks(game, movedUnits) {
    const events = [];
    for (const w of game.units) {
      if (!w.alive || w.owShotsLeft <= 0) continue;
      for (const m of movedUnits) {
        if (!m.alive || m.side === w.side) continue;
        if (w.side === 'enemy' && w.state !== 'combat') continue;
        const info = G.hitInfo(game, w, w.x, w.y, m, m.x, m.y, { overwatch: true });
        if (!info || info.dmg <= 0) continue;
        w.owShotsLeft--;
        events.push(...fire(game, w, m, { overwatch: true }));
        break; // one target per tick
      }
    }
    return events;
  }

  function stepMovement(ex) {
    const game = ex.game;
    const events = [];
    const movedUnits = [];
    // squad moves first within a tick, then enemies (initiative flavor)
    const movers = game.units.filter(u => u.alive && u.execPath && u.execStep < u.execPath.length);
    movers.sort((a, b) => (a.side === b.side) ? b.initiative - a.initiative : (a.side === 'squad' ? -1 : 1));
    for (const u of movers) {
      const next = u.execPath[u.execStep];
      const t = game.tileAt(next.x, next.y);
      const occ = game.unitAt(next.x, next.y);
      if (!t || !t.walk || (occ && occ !== u)) {
        u.waits++;
        if (u.waits >= 2) u.execPath = u.execPath.slice(0, u.execStep); // give up
        continue;
      }
      G.setFacingToward(u, next.x, next.y);
      u.x = next.x; u.y = next.y;
      u.execStep++;
      u.waits = 0;
      movedUnits.push(u);
      events.push({ type: 'step', unit: u });
    }
    // detection after everyone shifted one tile
    const spotted = G.detect(game);
    for (const e of spotted) {
      events.push({ type: 'alert', unit: e });
      game.addLog(`${e.label} spots the team! "Alarm!"`, 'bad');
    }
    events.push(...overwatchChecks(game, movedUnits));
    return events;
  }

  function buildActionQueue(ex) {
    const game = ex.game;
    const q = [];
    for (const u of game.units) {
      if (!u.alive || !u.order) continue;
      const o = u.order;
      if (o.type === 'attack') q.push({ unit: u, kind: 'attack', targetId: o.targetId });
      else if (o.type === 'move' && o.attackId) q.push({ unit: u, kind: 'attack', targetId: o.attackId });
      else if (o.type === 'satchel') q.push({ unit: u, kind: 'satchel', x: o.x, y: o.y });
    }
    q.sort((a, b) => (b.unit.initiative - a.unit.initiative) ||
      (a.unit.side === 'squad' ? -1 : 1));
    return q;
  }

  function doSatchel(game, unit, x, y) {
    const events = [];
    if (unit.satchels <= 0) return events;
    unit.satchels--;
    const S = D.SATCHEL;
    G.makeNoise(game, x, y, S.noise, unit.side);
    game.addLog(`${shortName(unit)} lobs a satchel charge!`, 'good');
    const ev = { type: 'blast', x, y, r: S.radius, victims: [] };
    for (const v of game.units) {
      if (!v.alive) continue;
      if (U.dist(v.x, v.y, x, y) <= S.radius) {
        v.hp -= S.dmg;
        const killed = v.hp <= 0;
        if (killed) { v.hp = 0; v.alive = false; }
        ev.victims.push({ unit: v, dmg: S.dmg, killed });
        game.addLog(`${shortName(v)} is caught in the blast (${S.dmg})${killed ? ' — KILLED' : ''}.`, v.side === 'squad' ? 'bad' : 'good');
        if (v.side === 'enemy' && v.alive) { v.state = 'combat'; v.lastSeen = { x: unit.x, y: unit.y }; }
      }
    }
    // demolish terrain: cover objects flattened, demolish objectives completed
    for (let ty = Math.floor(y - 2); ty <= Math.ceil(y + 2); ty++) {
      for (let tx = Math.floor(x - 2); tx <= Math.ceil(x + 2); tx++) {
        if (!game.inBounds(tx, ty) || U.dist(tx, ty, x, y) > S.radius) continue;
        const t = game.tileAt(tx, ty);
        if (t.cover) { t.cover = false; t.walk = true; t.name = 'rubble'; t.ch = ','; }
        if (t.prop === 'radio') { t.prop = 'radio_wreck'; }
      }
    }
    for (const o of game.objectives) {
      if (o.type === 'demolish' && !o.done && U.dist(o.x, o.y, x, y) <= S.radius) {
        o.done = true;
        game.addLog(`Objective complete: ${o.label}.`, 'good');
      }
    }
    events.push(ev);
    return events;
  }

  function stepAction(ex) {
    const game = ex.game;
    while (ex.shooters.length) {
      const a = ex.shooters.shift();
      if (!a.unit.alive) continue;
      if (a.kind === 'satchel') return doSatchel(game, a.unit, a.x, a.y);
      const target = game.byId(a.targetId);
      if (!target || !target.alive) {
        // pick a replacement target of opportunity
        const alt = game.units.filter(v => v.alive && v.side !== a.unit.side)
          .map(v => ({ v, i: G.hitInfo(game, a.unit, a.unit.x, a.unit.y, v, v.x, v.y) }))
          .filter(o => o.i && o.i.dmg > 0)
          .sort((p, q) => (q.i.p * q.i.dmg) - (p.i.p * p.i.dmg));
        if (!alt.length) continue;
        return fire(game, a.unit, alt[0].v);
      }
      return fire(game, a.unit, target);
    }
    return null;
  }

  function stepInteract(ex) {
    const game = ex.game;
    const events = [];
    for (const u of game.liveSquad()) {
      const o = u.order;
      if (!o) continue;
      const wantsInteract = o.type === 'interact' || (o.type === 'move' && o.interactId);
      if (!wantsInteract) continue;
      const objId = o.type === 'interact' ? o.objectiveId : o.interactId;
      const obj = game.objectives.find(t => t.id === objId);
      if (!obj || obj.done || !G.objectiveActive(game, obj)) continue;
      if (U.cheb(u.x, u.y, obj.x, obj.y) <= 1) {
        obj.done = true;
        if (obj.type === 'demolish') {
          const t = game.tileAt(obj.x, obj.y);
          if (t.prop === 'radio') t.prop = 'radio_wreck';
          G.makeNoise(game, obj.x, obj.y, 8, 'squad');
          game.addLog(`${shortName(u)} wrecks the equipment. Objective complete: ${obj.label}.`, 'good');
        } else {
          game.addLog(`${shortName(u)} secures it. Objective complete: ${obj.label}.`, 'good');
        }
        events.push({ type: 'interact', unit: u, obj });
      }
    }
    return events;
  }

  function stepEnd(ex) {
    const game = ex.game;
    // de-escalate combat enemies who have lost all contact
    for (const e of game.liveEnemies()) {
      if (e.state !== 'combat') continue;
      const seesAny = game.liveSquad().some(s => G.enemySees(game, e, s));
      if (seesAny) { e.calm = 0; continue; }
      e.calm++;
      if (e.calm >= 3) {
        e.state = 'suspicious';
        e.investigate = e.lastSeen || { x: e.x, y: e.y };
        e.calm = 0;
      }
    }
    if (game.doom !== null) {
      game.doom--;
      if (game.doom > 0) game.addLog(`${game.mission.doom.label} ${game.doom} round${game.doom === 1 ? '' : 's'}.`, 'doom');
    }
    G.checkWinLose(game);
    // clean up orders for next planning phase
    for (const u of game.units) {
      u.order = null;
      u.execPath = [];
      u.execStep = 0;
      u.owShotsLeft = 0;
    }
    if (game.state === 'plan' || game.state === 'playing') {
      game.state = 'plan';
      game.round++;
    }
  }

  function step(ex) {
    const game = ex.game;
    if (ex.done) return { events: [], delay: 0, done: true };

    if (ex.phase === 'start') {
      const events = [];
      // veil resolves before anything moves
      for (const u of game.liveSquad()) {
        if (u.order && u.order.type === 'veil' && u.veils > 0) {
          u.veils--;
          for (const e of game.liveEnemies()) {
            e.state = 'patrol'; e.investigate = null; e.lastSeen = null; e.calm = 0;
            e.order = null;      // they forget their plans too
            e.execPath = [];     // including the path already frozen for this round
            e.execStep = 0;
            e.owShotsLeft = 0;
          }
          game.addLog(`${shortName(u)} draws the Grey Veil across their minds. The hunt forgets you.`, 'good');
          events.push({ type: 'veil', unit: u });
        }
      }
      ex.phase = ex.maxTicks > 0 ? 'move' : 'actions_build';
      return { events, delay: events.length ? 700 : 80, done: false };
    }

    if (ex.phase === 'move') {
      const events = stepMovement(ex);
      ex.tick++;
      if (ex.tick >= ex.maxTicks) ex.phase = 'actions_build';
      const anyShot = events.some(e => e.type === 'shot');
      return { events, delay: anyShot ? 500 : 240, done: false };
    }

    if (ex.phase === 'actions_build') {
      ex.shooters = buildActionQueue(ex);
      ex.phase = 'actions';
      return { events: [], delay: 60, done: false };
    }

    if (ex.phase === 'actions') {
      const events = stepAction(ex);
      if (events === null) {
        ex.phase = 'interact';
        return { events: [], delay: 60, done: false };
      }
      return { events, delay: 460, done: false };
    }

    if (ex.phase === 'interact') {
      const events = stepInteract(ex);
      ex.phase = 'end';
      return { events, delay: events.length ? 500 : 60, done: false };
    }

    // end
    stepEnd(ex);
    ex.done = true;
    return { events: [{ type: 'roundEnd' }], delay: 200, done: true };
  }

  return { makeExecutor, step };
})();
