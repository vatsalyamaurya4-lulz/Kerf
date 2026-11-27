const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('vdesignlabDesktop', {
  isDesktop: true,
  platform: process.platform,
  version: process.env.npm_package_version || '1.0.0',
  saveFile: (content, defaultFilename, extension) =>
    ipcRenderer.invoke('vdesignlab:save-file', {
      content,
      defaultFilename,
      extension,
    }),
  onMenuExport: (callback) => {
    const listener = (_event, format) => callback(format);
    ipcRenderer.on('vdesignlab:menu-export', listener);
    return () => ipcRenderer.removeListener('vdesignlab:menu-export', listener);
  },
});
