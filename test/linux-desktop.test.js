const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

test('Linux runtime selects packaged PNG icons and Windows retains ICO icons', () => {
  const source = fs.readFileSync(path.join(__dirname, '../main.js'), 'utf8');
  const functions = source.slice(source.indexOf('function resolveAppIconPath()'), source.indexOf('function createWindow()'));
  for (const platform of ['linux', 'win32']) {
    const context = {
      path: path.posix,
      fs: { existsSync: () => true },
      process: { platform, resourcesPath: '/opt/MemeBuilder/resources' },
      app: { isPackaged: true },
      __dirname: '/opt/MemeBuilder/resources/app.asar'
    };
    vm.runInNewContext(functions, context);
    const extension = platform === 'linux' ? 'png' : 'ico';
    assert.equal(context.resolveAppIconPath(), `/opt/MemeBuilder/resources/build/icon.${extension}`);
    assert.equal(context.resolveTrayIconPath(), `/opt/MemeBuilder/resources/build/tray-icon.${extension}`);
  }
});


test('quitting releases generated draft files and still closes if cleanup fails', () => {
  const source = fs.readFileSync(path.join(__dirname, '../main.js'), 'utf8');
  const shutdown = source.slice(source.indexOf("app.on('before-quit'"), source.indexOf("app.on('window-all-closed'"));
  for (const fails of [false, true]) {
    let handler, released = 0, destroyed = 0, warnings = 0;
    vm.runInNewContext(shutdown, {
      app: { on(name, callback) { assert.equal(name, 'before-quit'); handler = callback; } },
      frameMakerService: { dispose() { released++; if (fails) throw Error('disk unavailable'); } },
      tray: { destroy() { destroyed++; } },
      console: { warn() { warnings++; } }
    });
    assert.doesNotThrow(handler);
    assert.equal(released, 1);
    assert.equal(destroyed, 1);
    assert.equal(warnings, fails ? 1 : 0);
  }
});
