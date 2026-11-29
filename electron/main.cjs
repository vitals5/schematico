// electron/main.cjs
const { app, BrowserWindow, Menu, dialog, ipcMain, shell, clipboard } = require('electron');
const { catalogPublicationUrl, publicationArticle, PUBLICATION_PAGE } = require('./catalog-links.cjs');
const { githubReleaseUrl } = require('./release-links.cjs');
const path = require('path');
const fs = require('fs');
const { migrateMacroSettings } = require('./settings-migration.cjs');
const { createMacroLibrary } = require('./macro-library.cjs');
const {createRecentFiles}=require('./recent-files.cjs');
const { createCadExportStore } = require('./cad-export.cjs');
let recentStore;
let cadExportStore;
const recentFiles=()=>recentStore??=createRecentFiles(path.join(app.getPath('userData'),'recent-files.json'));
const cadExport=()=>cadExportStore??=createCadExportStore(path.join(app.getPath('userData'),'cad-export-settings.json'));
const macroLibrary = () => createMacroLibrary(path.join(app.getPath('userData'), 'macro-library.json'));
const brandIcon = path.join(__dirname, app.isPackaged
  ? '../dist/branding/icon-256.png' : '../public/branding/icon-256.png');

let mainWindow = null;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 700,
    title: 'Schematico',
    icon: brandIcon,
    backgroundColor: '#12161f',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      nodeIntegration: false,
      contextIsolation: true
    }
  });

  mainWindow.removeMenu();
  Menu.setApplicationMenu(null);

  const isDev = !app.isPackaged;
  if (isDev && process.env.VITE_DEV_SERVER_URL) {
    mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL);
  } else if (isDev && !process.env.ELECTRON_PROD_TEST) {
    mainWindow.loadURL('http://localhost:5173');
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

ipcMain.handle('updates:openRelease', async (_event, tag) => {
  await shell.openExternal(githubReleaseUrl(tag));
  return true;
});

ipcMain.handle('articles:openPortal', async event => {
  if (!mainWindow || event.sender !== mainWindow.webContents) throw new Error('Invalid sender');
  await shell.openExternal('https://www.wscaduniverse.com/');
  return true;
});

ipcMain.handle('catalog:openPublication', async (event, serialized) => {
  if(!mainWindow || event.sender!==mainWindow.webContents)throw new Error('Invalid sender');
  await shell.openExternal(catalogPublicationUrl(serialized));
  return true;
});

ipcMain.handle('catalog:copyAndOpenPublication', async (event, serialized) => {
  if(!mainWindow || event.sender!==mainWindow.webContents)throw new Error('Invalid sender');
  clipboard.writeText(publicationArticle(serialized));
  await shell.openExternal(PUBLICATION_PAGE+'#paste=1');
  return true;
});

// IPC Handlers for native desktop file operations
ipcMain.handle('dialog:openFile', async () => {
  const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow, {
    title: 'Projekt-Datei auswählen',
    filters: [
      { name: 'Schematico- & Projektdateien', extensions: ['zw1', 'zip', 'edz', 'wspak', 'xml', 'json', 'elk', '001', '002', '003'] },
      { name: 'Alle Dateien', extensions: ['*'] }
    ],
    properties: ['openFile', 'multiSelections']
  });
  if (canceled || filePaths.length === 0) return null;
  recentFiles().grant(filePaths);
  const files = filePaths.map(fp => ({
    path: fp,
    name: path.basename(fp),
    buffer: Array.from(fs.readFileSync(fp))
  }));
  return {
    path: files[0].path,
    name: files[0].name,
    buffer: files[0].buffer,
    files
  };
});

ipcMain.handle('dialog:saveFile', async (_event, { filePath: targetPath, defaultName, filters, data }) => {
  let finalPath = targetPath;
  if (!finalPath) {
    const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
      defaultPath: defaultName,
      filters: filters || [{ name: 'Dateien', extensions: ['*'] }]
    });
    if (canceled || !filePath) return null;
    finalPath = filePath;
  }
  fs.writeFileSync(finalPath, Buffer.from(data));
  recentFiles().grant([finalPath]);
  return finalPath;
});

ipcMain.handle('recentFiles:list',()=>recentFiles().list());
ipcMain.handle('recentFiles:remember',(_event,paths)=>recentFiles().remember(paths));
ipcMain.handle('recentFiles:read',(_event,id)=>recentFiles().read(id));
ipcMain.handle('recentFiles:remove',(_event,id)=>recentFiles().remove(id));
ipcMain.handle('recentFiles:clear',()=>recentFiles().clear());

ipcMain.handle('macroLibrary:getFolder', () => macroLibrary().getFolder());
ipcMain.handle('macroLibrary:setFolder', (_event, folder) => macroLibrary().setFolder(folder));
ipcMain.handle('macroLibrary:chooseFolder', async () => {
  const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow, {
    title: 'Ordner für externe Makros auswählen', defaultPath: await macroLibrary().getFolder() || undefined,
    properties: ['openDirectory']
  });
  return canceled || !filePaths.length ? null : macroLibrary().setFolder(filePaths[0]);
});
ipcMain.handle('macroLibrary:list', () => macroLibrary().list());
ipcMain.handle('macroLibrary:read', (_event, relativePath) => macroLibrary().read(relativePath));

ipcMain.handle('cadExport:getStatus', event => {
  if (!mainWindow || event.sender !== mainWindow.webContents) throw new Error('Invalid sender');
  return cadExport().getStatus();
});
ipcMain.handle('cadExport:setConverterPath', (event, converterPath) => {
  if (!mainWindow || event.sender !== mainWindow.webContents) throw new Error('Invalid sender');
  return cadExport().setConverterPath(converterPath);
});
ipcMain.handle('cadExport:chooseConverter', async event => {
  if (!mainWindow || event.sender !== mainWindow.webContents) throw new Error('Invalid sender');
  const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow, {
    title: 'ODA File Converter oder dxf2dwg auswählen',
    properties: ['openFile']
  });
  return canceled || !filePaths.length ? null : cadExport().setConverterPath(filePaths[0]);
});
ipcMain.handle('cadExport:convertDxfToDwg', (event, payload) => {
  if (!mainWindow || event.sender !== mainWindow.webContents) throw new Error('Invalid sender');
  return cadExport().convertDxfToDwg(payload);
});

app.whenReady().then(() => {
  if (process.platform === 'win32') app.setAppUserModelId('de.schematico.cae');
  migrateMacroSettings(app.getPath('appData'),app.getPath('userData'));
  createWindow();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});
