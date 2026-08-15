'use strict';
globalThis.SU5 = globalThis.SU5 || {};

SU5.util = (function () {
  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function dist(x0, y0, x1, y1) { return Math.hypot(x1 - x0, y1 - y0); }
  function cheb(x0, y0, x1, y1) { return Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)); }
  function key(x, y) { return x + ',' + y; }
  function roll(pct) { return Math.random() * 100 < pct; }
  function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
  function deepClone(o) { return JSON.parse(JSON.stringify(o)); }

  // Angle (radians) between vector a and b; returns PI if either is zero.
  function vecAngle(ax, ay, bx, by) {
    const la = Math.hypot(ax, ay), lb = Math.hypot(bx, by);
    if (la < 1e-6 || lb < 1e-6) return Math.PI;
    const d = clamp((ax * bx + ay * by) / (la * lb), -1, 1);
    return Math.acos(d);
  }

  let uidCounter = 0;
  function uid(prefix) { return (prefix || 'id') + '_' + (++uidCounter); }

  return { clamp, lerp, dist, cheb, key, roll, pick, deepClone, vecAngle, uid };
})();
