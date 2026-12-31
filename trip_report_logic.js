// ====================================================================
// RAPOR KINERJA & BIAYA PENGIRIMAN ARMADA CBL (EXECUTIVE REPORT)
// ====================================================================

window._raporSettings = window._raporSettings || {
    showPendapatan: true,
    printPendapatan: false
};

function toggleRaporSetting(key, val) {
    window._raporSettings[key] = val;
    renderRaporArmadaView();
}

function getFleetReportMetrics(targetArmada, allTrips, allExpenses, ongkirRows) {
    let trips = (allTrips || []).filter(t => {
        let arm = (t.armada || '').toUpperCase();
        if (targetArmada === 'D 8707 UE') return arm.includes('8707') || arm.includes('8070');
        if (targetArmada === 'D 8142 UK') return arm.includes('8142');
        if (targetArmada === 'D 8749 UA') return arm.includes('8749') || arm.includes('TRUK');
        return false;
    });

    let tripIdSet = new Set(trips.map(t => t.id));
    let tripRelasiDates = new Set();
    trips.forEach(t => {
        let rList = (t.manifest_items || []).map(m => (m.relasi || '').trim().toLowerCase()).filter(Boolean);
        if (rList.length === 0 && t.catatan) {
            let cleanCat = t.catatan.replace(/\[.*?\]/g, '').replace(/Rit\s*\d+/gi, '').replace(/D\s*\d+\s*[A-Z]+/gi, '').trim().toLowerCase();
            if (cleanCat) rList.push(cleanCat);
        }
        rList.forEach(r => {
            if (r) tripRelasiDates.add(`${t.tanggal}__${r}`);
        });
    });

    // Cek apakah relasi tersebut ada di armada lain pada tanggal yang sama
    let otherTripsRelasiDates = new Set();
    (allTrips || []).filter(t => !tripIdSet.has(t.id)).forEach(t => {
        let rList = (t.manifest_items || []).map(m => (m.relasi || '').trim().toLowerCase()).filter(Boolean);
        if (rList.length === 0 && t.catatan) {
            let cleanCat = t.catatan.replace(/\[.*?\]/g, '').replace(/Rit\s*\d+/gi, '').replace(/D\s*\d+\s*[A-Z]+/gi, '').trim().toLowerCase();
            if (cleanCat) rList.push(cleanCat);
        }
        rList.forEach(r => {
            if (r) otherTripsRelasiDates.add(`${t.tanggal}__${r}`);
        });
    });

    let expenses = (allExpenses || []).filter(item => {
        let str = `${item.armada || ''} ${item.relasi || ''} ${item.keterangan || ''}`.toUpperCase();
        if (targetArmada === 'D 8707 UE') return str.includes('8707') || str.includes('8070');
        if (targetArmada === 'D 8142 UK') return str.includes('8142');
        if (targetArmada === 'D 8749 UA') return str.includes('8749') || str.includes('TRUK');
        return false;
    });

    let totalRit = trips.length;
    let totalTitik = trips.reduce((sum, t) => sum + ((typeof getTripJumlahTitik === 'function') ? getTripJumlahTitik(t) : (parseInt(t.jumlah_titik) || 1)), 0);
    let totalKg = trips.reduce((sum, t) => sum + (parseFloat(t.total_kg) || 0), 0);
    let totalKm = trips.reduce((sum, t) => sum + (parseFloat(t.jarak_tempuh_km) || 0), 0);
    let avgKgPerRit = totalRit > 0 ? Math.round(totalKg / totalRit) : 0;

    let bbm = 0, servis = 0, ban = 0, cuci = 0, lainnya = 0, inboundHpp = 0;
    expenses.forEach(item => {
        let nom = parseFloat(item.nominal) || 0;
        let text = `${item.kategori || ''} ${item.keterangan || ''}`.toLowerCase();

        // ⚡ Solar pengambilan pakan masuk (SJM / KF / Tebon / Inbound) masuk komponen HPP gudang,
        // BUKAN beban pengantaran ekspedisi konsumen agar rapor armada pengantaran tidak bengkak!
        let isInboundHpp = (item.kategori || '').toLowerCase().includes('ekspedisi') ||
            text.includes('ambil sjm') ||
            text.includes('ambil kf') ||
            text.includes('tebon') ||
            text.includes('sjm cimaung') ||
            text.includes('ambil kfzs');
        if (isInboundHpp) {
            inboundHpp += nom;
            return;
        }

        let expType = classifyArmadaExpense(item);
        if (expType === 'bbm') bbm += nom;
        else if (expType === 'servis') servis += nom;
        else if (expType === 'ban') ban += nom;
        else if (expType === 'cuci') cuci += nom;
        else lainnya += nom;
    });

    let totalBiaya = bbm + servis + ban + cuci + lainnya;
    let costPerKg = totalKg > 0 ? (totalBiaya / totalKg) : 0;
    let costPerKm = totalKm > 0 ? (totalBiaya / totalKm) : 0;

    // Hitung Pendapatan Ongkir yang diperoleh armada ini via getTripPendapatanOngkir (Formula 2)
    let pendapatanOngkir = 0;
    trips.forEach(tr => {
        let pInfo = getTripPendapatanOngkir(tr, allTrips, ongkirRows);
        pendapatanOngkir += (pInfo.nominal || 0);
    });

    let marginLogistik = pendapatanOngkir - totalBiaya;

    return {
        totalRit,
        totalTitik,
        totalKg,
        totalKm,
        avgKgPerRit,
        bbm,
        isSolarTrukAuto: false,
        servis,
        ban,
        cuci,
        lainnya,
        totalBiaya,
        costPerKg,
        costPerKm,
        pendapatanOngkir,
        marginLogistik
    };
}

function renderRaporArmadaView() {
    let container = document.getElementById('admin-rapor-armada-content');
    if (!container) return;

    let nf = new Intl.NumberFormat('id-ID');
    let allExpenses = window._cacheArmadaData?.expenses || [];
    let allTrips = window._cacheArmadaData?.trips || [];
    let ongkirRows = window._cacheArmadaData?.ongkirRows || [];
    let labelPeriode = window._cacheArmadaData?.labelPeriode || 'Periode Aktif';

    let settings = window._raporSettings || { showPendapatan: true, printPendapatan: false };

    let mHilman = getFleetReportMetrics('D 8707 UE', allTrips, allExpenses, ongkirRows);
    let mAdi = getFleetReportMetrics('D 8142 UK', allTrips, allExpenses, ongkirRows);
    let mTruk = getFleetReportMetrics('D 8749 UA', allTrips, allExpenses, ongkirRows);

    let totRit = mHilman.totalRit + mAdi.totalRit + mTruk.totalRit;
    let totTitik = mHilman.totalTitik + mAdi.totalTitik + mTruk.totalTitik;
    let totKg = mHilman.totalKg + mAdi.totalKg + mTruk.totalKg;
    let totKm = mHilman.totalKm + mAdi.totalKm + mTruk.totalKm;
    let totBbm = mHilman.bbm + mAdi.bbm + mTruk.bbm;
    let totServis = mHilman.servis + mAdi.servis + mTruk.servis;
    let totBan = mHilman.ban + mAdi.ban + mTruk.ban;
    let totCuciLain = (mHilman.cuci + mHilman.lainnya) + (mAdi.cuci + mAdi.lainnya) + (mTruk.cuci + mTruk.lainnya);
    let totBiaya = mHilman.totalBiaya + mAdi.totalBiaya + mTruk.totalBiaya;
    let totCostPerKg = totKg > 0 ? (totBiaya / totKg) : 0;
    let totCostPerKm = totKm > 0 ? (totBiaya / totKm) : 0;

    let totPendapatan = mHilman.pendapatanOngkir + mAdi.pendapatanOngkir + mTruk.pendapatanOngkir;
    let totMargin = totPendapatan - totBiaya;

    let showPendapatan = settings.showPendapatan;

    container.innerHTML = `
        <div style="background:#ffffff; border-radius:12px; border:1px solid #e2e8f0; padding:18px; box-shadow:0 1px 3px rgba(0,0,0,0.03);">
            <!-- Header Rapor -->
            <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:2px solid #f1f5f9; padding-bottom:12px; margin-bottom:14px; flex-wrap:wrap; gap:8px;">
                <div>
                    <h3 style="margin:0; font-size:16px; font-weight:800; color:#1e293b;">
                        Rapor Kinerja & Biaya Pengiriman Armada PT CBL
                    </h3>
                    <div style="font-size:12px; color:#64748b; margin-top:3px;">
                        Periode: <b style="color:#1e293b;">${labelPeriode}</b> | Evaluasi Rit, Tonase, Kilometer & Biaya Operasional
                    </div>
                </div>
                <button type="button" onclick="cetakRaporArmada()" style="background:#1e293b; color:white; border:none; padding:8px 14px; border-radius:8px; font-size:11px; font-weight:700; cursor:pointer; display:flex; align-items:center; gap:6px;">
                    Cetak Rapor
                </button>
            </div>

            <!-- Opsi Pengaturan Rapor & Tampilan -->
            <div style="display:flex; gap:16px; align-items:center; flex-wrap:wrap; background:#f8fafc; border:1px solid #e2e8f0; padding:9px 12px; border-radius:8px; margin-bottom:16px; font-size:11px; color:#334155;">
                <label style="display:inline-flex; align-items:center; gap:6px; cursor:pointer; font-weight:600;">
                    <input type="checkbox" ${settings.showPendapatan ? 'checked' : ''} onchange="toggleRaporSetting('showPendapatan', this.checked)">
                    Tampilkan Pendapatan Ongkir & Margin di Layar
                </label>
                <label style="display:inline-flex; align-items:center; gap:6px; cursor:pointer; font-weight:600;">
                    <input type="checkbox" ${settings.printPendapatan ? 'checked' : ''} onchange="toggleRaporSetting('printPendapatan', this.checked)">
                    Sertakan Pendapatan Ongkir saat Cetak PDF
                </label>
            </div>

            <!-- 3 Comparative Cards -->
            <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(260px, 1fr)); gap:14px; margin-bottom:20px;">
                <!-- KARTU 1: D 8707 UE (Hilman) -->
                <div style="background:#f8fafc; border:1px solid #cbd5e1; border-top:4px solid #2563eb; border-radius:10px; padding:14px;">
                    <div style="display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:10px;">
                        <div>
                            <span style="font-size:10px; font-weight:700; color:#2563eb; background:#eff6ff; padding:2px 6px; border-radius:4px;">PICK-UP UTAMA</span>
                            <h4 style="margin:4px 0 0 0; font-size:15px; font-weight:800; color:#1e293b;">D 8707 UE</h4>
                            <div style="font-size:11px; color:#64748b;">Suzuki Carry</div>
                        </div>
                        <span style="font-size:10px; font-weight:700; color:#475569; background:#ffffff; border:1px solid #cbd5e1; padding:3px 8px; border-radius:6px;">1.5 TON</span>
                    </div>

                    <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; margin-bottom:12px; background:#ffffff; padding:10px; border-radius:8px; border:1px solid #e2e8f0;">
                        <div>
                            <div style="font-size:10px; color:#64748b;">Total Rit</div>
                            <div style="font-size:16px; font-weight:800; color:#1e293b;">${mHilman.totalRit} <span style="font-size:10px; font-weight:600;">Rit</span></div>
                        </div>
                        <div>
                            <div style="font-size:10px; color:#64748b;">Total Muatan</div>
                            <div style="font-size:16px; font-weight:800; color:#2563eb;">${nf.format(mHilman.totalKg)} <span style="font-size:10px; font-weight:600;">Kg</span></div>
                        </div>
                        <div>
                            <div style="font-size:10px; color:#64748b;">Jarak Tempuh</div>
                            <div style="font-size:14px; font-weight:800; color:#475569;">${nf.format(mHilman.totalKm)} <span style="font-size:10px; font-weight:600;">Km</span></div>
                        </div>
                        <div>
                            <div style="font-size:10px; color:#64748b;">Rata-rata/Rit</div>
                            <div style="font-size:14px; font-weight:800; color:#475569;">${nf.format(mHilman.avgKgPerRit)} <span style="font-size:10px; font-weight:600;">Kg</span></div>
                        </div>
                    </div>

                    <div style="background:#ffffff; padding:10px; border-radius:8px; border:1px solid #e2e8f0; font-size:11px;">
                        <div style="display:flex; justify-content:space-between; margin-bottom:3px; color:#475569;">
                            <span>Bensin / BBM:</span>
                            <b>Rp ${nf.format(mHilman.bbm)}</b>
                        </div>
                        <div style="display:flex; justify-content:space-between; margin-bottom:3px; color:#475569;">
                            <span>Servis & Oli:</span>
                            <b>Rp ${nf.format(mHilman.servis)}</b>
                        </div>
                        <div style="display:flex; justify-content:space-between; margin-bottom:3px; color:#475569;">
                            <span>Ban & Angin:</span>
                            <b>Rp ${nf.format(mHilman.ban)}</b>
                        </div>
                        <div style="display:flex; justify-content:space-between; margin-bottom:3px; color:#475569;">
                            <span>Cuci, Tol & Parkir:</span>
                            <b>Rp ${nf.format(mHilman.cuci + mHilman.lainnya)}</b>
                        </div>
                        <div style="display:flex; justify-content:space-between; margin-top:6px; padding-top:6px; border-top:1px dashed #cbd5e1; font-weight:700; color:#1e293b;">
                            <span>Total Pengeluaran:</span>
                            <span style="color:#b91c1c;">Rp ${nf.format(mHilman.totalBiaya)}</span>
                        </div>
                        <div style="display:flex; justify-content:space-between; margin-top:3px; font-size:10.5px; color:#475569;">
                            <span>Biaya per Kg Pakan:</span>
                            <span style="font-weight:700;">Rp ${mHilman.costPerKg.toFixed(1)} / Kg</span>
                        </div>
                        ${showPendapatan ? `
                            <div style="display:flex; justify-content:space-between; margin-top:6px; padding-top:6px; border-top:1px solid #e2e8f0; color:#1e40af; font-weight:700;">
                                <span>Pendapatan Ongkir:</span>
                                <span>Rp ${nf.format(mHilman.pendapatanOngkir)}</span>
                            </div>
                            <div style="display:flex; justify-content:space-between; margin-top:3px; font-weight:800; color:${mHilman.marginLogistik >= 0 ? '#15803d' : '#b91c1c'};">
                                <span>Margin Bersih:</span>
                                <span>Rp ${nf.format(mHilman.marginLogistik)}</span>
                            </div>
                        ` : ''}
                    </div>
                </div>

                <!-- KARTU 2: D 8142 UK (Adi) -->
                <div style="background:#f8fafc; border:1px solid #cbd5e1; border-top:4px solid #ea580c; border-radius:10px; padding:14px;">
                    <div style="display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:10px;">
                        <div>
                            <span style="font-size:10px; font-weight:700; color:#ea580c; background:#fff7ed; padding:2px 6px; border-radius:4px;">PICK-UP CADANGAN</span>
                            <h4 style="margin:4px 0 0 0; font-size:15px; font-weight:800; color:#1e293b;">D 8142 UK</h4>
                            <div style="font-size:11px; color:#64748b;">Daihatsu Grand Max</div>
                        </div>
                        <span style="font-size:10px; font-weight:700; color:#475569; background:#ffffff; border:1px solid #cbd5e1; padding:3px 8px; border-radius:6px;">1.5 TON</span>
                    </div>

                    <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; margin-bottom:12px; background:#ffffff; padding:10px; border-radius:8px; border:1px solid #e2e8f0;">
                        <div>
                            <div style="font-size:10px; color:#64748b;">Total Rit</div>
                            <div style="font-size:16px; font-weight:800; color:#1e293b;">${mAdi.totalRit} <span style="font-size:10px; font-weight:600;">Rit</span></div>
                        </div>
                        <div>
                            <div style="font-size:10px; color:#64748b;">Total Muatan</div>
                            <div style="font-size:16px; font-weight:800; color:#ea580c;">${nf.format(mAdi.totalKg)} <span style="font-size:10px; font-weight:600;">Kg</span></div>
                        </div>
                        <div>
                            <div style="font-size:10px; color:#64748b;">Jarak Tempuh</div>
                            <div style="font-size:14px; font-weight:800; color:#475569;">${nf.format(mAdi.totalKm)} <span style="font-size:10px; font-weight:600;">Km</span></div>
                        </div>
                        <div>
                            <div style="font-size:10px; color:#64748b;">Rata-rata/Rit</div>
                            <div style="font-size:14px; font-weight:800; color:#475569;">${nf.format(mAdi.avgKgPerRit)} <span style="font-size:10px; font-weight:600;">Kg</span></div>
                        </div>
                    </div>

                    <div style="background:#ffffff; padding:10px; border-radius:8px; border:1px solid #e2e8f0; font-size:11px;">
                        <div style="display:flex; justify-content:space-between; margin-bottom:3px; color:#475569;">
                            <span>Bensin / BBM:</span>
                            <b>Rp ${nf.format(mAdi.bbm)}</b>
                        </div>
                        <div style="display:flex; justify-content:space-between; margin-bottom:3px; color:#475569;">
                            <span>Servis & Oli:</span>
                            <b>Rp ${nf.format(mAdi.servis)}</b>
                        </div>
                        <div style="display:flex; justify-content:space-between; margin-bottom:3px; color:#475569;">
                            <span>Ban & Angin:</span>
                            <b>Rp ${nf.format(mAdi.ban)}</b>
                        </div>
                        <div style="display:flex; justify-content:space-between; margin-bottom:3px; color:#475569;">
                            <span>Cuci, Tol & Parkir:</span>
                            <b>Rp ${nf.format(mAdi.cuci + mAdi.lainnya)}</b>
                        </div>
                        <div style="display:flex; justify-content:space-between; margin-top:6px; padding-top:6px; border-top:1px dashed #cbd5e1; font-weight:700; color:#1e293b;">
                            <span>Total Pengeluaran:</span>
                            <span style="color:#b91c1c;">Rp ${nf.format(mAdi.totalBiaya)}</span>
                        </div>
                        <div style="display:flex; justify-content:space-between; margin-top:3px; font-size:10.5px; color:#475569;">
                            <span>Biaya per Kg Pakan:</span>
                            <span style="font-weight:700;">Rp ${mAdi.costPerKg.toFixed(1)} / Kg</span>
                        </div>
                        ${showPendapatan ? `
                            <div style="display:flex; justify-content:space-between; margin-top:6px; padding-top:6px; border-top:1px solid #e2e8f0; color:#1e40af; font-weight:700;">
                                <span>Pendapatan Ongkir:</span>
                                <span>Rp ${nf.format(mAdi.pendapatanOngkir)}</span>
                            </div>
                            <div style="display:flex; justify-content:space-between; margin-top:3px; font-weight:800; color:${mAdi.marginLogistik >= 0 ? '#15803d' : '#b91c1c'};">
                                <span>Margin Bersih:</span>
                                <span>Rp ${nf.format(mAdi.marginLogistik)}</span>
                            </div>
                        ` : ''}
                    </div>
                </div>

                <!-- KARTU 3: D 8749 UA (Truk Pak Agus) -->
                <div style="background:#f8fafc; border:1px solid #cbd5e1; border-top:4px solid #0f766e; border-radius:10px; padding:14px;">
                    <div style="display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:10px;">
                        <div>
                            <span style="font-size:10px; font-weight:700; color:#0f766e; background:#f0fdfa; padding:2px 6px; border-radius:4px;">HEAVY TRUCK</span>
                            <h4 style="margin:4px 0 0 0; font-size:15px; font-weight:800; color:#1e293b;">D 8749 UA</h4>
                            <div style="font-size:11px; color:#64748b;">Truk Colt Diesel</div>
                        </div>
                        <span style="font-size:10px; font-weight:700; color:#475569; background:#ffffff; border:1px solid #cbd5e1; padding:3px 8px; border-radius:6px;">7.5 TON</span>
                    </div>

                    <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; margin-bottom:12px; background:#ffffff; padding:10px; border-radius:8px; border:1px solid #e2e8f0;">
                        <div>
                            <div style="font-size:10px; color:#64748b;">Total Rit</div>
                            <div style="font-size:16px; font-weight:800; color:#1e293b;">${mTruk.totalRit} <span style="font-size:10px; font-weight:600;">Rit</span></div>
                        </div>
                        <div>
                            <div style="font-size:10px; color:#64748b;">Total Muatan</div>
                            <div style="font-size:16px; font-weight:800; color:#0f766e;">${nf.format(mTruk.totalKg)} <span style="font-size:10px; font-weight:600;">Kg</span></div>
                        </div>
                        <div>
                            <div style="font-size:10px; color:#64748b;">Jarak Tempuh</div>
                            <div style="font-size:14px; font-weight:800; color:#475569;">${nf.format(mTruk.totalKm)} <span style="font-size:10px; font-weight:600;">Km</span></div>
                        </div>
                        <div>
                            <div style="font-size:10px; color:#64748b;">Rata-rata/Rit</div>
                            <div style="font-size:14px; font-weight:800; color:#475569;">${nf.format(mTruk.avgKgPerRit)} <span style="font-size:10px; font-weight:600;">Kg</span></div>
                        </div>
                    </div>

                    <div style="background:#ffffff; padding:10px; border-radius:8px; border:1px solid #e2e8f0; font-size:11px;">
                        <div style="display:flex; justify-content:space-between; margin-bottom:3px; color:#475569;">
                            <span>Solar / BBM:</span>
                            <b>Rp ${nf.format(mTruk.bbm)}</b>
                        </div>
                        <div style="display:flex; justify-content:space-between; margin-bottom:3px; color:#475569;">
                            <span>Servis & Oli:</span>
                            <b>Rp ${nf.format(mTruk.servis)}</b>
                        </div>
                        <div style="display:flex; justify-content:space-between; margin-bottom:3px; color:#475569;">
                            <span>Ban & Angin:</span>
                            <b>Rp ${nf.format(mTruk.ban)}</b>
                        </div>
                        <div style="display:flex; justify-content:space-between; margin-bottom:3px; color:#475569;">
                            <span>Cuci, Tol & Parkir:</span>
                            <b>Rp ${nf.format(mTruk.cuci + mTruk.lainnya)}</b>
                        </div>
                        <div style="display:flex; justify-content:space-between; margin-top:6px; padding-top:6px; border-top:1px dashed #cbd5e1; font-weight:700; color:#1e293b;">
                            <span>Total Pengeluaran:</span>
                            <span style="color:#b91c1c;">Rp ${nf.format(mTruk.totalBiaya)}</span>
                        </div>
                        <div style="display:flex; justify-content:space-between; margin-top:3px; font-size:10.5px; color:#475569;">
                            <span>Biaya per Kg Pakan:</span>
                            <span style="font-weight:700;">Rp ${mTruk.costPerKg.toFixed(1)} / Kg</span>
                        </div>
                        ${showPendapatan ? `
                            <div style="display:flex; justify-content:space-between; margin-top:6px; padding-top:6px; border-top:1px solid #e2e8f0; color:#1e40af; font-weight:700;">
                                <span>Pendapatan Ongkir:</span>
                                <span>Rp ${nf.format(mTruk.pendapatanOngkir)}</span>
                            </div>
                            <div style="display:flex; justify-content:space-between; margin-top:3px; font-weight:800; color:${mTruk.marginLogistik >= 0 ? '#15803d' : '#b91c1c'};">
                                <span>Margin Bersih:</span>
                                <span>Rp ${nf.format(mTruk.marginLogistik)}</span>
                            </div>
                        ` : ''}
                    </div>
                </div>
            </div>

            <!-- Tabel Komparasi Head-to-Head 3 Armada + Total CBL -->
            <div style="border-radius:10px; overflow:hidden; border:1px solid #e2e8f0; margin-top:10px;">
                <table style="width:100%; border-collapse:collapse; font-size:11.5px; text-align:left;">
                    <thead style="background:#1e3a8a; color:#ffffff;">
                        <tr>
                            <th style="padding:10px 12px; font-weight:700;">Parameter / Metrik Kinerja</th>
                            <th style="padding:10px 12px; text-align:right; font-weight:700;">D 8707 UE (Carry)</th>
                            <th style="padding:10px 12px; text-align:right; font-weight:700;">D 8142 UK (Grand Max)</th>
                            <th style="padding:10px 12px; text-align:right; font-weight:700;">D 8749 UA (Truk)</th>
                            <th style="padding:10px 12px; text-align:right; font-weight:800; background:#0f172a;">TOTAL ARMADA</th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr style="border-bottom:1px solid #e2e8f0; background:#f8fafc;">
                            <td style="padding:9px 12px; font-weight:600; color:#1e293b;">Jumlah Rit Pengantaran</td>
                            <td style="padding:9px 12px; text-align:right;">${mHilman.totalRit} Rit</td>
                            <td style="padding:9px 12px; text-align:right;">${mAdi.totalRit} Rit</td>
                            <td style="padding:9px 12px; text-align:right;">${mTruk.totalRit} Rit</td>
                            <td style="padding:9px 12px; text-align:right; font-weight:700; background:#f1f5f9;">${totRit} Rit</td>
                        </tr>
                        <tr style="border-bottom:1px solid #e2e8f0;">
                            <td style="padding:9px 12px; font-weight:600; color:#1e293b;">Total Muatan Terdistribusi</td>
                            <td style="padding:9px 12px; text-align:right; font-weight:700;">${nf.format(mHilman.totalKg)} Kg</td>
                            <td style="padding:9px 12px; text-align:right; font-weight:700;">${nf.format(mAdi.totalKg)} Kg</td>
                            <td style="padding:9px 12px; text-align:right; font-weight:700;">${nf.format(mTruk.totalKg)} Kg</td>
                            <td style="padding:9px 12px; text-align:right; font-weight:800; background:#f1f5f9; color:#0f766e;">${nf.format(totKg)} Kg</td>
                        </tr>
                        <tr style="border-bottom:1px solid #e2e8f0; background:#f8fafc;">
                            <td style="padding:9px 12px; color:#475569;">Rata-rata Muatan per Rit</td>
                            <td style="padding:9px 12px; text-align:right;">${nf.format(mHilman.avgKgPerRit)} Kg</td>
                            <td style="padding:9px 12px; text-align:right;">${nf.format(mAdi.avgKgPerRit)} Kg</td>
                            <td style="padding:9px 12px; text-align:right;">${nf.format(mTruk.avgKgPerRit)} Kg</td>
                            <td style="padding:9px 12px; text-align:right; background:#f1f5f9;">${totRit > 0 ? nf.format(Math.round(totKg / totRit)) : 0} Kg</td>
                        </tr>
                        <tr style="border-bottom:1px solid #e2e8f0;">
                            <td style="padding:9px 12px; color:#475569;">Total Jarak Tempuh Pengiriman</td>
                            <td style="padding:9px 12px; text-align:right;">${nf.format(mHilman.totalKm)} Km</td>
                            <td style="padding:9px 12px; text-align:right;">${nf.format(mAdi.totalKm)} Km</td>
                            <td style="padding:9px 12px; text-align:right;">${nf.format(mTruk.totalKm)} Km</td>
                            <td style="padding:9px 12px; text-align:right; background:#f1f5f9;">${nf.format(totKm)} Km</td>
                        </tr>
                        <tr style="border-bottom:1px solid #e2e8f0; background:#fefce8;">
                            <td style="padding:9px 12px; color:#854d0e; font-weight:600;">Biaya BBM / Solar</td>
                            <td style="padding:9px 12px; text-align:right;">Rp ${nf.format(mHilman.bbm)}</td>
                            <td style="padding:9px 12px; text-align:right;">Rp ${nf.format(mAdi.bbm)}</td>
                            <td style="padding:9px 12px; text-align:right;">Rp ${nf.format(mTruk.bbm)}</td>
                            <td style="padding:9px 12px; text-align:right; font-weight:700; color:#854d0e; background:#fef9c3;">Rp ${nf.format(totBbm)}</td>
                        </tr>
                        <tr style="border-bottom:1px solid #e2e8f0;">
                            <td style="padding:9px 12px; color:#1e40af; font-weight:600;">Biaya Servis, Oli & Sparepart</td>
                            <td style="padding:9px 12px; text-align:right;">Rp ${nf.format(mHilman.servis)}</td>
                            <td style="padding:9px 12px; text-align:right;">Rp ${nf.format(mAdi.servis)}</td>
                            <td style="padding:9px 12px; text-align:right;">Rp ${nf.format(mTruk.servis)}</td>
                            <td style="padding:9px 12px; text-align:right; font-weight:700; color:#1e40af; background:#f1f5f9;">Rp ${nf.format(totServis)}</td>
                        </tr>
                        <tr style="border-bottom:1px solid #e2e8f0; background:#f8fafc;">
                            <td style="padding:9px 12px; color:#b91c1c; font-weight:600;">Biaya Ban & Angin</td>
                            <td style="padding:9px 12px; text-align:right;">Rp ${nf.format(mHilman.ban)}</td>
                            <td style="padding:9px 12px; text-align:right;">Rp ${nf.format(mAdi.ban)}</td>
                            <td style="padding:9px 12px; text-align:right;">Rp ${nf.format(mTruk.ban)}</td>
                            <td style="padding:9px 12px; text-align:right; font-weight:700; color:#b91c1c; background:#f1f5f9;">Rp ${nf.format(totBan)}</td>
                        </tr>
                        <tr style="border-bottom:1px solid #e2e8f0;">
                            <td style="padding:9px 12px; color:#0369a1; font-weight:600;">Biaya Cuci, Tol & Parkir</td>
                            <td style="padding:9px 12px; text-align:right;">Rp ${nf.format(mHilman.cuci + mHilman.lainnya)}</td>
                            <td style="padding:9px 12px; text-align:right;">Rp ${nf.format(mAdi.cuci + mAdi.lainnya)}</td>
                            <td style="padding:9px 12px; text-align:right;">Rp ${nf.format(mTruk.cuci + mTruk.lainnya)}</td>
                            <td style="padding:9px 12px; text-align:right; font-weight:700; color:#0369a1; background:#f1f5f9;">Rp ${nf.format(totCuciLain)}</td>
                        </tr>
                        <tr style="border-bottom:2px solid #ca8a04; background:#fef08a;">
                            <td style="padding:10px 12px; font-weight:800; color:#854d0e;">TOTAL BIAYA OPERASIONAL</td>
                            <td style="padding:10px 12px; text-align:right; font-weight:800; color:#854d0e;">Rp ${nf.format(mHilman.totalBiaya)}</td>
                            <td style="padding:10px 12px; text-align:right; font-weight:800; color:#854d0e;">Rp ${nf.format(mAdi.totalBiaya)}</td>
                            <td style="padding:10px 12px; text-align:right; font-weight:800; color:#854d0e;">Rp ${nf.format(mTruk.totalBiaya)}</td>
                            <td style="padding:10px 12px; text-align:right; font-weight:900; background:#fde047; color:#713f12;">Rp ${nf.format(totBiaya)}</td>
                        </tr>
                        <tr style="background:#f0fdf4; border-bottom:${showPendapatan ? '1px solid #e2e8f0' : 'none'};">
                            <td style="padding:10px 12px; font-weight:700; color:#15803d;">Efisiensi: Biaya Logistik per Kg</td>
                            <td style="padding:10px 12px; text-align:right; font-weight:700; color:#15803d;">Rp ${mHilman.costPerKg.toFixed(1)} / Kg</td>
                            <td style="padding:10px 12px; text-align:right; font-weight:700; color:#15803d;">Rp ${mAdi.costPerKg.toFixed(1)} / Kg</td>
                            <td style="padding:10px 12px; text-align:right; font-weight:700; color:#15803d;">Rp ${mTruk.costPerKg.toFixed(1)} / Kg</td>
                            <td style="padding:10px 12px; text-align:right; font-weight:800; background:#dcfce7; color:#166534;">Rp ${totCostPerKg.toFixed(1)} / Kg</td>
                        </tr>
                        ${showPendapatan ? `
                            <tr style="border-bottom:1px solid #e2e8f0; background:#eff6ff;">
                                <td style="padding:10px 12px; font-weight:700; color:#1e40af;">Pendapatan Ongkir Pengantaran</td>
                                <td style="padding:10px 12px; text-align:right; font-weight:700; color:#1d4ed8;">Rp ${nf.format(mHilman.pendapatanOngkir)}</td>
                                <td style="padding:10px 12px; text-align:right; font-weight:700; color:#1d4ed8;">Rp ${nf.format(mAdi.pendapatanOngkir)}</td>
                                <td style="padding:10px 12px; text-align:right; font-weight:700; color:#1d4ed8;">Rp ${nf.format(mTruk.pendapatanOngkir)}</td>
                                <td style="padding:10px 12px; text-align:right; font-weight:800; background:#dbeafe; color:#1e40af;">Rp ${nf.format(totPendapatan)}</td>
                            </tr>
                            <tr style="background:#f8fafc;">
                                <td style="padding:10px 12px; font-weight:800; color:#0f172a;">Margin / Laba Bersih Logistik</td>
                                <td style="padding:10px 12px; text-align:right; font-weight:800; color:${mHilman.marginLogistik >= 0 ? '#15803d' : '#b91c1c'};">Rp ${nf.format(mHilman.marginLogistik)}</td>
                                <td style="padding:10px 12px; text-align:right; font-weight:800; color:${mAdi.marginLogistik >= 0 ? '#15803d' : '#b91c1c'};">Rp ${nf.format(mAdi.marginLogistik)}</td>
                                <td style="padding:10px 12px; text-align:right; font-weight:800; color:${mTruk.marginLogistik >= 0 ? '#15803d' : '#b91c1c'};">Rp ${nf.format(mTruk.marginLogistik)}</td>
                                <td style="padding:10px 12px; text-align:right; font-weight:900; background:#f1f5f9; color:${totMargin >= 0 ? '#15803d' : '#b91c1c'};">Rp ${nf.format(totMargin)}</td>
                            </tr>
                        ` : ''}
                    </tbody>
                </table>
            </div>
        </div>
    `;
}

function cetakRaporArmada() {
    let nf = new Intl.NumberFormat('id-ID');
    let allExpenses = window._cacheArmadaData?.expenses || [];
    let allTrips = window._cacheArmadaData?.trips || [];
    let ongkirRows = window._cacheArmadaData?.ongkirRows || [];
    let labelPeriode = window._cacheArmadaData?.labelPeriode || 'Periode Aktif';

    let settings = window._raporSettings || { showPendapatan: true, printPendapatan: false };

    let mHilman = getFleetReportMetrics('D 8707 UE', allTrips, allExpenses, ongkirRows);
    let mAdi = getFleetReportMetrics('D 8142 UK', allTrips, allExpenses, ongkirRows);
    let mTruk = getFleetReportMetrics('D 8749 UA', allTrips, allExpenses, ongkirRows);

    let totRit = mHilman.totalRit + mAdi.totalRit + mTruk.totalRit;
    let totKg = mHilman.totalKg + mAdi.totalKg + mTruk.totalKg;
    let totKm = mHilman.totalKm + mAdi.totalKm + mTruk.totalKm;
    let totBbm = mHilman.bbm + mAdi.bbm + mTruk.bbm;
    let totServis = mHilman.servis + mAdi.servis + mTruk.servis;
    let totBan = mHilman.ban + mAdi.ban + mTruk.ban;
    let totCuciLain = (mHilman.cuci + mHilman.lainnya) + (mAdi.cuci + mAdi.lainnya) + (mTruk.cuci + mTruk.lainnya);
    let totBiaya = mHilman.totalBiaya + mAdi.totalBiaya + mTruk.totalBiaya;
    let totCostPerKg = totKg > 0 ? (totBiaya / totKg) : 0;
    let totCostPerKm = totKm > 0 ? (totBiaya / totKm) : 0;

    let printPendapatan = settings.printPendapatan;
    let totPendapatan = mHilman.pendapatanOngkir + mAdi.pendapatanOngkir + mTruk.pendapatanOngkir;
    let totMargin = totPendapatan - totBiaya;

    let printWin = window.open('', '_blank', 'width=1050,height=800');
    if (!printWin) {
        window.print();
        return;
    }

    let printHtml = `
        <!DOCTYPE html>
        <html>
            <head>
                <meta charset="utf-8">
                <title>Rapor Kinerja & Biaya Operasional Armada CBL - ${labelPeriode}</title>
                <style>
                    @page {
                        size: A4 landscape;
                        margin: 16mm 20mm;
                    }
                    * {
                        box-sizing: border-box;
                        -webkit-print-color-adjust: exact !important;
                        print-color-adjust: exact !important;
                    }
                    body {
                        font-family: Arial, Helvetica, sans-serif;
                        padding: 8px 12px;
                        margin: 0;
                        color: #0f172a;
                        background: #ffffff;
                        font-size: 10.5px;
                    }
                    .header-box {
                        border-bottom: 2px solid #0f172a;
                        padding-bottom: 8px;
                        margin-bottom: 12px;
                        display: flex;
                        justify-content: space-between;
                        align-items: flex-end;
                    }
                    .company-name {
                        font-size: 15px;
                        font-weight: 800;
                        color: #0f172a;
                        letter-spacing: 0.5px;
                    }
                    .doc-title {
                        font-size: 11.5px;
                        font-weight: 700;
                        color: #334155;
                        margin-top: 2px;
                    }
                    .doc-meta {
                        text-align: right;
                        font-size: 9.5px;
                        color: #64748b;
                        line-height: 1.4;
                    }
                    .cards-container {
                        display: flex;
                        gap: 12px;
                        margin-bottom: 14px;
                    }
                    .armada-card {
                        flex: 1;
                        border: 1px solid #94a3b8;
                        border-radius: 6px;
                        padding: 8px 10px;
                        background: #f8fafc;
                    }
                    .card-head {
                        border-bottom: 1px solid #cbd5e1;
                        padding-bottom: 4px;
                        margin-bottom: 6px;
                        display: flex;
                        justify-content: space-between;
                        align-items: center;
                    }
                    .card-plat {
                        font-size: 12px;
                        font-weight: 800;
                        color: #0f172a;
                    }
                    .card-type {
                        font-size: 9px;
                        font-weight: 700;
                        color: #334155;
                        background: #e2e8f0;
                        padding: 1px 5px;
                        border-radius: 3px;
                    }
                    .row-kv {
                        display: flex;
                        justify-content: space-between;
                        margin-bottom: 2px;
                        font-size: 10px;
                        color: #334155;
                    }
                    .row-kv.bold {
                        font-weight: bold;
                        color: #0f172a;
                    }
                    .table-rapor {
                        width: 100%;
                        border-collapse: collapse;
                        font-size: 10px;
                        margin-top: 10px;
                    }
                    .table-rapor th, .table-rapor td {
                        border: 1px solid #94a3b8;
                        padding: 5px 8px;
                    }
                    .table-rapor th {
                        background-color: #1e3a8a;
                        color: #ffffff;
                        font-weight: 800;
                        text-align: left;
                    }
                    .table-rapor th.right {
                        text-align: right;
                    }
                    .table-rapor th.bg-total {
                        background-color: #0f172a;
                        color: #ffffff;
                    }
                    .table-rapor td.right {
                        text-align: right;
                    }
                    .bg-light {
                        background-color: #f8fafc;
                    }
                    .bg-total {
                        background-color: #f1f5f9;
                        font-weight: 800;
                    }
                    .bg-biaya-kuning {
                        background-color: #fef08a !important;
                        color: #854d0e !important;
                        font-weight: 800 !important;
                    }
                    .bg-biaya-kuning-total {
                        background-color: #fde047 !important;
                        color: #713f12 !important;
                        font-weight: 900 !important;
                    }
                    .signatures {
                        display: flex;
                        justify-content: space-between;
                        margin-top: 25px;
                        padding: 0 40px;
                        font-size: 10px;
                        text-align: center;
                    }
                    .sig-person {
                        width: 180px;
                    }
                    .sig-space {
                        height: 40px;
                    }
                    .sig-name {
                        border-top: 1px solid #0f172a;
                        padding-top: 4px;
                        font-weight: 700;
                    }
                </style>
            </head>
            <body>
                <div class="header-box">
                    <div>
                        <div class="company-name">PT CITA BENGGALA LESTARI (CBL)</div>
                        <div class="doc-title">RAPOR KINERJA DAN BIAYA OPERASIONAL ARMADA PENGIRIMAN</div>
                    </div>
                    <div class="doc-meta">
                        <div>Periode: <b>${labelPeriode}</b></div>
                        <div>Dicetak: ${new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</div>
                    </div>
                </div>

                <div class="cards-container">
                    <div class="armada-card">
                        <div class="card-head">
                            <div>
                                <div class="card-plat">D 8707 UE</div>
                                <div style="font-size:9.5px; color:#64748b;">Suzuki Carry</div>
                            </div>
                            <span class="card-type">1.5 TON</span>
                        </div>
                        <div class="row-kv"><span>Rit Pengantaran:</span><b>${mHilman.totalRit} Rit</b></div>
                        <div class="row-kv"><span>Muatan Diangkut:</span><b>${nf.format(mHilman.totalKg)} Kg</b></div>
                        <div class="row-kv"><span>Rata-rata/Rit:</span><span>${nf.format(mHilman.avgKgPerRit)} Kg</span></div>
                        <div class="row-kv"><span>Jarak Tempuh:</span><span>${nf.format(mHilman.totalKm)} Km</span></div>
                        <div style="border-top:1px dashed #cbd5e1; margin:4px 0;"></div>
                        <div class="row-kv"><span>BBM / Bensin:</span><span>Rp ${nf.format(mHilman.bbm)}</span></div>
                        <div class="row-kv"><span>Servis & Sparepart:</span><span>Rp ${nf.format(mHilman.servis)}</span></div>
                        <div class="row-kv"><span>Ban & Angin:</span><span>Rp ${nf.format(mHilman.ban)}</span></div>
                        <div class="row-kv"><span>Cuci, Tol & Parkir:</span><span>Rp ${nf.format(mHilman.cuci + mHilman.lainnya)}</span></div>
                        <div class="row-kv bold" style="margin-top:3px; border-top:1px solid #94a3b8; padding-top:3px;">
                            <span>Total Biaya:</span>
                            <span>Rp ${nf.format(mHilman.totalBiaya)}</span>
                        </div>
                        <div class="row-kv" style="font-size:9.5px; color:#475569;">
                            <span>Biaya per Kg:</span>
                            <b>Rp ${mHilman.costPerKg.toFixed(1)} / Kg</b>
                        </div>
                        ${printPendapatan ? `
                            <div style="border-top:1px solid #cbd5e1; margin-top:3px; padding-top:2px;"></div>
                            <div class="row-kv"><span>Pendapatan Ongkir:</span><b>Rp ${nf.format(mHilman.pendapatanOngkir)}</b></div>
                            <div class="row-kv bold"><span>Margin Logistik:</span><b>Rp ${nf.format(mHilman.marginLogistik)}</b></div>
                        ` : ''}
                    </div>

                    <div class="armada-card">
                        <div class="card-head">
                            <div>
                                <div class="card-plat">D 8142 UK</div>
                                <div style="font-size:9.5px; color:#64748b;">Daihatsu Grand Max</div>
                            </div>
                            <span class="card-type">1.5 TON</span>
                        </div>
                        <div class="row-kv"><span>Rit Pengantaran:</span><b>${mAdi.totalRit} Rit</b></div>
                        <div class="row-kv"><span>Muatan Diangkut:</span><b>${nf.format(mAdi.totalKg)} Kg</b></div>
                        <div class="row-kv"><span>Rata-rata/Rit:</span><span>${nf.format(mAdi.avgKgPerRit)} Kg</span></div>
                        <div class="row-kv"><span>Jarak Tempuh:</span><span>${nf.format(mAdi.totalKm)} Km</span></div>
                        <div style="border-top:1px dashed #cbd5e1; margin:4px 0;"></div>
                        <div class="row-kv"><span>BBM / Bensin:</span><span>Rp ${nf.format(mAdi.bbm)}</span></div>
                        <div class="row-kv"><span>Servis & Sparepart:</span><span>Rp ${nf.format(mAdi.servis)}</span></div>
                        <div class="row-kv"><span>Ban & Angin:</span><span>Rp ${nf.format(mAdi.ban)}</span></div>
                        <div class="row-kv"><span>Cuci, Tol & Parkir:</span><span>Rp ${nf.format(mAdi.cuci + mAdi.lainnya)}</span></div>
                        <div class="row-kv bold" style="margin-top:3px; border-top:1px solid #94a3b8; padding-top:3px;">
                            <span>Total Biaya:</span>
                            <span>Rp ${nf.format(mAdi.totalBiaya)}</span>
                        </div>
                        <div class="row-kv" style="font-size:9.5px; color:#475569;">
                            <span>Biaya per Kg:</span>
                            <b>Rp ${mAdi.costPerKg.toFixed(1)} / Kg</b>
                        </div>
                        ${printPendapatan ? `
                            <div style="border-top:1px solid #cbd5e1; margin-top:3px; padding-top:2px;"></div>
                            <div class="row-kv"><span>Pendapatan Ongkir:</span><b>Rp ${nf.format(mAdi.pendapatanOngkir)}</b></div>
                            <div class="row-kv bold"><span>Margin Logistik:</span><b>Rp ${nf.format(mAdi.marginLogistik)}</b></div>
                        ` : ''}
                    </div>

                    <div class="armada-card">
                        <div class="card-head">
                            <div>
                                <div class="card-plat">D 8749 UA</div>
                                <div style="font-size:9.5px; color:#64748b;">Truk Colt Diesel</div>
                            </div>
                            <span class="card-type">7.5 TON</span>
                        </div>
                        <div class="row-kv"><span>Rit Pengantaran:</span><b>${mTruk.totalRit} Rit</b></div>
                        <div class="row-kv"><span>Muatan Diangkut:</span><b>${nf.format(mTruk.totalKg)} Kg</b></div>
                        <div class="row-kv"><span>Rata-rata/Rit:</span><span>${nf.format(mTruk.avgKgPerRit)} Kg</span></div>
                        <div class="row-kv"><span>Jarak Tempuh:</span><span>${nf.format(mTruk.totalKm)} Km</span></div>
                        <div style="border-top:1px dashed #cbd5e1; margin:4px 0;"></div>
                        <div class="row-kv"><span>BBM / Solar:</span><span>Rp ${nf.format(mTruk.bbm)}</span></div>
                        <div class="row-kv"><span>Servis & Sparepart:</span><span>Rp ${nf.format(mTruk.servis)}</span></div>
                        <div class="row-kv"><span>Ban & Angin:</span><span>Rp ${nf.format(mTruk.ban)}</span></div>
                        <div class="row-kv"><span>Cuci, Tol & Parkir:</span><span>Rp ${nf.format(mTruk.cuci + mTruk.lainnya)}</span></div>
                        <div class="row-kv bold" style="margin-top:3px; border-top:1px solid #94a3b8; padding-top:3px;">
                            <span>Total Biaya:</span>
                            <span>Rp ${nf.format(mTruk.totalBiaya)}</span>
                        </div>
                        <div class="row-kv" style="font-size:9.5px; color:#475569;">
                            <span>Biaya per Kg:</span>
                            <b>Rp ${mTruk.costPerKg.toFixed(1)} / Kg</b>
                        </div>
                        ${printPendapatan ? `
                            <div style="border-top:1px solid #cbd5e1; margin-top:3px; padding-top:2px;"></div>
                            <div class="row-kv"><span>Pendapatan Ongkir:</span><b>Rp ${nf.format(mTruk.pendapatanOngkir)}</b></div>
                            <div class="row-kv bold"><span>Margin Logistik:</span><b>Rp ${nf.format(mTruk.marginLogistik)}</b></div>
                        ` : ''}
                    </div>
                </div>

                <table class="table-rapor">
                    <thead>
                        <tr>
                            <th>Parameter / Metrik Kinerja</th>
                            <th class="right">D 8707 UE (Carry)</th>
                            <th class="right">D 8142 UK (Grand Max)</th>
                            <th class="right">D 8749 UA (Truk)</th>
                            <th class="right bg-total">TOTAL ARMADA</th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr class="bg-light">
                            <td>Jumlah Rit Pengantaran</td>
                            <td class="right">${mHilman.totalRit} Rit</td>
                            <td class="right">${mAdi.totalRit} Rit</td>
                            <td class="right">${mTruk.totalRit} Rit</td>
                            <td class="right bg-total">${totRit} Rit</td>
                        </tr>
                        <tr>
                            <td>Total Muatan Terdistribusi</td>
                            <td class="right">${nf.format(mHilman.totalKg)} Kg</td>
                            <td class="right">${nf.format(mAdi.totalKg)} Kg</td>
                            <td class="right">${nf.format(mTruk.totalKg)} Kg</td>
                            <td class="right bg-total">${nf.format(totKg)} Kg</td>
                        </tr>
                        <tr class="bg-light">
                            <td>Rata-rata Muatan per Rit</td>
                            <td class="right">${nf.format(mHilman.avgKgPerRit)} Kg</td>
                            <td class="right">${nf.format(mAdi.avgKgPerRit)} Kg</td>
                            <td class="right">${nf.format(mTruk.avgKgPerRit)} Kg</td>
                            <td class="right bg-total">${totRit > 0 ? nf.format(Math.round(totKg / totRit)) : 0} Kg</td>
                        </tr>
                        <tr>
                            <td>Total Jarak Tempuh Pengiriman</td>
                            <td class="right">${nf.format(mHilman.totalKm)} Km</td>
                            <td class="right">${nf.format(mAdi.totalKm)} Km</td>
                            <td class="right">${nf.format(mTruk.totalKm)} Km</td>
                            <td class="right bg-total">${nf.format(totKm)} Km</td>
                        </tr>
                        <tr class="bg-light">
                            <td>Biaya BBM / Solar</td>
                            <td class="right">Rp ${nf.format(mHilman.bbm)}</td>
                            <td class="right">Rp ${nf.format(mAdi.bbm)}</td>
                            <td class="right">Rp ${nf.format(mTruk.bbm)}</td>
                            <td class="right bg-total">Rp ${nf.format(totBbm)}</td>
                        </tr>
                        <tr>
                            <td>Biaya Servis, Oli & Sparepart</td>
                            <td class="right">Rp ${nf.format(mHilman.servis)}</td>
                            <td class="right">Rp ${nf.format(mAdi.servis)}</td>
                            <td class="right">Rp ${nf.format(mTruk.servis)}</td>
                            <td class="right bg-total">Rp ${nf.format(totServis)}</td>
                        </tr>
                        <tr class="bg-light">
                            <td>Biaya Ban & Angin</td>
                            <td class="right">Rp ${nf.format(mHilman.ban)}</td>
                            <td class="right">Rp ${nf.format(mAdi.ban)}</td>
                            <td class="right">Rp ${nf.format(mTruk.ban)}</td>
                            <td class="right bg-total">Rp ${nf.format(totBan)}</td>
                        </tr>
                        <tr>
                            <td>Biaya Cuci, Tol & Parkir</td>
                            <td class="right">Rp ${nf.format(mHilman.cuci + mHilman.lainnya)}</td>
                            <td class="right">Rp ${nf.format(mAdi.cuci + mAdi.lainnya)}</td>
                            <td class="right">Rp ${nf.format(mTruk.cuci + mTruk.lainnya)}</td>
                            <td class="right bg-total">Rp ${nf.format(totCuciLain)}</td>
                        </tr>
                        <tr class="bg-biaya-kuning">
                            <td class="bg-biaya-kuning">TOTAL BIAYA OPERASIONAL</td>
                            <td class="right bg-biaya-kuning">Rp ${nf.format(mHilman.totalBiaya)}</td>
                            <td class="right bg-biaya-kuning">Rp ${nf.format(mAdi.totalBiaya)}</td>
                            <td class="right bg-biaya-kuning">Rp ${nf.format(mTruk.totalBiaya)}</td>
                            <td class="right bg-biaya-kuning-total">Rp ${nf.format(totBiaya)}</td>
                        </tr>
                        <tr class="bg-light">
                            <td>Efisiensi: Biaya Logistik per Kg</td>
                            <td class="right">Rp ${mHilman.costPerKg.toFixed(1)} / Kg</td>
                            <td class="right">Rp ${mAdi.costPerKg.toFixed(1)} / Kg</td>
                            <td class="right">Rp ${mTruk.costPerKg.toFixed(1)} / Kg</td>
                            <td class="right bg-total">Rp ${totCostPerKg.toFixed(1)} / Kg</td>
                        </tr>
                        ${printPendapatan ? `
                            <tr>
                                <td>Pendapatan Ongkir Pengantaran</td>
                                <td class="right">Rp ${nf.format(mHilman.pendapatanOngkir)}</td>
                                <td class="right">Rp ${nf.format(mAdi.pendapatanOngkir)}</td>
                                <td class="right">Rp ${nf.format(mTruk.pendapatanOngkir)}</td>
                                <td class="right bg-total">Rp ${nf.format(totPendapatan)}</td>
                            </tr>
                            <tr class="bg-total">
                                <td>Margin Operasional Logistik</td>
                                <td class="right">Rp ${nf.format(mHilman.marginLogistik)}</td>
                                <td class="right">Rp ${nf.format(mAdi.marginLogistik)}</td>
                                <td class="right">Rp ${nf.format(mTruk.marginLogistik)}</td>
                                <td class="right bg-total">Rp ${nf.format(totMargin)}</td>
                            </tr>
                        ` : ''}
                    </tbody>
                </table>

                <div class="signatures">
                    <div class="sig-person">
                        <div>Dibuat Oleh,</div>
                        <div class="sig-space"></div>
                        <div class="sig-name">Bagian Logistik & Armada</div>
                    </div>
                    <div class="sig-person">
                        <div>Mengetahui,</div>
                        <div class="sig-space"></div>
                        <div class="sig-name">Manajemen PT CBL</div>
                    </div>
                </div>

                <script>
                    window.onload = function() {
                        window.print();
                    };
                </script>
            </body>
        </html>
    `;

    printWin.document.write(printHtml);
    printWin.document.close();
}

// ====================================================================
// MODAL TAMBAH PENGANTARAN MANUAL OLEH ADMIN
// ====================================================================

function bukaModalTambahTripManual() {
    let modal = document.getElementById('modal-tambah-trip-manual');
    if (!modal) return;
    let tglEl = document.getElementById('manual-trip-tanggal');
    if (tglEl) tglEl.value = new Date().toISOString().split('T')[0];
    let kgEl = document.getElementById('manual-trip-kg');
    if (kgEl) kgEl.value = '';
    let tujEl = document.getElementById('manual-trip-tujuan');
    if (tujEl) tujEl.value = '';
    let titikEl = document.getElementById('manual-trip-titik');
    if (titikEl) titikEl.value = '1';
    let catEl = document.getElementById('manual-trip-catatan');
    if (catEl) catEl.value = '';

    modal.classList.remove('hidden');
    modal.style.display = 'flex';
}

function tutupModalTambahTripManual() {
    let modal = document.getElementById('modal-tambah-trip-manual');
    if (modal) {
        modal.classList.add('hidden');
        modal.style.display = 'none';
    }
    let box = document.getElementById('container-tugaskan-sewaluar');
    if (box) box.style.display = 'none';
    let inp = document.getElementById('input-tugaskan-sewaluar-nama');
    if (inp) inp.value = '';
    let inpOngkir = document.getElementById('input-tugaskan-sewaluar-ongkir');
    if (inpOngkir) inpOngkir.value = '';
    let hintOngkir = document.getElementById('hint-tugaskan-sewaluar-ongkir');
    if (hintOngkir) {
        hintOngkir.style.display = 'none';
        hintOngkir.innerText = '';
    }
}

function bukaInputTugaskanSewaLuar() {
    let box = document.getElementById('container-tugaskan-sewaluar');
    if (!box) return;
    if (box.style.display === 'none' || box.style.display === '') {
        box.style.display = 'block';
        let order = window._selectedOrderToAssign || {};
        let inp = document.getElementById('input-tugaskan-sewaluar-nama');
        let inpOngkir = document.getElementById('input-tugaskan-sewaluar-ongkir');
        let hintOngkir = document.getElementById('hint-tugaskan-sewaluar-ongkir');

        if (inp && !inp.value.trim() && order.armadaHint) {
            let matchNama = String(order.armadaHint).match(/\((.*?)\)/);
            if (matchNama && matchNama[1]) inp.value = matchNama[1].trim();
        }
        if (inpOngkir) {
            inpOngkir.value = (order.ongkirNominal > 0) ? String(Math.round(order.ongkirNominal)) : '';
        }
        if (hintOngkir) {
            if (order.ongkirNominal > 0) {
                let nf = new Intl.NumberFormat('id-ID');
                hintOngkir.innerText = `Ongkir sudah tercatat di tagihan: Rp ${nf.format(order.ongkirNominal)}`;
                hintOngkir.style.display = 'block';
            } else {
                hintOngkir.innerText = '';
                hintOngkir.style.display = 'none';
            }
        }
        if (inp) inp.focus();
    } else {
        box.style.display = 'none';
    }
}
window.bukaInputTugaskanSewaLuar = bukaInputTugaskanSewaLuar;

async function postSupabaseWithPinFallback(url, payload, supaPin) {
    let pins = supaPin && supaPin !== '1234' ? [supaPin, '1234'] : ['1234'];
    let lastRes = null;
    for (let pin of pins) {
        lastRes = await fetch(url, {
            method: 'POST',
            headers: {
                'apikey': SUPA_ANON_KEY,
                'Authorization': `Bearer ${SUPA_ANON_KEY}`,
                'Content-Type': 'application/json',
                'Prefer': 'return=representation',
                'x-pin-karyawan': pin
            },
            body: JSON.stringify(payload)
        });
        if (lastRes.ok) return lastRes;
    }
    return lastRes;
}

async function eksekusiTugaskanSewaLuar() {
    let order = window._selectedOrderToAssign;
    if (!order) {
        alert("Pilih pesanan terlebih dahulu!");
        return;
    }
    let inp = document.getElementById('input-tugaskan-sewaluar-nama');
    let namaSupir = inp ? inp.value.trim() : '';
    if (!namaSupir) {
        alert("Masukkan nama supir atau jenis armada luar!");
        return;
    }

    let inpOngkirEl = document.getElementById('input-tugaskan-sewaluar-ongkir');
    let inputOngkirVal = parseFloat(String(inpOngkirEl ? inpOngkirEl.value : '').replace(/[^0-9]/g, '')) || 0;

    let armadaStr = `Sewa Luar (${namaSupir})`;
    let supaPin = window.currentLoggedPin || localStorage.getItem('cbl_user_pin') || (typeof currentLoggedPin !== 'undefined' && currentLoggedPin ? currentLoggedPin : '') || '1234';
    let petugasName = (typeof activeUser !== 'undefined' && activeUser) ? activeUser : (order.petugas || 'Admin Logistik');

    try {
        let cleanCatatan = stripArmadaTagsCatatan(order.catatan);

        // 1. Buat / konversi record trip di trip_pengiriman agar terdaftar di Riwayat Perjalanan & terlacak
        let tripPayload = {
            tanggal: order.tanggal,
            cabang: order.cabang || 'PM',
            armada: armadaStr,
            sopir_user_id: null,
            urutan_rit: 1,
            total_kg: order.totalKg || 0,
            jarak_tempuh_km: 0,
            status_trip: 'SELESAI',
            catatan: `[SEWA LUAR - ${namaSupir}] ${order.relasi}`,
            manifest_items: order.manifestItems || [{ relasi: order.relasi, pakan: order.pakanText || 'Pakan', qty: order.totalKg || 0 }]
        };

        let primaryTripId = null;
        let oldMandiriIds = Array.isArray(order.oldMandiriTripIds) ? order.oldMandiriTripIds.filter(Boolean) : [];
        if (oldMandiriIds.length > 0) {
            // Konversi baris 'Ambil Mandiri' yang sudah ada langsung menjadi Sewa Luar agar tidak duplikat & kru muat tetap aman
            let targetOldId = oldMandiriIds[0];
            let patchTripBody = {
                armada: armadaStr,
                urutan_rit: 1,
                total_kg: order.totalKg || 0,
                status_trip: 'SELESAI',
                catatan: `[SEWA LUAR - ${namaSupir}] ${order.relasi}`,
                manifest_items: tripPayload.manifest_items
            };
            let resPatchTrip = await fetch(`${SUPA_URL}/rest/v1/trip_pengiriman?id=eq.${targetOldId}`, {
                method: 'PATCH',
                headers: {
                    'apikey': SUPA_ANON_KEY,
                    'Authorization': `Bearer ${SUPA_ANON_KEY}`,
                    'Content-Type': 'application/json',
                    'Prefer': 'return=representation',
                    'x-pin-karyawan': supaPin
                },
                body: JSON.stringify(patchTripBody)
            });
            if (!resPatchTrip.ok && supaPin !== '1234') {
                resPatchTrip = await fetch(`${SUPA_URL}/rest/v1/trip_pengiriman?id=eq.${targetOldId}`, {
                    method: 'PATCH',
                    headers: {
                        'apikey': SUPA_ANON_KEY,
                        'Authorization': `Bearer ${SUPA_ANON_KEY}`,
                        'Content-Type': 'application/json',
                        'Prefer': 'return=representation',
                        'x-pin-karyawan': '1234'
                    },
                    body: JSON.stringify(patchTripBody)
                });
            }
            if (resPatchTrip.ok) {
                primaryTripId = targetOldId;
                // Hapus sisa baris Ambil Mandiri duplikat (jika 1 konsumen sempat ada >1 baris mandiri di hari yg sama)
                for (let extraOldId of oldMandiriIds.slice(1)) {
                    fetch(`${SUPA_URL}/rest/v1/trip_pengiriman?id=eq.${extraOldId}`, {
                        method: 'DELETE',
                        headers: { 'apikey': SUPA_ANON_KEY, 'Authorization': `Bearer ${SUPA_ANON_KEY}`, 'x-pin-karyawan': supaPin }
                    }).catch(() => { });
                }
            }
        }
        if (!primaryTripId) {
            let resTrip = await postSupabaseWithPinFallback(`${SUPA_URL}/rest/v1/trip_pengiriman`, tripPayload, supaPin);
            if (resTrip && resTrip.ok) {
                let created = await resTrip.json().catch(() => []);
                if (created?.[0]?.id) primaryTripId = created[0].id;
            }
        }

        // 2. Update baris pakan di transaksi_pakan secara robust (hanya simpan catatan manual user tanpa tag armada)
        let patchObj = {
            armada: armadaStr,
            catatan: cleanCatatan
        };
        if (primaryTripId) patchObj.trip_id = primaryTripId;

        await patchTransaksiPakanRows(order.txIds, order.tanggal, order.relasi, patchObj);

        // 3. Cek & perbarui/tambahkan baris Ongkir Pengiriman di transaksi_pakan
        let rMatch = (window._cacheArmadaData?.ongkirRows || []).find(o =>
            o.tanggal === order.tanggal &&
            (o.relasi || '').trim().toLowerCase() === (order.relasi || '').trim().toLowerCase()
        );
        let existingOngkirId = order.ongkirRowId || (rMatch ? rMatch.id : null);
        let existingOngkirNominal = (order.ongkirNominal > 0)
            ? order.ongkirNominal
            : (rMatch ? ((parseFloat(rMatch.harga_satuan) || 0) * (parseFloat(rMatch.qty) || 1)) : 0);
        let nominalOngkir = inputOngkirVal > 0 ? inputOngkirVal : existingOngkirNominal;

        let createdOngkirBaru = false;
        if (existingOngkirId) {
            let patchOngkirObj = {
                armada: armadaStr,
                catatan: `[SEWA LUAR - ${namaSupir}] Ongkir diteruskan ke supir luar`
            };
            if (primaryTripId) patchOngkirObj.trip_id = primaryTripId;
            if (inputOngkirVal > 0 && inputOngkirVal !== existingOngkirNominal) {
                patchOngkirObj.harga_satuan = inputOngkirVal;
                patchOngkirObj.qty = 1;
            }
            await patchOngkirRow(existingOngkirId, order.tanggal, order.relasi, patchOngkirObj);
        } else if (nominalOngkir > 0) {
            // Order awalnya Ambil Mandiri (belum ada baris Ongkir Pengiriman) -> buat baris baru agar muncul di tagihan
            let ongkirRowPayload = {
                tanggal: order.tanggal,
                waktu_input: new Date().toISOString(),
                petugas: petugasName,
                cabang: order.cabang || 'PM',
                status: 'Keluar',
                relasi: order.relasi,
                alamat: order.alamat || '-',
                ekor: 0,
                pakan: 'Ongkir Pengiriman',
                qty: 1,
                satuan: 'Rit',
                harga_satuan: nominalOngkir,
                catatan: `[SEWA LUAR - ${namaSupir}] Biaya Pengiriman (susulan Log Armada)`,
                blok: null,
                hash_str: `ONGKIR_SL_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                armada: armadaStr,
                trip_id: primaryTripId || null
            };
            let resNewOngkir = await postSupabaseWithPinFallback(`${SUPA_URL}/rest/v1/transaksi_pakan`, ongkirRowPayload, supaPin);
            if (resNewOngkir && resNewOngkir.ok) createdOngkirBaru = true;
        }

        // 4. Catat uang keluar di Cashflow (dengan cek duplikasi) + Auto-sync ke Dompet Rembes
        let cashflowId = null;
        let cfAlreadyExisted = false;
        let dompetSynced = false;
        if (nominalOngkir > 0) {
            let cfRelasi = `Supir Luar (${namaSupir})`;
            let cfKet = `Bayar Ongkir Pengantaran ${order.relasi} (${new Intl.NumberFormat('id-ID').format(order.totalKg || 0)} Kg) via Supir Luar (${namaSupir})` + (primaryTripId ? ` [TRIP:${primaryTripId}]` : '');

            try {
                let resCheckCf = await fetch(`${SUPA_URL}/rest/v1/cashflow?tanggal=eq.${order.tanggal}&kategori=eq.${encodeURIComponent('OPR Ekspedisi Pakan')}&select=id,relasi,nominal,keterangan`, {
                    headers: { 'apikey': SUPA_ANON_KEY, 'Authorization': `Bearer ${SUPA_ANON_KEY}` }
                });
                if (resCheckCf.ok) {
                    let cfList = await resCheckCf.json().catch(() => []);
                    let relLow = (order.relasi || '').trim().toLowerCase();
                    let foundCf = (Array.isArray(cfList) ? cfList : []).find(cf =>
                        (cf.keterangan || '').toLowerCase().includes(relLow) ||
                        (primaryTripId && (cf.keterangan || '').includes(`[TRIP:${primaryTripId}]`))
                    );
                    if (foundCf && foundCf.id) {
                        cashflowId = foundCf.id;
                        cfAlreadyExisted = true;
                    }
                }
            } catch (eChkCf) { }

            if (!cashflowId) {
                let cfPayload = {
                    tanggal: order.tanggal,
                    jenis: 'Keluar',
                    metode: 'Cash',
                    kategori: 'OPR Ekspedisi Pakan',
                    relasi: cfRelasi,
                    nominal: nominalOngkir,
                    diskon: 0,
                    keterangan: cfKet,
                    bukti_url: '-',
                    petugas: petugasName
                };
                let resCF = await postSupabaseWithPinFallback(`${SUPA_URL}/rest/v1/cashflow`, cfPayload, supaPin);
                if (resCF && resCF.ok) {
                    let insertedCF = await resCF.json().catch(() => []);
                    if (insertedCF?.[0]?.id) cashflowId = insertedCF[0].id;
                }
            }

            if (typeof window.syncEkspedisiLuarKeDompet === 'function') {
                let resDompet = await window.syncEkspedisiLuarKeDompet({
                    tanggal: order.tanggal,
                    nominal: nominalOngkir,
                    relasi: cfRelasi,
                    keterangan: cfKet,
                    cabangStr: order.cabang || 'PM',
                    petugas: petugasName,
                    cashflowId: cashflowId,
                    buktiUrl: '-'
                });
                if (resDompet && resDompet.ok) dompetSynced = true;
            }
        }

        window._selectedOrderToAssign = null;
        tutupModalTambahTripManual();
        let nf = new Intl.NumberFormat('id-ID');
        let extraNotes = [];
        if (createdOngkirBaru) extraNotes.push(`Baris Ongkir Pengiriman Rp ${nf.format(nominalOngkir)} ditambahkan ke tagihan`);
        if (nominalOngkir > 0) {
            if (cfAlreadyExisted) extraNotes.push(`Cashflow OPR Ekspedisi sudah ada (tidak didobel)`);
            else extraNotes.push(`Cashflow keluar Rp ${nf.format(nominalOngkir)} tercatat`);
            if (dompetSynced) extraNotes.push(`Dompet Rembes otomatis tersinkron`);
        }
        let ongkirMsg = extraNotes.length > 0 ? `\n\n• ${extraNotes.join('\n• ')}` : '';
        alert(`✅ Orderan ${order.relasi} berhasil ditugaskan ke: ${armadaStr}!${ongkirMsg}`);
        if (typeof loadLogBBMAdmin === 'function') {
            await loadLogBBMAdmin();
        }
    } catch (e) {
        console.error("Gagal tugaskan supir luar:", e);
        alert("Terjadi kesalahan: " + e.message);
    }
}
window.eksekusiTugaskanSewaLuar = eksekusiTugaskanSewaLuar;

async function simpanTripManualAdmin() {
    let tgl = document.getElementById('manual-trip-tanggal')?.value;
    let armada = document.getElementById('manual-trip-armada')?.value;
    let tujuan = document.getElementById('manual-trip-tujuan')?.value.trim();
    let kg = parseFloat(document.getElementById('manual-trip-kg')?.value) || 0;
    let titik = parseInt(document.getElementById('manual-trip-titik')?.value) || 1;
    let catatan = document.getElementById('manual-trip-catatan')?.value.trim();

    if (!tgl) return alert("Pilih tanggal pengantaran!");
    if (!armada) return alert("Pilih armada pengantar!");
    if (!tujuan) return alert("Masukkan nama tujuan / konsumen / peternak!");
    if (kg <= 0) return alert("Masukkan total muatan (Kg) yang valid!");

    let isMutasiManual = isNamaRelasiMutasiInternal(tujuan, catatan || '');

    let btn = document.getElementById('btn-simpan-trip-manual');
    let origText = btn ? btn.innerText : '';
    if (btn) { btn.disabled = true; btn.innerText = "Menyimpan..."; }

    try {
        let fullCatatan = catatan ? `${tujuan} - ${catatan}` : tujuan;
        if (titik > 1) fullCatatan += ` [${titik} Titik]`;
        let payload = {
            tanggal: tgl,
            cabang: 'PM',
            armada: armada,
            sopir_user_id: null,
            total_kg: kg,
            status_trip: isMutasiManual ? 'SELESAI' : 'MENUNGGU_KRU',
            catatan: fullCatatan,
            manifest_items: [{ relasi: tujuan, pakan: 'Pakan Ternak', qty: kg, cabang: 'PM', _is_mutasi: isMutasiManual }]
        };

        let supaPin = (typeof currentLoggedPin !== 'undefined' && currentLoggedPin) ? currentLoggedPin : (localStorage.getItem('cbl_user_pin') || '1234');
        let res = await fetch(`${SUPA_URL}/rest/v1/trip_pengiriman`, {
            method: 'POST',
            headers: {
                'apikey': SUPA_ANON_KEY,
                'Authorization': `Bearer ${SUPA_ANON_KEY}`,
                'Content-Type': 'application/json',
                'Prefer': 'return=representation',
                'x-pin-karyawan': supaPin
            },
            body: JSON.stringify(payload)
        });

        if (!res.ok && supaPin !== '1234') {
            res = await fetch(`${SUPA_URL}/rest/v1/trip_pengiriman`, {
                method: 'POST',
                headers: {
                    'apikey': SUPA_ANON_KEY,
                    'Authorization': `Bearer ${SUPA_ANON_KEY}`,
                    'Content-Type': 'application/json',
                    'Prefer': 'return=representation',
                    'x-pin-karyawan': '1234'
                },
                body: JSON.stringify(payload)
            });
        }

        if (!res.ok) {
            let err = await res.json();
            throw new Error(err.message || 'Gagal menyimpan pengantaran');
        }

        let createdTrips = await res.json();
        let newTripId = Array.isArray(createdTrips) && createdTrips[0]?.id ? createdTrips[0].id : null;

        // Jika admin menugaskan dari pesanan yang belum diantar (Ambil Mandiri)
        if (newTripId && window._selectedOrderToAssign && Array.isArray(window._selectedOrderToAssign.txIds) && window._selectedOrderToAssign.txIds.length > 0) {
            try {
                let cleanCatatan = stripArmadaTagsCatatan(window._selectedOrderToAssign.catatan);
                await patchTransaksiPakanRows(window._selectedOrderToAssign.txIds, window._selectedOrderToAssign.tanggal, window._selectedOrderToAssign.relasi, {
                    trip_id: newTripId,
                    armada: armada,
                    catatan: cleanCatatan
                });
                await patchOngkirRow(window._selectedOrderToAssign.ongkirRowId, window._selectedOrderToAssign.tanggal, window._selectedOrderToAssign.relasi, {
                    trip_id: newTripId,
                    armada: armada,
                    catatan: `[KIRIM ${armada}]`
                });
            } catch (eLink) {
                console.warn("Gagal hubungkan transaksi_pakan ke trip manual:", eLink);
            }
            window._selectedOrderToAssign = null;
        }

        // Sinkronkan solar truk ke cashflow jika armada Truk
        if (newTripId && (armada.includes('8749') || armada.toLowerCase().includes('truk'))) {
            await syncSolarTrukToCashflow(newTripId, armada, tgl, titik, tujuan);
        }

        alert(`✅ Sukses! Pengantaran ${armada} (${tujuan}, ${kg} Kg) berhasil ditambahkan ke log armada.`);
        tutupModalTambahTripManual();
        if (typeof loadLogBBMAdmin === 'function') await loadLogBBMAdmin();
    } catch (e) {
        alert("Gagal menambahkan pengantaran: " + e.message);
    } finally {
        if (btn) { btn.disabled = false; btn.innerText = origText; }
    }
}

function switchDriverPortalTab(tab) {
    pindahDriverTab(tab);
}

// Global Window Exports
window.initDriverPortal = initDriverPortal;
window.selectArmadaPill = selectArmadaPill;
window.selectKernekChip = selectKernekChip;
window.resetKernekSelection = resetKernekSelection;
window.mulaiAntarKonsumen = mulaiAntarKonsumen;
window.hitungTotalBawaRelasi = hitungTotalBawaRelasi;
window.setBawaFullTx = setBawaFullTx;
window.setBawaNolTx = setBawaNolTx;
window.setBawaSemuaItemRelasi = setBawaSemuaItemRelasi;
window.konfirmasiSelesaiPengiriman = konfirmasiSelesaiPengiriman;
window.tutupModalSelebrasi = tutupModalSelebrasi;
window.pindahDriverTab = pindahDriverTab;
window.switchDriverPortalTab = switchDriverPortalTab;
window.cetakSlipKlaimDriver = cetakSlipKlaimDriver;
window.refreshAntreanDriver = refreshAntreanDriver;
window.eksekusiPecahTripAdmin = eksekusiPecahTripAdmin;
window.onInputSisaKgChange = onInputSisaKgChange;
window.onInputSplitKgChange = onInputSplitKgChange;
window.renderRaporArmadaView = renderRaporArmadaView;
window.cetakRaporArmada = cetakRaporArmada;
window.toggleRaporSetting = toggleRaporSetting;
window.bukaModalTambahTripManual = bukaModalTambahTripManual;
window.tutupModalTambahTripManual = tutupModalTambahTripManual;
window.simpanTripManualAdmin = simpanTripManualAdmin;
window.eksekusiGabungTripAdmin = eksekusiGabungTripAdmin;
window.hapusTripAdminDariLog = hapusTripAdminDariLog;
window.bukaShortcutCashflow = function() {
    if (typeof gantiHalaman === 'function') gantiHalaman('laporan');
    let radioCF = document.querySelector('input[name="mode_input"][value="cashflow"]');
    if (radioCF) {
        radioCF.checked = true;
        if (typeof toggleModeInput === 'function') toggleModeInput();
    }
    let radioKeluar = document.getElementById('cf_keluar');
    if (radioKeluar) {
        radioKeluar.checked = true;
        if (typeof updateKategoriCashflow === 'function') updateKategoriCashflow();
    }
};

window.renderRekapPayrollAdmin = renderRekapPayrollAdmin;
window.navigateArmadaPeriod = navigateArmadaPeriod;
window.switchFilterRuteMode = switchFilterRuteMode;
window.bukaModalTugaskanArmada = bukaModalTugaskanArmada;
window.eksekusiTugaskanArmadaCepat = eksekusiTugaskanArmadaCepat;
window.bukaModalPilihanRitOverload = bukaModalPilihanRitOverload;
window.tutupModalPilihanRitOverload = tutupModalPilihanRitOverload;
window.konfirmasiRitOverload = konfirmasiRitOverload;
window.resequenceTripsForDateAndArmada = resequenceTripsForDateAndArmada;
window.autoPecahTripKapasitasAdmin = autoPecahTripKapasitasAdmin;
window.syncSolarTrukToCashflow = syncSolarTrukToCashflow;

// Portal Kru V3, Multi-Drop, GPS SOP, Tabungan & Admin Audit Exports
window.bukaModalPilihKruDO = bukaModalPilihKruDO;
window.bukaModalPilihKruUntukDO = bukaModalPilihKruUntukDO;
window.bukaModalEditKruDO = bukaModalEditKruDO;
window.bukaModalMultiDropPilihan = bukaModalMultiDropPilihan;
window.togglePilihMultiDropDO = togglePilihMultiDropDO;
window.togglePilihKruChipModal = togglePilihKruChipModal;
window.resetPilihanKruModalDO = resetPilihanKruModalDO;
window.tutupModalPilihKruDO = tutupModalPilihKruDO;
window.simpanPilihanKruModalDO = simpanPilihanKruModalDO;
window.tandaiAmbilMandiriTanpaKru = tandaiAmbilMandiriTanpaKru;
window.eksekusiSelesaiDanClaimDO = eksekusiSelesaiDanClaimDO;
window.bukaModalAjukanPencairanKru = bukaModalAjukanPencairanKru;
window.tutupModalAjukanPencairanKru = tutupModalAjukanPencairanKru;
window.isiNominalCairSemuaKru = isiNominalCairSemuaKru;
window.simpanPengajuanPencairanKru = simpanPengajuanPencairanKru;
window.batalkanKlaimPencairanKru = batalkanKlaimPencairanKru;
window.prosesKlaimInsentifAdmin = prosesKlaimInsentifAdmin;
window.bukaModalCairkanManualAdmin = bukaModalCairkanManualAdmin;
window.bukaEditKruAdmin = bukaEditKruAdmin;
window.bukaEditKruDariModalKelola = bukaEditKruDariModalKelola;

// Chip Pilihan Kru Ikut Bongkar di Form Barang Masuk (Opsional, Non-Dompet)
window._selectedKruBongkarIds = window._selectedKruBongkarIds || new Set();

async function renderKruBongkarMasukChips() {
    let box = document.getElementById('chips-kru-bongkar-masuk');
    if (!box) return;
    if (!window.tripState?.cachedUsers || window.tripState.cachedUsers.length === 0) {
        await loadMasterDataTrip();
    }
    let eligible = getEligibleKruUsersList();
    if (eligible.length === 0) {
        box.innerHTML = `<span style="font-size:10.5px; color:#64748b;">Belum ada data kru.</span>`;
        return;
    }
    box.innerHTML = eligible.map(u => {
        let isSel = window._selectedKruBongkarIds.has(u.id);
        return `
            <button type="button" onclick="toggleKruBongkarMasukChip(${u.id})"
                style="border:1.5px solid ${isSel ? '#0f766e' : '#cbd5e1'}; background:${isSel ? '#ccfbf1' : '#ffffff'}; color:${isSel ? '#115e59' : '#334155'}; padding:5px 10px; border-radius:16px; font-size:11px; font-weight:700; cursor:pointer; display:inline-flex; align-items:center; gap:4px;">
                <span class="material-symbols-outlined" style="font-size:14px; color:${isSel ? '#0f766e' : '#94a3b8'};">${isSel ? 'check_circle' : 'radio_button_unchecked'}</span>
                <span>${u.nama}</span>
            </button>
        `;
    }).join('');
}

function toggleKruBongkarMasukChip(uid) {
    let id = Number(uid);
    if (window._selectedKruBongkarIds.has(id)) window._selectedKruBongkarIds.delete(id);
    else window._selectedKruBongkarIds.add(id);
    renderKruBongkarMasukChips();
}

function resetKruBongkarMasukSelection() {
    window._selectedKruBongkarIds.clear();
    window._orangLuarBongkarCount = 0;
    let elOL = document.getElementById('val-orang-luar-bongkar');
    if (elOL) elOL.innerText = '0';
    renderKruBongkarMasukChips();
}

// Chip Pilihan Kru Terlibat Muat / Antar di Form Barang Keluar (Maks 1 Sopir, 2 Kernek + Muat Saja)
window._selectedKruMuatKeluarIds = window._selectedKruMuatKeluarIds || new Set();
window._selectedKruMuatKeluarRoles = window._selectedKruMuatKeluarRoles || {};

async function renderKruMuatKeluarChips() {
    let box = document.getElementById('chips-kru-muat-keluar');
    if (!box) return;
    if (!window.tripState?.cachedUsers || window.tripState.cachedUsers.length === 0) {
        await loadMasterDataTrip();
    }
    let eligible = getEligibleKruUsersList();
    if (eligible.length === 0) {
        box.innerHTML = `<span style="font-size:10.5px; color:#64748b;">Belum ada data kru.</span>`;
        return;
    }

    let normForm = normalizeCrewRolesMap(Array.from(window._selectedKruMuatKeluarIds), window._selectedKruMuatKeluarRoles);
    window._selectedKruMuatKeluarRoles = { ...normForm.roleMap };

    let headerRow = `
        <div style="width:100%; display:flex; justify-content:space-between; align-items:center; gap:5px; flex-wrap:wrap; margin-bottom:5px;">
            <div style="display:flex; gap:4px; flex-wrap:wrap; font-size:9.5px; font-weight:800;">
                <span style="background:#dbeafe; color:#1e40af; padding:2px 6px; border-radius:6px;">Sopir: ${normForm.sopirId ? 1 : 0}/1</span>
                <span style="background:#e0f2fe; color:#0369a1; padding:2px 6px; border-radius:6px;">Kernek: ${normForm.kernekIds.length}/2</span>
                <span style="background:#fef3c7; color:#b45309; padding:2px 6px; border-radius:6px;">Muat Saja: ${normForm.muatSajaIds.length}</span>
            </div>
            <div style="display:flex; gap:4px; flex-wrap:wrap;">
                <button type="button" onclick="terapkanDefaultArmadaFormKeluar('D 8707 UE')"
                    style="background:#eff6ff; color:#1d4ed8; border:1px solid #bfdbfe; border-radius:6px; padding:2px 6px; font-size:9.5px; font-weight:800; cursor:pointer;">Default D 8707</button>
                <button type="button" onclick="terapkanDefaultArmadaFormKeluar('D 8142 UK')"
                    style="background:#fff7ed; color:#c2410c; border:1px solid #fed7aa; border-radius:6px; padding:2px 6px; font-size:9.5px; font-weight:800; cursor:pointer;">Default D 8142</button>
            </div>
        </div>
    `;

    let chipsHtml = eligible.map(u => {
        let isSel = window._selectedKruMuatKeluarIds.has(u.id);
        let assignedRole = window._selectedKruMuatKeluarRoles[u.id] || 'muat_saja';
        let badgeBg = assignedRole === 'sopir' ? '#1d4ed8' : (assignedRole === 'kernek' ? '#e0f2fe' : '#fef3c7');
        let badgeColor = assignedRole === 'sopir' ? '#ffffff' : (assignedRole === 'kernek' ? '#0369a1' : '#b45309');
        let badgeLabel = assignedRole === 'sopir' ? 'Sopir' : (assignedRole === 'kernek' ? 'Kernek' : 'Muat Saja');
        let roleBadge = isSel
            ? `<span onclick="event.stopPropagation(); cycleRoleKruMuatKeluar(${u.id})" title="Ketuk ganti peran: Sopir / Kernek / Muat Saja"
                style="margin-left:2px; padding:1px 6px; border-radius:8px; font-size:9px; font-weight:800; background:${badgeBg}; color:${badgeColor};">${badgeLabel}</span>`
            : '';
        return `
            <button type="button" onclick="toggleKruMuatKeluarChip(${u.id})"
                style="border:1.5px solid ${isSel ? '#1d4ed8' : '#cbd5e1'}; background:${isSel ? '#dbeafe' : '#ffffff'}; color:${isSel ? '#1e3a8a' : '#334155'}; padding:5px 9px; border-radius:16px; font-size:11px; font-weight:700; cursor:pointer; display:inline-flex; align-items:center; gap:4px;">
                <span class="material-symbols-outlined" style="font-size:14px; color:${isSel ? '#1d4ed8' : '#94a3b8'};">${isSel ? 'check_circle' : 'radio_button_unchecked'}</span>
                <span>${u.nama}</span>
                ${roleBadge}
            </button>
        `;
    }).join('');

    box.innerHTML = headerRow + chipsHtml;
}

function toggleKruMuatKeluarChip(uid) {
    let id = Number(uid);
    if (window._selectedKruMuatKeluarIds.has(id)) {
        window._selectedKruMuatKeluarIds.delete(id);
        delete window._selectedKruMuatKeluarRoles[id];
    } else {
        window._selectedKruMuatKeluarIds.add(id);
        let uObj = (window.tripState?.cachedUsers || []).find(u => Number(u.id) === id);
        let defRole = getUserDefaultTripRole(uObj?.role);
        let curNorm = normalizeCrewRolesMap(Array.from(window._selectedKruMuatKeluarIds).filter(x => x !== id), window._selectedKruMuatKeluarRoles);
        if (defRole === 'sopir') {
            if (!curNorm.sopirId) window._selectedKruMuatKeluarRoles[id] = 'sopir';
            else if (curNorm.kernekIds.length < 2) window._selectedKruMuatKeluarRoles[id] = 'kernek';
            else window._selectedKruMuatKeluarRoles[id] = 'muat_saja';
        } else if (defRole === 'kernek') {
            if (curNorm.kernekIds.length < 2) window._selectedKruMuatKeluarRoles[id] = 'kernek';
            else window._selectedKruMuatKeluarRoles[id] = 'muat_saja';
        } else {
            window._selectedKruMuatKeluarRoles[id] = 'muat_saja';
        }
    }
    renderKruMuatKeluarChips();
}

function cycleRoleKruMuatKeluar(uid) {
    let id = Number(uid);
    if (!window._selectedKruMuatKeluarIds.has(id)) return;
    let curRole = window._selectedKruMuatKeluarRoles[id] || 'muat_saja';
    let curNorm = normalizeCrewRolesMap(Array.from(window._selectedKruMuatKeluarIds), window._selectedKruMuatKeluarRoles);
    if (curRole === 'sopir') {
        window._selectedKruMuatKeluarRoles[id] = (curNorm.kernekIds.length < 2) ? 'kernek' : 'muat_saja';
    } else if (curRole === 'kernek') {
        window._selectedKruMuatKeluarRoles[id] = 'muat_saja';
    } else {
        if (!curNorm.sopirId) window._selectedKruMuatKeluarRoles[id] = 'sopir';
        else if (curNorm.kernekIds.length < 2) window._selectedKruMuatKeluarRoles[id] = 'kernek';
        else {
            window._selectedKruMuatKeluarRoles[curNorm.sopirId] = 'muat_saja';
            window._selectedKruMuatKeluarRoles[id] = 'sopir';
        }
    }
    renderKruMuatKeluarChips();
}

function terapkanDefaultArmadaFormKeluar(armadaPlat) {
    let defArm = getDefaultCrewByArmada(armadaPlat);
    if (!defArm || defArm.allIds.length === 0) {
        return alert(`Default kru untuk ${armadaPlat} belum ditemukan di daftar user.`);
    }
    window._selectedKruMuatKeluarIds = new Set(defArm.allIds);
    window._selectedKruMuatKeluarRoles = { ...defArm.roleMap };
    renderKruMuatKeluarChips();
}

function resetKruMuatKeluarSelection() {
    window._selectedKruMuatKeluarIds.clear();
    window._selectedKruMuatKeluarRoles = {};
    renderKruMuatKeluarChips();
}

// ====================================================================
// VALIDASI KETAT BERANGKAT & SELESAI (MODAL INTERAKTIF BERBASIS PROMISE)
// ====================================================================
window._cblShortTripWarnedMap = window._cblShortTripWarnedMap || {};

function bukaModalValidasiTripCBL(opts) {
    return new Promise((resolve) => {
        document.getElementById('modal-validasi-trip-cbl')?.remove();
        let wrap = document.createElement('div');
        wrap.id = 'modal-validasi-trip-cbl';
        wrap.style.cssText = 'position:fixed; inset:0; background:rgba(15,23,42,0.68); backdrop-filter:blur(4px); -webkit-backdrop-filter:blur(4px); z-index:10095; display:flex; align-items:center; justify-content:center; padding:16px; box-sizing:border-box;';

        let accentBg = opts.accentBg || '#fef3c7';
        let accentColor = opts.accentColor || '#b45309';
        let iconName = opts.icon || 'warning';

        let btnsHtml = (opts.options || []).map((opt, idx) => `
            <button type="button" data-val-idx="${idx}"
                style="width:100%; padding:10px 12px; border-radius:10px; border:${opt.border || '1.5px solid #cbd5e1'}; background:${opt.bg || '#ffffff'}; color:${opt.color || '#0f172a'}; font-size:12px; font-weight:800; cursor:pointer; display:flex; align-items:center; justify-content:center; gap:6px; text-align:center;">
                ${opt.icon ? `<span class="material-symbols-outlined" style="font-size:16px;">${opt.icon}</span>` : ''}
                <span>${opt.label}</span>
            </button>
        `).join('');

        let customReasonHtml = opts.allowCustomReason ? `
            <div style="margin-top:4px; padding-top:8px; border-top:1px dashed #e2e8f0; text-align:left;">
                <label for="input-alasan-custom-trip-cbl" style="display:block; font-size:11px; font-weight:700; color:#475569; margin-bottom:5px;">
                    ${opts.customReasonLabel || 'Atau tulis catatan alasan lainnya:'}
                </label>
                <div style="display:flex; gap:6px; align-items:stretch;">
                    <input type="text" id="input-alasan-custom-trip-cbl"
                        placeholder="${opts.customReasonPlaceholder || 'Contoh: Sinyal susah / kendala di jalan...'}"
                        style="flex:1; padding:9px 10px; border-radius:9px; border:1px solid #cbd5e1; font-size:12px; background:#ffffff; color:#0f172a; box-sizing:border-box;" />
                    <button type="button" id="btn-kirim-custom-validasi-trip-cbl"
                        style="padding:9px 12px; border-radius:9px; border:none; background:#15803d; color:#ffffff; font-size:11.5px; font-weight:800; cursor:pointer; white-space:nowrap;">
                        Kirim
                    </button>
                </div>
                <div id="err-alasan-custom-trip-cbl" style="display:none; font-size:10.5px; color:#dc2626; font-weight:700; margin-top:4px;">
                    Mohon isi catatan minimal 3 karakter terlebih dahulu.
                </div>
            </div>
        ` : '';

        wrap.innerHTML = `
            <div class="cbl-modal-card" style="background:#ffffff; border-radius:18px; width:100%; max-width:396px; padding:18px; box-shadow:0 22px 48px rgba(15,23,42,0.32); border:1px solid #e2e8f0; text-align:center;">
                <div style="width:48px; height:48px; border-radius:13px; background:${accentBg}; color:${accentColor}; display:inline-flex; align-items:center; justify-content:center; margin-bottom:8px;">
                    <span class="material-symbols-outlined" style="font-size:26px;">${iconName}</span>
                </div>
                <div style="font-size:15px; font-weight:800; color:#0f172a; margin-bottom:6px;">${opts.title || 'Konfirmasi'}</div>
                <div style="font-size:12px; color:#475569; line-height:1.5; margin-bottom:14px; text-align:left; background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px; padding:10px 12px;">${opts.message || ''}</div>
                <div style="display:flex; flex-direction:column; gap:7px;">
                    ${btnsHtml}
                    ${customReasonHtml}
                    <button type="button" id="btn-batal-validasi-trip-cbl"
                        style="width:100%; padding:10px 12px; border-radius:10px; border:1px solid #e2e8f0; background:#f8fafc; color:#475569; font-size:12px; font-weight:800; cursor:pointer; margin-top:2px;">
                        ${opts.cancelLabel || 'Batal'}
                    </button>
                </div>
            </div>
        `;

        let finish = (res) => {
            wrap.remove();
            resolve(res);
        };

        wrap.querySelectorAll('[data-val-idx]').forEach(btn => {
            btn.addEventListener('click', () => {
                let idx = Number(btn.getAttribute('data-val-idx'));
                let picked = (opts.options || [])[idx];
                finish(picked ? { proceed: true, value: picked.value, alasan: picked.value } : { proceed: false });
            });
        });

        let customInput = wrap.querySelector('#input-alasan-custom-trip-cbl');
        let customBtn = wrap.querySelector('#btn-kirim-custom-validasi-trip-cbl');
        let customErr = wrap.querySelector('#err-alasan-custom-trip-cbl');
        const submitCustom = () => {
            let txt = String(customInput?.value || '').trim();
            if (txt.length < 3) {
                if (customErr) customErr.style.display = 'block';
                customInput?.focus();
                return;
            }
            finish({ proceed: true, value: txt, alasan: txt, isCustom: true });
        };
        customBtn?.addEventListener('click', submitCustom);
        customInput?.addEventListener('keydown', (ev) => {
            if (ev.key === 'Enter') { ev.preventDefault(); submitCustom(); }
            else if (customErr) customErr.style.display = 'none';
        });

        wrap.querySelector('#btn-batal-validasi-trip-cbl')?.addEventListener('click', () => finish({ proceed: false }));
        document.body.appendChild(wrap);
    });
}

// VALIDASI KETAT #3: Konfirmasi Berangkat di Luar Area Gudang (> 250m)
async function validasiGpsBerangkatGudang(gpsStart, relasiText) {
    if (!gpsStart || gpsStart.isFallback) return { proceed: true, alasan: null };
    let jarakKm = hitungHaversineKm(LAT_GUDANG_CBL, LNG_GUDANG_CBL, gpsStart.lat, gpsStart.lng);
    if (jarakKm <= 0.25) return { proceed: true, alasan: null };

    let jarakLabel = jarakKm >= 1
        ? `${jarakKm.toFixed(1)} km`
        : `${Math.round(jarakKm * 1000)} meter`;

    return await bukaModalValidasiTripCBL({
        icon: 'wrong_location',
        accentBg: '#fef3c7',
        accentColor: '#b45309',
        title: 'Konfirmasi Berangkat di Luar Area Gudang',
        message: `Posisi HP Anda terdeteksi <b>${jarakLabel} dari Gudang CBL</b> saat konfirmasi berangkat untuk <b>${relasiText}</b>.<br><br>Pilih alasan keberangkatan di luar area gudang:`,
        options: [
            {
                label: 'Memang 2 rit sekaligus',
                value: 'Memang 2 rit sekaligus',
                icon: 'repeat',
                bg: '#eff6ff', color: '#1d4ed8', border: '1.5px solid #93c5fd'
            },
            {
                label: 'Ambil dari gudang lainnya',
                value: 'Ambil dari gudang lainnya',
                icon: 'warehouse',
                bg: '#f0fdf4', color: '#15803d', border: '1.5px solid #86efac'
            },
            {
                label: 'Lupa konfirmasi berangkat waktu di gudang',
                value: 'Lupa konfirmasi berangkat waktu di gudang',
                icon: 'history',
                bg: '#fef3c7', color: '#92400e', border: '1.5px solid #fcd34d'
            }
        ],
        allowCustomReason: true,
        customReasonLabel: 'Atau tulis catatan alasan lainnya:',
        customReasonPlaceholder: 'Tulis alasan keberangkatan di luar gudang...',
        cancelLabel: 'Batal'
    });
}

// VALIDASI KETAT #2: Durasi < 3 menit (Percobaan pertama DITOLAK + pilihan dekat gudang / lupa laporan berangkat / catatan sendiri)
async function validasiDurasiSelesaiCBL(warnKey, durasiMs, targetRelasi) {
    let totalDetik = Math.max(1, Math.floor(durasiMs / 1000));
    let mnt = Math.floor(totalDetik / 60);
    let dtk = totalDetik % 60;
    let durasiStr = mnt > 0 ? `${mnt} menit ${dtk} detik` : `${dtk} detik`;

    const quickReasonOptions = [
        {
            label: 'Lokasi Pengantaran dekat gudang',
            value: 'Lokasi Pengantaran dekat gudang',
            icon: 'near_me',
            bg: '#fffbeb', color: '#92400e', border: '1px solid #fde68a'
        },
        {
            label: 'Lupa laporan berangkat (baru klik di tujuan)',
            value: 'Lupa laporan berangkat (baru klik saat sampai tujuan)',
            icon: 'history',
            bg: '#f8fafc', color: '#1e293b', border: '1px solid #cbd5e1'
        }
    ];

    // Percobaan pertama: tahan / tolak terlebih dahulu
    if (!window._cblShortTripWarnedMap[warnKey]) {
        window._cblShortTripWarnedMap[warnKey] = true;
        let firstRes = await bukaModalValidasiTripCBL({
            icon: 'timer_off',
            accentBg: '#fee2e2',
            accentColor: '#dc2626',
            title: 'Waktu Pengantaran Kurang dari 3 Menit!',
            message: `Pengantaran ke <b>${targetRelasi}</b> baru berjalan <b>${durasiStr}</b> sejak berangkat.<br><br>Percobaan pertama ditahan otomatis untuk mencegah salah klik. Pilih alasan jika memang sudah sampai, atau pilih <b>Batal</b> agar pengiriman tetap berjalan.`,
            options: quickReasonOptions,
            allowCustomReason: true,
            customReasonLabel: 'Atau isi catatan alasan lainnya:',
            customReasonPlaceholder: 'Contoh: HP mati / sinyal hilang saat berangkat...',
            cancelLabel: 'Batal — Lanjutkan Pengiriman ke Lokasi'
        });

        if (!firstRes || !firstRes.proceed) {
            return { proceed: false };
        }

        let alasanDipilih = firstRes.alasan || 'Lokasi Pengantaran dekat gudang';
        let alasanEsc = String(alasanDipilih).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

        // Konfirmasi kedua agar benar-benar yakin (tidak lolos di percobaan pertama)
        let secondRes = await bukaModalValidasiTripCBL({
            icon: 'verified_user',
            accentBg: '#fef3c7',
            accentColor: '#b45309',
            title: 'Konfirmasi Ulang Pengantaran Cepat',
            message: `Yakin pakan untuk <b>${targetRelasi}</b> benar-benar sudah selesai diturunkan?<br><br>Catatan yang akan tersimpan di laporan Admin:<br><b>"${alasanEsc}"</b>`,
            options: [
                {
                    label: 'Ya, Konfirmasi Selesai Sekarang',
                    value: alasanDipilih,
                    icon: 'check_circle',
                    bg: '#15803d', color: '#ffffff', border: 'none'
                }
            ],
            cancelLabel: 'Batal — Lanjutkan Pengiriman ke Lokasi'
        });
        if (!secondRes || !secondRes.proceed) return { proceed: false };
        return { proceed: true, alasan: secondRes.alasan };
    }

    // Percobaan berikutnya: tetap minta pilih alasan atau isi catatan sendiri
    let resNext = await bukaModalValidasiTripCBL({
        icon: 'schedule',
        accentBg: '#fef3c7',
        accentColor: '#b45309',
        title: `Durasi Pengantaran Baru ${durasiStr}`,
        message: `Konfirmasi ulang untuk <b>${targetRelasi}</b>. Pilih alasan atau tulis catatan, atau batal untuk melanjutkan perjalanan:`,
        options: quickReasonOptions,
        allowCustomReason: true,
        customReasonLabel: 'Atau isi catatan alasan lainnya:',
        customReasonPlaceholder: 'Contoh: HP mati / sinyal hilang saat berangkat...',
        cancelLabel: 'Batal — Lanjutkan Pengiriman ke Lokasi'
    });
    return resNext || { proceed: false };
}

// VALIDASI KETAT #1: Konfirmasi Selesai di Area Gudang (< 200m)
async function validasiSelesaiDiAreaGudangCBL(jarakMeter, targetRelasi) {
    return await bukaModalValidasiTripCBL({
        icon: 'warehouse',
        accentBg: '#fee2e2',
        accentColor: '#b91c1c',
        title: 'Peringatan: Posisi Masih di Area Gudang!',
        message: `GPS HP Anda terdeteksi masih berada di area gudang (<b>${jarakMeter} meter dari Gudang CBL</b>) saat menekan Selesai untuk <b>${targetRelasi}</b>.<br><br>Apakah pakan benar-benar sudah sampai di lokasi konsumen?`,
        options: [
            {
                label: 'Ya, Lokasi Pengantaran dekat gudang',
                value: 'Lokasi Pengantaran dekat gudang',
                icon: 'near_me',
                bg: '#fef3c7', color: '#92400e', border: '1.5px solid #fcd34d'
            },
            {
                label: 'Lupa klik selesai saat di kandang',
                value: 'Lupa klik selesai saat di kandang',
                icon: 'history',
                bg: '#eff6ff', color: '#1d4ed8', border: '1.5px solid #93c5fd'
            }
        ],
        cancelLabel: 'Batal — Lanjutkan Pengiriman ke Lokasi'
    });
}

// ====================================================================
// POP-UP "ORDER MASUK!" ALA GOJEK (HANYA UNTUK KRU PENGANTAR TERLIBAT)
// ====================================================================
window._activeOrderMasukPopupData = null;

function tampilkanPopupOrderMasukGojek(orderData) {
    if (!orderData || !orderData.tripId) return;
    let myUid = Number(window.activeUserId || 0);
    let antarIds = Array.isArray(orderData.kruAntarIds) ? orderData.kruAntarIds.map(Number).filter(n => n > 0) : [];

    // FILTER KETAT: hanya muncul ke kru yang ikut mengantar (Sopir & Kernek di order ini)
    if (!orderData.forceShow && (myUid <= 0 || !antarIds.includes(myUid))) return;

    window._activeOrderMasukPopupData = orderData;
    document.getElementById('modal-order-masuk-gojek-cbl')?.remove();

    try {
        let notifSound = new Audio('notifdatamasuk.mp3');
        notifSound.play().catch(() => { });
    } catch (e) { }

    let nf = new Intl.NumberFormat('id-ID');
    let wrap = document.createElement('div');
    wrap.id = 'modal-order-masuk-gojek-cbl';
    wrap.dataset.tripId = String(orderData.tripId);
    wrap.style.cssText = 'position:fixed; inset:0; background:rgba(15,23,42,0.78); backdrop-filter:blur(3px); z-index:10092; display:flex; align-items:center; justify-content:center; padding:16px; box-sizing:border-box;';
    wrap.innerHTML = `
        <div style="background:#ffffff; border-radius:18px; width:100%; max-width:390px; overflow:hidden; box-shadow:0 24px 48px rgba(0,0,0,0.4);">
            <div style="background:linear-gradient(135deg,#15803d,#166534); color:#ffffff; padding:14px 16px; display:flex; justify-content:space-between; align-items:center;">
                <div>
                    <div style="font-size:11px; font-weight:800; letter-spacing:0.6px; opacity:0.9; display:flex; align-items:center; gap:5px;">
                        <span class="material-symbols-outlined" style="font-size:16px;">notifications_active</span> ORDER PENGIRIMAN MASUK
                    </div>
                    <div style="font-size:15px; font-weight:800; margin-top:2px;">${orderData.relasi || 'Konsumen'}</div>
                </div>
                <span style="background:rgba(255,255,255,0.2); padding:3px 9px; border-radius:99px; font-size:10.5px; font-weight:800;">${orderData.cabang || 'PM'}</span>
            </div>
            <div style="padding:15px 16px;">
                <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; margin-bottom:10px;">
                    <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px; padding:8px 10px;">
                        <div style="font-size:10px; color:#64748b; font-weight:700;">Total Orderan</div>
                        <div style="font-size:14px; font-weight:800; color:#0f172a;">${nf.format(parseFloat(orderData.totalKg) || 0)} Kg</div>
                    </div>
                    <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px; padding:8px 10px;">
                        <div style="font-size:10px; color:#64748b; font-weight:700;">Armada</div>
                        <div style="font-size:13px; font-weight:800; color:#1d4ed8;">${orderData.armadaLabel || orderData.armada || '-'}</div>
                    </div>
                </div>
                <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px; padding:9px 11px; margin-bottom:10px; font-size:11.5px; color:#334155; line-height:1.5;">
                    <div><b>Kru Antar:</b> ${orderData.kruAntarLabel || '-'}</div>
                    ${orderData.kruMuatLabel ? `<div style="font-size:10.5px; color:#b45309; margin-top:2px;"><b>Ikut Muat Saja:</b> ${orderData.kruMuatLabel}</div>` : ''}
                </div>
                <div style="background:#dcfce7; border:1.5px solid #86efac; border-radius:12px; padding:10px 12px; text-align:center; margin-bottom:14px;">
                    <div style="font-size:10.5px; color:#166534; font-weight:700;">Estimasi Insentif Anda</div>
                    <div style="font-size:18px; font-weight:900; color:#15803d;">+Rp ${nf.format(orderData.estPerOrg || 0)} / org</div>
                </div>
                <div id="order-masuk-gojek-status-banner" class="hidden" style="background:#eff6ff; border:1px solid #93c5fd; color:#1e40af; border-radius:10px; padding:9px 11px; font-size:11.5px; font-weight:800; margin-bottom:10px; text-align:center;"></div>
                <div style="display:flex; flex-direction:column; gap:8px;">
                    <button type="button" id="btn-order-masuk-berangkat" onclick="eksekusiBerangkatDariPopupOrder(${orderData.tripId})"
                        style="width:100%; padding:12px 14px; border-radius:11px; border:none; background:linear-gradient(135deg,#2563eb,#1d4ed8); color:#ffffff; font-size:13px; font-weight:800; cursor:pointer; display:flex; align-items:center; justify-content:center; gap:6px; box-shadow:0 4px 12px rgba(37,99,235,0.3);">
                        <span class="material-symbols-outlined" style="font-size:19px;">local_shipping</span> Langsung Berangkat
                    </button>
                    <button type="button" onclick="cekOrderDariPopupOrder(${orderData.tripId})"
                        style="width:100%; padding:10px 14px; border-radius:11px; border:1.5px solid #cbd5e1; background:#ffffff; color:#334155; font-size:12.5px; font-weight:800; cursor:pointer; display:flex; align-items:center; justify-content:center; gap:6px;">
                        <span class="material-symbols-outlined" style="font-size:17px;">assignment</span> Cek Orderan di Aplikasi
                    </button>
                </div>
            </div>
        </div>
    `;
    document.body.appendChild(wrap);
}

function tutupPopupOrderMasukGojek() {
    document.getElementById('modal-order-masuk-gojek-cbl')?.remove();
    window._activeOrderMasukPopupData = null;
}

function handleRealtimeOrderMasukKru(payloadData) {
    if (!payloadData || !payloadData.tripId) return;
    tampilkanPopupOrderMasukGojek(payloadData);
    // Segarkan antrean secara diam-diam di background bila berada di portal kru
    if (typeof refreshAntreanDriver === 'function') {
        refreshAntreanDriver(true);
    }
}

function handleRealtimeTripBerangkatConfirmed(payloadData) {
    if (!payloadData) return;
    let popupEl = document.getElementById('modal-order-masuk-gojek-cbl');
    let openTripId = popupEl ? Number(popupEl.dataset.tripId || 0) : 0;
    let confirmedIds = Array.isArray(payloadData.tripIds) ? payloadData.tripIds.map(Number) : [];
    if (popupEl && openTripId > 0 && confirmedIds.includes(openTripId)) {
        let banner = document.getElementById('order-masuk-gojek-status-banner');
        let btnGo = document.getElementById('btn-order-masuk-berangkat');
        if (banner) {
            banner.innerText = `✅ Order ini sudah dikonfirmasi berangkat oleh ${payloadData.berangkatOleh || 'kru lain'} (${payloadData.jamWib || ''} WIB).`;
            banner.classList.remove('hidden');
        }
        if (btnGo) {
            btnGo.disabled = true;
            btnGo.style.opacity = '0.5';
            btnGo.innerHTML = `<span class="material-symbols-outlined" style="font-size:18px;">check_circle</span> Sudah Dikonfirmasi Berangkat`;
        }
        setTimeout(() => { tutupPopupOrderMasukGojek(); }, 3500);
    }
    if (typeof refreshAntreanDriver === 'function') {
        refreshAntreanDriver(true);
    }
}

async function eksekusiBerangkatDariPopupOrder(tripId) {
    let btnGo = document.getElementById('btn-order-masuk-berangkat');
    if (btnGo) { btnGo.disabled = true; btnGo.innerText = 'Memeriksa antrean & GPS...'; }
    try {
        await refreshAntreanDriver(true);
        let targetGroup = (window._portalKruState?.waitingGroups || []).find(g =>
            Array.isArray(g.tripIds) && g.tripIds.map(Number).includes(Number(tripId))
        );
        tutupPopupOrderMasukGojek();
        if (!targetGroup) {
            // Cek status di DB barangkali sudah dikonfirmasi kru lain
            let resCek = await fetch(`${SUPA_URL}/rest/v1/trip_pengiriman?id=eq.${encodeURIComponent(tripId)}&select=status_trip,berangkat_oleh,waktu_berangkat`, {
                headers: { 'apikey': SUPA_ANON_KEY, 'Authorization': `Bearer ${SUPA_ANON_KEY}` }
            });
            let rows = resCek.ok ? await resCek.json().catch(() => []) : [];
            let tr = rows && rows[0];
            if (tr && tr.status_trip !== 'MENUNGGU_KRU') {
                let jam = tr.waktu_berangkat ? ` pada ${formatJamWibSafe(tr.waktu_berangkat)} WIB` : '';
                alert(`✅ Order ini sudah dikonfirmasi ${tr.status_trip === 'SELESAI' ? 'selesai' : 'berangkat'} oleh ${tr.berangkat_oleh || 'kru lain'}${jam}.`);
            } else {
                alert("Order belum tampil di antrean. Silakan cek di tab Antrean Pengiriman.");
            }
            if (typeof pindahDriverTab === 'function') pindahDriverTab('order');
            return;
        }
        if (typeof pindahDriverTab === 'function') pindahDriverTab('order');
        await mulaiAntarLangsungDenganKruDO(targetGroup.groupKey, Boolean(targetGroup.isMandiri));
    } catch (err) {
        alert("Gagal memproses keberangkatan: " + err.message);
    }
}

async function cekOrderDariPopupOrder(tripId) {
    tutupPopupOrderMasukGojek();
    if (typeof pindahDriverTab === 'function') {
        pindahDriverTab('order');
    } else if (typeof refreshAntreanDriver === 'function') {
        await refreshAntreanDriver(true);
    }
}

// Tangani deep-link dari klik Notifikasi Push (?go=driver&trip=...&action=berangkat)
async function handleDeepLinkNotifDriverCBL(urlStr, forcedAction = '') {
    try {
        let u = new URL(urlStr || window.location.href, window.location.origin);
        let go = u.searchParams.get('go');
        let tabParam = u.searchParams.get('tab') || 'order';
        let tripParam = Number(u.searchParams.get('trip') || 0);
        let actionParam = forcedAction || u.searchParams.get('action') || '';
        if (go !== 'driver' && !tripParam) return;

        // Bersihkan query URL agar tidak terulang saat reload manual
        if (window.location.search.includes('go=driver') || window.location.search.includes('trip=')) {
            try { window.history.replaceState({}, document.title, window.location.pathname); } catch (e) { }
        }

        if (typeof pindahDriverTab === 'function') pindahDriverTab(tabParam);
        if (tabParam === 'armada') {
            if (typeof loadArmadaDriver === 'function') await loadArmadaDriver();
            return;
        }
        await refreshAntreanDriver(true);

        if (tripParam > 0) {
            let targetGroup = (window._portalKruState?.waitingGroups || []).find(g =>
                Array.isArray(g.tripIds) && g.tripIds.map(Number).includes(tripParam)
            );
            if (!targetGroup) {
                let resCek = await fetch(`${SUPA_URL}/rest/v1/trip_pengiriman?id=eq.${encodeURIComponent(tripParam)}&select=status_trip,berangkat_oleh,waktu_berangkat`, {
                    headers: { 'apikey': SUPA_ANON_KEY, 'Authorization': `Bearer ${SUPA_ANON_KEY}` }
                });
                let rows = resCek.ok ? await resCek.json().catch(() => []) : [];
                let tr = rows && rows[0];
                if (tr && tr.status_trip !== 'MENUNGGU_KRU') {
                    let jam = tr.waktu_berangkat ? ` pada ${formatJamWibSafe(tr.waktu_berangkat)} WIB` : '';
                    alert(`✅ Order ini sudah dikonfirmasi ${tr.status_trip === 'SELESAI' ? 'selesai' : 'berangkat'} oleh ${tr.berangkat_oleh || 'kru lain'}${jam}.`);
                }
                return;
            }
            if (actionParam === 'berangkat') {
                await mulaiAntarLangsungDenganKruDO(targetGroup.groupKey, Boolean(targetGroup.isMandiri));
            } else {
                let splitG = getTripKruSplit(targetGroup.trips[0]);
                let uMap = {};
                (window.tripState?.cachedUsers || []).forEach(x => { if (x && x.id) uMap[Number(x.id)] = x.nama; });
                let nKruBagi = Math.max(1, targetGroup.kruIds.length);
                tampilkanPopupOrderMasukGojek({
                    tripId: tripParam,
                    relasi: targetGroup.relasiText,
                    cabang: targetGroup.cabang,
                    totalKg: targetGroup.totalKg,
                    armada: targetGroup.armadaText,
                    armadaLabel: targetGroup.armadaText,
                    kruAntarIds: splitG.antarIds,
                    kruAntarLabel: splitG.antarIds.map(id => uMap[id] || `Kru #${id}`).join(', '),
                    kruMuatLabel: splitG.muatSajaIds.map(id => uMap[id] || `Kru #${id}`).join(', '),
                    estPerOrg: Math.floor((targetGroup.poolRp || 0) / nKruBagi),
                    poolRp: targetGroup.poolRp || 0,
                    forceShow: true
                });
            }
        }
    } catch (e) {
        console.warn("Deep-link notif driver error:", e);
    }
}

if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('message', (event) => {
        if (event.data && event.data.type === 'CBL_NOTIF_OPEN') {
            handleDeepLinkNotifDriverCBL(event.data.url, event.data.action || '');
        }
    });
}

window.cycleRoleKruMuatKeluar = cycleRoleKruMuatKeluar;
window.terapkanDefaultArmadaFormKeluar = terapkanDefaultArmadaFormKeluar;
window.tampilkanPopupOrderMasukGojek = tampilkanPopupOrderMasukGojek;
window.tutupPopupOrderMasukGojek = tutupPopupOrderMasukGojek;
window.handleRealtimeOrderMasukKru = handleRealtimeOrderMasukKru;
window.handleRealtimeTripBerangkatConfirmed = handleRealtimeTripBerangkatConfirmed;
window.eksekusiBerangkatDariPopupOrder = eksekusiBerangkatDariPopupOrder;
window.cekOrderDariPopupOrder = cekOrderDariPopupOrder;
window.handleDeepLinkNotifDriverCBL = handleDeepLinkNotifDriverCBL;
window.validasiGpsBerangkatGudang = validasiGpsBerangkatGudang;
window.validasiDurasiSelesaiCBL = validasiDurasiSelesaiCBL;
window.validasiSelesaiDiAreaGudangCBL = validasiSelesaiDiAreaGudangCBL;

window.formatArmadaShortLabel = formatArmadaShortLabel;
window.renderKruBongkarMasukChips = renderKruBongkarMasukChips;
window.toggleKruBongkarMasukChip = toggleKruBongkarMasukChip;
window.resetKruBongkarMasukSelection = resetKruBongkarMasukSelection;
window.renderKruMuatKeluarChips = renderKruMuatKeluarChips;
window.toggleKruMuatKeluarChip = toggleKruMuatKeluarChip;
window.resetKruMuatKeluarSelection = resetKruMuatKeluarSelection;
window.overrideSelesaiTripAdmin = overrideSelesaiTripAdmin;
window.hapusTripDariAuditAdmin = hapusTripDariAuditAdmin;
window.renderAdminRankingKinerjaKru = renderAdminRankingKinerjaKru;
window.setAdminRankingPeriode = setAdminRankingPeriode;
window.setAdminRankingRole = setAdminRankingRole;
window.setAdminRankingSort = setAdminRankingSort;
window.bukaModalRaporKinerjaKru = bukaModalRaporKinerjaKru;
window.tutupModalRaporKinerjaKru = tutupModalRaporKinerjaKru;
window.salinRingkasanWaRaporKru = salinRingkasanWaRaporKru;
window.cetakPdfRaporKinerjaKru = cetakPdfRaporKinerjaKru;
window.cekDanRenderBannerGpsDriver = cekDanRenderBannerGpsDriver;
window.mintaIzinGpsSekarang = mintaIzinGpsSekarang;
window.bukaModalSelesaiDaruratGps = bukaModalSelesaiDaruratGps;
window.tutupModalSelesaiDaruratGps = tutupModalSelesaiDaruratGps;
window.cobaKunciGpsUlangDariModal = cobaKunciGpsUlangDariModal;
window.eksekusiSelesaiDaruratTanpaGps = eksekusiSelesaiDaruratTanpaGps;
window.gantiArmadaAktifDriver = gantiArmadaAktifDriver;

// ====================================================================
// ====================================================================
// LIVE ARMADA TRACKER DI MENU LAPORAN (ANIMASI MOBIL + ETA + MENUNGGU)
// ====================================================================
window._liveArmadaTrackerState = {
    openWaiting: false,
    lastFetchAt: 0,
    timerId: null,
    activeGroups: [],
    waitingGroups: []
};

function toggleLiveTrackerWaitingList() {
    window._liveArmadaTrackerState.openWaiting = !window._liveArmadaTrackerState.openWaiting;
    let el = document.getElementById('live-tracker-waiting-panel');
    if (el) el.classList.toggle('hidden', !window._liveArmadaTrackerState.openWaiting);
}
window.toggleLiveTrackerWaitingList = toggleLiveTrackerWaitingList;

function formatJamDariDate(dObj) {
    if (!dObj || isNaN(dObj.getTime())) return '-';
    return `${String(dObj.getHours()).padStart(2, '0')}.${String(dObj.getMinutes()).padStart(2, '0')}`;
}

async function loadLiveArmadaTrackerLaporan(force = false) {
    let box = document.getElementById('live-armada-tracker-box');
    if (!box) return;
    if (!navigator.onLine) {
        box.innerHTML = `
            <div style="display:flex; justify-content:space-between; align-items:center; font-size:11px; color:#92400e;">
                <span style="display:inline-flex; align-items:center; gap:5px; font-weight:700;">
                    <span class="material-symbols-outlined" style="font-size:15px;">wifi_off</span> Status armada offline (menunggu koneksi)
                </span>
            </div>
        `;
        return;
    }

    let nowMs = Date.now();
    if (!force && (nowMs - window._liveArmadaTrackerState.lastFetchAt) < 12000) return;
    window._liveArmadaTrackerState.lastFetchAt = nowMs;

    try {
        if (!window.tripState?.cachedUsers || window.tripState.cachedUsers.length === 0 || !window.tripState?.cachedRelasiMap || Object.keys(window.tripState.cachedRelasiMap).length === 0) {
            await loadMasterDataTrip();
        }

        let supaHeaders = { 'apikey': SUPA_ANON_KEY, 'Authorization': `Bearer ${SUPA_ANON_KEY}` };
        let res = await fetch(`${SUPA_URL}/rest/v1/trip_pengiriman?tanggal=gte.${CUTOFF_SHARING_KRU_DATE}&status_trip=in.(MENUNGGU_KRU,BERANGKAT)&order=tanggal.desc,created_at.desc`, {
            headers: supaHeaders
        });
        if (!res.ok) return;
        let rows = await res.json();
        let filtered = (Array.isArray(rows) ? rows : []).filter(tr => {
            if (!tr || tr.armada === KLAIM_KRU_ARMADA_SENTINEL) return false;
            if (typeof GPS_VERIFIED_REGISTRY_SENTINEL !== 'undefined' && tr.armada === GPS_VERIFIED_REGISTRY_SENTINEL) return false;
            let meta = getTripMetaInfo(tr);
            if (meta.isBongkarMasuk) return false;
            let isMandiri = (tr.armada === 'Ambil Mandiri' || String(tr.armada || '').toLowerCase().includes('ambil'));
            if (isMandiri && (meta.cabang === 'SPN' || meta.cabang === 'RPH')) return false;
            return true;
        });

        let berangkatTrips = filtered.filter(t => t.status_trip === 'BERANGKAT');
        let menungguTrips = filtered.filter(t => t.status_trip === 'MENUNGGU_KRU');

        let activeGroups = groupTripsIntoDOs(berangkatTrips);
        let waitingGroups = groupTripsIntoDOs(menungguTrips);
        window._liveArmadaTrackerState.activeGroups = activeGroups;
        window._liveArmadaTrackerState.waitingGroups = waitingGroups;

        renderLiveArmadaTrackerUI();

        // Auto-refresh setiap 60 detik agar menit berjalan & posisi mobil terus update
        if (!window._liveArmadaTrackerState.timerId) {
            window._liveArmadaTrackerState.timerId = setInterval(() => {
                let pageInput = document.getElementById('page-input');
                if (pageInput && !pageInput.classList.contains('hidden') && !document.hidden && navigator.onLine) {
                    loadLiveArmadaTrackerLaporan(true);
                }
            }, 60000);
        }
    } catch (e) {
        console.warn("Gagal memuat live armada tracker:", e);
    }
}
window.loadLiveArmadaTrackerLaporan = loadLiveArmadaTrackerLaporan;

function renderLiveArmadaTrackerUI() {
    let box = document.getElementById('live-armada-tracker-box');
    if (!box) return;

    let activeGroups = window._liveArmadaTrackerState.activeGroups || [];
    let waitingGroups = window._liveArmadaTrackerState.waitingGroups || [];
    let nf = new Intl.NumberFormat('id-ID');
    let userDict = {};
    (window.tripState?.cachedUsers || []).forEach(u => { userDict[u.id] = u.nama; });

    // Cek armada pickup pengantaran pakan yang standby di gudang (Truk D 8749 UA tidak ditampilkan di standby)
    let armadaKantor = [
        { key: '8707', label: 'Carry (8707)' },
        { key: '8142', label: 'Grand Max (8142)' }
    ];
    let activeArmadaStr = activeGroups.map(g => String(g.armadaText || '').toUpperCase()).join(' | ');
    let standbyList = armadaKantor.filter(a => !activeArmadaStr.includes(a.key));

    let waitingBtnHtml = waitingGroups.length > 0
        ? `<button type="button" onclick="toggleLiveTrackerWaitingList()"
            style="background:#fef3c7; color:#b45309; border:1px solid #fcd34d; border-radius:99px; padding:3px 9px; font-size:10.5px; font-weight:800; cursor:pointer; display:inline-flex; align-items:center; gap:4px;">
            <span class="material-symbols-outlined" style="font-size:13px;">schedule</span> Menunggu (${waitingGroups.length})
           </button>`
        : '';

    let waitingPanelHtml = '';
    if (waitingGroups.length > 0) {
        let rowsW = waitingGroups.map(g => {
            let kruTxt = (g.kruIds && g.kruIds.length > 0)
                ? g.kruIds.map(id => userDict[id] || `Kru #${id}`).join(', ')
                : 'Belum pilih kru';
            return `
                <div style="background:#fffbeb; border:1px solid #fde68a; border-radius:8px; padding:7px 9px; margin-top:6px; font-size:10.5px;">
                    <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; flex-wrap:wrap;">
                        <b style="color:#0f172a;">${g.relasiText} <span style="color:#15803d;">(${nf.format(g.totalKg)} Kg)</span></b>
                        <span style="background:#fff; border:1px solid #fcd34d; color:#92400e; padding:1px 6px; border-radius:5px; font-size:9.5px; font-weight:800;">${g.armadaText}</span>
                    </div>
                    ${g.pakanSummary ? `<div style="color:#475569; margin-top:2px;">${g.pakanSummary}</div>` : ''}
                    <div style="color:#64748b; margin-top:2px; display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                        <span>Gudang ${g.cabang || 'PM'}</span> • <span>Kru: <b>${kruTxt}</b></span>
                    </div>
                </div>
            `;
        }).join('');
        waitingPanelHtml = `
            <div id="live-tracker-waiting-panel" class="${window._liveArmadaTrackerState.openWaiting ? '' : 'hidden'}"
                style="margin-top:8px; padding-top:8px; border-top:1px dashed #e2e8f0;">
                <div style="font-size:10.5px; font-weight:800; color:#92400e; display:flex; justify-content:space-between; align-items:center;">
                    <span>Daftar DO Menunggu Berangkat (${waitingGroups.length})</span>
                    <button type="button" onclick="toggleLiveTrackerWaitingList()" style="background:none; border:none; color:#92400e; font-size:10px; font-weight:700; cursor:pointer; text-decoration:underline;">Tutup</button>
                </div>
                ${rowsW}
            </div>
        `;
    }

    if (activeGroups.length === 0) {
        let standbyTxt = standbyList.map(s => s.label).join(', ');
        box.style.background = '#f0fdf4';
        box.style.borderColor = '#bbf7d0';
        box.innerHTML = `
            <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:nowrap;">
                <div style="display:flex; align-items:center; gap:7px; font-size:11.5px; color:#166534; font-weight:700; min-width:0; flex:1;">
                    <span class="cbl-live-dot" style="flex-shrink:0;"></span>
                    <span style="line-height:1.35;">Standby: <b>${standbyTxt}</b></span>
                </div>
                <div style="display:flex; align-items:center; gap:5px; flex-shrink:0;">
                    ${waitingBtnHtml}
                    <button type="button" onclick="loadLiveArmadaTrackerLaporan(true)" title="Segarkan status armada"
                        style="background:#fff; border:1px solid #bbf7d0; color:#15803d; border-radius:6px; width:26px; height:26px; display:inline-flex; align-items:center; justify-content:center; cursor:pointer; flex-shrink:0;">
                        <span class="material-symbols-outlined" style="font-size:15px;">refresh</span>
                    </button>
                </div>
            </div>
            ${waitingPanelHtml}
        `;
        return;
    }

    // Ada armada yang sedang dalam pengantaran (BERANGKAT)
    box.style.background = '#ffffff';
    box.style.borderColor = '#bfdbfe';

    let isAdminPusatView = isCurrentUserAdminPusatCBL();
    let nowDate = new Date();
    let activeCardsHtml = activeGroups.map(g => {
        let brktDate = g.waktuBerangkat ? new Date(g.waktuBerangkat) : nowDate;
        let elapsedMin = Math.max(0, Math.round((nowDate.getTime() - brktDate.getTime()) / 60000));
        let jamBrktStr = formatJamDariDate(brktDate);

        let kruNames = (g.kruIds && g.kruIds.length > 0)
            ? g.kruIds.map(id => userDict[id] || `Kru #${id}`).join(', ')
            : '-';

        // Hitung estimasi waktu tiba & kembali jika koordinat konsumen sudah terdaftar
        let firstRel = (g.relasiList && g.relasiList[0]) ? g.relasiList[0] : '';
        let rData = window.tripState?.cachedRelasiMap?.[firstRel] || {};
        let hasGps = !!(rData.lat && rData.lng);

        let progressPct = 48; // default di tengah jalan bila belum ada GPS
        let etaHtml = `<span style="color:#64748b;">Di jalan <b>${elapsedMin} mnt</b> · GPS konsumen belum tercatat</span>`;
        let elapsedBadgeStyle = 'background:#dbeafe; color:#1d4ed8;';
        let elapsedBadgeTxt = `${elapsedMin} mnt`;

        if (hasGps) {
            let estObj = (typeof estimasiJarakDanMenitDariGudangCBL === 'function')
                ? estimasiJarakDanMenitDariGudangCBL(rData.lat, rData.lng, firstRel)
                : null;
            let straightKm = hitungHaversineKm(LAT_GUDANG_CBL, LNG_GUDANG_CBL, parseFloat(rData.lat), parseFloat(rData.lng));
            let estRoadKm = (estObj && estObj.jarakKm > 0) ? estObj.jarakKm : Math.max(1.5, straightKm * 1.28);
            let oneWayMin = (estObj && estObj.estMenit > 0) ? estObj.estMenit : Math.max(8, Math.round((estRoadKm / 30) * 60));
            let bongkarMin = Math.max(10, 10 + Math.round(((parseFloat(g.totalKg) || 0) / 1000) * 10));
            let totalRoundMin = (oneWayMin * 2) + bongkarMin;

            let etaTibaDate = new Date(brktDate.getTime() + oneWayMin * 60000);
            let etaKembaliDate = new Date(brktDate.getTime() + totalRoundMin * 60000);

            progressPct = Math.max(10, Math.min(92, Math.round((elapsedMin / oneWayMin) * 90)));

            if (elapsedMin > oneWayMin + bongkarMin) {
                let lewatMin = elapsedMin - (oneWayMin + bongkarMin);
                elapsedBadgeStyle = 'background:#fef3c7; color:#b45309; border:1px solid #fcd34d;';
                elapsedBadgeTxt = `Lewat +${lewatMin} mnt`;
            }

            etaHtml = `
                <span style="color:#15803d; font-weight:800;">Est. Tiba ~${formatJamDariDate(etaTibaDate)}</span>
                <span style="color:#94a3b8;">•</span>
                <span style="color:#1d4ed8; font-weight:800;">Est. Kembali ~${formatJamDariDate(etaKembaliDate)}</span>
                <span style="color:#64748b;">(~${Math.round(estRoadKm * 10) / 10} km)</span>
            `;
        }

        // KHUSUS ADMIN PUSAT: Audit Selisih Waktu (Laporan Barang Keluar vs Barang Berangkat) + Tombol Kirim WA Konsumen
        let adminPusatBarHtml = '';
        if (isAdminPusatView && !g.isMutasi) {
            let createdTimes = (g.trips || [])
                .map(t => t?.created_at ? new Date(t.created_at).getTime() : NaN)
                .filter(ms => !isNaN(ms) && ms > 0);
            let earliestCreatedMs = createdTimes.length > 0 ? Math.min(...createdTimes) : null;
            let delayInfoHtml = '';
            if (earliestCreatedMs && g.waktuBerangkat) {
                let jamInputStr = formatJamDariDate(new Date(earliestCreatedMs));
                let diffMin = Math.max(0, Math.round((brktDate.getTime() - earliestCreatedMs) / 60000));
                let diffBadgeStyle = diffMin <= 15
                    ? 'background:#dcfce7; color:#15803d; border:1px solid #bbf7d0;'
                    : (diffMin <= 45
                        ? 'background:#fef3c7; color:#b45309; border:1px solid #fde68a;'
                        : 'background:#fee2e2; color:#b91c1c; border:1px solid #fecaca;');
                let diffTxt = diffMin >= 60
                    ? `${Math.floor(diffMin / 60)}j ${diffMin % 60}m`
                    : `${diffMin} mnt`;
                delayInfoHtml = `
                    <div style="font-size:10px; color:#475569; display:flex; align-items:center; gap:5px; flex-wrap:wrap;">
                        <span>Keluar <b>${jamInputStr}</b> → Berangkat <b>${jamBrktStr}</b></span>
                        <span style="${diffBadgeStyle} font-size:9.5px; font-weight:800; padding:1px 6px; border-radius:99px;">Selisih ${diffTxt}</span>
                    </div>
                `;
            }

            let relTargets = (Array.isArray(g.relasiList) && g.relasiList.length > 0) ? g.relasiList : [g.relasiText || 'Konsumen'];
            let waBtnsHtml = relTargets.map(rName => {
                let encRel = encodeURIComponent(rName);
                let btnLbl = relTargets.length > 1 ? `WA ${rName}` : 'WA Konsumen (OTW)';
                return `
                    <button type="button" onclick="kirimWaOtwKonsumenAdminPusat('${g.groupKey}', '${encRel}')"
                        title="Kirim pesan WhatsApp pengantaran berangkat ke ${rName}"
                        style="background:#15803d; color:#ffffff; border:none; padding:4px 9px; border-radius:7px; font-size:10px; font-weight:800; cursor:pointer; display:inline-flex; align-items:center; gap:4px;">
                        <span class="material-symbols-outlined" style="font-size:13px;">send</span> ${btnLbl}
                    </button>
                `;
            }).join('');

            adminPusatBarHtml = `
                <div style="margin-top:6px; padding-top:6px; border-top:1px dashed #cbd5e1; display:flex; justify-content:space-between; align-items:center; gap:6px; flex-wrap:wrap;">
                    ${delayInfoHtml || '<span style="font-size:10px; color:#64748b;">Kontrol Admin Pusat</span>'}
                    <div style="display:inline-flex; align-items:center; gap:5px; flex-wrap:wrap;">
                        ${waBtnsHtml}
                    </div>
                </div>
            `;
        }

        return `
            <div style="background:#f8fafc; border:1px solid #dbeafe; border-radius:9px; padding:8px 10px; margin-top:7px;">
                <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; flex-wrap:wrap;">
                    <div style="display:flex; align-items:center; gap:5px; flex-wrap:wrap; font-size:11.5px;">
                        <span style="background:#1d4ed8; color:#fff; font-size:10px; font-weight:800; padding:2px 6px; border-radius:5px;">${g.armadaText}</span>
                        <b style="color:#0f172a;">${g.relasiText}</b>
                        <span style="color:#15803d; font-weight:800;">(${nf.format(g.totalKg)} Kg)</span>
                    </div>
                    <span style="${elapsedBadgeStyle} font-size:10px; font-weight:800; padding:2px 7px; border-radius:99px;">${elapsedBadgeTxt}</span>
                </div>

                <!-- ANIMASI MOBIL JALAN ALA GOJEK -->
                <div style="display:flex; align-items:center; gap:8px; margin-top:5px;">
                    <div style="font-size:9.5px; font-weight:700; color:#475569; white-space:nowrap; text-align:left;">
                        <div>Gudang ${g.cabang || 'PM'}</div>
                        <div style="color:#2563eb; font-weight:800;">${jamBrktStr}</div>
                    </div>
                    <div style="flex:1; min-width:90px;">
                        <div class="cbl-road-track">
                            <div class="cbl-road-line"></div>
                            <div class="cbl-road-progress" style="width:${progressPct}%;"></div>
                            <div class="cbl-truck-mover" style="left:${progressPct}%;">
                                <span class="material-symbols-outlined">local_shipping</span>
                            </div>
                        </div>
                    </div>
                    <div style="font-size:9.5px; font-weight:700; color:#0f172a; white-space:nowrap; text-align:right; max-width:95px; overflow:hidden; text-overflow:ellipsis;">
                        <div style="display:inline-flex; align-items:center; gap:2px;">
                            <span class="material-symbols-outlined" style="font-size:12px; color:${hasGps ? '#16a34a' : '#94a3b8'};">${hasGps ? 'location_on' : 'location_off'}</span>
                            <span>${firstRel || 'Tujuan'}</span>
                        </div>
                    </div>
                </div>

                <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; flex-wrap:wrap; margin-top:4px; font-size:10.5px;">
                    <span style="color:#475569; display:inline-flex; align-items:center; gap:3px;">
                        <span class="material-symbols-outlined" style="font-size:13px; color:#64748b;">groups</span>
                        <b>${kruNames}</b>
                    </span>
                    <div style="display:inline-flex; align-items:center; gap:5px; flex-wrap:wrap;">
                        ${etaHtml}
                    </div>
                </div>
                ${adminPusatBarHtml}
            </div>
        `;
    }).join('');

    let standbyChipsHtml = standbyList.length > 0
        ? `<div style="margin-top:6px; font-size:10px; color:#15803d; display:flex; align-items:center; gap:5px; flex-wrap:wrap;">
            <span style="font-weight:800;">Standby di Gudang:</span>
            ${standbyList.map(s => `<span style="background:#dcfce7; color:#166534; padding:1px 6px; border-radius:99px; font-weight:700;">${s.label}</span>`).join('')}
           </div>`
        : '';

    box.innerHTML = `
        <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; flex-wrap:wrap;">
            <div style="display:flex; align-items:center; gap:6px; font-size:11.5px; font-weight:800; color:#1e3a8a;">
                <span class="cbl-live-dot" style="background:#2563eb;"></span>
                <span>Sedang Dalam Pengiriman (${activeGroups.length} Armada)</span>
            </div>
            <div style="display:flex; align-items:center; gap:6px;">
                ${waitingBtnHtml}
                <button type="button" onclick="loadLiveArmadaTrackerLaporan(true)" title="Segarkan status armada"
                    style="background:#eff6ff; border:1px solid #bfdbfe; color:#1d4ed8; border-radius:6px; width:26px; height:26px; display:inline-flex; align-items:center; justify-content:center; cursor:pointer;">
                    <span class="material-symbols-outlined" style="font-size:15px;">refresh</span>
                </button>
            </div>
        </div>
        ${activeCardsHtml}
        ${standbyChipsHtml}
        ${waitingPanelHtml}
    `;
}

// Cek ketat: Fitur WA Konsumen OTW & Audit Selisih Waktu HANYA untuk Admin Pusat (Wildan / PIN 1234)
function isCurrentUserAdminPusatCBL() {
    let pin = String(window.currentLoggedPin || (typeof currentLoggedPin !== 'undefined' ? currentLoggedPin : '') || localStorage.getItem('cbl_user_pin') || '').trim();
    if (pin === '1234') return true;
    let role = String(typeof currentRole !== 'undefined' ? currentRole : '').trim().toLowerCase();
    let uname = String(typeof activeUser !== 'undefined' ? activeUser : '').trim().toLowerCase();
    return role === 'admin' && (uname.includes('wildan') || uname.includes('admin pusat'));
}
window.isCurrentUserAdminPusatCBL = isCurrentUserAdminPusatCBL;

function _formatNomorWaKonsumenCBL(rawHp) {
    if (!rawHp) return '';
    if (typeof formatWA === 'function') {
        let f = formatWA(rawHp);
        if (f) return f;
    }
    let clean = String(rawHp).replace(/[^0-9]/g, '');
    if (clean.startsWith('08')) clean = '62' + clean.slice(1);
    else if (clean.startsWith('8')) clean = '62' + clean;
    return clean.length >= 10 ? clean : '';
}

async function kirimWaOtwKonsumenAdminPusat(groupKey, encodedRelasi) {
    if (!isCurrentUserAdminPusatCBL()) {
        alert('Fitur ini hanya untuk Admin Pusat.');
        return;
    }
    let relasiNama = encodedRelasi ? decodeURIComponent(encodedRelasi) : '';
    let activeGroups = window._liveArmadaTrackerState?.activeGroups || [];
    let g = activeGroups.find(x => x.groupKey === groupKey);
    if (!g) return alert('Data pengiriman aktif tidak ditemukan. Silakan segarkan status armada.');

    let targetNama = relasiNama || g.relasiList?.[0] || g.relasiText || 'Bapak/Ibu';
    let nf = new Intl.NumberFormat('id-ID');
    let userDict = {};
    (window.tripState?.cachedUsers || []).forEach(u => { userDict[u.id] = u.nama; });
    let kruNames = (g.kruIds && g.kruIds.length > 0)
        ? g.kruIds.map(id => userDict[id] || `Kru #${id}`).join(', ')
        : 'Tim Logistik CBL';

    // Ambil rincian pakan khusus konsumen ini (penting jika Multi-Drop)
    let itemsForRelasi = (g.manifestAll || []).filter(m => !relasiNama || String(m.relasi || '').trim().toLowerCase() === relasiNama.trim().toLowerCase());
    let totalKgRelasi = itemsForRelasi.length > 0
        ? itemsForRelasi.reduce((s, m) => s + (parseFloat(m.qty) || 0), 0)
        : (parseFloat(g.totalKg) || 0);
    let rincianPakanLines = itemsForRelasi.length > 0
        ? itemsForRelasi.map(m => `  - ${m.pakan}: *${nf.format(parseFloat(m.qty) || 0)} Kg*`).join('\n')
        : `  - Total Muatan: *${nf.format(totalKgRelasi)} Kg*`;

    let brktDate = g.waktuBerangkat ? new Date(g.waktuBerangkat) : new Date();
    let jamBrktStr = formatJamDariDate(brktDate);

    let rMapObj = window.tripState?.cachedRelasiMap?.[targetNama]
        || window.tripState?.cachedRelasiLowerMap?.[targetNama.toLowerCase()]
        || {};
    let globalRelObj = (typeof globalRelasi !== 'undefined' && Array.isArray(globalRelasi))
        ? (globalRelasi.find(r => String(r.nama || '').trim().toLowerCase() === targetNama.toLowerCase()) || {})
        : {};

    let etaLine = '';
    if (rMapObj.lat && rMapObj.lng) {
        let estObj = (typeof estimasiJarakDanMenitDariGudangCBL === 'function')
            ? estimasiJarakDanMenitDariGudangCBL(rMapObj.lat, rMapObj.lng, targetNama)
            : null;
        let oneWayMin = (estObj && estObj.estMenit > 0)
            ? estObj.estMenit
            : Math.max(8, Math.round((Math.max(1.5, hitungHaversineKm(LAT_GUDANG_CBL, LNG_GUDANG_CBL, parseFloat(rMapObj.lat), parseFloat(rMapObj.lng)) * 1.28) / 30) * 60));
        let etaTibaDate = new Date(brktDate.getTime() + oneWayMin * 60000);
        etaLine = `• Estimasi Tiba: *~${formatJamDariDate(etaTibaDate)} WIB*\n`;
    }

    let teksWA =
        `Assalamualaikum Bpk/Ibu *${targetNama}*,\n\n` +
        `Menginformasikan pesanan pakan dari *PT CBL* sedang dalam perjalanan menuju lokasi:\n` +
        `${rincianPakanLines}\n` +
        `• Total: *${nf.format(totalKgRelasi)} Kg*\n` +
        `• Armada: *${g.armadaText || '-'}*\n` +
        `• Petugas Pengantar: *${kruNames}*\n` +
        `• Jam Berangkat: *${jamBrktStr} WIB*\n` +
        `${etaLine}\n` +
        `Mohon disiapkan tempat penurunan pakan. Terima kasih.`;

    let hpRaw = globalRelObj.wa || globalRelObj.hp || rMapObj.wa || rMapObj.hp || rMapObj.no_hp || rMapObj.telepon || '';
    let hpFormatted = _formatNomorWaKonsumenCBL(hpRaw);

    if (!hpFormatted) {
        let inputHp = prompt(`Nomor WA "${targetNama}" belum terdaftar di database.\n\nKetik nomor WA konsumen (contoh: 0812...) untuk langsung kirim & simpan, atau biarkan kosong lalu klik OK untuk menyalin teks WA:`, '');
        if (inputHp === null) return; // dibatalkan
        let tryHp = _formatNomorWaKonsumenCBL(inputHp);
        if (tryHp) {
            hpFormatted = tryHp;
            // Simpan ke master_relasi & cache lokal agar pengiriman berikutnya langsung 1-klik
            try {
                await fetch(`${SUPA_URL}/rest/v1/master_relasi?nama=eq.${encodeURIComponent(targetNama)}`, {
                    method: 'PATCH',
                    headers: getSupaWriteHeaders('minimal'),
                    body: JSON.stringify({ wa: inputHp.trim() })
                });
                if (rMapObj) rMapObj.wa = inputHp.trim();
                if (globalRelObj) globalRelObj.wa = inputHp.trim();
            } catch (e) { }
        }
    }

    if (hpFormatted) {
        let waUrl = `https://wa.me/${hpFormatted}?text=${encodeURIComponent(teksWA)}`;
        window.open(waUrl, '_blank') || (window.location.href = waUrl);
    } else {
        try {
            if (navigator.clipboard && navigator.clipboard.writeText) {
                await navigator.clipboard.writeText(teksWA);
            } else {
                let ta = document.createElement('textarea');
                ta.value = teksWA;
                document.body.appendChild(ta);
                ta.select();
                document.execCommand('copy');
                ta.remove();
            }
            alert(`✅ Pesan WA pengiriman untuk "${targetNama}" berhasil disalin! Silakan paste langsung di chat WhatsApp konsumen.`);
        } catch (e) {
            prompt('Salin pesan WA berikut:', teksWA);
        }
    }
}
window.kirimWaOtwKonsumenAdminPusat = kirimWaOtwKonsumenAdminPusat;
window.renderLiveArmadaTrackerUI = renderLiveArmadaTrackerUI;

// DOMPET PAK AGUS (1 SALDO GABUNGAN: UPAH PANGGUL Rp 25/kg + INSENTIF MUAT)
// Pengajuan & Pencairan Dipisah • Cutoff mulai 01 Desember 2026
// Upah Panggul = Operasional Kandang (tidak masuk Cashflow Pakan)
// ====================================================================
window._dompetAgusState = {
    tab: 'mutasi',
    periode: 'bulan_ini',
    user: null,
    dailyPanggul: {},
    dailyPanggulDetails: {},
    muatTrips: [],
    claimsPanggul: [],
    claimsMuat: [],
    availPanggul: 0,
    availMuat: 0,
    sisaPanggul: 0,
    sisaMuat: 0
};

async function loadDompetPakAgus() {
    let listBox = document.getElementById('agus-dompet-list-box');
    if (listBox) {
        listBox.innerHTML = `<div style="padding:24px; text-align:center; color:#94a3b8; font-size:12px;">Memuat saldo & riwayat Pak Agus...</div>`;
    }

    try {
        await loadMasterDataTrip();
        let users = window.tripState.cachedUsers || [];
        let agusUser = users.find(u => String(u.nama || '').toLowerCase() === String(activeUser || '').toLowerCase())
            || users.find(u => String(u.role || '').toLowerCase() === 'petugas pm')
            || users.find(u => String(u.nama || '').toLowerCase().includes('agus') && String(u.role || '').toLowerCase() !== 'sopir');

        if (!agusUser) {
            if (listBox) listBox.innerHTML = `<div style="padding:20px; text-align:center; color:#dc2626; font-size:12px;">Akun Pak Agus tidak ditemukan di tabel users_app.</div>`;
            return;
        }
        window._dompetAgusState.user = agusUser;

        let now = new Date();
        let maxEndDate = `${now.getFullYear() + 1}-12-31`;
        let headersGet = { 'apikey': SUPA_ANON_KEY, 'Authorization': `Bearer ${SUPA_ANON_KEY}` };

        let fetchPanggulPromise = (typeof fetchSupabaseAll === 'function')
            ? fetchSupabaseAll(`${SUPA_URL}/rest/v1/transaksi_pakan?tanggal=gte.${CUTOFF_SHARING_KRU_DATE}&tanggal=lte.${maxEndDate}&cabang=ilike.*PM*&status=ilike.%25keluar%25&select=id,tanggal,relasi,pakan,qty,cabang&order=tanggal.desc,id.desc`)
            : fetch(`${SUPA_URL}/rest/v1/transaksi_pakan?tanggal=gte.${CUTOFF_SHARING_KRU_DATE}&tanggal=lte.${maxEndDate}&cabang=ilike.*PM*&status=ilike.%25keluar%25&select=id,tanggal,relasi,pakan,qty,cabang&order=tanggal.desc,id.desc&limit=1000`, { headers: headersGet }).then(r => r.ok ? r.json() : []);

        let [panggulRows, allCutoffTrips, allClaims] = await Promise.all([
            fetchPanggulPromise,
            fetchTripsByDateRange(CUTOFF_SHARING_KRU_DATE, maxEndDate),
            fetchSemuaKlaimInsentifKru()
        ]);

        // 1. Hitung Upah Panggul Sejak Cutoff (01 Des 2026) — Rp 25/kg pemakaian riil Kandang PM + Rincian Pakan & Kelompok Sapi
        let kelompokSapi = ['bx', 'domba', 'laktasi', 'kapalang', 'dewasa', 'jantan', 'pedet', 'kerbau', 'bunting'];
        let dailyPanggul = {};
        let dailyPanggulDetails = {};
        let totalKgPanggulAll = 0;
        (Array.isArray(panggulRows) ? panggulRows : []).forEach(row => {
            let relRaw = String(row.relasi || '').trim();
            let relLow = relRaw.toLowerCase();
            let cabLow = String(row.cabang || '').toLowerCase();
            let qty = parseFloat(row.qty) || 0;
            let pakanNama = String(row.pakan || 'Pakan').trim();
            let isPemakaianRiil = (cabLow === 'kandang pm') || kelompokSapi.includes(relLow);
            if (isPemakaianRiil && qty > 0 && row.tanggal >= CUTOFF_SHARING_KRU_DATE) {
                dailyPanggul[row.tanggal] = (dailyPanggul[row.tanggal] || 0) + qty;
                totalKgPanggulAll += qty;

                if (!dailyPanggulDetails[row.tanggal]) dailyPanggulDetails[row.tanggal] = [];
                let sapiLabel = relRaw || 'Kandang PM';
                let existingGroup = dailyPanggulDetails[row.tanggal].find(x => x.sapi.toLowerCase() === sapiLabel.toLowerCase());
                if (!existingGroup) {
                    existingGroup = { sapi: sapiLabel, totalQty: 0, pakans: [] };
                    dailyPanggulDetails[row.tanggal].push(existingGroup);
                }
                existingGroup.totalQty += qty;
                let exPkn = existingGroup.pakans.find(p => p.nama.toLowerCase() === pakanNama.toLowerCase());
                if (exPkn) exPkn.qty += qty;
                else existingGroup.pakans.push({ nama: pakanNama, qty: qty });
            }
        });
        let totalHakPanggul = Math.round(totalKgPanggulAll * 25);

        // Aturan Cut-Off Tgl 25 untuk Pak Agus (terkunci sampai akhir tgl 25 terakhir)
        let eligibleCutoffAgus = (typeof getLatestEligibleCutoffCycle25 === 'function')
            ? getLatestEligibleCutoffCycle25(new Date())
            : { startDate: '2026-12-01', endDate: '2026-12-25', shortRange: '01 Des 2026 – 25 Des 2026', nextUnlockLabel: '25 Jan 2027', month: 12, nextUnlockDate: '2027-01-25' };

        let totalKgPanggulCutoff = 0;
        Object.entries(dailyPanggul || {}).forEach(([tglP, kgP]) => {
            if (tglP && tglP <= eligibleCutoffAgus.endDate) totalKgPanggulCutoff += (Number(kgP) || 0);
        });
        let totalHakPanggulCutoff = Math.round(totalKgPanggulCutoff * 25);

        // 2. Hitung Insentif Bantu Muat Pak Agus sejak Cutoff (Total & Cut-Off Tgl 25)
        let selesaiTrips = (Array.isArray(allCutoffTrips) ? allCutoffTrips : []).filter(tr => tr.status_trip === 'SELESAI');
        let akumulasi = hitungAkumulasiInsentifPeriode(selesaiTrips, users);
        let uAgusMuat = akumulasi.userMap[agusUser.id] || { totalBersih: 0, tripCount: 0, totalKgPorsi: 0 };
        let totalHakMuat = uAgusMuat.totalBersih || 0;

        let selesaiTripsCutoff = selesaiTrips.filter(tr => tr.tanggal && tr.tanggal <= eligibleCutoffAgus.endDate);
        let akumCutoffAgus = hitungAkumulasiInsentifPeriode(selesaiTripsCutoff, users);
        let totalHakMuatCutoff = akumCutoffAgus.userMap[agusUser.id]?.totalBersih || 0;

        let myMuatTrips = selesaiTrips.filter(tr =>
            tr.armada !== KLAIM_KRU_ARMADA_SENTINEL &&
            isTripLayakSharingKru(tr) &&
            getTripKruIds(tr).includes(Number(agusUser.id))
        );

        // 3. Pisahkan Klaim Pengajuan & Pencairan Pak Agus: Panggul vs Muat
        let myAllClaims = (Array.isArray(allClaims) ? allClaims : []).filter(k => Number(k.user_id) === Number(agusUser.id));
        let claimsPanggul = myAllClaims.filter(k => k.jenis_klaim === 'UPAH_PANGGUL');
        let claimsMuat = myAllClaims.filter(k => k.jenis_klaim !== 'UPAH_PANGGUL');

        let cairPanggul = claimsPanggul.filter(k => k.status === 'CAIR').reduce((s, k) => s + k.nominal, 0);
        let pendingPanggul = claimsPanggul.filter(k => k.status === 'MENUNGGU').reduce((s, k) => s + k.nominal, 0);
        let sisaPanggul = Math.max(0, totalHakPanggul - cairPanggul);
        // Upah Panggul: FULL 1 bulan (tgl 01 s/d akhir bulan), TIDAK mengikuti batas cut-off tgl 25!
        let availPanggul = Math.max(0, totalHakPanggul - cairPanggul - pendingPanggul);
        let berjalanPanggul = 0;

        let nowPgl = new Date();
        let lastDayBlnIni = new Date(nowPgl.getFullYear(), nowPgl.getMonth() + 1, 0).getDate();
        let pad2Pgl = n => String(n).padStart(2, '0');
        let blnNamaPgl = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'][nowPgl.getMonth()];
        let panggulFullPeriod = {
            startDate: `${nowPgl.getFullYear()}-${pad2Pgl(nowPgl.getMonth() + 1)}-01`,
            endDate: `${nowPgl.getFullYear()}-${pad2Pgl(nowPgl.getMonth() + 1)}-${pad2Pgl(lastDayBlnIni)}`,
            shortRange: `01–${pad2Pgl(lastDayBlnIni)} ${blnNamaPgl} ${nowPgl.getFullYear()}`
        };

        let cairMuat = claimsMuat.filter(k => k.status === 'CAIR').reduce((s, k) => s + k.nominal, 0);
        let pendingMuat = claimsMuat.filter(k => k.status === 'MENUNGGU').reduce((s, k) => s + k.nominal, 0);
        let sisaMuat = Math.max(0, totalHakMuat - cairMuat);
        let availMuat = Math.max(0, totalHakMuatCutoff - cairMuat - pendingMuat);
        let berjalanMuat = Math.max(0, totalHakMuat - totalHakMuatCutoff);

        let totalGabungan = sisaPanggul + sisaMuat;

        Object.assign(window._dompetAgusState, {
            dailyPanggul,
            dailyPanggulDetails,
            muatTrips: myMuatTrips,
            claimsPanggul,
            claimsMuat,
            availPanggul,
            availMuat,
            berjalanPanggul,
            berjalanMuat,
            eligibleCutoff: eligibleCutoffAgus,
            panggulFullPeriod,
            sisaPanggul,
            sisaMuat
        });

        let nf = new Intl.NumberFormat('id-ID');
        let elTot = document.getElementById('agus-saldo-total');
        let elSP = document.getElementById('agus-saldo-panggul');
        let elMP = document.getElementById('agus-meta-panggul');
        let elSM = document.getElementById('agus-saldo-muat');
        let elMM = document.getElementById('agus-meta-muat');
        let btnP = document.getElementById('btn-cair-agus-panggul');
        let btnM = document.getElementById('btn-cair-agus-muat');

        let cutStartShort = eligibleCutoffAgus.startDate.slice(8, 10);
        let cutEndShort = eligibleCutoffAgus.endDate.slice(8, 10);
        let nextUnlockShort = eligibleCutoffAgus.nextUnlockLabel || '25 Bln Depan';

        if (elTot) elTot.innerText = `Rp ${nf.format(totalGabungan)}`;
        if (elSP) elSP.innerText = `Rp ${nf.format(sisaPanggul)}`;
        if (elMP) elMP.innerHTML = `Siap Cair (Full 1 Bulan · ${panggulFullPeriod.shortRange}): <b>Rp ${nf.format(availPanggul)}</b>${pendingPanggul > 0 ? ` • Ajukan: Rp ${nf.format(pendingPanggul)}` : ''}`;
        if (elSM) elSM.innerText = `Rp ${nf.format(sisaMuat)}`;
        if (elMM) elMM.innerHTML = `Siap Cair (${cutStartShort}–${cutEndShort}): <b>Rp ${nf.format(availMuat)}</b> • Berjalan (s/d ${nextUnlockShort}): <b>Rp ${nf.format(berjalanMuat)}</b>${pendingMuat > 0 ? ` • Ajukan: Rp ${nf.format(pendingMuat)}` : ''}`;

        if (btnP) {
            btnP.disabled = availPanggul <= 0;
            btnP.style.opacity = availPanggul > 0 ? '1' : '0.55';
        }
        if (btnM) {
            btnM.disabled = availMuat <= 0;
            btnM.style.opacity = availMuat > 0 ? '1' : '0.55';
        }

        renderDompetPakAgusUI();
    } catch (err) {
        console.error("Gagal memuat Dompet Pak Agus:", err);
        if (listBox) listBox.innerHTML = `<div style="padding:20px; text-align:center; color:#dc2626; font-size:12px;">Gagal memuat data dompet: ${err.message}</div>`;
    }
}

function setTabDompetAgus(tab) {
    window._dompetAgusState.tab = tab;
    let bMut = document.getElementById('btn-agus-tab-mutasi');
    let bHar = document.getElementById('btn-agus-tab-harian');
    if (bMut) {
        bMut.style.background = (tab === 'mutasi') ? '#ffffff' : 'transparent';
        bMut.style.color = (tab === 'mutasi') ? '#0f172a' : '#475569';
    }
    if (bHar) {
        bHar.style.background = (tab === 'harian') ? '#ffffff' : 'transparent';
        bHar.style.color = (tab === 'harian') ? '#0f172a' : '#475569';
    }
    renderDompetPakAgusUI();
}

function setPeriodeDompetAgus(per) {
    window._dompetAgusState.periode = per;
    ['bulan_ini', 'bulan_lalu', 'semua'].forEach(k => {
        let btn = document.getElementById(`btn-agus-per-${k}`);
        if (!btn) return;
        let active = (k === per);
        btn.style.background = active ? '#15803d' : '#f1f5f9';
        btn.style.color = active ? '#ffffff' : '#475569';
        btn.style.border = active ? 'none' : '1px solid #cbd5e1';
    });
    renderDompetPakAgusUI();
}

function getRentangPeriodeAgus(per) {
    let now = new Date();
    let pad = n => String(n).padStart(2, '0');
    if (per === 'bulan_lalu') {
        let d1 = new Date(now.getFullYear(), now.getMonth() - 1, 1);
        let d2 = new Date(now.getFullYear(), now.getMonth(), 0);
        return {
            start: `${d1.getFullYear()}-${pad(d1.getMonth() + 1)}-01`,
            end: `${d2.getFullYear()}-${pad(d2.getMonth() + 1)}-${pad(d2.getDate())}`
        };
    }
    if (per === 'semua') {
        return { start: CUTOFF_SHARING_KRU_DATE, end: '2099-12-31' };
    }
    let last = new Date(now.getFullYear(), now.getMonth() + 1, 0);
    return {
        start: `${now.getFullYear()}-${pad(now.getMonth() + 1)}-01`,
        end: `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(last.getDate())}`
    };
}

function renderDompetPakAgusUI() {
    let st = window._dompetAgusState;
    let box = document.getElementById('agus-dompet-list-box');
    if (!box || !st.user) return;
    let nf = new Intl.NumberFormat('id-ID');
    let { start, end } = getRentangPeriodeAgus(st.periode);

    let datesInRange = Object.keys(st.dailyPanggul || {})
        .filter(tgl => tgl >= start && tgl <= end)
        .sort((a, b) => b.localeCompare(a));

    // TAB MUTASI & PENGAJUAN (Gabungan Kronologis: Pengajuan Cair + Upah Panggul Harian + Insentif Bantu Muat)
    let allClaims = [...(st.claimsPanggul || []), ...(st.claimsMuat || [])]
        .filter(k => !k.tanggal || (k.tanggal >= start && k.tanggal <= end))
        .sort((a, b) => String(b.tanggal_pengajuan || b.tanggal).localeCompare(String(a.tanggal_pengajuan || a.tanggal)));

    let claimsHtml = allClaims.map(k => {
        let isPanggul = (k.jenis_klaim === 'UPAH_PANGGUL');
        let stBg = k.status === 'CAIR' ? '#dcfce7' : (k.status === 'DITOLAK' ? '#fee2e2' : '#fef3c7');
        let stCol = k.status === 'CAIR' ? '#15803d' : (k.status === 'DITOLAK' ? '#dc2626' : '#b45309');
        let stTxt = k.status === 'CAIR' ? 'CAIR' : (k.status === 'DITOLAK' ? 'DITOLAK' : 'MENUNGGU');
        let tglDisp = k.tanggal ? k.tanggal.split('-').reverse().join('/') : '-';
        let safeCat = String(k.catatan || '').replace(/'/g, "\\'");
        return `
            <div style="display:flex; justify-content:space-between; align-items:center; padding:11px 14px; border-bottom:1px solid #f1f5f9; background:${k.status === 'MENUNGGU' ? '#fffbeb' : '#ffffff'}; gap:10px;">
                <div style="min-width:0; flex:1;">
                    <div style="font-size:12px; font-weight:800; color:#0f172a; display:flex; align-items:center; gap:5px; flex-wrap:wrap;">
                        <span>Pencairan ${isPanggul ? 'Upah Panggul' : 'Insentif Muat'}</span>
                        <span style="background:${stBg}; color:${stCol}; font-size:9.5px; font-weight:800; padding:1px 6px; border-radius:5px;">${stTxt}</span>
                    </div>
                    <div style="font-size:10.5px; color:#64748b; margin-top:2px;">
                        ${tglDisp}${k.catatan ? ` • ${k.catatan}` : ''}${k.alasan_tolak ? ` • Ditolak: ${k.alasan_tolak}` : ''}
                    </div>
                </div>
                <div style="text-align:right; flex-shrink:0;">
                    <div style="font-size:13px; font-weight:900; color:${k.status === 'DITOLAK' ? '#94a3b8' : '#dc2626'};">-Rp ${nf.format(k.nominal)}</div>
                    <div style="display:inline-flex; gap:4px; margin-top:3px; flex-wrap:wrap; justify-content:flex-end;">
                        ${k.status === 'CAIR' ? (
                            (k.ttd_kru && k.ttd_kru.url)
                                ? `<span style="background:#dcfce7; color:#15803d; border:1px solid #86efac; font-size:9.5px; font-weight:800; padding:2px 6px; border-radius:5px;">✅ TTD Lengkap</span>`
                                : `<button type="button" onclick="bukaModalTtdKlaimInAppCBL(${k.id})" style="background:#1d4ed8; color:#fff; border:none; font-size:9.5px; font-weight:800; padding:3px 8px; border-radius:5px; cursor:pointer;">✍️ Tanda Tangani</button>`
                        ) : ''}
                        ${isPanggul ? `<button type="button" onclick="cetakSlipUpahPanggulAgus({ claimId: ${k.id}, nominalAjuan: ${k.nominal}, tglAjuan: '${k.tanggal || ''}', catatan: '${safeCat}' })" style="background:#f3e8ff; color:#7e22ce; border:1px solid #d8b4fe; font-size:9.5px; font-weight:800; padding:2px 7px; border-radius:5px; cursor:pointer;">Slip</button>` : ''}
                        ${k.status === 'MENUNGGU' ? `<button type="button" onclick="batalkanKlaimPencairanKru(${k.id})" style="background:#fff; color:#dc2626; border:1px solid #fecaca; font-size:9.5px; font-weight:800; padding:2px 7px; border-radius:5px; cursor:pointer;">Batalkan</button>` : ''}
                    </div>
                </div>
            </div>
        `;
    }).join('');

    let timelineItems = [];
    datesInRange.forEach(tgl => {
        let kg = st.dailyPanggul[tgl] || 0;
        let upah = Math.round(kg * 25);
        let detList = (st.dailyPanggulDetails && st.dailyPanggulDetails[tgl]) ? st.dailyPanggulDetails[tgl] : [];
        timelineItems.push({
            tanggal: tgl,
            jenis: 'PANGGUL',
            judul: `Upah Panggul Kandang PM`,
            sub: `${tgl.split('-').reverse().join('/')} • ${nf.format(kg)} Kg @ Rp 25/kg`,
            nominal: upah,
            details: detList
        });
    });

    (st.muatTrips || []).filter(tr => tr.tanggal >= start && tr.tanggal <= end).forEach(tr => {
        let resU = hitungUpahSayaDiTrip(tr, st.user.id);
        let manifest = parseManifestSafe(tr);
        let rel = [...new Set(manifest.map(m => m.relasi).filter(Boolean))].join(' + ') || 'Pengantaran';
        let pkn = formatPakanSummaryClean(manifest);
        timelineItems.push({
            tanggal: tr.tanggal,
            jenis: 'MUAT',
            judul: `Bantu Muat: ${rel}`,
            sub: `${tr.tanggal.split('-').reverse().join('/')}${pkn ? ' • ' + pkn : ''} • ${nf.format(parseFloat(tr.total_kg) || 0)} Kg ÷${resU.nKru}`,
            nominal: resU.upah
        });
    });

    timelineItems.sort((a, b) => String(b.tanggal).localeCompare(String(a.tanggal)));

    let itemsHtml = timelineItems.map((it, idx) => {
        let isP = (it.jenis === 'PANGGUL');
        let hasDet = isP && Array.isArray(it.details) && it.details.length > 0;
        let detId = `agus-panggul-det-${idx}`;
        let detBlock = hasDet ? `
            <div id="${detId}" class="hidden" style="background:#faf5ff; border-top:1px dashed #e9d5ff; padding:8px 14px 10px 58px;">
                <div style="font-size:10px; font-weight:800; color:#6b21a8; margin-bottom:5px; text-transform:uppercase;">Rincian per Kelompok Sapi:</div>
                <div style="display:flex; flex-direction:column; gap:5px;">
                    ${it.details.map(g => {
                        let pakanListStr = (g.pakans || []).map(p => `${p.nama} (${nf.format(p.qty)} Kg)`).join(', ');
                        return `
                            <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:10px; font-size:11px; background:#ffffff; border:1px solid #e9d5ff; border-radius:7px; padding:6px 9px;">
                                <div style="min-width:0; flex:1;">
                                    <span style="display:inline-block; background:#f3e8ff; color:#7e22ce; font-weight:800; font-size:10px; padding:1px 7px; border-radius:5px; margin-right:5px;">${g.sapi}</span>
                                    <span style="color:#334155; font-size:10.5px; font-weight:600; line-height:1.4;">${pakanListStr}</span>
                                </div>
                                <div style="font-weight:800; color:#475569; white-space:nowrap; text-align:right; flex-shrink:0;">
                                    ${nf.format(g.totalQty)} Kg <span style="color:#7e22ce; font-weight:800;">(Rp ${nf.format(Math.round(g.totalQty * 25))})</span>
                                </div>
                            </div>
                        `;
                    }).join('')}
                </div>
            </div>
        ` : '';
        return `
            <div style="border-bottom:1px solid #f1f5f9;">
                <div ${hasDet ? `onclick="document.getElementById('${detId}')?.classList.toggle('hidden')" style="display:flex; justify-content:space-between; align-items:center; padding:11px 14px; gap:10px; cursor:pointer;"` : `style="display:flex; justify-content:space-between; align-items:center; padding:11px 14px; gap:10px;"`}>
                    <div style="display:flex; align-items:center; gap:10px; min-width:0; flex:1;">
                        <div style="width:34px; height:34px; border-radius:50%; background:${isP ? '#f3e8ff' : '#dcfce7'}; color:${isP ? '#7e22ce' : '#15803d'}; display:flex; align-items:center; justify-content:center; flex-shrink:0;">
                            <span class="material-symbols-outlined" style="font-size:17px;">${isP ? 'fitness_center' : 'local_shipping'}</span>
                        </div>
                        <div style="min-width:0; flex:1;">
                            <div style="font-size:12px; font-weight:800; color:#1e293b; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${it.judul}</div>
                            <div style="font-size:10.5px; color:#64748b; margin-top:2px;">${it.sub}</div>
                            ${hasDet ? `<div style="font-size:10px; color:#7e22ce; font-weight:700; margin-top:2px; display:inline-flex; align-items:center; gap:2px;"><span class="material-symbols-outlined" style="font-size:13px;">expand_more</span> Lihat rincian (${it.details.length} kelompok sapi)</div>` : ''}
                        </div>
                    </div>
                    <div style="text-align:right; flex-shrink:0;">
                        <div style="font-size:13px; font-weight:900; color:${isP ? '#7e22ce' : '#15803d'};">+Rp ${nf.format(it.nominal)}</div>
                        <div style="font-size:9.5px; font-weight:700; color:#64748b;">${isP ? 'Kantong Panggul' : 'Kantong Muat'}</div>
                    </div>
                </div>
                ${detBlock}
            </div>
        `;
    }).join('');

    box.innerHTML = (claimsHtml || itemsHtml)
        ? (claimsHtml + itemsHtml)
        : `<div style="padding:26px; text-align:center; color:#94a3b8; font-size:12px;">Belum ada mutasi upah atau pengajuan pada periode ini.</div>`;
}

async function cetakSlipUpahPanggulAgus(opts = {}) {
    let st = window._dompetAgusState;
    if (!st.dailyPanggul || Object.keys(st.dailyPanggul).length === 0) {
        await loadDompetPakAgus();
        st = window._dompetAgusState;
    }

    let now = new Date();
    let per = st.periode || 'bulan_ini';
    let targetDate = (opts.tglAjuan && opts.tglAjuan.length >= 7)
        ? new Date(opts.tglAjuan)
        : (per === 'bulan_lalu' ? new Date(now.getFullYear(), now.getMonth() - 1, 1) : now);
    let thn = targetDate.getFullYear();
    let bln = targetDate.getMonth() + 1;
    let namaBulan = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'][bln - 1];
    let daysInMonth = new Date(thn, bln, 0).getDate();

    let nf = new Intl.NumberFormat('id-ID');
    let runningSaldo = 0;
    let grandTotalKg = 0;
    let pdfHtml = '';

    for (let i = 1; i <= daysInMonth; i++) {
        let dateStr = `${thn}-${("0" + bln).slice(-2)}-${("0" + i).slice(-2)}`;
        let tglIndo = `${("0" + i).slice(-2)}/${("0" + bln).slice(-2)}/${thn}`;
        let qty = (st.dailyPanggul && st.dailyPanggul[dateStr]) ? st.dailyPanggul[dateStr] : 0;
        let upah = qty * 25;
        runningSaldo += upah;
        grandTotalKg += qty;

        let qtyTxt = qty > 0 ? nf.format(qty) : "-";
        let upahTxt = qty > 0 ? nf.format(upah) : "0";
        pdfHtml += `<tr style="color:#000;">
            <td style="padding:4px; border:1px solid #000; text-align:center;">${tglIndo}</td>
            <td style="padding:4px; border:1px solid #000; text-align:right;">${qtyTxt}</td>
            <td style="padding:4px; border:1px solid #000; text-align:right;">${upahTxt}</td>
            <td style="padding:4px; border:1px solid #000; text-align:right; font-weight:bold;">${nf.format(runningSaldo)}</td>
         </tr>`;
    }

    pdfHtml += `<tr style="background:#ffeb3b; font-weight:bold; color:#000;">
        <td style="padding:6px; border:1px solid #000; text-align:center;">Grand Total</td>
        <td style="padding:6px; border:1px solid #000; text-align:right;">${nf.format(grandTotalKg)}</td>
        <td style="padding:6px; border:1px solid #000; text-align:right;">${nf.format(runningSaldo)}</td>
        <td style="padding:6px; border:1px solid #000; text-align:right;">${nf.format(runningSaldo)}</td>
     </tr>`;

    let tbodyPdf = document.getElementById('pdf_tbody_panggul');
    let periodePdf = document.getElementById('pdf_panggul_periode');
    let virtualDoc = document.getElementById('panggul-pdf-content');
    if (!tbodyPdf || !virtualDoc || typeof html2pdf === 'undefined') {
        return alert("Template PDF Upah Panggul tidak ditemukan.");
    }

    tbodyPdf.innerHTML = pdfHtml;
    if (periodePdf) {
        periodePdf.innerText = `Rekapitulasi: ${namaBulan} ${thn}` + (opts.nominalAjuan ? ` • Ajuan Cair: Rp ${nf.format(opts.nominalAjuan)}` : '');
    }

    // Pasang TTD Digital Pak Agus & Admin (A. Wildan) ke template PDF Slip Upah Panggul
    try {
        let elTtdAgus = document.getElementById('pdf_panggul_ttd_agus');
        let elTtdAgusTs = document.getElementById('pdf_panggul_ttd_agus_ts');
        let elTtdAdm = document.getElementById('pdf_panggul_ttd_admin');
        let elTtdAdmTs = document.getElementById('pdf_panggul_ttd_admin_ts');
        if (elTtdAgus) elTtdAgus.innerHTML = '';
        if (elTtdAgusTs) elTtdAgusTs.innerText = '';
        if (elTtdAdm) elTtdAdm.innerHTML = '';
        if (elTtdAdmTs) elTtdAdmTs.innerText = '';

        let claimObj = opts.claimObj || null;
        if (!claimObj && opts.claimId && typeof SUPA_URL !== 'undefined') {
            let rC = await fetch(`${SUPA_URL}/rest/v1/trip_pengiriman?id=eq.${encodeURIComponent(opts.claimId)}&select=*&limit=1`, {
                headers: { 'apikey': SUPA_ANON_KEY, 'Authorization': `Bearer ${SUPA_ANON_KEY}` }
            });
            if (rC.ok) {
                let rowsC = await rC.json();
                if (Array.isArray(rowsC) && rowsC[0] && typeof parseKlaimKruRecord === 'function') {
                    claimObj = parseKlaimKruRecord(rowsC[0]);
                }
            }
        }
        let ttdAgus = claimObj && claimObj.ttd_kru && claimObj.ttd_kru.url ? claimObj.ttd_kru : null;
        let ttdAdm = claimObj && claimObj.ttd_admin && claimObj.ttd_admin.url ? claimObj.ttd_admin : null;
        if (!ttdAdm && typeof window.ambilMasterTtdAdminCBL === 'function') {
            let mAdm = await window.ambilMasterTtdAdminCBL(false);
            if (mAdm && mAdm.url) {
                ttdAdm = { url: mAdm.url, signed_at: (claimObj && claimObj.disetujui_pada) || new Date().toISOString() };
            }
        }
        if (ttdAgus && elTtdAgus) {
            elTtdAgus.innerHTML = `<img src="${ttdAgus.url}" crossorigin="anonymous" style="max-height:56px; max-width:135px; object-fit:contain; display:block;" alt="TTD Pak Agus">`;
            if (elTtdAgusTs && typeof window.formatWaktuTtdIndoCBL === 'function') {
                elTtdAgusTs.innerText = `TTD Digital: ${window.formatWaktuTtdIndoCBL(ttdAgus.signed_at)}`;
            }
        }
        if (ttdAdm && elTtdAdm) {
            elTtdAdm.innerHTML = `<img src="${ttdAdm.url}" crossorigin="anonymous" style="max-height:56px; max-width:135px; object-fit:contain; display:block;" alt="TTD Admin">`;
            if (elTtdAdmTs && typeof window.formatWaktuTtdIndoCBL === 'function') {
                elTtdAdmTs.innerText = `TTD Digital: ${window.formatWaktuTtdIndoCBL(ttdAdm.signed_at)}`;
            }
        }
    } catch (eTtdPgl) { }

    let namaFile = `Pengajuan_Upah_Panggul_Agus_${namaBulan}_${thn}.pdf`;
    let appScreen = document.getElementById('app-screen');
    let bottomNav = document.querySelector('.bottom-nav');
    let oriAppDisplay = appScreen ? appScreen.style.display : '';
    let oriNavDisplay = bottomNav ? bottomNav.style.display : '';
    let oriBodyWidth = document.body.style.width;
    let oriBodyOverflow = document.body.style.overflow;

    if (appScreen) appScreen.style.display = 'none';
    if (bottomNav) bottomNav.style.display = 'none';
    document.body.style.width = '794px';
    document.body.style.overflow = 'visible';
    virtualDoc.parentElement.style.display = 'block';

    await Promise.all(
        Array.from(virtualDoc.querySelectorAll('img')).map(img =>
            img.complete ? Promise.resolve() : new Promise(res => {
                img.onload = res;
                img.onerror = res;
                setTimeout(res, 1500);
            })
        )
    );

    let opt = {
        margin: [0.5, 0, 0.5, 0],
        filename: namaFile,
        image: { type: 'jpeg', quality: 1 },
        html2canvas: { scale: 2, useCORS: true, width: 794, windowWidth: 794, scrollY: 0 },
        pagebreak: { mode: 'css', avoid: ['tr', 'td', '.avoid-break'] },
        jsPDF: { unit: 'in', format: 'a4', orientation: 'portrait' }
    };

    try {
        let pdfBase64Data = await html2pdf().set(opt).from(virtualDoc).outputPdf('datauristring');
        virtualDoc.parentElement.style.display = 'none';
        document.body.style.width = oriBodyWidth;
        document.body.style.overflow = oriBodyOverflow;
        if (appScreen) appScreen.style.display = oriAppDisplay || '';
        if (bottomNav) bottomNav.style.display = oriNavDisplay || '';

        const base64Clean = pdfBase64Data.split(',')[1];
        const byteCharacters = atob(base64Clean);
        const byteNumbers = new Array(byteCharacters.length);
        for (let i = 0; i < byteCharacters.length; i++) { byteNumbers[i] = byteCharacters.charCodeAt(i); }
        const byteArray = new Uint8Array(byteNumbers);
        const pdfBlob = new Blob([byteArray], { type: 'application/pdf' });
        const filePdf = new File([pdfBlob], namaFile, { type: 'application/pdf' });

        if (navigator.share) {
            let pesanWA = `*PENGAJUAN UPAH PANGGUL*\n\nPeriode: ${namaBulan} ${thn}\nPetugas: Pak Agus\n\nRincian lengkap (Hari/Tanggal) terlampir pada dokumen PDF. Mohon untuk diperiksa dan diproses. Terima kasih.`;
            await navigator.share({ title: 'Upah Panggul', text: pesanWA, files: [filePdf] });
        } else {
            html2pdf().set(opt).from(virtualDoc).save();
        }
    } catch (e) {
        console.error("Gagal mencetak PDF Upah Panggul:", e);
        alert("Gagal mencetak dokumen PDF Upah Panggul.");
        virtualDoc.parentElement.style.display = 'none';
        document.body.style.width = oriBodyWidth;
        document.body.style.overflow = oriBodyOverflow;
        if (appScreen) appScreen.style.display = oriAppDisplay || '';
        if (bottomNav) bottomNav.style.display = oriNavDisplay || '';
    }
}
window.cetakSlipUpahPanggulAgus = cetakSlipUpahPanggulAgus;

// ====================================================================
// PENGAJUAN & PROSES UPAH GILING SPN (ZULFI -> ADMIN + OPSIONAL BUKTI TF)
// Operasional Kandang (Non-Cashflow Pakan)
// ====================================================================
window._cairGilingState = { klaim: null, base64: '', mime: '' };

async function ajukanKlaimUpahGilingOtomatis(opts = {}) {
    let start = opts.start || '';
    let end = opts.end || '';
    let totalVol = Math.round(Number(opts.totalVol) || 0);
    let totalUpah = Math.round(Number(opts.totalUpah) || 0);
    if (totalUpah <= 0 || !start || !end) return;

    try {
        await loadMasterDataTrip();
        let users = window.tripState.cachedUsers || [];
        let spnUser = users.find(u => String(u.nama || '').toLowerCase() === String(activeUser || '').toLowerCase())
            || users.find(u => String(u.role || '').toLowerCase().includes('spn'))
            || users.find(u => String(u.nama || '').toLowerCase().includes('zulfi'));
        let uid = spnUser ? Number(spnUser.id) : 4;
        let namaPetugas = spnUser ? spnUser.nama : (activeUser || 'Petugas SPN (Zulfi)');
        let rolePetugas = spnUser ? (spnUser.role || 'petugas SPN') : 'petugas SPN';

        let allClaims = await fetchSemuaKlaimInsentifKru();
        let dup = (allClaims || []).find(k =>
            k.jenis_klaim === 'UPAH_GILING' &&
            k.periode_start === start &&
            k.periode_end === end &&
            k.nominal === totalUpah &&
            (k.status === 'MENUNGGU' || k.status === 'CAIR')
        );
        if (dup) {
            await renderRiwayatPengajuanGiling();
            return;
        }

        let nowIso = new Date().toISOString();
        let tglToday = nowIso.split('T')[0];
        let nf = new Intl.NumberFormat('id-ID');
        let ketPeriode = `${start.split('-').reverse().join('/')} s/d ${end.split('-').reverse().join('/')} (${nf.format(totalVol)} Kg)`;
        let claimMeta = {
            user_id: uid,
            nama_kru: namaPetugas,
            role_kru: rolePetugas,
            jenis_klaim: 'UPAH_GILING',
            nominal: totalUpah,
            total_kg: totalVol,
            periode_start: start,
            periode_end: end,
            bukti_url: '',
            status: 'MENUNGGU',
            tanggal_pengajuan: nowIso,
            tanggal_cair: null,
            catatan: `Periode ${ketPeriode}`,
            disetujui_oleh: '',
            cashflow_id: null
        };

        let res = await fetch(`${SUPA_URL}/rest/v1/trip_pengiriman`, {
            method: 'POST',
            headers: getSupaWriteHeaders('representation'),
            body: JSON.stringify({
                tanggal: tglToday,
                cabang: 'SPN',
                armada: KLAIM_KRU_ARMADA_SENTINEL,
                urutan_rit: 0,
                sopir_user_id: uid,
                total_kg: totalVol,
                jarak_tempuh_km: 0,
                status_trip: 'KLAIM_INSENTIF',
                status_klaim: 'MENUNGGU',
                catatan: `Pengajuan Upah Giling SPN (${ketPeriode})`,
                manifest_items: [claimMeta]
            })
        });
        if (res.ok) {
            await renderRiwayatPengajuanGiling();
        }
    } catch (err) {
        console.warn("Gagal mencatat pengajuan Upah Giling otomatis:", err);
    }
}

async function renderRiwayatPengajuanGiling() {
    let box = document.getElementById('giling-claims-history-box');
    if (!box) return;
    box.innerHTML = `<div style="color:#94a3b8; font-size:11.5px; text-align:center; padding:8px;">Memuat riwayat pengajuan...</div>`;

    try {
        let allClaims = await fetchSemuaKlaimInsentifKru();
        let gilingClaims = (allClaims || []).filter(k => k.jenis_klaim === 'UPAH_GILING');
        if (gilingClaims.length === 0) {
            box.innerHTML = `<div style="color:#94a3b8; font-size:11.5px; font-style:italic; text-align:center; padding:8px;">Belum ada riwayat pengajuan Upah Giling SPN.</div>`;
            return;
        }
        let nf = new Intl.NumberFormat('id-ID');
        box.innerHTML = gilingClaims.slice(0, 15).map(k => {
            let stBg = k.status === 'CAIR' ? '#dcfce7' : (k.status === 'DITOLAK' ? '#fee2e2' : '#fef3c7');
            let stCol = k.status === 'CAIR' ? '#15803d' : (k.status === 'DITOLAK' ? '#dc2626' : '#b45309');
            let stTxt = k.status === 'CAIR' ? 'CAIR' : (k.status === 'DITOLAK' ? 'DITOLAK' : 'MENUNGGU');
            let tglDisp = k.tanggal ? k.tanggal.split('-').reverse().join('/') : '-';
            let perTxt = (k.periode_start && k.periode_end)
                ? `${k.periode_start.split('-').reverse().join('/')} – ${k.periode_end.split('-').reverse().join('/')}`
                : tglDisp;
            return `
                <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; padding:9px 10px; border-bottom:1px solid #f1f5f9; background:${k.status === 'MENUNGGU' ? '#fffbeb' : '#ffffff'}; border-radius:8px; margin-bottom:5px;">
                    <div style="min-width:0; flex:1;">
                        <div style="font-size:12px; font-weight:800; color:#0f172a; display:flex; align-items:center; gap:5px; flex-wrap:wrap;">
                            <span>Periode ${perTxt}</span>
                            <span style="background:${stBg}; color:${stCol}; font-size:9.5px; font-weight:800; padding:1px 6px; border-radius:5px;">${stTxt}</span>
                        </div>
                        <div style="font-size:10.5px; color:#64748b; margin-top:2px;">
                            Diajukan: ${tglDisp}${k.total_kg > 0 ? ` • ${nf.format(k.total_kg)} Kg` : ''}${k.catatan ? ` • ${k.catatan}` : ''}
                        </div>
                        ${k.alasan_tolak ? `<div style="font-size:10px; color:#dc2626; margin-top:2px;">Ditolak: ${k.alasan_tolak}</div>` : ''}
                    </div>
                    <div style="text-align:right; flex-shrink:0;">
                        <div style="font-size:12.5px; font-weight:900; color:#1d4ed8;">Rp ${nf.format(k.nominal)}</div>
                        <div style="display:inline-flex; gap:4px; margin-top:3px;">
                            ${k.bukti_url ? `<a href="${k.bukti_url}" target="_blank" style="background:#eff6ff; color:#1d4ed8; border:1px solid #bfdbfe; font-size:9.5px; font-weight:800; padding:2px 7px; border-radius:5px; text-decoration:none;">Bukti TF</a>` : ''}
                            ${k.status === 'MENUNGGU' ? `<button type="button" onclick="batalkanKlaimPencairanKru(${k.id})" style="background:#fff; color:#dc2626; border:1px solid #fecaca; font-size:9.5px; font-weight:800; padding:2px 7px; border-radius:5px; cursor:pointer;">Batalkan</button>` : ''}
                        </div>
                    </div>
                </div>
            `;
        }).join('');
    } catch (err) {
        box.innerHTML = `<div style="color:#dc2626; font-size:11px; padding:8px;">Gagal memuat riwayat pengajuan.</div>`;
    }
}

function ensurePasteUiModalCairGilingAdmin() {
    if (document.getElementById('btn-row-bukti-giling-admin')) return;
    let inp = document.getElementById('input-bukti-giling-admin');
    if (!inp || !inp.parentElement) return;
    inp.classList.add('hidden');
    let row = document.createElement('div');
    row.id = 'btn-row-bukti-giling-admin';
    row.style.cssText = 'display:flex; gap:6px;';
    row.innerHTML = `
        <button type="button" onclick="document.getElementById('input-bukti-giling-admin')?.click()"
            style="flex:1; padding:9px 10px; border:1.5px solid #2563eb; border-radius:9px; background:#eff6ff; color:#1d4ed8; font-size:11.5px; font-weight:800; cursor:pointer; display:flex; align-items:center; justify-content:center; gap:5px;">
            <span class="material-symbols-outlined" style="font-size:16px;">photo_camera</span> Foto / File
        </button>
        <button type="button" id="btn-paste-bukti-giling-admin" onclick="pasteBuktiGilingDariClipboard()"
            style="flex:1; padding:9px 10px; border:1.5px dashed #16a34a; border-radius:9px; background:#f0fdf4; color:#15803d; font-size:11.5px; font-weight:800; cursor:pointer; display:flex; align-items:center; justify-content:center; gap:5px;">
            <span class="material-symbols-outlined" style="font-size:16px;">content_paste</span> Paste Gambar
        </button>
    `;
    inp.parentElement.insertBefore(row, inp.nextSibling);
}

function prosesFileBuktiGilingAdmin(file) {
    if (!file) { hapusBuktiGilingAdmin(); return; }
    let reader = new FileReader();
    reader.onload = async function (e) {
        let img = new Image();
        img.onload = async function () {
            let canvas = document.createElement('canvas');
            let w = img.width, h = img.height, MAX_W = 1000;
            if (w > MAX_W) { h *= MAX_W / w; w = MAX_W; }
            canvas.width = Math.max(1, Math.round(w));
            canvas.height = Math.max(1, Math.round(h));
            canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
            let rawUrl = canvas.toDataURL('image/jpeg', 0.78);
            let finalB64 = rawUrl.split(',')[1] || '';
            let finalUrl = rawUrl;
            if (typeof kompresDataUrlAgarRamping === 'function') {
                let comp = await kompresDataUrlAgarRamping(rawUrl);
                finalB64 = comp.base64;
                finalUrl = comp.dataUrl;
            }
            window._cairGilingState.base64 = finalB64;
            window._cairGilingState.mime = 'image/jpeg';
            let prevWrap = document.getElementById('preview-bukti-giling-wrap');
            let prevImg = document.getElementById('preview-bukti-giling-img');
            if (prevImg) prevImg.src = finalUrl;
            if (prevWrap) prevWrap.classList.remove('hidden');
        };
        img.src = e.target.result;
    };
    reader.readAsDataURL(file);
}

async function pasteBuktiGilingDariClipboard() {
    try {
        if (navigator.clipboard && navigator.clipboard.read) {
            let items = await navigator.clipboard.read();
            for (let item of items) {
                let imgType = item.types.find(t => t.startsWith('image/'));
                if (imgType) {
                    let blob = await item.getType(imgType);
                    prosesFileBuktiGilingAdmin(blob);
                    return;
                }
            }
            alert("Clipboard tidak berisi gambar. Copy screenshot bukti TF dulu, lalu klik Paste Gambar atau tekan Cmd+V / Ctrl+V.");
        } else {
            alert("Browser belum mendukung tombol Paste langsung — cukup tekan Cmd+V / Ctrl+V di keyboard saat modal ini terbuka.");
        }
    } catch (err) {
        alert("Tidak bisa membaca clipboard otomatis. Langsung tekan Cmd+V / Ctrl+V di keyboard saja ya!");
    }
}
window.pasteBuktiGilingDariClipboard = pasteBuktiGilingDariClipboard;

// Dukung Cmd+V / Ctrl+V langsung saat modal Proses Pencairan Upah Giling terbuka
document.addEventListener('paste', function (e) {
    let modal = document.getElementById('modal-cair-giling-admin');
    if (!modal || modal.classList.contains('hidden') || modal.style.display === 'none') return;
    let items = e.clipboardData && e.clipboardData.items ? Array.from(e.clipboardData.items) : [];
    let imgItem = items.find(it => it.type && it.type.startsWith('image/'));
    if (!imgItem) return;
    let file = imgItem.getAsFile();
    if (file) {
        e.preventDefault();
        prosesFileBuktiGilingAdmin(file);
    }
});

function bukaModalCairGilingAdmin(klaimId) {
    let klaim = (cachedAdminAllClaims || []).find(k => Number(k.id) === Number(klaimId));
    if (!klaim) return alert("Data pengajuan giling tidak ditemukan.");
    window._cairGilingState = { klaim, base64: '', mime: '' };

    let nf = new Intl.NumberFormat('id-ID');
    let infoBox = document.getElementById('cair-giling-info-box');
    if (infoBox) {
        let perStr = (klaim.periode_start && klaim.periode_end)
            ? `${klaim.periode_start.split('-').reverse().join('/')} s/d ${klaim.periode_end.split('-').reverse().join('/')}`
            : (klaim.tanggal || '-');
        infoBox.innerHTML = `
            <div><b>${klaim.nama_kru}</b> (${klaim.role_kru})</div>
            <div style="margin-top:3px;">Periode: <b>${perStr}</b>${klaim.total_kg > 0 ? ` • ${nf.format(klaim.total_kg)} Kg` : ''}</div>
            <div style="margin-top:3px; font-size:14px;">Nominal: <b style="color:#15803d;">Rp ${nf.format(klaim.nominal)}</b></div>
        `;
    }
    hapusBuktiGilingAdmin();
    let catEl = document.getElementById('input-catatan-giling-admin');
    if (catEl) catEl.value = '';
    let modal = document.getElementById('modal-cair-giling-admin');
    if (modal) {
        // Pastikan modal berada langsung di document.body agar tidak ikut tersembunyi oleh #page-laporan saat dibuka dari #page-rekap
        if (modal.parentElement !== document.body) document.body.appendChild(modal);
        ensurePasteUiModalCairGilingAdmin();
        modal.classList.remove('hidden');
        modal.style.display = 'flex';
    }
}

function tutupModalCairGilingAdmin() {
    let modal = document.getElementById('modal-cair-giling-admin');
    if (modal) {
        modal.classList.add('hidden');
        modal.style.display = 'none';
    }
    window._cairGilingState = { klaim: null, base64: '', mime: '' };
}

function previewBuktiGilingAdmin(input) {
    let file = input && input.files ? input.files[0] : null;
    prosesFileBuktiGilingAdmin(file);
}

function hapusBuktiGilingAdmin() {
    if (window._cairGilingState) {
        window._cairGilingState.base64 = '';
        window._cairGilingState.mime = '';
    }
    let inp = document.getElementById('input-bukti-giling-admin');
    if (inp) inp.value = '';
    document.getElementById('preview-bukti-giling-wrap')?.classList.add('hidden');
}

async function eksekusiCairGilingAdmin() {
    let st = window._cairGilingState;
    if (!st || !st.klaim) return;
    let klaim = st.klaim;
    let btn = document.getElementById('btn-submit-cair-giling-admin');
    let oriTxt = btn ? btn.innerText : '';
    if (btn) { btn.disabled = true; btn.innerText = 'Memproses...'; }

    try {
        let buktiUrl = '';
        if (st.base64 && typeof uploadGambarKeSupabase === 'function') {
            let now = new Date();
            let yyyy = now.getFullYear();
            let mm = String(now.getMonth() + 1).padStart(2, '0');
            let fileName = `BUKTI_GILING_${klaim.id}_${Date.now()}.jpg`;
            buktiUrl = await uploadGambarKeSupabase(st.base64, st.mime || 'image/jpeg', `bukti_giling_cair/${yyyy}-${mm}`, fileName);
        }

        let catatanBayar = String(document.getElementById('input-catatan-giling-admin')?.value || '').trim();
        let nowIso = new Date().toISOString();
        let oldMeta = parseManifestSafe(klaim._raw)[0] || {};
        let newMeta = {
            ...oldMeta,
            status: 'CAIR',
            tanggal_cair: nowIso,
            disetujui_oleh: activeUser || 'Admin',
            bukti_url: buktiUrl || oldMeta.bukti_url || '',
            catatan: catatanBayar ? `${oldMeta.catatan || ''} | ${catatanBayar}`.replace(/^ \| /, '') : (oldMeta.catatan || '')
        };

        let res = await fetch(`${SUPA_URL}/rest/v1/trip_pengiriman?id=eq.${klaim.id}`, {
            method: 'PATCH',
            headers: getSupaWriteHeaders('minimal'),
            body: JSON.stringify({
                status_klaim: 'CAIR',
                manifest_items: [newMeta]
            })
        });
        if (!res.ok) throw new Error("Gagal menyimpan pencairan Upah Giling.");

        if (typeof window.catatInboxLogCBL === 'function') {
            let nfGL = new Intl.NumberFormat('id-ID');
            window.catatInboxLogCBL({
                kategori: 'BAYAR_KRU',
                judul: `Upah Giling SPN Dicairkan: ${klaim.nama_kru}`,
                pesan: `Rp ${nfGL.format(klaim.nominal)} (CAIR)${catatanBayar ? ` · ${catatanBayar}` : ''}`,
                pengirim: activeUser || 'Admin',
                relasi: klaim.nama_kru,
                meta: { nominal: klaim.nominal, status: 'CAIR', jenis: 'UPAH_GILING' }
            });
        }
        tutupModalCairGilingAdmin();
        alert(`Pencairan Upah Giling SPN sebesar Rp ${new Intl.NumberFormat('id-ID').format(klaim.nominal)} berhasil diproses!`);
        await renderRekapPayrollAdmin();
    } catch (err) {
        alert("Gagal memproses pencairan Upah Giling: " + err.message);
    } finally {
        if (btn) { btn.disabled = false; btn.innerText = oriTxt; }
    }
}

window.ajukanKlaimUpahGilingOtomatis = ajukanKlaimUpahGilingOtomatis;
window.renderRiwayatPengajuanGiling = renderRiwayatPengajuanGiling;
window.bukaModalCairGilingAdmin = bukaModalCairGilingAdmin;
window.tutupModalCairGilingAdmin = tutupModalCairGilingAdmin;
window.previewBuktiGilingAdmin = previewBuktiGilingAdmin;
window.hapusBuktiGilingAdmin = hapusBuktiGilingAdmin;
window.eksekusiCairGilingAdmin = eksekusiCairGilingAdmin;

function bukaModalAjukanCairAgus(jenisKlaim) {
    let st = window._dompetAgusState;
    if (!st.user) return alert("Data akun Pak Agus belum termuat.");
    let isPanggul = (jenisKlaim === 'UPAH_PANGGUL');
    let cyc = isPanggul
        ? (st.panggulFullPeriod || null)
        : (st.eligibleCutoff || (typeof getLatestEligibleCutoffCycle25 === 'function' ? getLatestEligibleCutoffCycle25(new Date()) : null));
    let maxNom = isPanggul ? (st.availPanggul || 0) : (st.availMuat || 0);
    let berjalanNom = isPanggul ? 0 : (st.berjalanMuat || 0);
    let nf = new Intl.NumberFormat('id-ID');

    if (maxNom <= 0) {
        if (isPanggul) {
            return alert(`Saldo Upah Panggul siap cair saat ini Rp 0 (atau sedang menunggu persetujuan Admin).`);
        }
        let rangeTxt = cyc ? cyc.shortRange : '01–25';
        let unlockTxt = cyc ? cyc.nextUnlockLabel : '25 bulan depan';
        return alert(berjalanNom > 0
            ? `Saldo Insentif Bantu Muat periode ${rangeTxt} sudah lunas Rp 0.\n\nSaldo berjalan Rp ${nf.format(berjalanNom)} (tgl 26 s/d hari ini) baru bisa dicairkan setelah tutup buku ${unlockTxt}.`
            : `Saldo Insentif Bantu Muat siap cair periode ${rangeTxt} saat ini Rp 0.`);
    }

    window._dompetKruState.modalTarget = {
        userId: st.user.id,
        nama: st.user.nama,
        role: st.user.role || 'petugas PM',
        maxNominal: maxNom,
        isAdminDirect: false,
        jenisKlaim: jenisKlaim,
        periodeStart: cyc ? cyc.startDate : null,
        periodeEnd: cyc ? cyc.endDate : null,
        periodeLabel: cyc ? cyc.shortRange : null
    };

    let modal = document.getElementById('modal-ajukan-cair-kru');
    let titleEl = document.getElementById('modal-cair-kru-title');
    let elSaldo = document.getElementById('modal-cair-kru-saldo');
    let elNama = document.getElementById('modal-cair-kru-nama');
    let elNom = document.getElementById('input-nominal-cair-kru');
    let elCat = document.getElementById('input-catatan-cair-kru');
    let btnSub = document.getElementById('btn-submit-cair-kru');

    if (titleEl) titleEl.innerText = isPanggul ? 'Ajukan Pencairan Upah Panggul (Full 1 Bulan)' : 'Ajukan Pencairan Insentif Muat (Tutup Buku Tgl 25)';
    if (elSaldo) elSaldo.innerText = `Rp ${nf.format(maxNom)}${cyc ? ` · Periode ${cyc.shortRange}` : ''}`;
    if (elNama) elNama.innerText = `${st.user.nama} (${isPanggul ? 'Kantong Upah Panggul' : 'Kantong Insentif Muat'})`;
    if (elNom) {
        elNom.value = nf.format(maxNom);
        elNom.readOnly = true;
        elNom.style.background = '#f1f5f9';
        elNom.title = isPanggul ? 'Nominal penuh Upah Panggul (01 s/d akhir bulan)' : 'Nominal dikunci penuh (100% bersih s/d tutup buku tgl 25)';
    }
    if (elCat) elCat.value = cyc ? `Pencairan penuh periode ${cyc.shortRange}` : '';
    if (btnSub) btnSub.innerText = isPanggul ? 'Ajukan Cair Penuh Panggul' : 'Ajukan Cair Penuh Muat';

    if (modal) modal.classList.remove('hidden');
}

window.loadDompetPakAgus = loadDompetPakAgus;
window.setTabDompetAgus = setTabDompetAgus;
window.setPeriodeDompetAgus = setPeriodeDompetAgus;
window.bukaModalAjukanCairAgus = bukaModalAjukanCairAgus;
