// =============================================================================
// MODUL ANALISA PERTUMBUHAN KPI (DtD / MTD & MtM) - ANALYTICS CENTER
// =============================================================================

(function () {
    const NAMA_BULAN_SINGKAT = ['', 'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Ags', 'Sep', 'Okt', 'Nov', 'Des'];

    function kosongkanKpi() {
        return { omzet: 0, ongkir: 0, hpp: 0, opr: 0, qty: 0, profit: 0, yield: 0 };
    }

    function finalisasiKpi(k) {
        k.profit = k.omzet + k.ongkir - k.hpp - k.opr;
        k.yield = k.qty > 0 ? (k.profit / k.qty) : 0;
        return k;
    }

    function hitungPct(curr, prev) {
        if (!prev || Math.abs(prev) < 0.0001) {
            if (!curr || Math.abs(curr) < 0.0001) return { pct: 0, isNew: false };
            return { pct: null, isNew: curr > 0 };
        }
        return { pct: ((curr - prev) / Math.abs(prev)) * 100, isNew: false };
    }

    function kumpulkanKpiBulan(raw, targetBulan, maxDay) {
        let res = kosongkanKpi();
        if (raw && Array.isArray(raw.master)) {
            raw.master.forEach(row => {
                if (row.b !== targetBulan) return;
                if (maxDay && (row.d || 0) > maxDay) return;

                let katLower = String(row.k || '').toLowerCase();
                let isPenjualan = (katLower.includes('penjualan') || katLower === '');
                let isKeluar = row.s === 0;
                if (!isKeluar || !isPenjualan) return;

                let p = row.p ? row.p.trim() : 'Pakan';
                let isOngkir = p.toLowerCase().includes('ongkir');
                if (isOngkir) {
                    res.ongkir += (row.o || 0);
                } else {
                    res.omzet += (row.o || 0);
                    res.hpp += (row.h || 0);
                    res.qty += (row.q || 0);
                }
            });
        }

        if (raw && Array.isArray(raw.cf)) {
            raw.cf.forEach(c => {
                if (c.b !== targetBulan) return;
                if (maxDay) {
                    let dayCF = c.tF ? parseInt(String(c.tF).split('/')[0], 10) : 0;
                    if (!isNaN(dayCF) && dayCF > maxDay) return;
                }
                res.opr += (c.kr || 0);
            });
        }

        return finalisasiKpi(res);
    }

    window.hitungAnalyticsGrowth = function (raw, fM, fY) {
        let now = new Date();
        let currYear = now.getFullYear();
        let currMonth = now.getMonth() + 1;
        let todayDay = now.getDate();
        let targetYear = parseInt(fY, 10) || currYear;

        // Data DtD untuk bulan berjalan di grafik "Vol, Omzet & Growth" (jika tahun = tahun berjalan & bulan >= Feb)
        let chartMixDtd = null;
        if (targetYear === currYear && currMonth >= 2) {
            let kCurrDtd = kumpulkanKpiBulan(raw, currMonth, todayDay);
            let kPrevDtd = kumpulkanKpiBulan(raw, currMonth - 1, todayDay);
            let kPrevFull = kumpulkanKpiBulan(raw, currMonth - 1, null);
            let pctDtdObj = hitungPct(kCurrDtd.qty, kPrevDtd.qty);
            let pctMtmObj = hitungPct(kCurrDtd.qty, kPrevFull.qty);
            chartMixDtd = {
                monthIdx: currMonth - 1,
                cutoffDay: todayDay,
                prevMonthName: NAMA_BULAN_SINGKAT[currMonth - 1],
                currMonthName: NAMA_BULAN_SINGKAT[currMonth],
                pctDtd: pctDtdObj.pct !== null ? pctDtdObj.pct : (kCurrDtd.qty > 0 ? 100 : 0),
                pctMtm: pctMtmObj.pct !== null ? pctMtmObj.pct : (kCurrDtd.qty > 0 ? 100 : 0)
            };
        }

        // Jika filter Semua Bulan (ALL)
        if (fM === 'ALL') {
            return { enabled: false, reason: 'ALL', chartMixDtd: chartMixDtd };
        }

        let m = parseInt(fM, 10);
        // Khusus Januari: tidak perlu tarik Desember tahun lalu -> tampilkan "-"
        if (isNaN(m) || m <= 1) {
            return { enabled: false, reason: 'JAN', chartMixDtd: chartMixDtd };
        }

        let prevM = m - 1;
        let isOngoing = (targetYear === currYear && m === currMonth);
        let cutoffDay = isOngoing ? todayDay : null;

        let currFull = kumpulkanKpiBulan(raw, m, null);
        let prevFull = kumpulkanKpiBulan(raw, prevM, null);
        let currDtd = isOngoing ? kumpulkanKpiBulan(raw, m, cutoffDay) : null;
        let prevDtd = isOngoing ? kumpulkanKpiBulan(raw, prevM, cutoffDay) : null;

        let keys = ['profit', 'omzet', 'qty', 'ongkir', 'hpp', 'opr', 'yield'];
        let mtm = {};
        let dtd = isOngoing ? {} : null;

        keys.forEach(k => {
            let pMtm = hitungPct(currFull[k], prevFull[k]);
            mtm[k] = {
                curr: currFull[k],
                prev: prevFull[k],
                pct: pMtm.pct,
                isNew: pMtm.isNew
            };
            if (isOngoing) {
                let pDtd = hitungPct(currDtd[k], prevDtd[k]);
                dtd[k] = {
                    curr: currDtd[k],
                    prev: prevDtd[k],
                    pct: pDtd.pct,
                    isNew: pDtd.isNew
                };
            }
        });

        return {
            enabled: true,
            isOngoing: isOngoing,
            cutoffDay: cutoffDay,
            currMonthName: NAMA_BULAN_SINGKAT[m],
            prevMonthName: NAMA_BULAN_SINGKAT[prevM],
            mtm: mtm,
            dtd: dtd,
            chartMixDtd: chartMixDtd
        };
    };

    function formatBadgeGrowth(item, iconName, tooltipLabel, colorMode, unitType, nf) {
        let arrow = '•';
        let textVal = '0.0%';
        let color = '#64748b';

        if (item.pct === null) {
            if (item.isNew) {
                arrow = '▲';
                textVal = 'Baru';
                if (colorMode === 'normal') color = '#15803d';
                else if (colorMode === 'inverse') color = '#c62828';
                else color = '#475569';
            } else {
                arrow = '•';
                textVal = '-';
            }
        } else {
            let v = item.pct;
            if (Math.abs(v) < 0.05) {
                arrow = '•';
                textVal = '0.0%';
                color = '#64748b';
            } else if (v > 0) {
                arrow = '▲';
                textVal = '+' + v.toFixed(1) + '%';
                if (colorMode === 'normal') color = '#15803d';
                else if (colorMode === 'inverse') color = '#c62828';
                else color = '#475569'; // netral (HPP)
            } else {
                arrow = '▼';
                textVal = v.toFixed(1) + '%';
                if (colorMode === 'normal') color = '#c62828';
                else if (colorMode === 'inverse') color = '#15803d';
                else color = '#475569'; // netral (HPP)
            }
        }

        let fmtVal = (val) => {
            if (unitType === 'kg') return nf.format(Math.round(val)) + ' Kg';
            return 'Rp ' + nf.format(Math.round(val));
        };
        let titleTxt = `${tooltipLabel}: ${fmtVal(item.curr)} vs ${fmtVal(item.prev)}`;

        return `<span title="${titleTxt}" style="display:inline-flex; align-items:center; gap:2px; font-size:10px; font-weight:700; color:${color}; line-height:1.2; white-space:nowrap;">
            <span class="material-symbols-outlined" style="font-size:11px; opacity:0.85;">${iconName}</span>
            <span>${arrow}${textVal}</span>
        </span>`;
    }

    window.renderAnalyticsGrowthBadges = function (g) {
        let nf = new Intl.NumberFormat('id-ID');
        let targets = [
            { valId: 'gl_val_profit', key: 'profit', mode: 'normal', unit: 'rp' },
            { valId: 'gl_val_omzet', key: 'omzet', mode: 'normal', unit: 'rp' },
            { valId: 'gl_val_qty', key: 'qty', mode: 'normal', unit: 'kg' },
            { valId: 'gl_val_ongkir', key: 'ongkir', mode: 'normal', unit: 'rp' },
            { valId: 'gl_val_hpp', key: 'hpp', mode: 'neutral', unit: 'rp' },
            { valId: 'gl_val_opr', key: 'opr', mode: 'inverse', unit: 'rp' },
            { valId: 'gl_val_yield', key: 'yield', mode: 'normal', unit: 'rp' }
        ];

        targets.forEach(t => {
            let valEl = document.getElementById(t.valId);
            if (!valEl) return;
            let card = valEl.closest('.m-card');
            if (!card) return;

            let wrap = card.querySelector('.gl-growth-wrap');
            if (!wrap) {
                wrap = document.createElement('div');
                wrap.className = 'gl-growth-wrap';
                wrap.style.cssText = 'display:flex; align-items:center; gap:8px; margin-top:5px; flex-wrap:wrap;';
                card.appendChild(wrap);
            }

            if (!g || !g.enabled) {
                if (g && g.reason === 'JAN') {
                    wrap.innerHTML = `<span style="font-size:10px; color:#94a3b8; font-weight:600;">—</span>`;
                } else {
                    wrap.innerHTML = '';
                }
                return;
            }

            if (g.isOngoing) {
                let dtdBadge = formatBadgeGrowth(g.dtd[t.key], 'calendar_today', `DtD 1-${g.cutoffDay} ${g.currMonthName} vs ${g.prevMonthName}`, t.mode, t.unit, nf);
                let mtmBadge = formatBadgeGrowth(g.mtm[t.key], 'dark_mode', `MtM ${g.currMonthName} vs ${g.prevMonthName}`, t.mode, t.unit, nf);
                wrap.innerHTML = dtdBadge + mtmBadge;
            } else {
                let mtmBadge = formatBadgeGrowth(g.mtm[t.key], 'dark_mode', `MtM ${g.currMonthName} vs ${g.prevMonthName}`, t.mode, t.unit, nf);
                wrap.innerHTML = mtmBadge;
            }
        });
    };
})();

/* ============================================================================
 * PETA SEBARAN KANDANG & CHOROPLETH HEX-DOT JENIS PAKAN (LEAFLET — TAB KE-4)
 * Preset racikan user: hex 7px, gap 0, spread 100, opacity 100%, editorial,
 * scaleByDensity, stick 36px + tonase, hover kecamatan & multi-feed mosaic
 * ============================================================================ */
(function () {
    const GUDANG_LAT = typeof LAT_GUDANG_CBL !== 'undefined' ? LAT_GUDANG_CBL : -6.905623;
    const GUDANG_LNG = typeof LNG_GUDANG_CBL !== 'undefined' ? LNG_GUDANG_CBL : 107.801685;
    const INTERNAL_ENTITIES = new Set(['bx', 'domba', 'rd', 'rl', 'darbun', 'laktasi', 'kapalang', 'dewasa', 'jantan', 'pedet', 'kerbau', 'bunting', 'kambing', 'kandang', 'kandang pm', 'kandang spn', 'rph', 'spn', 'pm', 'cibulakan', 'gudang pm', 'gudang spn', 'gudang rph']);

    // Preset warna identitas pakan sesuai pilihan user + warna unik anti-rancu untuk tiap jenis pakan CBL
    const CUSTOM_FEED_COLORS = {
        'mako c-20': '#e90707',
        'mako c20': '#e90707',
        'mako a-20': '#2563eb',
        'mako a20': '#2563eb',
        'kf-3': '#8027d3',
        'kf3': '#8027d3',
        'mako kf3': '#8027d3',
        'sjm': '#37a051',
        'silase jagung manis': '#37a051',
        'mako sp-15': '#06b6d4',
        'mako sp15': '#06b6d4',
        'rapen kedelai': '#ec4899',
        'pongkol singkong': '#f97316',
        'kopra': '#92400e',
        'mix calf': '#eab308',
        'adm refresh': '#0f172a'
    };
    const FALLBACK_FEED_PALETTE = ['#f97316', '#06b6d4', '#ec4899', '#92400e', '#eab308', '#0f172a', '#be123c', '#0369a1'];

    const CHORO_PRESET = {
        shape: 'hex',
        theme: 'editorial',
        cellSize: 7,
        cellGap: 0,
        spread: 100,
        opacity: 100,
        scaleByDensity: true,
        showSticks: true,
        showTonOnStick: true,
        stickHeight: 36,
        showRegionBorders: true
    };

    const PREFS_STORAGE_KEY = 'cbl_peta_sebaran_prefs_v1';

    function loadSavedPetaPrefs() {
        try {
            let raw = localStorage.getItem(PREFS_STORAGE_KEY);
            return raw ? JSON.parse(raw) : {};
        } catch (e) { return {}; }
    }

    function savePetaPrefs() {
        try {
            let st = window._petaSebaranState;
            localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify({
                spreadShape: st.spreadShape,
                basemapMode: st.basemapMode,
                spreadRadius: st.spreadRadius,
                colorIntensity: st.colorIntensity,
                showSticks: st.showSticks,
                showVillageLabels: st.showVillageLabels,
                customColors: st.customColors || {}
            }));
        } catch (e) {}
    }

    const _savedPrefs = loadSavedPetaPrefs();

    window._petaSebaranState = {
        map: null,
        tileLayerOsm: null,
        tileLayerSatelit: null,
        basemapMode: _savedPrefs.basemapMode || 'editorial', // 'editorial' | 'light' | 'dark' | 'satelit' | 'polos'
        spreadShape: _savedPrefs.spreadShape || 'hex', // 'hex' | 'heatmap' | 'dot' | 'pixel'
        spreadRadius: Number(_savedPrefs.spreadRadius) || CHORO_PRESET.spread,
        colorIntensity: Number(_savedPrefs.colorIntensity) || 100,
        customColors: (_savedPrefs.customColors && typeof _savedPrefs.customColors === 'object') ? _savedPrefs.customColors : {},
        markersLayer: null,
        regionLayer: null,
        villageLabelsLayer: null,
        choroCanvas: null,
        markerByKey: {},
        desaLayerById: {},
        period: '30_hari',
        visualMode: 'choropleth', // 'choropleth' | 'status'
        selectedFeeds: [], // [] = Semua Pakan, [1] = Mode Gradasi, [2+] = Mode Komparasi
        pakanFilter: 'ALL',
        statusFilter: 'all',
        tableTab: 'kandang', // 'kandang' | 'desa'
        isFullscreen: false,
        showSticks: typeof _savedPrefs.showSticks === 'boolean' ? _savedPrefs.showSticks : CHORO_PRESET.showSticks,
        showVillageLabels: typeof _savedPrefs.showVillageLabels === 'boolean' ? _savedPrefs.showVillageLabels : false,
        showRegionBorders: CHORO_PRESET.showRegionBorders,
        search: '',
        sortBy: 'kg',
        items: [],
        filteredItems: [],
        regions: [],
        desaRanking: [],
        desaGeoJson: null,
        desaFeaturesIndex: null,
        desaLoadPromise: null,
        hoveredRegionId: null,
        feedCatalog: [],
        feedColorMap: {},
        unmappedActive: []
    };

    // ===== BATAS RESMI PER DESA (GeoJSON BIG/Kemendagri: Bandung Barat, Lembang 16 Desa, Subang Sel., Bandung Utara) =====
    function computeRingBbox(ring, box) {
        for (let i = 0; i < ring.length; i++) {
            let x = ring[i][0], y = ring[i][1];
            if (x < box[0]) box[0] = x;
            if (y < box[1]) box[1] = y;
            if (x > box[2]) box[2] = x;
            if (y > box[3]) box[3] = y;
        }
    }

    function computeFeatureBbox(geom) {
        let box = [Infinity, Infinity, -Infinity, -Infinity];
        if (!geom || !geom.coordinates) return box;
        if (geom.type === 'Polygon') {
            geom.coordinates.forEach(r => computeRingBbox(r, box));
        } else if (geom.type === 'MultiPolygon') {
            geom.coordinates.forEach(poly => poly.forEach(r => computeRingBbox(r, box)));
        }
        return box;
    }

    function pointInRingGeo(lng, lat, ring) {
        let inside = false;
        for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
            let xi = ring[i][0], yi = ring[i][1];
            let xj = ring[j][0], yj = ring[j][1];
            let intersect = ((yi > lat) !== (yj > lat)) && (lng < ((xj - xi) * (lat - yi)) / ((yj - yi) || 1e-12) + xi);
            if (intersect) inside = !inside;
        }
        return inside;
    }

    function pointInPolygonRings(lng, lat, rings) {
        if (!rings || rings.length === 0) return false;
        if (!pointInRingGeo(lng, lat, rings[0])) return false;
        for (let h = 1; h < rings.length; h++) {
            if (pointInRingGeo(lng, lat, rings[h])) return false;
        }
        return true;
    }

    function ensureDesaGeoJsonLoadedCBL() {
        let st = window._petaSebaranState;
        if (st.desaGeoJson && st.desaFeaturesIndex) return Promise.resolve(st.desaGeoJson);
        if (st.desaLoadPromise) return st.desaLoadPromise;
        st.desaLoadPromise = fetch('./desa_cbl.geojson')
            .then(r => (r.ok ? r.json() : null))
            .then(geo => {
                if (geo && Array.isArray(geo.features)) {
                    st.desaGeoJson = geo;
                    st.desaFeaturesIndex = geo.features.map(ft => ({
                        ft,
                        props: ft.properties || {},
                        bbox: computeFeatureBbox(ft.geometry)
                    }));
                }
                return st.desaGeoJson;
            })
            .catch(err => {
                console.warn('GeoJSON desa_cbl.geojson tidak termuat:', err);
                return null;
            });
        return st.desaLoadPromise;
    }

    function findDesaByLatLngCBL(lat, lng) {
        let st = window._petaSebaranState;
        let idx = st.desaFeaturesIndex;
        if (!idx || !lat || !lng) return null;
        for (let i = 0; i < idx.length; i++) {
            let item = idx[i];
            let b = item.bbox;
            if (lng < b[0] || lng > b[2] || lat < b[1] || lat > b[3]) continue;
            let geom = item.ft.geometry;
            if (!geom) continue;
            if (geom.type === 'Polygon') {
                if (pointInPolygonRings(lng, lat, geom.coordinates)) return item.props;
            } else if (geom.type === 'MultiPolygon') {
                for (let p = 0; p < geom.coordinates.length; p++) {
                    if (pointInPolygonRings(lng, lat, geom.coordinates[p])) return item.props;
                }
            }
        }
        return null;
    }

    function hexToRgb(hex) {
        let c = String(hex || '#15803d').replace('#', '');
        if (c.length === 3) c = c.split('').map(x => x + x).join('');
        let n = parseInt(c, 16);
        return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    }

    function blendRgb(fromRgb, toRgb, t) {
        return [
            Math.round(fromRgb[0] + (toRgb[0] - fromRgb[0]) * t),
            Math.round(fromRgb[1] + (toRgb[1] - fromRgb[1]) * t),
            Math.round(fromRgb[2] + (toRgb[2] - fromRgb[2]) * t)
        ];
    }

    function cellHash(q, r) {
        let n = Math.sin(q * 127.1 + r * 311.7) * 43758.5453123;
        return n - Math.floor(n);
    }

    function fmtTonShort(kg) {
        let val = Number(kg) || 0;
        if (val >= 1000) return (val / 1000).toFixed(1).replace('.', ',') + 't';
        return Math.round(val) + 'kg';
    }

    function resolveFeedColor(pakanName, fallbackIdx) {
        let low = String(pakanName || '').trim().toLowerCase();
        let userCustom = window._petaSebaranState?.customColors?.[low];
        if (userCustom && /^#[0-9a-f]{6}$/i.test(userCustom)) return userCustom;
        if (CUSTOM_FEED_COLORS[low]) return CUSTOM_FEED_COLORS[low];
        if (low.includes('mako') && low.includes('c-20')) return '#e90707';
        if (low.includes('mako') && low.includes('c20')) return '#e90707';
        if (low.includes('mako') && low.includes('a-20')) return '#2563eb';
        if (low.includes('mako') && low.includes('a20')) return '#2563eb';
        if (low.includes('kf-3') || low.includes('kf3') || low.includes('kfzs')) return '#8027d3';
        if (low.includes('sjm') || low.includes('silase jagung')) return '#37a051';
        if (low.includes('sp-15') || low.includes('sp15')) return '#06b6d4';
        if (low.includes('rapen') || low.includes('kedelai')) return '#ec4899';
        if (low.includes('pongkol') || low.includes('singkong')) return '#f97316';
        if (low.includes('kopra')) return '#92400e';
        if (low.includes('mix calf') || low.includes('calf')) return '#eab308';
        if (low.includes('adm') || low.includes('refresh')) return '#0f172a';
        return FALLBACK_FEED_PALETTE[fallbackIdx % FALLBACK_FEED_PALETTE.length];
    }

    // Ekstrak nama Kecamatan / Wilayah dari alamat konsumen (hasil reverse geocoding Tahap 3 atau master_relasi.alamat)
    function extractWilayahName(alamatStr, lat, lng) {
        let addr = String(alamatStr || '').trim();
        if (addr) {
            let mKec = addr.match(/(?:kecamatan|kec\.?)\s+([a-zA-Z\s\-]{3,28})/i);
            if (mKec && mKec[1]) {
                let clean = mKec[1].split(',')[0].trim();
                if (clean.length >= 3) return 'Kec. ' + clean.replace(/\b\w/g, ch => ch.toUpperCase());
            }
            // Deteksi nama wilayah populer di area distribusi CBL
            const knownAreas = ['Lembang', 'Cisarua', 'Parongpong', 'Cihideung', 'Gunung Putri', 'Tanjungsari', 'Jatinangor', 'Cimenyan', 'Cimaung', 'Pangalengan', 'Ciwidey', 'Soreang', 'Cimahi', 'Padalarang', 'Ngamprah', 'Subang', 'Jalancagak', 'Sumedang', 'Rancaekek', 'Cileunyi', 'Ujungberung', 'Cibiru', 'Sukajadi', 'Cidadap'];
            let low = addr.toLowerCase();
            for (let area of knownAreas) {
                if (low.includes(area.toLowerCase())) return 'Wilayah ' + area;
            }
            // Ambil bagian alamat ke-2 atau ke-3 dari Nominatim display_name
            let parts = addr.split(',').map(s => s.trim()).filter(Boolean);
            if (parts.length >= 3) {
                let cand = parts.find(p => !/jawa barat|indonesia|^\d{5}$/i.test(p) && p.length >= 3 && p.length <= 28);
                if (cand) return cand;
            }
        }
        // Fallback zona arah mata angin + radius dari Gudang CBL agar tetap bisa di-hover
        let dLat = (parseFloat(lat) || GUDANG_LAT) - GUDANG_LAT;
        let dLng = (parseFloat(lng) || GUDANG_LNG) - GUDANG_LNG;
        let distKm = typeof hitungHaversineKm === 'function' ? hitungHaversineKm(GUDANG_LAT, GUDANG_LNG, parseFloat(lat) || GUDANG_LAT, parseFloat(lng) || GUDANG_LNG) : 0;
        if (distKm < 3.5) return 'Zona Sekitar Gudang';
        if (Math.abs(dLat) >= Math.abs(dLng)) return dLat >= 0 ? 'Zona Utara' : 'Zona Selatan';
        return dLng >= 0 ? 'Zona Timur' : 'Zona Barat';
    }

    function drawHexOnCtx(ctx, cx, cy, radius) {
        ctx.beginPath();
        for (let i = 0; i < 6; i++) {
            let ang = (Math.PI / 3) * i - Math.PI / 6;
            let px = cx + radius * Math.cos(ang);
            let py = cy + radius * Math.sin(ang);
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
        }
        ctx.closePath();
    }

    function ensureChoroplethCanvasOverlay(map) {
        let st = window._petaSebaranState;
        if (!map) return null;
        if (st.choroCanvas && st.choroCanvas.parentNode) return st.choroCanvas;

        // Taruh canvas di pane khusus (z-index 350: di atas peta dasar 200, di BAWAH garis batas 400 & stick marker 600)
        let choroPane = map.getPane('choroplethPane');
        if (!choroPane) {
            choroPane = map.createPane('choroplethPane');
            choroPane.style.zIndex = '350';
            choroPane.style.pointerEvents = 'none';
        }
        let canvas = document.createElement('canvas');
        canvas.id = 'cbl-leaflet-choropleth-overlay';
        canvas.style.cssText = 'position:absolute; top:0; left:0; pointer-events:none; transition:opacity 0.16s ease;';
        choroPane.appendChild(canvas);
        st.choroCanvas = canvas;

        const redraw = () => drawChoroplethHexCanvas();
        map.on('moveend zoomend resize viewreset', redraw);
        map.on('movestart zoomstart', () => {
            if (st.choroCanvas && st.visualMode === 'choropleth') st.choroCanvas.style.opacity = '0.35';
        });
        return canvas;
    }

    function renderChoroplethLayerToCtx(ctx, boxX, boxY, w, h, scale, originShiftX, originShiftY) {
        let st = window._petaSebaranState;
        let map = st.map;
        let list = st.filteredItems || [];
        if (!map || st.visualMode !== 'choropleth' || list.length === 0) return;

        let selFeeds = Array.isArray(st.selectedFeeds) ? st.selectedFeeds : [];
        let isSingleFeed = selFeeds.length === 1;
        let singleFeedName = isSingleFeed ? selFeeds[0] : null;
        let selFeedSet = selFeeds.length > 0 ? new Set(selFeeds) : null;

        let shape = st.spreadShape || 'hex';
        let cellSize = CHORO_PRESET.cellSize * scale; // proporsional dengan skala export
        let R = cellSize / 2;
        let spacing = (CHORO_PRESET.cellSize + CHORO_PRESET.cellGap) * scale;
        let dx = shape === 'hex' ? spacing * 0.866 : spacing;
        let dy = spacing;

        let zoom = map.getZoom() || 12;
        let baseSpread = Number(st.spreadRadius) || CHORO_PRESET.spread;
        let spread = Math.max(40, Math.min(185, Math.round(baseSpread * Math.pow(1.12, zoom - 12)))) * scale;
        let spreadCut = spread * 1.45;
        let twoSigmaSq = 2 * (spread * 0.55) * (spread * 0.55);

        let projected = [];
        let maxSinglePtKg = 1000;
        list.forEach(it => {
            let pt = map.latLngToContainerPoint([it.lat, it.lng]);
            let px = originShiftX + pt.x * scale;
            let py = originShiftY + pt.y * scale;
            if (px < boxX - spreadCut || py < boxY - spreadCut || px > boxX + w + spreadCut || py > boxY + h + spreadCut) return;
            let activeKg = 0;
            let filteredPakanMap = {};
            Object.entries(it.pakanMap || {}).forEach(([fid, kg]) => {
                if (selFeedSet && !selFeedSet.has(fid)) return;
                if (kg > 0) {
                    filteredPakanMap[fid] = kg;
                    activeKg += kg;
                }
            });
            if (activeKg <= 0) return;
            if (activeKg > maxSinglePtKg) maxSinglePtKg = activeKg;
            projected.push({ x: px, y: py, it, activeKg, filteredPakanMap });
        });
        if (projected.length === 0) return;

        let isDarkBg = (st.basemapMode === 'dark' || st.basemapMode === 'satelit');
        let intensityMult = Math.max(0.45, Math.min(1.35, (Number(st.colorIntensity) || 100) / 100));
        let maxOpacity = Math.min(1, (isDarkBg ? 0.88 : 0.96) * intensityMult);

        if (shape === 'heatmap') {
            ctx.save();
            if (isDarkBg) ctx.globalCompositeOperation = 'screen';
            projected.forEach(p => {
                let normPt = Math.min(1, Math.pow(p.activeKg / maxSinglePtKg, 0.48));
                let rOuter = Math.max(36 * scale, spread * (0.68 + normPt * 0.55));
                let entries = Object.entries(p.filteredPakanMap).sort((a, b) => b[1] - a[1]);
                if (entries.length === 0) return;
                entries.slice(0, 4).forEach(([fid, kg], idx) => {
                    let share = kg / p.activeKg;
                    let rgb = hexToRgb(st.feedColorMap[fid] || '#15803d');
                    let layerR = rOuter * (idx === 0 ? 1.0 : Math.max(0.45, Math.sqrt(share) * 0.95));
                    let offsetAng = idx * 2.1;
                    let offDist = idx === 0 ? 0 : Math.min(18 * scale, layerR * 0.22);
                    let gx = p.x + Math.cos(offsetAng) * offDist;
                    let gy = p.y + Math.sin(offsetAng) * offDist;
                    let aCenter = Math.min(0.88, (0.38 + normPt * 0.44) * Math.max(0.42, share) * intensityMult);
                    let grad = ctx.createRadialGradient(gx, gy, 2, gx, gy, layerR);
                    grad.addColorStop(0, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${aCenter.toFixed(2)})`);
                    grad.addColorStop(0.55, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${(aCenter * 0.52).toFixed(2)})`);
                    grad.addColorStop(1, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},0)`);
                    ctx.fillStyle = grad;
                    ctx.beginPath();
                    ctx.arc(gx, gy, layerR, 0, Math.PI * 2);
                    ctx.fill();
                });
            });
            ctx.restore();
            return;
        }

        let originPx = map.getPixelOrigin();
        let topLeftWorld = map.containerPointToLayerPoint([0, 0]);
        let worldOffsetX = originPx.x + topLeftWorld.x;
        let worldOffsetY = originPx.y + topLeftWorld.y;

        let cols = Math.ceil(w / dx) + 2;
        let rows = Math.ceil(h / dy) + 2;
        let gridCells = [];
        let maxCellSum = 800;

        for (let c = 0; c < cols; c++) {
            let cx = boxX + c * dx;
            let mapSpaceX = (cx - originShiftX) / scale;
            let worldCol = Math.round((mapSpaceX + worldOffsetX) / (dx / scale));
            for (let r = 0; r < rows; r++) {
                let cy = boxY + r * dy + ((shape === 'hex' && (worldCol & 1)) ? dy / 2 : 0);
                let sum = 0;
                let feedWeights = null;

                for (let i = 0; i < projected.length; i++) {
                    let p = projected[i];
                    let ddx = p.x - cx;
                    if (ddx > spreadCut || ddx < -spreadCut) continue;
                    let ddy = p.y - cy;
                    if (ddy > spreadCut || ddy < -spreadCut) continue;
                    let distSq = ddx * ddx + ddy * ddy;
                    if (distSq >= spreadCut * spreadCut) continue;

                    let falloff = Math.exp(-distSq / twoSigmaSq);
                    if (!isSingleFeed) {
                        if (!feedWeights) feedWeights = {};
                        let pMap = p.filteredPakanMap;
                        for (let fid in pMap) {
                            let val = pMap[fid] * falloff;
                            if (val > 0) {
                                feedWeights[fid] = (feedWeights[fid] || 0) + val;
                                sum += val;
                            }
                        }
                    } else {
                        sum += p.activeKg * falloff;
                    }
                }

                if (sum > 85) {
                    if (sum > maxCellSum) maxCellSum = sum;
                    let mapSpaceY = (cy - originShiftY) / scale;
                    let worldRow = Math.round((mapSpaceY + worldOffsetY) / (dy / scale));
                    gridCells.push({ cx, cy, worldCol, worldRow, sum, feedWeights });
                }
            }
        }

        let paleTarget = isDarkBg ? [30, 41, 59] : (st.basemapMode === 'light' || st.basemapMode === 'polos' ? [255, 255, 255] : [244, 241, 234]);

        for (let i = 0; i < gridCells.length; i++) {
            let cell = gridCells[i];
            let norm = Math.min(1, Math.pow(cell.sum / maxCellSum, 0.48));
            if (norm < 0.06) continue;

            let chosenFeed = singleFeedName;
            if (!isSingleFeed && cell.feedWeights) {
                let entries = Object.entries(cell.feedWeights).sort((a, b) => b[1] - a[1]);
                let hVal = cellHash(cell.worldCol, cell.worldRow);
                let acc = 0;
                chosenFeed = entries[0][0];
                for (let k = 0; k < entries.length; k++) {
                    acc += entries[k][1] / cell.sum;
                    if (hVal <= acc) { chosenFeed = entries[k][0]; break; }
                }
            }

            let baseRgb = hexToRgb(st.feedColorMap[chosenFeed] || '#15803d');
            let tintFactor = Math.min(1, (!isSingleFeed ? (0.50 + norm * 0.50) : (0.36 + norm * 0.64)) * Math.min(1.15, intensityMult));
            let finalRgb = blendRgb(paleTarget, baseRgb, tintFactor);
            let alpha = Math.min(1, (0.64 + norm * 0.36) * maxOpacity);
            let cellR = CHORO_PRESET.scaleByDensity ? Math.max(2.1 * scale, R * (0.58 + norm * 0.50)) : R;

            ctx.fillStyle = `rgba(${finalRgb[0]},${finalRgb[1]},${finalRgb[2]},${alpha.toFixed(2)})`;
            if (shape === 'dot') {
                ctx.beginPath();
                ctx.arc(cell.cx, cell.cy, cellR * 0.88, 0, Math.PI * 2);
                ctx.fill();
            } else if (shape === 'pixel') {
                let sz = cellR * 1.78;
                ctx.fillRect(cell.cx - sz / 2, cell.cy - sz / 2, sz, sz);
            } else {
                drawHexOnCtx(ctx, cell.cx, cell.cy, cellR);
                ctx.fill();
            }
        }
    }

    function drawChoroplethHexCanvas() {
        let st = window._petaSebaranState;
        let map = st.map;
        let canvas = st.choroCanvas;
        if (!map || !canvas) return;

        let list = st.filteredItems || [];
        if (st.visualMode !== 'choropleth' || list.length === 0) {
            let c0 = canvas.getContext('2d');
            c0.clearRect(0, 0, canvas.width, canvas.height);
            canvas.style.opacity = '0';
            return;
        }

        let size = map.getSize();
        if (size.x <= 0 || size.y <= 0) return;
        let topLeftLayer = map.containerPointToLayerPoint([0, 0]);
        if (typeof L !== 'undefined' && L.DomUtil?.setPosition) {
            L.DomUtil.setPosition(canvas, topLeftLayer);
        } else {
            canvas.style.transform = `translate3d(${topLeftLayer.x}px, ${topLeftLayer.y}px, 0)`;
        }
        let dpr = Math.min(2, window.devicePixelRatio || 1);
        canvas.width = Math.round(size.x * dpr);
        canvas.height = Math.round(size.y * dpr);
        canvas.style.width = size.x + 'px';
        canvas.style.height = size.y + 'px';
        canvas.style.opacity = '1';

        let ctx = canvas.getContext('2d');
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, size.x, size.y);

        renderChoroplethLayerToCtx(ctx, 0, 0, size.x, size.y, 1, 0, 0);
    }

    function isInternalOrMutasiRow(namaRaw, catatanRaw, statusRaw, cabangRaw) {
        let n = String(namaRaw || '').trim().toLowerCase();
        let cat = String(catatanRaw || '').toLowerCase();
        let st = String(statusRaw || '').toLowerCase();
        let cb = String(cabangRaw || '').toLowerCase();
        if (!n) return true;
        if (st.includes('masuk') || st.includes('mutasi') || st.includes('pemakaian')) return true;
        if (INTERNAL_ENTITIES.has(n) || n.includes('pembibitan') || n.includes('mutasi') || n.includes('giling')) return true;
        if (cb.includes('kandang') || cat.includes('mutasi')) return true;
        if (typeof window.isNamaRelasiMutasiInternal === 'function' && window.isNamaRelasiMutasiInternal(namaRaw, catatanRaw)) return true;
        return false;
    }

    function ensurePetaSebaranAnalyticsUI() {
        let pageAnalytics = document.getElementById('page-analytics');
        if (!pageAnalytics) return;

        let tabsBar = pageAnalytics.querySelector('.analytics-tabs');
        if (tabsBar && !document.getElementById('tab-peta')) {
            let btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'tab-btn';
            btn.id = 'tab-peta';
            btn.textContent = 'PETA SEBARAN';
            btn.setAttribute('onclick', "switchTabAnalytics('peta')");
            tabsBar.appendChild(btn);
        }

        if (!document.getElementById('view-peta')) {
            let view = document.createElement('div');
            view.id = 'view-peta';
            view.className = 'analytics-view hidden';
            view.innerHTML = `
                <style>
                    .cbl-map-theme-editorial .leaflet-tile-pane { filter: grayscale(92%) sepia(14%) brightness(1.10) contrast(0.84); opacity: 0.86; }
                    .cbl-map-theme-light .leaflet-tile-pane { filter: grayscale(100%) brightness(1.16) contrast(0.82); opacity: 0.88; }
                    .cbl-map-theme-dark .leaflet-tile-pane { filter: invert(100%) hue-rotate(180deg) brightness(0.86) contrast(0.92) grayscale(55%); opacity: 0.90; }
                    .cbl-map-theme-satelit .leaflet-tile-pane { filter: none; opacity: 1; }
                    .cbl-map-theme-polos .leaflet-tile-pane { opacity: 0 !important; }
                    .cbl-stick-pin-wrap { pointer-events: auto; }
                    .cbl-stick-card {
                        position: absolute;
                        left: 50%;
                        transform: translateX(-50%);
                        white-space: nowrap;
                        background: rgba(255, 255, 255, 0.96);
                        border: 1px solid #d6d3d1;
                        border-radius: 6px;
                        padding: 2px 6px;
                        font-size: 10px;
                        font-weight: 800;
                        color: #1c1917;
                        box-shadow: 0 2px 6px rgba(15, 23, 42, 0.16);
                        display: inline-flex;
                        align-items: center;
                        gap: 4px;
                    }
                    .cbl-desa-center-label {
                        font-size: 9.5px;
                        font-weight: 800;
                        letter-spacing: 0.25px;
                        text-transform: uppercase;
                        white-space: nowrap;
                        pointer-events: none;
                        text-align: center;
                        transform: translate(-50%, -50%);
                    }
                    .cbl-peta-fullscreen-active {
                        position: fixed !important;
                        inset: 0 !important;
                        width: 100vw !important;
                        height: 100vh !important;
                        z-index: 9999 !important;
                        border-radius: 0 !important;
                        border: none !important;
                    }
                </style>
                <div style="background:#ffffff; border:1px solid #e2e8f0; border-radius:14px; padding:14px; margin-bottom:14px; box-shadow:0 2px 8px rgba(15,23,42,0.03);">
                    <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:12px;">
                        <div>
                            <div style="font-size:14px; font-weight:800; color:#0f172a; display:flex; align-items:center; gap:6px;">
                                <span class="material-symbols-outlined" style="color:#15803d; font-size:20px;">map</span>
                                Peta Choropleth Sebaran Pakan &amp; Pelanggan CBL
                            </div>
                            <div style="font-size:11px; color:#64748b; margin-top:2px;">Klik beberapa pakan di legenda untuk komparasi, arahkan kursor ke batas desa untuk rincian serapan, atau ekspor untuk presentasi.</div>
                        </div>
                        <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                            <select id="peta-sebaran-periode" onchange="onChangeFilterPetaSebaranCBL(true)"
                                style="width:auto; padding:7px 10px; font-size:11.5px; font-weight:700; border-radius:9px; border:1px solid #cbd5e1; background:#f8fafc; color:#0f172a; cursor:pointer;">
                                <option value="bulan_ini">Bulan Ini</option>
                                <option value="30_hari" selected>30 Hari Terakhir</option>
                                <option value="90_hari">3 Bulan Terakhir</option>
                                <option value="tahun_ini">Tahun Ini</option>
                            </select>
                            <button type="button" id="btn-peta-settings-drawer" onclick="togglePetaSettingsDrawerCBL()" title="Edit warna pakan, gaya sebaran & tema peta"
                                style="background:#f8fafc; color:#0f172a; border:1px solid #cbd5e1; padding:7px 10px; border-radius:9px; font-size:11px; font-weight:800; cursor:pointer; display:inline-flex; align-items:center; gap:4px;">
                                <span class="material-symbols-outlined" style="font-size:15px;">tune</span> Atur Tampilan
                            </button>
                            <button type="button" onclick="bukaModalExportPresentasiPetaCBL()" title="Download PNG HD 16:9 atau Cetak PDF A4 Landscape"
                                style="background:#0f172a; color:#ffffff; border:none; padding:7px 10px; border-radius:9px; font-size:11px; font-weight:800; cursor:pointer; display:inline-flex; align-items:center; gap:4px;">
                                <span class="material-symbols-outlined" style="font-size:15px;">present_to_all</span> Cetak / Slide
                            </button>
                            <button type="button" id="btn-peta-fullscreen" onclick="toggleFullscreenPetaSebaranCBL()" title="Mode layar penuh untuk presentasi"
                                style="background:#f8fafc; color:#334155; border:1px solid #cbd5e1; padding:7px 9px; border-radius:9px; font-size:11px; font-weight:800; cursor:pointer; display:inline-flex; align-items:center; gap:4px;">
                                <span class="material-symbols-outlined" style="font-size:15px;">fullscreen</span>
                            </button>
                            <button type="button" onclick="fitSemuaTitikPetaSebaranCBL()" title="Tampilkan semua titik"
                                style="background:#f8fafc; color:#334155; border:1px solid #cbd5e1; padding:7px 9px; border-radius:9px; font-size:11px; font-weight:800; cursor:pointer; display:inline-flex; align-items:center; gap:4px;">
                                <span class="material-symbols-outlined" style="font-size:15px;">fit_screen</span>
                            </button>
                            <button type="button" onclick="loadAndRenderPetaSebaranCBL(true)" title="Segarkan data peta"
                                style="background:#15803d; color:#ffffff; border:none; padding:7px 11px; border-radius:9px; font-size:11px; font-weight:800; cursor:pointer; display:inline-flex; align-items:center; gap:4px;">
                                <span class="material-symbols-outlined" style="font-size:15px;">refresh</span> Segarkan
                            </button>
                        </div>
                    </div>

                    <!-- Panel Kustomisasi Tampilan (Hidden by default, toggle via Atur Tampilan) -->
                    <div id="peta-sebaran-settings-drawer" class="hidden" style="background:#f8fafc; border:1.5px solid #cbd5e1; border-radius:12px; padding:12px; margin-bottom:12px;">
                        <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(220px, 1fr)); gap:12px;">
                            <div>
                                <div style="font-size:10.5px; font-weight:800; color:#475569; text-transform:uppercase; margin-bottom:6px;">Gaya Sebaran Pakan</div>
                                <div id="peta-shape-picker" style="display:grid; grid-template-columns:repeat(2, 1fr); gap:5px;">
                                    <button type="button" data-peta-shape="hex" onclick="setSpreadShapePetaCBL('hex')" style="padding:6px 8px; border-radius:8px; font-size:11px; font-weight:800; cursor:pointer; border:1px solid #cbd5e1; background:#ffffff; color:#0f172a;">⬡ Hexagon</button>
                                    <button type="button" data-peta-shape="heatmap" onclick="setSpreadShapePetaCBL('heatmap')" style="padding:6px 8px; border-radius:8px; font-size:11px; font-weight:700; cursor:pointer; border:1px solid #cbd5e1; background:#ffffff; color:#334155;">🔥 Heatmap Halus</button>
                                    <button type="button" data-peta-shape="dot" onclick="setSpreadShapePetaCBL('dot')" style="padding:6px 8px; border-radius:8px; font-size:11px; font-weight:700; cursor:pointer; border:1px solid #cbd5e1; background:#ffffff; color:#334155;">● Titik / Dot</button>
                                    <button type="button" data-peta-shape="pixel" onclick="setSpreadShapePetaCBL('pixel')" style="padding:6px 8px; border-radius:8px; font-size:11px; font-weight:700; cursor:pointer; border:1px solid #cbd5e1; background:#ffffff; color:#334155;">■ Kotak / Pixel</button>
                                </div>
                                <div style="margin-top:8px; display:flex; flex-direction:column; gap:5px;">
                                    <label style="display:flex; justify-content:space-between; align-items:center; font-size:10.5px; font-weight:700; color:#334155;">
                                        <span>Kepekatan Warna</span>
                                        <span id="peta-lbl-intensity" style="color:#15803d;">100%</span>
                                    </label>
                                    <input type="range" id="peta-rng-intensity" min="55" max="135" step="5" value="100" oninput="onSliderIntensityPetaCBL(this.value)" style="width:100%; accent-color:#15803d;">
                                    <label style="display:flex; justify-content:space-between; align-items:center; font-size:10.5px; font-weight:700; color:#334155;">
                                        <span>Radius Sebaran</span>
                                        <span id="peta-lbl-radius" style="color:#15803d;">100px</span>
                                    </label>
                                    <input type="range" id="peta-rng-radius" min="55" max="160" step="5" value="100" oninput="onSliderRadiusPetaCBL(this.value)" style="width:100%; accent-color:#15803d;">
                                </div>
                            </div>
                            <div>
                                <div style="font-size:10.5px; font-weight:800; color:#475569; text-transform:uppercase; margin-bottom:6px;">Tema Warna Peta (Basemap)</div>
                                <div id="peta-basemap-picker" style="display:grid; grid-template-columns:repeat(2, 1fr); gap:5px;">
                                    <button type="button" data-peta-basemap="editorial" onclick="setBasemapThemePetaCBL('editorial')" style="padding:6px 8px; border-radius:8px; font-size:11px; font-weight:800; cursor:pointer; border:1px solid #cbd5e1; background:#ffffff; color:#0f172a;">Editorial Krem</button>
                                    <button type="button" data-peta-basemap="light" onclick="setBasemapThemePetaCBL('light')" style="padding:6px 8px; border-radius:8px; font-size:11px; font-weight:700; cursor:pointer; border:1px solid #cbd5e1; background:#ffffff; color:#334155;">Terang Bersih</button>
                                    <button type="button" data-peta-basemap="dark" onclick="setBasemapThemePetaCBL('dark')" style="padding:6px 8px; border-radius:8px; font-size:11px; font-weight:700; cursor:pointer; border:1px solid #cbd5e1; background:#ffffff; color:#334155;">Gelap (Dark)</button>
                                    <button type="button" data-peta-basemap="satelit" onclick="setBasemapThemePetaCBL('satelit')" style="padding:6px 8px; border-radius:8px; font-size:11px; font-weight:700; cursor:pointer; border:1px solid #cbd5e1; background:#ffffff; color:#334155;">Satelit</button>
                                    <button type="button" data-peta-basemap="polos" onclick="setBasemapThemePetaCBL('polos')" style="grid-column:span 2; padding:6px 8px; border-radius:8px; font-size:11px; font-weight:700; cursor:pointer; border:1px solid #cbd5e1; background:#ffffff; color:#334155;">Polos (Fokus Batas Desa &amp; Pakan)</button>
                                </div>
                            </div>
                            <div>
                                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
                                    <span style="font-size:10.5px; font-weight:800; color:#475569; text-transform:uppercase;">Edit Warna Jenis Pakan</span>
                                    <button type="button" onclick="resetCustomFeedColorsPetaCBL()" style="background:none; border:none; color:#dc2626; font-size:10.5px; font-weight:800; cursor:pointer; text-decoration:underline;">Reset Default</button>
                                </div>
                                <div id="peta-feed-color-editor" style="display:grid; grid-template-columns:repeat(2, minmax(0, 1fr)); gap:5px; max-height:155px; overflow-y:auto; padding-right:2px;"></div>
                            </div>
                        </div>
                    </div>

                    <!-- Mode Peta + Filter Jenis Pakan + Toggle Stick & Nama Desa -->
                    <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; background:#f8fafc; border:1px solid #e2e8f0; border-radius:11px; padding:8px 10px; margin-bottom:12px;">
                        <div style="display:flex; align-items:center; gap:5px; flex-wrap:wrap;">
                            <button type="button" data-peta-mode="choropleth" onclick="setVisualModePetaSebaranCBL('choropleth')"
                                style="padding:6px 11px; border-radius:8px; font-size:11px; font-weight:800; border:none; background:#0f172a; color:#ffffff; cursor:pointer; display:inline-flex; align-items:center; gap:4px;">
                                <span class="material-symbols-outlined" style="font-size:14px;">hexagon</span> Sebaran Pakan
                            </button>
                            <button type="button" data-peta-mode="status" onclick="setVisualModePetaSebaranCBL('status')"
                                style="padding:6px 11px; border-radius:8px; font-size:11px; font-weight:700; border:1px solid #cbd5e1; background:#ffffff; color:#334155; cursor:pointer; display:inline-flex; align-items:center; gap:4px;">
                                <span class="material-symbols-outlined" style="font-size:14px;">pin_drop</span> Status Pelanggan
                            </button>
                            <button type="button" id="btn-peta-toggle-sticks" onclick="toggleSticksPetaSebaranCBL()"
                                style="padding:6px 10px; border-radius:8px; font-size:11px; font-weight:800; border:1px solid #bbf7d0; background:#f0fdf4; color:#15803d; cursor:pointer; display:inline-flex; align-items:center; gap:4px;">
                                <span class="material-symbols-outlined" style="font-size:14px;">label</span> Stick Nama: ON
                            </button>
                            <button type="button" id="btn-peta-toggle-desa-labels" onclick="toggleVillageLabelsPetaCBL()"
                                style="padding:6px 10px; border-radius:8px; font-size:11px; font-weight:700; border:1px solid #cbd5e1; background:#ffffff; color:#475569; cursor:pointer; display:inline-flex; align-items:center; gap:4px;">
                                <span class="material-symbols-outlined" style="font-size:14px;">signpost</span> Nama Desa: OFF
                            </button>
                        </div>
                        <div style="display:flex; align-items:center; gap:6px; flex:1; min-width:215px; max-width:340px;">
                            <span class="material-symbols-outlined" style="font-size:17px; color:#15803d;">inventory_2</span>
                            <select id="peta-sebaran-filter-pakan" onchange="onChangePakanFilterPetaSebaranCBL(this.value)"
                                style="width:100%; padding:6px 10px; font-size:11.5px; font-weight:700; border-radius:8px; border:1px solid #cbd5e1; background:#ffffff; color:#0f172a; cursor:pointer;">
                                <option value="ALL">Semua Jenis Pakan (Multi-Warna)</option>
                            </select>
                        </div>
                    </div>

                    <!-- KPI Ringkasan Peta -->
                    <div id="peta-sebaran-kpi-grid" style="display:grid; grid-template-columns:repeat(auto-fit, minmax(150px, 1fr)); gap:8px; margin-bottom:12px;"></div>

                    <!-- Filter Status Pelanggan & Cari Nama -->
                    <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap; margin-bottom:10px;">
                        <div id="peta-sebaran-chips" style="display:flex; gap:6px; flex-wrap:wrap;">
                            <button type="button" data-peta-chip="all" onclick="setStatusFilterPetaSebaranCBL('all')"
                                style="padding:5px 11px; border-radius:99px; font-size:11px; font-weight:800; border:1px solid #0f172a; background:#0f172a; color:#ffffff; cursor:pointer;">Semua Titik</button>
                            <button type="button" data-peta-chip="aktif" onclick="setStatusFilterPetaSebaranCBL('aktif')"
                                style="padding:5px 11px; border-radius:99px; font-size:11px; font-weight:700; border:1px solid #cbd5e1; background:#ffffff; color:#15803d; cursor:pointer; display:inline-flex; align-items:center; gap:5px;">
                                <span style="width:8px; height:8px; border-radius:50%; background:#16a34a; display:inline-block;"></span>Aktif Order
                            </button>
                            <button type="button" data-peta-chip="piutang_telat" onclick="setStatusFilterPetaSebaranCBL('piutang_telat')"
                                style="padding:5px 11px; border-radius:99px; font-size:11px; font-weight:700; border:1px solid #cbd5e1; background:#ffffff; color:#dc2626; cursor:pointer; display:inline-flex; align-items:center; gap:5px;">
                                <span style="width:8px; height:8px; border-radius:50%; background:#dc2626; display:inline-block;"></span>Piutang Jatuh Tempo
                            </button>
                            <button type="button" data-peta-chip="lama_order" onclick="setStatusFilterPetaSebaranCBL('lama_order')"
                                style="padding:5px 11px; border-radius:99px; font-size:11px; font-weight:700; border:1px solid #cbd5e1; background:#ffffff; color:#b45309; cursor:pointer; display:inline-flex; align-items:center; gap:5px;">
                                <span style="width:8px; height:8px; border-radius:50%; background:#d97706; display:inline-block;"></span>&gt;14 Hr Belum Order
                            </button>
                        </div>
                        <div style="display:flex; align-items:center; gap:6px; min-width:210px; flex:1; max-width:300px;">
                            <input type="text" id="peta-sebaran-search" placeholder="Cari peternak / desa / kecamatan..."
                                oninput="onSearchPetaSebaranCBL(this.value)"
                                style="width:100%; padding:7px 11px; font-size:11.5px; border-radius:9px; border:1px solid #cbd5e1; background:#f8fafc;">
                        </div>
                    </div>

                    <!-- Kanvas Peta Leaflet + Floating Region Hover Tooltip + Fullscreen Exit Bar -->
                    <div id="cbl-peta-map-stage-wrap" class="cbl-map-theme-editorial" style="position:relative; width:100%; height:520px; border-radius:12px; border:1px solid #cbd5e1; overflow:hidden; background:#f4f1ea;">
                        <div id="cbl-peta-sebaran-canvas" style="width:100%; height:100%; position:relative; z-index:1;"></div>
                        <div id="cbl-peta-fs-bar" class="hidden" style="position:absolute; top:12px; left:54px; z-index:880; display:flex; align-items:center; gap:6px; background:rgba(15,23,42,0.92); color:#ffffff; padding:6px 10px; border-radius:10px; box-shadow:0 10px 26px rgba(15,23,42,0.32);">
                            <span style="font-size:11.5px; font-weight:800;">Mode Presentasi PT CBL</span>
                            <button type="button" onclick="bukaModalExportPresentasiPetaCBL()" style="background:#15803d; color:#fff; border:none; border-radius:7px; padding:4px 8px; font-size:10.5px; font-weight:800; cursor:pointer;">Cetak / PNG</button>
                            <button type="button" onclick="toggleFullscreenPetaSebaranCBL()" style="background:#ffffff; color:#0f172a; border:none; border-radius:7px; padding:4px 8px; font-size:10.5px; font-weight:800; cursor:pointer;">✕ Keluar</button>
                        </div>
                        <div id="cbl-peta-region-hover-tooltip" class="hidden"
                            style="position:absolute; top:12px; right:12px; z-index:850; width:255px; max-width:calc(100% - 24px); background:rgba(255,255,255,0.96); backdrop-filter:blur(8px); -webkit-backdrop-filter:blur(8px); border:1px solid #cbd5e1; border-radius:12px; padding:11px 12px; box-shadow:0 14px 32px rgba(15,23,42,0.18); font-size:11.5px; color:#0f172a; pointer-events:none;"></div>
                    </div>

                    <!-- Legenda Dinamis Multi-Pilih Jenis Pakan -->
                    <div id="peta-sebaran-dynamic-legend" style="margin-top:10px;"></div>

                    <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-top:8px; font-size:10.5px; color:#64748b;">
                        <span>Arahkan mouse ke batas desa resmi untuk rincian serapan • Klik beberapa chip pakan di legenda untuk membandingkan sebaran</span>
                        <span id="peta-sebaran-status-note"></span>
                    </div>
                </div>

                <!-- Tabel Interaktif: Tab Daftar Kandang & Tab Ranking Per Desa -->
                <div style="background:#ffffff; border:1px solid #e2e8f0; border-radius:14px; padding:14px; box-shadow:0 2px 8px rgba(15,23,42,0.03);">
                    <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:10px;">
                        <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                            <button type="button" data-peta-table-tab="kandang" onclick="setTableTabPetaSebaranCBL('kandang')"
                                style="padding:6px 11px; border-radius:8px; font-size:11.5px; font-weight:800; border:none; background:#0f172a; color:#ffffff; cursor:pointer;">Daftar Titik Kandang</button>
                            <button type="button" data-peta-table-tab="desa" onclick="setTableTabPetaSebaranCBL('desa')"
                                style="padding:6px 11px; border-radius:8px; font-size:11.5px; font-weight:700; border:1px solid #cbd5e1; background:#ffffff; color:#334155; cursor:pointer;">Ranking Per Desa</button>
                        </div>
                        <select id="peta-sebaran-sort" onchange="onSortPetaSebaranCBL(this.value)"
                            style="width:auto; padding:5px 9px; font-size:11px; font-weight:700; border-radius:8px; border:1px solid #cbd5e1; background:#f8fafc;">
                            <option value="kg">Urut: Tonase Tertinggi</option>
                            <option value="piutang">Urut: Piutang Jatuh Tempo</option>
                            <option value="jarak">Urut: Jarak Terdekat</option>
                            <option value="idle">Urut: Terlama Belum Order</option>
                        </select>
                    </div>
                    <div id="peta-table-kandang-wrap" style="overflow-x:auto;">
                        <table style="width:100%; border-collapse:collapse; font-size:11.5px;">
                            <thead>
                                <tr style="background:#f8fafc; border-bottom:1.5px solid #e2e8f0; color:#475569; text-align:left;">
                                    <th style="padding:8px;">Konsumen &amp; Desa</th>
                                    <th style="padding:8px;">Rute Gudang</th>
                                    <th style="padding:8px; text-align:right;">Volume Pakan</th>
                                    <th style="padding:8px;">Dominasi Jenis Pakan</th>
                                    <th style="padding:8px;">Order Terakhir</th>
                                    <th style="padding:8px; text-align:right;">Status Piutang</th>
                                </tr>
                            </thead>
                            <tbody id="peta-sebaran-tbody"></tbody>
                        </table>
                    </div>
                    <div id="peta-table-desa-wrap" class="hidden" style="overflow-x:auto;">
                        <table style="width:100%; border-collapse:collapse; font-size:11.5px;">
                            <thead>
                                <tr style="background:#f8fafc; border-bottom:1.5px solid #e2e8f0; color:#475569; text-align:left;">
                                    <th style="padding:8px;">Desa &amp; Kecamatan</th>
                                    <th style="padding:8px; text-align:center;">Kandang Aktif</th>
                                    <th style="padding:8px; text-align:right;">Total Serapan</th>
                                    <th style="padding:8px;">Pakan Dominan &amp; Komposisi</th>
                                    <th style="padding:8px; text-align:right;">Piutang Jatuh Tempo</th>
                                </tr>
                            </thead>
                            <tbody id="peta-sebaran-desa-tbody"></tbody>
                        </table>
                    </div>
                    <div id="peta-sebaran-unmapped-box" style="margin-top:12px;"></div>
                </div>
            `;
            pageAnalytics.appendChild(view);
        }
    }

    function getPiutangIndexMapCBL() {
        let src = (typeof dataPiutangLokal !== 'undefined' && dataPiutangLokal && Object.keys(dataPiutangLokal).length > 0)
            ? dataPiutangLokal
            : null;
        if (!src) {
            try { src = JSON.parse(localStorage.getItem('piutang_ptcbl_cache') || '{}'); } catch (e) { src = {}; }
        }
        let out = {};
        Object.entries(src || {}).forEach(([rawKey, val]) => {
            if (!val) return;
            let baseName = String(rawKey || '').split('-')[0].trim().toLowerCase();
            if (!baseName) return;
            if (!out[baseName]) out[baseName] = { sisa: 0, telat: 0, sehat: 0 };
            out[baseName].sisa += Number(val.total_sisa || val.totalSisa || 0);
            out[baseName].telat += Number(val.total_telat || val.totalTelat || val.aging?.total_telat || 0);
            out[baseName].sehat += Number(val.total_sehat || val.totalSehat || 0);
        });
        return out;
    }

    function computePeriodStartDate(period) {
        let now = new Date();
        let pad = n => String(n).padStart(2, '0');
        if (period === 'bulan_ini') return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-01`;
        if (period === '90_hari') {
            let d = new Date(now.getTime() - 90 * 86400000);
            return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
        }
        if (period === 'tahun_ini') return `${now.getFullYear()}-01-01`;
        let d30 = new Date(now.getTime() - 30 * 86400000);
        return `${d30.getFullYear()}-${pad(d30.getMonth() + 1)}-${pad(d30.getDate())}`;
    }

    function initLeafletInstanceIfNeeded() {
        let st = window._petaSebaranState;
        let canvas = document.getElementById('cbl-peta-sebaran-canvas');
        if (!canvas || typeof L === 'undefined') return null;

        if (!st.map) {
            st.map = L.map(canvas, { zoomControl: true }).setView([GUDANG_LAT, GUDANG_LNG], 12);

            // Basemap OpenStreetMap (crossOrigin anonymous untuk export PNG HD) & Esri Satellite
            st.tileLayerOsm = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
                maxZoom: 19,
                crossOrigin: 'anonymous',
                attribution: '&copy; OpenStreetMap contributors'
            });
            st.tileLayerSatelit = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
                maxZoom: 19,
                crossOrigin: 'anonymous',
                attribution: '&copy; Esri Satellite'
            });

            // Lingkaran radius 5 Km & 15 Km dari Gudang CBL
            L.circle([GUDANG_LAT, GUDANG_LNG], {
                radius: 5000,
                color: '#78716c',
                weight: 1,
                dashArray: '5,6',
                fillOpacity: 0,
                interactive: false
            }).addTo(st.map);
            L.circle([GUDANG_LAT, GUDANG_LNG], {
                radius: 15000,
                color: '#a8a29e',
                weight: 1,
                dashArray: '4,6',
                fillOpacity: 0,
                interactive: false
            }).addTo(st.map);

            // Pin Pusat Gudang CBL
            let gudangIcon = L.divIcon({
                className: 'cbl-gudang-pin',
                html: `<div style="width:32px; height:24px; border-radius:7px; background:#0f172a; color:#ffffff; border:2px solid #ffffff; box-shadow:0 5px 14px rgba(15,23,42,0.35); display:flex; align-items:center; justify-content:center; font-size:10px; font-weight:900; letter-spacing:0.3px;">CBL</div>`,
                iconSize: [32, 24],
                iconAnchor: [16, 12]
            });
            L.marker([GUDANG_LAT, GUDANG_LNG], { icon: gudangIcon, zIndexOffset: 1000 })
                .addTo(st.map)
                .bindPopup(`<div style="font-weight:800; color:#0f172a; font-size:13px;">Gudang Pusat PT CBL</div><div style="font-size:11px; color:#64748b;">Titik pusat keberangkatan armada pakan</div>`, { className: 'cbl-leaflet-popup' });

            st.regionLayer = L.layerGroup().addTo(st.map);
            st.villageLabelsLayer = L.layerGroup().addTo(st.map);
            st.markersLayer = L.layerGroup().addTo(st.map);
            ensureChoroplethCanvasOverlay(st.map);
            applyBasemapThemeVisualPetaCBL();
        } else {
            ensureChoroplethCanvasOverlay(st.map);
            applyBasemapThemeVisualPetaCBL();
        }
        setTimeout(() => {
            st.map?.invalidateSize();
            drawChoroplethHexCanvas();
        }, 80);
        return st.map;
    }

    // Convex hull sederhana + padding ringan agar setiap kecamatan punya zona batas wilayah halus yang bisa di-hover
    function buildPaddedRegionPolygon(points) {
        if (!points || points.length === 0) return null;
        if (points.length === 1) {
            let [la, ln] = points[0];
            let pad = 0.008;
            return [[la - pad, ln - pad], [la - pad, ln + pad], [la + pad, ln + pad], [la + pad, ln - pad]];
        }
        if (points.length === 2) {
            let laMin = Math.min(points[0][0], points[1][0]) - 0.006;
            let laMax = Math.max(points[0][0], points[1][0]) + 0.006;
            let lnMin = Math.min(points[0][1], points[1][1]) - 0.006;
            let lnMax = Math.max(points[0][1], points[1][1]) + 0.006;
            return [[laMin, lnMin], [laMin, lnMax], [laMax, lnMax], [laMax, lnMin]];
        }
        let pts = points.map(p => ({ x: p[1], y: p[0] })).sort((a, b) => a.x === b.x ? a.y - b.y : a.x - b.x);
        const cross = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
        let lower = [];
        for (let p of pts) {
            while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
            lower.push(p);
        }
        let upper = [];
        for (let i = pts.length - 1; i >= 0; i--) {
            let p = pts[i];
            while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
            upper.push(p);
        }
        upper.pop();
        lower.pop();
        let hull = lower.concat(upper);
        let cx = hull.reduce((s, p) => s + p.x, 0) / hull.length;
        let cy = hull.reduce((s, p) => s + p.y, 0) / hull.length;
        // Expand sedikit keluar agar memeluk titik-titik kandang dengan lega
        return hull.map(p => {
            let dx = p.x - cx, dy = p.y - cy;
            let len = Math.hypot(dx, dy) || 0.001;
            let pad = 0.0055;
            return [p.y + (dy / len) * pad, p.x + (dx / len) * pad];
        });
    }

    function showRegionHoverTooltip(reg) {
        let tt = document.getElementById('cbl-peta-region-hover-tooltip');
        if (!tt) return;
        if (!reg) {
            tt.classList.add('hidden');
            return;
        }
        let st = window._petaSebaranState;
        let nf = new Intl.NumberFormat('id-ID');
        let sortedFeeds = Object.entries(reg.feedTot || {}).sort((a, b) => b[1] - a[1]);
        let feedsHtml = sortedFeeds.length > 0
            ? sortedFeeds.slice(0, 6).map(([fid, kg]) => {
                let pct = reg.totalKg > 0 ? Math.round((kg / reg.totalKg) * 100) : 0;
                let col = st.feedColorMap[fid] || '#15803d';
                let isHl = st.pakanFilter === fid;
                return `<div style="display:flex; justify-content:space-between; align-items:center; gap:6px; padding:${isHl ? '2px 5px' : '1px 0'}; border-radius:5px; background:${isHl ? '#f1f5f9' : 'transparent'}; font-weight:${isHl ? '800' : '600'};">
                    <span style="display:inline-flex; align-items:center; gap:5px; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">
                        <span style="width:8px; height:8px; border-radius:2px; background:${col}; flex-shrink:0;"></span>${fid}
                    </span>
                    <span class="cbl-stat-val" style="white-space:nowrap;"><b>${nf.format(Math.round(kg))} Kg</b> <span style="color:#64748b;">(${pct}%)</span></span>
                </div>`;
            }).join('')
            : `<div style="color:#94a3b8; font-style:italic;">Belum ada pengambilan di periode ini</div>`;

        let custNames = (reg.customers || []).slice(0, 8).map(c => c.nama).join(', ');
        let moreCnt = (reg.customers || []).length > 8 ? ` +${reg.customers.length - 8} lainnya` : '';
        let subWilayah = reg.kec ? `<div style="font-size:10px; font-weight:700; color:#64748b; margin-top:1px;">Kec. ${reg.kec}${reg.kab ? ` • ${reg.kab}` : ''}</div>` : '';
        let custFooterHtml = (reg.customers || []).length > 0
            ? `<b style="color:#0f172a;">Konsumen (${reg.customers.length}):</b> ${custNames}${moreCnt}`
            : `<span style="color:#64748b; font-style:italic;">Belum ada pelanggan CBL di periode ini — area potensi ekspansi.</span>`;

        tt.innerHTML = `
            <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:6px; padding-bottom:6px; margin-bottom:6px; border-bottom:1px solid #e2e8f0;">
                <div>
                    <div style="font-size:12.5px; font-weight:800; color:#0f172a;">${reg.name}</div>
                    ${subWilayah}
                </div>
                <span class="cbl-stat-val" style="font-size:12.5px; font-weight:800; color:${reg.totalKg > 0 ? '#15803d' : '#94a3b8'}; white-space:nowrap;">${reg.totalKg > 0 ? fmtTonShort(reg.totalKg) : '0 Kg'}</span>
            </div>
            <div style="display:flex; flex-direction:column; gap:2px; margin-bottom:7px;">${feedsHtml}</div>
            <div style="padding-top:6px; border-top:1px dashed #e2e8f0; font-size:10.5px; color:#475569; line-height:1.4;">
                ${custFooterHtml}
            </div>
        `;
        tt.classList.remove('hidden');
    }

    async function loadAndRenderPetaSebaranCBL(force = false) {
        ensurePetaSebaranAnalyticsUI();
        let st = window._petaSebaranState;
        let selP = document.getElementById('peta-sebaran-periode');
        if (selP) st.period = selP.value || '30_hari';

        let noteEl = document.getElementById('peta-sebaran-status-note');
        if (noteEl) noteEl.innerHTML = 'Memuat data titik kandang & choropleth pakan...';

        initLeafletInstanceIfNeeded();

        try {
            if (typeof loadMasterDataTrip === 'function' && (force || !window.tripState?.cachedRelasiMap || Object.keys(window.tripState.cachedRelasiMap).length === 0)) {
                await loadMasterDataTrip();
            }

            let startPeriod = computePeriodStartDate(st.period);
            let now = new Date();
            let pad = n => String(n).padStart(2, '0');
            let d180 = new Date(now.getTime() - 180 * 86400000);
            let fetchStart = startPeriod < `${d180.getFullYear()}-${pad(d180.getMonth() + 1)}-${pad(d180.getDate())}`
                ? startPeriod
                : `${d180.getFullYear()}-${pad(d180.getMonth() + 1)}-${pad(d180.getDate())}`;

            let headers = { 'apikey': SUPA_ANON_KEY, 'Authorization': `Bearer ${SUPA_ANON_KEY}` };
            let fetchAllFn = typeof fetchSupabaseAll === 'function'
                ? fetchSupabaseAll
                : (u => fetch(u, { headers }).then(r => r.ok ? r.json() : []));

            let [txRows, tripGpsRows] = await Promise.all([
                fetchAllFn(`${SUPA_URL}/rest/v1/transaksi_pakan?tanggal=gte.${fetchStart}&pakan=neq.Ongkir%20Pengiriman&select=tanggal,status,cabang,relasi,pakan,qty,catatan&order=tanggal.desc`),
                fetch(`${SUPA_URL}/rest/v1/trip_pengiriman?status_trip=eq.SELESAI&lat_end=not.is.null&select=id,tanggal,lat_end,lng_end,manifest_items,catatan&order=id.desc&limit=500`, { headers })
                    .then(r => r.ok ? r.json() : []).catch(() => []),
                ensureDesaGeoJsonLoadedCBL()
            ]);

            let fallbackTripCoords = {};
            (Array.isArray(tripGpsRows) ? tripGpsRows : []).forEach(tr => {
                let la = parseFloat(tr.lat_end), ln = parseFloat(tr.lng_end);
                if (!la || !ln) return;
                let mArr = typeof parseManifestSafe === 'function' ? parseManifestSafe(tr) : (Array.isArray(tr.manifest_items) ? tr.manifest_items : []);
                let rName = mArr[0]?.relasi || '';
                let rKey = String(rName || '').trim().toLowerCase();
                if (rKey && !fallbackTripCoords[rKey]) fallbackTripCoords[rKey] = { lat: la, lng: ln, nama: rName };
            });

            let txStatsByKey = {};
            (Array.isArray(txRows) ? txRows : []).forEach(row => {
                if (isInternalOrMutasiRow(row.relasi, row.catatan, row.status, row.cabang)) return;
                let rName = String(row.relasi || '').trim();
                let key = rName.toLowerCase();
                let qty = parseFloat(row.qty) || 0;
                if (qty <= 0) return;

                if (!txStatsByKey[key]) {
                    txStatsByKey[key] = { nama: rName, totalKg: 0, datesSet: new Set(), pakanMap: {}, lastOrderDate: '' };
                }
                let rec = txStatsByKey[key];
                if (row.tanggal && (!rec.lastOrderDate || row.tanggal > rec.lastOrderDate)) rec.lastOrderDate = row.tanggal;
                if (row.tanggal >= startPeriod) {
                    rec.totalKg += qty;
                    rec.datesSet.add(row.tanggal);
                    let pk = String(row.pakan || 'Pakan').trim();
                    rec.pakanMap[pk] = (rec.pakanMap[pk] || 0) + qty;
                }
            });

            let piutangMap = getPiutangIndexMapCBL();
            let relMap = window.tripState?.cachedRelasiMap || {};
            let allKeys = new Set([
                ...Object.values(relMap).map(r => String(r?.nama || '').trim().toLowerCase()).filter(Boolean),
                ...Object.keys(fallbackTripCoords),
                ...Object.keys(txStatsByKey)
            ]);

            let mappedItems = [];
            let unmappedActive = [];
            let feedGlobalAgg = {};
            let todayMs = new Date(now.toISOString().slice(0, 10) + 'T00:00:00').getTime();

            allKeys.forEach(key => {
                let relObj = window.tripState?.cachedRelasiLowerMap?.[key] || fallbackTripCoords[key] || null;
                let txObj = txStatsByKey[key] || null;
                let displayNama = relObj?.nama || txObj?.nama || key;
                if (INTERNAL_ENTITIES.has(key)) return;

                let lat = parseFloat(relObj?.lat || fallbackTripCoords[key]?.lat || 0);
                let lng = parseFloat(relObj?.lng || fallbackTripCoords[key]?.lng || 0);
                let totalKg = Math.round(txObj?.totalKg || 0);
                let orderCount = txObj ? txObj.datesSet.size : 0;
                let lastDate = txObj?.lastOrderDate || '';
                let daysIdle = lastDate ? Math.max(0, Math.round((todayMs - new Date(lastDate + 'T00:00:00').getTime()) / 86400000)) : null;

                let ptg = piutangMap[key] || { sisa: 0, telat: 0, sehat: 0 };
                let pakanMapClean = {};
                Object.entries(txObj?.pakanMap || {}).forEach(([pName, pKg]) => {
                    let rounded = Math.round(pKg);
                    if (rounded > 0) pakanMapClean[pName] = rounded;
                });
                let pakanSorted = Object.entries(pakanMapClean).sort((a, b) => b[1] - a[1]).map(([pName, pKg]) => ({ pakan: pName, kg: pKg }));
                let pakanTop = pakanSorted.slice(0, 4);
                let dominantPakan = pakanSorted[0]?.pakan || '';
                let dominantKg = pakanSorted[0]?.kg || 0;

                if (!lat || !lng) {
                    if (totalKg > 0 || ptg.telat > 0) {
                        unmappedActive.push({ nama: displayNama, totalKg, orderCount, piutangTelat: ptg.telat, pakanMap: pakanMapClean });
                    }
                    return;
                }

                pakanSorted.forEach(p => {
                    if (!feedGlobalAgg[p.pakan]) feedGlobalAgg[p.pakan] = { pakan: p.pakan, totalKg: 0, count: 0, dominantCount: 0 };
                    feedGlobalAgg[p.pakan].totalKg += p.kg;
                    feedGlobalAgg[p.pakan].count += 1;
                });
                if (dominantPakan && feedGlobalAgg[dominantPakan]) feedGlobalAgg[dominantPakan].dominantCount += 1;

                let regGps = typeof window.getGpsVerifiedInfoCBL === 'function' ? window.getGpsVerifiedInfoCBL(displayNama) : null;
                let estRute = typeof window.estimasiJarakDanMenitDariGudangCBL === 'function'
                    ? window.estimasiJarakDanMenitDariGudangCBL(lat, lng, displayNama)
                    : { jarakKm: 0, estMenit: 0, verified: false };
                let alamatFull = regGps?.address || relObj?.alamat || '';
                let desaMatch = findDesaByLatLngCBL(lat, lng);
                let wilayah = desaMatch
                    ? `Desa ${desaMatch.desa}, Kec. ${desaMatch.kec}`
                    : extractWilayahName(alamatFull, lat, lng);

                let statusPin = 'pasif';
                if (ptg.telat > 100) statusPin = 'piutang_telat';
                else if (daysIdle !== null && daysIdle > 14) statusPin = 'lama_order';
                else if (totalKg > 0 || (daysIdle !== null && daysIdle <= 14)) statusPin = 'aktif';

                mappedItems.push({
                    key,
                    nama: displayNama,
                    lat,
                    lng,
                    verified: !!(regGps && regGps.verified),
                    alamat: alamatFull,
                    wilayah,
                    desaId: desaMatch?.id || '',
                    desaName: desaMatch?.desa || '',
                    kecName: desaMatch?.kec || '',
                    kabName: desaMatch?.kab || '',
                    postcode: regGps?.postcode || '',
                    wa: relObj?.wa || relObj?.hp || relObj?.no_hp || relObj?.telepon || '',
                    jarakKm: estRute.jarakKm || 0,
                    estMenit: estRute.estMenit || 0,
                    totalKg,
                    orderCount,
                    lastDate,
                    daysIdle,
                    pakanMap: pakanMapClean,
                    pakanTop,
                    dominantPakan,
                    dominantKg,
                    piutangSisa: Math.round(ptg.sisa || 0),
                    piutangTelat: Math.round(ptg.telat || 0),
                    statusPin
                });
            });

            let catalog = Object.values(feedGlobalAgg).sort((a, b) => b.totalKg - a.totalKg);
            let colorMap = {};
            let fbIdx = 0;
            catalog.forEach(f => {
                f.color = resolveFeedColor(f.pakan, fbIdx);
                if (!CUSTOM_FEED_COLORS[f.pakan.toLowerCase()]) fbIdx++;
                colorMap[f.pakan] = f.color;
            });

            st.feedCatalog = catalog;
            st.feedColorMap = colorMap;
            st.selectedFeeds = (st.selectedFeeds || []).filter(f => !!colorMap[f]);
            st.pakanFilter = st.selectedFeeds.length === 1 ? st.selectedFeeds[0] : 'ALL';

            let selPakan = document.getElementById('peta-sebaran-filter-pakan');
            if (selPakan) {
                let nf = new Intl.NumberFormat('id-ID');
                selPakan.innerHTML = `<option value="ALL">Semua Jenis Pakan (${catalog.length} Jenis · Multi-Warna)</option>` +
                    catalog.map(f => `<option value="${f.pakan.replace(/"/g, '&quot;')}" ${st.pakanFilter === f.pakan ? 'selected' : ''}>${f.pakan} (${nf.format(f.totalKg)} Kg • ${f.count} Titik)</option>`).join('');
            }

            st.items = mappedItems;
            st.unmappedActive = unmappedActive.sort((a, b) => b.totalKg - a.totalKg);
            renderFeedColorEditorPetaCBL();
            syncPetaSettingsDrawerUI();
            renderPetaSebaranVisualCBL(true);
        } catch (err) {
            console.error('Gagal memuat Peta Sebaran:', err);
            if (noteEl) noteEl.innerText = 'Gagal memuat sebagian data peta';
        }
    }

    function getFeatureVisualCenter(geom) {
        if (!geom || !geom.coordinates) return null;
        let ring = null;
        if (geom.type === 'Polygon') {
            ring = geom.coordinates[0];
        } else if (geom.type === 'MultiPolygon') {
            let bestLen = -1;
            geom.coordinates.forEach(poly => {
                if (poly[0] && poly[0].length > bestLen) { bestLen = poly[0].length; ring = poly[0]; }
            });
        }
        if (!ring || ring.length === 0) return null;
        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
        let sx = 0, sy = 0;
        for (let i = 0; i < ring.length; i++) {
            let x = ring[i][0], y = ring[i][1];
            if (x < minX) minX = x; if (x > maxX) maxX = x;
            if (y < minY) minY = y; if (y > maxY) maxY = y;
            sx += x; sy += y;
        }
        // Kombinasi centroid & bbox center agar tetap jatuh rapi di tengah poligon
        let lat = ((minY + maxY) / 2 * 0.55) + ((sy / ring.length) * 0.45);
        let lng = ((minX + maxX) / 2 * 0.55) + ((sx / ring.length) * 0.45);
        return [lat, lng];
    }

    function applyBasemapThemeVisualPetaCBL() {
        let st = window._petaSebaranState;
        if (!st.map) return;
        let mode = st.basemapMode || 'editorial';
        let wrap = document.getElementById('cbl-peta-map-stage-wrap');
        if (wrap) {
            wrap.classList.remove('cbl-map-theme-editorial', 'cbl-map-theme-light', 'cbl-map-theme-dark', 'cbl-map-theme-satelit', 'cbl-map-theme-polos');
            wrap.classList.add('cbl-map-theme-' + mode);
            const bgByMode = { editorial: '#f4f1ea', light: '#f8fafc', dark: '#0f172a', satelit: '#1e293b', polos: '#faf9f6' };
            wrap.style.background = bgByMode[mode] || '#f4f1ea';
        }
        if (st.tileLayerOsm && st.map.hasLayer(st.tileLayerOsm)) st.map.removeLayer(st.tileLayerOsm);
        if (st.tileLayerSatelit && st.map.hasLayer(st.tileLayerSatelit)) st.map.removeLayer(st.tileLayerSatelit);
        if (mode === 'satelit') {
            st.tileLayerSatelit?.addTo(st.map);
        } else if (mode !== 'polos') {
            st.tileLayerOsm?.addTo(st.map);
        }
    }

    function renderFeedColorEditorPetaCBL() {
        let st = window._petaSebaranState;
        let box = document.getElementById('peta-feed-color-editor');
        if (!box) return;
        let catalog = st.feedCatalog || [];
        if (catalog.length === 0) {
            box.innerHTML = `<div style="grid-column:span 2; font-size:11px; color:#94a3b8;">Belum ada data jenis pakan.</div>`;
            return;
        }
        box.innerHTML = catalog.map(f => {
            let safePk = f.pakan.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
            let col = st.feedColorMap[f.pakan] || f.color || '#15803d';
            return `
                <label style="display:flex; align-items:center; gap:6px; background:#ffffff; border:1px solid #e2e8f0; border-radius:8px; padding:4px 7px; cursor:pointer; min-width:0;">
                    <input type="color" value="${col}" onchange="onChangeCustomFeedColorPetaCBL('${safePk}', this.value)"
                        style="width:20px; height:20px; border:none; padding:0; background:none; cursor:pointer; flex-shrink:0;">
                    <span style="font-size:10.5px; font-weight:700; color:#0f172a; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;" title="${f.pakan}">${f.pakan}</span>
                </label>
            `;
        }).join('');
    }

    function syncPetaSettingsDrawerUI() {
        let st = window._petaSebaranState;
        document.querySelectorAll('[data-peta-shape]').forEach(btn => {
            let act = btn.getAttribute('data-peta-shape') === (st.spreadShape || 'hex');
            btn.style.background = act ? '#0f172a' : '#ffffff';
            btn.style.color = act ? '#ffffff' : '#334155';
            btn.style.borderColor = act ? '#0f172a' : '#cbd5e1';
            btn.style.fontWeight = act ? '800' : '700';
        });
        document.querySelectorAll('[data-peta-basemap]').forEach(btn => {
            let act = btn.getAttribute('data-peta-basemap') === (st.basemapMode || 'editorial');
            btn.style.background = act ? '#15803d' : '#ffffff';
            btn.style.color = act ? '#ffffff' : '#334155';
            btn.style.borderColor = act ? '#15803d' : '#cbd5e1';
            btn.style.fontWeight = act ? '800' : '700';
        });
        let rInt = document.getElementById('peta-rng-intensity');
        let lInt = document.getElementById('peta-lbl-intensity');
        if (rInt) rInt.value = st.colorIntensity || 100;
        if (lInt) lInt.textContent = (st.colorIntensity || 100) + '%';
        let rRad = document.getElementById('peta-rng-radius');
        let lRad = document.getElementById('peta-lbl-radius');
        if (rRad) rRad.value = st.spreadRadius || 100;
        if (lRad) lRad.textContent = (st.spreadRadius || 100) + 'px';

        let btnSticks = document.getElementById('btn-peta-toggle-sticks');
        if (btnSticks) {
            btnSticks.style.background = st.showSticks ? '#f0fdf4' : '#ffffff';
            btnSticks.style.color = st.showSticks ? '#15803d' : '#475569';
            btnSticks.style.borderColor = st.showSticks ? '#bbf7d0' : '#cbd5e1';
            btnSticks.innerHTML = `<span class="material-symbols-outlined" style="font-size:14px;">label</span> Stick Nama: ${st.showSticks ? 'ON' : 'OFF'}`;
        }
        let btnDesa = document.getElementById('btn-peta-toggle-desa-labels');
        if (btnDesa) {
            btnDesa.style.background = st.showVillageLabels ? '#f0fdf4' : '#ffffff';
            btnDesa.style.color = st.showVillageLabels ? '#15803d' : '#475569';
            btnDesa.style.borderColor = st.showVillageLabels ? '#bbf7d0' : '#cbd5e1';
            btnDesa.innerHTML = `<span class="material-symbols-outlined" style="font-size:14px;">signpost</span> Nama Desa: ${st.showVillageLabels ? 'ON' : 'OFF'}`;
        }
    }

    function renderDynamicLegendPetaSebaran() {
        let st = window._petaSebaranState;
        let box = document.getElementById('peta-sebaran-dynamic-legend');
        if (!box) return;
        let nf = new Intl.NumberFormat('id-ID');
        let catalog = st.feedCatalog || [];
        let selFeeds = Array.isArray(st.selectedFeeds) ? st.selectedFeeds : [];
        let selSet = new Set(selFeeds);

        if (st.visualMode === 'status' && selFeeds.length === 0) {
            box.innerHTML = '';
            return;
        }
        if (catalog.length === 0) {
            box.innerHTML = '';
            return;
        }

        let totalAllFeedKg = Math.max(1, catalog.reduce((s, f) => s + f.totalKg, 0));
        let scaleNoteHtml = '';
        if (selFeeds.length === 1) {
            let singleName = selFeeds[0];
            let col = st.feedColorMap[singleName] || '#15803d';
            let rgb = hexToRgb(col);
            let stops = [0.22, 0.48, 0.74, 1.0].map(t => {
                let b = blendRgb([244, 241, 234], rgb, t);
                return `rgb(${b[0]},${b[1]},${b[2]})`;
            });
            scaleNoteHtml = `
                <div style="display:inline-flex; align-items:center; gap:6px; font-size:10.5px; color:#475569;">
                    <span>Sedikit</span>
                    ${stops.map((c, idx) => `<span style="display:inline-block; width:${7 + idx * 3}px; height:${7 + idx * 3}px; border-radius:2px; background:${c};"></span>`).join('')}
                    <b style="color:#0f172a;">Padat (${singleName})</b>
                </div>
            `;
        }

        let chipsHtml = catalog.map(f => {
            let isSelected = selSet.has(f.pakan);
            let isDimmed = selFeeds.length > 0 && !isSelected;
            let pct = Math.round((f.totalKg / totalAllFeedKg) * 100);
            let col = st.feedColorMap[f.pakan] || f.color;
            let safePk = f.pakan.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
            return `
                <button type="button" onclick="toggleQuickFeedFilterPetaCBL('${safePk}')"
                    title="Klik untuk pilih / bandingkan ${f.pakan} (bisa pilih lebih dari 1)"
                    style="display:inline-flex; align-items:center; gap:6px; padding:5px 10px; border-radius:99px; border:1.5px solid ${isSelected ? col : '#e2e8f0'}; background:${isSelected ? '#ffffff' : (isDimmed ? '#f8fafc' : '#ffffff')}; color:#0f172a; opacity:${isDimmed ? '0.48' : '1'}; font-size:10.5px; font-weight:${isSelected ? '800' : '700'}; cursor:pointer; box-shadow:${isSelected ? `0 0 0 2px ${col}33` : 'none'}; transition:all 0.14s ease;">
                    <span style="width:11px; height:11px; border-radius:3px; background:${col}; flex-shrink:0; display:inline-flex; align-items:center; justify-content:center; color:#fff; font-size:8px; font-weight:900;">${isSelected ? '✓' : ''}</span>
                    <span>${f.pakan}</span>
                    <span style="color:#64748b; font-weight:700;">${nf.format(f.totalKg)} Kg (${pct}%)</span>
                </button>
            `;
        }).join('');

        let titleTxt = selFeeds.length === 0
            ? 'Legenda Multi-Pakan (klik 1 pakan untuk gradasi, atau klik beberapa pakan untuk membandingkan):'
            : (selFeeds.length === 1
                ? `Mode Gradasi Pekat–Pudar: ${selFeeds[0]} (klik pakan lain untuk bandingkan)`
                : `Mode Komparasi ${selFeeds.length} Jenis Pakan: ${selFeeds.join(' vs ')}`);

        box.innerHTML = `
            <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px; padding:9px 11px;">
                <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap; margin-bottom:6px;">
                    <span style="font-size:10.5px; font-weight:800; color:#334155;">${titleTxt}</span>
                    <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
                        ${scaleNoteHtml}
                        ${selFeeds.length > 0 ? `<button type="button" onclick="clearSelectedFeedsPetaCBL()" style="background:none; border:none; color:#1d4ed8; font-size:10.5px; font-weight:800; cursor:pointer; text-decoration:underline;">Tampilkan Semua Pakan</button>` : ''}
                    </div>
                </div>
                <div style="display:flex; flex-wrap:wrap; gap:6px;">${chipsHtml}</div>
            </div>
        `;
    }

    function renderPetaSebaranVisualCBL(autoFit = false) {
        let st = window._petaSebaranState;
        let nf = new Intl.NumberFormat('id-ID');
        let all = st.items || [];
        let selFeeds = Array.isArray(st.selectedFeeds) ? st.selectedFeeds : [];
        let selFeedSet = selFeeds.length > 0 ? new Set(selFeeds) : null;
        let activePakan = selFeeds.length === 1 ? selFeeds[0] : 'ALL';
        const getItemActiveKg = (it) => {
            if (!selFeedSet) return it.totalKg;
            let s = 0;
            Object.entries(it.pakanMap || {}).forEach(([fid, kg]) => { if (selFeedSet.has(fid)) s += kg; });
            return s;
        };
        const getItemActiveDominant = (it) => {
            if (!selFeedSet) return { pakan: it.dominantPakan, kg: it.dominantKg };
            let bestP = '', bestKg = 0;
            Object.entries(it.pakanMap || {}).forEach(([fid, kg]) => {
                if (selFeedSet.has(fid) && kg > bestKg) { bestP = fid; bestKg = kg; }
            });
            return { pakan: bestP, kg: bestKg };
        };

        // 1. KPI Cards
        let kpiBox = document.getElementById('peta-sebaran-kpi-grid');
        if (kpiBox) {
            let baseList = !selFeedSet ? all : all.filter(i => getItemActiveKg(i) > 0);
            let verifiedCnt = baseList.filter(i => i.verified).length;
            let aktifList = baseList.filter(i => getItemActiveKg(i) > 0);
            let sumKg = aktifList.reduce((s, i) => s + getItemActiveKg(i), 0);
            let telatList = baseList.filter(i => i.piutangTelat > 100);
            let sumTelat = telatList.reduce((s, i) => s + i.piutangTelat, 0);
            let topFeedGlobal = st.feedCatalog?.[0];
            let kpiFocusTitle = selFeeds.length === 0 ? 'Pakan Terlaris Peta' : (selFeeds.length === 1 ? 'Fokus Jenis Pakan' : `Komparasi (${selFeeds.length} Pakan)`);
            let kpiFocusVal = selFeeds.length === 0 ? (topFeedGlobal ? topFeedGlobal.pakan : '-') : selFeeds.join(', ');
            let kpiFocusColor = selFeeds.length === 1 ? (st.feedColorMap[selFeeds[0]] || '#15803d') : (selFeeds.length > 1 ? '#0f172a' : (topFeedGlobal?.color || '#15803d'));

            kpiBox.innerHTML = `
                <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:11px; padding:10px 12px;">
                    <div style="font-size:10px; font-weight:700; color:#64748b; text-transform:uppercase;">Titik Kandang ${selFeeds.length > 0 ? 'Pembeli' : 'Terpetakan'}</div>
                    <div class="cbl-stat-val" style="font-size:17px; font-weight:800; color:#0f172a; margin-top:2px;">${baseList.length} Titik</div>
                    <div style="font-size:10px; color:#15803d; font-weight:700; margin-top:1px;">${verifiedCnt} GPS Terverifikasi</div>
                </div>
                <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:11px; padding:10px 12px;">
                    <div style="font-size:10px; font-weight:700; color:#64748b; text-transform:uppercase;">Volume ${selFeeds.length === 1 ? selFeeds[0] : (selFeeds.length > 1 ? `${selFeeds.length} Pakan Terpilih` : 'Aktif Periode')}</div>
                    <div class="cbl-stat-val" style="font-size:17px; font-weight:800; color:#15803d; margin-top:2px;">${nf.format(sumKg)} Kg</div>
                    <div style="font-size:10px; color:#475569; font-weight:600; margin-top:1px;">${aktifList.length} Pelanggan Aktif</div>
                </div>
                <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:11px; padding:10px 12px;">
                    <div style="font-size:10px; font-weight:700; color:#64748b; text-transform:uppercase;">Piutang Jatuh Tempo</div>
                    <div class="cbl-stat-val" style="font-size:17px; font-weight:800; color:${telatList.length > 0 ? '#dc2626' : '#15803d'}; margin-top:2px;">${telatList.length} Titik</div>
                    <div style="font-size:10px; color:#64748b; font-weight:600; margin-top:1px;">Rp ${nf.format(sumTelat)}</div>
                </div>
                <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:11px; padding:10px 12px;">
                    <div style="font-size:10px; font-weight:700; color:#64748b; text-transform:uppercase;">${kpiFocusTitle}</div>
                    <div style="font-size:13.5px; font-weight:800; color:${kpiFocusColor}; margin-top:3px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;" title="${kpiFocusVal}">${kpiFocusVal}</div>
                    <div style="font-size:10px; color:#475569; font-weight:600; margin-top:2px;">${selFeeds.length === 1 ? `Dominan di ${all.filter(i => i.dominantPakan === selFeeds[0]).length} kandang` : (selFeeds.length > 1 ? `${aktifList.length} kandang mengambil pakan ini` : (topFeedGlobal ? `${nf.format(topFeedGlobal.totalKg)} Kg • ${topFeedGlobal.dominantCount} kandang` : '-'))}</div>
                </div>
            `;
        }

        // 2. Filter items
        let q = String(st.search || '').trim().toLowerCase();
        let filtered = all.filter(it => {
            if (selFeedSet && getItemActiveKg(it) <= 0) return false;
            if (st.visualMode === 'choropleth' && getItemActiveKg(it) <= 0) return false;
            if (st.statusFilter !== 'all' && it.statusPin !== st.statusFilter) return false;
            if (q) {
                let hay = `${it.nama} ${it.wilayah} ${it.alamat} ${Object.keys(it.pakanMap || {}).join(' ')}`.toLowerCase();
                if (!hay.includes(q)) return false;
            }
            return true;
        });

        filtered.sort((a, b) => {
            if (st.sortBy === 'piutang') return (b.piutangTelat - a.piutangTelat) || (b.piutangSisa - a.piutangSisa) || (getItemActiveKg(b) - getItemActiveKg(a));
            if (st.sortBy === 'jarak') return (a.jarakKm || 999) - (b.jarakKm || 999);
            if (st.sortBy === 'idle') return (b.daysIdle ?? -1) - (a.daysIdle ?? -1);
            return (getItemActiveKg(b) - getItemActiveKg(a)) || (a.jarakKm - b.jarakKm);
        });

        st.filteredItems = filtered;
        renderDynamicLegendPetaSebaran();

        // 3. Render Zona Wilayah (Hover Kecamatan) + Stick Konsumen + Choropleth Hex Canvas
        let map = initLeafletInstanceIfNeeded();
        st.markerByKey = {};
        if (map && st.markersLayer && st.regionLayer) {
            st.regionLayer.clearLayers();
            if (st.villageLabelsLayer) st.villageLabelsLayer.clearLayers();
            st.markersLayer.clearLayers();
            st.desaLayerById = {};
            let boundsPts = [[GUDANG_LAT, GUDANG_LNG]];
            const isDarkBg = (st.basemapMode === 'satelit' || st.basemapMode === 'dark');

            // 3A. Kelompokkan konsumen per Desa Resmi (Point-in-Polygon) untuk layer batas administrasi desa & Ranking Per Desa
            let desaAggById = {};
            let fallbackGroups = {};
            filtered.forEach(it => {
                if (it.desaId) {
                    if (!desaAggById[it.desaId]) {
                        desaAggById[it.desaId] = {
                            id: it.desaId,
                            name: `Desa ${it.desaName}`,
                            desa: it.desaName,
                            kec: it.kecName,
                            kab: it.kabName,
                            totalKg: 0,
                            piutangTelat: 0,
                            feedTot: {},
                            customers: []
                        };
                    }
                    let g = desaAggById[it.desaId];
                    g.customers.push(it);
                    g.piutangTelat += (it.piutangTelat || 0);
                    Object.entries(it.pakanMap || {}).forEach(([fid, kg]) => {
                        if (selFeedSet && !selFeedSet.has(fid)) return;
                        g.feedTot[fid] = (g.feedTot[fid] || 0) + kg;
                        g.totalKg += kg;
                    });
                } else {
                    let wName = it.wilayah || 'Wilayah Lainnya';
                    if (!fallbackGroups[wName]) fallbackGroups[wName] = { id: '', name: wName, desa: wName, kec: '', kab: '', totalKg: 0, piutangTelat: 0, feedTot: {}, customers: [], pts: [] };
                    let g = fallbackGroups[wName];
                    g.customers.push(it);
                    g.piutangTelat += (it.piutangTelat || 0);
                    g.pts.push([it.lat, it.lng]);
                    Object.entries(it.pakanMap || {}).forEach(([fid, kg]) => {
                        if (selFeedSet && !selFeedSet.has(fid)) return;
                        g.feedTot[fid] = (g.feedTot[fid] || 0) + kg;
                        g.totalKg += kg;
                    });
                }
            });

            st.desaRanking = [
                ...Object.values(desaAggById),
                ...Object.values(fallbackGroups)
            ].filter(d => d.totalKg > 0 || d.customers.length > 0).sort((a, b) => b.totalKg - a.totalKg);

            if (st.showRegionBorders) {
                if (st.desaGeoJson && Array.isArray(st.desaGeoJson.features)) {
                    let geoLayer = L.geoJSON(st.desaGeoJson, {
                        style: function (feature) {
                            let fid = String(feature?.properties?.id || '');
                            let hasData = !!(desaAggById[fid] && desaAggById[fid].totalKg > 0);
                            return {
                                color: isDarkBg
                                    ? (hasData ? 'rgba(255,255,255,0.78)' : 'rgba(255,255,255,0.28)')
                                    : (hasData ? 'rgba(51,65,85,0.68)' : 'rgba(120,113,108,0.34)'),
                                weight: hasData ? 1.55 : 0.9,
                                dashArray: hasData ? '' : '4,4',
                                fillColor: hasData ? '#15803d' : (isDarkBg ? '#ffffff' : '#0f172a'),
                                fillOpacity: hasData ? (st.basemapMode === 'polos' ? 0.05 : 0.03) : 0.005
                            };
                        },
                        onEachFeature: function (feature, layer) {
                            let props = feature?.properties || {};
                            let fid = String(props.id || '');
                            st.desaLayerById[fid] = layer;
                            let regData = desaAggById[fid] || {
                                id: fid,
                                name: `Desa ${props.desa || '-'}`,
                                desa: props.desa || '-',
                                kec: props.kec || '',
                                kab: props.kab || '',
                                totalKg: 0,
                                feedTot: {},
                                customers: []
                            };
                            let hasData = regData.totalKg > 0;
                            layer.on('mouseover', function () {
                                this.setStyle({
                                    color: isDarkBg ? '#ffffff' : '#0f172a',
                                    weight: 2.3,
                                    dashArray: '',
                                    fillColor: hasData ? '#15803d' : '#475569',
                                    fillOpacity: hasData ? 0.12 : 0.06
                                });
                                if (this.bringToFront) this.bringToFront();
                                showRegionHoverTooltip(regData);
                            });
                            layer.on('mouseout', function () {
                                geoLayer.resetStyle(this);
                                showRegionHoverTooltip(null);
                            });
                            layer.on('click', function () {
                                showRegionHoverTooltip(regData);
                            });

                            // Label Nama Desa di tengah poligon (jika toggle Nama Desa: ON)
                            if (st.showVillageLabels && st.villageLabelsLayer && props.desa) {
                                let center = getFeatureVisualCenter(feature.geometry);
                                if (center) {
                                    let txtCol = isDarkBg
                                        ? (hasData ? 'rgba(255,255,255,0.92)' : 'rgba(226,232,240,0.48)')
                                        : (hasData ? 'rgba(15,23,42,0.82)' : 'rgba(100,116,139,0.52)');
                                    let txtHalo = isDarkBg
                                        ? '0 1px 3px rgba(0,0,0,0.85)'
                                        : '0 0 3px rgba(255,255,255,0.95), 0 0 6px rgba(255,255,255,0.85)';
                                    let lblIcon = L.divIcon({
                                        className: 'cbl-desa-lbl-pin',
                                        html: `<div class="cbl-desa-center-label" style="color:${txtCol}; text-shadow:${txtHalo}; font-size:${hasData ? '10px' : '8.5px'};">${props.desa}</div>`,
                                        iconSize: [0, 0],
                                        iconAnchor: [0, 0]
                                    });
                                    st.villageLabelsLayer.addLayer(L.marker(center, { icon: lblIcon, interactive: false, zIndexOffset: 200 }));
                                }
                            }
                        }
                    });
                    st.regionLayer.addLayer(geoLayer);
                }

                // Fallback hanya untuk konsumen di luar cakupan GeoJSON 384 desa
                Object.values(fallbackGroups).forEach(reg => {
                    let polyCoords = buildPaddedRegionPolygon(reg.pts);
                    if (!polyCoords) return;
                    let poly = L.polygon(polyCoords, {
                        color: isDarkBg ? 'rgba(255,255,255,0.55)' : 'rgba(120,113,108,0.42)',
                        weight: 1.4,
                        dashArray: '5,4',
                        fillColor: '#0f172a',
                        fillOpacity: 0.01
                    });
                    poly.on('mouseover', function () {
                        this.setStyle({ color: isDarkBg ? '#ffffff' : '#1c1917', weight: 2.2, dashArray: '', fillOpacity: 0.06 });
                        showRegionHoverTooltip(reg);
                    });
                    poly.on('mouseout', function () {
                        this.setStyle({ color: isDarkBg ? 'rgba(255,255,255,0.55)' : 'rgba(120,113,108,0.42)', weight: 1.4, dashArray: '5,4', fillOpacity: 0.01 });
                        showRegionHoverTooltip(null);
                    });
                    poly.on('click', function () { showRegionHoverTooltip(reg); });
                    st.regionLayer.addLayer(poly);
                });
            }

            // 3B. Render Stick Konsumen (Lollipop Pin tinggi 36px sesuai preset user!)
            const colorByStatus = {
                aktif: '#16a34a',
                piutang_telat: '#dc2626',
                lama_order: '#d97706',
                pasif: '#64748b'
            };

            filtered.forEach(it => {
                let activeKg = getItemActiveKg(it);
                let actDom = getItemActiveDominant(it);
                let dotCol = st.visualMode === 'status'
                    ? (colorByStatus[it.statusPin] || '#64748b')
                    : (selFeeds.length === 1
                        ? (st.feedColorMap[selFeeds[0]] || '#15803d')
                        : (st.feedColorMap[actDom.pakan || it.dominantPakan] || '#15803d'));

                let pinIcon;
                if (st.showSticks) {
                    let stickH = CHORO_PRESET.stickHeight; // 36px
                    let labelTxt = (CHORO_PRESET.showTonOnStick && activeKg > 0)
                        ? `${it.nama} · ${fmtTonShort(activeKg)}`
                        : it.nama;
                    let stickLineCol = isDarkBg ? '#ffffff' : '#1c1917';
                    let htmlStick = `
                        <div class="cbl-stick-pin-wrap" style="position:relative; width:12px; height:12px;">
                            <div class="cbl-stick-card" style="bottom:${stickH + 6}px; border-color:${it.statusPin === 'piutang_telat' && st.visualMode === 'status' ? '#fca5a5' : '#d6d3d1'};">
                                <span style="width:7px; height:7px; border-radius:50%; background:${dotCol}; flex-shrink:0;"></span>
                                <span>${labelTxt}</span>
                            </div>
                            <div style="position:absolute; left:50%; bottom:6px; transform:translateX(-50%); width:1.6px; height:${stickH}px; background:${stickLineCol}; pointer-events:none;"></div>
                            <div style="position:absolute; left:50%; top:50%; transform:translate(-50%,-50%); width:10px; height:10px; border-radius:50%; background:${dotCol}; border:2px solid #ffffff; box-shadow:0 2px 5px rgba(15,23,42,0.38);"></div>
                        </div>
                    `;
                    pinIcon = L.divIcon({
                        className: 'cbl-cust-stick-pin',
                        html: htmlStick,
                        iconSize: [12, 12],
                        iconAnchor: [6, 6]
                    });
                } else {
                    pinIcon = L.divIcon({
                        className: 'cbl-cust-pin',
                        html: `<div title="${it.nama} (${fmtTonShort(activeKg)})" style="width:12px; height:12px; border-radius:50%; background:${dotCol}; border:2px solid #ffffff; box-shadow:0 2px 6px rgba(15,23,42,0.38); cursor:pointer;"></div>`,
                        iconSize: [12, 12],
                        iconAnchor: [6, 6]
                    });
                }

                let pakanHtml = it.pakanTop.length > 0
                    ? it.pakanTop.map(p => {
                        let cDot = st.feedColorMap[p.pakan] || '#15803d';
                        let pctPk = it.totalKg > 0 ? Math.round((p.kg / it.totalKg) * 100) : 0;
                        let isHl = (activePakan !== 'ALL' && p.pakan === activePakan);
                        return `<div style="display:flex; justify-content:space-between; align-items:center; gap:8px; ${isHl ? 'font-weight:800; color:#0f172a;' : ''}">
                            <span style="display:inline-flex; align-items:center; gap:5px;"><span style="width:8px; height:8px; border-radius:2px; background:${cDot}; display:inline-block;"></span>${p.pakan}</span>
                            <b>${nf.format(p.kg)} Kg <span style="color:#64748b; font-weight:600;">(${pctPk}%)</span></b>
                        </div>`;
                    }).join('')
                    : `<div style="color:#94a3b8; font-style:italic;">Belum ada pembelian di periode ini</div>`;

                let ptgHtml = it.piutangTelat > 100
                    ? `<div style="background:#fef2f2; border:1px solid #fecaca; color:#b91c1c; padding:6px 8px; border-radius:8px; font-size:11px; font-weight:700;">Piutang Jatuh Tempo: <b>Rp ${nf.format(it.piutangTelat)}</b>${it.piutangSisa > it.piutangTelat ? `<div style="font-size:10px; color:#7f1d1d;">Total sisa bon: Rp ${nf.format(it.piutangSisa)}</div>` : ''}</div>`
                    : (it.piutangSisa > 100
                        ? `<div style="background:#eff6ff; border:1px solid #bfdbfe; color:#1e40af; padding:6px 8px; border-radius:8px; font-size:11px; font-weight:700;">Bon Berjalan (Aman): <b>Rp ${nf.format(it.piutangSisa)}</b></div>`
                        : `<div style="background:#f0fdf4; border:1px solid #bbf7d0; color:#15803d; padding:5px 8px; border-radius:8px; font-size:11px; font-weight:700;">Piutang: Lunas (Rp 0)</div>`);

                let lastOrdTxt = it.lastDate
                    ? `${it.lastDate.split('-').reverse().join('/')} (${it.daysIdle === 0 ? 'Hari ini' : `${it.daysIdle} hr lalu`})`
                    : 'Belum tercatat';

                let cleanHp = String(it.wa || '').replace(/[^0-9]/g, '');
                if (cleanHp.startsWith('08')) cleanHp = '62' + cleanHp.slice(1);
                else if (cleanHp.startsWith('8')) cleanHp = '62' + cleanHp;
                let waBtnPopup = cleanHp.length >= 10
                    ? `<a href="https://wa.me/${cleanHp}" target="_blank" style="flex:1; text-align:center; background:#15803d; color:#ffffff; text-decoration:none; padding:6px 8px; border-radius:7px; font-size:10.5px; font-weight:800;">Chat WA</a>`
                    : '';
                let encNama = encodeURIComponent(it.nama);

                let popupHtml = `
                    <div style="min-width:240px; max-width:280px; font-size:11.5px; color:#1e293b;">
                        <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:6px; margin-bottom:4px;">
                            <div>
                                <div style="font-size:14px; font-weight:800; color:#0f172a;">${it.nama}</div>
                                <div style="font-size:10px; font-weight:700; color:#64748b;">${it.wilayah}</div>
                            </div>
                            <span style="background:${it.verified ? '#dcfce7' : '#f1f5f9'}; color:${it.verified ? '#15803d' : '#475569'}; font-size:9.5px; font-weight:800; padding:2px 6px; border-radius:99px; white-space:nowrap;">
                                ${it.verified ? '✓ Terverifikasi' : 'GPS Tersimpan'}
                            </span>
                        </div>
                        <div style="font-size:10.5px; color:#64748b; margin-bottom:7px;">
                            <b>~${it.jarakKm} Km</b> dari Gudang • Est. <b>~${it.estMenit} mnt</b>
                            ${it.alamat ? `<div style="margin-top:2px; color:#475569;">${it.alamat.slice(0, 95)}${it.alamat.length > 95 ? '...' : ''}</div>` : ''}
                        </div>

                        <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:9px; padding:8px; margin-bottom:7px;">
                            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px; padding-bottom:4px; border-bottom:1px dashed #e2e8f0;">
                                <span style="font-size:10.5px; color:#64748b; font-weight:700;">${activePakan !== 'ALL' ? activePakan : 'Total Volume'}</span>
                                <span style="font-size:12.5px; font-weight:800; color:#15803d;">${nf.format(activeKg)} Kg (${it.orderCount}×)</span>
                            </div>
                            <div style="font-size:10.5px; color:#334155; line-height:1.5;">${pakanHtml}</div>
                            <div style="font-size:10px; color:#64748b; margin-top:5px; padding-top:4px; border-top:1px dashed #e2e8f0;">
                                Order terakhir: <b style="color:#0f172a;">${lastOrdTxt}</b>
                            </div>
                        </div>

                        <div style="margin-bottom:8px;">${ptgHtml}</div>

                        <div style="display:flex; gap:5px;">
                            <a href="https://www.google.com/maps/dir/?api=1&origin=${GUDANG_LAT},${GUDANG_LNG}&destination=${it.lat},${it.lng}&travelmode=driving" target="_blank"
                                style="flex:1; text-align:center; background:#eff6ff; color:#1d4ed8; border:1px solid #bfdbfe; text-decoration:none; padding:6px 8px; border-radius:7px; font-size:10.5px; font-weight:800;">Rute Maps</a>
                            ${waBtnPopup}
                            <button type="button" onclick="bukaAnalisaKonsumenDariPetaCBL('${encNama}')"
                                style="flex:1; background:#f8fafc; color:#0f172a; border:1px solid #cbd5e1; padding:6px 8px; border-radius:7px; font-size:10.5px; font-weight:800; cursor:pointer;">Analisa</button>
                        </div>
                    </div>
                `;

                let marker = L.marker([it.lat, it.lng], { icon: pinIcon, zIndexOffset: 500 })
                    .bindPopup(popupHtml, { className: 'cbl-leaflet-popup', maxWidth: 300 });
                st.markersLayer.addLayer(marker);
                st.markerByKey[it.key] = marker;
                boundsPts.push([it.lat, it.lng]);
            });

            if (autoFit && boundsPts.length > 1) {
                map.fitBounds(boundsPts, { padding: [44, 44], maxZoom: 14 });
            }
            setTimeout(drawChoroplethHexCanvas, 60);
        }

        let noteEl = document.getElementById('peta-sebaran-status-note');
        if (noteEl) noteEl.innerText = `Menampilkan ${filtered.length} dari ${all.length} titik kandang`;

        // 4. Table Below Map
        let tbody = document.getElementById('peta-sebaran-tbody');
        if (tbody) {
            if (filtered.length === 0) {
                tbody.innerHTML = `<tr><td colspan="6" style="padding:20px; text-align:center; color:#94a3b8; font-style:italic;">Tidak ada titik kandang yang cocok dengan filter ini.</td></tr>`;
            } else {
                tbody.innerHTML = filtered.map(it => {
                    let activeKg = getItemActiveKg(it);
                    let domCol = st.feedColorMap[it.dominantPakan] || '#64748b';
                    let domPct = (it.totalKg > 0 && it.dominantKg > 0) ? Math.round((it.dominantKg / it.totalKg) * 100) : 0;
                    let topPkCell = it.dominantPakan
                        ? `<div style="display:inline-flex; align-items:center; gap:5px; font-weight:700; color:#0f172a;">
                            <span style="width:9px; height:9px; border-radius:2px; background:${domCol}; flex-shrink:0;"></span>
                            <span>${it.dominantPakan}</span>
                            <span style="color:#64748b; font-weight:600; font-size:10.5px;">(${domPct}%)</span>
                           </div>`
                        : '-';
                    let ordTxt = it.lastDate
                        ? `${it.lastDate.split('-').reverse().slice(0, 2).join('/')} <span style="color:${it.daysIdle > 14 ? '#b45309' : '#64748b'};">(${it.daysIdle === 0 ? 'Hari ini' : `${it.daysIdle}h`})</span>`
                        : '-';
                    let ptgCell = it.piutangTelat > 100
                        ? `<span style="color:#dc2626; font-weight:800;">Jatuh Tempo Rp ${nf.format(it.piutangTelat)}</span>`
                        : (it.piutangSisa > 100
                            ? `<span style="color:#1d4ed8; font-weight:700;">Rp ${nf.format(it.piutangSisa)}</span>`
                            : `<span style="color:#15803d; font-weight:700;">Lunas</span>`);
                    let safeKey = it.key.replace(/'/g, "\\'");
                    return `
                        <tr onclick="fokusTitikKonsumenDiPetaCBL('${safeKey}')" style="border-bottom:1px solid #f1f5f9; cursor:pointer;" onmouseover="this.style.background='#f8fafc'" onmouseout="this.style.background='transparent'">
                            <td style="padding:8px;">
                                <div style="font-weight:800; color:#0f172a;">${it.nama}${it.verified ? `<span title="GPS Terverifikasi" style="color:#15803d; font-size:11px;"> ✓</span>` : ''}</div>
                                <div style="font-size:10px; color:#64748b;">${it.wilayah}</div>
                            </td>
                            <td style="padding:8px; color:#475569; white-space:nowrap;">~${it.jarakKm} Km · ${it.estMenit} mnt</td>
                            <td style="padding:8px; text-align:right; font-weight:800; color:#15803d; white-space:nowrap;">
                                ${nf.format(activeKg)} Kg
                                ${activePakan !== 'ALL' && it.totalKg > activeKg ? `<div style="font-size:9.5px; color:#64748b; font-weight:600;">dari ${nf.format(it.totalKg)} Kg</div>` : `<span style="color:#64748b; font-weight:600;"> (${it.orderCount}×)</span>`}
                            </td>
                            <td style="padding:8px; font-size:11px;">${topPkCell}</td>
                            <td style="padding:8px; white-space:nowrap; font-size:11px;">${ordTxt}</td>
                            <td style="padding:8px; text-align:right; white-space:nowrap;">${ptgCell}</td>
                        </tr>
                    `;
                }).join('');
            }
        }

        // 4B. Tabel Ranking Per Desa (Klik baris langsung zoom ke poligon desa)
        let desaTbody = document.getElementById('peta-sebaran-desa-tbody');
        if (desaTbody) {
            let listDesa = st.desaRanking || [];
            if (listDesa.length === 0) {
                desaTbody.innerHTML = `<tr><td colspan="5" style="padding:20px; text-align:center; color:#94a3b8; font-style:italic;">Belum ada data desa untuk filter ini.</td></tr>`;
            } else {
                desaTbody.innerHTML = listDesa.map((d, idx) => {
                    let sortedFeeds = Object.entries(d.feedTot || {}).sort((a, b) => b[1] - a[1]);
                    let topF = sortedFeeds[0];
                    let compHtml = sortedFeeds.slice(0, 3).map(([fid, kg]) => {
                        let col = st.feedColorMap[fid] || '#15803d';
                        let pct = d.totalKg > 0 ? Math.round((kg / d.totalKg) * 100) : 0;
                        return `<span style="display:inline-flex; align-items:center; gap:4px; background:#f8fafc; border:1px solid #e2e8f0; border-radius:99px; padding:2px 7px; font-size:10px; font-weight:700; margin-right:4px; margin-bottom:2px;"><span style="width:7px; height:7px; border-radius:2px; background:${col};"></span>${fid} ${pct}%</span>`;
                    }).join('');
                    let ptgDesaHtml = d.piutangTelat > 100
                        ? `<span style="color:#dc2626; font-weight:800;">Rp ${nf.format(d.piutangTelat)}</span>`
                        : `<span style="color:#15803d; font-weight:700;">Aman</span>`;
                    let safeId = String(d.id || '').replace(/'/g, "\\'");
                    return `
                        <tr onclick="fokusDesaDiPetaCBL('${safeId}')" style="border-bottom:1px solid #f1f5f9; cursor:pointer;" onmouseover="this.style.background='#f8fafc'" onmouseout="this.style.background='transparent'">
                            <td style="padding:8px;">
                                <div style="font-weight:800; color:#0f172a;">#${idx + 1} ${d.name}</div>
                                <div style="font-size:10px; color:#64748b;">${d.kec ? `Kec. ${d.kec}${d.kab ? ` • ${d.kab}` : ''}` : 'Area luar batas desa'}</div>
                            </td>
                            <td style="padding:8px; text-align:center; font-weight:800; color:#0f172a;">${d.customers.length}</td>
                            <td style="padding:8px; text-align:right; font-weight:800; color:#15803d; white-space:nowrap;">${nf.format(Math.round(d.totalKg))} Kg</td>
                            <td style="padding:8px;">${compHtml || (topF ? topF[0] : '-')}</td>
                            <td style="padding:8px; text-align:right; white-space:nowrap;">${ptgDesaHtml}</td>
                        </tr>
                    `;
                }).join('');
            }
        }

        // 5. Unmapped Active Buyers Note
        let unmappedBox = document.getElementById('peta-sebaran-unmapped-box');
        if (unmappedBox) {
            let unmappedFiltered = !selFeedSet
                ? st.unmappedActive
                : st.unmappedActive.filter(u => Object.entries(u.pakanMap || {}).some(([fid, kg]) => selFeedSet.has(fid) && kg > 0));
            if (unmappedFiltered.length > 0) {
                let namesPreview = unmappedFiltered.slice(0, 8).map(u => {
                    let uKg = !selFeedSet ? u.totalKg : Object.entries(u.pakanMap || {}).reduce((s, [fid, kg]) => selFeedSet.has(fid) ? s + kg : s, 0);
                    return `<b>${u.nama}</b> (${nf.format(uKg)} Kg)`;
                }).join(', ');
                unmappedBox.innerHTML = `
                    <div style="background:#f8fafc; border:1px dashed #cbd5e1; border-radius:10px; padding:9px 12px; font-size:11px; color:#475569;">
                        <b style="color:#0f172a;">${unmappedFiltered.length} Pembeli Aktif belum memiliki titik GPS</b> (otomatis terpetakan saat sopir klik Selesai di kandang): ${namesPreview}${unmappedFiltered.length > 8 ? `, dan ${unmappedFiltered.length - 8} lainnya` : ''}.
                    </div>
                `;
            } else {
                unmappedBox.innerHTML = '';
            }
        }
    }

    // ===== EXPORT PRESENTASI (PNG HD 16:9 & PDF A4 LANDSCAPE) =====
    async function generatePresentationSlideCanvasPetaCBL() {
        let st = window._petaSebaranState;
        let map = st.map;
        if (!map) return null;

        const W = 1920, H = 1080;
        const HEADER_H = 88;
        const SIDE_W = 420;
        const MAP_X = 24, MAP_Y = HEADER_H + 16;
        const MAP_W = W - SIDE_W - 48;
        const MAP_H = H - HEADER_H - 40;

        let out = document.createElement('canvas');
        out.width = W; out.height = H;
        let ctx = out.getContext('2d');
        let nf = new Intl.NumberFormat('id-ID');

        // Background kertas presentasi bersih
        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(0, 0, W, H);

        // 1. HEADER RESMI PT CBL
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(0, 0, W, HEADER_H);
        ctx.fillStyle = '#15803d';
        ctx.fillRect(0, HEADER_H - 4, W, 4);

        // Badge CBL
        ctx.fillStyle = '#15803d';
        ctx.beginPath();
        ctx.roundRect(24, 20, 62, 46, 10);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.font = '900 22px "Plus Jakarta Sans", system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('CBL', 55, 50);

        ctx.textAlign = 'left';
        ctx.fillStyle = '#ffffff';
        ctx.font = '800 25px "Plus Jakarta Sans", system-ui, sans-serif';
        ctx.fillText('PETA SEBARAN PAKAN & PELANGGAN — PT CITA BENGGALA LESTARI', 102, 43);

        let selP = document.getElementById('peta-sebaran-periode');
        let periodeLbl = selP?.options?.[selP.selectedIndex]?.text || '30 Hari Terakhir';
        let selFeeds = st.selectedFeeds || [];
        let fokusLbl = selFeeds.length === 0 ? 'Semua Jenis Pakan (Multi-Warna)' : selFeeds.join(' + ');
        let tglStr = new Date().toLocaleDateString('id-ID', { day: '2-digit', month: 'long', year: 'numeric' });
        ctx.fillStyle = '#cbd5e1';
        ctx.font = '600 14.5px "Plus Jakarta Sans", system-ui, sans-serif';
        ctx.fillText(`Periode: ${periodeLbl}   •   Fokus Pakan: ${fokusLbl}   •   Dicetak: ${tglStr}`, 102, 68);

        // 2. KANVAS PETA (16:9 Main Stage)
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(MAP_X, MAP_Y, MAP_W, MAP_H, 14);
        ctx.clip();

        const isDarkBg = (st.basemapMode === 'dark' || st.basemapMode === 'satelit');
        const bgByMode = { editorial: '#f4f1ea', light: '#f8fafc', dark: '#0f172a', satelit: '#1e293b', polos: '#faf9f6' };
        ctx.fillStyle = bgByMode[st.basemapMode] || '#f4f1ea';
        ctx.fillRect(MAP_X, MAP_Y, MAP_W, MAP_H);

        let mapSize = map.getSize();
        // Gunakan skala seragam (proporsional 1:1) agar peta, hexagon, dan kotak tidak penyet/cemet
        let scale = Math.min(MAP_W / Math.max(1, mapSize.x), MAP_H / Math.max(1, mapSize.y));
        let offX = MAP_X + (MAP_W - mapSize.x * scale) / 2;
        let offY = MAP_Y + (MAP_H - mapSize.y * scale) / 2;

        // 2A. Salin tile peta yang tampil (jika bukan mode polos dan tile mendukung CORS)
        if (st.basemapMode !== 'polos') {
            try {
                let mapRect = map.getContainer().getBoundingClientRect();
                let tileImgs = map.getContainer().querySelectorAll('.leaflet-tile-loaded');
                ctx.save();
                if (st.basemapMode === 'editorial') { ctx.filter = 'grayscale(92%) sepia(14%) brightness(1.10) contrast(0.84)'; ctx.globalAlpha = 0.86; }
                else if (st.basemapMode === 'light') { ctx.filter = 'grayscale(100%) brightness(1.16) contrast(0.82)'; ctx.globalAlpha = 0.88; }
                else if (st.basemapMode === 'dark') { ctx.filter = 'invert(100%) hue-rotate(180deg) brightness(0.86) contrast(0.92) grayscale(55%)'; ctx.globalAlpha = 0.90; }
                tileImgs.forEach(img => {
                    if (!img.complete || img.naturalWidth === 0) return;
                    let r = img.getBoundingClientRect();
                    let dx = offX + (r.left - mapRect.left) * scale;
                    let dy = offY + (r.top - mapRect.top) * scale;
                    let dw = r.width * scale;
                    let dh = r.height * scale;
                    try { ctx.drawImage(img, dx, dy, dw, dh); } catch (e) {}
                });
                ctx.restore();
            } catch (e) {}
        }

        // 2B. Render ulang layer choropleth / heatmap SECARA NATIF penuh di seluruh area slide (anti-kepotong & HD tajam!)
        if (st.visualMode === 'choropleth') {
            renderChoroplethLayerToCtx(ctx, MAP_X, MAP_Y, MAP_W, MAP_H, scale, offX, offY);
        }

        // 2C. Gambar garis batas resmi per desa dari GeoJSON
        if (st.desaGeoJson && Array.isArray(st.desaGeoJson.features)) {
            let activeDesaIds = new Set((st.desaRanking || []).filter(d => d.totalKg > 0 && d.id).map(d => String(d.id)));
            const traceRing = (ring) => {
                for (let i = 0; i < ring.length; i++) {
                    let pt = map.latLngToContainerPoint([ring[i][1], ring[i][0]]);
                    let px = offX + pt.x * scale;
                    let py = offY + pt.y * scale;
                    if (i === 0) ctx.moveTo(px, py);
                    else ctx.lineTo(px, py);
                }
                ctx.closePath();
            };
            st.desaGeoJson.features.forEach(ft => {
                let fid = String(ft?.properties?.id || '');
                let hasData = activeDesaIds.has(fid);
                let geom = ft.geometry;
                if (!geom) return;
                ctx.beginPath();
                if (geom.type === 'Polygon') {
                    geom.coordinates.forEach(traceRing);
                } else if (geom.type === 'MultiPolygon') {
                    geom.coordinates.forEach(poly => poly.forEach(traceRing));
                }
                ctx.strokeStyle = isDarkBg
                    ? (hasData ? 'rgba(255,255,255,0.75)' : 'rgba(255,255,255,0.25)')
                    : (hasData ? 'rgba(51,65,85,0.68)' : 'rgba(120,113,108,0.32)');
                ctx.lineWidth = hasData ? 1.8 : 1.0;
                ctx.setLineDash(hasData ? [] : [5, 4]);
                ctx.stroke();
                ctx.setLineDash([]);

                // Nama desa di tengah poligon (jika aktif)
                if (st.showVillageLabels && ft.properties?.desa) {
                    let c = getFeatureVisualCenter(geom);
                    if (c) {
                        let pt = map.latLngToContainerPoint(c);
                        let px = offX + pt.x * scale;
                        let py = offY + pt.y * scale;
                        if (px > MAP_X + 10 && px < MAP_X + MAP_W - 10 && py > MAP_Y + 10 && py < MAP_Y + MAP_H - 10) {
                            ctx.font = `800 ${hasData ? 12 : 10}px "Plus Jakarta Sans", system-ui, sans-serif`;
                            ctx.textAlign = 'center';
                            ctx.lineWidth = 3;
                            ctx.strokeStyle = isDarkBg ? 'rgba(15,23,42,0.85)' : 'rgba(255,255,255,0.92)';
                            ctx.strokeText(String(ft.properties.desa).toUpperCase(), px, py);
                            ctx.fillStyle = isDarkBg
                                ? (hasData ? 'rgba(255,255,255,0.92)' : 'rgba(226,232,240,0.48)')
                                : (hasData ? 'rgba(15,23,42,0.85)' : 'rgba(100,116,139,0.55)');
                            ctx.fillText(String(ft.properties.desa).toUpperCase(), px, py);
                        }
                    }
                }
            });
        }

        // 2D. Gambar Gudang CBL + Stick Nama Konsumen di atas segalanya
        let gPt = map.latLngToContainerPoint([GUDANG_LAT, GUDANG_LNG]);
        let gx = offX + gPt.x * scale, gy = offY + gPt.y * scale;
        ctx.fillStyle = '#0f172a';
        ctx.beginPath(); ctx.roundRect(gx - 22, gy - 14, 44, 28, 7); ctx.fill();
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.5; ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.font = '900 13px "Plus Jakarta Sans", system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('CBL', gx, gy + 5);

        let selFeedSet = selFeeds.length > 0 ? new Set(selFeeds) : null;
        (st.filteredItems || []).forEach(it => {
            let pt = map.latLngToContainerPoint([it.lat, it.lng]);
            let px = offX + pt.x * scale, py = offY + pt.y * scale;
            if (px < MAP_X || px > MAP_X + MAP_W || py < MAP_Y || py > MAP_Y + MAP_H) return;
            let activeKg = !selFeedSet ? it.totalKg : Object.entries(it.pakanMap || {}).reduce((s, [fid, kg]) => selFeedSet.has(fid) ? s + kg : s, 0);
            let domFeed = it.dominantPakan;
            if (selFeedSet) {
                let bestKg = 0;
                Object.entries(it.pakanMap || {}).forEach(([fid, kg]) => { if (selFeedSet.has(fid) && kg > bestKg) { domFeed = fid; bestKg = kg; } });
            }
            let dotCol = st.feedColorMap[domFeed] || '#15803d';

            if (st.showSticks) {
                let stickH = 44;
                ctx.strokeStyle = isDarkBg ? '#ffffff' : '#1c1917';
                ctx.lineWidth = 2;
                ctx.beginPath(); ctx.moveTo(px, py - 5); ctx.lineTo(px, py - stickH); ctx.stroke();

                let lbl = `${it.nama} · ${fmtTonShort(activeKg)}`;
                ctx.font = '800 12.5px "Plus Jakarta Sans", system-ui, sans-serif';
                let tw = ctx.measureText(lbl).width + 24;
                let bx = px - tw / 2, by = py - stickH - 22;
                ctx.fillStyle = 'rgba(255,255,255,0.96)';
                ctx.beginPath(); ctx.roundRect(bx, by, tw, 22, 6); ctx.fill();
                ctx.strokeStyle = '#cbd5e1'; ctx.lineWidth = 1.2; ctx.stroke();
                ctx.fillStyle = dotCol;
                ctx.beginPath(); ctx.arc(bx + 10, by + 11, 4.5, 0, Math.PI * 2); ctx.fill();
                ctx.fillStyle = '#0f172a';
                ctx.textAlign = 'left';
                ctx.fillText(lbl, bx + 19, by + 15);
            }
            ctx.fillStyle = dotCol;
            ctx.beginPath(); ctx.arc(px, py, 6, 0, Math.PI * 2); ctx.fill();
            ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.2; ctx.stroke();
        });

        ctx.restore();
        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.roundRect(MAP_X, MAP_Y, MAP_W, MAP_H, 14); ctx.stroke();

        // 3. PANEL RINGKASAN KANAN (KPI + LEGENDA PAKAN + TOP 5 DESA)
        const SX = MAP_X + MAP_W + 18;
        let curY = MAP_Y;

        let totalActiveKg = (st.filteredItems || []).reduce((s, it) => {
            if (!selFeedSet) return s + it.totalKg;
            return s + Object.entries(it.pakanMap || {}).reduce((a, [fid, kg]) => selFeedSet.has(fid) ? a + kg : a, 0);
        }, 0);
        let desaAktifCnt = (st.desaRanking || []).filter(d => d.totalKg > 0).length;

        // Card KPI Ringkas
        ctx.fillStyle = '#ffffff';
        ctx.beginPath(); ctx.roundRect(SX, curY, SIDE_W - 14, 152, 14); ctx.fill();
        ctx.strokeStyle = '#e2e8f0'; ctx.lineWidth = 1.5; ctx.stroke();

        ctx.textAlign = 'left';
        ctx.fillStyle = '#64748b';
        ctx.font = '800 12px "Plus Jakarta Sans", system-ui, sans-serif';
        ctx.fillText('RINGKASAN PERFORMA PETA', SX + 18, curY + 26);

        ctx.fillStyle = '#15803d';
        ctx.font = '900 32px "Plus Jakarta Sans", system-ui, sans-serif';
        ctx.fillText(`${nf.format(Math.round(totalActiveKg))} Kg`, SX + 18, curY + 66);

        ctx.fillStyle = '#475569';
        ctx.font = '700 13.5px "Plus Jakarta Sans", system-ui, sans-serif';
        ctx.fillText(`Tersebar di ${(st.filteredItems || []).length} Titik Kandang • ${desaAktifCnt} Desa Aktif`, SX + 18, curY + 92);

        let shapeLabels = { hex: 'Hexagon Mosaic', heatmap: 'Heatmap Halus', dot: 'Dot Grid', pixel: 'Pixel Grid' };
        ctx.fillStyle = '#64748b';
        ctx.font = '600 12.5px "Plus Jakarta Sans", system-ui, sans-serif';
        ctx.fillText(`Visual: ${shapeLabels[st.spreadShape] || 'Hexagon'}`, SX + 18, curY + 124);
        curY += 168;

        // Card Legenda Jenis Pakan
        let feedListToShow = (st.feedCatalog || []).filter(f => !selFeedSet || selFeedSet.has(f.pakan));
        let legTotalKg = Math.max(1, feedListToShow.reduce((s, f) => s + f.totalKg, 0));
        let legH = Math.min(350, 56 + feedListToShow.slice(0, 9).length * 30);
        ctx.fillStyle = '#ffffff';
        ctx.beginPath(); ctx.roundRect(SX, curY, SIDE_W - 14, legH, 14); ctx.fill();
        ctx.strokeStyle = '#e2e8f0'; ctx.lineWidth = 1.5; ctx.stroke();

        ctx.fillStyle = '#64748b';
        ctx.font = '800 12px "Plus Jakarta Sans", system-ui, sans-serif';
        ctx.fillText('LEGENDA WARNA JENIS PAKAN', SX + 18, curY + 26);

        feedListToShow.slice(0, 9).forEach((f, idx) => {
            let ly = curY + 52 + idx * 30;
            let pct = Math.round((f.totalKg / legTotalKg) * 100);
            ctx.fillStyle = st.feedColorMap[f.pakan] || f.color;
            ctx.beginPath(); ctx.roundRect(SX + 18, ly - 11, 14, 14, 3); ctx.fill();
            ctx.fillStyle = '#0f172a';
            ctx.font = '700 13px "Plus Jakarta Sans", system-ui, sans-serif';
            ctx.textAlign = 'left';
            ctx.fillText(f.pakan.slice(0, 22), SX + 40, ly + 1);
            ctx.fillStyle = '#475569';
            ctx.font = '800 12.5px "Plus Jakarta Sans", system-ui, sans-serif';
            ctx.textAlign = 'right';
            ctx.fillText(`${nf.format(f.totalKg)} Kg (${pct}%)`, SX + SIDE_W - 30, ly + 1);
        });
        curY += legH + 16;

        // Card Top 5 Desa Serapan Tertinggi
        let topDesa = (st.desaRanking || []).filter(d => d.totalKg > 0).slice(0, 5);
        let desaBoxH = H - curY - 24;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath(); ctx.roundRect(SX, curY, SIDE_W - 14, Math.max(160, desaBoxH), 14); ctx.fill();
        ctx.strokeStyle = '#e2e8f0'; ctx.lineWidth = 1.5; ctx.stroke();

        ctx.textAlign = 'left';
        ctx.fillStyle = '#64748b';
        ctx.font = '800 12px "Plus Jakarta Sans", system-ui, sans-serif';
        ctx.fillText('TOP 5 DESA SERAPAN TERTINGGI', SX + 18, curY + 26);

        topDesa.forEach((d, idx) => {
            let dy = curY + 58 + idx * 52;
            if (dy > H - 40) return;
            let topF = Object.entries(d.feedTot || {}).sort((a, b) => b[1] - a[1])[0];
            ctx.fillStyle = '#0f172a';
            ctx.font = '800 13.5px "Plus Jakarta Sans", system-ui, sans-serif';
            ctx.textAlign = 'left';
            ctx.fillText(`${idx + 1}. ${d.name}`, SX + 18, dy);
            ctx.fillStyle = '#15803d';
            ctx.textAlign = 'right';
            ctx.fillText(`${nf.format(Math.round(d.totalKg))} Kg`, SX + SIDE_W - 30, dy);
            ctx.fillStyle = '#64748b';
            ctx.font = '600 11.5px "Plus Jakarta Sans", system-ui, sans-serif';
            ctx.textAlign = 'left';
            ctx.fillText(`${d.kec ? `Kec. ${d.kec} • ` : ''}${d.customers.length} kandang${topF ? ` • Dominan: ${topF[0]}` : ''}`, SX + 18, dy + 17);
        });

        return out;
    }

    window.ensurePetaSebaranAnalyticsUI = ensurePetaSebaranAnalyticsUI;
    window.loadAndRenderPetaSebaranCBL = loadAndRenderPetaSebaranCBL;

    window.openTabPetaSebaranCBL = function () {
        ensurePetaSebaranAnalyticsUI();
        let st = window._petaSebaranState;
        initLeafletInstanceIfNeeded();
        syncPetaSettingsDrawerUI();
        setTimeout(() => {
            st.map?.invalidateSize();
            drawChoroplethHexCanvas();
        }, 120);
        if (st.items.length === 0) loadAndRenderPetaSebaranCBL(false);
    };

    window.togglePetaSettingsDrawerCBL = function () {
        let drawer = document.getElementById('peta-sebaran-settings-drawer');
        let btn = document.getElementById('btn-peta-settings-drawer');
        if (!drawer) return;
        drawer.classList.toggle('hidden');
        let open = !drawer.classList.contains('hidden');
        if (btn) {
            btn.style.background = open ? '#0f172a' : '#f8fafc';
            btn.style.color = open ? '#ffffff' : '#0f172a';
            btn.style.borderColor = open ? '#0f172a' : '#cbd5e1';
        }
        if (open) {
            renderFeedColorEditorPetaCBL();
            syncPetaSettingsDrawerUI();
        }
    };

    window.setSpreadShapePetaCBL = function (shape) {
        let st = window._petaSebaranState;
        st.spreadShape = shape || 'hex';
        savePetaPrefs();
        syncPetaSettingsDrawerUI();
        drawChoroplethHexCanvas();
    };

    window.setBasemapThemePetaCBL = function (theme) {
        let st = window._petaSebaranState;
        st.basemapMode = theme || 'editorial';
        savePetaPrefs();
        applyBasemapThemeVisualPetaCBL();
        syncPetaSettingsDrawerUI();
        renderPetaSebaranVisualCBL(false);
    };

    window.onSliderIntensityPetaCBL = function (val) {
        let st = window._petaSebaranState;
        st.colorIntensity = Number(val) || 100;
        let lbl = document.getElementById('peta-lbl-intensity');
        if (lbl) lbl.textContent = st.colorIntensity + '%';
        savePetaPrefs();
        drawChoroplethHexCanvas();
    };

    window.onSliderRadiusPetaCBL = function (val) {
        let st = window._petaSebaranState;
        st.spreadRadius = Number(val) || 100;
        let lbl = document.getElementById('peta-lbl-radius');
        if (lbl) lbl.textContent = st.spreadRadius + 'px';
        savePetaPrefs();
        drawChoroplethHexCanvas();
    };

    window.onChangeCustomFeedColorPetaCBL = function (pakanName, hexVal) {
        let st = window._petaSebaranState;
        let low = String(pakanName || '').trim().toLowerCase();
        if (!low || !hexVal) return;
        st.customColors = st.customColors || {};
        st.customColors[low] = hexVal;
        st.feedColorMap[pakanName] = hexVal;
        (st.feedCatalog || []).forEach(f => { if (f.pakan === pakanName) f.color = hexVal; });
        savePetaPrefs();
        renderPetaSebaranVisualCBL(false);
    };

    window.resetCustomFeedColorsPetaCBL = function () {
        let st = window._petaSebaranState;
        st.customColors = {};
        let fbIdx = 0;
        (st.feedCatalog || []).forEach(f => {
            f.color = resolveFeedColor(f.pakan, fbIdx);
            if (!CUSTOM_FEED_COLORS[f.pakan.toLowerCase()]) fbIdx++;
            st.feedColorMap[f.pakan] = f.color;
        });
        savePetaPrefs();
        renderFeedColorEditorPetaCBL();
        renderPetaSebaranVisualCBL(false);
    };

    window.toggleVillageLabelsPetaCBL = function () {
        let st = window._petaSebaranState;
        st.showVillageLabels = !st.showVillageLabels;
        savePetaPrefs();
        syncPetaSettingsDrawerUI();
        renderPetaSebaranVisualCBL(false);
    };

    window.toggleFullscreenPetaSebaranCBL = function () {
        let st = window._petaSebaranState;
        let wrap = document.getElementById('cbl-peta-map-stage-wrap');
        let fsBar = document.getElementById('cbl-peta-fs-bar');
        if (!wrap) return;
        st.isFullscreen = !st.isFullscreen;
        wrap.classList.toggle('cbl-peta-fullscreen-active', st.isFullscreen);
        if (fsBar) fsBar.classList.toggle('hidden', !st.isFullscreen);
        setTimeout(() => {
            st.map?.invalidateSize();
            drawChoroplethHexCanvas();
        }, 120);
    };

    window.setTableTabPetaSebaranCBL = function (tab) {
        let st = window._petaSebaranState;
        st.tableTab = tab === 'desa' ? 'desa' : 'kandang';
        document.querySelectorAll('[data-peta-table-tab]').forEach(btn => {
            let act = btn.getAttribute('data-peta-table-tab') === st.tableTab;
            btn.style.background = act ? '#0f172a' : '#ffffff';
            btn.style.color = act ? '#ffffff' : '#334155';
            btn.style.border = act ? 'none' : '1px solid #cbd5e1';
            btn.style.fontWeight = act ? '800' : '700';
        });
        document.getElementById('peta-table-kandang-wrap')?.classList.toggle('hidden', st.tableTab !== 'kandang');
        document.getElementById('peta-table-desa-wrap')?.classList.toggle('hidden', st.tableTab !== 'desa');
        let sortEl = document.getElementById('peta-sebaran-sort');
        if (sortEl) sortEl.style.display = st.tableTab === 'kandang' ? '' : 'none';
    };

    window.fokusDesaDiPetaCBL = function (desaId) {
        let st = window._petaSebaranState;
        let layer = st.desaLayerById?.[desaId];
        if (layer && st.map) {
            document.getElementById('cbl-peta-sebaran-canvas')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
            st.map.fitBounds(layer.getBounds(), { padding: [50, 50], maxZoom: 15 });
            let reg = (st.desaRanking || []).find(d => String(d.id) === String(desaId));
            if (reg) showRegionHoverTooltip(reg);
        }
    };

    window.bukaModalExportPresentasiPetaCBL = function () {
        let existing = document.getElementById('modal-export-peta-cbl');
        if (existing) existing.remove();
        let modal = document.createElement('div');
        modal.id = 'modal-export-peta-cbl';
        modal.style.cssText = 'position:fixed; inset:0; z-index:10050; background:rgba(15,23,42,0.55); backdrop-filter:blur(4px); display:flex; align-items:center; justify-content:center; padding:16px;';
        modal.innerHTML = `
            <div style="background:#ffffff; border-radius:16px; max-width:410px; width:100%; padding:18px; box-shadow:0 24px 60px rgba(15,23,42,0.28); border:1px solid #e2e8f0;">
                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
                    <div style="font-size:15px; font-weight:800; color:#0f172a;">Export Peta untuk Presentasi</div>
                    <button type="button" onclick="document.getElementById('modal-export-peta-cbl')?.remove()" style="background:#f1f5f9; border:none; width:28px; height:28px; border-radius:8px; cursor:pointer; font-weight:800; color:#475569;">✕</button>
                </div>
                <div style="font-size:12px; color:#475569; line-height:1.5; margin-bottom:14px;">
                    Hasil export otomatis menyertakan <b>Header PT CBL</b>, tampilan peta saat ini (beserta batas desa &amp; warna pakan), <b>KPI Ringkas</b>, <b>Legenda Warna</b>, dan <b>Top 5 Desa</b> dalam 1 slide rapi.
                </div>
                <div style="display:flex; flex-direction:column; gap:8px;">
                    <button type="button" onclick="downloadPresentationPngPetaCBL()" style="width:100%; padding:11px 14px; border-radius:10px; border:none; background:#15803d; color:#ffffff; font-size:12.5px; font-weight:800; cursor:pointer; display:flex; align-items:center; justify-content:center; gap:7px;">
                        <span class="material-symbols-outlined" style="font-size:18px;">image</span> Download PNG HD (16:9 Slide / PowerPoint / WA)
                    </button>
                    <button type="button" onclick="printPresentationPdfPetaCBL()" style="width:100%; padding:11px 14px; border-radius:10px; border:1.5px solid #0f172a; background:#ffffff; color:#0f172a; font-size:12.5px; font-weight:800; cursor:pointer; display:flex; align-items:center; justify-content:center; gap:7px;">
                        <span class="material-symbols-outlined" style="font-size:18px;">print</span> Cetak / Simpan PDF (A4 Landscape 1 Halaman)
                    </button>
                </div>
            </div>
        `;
        document.body.appendChild(modal);
    };

    window.downloadPresentationPngPetaCBL = async function () {
        document.getElementById('modal-export-peta-cbl')?.remove();
        let c = await generatePresentationSlideCanvasPetaCBL();
        if (!c) return;
        try {
            let link = document.createElement('a');
            let dt = new Date().toISOString().slice(0, 10);
            link.download = `Peta_Sebaran_Pakan_CBL_${dt}.png`;
            link.href = c.toDataURL('image/png');
            link.click();
        } catch (err) {
            alert('Gagal mengekspor PNG (coba ganti tema peta ke Polos jika browser memblokir tile).');
        }
    };

    window.printPresentationPdfPetaCBL = async function () {
        document.getElementById('modal-export-peta-cbl')?.remove();
        let c = await generatePresentationSlideCanvasPetaCBL();
        if (!c) return;
        let dataUrl = '';
        try { dataUrl = c.toDataURL('image/png'); } catch (e) {
            alert('Gagal membuat gambar cetak. Coba aktifkan tema peta Polos lalu cetak lagi.');
            return;
        }
        let win = window.open('', '_blank', 'width=1200,height=800');
        if (!win) { alert('Popup diblokir browser — izinkan popup untuk mencetak PDF.'); return; }
        win.document.write(`<!DOCTYPE html><html><head><title>Peta Sebaran Pakan PT CBL</title>
            <style>@page { size: A4 landscape; margin: 6mm; } body { margin:0; padding:0; display:flex; align-items:center; justify-content:center; background:#fff; } img { width:100%; height:auto; max-height:100vh; object-fit:contain; }</style>
            </head><body><img src="${dataUrl}" onload="setTimeout(()=>{window.print();}, 250);" /></body></html>`);
        win.document.close();
    };

    window.setVisualModePetaSebaranCBL = function (mode) {
        let st = window._petaSebaranState;
        st.visualMode = mode || 'choropleth';
        document.querySelectorAll('[data-peta-mode]').forEach(btn => {
            let active = btn.getAttribute('data-peta-mode') === st.visualMode;
            btn.style.background = active ? (st.visualMode === 'choropleth' ? '#0f172a' : '#15803d') : '#ffffff';
            btn.style.color = active ? '#ffffff' : '#334155';
            btn.style.border = active ? 'none' : '1px solid #cbd5e1';
            btn.style.fontWeight = active ? '800' : '700';
        });
        renderPetaSebaranVisualCBL(false);
    };

    window.toggleSticksPetaSebaranCBL = function () {
        let st = window._petaSebaranState;
        st.showSticks = !st.showSticks;
        savePetaPrefs();
        syncPetaSettingsDrawerUI();
        renderPetaSebaranVisualCBL(false);
    };

    window.onChangePakanFilterPetaSebaranCBL = function (val) {
        let st = window._petaSebaranState;
        if (!val || val === 'ALL') {
            st.selectedFeeds = [];
            st.pakanFilter = 'ALL';
        } else {
            st.selectedFeeds = [val];
            st.pakanFilter = val;
        }
        renderPetaSebaranVisualCBL(true);
    };

    window.toggleQuickFeedFilterPetaCBL = function (pakanName) {
        let st = window._petaSebaranState;
        if (pakanName === 'ALL') {
            st.selectedFeeds = [];
        } else {
            let idx = (st.selectedFeeds || []).indexOf(pakanName);
            if (idx >= 0) st.selectedFeeds.splice(idx, 1);
            else st.selectedFeeds.push(pakanName);
        }
        st.pakanFilter = st.selectedFeeds.length === 1 ? st.selectedFeeds[0] : 'ALL';
        let sel = document.getElementById('peta-sebaran-filter-pakan');
        if (sel) sel.value = st.pakanFilter;
        renderPetaSebaranVisualCBL(false);
    };

    window.clearSelectedFeedsPetaCBL = function () {
        let st = window._petaSebaranState;
        st.selectedFeeds = [];
        st.pakanFilter = 'ALL';
        let sel = document.getElementById('peta-sebaran-filter-pakan');
        if (sel) sel.value = 'ALL';
        renderPetaSebaranVisualCBL(false);
    };

    window.onChangeFilterPetaSebaranCBL = function () { loadAndRenderPetaSebaranCBL(false); };

    window.setStatusFilterPetaSebaranCBL = function (mode) {
        window._petaSebaranState.statusFilter = mode || 'all';
        document.querySelectorAll('[data-peta-chip]').forEach(btn => {
            let active = btn.getAttribute('data-peta-chip') === window._petaSebaranState.statusFilter;
            btn.style.background = active ? '#0f172a' : '#ffffff';
            btn.style.color = active ? '#ffffff' : (btn.getAttribute('data-peta-chip') === 'aktif' ? '#15803d' : (btn.getAttribute('data-peta-chip') === 'piutang_telat' ? '#dc2626' : (btn.getAttribute('data-peta-chip') === 'lama_order' ? '#b45309' : '#0f172a')));
            btn.style.borderColor = active ? '#0f172a' : '#cbd5e1';
        });
        renderPetaSebaranVisualCBL(false);
    };

    window.onSearchPetaSebaranCBL = function (val) {
        window._petaSebaranState.search = val || '';
        renderPetaSebaranVisualCBL(false);
    };

    window.onSortPetaSebaranCBL = function (val) {
        window._petaSebaranState.sortBy = val || 'kg';
        renderPetaSebaranVisualCBL(false);
    };

    window.fitSemuaTitikPetaSebaranCBL = function () { renderPetaSebaranVisualCBL(true); };

    window.fokusTitikKonsumenDiPetaCBL = function (key) {
        let st = window._petaSebaranState;
        let it = (st.items || []).find(x => x.key === key);
        let marker = st.markerByKey?.[key];
        if (it && st.map) {
            document.getElementById('cbl-peta-sebaran-canvas')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
            st.map.flyTo([it.lat, it.lng], 15, { duration: 0.6 });
            setTimeout(() => { marker?.openPopup(); }, 620);
        }
    };

    window.bukaAnalisaKonsumenDariPetaCBL = function (encodedNama) {
        let nama = decodeURIComponent(encodedNama || '');
        if (!nama) return;
        if (typeof switchTabAnalytics === 'function') switchTabAnalytics('konsumen');
        let inp = document.getElementById('analytics_relasi');
        if (inp) {
            inp.value = nama;
            inp.dispatchEvent(new Event('change'));
        }
        if (typeof tarikDataKonsumen === 'function') tarikDataKonsumen(nama);
        else if (typeof analisaKonsumenSpesifik === 'function') analisaKonsumenSpesifik();
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', ensurePetaSebaranAnalyticsUI);
    } else {
        ensurePetaSebaranAnalyticsUI();
    }
})();
