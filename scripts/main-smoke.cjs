const { app, dialog, nativeImage } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const assert = require('node:assert/strict');
const output = process.env.MEME_UI_ARTIFACTS || fs.mkdtempSync(path.join(os.tmpdir(), 'meme-main-'));
fs.mkdirSync(output, { recursive: true });
app.setPath('userData', path.join(output, 'main-profile'));
app.getAppPath = () => path.resolve(__dirname, '..');
const inputPath = path.join(output, 'selected # photo.png');
fs.writeFileSync(inputPath, nativeImage.createFromBitmap(Buffer.alloc(400*200*4, Buffer.from([136, 85, 42, 255])),{width:400,height:200}).toPNG());
const outputPath = path.join(output,'saved.png');
dialog.showOpenDialog = async () => ({canceled:false,filePaths:[inputPath]});
dialog.showSaveDialog = async () => ({canceled:false,filePath:outputPath});
app.on('browser-window-created', (_event, win) => {
  win.webContents.setBackgroundThrottling(false);
  async function screenshot(name) {
    console.log('Checking visible editor', name);
    const timeout = setTimeout(() => {
      console.error('Timed out capturing', name);
      app.exit(1);
    }, 15000);
    await win.webContents.executeJavaScript(`(async () => {
      await document.fonts.ready;
      await Promise.all(document.getAnimations().map(a => a.finished.catch(() => {})));
      await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
    })()`);
    const image = await win.webContents.capturePage(undefined, { stayAwake: true });
    clearTimeout(timeout);
    assert.ok(!image.isEmpty());
    fs.writeFileSync(path.join(output, name), image.toPNG());
  }
  win.webContents.once('did-finish-load', async () => {
    try {
      const result = await win.webContents.executeJavaScript(`(async () => {
        await loadFonts(); await chooseImage();
        document.querySelector('[name=frame_background_color][value=white]').click();
        document.querySelector('[name=frame_pattern_color][value=black]').click();
        document.querySelector('[name=frame_border_color][value=red]').click();
        elements.includeLogoB.click();
        elements.backgroundScale.value = '150';
        elements.backgroundScale.dispatchEvent(new Event('input'));
        const caption = document.querySelector('[data-action=edit-text]');
        caption.value = 'Actual caption';
        caption.dispatchEvent(new Event('input', {bubbles:true}));
        await previewMeme();
        if (!state.previewPath) throw Error(elements.statusMessage.textContent);
        const preview = state.previewPath;
        await saveMeme();
        if (!state.lastOutputPath) throw Error(elements.statusMessage.textContent);
        const rejected = [];
        for (const payload of [{ inputPath:'/etc/passwd', settings:{source_mode:'image'} },
          { inputPath:state.inputPath, outputPath:'/tmp/escape.png', settings:{source_mode:'image'} }]) {
          try {await window.memeApi.preview(payload);rejected.push(false);} catch {rejected.push(true);}
        }
        return {preview,output:state.lastOutputPath,rejected,node:typeof require,bridge:typeof window.memeApi.preview};
      })()`);
      assert.equal(result.output,outputPath);
      assert.deepEqual(fs.readFileSync(result.preview),fs.readFileSync(outputPath));
      assert.deepEqual(result.rejected,[true,true]);
      assert.equal(result.node,'undefined');
      assert.equal(result.bridge,'function');
      assert.equal(win.webContents.getLastWebPreferences().sandbox,true);
      const png = nativeImage.createFromPath(outputPath);
      assert.deepEqual(png.getSize(), {width: 600, height: 300});
      const border = png.crop({x: 95, y: 150, width: 1, height: 1}).toBitmap();
      assert.deepEqual([...border], [0, 0, 255, 255]); // BGRA red
      const strip = png.crop({x: 0, y: 0, width: 600, height: 35}).toBitmap();
      const shades = new Set();
      for (let offset = 0; offset < strip.length; offset += 4) {
        assert.equal(strip[offset], strip[offset + 1]);
        assert.equal(strip[offset], strip[offset + 2]);
        shades.add(strip[offset]);
      }
      assert.deepEqual(shades, new Set([0, 255]));
      await win.webContents.executeJavaScript('elements.previewImage.decode()');
      await screenshot('image-frame.png');
      dialog.showOpenDialog = async () => ({canceled:true});
      const kept = await win.webContents.executeJavaScript(`(async () => {
        const snapshot = () => JSON.stringify([state.settings, state.inputPath, state.previewPath,
          state.previewSignature, state.lastOutputPath, elements.canvasImage.src, elements.previewImage.src]);
        const before = snapshot();
        await startNewImage();
        return before === snapshot();
      })()`);
      assert.equal(kept, true);
      dialog.showSaveDialog = async () => ({canceled:true});
      const cancelled = await win.webContents.executeJavaScript(`(async()=>{
        const before=JSON.stringify(state.settings);const preview=state.previewPath;
        await saveMeme();
        return {unchanged:before===JSON.stringify(state.settings),samePreview:preview===state.previewPath,status:elements.statusMessage.textContent};
      })()`);
      assert.deepEqual(cancelled,{unchanged:true,samePreview:true,status:'Save canceled.'});
      dialog.showOpenDialog = async () => ({canceled:false,filePaths:[inputPath]});
      assert.equal(await win.webContents.executeJavaScript(`(async () => {
        await replaceImage();
        const s = collectSettings();
        return s.frame_border_color === 'red' && s.caption_boxes[0].text === 'Actual caption'
          && s.include_logo_b && !state.previewPath;
      })()`), true);
      const textCard = await win.webContents.executeJavaScript(`(async()=>{
        elements.sourceMode.value='text';elements.sourceMode.dispatchEvent(new Event('change'));
        elements.sourceText.value='Text card after image';elements.sourceText.dispatchEvent(new Event('input'));
        await previewMeme();return {path:state.previewPath,status:elements.statusMessage.textContent};
      })()`);
      assert.ok(textCard.path,textCard.status);
      assert.equal(await win.webContents.executeJavaScript(`(async () => {
        await elements.previewImage.decode();
        const img = elements.previewImage;
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        const context = canvas.getContext('2d');
        context.drawImage(img, 0, 0);
        return [...context.getImageData(265, 810, 1, 1).data].join(',');
      })()`), '255,0,0,255');
      await win.webContents.executeJavaScript('onToggleTheme()');
      const before = win.webContents.getURL();
      await win.webContents.executeJavaScript("window.location.href='https://example.invalid/blocked'");
      await new Promise(resolve=>setTimeout(resolve,100));
      assert.equal(win.webContents.getURL(),before);
      await screenshot('main-smoke.png');
      assert.equal(await win.webContents.executeJavaScript(`(async () => {
        elements.sourceMode.value = 'image';
        elements.sourceMode.dispatchEvent(new Event('change'));
        await startNewImage();
        const settings = collectSettings();
        return settings.frame_border_color === 'auto' && !settings.include_logo_b
          && settings.caption_boxes.every(box => !box.text);
      })()`), true);
      console.log('PASS selected frame colors in PNG and text card, New Image cancel and reset, Replace Image');
      console.log('PASS sandboxed production main/preload: pick image, caption, Python preview, byte-identical Save, file authority, blocked navigation');
      app.exit(0);
    } catch(error) { console.error(error); app.exit(1); }
  });
});
require('../main.js');
