import { app, BrowserWindow, ipcMain, dialog } from 'electron';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { connectPM2, disconnectPM2, getProcessList, executeAction, startLogStream } from './pm2-service.js';
import { exec } from 'node:child_process';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

process.env.DIST = path.join(__dirname, '../dist');
process.env.VITE_PUBLIC = app.isPackaged ? process.env.DIST : path.join(__dirname, '../public');

let win;

function createWindow() {
  win = new BrowserWindow({
    width: 1200,
    height: 800,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
    backgroundColor: '#0f172a',
    titleBarStyle: 'hidden',
    titleBarOverlay: {
      color: '#ffffff', // Light mode
      symbolColor: '#000000'
    }
  });

  const VITE_DEV_SERVER_URL = process.env.VITE_DEV_SERVER_URL || 'http://localhost:5173';
  
  if (VITE_DEV_SERVER_URL) {
    win.loadURL(VITE_DEV_SERVER_URL);
    win.webContents.openDevTools(); 
  } else {
    win.loadFile(path.join(process.env.DIST, 'index.html'));
  }
}

app.on('window-all-closed', () => {
  disconnectPM2();
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.whenReady().then(async () => {
  try {
    await connectPM2();
    console.log('Connected to PM2 (CLI Mode)');
    
    startLogStream(
      (log) => {
        if (win && !win.isDestroyed()) {
          win.webContents.send('pm2:logs', { type: 'out', data: log });
        }
      },
      (err) => {
        if (win && !win.isDestroyed()) {
          win.webContents.send('pm2:logs', { type: 'err', data: err });
        }
      }
    );

  } catch (err) {
    console.error('Failed to connect to PM2:', err);
  }

  createWindow();

  // IPC Handlers
  ipcMain.handle('pm2:list', async () => {
    try {
      return await getProcessList();
    } catch (err) {
      console.error('pm2:list error:', err);
      return [];
    }
  });

  ipcMain.handle('pm2:action', async (_, { action, processId }) => {
    try {
      return await executeAction(action, processId);
    } catch (err) {
      console.error(`pm2:action ${action} error:`, err);
      throw err;
    }
  });

  // File Selector
  ipcMain.handle('dialog:openFile', async () => {
    const { canceled, filePaths } = await dialog.showOpenDialog({
      properties: ['openFile'],
      filters: [{ name: 'Scripts', extensions: ['js', 'ts', 'json', 'py', 'sh', 'bat', 'cmd'] }]
    });
    if (canceled) {
      return null;
    } else {
      return filePaths[0];
    }
  });

  // Start Process
  ipcMain.handle('pm2:start', async (_, { scriptPath, name }) => {
    return new Promise((resolve, reject) => {
      const command = `pm2 start "${scriptPath}" --name "${name}"`;
      exec(command, (error, stdout, stderr) => {
        if (error) {
          console.error(`Error starting process: ${stderr}`);
          reject(stderr || error.message);
        } else {
          resolve(stdout);
        }
      });
    });
  });
});
