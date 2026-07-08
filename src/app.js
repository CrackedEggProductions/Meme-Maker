const STORAGE_KEY = 'meme-builder-settings';
const THEME_STORAGE_KEY = 'meme-maker-theme';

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
  elements.backgroundScale.value = String(settings.background_scale_percent || 115);
  elements.borderWidth.value = String(settings.border_width || 10);
  elements.iconPosition.value = settings.logo_a_corner || 'bottom-right';
  elements.iconScale.value = String(settings.logo_a_scale_adjust_percent || 0);
  elements.includeLogoB.checked = settings.include_logo_b !== false;
  elements.logoBPosition.value = settings.logo_b_corner || 'bottom-left';
  elements.frameOpacity.value = String(settings.frame_opacity_percent || 100);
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
  elements.logoBPosition.disabled = !elements.includeLogoB.checked;
  elements.replaceImageButton.disabled = !state.inputPath;
}

function syncModeUi() {
  const isTextMode = (elements.sourceMode.value || 'image') === 'text';
  elements.imageModeControls.classList.toggle('hidden', isTextMode);
  elements.textModeControls.classList.toggle('hidden', !isTextMode);
  elements.canvasEmptyState.textContent = isTextMode
    ? 'Canvas is used for image memes. Switch back to Image mode to position caption boxes.'
    : 'Choose an image to start laying out captions.';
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
  const cacheBust = `${imagePath.replace(/\\/g, '/')}${imagePath.includes('?') ? '&' : '?'}ts=${Date.now()}`;
  imageElement.src = `file:///${encodeURI(cacheBust)}`;
  imageElement.alt = altText;
  imageElement.classList.remove('hidden');
  emptyStateElement.classList.add('hidden');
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

function updateCaptionBox(boxId, updates, { rerenderInspector = false, rerenderOverlay = false } = {}) {
  state.settings = {
    ...state.settings,
    caption_boxes: state.settings.caption_boxes.map((box) => (
      box.id === boxId ? { ...box, ...updates } : box
    ))
  };
  persistSettings();
  if (rerenderInspector) {
    renderCaptionBoxInspector();
  }
  if (rerenderOverlay) {
    renderCaptionOverlay();
  }
  invalidatePreview('Caption box updated. Preview again to render the new placement.');
}

function selectCaptionBox(boxId) {
  state.selectedCaptionBoxId = boxId;
  renderCaptionBoxInspector();
  renderCaptionOverlay();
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
  return {
    left: imageRect.left - surfaceRect.left,
    top: imageRect.top - surfaceRect.top,
    width: imageRect.width,
    height: imageRect.height
  };
}

function renderCaptionOverlay() {
  ensureSelectedCaptionBox();
  if (!shouldShowCaptionOverlay()) {
    elements.captionOverlay.classList.add('hidden');
    elements.captionOverlay.innerHTML = '';
    return;
  }

  const bounds = getCanvasImageBounds();
  if (!bounds.width || !bounds.height) {
    elements.captionOverlay.classList.add('hidden');
    elements.captionOverlay.innerHTML = '';
    return;
  }

  elements.captionOverlay.classList.remove('hidden');
  elements.captionOverlay.style.left = `${bounds.left}px`;
  elements.captionOverlay.style.top = `${bounds.top}px`;
  elements.captionOverlay.style.width = `${bounds.width}px`;
  elements.captionOverlay.style.height = `${bounds.height}px`;
  elements.captionOverlay.style.inset = 'auto';
  elements.captionOverlay.innerHTML = '';

  state.settings.caption_boxes.forEach((box, index) => {
    const boxElement = document.createElement('button');
    boxElement.type = 'button';
    boxElement.className = `caption-box${box.id === state.selectedCaptionBoxId ? ' is-selected' : ''}`;
    boxElement.style.left = `${box.x_percent}%`;
    boxElement.style.top = `${box.y_percent}%`;
    boxElement.style.width = `${box.width_percent}%`;
    boxElement.style.height = `${box.height_percent}%`;
    boxElement.dataset.boxId = box.id;

    const label = document.createElement('span');
    label.className = 'caption-box-label';
    label.textContent = getCaptionBoxLabel(box, index);
    boxElement.append(label);

    const textElement = document.createElement('div');
    textElement.className = 'caption-box-text';
    textElement.textContent = String(box.text || getCaptionBoxLabel(box, index));
    textElement.style.color = box.text_color || '#ffffff';
    textElement.style.fontSize = `${Math.max(12, Math.round(bounds.height * Math.max(4, Number(box.font_size_percent || 11)) / 100))}px`;
    textElement.style.fontFamily = box.font_name
      ? `"${String(box.font_name).replaceAll('"', '')}", "Segoe UI", sans-serif`
      : '"Segoe UI", sans-serif';
    boxElement.append(textElement);

    const handle = document.createElement('div');
    handle.className = 'caption-box-handle';
    handle.dataset.boxId = box.id;
    handle.addEventListener('pointerdown', onCaptionBoxResizePointerDown);
    boxElement.append(handle);

    boxElement.addEventListener('pointerdown', onCaptionBoxPointerDown);
    elements.captionOverlay.append(boxElement);
  });
}

function onCaptionBoxPointerDown(event) {
  if (event.target?.closest('.caption-box-handle')) {
    return;
  }
  const boxId = event.currentTarget?.dataset?.boxId;
  const box = state.settings.caption_boxes.find((entry) => entry.id === boxId);
  if (!box) {
    return;
  }

  const overlayRect = elements.captionOverlay.getBoundingClientRect();
  if (!overlayRect.width || !overlayRect.height) {
    return;
  }

  state.selectedCaptionBoxId = boxId;
  state.dragSession = {
    mode: 'move',
    boxId,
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

  event.currentTarget.setPointerCapture?.(event.pointerId);
  window.addEventListener('pointermove', onCaptionBoxPointerMove);
  window.addEventListener('pointerup', onCaptionBoxPointerUp);
  window.addEventListener('pointercancel', onCaptionBoxPointerUp);
  renderCaptionOverlay();
  event.preventDefault();
}

function onCaptionBoxResizePointerDown(event) {
  const boxId = event.currentTarget?.dataset?.boxId;
  const box = state.settings.caption_boxes.find((entry) => entry.id === boxId);
  if (!box) {
    return;
  }

  const overlayRect = elements.captionOverlay.getBoundingClientRect();
  if (!overlayRect.width || !overlayRect.height) {
    return;
  }

  state.selectedCaptionBoxId = boxId;
  state.dragSession = {
    mode: 'resize',
    boxId,
    pointerId: event.pointerId,
    startClientX: event.clientX,
    startClientY: event.clientY,
    startWidthPercent: box.width_percent,
    startHeightPercent: box.height_percent,
    startXPercent: box.x_percent,
    startYPercent: box.y_percent,
    overlayWidth: overlayRect.width,
    overlayHeight: overlayRect.height
  };

  event.currentTarget.setPointerCapture?.(event.pointerId);
  window.addEventListener('pointermove', onCaptionBoxPointerMove);
  window.addEventListener('pointerup', onCaptionBoxPointerUp);
  window.addEventListener('pointercancel', onCaptionBoxPointerUp);
  renderCaptionOverlay();
  event.preventDefault();
  event.stopPropagation();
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
      state.dragSession.startWidthPercent + deltaXPercent,
      18,
      100 - state.dragSession.startXPercent
    );
    const nextHeight = clamp(
      state.dragSession.startHeightPercent + deltaYPercent,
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

  state.settings = {
    ...state.settings,
    caption_boxes: state.settings.caption_boxes.map((box) => (
      box.id === state.dragSession.boxId
        ? { ...box, ...updates }
        : box
    ))
  };
  persistSettings();
  renderCaptionOverlay();
}

function onCaptionBoxPointerUp(event) {
  if (!state.dragSession || event.pointerId !== state.dragSession.pointerId) {
    return;
  }

  state.dragSession = null;
  window.removeEventListener('pointermove', onCaptionBoxPointerMove);
  window.removeEventListener('pointerup', onCaptionBoxPointerUp);
  window.removeEventListener('pointercancel', onCaptionBoxPointerUp);
  invalidatePreview('Caption box updated. Preview again to render the new placement.');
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
  renderCanvas(
    state.settings.source_mode === 'image' ? state.inputPath || '' : '',
    state.inputPath ? 'Selected image' : 'Canvas'
  );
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
    background_scale_percent: Number(elements.backgroundScale.value),
    border_width: Number(elements.borderWidth.value),
    sigil_scale_percent: 50,
    logo_a_corner: elements.iconPosition.value,
    logo_b_corner: elements.logoBPosition.value,
    logo_a_scale_percent: 15,
    logo_a_scale_adjust_percent: Number(elements.iconScale.value),
    logo_b_scale_percent: Number(elements.iconScale.value),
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

async function loadFonts() {
  elements.reloadFontsButton.disabled = true;
  try {
    const result = await window.memeApi.listFonts();
    state.fonts = Array.isArray(result?.fonts) ? result.fonts : [];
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

async function chooseImage({ statusMessage = 'Source image loaded. Adjust the captions and frame, then preview.' } = {}) {
  try {
    const result = await window.memeApi.pickImage();
    if (result?.canceled) {
      return false;
    }
    state.inputPath = result?.inputPath || '';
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
  state.settings = buildFreshSettings('image', state.fonts);
  state.inputPath = '';
  state.previewPath = '';
  state.previewSignature = '';
  state.lastOutputPath = '';
  persistSettings();
  syncControlsFromState();
  renderCanvas('', 'Canvas');
  renderPreview('', 'Preview');
  setStatus('Starting a fresh meme. Choose a new image.');
  await chooseImage({ statusMessage: 'New image loaded. Layout reset to defaults.' });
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
    syncFrameControlsUi();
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

function bindEvents() {
  if (elements.themeToggleButton && elements.themeToggleButton.dataset.themeBound !== 'true') {
    elements.themeToggleButton.dataset.themeBound = 'true';
    elements.themeToggleButton.addEventListener('click', onToggleTheme);
  }

  elements.canvasImage.addEventListener('load', renderCaptionOverlay);
  window.addEventListener('resize', renderCaptionOverlay);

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

  elements.reloadFontsButton.addEventListener('click', loadFonts);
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
    const usesInputEvent = element.tagName === 'TEXTAREA'
      || element.tagName === 'SELECT'
      || element.type === 'checkbox'
      || element.type === 'range'
      || element.type === 'number'
      || element.type === 'color';
    const eventName = usesInputEvent ? 'input' : 'change';
    element.addEventListener(eventName, () => {
      state.settings = collectSettings();
      persistSettings();
      syncSliderOutputs();
      syncFrameControlsUi();
      invalidatePreview();
    });
    if (eventName !== 'change') {
      element.addEventListener('change', () => {
        state.settings = collectSettings();
        persistSettings();
        syncSliderOutputs();
        syncFrameControlsUi();
        invalidatePreview();
      });
    }
  });
}

function init() {
  applyTheme(readStoredTheme() || 'light');
  syncControlsFromState();
  renderCanvas('', 'Canvas');
  renderPreview('', 'Preview');
  bindEvents();
  loadFonts();
}

init();
