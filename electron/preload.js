const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electron', {
  getProcessList: () => ipcRenderer.invoke('pm2:list'),
  executeAction: (action, processId) => ipcRenderer.invoke('pm2:action', { action, processId }),
  startProcess: (scriptPath, name) => ipcRenderer.invoke('pm2:start', { scriptPath, name }),
  selectFile: () => ipcRenderer.invoke('dialog:openFile'),
  onLog: (callback) => {
    const subscription = (_event, data) => callback(data);
    ipcRenderer.on('pm2:logs', subscription);
    return () => ipcRenderer.removeListener('pm2:logs', subscription);
  }
});
