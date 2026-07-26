/* Monta o jogo num único arquivo HTML autocontido.
   Uso: node build.js                                                   */
const fs = require('fs');
const path = require('path');

const R = f => fs.readFileSync(path.join(__dirname, f), 'utf8');

const assets = R('assets/assets.json').trim();
const js = ['src/g1-core.js', 'src/g2-sim.js', 'src/g3-render.js'].map(R).join('\n\n');

let html = R('src/index.template.html')
  .replace('__ASSETS__', () => assets)
  .replace('__GAME_JS__', () => `(function(){'use strict';\n${js}\n})();`);

/* Subresource Integrity no script do CDN (r128 · cdnjs) */
html = html.replace(
  '<script src="https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js"></script>',
  '<script src="https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js" ' +
  'integrity="sha384-CI3ELBVUz9XQO+97x6nwMDPosPR5XvsxW2ua7N1Xeygeh1IxtgqtCkGfQY9WWdHu" ' +
  'crossorigin="anonymous" referrerpolicy="no-referrer"></script>'
);

if (html.includes('__ASSETS__') || html.includes('__GAME_JS__'))
  throw new Error('placeholder não substituído');

/* index.html na raiz: é o que o GitHub Pages serve direto */
const out = path.join(__dirname, 'index.html');
fs.writeFileSync(out, html);
console.log(`index.html · ${(fs.statSync(out).size / 1024).toFixed(1)} KB`);
