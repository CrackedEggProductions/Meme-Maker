const { spawnSync } = require('node:child_process');
const path = require('node:path');
let binary = process.env.MEME_BUILDER_ELECTRON;
if (!binary) {
  try { binary = require('electron'); } catch { throw new Error('Use installed development Electron or set MEME_BUILDER_ELECTRON to an existing compatible Electron executable.'); }
}
for (const script of ['ui-check.cjs','main-smoke.cjs']) {
  const result = spawnSync(binary, ['--disable-gpu', path.join(__dirname, script)], { stdio: 'inherit', env: { ...process.env, ELECTRON_RUN_AS_NODE: '' } });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status || 1);
}
