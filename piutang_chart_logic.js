// =============================================================================
// MODUL GRAFIK TREN PIUTANG PER KONSUMEN (COMBO CHART: PENGAMBILAN, MASUK, SALDO)
// =============================================================================

(function () {
    let chartPiutangKonsumenInstance = null;
    let grafikKonsumenAktif = "";
    let grafikRentangAktif = 30; // 15, 30, 90, 180, atau 'custom'
    let grafikRequestSeq = 0;
    window._cacheGrafikPiutang = window._cacheGrafikPiutang || {};

    function formatRupiahSingkat(val) {
        let abs = Math.abs(val);
        let sign = val < 0 ? '-' : '';
        if (abs >= 1e9) return sign + (abs / 1e9).toFixed(1).replace(/\.0$/, '') + ' M';
        if (abs >= 1e6) return sign + (abs / 1e6).toFixed(1).replace(/\.0$/, '') + ' jt';
        if (abs >= 1e3) return sign + Math.round(abs / 1e3) + ' rb';
        return sign + Math.round(abs);
    }

    function formatDateYMD(dateObj) {
        let y = dateObj.getFullYear();
        let m = String(dateObj.getMonth() + 1).padStart(2, '0');
        let d = String(dateObj.getDate()).padStart(2, '0');
        return `${y}-${m}-${d}`;
    }

    function ensureModalGrafikPiutang() {
        if (document.getElementById('modal-grafik-piutang')) return;
        let overlay = document.createElement('div');
        overlay.id = 'modal-grafik-piutang';
        overlay.className = 'hidden';
        overlay.style.cssText = 'position:fixed; inset:0; background:rgba(15,23,42,0.6); z-index:9999; display:flex; align-items:center; justify-content:center; padding:12px; box-sizing:border-box;';
        overlay.addEventListener('click', function (e) {
            if (e.target === overlay) tutupGrafikPiutangKonsumen();
        });

        overlay.innerHTML = `
            <div style="background:#fff; width:100%; max-width:680px; max-height:92vh; overflow-y:auto; border-radius:14px; box-shadow:0 20px 50px rgba(0,0,0,0.28); padding:16px; box-sizing:border-box;">
                <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:10px; border-bottom:1px solid #e2e8f0; padding-bottom:10px; margin-bottom:12px;">
                    <div>
                        <div style="font-size:11px; color:#64748b; font-weight:600; text-transform:uppercase; letter-spacing:0.4px;">Grafik Arus &amp; Saldo Piutang</div>
                        <h3 id="gpk-nama-konsumen" style="margin:2px 0 0 0; font-size:16px; color:#1a5c40;">-</h3>
                    </div>
                    <button type="button" onclick="tutupGrafikPiutangKonsumen()" style="border:none; background:#f1f5f9; color:#334155; width:30px; height:30px; border-radius:8px; font-size:18px; font-weight:bold; cursor:pointer; line-height:1;">&times;</button>
                </div>

                <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap; margin-bottom:8px;">
                    <div id="gpk-subtitle" style="font-size:11px; color:#64748b;">Menghitung tren piutang...</div>
                    <div style="display:flex; gap:4px; background:#f1f5f9; padding:3px; border-radius:8px;">
                        <button type="button" id="gpk-btn-15" onclick="gantiRentangGrafikPiutang(15)" style="border:none; padding:4px 9px; border-radius:6px; font-size:11px; font-weight:bold; cursor:pointer; background:transparent; color:#64748b;">15 Hari</button>
                        <button type="button" id="gpk-btn-30" onclick="gantiRentangGrafikPiutang(30)" style="border:none; padding:4px 9px; border-radius:6px; font-size:11px; font-weight:bold; cursor:pointer; background:#1a5c40; color:#fff;">30 Hari</button>
                        <button type="button" id="gpk-btn-90" onclick="gantiRentangGrafikPiutang(90)" style="border:none; padding:4px 9px; border-radius:6px; font-size:11px; font-weight:bold; cursor:pointer; background:transparent; color:#64748b;">90 Hari</button>
                        <button type="button" id="gpk-btn-180" onclick="gantiRentangGrafikPiutang(180)" style="border:none; padding:4px 9px; border-radius:6px; font-size:11px; font-weight:bold; cursor:pointer; background:transparent; color:#64748b;">6 Bulan</button>
                    </div>
                </div>

                <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap; background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:7px 10px; margin-bottom:12px;">
                    <span style="font-size:10px; font-weight:600; color:#475569;">Custom Tanggal:</span>
                    <input type="date" id="gpk-tgl-mulai" style="padding:4px 6px; border:1px solid #cbd5e1; border-radius:6px; font-size:11px; margin:0; width:auto; background:#fff;">
                    <span style="font-size:11px; color:#64748b;">s.d.</span>
                    <input type="date" id="gpk-tgl-akhir" style="padding:4px 6px; border:1px solid #cbd5e1; border-radius:6px; font-size:11px; margin:0; width:auto; background:#fff;">
                    <button type="button" onclick="terapkanRentangCustomGrafikPiutang()" style="border:none; background:#1a5c40; color:#fff; padding:5px 10px; border-radius:6px; font-size:11px; font-weight:bold; cursor:pointer;">Terapkan</button>
                </div>

                <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(125px, 1fr)); gap:8px; margin-bottom:10px;">
                    <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:8px; text-align:center;">
                        <div style="font-size:10px; color:#64748b; font-weight:600;">Saldo Awal Periode</div>
                        <div id="gpk-kpi-awal" style="font-size:12px; font-weight:bold; color:#334155; margin-top:2px;">Rp 0</div>
                    </div>
                    <div style="background:#fff7ed; border:1px solid #fed7aa; border-radius:8px; padding:8px; text-align:center;">
                        <div style="font-size:10px; color:#9a3412; font-weight:600;">Total Pengambilan</div>
                        <div id="gpk-kpi-tagihan" style="font-size:12px; font-weight:bold; color:#c2410c; margin-top:2px;">Rp 0</div>
                    </div>
                    <div style="background:#f0fdf4; border:1px solid #bbf7d0; border-radius:8px; padding:8px; text-align:center;">
                        <div style="font-size:10px; color:#166534; font-weight:600;">Total Uang Masuk</div>
                        <div id="gpk-kpi-bayar" style="font-size:12px; font-weight:bold; color:#15803d; margin-top:2px;">Rp 0</div>
                    </div>
                    <div style="background:#eff6ff; border:1px solid #bfdbfe; border-radius:8px; padding:8px; text-align:center;">
                        <div id="gpk-kpi-akhir-label" style="font-size:10px; color:#1e40af; font-weight:600;">Saldo Saat Ini</div>
                        <div id="gpk-kpi-akhir" style="font-size:12px; font-weight:bold; color:#1d4ed8; margin-top:2px;">Rp 0</div>
                    </div>
                </div>

                <div id="gpk-banner" style="font-size:11px; padding:8px 10px; border-radius:8px; background:#f1f5f9; color:#475569; margin-bottom:12px; line-height:1.4;">
                    Memuat data transaksi...
                </div>

                <div id="gpk-loader" class="hidden" style="text-align:center; padding:45px 10px; font-size:12px; color:#FEA405;">
                    <span class="material-symbols-outlined icon-spin" style="font-size:20px; vertical-align:middle;">sync</span> Menarik riwayat mutasi...
                </div>

                <div id="gpk-chart-wrap" style="height:270px; position:relative;">
                    <canvas id="canvasGrafikPiutangKonsumen"></canvas>
                </div>
            </div>
        `;
        document.body.appendChild(overlay);
    }

    function updateTombolRentang(hari) {
        [15, 30, 90, 180].forEach(h => {
            let btn = document.getElementById('gpk-btn-' + h);
            if (!btn) return;
            btn.style.background = (h === hari) ? '#1a5c40' : 'transparent';
            btn.style.color = (h === hari) ? '#fff' : '#64748b';
        });
    }

    function parseRowsToEvents(rows) {
        let events = [];
        (rows || []).forEach(row => {
            let namaPkn = row.pakan_kategori || 'Pakan';
            let statusMutasi = String(row.status || '').toLowerCase();
            let jenisMutasi = String(row.jenis_mutasi || '').toLowerCase();
            let nominalUniversal = parseFloat(row.nominal) || parseFloat(row.tagihan) || parseFloat(row.pembayaran) || 0;
            let qtyFisik = parseFloat(row.qty) || 0;
            let isBayar = jenisMutasi === 'pembayaran' || namaPkn.toLowerCase().includes('bayar');
            let isReturBarang = (jenisMutasi === 'retur barang') || statusMutasi.includes('retur') || (isBayar && qtyFisik > 0 && !namaPkn.toLowerCase().includes('bayar'));
            let nominal = Math.abs(nominalUniversal);
            if (nominal <= 0 || !row.tanggal) return;

            events.push({
                tgl: String(row.tanggal).slice(0, 10),
                tagihan: (isBayar || isReturBarang) ? 0 : nominal,
                bayar: (isBayar || isReturBarang) ? nominal : 0
            });
        });
        return events;
    }

    function buildBuckets(events, spanDays, startDate, endDate) {
        let namaBln = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
        let buckets = [];

        if (spanDays <= 45) {
            // Kelompokkan per tanggal transaksi agar rapi & detail
            let mapTgl = {};
            events.forEach(ev => {
                if (!mapTgl[ev.tgl]) mapTgl[ev.tgl] = { key: ev.tgl, tagihan: 0, bayar: 0 };
                mapTgl[ev.tgl].tagihan += ev.tagihan;
                mapTgl[ev.tgl].bayar += ev.bayar;
            });
            let sorted = Object.values(mapTgl).sort((a, b) => a.key.localeCompare(b.key));
            sorted.forEach(item => {
                let p = item.key.split('-');
                let lbl = p.length === 3 ? `${p[2]}/${p[1]}` : item.key;
                buckets.push({ label: lbl, tagihan: item.tagihan, bayar: item.bayar });
            });
        } else if (spanDays <= 120) {
            // Kelompokkan per siklus 15 hari sesuai jatuh tempo CBL
            let totalSlots = Math.max(1, Math.ceil((spanDays + 1) / 15));
            for (let i = 0; i < totalSlots; i++) {
                let bStart = new Date(startDate);
                bStart.setDate(startDate.getDate() + i * 15);
                if (bStart > endDate) break;
                let bEnd = new Date(startDate);
                bEnd.setDate(startDate.getDate() + (i + 1) * 15 - 1);
                if (i === totalSlots - 1 || bEnd > endDate) bEnd = new Date(endDate);

                let lbl = `${String(bStart.getDate()).padStart(2, '0')}/${String(bStart.getMonth() + 1).padStart(2, '0')}-${String(bEnd.getDate()).padStart(2, '0')}/${String(bEnd.getMonth() + 1).padStart(2, '0')}`;
                buckets.push({
                    label: lbl,
                    startStr: formatDateYMD(bStart),
                    endStr: formatDateYMD(bEnd),
                    tagihan: 0,
                    bayar: 0
                });
            }
            events.forEach(ev => {
                let target = buckets.find(b => ev.tgl >= b.startStr && ev.tgl <= b.endStr) || buckets[buckets.length - 1];
                if (target) {
                    target.tagihan += ev.tagihan;
                    target.bayar += ev.bayar;
                }
            });
        } else {
            // Rentang panjang (>120 hari): kelompokkan per bulan kalender
            let cursor = new Date(startDate.getFullYear(), startDate.getMonth(), 1);
            let endMonth = new Date(endDate.getFullYear(), endDate.getMonth(), 1);
            let mapBln = {};
            while (cursor <= endMonth) {
                let key = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}`;
                let lbl = `${namaBln[cursor.getMonth()]} ${String(cursor.getFullYear()).slice(-2)}`;
                let obj = { key: key, label: lbl, tagihan: 0, bayar: 0 };
                buckets.push(obj);
                mapBln[key] = obj;
                cursor.setMonth(cursor.getMonth() + 1);
            }
            events.forEach(ev => {
                let key = ev.tgl.slice(0, 7);
                if (mapBln[key]) {
                    mapBln[key].tagihan += ev.tagihan;
                    mapBln[key].bayar += ev.bayar;
                }
            });
        }

        return buckets;
    }

    function renderGrafikDariRows(namaKonsumen, modeRentang, rows, startDate, endDate, todayDate) {
        let nf = new Intl.NumberFormat('id-ID');
        let dKonsumen = (typeof dataPiutangLokal !== 'undefined' && dataPiutangLokal[namaKonsumen]) ? dataPiutangLokal[namaKonsumen] : null;
        let saldoHariIni = dKonsumen ? (dKonsumen.total_sisa !== undefined ? dKonsumen.total_sisa : (dKonsumen.total || 0)) : 0;

        let startStr = formatDateYMD(startDate);
        let endStr = formatDateYMD(endDate);
        let todayStr = formatDateYMD(todayDate);

        let allEvents = parseRowsToEvents(rows);
        let eventsInRange = [];
        let totalTagihan = 0;
        let totalBayar = 0;
        let netSetelahEnd = 0;

        allEvents.forEach(ev => {
            if (ev.tgl >= startStr && ev.tgl <= endStr) {
                eventsInRange.push(ev);
                totalTagihan += ev.tagihan;
                totalBayar += ev.bayar;
            } else if (ev.tgl > endStr) {
                netSetelahEnd += (ev.tagihan - ev.bayar);
            }
        });

        let rawNet = totalTagihan - totalBayar;
        // Hitung mundur dari saldo hari ini DB agar saldo awal & saldo akhir periode 100% akurat
        let saldoAkhirPeriode = saldoHariIni - netSetelahEnd;
        let saldoAwal = saldoAkhirPeriode - rawNet;
        let deltaEfektif = Math.max(0, saldoAkhirPeriode) - Math.max(0, saldoAwal);

        // Update KPI cards
        let fmtSaldo = (v) => v < 0 ? `-Rp ${nf.format(Math.round(Math.abs(v)))}` : `Rp ${nf.format(Math.round(v))}`;
        let elAwal = document.getElementById('gpk-kpi-awal');
        let elTag = document.getElementById('gpk-kpi-tagihan');
        let elByr = document.getElementById('gpk-kpi-bayar');
        let elAkhir = document.getElementById('gpk-kpi-akhir');
        let elAkhirLabel = document.getElementById('gpk-kpi-akhir-label');
        let elSub = document.getElementById('gpk-subtitle');
        let elBanner = document.getElementById('gpk-banner');

        if (elAwal) elAwal.innerText = fmtSaldo(saldoAwal);
        if (elTag) elTag.innerText = `Rp ${nf.format(Math.round(totalTagihan))}`;
        if (elByr) elByr.innerText = `Rp ${nf.format(Math.round(totalBayar))}`;
        if (elAkhir) elAkhir.innerText = fmtSaldo(saldoAkhirPeriode);
        if (elAkhirLabel) elAkhirLabel.innerText = (endStr === todayStr) ? 'Saldo Saat Ini' : 'Saldo Akhir Periode';

        let spanDays = Math.max(0, Math.round((endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24)));
        let labelPeriode = modeRentang === 'custom'
            ? `periode terpilih (${spanDays + 1} hari)`
            : (modeRentang === 180 ? '6 bulan terakhir' : `${modeRentang} hari terakhir`);
        if (elSub) {
            elSub.innerText = `Periode ${startStr.split('-').reverse().join('/')} s.d. ${endStr.split('-').reverse().join('/')}`;
        }

        if (elBanner) {
            let rasio = totalTagihan > 0 ? Math.round((totalBayar / totalTagihan) * 100) : (totalBayar > 0 ? 100 : 0);
            let rincianArus = `Pengambilan <b>Rp ${nf.format(Math.round(totalTagihan))}</b> − Uang Masuk <b>Rp ${nf.format(Math.round(totalBayar))}</b>`;
            if (deltaEfektif > 0) {
                elBanner.style.background = '#ffebee';
                elBanner.style.color = '#b71c1c';
                elBanner.innerHTML = `${rincianArus} → Piutang bertambah <b>+Rp ${nf.format(Math.round(deltaEfektif))}</b> dalam ${labelPeriode}. Minimal uang masuk <b>Rp ${nf.format(Math.round(deltaEfektif))}</b> agar impas (rasio bayar: <b>${rasio}%</b>).`;
            } else if (deltaEfektif < 0) {
                elBanner.style.background = '#e8f5e9';
                elBanner.style.color = '#1b5e20';
                elBanner.innerHTML = `${rincianArus} → Piutang menyusut <b>-Rp ${nf.format(Math.round(Math.abs(deltaEfektif)))}</b> dalam ${labelPeriode} (rasio bayar: <b>${rasio}%</b>).`;
            } else if (saldoAkhirPeriode <= 0) {
                elBanner.style.background = '#f0fdf4';
                elBanner.style.color = '#166534';
                elBanner.innerHTML = saldoAkhirPeriode < 0
                    ? `${rincianArus} · Status akhir periode <b>Deposit / Lebih Bayar (Rp ${nf.format(Math.round(Math.abs(saldoAkhirPeriode)))})</b>.`
                    : `${rincianArus} · Status akhir periode <b>Lunas (Rp 0)</b>.`;
            } else {
                elBanner.style.background = '#f1f5f9';
                elBanner.style.color = '#475569';
                elBanner.innerHTML = `${rincianArus} → Saldo piutang <b>stabil (impas)</b> dalam ${labelPeriode}.`;
            }
        }

        // Susun data grafik dengan titik awal "Saldo Awal"
        let buckets = buildBuckets(eventsInRange, spanDays, startDate, endDate);
        let labels = ['Saldo Awal'];
        let dataTagihan = [0];
        let dataBayar = [0];
        let dataSaldo = [Math.round(saldoAwal)];

        let runningSaldo = saldoAwal;
        buckets.forEach(b => {
            runningSaldo += (b.tagihan - b.bayar);
            labels.push(b.label);
            dataTagihan.push(Math.round(b.tagihan));
            dataBayar.push(Math.round(b.bayar));
            dataSaldo.push(Math.round(runningSaldo));
        });

        // Jika tidak ada transaksi sama sekali dalam rentang tsb, tambah titik akhir agar garis saldo tetap terlihat rata
        if (buckets.length === 0) {
            labels.push(endStr === todayStr ? 'Hari Ini' : endStr.split('-').reverse().slice(0, 2).join('/'));
            dataTagihan.push(0);
            dataBayar.push(0);
            dataSaldo.push(Math.round(saldoAkhirPeriode));
        }

        let loader = document.getElementById('gpk-loader');
        let wrap = document.getElementById('gpk-chart-wrap');
        if (loader) loader.classList.add('hidden');
        if (wrap) wrap.classList.remove('hidden');

        if (chartPiutangKonsumenInstance) {
            chartPiutangKonsumenInstance.destroy();
            chartPiutangKonsumenInstance = null;
        }

        let canvas = document.getElementById('canvasGrafikPiutangKonsumen');
        if (!canvas) return;
        let ctx = canvas.getContext('2d');

        chartPiutangKonsumenInstance = new Chart(ctx, {
            type: 'line',
            data: {
                labels: labels,
                datasets: [
                    {
                        label: 'Uang Masuk',
                        data: dataBayar,
                        borderColor: '#16a34a',
                        backgroundColor: '#16a34a',
                        tension: 0.3,
                        fill: false,
                        borderWidth: 2,
                        pointRadius: 2.5,
                        pointHoverRadius: 5,
                        yAxisID: 'yUtama',
                        order: 2
                    },
                    {
                        label: 'Pengambilan',
                        data: dataTagihan,
                        borderColor: '#2563eb',
                        backgroundColor: '#2563eb',
                        tension: 0.3,
                        fill: false,
                        borderWidth: 2,
                        pointRadius: 2.5,
                        pointHoverRadius: 5,
                        yAxisID: 'yUtama',
                        order: 3
                    },
                    {
                        label: 'Saldo Akumulasi',
                        data: dataSaldo,
                        borderColor: '#f59e0b',
                        backgroundColor: 'rgba(245, 158, 11, 0.12)',
                        tension: 0.3,
                        fill: true,
                        borderWidth: 2,
                        pointRadius: 0,
                        pointHoverRadius: 4,
                        borderDash: [4, 4],
                        yAxisID: 'yKanan',
                        order: 1
                    }
                ]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                interaction: { mode: 'index', intersect: false },
                plugins: {
                    legend: {
                        position: 'bottom',
                        labels: { boxWidth: 12, font: { size: 10 } }
                    },
                    datalabels: { display: false },
                    tooltip: {
                        callbacks: {
                            label: function (context) {
                                let v = context.raw || 0;
                                let prefix = v < 0 ? '-Rp ' : 'Rp ';
                                return `${context.dataset.label}: ${prefix}${nf.format(Math.abs(v))}`;
                            }
                        }
                    }
                },
                scales: {
                    x: {
                        ticks: { font: { size: 9.5 }, maxRotation: 45, minRotation: 0 }
                    },
                    yUtama: {
                        type: 'linear',
                        position: 'left',
                        beginAtZero: true,
                        ticks: {
                            font: { size: 9 },
                            callback: (val) => formatRupiahSingkat(val)
                        }
                    },
                    yKanan: {
                        type: 'linear',
                        position: 'right',
                        grid: { drawOnChartArea: false },
                        ticks: {
                            font: { size: 9 },
                            color: '#d97706',
                            callback: (val) => formatRupiahSingkat(val)
                        }
                    }
                }
            }
        });
    }

    async function muatGrafikPiutangRange(namaKonsumen, modeRentang, startDate, endDate) {
        grafikKonsumenAktif = namaKonsumen;
        grafikRentangAktif = modeRentang;
        updateTombolRentang(modeRentang);

        let reqId = ++grafikRequestSeq;
        let elNama = document.getElementById('gpk-nama-konsumen');
        if (elNama) elNama.innerText = namaKonsumen;

        let todayDate = new Date();
        todayDate.setHours(0, 0, 0, 0);

        let startDateStr = formatDateYMD(startDate);
        let endDateStr = formatDateYMD(endDate);

        let inputMulai = document.getElementById('gpk-tgl-mulai');
        let inputAkhir = document.getElementById('gpk-tgl-akhir');
        if (inputMulai) inputMulai.value = startDateStr;
        if (inputAkhir) inputAkhir.value = endDateStr;

        // Cache berbasis konsumen + startDate (karena kita selalu fetch dari startDate s.d. hari ini)
        let cacheKey = `${namaKonsumen}||from:${startDateStr}`;
        if (window._cacheGrafikPiutang[cacheKey]) {
            renderGrafikDariRows(namaKonsumen, modeRentang, window._cacheGrafikPiutang[cacheKey], startDate, endDate, todayDate);
            return;
        }

        let loader = document.getElementById('gpk-loader');
        let wrap = document.getElementById('gpk-chart-wrap');
        if (loader) {
            loader.innerHTML = `<span class="material-symbols-outlined icon-spin" style="font-size:20px; vertical-align:middle;">sync</span> Menarik riwayat mutasi...`;
            loader.classList.remove('hidden');
        }
        if (wrap) wrap.classList.add('hidden');

        if (!navigator.onLine) {
            if (loader) loader.innerHTML = `<span style="color:#c62828;">Offline — butuh koneksi internet untuk memuat grafik mutasi.</span>`;
            return;
        }

        try {
            let url = `${SUPA_URL}/rest/v1/view_mutasi_piutang_detail?relasi=eq.${encodeURIComponent(namaKonsumen)}&tanggal=gte.${startDateStr}&order=tanggal.asc`;
            let rows = await fetchSupabaseAll(url);
            if (rows && rows.error) throw new Error(rows.message || 'Gagal memuat mutasi');
            window._cacheGrafikPiutang[cacheKey] = rows || [];
            if (reqId === grafikRequestSeq) {
                renderGrafikDariRows(namaKonsumen, modeRentang, rows || [], startDate, endDate, todayDate);
            }
        } catch (err) {
            console.error('Gagal memuat grafik piutang konsumen:', err);
            if (loader && reqId === grafikRequestSeq) {
                loader.classList.remove('hidden');
                loader.innerHTML = `<span style="color:#c62828;">Gagal memuat data grafik: ${err.message}</span>`;
            }
        }
    }

    function muatGrafikPiutang(namaKonsumen, rentangHari) {
        let todayDate = new Date();
        todayDate.setHours(0, 0, 0, 0);
        let startDate = new Date(todayDate);
        startDate.setDate(todayDate.getDate() - rentangHari);
        muatGrafikPiutangRange(namaKonsumen, rentangHari, startDate, todayDate);
    }

    window.bukaGrafikPiutangKonsumen = function (namaKonsumen, event) {
        if (event && typeof event.stopPropagation === 'function') event.stopPropagation();
        ensureModalGrafikPiutang();
        let modal = document.getElementById('modal-grafik-piutang');
        if (modal) modal.classList.remove('hidden');

        if (window._customDeltaGlobal && window._customDeltaGlobal.startDate && window._customDeltaGlobal.endDate) {
            muatGrafikPiutangRange(namaKonsumen, 'custom', window._customDeltaGlobal.startDate, window._customDeltaGlobal.endDate);
            return;
        }
        let rentangAwal = (typeof periodeDeltaPiutang !== 'undefined' && (periodeDeltaPiutang === 15 || periodeDeltaPiutang === 30))
            ? periodeDeltaPiutang
            : 30;
        muatGrafikPiutang(namaKonsumen, rentangAwal);
    };

    window.gantiRentangGrafikPiutang = function (hari) {
        if (!grafikKonsumenAktif) return;
        muatGrafikPiutang(grafikKonsumenAktif, hari);
    };

    window.terapkanRentangCustomGrafikPiutang = function () {
        if (!grafikKonsumenAktif) return;
        let mulaiVal = document.getElementById('gpk-tgl-mulai')?.value;
        let akhirVal = document.getElementById('gpk-tgl-akhir')?.value;
        if (!mulaiVal || !akhirVal) {
            alert('Pilih tanggal mulai dan tanggal akhir terlebih dahulu.');
            return;
        }
        let pM = mulaiVal.split('-');
        let pA = akhirVal.split('-');
        let dMulai = new Date(pM[0], pM[1] - 1, pM[2]); dMulai.setHours(0, 0, 0, 0);
        let dAkhir = new Date(pA[0], pA[1] - 1, pA[2]); dAkhir.setHours(0, 0, 0, 0);
        if (dMulai > dAkhir) {
            alert('Tanggal mulai tidak boleh lebih besar dari tanggal akhir.');
            return;
        }
        muatGrafikPiutangRange(grafikKonsumenAktif, 'custom', dMulai, dAkhir);
    };

    // =========================================================================
    // CUSTOM RENTANG TANGGAL GLOBAL UNTUK CARD & TABEL "ARUS & DELTA PIUTANG"
    // =========================================================================
    window._cacheDeltaGlobalRows = window._cacheDeltaGlobalRows || {};

    window.terapkanCustomDeltaGlobal = async function () {
        let mulaiVal = document.getElementById('delta-tgl-mulai')?.value;
        let akhirVal = document.getElementById('delta-tgl-akhir')?.value;
        if (!mulaiVal || !akhirVal) {
            alert('Pilih tanggal mulai dan tanggal akhir terlebih dahulu.');
            return;
        }
        let pM = mulaiVal.split('-');
        let pA = akhirVal.split('-');
        let dMulai = new Date(pM[0], pM[1] - 1, pM[2]); dMulai.setHours(0, 0, 0, 0);
        let dAkhir = new Date(pA[0], pA[1] - 1, pA[2]); dAkhir.setHours(0, 0, 0, 0);
        if (dMulai > dAkhir) {
            alert('Tanggal mulai tidak boleh lebih besar dari tanggal akhir.');
            return;
        }

        let btnApply = document.getElementById('btn-delta-custom-apply');
        let btn15 = document.getElementById('btn-delta-15');
        let btn30 = document.getElementById('btn-delta-30');
        if (btn15) { btn15.style.background = 'transparent'; btn15.style.color = '#64748b'; }
        if (btn30) { btn30.style.background = 'transparent'; btn30.style.color = '#64748b'; }
        if (btnApply) { btnApply.disabled = true; btnApply.innerText = 'Memuat...'; }

        try {
            let rows = window._cacheDeltaGlobalRows[mulaiVal];
            if (!rows) {
                if (!navigator.onLine) {
                    throw new Error('Offline — butuh koneksi internet untuk tarik mutasi rentang custom.');
                }
                let url = `${SUPA_URL}/rest/v1/view_mutasi_piutang_detail?tanggal=gte.${mulaiVal}&order=tanggal.asc`;
                rows = await fetchSupabaseAll(url);
                if (rows && rows.error) throw new Error(rows.message || 'Gagal memuat data mutasi');
                window._cacheDeltaGlobalRows[mulaiVal] = rows || [];
            }

            // Kelompokkan arus per relasi untuk [mulaiVal, akhirVal] + arus setelah akhirVal
            let agg = {};
            (rows || []).forEach(row => {
                let rel = row.relasi;
                if (!rel || !row.tanggal) return;
                let tgl = String(row.tanggal).slice(0, 10);
                let namaPkn = row.pakan_kategori || 'Pakan';
                let statusMutasi = String(row.status || '').toLowerCase();
                let jenisMutasi = String(row.jenis_mutasi || '').toLowerCase();
                let nominalUniversal = parseFloat(row.nominal) || parseFloat(row.tagihan) || parseFloat(row.pembayaran) || 0;
                let qtyFisik = parseFloat(row.qty) || 0;
                let isBayar = jenisMutasi === 'pembayaran' || namaPkn.toLowerCase().includes('bayar');
                let isReturBarang = (jenisMutasi === 'retur barang') || statusMutasi.includes('retur') || (isBayar && qtyFisik > 0 && !namaPkn.toLowerCase().includes('bayar'));
                let nom = Math.abs(nominalUniversal);
                if (nom <= 0) return;

                if (!agg[rel]) agg[rel] = { tagihan: 0, bayar: 0, netAfter: 0 };
                if (tgl >= mulaiVal && tgl <= akhirVal) {
                    if (isBayar || isReturBarang) agg[rel].bayar += nom;
                    else agg[rel].tagihan += nom;
                } else if (tgl > akhirVal) {
                    if (isBayar || isReturBarang) agg[rel].netAfter -= nom;
                    else agg[rel].netAfter += nom;
                }
            });

            // Hitung delta efektif per konsumen (deposit-aware & hitung mundur dari saldo hari ini)
            let mapHasil = {};
            let semuaKonsumen = (typeof dataPiutangLokal !== 'undefined' && dataPiutangLokal) ? dataPiutangLokal : {};
            Object.keys(semuaKonsumen).forEach(k => {
                let d = semuaKonsumen[k];
                let a = agg[k] || { tagihan: 0, bayar: 0, netAfter: 0 };
                let saldoHariIni = (d && d.total_sisa !== undefined) ? d.total_sisa : ((d && d.total) || 0);
                let saldoAkhirPeriode = saldoHariIni - a.netAfter;
                let rawNet = a.tagihan - a.bayar;
                let saldoAwalPeriode = saldoAkhirPeriode - rawNet;
                let netEfektif = Math.max(0, saldoAkhirPeriode) - Math.max(0, saldoAwalPeriode);
                mapHasil[k] = { tagihan: a.tagihan, bayar: a.bayar, net: netEfektif, rawNet: rawNet };
            });

            window._customDeltaGlobal = {
                startStr: mulaiVal,
                endStr: akhirVal,
                startDate: dMulai,
                endDate: dAkhir,
                shortLabel: `${pM[2]}/${pM[1]}-${pA[2]}/${pA[1]}`,
                fullLabel: `${pM[2]}/${pM[1]}/${pM[0]} s.d. ${pA[2]}/${pA[1]}/${pA[0]}`,
                map: mapHasil
            };

            if (typeof renderAgingDashboard === 'function') renderAgingDashboard();
        } catch (err) {
            console.error('Gagal menerapkan custom delta global:', err);
            alert('Gagal memuat rentang tanggal: ' + err.message);
        } finally {
            if (btnApply) { btnApply.disabled = false; btnApply.innerText = 'Terapkan'; }
        }
    };

    window.tutupGrafikPiutangKonsumen = function () {
        let modal = document.getElementById('modal-grafik-piutang');
        if (modal) modal.classList.add('hidden');
    };
})();
