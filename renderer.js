/***************************************************************************************************
 * Renderer Process (renderer.js)
 * Manages views, Wi-Fi logic, map logic, and now location logging.
 ***************************************************************************************************/
document.addEventListener('DOMContentLoaded', () => {
    // --- Global Elements ---
    const appTitle = document.getElementById('app-title');
    const motivatorView = document.getElementById('motivator-view');
    const mapView = document.getElementById('map-view');
    const navBtnLeft = document.getElementById('nav-btn-left');
    const navBtnRight = document.getElementById('nav-btn-right');
    const minimizeBtn = document.getElementById('minimize-btn');
    const closeBtn = document.getElementById('close-btn');
    const testingNotice = document.getElementById('testing-notice');

    // --- Wi-Fi Motivator Elements ---
    const quoteText = document.getElementById('quote-text');
    const wifiIcon = document.getElementById('wifi-icon');
    const wifiInfo = document.getElementById('wifi-info');
    const wifiStrengthEl = document.getElementById('wifi-strength');
    const logLocationBtn = document.getElementById('log-location-btn');

    // --- Map Elements ---
    let map;
    let mapLayers = []; // To keep track of markers and lines
    const routeInfoPanel = document.getElementById('route-info-panel');
    const refreshMapBtn = document.getElementById('refresh-map-btn');

    // --- API Key Modal Elements ---
    const apiKeyModal = document.getElementById('api-key-modal');
    const apiKeyInput = document.getElementById('api-key-input');
    const apiKeySaveBtn = document.getElementById('api-key-save');
    const apiKeyCancelBtn = document.getElementById('api-key-cancel');
    
    // --- State ---
    let mapInitialized = false;
    let googleApiKey = null; // Store API key for the session

    // --- Navigation ---
    navBtnRight.addEventListener('click', () => {
        appTitle.textContent = 'GPS Route Map';
        motivatorView.classList.remove('active');
        mapView.classList.add('active');
        navBtnRight.classList.add('hidden');
        navBtnLeft.classList.remove('hidden');
        if (!mapInitialized) {
            initMap();
            loadRoute();
            mapInitialized = true;
        }
    });

    navBtnLeft.addEventListener('click', () => {
        appTitle.textContent = 'Wi-Fi Motivator';
        mapView.classList.remove('active');
        motivatorView.classList.add('active');
        navBtnLeft.classList.add('hidden');
        navBtnRight.classList.remove('hidden');
    });

    // --- Window Controls ---
    minimizeBtn.addEventListener('click', () => window.electronAPI.minimizeApp());
    closeBtn.addEventListener('click', () => window.electronAPI.closeApp());

    // --- Location Logging & API Key Modal ---
    logLocationBtn.addEventListener('click', () => {
        if (googleApiKey) {
            triggerLocationLog();
        } else {
            apiKeyModal.classList.remove('hidden');
        }
    });

    apiKeyCancelBtn.addEventListener('click', () => apiKeyModal.classList.add('hidden'));

    apiKeySaveBtn.addEventListener('click', () => {
        const key = apiKeyInput.value.trim();
        if (key) {
            googleApiKey = key;
            apiKeyModal.classList.add('hidden');
            triggerLocationLog();
        } else {
            alert('Please enter a valid API key.');
        }
    });

    async function triggerLocationLog() {
        logLocationBtn.textContent = 'Logging...';
        logLocationBtn.disabled = true;
        const result = await window.electronAPI.logWifiLocation(googleApiKey);
        if (result.success) {
            alert('Location Logged!');
        } else {
            alert(`Error: ${result.error}`);
        }
        logLocationBtn.textContent = 'Log Location';
        logLocationBtn.disabled = false;
    }

    // ============================================================================================
    // MAP LOGIC
    // ============================================================================================
    refreshMapBtn.addEventListener('click', loadRoute);

    function initMap() {
        map = L.map('map', { zoomControl: false }).setView([9.99, 76.3], 13);
        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
            attribution: '© OpenStreetMap'
        }).addTo(map);
    }

    function clearMap() {
        mapLayers.forEach(layer => map.removeLayer(layer));
        mapLayers = [];
    }

    function parseCSV(csvText) {
        const lines = csvText.trim().split('\n');
        const headers = lines.shift().split(',').map(h => h.trim().toLowerCase());
        const latIndex = headers.indexOf('latitude');
        const lngIndex = headers.indexOf('longitude');
        const timeIndex = headers.indexOf('timestamp');

        if (latIndex === -1 || lngIndex === -1) throw new Error('CSV needs "latitude" & "longitude" columns.');

        return lines.map(line => {
            if (!line.trim()) return null;
            const values = line.split(',');
            const lat = parseFloat(values[latIndex]);
            const lng = parseFloat(values[lngIndex]);
            if (isNaN(lat) || isNaN(lng)) return null;
            return { lat, lng, timestamp: timeIndex !== -1 ? values[timeIndex].trim() : null };
        }).filter(p => p !== null);
    }

    function displayRoute(routePoints) {
        clearMap();
        if (routePoints.length === 0) {
            routeInfoPanel.innerHTML = `<p>No route data found in data.csv</p>`;
            return;
        };

        const latLngs = routePoints.map(p => [p.lat, p.lng]);
        const routeLine = L.polyline(latLngs, { color: '#ffc857', weight: 5 });
        mapLayers.push(routeLine);
        routeLine.addTo(map);
        
        map.fitBounds(routeLine.getBounds(), { padding: [40, 40] });

        routePoints.forEach((point, index) => {
            let marker;
            if (index === 0) {
                marker = L.marker([point.lat, point.lng], { icon: L.divIcon({ className: 'map-marker start', html: 'S' }) })
                    .bindTooltip(`Start: ${point.timestamp || 'N/A'}`);
            } else if (index === routePoints.length - 1) {
                marker = L.marker([point.lat, point.lng], { icon: L.divIcon({ className: 'map-marker end', html: 'E' }) })
                    .bindTooltip(`End: ${point.timestamp || 'N/A'}`);
            } else {
                marker = L.circleMarker([point.lat, point.lng], { radius: 5, fillColor: "#ffc857", color: "#000", weight: 1, opacity: 1, fillOpacity: 0.8 })
                    .bindTooltip(`Time: ${point.timestamp || 'N/A'}`);
            }
            mapLayers.push(marker);
            marker.addTo(map);
        });

        updateRouteInfo(routePoints);
    }

    function updateRouteInfo(routePoints) {
        let totalDistance = 0;
        for (let i = 1; i < routePoints.length; i++) {
            totalDistance += L.latLng(routePoints[i - 1]).distanceTo(L.latLng(routePoints[i]));
        }
        totalDistance /= 1000;

        routeInfoPanel.innerHTML = `
            <p><strong>Points:</strong> ${routePoints.length}</p>
            <p><strong>Distance:</strong> ${totalDistance.toFixed(2)} km</p>
        `;
    }

    async function loadRoute() {
        try {
            const result = await window.electronAPI.readCsvFile();
            if (!result.success) throw new Error(result.error);
            const routePoints = parseCSV(result.data);
            displayRoute(routePoints);
        } catch (error) {
            routeInfoPanel.innerHTML = `<p style="color: #e84a5f;">Error: ${error.message}</p>`;
        }
    }

    // ============================================================================================
    // WI-FI MOTIVATOR LOGIC
    // ============================================================================================
    const quotes = {
        strong: ["The struggle you're in today is developing the strength you need for tomorrow."],
        medium: ["The future belongs to those who believe in the beauty of their dreams."],
        low: ["A little progress each day adds up to big results."]
    };

    function getQuote(signalStrength) {
        if (signalStrength <= 30) return quotes.strong[0];
        if (signalStrength <= 70) return quotes.medium[0];
        return quotes.low[0];
    }

    function updateWifiIcon(signalStrength) {
        if (signalStrength <= 30) {
            wifiIcon.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="1" y1="1" x2="23" y2="23"></line><path d="M16.72 11.06A10.94 10.94 0 0 1 19 12.55"></path><path d="M5 12.55a10.94 10.94 0 0 1 5.17-2.39"></path><path d="M10.71 5.05A16 16 0 0 1 22.58 9"></path><path d="M1.42 9a15.91 15.91 0 0 1 4.7-2.88"></path><path d="M8.53 16.11a6 6 0 0 1 6.95 0"></path><line x1="12" y1="20" x2="12.01" y2="20"></line></svg>`;
        } else if (signalStrength <= 70) {
            wifiIcon.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.55a11 11 0 0 1 14.08 0"></path><path d="M8.53 16.11a6 6 0 0 1 6.95 0"></path><line x1="12" y1="20" x2="12.01" y2="20"></line></svg>`;
        } else {
            wifiIcon.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.55a11 11 0 0 1 14.08 0"></path><path d="M1.42 9a16 16 0 0 1 21.16 0"></path><path d="M8.53 16.11a6 6 0 0 1 6.95 0"></path><line x1="12" y1="20" x2="12.01" y2="20"></line></svg>`;
        }
    }

    async function updateQuoteAndWifi() {
        try {
            const wifiData = await window.electronAPI.getWifiSignal();
            quoteText.textContent = getQuote(wifiData.quality);
            updateWifiIcon(wifiData.quality);
            
            if (wifiData.ssid === null) {
                wifiInfo.textContent = '--- Simulating Signal ---';
                wifiStrengthEl.textContent = `Strength: ${wifiData.quality}%`;
            } else {
                wifiInfo.textContent = `Connected to: ${wifiData.ssid}`;
                wifiStrengthEl.textContent = `Strength: ${wifiData.quality}%`;
            }
        } catch (error) {
            quoteText.textContent = "Could not fetch a quote. Stay strong!";
            wifiStrengthEl.textContent = '';
        }
    }

    updateQuoteAndWifi();
    setInterval(updateQuoteAndWifi, 5000);

    // --- TESTING ---
    document.addEventListener('keydown', (event) => {
        let simulationText = '';
        if (event.key === '1') {
            window.electronAPI.setWifiSignalOverride(20);
            simulationText = 'Simulating: Weak Signal (20%)';
        } else if (event.key === '2') {
            window.electronAPI.setWifiSignalOverride(50);
            simulationText = 'Simulating: Medium Signal (50%)';
        } else if (event.key === '3') {
            window.electronAPI.setWifiSignalOverride(90);
            simulationText = 'Simulating: Strong Signal (90%)';
        } else if (event.key === '0') {
            window.electronAPI.setWifiSignalOverride(null);
            simulationText = 'Using Real Wi-Fi Signal';
        }

        if (simulationText) {
            testingNotice.textContent = simulationText;
            testingNotice.style.opacity = 1;
            updateQuoteAndWifi();
            setTimeout(() => { testingNotice.style.opacity = 0; }, 2500);
        }
    });

    // A simple alert replacement
    function alert(message) {
        testingNotice.textContent = message;
        testingNotice.style.opacity = 1;
        setTimeout(() => {
            testingNotice.style.opacity = 0;
        }, 3000);
    }
});
