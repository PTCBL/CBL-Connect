// ==========================================
// MODUL LAPORAN KAPLING & SHARING SEWA GUDANG
// Cabang PM (Blok A & Blok C) x Rp 50 / Kg
// Khusus Barang Masuk dari Supplier (BELI)
// ==========================================

const KAPLING_SHARING_TARIF = 50;
const KAPLING_SHARING_CABANG = 'PM';
const KAPLING_SHARING_BLOKS = ['Blok A', 'Blok C'];

let cacheLapKapling = null;
let cacheLapKaplingKey = '';
let isFetchingLapKapling = false;
let cacheKaplingPoMap = null;

function escapeKaplingHtml(val) {
    return String(val == null ? '' : val)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function normalizeCabangKapling(rawCabang) {
    let s = String(rawCabang || '').trim().toUpperCase();
    if (!s) return '';
    if (s === 'PM' || s === 'GUDANG PM') return 'PM';
    if (s === 'SPN' || s === 'GUDANG SPN') return 'SPN';
    if (s === 'RPH' || s === 'GUDANG RPH') return 'RPH';
    return s;
}

function formatNamaBlok(rawBlok) {
    if (!rawBlok || String(rawBlok).trim() === '' || String(rawBlok).trim().toLowerCase() === 'tanpa blok') {
        return 'Tanpa Blok';
    }
    let trimmed = String(rawBlok).trim();
    let parts = trimmed.split(/\s+/);
    return parts.map(p => p.charAt(0).toUpperCase() + p.slice(1).toLowerCase()).join(' ');
}

function isSharingEligibleKapling(cabang, blokName) {
    return normalizeCabangKapling(cabang) === KAPLING_SHARING_CABANG &&
        KAPLING_SHARING_BLOKS.includes(blokName);
}

function formatKgKapling(val) {
    let num = Number(val) || 0;
    return new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 }).format(num);
}

function formatRpKapling(val) {
    let num = Math.round(Number(val) || 0);
    return 'Rp ' + new Intl.NumberFormat('id-ID').format(num);
}

function formatTglPendekKapling(isoDate) {
    let parts = String(isoDate || '').split('-');
    if (parts.length === 3) {
        return `${parts[2]}/${parts[1]}/${parts[0].substring(2)}`;
    }
    return isoDate || '-';
}

function buildRelasiKategoriMapKapling(relasiList) {
    let map = {};
    if (!Array.isArray(relasiList)) return map;
    relasiList.forEach(r => {
        let nama = String((r && r.nama) || '').trim().toLowerCase();
        if (!nama) return;
        map[nama] = String((r && r.kategori) || '').trim().toLowerCase();
    });
    return map;
}

/**
 * Menentukan apakah transaksi Masuk berasal dari pembelian Supplier (BELI),
 * mengecualikan mutasi antar-gudang, hasil giling, koreksi/stok awal, retur konsumen,
 * bapera, dan baris ongkir. Selaras dengan klasifikasiMasukSubtypeMentah & Matrix.
 */
function isKaplingSupplierMasuk(row, relasiKatMap = {}) {
    if (!row) return false;
    let statLow = String(row.status || '').toLowerCase();
    if (!statLow.includes('masuk')) return false;

    let pakanLow = String(row.pakan || '').trim().toLowerCase();
    if (!pakanLow || pakanLow.includes('ongkir')) return false;

    let relLow = String(row.relasi || '').trim().toLowerCase();
    if (relLow.includes('bapera')) return false;

    let cabang = normalizeCabangKapling(row.cabang);
    let catLow = String(row.catatan || '').toLowerCase();
    let hashStr = String(row.hash_str || '');
    let hashUp = hashStr.toUpperCase();

    // 1. Hasil giling internal (GILING_IN)
    if (
        hashUp.includes('_GILING_IN') ||
        catLow.includes('[hasil giling]') ||
        (cabang === 'SPN' && relLow === 'spn' && (pakanLow === 'ransum laktasi' || pakanLow === 'ransum darbun'))
    ) {
        return false;
    }

    // 2. Penyesuaian / Koreksi / Saldo awal historis (ADJ_IN)
    if (
        ['penyesuaian stok', 'selisih stok', 'koreksi stok', 'koreksi - kembali', 'opname', 'sisa stok 2024', 'stok'].includes(relLow) ||
        relLow.startsWith('koreksi') ||
        hashUp.startsWith('KOREKSI_') ||
        catLow.includes('koreksi mandiri')
    ) {
        return false;
    }

    // 3. Mutasi antar-gudang / kandang (MUTASI_IN)
    if (
        catLow.includes('[auto mutasi]') ||
        catLow.includes('mutasi') ||
        hashUp.includes('_AUTO_IN') ||
        hashUp.includes('_GILING_TRF_IN')
    ) {
        return false;
    }

    // 4. Penanda eksplisit supplier
    let mrKat = (relasiKatMap && relasiKatMap[relLow]) ? relasiKatMap[relLow] : '';
    if (mrKat === 'supplier' || catLow.includes('(supplier:')) {
        return true;
    }

    // 5. Retur konsumen atau mutasi berdasarkan asal relasi antar-cabang
    let isKonsumenKat = mrKat === 'konsumen' || mrKat === 'peternak' || mrKat === 'mitra';
    if ((catLow.includes('retur') || catLow.includes('dikembalikan')) && !row.po_id) {
        return false;
    }

    if (!isKonsumenKat) {
        let isKandangCabang = ['KANDANG PM', 'KANDANG SPN', 'KANDANG RPH'].includes(cabang);
        let isTransferRelasi =
            (isKandangCabang && ['kandang', 'pm', 'spn', 'rph', 'pembibitan', 'cibulakan'].includes(relLow)) ||
            (cabang === 'PM' && ['spn', 'rph', 'kandang', 'kandang pm', 'kandang spn', 'kandang rph', 'gudang spn', 'gudang rph'].includes(relLow)) ||
            (cabang === 'SPN' && ['pm', 'rph', 'pembibitan', 'cibulakan', 'kandang', 'kandang pm', 'kandang spn', 'kandang rph', 'gudang pm', 'gudang rph'].includes(relLow)) ||
            (cabang === 'RPH' && ['pm', 'spn', 'pembibitan', 'cibulakan', 'kandang', 'kandang pm', 'kandang spn', 'kandang rph', 'gudang pm', 'gudang spn'].includes(relLow));
        if (isTransferRelasi) {
            return false;
        }
    }

    // 6. Transaksi PO resmi atau barang masuk gudang (non-konsumen)
    if (row.po_id) return true;

    if (!isKonsumenKat && (
        ['pm', 'spn', 'rph', 'pembibitan', 'cibulakan', 'gudang pm', 'gudang spn', 'gudang rph', 'gudang', 'barang masuk'].includes(relLow) ||
        /^(gudang|pembibitan)\b/.test(relLow)
    )) {
        return true;
    }

    return !isKonsumenKat;
}

function resolveKaplingSupplierName(row, poMap = {}) {
    if (!row) return '-';
    let catatan = String(row.catatan || '');
    let tagMatch = catatan.match(/\(Supplier:\s*([^)]+)\)/i);
    if (tagMatch && tagMatch[1]) {
        let cleaned = tagMatch[1].trim();
        if (cleaned && cleaned !== '-') return cleaned;
    }

    if (row.po_id && poMap && poMap[String(row.po_id)]) {
        let poSup = String(poMap[String(row.po_id)].supplier || '').trim();
        if (poSup && poSup !== '-') return poSup;
    }

    let relRaw = String(row.relasi || '').trim();
    if (!relRaw || relRaw === '-') return 'Supplier';

    let relLow = relRaw.toLowerCase();
    if (['pm', 'spn', 'rph', 'gudang pm', 'gudang spn', 'gudang rph', 'gudang', 'barang masuk'].includes(relLow)) {
        return `Supplier (${relRaw})`;
    }
    return relRaw;
}

function buildLapKaplingSharingReport(rows, options = {}) {
    let tarif = Number(options.tarif) > 0 ? Number(options.tarif) : KAPLING_SHARING_TARIF;
    let relasiKatMap = options.relasiKatMap || {};
    let poMap = options.poMap || {};

    let blokGroups = {};
    KAPLING_SHARING_BLOKS.forEach(bName => {
        blokGroups[bName] = {
            blok: bName,
            totalKg: 0,
            countTrx: 0,
            totalSharing: 0,
            pakanMap: {},
            pakanList: [],
            rincian: []
        };
    });

    let eligibleRows = (Array.isArray(rows) ? rows : []).filter(r => {
        if (!isKaplingSupplierMasuk(r, relasiKatMap)) return false;
        let blokName = formatNamaBlok(r.blok);
        return isSharingEligibleKapling(r.cabang, blokName);
    });

    eligibleRows.sort((a, b) => {
        let da = String(a.tanggal || '');
        let db = String(b.tanggal || '');
        if (da !== db) return da.localeCompare(db);
        return (Number(a.id) || 0) - (Number(b.id) || 0);
    });

    eligibleRows.forEach(r => {
        let blokName = formatNamaBlok(r.blok);
        let grp = blokGroups[blokName];
        if (!grp) return;

        let qty = parseFloat(r.qty) || 0;
        let pakanName = String(r.pakan || '').trim() || 'Lainnya';
        let supplierName = resolveKaplingSupplierName(r, poMap);

        grp.totalKg += qty;
        grp.countTrx += 1;

        if (!grp.pakanMap[pakanName]) {
            grp.pakanMap[pakanName] = {
                pakan: pakanName,
                totalKg: 0,
                countTrx: 0,
                satuan: r.satuan || 'Kg',
                sharingRp: 0
            };
        }
        grp.pakanMap[pakanName].totalKg += qty;
        grp.pakanMap[pakanName].countTrx += 1;

        grp.rincian.push({
            id: r.id,
            tanggal: r.tanggal || '',
            blok: blokName,
            pakan: pakanName,
            supplier: supplierName,
            qty: qty,
            satuan: r.satuan || 'Kg',
            sharingRp: Math.round(qty * tarif),
            catatan: r.catatan || ''
        });
    });

    let sections = KAPLING_SHARING_BLOKS.map(bName => {
        let grp = blokGroups[bName];
        grp.totalSharing = Math.round(grp.totalKg * tarif);
        grp.pakanList = Object.values(grp.pakanMap).map(item => ({
            ...item,
            sharingRp: Math.round(item.totalKg * tarif)
        })).sort((a, b) => b.totalKg - a.totalKg || a.pakan.localeCompare(b.pakan));
        return grp;
    });

    let grandTotalKg = sections.reduce((acc, s) => acc + s.totalKg, 0);
    let grandTotalTrx = sections.reduce((acc, s) => acc + s.countTrx, 0);
    // Menjumlahkan nominal per blok agar Subtotal A + Subtotal C selalu klop tepat dengan Grand Total
    let grandTotalSharing = sections.reduce((acc, s) => acc + s.totalSharing, 0);

    return {
        cabang: KAPLING_SHARING_CABANG,
        tarif,
        bulan: options.bulan || '',
        tahun: options.tahun || '',
        strBulan: options.strBulan || '',
        sections,
        grandTotalKg,
        grandTotalTrx,
        grandTotalSharing
    };
}

async function ensureKaplingMasterLookups(rows = []) {
    let relasiList = [];
    if (typeof globalRelasi !== 'undefined' && Array.isArray(globalRelasi) && globalRelasi.length > 0) {
        relasiList = globalRelasi;
    } else if (typeof localStorage !== 'undefined') {
        try {
            let cachedRel = JSON.parse(localStorage.getItem('data_relasi_cbl') || '[]');
            if (Array.isArray(cachedRel) && cachedRel.length > 0) {
                relasiList = cachedRel;
                if (typeof globalRelasi !== 'undefined') globalRelasi = cachedRel;
            }
        } catch (err) {
            // abaikan cache corrupt
        }
    }

    if (relasiList.length === 0 && typeof SUPA_URL !== 'undefined' && typeof SUPA_ANON_KEY !== 'undefined' && typeof fetch === 'function') {
        try {
            let res = await fetch(`${SUPA_URL}/rest/v1/master_relasi?select=nama,kategori,alamat`, {
                headers: { 'apikey': SUPA_ANON_KEY, 'Authorization': `Bearer ${SUPA_ANON_KEY}` }
            });
            if (res.ok) {
                let data = await res.json();
                if (Array.isArray(data)) {
                    relasiList = data;
                    if (typeof globalRelasi !== 'undefined') {
                        globalRelasi = data.map(r => ({
                            nama: r.nama,
                            kategori: r.kategori || 'Umum',
                            wa: '',
                            alamat: r.alamat || '',
                            lat: 0,
                            lng: 0
                        }));
                    }
                }
            }
        } catch (err) {
            console.warn('Gagal memuat master_relasi untuk Lap. Kapling:', err);
        }
    }

    let needPoMap = (Array.isArray(rows) ? rows : []).some(r => {
        if (!r || !r.po_id) return false;
        return !/\(Supplier:\s*[^)]+\)/i.test(String(r.catatan || ''));
    });

    if (needPoMap && !cacheKaplingPoMap && typeof SUPA_URL !== 'undefined' && typeof SUPA_ANON_KEY !== 'undefined' && typeof fetch === 'function') {
        try {
            let urlPo = `${SUPA_URL}/rest/v1/data_po?select=id,kode_po,supplier`;
            let poRows = (typeof fetchSupabaseAll === 'function')
                ? await fetchSupabaseAll(urlPo)
                : await fetch(urlPo, {
                    headers: { 'apikey': SUPA_ANON_KEY, 'Authorization': `Bearer ${SUPA_ANON_KEY}` }
                }).then(r => r.json());

            cacheKaplingPoMap = {};
            if (Array.isArray(poRows)) {
                poRows.forEach(po => {
                    if (po && po.id != null) {
                        cacheKaplingPoMap[String(po.id)] = po;
                    }
                });
            }
        } catch (err) {
            console.warn('Gagal memuat data_po untuk Lap. Kapling:', err);
        }
    }

    return {
        relasiKatMap: buildRelasiKategoriMapKapling(relasiList),
        poMap: cacheKaplingPoMap || {}
    };
}

async function fetchLapKaplingMonthData(bln, thn, forceRefresh = false) {
    let cacheKey = `${thn}-${bln}`;
    if (!forceRefresh && cacheLapKaplingKey === cacheKey && Array.isArray(cacheLapKapling)) {
        return cacheLapKapling;
    }

    let startDate = `${thn}-${bln}-01`;
    let lastDay = new Date(parseInt(thn, 10), parseInt(bln, 10), 0).getDate();
    let endDate = `${thn}-${bln}-${String(lastDay).padStart(2, '0')}`;

    let url = `${SUPA_URL}/rest/v1/transaksi_pakan?tanggal=gte.${startDate}&tanggal=lte.${endDate}&status=ilike.*masuk*&order=tanggal.asc,id.asc&select=id,tanggal,waktu_input,cabang,status,relasi,pakan,qty,satuan,catatan,blok,hash_str,po_id`;
    let data = await fetchSupabaseAll(url);
    cacheLapKapling = Array.isArray(data) ? data : [];
    cacheLapKaplingKey = cacheKey;
    return cacheLapKapling;
}

async function renderLapKapling(forceRefresh = false) {
    let elBln = document.getElementById('kapling_bulan');
    let elThn = document.getElementById('kapling_tahun');
    let listContainer = document.getElementById('list-kapling');
    if (!elBln || !elThn || !listContainer) return;

    let bln = elBln.value;
    let thn = elThn.value;
    let gdgRadio = document.querySelector('input[name="stok_gudang"]:checked');
    let gdg = gdgRadio ? gdgRadio.value : 'ALL';

    let rawPakan = (document.getElementById('filter-pakan')?.value || '').trim().toLowerCase();
    let valBlok = document.getElementById('filter-blok')?.value || 'ALL';

    let cacheKey = `${thn}-${bln}`;
    if (forceRefresh || cacheLapKaplingKey !== cacheKey || !cacheLapKapling) {
        if (isFetchingLapKapling) return;
        isFetchingLapKapling = true;

        listContainer.innerHTML = `
            <div style="text-align:center; padding:30px 10px; color:#1565c0; font-size:12px;">
                <span class="material-symbols-outlined" style="font-size:26px; animation:spin 1s linear infinite; display:inline-block; vertical-align:middle; margin-bottom:6px;">sync</span>
                <div>Menarik transaksi barang masuk supplier periode <b>${escapeKaplingHtml(bln)}/${escapeKaplingHtml(thn)}</b>...</div>
            </div>`;

        try {
            await fetchLapKaplingMonthData(bln, thn, true);
        } catch (e) {
            listContainer.innerHTML = `
                <div style="text-align:center; padding:20px; color:#c62828; font-size:12px; background:#ffebee; border-radius:8px;">
                    <span class="material-symbols-outlined" style="font-size:24px; display:block; margin-bottom:6px;">error</span>
                    Gagal memuat barang masuk: ${escapeKaplingHtml(e && e.message ? e.message : e)}
                    <div style="margin-top:10px;">
                        <button onclick="renderLapKapling(true)" style="padding:6px 14px; font-size:11px; background:#1565c0; color:#fff; border:none; border-radius:4px; cursor:pointer;">Coba Lagi</button>
                    </div>
                </div>`;
            isFetchingLapKapling = false;
            return;
        } finally {
            isFetchingLapKapling = false;
        }
    }

    let dataTrx = cacheLapKapling || [];
    let { relasiKatMap, poMap } = await ensureKaplingMasterLookups(dataTrx);

    let supplierOnlyRows = dataTrx.filter(s => isKaplingSupplierMasuk(s, relasiKatMap));
    let filtered = supplierOnlyRows.filter(s => {
        let matchGudang = (gdg === 'ALL' || (s.cabang && s.cabang.trim().toUpperCase() === gdg.toUpperCase()));
        let matchPakan = (!rawPakan || (s.pakan && s.pakan.toLowerCase().includes(rawPakan)));
        let blokNorm = formatNamaBlok(s.blok);
        let matchBlok = (valBlok === 'ALL' || blokNorm.toLowerCase() === valBlok.toLowerCase());
        return matchGudang && matchPakan && matchBlok;
    });

    let groupedBlok = {};
    let grandTotal = 0;
    let totalSharingQtyPm = 0;

    filtered.forEach(s => {
        let blokName = formatNamaBlok(s.blok);
        let eligible = isSharingEligibleKapling(s.cabang, blokName);
        let qtyNum = parseFloat(s.qty) || 0;
        let supplierName = resolveKaplingSupplierName(s, poMap);

        if (!groupedBlok[blokName]) {
            groupedBlok[blokName] = {
                total: 0,
                countTrx: 0,
                sharingQty: 0,
                pakanMap: {}
            };
        }

        groupedBlok[blokName].total += qtyNum;
        groupedBlok[blokName].countTrx += 1;
        grandTotal += qtyNum;
        if (eligible) {
            groupedBlok[blokName].sharingQty += qtyNum;
            totalSharingQtyPm += qtyNum;
        }

        let pakanName = s.pakan || 'Lainnya';
        if (!groupedBlok[blokName].pakanMap[pakanName]) {
            groupedBlok[blokName].pakanMap[pakanName] = {
                pakan: pakanName,
                totalQty: 0,
                sharingQty: 0,
                countTrx: 0,
                satuan: s.satuan || 'Kg',
                rincian: []
            };
        }
        groupedBlok[blokName].pakanMap[pakanName].totalQty += qtyNum;
        if (eligible) {
            groupedBlok[blokName].pakanMap[pakanName].sharingQty += qtyNum;
        }
        groupedBlok[blokName].pakanMap[pakanName].countTrx += 1;
        groupedBlok[blokName].pakanMap[pakanName].rincian.push({
            id: s.id,
            tanggal: s.tanggal,
            qty: qtyNum,
            supplier: supplierName,
            eligible: eligible
        });
    });

    let namaBulan = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
    let blnIdx = parseInt(bln, 10) - 1;
    let strBulan = (blnIdx >= 0 && blnIdx < 12) ? namaBulan[blnIdx] : bln;

    let sortedBlok = Object.keys(groupedBlok).sort((a, b) => {
        if (a.toLowerCase() === 'tanpa blok') return 1;
        if (b.toLowerCase() === 'tanpa blok') return -1;
        return a.localeCompare(b);
    });

    let totalSharingRpPm = Math.round(totalSharingQtyPm * KAPLING_SHARING_TARIF);

    let html = '';
    if (sortedBlok.length === 0) {
        html = `
            <div style="text-align:center; padding:30px 15px; color:#888; font-size:12px; background:#fff; border-radius:8px; border:1px dashed #ccc;">
                <span class="material-symbols-outlined" style="font-size:32px; color:#aaa; display:block; margin-bottom:8px;">inventory_2</span>
                Tidak ada barang masuk dari supplier pada <b>${escapeKaplingHtml(strBulan)} ${escapeKaplingHtml(thn)}</b> untuk gudang <b>${escapeKaplingHtml(gdg === 'ALL' ? 'Semua Gudang' : gdg)}</b>.
            </div>`;
    } else {
        let sharingBannerHtml = totalSharingQtyPm > 0
            ? `<div style="margin-top:8px; padding-top:8px; border-top:1px dashed #90caf9; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px;">
                    <span style="font-size:10px; font-weight:bold; color:#1b5e20;">
                        Sharing Sewa PM (Blok A &amp; C &bull; ${formatKgKapling(totalSharingQtyPm)} Kg &times; Rp ${KAPLING_SHARING_TARIF}):
                    </span>
                    <span style="font-size:14px; font-weight:900; color:#1b5e20; background:#e8f5e9; padding:3px 9px; border-radius:6px; border:1px solid #a5d6a7;">
                        ${formatRpKapling(totalSharingRpPm)}
                    </span>
               </div>`
            : '';

        html += `
            <div style="background:linear-gradient(135deg, #e3f2fd, #bbdefb); border:1px solid #90caf9; border-radius:8px; padding:12px 14px; margin-bottom:15px;">
                <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
                    <div>
                        <div style="font-size:10px; color:#1565c0; font-weight:bold; letter-spacing:0.5px; text-transform:uppercase;">MASUK SUPPLIER (${escapeKaplingHtml(strBulan)} ${escapeKaplingHtml(thn)})</div>
                        <div style="font-size:11px; color:#455a64; margin-top:2px;">
                            Gudang: <b>${escapeKaplingHtml(gdg === 'ALL' ? 'Semua Gudang' : gdg)}</b> &bull; ${filtered.length} Transaksi &bull; ${sortedBlok.length} Blok
                        </div>
                    </div>
                    <div style="text-align:right;">
                        <div style="font-size:18px; font-weight:bold; color:#0d47a1;">${formatKgKapling(grandTotal)} <span style="font-size:11px; font-weight:normal;">Kg</span></div>
                    </div>
                </div>
                ${sharingBannerHtml}
            </div>`;

        sortedBlok.forEach((blok, bIdx) => {
            let d = groupedBlok[blok];
            let listPakan = Object.values(d.pakanMap).sort((a, b) => b.totalQty - a.totalQty);
            let blokSharingRp = Math.round(d.sharingQty * KAPLING_SHARING_TARIF);
            let isBlokSharing = d.sharingQty > 0;

            let pakanRowsHtml = listPakan.map((p, pIdx) => {
                let safePakanId = `det_kap_${bIdx}_${pIdx}`;
                let pakanSharingRp = Math.round(p.sharingQty * KAPLING_SHARING_TARIF);

                let detRows = p.rincian.map(r => {
                    let tglStr = formatTglPendekKapling(r.tanggal);
                    let rpChip = r.eligible
                        ? `<span style="color:#15803d; font-weight:700; margin-left:6px;">(${formatRpKapling(r.qty * KAPLING_SHARING_TARIF)})</span>`
                        : '';
                    return `
                        <div style="display:flex; justify-content:space-between; font-size:10px; color:#64748b; padding:2px 0; gap:8px;">
                            <span>&bull; ${escapeKaplingHtml(tglStr)} (${escapeKaplingHtml(r.supplier)})</span>
                            <span style="font-weight:600; white-space:nowrap;">${formatKgKapling(r.qty)} ${escapeKaplingHtml(p.satuan)}${rpChip}</span>
                        </div>`;
                }).join('');

                let pakanSharingLine = p.sharingQty > 0
                    ? `<div style="font-size:10px; font-weight:700; color:#15803d; margin-top:1px;">${formatRpKapling(pakanSharingRp)}</div>`
                    : '';

                return `
                    <div style="margin-bottom:8px; padding-bottom:8px; border-bottom:1px solid #f1f5f9;">
                        <div style="display:flex; justify-content:space-between; align-items:center; cursor:pointer; gap:8px;" onclick="let el=document.getElementById('${safePakanId}'); if(el) el.classList.toggle('hidden');">
                            <div>
                                <strong style="font-size:13px; color:#1e293b;">${escapeKaplingHtml(p.pakan)}</strong>
                                <div style="font-size:10px; color:#64748b; margin-top:2px;">
                                    <span style="background:#e0f2fe; color:#0369a1; padding:2px 6px; border-radius:4px; font-weight:bold; font-size:9px;">${p.countTrx}x kiriman</span>
                                    <span style="color:#94a3b8; font-size:9px; margin-left:4px;">(klik untuk rincian)</span>
                                </div>
                            </div>
                            <div style="text-align:right; flex-shrink:0;">
                                <span style="font-weight:bold; color:#1565c0; font-size:14px;">${formatKgKapling(p.totalQty)}</span>
                                <span style="font-size:10px; color:#64748b;">${escapeKaplingHtml(p.satuan)}</span>
                                ${pakanSharingLine}
                            </div>
                        </div>
                        <div id="${safePakanId}" class="hidden" style="margin-top:6px; padding:6px 10px; background:#f8fafc; border-radius:6px; border-left:3px solid #38bdf8;">
                            ${detRows}
                        </div>
                    </div>`;
            }).join('');

            let headerSharingSub = isBlokSharing
                ? `<div style="font-size:11px; font-weight:800; color:#1b5e20; margin-top:2px;">
                        ${gdg === 'ALL' && d.sharingQty !== d.total ? `Sharing PM (${formatKgKapling(d.sharingQty)} Kg): ` : 'Sharing: '}${formatRpKapling(blokSharingRp)}
                   </div>`
                : '';

            html += `
                <div class="rekap-card" style="border-left: 4px solid ${isBlokSharing ? '#2e7d32' : '#1565c0'}; padding: 0; overflow: hidden; margin-bottom: 12px; border-radius:8px; box-shadow:0 1px 3px rgba(0,0,0,0.05);">
                    <div style="background:${isBlokSharing ? '#f1f8e9' : '#e3f2fd'}; padding:10px 14px; display:flex; justify-content:space-between; align-items:center; gap:8px;">
                        <div>
                            <strong style="font-size:14px; color:${isBlokSharing ? '#1b5e20' : '#1565c0'};">${escapeKaplingHtml(blok)}</strong>
                            <span style="font-size:10px; margin-left:6px; background:#fff; padding:2px 6px; border-radius:10px; font-weight:bold; color:${isBlokSharing ? '#2e7d32' : '#1976d2'};">${listPakan.length} pakan &bull; ${d.countTrx} kiriman</span>
                        </div>
                        <div style="text-align:right; flex-shrink:0;">
                            <div style="font-size:14px; font-weight:bold; color:${isBlokSharing ? '#1b5e20' : '#1565c0'};">${formatKgKapling(d.total)} Kg</div>
                            ${headerSharingSub}
                        </div>
                    </div>
                    <div style="padding:12px; background:#fff;">${pakanRowsHtml}</div>
                </div>`;
        });
    }

    listContainer.innerHTML = html;
}

function buildLapKaplingPdfHtml(report, tglCetakStr) {
    let strBulan = escapeKaplingHtml(report.strBulan || report.bulan || '-');
    let tahun = escapeKaplingHtml(report.tahun || '-');
    let tglCetak = escapeKaplingHtml(tglCetakStr || '-');
    let tarif = report.tarif || KAPLING_SHARING_TARIF;

    let blokA = report.sections.find(s => s.blok === 'Blok A') || { totalKg: 0, countTrx: 0, totalSharing: 0, pakanList: [], rincian: [] };
    let blokC = report.sections.find(s => s.blok === 'Blok C') || { totalKg: 0, countTrx: 0, totalSharing: 0, pakanList: [], rincian: [] };

    let totalFeedRows = report.sections.reduce((acc, s) => acc + Math.max(1, s.pakanList.length), 0);
    let compactCellPad = totalFeedRows > 13 ? '3.5px 6px' : '5px 7px';
    let tableFontSize = totalFeedRows > 13 ? '9.5px' : '10px';

    // Halaman 1: Tabel Rekap per Blok & Jenis Pakan
    let rekapBodyHtml = '';
    report.sections.forEach(sec => {
        rekapBodyHtml += `
            <tr style="background:#dbeafe; color:#1e3a8a; font-weight:bold;">
                <td colspan="6" style="padding:5px 7px; border:1px solid #cbd5e1; color:#1e3a8a;">AREA PENYIMPANAN: ${escapeKaplingHtml(sec.blok.toUpperCase())} (CABANG PM)</td>
            </tr>`;

        if (sec.pakanList.length === 0) {
            rekapBodyHtml += `
                <tr style="background:#ffffff; color:#64748b;">
                    <td colspan="6" style="padding:${compactCellPad}; text-align:center; font-style:italic; border:1px solid #cbd5e1;">Tidak ada barang masuk supplier di ${escapeKaplingHtml(sec.blok)} pada periode ini.</td>
                </tr>`;
        } else {
            sec.pakanList.forEach((p, idx) => {
                rekapBodyHtml += `
                    <tr style="background:${idx % 2 === 1 ? '#f8fafc' : '#ffffff'}; color:#1e293b;">
                        <td style="padding:${compactCellPad}; text-align:center; border:1px solid #cbd5e1;">${idx + 1}</td>
                        <td style="padding:${compactCellPad}; font-weight:600; border:1px solid #cbd5e1; color:#0f172a;">${escapeKaplingHtml(p.pakan)}</td>
                        <td style="padding:${compactCellPad}; text-align:center; border:1px solid #cbd5e1;">${p.countTrx}x</td>
                        <td style="padding:${compactCellPad}; text-align:right; font-variant-numeric:tabular-nums; border:1px solid #cbd5e1;">${formatKgKapling(p.totalKg)} Kg</td>
                        <td style="padding:${compactCellPad}; text-align:right; color:#64748b; border:1px solid #cbd5e1;">Rp ${tarif}</td>
                        <td style="padding:${compactCellPad}; text-align:right; font-weight:bold; font-variant-numeric:tabular-nums; border:1px solid #cbd5e1; color:#0f172a;">${formatRpKapling(p.sharingRp)}</td>
                    </tr>`;
            });
        }

        rekapBodyHtml += `
            <tr style="background:#f1f5f9; font-weight:bold; color:#0f172a;">
                <td colspan="2" style="padding:${compactCellPad}; text-align:right; border:1px solid #cbd5e1; color:#0f172a;">Subtotal ${escapeKaplingHtml(sec.blok)}</td>
                <td style="padding:${compactCellPad}; text-align:center; border:1px solid #cbd5e1; color:#0f172a;">${sec.countTrx}x</td>
                <td style="padding:${compactCellPad}; text-align:right; font-variant-numeric:tabular-nums; border:1px solid #cbd5e1; color:#0f172a;">${formatKgKapling(sec.totalKg)} Kg</td>
                <td style="padding:${compactCellPad}; text-align:right; border:1px solid #cbd5e1; color:#0f172a;">Rp ${tarif}</td>
                <td style="padding:${compactCellPad}; text-align:right; color:#1e3a8a; font-variant-numeric:tabular-nums; border:1px solid #cbd5e1;">${formatRpKapling(sec.totalSharing)}</td>
            </tr>`;
    });

    rekapBodyHtml += `
        <tr style="background-color:#fef08a; background:#fef08a; font-weight:800; color:#0f172a; font-size:10px;">
            <td colspan="2" style="padding:7px; text-align:right; border:1.5px solid #ca8a04; background-color:#fef08a; color:#0f172a; white-space:nowrap;">GRAND TOTAL SHARING (BLOK A + BLOK C)</td>
            <td style="padding:7px; text-align:center; border:1.5px solid #ca8a04; background-color:#fef08a; color:#0f172a;">${report.grandTotalTrx}x</td>
            <td style="padding:7px; text-align:right; font-variant-numeric:tabular-nums; border:1.5px solid #ca8a04; background-color:#fef08a; color:#0f172a;">${formatKgKapling(report.grandTotalKg)} Kg</td>
            <td style="padding:7px; text-align:right; border:1.5px solid #ca8a04; background-color:#fef08a; color:#0f172a;">Rp ${tarif}</td>
            <td style="padding:7px; text-align:right; font-variant-numeric:tabular-nums; border:1.5px solid #ca8a04; background-color:#fef08a; color:#0f172a;">${formatRpKapling(report.grandTotalSharing)}</td>
        </tr>`;

    // Halaman 2+: Lampiran Rincian Barang Masuk per Blok (Blok A lalu Blok C)
    let lampiranBodyHtml = '';
    report.sections.forEach(sec => {
        lampiranBodyHtml += `
            <tr style="background:#dbeafe; color:#1e3a8a; font-weight:bold;">
                <td colspan="5" style="padding:4px 6px; border:1px solid #cbd5e1; color:#1e3a8a;">RINCIAN AREA: ${escapeKaplingHtml(sec.blok.toUpperCase())} &mdash; CABANG PM (${sec.rincian.length} Transaksi)</td>
            </tr>`;

        if (sec.rincian.length === 0) {
            lampiranBodyHtml += `
                <tr style="background:#ffffff; color:#64748b;">
                    <td colspan="5" style="padding:5px; text-align:center; font-style:italic; border:1px solid #cbd5e1;">Tidak ada rincian kiriman pada ${escapeKaplingHtml(sec.blok)}.</td>
                </tr>`;
        } else {
            sec.rincian.forEach((item, idx) => {
                lampiranBodyHtml += `
                    <tr style="background:${idx % 2 === 1 ? '#f8fafc' : '#ffffff'}; color:#1e293b;">
                        <td style="padding:3px 6px; text-align:center; border:1px solid #cbd5e1;">${idx + 1}</td>
                        <td style="padding:3px 6px; text-align:center; white-space:nowrap; border:1px solid #cbd5e1;">${escapeKaplingHtml(formatTglPendekKapling(item.tanggal))}</td>
                        <td style="padding:3px 6px; font-weight:600; border:1px solid #cbd5e1; color:#0f172a;">${escapeKaplingHtml(item.pakan)}</td>
                        <td style="padding:3px 6px; text-align:right; font-variant-numeric:tabular-nums; border:1px solid #cbd5e1;">${formatKgKapling(item.qty)} Kg</td>
                        <td style="padding:3px 6px; text-align:right; font-weight:600; font-variant-numeric:tabular-nums; border:1px solid #cbd5e1; color:#0f172a;">${formatRpKapling(item.sharingRp)}</td>
                    </tr>`;
            });
        }

        lampiranBodyHtml += `
            <tr style="background:#f1f5f9; font-weight:bold; color:#0f172a;">
                <td colspan="3" style="padding:4px 6px; text-align:right; border:1px solid #cbd5e1; color:#0f172a;">Subtotal ${escapeKaplingHtml(sec.blok)} (${sec.countTrx}x kiriman)</td>
                <td style="padding:4px 6px; text-align:right; font-variant-numeric:tabular-nums; border:1px solid #cbd5e1; color:#0f172a;">${formatKgKapling(sec.totalKg)} Kg</td>
                <td style="padding:4px 6px; text-align:right; color:#1e3a8a; font-variant-numeric:tabular-nums; border:1px solid #cbd5e1;">${formatRpKapling(sec.totalSharing)}</td>
            </tr>`;
    });

    lampiranBodyHtml += `
        <tr style="background-color:#fef08a; background:#fef08a; font-weight:800; color:#0f172a; font-size:9.5px;">
            <td colspan="3" style="padding:5.5px 6px; text-align:right; border:1.5px solid #ca8a04; background-color:#fef08a; color:#0f172a;">TOTAL LAMPIRAN (BLOK A + BLOK C)</td>
            <td style="padding:5.5px 6px; text-align:right; font-variant-numeric:tabular-nums; border:1.5px solid #ca8a04; background-color:#fef08a; color:#0f172a;">${formatKgKapling(report.grandTotalKg)} Kg</td>
            <td style="padding:5.5px 6px; text-align:right; font-variant-numeric:tabular-nums; border:1.5px solid #ca8a04; background-color:#fef08a; color:#0f172a;">${formatRpKapling(report.grandTotalSharing)}</td>
        </tr>`;

    return `
        <style>
            #cbl-kapling-pdf-print-root table {
                width: 100%;
                border-collapse: collapse;
            }
            #cbl-kapling-pdf-print-root th {
                background-color: #1e3a8a !important;
                background: #1e3a8a !important;
                color: #ffffff !important;
                border: 1px solid #172554 !important;
                font-weight: 700 !important;
                text-align: center !important;
            }
            #cbl-kapling-pdf-print-root td {
                border-color: #cbd5e1;
            }
            @media print {
                #cbl-kapling-pdf-print-root .html2pdf__page-break {
                    page-break-before: always;
                    break-before: page;
                }
            }
        </style>
        <!-- HALAMAN 1: REKAPITULASI & PENGESAHAN -->
        <div id="kapling-pdf-page-1" style="width:100%; box-sizing:border-box;">
            <!-- Kop Surat Resmi -->
            <div style="display:flex; align-items:center; justify-content:space-between; gap:10px; border-bottom:2.5px solid #1e3a8a; padding-bottom:8px; margin-bottom:12px;">
                <div style="display:flex; align-items:center; gap:10px; flex:1; min-width:0;">
                    <img src="https://raw.githubusercontent.com/wildansyif/pakan-cbl/2e732398572a6ac7d3512559c4344d40ab0902f9/Logo%20CBL.png"
                         onerror="this.style.display='none'"
                         style="height:42px; width:auto; flex-shrink:0;" alt="Logo CBL" />
                    <div style="min-width:0;">
                        <div style="font-size:14px; font-weight:bold; color:#0f172a; letter-spacing:0.3px;">PT. CITA BENGGALA LESTARI</div>
                        <div style="font-size:9px; color:#334155; font-weight:bold;">Divisi Logistik &amp; Distribusi Pakan Ternak</div>
                        <div style="font-size:8px; color:#64748b;">Cikahuripan RT.04/RW.10, Kec. Lembang, Kab. Bandung Barat 40391</div>
                    </div>
                </div>
                <div style="text-align:right; flex-shrink:0; font-size:8.5px; color:#475569;">
                    <span style="display:inline-block; background:#eff6ff; color:#1e3a8a; border:1px solid #bfdbfe; font-size:8px; font-weight:bold; padding:2px 7px; border-radius:4px; margin-bottom:3px;">
                        DOKUMEN RESMI
                    </span>
                    <div style="font-weight:bold; color:#0f172a; font-size:9.5px;">PERIODE: ${strBulan.toUpperCase()} ${tahun}</div>
                    <div>Dicetak: ${tglCetak}</div>
                </div>
            </div>

            <!-- Judul Laporan -->
            <div style="text-align:center; margin-bottom:12px;">
                <div style="font-size:13.5px; font-weight:bold; color:#0f172a; letter-spacing:0.4px; text-transform:uppercase;">
                    LAPORAN SHARING SEWA GUDANG (KAPLING)
                </div>
                <div style="font-size:9.5px; color:#475569; margin-top:2px;">
                    Cabang: <b>Gudang Pusat (PM)</b> &bull; Area Kapling: <b>Blok A &amp; Blok C</b> &bull; Tarif: <b>Rp ${tarif} / Kg Barang Masuk Supplier</b>
                </div>
            </div>

            <!-- I. Ringkasan Eksekutif -->
            <div style="margin-bottom:12px;">
                <div style="font-size:10px; font-weight:bold; color:#1e3a8a; text-transform:uppercase; letter-spacing:0.3px; margin-bottom:6px; border-left:3.5px solid #1e3a8a; padding-left:7px;">
                    I. Ringkasan Eksekutif Sharing Sewa
                </div>
                <div style="display:flex; gap:8px; width:100%; box-sizing:border-box;">
                    <div style="flex:1; background:#f8fafc; border:1px solid #cbd5e1; border-radius:6px; padding:8px 10px; box-sizing:border-box;">
                        <div style="font-size:9px; font-weight:bold; color:#475569;">Gudang / Blok A</div>
                        <div style="font-size:12px; font-weight:bold; color:#0f172a; margin-top:3px;">${formatKgKapling(blokA.totalKg)} Kg</div>
                        <div style="font-size:11px; font-weight:bold; color:#1e3a8a; margin-top:2px;">${formatRpKapling(blokA.totalSharing)}</div>
                        <div style="font-size:8.5px; color:#64748b; margin-top:2px;">${blokA.countTrx} kiriman supplier</div>
                    </div>
                    <div style="flex:1; background:#f8fafc; border:1px solid #cbd5e1; border-radius:6px; padding:8px 10px; box-sizing:border-box;">
                        <div style="font-size:9px; font-weight:bold; color:#475569;">Gudang / Blok C</div>
                        <div style="font-size:12px; font-weight:bold; color:#0f172a; margin-top:3px;">${formatKgKapling(blokC.totalKg)} Kg</div>
                        <div style="font-size:11px; font-weight:bold; color:#1e3a8a; margin-top:2px;">${formatRpKapling(blokC.totalSharing)}</div>
                        <div style="font-size:8.5px; color:#64748b; margin-top:2px;">${blokC.countTrx} kiriman supplier</div>
                    </div>
                    <div style="flex:1.15; background:#eff6ff; border:1.5px solid #1e3a8a; border-radius:6px; padding:8px 10px; box-sizing:border-box;">
                        <div style="font-size:9px; font-weight:bold; color:#1e3a8a;">Total Sharing (Blok A + C)</div>
                        <div style="font-size:14px; font-weight:bold; color:#1e3a8a; margin-top:3px;">${formatRpKapling(report.grandTotalSharing)}</div>
                        <div style="font-size:9px; font-weight:bold; color:#0f172a; margin-top:2px;">Total Volume: ${formatKgKapling(report.grandTotalKg)} Kg</div>
                        <div style="font-size:8.5px; color:#475569; margin-top:1px;">Tarif: Rp ${tarif} / Kg (${report.grandTotalTrx}x masuk)</div>
                    </div>
                </div>
            </div>

            <!-- II. Rekapitulasi per Blok & Jenis Pakan -->
            <div style="margin-bottom:10px;">
                <div style="font-size:10px; font-weight:bold; color:#1e3a8a; text-transform:uppercase; letter-spacing:0.3px; margin-bottom:6px; border-left:3.5px solid #1e3a8a; padding-left:7px;">
                    II. Rekapitulasi Barang Masuk Supplier per Blok &amp; Jenis Pakan
                </div>
                <table style="width:100%; border-collapse:collapse; font-size:${tableFontSize};">
                    <thead>
                        <tr style="background-color:#1e3a8a; color:#ffffff; text-align:center;">
                            <th style="background-color:#1e3a8a; color:#ffffff; padding:6px 7px; width:28px; text-align:center; border:1px solid #172554;">No</th>
                            <th style="background-color:#1e3a8a; color:#ffffff; padding:6px 7px; border:1px solid #172554; text-align:center;">Blok &amp; Jenis Pakan</th>
                            <th style="background-color:#1e3a8a; color:#ffffff; padding:6px 7px; width:64px; text-align:center; border:1px solid #172554;">Jml Masuk</th>
                            <th style="background-color:#1e3a8a; color:#ffffff; padding:6px 7px; width:92px; text-align:center; border:1px solid #172554;">Volume (Kg)</th>
                            <th style="background-color:#1e3a8a; color:#ffffff; padding:6px 7px; width:56px; text-align:center; border:1px solid #172554;">Tarif</th>
                            <th style="background-color:#1e3a8a; color:#ffffff; padding:6px 7px; width:112px; text-align:center; border:1px solid #172554;">Sharing Sewa (Rp)</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${rekapBodyHtml}
                    </tbody>
                </table>
            </div>

            <!-- Catatan Perhitungan -->
            <div style="background:#f8fafc; border:1px solid #cbd5e1; border-radius:6px; padding:7px 10px; margin-bottom:14px; font-size:8.5px; color:#475569; line-height:1.45;">
                <b>Catatan Perhitungan:</b> Laporan ini khusus mengakumulasikan barang masuk pembelian dari <b>Supplier</b> yang ditempatkan di <b>Cabang PM (Blok A &amp; Blok C)</b> dengan tarif sharing <b>Rp ${tarif}/Kg</b>. Transaksi non-supplier (mutasi antar-gudang, retur konsumen, koreksi stok, hasil giling, dan ongkir) tidak dimasukkan dalam perhitungan sharing. Rincian transaksi harian terlampir pada halaman berikutnya.
            </div>

            <!-- Blok Tanda Tangan Tunggal (Kepala Divisi Pakan PT CBL) -->
            <div class="avoid-break" style="display:flex; justify-content:flex-end; margin-top:8px;">
                <div style="width:230px; text-align:center; font-size:9.5px; color:#0f172a;">
                    <div style="color:#475569;">Lembang, ${tglCetak}</div>
                    <div style="font-weight:bold; margin-top:2px; color:#1e3a8a;">Kepala Divisi Pakan PT CBL</div>
                    <div style="height:48px;"></div>
                    <div style="border-top:1px solid #334155; padding-top:4px; font-size:10px; font-weight:bold; color:#0f172a;">
                        Ahmad Wildan
                    </div>
                </div>
            </div>
        </div>

        <!-- PEMISAH HALAMAN TUNGGAL (Tanpa page-break-before ganda agar Halaman 2 mulai tepat di atas) -->
        <div class="html2pdf__page-break" style="height:0px; display:block; border:none; margin:0; padding:0;"></div>

        <!-- HALAMAN 2+: LAMPIRAN RINCIAN TRANSAKSI HARIAN -->
        <div id="kapling-pdf-page-2" style="width:100%; box-sizing:border-box;">
            <div style="display:flex; justify-content:space-between; align-items:flex-end; border-bottom:2px solid #1e3a8a; padding-bottom:5px; margin-bottom:8px;">
                <div>
                    <div style="font-size:11px; font-weight:bold; color:#1e3a8a; text-transform:uppercase;">
                        LAMPIRAN: RINCIAN BARANG MASUK SUPPLIER (AUDIT TRAIL)
                    </div>
                    <div style="font-size:8.5px; color:#475569; margin-top:1px;">
                        PT. Cita Benggala Lestari &bull; Cabang PM (Blok A &amp; Blok C) &bull; Tarif Rp ${tarif}/Kg
                    </div>
                </div>
                <div style="text-align:right; font-size:8.5px; color:#0f172a; font-weight:bold;">
                    Periode: ${strBulan} ${tahun}
                </div>
            </div>

            <table style="width:100%; border-collapse:collapse; font-size:8.8px; line-height:1.25;">
                <thead>
                    <tr style="background-color:#1e3a8a; color:#ffffff; text-align:center;">
                        <th style="background-color:#1e3a8a; color:#ffffff; padding:5px 6px; width:34px; text-align:center; border:1px solid #172554;">No</th>
                        <th style="background-color:#1e3a8a; color:#ffffff; padding:5px 6px; width:82px; text-align:center; border:1px solid #172554;">Tanggal</th>
                        <th style="background-color:#1e3a8a; color:#ffffff; padding:5px 6px; text-align:center; border:1px solid #172554;">Jenis Pakan</th>
                        <th style="background-color:#1e3a8a; color:#ffffff; padding:5px 6px; width:115px; text-align:center; border:1px solid #172554;">Volume (Kg)</th>
                        <th style="background-color:#1e3a8a; color:#ffffff; padding:5px 6px; width:125px; text-align:center; border:1px solid #172554;">Sharing (Rp)</th>
                    </tr>
                </thead>
                <tbody>
                    ${lampiranBodyHtml}
                </tbody>
            </table>
        </div>
    `;
}

async function cetakLaporanKaplingPDF() {
    let elBln = document.getElementById('kapling_bulan');
    let elThn = document.getElementById('kapling_tahun');
    if (!elBln || !elThn) return;

    let bln = elBln.value;
    let thn = elThn.value;
    let namaBulan = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
    let blnIdx = parseInt(bln, 10) - 1;
    let strBulan = (blnIdx >= 0 && blnIdx < 12) ? namaBulan[blnIdx] : bln;

    let btn = document.getElementById('btn-cetak-kapling-pdf');
    let origHtml = btn ? btn.innerHTML : '';
    if (btn) {
        btn.disabled = true;
        btn.innerHTML = `<span class="material-symbols-outlined" style="font-size:15px; animation:spin 1s linear infinite;">sync</span><span>Menyiapkan...</span>`;
    }

    const restoreBtn = () => {
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = origHtml;
        }
    };

    let reportEl = null;
    try {
        let rawRows = await fetchLapKaplingMonthData(bln, thn, false);
        let { relasiKatMap, poMap } = await ensureKaplingMasterLookups(rawRows);
        let report = buildLapKaplingSharingReport(rawRows, {
            bulan: bln,
            tahun: thn,
            strBulan,
            relasiKatMap,
            poMap,
            tarif: KAPLING_SHARING_TARIF
        });

        if (report.grandTotalTrx === 0) {
            alert(`Belum ada barang masuk supplier di Cabang PM (Blok A & Blok C) untuk periode ${strBulan} ${thn}.`);
            return;
        }

        let tglCetak = new Date().toLocaleDateString('id-ID', {
            day: '2-digit',
            month: 'long',
            year: 'numeric'
        });

        let safeBulan = String(strBulan).replace(/[^a-zA-Z0-9_-]/g, '_');
        let namaFile = `Laporan_Sharing_Sewa_Gudang_PM_${safeBulan}_${thn}.pdf`;

        reportEl = document.createElement('div');
        reportEl.id = 'cbl-kapling-pdf-print-root';
        reportEl.style.cssText = 'width:726px; min-width:726px; box-sizing:border-box; padding:0; background:#ffffff; font-family:Arial, Helvetica, sans-serif; color:#0f172a; margin:0 auto; text-align:left;';
        reportEl.innerHTML = buildLapKaplingPdfHtml(report, tglCetak);
        document.body.appendChild(reportEl);

        await Promise.all(
            Array.from(reportEl.querySelectorAll('img')).map(img =>
                img.complete ? Promise.resolve() : new Promise(res => {
                    img.onload = res;
                    img.onerror = res;
                    setTimeout(res, 1500);
                })
            )
        );

        let prevScrollX = typeof window !== 'undefined' ? (window.scrollX || window.pageXOffset || 0) : 0;
        let prevScrollY = typeof window !== 'undefined' ? (window.scrollY || window.pageYOffset || 0) : 0;

        if (typeof html2pdf !== 'undefined') {
            if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
                window.scrollTo(0, 0);
                await new Promise(r => setTimeout(r, 50));
            }
            let renderScale = reportEl.scrollHeight > 5500 ? 1.5 : 2;
            let opt = {
                margin: [8, 8, 8, 8],
                filename: namaFile,
                image: { type: 'jpeg', quality: 0.96 },
                html2canvas: {
                    scale: renderScale,
                    useCORS: true,
                    logging: false,
                    scrollX: 0,
                    scrollY: 0,
                    windowWidth: Math.max(820, typeof window !== 'undefined' ? window.innerWidth : 820)
                },
                pagebreak: { mode: ['css', 'legacy'], avoid: ['.avoid-break', 'tr'] },
                jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' }
            };
            try {
                await html2pdf().set(opt).from(reportEl).save();
            } finally {
                if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
                    window.scrollTo(prevScrollX, prevScrollY);
                }
            }
        } else {
            let printWin = window.open('', '_blank', 'width=900,height=700');
            if (printWin) {
                printWin.document.write(
                    '<!DOCTYPE html><ht' + 'ml><he' + 'ad><title>' + escapeKaplingHtml(namaFile) + '</title></he' + 'ad>' +
                    '<bo' + 'dy style="margin:0;padding:12px;">' + reportEl.outerHTML + '</bo' + 'dy></ht' + 'ml>'
                );
                printWin.document.close();
                printWin.focus();
                setTimeout(() => { printWin.print(); }, 350);
            } else {
                alert('Popup diblokir browser dan library PDF belum termuat.');
            }
        }
    } catch (e) {
        console.error('Gagal cetak PDF Lap. Kapling:', e);
        alert('Gagal mencetak laporan kapling: ' + (e && e.message ? e.message : e));
    } finally {
        if (reportEl && reportEl.parentNode) {
            document.body.removeChild(reportEl);
        }
        restoreBtn();
    }
}

if (typeof window !== 'undefined') {
    window.formatNamaBlok = formatNamaBlok;
    window.renderLapKapling = renderLapKapling;
    window.cetakLaporanKaplingPDF = cetakLaporanKaplingPDF;
    window.isKaplingSupplierMasuk = isKaplingSupplierMasuk;
    window.buildLapKaplingSharingReport = buildLapKaplingSharingReport;
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
        KAPLING_SHARING_TARIF,
        KAPLING_SHARING_CABANG,
        KAPLING_SHARING_BLOKS,
        normalizeCabangKapling,
        formatNamaBlok,
        isSharingEligibleKapling,
        buildRelasiKategoriMapKapling,
        isKaplingSupplierMasuk,
        resolveKaplingSupplierName,
        buildLapKaplingSharingReport,
        buildLapKaplingPdfHtml
    };
}
