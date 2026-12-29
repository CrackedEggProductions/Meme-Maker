const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const metadata = require('../package.json');

const root = path.resolve(__dirname, '..');
const outputDirectory = path.join(root, 'dist', 'linux');
const artifact = path.join(outputDirectory, `Meme-Builder-${metadata.version}-amd64.deb`);
const python = process.platform === 'win32' ? 'python' : 'python3';

function run(command, args) {
  const result = spawnSync(command, args, { cwd: root, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${command} exited with ${result.status}`);
}

if (fs.existsSync(outputDirectory) && fs.readdirSync(outputDirectory).length) {
  throw new Error('dist/linux already contains a build. Back it up before building again.');
}

run(python, ['-B', path.join(root, 'test', 'linux-deb.test.py')]);
run(python, ['-B', path.join(root, 'test', 'frame-runtime.test.py')]);
const builderArguments = [
  path.join(root, 'node_modules', 'electron-builder', 'cli.js'),
  '--linux', '--dir', '--x64', '--publish', 'never',
  '--config.directories.output=dist/linux'
];
if (process.env.MEME_BUILDER_ELECTRON_DIST) {
  builderArguments.push(`--config.electronDist=${path.resolve(process.env.MEME_BUILDER_ELECTRON_DIST)}`);
}
run(process.execPath, builderArguments);
run(python, [
  '-B', path.join(__dirname, 'package-linux-deb.py'),
  '--app-dir', path.join(outputDirectory, 'linux-unpacked'), '--output', artifact
]);
run(python, ['-B', path.join(__dirname, 'verify-linux-deb.py'), artifact]);
