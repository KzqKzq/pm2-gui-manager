const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electron', {
  getProcessList: () => ipcRenderer.invoke('pm2:list'),
  executeAction: (action, processId) => ipcRenderer.invoke('pm2:action', { action, processId }),
  startProcessWithCommand: ({ name, command, cwd, mode }) => ipcRenderer.invoke('pm2:startWithCommand', { name, command, cwd, mode }),
  selectDirectory: () => ipcRenderer.invoke('dialog:openDirectory'),
  onLog: (callback) => {
    const subscription = (_event, data) => callback(data);
    ipcRenderer.on('pm2:logs', subscription);
    return () => ipcRenderer.removeListener('pm2:logs', subscription);
  }
});
