const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '../src/app.js'), 'utf8');
function harness(overrides = {}) {
  const state = { inputPath: 'photo.jpg', settings: { caption_boxes: [{ text: 'original' }] } };
  const context = vm.createContext({ state, structuredClone, window: { memeApi: {
    preview: async () => ({ outputPath: 'preview.png' }), render: async () => ({ canceled: true })
  } }, validateSourceSelection: () => structuredClone({ inputPath: state.inputPath, settings: state.settings }),
  collectSettings: () => state.settings,
  buildRuntimeRenderPayload: async selection => selection,
  buildRenderSignature: JSON.stringify, persistSettings() {}, setBusy() {}, setStatus() {},
  renderPreview() {}, syncFrameControlsUi() {}, syncControlsFromState() {}, ...overrides });
  vm.runInContext(source.slice(source.indexOf('async function previewMeme('), source.indexOf('async function revealOutput(')), context);
  return context;
}
test('preparation is guarded and cannot discard edits or start a second operation', async () => {
  let finish; let calls = 0; let busy;
  const app = harness({ setBusy(value) { busy = value; }, buildRuntimeRenderPayload: () => {
    calls++; return new Promise(resolve => { finish = resolve; });
  } });
  const pending = app.previewMeme();
  assert.equal(busy, true);
  app.state.settings = { caption_boxes: [{ text: 'new edit' }] };
  await app.saveMeme();
  assert.equal(calls, 1);
  finish({}); await pending;
  assert.equal(app.state.settings.caption_boxes[0].text, 'new edit');
  assert.equal(busy, false);
});
test('obsolete render completion cannot restore an invalidated preview', async () => {
  let finish; let displayed = '';
  const app = harness({ window: { memeApi: { preview: () => new Promise(resolve => { finish = resolve; }) } },
    renderPreview(value) { displayed = value; } });
  const pending = app.previewMeme(); await new Promise(setImmediate);
  app.state.settings = { caption_boxes: [{ text: 'new edit' }] };
  finish({ outputPath: 'obsolete.png' }); await pending;
  assert.equal(displayed, '');
});
test('matching preview saves without preparing a second full resolution image', async () => {
  let preparations = 0;
  const app = harness({ buildRuntimeRenderPayload: async selection => { preparations++; return selection; } });
  await app.previewMeme(); await app.saveMeme();
  assert.equal(preparations, 1);
  assert.equal(app.state.settings.caption_boxes[0].text, 'original');
});
test('failed preparation releases the operation guard', async () => {
  let busy;
  const app = harness({ setBusy(value) { busy = value; }, buildRuntimeRenderPayload: async () => { throw Error('font failed'); } });
  await app.previewMeme(); assert.equal(busy, false);
  assert.equal(Boolean(app.state.busy), false);
});
test('text-card preview remains current after switching from an image draft',async()=>{
  const app=harness();
  app.state.settings={source_mode:'text',source_text:'Hello',caption_boxes:[]};
  app.validateSourceSelection=()=>structuredClone({inputPath:'',settings:app.state.settings});
  await app.previewMeme();
  assert.equal(app.state.previewPath,'preview.png');
});
