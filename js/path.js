'use strict';
globalThis.SU5 = globalThis.SU5 || {};

SU5.path = (function () {
  const U = SU5.util;
  const DIRS = [
    [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
    [1, 1, 1.5], [1, -1, 1.5], [-1, 1, 1.5], [-1, -1, 1.5],
  ];

  // Dijkstra flood from (sx,sy) up to `budget` cost. isOpen(x,y) says whether a
  // tile can be entered. Diagonals cannot cut corners. Returns
  // { cost: Map(key->cost), prev: Map(key->key) }.
  function flood(game, sx, sy, budget, isOpen) {
    const cost = new Map(), prev = new Map();
    cost.set(U.key(sx, sy), 0);
    const open = [{ x: sx, y: sy, c: 0 }];
    while (open.length) {
      let bi = 0;
      for (let i = 1; i < open.length; i++) if (open[i].c < open[bi].c) bi = i;
      const cur = open.splice(bi, 1)[0];
      const ck = U.key(cur.x, cur.y);
      if (cur.c > (cost.get(ck) ?? Infinity)) continue;
      for (const [dx, dy, dc] of DIRS) {
        const nx = cur.x + dx, ny = cur.y + dy;
        if (!game.inBounds(nx, ny) || !isOpen(nx, ny)) continue;
        if (dx !== 0 && dy !== 0) {
          // no corner cutting: both orthogonal neighbours must be open
          if (!isOpen(cur.x + dx, cur.y) || !isOpen(cur.x, cur.y + dy)) continue;
        }
        const nc = cur.c + dc;
        if (nc > budget + 1e-9) continue;
        const nk = U.key(nx, ny);
        if (nc < (cost.get(nk) ?? Infinity)) {
          cost.set(nk, nc);
          prev.set(nk, ck);
          open.push({ x: nx, y: ny, c: nc });
        }
      }
    }
    return { cost, prev };
  }

  // Extract path (list of {x,y}, excluding start) from a flood result.
  function extract(flood, tx, ty) {
    let k = SU5.util.key(tx, ty);
    if (!flood.cost.has(k)) return null;
    const out = [];
    while (flood.prev.has(k)) {
      const [x, y] = k.split(',').map(Number);
      out.push({ x, y });
      k = flood.prev.get(k);
    }
    out.reverse();
    return out;
  }

  // Supercover-ish line of tiles from (x0,y0) to (x1,y1), inclusive.
  function line(x0, y0, x1, y1) {
    const tiles = [];
    const dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0);
    const n = Math.max(dx, dy);
    if (n === 0) return [{ x: x0, y: y0 }];
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      tiles.push({ x: Math.round(x0 + (x1 - x0) * t), y: Math.round(y0 + (y1 - y0) * t) });
    }
    return tiles;
  }

  // True if nothing LOS-blocking sits strictly between the endpoints.
  function hasLOS(game, x0, y0, x1, y1) {
    const tiles = line(x0, y0, x1, y1);
    for (let i = 1; i < tiles.length - 1; i++) {
      const t = game.tileAt(tiles[i].x, tiles[i].y);
      if (!t || t.los) return false;
    }
    return true;
  }

  // Does the target at (tx,ty) enjoy cover against a shooter at (sx,sy)?
  // True when a cover object sits orthogonally adjacent to the target,
  // roughly in the direction of the shooter.
  function hasCover(game, sx, sy, tx, ty) {
    const toShooterX = sx - tx, toShooterY = sy - ty;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const t = game.tileAt(tx + dx, ty + dy);
      if (!t || !t.cover) continue;
      if (U.vecAngle(dx, dy, toShooterX, toShooterY) < Math.PI * 0.45) return true;
    }
    return false;
  }

  return { flood, extract, line, hasLOS, hasCover };
})();
