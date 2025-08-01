/***************************************************************************************************
 * Main Process (main.js)
 * Manages splash screen, main window, and now logs Wi-Fi location to CSV.
 ***************************************************************************************************/
const { app, BrowserWindow, ipcMain } = require('electron');
const path =require('path');
const { exec } = require('child_process');
const fs = require('fs');
const https = require('https');

let signalOverride = null;

function createWindow() {
    const splash = new BrowserWindow({ width: 400, height: 600, transparent: true, frame: false, alwaysOnTop: true });
    splash.loadFile('splash.html');

    const mainWindow = new BrowserWindow({
        width: 400,
        height: 600,
        frame: false,
        transparent: true,
        show: false,
        webPreferences: {
            preload: path.join(__dirname, 'preload.js'),
            contextIsolation: true,
            nodeIntegration: false,
        }
    });
    mainWindow.loadFile('index.html');

    mainWindow.once('ready-to-show', () => {
        setTimeout(() => {
            splash.destroy();
            mainWindow.show();
        }, 2000);
    });

    // --- IPC HANDLERS ---
    ipcMain.handle('get-wifi-signal', async () => {
        if (signalOverride !== null) {
            return { quality: signalOverride, ssid: null };
        }
        return new Promise((resolve) => {
            exec('netsh wlan show interfaces', (error, stdout) => {
                if (error) { resolve({ quality: 0, ssid: 'Error' }); return; }
                try {
                    const ssidMatch = stdout.match(/^\s*SSID\s*:\s*(.*)\s*$/m);
                    const signalMatch = stdout.match(/^\s*Signal\s*:\s*(\d+)\s*%\s*$/m);
                    const ssid = ssidMatch ? ssidMatch[1].trim() : 'Not Connected';
                    const quality = signalMatch ? parseInt(signalMatch[1], 10) : 0;
                    resolve({ quality, ssid: ssid || 'Connected (Hidden)' });
                } catch (e) { resolve({ quality: 0, ssid: 'Parse Error' }); }
            });
        });
    });

    ipcMain.handle('read-csv-file', async () => {
        try {
            const csvPath = path.join(__dirname, 'data.csv');
            if (!fs.existsSync(csvPath)) {
                // If no file, create one with headers
                fs.writeFileSync(csvPath, 'latitude,longitude,timestamp\n');
            }
            const csvData = fs.readFileSync(csvPath, 'utf8');
            return { success: true, data: csvData };
        } catch (error) {
            return { success: false, error: error.message };
        }
    });

    // --- NEW --- Logs the current Wi-Fi location to the CSV file
    ipcMain.handle('log-wifi-location', async (event, apiKey) => {
        if (!apiKey) {
            return { success: false, error: 'API Key is required.' };
        }

        // 1. Get Wi-Fi BSSID (MAC Address)
        const bssid = await new Promise((resolve) => {
            exec('netsh wlan show interfaces', (error, stdout) => {
                if (error) { resolve(null); return; }
                const bssidMatch = stdout.match(/^\s*BSSID\s*:\s*([0-9a-fA-F:]+)\s*$/m);
                resolve(bssidMatch ? bssidMatch[1].trim() : null);
            });
        });

        if (!bssid) {
            return { success: false, error: 'Could not get Wi-Fi BSSID.' };
        }

        // 2. Geolocate using Google's API
        const locationData = {
            wifiAccessPoints: [{ macAddress: bssid, signalStrength: -50, signalToNoiseRatio: 0 }]
        };

        const location = await new Promise((resolve) => {
            const req = https.request({
                method: 'POST',
                hostname: 'www.googleapis.com',
                path: `/geolocation/v1/geolocate?key=${apiKey}`,
                headers: { 'Content-Type': 'application/json' }
            }, (res) => {
                let data = '';
                res.on('data', (chunk) => { data += chunk; });
                res.on('end', () => {
                    try {
                        resolve(JSON.parse(data));
                    } catch (e) {
                        resolve({ error: { message: 'Invalid API response.' } });
                    }
                });
            });
            req.on('error', (e) => resolve({ error: { message: e.message } }));
            req.write(JSON.stringify(locationData));
            req.end();
        });

        if (location.error || !location.location) {
            return { success: false, error: location.error?.message || 'Could not geolocate Wi-Fi.' };
        }

        // 3. Append to CSV
        try {
            const csvPath = path.join(__dirname, 'data.csv');
            const timestamp = new Date().toISOString().replace('T', ' ').substring(0, 19);
            const csvLine = `${location.location.lat},${location.location.lng},${timestamp}\n`;
            fs.appendFileSync(csvPath, csvLine);
            return { success: true, message: 'Location logged!' };
        } catch (error) {
            return { success: false, error: error.message };
        }
    });

    ipcMain.on('set-wifi-signal-override', (event, signal) => { signalOverride = signal; });
    ipcMain.on('minimize-app', () => mainWindow.minimize());
    ipcMain.on('close-app', () => app.quit());
}

app.whenReady().then(createWindow);
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
