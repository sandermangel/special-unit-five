'use strict';
globalThis.SU5 = globalThis.SU5 || {};

// Isometric projection helpers. World tile (x,y) -> screen-space (pre-camera).
SU5.iso = (function () {
  const TILE_W = 64, TILE_H = 32;
  const HW = TILE_W / 2, HH = TILE_H / 2;

  // Center of tile (x,y) in world pixels.
  function toScreen(x, y) {
    return { x: (x - y) * HW, y: (x + y) * HH };
  }

  // World pixels -> fractional tile coords.
  function toTile(sx, sy) {
    const x = (sx / HW + sy / HH) / 2;
    const y = (sy / HH - sx / HW) / 2;
    return { x, y };
  }

  // Diamond path for the tile at (x,y), centered on its projected point.
  function diamondPath(ctx, x, y, inset) {
    const p = toScreen(x, y);
    const w = HW - (inset || 0), h = HH - (inset || 0) * 0.5;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - h);
    ctx.lineTo(p.x + w, p.y);
    ctx.lineTo(p.x, p.y + h);
    ctx.lineTo(p.x - w, p.y);
    ctx.closePath();
  }

  return { TILE_W, TILE_H, HW, HH, toScreen, toTile, diamondPath };
})();
