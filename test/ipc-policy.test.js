const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createIpcPolicy } = require('../modules/ipc-policy');
function fixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(),'meme-ipc-'));
  const contents = { mainFrame: { url: 'file:///app/index.html' } };
  const policy = createIpcPolicy({getWindow:()=>({webContents:contents}),documentPath:'/app/index.html'});
  const source = path.join(root,'image.png');fs.writeFileSync(source,'fixture'); policy.register(source,'source');
  return {policy,contents,source};
}
test('IPC allows only the application main frame',()=>{
  const {policy,contents}=fixture();
  policy.sender({sender:contents,senderFrame:contents.mainFrame});
  assert.throws(()=>policy.sender({sender:contents,senderFrame:{url:contents.mainFrame.url}}),/Untrusted/);
  assert.throws(()=>policy.sender({sender:{},senderFrame:contents.mainFrame}),/Untrusted/);
  contents.mainFrame.url='https://evil.example';
  assert.throws(()=>policy.sender({sender:contents,senderFrame:contents.mainFrame}),/Untrusted/);
});
test('file authority rejects arbitrary sources, export paths and font reads',()=>{
  const {policy,source}=fixture();
  policy.render({inputPath:source,settings:{source_mode:'image'}},true);
  for (const payload of [
    {inputPath:'/etc/passwd',settings:{source_mode:'image'}},
    {inputPath:source,outputPath:'/tmp/overwrite.png',settings:{}},
    {inputPath:source,settings:{meme_font_path:'/etc/passwd'}},
    {inputPath:source,settings:{border_width:Infinity}},
    {inputPath:source,settings:{source_canvas_width:100000}},
  ]) assert.throws(()=>policy.render(payload,true));
});

test('frame colors accept only the frame palette and automatic selection', () => {
  const { policy, source } = fixture();
  for (const key of ['frame_background_color', 'frame_pattern_color', 'frame_border_color']) {
    const check = value => policy.render({inputPath: source, settings: {[key]: value}}, true);
    for (const color of ['auto', 'black', 'red', 'white']) check(color);
    for (const invalid of ['green', '#ff0000', '', null, 123]) assert.throws(() => check(invalid));
  }
});
