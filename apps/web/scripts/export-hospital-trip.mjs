// Render the same route component for a network-free, script-free demo.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

const root = new URL('../', import.meta.url);
const output = new URL('../../output/', root);
const read = path => readFile(new URL(path, root));
const data = async (type, path) => `data:${type};base64,${(await read(path)).toString('base64')}`;
const fonts = [
  ['Source Sans 3 Variable', '200 900', '@fontsource-variable/source-sans-3', 'source-sans-3-latin-wght-normal'],
  ['Baskervville', '400', '@fontsource/baskervville', 'baskervville-latin-400-normal'],
];
const assets = [];
const licenses = [];
for (const [family, weight, directory, file] of fonts) {
  const folder = `node_modules/${directory}`;
  const src = await data('font/woff2', `${folder}/files/${file}.woff2`);
  assets.push(`@font-face{font-family:"${family}";font-weight:${weight};src:url(${src}) format("woff2")}`);
  licenses.push(await read(`${folder}/LICENSE`));
}
for (const name of ['streets', 'dry', 'flooded', 'clear-drains']) {
  const image = await data('image/webp', `public/map/hospital-${name}.webp`);
  assets.push(`[data-layer="${name}"]{background:center/cover no-repeat url(${image})}`);
}
const vite = await createServer({
  root: fileURLToPath(root),
  mode: 'standalone',
  configFile: false,
  envDir: false,
  define: { 'import.meta.env.VITE_SIMULATOR_URL': '""' },
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  optimizeDeps: { noDiscovery: true },
});
let views;
try {
  const { HospitalTrip } = await vite.ssrLoadModule('/src/features/landing/HospitalTrip.tsx');
  // Fragment links already point to these IDs. With no hash the last view is visible.
  views = ['flooded', 'clear-drains', 'dry'].map(view => {
    const id = view === 'dry' ? '/hospital' : `/hospital/${view}`;
    return `<div id="${id}">${renderToStaticMarkup(createElement(HospitalTrip, { view }))}</div>`;
  }).join('\n');
} finally {
  await vite.close();
}
if (views.includes('trip-tools') || views.includes('<picture') || !views.includes('data-layer="streets"')) {
  throw new Error('The portable trip must contain only embedded maps and local actions.');
}

const file = new URL('Flud-judge-demo.html', output);
await mkdir(output, { recursive: true });
await writeFile(file, `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:">
<title>flŭd · A hospital trip in Houston</title>
<!-- ${licenses.join('\n')} -->
<style>
${assets.join('\n')}
*{box-sizing:border-box;margin:0}
html{background:#0a151c;color:#f1f0e7;font:16px/1.5 "Source Sans 3 Variable",Arial,sans-serif}
a{color:inherit;text-decoration:none}
a:focus-visible{outline:2px solid #acf6eb;outline-offset:2px}
h1{font-family:Baskervville,serif;font-weight:400;letter-spacing:-.035em;text-wrap:balance}
.landing-header,.landing-footer{position:fixed;inset:0 0 auto;z-index:5;display:flex;align-items:center;justify-content:space-between}
.landing-brand{display:flex;align-items:center;gap:10px;font-weight:650;letter-spacing:-.02em;min-height:44px}
.landing-footer{inset:auto 0 0;padding:11px 22px}
.offline-label{color:#bbd4df;font-size:15px}
[data-layer]{position:absolute;inset:0}
main>div:not(:last-child),main>div:target~div:last-child{display:none}
main>div:not(:last-child):target{display:block}
${await read('src/features/landing/hospital-trip.css')}
@media(max-width:440px){.offline-label{font-size:13px}}
</style></head>
<body class="landing comparing">
<header class="landing-header"><div class="landing-brand"><img src="${await data('image/png','public/flud-logo.png')}" width="32" height="32" alt="">flŭd<span>Houston flood simulator</span></div><p class="offline-label">Saved trip · Houston, TX</p></header>
<main>${views}</main>
<footer class="landing-footer"><span>Houston, Texas</span><span>Overture Maps · © OpenStreetMap contributors · USGS</span></footer>
</body></html>\n`);
console.log(`Saved ${fileURLToPath(file)}`);
