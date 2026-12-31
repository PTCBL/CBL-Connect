                // ============================================
                // LOGIKA UPAH GILING SPN
                // ============================================
                let globalGilingData = [];
                let currentKoreksiGilingData = {};

                function tarikDataGiling(isSilent = false) {
                    let start = document.getElementById('giling_start').value;
                    let end = document.getElementById('giling_end').value;

                    if (!start || !end) return alert("Pilih tanggal awal dan akhir!");
                    if (start > end) return alert("Tanggal akhir tidak boleh lebih kecil dari awal!");

                    let btn = document.querySelector('#page-giling .btn-submit');
                    let oriTxt = `<span class="material-symbols-outlined" style="font-size:16px;">search</span> Tarik Rincian`;

                    if (!isSilent && btn) {
                        btn.innerHTML = `<span class="material-symbols-outlined icon-spin" style="font-size:16px;">sync</span> Menyelaraskan...`;
                        btn.disabled = true;
                    }

                    let cacheKey = `giling_supa_${start}_${end}`;
                    let cached = localStorage.getItem(cacheKey);

                    // JIKA OFFLINE: Gunakan cache lokal
                    if (!navigator.onLine) {
                        if (!isSilent && btn) { btn.innerHTML = oriTxt; btn.disabled = false; }
                        if (cached) {
                            globalGilingData = JSON.parse(cached);
                            renderGilingUI();
                            document.getElementById('giling-result').classList.remove('hidden');
                        } else {
                            alert("Sedang offline dan belum ada data tersimpan di HP untuk periode ini.");
                        }
                        return;
                    }

                    // 🚀 TEMBAK MURNI KE SUPABASE (TRANSAKSI PAKAN SPN, PAGINATED)
                    fetchSupabaseAll(`${SUPA_URL}/rest/v1/transaksi_pakan?tanggal=gte.${start}&tanggal=lte.${end}&select=*&order=tanggal.asc,id.asc`)
                        .then(data => {
                            if (!isSilent && btn) { btn.innerHTML = oriTxt; btn.disabled = false; }
                            if (!Array.isArray(data)) throw new Error(data.message || "Gagal memuat data dari Supabase");

                            let serverData = [];
                            const isRawGilinganRow = (row) => {
                                let hashU = String(row.hash_str || "").toUpperCase();
                                let cabU = String(row.cabang || "").toUpperCase();
                                let pknL = String(row.pakan || "").toLowerCase();
                                if (hashU.includes('_GILING_') || cabU.includes('KANDANG')) return false;
                                if (pknL.includes('ongkir') || pknL.includes('ransum laktasi') || pknL.includes('ransum darbun')) return false;
                                let relasiRaw = String(row.relasi || "").toUpperCase();
                                return /\b(RD|RL)\b/.test(relasiRaw) || relasiRaw.includes('DARBUN') || relasiRaw.includes('LAKTASI');
                            };

                            data.forEach(row => {
                                if (isRawGilinganRow(row)) {
                                    let relasiRaw = String(row.relasi || "").toUpperCase();
                                    let tglParts = String(row.tanggal).split('-');
                                    let tglStr = tglParts.length === 3 ? `${tglParts[2]}/${tglParts[1]}/${tglParts[0]}` : row.tanggal;
                                    let relasiClean = (/\bRD\b/.test(relasiRaw) || relasiRaw.includes('DARBUN')) ? 'RD' : 'RL';

                                    serverData.push({
                                        tglMs: new Date(row.tanggal).getTime(),
                                        tglStr: tglStr,
                                        status: row.status || 'Keluar',
                                        relasi: relasiClean,
                                        pakan: row.pakan,
                                        qty: parseFloat(row.qty) || 0,
                                        isPending: false
                                    });
                                }
                            });

                            // Gabungkan dengan antrean koreksi yang baru saja dibuat di HP (Optimistic UI)
                            let pendingMaster = JSON.parse(localStorage.getItem('pending_master_data') || "[]");
                            let pendingGiling = [];
                            let sisaPendingMaster = []; // Untuk menyimpan sisa data bayangan yang belum masuk server

                            pendingMaster.forEach(p => {
                                let relasiRaw = String(p.relasi || "").toUpperCase();
                                let isGilingan = isRawGilinganRow(p);

                                if (isGilingan && p.tgl >= start && p.tgl <= end) {
                                    let relasiClean = (/\bRD\b/.test(relasiRaw) || relasiRaw.includes('DARBUN')) ? 'RD' : 'RL';
                                    let pQty = parseFloat(p.qty) || 0;

                                    // CEK SILANG: Apakah data bayangan ini sudah ada di serverData?
                                    let sudahDiServer = serverData.find(s =>
                                        s.tglMs === new Date(p.tgl).getTime() &&
                                        s.relasi === relasiClean &&
                                        s.pakan === p.pakan &&
                                        s.qty === pQty
                                    );

                                    if (!sudahDiServer) {
                                        // Jika belum ada di server (karena offline/delay), tetap tampilkan sebagai bayangan
                                        let tglParts = String(p.tgl).split('-');
                                        let tglStr = tglParts.length === 3 ? `${tglParts[2]}/${tglParts[1]}/${tglParts[0]}` : p.tgl;

                                        pendingGiling.push({
                                            tglMs: new Date(p.tgl).getTime(),
                                            tglStr: tglStr,
                                            status: p.status || 'Keluar',
                                            relasi: relasiClean,
                                            pakan: p.pakan,
                                            qty: pQty,
                                            isPending: true
                                        });
                                        sisaPendingMaster.push(p); // Pertahankan di memori HP
                                    }
                                } else {
                                    // Data bukan gilingan, biarkan tetap hidup di memori HP
                                    sisaPendingMaster.push(p);
                                }
                            });

                            // Hapus data bayangan yang sudah sinkron dari memori HP selamanya
                            localStorage.setItem('pending_master_data', JSON.stringify(sisaPendingMaster));

                            globalGilingData = [...serverData, ...pendingGiling];
                            localStorage.setItem(cacheKey, JSON.stringify(globalGilingData));

                            renderGilingUI();
                            document.getElementById('giling-result').classList.remove('hidden');
                        })
                        .catch(e => {
                            if (!isSilent && btn) { btn.innerHTML = oriTxt; btn.disabled = false; }
                            console.error("Error Giling:", e);
                            if (!isSilent) alert("Gagal menyinkronkan data giling: " + e.message);
                        });
                }

                function renderGilingUI() {
                    let nf = new Intl.NumberFormat('id-ID');
                    let grouped = {};

                    // Agregasi Data Delta (Plus Minus)
                    globalGilingData.forEach(d => {
                        let key = d.tglStr + "_" + d.relasi;
                        if (!grouped[key]) grouped[key] = { tgl: d.tglStr, tglMs: d.tglMs, relasi: d.relasi, totalKg: 0, items: {}, isPending: false };

                        if (d.isPending) grouped[key].isPending = true; // Tandai jika ada unsur lokal

                        let isMasuk = String(d.status).toLowerCase().includes("masuk");
                        let pengali = isMasuk ? -1 : 1;
                        let finalQty = d.qty * pengali;

                        grouped[key].totalKg += finalQty;
                        grouped[key].items[d.pakan] = (grouped[key].items[d.pakan] || 0) + finalQty;
                    });

                    let sortedKeys = Object.keys(grouped).sort((a, b) => grouped[a].tglMs - grouped[b].tglMs);

                    let totalRD = 0, totalRL = 0;
                    let htmlList = "", pdfTbody = "";

                    sortedKeys.forEach(k => {
                        let g = grouped[k];
                        let komponenStrArr = [];
                        for (let pakan in g.items) {
                            if (g.items[pakan] !== 0) komponenStrArr.push(`${pakan} ${nf.format(g.items[pakan])} Kg`);
                        }
                        if (g.totalKg <= 0 || komponenStrArr.length === 0) return; // Skip hari kosong

                        if (g.relasi === 'RD') totalRD += g.totalKg;
                        if (g.relasi === 'RL') totalRL += g.totalKg;

                        let komponenStr = komponenStrArr.join(" + ");
                        let biaya = g.totalKg * 100; // TARIF BAKU RP 100/KG

                        // Indikator UI (Ditambah tombol delete khusus cache lokal)
                        let iconPending = g.isPending ? `<span class="material-symbols-outlined" style="font-size:16px; color:#FEA405; margin-left:6px;" title="Baru dilaporkan (Belum tersinkronisasi penuh)">cloud_sync</span> <span class="material-symbols-outlined" style="font-size:16px; color:#c62828; cursor:pointer; margin-left:5px; vertical-align:middle;" onclick="hapusPendingGiling('${g.tgl}', '${g.relasi}')" title="Hapus Paksa Data Lokal Ini">delete</span>` : ``;

                        // UI HTML Card
                        htmlList += `
              <div style="border:1px solid #DBE4C9; border-left:4px solid #1a5c40; border-radius:8px; padding:10px; margin-bottom:10px; background:#fff;">
                  <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:1px dashed #eee; padding-bottom:5px; margin-bottom:5px;">
                      <strong style="color:#1a5c40; font-size:13px; display:flex; align-items:center;">${g.tgl} - ${g.relasi} ${iconPending}</strong>
                      <span style="font-weight:bold; color:#FEA405; font-size:13px;">Rp ${nf.format(biaya)}</span>
                  </div>
                  <div style="font-size:10px; color:#555; line-height:1.6; margin-bottom:8px;">${komponenStr}</div>
                  <div style="display:flex; justify-content:space-between; align-items:center;">
                      <span style="font-weight:bold; font-size:11px; color:#888;">Total: ${nf.format(g.totalKg)} Kg</span>
                      <button onclick="bukaKoreksiGiling('${g.tgl}', '${g.relasi}')" style="background:#fff; border:1px solid #8AA624; color:#8AA624; border-radius:4px; padding:4px 10px; font-size:10px; font-weight:bold; cursor:pointer;"><span class="material-symbols-outlined" style="font-size:12px; vertical-align:middle;">edit</span> Koreksi</button>
                  </div>
              </div>`;

                        pdfTbody += `
              <tr style="page-break-inside: avoid !important; border-bottom:1px solid #000; color:#000; font-family:'Arial', sans-serif;">
                  <td style="padding:6px; border:1px solid #000; text-align:center; font-size:11px; vertical-align:middle;">${g.tgl}</td>
                  <td style="padding:6px; border:1px solid #000; text-align:center; font-size:11px; vertical-align:middle; font-weight:bold;">${g.relasi}</td>
                  <td style="padding:6px; border:1px solid #000; text-align:left; font-size:11px; line-height:1.5; vertical-align:middle;">${komponenStr}</td>
                  <td style="padding:6px; border:1px solid #000; text-align:center; font-size:11px; vertical-align:middle; font-weight:bold;">${nf.format(g.totalKg)}</td>
                  <td style="padding:6px; border:1px solid #000; text-align:center; font-size:11px; vertical-align:middle; font-weight:bold;">${nf.format(biaya)}</td>
              </tr>`;
                    });

                    if (htmlList === "") htmlList = `<div style="text-align:center; color:#888; font-size:11px; padding:15px; border:1px dashed #ccc; border-radius:8px;">Data pada rentang tanggal ini bersih (0 Kg).</div>`;

                    let totalVol = totalRD + totalRL;
                    let totalUpah = totalVol * 100;

                    document.getElementById('giling_total_vol').innerText = nf.format(totalVol) + " Kg";
                    document.getElementById('giling_rincian_vol').innerText = `(RD ${nf.format(totalRD)} Kg + RL ${nf.format(totalRL)} Kg)`;
                    document.getElementById('giling_total_upah').innerText = "Rp " + nf.format(totalUpah);
                    document.getElementById('giling_list_harian').innerHTML = htmlList;

                    // Isi elemen PDF Siluman
                    let tglFormatId = (ds) => { let d = new Date(ds); return `${d.getDate()} ${['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Ags', 'Sep', 'Okt', 'Nov', 'Des'][d.getMonth()]} ${d.getFullYear()}`; };
                    document.getElementById('pdf_giling_periode').innerText = `Periode Giling: ${tglFormatId(document.getElementById('giling_start').value)} s/d ${tglFormatId(document.getElementById('giling_end').value)}`;
                    document.getElementById('pdf_giling_diajukan').innerText = `Diajukan pada: ${tglFormatId(new Date())}`;
                    document.getElementById('pdf_giling_sum_vol').innerText = `${nf.format(totalVol)} Kg (RD ${nf.format(totalRD)} Kg + RL ${nf.format(totalRL)} Kg)`;
                    document.getElementById('pdf_giling_sum_upah').innerText = `Rp ${nf.format(totalUpah)}`;

                    pdfTbody += `
          <tr style="background:#f4f7f0; font-weight:bold; color:#000;">
              <td colspan="3" style="padding:8px; border:1px solid #1a5c40; text-align:right;">TOTAL KESELURUHAN PADA PERIODE INI</td>
              <td style="padding:8px; border:1px solid #1a5c40; text-align:right;">${nf.format(totalVol)}</td>
              <td style="padding:8px; border:1px solid #1a5c40; text-align:right; color:#c62828;">Rp ${nf.format(totalUpah)}</td>
          </tr>`;
                    document.getElementById('pdf_tbody_giling').innerHTML = pdfTbody;
                    document.getElementById('giling-result').classList.remove('hidden');
                }

                function switchTabGiling(tab) {
                    let btnOpr = document.getElementById('btn-tab-giling-opr');
                    let btnHut = document.getElementById('btn-tab-giling-hutang');
                    let tabOpr = document.getElementById('giling-tab-opr');
                    let tabHut = document.getElementById('giling-tab-hutang');
                    if (tab === 'hutang') {
                        if (btnOpr) btnOpr.style.background = '#64748b';
                        if (btnHut) btnHut.style.background = '#1e3a8a';
                        tabOpr?.classList.add('hidden');
                        tabHut?.classList.remove('hidden');
                        muatKartuHutangGiling();
                    } else {
                        if (btnOpr) btnOpr.style.background = '#8AA624';
                        if (btnHut) btnHut.style.background = '#64748b';
                        tabOpr?.classList.remove('hidden');
                        tabHut?.classList.add('hidden');
                    }
                }

                async function muatKartuHutangGiling() {
                    let loader = document.getElementById('giling-hutang-loader');
                    let cont = document.getElementById('giling-hutang-content');
                    if (!cont) return;
                    loader?.classList.remove('hidden');
                    cont.innerHTML = '';

                    try {
                        let headers = { 'apikey': SUPA_ANON_KEY, 'Authorization': `Bearer ${SUPA_ANON_KEY}` };
                        let fnFetch = typeof fetchSupabaseAll === 'function'
                            ? fetchSupabaseAll
                            : async (u) => { let r = await fetch(u, { headers }); return r.ok ? await r.json() : []; };

                        let [trxAll, cfAll] = await Promise.all([
                            fnFetch(`${SUPA_URL}/rest/v1/transaksi_pakan?order=tanggal.asc,id.asc&select=id,tanggal,cabang,status,relasi,pakan,qty,hash_str`),
                            fnFetch(`${SUPA_URL}/rest/v1/cashflow?jenis=ilike.*keluar*&order=tanggal.asc,id.asc&select=id,tanggal,kategori,nominal,keterangan,metode,bukti_url`)
                        ]);

                        // 1. Hitung Akrual Tagihan Gilingan per Tanggal (RD & RL, tarif Rp 100/Kg)
                        let tagihanHarianMap = {};
                        (trxAll || []).forEach(row => {
                            let hStr = String(row.hash_str || '').toUpperCase();
                            let cabU = String(row.cabang || '').toUpperCase();
                            let pknL = String(row.pakan || '').toLowerCase();
                            if (hStr.includes('_GILING_') || cabU.includes('KANDANG')) return;
                            if (pknL.includes('ongkir') || pknL.includes('ransum laktasi') || pknL.includes('ransum darbun')) return;
                            let relU = String(row.relasi || '').toUpperCase();
                            let isGilingan = /\b(RD|RL)\b/.test(relU) || relU.includes('DARBUN') || relU.includes('LAKTASI');
                            if (!isGilingan) return;

                            let tgl = row.tanggal;
                            if (!tgl) return;
                            let gol = (/\bRD\b/.test(relU) || relU.includes('DARBUN')) ? 'RD' : 'RL';
                            let isMasuk = String(row.status || '').toLowerCase().includes('masuk');
                            let qtyDelta = (parseFloat(row.qty) || 0) * (isMasuk ? -1 : 1);

                            if (!tagihanHarianMap[tgl]) {
                                tagihanHarianMap[tgl] = { tgl, kgRD: 0, kgRL: 0, totalKg: 0, tagihanRp: 0, terbayar: 0, potongan: [] };
                            }
                            if (gol === 'RD') tagihanHarianMap[tgl].kgRD += qtyDelta;
                            else tagihanHarianMap[tgl].kgRL += qtyDelta;
                            tagihanHarianMap[tgl].totalKg += qtyDelta;
                        });

                        let arrTagihan = Object.values(tagihanHarianMap)
                            .filter(g => g.totalKg > 0)
                            .map(g => ({ ...g, tagihanRp: Math.round(g.totalKg * 100) }))
                            .sort((a, b) => a.tgl.localeCompare(b.tgl));

                        // 2. Ambil Pembayaran Kas Upah Giling dari Cashflow
                        let arrBayar = (cfAll || []).filter(c => {
                            let kat = String(c.kategori || '').toLowerCase();
                            return kat.includes('upah giling') || kat === 'giling' || kat.includes('opr giling');
                        }).map(c => ({
                            id: c.id,
                            tgl: c.tanggal,
                            nominal: Number(c.nominal) || 0,
                            sisa: Number(c.nominal) || 0,
                            metode: c.metode || 'Cash',
                            ket: c.keterangan || '',
                            bukti_url: c.bukti_url,
                            memotong: []
                        })).filter(b => b.nominal > 0);

                        // 3. FIFO Matching: Pembayaran tertua memotong tagihan gilingan tertua
                        let iTag = 0;
                        arrBayar.forEach(b => {
                            while (b.sisa > 0 && iTag < arrTagihan.length) {
                                let t = arrTagihan[iTag];
                                let sisaT = t.tagihanRp - t.terbayar;
                                if (sisaT <= 0) { iTag++; continue; }
                                let pot = Math.min(sisaT, b.sisa);
                                t.terbayar += pot;
                                t.potongan.push({ tglBayar: b.tgl, jumlah: pot, metode: b.metode });
                                b.memotong.push({ tglGiling: t.tgl, jumlah: pot });
                                b.sisa -= pot;
                                if (t.terbayar >= t.tagihanRp) iTag++;
                            }
                        });

                        let nf = new Intl.NumberFormat('id-ID');
                        let totalTagihan = arrTagihan.reduce((s, t) => s + t.tagihanRp, 0);
                        let totalKgAll = arrTagihan.reduce((s, t) => s + t.totalKg, 0);
                        let totalBayar = arrBayar.reduce((s, b) => s + b.nominal, 0);
                        let sisaHutang = totalTagihan - totalBayar;

                        // Hitung Saldo Berjalan secara kronologis (lama -> terbaru)
                        let runningSaldoBerjalan = 0;
                        arrTagihan.forEach(t => {
                            runningSaldoBerjalan += (t.tagihanRp - t.terbayar);
                            t.saldoBerjalan = runningSaldoBerjalan;
                        });

                        let fmtTgl = (iso) => iso ? iso.split('-').reverse().join('/') : '-';

                        let rowsTagihanHtml = arrTagihan.map(t => {
                            let sisa = t.tagihanRp - t.terbayar;
                            let badge = sisa <= 0
                                ? `<span style="background:#dcfce7; color:#15803d; padding:2px 7px; border-radius:10px; font-size:10px; font-weight:bold;">Lunas</span>`
                                : (t.terbayar > 0
                                    ? `<span style="background:#fef3c7; color:#b45309; padding:2px 7px; border-radius:10px; font-size:10px; font-weight:bold;">Sebagian</span>`
                                    : `<span style="background:#fee2e2; color:#b91c1c; padding:2px 7px; border-radius:10px; font-size:10px; font-weight:bold;">Belum Bayar</span>`);
                            let potInfo = t.potongan.length > 0
                                ? `<div style="font-size:9.5px; color:#475569; margin-top:2px;">Dibayar: ${t.potongan.map(p => `${fmtTgl(p.tglBayar)} (Rp ${nf.format(p.jumlah)})`).join(', ')}</div>`
                                : '';
                            return `
                                <tr style="border-bottom:1px solid #f1f5f9;">
                                    <td style="padding:7px 8px; font-weight:600;">${fmtTgl(t.tgl)}</td>
                                    <td style="padding:7px 8px; font-size:10.5px;">RD: ${nf.format(t.kgRD)} Kg | RL: ${nf.format(t.kgRL)} Kg${potInfo}</td>
                                    <td style="padding:7px 8px; text-align:right; font-weight:600;">${nf.format(t.totalKg)} Kg</td>
                                    <td style="padding:7px 8px; text-align:right;">Rp ${nf.format(t.tagihanRp)}</td>
                                    <td style="padding:7px 8px; text-align:right; font-weight:bold; color:${t.saldoBerjalan > 0 ? '#b91c1c' : '#15803d'};">Rp ${nf.format(t.saldoBerjalan)}</td>
                                    <td style="padding:7px 8px; text-align:center;">${badge}</td>
                                </tr>`;
                        }).join('') || `<tr><td colspan="6" style="text-align:center; padding:18px; color:#94a3b8;">Belum ada riwayat gilingan.</td></tr>`;

                        let rowsBayarHtml = [...arrBayar].reverse().map(b => {
                            let memotongTxt = b.memotong.length > 0
                                ? `Memotong giling: ${b.memotong.map(m => `${fmtTgl(m.tglGiling)} (Rp ${nf.format(m.jumlah)})`).join('; ')}`
                                : 'Deposit / Lebih Bayar';
                            return `
                                <tr style="border-bottom:1px solid #f1f5f9;">
                                    <td style="padding:7px 8px; font-weight:600;">${fmtTgl(b.tgl)}</td>
                                    <td style="padding:7px 8px; font-size:10.5px;">${b.metode}${b.ket ? ' — ' + b.ket : ''}<div style="font-size:9.5px; color:#15803d;">${memotongTxt}</div></td>
                                    <td style="padding:7px 8px; text-align:right; font-weight:bold; color:#15803d;">Rp ${nf.format(b.nominal)}</td>
                                </tr>`;
                        }).join('') || `<tr><td colspan="3" style="text-align:center; padding:18px; color:#94a3b8;">Belum ada input pengeluaran cashflow kategori "Upah Giling".</td></tr>`;

                        cont.innerHTML = `
                            <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(160px, 1fr)); gap:10px; margin-bottom:15px;">
                                <div style="background:#fff; padding:12px; border-radius:10px; border:1px solid #cbd5e1;">
                                    <div style="font-size:10px; color:#64748b; font-weight:600;">TOTAL AKRUAL UPAH (${nf.format(totalKgAll)} Kg)</div>
                                    <div style="font-size:16px; font-weight:bold; color:#1e3a8a; margin-top:4px;">Rp ${nf.format(totalTagihan)}</div>
                                </div>
                                <div style="background:#fff; padding:12px; border-radius:10px; border:1px solid #cbd5e1;">
                                    <div style="font-size:10px; color:#64748b; font-weight:600;">SUDAH DIBAYAR (CASHFLOW)</div>
                                    <div style="font-size:16px; font-weight:bold; color:#15803d; margin-top:4px;">Rp ${nf.format(totalBayar)}</div>
                                </div>
                                <div style="background:${sisaHutang > 0 ? '#fef2f2' : '#ecfdf5'}; padding:12px; border-radius:10px; border:1px solid ${sisaHutang > 0 ? '#fecaca' : '#a7f3d0'};">
                                    <div style="font-size:10px; color:${sisaHutang > 0 ? '#991b1b' : '#065f46'}; font-weight:600;">SISA HUTANG UPAH GILING</div>
                                    <div style="font-size:16px; font-weight:900; color:${sisaHutang > 0 ? '#dc2626' : '#059669'}; margin-top:4px;">Rp ${nf.format(sisaHutang)}</div>
                                </div>
                            </div>

                            <div class="rekap-card" style="margin-bottom:15px;">
                                <div class="rekap-title" style="margin-bottom:8px;"><span class="material-symbols-outlined" style="font-size:18px;">receipt_long</span> Rincian Tagihan Upah Giling per Tanggal (FIFO)</div>
                                <div style="overflow-x:auto;">
                                    <table style="width:100%; border-collapse:collapse; font-size:11px;">
                                        <thead>
                                            <tr style="background:#f1f5f9; border-bottom:1px solid #cbd5e1;">
                                                <th style="padding:7px 8px; text-align:left;">Tgl Giling</th>
                                                <th style="padding:7px 8px; text-align:left;">Rincian & Pelunasan</th>
                                                <th style="padding:7px 8px; text-align:right;">Tonase</th>
                                                <th style="padding:7px 8px; text-align:right;">Tagihan (@100)</th>
                                                <th style="padding:7px 8px; text-align:right;">Saldo Berjalan</th>
                                                <th style="padding:7px 8px; text-align:center;">Status</th>
                                            </tr>
                                        </thead>
                                        <tbody>${rowsTagihanHtml}</tbody>
                                    </table>
                                </div>
                            </div>

                            <div class="rekap-card">
                                <div class="rekap-title" style="margin-bottom:8px;"><span class="material-symbols-outlined" style="font-size:18px;">payments</span> Riwayat Pencairan Kas ("Upah Giling")</div>
                                <div style="overflow-x:auto;">
                                    <table style="width:100%; border-collapse:collapse; font-size:11px;">
                                        <thead>
                                            <tr style="background:#f1f5f9; border-bottom:1px solid #cbd5e1;">
                                                <th style="padding:7px 8px; text-align:left;">Tanggal Bayar</th>
                                                <th style="padding:7px 8px; text-align:left;">Keterangan & Alokasi FIFO</th>
                                                <th style="padding:7px 8px; text-align:right;">Nominal Cair</th>
                                            </tr>
                                        </thead>
                                        <tbody>${rowsBayarHtml}</tbody>
                                    </table>
                                </div>
                            </div>
                        `;
                    } catch (err) {
                        console.error("Gagal muat kartu hutang giling:", err);
                        cont.innerHTML = `<div style="padding:15px; background:#fef2f2; border:1px solid #fecaca; border-radius:8px; color:#991b1b; font-size:12px;">Gagal memuat data: ${err.message}</div>`;
                    } finally {
                        loader?.classList.add('hidden');
                    }
                }

                function hapusPendingGiling(tglStr, relasi) {
                    if (!confirm(`Hapus data bayangan (lokal) untuk ${relasi} tanggal ${tglStr}?\n\n(Catatan: Ini hanya menghapus tampilan di HP, tidak menghapus data asli di server)`)) return;

                    let pendingMaster = JSON.parse(localStorage.getItem('pending_master_data') || "[]");

                    // Konversi dd/MM/yyyy ke yyyy-MM-dd agar cocok dengan format di database lokal
                    let parts = tglStr.split('/');
                    let isoDate = `${parts[2]}-${parts[1]}-${parts[0]}`;

                    // Filter dan buang data yang cocok dengan tanggal & relasi tersebut
                    let newPending = pendingMaster.filter(p => {
                        let isMatch = (p.tgl === isoDate) && (p.relasi.toUpperCase().includes(relasi.toUpperCase()));
                        return !isMatch; // Buang yang match
                    });

                    // Simpan kembali ke HP
                    localStorage.setItem('pending_master_data', JSON.stringify(newPending));

                    // Tarik ulang tampilan Gilingan
                    tarikDataGiling();
                }

                // MODAL KOREKSI GILING (SISTEM DELTA)
                function bukaKoreksiGiling(tglStr, relasi) {
                    let grouped = {};
                    globalGilingData.forEach(d => {
                        if (d.tglStr === tglStr && d.relasi === relasi) {
                            let pengali = d.status.toLowerCase().includes("masuk") ? -1 : 1;
                            grouped[d.pakan] = (grouped[d.pakan] || 0) + (d.qty * pengali);
                        }
                    });

                    currentKoreksiGilingData = { tgl: tglStr, relasi: relasi, items: grouped };
                    document.getElementById('koreksi_giling_subtitle').innerText = `${tglStr} - Golongan: ${relasi}`;

                    let sel = document.getElementById('koreksi_giling_pakan'); sel.innerHTML = "";
                    for (let p in grouped) { if (grouped[p] > 0) sel.innerHTML += `<option value="${p}">${p}</option>`; }

                    updateQtyLamaGiling();
                    document.getElementById('koreksi_giling_qty_baru').value = "";
                    document.getElementById('modal-koreksi-giling').classList.remove('hidden');
                }

                function updateQtyLamaGiling() {
                    let pakan = document.getElementById('koreksi_giling_pakan').value;
                    document.getElementById('koreksi_giling_qty_lama').value = currentKoreksiGilingData.items[pakan] || 0;
                }

                function prosesKoreksiGiling() {
                    let pakan = document.getElementById('koreksi_giling_pakan').value;
                    let qtyLama = parseFloat(document.getElementById('koreksi_giling_qty_lama').value) || 0;
                    let qtyBaru = parseFloat(document.getElementById('koreksi_giling_qty_baru').value);

                    // Validasi: Boleh 0. Jika diubah jadi 0 untuk menghapus.
                    if (isNaN(qtyBaru) || qtyBaru < 0) return alert("Angka koreksi tidak valid!");
                    if (qtyBaru === qtyLama) return alert("Tidak ada selisih angka. Abaikan jika benar.");

                    let delta = qtyBaru - qtyLama;
                    let targetStatus = delta > 0 ? "Keluar" : "Masuk";
                    let targetQty = Math.abs(delta);
                    let ketAksi = delta > 0 ? "Kurang potong" : "Kelebihan potong";

                    let parts = currentKoreksiGilingData.tgl.split('/'); // Dari dd/MM/yyyy ke yyyy-MM-dd
                    let isoDate = `${parts[2]}-${parts[1]}-${parts[0]}`;

                    let payload = {
                        device_id: window.myDeviceId, petugas: activeUser || "Petugas SPN (Zulfi)",
                        lokasi: '/spn', tanggal: isoDate, status: targetStatus, relasi: currentKoreksiGilingData.relasi,
                        ekor: 0, alamat: "", ongkir: "", catatan: `Koreksi Mandiri: ${ketAksi} (${qtyLama} -> ${qtyBaru})`,
                        items: { [pakan]: targetQty }, detail_items: { [pakan]: { harga: 0, satuan: "Kg" } },
                        hashStr: `KOREKSI_${currentKoreksiGilingData.relasi}_${pakan}_${targetQty}_${Date.now()}`
                    };

                    let btn = document.getElementById('btn_kirim_koreksi_giling');
                    btn.innerHTML = "Memproses..."; btn.disabled = true;

                    // 1. SUNTIK OPTIMISTIC CACHE (Masuk ke memory lokal)
                    suntikCacheOptimistic(payload);

                    // 2. SUNTIK INSTAN KE LAYAR (Tanpa nunggu server!)
                    let pTglObj = new Date(parts[2], parts[1] - 1, parts[0]);
                    globalGilingData.push({
                        tglMs: pTglObj.getTime(),
                        tglStr: currentKoreksiGilingData.tgl,
                        status: targetStatus,
                        relasi: currentKoreksiGilingData.relasi,
                        pakan: pakan,
                        qty: targetQty,
                        isPending: true
                    });

                    // 3. Render Ulang Layar Giling (Otomatis kepotong/nambah sesuai delta)
                    renderGilingUI();

                    // 4. Masukkan ke Antrean Background (Kirim diam-diam)
                    simpanKeAntrianLokal(payload);
                    // 5. Tutup Modal secepat kilat
                    setTimeout(() => {
                        btn.innerHTML = "Kirim Selisih"; btn.disabled = false;
                        document.getElementById('modal-koreksi-giling').classList.add('hidden');
                    }, 200);
                }

                function cetakPengajuanGiling() {
                    if (!navigator.onLine) return alert("Wajib online!");
                    let btn = document.querySelector('#giling-result .btn-submit');
                    let oriTxt = btn.innerHTML;

                    btn.innerHTML = `<span class="material-symbols-outlined icon-spin">sync</span> Merakit Dokumen...`;
                    btn.disabled = true;

                    window.scrollTo(0, 0);

                    let start = document.getElementById('giling_start').value;
                    let end = document.getElementById('giling_end').value;
                    let namaFile = `Pengajuan_Upah_Giling_SPN_${start}_to_${end}.pdf`;
                    let tglFormatId = (ds) => { let d = new Date(ds); return `${d.getDate()} ${['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Ags', 'Sep', 'Okt', 'Nov', 'Des'][d.getMonth()]} ${d.getFullYear()}`; };

                    let nf = new Intl.NumberFormat('id-ID');
                    let grouped = {};
                    let totalRD = 0, totalRL = 0;

                    globalGilingData.forEach(d => {
                        let key = d.tglStr + "_" + d.relasi;
                        if (!grouped[key]) grouped[key] = { tgl: d.tglStr, tglMs: d.tglMs, relasi: d.relasi, totalKg: 0, items: {} };
                        let pengali = String(d.status).toLowerCase().includes("masuk") ? -1 : 1;
                        let finalQty = d.qty * pengali;
                        grouped[key].totalKg += finalQty;
                        grouped[key].items[d.pakan] = (grouped[key].items[d.pakan] || 0) + finalQty;
                    });

                    let sortedKeys = Object.keys(grouped).sort((a, b) => grouped[a].tglMs - grouped[b].tglMs);
                    let pdfTbody = "";

                    sortedKeys.forEach((k) => {
                        let g = grouped[k];
                        let komponenStrArr = [];
                        for (let pakan in g.items) {
                            if (g.items[pakan] !== 0) komponenStrArr.push(`${pakan}&nbsp;${nf.format(g.items[pakan])}&nbsp;Kg`);
                        }
                        if (g.totalKg <= 0 || komponenStrArr.length === 0) return;

                        if (g.relasi === 'RD') totalRD += g.totalKg;
                        if (g.relasi === 'RL') totalRL += g.totalKg;

                        let komponenStr = komponenStrArr.join(" + ");
                        let biaya = g.totalKg * 100;

                        // BARIS TABEL: Compact 4px padding
                        pdfTbody += `
              <tr class="avoid-break" style="page-break-inside: avoid !important; color:#000;">
                  <td style="padding:4px; border:1px solid #000; text-align:center; vertical-align:middle;">${g.tgl}</td>
                  <td style="padding:4px; border:1px solid #000; text-align:center; vertical-align:middle; font-weight:bold;">${g.relasi}</td>
                  <td style="padding:4px; border:1px solid #000; text-align:left; line-height:1.4; vertical-align:middle;">${komponenStr}</td>
                  <td style="padding:4px; border:1px solid #000; text-align:center; vertical-align:middle; font-weight:bold; white-space:nowrap;">${nf.format(g.totalKg)}</td>
                  <td style="padding:4px; border:1px solid #000; text-align:center; vertical-align:middle; font-weight:bold; white-space:nowrap;">${nf.format(biaya)}</td>
              </tr>`;
                    });

                    let totalVol = totalRD + totalRL;
                    let totalUpah = totalVol * 100;
                    if (totalUpah > 0 && typeof ajukanKlaimUpahGilingOtomatis === 'function') {
                        ajukanKlaimUpahGilingOtomatis({ start, end, totalVol, totalUpah });
                    }

                    let appScreen = document.getElementById('app-screen');
                    let bottomNav = document.querySelector('.bottom-nav');
                    let oriAppDisplay = appScreen.style.display;
                    let oriNavDisplay = bottomNav ? bottomNav.style.display : '';

                    appScreen.style.display = 'none';
                    if (bottomNav) bottomNav.style.display = 'none';

                    let oriBodyWidth = document.body.style.width;
                    let oriBodyOverflow = document.body.style.overflow;
                    document.body.style.width = '794px';
                    document.body.style.overflow = 'visible';

                    let virtualDoc = document.createElement('div');
                    virtualDoc.id = "virtual-pdf-doc";
                    // PERBAIKAN LEBAR KERTAS: Presisi ke A4 (794px)
                    virtualDoc.style.cssText = "width: 794px; margin: 0 auto; padding: 20px 40px; font-family: 'Arial', sans-serif; color: #000; background: #fff; box-sizing: border-box;";

                    virtualDoc.innerHTML = `
              <style>
                  #virtual-pdf-doc h2 {
                      color: #000000 !important;
                      font-size: 16px !important;
                      margin: 0 !important;
                      text-align: center !important;
                  }
                  #virtual-pdf-doc th {
                      background-color: #1e3a8a !important;
                      background: #1e3a8a !important;
                      color: #ffffff !important;
                      border: 1px solid #172554 !important;
                      font-weight: 700 !important;
                      text-align: center !important;
                  }
              </style>
              <div style="display: flex; align-items: center; justify-content: space-between; border-bottom: 2px solid #000; padding-bottom: 8px; margin-bottom: 12px;">
                  <div style="display: flex; align-items: center; gap: 10px;">
                      <img src="https://raw.githubusercontent.com/wildansyif/pakan-cbl/2e732398572a6ac7d3512559c4344d40ab0902f9/Logo%20CBL.png" crossorigin="anonymous" style="height: 44px; width: auto;" alt="Logo CBL" />
                      <div>
                          <div style="font-size: 14px; font-weight: 800; color: #0f172a; letter-spacing: 0.3px;">PT. CITA BENGGALA LESTARI</div>
                          <div style="font-size: 10px; color: #334155; font-weight: 700;">Divisi Logistik &amp; Distribusi Pakan Ternak</div>
                          <div style="font-size: 9px; color: #64748b;">Cikahuripan RT.04/RW.10, Kec. Lembang, Kab. Bandung Barat 40391</div>
                      </div>
                  </div>
              </div>
              <div style="text-align: center; margin-bottom: 12px;">
                  <h2 style="margin: 0; font-size: 16px; font-weight: 800; color: #000000 !important; text-transform: uppercase; letter-spacing: 0.8px;">PENGAJUAN UPAH OPR GILING SPN</h2>
              </div>

              <div style="margin-bottom: 15px;">
                  <table style="width: 100%; border: none; font-size: 12px; line-height: 1.6; font-family:'Arial', sans-serif;">
                      <tr>
                          <td style="width: 120px; font-weight: bold; border: none; padding: 2px;">Total Volume (Kg)</td>
                          <td style="width: 370px; border: none; padding: 2px;">: <strong>${nf.format(totalVol)} Kg</strong> <span style="font-weight:normal;">(RD ${nf.format(totalRD)} Kg + RL ${nf.format(totalRL)} Kg)</span></td>
                          <td style="width: 100px; font-weight: bold; border: none; padding: 2px;">Periode Giling</td>
                          <td style="border: none; padding: 2px;">: ${tglFormatId(start)} s/d ${tglFormatId(end)}</td>
                      </tr>
                      <tr>
                          <td style="font-weight: bold; border: none; padding: 2px;">Total Upah OPR</td>
                          <td style="border: none; padding: 2px;">: <strong>Rp ${nf.format(totalUpah)}</strong></td>
                          <td style="font-weight: bold; border: none; padding: 2px;">Diajukan pada</td>
                          <td style="border: none; padding: 2px;">: ${tglFormatId(new Date())}</td>
                      </tr>
                  </table>
              </div>

              <table style="width: 100%; border-collapse: collapse; margin-bottom: 30px; font-family:'Arial', sans-serif; table-layout: fixed; word-wrap: break-word;">
                  <thead>
                      <tr style="background-color: #1e3a8a; color: #ffffff;">
                          <th style="background-color: #1e3a8a; color: #ffffff; padding: 8px; border: 1px solid #172554; text-align: center; font-size: 11px; width: 14%; font-weight:bold; vertical-align:middle;">Tanggal</th>
<th style="background-color: #1e3a8a; color: #ffffff; padding: 8px; border: 1px solid #172554; text-align: center; font-size: 11px; width: 10%; font-weight:bold; vertical-align:middle;">Relasi</th>
<th style="background-color: #1e3a8a; color: #ffffff; padding: 8px; border: 1px solid #172554; text-align: center; font-size: 11px; width: 42%; font-weight:bold; vertical-align:middle;">Komponen Pakan</th>
<th style="background-color: #1e3a8a; color: #ffffff; padding: 8px; border: 1px solid #172554; text-align: center; font-size: 11px; width: 17%; font-weight:bold; vertical-align:middle; white-space:nowrap;">Total (Kg)</th>
<th style="background-color: #1e3a8a; color: #ffffff; padding: 8px; border: 1px solid #172554; text-align: center; font-size: 11px; width: 17%; font-weight:bold; vertical-align:middle; white-space:nowrap;">Biaya OPR</th>
                      </tr>
                  </thead>
                  <tbody>
                      ${pdfTbody}
                      <tr class="avoid-break" style="background-color: #f0f0f0; font-weight: bold; page-break-inside: avoid !important; color:#000;">
                          <td colspan="3" style="padding: 8px; border: 1px solid #000; text-align: right; font-size: 11px; vertical-align:middle; color:#000;">TOTAL KESELURUHAN PADA PERIODE INI</td>
                          <td style="padding: 8px; border: 1px solid #000; text-align: center; font-size: 11px; vertical-align:middle; color:#000; white-space:nowrap;">${nf.format(totalVol)}</td>
                          <td style="padding: 8px; border: 1px solid #000; text-align: center; font-size: 11px; vertical-align:middle; color:#000; white-space:nowrap;">Rp ${nf.format(totalUpah)}</td>
                      </tr>
                  </tbody>
              </table>

              <div class="avoid-break" style="display: flex; justify-content: space-between; font-size: 11px; font-family:'Arial', sans-serif; page-break-inside: avoid !important;">
                  <div style="width: 40%; line-height: 1.5;">
                      <strong>Info Pembayaran:</strong><br>
                      Transfer ke: Seabank 901006267740<br>
                      A/n. Ruhimat
                  </div>
                  <div style="width: 60%; display: flex; justify-content: space-around; text-align: center; line-height: 1.5; padding-top: 5px;">
                      <div>Diajukan Oleh,<br><br><br><br><strong>( Petugas SPN (Zulfi) )</strong></div>
                      <div>Disetujui Oleh,<br><br><br><br><strong>( Admin Pusat (Wildan) )</strong></div>
                  </div>
              </div>
          `;
                    document.body.appendChild(virtualDoc);

                    let popup = document.createElement('div');
                    popup.id = "popup-loading-pdf";
                    popup.style.cssText = "position: fixed; top: 50%; left: 50vw; transform: translate(-50%, -50%); background: rgba(0,0,0,0.8); color: white; padding: 20px 30px; border-radius: 12px; text-align: center; z-index: 999999; box-shadow: 0 10px 30px rgba(0,0,0,0.5);";
                    popup.innerHTML = `<span class="material-symbols-outlined icon-spin" style="font-size:40px; margin-bottom:10px; color:#8AA624;">sync</span><br><span style="font-size:14px; font-weight:bold;">Sedang Memfoto PDF...</span>`;
                    document.body.appendChild(popup);

                    // PERBAIKAN MARGIN: Margin Kiri-Kanan 0 karena udah pake Padding di container 794px!
                    let opt = {
                        margin: [0.3, 0, 0.4, 0],
                        filename: namaFile,
                        image: { type: 'jpeg', quality: 1 },
                        html2canvas: { scale: 2, useCORS: true, width: 794, windowWidth: 794, scrollY: 0 },
                        pagebreak: { mode: 'css', avoid: ['tr', 'td', '.avoid-break'] },
                        jsPDF: { unit: 'in', format: 'a4', orientation: 'portrait' }
                    };

                    setTimeout(() => {
                        html2pdf().set(opt).from(virtualDoc).outputPdf('datauristring').then(async function (pdfBase64Data) {

                            virtualDoc.remove();
                            popup.remove();
                            document.body.style.width = oriBodyWidth;
                            document.body.style.overflow = oriBodyOverflow;
                            appScreen.style.display = oriAppDisplay || '';
                            if (bottomNav) bottomNav.style.display = oriNavDisplay || '';

                            const base64Clean = pdfBase64Data.split(',')[1];
                            const byteCharacters = atob(base64Clean);
                            const byteNumbers = new Array(byteCharacters.length);
                            for (let i = 0; i < byteCharacters.length; i++) { byteNumbers[i] = byteCharacters.charCodeAt(i); }
                            const byteArray = new Uint8Array(byteNumbers);
                            const pdfBlob = new Blob([byteArray], { type: 'application/pdf' });
                            const filePdf = new File([pdfBlob], namaFile, { type: 'application/pdf' });

                            if (navigator.share) {
                                let volText = document.getElementById('giling_total_vol').innerText;
                                let upahText = document.getElementById('giling_total_upah').innerText;
                                let pesanWA = `*PENGAJUAN UPAH GILING SPN*\n\nPeriode: ${start} s/d ${end}\nTotal Volume: *${volText}*\nTotal Upah OPR: *${upahText}*\n\nRincian lengkap terlampir pada dokumen PDF. Mohon untuk diperiksa dan diproses. Terima kasih.`;

                                await navigator.share({ title: 'Upah Giling SPN', text: pesanWA, files: [filePdf] });
                            } else {
                                alert("File PDF akan didownload otomatis.");
                                html2pdf().set(opt).from(virtualDoc).save();
                            }

                            btn.innerHTML = oriTxt; btn.disabled = false;

                        }).catch(e => {
                            virtualDoc.remove();
                            popup.remove();
                            document.body.style.width = oriBodyWidth;
                            document.body.style.overflow = oriBodyOverflow;
                            appScreen.style.display = oriAppDisplay || '';
                            if (bottomNav) bottomNav.style.display = oriNavDisplay || '';
                            alert("Gagal mencetak dokumen.");
                            btn.innerHTML = oriTxt; btn.disabled = false;
                        });
                    }, 1000);
                }
                // ==========================================
                // SUPABASE REAL-TIME (BROADCAST & SINKRONISASI ANTAR DEVICE)
                // ==========================================
                let supaRealtimeClient = null;
                let supaRealtimeChannel = null;

                // Buka gembok audio browser pada sentuhan/klik pertama agar notifikasi suara bisa berbunyi di background/layar aktif
                let isAudioUnlocked = false;
                let audioPlayerNotif = new Audio('notifdatamasuk.mp3');
                document.addEventListener('click', function unlockAudioContext() {
                    if (!isAudioUnlocked) {
                        audioPlayerNotif.play().then(() => {
                            audioPlayerNotif.pause();
                            audioPlayerNotif.currentTime = 0;
                            isAudioUnlocked = true;
                        }).catch(() => { });
                        document.removeEventListener('click', unlockAudioContext);
                    }
                }, { once: true });

                // Fungsi kirim broadcast ke seluruh device lain yang online
                function broadcastRealtimeUpdate(payloadData) {
                    if (!supaRealtimeChannel) {
                        console.warn("Channel realtime belum siap");
                        return;
                    }
                    try {
                        let cleanPayload = JSON.parse(JSON.stringify(payloadData));
                        // Buang gambar base64 & teks WA agar payload WebSocket super enteng & hemat kuota
                        delete cleanPayload.fileSJ;
                        delete cleanPayload.fileData;
                        delete cleanPayload.teksWA;

                        supaRealtimeChannel.send({
                            type: 'broadcast',
                            event: 'update-data',
                            payload: {
                                device_id: window.myDeviceId,
                                data_payload: cleanPayload
                            }
                        }).catch(e => console.warn("Gagal kirim broadcast realtime:", e));
                    } catch (err) {
                        console.warn("Error saat broadcast:", err);
                    }
                }
                window.broadcastRealtimeUpdate = broadcastRealtimeUpdate;

                // Fungsi penerima sinyal realtime dari device lain
                function handleRealtimeUpdate(res) {
                    if (typeof res === 'string') {
                        try { res = JSON.parse(res); } catch (e) { }
                    }
                    if (!res) return;

                    // 0. ISOLASI TOTAL PORTAL KONSUMEN: Jangan pernah bocorkan notif/suara internal ke layar peternak!
                    if (window.isCustomerPortal) return;

                    // 1. Abaikan jika ini adalah HP/device kita sendiri yang baru saja mengirim
                    if (res.device_id && res.device_id === window.myDeviceId) return;

                    let payloadData = res.data_payload;
                    if (!payloadData) return;

                    // 2. ADAPTER UNTUK FLAT ROW DARI SUPABASE
                    if (payloadData.pakan && payloadData.qty !== undefined) {
                        let locReal = payloadData.cabang === 'SPN' ? '/spn' : (payloadData.cabang === 'RPH' ? '/rph' : '/pm');
                        if (String(payloadData.relasi).toLowerCase().includes('kandang')) {
                            locReal = payloadData.cabang === 'SPN' ? '/spn_kandang' : '/kandang';
                        }
                        payloadData = {
                            lokasi: locReal,
                            status: payloadData.status,
                            relasi: payloadData.relasi,
                            items: { [payloadData.pakan]: payloadData.qty },
                            tanggal: payloadData.tanggal || new Date().toISOString().split('T')[0]
                        };
                    }

                    // 2B. FILTER KHUSUS POP-UP ORDER MASUK ALA GOJEK (HANYA UNTUK KRU PENGANTAR TERLIBAT!)
                    if (payloadData.tipe === 'ORDER_MASUK_KRU') {
                        if (typeof window.handleRealtimeOrderMasukKru === 'function') {
                            window.handleRealtimeOrderMasukKru(payloadData);
                        }
                        return;
                    }
                    if (payloadData.tipe === 'TRIP_BERANGKAT_CONFIRMED') {
                        if (typeof window.handleRealtimeTripBerangkatConfirmed === 'function') {
                            window.handleRealtimeTripBerangkatConfirmed(payloadData);
                        }
                        return;
                    }
                    // Senyapkan toast & suara untuk update armada berangkat/selesai agar tidak berisik di semua device
                    if (payloadData.tipe === 'TRIP_UPDATE') {
                        if (typeof window.loadLiveArmadaTrackerLaporan === 'function') window.loadLiveArmadaTrackerLaporan(true);
                        if (typeof window.refreshAntreanDriver === 'function') window.refreshAntreanDriver(true);
                        return;
                    }

                    // =========================================
                    // BIKIN POP-UP MENGAMBANG (TOAST NOTIFICATION)
                    // =========================================
                    let popup = document.createElement('div');
                    let infoTeks = "Data Baru Masuk!";
                    if (payloadData.tipe === 'PO') {
                        infoTeks = `PO Baru: ${payloadData.kode_po || ''} (${payloadData.supplier || '-'})`;
                    } else if (payloadData.tipe === 'TRIP_UPDATE') {
                        infoTeks = `Pengiriman ${payloadData.status === 'BERANGKAT' ? 'Berangkat' : 'Selesai'}: ${payloadData.relasi || payloadData.armada || ''}`;
                    } else if (payloadData.petugas) {
                        infoTeks = `Data Masuk dari ${payloadData.petugas}!`;
                    } else if (payloadData.relasi) {
                        infoTeks = `Data Masuk: ${payloadData.relasi}`;
                    }

                    popup.innerHTML = `<span class="material-symbols-outlined" style="font-size:18px;">cloud_download</span> ${infoTeks}`;

                    // Mainkan suara notifikasi (Ding!) — cooldown 5 detik agar 1 keranjang (multi-item) cukup 1x bunyi!
                    try {
                        if (typeof window.mainkanSuaraNotifCBL === 'function') {
                            window.mainkanSuaraNotifCBL(5000);
                        } else {
                            let nowMs = Date.now();
                            if (nowMs - (window._lastNotifAudioAt || 0) >= 5000) {
                                window._lastNotifAudioAt = nowMs;
                                let notifSound = new Audio('notifdatamasuk.mp3');
                                notifSound.play().catch(e => console.log("Browser memblokir suara otomatis"));
                            }
                        }
                    } catch (err) { }

                    // Gabungkan toast batch keranjang dari petugas yang sama dalam 4 detik terakhir agar tidak numpuk!
                    let toastKey = String(payloadData.petugas || payloadData.relasi || payloadData.tipe || 'data').toLowerCase();
                    let nowToastMs = Date.now();
                    if (window._lastRealtimeToastObj &&
                        window._lastRealtimeToastObj.key === toastKey &&
                        (nowToastMs - window._lastRealtimeToastObj.ts) < 4500 &&
                        document.body.contains(window._lastRealtimeToastObj.el)) {
                        window._lastRealtimeToastObj.count += 1;
                        window._lastRealtimeToastObj.ts = nowToastMs;
                        window._lastRealtimeToastObj.el.innerHTML = `<span class="material-symbols-outlined" style="font-size:18px;">cloud_download</span> ${infoTeks} (${window._lastRealtimeToastObj.count} laporan)`;
                        return;
                    }

                    // Agar pop-up tidak numpuk jadi satu jika ada banyak item bersamaan (Bulk Insert)
                    let existingToasts = document.querySelectorAll('[id^="toast-"]').length;
                    popup.id = 'toast-' + Math.floor(Math.random() * 1000);
                    popup.style.cssText = "position:fixed; top:-60px; left:50%; transform:translateX(-50%); background:#4A90E2; color:white; padding:10px 25px; border-radius:25px; font-weight:bold; font-size:12px; display:flex; align-items:center; gap:8px; box-shadow:0 5px 15px rgba(0,0,0,0.3); z-index:999999; transition: top 0.4s cubic-bezier(0.175, 0.885, 0.32, 1.275);";

                    document.body.appendChild(popup);
                    window._lastRealtimeToastObj = { key: toastKey, ts: nowToastMs, count: 1, el: popup };

                    // Animasi turun berjejer rapi
                    let topPosition = 20 + (existingToasts * 45);
                    setTimeout(() => { popup.style.top = topPosition + "px"; }, 50);

                    // Animasi naik lalu dihapus setelah 4 detik
                    setTimeout(() => {
                        popup.style.top = "-60px";
                        setTimeout(() => { if (popup.parentNode) popup.remove(); }, 500);
                    }, 4000);

                    // Suntikkan diam-diam ke Memory Cache Laptop (Biar di Rekap langsung update)
                    if (typeof suntikCacheOptimistic === 'function') {
                        suntikCacheOptimistic(payloadData);
                    }

                    // Perbarui badge & daftar Pusat Pesan & Log secara real-time saat ada laporan masuk
                    if (typeof window.refreshUnreadBadgeInboxCBL === 'function') {
                        setTimeout(() => {
                            window.refreshUnreadBadgeInboxCBL();
                            if (document.getElementById('cbl-inbox-drawer-wrap') && typeof window.muatDataInboxLogCBL === 'function') {
                                window.muatDataInboxLogCBL(false);
                            }
                        }, 700);
                    }

                    // Perbarui cache harian RAM agar proteksi double-input lintas perangkat langsung sinkron
                    if (payloadData.items && payloadData.tanggal && window.cblDailyTrxCache) {
                        let tglRt = payloadData.tanggal;
                        if (!window.cblDailyTrxCache[tglRt]) window.cblDailyTrxCache[tglRt] = { ts: Date.now(), rows: [] };
                        let cabangRt = (typeof getCabangKodeFromLokasi === 'function') ? getCabangKodeFromLokasi(payloadData.lokasi) : 'PM';
                        let nowIso = new Date().toISOString();
                        for (let pName in payloadData.items) {
                            window.cblDailyTrxCache[tglRt].rows.push({
                                id: 'rt_' + Date.now() + '_' + Math.random(),
                                tanggal: tglRt,
                                cabang: cabangRt,
                                status: payloadData.status || 'Keluar',
                                relasi: payloadData.relasi || '-',
                                pakan: pName,
                                qty: payloadData.items[pName],
                                petugas: payloadData.petugas || 'Petugas',
                                waktu_input: nowIso,
                                hash_str: payloadData.hashStr ? (payloadData.hashStr + '_' + pName) : ''
                            });
                        }
                        window.cblDailyTrxCache[tglRt].ts = Date.now();
                    }

                    // SINKRON STATUS TRIP PENGIRIMAN & DOMPET SOPIR/KERNEK REAL-TIME!
                    if (payloadData.tipe === 'TRIP_UPDATE') {
                        if (typeof cekTripAktifDriver === 'function') cekTripAktifDriver();
                        if (typeof refreshAntreanDriver === 'function') refreshAntreanDriver();
                        if (typeof loadDompetDriver === 'function') loadDompetDriver();
                        if (typeof loadMonitoringArmadaAdmin === 'function') loadMonitoringArmadaAdmin();
                        if (typeof loadLiveArmadaTrackerLaporan === 'function') loadLiveArmadaTrackerLaporan(true);
                    }

                    // SINKRON STOK KANDANG ANTAR DEVICE SECARA REAL-TIME!
                    if (payloadData.lokasi === "/kandang" || payloadData.lokasi === "/spn_kandang") {
                        if (payloadData.items) {
                            for (let pakan in payloadData.items) {
                                let qty = parseFloat(payloadData.items[pakan]) || 0;
                                if (globalStokAktif[pakan] === undefined) globalStokAktif[pakan] = 0;
                                if (payloadData.status === "Masuk") globalStokAktif[pakan] += qty;
                                else if (payloadData.status === "Keluar") globalStokAktif[pakan] -= qty;
                            }
                            localStorage.setItem('stok_live_ptcbl', JSON.stringify(globalStokAktif));
                            let ind = document.getElementById('stok-kandang-indicator');
                            if (ind) ind.innerHTML = `<span class="material-symbols-outlined" style="font-size:18px; vertical-align:middle; color:#FEA405;" title="Data Lokal (Belum Tersinkron)">cloud</span>`;
                            if (typeof renderMiniDashboardKandang === 'function' || typeof renderLiveStokDiInput === 'function') {
                                renderLiveStokDiInput();
                            }
                        }
                    }
                }

                // Inisialisasi Klien Supabase Realtime
                try {
                    if (window.supabase && typeof window.supabase.createClient === 'function') {
                        supaRealtimeClient = window.supabase.createClient(SUPA_URL, SUPA_ANON_KEY);
                        supaRealtimeChannel = supaRealtimeClient.channel('cbl-channel', {
                            config: {
                                broadcast: { self: false }
                            }
                        });

                        supaRealtimeChannel.on('broadcast', { event: 'update-data' }, function (res) {
                            let data = res && res.payload ? res.payload : res;
                            handleRealtimeUpdate(data);
                        });

                        supaRealtimeChannel.subscribe(function (status) {
                            if (status === 'SUBSCRIBED') {
                                console.log("📡 Supabase Realtime Aktif di Channel: cbl-channel");
                            }
                        });
                    } else {
                        console.warn("Supabase JS Library belum termuat.");
                    }
                } catch (e) {
                    console.error("Supabase Realtime Gagal Inisialisasi: ", e);
                }
                // ==========================================
                // 🚀 FUNGSI UPLOAD GAMBAR KE SUPABASE STORAGE
                // ==========================================
                function base64ToBlob(base64, mimeType) {
                    const byteCharacters = atob(base64);
                    const byteNumbers = new Array(byteCharacters.length);
                    for (let i = 0; i < byteCharacters.length; i++) {
                        byteNumbers[i] = byteCharacters.charCodeAt(i);
                    }
                    const byteArray = new Uint8Array(byteNumbers);
                    return new Blob([byteArray], { type: mimeType });
                }

                async function kompresBlobGambarUniversalCBL(blob, maxDim = 1200, targetMaxBytes = 175000) {
                    try {
                        if (!blob || blob.size <= targetMaxBytes && blob.type === 'image/jpeg') return blob;
                        const dataUrl = await new Promise((resolve, reject) => {
                            const fr = new FileReader();
                            fr.onload = () => resolve(fr.result);
                            fr.onerror = reject;
                            fr.readAsDataURL(blob);
                        });
                        const img = await new Promise((resolve, reject) => {
                            const el = new Image();
                            el.onload = () => resolve(el);
                            el.onerror = reject;
                            el.src = dataUrl;
                        });
                        let w = img.width || 1;
                        let h = img.height || 1;
                        if (w > maxDim || h > maxDim) {
                            const ratio = Math.min(maxDim / w, maxDim / h);
                            w = Math.max(1, Math.round(w * ratio));
                            h = Math.max(1, Math.round(h * ratio));
                        }
                        const canvas = document.createElement('canvas');
                        canvas.width = w;
                        canvas.height = h;
                        const ctx = canvas.getContext('2d');
                        ctx.fillStyle = '#ffffff';
                        ctx.fillRect(0, 0, w, h);
                        ctx.drawImage(img, 0, 0, w, h);

                        const toJpegBlob = (q) => new Promise(res => canvas.toBlob(b => res(b), 'image/jpeg', q));
                        let out = await toJpegBlob(0.76);
                        if (out && out.size > targetMaxBytes) {
                            out = await toJpegBlob(0.62);
                        }
                        if (out && out.size > targetMaxBytes * 1.4) {
                            const c2 = document.createElement('canvas');
                            c2.width = Math.max(1, Math.round(w * 0.78));
                            c2.height = Math.max(1, Math.round(h * 0.78));
                            const ctx2 = c2.getContext('2d');
                            ctx2.fillStyle = '#ffffff';
                            ctx2.fillRect(0, 0, c2.width, c2.height);
                            ctx2.drawImage(img, 0, 0, c2.width, c2.height);
                            out = await new Promise(res => c2.toBlob(b => res(b), 'image/jpeg', 0.60));
                        }
                        return (out && out.size < blob.size) ? out : blob;
                    } catch (eComp) {
                        return blob;
                    }
                }

                async function uploadGambarKeSupabase(base64Data, mimeType, folderName, fileName) {
                    let blob = base64ToBlob(base64Data, mimeType);
                    // Kompres otomatis semua foto besar (Dompet Rembes, Supir BBM, Pencairan Kru, SJ, dll.) agar hemat Storage (<~175 KB)!
                    if (blob && blob.type && blob.type.startsWith('image/') && (blob.size > 175000 || blob.type === 'image/png')) {
                        blob = await kompresBlobGambarUniversalCBL(blob, 1200, 175000);
                    }
                    let finalMime = (blob && blob.type) ? blob.type : (mimeType || 'image/jpeg');
                    let path = `${folderName}/${fileName}`;

                    // Tembak ke API Storage Supabase
                    let res = await fetch(`${SUPA_URL}/storage/v1/object/berkas_cbl/${path}`, {
                        method: 'POST',
                        headers: {
                            'apikey': SUPA_ANON_KEY,
                            'Authorization': `Bearer ${SUPA_ANON_KEY}`,
                            'Content-Type': finalMime
                        },
                        body: blob
                    });

                    // Jika sukses (200) atau file sudah ada (400 Duplicate dari retry)
                    if (res.ok || res.status === 400) {
                        return `${SUPA_URL}/storage/v1/object/public/berkas_cbl/${path}`;
                    } else {
                        throw new Error("Gagal mengupload gambar ke server.");
                    }
                }

                // ==========================================
                // FITUR TUTUP SHIFT & SMART EDIT KOREKSI
                // ==========================================
                let globalTransaksiHariIni = [];

                function bukaReviewHarian() {
                    if (!navigator.onLine) return alert("Wajib online untuk mereview laporan Supabase!");

                    let dObj = new Date();
                    let tglForm = document.getElementById('tanggal').value;
                    if (tglForm) dObj = new Date(tglForm);

                    let tglFilter = dObj.toISOString().split('T')[0];
                    let tglIndo = ("0" + dObj.getDate()).slice(-2) + "/" + ("0" + (dObj.getMonth() + 1)).slice(-2) + "/" + dObj.getFullYear();

                    // Judul diubah menjadi SEMUA GUDANG
                    document.getElementById('review-subtitle').innerText = `Area: SEMUA GUDANG & KANDANG | Tgl: ${tglIndo}`;
                    document.getElementById('modal-review-harian').classList.remove('hidden');
                    document.getElementById('review-loader').style.display = 'block';
                    document.getElementById('review-list').innerHTML = '';

                    // 🔥 PERUBAHAN: Tarik seluruh data berdasarkan tanggal saja (tanpa filter cabang)
                    fetch(`${SUPA_URL}/rest/v1/transaksi_pakan?tanggal=eq.${tglFilter}&order=waktu_input.asc`, {
                        headers: { 'apikey': SUPA_ANON_KEY, 'Authorization': `Bearer ${SUPA_ANON_KEY}` }
                    })
                        .then(r => r.json())
                        .then(data => {
                            document.getElementById('review-loader').style.display = 'none';
                            globalTransaksiHariIni = data;
                            renderListReviewHarian();
                        }).catch(e => {
                            document.getElementById('review-loader').innerText = "Gagal memuat data!";
                        });
                }

                function bukaModalEditTrx(id) {
                    let t = globalTransaksiHariIni.find(x => x.id === id);
                    if (!t) return;

                    document.getElementById('edit_trx_id').value = id;
                    document.getElementById('edit_trx_catatan_lama').value = t.catatan || '';
                    document.getElementById('edit-trx-info').innerHTML = `<b>${t.relasi}</b><br>${t.pakan} <span style="background:#eee; padding:2px 5px; border-radius:3px;">${t.status}</span>`;

                    document.getElementById('edit_qty_lama').value = t.qty;
                    document.getElementById('edit_qty_baru').value = t.qty;
                    document.getElementById('edit_alasan').value = '';
                    document.getElementById('edit_selisih_label').innerText = '0 Kg';
                    document.getElementById('edit_selisih_label').style.color = '#333';

                    let relWrap = document.getElementById('edit_relasi_wrap');
                    let relInp = document.getElementById('edit_relasi_baru');
                    let relDatalist = document.getElementById('datalist-edit-relasi-admin');
                    let isAdminEdit = String(currentRole || '').toLowerCase() === 'admin';
                    if (relWrap && relInp) {
                        if (isAdminEdit) {
                            relWrap.classList.remove('hidden');
                            relInp.value = String(t.relasi || '').trim();
                            let chkAllDo = document.getElementById('edit_relasi_all_do');
                            if (chkAllDo) chkAllDo.checked = true;
                            if (relDatalist && Array.isArray(globalRelasi)) {
                                let uniqRel = [...new Set(globalRelasi.map(r => r.nama).filter(Boolean))].sort();
                                relDatalist.innerHTML = uniqRel.map(n => `<option value="${String(n).replace(/"/g, '&quot;')}"></option>`).join('');
                            }
                        } else {
                            relWrap.classList.add('hidden');
                            relInp.value = '';
                        }
                    }

                    let nopolWrap = document.getElementById('edit_nopol_wrap');
                    let nopolInp = document.getElementById('edit_nopol_masuk');
                    let lengkapiShortcut = document.getElementById('edit_lengkapi_masuk_shortcut');
                    let isMasukEdit = String(t.status || '').toLowerCase() === 'masuk';
                    if (nopolWrap && nopolInp) {
                        if (isMasukEdit) {
                            nopolWrap.classList.remove('hidden');
                            nopolInp.value = String(t.armada || '').trim().toUpperCase();
                        } else {
                            nopolWrap.classList.add('hidden');
                            nopolInp.value = '';
                        }
                    }
                    if (lengkapiShortcut) {
                        if (isMasukEdit && String(currentRole || '').toLowerCase() === 'admin') {
                            lengkapiShortcut.classList.remove('hidden');
                        } else {
                            lengkapiShortcut.classList.add('hidden');
                        }
                    }

                    document.getElementById('modal-edit-transaksi').classList.remove('hidden');
                }

                function bukaLengkapiMasukDariEditModal() {
                    let txId = document.getElementById('edit_trx_id').value;
                    document.getElementById('modal-edit-transaksi').classList.add('hidden');
                    if (txId) bukaModalLengkapiMasukAdmin(txId);
                }

                function hitungSelisihEdit() {
                    let lama = parseFloat(document.getElementById('edit_qty_lama').value) || 0;
                    let baru = parseFloat(document.getElementById('edit_qty_baru').value) || 0;
                    let selisih = baru - lama;

                    let label = document.getElementById('edit_selisih_label');
                    let nf = new Intl.NumberFormat('id-ID');

                    if (selisih > 0) {
                        label.innerText = `+${nf.format(selisih)} Kg`;
                        label.style.color = '#8AA624';
                    } else if (selisih < 0) {
                        label.innerText = `${nf.format(selisih)} Kg`;
                        label.style.color = '#c62828';
                    } else {
                        label.innerText = `0 Kg`;
                        label.style.color = '#333';
                    }
                }

                async function sinkronHargaUlangDO(editedRow, options = {}) {
                    if (!editedRow) return { updatedCount: 0 };
                    let statusLow = String(editedRow.status || editedRow.status_raw || '').toLowerCase();
                    if (!statusLow.includes('keluar')) return { updatedCount: 0 };
                    if (String(editedRow.pakan || '').toLowerCase().includes('ongkir')) return { updatedCount: 0 };

                    let isInternal = isInternalMutasiAtauGilingPayload(editedRow.cabang, {
                        relasi: editedRow.relasi,
                        catatan: editedRow.catatan,
                        hashStr: editedRow.hash_str
                    });
                    if (isInternal) return { updatedCount: 0 };

                    await ensureAllMasterPakanLoaded();
                    let pinHeader = options.pinHeader || (typeof currentLoggedPin !== 'undefined' && currentLoggedPin ? currentLoggedPin : '1234');
                    let headersGet = { 'apikey': SUPA_ANON_KEY, 'Authorization': `Bearer ${SUPA_ANON_KEY}` };

                    let siblings = [];
                    try {
                        if (editedRow.kode_do) {
                            let resSib = await fetch(`${SUPA_URL}/rest/v1/transaksi_pakan?kode_do=eq.${encodeURIComponent(editedRow.kode_do)}&status=ilike.*keluar*`, { headers: headersGet });
                            if (resSib.ok) siblings = await resSib.json();
                        } else if (editedRow.hash_str && editedRow.pakan && String(editedRow.hash_str).endsWith('_' + editedRow.pakan)) {
                            let baseHash = String(editedRow.hash_str).slice(0, -(String(editedRow.pakan).length + 1));
                            let resSib = await fetch(`${SUPA_URL}/rest/v1/transaksi_pakan?tanggal=eq.${encodeURIComponent(editedRow.tanggal)}&relasi=eq.${encodeURIComponent(editedRow.relasi)}&cabang=eq.${encodeURIComponent(editedRow.cabang)}&status=ilike.*keluar*&hash_str=like.${encodeURIComponent(baseHash + '_*')}`, { headers: headersGet });
                            if (resSib.ok) siblings = await resSib.json();
                        }
                    } catch (eSib) {
                        console.warn("Gagal fetch sibling DO:", eSib);
                    }

                    if (!Array.isArray(siblings) || siblings.length === 0) {
                        siblings = [Object.assign({}, editedRow)];
                    }
                    siblings = siblings.filter(s => s && !String(s.pakan || '').toLowerCase().includes('ongkir'));

                    let idxEd = siblings.findIndex(s => s.id == editedRow.id);
                    if (idxEd !== -1) {
                        siblings[idxEd] = Object.assign({}, siblings[idxEd], editedRow);
                    } else {
                        siblings.push(Object.assign({}, editedRow));
                    }

                    // Kurangi qty yang sudah diretur per item (jika ada retur kurangi order yang tertaut ke kode_do ini)
                    let returnedPerPakanLow = {};
                    if (editedRow.kode_do) {
                        try {
                            let resRet = await fetch(`${SUPA_URL}/rest/v1/transaksi_pakan?kode_do_asal=eq.${encodeURIComponent(editedRow.kode_do)}&status=ilike.*masuk*&select=pakan,qty,catatan`, { headers: headersGet });
                            if (resRet.ok) {
                                let retRows = await resRet.json();
                                (Array.isArray(retRows) ? retRows : []).forEach(r => {
                                    if (String(r.catatan || '').toLowerCase().includes('tukar barang')) return;
                                    let pLow = String(r.pakan || '').trim().toLowerCase();
                                    if (pLow) returnedPerPakanLow[pLow] = (returnedPerPakanLow[pLow] || 0) + (parseFloat(r.qty) || 0);
                                });
                            }
                        } catch (eRet) { }
                    }

                    let forceGrosir = siblings.some(s => String(s.catatan || '').includes('[OVERRIDE GROSIR ADMIN]'));
                    let netItemsMap = {};
                    let canonByLow = {};
                    siblings.forEach(s => {
                        let pName = String(s.pakan || '').trim();
                        if (!pName) return;
                        let pLow = pName.toLowerCase();
                        canonByLow[pLow] = canonByLow[pLow] || pName;
                        let canon = canonByLow[pLow];
                        netItemsMap[canon] = (netItemsMap[canon] || 0) + (parseFloat(s.qty) || 0);
                    });
                    for (let pLow in returnedPerPakanLow) {
                        let canon = canonByLow[pLow];
                        if (canon) {
                            netItemsMap[canon] = Math.max(0, (netItemsMap[canon] || 0) - returnedPerPakanLow[pLow]);
                        }
                    }
                    let isRelKhususGrosir = isRelasiSelaluGrosir(editedRow.relasi);
                    if (!isRelKhususGrosir && editedRow.relasi && (!Array.isArray(globalRelasi) || globalRelasi.length === 0)) {
                        try {
                            let resMr = await fetch(`${SUPA_URL}/rest/v1/master_relasi?nama=ilike.${encodeURIComponent(String(editedRow.relasi).trim())}&select=nama,selalu_grosir&limit=5`, { headers: headersGet });
                            if (resMr.ok) {
                                let mrRows = await resMr.json();
                                let mrMatch = (Array.isArray(mrRows) ? mrRows : []).find(x => String(x.nama || '').trim().toLowerCase() === String(editedRow.relasi || '').trim().toLowerCase());
                                if (mrMatch && mrMatch.selalu_grosir) isRelKhususGrosir = true;
                            }
                        } catch (eMr) { }
                    }
                    let evalDO = evaluasiSyaratGrosirDO(netItemsMap, { forceGrosir, isKomersial: true, relasi: editedRow.relasi, isRelasiKhususGrosir: isRelKhususGrosir });
                    let netAkumulasi = evalDO.totalAkumulasiKg;
                    let isGrosirTarget = evalDO.isGrosirAktif;

                    let updatedRows = [];
                    for (let s of siblings) {
                        if (options.skipRowPriceUpdateForId && s.id == options.skipRowPriceUpdateForId) continue;
                        let info = getMasterPakanInfo(s.pakan);
                        if (!info) continue;

                        let targetHarga = (Number(info.harga_grosir) > 0)
                            ? (isGrosirTarget ? Number(info.harga_grosir) : Number(info.harga))
                            : Number(info.harga);
                        let targetTier = (Number(info.harga_grosir) > 0)
                            ? (isGrosirTarget ? 'GROSIR' : 'REGULER')
                            : 'TUNGGAL';

                        if (Number(s.harga_satuan) !== targetHarga || (s.tier_harga || '') !== targetTier) {
                            let patchHeaders = {
                                'apikey': SUPA_ANON_KEY,
                                'Authorization': `Bearer ${SUPA_ANON_KEY}`,
                                'Content-Type': 'application/json',
                                'Prefer': 'return=minimal',
                                'x-pin-karyawan': pinHeader
                            };
                            let rPatch = await fetch(`${SUPA_URL}/rest/v1/transaksi_pakan?id=eq.${s.id}`, {
                                method: 'PATCH',
                                headers: patchHeaders,
                                body: JSON.stringify({ harga_satuan: targetHarga, tier_harga: targetTier })
                            });
                            if (rPatch.ok) {
                                updatedRows.push({ id: s.id, pakan: s.pakan, harga_satuan: targetHarga, tier_harga: targetTier });
                                if (Array.isArray(globalTransaksiHariIni)) {
                                    let gt = globalTransaksiHariIni.find(x => x.id == s.id);
                                    if (gt) { gt.harga_satuan = targetHarga; gt.tier_harga = targetTier; }
                                }
                            }
                        }
                    }

                    return { updatedCount: updatedRows.length, isGrosirTarget, netAkumulasi, updatedRows };
                }
                window.sinkronHargaUlangDO = sinkronHargaUlangDO;

                function simpanKoreksiTransaksi() {
                    let id = document.getElementById('edit_trx_id').value;
                    let lama = parseFloat(document.getElementById('edit_qty_lama').value) || 0;
                    let baru = parseFloat(document.getElementById('edit_qty_baru').value);
                    let alasan = document.getElementById('edit_alasan').value.trim();
                    let catLama = document.getElementById('edit_trx_catatan_lama').value;
                    let trxAsli = globalTransaksiHariIni.find(x => x.id == id);
                    let isMasukTrx = trxAsli && String(trxAsli.status || '').toLowerCase() === 'masuk';
                    let nopolLama = isMasukTrx ? String(trxAsli.armada || '').trim().toUpperCase() : '';
                    let nopolBaru = isMasukTrx ? String(document.getElementById('edit_nopol_masuk')?.value || '').trim().toUpperCase() : '';
                    let nopolBerubah = isMasukTrx && (nopolBaru !== nopolLama);
                    let isAdminKoreksi = String(currentRole || '').toLowerCase() === 'admin';
                    let relasiLama = trxAsli ? String(trxAsli.relasi || '').trim() : '';
                    let relasiBaru = isAdminKoreksi ? String(document.getElementById('edit_relasi_baru')?.value || '').trim() : relasiLama;
                    let relasiBerubah = isAdminKoreksi && Boolean(relasiBaru) && (relasiBaru !== relasiLama);
                    let applyRelasiAllDo = isAdminKoreksi && Boolean(document.getElementById('edit_relasi_all_do')?.checked);

                    if (isNaN(baru) || baru < 0) return alert("Qty baru tidak valid!");
                    if (baru === lama && !nopolBerubah && !relasiBerubah) return alert("Belum ada data yang diubah!");
                    if (baru !== lama && !alasan) return alert("Alasan koreksi WAJIB diisi jika mengubah Qty!");

                    let btn = document.getElementById('btn_simpan_edit_trx');
                    btn.innerHTML = "Menyimpan..."; btn.disabled = true;

                    // Rangkai catatan jejak audit
                    let catatanFinal = catLama;
                    if (baru !== lama) {
                        let tambahanCatatan = ` [DIKOREKSI: ${lama}Kg -> ${baru}Kg. Alasan: ${alasan}]`;
                        catatanFinal = catLama.replace(/ \[DIKOREKSI:.*?\]/g, '') + tambahanCatatan;
                    }
                    let patchBody = { qty: baru, catatan: catatanFinal, waktu_input: new Date().toISOString() };
                    if (isMasukTrx) patchBody.armada = nopolBaru || null;
                    if (relasiBerubah) patchBody.relasi = relasiBaru;

                    fetch(`${SUPA_URL}/rest/v1/transaksi_pakan?id=eq.${id}`, {
                        method: 'PATCH',
                        headers: {
                            'apikey': SUPA_ANON_KEY,
                            'Authorization': `Bearer ${SUPA_ANON_KEY}`,
                            'Content-Type': 'application/json',
                            'Prefer': 'return=representation',
                            'x-pin-karyawan': currentLoggedPin
                        },
                        body: JSON.stringify(patchBody)
                    })
                        .then(async res => {
                            if (res.ok) {
                                let updatedRows = await res.json();

                                if (updatedRows.length === 0) {
                                    alert("Koreksi ditolak oleh sistem keamanan database (PIN tidak valid atau batas waktu terlewati).");
                                    document.getElementById('modal-edit-transaksi').classList.add('hidden');
                                    renderListReviewHarian(); // revert UI ke asli
                                    return;
                                }

                                let tIndex = globalTransaksiHariIni.findIndex(x => x.id == id);
                                let editedObj = updatedRows[0] || (tIndex !== -1 ? globalTransaksiHariIni[tIndex] : null);
                                if (tIndex !== -1) {
                                    globalTransaksiHariIni[tIndex].qty = baru;
                                    globalTransaksiHariIni[tIndex].catatan = catatanFinal;
                                    if (isMasukTrx) globalTransaksiHariIni[tIndex].armada = nopolBaru || null;
                                    if (relasiBerubah) globalTransaksiHariIni[tIndex].relasi = relasiBaru;
                                }

                                let syncInfoMsg = '';
                                if (editedObj) {
                                    // Sinkronkan perubahan relasi ke seluruh item 1 DO & trip_pengiriman jika dicentang
                                    if (relasiBerubah) {
                                        try {
                                            let hdrWriteRel = {
                                                'apikey': SUPA_ANON_KEY,
                                                'Authorization': `Bearer ${SUPA_ANON_KEY}`,
                                                'Content-Type': 'application/json',
                                                'x-pin-karyawan': currentLoggedPin || '1234'
                                            };
                                            let relSyncCount = 1;
                                            if (applyRelasiAllDo && Array.isArray(globalTransaksiHariIni)) {
                                                let baseMin = new Date(trxAsli.waktu_input || trxAsli.tanggal).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
                                                let sibRelRows = globalTransaksiHariIni.filter(r => {
                                                    if (String(r.id) === String(id)) return false;
                                                    if (editedObj.trip_id && r.trip_id && String(r.trip_id) === String(editedObj.trip_id)) return true;
                                                    let rMin = new Date(r.waktu_input || r.tanggal).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
                                                    return r.tanggal === trxAsli.tanggal && r.cabang === trxAsli.cabang && r.status === trxAsli.status && r.relasi === relasiLama && (rMin === baseMin || String(r.pakan || '').toLowerCase().includes('ongkir'));
                                                });
                                                for (let sr of sibRelRows) {
                                                    let rP = await fetch(`${SUPA_URL}/rest/v1/transaksi_pakan?id=eq.${encodeURIComponent(sr.id)}`, {
                                                        method: 'PATCH',
                                                        headers: hdrWriteRel,
                                                        body: JSON.stringify({ relasi: relasiBaru })
                                                    });
                                                    if (rP.ok) { sr.relasi = relasiBaru; relSyncCount++; }
                                                }
                                            }
                                            if (editedObj.trip_id) {
                                                let resTrRel = await fetch(`${SUPA_URL}/rest/v1/trip_pengiriman?id=eq.${encodeURIComponent(editedObj.trip_id)}&select=id,catatan,manifest_items`, {
                                                    headers: { 'apikey': SUPA_ANON_KEY, 'Authorization': `Bearer ${SUPA_ANON_KEY}` }
                                                });
                                                if (resTrRel.ok) {
                                                    let trArr = await resTrRel.json();
                                                    if (Array.isArray(trArr) && trArr[0]) {
                                                        let mUpd = (Array.isArray(trArr[0].manifest_items) ? trArr[0].manifest_items : []).map(m => {
                                                            let cp = { ...m };
                                                            if (!cp.relasi || String(cp.relasi).trim() === relasiLama) cp.relasi = relasiBaru;
                                                            return cp;
                                                        });
                                                        let catUpd = trArr[0].catatan ? String(trArr[0].catatan).replace(relasiLama, relasiBaru) : trArr[0].catatan;
                                                        await fetch(`${SUPA_URL}/rest/v1/trip_pengiriman?id=eq.${encodeURIComponent(editedObj.trip_id)}`, {
                                                            method: 'PATCH',
                                                            headers: hdrWriteRel,
                                                            body: JSON.stringify({ manifest_items: mUpd, catatan: catUpd })
                                                        });
                                                    }
                                                }
                                            }
                                            syncInfoMsg += `\nRelasi diubah ke "${relasiBaru}" (${relSyncCount} item & Audit Trip tersinkron).`;
                                        } catch (eRelSync) {
                                            console.warn("Gagal sinkron relasi ke DO/trip:", eRelSync);
                                        }
                                    }

                                    try {
                                        let syncRes = await sinkronHargaUlangDO(Object.assign({}, editedObj, { qty: baru, catatan: catatanFinal }));
                                        if (syncRes && syncRes.updatedCount > 0) {
                                            syncInfoMsg += `\n\nHarga DO otomatis disesuaikan ke skema ${syncRes.isGrosirTarget ? 'GROSIR' : 'REGULER'} (${syncRes.updatedCount} item).`;
                                        }
                                    } catch (eSync) {
                                        console.warn("Gagal sinkron harga ulang DO:", eSync);
                                    }

                                    // Sinkronkan juga total_kg & manifest_items ke trip_pengiriman (Audit & Insentif Kru)
                                    let isOngkirEdited = String(editedObj.pakan || '').toLowerCase().includes('ongkir');
                                    if (baru !== lama && editedObj.trip_id && !isOngkirEdited) {
                                        try {
                                            let hdrGet = { 'apikey': SUPA_ANON_KEY, 'Authorization': `Bearer ${SUPA_ANON_KEY}` };
                                            let [resSibTx, resTripRow] = await Promise.all([
                                                fetch(`${SUPA_URL}/rest/v1/transaksi_pakan?trip_id=eq.${encodeURIComponent(editedObj.trip_id)}&select=id,relasi,pakan,qty`, { headers: hdrGet }),
                                                fetch(`${SUPA_URL}/rest/v1/trip_pengiriman?id=eq.${encodeURIComponent(editedObj.trip_id)}&select=id,total_kg,manifest_items`, { headers: hdrGet })
                                            ]);
                                            if (resSibTx.ok && resTripRow.ok) {
                                                let sibTxArr = await resSibTx.json();
                                                let tripArr = await resTripRow.json();
                                                let nonOngkirTx = (Array.isArray(sibTxArr) ? sibTxArr : []).filter(r => !String(r.pakan || '').toLowerCase().includes('ongkir'));
                                                let newTotalKgTrip = nonOngkirTx.reduce((s, r) => s + (parseFloat(r.qty) || 0), 0);

                                                let patchTripBody = { total_kg: newTotalKgTrip };
                                                if (Array.isArray(tripArr) && tripArr[0] && Array.isArray(tripArr[0].manifest_items)) {
                                                    let mCopy = tripArr[0].manifest_items.map(m => ({ ...m }));
                                                    let targetPakanLow = String(editedObj.pakan || '').trim().toLowerCase();
                                                    let targetRelLow = String(editedObj.relasi || '').trim().toLowerCase();
                                                    let matchedManifest = false;
                                                    for (let m of mCopy) {
                                                        if (String(m.pakan || '').trim().toLowerCase() === targetPakanLow &&
                                                            (!m.relasi || String(m.relasi || '').trim().toLowerCase() === targetRelLow)) {
                                                            m.qty = baru;
                                                            matchedManifest = true;
                                                            break;
                                                        }
                                                    }
                                                    if (matchedManifest) patchTripBody.manifest_items = mCopy;
                                                }

                                                let resPatchTrip = await fetch(`${SUPA_URL}/rest/v1/trip_pengiriman?id=eq.${encodeURIComponent(editedObj.trip_id)}`, {
                                                    method: 'PATCH',
                                                    headers: {
                                                        'apikey': SUPA_ANON_KEY,
                                                        'Authorization': `Bearer ${SUPA_ANON_KEY}`,
                                                        'Content-Type': 'application/json',
                                                        'x-pin-karyawan': currentLoggedPin || '1234'
                                                    },
                                                    body: JSON.stringify(patchTripBody)
                                                });
                                                if (resPatchTrip.ok) {
                                                    syncInfoMsg += `\nTonase Audit & Insentif Kru otomatis diperbarui (Total: ${new Intl.NumberFormat('id-ID').format(newTotalKgTrip)} Kg).`;
                                                }
                                            }
                                        } catch (eTripSync) {
                                            console.warn("Gagal sinkron tonase trip_pengiriman:", eTripSync);
                                        }
                                    }
                                }

                                renderListReviewHarian();
                                document.getElementById('modal-edit-transaksi').classList.add('hidden');
                                alert("✅ Koreksi berhasil disimpan ke database!" + syncInfoMsg);
                            } else {
                                alert("Gagal menyimpan koreksi!");
                            }
                        }).catch(e => { alert("Error jaringan: " + e.message); })
                        .finally(() => { btn.innerHTML = "Simpan"; btn.disabled = false; });
                }

                // ==========================================
                // FITUR ADMIN: TAMBAH PAKAN SUSULAN KE DO (REVIEW HARIAN)
                // ==========================================
                function tutupModalTambahPakanReview() {
                    let modal = document.getElementById('modal-tambah-pakan-review');
                    if (modal) modal.classList.add('hidden');
                }
                window.tutupModalTambahPakanReview = tutupModalTambahPakanReview;

                async function bukaModalTambahPakanReview(refTxId) {
                    let rLowAdd = String(currentRole || '').toLowerCase();
                    let bolehTambahPakan = !(rLowAdd.includes('sopir') || rLowAdd.includes('kernek') || rLowAdd.includes('kandang') || rLowAdd === 'admin jurnal');
                    if (!bolehTambahPakan) return alert("Fitur ini hanya untuk Admin & Petugas Gudang/Lapangan.");
                    let refTx = (globalTransaksiHariIni || []).find(x => String(x.id) === String(refTxId));
                    if (!refTx) return alert("Data transaksi referensi tidak ditemukan.");

                    document.getElementById('tambah_pakan_review_ref_id').value = refTx.id;
                    document.getElementById('tambah_pakan_review_qty').value = '';
                    document.getElementById('tambah_pakan_review_catatan').value = '';
                    let tglIndoR = refTx.tanggal ? String(refTx.tanggal).split('-').reverse().join('/') : '-';
                    document.getElementById('tambah-pakan-review-info').innerHTML =
                        `<b>${refTx.relasi}</b> (${refTx.cabang || '-'}) • <span style="font-weight:800;">${refTx.status}</span><br>` +
                        `Tgl: ${tglIndoR}${refTx.armada ? ` · Armada: <b>${refTx.armada}</b>` : ''}`;

                    let sel = document.getElementById('tambah_pakan_review_nama');
                    sel.innerHTML = '<option value="">Memuat daftar pakan...</option>';
                    document.getElementById('modal-tambah-pakan-review').classList.remove('hidden');

                    try {
                        let pakanList = [];
                        if (Array.isArray(window.allMasterPakan) && window.allMasterPakan.length > 0) {
                            pakanList = window.allMasterPakan.map(p => p.jenis_pakan).filter(Boolean);
                        } else {
                            let resP = await fetch(`${SUPA_URL}/rest/v1/master_pakan?select=jenis_pakan&order=jenis_pakan.asc`, {
                                headers: { 'apikey': SUPA_ANON_KEY, 'Authorization': `Bearer ${SUPA_ANON_KEY}` }
                            });
                            if (resP.ok) {
                                let arrP = await resP.json();
                                pakanList = (Array.isArray(arrP) ? arrP : []).map(p => p.jenis_pakan).filter(Boolean);
                            }
                        }
                        let uniqPakan = [...new Set(pakanList)].filter(p => !String(p).toLowerCase().includes('ongkir')).sort();
                        sel.innerHTML = `<option value="">-- Pilih Jenis Pakan --</option>` +
                            uniqPakan.map(p => `<option value="${String(p).replace(/"/g, '&quot;')}">${p}</option>`).join('');
                    } catch (e) {
                        sel.innerHTML = '<option value="">Gagal memuat daftar pakan</option>';
                    }
                }
                window.bukaModalTambahPakanReview = bukaModalTambahPakanReview;

                async function simpanTambahPakanReviewAdmin() {
                    let refId = document.getElementById('tambah_pakan_review_ref_id').value;
                    let refTx = (globalTransaksiHariIni || []).find(x => String(x.id) === String(refId));
                    if (!refTx) return alert("Data referensi tidak ditemukan.");

                    let pakanNama = document.getElementById('tambah_pakan_review_nama').value.trim();
                    let qtyVal = parseFloat(document.getElementById('tambah_pakan_review_qty').value);
                    let catTambahan = document.getElementById('tambah_pakan_review_catatan').value.trim();

                    if (!pakanNama) return alert("Pilih jenis pakan terlebih dahulu!");
                    if (isNaN(qtyVal) || qtyVal <= 0) return alert("Masukkan Qty tambahan lebih dari 0 Kg!");

                    let btn = document.getElementById('btn_simpan_tambah_pakan_review');
                    let origTxt = btn.innerText;
                    btn.disabled = true;
                    btn.innerText = 'Menyimpan...';

                    try {
                        let catatanNew = catTambahan ? `[TAMBAHAN ADMIN: ${catTambahan}]` : `[TAMBAHAN ADMIN]`;
                        let newRowPayload = {
                            tanggal: refTx.tanggal,
                            waktu_input: refTx.waktu_input || new Date().toISOString(),
                            cabang: refTx.cabang,
                            status: refTx.status,
                            relasi: refTx.relasi,
                            pakan: pakanNama,
                            qty: qtyVal,
                            satuan: 'Kg',
                            ekor: refTx.ekor || 0,
                            armada: refTx.armada || null,
                            trip_id: refTx.trip_id || null,
                            po_id: refTx.po_id || null,
                            petugas: activeUser || 'Admin',
                            catatan: catatanNew,
                            hash_str: `ADD_${Date.now()}_${pakanNama.replace(/[^a-zA-Z0-9]/g, '')}`
                        };

                        let hdrWrite = {
                            'apikey': SUPA_ANON_KEY,
                            'Authorization': `Bearer ${SUPA_ANON_KEY}`,
                            'Content-Type': 'application/json',
                            'Prefer': 'return=representation',
                            'x-pin-karyawan': currentLoggedPin || '1234'
                        };

                        let resIns = await fetch(`${SUPA_URL}/rest/v1/transaksi_pakan`, {
                            method: 'POST',
                            headers: hdrWrite,
                            body: JSON.stringify([newRowPayload])
                        });
                        if (!resIns.ok) {
                            let errTxt = await resIns.text();
                            throw new Error("Gagal menambah pakan: " + errTxt);
                        }
                        let insRows = await resIns.json();
                        let insertedObj = (Array.isArray(insRows) && insRows[0]) ? insRows[0] : newRowPayload;
                        let extraMsg = '';

                        // Sinkronkan harga DO (Grosir/Reguler) jika transaksi Keluar
                        if (String(refTx.status || '').toLowerCase() === 'keluar' && typeof sinkronHargaUlangDO === 'function') {
                            try {
                                let sHarga = await sinkronHargaUlangDO(insertedObj);
                                if (sHarga && sHarga.updatedCount > 0) {
                                    extraMsg += `\nHarga DO otomatis disinkronkan (${sHarga.isGrosirTarget ? 'GROSIR' : 'REGULER'}).`;
                                }
                            } catch (eH) { console.warn("Gagal sinkron harga DO:", eH); }
                        }

                        // Sinkronkan total_kg & manifest_items ke trip_pengiriman jika ada trip_id
                        if (refTx.trip_id) {
                            try {
                                let hdrGet = { 'apikey': SUPA_ANON_KEY, 'Authorization': `Bearer ${SUPA_ANON_KEY}` };
                                let [resSib, resTr] = await Promise.all([
                                    fetch(`${SUPA_URL}/rest/v1/transaksi_pakan?trip_id=eq.${encodeURIComponent(refTx.trip_id)}&select=id,pakan,qty`, { headers: hdrGet }),
                                    fetch(`${SUPA_URL}/rest/v1/trip_pengiriman?id=eq.${encodeURIComponent(refTx.trip_id)}&select=id,total_kg,manifest_items`, { headers: hdrGet })
                                ]);
                                if (resSib.ok && resTr.ok) {
                                    let sibArr = await resSib.json();
                                    let trArr = await resTr.json();
                                    let newTotalKg = (Array.isArray(sibArr) ? sibArr : [])
                                        .filter(r => !String(r.pakan || '').toLowerCase().includes('ongkir'))
                                        .reduce((s, r) => s + (parseFloat(r.qty) || 0), 0);

                                    let mArr = (Array.isArray(trArr) && trArr[0] && Array.isArray(trArr[0].manifest_items))
                                        ? trArr[0].manifest_items.map(m => ({ ...m }))
                                        : [];
                                    let existingM = mArr.find(m => String(m.pakan || '').trim().toLowerCase() === pakanNama.toLowerCase() && (!m.relasi || String(m.relasi).trim() === String(refTx.relasi).trim()));
                                    if (existingM) {
                                        existingM.qty = (parseFloat(existingM.qty) || 0) + qtyVal;
                                    } else {
                                        mArr.push({ relasi: refTx.relasi, pakan: pakanNama, qty: qtyVal, cabang: refTx.cabang });
                                    }

                                    let resPTr = await fetch(`${SUPA_URL}/rest/v1/trip_pengiriman?id=eq.${encodeURIComponent(refTx.trip_id)}`, {
                                        method: 'PATCH',
                                        headers: hdrWrite,
                                        body: JSON.stringify({ total_kg: newTotalKg, manifest_items: mArr })
                                    });
                                    if (resPTr.ok) {
                                        extraMsg += `\nAudit & Insentif Kru otomatis diperbarui (Total: ${new Intl.NumberFormat('id-ID').format(newTotalKg)} Kg).`;
                                    }
                                }
                            } catch (eTr) { console.warn("Gagal sinkron tambah pakan ke trip:", eTr); }
                        }

                        tutupModalTambahPakanReview();
                        bukaReviewHarian();
                        alert(`Berhasil menambahkan ${pakanNama} (${qtyVal} Kg) ke DO ${refTx.relasi}!${extraMsg}`);
                    } catch (err) {
                        alert(err.message);
                    } finally {
                        btn.disabled = false;
                        btn.innerText = origTxt;
                    }
                }
                window.simpanTambahPakanReviewAdmin = simpanTambahPakanReviewAdmin;

                // ==========================================
                // FITUR ADMIN: LENGKAPI / EDIT DATA BARANG MASUK
                // ==========================================
                window._lengkapiMasukState = null;

                function ekstrakSupplierDariCatatan(catatanStr) {
                    let m = String(catatanStr || '').match(/\(Supplier:\s*([^)]+)\)/i);
                    return m && m[1] ? m[1].trim() : '';
                }

                function bangunCatatanLengkapiMasuk(catatanLama, opts) {
                    let parsed = parseLinkDokumentasiMasuk(catatanLama || '');
                    let base = String(parsed.cleanText || '')
                        .replace(/\s*\(Supplier:\s*[^)]*\)/gi, '')
                        .replace(/\s{2,}/g, ' ')
                        .trim();

                    let sup = String(opts.supplier || '').trim();
                    if (sup) {
                        base = base ? `${base} (Supplier: ${sup})` : `(Supplier: ${sup})`;
                    }

                    let parts = [];
                    if (base) parts.push(base);
                    if (opts.linkSJ) parts.push(`Link SJ: ${opts.linkSJ}`);
                    if (opts.linkTruk) parts.push(`Link Foto Truk: ${opts.linkTruk}`);
                    return parts.join('\n').trim();
                }

                function ekstrakFolderPaketDariUrl(urlStr) {
                    let m = String(urlStr || '').match(/\/storage\/v1\/object\/public\/berkas_cbl\/(.+)\/[^/]+$/);
                    if (m && m[1] && m[1].startsWith('bukti_masuk/')) {
                        return decodeURIComponent(m[1]);
                    }
                    return '';
                }

                async function hapusFileStorageJikaAman(oldUrl, excludedTxIds) {
                    if (!oldUrl) return false;
                    let m = String(oldUrl).match(/\/storage\/v1\/object\/public\/berkas_cbl\/(.+)$/);
                    if (!m || !m[1]) return false;
                    let relPath = decodeURIComponent(m[1].split('?')[0]);
                    if (!relPath) return false;

                    try {
                        let resCheck = await fetch(`${SUPA_URL}/rest/v1/transaksi_pakan?catatan=ilike.*${encodeURIComponent(relPath)}*&select=id&limit=20`, {
                            headers: { 'apikey': SUPA_ANON_KEY, 'Authorization': `Bearer ${SUPA_ANON_KEY}` }
                        });
                        if (resCheck.ok) {
                            let refs = await resCheck.json();
                            let excludedSet = new Set((excludedTxIds || []).map(x => String(x)));
                            let otherRefs = (Array.isArray(refs) ? refs : []).filter(r => !excludedSet.has(String(r.id)));
                            if (otherRefs.length > 0) {
                                console.log("Skip hapus storage karena masih dipakai transaksi lain:", relPath);
                                return false;
                            }
                        }

                        let resDel = await fetch(`${SUPA_URL}/storage/v1/object/berkas_cbl/${relPath}`, {
                            method: 'DELETE',
                            headers: {
                                'apikey': SUPA_ANON_KEY,
                                'Authorization': `Bearer ${SUPA_ANON_KEY}`
                            }
                        });
                        return resDel.ok;
                    } catch (e) {
                        console.warn("Gagal hapus file lama di storage (non-fatal):", e);
                        return false;
                    }
                }

                function renderPreviewFotoLengkapiMasuk(slot) {
                    let st = window._lengkapiMasukState;
                    if (!st) return;
                    let isSJ = slot === 'sj';
                    let badgeEl = document.getElementById(isSJ ? 'lengkapi_sj_badge' : 'lengkapi_truk_badge');
                    let wrapEl = document.getElementById(isSJ ? 'lengkapi_sj_preview_wrap' : 'lengkapi_truk_preview_wrap');
                    let imgEl = document.getElementById(isSJ ? 'lengkapi_sj_preview_img' : 'lengkapi_truk_preview_img');
                    let btnHapus = document.getElementById(isSJ ? 'btn_lengkapi_hapus_sj' : 'btn_lengkapi_hapus_truk');
                    let btnPutar = document.getElementById(isSJ ? 'btn_lengkapi_putar_sj' : 'btn_lengkapi_putar_truk');
                    let btnCrop = document.getElementById(isSJ ? 'btn_lengkapi_crop_sj' : 'btn_lengkapi_crop_truk');

                    let newDataUrl = isSJ ? st.newSJDataUrl : st.newTrukDataUrl;
                    let oldUrl = isSJ ? st.oldLinkSJ : st.oldLinkTruk;
                    let isRemoved = isSJ ? st.removeSJ : st.removeTruk;

                    if (newDataUrl) {
                        badgeEl.innerText = 'Foto baru siap diunggah';
                        badgeEl.style.background = '#dcfce7';
                        badgeEl.style.color = '#166534';
                        imgEl.src = newDataUrl;
                        wrapEl.classList.remove('hidden');
                        btnHapus.classList.remove('hidden');
                        btnPutar?.classList.remove('hidden');
                        btnCrop?.classList.remove('hidden');
                    } else if (!isRemoved && oldUrl) {
                        badgeEl.innerText = 'Sudah ada';
                        badgeEl.style.background = '#dbeafe';
                        badgeEl.style.color = '#1e40af';
                        imgEl.src = oldUrl;
                        wrapEl.classList.remove('hidden');
                        btnHapus.classList.remove('hidden');
                        btnPutar?.classList.remove('hidden');
                        btnCrop?.classList.remove('hidden');
                    } else {
                        badgeEl.innerText = isRemoved && oldUrl ? 'Akan dihapus' : 'Belum ada';
                        badgeEl.style.background = isRemoved && oldUrl ? '#fee2e2' : '#e2e8f0';
                        badgeEl.style.color = isRemoved && oldUrl ? '#b91c1c' : '#475569';
                        imgEl.src = '';
                        wrapEl.classList.add('hidden');
                        btnHapus.classList.add('hidden');
                        btnPutar?.classList.add('hidden');
                        btnCrop?.classList.add('hidden');
                    }
                }

                async function handleLengkapiMasukFileChange(slot, inputEl) {
                    if (!inputEl || !inputEl.files || !inputEl.files[0]) return;
                    if (!window._lengkapiMasukState) return;
                    let file = inputEl.files[0];
                    let reader = new FileReader();
                    reader.onload = async function (ev) {
                        try {
                            let rawDataUrl = ev.target.result;
                            let compResult = (typeof kompresDataUrlAgarRamping === 'function')
                                ? await kompresDataUrlAgarRamping(rawDataUrl, 380000)
                                : rawDataUrl;
                            let compressed = (compResult && typeof compResult === 'object')
                                ? (compResult.dataUrl || rawDataUrl)
                                : compResult;
                            if (slot === 'sj') {
                                window._lengkapiMasukState.newSJDataUrl = compressed;
                                window._lengkapiMasukState.removeSJ = false;
                            } else {
                                window._lengkapiMasukState.newTrukDataUrl = compressed;
                                window._lengkapiMasukState.removeTruk = false;
                            }
                            renderPreviewFotoLengkapiMasuk(slot);
                        } catch (err) {
                            alert("Gagal memproses gambar: " + err.message);
                        }
                    };
                    reader.readAsDataURL(file);
                    inputEl.value = '';
                }

                function tandaiHapusFotoLengkapiMasuk(slot) {
                    if (!window._lengkapiMasukState) return;
                    if (slot === 'sj') {
                        window._lengkapiMasukState.newSJDataUrl = null;
                        window._lengkapiMasukState.removeSJ = true;
                    } else {
                        window._lengkapiMasukState.newTrukDataUrl = null;
                        window._lengkapiMasukState.removeTruk = true;
                    }
                    renderPreviewFotoLengkapiMasuk(slot);
                }

                async function ambilDataUrlLengkapiMasuk(slot) {
                    let st = window._lengkapiMasukState;
                    if (!st) return null;
                    let isSJ = slot === 'sj';
                    let newUrl = isSJ ? st.newSJDataUrl : st.newTrukDataUrl;
                    if (newUrl) return newUrl;
                    let isRemoved = isSJ ? st.removeSJ : st.removeTruk;
                    let oldUrl = isSJ ? st.oldLinkSJ : st.oldLinkTruk;
                    if (!isRemoved && oldUrl) {
                        let resp = await fetch(oldUrl);
                        if (!resp.ok) throw new Error('Gagal mengunduh foto lama untuk diedit');
                        let blob = await resp.blob();
                        return await new Promise((resolve, reject) => {
                            let fr = new FileReader();
                            fr.onload = () => resolve(fr.result);
                            fr.onerror = () => reject(new Error('Gagal membaca data foto'));
                            fr.readAsDataURL(blob);
                        });
                    }
                    return null;
                }

                async function setHasilEditFotoLengkapiMasuk(slot, rawDataUrl) {
                    if (!window._lengkapiMasukState || !rawDataUrl) return;
                    let compResult = (typeof kompresDataUrlAgarRamping === 'function')
                        ? await kompresDataUrlAgarRamping(rawDataUrl, 380000)
                        : rawDataUrl;
                    let compressed = (compResult && typeof compResult === 'object')
                        ? (compResult.dataUrl || rawDataUrl)
                        : compResult;
                    if (slot === 'sj') {
                        window._lengkapiMasukState.newSJDataUrl = compressed;
                        window._lengkapiMasukState.removeSJ = false;
                    } else {
                        window._lengkapiMasukState.newTrukDataUrl = compressed;
                        window._lengkapiMasukState.removeTruk = false;
                    }
                    renderPreviewFotoLengkapiMasuk(slot);
                }

                async function putarFotoLengkapiMasuk(slot, degrees = 90) {
                    if (typeof CBLDocScanner === 'undefined') return alert('Modul scanner belum siap.');
                    try {
                        let srcDataUrl = await ambilDataUrlLengkapiMasuk(slot);
                        if (!srcDataUrl) return alert('Belum ada foto untuk diputar.');
                        let rotated = await CBLDocScanner.rotateImage(srcDataUrl, degrees);
                        if (rotated && rotated.dataUrl) {
                            await setHasilEditFotoLengkapiMasuk(slot, rotated.dataUrl);
                        }
                    } catch (err) {
                        alert('Gagal memutar foto: ' + err.message);
                    }
                }
                window.putarFotoLengkapiMasuk = putarFotoLengkapiMasuk;

                async function cropFotoLengkapiMasuk(slot) {
                    if (typeof CBLDocScanner === 'undefined') return alert('Modul scanner belum siap.');
                    try {
                        let srcDataUrl = await ambilDataUrlLengkapiMasuk(slot);
                        if (!srcDataUrl) return alert('Belum ada foto untuk di-crop.');
                        let targetType = (slot === 'sj') ? 'SJ' : 'TRUK';
                        CBLDocScanner.bukaModalCropManual(targetType, async function (res) {
                            if (res && res.scannedDataUrl) {
                                await setHasilEditFotoLengkapiMasuk(slot, res.scannedDataUrl);
                            }
                        }, { customDataUrl: srcDataUrl, skipMagicFilter: true });
                    } catch (err) {
                        alert('Gagal membuka crop foto: ' + err.message);
                    }
                }
                window.cropFotoLengkapiMasuk = cropFotoLengkapiMasuk;

                function onLengkapiMasukPOChange() {
                    let st = window._lengkapiMasukState;
                    if (!st) return;
                    let selVal = document.getElementById('lengkapi_masuk_po_id').value;
                    let supInput = document.getElementById('lengkapi_masuk_supplier');
                    if (selVal && supInput && !supInput.value.trim()) {
                        let poObj = (st.poList || []).find(p => String(p.id) === String(selVal));
                        if (poObj && poObj.supplier) {
                            supInput.value = poObj.supplier;
                        }
                    }
                }

                function tutupModalLengkapiMasukAdmin() {
                    let modal = document.getElementById('modal-lengkapi-masuk-admin');
                    if (modal) modal.classList.add('hidden');
                    window._lengkapiMasukState = null;
                }

                async function bukaModalLengkapiMasukAdmin(txId) {
                    if (currentRole !== 'admin') return alert("Fitur ini hanya tersedia untuk Admin Pusat.");
                    if (!navigator.onLine) return alert("Wajib online untuk melengkapi data Barang Masuk.");
                    if (!txId) return;

                    let modal = document.getElementById('modal-lengkapi-masuk-admin');
                    let subEl = document.getElementById('lengkapi-masuk-subtitle');
                    let sumEl = document.getElementById('lengkapi-masuk-items-summary');
                    let sibWrap = document.getElementById('lengkapi-masuk-siblings-wrap');
                    let poSelect = document.getElementById('lengkapi_masuk_po_id');

                    subEl.innerText = 'Menarik data transaksi & daftar PO...';
                    sumEl.innerHTML = 'Memuat detail...';
                    sibWrap.classList.add('hidden');
                    poSelect.innerHTML = '<option value="">Memuat daftar PO...</option>';
                    modal.classList.remove('hidden');

                    try {
                        let headers = { 'apikey': SUPA_ANON_KEY, 'Authorization': `Bearer ${SUPA_ANON_KEY}` };
                        let resTx = await fetch(`${SUPA_URL}/rest/v1/transaksi_pakan?id=eq.${encodeURIComponent(txId)}&select=*`, { headers });
                        if (!resTx.ok) throw new Error("Gagal mengambil transaksi.");
                        let txRows = await resTx.json();
                        if (!txRows || txRows.length === 0) throw new Error("Data transaksi tidak ditemukan.");
                        let primaryRow = txRows[0];

                        // Cari item sibling dalam kedatangan yang sama
                        let resSameDay = await fetch(`${SUPA_URL}/rest/v1/transaksi_pakan?status=eq.Masuk&tanggal=eq.${encodeURIComponent(primaryRow.tanggal)}&cabang=eq.${encodeURIComponent(primaryRow.cabang || '')}&relasi=eq.${encodeURIComponent(primaryRow.relasi || '')}&select=*&order=waktu_input.asc`, { headers });
                        let sameDayRows = resSameDay.ok ? await resSameDay.json() : [primaryRow];

                        let primaryHashPrefix = '';
                        if (primaryRow.hash_str && String(primaryRow.hash_str).includes('_')) {
                            let partsH = String(primaryRow.hash_str).split('_');
                            partsH.pop();
                            primaryHashPrefix = partsH.join('_');
                        }
                        let primaryTs = new Date(primaryRow.waktu_input || primaryRow.tanggal).getTime();

                        let siblingRows = (Array.isArray(sameDayRows) ? sameDayRows : [primaryRow]).filter(r => {
                            if (String(r.id) === String(primaryRow.id)) return true;
                            if (primaryHashPrefix && r.hash_str && String(r.hash_str).startsWith(primaryHashPrefix + '_')) return true;
                            let rTs = new Date(r.waktu_input || r.tanggal).getTime();
                            return Math.abs(rTs - primaryTs) <= 120000;
                        });
                        if (siblingRows.length === 0) siblingRows = [primaryRow];

                        // Tarik PO yang MENUNGGU + PO yang sudah tertaut (jika ada)
                        let resPO = await fetch(`${SUPA_URL}/rest/v1/data_po?status=eq.MENUNGGU&order=tanggal_pesan.desc&limit=60`, { headers });
                        let poList = resPO.ok ? await resPO.json() : [];
                        if (!Array.isArray(poList)) poList = [];

                        let currentPoId = primaryRow.po_id || siblingRows.map(r => r.po_id).find(Boolean) || null;
                        if (currentPoId && !poList.some(p => String(p.id) === String(currentPoId))) {
                            let resCurPO = await fetch(`${SUPA_URL}/rest/v1/data_po?id=eq.${encodeURIComponent(currentPoId)}&select=*`, { headers });
                            if (resCurPO.ok) {
                                let curPOArr = await resCurPO.json();
                                if (curPOArr && curPOArr[0]) poList.unshift(curPOArr[0]);
                            }
                        }

                        // Gabungkan info eksisting dari primaryRow / siblingRows
                        let parsedPrimary = parseLinkDokumentasiMasuk(primaryRow.catatan || '');
                        let existingLinkSJ = parsedPrimary.linkSJ || siblingRows.map(r => parseLinkDokumentasiMasuk(r.catatan || '').linkSJ).find(Boolean) || '';
                        let existingLinkTruk = parsedPrimary.linkTruk || siblingRows.map(r => parseLinkDokumentasiMasuk(r.catatan || '').linkTruk).find(Boolean) || '';
                        let existingSupplier = ekstrakSupplierDariCatatan(primaryRow.catatan || '') || siblingRows.map(r => ekstrakSupplierDariCatatan(r.catatan || '')).find(Boolean) || '';
                        let existingNopol = String(primaryRow.armada || siblingRows.map(r => r.armada).find(Boolean) || '').trim().toUpperCase();

                        window._lengkapiMasukState = {
                            primaryRow,
                            siblingRows,
                            poList,
                            oldPoId: currentPoId,
                            oldLinkSJ: existingLinkSJ,
                            oldLinkTruk: existingLinkTruk,
                            newSJDataUrl: null,
                            newTrukDataUrl: null,
                            removeSJ: false,
                            removeTruk: false
                        };

                        let tglIndo = primaryRow.tanggal ? primaryRow.tanggal.split('-').reverse().join('/') : '-';
                        subEl.innerText = `${tglIndo} · ${primaryRow.cabang || '-'} · ${primaryRow.relasi || '-'}`;

                        let nf = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 });
                        let totalKg = siblingRows.reduce((acc, r) => acc + (parseFloat(r.qty) || 0), 0);
                        let itemLines = siblingRows.map(r => `<li><b>${r.pakan}</b>: ${nf.format(parseFloat(r.qty) || 0)} ${r.satuan || 'Kg'}</li>`).join('');
                        sumEl.innerHTML = `<div style="font-weight:800; margin-bottom:4px;">Item Pakan Kedatangan Ini (Total ${nf.format(totalKg)} Kg):</div><ul style="margin:0; padding-left:16px; line-height:1.5;">${itemLines}</ul>`;

                        if (siblingRows.length > 1) {
                            sibWrap.classList.remove('hidden');
                            document.getElementById('lengkapi_masuk_apply_siblings').checked = true;
                            document.getElementById('lengkapi-masuk-siblings-label').innerText = `Terapkan ke semua item pakan dalam kedatangan ini (${siblingRows.length} item)`;
                        } else {
                            sibWrap.classList.add('hidden');
                        }

                        document.getElementById('lengkapi_masuk_supplier').value = existingSupplier;
                        document.getElementById('lengkapi_masuk_nopol').value = existingNopol;
                        document.getElementById('lengkapi_masuk_hapus_lama').checked = true;

                        let poOptionsHtml = `<option value="">-- Tanpa PO --</option>`;
                        poList.forEach(po => {
                            let itemsTxt = (Array.isArray(po.items) ? po.items : []).map(it => `${it.alias || it.nama_asli || ''} ${it.qty || ''}`).join(', ');
                            let tglPo = po.tanggal_pesan ? String(po.tanggal_pesan).split('T')[0].split('-').reverse().join('/') : '';
                            let statusTag = po.status === 'SELESAI' ? '[TERTAUT / SELESAI]' : '[MENUNGGU]';
                            let selectedAttr = (currentPoId && String(po.id) === String(currentPoId)) ? 'selected' : '';
                            poOptionsHtml += `<option value="${po.id}" ${selectedAttr}>${statusTag} ${po.kode_po || 'PO-' + po.id} · ${po.supplier || '-'} (${tglPo}) ${itemsTxt ? '- ' + itemsTxt.slice(0, 45) : ''}</option>`;
                        });
                        poSelect.innerHTML = poOptionsHtml;

                        renderPreviewFotoLengkapiMasuk('sj');
                        renderPreviewFotoLengkapiMasuk('truk');
                    } catch (e) {
                        console.error("Gagal buka modal lengkapi masuk:", e);
                        alert("Gagal memuat detail Barang Masuk: " + e.message);
                        tutupModalLengkapiMasukAdmin();
                    }
                }
                window.bukaModalLengkapiMasukAdmin = bukaModalLengkapiMasukAdmin;

                async function simpanLengkapiMasukAdmin() {
                    let st = window._lengkapiMasukState;
                    if (!st || !st.primaryRow) return;

                    let btn = document.getElementById('btn_simpan_lengkapi_masuk');
                    let origHtml = btn.innerHTML;
                    btn.disabled = true;
                    btn.innerHTML = `<span class="material-symbols-outlined icon-spin" style="font-size:17px;">sync</span> Menyimpan...`;

                    try {
                        let applySiblings = st.siblingRows.length > 1 && document.getElementById('lengkapi_masuk_apply_siblings').checked;
                        let targetRows = applySiblings ? st.siblingRows : [st.primaryRow];

                        let supplierVal = document.getElementById('lengkapi_masuk_supplier').value.trim();
                        let nopolVal = document.getElementById('lengkapi_masuk_nopol').value.trim().toUpperCase();
                        let poSelectVal = document.getElementById('lengkapi_masuk_po_id').value;
                        let newPoId = poSelectVal ? (isNaN(Number(poSelectVal)) ? poSelectVal : Number(poSelectVal)) : null;
                        let hapusLama = document.getElementById('lengkapi_masuk_hapus_lama').checked;

                        // Tentukan folder penyimpanan paket foto
                        let targetFolder = ekstrakFolderPaketDariUrl(st.oldLinkSJ) || ekstrakFolderPaketDariUrl(st.oldLinkTruk);
                        if (!targetFolder) {
                            let tglParts = String(st.primaryRow.tanggal || new Date().toISOString().split('T')[0]).split('-');
                            let yyyy = tglParts[0] || new Date().getFullYear();
                            let mm = tglParts[1] || '01';
                            let dd = tglParts[2] || '01';
                            let cleanCab = String(st.primaryRow.cabang || 'GUDANG').replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 12);
                            let cleanPkn = String(st.primaryRow.pakan || 'PAKAN').replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 16);
                            let cleanNpl = String(nopolVal || 'TANPANOPOL').replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 12);
                            let hhmm = new Date().toTimeString().slice(0, 5).replace(':', '');
                            targetFolder = `bukti_masuk/${yyyy}-${mm}/${dd}_${cleanCab}_${cleanPkn}_${cleanNpl}_${hhmm}`;
                        }

                        // Upload foto baru jika dipilih (penamaan spesifik & mudah dicari)
                        let finalLinkSJ = st.removeSJ ? '' : (st.oldLinkSJ || '');
                        let finalLinkTruk = st.removeTruk ? '' : (st.oldLinkTruk || '');
                        let tglPartsF = String(st.primaryRow.tanggal || new Date().toISOString().split('T')[0]).split('-');
                        let tglIndoFile = `${tglPartsF[2] || '01'}-${tglPartsF[1] || '01'}-${tglPartsF[0] || new Date().getFullYear()}`;
                        let cabF = String(st.primaryRow.cabang || 'PM').replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 10);
                        let pknF = String(st.primaryRow.pakan || 'PAKAN').replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 14);
                        let nplF = String(nopolVal || 'NOPOL').replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 12);
                        let shortTs = String(Date.now()).slice(-4);

                        if (st.newSJDataUrl) {
                            let base64SJ = st.newSJDataUrl.split(',')[1];
                            finalLinkSJ = await uploadGambarKeSupabase(base64SJ, 'image/jpeg', targetFolder, `SJ_${tglIndoFile}_${cabF}_${pknF}_${nplF}_${shortTs}.jpg`);
                        }
                        if (st.newTrukDataUrl) {
                            let base64Truk = st.newTrukDataUrl.split(',')[1];
                            finalLinkTruk = await uploadGambarKeSupabase(base64Truk, 'image/jpeg', targetFolder, `TRUK_${tglIndoFile}_${cabF}_${pknF}_${nplF}_${shortTs}.jpg`);
                        }

                        // Patch semua target rows di transaksi_pakan
                        let updatedIds = [];
                        let updatedMap = new Map();
                        for (let row of targetRows) {
                            let catatanBaru = bangunCatatanLengkapiMasuk(row.catatan || '', {
                                supplier: supplierVal,
                                linkSJ: finalLinkSJ,
                                linkTruk: finalLinkTruk
                            });

                            let patchBody = {
                                armada: nopolVal || null,
                                po_id: newPoId,
                                catatan: catatanBaru
                            };

                            let resPatch = await fetch(`${SUPA_URL}/rest/v1/transaksi_pakan?id=eq.${encodeURIComponent(row.id)}`, {
                                method: 'PATCH',
                                headers: {
                                    'apikey': SUPA_ANON_KEY,
                                    'Authorization': `Bearer ${SUPA_ANON_KEY}`,
                                    'Content-Type': 'application/json',
                                    'Prefer': 'return=representation',
                                    'x-pin-karyawan': currentLoggedPin || '1234'
                                },
                                body: JSON.stringify(patchBody)
                            });

                            if (!resPatch.ok) {
                                let errTxt = await resPatch.text();
                                throw new Error(`Gagal update baris #${row.id}: ${errTxt}`);
                            }
                            let resRows = await resPatch.json();
                            if (Array.isArray(resRows) && resRows.length > 0) {
                                updatedIds.push(row.id);
                                updatedMap.set(String(row.id), resRows[0]);
                            }
                        }

                        if (updatedIds.length === 0) {
                            throw new Error("Update ditolak database (pastikan login sebagai Admin dengan PIN valid).");
                        }

                        // Hapus file lama di Storage secara aman jika diganti / dihapus
                        let storageCleanedCount = 0;
                        if (hapusLama) {
                            if (st.oldLinkSJ && finalLinkSJ !== st.oldLinkSJ) {
                                if (await hapusFileStorageJikaAman(st.oldLinkSJ, updatedIds)) storageCleanedCount++;
                            }
                            if (st.oldLinkTruk && finalLinkTruk !== st.oldLinkTruk) {
                                if (await hapusFileStorageJikaAman(st.oldLinkTruk, updatedIds)) storageCleanedCount++;
                            }
                        }

                        // Sinkronisasi Buku PO (data_po)
                        if (newPoId && typeof cekUpdateStatusPOLinked === 'function') {
                            let itemsMap = {};
                            targetRows.forEach(r => {
                                let pName = String(r.pakan || '').trim();
                                if (pName) itemsMap[pName] = (itemsMap[pName] || 0) + (parseFloat(r.qty) || 0);
                            });
                            await cekUpdateStatusPOLinked([{
                                status: 'Masuk',
                                po_id: newPoId,
                                tanggal: st.primaryRow.tanggal,
                                items: itemsMap
                            }]);
                        }

                        // Jika sebelumnya tertaut ke PO lama dan sekarang dilepas/diganti, cek apakah PO lama masih punya transaksi lain
                        if (st.oldPoId && String(st.oldPoId) !== String(newPoId || '')) {
                            try {
                                let resRefPO = await fetch(`${SUPA_URL}/rest/v1/transaksi_pakan?po_id=eq.${encodeURIComponent(st.oldPoId)}&select=id&limit=1`, {
                                    headers: { 'apikey': SUPA_ANON_KEY, 'Authorization': `Bearer ${SUPA_ANON_KEY}` }
                                });
                                let refPO = resRefPO.ok ? await resRefPO.json() : [];
                                if (Array.isArray(refPO) && refPO.length === 0) {
                                    await fetch(`${SUPA_URL}/rest/v1/data_po?id=eq.${encodeURIComponent(st.oldPoId)}`, {
                                        method: 'PATCH',
                                        headers: {
                                            'apikey': SUPA_ANON_KEY,
                                            'Authorization': `Bearer ${SUPA_ANON_KEY}`,
                                            'Content-Type': 'application/json'
                                        },
                                        body: JSON.stringify({ status: 'MENUNGGU', tanggal_selesai: null })
                                    });
                                }
                            } catch (ePo) {
                                console.warn("Gagal reset PO lama:", ePo);
                            }
                        }

                        // Sinkronkan state lokal Review Harian & Rekap
                        if (Array.isArray(globalTransaksiHariIni) && globalTransaksiHariIni.length > 0) {
                            globalTransaksiHariIni.forEach(t => {
                                let u = updatedMap.get(String(t.id));
                                if (u) {
                                    t.armada = u.armada;
                                    t.po_id = u.po_id;
                                    t.catatan = u.catatan;
                                }
                            });
                            let modalReview = document.getElementById('modal-review-harian');
                            if (modalReview && !modalReview.classList.contains('hidden')) {
                                renderListReviewHarian();
                            }
                        }

                        if (Array.isArray(rawMasterGlobal) && rawMasterGlobal.length > 0) {
                            rawMasterGlobal.forEach(r => {
                                let u = updatedMap.get(String(r.id));
                                if (u) {
                                    r.armada = u.armada || '';
                                    r.po_id = u.po_id || null;
                                    r.catatan = u.catatan || '';
                                }
                            });
                            // Hapus cache localStorage rekap bulan terkait agar refresh berikutnya segar
                            if (st.primaryRow.tanggal) {
                                let [yy, mm] = String(st.primaryRow.tanggal).split('-');
                                if (yy && mm) localStorage.removeItem(`rekap_cbl_${yy}_${parseInt(mm, 10)}`);
                            }
                            let selectedCal = document.querySelector('.cal-day.selected');
                            let selectedDateStr = selectedCal ? selectedCal.id.replace('cal-', '') : '';
                            terapkanFilter();
                            if (selectedDateStr && globalDataBulan[selectedDateStr]) {
                                klikTanggalMaster(selectedDateStr);
                            }
                        }

                        let infoMsg = `Data Barang Masuk berhasil diperbarui (${updatedIds.length} item).`;
                        if (newPoId) infoMsg += `\nBuku PO otomatis disinkronkan.`;
                        if (storageCleanedCount > 0) infoMsg += `\n${storageCleanedCount} file foto lama dibersihkan dari Storage.`;

                        tutupModalLengkapiMasukAdmin();
                        alert(infoMsg);
                    } catch (e) {
                        console.error("Gagal simpan lengkapi masuk:", e);
                        alert("Gagal menyimpan perubahan: " + e.message);
                    } finally {
                        btn.disabled = false;
                        btn.innerHTML = origHtml;
                    }
                }
                window.simpanLengkapiMasukAdmin = simpanLengkapiMasukAdmin;

                function getKategoriReview(row) {
                    let namaRelasi = String(row.relasi || "").toLowerCase().trim();
                    let catatanLengkap = String(row.catatan || "").toLowerCase();
                    let cabangLower = String(row.cabang || "").toLowerCase();
                    let kelompokSapi = ['bx', 'domba', 'rd', 'rl', 'darbun', 'laktasi', 'kapalang', 'dewasa', 'jantan', 'pedet', 'kerbau', 'bunting', 'kambing'];

                    let relMatchObj = (Array.isArray(globalRelasi) ? globalRelasi : []).find(r => (r.nama || '').toLowerCase() === namaRelasi);
                    let isRelKonsumen = relMatchObj && relMatchObj.kategori && (
                        relMatchObj.kategori.toLowerCase() === 'konsumen' || 
                        relMatchObj.kategori.toLowerCase() === 'peternak' || 
                        relMatchObj.kategori.toLowerCase() === 'mitra'
                    );

                    if (String(row.status).toLowerCase().includes("masuk")) {
                        if (catatanLengkap.includes("gudang") || namaRelasi.includes("mutasi")) return "Mutasi Masuk";
                        return "Barang Masuk";
                    } else {
                        if (!isRelKonsumen && (namaRelasi === "rd" || namaRelasi === "rl" || namaRelasi === "darbun" || namaRelasi === "laktasi" || namaRelasi.includes("giling"))) return "Gilingan Pakan";
                        if (!isRelKonsumen && (cabangLower.includes('kandang') || namaRelasi === "kandang" || namaRelasi === "kandang pm" || namaRelasi === "cibulakan" || kelompokSapi.includes(namaRelasi))) return "Pemakaian Kandang";
                        if (!isRelKonsumen && (namaRelasi.includes("rph") || namaRelasi.includes("spn") || namaRelasi.includes("pembibitan") || namaRelasi.includes("mutasi"))) return "Mutasi Keluar";
                        return "Penjualan Pakan";
                    }
                }

                function renderListReviewHarian() {
                    let container = document.getElementById('review-list');
                    if (globalTransaksiHariIni.length === 0) {
                        container.innerHTML = '<div style="text-align:center; color:#888; font-size:12px; padding:20px;">Belum ada transaksi hari ini di gudang ini.</div>';
                        return;
                    }

                    let html = '';
                    // Format angka dengan maksimal 2 angka di belakang koma (untuk rata-rata)
                    let nf = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 });

                    let grouped = {}; let sumKategori = {};
                    let itemsNormal = []; let itemsOngkir = [];

                    globalTransaksiHariIni.forEach(t => {
                        let isOngkir = String(t.pakan).toLowerCase().includes('ongkir');
                        if (isOngkir) itemsOngkir.push(t); else itemsNormal.push(t);

                        let kategori = getKategoriReview(t);
                        let safeSatuan = isOngkir ? 'Rit' : (t.satuan || 'Kg');
                        if (safeSatuan === 'Kg') {
                            if (!sumKategori[kategori]) sumKategori[kategori] = 0;
                            sumKategori[kategori] += (parseFloat(t.qty) || 0);
                        }
                    });

                    itemsNormal.forEach(t => {
                        let wkt = new Date(t.waktu_input || t.tanggal).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
                        let kategori = getKategoriReview(t);
                        let key = `${kategori}_${t.cabang}_${t.relasi}_${t.status}_${wkt}`;

                        if (!grouped[key]) {
                            grouped[key] = { kategori: kategori, cabang: t.cabang, relasi: t.relasi, status: t.status, waktu_awal: wkt, items: [] };
                        }
                        grouped[key].items.push(t);
                    });

                    itemsOngkir.forEach(t => {
                        let kategori = getKategoriReview(t);
                        let prefixKey = `${kategori}_${t.cabang}_${t.relasi}_${t.status}`;

                        let matchingKeys = Object.keys(grouped).filter(k => k.startsWith(prefixKey));
                        if (matchingKeys.length > 0) {
                            let targetKey = matchingKeys[matchingKeys.length - 1];
                            grouped[targetKey].items.push(t);
                        } else {
                            let wkt = new Date(t.waktu_input || t.tanggal).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
                            let newKey = `${prefixKey}_${wkt}`;
                            grouped[newKey] = { kategori: kategori, cabang: t.cabang, relasi: t.relasi, status: t.status, waktu_awal: wkt, items: [t] };
                        }
                    });

                    for (let k in grouped) {
                        grouped[k].items.sort((a, b) => {
                            let isOngkirA = String(a.pakan).toLowerCase().includes('ongkir');
                            let isOngkirB = String(b.pakan).toLowerCase().includes('ongkir');
                            if (isOngkirA && !isOngkirB) return 1;
                            if (!isOngkirA && isOngkirB) return -1;
                            return 0;
                        });
                    }

                    let kategoriAktif = "";
                    let sortedKeys = Object.keys(grouped).sort((a, b) => {
                        let getRnk = (k) => k.includes("Penjualan") ? 1 : k.includes("Mutasi") ? 2 : k.includes("Masuk") ? 3 : k.includes("Pemakaian") ? 4 : k.includes("Gilingan") ? 5 : 99;
                        let rankA = getRnk(grouped[a].kategori);
                        let rankB = getRnk(grouped[b].kategori);
                        if (rankA !== rankB) return rankA - rankB;

                        let waktuA = grouped[a].waktu_awal || "23:59";
                        let waktuB = grouped[b].waktu_awal || "23:59";
                        return waktuA.localeCompare(waktuB);
                    });

                    sortedKeys.forEach(key => {
                        let g = grouped[key];

                        if (g.kategori !== kategoriAktif) {
                            let colorKat = g.kategori.includes('Masuk') ? '#2e7d32' : (g.kategori.includes('Penjualan') ? '#1565c0' : (g.kategori.includes('Pemakaian') ? '#9C27B0' : '#e65100'));
                            let emoteKat = g.kategori.includes('Penjualan') ? '🛒' : (g.kategori.includes('Pemakaian') ? '🐮' : (g.kategori.includes('Giling') ? '⚙️' : '🏭'));
                            let totKgKat = sumKategori[g.kategori] || 0;

                            html += `<div style="font-weight:bold; font-size:13px; color:${colorKat}; margin:15px 0 5px 0; border-bottom:2px solid ${colorKat}; padding-bottom:5px; display:flex; justify-content:space-between;">
                <span>${emoteKat} ${g.kategori.toUpperCase()}</span>
                <span>TOTAL: ${nf.format(totKgKat)} Kg</span>
            </div>`;
                            kategoriAktif = g.kategori;
                        }

                        let stStyle = g.status === 'Masuk' ? 'color:#2e7d32; background:#e8f5e9;' : 'color:#c62828; background:#ffebee;';

                        let subt = 0;
                        // Ambil data jumlah ekor dari item pertama di transaksi ini
                        let jmlEkor = parseFloat(g.items[0].ekor) || 0;
                        let nopolMasukGrup = (g.status === 'Masuk')
                            ? (g.items.map(it => String(it.armada || '').trim()).find(Boolean) || '')
                            : '';

                        let itemHtml = g.items.map(it => {
                            let isKoreksi = it.catatan && it.catatan.includes('[DIKOREKSI');
                            let bgItem = isKoreksi ? 'background:#fff8e1;' : '';

                            let catatanEksplisit = "";
                            if (it.catatan) {
                                let parsedDoc = parseLinkDokumentasiMasuk(it.catatan);
                                if (parsedDoc.linkSJ || parsedDoc.linkTruk) {
                                    let jmlFoto = (parsedDoc.linkSJ ? 1 : 0) + (parsedDoc.linkTruk ? 1 : 0);
                                    let labelBtnFoto = (parsedDoc.linkSJ && parsedDoc.linkTruk)
                                        ? 'Lihat Paket Foto (2 Foto)'
                                        : (parsedDoc.linkSJ ? 'Lihat Surat Jalan' : 'Lihat Foto Truk');
                                    let safeTitle = String(g.relasi || 'Dokumentasi').replace(/'/g, "\\'");
                                    let safeSub = `${g.cabang || ''}${nopolMasukGrup ? ' · NOPOL ' + nopolMasukGrup : ''}`.replace(/'/g, "\\'");
                                    let safeSJ = String(parsedDoc.linkSJ || '').replace(/'/g, "\\'");
                                    let safeTruk = String(parsedDoc.linkTruk || '').replace(/'/g, "\\'");
                                    catatanEksplisit = `${parsedDoc.cleanText ? `<div style="font-size:9px; color:#888; margin-top:2px;">Catatan: ${parsedDoc.cleanText}</div>` : ''}
                                        <div style="margin-top:4px;">
                                            <button type="button" onclick="bukaModalGaleriPaketMasuk({ title: '${safeTitle}', subtitle: '${safeSub}', linkSJ: '${safeSJ}', linkTruk: '${safeTruk}' })"
                                                style="background:#eff6ff; color:#1d4ed8; border:1px solid #bfdbfe; border-radius:6px; padding:3px 7px; font-size:9.5px; font-weight:800; cursor:pointer; display:inline-flex; align-items:center; gap:3px;">
                                                <span class="material-symbols-outlined" style="font-size:13px;">photo_library</span> ${labelBtnFoto}
                                            </button>
                                        </div>`;
                                } else {
                                    let warnaKet = isKoreksi ? '#e65100' : '#888';
                                    catatanEksplisit = `<div style="font-size:9px; color:${warnaKet}; ${isKoreksi ? 'font-style:italic;' : ''} margin-top:2px;">Catatan: ${it.catatan}</div>`;
                                }
                            }

                            let safeSatuan = String(it.pakan).toLowerCase().includes('ongkir') ? 'Rit' : (it.satuan || 'Kg');
                            if (safeSatuan === 'Kg') subt += it.qty;

                            return `
            <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:1px solid #eee; padding:8px 5px; ${bgItem}">
                <div style="flex:1;">
                    <div style="font-size:12px; color:#555; font-weight:bold;">${it.pakan}</div>
                    ${catatanEksplisit}
                </div>
                <div style="display:flex; align-items:center; gap:10px;">
                    <strong style="color:#8AA624; font-size:12px;">${nf.format(it.qty)} ${safeSatuan}</strong>
                    <button class="btn-edit-qty-review" onclick="bukaModalEditTrx(${it.id})" style="background:#fff; border:1px solid #8AA624; color:#1a5c40; border-radius:4px; padding:4px 8px; font-size:10px; font-weight:bold; cursor:pointer;">
                        <span class="material-symbols-outlined" style="font-size:12px; vertical-align:middle;">edit</span> Edit
                    </button>
                </div>
            </div>`;
                        }).join('');

                        // 🔥 Kalkulasi Rata-rata Konsumsi
                        let infoAvgUI = "";
                        if (subt > 0 && jmlEkor > 0) {
                            let avgKonsumsi = subt / jmlEkor;
                            infoAvgUI = `<span style="font-size:10px; color:#1a5c40; font-weight:bold; background:#e8f0d8; padding:2px 6px; border-radius:4px; margin-left:5px;">(Avg: ${nf.format(avgKonsumsi)} Kg/ekor)</span>`;
                        }

                        let nopolBadgeHtml = nopolMasukGrup
                            ? `<span style="display:inline-flex; align-items:center; gap:3px; background:#eff6ff; color:#1e40af; border:1px solid #bfdbfe; font-size:9.5px; font-weight:800; padding:1px 6px; border-radius:5px; margin-left:5px;"><span class="material-symbols-outlined" style="font-size:12px;">local_shipping</span>${nopolMasukGrup}</span>`
                            : '';

                        let rLowRev = String(currentRole || '').toLowerCase();
                        let isAdmRev = (rLowRev === 'admin');
                        let bolehTambahRev = !(rLowRev.includes('sopir') || rLowRev.includes('kernek') || rLowRev.includes('kandang') || rLowRev === 'admin jurnal');
                        let firstNonOngkirId = (g.items.find(it => !String(it.pakan || '').toLowerCase().includes('ongkir')) || g.items[0] || {}).id;
                        let btnTambahPakanReview = (bolehTambahRev && firstNonOngkirId)
                            ? `<button type="button" class="btn-tambah-pakan-review" onclick="bukaModalTambahPakanReview(${firstNonOngkirId})" style="background:#eff6ff; color:#1d4ed8; border:1px solid #bfdbfe; border-radius:6px; padding:3px 7px; font-size:10.5px; font-weight:700; cursor:pointer; display:inline-flex; align-items:center; gap:3px;"><span class="material-symbols-outlined" style="font-size:13px;">add</span> Pakan</button>`
                            : '';
                        let btnLengkapiReview = (g.status === 'Masuk' && isAdmRev && g.items[0] && g.items[0].id)
                            ? `<button type="button" onclick="bukaModalLengkapiMasukAdmin(${g.items[0].id})" style="background:#f0fdf4; color:#15803d; border:1px solid #86efac; border-radius:6px; padding:3px 8px; font-size:10.5px; font-weight:700; cursor:pointer; display:inline-flex; align-items:center; gap:4px;"><span class="material-symbols-outlined" style="font-size:13px;">fact_check</span> Lengkapi Data</button>`
                            : '';

                        html += `
        <div style="background:#fff; border:1px solid #DBE4C9; border-radius:8px; padding:10px; margin-bottom:10px; box-shadow:0 2px 4px rgba(0,0,0,0.02);">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:5px; border-bottom:2px solid #f4f7f0; padding-bottom:8px; gap:6px; flex-wrap:wrap;">
                <div style="display:flex; align-items:center; flex-wrap:wrap; gap:3px;">
                    <span style="font-size:10px; font-weight:bold; padding:2px 6px; border-radius:4px; ${stStyle}">${g.status}</span>
                    <strong style="font-size:14px; color:#333; margin-left:4px;">${g.relasi} <span style="font-size:10px; color:#888;">(${g.cabang})</span></strong>
                    ${nopolBadgeHtml}
                </div>
                <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                    ${btnTambahPakanReview}
                    ${btnLengkapiReview}
                    <div style="font-size:11px; color:#888; font-weight:bold;">${g.waktu_awal}</div>
                </div>
            </div>
            <div>${itemHtml}</div>
            ${subt > 0 ? `<div style="margin-top:8px; border-top:1px dashed #eee; padding-top:8px; font-weight:bold; font-size:12px; color:#333;">Total: ${nf.format(subt)} Kg ${infoAvgUI}</div>` : ''}
        </div>`;
                    });

                    container.innerHTML = html;
                }

                function generateWALaporanHarian() {
                    if (globalTransaksiHariIni.length === 0) return alert("Tidak ada data untuk direkap!");

                    let baseCabang = document.querySelector('input[name="lokasi_utama"]:checked').value;

                    let dObj = new Date();
                    let tglForm = document.getElementById('tanggal').value;
                    if (tglForm) dObj = new Date(tglForm);
                    let tglIndo = ("0" + dObj.getDate()).slice(-2) + "/" + ("0" + (dObj.getMonth() + 1)).slice(-2) + "/" + dObj.getFullYear();

                    let txt = `*REKAP LAPORAN SEMUA GUDANG*\nTanggal: ${tglIndo}\nPetugas: ${activeUser}\n\n`;
                    let nf = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 });

                    let grouped = {}; let sumKategori = {};

                    let itemsNormal = []; let itemsOngkir = [];

                    globalTransaksiHariIni.forEach(t => {
                        let isOngkir = String(t.pakan).toLowerCase().includes('ongkir');
                        if (isOngkir) itemsOngkir.push(t); else itemsNormal.push(t);

                        let kategori = getKategoriReview(t);
                        let safeSatuan = isOngkir ? 'Rit' : (t.satuan || 'Kg');
                        if (safeSatuan === 'Kg') {
                            if (!sumKategori[kategori]) sumKategori[kategori] = 0;
                            sumKategori[kategori] += (parseFloat(t.qty) || 0);
                        }
                    });

                    itemsNormal.forEach(t => {
                        let wkt = new Date(t.waktu_input || t.tanggal).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
                        let kategori = getKategoriReview(t);
                        let key = `${kategori}_${t.cabang}_${t.relasi}_${t.status}_${wkt}`;

                        if (!grouped[key]) {
                            grouped[key] = { kategori: kategori, cabang: t.cabang, relasi: t.relasi, status: t.status, waktu_awal: wkt, items: [] };
                        }
                        grouped[key].items.push(t);
                    });

                    itemsOngkir.forEach(t => {
                        let kategori = getKategoriReview(t);
                        let prefixKey = `${kategori}_${t.cabang}_${t.relasi}_${t.status}`;

                        let matchingKeys = Object.keys(grouped).filter(k => k.startsWith(prefixKey));
                        if (matchingKeys.length > 0) {
                            let targetKey = matchingKeys[matchingKeys.length - 1];
                            grouped[targetKey].items.push(t);
                        } else {
                            let wkt = new Date(t.waktu_input || t.tanggal).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
                            let newKey = `${prefixKey}_${wkt}`;
                            grouped[newKey] = { kategori: kategori, cabang: t.cabang, relasi: t.relasi, status: t.status, waktu_awal: wkt, items: [t] };
                        }
                    });

                    for (let k in grouped) {
                        grouped[k].items.sort((a, b) => {
                            let isOngkirA = String(a.pakan).toLowerCase().includes('ongkir');
                            let isOngkirB = String(b.pakan).toLowerCase().includes('ongkir');
                            if (isOngkirA && !isOngkirB) return 1;
                            if (!isOngkirA && isOngkirB) return -1;
                            return 0;
                        });
                    }

                    let kategoriAktif = "";
                    let sortedKeys = Object.keys(grouped).sort((a, b) => {
                        let getRnk = (k) => k.includes("Penjualan") ? 1 : k.includes("Mutasi") ? 2 : k.includes("Masuk") ? 3 : k.includes("Pemakaian") ? 4 : k.includes("Gilingan") ? 5 : 99;
                        let rankA = getRnk(grouped[a].kategori);
                        let rankB = getRnk(grouped[b].kategori);
                        if (rankA !== rankB) return rankA - rankB;

                        let waktuA = grouped[a].waktu_awal || "23:59";
                        let waktuB = grouped[b].waktu_awal || "23:59";
                        return waktuA.localeCompare(waktuB);
                    });

                    sortedKeys.forEach(key => {
                        let g = grouped[key];

                        if (g.kategori !== kategoriAktif) {
                            let emote = g.kategori.includes('Penjualan') ? '🔵' : (g.kategori.includes('Pemakaian') ? '🐮' : (g.kategori.includes('Giling') ? '⚙️' : (g.kategori.includes('Masuk') ? '🟢' : '🔴')));
                            let totKgKat = sumKategori[g.kategori] || 0;
                            txt += `\n${emote} *${g.kategori.toUpperCase()} | TOTAL: ${nf.format(totKgKat)}*\n\n`;
                            kategoriAktif = g.kategori;
                        }

                        let tStatus = g.status === 'Masuk' ? 'Dari' : 'Ke';
                        txt += `${tStatus}: ${g.relasi} (${g.cabang}) | Pukul: ${g.waktu_awal}\n`;

                        let subt = 0;
                        // Ambil data jumlah ekor
                        let jmlEkor = parseFloat(g.items[0].ekor) || 0;

                        let himpunanCatatan = new Set();
                        let himpunanLinkSJ = new Set();
                        let himpunanLinkTruk = new Set();
                        let infoArmadaGrup = '';

                        g.items.forEach(i => {
                            let catatanAsli = i.catatan || "";
                            let parsedDocWA = parseLinkDokumentasiMasuk(catatanAsli);
                            let catatanTeks = parsedDocWA.cleanText || catatanAsli;

                            if (parsedDocWA.linkSJ) himpunanLinkSJ.add(parsedDocWA.linkSJ);
                            if (parsedDocWA.linkTruk) himpunanLinkTruk.add(parsedDocWA.linkTruk);

                            let multiMatch = catatanTeks.match(/\[MULTI-ARMADA:\s*([^\]]+)\]/i);
                            if (multiMatch && multiMatch[1]) {
                                infoArmadaGrup = `Multi-Armada (${multiMatch[1].trim()})`;
                            } else if (!infoArmadaGrup) {
                                if (i.armada) {
                                    infoArmadaGrup = formatLabelArmadaWA(i.armada);
                                } else if (/\[AMBIL SENDIRI.*?\]/i.test(catatanTeks)) {
                                    infoArmadaGrup = formatLabelArmadaWA('Ambil Mandiri', true);
                                } else {
                                    let kirimMatch = catatanTeks.match(/\[KIRIM\s+([^\]]+)\]/i);
                                    if (kirimMatch && kirimMatch[1]) {
                                        infoArmadaGrup = formatLabelArmadaWA(kirimMatch[1].trim());
                                    }
                                }
                            }

                            let catatanBersih = catatanTeks
                                .replace(/\[AMBIL SENDIRI.*?\]|\[KIRIM.*?\]|\[MULTI-ARMADA:.*?\]/gi, '')
                                .trim();

                            let ketKoreksi = catatanTeks.includes('[DIKOREKSI') ? ' (Ada Koreksi)' : '';
                            let ketSusulan = catatanTeks.toLowerCase().includes('susulan') ? ' (Susulan)' : '';
                            let safeSatuan = String(i.pakan).toLowerCase().includes('ongkir') ? 'Rit' : (i.satuan || 'Kg');

                            txt += `• ${i.pakan}: ${nf.format(i.qty)} ${safeSatuan}${ketKoreksi}${ketSusulan}\n`;

                            if (catatanBersih !== "" && !catatanBersih.includes('[DIKOREKSI') && catatanBersih.toLowerCase() !== 'biaya pengiriman') {
                                himpunanCatatan.add(catatanBersih);
                            }

                            if (safeSatuan === 'Kg') subt += i.qty;
                        });

                        if (infoArmadaGrup) {
                            let labelArm = (g.status === 'Masuk') ? 'NOPOL Truk' : 'Armada';
                            txt += `   _${labelArm}: ${infoArmadaGrup}_\n`;
                        }

                        himpunanCatatan.forEach(ctt => {
                            txt += `   _Catatan: ${ctt}_\n`;
                        });

                        let arrSJ = Array.from(himpunanLinkSJ);
                        let arrTruk = Array.from(himpunanLinkTruk);
                        if (arrSJ.length <= 1 && arrTruk.length <= 1) {
                            let paketWA = buatLinkPaketWA(arrSJ[0] || '', arrTruk[0] || '', g.status === 'Masuk' ? infoArmadaGrup : '');
                            if (paketWA) {
                                txt += `   _${paketWA.label}: ${paketWA.url}_\n`;
                            }
                        } else {
                            arrSJ.forEach(url => {
                                txt += `   _Link SJ: ${url}_\n`;
                            });
                            arrTruk.forEach(url => {
                                txt += `   _Link Foto Truk: ${url}_\n`;
                            });
                        }

                        // 🔥 Cetak Total Kg & Kalkulasi Rata-rata
                        if (subt > 0) {
                            let txtTotal = `Total Kg: ${nf.format(subt)} Kg`;
                            if (jmlEkor > 0) {
                                let avgKonsumsi = subt / jmlEkor;
                                txtTotal += ` (Avg: ${nf.format(avgKonsumsi)} Kg/ekor dari ${jmlEkor} ekor)`;
                            }
                            txt += `${txtTotal}\n\n`;
                        } else {
                            txt += `\n`;
                        }
                    });

                    if (currentLoggedPin === "1234") {
                        let tempInput = document.createElement("textarea"); tempInput.value = txt.trim();
                        document.body.appendChild(tempInput); tempInput.select(); document.execCommand("copy"); document.body.removeChild(tempInput);
                        alert("✅ Rekapan Laporan Semua Gudang berhasil di-copy! Silakan paste ke WhatsApp.");
                    } else {
                        let waUrl = `https://wa.me/${NOMOR_WA_ADMIN}?text=${encodeURIComponent(txt.trim())}`;
                        window.open(waUrl, '_blank') || (window.location.href = waUrl);
                    }
                }

                let globalPanggulData = {};
                function tarikDataPanggul(isSilent = false) {
                    let bln = document.getElementById('panggul_bulan').value;
                    let thn = document.getElementById('panggul_tahun').value;

                    let startDate = `${thn}-${("0" + bln).slice(-2)}-01`;
                    let lastDate = new Date(thn, bln, 0);
                    let endDate = `${thn}-${("0" + (lastDate.getMonth() + 1)).slice(-2)}-${("0" + lastDate.getDate()).slice(-2)}`;

                    let btn = document.querySelector('#page-panggul .btn-submit');
                    let oriTxt = `<span class="material-symbols-outlined" style="font-size:16px;">search</span> Tarik Rincian`;

                    if (!isSilent && btn) {
                        btn.innerHTML = `<span class="material-symbols-outlined icon-spin" style="font-size:16px;">sync</span> Menyelaraskan...`;
                        btn.disabled = true;
                    }

                    let cacheKey = `panggul_supa_${thn}_${bln}`;
                    let cached = localStorage.getItem(cacheKey);

                    if (!navigator.onLine) {
                        if (!isSilent && btn) { btn.innerHTML = oriTxt; btn.disabled = false; }
                        if (cached) {
                            globalPanggulData = JSON.parse(cached);
                            renderPanggulUI();
                            document.getElementById('panggul-result').classList.remove('hidden');
                        } else {
                            alert("Sedang offline dan belum ada data tersimpan di HP untuk periode ini.");
                        }
                        return;
                    }

                    // SULAP: Tarik data dari Gudang PM maupun Kandang PM sekalian (paginated agar tidak terpotong limit 1.000 baris)
                    fetchSupabaseAll(`${SUPA_URL}/rest/v1/transaksi_pakan?tanggal=gte.${startDate}&tanggal=lte.${endDate}&cabang=ilike.*PM*&status=ilike.%25keluar%25&select=id,tanggal,relasi,qty,cabang&order=tanggal.asc,id.asc`)
                        .then(data => {
                            if (!isSilent && btn) { btn.innerHTML = oriTxt; btn.disabled = false; }
                            if (!Array.isArray(data)) throw new Error(data.message || "Gagal memuat data dari Supabase");

                            let dailyTotals = {};
                            // Hapus RD, RL, Darbun dari kelompok sapi panggulan karena itu adalah gilingan
                            let kelompokSapi = ['bx', 'domba', 'laktasi', 'kapalang', 'dewasa', 'jantan', 'pedet', 'kerbau', 'bunting'];

                            data.forEach(row => {
                                let relasiLower = String(row.relasi || "").toLowerCase().trim();
                                let cabangRow = String(row.cabang || "").toLowerCase();
                                let qty = parseFloat(row.qty) || 0;

                                // 🔥 LOGIKA KETAT: Murni dari cabang Kandang PM ATAU nama grup sapi. 
                                let isPemakaianRiil = (cabangRow === 'kandang pm') || kelompokSapi.includes(relasiLower);

                                if (isPemakaianRiil) {
                                    let tgl = row.tanggal;
                                    if (!dailyTotals[tgl]) dailyTotals[tgl] = 0;
                                    dailyTotals[tgl] += qty;
                                }
                            });

                            globalPanggulData = dailyTotals;
                            localStorage.setItem(cacheKey, JSON.stringify(globalPanggulData));

                            renderPanggulUI();
                            document.getElementById('panggul-result').classList.remove('hidden');
                        })
                        .catch(e => {
                            if (!isSilent && btn) { btn.innerHTML = oriTxt; btn.disabled = false; }
                            console.error("Error Panggul:", e);
                            if (!isSilent) alert("Gagal menyinkronkan data: " + e.message);
                        });
                }

                function renderPanggulUI() {
                    let bln = document.getElementById('panggul_bulan').value;
                    let thn = document.getElementById('panggul_tahun').value;
                    let namaBulan = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'][bln - 1];
                    document.getElementById('panggul_periode').innerText = `Periode: ${namaBulan} ${thn}`;

                    let daysInMonth = new Date(thn, bln, 0).getDate();
                    let html = ""; let pdfHtml = "";
                    let runningSaldo = 0;
                    let grandTotalKg = 0;
                    let nf = new Intl.NumberFormat('id-ID');

                    for (let i = 1; i <= daysInMonth; i++) {
                        let dateStr = `${thn}-${("0" + bln).slice(-2)}-${("0" + i).slice(-2)}`;
                        let tglIndo = `${("0" + i).slice(-2)}/${("0" + bln).slice(-2)}/${thn}`;
                        let qty = globalPanggulData[dateStr] || 0;

                        let upah = qty * 25;
                        runningSaldo += upah;
                        grandTotalKg += qty;

                        let qtyTxt = qty > 0 ? nf.format(qty) : "-";
                        let upahTxt = qty > 0 ? nf.format(upah) : "0";

                        html += `<tr style="border-bottom:1px solid #ccc; background:#fff;">
                            <td style="padding:6px 5px; text-align:center; border:1px solid #1a5c40;">${tglIndo}</td>
                            <td style="padding:6px 5px; text-align:right; border:1px solid #1a5c40;">${qtyTxt}</td>
                            <td style="padding:6px 5px; text-align:right; border:1px solid #1a5c40;">${upahTxt}</td>
                            <td style="padding:6px 5px; text-align:right; border:1px solid #1a5c40;">${nf.format(runningSaldo)}</td>
                         </tr>`;
                        pdfHtml += `<tr style="color:#000;">
                            <td style="padding:4px; border:1px solid #000; text-align:center;">${tglIndo}</td>
                            <td style="padding:4px; border:1px solid #000; text-align:right;">${qtyTxt}</td>
                            <td style="padding:4px; border:1px solid #000; text-align:right;">${upahTxt}</td>
                            <td style="padding:4px; border:1px solid #000; text-align:right; font-weight:bold;">${nf.format(runningSaldo)}</td>
                         </tr>`;
                    }

                    html += `<tr style="background:#ffeb3b; font-weight:bold;">
                        <td style="padding:8px 5px; text-align:center; border:1px solid #1a5c40;">Grand Total</td>
                        <td style="padding:8px 5px; text-align:right; border:1px solid #1a5c40;">${nf.format(grandTotalKg)}</td>
                        <td style="padding:8px 5px; text-align:right; border:1px solid #1a5c40;">${nf.format(runningSaldo)}</td>
                        <td style="padding:8px 5px; text-align:right; border:1px solid #1a5c40;">${nf.format(runningSaldo)}</td>
                     </tr>`;
                    pdfHtml += `<tr style="background:#ffeb3b; font-weight:bold; color:#000;">
                        <td style="padding:6px; border:1px solid #000; text-align:center;">Grand Total</td>
                        <td style="padding:6px; border:1px solid #000; text-align:right;">${nf.format(grandTotalKg)}</td>
                        <td style="padding:6px; border:1px solid #000; text-align:right;">${nf.format(runningSaldo)}</td>
                        <td style="padding:6px; border:1px solid #000; text-align:right;">${nf.format(runningSaldo)}</td>
                     </tr>`;

                    document.getElementById('panggul_list_harian').innerHTML = html;
                    document.getElementById('pdf_tbody_panggul').innerHTML = pdfHtml;
                    document.getElementById('pdf_panggul_periode').innerText = `Rekapitulasi: ${namaBulan} ${thn}`;
                }

                async function cetakPengajuanPanggul() {
                    let btn = document.querySelector('#page-panggul .btn-submit:last-child');
                    let oriTxt = btn.innerHTML;
                    btn.innerHTML = `<span class="material-symbols-outlined icon-spin">sync</span> Merakit PDF...`;
                    btn.disabled = true;

                    let bln = document.getElementById('panggul_bulan').value;
                    let thn = document.getElementById('panggul_tahun').value;
                    let namaBulan = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'][bln - 1];
                    let namaFile = `Pengajuan_Upah_Panggul_Agus_${namaBulan}_${thn}.pdf`;

                    let appScreen = document.getElementById('app-screen');
                    let bottomNav = document.querySelector('.bottom-nav');
                    let oriAppDisplay = appScreen.style.display;
                    let oriNavDisplay = bottomNav ? bottomNav.style.display : '';

                    appScreen.style.display = 'none';
                    if (bottomNav) bottomNav.style.display = 'none';

                    let oriBodyWidth = document.body.style.width;
                    let oriBodyOverflow = document.body.style.overflow;
                    document.body.style.width = '794px';
                    document.body.style.overflow = 'visible';

                    let virtualDoc = document.getElementById('panggul-pdf-content');
                    virtualDoc.parentElement.style.display = 'block';

                    // Pastikan logo CBL selesai dimuat sebelum di-capture ke PDF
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
                        appScreen.style.display = oriAppDisplay || '';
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
                            alert("File PDF akan didownload otomatis.");
                            html2pdf().set(opt).from(virtualDoc).save();
                        }
                    } catch (e) {
                        console.error(e);
                        alert("Gagal mencetak dokumen.");
                        virtualDoc.parentElement.style.display = 'none';
                        document.body.style.width = oriBodyWidth;
                        document.body.style.overflow = oriBodyOverflow;
                        appScreen.style.display = oriAppDisplay || '';
                        if (bottomNav) bottomNav.style.display = oriNavDisplay || '';
                    } finally {
                        btn.innerHTML = oriTxt; btn.disabled = false;
                    }
                }

                // ==========================================
                // MESIN ANALISA PER JENIS PAKAN & DOSSIER INVESTOR
                // (Logika utama telah dipindahkan ke modul pakan_analytic_logic.js)
                // ==========================================

                // ==========================================
                // FITUR DARURAT: HAPUS ANTREAN MACET
                // ==========================================
                function hapusAntreanMacet() {
                    let antrian = JSON.parse(localStorage.getItem('antrian_pakan') || "[]");

                    if (antrian.length > 0) {
                        let pesan = `⚠️ PERINGATAN DARURAT!\n\nAda ${antrian.length} laporan yang sedang nyangkut di memori HP Anda.\n\nApakah Anda yakin ingin MENGHAPUS SEMUA antrean ini secara paksa?\n(Data yang belum masuk ke server akan hilang).`;

                        if (confirm(pesan)) {
                            // Eksekusi sapu bersih
                            localStorage.removeItem('antrian_pakan');

                            // Reset indikator status upload
                            isProsesUploadPWA = false;
                            if (uploadAbortController) {
                                uploadAbortController.abort();
                            }

                            // Segarkan badge koneksi
                            updateStatusKoneksi();

                            alert("✅ Antrean berhasil dibersihkan dari 0! Silakan lanjutkan pekerjaan Anda.");
                        }
                    } else {
                        alert("✅ Sistem lancar. Tidak ada antrean data yang nyangkut di HP ini.");
                    }
                }

                // ========================================================
                // LOGIKA: PUSAT ANTREAN, RADAR PETUGAS & UPDATE PWA
                // ========================================================
                function tampilkanBannerUpdatePWA() {
                    let modal = document.getElementById('modal-force-update-pwa');
                    if (modal) {
                        modal.classList.remove('hidden');
                        return;
                    }
                    let toast = document.getElementById('pwa-update-toast');
                    if (toast) toast.classList.remove('hidden');
                }

                function terapkanUpdatePWA() {
                    let btn = document.getElementById('btn-force-update-pwa');
                    if (btn) {
                        btn.disabled = true;
                        btn.innerHTML = `<span class="material-symbols-outlined icon-spin" style="font-size:18px;">sync</span><span>Memperbarui & Restart...</span>`;
                    }
                    let toast = document.getElementById('pwa-update-toast');
                    if (toast) toast.innerHTML = `<span class="material-symbols-outlined icon-spin" style="font-size:16px;">sync</span> Memperbarui...`;

                    if (newWorkerPWA) {
                        try {
                            newWorkerPWA.postMessage({ action: 'skipWaiting' });
                        } catch (eMsg) { }
                        // Fallback paksa reload jika browser menunda event controllerchange
                        setTimeout(() => {
                            if (!pwaRefreshingReload) {
                                pwaRefreshingReload = true;
                                window.location.reload();
                            }
                        }, 1500);
                    } else {
                        window.location.reload();
                    }
                }

                function bukaModalPusatDarurat() {
                    let modal = document.getElementById('modal-pusat-darurat');
                    if (!modal) return;
                    modal.classList.remove('hidden');

                    // Proteksi Role: Tab Brankas Cloud HANYA untuk Admin Pusat (PIN 1234)
                    let isAdmin = (typeof currentLoggedPin !== 'undefined' && currentLoggedPin === "1234");
                    let tabMaster = document.getElementById('btn-tab-pd-master');
                    if (tabMaster) {
                        tabMaster.style.display = isAdmin ? 'flex' : 'none';
                    }

                    renderIsiPusatDarurat();
                    try {
                        bersihkanAntreanSudahMasukServer(true).then(() => {
                            let curAntrian = JSON.parse(localStorage.getItem('antrian_pakan') || '[]');
                            kirimTelemetriStatusPerangkat(curAntrian.length, null, curAntrian);
                        });
                    } catch (ePing) { }
                }

                function tutupModalPusatDarurat() {
                    let modal = document.getElementById('modal-pusat-darurat');
                    if (modal) modal.classList.add('hidden');
                }

                function switchTabPusatDarurat(tab) {
                    let tabs = ['antrean', 'radar', 'blackbox', 'master'];
                    tabs.forEach(t => {
                        let v = document.getElementById(`view-pd-${t}`);
                        let b = document.getElementById(`btn-tab-pd-${t}`);
                        if (t === tab) {
                            if (v) v.classList.remove('hidden');
                            if (b) { b.style.background = '#ffffff'; b.style.color = '#0284c7'; b.style.borderBottom = '2px solid #0284c7'; }
                        } else {
                            if (v) v.classList.add('hidden');
                            if (b) { b.style.background = '#f8fafc'; b.style.color = '#64748b'; b.style.borderBottom = '2px solid transparent'; }
                        }
                    });

                    if (tab === 'radar') {
                        loadRadarPetugas(false);
                    }
                }

                // ========================================================
                // TELEMETRI STATUS ANTRIAN PERANGKAT KE SUPABASE
                // ========================================================
                async function kirimTelemetriStatusPerangkat(jumlahAntrean, lastError, payloads) {
                    if (!navigator.onLine) return;
                    try {
                        let petugasAktif = (typeof activeUser !== 'undefined' && activeUser) ? activeUser : 'Admin';
                        let queueList = Array.isArray(payloads) ? payloads : [];
                        let errorLog = [];
                        try { errorLog = JSON.parse(localStorage.getItem('antrian_error_log') || '[]'); } catch (eErr) { errorLog = []; }

                        let seenHash = new Set(queueList.map(q => q && q.hashStr).filter(Boolean));
                        let karantinaAsPayloads = [];
                        errorLog.forEach(err => {
                            if (!err || !err.payload || Array.isArray(err.payload)) return;
                            let h = err.payload.hashStr;
                            if (h && seenHash.has(h)) return;
                            if (h) seenHash.add(h);
                            karantinaAsPayloads.push(Object.assign({}, err.payload, {
                                _isKarantina: true,
                                _errId: err.id,
                                _errJenis: err.jenisError || 'ERROR',
                                _errMsg: err.pesan || ''
                            }));
                        });

                        let mergedPayloads = queueList.concat(karantinaAsPayloads);
                        let baseQueueCount = Array.isArray(payloads) ? queueList.length : (Number(jumlahAntrean) || 0);
                        let totalAntrean = baseQueueCount + karantinaAsPayloads.length;
                        let effectiveError = lastError || (karantinaAsPayloads.length > 0
                            ? `[Karantina ${karantinaAsPayloads.length}] ${karantinaAsPayloads[0]._errMsg || 'Gagal sinkron ke server'}`
                            : null);

                        let telemetriPayload = {
                            petugas: petugasAktif,
                            cabang: (typeof getCabangAktif === 'function') ? getCabangAktif() : 'PM',
                            jumlah_antrean: totalAntrean,
                            last_error: effectiveError,
                            antrean_payload: mergedPayloads,
                            updated_at: new Date().toISOString()
                        };

                        await fetch(`${SUPA_URL}/rest/v1/telemetri_antrean?on_conflict=petugas`, {
                            method: 'POST',
                            headers: {
                                'apikey': SUPA_ANON_KEY,
                                'Authorization': `Bearer ${SUPA_ANON_KEY}`,
                                'Content-Type': 'application/json',
                                'Prefer': 'resolution=merge-duplicates, return=minimal'
                            },
                            body: JSON.stringify(telemetriPayload)
                        });
                    } catch (errTele) {
                        // Silent catch jika tabel telemetri_antrean belum dibuat di Supabase
                    }
                }

                function escapeHtmlSafe(str) {
                    return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
                }

                function kirimUlangKarantinaError(errId) {
                    let errorLog = [];
                    try { errorLog = JSON.parse(localStorage.getItem('antrian_error_log') || '[]'); } catch (e) { errorLog = []; }
                    let idx = errorLog.findIndex(item => item && item.id === errId);
                    if (idx === -1) return;

                    let entry = errorLog[idx];
                    let pl = entry.payload ? JSON.parse(JSON.stringify(entry.payload)) : null;
                    if (!pl || Array.isArray(pl)) {
                        alert("⚠️ Format data log lama tidak dapat dikirim ulang otomatis. Silakan input ulang dari form utama.");
                        return;
                    }

                    if (entry.jenisError === 'DUPLICATE_HASH') {
                        let konf = confirm(`Kirim ulang "${pl.relasi || '-'}" sebagai KIRIMAN BARU (kiriman ke-2)?\n\nSistem akan memberi kode unik baru agar tidak ditolak unique_hash_str.`);
                        if (!konf) return;
                        let devSuffix = String(window.myDeviceId || 'DEV').replace(/[^a-zA-Z0-9]/g, '').slice(-4);
                        pl.hashStr = String(pl.hashStr || bangunBaseHash(pl, true)).replace(/_copy_\d+(_[a-zA-Z0-9]+)?$/, '') + `_copy_${Date.now()}_${devSuffix}`;
                        pl.pakanSynced = false;
                        pl._firstPostTs = null;
                    }

                    errorLog.splice(idx, 1);
                    localStorage.setItem('antrian_error_log', JSON.stringify(errorLog));
                    if (typeof suntikCacheOptimistic === 'function' && !pl.pakanSynced) {
                        suntikCacheOptimistic(pl);
                    }
                    simpanKeAntrianLokal(pl);
                    updateErrorSyncBanner();
                    renderIsiPusatDarurat();
                    alert("✅ Data dimasukkan kembali ke antrean kirim!");
                }
                window.kirimUlangKarantinaError = kirimUlangKarantinaError;

                function hapusKarantinaError(errId) {
                    if (!confirm("Hapus catatan error ini dari daftar karantina?")) return;
                    let errorLog = [];
                    try { errorLog = JSON.parse(localStorage.getItem('antrian_error_log') || '[]'); } catch (e) { errorLog = []; }
                    errorLog = errorLog.filter(item => item && item.id !== errId);
                    localStorage.setItem('antrian_error_log', JSON.stringify(errorLog));
                    updateErrorSyncBanner();
                    renderIsiPusatDarurat();
                    try {
                        let curAntrian = JSON.parse(localStorage.getItem('antrian_pakan') || '[]');
                        kirimTelemetriStatusPerangkat(curAntrian.length, null, curAntrian);
                    } catch (eTelDel) { }
                }
                window.hapusKarantinaError = hapusKarantinaError;

                function renderIsiPusatDarurat() {
                    let antrian = JSON.parse(localStorage.getItem('antrian_pakan') || '[]');
                    let errorLog = [];
                    try { errorLog = JSON.parse(localStorage.getItem('antrian_error_log') || '[]'); } catch (e) { errorLog = []; }
                    let blackbox = JSON.parse(localStorage.getItem('cbl_blackbox_transaksi') || '[]');
                    let badgeCount = document.getElementById('pd-badge-count-antrean');
                    if (badgeCount) badgeCount.innerText = antrian.length + errorLog.length;

                    let statusText = document.getElementById('pd-status-koneksi-text');
                    if (statusText) {
                        let statusKoneksi = navigator.onLine ? 'Online' : 'Offline';
                        statusText.innerText = `Sinyal: ${statusKoneksi} | ${antrian.length} Tertunda | ${errorLog.length} Ditolak`;
                    }

                    // Render Antrean & Karantina Error
                    let cAntrean = document.getElementById('pd-list-antrean-container');
                    if (cAntrean) {
                        let karantinaHtml = '';
                        if (errorLog.length > 0) {
                            karantinaHtml = `
                                <div style="background:#fef2f2; border:1.5px solid #fca5a5; border-radius:10px; padding:10px; margin-bottom:6px;">
                                    <div style="display:flex; align-items:center; gap:6px; color:#b91c1c; font-weight:800; font-size:12px; margin-bottom:8px;">
                                        <span class="material-symbols-outlined" style="font-size:18px;">gpp_maybe</span>
                                        <span>Ditolak Server / Karantina (${errorLog.length})</span>
                                    </div>
                                    <div style="display:flex; flex-direction:column; gap:8px;">
                                        ${errorLog.map(errItem => {
                                            let p = (errItem && errItem.payload && !Array.isArray(errItem.payload)) ? errItem.payload : null;
                                            let itemsTxt = p && p.items ? Object.entries(p.items).map(([k, v]) => `${escapeHtmlSafe(k)}: ${v} Kg`).join(', ') : 'Data mentah';
                                            let tglTxt = p ? (p.tanggal || '-') : '-';
                                            let relTxt = p ? escapeHtmlSafe(p.relasi || '-') : 'Payload Lama';
                                            let statTxt = p ? escapeHtmlSafe(p.status || '-') : '-';
                                            let sjLinkHtml = (p && p.urlSJPasti && p.urlSJPasti !== '-')
                                                ? `<div style="margin-top:4px;"><a href="${escapeHtmlSafe(p.urlSJPasti)}" target="_blank" style="color:#0284c7; font-size:10px; font-weight:700; text-decoration:none;">🔗 Foto SJ Sudah Ter-upload</a></div>`
                                                : '';
                                            let btnRetry = (p && errItem.id)
                                                ? `<button onclick="kirimUlangKarantinaError('${escapeHtmlSafe(errItem.id)}')" style="background:#dc2626; color:#fff; border:none; padding:5px 9px; border-radius:6px; font-size:10px; font-weight:700; cursor:pointer;">Kirim Ulang</button>`
                                                : '';
                                            let btnDel = errItem.id
                                                ? `<button onclick="hapusKarantinaError('${escapeHtmlSafe(errItem.id)}')" style="background:#f1f5f9; color:#475569; border:1px solid #cbd5e1; padding:5px 9px; border-radius:6px; font-size:10px; font-weight:700; cursor:pointer;">Hapus</button>`
                                                : '';
                                            return `
                                                <div style="background:#fff; border:1px solid #fecaca; border-radius:8px; padding:9px; font-size:11px;">
                                                    <div style="display:flex; justify-content:space-between; align-items:center;">
                                                        <b style="color:#991b1b;">${relTxt} (${statTxt})</b>
                                                        <span style="font-size:10px; color:#64748b;">${escapeHtmlSafe(tglTxt)}</span>
                                                    </div>
                                                    <div style="color:#334155; margin-top:3px;">${itemsTxt}</div>
                                                    ${sjLinkHtml}
                                                    <div style="margin-top:6px; background:#fff1f2; color:#be123c; padding:5px 7px; border-radius:5px; font-size:10px;">
                                                        <b>Alasan:</b> ${escapeHtmlSafe(errItem.pesan || errItem.error || 'Error tidak diketahui')}
                                                    </div>
                                                    <div style="display:flex; gap:6px; margin-top:7px; justify-content:flex-end;">
                                                        ${btnRetry} ${btnDel}
                                                    </div>
                                                </div>
                                            `;
                                        }).join('')}
                                    </div>
                                </div>
                            `;
                        }

                        if (antrian.length === 0 && errorLog.length === 0) {
                            cAntrean.innerHTML = `
                        <div style="text-align:center; padding:30px 15px; color:#16a34a; background:#f0fdf4; border-radius:12px; border:1px solid #bbf7d0;">
                            <span class="material-symbols-outlined" style="font-size:32px; margin-bottom:4px; color:#16a34a;">check_circle</span>
                            <div style="font-weight:800; font-size:13px;">Semua Data Beres</div>
                            <div style="font-size:11px; color:#64748b; margin-top:2px;">Tidak ada transaksi yang tertunda di HP ini.</div>
                        </div>
                    `;
                        } else {
                            let queueHtml = antrian.map((it, idx) => {
                                let payloads = it.isBatch ? it.items : [it];
                                let errReason = it.last_error || (payloads[0] && payloads[0].last_error) || null;
                                let errTime = it.last_attempt || (payloads[0] && payloads[0].last_attempt) || null;

                                let diagnosaHtml = '';
                                if (errReason) {
                                    diagnosaHtml = `
                                <div style="margin-top:6px; background:#fff7ed; border:1px solid #fed7aa; border-radius:6px; padding:5px 8px; font-size:10px; color:#c2410c; display:flex; align-items:center; gap:4px;">
                                    <span class="material-symbols-outlined" style="font-size:13px;">error_outline</span>
                                    <span><b>Diagnosa:</b> ${escapeHtmlSafe(errReason)} ${errTime ? `<span style="color:#9a3412;">(${escapeHtmlSafe(errTime)})</span>` : ''}</span>
                                </div>
                            `;
                                }

                                let innerItemsHtml = payloads.map((p, pIdx) => {
                                    let itemsList = [];
                                    if (p.items) {
                                        for (let k in p.items) { itemsList.push(`${escapeHtmlSafe(k)}: ${p.items[k]} Kg`); }
                                    }
                                    let strItems = itemsList.join(', ') || 'Pakan';
                                    return `
                                <div style="margin-bottom:4px;">
                                    <div style="display:flex; justify-content:space-between; align-items:center;">
                                        <b style="color:#1e293b; font-size:12px;">#${idx + 1}.${pIdx + 1} ${escapeHtmlSafe(p.relasi || 'Umum')}</b>
                                        <span style="background:#fef3c7; color:#b45309; padding:2px 6px; border-radius:4px; font-size:9px; font-weight:700;">Menunggu Kirim</span>
                                    </div>
                                    <div style="color:#475569; margin-top:3px; display:flex; align-items:center; gap:4px;">
                                        <span class="material-symbols-outlined" style="font-size:13px; color:#64748b;">inventory_2</span>
                                        <span>${strItems}</span>
                                    </div>
                                    <div style="display:flex; justify-content:space-between; color:#64748b; font-size:10px; margin-top:3px;">
                                        <span>Petugas: ${escapeHtmlSafe(p.petugas || 'Admin')} | ${escapeHtmlSafe(p.lokasi || 'PM')}</span>
                                        <span>${escapeHtmlSafe(p.armada || 'Ambil Mandiri')}</span>
                                    </div>
                                </div>
                            `;
                                }).join('<hr style="border:none; border-top:1px dashed #e2e8f0; margin:6px 0;">');

                                return `
                            <div style="background:#ffffff; border:1px solid #e2e8f0; border-radius:10px; padding:10px 12px; font-size:11px; box-shadow:0 1px 2px rgba(0,0,0,0.03);">
                                ${innerItemsHtml}
                                ${diagnosaHtml}
                            </div>
                        `;
                            }).join('');
                            cAntrean.innerHTML = karantinaHtml + queueHtml;
                        }
                    }

                    // Render Blackbox (Clean Minimalist)
                    let cBlackbox = document.getElementById('pd-list-blackbox-container');
                    if (cBlackbox) {
                        if (blackbox.length === 0) {
                            cBlackbox.innerHTML = `<div style="text-align:center; padding:30px; color:#94a3b8;">Belum ada rekaman blackbox di HP ini.</div>`;
                        } else {
                            cBlackbox.innerHTML = blackbox.map((b, i) => {
                                let waktuStr = b.waktu ? new Date(b.waktu).toLocaleString('id-ID') : '-';
                                let itemsList = [];
                                if (b.items) {
                                    for (let k in b.items) { itemsList.push(`${k}: ${b.items[k]} Kg`); }
                                }
                                return `
                            <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:8px 10px; font-size:10px;">
                                <div style="display:flex; justify-content:space-between; font-weight:700; color:#334155;">
                                    <span>${i + 1}. ${b.relasi} (${b.status})</span>
                                    <span style="font-size:9px; color:#64748b;">${waktuStr}</span>
                                </div>
                                <div style="color:#64748b; margin-top:3px;">${itemsList.join(', ')} | ${b.armada}</div>
                            </div>
                        `;
                            }).join('');
                        }
                    }
                }

                // ========================================================
                // TAB RADAR TIM: DETEKSI STATUS ANTRIAN SEMUA DEVICE
                // ========================================================
                let cacheRadarData = null;

                async function loadRadarPetugas(force = false) {
                    let container = document.getElementById('pd-list-radar-container');
                    if (!container) return;

                    if (!navigator.onLine) {
                        container.innerHTML = `
                    <div style="text-align:center; padding:30px; color:#dc2626;">
                        <span class="material-symbols-outlined" style="font-size:28px;">wifi_off</span>
                        <div style="font-size:11px; margin-top:4px;">Tidak ada internet untuk memuat radar petugas.</div>
                    </div>
                `;
                        return;
                    }

                    container.innerHTML = `
                <div style="text-align:center; padding:30px; color:#0284c7;">
                    <span class="material-symbols-outlined icon-spin" style="font-size:22px;">sync</span>
                    <div style="font-size:11px; margin-top:4px;">Memindai status perangkat...</div>
                </div>
            `;

                    try {
                        let res = await fetch(`${SUPA_URL}/rest/v1/telemetri_antrean?select=*&order=updated_at.desc`, {
                            headers: {
                                'apikey': SUPA_ANON_KEY,
                                'Authorization': `Bearer ${SUPA_ANON_KEY}`
                            }
                        });

                        if (res.status === 404 || !res.ok) {
                            // Tabel belum dibuat di Supabase
                            container.innerHTML = `
                        <div style="background:#eff6ff; border:1px solid #bfdbfe; border-radius:10px; padding:12px; font-size:11px; color:#1e40af; line-height:1.5;">
                            <div style="font-weight:800; margin-bottom:4px; display:flex; align-items:center; gap:4px;">
                                <span class="material-symbols-outlined" style="font-size:16px;">cell_tower</span>
                                <span>Radar Siap Diaktifkan!</span>
                            </div>
                            Tabel <code>telemetri_antrean</code> belum dibuat di database Supabase. Jalankan perintah SQL berikut di Supabase SQL Editor untuk mengaktifkan radar otomatis:
                            <pre style="background:#0f172a; color:#38bdf8; padding:8px; border-radius:6px; font-size:10px; overflow-x:auto; margin-top:6px;">CREATE TABLE telemetri_antrean (
    id SERIAL PRIMARY KEY,
    petugas TEXT UNIQUE NOT NULL,
    cabang TEXT,
    jumlah_antrean INT DEFAULT 0,
    last_error TEXT,
    antrean_payload JSONB,
    updated_at TIMESTAMPTZ DEFAULT NOW()
);</pre>
                        </div>
                    `;
                            return;
                        }

                        let data = await res.json();
                        cacheRadarData = data;
                        renderListRadar(data);
                    } catch (err) {
                        container.innerHTML = `<div style="text-align:center; padding:25px; color:#dc2626; font-size:11px;">Gagal memuat radar: ${err.message}</div>`;
                    }
                }

                function renderListRadar(devices) {
                    let container = document.getElementById('pd-list-radar-container');
                    if (!container) return;

                    if (!devices || devices.length === 0) {
                        container.innerHTML = `
                    <div style="text-align:center; padding:30px; color:#16a34a; background:#f0fdf4; border-radius:10px; border:1px solid #bbf7d0;">
                        <span class="material-symbols-outlined" style="font-size:28px;">check_circle</span>
                        <div style="font-size:12px; font-weight:700; margin-top:4px;">Semua Perangkat Bersih</div>
                        <div style="font-size:10px; color:#64748b; margin-top:2px;">Tidak ada laporan macet di HP petugas lapangan.</div>
                    </div>
                `;
                        return;
                    }

                    container.innerHTML = devices.map(d => {
                        let errRaw = String(d.last_error || '');
                        let isRemoteClearFlag = errRaw.startsWith('__REMOTE_CLEAR__');
                        let hasStuck = (d.jumlah_antrean > 0);
                        let waktuStr = d.updated_at ? new Date(d.updated_at).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) : '-';

                        let statusBadge = hasStuck
                            ? `<span style="background:#fee2e2; color:#dc2626; padding:2px 8px; border-radius:4px; font-size:10px; font-weight:800;">${d.jumlah_antrean} Laporan Macet</span>`
                            : `<span style="background:#dcfce7; color:#15803d; padding:2px 8px; border-radius:4px; font-size:10px; font-weight:800;">Normal (0 Antrean)</span>`;

                        let borderColor = hasStuck ? '#fca5a5' : '#e2e8f0';
                        let bgColor = hasStuck ? '#fff5f5' : '#ffffff';

                        let actionSolveBtn = '';
                        if (hasStuck && (typeof currentLoggedPin !== 'undefined' && currentLoggedPin === "1234")) {
                            actionSolveBtn = `
                        <div style="display:flex; gap:6px; margin-top:8px;">
                            <button onclick="selesaikanAntreanRemote(${d.id})" style="flex:1; background:#0284c7; color:#ffffff; border:none; padding:8px; border-radius:6px; font-weight:700; font-size:11px; cursor:pointer; display:flex; align-items:center; justify-content:center; gap:4px;">
                                <span class="material-symbols-outlined" style="font-size:14px;">publish</span> Selesaikan Remote
                            </button>
                            <button onclick="bersihkanKarantinaRemote(${d.id})" style="background:#fee2e2; color:#b91c1c; border:1px solid #fca5a5; padding:8px 10px; border-radius:6px; font-weight:700; font-size:11px; cursor:pointer; white-space:nowrap;">
                                Bersihkan HP
                            </button>
                        </div>
                    `;
                        }

                        return `
                    <div style="background:${bgColor}; border:1px solid ${borderColor}; border-radius:10px; padding:10px 12px; font-size:11px;">
                        <div style="display:flex; justify-content:space-between; align-items:center;">
                            <b style="color:#0f172a; font-size:12px;">${d.petugas} (${d.cabang || 'PM'})</b>
                            ${statusBadge}
                        </div>
                        <div style="color:#64748b; font-size:10px; margin-top:2px;">Terakhir sinkron: ${waktuStr}</div>
                        ${(d.last_error && !isRemoteClearFlag) ? `<div style="margin-top:4px; color:#b91c1c; font-size:10px; background:#fef2f2; padding:4px 6px; border-radius:4px;"><b>Diagnosa:</b> ${d.last_error}</div>` : ''}
                        ${actionSolveBtn}
                    </div>
                `;
                    }).join('');
                }

                async function bersihkanKarantinaRemote(telemetriId) {
                    let record = (cacheRadarData || []).find(r => r.id === telemetriId);
                    if (!record) return;
                    if (!confirm(`Kirim perintah BERSIHKAN KARANTINA/ANTREAN ke perangkat "${record.petugas}"?\n\nGunakan ini jika datanya sudah Anda suntik manual atau selesaikan di Supabase agar HP petugas tidak mengirim ulang.`)) return;
                    try {
                        let res = await fetch(`${SUPA_URL}/rest/v1/telemetri_antrean?id=eq.${telemetriId}`, {
                            method: 'PATCH',
                            headers: {
                                'apikey': SUPA_ANON_KEY,
                                'Authorization': `Bearer ${SUPA_ANON_KEY}`,
                                'Content-Type': 'application/json'
                            },
                            body: JSON.stringify({
                                jumlah_antrean: 0,
                                last_error: '__REMOTE_CLEAR__' + new Date().toISOString(),
                                antrean_payload: [],
                                updated_at: new Date().toISOString()
                            })
                        });
                        if (!res.ok) throw new Error(await res.text());
                        alert(`✅ Perintah bersihkan karantina untuk ${record.petugas} terkirim! Saat HP petugas refresh/membuka web, antrean/karantina lama otomatis bersih.`);
                        loadRadarPetugas(true);
                    } catch (e) {
                        alert("Gagal kirim perintah bersihkan remote: " + e.message);
                    }
                }
                window.bersihkanKarantinaRemote = bersihkanKarantinaRemote;

                // ========================================================
                // REMOTE SOLVE: ADMIN SELESAIKAN DATA MACET PETUGAS
                // ========================================================
                async function selesaikanAntreanRemote(telemetriId) {
                    let record = (cacheRadarData || []).find(r => r.id === telemetriId);
                    if (!record || !record.antrean_payload || record.antrean_payload.length === 0) {
                        alert("Data payload antrean tidak ditemukan.");
                        return;
                    }

                    let konfirmasi = confirm(
                        `SELESAIKAN ANTREAN REMOTE:\n\n` +
                        `Petugas: ${record.petugas}\n` +
                        `Jumlah Data: ${record.antrean_payload.length} transaksi\n\n` +
                        `Kirim dan masukkan seluruh data yang tertahan ini ke database Supabase sekarang?`
                    );
                    if (!konfirmasi) return;

                    let payloads = record.antrean_payload;
                    let rowsToInsert = [];

                    payloads.forEach(pl => {
                        let cabClean = pl.cabang || (pl.lokasi ? pl.lokasi.replace('/', '').toUpperCase() : null) || record.cabang || 'PM';
                        let itemsList = pl.items || {};
                        let isInternalNonJual = isInternalMutasiAtauGilingPayload(cabClean, pl);
                        let isReturKonsumen = (String(pl.status || '') === 'Masuk' && !isInternalNonJual && Boolean(pl.kode_do_asal || (pl.returMeta && pl.returMeta.kode_do_asal)));
                        for (let pakanName in itemsList) {
                            let detail = pl.detail_items ? pl.detail_items[pakanName] : null;
                            let rawHarga = detail ? (Number(detail.harga) || 0) : 0;
                            let harga = 0;
                            if (String(pl.status || 'Keluar') === 'Keluar' && !isInternalNonJual) {
                                harga = rawHarga;
                            } else if (isReturKonsumen && rawHarga > 0) {
                                harga = rawHarga;
                            }
                            let sat = detail ? (detail.satuan || 'Kg') : 'Kg';
                            let rowIns = {
                                tanggal: pl.tanggal || new Date().toISOString().split('T')[0],
                                waktu_input: new Date().toISOString(),
                                petugas: pl.petugas || record.petugas,
                                cabang: cabClean,
                                status: pl.status || 'Keluar',
                                relasi: pl.relasi || '-',
                                alamat: pl.alamat || '-',
                                ekor: pl.ekor || 0,
                                pakan: pakanName,
                                qty: itemsList[pakanName],
                                satuan: sat,
                                harga_satuan: harga,
                                catatan: pl.catatan || '',
                                blok: pl.blok_penyimpanan || null,
                                hash_str: pl.hashStr ? (pl.hashStr + '_' + pakanName) : null,
                                device_id: pl.device_id || null,
                                po_id: pl.po_id || null,
                                target_batch_id: detail && detail.target_batch_id ? detail.target_batch_id : null,
                                armada: pl.armada || null,
                                trip_id: pl.createdTripId || null,
                                kode_do: (String(pl.status || 'Keluar') === 'Keluar' && !isInternalNonJual) ? (pl.kode_do || null) : null,
                                kode_do_asal: isReturKonsumen ? (pl.kode_do_asal || (pl.returMeta && pl.returMeta.kode_do_asal) || null) : null,
                                tier_harga: detail && detail.tier ? detail.tier : null
                            };
                            if (String(pl.status || '') === 'Masuk' && detail && Number(detail.hpp_satuan) > 0) {
                                rowIns.hpp_satuan = Number(detail.hpp_satuan);
                            }
                            rowsToInsert.push(rowIns);
                        }

                        let ongkirVal = parseFloat(String(pl.ongkir || "0").replace(/[^0-9]/g, ''));
                        if (ongkirVal > 0 && pl.status === "Keluar") {
                            let ritQty = pl.forceRitCount || 1;
                            let ongkirCat = (pl.armada && pl.armada !== 'Ambil Mandiri') ? `[KIRIM ${pl.armada}]` : 'Biaya Pengiriman';
                            rowsToInsert.push({
                                tanggal: pl.tanggal || new Date().toISOString().split('T')[0],
                                waktu_input: new Date().toISOString(),
                                petugas: pl.petugas || record.petugas,
                                cabang: cabClean,
                                status: pl.status || 'Keluar',
                                relasi: pl.relasi || '-',
                                alamat: pl.alamat || '-',
                                ekor: 0,
                                pakan: 'Ongkir Pengiriman',
                                qty: ritQty,
                                satuan: 'Rit',
                                harga_satuan: (ritQty > 1) ? Math.round(ongkirVal / ritQty) : ongkirVal,
                                catatan: ongkirCat,
                                blok: null,
                                hash_str: pl.hashStr ? (pl.hashStr + '_ONGKIR') : null,
                                device_id: pl.device_id || null,
                                po_id: pl.po_id || null,
                                target_batch_id: null,
                                armada: pl.armada || null,
                                trip_id: pl.createdTripId || null,
                                kode_do: (!isInternalNonJual ? (pl.kode_do || null) : null),
                                kode_do_asal: null,
                                tier_harga: null
                            });
                        }
                    });

                    rowsToInsert = normalisasiBatchKeys(rowsToInsert);

                    try {
                        let res = await fetch(`${SUPA_URL}/rest/v1/transaksi_pakan`, {
                            method: 'POST',
                            headers: {
                                'apikey': SUPA_ANON_KEY,
                                'Authorization': `Bearer ${SUPA_ANON_KEY}`,
                                'Content-Type': 'application/json',
                                'Prefer': 'resolution=ignore-duplicates, return=minimal',
                                'x-pin-karyawan': '1234'
                            },
                            body: JSON.stringify(rowsToInsert)
                        });

                        if (!res.ok) throw new Error(await res.text());

                        for (let pl of payloads) {
                            if (pl.returMeta && pl.returMeta.gugurGrosir && typeof terapkanGugurGrosirDOAsal === 'function') {
                                await terapkanGugurGrosirDOAsal(pl.returMeta, pl.tanggal);
                            }
                        }

                        // Update status di telemetri
                        await fetch(`${SUPA_URL}/rest/v1/telemetri_antrean?id=eq.${telemetriId}`, {
                            method: 'PATCH',
                            headers: {
                                'apikey': SUPA_ANON_KEY,
                                'Authorization': `Bearer ${SUPA_ANON_KEY}`,
                                'Content-Type': 'application/json'
                            },
                            body: JSON.stringify({ jumlah_antrean: 0, last_error: null, antrean_payload: [] })
                        });

                        alert("✅ Berhasil! Data macet petugas berhasil diselesaikan dan masuk ke Supabase.");
                        loadRadarPetugas(true);
                    } catch (e) {
                        alert("Gagal menyelesaikan: " + e.message);
                    }
                }

                function paksaSinkronSekarang() {
                    backoffAttemptsPWA = 0;
                    backoffDelayPWA = 1000;
                    let statusText = document.getElementById('pd-status-koneksi-text');
                    if (statusText) statusText.innerText = "Mencoba mengirim antrean sekarang...";
                    prosesAntreanBackground();
                    setTimeout(renderIsiPusatDarurat, 1500);
                }

                function kirimCadanganAntreanWA() {
                    let antrian = JSON.parse(localStorage.getItem('antrian_pakan') || '[]');
                    if (antrian.length === 0) {
                        alert("Tidak ada antrean tertunda untuk dikirim.");
                        return;
                    }

                    let lines = [`*CADANGAN DARURAT ANTREAN PAKAN CBL*`, `Waktu Ekspor: ${new Date().toLocaleString('id-ID')}`, `Total Laporan: ${antrian.length} Data\n`];
                    let counter = 1;

                    antrian.forEach(it => {
                        let payloads = it.isBatch ? it.items : [it];
                        let diag = it.last_error || (payloads[0] && payloads[0].last_error) || null;

                        payloads.forEach(p => {
                            let itemsList = [];
                            if (p.items) {
                                for (let k in p.items) { itemsList.push(`${k}: ${p.items[k]} Kg`); }
                            }
                            lines.push(`${counter}. *${p.relasi || 'Umum'}* (${p.status || 'Keluar'})`);
                            lines.push(`   Tgl: ${p.tanggal || '-'} | Petugas: ${p.petugas || 'Admin'}`);
                            lines.push(`   Barang: ${itemsList.join(', ')}`);
                            if (p.armada) lines.push(`   Armada: ${p.armada}`);
                            if (p.ongkir) lines.push(`   Ongkir: Rp ${p.ongkir}`);
                            if (diag) lines.push(`   Diagnosa: ${diag}`);
                            lines.push(``);
                            counter++;
                        });
                    });

                    let fullText = lines.join('\n');
                    if (navigator.clipboard && navigator.clipboard.writeText) {
                        navigator.clipboard.writeText(fullText);
                    }
                    let waUrl = `https://wa.me/?text=${encodeURIComponent(fullText)}`;
                    window.open(waUrl, '_blank');
                }

                function unduhCadanganAntreanJSON() {
                    let antrian = JSON.parse(localStorage.getItem('antrian_pakan') || '[]');
                    let blackbox = JSON.parse(localStorage.getItem('cbl_blackbox_transaksi') || '[]');
                    let bundle = {
                        waktu_ekspor: new Date().toISOString(),
                        antrian_tertunda: antrian,
                        blackbox_lokal_100: blackbox
                    };
                    let blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
                    let url = URL.createObjectURL(blob);
                    let a = document.createElement('a');
                    a.href = url;
                    a.download = `CADANGAN_ANTREAN_CBL_${new Date().toISOString().split('T')[0]}.json`;
                    a.click();
                    URL.revokeObjectURL(url);
                }

                async function unduhMasterDatabaseSupabase() {
                    if (!navigator.onLine) {
                        alert("Wajib online untuk mengunduh master database dari Supabase!");
                        return;
                    }
                    let btn = document.getElementById('btn-unduh-master-db');
                    let prog = document.getElementById('pd-master-progress');
                    if (btn) btn.disabled = true;

                    try {
                        if (prog) prog.innerText = "Mengambil data Transaksi Pakan...";
                        let tPakan = await fetchSupabaseAll(`${SUPA_URL}/rest/v1/transaksi_pakan?select=*`);

                        if (prog) prog.innerText = "Mengambil data Cashflow & Arus Kas...";
                        let tCashflow = await fetchSupabaseAll(`${SUPA_URL}/rest/v1/cashflow?select=*`);

                        if (prog) prog.innerText = "Mengambil data Trip Armada...";
                        let tTrip = await fetchSupabaseAll(`${SUPA_URL}/rest/v1/trip_pengiriman?select=*`);

                        if (prog) prog.innerText = "Mengambil data Master Relasi...";
                        let tRelasi = await fetchSupabaseAll(`${SUPA_URL}/rest/v1/master_relasi?select=*`);

                        let masterBackup = {
                            nama_perusahaan: "PT Cita Benggala Lestari",
                            tipe: "Master Backup Database Cloud (Full Export)",
                            waktu_ekspor: new Date().toISOString(),
                            total_transaksi_pakan: tPakan.length,
                            total_cashflow: tCashflow.length,
                            total_trip: tTrip.length,
                            total_relasi: tRelasi.length,
                            transaksi_pakan: tPakan,
                            cashflow: tCashflow,
                            trip_pengiriman: tTrip,
                            master_relasi: tRelasi
                        };

                        let blob = new Blob([JSON.stringify(masterBackup, null, 2)], { type: 'application/json' });
                        let url = URL.createObjectURL(blob);
                        let a = document.createElement('a');
                        a.href = url;
                        a.download = `MASTER_BACKUP_CBL_${new Date().toISOString().split('T')[0]}.json`;
                        a.click();
                        URL.revokeObjectURL(url);

                        if (prog) prog.innerHTML = `<span class="material-symbols-outlined" style="font-size:15px; vertical-align:middle; color:#15803d;">check_circle</span> <b>Berhasil!</b> ${tPakan.length} transaksi pakan, ${tCashflow.length} cashflow berhasil di-download.`;
                    } catch (err) {
                        if (prog) prog.innerHTML = `<span style="color:#dc2626;">Gagal unduh master: ${err.message}</span>`;
                    } finally {
                        if (btn) btn.disabled = false;
                    }
                }

                // ========================================================
                // RESTORE DATABASE: METODE SAFE MERGE KHUSUS ADMIN (PIN 1234)
                // ========================================================
                function bukaFilePickerRestore() {
                    let isAdmin = (typeof currentLoggedPin !== 'undefined' && currentLoggedPin === "1234");
                    if (!isAdmin) {
                        let pin = prompt("PERINGATAN KEAMANAN TINGKAT TINGGI!\n\nAnda akan memulihkan data database Supabase.\nMasukkan PIN Admin Pusat untuk melanjutkan:");
                        if (pin !== "1234") {
                            alert("Akses Ditolak: PIN Admin Pusat salah!");
                            return;
                        }
                    }
                    let input = document.getElementById('input-file-restore-db');
                    if (input) input.click();
                }

                async function handlePilihFileRestore(event) {
                    let file = event.target.files && event.target.files[0];
                    if (!file) return;

                    // Reset input agar bisa dipilih ulang
                    event.target.value = '';

                    let prog = document.getElementById('pd-restore-progress');
                    let btn = document.getElementById('btn-restore-master-db');

                    let reader = new FileReader();
                    reader.onload = async function (e) {
                        try {
                            let backupData = JSON.parse(e.target.result);

                            let tPakan = backupData.transaksi_pakan || [];
                            let tCashflow = backupData.cashflow || [];
                            let tTrip = backupData.trip_pengiriman || [];
                            let tRelasi = backupData.master_relasi || [];

                            if (tPakan.length === 0 && tCashflow.length === 0 && tTrip.length === 0 && tRelasi.length === 0) {
                                alert("File JSON tidak dikenali sebagai Master Backup CBL!");
                                return;
                            }

                            let konfirmasi = confirm(
                                `FILE BACKUP DIKENALI:\n\n` +
                                `• Transaksi Pakan: ${tPakan.length} baris\n` +
                                `• Cashflow: ${tCashflow.length} baris\n` +
                                `• Trip Pengiriman: ${tTrip.length} baris\n` +
                                `• Master Relasi: ${tRelasi.length} baris\n\n` +
                                `METODE: Safe Merge (Data yang hilang akan dimasukkan kembali, data yang sudah ada TIDAK AKAN dirusak/dihapus).\n\n` +
                                `Lanjutkan proses pemulihan ke Supabase?`
                            );

                            if (!konfirmasi) return;

                            if (btn) btn.disabled = true;

                            // Helper upload chunk Safe Merge
                            async function uploadChunkSafeMerge(tableName, rows) {
                                if (!rows || rows.length === 0) return;
                                let chunkSize = 50;
                                for (let i = 0; i < rows.length; i += chunkSize) {
                                    let chunk = rows.slice(i, i + chunkSize);
                                    if (prog) prog.innerText = `Memulihkan ${tableName} (${Math.min(i + chunkSize, rows.length)}/${rows.length})...`;

                                    let res = await fetch(`${SUPA_URL}/rest/v1/${tableName}`, {
                                        method: 'POST',
                                        headers: {
                                            'apikey': SUPA_ANON_KEY,
                                            'Authorization': `Bearer ${SUPA_ANON_KEY}`,
                                            'Content-Type': 'application/json',
                                            'Prefer': 'resolution=ignore-duplicates, return=minimal',
                                            'x-pin-karyawan': '1234'
                                        },
                                        body: JSON.stringify(chunk)
                                    });

                                    if (!res.ok) {
                                        let errText = await res.text();
                                        console.warn(`Peringatan restore ${tableName} chunk ${i}:`, errText);
                                    }
                                }
                            }

                            if (prog) prog.innerText = "Memulai pemulihan Relasi...";
                            await uploadChunkSafeMerge('master_relasi', tRelasi);

                            if (prog) prog.innerText = "Memulai pemulihan Trip Pengiriman...";
                            await uploadChunkSafeMerge('trip_pengiriman', tTrip);

                            if (prog) prog.innerText = "Memulai pemulihan Transaksi Pakan...";
                            await uploadChunkSafeMerge('transaksi_pakan', tPakan);

                            if (prog) prog.innerText = "Memulai pemulihan Cashflow...";
                            await uploadChunkSafeMerge('cashflow', tCashflow);

                            if (prog) prog.innerHTML = `<span class="material-symbols-outlined" style="font-size:15px; vertical-align:middle; color:#15803d;">check_circle</span> <b>Pemulihan Berhasil!</b> Seluruh data berhasil dipulihkan secara Safe Merge.`;
                            alert("Sukses! Database berhasil dipulihkan tanpa merusak data yang ada.");
                        } catch (err) {
                            if (prog) prog.innerHTML = `<span style="color:#dc2626;">Gagal pulihkan: ${err.message}</span>`;
                            alert(`Gagal memulihkan database: ${err.message}`);
                        } finally {
                            if (btn) btn.disabled = false;
                        }
                    };
                    reader.readAsText(file);
                }

// ============================================================================
// AUTO-SUM DRAG-SELECT ALA GOOGLE SHEETS UNTUK SEMUA TABEL (JURNAL, PIUTANG, DLL)
// ============================================================================
(function initUniversalTableAutoSumCBL() {
    if (window._cblAutoSumInited) return;
    window._cblAutoSumInited = true;

    let styleEl = document.createElement('style');
    styleEl.textContent = `
        td.cbl-sum-selected, th.cbl-sum-selected {
            background-color: #dbeafe !important;
            outline: 1.5px solid #2563eb !important;
            outline-offset: -1.5px;
        }
        #cbl-autosum-bar {
            position: fixed;
            right: 14px;
            bottom: 74px;
            z-index: 99998;
            background: #dcfce7;
            border: 1.5px solid #16a34a;
            color: #14532d;
            border-radius: 12px;
            padding: 8px 12px;
            box-shadow: 0 8px 24px rgba(15,23,42,0.18);
            display: none;
            align-items: center;
            gap: 10px;
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
            font-size: 12px;
            max-width: calc(100vw - 28px);
            flex-wrap: wrap;
        }
    `;
    document.head.appendChild(styleEl);

    let bar = document.createElement('div');
    bar.id = 'cbl-autosum-bar';
    bar.innerHTML = `
        <div style="display:flex; flex-direction:column; gap:1px;">
            <div id="cbl-autosum-total" style="font-size:13.5px; font-weight:900; color:#15803d;">Jumlah: Rp 0</div>
            <div id="cbl-autosum-meta" style="font-size:10px; font-weight:700; color:#166534;">0 sel · Rata-rata: 0</div>
        </div>
        <div style="display:flex; align-items:center; gap:5px;">
            <button type="button" id="cbl-autosum-copy" style="background:#16a34a; color:#ffffff; border:none; border-radius:7px; padding:5px 9px; font-size:11px; font-weight:800; cursor:pointer;">Copy</button>
            <button type="button" id="cbl-autosum-clear" style="background:#ffffff; color:#166534; border:1px solid #86efac; border-radius:7px; padding:5px 8px; font-size:11px; font-weight:800; cursor:pointer;">✕</button>
        </div>
    `;
    document.addEventListener('DOMContentLoaded', () => {
        if (!document.getElementById('cbl-autosum-bar')) document.body.appendChild(bar);
    });
    if (document.body) document.body.appendChild(bar);

    let selectedCells = new Set();
    let isDragging = false;
    let dragTable = null;
    let startCell = null;
    let lastRawTotal = 0;

    function parseCellNumericCBL(td) {
        if (!td) return null;
        let raw = (td.innerText || td.textContent || '').trim();
        if (!raw || raw === '-' || raw === '—') return null;
        if (/^\d{1,4}[\/\-]\d{1,2}([\/\-]\d{2,4})?$/.test(raw)) return null;
        if (/^\d{1,2}:\d{2}/.test(raw)) return null;
        let isRp = /rp/i.test(raw);
        let isKg = /\bkg\b/i.test(raw);
        let isNeg = raw.startsWith('-') || (raw.startsWith('(') && raw.endsWith(')')) || /-\s*rp/i.test(raw);
        let cleaned = raw.replace(/rp/ig, '').replace(/kg|sak|rit|km|org/ig, '').replace(/[()+\s]/g, '');
        let m = cleaned.match(/-?\d[\d.,]*/);
        if (!m) return null;
        let numStr = m[0].replace(/^-/, '');
        if (numStr.includes('.') && numStr.includes(',')) {
            numStr = numStr.replace(/\./g, '').replace(',', '.');
        } else if (numStr.includes('.')) {
            let parts = numStr.split('.');
            if (parts.every((p, idx) => idx === 0 ? p.length <= 3 : p.length === 3)) {
                numStr = numStr.replace(/\./g, '');
            }
        } else if (numStr.includes(',')) {
            numStr = numStr.replace(',', '.');
        }
        let val = parseFloat(numStr);
        if (isNaN(val)) return null;
        if (isNeg && val > 0) val = -val;
        return { val, isRp, isKg };
    }

    function clearSelection() {
        selectedCells.forEach(td => td.classList.remove('cbl-sum-selected'));
        selectedCells.clear();
        bar.style.display = 'none';
    }

    function updateSumBar() {
        if (selectedCells.size === 0) {
            bar.style.display = 'none';
            return;
        }
        let sum = 0;
        let numCount = 0;
        let rpCount = 0;
        let kgCount = 0;
        selectedCells.forEach(td => {
            let parsed = parseCellNumericCBL(td);
            if (parsed !== null) {
                sum += parsed.val;
                numCount++;
                if (parsed.isRp) rpCount++;
                if (parsed.isKg) kgCount++;
            }
        });
        if (numCount === 0) {
            bar.style.display = 'none';
            return;
        }
        lastRawTotal = Math.round(sum * 100) / 100;
        let avg = numCount > 0 ? (sum / numCount) : 0;
        let nf = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 });
        let prefix = rpCount >= Math.ceil(numCount / 2) ? 'Rp ' : '';
        let suffix = (!prefix && kgCount >= Math.ceil(numCount / 2)) ? ' Kg' : '';
        let fmt = (v) => (v < 0 ? `-${prefix}${nf.format(Math.abs(v))}${suffix}` : `${prefix}${nf.format(v)}${suffix}`);

        document.getElementById('cbl-autosum-total').innerText = `Jumlah: ${fmt(lastRawTotal)}`;
        document.getElementById('cbl-autosum-meta').innerText = `${numCount} sel angka · Rata-rata: ${fmt(Math.round(avg * 10) / 10)}`;
        bar.style.display = 'flex';
    }

    function getCellPos(td) {
        let tr = td.closest('tr');
        let table = td.closest('table');
        if (!tr || !table) return null;
        let rows = Array.from(table.querySelectorAll('tr'));
        let rIdx = rows.indexOf(tr);
        let cIdx = Array.from(tr.children).indexOf(td);
        return { table, rIdx, cIdx, rows };
    }

    function selectRectRange(tdA, tdB, additive) {
        let pA = getCellPos(tdA);
        let pB = getCellPos(tdB);
        if (!pA || !pB || pA.table !== pB.table) return;
        if (!additive) {
            selectedCells.forEach(td => td.classList.remove('cbl-sum-selected'));
            selectedCells.clear();
        }
        let rMin = Math.min(pA.rIdx, pB.rIdx), rMax = Math.max(pA.rIdx, pB.rIdx);
        let cMin = Math.min(pA.cIdx, pB.cIdx), cMax = Math.max(pA.cIdx, pB.cIdx);
        for (let r = rMin; r <= rMax; r++) {
            let row = pA.rows[r];
            if (!row) continue;
            for (let c = cMin; c <= cMax; c++) {
                let cell = row.children[c];
                if (cell && cell.tagName === 'TD') {
                    cell.classList.add('cbl-sum-selected');
                    selectedCells.add(cell);
                }
            }
        }
        updateSumBar();
    }

    document.addEventListener('mousedown', (e) => {
        if (e.button !== 0) return;
        if (e.target.closest('#cbl-autosum-bar')) return;
        let td = e.target.closest('table td');
        if (!td || e.target.closest('button, a, input, select, textarea, label')) {
            if (!e.ctrlKey && !e.metaKey && !e.shiftKey && selectedCells.size > 0) clearSelection();
            return;
        }
        if (e.shiftKey && startCell && startCell.closest('table') === td.closest('table')) {
            e.preventDefault();
            selectRectRange(startCell, td, false);
            return;
        }
        if (e.ctrlKey || e.metaKey) {
            e.preventDefault();
            if (selectedCells.has(td)) {
                td.classList.remove('cbl-sum-selected');
                selectedCells.delete(td);
            } else {
                td.classList.add('cbl-sum-selected');
                selectedCells.add(td);
                startCell = td;
            }
            updateSumBar();
            return;
        }
        isDragging = true;
        startCell = td;
        dragTable = td.closest('table');
    });

    document.addEventListener('mouseover', (e) => {
        if (!isDragging || !startCell) return;
        let td = e.target.closest('table td');
        if (!td || td.closest('table') !== dragTable) return;
        if (td !== startCell || selectedCells.size > 0) {
            window.getSelection()?.removeAllRanges();
            selectRectRange(startCell, td, false);
        }
    });

    document.addEventListener('mouseup', () => {
        isDragging = false;
        dragTable = null;
    });

    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && selectedCells.size > 0) clearSelection();
    });

    bar.querySelector('#cbl-autosum-clear')?.addEventListener('click', clearSelection);
    bar.querySelector('#cbl-autosum-copy')?.addEventListener('click', () => {
        let txt = String(lastRawTotal);
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(txt).catch(() => {});
        }
        let btnC = document.getElementById('cbl-autosum-copy');
        if (btnC) {
            btnC.innerText = 'Tersalin!';
            setTimeout(() => { btnC.innerText = 'Copy'; }, 1200);
        }
    });
})();
