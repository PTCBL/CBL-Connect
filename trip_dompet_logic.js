// ====================================================================
// 6. DOMPET DRIVER & KLAIM INSENTIF (SALDO BERJALAN & KARTU MUTASI)
// ====================================================================

let currentDompetFilter = 'bulanan';

// =========================================================================
// ATURAN CUT-OFF / TUTUP BUKU INSENTIF MUAT TANGGAL 25 (26 BLN LALU - 25 BLN INI)
// Khusus Desember 2026: 01 Des 2026 - 25 Des 2026 (karena sistem mulai 01 Des 2026)
// =========================================================================
const BULAN_SHORT_ID_CBL = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const BULAN_FULL_ID_CBL = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

function formatTglPendekIndoCBL(isoStr) {
    if (!isoStr || isoStr.length < 10) return '-';
    let [y, m, d] = isoStr.slice(0, 10).split('-').map(Number);
    if (!y || !m || !d) return isoStr;
    return `${String(d).padStart(2, '0')} ${BULAN_SHORT_ID_CBL[m - 1] || m} ${y}`;
}

function buildCutoffCycle25ByYM(year, month1To12) {
    let pad = n => String(n).padStart(2, '0');
    let endDate = `${year}-${pad(month1To12)}-25`;
    let startDate;
    if (year === 2026 && month1To12 === 12) {
        startDate = '2026-12-01';
    } else {
        let prevM = month1To12 - 1;
        let prevY = year;
        if (prevM < 1) { prevM = 12; prevY = year - 1; }
        startDate = `${prevY}-${pad(prevM)}-26`;
    }
    let nextM = month1To12 + 1;
    let nextY = year;
    if (nextM > 12) { nextM = 1; nextY = year + 1; }
    let nextEndDate = `${nextY}-${pad(nextM)}-25`;
    let shortRange = `${formatTglPendekIndoCBL(startDate)} – ${formatTglPendekIndoCBL(endDate)}`;
    let monthName = BULAN_FULL_ID_CBL[month1To12 - 1] || `Bln ${month1To12}`;
    return {
        key: `${year}-${pad(month1To12)}`,
        year,
        month: month1To12,
        startDate,
        endDate,
        shortRange,
        label: `${monthName} ${year} (${shortRange})`,
        nextUnlockDate: nextEndDate,
        nextUnlockLabel: formatTglPendekIndoCBL(nextEndDate)
    };
}
window.buildCutoffCycle25ByYM = buildCutoffCycle25ByYM;

function getLatestEligibleCutoffCycle25(refDate = new Date()) {
    let y = refDate.getFullYear();
    let m = refDate.getMonth() + 1;
    let d = refDate.getDate();
    if (d < 25) {
        m -= 1;
        if (m < 1) { m = 12; y -= 1; }
    }
    if (y < 2026 || (y === 2026 && m < 12)) {
        return buildCutoffCycle25ByYM(2026, 12);
    }
    return buildCutoffCycle25ByYM(y, m);
}
window.getLatestEligibleCutoffCycle25 = getLatestEligibleCutoffCycle25;

function getAvailableCutoffCycles25(refDate = new Date()) {
    let latestClosed = getLatestEligibleCutoffCycle25(refDate);
    let list = [];
    let y = 2026, m = 12;
    for (let guard = 0; guard < 36; guard++) {
        let cyc = buildCutoffCycle25ByYM(y, m);
        cyc.isClosed = true;
        list.push(cyc);
        if (y === latestClosed.year && m === latestClosed.month) break;
        m += 1;
        if (m > 12) { m = 1; y += 1; }
    }
    if (refDate.getDate() > 25) {
        let nm = latestClosed.month + 1;
        let ny = latestClosed.year;
        if (nm > 12) { nm = 1; ny += 1; }
        let running = buildCutoffCycle25ByYM(ny, nm);
        running.isClosed = false;
        running.label = `${BULAN_FULL_ID_CBL[nm - 1]} ${ny} (${running.shortRange}) [Berjalan]`;
        list.push(running);
    }
    return list.reverse();
}
window.getAvailableCutoffCycles25 = getAvailableCutoffCycles25;

function switchFilterDompetDriver(mode) {
    currentDompetFilter = mode;
    ['mingguan', 'bulanan', 'tahunan'].forEach(m => {
        let btn = document.getElementById(`btn-dompet-${m}`);
        if (btn) {
            btn.style.background = (m === mode) ? '#0f766e' : '#ffffff';
            btn.style.color = (m === mode) ? '#ffffff' : '#475569';
            btn.style.borderColor = (m === mode) ? '#0f766e' : '#cbd5e1';
        }
    });
    loadDompetDriver(mode);
}

function isUserInTrip(tr, userId) {
    if (!tr || !userId) return false;
    if (!isTripLayakSharingKru(tr)) return false;
    return getTripKruIds(tr).includes(Number(userId));
}

function hitungUpahSayaDiTrip(tr, userId) {
    if (!tr || !userId || !isTripLayakSharingKru(tr)) return { upah: 0, porsiKg: 0, tarif: 0, nKru: 0 };
    let kruIds = getTripKruIds(tr);
    let idx = kruIds.indexOf(Number(userId));
    if (idx === -1 || kruIds.length === 0) return { upah: 0, porsiKg: 0, tarif: 0, nKru: kruIds.length };

    let kg = parseFloat(tr.total_kg) || 0;
    let tarif = getTarifSharingKruPerKg(tr.tanggal);
    if (kg <= 0 || tarif <= 0) return { upah: 0, porsiKg: 0, tarif, nKru: kruIds.length };

    let nKru = kruIds.length;
    let poolRp = Math.round(kg * tarif);
    let perKru = Math.floor(poolRp / nKru);
    let sisa = poolRp - (perKru * nKru);
    let upah = perKru + (idx === nKru - 1 ? sisa : 0);
    let porsiKg = Math.round(kg / nKru);

    return { upah, porsiKg, tarif, nKru };
}

window._dompetKruState = {
    saldoTabunganAktif: 0,
    saldoBisaDiajukan: 0,
    totalHakAll: 0,
    totalSudahCair: 0,
    totalMenunggu: 0,
    myClaims: [],
    modalTarget: null // { userId, nama, role, maxNominal, isAdminDirect }
};

async function loadDompetDriver(filterMode = currentDompetFilter) {
    let meUser = (window.tripState.cachedUsers || []).find(u => u.nama === activeUser);
    if (!meUser) return;
    let users = window.tripState.cachedUsers || [];
    let userDict = {};
    users.forEach(u => { userDict[u.id] = u.nama; });
    let nf = new Intl.NumberFormat('id-ID');

    let now = new Date();
    let pad = n => String(n).padStart(2, '0');
    let startDate, endDate, labelPeriode;

    if (filterMode === 'mingguan') {
        let dStart = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6);
        startDate = `${dStart.getFullYear()}-${pad(dStart.getMonth() + 1)}-${pad(dStart.getDate())}`;
        endDate = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
        labelPeriode = `7 Hari Terakhir (${dStart.getDate()}/${dStart.getMonth() + 1} - ${now.getDate()}/${now.getMonth() + 1}/${now.getFullYear()})`;
    } else if (filterMode === 'tahunan') {
        startDate = CUTOFF_SHARING_KRU_DATE;
        endDate = `${now.getFullYear() + 1}-12-31`;
        labelPeriode = `Semua (Sejak 01 Des 2026)`;
    } else {
        filterMode = 'bulanan';
        let lastDate = new Date(now.getFullYear(), now.getMonth() + 1, 0);
        startDate = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-01`;
        endDate = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(lastDate.getDate())}`;
        labelPeriode = now.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
    }

    let elLabelPeriode = document.getElementById('dompet-periode-label');
    if (elLabelPeriode) elLabelPeriode.innerText = labelPeriode;

    let supaHeaders = { 'apikey': SUPA_ANON_KEY, 'Authorization': `Bearer ${SUPA_ANON_KEY}` };
    let urlAllCutoff = `${SUPA_URL}/rest/v1/trip_pengiriman?status_trip=eq.SELESAI&tanggal=gte.${CUTOFF_SHARING_KRU_DATE}&order=tanggal.desc,created_at.desc`;

    try {
        let [resAllTrips, allClaims] = await Promise.all([
            fetch(urlAllCutoff, { headers: supaHeaders }).then(r => r.ok ? r.json() : []),
            fetchSemuaKlaimInsentifKru()
        ]);

        let validAllTrips = (Array.isArray(resAllTrips) ? resAllTrips : []).filter(tr =>
            tr.armada !== KLAIM_KRU_ARMADA_SENTINEL &&
            tr.status_trip === 'SELESAI' &&
            isUserInTrip(tr, meUser.id)
        );
        window.tripState.cachedUnclaimedTrips = validAllTrips;

        let akumulasiAll = hitungAkumulasiInsentifPeriode(validAllTrips, users);
        let myAllData = akumulasiAll.userMap[meUser.id] || {
            totalKgMuat: 0, totalKgAntar: 0, totalKgAll: 0,
            upahMuatTotal: 0, totalBersih: 0, totalKm: 0, tripCount: 0
        };

        let myClaims = (allClaims || []).filter(k => k.user_id === meUser.id);
        let totalHakAll = myAllData.totalBersih || 0;
        let totalSudahCair = myClaims.filter(k => k.status === 'CAIR').reduce((s, k) => s + k.nominal, 0);
        let totalMenunggu = myClaims.filter(k => k.status === 'MENUNGGU').reduce((s, k) => s + k.nominal, 0);
        let saldoTabunganAktif = totalHakAll - totalSudahCair; // Total keseluruhan (termasuk tgl 26 s/d hari ini)

        // Hitung Saldo Siap Cair sesuai aturan Cut-Off Tgl 25 (terkunci sampai akhir tgl 25 terakhir)
        let eligibleCutoff = getLatestEligibleCutoffCycle25(now);
        let validCutoffTrips = validAllTrips.filter(tr => tr.tanggal && tr.tanggal <= eligibleCutoff.endDate);
        let akumCutoff = hitungAkumulasiInsentifPeriode(validCutoffTrips, users);
        let totalHakCutoff = akumCutoff.userMap[meUser.id]?.totalBersih || 0;
        let saldoCutoffBersih = totalHakCutoff - totalSudahCair; // Bisa negatif jika sempat cair lewat tgl 25
        let saldoBisaDiajukan = Math.max(0, saldoCutoffBersih - totalMenunggu);
        let saldoTerkunciBerjalan = Math.max(0, totalHakAll - totalHakCutoff);

        // Cek kuota pengajuan mandiri kru: maksimal 1x per siklus tutup buku (status MENUNGGU atau CAIR)
        let ymNow = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
        let klaimMandiriBulanIni = myClaims.filter(k => {
            if (k.jenis_klaim === 'UPAH_PANGGUL' || k.jenis_klaim === 'UPAH_GILING') return false;
            if (k.status !== 'MENUNGGU' && k.status !== 'CAIR') return false;
            if (k.periode_end && k.periode_end === eligibleCutoff.endDate) return true;
            let tglK = String(k.tanggal || k.tanggal_pengajuan || '').slice(0, 7);
            return tglK === ymNow && saldoBisaDiajukan <= 0;
        });
        let sudahAjukanBulanIni = klaimMandiriBulanIni.length > 0 && saldoBisaDiajukan <= 0;

        window._dompetKruState = {
            ...window._dompetKruState,
            saldoTabunganAktif,
            saldoBisaDiajukan,
            saldoTerkunciBerjalan,
            eligibleCutoff,
            totalHakAll,
            totalHakCutoff,
            totalSudahCair,
            totalMenunggu,
            myClaims,
            sudahAjukanBulanIni
        };

        // A. UPDATE KARTU SALDO TABUNGAN UTAMA
        let elSaldoUtama = document.getElementById('dompet-total-upah');
        if (saldoTabunganAktif < 0) {
            if (elSaldoUtama) {
                elSaldoUtama.innerText = `-Rp ${nf.format(Math.abs(saldoTabunganAktif))}`;
                elSaldoUtama.style.color = '#fef08a';
            }
        } else {
            if (elSaldoUtama) elSaldoUtama.style.color = '#ffffff';
            animateCountUp('dompet-total-upah', saldoTabunganAktif, 700);
        }
        let elHakAll = document.getElementById('dompet-total-hak-all');
        let elCairAll = document.getElementById('dompet-total-sudah-cair');
        let elLblSiap = document.getElementById('dompet-label-siap-cair');
        let elLblJalan = document.getElementById('dompet-label-berjalan');
        let shortStart = eligibleCutoff.startDate.slice(8, 10);
        let shortEnd = eligibleCutoff.endDate.slice(8, 10);
        let shortMonthEnd = BULAN_SHORT_ID_CBL[eligibleCutoff.month - 1] || '';
        let nextMObj = BULAN_SHORT_ID_CBL[Number(eligibleCutoff.nextUnlockDate.slice(5, 7)) - 1] || '';
        if (elLblSiap) elLblSiap.innerText = `Saldo Siap Dicairkan (${shortStart}–${shortEnd} ${shortMonthEnd})`;
        if (elLblJalan) elLblJalan.innerText = `Saldo Berjalan (Terkunci s/d 25 ${nextMObj})`;
        if (elHakAll) elHakAll.innerText = `Rp ${nf.format(saldoBisaDiajukan)}`;
        if (elCairAll) elCairAll.innerText = `Rp ${nf.format(saldoTerkunciBerjalan)}`;

        let pendingBanner = document.getElementById('dompet-pending-claim-banner');
        if (pendingBanner) {
            let infoCutoffHtml = `<div style="font-size:10.5px; margin-top:2px; opacity:0.95;">` +
                `🟢 Siap Cair (s/d ${eligibleCutoff.shortRange.split('–')[1]?.trim() || eligibleCutoff.endDate}): <b>Rp ${nf.format(saldoBisaDiajukan)}</b>` +
                (saldoTerkunciBerjalan > 0 ? ` &nbsp;·&nbsp; 🔒 Berjalan (cair setelah ${eligibleCutoff.nextUnlockLabel}): <b>Rp ${nf.format(saldoTerkunciBerjalan)}</b>` : '') +
                `</div>`;

            pendingBanner.classList.remove('hidden');
            if (saldoTabunganAktif < 0) {
                pendingBanner.innerHTML = `<span style="display:inline-flex; align-items:center; gap:4px; flex-wrap:wrap; justify-content:center; color:#fef08a;"><span class="material-symbols-outlined" style="font-size:15px;">info</span>Saldo penyesuaian <b>-Rp ${nf.format(Math.abs(saldoTabunganAktif))}</b> (otomatis terpotong dari insentif periode berikutnya)</span>`;
            } else if (totalMenunggu > 0) {
                pendingBanner.innerHTML = `<span style="display:inline-flex; align-items:center; gap:4px; flex-wrap:wrap; justify-content:center;"><span class="material-symbols-outlined" style="font-size:15px;">hourglass_top</span>Pengajuan pencairan menunggu ACC Admin: <b>Rp ${nf.format(totalMenunggu)}</b></span>${infoCutoffHtml}`;
            } else if (saldoBisaDiajukan > 0) {
                pendingBanner.innerHTML = `<span style="display:inline-flex; align-items:center; gap:4px; flex-wrap:wrap; justify-content:center;"><span class="material-symbols-outlined" style="font-size:15px;">event_available</span>Tutup Buku <b>${eligibleCutoff.shortRange}</b> siap dicairkan penuh (Rp ${nf.format(saldoBisaDiajukan)})</span>${saldoTerkunciBerjalan > 0 ? `<div style="font-size:10px; opacity:0.9; margin-top:2px;">🔒 Saldo berjalan Rp ${nf.format(saldoTerkunciBerjalan)} terkunci hingga tutup buku ${eligibleCutoff.nextUnlockLabel}</div>` : ''}`;
            } else {
                pendingBanner.innerHTML = `<span style="display:inline-flex; align-items:center; gap:4px; flex-wrap:wrap; justify-content:center;"><span class="material-symbols-outlined" style="font-size:15px;">lock_clock</span>Periode <b>${eligibleCutoff.shortRange}</b> sudah lunas.</span>${saldoTerkunciBerjalan > 0 ? `<div style="font-size:10px; opacity:0.9; margin-top:2px;">🔒 Saldo berjalan <b>Rp ${nf.format(saldoTerkunciBerjalan)}</b> bisa dicairkan setelah <b>${eligibleCutoff.nextUnlockLabel}</b></div>` : ''}`;
            }
        }

        let elRincianKgMuat = document.getElementById('dompet-rincian-kg-muat');
        if (elRincianKgMuat) elRincianKgMuat.innerText = `${nf.format(myAllData.totalKgMuat)} Kg`;
        let elRincianKgAntar = document.getElementById('dompet-rincian-kg-antar');
        if (elRincianKgAntar) elRincianKgAntar.innerText = `${nf.format(myAllData.totalKgAntar)} Kg`;
        let elRincianKgOtot = document.getElementById('dompet-rincian-kg-otot');
        if (elRincianKgOtot) elRincianKgOtot.innerText = `${nf.format(myAllData.totalKgAll)} Kg`;
        let elKmSaya = document.getElementById('dompet-km-saya');
        if (elKmSaya) elKmSaya.innerText = `${myAllData.totalKm} Km`;
        let elRincianRpOtot = document.getElementById('dompet-rincian-rp-otot');
        if (elRincianRpOtot) elRincianRpOtot.innerText = `Rp ${nf.format(saldoTabunganAktif)}`;

        // Legacy hidden IDs
        let elMuat = document.getElementById('dompet-upah-muat');
        if (elMuat) elMuat.innerText = `${nf.format(myAllData.totalKgAll)} Kg`;
        let elSubMuatKg = document.getElementById('dompet-sub-muat-kg');
        if (elSubMuatKg) elSubMuatKg.innerText = `(${myAllData.tripCount} Rit)`;
        let elNgantar = document.getElementById('dompet-estimasi-ngantar');
        if (elNgantar) elNgantar.innerText = `${myAllData.totalKm} Km`;
        let elOtot = document.getElementById('dompet-upah-otot');
        if (elOtot) elOtot.innerText = `Rp ${nf.format(saldoTabunganAktif)}`;
        let elTotalBersih = document.getElementById('dompet-total-bersih');
        if (elTotalBersih) elTotalBersih.innerText = `Rp ${nf.format(saldoTabunganAktif)}`;
        let elEstimasiJarak = document.getElementById('dompet-estimasi-jarak');
        if (elEstimasiJarak) elEstimasiJarak.innerText = `Rp ${nf.format(saldoTabunganAktif)}`;

        // B. RENDER BUKU MUTASI & RIWAYAT PENCAIRAN PERIODE TERPILIH (URUT KRONOLOGIS + RUNNING BALANCE)
        // Ikut tampilkan catatan Bongkar Masuk (status "Sudah Cair", tidak menambah saldo tabungan)
        let myAllBongkarTrips = (Array.isArray(resAllTrips) ? resAllTrips : []).filter(tr =>
            tr.armada !== KLAIM_KRU_ARMADA_SENTINEL &&
            tr.status_trip === 'SELESAI' &&
            getTripMetaInfo(tr).isBongkarMasuk &&
            getTripKruIds(tr).includes(meUser.id)
        );
        let myPeriodTrips = [
            ...validAllTrips.filter(tr => tr.tanggal >= startDate && tr.tanggal <= endDate),
            ...myAllBongkarTrips.filter(tr => tr.tanggal >= startDate && tr.tanggal <= endDate)
        ];
        let myPeriodClaims = myClaims.filter(k => (!k.tanggal) || (k.tanggal >= startDate && k.tanggal <= endDate));
        window.tripState.cachedPeriodTrips = myPeriodTrips;
        window.tripState.currentFilterLabel = labelPeriode;
        window.tripState.currentFilterMode = filterMode;

        // Hitung Saldo Awal sebelum periode terpilih agar running balance baris terbaru 100% cocok dengan Saldo Tabungan Aktif
        let saldoAwalPeriode = 0;
        validAllTrips.forEach(tr => {
            if (tr.tanggal && tr.tanggal < startDate) {
                saldoAwalPeriode += (hitungUpahSayaDiTrip(tr, meUser.id).upah || 0);
            }
        });
        myClaims.forEach(k => {
            if (k.status === 'CAIR' && k.tanggal && k.tanggal < startDate) {
                saldoAwalPeriode -= (parseFloat(k.nominal) || 0);
            }
        });

        let getEventSortKey = (tglStr, isoTs, fallbackOrder) => {
            let dPart = String(tglStr || '0000-00-00').slice(0, 10);
            let tPart = fallbackOrder || '00:00:00';
            if (isoTs) {
                let dt = new Date(isoTs);
                if (!isNaN(dt.getTime())) {
                    // Konversi jam ke WIB (UTC+7) agar urutan dalam 1 tanggal akurat
                    let wib = new Date(dt.getTime() + (7 * 60 * 60 * 1000));
                    tPart = wib.toISOString().slice(11, 19);
                }
            }
            return `${dPart} ${tPart}`;
        };

        let totalUpahPeriode = 0;
        let totalCairPeriode = myPeriodClaims.filter(k => k.status === 'CAIR').reduce((s, k) => s + k.nominal, 0);

        // Gabungkan semua Trip + Pencairan ke 1 timeline terpadu
        let timelineEvents = [];
        myPeriodTrips.forEach(tr => {
            let meta = getTripMetaInfo(tr);
            let isBongkarMasuk = meta.isBongkarMasuk;
            let upahSaya = 0, tarif = 0, nKru = Math.max(1, getTripKruIds(tr).length);
            if (!isBongkarMasuk) {
                let resU = hitungUpahSayaDiTrip(tr, meUser.id);
                upahSaya = resU.upah;
                tarif = resU.tarif;
                nKru = resU.nKru;
                totalUpahPeriode += upahSaya;
            }
            timelineEvents.push({
                kind: 'trip',
                tr,
                meta,
                isBongkarMasuk,
                upahSaya,
                tarif,
                nKru,
                sortKey: getEventSortKey(tr.tanggal, tr.waktu_selesai || tr.waktu_berangkat || tr.created_at, '12:00:00')
            });
        });
        myPeriodClaims.forEach(k => {
            timelineEvents.push({
                kind: 'claim',
                k,
                sortKey: getEventSortKey(k.tanggal, k.disetujui_pada || k.created_at, '23:59:00')
            });
        });

        // Urutkan kronologis NAIK (lama -> baru) untuk menghitung Running Balance per baris
        timelineEvents.sort((a, b) => a.sortKey.localeCompare(b.sortKey));
        let runningBal = saldoAwalPeriode;
        timelineEvents.forEach(ev => {
            if (ev.kind === 'trip') {
                if (!ev.isBongkarMasuk) runningBal += (ev.upahSaya || 0);
            } else if (ev.kind === 'claim') {
                if (ev.k.status === 'CAIR') runningBal -= (parseFloat(ev.k.nominal) || 0);
            }
            ev.saldoAfter = runningBal;
        });

        // Balik urutan (terbaru di atas) untuk ditampilkan di Buku Mutasi
        timelineEvents.reverse();

        let listRiwayat = document.getElementById('driver-riwayat-list');
        let tbodyRiwayat = document.getElementById('driver-riwayat-tbody');

        let formatSaldoChip = (bal) => {
            let isNeg = bal < 0;
            let txt = isNeg ? `-Rp ${nf.format(Math.abs(bal))}` : `Rp ${nf.format(bal)}`;
            let col = isNeg ? '#dc2626' : '#334155';
            let bg = isNeg ? '#fef2f2' : '#f1f5f9';
            let bdr = isNeg ? '#fecaca' : '#e2e8f0';
            return `<span style="display:inline-block; background:${bg}; color:${col}; border:1px solid ${bdr}; font-size:9.5px; font-weight:800; padding:1px 6px; border-radius:5px; margin-top:3px;">Saldo: ${txt}</span>`;
        };

        let unifiedCardsHtml = timelineEvents.map(ev => {
            if (ev.kind === 'claim') {
                let k = ev.k;
                let tglDisp = k.tanggal ? k.tanggal.split('-').reverse().slice(0, 2).join('/') : '-';
                let stCfg = k.status === 'CAIR'
                    ? { bg: '#dcfce7', color: '#15803d', icon: 'check_circle', label: 'Sudah Cair' }
                    : (k.status === 'DITOLAK'
                        ? { bg: '#fee2e2', color: '#b91c1c', icon: 'cancel', label: 'Ditolak' }
                        : { bg: '#fef3c7', color: '#b45309', icon: 'hourglass_top', label: 'Menunggu Admin' });
                return `
                    <div style="display:flex; align-items:center; justify-content:space-between; padding:11px 14px; border-bottom:1px solid #f1f5f9; background:#fefce8;">
                        <div style="min-width:0; flex:1; padding-right:8px;">
                            <div style="font-size:12.5px; font-weight:800; color:#0f172a; display:flex; align-items:center; gap:5px; flex-wrap:wrap;">
                                <span style="display:inline-flex; align-items:center; gap:3px;"><span class="material-symbols-outlined" style="font-size:15px; color:#b45309;">payments</span>Pencairan Saldo</span>
                                <span style="background:${stCfg.bg}; color:${stCfg.color}; font-size:9.5px; font-weight:800; padding:2px 6px; border-radius:6px; display:inline-flex; align-items:center; gap:2px;"><span class="material-symbols-outlined" style="font-size:11px;">${stCfg.icon}</span>${stCfg.label}</span>
                            </div>
                            <div style="font-size:10.5px; color:#64748b; margin-top:2px;">
                                ${tglDisp}${k.catatan ? ` • ${k.catatan}` : ''}${k.disetujui_oleh ? ` • ACC: ${k.disetujui_oleh}` : ''}
                            </div>
                        </div>
                        <div style="text-align:right; flex-shrink:0;">
                            <div style="font-size:13.5px; font-weight:900; color:${k.status === 'CAIR' ? '#b91c1c' : '#b45309'};">
                                ${k.status === 'CAIR' ? '-' : ''}Rp ${nf.format(k.nominal)}
                            </div>
                            <div>${formatSaldoChip(ev.saldoAfter)}</div>
                            ${k.bukti_url && k.bukti_url !== '-' ? `
                                <a href="${k.bukti_url}" target="_blank" style="display:inline-flex; align-items:center; gap:2px; margin-top:4px; background:#eff6ff; color:#1d4ed8; border:1px solid #bfdbfe; font-size:9.5px; font-weight:800; padding:2px 7px; border-radius:5px; text-decoration:none;">
                                    <span class="material-symbols-outlined" style="font-size:11px;">receipt</span> Lihat Bukti
                                </a>
                            ` : ''}
                            ${k.status === 'CAIR' ? (
                                (k.ttd_kru && k.ttd_kru.url)
                                    ? `<div style="margin-top:4px; display:inline-flex; align-items:center; gap:4px; justify-content:flex-end;">
                                           <span style="background:#dcfce7; color:#15803d; border:1px solid #86efac; font-size:9px; font-weight:800; padding:2px 6px; border-radius:5px;">✅ TTD Lengkap</span>
                                       </div>`
                                    : `<div style="margin-top:4px;">
                                           <button type="button" onclick="bukaModalTtdKlaimInAppCBL(${k.id})" style="background:#1d4ed8; color:#ffffff; border:none; font-size:9.5px; font-weight:800; padding:3px 8px; border-radius:6px; cursor:pointer;">✍️ Tanda Tangani Kuitansi</button>
                                       </div>`
                            ) : ''}
                            ${k.status === 'MENUNGGU' ? `
                                <button type="button" onclick="batalkanKlaimPencairanKru(${k.id})" style="margin-top:4px; background:#ffffff; color:#dc2626; border:1px solid #fecaca; font-size:9.5px; font-weight:800; padding:2px 7px; border-radius:5px; cursor:pointer;">Batalkan</button>
                            ` : ''}
                        </div>
                    </div>
                `;
            }

            let tr = ev.tr;
            let meta = ev.meta;
            let manifest = parseManifestSafe(tr);
            let isBongkarMasuk = ev.isBongkarMasuk;
            let isMandiri = (tr.armada === 'Ambil Mandiri');
            let isTruk = (tr.armada === 'Truk' || tr.armada === 'D 8749 UA' || (tr.armada || '').includes('8749'));
            let isBantuMuat = (isMandiri || isTruk);
            let relNames = [...new Set(manifest.map(m => m.relasi).filter(Boolean))];
            let rNama = relNames.join(' + ') || tr.catatan || (isBongkarMasuk ? 'Bongkar Barang Masuk' : 'Pengantaran');
            let pakanSummaryStr = formatPakanSummaryClean(manifest);
            let trKg = parseFloat(tr.total_kg) || 0;
            let nKruTrip = Math.max(1, getTripKruIds(tr).length);
            let extraOL = isBongkarMasuk ? (meta.orangLuarCount || 0) : 0;
            let nDivTrip = Math.max(1, nKruTrip + extraOL);
            let estBongkarSaya = isBongkarMasuk ? Math.floor((trKg * getTarifBongkarMasukPerKg(meta.cabang, tr.tanggal)) / nDivTrip) : 0;

            let upahSaya = ev.upahSaya;
            let tarif = ev.tarif;
            let nKru = ev.nKru;

            let tglDisplay = tr.tanggal ? tr.tanggal.split('-').reverse().slice(0, 2).join('/') : '-';
            let jamRange = (tr.waktu_berangkat || tr.waktu_selesai)
                ? `${formatJamWibSafe(tr.waktu_berangkat)}→${formatJamWibSafe(tr.waktu_selesai)}`
                : '';

            let pal = getAvatarPalette(rNama);
            let initials = getInitialsFromRelasi(rNama);
            let badgeIcon = isBongkarMasuk ? 'move_to_inbox' : (isBantuMuat ? 'inventory_2' : 'local_shipping');
            let badgeColor = isBongkarMasuk ? '#0f766e' : (isBantuMuat ? '#b45309' : '#2563eb');

            return `
                <div onclick="bukaModalRincianMutasiDriver(${tr.id})" style="display:flex; align-items:center; justify-content:space-between; padding:12px 14px; border-bottom:1px solid #f1f5f9; cursor:pointer; background:${isBongkarMasuk ? '#f0fdfa' : '#ffffff'};" onmouseover="this.style.background='#f8fafc'" onmouseout="this.style.background='${isBongkarMasuk ? '#f0fdfa' : '#ffffff'}'">
                    <div style="display:flex; align-items:center; gap:11px; min-width:0; flex:1; padding-right:8px;">
                        <div style="width:38px; height:38px; border-radius:50%; background:${pal.bg}; color:${pal.text}; border:1px solid ${pal.border}; display:flex; align-items:center; justify-content:center; font-weight:800; font-size:12px; flex-shrink:0; position:relative;">
                            ${initials}
                            <span style="position:absolute; bottom:-2px; right:-2px; width:16px; height:16px; border-radius:50%; background:#ffffff; border:1px solid #e2e8f0; display:flex; align-items:center; justify-content:center;">
                                <span class="material-symbols-outlined" style="font-size:10px; color:${badgeColor};">${badgeIcon}</span>
                            </span>
                        </div>
                        <div style="min-width:0; flex:1;">
                            <div style="font-size:12.5px; font-weight:800; color:#1e293b; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">
                                ${rNama}
                            </div>
                            ${pakanSummaryStr ? `<div style="font-size:10.5px; color:#0f766e; font-weight:700; margin-top:1px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${pakanSummaryStr}</div>` : ''}
                            <div style="font-size:10.5px; color:#64748b; margin-top:2px; display:flex; align-items:center; gap:4px; flex-wrap:wrap;">
                                <span>${tglDisplay}${(!isBongkarMasuk && jamRange) ? ` • ${jamRange}` : ''}</span>
                                <span>•</span>
                                <span style="font-weight:700; color:#475569;">${nf.format(trKg)} Kg</span>
                                ${getCabangBadgeHtml(meta.cabang)}
                                ${isBongkarMasuk
                    ? `<span style="background:#ccfbf1; color:#0f766e; font-size:9.5px; font-weight:800; padding:1px 5px; border-radius:4px;">Bongkar Masuk • ${nKru} kru${extraOL > 0 ? ` + ${extraOL} luar` : ''}</span>`
                    : `<span style="font-size:9.5px; color:#0f766e; font-weight:700;">@${tarif}/kg • ÷${nKru}</span>`
                }
                            </div>
                        </div>
                    </div>
                    <div style="text-align:right; flex-shrink:0; display:flex; align-items:center; gap:5px;">
                        <div>
                            ${isBongkarMasuk
                    ? `<div style="font-size:12px; font-weight:900; color:#0f766e;">Est. ~Rp ${nf.format(estBongkarSaya)}</div>`
                    : `<div style="font-size:13.5px; font-weight:900; color:#15803d;">+Rp ${nf.format(upahSaya)}</div>`
                }
                            <div>${isBongkarMasuk ? `<span style="font-size:9.5px; font-weight:700; color:#0f766e;">Sudah Cair (Tunai)</span>` : formatSaldoChip(ev.saldoAfter)}</div>
                            ${!isBongkarMasuk && meta.kruSetBy ? `<div style="font-size:9px; color:#94a3b8; margin-top:1px;">Oleh: ${meta.kruSetBy}</div>` : ''}
                        </div>
                        <span class="material-symbols-outlined" style="font-size:16px; color:#94a3b8;">chevron_right</span>
                    </div>
                </div>
            `;
        }).join('');

        if (!unifiedCardsHtml) {
            let emptyMsg = `<div style="text-align:center; padding:28px 15px; color:#94a3b8; font-style:italic;">Belum ada riwayat mutasi untuk periode ${labelPeriode}.</div>`;
            if (listRiwayat) listRiwayat.innerHTML = emptyMsg;
            if (tbodyRiwayat) tbodyRiwayat.innerHTML = '';
        } else {
            if (listRiwayat) listRiwayat.innerHTML = unifiedCardsHtml;
            if (tbodyRiwayat) tbodyRiwayat.innerHTML = '';
        }

        let elHistTotal = document.getElementById('dompet-hist-total');
        let elHistCair = document.getElementById('dompet-hist-cair');
        let elHistPending = document.getElementById('dompet-hist-pending');

        if (elHistTotal) elHistTotal.innerText = `Rp ${nf.format(totalUpahPeriode)}`;
        if (elHistCair) elHistCair.innerText = `Rp ${nf.format(totalCairPeriode)}`;
        if (elHistPending) elHistPending.innerText = `Rp ${nf.format(saldoTabunganAktif)}`;
    } catch (err) {
        console.error("Gagal memuat data dompet kru:", err);
    }
}

// ====================================================================
// 6A. HELPER ANIMASI COUNT-UP, MODAL RINCIAN MUTASI & PENGAJUAN PENCAIRAN
// ====================================================================

function animateCountUp(targetId, endValue, duration = 700) {
    let el = document.getElementById(targetId);
    if (!el) return;
    let target = Math.max(0, Math.round(Number(endValue) || 0));
    let startTime = null;
    let nf = new Intl.NumberFormat('id-ID');

    el.innerText = 'Rp 0';

    function step(currentTime) {
        if (!startTime) startTime = currentTime;
        let elapsed = currentTime - startTime;
        let progress = Math.min(elapsed / duration, 1);
        let ease = (progress === 1) ? 1 : 1 - Math.pow(2, -10 * progress);
        let current = Math.floor(target * ease);
        el.innerText = `Rp ${nf.format(current)}`;
        if (progress < 1) {
            requestAnimationFrame(step);
        } else {
            el.innerText = `Rp ${nf.format(target)}`;
        }
    }
    requestAnimationFrame(step);
}

const AVATAR_PALETTES = [
    { bg: '#fef3c7', text: '#b45309', border: '#fde68a' },
    { bg: '#eff6ff', text: '#1d4ed8', border: '#bfdbfe' },
    { bg: '#f0fdf4', text: '#15803d', border: '#bbf7d0' },
    { bg: '#fdf2f8', text: '#be185d', border: '#fbcfe8' },
    { bg: '#f3e8ff', text: '#7e22ce', border: '#e9d5ff' },
    { bg: '#ecfeff', text: '#0e7490', border: '#a5f3fc' }
];

function getAvatarPalette(str) {
    let hash = 0;
    for (let i = 0; i < (str || '').length; i++) {
        hash = str.charCodeAt(i) + ((hash << 5) - hash);
    }
    let idx = Math.abs(hash) % AVATAR_PALETTES.length;
    return AVATAR_PALETTES[idx];
}

function getInitialsFromRelasi(relasi) {
    if (!relasi) return 'CBL';
    let clean = relasi.replace(/^(antar ke|muat truk ke|bantu muat ke)\s*/i, '').trim();
    let words = clean.split(/[\s-]+/).filter(Boolean);
    if (words.length === 0) return 'CBL';
    if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
    return (words[0][0] + words[1][0]).toUpperCase();
}

// Buka Modal Rincian Mutasi / Transaksi Pengantaran Kru
function bukaModalRincianMutasiDriver(tripId) {
    let meUser = (window.tripState.cachedUsers || []).find(u => u.nama === activeUser);
    if (!meUser) return;

    let trips = window.tripState.cachedPeriodTrips || [];
    let tr = trips.find(t => String(t.id) === String(tripId));
    if (!tr) {
        let all = window.tripState.cachedUnclaimedTrips || [];
        tr = all.find(t => String(t.id) === String(tripId));
    }
    if (!tr) return;

    let nf = new Intl.NumberFormat('id-ID');
    let userDict = {};
    (window.tripState.cachedUsers || []).forEach(u => { userDict[u.id] = u.nama; });

    let meta = getTripMetaInfo(tr);
    let manifest = parseManifestSafe(tr);
    let isMandiri = (tr.armada === 'Ambil Mandiri');
    let relNames = [...new Set(manifest.map(m => m.relasi).filter(Boolean))];
    let rNama = relNames.join(' + ') || tr.catatan || 'Pengantaran';
    let trKg = parseFloat(tr.total_kg) || 0;

    let kruIds = getTripKruIds(tr);
    let kruNames = kruIds.map(id => userDict[id] || `Kru #${id}`);
    let nKru = Math.max(1, kruIds.length);
    let extraOL = meta.isBongkarMasuk ? (meta.orangLuarCount || 0) : 0;
    let nDiv = Math.max(1, nKru + extraOL);
    let kruText = (kruNames.join(', ') || '-') + (extraOL > 0 ? ` (+${extraOL} Orang Luar)` : '');

    let tarifBmModal = meta.isBongkarMasuk ? getTarifBongkarMasukPerKg(meta.cabang, tr.tanggal) : 0;
    let estBongkarModal = meta.isBongkarMasuk ? Math.floor((trKg * tarifBmModal) / nDiv) : 0;
    let { upah: upahSaya, porsiKg, tarif } = meta.isBongkarMasuk
        ? { upah: estBongkarModal, porsiKg: Math.round(trKg / nDiv), tarif: tarifBmModal }
        : hitungUpahSayaDiTrip(tr, meUser.id);

    let tglDisplay = tr.tanggal ? tr.tanggal.split('-').reverse().join('/') : '-';
    let durasiStr = (tr.waktu_berangkat || tr.waktu_selesai)
        ? `${formatJamWibSafe(tr.waktu_berangkat)} → ${formatJamWibSafe(tr.waktu_selesai)} WIB`
        : '-';

    let elNom = document.getElementById('mutasi-modal-nominal');
    if (elNom) elNom.innerText = meta.isBongkarMasuk ? `Est. ~Rp ${nf.format(estBongkarModal)}` : `+Rp ${nf.format(upahSaya)}`;

    let badgeEl = document.getElementById('mutasi-modal-status-badge');
    if (badgeEl) {
        if (meta.isBongkarMasuk) {
            badgeEl.style.background = '#ccfbf1';
            badgeEl.style.color = '#0f766e';
            badgeEl.style.border = '1px solid #99f6e4';
            badgeEl.innerHTML = '<span class="material-symbols-outlined" style="font-size:13px;">check_circle</span> Estimasi Bongkar Masuk (Sudah Cair Tunai Harian)';
        } else {
            badgeEl.style.background = '#dcfce7';
            badgeEl.style.color = '#15803d';
            badgeEl.style.border = '1px solid #86efac';
            badgeEl.innerHTML = '<span class="material-symbols-outlined" style="font-size:13px;">savings</span> Masuk Saldo Tabungan';
        }
    }

    let elTgl = document.getElementById('mutasi-modal-tgl');
    if (elTgl) elTgl.innerText = tglDisplay;
    let elDurasi = document.getElementById('mutasi-modal-durasi');
    if (elDurasi) elDurasi.innerText = meta.isBongkarMasuk ? formatJamWibSafe(tr.waktu_selesai) + ' WIB' : durasiStr;
    let elCabang = document.getElementById('mutasi-modal-cabang');
    if (elCabang) elCabang.innerText = `Gudang ${meta.cabang}`;
    let elAkt = document.getElementById('mutasi-modal-aktivitas');
    if (elAkt) elAkt.innerText = meta.isBongkarMasuk ? 'Bongkar Barang Masuk (Catatan)' : (isMandiri ? 'Bantu Muat (Ambil Mandiri PM)' : `Antar (${formatArmadaShortLabel(tr.armada)})`);
    let elRel = document.getElementById('mutasi-modal-relasi');
    let pakanModalStr = formatPakanSummaryClean(manifest);
    if (elRel) elRel.innerText = pakanModalStr ? `${rNama} — ${pakanModalStr}` : rNama;
    let elKg = document.getElementById('mutasi-modal-total-kg');
    if (elKg) elKg.innerText = `${nf.format(trKg)} Kg`;
    let elKru = document.getElementById('mutasi-modal-kru');
    if (elKru) elKru.innerText = `${kruText} (${nDiv} Org)`;
    let elPenentu = document.getElementById('mutasi-modal-penentu');
    if (elPenentu) elPenentu.innerText = meta.kruSetBy ? `${meta.kruSetBy}${meta.kruSetAt ? ` (${formatJamWibSafe(meta.kruSetAt)})` : ''}` : 'Otomatis';
    let elPorsi = document.getElementById('mutasi-modal-porsi-kg');
    if (elPorsi) elPorsi.innerText = `${nf.format(porsiKg)} Kg (Bagi rata ${nDiv} org)`;
    let elTarif = document.getElementById('mutasi-modal-tarif');
    if (elTarif) elTarif.innerText = meta.isBongkarMasuk ? `Rp ${tarifBmModal} / Kg (Dibagi ${nDiv} org • Sudah Cair)` : `Rp ${tarif} / Kg (Dibagi ${nKru})`;
    let elJarak = document.getElementById('mutasi-modal-jarak');
    if (elJarak) elJarak.innerText = `${tr.jarak_tempuh_km || 0} Km`;
    let elCat = document.getElementById('mutasi-modal-catatan');
    if (elCat) elCat.innerText = tr.catatan || '-';

    document.getElementById('modal-rincian-mutasi-driver')?.classList.remove('hidden');
}

function tutupModalRincianMutasi() {
    document.getElementById('modal-rincian-mutasi-driver')?.classList.add('hidden');
}

// ====================================================================
// 6A-2. MODAL PENGAJUAN PENCAIRAN TABUNGAN MANDIRI (#modal-ajukan-cair-kru)
// ====================================================================

function ensureMetodeTransferFieldsModalCairKru() {
    if (document.getElementById('wrap-metode-cair-kru')) return;
    let elCat = document.getElementById('input-catatan-cair-kru');
    let catGroup = elCat ? elCat.parentElement : null;
    if (!catGroup || !catGroup.parentElement) return;

    let wrap = document.createElement('div');
    wrap.id = 'wrap-metode-cair-kru';
    wrap.style.cssText = 'margin-bottom:12px;';
    wrap.innerHTML = `
        <label style="font-size:11.5px; font-weight:800; color:#334155; display:block; margin-bottom:5px;">Metode Penerimaan Dana:</label>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:6px; margin-bottom:8px;">
            <button type="button" id="btn-metode-cair-cash" onclick="pilihMetodeCairKru('Cash')"
                style="padding:8px 10px; border-radius:9px; border:1.5px solid #15803d; background:#f0fdf4; color:#15803d; font-size:11.5px; font-weight:800; cursor:pointer;">Tunai / Cash</button>
            <button type="button" id="btn-metode-cair-tf" onclick="pilihMetodeCairKru('Transfer')"
                style="padding:8px 10px; border-radius:9px; border:1.5px solid #cbd5e1; background:#ffffff; color:#475569; font-size:11.5px; font-weight:700; cursor:pointer;">Transfer Bank / E-Wallet</button>
        </div>
        <div id="box-tujuan-transfer-kru" class="hidden" style="background:#eff6ff; border:1.5px solid #bfdbfe; border-radius:10px; padding:10px; display:flex; flex-direction:column; gap:7px;">
            <div>
                <label style="font-size:10.5px; font-weight:800; color:#1e3a8a; display:block; margin-bottom:3px;">Bank / E-Wallet Tujuan</label>
                <select id="input-bank-cair-kru" onchange="onChangeBankCairKru(this.value)"
                    style="width:100%; padding:8px 10px; border-radius:8px; border:1px solid #93c5fd; font-size:12px; font-weight:700; background:#ffffff; color:#0f172a; box-sizing:border-box;">
                    <option value="">-- Pilih Bank / E-Wallet --</option>
                    <option value="BCA">BCA</option>
                    <option value="BRI">BRI</option>
                    <option value="BNI">BNI</option>
                    <option value="Mandiri">Mandiri</option>
                    <option value="BSI">BSI</option>
                    <option value="BJB">Bank BJB</option>
                    <option value="SeaBank">SeaBank</option>
                    <option value="DANA">DANA (E-Wallet)</option>
                    <option value="OVO">OVO (E-Wallet)</option>
                    <option value="GoPay">GoPay (E-Wallet)</option>
                    <option value="ShopeePay">ShopeePay (E-Wallet)</option>
                    <option value="LAINNYA">Lainnya (ketik manual)</option>
                </select>
                <input type="text" id="input-bank-lain-cair-kru" class="hidden" placeholder="Nama Bank / E-Wallet lainnya..."
                    style="width:100%; margin-top:5px; padding:8px 10px; border-radius:8px; border:1px solid #93c5fd; font-size:12px; background:#ffffff; box-sizing:border-box;">
            </div>
            <div>
                <label style="font-size:10.5px; font-weight:800; color:#1e3a8a; display:block; margin-bottom:3px;">Nomor Rekening / No. HP E-Wallet</label>
                <input type="text" id="input-norek-cair-kru" inputmode="numeric" placeholder="Contoh: 1234567890 / 0812xxxx"
                    style="width:100%; padding:8px 10px; border-radius:8px; border:1px solid #93c5fd; font-size:13px; font-weight:800; color:#0f172a; background:#ffffff; box-sizing:border-box;">
            </div>
            <div>
                <label style="font-size:10.5px; font-weight:800; color:#1e3a8a; display:block; margin-bottom:3px;">Atas Nama Rekening (Opsional)</label>
                <input type="text" id="input-an-cair-kru" placeholder="Nama pemilik rekening..."
                    style="width:100%; padding:7px 10px; border-radius:8px; border:1px solid #bfdbfe; font-size:11.5px; background:#ffffff; box-sizing:border-box;">
            </div>
        </div>
    `;
    catGroup.parentElement.insertBefore(wrap, catGroup);
}

function pilihMetodeCairKru(metode) {
    let m = (metode === 'Transfer') ? 'Transfer' : 'Cash';
    window._dompetKruState.metodeCairDipilih = m;
    let btnCash = document.getElementById('btn-metode-cair-cash');
    let btnTf = document.getElementById('btn-metode-cair-tf');
    let boxTf = document.getElementById('box-tujuan-transfer-kru');
    if (btnCash) {
        btnCash.style.borderColor = m === 'Cash' ? '#15803d' : '#cbd5e1';
        btnCash.style.background = m === 'Cash' ? '#f0fdf4' : '#ffffff';
        btnCash.style.color = m === 'Cash' ? '#15803d' : '#475569';
        btnCash.style.fontWeight = m === 'Cash' ? '800' : '700';
    }
    if (btnTf) {
        btnTf.style.borderColor = m === 'Transfer' ? '#2563eb' : '#cbd5e1';
        btnTf.style.background = m === 'Transfer' ? '#eff6ff' : '#ffffff';
        btnTf.style.color = m === 'Transfer' ? '#1d4ed8' : '#475569';
        btnTf.style.fontWeight = m === 'Transfer' ? '800' : '700';
    }
    if (boxTf) boxTf.classList.toggle('hidden', m !== 'Transfer');
}
window.pilihMetodeCairKru = pilihMetodeCairKru;

function onChangeBankCairKru(val) {
    let inpLain = document.getElementById('input-bank-lain-cair-kru');
    if (inpLain) inpLain.classList.toggle('hidden', val !== 'LAINNYA');
}
window.onChangeBankCairKru = onChangeBankCairKru;

function bukaModalAjukanPencairanKru(targetAdminObj = null) {
    let modal = document.getElementById('modal-ajukan-cair-kru');
    if (!modal) return;
    ensureMetodeTransferFieldsModalCairKru();
    let nf = new Intl.NumberFormat('id-ID');

    let target = null;
    if (targetAdminObj && targetAdminObj.userId) {
        let cycAdm = targetAdminObj.cutoffCycle || getLatestEligibleCutoffCycle25(new Date());
        target = {
            userId: Number(targetAdminObj.userId),
            nama: targetAdminObj.nama || 'Kru',
            role: targetAdminObj.role || 'kru',
            maxNominal: Math.max(0, Math.round(Number(targetAdminObj.maxNominal) || 0)),
            isAdminDirect: true,
            periodeStart: targetAdminObj.periodeStart || cycAdm.startDate,
            periodeEnd: targetAdminObj.periodeEnd || cycAdm.endDate,
            periodeLabel: targetAdminObj.periodeLabel || cycAdm.shortRange
        };
    } else {
        let meUser = (window.tripState.cachedUsers || []).find(u => u.nama === activeUser);
        if (!meUser) return alert("Akun kru tidak ditemukan.");
        let cycKru = window._dompetKruState?.eligibleCutoff || getLatestEligibleCutoffCycle25(new Date());
        let maxSiapCair = Math.max(0, window._dompetKruState?.saldoBisaDiajukan || 0);
        if (maxSiapCair <= 0) {
            let terkunci = window._dompetKruState?.saldoTerkunciBerjalan || 0;
            return alert(terkunci > 0
                ? `Saldo periode tutup buku (${cycKru.shortRange}) sudah lunas Rp 0.\n\nSaldo berjalan Rp ${nf.format(terkunci)} (tgl 26 s/d hari ini) baru dapat dicairkan setelah tutup buku ${cycKru.nextUnlockLabel}.`
                : `Saldo siap cair periode ${cycKru.shortRange} saat ini Rp 0 (atau sedang menunggu persetujuan Admin).`);
        }
        target = {
            userId: meUser.id,
            nama: meUser.nama,
            role: meUser.role || 'kru',
            maxNominal: maxSiapCair,
            isAdminDirect: false,
            periodeStart: cycKru.startDate,
            periodeEnd: cycKru.endDate,
            periodeLabel: cycKru.shortRange
        };
    }

    if (target.maxNominal <= 0) {
        return alert(target.isAdminDirect
            ? `Saldo siap cair ${target.nama} untuk periode ${target.periodeLabel || '-'} saat ini Rp 0.`
            : `Saldo siap cair saat ini Rp 0 (atau sedang menunggu persetujuan Admin).`);
    }

    window._dompetKruState.modalTarget = target;

    let elTitle = document.getElementById('modal-cair-kru-title');
    let elSaldo = document.getElementById('modal-cair-kru-saldo');
    let elNama = document.getElementById('modal-cair-kru-nama');
    let elNom = document.getElementById('input-nominal-cair-kru');
    let elCat = document.getElementById('input-catatan-cair-kru');
    let btnSub = document.getElementById('btn-submit-cair-kru');

    let isInsentifLockFull = (!target.jenisKlaim || target.jenisKlaim === 'INSENTIF_MUAT');
    if (elTitle) elTitle.innerText = target.isAdminDirect ? 'Cairkan Insentif Kru (Tutup Buku Tgl 25)' : 'Ajukan Pencairan Insentif (Tutup Buku Tgl 25)';
    if (elSaldo) elSaldo.innerText = `Rp ${nf.format(target.maxNominal)}${target.periodeLabel ? ` · Periode ${target.periodeLabel}` : ''}`;
    if (elNama) elNama.innerText = `${target.nama} (${target.role})`;
    if (elNom) {
        elNom.value = nf.format(target.maxNominal);
        elNom.readOnly = isInsentifLockFull;
        elNom.style.background = isInsentifLockFull ? '#f1f5f9' : '#ffffff';
        elNom.title = isInsentifLockFull ? 'Nominal dikunci penuh (100% bersih s/d tutup buku tgl 25)' : '';
    }
    if (elCat) elCat.value = target.periodeLabel ? `Pencairan penuh periode ${target.periodeLabel}` : '';
    if (btnSub) btnSub.innerText = target.isAdminDirect ? 'Cairkan Penuh Sekarang' : 'Ajukan Pencairan Penuh';

    // Muat preferensi rekening tersimpan kru (agar tidak perlu ketik ulang tiap pencairan)
    let savedRek = null;
    try { savedRek = JSON.parse(localStorage.getItem(`cbl_kru_rek_prefs_${target.userId}`) || 'null'); } catch (e) {}
    let selBank = document.getElementById('input-bank-cair-kru');
    let inpBankLain = document.getElementById('input-bank-lain-cair-kru');
    let inpNorek = document.getElementById('input-norek-cair-kru');
    let inpAn = document.getElementById('input-an-cair-kru');
    if (selBank) {
        let knownOpts = Array.from(selBank.options).map(o => o.value);
        if (savedRek?.bank && knownOpts.includes(savedRek.bank)) {
            selBank.value = savedRek.bank;
            if (inpBankLain) { inpBankLain.value = ''; inpBankLain.classList.add('hidden'); }
        } else if (savedRek?.bank) {
            selBank.value = 'LAINNYA';
            if (inpBankLain) { inpBankLain.value = savedRek.bank; inpBankLain.classList.remove('hidden'); }
        } else {
            selBank.value = '';
            if (inpBankLain) { inpBankLain.value = ''; inpBankLain.classList.add('hidden'); }
        }
    }
    if (inpNorek) inpNorek.value = savedRek?.norek || '';
    if (inpAn) inpAn.value = savedRek?.an || target.nama || '';
    pilihMetodeCairKru('Cash');

    modal.classList.remove('hidden');
}

function tutupModalAjukanPencairanKru() {
    document.getElementById('modal-ajukan-cair-kru')?.classList.add('hidden');
    window._dompetKruState.modalTarget = null;
}

function isiNominalCairSemuaKru() {
    let target = window._dompetKruState.modalTarget;
    if (!target) return;
    let nf = new Intl.NumberFormat('id-ID');
    let elNom = document.getElementById('input-nominal-cair-kru');
    if (elNom) elNom.value = nf.format(target.maxNominal);
}

async function simpanPengajuanPencairanKru() {
    let target = window._dompetKruState.modalTarget;
    if (!target) return;

    let rawStr = String(document.getElementById('input-nominal-cair-kru')?.value || '').replace(/[^0-9]/g, '');
    let nominal = parseInt(rawStr, 10) || 0;
    let catatanManual = String(document.getElementById('input-catatan-cair-kru')?.value || '').trim();
    let metodeDipilih = window._dompetKruState?.metodeCairDipilih === 'Transfer' ? 'Transfer' : 'Cash';
    let bankTujuan = '';
    let noRekening = '';
    let atasNamaRek = '';

    if (metodeDipilih === 'Transfer') {
        let bankSel = String(document.getElementById('input-bank-cair-kru')?.value || '').trim();
        bankTujuan = bankSel === 'LAINNYA'
            ? String(document.getElementById('input-bank-lain-cair-kru')?.value || '').trim()
            : bankSel;
        noRekening = String(document.getElementById('input-norek-cair-kru')?.value || '').trim();
        atasNamaRek = String(document.getElementById('input-an-cair-kru')?.value || '').trim();
        if (!bankTujuan) return alert("Pilih atau isi Bank / E-Wallet tujuan transfer terlebih dahulu.");
        if (!noRekening || noRekening.replace(/[^0-9]/g, '').length < 6) return alert("Masukkan Nomor Rekening / No. HP E-Wallet tujuan yang valid.");
        try {
            localStorage.setItem(`cbl_kru_rek_prefs_${target.userId}`, JSON.stringify({ bank: bankTujuan, norek: noRekening, an: atasNamaRek }));
        } catch (e) {}
    }

    let transferInfoStr = metodeDipilih === 'Transfer'
        ? `Transfer ${bankTujuan} ${noRekening}${atasNamaRek ? ` a.n. ${atasNamaRek}` : ''}`
        : '';
    let catatan = transferInfoStr
        ? (catatanManual ? `${transferInfoStr} · ${catatanManual}` : transferInfoStr)
        : catatanManual;

    if (nominal <= 0) return alert("Masukkan nominal pencairan lebih dari Rp 0.");
    let isInsentifMuatLock = (!target.jenisKlaim || target.jenisKlaim === 'INSENTIF_MUAT');
    if (isInsentifMuatLock && nominal !== target.maxNominal) {
        nominal = target.maxNominal;
    }
    if (nominal > target.maxNominal) {
        return alert(`Nominal melebihi saldo tersedia (maksimal Rp ${new Intl.NumberFormat('id-ID').format(target.maxNominal)}).`);
    }

    let btn = document.getElementById('btn-submit-cair-kru');
    let origTxt = btn ? btn.innerText : '';
    if (btn) { btn.disabled = true; btn.innerText = 'Memproses...'; }

    let nowIso = new Date().toISOString();
    let tglToday = nowIso.split('T')[0];
    let headers = getSupaWriteHeaders('representation');

    try {
        let isDirect = !!target.isAdminDirect;
        let jenisKlaim = target.jenisKlaim || 'INSENTIF_MUAT';
        let isUpahPanggul = (jenisKlaim === 'UPAH_PANGGUL');
        let cashflowId = null;

        // Validasi server-side kuota 1x/bulan khusus pengajuan mandiri kru (Admin direct bebas)
        if (!isDirect && !isUpahPanggul) {
            let ymCheck = tglToday.slice(0, 7);
            let bulanStart = `${ymCheck}-01`;
            let resCekKuota = await fetch(`${SUPA_URL}/rest/v1/trip_pengiriman?armada=eq.${encodeURIComponent(KLAIM_KRU_ARMADA_SENTINEL)}&sopir_user_id=eq.${target.userId}&tanggal=gte.${bulanStart}&select=id,tanggal,status_klaim,manifest_items`, {
                headers: { 'apikey': SUPA_ANON_KEY, 'Authorization': `Bearer ${SUPA_ANON_KEY}` }
            });
            if (resCekKuota.ok) {
                let existingMonthClaims = await resCekKuota.json();
                let adaAktifBulanIni = (Array.isArray(existingMonthClaims) ? existingMonthClaims : []).some(row => {
                    let metaK = parseManifestSafe(row)[0] || {};
                    let jk = metaK.jenis_klaim || 'INSENTIF_MUAT';
                    if (jk === 'UPAH_PANGGUL' || jk === 'UPAH_GILING') return false;
                    let stK = String(metaK.status || row.status_klaim || '').toUpperCase();
                    return (stK === 'MENUNGGU' || stK === 'CAIR') && String(row.tanggal || '').slice(0, 7) === ymCheck;
                });
                if (adaAktifBulanIni) {
                    alert("Pengajuan pencairan mandiri maksimal 1x dalam 1 bulan.\n\nPengajuan bulan ini sudah tercatat. Pengajuan berikutnya tersedia bulan depan atau melalui Admin.");
                    if (typeof window.catatInboxLogCBL === 'function') {
            let nfKLog = new Intl.NumberFormat('id-ID');
            window.catatInboxLogCBL({
                kategori: 'BAYAR_KRU',
                judul: isDirect ? `Pencairan ${labelJenis}: ${target.nama}` : `Pengajuan Cair ${labelJenis}: ${target.nama}`,
                pesan: `Rp ${nfKLog.format(nominal)} (${isDirect ? 'CAIR' : 'MENUNGGU ACC'})${catatan ? ` · ${catatan}` : ''}`,
                pengirim: isDirect ? (activeUser || 'Admin') : target.nama,
                relasi: target.nama,
                meta: { nominal, status: isDirect ? 'CAIR' : 'MENUNGGU', jenis: labelJenis }
            });
        }

        if (!isDirect && typeof window.kirimPushNotifCBL === 'function') {
            let nfKlaim = new Intl.NumberFormat('id-ID');
            window.kirimPushNotifCBL({
                targetRoles: ['admin'],
                excludeUserId: window.activeUserId || null,
                title: `Pengajuan Cair: ${target.nama}`,
                body: `Rp ${nfKlaim.format(nominal)} (${labelJenis})${catatan ? ' · ' + catatan : ''}`,
                tag: `admin-klaim-${Date.now()}`
            });
        }
        tutupModalAjukanPencairanKru();
                    return;
                }
            }
        }

        if (isDirect && !isUpahPanggul) {
            let chkCf = document.getElementById('chk-klaim-auto-cashflow');
            if (!chkCf || chkCf.checked) {
                cashflowId = await catatPencairanKruKeCashflow(target.nama, nominal, catatan, tglToday, '-', metodeDipilih);
            }
        }

        // Buat snapshot rincian slip terkunci agar nominal & daftar relasi saat dicetak tidak berubah meski kru tambah trip baru
        let snapshotSlip = null;
        if (!isUpahPanggul) {
            try {
                let allCutoffForSnap = await fetchTripsByDateRange(CUTOFF_SHARING_KRU_DATE, tglToday);
                let prevCairClaims = (window._dompetKruState?.myClaims || cachedAdminAllClaims || [])
                    .filter(k => Number(k.user_id) === Number(target.userId) && k.status === 'CAIR' && k.jenis_klaim !== 'UPAH_PANGGUL' && k.jenis_klaim !== 'UPAH_GILING');
                let lastCairIso = prevCairClaims.length > 0
                    ? prevCairClaims.map(k => k.tanggal_cair || k.tanggal_pengajuan || '').filter(Boolean).sort().pop()
                    : '';

                let userSnapTrips = (Array.isArray(allCutoffForSnap) ? allCutoffForSnap : []).filter(tr => {
                    if (!tr || tr.status_trip !== 'SELESAI' || !isTripLayakSharingKru(tr)) return false;
                    if (!isUserInTrip(tr, target.userId)) return false;
                    if (lastCairIso && tr.waktu_selesai && tr.waktu_selesai <= lastCairIso) return false;
                    return true;
                });

                let snapRelSummary = {};
                let snapGrossKg = 0;
                let snapPorsiKg = 0;
                let snapDates = [];
                userSnapTrips.forEach(tr => {
                    let kg = parseFloat(tr.total_kg) || 0;
                    let { upah: myUpah, porsiKg: myKg } = hitungUpahSayaDiTrip(tr, target.userId);
                    snapGrossKg += kg;
                    snapPorsiKg += myKg;
                    if (tr.tanggal) snapDates.push(String(tr.tanggal).slice(0, 10));

                    let mf = parseManifestSafe(tr);
                    let rName = [...new Set(mf.map(m => m.relasi).filter(Boolean))].join(', ') || tr.catatan || 'Konsumen';
                    if (!snapRelSummary[rName]) snapRelSummary[rName] = { rit: 0, grossKg: 0, upah: 0 };
                    snapRelSummary[rName].rit += 1;
                    snapRelSummary[rName].grossKg += kg;
                    snapRelSummary[rName].upah += myUpah;
                });
                snapDates.sort();
                let fmtD = (iso) => iso ? iso.split('-').reverse().join('/') : '-';
                let snapPeriode = snapDates.length > 0
                    ? (snapDates[0] === snapDates[snapDates.length - 1] ? fmtD(snapDates[0]) : `${fmtD(snapDates[0])} s/d ${fmtD(snapDates[snapDates.length - 1])}`)
                    : fmtD(tglToday);

                snapshotSlip = {
                    totalRit: userSnapTrips.length,
                    totalGrossKg: Math.round(snapGrossKg * 10) / 10,
                    totalPorsiKg: snapPorsiKg,
                    periodeLabel: snapPeriode,
                    tarifRefTgl: snapDates.length > 0 ? snapDates[snapDates.length - 1] : tglToday,
                    relasiSummary: snapRelSummary
                };
            } catch (eSnap) {
                console.warn("Gagal membuat snapshot slip (non-fatal):", eSnap);
            }
        }

        let ttdAdminDirect = null;
        if (isDirect && typeof window.ambilMasterTtdAdminCBL === 'function') {
            try {
                let mAdm = await window.ambilMasterTtdAdminCBL(false);
                if (mAdm && mAdm.url) {
                    ttdAdminDirect = { url: mAdm.url, signed_at: nowIso, signed_by: mAdm.signed_by || 'A. Wildan' };
                }
            } catch (eTtdD) { }
        }

        let claimMeta = {
            user_id: target.userId,
            nama_kru: target.nama,
            role_kru: target.role,
            jenis_klaim: jenisKlaim,
            nominal: nominal,
            status: isDirect ? 'CAIR' : 'MENUNGGU',
            tanggal_pengajuan: nowIso,
            tanggal_cair: isDirect ? nowIso : null,
            periode_start: target.periodeStart || null,
            periode_end: target.periodeEnd || null,
            periode_label: target.periodeLabel || null,
            metode_bayar: metodeDipilih,
            bank_tujuan: bankTujuan,
            no_rekening: noRekening,
            atas_nama_rekening: atasNamaRek,
            catatan: catatan,
            disetujui_oleh: isDirect ? (activeUser || 'Admin') : '',
            cashflow_id: cashflowId,
            snapshot_slip: snapshotSlip,
            ttd_admin: ttdAdminDirect
        };

        let labelJenis = isUpahPanggul ? 'Upah Panggul' : 'Insentif Muat';
        let payload = {
            tanggal: tglToday,
            cabang: 'PM',
            armada: KLAIM_KRU_ARMADA_SENTINEL,
            urutan_rit: 0,
            sopir_user_id: target.userId,
            total_kg: 0,
            jarak_tempuh_km: 0,
            status_trip: 'KLAIM_INSENTIF',
            status_klaim: isDirect ? 'CAIR' : 'MENUNGGU',
            catatan: catatan || (isDirect ? `Pencairan ${labelJenis} ${target.nama}` : `Pengajuan cair ${labelJenis} ${target.nama}`),
            manifest_items: [claimMeta]
        };

        let headersRep = { ...headers, 'Prefer': 'return=representation' };
        let res = await fetch(`${SUPA_URL}/rest/v1/trip_pengiriman`, {
            method: 'POST',
            headers: headersRep,
            body: JSON.stringify(payload)
        });
        if (!res.ok) {
            let errTxt = await res.text().catch(() => '');
            throw new Error(errTxt || 'Gagal menyimpan pencairan.');
        }
        let insertedClaimId = null;
        try {
            let insRows = await res.json();
            if (Array.isArray(insRows) && insRows[0] && insRows[0].id) insertedClaimId = Number(insRows[0].id);
        } catch (eIns) { }

        if (typeof window.catatInboxLogCBL === 'function') {
            let nfKLog = new Intl.NumberFormat('id-ID');
            window.catatInboxLogCBL({
                kategori: 'BAYAR_KRU',
                judul: isDirect ? `Pencairan ${labelJenis}: ${target.nama}` : `Pengajuan Cair ${labelJenis}: ${target.nama}`,
                pesan: `Rp ${nfKLog.format(nominal)} (${isDirect ? 'CAIR' : 'MENUNGGU ACC'})${catatan ? ` · ${catatan}` : ''}`,
                pengirim: isDirect ? (activeUser || 'Admin') : target.nama,
                relasi: target.nama,
                meta: { claim_id: insertedClaimId, stage: isDirect ? 'PENCAIRAN' : 'PENGAJUAN', nominal, status: isDirect ? 'CAIR' : 'MENUNGGU', jenis: labelJenis, jenis_klaim: jenisKlaim }
            });
        }

        if (!isDirect && typeof window.kirimPushNotifCBL === 'function') {
            let nfKlaim = new Intl.NumberFormat('id-ID');
            window.kirimPushNotifCBL({
                targetRoles: ['admin'],
                excludeUserId: window.activeUserId || null,
                title: `Pengajuan Cair: ${target.nama}`,
                body: `Rp ${nfKlaim.format(nominal)} (${labelJenis})${catatan ? ' · ' + catatan : ''}`,
                tag: `admin-klaim-${Date.now()}`
            });
        }
        tutupModalAjukanPencairanKru();
        let nf = new Intl.NumberFormat('id-ID');
        if (isDirect) {
            alert(`Pencairan ${labelJenis} ${target.nama} sebesar Rp ${nf.format(nominal)} berhasil dicatat.`);
            await renderRekapPayrollAdmin();
        } else {
            alert(`Pengajuan pencairan ${labelJenis} Rp ${nf.format(nominal)} berhasil dikirim ke Admin. Silakan tunggu persetujuan Admin.`);
            let pageAgus = document.getElementById('page-dompet-agus');
            if (pageAgus && !pageAgus.classList.contains('hidden')) {
                await loadDompetPakAgus();
            } else {
                await loadDompetDriver();
            }
        }
    } catch (err) {
        alert("Gagal memproses pencairan: " + err.message);
    } finally {
        if (btn) { btn.disabled = false; btn.innerText = origTxt; }
    }
}

async function batalkanKlaimPencairanKru(klaimId) {
    if (!confirm("Batalkan pengajuan pencairan ini? Saldo akan kembali penuh di tabungan Anda.")) return;
    try {
        let res = await fetch(`${SUPA_URL}/rest/v1/trip_pengiriman?id=eq.${klaimId}&armada=eq.${encodeURIComponent(KLAIM_KRU_ARMADA_SENTINEL)}`, {
            method: 'DELETE',
            headers: getSupaWriteHeaders('minimal')
        });
        if (!res.ok) throw new Error("Gagal membatalkan pengajuan.");
        let pageAgus = document.getElementById('page-dompet-agus');
        let pageGiling = document.getElementById('page-giling');
        if (pageAgus && !pageAgus.classList.contains('hidden')) {
            await loadDompetPakAgus();
        } else if (pageGiling && !pageGiling.classList.contains('hidden')) {
            await renderRiwayatPengajuanGiling();
        } else {
            await loadDompetDriver();
        }
    } catch (err) {
        alert("Gagal membatalkan pengajuan: " + err.message);
    }
}

async function catatPencairanKruKeCashflow(namaKru, nominal, catatan, tanggal, buktiUrl = '-', metode = 'Cash') {
    try {
        let ket = `Pencairan Tabungan Sharing Pakan - ${namaKru}${catatan ? ` (${catatan})` : ''}`;
        let payload = {
            tanggal: tanggal || new Date().toISOString().split('T')[0],
            jenis: 'Keluar',
            kategori: 'Insentif / Sharing Kru',
            relasi: namaKru,
            keterangan: ket,
            nominal: Math.round(Number(nominal) || 0),
            metode: metode || 'Cash',
            bukti_url: buktiUrl || '-',
            cabang: 'PM',
            petugas: activeUser || 'Admin'
        };
        let res = await fetch(`${SUPA_URL}/rest/v1/cashflow`, {
            method: 'POST',
            headers: getSupaWriteHeaders('representation'),
            body: JSON.stringify(payload)
        });
        if (res.ok) {
            let rows = await res.json().catch(() => []);
            return rows?.[0]?.id || null;
        }
    } catch (e) {
        console.warn("Catat otomatis ke cashflow gagal:", e);
    }
    return null;
}

// ====================================================================
// 6B. CATAT BELI BENSIN / SOLAR ARMADA (INTEGRASI KE CASHFLOW UANG KELUAR)
// ====================================================================

function bukaModalCatatBBM() {
    let modal = document.getElementById('modal-catat-bbm-driver');
    if (!modal) return;

    let katSel = document.getElementById('bbm-input-kategori');
    if (katSel) katSel.value = 'BBM / Solar';

    let armadaSel = document.getElementById('bbm-input-armada');
    if (armadaSel) {
        if (window._armadaActiveFilter && window._armadaActiveFilter !== 'all') {
            armadaSel.value = window._armadaActiveFilter;
        } else if (window.tripState && window.tripState.currentArmada) {
            armadaSel.value = window.tripState.currentArmada;
        }
    }

    let tglInput = document.getElementById('bbm-input-tanggal');
    if (tglInput) {
        tglInput.value = new Date().toISOString().split('T')[0];
    }

    let nom = document.getElementById('bbm-input-nominal');
    if (nom) nom.value = '';
    let lit = document.getElementById('bbm-input-liter');
    if (lit) lit.value = '';
    let km = document.getElementById('bbm-input-km');
    if (km) km.value = '';
    let det = document.getElementById('bbm-input-detail');
    if (det) det.value = '';
    let prev = document.getElementById('bbm-foto-preview');
    if (prev) prev.innerHTML = '';
    let fileInp = document.getElementById('bbm-input-foto');
    if (fileInp) {
        fileInp.value = '';
        fileInp.onchange = function (e) {
            let f = e.target.files[0];
            if (f && prev) {
                let r = new FileReader();
                r.onload = (evt) => {
                    prev.innerHTML = `<img src="${evt.target.result}" style="width:100%; max-height:140px; object-fit:cover; border-radius:6px; border:1px solid #cbd5e1;">`;
                };
                r.readAsDataURL(f);
            }
        };
    }

    toggleKategoriOperasionalForm();
    modal.classList.remove('hidden');
}

function toggleKategoriOperasionalForm() {
    let kat = document.getElementById('bbm-input-kategori')?.value || 'BBM / Solar';
    let colLiter = document.getElementById('bbm-col-liter');
    let rowDetail = document.getElementById('bbm-row-detail');
    let presetsBox = document.getElementById('bbm-servis-presets-box');
    let labelNominal = document.getElementById('bbm-label-nominal');
    let labelKm = document.getElementById('bbm-label-km');
    let iconEl = document.getElementById('bbm-kategori-icon');

    let iconMap = {
        'BBM / Solar': { icon: 'local_gas_station', color: '#2563eb' },
        'Ban / Isi Angin': { icon: 'tire_repair', color: '#dc2626' },
        'Servis / Ganti Oli': { icon: 'build', color: '#15803d' },
        'Cuci Mobil': { icon: 'local_car_wash', color: '#0891b2' },
        'Operasional Lainnya': { icon: 'handyman', color: '#7c3aed' }
    };

    if (iconEl && iconMap[kat]) {
        iconEl.textContent = iconMap[kat].icon;
        iconEl.style.color = iconMap[kat].color;
    }

    if (kat === 'BBM / Solar') {
        if (colLiter) colLiter.style.display = 'block';
        if (rowDetail) rowDetail.style.display = 'none';
        if (presetsBox) presetsBox.style.display = 'none';
        if (labelNominal) labelNominal.innerHTML = `Nominal Biaya Bensin (Rp) <span style="color:#dc2626;">*Wajib</span>:`;
        if (labelKm) labelKm.innerHTML = `KM Spido (Opsional):`;
    } else {
        if (colLiter) colLiter.style.display = 'none';
        if (rowDetail) rowDetail.style.display = 'block';
        if (presetsBox) presetsBox.style.display = (kat === 'Servis / Ganti Oli') ? 'block' : 'none';
        if (labelNominal) labelNominal.innerHTML = `Biaya / Ongkos (Rp) <span style="color:#dc2626;">*Wajib</span>:`;
        if (labelKm) {
            labelKm.innerHTML = (kat === 'Servis / Ganti Oli')
                ? `KM Spido Saat Servis <span style="color:#15803d; font-weight:800;">(Penting utk Oli)</span>:`
                : `KM Spido (Opsional):`;
        }
    }
}

function togglePresetServisChipCBL(label) {
    let inp = document.getElementById('bbm-input-detail');
    if (!inp || !label) return;
    let parts = String(inp.value || '').split(',').map(s => s.trim()).filter(Boolean);
    let idx = parts.findIndex(p => p.toLowerCase() === label.toLowerCase());
    if (idx >= 0) {
        parts.splice(idx, 1);
    } else {
        parts.push(label);
    }
    inp.value = parts.join(', ');
    inp.focus();
}
window.togglePresetServisChipCBL = togglePresetServisChipCBL;

function tutupModalCatatBBM() {
    document.getElementById('modal-catat-bbm-driver')?.classList.add('hidden');
}

async function simpanBeliBBMDriver(e) {
    if (e) e.preventDefault();

    let kategori = document.getElementById('bbm-input-kategori')?.value || 'BBM / Solar';
    let armada = document.getElementById('bbm-input-armada')?.value || 'D 8707 UE';
    let tanggal = document.getElementById('bbm-input-tanggal')?.value || new Date().toISOString().split('T')[0];
    let metode = document.getElementById('bbm-input-metode')?.value || 'Cash';
    let nominal = parseInt(document.getElementById('bbm-input-nominal')?.value) || 0;
    let liter = parseFloat(document.getElementById('bbm-input-liter')?.value) || 0;
    let kmOdo = parseInt(document.getElementById('bbm-input-km')?.value) || 0;
    let detailCatatan = document.getElementById('bbm-input-detail')?.value?.trim() || '';
    let fileInput = document.getElementById('bbm-input-foto');
    let file = fileInput?.files?.[0];

    if (nominal <= 0) {
        return alert("Harap masukkan nominal biaya yang valid!");
    }

    // Cek anti-duplikat biaya armada sebelum kirim (cegah dobel jika Admin sudah duluan input)
    if (typeof window.cekDuplikatBiayaArmadaCBL === 'function') {
        let lanjutBbm = await window.cekDuplikatBiayaArmadaCBL({
            tanggal: tanggal,
            nominal: nominal,
            armadaText: `${armada} ${kategori} ${detailCatatan}`
        });
        if (!lanjutBbm) return;
    }

    let btn = document.getElementById('btn-simpan-bbm');
    let originalHtml = btn ? btn.innerHTML : '';
    if (btn) { btn.disabled = true; btn.innerText = "Mengirim ke Cashflow..."; }

    try {
        let buktiUrl = "-";
        if (file && typeof uploadGambarKeSupabase === 'function') {
            btn.innerText = "Mengunggah foto bukti...";
            let reader = new FileReader();
            let base64Promise = new Promise((resolve, reject) => {
                reader.onload = () => resolve(reader.result);
                reader.onerror = reject;
                reader.readAsDataURL(file);
            });
            let dataUrl = await base64Promise;
            let parts = dataUrl.split(',');
            let mime = parts[0].match(/:(.*?);/)[1];
            let base64 = parts[1];
            let rawFilename = `armada_${armada.replace(/\s+/g, '_')}_${tanggal}_${Date.now()}.jpg`;
            buktiUrl = await uploadGambarKeSupabase(base64, mime, 'cashflow', rawFilename);
        }

        let isBBM = (kategori === 'BBM / Solar');
        let descText = "";
        if (isBBM) {
            descText = `Beli BBM ${armada}`;
            if (liter > 0) descText += ` - ${liter} Liter`;
            if (kmOdo > 0) descText += ` - Spido: ${kmOdo} KM`;
            descText += ` (Oleh: ${activeUser || 'Driver'})`;
        } else {
            descText = `[${kategori}] ${armada}${detailCatatan ? ' - ' + detailCatatan : ''}`;
            if (kmOdo > 0) descText += ` - Spido: ${kmOdo} KM`;
            descText += ` (Oleh: ${activeUser || 'Driver'})`;
        }

        let payloadCF = {
            tanggal: tanggal,
            jenis: 'Keluar',
            metode: metode,
            kategori: isBBM ? 'BBM / Solar' : 'Operasional - Kendaraan / Servis',
            relasi: isBBM ? `SPBU (${armada})` : `Bengkel / Perawatan (${armada})`,
            nominal: nominal,
            diskon: 0,
            keterangan: descText,
            bukti_url: buktiUrl,
            petugas: activeUser || 'Driver'
        };

        let res = await fetch(`${SUPA_URL}/rest/v1/cashflow`, {
            method: 'POST',
            headers: {
                'apikey': SUPA_ANON_KEY,
                'Authorization': `Bearer ${SUPA_ANON_KEY}`,
                'Content-Type': 'application/json',
                'Prefer': 'return=representation'
            },
            body: JSON.stringify(payloadCF)
        });

        if (!res.ok) {
            let err = await res.json();
            throw new Error(err.message || "Gagal mencatat pengeluaran");
        }

        let createdCfRows = await res.json().catch(() => []);
        let createdCfId = (Array.isArray(createdCfRows) && createdCfRows[0]?.id) ? createdCfRows[0].id : null;

        // Sinkronisasi otomatis ke Dompet Rembes agar Admin tidak perlu input ulang
        try {
            let nowTimeStr = new Date().toTimeString().slice(0, 5);
            let payloadDompetAuto = {
                tanggal: tanggal,
                waktu: nowTimeStr,
                jenis: 'Keluar',
                metode: metode,
                kategori: payloadCF.kategori,
                relasi: formatArmadaShortLabel(armada),
                nominal: nominal,
                keterangan: descText,
                bukti_url: buktiUrl,
                struk_status: (buktiUrl && buktiUrl !== '-') ? 'ADA' : 'BELUM',
                masuk_cashflow: true,
                cashflow_id: createdCfId,
                status_reimburse: 'BELUM',
                petugas: activeUser || 'Driver'
            };
            await fetch(`${SUPA_URL}/rest/v1/dompet_rembes`, {
                method: 'POST',
                headers: {
                    'apikey': SUPA_ANON_KEY,
                    'Authorization': `Bearer ${SUPA_ANON_KEY}`,
                    'Content-Type': 'application/json',
                    'Prefer': 'return=minimal'
                },
                body: JSON.stringify(payloadDompetAuto)
            });
        } catch (errRem) {
            console.warn("Sinkron BBM ke dompet_rembes gagal (non-fatal):", errRem);
        }

        // Broadcast Realtime ke Kasir / Admin Kantor
        if (typeof broadcastRealtimeUpdate === 'function') {
            broadcastRealtimeUpdate(payloadCF);
        }

        window._armadaOilHistoryCache = null;
        tutupModalCatatBBM();
        alert(`✅ Berhasil! Laporan ${kategori} Rp ${new Intl.NumberFormat('id-ID').format(nominal)} untuk armada ${armada} telah tercatat di Laporan Uang Keluar & otomatis masuk ke Dompet Rembes.`);

        // Segarkan data di admin / log armada jika terbuka
        if (typeof loadLogBBMAdmin === 'function') loadLogBBMAdmin();
        if (typeof loadArmadaDriver === 'function') loadArmadaDriver();
    } catch (err) {
        alert("Gagal mencatat operasional: " + err.message);
    } finally {
        if (btn) { btn.disabled = false; btn.innerHTML = originalHtml; }
    }
}

// Helper animasi geser tab (kanan/kiri/fade) agar terasa halus ala aplikasi native
function _applyDriverTabSlideAnim(viewEl, direction) {
    if (!viewEl) return;
    viewEl.classList.remove('cbl-slide-in-right', 'cbl-slide-in-left', 'cbl-fade-up');
    void viewEl.offsetWidth;
    let cls = direction === 'right' ? 'cbl-slide-in-right' : (direction === 'left' ? 'cbl-slide-in-left' : 'cbl-fade-up');
    viewEl.classList.add(cls);
}

// Beralih Tab di Layar Driver (Order Kirim vs Riwayat vs Log Armada vs Dompet)
function pindahDriverTab(tab) {
    let meUser = (window.tripState.cachedUsers || []).find(u => u.nama === activeUser);
    let myRole = (meUser?.role || (typeof currentRole !== 'undefined' ? currentRole : '') || 'sopir').toLowerCase();
    if (tab === 'armada' && myRole.includes('kernek')) {
        tab = 'order'; // Role kernek tidak memiliki akses log armada
    }

    const tabOrder = ['order', 'riwayat', 'armada', 'dompet'];
    let newIdx = tabOrder.indexOf(tab);
    let prevIdx = typeof window._lastDriverTabIndex === 'number' ? window._lastDriverTabIndex : -1;
    let slideDir = 'fade';
    if (prevIdx !== -1 && newIdx !== -1 && prevIdx !== newIdx) {
        slideDir = newIdx > prevIdx ? 'right' : 'left';
        try { if (navigator.vibrate) navigator.vibrate(8); } catch (e) { }
    }
    window._lastDriverTabIndex = newIdx;

    document.querySelectorAll('#driver-nav .driver-nav-btn, #driver-nav .nav-item').forEach(n => {
        n.classList.remove('active');
        n.style.color = '';
    });
    let activeBtn = document.getElementById(`nav-driver-${tab}`);
    if (activeBtn) {
        activeBtn.classList.add('active');
    }

    let viewOrder = document.getElementById('driver-view-order');
    let viewRiwayat = document.getElementById('driver-view-riwayat');
    let viewDompet = document.getElementById('driver-view-dompet');
    let viewArmada = document.getElementById('driver-view-armada');

    if (viewOrder) viewOrder.classList.add('hidden');
    if (viewRiwayat) viewRiwayat.classList.add('hidden');
    if (viewDompet) viewDompet.classList.add('hidden');
    if (viewArmada) viewArmada.classList.add('hidden');

    if (tab === 'order') {
        if (viewOrder) {
            viewOrder.classList.remove('hidden');
            _applyDriverTabSlideAnim(viewOrder, slideDir);
        }
        refreshAntreanDriver();
    } else if (tab === 'riwayat') {
        if (viewRiwayat) {
            viewRiwayat.classList.remove('hidden');
            _applyDriverTabSlideAnim(viewRiwayat, slideDir);
        }
        if (typeof loadRiwayatTransparansiKru === 'function') loadRiwayatTransparansiKru();
    } else if (tab === 'armada') {
        if (viewArmada) {
            viewArmada.classList.remove('hidden');
            _applyDriverTabSlideAnim(viewArmada, slideDir);
        }
        loadArmadaDriver();
    } else {
        if (viewDompet) {
            viewDompet.classList.remove('hidden');
            _applyDriverTabSlideAnim(viewDompet, slideDir);
        }
        let elTotalUpah = document.getElementById('dompet-total-upah');
        if (elTotalUpah) elTotalUpah.innerText = 'Rp 0';
        loadDompetDriver();
    }
}

function onChangeFilterArmadaDriver() {
    let modeEl = document.getElementById('driver-armada-filter-mode');
    let blnEl = document.getElementById('driver-armada-filter-bulan');
    let thnEl = document.getElementById('driver-armada-filter-tahun');
    let mode = modeEl ? modeEl.value : 'bulan';
    if (blnEl) blnEl.style.display = (mode === 'bulan') ? '' : 'none';
    if (thnEl) thnEl.style.display = (mode === 'semua') ? 'none' : '';
    loadArmadaDriver();
}
window.onChangeFilterArmadaDriver = onChangeFilterArmadaDriver;

// Muat Log Khusus Armada yang Dipegang Supir yang Sedang Login
async function loadArmadaDriver() {
    let user = (window.tripState.cachedUsers || []).find(u => u.nama === activeUser) || {};
    let uName = (user.nama || activeUser || '').toLowerCase();

    // Inisialisasi default bulan/tahun sekarang pada pemanggilan pertama
    let modeEl = document.getElementById('driver-armada-filter-mode');
    let blnEl = document.getElementById('driver-armada-filter-bulan');
    let thnEl = document.getElementById('driver-armada-filter-tahun');
    if (blnEl && !blnEl.dataset.inited) {
        let nowD = new Date();
        blnEl.value = String(nowD.getMonth() + 1).padStart(2, '0');
        blnEl.dataset.inited = '1';
    }
    if (thnEl && !thnEl.dataset.inited) {
        let curY = String(new Date().getFullYear());
        if (![...thnEl.options].some(o => o.value === curY)) {
            let opt = document.createElement('option');
            opt.value = curY; opt.textContent = curY;
            thnEl.appendChild(opt);
        }
        thnEl.value = curY;
        thnEl.dataset.inited = '1';
    }
    let filterMode = modeEl ? modeEl.value : 'bulan';
    let filterBln = blnEl ? blnEl.value : String(new Date().getMonth() + 1).padStart(2, '0');
    let filterThn = thnEl ? thnEl.value : String(new Date().getFullYear());
    if (blnEl) blnEl.style.display = (filterMode === 'bulan') ? '' : 'none';
    if (thnEl) thnEl.style.display = (filterMode === 'semua') ? 'none' : '';

    let namaBulanShort = ['JAN', 'FEB', 'MAR', 'APR', 'MEI', 'JUN', 'JUL', 'AGU', 'SEP', 'OKT', 'NOV', 'DES'];
    let periodeTag = 'SEMUA';
    let dateQuery = '';
    if (filterMode === 'bulan') {
        let yNum = parseInt(filterThn, 10);
        let mNum = parseInt(filterBln, 10);
        let startDate = `${filterThn}-${filterBln}-01`;
        let lastDay = new Date(yNum, mNum, 0).getDate();
        let endDate = `${filterThn}-${filterBln}-${String(lastDay).padStart(2, '0')}`;
        dateQuery = `&tanggal=gte.${startDate}&tanggal=lte.${endDate}`;
        periodeTag = `${namaBulanShort[Math.max(0, mNum - 1)]} ${filterThn}`;
    } else if (filterMode === 'tahun') {
        dateQuery = `&tanggal=gte.${filterThn}-01-01&tanggal=lte.${filterThn}-12-31`;
        periodeTag = `THN ${filterThn}`;
    }

    // Mengikuti armada yang dipilih di dropdown sopir (fleksibel)
    let targetArmada = window.tripState.currentArmada || 'D 8707 UE';
    let armadaDesc = (targetArmada === 'D 8142 UK') ? 'Daihatsu Grand Max' : (targetArmada === 'D 8749 UA' ? 'Truk Colt Diesel' : 'Suzuki Carry');

    let titleEl = document.getElementById('driver-armada-title');
    let subEl = document.getElementById('driver-armada-subtitle');
    if (titleEl) titleEl.innerText = formatArmadaShortLabel(targetArmada);
    if (subEl) subEl.innerHTML = `${armadaDesc}`;

    let odoEl = document.getElementById('driver-armada-odo');
    let biayaEl = document.getElementById('driver-armada-biaya');
    let ritEl = document.getElementById('driver-armada-rit');
    let biayaLblEl = document.getElementById('driver-armada-biaya-label');
    let ritLblEl = document.getElementById('driver-armada-rit-label');
    if (biayaLblEl) biayaLblEl.innerText = `BIAYA (${periodeTag})`;
    if (ritLblEl) ritLblEl.innerText = `RIT (${periodeTag})`;
    let servisContainer = document.getElementById('driver-armada-servis-list');
    let ritContainer = document.getElementById('driver-armada-rit-list');

    let nf = new Intl.NumberFormat('id-ID');

    try {
        let limitCF = filterMode === 'semua' ? 500 : 1000;
        let p1 = fetch(`${SUPA_URL}/rest/v1/cashflow?jenis=eq.Keluar${dateQuery}&order=tanggal.desc,created_at.desc&limit=${limitCF}`, {
            headers: { 'apikey': SUPA_ANON_KEY, 'Authorization': `Bearer ${SUPA_ANON_KEY}` }
        }).then(r => r.json());

        let p2 = fetch(`${SUPA_URL}/rest/v1/trip_pengiriman?${dateQuery ? dateQuery.slice(1) + '&' : ''}order=tanggal.desc,created_at.desc&limit=${limitCF}`, {
            headers: { 'apikey': SUPA_ANON_KEY, 'Authorization': `Bearer ${SUPA_ANON_KEY}` }
        }).then(r => r.json());

        let p3 = fetch(`${SUPA_URL}/rest/v1/dompet_rembes?status_reimburse=neq.BELUM&select=cashflow_id,tanggal,nominal,relasi,kategori,keterangan,status_reimburse&order=tanggal.desc&limit=1000`, {
            headers: { 'apikey': SUPA_ANON_KEY, 'Authorization': `Bearer ${SUPA_ANON_KEY}` }
        }).then(r => r.ok ? r.json() : []).catch(() => []);

        let [rawCF, rawTrips, remDone] = await Promise.all([
            p1,
            p2,
            p3,
            typeof fetchArmadaOilServiceHistoryCBL === 'function' ? fetchArmadaOilServiceHistoryCBL() : Promise.resolve([])
        ]);
        if (Array.isArray(remDone)) {
            if (typeof setReimbursedDompetCacheCBL === 'function') {
                setReimbursedDompetCacheCBL(remDone);
            } else {
                window._reimbursedCashflowIds = new Set(remDone.map(x => Number(x.cashflow_id)).filter(n => n > 0));
            }
        }

        // Filter expenses khusus armada ini (gunakan helper agar Uang Jalan Solar Truk tidak nyasar ke pickup)
        let myExpenses = (Array.isArray(rawCF) ? rawCF : []).filter(item => {
            if (typeof doesCashflowMatchArmadaCBL === 'function') {
                return doesCashflowMatchArmadaCBL(item, targetArmada);
            }
            let str = `${item.armada || ''} ${item.relasi || ''} ${item.keterangan || ''}`.toUpperCase();
            return str.includes(targetArmada.toUpperCase());
        });

        // Filter trips khusus armada ini
        let myTrips = (Array.isArray(rawTrips) ? rawTrips : []).filter(t => {
            return (t.armada || '').toUpperCase().includes(targetArmada.toUpperCase());
        });

        // Odometer terakhir
        let lastOdo = '- KM';
        for (let item of myExpenses) {
            let m = (item.keterangan || '').match(/Spido:\s*([0-9]+)\s*KM/i);
            if (m) {
                lastOdo = `${nf.format(m[1])} KM`;
                break;
            }
        }

        let totalBiaya = myExpenses.reduce((s, i) => s + (parseFloat(i.nominal) || 0), 0);

        if (odoEl) odoEl.innerText = lastOdo;
        if (biayaEl) biayaEl.innerText = `Rp ${nf.format(totalBiaya)}`;
        if (ritEl) ritEl.innerText = `${myTrips.length} Rit`;

        let oilReminderEl = document.getElementById('driver-armada-oil-reminder-box');
        if (oilReminderEl && typeof computeArmadaOilServiceStatusCBL === 'function' && typeof renderArmadaOilReminderCardHtmlCBL === 'function') {
            let oilStatus = computeArmadaOilServiceStatusCBL(targetArmada, myExpenses);
            if (lastOdo === '- KM' && oilStatus.latestKm > 0 && odoEl) {
                odoEl.innerText = `${nf.format(oilStatus.latestKm)} KM`;
            }
            oilReminderEl.innerHTML = renderArmadaOilReminderCardHtmlCBL(targetArmada, oilStatus, { compact: false });
        }

        // Render List Catatan Servis & BBM
        window._driverArmadaExpensesMap = {};
        myExpenses.forEach(it => { if (it && it.id) window._driverArmadaExpensesMap[it.id] = it; });

        if (servisContainer) {
            if (myExpenses.length === 0) {
                servisContainer.innerHTML = `<div style="text-align:center; padding:25px; color:#94a3b8; font-style:italic; background:#ffffff; border-radius:10px; border:1px solid #e2e8f0;">Belum ada catatan servis/BBM untuk mobil ${targetArmada} pada periode ${periodeTag}.</div>`;
            } else {
                servisContainer.innerHTML = myExpenses.map(item => {
                    let ket = item.keterangan || '-';
                    let odoM = ket.match(/Spido:\s*([0-9]+)\s*KM/i);
                    let odoStr = odoM ? ` • Spido: ${nf.format(odoM[1])} KM` : '';
                    let stBbm = (typeof getBbmMissingStatusCBL === 'function')
                        ? getBbmMissingStatusCBL(item)
                        : { hasBukti: !!(item.bukti_url && item.bukti_url !== '-'), needsBukti: !(item.bukti_url && item.bukti_url !== '-'), needsSpido: false, needsAction: !(item.bukti_url && item.bukti_url !== '-'), badgeLabel: 'Perlu Struk', btnLabel: 'Upload Struk' };
                    let hasBukti = stBbm.hasBukti;
                    let needsLengkapi = stBbm.needsAction;

                    let katBadge = `<span style="background:#eff6ff; color:#1d4ed8; font-size:10px; font-weight:700; padding:2px 6px; border-radius:4px; display:inline-flex; align-items:center; gap:2px;"><span class="material-symbols-outlined" style="font-size:12px;">receipt</span> ${item.kategori || 'Operasional'}</span>`;
                    if ((item.kategori || '').includes('BBM')) {
                        katBadge = `<span style="background:#fef3c7; color:#b45309; font-size:10px; font-weight:700; padding:2px 6px; border-radius:4px; display:inline-flex; align-items:center; gap:2px;"><span class="material-symbols-outlined" style="font-size:12px; color:#d97706;">local_gas_station</span> BBM/Solar</span>`;
                    } else if (ket.toLowerCase().includes('ban') || ket.toLowerCase().includes('angin')) {
                        katBadge = `<span style="background:#fee2e2; color:#b91c1c; font-size:10px; font-weight:700; padding:2px 6px; border-radius:4px; display:inline-flex; align-items:center; gap:2px;"><span class="material-symbols-outlined" style="font-size:12px; color:#dc2626;">tire_repair</span> Ban/Angin</span>`;
                    } else if (ket.toLowerCase().includes('oli') || ket.toLowerCase().includes('servis')) {
                        katBadge = `<span style="background:#dbeafe; color:#1e40af; font-size:10px; font-weight:700; padding:2px 6px; border-radius:4px; display:inline-flex; align-items:center; gap:2px;"><span class="material-symbols-outlined" style="font-size:12px; color:#2563eb;">build</span> Servis/Oli</span>`;
                    } else if (ket.toLowerCase().includes('cuci')) {
                        katBadge = `<span style="background:#e0f2fe; color:#0369a1; font-size:10px; font-weight:700; padding:2px 6px; border-radius:4px; display:inline-flex; align-items:center; gap:2px;"><span class="material-symbols-outlined" style="font-size:12px; color:#0284c7;">local_car_wash</span> Cuci Mobil</span>`;
                    }

                    let buktiBtn = hasBukti
                        ? `<a href="${item.bukti_url}" target="_blank" style="background:#eff6ff; color:#2563eb; font-size:10px; font-weight:700; padding:3px 7px; border-radius:5px; text-decoration:none; display:inline-flex; align-items:center; gap:2px;">
                             <span class="material-symbols-outlined" style="font-size:12px;">receipt</span> Bukti
                           </a>`
                        : '';
                    let lengkapiIcon = stBbm.needsBukti ? 'add_a_photo' : 'speed';
                    let lengkapiBtn = (item.id && needsLengkapi)
                        ? `<button type="button" onclick="bukaModalLengkapiBBMDriver(${item.id})"
                             style="background:#fef3c7; color:#92400e; border:1px solid #f59e0b; font-size:10px; font-weight:800; padding:4px 8px; border-radius:6px; cursor:pointer; display:inline-flex; align-items:center; gap:3px;">
                             <span class="material-symbols-outlined" style="font-size:13px;">${lengkapiIcon}</span> ${stBbm.btnLabel}
                           </button>`
                        : '';

                    return `
                        <div style="background:${needsLengkapi ? '#fffbeb' : '#ffffff'}; border:1.5px solid ${needsLengkapi ? '#f59e0b' : '#e2e8f0'}; border-radius:10px; padding:12px; margin-bottom:8px; box-shadow:0 1px 3px rgba(0,0,0,0.02);">
                            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px; gap:6px; flex-wrap:wrap;">
                                <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                                    ${katBadge}
                                    ${needsLengkapi ? `<span style="background:#fee2e2; color:#b91c1c; font-size:9.5px; font-weight:800; padding:2px 6px; border-radius:4px;">${stBbm.badgeLabel}</span>` : ''}
                                    <span style="font-size:10px; color:#64748b;">${item.tanggal}</span>
                                </div>
                                <div style="font-size:13px; font-weight:800; color:#15803d;">Rp ${nf.format(item.nominal)}</div>
                            </div>
                            <div style="font-size:11px; color:#334155; line-height:1.4;">${ket}</div>
                            <div style="display:flex; justify-content:space-between; align-items:center; margin-top:7px; font-size:10px; color:#64748b; gap:6px; flex-wrap:wrap;">
                                <span>Dicatat oleh: <b>${item.petugas || activeUser || 'Admin'}</b>${odoStr}</span>
                                <div style="display:flex; align-items:center; gap:5px;">
                                    ${buktiBtn}
                                    ${lengkapiBtn}
                                </div>
                            </div>
                        </div>
                    `;
                }).join('');
            }
        }

        // Render List Riwayat Perjalanan
        if (ritContainer) {
            if (myTrips.length === 0) {
                ritContainer.innerHTML = `<div style="text-align:center; padding:25px; color:#94a3b8; font-style:italic; background:#ffffff; border-radius:10px; border:1px solid #e2e8f0;">Belum ada riwayat pengantaran untuk mobil ${targetArmada}.</div>`;
            } else {
                ritContainer.innerHTML = myTrips.map(tr => {
                    let waktuStr = tr.waktu_berangkat
                        ? new Date(tr.waktu_berangkat).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })
                        : '-';
                    let manifest = tr.manifest_items || [];
                    let relasiList = [...new Set(manifest.map(m => m.relasi).filter(Boolean))].join(', ') || tr.catatan || 'Konsumen';
                    let pakanList = manifest.map(m => `${m.pakan} (${m.qty} Kg)`).join(', ') || '-';

                    let firstRelasi = manifest[0]?.relasi || tr.catatan;
                    let rData = firstRelasi ? (window.tripState.cachedRelasiMap[firstRelasi] || {}) : {};
                    let rLat = rData.lat ? parseFloat(rData.lat) : null;
                    let rLng = rData.lng ? parseFloat(rData.lng) : null;
                    let mapsBtn = (rLat && rLng)
                        ? `<a href="https://www.google.com/maps/dir/?api=1&origin=${LAT_GUDANG_CBL},${LNG_GUDANG_CBL}&destination=${rLat},${rLng}" target="_blank" style="display:inline-flex; align-items:center; gap:2px; font-size:10px; font-weight:700; color:#1d4ed8; background:#eff6ff; padding:2px 6px; border-radius:4px; text-decoration:none;">
                             <span class="material-symbols-outlined" style="font-size:12px;">map</span> Maps
                           </a>`
                        : '';

                    return `
                        <div style="background:#ffffff; border:1px solid #e2e8f0; border-radius:10px; padding:12px; margin-bottom:8px; box-shadow:0 1px 3px rgba(0,0,0,0.02);">
                            <div style="display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:4px;">
                                <div>
                                    <div style="font-size:12px; font-weight:800; color:#1e3a8a;">${relasiList}</div>
                                    <div style="font-size:10px; color:#64748b;">${tr.tanggal} (${waktuStr}) • ${tr.jarak_tempuh_km || 0} Km PP</div>
                                </div>
                                ${mapsBtn}
                            </div>
                            <div style="font-size:11px; color:#475569; margin-top:4px;">${pakanList}</div>
                            <div style="display:flex; justify-content:space-between; align-items:center; margin-top:6px; font-size:10px;">
                                <span style="font-weight:700; color:#15803d;">Total Muatan: ${nf.format(tr.total_kg || 0)} Kg</span>
                                <span style="background:#dcfce7; color:#15803d; font-weight:700; padding:2px 6px; border-radius:4px;">${tr.status_trip || 'SELESAI'}</span>
                            </div>
                        </div>
                    `;
                }).join('');
            }
        }
    } catch (err) {
        if (servisContainer) servisContainer.innerHTML = `<div style="text-align:center; padding:20px; color:#dc2626;">Gagal memuat log: ${err.message}</div>`;
    }
}

// Modal Lengkapi Foto Struk & Angka Spidometer oleh Sopir (sinkron ke cashflow & dompet_rembes)
function bukaModalLengkapiBBMDriver(cfId) {
    let item = window._driverArmadaExpensesMap?.[cfId];
    if (!item) return alert("Data catatan tidak ditemukan. Silakan Segarkan.");
    let nf = new Intl.NumberFormat('id-ID');
    let odoM = (item.keterangan || '').match(/Spido:\s*([0-9]+)\s*KM/i);
    let existingOdo = odoM ? odoM[1] : '';
    let stBbm = (typeof getBbmMissingStatusCBL === 'function')
        ? getBbmMissingStatusCBL(item)
        : { hasBukti: !!(item.bukti_url && item.bukti_url !== '-'), needsBukti: !(item.bukti_url && item.bukti_url !== '-'), needsSpido: false, btnLabel: 'Lengkapi Struk & Spido' };
    let hasBukti = stBbm.hasBukti;

    document.getElementById('modal-lengkapi-bbm-driver')?.remove();
    let wrap = document.createElement('div');
    wrap.id = 'modal-lengkapi-bbm-driver';
    wrap.style.cssText = 'position:fixed; inset:0; background:rgba(15,23,42,0.72); backdrop-filter:blur(2px); z-index:10096; display:flex; align-items:center; justify-content:center; padding:16px; box-sizing:border-box;';
    wrap.innerHTML = `
        <div style="background:#ffffff; border-radius:16px; width:100%; max-width:390px; padding:18px; box-shadow:0 20px 44px rgba(0,0,0,0.34);">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
                <div style="font-size:14.5px; font-weight:800; color:#0f172a; display:flex; align-items:center; gap:6px;">
                    <span class="material-symbols-outlined" style="font-size:20px; color:#d97706;">${stBbm.needsBukti ? 'add_a_photo' : 'speed'}</span>
                    ${stBbm.btnLabel || 'Lengkapi Laporan BBM'}
                </div>
                <button type="button" onclick="document.getElementById('modal-lengkapi-bbm-driver')?.remove()"
                    style="background:#f1f5f9; border:none; width:28px; height:28px; border-radius:8px; cursor:pointer; font-weight:800; color:#475569;">✕</button>
            </div>
            <div style="background:#fffbeb; border:1px solid #fde68a; border-radius:10px; padding:9px 11px; margin-bottom:12px; font-size:11.5px; color:#78350f;">
                <div style="font-weight:800; color:#92400e;">${item.kategori || 'BBM / Solar'} · Rp ${nf.format(item.nominal || 0)}</div>
                <div style="font-size:10.5px; margin-top:2px;">${item.tanggal} · ${item.relasi || '-'}</div>
                <div style="font-size:10.5px; color:#475569; margin-top:2px;">${item.keterangan || '-'}</div>
            </div>
            <div style="margin-bottom:10px;">
                <label style="display:block; font-size:11.5px; font-weight:800; color:#334155; margin-bottom:4px;">Angka Odometer / Spidometer (KM) ${stBbm.needsSpido ? '(Wajib)' : '(Opsional)'}</label>
                <input type="number" id="lengkapi-bbm-km-input" value="${existingOdo}" placeholder="Contoh: 125430"
                    style="width:100%; padding:9px 11px; border:1.5px solid #cbd5e1; border-radius:9px; font-size:13px; font-weight:700; box-sizing:border-box;">
            </div>
            ${!hasBukti ? `
                <div style="margin-bottom:12px;">
                    <label style="display:block; font-size:11.5px; font-weight:800; color:#334155; margin-bottom:5px;">Foto Struk BBM (Wajib)</label>
                    <input type="file" id="lengkapi-bbm-file-input" accept="image/*" capture="environment" class="hidden" onchange="previewFotoKameraBbmCBL(this, 'lengkapi-bbm-foto-preview', 'btn-cam-lengkapi-bbm')">
                    <button type="button" id="btn-cam-lengkapi-bbm" onclick="document.getElementById('lengkapi-bbm-file-input').click()"
                        style="width:100%; padding:10px 12px; border:1.5px solid #f59e0b; border-radius:9px; background:#fffbeb; color:#92400e; font-size:12px; font-weight:800; cursor:pointer; display:flex; align-items:center; justify-content:center; gap:6px;">
                        <span class="material-symbols-outlined" style="font-size:18px; color:#d97706;">photo_camera</span> Ambil Foto Struk (Kamera)
                    </button>
                    <div id="lengkapi-bbm-foto-preview" class="hidden" style="margin-top:8px; text-align:center;"></div>
                </div>
            ` : `
                <div style="margin-bottom:12px; font-size:11px; color:#15803d; background:#f0fdf4; border:1px solid #bbf7d0; border-radius:8px; padding:7px 10px;">
                    ✅ Foto struk sudah terunggah. Anda cukup mengisi angka Spidometer saja.
                </div>
            `}
            <div style="display:flex; gap:8px;">
                <button type="button" onclick="document.getElementById('modal-lengkapi-bbm-driver')?.remove()"
                    style="flex:1; padding:10px; border-radius:9px; border:1px solid #cbd5e1; background:#f8fafc; color:#475569; font-size:12px; font-weight:800; cursor:pointer;">Batal</button>
                <button type="button" id="btn-simpan-lengkapi-bbm-driver" onclick="simpanLengkapiBBMDriver(${cfId})"
                    style="flex:2; padding:10px; border-radius:9px; border:none; background:#15803d; color:#ffffff; font-size:12px; font-weight:800; cursor:pointer;">Simpan & Sinkronkan</button>
            </div>
        </div>
    `;
    document.body.appendChild(wrap);
}
window.bukaModalLengkapiBBMDriver = bukaModalLengkapiBBMDriver;

async function simpanLengkapiBBMDriver(cfId) {
    let item = window._driverArmadaExpensesMap?.[cfId];
    if (!item) return;
    let kmVal = parseInt(document.getElementById('lengkapi-bbm-km-input')?.value || '0', 10) || 0;
    let fileInput = document.getElementById('lengkapi-bbm-file-input');
    let file = fileInput?.files?.[0] || null;
    let existingBukti = (item.bukti_url && item.bukti_url !== '-') ? item.bukti_url : '';

    if (!file && !existingBukti && kmVal <= 0) {
        return alert("Isi angka Spidometer atau pilih foto struk terlebih dahulu!");
    }

    let btn = document.getElementById('btn-simpan-lengkapi-bbm-driver');
    if (btn) { btn.disabled = true; btn.innerText = 'Menyimpan...'; }

    try {
        let finalBuktiUrl = existingBukti || '-';
        if (file && typeof uploadGambarKeSupabase === 'function') {
            let rawDataUrl = await new Promise((resolve, reject) => {
                let fr = new FileReader();
                fr.onload = () => resolve(fr.result);
                fr.onerror = () => reject(new Error('Gagal membaca file gambar'));
                fr.readAsDataURL(file);
            });
            let compRes = (typeof kompresDataUrlAgarRamping === 'function')
                ? await kompresDataUrlAgarRamping(rawDataUrl, 380000)
                : rawDataUrl;
            let finalDataUrl = (compRes && typeof compRes === 'object') ? (compRes.dataUrl || rawDataUrl) : compRes;
            let parts = finalDataUrl.split(',');
            let mimeMatch = parts[0].match(/:(.*?);/);
            let mime = mimeMatch ? mimeMatch[1] : 'image/jpeg';
            let base64 = parts[1];
            let rawFilename = `armada_lengkapi_${cfId}_${Date.now()}.jpg`;
            finalBuktiUrl = await uploadGambarKeSupabase(base64, mime, 'cashflow', rawFilename);
        }

        let newKet = String(item.keterangan || '').trim();
        if (kmVal > 0) {
            if (/Spido:\s*[0-9]+\s*KM/i.test(newKet)) {
                newKet = newKet.replace(/Spido:\s*[0-9]+\s*KM/i, `Spido: ${kmVal} KM`);
            } else {
                newKet = newKet ? `${newKet} - Spido: ${kmVal} KM` : `Spido: ${kmVal} KM`;
            }
        }

        // 1. Update tabel cashflow
        let resCf = await fetch(`${SUPA_URL}/rest/v1/cashflow?id=eq.${encodeURIComponent(cfId)}`, {
            method: 'PATCH',
            headers: {
                'apikey': SUPA_ANON_KEY,
                'Authorization': `Bearer ${SUPA_ANON_KEY}`,
                'Content-Type': 'application/json',
                'Prefer': 'return=minimal'
            },
            body: JSON.stringify({
                bukti_url: finalBuktiUrl,
                keterangan: newKet
            })
        });
        if (!resCf.ok) throw new Error('Gagal memperbarui catatan cashflow.');

        // 2. Sinkron balik ke tabel dompet_rembes (jika berasal dari Dompet Rembes)
        await fetch(`${SUPA_URL}/rest/v1/dompet_rembes?cashflow_id=eq.${encodeURIComponent(cfId)}`, {
            method: 'PATCH',
            headers: {
                'apikey': SUPA_ANON_KEY,
                'Authorization': `Bearer ${SUPA_ANON_KEY}`,
                'Content-Type': 'application/json',
                'Prefer': 'return=minimal'
            },
            body: JSON.stringify({
                bukti_url: finalBuktiUrl,
                struk_status: (finalBuktiUrl && finalBuktiUrl !== '-') ? 'ADA' : 'BELUM',
                keterangan: newKet
            })
        }).catch(() => {});

        document.getElementById('modal-lengkapi-bbm-driver')?.remove();
        alert('✅ Struk & Spidometer berhasil disimpan dan tersinkron ke Cashflow & Dompet Rembes!');
        await loadArmadaDriver();
        if (typeof loadDriverMonthlyStats === 'function') await loadDriverMonthlyStats();
    } catch (err) {
        alert('Gagal menyimpan: ' + err.message);
        if (btn) { btn.disabled = false; btn.innerText = 'Simpan & Sinkronkan'; }
    }
}
window.simpanLengkapiBBMDriver = simpanLengkapiBBMDriver;

function switchDriverArmadaSubTab(subtab) {
    let btnServis = document.getElementById('btn-tab-supir-servis');
    let btnRit = document.getElementById('btn-tab-supir-rit');
    let viewServis = document.getElementById('driver-armada-view-servis');
    let viewRit = document.getElementById('driver-armada-view-rit');

    if (subtab === 'servis') {
        if (btnServis) { btnServis.style.background = '#2563eb'; btnServis.style.color = '#ffffff'; btnServis.style.borderColor = '#2563eb'; }
        if (btnRit) { btnRit.style.background = '#ffffff'; btnRit.style.color = '#475569'; btnRit.style.borderColor = '#cbd5e1'; }
        if (viewServis) viewServis.classList.remove('hidden');
        if (viewRit) viewRit.classList.add('hidden');
    } else {
        if (btnServis) { btnServis.style.background = '#ffffff'; btnServis.style.color = '#475569'; btnServis.style.borderColor = '#cbd5e1'; }
        if (btnRit) { btnRit.style.background = '#2563eb'; btnRit.style.color = '#ffffff'; btnRit.style.borderColor = '#2563eb'; }
        if (viewServis) viewServis.classList.add('hidden');
        if (viewRit) viewRit.classList.remove('hidden');
    }
}


// Cetak Slip Klaim Upah Supir / Kernek (Kartu Piutang & Pengajuan Kasir)
function parseKlaimKruRecord(r) {
    if (!r) return null;
    let m = (typeof parseManifestSafe === 'function' ? parseManifestSafe(r)[0] : (Array.isArray(r.manifest_items) ? r.manifest_items[0] : null)) || {};
    let uid = Number(m.user_id || r.sopir_user_id || 0);
    let nom = Math.round(Number(m.nominal) || 0);
    if (uid <= 0 || nom <= 0) return null;
    return {
        id: r.id,
        user_id: uid,
        nama_kru: m.nama_kru || 'Kru',
        role_kru: m.role_kru || 'kru',
        jenis_klaim: m.jenis_klaim || 'INSENTIF_MUAT',
        nominal: nom,
        total_kg: Number(m.total_kg) || 0,
        status: m.status || r.status_klaim || 'MENUNGGU',
        tanggal: r.tanggal || (m.tanggal_pengajuan ? String(m.tanggal_pengajuan).slice(0, 10) : ''),
        created_at: m.tanggal_pengajuan || r.created_at || '',
        disetujui_pada: m.tanggal_cair || m.tanggal_pengajuan || r.created_at || '',
        periode_start: m.periode_start || null,
        periode_end: m.periode_end || null,
        periode_label: m.periode_label || null,
        catatan: m.catatan || r.catatan || '',
        metode_bayar: m.metode_bayar || '',
        bank_tujuan: m.bank_tujuan || '',
        no_rekening: m.no_rekening || '',
        atas_nama_rekening: m.atas_nama_rekening || '',
        disetujui_oleh: m.disetujui_oleh || '',
        alasan_tolak: m.alasan_tolak || '',
        bukti_url: m.bukti_url || '',
        snapshot_slip: m.snapshot_slip || null,
        ttd_kru: m.ttd_kru || null,
        ttd_admin: m.ttd_admin || null
    };
}
window.parseKlaimKruRecord = parseKlaimKruRecord;

function terbilangRupiahSlipCBL(angka) {
    let n = Math.floor(Math.abs(Number(angka) || 0));
    if (n === 0) return "Nol Rupiah";
    const satuan = ["", "Satu", "Dua", "Tiga", "Empat", "Lima", "Enam", "Tujuh", "Delapan", "Sembilan", "Sepuluh", "Sebelas"];
    const conv = (x) => {
        if (x < 12) return satuan[x];
        if (x < 20) return conv(x - 10) + " Belas";
        if (x < 100) return conv(Math.floor(x / 10)) + " Puluh" + (x % 10 ? " " + conv(x % 10) : "");
        if (x < 200) return "Seratus" + (x - 100 ? " " + conv(x - 100) : "");
        if (x < 1000) return conv(Math.floor(x / 100)) + " Ratus" + (x % 100 ? " " + conv(x % 100) : "");
        if (x < 2000) return "Seribu" + (x - 1000 ? " " + conv(x - 1000) : "");
        if (x < 1000000) return conv(Math.floor(x / 1000)) + " Ribu" + (x % 1000 ? " " + conv(x % 1000) : "");
        if (x < 1000000000) return conv(Math.floor(x / 1000000)) + " Juta" + (x % 1000000 ? " " + conv(x % 1000000) : "");
        return String(x);
    };
    return (Number(angka) < 0 ? "Minus " : "") + conv(n).replace(/\s+/g, " ").trim() + " Rupiah";
}

async function cetakSlipKlaimDriver(targetUserParam = null, customTripsParam = null, customFilterLabel = null, frozenClaimParam = null) {
    let meUser = targetUserParam || (window.tripState.cachedUsers || []).find(u => u.nama === activeUser);
    if (!meUser) {
        alert("Sesi kru/driver tidak ditemukan.");
        return;
    }

    // Buka jendela cetak secara sinkron di awal agar tidak diblokir popup blocker Safari/iOS
    let printWindow = window.open("", "_blank", "width=820,height=860");
    if (!printWindow) {
        alert("Popup diblokir browser. Izinkan popup untuk mencetak Kuitansi Pencairan.");
        return;
    }
    printWindow.document.write(`<!DOCTYPE html><html><body style="font-family:sans-serif;text-align:center;padding:60px;color:#475569;">⏳ Menyiapkan Kuitansi Pencairan Saldo untuk <b>${meUser.nama}</b>...</body></html>`);

    let nf = new Intl.NumberFormat("id-ID");
    let filterLabel = customFilterLabel || window.tripState.currentFilterLabel || "Tabungan Aktif";
    let tglCairIso = (frozenClaimParam && frozenClaimParam.tanggal)
        ? String(frozenClaimParam.tanggal).slice(0, 10)
        : new Date().toISOString().split("T")[0];
    let tglCairIndo = tglCairIso.split("-").reverse().join("/");
    let tglCetak = new Date().toLocaleDateString("id-ID", {
        day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit"
    });

    // Hitung Saldo Sebelum Pencairan & Sisa Saldo secara akurat dari ledger (s/d tanggal pencairan)
    let totalHakAll = 0;
    let sudahCairSebelum = 0;
    let totalRitValid = 0;
    let totalPorsiKgValid = 0;
    let porsiByTarif = {}; // { 10: { kg, rp, count }, 15: { kg, rp, count } }
    let targetClaimId = frozenClaimParam?.id ? Number(frozenClaimParam.id) : null;
    // Rentang periode tutup buku tgl 25 (prioritas dari metadata klaim; jika slip preview baru, pakai siklus tutup buku terakhir)
    let defaultCycSlip = getLatestEligibleCutoffCycle25(new Date(tglCairIso + "T00:00:00"));
    let slipPeriodeStart = frozenClaimParam?.periode_start || (!frozenClaimParam ? defaultCycSlip.startDate : CUTOFF_SHARING_KRU_DATE);
    let slipPeriodeEnd = frozenClaimParam?.periode_end || (!frozenClaimParam ? defaultCycSlip.endDate : tglCairIso);
    let slipPeriodeRangeLabel = frozenClaimParam?.periode_label
        || `${formatTglPendekIndoCBL(slipPeriodeStart)} – ${formatTglPendekIndoCBL(slipPeriodeEnd)}`;

    try {
        let supaHeaders = { "apikey": SUPA_ANON_KEY, "Authorization": `Bearer ${SUPA_ANON_KEY}` };
        let resAll = await fetch(`${SUPA_URL}/rest/v1/trip_pengiriman?tanggal=gte.${CUTOFF_SHARING_KRU_DATE}&order=tanggal.asc,created_at.asc&limit=3000`, {
            headers: supaHeaders
        }).then(r => r.ok ? r.json() : []);

        let rowsAll = Array.isArray(resAll) ? resAll : [];
        let validTrips = rowsAll.filter(tr =>
            tr.armada !== KLAIM_KRU_ARMADA_SENTINEL &&
            tr.status_trip === "SELESAI" &&
            isTripLayakSharingKru(tr) &&
            getTripKruIds(tr).includes(Number(meUser.id)) &&
            (!tr.tanggal || tr.tanggal <= slipPeriodeEnd)
        );
        validTrips.forEach(tr => {
            let resU = hitungUpahSayaDiTrip(tr, Number(meUser.id));
            let uRp = resU.upah || 0;
            let tTarif = resU.tarif || getTarifSharingKruPerKg(tr.tanggal);
            let pKg = tTarif > 0 ? (uRp / tTarif) : (resU.porsiKg || 0);
            totalHakAll += uRp;
            totalRitValid += 1;
            totalPorsiKgValid += pKg;
            if (!porsiByTarif[tTarif]) porsiByTarif[tTarif] = { kg: 0, rp: 0, count: 0 };
            porsiByTarif[tTarif].kg += pKg;
            porsiByTarif[tTarif].rp += uRp;
            porsiByTarif[tTarif].count += 1;
        });

        let myClaims = rowsAll
            .filter(r => r.armada === KLAIM_KRU_ARMADA_SENTINEL)
            .map(r => parseKlaimKruRecord(r))
            .filter(k => k && Number(k.user_id) === Number(meUser.id));

        myClaims.forEach(k => {
            if (k.status !== "CAIR") return;
            if (targetClaimId && Number(k.id) === targetClaimId) return;
            if (frozenClaimParam) {
                let kTgl = String(k.tanggal || "").slice(0, 10);
                if (kTgl > tglCairIso) return;
                if (kTgl === tglCairIso && targetClaimId && Number(k.id) > targetClaimId) return;
            }
            sudahCairSebelum += (parseFloat(k.nominal) || 0);
        });
    } catch (errCalc) {
        console.warn("Gagal hitung saldo ledger kuitansi (pakai fallback):", errCalc);
    }

    let saldoSebelum = Math.round(totalHakAll - sudahCairSebelum);
    let nominalCair = (frozenClaimParam && Number(frozenClaimParam.nominal) > 0)
        ? Math.round(Number(frozenClaimParam.nominal))
        : Math.max(0, saldoSebelum);
    let sisaSaldo = Math.round(saldoSebelum - nominalCair);

    let isSudahCair = frozenClaimParam ? (frozenClaimParam.status === "CAIR") : false;
    let isTarikLunas = (sisaSaldo <= 0 && nominalCair > 0);
    let metodeStr = (frozenClaimParam && frozenClaimParam.catatan && frozenClaimParam.catatan.toLowerCase().includes("transfer"))
        ? "Transfer"
        : "Cash / Tunai";
    let catatanStr = (frozenClaimParam && frozenClaimParam.catatan) ? frozenClaimParam.catatan : (isTarikLunas ? "Pencairan penuh saldo insentif" : "Pencairan sebagian saldo insentif");
    let accByStr = (frozenClaimParam && frozenClaimParam.disetujui_oleh) ? frozenClaimParam.disetujui_oleh : "Wildan (Admin Pusat)";
    let noBukti = `KLM-${tglCairIso.replace(/-/g, "")}-${targetClaimId || String(meUser.id).padStart(2, "0")}`;

    let jenisBadgeText = isTarikLunas ? "PENCAIRAN LUNAS (PENUH)" : "PENCAIRAN SEBAGIAN";
    let periodeCairLabel = slipPeriodeRangeLabel;

    let logoUrlSlip = "";
    try { logoUrlSlip = new URL("Logo CBL.png", window.location.href).href; } catch (e) { logoUrlSlip = "./Logo CBL.png"; }

    let safeUserNama = (meUser.nama || "Kru").replace(/[^a-zA-Z0-9]/g, "_");
    let namaFilePdf = `Kuitansi_Insentif_${safeUserNama}_${tglCairIso}.pdf`;

    let baseUrl = window.location.href.split("?")[0];
    let verificationUrl = `${baseUrl}?klaim_kru=${encodeURIComponent(meUser.nama)}&periode=${encodeURIComponent(filterLabel)}${targetClaimId ? `&claim_id=${encodeURIComponent(targetClaimId)}` : ""}`;
    let qrImgUrl = `https://api.qrserver.com/v1/create-qr-code/?size=110x110&margin=4&data=${encodeURIComponent(verificationUrl)}`;
    let terbilangStr = terbilangRupiahSlipCBL(nominalCair);
    let sisaSaldoLabel = sisaSaldo <= 0
        ? (sisaSaldo < 0 ? `-Rp ${nf.format(Math.abs(sisaSaldo))} (Penyesuaian)` : "Rp 0 (LUNAS)")
        : `Rp ${nf.format(sisaSaldo)}`;

    let nfDec = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 1 });
    let tarifKeysSorted = Object.keys(porsiByTarif).map(Number).sort((a, b) => a - b);
    let rumusHakDetailStr = tarifKeysSorted.map(t => {
        let gT = porsiByTarif[t];
        return `${nfDec.format(gT.kg)} Kg × Rp ${nf.format(t)}/Kg`;
    }).join(" + ");
    let sumberHakSubLabel = totalRitValid > 0
        ? `Cut-off s/d ${formatTglPendekIndoCBL(slipPeriodeEnd)} · ${nf.format(totalRitValid)} orderan · Porsi bersih: ${rumusHakDetailStr}`
        : `Akumulasi hak insentif s/d ${formatTglPendekIndoCBL(slipPeriodeEnd)}`;

    let ttdAdminSlip = (frozenClaimParam && frozenClaimParam.ttd_admin && frozenClaimParam.ttd_admin.url) ? frozenClaimParam.ttd_admin : null;
    if (!ttdAdminSlip && typeof window.ambilMasterTtdAdminCBL === 'function') {
        try {
            let mAdmSlip = await window.ambilMasterTtdAdminCBL(false);
            if (mAdmSlip && mAdmSlip.url) {
                ttdAdminSlip = { url: mAdmSlip.url, signed_at: (frozenClaimParam && frozenClaimParam.disetujui_pada) || new Date().toISOString(), signed_by: mAdmSlip.signed_by || 'A. Wildan' };
            }
        } catch (eTtdS) { }
    }
    let ttdKruSlip = (frozenClaimParam && frozenClaimParam.ttd_kru && frozenClaimParam.ttd_kru.url) ? frozenClaimParam.ttd_kru : null;
    let fmtTtdTs = (iso) => (typeof window.formatWaktuTtdIndoCBL === 'function' ? window.formatWaktuTtdIndoCBL(iso) : '');

    let adminSigHtml = ttdAdminSlip
        ? `<div style="height:46px; display:flex; align-items:center; justify-content:center; margin:4px 0 2px 0;"><img src="${ttdAdminSlip.url}" crossorigin="anonymous" alt="TTD Admin" style="max-height:44px; max-width:150px; object-fit:contain; display:block;"></div>
           <div style="border-top:1px solid #334155; padding-top:4px; font-weight:800;">A. Wildan<br><span style="font-weight:normal; font-size:10px; color:#475569;">Kepala Divisi Pakan</span><br><span style="font-weight:normal; font-size:8.5px; color:#15803d;">TTD Digital: ${fmtTtdTs(ttdAdminSlip.signed_at)}</span></div>`
        : `<div class="sig-line">A. Wildan<br><span style="font-weight:normal; font-size:10px; color:#475569;">Kepala Divisi Pakan</span></div>`;

    let kruSigHtml = ttdKruSlip
        ? `<div style="height:46px; display:flex; align-items:center; justify-content:center; margin:4px 0 2px 0;"><img src="${ttdKruSlip.url}" crossorigin="anonymous" alt="TTD Kru" style="max-height:44px; max-width:150px; object-fit:contain; display:block;"></div>
           <div style="border-top:1px solid #334155; padding-top:4px; font-weight:800;">${meUser.nama}<br><span style="font-weight:normal; font-size:10px; color:#475569; text-transform:capitalize;">${meUser.role || 'Kru Lapangan'}</span><br><span style="font-weight:normal; font-size:8.5px; color:#15803d;">TTD Digital: ${fmtTtdTs(ttdKruSlip.signed_at)}</span></div>`
        : `<div class="sig-line">${meUser.nama}<br><span style="font-weight:normal; font-size:10px; color:#475569; text-transform:capitalize;">${meUser.role || 'Kru Lapangan'}</span></div>`;

    let waTtdFooter = ttdKruSlip
        ? `✅ Kuitansi sudah ditandatangani digital. Cek rincian mutasi & rit:\\n${verificationUrl}`
        : `Terlampir kuitansi pencairan saldo. Silakan klik link berikut untuk cek rincian & bubuhkan *TTD Digital Tanda Terima* langsung dari HP:\\n${verificationUrl}`;

    printWindow.document.open();
    printWindow.document.write(`
        <!DOCTYPE html>
        <html>
        <head>
            <meta charset="utf-8">
            <title>Kuitansi Pencairan Insentif - ${meUser.nama} - ${noBukti}</title>
            <script src="https://cdnjs.cloudflare.com/ajax/libs/html2pdf.js/0.10.1/html2pdf.bundle.min.js"></script>
            <style>
                @page {
                    size: A5 landscape;
                    margin: 4mm;
                }
                body {
                    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif;
                    background: #f1f5f9;
                    margin: 0;
                    padding: 16px;
                    color: #0f172a;
                }
                .toolbar {
                    max-width: 740px;
                    margin: 0 auto 12px auto;
                    display: flex;
                    gap: 8px;
                    justify-content: flex-end;
                    flex-wrap: wrap;
                }
                .btn-tool {
                    padding: 8px 13px;
                    border-radius: 8px;
                    border: none;
                    font-size: 12px;
                    font-weight: 800;
                    cursor: pointer;
                }
                .kuitansi-box {
                    width: 760px;
                    max-width: 100%;
                    box-sizing: border-box;
                    margin: 0 auto;
                    background: #ffffff;
                    border: none;
                    border-radius: 0;
                    padding: 6px 8px;
                    box-shadow: none;
                }
                .kop {
                    display: flex;
                    justify-content: space-between;
                    align-items: flex-start;
                    gap: 10px;
                    border-bottom: 2px solid #0f172a;
                    padding-bottom: 8px;
                    margin-bottom: 9px;
                }
                .info-grid {
                    display: grid;
                    grid-template-columns: 1fr 1fr;
                    gap: 4px 16px;
                    font-size: 11px;
                    margin-bottom: 8px;
                    background: #ffffff;
                    border: 1px solid #cbd5e1;
                    border-radius: 6px;
                    padding: 7px 10px;
                }
                .ledger-table {
                    width: 100%;
                    border-collapse: collapse;
                    margin-bottom: 7px;
                    font-size: 11.5px;
                }
                .ledger-table td {
                    padding: 4.5px 8px;
                    border-bottom: 1px solid #e2e8f0;
                }
                .sig-row {
                    display: grid;
                    grid-template-columns: 1fr 1fr;
                    gap: 20px;
                    text-align: center;
                    margin-top: 10px;
                    font-size: 11px;
                }
                .sig-line {
                    margin-top: 34px;
                    border-top: 1px solid #334155;
                    padding-top: 4px;
                    font-weight: 800;
                }
                @media print {
                    body { background: #ffffff; padding: 0; }
                    .toolbar, #slip-share-status { display: none !important; }
                    .kuitansi-box { border: none; box-shadow: none; padding: 0; width: 100%; max-width: 100%; }
                }
            </style>
        </head>
        <body>
            <div class="toolbar">
                <button type="button" id="btn-share-pdf-wa" class="btn-tool" style="background:#16a34a; color:#fff;" onclick="sharePdfDanSalinWaKlaim()">📤 Share PDF + Salin Teks WA</button>
                <button type="button" class="btn-tool" style="background:#f8fafc; color:#0f172a; border:1px solid #cbd5e1;" onclick="salinTeksWaKlaim()">📋 Salin Teks</button>
                <button type="button" id="btn-download-pdf" class="btn-tool" style="background:#2563eb; color:#fff;" onclick="unduhPdfKlaim()">📄 Unduh PDF</button>
                <button type="button" class="btn-tool" style="background:#0f172a; color:#fff;" onclick="window.print()">🖨️ Cetak</button>
            </div>
            <div id="slip-share-status" style="max-width:680px; margin:0 auto 10px auto; text-align:center; font-size:11.5px; font-weight:700; color:#15803d; display:none;"></div>

            <div id="printable-area" class="kuitansi-box">
                <div class="kop">
                    <div style="display:flex; align-items:center; gap:12px;">
                        <div style="width:116px; height:52px; overflow:hidden; display:flex; align-items:center; justify-content:center; flex-shrink:0;">
                            <img src="${logoUrlSlip}" alt="Logo CBL" style="width:116px; height:116px; display:block;" onerror="this.parentElement.style.display='none'">
                        </div>
                        <div>
                            <div style="font-size:15px; font-weight:900; letter-spacing:0.3px;">PT CBL — LOGISTIK PAKAN</div>
                            <div style="font-size:12px; font-weight:800; color:#334155; margin-top:1px;">BUKTI PENCAIRAN SALDO INSENTIF KRU</div>
                            <div style="font-size:10.5px; color:#64748b; margin-top:2px;">No: <b>${noBukti}</b> · Tanggal: <b>${tglCairIndo}</b></div>
                        </div>
                    </div>
                    <div style="text-align:right;">
                        <div style="display:inline-block; background:#ffffff; color:#0f172a; border:1.5px solid #0f172a; padding:4px 10px; border-radius:4px; font-size:10.5px; font-weight:900; letter-spacing:0.5px;">
                            ${jenisBadgeText}
                        </div>
                        <div style="font-size:10px; font-weight:700; color:#334155; margin-top:4px;">Periode: ${periodeCairLabel}</div>
                    </div>
                </div>

                <div class="info-grid">
                    <div><span style="color:#475569;">Nama Kru:</span> <b>${meUser.nama}</b></div>
                    <div><span style="color:#475569;">Jabatan / Role:</span> <b style="text-transform:capitalize;">${meUser.role || 'Kru'}</b></div>
                    <div><span style="color:#475569;">Rentang Periode:</span> <b>${periodeCairLabel}</b></div>
                    <div><span style="color:#475569;">Metode Bayar:</span> <b>${metodeStr}</b></div>
                    <div><span style="color:#475569;">ACC Admin:</span> <b>${accByStr}</b></div>
                    <div><span style="color:#475569;">Tanggal Cair:</span> <b>${tglCairIndo}</b></div>
                    <div style="grid-column:1 / -1;"><span style="color:#475569;">Catatan:</span> <b>${catatanStr}</b></div>
                </div>

                <table class="ledger-table">
                    <tr>
                        <td style="color:#334155;">
                            <div style="font-weight:700; color:#0f172a;">Total Akumulasi Hak Insentif</div>
                            <div style="font-size:10.5px; color:#475569; margin-top:2px;">${sumberHakSubLabel}</div>
                        </td>
                        <td style="text-align:right; font-weight:700; color:#0f172a; vertical-align:top;">Rp ${nf.format(Math.round(totalHakAll))}</td>
                    </tr>
                    ${sudahCairSebelum > 0 ? `
                    <tr>
                        <td style="color:#334155;">Sudah Dicairkan Sebelumnya</td>
                        <td style="text-align:right; font-weight:700; color:#0f172a;">- Rp ${nf.format(Math.round(sudahCairSebelum))}</td>
                    </tr>
                    ` : ''}
                    <tr>
                        <td style="color:#334155; font-weight:700;">Saldo Tabungan Sebelum Pencairan</td>
                        <td style="text-align:right; font-weight:800; color:#0f172a;">Rp ${nf.format(saldoSebelum)}</td>
                    </tr>
                    <tr>
                        <td style="font-weight:800; color:#0f172a;">Nominal Dicairkan Sekarang</td>
                        <td style="text-align:right; font-size:16px; font-weight:900; color:#0f172a;">- Rp ${nf.format(nominalCair)}</td>
                    </tr>
                    <tr>
                        <td style="font-weight:900; color:#0f172a; border-top:1.5px solid #0f172a; border-bottom:2px solid #0f172a;">SISA SALDO TABUNGAN</td>
                        <td style="text-align:right; font-size:14px; font-weight:900; color:#0f172a; border-top:1.5px solid #0f172a; border-bottom:2px solid #0f172a;">${sisaSaldoLabel}</td>
                    </tr>
                </table>

                <div style="background:#ffffff; border:1px solid #94a3b8; border-radius:5px; padding:5px 9px; font-size:11px; color:#0f172a; margin-bottom:8px;">
                    <b>Terbilang:</b> <i># ${terbilangStr} #</i>
                </div>

                <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; background:#ffffff; border:1px solid #cbd5e1; border-radius:6px; padding:6px 10px; margin-bottom:4px;">
                    <div style="font-size:10px; color:#334155; line-height:1.4;">
                        <div style="font-weight:800; color:#0f172a;">Verifikasi Digital &amp; Rincian Mutasi</div>
                        <div>Scan QR di samping untuk melihat buku mutasi saldo berjalan &amp; rincian pembagian per rit di sistem.</div>
                        <div style="font-size:9px; color:#64748b; margin-top:1px;">Dicetak: ${tglCetak}</div>
                    </div>
                    <img src="${qrImgUrl}" alt="QR Audit" style="width:56px; height:56px; border:1px solid #cbd5e1; border-radius:4px; background:#fff; flex-shrink:0;">
                </div>

                <div class="sig-row">
                    <div>
                        <div>Disetujui Oleh,</div>
                        ${adminSigHtml}
                    </div>
                    <div>
                        <div>Diterima Oleh,</div>
                        ${kruSigHtml}
                    </div>
                </div>
            </div>

            <script>
                var pesanWA = "*BUKTI PENCAIRAN SALDO INSENTIF KRU*\\n"
                    + "PT CBL - Logistik Pakan\\n"
                    + "No: ${noBukti} | Periode: *${periodeCairLabel}*\\n"
                    + "Jenis: *${jenisBadgeText}*\\n\\n"
                    + "• Nama Kru: *${meUser.nama}* (${meUser.role || 'Kru'})\\n"
                    + "• Saldo Sebelum: Rp ${nf.format(saldoSebelum)}\\n"
                    + "• Dicairkan Sekarang: *Rp ${nf.format(nominalCair)}*\\n"
                    + "• Rentang Periode: *${periodeCairLabel}*\\n"
                    + "• Sisa Saldo Tabungan: *${sisaSaldoLabel}*\\n\\n"
                    + "${waTtdFooter}";

                function salinTeksKeClipboard(teks) {
                    try {
                        if (navigator.clipboard && navigator.clipboard.writeText) {
                            navigator.clipboard.writeText(teks).catch(function() {});
                            return true;
                        }
                    } catch (e) {}
                    try {
                        var ta = document.createElement("textarea");
                        ta.value = teks;
                        document.body.appendChild(ta);
                        ta.select();
                        document.execCommand("copy");
                        document.body.removeChild(ta);
                        return true;
                    } catch (e2) { return false; }
                }

                function setStatusSlip(msg, isErr) {
                    var el = document.getElementById("slip-share-status");
                    if (!el) return;
                    el.style.display = "block";
                    el.style.color = isErr ? "#dc2626" : "#15803d";
                    el.innerText = msg;
                }

                function salinTeksWaKlaim() {
                    salinTeksKeClipboard(pesanWA);
                    setStatusSlip("✅ Teks laporan pencairan berhasil disalin! Silakan Paste di grup WhatsApp.", false);
                }

                async function sharePdfDanSalinWaKlaim() {
                    var btn = document.getElementById("btn-share-pdf-wa");
                    var oriText = btn.innerHTML;
                    btn.innerHTML = "⏳ Menyiapkan PDF & Salin Teks...";
                    btn.disabled = true;

                    // 1. Otomatis salin teks WA ke clipboard (sama seperti skema Cetak Invoice)
                    salinTeksKeClipboard(pesanWA);

                    var opt = {
                        margin: [0.15, 0.18, 0.15, 0.18],
                        filename: "${namaFilePdf}",
                        image: { type: "jpeg", quality: 0.98 },
                        html2canvas: { scale: 2, useCORS: true, scrollY: 0 },
                        jsPDF: { unit: "in", format: "a5", orientation: "landscape" }
                    };

                    try {
                        var pdfDataUri = await html2pdf().set(opt).from(document.getElementById("printable-area")).outputPdf("datauristring");
                        var base64Clean = pdfDataUri.split(",")[1];
                        var byteChars = atob(base64Clean);
                        var byteNums = new Array(byteChars.length);
                        for (var i = 0; i < byteChars.length; i++) byteNums[i] = byteChars.charCodeAt(i);
                        var pdfBlob = new Blob([new Uint8Array(byteNums)], { type: "application/pdf" });
                        var filePdf = new File([pdfBlob], "${namaFilePdf}", { type: "application/pdf" });

                        if (navigator.share && (!navigator.canShare || navigator.canShare({ files: [filePdf] }))) {
                            await navigator.share({
                                title: "Kuitansi Pencairan Insentif - ${meUser.nama}",
                                text: pesanWA,
                                files: [filePdf]
                            });
                            setStatusSlip("✅ Berhasil dibagikan! (Teks WA juga sudah disalin — tinggal Paste di grup WA)", false);
                        } else {
                            // Fallback Desktop / browser tanpa Web Share File: unduh PDF otomatis + teks sudah disalin
                            var dlUrl = URL.createObjectURL(pdfBlob);
                            var a = document.createElement("a");
                            a.href = dlUrl;
                            a.download = "${namaFilePdf}";
                            document.body.appendChild(a);
                            a.click();
                            document.body.removeChild(a);
                            setTimeout(function() { URL.revokeObjectURL(dlUrl); }, 3000);
                            setStatusSlip("✅ Teks WA tersalin & file PDF otomatis terunduh! Tinggal Paste teks + lampirkan PDF di grup WhatsApp.", false);
                        }
                    } catch (err) {
                        if (err && err.name === "AbortError") {
                            setStatusSlip("ℹ️ Share dibatalkan (Teks WA tetap sudah tersalin di clipboard).", false);
                        } else {
                            console.error(err);
                            setStatusSlip("⚠️ Gagal membuat PDF otomatis. Teks WA tetap sudah tersalin di clipboard.", true);
                        }
                    } finally {
                        btn.innerHTML = oriText;
                        btn.disabled = false;
                    }
                }

                async function unduhPdfKlaim() {
                    var btn = document.getElementById("btn-download-pdf");
                    var oriText = btn.innerHTML;
                    btn.innerHTML = "⏳ Mengunduh PDF...";
                    btn.disabled = true;
                    try {
                        await html2pdf().set({
                            margin: [0.15, 0.18, 0.15, 0.18],
                            filename: "${namaFilePdf}",
                            image: { type: "jpeg", quality: 0.98 },
                            html2canvas: { scale: 2, useCORS: true, scrollY: 0 },
                            jsPDF: { unit: "in", format: "a5", orientation: "landscape" }
                        }).from(document.getElementById("printable-area")).save();
                    } catch (err) {
                        window.print();
                    } finally {
                        btn.innerHTML = oriText;
                        btn.disabled = false;
                    }
                }
            </script>
        </body>
        </html>
    `);
    printWindow.document.close();
    printWindow.focus();
}

// ====================================================================
// MODAL AUDIT VERIFIKASI DIGITAL KLAIM UPAH (DIBUKA SAAT SCAN QR CODE ATAU KLIK LINK WA)
// ====================================================================
async function bukaModalAuditKlaimPublik(kruNama, periodeLabel, claimIdParam = null) {
    let existing = document.getElementById("screen-audit-klaim-digital");
    if (existing) existing.remove();

    let screen = document.createElement("div");
    screen.id = "screen-audit-klaim-digital";
    screen.style.cssText = "position:fixed; top:0; left:0; width:100vw; height:100vh; background:#f8fafc; z-index:9999999; display:flex; flex-direction:column; overflow:hidden; font-family:-apple-system,BlinkMacSystemFont,\"Segoe UI\",Roboto,sans-serif;";
    screen.innerHTML = `
        <header style="background:linear-gradient(135deg, #1e3a8a, #1d4ed8); color:white; padding:14px 18px; display:flex; justify-content:space-between; align-items:center; box-shadow:0 2px 10px rgba(0,0,0,0.12); flex-shrink:0;">
            <div>
                <div style="display:inline-flex; align-items:center; gap:5px; background:rgba(255,255,255,0.18); padding:2px 8px; border-radius:12px; font-size:10px; font-weight:800; letter-spacing:0.5px; margin-bottom:3px;">
                    <span class="material-symbols-outlined" style="font-size:13px; color:#86efac;">verified</span> VERIFIKASI DIGITAL PT CBL
                </div>
                <h3 style="margin:0; font-size:16px; font-weight:800; letter-spacing:0.3px;">Audit Bukti Pencairan &amp; Mutasi Saldo</h3>
                <div style="font-size:11.5px; opacity:0.9; margin-top:2px;">Petugas: <b>${kruNama}</b>${claimIdParam ? ` | ID Klaim: <b>#${claimIdParam}</b>` : ` | Periode: <b>${periodeLabel}</b>`}</div>
            </div>
            <button type="button" onclick="tutupLayarAuditKlaimPublik()" style="background:rgba(255,255,255,0.18); border:1px solid rgba(255,255,255,0.3); color:white; padding:8px 14px; border-radius:8px; font-size:12px; font-weight:700; cursor:pointer; display:inline-flex; align-items:center; gap:4px;">
                <span>Selesai</span> ✕
            </button>
        </header>

        <main style="flex:1; overflow-y:auto; padding:16px; max-width:760px; width:100%; margin:0 auto; box-sizing:border-box;">
            <div id="audit-claim-summary-box" style="margin-bottom:12px;"></div>
            <div id="audit-claim-ttd-box"></div>
            <div style="margin-bottom:12px;">
                <input type="text" id="cari-audit-card-input" placeholder="🔍 Cari nama konsumen, tanggal, atau pencairan..." 
                       oninput="typeof cblDebounceCall === 'function' ? cblDebounceCall('auditKlaimSearch', () => filterCardsAuditKlaim(this.value), 180) : filterCardsAuditKlaim(this.value)" 
                       style="width:100%; box-sizing:border-box; padding:10px 14px; border:1px solid #cbd5e1; border-radius:10px; font-size:13px; background:#ffffff;">
            </div>

            <div id="audit-cards-container">
                <div style="text-align:center; padding:40px 20px; color:#64748b;">
                    <span class="material-symbols-outlined icon-spin" style="font-size:36px; color:#2563eb;">sync</span>
                    <div style="margin-top:10px; font-size:13px; font-weight:700;">Mengambil bukti pencairan &amp; buku mutasi saldo berjalan...</div>
                </div>
            </div>
        </main>

        <footer style="background:#ffffff; border-top:1px solid #e2e8f0; padding:10px 18px; text-align:center; font-size:11px; color:#64748b; flex-shrink:0;">
            Sistem Dompet Insentif Kru PT CBL • Verifikasi Dokumen Digital
        </footer>
    `;
    document.body.appendChild(screen);

    try {
        let users = [];
        if (window.tripState && Array.isArray(window.tripState.cachedUsers) && window.tripState.cachedUsers.length > 0) {
            users = window.tripState.cachedUsers;
        } else {
            let resUsers = await fetch(`${SUPA_URL}/rest/v1/users_app?select=*`, {
                headers: { "apikey": SUPA_ANON_KEY, "Authorization": `Bearer ${SUPA_ANON_KEY}` }
            });
            if (resUsers.ok) {
                let data = await resUsers.json();
                if (Array.isArray(data)) users = data;
            }
        }
        if (!Array.isArray(users) || users.length === 0) {
            throw new Error("Gagal mengambil data kru dari server.");
        }

        let targetUser = users.find(u => u.nama && u.nama.toLowerCase().trim() === kruNama.toLowerCase().trim())
            || users.find(u => u.nama && u.nama.toLowerCase().includes(kruNama.toLowerCase()))
            || users.find(u => u.nama && kruNama.toLowerCase().includes(u.nama.toLowerCase()));
        if (!targetUser) throw new Error(`Petugas "${kruNama}" tidak ditemukan di database.`);

        let resRows = await fetch(`${SUPA_URL}/rest/v1/trip_pengiriman?tanggal=gte.${CUTOFF_SHARING_KRU_DATE}&order=tanggal.asc,created_at.asc&limit=3000`, {
            headers: { "apikey": SUPA_ANON_KEY, "Authorization": `Bearer ${SUPA_ANON_KEY}` }
        });
        if (!resRows.ok) throw new Error("Gagal mengambil data mutasi dari server.");
        let allRows = await resRows.json();
        let rowsArr = Array.isArray(allRows) ? allRows : [];

        let allClaims = rowsArr
            .filter(r => r.armada === KLAIM_KRU_ARMADA_SENTINEL)
            .map(r => parseKlaimKruRecord(r))
            .filter(k => k && Number(k.user_id) === Number(targetUser.id));

        let targetClaim = claimIdParam ? allClaims.find(k => Number(k.id) === Number(claimIdParam)) : null;
        let cutoffDate = targetClaim?.tanggal ? String(targetClaim.tanggal).slice(0, 10) : null;

        let validTrips = rowsArr.filter(tr =>
            tr.armada !== KLAIM_KRU_ARMADA_SENTINEL &&
            tr.status_trip === "SELESAI" &&
            isTripLayakSharingKru(tr) &&
            getTripKruIds(tr).includes(Number(targetUser.id)) &&
            (!cutoffDate || !tr.tanggal || tr.tanggal <= cutoffDate)
        );

        let relevantClaims = allClaims.filter(k => {
            if (!cutoffDate) return true;
            let kTgl = String(k.tanggal || "").slice(0, 10);
            if (kTgl > cutoffDate) return false;
            if (kTgl === cutoffDate && targetClaim && Number(k.id) > Number(targetClaim.id)) return false;
            return true;
        });

        let getSortKey = (tglStr, isoTs, fb) => {
            let d = String(tglStr || "0000-00-00").slice(0, 10);
            let t = fb || "00:00:00";
            if (isoTs) {
                let dt = new Date(isoTs);
                if (!isNaN(dt.getTime())) {
                    let wib = new Date(dt.getTime() + (7 * 60 * 60 * 1000));
                    t = wib.toISOString().slice(11, 19);
                }
            }
            return `${d} ${t}`;
        };

        let events = [];
        validTrips.forEach(tr => {
            let { upah } = hitungUpahSayaDiTrip(tr, targetUser.id);
            events.push({
                kind: "trip",
                tr,
                upah,
                sortKey: getSortKey(tr.tanggal, tr.waktu_selesai || tr.waktu_berangkat || tr.created_at, "12:00:00")
            });
        });
        relevantClaims.forEach(k => {
            events.push({
                kind: "claim",
                k,
                sortKey: getSortKey(k.tanggal, k.disetujui_pada || k.created_at, "23:59:00")
            });
        });

        events.sort((a, b) => a.sortKey.localeCompare(b.sortKey));
        let running = 0;
        let saldoSebelumTarget = 0;
        let sisaSesudahTarget = 0;
        events.forEach(ev => {
            if (ev.kind === "trip") {
                running += (ev.upah || 0);
            } else if (ev.kind === "claim") {
                if (targetClaim && Number(ev.k.id) === Number(targetClaim.id)) {
                    saldoSebelumTarget = running;
                    if (ev.k.status === "CAIR") running -= (parseFloat(ev.k.nominal) || 0);
                    sisaSesudahTarget = ev.k.status === "CAIR" ? running : (saldoSebelumTarget - (parseFloat(ev.k.nominal) || 0));
                } else if (ev.k.status === "CAIR") {
                    running -= (parseFloat(ev.k.nominal) || 0);
                }
            }
            ev.saldoAfter = running;
        });

        let nf = new Intl.NumberFormat("id-ID");
        let sumBox = document.getElementById("audit-claim-summary-box");
        if (sumBox) {
            if (targetClaim) {
                let isLunasT = sisaSesudahTarget <= 0;
                let stTxt = targetClaim.status === "CAIR" ? "SUDAH CAIR" : (targetClaim.status === "DITOLAK" ? "DITOLAK" : "MENUNGGU ACC");
                sumBox.innerHTML = `
                    <div style="background:#ffffff; border:2px solid ${isLunasT ? '#16a34a' : '#f59e0b'}; border-radius:12px; padding:14px 16px; box-shadow:0 2px 8px rgba(15,23,42,0.05);">
                        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap; margin-bottom:8px;">
                            <div style="font-size:13px; font-weight:900; color:#0f172a;">Bukti Transaksi Pencairan #${targetClaim.id}</div>
                            <span style="background:${isLunasT ? '#dcfce7' : '#fef3c7'}; color:${isLunasT ? '#15803d' : '#b45309'}; font-size:10px; font-weight:900; padding:3px 9px; border-radius:99px;">
                                ${isLunasT ? 'PENCAIRAN LUNAS' : 'PENCAIRAN SEBAGIAN'} · ${stTxt}
                            </span>
                        </div>
                        <div style="font-size:11px; color:#64748b; margin-bottom:10px;">
                            Tanggal: <b>${targetClaim.tanggal || '-'}</b>${targetClaim.disetujui_oleh ? ` · ACC: <b>${targetClaim.disetujui_oleh}</b>` : ''}${targetClaim.catatan ? ` · ${targetClaim.catatan}` : ''}
                            ${targetClaim.bukti_url && targetClaim.bukti_url !== '-' ? ` · <a href="${targetClaim.bukti_url}" target="_blank" style="color:#1d4ed8; font-weight:800; text-decoration:underline;">Lihat Bukti TF / Kuitansi</a>` : ''}
                        </div>
                        <div style="display:grid; grid-template-columns:1fr 1fr 1fr; gap:8px; text-align:center;">
                            <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:8px 6px;">
                                <div style="font-size:9.5px; color:#64748b; font-weight:700;">SALDO SEBELUM</div>
                                <div style="font-size:13px; font-weight:900; color:#0f172a; margin-top:2px;">Rp ${nf.format(saldoSebelumTarget)}</div>
                            </div>
                            <div style="background:#f0fdf4; border:1px solid #86efac; border-radius:8px; padding:8px 6px;">
                                <div style="font-size:9.5px; color:#166534; font-weight:700;">DICAIRKAN</div>
                                <div style="font-size:13px; font-weight:900; color:#15803d; margin-top:2px;">-Rp ${nf.format(targetClaim.nominal || 0)}</div>
                            </div>
                            <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:8px 6px;">
                                <div style="font-size:9.5px; color:#64748b; font-weight:700;">SISA SALDO</div>
                                <div style="font-size:13px; font-weight:900; color:${sisaSesudahTarget < 0 ? '#dc2626' : '#0f172a'}; margin-top:2px;">${sisaSesudahTarget <= 0 ? (sisaSesudahTarget < 0 ? `-Rp ${nf.format(Math.abs(sisaSesudahTarget))}` : 'Rp 0 (LUNAS)') : `Rp ${nf.format(sisaSesudahTarget)}`}</div>
                            </div>
                        </div>
                    </div>
                `;
            } else {
                sumBox.innerHTML = `
                    <div style="background:#ffffff; border:1px solid #cbd5e1; border-radius:12px; padding:12px 14px; display:flex; justify-content:space-between; align-items:center; gap:8px;">
                        <div>
                            <div style="font-size:12px; font-weight:800; color:#0f172a;">Saldo Tabungan Berjalan (${targetUser.nama})</div>
                            <div style="font-size:10.5px; color:#64748b;">Akumulasi sejak 01 Des 2026 (${validTrips.length} pengantaran)</div>
                        </div>
                        <div style="font-size:16px; font-weight:900; color:${running < 0 ? '#dc2626' : '#15803d'};">${running < 0 ? `-Rp ${nf.format(Math.abs(running))}` : `Rp ${nf.format(running)}`}</div>
                    </div>
                `;
            }
        }

        let ttdBox = document.getElementById("audit-claim-ttd-box");
        if (ttdBox && targetClaim && typeof window.renderPanelTtdDiAuditPublikCBL === "function") {
            await window.renderPanelTtdDiAuditPublikCBL(ttdBox, targetClaim, targetUser);
        }

        let container = document.getElementById("audit-cards-container");
        if (!container) return;
        events.reverse();

        if (events.length === 0) {
            container.innerHTML = `
                <div style="text-align:center; padding:50px 20px; color:#64748b; background:#ffffff; border-radius:12px; border:1px solid #e2e8f0;">
                    <div style="font-weight:700; font-size:14px; color:#334155;">Belum ada riwayat mutasi untuk ${targetUser.nama}.</div>
                </div>
            `;
            return;
        }

        let cardsHtml = events.map(ev => {
            let saldoStr = ev.saldoAfter < 0 ? `-Rp ${nf.format(Math.abs(ev.saldoAfter))}` : `Rp ${nf.format(ev.saldoAfter)}`;
            if (ev.kind === "claim") {
                let k = ev.k;
                let tglF = k.tanggal ? k.tanggal.split("-").reverse().slice(0, 2).join("/") : "-";
                let isTargetRow = targetClaim && Number(k.id) === Number(targetClaim.id);
                return `
                    <div class="audit-trip-card" data-search="pencairan saldo ${tglF} ${String(k.catatan || '').toLowerCase()}" style="background:${isTargetRow ? '#fef3c7' : '#fefce8'}; border:${isTargetRow ? '2px solid #f59e0b' : '1px solid #fde68a'}; border-radius:12px; padding:11px 14px; margin-bottom:9px; display:flex; justify-content:space-between; align-items:center;">
                        <div>
                            <div style="font-weight:800; font-size:13px; color:#92400e;">Pencairan Saldo #${k.id} (${k.status})</div>
                            <div style="font-size:11px; color:#78350f; margin-top:2px;">${tglF}${k.catatan ? ` • ${k.catatan}` : ''}${k.disetujui_oleh ? ` • ACC: ${k.disetujui_oleh}` : ''}</div>
                        </div>
                        <div style="text-align:right; flex-shrink:0;">
                            <div style="font-size:14px; font-weight:900; color:${k.status === 'CAIR' ? '#b91c1c' : '#b45309'};">${k.status === 'CAIR' ? '-' : ''}Rp ${nf.format(k.nominal || 0)}</div>
                            <div style="font-size:10px; font-weight:800; color:#334155; margin-top:2px;">Saldo: ${saldoStr}</div>
                            ${k.bukti_url && k.bukti_url !== '-' ? `<a href="${k.bukti_url}" target="_blank" style="display:inline-block; margin-top:3px; font-size:10px; font-weight:800; color:#1d4ed8; text-decoration:underline;">Lihat Bukti</a>` : ''}
                        </div>
                    </div>
                `;
            }

            let tr = ev.tr;
            let rNama = tr.manifest_items?.[0]?.relasi || tr.catatan || "Pengantaran";
            let trKg = parseFloat(tr.total_kg) || 0;
            let tglFormatted = tr.tanggal ? tr.tanggal.split("-").reverse().slice(0, 2).join("/") : "-";
            let inisial = rNama.trim().slice(0, 2).toUpperCase() || "TR";

            return `
                <div class="audit-trip-card" data-search="${rNama.toLowerCase()} ${tglFormatted}" style="background:#ffffff; border:1px solid #e2e8f0; border-radius:12px; padding:11px 14px; margin-bottom:9px; display:flex; justify-content:space-between; align-items:center;">
                    <div style="display:flex; align-items:center; gap:11px; min-width:0;">
                        <div style="width:36px; height:36px; border-radius:50%; background:#f1f5f9; color:#0f172a; display:flex; align-items:center; justify-content:center; font-weight:800; font-size:12px; flex-shrink:0; border:1px solid #cbd5e1;">
                            ${inisial}
                        </div>
                        <div style="min-width:0;">
                            <div style="font-weight:800; font-size:13px; color:#0f172a; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${rNama}</div>
                            <div style="font-size:11px; color:#64748b; margin-top:2px;">${tglFormatted} • <b>${nf.format(trKg)} Kg</b></div>
                        </div>
                    </div>
                    <div style="text-align:right; display:flex; align-items:center; gap:8px; flex-shrink:0;">
                        <div>
                            <div style="font-size:14px; font-weight:800; color:#15803d;">+Rp ${nf.format(ev.upah)}</div>
                            <div style="font-size:10px; font-weight:800; color:#475569; margin-top:2px;">Saldo: ${saldoStr}</div>
                        </div>
                        <button type="button" onclick="bukaModalDetailAuditSingle('${tr.id}', '${targetUser.id}')" style="background:#f8fafc; color:#1e293b; border:1px solid #cbd5e1; padding:5px 9px; border-radius:8px; font-size:10.5px; font-weight:700; cursor:pointer;">
                            Rincian &gt;
                        </button>
                    </div>
                </div>
            `;
        }).join("");

        container.innerHTML = cardsHtml;
    } catch (e) {
        let ttdBox = document.getElementById("audit-claim-ttd-box");
        if (ttdBox && targetClaim && typeof window.renderPanelTtdDiAuditPublikCBL === "function") {
            await window.renderPanelTtdDiAuditPublikCBL(ttdBox, targetClaim, targetUser);
        }

        let container = document.getElementById("audit-cards-container");
        if (container) {
            container.innerHTML = `<div style="text-align:center; padding:30px; color:#dc2626; font-weight:700;">❌ ${e.message}</div>`;
        }
    }
}

function filterCardsAuditKlaim(query) {
    let q = (query || '').toLowerCase();
    let cards = document.querySelectorAll('.audit-trip-card');
    cards.forEach(c => {
        let s = c.getAttribute('data-search') || '';
        c.style.display = s.includes(q) ? '' : 'none';
    });
}

function tutupLayarAuditKlaimPublik() {
    let screen = document.getElementById('screen-audit-klaim-digital');
    if (screen) screen.remove();

    let params = new URLSearchParams(window.location.search);
    if (params.get('klaim_kru')) {
        try { window.close(); } catch (e) { }
        window.location.href = window.location.pathname;
    }
}

async function bukaModalDetailAuditSingle(tripId, userId) {
    let existing = document.getElementById('modal-detail-audit-single');
    if (existing) existing.remove();

    let modal = document.createElement('div');
    modal.id = 'modal-detail-audit-single';
    modal.style.cssText = 'position:fixed; top:0; left:0; width:100%; height:100%; background:rgba(15,23,42,0.65); backdrop-filter:blur(3px); display:flex; align-items:center; justify-content:center; z-index:99999999; padding:15px; box-sizing:border-box;';
    modal.innerHTML = `
        <div style="background:#ffffff; width:100%; max-width:440px; border-radius:14px; overflow:hidden; box-shadow:0 20px 40px rgba(0,0,0,0.25);">
            <div style="background:#0f172a; color:white; padding:12px 16px; display:flex; justify-content:space-between; align-items:center;">
                <h4 style="margin:0; font-size:14px; font-weight:800;">Rincian Pengantaran</h4>
                <button type="button" onclick="document.getElementById('modal-detail-audit-single').remove()" style="background:transparent; border:none; color:white; font-size:18px; cursor:pointer;">✕</button>
            </div>
            <div id="modal-detail-audit-single-content" style="padding:16px; font-size:12px; color:#334155;">
                <div style="text-align:center; padding:15px; color:#94a3b8;">Memuat detail...</div>
            </div>
            <div style="background:#f8fafc; padding:10px 16px; border-top:1px solid #e2e8f0; text-align:right;">
                <button type="button" onclick="document.getElementById('modal-detail-audit-single').remove()" style="background:#0f172a; color:white; border:none; padding:7px 16px; border-radius:6px; font-size:12px; font-weight:700; cursor:pointer;">Tutup</button>
            </div>
        </div>
    `;
    document.body.appendChild(modal);

    try {
        let res = await fetch(`${SUPA_URL}/rest/v1/trip_pengiriman?id=eq.${tripId}&select=*`, {
            headers: { 'apikey': SUPA_ANON_KEY, 'Authorization': `Bearer ${SUPA_ANON_KEY}` }
        });
        let data = await res.json();
        let tr = data[0];
        if (!tr) throw new Error("Data trip tidak ditemukan.");

        let users = window.tripState?.cachedUsers || [];
        let uDict = {};
        users.forEach(u => { uDict[u.id] = u.nama; });

        let nf = new Intl.NumberFormat('id-ID');
        let rNama = tr.manifest_items?.[0]?.relasi || tr.catatan || 'Pengantaran';
        let isMandiri = (tr.armada === 'Ambil Mandiri');
        let isTruk = (tr.armada === 'Truk' || tr.armada === 'D 8749 UA' || (tr.armada || '').includes('8749'));
        let trKg = parseFloat(tr.total_kg) || 0;
        let kmVal = parseFloat(tr.total_km) || 0;
        let { upah, porsiKg } = hitungUpahSayaDiTrip(tr, userId);

        let kruNames = [];
        let nKru = 1;
        if (isMandiri || isTruk) {
            let pIds = Array.isArray(tr.pekerja_muat_ids) ? tr.pekerja_muat_ids : [];
            nKru = pIds.length || 1;
            kruNames = pIds.map(id => uDict[id] || `User #${id}`);
        } else {
            let sopirNama = uDict[tr.sopir_user_id] || 'Sopir';
            let k1Nama = uDict[tr.kernek_1_user_id];
            let k2Nama = uDict[tr.kernek_2_user_id];
            kruNames = [sopirNama, k1Nama, k2Nama].filter(Boolean);
            nKru = kruNames.length || 1;
        }

        let tipeKerja = (isMandiri || isTruk) ? 'Bantu Muat / Bongkar Truk' : 'Pengantaran Armada Pick-up';
        let rumusText = nKru > 1
            ? `(${nf.format(trKg)} Kg × Rp 15 / ${nKru} orang)`
            : `(${nf.format(trKg)} Kg × Rp 15)`;

        let gpsStr = (tr.gps_lat && tr.gps_lng) ? `${tr.gps_lat.toFixed(4)}, ${tr.gps_lng.toFixed(4)}` : 'Sesuai Kandang';
        let waktuBerangkat = tr.waktu_berangkat ? tr.waktu_berangkat.slice(0, 5) : '-';
        let waktuTiba = tr.waktu_tiba ? tr.waktu_tiba.slice(0, 5) : '-';

        document.getElementById('modal-detail-audit-single-content').innerHTML = `
            <div style="font-size:15px; font-weight:800; color:#0f172a; margin-bottom:10px;">${rNama}</div>
            
            <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; margin-bottom:12px; background:#f8fafc; padding:10px; border-radius:8px; border:1px solid #e2e8f0;">
                <div><span style="color:#64748b; font-size:11px;">Tanggal:</span><br><b>${tr.tanggal || '-'}</b></div>
                <div><span style="color:#64748b; font-size:11px;">Jam:</span><br><b>${waktuBerangkat} - ${waktuTiba}</b></div>
                <div><span style="color:#64748b; font-size:11px;">Armada:</span><br><b>${tr.armada || '-'}</b></div>
                <div><span style="color:#64748b; font-size:11px;">Jarak Tempuh:</span><br><b>${kmVal} KM</b></div>
            </div>

            <div style="margin-bottom:8px;">
                <div style="color:#64748b; font-size:11px;">Kategori Pekerjaan:</div>
                <div style="font-weight:700; color:#0f172a;">${tipeKerja}</div>
            </div>

            <div style="margin-bottom:8px;">
                <div style="color:#64748b; font-size:11px;">Kru Bertugas (${nKru} Orang):</div>
                <div style="font-weight:700; color:#0f172a;">${kruNames.join(' & ') || '-'}</div>
            </div>

            <div style="margin-bottom:12px; padding:10px; background:#f1f5f9; border-radius:8px;">
                <div style="display:flex; justify-content:space-between; margin-bottom:4px;">
                    <span style="color:#64748b;">Muatan Total:</span>
                    <b>${nf.format(trKg)} Kg</b>
                </div>
                <div style="display:flex; justify-content:space-between; margin-bottom:4px;">
                    <span style="color:#64748b;">Porsi Beban Petugas:</span>
                    <b>${nf.format(porsiKg)} Kg</b>
                </div>
                <div style="display:flex; justify-content:space-between; margin-bottom:4px; font-size:11px; color:#64748b;">
                    <span>Rumus Upah:</span>
                    <span>${rumusText}</span>
                </div>
                <div style="display:flex; justify-content:space-between; padding-top:6px; border-top:1px solid #cbd5e1; font-size:13px;">
                    <span style="font-weight:700; color:#0f172a;">Upah Bagian Petugas:</span>
                    <b style="font-size:14px; color:#0f172a;">Rp ${nf.format(upah)}</b>
                </div>
            </div>
            
            <div style="font-size:10.5px; color:#64748b;">
                📍 Titik Lokasi: <b>${gpsStr}</b>
            </div>
        `;
    } catch (err) {
        document.getElementById('modal-detail-audit-single-content').innerHTML = `
            <div style="color:#dc2626; text-align:center; padding:15px;">Gagal memuat detail: ${err.message}</div>
        `;
    }
}

// Inisialisasi Pemeriksaan URL Parameter untuk Link Audit Klaim
window.addEventListener('DOMContentLoaded', () => {
    let params = new URLSearchParams(window.location.search);
    let kruNama = params.get('klaim_kru');
    if (kruNama) {
        let periode = params.get('periode') || 'Bulan Ini';
        let claimId = params.get('claim_id') || null;
        let loginScr = document.getElementById('login-screen');
        if (loginScr) loginScr.style.setProperty('display', 'none', 'important');
        let appScr = document.getElementById('app-screen');
        if (appScr) appScr.classList.add('hidden');
        bukaModalAuditKlaimPublik(kruNama, periode, claimId);
    }
});
window.bukaModalAuditKlaimPublik = bukaModalAuditKlaimPublik;
window.filterCardsAuditKlaim = filterCardsAuditKlaim;
window.tutupLayarAuditKlaimPublik = tutupLayarAuditKlaimPublik;
window.bukaModalDetailAuditSingle = bukaModalDetailAuditSingle;

// ====================================================================
// 7. SISI ADMIN: MONITORING & MUAT TRUK
// ====================================================================

// Inisialisasi Halaman Admin (Monitoring & Muat Truk)
async function initModulTripAdmin() {
    await loadMasterDataTrip();
    let today = new Date().toISOString().split('T')[0];
    await renderAdminAntreanDanMuatTruk(today);
    await loadMonitoringArmadaAdmin();
    await renderRekapPayrollAdmin();
}

// Render Antrean DO untuk Admin + Tombol "Kirim Pakai Truk"
async function renderAdminAntreanDanMuatTruk(tanggal) {
    let tbody = document.getElementById('admin-antrean-tbody');
    if (!tbody) return;

    let pendingTx = await fetchAntreanDOPengiriman(tanggal);
    let nf = new Intl.NumberFormat('id-ID');

    if (pendingTx.length === 0) {
        tbody.innerHTML = `<tr><td colspan="5" style="text-align:center; padding:25px; color:#94a3b8; font-style:italic;">Semua DO hari ini sudah dijadwalkan / terkirim.</td></tr>`;
        return;
    }

    // Kelompokkan per-Relasi
    let relasiGroups = {};
    pendingTx.forEach(tx => {
        let rName = tx.relasi || 'Umum';
        if (!relasiGroups[rName]) {
            relasiGroups[rName] = {
                relasi: rName,
                alamat: tx.alamat || '-',
                items: [],
                txItems: [],
                totalSisaKg: 0,
                txIds: []
            };
        }
        relasiGroups[rName].items.push(`${tx.pakan} (${tx.sisa_qty} Kg)`);
        relasiGroups[rName].txItems.push({
            id: tx.id,
            pakan: tx.pakan,
            sisa_qty: tx.sisa_qty
        });
        relasiGroups[rName].totalSisaKg += tx.sisa_qty;
        relasiGroups[rName].txIds.push(tx.id);
    });

    window.tripState.adminRelasiGroups = relasiGroups;

    tbody.innerHTML = Object.values(relasiGroups).map(grp => {
        let escapedRelasi = grp.relasi.replace(/'/g, "\\'");
        return `
            <tr style="border-bottom:1px solid #e2e8f0; font-size:12px;">
                <td style="padding:10px; font-weight:800; color:#1e293b;">${grp.relasi}</td>
                <td style="padding:10px; color:#475569;">${grp.items.join(', ')}</td>
                <td style="padding:10px; text-align:right; font-weight:800; color:#1e3a8a;">${nf.format(grp.totalSisaKg)} Kg</td>
                <td style="padding:10px; color:#64748b;">${grp.alamat}</td>
                <td style="padding:10px; text-align:center;">
                    <button type="button" onclick="bukaModalMuatTruk('${escapedRelasi}', ${grp.totalSisaKg})" style="background:#ea580c; color:white; border:none; padding:6px 12px; border-radius:6px; font-size:11px; font-weight:700; cursor:pointer; display:inline-flex; align-items:center; gap:4px; box-shadow:0 2px 4px rgba(234,88,12,0.25);">
                        <span class="material-symbols-outlined" style="font-size:15px;">local_shipping</span> Kirim Pakai Truk
                    </button>
                </td>
            </tr>
        `;
    }).join('');
}

// Buka Modal Form Muat Truk
function bukaModalMuatTruk(namaRelasi, totalSisaKg) {
    let modal = document.getElementById('modal-muat-truk');
    if (!modal) return;

    let users = window.tripState.cachedUsers || [];
    let kruContainer = document.getElementById('modal-truk-kru-list');
    let itemsContainer = document.getElementById('modal-truk-items-container');
    let nf = new Intl.NumberFormat('id-ID');

    document.getElementById('modal-truk-relasi').innerText = namaRelasi;
    document.getElementById('modal-truk-sisa').innerText = `${nf.format(totalSisaKg)} Kg`;

    let grp = window.tripState.adminRelasiGroups?.[namaRelasi];
    let txItems = grp?.txItems || [];

    if (itemsContainer) {
        if (txItems.length === 0) {
            itemsContainer.innerHTML = `
                <input type="number" 
                       class="input-truk-item" 
                       data-tx-id="" 
                       data-pakan="Pakan" 
                       data-max="${totalSisaKg}" 
                       value="${totalSisaKg}" 
                       min="0" 
                       max="${totalSisaKg}" 
                       oninput="validasiDanHitungMuatTruk(this)" 
                       onchange="validasiDanHitungMuatTruk(this)" 
                       style="width:100%; padding:9px 10px; font-size:13px; font-weight:800; border:1px solid #cbd5e1; border-radius:8px; color:#1e3a8a;">
            `;
        } else {
            itemsContainer.innerHTML = txItems.map(it => `
                <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:8px 10px; margin-bottom:6px;">
                    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
                        <span style="font-size:12px; font-weight:800; color:#1e293b;">${it.pakan}</span>
                        <span style="font-size:11px; color:#64748b;">Sisa: <b style="color:#9a3412;">${nf.format(it.sisa_qty)} Kg</b></span>
                    </div>
                    <div style="display:flex; align-items:center; gap:6px;">
                        <input type="number" 
                               id="input-truk-tx-${it.id}" 
                               class="input-truk-item" 
                               data-tx-id="${it.id}" 
                               data-pakan="${it.pakan.replace(/"/g, '&quot;')}" 
                               data-max="${it.sisa_qty}" 
                               value="${it.sisa_qty}" 
                               min="0" 
                               max="${it.sisa_qty}" 
                               oninput="validasiDanHitungMuatTruk(this)"
                               onchange="validasiDanHitungMuatTruk(this)"
                               style="flex:1; padding:7px 10px; border:1px solid #cbd5e1; border-radius:6px; font-size:13px; font-weight:800; text-align:center; color:#1e3a8a;">
                        <span style="font-size:11px; font-weight:700; color:#64748b;">Kg</span>
                        <button type="button" onclick="setBawaFullTrukItem(${it.id}, ${it.sisa_qty})" style="padding:6px 10px; font-size:11px; font-weight:700; background:#fff7ed; color:#ea580c; border:1px solid #fed7aa; border-radius:6px; cursor:pointer;">Semua</button>
                        <button type="button" onclick="setBawaNolTrukItem(${it.id})" style="padding:6px 10px; font-size:11px; font-weight:700; background:#f1f5f9; color:#64748b; border:1px solid #cbd5e1; border-radius:6px; cursor:pointer;">0</button>
                    </div>
                </div>
            `).join('');
        }
    }

    hitungTotalMuatTruk();

    // Render Kru Gudang
    if (kruContainer) {
        kruContainer.innerHTML = users.map(u => `
            <label style="display:inline-flex; align-items:center; gap:6px; background:#f8fafc; border:1px solid #cbd5e1; padding:6px 10px; border-radius:6px; font-size:11px; font-weight:600; cursor:pointer; margin:3px;">
                <input type="checkbox" class="cb-truk-kru" value="${u.id}" style="accent-color:#ea580c; cursor:pointer;">
                <span>${u.nama}</span>
            </label>
        `).join('');
    }

    modal.classList.remove('hidden');
}

function validasiDanHitungMuatTruk(inp) {
    if (inp) {
        let max = parseFloat(inp.dataset.max) || 0;
        let v = parseFloat(inp.value);
        if (isNaN(v)) {
            if (inp.value !== '') inp.value = 0;
        } else if (v < 0) {
            inp.value = 0;
        } else if (v > max) {
            inp.value = max;
        }
    }
    hitungTotalMuatTruk();
}

function hitungTotalMuatTruk() {
    let inputs = document.querySelectorAll('.input-truk-item');
    let total = 0;
    inputs.forEach(inp => {
        let max = parseFloat(inp.dataset.max) || 0;
        let v = parseFloat(inp.value);
        if (isNaN(v) || v < 0) {
            inp.value = 0;
            v = 0;
        } else if (v > max) {
            inp.value = max;
            v = max;
        }
        total += v;
    });
    let totalDisplay = document.getElementById('modal-truk-total-display');
    let hiddenTotal = document.getElementById('modal-truk-input-kg');
    let nf = new Intl.NumberFormat('id-ID');
    if (totalDisplay) totalDisplay.innerText = nf.format(total);
    if (hiddenTotal) hiddenTotal.value = total;
}

function setBawaFullTrukItem(txId, maxQty) {
    let inp = document.getElementById(`input-truk-tx-${txId}`);
    if (inp) {
        inp.value = maxQty;
        hitungTotalMuatTruk();
    }
}

function setBawaNolTrukItem(txId) {
    let inp = document.getElementById(`input-truk-tx-${txId}`);
    if (inp) {
        inp.value = 0;
        hitungTotalMuatTruk();
    }
}

function tutupModalMuatTruk() {
    document.getElementById('modal-muat-truk')?.classList.add('hidden');
}

// ====================================================================
// SINKRONISASI BIAYA SOLAR TRUK (RP 100.000 / TITIK) KE TABEL CASHFLOW
// ====================================================================
async function syncSolarTrukToCashflow(tripId, armada, tanggal, jumlahTitik, relasiTujuan) {
    if (!tripId) return;
    let isTruk = (armada || '').includes('8749') || (armada || '').toLowerCase().includes('truk');
    let titik = parseInt(jumlahTitik) || 1;
    let nominalSolar = titik * 100000;
    let tag = `[TRIP:${tripId}]`;

    try {
        let resCheck = await fetch(`${SUPA_URL}/rest/v1/cashflow?keterangan=like.*${encodeURIComponent(tag)}*&select=id,nominal,keterangan`, {
            headers: { 'apikey': SUPA_ANON_KEY, 'Authorization': `Bearer ${SUPA_ANON_KEY}` }
        });
        let existingRows = resCheck.ok ? await resCheck.json() : [];

        if (!isTruk) {
            // Jika armada BUKAN truk (misal diubah jadi pick-up), hapus entri solar truk jika sebelumnya ada
            if (Array.isArray(existingRows) && existingRows.length > 0) {
                for (let er of existingRows) {
                    if (er && er.id && typeof window.hapusSyncDompetByCashflowId === 'function') {
                        await window.hapusSyncDompetByCashflowId(er.id);
                    }
                }
                let pinDelSolar = (typeof window !== 'undefined' && window.currentLoggedPin) ? window.currentLoggedPin : ((typeof currentLoggedPin !== 'undefined' && currentLoggedPin) ? currentLoggedPin : '');
                await fetch(`${SUPA_URL}/rest/v1/cashflow?keterangan=like.*${encodeURIComponent(tag)}*`, {
                    method: 'DELETE',
                    headers: {
                        'apikey': SUPA_ANON_KEY,
                        'Authorization': `Bearer ${SUPA_ANON_KEY}`,
                        'x-pin-karyawan': pinDelSolar
                    }
                });
            }
            return;
        }

        // Armada ADALAH Truk
        let tgl = tanggal || new Date().toISOString().split('T')[0];
        let relasi = 'D 8749 UA';
        let ket = `Uang Jalan Solar Truk (${titik} Titik Penurunan: ${relasiTujuan || '-'}) ${tag}`;
        let petSync = (typeof activeUser !== 'undefined' && activeUser) ? activeUser : 'Sistem Logistik';

        if (Array.isArray(existingRows) && existingRows.length > 0) {
            let cfId = existingRows[0].id;
            let resPatch = await fetch(`${SUPA_URL}/rest/v1/cashflow?id=eq.${cfId}`, {
                method: 'PATCH',
                headers: {
                    'apikey': SUPA_ANON_KEY,
                    'Authorization': `Bearer ${SUPA_ANON_KEY}`,
                    'Content-Type': 'application/json',
                    'x-pin-karyawan': (typeof currentLoggedPin !== 'undefined' && currentLoggedPin) ? currentLoggedPin : '1234'
                },
                body: JSON.stringify({
                    nominal: nominalSolar,
                    keterangan: ket,
                    tanggal: tgl,
                    relasi: relasi
                })
            });
            if (resPatch.ok && typeof window.syncSolarTrukKeDompet === 'function') {
                await window.syncSolarTrukKeDompet({
                    tanggal: tgl,
                    nominal: nominalSolar,
                    keterangan: ket,
                    relasi: relasi,
                    petugas: petSync,
                    cashflowId: cfId,
                    updateIfExists: true
                });
            }
        } else {
            let cfPayload = {
                tanggal: tgl,
                jenis: 'Keluar',
                kategori: 'BBM / Solar',
                relasi: relasi,
                nominal: nominalSolar,
                metode: 'Cash',
                diskon: 0,
                keterangan: ket,
                petugas: 'Sistem Logistik',
                created_at: new Date().toISOString()
            };
            let resPost = await fetch(`${SUPA_URL}/rest/v1/cashflow`, {
                method: 'POST',
                headers: {
                    'apikey': SUPA_ANON_KEY,
                    'Authorization': `Bearer ${SUPA_ANON_KEY}`,
                    'Content-Type': 'application/json',
                    'Prefer': 'return=representation',
                    'x-pin-karyawan': (typeof currentLoggedPin !== 'undefined' && currentLoggedPin) ? currentLoggedPin : '1234'
                },
                body: JSON.stringify(cfPayload)
            });
            if (resPost.ok) {
                let insertedCf = await resPost.json().catch(() => []);
                let newCfId = (Array.isArray(insertedCf) && insertedCf[0]?.id) ? insertedCf[0].id : null;
                if (typeof window.syncSolarTrukKeDompet === 'function') {
                    await window.syncSolarTrukKeDompet({
                        tanggal: tgl,
                        nominal: nominalSolar,
                        keterangan: ket,
                        relasi: relasi,
                        petugas: petSync,
                        cashflowId: newCfId
                    });
                }
            } else {
                console.error("Gagal insert solar truk ke cashflow:", await resPost.text());
            }
        }
    } catch (errSync) {
        console.error("Gagal sinkron solar truk ke cashflow:", errSync);
    }
}
window.syncSolarTrukToCashflow = syncSolarTrukToCashflow;

// Simpan Keberangkatan Truk oleh Admin
async function simpanKeberangkatanTruk() {
    let namaRelasi = document.getElementById('modal-truk-relasi')?.innerText;
    let inputs = document.querySelectorAll('.input-truk-item');
    let manifestItems = [];
    let totalKg = 0;
    let rincianPakanText = [];

    for (let inp of inputs) {
        let maxQty = parseFloat(inp.dataset.max) || 0;
        let qty = parseFloat(inp.value);
        let txId = inp.dataset.txId ? parseInt(inp.dataset.txId) : null;
        let pakan = inp.dataset.pakan || 'Pakan';

        if (isNaN(qty) || qty < 0) {
            inp.value = 0;
            hitungTotalMuatTruk();
            return alert(`Muatan ${pakan} tidak boleh negatif atau kosong!`);
        }

        if (qty > maxQty) {
            inp.value = maxQty;
            hitungTotalMuatTruk();
            return alert(`Muatan ${pakan} (${qty} Kg) melebihi sisa pesanan (${maxQty} Kg)! Nilai telah disesuaikan.`);
        }
        if (qty > 0) {
            manifestItems.push({
                tx_id: txId,
                relasi: namaRelasi,
                pakan: pakan,
                qty: qty
            });
            totalKg += qty;
            rincianPakanText.push(`${pakan} (${qty} Kg)`);
        }
    }

    if (totalKg <= 0 || manifestItems.length === 0) {
        return alert("Muatan truk harus lebih dari 0 Kg!");
    }

    let cbs = document.querySelectorAll('.cb-truk-kru:checked');
    let kruIds = Array.from(cbs).map(c => parseInt(c.value));

    if (kruIds.length === 0) {
        return alert("Pilih minimal 1 pekerja gudang yang ikut memuat & membongkar Truk!");
    }

    let btn = document.getElementById('btn-simpan-truk');
    if (btn) { btn.disabled = true; btn.innerText = "Menyimpan Keberangkatan Truk..."; }

    let payload = {
        tanggal: new Date().toISOString().split('T')[0],
        cabang: 'PM',
        armada: 'D 8749 UA',
        total_kg: totalKg,
        status_trip: 'BERANGKAT',
        waktu_berangkat: new Date().toISOString(),
        catatan: `Muat Truk ke ${namaRelasi}: ${rincianPakanText.join(', ')}`,
        manifest_items: manifestItems
    };

    try {
        let res = await fetch(`${SUPA_URL}/rest/v1/trip_pengiriman`, {
            method: 'POST',
            headers: {
                'apikey': SUPA_ANON_KEY,
                'Authorization': `Bearer ${SUPA_ANON_KEY}`,
                'Content-Type': 'application/json',
                'Prefer': 'return=representation',
                'x-pin-karyawan': (typeof currentLoggedPin !== 'undefined' && currentLoggedPin) ? currentLoggedPin : '1234'
            },
            body: JSON.stringify(payload)
        });

        if (!res.ok) {
            let err = await res.json();
            throw new Error(err.message || "Gagal menyimpan pengiriman truk");
        }

        let createdTrips = await res.json();
        if (Array.isArray(createdTrips) && createdTrips[0]?.id) {
            await syncSolarTrukToCashflow(createdTrips[0].id, 'D 8749 UA', payload.tanggal, 1, namaRelasi);
        }

        alert(`✅ Pengiriman Truk Berhasil Diberangkatkan!\nMuatan: ${totalKg.toLocaleString('id-ID')} Kg\nKru: ${kruIds.length} Orang\nSolar Sopir: Rp 100.000 (Otomatis tercatat di Cashflow)`);
        tutupModalMuatTruk();

        let today = new Date().toISOString().split('T')[0];
        await renderAdminAntreanDanMuatTruk(today);
        await loadMonitoringArmadaAdmin();
        await renderRekapPayrollAdmin();
    } catch (e) {
        alert("Gagal: " + e.message);
    } finally {
        if (btn) { btn.disabled = false; btn.innerText = "Simpan & Berangkatkan Truk"; }
    }
}

// Render Barometer Keseimbangan Pengiriman Pick-Up (Hilman vs Adi)
function renderBarometerArmada(trips, labelPeriode) {
    let containerBarometer = document.getElementById('admin-barometer-container');
    if (!containerBarometer) return;

    let nf = new Intl.NumberFormat('id-ID');
    let p1Kg = 0, p2Kg = 0, trukKg = 0;
    let p1Km = 0, p2Km = 0, trukKm = 0;
    let p1Trips = 0, p2Trips = 0, trukTrips = 0;
    let p1Mutasi = 0, p2Mutasi = 0, trukMutasi = 0;

    (trips || []).forEach(tr => {
        let arm = (tr.armada || '').toUpperCase();
        let kg = parseFloat(tr.total_kg) || 0;
        let km = parseFloat(tr.jarak_tempuh_km) || 0;
        let isMut = getTripMetaInfo(tr).isMutasi;
        if (arm.includes('D 8707 UE') || arm.includes('D 8070 UE')) {
            p1Kg += kg;
            p1Km += km;
            p1Trips++;
            if (isMut) p1Mutasi++;
        } else if (arm.includes('D 8142 UK')) {
            p2Kg += kg;
            p2Km += km;
            p2Trips++;
            if (isMut) p2Mutasi++;
        } else if (arm.includes('D 8749 UA') || arm.includes('8749') || arm.includes('TRUK')) {
            trukKg += kg;
            trukKm += km;
            trukTrips++;
            if (isMut) trukMutasi++;
        }
    });

    let totalKg = p1Kg + p2Kg + trukKg;
    let pctP1 = totalKg > 0 ? Math.round((p1Kg / totalKg) * 100) : 0;
    let pctP2 = totalKg > 0 ? Math.round((p2Kg / totalKg) * 100) : 0;
    let pctTruk = totalKg > 0 ? (100 - pctP1 - pctP2) : 0;

    let totalPickupKg = p1Kg + p2Kg;
    let pctPU1 = totalPickupKg > 0 ? Math.round((p1Kg / totalPickupKg) * 100) : 50;
    let isPickupSeimbang = (totalPickupKg === 0) || (pctPU1 >= 40 && pctPU1 <= 60);

    let badgeHtml = (totalKg === 0)
        ? `<span style="font-size:10px; font-weight:800; padding:3px 8px; border-radius:12px; background:#f1f5f9; color:#64748b; display:inline-flex; align-items:center; gap:3px;"><span class="material-symbols-outlined" style="font-size:13px;">balance</span>BELUM ADA PENGIRIMAN</span>`
        : isPickupSeimbang
            ? `<span style="font-size:10px; font-weight:800; padding:3px 8px; border-radius:12px; background:#dcfce7; color:#15803d; display:inline-flex; align-items:center; gap:3px;"><span class="material-symbols-outlined" style="font-size:13px;">check_circle</span>PICK-UP SEIMBANG (40-60%)</span>`
            : `<span style="font-size:10px; font-weight:800; padding:3px 8px; border-radius:12px; background:#fef3c7; color:#b45309; display:inline-flex; align-items:center; gap:3px;"><span class="material-symbols-outlined" style="font-size:13px;">warning</span>PICK-UP KURANG SEIMBANG</span>`;

    containerBarometer.innerHTML = `
        <div style="background:#ffffff; border-radius:12px; border:1px solid #e2e8f0; padding:15px; margin-bottom:15px; box-shadow:0 1px 3px rgba(0,0,0,0.03);">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px; flex-wrap:wrap; gap:6px;">
                <div style="display:flex; align-items:center; gap:6px;">
                    <span style="font-size:13px; font-weight:800; color:#1e293b; display:inline-flex; align-items:center; gap:5px;"><span class="material-symbols-outlined" style="font-size:17px; color:#2563eb;">balance</span>Barometer & Distribusi Muatan Armada CBL</span>
                    <span style="font-size:11px; color:#64748b; font-weight:600;">(${labelPeriode || 'Periode Ini'})</span>
                </div>
                ${badgeHtml}
            </div>
            <div style="height:22px; border-radius:6px; overflow:hidden; display:flex; background:#e2e8f0;">
                ${pctP1 > 0 ? `<div style="width:${pctP1}%; background:#2563eb; color:white; font-size:10px; font-weight:800; display:flex; align-items:center; justify-content:center; transition:width 0.3s ease;" title="D 8707 UE (Carry): ${pctP1}%">D 8707 UE (${pctP1}%)</div>` : ''}
                ${pctP2 > 0 ? `<div style="width:${pctP2}%; background:#ea580c; color:white; font-size:10px; font-weight:800; display:flex; align-items:center; justify-content:center; transition:width 0.3s ease;" title="D 8142 UK (Grand Max): ${pctP2}%">D 8142 UK (${pctP2}%)</div>` : ''}
                ${pctTruk > 0 ? `<div style="width:${pctTruk}%; background:#0f766e; color:white; font-size:10px; font-weight:800; display:flex; align-items:center; justify-content:center; transition:width 0.3s ease;" title="D 8749 UA (Truk): ${pctTruk}%">D 8749 UA (${pctTruk}%)</div>` : ''}
            </div>
            <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(200px, 1fr)); gap:10px; margin-top:10px; font-size:11px; color:#475569;">
                <div>• <b style="color:#2563eb;">D 8707 UE (Carry):</b> ${nf.format(p1Kg)} Kg | ${p1Trips} Rit${p1Mutasi > 0 ? ` <span style="color:#7c3aed; font-weight:700;">(${p1Mutasi} Mutasi)</span>` : ''}</div>
                <div>• <b style="color:#ea580c;">D 8142 UK (Grand Max):</b> ${nf.format(p2Kg)} Kg | ${p2Trips} Rit${p2Mutasi > 0 ? ` <span style="color:#7c3aed; font-weight:700;">(${p2Mutasi} Mutasi)</span>` : ''}</div>
                <div>• <b style="color:#0f766e;">D 8749 UA (Truk):</b> ${nf.format(trukKg)} Kg | ${trukTrips} Rit${trukMutasi > 0 ? ` <span style="color:#7c3aed; font-weight:700;">(${trukMutasi} Mutasi)</span>` : ''}</div>
            </div>
        </div>
    `;
}

// Wrapper backward compatible untuk sinkronisasi live
async function loadMonitoringArmadaAdmin() {
    await loadLogBBMAdmin();
}

// Rekap Payroll & Tombol Tutup Periode Insentif
let currentAdminPayrollFilter = 'bulanan';
let cachedAdminPayrollTrips = [];
let cachedAdminAllCutoffTrips = [];
let cachedAdminAllClaims = [];
let cachedAdminPayrollPeriodLabel = 'Bulan Ini';
let cachedAdminPayrollStartDate = '';
let cachedAdminPayrollEndDate = '';

function setAdminPayrollFilter(mode) {
    currentAdminPayrollFilter = mode;
    ['mingguan', 'bulanan', 'tahunan'].forEach(m => {
        let btn = document.getElementById(`btn-adm-pay-${m}`);
        if (btn) {
            btn.style.background = (m === mode) ? '#2563eb' : 'transparent';
            btn.style.color = (m === mode) ? '#ffffff' : '#64748b';
        }
    });
    renderRekapPayrollAdmin(mode);
}

async function renderRekapPayrollAdmin(filterMode = currentAdminPayrollFilter) {
    let tbody = document.getElementById('admin-payroll-tbody');
    let tfoot = document.getElementById('admin-payroll-tfoot');
    let badgePeriode = document.getElementById('admin-payroll-badge-periode');
    let kpiBox = document.getElementById('admin-kru-kpi-cards');
    let pendingBox = document.getElementById('admin-klaim-pending-box');
    let pendingCountEl = document.getElementById('admin-klaim-pending-count');
    let auditTbody = document.getElementById('admin-audit-kru-trip-tbody');
    if (!tbody) return;

    await loadMasterDataTrip();
    tbody.innerHTML = `<tr><td colspan="8" style="text-align:center; padding:22px; color:#94a3b8; font-style:italic;">Memuat buku tabungan & audit kru...</td></tr>`;
    if (auditTbody) auditTbody.innerHTML = `<tr><td colspan="9" style="text-align:center; padding:22px; color:#94a3b8; font-style:italic;">Memuat daftar pengiriman...</td></tr>`;

    let now = new Date();
    let pad = n => String(n).padStart(2, '0');
    let startDate, endDate, labelPeriode;
    let maxEndDate = `${now.getFullYear() + 1}-12-31`;

    if (filterMode === 'mingguan') {
        let dStart = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6);
        startDate = `${dStart.getFullYear()}-${pad(dStart.getMonth() + 1)}-${pad(dStart.getDate())}`;
        endDate = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
        labelPeriode = `7 Hari Terakhir (${dStart.getDate()}/${dStart.getMonth() + 1} - ${now.getDate()}/${now.getMonth() + 1}/${now.getFullYear()})`;
    } else if (filterMode === 'tahunan') {
        startDate = CUTOFF_SHARING_KRU_DATE;
        endDate = maxEndDate;
        labelPeriode = `Semua (Sejak 01 Des 2026)`;
    } else {
        filterMode = 'bulanan';
        let lastDate = new Date(now.getFullYear(), now.getMonth() + 1, 0);
        startDate = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-01`;
        endDate = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(lastDate.getDate())}`;
        labelPeriode = now.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
    }

    if (badgePeriode) badgePeriode.innerText = labelPeriode;
    cachedAdminPayrollPeriodLabel = labelPeriode;
    cachedAdminPayrollStartDate = startDate;
    cachedAdminPayrollEndDate = endDate;

    let [allCutoffTrips, allClaims] = await Promise.all([
        fetchTripsByDateRange(CUTOFF_SHARING_KRU_DATE, maxEndDate),
        fetchSemuaKlaimInsentifKru()
    ]);

    allCutoffTrips = Array.isArray(allCutoffTrips) ? allCutoffTrips : [];
    allClaims = Array.isArray(allClaims) ? allClaims : [];
    cachedAdminAllCutoffTrips = allCutoffTrips;
    cachedAdminAllClaims = allClaims;

    let selesaiCutoffTrips = allCutoffTrips.filter(tr => tr.status_trip === 'SELESAI');
    cachedAdminPayrollTrips = selesaiCutoffTrips.filter(tr => tr.tanggal >= startDate && tr.tanggal <= endDate);

    let users = window.tripState.cachedUsers || [];
    let userDict = {};
    users.forEach(u => { userDict[u.id] = u.nama; });
    let nf = new Intl.NumberFormat('id-ID');

    // 1. Hitung Saldo Tabungan Sejak Cutoff per Kru + Statistik Beban Mutasi & Bongkar Masuk
    let akumulasiAll = hitungAkumulasiInsentifPeriode(selesaiCutoffTrips, users);
    let cairMap = {};
    let pendingMap = {};
    allClaims.forEach(k => {
        if (k.jenis_klaim === 'UPAH_PANGGUL' || k.jenis_klaim === 'UPAH_GILING') return; // Ops. Kandang dihitung terpisah
        if (k.status === 'CAIR') cairMap[k.user_id] = (cairMap[k.user_id] || 0) + k.nominal;
        if (k.status === 'MENUNGGU') pendingMap[k.user_id] = (pendingMap[k.user_id] || 0) + k.nominal;
    });

    let mutasiRitMap = {};
    let bongkarKgMap = {};
    selesaiCutoffTrips.forEach(tr => {
        let meta = getTripMetaInfo(tr);
        let kruIds = getTripKruIds(tr);
        if (kruIds.length === 0) return;
        let nDiv = getTripEffectiveDivisor(tr);
        let porsiKg = Math.round((parseFloat(tr.total_kg) || 0) / nDiv);
        if (meta.isMutasi) {
            getTripKruAntarIds(tr).forEach(uid => { mutasiRitMap[uid] = (mutasiRitMap[uid] || 0) + 1; });
        } else if (meta.isBongkarMasuk) {
            kruIds.forEach(uid => { bongkarKgMap[uid] = (bongkarKgMap[uid] || 0) + porsiKg; });
        }
    });

    let ledgerRows = Object.values(akumulasiAll.userMap).map(u => {
        let sudahCair = cairMap[u.id] || 0;
        let menunggu = pendingMap[u.id] || 0;
        let sisaSaldo = (u.totalBersih || 0) - sudahCair; // Bisa negatif jika ada penyesuaian/sanggahan pasca cair
        let ritMutasi = mutasiRitMap[u.id] || 0;
        let kgBongkar = bongkarKgMap[u.id] || 0;
        return { ...u, sudahCair, menunggu, sisaSaldo, ritMutasi, kgBongkar };
    }).filter(u => u.totalBersih > 0 || u.sudahCair > 0 || u.menunggu > 0 || u.tripCount > 0 || u.ritMutasi > 0 || u.kgBongkar > 0)
        .sort((a, b) => b.sisaSaldo - a.sisaSaldo || b.totalBersih - a.totalBersih);

    let totalHakGlobal = ledgerRows.reduce((s, u) => s + (u.totalBersih || 0), 0);
    let totalCairGlobal = ledgerRows.reduce((s, u) => s + (u.sudahCair || 0), 0);
    let totalSisaGlobal = ledgerRows.reduce((s, u) => s + (u.sisaSaldo || 0), 0);
    let pendingClaims = allClaims.filter(k => k.status === 'MENUNGGU');
    let totalPendingGlobal = pendingClaims.reduce((s, k) => s + k.nominal, 0);

    // 2. Render KPI Cards
    if (kpiBox) {
        kpiBox.innerHTML = `
            <div style="background:#f0fdf4; border:1px solid #bbf7d0; border-radius:10px; padding:11px 12px;">
                <div style="font-size:10px; font-weight:800; color:#166534; text-transform:uppercase;">Total Hak Kru (Sejak Des '26)</div>
                <div style="font-size:18px; font-weight:900; color:#15803d; margin-top:3px;">Rp ${nf.format(totalHakGlobal)}</div>
            </div>
            <div style="background:#eff6ff; border:1px solid #bfdbfe; border-radius:10px; padding:11px 12px;">
                <div style="font-size:10px; font-weight:800; color:#1e40af; text-transform:uppercase;">Sudah Dicairkan</div>
                <div style="font-size:18px; font-weight:900; color:#1d4ed8; margin-top:3px;">Rp ${nf.format(totalCairGlobal)}</div>
            </div>
            <div style="background:#fefce8; border:1px solid #fde68a; border-radius:10px; padding:11px 12px;">
                <div style="font-size:10px; font-weight:800; color:#92400e; text-transform:uppercase;">Sisa Tabungan Mengendap</div>
                <div style="font-size:18px; font-weight:900; color:#b45309; margin-top:3px;">Rp ${nf.format(totalSisaGlobal)}</div>
            </div>
            <div style="background:${pendingClaims.length > 0 ? '#fef2f2' : '#f8fafc'}; border:1px solid ${pendingClaims.length > 0 ? '#fecaca' : '#e2e8f0'}; border-radius:10px; padding:11px 12px;">
                <div style="font-size:10px; font-weight:800; color:${pendingClaims.length > 0 ? '#991b1b' : '#475569'}; text-transform:uppercase;">Antrean Pengajuan Cair</div>
                <div style="font-size:18px; font-weight:900; color:${pendingClaims.length > 0 ? '#dc2626' : '#334155'}; margin-top:3px;">${pendingClaims.length} (${nf.format(totalPendingGlobal)})</div>
            </div>
        `;
    }

    // 3. Render Panel Pengajuan Pencairan Pending + Tombol Master TTD Digital Admin
    if (pendingCountEl) pendingCountEl.innerText = pendingClaims.length;
    if (pendingBox) {
        let masterTtdNow = null;
        try {
            if (typeof window.ambilMasterTtdAdminCBL === 'function') {
                masterTtdNow = await window.ambilMasterTtdAdminCBL(false);
            }
        } catch (eMT) { }
        let masterTtdBannerHtml = `
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; padding:8px 11px; background:${masterTtdNow ? '#f0fdf4' : '#eff6ff'}; border:1px solid ${masterTtdNow ? '#86efac' : '#93c5fd'}; border-radius:10px; margin-bottom:10px;">
                <div style="display:flex; align-items:center; gap:8px; min-width:0;">
                    ${masterTtdNow ? `<img src="${masterTtdNow.url}" alt="TTD Admin" style="height:28px; max-width:75px; object-fit:contain; background:#fff; border:1px solid #bbf7d0; border-radius:6px; padding:2px 5px;">` : `<span style="font-size:18px;">✍️</span>`}
                    <div>
                        <div style="font-size:11.5px; font-weight:800; color:${masterTtdNow ? '#15803d' : '#1e3a8a'};">${masterTtdNow ? 'Master TTD Admin Aktif (Otomatis Nempel)' : 'Atur Master TTD Digital Admin'}</div>
                        <div style="font-size:10px; color:#64748b;">${masterTtdNow ? 'Otomatis tertanam di setiap Kuitansi Insentif & Slip Panggul yang di-ACC' : 'Buat 1x agar otomatis menempel di kuitansi & bisa diperbarui kapan saja'}</div>
                    </div>
                </div>
                <button type="button" onclick="bukaModalAturMasterTtdAdminCBL()" style="background:${masterTtdNow ? '#ffffff' : '#1d4ed8'}; color:${masterTtdNow ? '#15803d' : '#ffffff'}; border:1px solid ${masterTtdNow ? '#86efac' : '#1d4ed8'}; padding:6px 11px; border-radius:8px; font-size:11px; font-weight:800; cursor:pointer;">
                    ${masterTtdNow ? '✍️ Perbarui TTD' : '✍️ Buat Master TTD'}
                </button>
            </div>
        `;
        if (pendingClaims.length === 0) {
            pendingBox.innerHTML = masterTtdBannerHtml + `<div style="font-size:11.5px; color:#64748b; font-style:italic; padding:6px 0;">Tidak ada pengajuan pencairan menunggu persetujuan saat ini.</div>`;
        } else {
            pendingBox.innerHTML = masterTtdBannerHtml + pendingClaims.map(k => {
                let isPanggulKlaim = (k.jenis_klaim === 'UPAH_PANGGUL');
                let isGilingKlaim = (k.jenis_klaim === 'UPAH_GILING');
                let isNonWalletKlaim = isPanggulKlaim || isGilingKlaim;
                let uRow = ledgerRows.find(r => r.id === k.user_id);
                let sisaSaatIni = uRow ? uRow.sisaSaldo : 0;
                let tglDisp = k.tanggal ? k.tanggal.split('-').reverse().join('/') : '-';
                let jenisBadge = isPanggulKlaim
                    ? `<span style="background:#f3e8ff; color:#7e22ce; border:1px solid #d8b4fe; font-size:9.5px; font-weight:800; padding:1px 6px; border-radius:6px; margin-left:5px;">UPAH PANGGUL (Ops. Kandang)</span>`
                    : (isGilingKlaim
                        ? `<span style="background:#dbeafe; color:#1d4ed8; border:1px solid #93c5fd; font-size:9.5px; font-weight:800; padding:1px 6px; border-radius:6px; margin-left:5px;">UPAH GILING SPN (Ops. Kandang)</span>`
                        : `<span style="background:#dcfce7; color:#15803d; border:1px solid #86efac; font-size:9.5px; font-weight:800; padding:1px 6px; border-radius:6px; margin-left:5px;">INSENTIF MUAT</span>`);
                let gilingDetailStr = (isGilingKlaim && k.periode_start && k.periode_end)
                    ? ` • Periode: ${k.periode_start.split('-').reverse().join('/')} s/d ${k.periode_end.split('-').reverse().join('/')}${k.total_kg > 0 ? ` (${nf.format(k.total_kg)} Kg)` : ''}`
                    : '';
                let cardBg = isPanggulKlaim ? '#faf5ff' : (isGilingKlaim ? '#eff6ff' : '#fffbeb');
                let cardBorder = isPanggulKlaim ? '#d8b4fe' : (isGilingKlaim ? '#93c5fd' : '#fde68a');
                let nomCol = isPanggulKlaim ? '#7e22ce' : (isGilingKlaim ? '#1d4ed8' : '#b45309');
                return `
                    <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; padding:10px 12px; background:${cardBg}; border:1px solid ${cardBorder}; border-radius:10px; margin-bottom:8px;">
                        <div>
                            <div style="font-size:13px; font-weight:900; color:#0f172a; display:flex; align-items:center; flex-wrap:wrap; gap:4px;">
                                <span>${k.nama_kru}</span>
                                <span style="font-size:10.5px; font-weight:700; color:#64748b; text-transform:capitalize;">(${k.role_kru})</span>
                                ${jenisBadge}
                            </div>
                            <div style="font-size:11px; color:#475569; margin-top:2px;">
                                Ajukan: <b style="color:${nomCol}; font-size:12.5px;">Rp ${nf.format(k.nominal)}</b>${!isNonWalletKlaim ? ` • Saldo Muat: <b>Rp ${nf.format(sisaSaatIni)}</b>` : ' • Non-Cashflow Pakan'}${gilingDetailStr} • Tgl: ${tglDisp}
                            </div>
                            ${k.catatan ? `<div style="font-size:10.5px; color:#64748b; margin-top:2px;">Catatan: ${k.catatan}</div>` : ''}
                        </div>
                        <div style="display:flex; gap:6px; flex-wrap:wrap;">
                            ${isPanggulKlaim ? `
                                <button type="button" onclick="cetakSlipUpahPanggulAgus({ nominalAjuan: ${k.nominal}, tglAjuan: '${k.tanggal || ''}', catatan: '${String(k.catatan || '').replace(/'/g, "\\'")}' })"
                                    style="background:#ffffff; color:#7e22ce; border:1px solid #d8b4fe; padding:7px 10px; border-radius:8px; font-size:11px; font-weight:800; cursor:pointer; display:inline-flex; align-items:center; gap:4px;">
                                    <span class="material-symbols-outlined" style="font-size:15px;">print</span> Slip
                                </button>
                            ` : (!isGilingKlaim ? `
                                <button type="button" onclick="cetakSlipDariPengajuanAdmin(${k.id})"
                                    style="background:#ffffff; color:#1d4ed8; border:1px solid #bfdbfe; padding:7px 10px; border-radius:8px; font-size:11px; font-weight:800; cursor:pointer; display:inline-flex; align-items:center; gap:4px;">
                                    <span class="material-symbols-outlined" style="font-size:15px;">print</span> Slip
                                </button>
                            ` : '')}
                            <button type="button" onclick="${isGilingKlaim ? `bukaModalCairGilingAdmin(${k.id})` : `prosesKlaimInsentifAdmin(${k.id}, 'CAIR')`}"
                                style="background:#16a34a; color:#ffffff; border:none; padding:7px 12px; border-radius:8px; font-size:11px; font-weight:800; cursor:pointer; display:inline-flex; align-items:center; gap:4px;">
                                <span class="material-symbols-outlined" style="font-size:15px;">${isGilingKlaim ? 'upload_file' : 'check_circle'}</span> ${isGilingKlaim ? 'Proses & Bukti TF' : 'Setujui & Cairkan'}
                            </button>
                            <button type="button" onclick="prosesKlaimInsentifAdmin(${k.id}, 'DITOLAK')"
                                style="background:#ffffff; color:#dc2626; border:1px solid #fecaca; padding:7px 10px; border-radius:8px; font-size:11px; font-weight:800; cursor:pointer;">
                                Tolak
                            </button>
                        </div>
                    </div>
                `;
            }).join('');
        }

        // 3B. Panel Riwayat Pencairan Selesai (Cetak Ulang Slip kapan saja)
        let cairHistory = allClaims
            .filter(k => k.status === 'CAIR')
            .sort((a, b) => String(b.tanggal_cair || b.tanggal || '').localeCompare(String(a.tanggal_cair || a.tanggal || '')) || (Number(b.id) - Number(a.id)));
        if (cairHistory.length > 0) {
            let histRowsHtml = cairHistory.slice(0, 20).map(k => {
                let isPanggulKlaim = (k.jenis_klaim === 'UPAH_PANGGUL');
                let isGilingKlaim = (k.jenis_klaim === 'UPAH_GILING');
                let tglRaw = String(k.tanggal_cair || k.tanggal || '').slice(0, 10);
                let tglDisp = tglRaw ? tglRaw.split('-').reverse().join('/') : '-';
                let jenisLbl = isPanggulKlaim ? 'Upah Panggul' : (isGilingKlaim ? 'Upah Giling' : 'Insentif Muat');
                let metodeLbl = k.metode_bayar ? ` • ${k.metode_bayar}` : '';
                let buktiBtn = (k.bukti_url && k.bukti_url !== '-')
                    ? `<a href="${k.bukti_url}" target="_blank" style="background:#f8fafc; color:#475569; border:1px solid #cbd5e1; padding:5px 8px; border-radius:7px; font-size:10.5px; font-weight:800; text-decoration:none; display:inline-flex; align-items:center; gap:3px;"><span class="material-symbols-outlined" style="font-size:14px;">receipt_long</span> Bukti</a>`
                    : '';
                let hasTtdKru = Boolean(k.ttd_kru && k.ttd_kru.url);
                let safeNamaArg = String(k.nama_kru || 'Kru').replace(/'/g, "\\'");
                let safePerArg = String(k.periode_label || 'Pencairan').replace(/'/g, "\\'");
                let ttdBadgeHtml = (!isGilingKlaim)
                    ? (hasTtdKru
                        ? `<span style="font-size:9.5px; font-weight:800; color:#15803d; background:#dcfce7; border:1px solid #86efac; padding:1px 6px; border-radius:99px; margin-left:4px;">✅ TTD Lengkap</span>`
                        : `<span style="font-size:9.5px; font-weight:800; color:#b45309; background:#fef3c7; border:1px solid #fde68a; padding:1px 6px; border-radius:99px; margin-left:4px;">⏳ Belum TTD Kru</span>`)
                    : '';
                let ttdActionBtn = (!isGilingKlaim)
                    ? (hasTtdKru
                        ? `<button type="button" onclick="resetTtdKruAdminCBL(${k.id}, '${safeNamaArg}')" title="Reset TTD jika salah coret" style="background:#ffffff; color:#64748b; border:1px solid #cbd5e1; padding:5px 7px; border-radius:7px; font-size:10px; font-weight:700; cursor:pointer;">Reset TTD</button>`
                        : `<button type="button" onclick="kirimLinkTtdKlaimWaCBL(${k.id}, '${safeNamaArg}', ${k.nominal}, '${safePerArg}', '${k.jenis_klaim || 'INSENTIF_MUAT'}')" style="background:#16a34a; color:#ffffff; border:none; padding:5px 9px; border-radius:7px; font-size:10.5px; font-weight:800; cursor:pointer; display:inline-flex; align-items:center; gap:3px;">📤 Kirim Link TTD</button>`)
                    : '';
                let slipBtn = isPanggulKlaim
                    ? `<button type="button" onclick="cetakSlipUpahPanggulAgus({ claimId: ${k.id}, nominalAjuan: ${k.nominal}, tglAjuan: '${k.tanggal || ''}', catatan: '${String(k.catatan || '').replace(/'/g, "\\'")}' })" style="background:#ffffff; color:#7e22ce; border:1px solid #d8b4fe; padding:5px 9px; border-radius:7px; font-size:10.5px; font-weight:800; cursor:pointer; display:inline-flex; align-items:center; gap:3px;"><span class="material-symbols-outlined" style="font-size:14px;">print</span> ${hasTtdKru ? 'Cetak Slip (TTD ✓)' : 'Cetak Slip'}</button>`
                    : (!isGilingKlaim
                        ? `<button type="button" onclick="cetakSlipDariPengajuanAdmin(${k.id})" style="background:#eff6ff; color:#1d4ed8; border:1px solid #bfdbfe; padding:5px 9px; border-radius:7px; font-size:10.5px; font-weight:800; cursor:pointer; display:inline-flex; align-items:center; gap:3px;"><span class="material-symbols-outlined" style="font-size:14px;">print</span> ${hasTtdKru ? 'Cetak Slip (TTD ✓)' : 'Cetak Ulang Slip'}</button>`
                        : '');
                return `
                    <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; padding:8px 10px; background:#ffffff; border:1px solid ${hasTtdKru ? '#86efac' : '#e2e8f0'}; border-radius:9px;">
                        <div>
                            <div style="font-size:12px; font-weight:800; color:#0f172a; display:flex; align-items:center; flex-wrap:wrap; gap:2px;">
                                <span>${k.nama_kru}</span> <span style="font-size:10px; font-weight:700; color:#15803d; background:#dcfce7; padding:1px 6px; border-radius:99px; margin-left:4px;">CAIR</span>${ttdBadgeHtml}
                            </div>
                            <div style="font-size:10.5px; color:#475569; margin-top:2px;">
                                <b style="color:#0f172a;">Rp ${nf.format(k.nominal)}</b> • ${jenisLbl}${metodeLbl} • ${tglDisp}${k.catatan ? ` • <i>${k.catatan}</i>` : ''}
                            </div>
                        </div>
                        <div style="display:flex; gap:5px; flex-wrap:wrap; align-items:center;">
                            ${ttdActionBtn}
                            ${buktiBtn}
                            ${slipBtn}
                        </div>
                    </div>
                `;
            }).join('');

            pendingBox.innerHTML += `
                <details style="margin-top:10px; background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px; padding:8px 10px;">
                    <summary style="cursor:pointer; font-size:11.5px; font-weight:800; color:#1e293b; display:flex; align-items:center; justify-content:space-between; list-style:none;">
                        <span style="display:inline-flex; align-items:center; gap:5px;">
                            <span class="material-symbols-outlined" style="font-size:16px; color:#1d4ed8;">history</span>
                            Riwayat Pencairan Selesai — Cetak Ulang Slip (${cairHistory.length})
                        </span>
                        <span style="font-size:10.5px; color:#1d4ed8; font-weight:700;">Klik untuk buka ▼</span>
                    </summary>
                    <div style="display:flex; flex-direction:column; gap:6px; margin-top:9px; max-height:300px; overflow-y:auto;">
                        ${histRowsHtml}
                    </div>
                </details>
            `;
        }
    }

    // 3C. Render Panel Rapor Pengajuan Insentif Muat Kolektif (Cut-Off Tgl 25)
    renderPanelRaporCutoff25Admin(selesaiCutoffTrips, allClaims, users);

    // 4. Render Tabel Buku Tabungan Per-Kru
    if (ledgerRows.length === 0) {
        tbody.innerHTML = `<tr><td colspan="8" style="text-align:center; padding:24px; color:#94a3b8; font-style:italic;">Belum ada data tabungan kru sejak 01 Desember 2026.</td></tr>`;
        if (tfoot) tfoot.innerText = 'Rp 0';
    } else {
        tbody.innerHTML = ledgerRows.map(u => {
            let pendingBadge = u.menunggu > 0
                ? `<div style="font-size:9.5px; color:#b45309; font-weight:700;">(Ajukan: Rp ${nf.format(u.menunggu)})</div>`
                : '';
            return `
                <tr style="border-bottom:1px solid #e2e8f0; font-size:11.5px;">
                    <td style="padding:9px 8px; font-weight:800; color:#0f172a;">${u.nama}</td>
                    <td style="padding:9px 8px; text-transform:capitalize; color:#64748b;">${u.role}</td>
                    <td style="padding:9px 8px; text-align:right; font-weight:700; color:#334155;">
                        ${u.tripCount || 0}
                        ${u.ritMutasi > 0 ? `<div style="font-size:9.5px; color:#7c3aed; font-weight:700;">+${u.ritMutasi} Mutasi</div>` : ''}
                    </td>
                    <td style="padding:9px 8px; text-align:right; font-weight:700; color:#0f766e;">
                        ${nf.format(u.totalKgAll || 0)} Kg
                        ${u.kgBongkar > 0 ? `<div style="font-size:9.5px; color:#b45309; font-weight:700;">Bongkar: ${nf.format(u.kgBongkar)} Kg</div>` : ''}
                    </td>
                    <td style="padding:9px 8px; text-align:right; font-weight:700; color:#2563eb;">Rp ${nf.format(u.totalBersih || 0)}</td>
                    <td style="padding:9px 8px; text-align:right; font-weight:700; color:#64748b;">Rp ${nf.format(u.sudahCair || 0)}</td>
                    <td style="padding:9px 8px; text-align:right; font-weight:900; color:${u.sisaSaldo < 0 ? '#dc2626' : '#15803d'}; font-size:12.5px;">
                        ${u.sisaSaldo < 0 ? `-Rp ${nf.format(Math.abs(u.sisaSaldo))}<div style="font-size:9px; color:#dc2626; font-weight:700;">(Penyesuaian)</div>` : `Rp ${nf.format(u.sisaSaldo)}`}${pendingBadge}
                    </td>
                    <td style="padding:9px 8px; text-align:center; white-space:nowrap;">
                        <button type="button" onclick="bukaModalCairkanManualAdmin(${u.id})" ${u.sisaSaldo <= 0 ? 'disabled' : ''}
                            style="background:${u.sisaSaldo > 0 ? '#15803d' : '#cbd5e1'}; color:#ffffff; border:none; padding:5px 9px; border-radius:6px; font-weight:800; font-size:10.5px; cursor:${u.sisaSaldo > 0 ? 'pointer' : 'not-allowed'}; margin-right:4px;">
                            Cairkan
                        </button>
                        <button type="button" onclick="cetakFormKlaimDariAdmin('${u.id}', '${encodeURIComponent(u.nama)}')"
                            style="background:#0284c7; color:#ffffff; border:none; padding:5px 8px; border-radius:6px; font-weight:700; font-size:10.5px; cursor:pointer;">
                            Slip
                        </button>
                    </td>
                </tr>
            `;
        }).join('');
        if (tfoot) tfoot.innerText = `Rp ${nf.format(totalSisaGlobal)}`;
    }

// =========================================================================
// RAPOR PENGAJUAN INSENTIF MUAT KOLEKTIF ADMIN (SIKLUS CUT-OFF TGL 25)
// =========================================================================
window._adminSelectedCutoff25Key = window._adminSelectedCutoff25Key || null;
window._lastRaporCutoff25Data = window._lastRaporCutoff25Data || null;

function renderPanelRaporCutoff25Admin(selesaiCutoffTrips, allClaims, users) {
    let pendingBox = document.getElementById('admin-klaim-pending-box');
    if (!pendingBox || !pendingBox.parentElement) return;

    let wrap = document.getElementById('admin-rapor-cutoff25-box');
    if (!wrap) {
        wrap = document.createElement('div');
        wrap.id = 'admin-rapor-cutoff25-box';
        wrap.style.cssText = 'margin:14px 0; background:#ffffff; border:1.5px solid #0f766e; border-radius:14px; overflow:hidden; box-shadow:0 4px 14px rgba(15,118,110,0.08);';
        pendingBox.parentElement.insertAdjacentElement('afterend', wrap);
    }

    let cycles = getAvailableCutoffCycles25(new Date());
    let latestClosed = cycles.find(c => c.isClosed) || cycles[0];
    if (!window._adminSelectedCutoff25Key || !cycles.some(c => c.key === window._adminSelectedCutoff25Key)) {
        window._adminSelectedCutoff25Key = latestClosed ? latestClosed.key : (cycles[0]?.key || '2026-12');
    }
    let activeCyc = cycles.find(c => c.key === window._adminSelectedCutoff25Key) || latestClosed;
    if (!activeCyc) return;

    let nf = new Intl.NumberFormat('id-ID');

    // 1. Hitung Hak Murni Periode Ini (startDate s/d endDate)
    let periodTrips = (selesaiCutoffTrips || []).filter(tr => tr.tanggal >= activeCyc.startDate && tr.tanggal <= activeCyc.endDate);
    let akumPeriod = hitungAkumulasiInsentifPeriode(periodTrips, users);

    // 2. Hitung Akumulasi s/d endDate untuk mengetahui Sisa Wajib Cair Bersih s/d Tgl 25
    let uptoTrips = (selesaiCutoffTrips || []).filter(tr => tr.tanggal && tr.tanggal <= activeCyc.endDate);
    let akumUpto = hitungAkumulasiInsentifPeriode(uptoTrips, users);

    let cairTotalMap = {};
    (allClaims || []).forEach(k => {
        if (k.jenis_klaim === 'UPAH_PANGGUL' || k.jenis_klaim === 'UPAH_GILING') return;
        if (k.status === 'CAIR') cairTotalMap[k.user_id] = (cairTotalMap[k.user_id] || 0) + k.nominal;
    });

    let allUserIds = new Set([
        ...Object.keys(akumPeriod.userMap || {}).map(Number),
        ...Object.keys(akumUpto.userMap || {}).map(Number)
    ]);

    let rows = Array.from(allUserIds).map(uid => {
        let uPeriod = akumPeriod.userMap[uid] || {};
        let uUpto = akumUpto.userMap[uid] || {};
        let uMaster = (users || []).find(x => Number(x.id) === uid) || {};
        let hakPeriode = Math.round(uPeriod.totalBersih || 0);
        let hakUpto = Math.round(uUpto.totalBersih || 0);
        let sudahCair = Math.round(cairTotalMap[uid] || 0);
        let sisaWajibCair = hakUpto - sudahCair; // Negatif = kelebihan cair lewat tgl 25 (otomatis potong periode berikutnya)
        return {
            id: uid,
            nama: uPeriod.nama || uUpto.nama || uMaster.nama || 'Kru',
            role: uPeriod.role || uUpto.role || uMaster.role || 'kru',
            tripCount: uPeriod.tripCount || 0,
            totalKg: Math.round(uPeriod.totalKgAll || 0),
            hakPeriode,
            hakUpto,
            sudahCair,
            sisaWajibCair
        };
    }).filter(r => r.hakPeriode > 0 || r.sisaWajibCair > 0 || r.tripCount > 0)
        .sort((a, b) => b.hakPeriode - a.hakPeriode || b.sisaWajibCair - a.sisaWajibCair);

    let totalBiayaPeriode = rows.reduce((s, r) => s + r.hakPeriode, 0);
    let totalWajibCair = rows.reduce((s, r) => s + Math.max(0, r.sisaWajibCair), 0);
    let totalKgPeriode = rows.reduce((s, r) => s + r.totalKg, 0);
    let jmlSiapCair = rows.filter(r => r.sisaWajibCair > 0).length;

    window._lastRaporCutoff25Data = { cycle: activeCyc, rows, totalBiayaPeriode, totalWajibCair, totalKgPeriode };

    let optHtml = cycles.map(c =>
        `<option value="${c.key}" ${c.key === activeCyc.key ? 'selected' : ''}>${c.label}</option>`
    ).join('');

    let tbodyHtml = rows.length === 0
        ? `<tr><td colspan="7" style="text-align:center; padding:18px; color:#94a3b8; font-style:italic; font-size:11.5px;">Belum ada data insentif muat pada periode ${activeCyc.shortRange}.</td></tr>`
        : rows.map(r => {
            let statusHtml = '';
            if (!activeCyc.isClosed) {
                statusHtml = `<span style="background:#f1f5f9; color:#475569; font-size:9.5px; font-weight:800; padding:2px 7px; border-radius:99px;">🔒 BERJALAN</span>`;
            } else if (r.sisaWajibCair > 0) {
                statusHtml = `<span style="background:#fef3c7; color:#b45309; font-size:9.5px; font-weight:800; padding:2px 7px; border-radius:99px;">🟡 SIAP CAIR</span>`;
            } else if (r.sisaWajibCair < 0) {
                statusHtml = `<span style="background:#e0f2fe; color:#0369a1; font-size:9.5px; font-weight:800; padding:2px 7px; border-radius:99px;" title="Sempat cair lewat tgl 25, otomatis memotong periode berikutnya">🔵 LUNAS (+${nf.format(Math.abs(r.sisaWajibCair))})</span>`;
            } else {
                statusHtml = `<span style="background:#dcfce7; color:#15803d; font-size:9.5px; font-weight:800; padding:2px 7px; border-radius:99px;">🟢 LUNAS</span>`;
            }

            let canCairNow = activeCyc.isClosed && r.sisaWajibCair > 0;
            return `
                <tr style="border-bottom:1px solid #e2e8f0; font-size:11.5px;">
                    <td style="padding:8px;">
                        <div style="font-weight:800; color:#0f172a;">${r.nama}</div>
                        <div style="font-size:9.5px; color:#64748b; text-transform:capitalize;">${r.role}</div>
                    </td>
                    <td style="padding:8px; text-align:right; font-weight:700; color:#334155;">${r.tripCount}</td>
                    <td style="padding:8px; text-align:right; font-weight:700; color:#0f766e;">${nf.format(r.totalKg)} Kg</td>
                    <td style="padding:8px; text-align:right; font-weight:800; color:#1d4ed8;">Rp ${nf.format(r.hakPeriode)}</td>
                    <td style="padding:8px; text-align:right; font-weight:900; color:${r.sisaWajibCair > 0 ? '#15803d' : '#64748b'};">
                        ${r.sisaWajibCair > 0 ? `Rp ${nf.format(r.sisaWajibCair)}` : 'Rp 0'}
                    </td>
                    <td style="padding:8px; text-align:center;">${statusHtml}</td>
                    <td style="padding:8px; text-align:center; white-space:nowrap;">
                        <button type="button" onclick="bukaModalCairkanManualAdmin(${r.id}, '${activeCyc.key}')" ${canCairNow ? '' : 'disabled'}
                            style="background:${canCairNow ? '#15803d' : '#cbd5e1'}; color:#ffffff; border:none; padding:4px 8px; border-radius:6px; font-weight:800; font-size:10px; cursor:${canCairNow ? 'pointer' : 'not-allowed'};">
                            Cairkan
                        </button>
                    </td>
                </tr>
            `;
        }).join('');

    wrap.innerHTML = `
        <div style="background:linear-gradient(135deg,#0f766e,#115e59); color:#ffffff; padding:12px 14px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
            <div>
                <div style="font-size:13.5px; font-weight:900; display:flex; align-items:center; gap:6px;">
                    <span class="material-symbols-outlined" style="font-size:19px; color:#99f6e4;">fact_check</span>
                    Rapor Pengajuan Insentif Muat (Cut-Off Tgl 25)
                </div>
                <div style="font-size:10.5px; color:#ccfbf1; margin-top:2px;">
                    Rentang terkunci di tgl 25 • Pencairan wajib penuh bersih (tgl 26–31 otomatis masuk periode berikutnya)
                </div>
            </div>
            <div style="display:flex; gap:6px; flex-wrap:wrap; align-items:center;">
                <select id="admin-cutoff25-select" onchange="gantiPeriodeRaporCutoff25Admin(this.value)"
                    style="padding:6px 10px; border-radius:8px; border:1px solid rgba(255,255,255,0.3); background:#ffffff; color:#0f172a; font-size:11.5px; font-weight:800; cursor:pointer;">
                    ${optHtml}
                </select>
                <button type="button" onclick="cetakRaporKolektifCutoff25Admin()"
                    style="background:#facc15; color:#0f172a; border:none; padding:6px 11px; border-radius:8px; font-size:11px; font-weight:900; cursor:pointer; display:inline-flex; align-items:center; gap:4px;">
                    <span class="material-symbols-outlined" style="font-size:16px;">print</span> Cetak Rapor Kolektif
                </button>
            </div>
        </div>
        <div style="padding:12px 14px;">
            <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(175px, 1fr)); gap:8px; margin-bottom:10px;">
                <div style="background:#eff6ff; border:1px solid #bfdbfe; border-radius:9px; padding:9px 11px;">
                    <div style="font-size:9.5px; font-weight:800; color:#1e40af; text-transform:uppercase;">Biaya Insentif Periode Ini</div>
                    <div style="font-size:16px; font-weight:900; color:#1d4ed8; margin-top:2px;">Rp ${nf.format(totalBiayaPeriode)}</div>
                    <div style="font-size:9.5px; color:#475569; margin-top:1px;">${activeCyc.shortRange}</div>
                </div>
                <div style="background:#f0fdf4; border:1px solid #bbf7d0; border-radius:9px; padding:9px 11px;">
                    <div style="font-size:9.5px; font-weight:800; color:#166534; text-transform:uppercase;">Total Pengajuan Cair Bersih</div>
                    <div style="font-size:16px; font-weight:900; color:#15803d; margin-top:2px;">Rp ${nf.format(totalWajibCair)}</div>
                    <div style="font-size:9.5px; color:#475569; margin-top:1px;">${jmlSiapCair} kru belum cair s/d ${formatTglPendekIndoCBL(activeCyc.endDate)}</div>
                </div>
                <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:9px; padding:9px 11px;">
                    <div style="font-size:9.5px; font-weight:800; color:#475569; text-transform:uppercase;">Total Kru &amp; Beban Periode</div>
                    <div style="font-size:16px; font-weight:900; color:#0f172a; margin-top:2px;">${rows.length} Kru · ${nf.format(totalKgPeriode)} Kg</div>
                    <div style="font-size:9.5px; color:#64748b; margin-top:1px;">${activeCyc.isClosed ? 'Periode Tutup Buku (Siap Ajukan)' : 'Periode Masih Berjalan'}</div>
                </div>
            </div>
            <div style="overflow-x:auto;">
                <table style="width:100%; border-collapse:collapse; min-width:560px;">
                    <thead>
                        <tr style="background:#f1f5f9; color:#334155; font-size:10px; text-transform:uppercase; border-bottom:1.5px solid #cbd5e1;">
                            <th style="padding:7px 8px; text-align:left;">Nama Kru</th>
                            <th style="padding:7px 8px; text-align:right;">Order</th>
                            <th style="padding:7px 8px; text-align:right;">Tonase</th>
                            <th style="padding:7px 8px; text-align:right;">Hak Periode Ini</th>
                            <th style="padding:7px 8px; text-align:right;">Sisa Wajib Cair</th>
                            <th style="padding:7px 8px; text-align:center;">Status</th>
                            <th style="padding:7px 8px; text-align:center;">Aksi</th>
                        </tr>
                    </thead>
                    <tbody>${tbodyHtml}</tbody>
                </table>
            </div>
        </div>
    `;
}
window.renderPanelRaporCutoff25Admin = renderPanelRaporCutoff25Admin;

function gantiPeriodeRaporCutoff25Admin(key) {
    window._adminSelectedCutoff25Key = key;
    let selesaiTrips = (cachedAdminAllCutoffTrips || []).filter(tr => tr.status_trip === 'SELESAI');
    renderPanelRaporCutoff25Admin(selesaiTrips, cachedAdminAllClaims || [], window.tripState?.cachedUsers || []);
}
window.gantiPeriodeRaporCutoff25Admin = gantiPeriodeRaporCutoff25Admin;

function cetakRaporKolektifCutoff25Admin() {
    let data = window._lastRaporCutoff25Data;
    if (!data || !data.cycle) return alert("Data rapor periode belum siap.");
    let { cycle, rows, totalBiayaPeriode, totalWajibCair, totalKgPeriode } = data;
    let nf = new Intl.NumberFormat('id-ID');
    let tglCetak = new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
    let adminNama = (typeof activeUser !== 'undefined' && activeUser) ? activeUser : 'Admin Pusat';

    let logoUrl = '';
    try { logoUrl = new URL('Logo CBL.png', window.location.href).href; } catch (e) { logoUrl = './Logo CBL.png'; }

    let waLines = [
        `*PENGAJUAN INSENTIF MUAT KRU — PT CBL*`,
        `Periode Tutup Buku: *${cycle.shortRange}*`,
        `Total Biaya Periode: *Rp ${nf.format(totalBiayaPeriode)}*`,
        `Total Pengajuan Cair Bersih: *Rp ${nf.format(totalWajibCair)}*`,
        ``,
        ...rows.map((r, i) => `${i + 1}. ${r.nama} (${r.tripCount} order / ${nf.format(r.totalKg)} Kg) — Hak: Rp ${nf.format(r.hakPeriode)} | Cair: *Rp ${nf.format(Math.max(0, r.sisaWajibCair))}*`)
    ].join('\n');

    let tableRowsHtml = rows.map((r, i) => `
        <tr>
            <td style="text-align:center;">${i + 1}</td>
            <td><b>${r.nama}</b><br><span style="font-size:10px; color:#64748b; text-transform:capitalize;">${r.role}</span></td>
            <td style="text-align:right;">${r.tripCount}</td>
            <td style="text-align:right;">${nf.format(r.totalKg)} Kg</td>
            <td style="text-align:right; font-weight:700;">Rp ${nf.format(r.hakPeriode)}</td>
            <td style="text-align:right; font-weight:800; color:#15803d;">Rp ${nf.format(Math.max(0, r.sisaWajibCair))}</td>
            <td style="text-align:center; font-size:10px; font-weight:700;">${r.sisaWajibCair > 0 ? 'SIAP CAIR' : 'LUNAS'}</td>
        </tr>
    `).join('');

    let win = window.open('', '_blank');
    if (!win) return alert("Izinkan pop-up browser untuk mencetak rapor kolektif.");
    win.document.open();
    win.document.write(`<!DOCTYPE html>
<html>
<head>
    <meta charset="utf-8">
    <title>Rapor Pengajuan Insentif Muat - ${cycle.shortRange}</title>
    <style>
        @page { size: A4 portrait; margin: 12mm; }
        body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; color: #0f172a; background: #f1f5f9; margin: 0; padding: 16px; }
        .toolbar { max-width: 780px; margin: 0 auto 12px auto; display: flex; gap: 8px; flex-wrap: wrap; }
        .btn { padding: 8px 14px; border-radius: 8px; border: none; font-weight: 800; font-size: 12px; cursor: pointer; }
        .sheet { max-width: 780px; margin: 0 auto; background: #ffffff; border: 1.5px solid #cbd5e1; border-radius: 10px; padding: 20px 24px; }
        table { width: 100%; border-collapse: collapse; margin-top: 12px; font-size: 12px; }
        th, td { border: 1px solid #cbd5e1; padding: 7px 8px; }
        th { background: #f1f5f9; font-size: 11px; text-transform: uppercase; }
        @media print { body { background: #fff; padding: 0; } .toolbar { display: none !important; } .sheet { border: none; padding: 0; max-width: 100%; } }
    </style>
</head>
<body>
    <div class="toolbar">
        <button class="btn" style="background:#0f172a; color:#fff;" onclick="window.print()">🖨️ Cetak / Simpan PDF</button>
        <button class="btn" style="background:#16a34a; color:#fff;" onclick="salinWaRapor()">📋 Salin Ringkasan WA</button>
    </div>
    <div class="sheet">
        <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:2px solid #0f172a; padding-bottom:10px;">
            <div style="display:flex; align-items:center; gap:12px;">
                <img src="${logoUrl}" alt="CBL" style="width:92px; height:auto;" onerror="this.style.display='none'">
                <div>
                    <div style="font-size:16px; font-weight:900;">PT CITA BENGGALA LESTARI</div>
                    <div style="font-size:12.5px; font-weight:800; color:#0f766e;">RAPOR PENGAJUAN INSENTIF MUAT KRU (KOLEKTIF)</div>
                    <div style="font-size:11px; color:#475569; margin-top:2px;">Rentang Periode Tutup Buku: <b>${cycle.shortRange}</b></div>
                </div>
            </div>
            <div style="text-align:right; font-size:11px; color:#334155;">
                <div>Tgl Cetak: <b>${tglCetak}</b></div>
                <div>Diajukan oleh: <b>${adminNama}</b></div>
            </div>
        </div>

        <div style="display:grid; grid-template-columns:repeat(3,1fr); gap:10px; margin-top:12px;">
            <div style="border:1px solid #cbd5e1; border-radius:8px; padding:8px 10px;">
                <div style="font-size:10px; color:#64748b; font-weight:700;">TOTAL BIAYA PERIODE INI</div>
                <div style="font-size:16px; font-weight:900; color:#1d4ed8;">Rp ${nf.format(totalBiayaPeriode)}</div>
            </div>
            <div style="border:1px solid #cbd5e1; border-radius:8px; padding:8px 10px;">
                <div style="font-size:10px; color:#64748b; font-weight:700;">TOTAL PENGAJUAN CAIR BERSIH</div>
                <div style="font-size:16px; font-weight:900; color:#15803d;">Rp ${nf.format(totalWajibCair)}</div>
            </div>
            <div style="border:1px solid #cbd5e1; border-radius:8px; padding:8px 10px;">
                <div style="font-size:10px; color:#64748b; font-weight:700;">TOTAL KRU / TONASE</div>
                <div style="font-size:16px; font-weight:900; color:#0f172a;">${rows.length} Kru / ${nf.format(totalKgPeriode)} Kg</div>
            </div>
        </div>

        <table>
            <thead>
                <tr>
                    <th style="width:32px;">No</th>
                    <th style="text-align:left;">Nama Kru</th>
                    <th style="text-align:right;">Order</th>
                    <th style="text-align:right;">Tonase</th>
                    <th style="text-align:right;">Hak Periode Ini</th>
                    <th style="text-align:right;">Pengajuan Cair</th>
                    <th>Status</th>
                </tr>
            </thead>
            <tbody>${tableRowsHtml}</tbody>
            <tfoot>
                <tr style="background:#f8fafc; font-weight:900;">
                    <td colspan="3" style="text-align:right;">GRAND TOTAL</td>
                    <td style="text-align:right;">${nf.format(totalKgPeriode)} Kg</td>
                    <td style="text-align:right; color:#1d4ed8;">Rp ${nf.format(totalBiayaPeriode)}</td>
                    <td style="text-align:right; color:#15803d;">Rp ${nf.format(totalWajibCair)}</td>
                    <td></td>
                </tr>
            </tfoot>
        </table>

        <div style="margin-top:26px; display:grid; grid-template-columns:1fr 1fr; gap:40px; text-align:center; font-size:11.5px;">
            <div>
                <div>Diajukan oleh,</div>
                <div style="height:56px;"></div>
                <div style="font-weight:800; border-top:1px solid #0f172a; display:inline-block; padding-top:4px; min-width:160px;">${adminNama}</div>
                <div style="font-size:10px; color:#64748b;">Admin Logistik &amp; Pakan</div>
            </div>
            <div>
                <div>Disetujui / Dicairkan oleh,</div>
                <div style="height:56px;"></div>
                <div style="font-weight:800; border-top:1px solid #0f172a; display:inline-block; padding-top:4px; min-width:160px;">Bagian Keuangan</div>
                <div style="font-size:10px; color:#64748b;">PT Cita Benggala Lestari</div>
            </div>
        </div>
    </div>
    <script>
        const WA_TEXT_RAPOR = ${JSON.stringify(waLines)};
        function salinWaRapor() {
            navigator.clipboard.writeText(WA_TEXT_RAPOR).then(() => alert("✅ Ringkasan Rapor WA berhasil disalin! Silakan Paste di grup keuangan."));
        }
    </script>
</body>
</html>`);
    win.document.close();
}
window.cetakRaporKolektifCutoff25Admin = cetakRaporKolektifCutoff25Admin;

// 4B. Render Antrean Sanggahan Kru Menunggu Verifikasi di Tab Audit Admin
    renderAdminSanggahanPendingBox(allCutoffTrips, userDict);

    // 5. Render Tabel Audit & Edit Kru per Pengiriman (Penjualan + Mutasi + Bongkar Masuk)
    if (auditTbody) {
        let auditTrips = allCutoffTrips.filter(tr => {
            if (tr.tanggal < startDate || tr.tanggal > endDate) return false;
            let meta = getTripMetaInfo(tr);
            let isMandiri = (tr.armada === 'Ambil Mandiri' || String(tr.armada || '').toLowerCase().includes('ambil'));
            if (isMandiri && (meta.cabang === 'SPN' || meta.cabang === 'RPH')) return false;
            return true;
        });

        let curQ = String(document.getElementById('input-search-audit-admin')?.value || '').trim();
        window._adminAuditState = {
            trips: auditTrips,
            userDict: userDict,
            labelPeriode: labelPeriode,
            searchQuery: curQ,
            debounceTimer: window._adminAuditState?.debounceTimer || null
        };
        renderAdminAuditTableRows();
    }

    // 6. Render Ranking Kinerja Kru (Sistem Poin)
    await renderAdminRankingKinerjaKru();
}

window._adminAuditState = { trips: [], userDict: {}, labelPeriode: 'Bulan Ini', searchQuery: '', debounceTimer: null };

function onSearchAuditAdminInput(val) {
    let btnClr = document.getElementById('btn-clear-search-audit-admin');
    if (btnClr) btnClr.classList.toggle('hidden', !String(val || '').trim());
    if (window._adminAuditState.debounceTimer) clearTimeout(window._adminAuditState.debounceTimer);
    window._adminAuditState.debounceTimer = setTimeout(() => {
        window._adminAuditState.searchQuery = String(val || '').trim();
        renderAdminAuditTableRows();
    }, 300);
}
window.onSearchAuditAdminInput = onSearchAuditAdminInput;

function clearSearchAuditAdmin() {
    let inp = document.getElementById('input-search-audit-admin');
    if (inp) inp.value = '';
    let btnClr = document.getElementById('btn-clear-search-audit-admin');
    if (btnClr) btnClr.classList.add('hidden');
    window._adminAuditState.searchQuery = '';
    renderAdminAuditTableRows();
}
window.clearSearchAuditAdmin = clearSearchAuditAdmin;

function renderAdminAuditTableRows() {
    let auditTbody = document.getElementById('admin-audit-kru-trip-tbody');
    if (!auditTbody) return;
    let stAud = window._adminAuditState || {};
    let allList = Array.isArray(stAud.trips) ? stAud.trips : [];
    let userDict = stAud.userDict || {};
    let labelPeriode = stAud.labelPeriode || 'Bulan Ini';
    let q = String(stAud.searchQuery || '').toLowerCase().trim();
    let nf = new Intl.NumberFormat('id-ID');

    let auditTrips = q
        ? allList.filter(tr => {
            let meta = getTripMetaInfo(tr);
            let manifest = parseManifestSafe(tr);
            let relText = [...new Set(manifest.map(m => m.relasi).filter(Boolean))].join(' ') || tr.catatan || '';
            let pakanTxt = manifest.map(m => m.pakan || '').join(' ');
            let kruTxt = getTripKruIds(tr).map(id => userDict[id] || '').join(' ');
            let hay = `${tr.tanggal || ''} ${meta.cabang || ''} ${formatArmadaShortLabel(tr.armada)} ${relText} ${pakanTxt} ${kruTxt} ${tr.berangkat_oleh || ''} ${tr.selesai_oleh || ''} ${tr.status_trip || ''}`.toLowerCase();
            return hay.includes(q);
        })
        : allList;

    let countEl = document.getElementById('admin-audit-match-count');
    if (countEl) {
        countEl.innerText = q ? `${auditTrips.length} / ${allList.length} data` : `${allList.length} data`;
    }

    if (auditTrips.length === 0) {
        auditTbody.innerHTML = `<tr><td colspan="9" style="text-align:center; padding:24px; color:#94a3b8; font-style:italic;">${q ? `Tidak ada pengiriman yang cocok dengan "${stAud.searchQuery}".` : `Belum ada catatan pengiriman/bongkar pada periode ${labelPeriode}.`}</td></tr>`;
        return;
    }

    auditTbody.innerHTML = auditTrips.map(tr => {
        let meta = getTripMetaInfo(tr);
        let manifest = parseManifestSafe(tr);
        let relList = [...new Set(manifest.map(m => m.relasi).filter(Boolean))];
        let relText = relList.join(' + ') || tr.catatan || 'Konsumen';
        let pakanAuditStr = manifest.filter(m => m && m.pakan).map(m => `${m.pakan} (${nf.format(parseFloat(m.qty) || 0)} Kg)`).join(', ');
        let kg = parseFloat(tr.total_kg) || 0;
        let tarif = (meta.isMutasi || meta.isBongkarMasuk) ? 0 : getTarifSharingKruPerKg(tr.tanggal);
        let kruSplit = getTripKruSplit(tr);
        let kruIds = kruSplit.allIds;
        let muatSajaSetAudit = new Set(kruSplit.muatSajaIds);
        let isMandiriAudit = (tr.armada === 'Ambil Mandiri' || String(tr.armada || '').toLowerCase().includes('ambil'));
        let extraOLAdmin = meta.isBongkarMasuk ? (meta.orangLuarCount || 0) : 0;
        let poolRp = (meta.tanpaKru || meta.isMutasi || meta.isBongkarMasuk) ? 0 : Math.round(kg * tarif);
        let kruNames = kruIds.length > 0
            ? kruIds.map(id => {
                let nm = userDict[id] || `Kru #${id}`;
                if (!meta.isBongkarMasuk && !isMandiriAudit && muatSajaSetAudit.has(id)) {
                    return `${nm} <span style="background:#fef3c7; color:#b45309; font-size:9px; font-weight:800; padding:0 4px; border-radius:4px;">Muat</span>`;
                }
                return nm;
            }).join(', ') + (extraOLAdmin > 0 ? ` <span style="color:#0f766e; font-weight:800;">(+${extraOLAdmin} luar)</span>` : '')
            : (meta.tanpaKru ? '<span style="color:#94a3b8;">Tanpa Kru (Rp 0)</span>' : '<span style="color:#d97706; font-weight:700;">Belum pilih kru</span>');
        let penentuHtml = meta.kruSetBy
            ? `<div style="font-size:9.5px; color:#64748b;">Oleh: <b>${meta.kruSetBy}</b>${meta.kruSetAt ? ` (${formatJamWibSafe(meta.kruSetAt)})` : ''}</div>`
            : '';
        let historyAdminHtml = formatKruHistoryBadgeHtml(meta.kruHistory, userDict, true);
        if (historyAdminHtml) penentuHtml += historyAdminHtml;

        let berangkatLogHtml = tr.berangkat_oleh
            ? `<div style="font-size:9px; color:#2563eb; margin-top:2px;">Berangkat: <b>${tr.berangkat_oleh}</b></div>`
            : '';
        let selesaiOlehVal = tr.selesai_oleh || (meta.selesaiDarurat && meta.daruratOleh ? `${meta.daruratOleh} (Darurat)` : '');
        let selesaiLogHtml = selesaiOlehVal
            ? `<div style="font-size:9px; color:#15803d;">Selesai: <b>${selesaiOlehVal}</b></div>`
            : '';

        let jamStr = (tr.waktu_berangkat || tr.waktu_selesai)
            ? `<div style="font-size:9.5px; color:#0f766e;">${formatJamWibSafe(tr.waktu_berangkat)} → ${formatJamWibSafe(tr.waktu_selesai)}</div>`
            : '';
        jamStr += berangkatLogHtml + selesaiLogHtml;

        let st = tr.status_trip || 'SELESAI';
        let stBadge = st === 'SELESAI'
            ? `<span style="background:#dcfce7; color:#15803d; font-size:9.5px; font-weight:800; padding:2px 6px; border-radius:6px;">SELESAI</span>`
            : (st === 'BERANGKAT'
                ? `<span style="background:#dbeafe; color:#1d4ed8; font-size:9.5px; font-weight:800; padding:2px 6px; border-radius:6px;">BERANGKAT</span>`
                : `<span style="background:#fef3c7; color:#b45309; font-size:9.5px; font-weight:800; padding:2px 6px; border-radius:6px;">MENUNGGU KRU</span>`);

        let firstRel = relList[0] || '';
        let rData = window.tripState.cachedRelasiMap?.[firstRel] || {};
        let tripEndLat = tr.lat_end ? parseFloat(tr.lat_end) : null;
        let tripEndLng = tr.lng_end ? parseFloat(tr.lng_end) : null;
        let mapLat = tripEndLat || (rData.lat ? parseFloat(rData.lat) : null);
        let mapLng = tripEndLng || (rData.lng ? parseFloat(rData.lng) : null);
        let daruratBadge = meta.selesaiDarurat
            ? `<div style="margin-top:2px;"><span style="background:#fef3c7; color:#b45309; border:1px solid #fde68a; font-size:9px; font-weight:800; padding:1px 5px; border-radius:4px; display:inline-block;" title="Oleh: ${meta.daruratOleh || '-'}">Darurat: ${meta.daruratAlasan || 'Tanpa GPS'}</span></div>`
            : '';
        let durasiTripMs = (tr.waktu_berangkat && tr.waktu_selesai)
            ? Math.abs(new Date(tr.waktu_selesai).getTime() - new Date(tr.waktu_berangkat).getTime())
            : null;
        let isAnomaliDurasi = (!isMandiriAudit && !meta.isMutasi && !meta.isBongkarMasuk && st === 'SELESAI' && durasiTripMs !== null && !isNaN(durasiTripMs) && durasiTripMs < 180000);
        let anomaliBadge = isAnomaliDurasi
            ? `<div style="margin-top:2px;"><span style="background:#fff7ed; color:#c2410c; border:1px solid #fdba74; font-size:9px; font-weight:800; padding:1px 5px; border-radius:4px; display:inline-block;" title="Selisih waktu berangkat dan selesai kurang dari 3 menit — cek titik GPS di Maps">Anomali (&lt;3 mnt)</span></div>`
            : '';
        let safeRelEnc = encodeURIComponent(firstRel);
        let isNonGpsRow = (meta.isMutasi || meta.isBongkarMasuk || isMandiriAudit);
        let hasMapCoords = (!isNonGpsRow && mapLat && mapLng);
        let gpsRegInfo = (hasMapCoords && typeof getGpsVerifiedInfoCBL === 'function') ? getGpsVerifiedInfoCBL(firstRel) : null;
        let isGpsVerified = !!(gpsRegInfo && gpsRegInfo.verified);

        let greenMapIconBesideStatus = hasMapCoords
            ? `<button type="button" onclick="bukaModalStatusGpsKonsumenAdmin('${safeRelEnc}', ${tr.id})"
                title="${isGpsVerified ? 'Titik GPS Terverifikasi Admin — Klik untuk lihat alamat lengkap & detail' : 'Titik GPS Tersedia — Klik untuk verifikasi & lihat alamat lengkap'}"
                style="background:${isGpsVerified ? '#15803d' : '#dcfce7'}; color:${isGpsVerified ? '#ffffff' : '#15803d'}; border:1px solid ${isGpsVerified ? '#166534' : '#86efac'}; width:22px; height:22px; border-radius:6px; cursor:pointer; display:inline-flex; align-items:center; justify-content:center; padding:0; flex-shrink:0;">
                <span class="material-symbols-outlined" style="font-size:14px;">${isGpsVerified ? 'verified' : 'location_on'}</span>
               </button>`
            : '';

        let stRowHtml = `<div style="display:inline-flex; align-items:center; justify-content:center; gap:4px; flex-wrap:nowrap;">${stBadge}${greenMapIconBesideStatus}</div>`;

        let gpsBadge = isNonGpsRow
            ? ''
            : ((hasMapCoords
                ? (isGpsVerified
                    ? `<div style="font-size:9px; color:#15803d; font-weight:700; margin-top:2px;">Terverifikasi${gpsRegInfo?.jarakKm ? ` · ${gpsRegInfo.jarakKm} km` : ''}</div>`
                    : '')
                : `<div style="font-size:9.5px; color:#d97706; font-weight:700; margin-top:2px; display:inline-flex; align-items:center; gap:2px;"><span class="material-symbols-outlined" style="font-size:11px;">location_off</span>Belum GPS</div>`) + daruratBadge + anomaliBadge);

        let gpsActionBtns = hasMapCoords
            ? `
                <button type="button" onclick="bukaModalStatusGpsKonsumenAdmin('${safeRelEnc}', ${tr.id})"
                    title="Kelola & Detail Titik GPS (Alamat Lengkap, Kode Pos, Jarak, Verifikasi & Reset)"
                    style="background:${isGpsVerified ? '#f0fdf4' : '#f8fafc'}; color:${isGpsVerified ? '#15803d' : '#334155'}; border:1px solid ${isGpsVerified ? '#86efac' : '#cbd5e1'}; width:28px; height:28px; border-radius:6px; cursor:pointer; display:inline-flex; align-items:center; justify-content:center;">
                    <span class="material-symbols-outlined" style="font-size:15px;">edit_location_alt</span>
                </button>
            `
            : '';

        let overrideBtn = (st !== 'SELESAI')
            ? `<button type="button" onclick="overrideSelesaiTripAdmin(${tr.id})" title="Selesaikan paksa jika GPS/sinyal bermasalah" style="background:#16a34a; color:#fff; border:none; width:28px; height:28px; border-radius:6px; cursor:pointer; display:inline-flex; align-items:center; justify-content:center;"><span class="material-symbols-outlined" style="font-size:15px;">check_circle</span></button>`
            : '';

        return `
            <tr style="border-bottom:1px solid #e2e8f0;">
                <td style="padding:8px; font-weight:700; color:#1e293b; white-space:nowrap;">${tr.tanggal || '-'}${jamStr}</td>
                <td style="padding:8px;">${getCabangBadgeHtml(meta.cabang)}</td>
                <td style="padding:8px; font-weight:700; color:#334155;">${formatArmadaShortLabel(tr.armada)}</td>
                <td style="padding:8px; font-weight:800; color:#1e3a8a;">
                    ${relText}
                    ${pakanAuditStr ? `<div style="font-size:10px; font-weight:600; color:#475569; margin-top:2px;">${pakanAuditStr}</div>` : ''}
                </td>
                <td style="padding:8px; text-align:right; font-weight:800; color:#15803d; white-space:nowrap;">${nf.format(kg)} Kg</td>
                <td style="padding:8px; text-align:right; font-weight:800; color:#0f766e; white-space:nowrap;">
                    ${meta.isBongkarMasuk ? '<span style="color:#0f766e;">Langsung Cair</span>' : (meta.isMutasi ? '<span style="color:#7e22ce;">Rp 0 (Mutasi)</span>' : `<span style="color:#0f172a;">Rp ${nf.format(poolRp)}</span><div style="font-size:9.5px; color:#64748b; font-weight:600;">@${tarif}/kg${kruIds.length > 0 ? ` ÷${kruIds.length}` : ''}</div>`)}
                </td>
                <td style="padding:8px;">${kruNames}${penentuHtml}</td>
                <td style="padding:8px; text-align:center;">${stRowHtml}${gpsBadge}</td>
                <td style="padding:8px; text-align:left; white-space:nowrap;">
                    <div style="display:inline-flex; align-items:center; justify-content:flex-start; gap:4px;">
                        <button type="button" onclick="bukaEditKruAdmin(${tr.id})" title="Edit Kru Terlibat"
                            style="background:#eff6ff; color:#1d4ed8; border:1px solid #bfdbfe; width:28px; height:28px; border-radius:6px; cursor:pointer; display:inline-flex; align-items:center; justify-content:center;">
                            <span class="material-symbols-outlined" style="font-size:15px;">edit</span>
                        </button>
                        ${gpsActionBtns}
                        <button type="button" onclick="hapusTripDariAuditAdmin(${tr.id})" title="Hapus baris trip ini"
                            style="background:#fef2f2; color:#dc2626; border:1px solid #fecaca; width:28px; height:28px; border-radius:6px; cursor:pointer; display:inline-flex; align-items:center; justify-content:center;">
                            <span class="material-symbols-outlined" style="font-size:15px;">delete</span>
                        </button>
                        ${overrideBtn}
                    </div>
                </td>
            </tr>
        `;
    }).join('');
}

// ====================================================================
// 7A-2. RIWAYAT TRANSPARANSI KRU + SANGGAHAN (PORTAL KRU & ADMIN)
// ====================================================================
function getTripSanggahanList(tr) {
    let manifest = parseManifestSafe(tr);
    let arr = manifest[0]?._sanggahan;
    return Array.isArray(arr) ? arr : [];
}

function formatAksiSanggahanLabel(aksi) {
    if (aksi === 'GABUNG_ANTAR') return 'Minta Masuk (Ikut Antar + Rit)';
    if (aksi === 'GABUNG_MUAT') return 'Minta Masuk (Bantu Muat Saja)';
    if (aksi === 'KELUAR') return 'Minta Dikeluarkan dari Daftar Kru';
    if (aksi === 'UBAH_MODE') return 'Ubah Status (Ikut Antar ↔ Muat Saja)';
    return 'Sanggahan Kru';
}

function isTripEligibleSanggahan(tr) {
    if (!tr || !tr.tanggal) return false;
    if (tr.status_trip !== 'SELESAI') return false;
    let dTrip = new Date(tr.tanggal + 'T00:00:00').getTime();
    if (isNaN(dTrip)) return false;
    let diffDays = (Date.now() - dTrip) / 86400000;
    return diffDays <= 7.99;
}

function renderAdminSanggahanPendingBox(allTrips, userDict) {
    let box = document.getElementById('admin-sanggahan-pending-box');
    let badgeSub = document.getElementById('badge-subtab-sanggahan');
    let pendingItems = [];
    (Array.isArray(allTrips) ? allTrips : []).forEach(tr => {
        let sgs = getTripSanggahanList(tr);
        sgs.forEach(sg => {
            if (sg && sg.status === 'MENUNGGU') {
                pendingItems.push({ tr, sg });
            }
        });
    });

    if (badgeSub) {
        if (pendingItems.length > 0) {
            badgeSub.innerText = String(pendingItems.length);
            badgeSub.classList.remove('hidden');
        } else {
            badgeSub.classList.add('hidden');
        }
    }

    if (!box) return;
    if (pendingItems.length === 0) {
        box.classList.add('hidden');
        box.innerHTML = '';
        return;
    }

    let nf = new Intl.NumberFormat('id-ID');
    box.classList.remove('hidden');
    box.innerHTML = `
        <div style="font-size:12.5px; font-weight:800; color:#92400e; display:flex; align-items:center; gap:6px; margin-bottom:8px;">
            <span class="material-symbols-outlined" style="font-size:18px; color:#d97706;">gavel</span>
            Sanggahan Kru Menunggu Persetujuan (${pendingItems.length})
        </div>
        ${pendingItems.map(({ tr, sg }) => {
            let manifest = parseManifestSafe(tr);
            let relText = [...new Set(manifest.map(m => m.relasi).filter(Boolean))].join(' + ') || tr.catatan || 'Konsumen';
            let kruNow = getTripKruIds(tr).map(id => userDict[id] || `Kru #${id}`).join(', ') || 'Belum ada';
            return `
                <div style="background:#ffffff; border:1px solid #fde68a; border-radius:9px; padding:10px 12px; margin-bottom:7px; display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap; font-size:11px;">
                    <div style="flex:1; min-width:220px;">
                        <div style="font-weight:800; color:#0f172a;">
                            ${sg.pengaju_nama} <span style="background:#fef3c7; color:#b45309; padding:1px 6px; border-radius:4px; font-size:9.5px; margin-left:4px;">${formatAksiSanggahanLabel(sg.aksi)}</span>
                        </div>
                        <div style="color:#334155; margin-top:2px;">
                            Order: <b>${relText}</b> (${nf.format(parseFloat(tr.total_kg) || 0)} Kg · ${formatArmadaShortLabel(tr.armada)} · ${tr.tanggal})
                        </div>
                        <div style="color:#64748b; font-size:10px; margin-top:2px;">
                            Kru tercatat saat ini: <b>${kruNow}</b>${sg.catatan ? ` · Catatan: <i>"${sg.catatan}"</i>` : ''}
                        </div>
                    </div>
                    <div style="display:flex; gap:6px; flex-shrink:0;">
                        <button type="button" onclick="prosesSanggahanKru(${tr.id}, '${sg.id}', 'DISETUJUI', true)"
                            style="background:#16a34a; color:#fff; border:none; border-radius:7px; padding:6px 10px; font-size:11px; font-weight:800; cursor:pointer; display:inline-flex; align-items:center; gap:4px;">
                            <span class="material-symbols-outlined" style="font-size:14px;">check_circle</span> Setujui &amp; Update
                        </button>
                        <button type="button" onclick="prosesSanggahanKru(${tr.id}, '${sg.id}', 'DITOLAK', true)"
                            style="background:#fee2e2; color:#b91c1c; border:1px solid #fecaca; border-radius:7px; padding:6px 10px; font-size:11px; font-weight:800; cursor:pointer;">
                            Tolak
                        </button>
                    </div>
                </div>
            `;
        }).join('')}
    `;
}

window._riwayatKruState = {
    periode: '7d', // 'today' | '7d' | 'month'
    scope: 'all',  // 'all' | 'mine' | 'sanggahan'
    searchQuery: '',
    debounceTimer: null,
    trips: [],
    lastFetchKey: ''
};

function setRiwayatKruPeriode(per) {
    window._riwayatKruState.periode = per;
    ['today', '7d', 'month'].forEach(p => {
        let b = document.getElementById(`btn-riw-per-${p}`);
        if (!b) return;
        let act = (p === per);
        b.style.background = act ? '#2563eb' : 'transparent';
        b.style.color = act ? '#ffffff' : '#64748b';
    });
    loadRiwayatTransparansiKru(true);
}
window.setRiwayatKruPeriode = setRiwayatKruPeriode;

function setRiwayatKruScope(sc) {
    window._riwayatKruState.scope = sc;
    let mapBtn = { all: 'btn-riw-scope-all', mine: 'btn-riw-scope-mine', sanggahan: 'btn-riw-scope-sanggah' };
    Object.keys(mapBtn).forEach(k => {
        let b = document.getElementById(mapBtn[k]);
        if (!b) return;
        let act = (k === sc);
        b.style.background = act ? '#15803d' : 'transparent';
        b.style.color = act ? '#ffffff' : '#64748b';
    });
    renderRiwayatTransparansiKru();
}
window.setRiwayatKruScope = setRiwayatKruScope;

function onSearchRiwayatKruInput(val) {
    let btnClr = document.getElementById('btn-clear-search-riwayat-kru');
    if (btnClr) btnClr.classList.toggle('hidden', !String(val || '').trim());
    if (window._riwayatKruState.debounceTimer) clearTimeout(window._riwayatKruState.debounceTimer);
    window._riwayatKruState.debounceTimer = setTimeout(() => {
        window._riwayatKruState.searchQuery = String(val || '').trim();
        renderRiwayatTransparansiKru();
    }, 300);
}
window.onSearchRiwayatKruInput = onSearchRiwayatKruInput;

function clearSearchRiwayatKru() {
    let inp = document.getElementById('input-search-riwayat-kru');
    if (inp) inp.value = '';
    let btnClr = document.getElementById('btn-clear-search-riwayat-kru');
    if (btnClr) btnClr.classList.add('hidden');
    window._riwayatKruState.searchQuery = '';
    renderRiwayatTransparansiKru();
}
window.clearSearchRiwayatKru = clearSearchRiwayatKru;

async function loadRiwayatTransparansiKru(force = false) {
    let container = document.getElementById('driver-riwayat-transparansi-list');
    if (!container) return;

    let per = window._riwayatKruState.periode || '7d';
    let now = new Date();
    let endDate = now.toISOString().split('T')[0];
    let startDate = endDate;
    if (per === '7d') {
        let d7 = new Date(now.getTime() - 6 * 86400000);
        startDate = d7.toISOString().split('T')[0];
    } else if (per === 'month') {
        startDate = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
    }
    if (startDate < CUTOFF_SHARING_KRU_DATE) startDate = CUTOFF_SHARING_KRU_DATE;

    let fetchKey = `${startDate}_${endDate}`;
    if (!force && window._riwayatKruState.lastFetchKey === fetchKey && window._riwayatKruState.trips.length > 0) {
        renderRiwayatTransparansiKru();
        return;
    }

    container.innerHTML = `<div style="text-align:center; padding:26px; color:#64748b; font-size:12px;">Memuat riwayat orderan...</div>`;
    try {
        if (!window.tripState?.cachedUsers || window.tripState.cachedUsers.length === 0) {
            await loadMasterDataTrip();
        }
        let rows = await fetchTripsByDateRange(startDate, endDate);
        let cleaned = (Array.isArray(rows) ? rows : []).filter(tr => {
            if (!tr || tr.armada === KLAIM_KRU_ARMADA_SENTINEL) return false;
            if (tr.status_trip !== 'SELESAI' && tr.status_trip !== 'BERANGKAT') return false;
            let meta = getTripMetaInfo(tr);
            let isMandiri = (tr.armada === 'Ambil Mandiri' || String(tr.armada || '').toLowerCase().includes('ambil'));
            if (isMandiri && (meta.cabang === 'SPN' || meta.cabang === 'RPH')) return false;
            return true;
        });
        window._riwayatKruState.trips = cleaned;
        window._riwayatKruState.lastFetchKey = fetchKey;
        renderRiwayatTransparansiKru();
    } catch (e) {
        container.innerHTML = `<div style="text-align:center; padding:20px; color:#dc2626; font-size:12px;">Gagal memuat riwayat: ${e.message}</div>`;
    }
}
window.loadRiwayatTransparansiKru = loadRiwayatTransparansiKru;

function renderRiwayatTransparansiKru() {
    let container = document.getElementById('driver-riwayat-transparansi-list');
    if (!container) return;

    let meUser = (window.tripState?.cachedUsers || []).find(u => u.nama === activeUser) || {};
    let myId = Number(meUser.id || 0);
    let userDict = {};
    (window.tripState?.cachedUsers || []).forEach(u => { userDict[u.id] = u.nama; });
    let nf = new Intl.NumberFormat('id-ID');

    let allTrips = window._riwayatKruState.trips || [];
    let scope = window._riwayatKruState.scope || 'all';
    let q = String(window._riwayatKruState.searchQuery || '').toLowerCase().trim();

    let list = allTrips.filter(tr => {
        let kruIds = getTripKruIds(tr);
        let sgs = getTripSanggahanList(tr);
        if (scope === 'mine' && !kruIds.includes(myId)) return false;
        if (scope === 'sanggahan' && sgs.length === 0) return false;
        if (q) {
            let meta = getTripMetaInfo(tr);
            let manifest = parseManifestSafe(tr);
            let relText = [...new Set(manifest.map(m => m.relasi).filter(Boolean))].join(' ') || tr.catatan || '';
            let pakanTxt = manifest.map(m => m.pakan || '').join(' ');
            let kruTxt = kruIds.map(id => userDict[id] || '').join(' ');
            let hay = `${tr.tanggal || ''} ${meta.cabang || ''} ${formatArmadaShortLabel(tr.armada)} ${relText} ${pakanTxt} ${kruTxt}`.toLowerCase();
            if (!hay.includes(q)) return false;
        }
        return true;
    });

    if (list.length === 0) {
        container.innerHTML = `<div style="background:#fff; border:1px solid #e2e8f0; border-radius:12px; padding:26px 16px; text-align:center; color:#94a3b8; font-size:12px;">Tidak ada data riwayat yang sesuai filter.</div>`;
        return;
    }

    container.innerHTML = list.map(tr => {
        let meta = getTripMetaInfo(tr);
        let manifest = parseManifestSafe(tr);
        let relText = [...new Set(manifest.map(m => m.relasi).filter(Boolean))].join(' + ') || tr.catatan || 'Konsumen';
        let pakanStr = formatPakanSummaryClean(manifest);
        let kg = parseFloat(tr.total_kg) || 0;
        let kruSplit = getTripKruSplit(tr);
        let kruIds = kruSplit.allIds;
        let muatSajaSet = new Set(kruSplit.muatSajaIds);
        let isMandiri = (tr.armada === 'Ambil Mandiri' || String(tr.armada || '').toLowerCase().includes('ambil'));
        let isMine = myId > 0 && kruIds.includes(myId);

        let tarif = (meta.isMutasi || meta.isBongkarMasuk) ? 0 : getTarifSharingKruPerKg(tr.tanggal);
        let poolRp = (meta.tanpaKru || meta.isMutasi || meta.isBongkarMasuk) ? 0 : Math.round(kg * tarif);
        let perOrgRp = kruIds.length > 0 ? Math.floor(poolRp / kruIds.length) : 0;
        let extraOL = meta.isBongkarMasuk ? (meta.orangLuarCount || 0) : 0;

        let kruBadges = kruIds.length > 0
            ? kruIds.map(id => {
                let nm = userDict[id] || `Kru #${id}`;
                let isMeChip = (Number(id) === myId);
                let tagMode = (!meta.isBongkarMasuk && !isMandiri && muatSajaSet.has(id)) ? ' (Muat)' : '';
                return `<span style="background:${isMeChip ? '#dcfce7' : '#f1f5f9'}; color:${isMeChip ? '#166534' : '#334155'}; border:1px solid ${isMeChip ? '#86efac' : '#e2e8f0'}; padding:2px 7px; border-radius:99px; font-size:10px; font-weight:700;">${nm}${tagMode}</span>`;
            }).join('') + (extraOL > 0 ? `<span style="background:#f0fdfa; color:#0f766e; border:1px solid #99f6e4; padding:2px 7px; border-radius:99px; font-size:10px; font-weight:700;">+${extraOL} luar</span>` : '')
            : `<span style="font-size:10.5px; color:#94a3b8;">${meta.tanpaKru ? 'Tanpa Kru (Rp 0)' : 'Belum ada kru'}</span>`;

        let komisiBadge = meta.isBongkarMasuk
            ? `<span style="background:#ccfbf1; color:#0f766e; font-size:10px; font-weight:800; padding:2px 7px; border-radius:6px;">Bongkar (Cair Tunai)</span>`
            : (meta.isMutasi
                ? `<span style="background:#f3e8ff; color:#7e22ce; font-size:10px; font-weight:800; padding:2px 7px; border-radius:6px;">Mutasi (Rp 0)</span>`
                : `<span style="background:#dcfce7; color:#15803d; font-size:10px; font-weight:800; padding:2px 7px; border-radius:6px;">${kruIds.length > 0 ? `+Rp ${nf.format(perOrgRp)}/org` : 'Rp 0'}</span>`);

        let sgs = getTripSanggahanList(tr);
        let myPendingSg = sgs.find(s => Number(s.pengaju_id) === myId && s.status === 'MENUNGGU');
        let canSanggah = isTripEligibleSanggahan(tr) && myId > 0 && !myPendingSg;

        let sanggahanHtml = sgs.map(sg => {
            let stBg = sg.status === 'DISETUJUI' ? '#dcfce7' : (sg.status === 'DITOLAK' ? '#fee2e2' : '#fef3c7');
            let stCol = sg.status === 'DISETUJUI' ? '#166534' : (sg.status === 'DITOLAK' ? '#b91c1c' : '#92400e');
            let canApproveThis = (sg.status === 'MENUNGGU') && myId > 0 && (Number(sg.pengaju_id) !== myId) && isMine;
            return `
                <div style="margin-top:6px; background:${stBg}; border-radius:8px; padding:7px 9px; font-size:10.5px; color:${stCol};">
                    <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; flex-wrap:wrap;">
                        <span><b>Sanggahan ${sg.pengaju_nama}:</b> ${formatAksiSanggahanLabel(sg.aksi)}</span>
                        <span style="font-size:9.5px; font-weight:800; text-transform:uppercase;">${sg.status}</span>
                    </div>
                    ${sg.catatan ? `<div style="margin-top:2px; font-style:italic;">"${sg.catatan}"</div>` : ''}
                    ${sg.diproses_oleh ? `<div style="margin-top:2px; font-size:9.5px;">Oleh: <b>${sg.diproses_oleh}</b>${sg.alasan_tolak ? ` (${sg.alasan_tolak})` : ''}</div>` : ''}
                    ${canApproveThis ? `
                        <div style="display:flex; gap:6px; margin-top:6px;">
                            <button type="button" onclick="prosesSanggahanKru(${tr.id}, '${sg.id}', 'DISETUJUI', false)"
                                style="flex:1; background:#16a34a; color:#fff; border:none; border-radius:6px; padding:5px 8px; font-size:10.5px; font-weight:800; cursor:pointer;">Setujui</button>
                            <button type="button" onclick="prosesSanggahanKru(${tr.id}, '${sg.id}', 'DITOLAK', false)"
                                style="flex:1; background:#fff; color:#dc2626; border:1px solid #fecaca; border-radius:6px; padding:5px 8px; font-size:10.5px; font-weight:800; cursor:pointer;">Tolak</button>
                        </div>
                    ` : ''}
                </div>
            `;
        }).join('');

        let jamStr = (tr.waktu_berangkat || tr.waktu_selesai)
            ? `${formatJamWibSafe(tr.waktu_berangkat)} → ${formatJamWibSafe(tr.waktu_selesai)}`
            : '';

        let cardStyle = isMine
            ? 'background:#f0fdf4; border:2px solid #16a34a; border-left:5px solid #15803d; box-shadow:0 2px 7px rgba(22,163,74,0.14);'
            : 'background:#ffffff; border:1px solid #e2e8f0; box-shadow:0 1px 3px rgba(15,23,42,0.03);';
        let minePill = isMine
            ? `<span style="background:#16a34a; color:#ffffff; font-size:9.5px; font-weight:800; padding:2px 7px; border-radius:6px; display:inline-flex; align-items:center; gap:2px;"><span class="material-symbols-outlined" style="font-size:11px;">check_circle</span>Anda Ikut</span>`
            : '';

        return `
            <div style="${cardStyle} border-radius:12px; padding:11px 13px; margin-bottom:9px;">
                <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:6px; flex-wrap:wrap;">
                    <div>
                        <div style="font-size:12.5px; font-weight:800; color:#0f172a;">${relText} <span style="color:#15803d;">(${nf.format(kg)} Kg)</span></div>
                        <div style="font-size:10px; color:#64748b; margin-top:2px;">${tr.tanggal}${jamStr ? ` · ${jamStr}` : ''} · ${formatArmadaShortLabel(tr.armada)} · Gudang ${meta.cabang || 'PM'}</div>
                    </div>
                    <div style="display:flex; align-items:center; gap:4px; flex-wrap:wrap; justify-content:flex-end;">
                        ${minePill}
                        ${komisiBadge}
                    </div>
                </div>
                ${pakanStr ? `<div style="font-size:10.5px; color:#475569; margin-top:5px;">${pakanStr}</div>` : ''}
                <div style="display:flex; flex-wrap:wrap; gap:4px; margin-top:7px; align-items:center;">
                    ${kruBadges}
                </div>
                <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; margin-top:7px; padding-top:6px; border-top:1px dashed #e2e8f0; flex-wrap:wrap;">
                    <span style="font-size:10px; color:#64748b;">${meta.kruSetBy ? `Dicatat oleh: <b>${meta.kruSetBy}</b>` : ''}</span>
                    ${canSanggah ? `
                        <button type="button" class="btn-sanggah-riwayat-kru" onclick="bukaModalSanggahanKru(${tr.id})"
                            style="background:#fffbeb; color:#b45309; border:1px solid #fcd34d; border-radius:7px; padding:4px 9px; font-size:10.5px; font-weight:800; cursor:pointer; display:inline-flex; align-items:center; gap:4px;">
                            <span class="material-symbols-outlined" style="font-size:13px;">gavel</span> Ajukan Sanggahan
                        </button>
                    ` : ''}
                </div>
                ${sanggahanHtml}
            </div>
        `;
    }).join('');
}
window.renderRiwayatTransparansiKru = renderRiwayatTransparansiKru;

function tutupModalSanggahanKru() {
    document.getElementById('modal-sanggahan-kru')?.classList.add('hidden');
}
window.tutupModalSanggahanKru = tutupModalSanggahanKru;

function bukaModalSanggahanKru(tripId) {
    let tr = (window._riwayatKruState.trips || []).find(t => String(t.id) === String(tripId));
    if (!tr) return alert("Data orderan tidak ditemukan.");
    if (!isTripEligibleSanggahan(tr)) return alert("Batas waktu sanggahan adalah maksimal 7 hari terakhir.");

    let meUser = (window.tripState?.cachedUsers || []).find(u => u.nama === activeUser);
    if (!meUser) return alert("Akun kru tidak ditemukan.");

    let meta = getTripMetaInfo(tr);
    let manifest = parseManifestSafe(tr);
    let relText = [...new Set(manifest.map(m => m.relasi).filter(Boolean))].join(' + ') || tr.catatan || 'Konsumen';
    let kruSplit = getTripKruSplit(tr);
    let isInTrip = kruSplit.allIds.includes(Number(meUser.id));
    let isMandiri = (tr.armada === 'Ambil Mandiri' || String(tr.armada || '').toLowerCase().includes('ambil'));
    let isDelivery = !meta.isBongkarMasuk && !isMandiri;

    document.getElementById('sanggahan_trip_id').value = tr.id;
    document.getElementById('input-catatan-sanggahan-kru').value = '';
    document.getElementById('modal-sanggahan-info').innerHTML =
        `<b>${relText}</b> (${new Intl.NumberFormat('id-ID').format(parseFloat(tr.total_kg) || 0)} Kg)<br>` +
        `${tr.tanggal} · ${formatArmadaShortLabel(tr.armada)} · Gudang ${meta.cabang || 'PM'}`;

    let optsHtml = '';
    if (!isInTrip) {
        let defAntar = isDelivery && isRoleDefaultIkutAntar(meUser.role);
        if (isDelivery) {
            optsHtml += `
                <label style="display:flex; align-items:flex-start; gap:8px; border:1px solid #cbd5e1; border-radius:8px; padding:8px 10px; cursor:pointer; font-size:11.5px;">
                    <input type="radio" name="aksi_sanggahan_kru" value="GABUNG_ANTAR" ${defAntar ? 'checked' : ''} style="margin-top:2px; accent-color:#d97706;">
                    <span><b>Saya ikut muat &amp; mengantar</b><br><small style="color:#64748b;">Masuk pembagian insentif + hitungan Rit</small></span>
                </label>
            `;
        }
        optsHtml += `
            <label style="display:flex; align-items:flex-start; gap:8px; border:1px solid #cbd5e1; border-radius:8px; padding:8px 10px; cursor:pointer; font-size:11.5px;">
                <input type="radio" name="aksi_sanggahan_kru" value="GABUNG_MUAT" ${!defAntar ? 'checked' : ''} style="margin-top:2px; accent-color:#d97706;">
                <span><b>Saya ikut bantu ${meta.isBongkarMasuk ? 'bongkar' : 'muat di gudang saja'}</b><br><small style="color:#64748b;">Masuk pembagian insentif/tonase, tanpa hitungan Rit</small></span>
            </label>
        `;
    } else {
        optsHtml += `
            <label style="display:flex; align-items:flex-start; gap:8px; border:1px solid #fecaca; background:#fef2f2; border-radius:8px; padding:8px 10px; cursor:pointer; font-size:11.5px;">
                <input type="radio" name="aksi_sanggahan_kru" value="KELUAR" checked style="margin-top:2px; accent-color:#dc2626;">
                <span><b style="color:#b91c1c;">Saya tidak ikut — keluarkan nama saya</b><br><small style="color:#64748b;">Menghapus nama saya dari pembagian orderan ini</small></span>
            </label>
        `;
        if (isDelivery) {
            let curIsMuat = kruSplit.muatSajaIds.includes(Number(meUser.id));
            optsHtml += `
                <label style="display:flex; align-items:flex-start; gap:8px; border:1px solid #cbd5e1; border-radius:8px; padding:8px 10px; cursor:pointer; font-size:11.5px;">
                    <input type="radio" name="aksi_sanggahan_kru" value="UBAH_MODE" style="margin-top:2px; accent-color:#d97706;">
                    <span><b>Ubah peran saya jadi ${curIsMuat ? 'Ikut Antar (+Rit)' : 'Muat Saja (Tanpa Rit)'}</b><br><small style="color:#64748b;">Insentif tetap sama, hanya menyesuaikan hitungan Rit</small></span>
                </label>
            `;
        }
    }

    document.getElementById('modal-sanggahan-options').innerHTML = optsHtml;
    document.getElementById('modal-sanggahan-kru').classList.remove('hidden');
}
window.bukaModalSanggahanKru = bukaModalSanggahanKru;

async function simpanSanggahanKru() {
    let tripId = document.getElementById('sanggahan_trip_id')?.value;
    let aksiEl = document.querySelector('input[name="aksi_sanggahan_kru"]:checked');
    let catatan = String(document.getElementById('input-catatan-sanggahan-kru')?.value || '').trim();
    if (!tripId || !aksiEl) return alert("Pilih jenis sanggahan terlebih dahulu.");

    let meUser = (window.tripState?.cachedUsers || []).find(u => u.nama === activeUser);
    if (!meUser) return alert("Akun tidak ditemukan.");

    let btn = document.getElementById('btn-submit-sanggahan-kru');
    let origTxt = btn ? btn.innerText : '';
    if (btn) { btn.disabled = true; btn.innerText = 'Mengirim...'; }

    try {
        let headersGet = { 'apikey': SUPA_ANON_KEY, 'Authorization': `Bearer ${SUPA_ANON_KEY}` };
        let resGet = await fetch(`${SUPA_URL}/rest/v1/trip_pengiriman?id=eq.${encodeURIComponent(tripId)}&select=*`, { headers: headersGet });
        if (!resGet.ok) throw new Error("Gagal mengambil data orderan.");
        let rows = await resGet.json();
        let tr = rows && rows[0];
        if (!tr) throw new Error("Data orderan tidak ditemukan.");

        let manifest = parseManifestSafe(tr).map(m => ({ ...m }));
        if (manifest.length === 0) manifest = [{ relasi: tr.catatan || 'Konsumen', pakan: 'Pakan', qty: tr.total_kg || 0 }];
        let existingSgs = Array.isArray(manifest[0]._sanggahan) ? [...manifest[0]._sanggahan] : [];

        if (existingSgs.some(s => Number(s.pengaju_id) === Number(meUser.id) && s.status === 'MENUNGGU')) {
            throw new Error("Kamu sudah punya sanggahan yang masih menunggu persetujuan pada orderan ini.");
        }

        let newSg = {
            id: `SG_${Date.now()}_${meUser.id}`,
            pengaju_id: Number(meUser.id),
            pengaju_nama: meUser.nama,
            pengaju_role: meUser.role || 'kru',
            aksi: aksiEl.value,
            catatan: catatan,
            status: 'MENUNGGU',
            dibuat_pada: new Date().toISOString()
        };
        existingSgs.push(newSg);
        manifest[0]._sanggahan = existingSgs;

        let resPatch = await fetch(`${SUPA_URL}/rest/v1/trip_pengiriman?id=eq.${encodeURIComponent(tripId)}`, {
            method: 'PATCH',
            headers: getSupaWriteHeaders('minimal'),
            body: JSON.stringify({ manifest_items: manifest })
        });
        if (!resPatch.ok) throw new Error("Gagal mengirim sanggahan ke database.");

        // Kirim Push Notification ke Admin Pusat DAN ke kru yang tercatat di orderan ini
        if (typeof window.kirimPushNotifCBL === 'function') {
            let relText = [...new Set(manifest.map(m => m.relasi).filter(Boolean))].join(' + ') || tr.catatan || 'Konsumen';
            let recordedKruIds = getTripKruIds(tr).filter(id => Number(id) !== Number(meUser.id));
            window.kirimPushNotifCBL({
                targetRoles: ['admin'],
                targetUserIds: recordedKruIds,
                excludeUserId: Number(meUser.id),
                title: `Sanggahan Kru: ${meUser.nama}`,
                body: `${formatAksiSanggahanLabel(newSg.aksi)} pada ${relText} (${tr.tanggal})${catatan ? ' · "' + catatan + '"' : ''}`,
                tag: `sanggahan-${tripId}`
            });
        }

        tutupModalSanggahanKru();
        await loadRiwayatTransparansiKru(true);
        alert("Sanggahan berhasil dikirim! Admin Pusat & kru tercatat telah diberi notifikasi untuk memverifikasi.");
    } catch (e) {
        alert(e.message);
    } finally {
        if (btn) { btn.disabled = false; btn.innerText = origTxt; }
    }
}
window.simpanSanggahanKru = simpanSanggahanKru;

async function prosesSanggahanKru(tripId, sanggahanId, keputusan, isFromAdmin = false) {
    let meUser = (window.tripState?.cachedUsers || []).find(u => u.nama === activeUser);
    let isAdminUser = String((typeof currentRole !== 'undefined' ? currentRole : '') || '').toLowerCase() === 'admin';

    let alasanTolak = '';
    if (keputusan === 'DITOLAK') {
        alasanTolak = prompt("Alasan penolakan (opsional):", "") || "";
    } else if (!confirm("Setujui sanggahan ini? Daftar kru & pembagian insentif pada orderan ini akan otomatis diperbarui.")) {
        return;
    }

    try {
        let headersGet = { 'apikey': SUPA_ANON_KEY, 'Authorization': `Bearer ${SUPA_ANON_KEY}` };
        let resGet = await fetch(`${SUPA_URL}/rest/v1/trip_pengiriman?id=eq.${encodeURIComponent(tripId)}&select=*`, { headers: headersGet });
        if (!resGet.ok) throw new Error("Gagal mengambil data orderan.");
        let rows = await resGet.json();
        let tr = rows && rows[0];
        if (!tr) throw new Error("Data orderan tidak ditemukan.");

        let manifest = parseManifestSafe(tr).map(m => ({ ...m }));
        let sgs = Array.isArray(manifest[0]?._sanggahan) ? manifest[0]._sanggahan.map(s => ({ ...s })) : [];
        let sg = sgs.find(s => String(s.id) === String(sanggahanId));
        if (!sg) throw new Error("Data sanggahan tidak ditemukan.");
        if (sg.status !== 'MENUNGGU') throw new Error("Sanggahan ini sudah diproses sebelumnya.");

        let splitNow = getTripKruSplit(tr);
        let isRecordedKru = meUser && splitNow.allIds.includes(Number(meUser.id)) && Number(meUser.id) !== Number(sg.pengaju_id);
        if (!isAdminUser && !isRecordedKru) {
            throw new Error("Hanya Admin Pusat atau kru yang tercatat pada orderan ini yang berwenang memproses sanggahan.");
        }

        let nowIso = new Date().toISOString();
        let pemroses = activeUser || (isAdminUser ? 'Admin' : 'Kru');
        sg.status = keputusan;
        sg.diproses_oleh = pemroses;
        sg.diproses_pada = nowIso;
        if (keputusan === 'DITOLAK' && alasanTolak) sg.alasan_tolak = alasanTolak;

        let newAntar = [...splitNow.antarIds];
        let newMuat = [...splitNow.muatSajaIds];
        let pengajuId = Number(sg.pengaju_id);

        if (keputusan === 'DISETUJUI') {
            if (sg.aksi === 'GABUNG_ANTAR') {
                newMuat = newMuat.filter(id => id !== pengajuId);
                if (!newAntar.includes(pengajuId)) newAntar.push(pengajuId);
            } else if (sg.aksi === 'GABUNG_MUAT') {
                newAntar = newAntar.filter(id => id !== pengajuId);
                if (!newMuat.includes(pengajuId)) newMuat.push(pengajuId);
            } else if (sg.aksi === 'KELUAR') {
                newAntar = newAntar.filter(id => id !== pengajuId);
                newMuat = newMuat.filter(id => id !== pengajuId);
            } else if (sg.aksi === 'UBAH_MODE') {
                if (newMuat.includes(pengajuId)) {
                    newMuat = newMuat.filter(id => id !== pengajuId);
                    if (!newAntar.includes(pengajuId)) newAntar.push(pengajuId);
                } else {
                    newAntar = newAntar.filter(id => id !== pengajuId);
                    if (!newMuat.includes(pengajuId)) newMuat.push(pengajuId);
                }
            }
        }

        let newAllIds = [...new Set([...newAntar, ...newMuat])];
        let updatedManifest = manifest;
        if (keputusan === 'DISETUJUI') {
            updatedManifest = applyKruMetaToManifest(manifest, newAllIds, pemroses, nowIso, {
                cabang: getTripMetaInfo(tr).cabang,
                _tanpa_kru: (newAllIds.length === 0)
            });
        }
        updatedManifest[0]._sanggahan = sgs;

        let patchBody = { manifest_items: updatedManifest };
        if (keputusan === 'DISETUJUI') {
            patchBody.kru_antar_ids = newAntar;
            patchBody.kru_muat_saja_ids = newMuat;
            patchBody.sopir_user_id = newAntar[0] || newAllIds[0] || null;
            patchBody.kernek_1_user_id = newAntar[1] || newAllIds[1] || null;
            patchBody.kernek_2_user_id = newAntar[2] || newAllIds[2] || null;
        }

        let resPatch = await fetch(`${SUPA_URL}/rest/v1/trip_pengiriman?id=eq.${encodeURIComponent(tripId)}`, {
            method: 'PATCH',
            headers: getSupaWriteHeaders('minimal'),
            body: JSON.stringify(patchBody)
        });
        if (!resPatch.ok) throw new Error("Gagal menyimpan keputusan sanggahan.");

        // Kirim Push Notif balik ke pengaju sanggahan
        if (typeof window.kirimPushNotifCBL === 'function' && pengajuId > 0) {
            let relText = [...new Set(manifest.map(m => m.relasi).filter(Boolean))].join(' + ') || tr.catatan || 'Konsumen';
            window.kirimPushNotifCBL({
                targetUserIds: [pengajuId],
                title: `Sanggahan ${keputusan === 'DISETUJUI' ? 'Disetujui' : 'Ditolak'}`,
                body: `Order ${relText} (${tr.tanggal}) diproses oleh ${pemroses}${alasanTolak ? ' · ' + alasanTolak : ''}`,
                tag: `sanggahan-res-${tripId}`
            });
        }

        if (isFromAdmin || isAdminUser) {
            await renderRekapPayrollAdmin();
        } else {
            await loadRiwayatTransparansiKru(true);
            await loadDompetDriver();
        }
        alert(`Sanggahan ${sg.pengaju_nama} berhasil ${keputusan === 'DISETUJUI' ? 'disetujui & daftar kru diperbarui' : 'ditolak'}.`);
    } catch (e) {
        alert(e.message);
    }
}
window.prosesSanggahanKru = prosesSanggahanKru;

