'use strict';
// Electron main process: one window, SmartSpectra IPC, camera permission
// scoped to our own local page, and the API key read from the environment.

const path = require('path');
const fs = require('fs');
const { app, BrowserWindow, session } = require('electron');
const { bindSmartSpectraIpc } = require('@smartspectra/node-sdk/main');

const args = process.argv.slice(1);
const flag = (name) => args.includes(`--${name}`);
const opt = (name) => {
  const hit = args.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : null;
};

// API key: SMARTSPECTRA_API_KEY env var, or a local .env file (git-ignored).
function readApiKey() {
  if (process.env.SMARTSPECTRA_API_KEY) return process.env.SMARTSPECTRA_API_KEY.trim();
  try {
    const env = fs.readFileSync(path.join(__dirname, '.env'), 'utf8');
    const m = env.match(/^SMARTSPECTRA_API_KEY\s*=\s*(.+)$/m);
    if (m) return m[1].trim().replace(/^["']|["']$/g, '');
  } catch { /* no .env */ }
  return '';
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 1000,
    minHeight: 700,
    backgroundColor: '#1c1a33',
    title: 'Poker Face: Teen Patti',
    webPreferences: {
      preload: require.resolve('@smartspectra/node-sdk/preload'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      backgroundThrottling: false, // keep signal timing steady when the window loses focus
    },
  });
  bindSmartSpectraIpc(win);
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());

  const query = {
    mode: flag('mock') ? 'mock' : 'live',
    key: readApiKey(),
  };
  if (flag('autoplay')) query.autoplay = opt('hands') || '3';
  if (flag('sdk-debug')) query.sdkDebug = '1'; // verbose SDK logs in the terminal
  if (opt('metrics')) query.metrics = opt('metrics'); // 'basic' = pulse + breathing only
  win.loadFile(path.join(__dirname, 'index.html'), { query });

  // Dev/verification helpers: mirror renderer logs, save screenshots.
  if (flag('autoplay')) console.log('[main] camera permission:', require('electron').systemPreferences.getMediaAccessStatus('camera'));
  if (flag('autoplay') || process.env.TP_LOG === '1') {
    win.webContents.on('console-message', (event) => {
      const msg = event.message ?? event;
      console.log('[renderer]', msg);
    });
  }
  const shotDir = opt('shots');
  if (shotDir) {
    fs.mkdirSync(shotDir, { recursive: true });
    let n = 0;
    const every = Number(opt('shot-every') || 4000);
    const timer = setInterval(async () => {
      if (win.isDestroyed()) return clearInterval(timer);
      const img = await win.webContents.capturePage();
      fs.writeFileSync(path.join(shotDir, `shot-${String(++n).padStart(2, '0')}.png`), img.toPNG());
    }, every);
  }
  const quitAfter = Number(opt('quit-after') || 0);
  if (quitAfter) setTimeout(() => app.quit(), quitAfter);
}

app.whenReady().then(() => {
  // Grant the camera (video only) to our bundled file:// page and nothing else.
  session.defaultSession.setPermissionRequestHandler((wc, permission, callback, details) => {
    const url = (details && details.requestingUrl) || (wc && wc.getURL()) || '';
    const media = (details && details.mediaTypes) || [];
    const cameraOnly = media.length === 1 && media[0] === 'video';
    callback(permission === 'media' && cameraOnly && url.startsWith('file://'));
  });
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});

app.on('window-all-closed', () => app.quit());
