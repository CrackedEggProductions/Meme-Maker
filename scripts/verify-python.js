const { spawnSync } = require('node:child_process');
const path = require('node:path');
const { buildPythonCandidates } = require('../modules/frame-maker/frame-service');
let candidate;
for (const entry of buildPythonCandidates(process)) {
  const probe = spawnSync(entry.command, [...entry.args, '-B', '-c', 'import PIL'], { encoding: 'utf8' });
  if (probe.status === 0) { candidate = entry; break; }
}
if (!candidate) throw new Error('Verification requires Python with Pillow; use MEME_BUILDER_PYTHON.');
for (const suite of ['frame-runtime.test.py','linux-deb.test.py']) {
  const result = spawnSync(candidate.command, [...candidate.args, '-B', path.join(__dirname, '../test', suite)], { stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status || 1);
}
