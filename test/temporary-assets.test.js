const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createFrameMakerService } = require('../modules/frame-maker/frame-service');
function fixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'meme-assets-'));
  const service = createFrameMakerService({ app: { isPackaged: false, getPath: () => root, getAppPath: () => path.join(__dirname, '..') }, process });
  return { root, service };
}
test('50 prepared sources keep only the current image without a generated-image history', () => {
  const { root, service } = fixture();
  const generated=[];
  for (let n = 0; n < 50; n++) generated.push(service.writePreparedSource({ bytes: [137,80,78,71,13,10,26,10], stem: 'test' }).path);
  const latest=generated.at(-1);
  assert.equal(fs.readdirSync(path.join(root, 'prepared-sources')).length, 1);
  assert.equal(fs.existsSync(latest), true);
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'temporary-assets.json')));
  assert.equal(manifest.active.length,1);
  assert.equal(manifest.quarantine.length,0);
  assert.equal(fs.existsSync(path.join(root,'temporary-quarantine')),false);
  assert.equal(generated.slice(0,-1).every(file=>!fs.existsSync(file)),true);
  const restarted = createFrameMakerService({ app: { isPackaged: false, getPath: () => root, getAppPath: () => path.join(__dirname, '..') }, process });
  restarted.writePreparedSource({ bytes: [137,80,78,71,13,10,26,10], stem: 'new' });
  assert.equal(fs.readdirSync(path.join(root, 'prepared-sources')).length, 1);
  assert.equal(fs.existsSync(latest),false);
});
test('font reload invalidates service discovery cache', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'meme-font-reload-'));
  const fontRoot = path.join(root, 'modules', 'meme-fonts'); fs.mkdirSync(fontRoot, { recursive: true });
  const service = createFrameMakerService({ app: { isPackaged: false, getPath: () => root, getAppPath: () => root }, process: { platform: 'linux', env: { HOME: root } } });
  const before = service.listFonts();
  fs.writeFileSync(path.join(fontRoot, 'Anton-new.ttf'), 'fixture');
  assert.equal(before.some(font => font.path.startsWith(fontRoot)), false);
  assert.equal(service.listFonts({ refresh: true }).some(font => font.path.startsWith(fontRoot)), true);
});
test('pinned temporary sources survive replacement and retire only after the last reader', () => {
  const { createTemporaryAssets } = require('../modules/frame-maker/temporary-assets');
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'meme-pins-'));
  const directory=path.join(root,'prepared-sources');fs.mkdirSync(directory);
  const assets=createTemporaryAssets(root);
  const first=path.join(directory,'first.png'),second=path.join(directory,'second.png');
  fs.writeFileSync(first,'source');assets.register(first,'prepared');assets.pin(first);assets.pin(first);
  fs.writeFileSync(second,'source');assets.register(second,'prepared');
  assert.equal(fs.existsSync(first),true);
  assets.unpin(first);assert.equal(fs.existsSync(first),true);
  assets.unpin(first);assert.equal(fs.existsSync(first),false);
  assert.equal(fs.existsSync(second),true);
  assert.equal(fs.existsSync(path.join(root,'temporary-quarantine')),false);
  assert.throws(()=>assets.register(path.join(root,'user-export.png'),'prepared'),/external/);
});
test('sweep drops dead records while preserving unknown files, symlinks, inputs and exports', () => {
  const { createTemporaryAssets } = require('../modules/frame-maker/temporary-assets');
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'meme-protected-'));
  const directory=path.join(root,'prepared-sources');fs.mkdirSync(directory);
  const source=path.join(root,'user-input.png'),exported=path.join(root,'user-export.png');
  const unknown=path.join(directory,'unknown.png'),link=path.join(directory,'linked.png');
  for(const file of [source,exported,unknown])fs.writeFileSync(file,'must survive');
  fs.symlinkSync(source,link);
  const manifest={version:1,active:[
    {path:path.join(directory,'missing.png'),kind:'prepared'},
    {path:link,kind:'prepared'},{path:source,kind:'prepared'},{path:exported,kind:'preview'}
  ],quarantine:[]};
  fs.writeFileSync(path.join(root,'temporary-assets.json'),JSON.stringify(manifest));
  createTemporaryAssets(root).sweep();
  for(const file of [source,exported,unknown])assert.equal(fs.readFileSync(file,'utf8'),'must survive');
  assert.equal(fs.lstatSync(link).isSymbolicLink(),true);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root,'temporary-assets.json'))).active,[]);
});
test('a symlinked temporary directory cannot authorize deletion of the files it points to', () => {
  const { createTemporaryAssets } = require('../modules/frame-maker/temporary-assets');
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'meme-linked-directory-'));
  const originals=path.join(root,'originals');fs.mkdirSync(originals);
  const original=path.join(originals,'source.png');fs.writeFileSync(original,'original');
  const directory=path.join(root,'prepared-sources');fs.symlinkSync(originals,directory,'dir');
  fs.writeFileSync(path.join(root,'temporary-assets.json'),JSON.stringify({version:1,
    active:[{path:path.join(directory,'source.png'),kind:'prepared'}],quarantine:[]}));
  createTemporaryAssets(root).sweep();
  assert.equal(fs.readFileSync(original,'utf8'),'original');
  assert.equal(fs.lstatSync(directory).isSymbolicLink(),true);
});
test('dispose discards only owned idle files and keeps pinned readers until they release', () => {
  const { createTemporaryAssets } = require('../modules/frame-maker/temporary-assets');
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'meme-dispose-'));
  const directory=path.join(root,'prepared-sources');fs.mkdirSync(directory);
  const assets=createTemporaryAssets(root);
  const pinned=path.join(directory,'pinned.png'),idle=path.join(directory,'idle.png');
  const original=path.join(root,'original.png'),exported=path.join(root,'saved.png'),unknown=path.join(directory,'unknown.png');
  for(const file of [pinned,idle,original,exported,unknown])fs.writeFileSync(file,'image bytes');
  assets.register(pinned,'prepared');assets.pin(pinned);assets.register(idle,'preview');
  assets.dispose();
  assert.equal(fs.existsSync(idle),false);assert.equal(fs.existsSync(pinned),true);
  assets.unpin(pinned);assert.equal(fs.existsSync(pinned),false);
  for(const file of [original,exported,unknown])assert.equal(fs.readFileSync(file,'utf8'),'image bytes');
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root,'temporary-assets.json'))).active,[]);
  const {service}=fixture();
  const prepared=service.writePreparedSource({bytes:[137,80,78,71,13,10,26,10]});
  service.dispose();assert.equal(fs.existsSync(prepared.path),false);
});
for (const pressure of ['size','age']) {
  test(`legacy ${pressure} pressure does not block prepared images, Python previews or either Save path`, async () => {
    const root=fs.mkdtempSync(path.join(os.tmpdir(),'meme-storage-advisory-'));
    const quarantine=path.join(root,'temporary-quarantine');fs.mkdirSync(quarantine);
    const retired=path.join(quarantine,'recoverable.png');
    const recoveryBytes=Buffer.from('preserve these recovery bytes');fs.writeFileSync(retired,recoveryBytes);
    const entry={path:retired,originalPath:path.join(root,'previews','old-preview.png'),
      bytes:pressure==='size'?512*1024*1024:recoveryBytes.length,
      retiredAt:Date.now()-(pressure==='age'?31:1)*86400000};
    // Recorded size simulates existing accumulated storage without allocating 512 MB.
    fs.writeFileSync(path.join(root,'temporary-assets.json'),JSON.stringify({version:1,active:[],quarantine:[entry]}));
    const external=path.join(root,'user-source.png');
    const {execFileSync}=require('node:child_process');
    const python=require('../modules/frame-maker/frame-service').buildPythonCandidates(process)[0];
    execFileSync(python.command,[...python.args,'-B','-c','from PIL import Image; import sys; Image.new("RGB",(40,20),"red").save(sys.argv[1])',external]);
    const sourceBytes=fs.readFileSync(external);
    const service=createFrameMakerService({app:{isPackaged:false,getPath:()=>root,getAppPath:()=>path.join(__dirname,'..')},process});
    const prepared=service.writePreparedSource({bytes:sourceBytes,stem:'prepared'});
    assert.equal('storageNotice' in prepared,false);
    const preview=await service.previewMeme({inputPath:prepared.path,settings:{}});
    assert.equal('storageNotice' in preview,false);
    assert.deepEqual(fs.readFileSync(preview.outputPath).subarray(0,8),Buffer.from([137,80,78,71,13,10,26,10]));
    const saved=await service.renderMeme({inputPath:prepared.path,settings:{},sourceRenderedPath:preview.outputPath,outputPath:path.join(root,'saved-copy.png')});
    assert.equal('storageNotice' in saved,false);
    assert.deepEqual(fs.readFileSync(saved.outputPath),fs.readFileSync(preview.outputPath));
    const fresh=await service.renderMeme({inputPath:prepared.path,settings:{},outputPath:path.join(root,'saved-fresh.png')});
    assert.equal('storageNotice' in fresh,false);
    assert.deepEqual(fs.readFileSync(fresh.outputPath).subarray(0,8),Buffer.from([137,80,78,71,13,10,26,10]));
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root,'temporary-assets.json'))).quarantine,[entry]);
    assert.deepEqual(fs.readFileSync(retired),recoveryBytes);
    assert.deepEqual(fs.readFileSync(external),sourceBytes);
    assert.deepEqual(fs.readdirSync(quarantine),['recoverable.png']);
  });
}
test('50 actual previews keep one active preview and matching Save uses the existing bytes', async () => {
  const { root, service } = fixture();
  const { execFileSync } = require('node:child_process');
  const external=path.join(root,'user-source.png');
  const python = require('../modules/frame-maker/frame-service').buildPythonCandidates(process)[0];
  execFileSync(python.command,[...python.args,'-B','-c','from PIL import Image; import sys; Image.new("RGB",(40,20),"red").save(sys.argv[1])',external]);
  let result;
  const generated=[];
  for (let n=0;n<50;n++) {result=await service.previewMeme({inputPath:external,settings:{}});generated.push(result.outputPath);}
  assert.equal(fs.readdirSync(path.join(root,'previews')).length,1);
  const output=path.join(root,'user-export.png');
  await service.renderMeme({inputPath:external,settings:{},sourceRenderedPath:result.outputPath,outputPath:output});
  assert.deepEqual(fs.readFileSync(output),fs.readFileSync(result.outputPath));
  assert.equal(fs.existsSync(external),true);
  const manifest=JSON.parse(fs.readFileSync(path.join(root,'temporary-assets.json')));
  assert.equal(manifest.active.length,1);
  assert.equal(manifest.quarantine.length,0);
  assert.equal(fs.existsSync(path.join(root,'temporary-quarantine')),false);
  assert.equal(generated.slice(0,-1).every(file=>!fs.existsSync(file)),true);
});
test('restart adopts legacy generated filenames while preserving unknown user files',()=>{
  const {createTemporaryAssets}=require('../modules/frame-maker/temporary-assets');
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'meme-legacy-'));
  const folder=path.join(root,'previews');fs.mkdirSync(folder);
  const legacy=path.join(folder,'photo-1728000000000-preview.png');
  const user=path.join(folder,'my-image.png');fs.writeFileSync(legacy,'old');fs.writeFileSync(user,'user');
  createTemporaryAssets(root).sweep();
  assert.equal(fs.existsSync(legacy),false);assert.equal(fs.existsSync(user),true);
  const manifest=JSON.parse(fs.readFileSync(path.join(root,'temporary-assets.json')));
  assert.deepEqual(manifest.active,[]);
  assert.deepEqual(manifest.quarantine,[]);
  assert.equal(fs.existsSync(path.join(root,'temporary-quarantine')),false);
});
test('startup drops missing legacy quarantine records without changing existing recovery files',()=>{
  const {createTemporaryAssets}=require('../modules/frame-maker/temporary-assets');
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'meme-legacy-records-'));
  const folder=path.join(root,'temporary-quarantine');fs.mkdirSync(folder);
  const existing=path.join(folder,'existing.png');fs.writeFileSync(existing,'keep recovery file');
  const retained={path:existing,originalPath:path.join(root,'previews','old.png'),bytes:18,retiredAt:1};
  const missing={path:path.join(folder,'already-removed.png'),originalPath:path.join(root,'previews','removed.png'),bytes:10,retiredAt:1};
  fs.writeFileSync(path.join(root,'temporary-assets.json'),JSON.stringify({version:1,active:[],quarantine:[retained,missing]}));
  createTemporaryAssets(root).sweep();
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root,'temporary-assets.json'))).quarantine,[retained]);
  assert.equal(fs.readFileSync(existing,'utf8'),'keep recovery file');
  assert.deepEqual(fs.readdirSync(folder),['existing.png']);
});
