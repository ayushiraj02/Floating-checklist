const { app, BrowserWindow, Tray, Menu, ipcMain, screen, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');

// ── Persistent state file ──────────────────────────────────────────────
const STATE_FILE = path.join(app.getPath('userData'), 'window-state.json');

function loadWindowState() {
  try {
    if (fs.existsSync(STATE_FILE)) {
      return JSON.parse(fs.readFileSync(STATE_FILE, 'utf-8'));
    }
  } catch (_) { /* ignore */ }
  return null;
}

function saveWindowState(bounds, isPinned, opacity) {
  try {
    fs.writeFileSync(STATE_FILE, JSON.stringify({ bounds, isPinned, opacity }));
  } catch (_) { /* ignore */ }
}

function getSafeBounds(savedBounds, defaultWidth, defaultHeight) {
  const width = savedBounds?.width || defaultWidth;
  const height = savedBounds?.height || defaultHeight;

  if (savedBounds && typeof savedBounds.x === 'number' && typeof savedBounds.y === 'number') {
    const visibleOnDisplay = screen.getAllDisplays().some((display) => {
      const wa = display.workArea;
      const overlapX = Math.min(savedBounds.x + width, wa.x + wa.width) - Math.max(savedBounds.x, wa.x);
      const overlapY = Math.min(savedBounds.y + height, wa.y + wa.height) - Math.max(savedBounds.y, wa.y);
      return overlapX >= 80 && overlapY >= 80;
    });
    if (visibleOnDisplay) {
      return { x: savedBounds.x, y: savedBounds.y, width, height };
    }
  }

  const primary = screen.getPrimaryDisplay().workArea;
  const clampedWidth = Math.min(width, primary.width - 32);
  const clampedHeight = Math.min(height, primary.height - 32);
  return {
    x: primary.x + primary.width - clampedWidth - 24,
    y: primary.y + Math.max(24, Math.round((primary.height - clampedHeight) / 2)),
    width: clampedWidth,
    height: clampedHeight,
  };
}

// ── App variables ──────────────────────────────────────────────────────
let mainWindow = null;
let tray = null;
let isPinned = true;

function createWindow() {
  const saved = loadWindowState();
  const defaultWidth = 380;
  const defaultHeight = 560;
  const bounds = getSafeBounds(saved?.bounds, defaultWidth, defaultHeight);

  mainWindow = new BrowserWindow({
    width: bounds.width,
    height: bounds.height,
    x: bounds.x,
    y: bounds.y,
    show: false,
    frame: false,
    transparent: true,
    alwaysOnTop: saved?.isPinned ?? true,
    resizable: true,
    skipTaskbar: false,
    minimizable: true,
    maximizable: false,
    minWidth: 320,
    minHeight: 400,
    icon: path.join(__dirname, 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  isPinned = saved?.isPinned ?? true;

  if (saved?.opacity != null) {
    mainWindow.setOpacity(saved.opacity);
  }

  mainWindow.once('ready-to-show', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.show();
      mainWindow.focus();
    }
  });

  mainWindow.loadFile('index.html');

  // Save position on move / resize
  const persist = () => {
    if (!mainWindow.isDestroyed()) {
      saveWindowState(mainWindow.getBounds(), isPinned, mainWindow.getOpacity());
    }
  };
  mainWindow.on('moved', persist);
  mainWindow.on('resized', persist);

  // Minimize to tray instead of closing
  mainWindow.on('close', (e) => {
    if (!app.isQuitting) {
      e.preventDefault();
      mainWindow.hide();
    }
  });
}

// ── System tray ────────────────────────────────────────────────────────
function createTray() {
  // Create a simple 16×16 tray icon programmatically
  const iconPath = path.join(__dirname, 'icon.png');
  let trayIcon;
  if (fs.existsSync(iconPath)) {
    trayIcon = nativeImage.createFromPath(iconPath).resize({ width: 16, height: 16 });
  } else {
    // Fallback: create a tiny colored icon
    trayIcon = nativeImage.createEmpty();
  }

  tray = new Tray(trayIcon);
  tray.setToolTip('Floating Checklist');

  const contextMenu = Menu.buildFromTemplate([
    {
      label: 'Show / Hide',
      click: () => {
        if (mainWindow.isVisible()) mainWindow.hide();
        else mainWindow.show();
      },
    },
    { type: 'separator' },
    {
      label: 'Quit',
      click: () => {
        app.isQuitting = true;
        app.quit();
      },
    },
  ]);

  tray.setContextMenu(contextMenu);
  tray.on('click', () => {
    if (mainWindow.isVisible()) mainWindow.hide();
    else mainWindow.show();
  });
}

// ── IPC handlers ───────────────────────────────────────────────────────
ipcMain.handle('window:minimize', () => mainWindow.minimize());
ipcMain.handle('window:close', () => mainWindow.hide());
ipcMain.handle('window:togglePin', () => {
  isPinned = !isPinned;
  mainWindow.setAlwaysOnTop(isPinned);
  saveWindowState(mainWindow.getBounds(), isPinned, mainWindow.getOpacity());
  return isPinned;
});
ipcMain.handle('window:getPinState', () => isPinned);
ipcMain.handle('window:setOpacity', (_e, value) => {
  mainWindow.setOpacity(value);
  saveWindowState(mainWindow.getBounds(), isPinned, value);
});
ipcMain.handle('window:getOpacity', () => mainWindow.getOpacity());

// ── App lifecycle ──────────────────────────────────────────────────────
if (!app.requestSingleInstanceLock()) {
  app.isQuitting = true;
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  });

  app.whenReady().then(() => {
    createWindow();
    createTray();
  });
}

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});
