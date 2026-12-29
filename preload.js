const { contextBridge, ipcRenderer } = require('electron');
// Sandboxed preloads cannot import node:url. Encode each path segment without
// treating filename #, ?, or % characters as URL syntax.
function fileUrl(filePath) {
  let normalized = String(filePath);
  if (process.platform === 'win32') normalized = normalized.replaceAll('\\', '/');
  if (normalized.startsWith('//')) {
    const [host, ...parts] = normalized.slice(2).split('/');
    return `file://${host}/${parts.map(encodeURIComponent).join('/')}`;
  }
  if (/^[A-Za-z]:\//.test(normalized)) {
    return `file:///${normalized.slice(0, 2)}${normalized.slice(2).split('/').map(encodeURIComponent).join('/')}`;
  }
  if (!normalized.startsWith('/')) throw new Error('An absolute image path is required.');
  return `file://${normalized.split('/').map(encodeURIComponent).join('/')}`;
}

contextBridge.exposeInMainWorld('memeApi', {
  fileUrl,
  pickImage: () => ipcRenderer.invoke('media:pick-image'),
  writePreparedImage: (payload) => ipcRenderer.invoke('media:write-prepared-image', payload),
  listFonts: (options = {}) => ipcRenderer.invoke('meme:list-fonts', options),
  preview: (payload) => ipcRenderer.invoke('meme:preview', payload),
  render: (payload) => ipcRenderer.invoke('meme:render', payload),
  revealItem: (targetPath) => ipcRenderer.invoke('shell:reveal-item', targetPath)
});
