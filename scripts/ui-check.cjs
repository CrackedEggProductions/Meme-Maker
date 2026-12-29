const { app, BrowserWindow, ipcMain, nativeImage } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const os = require('node:os');
const output = process.env.MEME_UI_ARTIFACTS || fs.mkdtempSync(path.join(os.tmpdir(), 'meme-ui-'));
fs.mkdirSync(output, { recursive: true });
app.setPath('userData', path.join(output, 'profile'));
const baseline = process.argv.includes('--baseline');
ipcMain.handle('meme:list-fonts', () => ({ fonts: [] }));
ipcMain.handle('meme:preview', () => ({ outputPath: '/obsolete-preview.png' }));
app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 1280, height: 720, show: true, webPreferences: {
    preload: path.join(__dirname, '../preload.js'), backgroundThrottling: false, contextIsolation: true, sandbox: !baseline, nodeIntegration: false
  } });
  try {
    await win.loadFile(path.join(__dirname, '../src/index.html'));
    const geometry = [];
    for (const [width, height] of [[1024,768],[1280,720],[1920,1080]]) {
      win.setSize(width, height);
      for (const zoom of [1,1.25,1.5]) {
        win.webContents.setZoomFactor(zoom);
        for (const [iw, ih] of [[400,400],[800,400],[400,800],[200,1000]]) {
          const result = await win.webContents.executeJavaScript(`(async () => {
            const c = document.createElement('canvas'); c.width=${iw}; c.height=${ih};
            c.getContext('2d').fillRect(0,0,c.width,c.height);
            await new Promise(resolve => { elements.canvasImage.onload=resolve; elements.canvasImage.src=c.toDataURL(); });
            elements.canvasImage.classList.remove('hidden');
            elements.canvasEmptyState.classList.add('hidden');
            state.settings.source_mode='image';
            renderCaptionOverlay();
            await new Promise(requestAnimationFrame);
            const b=getCanvasImageBounds(), r=elements.canvasImage.getBoundingClientRect();
            const o=elements.captionOverlay.getBoundingClientRect(), s=elements.canvasSurface.getBoundingClientRect();
            const scale=Math.min(r.width/${iw},r.height/${ih});
            return { actual:b, overlay:{left:o.left-s.left,top:o.top-s.top,width:o.width,height:o.height},
              expected:{left:r.left-s.left+(r.width-${iw}*scale)/2,top:r.top-s.top+(r.height-${ih}*scale)/2,width:${iw}*scale,height:${ih}*scale} };
          })()`);
          geometry.push({width,height,zoom,iw,ih,...result});
          if (!baseline) for (const key of ['left','top','width','height']) {
            assert.ok(Math.abs(result.actual[key]-result.expected[key]) < 0.05, `${key}: ${JSON.stringify(geometry.at(-1))}`);
            // CSS absolute positioning uses the surface padding box, excluding its border.
            assert.ok(Math.abs(result.overlay[key]-result.expected[key]) < 1.1, `overlay ${key}: ${JSON.stringify(geometry.at(-1))}`);
          }
        }
      }
    }
    win.setSize(1280,720); win.webContents.setZoomFactor(1);
    await win.webContents.executeJavaScript('new Promise(requestAnimationFrame).then(() => {renderCaptionOverlay(); elements.canvasSurface.scrollIntoView({block: "center"});})');
    fs.writeFileSync(path.join(output, baseline ? 'before.png' : 'after.png'), (await win.webContents.capturePage()).toPNG());
    fs.writeFileSync(path.join(output, baseline ? 'geometry-before.json' : 'geometry-after.json'), JSON.stringify(geometry,null,2));
    if (!baseline) {
      // At each size the color rows and actions should be usable without horizontal scrolling.
      for (const width of [1100, 1280, 1380]) {
        win.setSize(width, 760);
        const fits = await win.webContents.executeJavaScript(`(async () => {
          await new Promise(requestAnimationFrame);
          const nodes = document.querySelectorAll('.controls-panel, .color-row, .hero, .stage-column');
          const action = elements.previewButton.getBoundingClientRect();
          return [...nodes].every(n => n.scrollWidth <= n.clientWidth + 1)
            && document.elementFromPoint(action.x + 5, action.y + 5) === elements.previewButton;
        })()`);
        assert.equal(fits, true, 'Editor overflow or covered action at ' + width);
      }
      win.setSize(1280,720);
      const colors = await win.webContents.executeJavaScript(`(async () => {
        const canvas = elements.canvasImage.src;
        state.previewPath = 'former.png';
        state.previewSignature = 'former';
        const defaults = [...elements.colorChoices.querySelectorAll('input:checked')].map(n => n.value);
        document.querySelector('[name=frame_background_color][value=black]').click();
        document.querySelector('[name=frame_pattern_color][value=white]').click();
        document.querySelector('[name=frame_border_color][value=red]').click();
        const stored = loadStoredSettings();
        const restored = [stored.frame_background_color, stored.frame_pattern_color, stored.frame_border_color];
        const invalidated = !state.previewPath && !state.previewSignature;
        document.querySelector('[name=frame_pattern_color][value=black]').click();
        const warned = elements.colorHint.textContent.includes('hide the pattern');
        elements.autoColors.click();
        const reset = [...elements.colorChoices.querySelectorAll('input:checked')].map(n => n.value);
        return {defaults, restored, invalidated, warned, reset, sameCanvas: canvas === elements.canvasImage.src};
      })()`);
      assert.deepEqual(colors, {defaults:['auto','auto','auto'], restored:['black','white','red'],
        invalidated:true, warned:true, reset:['auto','auto','auto'], sameCanvas:true});
      const workflow = await win.webContents.executeJavaScript(`(async () => {
        state.settings=buildFreshSettings('image',[]);syncControlsFromState();
        const originalBuilder = buildRuntimeRenderPayload;
        let release; let calls = 0;
        buildRuntimeRenderPayload = () => { calls++; return new Promise(resolve => { release = resolve; }); };
        state.inputPath = '/selected.png';
        const pending = previewMeme();
        const guarded = elements.previewButton.disabled && elements.saveButton.disabled;
        updateCaptionBox(state.settings.caption_boxes[0].id,{text:'edit during preparation'});
        await saveMeme(); release({}); await pending;
        buildRuntimeRenderPayload = originalBuilder;
        return { guarded, calls, text:state.settings.caption_boxes[0].text,
          stale:state.previewPath || '', busy:state.busy };
      })()`);
      assert.deepEqual(workflow,{guarded:true,calls:1,text:'edit during preparation',stale:'',busy:false});
      const raster = await win.webContents.executeJavaScript(`(async () => {
        const image=elements.canvasImage;
        const fixture=document.createElement('canvas');fixture.width=800;fixture.height=400;fixture.getContext('2d').fillRect(0,0,800,400);
        await new Promise(resolve=>{image.onload=resolve;image.src=fixture.toDataURL()});
        state.settings.caption_boxes=[{...defaultCaptionBoxes()[0],text:'Caption parity',x_percent:12,y_percent:30,width_percent:76,height_percent:25}];
        renderCaptionOverlay();
        for(let n=0;n<100 && !document.querySelector('.caption-box-raster');n++) await new Promise(r=>setTimeout(r,10));
        const bitmap=document.querySelector('.caption-box-raster');
        if(!bitmap) throw Error('Caption raster did not appear');
        const layout=captionLayout(state.settings.caption_boxes[0],image.naturalWidth,image.naturalHeight);
        const originalLoad=loadImageFromPath, originalWrite=writePreparedCanvas;
        let prepared;
        loadImageFromPath=async()=>image;
        writePreparedCanvas=async canvas=>{prepared=canvas;return {path:'/prepared.png'}};
        await renderPreparedImageSource({inputPath:'/selected.png',settings:structuredClone(state.settings)});
        loadImageFromPath=originalLoad;writePreparedCanvas=originalWrite;
        const expected=document.createElement('canvas');expected.width=layout.width;expected.height=layout.height;
        const context=expected.getContext('2d');context.fillRect(0,0,layout.width,layout.height);context.drawImage(bitmap,0,0);
        const a=context.getImageData(0,0,layout.width,layout.height).data;
        const b=prepared.getContext('2d').getImageData(layout.left,layout.top,layout.width,layout.height).data;
        let maxDifference=0;for(let n=0;n<a.length;n++)maxDifference=Math.max(maxDifference,Math.abs(a[n]-b[n]));
        const box=document.querySelector('.caption-box').getBoundingClientRect(),overlay=elements.captionOverlay.getBoundingClientRect();
        return {maxDifference, xError:Math.abs((box.left-overlay.left)/overlay.width*image.naturalWidth-layout.left),
          yError:Math.abs((box.top-overlay.top)/overlay.height*image.naturalHeight-layout.top)};
      })()`);
      assert.ok(raster.maxDifference<=1,JSON.stringify(raster));
      assert.ok(raster.xError<=1 && raster.yError<=1,JSON.stringify(raster));
      await win.webContents.executeJavaScript('elements.canvasSurface.scrollIntoView({block: "center"}); new Promise(requestAnimationFrame).then(() => new Promise(requestAnimationFrame))');
      fs.writeFileSync(path.join(output,'caption-parity.png'),(await win.webContents.capturePage()).toPNG());
      // Exercise actual Chromium pointer capture, including a click without a move.
      const evaluate = expression => win.webContents.executeJavaScript(expression);
      win.focus();
      await evaluate(`document.querySelector('[data-panel=canvas]').click();
        state.previewPath = 'keep.png';
        new Promise(requestAnimationFrame).then(() => new Promise(requestAnimationFrame))`);
      assert.equal(await evaluate("elements.stage.dataset.view"), 'canvas');
      async function drag(selector, deltaX, deltaY) {
        const {x,y} = await evaluate(`(() => {
          const b = document.querySelector('${selector}').getBoundingClientRect();
          window.dragTarget = document.querySelector('.caption-box');
          return {x:Math.round(b.left+b.width/2), y:Math.round(b.top+b.height/2)};
        })()`);
        const mouse = (type, x, y) => win.webContents.sendInputEvent({type,x,y,button:'left',clickCount:1});
        mouse('mouseDown', x, y);
        if (deltaX || deltaY) mouse('mouseMove', x+deltaX, y+deltaY);
        mouse('mouseUp', x+deltaX, y+deltaY);
        await evaluate('new Promise(requestAnimationFrame).then(() => new Promise(requestAnimationFrame))');
        return evaluate(`({
          sameNode: window.dragTarget === document.querySelector('.caption-box'),
          preview: state.previewPath, ended: !state.dragSession,
          persisted: loadStoredSettings().caption_boxes[0]
        })`);
      }
      const click = await drag('.caption-box',0,0);
      assert.equal(click.preview,'keep.png');
      const moved = await drag('.caption-box',15,12);
      assert.ok(moved.ended && moved.sameNode && !moved.preview);
      assert.ok(moved.persisted.x_percent > 12 && moved.persisted.y_percent > 30);
      const resized = await drag('.caption-box-handle',-24,16);
      assert.ok(resized.ended && resized.persisted.width_percent < 76 && resized.persisted.height_percent > 25);
      await evaluate("document.querySelector('[data-panel=canvas]').click()");
      assert.equal(await evaluate('elements.stage.dataset.view'),'split');
      console.log('PASS frame color controls, storage, reset, canvas stability, layout, expand, caption drag and resize');
      assert.equal(await win.webContents.executeJavaScript('typeof require'), 'undefined');
      assert.equal(await win.webContents.executeJavaScript("state.settings.frame_opacity_percent=0; syncControlsFromState(); elements.frameOpacity.value"), '0');
      const scales = await win.webContents.executeJavaScript("[-25,0,25].map(v=>{elements.iconScale.value=v; return collectSettings().logo_b_scale_percent})");
      assert.deepEqual(scales,[11.25,15,18.75]);
      await win.webContents.executeJavaScript("window.__injected=false; const probe=document.createElement('script');probe.textContent='window.__injected=true';document.head.append(probe)");
      assert.equal(await win.webContents.executeJavaScript('window.__injected'), false);
    }
    console.log(`PASS ${geometry.length} actual Chromium bitmap/overlay geometries; sandbox, edit races, caption raster parity, opacity, logo units and CSP ${baseline ? 'baseline only' : 'verified'}`);
    app.exit(0);
  } catch (error) { console.error(error); app.exit(1); }
});
