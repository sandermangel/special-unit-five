'use strict';
globalThis.SU5 = globalThis.SU5 || {};

SU5.render = (function () {
  const ISO = SU5.iso, U = SU5.util, P = SU5.path, G = SU5.game;
  const HW = ISO.HW, HH = ISO.HH;

  let canvas = null, ctx = null;
  const camera = { ox: 0, oy: 0, scale: 1 };
  let fxList = [];
  let onResize = null;

  function init(cv, resizeHook) {
    canvas = cv;
    ctx = cv.getContext('2d');
    onResize = resizeHook || null;
    resize();
    let t = null;
    window.addEventListener('resize', () => {
      clearTimeout(t);
      t = setTimeout(() => { resize(); if (onResize) onResize(); }, 120);
    });
  }

  function resize() {
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.floor(canvas.clientWidth * dpr);
    canvas.height = Math.floor(canvas.clientHeight * dpr);
    camera.dpr = dpr;
  }

  // The playable area is what the HUD does not cover, measured from the live
  // layout so it stays correct across breakpoints.
  function viewport() {
    const dpr = camera.dpr || 1;
    const vw = canvas.width, vh = canvas.height;
    let top = 0, bottom = vh, right = vw;
    const px = id => {
      const e = document.getElementById(id);
      if (!e || e.classList.contains('hidden')) return null;
      const r = e.getBoundingClientRect();
      return r.width && r.height ? r : null;
    };
    const tb = px('topbar'); if (tb) top = tb.height * dpr;
    const bb = px('bottombar'); if (bb) bottom = vh - bb.height * dpr;
    const sp = px('sidepanel');
    if (sp) right = Math.min(right, (sp.left - 8) * dpr);
    if (bottom - top < vh * 0.35) { top = 0; bottom = vh; } // HUD too tall: ignore
    if (right < vw * 0.45) right = vw;
    return { x0: 0, x1: right, y0: top, y1: bottom };
  }

  function fit(game) {
    // project all four map corners, fit inside the HUD-free area
    const pts = [ISO.toScreen(0, 0), ISO.toScreen(game.w, 0), ISO.toScreen(0, game.h), ISO.toScreen(game.w, game.h)];
    const minX = Math.min(...pts.map(p => p.x)) - HW, maxX = Math.max(...pts.map(p => p.x)) + HW;
    const minY = Math.min(...pts.map(p => p.y)) - 60, maxY = Math.max(...pts.map(p => p.y)) + HH;
    const v = viewport();
    const availW = Math.max(80, v.x1 - v.x0), availH = Math.max(80, v.y1 - v.y0);
    const scale = Math.min(availW / (maxX - minX), availH / (maxY - minY)) * 0.96;
    camera.scale = U.clamp(scale, 0.28, 2.2);
    camera.ox = (v.x0 + v.x1) / 2 - ((minX + maxX) / 2) * camera.scale;
    camera.oy = (v.y0 + v.y1) / 2 - ((minY + maxY) / 2) * camera.scale;
  }

  function screenToTile(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const dpr = camera.dpr || 1;
    const sx = ((clientX - rect.left) * dpr - camera.ox) / camera.scale;
    const sy = ((clientY - rect.top) * dpr - camera.oy) / camera.scale;
    const t = ISO.toTile(sx, sy);
    return { x: Math.round(t.x), y: Math.round(t.y) };
  }

  function addFx(fx) {
    fx.t0 = performance.now();
    fxList.push(fx);
  }
  function clearFx() { fxList = []; }

  function hash(x, y) {
    let h = (x * 374761393 + y * 668265263) | 0;
    h = (h ^ (h >> 13)) * 1274126177;
    return ((h ^ (h >> 16)) >>> 0) / 4294967295;
  }

  // ---- tile ground -------------------------------------------------------
  const GROUND = {
    grass:   ['#31402a', '#36452d', '#2d3b27'],
    dirt:    ['#4a4032', '#514637', '#453b2e'],
    wood:    ['#4d3d28', '#52412b', '#473825'],
    stone:   ['#3a3d42', '#3e4147', '#35383d'],
    ritual:  ['#2c2333', '#302637', '#281f2e'],
    extract: ['#31402a', '#36452d', '#2d3b27'],
    rubble:  ['#413a30', '#463f34', '#3c352b'],
    water:   ['#1d3340', '#1f3745', '#1b2f3b'],
  };

  function drawGround(game, t, x, y) {
    let pal = GROUND[t.name] || GROUND.stone;
    if (t.ch === 'X' && game.mission.indoor) pal = GROUND.stone;
    const c = pal[Math.floor(hash(x, y) * pal.length)];
    ISO.diamondPath(ctx, x, y, 0);
    ctx.fillStyle = c;
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.18)';
    ctx.lineWidth = 1;
    ctx.stroke();
    if (t.name === 'grass' && hash(x + 31, y + 7) > 0.72) {
      const p = ISO.toScreen(x, y);
      ctx.strokeStyle = 'rgba(120,150,90,0.5)';
      const gx = p.x + (hash(x, y + 3) - 0.5) * 30, gy = p.y + (hash(x + 9, y) - 0.5) * 12;
      ctx.beginPath(); ctx.moveTo(gx, gy); ctx.lineTo(gx - 2, gy - 5); ctx.moveTo(gx + 3, gy); ctx.lineTo(gx + 4, gy - 4); ctx.stroke();
    }
    if (t.ch === 'X') {
      ISO.diamondPath(ctx, x, y, 6);
      ctx.strokeStyle = 'rgba(212,185,106,0.75)';
      ctx.setLineDash([5, 4]);
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  // ---- prisms (walls, crates, pillars) ------------------------------------
  function prism(x, y, h, wScale, topCol, leftCol, rightCol) {
    const p = ISO.toScreen(x, y);
    const hw = HW * wScale, hh = HH * wScale;
    const N = { x: p.x, y: p.y - hh }, E = { x: p.x + hw, y: p.y }, S = { x: p.x, y: p.y + hh }, W = { x: p.x - hw, y: p.y };
    // left (SW) face
    ctx.fillStyle = leftCol;
    ctx.beginPath(); ctx.moveTo(W.x, W.y); ctx.lineTo(S.x, S.y); ctx.lineTo(S.x, S.y - h); ctx.lineTo(W.x, W.y - h); ctx.closePath(); ctx.fill();
    // right (SE) face
    ctx.fillStyle = rightCol;
    ctx.beginPath(); ctx.moveTo(S.x, S.y); ctx.lineTo(E.x, E.y); ctx.lineTo(E.x, E.y - h); ctx.lineTo(S.x, S.y - h); ctx.closePath(); ctx.fill();
    // top
    ctx.fillStyle = topCol;
    ctx.beginPath(); ctx.moveTo(N.x, N.y - h); ctx.lineTo(E.x, E.y - h); ctx.lineTo(S.x, S.y - h); ctx.lineTo(W.x, W.y - h); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.25)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  function drawProp(game, t, x, y) {
    const p = ISO.toScreen(x, y);
    switch (t.ch === 'R' || t.ch === 'A' ? t.prop : t.name) {
      case 'wall':
        prism(x, y, 40, 1.0, '#565b63', '#3a3e45', '#484d55');
        break;
      case 'pillar': {
        prism(x, y, 52, 0.55, '#5b5f68', '#3c4048', '#4b4f58');
        // faint rune glow
        ctx.fillStyle = 'rgba(126,224,192,' + (0.35 + 0.2 * Math.sin(performance.now() / 500 + x * 3 + y)) + ')';
        ctx.fillRect(p.x - 2, p.y - 38, 4, 10);
        break;
      }
      case 'tree': {
        ctx.fillStyle = 'rgba(0,0,0,0.3)';
        ctx.beginPath(); ctx.ellipse(p.x, p.y + 2, 16, 7, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#3b2d1e';
        ctx.fillRect(p.x - 2.5, p.y - 22, 5, 24);
        const g = hash(x, y);
        for (let i = 0; i < 3; i++) {
          ctx.fillStyle = ['#1f3320', '#25401f', '#1b2c1c'][i];
          ctx.beginPath();
          ctx.ellipse(p.x + (g - 0.5) * 4, p.y - 30 - i * 12, 18 - i * 4.5, 12 - i * 3, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      }
      case 'crate': {
        prism(x, y, 18, 0.62, '#6d5836', '#4a3b24', '#5b4a2d');
        ctx.strokeStyle = 'rgba(0,0,0,0.35)';
        ctx.beginPath(); ctx.moveTo(p.x - 14, p.y - 12); ctx.lineTo(p.x + 14, p.y - 12); ctx.stroke();
        break;
      }
      case 'sandbag': {
        ctx.fillStyle = 'rgba(0,0,0,0.25)';
        ctx.beginPath(); ctx.ellipse(p.x, p.y + 3, 20, 8, 0, 0, Math.PI * 2); ctx.fill();
        for (let i = 0; i < 2; i++) {
          ctx.fillStyle = i ? '#8a7a55' : '#7a6c4b';
          ctx.beginPath(); ctx.ellipse(p.x, p.y - 3 - i * 7, 19 - i * 4, 8 - i * 1.5, 0, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = 'rgba(0,0,0,0.2)'; ctx.stroke();
        }
        break;
      }
      case 'water': {
        ISO.diamondPath(ctx, x, y, 2);
        ctx.fillStyle = 'rgba(90,140,170,0.25)';
        ctx.fill();
        break;
      }
      case 'radio': {
        prism(x, y, 14, 0.5, '#5d4a2e', '#3e321f', '#4d3d26');
        ctx.fillStyle = '#22262b';
        ctx.fillRect(p.x - 8, p.y - 24, 16, 10);
        ctx.fillStyle = '#d4b96a';
        ctx.fillRect(p.x - 5, p.y - 21, 3, 3);
        ctx.strokeStyle = '#9aa2ad';
        ctx.beginPath(); ctx.moveTo(p.x + 6, p.y - 24); ctx.lineTo(p.x + 12, p.y - 44); ctx.stroke();
        ctx.fillStyle = 'rgba(255,80,60,' + (0.4 + 0.4 * Math.sin(performance.now() / 300)) + ')';
        ctx.beginPath(); ctx.arc(p.x + 12, p.y - 44, 2, 0, Math.PI * 2); ctx.fill();
        break;
      }
      case 'radio_wreck': {
        prism(x, y, 8, 0.5, '#33302a', '#221f1b', '#2b2823');
        ctx.strokeStyle = 'rgba(150,150,150,0.35)';
        const tnow = performance.now() / 900;
        ctx.beginPath(); ctx.arc(p.x + Math.sin(tnow) * 3, p.y - 26 - (tnow % 1) * 10, 4 + (tnow % 1) * 4, 0, Math.PI * 2); ctx.stroke();
        break;
      }
      case 'artifact': {
        prism(x, y, 16, 0.42, '#4b4f58', '#33363d', '#3f434b');
        const glow = 0.5 + 0.3 * Math.sin(performance.now() / 400);
        ctx.strokeStyle = 'rgba(126,224,192,' + glow + ')';
        ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.moveTo(p.x, p.y - 22); ctx.lineTo(p.x, p.y - 42); ctx.stroke();
        ctx.lineWidth = 1;
        ctx.fillStyle = 'rgba(126,224,192,0.12)';
        ctx.beginPath(); ctx.ellipse(p.x, p.y - 32, 12, 22, 0, 0, Math.PI * 2); ctx.fill();
        break;
      }
    }
  }

  // Big glowing sigil across the ritual circle.
  function drawRitualSigil(game) {
    const rTiles = [];
    for (let y = 0; y < game.h; y++) for (let x = 0; x < game.w; x++) {
      if (game.grid[y][x].name === 'ritual') rTiles.push({ x, y });
    }
    if (!rTiles.length) return;
    const cx = rTiles.reduce((a, t) => a + t.x, 0) / rTiles.length;
    const cy = rTiles.reduce((a, t) => a + t.y, 0) / rTiles.length;
    const p = ISO.toScreen(cx, cy);
    const glow = 0.25 + 0.12 * Math.sin(performance.now() / 600);
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.scale(1, 0.5);
    ctx.strokeStyle = 'rgba(190,90,220,' + glow + ')';
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(0, 0, 74, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 0, 52, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath();
    for (let i = 0; i <= 3; i++) {
      const a = -Math.PI / 2 + i * (Math.PI * 2 / 3);
      const px = Math.cos(a) * 74, py = Math.sin(a) * 74;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.stroke();
    ctx.restore();
  }

  // ---- vision cones ------------------------------------------------------
  function drawVision(game) {
    for (const e of game.liveEnemies()) {
      let col, range, cone;
      if (e.state === 'combat') { col = 'rgba(210,70,60,0.10)'; range = 10; cone = false; }
      else if (e.state === 'suspicious') { col = 'rgba(230,160,60,0.11)'; range = 6; cone = false; }
      else { col = 'rgba(220,205,120,0.14)'; range = e.vision; cone = true; }
      ctx.fillStyle = col;
      const r = Math.ceil(range);
      for (let y = Math.max(0, e.y - r); y <= Math.min(game.h - 1, e.y + r); y++) {
        for (let x = Math.max(0, e.x - r); x <= Math.min(game.w - 1, e.x + r); x++) {
          if (x === e.x && y === e.y) continue;
          const d = U.dist(e.x, e.y, x, y);
          if (d > range) continue;
          if (cone && U.vecAngle(e.facing[0], e.facing[1], x - e.x, y - e.y) > Math.PI / 3) continue;
          if (!game.grid[y][x].walk && game.grid[y][x].los) continue;
          if (!P.hasLOS(game, e.x, e.y, x, y)) continue;
          ISO.diamondPath(ctx, x, y, 1);
          ctx.fill();
        }
      }
    }
  }

  // ---- plan overlays -----------------------------------------------------
  function drawPlanOverlays(game, sel, reach) {
    if (sel && reach) {
      ctx.fillStyle = 'rgba(140,190,255,0.12)';
      for (const k of reach.cost.keys()) {
        const [x, y] = k.split(',').map(Number);
        if (x === sel.x && y === sel.y) continue;
        ISO.diamondPath(ctx, x, y, 2);
        ctx.fill();
      }
    }
    for (const u of game.liveSquad()) {
      const o = u.order;
      if (!o) continue;
      const emph = sel === u;
      if (o.path && o.path.length) {
        ctx.strokeStyle = emph ? 'rgba(212,185,106,0.95)' : 'rgba(212,185,106,0.45)';
        ctx.lineWidth = emph ? 2.5 : 1.5;
        ctx.setLineDash([6, 5]);
        ctx.beginPath();
        let pp = ISO.toScreen(u.x, u.y);
        ctx.moveTo(pp.x, pp.y);
        for (const st of o.path) { pp = ISO.toScreen(st.x, st.y); ctx.lineTo(pp.x, pp.y); }
        ctx.stroke();
        ctx.setLineDash([]);
        ISO.diamondPath(ctx, o.path[o.path.length - 1].x, o.path[o.path.length - 1].y, 8);
        ctx.strokeStyle = 'rgba(212,185,106,0.9)';
        ctx.stroke();
      }
      const end = G.plannedEnd(u);
      const targetId = o.type === 'attack' ? o.targetId : o.attackId;
      if (targetId) {
        const t = game.byId(targetId);
        if (t && t.alive) {
          const a = ISO.toScreen(end.x, end.y), b = ISO.toScreen(t.x, t.y);
          ctx.strokeStyle = 'rgba(210,80,60,0.85)';
          ctx.lineWidth = 1.8;
          ctx.setLineDash([3, 4]);
          ctx.beginPath(); ctx.moveTo(a.x, a.y - 14); ctx.lineTo(b.x, b.y - 14); ctx.stroke();
          ctx.setLineDash([]);
          const info = G.hitInfo(game, u, end.x, end.y, t, t.x, t.y);
          if (info) {
            ctx.font = 'bold 13px system-ui, sans-serif';
            ctx.fillStyle = info.immune ? '#7ee0c0' : '#ff9d8a';
            ctx.textAlign = 'center';
            ctx.fillText(info.immune ? 'IMMUNE' : info.p + '%', (a.x + b.x) / 2, (a.y + b.y) / 2 - 20);
          }
        }
      }
      if (o.type === 'satchel') {
        const b = ISO.toScreen(o.x, o.y);
        ctx.strokeStyle = 'rgba(255,140,50,0.9)';
        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.scale(1, 0.5);
        ctx.beginPath(); ctx.arc(0, 0, SU5.data.SATCHEL.radius * HW, 0, Math.PI * 2); ctx.stroke();
        ctx.restore();
      }
      if (o.type === 'overwatch') {
        const a = ISO.toScreen(u.x, u.y);
        ctx.strokeStyle = 'rgba(140,190,255,0.7)';
        ctx.save();
        ctx.translate(a.x, a.y);
        ctx.scale(1, 0.5);
        ctx.setLineDash([2, 6]);
        ctx.beginPath(); ctx.arc(0, 0, u.weapon.range * HW, 0, Math.PI * 2); ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }
    }
  }

  // ---- units -------------------------------------------------------------
  function drawCorpse(u) {
    const p = ISO.toScreen(u.rx, u.ry);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath(); ctx.ellipse(p.x, p.y + 2, 15, 6, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = u.side === 'squad' ? '#4a5340' : '#31343a';
    ctx.beginPath(); ctx.ellipse(p.x, p.y, 13, 5, 0.4, 0, Math.PI * 2); ctx.fill();
  }

  function drawUnit(game, u, sel) {
    const p = ISO.toScreen(u.rx, u.ry);
    const bob = u.side === 'enemy' && u.cls === 'shade' ? Math.sin(performance.now() / 300 + u.x) * 2 : 0;

    if (sel === u) {
      ISO.diamondPath(ctx, Math.round(u.rx), Math.round(u.ry), 5);
      ctx.strokeStyle = '#d4b96a';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    // shadow
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath(); ctx.ellipse(p.x, p.y + 3, 9, 4, 0, 0, Math.PI * 2); ctx.fill();

    if (u.cls === 'shade') {
      const a = 0.55 + 0.15 * Math.sin(performance.now() / 250);
      ctx.fillStyle = 'rgba(40,70,80,' + a + ')';
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - 34 + bob);
      ctx.bezierCurveTo(p.x + 12, p.y - 24 + bob, p.x + 8, p.y - 4, p.x + 3, p.y);
      ctx.lineTo(p.x - 3, p.y);
      ctx.bezierCurveTo(p.x - 8, p.y - 4, p.x - 12, p.y - 24 + bob, p.x, p.y - 34 + bob);
      ctx.fill();
      ctx.fillStyle = 'rgba(140,255,220,0.95)';
      ctx.fillRect(p.x - 4, p.y - 27 + bob, 2.5, 2.5);
      ctx.fillRect(p.x + 2, p.y - 27 + bob, 2.5, 2.5);
    } else if (u.cls === 'cultist' || u.cls === 'hierophant') {
      const hgt = u.cls === 'hierophant' ? 30 : 25;
      ctx.fillStyle = u.color;
      ctx.beginPath();
      ctx.moveTo(p.x - 8, p.y);
      ctx.lineTo(p.x - 3, p.y - hgt);
      ctx.lineTo(p.x + 3, p.y - hgt);
      ctx.lineTo(p.x + 8, p.y);
      ctx.closePath(); ctx.fill();
      // hood
      ctx.fillStyle = u.cls === 'hierophant' ? '#5c2a50' : '#2a2230';
      ctx.beginPath(); ctx.arc(p.x, p.y - hgt + 2, 5, Math.PI, 0); ctx.fill();
      if (u.cls === 'hierophant') {
        ctx.strokeStyle = 'rgba(190,90,220,0.9)';
        ctx.beginPath(); ctx.moveTo(p.x - 4, p.y - hgt - 2); ctx.lineTo(p.x - 8, p.y - hgt - 10); ctx.moveTo(p.x + 4, p.y - hgt - 2); ctx.lineTo(p.x + 8, p.y - hgt - 10); ctx.stroke();
        ctx.fillStyle = 'rgba(220,120,255,0.9)';
        ctx.fillRect(p.x - 3, p.y - hgt + 1, 2, 2); ctx.fillRect(p.x + 1, p.y - hgt + 1, 2, 2);
      } else {
        ctx.fillStyle = 'rgba(255,190,120,0.8)';
        ctx.fillRect(p.x - 3, p.y - hgt + 1, 2, 2); ctx.fillRect(p.x + 1, p.y - hgt + 1, 2, 2);
      }
    } else {
      // soldier: legs, torso, head, helmet, weapon
      const isSquad = u.side === 'squad';
      ctx.fillStyle = isSquad ? '#3c4433' : '#26282d';
      ctx.fillRect(p.x - 4, p.y - 10, 3, 10);
      ctx.fillRect(p.x + 1, p.y - 10, 3, 10);
      ctx.fillStyle = u.color;
      ctx.beginPath();
      ctx.moveTo(p.x - 5.5, p.y - 9);
      ctx.lineTo(p.x - 5.5, p.y - 21);
      ctx.arc(p.x, p.y - 21, 5.5, Math.PI, 0);
      ctx.lineTo(p.x + 5.5, p.y - 9);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#c9a179';
      ctx.beginPath(); ctx.arc(p.x, p.y - 28, 4.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = isSquad ? '#4c5a3d' : '#33363c';
      ctx.beginPath(); ctx.arc(p.x, p.y - 29, 5, Math.PI * 1.05, Math.PI * 1.95); ctx.fill();
      // weapon line toward facing
      const fx = u.facing[0] - u.facing[1], fy = (u.facing[0] + u.facing[1]) * 0.5;
      const fl = Math.hypot(fx, fy) || 1;
      ctx.strokeStyle = '#1c1d20';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - 17);
      ctx.lineTo(p.x + (fx / fl) * 11, p.y - 17 + (fy / fl) * 11);
      ctx.stroke();
      ctx.lineWidth = 1;
    }

    // hp pips
    const pipW = 4.5, gap = 1.5;
    const total = u.maxHp * pipW + (u.maxHp - 1) * gap;
    for (let i = 0; i < u.maxHp; i++) {
      ctx.fillStyle = i < u.hp ? (u.side === 'squad' ? '#8fce6e' : '#d05548') : 'rgba(0,0,0,0.5)';
      ctx.fillRect(p.x - total / 2 + i * (pipW + gap), p.y - 40, pipW, 3);
    }
    // enemy state marker
    if (u.side === 'enemy' && u.state !== 'patrol') {
      ctx.font = 'bold 13px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = u.state === 'combat' ? '#ff5a48' : '#f0a94b';
      ctx.fillText(u.state === 'combat' ? '!' : '?', p.x, p.y - 45);
    }
    // overwatch marker
    if ((u.order && u.order.type === 'overwatch') || u.owShotsLeft > 0) {
      ctx.strokeStyle = '#8cbeff';
      ctx.beginPath(); ctx.arc(p.x + 10, p.y - 36, 3.5, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = '#8cbeff';
      ctx.beginPath(); ctx.arc(p.x + 10, p.y - 36, 1.4, 0, Math.PI * 2); ctx.fill();
    }
  }

  // ---- fx ----------------------------------------------------------------
  function drawFx(now) {
    fxList = fxList.filter(fx => now - fx.t0 < (fx.dur || 400));
    for (const fx of fxList) {
      const t = (now - fx.t0) / (fx.dur || 400);
      if (fx.type === 'tracer') {
        const a = ISO.toScreen(fx.x1, fx.y1), b = ISO.toScreen(fx.x2, fx.y2);
        ctx.strokeStyle = fx.occult ? `rgba(126,224,192,${1 - t})` : `rgba(255,230,150,${1 - t})`;
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(a.x, a.y - 17); ctx.lineTo(b.x, b.y - 17); ctx.stroke();
        ctx.lineWidth = 1;
        if (t < 0.4) {
          ctx.fillStyle = 'rgba(255,240,180,' + (1 - t * 2.5) + ')';
          ctx.beginPath(); ctx.arc(a.x, a.y - 17, 4, 0, Math.PI * 2); ctx.fill();
        }
      } else if (fx.type === 'text') {
        const p = ISO.toScreen(fx.x, fx.y);
        ctx.font = 'bold 14px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = fx.color.replace('%A%', String(1 - t));
        ctx.fillText(fx.str, p.x, p.y - 44 - t * 22);
      } else if (fx.type === 'blast') {
        const p = ISO.toScreen(fx.x, fx.y);
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.scale(1, 0.5);
        const r = fx.r * HW * (0.3 + t * 0.9);
        ctx.strokeStyle = `rgba(255,150,60,${1 - t})`;
        ctx.lineWidth = 4 * (1 - t) + 1;
        ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.stroke();
        ctx.fillStyle = `rgba(255,190,90,${0.5 * (1 - t)})`;
        ctx.beginPath(); ctx.arc(0, 0, r * 0.7, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
        ctx.lineWidth = 1;
      } else if (fx.type === 'veil') {
        const p = ISO.toScreen(fx.x, fx.y);
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.scale(1, 0.5);
        ctx.strokeStyle = `rgba(180,190,210,${0.8 * (1 - t)})`;
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(0, 0, t * 600, 0, Math.PI * 2); ctx.stroke();
        ctx.restore();
        ctx.lineWidth = 1;
      }
    }
  }

  // ---- main draw ---------------------------------------------------------
  let lastFrame = 0;
  function draw(game, view) {
    const now = performance.now();
    const dt = Math.min(0.05, (now - lastFrame) / 1000);
    lastFrame = now;

    // interpolate render positions
    for (const u of game.units) {
      const sp = Math.min(1, dt * 9);
      u.rx += (u.x - u.rx) * sp;
      u.ry += (u.y - u.ry) * sp;
      if (Math.abs(u.x - u.rx) < 0.01) u.rx = u.x;
      if (Math.abs(u.y - u.ry) < 0.01) u.ry = u.y;
    }

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = game.mission.indoor ? '#101114' : '#131810';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(camera.scale, 0, 0, camera.scale, camera.ox, camera.oy);

    // ground
    for (let y = 0; y < game.h; y++) for (let x = 0; x < game.w; x++) {
      drawGround(game, game.grid[y][x], x, y);
    }
    drawRitualSigil(game);
    drawVision(game);
    if (game.state === 'plan') drawPlanOverlays(game, view.sel, view.reach);

    // corpses under everything
    for (const u of game.units) if (!u.alive) drawCorpse(u);

    // hover tile
    if (view.hover && game.inBounds(view.hover.x, view.hover.y) && game.state === 'plan') {
      ISO.diamondPath(ctx, view.hover.x, view.hover.y, 2);
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.stroke();
    }

    // props and units in depth order
    const cells = [];
    for (let y = 0; y < game.h; y++) for (let x = 0; x < game.w; x++) {
      const t = game.grid[y][x];
      if (!t.walk || t.prop || t.name === 'water') cells.push({ d: x + y, kind: 'prop', t, x, y });
    }
    for (const u of game.units) {
      if (u.alive) cells.push({ d: u.rx + u.ry + 0.01, kind: 'unit', u });
    }
    cells.sort((a, b) => a.d - b.d);
    for (const c of cells) {
      if (c.kind === 'prop') drawProp(game, c.t, c.x, c.y);
      else drawUnit(game, c.u, view.sel);
    }

    // objective markers
    for (const o of game.objectives) {
      if (o.done || o.x === undefined) continue;
      const p = ISO.toScreen(o.x, o.y);
      const bounce = Math.sin(now / 350) * 3;
      ctx.fillStyle = '#d4b96a';
      ctx.font = 'bold 15px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('◆', p.x, p.y - 54 + bounce);
    }

    drawFx(now);
  }

  return { init, fit, resize, camera, screenToTile, addFx, clearFx, draw };
})();
