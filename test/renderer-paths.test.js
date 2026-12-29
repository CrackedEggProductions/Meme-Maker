const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { pathToFileURL } = require('node:url');

function loadPreload(windows) {
  let api;
  const source = fs.readFileSync(path.join(__dirname, '..', 'preload.js'), 'utf8');
  vm.runInNewContext(source, {
    process: { platform: windows ? 'win32' : 'linux' },
    require(moduleName) {
      if (moduleName === 'electron') {
        return { contextBridge: { exposeInMainWorld: (_name, exposed) => { api = exposed; } }, ipcRenderer: {} };
      }
      if (moduleName === 'node:url') {
        return { pathToFileURL: (filePath) => pathToFileURL(filePath, { windows }) };
      }
      throw new Error(`Unexpected import: ${moduleName}`);
    }
  });
  return api;
}

function loadRenderer(api, additions = {}) {
  const source = fs.readFileSync(path.join(__dirname, '..', 'src', 'app.js'), 'utf8');
  const start = source.indexOf('function updateSurfaceImage(');
  const end = source.indexOf('function buildBrowserFontFamily(', start);
  assert.ok(start >= 0 && end > start);
  const context = vm.createContext({ window: { memeApi: api }, URL, ...additions });
  vm.runInContext(source.slice(start, end), context);
  return context;
}

test('preload makes platform file URLs with reserved filename characters escaped', () => {
  assert.equal(loadPreload(false).fileUrl('/home/ro/Pictures/meme #1? 50%.png'),
    'file:///home/ro/Pictures/meme%20%231%3F%2050%25.png');
  assert.equal(loadPreload(true).fileUrl('C:\\Pictures\\meme #1 50%.png'),
    'file:///C:/Pictures/meme%20%231%2050%25.png');
  assert.equal(loadPreload(true).fileUrl('\\\\server\\share\\meme #1.png'),
    'file://server/share/meme%20%231.png');
});

test('preview cache query preserves the complete Linux image filename', () => {
  const renderer = loadRenderer(loadPreload(false));
  const imageElement = { classList: { add() {}, remove() {} } };
  const emptyStateElement = { classList: { add() {}, remove() {} } };
  renderer.updateSurfaceImage({ imageElement, emptyStateElement, imagePath: '/home/ro/meme #1?.png', altText: 'Preview' });
  const result = new URL(imageElement.src);
  assert.equal(result.pathname, '/home/ro/meme%20%231%3F.png');
  assert.equal(result.host, '');
  assert.equal(result.hash, '');
  assert.match(result.searchParams.get('ts'), /^\d+$/);
  assert.equal(imageElement.alt, 'Preview');
});

test('browser font cache distinguishes case, punctuation, and shared filename suffixes', async () => {
  const loadedFonts = [];
  class TestFontFace {
    constructor(alias, source) { this.alias = alias; this.source = source; }
    async load() { loadedFonts.push(this); return this; }
  }
  const renderer = loadRenderer(loadPreload(false), {
    FontFace: TestFontFace,
    document: { fonts: { add() {}, ready: Promise.resolve() } }
  });
  const upperAlias = await renderer.ensureBrowserFontLoaded('/home/ro/fonts/Custom.ttf');
  const lowerAlias = await renderer.ensureBrowserFontLoaded('/home/ro/fonts/custom.ttf');
  assert.notEqual(upperAlias, lowerAlias);
  assert.equal(await renderer.ensureBrowserFontLoaded('/home/ro/fonts/Custom.ttf'), upperAlias);
  assert.equal(loadedFonts.length, 2);
  assert.notEqual(renderer.makeBrowserFontAlias('/fonts/a_b.ttf'), renderer.makeBrowserFontAlias('/fonts/a-b.ttf'));
  const suffix = 'same-font-name'.repeat(5);
  assert.notEqual(renderer.makeBrowserFontAlias(`/one/${suffix}`), renderer.makeBrowserFontAlias(`/two/${suffix}`));
  await renderer.ensureBrowserFontLoaded('/home/ro/fonts/custom #?.ttf');
  assert.equal(loadedFonts[2].source, 'url("file:///home/ro/fonts/custom%20%23%3F.ttf")');
});
