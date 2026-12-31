// ====================================================================
// 7B. RANKING KINERJA KRU (SISTEM POIN TRANSPARAN) & RAPOR CETAK PER KRU
// ====================================================================

window._adminRankingState = {
    periode: 'ini',   // 'ini' | 'lalu' | 'all'
    role: 'all',      // 'all' | 'sopir' | 'kernek'
    sort: 'poin',     // 'poin' | 'tonase' | 'rit' | 'suportif'
    periodeLabel: '',
    rows: [],
    activeRapor: null
};

function setAdminRankingPeriode(per) {
    window._adminRankingState.periode = per;
    ['ini', 'lalu', 'all'].forEach(k => {
        let btn = document.getElementById(`btn-rank-per-${k}`);
        if (btn) {
            btn.style.background = (k === per) ? '#15803d' : 'transparent';
            btn.style.color = (k === per) ? '#ffffff' : '#64748b';
        }
    });
    renderAdminRankingKinerjaKru();
}

function setAdminRankingRole(role) {
    window._adminRankingState.role = role;
    ['all', 'sopir', 'kernek'].forEach(k => {
        let btn = document.getElementById(`btn-rank-role-${k}`);
        if (btn) {
            btn.style.borderColor = (k === role) ? '#2563eb' : '#cbd5e1';
            btn.style.background = (k === role) ? '#eff6ff' : '#ffffff';
            btn.style.color = (k === role) ? '#1d4ed8' : '#475569';
        }
    });
    renderAdminRankingUIOnly();
}

function setAdminRankingSort(sort) {
    window._adminRankingState.sort = sort;
    ['poin', 'tonase', 'rit', 'suportif'].forEach(k => {
        let btn = document.getElementById(`btn-rank-sort-${k}`);
        if (btn) {
            btn.style.borderColor = (k === sort) ? '#15803d' : '#cbd5e1';
            btn.style.background = (k === sort) ? '#15803d' : '#ffffff';
            btn.style.color = (k === sort) ? '#ffffff' : '#475569';
        }
    });
    renderAdminRankingUIOnly();
}

async function renderAdminRankingKinerjaKru() {
    let tbody = document.getElementById('admin-ranking-tbody');
    let podium = document.getElementById('admin-ranking-podium');
    if (!tbody) return;

    let st = window._adminRankingState;
    let now = new Date();
    let pad = n => String(n).padStart(2, '0');
    let startDate, endDate, periodeLabel;

    if (st.periode === 'lalu') {
        let d = new Date(now.getFullYear(), now.getMonth() - 1, 1);
        let lastD = new Date(d.getFullYear(), d.getMonth() + 1, 0);
        startDate = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-01`;
        endDate = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(lastD.getDate())}`;
        periodeLabel = d.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
    } else if (st.periode === 'all') {
        startDate = CUTOFF_SHARING_KRU_DATE;
        endDate = `${now.getFullYear() + 1}-12-31`;
        periodeLabel = 'Semua (Sejak 01 Des 2026)';
    } else {
        let lastD = new Date(now.getFullYear(), now.getMonth() + 1, 0);
        startDate = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-01`;
        endDate = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(lastD.getDate())}`;
        periodeLabel = now.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
    }

    st.periodeLabel = periodeLabel;

    let tripsSource = [];
    if (startDate >= CUTOFF_SHARING_KRU_DATE && Array.isArray(cachedAdminAllCutoffTrips) && cachedAdminAllCutoffTrips.length > 0) {
        tripsSource = cachedAdminAllCutoffTrips.filter(tr => tr.tanggal >= startDate && tr.tanggal <= endDate);
    } else {
        tripsSource = await fetchTripsByDateRange(startDate, endDate);
    }

    let selesaiTrips = (tripsSource || []).filter(tr => tr && tr.status_trip === 'SELESAI' && tr.armada !== KLAIM_KRU_ARMADA_SENTINEL);
    let users = window.tripState?.cachedUsers || [];
    let map = {};
    users.forEach(u => {
        let rLow = String(u.role || '').toLowerCase();
        if (rLow === 'admin' || rLow === 'admin jurnal') return;
        map[u.id] = {
            id: u.id,
            nama: u.nama,
            role: u.role || 'kru',
            ritJual: 0,
            ritMutasi: 0,
            sesiBongkar: 0,
            kgMuat: 0,
            kgBongkar: 0,
            kgMutasi: 0,
            hakSharingRp: 0
        };
    });

    selesaiTrips.forEach(tr => {
        let meta = getTripMetaInfo(tr);
        let kruSplit = getTripKruSplit(tr);
        let kruIds = kruSplit.allIds;
        let antarSet = new Set(kruSplit.antarIds);
        if (kruIds.length === 0) return;

        let kg = parseFloat(tr.total_kg) || 0;
        let nKru = kruIds.length;
        let nDiv = getTripEffectiveDivisor(tr);
        let porsiKg = Math.round(kg / nDiv);
        let isMandiri = (tr.armada === 'Ambil Mandiri' || String(tr.armada || '').toLowerCase().includes('ambil'));

        if (meta.isBongkarMasuk) {
            kruIds.forEach(uid => {
                if (!map[uid]) return;
                map[uid].sesiBongkar += 1;
                map[uid].kgBongkar += porsiKg;
            });
        } else if (meta.isMutasi) {
            kruIds.forEach(uid => {
                if (!map[uid]) return;
                if (antarSet.has(uid)) map[uid].ritMutasi += 1;
                map[uid].kgMutasi += porsiKg;
            });
        } else {
            // Penjualan komersial / Ambil Mandiri PM
            let layak = isTripLayakSharingKru(tr);
            let tarif = layak ? getTarifSharingKruPerKg(tr.tanggal) : 0;
            let poolRp = Math.round(kg * tarif);
            let perOrg = Math.floor(poolRp / nKru);
            let sisa = poolRp - (perOrg * nKru);

            kruIds.forEach((uid, idx) => {
                if (!map[uid]) return;
                map[uid].kgMuat += porsiKg;
                if (!isMandiri && antarSet.has(uid)) map[uid].ritJual += 1;
                if (layak && tarif > 0) {
                    map[uid].hakSharingRp += perOrg + (idx === nKru - 1 ? sisa : 0);
                }
            });
        }
    });

    // Hitung Poin Langsung (Opsi A — Transparan & Tanpa Dobel Hitung)
    // Muat Keluar (Penjualan + Mutasi): 1 poin / 100 Kg | Bongkar Masuk: 1 poin / 100 Kg | Rit Jual: 5 poin | Rit Mutasi: 15 poin
    let rows = Object.values(map).map(u => {
        let totalKgKeluar = u.kgMuat + u.kgMutasi;
        let poinMuat = Math.round(totalKgKeluar / 100);
        let poinBongkar = Math.round(u.kgBongkar / 100);
        let poinRitJual = u.ritJual * 5;
        let poinRitMutasi = u.ritMutasi * 15;
        let totalPoin = poinMuat + poinBongkar + poinRitJual + poinRitMutasi;
        let totalKgFisik = totalKgKeluar + u.kgBongkar;
        let totalRit = u.ritJual + u.ritMutasi;
        let totalSuportif = u.ritMutasi + u.sesiBongkar;
        return {
            ...u,
            kgMuat: totalKgKeluar,
            poinMuat,
            poinBongkar,
            poinRitJual,
            poinRitMutasi,
            totalPoin,
            totalKgFisik,
            totalRit,
            totalSuportif
        };
    }).filter(u => u.totalPoin > 0 || u.totalKgFisik > 0 || u.totalRit > 0 || u.sesiBongkar > 0);

    st.rows = rows;
    renderAdminRankingUIOnly();
}

function renderAdminRankingUIOnly() {
    let tbody = document.getElementById('admin-ranking-tbody');
    let podium = document.getElementById('admin-ranking-podium');
    if (!tbody) return;

    let st = window._adminRankingState;
    let nf = new Intl.NumberFormat('id-ID');
    let list = [...(st.rows || [])];

    if (st.role === 'sopir') {
        list = list.filter(u => String(u.role || '').toLowerCase().includes('sopir'));
    } else if (st.role === 'kernek') {
        list = list.filter(u => !String(u.role || '').toLowerCase().includes('sopir'));
    }

    const sorters = {
        poin: (a, b) => b.totalPoin - a.totalPoin || b.totalKgFisik - a.totalKgFisik,
        tonase: (a, b) => b.totalKgFisik - a.totalKgFisik || b.totalPoin - a.totalPoin,
        rit: (a, b) => b.totalRit - a.totalRit || b.totalPoin - a.totalPoin,
        suportif: (a, b) => b.totalSuportif - a.totalSuportif || b.kgBongkar - a.kgBongkar
    };
    list.sort(sorters[st.sort] || sorters.poin);

    if (list.length === 0) {
        if (podium) podium.innerHTML = '';
        tbody.innerHTML = `<tr><td colspan="7" style="text-align:center; padding:24px; color:#94a3b8; font-style:italic;">Belum ada data kinerja kru untuk periode ${st.periodeLabel}.</td></tr>`;
        return;
    }

    let topSup = [...list].sort((a, b) => b.totalSuportif - a.totalSuportif)[0];
    let topSupId = (topSup && topSup.totalSuportif > 0) ? topSup.id : null;

    if (podium) {
        const styles = [
            { border: '#f59e0b', bg: '#fffbeb', badgeBg: '#fef3c7', badgeColor: '#b45309', label: 'Peringkat #1' },
            { border: '#94a3b8', bg: '#f8fafc', badgeBg: '#e2e8f0', badgeColor: '#334155', label: 'Peringkat #2' },
            { border: '#fb923c', bg: '#fff7ed', badgeBg: '#ffedd5', badgeColor: '#c2410c', label: 'Peringkat #3' }
        ];
        podium.innerHTML = list.slice(0, 3).map((u, idx) => {
            let cfg = styles[idx];
            let supBadge = (u.id === topSupId)
                ? `<span style="background:#f3e8ff; color:#7e22ce; font-size:9.5px; font-weight:800; padding:2px 6px; border-radius:6px;">Paling Suportif</span>`
                : '';
            return `
                <div style="background:${cfg.bg}; border:1.5px solid ${cfg.border}; border-radius:12px; padding:12px; display:flex; flex-direction:column; justify-content:space-between; gap:8px;">
                    <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:6px;">
                        <div>
                            <span style="background:${cfg.badgeBg}; color:${cfg.badgeColor}; font-size:10px; font-weight:800; padding:2px 7px; border-radius:10px; display:inline-flex; align-items:center; gap:3px;">
                                <span class="material-symbols-outlined" style="font-size:12px;">emoji_events</span>${cfg.label}
                            </span>
                            <div style="font-size:14px; font-weight:900; color:#0f172a; margin-top:5px;">${u.nama}</div>
                            <div style="font-size:10.5px; color:#64748b; text-transform:capitalize;">${u.role}</div>
                        </div>
                        <div style="text-align:right;">
                            <div style="font-size:20px; font-weight:900; color:#15803d; line-height:1.1;">${nf.format(u.totalPoin)}</div>
                            <div style="font-size:9.5px; color:#64748b; font-weight:700;">Total Poin</div>
                        </div>
                    </div>
                    <div style="background:#ffffff; border:1px solid #e2e8f0; border-radius:8px; padding:7px 9px; font-size:10.5px; color:#334155; display:flex; justify-content:space-between; gap:6px;">
                        <span>Fisik: <b>${nf.format(u.totalKgFisik)} Kg</b></span>
                        <span><b>${u.totalRit} Rit</b>${u.sesiBongkar > 0 ? ` • ${u.sesiBongkar} Bkr` : ''}</span>
                    </div>
                    <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
                        <div>${supBadge}</div>
                        <button type="button" onclick="bukaModalRaporKinerjaKru(${u.id}, ${idx + 1}, ${list.length})"
                            style="background:none; border:none; color:#15803d; font-size:11px; font-weight:800; cursor:pointer; display:inline-flex; align-items:center; gap:2px; padding:0;">
                            Rapor &amp; Cetak <span class="material-symbols-outlined" style="font-size:14px;">chevron_right</span>
                        </button>
                    </div>
                </div>
            `;
        }).join('');
    }

    tbody.innerHTML = list.map((u, idx) => {
        let rankNum = idx + 1;
        return `
            <tr style="border-bottom:1px solid #e2e8f0;">
                <td style="padding:9px 8px; text-align:center; font-weight:900; color:${rankNum === 1 ? '#b45309' : '#334155'};">${rankNum}</td>
                <td style="padding:9px 8px;">
                    <div style="font-weight:800; color:#0f172a;">${u.nama}</div>
                    <div style="font-size:10px; color:#64748b; text-transform:capitalize;">${u.role}</div>
                </td>
                <td style="padding:9px 8px; text-align:right;">
                    <div style="font-weight:800; color:#1e3a8a;">${u.totalRit} Rit</div>
                    <div style="font-size:10px; color:#7c3aed;">${u.ritJual} Jual • ${u.ritMutasi} Mutasi</div>
                </td>
                <td style="padding:9px 8px; text-align:right; font-weight:700; color:#15803d;">${nf.format(u.kgMuat)} Kg</td>
                <td style="padding:9px 8px; text-align:right;">
                    <div style="font-weight:700; color:#b45309;">${nf.format(u.kgBongkar)} Kg</div>
                    <div style="font-size:10px; color:#64748b;">${u.sesiBongkar}x Bongkar</div>
                </td>
                <td style="padding:9px 8px; text-align:right;">
                    <div style="font-size:13px; font-weight:900; color:#15803d;">${nf.format(u.totalPoin)} Poin</div>
                    <div style="font-size:9.5px; color:#64748b;">${u.poinMuat}+${u.poinBongkar}+${u.poinRitJual}+${u.poinRitMutasi}</div>
                </td>
                <td style="padding:9px 8px; text-align:center; white-space:nowrap;">
                    <button type="button" onclick="bukaModalRaporKinerjaKru(${u.id}, ${rankNum}, ${list.length})"
                        style="background:#15803d; color:#ffffff; border:none; padding:5px 9px; border-radius:6px; font-size:10.5px; font-weight:800; cursor:pointer; display:inline-flex; align-items:center; gap:3px;">
                        <span class="material-symbols-outlined" style="font-size:13px;">print</span> Rapor
                    </button>
                </td>
            </tr>
        `;
    }).join('');
}

function bukaModalRaporKinerjaKru(userId, rankNum, totalKru) {
    let st = window._adminRankingState;
    let u = (st.rows || []).find(x => Number(x.id) === Number(userId));
    if (!u) return alert("Data kinerja kru tidak ditemukan.");

    st.activeRapor = { u, rankNum, totalKru, periodeLabel: st.periodeLabel };
    let nf = new Intl.NumberFormat('id-ID');
    let body = document.getElementById('modal-rapor-kinerja-body');
    if (body) {
        body.innerHTML = `
            <div style="background:#f8fafc; border:1px solid #cbd5e1; border-radius:14px; padding:14px;">
                <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px; border-bottom:1px solid #e2e8f0; padding-bottom:10px; margin-bottom:12px;">
                    <div>
                        <div style="font-size:10px; font-weight:800; color:#15803d; text-transform:uppercase; letter-spacing:0.5px;">PT Cita Benggala Lestari • Rapor Kinerja</div>
                        <div style="font-size:17px; font-weight:900; color:#0f172a; margin-top:2px;">${u.nama}</div>
                        <div style="font-size:11px; color:#64748b; text-transform:capitalize;">${u.role} • Periode ${st.periodeLabel}</div>
                    </div>
                    <div style="text-align:right;">
                        <span style="background:#15803d; color:#ffffff; font-size:10.5px; font-weight:800; padding:3px 9px; border-radius:8px; display:inline-block;">Peringkat #${rankNum} / ${totalKru}</span>
                        <div style="font-size:20px; font-weight:900; color:#15803d; margin-top:4px;">${nf.format(u.totalPoin)} <span style="font-size:11px; color:#64748b; font-weight:700;">Poin</span></div>
                    </div>
                </div>

                <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; margin-bottom:12px;">
                    <div style="background:#ffffff; border:1px solid #e2e8f0; border-radius:10px; padding:9px 10px;">
                        <div style="font-size:10px; color:#64748b; font-weight:700;">Total Rit Pengantaran</div>
                        <div style="font-size:15px; font-weight:900; color:#1e3a8a; margin-top:2px;">${u.totalRit} Rit</div>
                        <div style="font-size:10px; color:#7c3aed; font-weight:700;">${u.ritJual} Penjualan • ${u.ritMutasi} Mutasi</div>
                    </div>
                    <div style="background:#ffffff; border:1px solid #e2e8f0; border-radius:10px; padding:9px 10px;">
                        <div style="font-size:10px; color:#64748b; font-weight:700;">Total Muat (Barang Keluar)</div>
                        <div style="font-size:15px; font-weight:900; color:#15803d; margin-top:2px;">${nf.format(u.kgMuat)} Kg</div>
                        <div style="font-size:10px; color:#64748b;">Porsi fisik pengiriman</div>
                    </div>
                    <div style="background:#ffffff; border:1px solid #e2e8f0; border-radius:10px; padding:9px 10px;">
                        <div style="font-size:10px; color:#64748b; font-weight:700;">Total Bongkar (Barang Masuk)</div>
                        <div style="font-size:15px; font-weight:900; color:#b45309; margin-top:2px;">${nf.format(u.kgBongkar)} Kg</div>
                        <div style="font-size:10px; color:#0f766e; font-weight:700;">${u.sesiBongkar}x Bongkar • Sudah Cair</div>
                    </div>
                    <div style="background:#ffffff; border:1px solid #e2e8f0; border-radius:10px; padding:9px 10px;">
                        <div style="font-size:10px; color:#64748b; font-weight:700;">Hak Sharing Tonase</div>
                        <div style="font-size:15px; font-weight:900; color:#2563eb; margin-top:2px;">Rp ${nf.format(u.hakSharingRp)}</div>
                        <div style="font-size:10px; color:#64748b;">Periode ${st.periodeLabel}</div>
                    </div>
                </div>

                <div style="background:#ffffff; border:1px solid #e2e8f0; border-radius:10px; padding:10px 12px; font-size:11px;">
                    <div style="font-weight:800; color:#0f172a; margin-bottom:6px;">Rincian Perolehan Poin</div>
                    <div style="display:flex; justify-content:space-between; padding:4px 0; border-bottom:1px solid #f1f5f9;">
                        <span style="color:#475569;">Muat Keluar (${nf.format(u.kgMuat)} Kg @ 1 poin/100 Kg)</span>
                        <b style="color:#15803d;">+${nf.format(u.poinMuat)} poin</b>
                    </div>
                    <div style="display:flex; justify-content:space-between; padding:4px 0; border-bottom:1px solid #f1f5f9;">
                        <span style="color:#475569;">Bongkar Masuk (${nf.format(u.kgBongkar)} Kg @ 1 poin/100 Kg)</span>
                        <b style="color:#b45309;">+${nf.format(u.poinBongkar)} poin</b>
                    </div>
                    <div style="display:flex; justify-content:space-between; padding:4px 0; border-bottom:1px solid #f1f5f9;">
                        <span style="color:#475569;">Rit Penjualan (${u.ritJual} Rit × 5 poin)</span>
                        <b style="color:#2563eb;">+${nf.format(u.poinRitJual)} poin</b>
                    </div>
                    <div style="display:flex; justify-content:space-between; padding:4px 0; border-bottom:1px solid #f1f5f9;">
                        <span style="color:#475569;">Rit Mutasi Non-Insentif (${u.ritMutasi} Rit × 15 poin)</span>
                        <b style="color:#7c3aed;">+${nf.format(u.poinRitMutasi)} poin</b>
                    </div>
                    <div style="display:flex; justify-content:space-between; padding-top:6px; font-size:12.5px; font-weight:900; color:#0f172a;">
                        <span>TOTAL POIN KINERJA</span>
                        <span style="color:#15803d;">${nf.format(u.totalPoin)} Poin</span>
                    </div>
                </div>
            </div>
        `;
    }
    document.getElementById('modal-rapor-kinerja-kru')?.classList.remove('hidden');
}

function tutupModalRaporKinerjaKru() {
    document.getElementById('modal-rapor-kinerja-kru')?.classList.add('hidden');
}

function salinRingkasanWaRaporKru() {
    let r = window._adminRankingState?.activeRapor;
    if (!r) return;
    let nf = new Intl.NumberFormat('id-ID');
    let { u, rankNum, totalKru, periodeLabel } = r;
    let teks = [
        `*RAPOR KINERJA KRU — PT CITA BENGGALA LESTARI*`,
        `Periode: *${periodeLabel}*`,
        `Nama: *${u.nama}* (${u.role})`,
        `Peringkat: *#${rankNum} dari ${totalKru} Kru*`,
        `Total Poin: *${nf.format(u.totalPoin)} Poin*`,
        ``,
        `*Ringkasan Aktivitas:*`,
        `• Total Rit: ${u.totalRit} Rit (${u.ritJual} Penjualan, ${u.ritMutasi} Mutasi)`,
        `• Total Muat Keluar: ${nf.format(u.kgMuat)} Kg (+${nf.format(u.poinMuat)} poin)`,
        `• Total Bongkar Masuk: ${nf.format(u.kgBongkar)} Kg / ${u.sesiBongkar}x (+${nf.format(u.poinBongkar)} poin • Sudah Cair)`,
        `• Poin Rit: +${nf.format(u.poinRitJual)} (Jual) & +${nf.format(u.poinRitMutasi)} (Mutasi)`,
        `• Hak Sharing Tonase: Rp ${nf.format(u.hakSharingRp)}`,
        ``,
        `Terima kasih atas kerja kerasnya!`
    ].join('\n');

    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(teks).then(() => {
            alert(`Ringkasan WA rapor ${u.nama} berhasil disalin! Silakan paste langsung ke WhatsApp.`);
        }).catch(() => {
            prompt("Salin teks WA berikut:", teks);
        });
    } else {
        prompt("Salin teks WA berikut:", teks);
    }
}

function cetakPdfRaporKinerjaKru() {
    let r = window._adminRankingState?.activeRapor;
    if (!r) return;
    let nf = new Intl.NumberFormat('id-ID');
    let { u, rankNum, totalKru, periodeLabel } = r;
    let tglCetak = new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });

    let win = window.open('', '_blank', 'width=820,height=900');
    if (!win) return alert("Izinkan pop-up browser untuk mencetak rapor PDF.");

    win.document.write(`
        <!DOCTYPE html>
        <html lang="id">
        <head>
            <meta charset="UTF-8">
            <title>Rapor Kinerja - ${u.nama} (${periodeLabel})</title>
            <style>
                body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; color: #0f172a; margin: 0; padding: 24px; background: #ffffff; }
                .box { max-width: 680px; margin: 0 auto; border: 1.5px solid #cbd5e1; border-radius: 12px; padding: 22px; }
                .head { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #15803d; padding-bottom: 12px; margin-bottom: 16px; }
                .brand { font-size: 11px; font-weight: 800; color: #15803d; text-transform: uppercase; letter-spacing: 0.6px; }
                .name { font-size: 22px; font-weight: 900; margin: 4px 0 2px 0; }
                .sub { font-size: 12px; color: #475569; text-transform: capitalize; }
                .rank-pill { background: #15803d; color: #ffffff; padding: 4px 12px; border-radius: 8px; font-size: 12px; font-weight: 800; display: inline-block; }
                .poin-big { font-size: 26px; font-weight: 900; color: #15803d; margin-top: 6px; }
                .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-bottom: 16px; }
                .card { border: 1px solid #cbd5e1; border-radius: 8px; padding: 10px 12px; background: #f8fafc; }
                .card-lbl { font-size: 10.5px; color: #64748b; font-weight: 700; text-transform: uppercase; }
                .card-val { font-size: 17px; font-weight: 900; margin-top: 3px; color: #0f172a; }
                .card-sub { font-size: 10.5px; color: #475569; margin-top: 2px; }
                table { width: 100%; border-collapse: collapse; font-size: 12px; margin-bottom: 16px; }
                th, td { border: 1px solid #cbd5e1; padding: 8px 10px; }
                th { background: #f1f5f9; text-align: left; font-weight: 800; }
                td.num { text-align: right; font-weight: 700; }
                .tot-row td { background: #f0fdf4; font-weight: 900; font-size: 13px; color: #15803d; }
                .foot { display: flex; justify-content: space-between; font-size: 10.5px; color: #64748b; border-top: 1px dashed #cbd5e1; padding-top: 10px; }
                @media print { body { padding: 0; } .box { border: none; } }
            </style>
        </head>
        <body>
            <div class="box">
                <div class="head">
                    <div>
                        <div class="brand">PT Cita Benggala Lestari • Rapor Kinerja Kru</div>
                        <div class="name">${u.nama}</div>
                        <div class="sub">${u.role} • Periode ${periodeLabel}</div>
                    </div>
                    <div style="text-align:right;">
                        <div class="rank-pill">Peringkat #${rankNum} dari ${totalKru} Kru</div>
                        <div class="poin-big">${nf.format(u.totalPoin)} Poin</div>
                    </div>
                </div>

                <div class="grid">
                    <div class="card">
                        <div class="card-lbl">Total Rit Pengantaran</div>
                        <div class="card-val">${u.totalRit} Rit</div>
                        <div class="card-sub">${u.ritJual} Penjualan • ${u.ritMutasi} Mutasi (Non-Insentif)</div>
                    </div>
                    <div class="card">
                        <div class="card-lbl">Total Muat (Barang Keluar)</div>
                        <div class="card-val">${nf.format(u.kgMuat)} Kg</div>
                        <div class="card-sub">Porsi fisik pengiriman &amp; muat</div>
                    </div>
                    <div class="card">
                        <div class="card-lbl">Total Bongkar (Barang Masuk)</div>
                        <div class="card-val">${nf.format(u.kgBongkar)} Kg</div>
                        <div class="card-sub">${u.sesiBongkar}x Bongkar • Sudah Cair Harian</div>
                    </div>
                    <div class="card">
                        <div class="card-lbl">Hak Sharing Tonase</div>
                        <div class="card-val">Rp ${nf.format(u.hakSharingRp)}</div>
                        <div class="card-sub">Akumulasi periode ${periodeLabel}</div>
                    </div>
                </div>

                <table>
                    <thead>
                        <tr>
                            <th>Komponen Penilaian Kinerja</th>
                            <th style="text-align:right;">Volume / Jumlah</th>
                            <th style="text-align:right;">Rumus Poin</th>
                            <th style="text-align:right;">Perolehan Poin</th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr>
                            <td>Muat / Kirim Barang Keluar</td>
                            <td class="num">${nf.format(u.kgMuat)} Kg</td>
                            <td class="num">1 poin / 100 Kg</td>
                            <td class="num">+${nf.format(u.poinMuat)}</td>
                        </tr>
                        <tr>
                            <td>Bongkar Barang Masuk</td>
                            <td class="num">${nf.format(u.kgBongkar)} Kg (${u.sesiBongkar}x)</td>
                            <td class="num">1 poin / 100 Kg</td>
                            <td class="num">+${nf.format(u.poinBongkar)}</td>
                        </tr>
                        <tr>
                            <td>Frekuensi Rit Penjualan</td>
                            <td class="num">${u.ritJual} Rit</td>
                            <td class="num">5 poin / Rit</td>
                            <td class="num">+${nf.format(u.poinRitJual)}</td>
                        </tr>
                        <tr>
                            <td>Frekuensi Rit Mutasi (Non-Insentif)</td>
                            <td class="num">${u.ritMutasi} Rit</td>
                            <td class="num">15 poin / Rit</td>
                            <td class="num">+${nf.format(u.poinRitMutasi)}</td>
                        </tr>
                        <tr class="tot-row">
                            <td colspan="3">TOTAL POIN KINERJA</td>
                            <td class="num">${nf.format(u.totalPoin)} Poin</td>
                        </tr>
                    </tbody>
                </table>

                <div class="foot">
                    <span>Dicetak oleh: ${activeUser || 'Admin'} • ${tglCetak}</span>
                    <span>CBL Connect • Sistem Kinerja Kru</span>
                </div>
            </div>
            <script>window.onload = function() { window.print(); };<\/script>
        </body>
        </html>
    `);
    win.document.close();
}

async function hapusTripDariAuditAdmin(tripId) {
    if (!confirm("Hapus baris trip/catatan ini dari tabel trip_pengiriman?\n\n(Biaya solar truk terkait di Cashflow & Dompet Rembes jika ada juga akan ikut dibersihkan. Data penjualan/stok di tabel transaksi_pakan tetap aman.)")) return;
    try {
        let headers = getSupaWriteHeaders('minimal');
        let res = await fetch(`${SUPA_URL}/rest/v1/trip_pengiriman?id=eq.${tripId}`, {
            method: 'DELETE',
            headers
        });
        if (!res.ok) throw new Error("Gagal menghapus baris trip.");

        // Ikut bersihkan entri Uang Jalan Solar Truk [TRIP:<id>] di cashflow & dompet_rembes jika ada
        let tag = `[TRIP:${tripId}]`;
        try {
            let resCf = await fetch(`${SUPA_URL}/rest/v1/cashflow?keterangan=like.*${encodeURIComponent(tag)}*&select=id`, {
                headers: { 'apikey': SUPA_ANON_KEY, 'Authorization': `Bearer ${SUPA_ANON_KEY}` }
            });
            let cfRows = resCf.ok ? await resCf.json() : [];
            if (Array.isArray(cfRows) && cfRows.length > 0) {
                for (let er of cfRows) {
                    if (er && er.id && typeof window.hapusSyncDompetByCashflowId === 'function') {
                        await window.hapusSyncDompetByCashflowId(er.id);
                    }
                }
                await fetch(`${SUPA_URL}/rest/v1/cashflow?keterangan=like.*${encodeURIComponent(tag)}*`, {
                    method: 'DELETE',
                    headers
                });
            }
        } catch (eClean) {
            console.warn("Gagal bersihkan cashflow solar truk terkait trip:", eClean);
        }

        await renderRekapPayrollAdmin();
    } catch (err) {
        alert("Gagal menghapus trip: " + err.message);
    }
}

async function prosesKlaimInsentifAdmin(klaimId, newStatus) {
    let klaim = (cachedAdminAllClaims || []).find(k => k.id == klaimId);
    if (!klaim) return alert("Data pengajuan tidak ditemukan.");

    if (newStatus === 'CAIR') {
        bukaModalAccKlaimAdmin(klaim);
        return;
    }

    let alasan = prompt(`Alasan menolak pengajuan pencairan ${klaim.nama_kru} (opsional):`, '') || '';
    try {
        let oldMeta = parseManifestSafe(klaim._raw)[0] || {};
        let newMeta = {
            ...oldMeta,
            status: 'DITOLAK',
            tanggal_cair: null,
            disetujui_oleh: activeUser || 'Admin',
            alasan_tolak: alasan,
            cashflow_id: null
        };
        let res = await fetch(`${SUPA_URL}/rest/v1/trip_pengiriman?id=eq.${klaimId}`, {
            method: 'PATCH',
            headers: getSupaWriteHeaders('minimal'),
            body: JSON.stringify({
                status_klaim: 'DITOLAK',
                manifest_items: [newMeta]
            })
        });
        if (!res.ok) throw new Error("Gagal menolak pengajuan.");
        alert(`Pengajuan pencairan ${klaim.nama_kru} ditolak.`);
        await renderRekapPayrollAdmin();
    } catch (err) {
        alert("Gagal memproses penolakan: " + err.message);
    }
}

function bukaModalAccKlaimAdmin(klaim) {
    if (!klaim) return;
    let nf = new Intl.NumberFormat('id-ID');
    let isUpahPanggul = (klaim.jenis_klaim === 'UPAH_PANGGUL');
    let labelJenis = isUpahPanggul ? 'Upah Panggul' : 'Tabungan Insentif Muat';
    let isTfDefault = (klaim.metode_bayar === 'Transfer') || !!klaim.no_rekening || String(klaim.catatan || '').toLowerCase().includes('transfer');
    let initBank = klaim.bank_tujuan || '';
    let initNorek = klaim.no_rekening || '';
    let initAn = klaim.atas_nama_rekening || klaim.nama_kru || '';
    let safeBankOpts = ['BCA', 'BRI', 'BNI', 'Mandiri', 'BSI', 'BJB', 'SeaBank', 'DANA', 'OVO', 'GoPay', 'ShopeePay'];
    let isCustomBank = initBank && !safeBankOpts.includes(initBank);

    document.getElementById('modal-acc-klaim-kru-admin')?.remove();
    let wrap = document.createElement('div');
    wrap.id = 'modal-acc-klaim-kru-admin';
    wrap.style.cssText = 'position:fixed; inset:0; background:rgba(15,23,42,0.72); backdrop-filter:blur(2px); z-index:10098; display:flex; align-items:center; justify-content:center; padding:16px; box-sizing:border-box;';
    wrap.innerHTML = `
        <div style="background:#ffffff; border-radius:16px; width:100%; max-width:410px; padding:18px; box-shadow:0 20px 44px rgba(0,0,0,0.34);">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
                <div style="font-size:15px; font-weight:900; color:#0f172a; display:flex; align-items:center; gap:6px;">
                    <span class="material-symbols-outlined" style="font-size:21px; color:#15803d;">verified</span>
                    ACC &amp; Pencairan Saldo Kru
                </div>
                <button type="button" onclick="document.getElementById('modal-acc-klaim-kru-admin')?.remove()"
                    style="background:#f1f5f9; border:none; width:28px; height:28px; border-radius:8px; cursor:pointer; font-weight:800; color:#475569;">✕</button>
            </div>

            <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px; padding:10px 12px; margin-bottom:12px; font-size:12px;">
                <div style="font-weight:800; color:#0f172a;">${klaim.nama_kru} <span style="font-weight:600; color:#64748b;">(${labelJenis})</span></div>
                <div style="font-size:18px; font-weight:900; color:#15803d; margin-top:3px;">Rp ${nf.format(klaim.nominal || 0)}</div>
                ${klaim.catatan ? `<div style="font-size:11px; color:#475569; margin-top:3px;">Catatan: ${klaim.catatan}</div>` : ''}
            </div>

            <div style="margin-bottom:10px;">
                <label style="display:block; font-size:11.5px; font-weight:800; color:#334155; margin-bottom:4px;">Metode Pembayaran</label>
                <select id="acc-klaim-metode" onchange="document.getElementById('acc-klaim-transfer-box')?.classList.toggle('hidden', this.value !== 'Transfer')"
                    style="width:100%; padding:8px 10px; border:1.5px solid #cbd5e1; border-radius:8px; font-size:12px; font-weight:700; background:#ffffff;">
                    <option value="Cash" ${!isTfDefault ? 'selected' : ''}>Cash / Tunai</option>
                    <option value="Transfer" ${isTfDefault ? 'selected' : ''}>Transfer Bank / E-Wallet</option>
                </select>
            </div>

            <div id="acc-klaim-transfer-box" class="${isTfDefault ? '' : 'hidden'}" style="background:#eff6ff; border:1.5px solid #bfdbfe; border-radius:10px; padding:10px; margin-bottom:10px; display:flex; flex-direction:column; gap:7px;">
                <div style="display:flex; justify-content:space-between; align-items:center;">
                    <span style="font-size:10.5px; font-weight:800; color:#1e3a8a; text-transform:uppercase;">Tujuan Transfer (Bank / E-Wallet)</span>
                    ${initNorek ? `<button type="button" onclick="navigator.clipboard?.writeText('${String(initNorek).replace(/'/g, '')}').then(()=>alert('No. rekening ${String(initNorek).replace(/'/g, '')} berhasil disalin!'))" style="background:#ffffff; color:#1d4ed8; border:1px solid #93c5fd; border-radius:6px; padding:2px 7px; font-size:10px; font-weight:800; cursor:pointer;">Salin No. Rek</button>` : ''}
                </div>
                <div style="display:grid; grid-template-columns:1fr 1.4fr; gap:6px;">
                    <select id="acc-klaim-bank" onchange="document.getElementById('acc-klaim-bank-lain')?.classList.toggle('hidden', this.value !== 'LAINNYA')"
                        style="width:100%; padding:7px 8px; border:1px solid #93c5fd; border-radius:8px; font-size:11.5px; font-weight:700; background:#ffffff;">
                        <option value="">-- Bank/E-Wallet --</option>
                        ${safeBankOpts.map(b => `<option value="${b}" ${initBank === b ? 'selected' : ''}>${b}</option>`).join('')}
                        <option value="LAINNYA" ${isCustomBank ? 'selected' : ''}>Lainnya...</option>
                    </select>
                    <input type="text" id="acc-klaim-norek" inputmode="numeric" value="${String(initNorek).replace(/"/g, '&quot;')}" placeholder="No. Rekening / HP..."
                        style="width:100%; padding:7px 9px; border:1px solid #93c5fd; border-radius:8px; font-size:12px; font-weight:800; color:#0f172a; background:#ffffff; box-sizing:border-box;">
                </div>
                <input type="text" id="acc-klaim-bank-lain" class="${isCustomBank ? '' : 'hidden'}" value="${isCustomBank ? String(initBank).replace(/"/g, '&quot;') : ''}" placeholder="Ketik nama Bank / E-Wallet..."
                    style="width:100%; padding:7px 9px; border:1px solid #93c5fd; border-radius:8px; font-size:11.5px; background:#ffffff; box-sizing:border-box;">
                <input type="text" id="acc-klaim-an" value="${String(initAn).replace(/"/g, '&quot;')}" placeholder="Atas nama rekening (opsional)"
                    style="width:100%; padding:6px 9px; border:1px solid #bfdbfe; border-radius:8px; font-size:11px; background:#ffffff; box-sizing:border-box;">
            </div>

            <div style="margin-bottom:12px;">
                <label style="display:block; font-size:11.5px; font-weight:800; color:#334155; margin-bottom:5px;">Lampirkan Bukti Transfer / Foto Kuitansi TTD (Opsional)</label>
                <input type="file" id="acc-klaim-bukti-file" accept="image/*" class="hidden" onchange="window._accKlaimPastedFile=null; if(typeof previewFotoKameraBbmCBL==='function') previewFotoKameraBbmCBL(this, 'acc-klaim-bukti-preview', 'btn-pilih-bukti-acc-klaim')">
                <div style="display:flex; gap:6px;">
                    <button type="button" id="btn-pilih-bukti-acc-klaim" onclick="document.getElementById('acc-klaim-bukti-file').click()"
                        style="flex:1; padding:9px 10px; border:1.5px solid #2563eb; border-radius:9px; background:#eff6ff; color:#1d4ed8; font-size:11.5px; font-weight:800; cursor:pointer; display:flex; align-items:center; justify-content:center; gap:5px;">
                        <span class="material-symbols-outlined" style="font-size:16px;">photo_camera</span> Foto / File
                    </button>
                    <button type="button" id="btn-paste-bukti-acc-klaim" onclick="pasteBuktiAccKlaimDariClipboard()"
                        style="flex:1; padding:9px 10px; border:1.5px dashed #16a34a; border-radius:9px; background:#f0fdf4; color:#15803d; font-size:11.5px; font-weight:800; cursor:pointer; display:flex; align-items:center; justify-content:center; gap:5px;">
                        <span class="material-symbols-outlined" style="font-size:16px;">content_paste</span> Paste Gambar
                    </button>
                </div>
                <div id="acc-klaim-bukti-preview" class="hidden" style="margin-top:7px; text-align:center;"></div>
            </div>

            ${!isUpahPanggul ? `
                <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px; padding:9px 11px; margin-bottom:14px; display:flex; flex-direction:column; gap:7px; font-size:11.5px; font-weight:700; color:#1e293b;">
                    <label style="display:flex; align-items:center; gap:7px; cursor:pointer; margin:0;">
                        <input type="checkbox" id="acc-klaim-chk-cashflow" checked style="width:16px; height:16px; accent-color:#15803d;">
                        <span>Catat otomatis ke Cashflow Pakan (Uang Keluar)</span>
                    </label>
                    <label style="display:flex; align-items:center; gap:7px; cursor:pointer; margin:0;">
                        <input type="checkbox" id="acc-klaim-chk-rembes" checked style="width:16px; height:16px; accent-color:#2563eb;">
                        <span>Sinkron ke Dompet Rembes (jika ditalangi pribadi)</span>
                    </label>
                </div>
            ` : `
                <div style="font-size:11px; color:#64748b; margin-bottom:12px;">ℹ️ Upah Panggul = Operasional Kandang (tidak masuk Cashflow Pakan).</div>
            `}

            <div style="display:flex; gap:8px;">
                <button type="button" onclick="document.getElementById('modal-acc-klaim-kru-admin')?.remove()"
                    style="flex:1; padding:10px; border-radius:9px; border:1px solid #cbd5e1; background:#f8fafc; color:#475569; font-size:12px; font-weight:800; cursor:pointer;">Batal</button>
                <button type="button" id="btn-submit-acc-klaim-admin" onclick="eksekusiAccKlaimAdmin(${klaim.id})"
                    style="flex:2; padding:10px; border-radius:9px; border:none; background:#15803d; color:#ffffff; font-size:12px; font-weight:800; cursor:pointer;">Setujui &amp; Cairkan</button>
            </div>
        </div>
    `;
    window._accKlaimPastedFile = null;
    document.body.appendChild(wrap);
}
window.bukaModalAccKlaimAdmin = bukaModalAccKlaimAdmin;

function setPreviewPastedAccKlaim(file) {
    if (!file) return;
    window._accKlaimPastedFile = file;
    let fr = new FileReader();
    fr.onload = (ev) => {
        let previewEl = document.getElementById('acc-klaim-bukti-preview');
        let btnPaste = document.getElementById('btn-paste-bukti-acc-klaim');
        if (previewEl) {
            previewEl.innerHTML = `<img src="${ev.target.result}" alt="Preview Bukti" style="max-width:100%; max-height:130px; border-radius:8px; border:1.5px solid #86efac; object-fit:contain; background:#ffffff;">`;
            previewEl.classList.remove('hidden');
        }
        if (btnPaste) {
            btnPaste.style.background = '#dcfce7';
            btnPaste.innerHTML = `<span class="material-symbols-outlined" style="font-size:16px;">check_circle</span> Gambar Ditempel`;
        }
    };
    fr.readAsDataURL(file);
}

async function pasteBuktiAccKlaimDariClipboard() {
    try {
        if (!navigator.clipboard || !navigator.clipboard.read) {
            return alert("Browser ini tidak mendukung tombol paste langsung. Gunakan Ctrl+V / Cmd+V saat modal terbuka, atau klik Foto / File.");
        }
        let items = await navigator.clipboard.read();
        for (let item of items) {
            let imgType = item.types.find(t => t.startsWith('image/'));
            if (imgType) {
                let blob = await item.getType(imgType);
                let file = new File([blob], `paste_bukti_${Date.now()}.png`, { type: imgType });
                setPreviewPastedAccKlaim(file);
                return;
            }
        }
        alert("Tidak ada gambar di clipboard. Copy gambar/screenshot dulu dari WA, lalu klik Paste Gambar.");
    } catch (err) {
        alert("Gagal membaca clipboard (atau izin ditolak). Anda juga bisa langsung tekan Ctrl+V / Cmd+V.");
    }
}
window.pasteBuktiAccKlaimDariClipboard = pasteBuktiAccKlaimDariClipboard;

// Dukung Ctrl+V / Cmd+V langsung saat modal ACC Pencairan terbuka
document.addEventListener('paste', (e) => {
    if (!document.getElementById('modal-acc-klaim-kru-admin')) return;
    let items = e.clipboardData?.items || [];
    for (let i = 0; i < items.length; i++) {
        if (items[i].type && items[i].type.startsWith('image/')) {
            let file = items[i].getAsFile();
            if (file) {
                e.preventDefault();
                setPreviewPastedAccKlaim(file);
                break;
            }
        }
    }
});

async function eksekusiAccKlaimAdmin(klaimId) {
    let klaim = (cachedAdminAllClaims || []).find(k => k.id == klaimId);
    if (!klaim) return alert("Data pengajuan tidak ditemukan.");

    let btn = document.getElementById('btn-submit-acc-klaim-admin');
    if (btn) { btn.disabled = true; btn.innerText = 'Memproses pencairan...'; }

    let nf = new Intl.NumberFormat('id-ID');
    let isUpahPanggul = (klaim.jenis_klaim === 'UPAH_PANGGUL');
    let metode = document.getElementById('acc-klaim-metode')?.value || 'Cash';
    let catatCF = !isUpahPanggul && (document.getElementById('acc-klaim-chk-cashflow')?.checked ?? true);
    let masukRembes = !isUpahPanggul && (document.getElementById('acc-klaim-chk-rembes')?.checked ?? true);
    let fileInput = document.getElementById('acc-klaim-bukti-file');
    let file = fileInput?.files?.[0] || window._accKlaimPastedFile || null;

    let nowIso = new Date().toISOString();
    let tglToday = nowIso.split('T')[0];
    let cashflowId = null;
    let buktiUrl = '';

    try {
        if (file && typeof uploadGambarKeSupabase === 'function') {
            if (btn) btn.innerText = 'Mengunggah bukti...';
            let rawDataUrl = await new Promise((resolve, reject) => {
                let fr = new FileReader();
                fr.onload = () => resolve(fr.result);
                fr.onerror = () => reject(new Error('Gagal membaca file bukti'));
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
            let rawFilename = `bukti_pencairan_${String(klaim.nama_kru || 'kru').replace(/[^a-zA-Z0-9]/g, '_')}_${tglToday}_${Date.now()}.jpg`;
            buktiUrl = await uploadGambarKeSupabase(base64, mime, 'cashflow', rawFilename);
        }

        let accBankSel = String(document.getElementById('acc-klaim-bank')?.value || '').trim();
        let accBankTujuan = accBankSel === 'LAINNYA'
            ? String(document.getElementById('acc-klaim-bank-lain')?.value || '').trim()
            : accBankSel;
        let accNoRek = String(document.getElementById('acc-klaim-norek')?.value || '').trim();
        let accAtasNama = String(document.getElementById('acc-klaim-an')?.value || '').trim();
        let tfDetailAcc = (metode === 'Transfer' && (accBankTujuan || accNoRek))
            ? `Transfer ${accBankTujuan || ''} ${accNoRek || ''}${accAtasNama ? ` a.n. ${accAtasNama}` : ''}`.replace(/\s+/g, ' ').trim()
            : '';
        let catatanFinalAcc = klaim.catatan || '';
        if (tfDetailAcc && !catatanFinalAcc.toLowerCase().includes(accNoRek.toLowerCase())) {
            catatanFinalAcc = catatanFinalAcc ? `${catatanFinalAcc} | ${tfDetailAcc}` : tfDetailAcc;
        }

        if (catatCF) {
            cashflowId = await catatPencairanKruKeCashflow(klaim.nama_kru, klaim.nominal, catatanFinalAcc, tglToday, buktiUrl || '-', metode);
        }

        if (masukRembes) {
            try {
                let nowTimeStr = new Date().toTimeString().slice(0, 5);
                let ketRem = `Pencairan Insentif Kru - ${klaim.nama_kru}${catatanFinalAcc ? ` (${catatanFinalAcc})` : ''}`;
                await fetch(`${SUPA_URL}/rest/v1/dompet_rembes`, {
                    method: 'POST',
                    headers: {
                        'apikey': SUPA_ANON_KEY,
                        'Authorization': `Bearer ${SUPA_ANON_KEY}`,
                        'Content-Type': 'application/json',
                        'Prefer': 'return=minimal'
                    },
                    body: JSON.stringify({
                        tanggal: tglToday,
                        waktu: nowTimeStr,
                        jenis: 'Keluar',
                        metode: metode,
                        kategori: 'Insentif / Sharing Kru',
                        relasi: klaim.nama_kru,
                        nominal: Math.round(Number(klaim.nominal) || 0),
                        keterangan: ketRem,
                        bukti_url: buktiUrl || '-',
                        struk_status: buktiUrl ? 'ADA' : 'BELUM',
                        masuk_cashflow: catatCF,
                        cashflow_id: cashflowId,
                        status_reimburse: 'BELUM',
                        petugas: activeUser || 'Admin'
                    })
                });
            } catch (errRemK) {
                console.warn("Sinkron pencairan kru ke dompet_rembes gagal (non-fatal):", errRemK);
            }
        }

        let oldMeta = parseManifestSafe(klaim._raw)[0] || {};
        let ttdAdminObj = oldMeta.ttd_admin || null;
        try {
            if (typeof window.ambilMasterTtdAdminCBL === 'function') {
                let mTtd = await window.ambilMasterTtdAdminCBL(false);
                if (mTtd && mTtd.url) {
                    ttdAdminObj = {
                        url: mTtd.url,
                        signed_at: nowIso,
                        signed_by: mTtd.signed_by || 'A. Wildan'
                    };
                }
            }
        } catch (eTtdAdm) { }

        let newMeta = {
            ...oldMeta,
            status: 'CAIR',
            tanggal_cair: nowIso,
            metode_bayar: metode,
            bank_tujuan: metode === 'Transfer' ? accBankTujuan : '',
            no_rekening: metode === 'Transfer' ? accNoRek : '',
            atas_nama_rekening: metode === 'Transfer' ? accAtasNama : '',
            catatan: catatanFinalAcc || oldMeta.catatan || '',
            disetujui_oleh: activeUser || 'Admin',
            alasan_tolak: '',
            cashflow_id: cashflowId,
            bukti_url: buktiUrl || oldMeta.bukti_url || '',
            ttd_admin: ttdAdminObj
        };

        let res = await fetch(`${SUPA_URL}/rest/v1/trip_pengiriman?id=eq.${klaimId}`, {
            method: 'PATCH',
            headers: getSupaWriteHeaders('minimal'),
            body: JSON.stringify({
                status_klaim: 'CAIR',
                manifest_items: [newMeta]
            })
        });
        if (!res.ok) throw new Error("Gagal memperbarui status pengajuan.");

        document.getElementById('modal-acc-klaim-kru-admin')?.remove();
        if (typeof window.catatInboxLogCBL === 'function') {
            window.catatInboxLogCBL({
                kategori: 'BAYAR_KRU',
                judul: `Pencairan Disetujui (CAIR): ${klaim.nama_kru}`,
                pesan: `Rp ${nf.format(klaim.nominal)} via ${metode}${catatanFinalAcc ? ` · ${catatanFinalAcc}` : ''}${ttdAdminObj ? ' · ✍️ TTD Admin terpasang' : ''}`,
                pengirim: activeUser || 'Admin',
                relasi: klaim.nama_kru,
                meta: { claim_id: Number(klaimId), stage: 'PENCAIRAN', nominal: klaim.nominal, metode, status: 'CAIR', jenis_klaim: klaim.jenis_klaim || 'INSENTIF_MUAT' }
            });
        }
        alert(`✅ Pencairan Rp ${nf.format(klaim.nominal)} untuk ${klaim.nama_kru} telah disetujui${masukRembes ? ' & tersinkron ke Dompet Rembes' : ''}.`);
        await renderRekapPayrollAdmin();
    } catch (err) {
        alert("Gagal memproses pengajuan: " + err.message);
        if (btn) { btn.disabled = false; btn.innerText = 'Setujui & Cairkan'; }
    }
}
window.eksekusiAccKlaimAdmin = eksekusiAccKlaimAdmin;

function bukaModalCairkanManualAdmin(userId, cutoffKey = null) {
    let users = window.tripState.cachedUsers || [];
    let u = users.find(x => Number(x.id) === Number(userId));
    if (!u) return alert("Data kru tidak ditemukan.");

    let cyc = null;
    if (cutoffKey && typeof buildCutoffCycle25ByYM === 'function') {
        let [yy, mm] = String(cutoffKey).split('-').map(Number);
        if (yy && mm) cyc = buildCutoffCycle25ByYM(yy, mm);
    }
    if (!cyc && typeof getLatestEligibleCutoffCycle25 === 'function') {
        cyc = getLatestEligibleCutoffCycle25(new Date());
    }

    let selesaiTrips = (cachedAdminAllCutoffTrips || []).filter(tr =>
        tr.status_trip === 'SELESAI' && (!cyc || !tr.tanggal || tr.tanggal <= cyc.endDate)
    );
    let akum = hitungAkumulasiInsentifPeriode(selesaiTrips, users);
    let totalHak = akum.userMap[u.id]?.totalBersih || 0;
    let totalCair = (cachedAdminAllClaims || [])
        .filter(k => k.user_id === u.id && k.status === 'CAIR' && k.jenis_klaim !== 'UPAH_PANGGUL' && k.jenis_klaim !== 'UPAH_GILING')
        .reduce((s, k) => s + k.nominal, 0);
    let sisaSaldo = Math.max(0, totalHak - totalCair);

    bukaModalAjukanPencairanKru({
        userId: u.id,
        nama: u.nama,
        role: u.role || 'kru',
        maxNominal: sisaSaldo,
        cutoffCycle: cyc,
        periodeStart: cyc ? cyc.startDate : null,
        periodeEnd: cyc ? cyc.endDate : null,
        periodeLabel: cyc ? cyc.shortRange : null
    });
}

function bukaEditKruAdmin(tripId) {
    let tr = (cachedAdminAllCutoffTrips || []).find(t => t.id == tripId)
        || (window._cacheArmadaData?.trips || []).find(t => t.id == tripId)
        || (window.tripState?.cachedTrips || []).find(t => t.id == tripId);
    if (!tr) return alert("Data trip tidak ditemukan.");

    let meta = getTripMetaInfo(tr);
    let manifest = parseManifestSafe(tr);
    let relList = [...new Set(manifest.map(m => m.relasi).filter(Boolean))];
    let relText = relList.join(' + ') || tr.catatan || 'Konsumen';
    let pakanSummary = formatPakanSummaryClean(manifest);

    let isMandiriTr = (tr.armada === 'Ambil Mandiri' || String(tr.armada || '').toLowerCase().includes('ambil'));

    bukaModalPilihKruDO({
        mode: 'edit',
        isBongkarMasuk: meta.isBongkarMasuk,
        isMutasi: meta.isMutasi,
        isMandiri: isMandiriTr,
        orangLuarCount: meta.orangLuarCount || 0,
        pakanSummary: pakanSummary,
        tripIds: [tr.id],
        trips: [tr],
        relasiText: relText,
        armadaText: formatArmadaShortLabel(tr.armada),
        cabang: meta.cabang,
        totalKg: parseFloat(tr.total_kg) || 0,
        tanggal: tr.tanggal,
        initialKruIds: getTripKruIds(tr),
        onSaved: async () => {
            let payView = document.getElementById('view-adm-payroll');
            if (payView && !payView.classList.contains('hidden')) await renderRekapPayrollAdmin();
            if (typeof loadLogBBMAdmin === 'function') await loadLogBBMAdmin();
        }
    });
}

function bukaEditKruDariModalKelola() {
    let tripId = document.getElementById('kelola-trip-id')?.value;
    if (!tripId) return alert("ID trip tidak ditemukan.");
    tutupModalKelolaTripAdmin();
    bukaEditKruAdmin(tripId);
}

async function resetTitikGpsKonsumenAdmin(encodedRelasi, tripId) {
    let relasiNama = encodedRelasi ? decodeURIComponent(encodedRelasi) : '';
    let labelTarget = relasiNama || `Trip #${tripId}`;
    if (!confirm(`Reset & hapus titik koordinat GPS untuk "${labelTarget}"?\n\nKoordinat di Master Relasi dan trip ini akan dikosongkan sehingga akan terkunci ulang saat pengantaran berikutnya.`)) {
        return false;
    }

    let headers = getSupaWriteHeaders('minimal');
    try {
        if (relasiNama) {
            await fetch(`${SUPA_URL}/rest/v1/master_relasi?nama=eq.${encodeURIComponent(relasiNama)}`, {
                method: 'PATCH',
                headers,
                body: JSON.stringify({ lat: null, lng: null })
            });
            if (window.tripState?.cachedRelasiMap && window.tripState.cachedRelasiMap[relasiNama]) {
                window.tripState.cachedRelasiMap[relasiNama].lat = null;
                window.tripState.cachedRelasiMap[relasiNama].lng = null;
            }
            if (typeof removeGpsVerifiedInfoCBL === 'function') {
                await removeGpsVerifiedInfoCBL(relasiNama);
            }
        }
        if (tripId) {
            await fetch(`${SUPA_URL}/rest/v1/trip_pengiriman?id=eq.${tripId}`, {
                method: 'PATCH',
                headers,
                body: JSON.stringify({ lat_end: null, lng_end: null, jarak_tempuh_km: 0 })
            });
        }
        document.getElementById('modal-status-gps-konsumen-admin')?.remove();
        await renderRekapPayrollAdmin();
        alert(`Titik koordinat GPS untuk "${labelTarget}" berhasil direset (kosong kembali).`);
        return true;
    } catch (err) {
        alert("Gagal mereset titik GPS: " + err.message);
        return false;
    }
}
window.resetTitikGpsKonsumenAdmin = resetTitikGpsKonsumenAdmin;

// ====================================================================
// TAHAP 3: MODAL DETAIL, ALAMAT LENGKAP & VERIFIKASI TITIK GPS KONSUMEN
// ====================================================================
async function fetchReverseGeocodeDanRuteGudangCBL(lat, lng) {
    let la = parseFloat(lat), ln = parseFloat(lng);
    let fallbackKm = Math.round(hitungEstimasiJarakRealistis(LAT_GUDANG_CBL, LNG_GUDANG_CBL, la, ln) * 10) / 10;
    let fallbackMin = Math.max(4, Math.round((fallbackKm / 30) * 60));
    let result = {
        fullAddress: '',
        postcode: '-',
        desaKecamatan: '',
        kotaProvinsi: '',
        jarakKm: fallbackKm,
        estMenit: fallbackMin
    };

    let pNom = fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${la}&lon=${ln}&accept-language=id`, {
        headers: { 'Accept': 'application/json' }
    }).then(r => r.ok ? r.json() : null).catch(() => null);

    let pOsrm = fetch(`https://router.project-osrm.org/route/v1/driving/${LNG_GUDANG_CBL},${LAT_GUDANG_CBL};${ln},${la}?overview=false`)
        .then(r => r.ok ? r.json() : null).catch(() => null);

    let [nomData, osrmData] = await Promise.all([pNom, pOsrm]);

    if (nomData) {
        let a = nomData.address || {};
        result.postcode = a.postcode || '-';
        let desa = a.village || a.suburb || a.hamlet || a.neighbourhood || '';
        let kec = a.municipality || a.city_district || a.county || a.town || '';
        let kota = a.city || a.regency || a.state_district || '';
        let prov = a.state || '';
        result.desaKecamatan = [desa, kec].filter(Boolean).join(', ');
        result.kotaProvinsi = [kota, prov].filter(Boolean).join(', ');
        result.fullAddress = nomData.display_name || [a.road, desa, kec, kota, prov, a.postcode].filter(Boolean).join(', ');
    }

    if (osrmData && osrmData.code === 'Ok' && osrmData.routes && osrmData.routes[0]) {
        let distKm = Math.round((osrmData.routes[0].distance / 1000) * 10) / 10;
        // Durasi OSRM mobil penumpang dikali faktor 1.25 untuk armada pickup bermuatan pakan
        let durMin = Math.max(3, Math.round((osrmData.routes[0].duration / 60) * 1.25));
        if (distKm > 0) result.jarakKm = distKm;
        if (durMin > 0) result.estMenit = durMin;
    }

    return result;
}

async function bukaModalStatusGpsKonsumenAdmin(encodedRelasi, tripId) {
    let relasiNama = encodedRelasi ? decodeURIComponent(encodedRelasi) : '';
    let tr = (typeof cachedAdminAllCutoffTrips !== 'undefined' ? cachedAdminAllCutoffTrips : []).find(t => Number(t.id) === Number(tripId))
        || (window.tripState?.cachedTrips || []).find(t => Number(t.id) === Number(tripId)) || null;
    if (!relasiNama && tr) {
        let m = parseManifestSafe(tr);
        relasiNama = m[0]?.relasi || tr.catatan || `Trip #${tripId}`;
    }

    let rData = window.tripState?.cachedRelasiMap?.[relasiNama] || {};
    let lat = (tr && tr.lat_end ? parseFloat(tr.lat_end) : null) || (rData.lat ? parseFloat(rData.lat) : null);
    let lng = (tr && tr.lng_end ? parseFloat(tr.lng_end) : null) || (rData.lng ? parseFloat(rData.lng) : null);

    if (!lat || !lng) {
        alert(`Titik koordinat GPS untuk "${relasiNama || 'Konsumen'}" belum tercatat di sistem.`);
        return;
    }

    let regInfo = (typeof getGpsVerifiedInfoCBL === 'function') ? getGpsVerifiedInfoCBL(relasiNama) : null;
    let isVerified = !!(regInfo && regInfo.verified);
    let selesaiOlehRaw = tr?.selesai_oleh ? String(tr.selesai_oleh).replace(/\s*\(Darurat\)/i, '').trim() : (regInfo?.lockedBy || '');
    let safeEnc = encodeURIComponent(relasiNama);

    let initEst = (typeof estimasiJarakDanMenitDariGudangCBL === 'function')
        ? estimasiJarakDanMenitDariGudangCBL(lat, lng, relasiNama)
        : { jarakKm: 0, estMenit: 0 };

    document.getElementById('modal-status-gps-konsumen-admin')?.remove();
    let wrap = document.createElement('div');
    wrap.id = 'modal-status-gps-konsumen-admin';
    wrap.style.cssText = 'position:fixed; inset:0; background:rgba(15,23,42,0.66); backdrop-filter:blur(4px); -webkit-backdrop-filter:blur(4px); z-index:10098; display:flex; align-items:center; justify-content:center; padding:16px; box-sizing:border-box;';

    wrap.innerHTML = `
        <div class="cbl-modal-card" style="background:#ffffff; border-radius:18px; width:100%; max-width:430px; padding:20px; box-shadow:0 24px 48px rgba(15,23,42,0.32); border:1px solid #e2e8f0; max-height:92vh; overflow-y:auto;">
            <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:10px; margin-bottom:12px;">
                <div>
                    <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                        <span id="gps-modal-status-badge" style="background:${isVerified ? '#dcfce7' : '#fef3c7'}; color:${isVerified ? '#15803d' : '#b45309'}; border:1px solid ${isVerified ? '#86efac' : '#fde68a'}; font-size:10px; font-weight:800; padding:2px 8px; border-radius:99px; display:inline-flex; align-items:center; gap:3px;">
                            <span class="material-symbols-outlined" style="font-size:13px;">${isVerified ? 'verified' : 'pending'}</span>
                            ${isVerified ? 'TITIK GPS TERVERIFIKASI' : 'BELUM DIVERIFIKASI'}
                        </span>
                    </div>
                    <h3 style="margin:6px 0 2px 0; font-size:17px; font-weight:800; color:#0f172a;">${relasiNama || 'Konsumen'}</h3>
                    <div style="font-size:11px; color:#64748b;">
                        Koordinat: <b>${lat.toFixed(6)}, ${lng.toFixed(6)}</b>
                        ${selesaiOlehRaw ? ` · Dikunci oleh: <b style="color:#0f172a;">${selesaiOlehRaw}</b>` : ''}
                    </div>
                </div>
                <button type="button" onclick="document.getElementById('modal-status-gps-konsumen-admin')?.remove()"
                    style="background:#f1f5f9; border:none; width:30px; height:30px; border-radius:8px; cursor:pointer; font-weight:800; color:#475569; flex-shrink:0;">✕</button>
            </div>

            <!-- Metrik Jarak & Waktu Tempuh dari Gudang CBL -->
            <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; margin-bottom:12px;">
                <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:12px; padding:10px 12px;">
                    <div style="font-size:10px; font-weight:700; color:#64748b; text-transform:uppercase;">Jarak dari Gudang</div>
                    <div id="gps-modal-jarak" class="cbl-stat-val" style="font-size:16px; font-weight:800; color:#0f172a; margin-top:2px;">
                        ${initEst.jarakKm > 0 ? `${initEst.jarakKm} Km` : 'Menghitung...'}
                    </div>
                    <div id="gps-modal-jarak-pp" style="font-size:10px; color:#64748b; margin-top:1px;">
                        ${initEst.jarakKm > 0 ? `Pulang-Pergi ~${Math.round(initEst.jarakKm * 2 * 10) / 10} Km` : '-'}
                    </div>
                </div>
                <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:12px; padding:10px 12px;">
                    <div style="font-size:10px; font-weight:700; color:#64748b; text-transform:uppercase;">Waktu Tempuh</div>
                    <div id="gps-modal-menit" class="cbl-stat-val" style="font-size:16px; font-weight:800; color:#15803d; margin-top:2px;">
                        ${initEst.estMenit > 0 ? `~${initEst.estMenit} Menit` : 'Menghitung...'}
                    </div>
                    <div style="font-size:10px; color:#64748b; margin-top:1px;">Sekali jalan armada pakan</div>
                </div>
            </div>

            <!-- Alamat Lengkap & Kode Pos (Reverse Geocoding) -->
            <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:12px; padding:12px; margin-bottom:12px;">
                <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; margin-bottom:5px;">
                    <span style="font-size:10.5px; font-weight:800; color:#334155; text-transform:uppercase; display:inline-flex; align-items:center; gap:4px;">
                        <span class="material-symbols-outlined" style="font-size:14px; color:#15803d;">place</span> Alamat Lengkap Titik GPS
                    </span>
                    <span id="gps-modal-postcode" style="background:#ffffff; border:1px solid #cbd5e1; color:#0f172a; font-size:10px; font-weight:800; padding:2px 7px; border-radius:6px;">
                        Kode Pos: ${regInfo?.postcode || '...'}
                    </span>
                </div>
                <div id="gps-modal-address" style="font-size:12px; color:#1e293b; line-height:1.45; font-weight:500;">
                    ${regInfo?.address ? regInfo.address : '<span style="color:#64748b; font-style:italic;">Mengambil detail jalan, desa/kecamatan & kode pos dari koordinat...</span>'}
                </div>
                <div style="margin-top:9px; padding-top:8px; border-top:1px dashed #e2e8f0; display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
                    <a href="https://www.google.com/maps?q=${lat},${lng}" target="_blank"
                        style="font-size:11px; font-weight:800; color:#1d4ed8; text-decoration:none; display:inline-flex; align-items:center; gap:4px;">
                        <span class="material-symbols-outlined" style="font-size:15px;">open_in_new</span> Cek Titik di Google Maps
                    </a>
                    <a href="https://www.google.com/maps/dir/?api=1&origin=${LAT_GUDANG_CBL},${LNG_GUDANG_CBL}&destination=${lat},${lng}&travelmode=driving" target="_blank"
                        style="font-size:11px; font-weight:800; color:#15803d; text-decoration:none; display:inline-flex; align-items:center; gap:4px;">
                        <span class="material-symbols-outlined" style="font-size:15px;">directions</span> Lihat Rute dari Gudang
                    </a>
                </div>
            </div>

            ${isVerified ? `
                <div style="background:#f0fdf4; border:1px solid #bbf7d0; border-radius:10px; padding:9px 11px; margin-bottom:12px; font-size:11px; color:#166534;">
                    <b>Sudah diverifikasi</b> oleh ${regInfo.verifiedBy || 'Admin'}${regInfo.verifiedAt ? ` (${new Date(regInfo.verifiedAt).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })})` : ''}.
                </div>
            ` : ''}

            <div style="display:flex; flex-direction:column; gap:8px;">
                <button type="button" id="btn-verifikasi-gps-konsumen" onclick="verifikasiTitikGpsKonsumenAdmin('${safeEnc}', ${tripId || 0}, ${lat}, ${lng})"
                    style="width:100%; padding:12px 14px; border-radius:11px; border:none; background:#15803d; color:#ffffff; font-size:12.5px; font-weight:800; cursor:pointer; display:flex; align-items:center; justify-content:center; gap:6px; box-shadow:0 4px 12px rgba(21,128,61,0.22);">
                    <span class="material-symbols-outlined" style="font-size:17px;">verified</span>
                    ${isVerified ? 'Verifikasi Ulang & Kirim Notif Apresiasi' : 'Verifikasi Titik GPS & Kirim Notif ke Kru'}
                </button>
                <div style="display:flex; gap:8px;">
                    <button type="button" onclick="resetTitikGpsKonsumenAdmin('${safeEnc}', ${tripId || 0})"
                        style="flex:1; padding:10px 12px; border-radius:10px; border:1px solid #fecaca; background:#fef2f2; color:#dc2626; font-size:11.5px; font-weight:800; cursor:pointer; display:inline-flex; align-items:center; justify-content:center; gap:4px;">
                        <span class="material-symbols-outlined" style="font-size:15px;">wrong_location</span> Hapus / Reset Koordinat
                    </button>
                    <button type="button" onclick="document.getElementById('modal-status-gps-konsumen-admin')?.remove()"
                        style="padding:10px 14px; border-radius:10px; border:1px solid #cbd5e1; background:#f8fafc; color:#475569; font-size:11.5px; font-weight:800; cursor:pointer;">
                        Tutup
                    </button>
                </div>
            </div>
        </div>
    `;
    document.body.appendChild(wrap);

    // Fetch live reverse geocoding & OSRM distance
    window._lastGpsModalGeoCache = {
        relasiNama,
        lat,
        lng,
        address: regInfo?.address || '',
        postcode: regInfo?.postcode || '-',
        jarakKm: initEst.jarakKm || 0,
        estMenit: initEst.estMenit || 0
    };

    if (!regInfo?.address || !regInfo?.jarakKm) {
        let geo = await fetchReverseGeocodeDanRuteGudangCBL(lat, lng);
        window._lastGpsModalGeoCache = {
            relasiNama,
            lat,
            lng,
            address: geo.fullAddress || `${lat.toFixed(6)}, ${lng.toFixed(6)}`,
            postcode: geo.postcode || '-',
            jarakKm: geo.jarakKm,
            estMenit: geo.estMenit
        };
        let elAddr = document.getElementById('gps-modal-address');
        let elPost = document.getElementById('gps-modal-postcode');
        let elJarak = document.getElementById('gps-modal-jarak');
        let elJarakPp = document.getElementById('gps-modal-jarak-pp');
        let elMenit = document.getElementById('gps-modal-menit');
        if (elAddr) elAddr.innerText = window._lastGpsModalGeoCache.address;
        if (elPost) elPost.innerText = `Kode Pos: ${window._lastGpsModalGeoCache.postcode}`;
        if (elJarak) elJarak.innerText = `${geo.jarakKm} Km`;
        if (elJarakPp) elJarakPp.innerText = `Pulang-Pergi ~${Math.round(geo.jarakKm * 2 * 10) / 10} Km`;
        if (elMenit) elMenit.innerText = `~${geo.estMenit} Menit`;

        // Simpan cache alamat & jarak meskipun belum diklik verifikasi agar buka berikutnya instan
        if (typeof upsertGpsVerifiedInfoCBL === 'function' && relasiNama) {
            upsertGpsVerifiedInfoCBL(relasiNama, {
                lat,
                lng,
                address: window._lastGpsModalGeoCache.address,
                postcode: window._lastGpsModalGeoCache.postcode,
                jarakKm: geo.jarakKm,
                estMenit: geo.estMenit,
                lockedBy: selesaiOlehRaw || regInfo?.lockedBy || ''
            }).catch(() => {});
        }
    }
}
window.bukaModalStatusGpsKonsumenAdmin = bukaModalStatusGpsKonsumenAdmin;

async function verifikasiTitikGpsKonsumenAdmin(encodedRelasi, tripId, lat, lng) {
    let relasiNama = encodedRelasi ? decodeURIComponent(encodedRelasi) : 'Konsumen';
    let btn = document.getElementById('btn-verifikasi-gps-konsumen');
    let origHtml = btn ? btn.innerHTML : '';
    if (btn) { btn.disabled = true; btn.innerText = 'Memverifikasi & mengirim apresiasi...'; }

    try {
        let tr = (typeof cachedAdminAllCutoffTrips !== 'undefined' ? cachedAdminAllCutoffTrips : []).find(t => Number(t.id) === Number(tripId))
            || (window.tripState?.cachedTrips || []).find(t => Number(t.id) === Number(tripId)) || null;
        let cache = (window._lastGpsModalGeoCache && window._lastGpsModalGeoCache.relasiNama === relasiNama)
            ? window._lastGpsModalGeoCache
            : await fetchReverseGeocodeDanRuteGudangCBL(lat, lng);

        let selesaiOlehNama = tr?.selesai_oleh ? String(tr.selesai_oleh).replace(/\s*\(Darurat\)/i, '').trim() : '';
        let nowIso = new Date().toISOString();
        let verifikator = (typeof activeUser !== 'undefined' && activeUser) ? activeUser : 'Admin Pusat';

        // 1. Simpan ke Cloud Registry Verifikasi GPS
        await upsertGpsVerifiedInfoCBL(relasiNama, {
            verified: true,
            verifiedBy: verifikator,
            verifiedAt: nowIso,
            lat: parseFloat(lat),
            lng: parseFloat(lng),
            address: cache.address || cache.fullAddress || '',
            postcode: cache.postcode || '-',
            jarakKm: Number(cache.jarakKm) || 0,
            estMenit: Number(cache.estMenit) || 0,
            lockedBy: selesaiOlehNama
        });

        // 2. Sinkron jarak_pp_km & alamat (jika alamat di master_relasi masih kosong)
        let rData = window.tripState?.cachedRelasiMap?.[relasiNama];
        if (rData) {
            let patchRel = { lat: parseFloat(lat), lng: parseFloat(lng) };
            if (Number(cache.jarakKm) > 0) {
                patchRel.jarak_pp_km = Math.round(Number(cache.jarakKm) * 2 * 10) / 10;
            }
            let addrClean = String(cache.address || cache.fullAddress || '').trim();
            if (!rData.alamat && addrClean) {
                patchRel.alamat = addrClean.slice(0, 180);
            }
            await fetch(`${SUPA_URL}/rest/v1/master_relasi?nama=eq.${encodeURIComponent(relasiNama)}`, {
                method: 'PATCH',
                headers: getSupaWriteHeaders('minimal'),
                body: JSON.stringify(patchRel)
            }).catch(() => {});
            Object.assign(rData, patchRel);
        }

        // 3. Cari kru yang menentukan titik koordinat untuk dikirimi notif apresiasi singkat
        let users = window.tripState?.cachedUsers || [];
        let targetUserIds = [];
        if (selesaiOlehNama) {
            let uMatch = users.find(u => String(u.nama || '').trim().toLowerCase() === selesaiOlehNama.toLowerCase());
            if (uMatch && uMatch.id) targetUserIds.push(Number(uMatch.id));
        }
        if (targetUserIds.length === 0 && tr) {
            let antarIds = getTripKruAntarIds(tr);
            if (antarIds.length > 0) targetUserIds = antarIds.map(Number).filter(n => n > 0);
            else targetUserIds = getTripKruIds(tr).map(Number).filter(n => n > 0);
        }

        let notifSentNames = targetUserIds
            .map(uid => users.find(u => Number(u.id) === uid)?.nama)
            .filter(Boolean);

        if (targetUserIds.length > 0 && typeof window.kirimPushNotifCBL === 'function') {
            await window.kirimPushNotifCBL({
                targetUserIds,
                title: 'Titik GPS Terverifikasi',
                body: `Titik GPS ${relasiNama} telah terverifikasi. Hatur Nuhun..`,
                tag: `gps-verified-${normalizeRelasiKeyCBL(relasiNama)}`,
                url: './?go=driver'
            });
        }

        document.getElementById('modal-status-gps-konsumen-admin')?.remove();
        await renderRekapPayrollAdmin();
        alert(`✅ Titik GPS "${relasiNama}" telah terverifikasi!${notifSentNames.length > 0 ? `\n\nNotifikasi apresiasi ("Titik GPS ${relasiNama} telah terverifikasi. Hatur Nuhun..") telah dikirim ke: ${notifSentNames.join(', ')}.` : ''}`);
    } catch (err) {
        alert('Gagal memverifikasi titik GPS: ' + err.message);
        if (btn) { btn.disabled = false; btn.innerHTML = origHtml; }
    }
}
window.verifikasiTitikGpsKonsumenAdmin = verifikasiTitikGpsKonsumenAdmin;

async function overrideSelesaiTripAdmin(tripId) {
    let tr = (cachedAdminAllCutoffTrips || []).find(t => t.id == tripId);
    if (!tr) return alert("Data trip tidak ditemukan.");
    let kruIds = getTripKruIds(tr);
    if (kruIds.length === 0) {
        return alert("Trip ini belum memiliki kru terpilih. Silakan klik 'Edit Kru' dulu sebelum menyelesaikannya.");
    }
    if (!confirm("Selesaikan paksa (Override) trip ini tanpa validasi GPS? Saldo sharing akan langsung masuk ke tabungan kru yang terlibat.")) return;

    try {
        let nowIso = new Date().toISOString();
        let res = await fetch(`${SUPA_URL}/rest/v1/trip_pengiriman?id=eq.${tripId}`, {
            method: 'PATCH',
            headers: getSupaWriteHeaders('minimal'),
            body: JSON.stringify({
                status_trip: 'SELESAI',
                waktu_berangkat: tr.waktu_berangkat || nowIso,
                waktu_selesai: nowIso,
                berangkat_oleh: tr.berangkat_oleh || (activeUser || 'Admin'),
                selesai_oleh: (activeUser || 'Admin') + ' (Override)'
            })
        });
        if (!res.ok) throw new Error("Gagal menyelesaikan trip.");
        if (typeof window.catatInboxLogCBL === 'function') {
            let nfOv = new Intl.NumberFormat('id-ID');
            let mOv = parseManifestSafe(tr);
            let relOv = [...new Set(mOv.map(m => m?.relasi).filter(Boolean))].join(', ') || tr.catatan || '-';
            window.catatInboxLogCBL({
                kategori: 'ARMADA',
                judul: `Pengantaran Selesai (Override Admin): ${tr.armada || 'Armada'}`,
                pesan: `Tujuan: ${relOv} (${nfOv.format(Math.round(parseFloat(tr.total_kg) || 0))} Kg) · Diselesaikan paksa oleh ${activeUser || 'Admin'}`,
                pengirim: activeUser || 'Admin',
                relasi: relOv,
                meta: { status: 'SELESAI', mode: 'OVERRIDE', armada: tr.armada, total_kg: tr.total_kg || 0 }
            });
        }
        await renderRekapPayrollAdmin();
    } catch (err) {
        alert("Gagal override selesai: " + err.message);
    }
}

// Handler Cetak Slip PDF Terkunci Langsung dari Kartu Pengajuan Pencairan (Admin)
async function cetakSlipDariPengajuanAdmin(klaimId) {
    let klaim = (cachedAdminAllClaims || []).find(k => String(k.id) === String(klaimId));
    if (!klaim) return alert("Data pengajuan pencairan tidak ditemukan.");

    let users = window.tripState?.cachedUsers || [];
    if (!Array.isArray(users) || users.length === 0) {
        await loadMasterDataTrip();
        users = window.tripState?.cachedUsers || [];
    }
    let targetUser = users.find(u => Number(u.id) === Number(klaim.user_id))
        || { id: klaim.user_id, nama: klaim.nama_kru || 'Kru', role: klaim.role_kru || 'kru' };

    // Jika pengajuan sudah punya snapshot terkunci, langsung cetak persis seperti saat diajukan
    if (klaim.snapshot_slip && klaim.snapshot_slip.relasiSummary) {
        cetakSlipKlaimDriver(targetUser, [], klaim.snapshot_slip.periodeLabel || 'Pengajuan', klaim);
        return;
    }

    // Fallback untuk pengajuan lama (belum ada snapshot): ambil trip SELESAI hingga tanggal_pengajuan & kunci nominal sesuai pengajuan
    let cutoffIso = klaim.tanggal_pengajuan || (klaim.tanggal ? `${klaim.tanggal}T23:59:59.999Z` : new Date().toISOString());
    let prevCairClaims = (cachedAdminAllClaims || []).filter(k =>
        Number(k.user_id) === Number(klaim.user_id) &&
        k.status === 'CAIR' &&
        k.jenis_klaim !== 'UPAH_PANGGUL' &&
        k.jenis_klaim !== 'UPAH_GILING' &&
        String(k.tanggal_cair || k.tanggal_pengajuan || '') < cutoffIso
    );
    let lastCairIso = prevCairClaims.length > 0
        ? prevCairClaims.map(k => k.tanggal_cair || k.tanggal_pengajuan || '').filter(Boolean).sort().pop()
        : '';

    let userTrips = (cachedAdminAllCutoffTrips || []).filter(tr => {
        if (!tr || tr.status_trip !== 'SELESAI' || !isTripLayakSharingKru(tr)) return false;
        if (!isUserInTrip(tr, targetUser.id)) return false;
        let tCompare = tr.waktu_selesai || (tr.tanggal ? `${tr.tanggal}T00:00:00.000Z` : '');
        if (tCompare && tCompare > cutoffIso) return false;
        if (lastCairIso && tCompare && tCompare <= lastCairIso) return false;
        return true;
    });

    cetakSlipKlaimDriver(targetUser, userTrips, `Pengajuan ${klaim.tanggal || ''}`, klaim);
}
window.cetakSlipDariPengajuanAdmin = cetakSlipDariPengajuanAdmin;

// Handler Cetak Form Klaim Karyawan Langsung dari Layar Admin
async function cetakFormKlaimDariAdmin(userId, userNamaEncoded = '') {
    let userNama = userNamaEncoded ? decodeURIComponent(userNamaEncoded) : '';
    let users = window.tripState?.cachedUsers || [];

    if (!Array.isArray(users) || users.length === 0) {
        await loadMasterDataTrip();
        users = window.tripState?.cachedUsers || [];
    }

    let targetUser = users.find(u => String(u.id) === String(userId))
        || (userNama ? users.find(u => u.nama && u.nama.toLowerCase().trim() === userNama.toLowerCase().trim()) : null);

    if (!targetUser) {
        alert("Data karyawan tidak ditemukan.");
        return;
    }

    let trips = cachedAdminPayrollTrips && cachedAdminPayrollTrips.length > 0
        ? cachedAdminPayrollTrips
        : (cachedAdminAllCutoffTrips || []).filter(tr => tr.status_trip === 'SELESAI');

    let userTrips = trips.filter(tr => tr.status_trip === 'SELESAI' && isUserInTrip(tr, targetUser.id));
    if (userTrips.length === 0) {
        alert(`Tidak ada riwayat pengantaran atau muat untuk ${targetUser.nama} pada periode ${cachedAdminPayrollPeriodLabel}.`);
        return;
    }

    cetakSlipKlaimDriver(targetUser, userTrips, cachedAdminPayrollPeriodLabel);
}

// Legacy compatibility wrapper
async function tutupPeriodeDanCairkanToples() {
    alert("Sistem sekarang menggunakan Tabungan Mandiri per-Kru. Gunakan tombol 'Cairkan' di baris masing-masing kru atau setujui pengajuan pencairan mereka.");
}

function switchAdminPayrollSubTab(subtab) {
    let target = subtab || 'tabungan';
    let tabs = ['tabungan', 'ranking', 'audit'];
    tabs.forEach(t => {
        let btn = document.getElementById(`subtab-pay-${t}`);
        let panel = document.getElementById(`panel-pay-${t}`);
        let isActive = (t === target);
        if (panel) panel.classList.toggle('hidden', !isActive);
        if (btn) {
            btn.style.background = isActive ? '#15803d' : 'transparent';
            btn.style.color = isActive ? '#ffffff' : '#475569';
        }
    });
}
window.switchAdminPayrollSubTab = switchAdminPayrollSubTab;

function switchAdminTripTab(tab) {
    let viewPay = document.getElementById('view-adm-payroll');
    let viewBbm = document.getElementById('view-adm-bbm');
    let tabPay = document.getElementById('tab-adm-payroll');
    let tabBbm = document.getElementById('tab-adm-bbm');

    if (tab === 'payroll') {
        if (viewPay) viewPay.classList.remove('hidden');
        if (viewBbm) viewBbm.classList.add('hidden');
        if (tabPay) { tabPay.style.background = '#15803d'; tabPay.style.color = '#ffffff'; }
        if (tabBbm) { tabBbm.style.background = 'transparent'; tabBbm.style.color = '#475569'; }
        renderRekapPayrollAdmin();
    } else {
        if (viewPay) viewPay.classList.add('hidden');
        if (viewBbm) viewBbm.classList.remove('hidden');
        if (tabPay) { tabPay.style.background = 'transparent'; tabPay.style.color = '#475569'; }
        if (tabBbm) { tabBbm.style.background = '#1e3a8a'; tabBbm.style.color = '#ffffff'; }
        loadLogBBMAdmin();
    }
}

// ====================================================================
// 8. LOG & PERAWATAN ARMADA (SISI ADMIN)
// ====================================================================

window._armadaActiveFilter = 'all';
window._armadaActivePeriod = 'bulanan';
window._armadaActiveSubtab = 'biaya';
window._armadaTujuanFilter = '';
window._armadaMonthOffset = 0;
window._ruteSubFilterMode = 'antar';
window._selectedOrderToAssign = null;
window._cacheArmadaData = { expenses: [], trips: [], ongkirRows: [], unassignedOrders: [], labelPeriode: 'Bulan Ini' };

/**
 * Klasifikasikan jenis biaya operasional armada dengan memprioritaskan kategori resmi,
 * agar kata seperti "Filter Solar" di keterangan tetap masuk ke Servis, bukan BBM.
 */
function classifyArmadaExpense(item) {
    let kat = String(item?.kategori || '').toLowerCase();
    let ket = String(item?.keterangan || '').toLowerCase();
    let text = `${kat} ${ket}`;

    // 1. Prioritaskan kategori resmi dari form Cashflow
    if (kat.includes('bbm') || kat.includes('solar') || kat.includes('bensin')) return 'bbm';
    if (kat.includes('ban') || kat.includes('angin')) return 'ban';
    if (kat.includes('servis') || kat.includes('service') || kat.includes('oli') || kat.includes('perbaikan') || kat.includes('sparepart') || kat.includes('perawatan')) return 'servis';
    if (kat.includes('cuci')) return 'cuci';
    if (kat.includes('tol') || kat.includes('parkir')) return 'tol';

    // 2. Fallback dari keterangan bila kategori umum/kosong (sparepart komponen BBM tetap dihitung servis)
    if (text.includes('servis') || text.includes('service') || text.includes('oli') || text.includes('tune up') || text.includes('perbaikan') || text.includes('bengkel') || text.includes('sparepart') || text.includes('montir') || /(filter|selang|tangki|pompa)\s+(solar|bensin|bbm|oli)/i.test(text)) return 'servis';
    if (text.includes('ban') || text.includes('angin') || text.includes('velg') || text.includes('tambal')) return 'ban';
    if (text.includes('cuci')) return 'cuci';
    if (text.includes('tol') || text.includes('parkir')) return 'tol';
    if (text.includes('bbm') || text.includes('solar') || text.includes('bensin') || text.includes('pertalite') || text.includes('dexlite')) return 'bbm';
    return 'lainnya';
}

function setArmadaPeriodFilter(mode) {
    window._armadaActivePeriod = mode;
    window._armadaMonthOffset = 0; // reset offset saat ganti tipe periode
    ['mingguan', 'bulanan', 'tahunan'].forEach(m => {
        let btn = document.getElementById(`btn-period-${m}`);
        if (btn) {
            btn.style.background = (m === mode) ? '#2563eb' : 'transparent';
            btn.style.color = (m === mode) ? '#ffffff' : '#64748b';
        }
    });
    loadLogBBMAdmin();
}

function navigateArmadaPeriod(delta) {
    window._armadaMonthOffset = (window._armadaMonthOffset || 0) + delta;
    loadLogBBMAdmin();
}
window.navigateArmadaPeriod = navigateArmadaPeriod;

function switchFilterRuteMode(mode) {
    window._ruteSubFilterMode = mode;
    let btnAntar = document.getElementById('tab-subview-antar');
    let btnAmbil = document.getElementById('tab-subview-ambil');
    let hint = document.getElementById('subview-rute-hint');

    if (mode === 'antar') {
        if (btnAntar) { btnAntar.style.background = '#0f766e'; btnAntar.style.color = 'white'; btnAntar.style.borderColor = '#0f766e'; }
        if (btnAmbil) { btnAmbil.style.background = '#ffffff'; btnAmbil.style.color = '#475569'; btnAmbil.style.borderColor = '#cbd5e1'; }
        if (hint) hint.innerText = "Riwayat pengantaran armada mobil CBL";
    } else {
        if (btnAntar) { btnAntar.style.background = '#ffffff'; btnAntar.style.color = '#475569'; btnAntar.style.borderColor = '#cbd5e1'; }
        if (btnAmbil) { btnAmbil.style.background = '#0f766e'; btnAmbil.style.color = 'white'; btnAmbil.style.borderColor = '#0f766e'; }
        if (hint) hint.innerText = "Orderan yang diambil sendiri atau belum ditentukan armada pengantarnya";
    }
    renderArmadaLogViews();
}
window.switchFilterRuteMode = switchFilterRuteMode;

function onTujuanFilterChange(val) {
    window._armadaTujuanFilter = (val || '').trim().toLowerCase();
    // Otomatis pindah ke subtab Riwayat Perjalanan jika sedang memfilter tujuan
    if (window._armadaTujuanFilter && window._armadaActiveSubtab !== 'rute') {
        switchSubTabArmada('rute');
    }
    renderArmadaLogViews();
}

function clearTujuanFilter() {
    if (typeof cblCancelDebounce === 'function') cblCancelDebounce('tujuanFilter');
    let inp = document.getElementById('filter-armada-tujuan');
    if (inp) inp.value = '';
    window._armadaTujuanFilter = '';
    renderArmadaLogViews();
}

function updateDatalistTujuan() {
    let dl = document.getElementById('list-tujuan-armada');
    if (!dl) return;

    let setTujuan = new Set();
    if (Array.isArray(window.globalRelasi)) {
        window.globalRelasi.forEach(r => { if (r && r.nama) setTujuan.add(r.nama.trim()); });
    }
    if (window.tripState && window.tripState.cachedRelasiMap) {
        Object.keys(window.tripState.cachedRelasiMap).forEach(k => { if (k) setTujuan.add(k.trim()); });
    }
    if (Array.isArray(window._cacheArmadaData.trips)) {
        window._cacheArmadaData.trips.forEach(tr => {
            (tr.manifest_items || []).forEach(m => { if (m && m.relasi) setTujuan.add(m.relasi.trim()); });
            if (tr.catatan) setTujuan.add(tr.catatan.trim());
        });
    }

    let arr = Array.from(setTujuan).filter(Boolean).sort((a, b) => a.localeCompare(b));
    dl.innerHTML = arr.map(item => `<option value="${item}"></option>`).join('');
}

async function loadLogBBMAdmin() {
    let tbodyExpenses = document.getElementById('admin-bbm-tbody');
    let tbodyTrips = document.getElementById('admin-armada-rute-tbody');
    let badgePeriode = document.getElementById('badge-armada-period-label');
    if (!tbodyExpenses) return;

    tbodyExpenses.innerHTML = `<tr><td colspan="9" style="text-align:center; padding:25px; color:#94a3b8; font-style:italic;">Memuat data operasional armada...</td></tr>`;
    if (tbodyTrips) {
        tbodyTrips.innerHTML = `<tr><td colspan="10" style="text-align:center; padding:25px; color:#94a3b8; font-style:italic;">Memuat riwayat perjalanan armada...</td></tr>`;
    }

    let now = new Date();
    let pad = n => String(n).padStart(2, '0');
    let startDate, endDate, labelPeriode;
    let offset = window._armadaMonthOffset || 0;

    if (window._armadaActivePeriod === 'mingguan') {
        let baseDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() + (offset * 7));
        let dStart = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate() - 6);
        startDate = `${dStart.getFullYear()}-${pad(dStart.getMonth() + 1)}-${pad(dStart.getDate())}`;
        endDate = `${baseDate.getFullYear()}-${pad(baseDate.getMonth() + 1)}-${pad(baseDate.getDate())}`;
        labelPeriode = `7 Hari (${dStart.getDate()}/${dStart.getMonth() + 1} - ${baseDate.getDate()}/${baseDate.getMonth() + 1}/${baseDate.getFullYear()})`;
    } else if (window._armadaActivePeriod === 'tahunan') {
        let targetYear = now.getFullYear() + offset;
        startDate = `${targetYear}-01-01`;
        endDate = `${targetYear}-12-31`;
        labelPeriode = `Tahun ${targetYear}`;
    } else {
        // bulanan
        let targetDate = new Date(now.getFullYear(), now.getMonth() + offset, 1);
        let y = targetDate.getFullYear();
        let m = targetDate.getMonth();
        let lastDate = new Date(y, m + 1, 0);
        startDate = `${y}-${pad(m + 1)}-01`;
        endDate = `${y}-${pad(m + 1)}-${pad(lastDate.getDate())}`;
        labelPeriode = targetDate.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
    }

    if (badgePeriode) badgePeriode.innerText = labelPeriode;

    try {
        // 1. Ambil data pengeluaran armada (BBM, Servis, Ban, Cuci) dari cashflow
        let p1 = fetch(`${SUPA_URL}/rest/v1/cashflow?jenis=eq.Keluar&tanggal=gte.${startDate}&tanggal=lte.${endDate}&order=tanggal.desc,created_at.desc&limit=500`, {
            headers: { 'apikey': SUPA_ANON_KEY, 'Authorization': `Bearer ${SUPA_ANON_KEY}` }
        }).then(r => r.json());

        // 2. Ambil riwayat perjalanan/rit dari trip_pengiriman via fetchTripsByDateRange
        let p2 = fetchTripsByDateRange(startDate, endDate);

        let fetchAllPakanFn = (typeof fetchSupabaseAll === 'function')
            ? fetchSupabaseAll
            : (u) => fetch(u, { headers: { 'apikey': SUPA_ANON_KEY, 'Authorization': `Bearer ${SUPA_ANON_KEY}` } }).then(r => r.json());

        // 3. Ambil data pendapatan ongkir dari transaksi_pakan dalam periode aktif
        let p3 = fetchAllPakanFn(`${SUPA_URL}/rest/v1/transaksi_pakan?pakan=eq.Ongkir Pengiriman&tanggal=gte.${startDate}&tanggal=lte.${endDate}&select=id,tanggal,harga_satuan,qty,armada,trip_id,relasi&order=id.desc`).catch(() => []);

        // 4. Ambil transaksi penjualan/mutasi keluar dalam periode aktif untuk tab Ambil Mandiri / Belum Diantar
        let p4 = fetchAllPakanFn(`${SUPA_URL}/rest/v1/transaksi_pakan?status=in.(Keluar,Mutasi)&tanggal=gte.${startDate}&tanggal=lte.${endDate}&pakan=neq.Ongkir Pengiriman&select=id,tanggal,waktu_input,status,cabang,petugas,relasi,alamat,pakan,qty,satuan,armada,trip_id,catatan&order=id.desc`).catch(() => []);

        let [rawCF, rawTripsAll, rawOngkir, rawKeluar] = await Promise.all([
            p1,
            p2,
            p3,
            p4,
            typeof fetchArmadaOilServiceHistoryCBL === 'function' ? fetchArmadaOilServiceHistoryCBL() : Promise.resolve([])
        ]);
        // Simpan daftar ID trip 'Ambil Mandiri' agar transaksi_pakan yang terhubung ke trip tersebut tetap muncul di tab Ambil Mandiri / Belum Ditentukan
        let ambilMandiriTripIds = new Set(
            (Array.isArray(rawTripsAll) ? rawTripsAll : [])
                .filter(t => t && (t.armada === 'Ambil Mandiri' || String(t.armada || '').toLowerCase().includes('ambil')))
                .map(t => Number(t.id))
                .filter(id => !isNaN(id) && id > 0)
        );
        // Abaikan catatan Bongkar Masuk & Ambil Mandiri dari Rapor Armada kendaraan
        let rawTrips = (Array.isArray(rawTripsAll) ? rawTripsAll : []).filter(t => t && t.armada !== 'Bongkar Masuk' && t.armada !== 'Ambil Mandiri');

        // Filter cashflow yang relevan dengan armada (BBM, Ban, Servis, Cuci, atau ada sebutan plat)
        let armadaExpenses = (Array.isArray(rawCF) ? rawCF : []).filter(item => {
            let tgl = item.tanggal || '';
            // Pastikan tanggal cashflow dalam rentang periode aktif
            if (tgl && (tgl < startDate || tgl > endDate)) return false;

            let kat = (item.kategori || '').toLowerCase();
            let rel = (item.relasi || '').toLowerCase();
            let ket = (item.keterangan || '').toLowerCase();
            let arm = (item.armada || '').toLowerCase();
            let allText = `${kat} ${rel} ${ket} ${arm}`;

            // Abaikan transaksi Keswan atau supir bantuan luar (Pak Yaya & Uje & Doyok)
            if (allText.includes('keswan') || allText.includes('yaya') || allText.includes('uje') || allText.includes('doyok')) return false;

            let isArmadaRelated =
                kat.includes('bbm') || kat.includes('solar') || kat.includes('bensin') ||
                kat.includes('kendaraan') || kat.includes('servis') || kat.includes('service') ||
                kat.includes('operasional') || kat.includes('ekspedisi') ||
                kat.includes('ban') || kat.includes('angin') ||
                kat.includes('cuci') || kat.includes('perawatan') ||
                kat.includes('sparepart') || kat.includes('oli') ||
                kat.includes('tol') || kat.includes('parkir') ||
                rel.includes('armada') || rel.includes('spbu') || rel.includes('bengkel') ||
                rel.includes('8749') || rel.includes('8707') || rel.includes('8070') || rel.includes('8142') ||
                rel.includes('truk') || rel.includes('grand max') || rel.includes('carry') ||
                ket.includes('8749') || ket.includes('8707') || ket.includes('8070') || ket.includes('8142') ||
                ket.includes('truk') || ket.includes('grand max') || ket.includes('carry') ||
                ket.includes('ban') || ket.includes('angin') || ket.includes('oli') || ket.includes('servis') ||
                ket.includes('bensin') || ket.includes('solar') ||
                arm.includes('8749') || arm.includes('8707') || arm.includes('8070') || arm.includes('8142');

            return isArmadaRelated;
        });

        // Filter trip HANYA armada pengantaran (Ambil Mandiri DIKELUARKAN!)
        let fleetTrips = (Array.isArray(rawTrips) ? rawTrips : []).filter(tr => {
            let arm = (tr.armada || '').toLowerCase();
            let cat = (tr.catatan || '').toLowerCase();
            let isAmbil = arm === 'ambil mandiri' || arm.includes('ambil') || cat.includes('ambil sendiri') || cat.includes('ambil di gudang');
            return !isAmbil;
        });

        let supaPinHeader = (typeof currentLoggedPin !== 'undefined' && currentLoggedPin) ? currentLoggedPin : '1234';

        // Auto-sinkron baris ongkir yang armada-nya masih belum cocok dengan trip fisik hari itu
        fleetTrips.forEach(tr => {
            let rels = (tr.manifest_items || []).map(m => m.relasi).filter(Boolean);
            if (rels.length === 0 && tr.catatan) rels.push(tr.catatan);
            rels.forEach(r => {
                let matchingOngkir = (Array.isArray(rawOngkir) ? rawOngkir : []).find(o =>
                    o.tanggal === tr.tanggal && (o.relasi || '').trim().toLowerCase() === (r || '').trim().toLowerCase()
                );
                if (matchingOngkir && (matchingOngkir.armada !== tr.armada || matchingOngkir.trip_id !== tr.id)) {
                    fetch(`${SUPA_URL}/rest/v1/transaksi_pakan?id=eq.${matchingOngkir.id}`, {
                        method: 'PATCH',
                        headers: {
                            'apikey': SUPA_ANON_KEY,
                            'Authorization': `Bearer ${SUPA_ANON_KEY}`,
                            'Content-Type': 'application/json',
                            'x-pin-karyawan': supaPinHeader
                        },
                        body: JSON.stringify({ armada: tr.armada, trip_id: tr.id })
                    }).catch(() => { });
                    matchingOngkir.armada = tr.armada;
                    matchingOngkir.trip_id = tr.id;
                }
            });
        });

        // Auto-sinkron solar truk ke cashflow jika ada trip truk yang belum tercatat di cashflow
        fleetTrips.filter(t => (t.armada || '').includes('8749') || (t.armada || '').toLowerCase().includes('truk')).forEach(tr => {
            let tag = `[TRIP:${tr.id}]`;
            let exists = armadaExpenses.some(e => (e.keterangan || '').includes(tag));
            if (!exists) {
                let manifest = tr.manifest_items || [];
                let rName = [...new Set(manifest.map(m => m.relasi).filter(Boolean))].join(', ') || tr.catatan;
                let titik = (typeof getTripJumlahTitik === 'function') ? getTripJumlahTitik(tr) : (parseInt(tr.jumlah_titik) || 1);
                syncSolarTrukToCashflow(tr.id, tr.armada, tr.tanggal, titik, rName);
            }
        });

        // Kelompokkan pesanan keluar yang diambil mandiri atau belum punya armada
        // KECUALIKAN: Pemakaian Kandang / Kelompok Sapi, Mutasi ke Kandang, dan Pakan Gilingan (RD/RL)
        const KELOMPOK_SAPI = ['kapalang', 'dewasa', 'jantan', 'pedet', 'kerbau', 'bunting', 'bx', 'domba', 'kambing'];
        let groupedUnassigned = {};
        (Array.isArray(rawKeluar) ? rawKeluar : []).forEach(row => {
            let arm = (row.armada || '').toLowerCase();
            let cat = (row.catatan || '').toLowerCase();
            let rel = (row.relasi || '').toLowerCase().trim();
            let pkn = (row.pakan || '').toLowerCase().trim();
            let stat = (row.status || '').toLowerCase().trim();

            // 1. Cek apakah ini pemakaian internal kandang / kelompok sapi (hanya nama entitas internal persis)
            if (stat.includes('pemakaian')) return;
            let isPemakaianKandang = KELOMPOK_SAPI.includes(rel) ||
                rel === 'kandang' ||
                rel === 'kandang pm' ||
                rel === 'kandang spn' ||
                rel === 'cibulakan' ||
                rel.includes('pembibitan');
            if (isPemakaianKandang) return;

            // 2. Cek apakah ini gilingan / RD / RL / Darbun / Laktasi
            let isGilingan = (row.relasi && (row.relasi.trim().toLowerCase() === 'rl' || row.relasi.trim().toLowerCase() === 'rd' || row.relasi.trim().toLowerCase() === 'darbun' || row.relasi.trim().toLowerCase() === 'laktasi')) ||
                rel.includes('giling') || pkn.includes('giling');
            if (isGilingan) return;

            // 3. Jika mutasi, hanya mutasi antar gudang resmi (SPN, RPH, PM)
            if (stat.includes('mutasi')) {
                let isAntarGudang = (rel.includes('spn') || rel.includes('rph') || rel.includes('pm') || rel.includes('gudang')) && !rel.includes('kandang');
                if (!isAntarGudang) return;
            }

            let armUpper = (row.armada || '').toUpperCase();

            // Hanya lewati jika transaksi ini SUDAH terhubung ke trip pengantaran armada (bukan trip 'Ambil Mandiri')
            let isMandiriTripId = Boolean(row.trip_id) && (
                ambilMandiriTripIds.has(Number(row.trip_id)) ||
                arm === 'ambil mandiri' ||
                arm.includes('ambil')
            );
            if (row.trip_id && !isMandiriTripId) return;

            // ⚡ REKONSILIASI OTOMATIS TRANSAKSI TANPA TRIP_ID:
            // Hubungkan transaksi_pakan yang benar-benar belum punya trip_id ke trip_pengiriman yang sesuai pada tanggal & relasi yang sama
            let relClean = rel.replace(/\s+/g, ' ').trim();
            let allCandidateTrips = Array.isArray(rawTrips) ? rawTrips : [];
            let matchingFleetTrip = !row.trip_id ? allCandidateTrips.find(ft => {
                if (ft.tanggal !== row.tanggal) return false;

                // Filter kecocokan armada jika baris transaksi_pakan sudah menyebut armada spesifik (CBL atau Sewa Luar)
                let rowArm = (row.armada || '').toUpperCase();
                let ftArm = (ft.armada || '').toUpperCase();
                let isSpecificFleetRow = rowArm.includes('8707') || rowArm.includes('8070') || rowArm.includes('8142') || rowArm.includes('8749') || rowArm.includes('TRUK');
                let isLuarRow = rowArm.includes('SEWA') || rowArm.includes('LUAR') || rowArm.includes('EKSPEDISI');
                if (isSpecificFleetRow) {
                    let matchArm = (rowArm.includes('8707') && ftArm.includes('8707')) ||
                        (rowArm.includes('8142') && ftArm.includes('8142')) ||
                        ((rowArm.includes('8749') || rowArm.includes('TRUK')) && (ftArm.includes('8749') || ftArm.includes('TRUK')));
                    if (!matchArm) return false;
                } else if (isLuarRow) {
                    let matchLuar = ftArm.includes('SEWA') || ftArm.includes('LUAR') || ftArm.includes('EKSPEDISI');
                    if (!matchLuar) return false;
                }

                // Cek manifest_items (baik berupa array object, string, atau json)
                let mList = [];
                if (Array.isArray(ft.manifest_items)) mList = ft.manifest_items;
                else if (typeof ft.manifest_items === 'string') {
                    try { mList = JSON.parse(ft.manifest_items); } catch (e) { }
                }

                let manifestMatch = (Array.isArray(mList) ? mList : []).some(m => {
                    let rName = (m?.relasi || '').toLowerCase().trim();
                    return rName && (rName === relClean || rName.includes(relClean) || relClean.includes(rName));
                });

                let catText = (ft.catatan || '').toLowerCase();
                let catMatch = catText.includes(relClean) || (relClean.length > 3 && catText.includes(relClean.split(' ')[0]));

                return manifestMatch || catMatch;
            }) : null;

            if (matchingFleetTrip) {
                // Auto-hubungkan baris transaksi_pakan ini ke trip yang cocok di memori (tanpa menimpa catatan manual dengan tag armada)
                row.trip_id = matchingFleetTrip.id;
                row.armada = matchingFleetTrip.armada;
                let origCatatan = (row.catatan || '').trim();
                let cleanCatatan = stripArmadaTagsCatatan(origCatatan);
                row.catatan = cleanCatatan;

                let patchRecon = {
                    trip_id: matchingFleetTrip.id,
                    armada: matchingFleetTrip.armada
                };
                if (cleanCatatan !== origCatatan) patchRecon.catatan = cleanCatatan;

                // Best-effort update ke database Supabase (tanpa blocking jika terkunci audit tanggal lampau)
                let supaPin = (window.currentLoggedPin || (typeof currentLoggedPin !== 'undefined' && currentLoggedPin) || localStorage.getItem('cbl_user_pin') || '1234');
                fetch(`${SUPA_URL}/rest/v1/transaksi_pakan?id=eq.${row.id}`, {
                    method: 'PATCH',
                    headers: {
                        'apikey': SUPA_ANON_KEY,
                        'Authorization': `Bearer ${SUPA_ANON_KEY}`,
                        'Content-Type': 'application/json',
                        'x-pin-karyawan': supaPin
                    },
                    body: JSON.stringify(patchRecon)
                }).catch(() => { });

                return; // Langsung lewati dari antrean Ambil Mandiri / Belum Diantar!
            }

            let key = `${row.tanggal || ''}__${(row.relasi || '-').trim()}`;
            if (!groupedUnassigned[key]) {
                groupedUnassigned[key] = {
                    tanggal: row.tanggal,
                    cabang: row.cabang || 'PM',
                    petugas: row.petugas || 'Admin',
                    relasi: row.relasi || '-',
                    alamat: row.alamat || '-',
                    armadaHint: row.armada || '',
                    items: [],
                    manifestItems: [],
                    totalKg: 0,
                    txIds: [],
                    oldMandiriTripIds: [],
                    catatan: row.catatan || '',
                    latestTime: row.waktu_input || ''
                };
            } else if (!groupedUnassigned[key].armadaHint && row.armada && row.armada !== 'Ambil Mandiri') {
                groupedUnassigned[key].armadaHint = row.armada;
            }
            if (isMandiriTripId && row.trip_id) {
                let mTid = Number(row.trip_id);
                if (!isNaN(mTid) && mTid > 0 && !groupedUnassigned[key].oldMandiriTripIds.includes(mTid)) {
                    groupedUnassigned[key].oldMandiriTripIds.push(mTid);
                }
            }
            let q = parseFloat(row.qty) || 0;
            groupedUnassigned[key].totalKg += q;
            groupedUnassigned[key].txIds.push(row.id);
            groupedUnassigned[key].items.push(`${row.pakan} (${q} ${row.satuan || 'Kg'})`);
            groupedUnassigned[key].manifestItems.push({
                relasi: row.relasi || '-',
                pakan: row.pakan,
                qty: q
            });
            if (row.waktu_input && row.waktu_input > (groupedUnassigned[key].latestTime || '')) {
                groupedUnassigned[key].latestTime = row.waktu_input;
            }
        });

        let unassignedOrders = Object.values(groupedUnassigned).map(u => {
            u.pakanText = u.items.join(', ');
            let rMatch = (rawOngkir || []).find(o => o.tanggal === u.tanggal && (o.relasi || '').trim().toLowerCase() === (u.relasi || '').trim().toLowerCase());
            let ongkirVal = rMatch ? ((parseFloat(rMatch.harga_satuan) || 0) * (parseFloat(rMatch.qty) || 1)) : 0;
            u.ongkirNominal = ongkirVal;
            u.hasOngkir = ongkirVal > 0;
            u.ongkirRowId = rMatch ? rMatch.id : null;
            return u;
        });

        // Urutkan tanggal secara kronologis menurun (tanggal terbaru dan input terbaru di atas)
        unassignedOrders.sort((a, b) => {
            let tglA = a.tanggal || '';
            let tglB = b.tanggal || '';
            if (tglA !== tglB) return tglB.localeCompare(tglA);
            return (b.latestTime || '').localeCompare(a.latestTime || '');
        });

        window._cacheArmadaData = {
            expenses: armadaExpenses,
            trips: fleetTrips,
            ongkirRows: Array.isArray(rawOngkir) ? rawOngkir : [],
            unassignedOrders: unassignedOrders,
            labelPeriode: labelPeriode
        };

        updateDatalistTujuan();
        renderArmadaLogViews();
    } catch (e) {
        if (tbodyExpenses) tbodyExpenses.innerHTML = `<tr><td colspan="9" style="text-align:center; padding:25px; color:#dc2626;">Gagal memuat log armada: ${e.message}</td></tr>`;
    }
}

function filterLogArmada(armadaPlat) {
    window._armadaActiveFilter = armadaPlat;
    document.querySelectorAll('.btn-filter-armada').forEach(b => {
        let isSel = (b.dataset.armada === armadaPlat);
        b.style.background = isSel ? '#eff6ff' : '#ffffff';
        b.style.color = isSel ? '#1d4ed8' : '#475569';
        b.style.borderColor = isSel ? '#2563eb' : '#cbd5e1';
    });
    renderArmadaLogViews();
}

function switchSubTabArmada(subtab) {
    window._armadaActiveSubtab = subtab;
    let btnBiaya = document.getElementById('subtab-btn-biaya');
    let btnRute = document.getElementById('subtab-btn-rute');
    let btnRapor = document.getElementById('subtab-btn-rapor');
    let viewBiaya = document.getElementById('subview-armada-biaya');
    let viewRute = document.getElementById('subview-armada-rute');
    let viewRapor = document.getElementById('subview-armada-rapor');

    [btnBiaya, btnRute, btnRapor].forEach(b => {
        if (b) { b.style.background = '#f8fafc'; b.style.color = '#475569'; b.style.borderColor = '#cbd5e1'; }
    });
    [viewBiaya, viewRute, viewRapor].forEach(v => {
        if (v) v.classList.add('hidden');
    });

    if (subtab === 'biaya') {
        if (btnBiaya) { btnBiaya.style.background = '#2563eb'; btnBiaya.style.color = '#ffffff'; btnBiaya.style.borderColor = '#2563eb'; }
        if (viewBiaya) viewBiaya.classList.remove('hidden');
    } else if (subtab === 'rute') {
        if (btnRute) { btnRute.style.background = '#0f766e'; btnRute.style.color = '#ffffff'; btnRute.style.borderColor = '#0f766e'; }
        if (viewRute) viewRute.classList.remove('hidden');
    } else if (subtab === 'rapor') {
        if (btnRapor) { btnRapor.style.background = '#7c3aed'; btnRapor.style.color = '#ffffff'; btnRapor.style.borderColor = '#7c3aed'; }
        if (viewRapor) viewRapor.classList.remove('hidden');
        renderRaporArmadaView();
    }
}

// ====================================================================
// PERHITUNGAN PENDAPATAN ONGKIR PER TRIP (FORMULA 2 - RIT BULAT CBL)
// ====================================================================

function getTripPendapatanOngkir(tr, allTrips, ongkirRows) {
    if (!tr) return { nominal: 0, rit: 0, label: '-' };

    let kg = parseFloat(tr.total_kg) || 0;
    if (kg <= 0) return { nominal: 0, rit: 0, label: 'Rp 0 (0 Rit)' };

    allTrips = allTrips || window._cacheArmadaData?.trips || [];
    ongkirRows = ongkirRows || window._cacheArmadaData?.ongkirRows || [];

    // 1. Ekstrak nama relasi dari manifest atau catatan
    let manifest = [];
    if (Array.isArray(tr.manifest_items)) manifest = tr.manifest_items;
    else if (typeof tr.manifest_items === 'string') {
        try { manifest = JSON.parse(tr.manifest_items); } catch (e) { }
    }
    let relasiList = [...new Set(manifest.map(m => (m?.relasi || '').trim()).filter(Boolean))];
    if (relasiList.length === 0 && tr.catatan) {
        let cleanC = tr.catatan.replace(/\[.*?\]|\(.*?\)/g, '').trim();
        if (cleanC) relasiList = [cleanC.split(' ')[0]];
    }

    let catText = (tr.catatan || '').toLowerCase();
    let relJoined = relasiList.join(' ').toLowerCase();

    // 🚨 CEK PENGIRIMAN INTERNAL / MUTASI GUDANG (SPN, Cibulakan, RPH, Kandang, Pembibitan)
    let isInternalOrMutasi = relJoined.includes('spn') ||
        relJoined.includes('cibulakan') ||
        relJoined.includes('pembibitan') ||
        relJoined.includes('rph') ||
        catText.includes('spn') ||
        catText.includes('cibulakan') ||
        catText.includes('pembibitan') ||
        catText.includes('mutasi');

    if (isInternalOrMutasi) {
        return { nominal: 0, rit: 0, label: 'Rp 0 (Internal/Mutasi)' };
    }

    let armText = (tr.armada || '').toLowerCase();
    let isSewaLuar = armText.includes('sewa') || armText.includes('luar') || armText.includes('doyok') || armText.includes('uje');
    if (isSewaLuar) {
        return { nominal: 0, rit: 0, label: 'Rp 0 (Sewa Luar)' };
    }

    // 2. Cari baris tagihan ongkir di transaksi_pakan yang sesuai (tanggal & relasi / trip_id)
    let matchingOngkirRows = (ongkirRows || []).filter(r => {
        if (r.tanggal !== tr.tanggal) return false;
        if (r.trip_id && r.trip_id == tr.id) return true;
        let rName = (r.relasi || '').trim().toLowerCase();
        return relasiList.some(rel => rName.includes(rel.toLowerCase()) || rel.toLowerCase().includes(rName));
    });

    let totalOngkirKonsumen = matchingOngkirRows.reduce((sum, r) => sum + ((parseFloat(r.harga_satuan) || 0) * (parseFloat(r.qty) || 1)), 0);

    // Jika konsumen tidak ditagih ongkir (ongkir 0 / promo / ambil gudang / tanpa ongkir)
    if (totalOngkirKonsumen <= 0) {
        return { nominal: 0, rit: 0, label: 'Rp 0 (Tanpa Ongkir)' };
    }

    // 3. Cari sibling trips (trip armada lain pada tanggal dan relasi yang sama untuk split rombongan)
    let siblingTrips = (allTrips || []).filter(other => {
        if (other.id === tr.id || other.tanggal !== tr.tanggal) return false;
        let oArm = (other.armada || '').toLowerCase();
        if (oArm.includes('ambil') || oArm.includes('mandiri')) return false;

        let oManifest = [];
        if (Array.isArray(other.manifest_items)) oManifest = other.manifest_items;
        else if (typeof other.manifest_items === 'string') {
            try { oManifest = JSON.parse(other.manifest_items); } catch (e) { }
        }
        let oRelasi = [...new Set(oManifest.map(m => (m?.relasi || '').trim()).filter(Boolean))];
        let hasSameRelasi = oRelasi.some(r => relasiList.some(rel => r.toLowerCase().includes(rel.toLowerCase()) || rel.toLowerCase().includes(r.toLowerCase())));
        if (!hasSameRelasi && tr.catatan && other.catatan) {
            hasSameRelasi = relasiList.some(rel => (other.catatan || '').toLowerCase().includes(rel.toLowerCase()));
        }
        return hasSameRelasi;
    });

    let nf = new Intl.NumberFormat('id-ID');

    // KASUS 1: TRIP STANDALONE (Bukan split rombongan)
    if (siblingTrips.length === 0) {
        let rit = Math.max(1, Math.round(totalOngkirKonsumen / 50000));
        return {
            nominal: totalOngkirKonsumen,
            rit: rit,
            label: `Rp ${nf.format(totalOngkirKonsumen)} (${rit} Rit)`
        };
    }

    // KASUS 2: MULTI-ARMADA / SPLIT TRIP ROMBONGAN (FORMULA 2)
    // Buat grup trip yang terlibat, urutkan dari muatan terbesar (primer) ke terkecil (sekunder/pick-up)
    let group = [tr, ...siblingTrips];
    group.sort((a, b) => {
        let kgA = parseFloat(a.total_kg) || 0;
        let kgB = parseFloat(b.total_kg) || 0;
        if (kgB !== kgA) return kgB - kgA;
        return a.id - b.id;
    });

    let isPrimary = (group[0].id === tr.id);

    if (!isPrimary) {
        // Armada sekunder / pick-up: dapat porsi sesuai rit bebannya (1 rit = 50.000)
        let rit = kg <= 1700 ? 1 : Math.max(1, Math.round(kg / 1500));
        let nom = Math.min(totalOngkirKonsumen, rit * 50000);
        return {
            nominal: nom,
            rit: rit,
            label: `Rp ${nf.format(nom)} (${rit} Rit)`
        };
    }

    // Armada primer / induk muatan terbesar (misal Truk): mengambil sisa pendapatan tagihan
    let sumOtherNom = 0;
    for (let i = 1; i < group.length; i++) {
        let sKg = parseFloat(group[i].total_kg) || 0;
        let sRit = sKg <= 1700 ? 1 : Math.max(1, Math.round(sKg / 1500));
        sumOtherNom += (sRit * 50000);
    }

    let nomPrimary = Math.max(0, totalOngkirKonsumen - sumOtherNom);
    let ritPrimary = Math.max(1, Math.round(nomPrimary / 50000));
    return {
        nominal: nomPrimary,
        rit: ritPrimary,
        label: `Rp ${nf.format(nomPrimary)} (${ritPrimary} Rit)`
    };
}
window.getTripPendapatanOngkir = getTripPendapatanOngkir;

function renderArmadaLogViews() {
    let nf = new Intl.NumberFormat('id-ID');
    let filter = window._armadaActiveFilter || 'all';
    let summaryBox = document.getElementById('admin-bbm-summary');
    let tbodyExpenses = document.getElementById('admin-bbm-tbody');
    let tbodyTrips = document.getElementById('admin-armada-rute-tbody');

    let allExpenses = window._cacheArmadaData.expenses || [];
    let allTrips = window._cacheArmadaData.trips || [];

    // 0. Update Barometer Keseimbangan Pick-Up untuk armada pick-up pada periode aktif
    renderBarometerArmada(allTrips, window._cacheArmadaData.labelPeriode);

    // Helper match armada plat
    function matchArmada(targetArmada, itemArmada, relasi, keterangan) {
        if (targetArmada === 'all') return true;
        let str = `${itemArmada || ''} ${relasi || ''} ${keterangan || ''}`.toUpperCase();
        if (targetArmada === 'D 8749 UA' || targetArmada === 'Truk') {
            return str.includes('D 8749 UA') || str.includes('8749') || str.includes('TRUK');
        }
        if (targetArmada === 'D 8707 UE') {
            return str.includes('8707') || str.includes('8070');
        }
        if (targetArmada === 'D 8142 UK') {
            return str.includes('8142');
        }
        return str.includes(targetArmada.toUpperCase());
    }

    let filteredExpenses = allExpenses.filter(item => {
        return matchArmada(filter, item.armada, item.relasi, item.keterangan);
    });

    let filteredTrips = allTrips.filter(t => {
        // 1. Filter Armada
        if (filter !== 'all') {
            let arm = (t.armada || '').toUpperCase();
            if (filter === 'D 8749 UA' || filter === 'Truk') {
                if (!arm.includes('8749') && !arm.includes('TRUK')) return false;
            } else {
                if (!arm.includes(filter.toUpperCase())) return false;
            }
        }

        // 2. Filter Pencarian Tujuan (Autocomplete / Rekomendasi Ketik)
        if (window._armadaTujuanFilter) {
            let manifest = t.manifest_items || [];
            let relasiList = [...new Set(manifest.map(m => m.relasi).filter(Boolean))].join(' ').toLowerCase();
            let searchTarget = `${relasiList} ${t.catatan || ''}`.toLowerCase();
            if (!searchTarget.includes(window._armadaTujuanFilter)) return false;
        }

        return true;
    });

    // 1. KPI Aggregation & Data per Armada Tetap
    let expensesHilman = allExpenses.filter(i => matchArmada('D 8707 UE', i.armada, i.relasi, i.keterangan) || matchArmada('D 8070 UE', i.armada, i.relasi, i.keterangan));
    let expensesAdi = allExpenses.filter(i => matchArmada('D 8142 UK', i.armada, i.relasi, i.keterangan));
    let tripsHilman = allTrips.filter(t => (t.armada || '').toUpperCase().includes('D 8707 UE') || (t.armada || '').toUpperCase().includes('D 8070 UE'));
    let tripsAdi = allTrips.filter(t => (t.armada || '').toUpperCase().includes('D 8142 UK'));

    let biayaHilman = expensesHilman.reduce((sum, item) => sum + (parseFloat(item.nominal) || 0), 0);
    let biayaAdi = expensesAdi.reduce((sum, item) => sum + (parseFloat(item.nominal) || 0), 0);
    let lastNoteHilman = expensesHilman[0] || null;
    let lastNoteAdi = expensesAdi[0] || null;

    let ongkirRows = window._cacheArmadaData?.ongkirRows || [];
    let totalOngkir = 0;
    if (filter === 'all') {
        // Tagihan Ongkir Riil Konsumen yang diantar Armada Internal CBL (Sewa Luar / Supir Luar DIKECUALIKAN agar tidak mendistorsi KPI CBL)
        totalOngkir = (ongkirRows || []).filter(r => {
            let a = (r.armada || '').toLowerCase();
            let c = (r.catatan || '').toLowerCase();
            let isLuar = a.includes('sewa') || a.includes('luar') || a.includes('ekspedisi') || a.includes('doyok') || a.includes('yaya') || a.includes('uje') || c.includes('sewa luar');
            return !isLuar;
        }).reduce((sum, r) => sum + ((parseFloat(r.harga_satuan) || 0) * (parseFloat(r.qty) || 1)), 0);
    } else {
        let mFleet = getFleetReportMetrics(filter, allTrips, allExpenses, ongkirRows);
        totalOngkir = mFleet.pendapatanOngkir || 0;
    }

    let biayaPengantaran = 0;
    let biayaHppBahanBaku = 0;

    filteredExpenses.forEach(item => {
        let nom = parseFloat(item.nominal) || 0;
        let kat = (item.kategori || '').toLowerCase();
        let ket = (item.keterangan || '').toLowerCase();
        let text = `${kat} ${ket}`;

        let isAmbilPakan = kat.includes('ekspedisi') ||
            text.includes('ambil sjm') ||
            text.includes('ambil kf') ||
            text.includes('tebon') ||
            text.includes('sjm cimaung') ||
            text.includes('ambil kfzs');

        if (isAmbilPakan) {
            biayaHppBahanBaku += nom;
        } else {
            biayaPengantaran += nom;
        }
    });

    let marginLogistik = totalOngkir - biayaPengantaran;

    if (summaryBox) {
        let filterLabel = (filter === 'all') ? 'Semua Armada' : filter;
        let oilBoxHtml = '';
        if (typeof computeArmadaOilServiceStatusCBL === 'function' && typeof renderArmadaOilReminderCardHtmlCBL === 'function') {
            if (filter === 'all') {
                let armList = ['D 8707 UE', 'D 8142 UK', 'D 8749 UA'];
                oilBoxHtml = `
                    <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(230px, 1fr)); gap:10px; margin-bottom:15px;">
                        ${armList.map(code => renderArmadaOilReminderCardHtmlCBL(code, computeArmadaOilServiceStatusCBL(code, allExpenses), { compact: true })).join('')}
                    </div>
                `;
            } else {
                oilBoxHtml = renderArmadaOilReminderCardHtmlCBL(filter, computeArmadaOilServiceStatusCBL(filter, allExpenses), { compact: false });
            }
        }
        summaryBox.innerHTML = `
            ${oilBoxHtml}
            <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(220px, 1fr)); gap:10px; margin-bottom:15px;">
                <div style="background:#eff6ff; border:1px solid #bfdbfe; border-radius:10px; padding:12px;">
                    <span style="font-size:11px; color:#1e40af; font-weight:700;">Biaya Pengantaran (${filterLabel})</span>
                    <h3 style="margin:4px 0 0 0; font-size:18px; font-weight:800; color:#1d4ed8;">Rp ${nf.format(biayaPengantaran)}</h3>
                    <div style="font-size:10px; color:#64748b; margin-top:3px; line-height:1.35;">
                        BBM, Servis, Ban, Cuci ${biayaHppBahanBaku > 0 ? `<br><span style="color:#d97706; font-weight:600;">HPP Ambil Bahan Baku: Rp ${nf.format(biayaHppBahanBaku)}</span>` : ''}
                    </div>
                </div>
                <div style="background:#f0fdf4; border:1px solid #bbf7d0; border-radius:10px; padding:12px;">
                    <span style="font-size:11px; color:#15803d; font-weight:700;">Pendapatan Ongkir (${filterLabel})</span>
                    <h3 style="margin:4px 0 0 0; font-size:18px; font-weight:800; color:#16a34a;">Rp ${nf.format(totalOngkir)}</h3>
                    <div style="font-size:10px; color:#15803d; margin-top:3px;">Tagihan Ongkir Pengiriman</div>
                </div>
                <div style="background:${marginLogistik >= 0 ? '#f0fdf4' : '#fef2f2'}; border:1px solid ${marginLogistik >= 0 ? '#bbf7d0' : '#fecaca'}; border-radius:10px; padding:12px;">
                    <span style="font-size:11px; color:${marginLogistik >= 0 ? '#15803d' : '#991b1b'}; font-weight:700;">Margin Logistik (${filterLabel})</span>
                    <h3 style="margin:4px 0 0 0; font-size:18px; font-weight:800; color:${marginLogistik >= 0 ? '#15803d' : '#dc2626'};">
                        ${marginLogistik >= 0 ? '+' : ''}Rp ${nf.format(marginLogistik)}
                    </h3>
                    <div style="font-size:10px; color:${marginLogistik >= 0 ? '#15803d' : '#dc2626'}; margin-top:3px; font-weight:600;">
                        ${marginLogistik >= 0 ? 'Surplus Logistik' : 'Subsidi Ongkir CBL'}
                    </div>
                </div>
                <div style="background:#f5f3ff; border:1px solid #ddd6fe; border-radius:10px; padding:12px;">
                    <span style="font-size:11px; color:#6d28d9; font-weight:700;">Total Pengiriman (${filterLabel})</span>
                    <h3 style="margin:4px 0 0 0; font-size:18px; font-weight:800; color:#7c3aed;">${filteredTrips.length} Pengantaran</h3>
                    <div style="font-size:10px; color:#6d28d9; margin-top:3px;">Armada CBL (${window._cacheArmadaData.labelPeriode})</div>
                </div>
            </div>
        `;
    }

    // 2. Render Tabel Catatan Biaya & Servis
    if (tbodyExpenses) {
        if (filteredExpenses.length === 0) {
            tbodyExpenses.innerHTML = `<tr><td colspan="9" style="text-align:center; padding:25px; color:#94a3b8; font-style:italic;">Belum ada catatan operasional untuk filter ini.</td></tr>`;
        } else {
            tbodyExpenses.innerHTML = filteredExpenses.map(item => {
                let rawKet = (item.keterangan || '').trim();
                let ket = (rawKet && rawKet !== '-') ? rawKet : (item.kategori || '-');
                let odoMatch = rawKet.match(/Spido:\s*([0-9]+)\s*KM/i);
                let odoStr = odoMatch ? `${nf.format(odoMatch[1])} KM` : '-';

                // Deteksi armada & supir badge
                let rAndK = `${item.relasi || ''} ${item.keterangan || ''} ${item.armada || ''}`.toUpperCase();
                let armName = 'Armada';
                if (rAndK.includes('8707') || rAndK.includes('8070')) armName = 'D 8707 UE (Carry)';
                else if (rAndK.includes('8142')) armName = 'D 8142 UK (Grand Max)';
                else if (rAndK.includes('8749') || rAndK.includes('TRUK')) armName = 'D 8749 UA (Truk)';

                const BADGE_CFG = {
                    bbm: { bg: '#fef3c7', color: '#b45309', icon: 'local_gas_station', iconColor: '#d97706', fallback: 'BBM/Solar' },
                    ban: { bg: '#fee2e2', color: '#b91c1c', icon: 'tire_repair', iconColor: '#dc2626', fallback: 'Ban/Angin' },
                    servis: { bg: '#dbeafe', color: '#1e40af', icon: 'build', iconColor: '#2563eb', fallback: 'Servis/Oli' },
                    cuci: { bg: '#e0f2fe', color: '#0369a1', icon: 'local_car_wash', iconColor: '#0284c7', fallback: 'Cuci Mobil' },
                    tol: { bg: '#f3e8ff', color: '#7e22ce', icon: 'toll', iconColor: '#9333ea', fallback: 'Tol/Parkir' },
                    lainnya: { bg: '#eff6ff', color: '#1d4ed8', icon: 'receipt', iconColor: '#1d4ed8', fallback: 'Operasional' }
                };
                let expType = classifyArmadaExpense(item);
                let bCfg = BADGE_CFG[expType] || BADGE_CFG.lainnya;
                let katBadge = `<span style="background:${bCfg.bg}; color:${bCfg.color}; font-size:10px; font-weight:700; padding:2px 6px; border-radius:4px; display:inline-flex; align-items:center; gap:2px;"><span class="material-symbols-outlined" style="font-size:12px; color:${bCfg.iconColor};">${bCfg.icon}</span> ${item.kategori || bCfg.fallback}</span>`;

                let fotoLink = (item.bukti_url && item.bukti_url !== '-')
                    ? `<a href="${item.bukti_url}" target="_blank" style="background:#eff6ff; color:#2563eb; padding:4px 8px; border-radius:6px; font-weight:700; text-decoration:none; display:inline-flex; align-items:center; gap:3px;">
                         <span class="material-symbols-outlined" style="font-size:14px;">receipt</span> Bukti
                       </a>`
                    : `<span style="color:#94a3b8; font-size:10px;">-</span>`;

                return `
                    <tr style="border-bottom:1px solid #e2e8f0; font-size:11px;">
                        <td style="padding:10px 8px; font-weight:700; color:#1e293b;">${item.tanggal || '-'}</td>
                        <td style="padding:10px 8px; font-weight:800; color:#2563eb;">${armName}</td>
                        <td style="padding:10px 8px;">${katBadge}</td>
                        <td style="padding:10px 8px; color:#334155; max-width:220px;">${ket}</td>
                        <td style="padding:10px 8px; text-align:right; font-weight:700; color:#475569;">${odoStr}</td>
                        <td style="padding:10px 8px; text-align:right; font-weight:800; color:#15803d;">Rp ${nf.format(item.nominal)}</td>
                        <td style="padding:10px 8px; text-align:center;">
                            <span style="background:#f1f5f9; color:#475569; padding:2px 6px; border-radius:4px; font-weight:600;">${item.metode || 'Cash'}</span>
                        </td>
                        <td style="padding:10px 8px; color:#475569;">${item.petugas || '-'}</td>
                        <td style="padding:10px 8px; text-align:center;">${fotoLink}</td>
                    </tr>
                `;
            }).join('');
        }
    }

    // 3. Render Tabel Riwayat Perjalanan (Tracking Kemana Aja vs Ambil Mandiri)
    let unassignedList = window._cacheArmadaData?.unassignedOrders || [];
    if (window._armadaTujuanFilter) {
        unassignedList = unassignedList.filter(u => (u.relasi || '').toLowerCase().includes(window._armadaTujuanFilter));
    }

    let countAntarEl = document.getElementById('count-rute-antar');
    let countAmbilEl = document.getElementById('count-rute-ambil');
    if (countAntarEl) countAntarEl.innerText = filteredTrips.length;
    if (countAmbilEl) countAmbilEl.innerText = unassignedList.length;

    if (tbodyTrips) {
        if (window._ruteSubFilterMode === 'ambil') {
            // Tampilan Ambil Mandiri / Belum Diantar
            if (unassignedList.length === 0) {
                tbodyTrips.innerHTML = `<tr><td colspan="10" style="text-align:center; padding:25px; color:#94a3b8; font-style:italic;">Tidak ada orderan ambil mandiri / belum diantar pada periode ini.</td></tr>`;
            } else {
                tbodyTrips.innerHTML = unassignedList.map((ord, idx) => {
                    let armadaCell = ord.hasOngkir
                        ? `<span style="background:#fff7ed; color:#c2410c; padding:3px 8px; border-radius:6px; font-weight:800; border:1px solid #fed7aa; display:inline-flex; align-items:center; gap:4px;"><span class="material-symbols-outlined" style="font-size:13px;">pending</span> Belum Ditugaskan</span>`
                        : `<span style="color:#64748b; font-weight:600;">Diambil Konsumen</span>`;

                    let ongkirCell = ord.hasOngkir
                        ? `<span style="font-weight:800; color:#15803d; font-size:12px;">Rp ${nf.format(ord.ongkirNominal)}</span>`
                        : `<span style="color:#94a3b8; font-weight:600;">-</span>`;

                    let statusCell = ord.hasOngkir
                        ? `<span style="background:#fee2e2; color:#b91c1c; font-size:10px; font-weight:800; padding:2px 8px; border-radius:10px; border:1px solid #fecaca;">PERLU DIANTAR</span>`
                        : `<span style="background:#f1f5f9; color:#475569; font-size:10px; font-weight:700; padding:2px 8px; border-radius:10px; border:1px solid #e2e8f0;">AMBIL MANDIRI</span>`;

                    let buttonAction = ord.hasOngkir
                        ? `<button type="button" onclick="bukaModalTugaskanArmada(${idx})" style="background:#0f766e; color:white; border:none; padding:5px 10px; border-radius:6px; font-weight:700; font-size:11px; cursor:pointer; display:inline-flex; align-items:center; gap:4px; box-shadow:0 2px 4px rgba(15,118,110,0.2);">
                               <span class="material-symbols-outlined" style="font-size:15px;">local_shipping</span> Tugaskan Armada
                           </button>`
                        : `<button type="button" onclick="bukaModalTugaskanArmada(${idx})" style="background:#f8fafc; color:#475569; border:1px solid #cbd5e1; padding:4px 8px; border-radius:6px; font-weight:600; font-size:10.5px; cursor:pointer; display:inline-flex; align-items:center; gap:3px;">
                               <span class="material-symbols-outlined" style="font-size:13px;">local_shipping</span> Ubah Pengantaran
                           </button>`;

                    return `
                        <tr style="border-bottom:1px solid #e2e8f0; font-size:11px;">
                            <td style="padding:10px 8px; font-weight:700; color:#1e293b;">${ord.tanggal || '-'}</td>
                            <td style="padding:10px 8px; text-align:center; white-space:nowrap;">
                                <span style="background:${ord.hasOngkir ? '#eff6ff' : '#f1f5f9'}; color:${ord.hasOngkir ? '#1d4ed8' : '#64748b'}; font-size:10px; font-weight:700; padding:2px 6px; border-radius:6px; display:inline-block;">${ord.hasOngkir ? 'Antar' : 'Mandiri'}</span>
                            </td>
                            <td style="padding:10px 8px;">${armadaCell}</td>
                            <td style="padding:10px 8px; font-weight:800; color:#1e3a8a;">${ord.relasi}</td>
                            <td style="padding:10px 8px; color:#334155; font-size:10px; max-width:200px;">${ord.pakanText || '-'}</td>
                            <td style="padding:10px 8px; text-align:right; font-weight:800; color:#15803d;">${nf.format(ord.totalKg)} Kg</td>
                            <td style="padding:10px 8px; text-align:right;">${ongkirCell}</td>
                            <td style="padding:10px 8px; color:#64748b; font-size:10px; max-width:140px;">${ord.catatan || '-'}</td>
                            <td style="padding:10px 8px; text-align:right; font-weight:700; color:#94a3b8;">-</td>
                            <td style="padding:10px 8px; text-align:center;">${statusCell}</td>
                            <td style="padding:10px 8px; text-align:center; white-space:nowrap;">${buttonAction}</td>
                        </tr>
                    `;
                }).join('');
            }
        } else {
            // Tampilan Pengantaran Armada CBL
            if (filteredTrips.length === 0) {
                tbodyTrips.innerHTML = `<tr><td colspan="10" style="text-align:center; padding:25px; color:#94a3b8; font-style:italic;">Belum ada riwayat pengantaran untuk armada ini.</td></tr>`;
            } else {
                let users = window.tripState.cachedUsers || [];
                let userMap = {};
                users.forEach(u => { userMap[u.id] = u.nama; });

                let supaPinHeader = (typeof currentLoggedPin !== 'undefined' && currentLoggedPin) ? currentLoggedPin : (localStorage.getItem('cbl_user_pin') || '1234');

                // Hitung nomor urutan rit otomatis kronologis per armada per tanggal
                let tripRitAutoMap = {};
                let tripGroups = {};

                allTrips.forEach(tr => {
                    let armStd = tr.armada || 'D 8707 UE';
                    let a = armStd.toUpperCase();
                    if (a.includes('8707') || a.includes('8070')) armStd = 'D 8707 UE';
                    else if (a.includes('8142')) armStd = 'D 8142 UK';
                    else if (a.includes('8749') || a.includes('TRUK')) armStd = 'D 8749 UA';

                    let key = `${tr.tanggal || ''}_${armStd}`;
                    if (!tripGroups[key]) tripGroups[key] = [];
                    tripGroups[key].push(tr);
                });

                Object.keys(tripGroups).forEach(key => {
                    tripGroups[key].sort((a, b) => {
                        let tA = a.waktu_berangkat || a.created_at || a.id || 0;
                        let tB = b.waktu_berangkat || b.created_at || b.id || 0;
                        return tA > tB ? 1 : (tA < tB ? -1 : 0);
                    });
                    tripGroups[key].forEach((tr, idx) => {
                        let expected = idx + 1;
                        tripRitAutoMap[tr.id] = expected;
                        if (tr.urutan_rit !== expected) {
                            fetch(`${SUPA_URL}/rest/v1/trip_pengiriman?id=eq.${tr.id}`, {
                                method: 'PATCH',
                                headers: {
                                    'apikey': SUPA_ANON_KEY,
                                    'Authorization': `Bearer ${SUPA_ANON_KEY}`,
                                    'Content-Type': 'application/json',
                                    'x-pin-karyawan': supaPinHeader
                                },
                                body: JSON.stringify({ urutan_rit: expected })
                            }).catch(() => { });
                            tr.urutan_rit = expected;
                        }
                    });
                });
                window._tripRitAutoMap = tripRitAutoMap;

                tbodyTrips.innerHTML = filteredTrips.map(tr => {
                    let waktuStr = tr.waktu_berangkat
                        ? new Date(tr.waktu_berangkat).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })
                        : '-';
                    let tglDisplay = `${tr.tanggal} (${waktuStr})`;

                    let manifest = tr.manifest_items || [];
                    let relasiList = [...new Set(manifest.map(m => m.relasi).filter(Boolean))].join(', ') || tr.catatan || 'Konsumen';
                    let pakanList = manifest.map(m => `${m.pakan} (${m.qty} Kg)`).join(', ') || '-';

                    // Tambahkan Maps button jika kandang terdaftar di master_relasi
                    let firstRelasi = manifest[0]?.relasi || tr.catatan;
                    let rData = firstRelasi ? (window.tripState.cachedRelasiMap[firstRelasi] || {}) : {};
                    let rLat = rData.lat ? parseFloat(rData.lat) : null;
                    let rLng = rData.lng ? parseFloat(rData.lng) : null;
                    let mapsBtn = (rLat && rLng)
                        ? `<a href="https://www.google.com/maps/dir/?api=1&origin=${LAT_GUDANG_CBL},${LNG_GUDANG_CBL}&destination=${rLat},${rLng}" target="_blank" title="Cek rute di Google Maps" style="display:inline-flex; align-items:center; gap:2px; font-size:10px; font-weight:700; color:#1d4ed8; background:#eff6ff; padding:2px 6px; border-radius:4px; text-decoration:none; margin-left:4px; border:1px solid #bfdbfe;">
                             <span class="material-symbols-outlined" style="font-size:12px; color:#2563eb;">map</span> Maps
                           </a>`
                        : '';

                    let isSewaLuar = (tr.armada || '').toLowerCase().includes('sewa') || (tr.armada || '').toLowerCase().includes('luar') || (tr.armada || '').toLowerCase().includes('doyok') || (tr.armada || '').toLowerCase().includes('uje');
                    let kruIdsFlex = getTripKruIds(tr);
                    let metaTrip = getTripMetaInfo(tr);
                    let kruStr = '';
                    if (kruIdsFlex.length > 0) {
                        kruStr = `<b>${kruIdsFlex.map(id => userMap[id] || `Kru #${id}`).join(', ')}</b>`;
                        if (metaTrip.kruSetBy) kruStr += `<div style="font-size:9.5px; color:#64748b;">Oleh: ${metaTrip.kruSetBy}</div>`;
                    } else if (isSewaLuar) {
                        kruStr = `<b>Supir Sewa</b>`;
                    } else if (tr.status_trip === 'MENUNGGU_KRU') {
                        kruStr = `<span style="color:#d97706; font-weight:700;">Menunggu Pilih Kru</span>`;
                    } else {
                        let sopirNama = userMap[tr.sopir_user_id] || 'Supir';
                        kruStr = `<b>${sopirNama}</b>`;
                    }

                    let stTripVal = tr.status_trip || 'SELESAI';
                    let stTripStyle = stTripVal === 'SELESAI'
                        ? 'background:#dcfce7; color:#15803d;'
                        : (stTripVal === 'BERANGKAT'
                            ? 'background:#dbeafe; color:#1d4ed8;'
                            : 'background:#fef3c7; color:#b45309;');

                    let armLabel = tr.armada || '-';
                    if (armLabel.includes('D 8707 UE') || armLabel.includes('D 8070 UE')) armLabel = 'D 8707 UE (Carry)';
                    else if (armLabel.includes('D 8142 UK')) armLabel = 'D 8142 UK (Grand Max)';
                    else if (armLabel.includes('D 8749 UA') || armLabel.includes('8749') || armLabel.includes('Truk')) armLabel = 'D 8749 UA (Truk)';
                    else if (isSewaLuar) {
                        armLabel = `<span style="background:#f1f5f9; color:#334155; padding:2px 6px; border-radius:4px; font-weight:800; border:1px solid #cbd5e1; display:inline-flex; align-items:center; gap:3px;"><span class="material-symbols-outlined" style="font-size:12px;">local_shipping</span>${armLabel}</span>`;
                    }

                    let autoRit = tripRitAutoMap[tr.id] || tr.urutan_rit || 1;
                    let tripTitikVal = (typeof getTripJumlahTitik === 'function') ? getTripJumlahTitik(tr) : (parseInt(tr.jumlah_titik) || 1);
                    let titikBadge = (tripTitikVal > 1)
                        ? `<div style="margin-top:2px;"><span style="background:#fef3c7; color:#92400e; font-size:9.5px; font-weight:700; padding:1px 5px; border-radius:4px;">${tripTitikVal} Titik Drop</span></div>`
                        : '';

                    let pInfo = getTripPendapatanOngkir(tr, allTrips, ongkirRows);

                    return `
                        <tr style="border-bottom:1px solid #e2e8f0; font-size:11px;">
                            <td style="padding:10px 8px; font-weight:700; color:#1e293b;">${tglDisplay}</td>
                            <td style="padding:10px 8px; text-align:center; white-space:nowrap;">
                                <span style="background:#e0f2fe; color:#0369a1; font-size:11px; font-weight:800; padding:3px 8px; border-radius:10px; display:inline-block;">Rit ${autoRit}</span>
                                ${titikBadge}
                            </td>
                            <td style="padding:10px 8px; font-weight:800; color:#0f766e;">${armLabel}</td>
                            <td style="padding:10px 8px; font-weight:700; color:#1e3a8a;">${relasiList} ${mapsBtn}</td>
                            <td style="padding:10px 8px; color:#334155; font-size:10px; max-width:200px;">${pakanList}</td>
                            <td style="padding:10px 8px; text-align:right; font-weight:800; color:#15803d;">${nf.format(tr.total_kg || 0)} Kg</td>
                            <td style="padding:10px 8px; text-align:right; font-weight:800; color:#16a34a; white-space:nowrap;">
                                ${isSewaLuar ? `
                                    <span style="color:#64748b; font-weight:700;">Rp 0</span>
                                    <div style="font-size:9.5px; color:#94a3b8; font-weight:700;">Sewa Luar (Net 0)</div>
                                ` : `
                                    Rp ${nf.format(pInfo.nominal || 0)}
                                    <div style="font-size:9.5px; color:#15803d; font-weight:700;">${pInfo.rit} Rit</div>
                                `}
                            </td>
                            <td style="padding:10px 8px; color:#334155;">${kruStr}</td>
                            <td style="padding:10px 8px; text-align:right; font-weight:700; color:#475569;">${tr.jarak_tempuh_km || 0} Km</td>
                            <td style="padding:10px 8px; text-align:center;">
                                <span style="${stTripStyle} font-size:10px; font-weight:700; padding:2px 6px; border-radius:10px;">${stTripVal}</span>
                            </td>
                            <td style="padding:10px 8px; text-align:center; white-space:nowrap;">
                                <button type="button" onclick="bukaModalKelolaTripAdmin(${tr.id})" style="background:#eff6ff; color:#1d4ed8; border:1px solid #bfdbfe; padding:4px 8px; border-radius:6px; font-weight:700; font-size:11px; cursor:pointer; display:inline-flex; align-items:center; gap:3px;">
                                    <span class="material-symbols-outlined" style="font-size:13px;">tune</span> Kelola
                                </button>
                            </td>
                        </tr>
                    `;
                }).join('');
            }
        }
    }

    // Sinkronkan data Rapor Kinerja & Biaya Armada CBL jika tampilan aktif
    if (typeof renderRaporArmadaView === 'function') {
        renderRaporArmadaView();
    }
}

// ====================================================================
// MODAL KELOLA TRIP PENGIRIMAN, PECAH MUATAN & GABUNG RIT OLEH ADMIN
// ====================================================================

function bukaModalKelolaTripAdmin(tripId) {
    let modal = document.getElementById('modal-kelola-trip-admin');
    if (!modal) return;

    let trips = window._cacheArmadaData?.trips || window.tripState?.cachedTrips || [];
    let tr = trips.find(t => t.id == tripId);
    if (!tr) {
        alert("Data trip tidak ditemukan.");
        return;
    }

    let nf = new Intl.NumberFormat('id-ID');
    let elId = document.getElementById('kelola-trip-id');
    let elTgl = document.getElementById('kelola-trip-tgl');
    let elArm = document.getElementById('kelola-trip-armada');
    let elTuj = document.getElementById('kelola-trip-tujuan');
    let elKg = document.getElementById('kelola-trip-kg');

    if (elId) elId.value = tr.id;
    if (elTgl) elTgl.innerText = tr.tanggal || '-';

    let armLabel = tr.armada || '-';
    if (armLabel.includes('8707') || armLabel.includes('8070')) armLabel = 'D 8707 UE (Carry)';
    else if (armLabel.includes('8142')) armLabel = 'D 8142 UK (Grand Max)';
    else if (armLabel.includes('8749') || armLabel.includes('Truk')) armLabel = 'D 8749 UA (Truk)';
    if (elArm) elArm.innerText = armLabel;

    let manifest = tr.manifest_items || [];
    let relasiList = [...new Set(manifest.map(m => m.relasi).filter(Boolean))].join(', ') || tr.catatan || 'Konsumen';
    if (elTuj) elTuj.innerText = relasiList;
    let curKgVal = parseFloat(tr.total_kg) || 0;
    if (elKg) elKg.innerText = `${nf.format(curKgVal)} Kg`;

    // Saran split otomatis & sinkronisasi input sisa Kg dan split Kg
    let sisaInput = document.getElementById('kelola-trip-input-sisa-kg');
    let splitInput = document.getElementById('kelola-trip-input-split-kg');
    let splitSel = document.getElementById('kelola-trip-select-split-armada');
    if (splitInput) {
        let isTruk = (tr.armada || '').includes('8749') || (tr.armada || '').includes('Truk');
        let defaultSplit = (isTruk && curKgVal > 7500)
            ? (curKgVal - 7500)
            : (!isTruk && curKgVal > 1500 ? (curKgVal - 1500) : '');

        if (defaultSplit && defaultSplit > 0 && defaultSplit < curKgVal) {
            splitInput.value = defaultSplit;
            if (sisaInput) sisaInput.value = curKgVal - defaultSplit;
        } else {
            splitInput.value = '';
            if (sisaInput) sisaInput.value = curKgVal;
        }

        if (splitSel) {
            if (isTruk) {
                splitSel.value = 'D 8707 UE';
            } else if ((tr.armada || '').includes('8707') || (tr.armada || '').includes('8070')) {
                splitSel.value = 'D 8142 UK';
            } else {
                splitSel.value = 'D 8707 UE';
            }
        }
    }

    // Reset dan aktifkan highlight button armada
    document.querySelectorAll('.btn-kelola-armada').forEach(b => {
        b.style.borderColor = '#cbd5e1';
        b.style.background = '#ffffff';
    });
    let curArm = tr.armada || '';
    if (curArm.includes('8707') || curArm.includes('8070')) {
        let b = document.getElementById('btn-kelola-arm-8707');
        if (b) { b.style.borderColor = '#2563eb'; b.style.background = '#eff6ff'; }
    } else if (curArm.includes('8142')) {
        let b = document.getElementById('btn-kelola-arm-8142');
        if (b) { b.style.borderColor = '#ea580c'; b.style.background = '#fff7ed'; }
    } else if (curArm.includes('8749') || curArm.includes('Truk')) {
        let b = document.getElementById('btn-kelola-arm-8749');
        if (b) { b.style.borderColor = '#0f766e'; b.style.background = '#f0fdfa'; }
    }

    // Populate dropdown target gabung trip pada tanggal yang sama
    let selTarget = document.getElementById('kelola-trip-select-target');
    let autoRitMap = window._tripRitAutoMap || {};
    if (selTarget) {
        selTarget.innerHTML = `<option value="">-- Pilih Trip Utama Tujuan Gabung --</option>`;
        let otherTrips = trips.filter(t => t.id != tr.id && t.tanggal === tr.tanggal);
        if (otherTrips.length === 0) {
            selTarget.innerHTML += `<option value="" disabled>(Tidak ada trip lain pada tanggal ${tr.tanggal})</option>`;
        } else {
            otherTrips.forEach(ot => {
                let otManifest = ot.manifest_items || [];
                let otRelasi = [...new Set(otManifest.map(m => m.relasi).filter(Boolean))].join(', ') || ot.catatan || 'Trip';
                let otArm = ot.armada || '';
                if (otArm.includes('8707')) otArm = 'D 8707 UE';
                else if (otArm.includes('8142')) otArm = 'D 8142 UK';
                else if (otArm.includes('8749')) otArm = 'D 8749 UA';
                let otRit = autoRitMap[ot.id] || ot.urutan_rit || 1;
                selTarget.innerHTML += `<option value="${ot.id}">[Rit ${otRit}] ${otArm} - ${otRelasi} (${nf.format(ot.total_kg || 0)} Kg)</option>`;
            });
        }
    }

    // Populate urutan rit, titik drop, rit fisik, dan beban muatan (kg)
    let elUrutan = document.getElementById('kelola-trip-urutan-rit');
    let elTitik = document.getElementById('kelola-trip-titik-drop');
    let elRitFisik = document.getElementById('kelola-trip-jumlah-rit');
    let elInputKg = document.getElementById('kelola-trip-input-kg');
    let curAutoRit = autoRitMap[tr.id] || tr.urutan_rit || 1;
    if (elUrutan) elUrutan.value = tr.urutan_rit || curAutoRit;
    if (elTitik) elTitik.value = (typeof getTripJumlahTitik === 'function') ? getTripJumlahTitik(tr) : (tr.jumlah_titik || 1);
    if (elRitFisik) elRitFisik.value = tr.jumlah_rit || '';
    if (elInputKg) elInputKg.value = curKgVal || '';

    // Setup tombol auto-pecah kapasitas sesuai armada
    let btnAutoPecah = document.getElementById('btn-auto-pecah-kapasitas');
    if (btnAutoPecah) {
        let isTruk = (tr.armada || '').includes('8749') || (tr.armada || '').includes('Truk');
        let maxCap = isTruk ? 7500 : 1500;
        let labelCap = isTruk ? 'Truk (7.500 Kg / Rit)' : 'Pick-up (1.500 Kg / Rit)';
        btnAutoPecah.innerHTML = `<span class="material-symbols-outlined" style="font-size:15px;">splitscreen</span> ⚡ Pecah Otomatis Sesuai Kapasitas ${labelCap}`;
        btnAutoPecah.style.display = (curKgVal > maxCap) ? 'flex' : 'none';
    }

    modal.classList.remove('hidden');
    modal.style.display = 'flex';
}

function tutupModalKelolaTripAdmin() {
    let modal = document.getElementById('modal-kelola-trip-admin');
    if (modal) {
        modal.classList.add('hidden');
        modal.style.display = 'none';
    }
}

function bukaModalTugaskanArmada(idx) {
    let unassignedList = window._cacheArmadaData?.unassignedOrders || [];
    if (window._armadaTujuanFilter) {
        unassignedList = unassignedList.filter(u => (u.relasi || '').toLowerCase().includes(window._armadaTujuanFilter));
    }
    let order = unassignedList[idx];
    if (!order) return;

    window._selectedOrderToAssign = order;
    let modal = document.getElementById('modal-tambah-trip-manual');
    if (!modal) return;

    let nf = new Intl.NumberFormat('id-ID');
    let tglEl = document.getElementById('tugaskan-tgl-display');
    let relEl = document.getElementById('tugaskan-relasi-display');
    let kgEl = document.getElementById('tugaskan-kg-display');
    let pknEl = document.getElementById('tugaskan-pakan-display');

    if (tglEl) tglEl.innerText = order.tanggal || '-';
    if (relEl) relEl.innerText = order.relasi || '-';
    if (kgEl) kgEl.innerText = `${nf.format(order.totalKg || 0)} Kg`;
    if (pknEl) pknEl.innerText = order.pakanText || '-';

    modal.classList.remove('hidden');
    modal.style.display = 'flex';
}
window.bukaModalTugaskanArmada = bukaModalTugaskanArmada;

// Resequence kolom urutan_rit di database Supabase agar berurutan 1, 2, 3... tanpa lompatan
async function resequenceTripsForDateAndArmada(tanggal, armada) {
    if (!tanggal || !armada) return;
    try {
        let res = await fetch(`${SUPA_URL}/rest/v1/trip_pengiriman?tanggal=eq.${tanggal}&armada=eq.${encodeURIComponent(armada)}&order=id.asc`, {
            headers: { 'apikey': SUPA_ANON_KEY, 'Authorization': `Bearer ${SUPA_ANON_KEY}` }
        });
        if (!res.ok) return;
        let trips = await res.json();
        if (!Array.isArray(trips) || trips.length === 0) return;

        for (let idx = 0; idx < trips.length; idx++) {
            let tr = trips[idx];
            let expectedRit = idx + 1;
            let patchObj = {};
            if (tr.urutan_rit !== expectedRit) {
                patchObj.urutan_rit = expectedRit;
            }
            if (tr.catatan && /Rit\s*\d+/i.test(tr.catatan)) {
                let updatedCat = tr.catatan.replace(/Rit\s*\d+/gi, `Rit ${expectedRit}`);
                if (updatedCat !== tr.catatan) {
                    patchObj.catatan = updatedCat;
                }
            }
            if (Object.keys(patchObj).length > 0) {
                await fetch(`${SUPA_URL}/rest/v1/trip_pengiriman?id=eq.${tr.id}`, {
                    method: 'PATCH',
                    headers: {
                        'apikey': SUPA_ANON_KEY,
                        'Authorization': `Bearer ${SUPA_ANON_KEY}`,
                        'Content-Type': 'application/json',
                        'x-pin-karyawan': (typeof currentLoggedPin !== 'undefined' && currentLoggedPin) ? currentLoggedPin : '1234'
                    },
                    body: JSON.stringify(patchObj)
                });
            }
        }
    } catch (eSeq) {
        console.warn("Gagal resequence trip urutan_rit:", eSeq);
    }
}
window.resequenceTripsForDateAndArmada = resequenceTripsForDateAndArmada;

window._pendingOverloadAssign = null;

function bukaModalPilihanRitOverload(targetArmada, totalKg, source = 'admin_tugaskan') {
    window._pendingOverloadAssign = { targetArmada, totalKg, source };
    let modal = document.getElementById('modal-pilihan-rit-overload');
    let sub = document.getElementById('pilihan-rit-subtitle');
    let nf = new Intl.NumberFormat('id-ID');
    let overKg = totalKg - 1500;
    if (sub) {
        sub.innerText = `Muatan: ${nf.format(totalKg)} Kg (Overload +${nf.format(overKg)} Kg)`;
    }
    if (modal) {
        modal.classList.remove('hidden');
        modal.style.display = 'flex';
    }
}
window.bukaModalPilihanRitOverload = bukaModalPilihanRitOverload;

function tutupModalPilihanRitOverload() {
    let modal = document.getElementById('modal-pilihan-rit-overload');
    if (modal) {
        modal.classList.add('hidden');
        modal.style.display = 'none';
    }
    window._pendingOverloadAssign = null;
}
window.tutupModalPilihanRitOverload = tutupModalPilihanRitOverload;

async function konfirmasiRitOverload(ritCount) {
    let pending = window._pendingOverloadAssign;
    tutupModalPilihanRitOverload();
    if (pending) {
        if (pending.source === 'form_input') {
            if (typeof window.prosesOngkirArmada === 'function') {
                window.prosesOngkirArmada(pending.targetArmada, ritCount);
            }
        } else if (pending.targetArmada) {
            await eksekusiTugaskanArmadaCepat(pending.targetArmada, ritCount);
        }
    }
}
window.konfirmasiRitOverload = konfirmasiRitOverload;

// Helper robust: Update baris transaksi_pakan dengan fallback multi-PIN (termasuk Admin Pusat 1234)
// Menggunakan patch individual id=eq.{id} agar kompatibel penuh dengan Supabase RLS & PostgREST
async function patchTransaksiPakanRows(txIds, tanggal, relasi, patchData) {
    let pinList = [
        window.currentLoggedPin,
        localStorage.getItem('cbl_user_pin'),
        (typeof currentLoggedPin !== 'undefined' && currentLoggedPin ? currentLoggedPin : null),
        '1234'
    ].filter(Boolean);
    pinList = [...new Set(pinList)];
    if (!pinList.includes('1234')) pinList.push('1234');

    let totalUpdated = 0;
    let lastError = null;

    for (let pin of pinList) {
        try {
            let successInThisPass = 0;
            // 1. Update spesifik per ID baris (id=eq.${id})
            if (Array.isArray(txIds) && txIds.length > 0) {
                let promises = txIds.map(async id => {
                    let res = await fetch(`${SUPA_URL}/rest/v1/transaksi_pakan?id=eq.${id}`, {
                        method: 'PATCH',
                        headers: {
                            'apikey': SUPA_ANON_KEY,
                            'Authorization': `Bearer ${SUPA_ANON_KEY}`,
                            'Content-Type': 'application/json',
                            'Prefer': 'return=representation',
                            'x-pin-karyawan': pin
                        },
                        body: JSON.stringify(patchData)
                    });
                    if (res.ok) {
                        let rows = await res.json().catch(() => []);
                        return Array.isArray(rows) ? rows.length : 1;
                    } else {
                        let errText = await res.text().catch(() => '');
                        console.warn(`PATCH row ${id} dengan PIN ${pin} ditolak:`, errText);
                        return 0;
                    }
                });
                let counts = await Promise.all(promises);
                successInThisPass = counts.reduce((a, b) => a + b, 0);
            }

            // 2. Fallback sinkronisasi: update via tanggal & relasi untuk pakan (non-ongkir)
            if (tanggal && relasi) {
                let resRel = await fetch(`${SUPA_URL}/rest/v1/transaksi_pakan?tanggal=eq.${tanggal}&relasi=eq.${encodeURIComponent(relasi)}&pakan=neq.Ongkir Pengiriman`, {
                    method: 'PATCH',
                    headers: {
                        'apikey': SUPA_ANON_KEY,
                        'Authorization': `Bearer ${SUPA_ANON_KEY}`,
                        'Content-Type': 'application/json',
                        'Prefer': 'return=representation',
                        'x-pin-karyawan': pin
                    },
                    body: JSON.stringify(patchData)
                });
                if (resRel.ok) {
                    let rRows = await resRel.json().catch(() => []);
                    if (Array.isArray(rRows) && rRows.length > 0) {
                        successInThisPass = Math.max(successInThisPass, rRows.length);
                    }
                }
            }

            if (successInThisPass > 0) {
                totalUpdated = successInThisPass;
                return { success: true, count: totalUpdated, pinUsed: pin };
            }
        } catch (err) {
            lastError = err;
        }
    }

    if (lastError && totalUpdated === 0) {
        console.warn("Gagal update transaksi_pakan:", lastError);
    }
    return { success: totalUpdated > 0, count: totalUpdated };
}

function stripArmadaTagsCatatan(catStr) {
    return String(catStr || '').replace(/\[AMBIL SENDIRI.*?\]|\[KIRIM.*?\]|\[MULTI-ARMADA:.*?\]/gi, '').trim();
}

// Helper robust: Update baris Ongkir Pengiriman di transaksi_pakan
async function patchOngkirRow(ongkirRowId, tanggal, relasi, patchData) {
    let pinList = [
        window.currentLoggedPin,
        localStorage.getItem('cbl_user_pin'),
        (typeof currentLoggedPin !== 'undefined' && currentLoggedPin ? currentLoggedPin : null),
        '1234'
    ].filter(Boolean);
    pinList = [...new Set(pinList)];
    if (!pinList.includes('1234')) pinList.push('1234');

    for (let pin of pinList) {
        try {
            if (ongkirRowId) {
                let res = await fetch(`${SUPA_URL}/rest/v1/transaksi_pakan?id=eq.${ongkirRowId}`, {
                    method: 'PATCH',
                    headers: {
                        'apikey': SUPA_ANON_KEY,
                        'Authorization': `Bearer ${SUPA_ANON_KEY}`,
                        'Content-Type': 'application/json',
                        'Prefer': 'return=representation',
                        'x-pin-karyawan': pin
                    },
                    body: JSON.stringify(patchData)
                });
                if (res.ok) {
                    let r = await res.json().catch(() => []);
                    if (Array.isArray(r) && r.length > 0) return true;
                }
            }
            if (tanggal && relasi) {
                let res = await fetch(`${SUPA_URL}/rest/v1/transaksi_pakan?pakan=eq.Ongkir Pengiriman&tanggal=eq.${tanggal}&relasi=eq.${encodeURIComponent(relasi)}`, {
                    method: 'PATCH',
                    headers: {
                        'apikey': SUPA_ANON_KEY,
                        'Authorization': `Bearer ${SUPA_ANON_KEY}`,
                        'Content-Type': 'application/json',
                        'Prefer': 'return=representation',
                        'x-pin-karyawan': pin
                    },
                    body: JSON.stringify(patchData)
                });
                if (res.ok) {
                    let r = await res.json().catch(() => []);
                    if (Array.isArray(r) && r.length > 0) return true;
                }
            }
        } catch (e) { }
    }
    return false;
}

// 1-Klik Cepat Tugaskan Armada untuk Orderan yang Belum Diantar
async function eksekusiTugaskanArmadaCepat(targetArmada, forceRitCount = null) {
    let order = window._selectedOrderToAssign;
    if (!order) {
        alert("Pilih pesanan terlebih dahulu!");
        return;
    }

    let isTruk = targetArmada.includes('8749') || targetArmada.toLowerCase().includes('truk');
    let totalKg = order.totalKg || 0;

    // ⚡ TOLERANSI OVERLOAD PICK-UP (1.501 - 1.700 Kg):
    // Jika muatan lebih dari 1.500 Kg tapi masih dalam toleransi overload (<= 1.700 Kg),
    // munculkan pop-up pilihan 1 Rit atau 2 Rit!
    if (!isTruk && totalKg > 1500 && totalKg <= 1700 && forceRitCount === null) {
        bukaModalPilihanRitOverload(targetArmada, totalKg);
        return;
    }

    let isMutasiOrder = isNamaRelasiMutasiInternal(order.relasi, order.catatan || '', order.status || '');
    let initialStatusTugaskan = isMutasiOrder ? 'SELESAI' : 'MENUNGGU_KRU';
    let doGroupId = `DO_${order.tanggal}_${order.cabang || 'PM'}_${String(order.relasi || 'umum').trim().toLowerCase().replace(/[^a-z0-9]+/g, '_')}_${Date.now()}`;

    let maxCap = 1500;
    let totalChunks = 1;
    let qtyOngkir = 1;

    if (isTruk) {
        totalChunks = 1;
        qtyOngkir = 1;
    } else if (forceRitCount === 1) {
        // Pilihan 1 Rit: muatan diantar sekali jalan / 1 Rit
        totalChunks = 1;
        qtyOngkir = 1;
    } else if (forceRitCount === 2) {
        // Pilihan 2 Rit: diantar 2 kali jalan / 2 Rit
        totalChunks = 2;
        qtyOngkir = 2;
    } else if (totalKg > 1700) {
        // Di atas toleransi overload (> 1.700 Kg): langsung auto-split per 1.500 Kg
        totalChunks = Math.max(1, Math.ceil(totalKg / maxCap));
        qtyOngkir = totalChunks;
    } else {
        totalChunks = 1;
        qtyOngkir = 1;
    }

    // Hitung urutan rit hari ini secara dinamis
    let nextRit = 1;
    try {
        let resCount = await fetch(`${SUPA_URL}/rest/v1/trip_pengiriman?tanggal=eq.${order.tanggal}&armada=eq.${encodeURIComponent(targetArmada)}&select=id`, {
            headers: { 'apikey': SUPA_ANON_KEY, 'Authorization': `Bearer ${SUPA_ANON_KEY}` }
        });
        if (resCount.ok) {
            let tripsHariIni = await resCount.json();
            nextRit = (Array.isArray(tripsHariIni) ? tripsHariIni.length : 0) + 1;
        }
    } catch (eC) { }

    let primaryTripId = null;
    let supaPin = window.currentLoggedPin || localStorage.getItem('cbl_user_pin') || (typeof currentLoggedPin !== 'undefined' && currentLoggedPin ? currentLoggedPin : '') || '1234';

    try {
        for (let i = 0; i < totalChunks; i++) {
            let chunkKg = isTruk ? totalKg : (totalChunks === 1 ? totalKg : ((i === totalChunks - 1) ? (totalKg - (i * maxCap)) : maxCap));
            let ritNum = nextRit + i;
            let catatanTrip = totalChunks > 1
                ? `${targetArmada} (Rit ${ritNum}) - ${order.relasi} (${chunkKg} Kg)`
                : `${targetArmada} (Rit ${ritNum}) - ${order.relasi}`;

            let baseManifest = Array.isArray(order.manifestItems) && order.manifestItems.length > 0
                ? order.manifestItems.map(m => ({ ...m, cabang: order.cabang || 'PM', _do_group_id: doGroupId, _is_mutasi: isMutasiOrder }))
                : [{ relasi: order.relasi, pakan: order.pakanText || 'Pakan', qty: chunkKg, cabang: order.cabang || 'PM', _do_group_id: doGroupId, _is_mutasi: isMutasiOrder }];

            let tripPayload = {
                tanggal: order.tanggal,
                cabang: order.cabang || 'PM',
                armada: targetArmada,
                sopir_user_id: null,
                urutan_rit: ritNum,
                total_kg: chunkKg,
                jarak_tempuh_km: 0,
                status_trip: initialStatusTugaskan,
                catatan: catatanTrip,
                manifest_items: baseManifest
            };

            let res = await fetch(`${SUPA_URL}/rest/v1/trip_pengiriman`, {
                method: 'POST',
                headers: {
                    'apikey': SUPA_ANON_KEY,
                    'Authorization': `Bearer ${SUPA_ANON_KEY}`,
                    'Content-Type': 'application/json',
                    'Prefer': 'return=representation',
                    'x-pin-karyawan': supaPin
                },
                body: JSON.stringify(tripPayload)
            });

            if (!res.ok && supaPin !== '1234') {
                // Fallback ke master PIN 1234 jika user pin ditolak
                res = await fetch(`${SUPA_URL}/rest/v1/trip_pengiriman`, {
                    method: 'POST',
                    headers: {
                        'apikey': SUPA_ANON_KEY,
                        'Authorization': `Bearer ${SUPA_ANON_KEY}`,
                        'Content-Type': 'application/json',
                        'Prefer': 'return=representation',
                        'x-pin-karyawan': '1234'
                    },
                    body: JSON.stringify(tripPayload)
                });
            }

            if (res.ok) {
                let created = await res.json();
                if (created?.[0]?.id) {
                    if (i === 0) primaryTripId = created[0].id;
                    if (isTruk) {
                        await syncSolarTrukToCashflow(created[0].id, targetArmada, order.tanggal, 1, order.relasi);
                    }
                }
            } else {
                let errBody = await res.text();
                console.error("Gagal tugaskan armada:", res.status, errBody);
                throw new Error(`Gagal membuat trip pengantaran rit ke-${ritNum}: ${errBody}`);
            }
        }

        // 1a: UPDATE KOLOM ARMADA & TRIP_ID DI transaksi_pakan SECARA REAL-TIME!
        if (primaryTripId) {
            let cleanCatatan = stripArmadaTagsCatatan(order.catatan);

            let pakanPatchRes = await patchTransaksiPakanRows(order.txIds, order.tanggal, order.relasi, {
                trip_id: primaryTripId,
                armada: targetArmada,
                catatan: cleanCatatan
            });

            if (!pakanPatchRes.success) {
                console.warn("⚠️ Peringatan: patchTransaksiPakanRows tidak ada baris yang berubah, namun trip tetap tersimpan.");
            }

            // Juga update baris Ongkir Pengiriman (termasuk info armada di catatan ongkir saja)
            let patchOngkirObj = {
                trip_id: primaryTripId,
                armada: targetArmada,
                qty: qtyOngkir,
                catatan: `[KIRIM ${targetArmada}]`
            };
            await patchOngkirRow(order.ongkirRowId, order.tanggal, order.relasi, patchOngkirObj);

            // Bersihkan baris trip lama 'Ambil Mandiri' di trip_pengiriman agar tidak duplikat/double payroll kru
            if (Array.isArray(order.oldMandiriTripIds) && order.oldMandiriTripIds.length > 0) {
                for (let oldTid of order.oldMandiriTripIds) {
                    if (!oldTid || Number(oldTid) === Number(primaryTripId)) continue;
                    try {
                        let delRes = await fetch(`${SUPA_URL}/rest/v1/trip_pengiriman?id=eq.${oldTid}`, {
                            method: 'DELETE',
                            headers: {
                                'apikey': SUPA_ANON_KEY,
                                'Authorization': `Bearer ${SUPA_ANON_KEY}`,
                                'x-pin-karyawan': supaPin
                            }
                        });
                        if (!delRes.ok && supaPin !== '1234') {
                            await fetch(`${SUPA_URL}/rest/v1/trip_pengiriman?id=eq.${oldTid}`, {
                                method: 'DELETE',
                                headers: {
                                    'apikey': SUPA_ANON_KEY,
                                    'Authorization': `Bearer ${SUPA_ANON_KEY}`,
                                    'x-pin-karyawan': '1234'
                                }
                            });
                        }
                    } catch (eDelOld) { }
                }
            }
        }

        // Rapikan nomor urutan rit di database untuk armada ini pada tanggal ini
        await resequenceTripsForDateAndArmada(order.tanggal, targetArmada);

        window._selectedOrderToAssign = null;
        tutupModalTambahTripManual();
        let nf = new Intl.NumberFormat('id-ID');
        alert(`✅ Sukses menugaskan pesanan ${order.relasi} (${nf.format(totalKg)} Kg) ke ${targetArmada} sebanyak ${totalChunks} Rit (Ongkir: ${qtyOngkir} Rit)!`);
        if (typeof loadLogBBMAdmin === 'function') await loadLogBBMAdmin();
    } catch (e) {
        alert("Gagal menugaskan armada: " + e.message);
    }
}
window.eksekusiTugaskanArmadaCepat = eksekusiTugaskanArmadaCepat;

async function simpanRitTripAdmin() {
    let tripId = document.getElementById('kelola-trip-id')?.value;
    if (!tripId) return;

    let trips = window._cacheArmadaData?.trips || [];
    let tr = trips.find(t => t.id == tripId);
    if (!tr) return;

    let urutanVal = parseInt(document.getElementById('kelola-trip-urutan-rit')?.value);
    let titikVal = parseInt(document.getElementById('kelola-trip-titik-drop')?.value) || 1;
    let ritFisikVal = parseInt(document.getElementById('kelola-trip-jumlah-rit')?.value);
    let kgVal = parseFloat(document.getElementById('kelola-trip-input-kg')?.value);

    let btn = document.getElementById('btn-simpan-rit-titik');
    let orig = btn ? btn.innerHTML : '';
    if (btn) { btn.disabled = true; btn.innerText = "Menyimpan..."; }

    try {
        let patchData = {};
        if (!isNaN(urutanVal) && urutanVal > 0) patchData.urutan_rit = urutanVal;
        if (!isNaN(kgVal) && kgVal > 0) patchData.total_kg = kgVal;
        let cleanCat = (tr.catatan || '').replace(/\s*\[\d+\s*Titik\]/gi, '').trim();
        patchData.catatan = titikVal > 1 ? `${cleanCat} [${titikVal} Titik]` : cleanCat;

        let res = await fetch(`${SUPA_URL}/rest/v1/trip_pengiriman?id=eq.${tripId}`, {
            method: 'PATCH',
            headers: {
                'apikey': SUPA_ANON_KEY,
                'Authorization': `Bearer ${SUPA_ANON_KEY}`,
                'Content-Type': 'application/json',
                'x-pin-karyawan': (typeof currentLoggedPin !== 'undefined' && currentLoggedPin) ? currentLoggedPin : '1234'
            },
            body: JSON.stringify(patchData)
        });

        if (!res.ok) {
            let err = await res.json();
            throw new Error(err.message || 'Gagal menyimpan perubahan rit & titik');
        }

        // Sinkronkan solar truk ke cashflow jika armada Truk
        let isTruk = (tr.armada || '').includes('8749') || (tr.armada || '').includes('Truk');
        if (isTruk) {
            await syncSolarTrukToCashflow(tripId, tr.armada, tr.tanggal, titikVal, tr.catatan);
        }

        alert("✅ Pengaturan urutan rit & titik drop berhasil diperbarui!");
        tutupModalKelolaTripAdmin();
        if (typeof loadLogBBMAdmin === 'function') await loadLogBBMAdmin();
    } catch (e) {
        alert("Gagal: " + e.message);
    } finally {
        if (btn) { btn.disabled = false; btn.innerHTML = orig; }
    }
}
window.simpanRitTripAdmin = simpanRitTripAdmin;

async function autoPecahTripKapasitasAdmin() {
    let tripId = document.getElementById('kelola-trip-id')?.value;
    if (!tripId) return;

    let trips = window._cacheArmadaData?.trips || [];
    let tr = trips.find(t => t.id == tripId);
    if (!tr) return;

    let totalKg = parseFloat(tr.total_kg) || 0;
    let isTruk = (tr.armada || '').includes('8749') || (tr.armada || '').includes('Truk');
    let maxCap = isTruk ? 7500 : 1500;

    if (totalKg <= maxCap) {
        alert(`Total muatan (${totalKg} Kg) tidak melebihi kapasitas maksimal (${maxCap} Kg). Tidak perlu dipecah.`);
        return;
    }

    let totalChunks = Math.ceil(totalKg / maxCap);
    let nf = new Intl.NumberFormat('id-ID');

    let confirmMsg = `Pecah pengiriman ${nf.format(totalKg)} Kg menjadi ${totalChunks} rit sesuai kapasitas armada?\n\n`
        + `• Rit 1: ${nf.format(maxCap)} Kg (memperbarui baris saat ini)\n`;
    for (let i = 1; i < totalChunks; i++) {
        let cKg = (i === totalChunks - 1) ? (totalKg - (i * maxCap)) : maxCap;
        confirmMsg += `• Rit ${i + 1}: ${nf.format(cKg)} Kg (buat pengiriman baru)\n`;
    }
    confirmMsg += `\nLanjutkan pemecahan rit?`;

    if (!confirm(confirmMsg)) return;

    let btn = document.getElementById('btn-auto-pecah-kapasitas');
    let orig = btn ? btn.innerHTML : '';
    if (btn) { btn.disabled = true; btn.innerText = "Memproses pemecahan rit..."; }

    try {
        let baseRit = tr.urutan_rit || window._tripRitAutoMap?.[tr.id] || 1;
        let chunk1Kg = maxCap;

        // 1. Update trip saat ini menjadi Rit 1 dengan maxCap
        let patchData = {
            total_kg: chunk1Kg,
            urutan_rit: baseRit,
            catatan: tr.catatan ? `${tr.catatan} (Rit ${baseRit})` : `Rit ${baseRit}`
        };

        let res1 = await fetch(`${SUPA_URL}/rest/v1/trip_pengiriman?id=eq.${tripId}`, {
            method: 'PATCH',
            headers: {
                'apikey': SUPA_ANON_KEY,
                'Authorization': `Bearer ${SUPA_ANON_KEY}`,
                'Content-Type': 'application/json',
                'x-pin-karyawan': (typeof currentLoggedPin !== 'undefined' && currentLoggedPin) ? currentLoggedPin : '1234'
            },
            body: JSON.stringify(patchData)
        });

        if (!res1.ok) {
            let err = await res1.json();
            throw new Error(err.message || 'Gagal memperbarui trip rit pertama');
        }

        if (isTruk) {
            await syncSolarTrukToCashflow(tripId, tr.armada, tr.tanggal, 1, tr.catatan);
        }

        let sopirIdAuto = tr.sopir_user_id;
        if (!sopirIdAuto) {
            if (tr.armada.includes('8707') || tr.armada.includes('8070')) sopirIdAuto = 6;
            else if (tr.armada.includes('8142')) sopirIdAuto = 7;
            else if (tr.armada.includes('8749')) sopirIdAuto = 12;
        }

        // 2. Buat row baru untuk chunk 2..N
        for (let i = 1; i < totalChunks; i++) {
            let cKg = (i === totalChunks - 1) ? (totalKg - (i * maxCap)) : maxCap;
            let ritNum = baseRit + i;
            let payloadChunk = {
                tanggal: tr.tanggal,
                cabang: tr.cabang || 'PM',
                armada: tr.armada,
                sopir_user_id: sopirIdAuto,
                urutan_rit: ritNum,
                total_kg: cKg,
                jarak_tempuh_km: 0,
                status_trip: 'SELESAI',
                catatan: tr.catatan ? `${tr.catatan} (Rit ${ritNum}) [SPLIT:${tr.id}]` : `Rit ${ritNum} [SPLIT:${tr.id}]`,
                manifest_items: tr.manifest_items || []
            };
            if (tr.kernek_1_user_id) payloadChunk.kernek_1_user_id = tr.kernek_1_user_id;
            if (tr.kernek_2_user_id) payloadChunk.kernek_2_user_id = tr.kernek_2_user_id;

            let resNew = await fetch(`${SUPA_URL}/rest/v1/trip_pengiriman`, {
                method: 'POST',
                headers: {
                    'apikey': SUPA_ANON_KEY,
                    'Authorization': `Bearer ${SUPA_ANON_KEY}`,
                    'Content-Type': 'application/json',
                    'Prefer': 'return=representation',
                    'x-pin-karyawan': (typeof currentLoggedPin !== 'undefined' && currentLoggedPin) ? currentLoggedPin : '1234'
                },
                body: JSON.stringify(payloadChunk)
            });

            if (!resNew.ok) {
                let errBody = await resNew.text();
                console.error("Gagal buat rit pecahan:", resNew.status, errBody);
                throw new Error(`Gagal menyimpan rit pecahan ke-${ritNum}: ${errBody}`);
            }

            if (isTruk) {
                let created = await resNew.json();
                if (created?.[0]?.id) {
                    await syncSolarTrukToCashflow(created[0].id, tr.armada, tr.tanggal, 1, tr.catatan);
                }
            }
        }

        // Pastikan urutan rit kembali berurutan 1, 2, 3...
        await resequenceTripsForDateAndArmada(tr.tanggal, tr.armada);

        alert(`✅ Sukses! Pengiriman berhasil dipecah menjadi ${totalChunks} rit.`);
        tutupModalKelolaTripAdmin();
        if (typeof loadLogBBMAdmin === 'function') await loadLogBBMAdmin();
    } catch (e) {
        alert("Gagal memecah rit: " + e.message);
    } finally {
        if (btn) { btn.disabled = false; btn.innerHTML = orig; }
    }
}
window.autoPecahTripKapasitasAdmin = autoPecahTripKapasitasAdmin;

async function pindahArmadaTripAdmin(armadaTujuan) {
    let tripId = document.getElementById('kelola-trip-id')?.value;
    if (!tripId) return;

    let trips = window._cacheArmadaData?.trips || window.tripState?.cachedTrips || [];
    let tr = trips.find(t => t.id == tripId);
    if (!tr) return;

    if (tr.armada === armadaTujuan) {
        alert(`Trip ini sudah berada di armada ${armadaTujuan}`);
        return;
    }

    if (!confirm(`Yakin ingin memindahkan pengiriman ini ke armada ${armadaTujuan}?`)) {
        return;
    }

    try {
        let patchData = { armada: armadaTujuan };

        let res = await fetch(`${SUPA_URL}/rest/v1/trip_pengiriman?id=eq.${tripId}`, {
            method: 'PATCH',
            headers: {
                'apikey': SUPA_ANON_KEY,
                'Authorization': `Bearer ${SUPA_ANON_KEY}`,
                'Content-Type': 'application/json',
                'Prefer': 'return=representation',
                'x-pin-karyawan': (typeof currentLoggedPin !== 'undefined' && currentLoggedPin) ? currentLoggedPin : '1234'
            },
            body: JSON.stringify(patchData)
        });

        if (!res.ok) {
            let err = await res.json();
            throw new Error(err.message || 'Gagal mengubah armada');
        }

        // Sinkronkan juga kolom armada di tabel transaksi_pakan jika ada transaksi terkait trip ini
        let supaPinPindah = (typeof currentLoggedPin !== 'undefined' && currentLoggedPin) ? currentLoggedPin : '1234';
        try {
            await fetch(`${SUPA_URL}/rest/v1/transaksi_pakan?trip_id=eq.${tripId}`, {
                method: 'PATCH',
                headers: {
                    'apikey': SUPA_ANON_KEY,
                    'Authorization': `Bearer ${SUPA_ANON_KEY}`,
                    'Content-Type': 'application/json',
                    'x-pin-karyawan': supaPinPindah
                },
                body: JSON.stringify({ armada: armadaTujuan })
            });
        } catch (eTx) {
            console.warn("Gagal sinkron armada ke transaksi_pakan:", eTx);
        }

        // Sinkronkan juga baris Ongkir Pengiriman di transaksi_pakan untuk relasi dan tanggal ini
        let relasiList = [...new Set((tr.manifest_items || []).map(m => m.relasi).filter(Boolean))];
        if (relasiList.length === 0 && tr.catatan) relasiList.push(tr.catatan);

        for (let rName of relasiList) {
            try {
                await fetch(`${SUPA_URL}/rest/v1/transaksi_pakan?tanggal=eq.${tr.tanggal}&relasi=eq.${encodeURIComponent(rName)}&pakan=eq.Ongkir Pengiriman`, {
                    method: 'PATCH',
                    headers: {
                        'apikey': SUPA_ANON_KEY,
                        'Authorization': `Bearer ${SUPA_ANON_KEY}`,
                        'Content-Type': 'application/json',
                        'x-pin-karyawan': supaPinPindah
                    },
                    body: JSON.stringify({ armada: armadaTujuan, trip_id: tripId })
                });
            } catch (eOngkir) { }
        }

        // Sinkronkan solar truk ke cashflow jika berpindah ke atau dari armada Truk
        let titikPindah = (typeof getTripJumlahTitik === 'function') ? getTripJumlahTitik(tr) : (parseInt(tr.jumlah_titik) || 1);
        await syncSolarTrukToCashflow(tripId, armadaTujuan, tr.tanggal, titikPindah, tr.catatan);

        // Rapikan urutan rit untuk armada asal dan armada tujuan pada tanggal ini
        let oldArmada = tr.armada;
        await resequenceTripsForDateAndArmada(tr.tanggal, oldArmada);
        await resequenceTripsForDateAndArmada(tr.tanggal, armadaTujuan);

        alert(`✅ Berhasil memindahkan trip ke armada ${armadaTujuan}!`);
        tutupModalKelolaTripAdmin();
        if (typeof loadLogBBMAdmin === 'function') await loadLogBBMAdmin();
    } catch (e) {
        alert("Gagal memindahkan armada: " + e.message);
    }
}

// ✂️ PECAH MUATAN KE ARMADA LAIN (CUSTOM TONASE RATIO)
function onInputSisaKgChange(val) {
    let tripId = document.getElementById('kelola-trip-id')?.value;
    let trips = window._cacheArmadaData?.trips || window.tripState?.cachedTrips || [];
    let tr = trips.find(t => t.id == tripId);
    let totalKg = tr ? (parseFloat(tr.total_kg) || 0) : 0;
    let sisa = parseFloat(val) || 0;
    let splitInput = document.getElementById('kelola-trip-input-split-kg');
    if (splitInput && totalKg > 0) {
        let split = totalKg - sisa;
        splitInput.value = (split > 0) ? split : 0;
    }
}

function onInputSplitKgChange(val) {
    let tripId = document.getElementById('kelola-trip-id')?.value;
    let trips = window._cacheArmadaData?.trips || window.tripState?.cachedTrips || [];
    let tr = trips.find(t => t.id == tripId);
    let totalKg = tr ? (parseFloat(tr.total_kg) || 0) : 0;
    let split = parseFloat(val) || 0;
    let sisaInput = document.getElementById('kelola-trip-input-sisa-kg');
    if (sisaInput && totalKg > 0) {
        let sisa = totalKg - split;
        sisaInput.value = (sisa > 0) ? sisa : 0;
    }
}

async function eksekusiPecahTripAdmin() {
    let tripId = document.getElementById('kelola-trip-id')?.value;
    if (!tripId) return;

    let trips = window._cacheArmadaData?.trips || window.tripState?.cachedTrips || [];
    let tr = trips.find(t => t.id == tripId);
    if (!tr) {
        alert("Data trip tidak ditemukan.");
        return;
    }

    let splitKg = parseFloat(document.getElementById('kelola-trip-input-split-kg')?.value) || 0;
    let sisaKg = parseFloat(document.getElementById('kelola-trip-input-sisa-kg')?.value) || 0;
    let targetArmada = document.getElementById('kelola-trip-select-split-armada')?.value;
    let curKg = parseFloat(tr.total_kg) || 0;

    if (splitKg <= 0 && sisaKg > 0 && sisaKg < curKg) {
        splitKg = curKg - sisaKg;
    }
    if (sisaKg <= 0 && splitKg > 0 && splitKg < curKg) {
        sisaKg = curKg - splitKg;
    }

    if (splitKg <= 0 || sisaKg <= 0) {
        alert("Masukkan jumlah pembagian Kg yang valid untuk kedua armada!");
        return;
    }

    if (splitKg >= curKg || sisaKg >= curKg) {
        alert(`Jumlah Kg muatan harus dibagi dua armada (tidak boleh salah satunya 0 atau melebihi ${curKg} Kg).\nJika ingin memindahkan seluruh muatan, gunakan tombol 'Pindahkan ke Armada Lain' di atas.`);
        return;
    }

    if (!targetArmada || targetArmada === tr.armada) {
        alert("Pilih armada penerima muatan yang berbeda dengan armada asal!");
        return;
    }

    let nf = new Intl.NumberFormat('id-ID');

    let msg = `Pecah muatan pengiriman ini?\n\n`
        + `• Muatan di armada sekarang (${tr.armada}): disesuaikan jadi ${nf.format(sisaKg)} Kg\n`
        + `• Pengiriman baru di ${targetArmada}: dibuat sebesar ${nf.format(splitKg)} Kg\n\n`
        + `Lanjutkan pemecahan muatan?`;

    if (!confirm(msg)) return;

    let btn = document.getElementById('btn-pecah-trip-admin');
    let origText = btn ? btn.innerHTML : '';
    if (btn) { btn.disabled = true; btn.innerText = "Memproses..."; }

    try {
        // 1. Update trip sumber (dikurangi splitKg) tanpa menempelkan sopir default ke armada
        let catatanSumber = `${tr.catatan || ''} [Pecah: ${nf.format(splitKg)} Kg dioper ke ${targetArmada}]`.trim();
        let resPatch = await fetch(`${SUPA_URL}/rest/v1/trip_pengiriman?id=eq.${tripId}`, {
            method: 'PATCH',
            headers: {
                'apikey': SUPA_ANON_KEY,
                'Authorization': `Bearer ${SUPA_ANON_KEY}`,
                'Content-Type': 'application/json',
                'Prefer': 'return=representation',
                'x-pin-karyawan': (typeof currentLoggedPin !== 'undefined' && currentLoggedPin) ? currentLoggedPin : '1234'
            },
            body: JSON.stringify({
                total_kg: sisaKg,
                catatan: catatanSumber
            })
        });

        if (!resPatch.ok) {
            let err = await resPatch.json();
            throw new Error(err.message || 'Gagal memperbarui trip sumber');
        }

        // 3. Buat trip baru untuk armada penerima
        let manifestSumber = tr.manifest_items || [];
        let splitManifest = manifestSumber.map(m => {
            let porsi = curKg > 0 ? (m.qty / curKg) : 1;
            return {
                ...m,
                qty: Math.round(splitKg * porsi)
            };
        });

        let newTripPayload = {
            tanggal: tr.tanggal || new Date().toISOString().split('T')[0],
            cabang: tr.cabang || 'PM',
            armada: targetArmada,
            sopir_user_id: null,
            total_kg: splitKg,
            jarak_tempuh_km: 0,
            status_trip: tr.status_trip || 'SELESAI',
            catatan: `(Pecahan ${nf.format(splitKg)} Kg dari ${tr.armada}) Antar ke ${tr.catatan || 'Konsumen'}`,
            manifest_items: splitManifest.length > 0 ? splitManifest : manifestSumber
        };

        let resInsert = await fetch(`${SUPA_URL}/rest/v1/trip_pengiriman`, {
            method: 'POST',
            headers: {
                'apikey': SUPA_ANON_KEY,
                'Authorization': `Bearer ${SUPA_ANON_KEY}`,
                'Content-Type': 'application/json',
                'Prefer': 'return=representation',
                'x-pin-karyawan': (typeof currentLoggedPin !== 'undefined' && currentLoggedPin) ? currentLoggedPin : '1234'
            },
            body: JSON.stringify(newTripPayload)
        });

        if (!resInsert.ok) {
            let err = await resInsert.json();
            throw new Error(err.message || 'Gagal membuat trip pecahan');
        }

        let newTripData = await resInsert.json();
        let newTripId = newTripData?.[0]?.id;
        if (newTripId && (targetArmada.includes('8749') || targetArmada.toLowerCase().includes('truk'))) {
            await syncSolarTrukToCashflow(newTripId, targetArmada, tr.tanggal, 1, newTripPayload.catatan);
        }

        // Link transaksi_pakan yang sesuai dengan targetArmada & relasi ke newTripId jika belum punya trip_id!
        if (newTripId) {
            let supaPin = (typeof currentLoggedPin !== 'undefined' && currentLoggedPin) ? currentLoggedPin : '1234';
            let relList = [...new Set((splitManifest || []).map(m => m.relasi).filter(Boolean))];
            for (let rName of relList) {
                try {
                    await fetch(`${SUPA_URL}/rest/v1/transaksi_pakan?tanggal=eq.${tr.tanggal}&relasi=eq.${encodeURIComponent(rName)}&armada=eq.${encodeURIComponent(targetArmada)}&trip_id=is.null`, {
                        method: 'PATCH',
                        headers: {
                            'apikey': SUPA_ANON_KEY,
                            'Authorization': `Bearer ${SUPA_ANON_KEY}`,
                            'Content-Type': 'application/json',
                            'x-pin-karyawan': supaPin
                        },
                        body: JSON.stringify({ trip_id: newTripId })
                    });
                } catch (e) {
                    console.warn("Gagal update trip_id pecahan ke transaksi_pakan:", e);
                }
            }
        }

        await resequenceTripsForDateAndArmada(tr.tanggal, tr.armada);
        await resequenceTripsForDateAndArmada(tr.tanggal, targetArmada);

        alert(`✅ Sukses memecah muatan!\n\n• ${tr.armada}: ${nf.format(sisaKg)} Kg\n• ${targetArmada}: ${nf.format(splitKg)} Kg`);
        tutupModalKelolaTripAdmin();
        if (typeof loadLogBBMAdmin === 'function') await loadLogBBMAdmin();
    } catch (e) {
        alert("Gagal memecah trip: " + e.message);
    } finally {
        if (btn) { btn.disabled = false; btn.innerHTML = origText; }
    }
}

async function eksekusiGabungTripAdmin() {
    let sourceId = document.getElementById('kelola-trip-id')?.value;
    let targetId = document.getElementById('kelola-trip-select-target')?.value;

    if (!sourceId || !targetId) {
        alert("Pilih salah satu trip utama tujuan penggabungan!");
        return;
    }

    let trips = window._cacheArmadaData?.trips || window.tripState?.cachedTrips || [];
    let trSource = trips.find(t => t.id == sourceId);
    let trTarget = trips.find(t => t.id == targetId);

    if (!trSource || !trTarget) {
        alert("Data trip tidak ditemukan.");
        return;
    }

    let nf = new Intl.NumberFormat('id-ID');
    let totalKgGabung = (parseFloat(trTarget.total_kg) || 0) + (parseFloat(trSource.total_kg) || 0);

    // Hitung titik drop berdasarkan konsumen/tujuan unik (bukan sekadar nambah titikTarget + titikSource)
    let combinedManifest = (trTarget.manifest_items || []).concat(trSource.manifest_items || []);
    let uniqueDestinations = new Set(
        combinedManifest.map(m => (m?.relasi || '').trim().toLowerCase()).filter(Boolean)
    );
    if (uniqueDestinations.size === 0) {
        let relT = (trTarget.catatan || '').replace(/\[.*?\]|\(.*?\)/g, '').trim().split(' ')[0].toLowerCase();
        let relS = (trSource.catatan || '').replace(/\[.*?\]|\(.*?\)/g, '').trim().split(' ')[0].toLowerCase();
        if (relT) uniqueDestinations.add(relT);
        if (relS) uniqueDestinations.add(relS);
    }
    let totalTitik = Math.max(1, uniqueDestinations.size);

    let msg = `Gabungkan trip ini ke Rit ${trTarget.urutan_rit || 1} (${trTarget.armada})?\n\n`
        + `• Total Beban Fisik Baru: ${nf.format(totalKgGabung)} Kg\n`
        + `• Jumlah Titik Drop: ${totalTitik} Titik\n`
        + `• Baris trip asal akan dilebur (catatan perjalanan digabung menjadi 1 rit fisik).\n\n`
        + `Lanjutkan penggabungan?`;

    if (!confirm(msg)) return;

    let btn = document.getElementById('btn-gabung-trip-admin');
    let origText = btn ? btn.innerHTML : '';
    if (btn) { btn.disabled = true; btn.innerText = "Menggabungkan..."; }

    try {
        let cleanCatTarget = (trTarget.catatan || '').replace(/\s*\[\d+\s*Titik\]/gi, '').replace(/\s*\[SPLIT:\d+\]/gi, '').trim();
        let cleanCatSource = (trSource.catatan || '').replace(/\s*\[\d+\s*Titik\]/gi, '').replace(/\s*\[SPLIT:\d+\]/gi, '').trim();
        let isSameDestination = cleanCatTarget === cleanCatSource || cleanCatTarget.toLowerCase().includes(cleanCatSource.toLowerCase()) || cleanCatSource.toLowerCase().includes(cleanCatTarget.toLowerCase());
        let combinedCatatan = isSameDestination
            ? `${cleanCatTarget} [${totalTitik} Titik]`.trim()
            : `${cleanCatTarget} | Drop: ${cleanCatSource} [${totalTitik} Titik]`.trim();

        let resPatch = await fetch(`${SUPA_URL}/rest/v1/trip_pengiriman?id=eq.${targetId}`, {
            method: 'PATCH',
            headers: {
                'apikey': SUPA_ANON_KEY,
                'Authorization': `Bearer ${SUPA_ANON_KEY}`,
                'Content-Type': 'application/json',
                'Prefer': 'return=representation',
                'x-pin-karyawan': (typeof currentLoggedPin !== 'undefined' && currentLoggedPin) ? currentLoggedPin : '1234'
            },
            body: JSON.stringify({
                total_kg: totalKgGabung,
                manifest_items: combinedManifest,
                catatan: combinedCatatan
            })
        });

        if (!resPatch.ok) {
            let err = await resPatch.json();
            throw new Error(err.message || 'Gagal memperbarui trip tujuan');
        }

        let resDel = await fetch(`${SUPA_URL}/rest/v1/trip_pengiriman?id=eq.${sourceId}`, {
            method: 'DELETE',
            headers: {
                'apikey': SUPA_ANON_KEY,
                'Authorization': `Bearer ${SUPA_ANON_KEY}`,
                'x-pin-karyawan': (typeof currentLoggedPin !== 'undefined' && currentLoggedPin) ? currentLoggedPin : '1234'
            }
        });

        if (!resDel.ok) {
            console.warn("Source trip berhasil dilebur tapi gagal dihapus baris asalnya.");
        }

        // Pindahkan referensi transaksi_pakan yang sebelumnya terhubung ke source trip agar mengarah ke target trip
        try {
            await fetch(`${SUPA_URL}/rest/v1/transaksi_pakan?trip_id=eq.${sourceId}`, {
                method: 'PATCH',
                headers: {
                    'apikey': SUPA_ANON_KEY,
                    'Authorization': `Bearer ${SUPA_ANON_KEY}`,
                    'Content-Type': 'application/json',
                    'x-pin-karyawan': (typeof currentLoggedPin !== 'undefined' && currentLoggedPin) ? currentLoggedPin : '1234'
                },
                body: JSON.stringify({
                    trip_id: targetId,
                    armada: trTarget.armada
                })
            });
        } catch (eTx) {
            console.warn("Gagal update referensi trip_id transaksi_pakan:", eTx);
        }

        // Sinkronkan cashflow: hapus solar source trip & update solar target trip jika Truk
        try {
            await fetch(`${SUPA_URL}/rest/v1/cashflow?keterangan=like.*${encodeURIComponent(`[TRIP:${sourceId}]`)}*`, {
                method: 'DELETE',
                headers: {
                    'apikey': SUPA_ANON_KEY,
                    'Authorization': `Bearer ${SUPA_ANON_KEY}`,
                    'x-pin-karyawan': (typeof currentLoggedPin !== 'undefined' && currentLoggedPin) ? currentLoggedPin : '1234'
                }
            });
        } catch (eDelCF) { }

        let isTargetTruk = (trTarget.armada || '').includes('8749') || (trTarget.armada || '').includes('Truk');
        if (isTargetTruk) {
            await syncSolarTrukToCashflow(targetId, trTarget.armada, trTarget.tanggal, totalTitik, combinedCatatan);
        }

        // Pastikan urutan rit kedua armada kembali rapi berurutan
        await resequenceTripsForDateAndArmada(trSource.tanggal, trSource.armada);
        if (trTarget.armada !== trSource.armada) {
            await resequenceTripsForDateAndArmada(trTarget.tanggal, trTarget.armada);
        }

        alert(`✅ Sukses! Kedua pengiriman berhasil digabung menjadi 1 Rit Fisik (${totalTitik} Titik Drop, Total ${nf.format(totalKgGabung)} Kg).`);
        tutupModalKelolaTripAdmin();
        if (typeof loadLogBBMAdmin === 'function') await loadLogBBMAdmin();
    } catch (e) {
        alert("Gagal menggabungkan trip: " + e.message);
    } finally {
        if (btn) { btn.disabled = false; btn.innerHTML = origText; }
    }
}

async function hapusTripAdminDariLog() {
    let tripId = document.getElementById('kelola-trip-id')?.value;
    if (!tripId) return;

    let trips = window._cacheArmadaData?.trips || window.tripState?.cachedTrips || [];
    let tr = trips.find(t => t.id == tripId);
    let trTanggal = tr?.tanggal;
    let trArmada = tr?.armada;

    if (!confirm("Yakin ingin menghapus baris trip ini dari catatan perjalanan armada?\n\nCatatan: Data transaksi pakan & omzet tetap aman, hanya baris perjalanan ini yang dihapus.")) {
        return;
    }

    try {
        let res = await fetch(`${SUPA_URL}/rest/v1/trip_pengiriman?id=eq.${tripId}`, {
            method: 'DELETE',
            headers: {
                'apikey': SUPA_ANON_KEY,
                'Authorization': `Bearer ${SUPA_ANON_KEY}`,
                'x-pin-karyawan': (typeof currentLoggedPin !== 'undefined' && currentLoggedPin) ? currentLoggedPin : '1234'
            }
        });

        if (!res.ok) {
            let err = await res.json();
            throw new Error(err.message || 'Gagal menghapus');
        }

        // Lepas relasi trip_id di transaksi_pakan & kembalikan armada ke Ambil Mandiri agar order tampil lagi di antrean Belum Diantar
        try {
            await fetch(`${SUPA_URL}/rest/v1/transaksi_pakan?trip_id=eq.${tripId}`, {
                method: 'PATCH',
                headers: {
                    'apikey': SUPA_ANON_KEY,
                    'Authorization': `Bearer ${SUPA_ANON_KEY}`,
                    'Content-Type': 'application/json',
                    'x-pin-karyawan': (typeof currentLoggedPin !== 'undefined' && currentLoggedPin) ? currentLoggedPin : '1234'
                },
                body: JSON.stringify({ trip_id: null, armada: 'Ambil Mandiri' })
            });
        } catch (eTx) {
            console.warn("Gagal lepas relasi trip_id di transaksi_pakan:", eTx);
        }

        // Hapus entri solar truk di cashflow jika sebelumnya tercatat
        try {
            await fetch(`${SUPA_URL}/rest/v1/cashflow?keterangan=like.*${encodeURIComponent(`[TRIP:${tripId}]`)}*`, {
                method: 'DELETE',
                headers: {
                    'apikey': SUPA_ANON_KEY,
                    'Authorization': `Bearer ${SUPA_ANON_KEY}`,
                    'x-pin-karyawan': (typeof currentLoggedPin !== 'undefined' && currentLoggedPin) ? currentLoggedPin : '1234'
                }
            });
        } catch (eDelCF) { }

        // Resequence nomor urutan rit yang tersisa
        if (trTanggal && trArmada) {
            await resequenceTripsForDateAndArmada(trTanggal, trArmada);
        }

        alert("✅ Baris trip berhasil dihapus dari log armada.");
        tutupModalKelolaTripAdmin();
        if (typeof loadLogBBMAdmin === 'function') await loadLogBBMAdmin();
    } catch (e) {
        alert("Gagal menghapus trip: " + e.message);
    }
}

