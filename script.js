/*
3D Geospatial Traffic Flow Visualization
 
 */

// Global traffic data
let TRAFFIC_DATA = null;

/*
 Main Traffic Visualization Class

 */
class TrafficVisualization {
    constructor() {
        
        this.map = null;
        
        this.scene = null;
        this.camera = null;
        this.renderer = null;
    
        this.trafficLines = [];
        this.currentHour = 8;
        this.isPlaying = false;
        this.playInterval = null;
        this.currentView = '3d';
        this.geoJsonLayer = null;
        this.selectedRoad = null;
        this.chart = null;
        
        this.colors = {
            free: 0x22c55e,      
            moderate: 0xeab308,   
            heavy: 0xf97316,      
            severe: 0xef4444      
        };
    }
    
    /*
     Initialize the application
     */
    async init() {
        try {
            
            await this.loadTrafficData();
            
            this.initLeafletMap();
            
            
            this.initThreeJS();
            
            
            this.renderTrafficData();
            
            
            this.initControls();
            
            
            this.initChart();
           
            this.updateStats();
            
            
            this.animate();
            
            
            setTimeout(() => {
                document.getElementById('loading').classList.add('hidden');
            }, 1000);
            
        } catch (error) {
            console.error('Initialization error:', error);
            document.querySelector('.loading-text').textContent = 'Error loading traffic_data.geojson';
        }
    }
    
    /*
      Load traffic_data.geojson file
     */
    async loadTrafficData() {
        const response = await fetch('traffic_data.geojson');
        if (!response.ok) {
            throw new Error('Failed to load traffic_data.geojson');
        }
        TRAFFIC_DATA = await response.json();
        console.log('Loaded traffic_data.geojson:', TRAFFIC_DATA.features.length, 'road segments');
    }
    
    /*
     Initialize Leaflet.js map
     */
    initLeafletMap() {
        
        this.map = L.map('map', {
            center: [12.975, 77.600],
            zoom: 13,
            zoomControl: true,
            attributionControl: false
        });
        
        
        L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
            maxZoom: 19,
            attribution: '© OpenStreetMap © CARTO'
        }).addTo(this.map);
        
        
        this.map.on('move', () => this.updateThreeJS());
        this.map.on('zoom', () => this.updateThreeJS());
    }
    
    /*
      Initialize three.js scene for 3D visualization
     */
    initThreeJS() {
        const canvas = document.getElementById('three-canvas');
        const container = document.querySelector('.map-container');
        
        
        this.scene = new THREE.Scene();
        
        
        this.camera = new THREE.OrthographicCamera(
            -container.clientWidth / 2,
            container.clientWidth / 2,
            container.clientHeight / 2,
            -container.clientHeight / 2,
            0.1,
            1000
        );
        this.camera.position.z = 500;
        
        
        this.renderer = new THREE.WebGLRenderer({
            canvas: canvas,
            alpha: true,
            antialias: true
        });
        this.renderer.setSize(container.clientWidth, container.clientHeight);
        this.renderer.setPixelRatio(window.devicePixelRatio);
        
        
        window.addEventListener('resize', () => this.onResize());
    }
    
    /*
     Handle window resize
     */
    onResize() {
        const container = document.querySelector('.map-container');
        
        this.camera.left = -container.clientWidth / 2;
        this.camera.right = container.clientWidth / 2;
        this.camera.top = container.clientHeight / 2;
        this.camera.bottom = -container.clientHeight / 2;
        this.camera.updateProjectionMatrix();
        
        this.renderer.setSize(container.clientWidth, container.clientHeight);
        this.updateThreeJS();
    }
    
    /*
     Render traffic GeoJSON data on Leaflet map
     */
    renderTrafficData() {
        
        this.geoJsonLayer = L.geoJSON(TRAFFIC_DATA, {
            style: (feature) => this.getLineStyle(feature),
            onEachFeature: (feature, layer) => {
                // Add click handler for tooltips
                layer.on('click', (e) => this.onRoadClick(feature, e));
                layer.on('mouseover', (e) => this.onRoadHover(feature, e, true));
                layer.on('mouseout', (e) => this.onRoadHover(feature, e, false));
            }
        }).addTo(this.map);
        
        
        this.create3DElements();
    }
    
    /*
     Get line style based on traffic data
     */
    getLineStyle(feature) {
        const hourData = feature.properties.hourly_data[this.currentHour];
        return {
            color: this.getColorForSpeed(hourData.speed),
            weight: this.getWeightForRoadType(feature.properties.road_type),
            opacity: this.currentView === '2d' ? 0.9 : 0.6,
            lineCap: 'round',
            lineJoin: 'round'
        };
    }
    
    /*
     Get color based on traffic speed
     */
    getColorForSpeed(speed) {
        if (speed > 60) return '#22c55e';  
        if (speed > 40) return '#eab308';  
        if (speed > 20) return '#f97316';  
        return '#ef4444';                   
    }
    
    /*
      Get three.js hex color for speed
     */
    getThreeColorForSpeed(speed) {
        if (speed > 60) return this.colors.free;
        if (speed > 40) return this.colors.moderate;
        if (speed > 20) return this.colors.heavy;
        return this.colors.severe;
    }
    
    /*
      Get line weight based on road type
     */
    getWeightForRoadType(roadType) {
        const weights = {
            expressway: 8,
            highway: 6,
            arterial: 5,
            collector: 4,
            local: 3
        };
        return weights[roadType] || 3;
    }
    
    /*
     Create 3D elements using three.js
     */
    create3DElements() {
        
        this.trafficLines.forEach(line => {
            this.scene.remove(line.mesh);
            if (line.glowMesh) this.scene.remove(line.glowMesh);
        });
        this.trafficLines = [];
        
        if (this.currentView !== '3d') return;
        
        
        TRAFFIC_DATA.features.forEach(feature => {
            const coords = feature.geometry.coordinates;
            const hourData = feature.properties.hourly_data[this.currentHour];
            const volume = hourData.volume;
            
            
            const points = coords.map(coord => {
                const point = this.latLngToPoint([coord[1], coord[0]]);
                const height = Math.min(volume / 10, 100); 
                return new THREE.Vector3(point.x, point.y, height);
            });
            
            
            const curve = new THREE.CatmullRomCurve3(points);
            const color = this.getThreeColorForSpeed(hourData.speed);
            
            
            const mesh = new THREE.Mesh(
                new THREE.TubeGeometry(curve, 50, 3, 8, false),
                new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8 })
            );
            this.scene.add(mesh);
            
            
            const glowMesh = new THREE.Mesh(
                new THREE.TubeGeometry(curve, 50, 6, 8, false),
                new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.3 })
            );
            this.scene.add(glowMesh);
            
            this.trafficLines.push({ feature, mesh, glowMesh, curve });
        });
    }
    
    /*
      Convert lat/lng to screen point for three.js
     */
    latLngToPoint(latLng) {
        const containerPoint = this.map.latLngToContainerPoint(L.latLng(latLng[0], latLng[1]));
        const container = document.querySelector('.map-container');
        return {
            x: containerPoint.x - container.clientWidth / 2,
            y: -(containerPoint.y - container.clientHeight / 2)
        };
    }
    
    /*
      Update three.js elements on map movement
     */
    updateThreeJS() {
        if (this.currentView !== '3d') return;
        
        this.trafficLines.forEach(line => {
            const coords = line.feature.geometry.coordinates;
            const volume = line.feature.properties.hourly_data[this.currentHour].volume;
            
            const points = coords.map(coord => {
                const point = this.latLngToPoint([coord[1], coord[0]]);
                return new THREE.Vector3(point.x, point.y, Math.min(volume / 10, 100));
            });
            
            const curve = new THREE.CatmullRomCurve3(points);
            
            
            line.mesh.geometry.dispose();
            line.mesh.geometry = new THREE.TubeGeometry(curve, 50, 3, 8, false);
            
            if (line.glowMesh) {
                line.glowMesh.geometry.dispose();
                line.glowMesh.geometry = new THREE.TubeGeometry(curve, 50, 6, 8, false);
            }
        });
    }
    
    /*
      Update traffic colors based on current time
     */
    updateTrafficColors() {
        
        if (this.geoJsonLayer) {
            this.geoJsonLayer.setStyle((feature) => this.getLineStyle(feature));
        }
        
        
        this.trafficLines.forEach(line => {
            const hourData = line.feature.properties.hourly_data[this.currentHour];
            const color = this.getThreeColorForSpeed(hourData.speed);
            
            line.mesh.material.color.setHex(color);
            if (line.glowMesh) line.glowMesh.material.color.setHex(color);
            
            
            const coords = line.feature.geometry.coordinates;
            const points = coords.map(coord => {
                const point = this.latLngToPoint([coord[1], coord[0]]);
                return new THREE.Vector3(point.x, point.y, Math.min(hourData.volume / 10, 100));
            });
            
            const curve = new THREE.CatmullRomCurve3(points);
            line.mesh.geometry.dispose();
            line.mesh.geometry = new THREE.TubeGeometry(curve, 50, 3, 8, false);
            
            if (line.glowMesh) {
                line.glowMesh.geometry.dispose();
                line.glowMesh.geometry = new THREE.TubeGeometry(curve, 50, 6, 8, false);
            }
        });
    }
    
    /*
     Initialize UI controls
     */
    initControls() {
        
        document.getElementById('time-slider').addEventListener('input', (e) => {
            this.currentHour = parseInt(e.target.value);
            this.updateTimeDisplay();
            this.updateTrafficColors();
            this.updateStats();
            this.updateChartMarker();
        });
        
        
        document.getElementById('play-pause').addEventListener('click', () => this.togglePlay());
        document.getElementById('play-forward').addEventListener('click', () => this.stepForward());
        document.getElementById('play-back').addEventListener('click', () => this.stepBackward());
        
       
        document.querySelectorAll('.view-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                document.querySelectorAll('.view-btn').forEach(b => b.classList.remove('active'));
                e.target.classList.add('active');
                this.currentView = e.target.dataset.view;
                this.updateView();
            });
        });
        
        
        document.querySelectorAll('.legend-item').forEach(item => {
            item.addEventListener('click', () => {
                item.classList.toggle('active');
                this.filterByLevel(item.dataset.level);
            });
        });
    }
    
    /*
     Toggle play/pause for time animation
     */
    togglePlay() {
        this.isPlaying = !this.isPlaying;
        const btn = document.getElementById('play-pause');
        
        if (this.isPlaying) {
            btn.textContent = '⏸';
            btn.classList.add('active');
            this.playInterval = setInterval(() => {
                this.currentHour = (this.currentHour + 1) % 24;
                document.getElementById('time-slider').value = this.currentHour;
                this.updateTimeDisplay();
                this.updateTrafficColors();
                this.updateStats();
                this.updateChartMarker();
            }, 1000);
        } else {
            btn.textContent = '▶';
            btn.classList.remove('active');
            clearInterval(this.playInterval);
        }
    }
    
    /*
      Step forward one hour
     */
    stepForward() {
        this.currentHour = (this.currentHour + 1) % 24;
        document.getElementById('time-slider').value = this.currentHour;
        this.updateTimeDisplay();
        this.updateTrafficColors();
        this.updateStats();
        this.updateChartMarker();
    }
    
    /*
     Step backward one hour
     */
    stepBackward() {
        this.currentHour = (this.currentHour - 1 + 24) % 24;
        document.getElementById('time-slider').value = this.currentHour;
        this.updateTimeDisplay();
        this.updateTrafficColors();
        this.updateStats();
        this.updateChartMarker();
    }
    
    /*
      Update time display
     */
    updateTimeDisplay() {
        document.getElementById('current-time').textContent = 
            `${this.currentHour.toString().padStart(2, '0')}:00`;
    }
    
    /*
      Update statistics panel
     */
    updateStats() {
        let totalSpeed = 0;
        let totalCongestion = 0;
        const roadCount = TRAFFIC_DATA.features.length;
        
        TRAFFIC_DATA.features.forEach(feature => {
            const hourData = feature.properties.hourly_data[this.currentHour];
            totalSpeed += hourData.speed;
            totalCongestion += hourData.congestion;
        });
        
        document.getElementById('total-roads').textContent = roadCount;
        document.getElementById('avg-speed').textContent = Math.round(totalSpeed / roadCount);
        document.getElementById('congestion-pct').textContent = 
            `${Math.round((totalCongestion / roadCount) * 100)}%`;
    }
    
    /*
     Update view mode (3D, 2D, Heatmap)
     */
    updateView() {
        const canvas = document.getElementById('three-canvas');
        
        if (this.currentView === '3d') {
            canvas.style.display = 'block';
            this.create3DElements();
        } else {
            canvas.style.display = 'none';
           
            this.trafficLines.forEach(line => {
                this.scene.remove(line.mesh);
                if (line.glowMesh) this.scene.remove(line.glowMesh);
            });
            this.trafficLines = [];
            
            if (this.currentView === 'heatmap') {
                
                this.geoJsonLayer.setStyle((feature) => {
                    const hourData = feature.properties.hourly_data[this.currentHour];
                    return {
                        color: this.getColorForSpeed(hourData.speed),
                        weight: 15 + hourData.congestion * 20,
                        opacity: 0.6,
                        lineCap: 'round',
                        lineJoin: 'round'
                    };
                });
                return;
            }
        }
        
        if (this.geoJsonLayer) {
            this.geoJsonLayer.setStyle((feature) => this.getLineStyle(feature));
        }
    }
    
    /*
      Handle road click 
     */
    onRoadClick(feature, e) {
        this.selectedRoad = feature;
        const panel = document.getElementById('road-info');
        const hourData = feature.properties.hourly_data[this.currentHour];
        const props = feature.properties;
        
       
        panel.classList.add('active');
        document.getElementById('road-name').textContent = props.name;
        document.getElementById('road-speed').textContent = hourData.speed;
        document.getElementById('road-volume').textContent = hourData.volume;
        document.getElementById('road-length').textContent = props.length_km;
        
        
        const delay = Math.round(
            ((props.length_km / hourData.speed) - (props.length_km / props.speed_limit)) * 60
        );
        document.getElementById('road-delay').textContent = delay > 0 ? `+${delay}` : delay;
        
        
        if (this.geoJsonLayer) {
            this.geoJsonLayer.setStyle((f) => {
                const style = this.getLineStyle(f);
                if (f.properties.id === feature.properties.id) {
                    style.weight *= 1.5;
                    style.opacity = 1;
                }
                return style;
            });
        }
    }
    
    /*
      Handle road hover 
     */
    onRoadHover(feature, e, isOver) {
        const tooltip = document.getElementById('tooltip');
        
        if (isOver) {
            const hourData = feature.properties.hourly_data[this.currentHour];
            const props = feature.properties;
            
            
            tooltip.innerHTML = `
                <div class="tooltip-title">${props.name}</div>
                <div class="tooltip-row">
                    <span class="tooltip-label">Road Type:</span>
                    <span class="tooltip-value">${props.road_type}</span>
                </div>
                <div class="tooltip-row">
                    <span class="tooltip-label">Current Speed:</span>
                    <span class="tooltip-value">${hourData.speed} km/h</span>
                </div>
                <div class="tooltip-row">
                    <span class="tooltip-label">Traffic Volume:</span>
                    <span class="tooltip-value">${hourData.volume} vehicles</span>
                </div>
                <div class="tooltip-row">
                    <span class="tooltip-label">Congestion:</span>
                    <span class="tooltip-value">${Math.round(hourData.congestion * 100)}%</span>
                </div>
            `;
            
            
            tooltip.style.display = 'block';
            tooltip.style.left = `${e.originalEvent.pageX + 15}px`;
            tooltip.style.top = `${e.originalEvent.pageY + 15}px`;
        } else {
            tooltip.style.display = 'none';
        }
    }
    
    /*
     Filter roads by traffic level
     */
    filterByLevel(level) {
        const ranges = {
            free: [60, 999],
            moderate: [40, 60],
            heavy: [20, 40],
            severe: [0, 20]
        };
        const range = ranges[level];
        
        if (this.geoJsonLayer) {
            this.geoJsonLayer.setStyle((feature) => {
                const style = this.getLineStyle(feature);
                const speed = feature.properties.hourly_data[this.currentHour].speed;
                style.opacity = (speed >= range[0] && speed < range[1]) ? 1 : 0.2;
                return style;
            });
        }
    }
    
    /*
     Initialize 24-hour traffic pattern chart
     */
    initChart() {
        const canvas = document.getElementById('traffic-chart');
        const ctx = canvas.getContext('2d');
        
        
        const hourlyAverages = [];
        for (let hour = 0; hour < 24; hour++) {
            let total = 0;
            let count = 0;
            TRAFFIC_DATA.features.forEach(f => {
                if (f.properties.hourly_data && f.properties.hourly_data[hour]) {
                    total += f.properties.hourly_data[hour].speed;
                    count++;
                }
            });
            hourlyAverages.push(count > 0 ? total / count : 0);
        }
        
        console.log('Hourly averages:', hourlyAverages);
        
        
        const gradient = ctx.createLinearGradient(0, 0, 0, canvas.height);
        gradient.addColorStop(0, 'rgba(6, 182, 212, 0.6)');
        gradient.addColorStop(1, 'rgba(6, 182, 212, 0.1)');
        
        
        if (this.chart) {
            this.chart.destroy();
        }
        
        this.chart = new Chart(ctx, {
            type: 'line',
            data: {
                labels: ['00:00', '01:00', '02:00', '03:00', '04:00', '05:00', '06:00', '07:00', '08:00', '09:00', '10:00', '11:00', '12:00', '13:00', '14:00', '15:00', '16:00', '17:00', '18:00', '19:00', '20:00', '21:00', '22:00', '23:00'],
                datasets: [{
                    label: 'Average Speed (km/h)',
                    data: hourlyAverages,
                    borderColor: '#06b6d4',
                    borderWidth: 3,
                    backgroundColor: gradient,
                    fill: true,
                    tension: 0.4,
                    pointRadius: 5,
                    pointHoverRadius: 8,
                    pointBackgroundColor: hourlyAverages.map((_, i) => 
                        i === this.currentHour ? '#f97316' : '#06b6d4'),
                    pointBorderColor: '#fff',
                    pointBorderWidth: 2
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                interaction: {
                    intersect: false,
                    mode: 'index'
                },
                plugins: {
                    legend: { display: false },
                    tooltip: {
                        enabled: true,
                        backgroundColor: 'rgba(15, 23, 42, 0.95)',
                        titleColor: '#06b6d4',
                        bodyColor: '#f1f5f9',
                        borderColor: '#06b6d4',
                        borderWidth: 1,
                        padding: 12,
                        displayColors: false,
                        callbacks: {
                            label: function(context) {
                                return 'Speed: ' + Math.round(context.raw) + ' km/h';
                            }
                        }
                    }
                },
                scales: {
                    x: {
                        display: true,
                        grid: { 
                            color: 'rgba(148, 163, 184, 0.1)',
                            drawBorder: false
                        },
                        ticks: { 
                            color: '#94a3b8',
                            font: { size: 10 },
                            maxTicksLimit: 12
                        }
                    },
                    y: {
                        display: true,
                        grid: { 
                            color: 'rgba(148, 163, 184, 0.1)',
                            drawBorder: false
                        },
                        ticks: { 
                            color: '#94a3b8',
                            font: { size: 10 }
                        },
                        min: 0,
                        max: 100,
                        beginAtZero: true
                    }
                },
                onClick: (e, elements) => {
                    if (elements && elements.length > 0) {
                        this.currentHour = elements[0].index;
                        document.getElementById('time-slider').value = this.currentHour;
                        this.updateTimeDisplay();
                        this.updateTrafficColors();
                        this.updateStats();
                        this.updateChartMarker();
                    }
                }
            }
        });
    }
    
    /*
     Update chart marker for current hour
     */
    updateChartMarker() {
        if (!this.chart) return;
        
        const ds = this.chart.data.datasets[0];
        ds.pointRadius = Array.from({length: 24}, (_, i) => i === this.currentHour ? 8 : 4);
        ds.pointBackgroundColor = Array.from({length: 24}, (_, i) => 
            i === this.currentHour ? '#f97316' : '#06b6d4');
        ds.pointBorderColor = Array.from({length: 24}, (_, i) => 
            i === this.currentHour ? '#f97316' : '#06b6d4');
        this.chart.update('none');
    }
    
    /*
      Animation loop for three.js
     */
    animate() {
        requestAnimationFrame(() => this.animate());
        
        
        if (this.currentView === '3d') {
            const time = Date.now() * 0.001;
            this.trafficLines.forEach((line, i) => {
                const congestion = line.feature.properties.hourly_data[this.currentHour].congestion;
                if (line.glowMesh) {
                    line.glowMesh.material.opacity = 
                        0.2 + congestion * 0.3 * (0.7 + Math.sin(time * 2 + i) * 0.15);
                }
            });
        }
        
        this.renderer.render(this.scene, this.camera);
    }
}

// Initialize application when DOM is loaded
document.addEventListener('DOMContentLoaded', () => {
    const app = new TrafficVisualization();
    app.init();
});