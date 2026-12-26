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
 * PETA SEBARAN KANDANG PELANGGAN INTERAKTIF (LEAFLET — ANALYTICS TAB KE-4)
 * ============================================================================ */
(function () {
    const GUDANG_LAT = typeof LAT_GUDANG_CBL !== 'undefined' ? LAT_GUDANG_CBL : -6.905623;
    const GUDANG_LNG = typeof LNG_GUDANG_CBL !== 'undefined' ? LNG_GUDANG_CBL : 107.801685;
    const INTERNAL_ENTITIES = new Set(['bx', 'domba', 'rd', 'rl', 'darbun', 'laktasi', 'kapalang', 'dewasa', 'jantan', 'pedet', 'kerbau', 'bunting', 'kambing', 'kandang', 'kandang pm', 'kandang spn', 'rph', 'spn', 'pm', 'cibulakan', 'gudang pm', 'gudang spn', 'gudang rph']);

    window._petaSebaranState = {
        map: null,
        markersLayer: null,
        markerByKey: {},
        period: '30_hari',
        statusFilter: 'all',
        search: '',
        sortBy: 'kg',
        items: [],
        unmappedActive: [],
        lastLoadedKey: ''
    };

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
                <div style="background:#ffffff; border:1px solid #e2e8f0; border-radius:14px; padding:14px; margin-bottom:14px; box-shadow:0 2px 8px rgba(15,23,42,0.03);">
                    <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:12px;">
                        <div>
                            <div style="font-size:14px; font-weight:800; color:#0f172a; display:flex; align-items:center; gap:6px;">
                                <span class="material-symbols-outlined" style="color:#15803d; font-size:20px;">map</span>
                                Peta Sebaran Kandang &amp; Pelanggan CBL
                            </div>
                            <div style="font-size:11px; color:#64748b; margin-top:2px;">Klik titik pin untuk melihat tonase, pakan favorit, jarak rute, &amp; status piutang real-time.</div>
                        </div>
                        <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                            <select id="peta-sebaran-periode" onchange="onChangeFilterPetaSebaranCBL(true)"
                                style="width:auto; padding:7px 10px; font-size:11.5px; font-weight:700; border-radius:9px; border:1px solid #cbd5e1; background:#f8fafc; color:#0f172a; cursor:pointer;">
                                <option value="bulan_ini">Bulan Ini</option>
                                <option value="30_hari" selected>30 Hari Terakhir</option>
                                <option value="90_hari">3 Bulan Terakhir</option>
                                <option value="tahun_ini">Tahun Ini</option>
                            </select>
                            <button type="button" onclick="fitSemuaTitikPetaSebaranCBL()" title="Tampilkan semua titik"
                                style="background:#f8fafc; color:#334155; border:1px solid #cbd5e1; padding:7px 10px; border-radius:9px; font-size:11px; font-weight:800; cursor:pointer; display:inline-flex; align-items:center; gap:4px;">
                                <span class="material-symbols-outlined" style="font-size:15px;">fit_screen</span> Semua Titik
                            </button>
                            <button type="button" onclick="loadAndRenderPetaSebaranCBL(true)" title="Segarkan data peta"
                                style="background:#15803d; color:#ffffff; border:none; padding:7px 11px; border-radius:9px; font-size:11px; font-weight:800; cursor:pointer; display:inline-flex; align-items:center; gap:4px;">
                                <span class="material-symbols-outlined" style="font-size:15px;">refresh</span> Segarkan
                            </button>
                        </div>
                    </div>

                    <!-- KPI Ringkasan Peta -->
                    <div id="peta-sebaran-kpi-grid" style="display:grid; grid-template-columns:repeat(auto-fit, minmax(150px, 1fr)); gap:8px; margin-bottom:12px;"></div>

                    <!-- Filter Kategori Pin & Cari Nama -->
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
                            <input type="text" id="peta-sebaran-search" placeholder="Cari peternak di peta..."
                                oninput="onSearchPetaSebaranCBL(this.value)"
                                style="width:100%; padding:7px 11px; font-size:11.5px; border-radius:9px; border:1px solid #cbd5e1; background:#f8fafc;">
                        </div>
                    </div>

                    <!-- Kanvas Peta Leaflet -->
                    <div id="cbl-peta-sebaran-canvas"
                        style="width:100%; height:480px; border-radius:12px; border:1px solid #cbd5e1; overflow:hidden; background:#f1f5f9; position:relative; z-index:1;"></div>
                    <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-top:8px; font-size:10.5px; color:#64748b;">
                        <span>Lingkaran putus-putus: radius <b>5 Km</b> &amp; <b>15 Km</b> dari Gudang CBL • Titik bercentang putih = <b>GPS Terverifikasi</b></span>
                        <span id="peta-sebaran-status-note"></span>
                    </div>
                </div>

                <!-- Tabel Interaktif Pelanggan Terpetakan -->
                <div style="background:#ffffff; border:1px solid #e2e8f0; border-radius:14px; padding:14px; box-shadow:0 2px 8px rgba(15,23,42,0.03);">
                    <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:10px;">
                        <div style="font-size:13px; font-weight:800; color:#0f172a;">Daftar Titik Kandang (Klik baris untuk fokus ke peta)</div>
                        <select id="peta-sebaran-sort" onchange="onSortPetaSebaranCBL(this.value)"
                            style="width:auto; padding:5px 9px; font-size:11px; font-weight:700; border-radius:8px; border:1px solid #cbd5e1; background:#f8fafc;">
                            <option value="kg">Urut: Tonase Tertinggi</option>
                            <option value="piutang">Urut: Piutang Jatuh Tempo</option>
                            <option value="jarak">Urut: Jarak Terdekat</option>
                            <option value="idle">Urut: Terlama Belum Order</option>
                        </select>
                    </div>
                    <div style="overflow-x:auto;">
                        <table style="width:100%; border-collapse:collapse; font-size:11.5px;">
                            <thead>
                                <tr style="background:#f8fafc; border-bottom:1.5px solid #e2e8f0; color:#475569; text-align:left;">
                                    <th style="padding:8px;">Konsumen</th>
                                    <th style="padding:8px;">Rute Gudang</th>
                                    <th style="padding:8px; text-align:right;">Volume Periode</th>
                                    <th style="padding:8px;">Pakan Utama</th>
                                    <th style="padding:8px;">Order Terakhir</th>
                                    <th style="padding:8px; text-align:right;">Status Piutang</th>
                                </tr>
                            </thead>
                            <tbody id="peta-sebaran-tbody"></tbody>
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
            try {
                src = JSON.parse(localStorage.getItem('piutang_ptcbl_cache') || '{}');
            } catch (e) { src = {}; }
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
        if (period === 'bulan_ini') {
            return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-01`;
        }
        if (period === '90_hari') {
            let d = new Date(now.getTime() - 90 * 86400000);
            return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
        }
        if (period === 'tahun_ini') {
            return `${now.getFullYear()}-01-01`;
        }
        let d30 = new Date(now.getTime() - 30 * 86400000);
        return `${d30.getFullYear()}-${pad(d30.getMonth() + 1)}-${pad(d30.getDate())}`;
    }

    function initLeafletInstanceIfNeeded() {
        let st = window._petaSebaranState;
        let canvas = document.getElementById('cbl-peta-sebaran-canvas');
        if (!canvas || typeof L === 'undefined') return null;

        if (!st.map) {
            st.map = L.map(canvas, { zoomControl: true }).setView([GUDANG_LAT, GUDANG_LNG], 12);
            L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
                maxZoom: 19,
                attribution: '&copy; OpenStreetMap'
            }).addTo(st.map);

            // Zona radius 5 Km & 15 Km dari Gudang CBL
            L.circle([GUDANG_LAT, GUDANG_LNG], {
                radius: 5000,
                color: '#15803d',
                weight: 1,
                dashArray: '5,6',
                fillColor: '#15803d',
                fillOpacity: 0.03,
                interactive: false
            }).addTo(st.map);
            L.circle([GUDANG_LAT, GUDANG_LNG], {
                radius: 15000,
                color: '#64748b',
                weight: 1,
                dashArray: '4,6',
                fillOpacity: 0,
                interactive: false
            }).addTo(st.map);

            // Pin Pusat Gudang CBL
            let gudangIcon = L.divIcon({
                className: 'cbl-gudang-pin',
                html: `<div style="width:34px; height:34px; border-radius:10px; background:#0f172a; color:#ffffff; border:2.5px solid #ffffff; box-shadow:0 6px 14px rgba(15,23,42,0.35); display:flex; align-items:center; justify-content:center;"><span class="material-symbols-outlined" style="font-size:19px;">warehouse</span></div>`,
                iconSize: [34, 34],
                iconAnchor: [17, 17]
            });
            L.marker([GUDANG_LAT, GUDANG_LNG], { icon: gudangIcon, zIndexOffset: 1000 })
                .addTo(st.map)
                .bindPopup(`<div style="font-weight:800; color:#0f172a; font-size:13px;">Gudang Pusat PT CBL</div><div style="font-size:11px; color:#64748b;">Titik pusat keberangkatan armada pakan</div>`, { className: 'cbl-leaflet-popup' });

            st.markersLayer = L.layerGroup().addTo(st.map);
        }
        setTimeout(() => { st.map?.invalidateSize(); }, 80);
        return st.map;
    }

    async function loadAndRenderPetaSebaranCBL(force = false) {
        ensurePetaSebaranAnalyticsUI();
        let st = window._petaSebaranState;
        let selP = document.getElementById('peta-sebaran-periode');
        if (selP) st.period = selP.value || '30_hari';

        let noteEl = document.getElementById('peta-sebaran-status-note');
        if (noteEl) noteEl.innerHTML = 'Memuat data titik kandang & transaksi...';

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
                    .then(r => r.ok ? r.json() : []).catch(() => [])
            ]);

            // Fallback koordinat dari riwayat trip jika belum tersimpan di master_relasi
            let fallbackTripCoords = {};
            (Array.isArray(tripGpsRows) ? tripGpsRows : []).forEach(tr => {
                let la = parseFloat(tr.lat_end), ln = parseFloat(tr.lng_end);
                if (!la || !ln) return;
                let mArr = typeof parseManifestSafe === 'function' ? parseManifestSafe(tr) : (Array.isArray(tr.manifest_items) ? tr.manifest_items : []);
                let rName = mArr[0]?.relasi || '';
                let rKey = String(rName || '').trim().toLowerCase();
                if (rKey && !fallbackTripCoords[rKey]) {
                    fallbackTripCoords[rKey] = { lat: la, lng: ln, nama: rName };
                }
            });

            // Agregasi transaksi per konsumen
            let txStatsByKey = {};
            (Array.isArray(txRows) ? txRows : []).forEach(row => {
                if (isInternalOrMutasiRow(row.relasi, row.catatan, row.status, row.cabang)) return;
                let rName = String(row.relasi || '').trim();
                let key = rName.toLowerCase();
                let qty = parseFloat(row.qty) || 0;
                if (qty <= 0) return;

                if (!txStatsByKey[key]) {
                    txStatsByKey[key] = {
                        nama: rName,
                        totalKg: 0,
                        datesSet: new Set(),
                        pakanMap: {},
                        lastOrderDate: ''
                    };
                }
                let rec = txStatsByKey[key];
                if (row.tanggal && (!rec.lastOrderDate || row.tanggal > rec.lastOrderDate)) {
                    rec.lastOrderDate = row.tanggal;
                }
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
                let pakanTop = Object.entries(txObj?.pakanMap || {})
                    .sort((a, b) => b[1] - a[1])
                    .slice(0, 4)
                    .map(([pName, pKg]) => ({ pakan: pName, kg: Math.round(pKg) }));

                if (!lat || !lng) {
                    if (totalKg > 0 || ptg.telat > 0) {
                        unmappedActive.push({ nama: displayNama, totalKg, orderCount, piutangTelat: ptg.telat });
                    }
                    return;
                }

                let regGps = typeof window.getGpsVerifiedInfoCBL === 'function' ? window.getGpsVerifiedInfoCBL(displayNama) : null;
                let estRute = typeof window.estimasiJarakDanMenitDariGudangCBL === 'function'
                    ? window.estimasiJarakDanMenitDariGudangCBL(lat, lng, displayNama)
                    : { jarakKm: 0, estMenit: 0, verified: false };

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
                    alamat: regGps?.address || relObj?.alamat || '',
                    postcode: regGps?.postcode || '',
                    wa: relObj?.wa || relObj?.hp || relObj?.no_hp || relObj?.telepon || '',
                    jarakKm: estRute.jarakKm || 0,
                    estMenit: estRute.estMenit || 0,
                    totalKg,
                    orderCount,
                    lastDate,
                    daysIdle,
                    pakanTop,
                    piutangSisa: Math.round(ptg.sisa || 0),
                    piutangTelat: Math.round(ptg.telat || 0),
                    statusPin
                });
            });

            st.items = mappedItems;
            st.unmappedActive = unmappedActive.sort((a, b) => b.totalKg - a.totalKg);
            renderPetaSebaranVisualCBL(true);
            if (noteEl) noteEl.innerText = `Menampilkan ${mappedItems.length} titik GPS kandang`;
        } catch (err) {
            console.error('Gagal memuat Peta Sebaran:', err);
            if (noteEl) noteEl.innerText = 'Gagal memuat sebagian data peta';
        }
    }

    function renderPetaSebaranVisualCBL(autoFit = false) {
        let st = window._petaSebaranState;
        let nf = new Intl.NumberFormat('id-ID');
        let all = st.items || [];

        // 1. Update KPI Cards
        let kpiBox = document.getElementById('peta-sebaran-kpi-grid');
        if (kpiBox) {
            let verifiedCnt = all.filter(i => i.verified).length;
            let aktifList = all.filter(i => i.totalKg > 0);
            let sumKg = aktifList.reduce((s, i) => s + i.totalKg, 0);
            let telatList = all.filter(i => i.piutangTelat > 100);
            let sumTelat = telatList.reduce((s, i) => s + i.piutangTelat, 0);
            let idleCnt = all.filter(i => i.daysIdle !== null && i.daysIdle > 14).length;

            kpiBox.innerHTML = `
                <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:11px; padding:10px 12px;">
                    <div style="font-size:10px; font-weight:700; color:#64748b; text-transform:uppercase;">Titik Kandang Terpetakan</div>
                    <div class="cbl-stat-val" style="font-size:17px; font-weight:800; color:#0f172a; margin-top:2px;">${all.length} Titik</div>
                    <div style="font-size:10px; color:#15803d; font-weight:700; margin-top:1px;">${verifiedCnt} GPS Terverifikasi</div>
                </div>
                <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:11px; padding:10px 12px;">
                    <div style="font-size:10px; font-weight:700; color:#64748b; text-transform:uppercase;">Aktif Beli (Periode)</div>
                    <div class="cbl-stat-val" style="font-size:17px; font-weight:800; color:#15803d; margin-top:2px;">${aktifList.length} Pelanggan</div>
                    <div style="font-size:10px; color:#475569; font-weight:600; margin-top:1px;">Total ${nf.format(sumKg)} Kg</div>
                </div>
                <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:11px; padding:10px 12px;">
                    <div style="font-size:10px; font-weight:700; color:#64748b; text-transform:uppercase;">Piutang Jatuh Tempo</div>
                    <div class="cbl-stat-val" style="font-size:17px; font-weight:800; color:${telatList.length > 0 ? '#dc2626' : '#15803d'}; margin-top:2px;">${telatList.length} Titik</div>
                    <div style="font-size:10px; color:#64748b; font-weight:600; margin-top:1px;">Rp ${nf.format(sumTelat)}</div>
                </div>
                <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:11px; padding:10px 12px;">
                    <div style="font-size:10px; font-weight:700; color:#64748b; text-transform:uppercase;">&gt;14 Hari Belum Repeat</div>
                    <div class="cbl-stat-val" style="font-size:17px; font-weight:800; color:${idleCnt > 0 ? '#b45309' : '#0f172a'}; margin-top:2px;">${idleCnt} Pelanggan</div>
                    <div style="font-size:10px; color:#64748b; font-weight:600; margin-top:1px;">Potensi follow-up stok</div>
                </div>
            `;
        }

        // 2. Filter items
        let q = String(st.search || '').trim().toLowerCase();
        let filtered = all.filter(it => {
            if (st.statusFilter !== 'all' && it.statusPin !== st.statusFilter) return false;
            if (q) {
                let hay = `${it.nama} ${it.alamat} ${it.pakanTop.map(p => p.pakan).join(' ')}`.toLowerCase();
                if (!hay.includes(q)) return false;
            }
            return true;
        });

        // Sort
        filtered.sort((a, b) => {
            if (st.sortBy === 'piutang') return (b.piutangTelat - a.piutangTelat) || (b.piutangSisa - a.piutangSisa) || (b.totalKg - a.totalKg);
            if (st.sortBy === 'jarak') return (a.jarakKm || 999) - (b.jarakKm || 999);
            if (st.sortBy === 'idle') return (b.daysIdle ?? -1) - (a.daysIdle ?? -1);
            return (b.totalKg - a.totalKg) || (a.jarakKm - b.jarakKm);
        });

        // 3. Render Markers
        let map = initLeafletInstanceIfNeeded();
        st.markerByKey = {};
        if (map && st.markersLayer) {
            st.markersLayer.clearLayers();
            let boundsPts = [[GUDANG_LAT, GUDANG_LNG]];

            const colorByStatus = {
                aktif: '#16a34a',
                piutang_telat: '#dc2626',
                lama_order: '#d97706',
                pasif: '#64748b'
            };

            filtered.forEach(it => {
                let col = colorByStatus[it.statusPin] || '#64748b';
                let sz = it.totalKg >= 5000 ? 28 : (it.totalKg >= 1500 ? 24 : 20);
                let innerDot = it.verified
                    ? `<span style="color:#ffffff; font-size:${Math.max(10, sz - 11)}px; font-weight:900; line-height:1;">✓</span>`
                    : `<span style="width:6px; height:6px; border-radius:50%; background:rgba(255,255,255,0.85); display:block;"></span>`;

                let pinIcon = L.divIcon({
                    className: 'cbl-cust-pin',
                    html: `<div title="${it.nama}" style="width:${sz}px; height:${sz}px; border-radius:50%; background:${col}; border:2.5px solid #ffffff; box-shadow:0 3px 10px rgba(15,23,42,0.3); display:flex; align-items:center; justify-content:center; cursor:pointer;">${innerDot}</div>`,
                    iconSize: [sz, sz],
                    iconAnchor: [Math.round(sz / 2), Math.round(sz / 2)]
                });

                let pakanHtml = it.pakanTop.length > 0
                    ? it.pakanTop.map(p => `<div style="display:flex; justify-content:space-between; gap:8px;"><span>• ${p.pakan}</span><b>${nf.format(p.kg)} Kg</b></div>`).join('')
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
                    <div style="min-width:235px; max-width:275px; font-size:11.5px; color:#1e293b;">
                        <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:6px; margin-bottom:4px;">
                            <div style="font-size:14px; font-weight:800; color:#0f172a;">${it.nama}</div>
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
                                <span style="font-size:10.5px; color:#64748b; font-weight:700;">Volume Periode</span>
                                <span style="font-size:12.5px; font-weight:800; color:#15803d;">${nf.format(it.totalKg)} Kg (${it.orderCount}×)</span>
                            </div>
                            <div style="font-size:10.5px; color:#334155; line-height:1.45;">${pakanHtml}</div>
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

                let marker = L.marker([it.lat, it.lng], { icon: pinIcon })
                    .bindPopup(popupHtml, { className: 'cbl-leaflet-popup', maxWidth: 295 });
                st.markersLayer.addLayer(marker);
                st.markerByKey[it.key] = marker;
                boundsPts.push([it.lat, it.lng]);
            });

            if (autoFit && boundsPts.length > 1) {
                map.fitBounds(boundsPts, { padding: [32, 32], maxZoom: 14 });
            }
        }

        // 4. Render Table Below Map
        let tbody = document.getElementById('peta-sebaran-tbody');
        if (tbody) {
            if (filtered.length === 0) {
                tbody.innerHTML = `<tr><td colspan="6" style="padding:20px; text-align:center; color:#94a3b8; font-style:italic;">Tidak ada titik kandang yang cocok dengan filter ini.</td></tr>`;
            } else {
                tbody.innerHTML = filtered.map(it => {
                    let topPkTxt = it.pakanTop.slice(0, 2).map(p => `${p.pakan} (${nf.format(p.kg)} Kg)`).join(', ') || '-';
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
                            <td style="padding:8px; font-weight:800; color:#0f172a;">
                                ${it.nama}
                                ${it.verified ? `<span title="GPS Terverifikasi" style="color:#15803d; font-size:11px;"> ✓</span>` : ''}
                            </td>
                            <td style="padding:8px; color:#475569; white-space:nowrap;">~${it.jarakKm} Km · ${it.estMenit} mnt</td>
                            <td style="padding:8px; text-align:right; font-weight:800; color:#15803d; white-space:nowrap;">${nf.format(it.totalKg)} Kg <span style="color:#64748b; font-weight:600;">(${it.orderCount}×)</span></td>
                            <td style="padding:8px; color:#334155; font-size:11px;">${topPkTxt}</td>
                            <td style="padding:8px; white-space:nowrap; font-size:11px;">${ordTxt}</td>
                            <td style="padding:8px; text-align:right; white-space:nowrap;">${ptgCell}</td>
                        </tr>
                    `;
                }).join('');
            }
        }

        // 5. Info konsumen aktif yang belum punya titik GPS
        let unmappedBox = document.getElementById('peta-sebaran-unmapped-box');
        if (unmappedBox) {
            if (st.unmappedActive.length > 0) {
                let namesPreview = st.unmappedActive.slice(0, 8).map(u => `<b>${u.nama}</b> (${nf.format(u.totalKg)} Kg)`).join(', ');
                unmappedBox.innerHTML = `
                    <div style="background:#f8fafc; border:1px dashed #cbd5e1; border-radius:10px; padding:9px 12px; font-size:11px; color:#475569;">
                        <b style="color:#0f172a;">${st.unmappedActive.length} Pelanggan Aktif belum memiliki titik GPS</b> (otomatis terpetakan saat sopir klik Selesai di kandang): ${namesPreview}${st.unmappedActive.length > 8 ? `, dan ${st.unmappedActive.length - 8} lainnya` : ''}.
                    </div>
                `;
            } else {
                unmappedBox.innerHTML = '';
            }
        }
    }

    window.ensurePetaSebaranAnalyticsUI = ensurePetaSebaranAnalyticsUI;
    window.loadAndRenderPetaSebaranCBL = loadAndRenderPetaSebaranCBL;

    window.openTabPetaSebaranCBL = function () {
        ensurePetaSebaranAnalyticsUI();
        let st = window._petaSebaranState;
        initLeafletInstanceIfNeeded();
        setTimeout(() => { st.map?.invalidateSize(); }, 120);
        if (st.items.length === 0) {
            loadAndRenderPetaSebaranCBL(false);
        }
    };

    window.onChangeFilterPetaSebaranCBL = function () {
        loadAndRenderPetaSebaranCBL(false);
    };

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

    window.fitSemuaTitikPetaSebaranCBL = function () {
        renderPetaSebaranVisualCBL(true);
    };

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
        if (typeof tarikDataKonsumen === 'function') {
            tarikDataKonsumen(nama);
        } else if (typeof analisaKonsumenSpesifik === 'function') {
            analisaKonsumenSpesifik();
        }
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', ensurePetaSebaranAnalyticsUI);
    } else {
        ensurePetaSebaranAnalyticsUI();
    }
})();
