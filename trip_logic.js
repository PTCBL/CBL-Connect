// ====================================================================
// TRIP_LOGIC.JS - SISTEM OPERASIONAL PENGIRIMAN, DRIVER PORTAL & REKAP INSENTIF
// PT Cita Benggala Lestari (CBL Connect)
// Versi: 2.0 (Driver-Led, Multi-Hop GPS Estafet & Solusi A Toples Jarak)
// ====================================================================

// 1. Konstanta Utama
const LAT_GUDANG_CBL = -6.80173;
const LNG_GUDANG_CBL = 107.61377;
const KAPASITAS_PICKUP_NORMAL = 1500; // Kg
const UANG_SOLAR_TRUK_PER_TITIK = 100000; // Rp / Titik
const TARIF_INSENTIF_TOTAL_PICKUP = 15; // Rp / Kg Normal (mulai 01 Jan 2027)
const TARIF_INSENTIF_TRANSISI_DES2026 = 10; // Rp / Kg Transisi (01 - 31 Des 2026)
const TARIF_MUAT_BONGKAR_TRUK = 15; // Alias kompatibilitas lama
const TARIF_BONGKAR_MASUK_SUPPLIER = 15;
const CUTOFF_SHARING_KRU_DATE = '2026-12-01'; // Sebelum tanggal ini dinolkan di tabungan baru
const TRANSISI_SHARING_15_DATE = '2027-01-01'; // Mulai 01 Jan 2027 penuh Rp 15/kg
const KLAIM_KRU_ARMADA_SENTINEL = '__KLAIM_KRU__'; // Penyimpanan cloud pencairan per-kru

function getTarifSharingKruPerKg(tanggalStr) {
    let tgl = String(tanggalStr || '').trim();
    if (!tgl || tgl < CUTOFF_SHARING_KRU_DATE) return 0;
    if (tgl < TRANSISI_SHARING_15_DATE) return TARIF_INSENTIF_TRANSISI_DES2026; // Rp 10/kg (Des 2026)
    return TARIF_INSENTIF_TOTAL_PICKUP; // Rp 15/kg (Mulai Jan 2027)
}
window.getTarifSharingKruPerKg = getTarifSharingKruPerKg;

function parseManifestSafe(tr) {
    if (!tr) return [];
    if (Array.isArray(tr.manifest_items)) return tr.manifest_items;
    if (typeof tr.manifest_items === 'string') {
        try {
            let parsed = JSON.parse(tr.manifest_items);
            return Array.isArray(parsed) ? parsed : [];
        } catch (e) { return []; }
    }
    return [];
}
window.parseManifestSafe = parseManifestSafe;

function isNamaRelasiMutasiInternal(relasiName, catatan = '', status = '') {
    let stLow = String(status || '').trim().toLowerCase();
    if (stLow.includes('mutasi') || stLow.includes('masuk')) return true;
    let rLow = String(relasiName || '').trim().toLowerCase();
    let cLow = String(catatan || '').trim().toLowerCase();
    if (!rLow) return false;
    // Pakai logika mutasi bawaan sistem (sama persis dengan bapera_logic.js & isInternalMutasiAtauGilingPayload, tanpa patokan master_relasi)
    if (cLow.includes('[auto mutasi]') || cLow.includes('koreksi mandiri') || cLow.includes('mutasi')) return true;
    let internalList = [
        'kandang', 'kandang pm', 'kandang spn', 'kandang rph', 'spn', 'pm', 'rph',
        'pembibitan', 'cibulakan', 'gudang', 'gudang pm', 'gudang spn', 'gudang rph',
        'mutasi', 'kapalang', 'dewasa', 'jantan', 'betina', 'pedet', 'isolasi',
        'kerbau', 'bunting', 'bx', 'domba', 'kambing', 'sapi campur',
        'rd', 'rl', 'darbun', 'laktasi'
    ];
    if (internalList.includes(rLow)) return true;
    if (rLow.startsWith('koreksi') || rLow.includes('mutasi') || rLow.includes('giling') || /^(rl|rd)\s+/i.test(rLow)) return true;
    return false;
}
window.isNamaRelasiMutasiInternal = isNamaRelasiMutasiInternal;

function getTripMetaInfo(tr) {
    let manifest = parseManifestSafe(tr);
    let first = manifest[0] || {};
    let cabangRaw = String(tr?.cabang || first.cabang || 'PM').trim().toUpperCase().replace('/', '');
    if (!['PM', 'SPN', 'RPH'].includes(cabangRaw)) cabangRaw = 'PM';

    let isBongkarMasuk = Boolean(first._is_bongkar_masuk || tr?.armada === 'Bongkar Masuk');
    let isMutasiFlag = Boolean(first._is_mutasi);
    if (!isMutasiFlag && !isBongkarMasuk) {
        let rels = manifest.map(m => m.relasi).filter(Boolean);
        if (rels.length > 0 && rels.every(r => isNamaRelasiMutasiInternal(r, tr?.catatan || ''))) {
            isMutasiFlag = true;
        } else if (rels.length === 0 && isNamaRelasiMutasiInternal(tr?.catatan || '', tr?.catatan || '')) {
            isMutasiFlag = true;
        }
    }

    let tanpaKru = Boolean(first._tanpa_kru);
    let kruIdsExplicit = Array.isArray(first._kru_ids)
        ? [...new Set(first._kru_ids.map(Number).filter(n => !isNaN(n) && n > 0))]
        : null;

    return {
        cabang: cabangRaw,
        isMutasi: isMutasiFlag,
        isBongkarMasuk: isBongkarMasuk,
        tanpaKru: tanpaKru,
        kruIdsExplicit: kruIdsExplicit,
        kruSetBy: first._kru_set_by || '',
        kruSetAt: first._kru_set_at || '',
        doGroupId: first._do_group_id || '',
        alamat: first._alamat || '',
        selesaiDarurat: Boolean(first._selesai_darurat),
        daruratAlasan: first._darurat_alasan || '',
        daruratOleh: first._darurat_oleh || '',
        orangLuarCount: Math.max(0, parseInt(first._orang_luar_count || 0, 10) || 0),
        kruHistory: Array.isArray(first._kru_history) ? first._kru_history : []
    };
}
window.getTripMetaInfo = getTripMetaInfo;

function getTripEffectiveDivisor(tr) {
    let meta = getTripMetaInfo(tr);
    let nKru = getTripKruIds(tr).length;
    let extra = meta.isBongkarMasuk ? (meta.orangLuarCount || 0) : 0;
    return Math.max(1, nKru + extra);
}
window.getTripEffectiveDivisor = getTripEffectiveDivisor;

// Tarif upah bongkar muat: Khusus Gudang PM mulai 2027-01-01 = Rp 25/kg; Des 2026 & gudang lain (SPN/RPH) tetap Rp 30/kg
function getTarifBongkarMasukPerKg(cabang, tanggal) {
    let cab = String(cabang || 'PM').trim().toUpperCase().replace('/', '');
    let tgl = String(tanggal || '').slice(0, 10);
    if (cab === 'PM' && tgl >= '2027-01-01') return 25;
    return 30;
}
window.getTarifBongkarMasukPerKg = getTarifBongkarMasukPerKg;

// Format ringkas jenis pakan tanpa duplikasi tonase jika hanya 1 jenis pakan
function formatPakanSummaryClean(manifestItems) {
    let items = (Array.isArray(manifestItems) ? manifestItems : []).filter(m => m && m.pakan);
    if (items.length === 0) return '';
    if (items.length === 1) return String(items[0].pakan).trim();
    let nf = new Intl.NumberFormat('id-ID');
    return items.map(m => `${m.pakan} (${nf.format(parseFloat(m.qty) || 0)} Kg)`).join(', ');
}
window.formatPakanSummaryClean = formatPakanSummaryClean;

function isRoleDefaultIkutAntar(roleStr) {
    let r = String(roleStr || '').trim().toLowerCase();
    return r.includes('sopir') || r.includes('kernek') || r.includes('driver') || r.includes('kernet');
}
window.isRoleDefaultIkutAntar = isRoleDefaultIkutAntar;

function getTripKruIds(tr) {
    if (!tr || tr.armada === KLAIM_KRU_ARMADA_SENTINEL) return [];
    let meta = getTripMetaInfo(tr);
    if (meta.tanpaKru) return [];
    let colAntar = Array.isArray(tr.kru_antar_ids) ? tr.kru_antar_ids.map(Number).filter(n => !isNaN(n) && n > 0) : [];
    let colMuat = Array.isArray(tr.kru_muat_saja_ids) ? tr.kru_muat_saja_ids.map(Number).filter(n => !isNaN(n) && n > 0) : [];
    if (colAntar.length > 0 || colMuat.length > 0) {
        return [...new Set([...colAntar, ...colMuat])];
    }
    if (Array.isArray(meta.kruIdsExplicit) && meta.kruIdsExplicit.length > 0) {
        return meta.kruIdsExplicit;
    }
    if (tr.status_trip === 'MENUNGGU_KRU') return [];

    let legacy = [];
    if (Array.isArray(tr.pekerja_muat_ids) && tr.pekerja_muat_ids.length > 0) {
        legacy.push(...tr.pekerja_muat_ids);
    }
    if (tr.sopir_user_id) legacy.push(tr.sopir_user_id);
    if (tr.kernek_1_user_id) legacy.push(tr.kernek_1_user_id);
    if (tr.kernek_2_user_id) legacy.push(tr.kernek_2_user_id);
    return [...new Set(legacy.map(Number).filter(n => !isNaN(n) && n > 0))];
}
window.getTripKruIds = getTripKruIds;

function getTripKruSplit(tr) {
    if (!tr || tr.armada === KLAIM_KRU_ARMADA_SENTINEL) return { antarIds: [], muatSajaIds: [], allIds: [] };
    let meta = getTripMetaInfo(tr);
    if (meta.tanpaKru) return { antarIds: [], muatSajaIds: [], allIds: [] };

    let colAntar = Array.isArray(tr.kru_antar_ids) ? [...new Set(tr.kru_antar_ids.map(Number).filter(n => !isNaN(n) && n > 0))] : [];
    let colMuat = Array.isArray(tr.kru_muat_saja_ids) ? [...new Set(tr.kru_muat_saja_ids.map(Number).filter(n => !isNaN(n) && n > 0))] : [];
    if (colAntar.length > 0 || colMuat.length > 0) {
        let antarSet = new Set(colAntar);
        let cleanMuat = colMuat.filter(id => !antarSet.has(id));
        return { antarIds: colAntar, muatSajaIds: cleanMuat, allIds: [...colAntar, ...cleanMuat] };
    }

    let allIds = getTripKruIds(tr);
    if (allIds.length === 0) return { antarIds: [], muatSajaIds: [], allIds: [] };

    let isMandiri = (tr.armada === 'Ambil Mandiri' || String(tr.armada || '').toLowerCase().includes('ambil'));
    if (meta.isBongkarMasuk || isMandiri) {
        return { antarIds: [], muatSajaIds: allIds, allIds };
    }

    // Fallback pintar untuk data lama sebelum kolom kru_antar_ids diisi:
    // Sopir & Kernek otomatis masuk antarIds; Petugas Gudang / Anak Kandang masuk muatSajaIds
    let users = window.tripState?.cachedUsers || [];
    let roleMap = {};
    users.forEach(u => { if (u && u.id) roleMap[Number(u.id)] = u.role || ''; });

    let antarIds = [];
    let muatSajaIds = [];
    allIds.forEach(uid => {
        if (isRoleDefaultIkutAntar(roleMap[uid])) antarIds.push(uid);
        else muatSajaIds.push(uid);
    });
    if (antarIds.length === 0) {
        // Jika tidak ada satupun sopir/kernek (misal anak kandang jadi backup), semua dianggap ikut antar
        return { antarIds: allIds, muatSajaIds: [], allIds };
    }
    return { antarIds, muatSajaIds, allIds };
}
window.getTripKruSplit = getTripKruSplit;

function getTripKruAntarIds(tr) {
    return getTripKruSplit(tr).antarIds;
}
window.getTripKruAntarIds = getTripKruAntarIds;

function isTripLayakSharingKru(tr) {
    if (!tr || tr.armada === KLAIM_KRU_ARMADA_SENTINEL) return false;
    if (!tr.tanggal || tr.tanggal < CUTOFF_SHARING_KRU_DATE) return false;
    let meta = getTripMetaInfo(tr);
    if (meta.isMutasi || meta.isBongkarMasuk) return false;

    let armLow = String(tr.armada || '').toLowerCase();
    let isMandiri = (tr.armada === 'Ambil Mandiri' || armLow.includes('ambil'));
    if (isMandiri) {
        // Ambil Mandiri di SPN & RPH ditiadakan
        if (meta.cabang === 'SPN' || meta.cabang === 'RPH') return false;
        // Jika konsumen muat sendiri (tanpa kru), tidak dapat reward
        if (meta.tanpaKru) return false;
        if (getTripKruIds(tr).length === 0) return false;
    }
    return true;
}
window.isTripLayakSharingKru = isTripLayakSharingKru;

function getEligibleKruUsersList() {
    let users = window.tripState?.cachedUsers || [];
    return users.filter(u => {
        if (!u || !u.id || !u.nama) return false;
        let r = String(u.role || '').trim().toLowerCase();
        // Kecualikan akun admin kantor / jurnal murni, karyawan nonaktif / resign, atau yang di-set FALSE di users_app.tampil_pilihan_kru
        if (r === 'admin' || r === 'admin jurnal') return false;
        if (r.includes('nonaktif') || r.includes('resign')) return false;
        if (u.tampil_pilihan_kru === false) return false;
        return true;
    }).sort((a, b) => {
        let rank = (u) => {
            let r = String(u.role || '').toLowerCase();
            if (r.includes('sopir')) return 1;
            if (r.includes('kernek')) return 2;
            if (r.includes('kru') || r.includes('kandang')) return 3;
            return 4;
        };
        return rank(a) - rank(b) || String(a.nama).localeCompare(String(b.nama));
    });
}
window.getEligibleKruUsersList = getEligibleKruUsersList;

function applyKruMetaToManifest(manifestArr, kruIds, setBy, setAt, extraMeta = {}) {
    let base = Array.isArray(manifestArr) && manifestArr.length > 0
        ? manifestArr.map(item => ({ ...item }))
        : [{ relasi: 'Konsumen', pakan: 'Pakan', qty: 0 }];
    let newCleanIds = Array.isArray(kruIds)
        ? [...new Set(kruIds.map(Number).filter(n => !isNaN(n) && n > 0))]
        : [];
    base.forEach((item, idx) => {
        if (idx === 0) {
            let prevIds = Array.isArray(item._kru_ids)
                ? [...new Set(item._kru_ids.map(Number).filter(n => !isNaN(n) && n > 0))]
                : [];
            let history = Array.isArray(item._kru_history) ? item._kru_history.map(h => ({ ...h })) : [];
            if (history.length === 0 && prevIds.length > 0) {
                history.push({
                    aksi: 'tetapkan',
                    oleh: item._kru_set_by || 'Petugas',
                    waktu: item._kru_set_at || setAt,
                    ke_ids: [...prevIds]
                });
            }

            let prevSorted = [...prevIds].sort((a, b) => a - b).join(',');
            let newSorted = [...newCleanIds].sort((a, b) => a - b).join(',');
            let isChanged = (prevSorted !== newSorted);

            if (prevIds.length === 0 && newCleanIds.length > 0) {
                history.push({
                    aksi: 'tetapkan',
                    oleh: setBy,
                    waktu: setAt,
                    ke_ids: [...newCleanIds]
                });
                item._kru_set_by = setBy;
                item._kru_set_at = setAt;
            } else if (isChanged) {
                history.push({
                    aksi: 'ubah',
                    oleh: setBy,
                    waktu: setAt,
                    dari_ids: [...prevIds],
                    ke_ids: [...newCleanIds]
                });
                item._kru_set_by = setBy;
                item._kru_set_at = setAt;
            } else if (!item._kru_set_by) {
                item._kru_set_by = setBy;
                item._kru_set_at = setAt;
            }

            item._kru_ids = newCleanIds;
            if (history.length > 0) item._kru_history = history;
            Object.assign(item, extraMeta);
        }
    });
    return base;
}

function formatKruHistoryBadgeHtml(historyArr, userDict = {}, isFullAdmin = false) {
    let hist = Array.isArray(historyArr) ? historyArr : [];
    let ubahEvents = hist.filter(h => h && h.aksi === 'ubah');
    if (ubahEvents.length === 0) return '';

    let namesOf = (ids) => {
        let arr = Array.isArray(ids) ? ids : [];
        if (arr.length === 0) return 'Kosong';
        return arr.map(id => userDict[id] || `Kru #${id}`).join(', ');
    };

    if (isFullAdmin) {
        let firstSet = hist.find(h => h && h.aksi === 'tetapkan');
        let lines = [];
        if (firstSet) {
            lines.push(`<div style="font-size:9px; color:#475569;">Awal: <b>${firstSet.oleh || '-'}</b>${firstSet.waktu ? ` (${formatJamWibSafe(firstSet.waktu)})` : ''}: ${namesOf(firstSet.ke_ids)}</div>`);
        }
        ubahEvents.forEach(ev => {
            lines.push(`<div style="font-size:9px; color:#b45309; font-weight:700;">Diubah: <b>${ev.oleh || '-'}</b>${ev.waktu ? ` (${formatJamWibSafe(ev.waktu)})` : ''}: ${namesOf(ev.dari_ids)} → ${namesOf(ev.ke_ids)}</div>`);
        });
        return `<div style="margin-top:3px; padding:3px 6px; background:#fffbeb; border:1px solid #fde68a; border-radius:5px;">${lines.join('')}</div>`;
    }

    let lastEv = ubahEvents[ubahEvents.length - 1];
    let tooltip = ubahEvents.map(ev => `${ev.oleh || '-'} (${formatJamWibSafe(ev.waktu)}): ${namesOf(ev.dari_ids)} -> ${namesOf(ev.ke_ids)}`).join(' | ');
    return `<span title="${tooltip.replace(/"/g, '&quot;')}" style="display:inline-flex; align-items:center; gap:2px; background:#fef3c7; color:#b45309; border:1px solid #fde68a; font-size:9.5px; font-weight:800; padding:1px 6px; border-radius:5px;">
        <span class="material-symbols-outlined" style="font-size:11px;">history</span>Diubah oleh ${lastEv.oleh || '-'}${lastEv.waktu ? ` (${formatJamWibSafe(lastEv.waktu)})` : ''}
    </span>`;
}
window.formatKruHistoryBadgeHtml = formatKruHistoryBadgeHtml;

async function fetchSemuaKlaimInsentifKru() {
    try {
        let url = `${SUPA_URL}/rest/v1/trip_pengiriman?armada=eq.${encodeURIComponent(KLAIM_KRU_ARMADA_SENTINEL)}&order=created_at.desc,id.desc`;
        let res = await fetch(url, {
            headers: { 'apikey': SUPA_ANON_KEY, 'Authorization': `Bearer ${SUPA_ANON_KEY}` }
        });
        if (!res.ok) return [];
        let rows = await res.json();
        return (Array.isArray(rows) ? rows : []).map(r => {
            let m = parseManifestSafe(r)[0] || {};
            return {
                id: r.id,
                user_id: Number(m.user_id || r.sopir_user_id || 0),
                nama_kru: m.nama_kru || 'Kru',
                role_kru: m.role_kru || 'kru',
                jenis_klaim: m.jenis_klaim || 'INSENTIF_MUAT', // INSENTIF_MUAT | UPAH_PANGGUL | UPAH_GILING
                nominal: Math.round(Number(m.nominal) || 0),
                total_kg: Number(m.total_kg) || 0,
                periode_start: m.periode_start || '',
                periode_end: m.periode_end || '',
                bukti_url: m.bukti_url || '',
                status: m.status || r.status_klaim || 'MENUNGGU', // MENUNGGU | CAIR | DITOLAK
                tanggal: r.tanggal || (m.tanggal_pengajuan ? m.tanggal_pengajuan.slice(0, 10) : ''),
                tanggal_pengajuan: m.tanggal_pengajuan || r.created_at || '',
                tanggal_cair: m.tanggal_cair || null,
                catatan: m.catatan || r.catatan || '',
                disetujui_oleh: m.disetujui_oleh || '',
                alasan_tolak: m.alasan_tolak || '',
                cashflow_id: m.cashflow_id || null,
                snapshot_slip: m.snapshot_slip || null,
                _raw: r
            };
        }).filter(k => k.user_id > 0 && k.nominal > 0);
    } catch (e) {
        console.warn("Gagal fetch klaim insentif kru:", e);
        return [];
    }
}
window.fetchSemuaKlaimInsentifKru = fetchSemuaKlaimInsentifKru;

// State Global Modul Pengiriman & Driver
window.tripState = {
    cachedUsers: [],
    cachedRelasiMap: {},
    cachedUnassignedTx: [],
    cachedTrips: [],
    activePeriod: 'hari_ini', // 'hari_ini', 'minggu_ini', 'bulan_ini', 'custom'
    customStartDate: '',
    customEndDate: '',

    // State Khusus Driver / Kernek
    currentArmada: 'D 8707 UE',
    selectedKernekId: null,
    currentLegOrigin: null, // { lat, lng, namaTitik }
    activeTripItem: null,   // Trip yang sedang berjalan
    selectedPartialKg: {}   // Menyimpan input bawa sebagian { [relasi]: qty }
};

// ====================================================================
// 2. KALKULASI JARAK RUTE JALAN (OSRM ROUTING & HAVERSINE FALLBACK)
// ====================================================================

// Cache memori rute OSRM agar tidak berulang kali hit API untuk koordinat yang sama
window._osrmRouteCache = window._osrmRouteCache || {};

// Hitung Jarak Garis Lurus (Haversine) dalam Km
function hitungHaversineKm(lat1, lon1, lat2, lon2) {
    if (!lat1 || !lon1 || !lat2 || !lon2) return 0;
    const R = 6371;
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLon = (lon2 - lon1) * Math.PI / 180;
    const a =
        Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
        Math.sin(dLon / 2) * Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
}

// Hitung Estimasi Jarak Jalan Realistis (dengan faktor kelok pegunungan Lembang 2.5x dari garis lurus)
function hitungEstimasiJarakRealistis(lat1, lon1, lat2, lon2) {
    let haversine = hitungHaversineKm(lat1, lon1, lat2, lon2);
    let estimasi = haversine * 2.5;
    return Math.round(estimasi * 10) / 10;
}

// Ambil Jarak Riil Jalan Raya & Estimasi Durasi Perjalanan via OSRM (Open Source Routing Machine)
async function fetchJarakDanWaktuRiil(lat1, lon1, lat2, lon2) {
    if (!lat1 || !lon1 || !lat2 || !lon2) {
        return { km: 0, menit: 0, via: 'fallback' };
    }
    let cacheKey = `${Number(lat1).toFixed(5)},${Number(lon1).toFixed(5)};${Number(lat2).toFixed(5)},${Number(lon2).toFixed(5)}`;
    if (window._osrmRouteCache[cacheKey]) {
        return window._osrmRouteCache[cacheKey];
    }

    try {
        let url = `https://router.project-osrm.org/route/v1/driving/${lon1},${lat1};${lon2},${lat2}?overview=false`;
        let res = await fetch(url, { headers: { 'Accept': 'application/json' } });
        if (res.ok) {
            let data = await res.json();
            if (data.routes && data.routes[0]) {
                let meter = data.routes[0].distance || 0;
                let detik = data.routes[0].duration || 0;
                let km = Math.round((meter / 1000) * 10) / 10;
                // Kecepatan pikap bermuatan di pegunungan Lembang: durasi OSRM + buffer 20%
                let menit = Math.max(5, Math.round((detik / 60) * 1.2));
                let result = { km, menit, via: 'osrm' };
                window._osrmRouteCache[cacheKey] = result;
                return result;
            }
        }
    } catch (e) {
        console.warn("OSRM routing offline/gagal, fallback ke estimasi jalan pegunungan:", e);
    }

    // Fallback realistis jika OSRM sedang lambat / offline
    let km = hitungEstimasiJarakRealistis(lat1, lon1, lat2, lon2);
    let menit = Math.max(5, Math.round(km * 4.5)); // ~15 km/jam di tanjakan/jalur sempit Lembang
    let result = { km, menit, via: 'fallback' };
    window._osrmRouteCache[cacheKey] = result;
    return result;
}

// Ambil Koordinat GPS HP Terkini
function getCurrentGpsPosition() {
    return new Promise((resolve) => {
        let isInsecure = (typeof window !== 'undefined' && window.isSecureContext === false);
        if (!navigator.geolocation) {
            resolve({ lat: LAT_GUDANG_CBL, lng: LNG_GUDANG_CBL, isFallback: true, errCode: 0, errMsg: 'Browser tidak mendukung GPS', isInsecure });
            return;
        }
        navigator.geolocation.getCurrentPosition(
            (pos) => {
                resolve({
                    lat: pos.coords.latitude,
                    lng: pos.coords.longitude,
                    isFallback: false,
                    errCode: 0,
                    errMsg: '',
                    isInsecure: false
                });
            },
            (err) => {
                console.warn("GPS gagal, fallback ke koordinat Gudang CBL:", err?.code, err?.message);
                resolve({
                    lat: LAT_GUDANG_CBL,
                    lng: LNG_GUDANG_CBL,
                    isFallback: true,
                    errCode: err?.code || 2,
                    errMsg: err?.message || '',
                    isInsecure
                });
            },
            { enableHighAccuracy: true, timeout: 8000, maximumAge: 10000 }
        );
    });
}

function getPanduanAktifkanGpsHtml() {
    let ua = String(navigator.userAgent || '').toLowerCase();
    let isIos = /iphone|ipad|ipod/.test(ua);
    if (isIos) {
        return `<b>Cara Aktifkan GPS di iPhone:</b><br>1. Buka <b>Pengaturan (Settings)</b> → <b>Privasi &amp; Keamanan</b> → <b>Layanan Lokasi</b> (Aktifkan).<br>2. Pilih browser (<b>Safari / Chrome</b>) → pilih <b>Saat Menggunakan Aplikasi</b>.<br>3. Kembali ke aplikasi lalu tekan <b>Coba Kunci GPS Lagi</b>.`;
    }
    return `<b>Cara Aktifkan GPS di Android (Chrome):</b><br>1. Pastikan ikon <b>Lokasi / GPS</b> di bilah atas HP menyala.<br>2. Ketuk ikon <b>setelan/gembok</b> di sebelah kiri alamat web → <b>Izin</b> → <b>Lokasi</b> → pilih <b>Izinkan</b>.<br>3. Kembali lalu tekan <b>Coba Kunci GPS Lagi</b>.`;
}

async function cekDanRenderBannerGpsDriver() {
    let banner = document.getElementById('driver-gps-permission-banner');
    let titleEl = document.getElementById('driver-gps-banner-title');
    let descEl = document.getElementById('driver-gps-banner-desc');
    if (!banner) return;

    if (window.isSecureContext === false) {
        banner.classList.remove('hidden');
        if (titleEl) titleEl.innerText = 'GPS Nonaktif di Alamat Lokal (HTTP)';
        if (descEl) descEl.innerText = 'Gunakan link HTTPS resmi CBL Connect di lapangan agar sensor GPS otomatis aktif.';
        return;
    }

    if (navigator.permissions && typeof navigator.permissions.query === 'function') {
        try {
            let st = await navigator.permissions.query({ name: 'geolocation' });
            let applyState = (state) => {
                if (state === 'granted') {
                    banner.classList.add('hidden');
                } else if (state === 'denied') {
                    banner.classList.remove('hidden');
                    if (titleEl) titleEl.innerText = 'Izin GPS Diblokir di Browser HP';
                    if (descEl) descEl.innerText = 'Tekan Aktifkan untuk melihat cara membuka izin Lokasi agar titik kandang terekam.';
                } else {
                    banner.classList.remove('hidden');
                    if (titleEl) titleEl.innerText = 'Aktifkan Izin GPS Sebelum Berangkat';
                    if (descEl) descEl.innerText = 'Tap Aktifkan sekali saja agar GPS siap mengunci lokasi kandang saat tiba.';
                }
            };
            applyState(st.state);
            st.onchange = () => applyState(st.state);
            return;
        } catch (e) { }
    }
    // Fallback untuk Safari iOS yang belum mendukung permissions.query('geolocation')
    banner.classList.remove('hidden');
}

async function mintaIzinGpsSekarang() {
    let gps = await getCurrentGpsPosition();
    let banner = document.getElementById('driver-gps-permission-banner');
    if (!gps.isFallback) {
        if (banner) banner.classList.add('hidden');
        alert('GPS berhasil aktif dan siap digunakan!');
        return;
    }
    if (gps.isInsecure) {
        alert('GPS browser HP hanya bisa aktif di link HTTPS resmi CBL Connect (bukan HTTP lokal).');
        return;
    }
    let ua = String(navigator.userAgent || '').toLowerCase();
    let isIos = /iphone|ipad|ipod/.test(ua);
    let guide = isIos
        ? 'Cara aktifkan di iPhone:\n1. Pengaturan -> Privasi & Keamanan -> Layanan Lokasi (Aktif)\n2. Pilih Safari/Chrome -> Saat Menggunakan Aplikasi\n3. Refresh halaman ini.'
        : 'Cara aktifkan di Android:\n1. Nyalakan Lokasi/GPS di bilah atas HP\n2. Ketuk ikon setelan di kiri alamat web -> Izin -> Lokasi -> Izinkan\n3. Refresh halaman ini.';
    alert(`GPS belum diizinkan atau sinyal GPS mati.\n\n${guide}`);
}

// Progressive Geotagging: Kunci koordinat kandang peternak jika belum ada
async function autoLockTitikKandang(namaRelasi, lat, lng) {
    if (!namaRelasi || !lat || !lng) return;
    let rData = window.tripState.cachedRelasiMap[namaRelasi];
    if (rData && (!rData.lat || parseFloat(rData.lat) === 0)) {
        try {
            let jarakPP = Math.round(hitungEstimasiJarakRealistis(LAT_GUDANG_CBL, LNG_GUDANG_CBL, lat, lng) * 2 * 10) / 10;
            await fetch(`${SUPA_URL}/rest/v1/master_relasi?nama=eq.${encodeURIComponent(namaRelasi)}`, {
                method: 'PATCH',
                headers: {
                    'apikey': SUPA_ANON_KEY,
                    'Authorization': `Bearer ${SUPA_ANON_KEY}`,
                    'Content-Type': 'application/json',
                    'Prefer': 'return=minimal',
                    'x-pin-karyawan': (typeof currentLoggedPin !== 'undefined' && currentLoggedPin) ? currentLoggedPin : '1234'
                },
                body: JSON.stringify({ lat: lat, lng: lng, jarak_pp_km: jarakPP })
            });
            // Update cache lokal
            if (window.tripState.cachedRelasiMap[namaRelasi]) {
                window.tripState.cachedRelasiMap[namaRelasi].lat = lat;
                window.tripState.cachedRelasiMap[namaRelasi].lng = lng;
                window.tripState.cachedRelasiMap[namaRelasi].jarak_pp_km = jarakPP;
            }
            console.log(`✅ Geotagging otomatis tersimpan untuk ${namaRelasi}`);
        } catch (e) {
            console.warn("Gagal auto-lock geotagging:", e);
        }
    }
}

// ====================================================================
// 3. AMBIL DATA DARI SUPABASE (DATA MASTER & TRANSAKSI)
// ====================================================================

async function loadMasterDataTrip() {
    try {
        let [resUsers, resRelasi] = await Promise.all([
            fetch(`${SUPA_URL}/rest/v1/users_app?select=*&order=nama.asc`, {
                headers: { 'apikey': SUPA_ANON_KEY, 'Authorization': `Bearer ${SUPA_ANON_KEY}` }
            }),
            fetch(`${SUPA_URL}/rest/v1/master_relasi?select=*`, {
                headers: { 'apikey': SUPA_ANON_KEY, 'Authorization': `Bearer ${SUPA_ANON_KEY}` }
            })
        ]);

        if (resUsers.ok) {
            window.tripState.cachedUsers = await resUsers.json();
        }
        if (resRelasi.ok) {
            let relasiArr = await resRelasi.json();
            let rMap = {};
            let rLowerMap = {};
            relasiArr.forEach(r => {
                rMap[r.nama] = r;
                if (r.nama) rLowerMap[String(r.nama).trim().toLowerCase()] = r;
            });
            window.tripState.cachedRelasiMap = rMap;
            window.tripState.cachedRelasiLowerMap = rLowerMap;
        }
    } catch (e) {
        console.error("Gagal load master data:", e);
    }
}

// Ambil Seluruh DO Pengiriman Hari Ini yang Belum Selesai Terkirim
async function fetchAntreanDOPengiriman(tanggalPilihan) {
    let tgl = tanggalPilihan || new Date().toISOString().split('T')[0];
    try {
        let [resTx, resTripsToday] = await Promise.all([
            fetch(`${SUPA_URL}/rest/v1/transaksi_pakan?tanggal=eq.${tgl}&status=ilike.%25keluar%25&order=waktu_input.asc`, {
                headers: { 'apikey': SUPA_ANON_KEY, 'Authorization': `Bearer ${SUPA_ANON_KEY}` }
            }),
            fetch(`${SUPA_URL}/rest/v1/trip_pengiriman?tanggal=eq.${tgl}`, {
                headers: { 'apikey': SUPA_ANON_KEY, 'Authorization': `Bearer ${SUPA_ANON_KEY}` }
            })
        ]);

        let allTx = resTx.ok ? await resTx.json() : [];
        let tripsToday = resTripsToday.ok ? await resTripsToday.json() : [];

        // 1. Kumpulkan relasi/order yang memiliki Ongkir Pengiriman aktif pada hari ini
        let relasiDenganOngkir = new Set();
        allTx.forEach(tx => {
            if (tx.pakan === 'Ongkir Pengiriman' && (parseFloat(tx.harga_satuan) > 0 || parseFloat(tx.qty) > 0)) {
                if (tx.relasi) relasiDenganOngkir.add(tx.relasi.trim().toLowerCase());
            }
        });

        // 2. Hitung Qty yang sudah termuat di trip-trip hari ini per relasi & per transaksi
        let terangkutMap = {}; // key: tx.id -> kg_sudah_angkut
        tripsToday.forEach(tr => {
            let items = Array.isArray(tr.manifest_items) ? tr.manifest_items : [];
            items.forEach(it => {
                if (it.tx_id) {
                    terangkutMap[it.tx_id] = (terangkutMap[it.tx_id] || 0) + (parseFloat(it.qty) || 0);
                }
            });
        });

        // 3. Saring hanya pakan yang MEMILIKI ONGKIR PENGIRIMAN & masih ada sisa
        let pendingTx = [];
        allTx.forEach(tx => {
            // Jangan masukkan baris ongkir itu sendiri ke dalam barang muat
            if (tx.pakan === 'Ongkir Pengiriman') return;

            let relasiClean = (tx.relasi || '').trim().toLowerCase();
            let catClean = (tx.catatan || '').toLowerCase();
            let hashStr = tx.hash_str || '';

            // 🔥 ABAIKAN JIKA TIDAK ADA ONGKIR PENGIRIMAN (Konsumen ambil sendiri, ambil motor, dll)
            let adaOngkirDiHash = /_ONGKIR:[1-9]/.test(hashStr);
            let punyaOngkirHariIni = relasiDenganOngkir.has(relasiClean) || adaOngkirDiHash;
            if (!punyaOngkirHariIni) {
                return; // Lewati: Tidak ada ongkir pengiriman
            }

            // Abaikan jika armada Ambil Mandiri atau catatan mengandung kata ambil / ambil sendiri
            if ((tx.armada || '').toLowerCase().includes('ambil') || catClean.includes('ambil') || catClean.includes('diambil')) {
                return;
            }

            // Abaikan pakan mutasi kandang internal sapi (hanya nama kelompok ternak internal persis)
            let isKandang = ['jantan', 'betina', 'dewasa', 'kapalang', 'pedet', 'isolasi', 'kandang', 'domba', 'bx', 'kerbau', 'bunting', 'kambing'].includes(relasiClean);
            if (isKandang) return;

            let totalOrder = parseFloat(tx.qty) || 0;
            let sudahKirim = terangkutMap[tx.id] || 0;
            let sisa = totalOrder - sudahKirim;
            if (sisa > 0.05) { // Toleransi desimal
                let clone = Object.assign({}, tx);
                clone.sisa_qty = Math.round(sisa * 10) / 10;
                pendingTx.push(clone);
            }
        });

        window.tripState.cachedUnassignedTx = pendingTx;
        return pendingTx;
    } catch (e) {
        console.error("Gagal fetch antrean DO:", e);
        return [];
    }
}

// Ambil Trip Berdasarkan Periode (Untuk Rekap & Monitoring)
async function fetchTripsByDateRange(startDate, endDate) {
    try {
        let url = `${SUPA_URL}/rest/v1/trip_pengiriman?tanggal=gte.${startDate}&tanggal=lte.${endDate}&order=tanggal.desc,created_at.desc`;
        let res = await fetch(url, {
            headers: { 'apikey': SUPA_ANON_KEY, 'Authorization': `Bearer ${SUPA_ANON_KEY}` }
        });
        if (res.ok) {
            let raw = await res.json();
            window.tripState.cachedTrips = (Array.isArray(raw) ? raw : []).filter(t => t && t.armada !== KLAIM_KRU_ARMADA_SENTINEL);
            return window.tripState.cachedTrips;
        }
    } catch (e) {
        console.error("Gagal fetch trips:", e);
    }
    return [];
}

// ====================================================================
// 4. LOGIKA PERHITUNGAN INSENTIF (FLAT RP 15/KG DIBAGI RATA KRU TRIP)
// ====================================================================

/**
 * Menghitung rincian upah bersih untuk seluruh trip periode ini.
 * Model Flat: Rp 15 / kg muat.
 * - Pick-Up: Total Rp 15 / kg dibagi rata ke kru yang bertugas di trip tersebut:
 *   * Sopir + 1 Kernek = dibagi 2 (Rp 7.5 / kg per orang)
 *   * Sopir + 2 Kernek = dibagi 3 (Rp 5 / kg per orang)
 *   * Sopir Sendiri = 100% (Rp 15 / kg)
 * - Truk: Bersih Rp 15 / kg dibagi rata ke kru muat gudang + uang solar supir (Rp 100.000 / titik).
 * - Ambil Mandiri: Bersih Rp 15 / kg dibagi rata ke kru muat gudang.
 */
function hitungAkumulasiInsentifPeriode(trips = [], users = []) {
    let userMap = {};
    users.forEach(u => {
        userMap[u.id] = {
            id: u.id,
            nama: u.nama,
            role: u.role,
            totalKgMuat: 0,      // Kg yang dibantu muat di gudang (Ambil Mandiri / Truk)
            totalKgAntar: 0,     // Kg yang diantar langsung ke peternak (Pick-Up)
            totalKgAll: 0,       // Total beban fisik yang ditangani
            upahMuatGudang: 0,   // Rupiah dari bantu muat gudang (15/kg)
            upahAntarPickup: 0,  // Rupiah dari antar pengiriman pick-up (15/kg)
            upahMuatTotal: 0,    // Gabungan seluruh insentif muat & antar (15/kg)
            uangSolarTruk: 0,    // Uang solar khusus supir truk
            totalBersih: 0,      // Total bersih yang diterima
            totalKm: 0,
            tripCount: 0,
            // Backwards-compatible aliases
            totalKgKirim: 0,
            totalKgOtot: 0,
            upahKirim: 0,
            upahOtot: 0,
            upahMuatTruk: 0,
            subsidiJarak: 0
        };
    });

    let totalKmSemuaPickup = 0;

    function getTripJumlahTitik(tr) {
        if (!tr) return 1;
        if (typeof tr.jumlah_titik !== 'undefined' && tr.jumlah_titik !== null) {
            let v = parseInt(tr.jumlah_titik);
            if (!isNaN(v) && v > 0) return v;
        }
        let m = (tr.catatan || '').match(/\[(\d+)\s*Titik\]/i);
        if (m) {
            let v = parseInt(m[1]);
            if (!isNaN(v) && v > 0) return v;
        }
        let relCount = (Array.isArray(tr.manifest_items) && tr.manifest_items.length > 0)
            ? new Set(tr.manifest_items.map(x => x.relasi).filter(Boolean)).size
            : 1;
        return Math.max(1, relCount);
    }
    window.getTripJumlahTitik = getTripJumlahTitik;

    trips.forEach(tr => {
        // Hanya hitung upah / insentif jika trip sudah SELESAI & memenuhi syarat sharing kru (cutoff >= 01 Des 2026, non-Mutasi)
        if (!tr || tr.status_trip !== 'SELESAI') return;
        if (!isTripLayakSharingKru(tr)) return;

        let tarif = getTarifSharingKruPerKg(tr.tanggal);
        if (tarif <= 0) return;

        let kruIds = getTripKruIds(tr);
        let nKru = kruIds.length;
        if (nKru <= 0) return;

        let isTruk = (tr.armada === 'Truk' || tr.armada === 'D 8749 UA' || (tr.armada || '').includes('8749'));
        let isAmbilMandiri = (tr.armada === 'Ambil Mandiri' || String(tr.armada || '').toLowerCase().includes('ambil'));
        let kg = parseFloat(tr.total_kg) || 0;
        let km = parseFloat(tr.jarak_tempuh_km) || 0;

        if (!isTruk && !isAmbilMandiri) {
            totalKmSemuaPickup += km;
        }

        let totalUpahTrip = Math.round(kg * tarif);
        let perOrang = Math.floor(totalUpahTrip / nKru);
        let sisa = totalUpahTrip - (perOrang * nKru);
        let porsiKg = Math.round(kg / nKru);

        kruIds.forEach((uid, idx) => {
            if (!userMap[uid]) return;
            let dapat = perOrang + (idx === nKru - 1 ? sisa : 0);

            if (isAmbilMandiri) {
                userMap[uid].totalKgMuat += porsiKg;
                userMap[uid].upahMuatGudang += dapat;
                userMap[uid].upahMuatTruk += dapat;
            } else {
                userMap[uid].totalKgAntar += porsiKg;
                userMap[uid].upahAntarPickup += dapat;
                userMap[uid].totalKm += km;
            }

            userMap[uid].totalKgAll += porsiKg;
            userMap[uid].totalKgKirim += porsiKg;
            userMap[uid].totalKgOtot += porsiKg;

            userMap[uid].upahMuatTotal += dapat;
            userMap[uid].upahKirim += dapat;
            userMap[uid].upahOtot += dapat;

            userMap[uid].totalBersih += dapat;
            userMap[uid].tripCount += 1;
        });
    });

    let grandTotal = Object.values(userMap).reduce((acc, u) => acc + u.totalBersih, 0);

    return {
        userMap,
        totalKmSemuaPickup,
        grandTotal,
        totalToplesJarak: 0 // Tidak ada toples jarak
    };
}

// ====================================================================
// 5. PORTAL SUPIR & KERNEK (MOBILE INTERFACE LOGIC)
// ====================================================================

// Inisialisasi Layar Khusus Supir / Kernek / Kru saat Login
async function initDriverPortal() {
    await loadMasterDataTrip();

    // 1. Update Header Nama & Role Badge Dinamis Sesuai Akun Login
    let meUser = (window.tripState.cachedUsers || []).find(u => u.nama === activeUser);
    let myRole = (meUser?.role || (typeof currentRole !== 'undefined' ? currentRole : '') || 'sopir').toLowerCase();
    let isSopirRole = myRole.includes('sopir');

    let elName = document.getElementById('driver-portal-user-name');
    let elBadge = document.getElementById('driver-portal-role-badge');
    if (elName) elName.innerText = `Halo, ${activeUser || 'Kru'}`;
    if (elBadge) {
        let roleDisplay = isSopirRole ? 'Sopir'
            : (myRole.includes('kernek') ? 'Kernek'
                : (myRole.includes('kandang') ? 'Anak Kandang'
                    : (myRole.includes('kru') ? 'Kru' : 'Petugas')));
        elBadge.innerText = roleDisplay;
    }

    // Khusus Sopir yang punya akses Log Armada & Dropdown Armada Bertugas.
    // Tombol Laporan Bensin TETAP terbuka untuk semua kru (Opsi 1: siap untuk supir backup / beli bensin).
    let navArmada = document.getElementById('nav-driver-armada');
    let btnArmadaTop = document.getElementById('btn-driver-log-armada-top');
    let armadaInfoBox = document.getElementById('driver-armada-info-box');
    let quickOpsRow = document.getElementById('driver-quick-ops-row');
    let btnBensinDompet = document.getElementById('btn-driver-bensin-dompet');

    if (navArmada) navArmada.classList.toggle('hidden', !isSopirRole);
    if (btnArmadaTop) btnArmadaTop.classList.toggle('hidden', !isSopirRole);
    if (armadaInfoBox) armadaInfoBox.style.display = isSopirRole ? 'flex' : 'none';
    if (quickOpsRow) quickOpsRow.style.display = 'flex';
    if (btnBensinDompet) btnBensinDompet.style.display = 'flex';

    // Default suggest armada awal (bebas diubah lewat dropdown & tersimpan per akun di perangkat ini)
    let myNameLower = (activeUser || '').toLowerCase();
    let defaultSuggestArmada = 'D 8707 UE';
    if (myNameLower.includes('ali') || myNameLower.includes('adi')) defaultSuggestArmada = 'D 8142 UK';
    else if (myNameLower.includes('agus')) defaultSuggestArmada = 'D 8749 UA';
    else if (myNameLower.includes('hilman')) defaultSuggestArmada = 'D 8707 UE';

    let savedArmKey = `cbl_driver_armada_${String(activeUser || 'kru').toLowerCase().replace(/\s+/g, '_')}`;
    let savedArmVal = '';
    try { savedArmVal = localStorage.getItem(savedArmKey) || ''; } catch (e) { }
    window.tripState.currentArmada = ['D 8707 UE', 'D 8142 UK', 'D 8749 UA'].includes(savedArmVal)
        ? savedArmVal
        : defaultSuggestArmada;

    let elArmadaSel = document.getElementById('driver-portal-armada-select');
    if (elArmadaSel) elArmadaSel.value = window.tripState.currentArmada;

    let elArmadaName = document.getElementById('driver-portal-armada-name');
    let elArmadaTag = document.getElementById('driver-portal-armada-tag');
    if (elArmadaName) {
        elArmadaName.innerText = isSopirRole
            ? formatArmadaShortLabel(window.tripState.currentArmada)
            : 'Semua Armada (Fleksibel per DO)';
    }
    if (elArmadaTag) {
        elArmadaTag.innerText = 'Fleksibel';
    }

    await loadDriverMonthlyStats();
    await refreshAntreanDriver();
    await loadDompetDriver();
    cekDanRenderBannerGpsDriver();

    // Heartbeat auto-sync setiap 15 detik saat berada di portal driver (jika tidak ada modal terbuka)
    if (!window._driverPortalInterval) {
        window._driverPortalInterval = setInterval(() => {
            let portalEl = document.getElementById('page-driver-portal');
            let viewOrder = document.getElementById('driver-view-order');
            let modalKru = document.getElementById('modal-pilih-kru-do');
            let modalCair = document.getElementById('modal-ajukan-cair-kru');
            let anyModalOpen = (modalKru && !modalKru.classList.contains('hidden')) || (modalCair && !modalCair.classList.contains('hidden'));
            if (portalEl && !portalEl.classList.contains('hidden') && viewOrder && !viewOrder.classList.contains('hidden') && !anyModalOpen) {
                refreshAntreanDriver(true);
            }
        }, 15000);
    }
}

function gantiArmadaAktifDriver(armadaPlat) {
    if (!armadaPlat) return;
    window.tripState.currentArmada = armadaPlat;
    try {
        let savedArmKey = `cbl_driver_armada_${String(activeUser || 'kru').toLowerCase().replace(/\s+/g, '_')}`;
        localStorage.setItem(savedArmKey, armadaPlat);
    } catch (e) { }
    let elArmadaName = document.getElementById('driver-portal-armada-name');
    if (elArmadaName) elArmadaName.innerText = formatArmadaShortLabel(armadaPlat);
    loadDriverMonthlyStats();
    let viewArmada = document.getElementById('driver-view-armada');
    if (viewArmada && !viewArmada.classList.contains('hidden') && typeof loadArmadaDriver === 'function') {
        loadArmadaDriver();
    }
}

let currentStatBulanMode = 'ini';

function switchFilterBulanDriver(mode) {
    currentStatBulanMode = mode;
    let btnIni = document.getElementById('btn-stat-bulan-ini');
    let btnLalu = document.getElementById('btn-stat-bulan-lalu');
    if (mode === 'ini') {
        if (btnIni) { btnIni.style.background = '#2563eb'; btnIni.style.color = '#ffffff'; btnIni.style.borderColor = '#2563eb'; }
        if (btnLalu) { btnLalu.style.background = '#ffffff'; btnLalu.style.color = '#475569'; btnLalu.style.borderColor = '#cbd5e1'; }
    } else {
        if (btnIni) { btnIni.style.background = '#ffffff'; btnIni.style.color = '#475569'; btnIni.style.borderColor = '#cbd5e1'; }
        if (btnLalu) { btnLalu.style.background = '#2563eb'; btnLalu.style.color = '#ffffff'; btnLalu.style.borderColor = '#2563eb'; }
    }
    loadDriverMonthlyStats(mode);
}

// Memuat Statistik Kinerja Bulanan Kru (Mendukung Filter Bulan Ini & Bulan Lalu)
async function loadDriverMonthlyStats(mode = currentStatBulanMode) {
    let meUser = (window.tripState.cachedUsers || []).find(u => u.nama === activeUser);
    if (!meUser) return;

    let now = new Date();
    let year = now.getFullYear();
    let month = now.getMonth();

    let targetDate = (mode === 'lalu') ? new Date(year, month - 1, 1) : new Date(year, month, 1);
    let tYear = targetDate.getFullYear();
    let tMonth = targetDate.getMonth();
    let pad = n => String(n).padStart(2, '0');
    let firstDay = `${tYear}-${pad(tMonth + 1)}-01`;
    let lastDateObj = new Date(tYear, tMonth + 1, 0);
    let lastDay = `${tYear}-${pad(tMonth + 1)}-${pad(lastDateObj.getDate())}`;

    let monthName = targetDate.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
    let elBulan = document.getElementById('driver-stat-bulan');
    if (elBulan) {
        elBulan.innerText = `${monthName} (${mode === 'lalu' ? 'Bulan Lalu' : 'Bulan Ini'})`;
    }

    try {
        let supaHeaders = { 'apikey': SUPA_ANON_KEY, 'Authorization': `Bearer ${SUPA_ANON_KEY}` };
        let [trips, cfRes] = await Promise.all([
            fetchTripsByDateRange(firstDay, lastDay),
            fetch(`${SUPA_URL}/rest/v1/cashflow?jenis=eq.Keluar&tanggal=gte.${firstDay}&tanggal=lte.${lastDay}`, { headers: supaHeaders })
                .then(r => r.ok ? r.json() : []).catch(() => [])
        ]);

        // Seluruh trip SELESAI bulan ini yang melibatkan kru ini (Penjualan + Mutasi + Bongkar Masuk)
        let myMonthlyTrips = (trips || []).filter(tr =>
            tr.status_trip === 'SELESAI' &&
            tr.armada !== KLAIM_KRU_ARMADA_SENTINEL &&
            getTripKruIds(tr).includes(meUser.id)
        );

        let totalRit = 0;
        let totalRitMutasi = 0;
        let totalKm = 0;
        let totalKgMuat = 0;     // Barang Keluar (Penjualan, Ambil Mandiri PM, Mutasi)
        let totalKgBongkar = 0;  // Barang Masuk (Bongkar Masuk Supplier)
        let totalEstBongkarRp = 0;

        myMonthlyTrips.forEach(tr => {
            let meta = getTripMetaInfo(tr);
            let kg = parseFloat(tr.total_kg) || 0;
            let nDiv = getTripEffectiveDivisor(tr);
            let porsiKg = Math.round(kg / nDiv);

            if (meta.isBongkarMasuk) {
                totalKgBongkar += porsiKg;
                let tarifBm = getTarifBongkarMasukPerKg(meta.cabang, tr.tanggal);
                totalEstBongkarRp += Math.floor((kg * tarifBm) / nDiv);
            } else {
                totalKgMuat += porsiKg;
                let isMandiri = (tr.armada === 'Ambil Mandiri' || String(tr.armada || '').toLowerCase().includes('ambil'));
                let ikutAntar = !isMandiri && getTripKruAntarIds(tr).includes(meUser.id);
                if (ikutAntar) {
                    totalRit += 1;
                    if (meta.isMutasi) totalRitMutasi += 1;
                    totalKm += (parseFloat(tr.jarak_tempuh_km) || 0);
                }
            }
        });
        totalKm = Math.round(totalKm * 10) / 10;

        // Hitung total biaya BBM bulan ini untuk armada aktif sopir (atau petugas terkait)
        let curArm = String(window.tripState.currentArmada || '').toUpperCase();
        let armKey = curArm.includes('8707') ? '8707' : (curArm.includes('8142') ? '8142' : (curArm.includes('8749') ? '8749' : ''));
        let totalBbm = (Array.isArray(cfRes) ? cfRes : []).reduce((sum, cf) => {
            let kat = String(cf.kategori || '').toLowerCase();
            let ket = String(cf.keterangan || '').toLowerCase();
            let rel = String(cf.relasi || '').toUpperCase();
            let isBbm = kat.includes('bbm') || kat.includes('solar') || kat.includes('bensin') || ket.includes('bensin') || ket.includes('solar') || ket.includes('pertalite') || ket.includes('pertamax');
            if (!isBbm) return sum;
            let matchArm = armKey && (rel.includes(armKey) || String(cf.keterangan || '').toUpperCase().includes(armKey));
            let matchPetugas = String(cf.petugas || '').toLowerCase() === String(activeUser || '').toLowerCase();
            if (matchArm || matchPetugas) {
                return sum + (parseFloat(cf.nominal) || 0);
            }
            return sum;
        }, 0);

        let nf = new Intl.NumberFormat('id-ID');
        let elRit = document.getElementById('driver-stat-rit');
        let elRitMutasi = document.getElementById('driver-stat-rit-mutasi');
        let elBbm = document.getElementById('driver-stat-bbm');
        let elKm = document.getElementById('driver-stat-km');
        let elBongkar = document.getElementById('driver-stat-bongkar');
        let elMuat = document.getElementById('driver-stat-muat');
        let elKg = document.getElementById('driver-stat-kg');

        if (elRit) elRit.innerText = `${nf.format(totalRit)} Rit`;
        if (elRitMutasi) elRitMutasi.innerText = totalRitMutasi > 0 ? `${totalRitMutasi} Mutasi` : '0 Mutasi';
        if (elBbm) elBbm.innerText = `Rp ${nf.format(Math.round(totalBbm))}`;
        if (elKm) elKm.innerText = `${nf.format(totalKm)} Km`;
        if (elMuat) elMuat.innerText = `${nf.format(totalKgMuat)} Kg`;
        if (elBongkar) elBongkar.innerText = `${nf.format(totalKgBongkar)} Kg`;
        let elBongkarEst = document.getElementById('driver-stat-bongkar-est');
        if (elBongkarEst) elBongkarEst.innerText = totalEstBongkarRp > 0 ? `Est. ~Rp ${nf.format(totalEstBongkarRp)} (Tunai)` : 'Est. Rp 0';
        if (elKg) elKg.innerText = `${nf.format(totalKgMuat + totalKgBongkar)} Kg`;
    } catch (err) {
        console.warn("Gagal memuat statistik bulanan kru:", err);
    }
}

// ====================================================================
// 5A. PORTAL KRU V3: STACKED ACTIVE CARDS, MULTI-DROP, PILIH KRU PER DO & SOP GPS
// ====================================================================

window._portalKruState = {
    activeGroups: [],
    waitingGroups: [],
    completedTodayGroups: [],
    selectedMultiDropKeys: new Set(),
    modalConfig: null, // { mode: 'antar'|'multidrop'|'mandiri_pm'|'edit', tripIds:[], trips:[], relasiText, armadaText, cabang, totalKg, tanggal, selectedKruIds: Set, onSaved }
    rawTripsMap: {}
};

function getSupaWriteHeaders(preferReturn = 'minimal') {
    let pin = window.currentLoggedPin || localStorage.getItem('cbl_user_pin') || (typeof currentLoggedPin !== 'undefined' && currentLoggedPin ? currentLoggedPin : '') || '1234';
    let h = {
        'apikey': SUPA_ANON_KEY,
        'Authorization': `Bearer ${SUPA_ANON_KEY}`,
        'Content-Type': 'application/json',
        'x-pin-karyawan': pin
    };
    if (preferReturn) h['Prefer'] = `return=${preferReturn}`;
    return h;
}

function formatJamWibSafe(isoStr) {
    if (!isoStr) return '-';
    try {
        let d = new Date(isoStr);
        if (isNaN(d.getTime())) return '-';
        return d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
    } catch (e) {
        return '-';
    }
}

function getCabangBadgeHtml(cabangRaw) {
    let cb = String(cabangRaw || 'PM').trim().toUpperCase();
    let cfg = cb === 'SPN'
        ? { bg: '#fef3c7', color: '#b45309', border: '#fde68a', label: 'Gudang SPN' }
        : (cb === 'RPH'
            ? { bg: '#f3e8ff', color: '#7e22ce', border: '#e9d5ff', label: 'Gudang RPH' }
            : { bg: '#eff6ff', color: '#1d4ed8', border: '#bfdbfe', label: 'Gudang PM' });
    return `<span style="background:${cfg.bg}; color:${cfg.color}; border:1px solid ${cfg.border}; font-size:9.5px; font-weight:800; padding:2px 7px; border-radius:6px; display:inline-flex; align-items:center; gap:3px;"><span class="material-symbols-outlined" style="font-size:12px;">warehouse</span>${cfg.label}</span>`;
}

function formatArmadaShortLabel(arm) {
    let a = String(arm || '').trim();
    if (!a) return '-';
    if (a.includes('8707') || a.includes('8070')) return 'D 8707 UE (Carry)';
    if (a.includes('8142')) return 'D 8142 UK (Grand Max)';
    if (a.includes('8749') || a.toLowerCase() === 'truk') return 'D 8749 UA (Truk)';
    return a;
}

function groupTripsIntoDOs(tripsList) {
    let map = new Map();
    (tripsList || []).forEach(tr => {
        let meta = getTripMetaInfo(tr);
        let manifest = parseManifestSafe(tr);
        let relList = [...new Set(manifest.map(m => m.relasi).filter(Boolean))];
        let relKey = relList.join(' + ') || tr.catatan || 'Konsumen';
        let isMandiri = (tr.armada === 'Ambil Mandiri' || String(tr.armada || '').toLowerCase().includes('ambil'));
        // Multi-Armada dengan _do_group_id sama digabung jadi 1 kartu DO
        let groupKey = meta.doGroupId
            ? `DG_${meta.doGroupId}_${tr.status_trip}`
            : (isMandiri
                ? `MND_${tr.id}`
                : `TR_${tr.id}`);

        if (!map.has(groupKey)) {
            map.set(groupKey, {
                groupKey,
                status: tr.status_trip,
                tanggal: tr.tanggal,
                cabang: meta.cabang,
                isMandiri,
                isMutasi: meta.isMutasi,
                isBongkarMasuk: meta.isBongkarMasuk,
                trips: [],
                tripIds: [],
                armadas: [],
                relasiList: [],
                itemsSummary: [],
                manifestAll: [],
                orangLuarCount: meta.orangLuarCount || 0,
                totalKg: 0,
                waktuBerangkat: tr.waktu_berangkat || null,
                waktuSelesai: tr.waktu_selesai || null,
                kruIds: getTripKruIds(tr),
                kruSetBy: meta.kruSetBy || '',
                kruSetAt: meta.kruSetAt || '',
                kruHistory: meta.kruHistory || [],
                tanpaKru: meta.tanpaKru,
                alamat: meta.alamat || ''
            });
        }
        let g = map.get(groupKey);
        g.trips.push(tr);
        g.tripIds.push(tr.id);
        if (tr.armada && !g.armadas.includes(tr.armada)) g.armadas.push(tr.armada);
        relList.forEach(r => { if (!g.relasiList.includes(r)) g.relasiList.push(r); });
        manifest.forEach(m => {
            if (m.pakan) {
                g.itemsSummary.push(`${m.pakan} (${m.qty || 0} Kg)`);
                g.manifestAll.push(m);
            }
        });
        g.totalKg += (parseFloat(tr.total_kg) || 0);
        if (!g.waktuBerangkat && tr.waktu_berangkat) g.waktuBerangkat = tr.waktu_berangkat;
        if (!g.waktuSelesai && tr.waktu_selesai) g.waktuSelesai = tr.waktu_selesai;
        if (g.kruIds.length === 0) g.kruIds = getTripKruIds(tr);
        if (!g.kruSetBy && meta.kruSetBy) g.kruSetBy = meta.kruSetBy;
        if (!g.kruSetAt && meta.kruSetAt) g.kruSetAt = meta.kruSetAt;
        if ((!g.kruHistory || g.kruHistory.length === 0) && meta.kruHistory && meta.kruHistory.length > 0) g.kruHistory = meta.kruHistory;
        if (!g.alamat && meta.alamat) g.alamat = meta.alamat;
    });

    return Array.from(map.values()).map(g => {
        if (g.relasiList.length === 0) g.relasiList = ['Konsumen'];
        g.relasiText = g.relasiList.join(' + ');
        g.armadaText = g.armadas.map(formatArmadaShortLabel).join(' + ');
        g.pakanSummary = formatPakanSummaryClean(g.manifestAll);
        g.tarifPerKg = (g.isMutasi || g.isBongkarMasuk) ? 0 : getTarifSharingKruPerKg(g.tanggal);
        g.poolRp = (g.isMutasi || g.isBongkarMasuk) ? 0 : Math.round(g.totalKg * g.tarifPerKg);
        if (!g.alamat && g.relasiList[0] && window.tripState?.cachedRelasiMap?.[g.relasiList[0]]?.alamat) {
            g.alamat = window.tripState.cachedRelasiMap[g.relasiList[0]].alamat;
        }
        return g;
    });
}

// Muat Antrean DO, Stacked Active Cards, Multi-Drop Suggest & Riwayat Hari Ini
async function refreshAntreanDriver(silent = false) {
    let activeBox = document.getElementById('driver-active-trip-box');
    let multiBox = document.getElementById('driver-multidrop-suggest-box');
    let listBox = document.getElementById('driver-order-cards-list');
    let doneBox = document.getElementById('driver-completed-today-box');
    if (!listBox) return;

    if (!silent) {
        listBox.innerHTML = `<div style="text-align:center; padding:26px; color:#64748b; font-style:italic;">Memuat antrean DO & pengantaran aktif...</div>`;
    }

    let today = new Date().toISOString().split('T')[0];
    let supaHeaders = { 'apikey': SUPA_ANON_KEY, 'Authorization': `Bearer ${SUPA_ANON_KEY}` };

    try {
        // Ambil semua trip MENUNGGU_KRU / BERANGKAT sejak cutoff + trip SELESAI hari ini
        let [resOpen, resDoneToday] = await Promise.all([
            fetch(`${SUPA_URL}/rest/v1/trip_pengiriman?tanggal=gte.${CUTOFF_SHARING_KRU_DATE}&status_trip=in.(MENUNGGU_KRU,BERANGKAT)&order=tanggal.desc,created_at.desc`, { headers: supaHeaders }),
            fetch(`${SUPA_URL}/rest/v1/trip_pengiriman?tanggal=eq.${today}&status_trip=eq.SELESAI&order=waktu_selesai.desc,created_at.desc`, { headers: supaHeaders })
        ]);

        let openTrips = resOpen.ok ? await resOpen.json() : [];
        let doneTripsToday = resDoneToday.ok ? await resDoneToday.json() : [];

        // Filter out sentinel klaim, Mutasi (cukup dicatat per armada saja, tidak tampil di Portal Kru), dan Ambil Mandiri SPN/RPH
        // Bongkar Masuk yang sudah SELESAI (dicatat petugas di form Barang Masuk) tetap tampil di Selesai Hari Ini & Total Bongkar
        let filterValid = (tr) => {
            if (!tr || tr.armada === KLAIM_KRU_ARMADA_SENTINEL) return false;
            let meta = getTripMetaInfo(tr);
            if (meta.isMutasi) return false;
            let isMandiri = (tr.armada === 'Ambil Mandiri' || String(tr.armada || '').toLowerCase().includes('ambil'));
            if (isMandiri && (meta.cabang === 'SPN' || meta.cabang === 'RPH')) return false;
            return true;
        };

        openTrips = (Array.isArray(openTrips) ? openTrips : []).filter(filterValid);
        doneTripsToday = (Array.isArray(doneTripsToday) ? doneTripsToday : []).filter(filterValid);

        window._portalKruState.rawTripsMap = {};
        [...openTrips, ...doneTripsToday].forEach(t => { window._portalKruState.rawTripsMap[t.id] = t; });

        let berangkatTrips = openTrips.filter(t => t.status_trip === 'BERANGKAT');
        let menungguTrips = openTrips.filter(t => t.status_trip === 'MENUNGGU_KRU');

        let activeGroups = groupTripsIntoDOs(berangkatTrips);
        let waitingGroups = groupTripsIntoDOs(menungguTrips);
        let completedGroups = groupTripsIntoDOs(doneTripsToday);

        window._portalKruState.activeGroups = activeGroups;
        window._portalKruState.waitingGroups = waitingGroups;
        window._portalKruState.completedTodayGroups = completedGroups;

        // Bersihkan pilihan Multi-Drop yang sudah tidak ada di antrean
        let validWaitKeys = new Set(waitingGroups.map(g => g.groupKey));
        window._portalKruState.selectedMultiDropKeys.forEach(k => {
            if (!validWaitKeys.has(k)) window._portalKruState.selectedMultiDropKeys.delete(k);
        });

        renderStackedActiveDeliveryCards(activeBox, activeGroups);
        renderMultiDropSuggestBanner(multiBox, waitingGroups);
        renderWaitingDOCards(listBox, waitingGroups);
        renderCompletedTodayBox(doneBox, completedGroups);
    } catch (err) {
        console.error("Gagal memuat antrean Portal Kru:", err);
        if (!silent) {
            listBox.innerHTML = `<div style="text-align:center; padding:20px; color:#dc2626; font-size:12px;">Gagal memuat data antrean. Coba tekan Segarkan.</div>`;
        }
    }
}

function renderStackedActiveDeliveryCards(container, activeGroups) {
    if (!container) return;
    if (!activeGroups || activeGroups.length === 0) {
        container.classList.add('hidden');
        container.innerHTML = '';
        return;
    }

    let nf = new Intl.NumberFormat('id-ID');
    let userDict = {};
    (window.tripState.cachedUsers || []).forEach(u => { userDict[u.id] = u.nama; });
    let meUser = (window.tripState.cachedUsers || []).find(u => u.nama === activeUser);
    let myUserId = meUser ? Number(meUser.id) : null;

    container.classList.remove('hidden');
    container.innerHTML = `
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
            <span style="font-size:12px; font-weight:900; color:#1d4ed8; display:inline-flex; align-items:center; gap:5px;">
                <span class="material-symbols-outlined icon-spin" style="font-size:16px;">sync</span>
                SEDANG DALAM PENGANTARAN (${activeGroups.length})
            </span>
        </div>
        ${activeGroups.map((g, idx) => {
        let isInvolved = Boolean(myUserId && g.kruIds.includes(myUserId));
        let isSetByMe = Boolean(g.kruSetBy && activeUser && g.kruSetBy.toLowerCase() === activeUser.toLowerCase());
        let canEditKru = isInvolved || isSetByMe;
        let nKru = Math.max(1, g.kruIds.length);
        let perOrang = Math.floor(g.poolRp / nKru);
        let kruNames = g.kruIds.map(id => userDict[id] || `Kru #${id}`).join(', ') || 'Belum ada kru';
        let jamBerangkat = formatJamWibSafe(g.waktuBerangkat);
        let penentuInfo = g.kruSetBy
            ? `Ditetapkan oleh: <b>${g.kruSetBy}</b>${g.kruSetAt ? ` • ${formatJamWibSafe(g.kruSetAt)}` : ''}`
            : 'Kru otomatis';
        let historyBadgeActive = formatKruHistoryBadgeHtml(g.kruHistory, userDict, false);
        if (historyBadgeActive) penentuInfo += ` ${historyBadgeActive}`;

        // Cek apakah ini Multi-Drop (1 trip dengan >= 2 konsumen berbeda)
        let isMultiDrop = g.trips.length === 1 && g.relasiList.length > 1;
        let dropRowsHtml = '';

        if (isMultiDrop) {
            let singleTr = g.trips[0];
            let manifest = parseManifestSafe(singleTr);
            dropRowsHtml = `
                    <div style="background:#f8fafc; border:1px solid #cbd5e1; border-radius:10px; padding:8px; margin-top:10px;">
                        <div style="font-size:10.5px; font-weight:800; color:#1e3a8a; margin-bottom:6px; display:flex; align-items:center; gap:4px;">
                            <span class="material-symbols-outlined" style="font-size:14px;">route</span>
                            Multi-Drop (${g.relasiList.length} Titik Konsumen dalam 1 Rit):
                        </div>
                        ${g.relasiList.map((relName, rIdx) => {
                let relItems = manifest.filter(m => m.relasi === relName);
                let relKg = relItems.reduce((s, m) => s + (parseFloat(m.qty) || 0), 0);
                let isDropDone = relItems.length > 0 && relItems.every(m => m._drop_done);
                let dropTime = relItems.find(m => m._drop_time)?._drop_time;
                let rData = window.tripState.cachedRelasiMap?.[relName] || {};
                let hasGps = !!(rData.lat && rData.lng);
                let mapsLink = hasGps
                    ? `<a href="https://www.google.com/maps/dir/?api=1&destination=${rData.lat},${rData.lng}" target="_blank" style="display:inline-flex; align-items:center; gap:2px; font-size:10px; font-weight:700; color:#1d4ed8; background:#eff6ff; padding:2px 6px; border-radius:6px; text-decoration:none; border:1px solid #bfdbfe;"><span class="material-symbols-outlined" style="font-size:12px;">map</span>Maps</a>`
                    : `<span style="font-size:9.5px; color:#b45309; background:#fef3c7; padding:2px 6px; border-radius:6px; font-weight:700;">GPS belum ada</span>`;
                let escRel = encodeURIComponent(relName);
                return `
                                <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; padding:7px 8px; background:#ffffff; border:1px solid ${isDropDone ? '#bbf7d0' : '#e2e8f0'}; border-radius:8px; margin-bottom:6px;">
                                    <div style="min-width:0; flex:1;">
                                        <div style="font-size:12.5px; font-weight:800; color:#0f172a;">${rIdx + 1}. ${relName}</div>
                                        <div style="font-size:10.5px; color:#64748b; margin-top:2px; display:flex; align-items:center; gap:5px; flex-wrap:wrap;">
                                            <b>${nf.format(relKg)} Kg</b> • ${mapsLink}
                                        </div>
                                    </div>
                                    <div>
                                        ${isDropDone
                        ? `<span style="background:#dcfce7; color:#15803d; font-size:10px; font-weight:800; padding:4px 8px; border-radius:8px; display:inline-flex; align-items:center; gap:3px;"><span class="material-symbols-outlined" style="font-size:13px;">check_circle</span>Selesai ${dropTime ? formatJamWibSafe(dropTime) : ''}</span>`
                        : (isInvolved
                            ? `<button type="button" onclick="eksekusiSelesaiDanClaimDO('${g.groupKey}', '${escRel}')" style="background:linear-gradient(135deg,#16a34a,#15803d); color:#fff; border:none; padding:7px 10px; border-radius:8px; font-size:11px; font-weight:800; cursor:pointer; white-space:nowrap; display:inline-flex; align-items:center; gap:4px;"><span class="material-symbols-outlined" style="font-size:14px;">where_to_vote</span>Selesai Drop</button>`
                            : `<span style="background:#f1f5f9; color:#64748b; font-size:10px; font-weight:700; padding:4px 8px; border-radius:8px; display:inline-block;">Dalam Pengantaran</span>`)
                    }
                                    </div>
                                </div>
                            `;
            }).join('')}
                        <div style="font-size:10px; color:${isInvolved ? '#15803d' : '#64748b'}; font-weight:700; text-align:center; margin-top:4px;">
                            ${isInvolved
                    ? `Komisi masuk ke dompet (+Rp ${nf.format(perOrang)} / org) otomatis setelah seluruh titik selesai.`
                    : `Mode pantau — hanya kru terlibat yang dapat menyelesaikan pengantaran ini.`}
                        </div>
                    </div>
                `;
        } else {
            let firstRel = g.relasiList[0] || '';
            let rData = window.tripState.cachedRelasiMap?.[firstRel] || {};
            let hasGps = !!(rData.lat && rData.lng);
            let gpsNoticeHtml = hasGps
                ? `
                        <div style="margin-top:8px; display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:6px;">
                            <span style="display:inline-flex; align-items:center; gap:3px; font-size:10.5px; color:#15803d; background:#dcfce7; border:1px solid #bbf7d0; padding:4px 8px; border-radius:8px; font-weight:800;">
                                <span class="material-symbols-outlined" style="font-size:13px;">verified</span>GPS Kandang Tersimpan
                            </span>
                            <a href="https://www.google.com/maps/dir/?api=1&destination=${rData.lat},${rData.lng}" target="_blank" style="display:inline-flex; align-items:center; gap:3px; font-size:11px; font-weight:700; color:#1d4ed8; background:#eff6ff; padding:5px 10px; border-radius:8px; text-decoration:none; border:1px solid #bfdbfe;">
                                <span class="material-symbols-outlined" style="font-size:14px;">map</span>Buka Maps
                            </a>
                        </div>
                    `
                : `
                        <div style="margin-top:8px; background:#fffbeb; border:1.5px solid #f59e0b; border-radius:9px; padding:8px 10px; display:flex; align-items:flex-start; gap:7px;">
                            <span class="material-symbols-outlined" style="font-size:18px; color:#d97706; flex-shrink:0; margin-top:1px;">pin_drop</span>
                            <div style="font-size:10.5px; color:#78350f; line-height:1.35;">
                                <b style="color:#92400e;">BELUM ADA TITIK GPS KANDANG</b><br>
                                Mohon tekan tombol selesai <b>saat sudah tiba di kandang</b> agar lokasi konsumen terekam otomatis.
                            </div>
                        </div>
                    `;
            let selesaiBtnLabel = hasGps
                ? `Selesai & Claim (+Rp ${nf.format(perOrang)} / org)`
                : `Selesai, Kunci GPS & Claim (+Rp ${nf.format(perOrang)} / org)`;
            dropRowsHtml = `
                    ${gpsNoticeHtml}
                    ${isInvolved ? `
                        <button type="button" id="btn-selesai-claim-${idx}" onclick="eksekusiSelesaiDanClaimDO('${g.groupKey}', '')"
                            style="width:100%; margin-top:10px; background:linear-gradient(135deg, #16a34a, #15803d); color:#ffffff; border:none; padding:12px 14px; border-radius:10px; font-size:12.5px; font-weight:900; cursor:pointer; display:flex; align-items:center; justify-content:center; gap:6px; box-shadow:0 3px 10px rgba(22,163,74,0.28);">
                            <span class="material-symbols-outlined" style="font-size:19px;">where_to_vote</span>
                            ${selesaiBtnLabel}
                        </button>
                    ` : `
                        <div style="width:100%; margin-top:10px; background:#f1f5f9; color:#64748b; border:1px dashed #cbd5e1; padding:10px 12px; border-radius:10px; font-size:11px; font-weight:700; display:flex; align-items:center; justify-content:center; gap:6px; box-sizing:border-box;">
                            <span class="material-symbols-outlined" style="font-size:16px; color:#64748b;">visibility</span>
                            Mode Pantau — Hanya kru terlibat yang dapat menyelesaikan orderan ini
                        </div>
                    `}
                `;
        }

        return `
                <div style="background:#ffffff; border:${isInvolved ? '2px solid #2563eb' : '1.5px solid #cbd5e1'}; border-radius:14px; padding:14px; margin-bottom:10px; box-shadow:${isInvolved ? '0 4px 12px rgba(37,99,235,0.12)' : '0 2px 6px rgba(15,23,42,0.04)'};">
                    <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; flex-wrap:wrap; margin-bottom:6px;">
                        <div style="display:flex; align-items:center; gap:5px; flex-wrap:wrap;">
                            ${getCabangBadgeHtml(g.cabang)}
                            <span style="background:#dbeafe; color:#1e40af; font-size:10px; font-weight:800; padding:2px 8px; border-radius:6px; display:inline-flex; align-items:center; gap:3px;"><span class="material-symbols-outlined" style="font-size:12px;">local_shipping</span>${g.armadaText}</span>
                            ${!isInvolved ? `<span style="background:#f1f5f9; color:#475569; font-size:9.5px; font-weight:700; padding:2px 6px; border-radius:6px;">Pantauan</span>` : ''}
                        </div>
                        <span style="font-size:10.5px; font-weight:800; color:#0f766e;">Berangkat ${jamBerangkat} WIB</span>
                    </div>

                    <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px;">
                        <div>
                            <h4 style="margin:0; font-size:15.5px; font-weight:900; color:#0f172a;">${g.relasiText}</h4>
                            <div style="font-size:11px; color:#64748b; margin-top:2px;">${g.itemsSummary.slice(0, 4).join(', ')}</div>
                        </div>
                        <div style="text-align:right; flex-shrink:0;">
                            <div style="font-size:13.5px; font-weight:900; color:#15803d;">${nf.format(g.totalKg)} Kg</div>
                            <div style="font-size:10px; color:#64748b; font-weight:700;">Pool Rp ${nf.format(g.poolRp)}</div>
                        </div>
                    </div>

                    <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:8px 10px; margin-top:8px; display:flex; justify-content:space-between; align-items:center; gap:8px;">
                        <div style="font-size:11px; color:#334155;">
                            <div style="display:flex; align-items:center; gap:4px;"><span class="material-symbols-outlined" style="font-size:14px; color:#475569;">groups</span><span><b>Kru (${nKru} org):</b> ${kruNames}</span></div>
                            <div style="font-size:10px; color:#64748b; margin-top:2px;">${penentuInfo}</div>
                        </div>
                        ${canEditKru ? `
                            <button type="button" onclick="bukaModalEditKruDO('${g.groupKey}')"
                                style="background:#ffffff; color:#1d4ed8; border:1px solid #bfdbfe; padding:5px 9px; border-radius:7px; font-size:10.5px; font-weight:800; cursor:pointer; flex-shrink:0; display:inline-flex; align-items:center; gap:3px;">
                                <span class="material-symbols-outlined" style="font-size:13px;">edit</span> Ubah Kru
                            </button>
                        ` : ''}
                    </div>

                    ${dropRowsHtml}
                </div>
            `;
    }).join('')}
    `;
}

function getMultiDropEligibleArmadaKeys(waitingGroups) {
    // Kelompokkan waiting DO non-mandiri yang punya 1 armada per (tanggal + armada)
    let byArmadaDate = {};
    (waitingGroups || []).forEach(g => {
        if (g.isMandiri || g.isMutasi || g.isBongkarMasuk) return;
        if (g.armadas.length !== 1) return;
        let key = `${g.tanggal}__${g.armadas[0]}`;
        if (!byArmadaDate[key]) byArmadaDate[key] = [];
        byArmadaDate[key].push(g);
    });
    let eligibleGroupsMap = {};
    Object.entries(byArmadaDate).forEach(([k, arr]) => {
        if (arr.length >= 2) eligibleGroupsMap[k] = arr;
    });
    return eligibleGroupsMap;
}

function renderMultiDropSuggestBanner(container, waitingGroups) {
    if (!container) return;
    let eligibleMap = getMultiDropEligibleArmadaKeys(waitingGroups);
    let keys = Object.keys(eligibleMap);
    if (keys.length === 0) {
        container.classList.add('hidden');
        container.innerHTML = '';
        return;
    }

    let nf = new Intl.NumberFormat('id-ID');
    let selectedSet = window._portalKruState.selectedMultiDropKeys;
    let selectedGroups = waitingGroups.filter(g => selectedSet.has(g.groupKey));
    let totalSelKg = selectedGroups.reduce((s, g) => s + g.totalKg, 0);

    let suggestSummaries = keys.map(k => {
        let arr = eligibleMap[k];
        let arm = formatArmadaShortLabel(arr[0].armadas[0]);
        let sumKg = arr.reduce((s, g) => s + g.totalKg, 0);
        return `<b>${arm}</b> ada <b>${arr.length} DO</b> (${nf.format(sumKg)} Kg)`;
    }).join(' • ');

    container.classList.remove('hidden');
    container.innerHTML = `
        <div style="background:linear-gradient(135deg,#fffbeb,#fef3c7); border:1.5px solid #f59e0b; border-radius:12px; padding:11px 13px;">
            <div style="display:flex; align-items:flex-start; gap:8px;">
                <span class="material-symbols-outlined" style="font-size:20px; color:#d97706; margin-top:1px;">route</span>
                <div style="flex:1;">
                    <div style="font-size:12px; font-weight:900; color:#92400e;">Saran Multi-Drop (1 Rit Sekali Jalan)</div>
                    <div style="font-size:11px; color:#78350f; margin-top:2px; line-height:1.4;">
                        ${suggestSummaries}. Jika diantar barengan 1 jalan, centang 2+ DO di bawah lalu gabungkan agar terhitung <b>1 Rit</b>.
                    </div>
                </div>
            </div>
            ${selectedGroups.length >= 2 ? `
                <button type="button" onclick="bukaModalMultiDropPilihan()"
                    style="width:100%; margin-top:9px; background:linear-gradient(135deg,#d97706,#b45309); color:#ffffff; border:none; padding:10px 12px; border-radius:9px; font-size:12px; font-weight:900; cursor:pointer; display:flex; align-items:center; justify-content:center; gap:6px; box-shadow:0 2px 6px rgba(180,83,9,0.25);">
                    <span class="material-symbols-outlined" style="font-size:17px;">merge_type</span>
                    Gabung ${selectedGroups.length} DO Jadi 1 Rit (${nf.format(totalSelKg)} Kg) & Pilih Kru
                </button>
            ` : ''}
        </div>
    `;
}

function togglePilihMultiDropDO(groupKey) {
    let waitingGroups = window._portalKruState.waitingGroups || [];
    let target = waitingGroups.find(g => g.groupKey === groupKey);
    if (!target) return;

    let set = window._portalKruState.selectedMultiDropKeys;
    if (set.has(groupKey)) {
        set.delete(groupKey);
    } else {
        // Pastikan armada & tanggal sama dengan yang sudah dicentang
        if (set.size > 0) {
            let firstKey = Array.from(set)[0];
            let firstG = waitingGroups.find(g => g.groupKey === firstKey);
            if (firstG && (firstG.armadas[0] !== target.armadas[0] || firstG.tanggal !== target.tanggal)) {
                set.clear();
            }
        }
        set.add(groupKey);
    }
    renderMultiDropSuggestBanner(document.getElementById('driver-multidrop-suggest-box'), waitingGroups);
    renderWaitingDOCards(document.getElementById('driver-order-cards-list'), waitingGroups);
}

function renderWaitingDOCards(container, waitingGroups) {
    if (!container) return;
    if (!waitingGroups || waitingGroups.length === 0) {
        container.innerHTML = `
            <div style="background:#ffffff; border:1px dashed #cbd5e1; border-radius:12px; padding:26px 18px; text-align:center;">
                <span class="material-symbols-outlined" style="font-size:38px; color:#16a34a; margin-bottom:6px;">task_alt</span>
                <div style="font-size:13.5px; font-weight:800; color:#1e293b;">Antrean DO Kosong</div>
                <div style="font-size:11px; color:#64748b; margin-top:3px;">Semua orderan penjualan sudah ditentukan krunya atau sedang dalam pengantaran.</div>
            </div>
        `;
        return;
    }

    let nf = new Intl.NumberFormat('id-ID');
    let userDict = {};
    (window.tripState.cachedUsers || []).forEach(u => { userDict[u.id] = u.nama; });
    let eligibleMap = getMultiDropEligibleArmadaKeys(waitingGroups);
    let eligibleKeySet = new Set();
    Object.values(eligibleMap).forEach(arr => arr.forEach(g => eligibleKeySet.add(g.groupKey)));
    let selectedSet = window._portalKruState.selectedMultiDropKeys;

    container.innerHTML = waitingGroups.map(g => {
        let isEligibleMD = eligibleKeySet.has(g.groupKey);
        let isCheckedMD = selectedSet.has(g.groupKey);
        let hasPrefillKru = Array.isArray(g.kruIds) && g.kruIds.length > 0 && !g.isMutasi && !g.isBongkarMasuk;
        let prefillKruNames = hasPrefillKru ? g.kruIds.map(id => userDict[id] || `Kru #${id}`).join(', ') : '';
        let prefillPerOrg = hasPrefillKru ? Math.floor(g.poolRp / g.kruIds.length) : 0;
        let prefillHistoryBadge = hasPrefillKru ? formatKruHistoryBadgeHtml(g.kruHistory, userDict, false) : '';
        let prefillBoxHtml = hasPrefillKru
            ? `
                <div style="margin-top:8px; padding:7px 9px; background:#eff6ff; border:1px solid #bfdbfe; border-radius:8px; font-size:11px; color:#1e3a8a;">
                    <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; flex-wrap:wrap;">
                        <span style="display:inline-flex; align-items:center; gap:4px; font-weight:800;">
                            <span class="material-symbols-outlined" style="font-size:14px; color:#2563eb;">groups</span>
                            Kru (${g.kruIds.length} org): ${prefillKruNames}
                        </span>
                        <span style="font-size:10px; font-weight:800; color:#15803d; background:#dcfce7; padding:1px 6px; border-radius:6px;">+Rp ${nf.format(prefillPerOrg)}/org</span>
                    </div>
                    <div style="font-size:10px; color:#475569; margin-top:3px; display:flex; align-items:center; gap:5px; flex-wrap:wrap;">
                        <span>${g.kruSetBy ? `Diisi oleh: <b>${g.kruSetBy}</b>` : 'Kru sudah ditetapkan'}</span>
                        ${prefillHistoryBadge}
                    </div>
                </div>
            `
            : '';
        let tglDisp = g.tanggal ? g.tanggal.split('-').reverse().slice(0, 2).join('/') : '-';
        let firstRel = g.relasiList[0] || '';
        let rData = window.tripState.cachedRelasiMap?.[firstRel] || {};
        let hasGps = !!(rData.lat && rData.lng);
        let gpsBadge = hasGps
            ? `<a href="https://www.google.com/maps/dir/?api=1&destination=${rData.lat},${rData.lng}" target="_blank" style="display:inline-flex; align-items:center; gap:2px; font-size:10px; font-weight:700; color:#15803d; background:#dcfce7; border:1px solid #bbf7d0; padding:2px 7px; border-radius:6px; text-decoration:none;"><span class="material-symbols-outlined" style="font-size:12px;">verified</span>GPS Ada</a>`
            : `<span style="display:inline-flex; align-items:center; gap:2px; font-size:10px; font-weight:800; color:#92400e; background:#fef3c7; border:1px solid #f59e0b; padding:2px 7px; border-radius:6px;"><span class="material-symbols-outlined" style="font-size:12px;">pin_drop</span>Perlu Kunci GPS</span>`;

        let armadaBadge = g.isBongkarMasuk
            ? `<span style="background:#ccfbf1; color:#0f766e; border:1px solid #99f6e4; font-size:10px; font-weight:800; padding:2px 7px; border-radius:6px; display:inline-flex; align-items:center; gap:3px;"><span class="material-symbols-outlined" style="font-size:12px;">move_to_inbox</span>Bongkar Masuk (Catatan)</span>`
            : (g.isMutasi
                ? `<span style="background:#f3e8ff; color:#7e22ce; border:1px solid #d8b4fe; font-size:10px; font-weight:800; padding:2px 7px; border-radius:6px; display:inline-flex; align-items:center; gap:3px;"><span class="material-symbols-outlined" style="font-size:12px;">swap_horiz</span>Mutasi (${g.armadaText})</span>`
                : (g.isMandiri
                    ? `<span style="background:#fef3c7; color:#92400e; border:1px solid #fde68a; font-size:10px; font-weight:800; padding:2px 7px; border-radius:6px; display:inline-flex; align-items:center; gap:3px;"><span class="material-symbols-outlined" style="font-size:12px;">inventory_2</span>Ambil Mandiri</span>`
                    : `<span style="background:#f1f5f9; color:#334155; border:1px solid #cbd5e1; font-size:10px; font-weight:800; padding:2px 7px; border-radius:6px; display:inline-flex; align-items:center; gap:3px;"><span class="material-symbols-outlined" style="font-size:12px;">local_shipping</span>${g.armadaText}${g.trips.length > 1 ? ` (${g.trips.length} Armada)` : ''}</span>`));

        let actionsHtml = g.isBongkarMasuk
            ? `
                <div style="display:flex; gap:6px; margin-top:10px;">
                    <button type="button" onclick="bukaModalPilihKruUntukDO('${g.groupKey}', 'bongkar_masuk')"
                        style="flex:2; background:linear-gradient(135deg,#0f766e,#0d9488); color:#fff; border:none; padding:10px 10px; border-radius:9px; font-size:11.5px; font-weight:800; cursor:pointer; display:flex; align-items:center; justify-content:center; gap:5px;">
                        <span class="material-symbols-outlined" style="font-size:16px;">groups</span> Catat Kru Bongkar (Non-Dompet)
                    </button>
                    <button type="button" onclick="tandaiAmbilMandiriTanpaKru('${g.groupKey}')"
                        style="flex:1; background:#f8fafc; color:#475569; border:1px solid #cbd5e1; padding:10px 8px; border-radius:9px; font-size:11px; font-weight:800; cursor:pointer; display:flex; align-items:center; justify-content:center; gap:4px;">
                        <span class="material-symbols-outlined" style="font-size:15px;">person_off</span> Lewati
                    </button>
                </div>
            `
            : (g.isMutasi
                ? `
                    <button type="button" onclick="bukaModalPilihKruUntukDO('${g.groupKey}', 'mutasi')"
                        style="width:100%; margin-top:10px; background:linear-gradient(135deg,#7c3aed,#6d28d9); color:#fff; border:none; padding:11px 14px; border-radius:9px; font-size:12px; font-weight:800; cursor:pointer; display:flex; align-items:center; justify-content:center; gap:6px;">
                        <span class="material-symbols-outlined" style="font-size:17px;">group_add</span>
                        Catat Kru Mutasi (Non-Insentif Rp 0)
                    </button>
                `
                : (g.isMandiri
                    ? (hasPrefillKru
                        ? `
                            <div style="display:flex; gap:6px; margin-top:10px;">
                                <button type="button" onclick="mulaiAntarLangsungDenganKruDO('${g.groupKey}', true)"
                                    style="flex:2; background:linear-gradient(135deg,#16a34a,#15803d); color:#fff; border:none; padding:10px 10px; border-radius:9px; font-size:11.5px; font-weight:800; cursor:pointer; display:flex; align-items:center; justify-content:center; gap:5px;">
                                    <span class="material-symbols-outlined" style="font-size:16px;">verified</span> Konfirmasi & Claim (+Rp ${nf.format(prefillPerOrg)}/org)
                                </button>
                                <button type="button" onclick="bukaModalPilihKruUntukDO('${g.groupKey}', 'mandiri_pm')"
                                    style="flex:1; background:#ffffff; color:#1d4ed8; border:1px solid #bfdbfe; padding:10px 8px; border-radius:9px; font-size:11px; font-weight:800; cursor:pointer; display:flex; align-items:center; justify-content:center; gap:4px;">
                                    <span class="material-symbols-outlined" style="font-size:15px;">edit</span> Ubah Kru
                                </button>
                            </div>
                        `
                        : `
                            <div style="display:flex; gap:6px; margin-top:10px;">
                                <button type="button" onclick="bukaModalPilihKruUntukDO('${g.groupKey}', 'mandiri_pm')"
                                    style="flex:2; background:linear-gradient(135deg,#16a34a,#15803d); color:#fff; border:none; padding:10px 10px; border-radius:9px; font-size:11.5px; font-weight:800; cursor:pointer; display:flex; align-items:center; justify-content:center; gap:5px;">
                                    <span class="material-symbols-outlined" style="font-size:16px;">groups</span> Pilih Kru Bantu Muat & Claim
                                </button>
                                <button type="button" onclick="tandaiAmbilMandiriTanpaKru('${g.groupKey}')"
                                    style="flex:1; background:#f8fafc; color:#475569; border:1px solid #cbd5e1; padding:10px 8px; border-radius:9px; font-size:11px; font-weight:800; cursor:pointer; display:flex; align-items:center; justify-content:center; gap:4px;">
                                    <span class="material-symbols-outlined" style="font-size:15px;">person_off</span> Muat Sendiri (Rp 0)
                                </button>
                            </div>
                        `)
                    : (hasPrefillKru
                        ? `
                            <div style="display:flex; gap:6px; margin-top:10px;">
                                <button type="button" onclick="mulaiAntarLangsungDenganKruDO('${g.groupKey}', false)"
                                    style="flex:2; background:linear-gradient(135deg,#2563eb,#1d4ed8); color:#fff; border:none; padding:11px 12px; border-radius:9px; font-size:12px; font-weight:800; cursor:pointer; display:flex; align-items:center; justify-content:center; gap:6px; box-shadow:0 2px 6px rgba(37,99,235,0.22);">
                                    <span class="material-symbols-outlined" style="font-size:17px;">local_shipping</span> Mulai Antar Sekarang
                                </button>
                                <button type="button" onclick="bukaModalPilihKruUntukDO('${g.groupKey}', 'antar')"
                                    style="flex:1; background:#ffffff; color:#1d4ed8; border:1px solid #bfdbfe; padding:11px 8px; border-radius:9px; font-size:11.5px; font-weight:800; cursor:pointer; display:flex; align-items:center; justify-content:center; gap:4px;">
                                    <span class="material-symbols-outlined" style="font-size:15px;">edit</span> Ubah Kru
                                </button>
                            </div>
                        `
                        : `
                            <button type="button" onclick="bukaModalPilihKruUntukDO('${g.groupKey}', 'antar')"
                                style="width:100%; margin-top:10px; background:linear-gradient(135deg,#2563eb,#1d4ed8); color:#fff; border:none; padding:11px 14px; border-radius:9px; font-size:12.5px; font-weight:800; cursor:pointer; display:flex; align-items:center; justify-content:center; gap:6px; box-shadow:0 2px 6px rgba(37,99,235,0.22);">
                                <span class="material-symbols-outlined" style="font-size:18px;">group_add</span>
                                Pilih Kru & Mulai Antar (Pool Rp ${nf.format(g.poolRp)})
                            </button>
                        `)));

        return `
            <div style="background:#ffffff; border:${isCheckedMD ? '2px solid #f59e0b' : '1px solid #e2e8f0'}; border-radius:12px; padding:12px 14px; margin-bottom:10px; box-shadow:0 2px 5px rgba(0,0,0,0.03);">
                <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; flex-wrap:wrap; margin-bottom:6px;">
                    <div style="display:flex; align-items:center; gap:5px; flex-wrap:wrap;">
                        ${isEligibleMD ? `
                            <label style="display:inline-flex; align-items:center; gap:4px; background:${isCheckedMD ? '#fef3c7' : '#f8fafc'}; border:1px solid ${isCheckedMD ? '#f59e0b' : '#cbd5e1'}; padding:2px 7px; border-radius:6px; font-size:10px; font-weight:800; color:#92400e; cursor:pointer; margin:0;">
                                <input type="checkbox" ${isCheckedMD ? 'checked' : ''} onchange="togglePilihMultiDropDO('${g.groupKey}')" style="margin:0; accent-color:#d97706;">
                                Gabung 1 Rit
                            </label>
                        ` : ''}
                        ${getCabangBadgeHtml(g.cabang)}
                        ${armadaBadge}
                    </div>
                    <span style="font-size:10px; font-weight:700; color:#64748b;">${tglDisp}</span>
                </div>

                <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px;">
                    <div style="min-width:0; flex:1;">
                        <h4 style="margin:0; font-size:15px; font-weight:900; color:#0f172a;">${g.relasiText}</h4>
                        ${g.alamat ? `<div style="font-size:10.5px; color:#64748b; margin-top:2px; display:inline-flex; align-items:center; gap:3px;"><span class="material-symbols-outlined" style="font-size:13px; color:#ef4444;">location_on</span>${g.alamat}</div>` : ''}
                        <div style="font-size:11px; color:#475569; margin-top:4px; font-weight:600;">${g.itemsSummary.slice(0, 4).join(', ')}</div>
                    </div>
                    <div style="text-align:right; flex-shrink:0;">
                        <div style="font-size:14px; font-weight:900; color:${g.isBongkarMasuk ? '#0f766e' : (g.isMutasi ? '#7e22ce' : '#15803d')};">${nf.format(g.totalKg)} Kg</div>
                        <div style="font-size:10px; color:${g.isBongkarMasuk ? '#0f766e' : (g.isMutasi ? '#7e22ce' : '#166534')}; font-weight:700;">${g.isBongkarMasuk ? 'Upah Langsung Cair' : (g.isMutasi ? 'Non-Insentif (Rp 0)' : `@ Rp ${g.tarifPerKg}/kg`)}</div>
                        ${(!g.isBongkarMasuk && !g.isMutasi) ? `<div style="margin-top:4px;">${gpsBadge}</div>` : ''}
                    </div>
                </div>

                ${prefillBoxHtml}
                ${actionsHtml}
            </div>
        `;
    }).join('');
}

async function mulaiAntarLangsungDenganKruDO(groupKey, isMandiri = false) {
    let g = (window._portalKruState.waitingGroups || []).find(x => x.groupKey === groupKey);
    if (!g || !Array.isArray(g.kruIds) || g.kruIds.length === 0) {
        return bukaModalPilihKruUntukDO(groupKey, isMandiri ? 'mandiri_pm' : 'antar');
    }
    let nowIso = new Date().toISOString();
    let headers = getSupaWriteHeaders('minimal');
    let penentu = activeUser || 'Kru';
    try {
        let gpsStart = !isMandiri
            ? await getCurrentGpsPosition().catch(() => ({ lat: LAT_GUDANG_CBL, lng: LNG_GUDANG_CBL }))
            : null;
        for (let tr of g.trips) {
            let splitDefault = getTripKruSplit(tr);
            let antarIdsArr = isMandiri ? [] : (splitDefault.antarIds.length > 0 ? splitDefault.antarIds : g.kruIds);
            let muatIdsArr = isMandiri ? g.kruIds : splitDefault.muatSajaIds;
            let updatedManifest = applyKruMetaToManifest(
                parseManifestSafe(tr),
                g.kruIds,
                penentu,
                nowIso,
                { cabang: getTripMetaInfo(tr).cabang, _tanpa_kru: false }
            );
            let patchBody = {
                sopir_user_id: antarIdsArr[0] || g.kruIds[0] || null,
                kernek_1_user_id: antarIdsArr[1] || g.kruIds[1] || null,
                kernek_2_user_id: antarIdsArr[2] || g.kruIds[2] || null,
                kru_antar_ids: antarIdsArr,
                kru_muat_saja_ids: muatIdsArr,
                berangkat_oleh: tr.berangkat_oleh || penentu,
                manifest_items: updatedManifest,
                waktu_berangkat: tr.waktu_berangkat || nowIso
            };
            if (isMandiri) {
                patchBody.status_trip = 'SELESAI';
                patchBody.waktu_selesai = nowIso;
                patchBody.selesai_oleh = penentu;
            } else {
                patchBody.status_trip = 'BERANGKAT';
                if (gpsStart) {
                    patchBody.lat_start = gpsStart.lat;
                    patchBody.lng_start = gpsStart.lng;
                }
            }
            let resPatch = await fetch(`${SUPA_URL}/rest/v1/trip_pengiriman?id=eq.${tr.id}`, {
                method: 'PATCH',
                headers,
                body: JSON.stringify(patchBody)
            });
            if (!resPatch.ok) throw new Error("Gagal memulai pengantaran.");
        }
        if (typeof broadcastRealtimeUpdate === 'function') {
            broadcastRealtimeUpdate({
                tipe: 'TRIP_UPDATE',
                relasi: g.relasiText || 'Pengantaran',
                status: isMandiri ? 'SELESAI' : 'BERANGKAT',
                petugas: penentu,
                timestamp: Date.now()
            });
        }
        if (!isMandiri && typeof window.kirimPushNotifCBL === 'function') {
            let nfP = new Intl.NumberFormat('id-ID');
            window.kirimPushNotifCBL({
                targetRoles: ['admin'],
                excludeUserId: window.activeUserId || null,
                title: `Armada Berangkat: ${g.relasiText || 'Konsumen'}`,
                body: `${g.armadaText || '-'} (${nfP.format(g.totalKg || 0)} Kg) · Dikonfirmasi oleh ${penentu}`,
                tag: `admin-berangkat-${g.groupKey}`
            });
        }
        await refreshAntreanDriver(true);
        await loadDriverMonthlyStats();
    } catch (err) {
        alert("Gagal memproses: " + err.message);
    }
}
window.mulaiAntarLangsungDenganKruDO = mulaiAntarLangsungDenganKruDO;

function renderCompletedTodayBox(container, completedGroups) {
    if (!container) return;
    if (!completedGroups || completedGroups.length === 0) {
        container.innerHTML = '';
        return;
    }
    let nf = new Intl.NumberFormat('id-ID');
    let userDict = {};
    (window.tripState.cachedUsers || []).forEach(u => { userDict[u.id] = u.nama; });

    container.innerHTML = `
        <div style="font-size:12px; font-weight:800; color:#475569; margin-bottom:8px; display:flex; align-items:center; gap:5px;">
            <span class="material-symbols-outlined" style="font-size:16px; color:#16a34a;">verified</span>
            Selesai Hari Ini (${completedGroups.length}) — Transparansi Pembagian Kru
        </div>
        ${completedGroups.map(g => {
        let nKru = g.kruIds.length;
        let extraOL = g.isBongkarMasuk ? (g.orangLuarCount || 0) : 0;
        let nDiv = Math.max(1, nKru + extraOL);
        let perOrang = nKru > 0 ? Math.floor(g.poolRp / nKru) : 0;
        let tarifBm = g.isBongkarMasuk ? getTarifBongkarMasukPerKg(g.cabang, g.tanggal) : 0;
        let estBongkarPerOrg = g.isBongkarMasuk ? Math.floor((g.totalKg * tarifBm) / nDiv) : 0;
        let kruNames = nKru > 0
            ? g.kruIds.map(id => userDict[id] || `Kru #${id}`).join(', ') + (extraOL > 0 ? ` (+${extraOL} luar)` : '')
            : (g.tanpaKru ? 'Konsumen Muat Sendiri (Rp 0)' : '-');
        let jamRange = (g.waktuBerangkat || g.waktuSelesai)
            ? `${formatJamWibSafe(g.waktuBerangkat)} → ${formatJamWibSafe(g.waktuSelesai)}`
            : '';
        return `
                <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px; padding:10px 12px; margin-bottom:8px; font-size:11px;">
                    <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; flex-wrap:wrap;">
                        <div style="font-weight:800; color:#0f172a;">${g.relasiText} <span style="font-weight:700; color:#15803d;">(${nf.format(g.totalKg)} Kg)</span></div>
                        <div style="display:flex; align-items:center; gap:4px;">
                            ${getCabangBadgeHtml(g.cabang)}
                            <span style="background:${g.isBongkarMasuk ? '#ccfbf1' : (g.isMutasi ? '#f3e8ff' : '#dcfce7')}; color:${g.isBongkarMasuk ? '#0f766e' : (g.isMutasi ? '#7e22ce' : '#15803d')}; font-size:10px; font-weight:800; padding:2px 6px; border-radius:6px;">
                                ${g.isBongkarMasuk ? `Est. ~Rp ${nf.format(estBongkarPerOrg)}/org (Cair)` : (g.isMutasi ? 'Mutasi (Rp 0)' : (nKru > 0 ? `+Rp ${nf.format(perOrang)}/org` : 'Rp 0'))}
                            </span>
                        </div>
                    </div>
                    ${g.pakanSummary ? `<div style="font-size:10.5px; color:#334155; font-weight:600; margin-top:3px;">${g.pakanSummary}</div>` : ''}
                    <div style="color:#475569; margin-top:4px; display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                        <span style="display:inline-flex; align-items:center; gap:3px;"><span class="material-symbols-outlined" style="font-size:13px; color:#64748b;">local_shipping</span>${g.armadaText}</span>
                        ${jamRange ? `<span style="display:inline-flex; align-items:center; gap:3px;"><span class="material-symbols-outlined" style="font-size:13px; color:#0f766e;">schedule</span>${jamRange}</span>` : ''}
                    </div>
                    <div style="color:#334155; margin-top:3px; display:flex; align-items:center; gap:4px; flex-wrap:wrap;">
                        <span class="material-symbols-outlined" style="font-size:13px; color:#475569;">groups</span>
                        <span><b>Kru:</b> ${kruNames}</span>
                        ${g.kruSetBy ? `<span style="color:#64748b;"> • Oleh: ${g.kruSetBy}</span>` : ''}
                        ${formatKruHistoryBadgeHtml(g.kruHistory, userDict, false)}
                    </div>
                </div>
            `;
    }).join('')}
    `;
}

// ====================================================================
// 5B. MODAL PILIH / EDIT KRU TERLIBAT (#modal-pilih-kru-do)
// ====================================================================

async function bukaModalPilihKruDO(config) {
    let modal = document.getElementById('modal-pilih-kru-do');
    if (!modal || !config) return;

    if (!window.tripState?.cachedUsers || window.tripState.cachedUsers.length === 0) {
        await loadMasterDataTrip();
    }

    let meUser = (window.tripState.cachedUsers || []).find(u => u.nama === activeUser);
    let initIds = Array.isArray(config.initialKruIds) ? config.initialKruIds.map(Number).filter(n => n > 0) : [];
    // Jika mode baru (belum ada kru), default centang diri sendiri jika bukan admin dan bukan mutasi_form
    if (initIds.length === 0 && meUser && config.mode !== 'edit' && config.mode !== 'mutasi_form') {
        let r = String(meUser.role || '').toLowerCase();
        if (r !== 'admin' && r !== 'admin jurnal') initIds.push(meUser.id);
    }

    let userRoleMapInit = {};
    (window.tripState.cachedUsers || []).forEach(u => { if (u && u.id) userRoleMapInit[Number(u.id)] = u.role || ''; });
    let initMuatSaja = [];
    if (Array.isArray(config.initialMuatSajaIds)) {
        initMuatSaja = config.initialMuatSajaIds.map(Number).filter(n => n > 0);
    } else if (config.trips && config.trips[0] && (Array.isArray(config.trips[0].kru_antar_ids) || Array.isArray(config.trips[0].kru_muat_saja_ids)) && ((config.trips[0].kru_antar_ids || []).length > 0 || (config.trips[0].kru_muat_saja_ids || []).length > 0)) {
        initMuatSaja = getTripKruSplit(config.trips[0]).muatSajaIds;
    } else {
        initMuatSaja = initIds.filter(uid => !isRoleDefaultIkutAntar(userRoleMapInit[uid]));
    }

    window._portalKruState.modalConfig = {
        ...config,
        selectedKruIds: new Set(initIds),
        muatSajaKruIds: new Set(initMuatSaja)
    };

    let titleEl = document.getElementById('modal-kru-do-title');
    let subEl = document.getElementById('modal-kru-do-subtitle');
    let sumEl = document.getElementById('modal-kru-do-summary');
    let auditEl = document.getElementById('modal-kru-do-audit-note');
    let btnSubmit = document.getElementById('btn-submit-pilih-kru-do');

    let nf = new Intl.NumberFormat('id-ID');
    let tarif = getTarifSharingKruPerKg(config.tanggal);
    let poolRp = Math.round((parseFloat(config.totalKg) || 0) * tarif);

    if (titleEl) {
        if (config.mode === 'multidrop') titleEl.innerText = 'Gabung 1 Rit (Multi-Drop) & Pilih Kru';
        else if (config.mode === 'mandiri_pm') titleEl.innerText = 'Pilih Kru Bantu Muat (Ambil Mandiri PM)';
        else if (config.mode === 'mutasi' || config.mode === 'mutasi_form') titleEl.innerText = 'Pilih Kru / Sopir Mutasi (Opsional)';
        else if (config.mode === 'bongkar_masuk') titleEl.innerText = 'Catat Kru Bongkar Barang Masuk';
        else if (config.mode === 'edit') titleEl.innerText = 'Ubah Daftar Kru Terlibat';
        else titleEl.innerText = 'Pilih Kru Terlibat & Mulai Antar';
    }
    if (subEl) {
        if (config.mode === 'mandiri_pm') subEl.innerText = 'Centang kru yang ikut membantu muat pakan konsumen di Gudang PM';
        else if (config.mode === 'mutasi' || config.mode === 'mutasi_form') subEl.innerText = 'Catat siapa yang bertugas di rit mutasi ini (Rp 0 — untuk keseimbangan beban rit)';
        else if (config.mode === 'bongkar_masuk') subEl.innerText = 'Catatan kru yang ikut bongkar barang masuk (upah cair hari itu, tidak masuk dompet)';
        else subEl.innerText = 'Centang semua kru yang terlibat (sopir, kernek, anak kandang — bebas jumlah)';
    }
    if (sumEl) {
        let isMutasiMode = (config.mode === 'mutasi' || config.mode === 'mutasi_form' || Boolean(config.isMutasi));
        let isBongkarMode = (config.mode === 'bongkar_masuk' || Boolean(config.isBongkarMasuk));
        let totalKgNum = parseFloat(config.totalKg) || 0;
        let tarifBm = isBongkarMode ? getTarifBongkarMasukPerKg(config.cabang, config.tanggal) : 0;
        let totalUpahBm = isBongkarMode ? Math.round(totalKgNum * tarifBm) : 0;
        sumEl.innerHTML = `
            <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; margin-bottom:4px;">
                <b style="font-size:13px; color:#0f172a;">${config.relasiText}</b>
                ${getCabangBadgeHtml(config.cabang)}
            </div>
            ${config.pakanSummary ? `<div style="font-size:10.5px; color:#0f766e; font-weight:700; margin-bottom:4px;">${config.pakanSummary}</div>` : ''}
            <div style="color:#475569; font-size:11px; display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                <span style="display:inline-flex; align-items:center; gap:3px;"><span class="material-symbols-outlined" style="font-size:14px;">local_shipping</span><b>${config.armadaText}</b></span>
                ${isBongkarMode
                ? `<span style="display:inline-flex; align-items:center; gap:3px;"><span class="material-symbols-outlined" style="font-size:14px;">scale</span><b>${nf.format(totalKgNum)} Kg</b> × Rp ${tarifBm}/kg = <b style="color:#0f766e;">Rp ${nf.format(totalUpahBm)}</b></span>`
                : `<span style="display:inline-flex; align-items:center; gap:3px;"><span class="material-symbols-outlined" style="font-size:14px;">scale</span><b>${nf.format(totalKgNum)} Kg</b></span>${isMutasiMode
                    ? `<span style="color:#7e22ce; font-weight:700;">Mutasi (Non-Insentif Rp 0)</span>`
                    : `<span>Pool: <b style="color:#15803d;">Rp ${nf.format(poolRp)}</b> (@ Rp ${tarif}/kg)</span>`}`
            }
            </div>
        `;
    }
    let olWrap = document.getElementById('modal-kru-do-orang-luar-wrap');
    let olVal = document.getElementById('modal-kru-do-orang-luar-val');
    if (olWrap) {
        let showOL = (config.mode === 'bongkar_masuk' || Boolean(config.isBongkarMasuk));
        if (showOL) {
            olWrap.classList.remove('hidden');
            if (olVal) olVal.innerText = String(Math.max(0, parseInt(config.orangLuarCount || 0, 10) || 0));
        } else {
            olWrap.classList.add('hidden');
        }
    }
    if (auditEl) {
        auditEl.innerHTML = `<span style="display:inline-flex; align-items:center; gap:4px;"><span class="material-symbols-outlined" style="font-size:13px;">verified_user</span>Akan tercatat di sistem: <b>Ditetapkan oleh ${activeUser || 'Petugas'}</b></span>`;
    }
    if (btnSubmit) {
        if (config.mode === 'multidrop') btnSubmit.innerHTML = `<span class="material-symbols-outlined" style="font-size:18px;">merge_type</span> Gabung 1 Rit & Mulai Antar`;
        else if (config.mode === 'mandiri_pm') btnSubmit.innerHTML = `<span class="material-symbols-outlined" style="font-size:18px;">verified</span> Selesai Bantu Muat & Claim`;
        else if (config.mode === 'mutasi_form') btnSubmit.innerHTML = `<span class="material-symbols-outlined" style="font-size:18px;">arrow_forward</span> Lanjutkan Laporan`;
        else if (config.mode === 'mutasi') btnSubmit.innerHTML = `<span class="material-symbols-outlined" style="font-size:18px;">check_circle</span> Simpan Catatan Kru Mutasi`;
        else if (config.mode === 'bongkar_masuk') btnSubmit.innerHTML = `<span class="material-symbols-outlined" style="font-size:18px;">check_circle</span> Simpan Catatan Kru Bongkar`;
        else if (config.mode === 'edit') btnSubmit.innerHTML = `<span class="material-symbols-outlined" style="font-size:18px;">save</span> Simpan Perubahan Kru`;
        else btnSubmit.innerHTML = `<span class="material-symbols-outlined" style="font-size:18px;">local_shipping</span> Konfirmasi & Mulai Antar`;
    }

    renderModalPilihKruChipsAndCalc();
    modal.classList.remove('hidden');
}

function renderModalPilihKruChipsAndCalc() {
    let cfg = window._portalKruState.modalConfig;
    if (!cfg) return;
    let chipsBox = document.getElementById('modal-kru-do-chips');
    let perOrgEl = document.getElementById('modal-kru-do-per-orang');
    let subCalcEl = document.getElementById('modal-kru-do-calc-sub');

    let eligibleUsers = getEligibleKruUsersList();
    let selSet = cfg.selectedKruIds;
    let muatSajaSet = cfg.muatSajaKruIds || new Set();
    let isBongkarModeChips = (cfg.mode === 'bongkar_masuk' || Boolean(cfg.isBongkarMasuk));
    let isMandiriModeChips = (cfg.mode === 'mandiri_pm' || Boolean(cfg.isMandiri));
    let showAntarToggle = (!isBongkarModeChips && !isMandiriModeChips && cfg.mode !== 'mutasi_form');

    if (chipsBox) {
        if (eligibleUsers.length === 0) {
            chipsBox.innerHTML = `<div style="font-size:11px; color:#94a3b8;">Belum ada akun kru di database.</div>`;
        } else {
            let chipsHtml = eligibleUsers.map(u => {
                let isSel = selSet.has(u.id);
                let isMuatSaja = muatSajaSet.has(u.id);
                let roleTag = (u.role || 'kru').toLowerCase();
                let modeToggleBtn = (isSel && showAntarToggle)
                    ? `<span onclick="event.stopPropagation(); toggleModeAntarKruModal(${u.id})" title="Ketuk untuk ganti Ikut Antar / Muat Saja"
                        style="margin-left:3px; padding:2px 6px; border-radius:10px; font-size:9px; font-weight:800; display:inline-flex; align-items:center; gap:2px; background:${isMuatSaja ? '#fef3c7' : '#dbeafe'}; color:${isMuatSaja ? '#b45309' : '#1d4ed8'}; border:1px solid ${isMuatSaja ? '#fcd34d' : '#93c5fd'};">
                        <span class="material-symbols-outlined" style="font-size:11px;">${isMuatSaja ? 'inventory_2' : 'local_shipping'}</span>${isMuatSaja ? 'Muat Saja' : 'Ikut Antar'}
                      </span>`
                    : '';
                return `
                    <button type="button" onclick="togglePilihKruChipModal(${u.id})"
                        style="border:1.5px solid ${isSel ? '#16a34a' : '#cbd5e1'}; background:${isSel ? '#dcfce7' : '#ffffff'}; color:${isSel ? '#166534' : '#334155'}; padding:6px 10px; border-radius:20px; font-size:11.5px; font-weight:800; cursor:pointer; display:inline-flex; align-items:center; gap:5px;">
                        <span class="material-symbols-outlined" style="font-size:15px; color:${isSel ? '#16a34a' : '#94a3b8'};">${isSel ? 'check_circle' : 'radio_button_unchecked'}</span>
                        <span>${u.nama}</span>
                        ${!isSel || !showAntarToggle ? `<span style="font-size:9px; font-weight:700; opacity:0.75; text-transform:capitalize;">(${roleTag})</span>` : ''}
                        ${modeToggleBtn}
                    </button>
                `;
            }).join('');
            let helperToggleNote = showAntarToggle
                ? `<div style="width:100%; font-size:10px; color:#64748b; margin-top:4px; line-height:1.4;">Ketuk label <b>Ikut Antar / Muat Saja</b> pada nama terpilih jika ada pengecualian. Insentif tetap dibagi rata; <b>Rit</b> hanya masuk ke kru yang Ikut Antar.</div>`
                : '';
            chipsBox.innerHTML = chipsHtml + helperToggleNote;
        }
    }

    let nf = new Intl.NumberFormat('id-ID');
    let n = selSet.size;
    let isMutasiMode = (cfg.mode === 'mutasi' || cfg.mode === 'mutasi_form' || Boolean(cfg.isMutasi));
    let isBongkarMode = (cfg.mode === 'bongkar_masuk' || Boolean(cfg.isBongkarMasuk));
    let calcBox = document.getElementById('modal-kru-do-calc-box');
    let calcLabel = document.getElementById('modal-kru-do-calc-label');

    if (isMutasiMode) {
        if (calcBox) { calcBox.style.background = '#faf5ff'; calcBox.style.borderColor = '#d8b4fe'; }
        if (calcLabel) { calcLabel.innerText = 'Catatan Beban Rit Mutasi'; calcLabel.style.color = '#6b21a8'; }
        if (perOrgEl) { perOrgEl.innerText = `Rp 0 (Mutasi)`; perOrgEl.style.color = '#7e22ce'; }
        if (subCalcEl) { subCalcEl.innerText = n > 0 ? `${n} kru tercatat untuk penyeimbang beban rit mutasi` : `Opsional — klik Simpan jika tanpa catatan kru`; subCalcEl.style.color = '#6b21a8'; }
    } else if (isBongkarMode) {
        let extraOL = Math.max(0, parseInt(cfg.orangLuarCount || 0, 10) || 0);
        let totalOrg = n + extraOL;
        let totalKgNum = parseFloat(cfg.totalKg) || 0;
        let tarifBm = getTarifBongkarMasukPerKg(cfg.cabang, cfg.tanggal);
        let totalUpahBm = Math.round(totalKgNum * tarifBm);
        let porsiKg = totalOrg > 0 ? Math.round(totalKgNum / totalOrg) : 0;
        let estRpOrg = totalOrg > 0 ? Math.floor(totalUpahBm / totalOrg) : 0;
        if (calcBox) { calcBox.style.background = '#f0fdfa'; calcBox.style.borderColor = '#99f6e4'; }
        if (calcLabel) { calcLabel.innerText = 'Estimasi Upah & Porsi Bongkar per Orang'; calcLabel.style.color = '#115e59'; }
        if (perOrgEl) { perOrgEl.innerText = totalOrg > 0 ? `Est. ~Rp ${nf.format(estRpOrg)} / org` : `Rp 0 / org`; perOrgEl.style.color = '#0f766e'; }
        if (subCalcEl) {
            subCalcEl.innerText = n > 0
                ? `${nf.format(porsiKg)} Kg/org • Rp ${nf.format(totalUpahBm)} ÷ ${n} kru${extraOL > 0 ? ` + ${extraOL} luar` : ''} • Cair tunai harian`
                : `Pilih minimal 1 kru yang ikut bongkar`;
            subCalcEl.style.color = '#0f766e';
        }
    } else {
        if (calcBox) { calcBox.style.background = '#f0fdf4'; calcBox.style.borderColor = '#86efac'; }
        if (calcLabel) { calcLabel.innerText = 'Estimasi Komisi Bersih per Orang'; calcLabel.style.color = '#166534'; }
        if (perOrgEl) perOrgEl.style.color = '#15803d';
        if (subCalcEl) subCalcEl.style.color = '#15803d';
        let tarif = getTarifSharingKruPerKg(cfg.tanggal);
        let poolRp = Math.round((parseFloat(cfg.totalKg) || 0) * tarif);
        if (n > 0) {
            let perOrg = Math.floor(poolRp / n);
            if (perOrgEl) perOrgEl.innerText = `+Rp ${nf.format(perOrg)} / org`;
            if (subCalcEl) subCalcEl.innerText = `Pool Rp ${nf.format(poolRp)} dibagi rata ${n} orang`;
        } else if (cfg.isMandiri) {
            if (calcBox) { calcBox.style.background = '#f8fafc'; calcBox.style.borderColor = '#cbd5e1'; }
            if (calcLabel) { calcLabel.innerText = 'Ambil Mandiri Tanpa Kru'; calcLabel.style.color = '#475569'; }
            if (perOrgEl) { perOrgEl.innerText = `Rp 0 (Muat Sendiri)`; perOrgEl.style.color = '#64748b'; }
            if (subCalcEl) { subCalcEl.innerText = `Tidak ada kru yang membantu — klik Simpan untuk menutup tanpa komisi`; subCalcEl.style.color = '#64748b'; }
        } else {
            if (perOrgEl) perOrgEl.innerText = `Rp 0 / org`;
            if (subCalcEl) subCalcEl.innerText = `Pilih minimal 1 kru yang terlibat`;
        }
    }
}

function togglePilihKruChipModal(userId) {
    let cfg = window._portalKruState.modalConfig;
    if (!cfg) return;
    let uid = Number(userId);
    if (!cfg.muatSajaKruIds) cfg.muatSajaKruIds = new Set();
    if (cfg.selectedKruIds.has(uid)) {
        cfg.selectedKruIds.delete(uid);
        cfg.muatSajaKruIds.delete(uid);
    } else {
        cfg.selectedKruIds.add(uid);
        let uObj = (window.tripState?.cachedUsers || []).find(u => Number(u.id) === uid);
        if (uObj && !isRoleDefaultIkutAntar(uObj.role)) {
            cfg.muatSajaKruIds.add(uid);
        } else {
            cfg.muatSajaKruIds.delete(uid);
        }
    }
    renderModalPilihKruChipsAndCalc();
}

function toggleModeAntarKruModal(userId) {
    let cfg = window._portalKruState.modalConfig;
    if (!cfg) return;
    let uid = Number(userId);
    if (!cfg.muatSajaKruIds) cfg.muatSajaKruIds = new Set();
    if (cfg.muatSajaKruIds.has(uid)) cfg.muatSajaKruIds.delete(uid);
    else cfg.muatSajaKruIds.add(uid);
    renderModalPilihKruChipsAndCalc();
}
window.toggleModeAntarKruModal = toggleModeAntarKruModal;

function ubahOrangLuarModalKru(delta) {
    let cfg = window._portalKruState.modalConfig;
    if (!cfg) return;
    let cur = Math.max(0, parseInt(cfg.orangLuarCount || 0, 10) || 0);
    cur = Math.max(0, Math.min(20, cur + delta));
    cfg.orangLuarCount = cur;
    let el = document.getElementById('modal-kru-do-orang-luar-val');
    if (el) el.innerText = String(cur);
    renderModalPilihKruChipsAndCalc();
}
window.ubahOrangLuarModalKru = ubahOrangLuarModalKru;

function resetPilihanKruModalDO() {
    let cfg = window._portalKruState.modalConfig;
    if (!cfg) return;
    cfg.selectedKruIds.clear();
    if (cfg.muatSajaKruIds) cfg.muatSajaKruIds.clear();
    renderModalPilihKruChipsAndCalc();
}

function tutupModalPilihKruDO() {
    document.getElementById('modal-pilih-kru-do')?.classList.add('hidden');
    window._portalKruState.modalConfig = null;
}

function bukaModalPilihKruUntukDO(groupKey, mode = 'antar') {
    let g = (window._portalKruState.waitingGroups || []).find(x => x.groupKey === groupKey);
    if (!g) return alert("Data DO tidak ditemukan. Silakan tekan Segarkan.");
    bukaModalPilihKruDO({
        mode,
        groupKey: g.groupKey,
        tripIds: g.tripIds,
        trips: g.trips,
        relasiText: g.relasiText,
        armadaText: g.armadaText,
        cabang: g.cabang,
        totalKg: g.totalKg,
        tanggal: g.tanggal,
        initialKruIds: g.kruIds
    });
}

function bukaModalEditKruDO(groupKey) {
    let g = (window._portalKruState.activeGroups || []).find(x => x.groupKey === groupKey)
        || (window._portalKruState.completedTodayGroups || []).find(x => x.groupKey === groupKey);
    if (!g) return alert("Data pengantaran tidak ditemukan.");
    bukaModalPilihKruDO({
        mode: 'edit',
        groupKey: g.groupKey,
        tripIds: g.tripIds,
        trips: g.trips,
        relasiText: g.relasiText,
        armadaText: g.armadaText,
        cabang: g.cabang,
        totalKg: g.totalKg,
        tanggal: g.tanggal,
        initialKruIds: g.kruIds
    });
}

function bukaModalMultiDropPilihan() {
    let set = window._portalKruState.selectedMultiDropKeys;
    let selectedGroups = (window._portalKruState.waitingGroups || []).filter(g => set.has(g.groupKey));
    if (selectedGroups.length < 2) return alert("Pilih minimal 2 DO dengan armada yang sama untuk digabung jadi 1 Rit.");

    let allTrips = [];
    let allTripIds = [];
    let relNames = [];
    let totalKg = 0;
    selectedGroups.forEach(g => {
        allTrips.push(...g.trips);
        allTripIds.push(...g.tripIds);
        g.relasiList.forEach(r => { if (!relNames.includes(r)) relNames.push(r); });
        totalKg += g.totalKg;
    });

    bukaModalPilihKruDO({
        mode: 'multidrop',
        tripIds: allTripIds,
        trips: allTrips,
        relasiText: relNames.join(' + '),
        armadaText: formatArmadaShortLabel(selectedGroups[0].armadas[0]),
        cabang: selectedGroups[0].cabang,
        totalKg,
        tanggal: selectedGroups[0].tanggal,
        initialKruIds: []
    });
}

async function simpanPilihanKruModalDO() {
    let cfg = window._portalKruState.modalConfig;
    if (!cfg) return;
    let kruIds = Array.from(cfg.selectedKruIds);
    let muatSajaSetSave = cfg.muatSajaKruIds || new Set();
    let isBongkarOrMandiriSave = (cfg.mode === 'bongkar_masuk' || Boolean(cfg.isBongkarMasuk) || cfg.mode === 'mandiri_pm' || Boolean(cfg.isMandiri));
    let kruAntarIdsSave = isBongkarOrMandiriSave ? [] : kruIds.filter(id => !muatSajaSetSave.has(id));
    let kruMuatSajaIdsSave = isBongkarOrMandiriSave ? kruIds : kruIds.filter(id => muatSajaSetSave.has(id));

    // Mode mutasi_form: callback langsung ke form Laporan Barang Keluar (tanpa PATCH trip)
    if (cfg.mode === 'mutasi_form') {
        let onConfirm = cfg.onFormConfirm;
        tutupModalPilihKruDO();
        if (typeof onConfirm === 'function') onConfirm(kruIds);
        return;
    }

    if (kruIds.length === 0 && cfg.mode !== 'edit') {
        return alert("Pilih minimal 1 orang kru yang terlibat!");
    }

    let btn = document.getElementById('btn-submit-pilih-kru-do');
    let origHtml = btn ? btn.innerHTML : '';
    if (btn) { btn.disabled = true; btn.innerText = 'Menyimpan...'; }

    let nowIso = new Date().toISOString();
    let penentu = activeUser || 'Petugas';
    let headers = getSupaWriteHeaders('minimal');

    try {
        if (cfg.mode === 'multidrop') {
            // Gabung semua trip terpilih menjadi 1 baris trip_pengiriman (1 Rit Fisik, N Titik Drop)
            let primaryTr = cfg.trips[0];
            let extraTrips = cfg.trips.slice(1);
            let mergedManifest = [];
            let mergedKg = 0;
            let allTxIds = [];

            cfg.trips.forEach(tr => {
                mergedKg += (parseFloat(tr.total_kg) || 0);
                let mArr = parseManifestSafe(tr);
                mArr.forEach(item => {
                    let copy = { ...item, _drop_done: false };
                    delete copy._kru_ids;
                    delete copy._kru_set_by;
                    delete copy._kru_set_at;
                    mergedManifest.push(copy);
                    if (item.tx_id) allTxIds.push(item.tx_id);
                });
            });

            mergedManifest = applyKruMetaToManifest(mergedManifest, kruIds, penentu, nowIso, {
                cabang: cfg.cabang || primaryTr.cabang || 'PM',
                _tanpa_kru: false
            });

            let gpsStart = await getCurrentGpsPosition().catch(() => ({ lat: LAT_GUDANG_CBL, lng: LNG_GUDANG_CBL }));
            let patchBody = {
                total_kg: mergedKg,
                sopir_user_id: kruAntarIdsSave[0] || kruIds[0] || null,
                kernek_1_user_id: kruAntarIdsSave[1] || kruIds[1] || null,
                kernek_2_user_id: kruAntarIdsSave[2] || kruIds[2] || null,
                kru_antar_ids: kruAntarIdsSave,
                kru_muat_saja_ids: kruMuatSajaIdsSave,
                berangkat_oleh: penentu,
                status_trip: 'BERANGKAT',
                waktu_berangkat: nowIso,
                lat_start: gpsStart.lat,
                lng_start: gpsStart.lng,
                catatan: `Multi-Drop (${cfg.relasiText})`,
                manifest_items: mergedManifest
            };

            let resPatch = await fetch(`${SUPA_URL}/rest/v1/trip_pengiriman?id=eq.${primaryTr.id}`, {
                method: 'PATCH',
                headers,
                body: JSON.stringify(patchBody)
            });
            if (!resPatch.ok) throw new Error("Gagal menggabungkan Multi-Drop di database.");

            // Pindahkan referensi trip_id transaksi_pakan ke primaryTr.id lalu hapus baris ekstra
            for (let exTr of extraTrips) {
                await fetch(`${SUPA_URL}/rest/v1/transaksi_pakan?trip_id=eq.${exTr.id}`, {
                    method: 'PATCH',
                    headers,
                    body: JSON.stringify({ trip_id: primaryTr.id })
                }).catch(() => { });
                await fetch(`${SUPA_URL}/rest/v1/trip_pengiriman?id=eq.${exTr.id}`, {
                    method: 'DELETE',
                    headers
                }).catch(() => { });
            }

            if (typeof resequenceTripsForDateAndArmada === 'function') {
                await resequenceTripsForDateAndArmada(primaryTr.tanggal, primaryTr.armada).catch(() => { });
            }
            window._portalKruState.selectedMultiDropKeys.clear();
        } else {
            // Mode: antar | mandiri_pm | edit
            let gpsStart = (cfg.mode === 'antar')
                ? await getCurrentGpsPosition().catch(() => ({ lat: LAT_GUDANG_CBL, lng: LNG_GUDANG_CBL }))
                : null;

            for (let tr of cfg.trips) {
                let extraMetaPatch = {
                    cabang: getTripMetaInfo(tr).cabang,
                    _tanpa_kru: (kruIds.length === 0)
                };
                if (cfg.isBongkarMasuk || cfg.mode === 'bongkar_masuk') {
                    extraMetaPatch._orang_luar_count = Math.max(0, parseInt(cfg.orangLuarCount || 0, 10) || 0);
                }
                let updatedManifest = applyKruMetaToManifest(
                    parseManifestSafe(tr),
                    kruIds,
                    penentu,
                    nowIso,
                    extraMetaPatch
                );

                let patchBody = {
                    sopir_user_id: kruAntarIdsSave[0] || kruIds[0] || null,
                    kernek_1_user_id: kruAntarIdsSave[1] || kruIds[1] || null,
                    kernek_2_user_id: kruAntarIdsSave[2] || kruIds[2] || null,
                    kru_antar_ids: kruAntarIdsSave,
                    kru_muat_saja_ids: kruMuatSajaIdsSave,
                    manifest_items: updatedManifest
                };

                if (cfg.mode === 'antar') {
                    patchBody.status_trip = 'BERANGKAT';
                    patchBody.waktu_berangkat = nowIso;
                    patchBody.berangkat_oleh = penentu;
                    if (gpsStart) {
                        patchBody.lat_start = gpsStart.lat;
                        patchBody.lng_start = gpsStart.lng;
                    }
                } else if (cfg.mode === 'mandiri_pm' || cfg.mode === 'mutasi' || cfg.mode === 'bongkar_masuk') {
                    patchBody.status_trip = 'SELESAI';
                    patchBody.waktu_berangkat = tr.waktu_berangkat || nowIso;
                    patchBody.waktu_selesai = nowIso;
                    patchBody.berangkat_oleh = tr.berangkat_oleh || penentu;
                    patchBody.selesai_oleh = penentu;
                } else if (cfg.mode === 'edit' && cfg.isMandiri && (kruIds.length === 0 || tr.status_trip === 'MENUNGGU_KRU')) {
                    patchBody.status_trip = 'SELESAI';
                    patchBody.waktu_berangkat = tr.waktu_berangkat || nowIso;
                    patchBody.waktu_selesai = tr.waktu_selesai || nowIso;
                    patchBody.berangkat_oleh = tr.berangkat_oleh || penentu;
                    patchBody.selesai_oleh = tr.selesai_oleh || penentu;
                }

                let resPatch = await fetch(`${SUPA_URL}/rest/v1/trip_pengiriman?id=eq.${tr.id}`, {
                    method: 'PATCH',
                    headers,
                    body: JSON.stringify(patchBody)
                });
                if (!resPatch.ok) {
                    let errTxt = await resPatch.text().catch(() => '');
                    throw new Error(`Gagal update trip #${tr.id}: ${errTxt}`);
                }
            }
        }

        let onSavedCb = cfg.onSaved;
        let savedMode = cfg.mode;
        let savedRelasi = cfg.relasiText;
        let savedPool = Math.round((parseFloat(cfg.totalKg) || 0) * getTarifSharingKruPerKg(cfg.tanggal));
        let savedPerOrg = kruIds.length > 0 ? Math.floor(savedPool / kruIds.length) : 0;

        tutupModalPilihKruDO();

        if (savedMode === 'mandiri_pm') {
            tampilkanModalSelebrasi(savedRelasi, savedPerOrg, 0, false);
        }

        if (typeof broadcastRealtimeUpdate === 'function') {
            broadcastRealtimeUpdate({ tipe: 'TRIP_UPDATE', relasi: savedRelasi, status: savedMode, petugas: penentu, timestamp: Date.now() });
        }
        if ((savedMode === 'antar' || savedMode === 'multidrop') && typeof window.kirimPushNotifCBL === 'function') {
            let nfP2 = new Intl.NumberFormat('id-ID');
            window.kirimPushNotifCBL({
                targetRoles: ['admin'],
                excludeUserId: window.activeUserId || null,
                title: `Armada Berangkat: ${savedRelasi || 'Konsumen'}`,
                body: `${cfg.armadaText || '-'} (${nfP2.format(cfg.totalKg || 0)} Kg) · Dikonfirmasi oleh ${penentu}`,
                tag: `admin-berangkat-${Date.now()}`
            });
        }

        if (typeof onSavedCb === 'function') {
            await onSavedCb();
        } else {
            await refreshAntreanDriver();
            await loadDompetDriver();
            await loadDriverMonthlyStats();
        }
    } catch (err) {
        alert("Gagal menyimpan pembagian kru: " + err.message);
    } finally {
        if (btn) { btn.disabled = false; btn.innerHTML = origHtml; }
    }
}

async function tandaiAmbilMandiriTanpaKru(groupKey) {
    let g = (window._portalKruState.waitingGroups || []).find(x => x.groupKey === groupKey);
    if (!g) return;
    let ok = confirm(`Tandai orderan Ambil Mandiri (${g.relasiText}) sebagai "Konsumen Muat Sendiri"?\n\nOrderan akan ditutup dengan komisi Rp 0 karena tidak ada kru yang membantu muat.`);
    if (!ok) return;

    let nowIso = new Date().toISOString();
    let penentu = activeUser || 'Petugas';
    let headers = getSupaWriteHeaders('minimal');

    try {
        for (let tr of g.trips) {
            let updatedManifest = applyKruMetaToManifest(parseManifestSafe(tr), [], penentu, nowIso, {
                cabang: getTripMetaInfo(tr).cabang,
                _tanpa_kru: true
            });
            await fetch(`${SUPA_URL}/rest/v1/trip_pengiriman?id=eq.${tr.id}`, {
                method: 'PATCH',
                headers,
                body: JSON.stringify({
                    sopir_user_id: null,
                    kernek_1_user_id: null,
                    kernek_2_user_id: null,
                    kru_antar_ids: [],
                    kru_muat_saja_ids: [],
                    berangkat_oleh: penentu,
                    selesai_oleh: penentu,
                    status_trip: 'SELESAI',
                    waktu_selesai: nowIso,
                    manifest_items: updatedManifest
                })
            });
        }
        await refreshAntreanDriver();
    } catch (err) {
        alert("Gagal menandai muat sendiri: " + err.message);
    }
}

// ====================================================================
// 5C. SOP SELESAI & CLAIM + ANTI-GUDANG GPS LOCK
// ====================================================================

async function eksekusiSelesaiDanClaimDO(groupKey, encodedDropRelasi = '') {
    let g = (window._portalKruState.activeGroups || []).find(x => x.groupKey === groupKey);
    if (!g) return alert("Data pengantaran aktif tidak ditemukan. Silakan tekan Segarkan.");

    // Guard anti salah pencet: hanya kru yang terdaftar terlibat di pengantaran ini yang boleh menyelesaikan
    let meUser = (window.tripState.cachedUsers || []).find(u => u.nama === activeUser);
    if (!meUser || !g.kruIds.includes(Number(meUser.id))) {
        return alert("Hanya kru yang terlibat di pengantaran ini yang dapat menekan Selesai & Claim.");
    }

    let targetRelasi = encodedDropRelasi ? decodeURIComponent(encodedDropRelasi) : (g.relasiList[0] || 'Konsumen');
    let rData = window.tripState.cachedRelasiMap?.[targetRelasi] || {};
    let alreadyHasGps = !!(rData.lat && rData.lng);

    let gpsEnd = await getCurrentGpsPosition();

    // SOP Anti-Gudang + Pintu Emergency Mandiri (Opsi 2):
    // Jika konsumen belum punya GPS dan HP gagal GPS atau masih < 100m dari Gudang,
    // buka modal Selesai Darurat (tanpa menyimpan koordinat gudang ke master_relasi)
    if (!alreadyHasGps) {
        if (gpsEnd.isFallback) {
            bukaModalSelesaiDaruratGps({
                groupKey,
                encodedDropRelasi,
                targetRelasi,
                group: g,
                reasonType: 'gps_off',
                gpsErrCode: gpsEnd.errCode,
                isInsecure: gpsEnd.isInsecure,
                jarakMeter: null
            });
            return;
        }
        let jarakDariGudangKm = hitungHaversineKm(LAT_GUDANG_CBL, LNG_GUDANG_CBL, gpsEnd.lat, gpsEnd.lng);
        if (jarakDariGudangKm < 0.10) {
            bukaModalSelesaiDaruratGps({
                groupKey,
                encodedDropRelasi,
                targetRelasi,
                group: g,
                reasonType: 'near_gudang',
                gpsErrCode: 0,
                isInsecure: false,
                jarakMeter: Math.round(jarakDariGudangKm * 1000)
            });
            return;
        }

        // Pengaman Anomali Durasi (< 3 menit sejak klik Berangkat):
        // Cegah titik GPS salah terkunci jika kru lupa klik berangkat lalu langsung klik selesai di tempat lain
        if (g.waktuBerangkat) {
            let durasiMs = Date.now() - new Date(g.waktuBerangkat).getTime();
            if (!isNaN(durasiMs) && durasiMs >= 0 && durasiMs < 180000) {
                let yakinDiKandang = confirm(
                    `PERHATIAN: Durasi berangkat ke selesai kurang dari 3 menit!\n\nApakah kamu benar-benar sedang berada di kandang "${targetRelasi}" sekarang?\n\n• OK = Ya, sedang di kandang (Kunci titik GPS sekarang)\n• Batal = Lupa klik berangkat/selesai (Selesaikan TANPA mengunci titik GPS)`
                );
                if (!yakinDiKandang) {
                    bukaModalSelesaiDaruratGps({
                        groupKey,
                        encodedDropRelasi,
                        targetRelasi,
                        group: g,
                        reasonType: 'near_gudang',
                        gpsErrCode: 0,
                        isInsecure: false,
                        jarakMeter: Math.round(jarakDariGudangKm * 1000)
                    });
                    return;
                }
            }
        }
    }

    let nowIso = new Date().toISOString();
    let headers = getSupaWriteHeaders('minimal');

    try {
        // Kunci titik koordinat kandang jika belum ada dan GPS valid
        if (!alreadyHasGps && !gpsEnd.isFallback) {
            await autoLockTitikKandang(targetRelasi, gpsEnd.lat, gpsEnd.lng);
            if (window.tripState.cachedRelasiMap) {
                window.tripState.cachedRelasiMap[targetRelasi] = {
                    ...(window.tripState.cachedRelasiMap[targetRelasi] || {}),
                    lat: gpsEnd.lat,
                    lng: gpsEnd.lng
                };
            }
        }

        let isMultiDrop = g.trips.length === 1 && g.relasiList.length > 1 && Boolean(encodedDropRelasi);
        let allFinished = true;
        let totalJarakKm = 0;

        if (isMultiDrop) {
            let tr = g.trips[0];
            let manifest = parseManifestSafe(tr).map(m => {
                if (m.relasi === targetRelasi) {
                    return { ...m, _drop_done: true, _drop_time: nowIso, _drop_lat: gpsEnd.lat, _drop_lng: gpsEnd.lng };
                }
                return m;
            });
            allFinished = manifest.every(m => m._drop_done);

            let latStart = tr.lat_start || LAT_GUDANG_CBL;
            let lngStart = tr.lng_start || LNG_GUDANG_CBL;
            let rute = await fetchJarakDanWaktuRiil(latStart, lngStart, gpsEnd.lat, gpsEnd.lng).catch(() => ({ km: 0 }));
            totalJarakKm = Math.round(((parseFloat(tr.jarak_tempuh_km) || 0) + (rute.km || 0)) * 10) / 10;

            let patchBody = {
                manifest_items: manifest,
                lat_end: gpsEnd.lat,
                lng_end: gpsEnd.lng,
                jarak_tempuh_km: totalJarakKm
            };
            if (allFinished) {
                patchBody.status_trip = 'SELESAI';
                patchBody.waktu_selesai = nowIso;
                patchBody.selesai_oleh = activeUser || 'Kru';
            }
            let resPatch = await fetch(`${SUPA_URL}/rest/v1/trip_pengiriman?id=eq.${tr.id}`, {
                method: 'PATCH',
                headers,
                body: JSON.stringify(patchBody)
            });
            if (!resPatch.ok) throw new Error("Gagal menyimpan status drop.");
        } else {
            // Single DO atau Multi-Armada DO
            let firstTr = g.trips[0];
            let latStart = firstTr?.lat_start || LAT_GUDANG_CBL;
            let lngStart = firstTr?.lng_start || LNG_GUDANG_CBL;
            let ruteBerangkat = await fetchJarakDanWaktuRiil(latStart, lngStart, gpsEnd.lat, gpsEnd.lng).catch(() => ({ km: 0 }));
            totalJarakKm = Math.round(((ruteBerangkat.km || 0) * 2) * 10) / 10;

            for (let tr of g.trips) {
                let resPatch = await fetch(`${SUPA_URL}/rest/v1/trip_pengiriman?id=eq.${tr.id}`, {
                    method: 'PATCH',
                    headers,
                    body: JSON.stringify({
                        status_trip: 'SELESAI',
                        waktu_selesai: nowIso,
                        selesai_oleh: activeUser || 'Kru',
                        lat_end: gpsEnd.lat,
                        lng_end: gpsEnd.lng,
                        jarak_tempuh_km: totalJarakKm
                    })
                });
                if (!resPatch.ok) throw new Error(`Gagal menyelesaikan trip #${tr.id}`);
            }
        }

        if (allFinished) {
            let nKru = Math.max(1, g.kruIds.length);
            let perOrang = Math.floor(g.poolRp / nKru);
            tampilkanModalSelebrasi(g.relasiText, perOrang, totalJarakKm, true);
            if (typeof window.kirimPushNotifCBL === 'function') {
                let nfPs = new Intl.NumberFormat('id-ID');
                window.kirimPushNotifCBL({
                    targetRoles: ['admin'],
                    excludeUserId: window.activeUserId || null,
                    title: `Pengantaran Selesai: ${g.relasiText}`,
                    body: `${g.armadaText || '-'} (${nfPs.format(g.totalKg || 0)} Kg) · Oleh ${activeUser || 'Kru'} · GPS tercatat`,
                    tag: `admin-selesai-${g.groupKey}`
                });
            }
        } else {
            alert(`Drop di ${targetRelasi} selesai! GPS tercatat. Lanjutkan ke titik konsumen berikutnya.`);
        }

        if (typeof broadcastRealtimeUpdate === 'function') {
            broadcastRealtimeUpdate({
                tipe: 'TRIP_UPDATE',
                relasi: targetRelasi,
                status: allFinished ? 'SELESAI' : 'BERANGKAT',
                petugas: activeUser,
                timestamp: Date.now()
            });
        }

        await refreshAntreanDriver();
        await loadDompetDriver();
        await loadDriverMonthlyStats();
    } catch (err) {
        alert("Gagal konfirmasi selesai: " + err.message);
    }
}

// ====================================================================
// 5D. PINTU EMERGENCY MANDIRI: SELESAI DARURAT TANPA KUNCI GPS
// ====================================================================

window._daruratGpsCtx = null;

function bukaModalSelesaiDaruratGps(ctx) {
    let modal = document.getElementById('modal-selesai-darurat-gps');
    if (!modal || !ctx) return;

    let elapsedMenit = 999;
    if (ctx.group && ctx.group.waktuBerangkat) {
        let tStart = new Date(ctx.group.waktuBerangkat).getTime();
        if (!isNaN(tStart)) {
            elapsedMenit = Math.max(0, Math.floor((Date.now() - tStart) / 60000));
        }
    }
    ctx.elapsedMenit = elapsedMenit;
    window._daruratGpsCtx = ctx;

    let titleEl = document.getElementById('darurat-gps-title');
    let subEl = document.getElementById('darurat-gps-subtitle');
    let infoEl = document.getElementById('darurat-gps-info-box');
    let timeWarnEl = document.getElementById('darurat-gps-time-warn');
    let timeWarnTxt = document.getElementById('darurat-gps-time-warn-text');
    let guideEl = document.getElementById('darurat-gps-guide-box');
    let alasanSel = document.getElementById('darurat-gps-alasan-select');

    if (subEl) subEl.innerText = `Tujuan: ${ctx.targetRelasi} • Berangkat ${formatJamWibSafe(ctx.group?.waktuBerangkat)} WIB`;

    if (ctx.reasonType === 'near_gudang') {
        if (titleEl) titleEl.innerText = 'Terdeteksi Masih di Area Gudang';
        if (infoEl) infoEl.innerHTML = `Posisi HP Anda terdeteksi <b>${ctx.jarakMeter} meter dari Gudang CBL</b>, sedangkan titik koordinat kandang <b>${ctx.targetRelasi}</b> belum tersimpan. Jika Anda lupa klik saat di kandang (atau kandang memang dekat gudang), gunakan opsi <b>Selesai Darurat</b> di bawah agar koordinat gudang tidak salah tersimpan.`;
        if (alasanSel) alasanSel.value = 'Lupa klik saat di kandang';
        if (guideEl) guideEl.classList.add('hidden');
    } else {
        if (titleEl) titleEl.innerText = 'GPS HP Tidak Aktif / Sinyal Hilang';
        if (infoEl) {
            infoEl.innerHTML = ctx.isInsecure
                ? `GPS diblokir browser karena diakses lewat alamat HTTP lokal. Di link HTTPS resmi GPS akan aktif otomatis. Anda tetap bisa menyelesaikan dengan opsi <b>Selesai Darurat</b> di bawah.`
                : `HP gagal menangkap lokasi GPS saat ini, sedangkan titik koordinat kandang <b>${ctx.targetRelasi}</b> belum tersimpan. Silakan aktifkan GPS lalu coba lagi, atau gunakan <b>Selesai Darurat</b> jika sinyal GPS mati total.`;
        }
        if (alasanSel) alasanSel.value = 'Sinyal GPS mati di lokasi';
        if (guideEl) {
            if (!ctx.isInsecure) {
                guideEl.innerHTML = getPanduanAktifkanGpsHtml();
                guideEl.classList.remove('hidden');
            } else {
                guideEl.classList.add('hidden');
            }
        }
    }

    // Peringatan lunak jika pengantaran baru berjalan < 5 menit (TIDAK memblokir 100%)
    if (timeWarnEl && timeWarnTxt) {
        if (elapsedMenit < 5) {
            timeWarnTxt.innerText = `Perhatian: Pengantaran baru berjalan ${elapsedMenit} menit sejak berangkat. Pastikan pakan benar-benar sudah diturunkan di kandang (tetap bisa dilanjutkan jika lokasi kandang dekat dengan gudang).`;
            timeWarnEl.classList.remove('hidden');
            timeWarnEl.style.display = 'flex';
        } else {
            timeWarnEl.classList.add('hidden');
            timeWarnEl.style.display = 'none';
        }
    }

    modal.classList.remove('hidden');
}

function tutupModalSelesaiDaruratGps() {
    document.getElementById('modal-selesai-darurat-gps')?.classList.add('hidden');
    window._daruratGpsCtx = null;
}

function cobaKunciGpsUlangDariModal() {
    let ctx = window._daruratGpsCtx;
    if (!ctx) return;
    let gk = ctx.groupKey;
    let enc = ctx.encodedDropRelasi || '';
    tutupModalSelesaiDaruratGps();
    eksekusiSelesaiDanClaimDO(gk, enc);
}

async function eksekusiSelesaiDaruratTanpaGps() {
    let ctx = window._daruratGpsCtx;
    if (!ctx || !ctx.group) return;

    if (ctx.elapsedMenit < 5) {
        let lanjut = confirm(`Pengantaran baru berjalan ${ctx.elapsedMenit} menit sejak berangkat.\n\nYakin pakan sudah selesai diturunkan di ${ctx.targetRelasi} dan lanjutkan Selesai Darurat (tanpa menyimpan GPS)?`);
        if (!lanjut) return;
    }

    let alasan = document.getElementById('darurat-gps-alasan-select')?.value || 'Lupa klik saat di kandang';
    let btn = document.getElementById('btn-konfirmasi-selesai-darurat');
    let origHtml = btn ? btn.innerHTML : '';
    if (btn) { btn.disabled = true; btn.innerText = 'Menyelesaikan...'; }

    let g = ctx.group;
    let nowIso = new Date().toISOString();
    let headers = getSupaWriteHeaders('minimal');
    let isMultiDrop = g.trips.length === 1 && g.relasiList.length > 1 && Boolean(ctx.encodedDropRelasi);
    let allFinished = true;

    try {
        if (isMultiDrop) {
            let tr = g.trips[0];
            let manifest = parseManifestSafe(tr).map((m, idx) => {
                let copy = { ...m };
                if (copy.relasi === ctx.targetRelasi) {
                    copy._drop_done = true;
                    copy._drop_time = nowIso;
                    copy._drop_darurat = true;
                }
                if (idx === 0) {
                    copy._selesai_darurat = true;
                    copy._darurat_alasan = alasan;
                    copy._darurat_oleh = activeUser || 'Kru';
                    copy._darurat_at = nowIso;
                }
                return copy;
            });
            allFinished = manifest.every(m => m._drop_done);
            let patchBody = { manifest_items: manifest };
            if (allFinished) {
                patchBody.status_trip = 'SELESAI';
                patchBody.waktu_selesai = nowIso;
                patchBody.selesai_oleh = activeUser || 'Kru';
            }
            let resPatch = await fetch(`${SUPA_URL}/rest/v1/trip_pengiriman?id=eq.${tr.id}`, {
                method: 'PATCH',
                headers,
                body: JSON.stringify(patchBody)
            });
            if (!resPatch.ok) throw new Error('Gagal menyimpan status selesai darurat.');
        } else {
            for (let tr of g.trips) {
                let manifest = parseManifestSafe(tr).map(m => ({ ...m }));
                if (manifest.length === 0) manifest = [{ relasi: ctx.targetRelasi, pakan: 'Pakan', qty: tr.total_kg || 0 }];
                manifest[0]._selesai_darurat = true;
                manifest[0]._darurat_alasan = alasan;
                manifest[0]._darurat_oleh = activeUser || 'Kru';
                manifest[0]._darurat_at = nowIso;

                let resPatch = await fetch(`${SUPA_URL}/rest/v1/trip_pengiriman?id=eq.${tr.id}`, {
                    method: 'PATCH',
                    headers,
                    body: JSON.stringify({
                        status_trip: 'SELESAI',
                        waktu_selesai: nowIso,
                        selesai_oleh: (activeUser || 'Kru') + ' (Darurat)',
                        manifest_items: manifest
                    })
                });
                if (!resPatch.ok) throw new Error(`Gagal menyelesaikan trip #${tr.id}`);
            }
        }

        tutupModalSelesaiDaruratGps();

        if (allFinished) {
            let nKru = Math.max(1, g.kruIds.length);
            let perOrang = Math.floor(g.poolRp / nKru);
            tampilkanModalSelebrasi(g.relasiText, perOrang, 0, false);
            if (typeof window.kirimPushNotifCBL === 'function') {
                window.kirimPushNotifCBL({
                    targetRoles: ['admin'],
                    excludeUserId: window.activeUserId || null,
                    title: `Selesai Darurat (Tanpa GPS): ${g.relasiText}`,
                    body: `${g.armadaText || '-'} · Oleh ${activeUser || 'Kru'} · Alasan: ${alasan}`,
                    tag: `admin-darurat-${g.groupKey}`
                });
            }
        } else {
            alert(`Drop di ${ctx.targetRelasi} ditandai Selesai Darurat (tanpa simpan GPS). Lanjutkan ke titik berikutnya.`);
        }

        if (typeof broadcastRealtimeUpdate === 'function') {
            broadcastRealtimeUpdate({
                tipe: 'TRIP_UPDATE',
                relasi: ctx.targetRelasi,
                status: allFinished ? 'SELESAI' : 'BERANGKAT',
                petugas: activeUser,
                timestamp: Date.now()
            });
        }

        await refreshAntreanDriver();
        await loadDompetDriver();
        await loadDriverMonthlyStats();
    } catch (err) {
        alert("Gagal menyelesaikan darurat: " + err.message);
    } finally {
        if (btn) { btn.disabled = false; btn.innerHTML = origHtml; }
    }
}

// Legacy compatibility stubs (tidak lagi dipakai di UI baru tapi tetap aman jika ada pemanggil lama)
function renderArmadaKernekPills() { }
function selectArmadaPill(armadaPlat) { window.tripState.currentArmada = armadaPlat; }
function selectKernekChip() { }
function resetKernekSelection() { }
function mulaiAntarKonsumen() { }
function hitungTotalBawaRelasi() { }
function validasiDanHitungBawa() { }
function setBawaFullTx() { }
function setBawaNolTx() { }
function setBawaSemuaItemRelasi() { }
function konfirmasiSelesaiPengiriman() { }
async function cekTripAktifDriver() { await refreshAntreanDriver(true); }

// Pop-up Selebrasi Psikologis (+Rp Masuk ke Dompet!)
function tampilkanModalSelebrasi(namaRelasi, rupiahKirim, legKm, kembaliKeGudang = true) {
    let modal = document.getElementById('driver-celebration-modal');
    if (!modal) return;
    let nf = new Intl.NumberFormat('id-ID');

    let elNama = document.getElementById('celeb-nama-peternak');
    let elUang = document.getElementById('celeb-nominal-uang');
    let elKm = document.getElementById('celeb-km-poin');
    if (elNama) elNama.innerText = namaRelasi;
    if (elUang) elUang.innerText = `+Rp ${nf.format(rupiahKirim)} / org`;
    if (elKm) {
        elKm.innerText = legKm > 0
            ? `Estimasi jarak PP ${legKm} Km • Saldo langsung masuk Tabungan Dompet`
            : `Saldo sharing langsung masuk ke Tabungan Dompet masing-masing kru`;
    }

    modal.classList.remove('hidden');

    try {
        let audio = new Audio('notif.wav');
        audio.play().catch(() => { });
    } catch (e) { }
}

function tutupModalSelebrasi() {
    document.getElementById('driver-celebration-modal')?.classList.add('hidden');
}

// ====================================================================
// 6. DOMPET DRIVER & KLAIM INSENTIF (SALDO BERJALAN & KARTU MUTASI)
// ====================================================================

let currentDompetFilter = 'bulanan';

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
        let saldoTabunganAktif = totalHakAll - totalSudahCair; // Bisa negatif jika ada penyesuaian/sanggahan pasca cair
        let saldoBisaDiajukan = Math.max(0, saldoTabunganAktif - totalMenunggu);

        // Cek kuota pengajuan mandiri kru: maksimal 1x per bulan (status MENUNGGU atau CAIR)
        let ymNow = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
        let klaimMandiriBulanIni = myClaims.filter(k => {
            if (k.jenis_klaim === 'UPAH_PANGGUL' || k.jenis_klaim === 'UPAH_GILING') return false;
            if (k.status !== 'MENUNGGU' && k.status !== 'CAIR') return false;
            let tglK = String(k.tanggal || k.tanggal_pengajuan || '').slice(0, 7);
            return tglK === ymNow;
        });
        let sudahAjukanBulanIni = klaimMandiriBulanIni.length > 0;

        window._dompetKruState = {
            ...window._dompetKruState,
            saldoTabunganAktif,
            saldoBisaDiajukan,
            totalHakAll,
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
            if (elSaldoUtama) elSaldoUtama.style.color = '';
            animateCountUp('dompet-total-upah', saldoTabunganAktif, 700);
        }
        let elHakAll = document.getElementById('dompet-total-hak-all');
        let elCairAll = document.getElementById('dompet-total-sudah-cair');
        if (elHakAll) elHakAll.innerText = `Rp ${nf.format(totalHakAll)}`;
        if (elCairAll) elCairAll.innerText = `Rp ${nf.format(totalSudahCair)}`;

        let pendingBanner = document.getElementById('dompet-pending-claim-banner');
        if (pendingBanner) {
            if (saldoTabunganAktif < 0) {
                pendingBanner.classList.remove('hidden');
                pendingBanner.innerHTML = `<span style="display:inline-flex; align-items:center; gap:4px; flex-wrap:wrap; justify-content:center; color:#fef08a;"><span class="material-symbols-outlined" style="font-size:15px;">info</span>Saldo penyesuaian <b>-Rp ${nf.format(Math.abs(saldoTabunganAktif))}</b> (kelebihan cair akibat penyesuaian/sanggahan kru — otomatis terpotong dari insentif berikutnya)</span>`;
            } else if (totalMenunggu > 0) {
                pendingBanner.classList.remove('hidden');
                pendingBanner.innerHTML = `<span style="display:inline-flex; align-items:center; gap:4px; flex-wrap:wrap; justify-content:center;"><span class="material-symbols-outlined" style="font-size:15px;">hourglass_top</span>Ada pengajuan pencairan menunggu persetujuan Admin: <b>Rp ${nf.format(totalMenunggu)}</b> (Kuota pengajuan mandiri 1x/bulan sudah terpakai)</span>`;
            } else if (sudahAjukanBulanIni) {
                pendingBanner.classList.remove('hidden');
                pendingBanner.innerHTML = `<span style="display:inline-flex; align-items:center; gap:4px; flex-wrap:wrap; justify-content:center;"><span class="material-symbols-outlined" style="font-size:15px;">event_available</span>Kuota pengajuan pencairan mandiri bulan ini (1x/bulan) sudah digunakan. Pengajuan berikutnya dibuka bulan depan, atau hubungi Admin.</span>`;
            } else {
                pendingBanner.classList.add('hidden');
                pendingBanner.innerHTML = '';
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

        // B. RENDER BUKU MUTASI & RIWAYAT PENCAIRAN PERIODE TERPILIH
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
        ].sort((a, b) => {
            let dA = String(a.tanggal || '') + ' ' + String(a.waktu_selesai || a.created_at || '');
            let dB = String(b.tanggal || '') + ' ' + String(b.waktu_selesai || b.created_at || '');
            return dB.localeCompare(dA);
        });
        let myPeriodClaims = myClaims.filter(k => (!k.tanggal) || (k.tanggal >= startDate && k.tanggal <= endDate));
        window.tripState.cachedPeriodTrips = myPeriodTrips;
        window.tripState.currentFilterLabel = labelPeriode;
        window.tripState.currentFilterMode = filterMode;

        let totalUpahPeriode = 0;
        let totalCairPeriode = myPeriodClaims.filter(k => k.status === 'CAIR').reduce((s, k) => s + k.nominal, 0);

        let listRiwayat = document.getElementById('driver-riwayat-list');
        let tbodyRiwayat = document.getElementById('driver-riwayat-tbody');

        // Render kartu pencairan dulu di bagian atas mutasi periode
        let claimCardsHtml = myPeriodClaims.map(k => {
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
                        ${k.status === 'MENUNGGU' ? `
                            <button type="button" onclick="batalkanKlaimPencairanKru(${k.id})" style="margin-top:3px; background:#ffffff; color:#dc2626; border:1px solid #fecaca; font-size:9.5px; font-weight:800; padding:2px 7px; border-radius:5px; cursor:pointer;">Batalkan</button>
                        ` : ''}
                    </div>
                </div>
            `;
        }).join('');

        let tripCardsHtml = myPeriodTrips.map(tr => {
            let meta = getTripMetaInfo(tr);
            let manifest = parseManifestSafe(tr);
            let isBongkarMasuk = meta.isBongkarMasuk;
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

            let upahSaya = 0, tarif = 0, nKru = nKruTrip;
            if (!isBongkarMasuk) {
                let resU = hitungUpahSayaDiTrip(tr, meUser.id);
                upahSaya = resU.upah;
                tarif = resU.tarif;
                nKru = resU.nKru;
                totalUpahPeriode += upahSaya;
            }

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
                            <div style="font-size:9.5px; font-weight:700; color:#64748b; margin-top:2px;">${isBongkarMasuk ? 'Sudah Cair (Tunai)' : (meta.kruSetBy ? `Oleh: ${meta.kruSetBy}` : 'Masuk Tabungan')}</div>
                        </div>
                        <span class="material-symbols-outlined" style="font-size:16px; color:#94a3b8;">chevron_right</span>
                    </div>
                </div>
            `;
        }).join('');

        if (!claimCardsHtml && !tripCardsHtml) {
            let emptyMsg = `<div style="text-align:center; padding:28px 15px; color:#94a3b8; font-style:italic;">Belum ada riwayat mutasi untuk periode ${labelPeriode}.</div>`;
            if (listRiwayat) listRiwayat.innerHTML = emptyMsg;
            if (tbodyRiwayat) tbodyRiwayat.innerHTML = '';
        } else {
            if (listRiwayat) listRiwayat.innerHTML = claimCardsHtml + tripCardsHtml;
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

function bukaModalAjukanPencairanKru(targetAdminObj = null) {
    let modal = document.getElementById('modal-ajukan-cair-kru');
    if (!modal) return;
    let nf = new Intl.NumberFormat('id-ID');

    let target = null;
    if (targetAdminObj && targetAdminObj.userId) {
        target = {
            userId: Number(targetAdminObj.userId),
            nama: targetAdminObj.nama || 'Kru',
            role: targetAdminObj.role || 'kru',
            maxNominal: Math.max(0, Math.round(Number(targetAdminObj.maxNominal) || 0)),
            isAdminDirect: true
        };
    } else {
        let meUser = (window.tripState.cachedUsers || []).find(u => u.nama === activeUser);
        if (!meUser) return alert("Akun kru tidak ditemukan.");
        if (window._dompetKruState?.sudahAjukanBulanIni) {
            return alert("Pengajuan pencairan mandiri maksimal 1x dalam 1 bulan.\n\nKamu sudah mengajukan pencairan pada bulan ini. Pengajuan mandiri berikutnya bisa dilakukan bulan depan, atau hubungi Admin jika ada kebutuhan mendesak.");
        }
        target = {
            userId: meUser.id,
            nama: meUser.nama,
            role: meUser.role || 'kru',
            maxNominal: Math.max(0, window._dompetKruState.saldoBisaDiajukan || 0),
            isAdminDirect: false
        };
    }

    if (target.maxNominal <= 0) {
        return alert(target.isAdminDirect
            ? `Saldo tabungan ${target.nama} saat ini Rp 0.`
            : `Saldo tabungan yang bisa diajukan saat ini Rp 0 (atau seluruh saldo sedang menunggu persetujuan Admin).`);
    }

    window._dompetKruState.modalTarget = target;

    let elTitle = document.getElementById('modal-cair-kru-title');
    let elSaldo = document.getElementById('modal-cair-kru-saldo');
    let elNama = document.getElementById('modal-cair-kru-nama');
    let elNom = document.getElementById('input-nominal-cair-kru');
    let elCat = document.getElementById('input-catatan-cair-kru');
    let btnSub = document.getElementById('btn-submit-cair-kru');

    if (elTitle) elTitle.innerText = target.isAdminDirect ? 'Cairkan Tabungan Kru (Admin)' : 'Ajukan Pencairan Tabungan';
    if (elSaldo) elSaldo.innerText = `Rp ${nf.format(target.maxNominal)}`;
    if (elNama) elNama.innerText = `${target.nama} (${target.role})`;
    if (elNom) elNom.value = nf.format(target.maxNominal);
    if (elCat) elCat.value = '';
    if (btnSub) btnSub.innerText = target.isAdminDirect ? 'Cairkan Sekarang' : 'Ajukan Pencairan';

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
    let catatan = String(document.getElementById('input-catatan-cair-kru')?.value || '').trim();

    if (nominal <= 0) return alert("Masukkan nominal pencairan lebih dari Rp 0.");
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
                cashflowId = await catatPencairanKruKeCashflow(target.nama, nominal, catatan, tglToday);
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

        let claimMeta = {
            user_id: target.userId,
            nama_kru: target.nama,
            role_kru: target.role,
            jenis_klaim: jenisKlaim,
            nominal: nominal,
            status: isDirect ? 'CAIR' : 'MENUNGGU',
            tanggal_pengajuan: nowIso,
            tanggal_cair: isDirect ? nowIso : null,
            catatan: catatan,
            disetujui_oleh: isDirect ? (activeUser || 'Admin') : '',
            cashflow_id: cashflowId,
            snapshot_slip: snapshotSlip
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

        let res = await fetch(`${SUPA_URL}/rest/v1/trip_pengiriman`, {
            method: 'POST',
            headers,
            body: JSON.stringify(payload)
        });
        if (!res.ok) {
            let errTxt = await res.text().catch(() => '');
            throw new Error(errTxt || 'Gagal menyimpan pencairan.');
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

async function catatPencairanKruKeCashflow(namaKru, nominal, catatan, tanggal) {
    try {
        let ket = `Pencairan Tabungan Sharing Pakan - ${namaKru}${catatan ? ` (${catatan})` : ''}`;
        let payload = {
            tanggal: tanggal || new Date().toISOString().split('T')[0],
            jenis: 'Keluar',
            kategori: 'Insentif / Sharing Kru',
            keterangan: ket,
            nominal: Math.round(Number(nominal) || 0),
            metode: 'Cash',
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
    let labelNominal = document.getElementById('bbm-label-nominal');
    let iconEl = document.getElementById('bbm-kategori-icon');

    let iconMap = {
        'BBM / Solar': { icon: 'local_gas_station', color: '#2563eb' },
        'Ban / Isi Angin': { icon: 'tire_repair', color: '#dc2626' },
        'Servis / Ganti Oli': { icon: 'build', color: '#0284c7' },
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
        if (labelNominal) labelNominal.innerHTML = `Nominal Biaya Bensin (Rp) <span style="color:#dc2626;">*Wajib</span>:`;
    } else {
        if (colLiter) colLiter.style.display = 'none';
        if (rowDetail) rowDetail.style.display = 'block';
        if (labelNominal) labelNominal.innerHTML = `Biaya / Ongkos (Rp) <span style="color:#dc2626;">*Wajib</span>:`;
    }
}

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
                'Prefer': 'return=minimal'
            },
            body: JSON.stringify(payloadCF)
        });

        if (!res.ok) {
            let err = await res.json();
            throw new Error(err.message || "Gagal mencatat pengeluaran");
        }

        // Broadcast Realtime ke Kasir / Admin Kantor
        if (typeof broadcastRealtimeUpdate === 'function') {
            broadcastRealtimeUpdate(payloadCF);
        }

        tutupModalCatatBBM();
        alert(`✅ Berhasil! Laporan ${kategori} Rp ${new Intl.NumberFormat('id-ID').format(nominal)} untuk armada ${armada} telah tercatat di Laporan Uang Keluar.`);

        // Segarkan data di admin jika terbuka
        if (typeof loadLogBBMAdmin === 'function') {
            loadLogBBMAdmin();
        }
    } catch (err) {
        alert("Gagal mencatat operasional: " + err.message);
    } finally {
        if (btn) { btn.disabled = false; btn.innerHTML = originalHtml; }
    }
}

// Beralih Tab di Layar Driver (Order Kirim vs Log Armada vs Dompet)
function pindahDriverTab(tab) {
    let meUser = (window.tripState.cachedUsers || []).find(u => u.nama === activeUser);
    let myRole = (meUser?.role || (typeof currentRole !== 'undefined' ? currentRole : '') || 'sopir').toLowerCase();
    if (tab === 'armada' && myRole.includes('kernek')) {
        tab = 'order'; // Role kernek tidak memiliki akses log armada
    }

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
        if (viewOrder) viewOrder.classList.remove('hidden');
        refreshAntreanDriver();
    } else if (tab === 'riwayat') {
        if (viewRiwayat) viewRiwayat.classList.remove('hidden');
        if (typeof loadRiwayatTransparansiKru === 'function') loadRiwayatTransparansiKru();
    } else if (tab === 'armada') {
        if (viewArmada) viewArmada.classList.remove('hidden');
        loadArmadaDriver();
    } else {
        if (viewDompet) viewDompet.classList.remove('hidden');
        let elTotalUpah = document.getElementById('dompet-total-upah');
        if (elTotalUpah) elTotalUpah.innerText = 'Rp 0';
        loadDompetDriver();
    }
}

// Muat Log Khusus Armada yang Dipegang Supir yang Sedang Login
async function loadArmadaDriver() {
    let user = (window.tripState.cachedUsers || []).find(u => u.nama === activeUser) || {};
    let uName = (user.nama || activeUser || '').toLowerCase();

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
    let servisContainer = document.getElementById('driver-armada-servis-list');
    let ritContainer = document.getElementById('driver-armada-rit-list');

    let nf = new Intl.NumberFormat('id-ID');

    try {
        let p1 = fetch(`${SUPA_URL}/rest/v1/cashflow?jenis=eq.Keluar&order=tanggal.desc,created_at.desc&limit=150`, {
            headers: { 'apikey': SUPA_ANON_KEY, 'Authorization': `Bearer ${SUPA_ANON_KEY}` }
        }).then(r => r.json());

        let p2 = fetch(`${SUPA_URL}/rest/v1/trip_pengiriman?order=tanggal.desc,created_at.desc&limit=100`, {
            headers: { 'apikey': SUPA_ANON_KEY, 'Authorization': `Bearer ${SUPA_ANON_KEY}` }
        }).then(r => r.json());

        let [rawCF, rawTrips] = await Promise.all([p1, p2]);

        // Filter expenses khusus armada ini
        let myExpenses = (Array.isArray(rawCF) ? rawCF : []).filter(item => {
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

        // Render List Catatan Servis & BBM
        if (servisContainer) {
            if (myExpenses.length === 0) {
                servisContainer.innerHTML = `<div style="text-align:center; padding:25px; color:#94a3b8; font-style:italic; background:#ffffff; border-radius:10px; border:1px solid #e2e8f0;">Belum ada catatan servis/BBM untuk mobil ${targetArmada}.</div>`;
            } else {
                servisContainer.innerHTML = myExpenses.map(item => {
                    let ket = item.keterangan || '-';
                    let odoM = ket.match(/Spido:\s*([0-9]+)\s*KM/i);
                    let odoStr = odoM ? ` • Spido: ${nf.format(odoM[1])} KM` : '';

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

                    let buktiBtn = (item.bukti_url && item.bukti_url !== '-')
                        ? `<a href="${item.bukti_url}" target="_blank" style="background:#eff6ff; color:#2563eb; font-size:10px; font-weight:700; padding:2px 6px; border-radius:4px; text-decoration:none; display:inline-flex; align-items:center; gap:2px;">
                             <span class="material-symbols-outlined" style="font-size:12px;">receipt</span> Bukti
                           </a>`
                        : '';

                    return `
                        <div style="background:#ffffff; border:1px solid #e2e8f0; border-radius:10px; padding:12px; margin-bottom:8px; box-shadow:0 1px 3px rgba(0,0,0,0.02);">
                            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
                                <div style="display:flex; align-items:center; gap:6px;">
                                    ${katBadge}
                                    <span style="font-size:10px; color:#64748b;">${item.tanggal}</span>
                                </div>
                                <div style="font-size:13px; font-weight:800; color:#15803d;">Rp ${nf.format(item.nominal)}</div>
                            </div>
                            <div style="font-size:11px; color:#334155; line-height:1.4;">${ket}</div>
                            <div style="display:flex; justify-content:space-between; align-items:center; margin-top:6px; font-size:10px; color:#64748b;">
                                <span>Dicatat oleh: <b>${item.petugas || supirLabel}</b>${odoStr}</span>
                                ${buktiBtn}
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
function cetakSlipKlaimDriver(targetUserParam = null, customTripsParam = null, customFilterLabel = null, frozenClaimParam = null) {
    let meUser = targetUserParam || (window.tripState.cachedUsers || []).find(u => u.nama === activeUser);
    if (!meUser) {
        alert("Sesi kru/driver tidak ditemukan.");
        return;
    }

    let unclaimedTrips = window.tripState.cachedUnclaimedTrips || [];
    let periodTrips = window.tripState.cachedPeriodTrips || [];
    let filterLabel = customFilterLabel || window.tripState.currentFilterLabel || 'Bulan Ini';
    let hasFrozenSnap = Boolean(frozenClaimParam && frozenClaimParam.snapshot_slip && frozenClaimParam.snapshot_slip.relasiSummary);

    // Prioritaskan mencetak daftar trip yang diberikan secara spesifik, atau yang belum dicairkan jika ada, atau daftar mutasi periode jika semua sudah cair
    let rawTrips = customTripsParam || ((unclaimedTrips.length > 0) ? unclaimedTrips : periodTrips);
    let tripsToPrint = (rawTrips || []).filter(tr => tr.status_trip === 'SELESAI');
    let hasBelumCair = tripsToPrint.some(tr => !tr.status_klaim || tr.status_klaim !== 'SUDAH_CAIR');
    let isPengajuanKlaim = frozenClaimParam ? (frozenClaimParam.status !== 'CAIR') : hasBelumCair;

    if (!hasFrozenSnap && (!tripsToPrint || tripsToPrint.length === 0)) {
        alert(`Tidak ada data pengantaran untuk ${meUser.nama} pada periode ${filterLabel}.`);
        return;
    }

    let nf = new Intl.NumberFormat('id-ID');
    let userDict = {};
    (window.tripState.cachedUsers || []).forEach(u => { userDict[u.id] = u.nama; });

    let tglCetak = new Date().toLocaleDateString('id-ID', {
        day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit'
    });

    let totalGrossKg = 0;
    let totalUpahPrint = 0;
    let totalKgPrint = 0;
    let totalRitPrint = 0;
    let relasiSummary = {};

    if (hasFrozenSnap) {
        let sn = frozenClaimParam.snapshot_slip;
        totalRitPrint = Number(sn.totalRit) || 0;
        totalGrossKg = Number(sn.totalGrossKg) || 0;
        totalKgPrint = Number(sn.totalPorsiKg) || 0;
        totalUpahPrint = Math.round(Number(frozenClaimParam.nominal) || 0);
        relasiSummary = sn.relasiSummary || {};
    } else {
        totalRitPrint = tripsToPrint.length;
        tripsToPrint.forEach(tr => {
            let rNama = tr.manifest_items?.[0]?.relasi || tr.catatan || 'Pengantaran';
            let trKg = parseFloat(tr.total_kg) || 0;
            totalGrossKg += trKg;

            let { upah: upahSaya, porsiKg } = hitungUpahSayaDiTrip(tr, meUser.id);
            totalUpahPrint += upahSaya;
            totalKgPrint += porsiKg;

            if (!relasiSummary[rNama]) {
                relasiSummary[rNama] = { rit: 0, grossKg: 0, upah: 0 };
            }
            relasiSummary[rNama].rit += 1;
            relasiSummary[rNama].grossKg += trKg;
            relasiSummary[rNama].upah += upahSaya;
        });

        // Kunci nominal slip sesuai nominal pengajuan bila dicetak dari Antrean Pengajuan
        if (frozenClaimParam && Number(frozenClaimParam.nominal) > 0) {
            totalUpahPrint = Math.round(Number(frozenClaimParam.nominal));
        }
    }

    let avgKgPerRit = totalRitPrint > 0 ? Math.round(totalGrossKg / totalRitPrint) : 0;

    let armadaStandar = '-';
    let userNamaLower = (meUser.nama || '').toLowerCase();
    let userRoleLower = (meUser.role || '').toLowerCase();
    if (userRoleLower.includes('sopir') || userRoleLower.includes('supir')) {
        if (userNamaLower.includes('hilman')) {
            armadaStandar = 'D 8707 UE (Suzuki Carry)';
        } else if (userNamaLower.includes('adi')) {
            armadaStandar = 'D 8142 UK (Daihatsu Grand Max)';
        } else if (meUser.armada_default) {
            armadaStandar = meUser.armada_default;
        }
    } else if (userRoleLower.includes('kernek')) {
        armadaStandar = 'Fleksibel (Sesuai Sopir)';
    }

    let sortedSlipDates = tripsToPrint
        .map(t => String(t.tanggal || '').slice(0, 10))
        .filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d))
        .sort();
    let fmtTglIndoSlip = (iso) => iso ? iso.split('-').reverse().join('/') : '-';
    let periodeDetailLabel = (hasFrozenSnap && frozenClaimParam.snapshot_slip.periodeLabel)
        ? frozenClaimParam.snapshot_slip.periodeLabel
        : filterLabel;
    if (!hasFrozenSnap && sortedSlipDates.length > 0) {
        let firstSlipD = sortedSlipDates[0];
        let lastSlipD = sortedSlipDates[sortedSlipDates.length - 1];
        periodeDetailLabel = (firstSlipD === lastSlipD)
            ? fmtTglIndoSlip(firstSlipD)
            : `${fmtTglIndoSlip(firstSlipD)} s/d ${fmtTglIndoSlip(lastSlipD)}`;
    }
    let logoUrlSlip = '';
    try { logoUrlSlip = new URL('Logo CBL.png', window.location.href).href; } catch (e) { logoUrlSlip = './Logo CBL.png'; }

    let safeUserNama = (meUser.nama || 'Driver').replace(/[^a-zA-Z0-9]/g, '_');
    let safeFilter = (periodeDetailLabel || filterLabel || 'Klaim').replace(/[^a-zA-Z0-9]/g, '_');
    let namaFilePdf = `Slip_Klaim_Upah_${safeUserNama}_${safeFilter}.pdf`;

    let baseUrl = window.location.href.split('?')[0];
    let verificationUrl = `${baseUrl}?klaim_kru=${encodeURIComponent(meUser.nama)}&periode=${encodeURIComponent(filterLabel)}`;

    let relasiKeys = Object.keys(relasiSummary);
    const FIRST_PAGE_ROWS = 22;
    const NEXT_PAGE_ROWS = 30;
    let relasiChunks = [];
    if (relasiKeys.length <= FIRST_PAGE_ROWS) {
        relasiChunks.push({ startIdx: 0, keys: relasiKeys, pageNum: 1 });
    } else {
        relasiChunks.push({ startIdx: 0, keys: relasiKeys.slice(0, FIRST_PAGE_ROWS), pageNum: 1 });
        let cursor = FIRST_PAGE_ROWS;
        let pNum = 2;
        while (cursor < relasiKeys.length) {
            relasiChunks.push({ startIdx: cursor, keys: relasiKeys.slice(cursor, cursor + NEXT_PAGE_ROWS), pageNum: pNum });
            cursor += NEXT_PAGE_ROWS;
            pNum++;
        }
    }

    let tarifRefTgl = (hasFrozenSnap && frozenClaimParam.snapshot_slip.tarifRefTgl)
        ? frozenClaimParam.snapshot_slip.tarifRefTgl
        : (sortedSlipDates.length > 0 ? sortedSlipDates[sortedSlipDates.length - 1] : '');
    let tarifLabelSlip = (tarifRefTgl && tarifRefTgl < '2027-01-01') ? 'Rp 10 / Kg (Transisi Des \'26)' : 'Rp 15 / Kg (Bagi Rata Kru)';

    let relasiTablesHtml = relasiChunks.map((chunk, cIdx) => {
        let rowsHtml = chunk.keys.map((rName, localIdx) => {
            let it = relasiSummary[rName];
            let noUrut = chunk.startIdx + localIdx + 1;
            return `
                <tr style="font-size:10.5px;">
                    <td style="border:1px solid #cbd5e1; padding:5px 8px; text-align:center; color:#64748b;">${noUrut}</td>
                    <td style="border:1px solid #cbd5e1; padding:5px 8px; font-weight:600; color:#0f172a;">${rName}</td>
                    <td style="border:1px solid #cbd5e1; padding:5px 8px; text-align:center; font-weight:700; color:#0f172a;">${it.rit} Rit</td>
                    <td style="border:1px solid #cbd5e1; padding:5px 8px; text-align:right; color:#0f172a;">${nf.format(it.grossKg)} Kg</td>
                    <td style="border:1px solid #cbd5e1; padding:5px 8px; text-align:right; font-weight:700; color:#0f172a;">Rp ${nf.format(it.upah)}</td>
                </tr>
            `;
        }).join('');

        let headerTitle = cIdx === 0
            ? `<div style="font-size:11px; font-weight:700; color:#0f172a; margin:8px 0 5px 0;">Rekapitulasi Ritase per Relasi Tujuan:</div>`
            : `<div class="html2pdf__page-break"></div>
               <div style="font-size:11px; font-weight:700; color:#0f172a; margin:0 0 6px 0; display:flex; justify-content:space-between; align-items:center; border-bottom:1.5px solid #cbd5e1; padding-bottom:4px;">
                   <span>Lanjutan Rekapitulasi Ritase — ${meUser.nama} (${periodeDetailLabel})</span>
                   <span style="color:#64748b; font-size:10px;">Hal. ${chunk.pageNum}</span>
               </div>`;

        return `
            ${headerTitle}
            <table class="table-slip" style="margin-bottom:12px;">
                <thead>
                    <tr style="background:#f8fafc; font-size:10px;">
                        <th style="text-align:center; padding:5px 8px; width:30px; text-transform:uppercase; letter-spacing:0.3px; color:#334155;">No</th>
                        <th style="text-align:left; padding:5px 8px; text-transform:uppercase; letter-spacing:0.3px; color:#334155;">Relasi / Konsumen Tujuan</th>
                        <th style="text-align:center; padding:5px 8px; width:70px; text-transform:uppercase; letter-spacing:0.3px; color:#334155;">Ritase</th>
                        <th style="text-align:right; padding:5px 8px; width:110px; text-transform:uppercase; letter-spacing:0.3px; color:#334155;">Tonase Diangkut</th>
                        <th style="text-align:right; padding:5px 8px; width:120px; text-transform:uppercase; letter-spacing:0.3px; color:#334155;">Bagian Upah</th>
                    </tr>
                </thead>
                <tbody>
                    ${rowsHtml}
                </tbody>
            </table>
        `;
    }).join('');

    let docTitle = isPengajuanKlaim
        ? "FORM PENGAJUAN KLAIM UPAH INSENTIF"
        : `BUKTI PENCAIRAN & MUTASI INSENTIF (${filterLabel.toUpperCase()})`;

    let printWindow = window.open('', '_blank', 'width=900,height=950');
    if (!printWindow) {
        window.print();
        return;
    }

    printWindow.document.write(`
        <!DOCTYPE html>
        <html>
        <head>
            <meta charset="utf-8">
            <title>${docTitle} - PT CBL - ${meUser.nama}</title>
            <script src="https://cdnjs.cloudflare.com/ajax/libs/html2pdf.js/0.10.1/html2pdf.bundle.min.js"></script>
            <style>
                body {
                    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif;
                    padding: 24px;
                    color: #0f172a;
                    background: #fff;
                    margin: 0;
                }
                #printable-area {
                    width: 730px;
                    max-width: 100%;
                    margin: 0 auto;
                    background: #ffffff;
                }
                .header {
                    border-bottom: 2px solid #0f172a;
                    padding-bottom: 12px;
                    margin-bottom: 16px;
                    display: flex;
                    justify-content: space-between;
                    align-items: flex-start;
                }
                .company-name {
                    font-size: 18px;
                    font-weight: 800;
                    color: #0f172a;
                    letter-spacing: 0.5px;
                }
                .company-sub {
                    font-size: 11px;
                    color: #64748b;
                    margin-top: 2px;
                }
                .form-title {
                    font-size: 14px;
                    font-weight: 800;
                    color: #0f172a;
                    margin-top: 8px;
                    letter-spacing: 0.3px;
                }
                .badge-doc {
                    font-size: 11px;
                    font-weight: 700;
                    padding: 6px 12px;
                    background: #ffffff;
                    color: #000000;
                    border: 1.5px solid #000000;
                    border-radius: 6px;
                    text-align: right;
                }
                .info-grid {
                    display: grid;
                    grid-template-columns: 1fr 1fr;
                    gap: 10px;
                    background: #f8fafc;
                    border: 1px solid #cbd5e1;
                    border-radius: 8px;
                    padding: 10px 14px;
                    margin-bottom: 14px;
                    font-size: 11px;
                }
                .info-item {
                    display: flex;
                    justify-content: space-between;
                    padding: 2px 0;
                }
                .table-slip {
                    width: 100%;
                    border-collapse: collapse;
                    font-size: 11px;
                }
                .table-slip th {
                    background: #f8fafc;
                    border: 1px solid #cbd5e1;
                    padding: 6px 8px;
                    font-weight: 700;
                    color: #334155;
                    font-size: 10px;
                    text-transform: uppercase;
                    letter-spacing: 0.3px;
                }
                .table-slip td {
                    color: #0f172a;
                }
                .total-card {
                    background: #1e3a8a !important;
                    border: none !important;
                    border-radius: 8px;
                    padding: 12px 18px;
                    display: flex;
                    justify-content: space-between;
                    align-items: center;
                    color: #ffffff !important;
                    -webkit-print-color-adjust: exact;
                    print-color-adjust: exact;
                }
                .signatures {
                    display: grid;
                    grid-template-columns: 1fr 1fr;
                    gap: 48px;
                    max-width: 560px;
                    margin: 0 auto;
                    text-align: center;
                    font-size: 11px;
                    page-break-inside: avoid;
                }
                .sig-box {
                    padding-top: 45px;
                    border-top: 1px solid #334155;
                    font-weight: bold;
                }
                @media print {
                    body { padding: 0; }
                    .no-print { display: none !important; }
                    .total-card {
                        background: #1e3a8a !important;
                        color: #ffffff !important;
                        -webkit-print-color-adjust: exact;
                        print-color-adjust: exact;
                    }
                }
            </style>
        </head>
        <body>
            <div class="no-print" style="margin-bottom:15px; display:flex; justify-content:flex-end; gap:8px; flex-wrap:wrap;">
                <button onclick="kirimWhatsAppKlaim()" style="padding:8px 14px; background:#15803d; color:white; border:none; border-radius:6px; font-weight:bold; font-size:12px; cursor:pointer; display:inline-flex; align-items:center; gap:5px;">
                    📲 Kirim Ringkasan ke WhatsApp
                </button>
                <button id="btn-download-pdf" onclick="unduhPdfKlaim()" style="padding:8px 14px; background:#0284c7; color:white; border:none; border-radius:6px; font-weight:bold; font-size:12px; cursor:pointer; display:inline-flex; align-items:center; gap:5px;">
                    📥 Download File PDF (1 Lembar)
                </button>
                <button onclick="window.print()" style="padding:8px 14px; background:#1e3a8a; color:white; border:none; border-radius:6px; font-weight:bold; font-size:12px; cursor:pointer; display:inline-flex; align-items:center; gap:5px;">
                    🖨️ Cetak Dokumen
                </button>
                <button onclick="window.close()" style="padding:8px 14px; background:#64748b; color:white; border:none; border-radius:6px; font-size:12px; cursor:pointer;">
                    Tutup
                </button>
            </div>

            <div id="printable-area">
                <div class="header">
                    <div style="display:flex; align-items:center; gap:12px;">
                        <img src="${logoUrlSlip}" alt="Logo PT CBL" style="height:50px; width:auto; object-fit:contain; flex-shrink:0;" onerror="this.style.display='none'" />
                        <div>
                            <div class="company-name">PT CBL - LOGISTIK PENGIRIMAN PAKAN</div>
                            <div class="company-sub">Sistem Kartu Piutang & Manajemen Insentif Kru Lapangan</div>
                            <div class="form-title">${docTitle}</div>
                        </div>
                    </div>
                    <div class="badge-doc">
                        ${isPengajuanKlaim ? 'STATUS: PENGAJUAN KLAIM' : 'STATUS: SUDAH DICAIRKAN (LUNAS)'}<br>
                        <span style="font-size:10px; font-weight:normal; color:#475569;">Waktu Cetak: ${tglCetak}</span>
                    </div>
                </div>

                <div class="info-grid">
                    <div>
                        <div class="info-item"><span style="color:#64748b;">Nama Petugas:</span> <strong>${meUser.nama}</strong></div>
                        <div class="info-item"><span style="color:#64748b;">Role / Jabatan:</span> <strong style="text-transform:capitalize;">${meUser.role}</strong></div>
                        <div class="info-item"><span style="color:#64748b;">Armada Standar:</span> <strong>${armadaStandar}</strong></div>
                    </div>
                    <div>
                        <div class="info-item"><span style="color:#64748b;">Tarif Per Kg:</span> <strong>${tarifLabelSlip}</strong></div>
                        <div class="info-item"><span style="color:#64748b;">Jumlah Pengantaran:</span> <strong>${totalRitPrint} Rit</strong></div>
                        <div class="info-item"><span style="color:#64748b;">Periode Pengajuan:</span> <strong>${periodeDetailLabel}</strong></div>
                    </div>
                </div>

                <!-- 1. Indikator Kinerja & Muatan -->
                <table class="table-slip" style="margin-bottom:12px;">
                    <thead>
                        <tr style="background:#f8fafc; font-size:10px;">
                            <th style="text-align:left; padding:6px 10px; text-transform:uppercase; letter-spacing:0.3px; color:#334155;">Indikator Kinerja Pengantaran</th>
                            <th style="text-align:center; padding:6px 10px; width:130px; text-transform:uppercase; letter-spacing:0.3px; color:#334155;">Jumlah / Volume</th>
                            <th style="text-align:right; padding:6px 10px; width:180px; text-transform:uppercase; letter-spacing:0.3px; color:#334155;">Keterangan & Rata-rata</th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr style="font-size:11px;">
                            <td style="border:1px solid #cbd5e1; padding:7px 10px; font-weight:600; color:#0f172a;">Total Ritase Pengiriman Selesai</td>
                            <td style="border:1px solid #cbd5e1; padding:7px 10px; text-align:center; font-weight:700; color:#0f172a;">${totalRitPrint} Rit</td>
                            <td style="border:1px solid #cbd5e1; padding:7px 10px; text-align:right; font-size:10.5px; color:#475569;">Rata-rata: ${nf.format(avgKgPerRit)} Kg / Rit</td>
                        </tr>
                        <tr style="font-size:11px;">
                            <td style="border:1px solid #cbd5e1; padding:7px 10px; font-weight:600; color:#0f172a;">Total Muatan Fisik Bruto Diangkut</td>
                            <td style="border:1px solid #cbd5e1; padding:7px 10px; text-align:center; font-weight:700; color:#0f172a;">${nf.format(totalGrossKg)} Kg</td>
                            <td style="border:1px solid #cbd5e1; padding:7px 10px; text-align:right; font-size:10.5px; color:#475569;">Tonase kotor seluruh armada</td>
                        </tr>
                        <tr style="font-size:11px;">
                            <td style="border:1px solid #cbd5e1; padding:7px 10px; font-weight:600; color:#0f172a;">Porsi Beban Fisik Ditangani Petugas</td>
                            <td style="border:1px solid #cbd5e1; padding:7px 10px; text-align:center; font-weight:700; color:#0f172a;">${nf.format(totalKgPrint)} Kg</td>
                            <td style="border:1px solid #cbd5e1; padding:7px 10px; text-align:right; font-size:10.5px; color:#475569;">Dibagi rata kru aktif per trip</td>
                        </tr>
                    </tbody>
                </table>

                <!-- 2. Ringkasan per Relasi Konsumen (Auto-Paginated 15 baris Hal 1, 26 baris Hal 2+) -->
                ${relasiTablesHtml}

                <!-- 3. Kotak Total & Tanda Tangan Dua Pihak (Tetap menyatu rapi) -->
                <div style="page-break-inside:avoid; break-inside:avoid;">
                <div class="total-card" style="margin-bottom:22px;">
                    <div>
                        <div style="font-size:10px; color:#bfdbfe; font-weight:700; letter-spacing:0.5px;">TOTAL ESTIMASI BEBAN FISIK DITANGANI:</div>
                        <div style="font-size:17px; font-weight:800; color:#ffffff; margin-top:2px;">${nf.format(totalKgPrint)} Kg</div>
                    </div>
                    <div style="text-align:right;">
                        <div style="font-size:10px; color:#bfdbfe; font-weight:700; letter-spacing:0.5px;">TOTAL UPAH BERSIH KLAIM:</div>
                        <div style="font-size:22px; font-weight:900; color:#ffffff; margin-top:2px;">Rp ${nf.format(totalUpahPrint)}</div>
                    </div>
                </div>

                <!-- 4. Tanda Tangan Dua Pihak -->
                <div class="signatures">
                    <div>
                        <p style="margin-bottom:45px;">Diterima Oleh,</p>
                        <div class="sig-box">${meUser.nama}<br><span style="font-weight:normal; font-size:10px; color:#64748b; text-transform:capitalize;">(${meUser.role})</span></div>
                    </div>
                    <div>
                        <p style="margin-bottom:45px;">Disetujui Oleh,</p>
                        <div class="sig-box">Wildan<br><span style="font-weight:normal; font-size:10px; color:#64748b;">Admin Pusat &amp; Keuangan</span></div>
                    </div>
                </div>
                </div>
            </div>

            <script>
                var pesanWA = "*FORM PENGAJUAN KLAIM UPAH INSENTIF*\\n"
                    + "PT CBL - Logistik Pengiriman Pakan\\n\\n"
                    + "Petugas: *${meUser.nama}* (${meUser.role})\\n"
                    + "Periode Pengajuan: *${periodeDetailLabel}*\\n"
                    + "Jumlah Pengantaran: *${totalRitPrint} Rit*\\n"
                    + "Total Muatan Diangkut: ${nf.format(totalGrossKg)} Kg\\n"
                    + "Porsi Beban Fisik: ${nf.format(totalKgPrint)} Kg\\n"
                    + "Total Upah Bersih: *Rp ${nf.format(totalUpahPrint)}*\\n\\n"
                    + "Dokumen fisik ringkasan eksekutif telah ditandatangani. Mohon untuk diperiksa dan diproses pencairannya. Terima kasih.";

                function kirimWhatsAppKlaim() {
                    var waUrl = "https://api.whatsapp.com/send?text=" + encodeURIComponent(pesanWA);
                    window.open(waUrl, '_blank');
                }

                async function unduhPdfKlaim() {
                    var btn = document.getElementById('btn-download-pdf');
                    var oriText = btn.innerHTML;
                    btn.innerHTML = '⏳ Mengunduh PDF...';
                    btn.disabled = true;

                    var docEl = document.getElementById('printable-area');
                    var namaFile = "${namaFilePdf}";
                    var opt = {
                        margin: [0.35, 0.35, 0.35, 0.35],
                        filename: namaFile,
                        image: { type: 'jpeg', quality: 0.98 },
                        html2canvas: { scale: 2, useCORS: true, scrollY: 0 },
                        pagebreak: { mode: ['legacy'] },
                        jsPDF: { unit: 'in', format: 'a4', orientation: 'portrait' }
                    };

                    try {
                        await html2pdf().set(opt).from(docEl).save();
                    } catch (err) {
                        console.error(err);
                        alert("Gagal mengunduh otomatis, membuka dialog cetak...");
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
async function bukaModalAuditKlaimPublik(kruNama, periodeLabel) {
    let existing = document.getElementById('screen-audit-klaim-digital');
    if (existing) existing.remove();

    let screen = document.createElement('div');
    screen.id = 'screen-audit-klaim-digital';
    screen.style.cssText = 'position:fixed; top:0; left:0; width:100vw; height:100vh; background:#f8fafc; z-index:9999999; display:flex; flex-direction:column; overflow:hidden; font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;';
    screen.innerHTML = `
        <!-- Top Navbar -->
        <header style="background:linear-gradient(135deg, #1e3a8a, #1d4ed8); color:white; padding:14px 18px; display:flex; justify-content:space-between; align-items:center; box-shadow:0 2px 10px rgba(0,0,0,0.12); flex-shrink:0;">
            <div>
                <div style="display:inline-flex; align-items:center; gap:5px; background:rgba(255,255,255,0.18); padding:2px 8px; border-radius:12px; font-size:10px; font-weight:800; letter-spacing:0.5px; margin-bottom:3px;">
                    <span class="material-symbols-outlined" style="font-size:13px; color:#86efac;">verified</span> VERIFIKASI DIGITAL PT CBL
                </div>
                <h3 style="margin:0; font-size:16px; font-weight:800; letter-spacing:0.3px;">Audit Rincian Klaim Upah Insentif</h3>
                <div style="font-size:11.5px; opacity:0.9; margin-top:2px;">Petugas: <b>${kruNama}</b> | Periode: <b>${periodeLabel}</b></div>
            </div>
            <button type="button" onclick="tutupLayarAuditKlaimPublik()" style="background:rgba(255,255,255,0.18); border:1px solid rgba(255,255,255,0.3); color:white; padding:8px 14px; border-radius:8px; font-size:12px; font-weight:700; cursor:pointer; display:inline-flex; align-items:center; gap:4px;">
                <span>Selesai</span> ✕
            </button>
        </header>

        <!-- Main Content Area -->
        <main style="flex:1; overflow-y:auto; padding:16px; max-width:760px; width:100%; margin:0 auto; box-sizing:border-box;">
            <div style="margin-bottom:12px;">
                <input type="text" id="cari-audit-card-input" placeholder="🔍 Cari nama konsumen atau tanggal..." 
                       oninput="typeof cblDebounceCall === 'function' ? cblDebounceCall('auditKlaimSearch', () => filterCardsAuditKlaim(this.value), 180) : filterCardsAuditKlaim(this.value)" 
                       style="width:100%; box-sizing:border-box; padding:10px 14px; border:1px solid #cbd5e1; border-radius:10px; font-size:13px; background:#ffffff;">
            </div>

            <div id="audit-cards-container">
                <div style="text-align:center; padding:40px 20px; color:#64748b;">
                    <span class="material-symbols-outlined icon-spin" style="font-size:36px; color:#2563eb;">sync</span>
                    <div style="margin-top:10px; font-size:13px; font-weight:700;">Mengambil seluruh rincian riwayat pengantaran & muat...</div>
                </div>
            </div>
        </main>

        <footer style="background:#ffffff; border-top:1px solid #e2e8f0; padding:10px 18px; text-align:center; font-size:11px; color:#64748b; flex-shrink:0;">
            Sistem Kartu Piutang & Insentif Kru CBL • Verifikasi Dokumen Digital
        </footer>
    `;
    document.body.appendChild(screen);

    try {
        let users = [];
        if (window.tripState && Array.isArray(window.tripState.cachedUsers) && window.tripState.cachedUsers.length > 0) {
            users = window.tripState.cachedUsers;
        } else {
            let resUsers = await fetch(`${SUPA_URL}/rest/v1/users_app?select=*`, {
                headers: { 'apikey': SUPA_ANON_KEY, 'Authorization': `Bearer ${SUPA_ANON_KEY}` }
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

        let uDict = {};
        users.forEach(u => { uDict[u.id] = u.nama; });

        // Query seluruh trip SELESAI tanpa rest or filter agar pekerja_muat_ids (Hilman) ikut terambil
        let resTrips = await fetch(`${SUPA_URL}/rest/v1/trip_pengiriman?status_trip=eq.SELESAI&order=tanggal.desc,waktu_berangkat.desc&limit=300`, {
            headers: { 'apikey': SUPA_ANON_KEY, 'Authorization': `Bearer ${SUPA_ANON_KEY}` }
        });
        if (!resTrips.ok) throw new Error("Gagal mengambil riwayat trip dari server.");
        let allTrips = await resTrips.json();
        let userTrips = Array.isArray(allTrips) ? allTrips.filter(tr => isUserInTrip(tr, targetUser.id)) : [];

        // Filter periode jika ditentukan (contoh "Oktober 2026")
        let bulanIndo = {
            'januari': '01', 'februari': '02', 'maret': '03', 'april': '04',
            'mei': '05', 'juni': '06', 'juli': '07', 'agustus': '08',
            'september': '09', 'oktober': '10', 'november': '11', 'desember': '12'
        };
        let pLower = (periodeLabel || '').toLowerCase();
        let matchedMonth = Object.keys(bulanIndo).find(b => pLower.includes(b));
        let matchedYear = pLower.match(/\b(20\d\d)\b/);
        if (matchedMonth && matchedYear) {
            let ym = `${matchedYear[1]}-${bulanIndo[matchedMonth]}`;
            let filtered = userTrips.filter(tr => tr.tanggal && tr.tanggal.startsWith(ym));
            if (filtered.length > 0) {
                userTrips = filtered;
            }
        }

        let container = document.getElementById('audit-cards-container');
        if (!container) return;

        if (userTrips.length === 0) {
            container.innerHTML = `
                <div style="text-align:center; padding:50px 20px; color:#64748b; background:#ffffff; border-radius:12px; border:1px solid #e2e8f0;">
                    <span class="material-symbols-outlined" style="font-size:48px; color:#cbd5e1; margin-bottom:8px;">inbox</span>
                    <div style="font-weight:700; font-size:14px; color:#334155;">Tidak ada riwayat untuk ${targetUser.nama} pada periode ini.</div>
                </div>
            `;
            return;
        }

        let nf = new Intl.NumberFormat('id-ID');

        let cardsHtml = userTrips.map(tr => {
            let isMandiri = (tr.armada === 'Ambil Mandiri');
            let isTruk = (tr.armada === 'Truk' || tr.armada === 'D 8749 UA' || (tr.armada || '').includes('8749'));
            let rNama = tr.manifest_items?.[0]?.relasi || tr.catatan || 'Pengantaran';
            let trKg = parseFloat(tr.total_kg) || 0;
            let kmVal = parseFloat(tr.total_km) || 0;
            let kmText = (isMandiri || isTruk || kmVal === 0) ? '0 KM' : `${kmVal} KM`;

            let { upah } = hitungUpahSayaDiTrip(tr, targetUser.id);
            let tglFormatted = tr.tanggal ? tr.tanggal.split('-').reverse().slice(0, 2).join('/') : '-';
            let inisial = rNama.trim().slice(0, 2).toUpperCase() || 'TR';

            return `
                <div class="audit-trip-card" data-search="${rNama.toLowerCase()} ${tglFormatted}" style="background:#ffffff; border:1px solid #e2e8f0; border-radius:12px; padding:12px 15px; margin-bottom:10px; display:flex; justify-content:space-between; align-items:center; box-shadow:0 1px 3px rgba(0,0,0,0.03);">
                    <div style="display:flex; align-items:center; gap:12px; min-width:0;">
                        <div style="width:38px; height:38px; border-radius:50%; background:#f1f5f9; color:#0f172a; display:flex; align-items:center; justify-content:center; font-weight:800; font-size:12.5px; flex-shrink:0; border:1px solid #cbd5e1;">
                            ${inisial}
                        </div>
                        <div style="min-width:0;">
                            <div style="font-weight:800; font-size:13.5px; color:#0f172a; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${rNama}</div>
                            <div style="font-size:11.5px; color:#64748b; margin-top:2px;">
                                ${tglFormatted} • <b>${nf.format(trKg)} Kg</b> • <span>${kmText}</span>
                            </div>
                        </div>
                    </div>
                    <div style="text-align:right; display:flex; align-items:center; gap:10px; flex-shrink:0;">
                        <div style="font-size:15px; font-weight:800; color:#0f172a;">+Rp ${nf.format(upah)}</div>
                        <button type="button" onclick="bukaModalDetailAuditSingle('${tr.id}', '${targetUser.id}')" style="background:#f8fafc; color:#1e293b; border:1px solid #cbd5e1; padding:6px 10px; border-radius:8px; font-size:11px; font-weight:700; cursor:pointer;">
                            Rincian &gt;
                        </button>
                    </div>
                </div>
            `;
        }).join('');

        container.innerHTML = cardsHtml;
    } catch (e) {
        let container = document.getElementById('audit-cards-container');
        if (container) {
            container.innerHTML = `<div style="text-align:center; padding:30px; color:#dc2626; background:#fff; border-radius:12px; border:1px solid #fecaca;">Gagal memuat audit rincian: ${e.message}</div>`;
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
        let loginScr = document.getElementById('login-screen');
        if (loginScr) loginScr.style.setProperty('display', 'none', 'important');
        let appScr = document.getElementById('app-screen');
        if (appScr) appScr.classList.add('hidden');
        bukaModalAuditKlaimPublik(kruNama, periode);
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

    // 3. Render Panel Pengajuan Pencairan Pending
    if (pendingCountEl) pendingCountEl.innerText = pendingClaims.length;
    if (pendingBox) {
        if (pendingClaims.length === 0) {
            pendingBox.innerHTML = `<div style="font-size:11.5px; color:#64748b; font-style:italic; padding:6px 0;">Tidak ada pengajuan pencairan menunggu persetujuan saat ini.</div>`;
        } else {
            pendingBox.innerHTML = pendingClaims.map(k => {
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
    }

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
        let gpsBadge = (meta.isMutasi || meta.isBongkarMasuk || isMandiriAudit)
            ? ''
            : (((mapLat && mapLng)
                ? `<div style="margin-top:2px; display:inline-flex; align-items:center; gap:4px; flex-wrap:wrap; justify-content:center;">
                    <a href="https://www.google.com/maps?q=${mapLat},${mapLng}" target="_blank" title="Cek titik koordinat (${mapLat.toFixed(5)}, ${mapLng.toFixed(5)}) di Google Maps" style="font-size:9.5px; color:#15803d; font-weight:700; display:inline-flex; align-items:center; gap:2px; text-decoration:underline; cursor:pointer;"><span class="material-symbols-outlined" style="font-size:11px;">location_on</span>GPS Ada (Cek)</a>
                    <button type="button" onclick="resetTitikGpsKonsumenAdmin('${safeRelEnc}', ${tr.id})" title="Reset & hapus titik GPS konsumen dan trip ini" style="background:#fef2f2; color:#dc2626; border:1px solid #fecaca; border-radius:4px; padding:1px 3px; cursor:pointer; display:inline-flex; align-items:center; justify-content:center;"><span class="material-symbols-outlined" style="font-size:11px;">wrong_location</span></button>
                   </div>`
                : `<div style="font-size:9.5px; color:#d97706; font-weight:700; margin-top:2px; display:inline-flex; align-items:center; gap:2px;"><span class="material-symbols-outlined" style="font-size:11px;">location_off</span>Belum GPS</div>`) + daruratBadge + anomaliBadge);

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
                <td style="padding:8px; text-align:center;">${stBadge}${gpsBadge}</td>
                <td style="padding:8px; text-align:left; white-space:nowrap;">
                    <div style="display:inline-flex; align-items:center; justify-content:flex-start; gap:4px;">
                        <button type="button" onclick="bukaEditKruAdmin(${tr.id})" title="Edit Kru Terlibat"
                            style="background:#eff6ff; color:#1d4ed8; border:1px solid #bfdbfe; width:28px; height:28px; border-radius:6px; cursor:pointer; display:inline-flex; align-items:center; justify-content:center;">
                            <span class="material-symbols-outlined" style="font-size:15px;">edit</span>
                        </button>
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

        return `
            <div style="background:#ffffff; border:1px solid ${isMine ? '#bbf7d0' : '#e2e8f0'}; border-radius:12px; padding:11px 13px; margin-bottom:9px; box-shadow:0 1px 3px rgba(15,23,42,0.03);">
                <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:6px; flex-wrap:wrap;">
                    <div>
                        <div style="font-size:12.5px; font-weight:800; color:#0f172a;">${relText} <span style="color:#15803d;">(${nf.format(kg)} Kg)</span></div>
                        <div style="font-size:10px; color:#64748b; margin-top:2px;">${tr.tanggal}${jamStr ? ` · ${jamStr}` : ''} · ${formatArmadaShortLabel(tr.armada)} · Gudang ${meta.cabang || 'PM'}</div>
                    </div>
                    <div style="display:flex; align-items:center; gap:4px;">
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
    // Muat Keluar: 1 poin / 100 Kg | Bongkar Masuk: 1 poin / 100 Kg | Rit Jual: 5 poin | Rit Mutasi: 15 poin
    let rows = Object.values(map).map(u => {
        let poinMuat = Math.round(u.kgMuat / 100);
        let poinBongkar = Math.round(u.kgBongkar / 100);
        let poinRitJual = u.ritJual * 5;
        let poinRitMutasi = u.ritMutasi * 15;
        let totalPoin = poinMuat + poinBongkar + poinRitJual + poinRitMutasi;
        let totalKgFisik = u.kgMuat + u.kgBongkar + u.kgMutasi;
        let totalRit = u.ritJual + u.ritMutasi;
        let totalSuportif = u.ritMutasi + u.sesiBongkar;
        return {
            ...u,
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

    let nf = new Intl.NumberFormat('id-ID');
    let alasan = '';
    if (newStatus === 'CAIR') {
        let isUpahPanggul = (klaim.jenis_klaim === 'UPAH_PANGGUL');
        let chkCf = document.getElementById('chk-klaim-auto-cashflow');
        let autoCfMsg = isUpahPanggul
            ? '\n(Upah Panggul = Operasional Kandang, TIDAK dicatat ke Cashflow Pakan).'
            : ((!chkCf || chkCf.checked) ? '\nNominal juga akan dicatat otomatis sebagai Uang Keluar di Cashflow Pakan.' : '');
        let labelJenis = isUpahPanggul ? 'Upah Panggul' : 'tabungan Insentif Muat';
        if (!confirm(`Setujui & cairkan ${labelJenis} ${klaim.nama_kru} sebesar Rp ${nf.format(klaim.nominal)}?${autoCfMsg}`)) return;
    } else {
        alasan = prompt(`Alasan menolak pengajuan pencairan ${klaim.nama_kru} (opsional):`, '') || '';
    }

    let nowIso = new Date().toISOString();
    let tglToday = nowIso.split('T')[0];
    let cashflowId = null;

    try {
        if (newStatus === 'CAIR' && klaim.jenis_klaim !== 'UPAH_PANGGUL') {
            let chkCf = document.getElementById('chk-klaim-auto-cashflow');
            if (!chkCf || chkCf.checked) {
                cashflowId = await catatPencairanKruKeCashflow(klaim.nama_kru, klaim.nominal, klaim.catatan, tglToday);
            }
        }

        let oldMeta = parseManifestSafe(klaim._raw)[0] || {};
        let newMeta = {
            ...oldMeta,
            status: newStatus,
            tanggal_cair: newStatus === 'CAIR' ? nowIso : null,
            disetujui_oleh: activeUser || 'Admin',
            alasan_tolak: alasan,
            cashflow_id: cashflowId
        };

        let res = await fetch(`${SUPA_URL}/rest/v1/trip_pengiriman?id=eq.${klaimId}`, {
            method: 'PATCH',
            headers: getSupaWriteHeaders('minimal'),
            body: JSON.stringify({
                status_klaim: newStatus,
                manifest_items: [newMeta]
            })
        });
        if (!res.ok) throw new Error("Gagal memperbarui status pengajuan.");

        alert(newStatus === 'CAIR'
            ? `Pencairan Rp ${nf.format(klaim.nominal)} untuk ${klaim.nama_kru} telah disetujui.`
            : `Pengajuan pencairan ${klaim.nama_kru} ditolak.`);
        await renderRekapPayrollAdmin();
    } catch (err) {
        alert("Gagal memproses pengajuan: " + err.message);
    }
}

function bukaModalCairkanManualAdmin(userId) {
    let users = window.tripState.cachedUsers || [];
    let u = users.find(x => Number(x.id) === Number(userId));
    if (!u) return alert("Data kru tidak ditemukan.");

    let selesaiTrips = (cachedAdminAllCutoffTrips || []).filter(tr => tr.status_trip === 'SELESAI');
    let akum = hitungAkumulasiInsentifPeriode(selesaiTrips, users);
    let totalHak = akum.userMap[u.id]?.totalBersih || 0;
    let totalCair = (cachedAdminAllClaims || []).filter(k => k.user_id === u.id && k.status === 'CAIR').reduce((s, k) => s + k.nominal, 0);
    let sisaSaldo = Math.max(0, totalHak - totalCair);

    bukaModalAjukanPencairanKru({
        userId: u.id,
        nama: u.nama,
        role: u.role || 'kru',
        maxNominal: sisaSaldo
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
        return;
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
        }
        if (tripId) {
            await fetch(`${SUPA_URL}/rest/v1/trip_pengiriman?id=eq.${tripId}`, {
                method: 'PATCH',
                headers,
                body: JSON.stringify({ lat_end: null, lng_end: null, jarak_tempuh_km: 0 })
            });
        }
        await renderRekapPayrollAdmin();
        alert(`Titik koordinat GPS untuk "${labelTarget}" berhasil direset (kosong kembali).`);
    } catch (err) {
        alert("Gagal mereset titik GPS: " + err.message);
    }
}
window.resetTitikGpsKonsumenAdmin = resetTitikGpsKonsumenAdmin;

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

        let [rawCF, rawTripsAll, rawOngkir, rawKeluar] = await Promise.all([p1, p2, p3, p4]);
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

            // Hanya lewati jika transaksi ini SUDAH terhubung ke trip_pengiriman (punya trip_id)
            if (row.trip_id) return;

            // ⚡ REKONSILIASI OTOMATIS TRANSAKSI TANPA TRIP_ID:
            // Hubungkan transaksi_pakan ke trip_pengiriman yang sesuai pada tanggal & relasi yang sama!
            let relClean = rel.replace(/\s+/g, ' ').trim();
            let allCandidateTrips = Array.isArray(rawTrips) ? rawTrips : [];
            let matchingFleetTrip = allCandidateTrips.find(ft => {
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
            });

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
                    catatan: row.catatan || '',
                    latestTime: row.waktu_input || ''
                };
            } else if (!groupedUnassigned[key].armadaHint && row.armada && row.armada !== 'Ambil Mandiri') {
                groupedUnassigned[key].armadaHint = row.armada;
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
        summaryBox.innerHTML = `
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

        // 1. Buat record trip di trip_pengiriman agar terdaftar di Riwayat Perjalanan & terlacak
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
        let resTrip = await postSupabaseWithPinFallback(`${SUPA_URL}/rest/v1/trip_pengiriman`, tripPayload, supaPin);
        if (resTrip && resTrip.ok) {
            let created = await resTrip.json().catch(() => []);
            if (created?.[0]?.id) primaryTripId = created[0].id;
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

// Chip Pilihan Kru Terlibat Muat / Antar di Form Barang Keluar (Opsional — Opsi A)
window._selectedKruMuatKeluarIds = window._selectedKruMuatKeluarIds || new Set();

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
    box.innerHTML = eligible.map(u => {
        let isSel = window._selectedKruMuatKeluarIds.has(u.id);
        return `
            <button type="button" onclick="toggleKruMuatKeluarChip(${u.id})"
                style="border:1.5px solid ${isSel ? '#1d4ed8' : '#cbd5e1'}; background:${isSel ? '#dbeafe' : '#ffffff'}; color:${isSel ? '#1e3a8a' : '#334155'}; padding:5px 10px; border-radius:16px; font-size:11px; font-weight:700; cursor:pointer; display:inline-flex; align-items:center; gap:4px;">
                <span class="material-symbols-outlined" style="font-size:14px; color:${isSel ? '#1d4ed8' : '#94a3b8'};">${isSel ? 'check_circle' : 'radio_button_unchecked'}</span>
                <span>${u.nama}</span>
            </button>
        `;
    }).join('');
}

function toggleKruMuatKeluarChip(uid) {
    let id = Number(uid);
    if (window._selectedKruMuatKeluarIds.has(id)) window._selectedKruMuatKeluarIds.delete(id);
    else window._selectedKruMuatKeluarIds.add(id);
    renderKruMuatKeluarChips();
}

function resetKruMuatKeluarSelection() {
    window._selectedKruMuatKeluarIds.clear();
    renderKruMuatKeluarChips();
}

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

    // Cek armada kantor mana saja yang sedang standby di gudang
    let armadaKantor = [
        { key: '8707', label: 'Carry (8707)' },
        { key: '8142', label: 'Grand Max (8142)' },
        { key: '8749', label: 'Truk (8749)' }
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
            <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
                <div style="display:flex; align-items:center; gap:7px; font-size:11.5px; color:#166534; font-weight:700;">
                    <span class="cbl-live-dot"></span>
                    <span>Semua Armada Standby: <b>${standbyTxt}</b></span>
                </div>
                <div style="display:flex; align-items:center; gap:6px;">
                    ${waitingBtnHtml}
                    <button type="button" onclick="loadLiveArmadaTrackerLaporan(true)" title="Segarkan status armada"
                        style="background:#fff; border:1px solid #bbf7d0; color:#15803d; border-radius:6px; width:26px; height:26px; display:inline-flex; align-items:center; justify-content:center; cursor:pointer;">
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
            let straightKm = hitungHaversineKm(LAT_GUDANG_CBL, LNG_GUDANG_CBL, parseFloat(rData.lat), parseFloat(rData.lng));
            let estRoadKm = Math.max(1.5, straightKm * 1.28);
            // Kecepatan rata-rata mobil pakan 30 km/jam
            let oneWayMin = Math.max(8, Math.round((estRoadKm / 30) * 60));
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

        // 2. Hitung Insentif Bantu Muat Pak Agus sejak Cutoff
        let selesaiTrips = (Array.isArray(allCutoffTrips) ? allCutoffTrips : []).filter(tr => tr.status_trip === 'SELESAI');
        let akumulasi = hitungAkumulasiInsentifPeriode(selesaiTrips, users);
        let uAgusMuat = akumulasi.userMap[agusUser.id] || { totalBersih: 0, tripCount: 0, totalKgPorsi: 0 };
        let totalHakMuat = uAgusMuat.totalBersih || 0;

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
        let availPanggul = Math.max(0, sisaPanggul - pendingPanggul);

        let cairMuat = claimsMuat.filter(k => k.status === 'CAIR').reduce((s, k) => s + k.nominal, 0);
        let pendingMuat = claimsMuat.filter(k => k.status === 'MENUNGGU').reduce((s, k) => s + k.nominal, 0);
        let sisaMuat = Math.max(0, totalHakMuat - cairMuat);
        let availMuat = Math.max(0, sisaMuat - pendingMuat);

        let totalGabungan = sisaPanggul + sisaMuat;

        Object.assign(window._dompetAgusState, {
            dailyPanggul,
            dailyPanggulDetails,
            muatTrips: myMuatTrips,
            claimsPanggul,
            claimsMuat,
            availPanggul,
            availMuat,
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

        if (elTot) elTot.innerText = `Rp ${nf.format(totalGabungan)}`;
        if (elSP) elSP.innerText = `Rp ${nf.format(sisaPanggul)}`;
        if (elMP) elMP.innerText = `Hak: Rp ${nf.format(totalHakPanggul)} • Cair: Rp ${nf.format(cairPanggul)}${pendingPanggul > 0 ? ` • Ajukan: Rp ${nf.format(pendingPanggul)}` : ''}`;
        if (elSM) elSM.innerText = `Rp ${nf.format(sisaMuat)}`;
        if (elMM) elMM.innerText = `Hak: Rp ${nf.format(totalHakMuat)} • Cair: Rp ${nf.format(cairMuat)}${pendingMuat > 0 ? ` • Ajukan: Rp ${nf.format(pendingMuat)}` : ''}`;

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
                    <div style="display:inline-flex; gap:4px; margin-top:3px;">
                        ${isPanggul ? `<button type="button" onclick="cetakSlipUpahPanggulAgus({ nominalAjuan: ${k.nominal}, tglAjuan: '${k.tanggal || ''}', catatan: '${safeCat}' })" style="background:#f3e8ff; color:#7e22ce; border:1px solid #d8b4fe; font-size:9.5px; font-weight:800; padding:2px 7px; border-radius:5px; cursor:pointer;">Slip</button>` : ''}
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
    document.getElementById('modal-cair-giling-admin')?.classList.remove('hidden');
}

function tutupModalCairGilingAdmin() {
    document.getElementById('modal-cair-giling-admin')?.classList.add('hidden');
    window._cairGilingState = { klaim: null, base64: '', mime: '' };
}

function previewBuktiGilingAdmin(input) {
    let file = input && input.files ? input.files[0] : null;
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
    let maxNom = isPanggul ? (st.availPanggul || 0) : (st.availMuat || 0);
    if (maxNom <= 0) {
        return alert(isPanggul
            ? "Saldo Upah Panggul yang dapat diajukan saat ini Rp 0 (atau sedang menunggu persetujuan Admin)."
            : "Saldo Insentif Bantu Muat yang dapat diajukan saat ini Rp 0 (atau sedang menunggu persetujuan Admin).");
    }

    let nf = new Intl.NumberFormat('id-ID');
    window._dompetKruState.modalTarget = {
        userId: st.user.id,
        nama: st.user.nama,
        role: st.user.role || 'petugas PM',
        maxNominal: maxNom,
        isAdminDirect: false,
        jenisKlaim: jenisKlaim
    };

    let modal = document.getElementById('modal-ajukan-cair-kru');
    let titleEl = document.getElementById('modal-cair-kru-title');
    let elSaldo = document.getElementById('modal-cair-kru-saldo');
    let elNama = document.getElementById('modal-cair-kru-nama');
    let elNom = document.getElementById('input-nominal-cair-kru');
    let elCat = document.getElementById('input-catatan-cair-kru');
    let btnSub = document.getElementById('btn-submit-cair-kru');

    if (titleEl) titleEl.innerText = isPanggul ? 'Ajukan Pencairan Upah Panggul' : 'Ajukan Pencairan Insentif Muat';
    if (elSaldo) elSaldo.innerText = `Rp ${nf.format(maxNom)}`;
    if (elNama) elNama.innerText = `${st.user.nama} (${isPanggul ? 'Kantong Upah Panggul' : 'Kantong Insentif Muat'})`;
    if (elNom) elNom.value = nf.format(maxNom);
    if (elCat) elCat.value = '';
    if (btnSub) btnSub.innerText = isPanggul ? 'Ajukan Cair Panggul' : 'Ajukan Cair Muat';

    if (modal) modal.classList.remove('hidden');
}

window.loadDompetPakAgus = loadDompetPakAgus;
window.setTabDompetAgus = setTabDompetAgus;
window.setPeriodeDompetAgus = setPeriodeDompetAgus;
window.bukaModalAjukanCairAgus = bukaModalAjukanCairAgus;
