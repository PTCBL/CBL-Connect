                const APP_VERSION = "v6.5";
                let isAuditUrl = window.location.search.includes('audit_');
                let savedAppVer = localStorage.getItem('cbl_app_version');

                if (!savedAppVer) {
                    // Kunjungan pertama di browser/perangkat ini
                    localStorage.setItem('cbl_app_version', APP_VERSION);
                } else if (savedAppVer !== APP_VERSION) {
                    localStorage.setItem('cbl_app_version', APP_VERSION);
                    if ('caches' in window) {
                        caches.keys().then(names => { for (let name of names) caches.delete(name); });
                    }
                    // Hanya alert & reload jika BUKAN sedang membuka link audit publik
                    if (!isAuditUrl) {
                        alert("Aplikasi diperbarui ke versi terbaru! Silakan Login kembali.");
                        window.location.reload(true);
                    }
                }


                const NOMOR_WA_ADMIN = "6282143601114";
                const SUPA_URL = 'https://hwpbkdmaeqovhxttkrmj.supabase.co';
                const SUPA_ANON_KEY = 'sb_publishable_JAhHcT-Z-SZfLa3p9m3qvQ_WFAOew5A';

                // ==========================================
                // MESIN PENARIK DATA TANPA BATAS (BYPASS 1000 LIMIT)
                // ==========================================
                async function fetchSupabaseAll(url) {
                    let allData = [];
                    let offset = 0;
                    const limit = 1000;
                    let keepFetching = true;

                    while (keepFetching) {
                        let separator = url.includes('?') ? '&' : '?';
                        let res = await fetch(`${url}${separator}offset=${offset}&limit=${limit}`, {
                            headers: { 'apikey': SUPA_ANON_KEY, 'Authorization': `Bearer ${SUPA_ANON_KEY}` }
                        });
                        if (!res.ok) {
                            let err = await res.json();
                            throw new Error(err.message || "Gagal fetch data");
                        }
                        let data = await res.json();
                        allData = allData.concat(data);

                        // Kalau data yang ditarik kurang dari 1000, artinya sudah habis
                        if (data.length < limit) keepFetching = false;
                        else offset += limit;
                    }
                    return allData;
                }

                const KATG_MASUK = ["Bayar Pakan", "Bayar Tunai", "Dll"];
                const KATG_KELUAR = [
                    // Operasional Armada & Kendaraan
                    "BBM / Solar",
                    "Tambal Ban / Isi Angin",
                    "Servis Rutin / Ganti Oli",
                    "Perbaikan & Sparepart Kendaraan",
                    "Cuci Armada",
                    "Perawatan Kendaraan",
                    "OPR Ekspedisi Pakan",
                    // Operasional Gudang, Kandang & Kantor
                    "Bongkar Muat",
                    "Upah Giling",
                    "OPR Kandang",
                    "Listrik, Air & Internet",
                    "Perlengkapan & Kebersihan",
                    "Konsumsi & Dapur",
                    // Transaksi Kas / Non-Operasional
                    "Bayar Hutang Pakan",
                    "Tarik Deposit",
                    "Kasbon",
                    "Kembalian",
                    "Lainnya"
                ];
                const KATG_ARMADA_LIST = [
                    "BBM / Solar",
                    "Tambal Ban / Isi Angin",
                    "Servis Rutin / Ganti Oli",
                    "Perbaikan & Sparepart Kendaraan",
                    "Cuci Armada",
                    "Perawatan Kendaraan",
                    "OPR Ekspedisi Pakan"
                ];
                const ALIAS_MAP = { "Mako S-20": "S20", "Ransum Laktasi": "RL", "Ransum Darbun": "RD", "Mako A-20": "A20", "Mako SP-15": "SP15", "Meal Mix": "MM", "Rapen Kedelai": "RK", "Pongkol Singkong": "PS", "Silase Edamame": "SE", "Bio Smart": "BS", "Mix Calf": "MC", "YD": "YD", "Rapen Kacang Hijau": "RKH", "KFZS": "KFZS", "Silase Jagung": "SJ", "Hay Kangkung": "HK" };

                const ICON_CLOUD = `<span class="material-symbols-outlined" style="font-size:18px; vertical-align:middle; color:#FEA405;" title="Data Lokal (Belum Tersinkron)">cloud</span>`;
                const ICON_SYNCING = `<span class="material-symbols-outlined icon-spin" style="font-size:16px; vertical-align:middle; color:#FEA405;" title="Menyinkronkan...">sync</span>`;
                const ICON_SYNCED = `<span class="material-symbols-outlined" style="font-size:18px; vertical-align:middle; color:#8AA624;" title="Sinkronisasi Selesai">cloud_done</span>`;

                let currentLoggedPin = localStorage.getItem('cbl_user_pin') || "";
                window.currentLoggedPin = currentLoggedPin;
                const RESTRICTED_PINS = ["0000", "8888"];

                let activeUser = "", currentItems = [], activeKeyboardIndex = null, keranjangLaporan = [];
                let fileBase64_Global = "", fileMime_Global = "", fileBase64_SJ = "", fileMime_SJ = "", fileBase64_Truk = "", fileMime_Truk = "", reusedUrlSJ = "";
                window._orangLuarBongkarCount = 0;
                window._scanCacheTruk = null;
                let globalRelasi = [], rawMasterGlobal = [], rawCashflowGlobal = [];
                let currentBulan = "", currentTahun = "", globalDataBulan = {}, cacheDataGlobal = null;
                let dataPiutangLokal = {}, itemInvoiceTerpilih = [], namaKonsumenAktif = "";
                let queueUploadPWA = [], isProsesUploadPWA = false, globalLossGainData = [];
                let chMix, chDonut, chDaily, chGudang, chOpr, chartKonsumen;

                // Simpan Device ID permanen di HP agar konsisten
                window.myDeviceId = localStorage.getItem('cbl_device_id') || ('dev_' + Math.random().toString(36).substring(2, 11));
                localStorage.setItem('cbl_device_id', window.myDeviceId);
                Chart.register(ChartDataLabels);

                // ==========================================
                // MESIN MENU STOK V5 & KARTU STOK
                // ==========================================
                let globalDataStok = [];
                let globalPakanListStok = [];
                // State cacheLapKapling dikelola di lap_kapling_logic.js

                function tarikDataStokPWA() {
                    cacheLapKapling = null;
                    cacheLapKaplingKey = "";
                    document.getElementById('stok-loader').classList.remove('hidden');
                    document.getElementById('list-radar-pakan').innerHTML = "";
                    document.getElementById('list-peta-blok').innerHTML = "";
                    document.getElementById('list-kapling').innerHTML = "";

                    if (!navigator.onLine) {
                        document.getElementById('stok-loader').classList.add('hidden');
                        alert("Wajib online untuk melihat stok terkini!");
                        return;
                    }

                    // Set Tanggal Default PO (15 Hari ke belakang) saat pertama kali buka
                    let endPO = new Date();
                    let startPO = new Date(); startPO.setDate(endPO.getDate() - 15);
                    document.getElementById('po_end').valueAsDate = endPO;
                    document.getElementById('po_start').valueAsDate = startPO;

                    // 🚀 TEMBAK HANYA STOK BATCH & MASTER PAKAN
                    Promise.all([
                        fetch(`${SUPA_URL}/rest/v1/stok_batch?qty_sisa=gt.0&select=*`, { headers: { 'apikey': SUPA_ANON_KEY, 'Authorization': `Bearer ${SUPA_ANON_KEY}` } }).then(r => r.json()),
                        fetch(`${SUPA_URL}/rest/v1/master_pakan?select=jenis_pakan,min_stok,singkatan_pakan`, { headers: { 'apikey': SUPA_ANON_KEY, 'Authorization': `Bearer ${SUPA_ANON_KEY}` } }).then(r => r.json())
                    ])
                        .then(([stokData, masterPakan]) => {
                            document.getElementById('stok-loader').classList.add('hidden');

                            window.minStokDict = {};
                            if (Array.isArray(masterPakan)) {
                                masterPakan.forEach(m => window.minStokDict[m.jenis_pakan] = m.min_stok || 500);
                                if (typeof syncMasterPakanSingkatanMap === 'function') {
                                    syncMasterPakanSingkatanMap(masterPakan);
                                }
                            }

                            globalDataStok = stokData.map(s => ({
                                gudang: s.cabang,
                                blok: s.blok || 'Tanpa Blok',
                                pakan: s.pakan,
                                qty: s.qty_sisa,
                                tglMasuk: s.tanggal_masuk,
                                batchId: s.id
                            }));

                            // 🔥 FIX: Isi Dropdown Filter secara langsung (Inline)
                            globalPakanListStok = [...new Set(globalDataStok.map(s => s.pakan))].sort();
                            let blokList = [...new Set(globalDataStok.map(s => s.blok))].sort();
                            let selBlok = document.getElementById('filter-blok');
                            selBlok.innerHTML = '<option value="ALL">Semua Blok</option>';
                            blokList.forEach(b => selBlok.innerHTML += `<option value="${b}">${b}</option>`);

                            renderListStokV5();

                            // Auto-run tarik PO agar tidak blank saat baru buka
                            tarikDataPO();
                        }).catch(e => {
                            document.getElementById('stok-loader').classList.add('hidden');
                            alert("Error jaringan: " + e.message);
                        });
                }

                function renderListStokV5() {
                    let rawPakan = document.getElementById('filter-pakan').value.trim();
                    let valPakan = rawPakan === "" ? "ALL" : rawPakan;
                    let valBlok = document.getElementById('filter-blok').value;
                    let gdg = document.querySelector('input[name="stok_gudang"]:checked').value;

                    let filteredStok = globalDataStok.filter(s => {
                        let matchGudang = (gdg === "ALL" || s.gudang === gdg);
                        let matchPakan = (valPakan === "ALL" || s.pakan === valPakan);
                        let matchBlok = (valBlok === "ALL" || s.blok === valBlok);
                        return matchGudang && matchPakan && matchBlok;
                    });

                    let groupedPakan = {}; let groupedBlok = {};
                    filteredStok.forEach(s => {
                        if (!groupedPakan[s.pakan]) groupedPakan[s.pakan] = { total: 0, batches: [] };
                        groupedPakan[s.pakan].total += s.qty;
                        groupedPakan[s.pakan].batches.push(s);

                        if (!groupedBlok[s.blok]) groupedBlok[s.blok] = { totalKg: 0, rincian: [] };
                        groupedBlok[s.blok].totalKg += s.qty;
                        groupedBlok[s.blok].rincian.push(s);
                    });

                    let htmlPakan = ""; let htmlAlarm = "";
                    let nf = new Intl.NumberFormat('id-ID');

                    // 🔥 LOGIKA ALARM PINTAR (Cek Per Gudang, Diringkas Per Pakan)
                    let stockPerGudangPakan = {};
                    globalDataStok.forEach(s => {
                        if (valPakan !== "ALL" && s.pakan !== valPakan) return;
                        let key = s.gudang + "_" + s.pakan;
                        if (!stockPerGudangPakan[key]) stockPerGudangPakan[key] = { gudang: s.gudang, pakan: s.pakan, total: 0 };
                        stockPerGudangPakan[key].total += s.qty;
                    });

                    let alarmGroups = {};
                    for (let k in stockPerGudangPakan) {
                        let d = stockPerGudangPakan[k];
                        if (gdg !== "ALL" && d.gudang !== gdg) continue;
                        let minAman = window.minStokDict ? (window.minStokDict[d.pakan] || 500) : 500;

                        if (d.total <= minAman) {
                            if (!alarmGroups[d.pakan]) alarmGroups[d.pakan] = { min: minAman, locs: [] };
                            alarmGroups[d.pakan].locs.push(`<b>${d.gudang}</b> (${nf.format(d.total)} Kg)`);
                        }
                    }

                    for (let p in alarmGroups) {
                        let info = alarmGroups[p];
                        htmlAlarm += `
                <div style="background:#ffebee; color:#c62828; padding:8px 12px; border-radius:6px; font-size:11px; margin-bottom:8px; display:flex; justify-content:space-between; align-items:center; border: 1px solid #ffcdd2;">
                    <div style="display:flex; align-items:center; gap:6px;">
                        <span class="material-symbols-outlined" style="font-size:16px; font-weight:bold;">warning</span>
                        <span>KRITIS: <b style="font-size:12px;">${p}</b> &nbsp;|&nbsp; ${info.locs.join(' <span style="color:#ef9a9a;">-</span> ')}</span>
                    </div>
                    <span style="font-size:9px; color:#e57373;">Batas: ${nf.format(info.min)} Kg</span>
                </div>`;
                    }

                    for (let pakan in groupedPakan) {
                        let d = groupedPakan[pakan];
                        let minAmanGlobal = window.minStokDict ? (window.minStokDict[pakan] || 500) : 500;
                        let isKritis = d.total <= minAmanGlobal;
                        let colorMain = isKritis ? "#c62828" : "#8AA624";
                        let badgeKetersediaan = isKritis ?
                            `<span style="font-size:9px; background:#ffebee; color:#c62828; padding:2px 6px; border-radius:4px; font-weight:bold;"><span class="material-symbols-outlined" style="font-size:10px; vertical-align:middle;">warning</span> KRITIS</span>` :
                            `<span style="font-size:9px; background:#e8f0d8; color:#8AA624; padding:2px 6px; border-radius:4px; font-weight:bold;">AMAN</span>`;

                        let rincianHtml = `<div style="overflow-x:auto;">
                  <table style="width:100%; font-size:10px; margin-top:5px; border-collapse:collapse; white-space:nowrap;">
                  <tr style="background:#f5f5f5; color:#555; text-align:left;">
                      <th style="padding:6px 4px; border-bottom:1px solid #ddd;">Gdg</th>
                      <th style="padding:6px 4px; border-bottom:1px solid #ddd;">Blok</th>
                      <th style="padding:6px 4px; border-bottom:1px solid #ddd;">Tgl Masuk</th>
                      <th style="padding:6px 4px; border-bottom:1px solid #ddd; text-align:right;">Sisa (Kg)</th>
                      <th style="padding:6px 4px; border-bottom:1px solid #ddd; text-align:center;">Aksi</th>
                  </tr>`;

                        d.batches.sort((a, b) => new Date(a.tglMasuk) - new Date(b.tglMasuk));
                        d.batches.forEach((b) => {
                            let tglArr = b.tglMasuk.split('-');
                            let tglStr = tglArr.length === 3 ? `${tglArr[2]}/${tglArr[1]}/${tglArr[0].substring(2)}` : b.tglMasuk;

                            rincianHtml += `<tr style="border-bottom:1px solid #eee;">
                      <td style="padding:6px 4px; color:#8AA624; font-weight:bold;">${b.gudang}</td>
                      <td style="padding:6px 4px; font-weight:bold; color:#555;">${b.blok}</td>
                      <td style="padding:6px 4px;">${tglStr}</td>
                      <td style="padding:6px 4px; text-align:right; font-weight:bold; font-size:11px;">${nf.format(b.qty)}</td>
                      <td style="padding:6px 4px; text-align:center;">
                          <div style="background:#e3f2fd; color:#1565c0; padding:4px 8px; border-radius:20px; border:1px solid #bbdefb; cursor:pointer; display:inline-flex; align-items:center; gap:3px;" onclick="cekKartuStok('${b.pakan}', '${b.blok}', '${b.gudang}', '${b.batchId}')">
                              <span class="material-symbols-outlined" style="font-size:12px;">history</span>
                              <span style="font-size:9px; font-weight:bold;">Riwayat</span>
                          </div>
                      </td>
                  </tr>`;
                        });
                        rincianHtml += `</table></div>`;

                        let safeId = pakan.replace(/[\s\W]/g, '');
                        htmlPakan += `
              <div class="rekap-card" style="border-left: 4px solid ${colorMain}; padding: 12px; margin-bottom:12px;">
                  <div style="display:flex; justify-content:space-between; align-items:center; cursor: pointer;" onclick="document.getElementById('stok_det_${safeId}').classList.toggle('hidden')">
                      <div>
                          <strong style="font-size:15px; color:#333; display:block; margin-bottom:4px;">${pakan}</strong> 
                          ${badgeKetersediaan}
                      </div>
                      <div style="text-align:right;">
                          <div style="font-size:18px; font-weight:bold; color:${colorMain};">${nf.format(d.total)} <span style="font-size:10px; color:#888; font-weight:normal;">Kg</span></div>
                          <div style="font-size:10px; color:#888; margin-top:2px;">${d.batches.length} Batch Tersedia ▾</div>
                      </div>
                  </div>
                  <div id="stok_det_${safeId}" class="hidden" style="margin-top:12px; border-top:1px dashed #DBE4C9; padding-top:10px;">
                      ${rincianHtml}
                  </div>
              </div>`;
                    }

                    document.getElementById('alarm-kritis-container').innerHTML = htmlAlarm;
                    document.getElementById('list-radar-pakan').innerHTML = htmlPakan || "<div style='text-align:center; font-size:12px; color:#888; padding:20px;'>Pakan tidak ditemukan.</div>";

                    let htmlBlok = "";
                    let sortedBlok = Object.keys(groupedBlok).sort();
                    sortedBlok.forEach((blok, idx) => {
                        let d = groupedBlok[blok];
                        let pakanInBlok = {};
                        d.rincian.forEach(r => {
                            if (!pakanInBlok[r.pakan]) { pakanInBlok[r.pakan] = { gudang: r.gudang, totalQty: 0, countBatch: 0 }; }
                            pakanInBlok[r.pakan].totalQty += r.qty; pakanInBlok[r.pakan].countBatch += 1;
                        });
                        let rincianBlokHtml = "";
                        for (let p in pakanInBlok) {
                            let pData = pakanInBlok[p];
                            rincianBlokHtml += `
                  <div style="display:flex; justify-content:space-between; align-items:center; font-size:11px; color:#555; margin-bottom:8px; padding-bottom:8px; border-bottom:1px solid #eee;">
                      <div><span><b style="color:#333; font-size:12px;">${p}</b> <span style="font-size:9px; color:#8AA624; font-weight:bold;">(${pData.gudang})</span></span><br><small style="color:#888; font-size:9px;">Digabungkan dari ${pData.countBatch} Batch</small></div>
                      <div style="display:flex; align-items:center; gap:10px;">
                          <span style="font-weight:bold; color:#e65100; font-size:12px;">${nf.format(pData.totalQty)} Kg</span>
                          <div style="background:#e8f5e9; color:#2e7d32; padding:4px 8px; border-radius:20px; border:1px solid #c8e6c9; cursor:pointer; display:inline-flex; align-items:center; gap:3px;" onclick="cekKartuStokBlok('${p}', '${blok}', '${pData.gudang}')">
                              <span class="material-symbols-outlined" style="font-size:12px;">analytics</span><span style="font-size:9px; font-weight:bold;">Riwayat Blok</span>
                          </div>
                      </div>
                  </div>`;
                        }
                        htmlBlok += `
              <div class="rekap-card" style="border-left: 4px solid #FEA405; padding: 0; overflow: hidden; margin-bottom: 12px;">
                  <div style="background:#fff3e0; padding:12px; cursor: pointer; display:flex; justify-content:space-between; align-items:center;" onclick="document.getElementById('blok_det_${idx}').classList.toggle('hidden')">
                      <div><strong style="font-size:14px; color:#e65100;">${blok}</strong><div style="font-size:10px; color:#888;">Menampung ${Object.keys(pakanInBlok).length} Jenis Pakan ▾</div></div>
                      <div style="text-align:right;"><div style="font-size:14px; font-weight:bold; color:#e65100;">Total: ${nf.format(d.totalKg)} <span style="font-size:10px;">Kg</span></div></div>
                  </div>
                  <div id="blok_det_${idx}" class="hidden" style="padding:12px; background:#fff;">${rincianBlokHtml}</div>
              </div>`;
                    });
                    document.getElementById('list-peta-blok').innerHTML = htmlBlok || "<div style='text-align:center; font-size:12px; color:#888;'>Blok kosong.</div>";

                    renderLapKapling();
                }

                // ============================================
                // MESIN PERAMAL PO BARU (DENGAN TANGGAL DINAMIS)
                // ============================================
                function tarikDataPO() {
                    let start = document.getElementById('po_start').value;
                    let end = document.getElementById('po_end').value;

                    if (!start || !end) return alert("Pilih tanggal awal dan akhir!");
                    if (start > end) return alert("Tanggal akhir tidak boleh lebih kecil dari awal!");

                    let container = document.getElementById('list-po-container');
                    let loader = document.getElementById('po-loader');

                    container.innerHTML = "";
                    loader.classList.remove('hidden');

                    fetch(`${SUPA_URL}/rest/v1/rpc/get_estimasi_po`, {
                        method: 'POST',
                        headers: {
                            'apikey': SUPA_ANON_KEY,
                            'Authorization': `Bearer ${SUPA_ANON_KEY}`,
                            'Content-Type': 'application/json'
                        },
                        body: JSON.stringify({ tgl_awal: start, tgl_akhir: end })
                    })
                        .then(r => r.json())
                        .then(data => {
                            loader.classList.add('hidden');

                            if (data.error) throw new Error(data.message);
                            if (!Array.isArray(data) || data.length === 0) {
                                container.innerHTML = "<div style='text-align:center; padding:20px; font-size:12px; color:#888;'>Tidak ada aktivitas di periode ini.</div>";
                                return;
                            }

                            let gdg = document.querySelector('input[name="stok_gudang"]:checked').value;
                            let nf = new Intl.NumberFormat('id-ID');

                            let filteredData = data.filter(d => gdg === "ALL" || d.cabang === gdg);

                            if (filteredData.length === 0) {
                                container.innerHTML = "<div style='text-align:center; padding:20px; font-size:12px; color:#888;'>Tidak ada data PO untuk gudang ini.</div>";
                                return;
                            }

                            // 1. SORTING: Kelompokkan Gudang dulu, baru urutkan Saran Order terbesar
                            filteredData.sort((a, b) => {
                                if (a.cabang !== b.cabang) return a.cabang.localeCompare(b.cabang);
                                return b.saran_po_kg - a.saran_po_kg;
                            });

                            // 2. RENDER TABEL HEADER DENGAN KOLOM STOK BUFFER BARU
                            let html = `
                <div style="overflow-x:auto; margin-top:10px; box-shadow:0 4px 6px rgba(0,0,0,0.1);">
                    <table style="width:100%; font-size:12px; border-collapse:collapse; white-space:nowrap; border: 1px solid #999;">
                        <thead>
                            <tr style="background:#1a5c40; color:#ffffff; text-align:center;">
                                <th style="padding:12px 8px; border:1px solid #999;">Gudang</th>
                                <th style="padding:12px 8px; border:1px solid #999;">Jenis Pakan</th>
                                <th style="padding:12px 8px; border:1px solid #999;">Penjualan</th>
                                <th style="padding:12px 8px; border:1px solid #999;">Pemakaian</th>
                                <th style="padding:12px 8px; border:1px solid #999;">Giling</th>
                                <th style="padding:12px 8px; border:1px solid #999;">Mutasi</th>
                                <th style="padding:12px 8px; border:1px solid #999;">Total Keb.</th>
                                <th style="padding:12px 8px; border:1px solid #999;">Sisa Stok</th>
                                <th style="padding:12px 8px; border:1px solid #999; background:#FEA405; color:#fff;">Stok Buffer</th>
                                <th style="padding:12px 8px; border:1px solid #999;">Est. Ketahanan</th>
                                <th style="padding:12px 8px; border:1px solid #999;">Saran Order</th>
                            </tr>
                        </thead>
                        <tbody>`;

                            let adaDataValid = false;
                            let currentGudang = ""; // Tracker untuk pemisah Gudang

                            filteredData.forEach(p => {
                                // Abaikan jika tidak butuh PO dan tidak ada pergerakan
                                if (p.saran_po_kg <= 0 && p.stok_terkini <= 0 && p.total_kebutuhan_periode === 0) return;
                                adaDataValid = true;

                                let isKritis = p.saran_po_kg > 0;
                                let ketahananText = p.sisa_hari_aman === 999 ? '> 30 Hari' : `${p.sisa_hari_aman} Hari`;

                                // Highlight merah hanya untuk teks ketahanan yang menipis
                                let warnHari = (p.sisa_hari_aman <= 3 && isKritis) ? "color:#c62828; font-weight:bold;" : "color:#000;";

                                // Tarik standar Buffer Stok dari memori radar
                                let bufferStok = window.minStokDict ? (window.minStokDict[p.pakan] || 500) : 500;

                                // LOGIKA PEMISAH (SPACER) ANTAR GUDANG
                                let trStyle = "background:#fff; color:#000; border-bottom:1px solid #999;";
                                let tdGudangStyle = "padding:10px 8px; border:1px solid #999; text-align:center; font-weight:bold; color:#1a5c40;";

                                if (currentGudang !== "" && currentGudang !== p.cabang) {
                                    // Tambahkan baris kosong estetik sebagai spasi (colspan 11 karena ada kolom baru)
                                    html += `<tr style="background:#f4f7f0; border:none; height:15px;"><td colspan="11" style="border:none;"></td></tr>`;
                                    // Beri border atas tebal untuk gudang baru
                                    trStyle += " border-top: 3px solid #1a5c40;";
                                    tdGudangStyle += " background:#e8f0d8;"; // Warnai sel Gudang pertama
                                } else if (currentGudang === "") {
                                    trStyle += " border-top: 3px solid #1a5c40;";
                                    tdGudangStyle += " background:#e8f0d8;";
                                }

                                currentGudang = p.cabang;

                                html += `<tr style="${trStyle}">
                        <td style="${tdGudangStyle}">${p.cabang}</td>
                        <td style="padding:10px 8px; border:1px solid #999; text-align:left; font-weight:bold;">${p.pakan}</td>
                        <td style="padding:10px 8px; border:1px solid #999; text-align:right;">${nf.format(p.est_penjualan)}</td>
                        <td style="padding:10px 8px; border:1px solid #999; text-align:right;">${nf.format(p.est_pemakaian)}</td>
                        <td style="padding:10px 8px; border:1px solid #999; text-align:right;">${nf.format(p.est_giling)}</td>
                        <td style="padding:10px 8px; border:1px solid #999; text-align:right;">${nf.format(p.est_mutasi)}</td>
                        <td style="padding:10px 8px; border:1px solid #999; text-align:right; font-weight:bold; color:#c62828;">${nf.format(p.total_kebutuhan_periode)}</td>
                        <td style="padding:10px 8px; border:1px solid #999; text-align:right; font-weight:bold; color:#15803d;">${nf.format(p.stok_terkini)}</td>
                        <td style="padding:10px 8px; border:1px solid #999; text-align:right; font-weight:bold; color:#FEA405;">${nf.format(bufferStok)}</td>
                        <td style="padding:10px 8px; border:1px solid #999; text-align:center; ${warnHari}">${ketahananText}</td>
                        <td style="padding:10px 8px; border:1px solid #999; text-align:right; font-weight:bold; font-size:14px; background:#e8f0d8; color:#1a5c40;">${nf.format(p.saran_po_kg)}</td>
                    </tr>`;
                            });

                            html += `</tbody></table></div>`;

                            if (!adaDataValid) {
                                html = "<div style='text-align:center; color:#888; font-size:12px; padding:20px; background:#fff; border:1px solid #ddd; border-radius:8px;'>Semua pakan aman, tidak ada saran PO untuk gudang ini.</div>";
                            }

                            container.innerHTML = html;

                        }).catch(e => {
                            loader.classList.add('hidden');
                            alert("Error menarik estimasi PO: " + e.message);
                        });
                }

                function escapeRegExp(string) {
                    return string ? string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') : '';
                }

                function tampilkanSaranPakan(inputElement) {
                    let val = inputElement.value;
                    let listContainer = document.getElementById('saran-pakan-stok');
                    let clearBtn = document.getElementById('clear-pakan');

                    if (val) clearBtn.classList.remove('hidden');
                    else clearBtn.classList.add('hidden');

                    listContainer.innerHTML = "";
                    listContainer.classList.add('hidden');

                    if (!val) {
                        renderListStokV5();
                        return;
                    }

                    let matches = globalPakanListStok.filter(p => p.toLowerCase().includes(val.toLowerCase()));

                    if (matches.length > 0) {
                        listContainer.classList.remove('hidden');
                        matches.forEach(match => {
                            let div = document.createElement("div");
                            div.className = "autocomplete-item";
                            let regex = new RegExp(`(${escapeRegExp(val)})`, "gi");
                            div.innerHTML = match.replace(regex, "<strong>$1</strong>");
                            div.addEventListener("click", function () {
                                inputElement.value = match;
                                listContainer.innerHTML = "";
                                listContainer.classList.add('hidden');
                                clearBtn.classList.remove('hidden');
                                renderListStokV5();
                            });
                            listContainer.appendChild(div);
                        });
                    } else {
                        renderListStokV5();
                    }
                }

                function resetFilterPakan() {
                    document.getElementById('filter-pakan').value = "";
                    document.getElementById('clear-pakan').classList.add('hidden');
                    document.getElementById('saran-pakan-stok').classList.add('hidden');
                    renderListStokV5();
                }

                // Logika formatNamaBlok(), renderLapKapling(), & cetakLaporanKaplingPDF() dikelola di modul lap_kapling_logic.js

                function switchTabStok(tab) {
                    document.querySelectorAll('#stok-content-area .tab-btn').forEach(b => b.classList.remove('active'));
                    document.querySelectorAll('.stok-view').forEach(v => v.classList.add('hidden'));
                    document.getElementById('tab-stok-' + tab).classList.add('active');
                    document.getElementById('view-stok-' + tab).classList.remove('hidden');
                    if (tab === 'laporan') {
                        renderLapKapling();
                    }
                }

                // ==========================================
                // SISTEM PAGINATION (HALAMAN) ALA SUPABASE
                // ==========================================
                let ksCurrentPage = 1;
                let ksTotalPages = 1;
                let ksTotalRecords = 0;
                let ksCurrentFetchUrl = "";
                let ksIsLoading = false;

                function gantiHalamanRiwayat(delta) {
                    let targetPage = ksCurrentPage + delta;
                    if (targetPage < 1 || targetPage > ksTotalPages) return;
                    ksCurrentPage = targetPage;
                    muatHalamanRiwayat();
                }

                function lompatHalamanRiwayat() {
                    let inputPage = parseInt(document.getElementById('ks-page-input').value);
                    if (isNaN(inputPage) || inputPage < 1) inputPage = 1;
                    if (inputPage > ksTotalPages) inputPage = ksTotalPages;
                    document.getElementById('ks-page-input').value = inputPage;
                    ksCurrentPage = inputPage;
                    muatHalamanRiwayat();
                }

                function muatHalamanRiwayat() {
                    if (ksIsLoading) return;
                    ksIsLoading = true;

                    document.getElementById('ks-tbody').innerHTML = "";
                    document.getElementById('ks-loader').classList.remove('hidden');
                    document.getElementById('ks-pagination').style.display = 'none';

                    let offset = (ksCurrentPage - 1) * 100;

                    // 🚀 TEMBAK SERVER + MINTA JUMLAH TOTAL BARIS (Prefer: count=exact)
                    fetch(`${ksCurrentFetchUrl}&limit=100&offset=${offset}`, {
                        headers: {
                            'apikey': SUPA_ANON_KEY,
                            'Authorization': `Bearer ${SUPA_ANON_KEY}`,
                            'Prefer': 'count=exact'
                        }
                    })
                        .then(async r => {
                            // Ambil rahasia total records dari Header balasan Supabase
                            let rangeHeader = r.headers.get('Content-Range');
                            if (rangeHeader) {
                                ksTotalRecords = parseInt(rangeHeader.split('/')[1]);
                                ksTotalPages = Math.ceil(ksTotalRecords / 100) || 1;
                            }
                            let data = await r.json();
                            return data;
                        })
                        .then(res => {
                            ksIsLoading = false;
                            document.getElementById('ks-loader').classList.add('hidden');
                            document.getElementById('ks-pagination').style.display = 'flex';

                            // Update Angka di UI Pagination
                            document.getElementById('ks-page-input').value = ksCurrentPage;
                            document.getElementById('ks-total-pages').innerText = `of ${ksTotalPages}`;
                            document.getElementById('ks-total-records').innerText = `${ksTotalRecords} records`;

                            document.getElementById('ks-btn-prev').disabled = (ksCurrentPage === 1);
                            document.getElementById('ks-btn-next').disabled = (ksCurrentPage === ksTotalPages);

                            let tbody = document.getElementById('ks-tbody');
                            let nf = new Intl.NumberFormat('id-ID');

                            if (res.length === 0) {
                                tbody.innerHTML = "<tr><td colspan='5' style='text-align:center; padding:20px; color:#888;'>Tidak ada riwayat transaksi.</td></tr>";
                                document.getElementById('ks-pagination').style.display = 'none';
                                return;
                            }

                            let html = "";
                            res.forEach(d => {
                                let strIn = d.masuk_kg > 0 ? `+${nf.format(d.masuk_kg)}` : "-";
                                let strOut = d.keluar_kg > 0 ? `-${nf.format(d.keluar_kg)}` : "-";
                                let tglArr = d.tanggal ? d.tanggal.split('-') : [];
                                let tglFmt = tglArr.length === 3 ? `${tglArr[2]}/${tglArr[1]}/${tglArr[0].substring(2)}` : d.tanggal;

                                let saldoVal = 0;
                                if (ksCurrentFetchUrl.includes('batch_id=')) saldoVal = d.saldo_batch;
                                else if (ksCurrentFetchUrl.includes('blok=eq.')) saldoVal = d.saldo_blok;
                                else saldoVal = d.saldo_global;

                                html += `
                    <tr style="border-bottom:1px solid #eee; background:#fff;">
                        <td style="padding:8px 5px;">${tglFmt}</td>
                        <td style="padding:8px 5px;"><strong style="color:#555;">${d.status}</strong><br><span style="color:#888; font-size:9px;">${d.keterangan || '-'}</span></td>
                        <td style="padding:8px 5px; text-align:right; font-weight:bold; color:#8AA624;">${strIn}</td>
                        <td style="padding:8px 5px; text-align:right; font-weight:bold; color:#c62828;">${strOut}</td>
                        <td style="padding:8px 5px; text-align:right; font-weight:bold; background:#fafafa;">${nf.format(saldoVal)}</td>
                    </tr>`;
                            });

                            // Timpa dan ganti total halamannya
                            tbody.innerHTML = html;
                        }).catch(e => {
                            ksIsLoading = false;
                            document.getElementById('ks-loader').classList.add('hidden');
                            alert("Error jaringan: " + e.message);
                        });
                }

                // --- 1 MESIN PENGENDALI UNTUK 3 TOMBOL ---
                function setupModalRiwayat(subtitle, fetchUrl) {
                    document.getElementById('modal-kartu-stok').classList.remove('hidden');
                    document.getElementById('ks-subtitle').innerText = subtitle;
                    document.getElementById('ks-tbody').innerHTML = "";
                    document.getElementById('ks-loader').classList.remove('hidden');
                    document.getElementById('ks-pagination').style.display = 'none';

                    if (!navigator.onLine) {
                        document.getElementById('ks-loader').classList.add('hidden');
                        return alert("Wajib online untuk menarik riwayat stok!");
                    }

                    ksCurrentPage = 1; // Mulai dari halaman pertama
                    ksCurrentFetchUrl = fetchUrl; // Simpan URL dasar
                    muatHalamanRiwayat(); // Gas tarik data!
                }

                function cekKartuStok(pakan, blok, gudang, batchId) {
                    setupModalRiwayat(`${pakan} | ${blok} | Gudang ${gudang}`, `${SUPA_URL}/rest/v1/view_buku_besar_stok?batch_id=eq.${batchId}&order=tanggal.desc,waktu_input.desc,id_transaksi.desc`);
                }

                function cekKartuStokBlok(pakan, blok, gudang) {
                    setupModalRiwayat(`${pakan} | Perputaran ${blok} | Gudang ${gudang}`, `${SUPA_URL}/rest/v1/view_buku_besar_stok?gudang=eq.${gudang}&blok=eq.${blok}&pakan=eq.${pakan}&order=tanggal.desc,waktu_input.desc,id_transaksi.desc`);
                }

                function cekRiwayatPakan(pakan) {
                    let loc = getLokasiAktif();
                    let gudang;
                    if (loc === "/kandang") gudang = "Kandang PM";
                    else if (loc === "/spn_kandang") gudang = "Kandang SPN";
                    else if (loc === "/spn") gudang = "SPN";
                    else if (loc === "/rph") gudang = "RPH";
                    else gudang = "PM";

                    setupModalRiwayat(`${pakan} | ${gudang}`, `${SUPA_URL}/rest/v1/view_buku_besar_stok?gudang=eq.${gudang}&pakan=eq.${pakan}&order=tanggal.desc,waktu_input.desc,id_transaksi.desc`);
                }

                function simpanKeAntrianLokal(payload) {
                    let antrian = [];
                    try {
                        antrian = JSON.parse(localStorage.getItem('antrian_pakan')) || [];
                    } catch (e) {
                        antrian = [];
                    }

                    antrian.push(payload);

                    // 📦 SULAP BLACK BOX: Catat ke arsip lokal 100 transaksi terakhir (tanpa base64 gambar)
                    try {
                        let bb = JSON.parse(localStorage.getItem('cbl_blackbox_transaksi') || '[]');
                        let itemCopy = {};
                        if (payload.items) {
                            for (let k in payload.items) { itemCopy[k] = payload.items[k]; }
                        }
                        bb.unshift({
                            waktu: new Date().toISOString(),
                            petugas: payload.petugas || 'Admin',
                            cabang: payload.lokasi || 'PM',
                            status: payload.status || 'Keluar',
                            relasi: payload.relasi || '-',
                            armada: payload.armada || '-',
                            ongkir: payload.ongkir || 0,
                            items: itemCopy,
                            catatan: payload.catatan || ''
                        });
                        if (bb.length > 100) bb = bb.slice(0, 100);
                        localStorage.setItem('cbl_blackbox_transaksi', JSON.stringify(bb));
                    } catch (eBB) { }

                    // PENGAMAN 1: Tangkap error jika memori HP penuh (QuotaExceededError)
                    try {
                        localStorage.setItem('antrian_pakan', JSON.stringify(antrian));
                    } catch (e) {
                        // SULAP AUTO-VACUUM: Bantai semua cache raksasa (Analitik & Rekap) untuk kasih jalan VIP buat Laporan!
                        console.warn("Memori sesak! Mengaktifkan Auto-Vacuum...");

                        // Daftar kunci memori yang HARUS diselamatkan
                        let safeKeys = ['antrian_pakan', 'cbl_blackbox_transaksi', 'cbl_app_version', 'history_input_v2', 'stok_live_ptcbl', 'pending_master_data'];

                        for (let i = localStorage.length - 1; i >= 0; i--) {
                            let key = localStorage.key(i);
                            // Hapus semua data yang tidak ada di daftar aman (Termasuk data Analitik 1 Tahun)
                            if (!safeKeys.includes(key)) {
                                localStorage.removeItem(key);
                            }
                        }

                        // Coba simpan ulang antreannya setelah jalanan dibersihkan
                        try {
                            localStorage.setItem('antrian_pakan', JSON.stringify(antrian));
                        } catch (e2) {
                            // Pangkas cadangan lokal yang aman agar ruang bertambah
                            try {
                                let bbTrim = JSON.parse(localStorage.getItem('cbl_blackbox_transaksi') || '[]');
                                if (Array.isArray(bbTrim) && bbTrim.length > 15) {
                                    localStorage.setItem('cbl_blackbox_transaksi', JSON.stringify(bbTrim.slice(0, 15)));
                                }
                                let histTrim = JSON.parse(localStorage.getItem('history_input_v2') || '[]');
                                if (Array.isArray(histTrim) && histTrim.length > 15) {
                                    localStorage.setItem('history_input_v2', JSON.stringify(histTrim.slice(0, 15)));
                                }
                            } catch (eTrim) { }

                            try {
                                localStorage.setItem('antrian_pakan', JSON.stringify(antrian));
                            } catch (e3) {
                                if (navigator.onLine && typeof prosesSatuPayloadAntrean === 'function') {
                                    console.warn("localStorage penuh, mengirim langsung via RAM (bypass penyimpanan foto lokal)...");
                                    let badge = document.getElementById('koneksi-badge');
                                    let ac = new AbortController();
                                    let tOut = setTimeout(() => ac.abort(), 60000);
                                    prosesSatuPayloadAntrean(payload, () => {}, badge, ac.signal)
                                        .then(() => { clearTimeout(tOut); })
                                        .catch(errRam => {
                                            clearTimeout(tOut);
                                            if (typeof karantinaPayloadGagal === 'function') {
                                                let cloneNoBigImg = JSON.parse(JSON.stringify(payload));
                                                if (cloneNoBigImg.fileSJ && String(cloneNoBigImg.fileSJ.base64 || '').length > 500000) {
                                                    delete cloneNoBigImg.fileSJ;
                                                }
                                                karantinaPayloadGagal(cloneNoBigImg, 'RAM_SYNC_FAIL', errRam.message || String(errRam));
                                            }
                                        });
                                    return;
                                }
                                throw new Error("Sistem telah menguras memori, tapi ukuran foto masih terlalu besar. Coba tutup aplikasi dari layar (Recent Apps) lalu buka kembali.");
                            }
                        }
                    }

                    if (typeof window.mainkanSuaraNotifCBL !== 'function') {
                        window.mainkanSuaraNotifCBL = function (cooldownMs = 5000) {
                            try {
                                let nowMs = Date.now();
                                if (nowMs - (window._lastNotifAudioAt || 0) < cooldownMs) return;
                                window._lastNotifAudioAt = nowMs;
                                let notifSound = new Audio('notifdatamasuk.mp3');
                                notifSound.play().catch(e => console.log("Audio diblokir"));
                            } catch (err) { }
                        };
                    }
                    window.mainkanSuaraNotifCBL(5000);

                    if (navigator.onLine) {
                        prosesAntreanBackground();
                    } else {
                        updateStatusKoneksi();
                    }
                }

                // ==========================================================
                // HELPER SINGKAT NAMA PAKAN (UNTUK NAMA FILE SURAT JALAN)
                // Prioritas: kolom singkatan_pakan di master_pakan -> kamus fallback
                // ==========================================================
                window.masterPakanSingkatanMap = window.masterPakanSingkatanMap || {};
                try {
                    let savedSingkatan = JSON.parse(localStorage.getItem('cbl_singkatan_pakan_map') || '{}');
                    if (savedSingkatan && typeof savedSingkatan === 'object') {
                        window.masterPakanSingkatanMap = Object.assign({}, savedSingkatan, window.masterPakanSingkatanMap);
                    }
                } catch (e) { }

                function sanitizeSingkatanKode(raw) {
                    return String(raw || '').trim().replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
                }

                function syncMasterPakanSingkatanMap(rows) {
                    if (!Array.isArray(rows)) return;
                    let mapObj = Object.assign({}, window.masterPakanSingkatanMap || {});
                    rows.forEach(r => {
                        if (!r) return;
                        let nama = String(r.jenis_pakan || r.nama || '').trim().toLowerCase();
                        let kode = sanitizeSingkatanKode(r.singkatan_pakan || r.singkatan || '');
                        if (nama && kode) mapObj[nama] = kode;
                    });
                    window.masterPakanSingkatanMap = mapObj;
                    try {
                        localStorage.setItem('cbl_singkatan_pakan_map', JSON.stringify(mapObj));
                    } catch (e) { }
                }
                window.syncMasterPakanSingkatanMap = syncMasterPakanSingkatanMap;

                function singkatNamaPakan(nama) {
                    if (!nama) return 'PKN';
                    let clean = String(nama).trim();
                    let low = clean.toLowerCase().replace(/\s+/g, ' ');

                    // 1. Cek singkatan_pakan dari tabel master_pakan (RAM / localStorage / currentItems)
                    if (window.masterPakanSingkatanMap && window.masterPakanSingkatanMap[low]) {
                        return window.masterPakanSingkatanMap[low];
                    }
                    if (typeof currentItems !== 'undefined' && Array.isArray(currentItems)) {
                        let foundItem = currentItems.find(it => it && String(it.nama || '').trim().toLowerCase() === low);
                        let itemKode = foundItem ? sanitizeSingkatanKode(foundItem.singkatan || foundItem.singkatan_pakan || '') : '';
                        if (itemKode) return itemKode;
                    }

                    // 2. Fallback kamus bawaan (dicocokkan dari kata terpanjang agar varian tidak tertukar)
                    let map = {
                        'silase jagung manis': 'SJM',
                        'silase jagung hybrid': 'SJH',
                        'silase jagung': 'SJ',
                        'silase edamame': 'SE',
                        'rapen kacang hijau': 'RKH',
                        'rapen edamame': 'RE',
                        'rapen kedelai': 'RK',
                        'pongkol singkong': 'PS',
                        'mako a-20 merah': 'A20M',
                        'mako a20 merah': 'A20M',
                        'mako a-20': 'A20',
                        'mako a 20': 'A20',
                        'mako a20': 'A20',
                        'a-20': 'A20',
                        'a 20': 'A20',
                        'a20': 'A20',
                        'mako s-20': 'S20',
                        'mako s 20': 'S20',
                        'mako s20': 'S20',
                        's-20': 'S20',
                        's 20': 'S20',
                        's20': 'S20',
                        'mako c-20': 'C20',
                        'mako c 20': 'C20',
                        'mako c20': 'C20',
                        'c-20': 'C20',
                        'c 20': 'C20',
                        'c20': 'C20',
                        'mako sp-15': 'SP15',
                        'mako sp 15': 'SP15',
                        'mako sp15': 'SP15',
                        'sp-15': 'SP15',
                        'sp 15': 'SP15',
                        'sp15': 'SP15',
                        'mako kf-d': 'KFD',
                        'mako kfd': 'KFD',
                        'mako kf3': 'KF3',
                        'pellet s-22': 'PS22',
                        'pellet s 22': 'PS22',
                        'pellet s22': 'PS22',
                        'ransum laktasi': 'RL',
                        'ransum darbun': 'RD',
                        'konsentrat sapi': 'KS',
                        'konsentrat': 'KS',
                        'bungkil sawit': 'BIS',
                        'ampas bir': 'AB',
                        'pollard': 'PLD',
                        'polard': 'PLD',
                        'bio smart': 'BS',
                        'meal mix': 'MM',
                        'mix calf': 'MC',
                        'tebon jagung': 'TJ',
                        'hay kangkung': 'HK',
                        'jerami': 'JRM',
                        'kopra': 'KOPRA',
                        'kfzs': 'KFZS'
                    };
                    if (map[low]) return map[low];
                    let sortedKeys = Object.keys(map).sort((a, b) => b.length - a.length);
                    for (let i = 0; i < sortedKeys.length; i++) {
                        if (low.includes(sortedKeys[i])) return map[sortedKeys[i]];
                    }

                    // 3. Fallback pakan baru yang belum punya singkatan di database
                    let words = clean.split(/[\s\-_]+/).filter(Boolean);
                    if (words.length > 1) {
                        return words.map(w => w[0].toUpperCase()).join('').slice(0, 5);
                    }
                    return clean.replace(/[^a-zA-Z0-9]/g, '').slice(0, 5).toUpperCase() || 'PKN';
                }
                window.singkatNamaPakan = singkatNamaPakan;

                function getTarifBongkarMuatPerKg(lokasiOrCabang, tanggalStr) {
                    let locClean = String(lokasiOrCabang || '').trim().toLowerCase().replace('/', '');
                    let tgl = String(tanggalStr || '').trim() || new Date().toISOString().split('T')[0];
                    // Khusus Gudang PM mulai 01 Januari 2027 tarif bongkar muat menjadi Rp 25/kg
                    if (locClean === 'pm' && tgl >= '2027-01-01') {
                        return 25;
                    }
                    return 30;
                }
                window.getTarifBongkarMuatPerKg = getTarifBongkarMuatPerKg;

                function formatKeteranganBongkarMuat(itemsObj, detailItemsObj, totalKg, withBmPrefix) {
                    let nf = new Intl.NumberFormat('id-ID');
                    let parts = [];
                    if (itemsObj && typeof itemsObj === 'object') {
                        Object.keys(itemsObj).forEach(namaPkn => {
                            let q = parseFloat(itemsObj[namaPkn]) || 0;
                            if (q <= 0) return;
                            let det = detailItemsObj ? detailItemsObj[namaPkn] : null;
                            let sat = (det && det.satuan) ? det.satuan : 'Kg';
                            parts.push({ nama: String(namaPkn).trim(), qty: q, sat: sat });
                        });
                    }

                    let prefix = withBmPrefix ? '[BM] ' : '';
                    if (parts.length === 1) {
                        let p = parts[0];
                        return `${prefix}Upah bongkar pakan masuk: ${p.nama} (${nf.format(p.qty)} ${p.sat})`;
                    }
                    if (parts.length > 1) {
                        let rincian = parts.map(p => `${p.nama} ${nf.format(p.qty)} ${p.sat}`).join(' + ');
                        return `${prefix}Upah bongkar pakan masuk: ${rincian} (Total ${nf.format(totalKg)} Kg)`;
                    }
                    return `${prefix}Upah bongkar pakan masuk (${nf.format(totalKg)} Kg)`;
                }
                window.formatKeteranganBongkarMuat = formatKeteranganBongkarMuat;

                function updateErrorSyncBanner() {
                    let errorLog = [];
                    try { errorLog = JSON.parse(localStorage.getItem('antrian_error_log') || "[]"); } catch (e) { errorLog = []; }
                    let banner = document.getElementById('error-sync-banner');
                    let bannerText = document.getElementById('error-sync-banner-text');
                    if (banner) {
                        if (errorLog.length > 0) {
                            banner.classList.remove('hidden');
                            if (bannerText) {
                                bannerText.innerText = `${errorLog.length} Laporan GAGAL masuk server! Klik untuk periksa & kirim ulang.`;
                            }
                        } else {
                            banner.classList.add('hidden');
                        }
                    }

                    let badge = document.getElementById('koneksi-badge');
                    if (badge && navigator.onLine && !isProsesUploadPWA) {
                        let antrian = [];
                        try { antrian = JSON.parse(localStorage.getItem('antrian_pakan') || "[]"); } catch (e) { antrian = []; }
                        if (errorLog.length > 0 && antrian.length === 0) {
                            badge.innerHTML = `<span class="material-symbols-outlined" style="font-size:16px; vertical-align:middle;">error</span> PERHATIAN: ${errorLog.length} Gagal Sync (Klik di sini)`;
                            badge.style.background = "#dc2626";
                            badge.classList.remove('offline-badge');
                        } else if (antrian.length === 0) {
                            badge.innerHTML = `<span class="material-symbols-outlined" style="font-size:18px; vertical-align:middle;">wifi</span>`;
                            badge.style.background = "#8AA624";
                            badge.classList.remove('offline-badge');
                        }
                    }
                }
                window.updateErrorSyncBanner = updateErrorSyncBanner;

                function rollbackCacheOptimistic(pl) {
                    if (!pl || pl.jenis) return;
                    try {
                        let dObj = pl.tanggal ? new Date(pl.tanggal) : new Date();
                        let rekM = dObj.getMonth() + 1;
                        let rekY = dObj.getFullYear();
                        let tglFormatStr = `${rekY}-${("0" + rekM).slice(-2)}-${("0" + dObj.getDate()).slice(-2)}`;
                        let mapLoc = { '/pm': 'PM', '/spn': 'SPN', '/rph': 'RPH', '/kandang': 'PM' };
                        let cGudang = mapLoc[pl.lokasi] || 'PM';

                        // 1. Bersihkan data bayangan di pending_master_data
                        let pendingMaster = JSON.parse(localStorage.getItem('pending_master_data') || "[]");
                        for (let pName in (pl.items || {})) {
                            let qVal = pl.items[pName];
                            let idxP = pendingMaster.findIndex(x =>
                                x && x.isPending && x.tgl === tglFormatStr &&
                                x.gudang === cGudang && x.relasi === pl.relasi &&
                                x.pakan === pName && Number(x.qty) === Number(qVal)
                            );
                            if (idxP !== -1) pendingMaster.splice(idxP, 1);
                        }
                        localStorage.setItem('pending_master_data', JSON.stringify(pendingMaster));

                        if (typeof currentBulan !== 'undefined' && typeof currentTahun !== 'undefined' && currentBulan == rekM && currentTahun == rekY) {
                            let serverData = JSON.parse(localStorage.getItem(`rekap_cbl_${rekY}_${rekM}`) || '{"rawMaster":[]}').rawMaster;
                            let currentPending = pendingMaster.filter(x => x.tgl.startsWith(`${rekY}-${("0" + rekM).slice(-2)}`));
                            rawMasterGlobal = [...serverData, ...currentPending];
                            if (typeof terapkanFilter === 'function') terapkanFilter();
                            if (document.getElementById(`cal-${tglFormatStr}`) && typeof klikTanggalMaster === 'function') klikTanggalMaster(tglFormatStr);
                        }

                        // 2. Bersihkan data bayangan di cache Analitik 1 Tahun
                        let cacheKeyAnalytics = `analytics_raw_data_${rekY}`;
                        let savedAnalytics = localStorage.getItem(cacheKeyAnalytics);
                        if (savedAnalytics) {
                            let parsedAnalitik = JSON.parse(savedAnalytics);
                            if (Array.isArray(parsedAnalitik.master)) {
                                for (let pName in (pl.items || {})) {
                                    let qVal = pl.items[pName];
                                    let idxA = parsedAnalitik.master.findIndex(m =>
                                        m && m.bln === rekM && m.tglDb === dObj.getDate() &&
                                        m.gudang === cGudang && m.relasi === pl.relasi &&
                                        m.pakan === pName && Number(m.qty) === Number(qVal)
                                    );
                                    if (idxA !== -1) parsedAnalitik.master.splice(idxA, 1);
                                }
                                localStorage.setItem(cacheKeyAnalytics, JSON.stringify(parsedAnalitik));
                            }
                        }

                        // 3. Kembalikan stok live kandang jika sempat dipotong/ditambah optimistic
                        if (pl.lokasi === "/kandang" || pl.lokasi === "/spn_kandang") {
                            for (let pakan in (pl.items || {})) {
                                let qty = parseFloat(pl.items[pakan]) || 0;
                                if (globalStokAktif[pakan] !== undefined) {
                                    if (pl.status === "Masuk") globalStokAktif[pakan] -= qty;
                                    else if (pl.status === "Keluar") globalStokAktif[pakan] += qty;
                                }
                            }
                            localStorage.setItem('stok_live_ptcbl', JSON.stringify(globalStokAktif));
                            if (typeof renderLiveStokDiInput === 'function') renderLiveStokDiInput();
                        }
                    } catch (eRb) {
                        console.warn("Gagal rollback cache optimistic:", eRb);
                    }
                }

                function karantinaPayloadGagal(pl, jenisError, pesanError) {
                    if (jenisError === 'DUPLICATE_HASH' || jenisError === 'SERVER_REJECT') {
                        rollbackCacheOptimistic(pl);
                    }

                    let cleanPl = JSON.parse(JSON.stringify(pl));
                    if (cleanPl.sjUploadedDone && cleanPl.urlSJPasti) {
                        delete cleanPl.fileSJ;
                    }

                    let errorLog = [];
                    try { errorLog = JSON.parse(localStorage.getItem('antrian_error_log') || "[]"); } catch (e) { errorLog = []; }
                    errorLog.unshift({
                        id: 'ERR_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
                        waktu: new Date().toISOString(),
                        jenisError: jenisError,
                        pesan: pesanError,
                        payload: cleanPl
                    });
                    if (errorLog.length > 50) errorLog = errorLog.slice(0, 50);
                    localStorage.setItem('antrian_error_log', JSON.stringify(errorLog));

                    updateErrorSyncBanner();
                    try {
                        let antrianLive = JSON.parse(localStorage.getItem('antrian_pakan') || "[]");
                        let karantinaPayloads = errorLog.map(el => el && el.payload).filter(Boolean);
                        let combinedPayloads = [...antrianLive, ...karantinaPayloads];
                        let totalBermasalah = combinedPayloads.length;
                        kirimTelemetriStatusPerangkat(totalBermasalah, `[KARANTINA] ${pesanError}`, combinedPayloads);
                    } catch (eTel) { }

                    // 🚨 KIRIM ALERT REAL-TIME KE ADMIN PUSAT (Pusat Pesan & Log + Push Notif) agar tidak pernah luput!
                    try {
                        let petNama = (pl && pl.petugas) || (typeof activeUser !== 'undefined' && activeUser) || 'Petugas';
                        let relNama = (pl && pl.relasi) || '-';
                        let ringkasItem = Object.entries((pl && pl.items) || {}).map(([k, v]) => `${k} ${v} Kg`).join(', ') || '-';
                        if (navigator.onLine && typeof window.catatInboxLogCBL === 'function') {
                            window.catatInboxLogCBL({
                                kategori: 'SYSTEM_ERROR',
                                judul: `⚠️ Gagal Sync (${petNama}): ${relNama}`,
                                pesan: `${ringkasItem}\nError: ${pesanError}\n(Cek Pusat Darurat → Radar Tim untuk Selesaikan / Bersihkan Remote)`,
                                pengirim: petNama,
                                relasi: relNama,
                                meta: { jenis_error: jenisError, error: pesanError, petugas: petNama }
                            });
                        }
                        if (navigator.onLine && typeof window.kirimPushNotifCBL === 'function') {
                            window.kirimPushNotifCBL({
                                targetRoles: ['admin'],
                                title: `⚠️ Gagal Sync: ${petNama} (${relNama})`,
                                body: `${ringkasItem} · ${String(pesanError || '').slice(0, 110)}`,
                                tag: `admin-sync-err-${Date.now()}`,
                                url: './'
                            });
                        }
                    } catch (eAlertAdm) { }

                    if (typeof renderIsiPusatDarurat === 'function') {
                        let modalPd = document.getElementById('modal-pusat-darurat');
                        if (modalPd && !modalPd.classList.contains('hidden')) renderIsiPusatDarurat();
                    }

                    // Tampilkan peringatan nyata agar error tidak pernah tersembunyi
                    setTimeout(() => {
                        alert(`⚠️ GAGAL SINKRON KE SUPABASE!\n\nRelasi: ${pl.relasi || '-'}\nAlasan: ${pesanError}\n\nData telah dipindahkan ke Pusat Antrean (Karantina) agar bisa Anda periksa atau kirim ulang.`);
                    }, 100);
                }

                async function verifikasiPakanSudahAda(pl, supabaseRows) {
                    try {
                        let firstHash = (supabaseRows || []).map(r => r.hash_str).find(Boolean);
                        if (!firstHash) return { exists: false, isOurRecentRetry: false };
                        let url = `${SUPA_URL}/rest/v1/transaksi_pakan?hash_str=eq.${encodeURIComponent(firstHash)}&select=id,waktu_input,petugas,hash_str&limit=3`;
                        let res = await fetch(url, {
                            headers: { 'apikey': SUPA_ANON_KEY, 'Authorization': `Bearer ${SUPA_ANON_KEY}` }
                        });
                        if (!res.ok) return { exists: false, isOurRecentRetry: false };
                        let rows = await res.json();
                        if (!Array.isArray(rows) || rows.length === 0) return { exists: false, isOurRecentRetry: false };

                        let existing = rows[0];
                        let existingMs = existing.waktu_input ? new Date(existing.waktu_input).getTime() : 0;
                        let samePetugas = String(existing.petugas || '').trim().toLowerCase() === String(pl.petugas || 'Admin').trim().toLowerCase();
                        let isOurRecentRetry = Boolean(pl._firstPostTs && existingMs && existingMs >= (pl._firstPostTs - 60000) && samePetugas);
                        return { exists: true, isOurRecentRetry: isOurRecentRetry, existingRow: existing };
                    } catch (eVer) {
                        return { exists: false, isOurRecentRetry: false };
                    }
                }

                async function catatTripPengirimanPayload(pl, cabangStr, saveQueueState) {
                    let targetArmada = pl.armada || (pl.isAmbilMandiri ? 'Ambil Mandiri' : null);
                    if (!targetArmada && pl.catatan) {
                        if (pl.catatan.includes('8707') || pl.catatan.includes('8070')) targetArmada = 'D 8707 UE';
                        else if (pl.catatan.includes('8142')) targetArmada = 'D 8142 UK';
                        else if (pl.catatan.includes('8749') || pl.catatan.toLowerCase().includes('truk')) targetArmada = 'D 8749 UA';
                        else if (pl.catatan.toLowerCase().includes('ambil')) targetArmada = 'Ambil Mandiri';
                    }

                    let createdTripId = pl.createdTripId || null;
                    let isArmadaLuar = (targetArmada || '').toLowerCase().includes('sewa') || (targetArmada || '').toLowerCase().includes('luar') || (targetArmada || '').toLowerCase().includes('ekspedisi');
                    let hasPakanItems = Boolean(pl.items && Object.values(pl.items).some(v => (parseFloat(v) || 0) > 0));
                    let qtyOngkir = pl.forceRitCount || 1;

                    let isStatusMasuk = String(pl.status || '').trim().toLowerCase() === 'masuk';
                    let isLokasiKandang = String(pl.lokasi || '').toLowerCase().includes('kandang');
                    let isMutasiOrInternal = isInternalMutasiAtauGilingPayload(cabangStr, pl)
                        || (typeof window.isNamaRelasiMutasiInternal === 'function' && window.isNamaRelasiMutasiInternal(pl.relasi, pl.catatan, pl.status))
                        || String(pl.status || '').toLowerCase().includes('mutasi')
                        || isLokasiKandang;
                    let tglTripBase = pl.tanggal || new Date().toISOString().split('T')[0];
                    let doGroupId = `DO_${tglTripBase}_${cabangStr}_${String(pl.relasi || 'umum').trim().toLowerCase().replace(/[^a-z0-9]+/g, '_')}_${pl.clientTs || Date.now()}`;

                    // CATATAN KRU BONGKAR BARANG MASUK (Ditentukan petugas di form Laporan; langsung SELESAI, TIDAK masuk Dompet)
                    // Catatan: Jangan diblokir oleh relasi 'PM' / 'Gudang PM' / 'SPN' / 'RPH' karena pada Barang Masuk relasi sering diisi nama gudang/supplier!
                    let kruBongkarIds = Array.isArray(pl.kru_bongkar_ids)
                        ? [...new Set(pl.kru_bongkar_ids.map(Number).filter(n => !isNaN(n) && n > 0))]
                        : [];
                    let isAutoMutasiCatatan = String(pl.catatan || '').toLowerCase().includes('[auto mutasi]');
                    if (!createdTripId && isStatusMasuk && hasPakanItems && kruBongkarIds.length > 0 && !isLokasiKandang && !isAutoMutasiCatatan) {
                        try {
                            let nowBongkarIso = new Date().toISOString();
                            let totalKgBongkarMasuk = 0;
                            let manifestBongkar = [];
                            let labelRelasiBongkar = pl.ongkir ? `${pl.ongkir}${pl.relasi ? ' (' + pl.relasi + ')' : ''}` : (pl.relasi || 'Supplier');
                            for (let pName in pl.items) {
                                let q = parseFloat(pl.items[pName]) || 0;
                                if (q <= 0) continue;
                                totalKgBongkarMasuk += q;
                                manifestBongkar.push({
                                    relasi: labelRelasiBongkar,
                                    pakan: pName,
                                    qty: q,
                                    cabang: cabangStr,
                                    _do_group_id: doGroupId,
                                    _is_mutasi: false,
                                    _is_bongkar_masuk: true,
                                    _alamat: pl.alamat || ''
                                });
                            }
                            if (manifestBongkar.length > 0) {
                                manifestBongkar[0]._kru_ids = kruBongkarIds;
                                manifestBongkar[0]._orang_luar_count = Math.max(0, parseInt(pl.orang_luar_bongkar || 0, 10) || 0);
                                manifestBongkar[0]._kru_set_by = pl.petugas || activeUser || 'Petugas';
                                manifestBongkar[0]._kru_set_at = nowBongkarIso;
                            }
                            if (totalKgBongkarMasuk > 0) {
                                let bongkarBody = JSON.stringify({
                                    tanggal: tglTripBase,
                                    cabang: cabangStr,
                                    armada: 'Bongkar Masuk',
                                    urutan_rit: 0,
                                    sopir_user_id: kruBongkarIds[0] || null,
                                    kernek_1_user_id: kruBongkarIds[1] || null,
                                    kernek_2_user_id: kruBongkarIds[2] || null,
                                    total_kg: totalKgBongkarMasuk,
                                    jarak_tempuh_km: 0,
                                    status_trip: 'SELESAI',
                                    waktu_berangkat: nowBongkarIso,
                                    waktu_selesai: nowBongkarIso,
                                    catatan: pl.catatan ? pl.catatan : `Bongkar Barang Masuk (${cabangStr}) - ${labelRelasiBongkar}`,
                                    manifest_items: manifestBongkar
                                });
                                let pinBongkar = (typeof currentLoggedPin !== 'undefined' && currentLoggedPin) ? currentLoggedPin : '1234';
                                let resBongkar = await fetch(`${SUPA_URL}/rest/v1/trip_pengiriman`, {
                                    method: 'POST',
                                    headers: {
                                        'apikey': SUPA_ANON_KEY,
                                        'Authorization': `Bearer ${SUPA_ANON_KEY}`,
                                        'Content-Type': 'application/json',
                                        'Prefer': 'return=representation',
                                        'x-pin-karyawan': pinBongkar
                                    },
                                    body: bongkarBody
                                });
                                if (!resBongkar.ok && pinBongkar !== '1234') {
                                    resBongkar = await fetch(`${SUPA_URL}/rest/v1/trip_pengiriman`, {
                                        method: 'POST',
                                        headers: {
                                            'apikey': SUPA_ANON_KEY,
                                            'Authorization': `Bearer ${SUPA_ANON_KEY}`,
                                            'Content-Type': 'application/json',
                                            'Prefer': 'return=representation',
                                            'x-pin-karyawan': '1234'
                                        },
                                        body: bongkarBody
                                    });
                                }
                                if (resBongkar.ok) {
                                    let createdB = await resBongkar.json();
                                    if (Array.isArray(createdB) && createdB[0]?.id) {
                                        createdTripId = createdB[0].id;
                                        pl.createdTripId = createdTripId;
                                        saveQueueState();
                                    }
                                } else {
                                    console.error("Gagal POST Bongkar Masuk ke trip_pengiriman:", resBongkar.status, await resBongkar.text().catch(() => ''));
                                }
                            }
                        } catch (errBongkar) {
                            console.warn("Gagal membuat catatan Bongkar Masuk:", errBongkar);
                        }
                    }

                    // Khusus Ambil Mandiri di Gudang PM (Penjualan non-Mutasi): buat antrean bantu muat opsional di Portal Kru.
                    // Ambil Mandiri di SPN & RPH ditiadakan sesuai aturan.
                    let kruMuatKeluarIds = (!isStatusMasuk && Array.isArray(pl.kru_muat_keluar_ids))
                        ? [...new Set(pl.kru_muat_keluar_ids.map(Number).filter(n => !isNaN(n) && n > 0))]
                        : [];
                    let nowPrefillKeluarIso = new Date().toISOString();
                    let penentuAwalKeluar = pl.petugas || activeUser || 'Petugas';

                    if (!createdTripId && !isStatusMasuk && targetArmada === 'Ambil Mandiri' && hasPakanItems && cabangStr === 'PM' && !isMutasiOrInternal) {
                        try {
                            let totalKgMandiri = 0;
                            let manifestMandiri = [];
                            for (let pName in pl.items) {
                                let q = parseFloat(pl.items[pName]) || 0;
                                if (q <= 0) continue;
                                totalKgMandiri += q;
                                manifestMandiri.push({
                                    relasi: pl.relasi || 'Umum',
                                    pakan: pName,
                                    qty: q,
                                    cabang: cabangStr,
                                    _do_group_id: doGroupId,
                                    _is_mutasi: false,
                                    _alamat: pl.alamat || ''
                                });
                            }
                            if (kruMuatKeluarIds.length > 0 && manifestMandiri.length > 0) {
                                manifestMandiri[0]._kru_ids = kruMuatKeluarIds;
                                manifestMandiri[0]._kru_set_by = penentuAwalKeluar;
                                manifestMandiri[0]._kru_set_at = nowPrefillKeluarIso;
                                manifestMandiri[0]._kru_history = [{
                                    aksi: 'tetapkan',
                                    oleh: penentuAwalKeluar,
                                    waktu: nowPrefillKeluarIso,
                                    ke_ids: [...kruMuatKeluarIds]
                                }];
                            }
                            if (totalKgMandiri > 0) {
                                let hasKruMandiri = kruMuatKeluarIds.length > 0;
                                let mandiriPayload = {
                                    tanggal: tglTripBase,
                                    cabang: 'PM',
                                    armada: 'Ambil Mandiri',
                                    urutan_rit: 0,
                                    total_kg: totalKgMandiri,
                                    jarak_tempuh_km: 0,
                                    status_trip: hasKruMandiri ? 'SELESAI' : 'MENUNGGU_KRU',
                                    catatan: pl.catatan ? pl.catatan : `Ambil Mandiri (Gudang PM) - ${pl.relasi}`,
                                    manifest_items: manifestMandiri
                                };
                                if (hasKruMandiri) {
                                    mandiriPayload.sopir_user_id = kruMuatKeluarIds[0] || null;
                                    mandiriPayload.kernek_1_user_id = kruMuatKeluarIds[1] || null;
                                    mandiriPayload.kernek_2_user_id = kruMuatKeluarIds[2] || null;
                                    mandiriPayload.kru_antar_ids = [];
                                    mandiriPayload.kru_muat_saja_ids = kruMuatKeluarIds;
                                    mandiriPayload.waktu_berangkat = nowPrefillKeluarIso;
                                    mandiriPayload.waktu_selesai = nowPrefillKeluarIso;
                                    mandiriPayload.berangkat_oleh = penentuAwalKeluar;
                                    mandiriPayload.selesai_oleh = penentuAwalKeluar;
                                }
                                let resMandiri = await fetch(`${SUPA_URL}/rest/v1/trip_pengiriman`, {
                                    method: 'POST',
                                    headers: {
                                        'apikey': SUPA_ANON_KEY,
                                        'Authorization': `Bearer ${SUPA_ANON_KEY}`,
                                        'Content-Type': 'application/json',
                                        'Prefer': 'return=representation',
                                        'x-pin-karyawan': currentLoggedPin
                                    },
                                    body: JSON.stringify(mandiriPayload)
                                });
                                if (resMandiri.ok) {
                                    let createdM = await resMandiri.json();
                                    if (Array.isArray(createdM) && createdM[0]?.id) {
                                        createdTripId = createdM[0].id;
                                        pl.createdTripId = createdTripId;
                                        saveQueueState();
                                    }
                                }
                            }
                        } catch (errMandiri) {
                            console.warn("Gagal membuat antrean Ambil Mandiri PM:", errMandiri);
                        }
                    }

                    if (!createdTripId && !isStatusMasuk && targetArmada && targetArmada !== 'Ambil Mandiri' && hasPakanItems) {
                        try {
                            let totalKgMuatan = 0;
                            let manifestItems = [];
                            if (pl.items) {
                                for (let pName in pl.items) {
                                    let q = parseFloat(pl.items[pName]) || 0;
                                    totalKgMuatan += q;
                                    manifestItems.push({
                                        relasi: pl.relasi || 'Umum',
                                        pakan: pName,
                                        qty: q,
                                        cabang: cabangStr,
                                        _do_group_id: doGroupId,
                                        _is_mutasi: isMutasiOrInternal,
                                        _alamat: pl.alamat || ''
                                    });
                                }
                            }
                            let tglTrip = tglTripBase;
                            // Mutasi cukup tercatat langsung SELESAI (dengan kru jika dipilih petugas); Penjualan masuk antrean MENUNGGU_KRU (Opsi A: kru prefill jika dipilih di form)
                            let initialTripStatus = isMutasiOrInternal ? 'SELESAI' : 'MENUNGGU_KRU';
                            let kruMutasiIds = (isMutasiOrInternal && Array.isArray(pl.kru_mutasi_ids))
                                ? [...new Set(pl.kru_mutasi_ids.map(Number).filter(n => !isNaN(n) && n > 0))]
                                : [];
                            if (isMutasiOrInternal && kruMutasiIds.length === 0 && kruMuatKeluarIds.length > 0) {
                                kruMutasiIds = [...kruMuatKeluarIds];
                            }
                            let prefillKruIds = isMutasiOrInternal ? kruMutasiIds : kruMuatKeluarIds;
                            let prefillRolesObj = (!isMutasiOrInternal && pl.kru_muat_keluar_roles && typeof pl.kru_muat_keluar_roles === 'object') ? { ...pl.kru_muat_keluar_roles } : {};
                            let isDefaultArmadaPrefill = false;

                            let isTargetTrukArmada = (typeof window.isArmadaTrukCBL === 'function')
                                ? window.isArmadaTrukCBL(targetArmada)
                                : (targetArmada.includes('8749') || targetArmada.toLowerCase().includes('truk'));

                            // Default armada (tidak saklek): D 8707 UE -> Hilman (Sopir) + Enggeng (Kernek), D 8142 UK -> Ali (Sopir) + Mang Oboy (Kernek)
                            // Khusus Truk (D 8749 UA): Sopir Pak Agus sudah dapat insentif solar sendiri -> tidak masuk pool sharing kru
                            if (!isMutasiOrInternal && isTargetTrukArmada && prefillKruIds.length > 0) {
                                let agusSetCore = new Set((window.tripState?.cachedUsers || [])
                                    .filter(u => u && String(u.nama || '').toLowerCase().includes('agus'))
                                    .map(u => Number(u.id)));
                                prefillKruIds = prefillKruIds.filter(id => !agusSetCore.has(id));
                            }
                            if (!isMutasiOrInternal && !isTargetTrukArmada && prefillKruIds.length === 0 && typeof window.getDefaultCrewByArmada === 'function') {
                                let defArm = window.getDefaultCrewByArmada(targetArmada);
                                if (defArm && defArm.allIds && defArm.allIds.length > 0) {
                                    prefillKruIds = [...defArm.allIds];
                                    prefillRolesObj = { ...defArm.roleMap };
                                    isDefaultArmadaPrefill = true;
                                }
                            }

                            let prefillSplit = { sopirId: null, kernekIds: [], antarIds: [], muatSajaIds: [], allIds: [...prefillKruIds] };
                            if (!isMutasiOrInternal && prefillKruIds.length > 0) {
                                if (typeof window.normalizeCrewRolesMap === 'function') {
                                    prefillSplit = window.normalizeCrewRolesMap(prefillKruIds, prefillRolesObj, null, { isTruk: isTargetTrukArmada });
                                } else {
                                    prefillSplit.sopirId = isTargetTrukArmada ? null : (prefillKruIds[0] || null);
                                    prefillSplit.kernekIds = isTargetTrukArmada ? prefillKruIds.slice(0, 2) : prefillKruIds.slice(1, 3);
                                    prefillSplit.antarIds = isTargetTrukArmada ? prefillKruIds.slice(0, 2) : prefillKruIds.slice(0, 3);
                                    prefillSplit.muatSajaIds = isTargetTrukArmada ? prefillKruIds.slice(2) : prefillKruIds.slice(3);
                                }
                            } else if (isMutasiOrInternal && prefillKruIds.length > 0) {
                                prefillSplit.sopirId = prefillKruIds[0] || null;
                                prefillSplit.kernekIds = prefillKruIds.slice(1, 3);
                                prefillSplit.antarIds = prefillKruIds.slice(0, 3);
                                prefillSplit.muatSajaIds = prefillKruIds.slice(3);
                            }

                            let nowMutasiIso = new Date().toISOString();
                            if (prefillKruIds.length > 0 && manifestItems.length > 0) {
                                manifestItems[0]._kru_ids = prefillKruIds;
                                manifestItems[0]._kru_set_by = isDefaultArmadaPrefill ? `Default Armada (${targetArmada})` : penentuAwalKeluar;
                                manifestItems[0]._kru_set_at = nowMutasiIso;
                                manifestItems[0]._kru_history = [{
                                    aksi: isDefaultArmadaPrefill ? 'default_armada' : 'tetapkan',
                                    oleh: isDefaultArmadaPrefill ? 'Sistem (Default Armada)' : penentuAwalKeluar,
                                    waktu: nowMutasiIso,
                                    ke_ids: [...prefillKruIds]
                                }];
                            }

                            let nextRit = 1;
                            try {
                                let resCount = await fetch(`${SUPA_URL}/rest/v1/trip_pengiriman?tanggal=eq.${tglTrip}&armada=eq.${encodeURIComponent(targetArmada)}&select=id`, {
                                    headers: { 'apikey': SUPA_ANON_KEY, 'Authorization': `Bearer ${SUPA_ANON_KEY}` }
                                });
                                if (resCount.ok) {
                                    let tripsHariIni = await resCount.json();
                                    nextRit = (Array.isArray(tripsHariIni) ? tripsHariIni.length : 0) + 1;
                                }
                            } catch (errCount) { }

                            let isTruk = targetArmada.includes('8749') || targetArmada.toLowerCase().includes('truk');
                            let maxCap = isTruk ? 7500 : 1500;
                            let totalChunks = 1;
                            qtyOngkir = 1;

                            let hasMultiPlan = Array.isArray(pl.multiArmadaPlan) && pl.multiArmadaPlan.length > 0;
                            if (hasMultiPlan) {
                                let planIndex = 0;
                                for (let plan of pl.multiArmadaPlan) {
                                    if (!plan.kg || plan.kg <= 0) continue;
                                    let planArmada = plan.armada;
                                    let isPlanTruk = planArmada.includes('8749') || planArmada.toLowerCase().includes('truk');

                                    let planRitNum = 1;
                                    try {
                                        let resC = await fetch(`${SUPA_URL}/rest/v1/trip_pengiriman?tanggal=eq.${tglTrip}&armada=eq.${encodeURIComponent(planArmada)}&select=id`, {
                                            headers: { 'apikey': SUPA_ANON_KEY, 'Authorization': `Bearer ${SUPA_ANON_KEY}` }
                                        });
                                        if (resC.ok) {
                                            let tList = await resC.json();
                                            planRitNum = (Array.isArray(tList) ? tList.length : 0) + 1;
                                        }
                                    } catch (eC) { }

                                    let porsiPlan = totalKgMuatan > 0 ? (plan.kg / totalKgMuatan) : 1;
                                    let planManifest = manifestItems.map(m => ({
                                        ...m,
                                        qty: Math.round(m.qty * porsiPlan)
                                    }));

                                    let tripPayload = {
                                        tanggal: tglTrip,
                                        cabang: cabangStr,
                                        armada: planArmada,
                                        urutan_rit: planRitNum,
                                        total_kg: plan.kg,
                                        jarak_tempuh_km: 0,
                                        status_trip: initialTripStatus,
                                        catatan: `(Multi-Armada ${new Intl.NumberFormat('id-ID').format(plan.kg)} Kg) [${plan.label || planArmada}] Antar ke ${pl.relasi}`,
                                        manifest_items: planManifest.length > 0 ? planManifest : manifestItems
                                    };
                                    let planSplit = prefillSplit;
                                    let planKruIds = prefillKruIds;
                                    if (!isMutasiOrInternal && kruMuatKeluarIds.length === 0 && typeof window.getDefaultCrewByArmada === 'function') {
                                        let defPlan = window.getDefaultCrewByArmada(planArmada);
                                        if (defPlan && defPlan.allIds.length > 0) {
                                            planKruIds = [...defPlan.allIds];
                                            planSplit = (typeof window.normalizeCrewRolesMap === 'function')
                                                ? window.normalizeCrewRolesMap(planKruIds, defPlan.roleMap)
                                                : { sopirId: defPlan.sopirId, kernekIds: defPlan.kernekIds, antarIds: defPlan.antarIds, muatSajaIds: [], allIds: planKruIds };
                                            if (planManifest.length > 0) {
                                                planManifest[0]._kru_ids = planKruIds;
                                                planManifest[0]._kru_set_by = `Default Armada (${planArmada})`;
                                            }
                                        }
                                    }
                                    if (planKruIds.length > 0) {
                                        tripPayload.sopir_user_id = isPlanTruk ? null : (planSplit.sopirId || planSplit.antarIds[0] || planKruIds[0] || null);
                                        tripPayload.kernek_1_user_id = planSplit.kernekIds[0] || null;
                                        tripPayload.kernek_2_user_id = planSplit.kernekIds[1] || null;
                                        tripPayload.kru_antar_ids = planSplit.antarIds;
                                        tripPayload.kru_muat_saja_ids = planSplit.muatSajaIds;
                                    }

                                    let resTrip = await fetch(`${SUPA_URL}/rest/v1/trip_pengiriman`, {
                                        method: 'POST',
                                        headers: {
                                            'apikey': SUPA_ANON_KEY,
                                            'Authorization': `Bearer ${SUPA_ANON_KEY}`,
                                            'Content-Type': 'application/json',
                                            'Prefer': 'return=representation',
                                            'x-pin-karyawan': currentLoggedPin
                                        },
                                        body: JSON.stringify(tripPayload)
                                    });
                                    if (!resTrip.ok) {
                                        console.error("Gagal POST trip Multi-Armada:", resTrip.status, await resTrip.text().catch(() => ''));
                                    }

                                    if (resTrip.ok) {
                                        let createdData = await resTrip.json();
                                        let chunkTripId = createdData?.[0]?.id;
                                        if (planIndex === 0 && chunkTripId) {
                                            createdTripId = chunkTripId;
                                            pl.createdTripId = createdTripId;
                                            saveQueueState();
                                        }
                                        if (isPlanTruk && chunkTripId && typeof window.syncSolarTrukToCashflow === 'function') {
                                            await window.syncSolarTrukToCashflow(chunkTripId, planArmada, tglTrip, 1, pl.relasi);
                                        }
                                    }
                                    planIndex++;
                                }
                                qtyOngkir = pl.forceRitCount || pl.multiArmadaPlan.reduce((sum, p) => sum + (p.rit || 1), 0);
                            } else {
                                if (isArmadaLuar) { totalChunks = 1; qtyOngkir = pl.forceRitCount || 1; }
                                else if (isTruk) { totalChunks = 1; qtyOngkir = 1; }
                                else if (pl.forceRitCount === 1) { totalChunks = 1; qtyOngkir = 1; }
                                else if (pl.forceRitCount === 2) { totalChunks = 2; qtyOngkir = 2; }
                                else if (totalKgMuatan > 1700) {
                                    totalChunks = Math.max(1, Math.ceil(totalKgMuatan / maxCap));
                                    qtyOngkir = totalChunks;
                                } else { totalChunks = 1; qtyOngkir = 1; }

                                for (let i = 0; i < totalChunks; i++) {
                                    let chunkKg = isTruk ? totalKgMuatan : (totalChunks === 1 ? totalKgMuatan : ((i === totalChunks - 1) ? (totalKgMuatan - (i * maxCap)) : maxCap));
                                    let ritNum = nextRit + i;
                                    let catatanTrip = totalChunks > 1
                                        ? (pl.catatan ? `${pl.catatan} (Rit ${ritNum})` : `${targetArmada} (Rit ${ritNum}) - ${pl.relasi}`)
                                        : (pl.catatan ? pl.catatan : `${targetArmada} (Rit ${ritNum}) - ${pl.relasi}`);
                                    let tripPayload = {
                                        tanggal: tglTrip,
                                        cabang: cabangStr,
                                        armada: targetArmada,
                                        urutan_rit: ritNum,
                                        total_kg: chunkKg,
                                        jarak_tempuh_km: 0,
                                        status_trip: initialTripStatus,
                                        catatan: catatanTrip,
                                        manifest_items: manifestItems
                                    };
                                    if (isMutasiOrInternal) {
                                        tripPayload.waktu_berangkat = nowMutasiIso;
                                        tripPayload.waktu_selesai = nowMutasiIso;
                                    }
                                    if (prefillKruIds.length > 0) {
                                        tripPayload.sopir_user_id = isTruk ? null : (prefillSplit.sopirId || prefillSplit.antarIds[0] || prefillKruIds[0] || null);
                                        tripPayload.kernek_1_user_id = prefillSplit.kernekIds[0] || null;
                                        tripPayload.kernek_2_user_id = prefillSplit.kernekIds[1] || null;
                                        tripPayload.kru_antar_ids = prefillSplit.antarIds;
                                        tripPayload.kru_muat_saja_ids = prefillSplit.muatSajaIds;
                                    }

                                    let resTrip = await fetch(`${SUPA_URL}/rest/v1/trip_pengiriman`, {
                                        method: 'POST',
                                        headers: {
                                            'apikey': SUPA_ANON_KEY,
                                            'Authorization': `Bearer ${SUPA_ANON_KEY}`,
                                            'Content-Type': 'application/json',
                                            'Prefer': 'return=representation',
                                            'x-pin-karyawan': currentLoggedPin
                                        },
                                        body: JSON.stringify(tripPayload)
                                    });
                                    if (!resTrip.ok) {
                                        console.error("Gagal POST trip pengiriman:", resTrip.status, await resTrip.text().catch(() => ''));
                                    }

                                    if (resTrip.ok) {
                                        let createdData = await resTrip.json();
                                        if (Array.isArray(createdData) && createdData[0]?.id) {
                                            let chunkTripId = createdData[0].id;
                                            if (i === 0) {
                                                createdTripId = chunkTripId;
                                                pl.createdTripId = createdTripId;
                                                saveQueueState();
                                            }
                                            if (isTruk && typeof window.syncSolarTrukToCashflow === 'function') {
                                                await window.syncSolarTrukToCashflow(chunkTripId, targetArmada, tglTrip, 1, pl.relasi);
                                            }
                                        }
                                    }
                                }
                            }

                            // Kirim Web Push Notification & Pop-up Order Masuk tertarget HANYA ke kru yang ikut mengantar (Sopir & Kernek) + monitoring ke Admin
                            if (!isMutasiOrInternal && createdTripId) {
                                let nfPush = new Intl.NumberFormat('id-ID');
                                let tarifPush = (tglTrip >= '2027-01-01') ? 15 : 10;
                                let poolPush = Math.round((parseFloat(totalKgMuatan) || 0) * tarifPush);
                                let armPushLabel = (typeof formatArmadaShortLabel === 'function') ? formatArmadaShortLabel(targetArmada) : targetArmada;
                                let kruAntarPushIds = Array.isArray(prefillSplit.antarIds) ? prefillSplit.antarIds : [];
                                let kruMuatPushIds = Array.isArray(prefillSplit.muatSajaIds) ? prefillSplit.muatSajaIds : [];
                                let totalKruBagi = Math.max(1, prefillKruIds.length || kruAntarPushIds.length);
                                let estPerOrgPush = Math.floor(poolPush / totalKruBagi);

                                let cachedUsersPush = window.tripState?.cachedUsers || [];
                                let uMapPush = {};
                                cachedUsersPush.forEach(u => { if (u && u.id) uMapPush[Number(u.id)] = u.nama; });
                                let namaKruAntarArr = [];
                                if (prefillSplit.sopirId) namaKruAntarArr.push(`${uMapPush[prefillSplit.sopirId] || 'Sopir'} (Sopir)`);
                                (prefillSplit.kernekIds || []).forEach(kid => {
                                    namaKruAntarArr.push(`${uMapPush[kid] || 'Kernek'} (Kernek)`);
                                });
                                let namaKruAntarStr = namaKruAntarArr.length > 0
                                    ? namaKruAntarArr.join(', ')
                                    : kruAntarPushIds.map(id => uMapPush[id] || `Kru #${id}`).join(', ');
                                let namaKruMuatStr = kruMuatPushIds.map(id => uMapPush[id] || `Kru #${id}`).join(', ');
                                let deepUrl = `./?go=driver&trip=${createdTripId}`;

                                if (typeof window.kirimPushNotifCBL === 'function') {
                                    if (kruAntarPushIds.length > 0) {
                                        window.kirimPushNotifCBL({
                                            targetUserIds: kruAntarPushIds,
                                            title: `🚚 Order Kirim: ${pl.relasi || 'Konsumen'} (${nfPush.format(totalKgMuatan)} Kg)`,
                                            body: `${armPushLabel} (${cabangStr}) · Kru: ${namaKruAntarStr} · Est. +Rp ${nfPush.format(estPerOrgPush)}/org`,
                                            tag: `order-${createdTripId}`,
                                            url: deepUrl
                                        });
                                    } else {
                                        window.kirimPushNotifCBL({
                                            targetRoles: isTargetTrukArmada ? ['kernek'] : ['sopir', 'kernek'],
                                            title: `🚚 Order Kirim Baru: ${pl.relasi || 'Konsumen'} (${nfPush.format(totalKgMuatan)} Kg)`,
                                            body: isTargetTrukArmada
                                                ? `${armPushLabel} (Sopir Pak Agus) · Pool Kru Rp ${nfPush.format(poolPush)} — Tap untuk pilih Kernek & Mulai Antar!`
                                                : `${armPushLabel} (${cabangStr}) · Pool Insentif Rp ${nfPush.format(poolPush)} — Tap untuk pilih kru & Mulai Antar!`,
                                            tag: `order-${createdTripId}`,
                                            url: deepUrl
                                        });
                                    }

                                    let pakanAggNotif = {};
                                    (Array.isArray(manifestItems) ? manifestItems : []).forEach(m => {
                                        let pkName = String(m?.pakan || m?.nama || '').trim();
                                        let pkQty = parseFloat(m?.qty) || 0;
                                        if (!pkName || pkQty <= 0) return;
                                        pakanAggNotif[pkName] = (pakanAggNotif[pkName] || 0) + pkQty;
                                    });
                                    let ongkirNotifVal = parseFloat(String(pl.ongkir || '0').replace(/[^0-9]/g, '')) || 0;
                                    let ongkirNotifStr = ongkirNotifVal > 0 ? `Ongkir: Rp ${nfPush.format(ongkirNotifVal)}` : 'Ongkir: Rp 0';
                                    let rincianPakanNotif = Object.entries(pakanAggNotif)
                                        .map(([nm, q]) => `${nm}: ${nfPush.format(Math.round(q))} Kg`)
                                        .join(', ');
                                    let bodyAdminNotif = rincianPakanNotif
                                        ? `${rincianPakanNotif}\nTotal: ${nfPush.format(totalKgMuatan)} Kg · ${ongkirNotifStr} · ${armPushLabel}`
                                        : `Total: ${nfPush.format(totalKgMuatan)} Kg · ${ongkirNotifStr} · ${armPushLabel}`;

                                    window.kirimPushNotifCBL({
                                        targetRoles: ['admin'],
                                        excludeUserId: window.activeUserId || null,
                                        title: `Order Keluar (${cabangStr}): ${pl.relasi || 'Konsumen'}`,
                                        body: bodyAdminNotif,
                                        tag: `admin-order-${createdTripId}`,
                                        url: './'
                                    });
                                }

                                // Broadcast realtime untuk pop-up Order Masuk ala Gojek HANYA di HP kru pengantar (kruAntarPushIds)
                                if (typeof broadcastRealtimeUpdate === 'function' && kruAntarPushIds.length > 0) {
                                    broadcastRealtimeUpdate({
                                        tipe: 'ORDER_MASUK_KRU',
                                        tripId: createdTripId,
                                        relasi: pl.relasi || 'Konsumen',
                                        cabang: cabangStr,
                                        totalKg: totalKgMuatan,
                                        armada: targetArmada,
                                        armadaLabel: armPushLabel,
                                        kruAntarIds: kruAntarPushIds,
                                        kruAntarLabel: namaKruAntarStr,
                                        kruMuatLabel: namaKruMuatStr,
                                        estPerOrg: estPerOrgPush,
                                        poolRp: poolPush,
                                        petugas: pl.petugas || activeUser || 'Petugas',
                                        tanggal: tglTrip,
                                        timestamp: Date.now()
                                    });
                                }
                            }
                        } catch (errTrip) {
                            console.error("Gagal catat trip pengiriman armada:", errTrip);
                        }
                    }

                    return { targetArmada, createdTripId, qtyOngkir };
                }

                function isInternalMutasiAtauGilingPayload(cabangStr, pl) {
                    let relLow = String((pl && pl.relasi) || '').trim().toLowerCase();
                    let catLow = String((pl && pl.catatan) || '').toLowerCase();
                    let hashLow = String((pl && pl.hashStr) || '').toLowerCase();
                    let cabClean = String(cabangStr || '').trim().toUpperCase();
                    if (['kandang', 'kandang pm', 'kandang spn', 'kandang rph', 'spn', 'pm', 'rph', 'pembibitan', 'cibulakan', 'gudang', 'gudang pm', 'gudang spn', 'gudang rph', 'mutasi'].includes(relLow)) return true;
                    if (relLow.startsWith('koreksi') || hashLow.startsWith('koreksi_') || hashLow.startsWith('potong_') || hashLow.startsWith('reject_')) return true;
                    if (catLow.includes('[auto mutasi]') || catLow.includes('koreksi mandiri')) return true;
                    if (cabClean === 'SPN' && (relLow === 'rl' || relLow === 'rd' || relLow === 'laktasi' || relLow === 'darbun' || /^(rl|rd)\s+/.test(relLow))) return true;
                    return false;
                }

                function normalisasiBatchKeys(rows) {
                    if (!Array.isArray(rows) || rows.length <= 1) return rows;
                    let allKeys = [];
                    let seen = new Set();
                    rows.forEach(r => {
                        if (!r || typeof r !== 'object') return;
                        Object.keys(r).forEach(k => {
                            if (!seen.has(k)) {
                                seen.add(k);
                                allKeys.push(k);
                            }
                        });
                    });
                    return rows.map(r => {
                        if (!r || typeof r !== 'object') return r;
                        let out = {};
                        allKeys.forEach(k => {
                            out[k] = Object.prototype.hasOwnProperty.call(r, k) && r[k] !== undefined ? r[k] : null;
                        });
                        return out;
                    });
                }

                function bangunRowsPayload(pl, cabangStr, urlSJ, targetArmada, createdTripId, qtyOngkir, urlFotoTruk = "-") {
                    let supabaseRows = [];
                    let cashflowRows = [];
                    let pendingDompetItems = [];
                    let totalKgBongkar = 0;
                    let isInternalNonJual = isInternalMutasiAtauGilingPayload(cabangStr, pl);
                    let isReturKonsumen = (pl.status === "Masuk" && !isInternalNonJual && Boolean(pl.kode_do_asal || (pl.returMeta && pl.returMeta.kode_do_asal)));

                    for (let pakanName in pl.items) {
                        let itemQty = pl.items[pakanName];
                        let detail = pl.detail_items ? pl.detail_items[pakanName] : null;
                        let harga_jual_sistem = detail ? (Number(detail.harga) || 0) : 0;
                        let harga = 0;
                        if (pl.status === "Keluar" && !isInternalNonJual) {
                            harga = harga_jual_sistem;
                        } else if (isReturKonsumen && harga_jual_sistem > 0) {
                            harga = harga_jual_sistem;
                        }
                        let hppSatVal = (pl.status === "Masuk" && detail && Number(detail.hpp_satuan) > 0) ? Number(detail.hpp_satuan) : 0;
                        let satuan = detail ? (detail.satuan || 'Kg') : 'Kg';

                        totalKgBongkar += parseFloat(itemQty) || 0;

                        let extraCatatan = (pl.catatan || "").replace(/\[AMBIL SENDIRI.*?\]|\[KIRIM.*?\]|\[MULTI-ARMADA:.*?\]/gi, '').trim();
                        if (pl.status === "Masuk" && pl.ongkir) extraCatatan += ` (Supplier: ${pl.ongkir})`;
                        if (urlSJ && urlSJ !== "-") extraCatatan += `\nLink SJ: ${urlSJ}`;
                        if (urlFotoTruk && urlFotoTruk !== "-") extraCatatan += `\nLink Foto Truk: ${urlFotoTruk}`;

                        let rowObj = {
                            tanggal: pl.tanggal || new Date().toISOString().split('T')[0],
                            waktu_input: new Date().toISOString(),
                            petugas: pl.petugas || 'Admin',
                            cabang: cabangStr,
                            status: pl.status || 'Keluar',
                            relasi: pl.relasi || '-',
                            alamat: pl.alamat || '-',
                            ekor: pl.ekor || 0,
                            pakan: pakanName,
                            qty: itemQty,
                            satuan: satuan,
                            harga_satuan: harga,
                            catatan: extraCatatan.trim(),
                            blok: pl.blok_penyimpanan || null,
                            hash_str: pl.hashStr + '_' + pakanName,
                            device_id: pl.device_id || null,
                            po_id: pl.po_id || null,
                            target_batch_id: detail && detail.target_batch_id ? detail.target_batch_id : null,
                            armada: (pl.status === "Masuk") ? (String(pl.nopol_masuk || '').trim() || null) : (targetArmada || null),
                            trip_id: createdTripId || null,
                            kode_do: (pl.status === "Keluar" && !isInternalNonJual) ? (pl.kode_do || null) : null,
                            kode_do_asal: isReturKonsumen ? (pl.kode_do_asal || (pl.returMeta && pl.returMeta.kode_do_asal) || null) : null,
                            tier_harga: detail && detail.tier ? detail.tier : null
                        };
                        if (hppSatVal > 0) rowObj.hpp_satuan = hppSatVal;
                        supabaseRows.push(rowObj);
                    }

                    // AUTO MUTASI GILINGAN SPN (RL / RD)
                    let relasiUpper = String(pl.relasi || "").toUpperCase().trim();
                    let isKoreksi = String(pl.hashStr || "").startsWith("KOREKSI_") || String(pl.catatan || "").toLowerCase().includes("koreksi mandiri");
                    let isGilinganSpn = (cabangStr === 'SPN' || pl.lokasi === '/spn') &&
                                        pl.status === 'Keluar' &&
                                        !isKoreksi &&
                                        !String(pl.hashStr || "").includes('_GILING_') &&
                                        (relasiUpper.includes('RL') || relasiUpper.includes('RD') || relasiUpper.includes('LAKTASI') || relasiUpper.includes('DARBUN'));

                    if (isGilinganSpn && totalKgBongkar > 0) {
                        let isRL = relasiUpper.includes('RL') || relasiUpper.includes('LAKTASI');
                        let pakanJadi = isRL ? 'Ransum Laktasi' : 'Ransum Darbun';
                        let relasiSapi = isRL ? 'Laktasi' : 'Bunting';
                        let baseHash = pl.hashStr || ('GILING_' + Date.now());
                        let gilingTemplates = [
                            { cabang: 'SPN', status: 'Masuk', relasi: 'SPN', catatan: '[Auto Mutasi] [Hasil Giling] Masuk Gudang SPN', blok: pl.blok_penyimpanan || null, suffix: '_GILING_IN' },
                            { cabang: 'SPN', status: 'Keluar', relasi: 'Kandang', catatan: '[Auto Mutasi] Mutasi kirim ke Kandang SPN', blok: pl.blok_penyimpanan || null, suffix: '_GILING_TRF_OUT' },
                            { cabang: 'Kandang SPN', status: 'Masuk', relasi: 'Kandang', catatan: '[Auto Mutasi] Diterima di Kandang SPN', blok: null, suffix: '_GILING_TRF_IN' },
                            { cabang: 'Kandang SPN', status: 'Keluar', relasi: relasiSapi, catatan: 'Pemakaian konsumsi pakan sapi ' + relasiSapi, blok: null, suffix: '_GILING_SAPI_OUT' }
                        ];
                        gilingTemplates.forEach(gt => {
                            supabaseRows.push({
                                tanggal: pl.tanggal || new Date().toISOString().split('T')[0],
                                waktu_input: new Date().toISOString(),
                                petugas: pl.petugas || 'Admin',
                                cabang: gt.cabang,
                                status: gt.status,
                                relasi: gt.relasi,
                                alamat: pl.alamat || '-',
                                ekor: pl.ekor || 0,
                                pakan: pakanJadi,
                                qty: totalKgBongkar,
                                satuan: 'Kg',
                                harga_satuan: 0,
                                catatan: gt.catatan,
                                blok: gt.blok,
                                hash_str: baseHash + gt.suffix,
                                device_id: pl.device_id || null,
                                po_id: pl.po_id || null,
                                target_batch_id: null,
                                armada: (pl.status === "Masuk") ? (String(pl.nopol_masuk || '').trim() || null) : (targetArmada || null),
                                trip_id: createdTripId || null,
                                kode_do: null,
                                kode_do_asal: null,
                                tier_harga: null
                            });
                        });
                    }

                    // ONGKIR (KHUSUS KELUAR & NOMINAL > 0)
                    let ongkirVal = parseFloat(String(pl.ongkir || "0").replace(/[^0-9]/g, ''));
                    if (ongkirVal > 0 && pl.status === "Keluar") {
                        let ritQty = pl.forceRitCount || qtyOngkir || 1;
                        let hargaSatuanOngkir = (ritQty > 1) ? Math.round(ongkirVal / ritQty) : ongkirVal;
                        let ongkirCatatanParts = [];
                        if (targetArmada && targetArmada !== 'Ambil Mandiri') {
                            ongkirCatatanParts.push(`[KIRIM ${targetArmada}]`);
                        }
                        if (Array.isArray(pl.multiArmadaPlan) && pl.multiArmadaPlan.length > 0) {
                            let planSummary = pl.multiArmadaPlan.map(p => `${p.label || p.armada} ${Number(p.kg).toLocaleString('id-ID')} Kg`).join(', ');
                            ongkirCatatanParts.push(`[MULTI-ARMADA: ${planSummary}]`);
                        }
                        let ongkirCatatan = ongkirCatatanParts.length > 0 ? ongkirCatatanParts.join(' ') : 'Biaya Pengiriman';
                        supabaseRows.push({
                            tanggal: pl.tanggal || new Date().toISOString().split('T')[0],
                            waktu_input: new Date().toISOString(),
                            petugas: pl.petugas || 'Admin',
                            cabang: cabangStr,
                            status: pl.status || 'Keluar',
                            relasi: pl.relasi || '-',
                            alamat: pl.alamat || '-',
                            ekor: 0,
                            pakan: 'Ongkir Pengiriman',
                            qty: ritQty,
                            satuan: 'Rit',
                            harga_satuan: hargaSatuanOngkir,
                            catatan: ongkirCatatan,
                            blok: null,
                            hash_str: (pl.hashStr || '') + '_ONGKIR',
                            device_id: pl.device_id || null,
                            po_id: pl.po_id || null,
                            target_batch_id: null,
                            armada: (pl.status === "Masuk") ? (String(pl.nopol_masuk || '').trim() || null) : (targetArmada || null),
                            trip_id: createdTripId || null,
                            kode_do: (!isInternalNonJual ? (pl.kode_do || null) : null),
                            kode_do_asal: null,
                            tier_harga: null
                        });

                        let armCheck = (targetArmada || '').toLowerCase();
                        if (armCheck.includes('sewa') || armCheck.includes('luar') || armCheck.includes('ekspedisi') || armCheck.includes('doyok') || armCheck.includes('uje')) {
                            let matchNama = targetArmada.match(/\((.*?)\)/);
                            let namaSupirLuar = matchNama ? matchNama[1] : targetArmada;
                            let cfTgl = pl.tanggal || new Date().toISOString().split('T')[0];
                            let cfKet = `Bayar Ongkir Pengantaran ${pl.relasi} via Supir Luar (${namaSupirLuar})` + (createdTripId ? ` [TRIP:${createdTripId}]` : '');
                            let cfRelasi = `Supir Luar (${namaSupirLuar})`;
                            cashflowRows.push({
                                tanggal: cfTgl,
                                jenis: "Keluar",
                                metode: "Cash",
                                kategori: "OPR Ekspedisi Pakan",
                                relasi: cfRelasi,
                                nominal: ongkirVal,
                                diskon: 0,
                                keterangan: cfKet,
                                bukti_url: "-",
                                petugas: pl.petugas || 'Admin'
                            });

                            pendingDompetItems.push({
                                kategori: 'OPR Ekspedisi Pakan',
                                tanggal: cfTgl,
                                nominal: ongkirVal,
                                keterangan: cfKet,
                                relasi: cfRelasi,
                                cabangStr: cabangStr,
                                petugas: pl.petugas || 'Admin',
                                buktiUrl: urlSJ
                            });
                        }
                    }

                    // BONGKAR MUAT (CASH OUT)
                    if (pl.uangBongkar) {
                        let bmTgl = pl.tanggal || new Date().toISOString().split('T')[0];
                        let tarifBm = getTarifBongkarMuatPerKg(pl.lokasi || cabangStr, bmTgl);
                        let biayaBongkar = Math.round(totalKgBongkar * tarifBm);
                        let bmRelasi = "Kuli Gudang " + cabangStr;
                        let ketBongkarCF = formatKeteranganBongkarMuat(pl.items, pl.detail_items, totalKgBongkar, false);
                        let ketBongkarDompet = formatKeteranganBongkarMuat(pl.items, pl.detail_items, totalKgBongkar, true);
                        cashflowRows.push({
                            tanggal: bmTgl,
                            jenis: "Keluar",
                            metode: "Cash",
                            kategori: "Bongkar Muat",
                            relasi: bmRelasi,
                            nominal: biayaBongkar,
                            diskon: 0,
                            keterangan: ketBongkarCF,
                            bukti_url: urlSJ,
                            petugas: pl.petugas || 'Admin'
                        });

                        pendingDompetItems.push({
                            kategori: 'Bongkar Muat',
                            tanggal: bmTgl,
                            nominal: biayaBongkar,
                            keterangan: ketBongkarDompet,
                            relasi: bmRelasi,
                            cabangStr: cabangStr,
                            petugas: pl.petugas || 'Wildan',
                            buktiUrl: urlSJ
                        });
                    }

                    // OPR EKSPEDISI TRUK KANTOR (D 8749 UA: SJM Rp 600.000/rit, KF Rp 100/kg -> Cashflow & Dompet Rembes)
                    if (pl.oprEkspedisi && Number(pl.oprEkspedisi.nominal) > 0) {
                        let oprTgl = pl.tanggal || new Date().toISOString().split('T')[0];
                        let oprNom = Math.round(Number(pl.oprEkspedisi.nominal) || 0);
                        let oprRelasi = 'D 8749 UA (Truk)';
                        let oprKet = pl.oprEkspedisi.keterangan || `OPR Ekspedisi Truk Kantor (${cabangStr})`;
                        cashflowRows.push({
                            tanggal: oprTgl,
                            jenis: "Keluar",
                            metode: "Cash",
                            kategori: "OPR Ekspedisi",
                            relasi: oprRelasi,
                            nominal: oprNom,
                            diskon: 0,
                            keterangan: oprKet,
                            bukti_url: urlSJ,
                            petugas: pl.petugas || 'Admin'
                        });

                        pendingDompetItems.push({
                            kategori: 'OPR Ekspedisi',
                            tanggal: oprTgl,
                            nominal: oprNom,
                            keterangan: oprKet,
                            relasi: oprRelasi,
                            cabangStr: cabangStr,
                            petugas: pl.petugas || 'Wildan',
                            buktiUrl: urlSJ
                        });
                    }

                    supabaseRows = normalisasiBatchKeys(supabaseRows);
                    cashflowRows = normalisasiBatchKeys(cashflowRows);
                    return { supabaseRows, cashflowRows, pendingDompetItems };
                }

                async function terapkanGugurGrosirDOAsal(returMeta, tglRetur) {
                    if (!returMeta || !returMeta.gugurGrosir || !Array.isArray(returMeta.upgradeItems) || returMeta.upgradeItems.length === 0) return;
                    let pinHeader = (typeof currentLoggedPin !== 'undefined' && currentLoggedPin) ? currentLoggedPin : '1234';
                    let tglLabel = tglRetur || new Date().toISOString().split('T')[0];

                    for (let upg of returMeta.upgradeItems) {
                        if (!upg || !upg.id) continue;
                        let catLama = String(upg.catatanLama || '').trim();
                        let tagGugur = `[Grosir Gugur->Reguler krn Retur ${tglLabel}]`;
                        let catBaru = catLama.includes('[Grosir Gugur') ? catLama : (catLama ? `${catLama} ${tagGugur}` : tagGugur);
                        let resUpd = await fetch(`${SUPA_URL}/rest/v1/transaksi_pakan?id=eq.${upg.id}`, {
                            method: 'PATCH',
                            headers: {
                                'apikey': SUPA_ANON_KEY,
                                'Authorization': `Bearer ${SUPA_ANON_KEY}`,
                                'Content-Type': 'application/json',
                                'Prefer': 'return=minimal',
                                'x-pin-karyawan': pinHeader
                            },
                            body: JSON.stringify({
                                harga_satuan: upg.hargaBaru,
                                tier_harga: 'REGULER',
                                catatan: catBaru
                            })
                        });
                        if (!resUpd.ok) {
                            let errTxt = await resUpd.text().catch(() => '');
                            throw new Error(`Gagal update harga DO asal #${upg.id}: ${errTxt}`);
                        }
                    }
                }

                async function prosesSatuPayloadAntrean(pl, saveQueueState, badge, signal) {
                    let cabangStr = (typeof getCabangKodeFromLokasi === 'function')
                        ? getCabangKodeFromLokasi(pl.lokasi)
                        : ({ '/pm': 'PM', '/spn': 'SPN', '/rph': 'RPH', '/kandang': 'Kandang PM', '/spn_kandang': 'Kandang SPN' }[pl.lokasi] || 'PM');

                    // TAHAP 1: Upload Berkas / Foto SJ & Slot 2 Foto Truk (lewati jika sudah ter-upload atau pakai link bersama)
                    let urlSJ = pl.urlSJPasti || pl.reusedUrlSJ || "-";
                    let urlFotoTruk = pl.urlFotoTrukPasti || "-";

                    let needUploadSJ = Boolean(pl.fileSJ && pl.fileSJ.base64 && !pl.sjUploadedDone);
                    let needUploadTruk = Boolean(pl.fileFotoTruk && pl.fileFotoTruk.base64 && !pl.trukUploadedDone);

                    if (needUploadSJ || needUploadTruk) {
                        let isGilingan = (pl.status === 'Keluar' && pl.lokasi === '/spn');
                        let targetFolder = pl.targetFolderSJPasti;
                        let namaFileSJ = pl.namaFileSJPasti;
                        let namaFileTruk = pl.namaFileTrukPasti;

                        if (!targetFolder || (needUploadSJ && !namaFileSJ) || (needUploadTruk && !namaFileTruk)) {
                            let dSJ = pl.tanggal ? new Date(pl.tanggal) : new Date();
                            let dd = ("0" + dSJ.getDate()).slice(-2);
                            let mm = ("0" + (dSJ.getMonth() + 1)).slice(-2);
                            let yyyy = dSJ.getFullYear().toString();
                            let yy = yyyy.slice(-2);
                            let now = new Date();
                            let jamMenit = ("0" + now.getHours()).slice(-2) + ("0" + now.getMinutes()).slice(-2);
                            let uniqueCode = (Date.now() % 1000).toString().padStart(3, '0');
                            let arrPakan = [];
                            for (let namaPkn in pl.items) {
                                let sNama = (typeof singkatNamaPakan === 'function') ? singkatNamaPakan(namaPkn) : namaPkn.slice(0, 4);
                                arrPakan.push(`${sNama}${Math.round(parseFloat(pl.items[namaPkn]) || 0)}`);
                            }
                            let pakanRingkas = arrPakan.length > 2 ? (arrPakan.slice(0, 2).join('_') + '_dll') : (arrPakan.join('_') || 'PAKAN');

                            if (isGilingan) {
                                targetFolder = 'bukti_giling';
                                let rawNamaGiling = `GILING_${cabangStr}_${dd}${mm}${yy}_${pakanRingkas}_${jamMenit}_${uniqueCode}`;
                                namaFileSJ = rawNamaGiling.replace(/[^a-zA-Z0-9]/g, '_') + '.jpg';
                            } else {
                                let nopolClean = String(pl.nopol_masuk || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
                                let folderKeyParts = [dd, cabangStr.replace(/[^A-Za-z0-9]/g, ''), pakanRingkas.replace(/[^A-Za-z0-9_]/g, '')];
                                if (nopolClean) folderKeyParts.push(nopolClean);
                                folderKeyParts.push(`${jamMenit}${uniqueCode}`);
                                let folderPaket = folderKeyParts.filter(Boolean).join('_').replace(/[^A-Za-z0-9_]/g, '_');
                                targetFolder = `bukti_masuk/${yyyy}-${mm}/${folderPaket}`;
                                namaFileSJ = `SJ_${dd}-${mm}-${yyyy}_${folderPaket}.jpg`;
                                namaFileTruk = `TRUK_${dd}-${mm}-${yyyy}_${folderPaket}.jpg`;
                            }
                            pl.targetFolderSJPasti = targetFolder;
                            if (needUploadSJ) pl.namaFileSJPasti = namaFileSJ;
                            if (needUploadTruk) pl.namaFileTrukPasti = namaFileTruk;
                        }

                        if (needUploadSJ) {
                            let namaTeksUI = isGilingan ? "Catatan Giling" : "Surat Jalan";
                            if (badge) badge.innerHTML = `<span class="material-symbols-outlined icon-spin" style="font-size:16px; vertical-align:middle;">sync</span> Upload ${namaTeksUI}...`;
                            let actualUrl = await uploadGambarKeSupabase(pl.fileSJ.base64, pl.fileSJ.mime, targetFolder, namaFileSJ);
                            if (!actualUrl || actualUrl === 'Gagal_Upload') {
                                throw new Error(`Gagal mengunggah foto ${namaTeksUI}`);
                            }
                            urlSJ = actualUrl;
                            pl.urlSJPasti = actualUrl;
                            pl.sjUploadedDone = true;
                            delete pl.fileSJ;
                            saveQueueState();
                        }

                        if (needUploadTruk) {
                            if (badge) badge.innerHTML = `<span class="material-symbols-outlined icon-spin" style="font-size:16px; vertical-align:middle;">sync</span> Upload Foto Truk/Muatan...`;
                            let actualUrlTruk = await uploadGambarKeSupabase(pl.fileFotoTruk.base64, pl.fileFotoTruk.mime, targetFolder, namaFileTruk || 'truk_muatan.jpg');
                            if (!actualUrlTruk || actualUrlTruk === 'Gagal_Upload') {
                                throw new Error('Gagal mengunggah Foto Truk/Muatan');
                            }
                            urlFotoTruk = actualUrlTruk;
                            pl.urlFotoTrukPasti = actualUrlTruk;
                            pl.trukUploadedDone = true;
                            delete pl.fileFotoTruk;
                            saveQueueState();
                        }

                        if (badge) badge.innerHTML = `<span class="material-symbols-outlined icon-spin" style="font-size:16px; vertical-align:middle;">sync</span> Menyimpan Data...`;
                    }

                    // TAHAP 2: Catat Trip Armada (jika belum dibuat)
                    let tripInfo = await catatTripPengirimanPayload(pl, cabangStr, saveQueueState);

                    // TAHAP 3: Uraikan Baris Pakan, Cashflow, dan Dompet
                    let { supabaseRows, cashflowRows, pendingDompetItems } = bangunRowsPayload(
                        pl, cabangStr, urlSJ, tripInfo.targetArmada, tripInfo.createdTripId, tripInfo.qtyOngkir, urlFotoTruk
                    );

                    // TAHAP 4: Insert ke transaksi_pakan (jika belum pakanSynced)
                    if (supabaseRows.length > 0 && !pl.pakanSynced) {
                        pl._firstPostTs = pl._firstPostTs || Date.now();
                        saveQueueState();

                        let resPakan = await fetch(`${SUPA_URL}/rest/v1/transaksi_pakan`, {
                            method: 'POST',
                            headers: {
                                'apikey': SUPA_ANON_KEY,
                                'Authorization': `Bearer ${SUPA_ANON_KEY}`,
                                'Content-Type': 'application/json',
                                'Prefer': 'return=minimal',
                                'x-pin-karyawan': currentLoggedPin
                            },
                            body: JSON.stringify(supabaseRows),
                            signal: signal
                        });

                        if (resPakan.ok) {
                            pl.pakanSynced = true;
                            saveQueueState();
                            await cekUpdateStatusPOLinked([pl]);
                            if (pl.returMeta && pl.returMeta.gugurGrosir && !pl.returUpgradeSynced) {
                                await terapkanGugurGrosirDOAsal(pl.returMeta, pl.tanggal);
                                pl.returUpgradeSynced = true;
                                saveQueueState();
                            }
                            if (typeof broadcastRealtimeUpdate === 'function') {
                                broadcastRealtimeUpdate(pl);
                            }
                        } else if (resPakan.status === 409) {
                            let errText409 = await resPakan.text().catch(() => 'Duplicate unique_hash_str (409)');
                            let ver = await verifikasiPakanSudahAda(pl, supabaseRows);
                            if (ver.exists && ver.isOurRecentRetry) {
                                console.warn("Retry jaringan terverifikasi sudah masuk di server:", ver.existingRow);
                                pl.pakanSynced = true;
                                saveQueueState();
                                await cekUpdateStatusPOLinked([pl]);
                                if (pl.returMeta && pl.returMeta.gugurGrosir && !pl.returUpgradeSynced) {
                                    await terapkanGugurGrosirDOAsal(pl.returMeta, pl.tanggal);
                                    pl.returUpgradeSynced = true;
                                    saveQueueState();
                                }
                            } else {
                                let jamDup = ver.existingRow && ver.existingRow.waktu_input
                                    ? new Date(ver.existingRow.waktu_input).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })
                                    : '-';
                                let petDup = (ver.existingRow && ver.existingRow.petugas) || '-';
                                let msgDup = ver.exists
                                    ? `Duplikat Hash (unique_hash_str): Transaksi identik sudah ada di server (pukul ${jamDup} oleh ${petDup}).`
                                    : `Ditolak Server (HTTP 409): ${errText409}`;
                                karantinaPayloadGagal(pl, 'DUPLICATE_HASH', msgDup);
                                return { quarantined: true };
                            }
                        } else if (resPakan.status === 400 || resPakan.status === 401 || resPakan.status === 403) {
                            let errText = await resPakan.text().catch(() => `HTTP ${resPakan.status}`);
                            karantinaPayloadGagal(pl, 'SERVER_REJECT', `Ditolak Server (HTTP ${resPakan.status}): ${errText}`);
                            return { quarantined: true };
                        } else {
                            let errObj = await resPakan.json().catch(() => ({}));
                            throw new Error("Pakan Error: " + (errObj.message || `HTTP ${resPakan.status}`));
                        }
                    }

                    // TAHAP 5: Insert ke cashflow (Ongkir Luar / Bongkar Muat)
                    if (cashflowRows.length > 0 && !pl.cfSynced) {
                        let resCF = await fetch(`${SUPA_URL}/rest/v1/cashflow`, {
                            method: 'POST',
                            headers: {
                                'apikey': SUPA_ANON_KEY,
                                'Authorization': `Bearer ${SUPA_ANON_KEY}`,
                                'Content-Type': 'application/json',
                                'Prefer': 'return=representation',
                                'x-pin-karyawan': currentLoggedPin
                            },
                            body: JSON.stringify(cashflowRows),
                            signal: signal
                        });

                        if (resCF.ok) {
                            let insertedCfRows = await resCF.json().catch(() => []);
                            pl.cfSynced = true;
                            if (Array.isArray(insertedCfRows)) {
                                pl.createdCashflowIdsByKat = pl.createdCashflowIdsByKat || {};
                                insertedCfRows.forEach(r => {
                                    if (r && r.kategori && r.id) {
                                        pl.createdCashflowIdsByKat[r.kategori] = r.id;
                                    }
                                });
                                let bmRow = insertedCfRows.find(r => r && r.kategori === 'Bongkar Muat');
                                if (bmRow && bmRow.id) pl.createdCashflowId = bmRow.id;
                            }
                            saveQueueState();
                            if (typeof broadcastRealtimeUpdate === 'function') {
                                for (let cfRow of cashflowRows) { broadcastRealtimeUpdate(cfRow); }
                            }
                        } else if (resCF.status === 400 || resCF.status === 401 || resCF.status === 403 || resCF.status === 409) {
                            let errCfText = await resCF.text().catch(() => `HTTP ${resCF.status}`);
                            karantinaPayloadGagal(pl, 'CASHFLOW_REJECT', `Pakan masuk, tapi GAGAL catat Cashflow Bongkar Muat (HTTP ${resCF.status}): ${errCfText}`);
                            return { quarantined: true };
                        } else {
                            let errCfObj = await resCF.json().catch(() => ({}));
                            throw new Error("Cashflow Error: " + (errCfObj.message || `HTTP ${resCF.status}`));
                        }
                    }

                    // TAHAP 6: Auto-sync Bongkar Muat, OPR Ekspedisi Truk Kantor & OPR Ekspedisi Pakan ke Dompet Rembes
                    if (pendingDompetItems.length > 0 && !pl.dompetSynced) {
                        for (let item of pendingDompetItems) {
                            let syncFn = (item.kategori === 'OPR Ekspedisi Pakan')
                                ? (typeof syncEkspedisiLuarKeDompet === 'function' ? syncEkspedisiLuarKeDompet : null)
                                : (item.kategori === 'OPR Ekspedisi'
                                    ? (typeof syncTransaksiKeDompet === 'function' ? syncTransaksiKeDompet : null)
                                    : (typeof syncBongkarMuatKeDompet === 'function' ? syncBongkarMuatKeDompet : null));
                            if (!syncFn) continue;

                            let matchedCfId = (pl.createdCashflowIdsByKat && pl.createdCashflowIdsByKat[item.kategori])
                                || (item.kategori === 'Bongkar Muat' ? (pl.createdCashflowId || null) : null);
                            let resDompet = await syncFn({ ...item, cashflowId: matchedCfId });
                            if (resDompet && resDompet.ok === false) {
                                if (resDompet.status === 400 || resDompet.status === 401 || resDompet.status === 403) {
                                    karantinaPayloadGagal(pl, 'DOMPET_REJECT', `Pakan & Cashflow masuk, tapi GAGAL sync Dompet Rembes: ${resDompet.error}`);
                                    return { quarantined: true };
                                }
                                throw new Error("Dompet Rembes Error: " + (resDompet.error || 'Gagal koneksi'));
                            }
                        }
                        pl.dompetSynced = true;
                        saveQueueState();
                    }

                    // TAHAP 7: Catat SEMUA laporan (Keluar, Masuk, Ambil Sendiri, Mutasi, & Keranjang/Batch) ke Pusat Pesan & Log (app_inbox_logs)
                    if (!pl.inboxLogged && typeof window.catatInboxLogCBL === 'function') {
                        try {
                            let nfIL = new Intl.NumberFormat('id-ID');
                            let rincianArr = [];
                            let totKgIL = 0;
                            for (let pkNm in (pl.items || {})) {
                                let qv = parseFloat(pl.items[pkNm]) || 0;
                                if (qv > 0) {
                                    totKgIL += qv;
                                    rincianArr.push(`${pkNm}: ${nfIL.format(Math.round(qv))} Kg`);
                                }
                            }
                            if (rincianArr.length > 0) {
                                let relCleanLower = String(pl.relasi || '').trim().toLowerCase();
                                let kelompokTernakSet = ['kapalang', 'dewasa', 'jantan', 'laktasi', 'bunting', 'pedet', 'dara', 'kering', 'lokal', 'domba'];
                                let isKandangLog = (pl.status !== 'Masuk') && (
                                    pl.lokasi === '/kandang' ||
                                    pl.lokasi === '/spn_kandang' ||
                                    String(cabangStr || '').toLowerCase().includes('kandang') ||
                                    kelompokTernakSet.includes(relCleanLower)
                                );
                                let stLabel = (pl.status === 'Masuk')
                                    ? 'Barang Masuk'
                                    : (isKandangLog ? 'Pemakaian Pakan' : 'Order Keluar');
                                let relLbl = pl.relasi || (pl.status === 'Masuk' ? (pl.ongkir || 'Supplier') : 'Konsumen');
                                let armTargetIL = (tripInfo && tripInfo.targetArmada) ? tripInfo.targetArmada : (pl.armada || '');
                                let armInfo = armTargetIL
                                    ? ((typeof formatArmadaShortLabel === 'function') ? formatArmadaShortLabel(armTargetIL) : armTargetIL)
                                    : (pl.nopol_masuk ? `Nopol ${pl.nopol_masuk}` : (isKandangLog ? 'Pemakaian Kandang' : (pl.status === 'Keluar' ? 'Ambil Sendiri / Non-Armada' : 'Gudang')));
                                let ongkirIL = (pl.status === 'Keluar' && !isKandangLog) ? (parseFloat(String(pl.ongkir || '0').replace(/[^0-9]/g, '')) || 0) : 0;
                                let line2 = isKandangLog
                                    ? `Total: ${nfIL.format(Math.round(totKgIL))} Kg · ${cabangStr}`
                                    : (pl.status === 'Keluar'
                                        ? `Total: ${nfIL.format(Math.round(totKgIL))} Kg · Ongkir: Rp ${nfIL.format(ongkirIL)} · ${armInfo}`
                                        : `Total: ${nfIL.format(Math.round(totKgIL))} Kg · ${armInfo}${pl.ongkir ? ` · Dari: ${pl.ongkir}` : ''}`);
                                window.catatInboxLogCBL({
                                    kategori: isKandangLog ? 'PEMAKAIAN' : 'ORDER',
                                    judul: `${stLabel} (${cabangStr}): ${relLbl}`,
                                    pesan: `${rincianArr.join(', ')}\n${line2}`,
                                    pengirim: pl.petugas || activeUser || 'Petugas',
                                    relasi: relLbl,
                                    meta: { status: pl.status || 'Keluar', cabang: cabangStr, total_kg: Math.round(totKgIL), ongkir: ongkirIL, armada: armInfo, is_pemakaian: isKandangLog }
                                });
                            }
                            pl.inboxLogged = true;
                            saveQueueState();
                        } catch (eIL) {
                            console.warn('Gagal catat log order ke app_inbox_logs (non-fatal):', eIL);
                        }
                    }

                    return { quarantined: false };
                }

                let uploadAbortController = null;
                let backoffDelayPWA = 1000;
                let backoffAttemptsPWA = 0;
                window._isCleaningSyncedQueue = false;
                window._lastCleanSyncedTs = 0;
                async function bersihkanAntreanSudahMasukServer(force = false) {
                    if (!navigator.onLine) return { cleaned: 0 };
                    let nowTs = Date.now();
                    if (!force && (window._isCleaningSyncedQueue || (nowTs - (window._lastCleanSyncedTs || 0) < 5000))) {
                        return { cleaned: 0 };
                    }

                    let antrian = [];
                    let errorLog = [];
                    try { antrian = JSON.parse(localStorage.getItem('antrian_pakan') || '[]'); } catch (e) { antrian = []; }
                    try { errorLog = JSON.parse(localStorage.getItem('antrian_error_log') || '[]'); } catch (e) { errorLog = []; }
                    if (antrian.length === 0 && errorLog.length === 0) return { cleaned: 0 };

                    window._isCleaningSyncedQueue = true;
                    window._lastCleanSyncedTs = nowTs;
                    try {
                        let tripIds = new Set();
                        let firstHashes = new Set();
                        const collectFromPl = (pl) => {
                            if (!pl || typeof pl !== 'object') return;
                            let tid = Number(pl.createdTripId);
                            if (tid > 0) tripIds.add(tid);
                            if (pl.hashStr && pl.items && typeof pl.items === 'object') {
                                let firstKey = Object.keys(pl.items)[0];
                                if (firstKey) firstHashes.add(pl.hashStr + '_' + firstKey);
                            }
                        };

                        errorLog.forEach(err => {
                            if (err && err.payload && !Array.isArray(err.payload)) collectFromPl(err.payload);
                        });
                        antrian.forEach(dt => {
                            if (!dt) return;
                            if (dt.isBatch && Array.isArray(dt.items)) dt.items.forEach(collectFromPl);
                            else collectFromPl(dt);
                        });

                        let foundTripIds = new Set();
                        let foundHashes = new Set();
                        let remoteClearMs = 0;
                        let hdr = { 'apikey': SUPA_ANON_KEY, 'Authorization': `Bearer ${SUPA_ANON_KEY}` };

                        if (tripIds.size > 0) {
                            try {
                                let resT = await fetch(`${SUPA_URL}/rest/v1/transaksi_pakan?trip_id=in.(${[...tripIds].join(',')})&select=trip_id`, { headers: hdr });
                                if (resT.ok) {
                                    let rowsT = await resT.json();
                                    (Array.isArray(rowsT) ? rowsT : []).forEach(r => { if (Number(r.trip_id) > 0) foundTripIds.add(Number(r.trip_id)); });
                                }
                            } catch (eT) { }
                        }

                        if (firstHashes.size > 0) {
                            try {
                                let quoted = [...firstHashes].map(h => `"${String(h).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`).join(',');
                                let resH = await fetch(`${SUPA_URL}/rest/v1/transaksi_pakan?hash_str=in.(${encodeURIComponent(quoted)})&select=hash_str`, { headers: hdr });
                                if (resH.ok) {
                                    let rowsH = await resH.json();
                                    (Array.isArray(rowsH) ? rowsH : []).forEach(r => { if (r.hash_str) foundHashes.add(r.hash_str); });
                                }
                            } catch (eH) { }
                        }

                        if (typeof activeUser !== 'undefined' && activeUser) {
                            try {
                                let resTel = await fetch(`${SUPA_URL}/rest/v1/telemetri_antrean?petugas=eq.${encodeURIComponent(activeUser)}&select=last_error`, { headers: hdr });
                                if (resTel.ok) {
                                    let rowsTel = await resTel.json();
                                    let lastErr = rowsTel && rowsTel[0] && rowsTel[0].last_error ? String(rowsTel[0].last_error) : '';
                                    if (lastErr.startsWith('__REMOTE_CLEAR__')) {
                                        let parsed = Date.parse(lastErr.replace('__REMOTE_CLEAR__', '').trim());
                                        if (!isNaN(parsed)) remoteClearMs = parsed;
                                    }
                                }
                            } catch (eR) { }
                        }

                        const isPlSudahBerhasil = (pl, itemWaktuIso) => {
                            if (!pl || typeof pl !== 'object') return false;
                            let tid = Number(pl.createdTripId);
                            if (tid > 0 && foundTripIds.has(tid)) return true;
                            if (pl.hashStr && pl.items && typeof pl.items === 'object') {
                                let firstKey = Object.keys(pl.items)[0];
                                if (firstKey && foundHashes.has(pl.hashStr + '_' + firstKey)) return true;
                            }
                            if (remoteClearMs > 0) {
                                let tMs = itemWaktuIso ? Date.parse(itemWaktuIso) : (pl.tanggal ? Date.parse(pl.tanggal + 'T23:59:59+07:00') : 0);
                                if (tMs > 0 && tMs <= remoteClearMs) return true;
                            }
                            return false;
                        };

                        let cleaned = 0;
                        let newErrorLog = errorLog.filter(err => {
                            if (err && err.payload && !Array.isArray(err.payload) && isPlSudahBerhasil(err.payload, err.waktu)) {
                                cleaned++;
                                return false;
                            }
                            return true;
                        });

                        let newAntrian = [];
                        antrian.forEach(dt => {
                            if (!dt) return;
                            if (dt.isBatch && Array.isArray(dt.items)) {
                                let kept = dt.items.filter(sub => {
                                    if (isPlSudahBerhasil(sub, sub.waktu_input)) { cleaned++; return false; }
                                    return true;
                                });
                                if (kept.length > 0) newAntrian.push(Object.assign({}, dt, { items: kept }));
                            } else if (isPlSudahBerhasil(dt, dt.waktu_input)) {
                                cleaned++;
                            } else {
                                newAntrian.push(dt);
                            }
                        });

                        if (cleaned > 0) {
                            localStorage.setItem('antrian_error_log', JSON.stringify(newErrorLog));
                            localStorage.setItem('antrian_pakan', JSON.stringify(newAntrian));
                            if (typeof updateErrorSyncBanner === 'function') updateErrorSyncBanner();
                            if (typeof renderIsiPusatDarurat === 'function') {
                                let modalPd = document.getElementById('modal-pusat-darurat');
                                if (modalPd && !modalPd.classList.contains('hidden')) renderIsiPusatDarurat();
                            }
                            if (typeof kirimTelemetriStatusPerangkat === 'function') {
                                kirimTelemetriStatusPerangkat(newAntrian.length, null, newAntrian);
                            }
                        }
                        return { cleaned };
                    } finally {
                        window._isCleaningSyncedQueue = false;
                    }
                }
                window.bersihkanAntreanSudahMasukServer = bersihkanAntreanSudahMasukServer;

                async function prosesAntreanBackground() {
                    if (!navigator.onLine) { updateErrorSyncBanner(); return; }
                    if (!isProsesUploadPWA) {
                        await bersihkanAntreanSudahMasukServer(false);
                    }
                    let antrian = [];
                    try { antrian = JSON.parse(localStorage.getItem('antrian_pakan')) || []; }
                    catch (e) { console.log("Antrean korup"); localStorage.removeItem('antrian_pakan'); }
                    if (isProsesUploadPWA || antrian.length === 0) {
                        if (!isProsesUploadPWA && antrian.length === 0) updateErrorSyncBanner();
                        return;
                    }

                    isProsesUploadPWA = true;

                    let dt = antrian[0];
                    let badge = document.getElementById('koneksi-badge');
                    if (badge) {
                        badge.innerHTML = `<span class="material-symbols-outlined" style="font-size:16px; vertical-align:middle;">cloud_sync</span> Mengirim ke Supabase... (${antrian.length} antre)`;
                        badge.classList.remove('offline-badge'); badge.style.background = "#FEA405";
                    }

                    if (uploadAbortController) uploadAbortController.abort();
                    uploadAbortController = new AbortController();
                    let timeoutId = setTimeout(() => uploadAbortController.abort(), 60000);

                    const saveQueueState = () => {
                        try {
                            antrian[0] = dt;
                            localStorage.setItem('antrian_pakan', JSON.stringify(antrian));
                        } catch (eSave) { }
                    };

                    try {
                        if (dt.isBatch && Array.isArray(dt.items)) {
                            while (dt.items.length > 0) {
                                let resItem = await prosesSatuPayloadAntrean(dt.items[0], saveQueueState, badge, uploadAbortController.signal);
                                dt.items.shift();
                                saveQueueState();
                            }
                        } else {
                            await prosesSatuPayloadAntrean(dt, saveQueueState, badge, uploadAbortController.signal);
                        }

                        // BERHASIL ATAU SUDAH DIKARANTINA! HAPUS ENTRY ANTREAN KE-0
                        clearTimeout(timeoutId);
                        backoffAttemptsPWA = 0;
                        backoffDelayPWA = 150;
                        let currentAntrian = JSON.parse(localStorage.getItem('antrian_pakan')) || [];
                        currentAntrian.shift();
                        localStorage.setItem('antrian_pakan', JSON.stringify(currentAntrian));

                        if (currentAntrian.length === 0) {
                            backoffDelayPWA = 1000;
                            updateErrorSyncBanner();
                            try {
                                let errLogNow = JSON.parse(localStorage.getItem('antrian_error_log') || "[]");
                                if (Array.isArray(errLogNow) && errLogNow.length > 0) {
                                    // JANGAN timpa telemetri jadi 0 jika masih ada item di Karantina agar tetap terlihat di Radar Tim Admin!
                                    let karPayloads = errLogNow.map(el => el && el.payload).filter(Boolean);
                                    let lastKarMsg = errLogNow[0]?.pesan || 'Ada data di karantina';
                                    kirimTelemetriStatusPerangkat(karPayloads.length, `[KARANTINA] ${lastKarMsg}`, karPayloads);
                                } else {
                                    kirimTelemetriStatusPerangkat(0, null, []);
                                }
                            } catch (eTel) { }
                        }

                    } catch (e) {
                        clearTimeout(timeoutId);
                        console.log("Jaringan terputus atau gagal sync:", e);
                        backoffAttemptsPWA++;
                        if (backoffAttemptsPWA === 1) backoffDelayPWA = 5000;
                        else if (backoffAttemptsPWA === 2) backoffDelayPWA = 15000;
                        else if (backoffAttemptsPWA === 3) backoffDelayPWA = 30000;
                        else backoffDelayPWA = 60000;

                        let diagnosaTeks = "Koneksi terputus / sinyal lemah";
                        if (!navigator.onLine) {
                            diagnosaTeks = "Perangkat Offline (Tidak ada sinyal/kuota)";
                        } else if (e.name === 'AbortError') {
                            diagnosaTeks = "Koneksi Timeout >60d (Sinyal drop di jalan / sangat lambat)";
                        } else if (e.message && (e.message.includes('500') || e.message.includes('503'))) {
                            diagnosaTeks = "Server Supabase Sibuk (HTTP 500 Overload)";
                        } else if (e.message && e.message.includes('400')) {
                            diagnosaTeks = "Data ditolak server (Format tidak valid / HTTP 400)";
                        } else if (e.message) {
                            diagnosaTeks = e.message;
                        }

                        // Circuit-Breaker: jika online & gagal server 5x berturut-turut, hentikan loop spam -> pindahkan ke Karantina & kabari Admin!
                        if (navigator.onLine && backoffAttemptsPWA >= 5 && dt && !dt.isBatch) {
                            backoffAttemptsPWA = 0;
                            karantinaPayloadGagal(dt, 'MAX_RETRY_FAIL', `Gagal 5x berturut-turut: ${diagnosaTeks}`);
                            try {
                                let curQ = JSON.parse(localStorage.getItem('antrian_pakan') || "[]");
                                curQ.shift();
                                localStorage.setItem('antrian_pakan', JSON.stringify(curQ));
                            } catch (eShift) { }
                            return;
                        }

                        try {
                            let antrianLive = JSON.parse(localStorage.getItem('antrian_pakan') || "[]");
                            if (antrianLive.length > 0) {
                                let nowStr = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
                                antrianLive[0].last_error = diagnosaTeks;
                                antrianLive[0].last_attempt = nowStr;
                                localStorage.setItem('antrian_pakan', JSON.stringify(antrianLive));
                            }
                        } catch (eDiag) { }

                        let antrianCount = (JSON.parse(localStorage.getItem('antrian_pakan') || "[]")).length;
                        if (badge && !badge.classList.contains('offline-badge')) {
                            if (antrianCount > 0) {
                                badge.innerHTML = `<span class="material-symbols-outlined" style="font-size:16px; vertical-align:middle;">sync_problem</span> ${antrianCount} Mengantre (Coba lagi ${Math.round(backoffDelayPWA / 1000)}d)`;
                                badge.style.background = "#d97706";
                            }
                        }
                        try {
                            let antrianLive = JSON.parse(localStorage.getItem('antrian_pakan') || "[]");
                            kirimTelemetriStatusPerangkat(antrianCount, diagnosaTeks, antrianLive);
                        } catch (eTel) { }
                    } finally {
                        isProsesUploadPWA = false;
                        let sisaAntrian = [];
                        try { sisaAntrian = JSON.parse(localStorage.getItem('antrian_pakan') || "[]"); } catch (e) { }
                        if (sisaAntrian.length > 0) {
                            setTimeout(prosesAntreanBackground, backoffDelayPWA);
                        } else {
                            updateErrorSyncBanner();
                        }
                    }
                }

                function sinkronisasiAntrianLokal() {
                    // PERBAIKAN: Jangan buka paksa gembok saat kembali dari WhatsApp!
                    if (!isProsesUploadPWA) {
                        prosesAntreanBackground();
                    }
                }

                let newWorkerPWA = null;
                let pwaRefreshingReload = false;
                if ('serviceWorker' in navigator) {
                    navigator.serviceWorker.register('sw.js').then(reg => {
                        // Jika sudah ada worker baru yang menunggu (misal app baru dibuka kembali)
                        if (reg.waiting && navigator.serviceWorker.controller) {
                            newWorkerPWA = reg.waiting;
                            tampilkanBannerUpdatePWA();
                        }

                        reg.addEventListener('updatefound', () => {
                            newWorkerPWA = reg.installing;
                            if (newWorkerPWA) {
                                newWorkerPWA.addEventListener('statechange', () => {
                                    if (newWorkerPWA.state === 'installed' && navigator.serviceWorker.controller) {
                                        tampilkanBannerUpdatePWA();
                                    }
                                });
                            }
                        });

                        // Cek update berkala tiap 5 menit selama aplikasi terbuka
                        setInterval(() => {
                            if (navigator.onLine) reg.update().catch(() => {});
                        }, 5 * 60 * 1000);
                    }).catch(() => {});

                    // Cek update berkala setiap aplikasi aktif kembali dari background
                    document.addEventListener('visibilitychange', () => {
                        if (document.visibilityState === 'visible' && navigator.onLine) {
                            navigator.serviceWorker.getRegistration().then(reg => {
                                if (!reg) return;
                                if (reg.waiting && navigator.serviceWorker.controller) {
                                    newWorkerPWA = reg.waiting;
                                    tampilkanBannerUpdatePWA();
                                } else {
                                    reg.update().catch(() => {});
                                }
                            });
                        }
                    });

                    navigator.serviceWorker.addEventListener('controllerchange', () => {
                        if (pwaRefreshingReload) return;
                        pwaRefreshingReload = true;
                        window.location.reload();
                    });
                }

                window.addEventListener('online', () => {
                    backoffAttemptsPWA = 0;
                    backoffDelayPWA = 1000;
                    updateStatusKoneksi();
                    prosesAntreanBackground();
                });
                window.addEventListener('offline', updateStatusKoneksi);

                // ==========================================
                // PWA INSTALLATION HANDLER & DOWNLOAD HELPER
                // ==========================================
                let deferredPwaPrompt = null;

                function isPwaInstalled() {
                    return window.matchMedia('(display-mode: standalone)').matches ||
                        window.navigator.standalone === true ||
                        document.referrer.includes('android-app://');
                }

                function updatePwaInstallVisibility() {
                    let installed = isPwaInstalled();
                    let loginBox = document.getElementById('pwa-install-login-container');
                    let topBanner = document.getElementById('pwa-top-banner');
                    let driverBanner = document.getElementById('pwa-driver-banner');

                    if (installed) {
                        if (loginBox) loginBox.style.display = 'none';
                        if (topBanner) topBanner.classList.add('hidden');
                        if (driverBanner) driverBanner.classList.add('hidden');
                    } else {
                        if (loginBox) loginBox.style.display = 'block';
                        if (driverBanner) driverBanner.classList.remove('hidden');
                        if (topBanner && !sessionStorage.getItem('pwa_banner_dismissed')) {
                            topBanner.classList.remove('hidden');
                        }
                    }
                }

                window.addEventListener('beforeinstallprompt', (e) => {
                    e.preventDefault();
                    deferredPwaPrompt = e;
                    console.log('PWA: beforeinstallprompt siap digunakan');
                    updatePwaInstallVisibility();
                });

                window.addEventListener('appinstalled', () => {
                    deferredPwaPrompt = null;
                    updatePwaInstallVisibility();
                    alert("🎉 Aplikasi Pakan CBL berhasil dipasang di layar utama HP Anda!");
                });

                async function triggerPwaInstall() {
                    if (deferredPwaPrompt) {
                        try {
                            deferredPwaPrompt.prompt();
                            let choice = await deferredPwaPrompt.userChoice;
                            if (choice && choice.outcome === 'accepted') {
                                console.log('PWA install diterima oleh user');
                                updatePwaInstallVisibility();
                            }
                        } catch (err) {
                            console.warn('PWA prompt error:', err);
                            bukaModalPanduanInstall();
                        }
                        deferredPwaPrompt = null;
                    } else {
                        bukaModalPanduanInstall();
                    }
                }

                function switchPwaGuideTab(tab) {
                    let btnAndroid = document.getElementById('btn-pwa-tab-android');
                    let btnIos = document.getElementById('btn-pwa-tab-ios');
                    let guideAndroid = document.getElementById('pwa-guide-android');
                    let guideIos = document.getElementById('pwa-guide-ios');

                    if (tab === 'ios') {
                        if (btnIos) { btnIos.style.background = '#2563eb'; btnIos.style.color = '#fff'; btnIos.style.borderColor = '#2563eb'; }
                        if (btnAndroid) { btnAndroid.style.background = '#f1f5f9'; btnAndroid.style.color = '#475569'; btnAndroid.style.borderColor = '#cbd5e1'; }
                        if (guideIos) guideIos.style.display = 'block';
                        if (guideAndroid) guideAndroid.style.display = 'none';
                    } else {
                        if (btnAndroid) { btnAndroid.style.background = '#166534'; btnAndroid.style.color = '#fff'; btnAndroid.style.borderColor = '#166534'; }
                        if (btnIos) { btnIos.style.background = '#f1f5f9'; btnIos.style.color = '#475569'; btnIos.style.borderColor = '#cbd5e1'; }
                        if (guideAndroid) guideAndroid.style.display = 'block';
                        if (guideIos) guideIos.style.display = 'none';
                    }
                }

                function bukaModalPanduanInstall() {
                    let modal = document.getElementById('modal-panduan-install-pwa');
                    if (!modal) return;
                    let isIos = /iPad|iPhone|iPod/.test(navigator.userAgent) && !window.MSStream;
                    switchPwaGuideTab(isIos ? 'ios' : 'android');
                    modal.classList.remove('hidden');
                }

                function tutupModalPanduanInstall() {
                    document.getElementById('modal-panduan-install-pwa')?.classList.add('hidden');
                }

                function dismissPwaBanner() {
                    document.getElementById('pwa-top-banner')?.classList.add('hidden');
                    sessionStorage.setItem('pwa_banner_dismissed', 'true');
                }

                // Jalankan pengecekan status PWA saat halaman selesai dimuat
                document.addEventListener('DOMContentLoaded', updatePwaInstallVisibility);
                window.addEventListener('load', updatePwaInstallVisibility);

                // Ekspor fungsi PWA ke scope window
                window.triggerPwaInstall = triggerPwaInstall;
                window.bukaModalPanduanInstall = bukaModalPanduanInstall;
                window.tutupModalPanduanInstall = tutupModalPanduanInstall;
                window.switchPwaGuideTab = switchPwaGuideTab;
                window.dismissPwaBanner = dismissPwaBanner;
                window.isPwaInstalled = isPwaInstalled;
                window.updatePwaInstallVisibility = updatePwaInstallVisibility;

                document.addEventListener("visibilitychange", () => {
                    if (document.visibilityState === "visible") {
                        if (!document.getElementById('page-piutang').classList.contains('hidden')) tarikDataPiutang();
                        // Saat kembali ke PWA dari WA, paksa jalan antrean lagi!
                        sinkronisasiAntrianLokal();
                    }
                });

                function updateStatusKoneksi() {
                    let badge = document.getElementById('koneksi-badge');
                    if (navigator.onLine) {
                        badge.innerHTML = `<span class="material-symbols-outlined" style="font-size:18px; vertical-align:middle;">wifi</span>`;
                        badge.style.background = "#8AA624"; badge.classList.remove('offline-badge');
                        if (typeof updateErrorSyncBanner === 'function') updateErrorSyncBanner();
                        if (typeof sinkronisasiAntrianLokal === 'function') sinkronisasiAntrianLokal();
                    } else {
                        let antrian = [];
                        try { antrian = JSON.parse(localStorage.getItem('antrian_pakan')) || []; }
                        catch (e) { antrian = []; localStorage.removeItem('antrian_pakan'); }
                        badge.innerHTML = `<span class="material-symbols-outlined" style="font-size:18px; vertical-align:middle;">wifi_off</span>${antrian.length > 0 ? `<span style="font-size:11px; font-weight:800;">${antrian.length}</span>` : ''}`;
                        badge.classList.add('offline-badge'); badge.style.background = "#FEA405";
                        if (typeof updateErrorSyncBanner === 'function') updateErrorSyncBanner();
                    }
                }

                const CBL_SESSION_STORAGE_KEY = 'cbl_saved_session_v1';

                async function aktivasiSesiPengguna(user, options = {}) {
                    if (!user || !user.pin) return false;
                    let roleLowCheck = String(user.role || '').trim().toLowerCase();
                    if (roleLowCheck.includes('nonaktif') || roleLowCheck.includes('resign')) {
                        localStorage.removeItem(CBL_SESSION_STORAGE_KEY);
                        localStorage.removeItem('cbl_user_pin');
                        if (!options.silent) {
                            alert("Akun ini sudah dinonaktifkan (resign). Hubungi Admin jika ada kesalahan.");
                        }
                        return false;
                    }

                    currentLoggedPin = user.pin;
                    window.currentLoggedPin = user.pin;
                    window.activeUserId = user.id || null;
                    localStorage.setItem('cbl_user_pin', user.pin);
                    try {
                        localStorage.setItem(CBL_SESSION_STORAGE_KEY, JSON.stringify({
                            id: user.id || null,
                            nama: user.nama || '',
                            role: user.role || '',
                            pin: user.pin,
                            savedAt: Date.now()
                        }));
                    } catch (eSave) { }

                    activeUser = user.nama;
                    currentRole = user.role;
                    let elNamaPet = document.getElementById('nama-petugas');
                    if (elNamaPet) elNamaPet.innerText = activeUser;

                    let loginScr = document.getElementById('login-screen');
                    if (loginScr) loginScr.style.setProperty('display', 'none', 'important');
                    let appScr = document.getElementById('app-screen');
                    if (appScr) appScr.classList.remove('hidden');

                    try {
                        await bersihkanAntreanSudahMasukServer(true);
                        let curAntrian = JSON.parse(localStorage.getItem('antrian_pakan') || '[]');
                        kirimTelemetriStatusPerangkat(curAntrian.length, null, curAntrian);
                    } catch (ePing) { }

                    aturAksesMenu(user.role);
                    if (typeof updateLivePricingDisplay === 'function') {
                        updateLivePricingDisplay();
                    }
                    if (typeof prefetchTransaksiHarian === 'function') {
                        prefetchTransaksiHarian(new Date().toISOString().split('T')[0]);
                    }
                    if (typeof updatePwaInstallVisibility === 'function') {
                        updatePwaInstallVisibility();
                    }
                    return true;
                }

                async function verifikasiSesiBackground(savedUser) {
                    if (!savedUser || !savedUser.pin || !navigator.onLine) return;
                    try {
                        let res = await fetch(`${SUPA_URL}/rest/v1/users_app?pin=eq.${encodeURIComponent(savedUser.pin)}&select=*`, {
                            headers: {
                                'apikey': SUPA_ANON_KEY,
                                'Authorization': `Bearer ${SUPA_ANON_KEY}`
                            }
                        });
                        if (!res.ok) return;
                        let rows = await res.json();
                        let fresh = Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
                        let freshRoleLow = String(fresh?.role || '').trim().toLowerCase();
                        if (!fresh || freshRoleLow.includes('nonaktif') || freshRoleLow.includes('resign')) {
                            localStorage.removeItem(CBL_SESSION_STORAGE_KEY);
                            localStorage.removeItem('cbl_user_pin');
                            alert("Sesi akun Anda berakhir (PIN diubah atau akun dinonaktifkan). Silakan masuk kembali.");
                            window.location.reload();
                            return;
                        }
                        if (fresh.nama !== savedUser.nama || fresh.role !== savedUser.role || fresh.id !== savedUser.id) {
                            localStorage.setItem(CBL_SESSION_STORAGE_KEY, JSON.stringify({
                                id: fresh.id || null,
                                nama: fresh.nama || '',
                                role: fresh.role || '',
                                pin: fresh.pin,
                                savedAt: Date.now()
                            }));
                            activeUser = fresh.nama;
                            currentRole = fresh.role;
                            window.activeUserId = fresh.id || null;
                        }
                    } catch (eVer) {
                        // Offline atau jaringan lambat: biarkan tetap lanjut dengan sesi lokal
                    }
                }

                async function cobaAutoLoginSesiTersimpan() {
                    try {
                        let raw = localStorage.getItem(CBL_SESSION_STORAGE_KEY);
                        if (!raw) return false;
                        let saved = JSON.parse(raw);
                        if (!saved || !saved.pin || !saved.nama) return false;
                        let ok = await aktivasiSesiPengguna(saved, { silent: true });
                        if (ok) {
                            verifikasiSesiBackground(saved);
                            return true;
                        }
                    } catch (eAuto) {
                        console.warn("Gagal auto-login sesi tersimpan:", eAuto);
                    }
                    return false;
                }

                function keluarAkunAplikasi() {
                    if (!confirm(`Yakin ingin keluar dari akun "${activeUser || 'ini'}"?`)) return;
                    localStorage.removeItem(CBL_SESSION_STORAGE_KEY);
                    localStorage.removeItem('cbl_user_pin');
                    window.location.reload();
                }
                window.keluarAkunAplikasi = keluarAkunAplikasi;

                async function cekLogin() {
                    let pinInput = document.getElementById('pin').value;

                    let res = await fetch(`${SUPA_URL}/rest/v1/users_app?pin=eq.${encodeURIComponent(pinInput)}&select=*`, {
                        headers: {
                            'apikey': SUPA_ANON_KEY,
                            'Authorization': `Bearer ${SUPA_ANON_KEY}`
                        }
                    });
                    let data = await res.json();

                    if (data.length > 0) {
                        document.getElementById('login-error').style.display = 'none';
                        await aktivasiSesiPengguna(data[0], { silent: false });
                    } else {
                        document.getElementById('login-error').style.display = 'block';
                    }
                }

                // Self-healing DOM guard: pastikan #main-nav, #driver-nav, dan #submenu-rekap selalu tersedia di #app-screen
                function ensureNavigationBarsExistCBL() {
                    let appScr = document.getElementById('app-screen') || document.body;
                    if (!appScr) return;

                    if (!document.getElementById('main-nav')) {
                        let tmp = document.createElement('div');
                        tmp.innerHTML = `
                            <div class="bottom-nav hidden" id="main-nav">
                                <div class="nav-item active" id="nav-input" onclick="pindahMenu('input')">
                                    <span class="material-symbols-outlined nav-icon">edit_document</span><span>Laporan</span>
                                </div>
                                <div class="nav-item hidden" id="nav-order-monitor" onclick="pindahMenu('order-monitor')">
                                    <span class="material-symbols-outlined nav-icon">local_shipping</span><span>Order</span>
                                </div>
                                <div class="nav-item" id="nav-rekap-group" onclick="toggleSubMenu(event)">
                                    <span class="material-symbols-outlined nav-icon">space_dashboard</span><span>Rekap</span>
                                </div>
                                <div class="nav-item" id="nav-po" onclick="pindahMenu('po')">
                                    <span class="material-symbols-outlined nav-icon">local_shipping</span><span>Buku PO</span>
                                </div>
                                <div class="nav-item" id="nav-analytics" onclick="pindahMenu('analytics')">
                                    <span class="material-symbols-outlined nav-icon">analytics</span><span>Analisa</span>
                                </div>
                                <div class="nav-item" id="nav-stok" onclick="pindahMenu('stok')">
                                    <span class="material-symbols-outlined nav-icon">inventory_2</span><span>Stok</span>
                                </div>
                                <div class="nav-item" id="nav-piutang" onclick="pindahMenu('piutang')">
                                    <span class="material-symbols-outlined nav-icon">receipt_long</span><span>Piutang</span>
                                </div>
                                <div class="nav-item" id="nav-jurnal" onclick="pindahMenu('jurnal')">
                                    <span class="material-symbols-outlined nav-icon">menu_book</span><span>Jurnal</span>
                                </div>
                                <div class="nav-item hidden" id="nav-dompet-agus" onclick="pindahMenu('dompet-agus')">
                                    <span class="material-symbols-outlined nav-icon">account_balance_wallet</span><span>Dompet</span>
                                </div>
                                <div class="nav-item" id="nav-logout" onclick="keluarAkunAplikasi()" style="color:#dc2626;">
                                    <span class="material-symbols-outlined nav-icon" style="color:#dc2626;">logout</span><span>Keluar</span>
                                </div>
                            </div>
                        `;
                        if (tmp.firstElementChild) appScr.appendChild(tmp.firstElementChild);
                    }

                    if (!document.getElementById('driver-nav')) {
                        let tmpDrv = document.createElement('div');
                        tmpDrv.innerHTML = `
                            <div class="driver-bottom-nav hidden" id="driver-nav">
                                <button type="button" class="driver-nav-btn active" id="nav-driver-order" onclick="switchDriverPortalTab('order')">
                                    <span class="material-symbols-outlined">local_shipping</span><span>Order Kirim</span>
                                </button>
                                <button type="button" class="driver-nav-btn" id="nav-driver-riwayat" onclick="switchDriverPortalTab('riwayat')">
                                    <span class="material-symbols-outlined">history</span><span>Riwayat</span>
                                </button>
                                <button type="button" class="driver-nav-btn" id="nav-driver-armada" onclick="switchDriverPortalTab('armada')">
                                    <span class="material-symbols-outlined">directions_car</span><span>Log Armada</span>
                                </button>
                                <button type="button" class="driver-nav-btn" id="nav-driver-dompet" onclick="switchDriverPortalTab('dompet')">
                                    <span class="material-symbols-outlined">account_balance_wallet</span><span>Dompet Saya</span>
                                </button>
                            </div>
                        `;
                        if (tmpDrv.firstElementChild) appScr.appendChild(tmpDrv.firstElementChild);
                    }

                    if (!document.getElementById('submenu-rekap')) {
                        let tmpSub = document.createElement('div');
                        tmpSub.innerHTML = `
                            <div id="submenu-rekap" class="nav-submenu">
                                <div id="sub-rekap-harian" class="submenu-item" onclick="pindahMenu('rekap')">
                                    <span class="material-symbols-outlined" style="color:#8AA624;">fact_check</span> Rekap Harian
                                </div>
                                <div id="sub-rekap-giling" class="submenu-item" onclick="pindahMenu('giling')">
                                    <span class="material-symbols-outlined" style="color:#FEA405;">manufacturing</span> Rekap Giling
                                </div>
                                <div id="sub-rekap-panggul" class="submenu-item" onclick="pindahMenu('panggul')">
                                    <span class="material-symbols-outlined" style="color:#1a5c40;">fitness_center</span> Upah Panggul
                                </div>
                                <div id="sub-rekap-trip" class="submenu-item" onclick="pindahMenu('trip')">
                                    <span class="material-symbols-outlined" style="color:#2563eb;">local_shipping</span> Manajemen Trip &amp; Insentif
                                </div>
                                <div id="sub-rekap-bbm" class="submenu-item" onclick="pindahMenu('trip-bbm')">
                                    <span class="material-symbols-outlined" style="color:#d97706;">local_shipping</span> Log &amp; Perawatan Armada
                                </div>
                                <div id="sub-rekap-bapera" class="submenu-item hidden" onclick="pindahMenu('bapera')">
                                    <span class="material-symbols-outlined" style="color:#0284c7;">account_balance</span> Kas BAPERA
                                </div>
                            </div>
                        `;
                        if (tmpSub.firstElementChild) appScr.appendChild(tmpSub.firstElementChild);
                    }
                }
                ensureNavigationBarsExistCBL();

                // Fungsi baru untuk mengatur visibilitas menu berdasarkan Role dari Supabase
                function aturAksesMenu(role) {
                    ensureNavigationBarsExistCBL();
                    // Navigasi Khusus Supir / Kernek vs Navigasi Kantor/Pabrik
                    let drvNav = document.getElementById('driver-nav');
                    let mainNav = document.getElementById('main-nav');

                    let rNorm = String(role || '').trim().toLowerCase();
                    let isPortalKru = (rNorm === 'sopir' || rNorm === 'kernek' || rNorm === 'kru' || rNorm === 'kandang' || rNorm === 'anak kandang' || rNorm === 'ekspedisi' || ((rNorm.includes('kernek') || rNorm.includes('kru')) && !rNorm.includes('admin')));

                    if (isPortalKru) {
                        if (mainNav) {
                            mainNav.classList.add('hidden');
                            mainNav.style.setProperty('display', 'none', 'important');
                        }
                        if (drvNav) {
                            drvNav.classList.remove('hidden');
                            drvNav.style.removeProperty('display');
                        }
                        document.querySelectorAll('.container').forEach(p => p.classList.add('hidden'));
                        let pageDriver = document.getElementById('page-driver-portal');
                        if (pageDriver) pageDriver.classList.remove('hidden');

                        // Update Header Driver Portal (Nama & Role Badge)
                        let elName = document.getElementById('driver-portal-user-name');
                        let elBadge = document.getElementById('driver-portal-role-badge');
                        if (elName) elName.innerText = `Halo, ${activeUser || 'Kru'}`;
                        if (elBadge) {
                            let roleDisplay = (rNorm === 'kernek') ? 'Kernek' : (rNorm === 'sopir' ? 'Sopir' : (rNorm.includes('kandang') ? 'Kru Kandang' : 'Kru'));
                            elBadge.innerText = roleDisplay;
                        }

                        if (typeof initDriverPortal === 'function') {
                            initDriverPortal();
                        }
                        if (typeof syncPushSubscriptionJikaSudahIzin === 'function') syncPushSubscriptionJikaSudahIzin();
                        if (typeof cekTampilkanWhatsNewCBL === 'function') cekTampilkanWhatsNewCBL();
                        return;
                    } else {
                        if (mainNav) {
                            mainNav.classList.remove('hidden');
                            mainNav.style.removeProperty('display');
                        }
                        if (drvNav) {
                            drvNav.classList.add('hidden');
                            drvNav.style.setProperty('display', 'none', 'important');
                        }
                        let pageDriver = document.getElementById('page-driver-portal');
                        if (pageDriver) pageDriver.classList.add('hidden');
                    }

                    // 1. Gembok semua menu khusus terlebih dahulu (Default State)
                    document.getElementById('nav-rekap-group').classList.add('hidden');
                    document.getElementById('nav-analytics').classList.add('hidden');
                    document.getElementById('nav-piutang').classList.add('hidden');
                    document.getElementById('sub-rekap-harian').classList.add('hidden');
                    document.getElementById('sub-rekap-giling').classList.add('hidden');
                    if (document.getElementById('sub-rekap-panggul')) document.getElementById('sub-rekap-panggul').classList.add('hidden');
                    if (document.getElementById('sub-rekap-trip')) document.getElementById('sub-rekap-trip').classList.add('hidden');
                    if (document.getElementById('sub-rekap-bbm')) document.getElementById('sub-rekap-bbm').classList.add('hidden');
                    if (document.getElementById('sub-rekap-bapera')) document.getElementById('sub-rekap-bapera').classList.add('hidden');
                    if (document.getElementById('nav-order-monitor')) document.getElementById('nav-order-monitor').classList.add('hidden');
                    if (document.getElementById('nav-dompet-agus')) document.getElementById('nav-dompet-agus').classList.add('hidden');
                    if (document.getElementById('nav-po')) document.getElementById('nav-po').classList.remove('hidden');
                    if (document.getElementById('nav-stok')) document.getElementById('nav-stok').classList.remove('hidden');
                    if (document.getElementById('nav-jurnal')) document.getElementById('nav-jurnal').classList.remove('hidden');

                    let rLower = (role || '').toLowerCase();
                    let isAgus = (rLower === 'petugas pm') || (typeof activeUser !== 'undefined' && (activeUser || '').toLowerCase().includes('agus') && rLower !== 'sopir' && rLower !== 'kernek');

                    // 2. Buka gembok sesuai 'role' yang diterima dari database Supabase
                    if (role === 'admin') {
                        // Admin Pusat (Wildan): Full Access
                        document.getElementById('nav-rekap-group').classList.remove('hidden');
                        document.getElementById('sub-rekap-harian').classList.remove('hidden');
                        document.getElementById('sub-rekap-giling').classList.remove('hidden');
                        if (document.getElementById('sub-rekap-panggul')) document.getElementById('sub-rekap-panggul').classList.remove('hidden');
                        if (document.getElementById('sub-rekap-trip')) document.getElementById('sub-rekap-trip').classList.remove('hidden');
                        if (document.getElementById('sub-rekap-bbm')) document.getElementById('sub-rekap-bbm').classList.remove('hidden');
                        if (document.getElementById('sub-rekap-bapera')) document.getElementById('sub-rekap-bapera').classList.remove('hidden');

                        document.getElementById('nav-analytics').classList.remove('hidden');
                        document.getElementById('nav-piutang').classList.remove('hidden');
                        if (document.getElementById('nav-jurnal')) document.getElementById('nav-jurnal').classList.remove('hidden');
                    }
                    else if (isAgus) {
                        // Pak Agus (PIN 0000): Fokus Laporan, Order, Rekap Harian, dan Dompet (Upah Panggul + Insentif Muat). Sembunyikan Buku PO, Stok & Jurnal.
                        document.getElementById('nav-rekap-group').classList.remove('hidden');
                        document.getElementById('sub-rekap-harian').classList.remove('hidden');
                        if (document.getElementById('sub-rekap-panggul')) document.getElementById('sub-rekap-panggul').classList.add('hidden');
                        if (document.getElementById('sub-rekap-trip')) document.getElementById('sub-rekap-trip').classList.add('hidden');
                        if (document.getElementById('sub-rekap-bbm')) document.getElementById('sub-rekap-bbm').classList.add('hidden');
                        if (document.getElementById('nav-po')) document.getElementById('nav-po').classList.add('hidden');
                        if (document.getElementById('nav-stok')) document.getElementById('nav-stok').classList.add('hidden');
                        if (document.getElementById('nav-jurnal')) document.getElementById('nav-jurnal').classList.add('hidden');
                        if (document.getElementById('nav-order-monitor')) document.getElementById('nav-order-monitor').classList.remove('hidden');
                        if (document.getElementById('nav-dompet-agus')) document.getElementById('nav-dompet-agus').classList.remove('hidden');
                    }
                    else if (role === 'petugas SPN') {
                        // Petugas SPN (Zulfi): Hanya Rekap Giling
                        document.getElementById('nav-rekap-group').classList.remove('hidden');
                        document.getElementById('sub-rekap-giling').classList.remove('hidden');
                    }
                    else if (role === 'admin jurnal') {
                        // Admin Jurnal: Akses Jurnal, Piutang, Analisa, Rekap
                        // HIDE Input dan Stok
                        document.getElementById('nav-rekap-group').classList.remove('hidden');
                        document.getElementById('sub-rekap-harian').classList.remove('hidden');
                        document.getElementById('nav-piutang').classList.remove('hidden');
                        document.getElementById('nav-analytics').classList.remove('hidden'); // Analisa dibuka
                        if (document.getElementById('sub-rekap-trip')) document.getElementById('sub-rekap-trip').classList.remove('hidden');

                        // HIDE MENU INPUT DAN STOK
                        document.getElementById('nav-input').classList.add('hidden');
                        document.getElementById('nav-stok').classList.add('hidden');
                    }
                    else if (role === 'lapangan') {
                        // Petugas Lapangan Lainnya
                        document.getElementById('nav-rekap-group').classList.remove('hidden');
                        document.getElementById('sub-rekap-harian').classList.remove('hidden');
                        if (document.getElementById('sub-rekap-trip')) document.getElementById('sub-rekap-trip').classList.remove('hidden');
                    }

                    // 3. Jalankan fungsi bawaan sistem setelah menu siap
                    // Proteksi Akses Menu Cashflow & Dompet Reimburse (Khusus Admin Pusat / Wildan)
                    let labelModeCf = document.getElementById('label_mode_cf');
                    let inputModeCf = document.getElementById('mode_cf');
                    let fcEl = document.getElementById('form-cashflow');
                    let fpEl = document.getElementById('form-pakan');

                    if (role === 'admin') {
                        if (labelModeCf) labelModeCf.style.display = '';
                        if (inputModeCf) inputModeCf.disabled = false;
                        if (fcEl) fcEl.style.removeProperty('display');
                        if (fpEl) fpEl.style.removeProperty('width');
                    } else {
                        if (labelModeCf) labelModeCf.style.display = 'none';
                        if (inputModeCf) inputModeCf.disabled = true;
                        if (fcEl) fcEl.style.setProperty('display', 'none', 'important');
                        if (fpEl) fpEl.style.setProperty('width', '100%', 'important');
                        let radPakan = document.getElementById('mode_pakan');
                        if (radPakan) radPakan.checked = true;
                    }

                    updateStatusKoneksi();
                    gantiLokasi();
                    if (typeof updateKategoriCashflow === 'function') updateKategoriCashflow();
                    fetchMasterRelasi();
                    if (typeof loadLiveArmadaTrackerLaporan === 'function') loadLiveArmadaTrackerLaporan(true);
                    if (typeof syncPushSubscriptionJikaSudahIzin === 'function') syncPushSubscriptionJikaSudahIzin();
                    if (typeof cekTampilkanWhatsNewCBL === 'function') cekTampilkanWhatsNewCBL();

                    // 4. Pindah ke halaman Jurnal jika role adalah admin jurnal (karena menu input di-hide)
                    if (role === 'admin jurnal') {
                        pindahMenu('jurnal');
                    }
                }

                function pindahMenu(menu) {
                    // Lapisan Keamanan Ekstra (Mencegah Akses Paksa)
                    if (menu === 'bapera' && currentRole !== 'admin') {
                        alert("Akses Ditolak: Hanya Admin Pusat yang dapat membuka menu Kas BAPERA.");
                        return;
                    }
                    if (menu === 'analytics' && currentRole !== 'admin' && currentRole !== 'admin jurnal') {
                        alert("Akses Ditolak: Hanya Admin yang dapat membuka menu ini.");
                        return;
                    }
                    if (menu === 'piutang' && currentRole !== 'admin' && currentRole !== 'admin jurnal') {
                        alert("Akses Ditolak: Hanya Admin yang berwenang membuka menu Piutang.");
                        return;
                    }
                    if (menu === 'giling' && currentLoggedPin !== "1234" && currentLoggedPin !== "8888") {
                        alert("Akses Ditolak: Hanya Admin Pusat (Wildan) dan Petugas SPN (Zulfi) yang dapat membuka menu ini.");
                        return;
                    }
                    if (menu === 'rekap' && !navigator.onLine && rawMasterGlobal.length === 0) { alert("⚠️ Menu Dashboard membutuhkan koneksi internet untuk tarik data pertama kali."); return; }
                    // Sembunyikan popup sub-menu bila terbuka
                    let submenuEl = document.getElementById('submenu-rekap');
                    if (submenuEl) submenuEl.classList.remove('show');

                    let isSameMenu = (window._lastMainMenu === menu);
                    window._lastMainMenu = menu;
                    if (!isSameMenu) {
                        try { if (navigator.vibrate) navigator.vibrate(6); } catch (e) { }
                    }

                    document.querySelectorAll('.container').forEach(p => p.classList.add('hidden'));
                    document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
                    let targetPage = document.getElementById('page-' + (menu === 'trip-bbm' ? 'trip' : menu));
                    if (targetPage) {
                        targetPage.classList.remove('hidden');
                        targetPage.classList.remove('cbl-fade-up');
                        void targetPage.offsetWidth;
                        targetPage.classList.add('cbl-fade-up');
                    }
                    let targetNav = document.getElementById('nav-' + (menu === 'trip-bbm' || menu === 'bapera' ? 'rekap-group' : menu));
                    if (targetNav) targetNav.classList.add('active');
                    tutupKeyboard();

                    if (menu === 'po') { document.getElementById('po-tanggal').valueAsDate = new Date(); muatDaftarPO('MENUNGGU'); }
                    if (menu === 'rekap') tarikDataRekapDB(false);
                    if (menu === 'analytics' && !cacheDataGlobal) tarikDataGlobal(false);
                    if (menu === 'piutang') { switchTabPiutang('invoice'); tarikDataPiutang(); }
                    if (menu === 'stok') tarikDataStokPWA();
                    if (menu === 'jurnal') initTanggalJurnal();
                    if (menu === 'bapera') {
                        let rekapGroup = document.getElementById('nav-rekap-group');
                        if (rekapGroup) rekapGroup.classList.add('active');
                        if (typeof initModulBapera === 'function') initModulBapera();
                    }
                    if (menu === 'giling') {
                        let rekapGroup = document.getElementById('nav-rekap-group');
                        if (rekapGroup) rekapGroup.classList.add('active');
                        let now = new Date(); document.getElementById('giling_end').valueAsDate = now;
                        let start = new Date(); start.setDate(now.getDate() - 6);
                        document.getElementById('giling_start').valueAsDate = start;

                        // TRIGGER TARIK DATA OTOMATIS (MODE SILENT)
                        tarikDataGiling(true);
                        if (typeof renderRiwayatPengajuanGiling === 'function') renderRiwayatPengajuanGiling();
                    }

                    if (menu === 'panggul') {
                        let rekapGroup = document.getElementById('nav-rekap-group');
                        if (rekapGroup) rekapGroup.classList.add('active');
                        let t = new Date();
                        document.getElementById('panggul_bulan').value = t.getMonth() + 1;
                        document.getElementById('panggul_tahun').value = t.getFullYear();
                        tarikDataPanggul(true);
                    }

                    let isAgus = (typeof currentRole !== 'undefined' && currentRole.toLowerCase() === 'petugas pm') || (typeof activeUser !== 'undefined' && (activeUser || '').toLowerCase().includes('agus') && (typeof currentRole === 'undefined' || (currentRole.toLowerCase() !== 'sopir' && currentRole.toLowerCase() !== 'kernek')));
                    if ((menu === 'jurnal' || menu === 'trip-bbm' || menu === 'po' || menu === 'stok') && isAgus) {
                        alert("Akses Ditolak: Anda tidak memiliki akses ke menu ini.");
                        return;
                    }
                    if (menu === 'dompet-agus') {
                        if (typeof loadDompetPakAgus === 'function') loadDompetPakAgus();
                    }

                    if (menu === 'order-monitor') {
                        document.querySelectorAll('.container').forEach(p => p.classList.add('hidden'));
                        document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
                        let targetPage = document.getElementById('page-trip');
                        if (targetPage) {
                            targetPage.classList.remove('hidden');
                            targetPage.classList.remove('cbl-fade-up');
                            void targetPage.offsetWidth;
                            targetPage.classList.add('cbl-fade-up');
                        }
                        let targetNav = document.getElementById('nav-order-monitor');
                        if (targetNav) targetNav.classList.add('active');
                        tutupKeyboard();

                        let tabMonitor = document.getElementById('tab-adm-monitor');
                        let tabPayroll = document.getElementById('tab-adm-payroll');
                        let tabBbm = document.getElementById('tab-adm-bbm');
                        if (isAgus) {
                            if (tabMonitor) tabMonitor.style.display = 'none';
                            if (tabPayroll) tabPayroll.style.display = 'none';
                            if (tabBbm) tabBbm.style.display = 'none';
                        } else {
                            if (tabMonitor) tabMonitor.style.display = '';
                            if (tabPayroll) tabPayroll.style.display = '';
                            if (tabBbm) tabBbm.style.display = '';
                        }

                        if (typeof initModulTripAdmin === 'function') {
                            initModulTripAdmin().then(() => {
                                if (typeof switchAdminTripTab === 'function') {
                                    switchAdminTripTab('monitor');
                                }
                            });
                        } else if (typeof switchAdminTripTab === 'function') {
                            switchAdminTripTab('monitor');
                        }
                        return;
                    }

                    if (menu === 'trip' || menu === 'trip-bbm') {
                        let tabMonitor = document.getElementById('tab-adm-monitor');
                        let tabPayroll = document.getElementById('tab-adm-payroll');
                        let tabBbm = document.getElementById('tab-adm-bbm');
                        if (tabMonitor) tabMonitor.style.display = '';
                        if (tabPayroll) tabPayroll.style.display = '';
                        if (tabBbm) tabBbm.style.display = '';

                        let rekapGroup = document.getElementById('nav-rekap-group');
                        if (rekapGroup) rekapGroup.classList.add('active');
                        let targetAdminTab = (menu === 'trip-bbm') ? 'bbm' : 'payroll';
                        if (typeof initModulTripAdmin === 'function') {
                            initModulTripAdmin().then(() => {
                                if (typeof switchAdminTripTab === 'function') {
                                    switchAdminTripTab(targetAdminTab);
                                }
                            });
                        } else if (typeof initModulTrip === 'function') {
                            initModulTrip();
                        }
                        if (typeof switchAdminTripTab === 'function') {
                            switchAdminTripTab(targetAdminTab);
                        }
                    }
                } // <--- Dan ini penutup akhir fungsi pindahMenu(menu)

                // Fungsi Buka Tutup Sub-Menu Rekap
                function toggleSubMenu(e) {
                    e.stopPropagation(); // Mencegah klik bocor ke background
                    document.getElementById('submenu-rekap').classList.toggle('show');
                }

                // Kalau user klik sembarang tempat di layar, Sub-Menu otomatis tertutup
                document.addEventListener('click', function (e) {
                    let submenu = document.getElementById('submenu-rekap');
                    if (submenu.classList.contains('show') && !e.target.closest('#nav-rekap-group')) {
                        submenu.classList.remove('show');
                    }
                });

                function toggleModeInput() {
                    let modeRadio = document.querySelector('input[name="mode_input"]:checked');
                    let mode = modeRadio ? modeRadio.value : 'pakan';

                    if (mode === 'cf' && currentRole !== 'admin') {
                        alert("Akses Ditolak: Menu Cashflow & Dompet Reimburse hanya dapat diakses oleh Admin Pusat (Wildan).");
                        let radPakan = document.getElementById('mode_pakan');
                        if (radPakan) radPakan.checked = true;
                        mode = 'pakan';
                    }

                    if (mode === 'pakan') {
                        document.getElementById('form-pakan').classList.remove('hidden');
                        document.getElementById('form-cashflow').classList.add('hidden');
                    } else {
                        document.getElementById('form-pakan').classList.add('hidden');
                        document.getElementById('form-cashflow').classList.remove('hidden');
                    }
                }

                function switchTabAnalytics(tab) {
                    if (typeof window.ensurePetaSebaranAnalyticsUI === 'function') {
                        window.ensurePetaSebaranAnalyticsUI();
                    }
                    // SULAP DOM: Tarik paksa layar Pakan ke dalam wadah Analytics (Menyembuhkan blank HP & layout Desktop)
                    let viewPakan = document.getElementById('view-pakan');
                    let pageAnalytics = document.getElementById('page-analytics');
                    if (viewPakan && viewPakan.parentElement !== pageAnalytics) {
                        pageAnalytics.appendChild(viewPakan);
                    }

                    // Reset warna tab
                    document.getElementById('tab-global')?.classList.remove('active');
                    document.getElementById('tab-konsumen')?.classList.remove('active');
                    document.getElementById('tab-pakan')?.classList.remove('active');
                    document.getElementById('tab-peta')?.classList.remove('active');

                    // Sembunyikan semua konten
                    document.querySelectorAll('.analytics-view').forEach(v => v.classList.add('hidden'));

                    // Tampilkan tab yang dipilih
                    document.getElementById('tab-' + tab)?.classList.add('active');
                    document.getElementById('view-' + tab)?.classList.remove('hidden');

                    if (tab === 'peta' && typeof window.openTabPetaSebaranCBL === 'function') {
                        window.openTabPetaSebaranCBL();
                    }

                    // Jika admin membuka tab konsumen, sembunyikan sub-menu portal
                    if (tab === 'konsumen' && !window.isCustomerPortal) {
                        let portalTabs = document.getElementById('portal-submenu-tabs');
                        if (portalTabs) portalTabs.classList.add('hidden');
                        let formGroupRelasi = document.querySelector('#view-konsumen .form-group');
                        if (formGroupRelasi) formGroupRelasi.classList.remove('hidden');
                        let viewRingkasan = document.getElementById('view-ringkasan-relasi');
                        if (viewRingkasan) viewRingkasan.classList.remove('hidden');
                        let viewRiwayat = document.getElementById('view-portal-riwayat');
                        if (viewRiwayat) viewRiwayat.classList.add('hidden');
                    }

                    // SULAP DROPDOWN: Isi list otomatis ke server saat tab pakan ditekan
                    if (tab === 'pakan') {
                        let sel = document.getElementById('ap_pilih_pakan');
                        if (sel.options.length <= 1) {
                            sel.innerHTML = '<option value="">-- Memuat Daftar Pakan... --</option>';

                            // Tembak langsung ke master_pakan
                            fetch(`${SUPA_URL}/rest/v1/master_pakan?select=jenis_pakan`, {
                                headers: { 'apikey': SUPA_ANON_KEY, 'Authorization': `Bearer ${SUPA_ANON_KEY}` }
                            })
                                .then(r => r.json())
                                .then(data => {
                                    sel.innerHTML = '<option value="">-- Silakan Pilih Jenis Pakan --</option>';
                                    let pakanArr = data.map(d => d.jenis_pakan).sort();
                                    pakanArr.forEach(nama => sel.innerHTML += `<option value="${nama}">${nama}</option>`);
                                })
                                .catch(e => {
                                    sel.innerHTML = '<option value="">-- Gagal Muat, Cek Internet --</option>';
                                });

                            // Set default rentang waktu 30 hari ke belakang
                            let end = new Date();
                            let start = new Date(); start.setDate(end.getDate() - 30);
                            document.getElementById('ap_end').valueAsDate = end;
                            document.getElementById('ap_start').valueAsDate = start;
                        }
                    }
                }

                function bukaKeyboard(index) { activeKeyboardIndex = index; document.getElementById('custom-keyboard').classList.add('show'); let el = document.getElementById('qty-' + index); el.focus(); setTimeout(() => { el.scrollLeft = el.scrollWidth; }, 10); }
                function tutupKeyboard() { activeKeyboardIndex = null; document.getElementById('custom-keyboard').classList.remove('show'); document.querySelectorAll('.calc-input').forEach(el => el.blur()); }
                function ketikKeyboard(val) { if (activeKeyboardIndex !== null) { let el = document.getElementById('qty-' + activeKeyboardIndex); if (val === '+' && el.value.endsWith('+')) return; if (val === '+' && el.value === '') return; if (val === ',' && el.value.endsWith(',')) return; el.value += val; hitungCalc(activeKeyboardIndex); setTimeout(() => { el.scrollLeft = el.scrollWidth; }, 10); } }
                function hapusKeyboard() { if (activeKeyboardIndex !== null) { let el = document.getElementById('qty-' + activeKeyboardIndex); el.value = el.value.slice(0, -1); hitungCalc(activeKeyboardIndex); setTimeout(() => { el.scrollLeft = el.scrollWidth; }, 10); } }

                function hitungOprEkspedisiTrukAktif() {
                    let statusVal = document.getElementById('status')?.value || document.querySelector('input[name="status_radio"]:checked')?.value || '';
                    let nopolVal = String(document.getElementById('input_nopol_masuk')?.value || '').toUpperCase();
                    let isTrukKantor = nopolVal.includes('8749');
                    if (statusVal !== 'Masuk' || !isTrukKantor) {
                        return { eligible: false, nominal: 0, isSjm: false, kfKg: 0, sjmKg: 0, keterangan: '' };
                    }
                    let isSjm = false;
                    let sjmKg = 0;
                    let kfKg = 0;
                    let kfNames = [];
                    if (typeof currentItems !== 'undefined' && Array.isArray(currentItems)) {
                        currentItems.forEach((item, index) => {
                            let el = document.getElementById('qty-' + index);
                            let qty = el ? (parseFloat(el.getAttribute('data-total')) || parseFloat(el.value) || 0) : 0;
                            if (qty <= 0) return;
                            let nm = String(item.nama || item || '').toLowerCase();
                            if (nm.includes('sjm') || nm.includes('silase jagung manis')) {
                                isSjm = true;
                                sjmKg += qty;
                            } else if (/\bkf\b|kf3|kfzs|kf\s*\d|kurnia/.test(nm)) {
                                kfKg += qty;
                                kfNames.push(item.nama || 'KF');
                            }
                        });
                    }
                    let nomSjm = isSjm ? 600000 : 0;
                    let nomKf = Math.round(kfKg * 100);
                    let totalNom = nomSjm + nomKf;
                    if (totalNom <= 0) {
                        return { eligible: false, nominal: 0, isSjm: false, kfKg: 0, sjmKg: 0, keterangan: '' };
                    }
                    let nf = new Intl.NumberFormat('id-ID');
                    let parts = [];
                    if (isSjm) parts.push(`SJM (${nf.format(sjmKg)} Kg) Flat Rp 600.000/rit`);
                    if (kfKg > 0) parts.push(`Kurnia Feed ${[...new Set(kfNames)].join('/')} (${nf.format(kfKg)} Kg × Rp 100)`);
                    return {
                        eligible: true,
                        nominal: totalNom,
                        isSjm,
                        kfKg,
                        sjmKg,
                        keterangan: `OPR Ekspedisi Truk D 8749 UA - ${parts.join(' + ')}`
                    };
                }
                window.hitungOprEkspedisiTrukAktif = hitungOprEkspedisiTrukAktif;

                function updateEstimasiOprEkspedisi() {
                    let grp = document.getElementById('group-opr-ekspedisi');
                    let chk = document.getElementById('includeOprEkspedisi');
                    let est = document.getElementById('estimasi-opr-ekspedisi');
                    if (!grp || !chk || !est) return;
                    let info = hitungOprEkspedisiTrukAktif();
                    if (!info.eligible) {
                        grp.classList.add('hidden');
                        chk.checked = false;
                        window._oprEkspedisiUserToggled = false;
                        est.style.display = 'none';
                        return;
                    }
                    grp.classList.remove('hidden');
                    if (!window._oprEkspedisiUserToggled) {
                        chk.checked = true;
                    }
                    let nf = new Intl.NumberFormat('id-ID');
                    if (chk.checked) {
                        est.style.display = 'block';
                        est.innerHTML = `Total OPR Ekspedisi: <b>Rp ${nf.format(info.nominal)}</b><br><span style="font-weight:600; color:#475569; font-size:10px;">${info.keterangan}</span>`;
                    } else {
                        est.style.display = 'none';
                    }
                }
                window.updateEstimasiOprEkspedisi = updateEstimasiOprEkspedisi;

                function updateEstimasiBongkar() {
                    if (typeof updateEstimasiOprEkspedisi === 'function') updateEstimasiOprEkspedisi();
                    let checkbox = document.getElementById('uangBongkar');
                    let estimasiEl = document.getElementById('estimasi-bongkar');
                    if (!checkbox || !checkbox.checked) {
                        if (estimasiEl) estimasiEl.style.display = 'none';
                        return;
                    }
                    let grandTotalKg = 0;
                    currentItems.forEach(function (item, index) {
                        let el = document.getElementById('qty-' + index);
                        if (el) {
                            let qty = parseFloat(el.getAttribute('data-total')) || 0;
                            grandTotalKg += qty;
                        }
                    });
                    let tglForm = (document.getElementById('tanggal') && document.getElementById('tanggal').value)
                        ? document.getElementById('tanggal').value
                        : new Date().toISOString().split('T')[0];
                    let lokForm = (typeof getLokasiAktif === 'function') ? getLokasiAktif() : '/pm';
                    let tarifBm = getTarifBongkarMuatPerKg(lokForm, tglForm);
                    let biayaBongkar = Math.round(grandTotalKg * tarifBm);
                    if (estimasiEl) {
                        estimasiEl.innerText = `Total Upah (@Rp ${tarifBm}/Kg): Rp ` + new Intl.NumberFormat('id-ID').format(biayaBongkar);
                        estimasiEl.style.display = grandTotalKg > 0 ? 'block' : 'none';
                    }
                }

                function ubahQty(index, delta) { let el = document.getElementById('qty-' + index); let currentTotal = parseFloat(el.getAttribute('data-total')) || 0; let newVal = currentTotal + delta; if (newVal < 0) newVal = 0; el.value = newVal > 0 ? newVal.toString() : ""; hitungCalc(index); }

                function hitungCalc(index) {
                    let el = document.getElementById('qty-' + index);
                    let val = el.value.replace(/[^0-9+\-*/.,]/g, '');
                    if (el.value !== val) el.value = val;
                    let mathStr = val.replace(/,/g, '.');
                    let total = 0;
                    try {
                        while (mathStr.endsWith('+') || mathStr.endsWith('-') || mathStr.endsWith('*') || mathStr.endsWith('/')) mathStr = mathStr.slice(0, -1);
                        if (mathStr) total = new Function('return (' + mathStr + ')')();
                    } catch (e) { total = 0; }
                    el.setAttribute('data-total', total || 0);

                    let kemasan = parseFloat(el.getAttribute('data-kemasan')) || 0;
                    let satuan = el.getAttribute('data-satuan') || "Kg";
                    let namaItem = currentItems[index].nama.toLowerCase();
                    let namaKemasan = (satuan.toLowerCase() === 'ltr' || namaItem.includes('bio smart')) ? "Jirigen" : "Karung";
                    let lblKarung = document.getElementById('lbl-karung-' + index);
                    let hasilEl = document.getElementById('hasil-' + index);

                    if (kemasan > 0) {
                        let jmlKarung = total / kemasan;
                        el.setAttribute('data-karung', jmlKarung);
                        if (lblKarung) {
                            if (total > 0) {
                                let formatKarung = Number.isInteger(jmlKarung) ? jmlKarung : jmlKarung.toFixed(2);
                                lblKarung.innerText = `(${formatKarung} ${namaKemasan})`;
                            } else { lblKarung.innerText = ""; }
                        }
                    } else {
                        let jmlKarung = val.split(/[+\-*/]/).filter(x => parseFloat(x) > 0).length;
                        el.setAttribute('data-karung', jmlKarung);
                        if (hasilEl) {
                            let textHasil = "= " + Number(total || 0).toLocaleString('id-ID');
                            if (total > 0 && jmlKarung > 0) { textHasil += ` (${jmlKarung} Krg)`; }
                            hasilEl.innerText = textHasil;
                        }
                    }
                    updateEstimasiBongkar();
                    if (document.getElementById('status')?.value === 'Masuk' && typeof window.renderAutoSuggestPOBarangMasukCBL === 'function') {
                        clearTimeout(window._poSuggestTimer);
                        window._poSuggestTimer = setTimeout(() => window.renderAutoSuggestPOBarangMasukCBL(), 250);
                    }

                    // --- ALARM MINUS STOK LIVE (BERLAKU SEMUA GUDANG) ---
                    let namaPakanAktual = currentItems[index].nama;
                    let sisaStok = globalStokAktif[namaPakanAktual] || 0;
                    let warnEl = document.getElementById('warn-stok-' + index);
                    let statusTrx = document.getElementById('status').value;

                    // Alarm hanya menyala jika status "Keluar" dan jumlah melebihi stok
                    if (statusTrx === "Keluar" && total > sisaStok && total > 0) {
                        if (warnEl) {
                            warnEl.style.display = "block";
                            warnEl.innerHTML = `⚠️ Sisa stok di server hanya ${new Intl.NumberFormat('id-ID').format(sisaStok)} Kg!`;
                        }
                        el.style.color = "#c62828";
                        el.style.borderColor = "#c62828";
                        el.style.backgroundColor = "#ffebee";
                    } else {
                        if (warnEl) warnEl.style.display = "none";
                        el.style.color = "#333";
                        el.style.borderColor = "#DBE4C9";
                        el.style.backgroundColor = "#fff";
                    }

                    if (typeof updateLivePricingDisplay === 'function') updateLivePricingDisplay();
                    if (typeof renderPreviewReturDO === 'function') renderPreviewReturDO();
                }

                function hapusPendingData(timestamp) {
                    if (!confirm("Hapus data backup/pending ini?")) return;
                    let pendingMaster = JSON.parse(localStorage.getItem('pending_master_data') || "[]");
                    let target = pendingMaster.find(p => p.timestamp === timestamp);
                    let newPending = pendingMaster.filter(p => p.timestamp !== timestamp);
                    localStorage.setItem('pending_master_data', JSON.stringify(newPending));
                    let idx = rawMasterGlobal.findIndex(x => x.timestamp === timestamp && x.isPending);
                    if (idx !== -1) rawMasterGlobal.splice(idx, 1);
                    if (target) {
                        let piutangCache = JSON.parse(localStorage.getItem('piutang_ptcbl_cache') || "{}");
                        let parts = target.tgl.split('-');
                        if (parts.length === 3) {
                            let tglPiutang = parts[2] + "/" + parts[1] + "/" + parts[0].substring(2);
                            for (let key in piutangCache) {
                                if (key.toLowerCase().startsWith(target.relasi.toLowerCase())) {
                                    let dateObj = piutangCache[key].dates[tglPiutang];
                                    if (dateObj && dateObj.isLokal) {
                                        let itemIdx = dateObj.items.findIndex(it => it.pakan === target.pakan && it.qty === target.qty);
                                        if (itemIdx !== -1) {
                                            let nominalHapus = dateObj.items[itemIdx].nominal;
                                            dateObj.items.splice(itemIdx, 1);
                                            dateObj.tagihan -= nominalHapus;
                                            dateObj.sisaNyata -= nominalHapus;
                                            piutangCache[key].total -= nominalHapus;
                                            if (dateObj.items.length === 0) delete piutangCache[key].dates[tglPiutang];
                                            if (Object.keys(piutangCache[key].dates).length === 0) delete piutangCache[key];
                                            try { localStorage.setItem('piutang_ptcbl_cache', JSON.stringify(piutangCache)); } catch (e) { console.warn("Quota full:", e); }
                                            dataPiutangLokal = piutangCache;
                                            break;
                                        }
                                    }
                                }
                            }
                        }
                    }
                    terapkanFilter();
                    let activeDate = document.querySelector('.cal-day.selected');
                    if (activeDate) klikTanggalMaster(activeDate.id.replace('cal-', ''));
                    if (!document.getElementById('page-piutang').classList.contains('hidden')) {
                        renderListPiutang();
                    }
                }

                function bukaModalKoreksi() {
                    document.getElementById('modal-koreksi').classList.remove('hidden');
                    aturFormKoreksi(); // Panggil biar dropdown terisi
                }
                function tutupModalKoreksi() { document.getElementById('modal-koreksi').classList.add('hidden'); }

                let fileBase64_Reject = ""; let fileMime_Reject = "";

                function aturFormKoreksi() {
                    let tipe = document.getElementById('tipe_koreksi').value;
                    let divFisik = document.getElementById('div_blok_fisik');
                    let divReject = document.getElementById('div_reject_extra');
                    let divTransaksiFasilitas = document.getElementById('div_fasilitas_transaksi');
                    let divTransaksiCatatan = document.getElementById('div_catatan_transaksi');
                    let lblSistem = document.getElementById('lbl_blok_sistem');
                    let selSistem = document.getElementById('koreksi_blok_sistem');
                    let selPakan = document.getElementById('koreksi_pakan');

                    // Bikin Dropdown Pakan Otomatis sesuai isi gudang (cuma dirender 1x)
                    if (selPakan.options.length === 0 && currentItems.length > 0) {
                        selPakan.innerHTML = '<option value="">-- Pilih Pakan --</option>';
                        currentItems.forEach(item => {
                            selPakan.innerHTML += `<option value="${item.nama}">${item.nama}</option>`;
                        });
                    }

                    if (tipe === 'transaksi') {
                        divFisik.classList.add('hidden');
                        divReject.classList.add('hidden');
                        lblSistem.classList.add('hidden');
                        selSistem.classList.add('hidden');
                        divTransaksiFasilitas.classList.remove('hidden');
                        divTransaksiCatatan.classList.remove('hidden');
                    } else if (tipe === 'reject') {
                        divFisik.classList.add('hidden');
                        divReject.classList.remove('hidden');
                        lblSistem.classList.remove('hidden');
                        selSistem.classList.remove('hidden');
                        divTransaksiFasilitas.classList.add('hidden');
                        divTransaksiCatatan.classList.add('hidden');
                        lblSistem.innerText = "Lokasi Barang Reject/Dibuang:";
                    } else {
                        divFisik.classList.remove('hidden');
                        divReject.classList.add('hidden');
                        lblSistem.classList.remove('hidden');
                        selSistem.classList.remove('hidden');
                        divTransaksiFasilitas.classList.add('hidden');
                        divTransaksiCatatan.classList.add('hidden');
                        lblSistem.innerText = "Dipotong Sistem Dari:";
                    }
                }

                function previewFotoReject(input) {
                    let file = input.files[0];
                    if (file) {
                        let reader = new FileReader();
                        reader.onload = function (e) {
                            document.getElementById('koreksi_foto_preview_container').classList.remove('hidden');
                            document.getElementById('koreksi_foto_preview').src = e.target.result;
                            let img = new Image();
                            img.onload = function () {
                                let canvas = document.createElement('canvas');
                                const MAX_WIDTH = 1000; let w = img.width, h = img.height;
                                if (w > MAX_WIDTH) { h *= MAX_WIDTH / w; w = MAX_WIDTH; }
                                canvas.width = w; canvas.height = h;
                                let ctx = canvas.getContext('2d'); ctx.drawImage(img, 0, 0, w, h);
                                let dataUrl = canvas.toDataURL('image/jpeg', 0.70);
                                fileBase64_Reject = dataUrl.split(',')[1];
                                fileMime_Reject = 'image/jpeg';
                            };
                            img.src = e.target.result;
                        };
                        reader.readAsDataURL(file);
                    } else {
                        document.getElementById('koreksi_foto_preview_container').classList.add('hidden');
                        fileBase64_Reject = ""; fileMime_Reject = "";
                    }
                }

                function kirimKoreksiSistem() {
                    let tipe = document.getElementById('tipe_koreksi').value;
                    let pakan = document.getElementById('koreksi_pakan').value;
                    let qty = parseFloat(document.getElementById('koreksi_qty').value);
                    let blokSistem = document.getElementById('koreksi_blok_sistem').value;
                    let blokFisik = document.getElementById('koreksi_blok_fisik').value;
                    let tindakan = document.getElementById('koreksi_tindakan').value.trim();
                    let petugas = activeUser || "Admin";

                    if (!pakan || isNaN(qty) || qty <= 0) { alert("⚠️ Pakan dan Qty (Kg) wajib diisi dengan benar!"); return; }
                    if (tipe === 'reject' && (!tindakan || !fileBase64_Reject)) { alert("⚠️ Untuk barang Reject, Tindakan Eksekusi dan Foto Bukti WAJIB diisi!"); return; }

                    let tglSekarang = new Date().toISOString().split('T')[0];
                    let timeHash = Date.now();
                    let lokasiGudang = getLokasiAktif();

                    if (tipe === 'transaksi') {
                        let f_fasilitas = lokasiGudang;
                        let f_sifat = document.getElementById('koreksi_sifat').value;
                        let f_relasi = document.getElementById('koreksi_relasi').value.trim();
                        let f_catatan = document.getElementById('koreksi_catatan').value.trim();

                        if (!f_relasi) { alert("⚠️ Relasi wajib diisi untuk Koreksi Transaksi!"); return; }

                        let payloadKoreksi = {
                            device_id: window.myDeviceId, petugas: petugas, lokasi: f_fasilitas, tanggal: tglSekarang,
                            status: f_sifat, relasi: f_relasi, ekor: 0,
                            alamat: "-", ongkir: "", catatan: f_catatan ? `[KOREKSI] ${f_catatan}` : "[KOREKSI] Penyesuaian",
                            items: { [pakan]: qty }, detail_items: { [pakan]: { harga: 0, satuan: "Kg" } },
                            hashStr: `KOREKSITX_${pakan}_${qty}_${timeHash}`
                        };

                        if (f_fasilitas === "/kandang" || f_fasilitas === "/spn_kandang") {
                            if (globalStokAktif[pakan] === undefined) globalStokAktif[pakan] = 0;
                            if (f_sifat === "Masuk") globalStokAktif[pakan] += qty;
                            else globalStokAktif[pakan] -= qty;
                            localStorage.setItem('stok_live_ptcbl', JSON.stringify(globalStokAktif));
                            let ind = document.getElementById('stok-kandang-indicator');
                            if (ind) ind.innerHTML = ICON_CLOUD;
                            renderLiveStokDiInput();
                        }

                        suntikCacheOptimistic(payloadKoreksi);
                        simpanKeAntrianLokal(payloadKoreksi);
                        alert("✅ Koreksi Laporan berhasil dicatat!");

                    } else if (tipe === 'mutasi') {
                        if (blokSistem === blokFisik) return alert("⚠️ Blok Sistem dan Blok Fisik tidak boleh sama!");

                        let payloadKembali = {
                            device_id: window.myDeviceId, petugas: petugas, lokasi: lokasiGudang, tanggal: tglSekarang,
                            status: "Masuk (Retur)", relasi: "KOREKSI - KEMBALI", ekor: 0,
                            alamat: `Kembali ke ${blokSistem}`, ongkir: "", catatan: "Koreksi Salah Blok (Pengembalian)",
                            items: { [pakan]: qty }, detail_items: { [pakan]: { harga: 1, satuan: "Kg" } },
                            hashStr: `KEMBALI_${pakan}_${qty}_${timeHash}`
                        };
                        let payloadPotongUlang = {
                            device_id: window.myDeviceId, petugas: petugas, lokasi: lokasiGudang, tanggal: tglSekarang,
                            status: "Keluar", relasi: "KOREKSI - POTONG FISIK", ekor: 0,
                            alamat: `Potong aktual dari ${blokFisik}`, ongkir: "", catatan: "Koreksi Salah Blok (Potong Ulang)",
                            items: { [pakan]: qty }, detail_items: { [pakan]: { harga: 0, satuan: "Kg" } },
                            hashStr: `POTONG_${pakan}_${qty}_${timeHash}`
                        };

                        suntikCacheOptimistic(payloadKembali);
                        suntikCacheOptimistic(payloadPotongUlang);
                        simpanKeAntrianLokal(payloadKembali);
                        simpanKeAntrianLokal(payloadPotongUlang);
                        alert("✅ Koreksi Blok berhasil dicatat!");

                    } else if (tipe === 'reject') {
                        let payloadReject = {
                            device_id: window.myDeviceId, petugas: petugas, lokasi: lokasiGudang, tanggal: tglSekarang,
                            status: "Keluar", relasi: "KOREKSI - REJECT", ekor: 0,
                            alamat: `Dipotong dari ${blokSistem}`, ongkir: "", catatan: `[REJECT] ${tindakan}`,
                            items: { [pakan]: qty }, detail_items: { [pakan]: { harga: 0, satuan: "Kg" } },
                            fileSJ: { base64: fileBase64_Reject, mime: fileMime_Reject },
                            hashStr: `REJECT_${pakan}_${qty}_${timeHash}`
                        };

                        suntikCacheOptimistic(payloadReject);
                        simpanKeAntrianLokal(payloadReject);
                        alert("✅ Barang Reject berhasil dicatat beserta bukti fotonya!");
                    }

                    tutupModalKoreksi();
                    document.getElementById('koreksi_qty').value = "";
                    document.getElementById('koreksi_relasi').value = "";
                    document.getElementById('koreksi_catatan').value = "";
                    document.getElementById('koreksi_tindakan').value = "";
                    document.getElementById('koreksi_foto').value = "";
                    document.getElementById('koreksi_foto_preview_container').classList.add('hidden');
                    fileBase64_Reject = ""; fileMime_Reject = "";
                }

                function tarikDataRekapDB(forceRefresh = false) {
                    let bulan = document.getElementById('f_bulan').value;
                    let tahun = document.getElementById('f_tahun').value;
                    let cacheKey = `rekap_cbl_${tahun}_${bulan}`;
                    let savedData = localStorage.getItem(cacheKey);

                    if (savedData && !forceRefresh) {
                        let parsed = JSON.parse(savedData);
                        rawCashflowGlobal = parsed.rawCashflow;
                        currentBulan = bulan; currentTahun = tahun;
                        let pendingMaster = JSON.parse(localStorage.getItem('pending_master_data') || "[]");
                        let currentPending = pendingMaster.filter(x => x.tgl.startsWith(`${tahun}-${("0" + bulan).slice(-2)}`));
                        rawMasterGlobal = [...parsed.rawMaster, ...currentPending];
                        document.getElementById('info-cache').innerHTML = `<span class="material-symbols-outlined" style="font-size:14px; vertical-align:middle;">task_alt</span> Data Offline: ditarik ${parsed.waktuTarik}`; document.getElementById('info-cache').style.color = "#8AA624";
                        document.getElementById('rekap-calendar').classList.remove('hidden'); terapkanFilter();
                        return;
                    }

                    if (!navigator.onLine) {
                        if (!savedData) alert("Data bulan ini belum ada di HP. Butuh koneksi internet untuk menarik pertama kali!");
                        return;
                    }

                    document.getElementById('rekap-summary-container').innerHTML = "";
                    document.getElementById('rekap-calendar').classList.add('hidden');
                    document.getElementById('btn-copy-rekap').classList.add('hidden');
                    document.getElementById('rekap-hasil').innerHTML = '<div class="loader">Menarik Database dari Supabase...</div>';
                    document.getElementById('info-cache').innerHTML = `<span class="material-symbols-outlined icon-spin" style="font-size:14px; vertical-align:middle;">sync</span> Menyinkronkan data...`;
                    document.getElementById('info-cache').style.color = "#FEA405";

                    let startDate = `${tahun}-${("0" + bulan).slice(-2)}-01`;
                    let lastDate = new Date(tahun, bulan, 0);
                    let endDay = ("0" + lastDate.getDate()).slice(-2);
                    let endMonth = ("0" + (lastDate.getMonth() + 1)).slice(-2);
                    let endDate = `${tahun}-${endMonth}-${endDay}`;

                    // 🚀 TEMBAK KE TABEL SUPABASE TAPI HANYA KOLOM YANG DIBUTUHKAN (SUPER CEPAT)
                    Promise.all([
                        fetchSupabaseAll(`${SUPA_URL}/rest/v1/transaksi_pakan?tanggal=gte.${startDate}&tanggal=lte.${endDate}&select=id,tanggal,waktu_input,cabang,status,relasi,pakan,qty,catatan,armada,po_id`),
                        fetchSupabaseAll(`${SUPA_URL}/rest/v1/cashflow?tanggal=gte.${startDate}&tanggal=lte.${endDate}&select=tanggal,jenis,metode,kategori,relasi,nominal`)
                    ])
                        .then(([masterData, cfData]) => {
                            if (masterData.error || cfData.error) throw new Error(masterData.message || cfData.message);

                            let serverMaster = masterData.map(row => {
                                let cKat = "Penjualan"; let cGroup = "Keluar";
                                let namaRelasi = String(row.relasi).toLowerCase();
                                let catatanLengkap = String(row.catatan || "").toLowerCase();
                                let cabangLower = String(row.cabang).toLowerCase();

                                // 🔥 LOGIKA OTAK AKUNTAN V4 (TERMASUK BX, DOMBA, DLL)
                                if (String(row.status).toLowerCase().includes("masuk")) {
                                    cGroup = "Masuk";
                                    if (catatanLengkap.includes("gudang") || namaRelasi.includes("mutasi")) cKat = "Mutasi";
                                    else cKat = "Masuk";
                                } else {
                                    let relMatchObj = (Array.isArray(globalRelasi) ? globalRelasi : []).find(r => (r.nama || '').toLowerCase() === namaRelasi);
                                    let isRelKonsumen = relMatchObj && relMatchObj.kategori && (
                                        relMatchObj.kategori.toLowerCase() === 'konsumen' || 
                                        relMatchObj.kategori.toLowerCase() === 'peternak' || 
                                        relMatchObj.kategori.toLowerCase() === 'mitra'
                                    );
                                    let kelompokSapiList = ['bx', 'domba', 'rd', 'rl', 'darbun', 'laktasi', 'kapalang', 'dewasa', 'jantan', 'pedet', 'kerbau', 'bunting', 'kambing'];

                                    if (!isRelKonsumen && (namaRelasi === "rd" || namaRelasi === "rl" || namaRelasi === "darbun" || namaRelasi === "laktasi" || namaRelasi.includes("giling"))) {
                                        cKat = "Giling";
                                    }
                                    else if (!isRelKonsumen && (cabangLower.includes('kandang') || namaRelasi === "kandang" || namaRelasi === "kandang pm" || namaRelasi === "cibulakan" || kelompokSapiList.includes(namaRelasi))) {
                                        cKat = "Pemakaian";
                                    }
                                    else if (!isRelKonsumen && (namaRelasi.includes("rph") || namaRelasi.includes("spn") || namaRelasi.includes("pembibitan") || namaRelasi.includes("mutasi"))) {
                                        cKat = "Mutasi";
                                    }
                                    else {
                                        cKat = "Penjualan";
                                    }
                                }

                                return {
                                    id: row.id, tgl: row.tanggal, gudang: row.cabang, kat: cKat, catGroup: cGroup, status: row.status, relasi: row.relasi, pakan: row.pakan, qty: parseFloat(row.qty) || 0, catatan: row.catatan || '', armada: row.armada || '', po_id: row.po_id || null, isPending: false, timestamp: new Date(row.waktu_input || row.tanggal).getTime()
                                };
                            });

                            let serverCF = cfData.map(row => {
                                let isMasuk = String(row.jenis).toLowerCase().includes("masuk");
                                return { tgl: row.tanggal, metode: row.metode || "Cash", katCF: row.kategori || "Lainnya", relasi: row.relasi || "-", debet: isMasuk ? parseFloat(row.nominal) : 0, kredit: !isMasuk ? parseFloat(row.nominal) : 0, isPending: false };
                            });

                            let waktuSekarang = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });

                            // 🔥 LOGIKA AUTO-SAPU BERSIH MEMORI SAAT PENUH (QUOTA EXCEEDED FIX) 🔥
                            let payloadData = { rawMaster: serverMaster, rawCashflow: serverCF, waktuTarik: waktuSekarang };
                            try {
                                localStorage.setItem(cacheKey, JSON.stringify(payloadData));
                            } catch (e) {
                                console.warn("Memori Penuh! Sedang menghapus cache bulan-bulan lama...");
                                // Cari dan hapus semua cache rekap_cbl_ yang BUKAN bulan ini
                                let keysToTrash = [];
                                for (let i = 0; i < localStorage.length; i++) {
                                    let k = localStorage.key(i);
                                    if (k && k.startsWith('rekap_cbl_') && k !== cacheKey) {
                                        keysToTrash.push(k);
                                    }
                                }
                                keysToTrash.forEach(k => localStorage.removeItem(k));

                                // Coba simpan lagi setelah dibersihkan
                                try {
                                    localStorage.setItem(cacheKey, JSON.stringify(payloadData));
                                } catch (err) {
                                    console.error("Gagal nyimpan meski memori udah dikuras. Data terlalu besar.");
                                }
                            }

                            currentBulan = bulan; currentTahun = tahun; rawCashflowGlobal = serverCF; rawMasterGlobal = serverMaster;

                            document.getElementById('info-cache').innerHTML = `<span class="material-symbols-outlined" style="font-size:14px; vertical-align:middle;">cloud_done</span> Data Supabase: ditarik ${waktuSekarang}`;
                            document.getElementById('info-cache').style.color = "#8AA624";

                            terapkanFilter();
                        })
                        .catch(e => {
                            document.getElementById('rekap-hasil').innerHTML = `<div style="color:red; text-align:center;">Gagal memuat: ${e.message}</div>`;
                            document.getElementById('info-cache').innerText = "Gagal menyinkronkan data."; document.getElementById('info-cache').style.color = "red";
                        });
                }

                function terapkanFilter() {
                    if (rawMasterGlobal.length === 0 && rawCashflowGlobal.length === 0) return;
                    let kategoriArr = Array.from(document.querySelectorAll('input[name="f_kategori"]:checked')).map(cb => cb.value);
                    let gudang = document.querySelector('input[name="f_gudang"]:checked').value;
                    globalDataBulan = {}; let summary = { penjualan: 0, mutasi: 0, masuk: 0, giling: 0, totalMasuk: 0, totalKeluar: 0 };

                    if (kategoriArr.includes('Cashflow')) {
                        rawCashflowGlobal.forEach(row => {
                            if (!globalDataBulan[row.tgl]) globalDataBulan[row.tgl] = { isCashflow: true, dots: { green: true }, Masuk: {}, Keluar: {} };
                            if (row.debet > 0) { if (!globalDataBulan[row.tgl].Masuk[row.katCF]) globalDataBulan[row.tgl].Masuk[row.katCF] = []; globalDataBulan[row.tgl].Masuk[row.katCF].push(row); summary.totalMasuk += row.debet; }
                            if (row.kredit > 0) { if (!globalDataBulan[row.tgl].Keluar[row.katCF]) globalDataBulan[row.tgl].Keluar[row.katCF] = []; globalDataBulan[row.tgl].Keluar[row.katCF].push(row); summary.totalKeluar += row.kredit; }
                        });
                    } else {
                        rawMasterGlobal.forEach(row => {
                            if (gudang !== "ALL" && row.gudang !== gudang) return; let pass = false;
                            if (kategoriArr.includes("ALL")) pass = true;
                            else {
                                if (kategoriArr.includes("Penjualan & Mutasi") && (row.kat === "Penjualan" || row.kat === "Mutasi")) pass = true;
                                if (kategoriArr.includes("Masuk") && row.kat === "Masuk") pass = true;
                                if (kategoriArr.includes("Pemakaian") && row.kat === "Pemakaian") pass = true;
                                if (kategoriArr.includes("Giling") && row.kat === "Giling") pass = true;
                            }
                            if (!pass) return;

                            // SULAP ONGKIR: Jangan hitung Rit ongkir sebagai Kg!
                            let isOngkirRekap = String(row.pakan).toLowerCase().includes('ongkir');
                            if (!isOngkirRekap) {
                                if (row.kat === "Penjualan") summary.penjualan += row.qty;
                                if (row.kat === "Mutasi") summary.mutasi += row.qty;
                                if (row.kat === "Masuk") summary.masuk += row.qty;
                                if (row.kat === "Giling") summary.giling += row.qty;
                            }

                            if (!globalDataBulan[row.tgl]) globalDataBulan[row.tgl] = { isCashflow: false, dots: {}, items: {} };

                            if (row.kat === "Penjualan" || row.kat === "Mutasi") globalDataBulan[row.tgl].dots.green = true;
                            if (row.kat === "Masuk") globalDataBulan[row.tgl].dots.yellow = true;
                            if (row.kat === "Pemakaian") globalDataBulan[row.tgl].dots.blue = true;
                            if (row.kat === "Giling") globalDataBulan[row.tgl].dots.purple = true;

                            // 🔥 PERBAIKAN: Grouping layar ditarik dari "kat", bukan catGroup lagi!
                            if (!globalDataBulan[row.tgl].items[row.kat]) globalDataBulan[row.tgl].items[row.kat] = {};
                            if (!globalDataBulan[row.tgl].items[row.kat][row.relasi]) globalDataBulan[row.tgl].items[row.kat][row.relasi] = [];

                            let exist = globalDataBulan[row.tgl].items[row.kat][row.relasi].find(x => x.pakan === row.pakan && x.isPending === row.isPending);
                            if (exist) { exist.qty += row.qty; if (row.id && !exist.id) exist.id = row.id; } else { globalDataBulan[row.tgl].items[row.kat][row.relasi].push({ id: row.id || null, pakan: row.pakan, qty: row.qty, catatan: row.catatan || '', armada: row.armada || '', po_id: row.po_id || null, isPending: row.isPending, timestamp: row.timestamp }); }
                        });
                    }
                    renderMonthlySummary(summary, kategoriArr, currentBulan, currentTahun); renderCalendar(currentBulan, currentTahun, kategoriArr);
                    document.getElementById('rekap-hasil').innerHTML = '<div style="text-align:center; padding:20px; color:#888; font-size:12px; font-weight:bold;">👆 Pilih tanggal kalender untuk melihat detail.</div>'; document.getElementById('btn-copy-rekap').classList.add('hidden');
                }

                function handleKatChange(checkbox) {
                    let allCb = document.getElementById('kat_all');
                    let cfCb = document.getElementById('kat_cf');
                    let pakanCbs = document.querySelectorAll('input[name="f_kategori"]:not(#kat_all):not(#kat_cf)');
                    let allInputs = document.querySelectorAll('input[name="f_kategori"]');

                    if (checkbox.value === 'ALL') {
                        if (checkbox.checked) { allInputs.forEach(cb => { if (cb.id !== 'kat_all') cb.checked = false; }); } else { checkbox.checked = true; }
                    }
                    else if (checkbox.value === 'Cashflow') {
                        if (checkbox.checked) { allInputs.forEach(cb => { if (cb.id !== 'kat_cf') cb.checked = false; }); } else { allCb.checked = true; }
                    }
                    else {
                        if (checkbox.checked) { allCb.checked = false; cfCb.checked = false; } else { let adaPakanNyala = Array.from(pakanCbs).some(cb => cb.checked); if (!adaPakanNyala) { allCb.checked = true; } }
                    }
                    terapkanFilter();
                }

                function renderMonthlySummary(summary, kategoriArr, bulan, tahun) {
                    let bNames = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
                    let html = `<div class="summary-card"><div style="font-weight:bold; margin-bottom:15px; border-bottom: 1px solid rgba(255,255,255,0.2); padding-bottom: 5px; display:flex; align-items:center; gap:5px;"><span class="material-symbols-outlined" style="font-size:18px;">bar_chart</span> Rekap Global ${bNames[bulan - 1]} ${tahun}</div>`;
                    if (kategoriArr.includes('Cashflow')) {
                        let masuk = new Intl.NumberFormat('id-ID').format(summary.totalMasuk); let keluar = new Intl.NumberFormat('id-ID').format(summary.totalKeluar); let saldoStr = new Intl.NumberFormat('id-ID').format(Math.abs(summary.totalMasuk - summary.totalKeluar)); let sign = (summary.totalMasuk - summary.totalKeluar) >= 0 ? "+" : "-";
                        html += `<div class="sum-title"><span class="material-symbols-outlined" style="font-size:14px;">account_balance</span> Saldo Kas Bersih</div><div class="sum-val">${sign} Rp ${saldoStr}</div><div class="sum-row"><div class="sum-box"><div class="sum-title">Uang Masuk</div><div style="font-size:13px; font-weight:bold;">Rp ${masuk}</div></div><div class="sum-box"><div class="sum-title">Uang Keluar</div><div style="font-size:13px; font-weight:bold;">Rp ${keluar}</div></div></div>`;
                    } else {
                        let jual = new Intl.NumberFormat('id-ID').format(summary.penjualan || 0); let mutasi = new Intl.NumberFormat('id-ID').format(summary.mutasi || 0); let masuk = new Intl.NumberFormat('id-ID').format(summary.masuk || 0); let giling = new Intl.NumberFormat('id-ID').format(summary.giling || 0);
                        html += `<div class="sum-title"><span class="material-symbols-outlined" style="font-size:14px;">shopping_cart</span> Total Penjualan</div><div class="sum-val">${jual} Kg</div><div class="sum-row" style="gap: 5px;"><div class="sum-box"><div class="sum-title">Total Mutasi</div><div style="font-size:13px; font-weight:bold; color:#DBE4C9;">${mutasi} Kg</div></div><div class="sum-box"><div class="sum-title">Brg Masuk</div><div style="font-size:13px; font-weight:bold; color:#FEA405;">${masuk} Kg</div></div><div class="sum-box"><div class="sum-title">Giling</div><div style="font-size:13px; font-weight:bold; color:#ce93d8;">${giling} Kg</div></div></div>`;
                    }
                    html += `</div>`; document.getElementById('rekap-summary-container').innerHTML = html;
                }

                function renderCalendar(bulan, tahun, kategoriArr) {
                    let daysInMonth = new Date(tahun, bulan, 0).getDate(); let firstDayIndex = new Date(tahun, bulan - 1, 1).getDay(); let html = '';
                    if (!kategoriArr.includes('Cashflow')) {
                        html += `<div style="display: flex; flex-wrap: wrap; gap: 10px; justify-content: center; margin-bottom: 15px; font-size: 11px; font-weight: bold; color: #555;"><div style="display:flex; align-items:center; gap:4px;"><div class="dot dot-green"></div> Pjl/Mut</div><div style="display:flex; align-items:center; gap:4px;"><div class="dot dot-yellow"></div> Masuk</div><div style="display:flex; align-items:center; gap:4px;"><div class="dot dot-blue"></div> Pemakaian</div><div style="display:flex; align-items:center; gap:4px;"><div class="dot dot-purple"></div> Giling</div></div>`;
                    }
                    html += '<div class="cal-grid">';['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'].forEach(d => html += `<div class="cal-header">${d}</div>`); for (let i = 0; i < firstDayIndex; i++) html += `<div></div>`;
                    for (let d = 1; d <= daysInMonth; d++) {
                        let dateStr = `${tahun}-${("0" + bulan).slice(-2)}-${("0" + d).slice(-2)}`; let dayData = globalDataBulan[dateStr]; let dotsHtml = "";
                        if (dayData && dayData.dots) { if (dayData.dots.green) dotsHtml += '<div class="dot dot-green"></div>'; if (dayData.dots.yellow) dotsHtml += '<div class="dot dot-yellow"></div>'; if (dayData.dots.blue) dotsHtml += '<div class="dot dot-blue"></div>'; if (dayData.dots.purple) dotsHtml += '<div class="dot dot-purple"></div>'; }
                        html += `<div class="cal-day ${dayData ? 'active' : ''}" id="cal-${dateStr}" ${dayData ? `onclick="klikTanggalMaster('${dateStr}')"` : ''}>${d}<div class="dot-container">${dotsHtml}</div></div>`;
                    }
                    html += '</div>'; document.getElementById('rekap-calendar').innerHTML = html; document.getElementById('rekap-calendar').classList.remove('hidden');
                }

                function klikTanggalMaster(dateStr) {
                    document.querySelectorAll('.cal-day').forEach(el => el.classList.remove('selected')); document.getElementById(`cal-${dateStr}`).classList.add('selected');
                    let dayData = globalDataBulan[dateStr]; let container = document.getElementById('rekap-hasil'); let html = ''; let textWA = `*REKAP TANGGAL ${dateStr.split('-').reverse().join('/')}*\n\n`;

                    if (dayData.isCashflow) {
                        let totalIn = 0; let totalOut = 0;
                        html += `<div class="rekap-card" style="border-top: 4px solid #8AA624;"><div class="rekap-title">UANG MASUK</div>`;
                        textWA += `🟢 *UANG MASUK*\n`;
                        for (let kat in dayData.Masuk) {
                            html += `<div style="font-weight:bold; font-size:13px; color:#8AA624; margin-top:10px;">[${kat}]</div>`;
                            textWA += `\n[${kat}]\n`;
                            dayData.Masuk[kat].forEach(trx => {
                                html += `<div class="rekap-item" style="margin-left: 10px;"><span>- ${trx.relasi}</span><span style="font-weight:bold;">Rp ${new Intl.NumberFormat('id-ID').format(trx.debet)}</span></div>`;
                                textWA += `- ${trx.relasi} : Rp ${new Intl.NumberFormat('id-ID').format(trx.debet)}\n`;
                                totalIn += trx.debet;
                            });
                        }
                        html += `</div>`;
                        textWA += `_Sub Total Masuk: Rp ${new Intl.NumberFormat('id-ID').format(totalIn)}_\n\n`;

                        html += `<div class="rekap-card" style="border-top: 4px solid #FEA405;"><div class="rekap-title">UANG KELUAR</div>`;
                        textWA += `🔴 *UANG KELUAR*\n`;
                        for (let kat in dayData.Keluar) {
                            html += `<div style="font-weight:bold; font-size:13px; color:#FEA405; margin-top:10px;">[${kat}]</div>`;
                            textWA += `\n[${kat}]\n`;
                            dayData.Keluar[kat].forEach(trx => {
                                html += `<div class="rekap-item" style="margin-left: 10px;"><span>- ${trx.relasi}</span><span style="font-weight:bold;">Rp ${new Intl.NumberFormat('id-ID').format(trx.kredit)}</span></div>`;
                                textWA += `- ${trx.relasi} : Rp ${new Intl.NumberFormat('id-ID').format(trx.kredit)}\n`;
                                totalOut += trx.kredit;
                            });
                        }
                        html += `</div>`;
                        textWA += `_Sub Total Keluar: Rp ${new Intl.NumberFormat('id-ID').format(totalOut)}_\n\n`;
                        textWA += `*💰 SALDO HARI INI: Rp ${new Intl.NumberFormat('id-ID').format(totalIn - totalOut)}*`;

                    } else {
                        for (let kat in dayData.items) {
                            let colorCode = kat === "Masuk" ? "#FEA405" : (kat === "Pemakaian" ? "#4A90E2" : (kat === "Giling" ? "#9C27B0" : "#8AA624"));
                            html += `<div class="rekap-card" style="border-top: 4px solid ${colorCode};"><div class="rekap-title" style="font-size:15px; color:#333;">KATEGORI: ${kat.toUpperCase()}</div>`; textWA += `📌 *${kat.toUpperCase()}*\n`; let grandTotalKategori = 0;
                            for (let relasi in dayData.items[kat]) {
                                let relItems = dayData.items[kat][relasi] || [];
                                let firstMasukId = (kat === "Masuk") ? (relItems.find(x => x.id && !x.isPending)?.id || null) : null;
                                let btnLengkapiRekap = (kat === "Masuk" && currentRole === 'admin' && firstMasukId)
                                    ? `<button type="button" onclick="bukaModalLengkapiMasukAdmin(${firstMasukId})" style="background:#f0fdf4; color:#15803d; border:1px solid #86efac; border-radius:6px; padding:3px 8px; font-size:10.5px; font-weight:700; cursor:pointer; display:inline-flex; align-items:center; gap:4px;"><span class="material-symbols-outlined" style="font-size:13px;">fact_check</span> Lengkapi Data</button>`
                                    : '';
                                html += `<div style="font-weight:bold; font-size:13px; margin-top:10px; color:#444; display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;"><span>${relasi}</span>${btnLengkapiRekap}</div>`; textWA += `👤 ${relasi}\n`; let subTotal = 0;
                                dayData.items[kat][relasi].forEach(item => {
                                    let pendingStyle = item.isPending ? `background-color: #fff8e1; border-left: 3px solid #FEA405; padding-left: 5px; margin-bottom: 2px; border-radius: 4px;` : ``;
                                    let pendingText = item.isPending ? `<span style="font-size:10px; color:#FEA405; font-style:italic;"> (Menunggu Server ⏳)</span> <span class="material-symbols-outlined" style="font-size:14px; color:#c62828; vertical-align:middle; cursor:pointer; margin-left:5px;" onclick="hapusPendingData(${item.timestamp})">delete</span>` : '';
                                    html += `<div class="rekap-item" style="${pendingStyle}"><span style="padding-left:15px; display:flex; align-items:center;">- ${item.pakan} ${pendingText}</span><span>${item.qty.toLocaleString('id-ID')} Kg</span></div>`;
                                    textWA += `- ${item.pakan}: ${item.qty.toLocaleString('id-ID')} Kg\n`; subTotal += item.qty;
                                });
                                html += `<div class="rekap-item" style="font-weight:bold; font-size:12px; margin-top:5px; border-top:1px dashed #DBE4C9; padding-top:5px;"><span style="padding-left:15px;">Sub Total</span><span>${subTotal.toLocaleString('id-ID')} Kg</span></div>`; textWA += `_Sub Total: ${subTotal.toLocaleString('id-ID')} Kg_\n\n`; grandTotalKategori += subTotal;
                            }
                            html += `<div style="margin-top: 15px; padding-top: 10px; border-top: 2px solid ${colorCode}; font-weight: bold; font-size: 14px; text-align: center; color: ${colorCode};">GRAND TOTAL ${kat.toUpperCase()}: ${grandTotalKategori.toLocaleString('id-ID')} Kg</div>`; textWA += `*📝 GRAND TOTAL ${kat.toUpperCase()}: ${grandTotalKategori.toLocaleString('id-ID')} Kg*\n\n`; html += `</div>`;
                        }
                    }
                    container.innerHTML = html; document.getElementById('raw-rekap-text').value = textWA.trim(); document.getElementById('btn-copy-rekap').classList.remove('hidden');
                }
                function copyRekapWA() { let text = document.getElementById('raw-rekap-text'); text.classList.remove('hidden'); text.select(); document.execCommand('copy'); text.classList.add('hidden'); alert("✅ Rekap berhasil dicopy! Silakan paste di WhatsApp."); }

                function tarikDataGlobal(force) {
                    let tahun = document.getElementById('gl_tahun').value;
                    let bulanVal = document.getElementById('gl_bulan').value;
                    let bulan = bulanVal === 'ALL' ? 'ALL' : parseInt(bulanVal);

                    window._analyticsRawMemCache = window._analyticsRawMemCache || {};
                    let cacheKey = `analytics_raw_data_supa_${tahun}`;
                    let savedRawObj = window._analyticsRawMemCache[cacheKey] || null;
                    let savedRaw = savedRawObj ? null : localStorage.getItem(cacheKey);

                    // JIKA DATA 1 TAHUN SUDAH ADA DI MEMORI / HP (CACHE SUPABASE)
                    if ((savedRawObj || savedRaw) && !force) {
                        document.getElementById('gl_loader').classList.remove('hidden');
                        document.getElementById('gl_loader').innerHTML = `<span class="material-symbols-outlined icon-spin" style="font-size:14px; vertical-align:middle;">sync</span> Merender visual...`;

                        setTimeout(() => {
                            let rawData = savedRawObj || JSON.parse(savedRaw);
                            window._analyticsRawMemCache[cacheKey] = rawData;

                            // 🔥 TRIK CERDAS: Ambil ringkasan Piutang dari Cache Menu Piutang
                            let ptgCache = JSON.parse(localStorage.getItem('piutang_ptcbl_cache') || "{}");
                            let rawKP = [];
                            for (let r in ptgCache) {
                                let item = ptgCache[r];
                                let tTelat = item.totalTelat || item.total_telat || 0;
                                let tSehat = item.totalSehat || item.total_sehat || 0;
                                if (tTelat > 0) rawKP.push({ nominal: tTelat, isTelat: true });
                                if (tSehat > 0) rawKP.push({ nominal: tSehat, isTelat: false });
                            }
                            rawData.kp = rawKP; // Suntikkan data piutang segar ke memori analitik

                            let processedData = mesinKalkulasiPWA(rawData, bulan, tahun);
                            cacheDataGlobal = processedData;
                            renderAnalyticsVisual(processedData);
                            document.getElementById('gl_loader').classList.add('hidden');
                        }, 50);
                        return;
                    }

                    if (!navigator.onLine) { alert("Wajib online untuk menarik rekapan 1 Tahun dari server!"); return; }

                    document.getElementById('gl_loader').classList.remove('hidden');
                    document.getElementById('gl_loader').innerHTML = `Menyedot Data Bisnis ${tahun} dari Supabase...`;

                    let startDate = `${tahun}-01-01`;
                    let endDate = `${tahun}-12-31`;

                    // 🚀 TEMBAK KE 2 TABEL SUPABASE (TANPA BATAS LIMIT)
                    Promise.all([
                        fetchSupabaseAll(`${SUPA_URL}/rest/v1/transaksi_pakan?tanggal=gte.${startDate}&tanggal=lte.${endDate}&select=*`),
                        fetchSupabaseAll(`${SUPA_URL}/rest/v1/cashflow?tanggal=gte.${startDate}&tanggal=lte.${endDate}&select=*`)
                    ])
                        .then(([masterData, cfData]) => {
                            if (!Array.isArray(masterData)) throw new Error(masterData.message || "Gagal memuat transaksi pakan");
                            if (!Array.isArray(cfData)) throw new Error(cfData.message || "Gagal memuat cashflow");

                            // 1. TERJEMAHKAN TRANSAKSI PAKAN
                            let rawMaster = masterData.map(row => {
                                let tglObj = new Date(row.tanggal);
                                let namaRelasi = String(row.relasi).toLowerCase();
                                let catatanLengkap = String(row.catatan || "").toLowerCase();
                                let cabangLower = String(row.cabang).toLowerCase();
                                let cKat = "Penjualan";

                                let relMatchObj = (Array.isArray(globalRelasi) ? globalRelasi : []).find(r => (r.nama || '').toLowerCase() === namaRelasi);
                                let isRelKonsumen = relMatchObj && relMatchObj.kategori && (
                                    relMatchObj.kategori.toLowerCase() === 'konsumen' || 
                                    relMatchObj.kategori.toLowerCase() === 'peternak' || 
                                    relMatchObj.kategori.toLowerCase() === 'mitra'
                                );
                                let kelompokSapi = ['bx', 'domba', 'rd', 'rl', 'darbun', 'laktasi', 'kapalang', 'dewasa', 'jantan', 'pedet', 'kerbau', 'bunting', 'kambing'];

                                if (String(row.status).toLowerCase().includes("masuk")) {
                                    if (catatanLengkap.includes("gudang") || namaRelasi.includes("mutasi")) cKat = "Mutasi";
                                    else cKat = "Masuk";
                                } else {
                                    if (!isRelKonsumen && (namaRelasi === "rd" || namaRelasi === "rl" || namaRelasi === "darbun" || namaRelasi === "laktasi" || namaRelasi.includes("giling"))) {
                                        cKat = "Giling";
                                    }
                                    else if (!isRelKonsumen && (cabangLower.includes('kandang') || namaRelasi === "kandang" || namaRelasi === "kandang pm" ||
                                        namaRelasi === "rph" || namaRelasi === "spn" ||
                                        namaRelasi === "cibulakan" || namaRelasi.includes("pembibitan") ||
                                        namaRelasi.includes("mutasi") ||
                                        kelompokSapi.includes(namaRelasi))) {
                                        cKat = "Pemakaian"; // Hewan dan Internal digabung masuk ke Pemakaian / Mutasi
                                        if (namaRelasi === "rph" || namaRelasi === "spn" || namaRelasi.includes("pembibitan") || namaRelasi.includes("mutasi")) cKat = "Mutasi";
                                    }
                                    else {
                                        cKat = "Penjualan";
                                    }
                                }

                                // DIET KETAT: Hanya simpan integer & singkatan untuk hemat text JSON
                                return {
                                    b: tglObj.getMonth() + 1, // bln -> b
                                    d: tglObj.getDate(), // tglDb -> d
                                    g: row.cabang === 'SPN' ? 2 : (row.cabang === 'RPH' ? 3 : 1), // gudang PM=1, SPN=2, RPH=3
                                    k: cKat, // kat
                                    s: String(row.status).toLowerCase().includes('keluar') ? 0 : 1, // status: 0=Keluar, 1=Masuk
                                    p: row.pakan || 'Pakan', // pakan
                                    q: parseFloat(row.qty) || 0, // qty
                                    o: (parseFloat(row.qty) || 0) * (parseFloat(row.harga_satuan) || 0), // omzet
                                    h: String(row.status).toLowerCase().includes('keluar') ? (parseFloat(row.total_hpp) || 0) : 0, // hpp
                                    r: row.relasi || '-', // relasi
                                    al: (row.alamat || '').trim() // alamat singkat
                                };
                            });

                            // 2. TERJEMAHKAN CASHFLOW
                            let rawCF = cfData.map(row => {
                                let tglObj = new Date(row.tanggal);
                                let isMasuk = String(row.jenis).toLowerCase().includes("masuk");
                                let nom = parseFloat(row.nominal) || 0;
                                return {
                                    b: tglObj.getMonth() + 1,
                                    db: isMasuk ? nom : 0,
                                    kr: !isMasuk ? nom : 0,
                                    k: row.kategori || "Lainnya",
                                    m: row.metode || "Cash",
                                    r: row.relasi || "-",
                                    tF: `${("0" + tglObj.getDate()).slice(-2)}/${("0" + (tglObj.getMonth() + 1)).slice(-2)}`
                                };
                            });

                            let ptgCache = JSON.parse(localStorage.getItem('piutang_ptcbl_cache') || "{}");
                            let rawKP = [];
                            for (let r in ptgCache) {
                                let item = ptgCache[r];
                                let tTelat = item.totalTelat || item.total_telat || 0;
                                let tSehat = item.totalSehat || item.total_sehat || 0;
                                if (tTelat > 0) rawKP.push({ nominal: tTelat, isTelat: true });
                                if (tSehat > 0) rawKP.push({ nominal: tSehat, isTelat: false });
                            }

                            // 4. BUNGKUS DAN RENDER (AMAN DARI QUOTA LOCALSTORAGE HP/SAFARI)
                            let finalRawData = { master: rawMaster, cf: rawCF, kp: rawKP };
                            window._analyticsRawMemCache[cacheKey] = finalRawData;

                            try {
                                localStorage.setItem(cacheKey, JSON.stringify(finalRawData));
                            } catch (e) {
                                console.warn("localStorage penuh saat simpan analitik, membersihkan cache lama...", e);
                                try {
                                    // Hapus cache analitik tahun lain & cache non-krusial agar muat
                                    Object.keys(localStorage).forEach(k => {
                                        if ((k.startsWith('analytics_raw_data_') && k !== cacheKey) || k === 'data_relasi_cbl') {
                                            localStorage.removeItem(k);
                                        }
                                    });
                                    localStorage.setItem(cacheKey, JSON.stringify(finalRawData));
                                } catch (e2) {
                                    // Tetap lanjut render menggunakan RAM (_analyticsRawMemCache) tanpa gagalkan UI
                                    console.warn("Kuota localStorage HP penuh, analitik tetap aktif di memori sesi ini.", e2);
                                }
                            }

                            let processedData = mesinKalkulasiPWA(finalRawData, bulan, tahun);
                            cacheDataGlobal = processedData;
                            renderAnalyticsVisual(processedData);
                            document.getElementById('gl_loader').classList.add('hidden');

                        }).catch(e => {
                            document.getElementById('gl_loader').classList.add('hidden');
                            alert("Error Supabase: " + e.message);
                        });
                }

                function mesinKalkulasiPWA(raw, fM, fY) {
                    let tOmzet = 0, tHPP = 0, tQty = 0, tOPR = 0, tMasuk = 0, tOngkir = 0;
                    let tPiutangSehat = 0, tPiutangTelat = 0;

                    let chartBln = { '01': { o: 0, q: 0 }, '02': { o: 0, q: 0 }, '03': { o: 0, q: 0 }, '04': { o: 0, q: 0 }, '05': { o: 0, q: 0 }, '06': { o: 0, q: 0 }, '07': { o: 0, q: 0 }, '08': { o: 0, q: 0 }, '09': { o: 0, q: 0 }, '10': { o: 0, q: 0 }, '11': { o: 0, q: 0 }, '12': { o: 0, q: 0 } };
                    let chartHari = {}; for (let d = 1; d <= 31; d++) chartHari[d] = { o: 0, q: 0 };

                    let produkMap = {}, konsumenMap = {}, oprMap = {};
                    let gudangQty = { "PM": { jual: 0, pakai: 0, giling: 0, masuk: 0, mutasi: 0 }, "RPH": { jual: 0, pakai: 0, giling: 0, masuk: 0, mutasi: 0 }, "SPN": { jual: 0, pakai: 0, giling: 0, masuk: 0, mutasi: 0 } };
                    let lossGainMap = {};

                    let allTrends = {};
                    let trendPakan = {};

                    let isFiltered = (fM !== 'ALL');
                    let prevM = fM - 1; if (prevM < 1) prevM = 12;

                    if (raw.master && raw.master.length > 0) {
                        raw.master.forEach(row => {
                            let katLower = String(row.k || "").toLowerCase();
                            let isPenjualan = (katLower.includes('penjualan') || katLower === '');
                            let p = row.p ? row.p.trim() : "Pakan";
                            let isKeluar = row.s === 0;

                            // 🔥 CEGATAN ONGKIR: Deteksi pakan siluman
                            let isOngkir = p.toLowerCase().includes('ongkir');

                            if (isKeluar && isPenjualan) {
                                if (!isOngkir) {
                                    let bKey = ("0" + row.b).slice(-2);
                                    chartBln[bKey].o += row.o;
                                    chartBln[bKey].q += row.q;

                                    if (!allTrends[p]) allTrends[p] = Array(12).fill(0);
                                    allTrends[p][row.b - 1] += row.q;
                                }
                            }

                            if (!isFiltered || row.b === fM) {
                                let gudangName = row.g === 2 ? 'SPN' : (row.g === 3 ? 'RPH' : 'PM');
                                if (!isOngkir) {
                                    if (katLower.includes("penjualan")) gudangQty[gudangName].jual += row.q;
                                    else if (katLower.includes("pemakaian")) gudangQty[gudangName].pakai += row.q;
                                    else if (katLower.includes("giling")) gudangQty[gudangName].giling += row.q;
                                    else if (katLower.includes("mutasi")) gudangQty[gudangName].mutasi += row.q;
                                    else if (katLower.includes("masuk") || !isKeluar) gudangQty[gudangName].masuk += row.q;
                                }

                                if (isKeluar && isPenjualan) {
                                    let r = row.r || "Tanpa Nama";
                                    if (!konsumenMap[r]) konsumenMap[r] = { o: 0, q: 0, ongkir: 0, al: '', items: {} };
                                    if (!konsumenMap[r].al && row.al && String(row.al).trim() && String(row.al).trim() !== '-') {
                                        konsumenMap[r].al = String(row.al).trim();
                                    }

                                    if (isOngkir) {
                                        tOngkir += row.o;
                                        konsumenMap[r].ongkir = (konsumenMap[r].ongkir || 0) + row.o;
                                        // Ongkir dicatat terpisah agar fokus omzet murni pakan
                                    } else {
                                        tOmzet += row.o; tHPP += row.h; tQty += row.q;
                                        if (chartHari[row.d]) { chartHari[row.d].o += row.o; chartHari[row.d].q += row.q; }

                                        if (!produkMap[p]) produkMap[p] = { q: 0, o: 0, h: 0 };
                                        produkMap[p].q += row.q; produkMap[p].o += row.o; produkMap[p].h += row.h;

                                        konsumenMap[r].o += row.o;
                                        konsumenMap[r].q += row.q;

                                        if (!konsumenMap[r].items) konsumenMap[r].items = {};
                                        if (!konsumenMap[r].items[p]) konsumenMap[r].items[p] = { q: 0, o: 0 };
                                        konsumenMap[r].items[p].q += row.q;
                                        konsumenMap[r].items[p].o += row.o;

                                        if (!lossGainMap[r]) lossGainMap[r] = { curr: 0, prev: 0, items: {} };
                                        if (!lossGainMap[r].items[p]) lossGainMap[r].items[p] = { curr: 0, prev: 0 };
                                        lossGainMap[r].curr += row.q; lossGainMap[r].items[p].curr += row.q;
                                    }
                                }
                            }

                            if (isFiltered && row.b === prevM && isKeluar && isPenjualan && !isOngkir) {
                                let r = row.r || "Tanpa Nama";
                                if (!lossGainMap[r]) lossGainMap[r] = { curr: 0, prev: 0, items: {} };
                                if (!lossGainMap[r].items[p]) lossGainMap[r].items[p] = { curr: 0, prev: 0 };
                                lossGainMap[r].prev += row.q; lossGainMap[r].items[p].prev += row.q;
                            }
                        });
                    }

                    let rincianCF = [];
                    if (raw.cf && raw.cf.length > 0) {
                        raw.cf.forEach(c => {
                            if (!isFiltered || c.b === fM) {
                                tMasuk += c.db; tOPR += c.kr;
                                if (c.kr > 0) { let k = c.k || "Lainnya"; oprMap[k] = (oprMap[k] || 0) + c.kr; }
                                rincianCF.push(c);
                            }
                        });
                    }

                    if (raw.kp && raw.kp.length > 0) {
                        raw.kp.forEach(k => {
                            if (k.isTelat) tPiutangTelat += k.nominal;
                            else tPiutangSehat += k.nominal;
                        });
                    }

                    let arrOmzet = [], arrQty = [];
                    for (let i = 1; i <= 12; i++) { let bKey = ("0" + i).slice(-2); arrOmzet.push(chartBln[bKey].o); arrQty.push(chartBln[bKey].q); }

                    let daysInMonth = 31; if (isFiltered) daysInMonth = new Date(fY, fM, 0).getDate();
                    let dailyLabels = [], dailyOmzet = [], dailyQty = [];
                    for (let d = 1; d <= daysInMonth; d++) { dailyLabels.push(d.toString()); dailyOmzet.push(chartHari[d].o); dailyQty.push(chartHari[d].q); }

                    let arrProdFull = Object.keys(produkMap).map(k => {
                        let q = produkMap[k].q; let o = produkMap[k].o; let h = produkMap[k].h;
                        let p = o - h; let m = o > 0 ? (p / o) * 100 : 0;
                        return { name: k, qty: q, omzet: o, hpp: h, profit: p, margin: m };
                    }).sort((a, b) => b.qty - a.qty);

                    let dnLabel = [], dnData = [], otherVal = 0;

                    // Build Tren Pakan Dinamis berdasarkan Top 10 bulan aktif
                    let sortedProducts = arrProdFull.slice(0, 10).map(p => p.name);
                    sortedProducts.forEach(p => { trendPakan[p] = allTrends[p] || Array(12).fill(0); });
                    trendPakan["Lainnya"] = Array(12).fill(0);
                    for (let p in allTrends) {
                        if (!sortedProducts.includes(p)) {
                            for (let i = 0; i < 12; i++) trendPakan["Lainnya"][i] += allTrends[p][i];
                        }
                    }
                    arrProdFull.forEach((p, i) => { if (i < 5) { dnLabel.push(p.name); dnData.push(p.qty); } else { otherVal += p.qty; } });
                    if (otherVal > 0) { dnLabel.push("Lainnya"); dnData.push(otherVal); }

                    let colorsTrend = ['#8AA624', '#4A90E2', '#FEA405', '#9C27B0', '#795548', '#FF9800', '#009688', '#E91E63', '#3F51B5', '#607D8B'];
                    let datasetsTrend = sortedProducts.map((name, i) => ({
                        label: name, data: trendPakan[name],
                        borderColor: colorsTrend[i], backgroundColor: colorsTrend[i], tension: 0.3, fill: false, pointRadius: 2, borderWidth: 2
                    }));
                    datasetsTrend.push({
                        label: "Lainnya", data: trendPakan["Lainnya"],
                        borderColor: '#9e9e9e', backgroundColor: '#9e9e9e', tension: 0.3, fill: false, pointRadius: 2, borderWidth: 2, borderDash: [5, 5]
                    });

                    let lossGainArr = [];
                    for (let r in lossGainMap) {
                        let lg = lossGainMap[r]; let diff = lg.curr - lg.prev;
                        if (diff !== 0 || lg.curr > 0) {
                            let itemDiffs = [];
                            for (let p in lg.items) { let idiff = lg.items[p].curr - lg.items[p].prev; if (idiff !== 0 || lg.items[p].curr > 0) itemDiffs.push({ p: p, curr: lg.items[p].curr, prev: lg.items[p].prev, diff: idiff }); }
                            itemDiffs.sort((a, b) => b.diff - a.diff);
                            lossGainArr.push({ relasi: r, curr: lg.curr, prev: lg.prev, diff: diff, items: itemDiffs });
                        }
                    }

                    return {
                        omzet: tOmzet, ongkir: tOngkir, hpp: tHPP, opr: tOPR, profit: tOmzet + tOngkir - tHPP - tOPR, masuk: tMasuk, qty: tQty, ptgSehat: tPiutangSehat, ptgTelat: tPiutangTelat,
                        chartMix: { label: ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Ags", "Sep", "Okt", "Nov", "Des"], omzet: arrOmzet, qty: arrQty },
                        chartDaily: { label: dailyLabels, omzet: dailyOmzet, qty: dailyQty }, chartDonut: { label: dnLabel, data: dnData },
                        chartOpr: { label: Object.keys(oprMap), data: Object.values(oprMap) }, dailyCF: rincianCF.reverse().slice(0, 50),
                        topKonsumen: Object.keys(konsumenMap).map(k => {
                            let km = konsumenMap[k];
                            let itemsArr = Object.keys(km.items || {}).map(pName => ({
                                name: pName,
                                q: km.items[pName].q,
                                o: km.items[pName].o,
                                pct: km.q > 0 ? (km.items[pName].q / km.q * 100) : 0
                            })).sort((a, b) => b.q - a.q);

                            return {
                                n: k,
                                alamat: typeof resolveKonsumenAlamat === 'function' ? resolveKonsumenAlamat(k, km.al) : (km.al || 'Alamat Belum Diisi'),
                                v: km.o,
                                q: km.q,
                                ongkir: km.ongkir || 0,
                                items: itemsArr
                            };
                        }),
                        gudangData: gudangQty, isFiltered: isFiltered, lossGainData: lossGainArr,
                        rankingPakan: arrProdFull, chartTrend: datasetsTrend,
                        growth: (typeof hitungAnalyticsGrowth === 'function') ? hitungAnalyticsGrowth(raw, fM, fY) : null
                    };
                }

                function renderAnalyticsVisual(d) {
                    let nf = new Intl.NumberFormat('id-ID');
                    const safeNum = (n) => isNaN(parseFloat(n)) ? 0 : parseFloat(n);

                    document.getElementById('gl_val_omzet').innerText = "Rp " + nf.format(safeNum(d.omzet));
                    if (document.getElementById('gl_val_ongkir')) document.getElementById('gl_val_ongkir').innerText = "Rp " + nf.format(safeNum(d.ongkir));
                    document.getElementById('gl_val_hpp').innerText = "Rp " + nf.format(safeNum(d.hpp));
                    document.getElementById('gl_val_opr').innerText = "Rp " + nf.format(safeNum(d.opr));
                    document.getElementById('gl_val_profit').innerText = "Rp " + nf.format(safeNum(d.profit));

                    // Rumus Margin: Profit / Total Revenue (Omzet + Ongkir)
                    let totalRevenue = safeNum(d.omzet) + safeNum(d.ongkir);
                    let hitungMargin = totalRevenue > 0 ? (safeNum(d.profit) / totalRevenue * 100) : 0;
                    document.getElementById('gl_val_margin').innerText = hitungMargin.toFixed(1) + "%";

                    let yieldPerKg = safeNum(d.qty) > 0 ? (safeNum(d.profit) / safeNum(d.qty)) : 0;
                    document.getElementById('gl_val_yield').innerText = "Rp " + nf.format(yieldPerKg.toFixed(0));
                    document.getElementById('gl_val_qty').innerText = nf.format(safeNum(d.qty)) + " Kg";
                    if (typeof renderAnalyticsGrowthBadges === 'function') renderAnalyticsGrowthBadges(d.growth);
                    document.getElementById('gl_val_masuk').innerText = "Rp " + nf.format(safeNum(d.masuk));
                    document.getElementById('gl_val_sehat').innerText = "Rp " + nf.format(safeNum(d.ptgSehat));
                    document.getElementById('gl_val_telat').innerText = "Rp " + nf.format(safeNum(d.ptgTelat));

                    let totalBase = safeNum(d.masuk) + safeNum(d.ptgSehat) + safeNum(d.ptgTelat); if (totalBase === 0) totalBase = 1;
                    let pMasuk = (safeNum(d.masuk) / totalBase * 100); let pSehat = (safeNum(d.ptgSehat) / totalBase * 100); let pTelat = (safeNum(d.ptgTelat) / totalBase * 100);
                    let elMasuk = document.getElementById('gl_bar_kas'); let elSehat = document.getElementById('gl_bar_sehat'); let elTelat = document.getElementById('gl_bar_piutang');
                    elMasuk.style.cssText = "display:flex; align-items:center; justify-content:center; width:" + pMasuk + "%;";
                    elSehat.style.cssText = "display:flex; align-items:center; justify-content:center; background-color:#FEA405; width:" + pSehat + "%;";
                    elTelat.style.cssText = "display:flex; align-items:center; justify-content:center; background-color:#c62828; width:" + pTelat + "%;";
                    elMasuk.innerHTML = pMasuk > 5 ? `<span style="color:#fff; font-size:10px; font-weight:bold;">${pMasuk.toFixed(1)}%</span>` : "";
                    elSehat.innerHTML = pSehat > 5 ? `<span style="color:#333; font-size:10px; font-weight:bold;">${pSehat.toFixed(1)}%</span>` : "";
                    elTelat.innerHTML = pTelat > 5 ? `<span style="color:#fff; font-size:10px; font-weight:bold;">${pTelat.toFixed(1)}%</span>` : "";

                    window.allTopKonsumenData = d.topKonsumen || [];
                    renderTopKonsumenView();

                    let sumIn = 0, sumOut = 0;
                    let htmlCF = (d.dailyCF.length > 0) ? d.dailyCF.map(c => {
                        sumIn += safeNum(c.db);
                        sumOut += safeNum(c.kr);
                        let warnaNominal = c.db > 0 ? '#15803d' : '#c62828';
                        let tandaNominal = c.db > 0 ? '+' : '-';
                        return `<tr style="border-bottom:1px solid #f1f1f1;">
                            <td style="padding:10px 8px; vertical-align:top;">${c.tF}</td>
                            <td style="padding:10px 8px; vertical-align:top;">
                                <small style="color:#888; font-weight:bold;">${c.k} (${c.m})</small><br>
                                <span style="color:#333; font-weight:bold;">${c.r}</span>
                            </td>
                            <td style="padding:10px 8px; text-align:right; font-weight:bold; color:${warnaNominal}; vertical-align:top;">
                                ${tandaNominal} Rp ${nf.format(safeNum(c.db || c.kr))}
                            </td>
                        </tr>`;
                    }).join('') : "<tr><td colspan='3' style='text-align:center; padding:15px; color:#888;'>Belum ada rincian kas</td></tr>";

                    document.querySelector('#table-cf-daily tbody').innerHTML = htmlCF;
                    document.getElementById('gl_cf_summary').innerHTML = `<span style="color:#8AA624">IN: Rp ${nf.format(sumIn)}</span> <span style="color:#c62828">OUT: Rp ${nf.format(sumOut)}</span> <span style="color:#333">SISA: Rp ${nf.format(sumIn - sumOut)}</span>`;

                    window.dataPakanGlobal = d.rankingPakan;
                    window.sortStatePakan = { key: 'qty', desc: true };

                    window.sortTabelPakan = function (key) {
                        if (window.sortStatePakan.key === key) {
                            window.sortStatePakan.desc = !window.sortStatePakan.desc;
                        } else {
                            window.sortStatePakan.key = key;
                            window.sortStatePakan.desc = true;
                        }
                        window.dataPakanGlobal.sort((a, b) => {
                            let valA = a[key]; let valB = b[key];
                            if (typeof valA === 'string') return window.sortStatePakan.desc ? valB.localeCompare(valA) : valA.localeCompare(valB);
                            return window.sortStatePakan.desc ? valB - valA : valA - valB;
                        });
                        window.renderTabelPakanView();
                    }

                    window.renderTabelPakanView = function () {
                        let html = window.dataPakanGlobal.map(p => {
                            return `<tr style="border-bottom:1px solid #eee;">
                      <td style="padding:10px 8px; text-align:left; font-weight:bold; color:#333;">${p.name}</td>
                      <td style="padding:10px 8px; color:#e65100; font-weight:bold;">${nf.format(p.qty)}</td>
                      <td style="padding:10px 8px; color:#555;">Rp ${nf.format(p.omzet)}</td>
                      <td style="padding:10px 8px; color:#888;">Rp ${nf.format(p.hpp)}</td>
                      <td style="padding:10px 8px; color:#8AA624; font-weight:bold;">Rp ${nf.format(p.profit)}</td>
                      <td style="padding:10px 8px; color:#4A90E2; font-weight:bold;">${p.margin.toFixed(1)}%</td>
                  </tr>`;
                        }).join('');
                        document.querySelector('#tabel-analisa-pakan tbody').innerHTML = html || "<tr><td colspan='6' style='text-align:center; padding:15px;'>Belum ada data pakan</td></tr>";
                    }

                    window.renderTabelPakanView();

                    if (window.chTrendPakan) window.chTrendPakan.destroy();
                    window.chTrendPakan = new Chart(document.getElementById('chartTrendPakan').getContext('2d'), {
                        type: 'line',
                        data: { labels: ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Ags", "Sep", "Okt", "Nov", "Des"], datasets: d.chartTrend },
                        options: {
                            responsive: true, maintainAspectRatio: false,
                            interaction: { mode: 'index', intersect: false },
                            plugins: { legend: { position: 'bottom', labels: { boxWidth: 10, font: { size: 9 } } }, datalabels: { display: false } },
                            scales: { y: { beginAtZero: true, ticks: { display: true, font: { size: 9 }, callback: (val) => val / 1000 + 't' } } }
                        }
                    });

                    const formatGudangPct = (val, sum) => {
                        if (!sum || !val) return "0%";
                        let rawPct = (val * 100) / sum;
                        if (rawPct > 0 && rawPct < 1) return Math.max(rawPct, 0.01).toFixed(2) + "%";
                        if (rawPct > 99 && rawPct < 100) return Math.min(rawPct, 99.99).toFixed(2) + "%";
                        return rawPct.toFixed(1) + "%";
                    };

                    if (chGudang) chGudang.destroy();
                    chGudang = new Chart(document.getElementById('chartGudang').getContext('2d'), {
                        type: 'bar',
                        data: {
                            labels: ['MASUK', 'JUAL', 'PAKAI', 'GILING', 'MUTASI'],
                            datasets: [
                                {
                                    label: 'PM',
                                    data: [d.gudangData.PM.masuk, d.gudangData.PM.jual, d.gudangData.PM.pakai, d.gudangData.PM.giling, d.gudangData.PM.mutasi],
                                    backgroundColor: '#2196F3' // Biru
                                },
                                {
                                    label: 'RPH',
                                    data: [d.gudangData.RPH.masuk, d.gudangData.RPH.jual, d.gudangData.RPH.pakai, d.gudangData.RPH.giling, d.gudangData.RPH.mutasi],
                                    backgroundColor: '#8AA624' // Hijau Khas Tema
                                },
                                {
                                    label: 'SPN',
                                    data: [d.gudangData.SPN.masuk, d.gudangData.SPN.jual, d.gudangData.SPN.pakai, d.gudangData.SPN.giling, d.gudangData.SPN.mutasi],
                                    backgroundColor: '#F44336' // Merah
                                }
                            ]
                        },
                        plugins: [ChartDataLabels, {
                            id: 'totalLabelsPlugin',
                            afterDatasetsDraw(chart, args, options) {
                                const { ctx, data } = chart;
                                ctx.save();
                                ctx.font = 'bold 9px sans-serif';
                                ctx.fillStyle = '#333';
                                ctx.textAlign = 'left';
                                ctx.textBaseline = 'middle';

                                for (let i = 0; i < data.labels.length; i++) {
                                    let sum = 0;
                                    data.datasets.forEach(dataset => { sum += dataset.data[i] || 0; });

                                    if (sum > 0) {
                                        let maxX = 0;
                                        let yPos = 0;
                                        data.datasets.forEach((dataset, datasetIndex) => {
                                            const meta = chart.getDatasetMeta(datasetIndex);
                                            if (!meta.hidden && meta.data[i]) {
                                                const element = meta.data[i];
                                                if (element.x > maxX) {
                                                    maxX = element.x;
                                                    yPos = element.y;
                                                }
                                            }
                                        });

                                        if (maxX > 0) {
                                            ctx.fillText(nf.format(sum) + ' Kg', maxX + 5, yPos);
                                        }
                                    }
                                }
                                ctx.restore();
                            }
                        }],
                        options: {
                            indexAxis: 'y', // Horizontal Bar
                            responsive: true,
                            maintainAspectRatio: false,
                            interaction: { mode: 'index', intersect: false },
                            layout: { padding: { right: 60 } },
                            scales: {
                                x: {
                                    stacked: true,
                                    beginAtZero: true,
                                    ticks: { font: { size: 9 }, callback: (val) => (val / 1000) + 't' }
                                },
                                y: {
                                    stacked: true,
                                    ticks: { font: { size: 9, weight: 'bold' } }
                                }
                            },
                            plugins: {
                                legend: { position: 'bottom', labels: { boxWidth: 10, font: { size: 9 } } },
                                datalabels: {
                                    display: function (context) {
                                        let val = context.dataset.data[context.dataIndex];
                                        let sum = 0;
                                        context.chart.data.datasets.forEach(dataset => { sum += dataset.data[context.dataIndex] || 0; });
                                        return (val > 0 && sum > 0 && (val / sum) >= 0.04);
                                    },
                                    color: '#fff',
                                    anchor: 'center',
                                    align: 'center',
                                    font: { size: 9, weight: 'bold' },
                                    formatter: (val, ctx) => {
                                        let sum = 0;
                                        ctx.chart.data.datasets.forEach(dataset => { sum += dataset.data[ctx.dataIndex] || 0; });
                                        return [nf.format(val), formatGudangPct(val, sum)];
                                    }
                                },
                                tooltip: {
                                    mode: 'index',
                                    intersect: false,
                                    filter: function (tooltipItem) {
                                        return (Number(tooltipItem.raw) || 0) > 0;
                                    },
                                    callbacks: {
                                        label: function (context) {
                                            let val = Number(context.raw) || 0;
                                            let sum = 0;
                                            context.chart.data.datasets.forEach(dataset => { sum += Number(dataset.data[context.dataIndex]) || 0; });
                                            return context.dataset.label + ': ' + nf.format(val) + ' Kg (' + formatGudangPct(val, sum) + ')';
                                        },
                                        footer: function (tooltipItems) {
                                            if (!tooltipItems || tooltipItems.length === 0) return '';
                                            let idx = tooltipItems[0].dataIndex;
                                            let sum = 0;
                                            tooltipItems[0].chart.data.datasets.forEach(dataset => { sum += Number(dataset.data[idx]) || 0; });
                                            return 'Total: ' + nf.format(sum) + ' Kg';
                                        }
                                    }
                                }
                            }
                        }
                    });

                    // Render ringkasan teks detail tiap aktivitas & gudang (agar volume mungil < 4% tetap terbaca jelas tanpa hover)
                    const gudangSummaryEl = document.getElementById('gudang-mini-summary');
                    if (gudangSummaryEl) {
                        const gudangActs = [
                            { key: 'masuk', label: 'MASUK' },
                            { key: 'jual', label: 'JUAL' },
                            { key: 'pakai', label: 'PAKAI' },
                            { key: 'giling', label: 'GILING' },
                            { key: 'mutasi', label: 'MUTASI' }
                        ];
                        const gudangColors = { PM: '#2196F3', RPH: '#8AA624', SPN: '#F44336' };
                        let gHtml = '';
                        gudangActs.forEach(act => {
                            let pmV = Number(d.gudangData?.PM?.[act.key]) || 0;
                            let rphV = Number(d.gudangData?.RPH?.[act.key]) || 0;
                            let spnV = Number(d.gudangData?.SPN?.[act.key]) || 0;
                            let sum = pmV + rphV + spnV;
                            if (sum <= 0) return;
                            let parts = [
                                { name: 'PM', val: pmV },
                                { name: 'RPH', val: rphV },
                                { name: 'SPN', val: spnV }
                            ].filter(x => x.val > 0).map(x =>
                                `<span style="display:inline-flex; align-items:center; gap:3px;">` +
                                `<span style="width:6px; height:6px; border-radius:50%; background:${gudangColors[x.name]};"></span>` +
                                `<b>${x.name}:</b> ${nf.format(x.val)} Kg <span style="color:#64748b;">(${formatGudangPct(x.val, sum)})</span>` +
                                `</span>`
                            ).join('<span style="color:#cbd5e1;">•</span>');
                            gHtml += `<div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:6px; padding:4px 8px; display:inline-flex; flex-wrap:wrap; align-items:center; gap:5px;">` +
                                `<span style="font-weight:800; color:#334155;">${act.label}:</span> ${parts}` +
                                `</div>`;
                        });
                        gudangSummaryEl.innerHTML = gHtml || '<span style="color:#94a3b8;">Belum ada data pergerakan gudang.</span>';
                    }

                    if (d.isFiltered) {
                        document.getElementById('cardDailyGlobal').classList.remove('hidden');
                        if (chDaily) chDaily.destroy();
                        chDaily = new Chart(document.getElementById('chartDailyGlobal').getContext('2d'), { type: 'line', data: { labels: d.chartDaily.label, datasets: [{ type: 'bar', label: 'Volume (Kg)', data: d.chartDaily.qty, backgroundColor: 'rgba(138, 166, 36, 0.7)', yAxisID: 'yQty', borderRadius: 2 }, { type: 'line', label: 'Omzet (Rp)', data: d.chartDaily.omzet, borderColor: '#FEA405', backgroundColor: '#FEA405', tension: 0.1, cubicInterpolationMode: 'monotone', borderWidth: 2, pointRadius: 1, yAxisID: 'yOmzet' }] }, options: { responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false }, scales: { yQty: { type: 'linear', position: 'left', ticks: { display: true, font: { size: 9 }, callback: (val) => val / 1000 + 't' }, beginAtZero: true }, yOmzet: { type: 'linear', position: 'right', grid: { drawOnChartArea: false }, ticks: { display: true, font: { size: 9 }, callback: (val) => 'Rp ' + val / 1000000 + ' Jt' }, beginAtZero: true } }, plugins: { legend: { display: false }, datalabels: { display: false }, tooltip: { callbacks: { label: function (c) { let l = c.dataset.label || ''; if (l) l += ': '; if (c.dataset.yAxisID === 'yOmzet') l += 'Rp ' + nf.format(c.raw); else l += nf.format(c.raw) + ' Kg'; return l; } } } } } });
                    } else { document.getElementById('cardDailyGlobal').classList.add('hidden'); }

                    if (chDonut) chDonut.destroy();
                    chDonut = new Chart(document.getElementById('chartDonutGlobal').getContext('2d'), { type: 'doughnut', data: { labels: d.chartDonut.label, datasets: [{ data: d.chartDonut.data, backgroundColor: ['#8AA624', '#DBE4C9', '#FEA405', '#1a5c40', '#4A90E2', '#9C27B0'], borderWidth: 0 }] }, plugins: [ChartDataLabels], options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'right', labels: { boxWidth: 10, font: { size: 9 } } }, datalabels: { color: '#fff', font: { weight: 'bold', size: 10 }, formatter: (value, ctx) => { let sum = ctx.dataset.data.reduce((a, b) => a + b, 0); if (sum === 0) return "0%"; return (value * 100 / sum).toFixed(1) + "%"; } } } } });

                    if (chOpr) chOpr.destroy();
                    chOpr = new Chart(document.getElementById('chartOprGlobal').getContext('2d'), { type: 'doughnut', data: { labels: d.chartOpr.label, datasets: [{ data: d.chartOpr.data, backgroundColor: ['#FEA405', '#8AA624', '#DBE4C9', '#c62828', '#1a5c40'] }] }, plugins: [ChartDataLabels], options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'right', labels: { boxWidth: 10, font: { size: 9 } } }, datalabels: { color: '#fff', font: { weight: 'bold', size: 10 }, formatter: (value, ctx) => { let sum = ctx.dataset.data.reduce((a, b) => a + b, 0); if (sum === 0) return "0%"; return (value * 100 / sum).toFixed(0) + "%"; } } } } });

                    renderChartMix();
                    renderLossGain(d.lossGainData, d.isFiltered);

                    // ==============================
                    // AUTO-GENERATE NARASI PDF
                    // ==============================
                    let nTeks = `Berdasarkan data performa bisnis, berikut adalah kesimpulan utama:\n\n`;

                    // 1. Highlight Kinerja (SULAP: Ongkir dipisah dari kalimat)
                    nTeks += `1. KINERJA KEUANGAN:\n`;
                    nTeks += `Mencetak Total Omzet Pakan sebesar Rp ${nf.format(safeNum(d.omzet))} dan Pendapatan Ongkir Rp ${nf.format(safeNum(d.ongkir))}. Net Profit mencapai Rp ${nf.format(safeNum(d.profit))} dengan margin ${hitungMargin.toFixed(1)}%.\n\n`;

                    // 2. Bedah Produk
                    nTeks += `2. ANALISA PRODUK:\n`;
                    if (d.rankingPakan.length > 0) {
                        let p1 = d.rankingPakan[0];
                        nTeks += `Volume penjualan mencapai ${nf.format(safeNum(d.qty))} Kg. Kontributor Net Profit terbesar adalah ${p1.name} dengan profit Rp ${nf.format(p1.profit)} (Margin ${p1.margin.toFixed(1)}%). `;
                        if (d.rankingPakan.length > 1) {
                            let p2 = d.rankingPakan[1];
                            nTeks += `Disusul oleh ${p2.name} sebagai kontributor terbesar kedua.\n\n`;
                        } else {
                            nTeks += `\n\n`;
                        }
                    } else {
                        nTeks += `Belum ada data penjualan pakan yang memadai.\n\n`;
                    }

                    // 3. Kesehatan Kas
                    nTeks += `3. KESEHATAN ARUS KAS:\n`;
                    nTeks += `Dari total perputaran piutang, rasio pencairan tunai (Cash-In) berada di angka ${pMasuk.toFixed(1)}%, sementara Piutang Berjalan ${pSehat.toFixed(1)}%. `;
                    if (safeNum(d.ptgTelat) > 0) {
                        nTeks += `PERINGATAN: Terdapat Rp ${nf.format(safeNum(d.ptgTelat))} piutang yang telah melewati batas jatuh tempo.\n\n`;
                    } else {
                        nTeks += `Kondisi piutang sehat tanpa adanya tunggakan jatuh tempo.\n\n`;
                    }

                    // 4. Rekomendasi (Action Plan)
                    nTeks += `4. REKOMENDASI (ACTION PLAN):\n`;
                    if (safeNum(d.ptgTelat) > 0) {
                        nTeks += `- Prioritaskan penagihan pada piutang jatuh tempo senilai Rp ${nf.format(safeNum(d.ptgTelat))}.\n`;
                    } else {
                        nTeks += `- Pertahankan rasio penagihan piutang saat ini.\n`;
                    }
                    if (d.isFiltered && d.lossGainData && d.lossGainData.length > 0) {
                        nTeks += `- Hubungi relasi pada daftar "Top Loss" untuk mengevaluasi penyebab penurunan volume pengambilan pakan bulan ini.\n`;
                    } else {
                        nTeks += `- Lakukan follow-up rutin kepada pelanggan aktif untuk menjaga retensi.\n`;
                    }

                    document.getElementById('teks-auto-narasi').innerText = nTeks;
                    document.getElementById('gl_result').classList.remove('hidden');
                }

