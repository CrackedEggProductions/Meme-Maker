const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  cleanupTemporaryDirectory,
  createSettingsPayloadFile,
  discoverFontsSync,
  filterFontsForMemeBuilder,
  isMissingExecutableError
} = require('../modules/frame-maker/frame-service.js');

test('discoverFontsSync returns only font files sorted by display name', () => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'meme-builder-fonts-'));
  const dirA = path.join(tempRoot, 'a');
  const dirB = path.join(tempRoot, 'b');
  fs.mkdirSync(dirA, { recursive: true });
  fs.mkdirSync(dirB, { recursive: true });

  fs.writeFileSync(path.join(dirA, 'Impact.ttf'), '');
  fs.writeFileSync(path.join(dirA, 'notes.txt'), '');
  fs.writeFileSync(path.join(dirB, 'Arial-Black.otf'), '');
  fs.writeFileSync(path.join(dirB, 'Zany.TTC'), '');

  const fonts = discoverFontsSync([dirB, dirA]);
  assert.deepEqual(
    fonts.map((entry) => entry.name),
    ['Arial Black', 'Impact', 'Zany']
  );
  assert.equal(fonts.every((entry) => /\.(ttf|otf|ttc)$/i.test(entry.path)), true);

  fs.rmSync(tempRoot, { recursive: true, force: true });
});

test('filterFontsForMemeBuilder keeps curated meme fonts and user-installed fonts', () => {
  const fonts = [
    { name: 'Impact', path: 'C:\\Windows\\Fonts\\impact.ttf' },
    { name: 'Arial Black', path: 'C:\\Windows\\Fonts\\ariblk.ttf' },
    { name: 'Anton', path: 'C:\\Windows\\Fonts\\Anton-Regular.ttf' },
    { name: 'Bebas Neue', path: 'C:\\Windows\\Fonts\\BebasNeue-Regular.ttf' },
    { name: 'Montserrat Black', path: 'C:\\Windows\\Fonts\\Montserrat-Black.ttf' },
    { name: 'Calibri', path: 'C:\\Windows\\Fonts\\calibri.ttf' },
    { name: 'Magic School One', path: 'C:\\Users\\roche\\AppData\\Local\\Microsoft\\Windows\\Fonts\\MagicSchoolOne.ttf' },
    { name: 'Planewalker', path: 'C:\\Users\\roche\\AppData\\Local\\Microsoft\\Windows\\Fonts\\Planewalker-38m6.ttf' },
    { name: 'PermanentMarker-Regular (FontBase)', path: 'C:\\Users\\roche\\FontBase\\Providers\\Google\\PermanentMarker-Regular.ttf' }
  ];

  const filtered = filterFontsForMemeBuilder(fonts, {
    platform: 'win32',
    env: {
      LOCALAPPDATA: 'C:\\Users\\roche\\AppData\\Local',
      USERPROFILE: 'C:\\Users\\roche',
      WINDIR: 'C:\\Windows'
    }
  });

  assert.deepEqual(
    filtered.map((entry) => entry.name),
    [
      'Impact',
      'Arial Black',
      'Anton',
      'Bebas Neue',
      'Montserrat Black',
      'Permanent Marker',
      'Magic School One',
      'Planewalker'
    ]
  );
  assert.equal(filtered.some((entry) => entry.name === 'Calibri'), false);
});

test('createSettingsPayloadFile preserves long text payloads off the command line', () => {
  const sourceText = 'Long text block '.repeat(2000);
  const { directoryPath, settingsPath } = createSettingsPayloadFile({
    source_mode: 'text',
    source_text: sourceText
  });

  try {
    assert.equal(fs.existsSync(settingsPath), true);
    const loaded = JSON.parse(fs.readFileSync(settingsPath, 'utf8'));
    assert.equal(loaded.source_mode, 'text');
    assert.equal(loaded.source_text, sourceText);
  } finally {
    cleanupTemporaryDirectory(directoryPath);
  }

  assert.equal(fs.existsSync(directoryPath), false);
});

test('isMissingExecutableError treats the Windows Store python stub as missing', () => {
  assert.equal(
    isMissingExecutableError({
      message: 'Command failed: python something.py',
      stderr: 'Python was not found; run without arguments to install from the Microsoft Store.'
    }),
    true
  );
});
