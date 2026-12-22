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
