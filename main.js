const path = require('path');
const { app, BrowserWindow, dialog, ipcMain, shell } = require('electron');
const { createFrameMakerService } = require('./modules/frame-maker/frame-service');

let mainWindow = null;
let frameMakerService = null;

function getFrameMakerService() {
  if (!frameMakerService) {
    frameMakerService = createFrameMakerService({ app, process });
  }
  return frameMakerService;
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1380,
    height: 940,
    minWidth: 1100,
    minHeight: 760,
    backgroundColor: '#f4ecde',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });

  mainWindow.loadFile(path.join(__dirname, 'src', 'index.html'));
  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
  });
}

function buildDefaultOutputPath(inputPath) {
  const parsed = path.parse(String(inputPath || '').trim() || 'meme.png');
  const fileName = `${parsed.name || 'meme'}-framed.png`;
  return path.join(app.getPath('pictures'), fileName);
}

ipcMain.handle('media:pick-image', async () => {
  const parentWindow = mainWindow || undefined;
  const result = await dialog.showOpenDialog(parentWindow, {
    title: 'Choose source image',
    properties: ['openFile'],
    filters: [
      { name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp', 'bmp', 'tif', 'tiff'] }
    ]
  });
  if (result.canceled || !result.filePaths.length) {
    return { canceled: true };
  }
  return {
    canceled: false,
    inputPath: result.filePaths[0]
  };
});

ipcMain.handle('meme:list-fonts', async () => ({
  fonts: getFrameMakerService().listFonts()
}));

ipcMain.handle('meme:preview', async (_event, payload = {}) => getFrameMakerService().previewMeme(payload));

ipcMain.handle('meme:render', async (event, payload = {}) => {
  const parentWindow = BrowserWindow.fromWebContents(event.sender) || mainWindow || undefined;
  let outputPath = String(payload?.outputPath || '').trim();
  if (!outputPath) {
    const saveResult = await dialog.showSaveDialog(parentWindow, {
      title: 'Save framed meme',
      defaultPath: buildDefaultOutputPath(payload?.inputPath),
      filters: [{ name: 'PNG image', extensions: ['png'] }]
    });
    if (saveResult.canceled || !saveResult.filePath) {
      return { canceled: true };
    }
    outputPath = saveResult.filePath;
  }

  const result = await getFrameMakerService().renderMeme({
    ...payload,
    outputPath
  });
  return {
    canceled: false,
    ...result
  };
});

ipcMain.handle('shell:reveal-item', async (_event, targetPath = '') => {
  const normalized = String(targetPath || '').trim();
  if (!normalized) {
    return { ok: false };
  }
  shell.showItemInFolder(normalized);
  return { ok: true };
});

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
