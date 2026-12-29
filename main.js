const path = require('path');
const fs = require('fs');
const { app, BrowserWindow, Menu, Tray, dialog, ipcMain, shell, nativeImage } = require('electron');
const { createFrameMakerService } = require('./modules/frame-maker/frame-service');
const { createIpcPolicy } = require('./modules/ipc-policy');

let mainWindow = null;
let frameMakerService = null;
let tray = null;
let rendering = false;
async function renderOperation(operation) {
  if (rendering) throw new Error('A render or save is already in progress.');
  rendering = true;
  try { return await operation(); } finally { rendering = false; }
}
const policy = createIpcPolicy({ getWindow: () => mainWindow, documentPath: path.join(__dirname, 'src', 'index.html') });
function handle(channel, handler) {
  ipcMain.handle(channel, (event, ...args) => { policy.sender(event); return handler(event, ...args); });
}

function getFrameMakerService() {
  if (!frameMakerService) {
    frameMakerService = createFrameMakerService({ app, process });
  }
  return frameMakerService;
}

function resolveAppIconPath() {
  const fileName = process.platform === 'linux' ? 'icon.png' : 'icon.ico';
  const candidates = app.isPackaged
    ? [
        path.join(process.resourcesPath, 'build', fileName),
        path.join(__dirname, 'build', fileName)
      ]
    : [
        path.join(__dirname, 'build', fileName)
      ];
  return candidates.find((candidate) => fs.existsSync(candidate)) || candidates[0];
}

function resolveTrayIconPath() {
  const fileName = process.platform === 'linux' ? 'tray-icon.png' : 'tray-icon.ico';
  const candidates = app.isPackaged
    ? [
        path.join(process.resourcesPath, 'build', fileName),
        path.join(__dirname, 'build', fileName),
        resolveAppIconPath()
      ]
    : [
        path.join(__dirname, 'build', fileName),
        resolveAppIconPath()
      ];
  return candidates.find((candidate) => fs.existsSync(candidate)) || candidates[0];
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1380,
    height: 940,
    minWidth: 1100,
    minHeight: 760,
    backgroundColor: '#f4ecde',
    show: false,
    icon: resolveAppIconPath(),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  mainWindow.webContents.on('will-navigate', (event, url) => { if (url !== policy.documentUrl) event.preventDefault(); });
  mainWindow.webContents.on('will-attach-webview', event => event.preventDefault());
  mainWindow.webContents.session.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  mainWindow.loadFile(path.join(__dirname, 'src', 'index.html'));
  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
  });
  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function showMainWindow() {
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (mainWindow.isMinimized()) {
      mainWindow.restore();
    }
    mainWindow.show();
    mainWindow.focus();
    return;
  }
  createWindow();
}

function createTray() {
  if (tray) {
    return tray;
  }
  try {
    tray = new Tray(resolveTrayIconPath());
    tray.setToolTip(`Meme Builder ${app.getVersion()}`);
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: `Meme Builder ${app.getVersion()}`, enabled: false },
      {
        label: 'Open Meme Builder',
        click: () => {
          showMainWindow();
        }
      },
      {
        label: 'Quit',
        click: () => {
          app.quit();
        }
      }
    ]));
    tray.on('click', () => {
      showMainWindow();
    });
  } catch (error) {
    console.warn('Tray icon could not be created:', error?.message || String(error));
    tray = null;
  }
  return tray;
}

function buildDefaultOutputPath(inputPath, outputNameHint = '') {
  const parsed = path.parse(String(outputNameHint || inputPath || '').trim() || 'meme.png');
  const fileName = `${parsed.name || 'meme'}-framed.png`;
  return path.join(app.getPath('pictures'), fileName);
}

handle('media:pick-image', async () => {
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
    inputPath: policy.register(result.filePaths[0], 'source')
  };
});

handle('meme:list-fonts', async (_event, options = {}) => {
  const fonts = getFrameMakerService().listFonts({ refresh: options?.refresh === true });
  for (const font of fonts) policy.register(font.path, 'font');
  return { fonts };
});

handle('media:write-prepared-image', async (_event, payload = {}) => {
  if (rendering) throw new Error('Wait for the current render or save to finish.');
  const bytes = payload?.bytes;
  if (!(bytes instanceof Uint8Array) || bytes.byteLength > 64 * 1024 * 1024 || bytes.byteLength < 8) throw new Error('Invalid prepared PNG.');
  const buffer = Buffer.from(bytes);
  if (!buffer.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) throw new Error('Prepared image must be PNG.');
  const image = nativeImage.createFromBuffer(buffer);
  const size = image.getSize();
  if (image.isEmpty() || size.width * size.height > 40000000) throw new Error('Prepared image is too large or invalid.');
  const result = getFrameMakerService().writePreparedSource(payload);
  policy.register(result.path, 'prepared');
  return result;
});

handle('meme:preview', async (_event, payload = {}) => renderOperation(async () => {
  const result = await getFrameMakerService().previewMeme(policy.render(payload, true));
  policy.register(result.outputPath, 'preview');
  return result;
}));

handle('meme:render', async (event, payload = {}) => renderOperation(async () => {
  const parentWindow = BrowserWindow.fromWebContents(event.sender) || mainWindow || undefined;
  policy.render(payload, false);
  let outputPath = '';
  if (!outputPath) {
    const saveResult = await dialog.showSaveDialog(parentWindow, {
      title: 'Save framed meme',
      defaultPath: buildDefaultOutputPath(payload?.inputPath, payload?.outputNameHint),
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
  policy.register(result.outputPath, 'export');
  return {
    canceled: false,
    ...result
  };
}));

handle('shell:reveal-item', async (_event, targetPath = '') => {
  const normalized = String(targetPath || '').trim();
  if (!normalized) {
    return { ok: false };
  }
  policy.file(normalized, ['export']);
  shell.showItemInFolder(normalized);
  return { ok: true };
});

if (!app.requestSingleInstanceLock()) app.exit(0);
app.on('second-instance', showMainWindow);

app.whenReady().then(() => {
  createWindow();
  createTray();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('before-quit', () => {
  try {
    frameMakerService?.dispose();
  } catch (error) {
    console.warn('Temporary image cleanup failed:', error.message);
  }
  if (tray) {
    tray.destroy();
    tray = null;
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
