import { curatedSamples } from '../public/curated-catalog.js';
import { build } from 'esbuild';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const dest = process.argv[2] ?? 'SAJKO-Pocket-BeatStudio.html';
const read = (path) => readFile(resolve(root, path), 'utf8');
const bundle = async (entry, options = {}) => (await build({
  absWorkingDir: root, target: ['chrome109'], platform: 'browser', entryPoints: [entry],
  bundle: true, format: 'iife', write: false, minify: true, legalComments: 'inline', ...options,
})).outputFiles[0].text;
const externalEncoder = {
  name: 'unmodified-encoder',
  setup(builder) {
    builder.onResolve({ filter: /^\.\/lame-encoder\.js$/ }, (args) => ({ path: args.path, external: true }));
  },
};
const [template, style, icon, app, worklet, crushWorklet, stemWorker, stretchWorker, encoder, license, lgpl, gpl] = await Promise.all([
  read('public/index.html'), read('public/studio.css'), read('public/mark.svg'),
  bundle('public/studio.js', { plugins: [externalEncoder] }), bundle('public/take-worklet.js'), bundle('public/crush-worklet.js'), bundle('public/stem-worker.js'), bundle('public/stretch-worker.js'),
  read('public/lame-encoder.js'), read('public/licenses/lamejs-license.txt'), read('public/licenses/lamejs-lgpl-v3.txt'), read('public/licenses/lamejs-gpl-v3.txt'),
]);
const curatedAudio = {};
for (const { id } of curatedSamples) {
  curatedAudio[id] = (await readFile(resolve(root, 'public/curated-audio', id + '.mp3'))).toString('base64');
}
const base64 = (content) => Buffer.from(content).toString('base64');
const safeScript = (content) => content.replace(/<\/script\b/gi, '<\\/script');
const iconUrl = 'data:image/svg+xml;base64,' + base64(icon);
const makeModules = `(() => {
  const toModule = (id) => {
    const bytes = Uint8Array.from(atob(document.getElementById(id).textContent.trim()), (c) => c.charCodeAt(0));
    return URL.createObjectURL(new Blob([bytes], { type: 'text/javascript' }));
  };
  let mp3Url, workletUrl, stemWorkerUrl, stretchWorkerUrl;
  window.SajoPortable = {
    get mp3Url() { return mp3Url ||= toModule('portable-lame-module'); },
    get stretchWorkerUrl() { return stretchWorkerUrl ||= toModule('portable-stretch-worker'); },
    get stemWorkerUrl() { return stemWorkerUrl ||= toModule('portable-stem-worker'); },
    // Chromium may reject a blob:null worklet from a standalone file.
    get crushWorkletUrl() { return 'data:text/javascript;base64,' + document.getElementById('portable-crush-worklet').textContent.trim(); },
    get workletUrl() { return workletUrl ||= location.protocol === 'file:'
      ? 'data:text/javascript;base64,' + document.getElementById('portable-take-worklet').textContent.trim()
      : toModule('portable-take-worklet'); },
  };
})();`;
const offline = template
  .replaceAll('"mark.svg?v=sajko.1"', '"' + iconUrl + '"')
  .replace(/<link rel="stylesheet" href="studio\.css(?:\?[^"]*)?">/, () => '<style>\n' + style + '\n</style>')
  .replace(/  <script type="module" src="studio\.js(?:\?[^"]*)?"><\/script>/, '')
  .replace('</body>', () => `
  <!-- Unmodified @breezystack/lamejs 1.2.7 (LAME, LGPL):
       https://lame.sourceforge.io/
       Corresponding source: https://github.com/shijinyu/lamejs/tree/1fb0ef5fa177413107e2e107d054a9b994e3f79c
${[license, lgpl, gpl].join('\n\n').replace(/--/g, '—')} -->
  <script type="application/octet-stream" id="portable-lame-module">${base64(encoder)}</script>
  <script type="application/octet-stream" id="portable-stretch-worker">${base64(stretchWorker)}</script>
  <script type="application/octet-stream" id="portable-stem-worker">${base64(stemWorker)}</script>
  <script type="application/octet-stream" id="portable-crush-worklet">${base64(crushWorklet)}</script>
  <script type="application/octet-stream" id="portable-take-worklet">${base64(worklet)}</script>
  <script type="application/json" id="portable-curated-audio">${JSON.stringify(curatedAudio)}</script>
  <script>${safeScript(makeModules)}</script>
  <script>${safeScript(app)}</script>
</body>`);
await writeFile(resolve(dest), offline);
