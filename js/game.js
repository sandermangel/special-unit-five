'use strict';
globalThis.SU5 = globalThis.SU5 || {};

SU5.game = (function () {
  const U = SU5.util, D = SU5.data, P = SU5.path;

  function makeUnit(spec, side) {
    const def = side === 'squad' ? D.CLASSES[spec.cls] : D.ENEMIES[spec.type];
    const weapon = D.WEAPONS[def.weapon];
    return {
      id: U.uid(side),
      side,
      cls: side === 'squad' ? spec.cls : spec.type,
      key: spec.key || null,
      label: side === 'squad' ? spec.name : def.label,
      nick: spec.nick || null,
      x: spec.x, y: spec.y,
      rx: spec.x, ry: spec.y, // render position (interpolated)
      hp: def.hp, maxHp: def.hp,
      move: def.move,
      weaponId: def.weapon,
      weapon,
      initiative: def.initiative,
      vision: def.vision || 0,
      ethereal: !!def.ethereal,
      color: def.color,
      alive: true,
      facing: spec.facing ? [spec.facing[0], spec.facing[1]] : [0, 1],
      patrol: spec.patrol ? spec.patrol.map(p => [p[0], p[1]]) : null,
      patrolIdx: 0,
      state: side === 'enemy' ? 'patrol' : null, // patrol | suspicious | combat
      investigate: null,   // {x,y} noise to check out
      lastSeen: null,      // {x,y} last known squad position
      calm: 0,             // rounds without contact, for de-escalation
      satchels: def.satchels || 0,
      veils: def.veils || 0,
      order: null,         // planned order for the coming round
      owShotsLeft: 0,      // overwatch ammo during execution
      waits: 0,            // collision wait counter during execution
    };
  }

  function newGame(missionIdx) {
    const mission = D.MISSIONS[missionIdx];
    const grid = [];
    const extracts = [];
    for (let y = 0; y < mission.map.length; y++) {
      const row = [];
      for (let x = 0; x < mission.map[y].length; x++) {
        const ch = mission.map[y][x];
        const def = D.TILES[ch];
        if (!def) throw new Error('Unknown tile "' + ch + '" at ' + x + ',' + y);
        row.push({ ch, name: def.name, walk: def.walk, los: def.los, cover: def.cover, prop: def.prop || null });
        if (def.extract) extracts.push({ x, y });
      }
      grid.push(row);
    }

    const game = {
      missionIdx,
      mission,
      w: grid[0].length,
      h: grid.length,
      grid,
      extracts,
      units: [],
      objectives: mission.objectives.map(o => Object.assign({ done: false }, o)),
      round: 1,
      doom: mission.doom ? mission.doom.rounds : null,
      state: 'plan', // plan | playing | won | lost
      loseReason: null,
      log: [],
      snapshotData: null,

      inBounds(x, y) { return x >= 0 && y >= 0 && x < this.w && y < this.h; },
      tileAt(x, y) { return this.inBounds(x, y) ? this.grid[y][x] : null; },
      unitAt(x, y) { return this.units.find(u => u.alive && u.x === x && u.y === y) || null; },
      squad() { return this.units.filter(u => u.side === 'squad'); },
      enemies() { return this.units.filter(u => u.side === 'enemy'); },
      liveSquad() { return this.units.filter(u => u.side === 'squad' && u.alive); },
      liveEnemies() { return this.units.filter(u => u.side === 'enemy' && u.alive); },
      byId(id) { return this.units.find(u => u.id === id) || null; },

      addLog(text, kind) {
        this.log.push({ round: this.round, text, kind: kind || 'info' });
        if (this.log.length > 120) this.log.shift();
      },
    };

    for (let i = 0; i < D.SQUAD.length; i++) {
      const s = mission.squadStarts[i];
      game.units.push(makeUnit(Object.assign({ x: s[0], y: s[1] }, D.SQUAD[i]), 'squad'));
    }
    for (const e of mission.enemies) {
      const u = makeUnit(e, 'enemy');
      if (u.patrol && u.patrol.length > 1) {
        const wp = u.patrol[1 % u.patrol.length];
        setFacingToward(u, wp[0], wp[1]);
        u.patrolIdx = 1 % u.patrol.length;
      }
      game.units.push(u);
    }
    return game;
  }

  function setFacingToward(u, x, y) {
    const dx = x - u.x, dy = y - u.y;
    if (dx === 0 && dy === 0) return;
    const l = Math.hypot(dx, dy);
    u.facing = [dx / l, dy / l];
  }

  // Planning-time movement: squad may path through squadmates (they move too),
  // never through enemies or blocked tiles. Enemies path around everyone.
  function moveFlood(game, unit) {
    const isOpen = (x, y) => {
      const t = game.tileAt(x, y);
      if (!t || !t.walk) return false;
      const occ = game.unitAt(x, y);
      if (occ && occ !== unit && occ.side !== unit.side) return false;
      return true;
    };
    return P.flood(game, unit.x, unit.y, unit.move, isOpen);
  }

  // Where a unit will stand at end of round given its planned order.
  function plannedEnd(unit) {
    const o = unit.order;
    if (o && o.path && o.path.length) return o.path[o.path.length - 1];
    return { x: unit.x, y: unit.y };
  }

  // Hit chance for shooter firing from (fx,fy) at target standing at (tx,ty).
  // Returns null if out of range or no LOS. { p, dmg, cover, immune }
  function hitInfo(game, shooter, fx, fy, target, tx, ty, opts) {
    opts = opts || {};
    const w = shooter.weapon;
    const d = U.dist(fx, fy, tx, ty);
    if (d > w.range + 1e-9) return null;
    if (!P.hasLOS(game, fx, fy, tx, ty)) return null;
    let acc = w.acc - d * w.falloff;
    if (w.minRange && d < w.minRange) acc -= 25;
    let cover = false;
    if (!w.ignoreCover && P.hasCover(game, fx, fy, tx, ty)) { acc -= 30; cover = true; }
    if (opts.overwatch) acc -= 10;
    const immune = target.ethereal && !w.occult;
    return { p: U.clamp(Math.round(acc), 5, 95), dmg: immune ? 0 : w.dmg, cover, immune };
  }

  // Objectives ------------------------------------------------------------
  function objectiveActive(game, obj) {
    if (obj.done) return false;
    if (obj.after) return obj.after.every(id => game.objectives.find(o => o.id === id)?.done);
    return true;
  }

  function mandatoryRemaining(game) {
    return game.objectives.filter(o => !o.done);
  }

  function checkWinLose(game) {
    if (game.state === 'won' || game.state === 'lost') return;
    // kill objectives complete the moment their target dies
    for (const o of game.objectives) {
      if (o.type === 'kill' && !o.done) {
        const t = game.units.find(u => u.side === 'enemy' && u.key === o.target);
        if (t && !t.alive) {
          o.done = true;
          game.addLog('Objective complete: ' + o.label + '.', 'good');
        }
      }
    }
    // extraction objective resolves itself when it's the only one left
    for (const o of game.objectives) {
      if (o.type === 'extract' && !o.done && objectiveActive(game, o)) {
        const alive = game.liveSquad();
        if (alive.length && alive.every(u => game.tileAt(u.x, u.y).ch === 'X')) {
          o.done = true;
          game.addLog('The team slips away. Extraction complete.', 'good');
        }
      }
    }
    if (game.objectives.every(o => o.done)) { game.state = 'won'; return; }
    if (game.liveSquad().length === 0) {
      game.state = 'lost';
      game.loseReason = 'The whole team is down. HQ marks Special Unit Five missing in action.';
      return;
    }
    if (game.doom !== null && game.doom <= 0) {
      game.state = 'lost';
      game.loseReason = game.mission.loseTextDoom || 'Time has run out.';
    }
  }

  // Noise: alert enemies within radius of (x,y).
  function makeNoise(game, x, y, radius, sourceSide) {
    if (sourceSide !== 'squad') return;
    for (const e of game.liveEnemies()) {
      if (U.dist(e.x, e.y, x, y) <= radius) {
        if (e.state === 'patrol') {
          e.state = 'suspicious';
          e.investigate = { x, y };
        } else if (e.state === 'suspicious') {
          e.investigate = { x, y };
        }
      }
    }
  }

  // Can enemy e see squad unit s right now?
  function enemySees(game, e, s) {
    const d = U.dist(e.x, e.y, s.x, s.y);
    if (e.state === 'combat') {
      return d <= 10 && P.hasLOS(game, e.x, e.y, s.x, s.y);
    }
    const range = e.state === 'suspicious' ? Math.max(6, e.vision - 1) : e.vision;
    if (d > range) return false;
    if (!P.hasLOS(game, e.x, e.y, s.x, s.y)) return false;
    if (e.state === 'suspicious') return true; // on edge: looking everywhere
    // patrol: 120 degree cone toward facing
    return U.vecAngle(e.facing[0], e.facing[1], s.x - e.x, s.y - e.y) <= Math.PI / 3 + 1e-9;
  }

  // Run detection; newly-spotted squad members flip enemies to combat and
  // raise nearby friends. Returns list of enemies that just spotted someone.
  function detect(game) {
    const spotted = [];
    for (const e of game.liveEnemies()) {
      for (const s of game.liveSquad()) {
        if (enemySees(game, e, s)) {
          e.lastSeen = { x: s.x, y: s.y };
          e.calm = 0;
          if (e.state !== 'combat') {
            e.state = 'combat';
            spotted.push(e);
            // shout: nearby friends join the fight
            for (const f of game.liveEnemies()) {
              if (f !== e && U.dist(e.x, e.y, f.x, f.y) <= 6 && f.state !== 'combat') {
                f.state = 'combat';
                f.lastSeen = { x: s.x, y: s.y };
              }
            }
          }
        }
      }
    }
    return spotted;
  }

  // Snapshot / rewind ------------------------------------------------------
  const SNAP_UNIT_FIELDS = ['x', 'y', 'hp', 'alive', 'facing', 'patrolIdx', 'state',
    'investigate', 'lastSeen', 'calm', 'satchels', 'veils', 'order'];

  function snapshot(game) {
    game.snapshotData = {
      round: game.round,
      doom: game.doom,
      objectives: U.deepClone(game.objectives),
      grid: game.grid.map(row => row.map(t => ({ ch: t.ch, name: t.name, walk: t.walk, los: t.los, cover: t.cover, prop: t.prop }))),
      units: game.units.map(u => {
        const s = { id: u.id };
        for (const f of SNAP_UNIT_FIELDS) s[f] = U.deepClone(u[f]);
        return s;
      }),
    };
  }

  function rewind(game) {
    const s = game.snapshotData;
    if (!s) return false;
    game.round = s.round;
    game.doom = s.doom;
    game.objectives = U.deepClone(s.objectives);
    game.grid = s.grid.map(row => row.map(t => Object.assign({}, t)));
    for (const su of s.units) {
      const u = game.byId(su.id);
      for (const f of SNAP_UNIT_FIELDS) u[f] = U.deepClone(su[f]);
      u.rx = u.x; u.ry = u.y;
      if (u.side === 'enemy') u.order = null;
    }
    game.state = 'plan';
    game.loseReason = null;
    game.addLog('— Plan revised. The clock winds back. —', 'meta');
    return true;
  }

  return {
    newGame, makeUnit, moveFlood, plannedEnd, hitInfo, setFacingToward,
    objectiveActive, mandatoryRemaining, checkWinLose, makeNoise,
    enemySees, detect, snapshot, rewind,
  };
})();
