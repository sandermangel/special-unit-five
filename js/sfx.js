'use strict';
globalThis.SU5 = globalThis.SU5 || {};

// Tiny procedural WebAudio sound kit. No assets, safe to fail silently.
SU5.sfx = (function () {
  let ctx = null;
  let muted = false;

  function ac() {
    if (muted) return null;
    try {
      if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
      if (ctx.state === 'suspended') ctx.resume();
      return ctx;
    } catch (e) { return null; }
  }

  function noiseBurst(dur, freq, gain, type) {
    const c = ac(); if (!c) return;
    const n = c.createBufferSource();
    const len = Math.floor(c.sampleRate * dur);
    const buf = c.createBuffer(1, len, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2);
    n.buffer = buf;
    const f = c.createBiquadFilter();
    f.type = type || 'lowpass';
    f.frequency.value = freq;
    const g = c.createGain();
    g.gain.setValueAtTime(gain, c.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + dur);
    n.connect(f).connect(g).connect(c.destination);
    n.start();
  }

  function tone(freq, dur, gain, type, slide) {
    const c = ac(); if (!c) return;
    const o = c.createOscillator();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, c.currentTime);
    if (slide) o.frequency.exponentialRampToValueAtTime(slide, c.currentTime + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(gain, c.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + dur);
    o.connect(g).connect(c.destination);
    o.start();
    o.stop(c.currentTime + dur);
  }

  return {
    toggleMute() { muted = !muted; return muted; },
    isMuted() { return muted; },
    shot(silenced) {
      if (silenced) noiseBurst(0.08, 1800, 0.12, 'bandpass');
      else noiseBurst(0.16, 900, 0.3);
    },
    hexbolt() { tone(880, 0.22, 0.1, 'sawtooth', 220); noiseBurst(0.1, 2400, 0.05, 'highpass'); },
    hit() { noiseBurst(0.07, 500, 0.18); },
    death() { tone(160, 0.35, 0.12, 'triangle', 60); },
    blast() { noiseBurst(0.6, 300, 0.5); tone(70, 0.5, 0.25, 'sine', 35); },
    alert() { tone(620, 0.12, 0.1, 'square'); tone(830, 0.12, 0.1, 'square'); },
    click() { tone(300, 0.04, 0.06, 'square'); },
    veil() { tone(520, 0.8, 0.08, 'sine', 130); },
    win() { tone(392, 0.18, 0.1, 'triangle'); setTimeout(() => tone(523, 0.18, 0.1, 'triangle'), 160); setTimeout(() => tone(659, 0.4, 0.12, 'triangle'), 320); },
    lose() { tone(220, 0.4, 0.12, 'triangle', 110); setTimeout(() => tone(147, 0.7, 0.12, 'triangle', 80), 300); },
  };
})();
