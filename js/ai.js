'use strict';
globalThis.SU5 = globalThis.SU5 || {};

// Enemy order planning. Runs once per round, right before execution, on the
// same information the player had while planning (WeGo style).
SU5.ai = (function () {
  const U = SU5.util, P = SU5.path, G = SU5.game;

  function pathToward(game, unit, tx, ty, stopWhen) {
    const flood = G.moveFlood(game, unit);
    // best reachable tile: exact target if possible, else closest to target
    let best = null, bestScore = Infinity;
    for (const k of flood.cost.keys()) {
      const [x, y] = k.split(',').map(Number);
      const d = U.dist(x, y, tx, ty);
      const score = d * 10 + flood.cost.get(k);
      if (score < bestScore) { bestScore = score; best = { x, y }; }
    }
    if (!best) return null;
    let path = P.extract(flood, best.x, best.y);
    if (!path || !path.length) return null;
    if (stopWhen) {
      for (let i = 0; i < path.length; i++) {
        if (stopWhen(path[i].x, path[i].y)) { path = path.slice(0, i + 1); break; }
      }
    }
    return path;
  }

  function visibleTargets(game, e, fx, fy) {
    return game.liveSquad()
      .map(s => ({ s, info: G.hitInfo(game, e, fx, fy, s, s.x, s.y) }))
      .filter(t => t.info && t.info.dmg > 0);
  }

  function planOne(game, e) {
    e.order = null;

    if (e.state === 'combat') {
      // Shoot the best target we can already hit.
      const targets = visibleTargets(game, e, e.x, e.y);
      if (targets.length) {
        targets.sort((a, b) => (b.info.p * b.info.dmg) - (a.info.p * a.info.dmg));
        e.order = { type: 'attack', targetId: targets[0].s.id };
        return;
      }
      // Otherwise close on the last known position, firing if a shot appears.
      if (e.lastSeen) {
        const stopWhen = (x, y) => visibleTargets(game, e, x, y).length > 0;
        const path = pathToward(game, e, e.lastSeen.x, e.lastSeen.y, stopWhen);
        if (path && path.length) {
          const end = path[path.length - 1];
          const t = visibleTargets(game, e, end.x, end.y);
          e.order = { type: 'move', path };
          if (t.length) {
            t.sort((a, b) => (b.info.p * b.info.dmg) - (a.info.p * a.info.dmg));
            e.order.attackId = t[0].s.id;
          } else if (U.dist(e.x, e.y, e.lastSeen.x, e.lastSeen.y) < 2) {
            e.lastSeen = null; // arrived, found nothing
          }
          return;
        }
      }
      // Nothing to go on: hold on overwatch.
      e.order = { type: 'overwatch' };
      return;
    }

    if (e.state === 'suspicious') {
      if (e.investigate) {
        if (U.dist(e.x, e.y, e.investigate.x, e.investigate.y) < 1.8) {
          e.calm++;
          if (e.calm >= 2) { e.state = 'patrol'; e.investigate = null; e.calm = 0; }
          return; // stand and look around
        }
        const path = pathToward(game, e, e.investigate.x, e.investigate.y);
        if (path && path.length) { e.order = { type: 'move', path }; return; }
        // can't reach the noise: give up next round
        e.calm++;
        if (e.calm >= 2) { e.state = 'patrol'; e.investigate = null; e.calm = 0; }
      }
      return;
    }

    // patrol
    if (e.patrol && e.patrol.length > 1) {
      let wp = e.patrol[e.patrolIdx];
      if (e.x === wp[0] && e.y === wp[1]) {
        e.patrolIdx = (e.patrolIdx + 1) % e.patrol.length;
        wp = e.patrol[e.patrolIdx];
      }
      const path = pathToward(game, e, wp[0], wp[1]);
      if (path && path.length) e.order = { type: 'move', path };
    }
    // static guards: keep facing their assigned direction
  }

  function planEnemies(game) {
    for (const e of game.liveEnemies()) planOne(game, e);
  }

  return { planEnemies };
})();
