const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { DEFAULT_SETTINGS } = require('./frame-maker/frame-service');

function createIpcPolicy({ getWindow, documentPath }) {
  const allowed = new Map();
  const documentUrl = pathToFileURL(documentPath).href;
  function register(filePath, kind) {
    const absolute = path.resolve(filePath);
    allowed.set(absolute, { real: fs.realpathSync(absolute), kind });
    return filePath;
  }
  function file(filePath, kinds) {
    if (typeof filePath !== 'string' || !filePath) throw new Error('An approved file is required.');
    const absolute = path.resolve(filePath);
    const record = allowed.get(absolute);
    if (!record || !kinds.includes(record.kind) || fs.realpathSync(absolute) !== record.real) {
      throw new Error('File was not selected or created by this window.');
    }
    return absolute;
  }
  function sender(event) {
    const contents = getWindow()?.webContents;
    if (!contents || event.sender !== contents || event.senderFrame !== contents.mainFrame
        || event.senderFrame.url !== documentUrl) throw new Error('Untrusted IPC sender.');
  }
  function render(payload, preview) {
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw new Error('Invalid render request.');
    const keys = new Set(['inputPath','settings','outputNameHint','sourceRenderedPath']);
    if (Object.keys(payload).some(key => !keys.has(key))) throw new Error('Unsupported render field.');
    const settings = payload.settings;
    if (!settings || typeof settings !== 'object' || Array.isArray(settings)) throw new Error('Invalid render settings.');
    if (JSON.stringify(settings).length > 200000) throw new Error('Render settings are too large.');
    for (const [key, value] of Object.entries(settings)) {
      if (!(key in DEFAULT_SETTINGS) && key !== 'caption_boxes') throw new Error(`Unsupported setting: ${key}`);
      if (key in DEFAULT_SETTINGS && typeof value !== typeof DEFAULT_SETTINGS[key]) throw new Error(`Invalid setting: ${key}`);
      if (typeof value === 'number' && !Number.isFinite(value)) throw new Error(`Invalid setting: ${key}`);
      if (['frame_background_color', 'frame_pattern_color', 'frame_border_color'].includes(key)
          && !['auto', 'black', 'red', 'white'].includes(value)) throw new Error(`Invalid frame color: ${key}`);
      if (key.endsWith('font_path') && value) file(value, ['font']);
    }
    const ranges = { border_width: [1, 100], frame_opacity_percent: [0, 100],
      background_scale_percent: [100, 250], logo_a_scale_adjust_percent: [-25,25],
      logo_a_scale_percent: [1,100], logo_b_scale_percent: [1,100],
      source_text_font_size_percent: [1,100], meme_font_size_percent: [1,100] };
    for (const [key, [minimum, maximum]] of Object.entries(ranges)) {
      if (settings[key] !== undefined && (settings[key] < minimum || settings[key] > maximum)) throw new Error(`Invalid setting range: ${key}`);
    }
    if (settings.caption_boxes) {
      if (!Array.isArray(settings.caption_boxes) || settings.caption_boxes.length > 50) throw new Error('Invalid captions.');
      for (const box of settings.caption_boxes) {
        if (!box || typeof box !== 'object' || Array.isArray(box)) throw new Error('Invalid caption.');
        if (box.font_path) file(box.font_path, ['font']);
        for (const key of ['x_percent','y_percent','width_percent','height_percent','font_size_percent']) {
          if (box[key] !== undefined && (!Number.isFinite(box[key]) || box[key] < 0 || box[key] > 100)) throw new Error('Invalid caption geometry.');
        }
      }
    }
    if (payload.sourceRenderedPath) {
      if (preview) throw new Error('Preview cannot copy an export.');
      file(payload.sourceRenderedPath, ['preview','export']);
    } else if (settings.source_mode !== 'text') file(payload.inputPath, ['source','prepared']);
    if (settings.source_canvas_width !== undefined && (settings.source_canvas_width < 1 || settings.source_canvas_width > 2400)) throw new Error('Invalid canvas width.');
    if (settings.source_canvas_height !== undefined && (settings.source_canvas_height < 1 || settings.source_canvas_height > 2400)) throw new Error('Invalid canvas height.');
    return payload;
  }
  return { sender, register, file, render, documentUrl };
}
module.exports = { createIpcPolicy };
