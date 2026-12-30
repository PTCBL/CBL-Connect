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
const GPS_VERIFIED_REGISTRY_SENTINEL = '__GPS_VERIFIED_REGISTRY__'; // Penyimpanan cloud verifikasi GPS & alamat lengkap konsumen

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

function getUserDefaultTripRole(roleStr) {
    let r = String(roleStr || '').trim().toLowerCase();
    if (r.includes('sopir') || r.includes('driver')) return 'sopir';
    if (r.includes('kernek') || r.includes('kernet')) return 'kernek';
    return 'muat_saja';
}
window.getUserDefaultTripRole = getUserDefaultTripRole;

// Default pasangan armada (sifatnya suggest / tidak saklek, bebas diubah kapan saja)
// D 8707 UE -> Sopir: Hilman, Kernek: Enggeng
// D 8142 UK -> Sopir: Ali, Kernek: Mang Oboy
function getDefaultCrewByArmada(armadaStr, usersList = null) {
    let a = String(armadaStr || '').toUpperCase();
    let users = Array.isArray(usersList) && usersList.length > 0
        ? usersList
        : (window.tripState?.cachedUsers || []);
    if (!users || users.length === 0) return { sopirId: null, kernekIds: [], antarIds: [], muatSajaIds: [], allIds: [], roleMap: {} };

    let findByKeywords = (keywords) => {
        for (let kw of keywords) {
            let found = users.find(u => u && u.id && String(u.nama || '').toLowerCase().includes(kw));
            if (found) return Number(found.id);
        }
        return null;
    };

    let sopirId = null;
    let kernekIds = [];
    if (a.includes('8707') || a.includes('8070')) {
        sopirId = findByKeywords(['hilman']);
        let k1 = findByKeywords(['enggeng']);
        if (k1 && k1 !== sopirId) kernekIds.push(k1);
    } else if (a.includes('8142')) {
        sopirId = findByKeywords(['ali']);
        let k1 = findByKeywords(['oboy', 'mang oboy']);
        if (k1 && k1 !== sopirId) kernekIds.push(k1);
    }

    let roleMap = {};
    let antarIds = [];
    if (sopirId) { roleMap[sopirId] = 'sopir'; antarIds.push(sopirId); }
    kernekIds.slice(0, 2).forEach(kid => { roleMap[kid] = 'kernek'; antarIds.push(kid); });
    return { sopirId, kernekIds: kernekIds.slice(0, 2), antarIds, muatSajaIds: [], allIds: [...antarIds], roleMap };
}
window.getDefaultCrewByArmada = getDefaultCrewByArmada;

function isArmadaTrukCBL(armadaStr) {
    let a = String(armadaStr || '').toUpperCase();
    return a.includes('8749') || a.includes('TRUK');
}
window.isArmadaTrukCBL = isArmadaTrukCBL;

// Normalisasi peran kru untuk 1 pengantaran:
// - Armada biasa (Carry / Grand Max): MAKSIMAL 1 Sopir & 2 Kernek (sisanya Muat Saja)
// - Armada Truk (D 8749 UA): Sopir Pak Agus sudah dapat insentif solar terpisah -> 0 Sopir, MAKSIMAL 2 Kernek, sisanya Muat Saja
function normalizeCrewRolesMap(selectedIds, rawRoleMap = {}, usersList = null, options = {}) {
    let ids = [...new Set((selectedIds || []).map(Number).filter(n => !isNaN(n) && n > 0))];
    let isTrukMode = Boolean(options && options.isTruk);
    let users = Array.isArray(usersList) && usersList.length > 0
        ? usersList
        : (window.tripState?.cachedUsers || []);
    let uRoleById = {};
    users.forEach(u => { if (u && u.id) uRoleById[Number(u.id)] = u.role || ''; });

    let sopirId = null;
    let kernekIds = [];
    let muatSajaIds = [];
    let finalMap = {};

    // Pass 1: hormati role eksplisit yang valid terlebih dahulu (sopir maks 1 / 0 utk Truk, kernek maks 2)
    let unassigned = [];
    ids.forEach(uid => {
        let explicit = rawRoleMap ? (rawRoleMap[uid] || rawRoleMap[String(uid)]) : null;
        if (explicit === 'sopir') {
            if (!isTrukMode && !sopirId) { sopirId = uid; finalMap[uid] = 'sopir'; }
            else if (kernekIds.length < 2) { kernekIds.push(uid); finalMap[uid] = 'kernek'; }
            else { muatSajaIds.push(uid); finalMap[uid] = 'muat_saja'; }
        } else if (explicit === 'kernek') {
            if (kernekIds.length < 2) { kernekIds.push(uid); finalMap[uid] = 'kernek'; }
            else { muatSajaIds.push(uid); finalMap[uid] = 'muat_saja'; }
        } else if (explicit === 'muat_saja') {
            muatSajaIds.push(uid);
            finalMap[uid] = 'muat_saja';
        } else {
            unassigned.push(uid);
        }
    });

    // Pass 2: auto-suggest berdasarkan role user di users_app
    unassigned.forEach(uid => {
        let defRole = getUserDefaultTripRole(uRoleById[uid]);
        if (defRole === 'sopir') {
            if (!isTrukMode && !sopirId) { sopirId = uid; finalMap[uid] = 'sopir'; }
            else if (kernekIds.length < 2) { kernekIds.push(uid); finalMap[uid] = 'kernek'; }
            else { muatSajaIds.push(uid); finalMap[uid] = 'muat_saja'; }
        } else if (defRole === 'kernek') {
            if (kernekIds.length < 2) { kernekIds.push(uid); finalMap[uid] = 'kernek'; }
            else { muatSajaIds.push(uid); finalMap[uid] = 'muat_saja'; }
        } else {
            muatSajaIds.push(uid);
            finalMap[uid] = 'muat_saja';
        }
    });

    let antarIds = [];
    if (!isTrukMode && sopirId) antarIds.push(sopirId);
    kernekIds.forEach(kid => antarIds.push(kid));
    return {
        sopirId: isTrukMode ? null : sopirId,
        kernekIds,
        antarIds,
        muatSajaIds,
        allIds: [...antarIds, ...muatSajaIds],
        roleMap: finalMap
    };
}
window.normalizeCrewRolesMap = normalizeCrewRolesMap;

function extractExistingTripRoleMap(tr) {
    let map = {};
    if (!tr) return map;
    let split = getTripKruSplit(tr);
    let antarSet = new Set(split.antarIds);
    if (tr.sopir_user_id && antarSet.has(Number(tr.sopir_user_id))) {
        map[Number(tr.sopir_user_id)] = 'sopir';
    }
    if (tr.kernek_1_user_id && antarSet.has(Number(tr.kernek_1_user_id)) && !map[Number(tr.kernek_1_user_id)]) {
        map[Number(tr.kernek_1_user_id)] = 'kernek';
    }
    if (tr.kernek_2_user_id && antarSet.has(Number(tr.kernek_2_user_id)) && !map[Number(tr.kernek_2_user_id)]) {
        map[Number(tr.kernek_2_user_id)] = 'kernek';
    }
    split.muatSajaIds.forEach(uid => { map[Number(uid)] = 'muat_saja'; });
    return map;
}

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
        let supaHeaders = { 'apikey': SUPA_ANON_KEY, 'Authorization': `Bearer ${SUPA_ANON_KEY}` };
        let [resUsers, resRelasi, resGpsReg] = await Promise.all([
            fetch(`${SUPA_URL}/rest/v1/users_app?select=*&order=nama.asc`, { headers: supaHeaders }),
            fetch(`${SUPA_URL}/rest/v1/master_relasi?select=*`, { headers: supaHeaders }),
            fetch(`${SUPA_URL}/rest/v1/trip_pengiriman?armada=eq.${encodeURIComponent(GPS_VERIFIED_REGISTRY_SENTINEL)}&select=id,manifest_items&order=id.asc&limit=1`, { headers: supaHeaders }).catch(() => null)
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
        if (resGpsReg && resGpsReg.ok) {
            let regRows = await resGpsReg.json().catch(() => []);
            let firstRow = Array.isArray(regRows) && regRows[0] ? regRows[0] : null;
            if (firstRow) {
                let mArr = parseManifestSafe(firstRow);
                let regObj = (mArr[0] && mArr[0]._registry && typeof mArr[0]._registry === 'object') ? mArr[0]._registry : {};
                window._gpsVerifiedRegistryState = { rowId: firstRow.id, map: regObj };
            }
        }
    } catch (e) {
        console.error("Gagal load master data:", e);
    }
}

window._gpsVerifiedRegistryState = window._gpsVerifiedRegistryState || { rowId: null, map: {} };

function normalizeRelasiKeyCBL(nama) {
    return String(nama || '').trim().toLowerCase();
}

function getGpsVerifiedInfoCBL(namaRelasi) {
    let key = normalizeRelasiKeyCBL(namaRelasi);
    if (!key) return null;
    let map = window._gpsVerifiedRegistryState?.map || {};
    return map[key] || null;
}
window.getGpsVerifiedInfoCBL = getGpsVerifiedInfoCBL;

async function persistGpsVerifiedRegistryCBL() {
    let st = window._gpsVerifiedRegistryState || { rowId: null, map: {} };
    let headers = getSupaWriteHeaders('representation');
    let manifestPayload = [{ _registry: st.map, _updated_at: new Date().toISOString() }];

    if (st.rowId) {
        let res = await fetch(`${SUPA_URL}/rest/v1/trip_pengiriman?id=eq.${st.rowId}`, {
            method: 'PATCH',
            headers: getSupaWriteHeaders('minimal'),
            body: JSON.stringify({ manifest_items: manifestPayload })
        });
        if (!res.ok) throw new Error('Gagal memperbarui registry verifikasi GPS.');
        return st.rowId;
    }

    // Cek dulu apakah sudah ada di DB sebelum membuat baris baru
    let resCheck = await fetch(`${SUPA_URL}/rest/v1/trip_pengiriman?armada=eq.${encodeURIComponent(GPS_VERIFIED_REGISTRY_SENTINEL)}&select=id,manifest_items&order=id.asc&limit=1`, {
        headers: { 'apikey': SUPA_ANON_KEY, 'Authorization': `Bearer ${SUPA_ANON_KEY}` }
    });
    let checkRows = resCheck.ok ? await resCheck.json().catch(() => []) : [];
    if (Array.isArray(checkRows) && checkRows[0]) {
        st.rowId = checkRows[0].id;
        let existingMap = parseManifestSafe(checkRows[0])[0]?._registry || {};
        st.map = { ...existingMap, ...st.map };
        window._gpsVerifiedRegistryState = st;
        await fetch(`${SUPA_URL}/rest/v1/trip_pengiriman?id=eq.${st.rowId}`, {
            method: 'PATCH',
            headers: getSupaWriteHeaders('minimal'),
            body: JSON.stringify({ manifest_items: [{ _registry: st.map, _updated_at: new Date().toISOString() }] })
        });
        return st.rowId;
    }

    let resCreate = await fetch(`${SUPA_URL}/rest/v1/trip_pengiriman`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
            tanggal: '2000-01-01',
            armada: GPS_VERIFIED_REGISTRY_SENTINEL,
            status_trip: 'ARSIP_GPS',
            total_kg: 0,
            catatan: 'Registry Verifikasi Titik GPS Konsumen CBL',
            manifest_items: manifestPayload
        })
    });
    if (!resCreate.ok) throw new Error('Gagal membuat registry verifikasi GPS.');
    let created = await resCreate.json().catch(() => []);
    if (Array.isArray(created) && created[0]?.id) {
        st.rowId = created[0].id;
    }
    return st.rowId;
}

async function upsertGpsVerifiedInfoCBL(namaRelasi, entryPatch) {
    let key = normalizeRelasiKeyCBL(namaRelasi);
    if (!key) return null;
    if (!window._gpsVerifiedRegistryState) window._gpsVerifiedRegistryState = { rowId: null, map: {} };
    let prev = window._gpsVerifiedRegistryState.map[key] || {};
    let next = { ...prev, ...entryPatch, nama: namaRelasi };
    window._gpsVerifiedRegistryState.map[key] = next;
    await persistGpsVerifiedRegistryCBL();
    return next;
}
window.upsertGpsVerifiedInfoCBL = upsertGpsVerifiedInfoCBL;

async function removeGpsVerifiedInfoCBL(namaRelasi) {
    let key = normalizeRelasiKeyCBL(namaRelasi);
    if (!key || !window._gpsVerifiedRegistryState?.map?.[key]) return;
    delete window._gpsVerifiedRegistryState.map[key];
    await persistGpsVerifiedRegistryCBL().catch(() => { });
}
window.removeGpsVerifiedInfoCBL = removeGpsVerifiedInfoCBL;

function estimasiJarakDanMenitDariGudangCBL(lat, lng, namaRelasi = '') {
    let reg = namaRelasi ? getGpsVerifiedInfoCBL(namaRelasi) : null;
    if (reg && Number(reg.jarakKm) > 0 && Number(reg.estMenit) > 0) {
        return { jarakKm: Number(reg.jarakKm), estMenit: Number(reg.estMenit), verified: !!reg.verified };
    }
    let la = parseFloat(lat), ln = parseFloat(lng);
    if (!la || !ln) return { jarakKm: 0, estMenit: 0, verified: false };
    let roadKm = Math.round(hitungEstimasiJarakRealistis(LAT_GUDANG_CBL, LNG_GUDANG_CBL, la, ln) * 10) / 10;
    let estMenit = Math.max(4, Math.round((roadKm / 30) * 60));
    return { jarakKm: roadKm, estMenit, verified: !!(reg && reg.verified) };
}
window.estimasiJarakDanMenitDariGudangCBL = estimasiJarakDanMenitDariGudangCBL;

// ====================================================================
// ENGINE KESEHATAN SERVIS RUTIN & PENGINGAT GANTI OLI ARMADA (SPIDO)
// ====================================================================
const OIL_INTERVAL_STORAGE_KEY_CBL = 'cbl_oil_interval_map_v1';
window._armadaOilHistoryCache = window._armadaOilHistoryCache || null;

function normalizeArmadaCodeCBL(armStr) {
    let up = String(armStr || '').toUpperCase();
    if (up.includes('8707') || up.includes('8070') || up.includes('CARRY')) return 'D 8707 UE';
    if (up.includes('8142') || up.includes('GRAND') || up.includes('GRAN')) return 'D 8142 UK';
    if (up.includes('8749') || up.includes('TRUK') || up.includes('TRUCK')) return 'D 8749 UA';
    return String(armStr || 'D 8707 UE').trim();
}
window.normalizeArmadaCodeCBL = normalizeArmadaCodeCBL;

function getArmadaOilIntervalKmCBL(armadaStr) {
    let code = normalizeArmadaCodeCBL(armadaStr);
    try {
        let map = JSON.parse(localStorage.getItem(OIL_INTERVAL_STORAGE_KEY_CBL) || '{}');
        let saved = parseInt(map[code], 10);
        if (saved >= 1000 && saved <= 50000) return saved;
    } catch (e) { }
    // Default aman standar bengkel untuk armada niaga muatan berat (pakan 1-7 ton)
    return 5000;
}
window.getArmadaOilIntervalKmCBL = getArmadaOilIntervalKmCBL;

function setArmadaOilIntervalKmCBL(armadaStr, intervalKm) {
    let code = normalizeArmadaCodeCBL(armadaStr);
    let val = parseInt(intervalKm, 10) || 5000;
    try {
        let map = JSON.parse(localStorage.getItem(OIL_INTERVAL_STORAGE_KEY_CBL) || '{}');
        map[code] = val;
        localStorage.setItem(OIL_INTERVAL_STORAGE_KEY_CBL, JSON.stringify(map));
    } catch (e) { }
    if (typeof loadArmadaDriver === 'function' && !document.getElementById('driver-view-armada')?.classList.contains('hidden')) {
        loadArmadaDriver();
    }
    if (typeof renderArmadaLogViews === 'function' && !document.getElementById('view-adm-bbm')?.classList.contains('hidden')) {
        renderArmadaLogViews();
    }
}
window.setArmadaOilIntervalKmCBL = setArmadaOilIntervalKmCBL;

async function fetchArmadaOilServiceHistoryCBL(force = false) {
    let now = Date.now();
    if (!force && window._armadaOilHistoryCache && (now - window._armadaOilHistoryCache.at) < 60000) {
        return window._armadaOilHistoryCache.rows;
    }
    try {
        let url = `${SUPA_URL}/rest/v1/cashflow?jenis=eq.Keluar&or=(keterangan.ilike.*Spido:*,kategori.ilike.*Servis*,kategori.ilike.*Oli*,keterangan.ilike.*oli*,keterangan.ilike.*servis*)&select=id,tanggal,kategori,relasi,keterangan,nominal&order=tanggal.desc,id.desc&limit=350`;
        let res = await fetch(url, {
            headers: { 'apikey': SUPA_ANON_KEY, 'Authorization': `Bearer ${SUPA_ANON_KEY}` }
        });
        let rows = res.ok ? await res.json() : [];
        if (Array.isArray(rows)) {
            window._armadaOilHistoryCache = { at: now, rows };
            return rows;
        }
    } catch (e) {
        console.warn('Gagal fetch riwayat servis/spido armada:', e);
    }
    return window._armadaOilHistoryCache?.rows || [];
}
window.fetchArmadaOilServiceHistoryCBL = fetchArmadaOilServiceHistoryCBL;

function computeArmadaOilServiceStatusCBL(armadaStr, extraExpenses = []) {
    let code = normalizeArmadaCodeCBL(armadaStr);
    let intervalKm = getArmadaOilIntervalKmCBL(code);
    let baseRows = window._armadaOilHistoryCache?.rows || [];
    let mergedMap = new Map();
    [...(Array.isArray(extraExpenses) ? extraExpenses : []), ...baseRows].forEach(r => {
        if (!r) return;
        let key = r.id ? `ID_${r.id}` : `${r.tanggal}_${r.nominal}_${r.keterangan}`;
        if (!mergedMap.has(key)) mergedMap.set(key, r);
    });

    let armRows = Array.from(mergedMap.values()).filter(r => doesCashflowMatchArmadaCBL(r, code));
    armRows.sort((a, b) => String(b.tanggal || '').localeCompare(String(a.tanggal || '')) || (Number(b.id || 0) - Number(a.id || 0)));

    let latestKm = 0;
    let latestKmDate = '';
    let lastOilRow = null;
    let lastOilKm = 0;
    let lastServiceRow = null;

    for (let r of armRows) {
        let ket = String(r.keterangan || '');
        let kat = String(r.kategori || '');
        let textLow = `${kat} ${ket}`.toLowerCase();
        let mSpido = ket.match(/Spido:\s*([0-9]+)\s*KM/i);
        let spidoVal = mSpido ? parseInt(mSpido[1], 10) : 0;

        if (spidoVal > 0 && latestKm === 0) {
            latestKm = spidoVal;
            latestKmDate = r.tanggal || '';
        }
        // Gunakan nilai KM tertinggi jika ada input tanggal mundur yang spido-nya lebih baru
        if (spidoVal > latestKm) {
            latestKm = spidoVal;
            latestKmDate = r.tanggal || latestKmDate;
        }

        let isOilChange = /ganti\s*oli|oli\s*mesin|servis.*oli|oli.*filter/i.test(textLow) ||
            (kat.toLowerCase().includes('oli') && !/oli\s*rem\s*tambah/i.test(textLow));
        if (isOilChange && !lastOilRow) {
            lastOilRow = r;
            lastOilKm = spidoVal;
        } else if (isOilChange && lastOilRow && lastOilKm === 0 && spidoVal > 0) {
            // Ambil catatan ganti oli terakhir yang mencantumkan angka Spido sebagai patokan KM
            lastOilRow = r;
            lastOilKm = spidoVal;
        }

        let isRoutineService = kat.toLowerCase().includes('servis') || kat.toLowerCase().includes('oli') ||
            /servis|ganti\s*oli|filter\s*(oli|udara|solar)|kampas\s*rem|cek\s*rem|kopling|tune\s*up/i.test(textLow);
        if (isRoutineService && !lastServiceRow) {
            lastServiceRow = r;
        }
    }

    if (lastOilKm > 0 && latestKm >= lastOilKm) {
        let kmSinceOil = latestKm - lastOilKm;
        let nextOilKm = lastOilKm + intervalKm;
        let remainingKm = nextOilKm - latestKm;
        let pctUsed = Math.max(4, Math.min(100, Math.round((kmSinceOil / intervalKm) * 100)));
        let status = remainingKm <= 0 ? 'due' : (remainingKm <= 500 ? 'warn' : 'ok');
        return {
            armadaCode: code,
            intervalKm,
            latestKm,
            latestKmDate,
            lastOilRow,
            lastOilKm,
            lastOilDate: lastOilRow?.tanggal || '',
            lastServiceRow,
            kmSinceOil,
            nextOilKm,
            remainingKm,
            pctUsed,
            status
        };
    }

    return {
        armadaCode: code,
        intervalKm,
        latestKm,
        latestKmDate,
        lastOilRow,
        lastOilKm,
        lastOilDate: lastOilRow?.tanggal || '',
        lastServiceRow,
        kmSinceOil: 0,
        nextOilKm: lastOilKm > 0 ? (lastOilKm + intervalKm) : 0,
        remainingKm: null,
        pctUsed: 0,
        status: 'no_baseline'
    };
}
window.computeArmadaOilServiceStatusCBL = computeArmadaOilServiceStatusCBL;

function bukaModalCatatServisCBL(armadaStr = '') {
    if (typeof bukaModalCatatBBM !== 'function') return;
    bukaModalCatatBBM();
    let katSel = document.getElementById('bbm-input-kategori');
    if (katSel) {
        katSel.value = 'Servis / Ganti Oli';
        if (typeof toggleKategoriOperasionalForm === 'function') toggleKategoriOperasionalForm();
    }
    if (armadaStr) {
        let armSel = document.getElementById('bbm-input-armada');
        if (armSel) armSel.value = normalizeArmadaCodeCBL(armadaStr);
    }
}
window.bukaModalCatatServisCBL = bukaModalCatatServisCBL;

function renderArmadaOilReminderCardHtmlCBL(armadaStr, statusObj, opts = {}) {
    let st = statusObj || computeArmadaOilServiceStatusCBL(armadaStr);
    let nf = new Intl.NumberFormat('id-ID');
    let compact = !!opts.compact;
    let armLabel = formatArmadaShortLabel(st.armadaCode);

    let cfg = {
        ok: { bg: '#ffffff', border: '#e2e8f0', badgeBg: '#dcfce7', badgeColor: '#15803d', barColor: '#16a34a', badgeTxt: 'Oli Aman' },
        warn: { bg: '#fffbeb', border: '#fde68a', badgeBg: '#fef3c7', badgeColor: '#b45309', barColor: '#d97706', badgeTxt: 'Segera Ganti Oli' },
        due: { bg: '#fef2f2', border: '#fecaca', badgeBg: '#fee2e2', badgeColor: '#b91c1c', barColor: '#dc2626', badgeTxt: 'Waktunya Ganti Oli!' },
        no_baseline: { bg: '#f8fafc', border: '#e2e8f0', badgeBg: '#f1f5f9', badgeColor: '#475569', barColor: '#94a3b8', badgeTxt: 'Menunggu Patokan KM Oli' }
    }[st.status] || { bg: '#ffffff', border: '#e2e8f0', badgeBg: '#f1f5f9', badgeColor: '#475569', barColor: '#94a3b8', badgeTxt: '-' };

    let lastSrvClean = '';
    if (st.lastServiceRow) {
        let rawK = String(st.lastServiceRow.keterangan || st.lastServiceRow.kategori || '').replace(/\|\s*Spido:\s*[0-9]+\s*KM/ig, '').replace(/\[[^\]]+\]/g, '').trim();
        lastSrvClean = `${st.lastServiceRow.tanggal || '-'}${rawK ? ' · ' + rawK.slice(0, 48) : ''}`;
    }

    if (compact) {
        let subLine = st.status === 'no_baseline'
            ? (st.latestKm > 0 ? `Spido: <b>${nf.format(st.latestKm)} KM</b> · Belum ada KM ganti oli` : `Belum ada catatan KM ganti oli`)
            : (st.remainingKm <= 0
                ? `<b style="color:#b91c1c;">Lewat ${nf.format(Math.abs(st.remainingKm))} Km</b> (Jadwal: ${nf.format(st.nextOilKm)} KM)`
                : `Sisa <b>${nf.format(st.remainingKm)} Km</b> lagi · Jadwal ${nf.format(st.nextOilKm)} KM`);
        return `
            <div style="background:${cfg.bg}; border:1px solid ${cfg.border}; border-radius:10px; padding:10px 12px;">
                <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
                    <span style="font-size:11.5px; font-weight:800; color:#0f172a; display:inline-flex; align-items:center; gap:4px;">
                        <span class="material-symbols-outlined" style="font-size:15px; color:#475569;">oil_barrel</span>${armLabel}
                    </span>
                    <span style="background:${cfg.badgeBg}; color:${cfg.badgeColor}; font-size:9.5px; font-weight:800; padding:2px 7px; border-radius:99px;">${cfg.badgeTxt}</span>
                </div>
                ${st.status !== 'no_baseline' ? `
                    <div style="height:5px; background:#e2e8f0; border-radius:99px; overflow:hidden; margin:7px 0 5px 0;">
                        <div style="width:${st.pctUsed}%; height:100%; background:${cfg.barColor}; border-radius:99px;"></div>
                    </div>
                ` : ''}
                <div style="font-size:10.5px; color:#475569; margin-top:4px; line-height:1.35;">${subLine}</div>
                ${lastSrvClean ? `<div style="font-size:9.5px; color:#64748b; margin-top:3px;">Servis terakhir: ${lastSrvClean}</div>` : ''}
            </div>
        `;
    }

    let intervalOpts = [4000, 5000, 7500, 10000].map(v =>
        `<option value="${v}" ${st.intervalKm === v ? 'selected' : ''}>Tiap ${nf.format(v)} Km</option>`
    ).join('');

    let bodyDetailHtml = st.status === 'no_baseline'
        ? `
            <div style="font-size:11px; color:#475569; line-height:1.45; margin-top:6px;">
                ${st.latestKm > 0 ? `Spido terakhir tercatat <b>${nf.format(st.latestKm)} KM</b>. ` : ''}Belum ada catatan <b>Ganti Oli Mesin</b> yang menyertakan angka Spido. Saat ganti oli berikutnya, catat lewat tombol di bawah beserta KM Spido agar pengingat otomatis aktif.
            </div>
        `
        : `
            <div style="height:7px; background:#e2e8f0; border-radius:99px; overflow:hidden; margin:8px 0 6px 0;">
                <div style="width:${st.pctUsed}%; height:100%; background:${cfg.barColor}; border-radius:99px; transition:width 0.3s ease;"></div>
            </div>
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px; font-size:11px; color:#334155;">
                <span>Terpakai <b>${nf.format(st.kmSinceOil)}</b> / ${nf.format(st.intervalKm)} Km <span style="color:#64748b;">(Oli terakhir: ${nf.format(st.lastOilKm)} KM)</span></span>
                <span style="font-weight:800; color:${cfg.badgeColor};">
                    ${st.remainingKm <= 0 ? `Lewat ${nf.format(Math.abs(st.remainingKm))} Km! (Jadwal ${nf.format(st.nextOilKm)} KM)` : `Ganti berikutnya: ${nf.format(st.nextOilKm)} KM (Sisa ${nf.format(st.remainingKm)} Km)`}
                </span>
            </div>
        `;

    return `
        <div style="background:${cfg.bg}; border:1px solid ${cfg.border}; border-radius:12px; padding:12px 14px; margin-bottom:12px;">
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
                <div style="display:flex; align-items:center; gap:6px;">
                    <span class="material-symbols-outlined" style="font-size:19px; color:${cfg.badgeColor};">oil_barrel</span>
                    <span style="font-size:12.5px; font-weight:800; color:#0f172a;">Kesehatan Oli &amp; Servis Rutin (${armLabel})</span>
                    <span style="background:${cfg.badgeBg}; color:${cfg.badgeColor}; font-size:10px; font-weight:800; padding:2px 8px; border-radius:99px;">${cfg.badgeTxt}</span>
                </div>
                <div style="display:flex; align-items:center; gap:6px;">
                    <select onchange="setArmadaOilIntervalKmCBL('${st.armadaCode}', this.value)" title="Target interval ganti oli"
                        style="width:auto; padding:4px 8px; font-size:10.5px; font-weight:700; border-radius:7px; border:1px solid #cbd5e1; background:#ffffff; color:#334155; cursor:pointer;">
                        ${intervalOpts}
                    </select>
                    <button type="button" onclick="bukaModalCatatServisCBL('${st.armadaCode}')"
                        style="background:#0f172a; color:#ffffff; border:none; padding:5px 10px; border-radius:7px; font-size:10.5px; font-weight:800; cursor:pointer; display:inline-flex; align-items:center; gap:3px;">
                        <span class="material-symbols-outlined" style="font-size:13px;">build</span> Catat Servis
                    </button>
                </div>
            </div>
            ${bodyDetailHtml}
            ${lastSrvClean ? `<div style="font-size:10.5px; color:#64748b; margin-top:6px; padding-top:6px; border-top:1px dashed #e2e8f0;">Catatan servis terakhir: <b style="color:#334155;">${lastSrvClean}</b></div>` : ''}
        </div>
    `;
}
window.renderArmadaOilReminderCardHtmlCBL = renderArmadaOilReminderCardHtmlCBL;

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
            window.tripState.cachedTrips = (Array.isArray(raw) ? raw : []).filter(t => t && t.armada !== KLAIM_KRU_ARMADA_SENTINEL && t.armada !== GPS_VERIFIED_REGISTRY_SENTINEL);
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

    // Tangani deep-link jika dibuka dari klik notifikasi push (?go=driver&trip=...)
    if (window.location.search && (window.location.search.includes('go=driver') || window.location.search.includes('trip='))) {
        handleDeepLinkNotifDriverCBL(window.location.href);
    }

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

const SPIDO_WAJIB_CUTOFF_DATE = '2027-01-01';

function isUangJalanSolarTrukRow(cf) {
    if (!cf) return false;
    let ket = String(cf.keterangan || '').toLowerCase();
    let rel = String(cf.relasi || '').toUpperCase();
    return ket.includes('uang jalan solar truk') || (rel.includes('8749') && ket.includes('[trip:'));
}
window.isUangJalanSolarTrukRow = isUangJalanSolarTrukRow;

function doesCashflowMatchArmadaCBL(cf, targetArmada) {
    if (!cf || !targetArmada) return false;
    let targetUp = String(targetArmada).toUpperCase();
    let targetIsTruk = targetUp.includes('8749') || targetUp.includes('TRUK');
    // Uang Jalan Solar Truk milik D 8749 UA tidak boleh nyasar ke pickup (meski keterangannya menyebut plat pickup)
    if (isUangJalanSolarTrukRow(cf)) {
        return targetIsTruk;
    }
    let armKey = targetUp.includes('8707') ? '8707' : (targetUp.includes('8142') ? '8142' : (targetUp.includes('8749') ? '8749' : targetUp));
    let relUp = String(cf.relasi || '').toUpperCase();
    let armColUp = String(cf.armada || '').toUpperCase();
    let ketUp = String(cf.keterangan || '').toUpperCase();
    return relUp.includes(armKey) || armColUp.includes(armKey) || ketUp.includes(armKey);
}
window.doesCashflowMatchArmadaCBL = doesCashflowMatchArmadaCBL;

window._reimbursedCashflowIds = window._reimbursedCashflowIds || new Set();
window._reimbursedDompetRows = window._reimbursedDompetRows || [];

function _extractPlatKeyCBL(str) {
    let up = String(str || '').toUpperCase();
    if (up.includes('8707') || up.includes('8070') || up.includes('CARRY')) return '8707';
    if (up.includes('8142') || up.includes('GRAND') || up.includes('GRAN')) return '8142';
    if (up.includes('8749') || up.includes('TRUK') || up.includes('TRUCK')) return '8749';
    return '';
}

function setReimbursedDompetCacheCBL(rows) {
    if (!Array.isArray(rows)) return;
    let doneRows = rows.filter(x => {
        let st = String(x?.status_reimburse || '').trim().toUpperCase();
        return st === 'SELESAI' || st === 'LUNAS' || st === 'CAIR';
    });
    window._reimbursedCashflowIds = new Set(doneRows.map(x => Number(x.cashflow_id)).filter(n => n > 0));
    window._reimbursedDompetRows = doneRows;
}
window.setReimbursedDompetCacheCBL = setReimbursedDompetCacheCBL;

function isCashflowReimbursedCBL(cf) {
    if (!cf) return false;
    // 1. Exact match via cashflow_id
    if (cf.id && window._reimbursedCashflowIds && window._reimbursedCashflowIds.has(Number(cf.id))) {
        return true;
    }
    // 2. Fallback match untuk transaksi lama yang cashflow_id-nya null/terpisah:
    //    cocokkan tanggal (±1 hari), nominal sama persis, dan armada/kategori BBM cocok
    let doneRows = window._reimbursedDompetRows || [];
    if (doneRows.length === 0) return false;
    let cfNom = Math.round(Number(cf.nominal) || 0);
    let cfTgl = String(cf.tanggal || '').slice(0, 10);
    if (!cfNom || !cfTgl) return false;
    let cfTime = new Date(cfTgl + 'T00:00:00').getTime();
    let cfPlat = _extractPlatKeyCBL(`${cf.armada || ''} ${cf.relasi || ''} ${cf.keterangan || ''}`);

    return doneRows.some(r => {
        let rNom = Math.round(Number(r.nominal) || 0);
        if (rNom !== cfNom) return false;
        let rTgl = String(r.tanggal || '').slice(0, 10);
        if (!rTgl) return false;
        if (rTgl !== cfTgl) {
            let rTime = new Date(rTgl + 'T00:00:00').getTime();
            if (isNaN(cfTime) || isNaN(rTime) || Math.abs(cfTime - rTime) > 86400000) return false;
        }
        let rPlat = _extractPlatKeyCBL(`${r.relasi || ''} ${r.keterangan || ''}`);
        if (cfPlat && rPlat) return cfPlat === rPlat;
        let rKat = `${r.kategori || ''} ${r.keterangan || ''}`.toLowerCase();
        return rKat.includes('bbm') || rKat.includes('solar') || rKat.includes('bensin') || rKat.includes('pertalite') || rKat.includes('pertamax');
    });
}
window.isCashflowReimbursedCBL = isCashflowReimbursedCBL;

function getBbmMissingStatusCBL(cf) {
    if (!cf || isUangJalanSolarTrukRow(cf)) {
        return { isBbm: false, hasBukti: true, hasSpido: true, needsBukti: false, needsSpido: false, needsAction: false, badgeLabel: '', btnLabel: '' };
    }
    let kat = String(cf.kategori || '').toLowerCase();
    let ket = String(cf.keterangan || '').toLowerCase();
    let isBbm = kat.includes('bbm') || kat.includes('solar') || kat.includes('bensin') || ket.includes('bensin') || ket.includes('solar') || ket.includes('bbm') || ket.includes('pertalite') || ket.includes('pertamax');
    // Jika sudah dirembes / lunas di Dompet Rembes (by cashflow_id atau fallback tanggal+nominal+armada), hilangkan kewajiban upload struk
    if (isCashflowReimbursedCBL(cf)) {
        return { isBbm, hasBukti: true, hasSpido: true, isSpidoRequired: false, needsBukti: false, needsSpido: false, needsAction: false, badgeLabel: '', btnLabel: '' };
    }
    let hasBukti = !!(cf.bukti_url && cf.bukti_url !== '-');
    let hasSpido = /Spido:\s*[0-9]+\s*KM/i.test(cf.keterangan || '');
    // Keringanan trial: wajib spido mulai 1 Januari 2027 (Desember 2026 cukup foto struk)
    let isSpidoRequired = String(cf.tanggal || '') >= SPIDO_WAJIB_CUTOFF_DATE;

    let needsBukti = !hasBukti;
    let needsSpido = isBbm && !hasSpido && isSpidoRequired;
    let needsAction = needsBukti || needsSpido;

    let badgeLabel = '';
    let btnLabel = '';
    if (needsBukti && needsSpido) {
        badgeLabel = 'Perlu Struk & Spido';
        btnLabel = 'Lengkapi Struk & Spido';
    } else if (needsBukti) {
        badgeLabel = 'Perlu Struk';
        btnLabel = 'Upload Struk';
    } else if (needsSpido) {
        badgeLabel = 'Perlu Spido';
        btnLabel = 'Isi Spido (KM)';
    }

    return { isBbm, hasBukti, hasSpido, isSpidoRequired, needsBukti, needsSpido, needsAction, badgeLabel, btnLabel };
}
window.getBbmMissingStatusCBL = getBbmMissingStatusCBL;

window._driverPendingBbmList = [];
window._driverKinerjaPeekMode = false;

function toggleKinerjaBbmAlertView(showAlert) {
    window._driverKinerjaPeekMode = !showAlert;
    renderDriverKinerjaBbmAlertCard();
}
window.toggleKinerjaBbmAlertView = toggleKinerjaBbmAlertView;

function renderDriverKinerjaBbmAlertCard() {
    let wrapEl = document.getElementById('driver-kinerja-card-wrap');
    let alertEl = document.getElementById('driver-kinerja-bbm-alert-view');
    let normalEl = document.getElementById('driver-kinerja-normal-view');
    let btnBackAlert = document.getElementById('btn-back-to-bbm-alert-driver');
    if (!wrapEl || !alertEl || !normalEl) return;

    let roleLow = String(currentRole || '').toLowerCase();
    let isSopirOnly = roleLow.includes('sopir') || roleLow.includes('driver');
    let list = Array.isArray(window._driverPendingBbmList) ? window._driverPendingBbmList : [];

    if (!isSopirOnly || list.length === 0) {
        alertEl.classList.add('hidden');
        alertEl.innerHTML = '';
        normalEl.classList.remove('hidden');
        if (btnBackAlert) btnBackAlert.classList.add('hidden');
        wrapEl.style.background = '#f1f5f9';
        wrapEl.style.borderColor = '#e2e8f0';
        return;
    }

    if (window._driverKinerjaPeekMode) {
        alertEl.classList.add('hidden');
        normalEl.classList.remove('hidden');
        if (btnBackAlert) {
            btnBackAlert.classList.remove('hidden');
            btnBackAlert.innerHTML = `<span class="material-symbols-outlined" style="font-size:12px;">local_gas_station</span> Lengkapi BBM (${list.length})`;
        }
        wrapEl.style.background = '#f1f5f9';
        wrapEl.style.borderColor = '#f59e0b';
        return;
    }

    let activeItem = list[0];
    let st = getBbmMissingStatusCBL(activeItem);
    let nf = new Intl.NumberFormat('id-ID');
    let armLabel = formatArmadaShortLabel(window.tripState.currentArmada || activeItem.relasi || '');
    let odoM = (activeItem.keterangan || '').match(/Spido:\s*([0-9]+)\s*KM/i);
    let existingOdo = odoM ? odoM[1] : '';

    normalEl.classList.add('hidden');
    if (btnBackAlert) btnBackAlert.classList.add('hidden');
    alertEl.classList.remove('hidden');
    wrapEl.style.background = 'linear-gradient(135deg,#fffbeb,#fef3c7)';
    wrapEl.style.borderColor = '#f59e0b';

    alertEl.innerHTML = `
        <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px; margin-bottom:8px;">
            <div style="display:flex; align-items:center; gap:7px;">
                <div style="width:34px; height:34px; border-radius:10px; background:#f59e0b; color:#ffffff; display:flex; align-items:center; justify-content:center; flex-shrink:0;">
                    <span class="material-symbols-outlined" style="font-size:20px;">local_gas_station</span>
                </div>
                <div>
                    <div style="font-size:12px; font-weight:900; color:#92400e; line-height:1.25;">Terdeteksi Uang Keluar untuk Bensin</div>
                    <div style="font-size:10.5px; color:#b45309; font-weight:700; margin-top:1px;">Lengkapi laporan BBM armada <b>${armLabel}</b>${list.length > 1 ? ` · (${list.length} catatan menunggu)` : ''}</div>
                </div>
            </div>
            <button type="button" onclick="toggleKinerjaBbmAlertView(false)"
                style="background:#ffffff; color:#475569; border:1px solid #fcd34d; font-size:10px; font-weight:800; padding:3px 8px; border-radius:10px; cursor:pointer; white-space:nowrap;">
                Lihat Kinerja
            </button>
        </div>

        <div style="background:#ffffff; border:1px solid #fde68a; border-radius:10px; padding:9px 11px; margin-bottom:9px;">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; flex-wrap:wrap;">
                <div style="display:flex; align-items:center; gap:5px; flex-wrap:wrap;">
                    <span style="background:#fee2e2; color:#b91c1c; font-size:9.5px; font-weight:800; padding:2px 6px; border-radius:5px;">${st.badgeLabel}</span>
                    <span style="font-size:10.5px; font-weight:700; color:#475569;">${activeItem.tanggal}</span>
                </div>
                <span style="font-size:14px; font-weight:900; color:#15803d;">Rp ${nf.format(activeItem.nominal || 0)}</span>
            </div>
            <div style="font-size:11px; color:#334155; margin-top:4px;">${activeItem.keterangan || '-'}</div>
            <div style="font-size:10px; color:#64748b; margin-top:2px;">Dicatat oleh: <b>${activeItem.petugas || 'Admin'}</b></div>
        </div>

        <div style="display:grid; grid-template-columns:${st.needsBukti ? '1fr 1fr' : '1fr'}; gap:8px; margin-bottom:9px; align-items:end;">
            ${st.needsBukti ? `
                <div>
                    <label style="display:block; font-size:10px; font-weight:800; color:#78350f; margin-bottom:3px;">Foto Struk BBM (Wajib)</label>
                    <input type="file" id="kinerja-bbm-file-input" accept="image/*" capture="environment" class="hidden" onchange="previewFotoKameraBbmCBL(this, 'kinerja-bbm-foto-preview', 'btn-cam-kinerja-bbm')">
                    <button type="button" id="btn-cam-kinerja-bbm" onclick="document.getElementById('kinerja-bbm-file-input').click()"
                        style="width:100%; padding:8px 10px; border:1.5px solid #f59e0b; border-radius:8px; background:#ffffff; color:#92400e; font-size:11.5px; font-weight:800; cursor:pointer; display:flex; align-items:center; justify-content:center; gap:5px;">
                        <span class="material-symbols-outlined" style="font-size:17px; color:#d97706;">photo_camera</span> Ambil Foto Struk
                    </button>
                </div>
            ` : ''}
            <div>
                <label style="display:block; font-size:10px; font-weight:800; color:#78350f; margin-bottom:3px;">Angka Spido / KM ${st.needsSpido ? '(Wajib)' : '(Opsional)'}</label>
                <input type="number" id="kinerja-bbm-km-input" value="${existingOdo}" placeholder="Contoh: 125430"
                    style="width:100%; padding:8px 9px; border:1.5px solid #fcd34d; border-radius:8px; background:#ffffff; font-size:12px; font-weight:800; color:#0f172a; box-sizing:border-box;">
            </div>
        </div>
        <div id="kinerja-bbm-foto-preview" class="hidden" style="margin-bottom:9px; text-align:center;"></div>

        <button type="button" id="btn-simpan-kinerja-bbm-inline" onclick="simpanKonfirmasiBbmDariKinerja(${activeItem.id})"
            style="width:100%; padding:10px 12px; border-radius:9px; border:none; background:linear-gradient(135deg,#16a34a,#15803d); color:#ffffff; font-size:12px; font-weight:800; cursor:pointer; display:flex; align-items:center; justify-content:center; gap:6px; box-shadow:0 2px 8px rgba(21,128,61,0.28);">
            <span class="material-symbols-outlined" style="font-size:17px;">check_circle</span> Simpan & Lengkapi Laporan BBM
        </button>
    `;
}
function previewFotoKameraBbmCBL(inputEl, previewId, btnId) {
    let previewEl = document.getElementById(previewId);
    let btnEl = document.getElementById(btnId);
    if (!inputEl || !inputEl.files || !inputEl.files[0]) {
        if (previewEl) { previewEl.innerHTML = ''; previewEl.classList.add('hidden'); }
        return;
    }
    let fr = new FileReader();
    fr.onload = (ev) => {
        if (previewEl) {
            previewEl.innerHTML = `<img src="${ev.target.result}" alt="Preview Struk" style="max-width:100%; max-height:130px; border-radius:8px; border:1.5px solid #86efac; object-fit:contain; background:#ffffff;">`;
            previewEl.classList.remove('hidden');
        }
        if (btnEl) {
            btnEl.style.background = '#dcfce7';
            btnEl.style.borderColor = '#16a34a';
            btnEl.style.color = '#166534';
            btnEl.innerHTML = `<span class="material-symbols-outlined" style="font-size:16px; color:#16a34a;">photo_camera</span> Foto Ulang`;
        }
    };
    fr.readAsDataURL(inputEl.files[0]);
}
window.previewFotoKameraBbmCBL = previewFotoKameraBbmCBL;

window.renderDriverKinerjaBbmAlertCard = renderDriverKinerjaBbmAlertCard;

async function simpanKonfirmasiBbmDariKinerja(cfId) {
    let item = (window._driverPendingBbmList || []).find(x => Number(x.id) === Number(cfId));
    if (!item) return;
    let st = getBbmMissingStatusCBL(item);
    let kmVal = parseInt(document.getElementById('kinerja-bbm-km-input')?.value || '0', 10) || 0;
    let fileInput = document.getElementById('kinerja-bbm-file-input');
    let file = fileInput?.files?.[0] || null;

    if (st.needsBukti && !file) {
        return alert("Harap unggah / ambil foto struk BBM terlebih dahulu!");
    }
    if (st.needsSpido && kmVal <= 0) {
        return alert("Harap isi angka Spidometer (KM) terlebih dahulu!");
    }

    let btn = document.getElementById('btn-simpan-kinerja-bbm-inline');
    if (btn) { btn.disabled = true; btn.innerText = 'Menyimpan & menyinkronkan...'; }

    try {
        let finalBuktiUrl = (item.bukti_url && item.bukti_url !== '-') ? item.bukti_url : '-';
        if (file && typeof uploadGambarKeSupabase === 'function') {
            let rawDataUrl = await new Promise((resolve, reject) => {
                let fr = new FileReader();
                fr.onload = () => resolve(fr.result);
                fr.onerror = () => reject(new Error('Gagal membaca foto struk'));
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

        let resCf = await fetch(`${SUPA_URL}/rest/v1/cashflow?id=eq.${encodeURIComponent(cfId)}`, {
            method: 'PATCH',
            headers: {
                'apikey': SUPA_ANON_KEY,
                'Authorization': `Bearer ${SUPA_ANON_KEY}`,
                'Content-Type': 'application/json',
                'Prefer': 'return=minimal'
            },
            body: JSON.stringify({ bukti_url: finalBuktiUrl, keterangan: newKet })
        });
        if (!resCf.ok) throw new Error('Gagal menyimpan pembaruan ke Cashflow.');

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
        }).catch(() => { });

        alert('✅ Laporan BBM berhasil dilengkapi dan tersinkron ke Cashflow & Dompet Rembes!');
        window._driverKinerjaPeekMode = false;
        await loadDriverMonthlyStats(currentStatBulanMode);
        if (typeof loadArmadaDriver === 'function') loadArmadaDriver();
    } catch (err) {
        alert('Gagal menyimpan laporan BBM: ' + err.message);
        if (btn) { btn.disabled = false; btn.innerHTML = `<span class="material-symbols-outlined" style="font-size:17px;">check_circle</span> Simpan & Lengkapi Laporan BBM`; }
    }
}
window.simpanKonfirmasiBbmDariKinerja = simpanKonfirmasiBbmDariKinerja;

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
        let [trips, cfRes, remRes] = await Promise.all([
            fetchTripsByDateRange(firstDay, lastDay),
            fetch(`${SUPA_URL}/rest/v1/cashflow?jenis=eq.Keluar&tanggal=gte.${firstDay}&tanggal=lte.${lastDay}`, { headers: supaHeaders })
                .then(r => r.ok ? r.json() : []).catch(() => []),
            fetch(`${SUPA_URL}/rest/v1/dompet_rembes?status_reimburse=neq.BELUM&select=cashflow_id,tanggal,nominal,relasi,kategori,keterangan,status_reimburse&order=tanggal.desc&limit=1000`, { headers: supaHeaders })
                .then(r => r.ok ? r.json() : []).catch(() => [])
        ]);
        if (Array.isArray(remRes)) {
            setReimbursedDompetCacheCBL(remRes);
        }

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

        // Hitung total biaya BBM bulan ini untuk armada aktif sopir (kecualikan Uang Jalan Solar Truk utk pickup)
        let curArmStr = window.tripState.currentArmada || 'D 8707 UE';
        let pendingBbmForArmada = [];
        let bbmSpidoPoints = [];
        let totalBbm = (Array.isArray(cfRes) ? cfRes : []).reduce((sum, cf) => {
            if (isUangJalanSolarTrukRow(cf) && !isArmadaTrukCBL(curArmStr)) return sum;
            let stBbm = getBbmMissingStatusCBL(cf);
            if (!stBbm.isBbm) return sum;
            let matchArm = doesCashflowMatchArmadaCBL(cf, curArmStr);
            let matchPetugas = String(cf.petugas || '').toLowerCase() === String(activeUser || '').toLowerCase();
            if (matchArm) {
                if (stBbm.needsAction) pendingBbmForArmada.push(cf);
                let ketStr = String(cf.keterangan || '');
                let mSpido = ketStr.match(/Spido:\s*([0-9]+)\s*KM/i);
                let mLiter = ketStr.match(/([0-9]+(?:[.,][0-9]+)?)\s*(?:Liter|Ltr|L)\b/i);
                if (mSpido) {
                    let spidoNum = parseInt(mSpido[1], 10) || 0;
                    let literNum = mLiter ? parseFloat(String(mLiter[1]).replace(',', '.')) || 0 : 0;
                    if (spidoNum > 0) {
                        bbmSpidoPoints.push({
                            id: Number(cf.id) || 0,
                            tanggal: String(cf.tanggal || ''),
                            spido: spidoNum,
                            nominal: parseFloat(cf.nominal) || 0,
                            liter: literNum
                        });
                    }
                }
                return sum + (parseFloat(cf.nominal) || 0);
            }
            if (matchPetugas) {
                return sum + (parseFloat(cf.nominal) || 0);
            }
            return sum;
        }, 0);

        if (mode === 'ini') {
            pendingBbmForArmada.sort((a, b) => String(b.tanggal || '').localeCompare(String(a.tanggal || '')) || (Number(b.id || 0) - Number(a.id || 0)));
            window._driverPendingBbmList = pendingBbmForArmada;
            renderDriverKinerjaBbmAlertCard();
        }

        let nf = new Intl.NumberFormat('id-ID');
        let elRit = document.getElementById('driver-stat-rit');
        let elRitMutasi = document.getElementById('driver-stat-rit-mutasi');
        let elBbm = document.getElementById('driver-stat-bbm');
        let elKm = document.getElementById('driver-stat-km');
        let elBongkar = document.getElementById('driver-stat-bongkar');
        let elMuat = document.getElementById('driver-stat-muat');
        let elKg = document.getElementById('driver-stat-kg');

        // Hitung Efisiensi BBM HANYA jika data Spido sudah lengkap (>= 2 pencatatan berurutan di periode ini)
        let bbmEfficiencyText = `${nf.format(totalKm)} Km`;
        let bbmEfficiencyTitle = 'Total estimasi jarak rute pengantaran bulan ini';
        let bbmEfficiencyColor = '#64748b';
        if (bbmSpidoPoints.length >= 2) {
            bbmSpidoPoints.sort((a, b) => a.tanggal.localeCompare(b.tanggal) || (a.spido - b.spido) || (a.id - b.id));
            let firstPt = bbmSpidoPoints[0];
            let lastPt = bbmSpidoPoints[bbmSpidoPoints.length - 1];
            let deltaSpidoKm = lastPt.spido - firstPt.spido;
            if (deltaSpidoKm >= 15) {
                let afterPoints = bbmSpidoPoints.slice(1);
                let costAfterFirst = afterPoints.reduce((s, p) => s + p.nominal, 0);
                let allHaveLiter = afterPoints.every(p => p.liter > 0);
                let literAfterFirst = allHaveLiter ? afterPoints.reduce((s, p) => s + p.liter, 0) : 0;
                let rpPerKm = costAfterFirst > 0 ? Math.round(costAfterFirst / deltaSpidoKm) : 0;

                if (literAfterFirst > 0 && rpPerKm > 0) {
                    let kmPerLiter = (Math.round((deltaSpidoKm / literAfterFirst) * 10) / 10).toLocaleString('id-ID');
                    bbmEfficiencyText = `${kmPerLiter} Km/L • Rp ${nf.format(rpPerKm)}/Km`;
                    bbmEfficiencyTitle = `Efisiensi Spido ${curArmStr}: ${nf.format(deltaSpidoKm)} Km (${nf.format(firstPt.spido)} → ${nf.format(lastPt.spido)} KM) / ${literAfterFirst.toFixed(1)} L`;
                    bbmEfficiencyColor = '#0f766e';
                } else if (rpPerKm > 0) {
                    bbmEfficiencyText = `Rp ${nf.format(rpPerKm)}/Km (${nf.format(deltaSpidoKm)} Km)`;
                    bbmEfficiencyTitle = `Efisiensi Biaya BBM ${curArmStr}: Selisih Spido ${nf.format(deltaSpidoKm)} Km (${nf.format(firstPt.spido)} → ${nf.format(lastPt.spido)} KM)`;
                    bbmEfficiencyColor = '#0f766e';
                }
            }
        }

        if (elRit) elRit.innerText = `${nf.format(totalRit)} Rit`;
        if (elRitMutasi) elRitMutasi.innerText = totalRitMutasi > 0 ? `${totalRitMutasi} Mutasi` : '0 Mutasi';
        if (elBbm) elBbm.innerText = `Rp ${nf.format(Math.round(totalBbm))}`;
        if (elKm) {
            elKm.innerText = bbmEfficiencyText;
            elKm.title = bbmEfficiencyTitle;
            elKm.style.color = bbmEfficiencyColor;
        }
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

function hitungEstimasiPoinMutasiCBL(totalKg, nKru, ikutAntar = true) {
    let div = Math.max(1, parseInt(nKru, 10) || 1);
    let porsiKg = Math.round((parseFloat(totalKg) || 0) / div);
    let poinTonase = Math.round(porsiKg / 100);
    let poinBonusRit = ikutAntar ? 15 : 0;
    return {
        porsiKg,
        poinTonase,
        poinBonusRit,
        totalPoin: poinBonusRit + poinTonase
    };
}
window.hitungEstimasiPoinMutasiCBL = hitungEstimasiPoinMutasiCBL;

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
                let estNav = hasGps ? estimasiJarakDanMenitDariGudangCBL(rData.lat, rData.lng, relName) : null;
                let mapsLink = hasGps
                    ? `<a href="https://www.google.com/maps/dir/?api=1&destination=${rData.lat},${rData.lng}&travelmode=driving" target="_blank" style="display:inline-flex; align-items:center; gap:3px; font-size:10.5px; font-weight:800; color:#15803d; background:#f0fdf4; padding:3px 8px; border-radius:7px; text-decoration:none; border:1px solid #86efac;"><span class="material-symbols-outlined" style="font-size:13px;">${estNav?.verified ? 'verified' : 'navigation'}</span>Navigasi${estNav?.jarakKm ? ` (~${estNav.jarakKm} km)` : ''}</a>`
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
            let estNav = hasGps ? estimasiJarakDanMenitDariGudangCBL(rData.lat, rData.lng, firstRel) : null;
            let estPoinMutasiAct = g.isMutasi ? hitungEstimasiPoinMutasiCBL(g.totalKg, nKru, true) : null;
            let gpsNoticeHtml = g.isMutasi
                ? `
                        <div style="margin-top:8px; background:#faf5ff; border:1px solid #d8b4fe; border-radius:10px; padding:8px 10px; display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:8px;">
                            <div style="display:flex; align-items:flex-start; gap:7px;">
                                <span class="material-symbols-outlined" style="font-size:18px; color:#7c3aed; flex-shrink:0; margin-top:1px;">emoji_events</span>
                                <div style="font-size:10.5px; color:#581c87; line-height:1.35;">
                                    <b style="color:#6b21a8;">MUTASI ANTAR GUDANG • BONUS 3× POIN RIT</b><br>
                                    Tekan tombol <b>Sampai Tujuan</b> saat pakan sudah tiba (+${estPoinMutasiAct.poinBonusRit} Poin Rit + ${estPoinMutasiAct.poinTonase} Poin Tonase).
                                </div>
                            </div>
                            ${hasGps ? `
                                <a href="https://www.google.com/maps/dir/?api=1&destination=${rData.lat},${rData.lng}&travelmode=driving" target="_blank"
                                    style="display:inline-flex; align-items:center; gap:4px; font-size:11px; font-weight:800; color:#6d28d9; background:#ffffff; border:1px solid #c4b5fd; padding:5px 10px; border-radius:8px; text-decoration:none;">
                                    <span class="material-symbols-outlined" style="font-size:14px;">navigation</span>Navigasi
                                </a>
                            ` : ''}
                        </div>
                    `
                : (hasGps
                    ? `
                        <div style="margin-top:8px; background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px; padding:8px 10px; display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:8px;">
                            <div>
                                <div style="display:inline-flex; align-items:center; gap:4px; font-size:11px; color:#15803d; font-weight:800;">
                                    <span class="material-symbols-outlined" style="font-size:15px;">${estNav?.verified ? 'verified' : 'location_on'}</span>
                                    <span>${estNav?.verified ? 'Titik GPS Terverifikasi' : 'Titik GPS Kandang Tersimpan'}</span>
                                </div>
                                ${estNav?.jarakKm ? `<div style="font-size:10px; color:#64748b; margin-top:1px;">~${estNav.jarakKm} Km dari gudang • Est. ~${estNav.estMenit} mnt</div>` : ''}
                            </div>
                            <a href="https://www.google.com/maps/dir/?api=1&destination=${rData.lat},${rData.lng}&travelmode=driving" target="_blank"
                                style="display:inline-flex; align-items:center; gap:5px; font-size:11.5px; font-weight:800; color:#ffffff; background:#15803d; padding:7px 12px; border-radius:8px; text-decoration:none; box-shadow:0 2px 6px rgba(21,128,61,0.2);">
                                <span class="material-symbols-outlined" style="font-size:15px;">navigation</span>Navigasi Maps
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
                    `);
            let selesaiBtnLabel = g.isMutasi
                ? `Sampai Tujuan & Klaim (+${estPoinMutasiAct.totalPoin} Poin Kinerja)`
                : (hasGps
                    ? `Selesai & Claim (+Rp ${nf.format(perOrang)} / org)`
                    : `Selesai, Kunci GPS & Claim (+Rp ${nf.format(perOrang)} / org)`);
            let selesaiBtnBg = g.isMutasi
                ? 'linear-gradient(135deg, #7c3aed, #6d28d9)'
                : 'linear-gradient(135deg, #16a34a, #15803d)';
            dropRowsHtml = `
                    ${gpsNoticeHtml}
                    ${isInvolved ? `
                        <button type="button" id="btn-selesai-claim-${idx}" onclick="eksekusiSelesaiDanClaimDO('${g.groupKey}', '')"
                            style="width:100%; margin-top:10px; background:${selesaiBtnBg}; color:#ffffff; border:none; padding:12px 14px; border-radius:10px; font-size:12.5px; font-weight:900; cursor:pointer; display:flex; align-items:center; justify-content:center; gap:6px; box-shadow:0 3px 10px rgba(22,163,74,0.22);">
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
                            <div style="font-size:13.5px; font-weight:900; color:${g.isMutasi ? '#7e22ce' : '#15803d'};">${nf.format(g.totalKg)} Kg</div>
                            <div style="font-size:10px; color:${g.isMutasi ? '#6d28d9' : '#64748b'}; font-weight:700;">${g.isMutasi ? `Bonus +15 Poin/Rit` : `Pool Rp ${nf.format(g.poolRp)}`}</div>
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

function getArmadaMultiDropCapacityCBL(armadaStr) {
    if (isArmadaTrukCBL(armadaStr)) {
        return { maxKg: 8000, warnKg: 7000, isTruk: true, label: 'Truk (Ideal 7.000 Kg, Maks. 8.000 Kg)' };
    }
    return { maxKg: 1700, warnKg: 1500, isTruk: false, label: 'Pickup (Ideal 1.500 Kg, Maks. 1.700 Kg)' };
}
window.getArmadaMultiDropCapacityCBL = getArmadaMultiDropCapacityCBL;

function getMultiDropEligibleArmadaKeys(waitingGroups) {
    // Kelompokkan waiting DO non-mandiri yang punya 1 armada per (tanggal + armada)
    // Filter hanya DO yang masih memiliki pasangan dalam batas tonase armada (Pickup maks 1.700 Kg / Truk maks 8.000 Kg)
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
        if (arr.length < 2) return;
        let cap = getArmadaMultiDropCapacityCBL(arr[0].armadas[0]);
        // Hanya masukkan DO yang bisa dipasangkan dengan minimal 1 DO lain tanpa melebihi maxKg
        let fitArr = arr.filter((g, idx) =>
            arr.some((other, oIdx) => oIdx !== idx && ((parseFloat(g.totalKg) || 0) + (parseFloat(other.totalKg) || 0)) <= cap.maxKg)
        );
        if (fitArr.length >= 2) eligibleGroupsMap[k] = fitArr;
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
    let totalSelKg = selectedGroups.reduce((s, g) => s + (parseFloat(g.totalKg) || 0), 0);
    let selCap = selectedGroups.length > 0 ? getArmadaMultiDropCapacityCBL(selectedGroups[0].armadas[0]) : null;
    let isOverWarn = selCap ? (totalSelKg > selCap.warnKg) : false;

    let suggestSummaries = keys.map(k => {
        let arr = eligibleMap[k];
        let arm = formatArmadaShortLabel(arr[0].armadas[0]);
        let cap = getArmadaMultiDropCapacityCBL(arr[0].armadas[0]);
        return `<b>${arm}</b> ada <b>${arr.length} DO</b> cocok digabung (maks. ${nf.format(cap.maxKg)} Kg/rit)`;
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
                ${isOverWarn ? `
                    <div style="margin-top:7px; padding:6px 9px; border-radius:8px; background:#fef2f2; border:1px solid #fecaca; color:#b91c1c; font-size:10.5px; font-weight:700; display:flex; align-items:center; gap:5px;">
                        <span class="material-symbols-outlined" style="font-size:15px;">warning</span>
                        Total ${nf.format(totalSelKg)} Kg melewati kapasitas ideal ${nf.format(selCap.warnKg)} Kg (batas maks. ${nf.format(selCap.maxKg)} Kg). Pastikan armada kuat.
                    </div>
                ` : ''}
                <button type="button" onclick="bukaModalMultiDropPilihan()"
                    style="width:100%; margin-top:8px; background:linear-gradient(135deg,#d97706,#b45309); color:#ffffff; border:none; padding:10px 12px; border-radius:9px; font-size:12px; font-weight:900; cursor:pointer; display:flex; align-items:center; justify-content:center; gap:6px; box-shadow:0 2px 6px rgba(180,83,9,0.25);">
                    <span class="material-symbols-outlined" style="font-size:17px;">merge_type</span>
                    Gabung ${selectedGroups.length} DO Jadi 1 Rit (${nf.format(totalSelKg)} / ${nf.format(selCap.maxKg)} Kg) & Pilih Kru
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
        // Cek batas kapasitas tonase gabungan armada
        let cap = getArmadaMultiDropCapacityCBL(target.armadas[0]);
        let currentSelKg = waitingGroups
            .filter(g => set.has(g.groupKey))
            .reduce((s, g) => s + (parseFloat(g.totalKg) || 0), 0);
        let newTotalKg = currentSelKg + (parseFloat(target.totalKg) || 0);
        if (newTotalKg > cap.maxKg) {
            let nf = new Intl.NumberFormat('id-ID');
            alert(`⚠️ Total gabungan (${nf.format(newTotalKg)} Kg) melebihi kapasitas maksimal ${cap.label}!\n\nDO ini tidak bisa digabung dalam 1 Rit yang sama.`);
            return;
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
        let hasPrefillKru = Array.isArray(g.kruIds) && g.kruIds.length > 0 && !g.isBongkarMasuk;
        let prefillKruNames = hasPrefillKru ? g.kruIds.map(id => userDict[id] || `Kru #${id}`).join(', ') : '';
        let prefillPerOrg = (hasPrefillKru && !g.isMutasi) ? Math.floor(g.poolRp / g.kruIds.length) : 0;
        let prefillMutasiPoin = (hasPrefillKru && g.isMutasi) ? hitungEstimasiPoinMutasiCBL(g.totalKg, g.kruIds.length, true) : null;
        let prefillHistoryBadge = hasPrefillKru ? formatKruHistoryBadgeHtml(g.kruHistory, userDict, false) : '';
        let prefillRewardChip = g.isMutasi
            ? `<span style="font-size:10px; font-weight:800; color:#6d28d9; background:#f3e8ff; padding:1px 7px; border-radius:6px;">+${prefillMutasiPoin.totalPoin} Poin/antar</span>`
            : `<span style="font-size:10px; font-weight:800; color:#15803d; background:#dcfce7; padding:1px 6px; border-radius:6px;">+Rp ${nf.format(prefillPerOrg)}/org</span>`;
        let prefillBoxHtml = hasPrefillKru
            ? `
                <div style="margin-top:8px; padding:7px 9px; background:${g.isMutasi ? '#faf5ff' : '#eff6ff'}; border:1px solid ${g.isMutasi ? '#d8b4fe' : '#bfdbfe'}; border-radius:8px; font-size:11px; color:${g.isMutasi ? '#581c87' : '#1e3a8a'};">
                    <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; flex-wrap:wrap;">
                        <span style="display:inline-flex; align-items:center; gap:4px; font-weight:800;">
                            <span class="material-symbols-outlined" style="font-size:14px; color:${g.isMutasi ? '#7c3aed' : '#2563eb'};">groups</span>
                            Kru (${g.kruIds.length} org): ${prefillKruNames}
                        </span>
                        ${prefillRewardChip}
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
        let estWaitNav = hasGps ? estimasiJarakDanMenitDariGudangCBL(rData.lat, rData.lng, firstRel) : null;
        let gpsBadge = hasGps
            ? `<a href="https://www.google.com/maps/dir/?api=1&destination=${rData.lat},${rData.lng}&travelmode=driving" target="_blank" title="Buka Navigasi Google Maps ke lokasi ${firstRel}" style="display:inline-flex; align-items:center; gap:3px; font-size:10.5px; font-weight:800; color:#15803d; background:#f0fdf4; border:1px solid #86efac; padding:3px 8px; border-radius:7px; text-decoration:none;"><span class="material-symbols-outlined" style="font-size:13px;">${estWaitNav?.verified ? 'verified' : 'navigation'}</span>Navigasi${estWaitNav?.jarakKm ? ` (${estWaitNav.jarakKm} km)` : ''}</a>`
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
                ? (hasPrefillKru
                    ? `
                        <div style="display:flex; gap:6px; margin-top:10px;">
                            <button type="button" onclick="mulaiAntarLangsungDenganKruDO('${g.groupKey}', false)"
                                style="flex:2; background:linear-gradient(135deg,#7c3aed,#6d28d9); color:#fff; border:none; padding:11px 12px; border-radius:9px; font-size:12px; font-weight:800; cursor:pointer; display:flex; align-items:center; justify-content:center; gap:6px; box-shadow:0 2px 6px rgba(109,40,217,0.22);">
                                <span class="material-symbols-outlined" style="font-size:17px;">local_shipping</span> Berangkat Mutasi (+${prefillMutasiPoin.totalPoin} Poin)
                            </button>
                            <button type="button" onclick="bukaModalPilihKruUntukDO('${g.groupKey}', 'mutasi')"
                                style="flex:1; background:#ffffff; color:#6d28d9; border:1px solid #d8b4fe; padding:11px 8px; border-radius:9px; font-size:11.5px; font-weight:800; cursor:pointer; display:flex; align-items:center; justify-content:center; gap:4px;">
                                <span class="material-symbols-outlined" style="font-size:15px;">edit</span> Ubah Kru
                            </button>
                        </div>
                    `
                    : `
                        <button type="button" onclick="bukaModalPilihKruUntukDO('${g.groupKey}', 'mutasi')"
                            style="width:100%; margin-top:10px; background:linear-gradient(135deg,#7c3aed,#6d28d9); color:#fff; border:none; padding:11px 14px; border-radius:9px; font-size:12px; font-weight:800; cursor:pointer; display:flex; align-items:center; justify-content:center; gap:6px; box-shadow:0 2px 6px rgba(109,40,217,0.22);">
                            <span class="material-symbols-outlined" style="font-size:17px;">local_shipping</span>
                            Pilih Kru &amp; Berangkat Mutasi (Bonus +15 Poin Rit)
                        </button>
                    `)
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
                        <div style="font-size:10px; color:${g.isBongkarMasuk ? '#0f766e' : (g.isMutasi ? '#7e22ce' : '#166534')}; font-weight:700;">${g.isBongkarMasuk ? 'Upah Langsung Cair' : (g.isMutasi ? 'Bonus +15 Poin/Rit' : `@ Rp ${g.tarifPerKg}/kg`)}</div>
                        ${(!g.isBongkarMasuk && !g.isMutasi) ? `<div style="margin-top:4px;">${gpsBadge}</div>` : ''}
                    </div>
                </div>

                ${prefillBoxHtml}
                ${actionsHtml}
            </div>
        `;
    }).join('');
}

async function patchTripBerangkatAman(trId, patchBody, allowAlreadyStarted = false) {
    let headersRep = getSupaWriteHeaders('representation');
    let filterQuery = allowAlreadyStarted
        ? `id=eq.${encodeURIComponent(trId)}`
        : `id=eq.${encodeURIComponent(trId)}&status_trip=eq.MENUNGGU_KRU`;
    let resPatch = await fetch(`${SUPA_URL}/rest/v1/trip_pengiriman?${filterQuery}`, {
        method: 'PATCH',
        headers: headersRep,
        body: JSON.stringify(patchBody)
    });
    if (!resPatch.ok) {
        let errTxt = await resPatch.text().catch(() => '');
        throw new Error(`Gagal update trip #${trId}: ${errTxt}`);
    }
    let updatedRows = await resPatch.json().catch(() => []);
    if (!allowAlreadyStarted && (!Array.isArray(updatedRows) || updatedRows.length === 0)) {
        // Optimistic lock kena: kemungkinan kru lain sudah duluan konfirmasi berangkat!
        let resCek = await fetch(`${SUPA_URL}/rest/v1/trip_pengiriman?id=eq.${encodeURIComponent(trId)}&select=id,status_trip,berangkat_oleh,waktu_berangkat`, {
            headers: { 'apikey': SUPA_ANON_KEY, 'Authorization': `Bearer ${SUPA_ANON_KEY}` }
        });
        let cekRows = resCek.ok ? await resCek.json().catch(() => []) : [];
        let existing = cekRows && cekRows[0] ? cekRows[0] : null;
        return {
            conflict: true,
            statusTrip: existing?.status_trip || 'BERANGKAT',
            berangkatOleh: existing?.berangkat_oleh || 'kru lain',
            waktuBerangkat: existing?.waktu_berangkat || ''
        };
    }
    return { conflict: false, row: updatedRows[0] || null };
}

async function kirimNotifKonfirmasiBerangkatKeKruDanAdmin({ tripIds, relasiText, armadaText, totalKg, penentu, antarIds, alasanLuarGudang }) {
    let nfP = new Intl.NumberFormat('id-ID');
    let jamWib = formatJamWibSafe(new Date().toISOString());
    let alasanSuffix = alasanLuarGudang ? ` · Catatan: ${alasanLuarGudang}` : '';

    if (typeof broadcastRealtimeUpdate === 'function') {
        broadcastRealtimeUpdate({
            tipe: 'TRIP_BERANGKAT_CONFIRMED',
            tripIds: Array.isArray(tripIds) ? tripIds : [],
            relasi: relasiText || 'Pengantaran',
            berangkatOleh: penentu,
            jamWib,
            timestamp: Date.now()
        });
        broadcastRealtimeUpdate({
            tipe: 'TRIP_UPDATE',
            relasi: relasiText || 'Pengantaran',
            status: 'BERANGKAT',
            petugas: penentu,
            timestamp: Date.now()
        });
    }

    if (typeof window.catatInboxLogCBL === 'function') {
        window.catatInboxLogCBL({
            kategori: 'ARMADA',
            judul: `Armada Berangkat: ${armadaText || 'Armada'}`,
            pesan: `Tujuan: ${relasiText || 'Pengantaran'} (${nfP.format(totalKg || 0)} Kg) · Jam ${jamWib} WIB${alasanSuffix}`,
            pengirim: penentu || 'Kru',
            relasi: relasiText || '',
            meta: { status: 'BERANGKAT', armada: armadaText, total_kg: totalKg || 0 }
        });
    }

    if (typeof window.kirimPushNotifCBL === 'function') {
        // 0. Kirim Notif "Pakan Sedang Dikirim (OTW)" tertarget ke HP Peternak yang mengaktifkan notif Portal Member
        if (typeof window.kirimPushNotifKePeternakCBL === 'function' && relasiText) {
            let relasiListOtw = String(relasiText)
                .split(/,|&|\+|\/|\n/)
                .map(s => s.replace(/\(.*?\)/g, '').trim())
                .filter(s => s.length >= 2);
            let uniqueRelasiOtw = [...new Set(relasiListOtw)];
            uniqueRelasiOtw.forEach(namaCust => {
                window.kirimPushNotifKePeternakCBL(namaCust, {
                    title: '🚚 Pakan CBL Sedang Dikirim!',
                    body: `Pesanan pakan (${nfP.format(totalKg || 0)} Kg) telah berangkat menuju kandang Anda pukul ${jamWib} WIB via ${armadaText || 'Armada CBL'}.`,
                    tag: `otw-${(tripIds && tripIds[0]) || Date.now()}-${namaCust.toLowerCase()}`
                });
            });
        }

        // 1. Monitoring ke Admin
        window.kirimPushNotifCBL({
            targetRoles: ['admin'],
            excludeUserId: window.activeUserId || null,
            title: `Armada Berangkat: ${relasiText || 'Konsumen'}`,
            body: `${armadaText || '-'} (${nfP.format(totalKg || 0)} Kg) · Dikonfirmasi oleh ${penentu}${alasanSuffix}`,
            tag: `admin-berangkat-${(tripIds && tripIds[0]) || Date.now()}`
        });

        // 2. Info ke kru pengantar lainnya agar tahu sudah dikonfirmasi & tidak klik dobel
        let myUid = Number(window.activeUserId || 0);
        let kruLainIds = (Array.isArray(antarIds) ? antarIds : []).map(Number).filter(id => id > 0 && id !== myUid);
        if (kruLainIds.length > 0) {
            window.kirimPushNotifCBL({
                targetUserIds: kruLainIds,
                excludeUserId: myUid || null,
                title: `✅ Sudah Berangkat: ${relasiText || 'Konsumen'}`,
                body: `Order ${armadaText || '-'} (${nfP.format(totalKg || 0)} Kg) sudah dikonfirmasi berangkat oleh ${penentu} pada ${jamWib} WIB.`,
                tag: `order-confirmed-${(tripIds && tripIds[0]) || Date.now()}`,
                url: './?go=driver'
            });
        }
    }
}

async function mulaiAntarLangsungDenganKruDO(groupKey, isMandiri = false) {
    let g = (window._portalKruState.waitingGroups || []).find(x => x.groupKey === groupKey);
    if (!g || !Array.isArray(g.kruIds) || g.kruIds.length === 0) {
        return bukaModalPilihKruUntukDO(groupKey, isMandiri ? 'mandiri_pm' : 'antar');
    }
    let nowIso = new Date().toISOString();
    let penentu = activeUser || 'Kru';
    try {
        let gpsStart = !isMandiri
            ? await getCurrentGpsPosition().catch(() => ({ lat: LAT_GUDANG_CBL, lng: LNG_GUDANG_CBL, isFallback: true }))
            : null;

        // Validasi Ketat #3: Cek apakah konfirmasi berangkat dilakukan di luar area gudang (> 250m)
        let alasanLuarGudang = null;
        if (!isMandiri && gpsStart && typeof validasiGpsBerangkatGudang === 'function') {
            let valStart = await validasiGpsBerangkatGudang(gpsStart, g.relasiText || 'Konsumen');
            if (!valStart || !valStart.proceed) return false;
            alasanLuarGudang = valStart.alasan || null;
        }

        let allAntarIdsNotif = new Set();
        let lockedConflict = null;

        for (let tr of g.trips) {
            let isTrTruk = isArmadaTrukCBL(tr.armada || g.armadaText);
            let roleMapTr = extractExistingTripRoleMap(tr);
            let splitNorm = isMandiri
                ? { sopirId: null, kernekIds: [], antarIds: [], muatSajaIds: g.kruIds, allIds: g.kruIds }
                : normalizeCrewRolesMap(g.kruIds, roleMapTr, null, { isTruk: isTrTruk });
            let antarIdsArr = splitNorm.antarIds;
            let muatIdsArr = splitNorm.muatSajaIds;
            antarIdsArr.forEach(id => allAntarIdsNotif.add(id));

            let extraMeta = { cabang: getTripMetaInfo(tr).cabang, _tanpa_kru: false };
            if (alasanLuarGudang) {
                extraMeta._alasan_berangkat_luar_gudang = alasanLuarGudang;
                extraMeta._jarak_berangkat_dari_gudang_m = Math.round(hitungHaversineKm(LAT_GUDANG_CBL, LNG_GUDANG_CBL, gpsStart.lat, gpsStart.lng) * 1000);
            }
            let updatedManifest = applyKruMetaToManifest(
                parseManifestSafe(tr),
                g.kruIds,
                penentu,
                nowIso,
                extraMeta
            );
            let patchBody = {
                sopir_user_id: isTrTruk ? null : (splitNorm.sopirId || antarIdsArr[0] || g.kruIds[0] || null),
                kernek_1_user_id: splitNorm.kernekIds[0] || null,
                kernek_2_user_id: splitNorm.kernekIds[1] || null,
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
            let resLock = await patchTripBerangkatAman(tr.id, patchBody, false);
            if (resLock.conflict) {
                lockedConflict = resLock;
                break;
            }
        }

        if (lockedConflict) {
            let jamConf = lockedConflict.waktuBerangkat ? ` pada ${formatJamWibSafe(lockedConflict.waktuBerangkat)} WIB` : '';
            alert(`✅ Order ini sudah dikonfirmasi ${lockedConflict.statusTrip === 'SELESAI' ? 'selesai' : 'berangkat'} oleh ${lockedConflict.berangkatOleh}${jamConf}.\n\nDaftar antrean akan diperbarui otomatis.`);
            await refreshAntreanDriver(true);
            return false;
        }

        if (isMandiri) {
            if (typeof window.catatInboxLogCBL === 'function') {
                let nfM = new Intl.NumberFormat('id-ID');
                window.catatInboxLogCBL({
                    kategori: 'ARMADA',
                    judul: `Selesai (Ambil Sendiri / Mandiri): ${g.relasiText || 'Pengantaran'}`,
                    pesan: `Total: ${nfM.format(g.totalKg || 0)} Kg · Jam ${formatJamWibSafe(nowIso)} WIB · Oleh ${penentu}`,
                    pengirim: penentu || 'Kru',
                    relasi: g.relasiText || '',
                    meta: { status: 'SELESAI', mode: 'MANDIRI', total_kg: g.totalKg || 0 }
                });
            }
            if (typeof broadcastRealtimeUpdate === 'function') {
                broadcastRealtimeUpdate({
                    tipe: 'TRIP_UPDATE',
                    relasi: g.relasiText || 'Pengantaran',
                    status: 'SELESAI',
                    petugas: penentu,
                    timestamp: Date.now()
                });
            }
        } else {
            await kirimNotifKonfirmasiBerangkatKeKruDanAdmin({
                tripIds: g.tripIds,
                relasiText: g.relasiText,
                armadaText: g.armadaText,
                totalKg: g.totalKg,
                penentu,
                antarIds: Array.from(allAntarIdsNotif),
                alasanLuarGudang
            });
        }
        await refreshAntreanDriver(true);
        await loadDriverMonthlyStats();
        return true;
    } catch (err) {
        alert("Gagal memproses: " + err.message);
        return false;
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
                                ${g.isBongkarMasuk ? `Est. ~Rp ${nf.format(estBongkarPerOrg)}/org (Cair)` : (g.isMutasi ? `Mutasi (+${hitungEstimasiPoinMutasiCBL(g.totalKg, nDiv, true).totalPoin} Poin)` : (nKru > 0 ? `+Rp ${nf.format(perOrang)}/org` : 'Rp 0'))}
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
    let isDeliveryModal = (config.mode === 'antar' || config.mode === 'mutasi' || config.mode === 'multidrop' || (config.mode === 'edit' && !config.isMandiri && !config.isBongkarMasuk));
    let isTrukModal = isArmadaTrukCBL(config.armadaText || (config.trips?.[0]?.armada || ''));

    let initRoleMap = {};
    if (config.trips && config.trips[0]) {
        initRoleMap = extractExistingTripRoleMap(config.trips[0]);
    }

    // Jika belum ada kru di mode pengantaran, suggest Default Armada dulu (D 8707 UE: Hilman+Enggeng, D 8142 UK: Ali+Mang Oboy) — tidak saklek!
    if (initIds.length === 0 && isDeliveryModal && config.mode !== 'edit' && !isTrukModal) {
        let defArm = getDefaultCrewByArmada(config.armadaText || (config.trips?.[0]?.armada || ''));
        if (defArm && defArm.allIds.length > 0) {
            initIds = [...defArm.allIds];
            initRoleMap = { ...defArm.roleMap };
        }
    }

    // Jika masih kosong, default centang diri sendiri (kecuali admin, mutasi_form, atau Pak Agus pada order Truk karena sudah dapat insentif solar)
    if (initIds.length === 0 && meUser && config.mode !== 'edit' && config.mode !== 'mutasi_form') {
        let r = String(meUser.role || '').toLowerCase();
        let isAgusTrukSelf = isTrukModal && String(meUser.nama || '').toLowerCase().includes('agus');
        if (r !== 'admin' && r !== 'admin jurnal' && !isAgusTrukSelf) initIds.push(meUser.id);
    }

    // Pada armada Truk, pastikan Pak Agus tidak ikut masuk pool sharing kru (sudah punya insentif solar sendiri)
    if (isTrukModal && isDeliveryModal) {
        let agusIds = new Set((window.tripState.cachedUsers || [])
            .filter(u => u && String(u.nama || '').toLowerCase().includes('agus'))
            .map(u => Number(u.id)));
        initIds = initIds.filter(id => !agusIds.has(id));
    }

    let normalizedInit = normalizeCrewRolesMap(initIds, initRoleMap, null, { isTruk: isTrukModal });
    let initMuatSaja = Array.isArray(config.initialMuatSajaIds)
        ? config.initialMuatSajaIds.map(Number).filter(n => n > 0)
        : normalizedInit.muatSajaIds;
    if (Array.isArray(config.initialMuatSajaIds)) {
        initMuatSaja.forEach(uid => { normalizedInit.roleMap[uid] = 'muat_saja'; });
        normalizedInit = normalizeCrewRolesMap(initIds, normalizedInit.roleMap, null, { isTruk: isTrukModal });
    }

    window._portalKruState.modalConfig = {
        ...config,
        isTrukModal,
        selectedKruIds: new Set(normalizedInit.allIds),
        muatSajaKruIds: new Set(normalizedInit.muatSajaIds),
        kruRoleMap: { ...normalizedInit.roleMap }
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
        else if (config.mode === 'mutasi') titleEl.innerText = 'Pilih Kru & Berangkat Mutasi';
        else if (config.mode === 'mutasi_form') titleEl.innerText = 'Pilih Kru / Sopir Mutasi (Opsional)';
        else if (config.mode === 'bongkar_masuk') titleEl.innerText = 'Catat Kru Bongkar Barang Masuk';
        else if (config.mode === 'edit') titleEl.innerText = 'Ubah Daftar Kru Terlibat';
        else titleEl.innerText = 'Pilih Kru Terlibat & Mulai Antar';
    }
    if (subEl) {
        if (config.mode === 'mandiri_pm') subEl.innerText = 'Centang kru yang ikut membantu muat pakan konsumen di Gudang PM';
        else if (config.mode === 'mutasi') subEl.innerText = 'Atur peran kru pengantar mutasi: Pengantar dapat +15 Poin Bonus Rit (+1 Poin/100 Kg)';
        else if (config.mode === 'mutasi_form') subEl.innerText = 'Opsional — kru juga bisa konfirmasi berangkat langsung dari Portal Kru';
        else if (config.mode === 'bongkar_masuk') subEl.innerText = 'Catatan kru yang ikut bongkar barang masuk (upah cair hari itu, tidak masuk dompet)';
        else if (isTrukModal) subEl.innerText = 'Armada Truk (Sopir Pak Agus — insentif solar terpisah). Pilih Kernek (maks. 2) atau Ikut Muat Saja.';
        else subEl.innerText = 'Atur peran tiap kru: Maks. 1 Sopir, 2 Kernek (ikut antar), sisanya Ikut Muat Saja';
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
        else if (config.mode === 'mutasi') btnSubmit.innerHTML = `<span class="material-symbols-outlined" style="font-size:18px;">local_shipping</span> Konfirmasi &amp; Berangkat Mutasi`;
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
    let isBongkarModeChips = (cfg.mode === 'bongkar_masuk' || Boolean(cfg.isBongkarMasuk));
    let isMandiriModeChips = (cfg.mode === 'mandiri_pm' || Boolean(cfg.isMandiri));
    let isMutasiFormOnly = (cfg.mode === 'mutasi_form');
    let showRoleMode = (!isBongkarModeChips && !isMandiriModeChips && !isMutasiFormOnly);
    let isTrukChips = Boolean(cfg.isTrukModal || isArmadaTrukCBL(cfg.armadaText || (cfg.trips?.[0]?.armada || '')));

    // Pada armada Truk, kecualikan Pak Agus dari daftar pilih pool kru (sudah punya insentif solar sendiri)
    if (showRoleMode && isTrukChips) {
        eligibleUsers = eligibleUsers.filter(u => !String(u.nama || '').toLowerCase().includes('agus'));
    }

    let normNow = normalizeCrewRolesMap(Array.from(selSet), cfg.kruRoleMap || {}, null, { isTruk: isTrukChips });
    cfg.kruRoleMap = { ...normNow.roleMap };
    cfg.muatSajaKruIds = new Set(normNow.muatSajaIds);

    if (chipsBox) {
        if (eligibleUsers.length === 0) {
            chipsBox.innerHTML = `<div style="font-size:11px; color:#94a3b8;">Belum ada akun kru di database.</div>`;
        } else {
            let defArmCheck = (showRoleMode && !isTrukChips) ? getDefaultCrewByArmada(cfg.armadaText || (cfg.trips?.[0]?.armada || '')) : null;
            let topBarHtml = showRoleMode
                ? `<div style="width:100%; display:flex; justify-content:space-between; align-items:center; gap:6px; flex-wrap:wrap; margin-bottom:4px; padding-bottom:5px; border-bottom:1px dashed #cbd5e1;">
                        <div style="font-size:10px; font-weight:800; color:#334155; display:flex; gap:6px; flex-wrap:wrap;">
                            ${isTrukChips
                    ? `<span style="background:#ccfbf1; color:#0f766e; padding:2px 7px; border-radius:6px;">Sopir: Pak Agus (Insentif Solar)</span>`
                    : `<span style="background:#dbeafe; color:#1e40af; padding:2px 7px; border-radius:6px;">Sopir: ${normNow.sopirId ? 1 : 0}/1</span>`}
                            <span style="background:#e0f2fe; color:#0369a1; padding:2px 7px; border-radius:6px;">Kernek: ${normNow.kernekIds.length}/2</span>
                            <span style="background:#fef3c7; color:#b45309; padding:2px 7px; border-radius:6px;">Muat Saja: ${normNow.muatSajaIds.length}</span>
                        </div>
                        ${defArmCheck && defArmCheck.allIds.length > 0
                    ? `<button type="button" onclick="terapkanDefaultArmadaModalKru()" style="background:#eef2ff; color:#4338ca; border:1px solid #c7d2fe; border-radius:6px; padding:2px 7px; font-size:10px; font-weight:800; cursor:pointer; display:inline-flex; align-items:center; gap:3px;"><span class="material-symbols-outlined" style="font-size:12px;">auto_fix_high</span>Default Armada</button>`
                    : ''}
                   </div>`
                : '';

            let chipsHtml = eligibleUsers.map(u => {
                let isSel = selSet.has(u.id);
                let assignedRole = cfg.kruRoleMap[u.id] || 'muat_saja';
                let roleTag = (u.role || 'kru').toLowerCase();
                let badgeBg = assignedRole === 'sopir' ? '#1d4ed8' : (assignedRole === 'kernek' ? '#e0f2fe' : '#fef3c7');
                let badgeColor = assignedRole === 'sopir' ? '#ffffff' : (assignedRole === 'kernek' ? '#0369a1' : '#b45309');
                let badgeBorder = assignedRole === 'sopir' ? '#1e40af' : (assignedRole === 'kernek' ? '#7dd3fc' : '#fcd34d');
                let badgeIcon = assignedRole === 'sopir' ? 'directions_car' : (assignedRole === 'kernek' ? 'local_shipping' : 'inventory_2');
                let badgeLabel = assignedRole === 'sopir' ? 'Sopir' : (assignedRole === 'kernek' ? 'Kernek' : 'Muat Saja');

                let modeToggleBtn = (isSel && showRoleMode)
                    ? `<span onclick="event.stopPropagation(); toggleModeAntarKruModal(${u.id})" title="${isTrukChips ? 'Ketuk ganti peran: Kernek / Muat Saja' : 'Ketuk untuk ganti peran: Sopir / Kernek / Muat Saja'}"
                        style="margin-left:3px; padding:2px 7px; border-radius:10px; font-size:9.5px; font-weight:800; display:inline-flex; align-items:center; gap:2px; background:${badgeBg}; color:${badgeColor}; border:1px solid ${badgeBorder};">
                        <span class="material-symbols-outlined" style="font-size:11px;">${badgeIcon}</span>${badgeLabel}
                      </span>`
                    : '';
                return `
                    <button type="button" onclick="togglePilihKruChipModal(${u.id})"
                        style="border:1.5px solid ${isSel ? '#16a34a' : '#cbd5e1'}; background:${isSel ? '#dcfce7' : '#ffffff'}; color:${isSel ? '#166534' : '#334155'}; padding:6px 10px; border-radius:20px; font-size:11.5px; font-weight:800; cursor:pointer; display:inline-flex; align-items:center; gap:5px;">
                        <span class="material-symbols-outlined" style="font-size:15px; color:${isSel ? '#16a34a' : '#94a3b8'};">${isSel ? 'check_circle' : 'radio_button_unchecked'}</span>
                        <span>${u.nama}</span>
                        ${!isSel || !showRoleMode ? `<span style="font-size:9px; font-weight:700; opacity:0.75; text-transform:capitalize;">(${roleTag})</span>` : ''}
                        ${modeToggleBtn}
                    </button>
                `;
            }).join('');
            let helperToggleNote = showRoleMode
                ? (isTrukChips
                    ? `<div style="width:100%; font-size:10px; color:#0f766e; margin-top:4px; line-height:1.4;">Khusus <b>Armada Truk</b>, Sopir (Pak Agus) sudah dapat bagian insentif solar sendiri sehingga tidak masuk pembagian kru ini. Pilih <b>Kernek</b> (maks. 2) atau <b>Muat Saja</b>.</div>`
                    : `<div style="width:100%; font-size:10px; color:#64748b; margin-top:4px; line-height:1.4;">Ketuk badge <b>Sopir / Kernek / Muat Saja</b> untuk mengubah peran (maks. 1 Sopir & 2 Kernek). Pop-up & notif order hanya dikirim ke <b>Sopir & Kernek</b> yang mengantar.</div>`)
                : '';
            chipsBox.innerHTML = topBarHtml + chipsHtml + helperToggleNote;
        }
    }

    let nf = new Intl.NumberFormat('id-ID');
    let n = selSet.size;
    let isMutasiMode = (cfg.mode === 'mutasi' || cfg.mode === 'mutasi_form' || Boolean(cfg.isMutasi));
    let isBongkarMode = (cfg.mode === 'bongkar_masuk' || Boolean(cfg.isBongkarMasuk));
    let calcBox = document.getElementById('modal-kru-do-calc-box');
    let calcLabel = document.getElementById('modal-kru-do-calc-label');

    if (isMutasiMode) {
        let estPoinM = hitungEstimasiPoinMutasiCBL(cfg.totalKg, Math.max(1, n), true);
        if (calcBox) { calcBox.style.background = '#faf5ff'; calcBox.style.borderColor = '#d8b4fe'; }
        if (calcLabel) { calcLabel.innerText = 'Reward Poin Kinerja Mutasi (3× Poin Rit)'; calcLabel.style.color = '#6b21a8'; }
        if (perOrgEl) {
            perOrgEl.innerText = n > 0 ? `+${estPoinM.totalPoin} Poin / Pengantar` : `+15 Poin Bonus Rit`;
            perOrgEl.style.color = '#7e22ce';
        }
        if (subCalcEl) {
            subCalcEl.innerText = n > 0
                ? `+15 Poin Bonus Rit Mutasi + ${estPoinM.poinTonase} Poin Tonase (${nf.format(estPoinM.porsiKg)} Kg/org) • Muat Saja: +${estPoinM.poinTonase} Poin`
                : `Pilih kru pengantar mutasi untuk klaim poin kinerja`;
            subCalcEl.style.color = '#6b21a8';
        }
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
    let isTrukMode = Boolean(cfg.isTrukModal || isArmadaTrukCBL(cfg.armadaText || (cfg.trips?.[0]?.armada || '')));
    if (!cfg.kruRoleMap) cfg.kruRoleMap = {};
    if (!cfg.muatSajaKruIds) cfg.muatSajaKruIds = new Set();

    if (cfg.selectedKruIds.has(uid)) {
        cfg.selectedKruIds.delete(uid);
        cfg.muatSajaKruIds.delete(uid);
        delete cfg.kruRoleMap[uid];
    } else {
        cfg.selectedKruIds.add(uid);
        let uObj = (window.tripState?.cachedUsers || []).find(u => Number(u.id) === uid);
        let defRole = getUserDefaultTripRole(uObj?.role);
        let curNorm = normalizeCrewRolesMap(Array.from(cfg.selectedKruIds).filter(id => id !== uid), cfg.kruRoleMap, null, { isTruk: isTrukMode });
        if (defRole === 'sopir') {
            if (!isTrukMode && !curNorm.sopirId) cfg.kruRoleMap[uid] = 'sopir';
            else if (curNorm.kernekIds.length < 2) cfg.kruRoleMap[uid] = 'kernek';
            else cfg.kruRoleMap[uid] = 'muat_saja';
        } else if (defRole === 'kernek') {
            if (curNorm.kernekIds.length < 2) cfg.kruRoleMap[uid] = 'kernek';
            else cfg.kruRoleMap[uid] = 'muat_saja';
        } else {
            cfg.kruRoleMap[uid] = 'muat_saja';
        }
    }
    renderModalPilihKruChipsAndCalc();
}

function toggleModeAntarKruModal(userId) {
    let cfg = window._portalKruState.modalConfig;
    if (!cfg) return;
    let uid = Number(userId);
    if (!cfg.selectedKruIds.has(uid)) return;
    let isTrukMode = Boolean(cfg.isTrukModal || isArmadaTrukCBL(cfg.armadaText || (cfg.trips?.[0]?.armada || '')));
    if (!cfg.kruRoleMap) cfg.kruRoleMap = {};

    let curRole = cfg.kruRoleMap[uid] || 'muat_saja';
    let curNorm = normalizeCrewRolesMap(Array.from(cfg.selectedKruIds), cfg.kruRoleMap, null, { isTruk: isTrukMode });

    if (isTrukMode) {
        // Khusus Truk: hanya toggle Kernek (maks 2) <-> Muat Saja
        if (curRole === 'kernek') {
            cfg.kruRoleMap[uid] = 'muat_saja';
        } else if (curNorm.kernekIds.length < 2) {
            cfg.kruRoleMap[uid] = 'kernek';
        } else {
            alert("Maksimal 2 Kernek per pengantaran Truk. Ubah salah satu Kernek jadi Muat Saja terlebih dahulu.");
        }
    } else if (curRole === 'sopir') {
        if (curNorm.kernekIds.length < 2) cfg.kruRoleMap[uid] = 'kernek';
        else cfg.kruRoleMap[uid] = 'muat_saja';
    } else if (curRole === 'kernek') {
        cfg.kruRoleMap[uid] = 'muat_saja';
    } else {
        if (!curNorm.sopirId) {
            cfg.kruRoleMap[uid] = 'sopir';
        } else if (curNorm.kernekIds.length < 2) {
            cfg.kruRoleMap[uid] = 'kernek';
        } else {
            let oldSopirId = curNorm.sopirId;
            cfg.kruRoleMap[oldSopirId] = 'muat_saja';
            cfg.kruRoleMap[uid] = 'sopir';
        }
    }
    renderModalPilihKruChipsAndCalc();
}
window.toggleModeAntarKruModal = toggleModeAntarKruModal;

function terapkanDefaultArmadaModalKru() {
    let cfg = window._portalKruState.modalConfig;
    if (!cfg) return;
    let defArm = getDefaultCrewByArmada(cfg.armadaText || (cfg.trips?.[0]?.armada || ''));
    if (!defArm || defArm.allIds.length === 0) {
        return alert("Tidak ada pasangan kru default untuk armada ini.");
    }
    cfg.selectedKruIds = new Set(defArm.allIds);
    cfg.kruRoleMap = { ...defArm.roleMap };
    cfg.muatSajaKruIds = new Set();
    renderModalPilihKruChipsAndCalc();
}
window.terapkanDefaultArmadaModalKru = terapkanDefaultArmadaModalKru;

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
    cfg.kruRoleMap = {};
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
        totalKg += (parseFloat(g.totalKg) || 0);
    });

    let cap = getArmadaMultiDropCapacityCBL(selectedGroups[0].armadas[0]);
    let nf = new Intl.NumberFormat('id-ID');
    if (totalKg > cap.maxKg) {
        return alert(`⚠️ Total gabungan (${nf.format(totalKg)} Kg) melebihi kapasitas maksimal ${cap.label}. Kurangi DO yang dicentang agar muat dalam 1 Rit.`);
    }
    if (totalKg > cap.warnKg) {
        let okOver = confirm(`⚠️ Peringatan Kapasitas:\nTotal gabungan ${nf.format(totalKg)} Kg melewati kapasitas ideal ${nf.format(cap.warnKg)} Kg (batas toleransi maks. ${nf.format(cap.maxKg)} Kg).\n\nYakin muatan aman digabung dalam 1 Rit?`);
        if (!okOver) return;
    }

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
    let isBongkarOrMandiriSave = (cfg.mode === 'bongkar_masuk' || Boolean(cfg.isBongkarMasuk) || cfg.mode === 'mandiri_pm' || Boolean(cfg.isMandiri));
    let isTrukSave = Boolean(cfg.isTrukModal || isArmadaTrukCBL(cfg.armadaText || (cfg.trips?.[0]?.armada || '')));
    let normSave = isBongkarOrMandiriSave
        ? { sopirId: null, kernekIds: [], antarIds: [], muatSajaIds: kruIds, allIds: kruIds }
        : normalizeCrewRolesMap(kruIds, cfg.kruRoleMap || {}, null, { isTruk: isTrukSave });
    let kruAntarIdsSave = normSave.antarIds;
    let kruMuatSajaIdsSave = normSave.muatSajaIds;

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
    if ((cfg.mode === 'antar' || cfg.mode === 'mutasi' || cfg.mode === 'multidrop') && !isTrukSave && kruAntarIdsSave.length === 0) {
        return alert("Minimal harus ada 1 kru yang ikut mengantar (Sopir atau Kernek)!");
    }

    let btn = document.getElementById('btn-submit-pilih-kru-do');
    let origHtml = btn ? btn.innerHTML : '';
    if (btn) { btn.disabled = true; btn.innerText = 'Menyimpan...'; }

    let nowIso = new Date().toISOString();
    let penentu = activeUser || 'Petugas';
    let headers = getSupaWriteHeaders('minimal');

    try {
        let alasanLuarGudang = null;
        let lockedConflict = null;

        if (cfg.mode === 'multidrop') {
            // Gabung semua trip terpilih menjadi 1 baris trip_pengiriman (1 Rit Fisik, N Titik Drop)
            let primaryTr = cfg.trips[0];
            let extraTrips = cfg.trips.slice(1);
            let mergedManifest = [];
            let mergedKg = 0;
            let allTxIds = [];

            let gpsStart = await getCurrentGpsPosition().catch(() => ({ lat: LAT_GUDANG_CBL, lng: LNG_GUDANG_CBL, isFallback: true }));
            if (typeof validasiGpsBerangkatGudang === 'function') {
                let valStart = await validasiGpsBerangkatGudang(gpsStart, cfg.relasiText || 'Multi-Drop');
                if (!valStart || !valStart.proceed) return;
                alasanLuarGudang = valStart.alasan || null;
            }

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

            let extraMetaMD = {
                cabang: cfg.cabang || primaryTr.cabang || 'PM',
                _tanpa_kru: false
            };
            if (alasanLuarGudang) {
                extraMetaMD._alasan_berangkat_luar_gudang = alasanLuarGudang;
                extraMetaMD._jarak_berangkat_dari_gudang_m = Math.round(hitungHaversineKm(LAT_GUDANG_CBL, LNG_GUDANG_CBL, gpsStart.lat, gpsStart.lng) * 1000);
            }
            mergedManifest = applyKruMetaToManifest(mergedManifest, kruIds, penentu, nowIso, extraMetaMD);

            let patchBody = {
                total_kg: mergedKg,
                sopir_user_id: isTrukSave ? null : (normSave.sopirId || kruAntarIdsSave[0] || kruIds[0] || null),
                kernek_1_user_id: normSave.kernekIds[0] || null,
                kernek_2_user_id: normSave.kernekIds[1] || null,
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

            let resLock = await patchTripBerangkatAman(primaryTr.id, patchBody, false);
            if (resLock.conflict) {
                lockedConflict = resLock;
            } else {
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
            }
        } else {
            // Mode: antar | mutasi | mandiri_pm | edit
            let isDepartMode = (cfg.mode === 'antar' || cfg.mode === 'mutasi');
            let gpsStart = isDepartMode
                ? await getCurrentGpsPosition().catch(() => ({ lat: LAT_GUDANG_CBL, lng: LNG_GUDANG_CBL, isFallback: true }))
                : null;

            if (isDepartMode && gpsStart && typeof validasiGpsBerangkatGudang === 'function') {
                let valStart = await validasiGpsBerangkatGudang(gpsStart, cfg.relasiText || 'Tujuan');
                if (!valStart || !valStart.proceed) return;
                alasanLuarGudang = valStart.alasan || null;
            }

            for (let tr of cfg.trips) {
                let extraMetaPatch = {
                    cabang: getTripMetaInfo(tr).cabang,
                    _tanpa_kru: (kruIds.length === 0)
                };
                if (cfg.isBongkarMasuk || cfg.mode === 'bongkar_masuk') {
                    extraMetaPatch._orang_luar_count = Math.max(0, parseInt(cfg.orangLuarCount || 0, 10) || 0);
                }
                if (alasanLuarGudang && isDepartMode) {
                    extraMetaPatch._alasan_berangkat_luar_gudang = alasanLuarGudang;
                    extraMetaPatch._jarak_berangkat_dari_gudang_m = Math.round(hitungHaversineKm(LAT_GUDANG_CBL, LNG_GUDANG_CBL, gpsStart.lat, gpsStart.lng) * 1000);
                }
                let updatedManifest = applyKruMetaToManifest(
                    parseManifestSafe(tr),
                    kruIds,
                    penentu,
                    nowIso,
                    extraMetaPatch
                );

                let patchBody = {
                    sopir_user_id: isTrukSave ? null : (normSave.sopirId || kruAntarIdsSave[0] || kruIds[0] || null),
                    kernek_1_user_id: normSave.kernekIds[0] || null,
                    kernek_2_user_id: normSave.kernekIds[1] || null,
                    kru_antar_ids: kruAntarIdsSave,
                    kru_muat_saja_ids: kruMuatSajaIdsSave,
                    manifest_items: updatedManifest
                };

                if (isDepartMode) {
                    patchBody.status_trip = 'BERANGKAT';
                    patchBody.waktu_berangkat = nowIso;
                    patchBody.berangkat_oleh = penentu;
                    if (gpsStart) {
                        patchBody.lat_start = gpsStart.lat;
                        patchBody.lng_start = gpsStart.lng;
                    }
                    let resLock = await patchTripBerangkatAman(tr.id, patchBody, false);
                    if (resLock.conflict) {
                        lockedConflict = resLock;
                        break;
                    }
                    continue;
                } else if (cfg.mode === 'mandiri_pm' || cfg.mode === 'bongkar_masuk') {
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

        if (lockedConflict) {
            tutupModalPilihKruDO();
            let jamConf = lockedConflict.waktuBerangkat ? ` pada ${formatJamWibSafe(lockedConflict.waktuBerangkat)} WIB` : '';
            alert(`✅ Order ini sudah dikonfirmasi ${lockedConflict.statusTrip === 'SELESAI' ? 'selesai' : 'berangkat'} oleh ${lockedConflict.berangkatOleh}${jamConf}.\n\nDaftar antrean akan diperbarui otomatis.`);
            await refreshAntreanDriver(true);
            return;
        }

        let onSavedCb = cfg.onSaved;
        let savedMode = cfg.mode;
        let savedRelasi = cfg.relasiText;
        let savedArmada = cfg.armadaText;
        let savedTotalKg = cfg.totalKg;
        let savedTripIds = cfg.tripIds || [];
        let savedPool = Math.round((parseFloat(cfg.totalKg) || 0) * getTarifSharingKruPerKg(cfg.tanggal));
        let savedPerOrg = kruIds.length > 0 ? Math.floor(savedPool / kruIds.length) : 0;

        tutupModalPilihKruDO();

        if (savedMode === 'mandiri_pm') {
            tampilkanModalSelebrasi(savedRelasi, savedPerOrg, 0, false, {
                totalKg: savedTotalKg,
                mode: 'mandiri_pm',
                nKru: kruIds.length
            });
        }

        if (savedMode === 'antar' || savedMode === 'mutasi' || savedMode === 'multidrop') {
            await kirimNotifKonfirmasiBerangkatKeKruDanAdmin({
                tripIds: savedTripIds,
                relasiText: savedRelasi,
                armadaText: savedArmada,
                totalKg: savedTotalKg,
                penentu,
                antarIds: kruAntarIdsSave,
                alasanLuarGudang
            });
        } else if (typeof broadcastRealtimeUpdate === 'function') {
            broadcastRealtimeUpdate({ tipe: 'TRIP_UPDATE', relasi: savedRelasi, status: savedMode, petugas: penentu, timestamp: Date.now() });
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
    let jarakDariGudangKm = !gpsEnd.isFallback
        ? hitungHaversineKm(LAT_GUDANG_CBL, LNG_GUDANG_CBL, gpsEnd.lat, gpsEnd.lng)
        : null;
    let jarakDariGudangM = (jarakDariGudangKm !== null) ? Math.round(jarakDariGudangKm * 1000) : null;
    let catatanValidasiSelesai = [];

    // =========================================================================
    // VALIDASI KETAT #2: WAKTU PENGANTARAN < 3 MENIT (BERLAKU SEMUA ORDER)
    // Percobaan pertama ditahan & beri suggest "Lokasi Pengantaran dekat gudang"
    // atau Batal untuk melanjutkan pengiriman ke lokasi.
    // =========================================================================
    if (g.waktuBerangkat && typeof validasiDurasiSelesaiCBL === 'function') {
        let durasiMs = Date.now() - new Date(g.waktuBerangkat).getTime();
        if (!isNaN(durasiMs) && durasiMs >= 0 && durasiMs < 180000) {
            let warnKey = `${groupKey}_${targetRelasi}`;
            let resDurasi = await validasiDurasiSelesaiCBL(warnKey, durasiMs, targetRelasi);
            if (!resDurasi || !resDurasi.proceed) return;
            if (resDurasi.alasan) catatanValidasiSelesai.push(`Durasi <3 mnt: ${resDurasi.alasan}`);
        }
    }

    // =========================================================================
    // VALIDASI KETAT #1: KONFIRMASI SELESAI DI AREA GUDANG (< 200m)
    // Untuk Mutasi antar gudang/fasilitas, tidak memaksa kunci GPS konsumen
    // =========================================================================
    if (!g.isMutasi && !alreadyHasGps) {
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
        if (jarakDariGudangKm !== null && jarakDariGudangKm < 0.20) {
            bukaModalSelesaiDaruratGps({
                groupKey,
                encodedDropRelasi,
                targetRelasi,
                group: g,
                reasonType: 'near_gudang',
                gpsErrCode: 0,
                isInsecure: false,
                jarakMeter: jarakDariGudangM
            });
            return;
        }
    } else if (!g.isMutasi && jarakDariGudangKm !== null && jarakDariGudangKm < 0.20 && typeof validasiSelesaiDiAreaGudangCBL === 'function') {
        let resGudang = await validasiSelesaiDiAreaGudangCBL(jarakDariGudangM, targetRelasi);
        if (!resGudang || !resGudang.proceed) return;
        if (resGudang.alasan) catatanValidasiSelesai.push(`Di area gudang (${jarakDariGudangM}m): ${resGudang.alasan}`);
    }

    let nowIso = new Date().toISOString();
    let headers = getSupaWriteHeaders('minimal');

    try {
        // Kunci titik koordinat kandang konsumen (non-mutasi) jika belum ada dan GPS valid
        if (!g.isMutasi && !alreadyHasGps && !gpsEnd.isFallback) {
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
                let patchSelesai = {
                    status_trip: 'SELESAI',
                    waktu_selesai: nowIso,
                    selesai_oleh: activeUser || 'Kru',
                    lat_end: gpsEnd.lat,
                    lng_end: gpsEnd.lng,
                    jarak_tempuh_km: totalJarakKm
                };
                if (catatanValidasiSelesai.length > 0) {
                    let mArrS = parseManifestSafe(tr).map((m, idx) => idx === 0
                        ? { ...m, _alasan_selesai_validasi: catatanValidasiSelesai.join(' | ') }
                        : m
                    );
                    patchSelesai.manifest_items = mArrS;
                }
                let resPatch = await fetch(`${SUPA_URL}/rest/v1/trip_pengiriman?id=eq.${tr.id}`, {
                    method: 'PATCH',
                    headers,
                    body: JSON.stringify(patchSelesai)
                });
                if (!resPatch.ok) throw new Error(`Gagal menyelesaikan trip #${tr.id}`);
            }
        }

        if (allFinished) {
            let nKru = Math.max(1, g.kruIds.length);
            let perOrang = Math.floor(g.poolRp / nKru);
            let mutPoinObj = g.isMutasi ? hitungEstimasiPoinMutasiCBL(g.totalKg, nKru, true) : null;
            tampilkanModalSelebrasi(g.relasiText, perOrang, totalJarakKm, true, {
                totalKg: g.totalKg,
                waktuBerangkat: g.waktuBerangkat,
                mode: g.isMutasi ? 'mutasi' : 'gps',
                isMutasi: Boolean(g.isMutasi),
                poinMutasi: mutPoinObj ? mutPoinObj.totalPoin : 0,
                poinBonusRit: mutPoinObj ? mutPoinObj.poinBonusRit : 0,
                poinTonase: mutPoinObj ? mutPoinObj.poinTonase : 0,
                nKru
            });
            if (typeof window.catatInboxLogCBL === 'function') {
                let nfS = new Intl.NumberFormat('id-ID');
                let valNoteS = catatanValidasiSelesai.length > 0 ? ` · Catatan: ${catatanValidasiSelesai.join('; ')}` : '';
                let jamSampai = formatJamWibSafe(nowIso);
                window.catatInboxLogCBL({
                    kategori: 'ARMADA',
                    judul: `Pengantaran Selesai: ${g.armadaText || 'Armada'}`,
                    pesan: `Tujuan: ${g.relasiText || '-'} (${nfS.format(g.totalKg || 0)} Kg) · Sampai ${jamSampai} WIB · Jarak ~${totalJarakKm} Km${valNoteS}`,
                    pengirim: activeUser || 'Kru',
                    relasi: g.relasiText || '',
                    meta: { status: 'SELESAI', armada: g.armadaText, total_kg: g.totalKg || 0, jarak_km: totalJarakKm }
                });
            }
            if (typeof window.kirimPushNotifCBL === 'function') {
                let nfPs = new Intl.NumberFormat('id-ID');
                let valNote = catatanValidasiSelesai.length > 0 ? ` · ⚠️ ${catatanValidasiSelesai.join('; ')}` : '';
                window.kirimPushNotifCBL({
                    targetRoles: ['admin'],
                    excludeUserId: window.activeUserId || null,
                    title: `Pengantaran Selesai: ${g.relasiText}`,
                    body: `${g.armadaText || '-'} (${nfPs.format(g.totalKg || 0)} Kg) · Oleh ${activeUser || 'Kru'} · GPS tercatat${valNote}`,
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
            if (typeof window.catatInboxLogCBL === 'function') {
                let nfD = new Intl.NumberFormat('id-ID');
                let jamDar = formatJamWibSafe(nowIso);
                window.catatInboxLogCBL({
                    kategori: 'ARMADA',
                    judul: `Pengantaran Selesai (Tanpa GPS): ${g.armadaText || 'Armada'}`,
                    pesan: `Tujuan: ${g.relasiText || '-'} (${nfD.format(g.totalKg || 0)} Kg) · Sampai ${jamDar} WIB · Alasan: ${alasan}`,
                    pengirim: activeUser || 'Kru',
                    relasi: g.relasiText || '',
                    meta: { status: 'SELESAI', mode: 'DARURAT', armada: g.armadaText, total_kg: g.totalKg || 0, alasan }
                });
            }
            let nKru = Math.max(1, g.kruIds.length);
            let perOrang = Math.floor(g.poolRp / nKru);
            let mutPoinDar = g.isMutasi ? hitungEstimasiPoinMutasiCBL(g.totalKg, nKru, true) : null;
            tampilkanModalSelebrasi(g.relasiText, perOrang, 0, false, {
                totalKg: g.totalKg,
                waktuBerangkat: g.waktuBerangkat,
                mode: g.isMutasi ? 'mutasi' : 'darurat',
                isMutasi: Boolean(g.isMutasi),
                poinMutasi: mutPoinDar ? mutPoinDar.totalPoin : 0,
                poinBonusRit: mutPoinDar ? mutPoinDar.poinBonusRit : 0,
                poinTonase: mutPoinDar ? mutPoinDar.poinTonase : 0,
                nKru
            });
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

// Pop-up Selebrasi Strava-Style (+Rp Masuk ke Dompet dengan Count-Up & Confetti)
function tampilkanModalSelebrasi(namaRelasi, rupiahKirim, legKm, kembaliKeGudang = true, extraStats = {}) {
    let modal = document.getElementById('driver-celebration-modal');
    if (!modal) return;
    let nf = new Intl.NumberFormat('id-ID');
    let nominalAkhir = Math.max(0, Math.round(Number(rupiahKirim) || 0));
    let jarakNum = Number(legKm) || 0;
    let totalKg = Number(extraStats.totalKg) || 0;
    let mode = extraStats.mode || (kembaliKeGudang ? 'gps' : 'mandiri_pm');

    let elEyebrow = document.getElementById('celeb-eyebrow');
    let elNama = document.getElementById('celeb-nama-peternak');
    let elUang = document.getElementById('celeb-nominal-uang');
    let elKm = document.getElementById('celeb-km-poin');
    let elTarif = document.getElementById('celeb-tarif-label');
    let elStatJarak = document.getElementById('celeb-stat-jarak');
    let elStatDurasi = document.getElementById('celeb-stat-durasi');
    let elStatKg = document.getElementById('celeb-stat-kg');

    let isMutasiCeleb = Boolean(extraStats.isMutasi || mode === 'mutasi');
    let poinMutasiAkhir = isMutasiCeleb ? Math.max(0, Math.round(Number(extraStats.poinMutasi) || 15)) : 0;

    if (elEyebrow) {
        if (isMutasiCeleb) elEyebrow.innerText = 'PENGIRIMAN MUTASI SELESAI';
        else if (mode === 'mandiri_pm') elEyebrow.innerText = 'MUAT MANDIRI SELESAI';
        else if (mode === 'darurat') elEyebrow.innerText = 'PENGANTARAN SELESAI (DARURAT)';
        else elEyebrow.innerText = 'PENGANTARAN SELESAI';
    }
    if (elNama) elNama.innerText = namaRelasi || '-';
    if (elTarif) {
        let nKru = Number(extraStats.nKru) || 0;
        if (isMutasiCeleb) {
            elTarif.innerText = 'Bonus Poin Kinerja Tercatat (3× Poin Rit)';
        } else {
            elTarif.innerText = nKru > 1
                ? `Insentif Masuk Tabungan (Dibagi ${nKru} Kru)`
                : 'Insentif Masuk ke Tabungan Dompet';
        }
    }

    // 1. Jarak PP
    if (elStatJarak) {
        elStatJarak.innerText = jarakNum > 0
            ? `${jarakNum.toLocaleString('id-ID', { maximumFractionDigits: 1 })} Km`
            : (mode === 'mandiri_pm' ? 'Di Gudang' : '-');
    }

    // 2. Durasi Perjalanan
    if (elStatDurasi) {
        let durasiTxt = '-';
        if (extraStats.waktuBerangkat) {
            let tStart = new Date(extraStats.waktuBerangkat).getTime();
            if (!isNaN(tStart)) {
                let menit = Math.max(1, Math.round((Date.now() - tStart) / 60000));
                if (menit >= 60) {
                    let jam = Math.floor(menit / 60);
                    let sisa = menit % 60;
                    durasiTxt = sisa > 0 ? `${jam}j ${sisa}m` : `${jam} jam`;
                } else {
                    durasiTxt = `${menit} mnt`;
                }
            }
        } else if (mode === 'mandiri_pm') {
            durasiTxt = 'Muat PM';
        }
        elStatDurasi.innerText = durasiTxt;
    }

    // 3. Muatan Kg
    if (elStatKg) {
        elStatKg.innerText = totalKg > 0
            ? `${nf.format(Math.round(totalKg))} Kg`
            : '-';
    }

    if (elKm) {
        if (isMutasiCeleb) {
            let pBonus = Number(extraStats.poinBonusRit) || 15;
            let pTon = Number(extraStats.poinTonase) || 0;
            elKm.innerText = `+${pBonus} Poin Bonus Rit Mutasi${pTon > 0 ? ` + ${pTon} Poin Tonase` : ''} otomatis masuk Rapor Kinerja Bulanan`;
        } else if (jarakNum > 0) {
            elKm.innerText = `Rute PP ${jarakNum.toLocaleString('id-ID', { maximumFractionDigits: 1 })} Km tercatat GPS • Saldo otomatis masuk tabungan`;
        } else if (mode === 'darurat') {
            elKm.innerText = 'Diselesaikan via mode darurat • Saldo otomatis masuk tabungan';
        } else {
            elKm.innerText = 'Terima kasih kerja kerasnya • Saldo otomatis masuk tabungan';
        }
    }

    // Replay animasi modal & checkmark spring pop
    let card = document.getElementById('celeb-modal-card');
    let badge = document.getElementById('celeb-badge-wrap');
    if (card) {
        card.classList.remove('cbl-modal-card');
        void card.offsetWidth;
        card.classList.add('cbl-modal-card');
    }
    if (badge) {
        badge.classList.remove('is-popping');
        void badge.offsetWidth;
        badge.classList.add('is-popping');
    }

    modal.classList.remove('hidden');

    // Animasi Count-Up nominal Rp atau Poin Mutasi (Strava-style dopamine)
    if (elUang) {
        if (window._celebCountRaf) cancelAnimationFrame(window._celebCountRaf);
        elUang.style.color = isMutasiCeleb ? '#7c3aed' : '#15803d';
        let targetCount = isMutasiCeleb ? poinMutasiAkhir : nominalAkhir;
        let fmtVal = (v) => isMutasiCeleb ? `+${nf.format(v)} Poin` : `+Rp ${nf.format(v)}`;
        if (targetCount <= 0) {
            elUang.innerText = fmtVal(0);
        } else {
            let durationMs = 680;
            let startTime = performance.now();
            const stepCount = (now) => {
                let progress = Math.min(1, (now - startTime) / durationMs);
                let eased = 1 - Math.pow(1 - progress, 3);
                let val = Math.round(targetCount * eased);
                elUang.innerText = fmtVal(val);
                if (progress < 1) {
                    window._celebCountRaf = requestAnimationFrame(stepCount);
                } else {
                    elUang.innerText = fmtVal(targetCount);
                }
            };
            elUang.innerText = fmtVal(0);
            window._celebCountRaf = requestAnimationFrame(stepCount);
        }
    }

    // Subtle Haptic feedback di HP Android
    try {
        if (navigator.vibrate) navigator.vibrate([16, 45, 24]);
    } catch (e) { }

    // Tasteful CBL-palette Confetti Burst (aman bila offline / reduced-motion)
    try {
        let reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        if (!reduceMotion && typeof window.confetti === 'function') {
            const cblColors = ['#15803d', '#22c55e', '#8AA624', '#eab308', '#ffffff'];
            window.confetti({
                particleCount: 55,
                spread: 68,
                startVelocity: 34,
                origin: { y: 0.58 },
                colors: cblColors,
                zIndex: 10050
            });
            setTimeout(() => {
                if (typeof window.confetti === 'function') {
                    window.confetti({
                        particleCount: 28,
                        angle: 60,
                        spread: 50,
                        origin: { x: 0.15, y: 0.65 },
                        colors: cblColors,
                        zIndex: 10050
                    });
                    window.confetti({
                        particleCount: 28,
                        angle: 120,
                        spread: 50,
                        origin: { x: 0.85, y: 0.65 },
                        colors: cblColors,
                        zIndex: 10050
                    });
                }
            }, 180);
        }
    } catch (e) { }

    try {
        let audio = new Audio('notif.wav');
        audio.play().catch(() => { });
    } catch (e) { }
}

function tutupModalSelebrasi() {
    if (window._celebCountRaf) {
        cancelAnimationFrame(window._celebCountRaf);
        window._celebCountRaf = null;
    }
    document.getElementById('driver-celebration-modal')?.classList.add('hidden');
}

