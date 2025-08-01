/***************************************************************************************************
 * Preload Script (preload.js)
 * This script securely exposes Node.js/Electron APIs to the renderer process.
 ***************************************************************************************************/
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
    getWifiSignal: () => ipcRenderer.invoke('get-wifi-signal'),
    minimizeApp: () => ipcRenderer.send('minimize-app'),
    closeApp: () => ipcRenderer.send('close-app'),
    setWifiSignalOverride: (signal) => ipcRenderer.send('set-wifi-signal-override', signal),
    readCsvFile: () => ipcRenderer.invoke('read-csv-file'),
    // --- NEW --- Expose the function to log the Wi-Fi location
    logWifiLocation: (apiKey) => ipcRenderer.invoke('log-wifi-location', apiKey)
});
