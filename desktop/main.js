'use strict';
// Simple 3D Viewer desktop app (Electron). It runs the same viewer as the web version, but from the
// files installed with it (libraries included), so it works offline and only changes when the user
// installs an update.

const { app, BrowserWindow, protocol, ipcMain, shell, Menu } = require('electron');
const path = require('path');
const fs = require('fs');
const winreg = require('./winreg');

/* ---------- helper modes (no window) ----------
   --s3v-elevated=<job>  started with administrator rights by the app to change file associations
   --s3v-register        run by the installer: register the app (listed in "Open with"), defaults untouched
   --s3v-unregister      run by the uninstaller: remove everything the app registered */

function launchCommand() {
  return app.isPackaged ? `"${process.execPath}" "%1"` : `"${process.execPath}" "${app.getAppPath()}" "%1"`;
}

const helperArg = process.argv.find((a) => /^--s3v-(elevated|register|unregister)/.test(a));
if (helperArg) {
  let code = 1;
  try {
    if (helperArg.startsWith('--s3v-elevated=')) {
      const job = JSON.parse(Buffer.from(helperArg.slice('--s3v-elevated='.length), 'base64').toString('utf8'));
      code = winreg.runPsSync(winreg.machineScript({ exe: process.execPath, command: launchCommand(), selected: job.selected }));
    } else if (helperArg === '--s3v-register') {
      code = winreg.runPsSync(winreg.machineScript({ exe: process.execPath, command: launchCommand(), selected: null }));
    } else if (helperArg === '--s3v-unregister') {
      code = winreg.runPsSync(winreg.unregisterScript(process.execPath));
    }
  } catch (err) {
    console.error(err);
  }
  process.exit(code);
} else {
  startApp();
}

function startApp() {
  const ROOT = app.getAppPath();
  const SUPPORTED = new Set(winreg.ALL_EXTS);
  const CDN = 'https://cdn.jsdelivr.net/npm/';
  const LOCAL_NPM = 'app://local/npm/';
  const MIME = {
    '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json',
    '.wasm': 'application/wasm', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
  };

  protocol.registerSchemesAsPrivileged([{
    scheme: 'app',
    privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true },
  }]);

  if (!app.requestSingleInstanceLock()) { app.quit(); return; }

  let win = null;
  let rendererReady = false;
  const pending = [];
  const allowedFiles = new Set();

  const filesFromArgv = (argv) => argv.slice(1).filter((a) => !a.startsWith('-')
    && SUPPORTED.has(path.extname(a).toLowerCase()) && fs.existsSync(a));

  function openPaths(paths) {
    for (const p of paths) {
      allowedFiles.add(p);
      if (rendererReady && win) win.webContents.send('open-file', p); else pending.push(p);
    }
    if (win) { if (win.isMinimized()) win.restore(); win.focus(); }
  }

  openPaths(filesFromArgv(process.argv));
  app.on('second-instance', (_e, argv) => openPaths(filesFromArgv(argv)));

  /* The viewer's files are served from the app (app://local/...). The page loads its libraries from a
     CDN on the web; here those addresses are pointed at the copies installed with the app. */
  async function serve(request) {
    const url = new URL(request.url);
    let rel = decodeURIComponent(url.pathname);
    if (rel === '/' || rel === '') rel = '/index.html';
    let file;
    const npm = rel.match(/^\/npm\/([^@/]+)@[^/]+\/(.+)$/);
    if (npm) file = path.join(ROOT, 'vendor', 'npm', npm[1], npm[2]); // copied there at build time (desktop/vendor.js)
    else file = path.join(ROOT, rel);
    if (!path.resolve(file).startsWith(ROOT + path.sep)) return new Response('Forbidden', { status: 403 });
    try {
      let data = await fs.promises.readFile(file);
      const ext = path.extname(file).toLowerCase();
      if (!npm && (ext === '.js' || ext === '.html')) data = Buffer.from(data.toString('utf8').split(CDN).join(LOCAL_NPM));
      return new Response(data, { headers: { 'content-type': MIME[ext] || 'application/octet-stream', 'cache-control': 'no-cache' } });
    } catch {
      return new Response('Not found', { status: 404 });
    }
  }

  function createWindow() {
    win = new BrowserWindow({
      width: 1360, height: 860, minWidth: 720, minHeight: 480,
      show: false,
      backgroundColor: '#eef1f5',
      icon: path.join(ROOT, 'icons', 'icon-512.png'),
      autoHideMenuBar: true,
      webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true },
    });
    win.once('ready-to-show', () => win.show());
    win.on('closed', () => { win = null; rendererReady = false; });
    // links (GitHub, Windows Settings) open outside the app
    win.webContents.setWindowOpenHandler(({ url }) => {
      if (/^(https?|ms-settings):/i.test(url)) shell.openExternal(url);
      return { action: 'deny' };
    });
    win.webContents.on('will-navigate', (e, url) => {
      if (url.startsWith('app://')) return;
      e.preventDefault();
      if (/^(https?|ms-settings):/i.test(url)) shell.openExternal(url);
    });
    win.webContents.on('before-input-event', (_e, input) => {
      if (input.type === 'keyDown' && input.key === 'F12') win.webContents.toggleDevTools();
    });
    win.loadURL('app://local/index.html');
  }

  /* ---------- page <-> app ---------- */

  ipcMain.handle('info', () => ({ version: app.getVersion(), packaged: app.isPackaged }));

  ipcMain.handle('ready', () => {
    rendererReady = true;
    return pending.splice(0);
  });

  ipcMain.handle('read-file', async (_e, p) => {
    if (!allowedFiles.has(p)) throw new Error('Not allowed');
    const data = await fs.promises.readFile(p);
    return { name: path.basename(p), data: new Uint8Array(data.buffer, data.byteOffset, data.byteLength) };
  });

  ipcMain.handle('assoc-get', () => winreg.queryAssociations());

  ipcMain.handle('assoc-set', async (_e, exts) => {
    const selected = (Array.isArray(exts) ? exts : []).filter((x) => SUPPORTED.has(x));
    const job = Buffer.from(JSON.stringify({ selected })).toString('base64');
    const args = app.isPackaged ? [`--s3v-elevated=${job}`] : [app.getAppPath(), `--s3v-elevated=${job}`];
    const code = await winreg.runElevated(process.execPath, args);
    if (code === winreg.ERROR_CANCELLED) return { ok: false, cancelled: true };
    if (code !== 0) return { ok: false, error: `code ${code}` };
    await winreg.runPs(winreg.userScript(selected));
    await winreg.heal();
    return { ok: true, state: await winreg.queryAssociations() };
  });

  ipcMain.handle('browser-apps', () => winreg.findBrowserApps());

  ipcMain.handle('browser-remove', async () => {
    const apps = await winreg.findBrowserApps();
    await winreg.removeBrowserApps(apps);
    return apps.length;
  });

  ipcMain.handle('uninstall', async (_e, alsoBrowser) => {
    if (!app.isPackaged) return { ok: false, error: 'Not installed (development run)' };
    if (alsoBrowser) await winreg.removeBrowserApps(await winreg.findBrowserApps());
    const uninstaller = path.join(path.dirname(process.execPath), `Uninstall ${app.getName()}.exe`);
    if (!fs.existsSync(uninstaller)) return { ok: false, error: 'Uninstaller not found' };
    const { spawn } = require('child_process');
    const child = spawn(uninstaller, [], { detached: true, stdio: 'ignore' });
    child.on('error', () => {});
    child.unref();
    // the uninstaller can only remove the program once it has stopped running
    setTimeout(() => app.quit(), 300);
    return { ok: true };
  });

  /* ---------- updates (GitHub Releases) ----------
     Nothing is downloaded or installed without the user's click. */

  let updater = null;
  const sendUpdate = (state) => win?.webContents.send('update', state);
  function getUpdater() {
    if (!app.isPackaged) return null;
    if (updater) return updater;
    updater = require('electron-updater').autoUpdater;
    updater.autoDownload = false;
    updater.autoInstallOnAppQuit = false;
    updater.on('update-available', (i) => sendUpdate({ state: 'available', version: i.version }));
    updater.on('update-not-available', (i) => sendUpdate({ state: 'none', version: i?.version || app.getVersion() }));
    updater.on('download-progress', (p) => sendUpdate({ state: 'progress', percent: Math.round(p.percent || 0) }));
    updater.on('update-downloaded', (i) => sendUpdate({ state: 'downloaded', version: i.version }));
    updater.on('error', (err) => sendUpdate({ state: 'error', message: String(err?.message || err).split('\n')[0] }));
    return updater;
  }
  const checkUpdates = () => { const u = getUpdater(); if (u) u.checkForUpdates().catch(() => {}); return !!u; };

  ipcMain.handle('update-check', () => checkUpdates());
  ipcMain.handle('update-download', () => { getUpdater()?.downloadUpdate().catch(() => {}); });
  ipcMain.handle('update-install', () => { setImmediate(() => getUpdater()?.quitAndInstall(false, true)); });

  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    protocol.handle('app', serve);
    createWindow();
    winreg.heal(); // repair defaults another program left pointing to nothing
    setTimeout(checkUpdates, 8000);
    setInterval(checkUpdates, 6 * 60 * 60 * 1000);
  });

  app.on('window-all-closed', () => app.quit());
}
