const STORAGE_KEY = 'meme-builder-settings';
const THEME_STORAGE_KEY = 'meme-maker-theme';

const FRAME_ROLES = {
  frame_background_color: 'Background',
  frame_pattern_color: 'Pattern',
  frame_border_color: 'Border'
};
const FRAME_COLORS = ['auto', 'black', 'red', 'white'];

const state = {
  inputPath: '',
  previewPath: '',
  previewSignature: '',
  lastOutputPath: '',
  selectedCaptionBoxId: '',
  dragSession: null,
  fonts: [],
  settings: loadStoredSettings()
};

const elements = {
  chooseImageButton: document.querySelector('#choose-image-button'),
  replaceImageButton: document.querySelector('#replace-image-button'),
  newImageButton: document.querySelector('#new-image-button'),
  reloadFontsButton: document.querySelector('#reload-fonts-button'),
  sourceMode: document.querySelector('#source-mode'),
  sourcePath: document.querySelector('#source-path'),
  imageModeControls: document.querySelector('#image-mode-controls'),
  textModeControls: document.querySelector('#text-mode-controls'),
  sourceText: document.querySelector('#source-text'),
  sourceCanvasWidth: document.querySelector('#source-canvas-width'),
  sourceCanvasHeight: document.querySelector('#source-canvas-height'),
  sourceTextSize: document.querySelector('#source-text-size'),
  sourceTextSizeValue: document.querySelector('#source-text-size-value'),
  sourceFontSelect: document.querySelector('#source-font-select'),
  sourceTextColor: document.querySelector('#source-text-color'),
  addCaptionBoxButton: document.querySelector('#add-caption-box-button'),
  captionBoxList: document.querySelector('#caption-box-list'),
  colorChoices: document.querySelector('#color-choices'),
  autoColors: document.querySelector('#auto-colors'),
  colorHint: document.querySelector('#color-hint'),
  stage: document.querySelector('.stage-column'),
  viewButtons: document.querySelectorAll('[data-panel]'),
  patternMode: document.querySelector('#pattern-mode'),
  backgroundScale: document.querySelector('#background-scale'),
  backgroundScaleValue: document.querySelector('#background-scale-value'),
  borderWidth: document.querySelector('#border-width'),
  borderWidthValue: document.querySelector('#border-width-value'),
  iconPosition: document.querySelector('#icon-position'),
  iconScale: document.querySelector('#icon-scale'),
  iconScaleValue: document.querySelector('#icon-scale-value'),
  includeLogoB: document.querySelector('#include-logo-b'),
  logoBPosition: document.querySelector('#logo-b-position'),
  frameOpacity: document.querySelector('#frame-opacity'),
  frameOpacityValue: document.querySelector('#frame-opacity-value'),
  themeToggleButton: document.querySelector('#theme-toggle-button'),
  previewButton: document.querySelector('#preview-button'),
  saveButton: document.querySelector('#save-button'),
  revealButton: document.querySelector('#reveal-button'),
  statusMessage: document.querySelector('#status-message'),
  canvasSurface: document.querySelector('#canvas-surface'),
  canvasImage: document.querySelector('#canvas-image'),
  canvasEmptyState: document.querySelector('#canvas-empty-state'),
  previewSurface: document.querySelector('#preview-surface'),
  previewImage: document.querySelector('#preview-image'),
  previewEmptyState: document.querySelector('#preview-empty-state'),
  captionOverlay: document.querySelector('#caption-overlay')
};

function defaultCaptionBoxes() {
  return [
    {
      id: 'caption-top',
      role: 'top',
      text: '',
      x_percent: 5,
      y_percent: 4,
      width_percent: 90,
      height_percent: 22,
      font_path: '',
      font_name: '',
      font_size_percent: 11,
      text_color: '#ffffff'
    },
    {
      id: 'caption-bottom',
      role: 'bottom',
      text: '',
      x_percent: 5,
      y_percent: 74,
      width_percent: 90,
      height_percent: 22,
      font_path: '',
      font_name: '',
      font_size_percent: 11,
      text_color: '#ffffff'
    }
  ];
}

function defaultSettings() {
  return {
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
    logo_b_scale_percent: 0,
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
    meme_margin_percent: 5,
    caption_boxes: defaultCaptionBoxes()
  };
}

function buildCaptionBoxesFromSettings(settings = {}) {
  const defaults = defaultCaptionBoxes();
  if (Array.isArray(settings.caption_boxes) && settings.caption_boxes.length) {
    return settings.caption_boxes.map((box, index) => ({
      ...defaults[index % defaults.length],
      font_path: settings.meme_font_path || '',
      font_name: settings.meme_font_name || '',
      font_size_percent: settings.meme_font_size_percent || 11,
      text_color: settings.meme_text_color || '#ffffff',
      ...box
    }));
  }

  defaults[0].text = String(settings.meme_top_text || '');
  defaults[1].text = String(settings.meme_bottom_text || '');
  defaults[0].font_path = settings.meme_font_path || '';
  defaults[1].font_path = settings.meme_font_path || '';
  defaults[0].font_name = settings.meme_font_name || '';
  defaults[1].font_name = settings.meme_font_name || '';
  defaults[0].font_size_percent = settings.meme_font_size_percent || 11;
  defaults[1].font_size_percent = settings.meme_font_size_percent || 11;
  defaults[0].text_color = settings.meme_text_color || '#ffffff';
  defaults[1].text_color = settings.meme_text_color || '#ffffff';
  return defaults;
}

function applyPreferredFonts(settings, fonts = []) {
  const preferred = preferredFont(fonts);
  if (!preferred) {
    return settings;
  }
  if (!settings.meme_font_path) {
    settings.meme_font_path = preferred.path;
    settings.meme_font_name = preferred.name;
  }
  if (!settings.source_text_font_path) {
    settings.source_text_font_path = preferred.path;
    settings.source_text_font_name = preferred.name;
  }
  return settings;
}

function buildFreshSettings(sourceMode = 'image', fonts = []) {
  const settings = applyPreferredFonts(defaultSettings(), fonts);
  settings.source_mode = sourceMode;
  settings.caption_boxes = buildCaptionBoxesFromSettings(settings);
  return settings;
}

function loadStoredSettings() {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (!stored) {
      return buildFreshSettings('image', []);
    }
    const settings = {
      ...defaultSettings(),
      ...JSON.parse(stored),
      dot_size_random: true,
      dot_gap_random: true
    };
    for (const key of Object.keys(FRAME_ROLES)) {
      if (!FRAME_COLORS.includes(settings[key])) settings[key] = 'auto';
    }
    settings.caption_boxes = buildCaptionBoxesFromSettings(settings);
    return settings;
  } catch {
    return buildFreshSettings('image', []);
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
  [
    elements.previewButton,
    elements.saveButton,
    elements.chooseImageButton,
    elements.replaceImageButton,
    elements.newImageButton,
    elements.reloadFontsButton,
    elements.sourceMode
  ].forEach((element) => {
    element.disabled = isBusy;
  });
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

function buildFrameColorControls() {
  // Only fixed palette names and labels enter this markup, never stored values.
  elements.colorChoices.innerHTML = Object.entries(FRAME_ROLES).map(([key, role]) => `
    <div class="color-row" role="radiogroup" aria-label="${role} color">
      <span>${role}</span>
      ${FRAME_COLORS.map(color => {
        const name = color[0].toUpperCase() + color.slice(1);
        return `<label class="color-choice" title="${role} · ${name}">
          <input type="radio" name="${key}" value="${color}" aria-label="${name}">
          <span class="swatch ${color}" aria-hidden="true">${color === 'auto' ? name : ''}</span>
        </label>`;
      }).join('')}
    </div>`).join('');
}

function syncColorControls() {
  for (const radio of elements.colorChoices.querySelectorAll('input')) {
    radio.checked = radio.value === state.settings[radio.name];
  }
}

function setStageView(view) {
  elements.stage.dataset.view = view;
  for (const button of elements.viewButtons) {
    const action = button.dataset.panel === view ? 'Collapse' : 'Expand';
    button.textContent = action;
    button.setAttribute('aria-label', `${action} ${button.dataset.panel}`);
  }
}

function syncControlsFromState() {
  const settings = state.settings;
  ensureSelectedCaptionBox();
  elements.sourceMode.value = settings.source_mode || 'image';
  elements.sourceText.value = settings.source_text || '';
  elements.sourceCanvasWidth.value = String(settings.source_canvas_width || 1080);
  elements.sourceCanvasHeight.value = String(settings.source_canvas_height || 1080);
  elements.sourceTextSize.value = String(settings.source_text_font_size_percent || 16);
  elements.sourceTextColor.value = settings.source_text_color || '#2d1f14';
  elements.patternMode.value = settings.pattern_mode || 'polka';
  syncColorControls();
  elements.backgroundScale.value = String(settings.background_scale_percent || 115);
  elements.borderWidth.value = String(settings.border_width || 10);
  elements.iconPosition.value = settings.logo_a_corner || 'bottom-right';
  elements.iconScale.value = String(settings.logo_a_scale_adjust_percent || 0);
  elements.includeLogoB.checked = settings.include_logo_b !== false;
  elements.logoBPosition.value = settings.logo_b_corner || 'bottom-left';
  elements.frameOpacity.value = String(settings.frame_opacity_percent ?? 100);
  renderFontOptions();
  elements.sourceFontSelect.value = settings.source_text_font_path || '';
  syncSliderOutputs();
  syncModeUi();
  syncFrameControlsUi();
  renderCaptionBoxInspector();
  renderCaptionOverlay();
  elements.revealButton.disabled = !state.lastOutputPath;
}

function syncSliderOutputs() {
  elements.sourceTextSizeValue.value = `${elements.sourceTextSize.value}%`;
  elements.sourceTextSizeValue.textContent = elements.sourceTextSizeValue.value;
  elements.backgroundScaleValue.value = `${elements.backgroundScale.value}%`;
  elements.backgroundScaleValue.textContent = elements.backgroundScaleValue.value;
  elements.borderWidthValue.value = elements.borderWidth.value;
  elements.borderWidthValue.textContent = elements.borderWidthValue.value;
  elements.iconScaleValue.value = formatSignedPercent(elements.iconScale.value);
  elements.iconScaleValue.textContent = elements.iconScaleValue.value;
  elements.frameOpacityValue.value = `${elements.frameOpacity.value}%`;
  elements.frameOpacityValue.textContent = elements.frameOpacityValue.value;
}

function formatSignedPercent(value) {
  const numeric = Number(value) || 0;
  if (numeric > 0) {
    return `+${numeric}%`;
  }
  return `${numeric}%`;
}

function syncFrameControlsUi() {
  const { frame_background_color: background, frame_pattern_color: pattern } = state.settings;
  elements.colorHint.textContent = background !== 'auto' && background === pattern
    ? 'Matching colors hide the pattern. Pick a different color to show it.'
    : 'Auto shuffles the remaining colors on each render.';
  elements.logoBPosition.disabled = !elements.includeLogoB.checked;
  elements.replaceImageButton.disabled = Boolean(state.busy) || !state.inputPath;
}

function syncModeUi() {
  const isTextMode = (elements.sourceMode.value || 'image') === 'text';
  elements.imageModeControls.classList.toggle('hidden', isTextMode);
  elements.textModeControls.classList.toggle('hidden', !isTextMode);
  if (isTextMode) setStageView('text');
  else if (elements.stage.dataset.view === 'text') setStageView('split');
  elements.sourcePath.textContent = state.inputPath || 'No image selected';
}

function renderFontOptions() {
  const buildOptions = (selectedPath) => {
    const options = ['<option value="">Pillow default bitmap font</option>'];
    for (const font of state.fonts) {
      const selected = font.path === selectedPath ? ' selected' : '';
      options.push(`<option value="${escapeHtml(font.path)}"${selected}>${escapeHtml(font.name)}</option>`);
    }
    return options.join('');
  };

  elements.sourceFontSelect.innerHTML = buildOptions(state.settings.source_text_font_path);
}

function getCaptionBoxLabel(box, index) {
  if (box.role === 'top') {
    return 'Top Box';
  }
  if (box.role === 'bottom') {
    return 'Bottom Box';
  }
  return `Text Box ${index + 1}`;
}

function getFontSelectMarkup(selectedPath) {
  const options = ['<option value="">Pillow default bitmap font</option>'];
  for (const font of state.fonts) {
    const selected = font.path === selectedPath ? ' selected' : '';
    options.push(`<option value="${escapeHtml(font.path)}"${selected}>${escapeHtml(font.name)}</option>`);
  }
  return options.join('');
}

function renderCaptionBoxInspector() {
  if (!elements.captionBoxList) {
    return;
  }

  if (!isImageMode()) {
    elements.captionBoxList.innerHTML = '';
    return;
  }

  ensureSelectedCaptionBox();
  const boxes = state.settings.caption_boxes || [];
  elements.captionBoxList.innerHTML = boxes.map((box, index) => {
    const isSelected = box.id === state.selectedCaptionBoxId;
    const canDelete = boxes.length > 1;
    return `
      <section class="caption-editor${isSelected ? ' is-selected' : ''}" data-box-id="${escapeHtml(box.id)}">
        <div class="caption-editor-head">
          <button type="button" class="caption-editor-select button button-secondary" data-action="select-box" data-box-id="${escapeHtml(box.id)}">
            ${escapeHtml(getCaptionBoxLabel(box, index))}
          </button>
          <button type="button" class="caption-editor-delete button button-ghost" data-action="delete-box" data-box-id="${escapeHtml(box.id)}"${canDelete ? '' : ' disabled'}>
            Delete
          </button>
        </div>
        <label>
          Text
          <textarea rows="4" data-action="edit-text" data-box-id="${escapeHtml(box.id)}">${escapeHtml(box.text || '')}</textarea>
        </label>
        <label>
          Font face
          <select data-action="edit-font" data-box-id="${escapeHtml(box.id)}">
            ${getFontSelectMarkup(box.font_path || '')}
          </select>
        </label>
        <div class="two-up">
          <label class="slider-label">
            <span class="slider-heading">
              <span>Font size</span>
              <output class="slider-value">${Number(box.font_size_percent || 11)}%</output>
            </span>
            <input type="range" min="6" max="18" value="${Number(box.font_size_percent || 11)}" data-action="edit-font-size" data-box-id="${escapeHtml(box.id)}" />
          </label>
          <label>
            Font color
            <input type="color" value="${escapeHtml(box.text_color || '#ffffff')}" data-action="edit-text-color" data-box-id="${escapeHtml(box.id)}" />
          </label>
        </div>
      </section>
    `;
  }).join('');
}

function escapeHtml(value) {
  return String(value || '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function renderPreview(imagePath, altText = 'Preview') {
  if (imagePath && elements.stage.dataset.view === 'canvas') setStageView('preview');
  updateSurfaceImage({
    imageElement: elements.previewImage,
    emptyStateElement: elements.previewEmptyState,
    imagePath,
    altText
  });
}

function renderCanvas(imagePath, altText = 'Canvas') {
  updateSurfaceImage({
    imageElement: elements.canvasImage,
    emptyStateElement: elements.canvasEmptyState,
    imagePath,
    altText
  });
  renderCaptionOverlay();
}

function updateSurfaceImage({ imageElement, emptyStateElement, imagePath, altText }) {
  if (!imagePath) {
    imageElement.classList.add('hidden');
    imageElement.removeAttribute('src');
    imageElement.alt = altText;
    emptyStateElement.classList.remove('hidden');
    return;
  }
  const imageUrl = new URL(buildFileUrl(imagePath));
  imageUrl.searchParams.set('ts', String(Date.now()));
  imageElement.src = imageUrl.href;
  imageElement.alt = altText;
  imageElement.classList.remove('hidden');
  emptyStateElement.classList.add('hidden');
}

const browserFontLoadCache = new Map();
const BROWSER_EMOJI_FALLBACKS = ['Segoe UI Emoji', 'Apple Color Emoji', 'Noto Color Emoji', 'Segoe UI', 'sans-serif'];

function normalizeRenderText(value) {
  return String(value || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .join('\n')
    .trim();
}

function hasCaptionText(boxes = []) {
  return boxes.some((box) => Boolean(normalizeRenderText(box?.text)));
}

function buildFileUrl(filePath) {
  return window.memeApi.fileUrl(String(filePath || ''));
}

function buildPreparedSourceStem(inputPath, fallback = 'prepared-source') {
  const fileName = String(inputPath || '').trim().split(/[\\/]/).pop() || '';
  const stem = (fileName ? fileName.replace(/\.[^.]+$/, '') : fallback)
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, '-')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return stem || fallback;
}

function makeBrowserFontAlias(fontPath) {
  const encodedPath = Array.from(String(fontPath || ''), (character) => character.codePointAt(0).toString(16)).join('-');
  return `MemeBuilder-${encodedPath || 'font'}`;
}

async function ensureBrowserFontLoaded(fontPath, fontName = '') {
  const normalizedPath = String(fontPath || '').trim();
  if (!normalizedPath || typeof FontFace !== 'function') {
    return String(fontName || '').trim();
  }
  const cacheKey = normalizedPath;
  if (!browserFontLoadCache.has(cacheKey)) {
    browserFontLoadCache.set(cacheKey, (async () => {
      try {
        const alias = makeBrowserFontAlias(normalizedPath);
        const fontFace = new FontFace(alias, `url("${buildFileUrl(normalizedPath)}")`);
        await fontFace.load();
        document.fonts.add(fontFace);
        await document.fonts.ready;
        return alias;
      } catch {
        browserFontLoadCache.delete(cacheKey);
        throw new Error(`Font could not be loaded: ${fontName || normalizedPath}. Reload fonts and select an available font.`);
      }
    })());
  }
  return browserFontLoadCache.get(cacheKey);
}

function buildBrowserFontFamily(primaryFamily = '') {
  const families = [];
  const normalizedPrimary = String(primaryFamily || '').replaceAll('"', '').trim();
  if (normalizedPrimary) {
    families.push(`"${normalizedPrimary}"`);
  }
  for (const fallback of BROWSER_EMOJI_FALLBACKS) {
    families.push(fallback.includes(' ') ? `"${fallback}"` : fallback);
  }
  return families.join(', ');
}

function loadImageFromPath(filePath) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`Could not load image for rendering: ${filePath}`));
    image.src = buildFileUrl(filePath);
  });
}

function wrapParagraphToWidth(context, paragraph, maxWidth) {
  const words = String(paragraph || '').split(/\s+/).filter(Boolean);
  if (!words.length) {
    return [''];
  }

  const lines = [];
  let current = words[0];
  for (const word of words.slice(1)) {
    const candidate = `${current} ${word}`;
    if (context.measureText(candidate).width <= maxWidth) {
      current = candidate;
      continue;
    }
    lines.push(current);
    current = word;
  }
  lines.push(current);
  return lines;
}

function wrapTextToWidth(context, text, maxWidth) {
  const paragraphs = String(text || '').split('\n');
  const lines = [];
  for (const paragraph of paragraphs) {
    const trimmed = paragraph.trim();
    if (!trimmed) {
      lines.push('');
      continue;
    }
    lines.push(...wrapParagraphToWidth(context, trimmed, maxWidth));
  }
  return lines;
}

function fitCanvasTextBlock(context, text, options) {
  const {
    fontFamily,
    fontWeight = 800,
    requestedSize,
    minSize = 12,
    maxWidth,
    maxHeight,
    lineHeightRatio = 1.08
  } = options;
  const minimum = Math.max(6, Math.floor(minSize));
  let size = Math.max(minimum, Math.floor(requestedSize));
  let fallbackLines = [''];

  while (size >= minimum) {
    const fontSpec = `${fontWeight} ${size}px ${fontFamily}`;
    context.font = fontSpec;
    const lines = wrapTextToWidth(context, text, maxWidth);
    fallbackLines = lines;
    const lineHeight = Math.max(size * lineHeightRatio, size + 2);
    const widest = lines.reduce((maxWidthSeen, line) => Math.max(maxWidthSeen, context.measureText(line || ' ').width), 0);
    const totalHeight = Math.max(lineHeight, lines.length * lineHeight);
    if (widest <= maxWidth && totalHeight <= maxHeight) {
      return { fontSpec, fontSize: size, lines, lineHeight };
    }
    size -= 2;
  }

  const fontSpec = `${fontWeight} ${minimum}px ${fontFamily}`;
  context.font = fontSpec;
  return {
    fontSpec,
    fontSize: minimum,
    lines: fallbackLines,
    lineHeight: Math.max(minimum * lineHeightRatio, minimum + 2)
  };
}

function drawCenteredTextBlock(context, options) {
  const {
    text,
    left,
    top,
    width,
    height,
    fontFamily,
    requestedSize,
    minSize = 12,
    fillStyle,
    strokeStyle = '',
    strokeWidth = 0,
    fontWeight = 800
  } = options;
  const normalizedText = normalizeRenderText(text);
  if (!normalizedText) {
    return;
  }

  const fitted = fitCanvasTextBlock(context, normalizedText, {
    fontFamily,
    fontWeight,
    requestedSize,
    minSize,
    maxWidth: width,
    maxHeight: height
  });

  context.save();
  context.font = fitted.fontSpec;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.lineJoin = 'round';
  context.lineCap = 'round';
  context.fillStyle = fillStyle;
  context.strokeStyle = strokeStyle;
  context.lineWidth = strokeWidth;

  const centerX = left + (width / 2);
  const totalHeight = fitted.lines.length * fitted.lineHeight;
  const startY = top + ((height - totalHeight) / 2) + (fitted.lineHeight / 2);
  fitted.lines.forEach((line, index) => {
    if (!line) {
      return;
    }
    const y = startY + (index * fitted.lineHeight);
    if (strokeWidth > 0) {
      context.strokeText(line, centerX, y);
    }
    context.fillText(line, centerX, y);
  });
  context.restore();
}

function canvasToPngBytes(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(async (blob) => {
      if (!blob) {
        reject(new Error('Could not convert the rendered canvas into a PNG.'));
        return;
      }
      resolve(new Uint8Array(await blob.arrayBuffer()));
    }, 'image/png');
  });
}

function buildRuntimeSettingsWithoutPythonText(settings = {}) {
  return {
    ...settings,
    source_mode: 'image',
    source_text: '',
    source_text_font_path: '',
    source_text_font_name: '',
    meme_top_text: '',
    meme_bottom_text: '',
    meme_font_path: '',
    meme_font_name: '',
    caption_boxes: []
  };
}

async function writePreparedCanvas(canvas, stem) {
  const bytes = await canvasToPngBytes(canvas);
  return window.memeApi.writePreparedImage({ stem, bytes });
}

function captionLayout(box, width, height) {
  const left = Math.max(0, Math.min(width - 1, Math.round(width * Number(box.x_percent || 0) / 100)));
  const top = Math.max(0, Math.min(height - 1, Math.round(height * Number(box.y_percent || 0) / 100)));
  return { left, top,
    width: Math.max(40, Math.min(width - left, Math.round(width * Number(box.width_percent || 0) / 100))),
    height: Math.max(36, Math.min(height - top, Math.round(height * Number(box.height_percent || 0) / 100))) };
}

async function renderCaptionBitmap(box, layout, sourceHeight, settings) {
  const canvas = document.createElement('canvas');
  canvas.width = layout.width;
  canvas.height = layout.height;
  const requestedSize = Math.max(16, Math.round(sourceHeight * Math.max(4, Number(box.font_size_percent || 11)) / 100));
  const primaryFamily = await ensureBrowserFontLoaded(box.font_path, box.font_name);
  drawCenteredTextBlock(canvas.getContext('2d'), {
    text: normalizeRenderText(box.text), left: 0, top: 0, width: layout.width, height: layout.height,
    fontFamily: buildBrowserFontFamily(primaryFamily || box.font_name), requestedSize,
    fillStyle: box.text_color || '#ffffff', strokeStyle: settings.meme_stroke_color || '#000000',
    strokeWidth: Math.max(2, Math.round(requestedSize * 0.085))
  });
  return canvas;
}

async function renderPreparedImageSource(selection) {
  const image = await loadImageFromPath(selection.inputPath);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, image.naturalWidth || image.width);
  canvas.height = Math.max(1, image.naturalHeight || image.height);
  const context = canvas.getContext('2d');
  context.drawImage(image, 0, 0, canvas.width, canvas.height);

  const boxes = Array.isArray(selection.settings.caption_boxes) ? selection.settings.caption_boxes : [];
  for (const box of boxes) {
    const text = normalizeRenderText(box?.text);
    if (!text) {
      continue;
    }
    const layout = captionLayout(box, canvas.width, canvas.height);
    const caption = await renderCaptionBitmap(box, layout, canvas.height, selection.settings);
    context.drawImage(caption, layout.left, layout.top);
  }

  const prepared = await writePreparedCanvas(canvas, buildPreparedSourceStem(selection.inputPath, 'meme-source'));
  return {
    inputPath: prepared.path,
    outputNameHint: selection.inputPath,
    settings: buildRuntimeSettingsWithoutPythonText(selection.settings)
  };
}

async function renderPreparedTextCardSource(selection) {
  const width = Math.max(400, Math.min(2400, Number(selection.settings.source_canvas_width || 1080)));
  const height = Math.max(400, Math.min(2400, Number(selection.settings.source_canvas_height || 1080)));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  context.fillStyle = '#fff8f0';
  context.fillRect(0, 0, width, height);

  const requestedSize = Math.max(12, Math.round(Math.min(width, height) * Math.max(2, Number(selection.settings.source_text_font_size_percent || 16)) / 100));
  const margin = Math.max(24, Math.round(Math.min(width, height) * 0.06));
  const primaryFamily = await ensureBrowserFontLoaded(selection.settings.source_text_font_path, selection.settings.source_text_font_name);
  drawCenteredTextBlock(context, {
    text: selection.settings.source_text,
    left: margin,
    top: margin,
    width: Math.max(60, width - (margin * 2)),
    height: Math.max(80, height - (margin * 2)),
    fontFamily: buildBrowserFontFamily(primaryFamily || selection.settings.source_text_font_name),
    requestedSize,
    minSize: 8,
    fillStyle: selection.settings.source_text_color || '#2d1f14',
    strokeWidth: 0,
    strokeStyle: 'transparent'
  });

  const prepared = await writePreparedCanvas(canvas, 'text-card');
  return {
    inputPath: prepared.path,
    outputNameHint: 'text-card.png',
    settings: buildRuntimeSettingsWithoutPythonText(selection.settings)
  };
}

async function buildRuntimeRenderPayload(selection) {
  if (selection.settings.source_mode === 'text') {
    return renderPreparedTextCardSource(selection);
  }
  if (hasCaptionText(selection.settings.caption_boxes)) {
    return renderPreparedImageSource(selection);
  }
  return {
    inputPath: selection.inputPath,
    outputNameHint: selection.inputPath,
    settings: selection.settings
  };
}

function ensureSelectedCaptionBox() {
  const boxes = state.settings.caption_boxes || [];
  if (!boxes.length) {
    state.selectedCaptionBoxId = '';
    return;
  }
  if (!boxes.some((box) => box.id === state.selectedCaptionBoxId)) {
    state.selectedCaptionBoxId = boxes[0].id;
  }
}

function captionBoxIndex(boxId) {
  return (state.settings.caption_boxes || []).findIndex((box) => box.id === boxId);
}

function createCaptionBoxId() {
  const base = `caption-${Date.now().toString(36)}`;
  let suffix = 0;
  let candidate = base;
  const ids = new Set((state.settings.caption_boxes || []).map((box) => box.id));
  while (ids.has(candidate)) {
    suffix += 1;
    candidate = `${base}-${suffix}`;
  }
  return candidate;
}

function updateCaptionBox(boxId, updates) {
  state.settings = {
    ...state.settings,
    caption_boxes: state.settings.caption_boxes.map((box) => (
      box.id === boxId ? { ...box, ...updates } : box
    ))
  };
  persistSettings();
  renderCaptionOverlay();
  invalidatePreview('Caption box updated. Preview again to render the new placement.');
}

function selectCaptionBox(boxId) {
  state.selectedCaptionBoxId = boxId;
  for (const node of document.querySelectorAll('.caption-editor, .caption-box')) {
    node.classList.toggle('is-selected', node.dataset.boxId === boxId);
  }
}

function addCaptionBox() {
  const preferred = preferredFont(state.fonts);
  const newBox = {
    id: createCaptionBoxId(),
    role: 'free',
    text: '',
    x_percent: 18,
    y_percent: 18,
    width_percent: 64,
    height_percent: 18,
    font_path: preferred?.path || '',
    font_name: preferred?.name || '',
    font_size_percent: 11,
    text_color: '#ffffff'
  };
  state.settings = {
    ...state.settings,
    caption_boxes: [...state.settings.caption_boxes, newBox]
  };
  state.selectedCaptionBoxId = newBox.id;
  persistSettings();
  syncControlsFromState();
  invalidatePreview('New caption box added. Drag it into place and preview again.');
}

function deleteCaptionBox(boxId) {
  if ((state.settings.caption_boxes || []).length <= 1) {
    return;
  }
  state.settings = {
    ...state.settings,
    caption_boxes: state.settings.caption_boxes.filter((box) => box.id !== boxId)
  };
  ensureSelectedCaptionBox();
  persistSettings();
  syncControlsFromState();
  invalidatePreview('Caption box removed. Preview again to render the new layout.');
}

function isImageMode() {
  return (state.settings.source_mode || 'image') === 'image';
}

function shouldShowCaptionOverlay() {
  return isImageMode()
    && Boolean(state.settings.caption_boxes?.length)
    && !elements.canvasImage.classList.contains('hidden');
}

function getCanvasImageBounds() {
  const imageRect = elements.canvasImage.getBoundingClientRect();
  const surfaceRect = elements.canvasSurface.getBoundingClientRect();
  const image = elements.canvasImage;
  const scale = Math.min(imageRect.width / image.naturalWidth, imageRect.height / image.naturalHeight);
  const width = image.naturalWidth * scale || 0;
  const height = image.naturalHeight * scale || 0;
  return {
    left: imageRect.left - surfaceRect.left + (imageRect.width - width) / 2,
    top: imageRect.top - surfaceRect.top + (imageRect.height - height) / 2,
    width,
    height
  };
}

function positionCaptionBox(node, box) {
  const { naturalWidth: width, naturalHeight: height } = elements.canvasImage;
  const layout = captionLayout(box, width, height);
  node.style.left = `${layout.left / width * 100}%`;
  node.style.top = `${layout.top / height * 100}%`;
  node.style.width = `${layout.width / width * 100}%`;
  node.style.height = `${layout.height / height * 100}%`;
  return layout;
}

function positionCaptionOverlay() {
  if (!shouldShowCaptionOverlay()) return;
  const bounds = getCanvasImageBounds();
  if (!bounds.width || !bounds.height) return;
  elements.captionOverlay.classList.remove('hidden');
  elements.captionOverlay.style.inset = 'auto';
  elements.captionOverlay.style.left = `${bounds.left - elements.canvasSurface.clientLeft}px`;
  elements.captionOverlay.style.top = `${bounds.top - elements.canvasSurface.clientTop}px`;
  elements.captionOverlay.style.width = `${bounds.width}px`;
  elements.captionOverlay.style.height = `${bounds.height}px`;
}

function renderCaptionOverlay() {
  ensureSelectedCaptionBox();
  elements.captionOverlay.replaceChildren();
  if (!shouldShowCaptionOverlay() || !elements.canvasImage.naturalWidth) {
    elements.captionOverlay.classList.add('hidden');
    return;
  }
  positionCaptionOverlay();
  state.settings.caption_boxes.forEach((box, index) => {
    const boxElement = document.createElement('button');
    boxElement.type = 'button';
    boxElement.className = `caption-box${box.id === state.selectedCaptionBoxId ? ' is-selected' : ''}`;
    const layout = positionCaptionBox(boxElement, box);
    boxElement.dataset.boxId = box.id;
    const label = getCaptionBoxLabel(box, index);
    boxElement.setAttribute('aria-label', label);
    if (!normalizeRenderText(box.text)) {
      const placeholder = document.createElement('span');
      placeholder.className = 'caption-box-label';
      placeholder.textContent = label;
      boxElement.append(placeholder);
    } else {
      renderCaptionBitmap(structuredClone(box), layout, elements.canvasImage.naturalHeight, state.settings)
        .then(canvas => {
          if (!boxElement.isConnected) return;
          canvas.className = 'caption-box-raster';
          boxElement.append(canvas);
        }).catch(error => setStatus(error.message));
    }

    const handle = document.createElement('div');
    handle.className = 'caption-box-handle';
    boxElement.append(handle);
    boxElement.addEventListener('pointerdown', onCaptionBoxPointerDown);
    boxElement.addEventListener('click', () => selectCaptionBox(box.id));
    elements.captionOverlay.append(boxElement);
  });
}

function onCaptionBoxPointerDown(event) {
  if (state.dragSession || event.button !== 0) return;
  const boxId = event.currentTarget.dataset.boxId;
  const box = state.settings.caption_boxes.find(entry => entry.id === boxId);
  if (!box) return;

  const overlayRect = elements.captionOverlay.getBoundingClientRect();
  if (!overlayRect.width || !overlayRect.height) {
    return;
  }

  selectCaptionBox(boxId);
  const node = event.currentTarget;
  state.dragSession = {
    mode: event.target.closest('.caption-box-handle') ? 'resize' : 'move',
    boxId,
    node,
    pointerId: event.pointerId,
    startClientX: event.clientX,
    startClientY: event.clientY,
    startXPercent: box.x_percent,
    startYPercent: box.y_percent,
    overlayWidth: overlayRect.width,
    overlayHeight: overlayRect.height,
    boxWidthPercent: box.width_percent,
    boxHeightPercent: box.height_percent
  };

  node.setPointerCapture(event.pointerId);
  window.addEventListener('pointermove', onCaptionBoxPointerMove);
  window.addEventListener('pointerup', onCaptionBoxPointerUp);
  window.addEventListener('pointercancel', onCaptionBoxPointerUp);
  window.addEventListener('lostpointercapture', onCaptionBoxPointerUp);
  event.preventDefault();
}

function onCaptionBoxPointerMove(event) {
  if (!state.dragSession || event.pointerId !== state.dragSession.pointerId) {
    return;
  }

  const deltaX = event.clientX - state.dragSession.startClientX;
  const deltaY = event.clientY - state.dragSession.startClientY;
  const deltaXPercent = (deltaX / state.dragSession.overlayWidth) * 100;
  const deltaYPercent = (deltaY / state.dragSession.overlayHeight) * 100;

  let updates;
  if (state.dragSession.mode === 'resize') {
    const nextWidth = clamp(
      state.dragSession.boxWidthPercent + deltaXPercent,
      18,
      100 - state.dragSession.startXPercent
    );
    const nextHeight = clamp(
      state.dragSession.boxHeightPercent + deltaYPercent,
      10,
      100 - state.dragSession.startYPercent
    );
    updates = { width_percent: nextWidth, height_percent: nextHeight };
  } else {
    const nextX = clamp(
      state.dragSession.startXPercent + deltaXPercent,
      0,
      100 - state.dragSession.boxWidthPercent
    );
    const nextY = clamp(
      state.dragSession.startYPercent + deltaYPercent,
      0,
      100 - state.dragSession.boxHeightPercent
    );
    updates = { x_percent: nextX, y_percent: nextY };
  }

  const drag = state.dragSession;
  const box = state.settings.caption_boxes.find(entry => entry.id === drag.boxId);
  if (!box || Object.keys(updates).every(key => box[key] === updates[key])) return;
  // Keep the captured node and its bitmap in place. Refit resized text on release.
  Object.assign(box, updates);
  positionCaptionBox(drag.node, box);
  if (!drag.changed) {
    drag.changed = true;
    invalidatePreview('Caption box moved or resized. Preview again to see the result.');
  }
}

function onCaptionBoxPointerUp(event) {
  const drag = state.dragSession;
  if (!drag || event.pointerId !== drag.pointerId) return;
  state.dragSession = null;
  window.removeEventListener('pointermove', onCaptionBoxPointerMove);
  window.removeEventListener('pointerup', onCaptionBoxPointerUp);
  window.removeEventListener('pointercancel', onCaptionBoxPointerUp);
  window.removeEventListener('lostpointercapture', onCaptionBoxPointerUp);
  if (drag.changed) {
    persistSettings();
    if (drag.mode === 'resize') renderCaptionOverlay();
  }
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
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
  renderPreview('', 'Preview');
  setStatus(message);
}

function collectSettings() {
  const sourceFontPath = elements.sourceFontSelect.value;
  const selectedSourceFont = state.fonts.find((entry) => entry.path === sourceFontPath);
  const captionBoxes = buildCaptionBoxesFromSettings({ caption_boxes: state.settings.caption_boxes });
  const topBox = captionBoxes.find((box) => box.role === 'top');
  const bottomBox = captionBoxes.find((box) => box.role === 'bottom');
  const firstBox = captionBoxes[0] || {};

  return {
    ...state.settings,
    source_mode: elements.sourceMode.value,
    source_text: elements.sourceText.value,
    source_canvas_width: Number(elements.sourceCanvasWidth.value),
    source_canvas_height: Number(elements.sourceCanvasHeight.value),
    source_text_font_size_percent: Number(elements.sourceTextSize.value),
    source_text_font_path: sourceFontPath,
    source_text_font_name: selectedSourceFont?.name || '',
    source_text_color: elements.sourceTextColor.value,
    pattern_mode: elements.patternMode.value,
    ...Object.fromEntries([...elements.colorChoices.querySelectorAll('input:checked')]
      .map(radio => [radio.name, radio.value])),
    background_scale_percent: Number(elements.backgroundScale.value),
    border_width: Number(elements.borderWidth.value),
    sigil_scale_percent: 50,
    logo_a_corner: elements.iconPosition.value,
    logo_b_corner: elements.logoBPosition.value,
    logo_a_scale_percent: 15,
    logo_a_scale_adjust_percent: Number(elements.iconScale.value),
    logo_b_scale_percent: Math.max(1, Math.min(30, 15 * (1 + Number(elements.iconScale.value) / 100))),
    frame_opacity_percent: Number(elements.frameOpacity.value),
    dot_size_percent: 35,
    dot_gap_percent: 40,
    dot_size_random: true,
    dot_gap_random: true,
    include_logo_b: elements.includeLogoB.checked,
    logos_follow_frame_opacity: elements.iconPosition.value !== 'center',
    meme_top_text: topBox?.text || '',
    meme_bottom_text: bottomBox?.text || '',
    meme_font_path: firstBox.font_path || '',
    meme_font_name: firstBox.font_name || '',
    meme_font_size_percent: Number(firstBox.font_size_percent || 11),
    meme_text_color: firstBox.text_color || '#ffffff',
    caption_boxes: captionBoxes
  };
}

function validateSourceSelection() {
  const settings = collectSettings();
  if (settings.source_mode === 'text') {
    if (!String(settings.source_text || '').trim()) {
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

async function loadFonts(refresh = false) {
  elements.reloadFontsButton.disabled = true;
  try {
    const result = await window.memeApi.listFonts({ refresh });
    if (refresh) { browserFontLoadCache.clear(); document.fonts.clear(); }
    state.fonts = Array.isArray(result?.fonts) ? result.fonts : [];
    const missing = [state.settings.source_text_font_path, state.settings.meme_font_path,
      ...(state.settings.caption_boxes || []).map(box => box.font_path)]
      .filter(font => font && !state.fonts.some(entry => entry.path === font));
    if (missing.length) {
      setStatus('A selected font is missing. Select an available font before rendering.');
    } else if (refresh) {
      setStatus('Font list refreshed.');
    }
    if (refresh) {
      state.previewPath = '';
      state.previewSignature = '';
      renderPreview('', 'Preview');
    }
    state.settings = applyPreferredFonts({
      ...state.settings,
      caption_boxes: buildCaptionBoxesFromSettings(state.settings)
    }, state.fonts);
    persistSettings();
    renderFontOptions();
    syncControlsFromState();
  } catch (error) {
    setStatus(error?.message || 'Font list could not be loaded.');
  } finally {
    elements.reloadFontsButton.disabled = false;
  }
}

async function chooseImage({ resetLayout = false, statusMessage = 'Source image loaded. Adjust the captions and frame, then preview.' } = {}) {
  try {
    const result = await window.memeApi.pickImage();
    if (result?.canceled || !result?.inputPath) return false;
    // A canceled New Image dialog must leave the previous draft and preview intact.
    if (resetLayout) {
      state.settings = buildFreshSettings('image', state.fonts);
      persistSettings();
    }
    state.inputPath = result.inputPath;
    if (elements.stage.dataset.view === 'preview') setStageView('canvas');
    state.previewPath = '';
    state.previewSignature = '';
    state.lastOutputPath = '';
    syncControlsFromState();
    renderCanvas(state.inputPath, 'Selected image');
    renderPreview('', 'Preview');
    setStatus(statusMessage);
    return true;
  } catch (error) {
    setStatus(error?.message || 'Image picker failed.');
    return false;
  }
}

async function replaceImage() {
  await chooseImage({ statusMessage: 'Source image replaced. Existing layout preserved.' });
}

async function startNewImage() {
  await chooseImage({ resetLayout: true, statusMessage: 'New image loaded. Layout reset to defaults.' });
}

async function previewMeme() {
  if (state.busy) return;
  state.busy = true;
  setBusy(true);
  try {
    const selection = structuredClone(validateSourceSelection());
    const signature = buildRenderSignature(selection);
    setStatus('Rendering preview...');
    const runtimePayload = await buildRuntimeRenderPayload(selection);
    const result = await window.memeApi.preview(runtimePayload);
    if (signature !== buildRenderSignature({ inputPath: selection.settings.source_mode === 'text' ? '' : state.inputPath, settings: collectSettings() })) {
      setStatus('Settings changed during rendering. Preview again to see your latest edits.');
      return;
    }
    state.previewPath = result?.outputPath || '';
    state.previewSignature = signature;
    state.previewPayload = runtimePayload;
    renderPreview(state.previewPath, 'Framed meme preview');
    setStatus(`Preview ready${result?.usedPattern ? ` (${result.usedPattern})` : ''}.`);
  } catch (error) {
    setStatus(error?.message || 'Preview failed.');
  } finally {
    state.busy = false;
    setBusy(false);
    syncFrameControlsUi();
  }
}

async function saveMeme() {
  if (state.busy) return;
  state.busy = true;
  setBusy(true);
  try {
    const selection = structuredClone(validateSourceSelection());
    const signature = buildRenderSignature(selection);
    const canReusePreview = Boolean(state.previewPath && state.previewSignature === signature);
    setStatus(canReusePreview ? 'Saving current preview...' : 'Rendering final PNG...');
    const runtimePayload = canReusePreview
      ? state.previewPayload || selection
      : await buildRuntimeRenderPayload(selection);
    const result = await window.memeApi.render({
      ...runtimePayload,
      sourceRenderedPath: canReusePreview ? state.previewPath : ''
    });
    if (result?.canceled) {
      setStatus('Save canceled.');
      return;
    }
    state.lastOutputPath = result?.outputPath || '';
    const current = signature === buildRenderSignature({ inputPath: selection.settings.source_mode === 'text' ? '' : state.inputPath, settings: collectSettings() });
    if (current) {
      state.previewPath = state.lastOutputPath;
      state.previewSignature = signature;
      state.previewPayload = runtimePayload;
      renderPreview(state.lastOutputPath, 'Saved meme');
    }
    elements.revealButton.disabled = !state.lastOutputPath;
    setStatus(`Saved framed meme to ${state.lastOutputPath}${current ? '' : ' (the snapshot from when Save was clicked; newer edits are still in the editor)'}`);
  } catch (error) {
    setStatus(error?.message || 'Save failed.');
  } finally {
    state.busy = false;
    setBusy(false);
    syncFrameControlsUi();
  }
}

async function revealOutput() {
  if (!state.lastOutputPath) {
    setStatus('Save a meme first.');
    return;
  }
  await window.memeApi.revealItem(state.lastOutputPath);
}

function onSettingsChanged() {
  state.settings = collectSettings();
  persistSettings();
  syncSliderOutputs();
  syncFrameControlsUi();
  invalidatePreview();
}

function bindEvents() {
  if (elements.themeToggleButton && elements.themeToggleButton.dataset.themeBound !== 'true') {
    elements.themeToggleButton.dataset.themeBound = 'true';
    elements.themeToggleButton.addEventListener('click', onToggleTheme);
  }

  elements.canvasImage.addEventListener('load', renderCaptionOverlay);
  window.addEventListener('resize', positionCaptionOverlay);
  // The canvas also changes size when switching between split and expanded views.
  new ResizeObserver(positionCaptionOverlay).observe(elements.canvasImage);
  for (const button of elements.viewButtons) {
    button.addEventListener('click', () => {
      const panel = button.dataset.panel;
      setStageView(elements.stage.dataset.view === panel ? 'split' : panel);
    });
  }
  elements.colorChoices.addEventListener('change', onSettingsChanged);
  elements.autoColors.addEventListener('click', () => {
    if (Object.keys(FRAME_ROLES).every(key => state.settings[key] === 'auto')) return;
    for (const radio of elements.colorChoices.querySelectorAll('input[value="auto"]')) radio.checked = true;
    onSettingsChanged();
  });

  elements.chooseImageButton.addEventListener('click', () => chooseImage());
  elements.replaceImageButton.addEventListener('click', replaceImage);
  elements.newImageButton.addEventListener('click', startNewImage);
  elements.addCaptionBoxButton.addEventListener('click', addCaptionBox);

  elements.sourceMode.addEventListener('change', () => {
    state.settings = collectSettings();
    state.settings.source_mode = elements.sourceMode.value;
    persistSettings();
    syncModeUi();
    if (state.settings.source_mode === 'text') {
      state.previewPath = '';
      state.previewSignature = '';
      state.lastOutputPath = '';
      renderCanvas('', 'Canvas');
      renderPreview('', 'Preview');
      setStatus('Text card mode ready. Enter the card text, then preview.');
    } else {
      state.previewPath = '';
      state.previewSignature = '';
      renderCanvas(state.inputPath || '', state.inputPath ? 'Selected image' : 'Canvas');
      renderPreview('', 'Preview');
      setStatus(state.inputPath ? 'Image mode ready.' : 'Choose an image to begin.');
    }
    syncControlsFromState();
  });

  elements.reloadFontsButton.addEventListener('click', () => loadFonts(true));
  elements.previewButton.addEventListener('click', previewMeme);
  elements.saveButton.addEventListener('click', saveMeme);
  elements.revealButton.addEventListener('click', revealOutput);

  elements.captionBoxList.addEventListener('click', (event) => {
    const target = event.target.closest('[data-action]');
    if (!target) {
      return;
    }
    const { action, boxId } = target.dataset;
    if (action === 'select-box') {
      selectCaptionBox(boxId);
      return;
    }
    if (action === 'delete-box') {
      deleteCaptionBox(boxId);
    }
  });

  elements.captionBoxList.addEventListener('input', (event) => {
    const target = event.target.closest('[data-action]');
    if (!target) {
      return;
    }
    const { action, boxId } = target.dataset;
    if (!boxId) {
      return;
    }
    if (action === 'edit-text') {
      updateCaptionBox(boxId, { text: target.value });
      return;
    }
    if (action === 'edit-font') {
      const selectedFont = state.fonts.find((entry) => entry.path === target.value);
      updateCaptionBox(boxId, {
        font_path: target.value,
        font_name: selectedFont?.name || ''
      });
      return;
    }
    if (action === 'edit-font-size') {
      const sliderValue = target.closest('.slider-label')?.querySelector('.slider-value');
      if (sliderValue) {
        sliderValue.textContent = `${target.value}%`;
      }
      updateCaptionBox(boxId, { font_size_percent: Number(target.value) });
      return;
    }
    if (action === 'edit-text-color') {
      updateCaptionBox(boxId, { text_color: target.value });
    }
  });

  [
    elements.sourceText,
    elements.sourceCanvasWidth,
    elements.sourceCanvasHeight,
    elements.sourceTextSize,
    elements.sourceFontSelect,
    elements.sourceTextColor,
    elements.patternMode,
    elements.backgroundScale,
    elements.borderWidth,
    elements.iconPosition,
    elements.iconScale,
    elements.includeLogoB,
    elements.logoBPosition,
    elements.frameOpacity
  ].forEach((element) => {
    const discrete = element.tagName === 'SELECT' || element.type === 'checkbox';
    element.addEventListener(discrete ? 'change' : 'input', onSettingsChanged);
  });
}

function init() {
  buildFrameColorControls();
  applyTheme(readStoredTheme() || 'light');
  syncControlsFromState();
  renderCanvas('', 'Canvas');
  renderPreview('', 'Preview');
  bindEvents();
  loadFonts();
}

init();
