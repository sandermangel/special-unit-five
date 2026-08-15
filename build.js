#!/usr/bin/env node
'use strict';
// Bundles the game into one self-contained HTML file with no external requests.
// Usage: node build.js [outfile]   (default: dist/special-unit-five.html)

const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const out = process.argv[2] || path.join(ROOT, 'dist', 'special-unit-five.html');

const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(ROOT, 'css', 'style.css'), 'utf8');

// Pull script sources in the order index.html lists them.
const scripts = [...html.matchAll(/<script src="([^"]+)"><\/script>/g)].map(m => m[1]);
if (!scripts.length) throw new Error('no <script src> tags found in index.html');

// A literal </script> inside JS would close the inline tag early.
const guard = s => s.replace(/<\/script>/gi, '<\\/script>');

const js = scripts.map(src => {
  const code = fs.readFileSync(path.join(ROOT, src), 'utf8');
  return `/* ===== ${src} ===== */\n${guard(code)}`;
}).join('\n');

// Body markup: everything between <body> and the first <script>.
const body = html
  .slice(html.indexOf('<body>') + 6, html.indexOf('<script'))
  .trim();

const bundle = `<title>Special Unit Five</title>
<style>
/* Single-theme by design: a night operation has no light mode. The ground is
   painted explicitly so the page holds on any host background. */
${css}
</style>

${body}

<script>
${js}
</script>
`;

fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, bundle);
console.log(`built ${path.relative(ROOT, out)} — ${(bundle.length / 1024).toFixed(1)} KB, ${scripts.length} modules inlined`);
