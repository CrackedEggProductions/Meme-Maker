const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('memeApi', {
  pickImage: () => ipcRenderer.invoke('media:pick-image'),
  listFonts: () => ipcRenderer.invoke('meme:list-fonts'),
  preview: (payload) => ipcRenderer.invoke('meme:preview', payload),
  render: (payload) => ipcRenderer.invoke('meme:render', payload),
  revealItem: (targetPath) => ipcRenderer.invoke('shell:reveal-item', targetPath)
});
