const STORAGE_KEY = 'meme-builder-settings';
const THEME_STORAGE_KEY = 'meme-maker-theme';

const state = {
  inputPath: '',
  previewPath: '',
  previewSignature: '',
  lastOutputPath: '',
  fonts: [],
  settings: loadStoredSettings()
};

const elements = {
  chooseImageButton: document.querySelector('#choose-image-button'),
  sourceMode: document.querySelector('#source-mode'),
  sourcePath: document.querySelector('#source-path'),
  textSourceControls: document.querySelector('#text-source-controls'),
  sourceText: document.querySelector('#source-text'),
  sourceCanvasWidth: document.querySelector('#source-canvas-width'),
  sourceCanvasHeight: document.querySelector('#source-canvas-height'),
  sourceTextSize: document.querySelector('#source-text-size'),
  topText: document.querySelector('#top-text'),
  bottomText: document.querySelector('#bottom-text'),
  fontSelect: document.querySelector('#font-select'),
  reloadFontsButton: document.querySelector('#reload-fonts-button'),
  fontSize: document.querySelector('#font-size'),
  patternMode: document.querySelector('#pattern-mode'),
  backgroundScale: document.querySelector('#background-scale'),
  borderWidth: document.querySelector('#border-width'),
  sigilScale: document.querySelector('#sigil-scale'),
  frameOpacity: document.querySelector('#frame-opacity'),
  includeLogoB: document.querySelector('#include-logo-b'),
  themeToggleButton: document.querySelector('#theme-toggle-button'),
  previewButton: document.querySelector('#preview-button'),
  saveButton: document.querySelector('#save-button'),
  revealButton: document.querySelector('#reveal-button'),
  statusMessage: document.querySelector('#status-message'),
  previewSurface: document.querySelector('#preview-surface')
};

function defaultSettings() {
  return {
    source_mode: 'image',
    source_text: '',
    source_canvas_width: 1080,
    source_canvas_height: 1080,
    source_text_font_size_percent: 16,
    pattern_mode: 'polka',
    polka_primary_weight: 0.85,
    background_scale_percent: 115,
    border_width: 10,
    sigil_scale_percent: 50,
    logo_a_corner: 'bottom-right',
    logo_b_corner: 'bottom-left',
    logo_a_scale_percent: 15,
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
  };
}

function loadStoredSettings() {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (!stored) {
      return defaultSettings();
    }
    return {
      ...defaultSettings(),
      ...JSON.parse(stored),
      include_logo_b: false,
      logos_follow_frame_opacity: true,
      dot_size_random: true,
      dot_gap_random: true
    };
  } catch {
    return defaultSettings();
  }
}

function persistSettings() {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state.settings));
  } catch {}
}

function readStoredTheme() {
  try {
    const value = window.localStorage.getItem(THEME_STORAGE_KEY);
    return value === 'dark' || value === 'light' ? value : '';
  } catch {
    return '';
  }
}

function writeStoredTheme(theme) {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {}
}

function resolveTheme(themeOverride) {
  if (themeOverride === 'dark' || themeOverride === 'light') {
    return themeOverride;
  }
  return readStoredTheme() || 'light';
}

function applyTheme(themeOverride) {
  const theme = resolveTheme(themeOverride);
  const isDark = theme === 'dark';
  document.body.classList.toggle('theme-dark', isDark);
  document.documentElement.classList.toggle('theme-dark', isDark);
  document.body.dataset.theme = theme;
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.colorScheme = theme;
  if (elements.themeToggleButton) {
    const nextLabel = isDark ? 'Switch to light mode' : 'Switch to dark mode';
    elements.themeToggleButton.textContent = isDark ? '\u2600' : '\u263E';
    elements.themeToggleButton.setAttribute('aria-label', nextLabel);
    elements.themeToggleButton.setAttribute('title', nextLabel);
  }
  writeStoredTheme(theme);
}

function onToggleTheme() {
  const nextTheme = resolveTheme() === 'dark' ? 'light' : 'dark';
  applyTheme(nextTheme);
}

function setStatus(message) {
  elements.statusMessage.textContent = message;
}

function setBusy(isBusy) {
  elements.previewButton.disabled = isBusy;
  elements.saveButton.disabled = isBusy;
  elements.chooseImageButton.disabled = isBusy;
  elements.sourceMode.disabled = isBusy;
}

function preferredFont(fonts = []) {
  const priorities = [/impact/i, /anton/i, /arial black/i, /cooper/i, /bold/i];
  for (const pattern of priorities) {
    const match = fonts.find((entry) => pattern.test(entry.name));
    if (match) {
      return match;
    }
  }
  return fonts[0] || null;
}

function syncControlsFromState() {
  const settings = state.settings;
  elements.sourceMode.value = settings.source_mode || 'image';
  elements.sourceText.value = settings.source_text || '';
  elements.sourceCanvasWidth.value = String(settings.source_canvas_width || 1080);
  elements.sourceCanvasHeight.value = String(settings.source_canvas_height || 1080);
  elements.sourceTextSize.value = String(settings.source_text_font_size_percent || 16);
  elements.topText.value = settings.meme_top_text || '';
  elements.bottomText.value = settings.meme_bottom_text || '';
  elements.fontSize.value = String(settings.meme_font_size_percent || 11);
  elements.patternMode.value = settings.pattern_mode || 'polka';
  elements.backgroundScale.value = String(settings.background_scale_percent || 115);
  elements.borderWidth.value = String(settings.border_width || 10);
  elements.sigilScale.value = String(settings.sigil_scale_percent || 50);
  elements.frameOpacity.value = String(settings.frame_opacity_percent || 100);
  elements.includeLogoB.checked = settings.include_logo_b !== false;
  syncSourceModeUi();
  elements.revealButton.disabled = !state.lastOutputPath;
}

function syncSourceModeUi() {
  const isTextMode = (elements.sourceMode.value || 'image') === 'text';
  elements.textSourceControls.classList.toggle('hidden', !isTextMode);
  elements.chooseImageButton.classList.toggle('hidden', isTextMode);
  elements.chooseImageButton.disabled = isTextMode;
  elements.sourcePath.textContent = isTextMode
    ? 'Text card mode: no source image required.'
    : (state.inputPath || 'No image selected');
}

function renderFontOptions() {
  const options = ['<option value="">Pillow default bitmap font</option>'];
  for (const font of state.fonts) {
    const selected = font.path === state.settings.meme_font_path ? ' selected' : '';
    options.push(`<option value="${escapeHtml(font.path)}"${selected}>${escapeHtml(font.name)}</option>`);
  }
  elements.fontSelect.innerHTML = options.join('');
}

function escapeHtml(value) {
  return String(value || '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function renderPreview(imagePath, altText = 'Preview') {
  if (!imagePath) {
    elements.previewSurface.innerHTML = '<div class="empty-state">Preview will appear here.</div>';
    return;
  }
  const cacheBust = `${imagePath.replace(/\\/g, '/')}${imagePath.includes('?') ? '&' : '?'}ts=${Date.now()}`;
  elements.previewSurface.innerHTML = `<img src="file:///${encodeURI(cacheBust)}" alt="${escapeHtml(altText)}" />`;
}

function buildRenderSignature({ inputPath = '', settings = {} } = {}) {
  return JSON.stringify({
    inputPath: String(inputPath || '').trim(),
    settings
  });
}

function invalidatePreview(message = 'Settings changed. Preview again to see the updated render.') {
  state.previewPath = '';
  state.previewSignature = '';
  if (state.settings.source_mode === 'image') {
    renderPreview(state.inputPath || '', state.inputPath ? 'Selected image' : '');
  } else {
    renderPreview('', '');
  }
  setStatus(message);
}

function collectSettings() {
  const fontPath = elements.fontSelect.value;
  const selectedFont = state.fonts.find((entry) => entry.path === fontPath);
  return {
    ...state.settings,
    source_mode: elements.sourceMode.value,
    source_text: elements.sourceText.value.trim(),
    source_canvas_width: Number(elements.sourceCanvasWidth.value),
    source_canvas_height: Number(elements.sourceCanvasHeight.value),
    source_text_font_size_percent: Number(elements.sourceTextSize.value),
    pattern_mode: elements.patternMode.value,
    background_scale_percent: Number(elements.backgroundScale.value),
    border_width: Number(elements.borderWidth.value),
    sigil_scale_percent: Number(elements.sigilScale.value),
    frame_opacity_percent: Number(elements.frameOpacity.value),
    dot_size_percent: 35,
    dot_gap_percent: 40,
    dot_size_random: true,
    dot_gap_random: true,
    include_logo_b: elements.includeLogoB.checked,
    logos_follow_frame_opacity: true,
    meme_top_text: elements.topText.value.trim(),
    meme_bottom_text: elements.bottomText.value.trim(),
    meme_font_path: fontPath,
    meme_font_name: selectedFont?.name || '',
    meme_font_size_percent: Number(elements.fontSize.value)
  };
}

function validateSourceSelection() {
  const settings = collectSettings();
  if (settings.source_mode === 'text') {
    if (!settings.source_text) {
      throw new Error('Enter the text you want turned into an image first.');
    }
    if (!Number.isFinite(settings.source_canvas_width) || settings.source_canvas_width < 400) {
      throw new Error('Text card width must be at least 400 pixels.');
    }
    if (!Number.isFinite(settings.source_canvas_height) || settings.source_canvas_height < 400) {
      throw new Error('Text card height must be at least 400 pixels.');
    }
    return { settings, inputPath: '' };
  }
  if (!state.inputPath) {
    throw new Error('Choose an image first.');
  }
  return { settings, inputPath: state.inputPath };
}

async function loadFonts() {
  elements.reloadFontsButton.disabled = true;
  try {
    const result = await window.memeApi.listFonts();
    state.fonts = Array.isArray(result?.fonts) ? result.fonts : [];
    if (!state.settings.meme_font_path && state.fonts.length) {
      const font = preferredFont(state.fonts);
      state.settings.meme_font_path = font?.path || '';
      state.settings.meme_font_name = font?.name || '';
      persistSettings();
    }
    renderFontOptions();
  } catch (error) {
    setStatus(error?.message || 'Font list could not be loaded.');
  } finally {
    elements.reloadFontsButton.disabled = false;
  }
}

async function chooseImage() {
  try {
    const result = await window.memeApi.pickImage();
    if (result?.canceled) {
      return;
    }
    state.inputPath = result?.inputPath || '';
    state.previewPath = '';
    state.previewSignature = '';
    state.lastOutputPath = '';
    syncControlsFromState();
    renderPreview(state.inputPath, 'Selected image');
    setStatus('Source image loaded. Adjust the captions and frame, then preview.');
  } catch (error) {
    setStatus(error?.message || 'Image picker failed.');
  }
}

async function previewMeme() {
  let payload;
  try {
    payload = validateSourceSelection();
  } catch (error) {
    setStatus(error?.message || 'Source settings are incomplete.');
    return;
  }
  state.settings = payload.settings;
  persistSettings();
  setBusy(true);
  setStatus('Rendering preview...');
  try {
    const result = await window.memeApi.preview({
      inputPath: payload.inputPath,
      settings: state.settings
    });
    state.previewPath = result?.outputPath || '';
    state.previewSignature = buildRenderSignature({
      inputPath: payload.inputPath,
      settings: state.settings
    });
    renderPreview(state.previewPath, 'Framed meme preview');
    setStatus(`Preview ready${result?.usedPattern ? ` (${result.usedPattern})` : ''}.`);
  } catch (error) {
    setStatus(error?.message || 'Preview failed.');
  } finally {
    setBusy(false);
  }
}

async function saveMeme() {
  let payload;
  try {
    payload = validateSourceSelection();
  } catch (error) {
    setStatus(error?.message || 'Source settings are incomplete.');
    return;
  }
  state.settings = payload.settings;
  persistSettings();
  setBusy(true);
  const currentSignature = buildRenderSignature({
    inputPath: payload.inputPath,
    settings: state.settings
  });
  const canReusePreview = Boolean(state.previewPath && state.previewSignature && state.previewSignature === currentSignature);
  setStatus(canReusePreview ? 'Saving current preview...' : 'Rendering final PNG...');
  try {
    const result = await window.memeApi.render({
      inputPath: payload.inputPath,
      settings: state.settings,
      sourceRenderedPath: canReusePreview ? state.previewPath : ''
    });
    if (result?.canceled) {
      setStatus('Save canceled.');
      return;
    }
    state.lastOutputPath = result?.outputPath || '';
    state.previewPath = state.lastOutputPath;
    state.previewSignature = currentSignature;
    syncControlsFromState();
    renderPreview(state.lastOutputPath, 'Saved meme');
    setStatus(`Saved framed meme to ${state.lastOutputPath}`);
  } catch (error) {
    setStatus(error?.message || 'Save failed.');
  } finally {
    setBusy(false);
  }
}

async function revealOutput() {
  if (!state.lastOutputPath) {
    setStatus('Save a meme first.');
    return;
  }
  await window.memeApi.revealItem(state.lastOutputPath);
}

function bindEvents() {
  if (elements.themeToggleButton && elements.themeToggleButton.dataset.themeBound !== 'true') {
    elements.themeToggleButton.dataset.themeBound = 'true';
    elements.themeToggleButton.addEventListener('click', onToggleTheme);
  }
  elements.chooseImageButton.addEventListener('click', chooseImage);
  elements.sourceMode.addEventListener('change', () => {
    state.settings = collectSettings();
    persistSettings();
    syncSourceModeUi();
    if (state.settings.source_mode === 'text') {
      state.previewPath = '';
      state.previewSignature = '';
      state.lastOutputPath = '';
      renderPreview('', '');
      setStatus('Text card mode ready. Enter the words you want turned into the image, then preview.');
      syncControlsFromState();
    } else {
      state.previewSignature = '';
      renderPreview(state.inputPath || '', state.inputPath ? 'Selected image' : '');
      setStatus(state.inputPath ? 'Image mode ready.' : 'Choose an image to begin.');
      syncControlsFromState();
    }
  });
  elements.reloadFontsButton.addEventListener('click', loadFonts);
  elements.previewButton.addEventListener('click', previewMeme);
  elements.saveButton.addEventListener('click', saveMeme);
  elements.revealButton.addEventListener('click', revealOutput);

  [
    elements.sourceText,
    elements.sourceCanvasWidth,
    elements.sourceCanvasHeight,
    elements.sourceTextSize,
    elements.topText,
    elements.bottomText,
    elements.fontSelect,
    elements.fontSize,
    elements.patternMode,
    elements.backgroundScale,
    elements.borderWidth,
    elements.sigilScale,
    elements.frameOpacity,
    elements.includeLogoB
  ].forEach((element) => {
    const usesInputEvent = element.tagName === 'TEXTAREA'
      || element.tagName === 'SELECT'
      || element.type === 'checkbox'
      || element.type === 'range'
      || element.type === 'number';
    const eventName = usesInputEvent ? 'input' : 'change';
    element.addEventListener(eventName, () => {
      state.settings = collectSettings();
      persistSettings();
      invalidatePreview();
    });
    if (eventName !== 'change') {
      element.addEventListener('change', () => {
        state.settings = collectSettings();
        persistSettings();
        invalidatePreview();
      });
    }
  });
}

function init() {
  applyTheme(readStoredTheme() || 'light');
  syncControlsFromState();
  renderPreview('', '');
  renderFontOptions();
  bindEvents();
  loadFonts();
}

init();
