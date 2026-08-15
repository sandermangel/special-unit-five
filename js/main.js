'use strict';
globalThis.SU5 = globalThis.SU5 || {};

(function () {
  const D = SU5.data, G = SU5.game, R = SU5.render, S = SU5.sfx;

  const app = {
    game: null,
    sel: null,
    hover: null,
    reach: null,
    pending: null,
    executor: null,
    nextStepAt: 0,
    overlayOpen: true,
    restartMission,
    toMenu,
    afterRound,
  };

  const overlay = document.getElementById('overlay');
  const inner = document.getElementById('overlay-inner');

  function unlocked() {
    try { return Number(localStorage.getItem('su5_unlocked') || 0); } catch (e) { return D.MISSIONS.length - 1; }
  }
  function unlock(idx) {
    try { localStorage.setItem('su5_unlocked', String(Math.max(unlocked(), idx))); } catch (e) { /* ignore */ }
  }

  function showOverlay(html) {
    inner.innerHTML = html;
    overlay.classList.remove('hidden');
    app.overlayOpen = true;
  }
  function hideOverlay() {
    overlay.classList.add('hidden');
    app.overlayOpen = false;
  }

  function toMenu() {
    app.game = null;
    setHudVisible(false);
    const un = unlocked();
    const rows = D.MISSIONS.map((m, i) => {
      const locked = i > un;
      return `<button class="mission-row ${locked ? 'locked' : ''}" data-m="${i}" ${locked ? 'disabled' : ''}>
        <span class="num">${String(i + 1).padStart(2, '0')}</span>
        <span class="mname">${m.name}</span>
        <span class="tag">${locked ? 'LOCKED' : (m.doom ? 'TIMED' : '')}</span>
      </button>`;
    }).join('');
    showOverlay(`
      <div class="menu">
        <div class="crest">✠</div>
        <h1>SPECIAL UNIT FIVE</h1>
        <p class="sub">Section V, Special Operations Executive — Occult Countermeasures<br>
        Plan every operative's move. Execute. Watch it unfold. Revise and try again.</p>
        ${rows}
        <p class="hint-line">Tap a tile to move · tap an enemy to attack · stay out of the yellow vision cones.</p>
      </div>`);
    inner.querySelectorAll('.mission-row:not(.locked)').forEach(b =>
      b.addEventListener('click', () => showBriefing(Number(b.dataset.m))));
  }

  function showBriefing(idx) {
    const m = D.MISSIONS[idx];
    showOverlay(`
      <div class="menu briefing">
        <h2>${m.name}</h2>
        <p class="brief-text">${m.briefing.replace(/\n\n/g, '</p><p class="brief-text">')}</p>
        <ul class="brief-obj">${m.objectives.map(o => `<li>◆ ${o.label}</li>`).join('')}
        ${m.doom ? `<li class="doom">☠ ${m.doom.label} ${m.doom.rounds} rounds</li>` : ''}</ul>
        <div class="btn-row">
          <button class="primary" id="brief-go">COMMENCE OPERATION</button>
          <button class="ghost" id="brief-back">Back</button>
        </div>
      </div>`);
    document.getElementById('brief-go').addEventListener('click', () => startMission(idx));
    document.getElementById('brief-back').addEventListener('click', toMenu);
  }

  function setHudVisible(v) {
    for (const id of ['topbar', 'sidepanel', 'bottombar']) {
      document.getElementById(id).classList.toggle('hidden', !v);
    }
  }

  function startMission(idx) {
    app.game = G.newGame(idx);
    app.sel = null; app.reach = null; app.pending = null; app.executor = null;
    R.clearFx();
    hideOverlay();
    setHudVisible(true);   // HUD must be laid out before the camera measures around it
    R.resize();
    R.fit(app.game);
    app.game.addLog('Insertion complete. ' + app.game.mission.name + ' is a go.', 'meta');
    SU5.ui.refresh();
  }

  function restartMission() {
    if (app.game) startMission(app.game.missionIdx);
  }

  function afterRound() {
    const game = app.game;
    if (!game) return;
    if (game.state === 'won') {
      S.win();
      unlock(game.missionIdx + 1);
      const hasNext = game.missionIdx + 1 < D.MISSIONS.length;
      const lost = game.squad().filter(u => !u.alive).length;
      showOverlay(`
        <div class="menu endcard won">
          <h2>OPERATION SUCCESSFUL</h2>
          <p class="brief-text">${game.mission.winText}</p>
          <p class="brief-text dim">${lost === 0 ? 'Everyone comes home. HQ owes you a round.' : lost + ' of the team did not come home.'}</p>
          <div class="btn-row">
            ${hasNext ? '<button class="primary" id="end-next">NEXT OPERATION</button>' : ''}
            <button class="ghost" id="end-menu">Mission Select</button>
          </div>
        </div>`);
      if (hasNext) document.getElementById('end-next').addEventListener('click', () => showBriefing(game.missionIdx + 1));
      document.getElementById('end-menu').addEventListener('click', toMenu);
    } else if (game.state === 'lost') {
      S.lose();
      showOverlay(`
        <div class="menu endcard lost">
          <h2>OPERATION FAILED</h2>
          <p class="brief-text">${game.loseReason || 'The plan came apart.'}</p>
          <div class="btn-row">
            <button class="primary" id="end-rewind">REVISE THE PLAN</button>
            <button class="ghost" id="end-restart">Restart Mission</button>
            <button class="ghost" id="end-menu">Mission Select</button>
          </div>
        </div>`);
      document.getElementById('end-rewind').addEventListener('click', () => {
        if (G.rewind(game)) {
          // dead units back on their feet, orders preserved for tweaking
          hideOverlay();
          R.clearFx();
          SU5.ui.refresh();
        }
      });
      document.getElementById('end-restart').addEventListener('click', () => { hideOverlay(); restartMission(); });
      document.getElementById('end-menu').addEventListener('click', toMenu);
    } else {
      SU5.ui.refresh();
    }
  }

  function loop(now) {
    if (app.game) {
      SU5.ui.pump(now);
      R.draw(app.game, { sel: app.sel, hover: app.hover, reach: app.reach });
    }
    requestAnimationFrame(loop);
  }

  // boot
  R.init(document.getElementById('game'), () => { if (app.game) R.fit(app.game); });
  SU5.ui.init(app);
  toMenu();
  requestAnimationFrame(loop);
})();
