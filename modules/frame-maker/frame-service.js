const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile, execFileSync } = require('child_process');
const { promisify } = require('util');
const { randomUUID } = require('node:crypto');
const { createTemporaryAssets } = require('./temporary-assets');

const execFileAsync = promisify(execFile);

const DEFAULT_SETTINGS = Object.freeze({
  source_mode: 'image',
  source_text: '',
  source_canvas_width: 1080,
  source_canvas_height: 1080,
  source_text_font_size_percent: 16,
  source_text_font_path: '',
  source_text_font_name: '',
  source_text_color: '#2d1f14',
  pattern_mode: 'polka',
  frame_background_color: 'auto',
  frame_pattern_color: 'auto',
  frame_border_color: 'auto',
  polka_primary_weight: 0.85,
  background_scale_percent: 115,
  border_width: 10,
  sigil_scale_percent: 50,
  logo_a_corner: 'bottom-right',
  logo_b_corner: 'bottom-left',
  logo_a_scale_percent: 15,
  logo_a_scale_adjust_percent: 0,
  logo_b_scale_percent: 15,
  include_logo_b: false,
  logos_follow_frame_opacity: true,
  frame_opacity_percent: 100,
  dot_size_percent: 35,
  dot_gap_percent: 40,
  dot_orientation: 'diagonal',
  dot_size_random: true,
  dot_gap_random: true,
  dot_orientation_random: false,
  meme_top_text: '',
  meme_bottom_text: '',
  meme_font_path: '',
  meme_font_name: '',
  meme_font_size_percent: 11,
  meme_text_color: '#ffffff',
  meme_stroke_color: '#000000',
  meme_margin_percent: 5
});

const PREVIEW_DIR_NAME = 'previews';
const OUTPUT_DIR_NAME = 'exports';
const PREPARED_SOURCE_DIR_NAME = 'prepared-sources';
const RUNTIME_DIR_SEGMENTS = ['modules', 'frame-maker', 'runtime'];
const PACKAGED_RUNTIME_DIR_NAME = 'frame-maker-runtime';
const BUNDLED_FONT_DIR_SEGMENTS = ['modules', 'meme-fonts'];
const PACKAGED_FONT_DIR_NAME = 'meme-fonts';
const FONT_EXTENSIONS = new Set(['.ttf', '.otf', '.ttc']);
const CURATED_FONT_SPECS = Object.freeze([
  { label: 'Impact', patterns: [/^impact$/i, /impact/i] },
  { label: 'Arial Black', patterns: [/^arial black$/i, /arial.?black/i, /^ariblk$/i] },
  { label: 'Anton', patterns: [/^anton$/i, /anton/i] },
  { label: 'Bebas Neue', patterns: [/^bebas neue$/i, /bebas/i] },
  { label: 'Montserrat Black', patterns: [/^montserrat black$/i, /^montserrat extrabold$/i, /montserrat/i] },
  { label: 'Permanent Marker', patterns: [/^permanent marker$/i, /permanentmarker/i] }
]);

function ensureDirSync(directoryPath) {
  if (!fs.existsSync(directoryPath)) {
    fs.mkdirSync(directoryPath, { recursive: true });
  }
  return directoryPath;
}

function normalizeImagePath(filePath) {
  const normalized = path.resolve(String(filePath || '').trim());
  if (!normalized) {
    throw new Error('Choose an input image first.');
  }
  return normalized;
}

function buildOutputStem(payload = {}) {
  const sourceMode = String(payload?.settings?.source_mode || 'image').trim().toLowerCase();
  if (sourceMode === 'text') {
    return 'text-card';
  }
  const inputPath = normalizeImagePath(payload?.inputPath);
  return path.parse(inputPath).name || 'meme';
}

function normalizeOutputPath(filePath) {
  const normalized = path.resolve(String(filePath || '').trim());
  if (!normalized) {
    throw new Error('A valid output path is required.');
  }
  if (path.extname(normalized).toLowerCase() === '.png') {
    return normalized;
  }
  return `${normalized}.png`;
}

function copyRenderedOutput(sourcePath, destinationPath) {
  const normalizedSource = path.resolve(String(sourcePath || '').trim());
  if (!normalizedSource || !fs.existsSync(normalizedSource)) {
    throw new Error('The current preview image could not be found for saving.');
  }
  const normalizedDestination = normalizeOutputPath(destinationPath);
  ensureDirSync(path.dirname(normalizedDestination));
  fs.copyFileSync(normalizedSource, normalizedDestination);
  return normalizedDestination;
}

function normalizePreparedSourceStem(stem, fallback = 'prepared-source') {
  const normalized = String(stem || '')
    .trim()
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, '-')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return normalized || fallback;
}

function coercePreparedSourceBytesToBuffer(bytes) {
  if (bytes instanceof ArrayBuffer) {
    return Buffer.from(new Uint8Array(bytes));
  }
  if (ArrayBuffer.isView(bytes)) {
    return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }
  if (Array.isArray(bytes)) {
    return Buffer.from(bytes);
  }
  return Buffer.alloc(0);
}

function createSettingsPayloadFile(settings) {
  const directoryPath = fs.mkdtempSync(path.join(os.tmpdir(), 'meme-builder-settings-'));
  const settingsPath = path.join(directoryPath, 'settings.json');
  fs.writeFileSync(settingsPath, JSON.stringify(settings), 'utf8');
  return { directoryPath, settingsPath };
}

function cleanupTemporaryDirectory(directoryPath) {
  if (!directoryPath || !fs.existsSync(directoryPath)) {
    return;
  }
  fs.rmSync(directoryPath, { recursive: true, force: true });
}

function isMissingExecutableError(error) {
  const message = String(error?.message || '');
  const stderr = String(error?.stderr || '');
  const combined = `${message}\n${stderr}`;
  return error?.code === 'ENOENT'
    || /not recognized/i.test(combined)
    || /python was not found/i.test(combined);
}

function buildPythonCandidates(processRef) {
  const candidates = [];
  const envPython = String(processRef.env.MEME_BUILDER_PYTHON || processRef.env.OMELETTE_FRAME_PYTHON || processRef.env.PYTHON || '').trim();
  if (envPython) {
    candidates.push({ command: envPython, args: [] });
  }
  if (processRef.platform !== 'win32') {
    candidates.push({ command: 'python3', args: [] });
  }
  candidates.push({ command: 'python', args: [] });
  if (processRef.platform === 'win32') {
    candidates.push({ command: 'py', args: ['-3'] });
  }
  return candidates;
}

function getFontSearchDirectories(processRef = process) {
  const directories = new Set();
  if (processRef.platform === 'win32') {
    const windir = processRef.env.WINDIR || 'C:\\Windows';
    directories.add(path.join(windir, 'Fonts'));
    if (processRef.env.LOCALAPPDATA) {
      directories.add(path.join(processRef.env.LOCALAPPDATA, 'Microsoft', 'Windows', 'Fonts'));
    }
  } else if (processRef.platform === 'darwin') {
    directories.add('/System/Library/Fonts');
    directories.add('/Library/Fonts');
    directories.add(path.join(os.homedir(), 'Library', 'Fonts'));
  } else {
    directories.add('/usr/share/fonts');
    directories.add('/usr/local/share/fonts');
    const homeDir = processRef.env.HOME || os.homedir();
    const dataHome = processRef.env.XDG_DATA_HOME;
    directories.add(path.posix.join(homeDir, '.fonts'));
    directories.add(path.posix.join(dataHome && path.posix.isAbsolute(dataHome) ? dataHome : path.posix.join(homeDir, '.local', 'share'), 'fonts'));
    for (const dataDir of (processRef.env.XDG_DATA_DIRS || '/usr/local/share:/usr/share').split(':')) {
      if (path.posix.isAbsolute(dataDir)) {
        directories.add(path.posix.join(dataDir, 'fonts'));
      }
    }
  }
  return [...directories];
}

function prettifyFontName(fileName) {
  return path.parse(fileName).name.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function normalizePathForComparison(targetPath, processRef = process) {
  const pathImpl = processRef.platform === 'win32' ? path.win32 : path.posix;
  const resolved = pathImpl.resolve(String(targetPath || '').trim());
  return processRef.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

function isSameOrChildPath(targetPath, rootPath, processRef = process) {
  if (!targetPath || !rootPath) {
    return false;
  }
  const normalizedTarget = normalizePathForComparison(targetPath, processRef);
  const normalizedRoot = normalizePathForComparison(rootPath, processRef);
  const separator = processRef.platform === 'win32' ? path.win32.sep : path.posix.sep;
  return normalizedTarget === normalizedRoot || normalizedTarget.startsWith(`${normalizedRoot}${separator}`);
}

function discoverFontsSync(directories = getFontSearchDirectories(process), processRef = process) {
  const seenPaths = new Set();
  const seenDirectories = new Set();
  const fonts = [];

  const pendingDirectories = [...directories];
  for (const directory of pendingDirectories) {
    if (!directory || !fs.existsSync(directory)) {
      continue;
    }
    const directoryKey = normalizePathForComparison(directory, processRef);
    if (seenDirectories.has(directoryKey)) {
      continue;
    }
    seenDirectories.add(directoryKey);
    let entries;
    try {
      entries = fs.readdirSync(directory, { withFileTypes: true });
    } catch (error) {
      if (['EACCES', 'EPERM', 'ENOENT'].includes(error.code)) {
        continue;
      }
      throw error;
    }
    for (const entry of entries) {
      if (entry.isDirectory()) {
        pendingDirectories.push(path.join(directory, entry.name));
        continue;
      }
      if (!entry.isFile()) {
        continue;
      }
      const extension = path.extname(entry.name).toLowerCase();
      if (!FONT_EXTENSIONS.has(extension)) {
        continue;
      }
      const fullPath = path.join(directory, entry.name);
      const normalizedPath = normalizePathForComparison(fullPath, processRef);
      if (seenPaths.has(normalizedPath)) {
        continue;
      }
      seenPaths.add(normalizedPath);
      fonts.push({
        name: prettifyFontName(entry.name),
        path: fullPath
      });
    }
  }

  return fonts.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
}

function queryWindowsUserFontsSync(processRef = process) {
  if (processRef.platform !== 'win32') {
    return [];
  }

  try {
    const output = execFileSync('reg', ['query', 'HKCU\\Software\\Microsoft\\Windows NT\\CurrentVersion\\Fonts'], {
      encoding: 'utf8',
      windowsHide: true
    });
    const fonts = [];
    const lines = String(output || '').split(/\r?\n/);
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('HKEY_')) {
        continue;
      }
      const match = trimmed.match(/^(.*?)\s+REG_\w+\s+(.*)$/);
      if (!match) {
        continue;
      }
      const displayName = String(match[1] || '').trim();
      const fontPath = String(match[2] || '').trim();
      if (!fontPath || !FONT_EXTENSIONS.has(path.extname(fontPath).toLowerCase())) {
        continue;
      }
      fonts.push({
        name: prettifyFontName(displayName),
        path: fontPath
      });
    }
    return fonts;
  } catch {
    return [];
  }
}

function mergeFontLists(processRef, ...fontGroups) {
  const merged = [];
  const seenPaths = new Set();

  for (const group of fontGroups) {
    for (const font of Array.isArray(group) ? group : []) {
      if (!font?.path) {
        continue;
      }
      const normalizedPath = normalizePathForComparison(font.path, processRef);
      if (seenPaths.has(normalizedPath)) {
        continue;
      }
      seenPaths.add(normalizedPath);
      merged.push({
        name: String(font.name || '').trim() || prettifyFontName(path.basename(font.path)),
        path: font.path
      });
    }
  }

  return merged;
}

function isUserInstalledFont(font, processRef = process) {
  if (processRef.platform !== 'win32') {
    const homeDir = processRef.env.HOME || os.homedir();
    const dataHome = processRef.env.XDG_DATA_HOME;
    return isSameOrChildPath(font.path, homeDir, processRef)
      || (processRef.platform === 'linux' && dataHome && path.posix.isAbsolute(dataHome)
        && isSameOrChildPath(font.path, path.posix.join(dataHome, 'fonts'), processRef));
  }
  const userLocalFontsDir = processRef.env.LOCALAPPDATA
    ? path.win32.join(processRef.env.LOCALAPPDATA, 'Microsoft', 'Windows', 'Fonts')
    : '';
  const userProfileDir = processRef.env.USERPROFILE || os.homedir();
  const windowsFontsDir = processRef.env.WINDIR
    ? path.win32.join(processRef.env.WINDIR, 'Fonts')
    : 'C:\\Windows\\Fonts';

  if (userLocalFontsDir && isSameOrChildPath(font.path, userLocalFontsDir, processRef)) {
    return true;
  }
  if (userProfileDir && isSameOrChildPath(font.path, userProfileDir, processRef) && !isSameOrChildPath(font.path, windowsFontsDir, processRef)) {
    return true;
  }
  return false;
}

function findBestMatchingFont(fonts, spec) {
  for (const pattern of spec.patterns) {
    const match = fonts.find((font) => pattern.test(font.name) || pattern.test(path.basename(font.path)));
    if (match) {
      return { ...match, name: spec.label };
    }
  }
  return null;
}

function filterFontsForMemeBuilder(fonts = [], processRef = process) {
  const curatedFonts = CURATED_FONT_SPECS
    .map((spec) => findBestMatchingFont(fonts, spec))
    .filter(Boolean);

  const userFonts = fonts
    .filter((font) => isUserInstalledFont(font, processRef))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));

  return mergeFontLists(processRef, curatedFonts, userFonts);
}

function discoverAvailableFontsSync(processRef = process) {
  const directoryFonts = discoverFontsSync(getFontSearchDirectories(processRef), processRef);
  const userRegistryFonts = queryWindowsUserFontsSync(processRef);
  return mergeFontLists(processRef, directoryFonts, userRegistryFonts);
}

function createFrameMakerService({ app, process: processRef = process }) {
  let fontCache = null;
  const temporaryAssets = createTemporaryAssets(app.getPath('userData'));
  temporaryAssets.sweep();

  function getRuntimeDir() {
    const baseDir = app.isPackaged ? processRef.resourcesPath : app.getAppPath();
    return app.isPackaged
      ? path.join(baseDir, PACKAGED_RUNTIME_DIR_NAME)
      : path.join(baseDir, ...RUNTIME_DIR_SEGMENTS);
  }

  function getBundledFontDir() {
    const baseDir = app.isPackaged ? processRef.resourcesPath : app.getAppPath();
    return app.isPackaged
      ? path.join(baseDir, PACKAGED_FONT_DIR_NAME)
      : path.join(baseDir, ...BUNDLED_FONT_DIR_SEGMENTS);
  }

  function getOutputDir({ isPreview = false } = {}) {
    return ensureDirSync(path.join(app.getPath('userData'), isPreview ? PREVIEW_DIR_NAME : OUTPUT_DIR_NAME));
  }

  function getPreparedSourceDir() {
    return ensureDirSync(path.join(app.getPath('userData'), PREPARED_SOURCE_DIR_NAME));
  }

  function resolveScriptPath() {
    const runtimeDir = getRuntimeDir();
    const scriptPath = path.join(runtimeDir, 'frame_cli.py');
    if (!fs.existsSync(scriptPath)) {
      throw new Error(`Frame Maker runtime is missing: ${scriptPath}`);
    }
    return { runtimeDir, scriptPath };
  }

  async function runFrameProcess(payload = {}, { isPreview = false } = {}) {
    const settings = {
      ...DEFAULT_SETTINGS,
      ...(payload?.settings && typeof payload.settings === 'object' ? payload.settings : {})
    };
    const sourceMode = String(settings.source_mode || 'image').trim().toLowerCase();
    const inputPath = sourceMode === 'text' ? '' : normalizeImagePath(payload?.inputPath);
    if (sourceMode !== 'text' && !payload?.sourceRenderedPath && !fs.existsSync(inputPath)) {
      throw new Error(`Source image not found: ${inputPath}`);
    }
    if (sourceMode === 'text' && !String(settings.source_text || '').trim()) {
      throw new Error('Enter the text you want turned into an image first.');
    }

    const { runtimeDir, scriptPath } = resolveScriptPath();
    const outputDir = getOutputDir({ isPreview });
    const outputStem = buildOutputStem({ inputPath, settings });
    const outputPath = payload?.outputPath
      ? normalizeOutputPath(payload.outputPath)
      : path.join(outputDir, `${outputStem}-${randomUUID()}${isPreview ? '-preview' : '-final'}.png`);
    ensureDirSync(path.dirname(outputPath));

    if (!isPreview && payload?.sourceRenderedPath) {
      const copiedOutputPath = copyRenderedOutput(payload.sourceRenderedPath, outputPath);
      return {
        outputPath: copiedOutputPath,
        usedPattern: settings.pattern_mode,
        fontName: settings.meme_font_name || ''
      };
    }

    const { directoryPath: settingsDirectoryPath, settingsPath } = createSettingsPayloadFile(settings);
    temporaryAssets.pin(inputPath);
    let completed = false;
    try {
      const scriptArgs = [
        scriptPath,
        ...(inputPath ? ['--input', inputPath] : []),
        '--output',
        outputPath,
        '--settings-file',
        settingsPath
      ];

      let lastMissingError = null;
      for (const candidate of buildPythonCandidates(processRef)) {
        try {
          const { stdout, stderr } = await execFileAsync(candidate.command, [...candidate.args, ...scriptArgs], {
            cwd: runtimeDir,
            env: { ...processRef.env, PYTHONDONTWRITEBYTECODE: '1', PYTHONIOENCODING: 'utf-8' },
            maxBuffer: 1024 * 1024 * 4
          });
          if (stderr && stderr.trim()) {
            throw new Error(stderr.trim());
          }
          const parsed = JSON.parse(stdout);
          if (isPreview) temporaryAssets.register(outputPath, 'preview');
          completed = true;
          return {
            outputPath: parsed.outputPath || outputPath,
            usedPattern: parsed.usedPattern || settings.pattern_mode,
            fontName: settings.meme_font_name || ''
          };
        } catch (error) {
          if (isMissingExecutableError(error)) {
            lastMissingError = error;
            continue;
          }
          if (/No module named ['"]?PIL['"]?/i.test(String(error?.stderr || error?.message || ''))) {
            throw new Error(processRef.platform === 'linux'
              ? 'Frame Maker requires Pillow for the selected Python runtime. On Ubuntu, install python3-pil; if MEME_BUILDER_PYTHON is set, that interpreter must also have Pillow.'
              : 'Frame Maker requires Pillow for the selected Python runtime.');
          }
          throw error;
        }
      }

      throw new Error(
        lastMissingError
          ? 'No usable Python runtime was found. Set MEME_BUILDER_PYTHON or install Python on PATH.'
          : 'Frame Maker could not start a Python runtime.'
      );
    } finally {
      cleanupTemporaryDirectory(settingsDirectoryPath);
      if (!completed && isPreview && fs.existsSync(outputPath)) temporaryAssets.register(outputPath, 'failed', { retain: false });
      temporaryAssets.unpin(inputPath);
    }
  }

  return {
    listFonts({ refresh = false } = {}) {
      if (refresh) fontCache = null;
      if (!fontCache) {
        const availableFonts = mergeFontLists(
          processRef,
          discoverFontsSync([getBundledFontDir()], processRef),
          discoverAvailableFontsSync(processRef)
        );
        fontCache = filterFontsForMemeBuilder(availableFonts, processRef);
      }
      return fontCache;
    },
    writePreparedSource(payload = {}) {
      const buffer = coercePreparedSourceBytesToBuffer(payload?.bytes);
      if (!buffer.length) {
        throw new Error('Prepared source image data is empty.');
      }
      const stem = normalizePreparedSourceStem(payload?.stem, 'prepared-source');
      const outputPath = path.join(getPreparedSourceDir(), `${stem}-${randomUUID()}.png`);
      fs.writeFileSync(outputPath, buffer);
      temporaryAssets.register(outputPath, 'prepared');
      return { path: outputPath };
    },
    dispose: () => temporaryAssets.dispose(),
    previewMeme: (payload) => runFrameProcess(payload, { isPreview: true }),
    renderMeme: (payload) => runFrameProcess(payload, { isPreview: false })
  };
}

module.exports = {
  DEFAULT_SETTINGS,
  buildPythonCandidates,
  cleanupTemporaryDirectory,
  createFrameMakerService,
  coercePreparedSourceBytesToBuffer,
  createSettingsPayloadFile,
  discoverAvailableFontsSync,
  discoverFontsSync,
  filterFontsForMemeBuilder,
  getFontSearchDirectories,
  isMissingExecutableError,
  normalizePreparedSourceStem
};
