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
  createWindow();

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

  // Directory Selector
  ipcMain.handle('dialog:openDirectory', async () => {
    const { canceled, filePaths } = await dialog.showOpenDialog({
      properties: ['openDirectory']
    });
    if (canceled) {
      return null;
    } else {
      return filePaths[0];
    }
  });

  // Start Process with Custom Command
  ipcMain.handle('pm2:startWithCommand', async (_, { name, command, cwd, mode }) => {
    return new Promise(async (resolve, reject) => {
      // Use imported 'node:fs' and 'node:os' modules if available, otherwise import dynamically
      const fs = await import('node:fs');
      const os = await import('node:os');
      
      // 1. Determine safe temporary directory
      const targetDir = cwd || os.tmpdir();
      
      // 2. Determine execution mode
      const isWin = process.platform === 'win32';
      // If user explicitly selected 'bash', or if we detect bash features and mode is auto (undefined)
      const useBash = mode === 'bash' || (!mode && (command.includes('#!/bin/bash') || command.includes('source ')));

      if (isWin && useBash) {
        // --- Windows Bash Mode (Git Bash / WSL) ---
        const scriptName = `pm2-wrapper-${name}-${Date.now()}.sh`;
        const scriptPath = path.join(targetDir, scriptName);
        
        // Convert paths to forward slashes for Bash compatibility
        const bashCwd = (cwd || process.cwd()).replace(/\\/g, '/');
        // CRITICAL: Also convert backslashes in the command itself to forward slashes for Bash
        const bashCommand = command.replace(/\\/g, '/');
        const scriptContent = `#!/bin/bash\ncd "${bashCwd}"\n${bashCommand}`;
        
        try {
          fs.writeFileSync(scriptPath, scriptContent, { mode: 0o755 });
          
          // CRITICAL: Force PM2 to use bash interpreter (fixes Node.js trying to import .sh files)
          const pm2Command = `pm2 start "${scriptPath}" --name "${name}" --interpreter bash`;
          
          return exec(pm2Command, { cwd: targetDir }, (error, stdout, stderr) => {
            if (error) {
              console.error(`Error starting process: ${stderr}`);
              reject(stderr || error.message);
            } else {
              resolve(stdout);
            }
          });
        } catch (err) {
          return reject(`Failed to create wrapper script: ${err.message}`);
        }
      } else {
        // --- Standard CMD/Batch Mode (Default) ---
        const ext = isWin ? '.bat' : '.sh';
        const scriptName = `pm2-wrapper-${name}-${Date.now()}${ext}`;
        const scriptPath = path.join(targetDir, scriptName);
        
        let scriptContent = '';
        let interpreterArg = '';
        
        if (isWin) {
          // Windows Batch: Must explicitly set interpreter to prevent Node.js from trying to import .bat files
          scriptContent = `@echo off\r\ncd /d "${cwd || process.cwd()}"\r\n${command}`;
          interpreterArg = '--interpreter cmd';
        } else {
          // Linux/Mac Default
          scriptContent = `#!/bin/bash\ncd "${cwd || process.cwd()}"\n${command}`;
          interpreterArg = '--interpreter bash';
        }
        
        try {
          fs.writeFileSync(scriptPath, scriptContent, { mode: 0o755 });
        } catch (err) {
          return reject(`Failed to create wrapper script: ${err.message}`);
        }

        // CRITICAL: Always specify interpreter to prevent PM2 from defaulting to Node.js
        const pm2Command = `pm2 start "${scriptPath}" --name "${name}" ${interpreterArg}`;
        
        exec(pm2Command, { cwd: targetDir }, (error, stdout, stderr) => {
          if (error) {
            console.error(`Error starting process: ${stderr}`);
            reject(stderr || error.message);
          } else {
            resolve(stdout);
          }
        });
      }
    });
  });
});
