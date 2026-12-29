const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

// Only manifest-owned regular files in these private directories may be discarded.
// Keep current images and active readers, without retaining a history of old drafts.
function createTemporaryAssets(root) {
  fs.mkdirSync(root, { recursive: true });
  const manifestPath = path.join(root, 'temporary-assets.json');
  let manifest = { version: 1, active: [], quarantine: [] };
  if (fs.existsSync(manifestPath)) {
    manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    if (manifest.version !== 1 || !Array.isArray(manifest.active) || !Array.isArray(manifest.quarantine)) {
      throw new Error('Temporary image manifest is invalid; preserve it for recovery.');
    }
    manifest.quarantine = manifest.quarantine.filter(item => fs.existsSync(item.path));
  }
  // Adopt only the exact timestamp naming convention used by earlier releases.
  // Unknown files and symlinks in these directories remain untouched.
  for (const [directory, pattern] of [['prepared-sources', /^.+-\d{13}\.png$/], ['previews', /^.+-\d{13}-preview\.png$/]]) {
    const folder = path.join(root, directory);
    if (!fs.existsSync(folder) || fs.lstatSync(folder).isSymbolicLink()) continue;
    for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
      const filePath = path.join(folder, entry.name);
      if (entry.isFile() && pattern.test(entry.name) && !manifest.active.some(item => item.path === filePath)) {
        manifest.active.push({ path: filePath, kind: 'legacy' });
      }
    }
  }
  const pins = new Map();
  const retained = new Map();
  function owned(filePath) {
    if (typeof filePath !== 'string'
      || !['prepared-sources', 'previews'].some(dir => path.dirname(filePath) === path.join(root, dir))
      || path.extname(filePath) !== '.png') return false;
    try {
      const directory = fs.lstatSync(path.dirname(filePath));
      return directory.isDirectory() && !directory.isSymbolicLink();
    } catch (error) {
      if (error.code === 'ENOENT') return false;
      throw error;
    }
  }
  function persist() {
    const pending = `${manifestPath}.${randomUUID()}.tmp`;
    fs.writeFileSync(pending, JSON.stringify(manifest, null, 2));
    fs.renameSync(pending, manifestPath);
  }
  function sweep() {
    const keep = new Set(retained.values());
    manifest.active = manifest.active.filter(item => {
      if (!owned(item?.path)) return false;
      let stats;
      try {
        stats = fs.lstatSync(item.path);
      } catch (error) {
        if (error.code === 'ENOENT') return false;
        throw error;
      }
      if (!stats.isFile() || stats.isSymbolicLink()) return false;
      if (pins.has(item.path) || keep.has(item.path)) return true;
      fs.unlinkSync(item.path);
      return false;
    });
    persist();
  }
  return {
    register(filePath, kind, { retain = true } = {}) {
      if (!owned(filePath)) throw new Error('Cannot own an external image.');
      const stats = fs.lstatSync(filePath);
      if (!stats.isFile() || stats.isSymbolicLink()) throw new Error('Cannot own a non-regular temporary image.');
      manifest.active.push({ path: filePath, kind });
      if (retain) retained.set(kind, filePath);
      persist();
      sweep();
    },
    pin(filePath) { if (filePath) pins.set(filePath, (pins.get(filePath) || 0) + 1); },
    unpin(filePath) {
      const count = pins.get(filePath) || 0;
      if (count <= 1) pins.delete(filePath); else pins.set(filePath, count - 1);
      sweep();
    },
    dispose() { retained.clear(); sweep(); },
    sweep
  };
}
module.exports = { createTemporaryAssets };
