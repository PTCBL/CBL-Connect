                // ==========================================================
                // HELPER ROTASI & CROP MANUAL (SURAT JALAN & CASHFLOW)
                // ==========================================================
                async function putarScanSJ(degrees = 90) {
                    if (!window._scanCacheSJ || typeof CBLDocScanner === 'undefined') return;
                    let currUrl = (window._scanCacheSJ.currentMode === 'original') 
                        ? window._scanCacheSJ.originalDataUrl 
                        : window._scanCacheSJ.scannedDataUrl;
                    let rotated = await CBLDocScanner.rotateImage(currUrl, degrees);
                    let img = document.getElementById('sj_preview');
                    if (img) img.src = rotated.dataUrl;

                    let rotScanned = await CBLDocScanner.rotateImage(window._scanCacheSJ.scannedDataUrl, degrees);
                    let rotOriginal = await CBLDocScanner.rotateImage(window._scanCacheSJ.originalDataUrl, degrees);
                    window._scanCacheSJ.scannedDataUrl = rotScanned.dataUrl;
                    window._scanCacheSJ.base64Scanned = rotScanned.base64;
                    window._scanCacheSJ.originalDataUrl = rotOriginal.dataUrl;
                    window._scanCacheSJ.base64Original = rotOriginal.base64;
                    window._scanCacheSJ.corners = null;

                    fileBase64_SJ = (window._scanCacheSJ.currentMode === 'original') 
                        ? window._scanCacheSJ.base64Original 
                        : window._scanCacheSJ.base64Scanned;
                }
                window.putarScanSJ = putarScanSJ;

                function bukaModalCropSJ() {
                    if (typeof CBLDocScanner === 'undefined') return;
                    CBLDocScanner.bukaModalCropManual('SJ', async function(res) {
                        if (res && res.scannedDataUrl) {
                            let comp = await kompresDataUrlAgarRamping(res.scannedDataUrl);
                            window._scanCacheSJ.scannedDataUrl = comp.dataUrl;
                            window._scanCacheSJ.base64Scanned = comp.base64;
                            window._scanCacheSJ.corners = res.corners;
                            window._scanCacheSJ.currentMode = 'scan';
                            let img = document.getElementById('sj_preview');
                            if (img) img.src = comp.dataUrl;
                            fileBase64_SJ = comp.base64;
                        }
                    }, { skipMagicFilter: true });
                }
                window.bukaModalCropSJ = bukaModalCropSJ;

                async function putarScanCF(degrees = 90) {
                    if (!window._scanCacheCF || typeof CBLDocScanner === 'undefined') return;
                    let currUrl = (window._scanCacheCF.currentMode === 'original') 
                        ? window._scanCacheCF.originalDataUrl 
                        : window._scanCacheCF.scannedDataUrl;
                    let rotated = await CBLDocScanner.rotateImage(currUrl, degrees);
                    let img = document.getElementById('cf_preview');
                    if (img) img.src = rotated.dataUrl;

                    let rotScanned = await CBLDocScanner.rotateImage(window._scanCacheCF.scannedDataUrl, degrees);
                    let rotOriginal = await CBLDocScanner.rotateImage(window._scanCacheCF.originalDataUrl, degrees);
                    window._scanCacheCF.scannedDataUrl = rotScanned.dataUrl;
                    window._scanCacheCF.base64Scanned = rotScanned.base64;
                    window._scanCacheCF.originalDataUrl = rotOriginal.dataUrl;
                    window._scanCacheCF.base64Original = rotOriginal.base64;
                    window._scanCacheCF.corners = null;

                    fileBase64_Global = (window._scanCacheCF.currentMode === 'original') 
                        ? window._scanCacheCF.base64Original 
                        : window._scanCacheCF.base64Scanned;

                    if (typeof ekstrakNominalDariStruk === 'function') {
                        ekstrakNominalDariStruk(rotated.dataUrl);
                    }
                }
                window.putarScanCF = putarScanCF;

                function bukaModalCropCF() {
                    if (typeof CBLDocScanner === 'undefined') return;
                    CBLDocScanner.bukaModalCropManual('CF', async function(res) {
                        if (res && res.scannedDataUrl) {
                            let comp = await kompresDataUrlAgarRamping(res.scannedDataUrl);
                            window._scanCacheCF.scannedDataUrl = comp.dataUrl;
                            window._scanCacheCF.base64Scanned = comp.base64;
                            window._scanCacheCF.corners = res.corners;
                            window._scanCacheCF.currentMode = 'scan';
                            let img = document.getElementById('cf_preview');
                            if (img) img.src = comp.dataUrl;
                            fileBase64_Global = comp.base64;
                            if (typeof ekstrakNominalDariStruk === 'function') {
                                ekstrakNominalDariStruk(comp.dataUrl);
                            }
                        }
                    }, { skipMagicFilter: true });
                }
                window.bukaModalCropCF = bukaModalCropCF;

                // Helper: evaluasi 3 syarat ketat diskon hari sama saat input Cashflow -> Uang Masuk -> Bayar Pakan
                function evaluasiSyaratDiskonDraftCfCBL() {
                    let draft = window._activeCfDraftInvoice;
                    let chk = document.getElementById('chk-cf-lampirkan-invoice');
                    let badgeEl = document.getElementById('cf-draft-diskon-status');
                    let inpDiskon = document.getElementById('cf_diskon');
                    if (!draft || !badgeEl) return;

                    let diskonDraft = Number(draft.diskonNum) || 0;
                    if (diskonDraft <= 0) {
                        badgeEl.innerHTML = '';
                        return;
                    }
                    let nf = new Intl.NumberFormat('id-ID');
                    if (chk && !chk.checked) {
                        badgeEl.innerHTML = `<div style="margin-top:5px; font-size:10.5px; color:#64748b;">Lampiran invoice tidak dicentang — diskon otomatis tidak diterapkan.</div>`;
                        if (inpDiskon && inpDiskon.dataset.autoFromDraft === '1') { inpDiskon.value = ''; inpDiskon.dataset.autoFromDraft = ''; }
                        return;
                    }

                    let tglBayar = document.getElementById('cf_tanggal')?.value || new Date().toISOString().split('T')[0];
                    let nomBayar = parseInt(String(document.getElementById('cf_nominal')?.value || '').replace(/[^0-9]/g, ''), 10) || 0;
                    let sudahMasukSblm = Number(draft.terbayarSebelumnya) || 0;
                    let totalMasukKumulatif = sudahMasukSblm + nomBayar;
                    let targetLunas = Number(draft.grandTotalNum) || 0;
                    let tglInvIso = String(draft.tglIso || '');

                    let alasanGagal = [];
                    if (tglInvIso && tglBayar !== tglInvIso) {
                        alasanGagal.push(`Bayar beda hari (Invoice ${tglInvIso.split('-').reverse().join('/')} vs Bayar ${tglBayar.split('-').reverse().join('/')})`);
                    }
                    if (draft.adaPiutangLama) {
                        alasanGagal.push('Masih ada tanggungan piutang di tanggal sebelumnya');
                    }
                    if (nomBayar <= 0) {
                        alasanGagal.push('Isi nominal bayar dulu untuk cek syarat lunas');
                    } else if (targetLunas > 0 && totalMasukKumulatif < targetLunas) {
                        let sisaBlm = targetLunas - totalMasukKumulatif;
                        alasanGagal.push(`Akumulasi bayar (Rp ${nf.format(totalMasukKumulatif)}) masih kurang Rp ${nf.format(sisaBlm)} dari tagihan Rp ${nf.format(targetLunas)}`);
                    }

                    if (alasanGagal.length === 0) {
                        badgeEl.innerHTML = `<div style="margin-top:5px; padding:5px 8px; border-radius:7px; background:#dcfce7; border:1px solid #86efac; color:#15803d; font-size:10.5px; font-weight:800;">✓ Lunas Hari Sama &amp; Bebas Tunggakan — Diskon Rp ${nf.format(diskonDraft)} otomatis diterapkan!</div>`;
                        if (inpDiskon) {
                            inpDiskon.value = nf.format(diskonDraft);
                            inpDiskon.dataset.autoFromDraft = '1';
                        }
                    } else {
                        badgeEl.innerHTML = `<div style="margin-top:5px; padding:5px 8px; border-radius:7px; background:#fffbeb; border:1px solid #fcd34d; color:#92400e; font-size:10.5px; font-weight:700;">⚠️ Diskon Rp ${nf.format(diskonDraft)} tidak otomatis berlaku: ${alasanGagal.join('; ')}.</div>`;
                        if (inpDiskon && inpDiskon.dataset.autoFromDraft === '1') {
                            inpDiskon.value = '';
                            inpDiskon.dataset.autoFromDraft = '';
                        }
                    }
                }
                window.evaluasiSyaratDiskonDraftCfCBL = evaluasiSyaratDiskonDraftCfCBL;

                let _draftCfFetchSeq = 0;
                async function cekDraftInvoiceUntukCashflowCBL() {
                    let btn = document.getElementById('btn-kirim-cf');
                    if (!btn || !btn.parentElement) return;
                    let box = document.getElementById('cf-draft-invoice-bundle-box');
                    if (!box) {
                        box = document.createElement('div');
                        box.id = 'cf-draft-invoice-bundle-box';
                        box.className = 'hidden';
                        box.style.cssText = 'margin:8px 0 10px 0; background:#eff6ff; border:1.5px solid #93c5fd; border-radius:10px; padding:9px 11px; font-size:11.5px; color:#1e3a8a;';
                        btn.parentElement.insertBefore(box, btn);
                    }
                    let jenis = document.querySelector('input[name="cf_jenis"]:checked')?.value || '';
                    let kat = document.getElementById('cf_perkiraan')?.value || '';
                    let relasi = String(document.getElementById('cf_relasi')?.value || '').trim();
                    if (jenis !== 'Masuk' || kat !== 'Bayar Pakan' || relasi.length < 2) {
                        box.classList.add('hidden');
                        box.innerHTML = '';
                        window._activeCfDraftInvoice = null;
                        return;
                    }

                    let mySeq = ++_draftCfFetchSeq;
                    let draft = null;
                    if (typeof window.ambilDraftInvoiceCloudAtauLokalCBL === 'function') {
                        draft = await window.ambilDraftInvoiceCloudAtauLokalCBL(relasi);
                    } else if (typeof window.ambilDraftInvoiceLokalCBL === 'function') {
                        draft = window.ambilDraftInvoiceLokalCBL(relasi);
                    }
                    if (mySeq !== _draftCfFetchSeq) return; // Abaikan response lama jika user masih mengetik

                    if (!draft || !draft.noInv) {
                        window._activeCfDraftInvoice = null;
                        let manualFileName = window._manualCfInvoicePdfFile ? window._manualCfInvoicePdfFile.name : '';
                        box.style.cssText = 'margin:8px 0 10px 0; background:#f8fafc; border:1px dashed #cbd5e1; border-radius:10px; padding:8px 11px; font-size:11px; color:#475569;';
                        box.innerHTML = `
                            <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
                                <div>
                                    <div style="font-weight:700; color:#334155;">📄 Lampiran PDF Invoice (Opsional)</div>
                                    <div style="font-size:10px; color:#64748b; margin-top:1px;">${manualFileName ? `✅ Siap dilampirkan: <b>${manualFileName.replace(/</g, '&lt;')}</b>` : 'Belum ada Draft Invoice otomatis untuk relasi ini. Bisa pilih PDF manual jika sudah dicetak.'}</div>
                                </div>
                                <div style="display:flex; gap:5px; align-items:center;">
                                    <label style="background:#eff6ff; color:#1d4ed8; border:1px solid #bfdbfe; padding:5px 9px; border-radius:7px; font-size:10.5px; font-weight:800; cursor:pointer; white-space:nowrap;">
                                        📎 ${manualFileName ? 'Ganti PDF' : 'Pilih PDF Invoice'}
                                        <input type="file" id="inp-cf-manual-invoice-pdf" accept="application/pdf" style="display:none;" onchange="onPilihManualInvoicePdfCF(this)">
                                    </label>
                                    ${manualFileName ? `<button type="button" onclick="hapusManualInvoicePdfCF()" style="background:#fee2e2; color:#b91c1c; border:none; padding:5px 7px; border-radius:7px; font-size:10px; font-weight:800; cursor:pointer;">✕</button>` : ''}
                                </div>
                            </div>
                        `;
                        box.classList.remove('hidden');
                        return;
                    }
                    window._activeCfDraftInvoice = draft;
                    box.style.cssText = 'margin:8px 0 10px 0; background:#eff6ff; border:1.5px solid #93c5fd; border-radius:10px; padding:9px 11px; font-size:11.5px; color:#1e3a8a;';
                    let nf = new Intl.NumberFormat('id-ID');
                    let tglDraft = draft.tglText || '-';
                    let sudahMasukPrev = Number(draft.terbayarSebelumnya) || 0;
                    let targetGrand = Number(draft.grandTotalNum) || 0;
                    let sisaTagihanDraft = Math.max(0, targetGrand - sudahMasukPrev);
                    let judulPaketInv = sudahMasukPrev > 0
                        ? `Gabung ke Paket Invoice: ${draft.noInv} (Transfer ke-${(Number(draft.buktiCount) || 1) + 1})`
                        : `Lampirkan Paket Invoice: ${draft.noInv}`;
                    let subInfoPaketInv = sudahMasukPrev > 0
                        ? `Tagihan Rp ${draft.grandTotalStr || nf.format(targetGrand)} • Sudah masuk Rp ${nf.format(sudahMasukPrev)} • Sisa: <b>Rp ${nf.format(sisaTagihanDraft)}</b> • Bukti disimpan ke <b>1 folder yang sama</b> dengan Bukti #1 &amp; Invoice.`
                        : `Tagihan Rp ${draft.grandTotalStr || nf.format(targetGrand)} (${tglDraft}) • Disatukan 1 folder dengan Bukti Bayar (Sinkron HP &amp; Laptop).`;
                    box.innerHTML = `
                        <label style="display:flex; align-items:flex-start; gap:8px; cursor:pointer; margin:0;">
                            <input type="checkbox" id="chk-cf-lampirkan-invoice" checked onchange="evaluasiSyaratDiskonDraftCfCBL()" style="width:17px; height:17px; margin-top:2px; accent-color:#1d4ed8;">
                            <div style="flex:1;">
                                <div style="font-weight:800; color:#1e3a8a;">${judulPaketInv}</div>
                                <div style="font-size:10.5px; color:#475569; margin-top:2px;">${subInfoPaketInv}</div>
                                <div id="cf-draft-diskon-status"></div>
                            </div>
                        </label>
                    `;
                    box.classList.remove('hidden');
                    evaluasiSyaratDiskonDraftCfCBL();
                }
                window.cekDraftInvoiceUntukCashflowCBL = cekDraftInvoiceUntukCashflowCBL;

                window._manualCfInvoicePdfFile = null;
                window.onPilihManualInvoicePdfCF = function (inp) {
                    let f = inp && inp.files && inp.files[0] ? inp.files[0] : null;
                    window._manualCfInvoicePdfFile = f;
                    cekDraftInvoiceUntukCashflowCBL();
                };
                window.hapusManualInvoicePdfCF = function () {
                    window._manualCfInvoicePdfFile = null;
                    cekDraftInvoiceUntukCashflowCBL();
                };

                let _cfRelasiDebounce = null;
                document.addEventListener('DOMContentLoaded', () => {
                    let elRel = document.getElementById('cf_relasi');
                    if (elRel) {
                        elRel.addEventListener('input', () => {
                            clearTimeout(_cfRelasiDebounce);
                            _cfRelasiDebounce = setTimeout(cekDraftInvoiceUntukCashflowCBL, 280);
                        });
                        elRel.addEventListener('change', cekDraftInvoiceUntukCashflowCBL);
                    }
                    let elKat = document.getElementById('cf_perkiraan');
                    if (elKat) elKat.addEventListener('change', cekDraftInvoiceUntukCashflowCBL);
                    let elNom = document.getElementById('cf_nominal');
                    if (elNom) elNom.addEventListener('input', evaluasiSyaratDiskonDraftCfCBL);
                    let elTgl = document.getElementById('cf_tanggal');
                    if (elTgl) elTgl.addEventListener('change', evaluasiSyaratDiskonDraftCfCBL);
                    let elDisk = document.getElementById('cf_diskon');
                    if (elDisk) elDisk.addEventListener('input', () => { elDisk.dataset.autoFromDraft = ''; });
                    document.querySelectorAll('input[name="cf_jenis"]').forEach(r => r.addEventListener('change', cekDraftInvoiceUntukCashflowCBL));
                });

                async function kirimCashflow() {
                    tutupKeyboard();
                    let jenis = document.querySelector('input[name="cf_jenis"]:checked').value;
                    let tgl = document.getElementById('cf_tanggal').value;
                    let metode = document.querySelector('input[name="cf_metode"]:checked').value;
                    let perkiraan = document.getElementById('cf_perkiraan').value;
                    let relasi = document.getElementById('cf_relasi').value.trim();
                    let nominal = parseInt(document.getElementById('cf_nominal').value.replace(/[^0-9]/g, '')) || 0;
                    let diskon = parseInt(document.getElementById('cf_diskon').value.replace(/[^0-9]/g, '')) || 0;
                    let deskripsi = document.getElementById('cf_deskripsi').value.trim();

                    let isArmada = (jenis === 'Keluar' && typeof KATG_ARMADA_LIST !== 'undefined' && KATG_ARMADA_LIST.includes(perkiraan));
                    if (isArmada) {
                        if (!relasi || (relasi !== 'D 8707 UE' && relasi !== 'D 8142 UK' && relasi !== 'D 8749 UA')) {
                            return alert("Harap pilih salah satu armada (D 8707 UE / D 8142 UK / D 8749 UA)!");
                        }
                        let spidoKm = document.getElementById('cf_spido_km')?.value?.trim();
                        let liter = document.getElementById('cf_liter')?.value?.trim();
                        let extraKet = [];
                        if (liter && !deskripsi.includes('Liter')) extraKet.push(`${liter} Liter`);
                        if (spidoKm && !deskripsi.includes('Spido:')) extraKet.push(`Spido: ${spidoKm} KM`);
                        if (extraKet.length > 0) {
                            deskripsi = (deskripsi ? deskripsi + ' - ' : '') + extraKet.join(' - ');
                        }
                    }

                    if (!relasi) return alert("Relasi tidak boleh kosong!");
                    if (nominal === 0 && diskon === 0) return alert("Nominal atau Diskon harus diisi (lebih dari 0)!");
                    if (nominal < 0 || diskon < 0) return alert("Angka tidak boleh minus!");
                    if (!navigator.onLine) return alert("Wajib online untuk input Cashflow!");

                    // Pengaman Anti-Duplikat Biaya Armada (cegah dobel input BBM/Servis antara Admin vs Supir)
                    if (isArmada && nominal > 0 && typeof window.cekDuplikatBiayaArmadaCBL === 'function') {
                        let lanjutArmDup = await window.cekDuplikatBiayaArmadaCBL({
                            tanggal: tgl || new Date().toISOString().split('T')[0],
                            nominal: nominal,
                            armadaText: `${relasi} ${deskripsi} ${perkiraan}`
                        });
                        if (!lanjutArmDup) return;
                    }

                    // Pengaman AI: konfirmasi eksplisit jika terdeteksi duplikat atau rekening tujuan tidak cocok
                    if (jenis === 'Masuk' && window._cfAiMeta) {
                        if (window._cfAiMeta.duplicateFound) {
                            const lanjutDup = confirm(`⚠️ PERINGATAN DUPLIKAT!\n${window._cfAiMeta.duplicateReason || 'Bukti transfer ini diduga sudah pernah dicatat.'}\n\nApakah Anda YAKIN tetap ingin menyimpan transaksi ini?`);
                            if (!lanjutDup) return;
                        }
                        if (window._cfAiMeta.validasiTujuanOk === false) {
                            const lanjutTujuan = confirm(`⚠️ Rekening tujuan pada struk tidak cocok dengan rekening resmi PT Cita Benggala Lestari (BCA 1374444550 / BNI 1328167257).\n\nTetap lanjutkan simpan transaksi ini?`);
                            if (!lanjutTujuan) return;
                        }
                    }

                    let btn = document.getElementById('btn-kirim-cf');
                    let status = document.getElementById('cf_status');
                    btn.innerHTML = `<span class="material-symbols-outlined">hourglass_empty</span> Memproses...`;
                    btn.disabled = true;

                    try {
                        let buktiUrl = "-";
                        let tglFinalIso = tgl || new Date().toISOString().split('T')[0];
                        let isBayarPakanMasuk = (jenis === 'Masuk' && perkiraan === 'Bayar Pakan');
                        let draftInv = (isBayarPakanMasuk && document.getElementById('chk-cf-lampirkan-invoice')?.checked)
                            ? window._activeCfDraftInvoice
                            : null;
                        let manualInvPdf = (isBayarPakanMasuk && !draftInv && window._manualCfInvoicePdfFile)
                            ? window._manualCfInvoicePdfFile
                            : null;

                        if (isBayarPakanMasuk && (fileBase64_Global || draftInv || manualInvPdf)) {
                            // 1 FOLDER PAKET PEMBAYARAN: pembayaran_pakan/YYYY-MM/Relasi_DDMMYYYY_HH-MM/
                            // Jika hari ini konsumen sudah pernah transfer (2x transfer untuk 1 invoice), otomatis gabung ke 1 folder yang sama!
                            let ymPath = tglFinalIso.slice(0, 7);
                            let safeRel = relasi.replace(/[^a-zA-Z0-9]/g, '_').slice(0, 28) || 'Konsumen';
                            let tglPartsInv = tglFinalIso.split('-');
                            let tglCompactFolder = `${tglPartsInv[2] || '01'}${tglPartsInv[1] || '01'}${tglPartsInv[0] || new Date().getFullYear()}`;
                            let tglIndoNama = `${tglPartsInv[2] || '01'}-${tglPartsInv[1] || '01'}-${tglPartsInv[0] || new Date().getFullYear()}`;
                            let nowJam = new Date();
                            let jamMenitFolder = `${String(nowJam.getHours()).padStart(2, '0')}-${String(nowJam.getMinutes()).padStart(2, '0')}`;
                            let paketFolder = '';
                            let buktiSeq = 1;
                            let existingInvTag = '';

                            if (draftInv && draftInv.paketFolder) {
                                paketFolder = draftInv.paketFolder;
                                buktiSeq = (Number(draftInv.buktiCount) || 1) + 1;
                                existingInvTag = draftInv.invTag || '';
                            } else {
                                // Cek apakah di tanggal yg sama sudah ada folder pembayaran_pakan untuk relasi ini (misal 2x transfer tanpa draft)
                                try {
                                    let resSameDay = await fetch(`${SUPA_URL}/rest/v1/cashflow?tanggal=eq.${encodeURIComponent(tglFinalIso)}&relasi=eq.${encodeURIComponent(relasi)}&jenis=eq.Masuk&kategori=eq.${encodeURIComponent('Bayar Pakan')}&select=bukti_url,keterangan&order=id.asc&limit=10`, {
                                        headers: { 'apikey': SUPA_ANON_KEY, 'Authorization': `Bearer ${SUPA_ANON_KEY}` }
                                    });
                                    if (resSameDay.ok) {
                                        let sameRows = await resSameDay.json();
                                        let withFolder = (Array.isArray(sameRows) ? sameRows : []).filter(r => String(r.bukti_url || '').includes('/pembayaran_pakan/'));
                                        if (withFolder.length > 0) {
                                            let firstUrl = String(withFolder[0].bukti_url);
                                            let marker = '/berkas_cbl/';
                                            let mIdx = firstUrl.indexOf(marker);
                                            if (mIdx >= 0) {
                                                let relFullPath = firstUrl.slice(mIdx + marker.length);
                                                let lastSlash = relFullPath.lastIndexOf('/');
                                                if (lastSlash > 0) {
                                                    paketFolder = relFullPath.slice(0, lastSlash);
                                                    buktiSeq = withFolder.length + 1;
                                                    let mTag = String(withFolder[0].keterangan || '').match(/\[INV:([A-Za-z0-9\-_\/]+)\]/i);
                                                    if (mTag) existingInvTag = mTag[1];
                                                }
                                            }
                                        }
                                    }
                                } catch (eSameDay) { }
                            }

                            if (!paketFolder) {
                                paketFolder = `pembayaran_pakan/${ymPath}/${safeRel}_${tglCompactFolder}_${jamMenitFolder}`;
                                buktiSeq = 1;
                            }

                            let namaFileBukti = buktiSeq <= 1
                                ? `${tglIndoNama}-${safeRel}-${nominal}.jpg`
                                : `${tglIndoNama}-${safeRel}-${nominal}_${buktiSeq}.jpg`;

                            if (fileBase64_Global) {
                                status.innerText = buktiSeq > 1 ? `Mengupload bukti bayar ke-${buktiSeq} ke folder yang sama...` : "Mengupload foto bukti bayar...";
                                status.style.color = "#FEA405";
                                buktiUrl = await uploadGambarKeSupabase(fileBase64_Global, fileMime_Global, paketFolder, namaFileBukti);
                            }

                            if (draftInv && typeof window.buildInvoiceVectorA5PdfBlobCBL === 'function') {
                                let rawNoInvTag = String(draftInv.noInv || draftInv.fileNameInv || 'INV').replace(/[^a-zA-Z0-9-_]/g, '_');
                                let safeInvTag = existingInvTag || `${tglIndoNama}_${safeRel}_${rawNoInvTag}`;
                                let invPath = `${paketFolder}/invoice_${safeInvTag}.pdf`;
                                let invOk = Boolean(draftInv.invUploaded && draftInv.paketFolder === paketFolder);

                                if (!invOk) {
                                    status.innerText = "Menyimpan paket PDF Invoice...";
                                    status.style.color = "#1d4ed8";
                                    let pdfBlob = await window.buildInvoiceVectorA5PdfBlobCBL(draftInv);
                                    let resInvUp = await fetch(`${SUPA_URL}/storage/v1/object/berkas_cbl/${invPath}`, {
                                        method: 'POST',
                                        headers: { 'apikey': SUPA_ANON_KEY, 'Authorization': `Bearer ${SUPA_ANON_KEY}`, 'Content-Type': 'application/pdf' },
                                        body: pdfBlob
                                    });
                                    invOk = Boolean(resInvUp && (resInvUp.ok || resInvUp.status === 409));
                                    if (!invOk) {
                                        let errPdfTxt = await resInvUp.text().catch(() => `HTTP ${resInvUp.status}`);
                                        console.error('Gagal upload PDF Invoice draft ke berkas_cbl:', resInvUp.status, errPdfTxt);
                                        alert(`⚠️ Peringatan: PDF Invoice gagal diupload ke Storage (${resInvUp.status}: ${errPdfTxt}).\n\nPastikan bucket berkas_cbl mengizinkan tipe file application/pdf.`);
                                    }
                                }

                                if (invOk) {
                                    let invPublicUrl = `${SUPA_URL}/storage/v1/object/public/berkas_cbl/${invPath}`;
                                    if (buktiUrl === "-") buktiUrl = invPublicUrl;
                                    if (!deskripsi.includes(`[INV:${safeInvTag}]`)) {
                                        deskripsi = deskripsi ? `${deskripsi} [INV:${safeInvTag}]` : `Pembayaran Pakan [INV:${safeInvTag}]`;
                                    }

                                    // Jika pembayaran masih parsial (misal transfer ke-1 dari 2x transfer), pertahankan Draft dengan sisa & paketFolder yg sama!
                                    let totalKumulatif = (Number(draftInv.terbayarSebelumnya) || 0) + nominal + diskon;
                                    let targetInvTotal = Number(draftInv.grandTotalNum) || 0;
                                    if (targetInvTotal > 0 && totalKumulatif < targetInvTotal && typeof window.simpanDraftInvoiceLokalCBL === 'function') {
                                        await window.simpanDraftInvoiceLokalCBL(relasi, {
                                            ...draftInv,
                                            paketFolder: paketFolder,
                                            invUploaded: true,
                                            invTag: safeInvTag,
                                            terbayarSebelumnya: (Number(draftInv.terbayarSebelumnya) || 0) + nominal,
                                            buktiCount: buktiSeq
                                        });
                                    } else if (typeof window.hapusDraftInvoiceLokalCBL === 'function') {
                                        window.hapusDraftInvoiceLokalCBL(relasi);
                                    }
                                }
                            } else if (manualInvPdf) {
                                status.innerText = "Mengupload PDF Invoice manual...";
                                status.style.color = "#1d4ed8";
                                let safeInvTag = String(manualInvPdf.name || 'INV').replace(/\.pdf$/i, '').replace(/[^a-zA-Z0-9-_]/g, '_').slice(0, 48) || 'INV';
                                let invPath = `${paketFolder}/invoice_${safeInvTag}.pdf`;
                                let resInvUp = await fetch(`${SUPA_URL}/storage/v1/object/berkas_cbl/${invPath}`, {
                                    method: 'POST',
                                    headers: { 'apikey': SUPA_ANON_KEY, 'Authorization': `Bearer ${SUPA_ANON_KEY}`, 'Content-Type': 'application/pdf' },
                                    body: manualInvPdf
                                });
                                if (resInvUp.ok || resInvUp.status === 409) {
                                    let invPublicUrl = `${SUPA_URL}/storage/v1/object/public/berkas_cbl/${invPath}`;
                                    if (buktiUrl === "-") buktiUrl = invPublicUrl;
                                    if (!deskripsi.includes(`[INV:${safeInvTag}]`)) {
                                        deskripsi = deskripsi ? `${deskripsi} [INV:${safeInvTag}]` : `Pembayaran Pakan [INV:${safeInvTag}]`;
                                    }
                                } else {
                                    let errPdfTxt = await resInvUp.text().catch(() => `HTTP ${resInvUp.status}`);
                                    console.error('Gagal upload PDF Invoice manual ke berkas_cbl:', resInvUp.status, errPdfTxt);
                                    alert(`⚠️ Peringatan: PDF Invoice manual gagal diupload ke Storage (${resInvUp.status}: ${errPdfTxt}).`);
                                }
                                window._manualCfInvoicePdfFile = null;
                            } else if (existingInvTag && !deskripsi.includes(`[INV:${existingInvTag}]`)) {
                                // Transfer ke-2 di hari yg sama tetap ikut menautkan tag [INV:...] ke PDF Invoice yg sudah ada di folder tsb!
                                deskripsi = deskripsi ? `${deskripsi} [INV:${existingInvTag}]` : `Pembayaran Pakan [INV:${existingInvTag}]`;
                            }
                        } else if (fileBase64_Global) {
                            // 1. PROSES UPLOAD GAMBAR REGULER (NON-BAYAR PAKAN)
                            status.innerText = "Mengupload foto bukti...";
                            status.style.color = "#FEA405";
                            let dCF = tgl ? new Date(tgl) : new Date();
                            let tglCF = ("0" + dCF.getDate()).slice(-2) + "-" + ("0" + (dCF.getMonth() + 1)).slice(-2) + "-" + dCF.getFullYear();

                            let rawNamaCF = `${tglCF}-${relasi}-${nominal}-${Date.now()}`;
                            let namaFile = rawNamaCF.replace(/[^a-zA-Z0-9 \-]/g, '_') + '.jpg';
                            buktiUrl = await uploadGambarKeSupabase(fileBase64_Global, fileMime_Global, 'cashflow', namaFile);
                        }

                        // 2. SETELAH GAMBAR SUKSES, SIAPKAN DATA TEKS
                        status.innerText = "Menyimpan data transaksi...";

                        let payloadSupa = {
                            tanggal: tgl || new Date().toISOString().split('T')[0],
                            jenis: jenis,
                            metode: metode,
                            kategori: perkiraan,
                            relasi: relasi,
                            nominal: nominal,
                            diskon: diskon,
                            keterangan: deskripsi,
                            bukti_url: buktiUrl,
                            petugas: activeUser || 'Admin'
                        };

                        let noRefVal = (document.getElementById('cf_no_referensi')?.value || '').trim()
                            || (window._cfAiMeta && window._cfAiMeta.no_referensi) || '';
                        let bankTujuanVal = (document.getElementById('cf_bank_tujuan')?.value || '').trim()
                            || (window._cfAiMeta && window._cfAiMeta.bank_tujuan) || '';
                        if (noRefVal) payloadSupa.no_referensi = noRefVal;
                        if (bankTujuanVal) payloadSupa.bank_tujuan = bankTujuanVal;

                        // 3. TEMBAK DATA KE TABEL CASHFLOW SUPABASE
                        let res = await fetch(`${SUPA_URL}/rest/v1/cashflow`, {
                            method: 'POST',
                            headers: {
                                'apikey': SUPA_ANON_KEY,
                                'Authorization': `Bearer ${SUPA_ANON_KEY}`,
                                'Content-Type': 'application/json',
                                'Prefer': 'return=minimal'
                            },
                            body: JSON.stringify(payloadSupa)
                        });

                        // Fallback aman jika kolom no_referensi / bank_tujuan belum dimigrasi di Supabase
                        if (!res.ok && (payloadSupa.no_referensi || payloadSupa.bank_tujuan)) {
                            const errPeek = await res.clone().json().catch(() => ({}));
                            const msgPeek = String(errPeek.message || '').toLowerCase();
                            if (msgPeek.includes('no_referensi') || msgPeek.includes('bank_tujuan') || msgPeek.includes('column')) {
                                delete payloadSupa.no_referensi;
                                delete payloadSupa.bank_tujuan;
                                res = await fetch(`${SUPA_URL}/rest/v1/cashflow`, {
                                    method: 'POST',
                                    headers: {
                                        'apikey': SUPA_ANON_KEY,
                                        'Authorization': `Bearer ${SUPA_ANON_KEY}`,
                                        'Content-Type': 'application/json',
                                        'Prefer': 'return=minimal'
                                    },
                                    body: JSON.stringify(payloadSupa)
                                });
                            }
                        }

                        if (res.ok) {
                            status.innerText = "Berhasil masuk Brankas Database!";
                            status.style.color = "#8AA624";

                            // 🧠 Simpan alias rekening pengirim -> relasi (jika dicentang)
                            if (jenis === 'Masuk' && typeof window.simpanAliasRekeningSetelahCF === 'function') {
                                window.simpanAliasRekeningSetelahCF(relasi);
                            }

                            // 📡 Broadcast ke perangkat lain
                            if (typeof broadcastRealtimeUpdate === 'function') {
                                broadcastRealtimeUpdate(payloadSupa);
                            }

                            // 🔔 Kirim Push Notifikasi "Pembayaran Diterima" ke HP Peternak terkait (jika aktifkan notif di Portal Member)
                            if (jenis === 'Masuk' && perkiraan === 'Bayar Pakan' && nominal > 0 && typeof window.kirimPushNotifKePeternakCBL === 'function') {
                                let nfBayar = new Intl.NumberFormat('id-ID');
                                window.kirimPushNotifKePeternakCBL(relasi, {
                                    title: '✅ Pembayaran Diterima — PT CBL',
                                    body: `Terima kasih! Pembayaran ${metode} Rp ${nfBayar.format(nominal)} telah kami terima & tercatat di Kartu Piutang Anda.`,
                                    tag: `bayar-${Date.now()}`
                                });
                            }

                            // 📥 Catat otomatis ke Pusat Pesan & Log (app_inbox_logs)
                            if (typeof window.catatInboxLogCBL === 'function') {
                                let nfLog = new Intl.NumberFormat('id-ID');
                                if (jenis === 'Masuk' && perkiraan === 'Bayar Pakan') {
                                    window.catatInboxLogCBL({
                                        kategori: 'BAYAR_PAKAN',
                                        judul: `Pembayaran Masuk: ${relasi}`,
                                        pesan: `${metode} Rp ${nfLog.format(nominal)}${diskon > 0 ? ` (Diskon Rp ${nfLog.format(diskon)})` : ''}${deskripsi ? ` · ${deskripsi}` : ''}`,
                                        pengirim: activeUser || 'Admin',
                                        relasi: relasi,
                                        meta: { nominal, diskon, metode, bukti_url: buktiUrl, keterangan: deskripsi }
                                    });
                                } else if (isArmada) {
                                    window.catatInboxLogCBL({
                                        kategori: 'ARMADA',
                                        judul: `Biaya Armada (${relasi}): ${perkiraan}`,
                                        pesan: `Rp ${nfLog.format(nominal)} (${metode})${deskripsi ? ` · ${deskripsi}` : ''}`,
                                        pengirim: activeUser || 'Admin',
                                        relasi: relasi,
                                        meta: { nominal, metode, kategori_biaya: perkiraan, bukti_url: buktiUrl }
                                    });
                                }
                            }
                            if (typeof cekDraftInvoiceUntukCashflowCBL === 'function') setTimeout(cekDraftInvoiceUntukCashflowCBL, 60);

                            // --- MAINKAN SUARA NOTIFIKASI DI SINI ---
                            try {
                                let notifSound = new Audio('notifdatamasuk.mp3');
                                notifSound.play().catch(e => console.log("Browser memblokir suara otomatis"));
                            } catch (err) { }
                            // ---------------------------------------

                            document.getElementById('cf_relasi').value = "";
                            document.getElementById('cf_nominal').value = "";
                            document.getElementById('cf_diskon').value = "";
                            document.getElementById('cf_deskripsi').value = "";
                            if (document.getElementById('cf_spido_km')) document.getElementById('cf_spido_km').value = "";
                            if (document.getElementById('cf_liter')) document.getElementById('cf_liter').value = "";
                            if (document.getElementById('cf_bank_tujuan')) document.getElementById('cf_bank_tujuan').value = "";
                            if (document.getElementById('cf_no_referensi')) document.getElementById('cf_no_referensi').value = "";
                            hapusBukti(); // Bersihkan layar
                            if (typeof onKategoriCashflowChange === 'function') onKategoriCashflowChange();
                            setTimeout(() => status.innerText = "", 3000);
                        } else {
                            const err = await res.json();
                            throw new Error(err.message);
                        }

                    } catch (e) {
                        status.innerText = "❌ Gagal: " + e.message;
                        status.style.color = "red";
                    } finally {
                        btn.innerHTML = `<span class="material-symbols-outlined">payments</span> Kirim Cashflow`;
                        btn.disabled = false;
                    }
                }

                let pendingPayload = null;
                let pendingTeksWA = "";
                let pendingStatusPilihan = "";

                window.tempKirimMode = null;
                window.tempSelectedArmada = null;
                window.tempIsAmbilMandiri = false;

                window.tempForceRitCount = null;

                function prosesOngkirArmada(armada, forceRitCount = null) {
                    window.tempSelectedArmada = armada;
                    window.tempIsAmbilMandiri = false;

                    // Hitung total tonase (Kg) dari form yang diinput
                    let grandTotalKg = 0;
                    if (typeof currentItems !== 'undefined') {
                        currentItems.forEach(function (item, index) {
                            let el = document.getElementById('qty-' + index);
                            if (el) {
                                let qty = parseFloat(el.getAttribute('data-total')) || 0;
                                grandTotalKg += qty;
                            }
                        });
                    }

                    let isTruk = armada.includes('8749') || armada.toLowerCase().includes('truk');

                    // ⚡ POPUP TOLERANSI OVERLOAD PICK-UP (1.501 - 1.700 Kg):
                    // Jika muatan lebih dari 1.500 Kg tapi masih dalam batas toleransi overload (<= 1.700 Kg),
                    // munculkan pop-up pilihan 1 Rit atau 2 Rit!
                    if (!isTruk && grandTotalKg > 1500 && grandTotalKg <= 1700 && forceRitCount === null) {
                        let modalEl = document.getElementById('modal-ongkir');
                        if (modalEl) modalEl.classList.add('hidden');
                        if (typeof bukaModalPilihanRitOverload === 'function') {
                            bukaModalPilihanRitOverload(armada, grandTotalKg, 'form_input');
                            return;
                        }
                    }

                    // 🚨 SATPAM MUATAN BESAR (> 7.500 Kg):
                    // Jika muatan melebihi 7.500 Kg dan bukan mutasi, langsung alihkan ke Multi-Armada!
                    if (grandTotalKg > 7500 && !forceRitCount) {
                        let modalEl = document.getElementById('modal-ongkir');
                        if (modalEl) modalEl.classList.add('hidden');
                        bukaModalMultiArmada();
                        return;
                    }

                    window.tempForceRitCount = forceRitCount;

                    // Cek alamat pengiriman untuk menentukan tarif dasar per rit
                    let inputAlamat = document.getElementById('ekor') ? document.getElementById('ekor').value.trim() : '';
                    let lokasiTerpilih = typeof getLokasiAktif === 'function' ? getLokasiAktif() : '';
                    let isKandang = (lokasiTerpilih === '/kandang' || lokasiTerpilih === '/spn_kandang');
                    let inputRelasi = isKandang
                        ? (document.getElementById('relasi_kandang') ? document.getElementById('relasi_kandang').value.trim() : '')
                        : (document.getElementById('relasi') ? document.getElementById('relasi').value.trim() : '');

                    let relDataObj = (Array.isArray(globalRelasi) ? globalRelasi : []).find(r => (r.nama || '').toLowerCase() === inputRelasi.toLowerCase());
                    let masterAlamat = relDataObj && relDataObj.alamat ? relDataObj.alamat : '';
                    let gabunganAlamat = `${inputAlamat} ${masterAlamat}`.toLowerCase();

                    // Default: 50.000 / rit
                    // Pengecualian alamat: Cisarua -> 100.000 / rit, Cisaroni -> 25.000 / rit
                    let tarifPerRit = 50000;
                    if (gabunganAlamat.includes('cisarua')) {
                        tarifPerRit = 100000;
                    } else if (gabunganAlamat.includes('cisaroni')) {
                        tarifPerRit = 25000;
                    }

                    // Rumus Ongkir:
                    // Jika forceRitCount ditentukan (1 atau 2 rit atau lebih), ikuti pilihan tersebut!
                    let multiples = 1;
                    if (forceRitCount === 1) {
                        multiples = 1;
                    } else if (forceRitCount === 2) {
                        multiples = 2;
                    } else if (forceRitCount && forceRitCount > 0) {
                        multiples = forceRitCount;
                    } else if (grandTotalKg > 1700) {
                        multiples = Math.max(1, Math.ceil(grandTotalKg / 1500));
                    } else {
                        multiples = 1;
                    }

                    let calculatedOngkir = multiples * tarifPerRit;

                    // JIKA KATEGORI MUTASI: ONGKIR OTOMATIS Rp 0 (TIDAK MEMBEBANKAN ONGKIR)
                    let rLower = inputRelasi.toLowerCase();
                    let isKategoriMutasi = relDataObj && relDataObj.kategori && relDataObj.kategori.toLowerCase() === 'mutasi';
                    let isMutasiInternal = isKategoriMutasi ||
                        gabunganAlamat.includes('rph') || gabunganAlamat.includes('spn') || 
                        gabunganAlamat.includes('pembibitan') || gabunganAlamat.includes('cibulakan') || 
                        gabunganAlamat.includes('mutasi') ||
                        rLower.includes('rph') || rLower.includes('spn') || 
                        rLower.includes('pembibitan') || rLower.includes('cibulakan') || 
                        rLower.includes('mutasi');

                    if (isMutasiInternal) {
                        calculatedOngkir = 0;
                    }

                    let inputOngkirEl = document.getElementById('ongkir');
                    if (inputOngkirEl) {
                        inputOngkirEl.value = (calculatedOngkir > 0) ? calculatedOngkir : '';
                        if (typeof formatOngkir === 'function' && calculatedOngkir > 0) formatOngkir(inputOngkirEl);
                    }

                    let modalEl = document.getElementById('modal-ongkir');
                    if (modalEl) modalEl.classList.add('hidden');

                    if (isMutasiInternal && typeof bukaModalPilihKruDO === 'function') {
                        let tglForm = document.getElementById('tanggal')?.value || new Date().toISOString().split('T')[0];
                        let cabForm = (typeof getLokasiAktif === 'function' ? getLokasiAktif() : '/pm').replace('/', '').toUpperCase();
                        bukaModalPilihKruDO({
                            mode: 'mutasi_form',
                            relasiText: inputRelasi || 'Mutasi',
                            armadaText: (typeof formatArmadaShortLabel === 'function') ? formatArmadaShortLabel(armada) : armada,
                            cabang: cabForm || 'PM',
                            totalKg: grandTotalKg,
                            tanggal: tglForm,
                            initialKruIds: [],
                            onFormConfirm: (selectedIds) => {
                                window.tempKruMutasiIds = Array.isArray(selectedIds) ? selectedIds : [];
                                kirimData(window.tempKirimMode, true);
                            }
                        });
                        return;
                    }

                    window.tempKruMutasiIds = [];
                    kirimData(window.tempKirimMode, true);
                }

                function prosesOngkirAmbil() {
                    window.tempSelectedArmada = 'Ambil Mandiri';
                    window.tempIsAmbilMandiri = true;

                    // Kosongkan Ongkir jika Diambil Mandiri
                    let inputOngkirEl = document.getElementById('ongkir');
                    if (inputOngkirEl) {
                        inputOngkirEl.value = '';
                        if (typeof formatOngkir === 'function') formatOngkir(inputOngkirEl);
                    }

                    let modalEl = document.getElementById('modal-ongkir');
                    if (modalEl) modalEl.classList.add('hidden');
                    // Langsung kirim TANPA memunculkan pop up insentif muat!
                    kirimData(window.tempKirimMode, true);
                }

                function bukaModalMuatAmbilMandiri() {
                    prosesOngkirAmbil();
                }

                function konfirmasiMuatAmbilMandiri(adaInsentif) {
                    prosesOngkirAmbil();
                }

                function prosesOngkirKirim() {
                    prosesOngkirArmada('D 8707 UE');
                }

                window.prosesOngkirArmada = prosesOngkirArmada;
                window.prosesOngkirAmbil = prosesOngkirAmbil;
                window.bukaModalMuatAmbilMandiri = bukaModalMuatAmbilMandiri;

                function toggleInputArmadaLuar() {
                    let box = document.getElementById('container-input-armada-luar');
                    if (!box) return;
                    if (box.style.display === 'none' || box.style.display === '') {
                        box.style.display = 'block';
                        let inp = document.getElementById('input-nama-supir-luar');
                        if (inp) { inp.focus(); }
                    } else {
                        box.style.display = 'none';
                    }
                }
                window.toggleInputArmadaLuar = toggleInputArmadaLuar;

                function konfirmasiArmadaLuarDariModal() {
                    let inp = document.getElementById('input-nama-supir-luar');
                    let nama = inp ? inp.value.trim() : '';
                    if (!nama) {
                        alert("Masukkan nama supir atau jenis armada luar!");
                        return;
                    }
                    prosesOngkirArmada(`Sewa Luar (${nama})`);
                }
                window.konfirmasiArmadaLuarDariModal = konfirmasiArmadaLuarDariModal;

                // =======================================================
                // FITUR MODAL MULTI-ARMADA (AUTO-FILL + EDIT TONASE KUSTOM)
                // =======================================================
                window.tempMultiArmadaPlan = null;

                function bukaModalMultiArmada() {
                    let modalOngkir = document.getElementById('modal-ongkir');
                    if (modalOngkir) modalOngkir.classList.add('hidden');

                    let modal = document.getElementById('modal-multi-armada');
                    if (!modal) return;

                    let grandTotalKg = 0;
                    if (typeof currentItems !== 'undefined') {
                        currentItems.forEach(function (item, index) {
                            let el = document.getElementById('qty-' + index);
                            if (el) {
                                let qty = parseFloat(el.getAttribute('data-total')) || 0;
                                grandTotalKg += qty;
                            }
                        });
                    }

                    window._multiArmadaGrandTotal = grandTotalKg;
                    let nf = new Intl.NumberFormat('id-ID');

                    let lblTotal = document.getElementById('multi-armada-total-order-label');
                    if (lblTotal) lblTotal.innerText = `${nf.format(grandTotalKg)} Kg`;

                    // Hitung tarif per rit berdasarkan alamat
                    let inputAlamat = document.getElementById('ekor') ? document.getElementById('ekor').value.trim() : '';
                    let lokasiTerpilih = typeof getLokasiAktif === 'function' ? getLokasiAktif() : '';
                    let isKandang = (lokasiTerpilih === '/kandang' || lokasiTerpilih === '/spn_kandang');
                    let inputRelasi = isKandang
                        ? (document.getElementById('relasi_kandang') ? document.getElementById('relasi_kandang').value.trim() : '')
                        : (document.getElementById('relasi') ? document.getElementById('relasi').value.trim() : '');

                    let relDataObj = (Array.isArray(globalRelasi) ? globalRelasi : []).find(r => (r.nama || '').toLowerCase() === inputRelasi.toLowerCase());
                    let masterAlamat = relDataObj && relDataObj.alamat ? relDataObj.alamat : '';
                    let gabunganAlamat = `${inputAlamat} ${masterAlamat}`.toLowerCase();

                    let tarifPerRit = 50000;
                    if (gabunganAlamat.includes('cisarua')) tarifPerRit = 100000;
                    else if (gabunganAlamat.includes('cisaroni')) tarifPerRit = 25000;
                    window._multiArmadaTarifRit = tarifPerRit;

                    let totalRitEst = grandTotalKg <= 1700 ? 1 : Math.max(1, Math.ceil(grandTotalKg / 1500));
                    let totalOngkirEst = totalRitEst * tarifPerRit;
                    let lblOngkir = document.getElementById('multi-armada-total-ongkir-label');
                    if (lblOngkir) lblOngkir.innerText = `Rp ${nf.format(totalOngkirEst)} (${totalRitEst} Rit)`;

                    window._multiArmadaSisaOption = null;
                    window._multiArmadaSisaKg = 0;

                    // Reset Checkbox & Auto-fill jatah armada (Piramida Truk -> Pick-up Gelombang 1)
                    let chk8749 = document.getElementById('chk-armada-8749');
                    let chk8142 = document.getElementById('chk-armada-8142');
                    let chk8707 = document.getElementById('chk-armada-8707');
                    let in8749 = document.getElementById('input-kg-8749');
                    let in8142 = document.getElementById('input-kg-8142');
                    let in8707 = document.getElementById('input-kg-8707');

                    if (grandTotalKg > 3000) {
                        if (chk8749) chk8749.checked = true;
                        let jatahTruk = Math.min(8000, grandTotalKg);
                        let sisa1 = grandTotalKg - jatahTruk;

                        let jatahAdi = sisa1 > 0 ? Math.min(1500, sisa1) : 0;
                        let sisa2 = sisa1 - jatahAdi;

                        let jatahHilman = sisa2 > 0 ? Math.min(1500, sisa2) : 0;

                        if (in8749) in8749.value = jatahTruk;
                        if (in8142) in8142.value = jatahAdi;
                        if (in8707) in8707.value = jatahHilman;

                        if (chk8142) chk8142.checked = jatahAdi > 0;
                        if (chk8707) chk8707.checked = jatahHilman > 0;
                    } else {
                        if (chk8749) chk8749.checked = false;
                        if (in8749) in8749.value = 0;

                        let jatahAdi = Math.min(1500, grandTotalKg);
                        let jatahHilman = grandTotalKg - jatahAdi;

                        if (chk8142) chk8142.checked = true;
                        if (in8142) in8142.value = jatahAdi;

                        if (chk8707) chk8707.checked = jatahHilman > 0;
                        if (in8707) in8707.value = jatahHilman;
                    }

                    modal.classList.remove('hidden');
                    modal.style.display = 'flex';
                    onMultiArmadaInputChange();
                }

                function tutupModalMultiArmada() {
                    let modal = document.getElementById('modal-multi-armada');
                    if (modal) {
                        modal.classList.add('hidden');
                        modal.style.display = 'none';
                    }
                    let modalOngkir = document.getElementById('modal-ongkir');
                    if (modalOngkir) modalOngkir.classList.remove('hidden');
                }

                function onMultiArmadaToggle(armadaKey) {
                    let chk = document.getElementById(`chk-armada-${armadaKey}`);
                    let inp = document.getElementById(`input-kg-${armadaKey}`);
                    let isChecked = chk ? chk.checked : false;
                    let grandTotalKg = window._multiArmadaGrandTotal || 0;

                    if (inp) {
                        inp.disabled = !isChecked;
                        if (!isChecked) {
                            inp.value = 0;
                        } else {
                            // Smart Re-fill: isi kapasitas standar jika nilainya 0
                            let currentVal = parseFloat(inp.value) || 0;
                            if (currentVal <= 0) {
                                let kg8749 = (armadaKey !== '8749' && document.getElementById('chk-armada-8749')?.checked) ? (parseFloat(document.getElementById('input-kg-8749')?.value) || 0) : 0;
                                let kg8142 = (armadaKey !== '8142' && document.getElementById('chk-armada-8142')?.checked) ? (parseFloat(document.getElementById('input-kg-8142')?.value) || 0) : 0;
                                let kg8707 = (armadaKey !== '8707' && document.getElementById('chk-armada-8707')?.checked) ? (parseFloat(document.getElementById('input-kg-8707')?.value) || 0) : 0;
                                let unallocated = Math.max(0, grandTotalKg - (kg8749 + kg8142 + kg8707));

                                if (armadaKey === '8749') {
                                    inp.value = Math.min(8000, unallocated > 0 ? unallocated : 8000);
                                } else {
                                    inp.value = Math.min(1500, unallocated > 0 ? unallocated : 1500);
                                }
                            }
                        }
                    }
                    window._multiArmadaSisaOption = null;
                    onMultiArmadaInputChange();
                }

                function selectMultiArmadaSisaOption(optKey) {
                    let sisaKg = window._multiArmadaSisaKg || 0;
                    if (optKey === 'truk_extra') {
                        let in8749 = document.getElementById('input-kg-8749');
                        let chk8749 = document.getElementById('chk-armada-8749');
                        if (chk8749) chk8749.checked = true;
                        if (in8749) {
                            let cur = parseFloat(in8749.value) || 0;
                            in8749.value = cur + sisaKg;
                        }
                        window._multiArmadaSisaOption = null;
                        onMultiArmadaInputChange();
                        return;
                    }

                    window._multiArmadaSisaOption = optKey;
                    onMultiArmadaInputChange();
                }
                window.selectMultiArmadaSisaOption = selectMultiArmadaSisaOption;

                function onMultiArmadaInputChange() {
                    let nf = new Intl.NumberFormat('id-ID');
                    let grandTotalKg = window._multiArmadaGrandTotal || 0;
                    let tarifPerRit = window._multiArmadaTarifRit || 50000;

                    let chk8749 = document.getElementById('chk-armada-8749')?.checked;
                    let chk8142 = document.getElementById('chk-armada-8142')?.checked;
                    let chk8707 = document.getElementById('chk-armada-8707')?.checked;

                    let kg8749 = chk8749 ? (parseFloat(document.getElementById('input-kg-8749')?.value) || 0) : 0;
                    let kg8142 = chk8142 ? (parseFloat(document.getElementById('input-kg-8142')?.value) || 0) : 0;
                    let kg8707 = chk8707 ? (parseFloat(document.getElementById('input-kg-8707')?.value) || 0) : 0;

                    let totalTerbagi = kg8749 + kg8142 + kg8707;
                    let sisa = grandTotalKg - totalTerbagi;

                    // Update rit & label badge per armada
                    let rit8749 = kg8749 > 0 ? (kg8749 <= 1700 ? 1 : Math.max(1, Math.round(kg8749 / 1500))) : 0;
                    let rit8142 = kg8142 > 0 ? (kg8142 <= 1700 ? 1 : Math.max(1, Math.round(kg8142 / 1500))) : 0;
                    let rit8707 = kg8707 > 0 ? (kg8707 <= 1700 ? 1 : Math.max(1, Math.round(kg8707 / 1500))) : 0;

                    let b8749 = document.getElementById('badge-rit-8749');
                    let b8142 = document.getElementById('badge-rit-8142');
                    let b8707 = document.getElementById('badge-rit-8707');

                    if (b8749) b8749.innerText = `${rit8749} Rit (Rp ${nf.format(rit8749 * tarifPerRit)})`;
                    if (b8142) b8142.innerText = `${rit8142} Rit (Rp ${nf.format(rit8142 * tarifPerRit)})`;
                    if (b8707) b8707.innerText = `${rit8707} Rit (Rp ${nf.format(rit8707 * tarifPerRit)})`;

                    // Render Step 3 Container jika ada sisa muatan
                    let boxLangkah3 = document.getElementById('container-langkah-3-sisa');
                    if (boxLangkah3) {
                        if (sisa <= 0) {
                            boxLangkah3.style.display = 'none';
                            boxLangkah3.innerHTML = '';
                            window._multiArmadaSisaKg = 0;
                        } else {
                            window._multiArmadaSisaKg = sisa;
                            boxLangkah3.style.display = 'block';

                            let curOpt = window._multiArmadaSisaOption;
                            let optHtml = `<div style="font-size:11px; font-weight:800; color:#92400e; text-transform:uppercase; letter-spacing:0.5px; margin-bottom:8px; display:flex; align-items:center; gap:5px;">
                                <span class="material-symbols-outlined" style="font-size:16px; color:#d97706;">help</span>
                                3. Sisa ${nf.format(sisa)} Kg Mau Diantar Oleh Siapa?
                            </div>`;

                            if (sisa <= 1500) {
                                let isAdi = curOpt === 'adi_rit2';
                                let isHilman = curOpt === 'hilman_rit2';

                                optHtml += `
                                <div style="display:flex; flex-direction:column; gap:8px;">
                                    <button type="button" onclick="selectMultiArmadaSisaOption('adi_rit2')" style="width:100%; text-align:left; padding:10px 12px; border-radius:10px; cursor:pointer; transition:all 0.15s ease; border:2px solid ${isAdi ? '#ea580c' : '#e2e8f0'}; background:${isAdi ? '#fff7ed' : '#ffffff'}; box-shadow:${isAdi ? '0 2px 8px rgba(234,88,12,0.18)' : 'none'};">
                                        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:3px;">
                                            <div style="font-size:12.5px; font-weight:800; color:${isAdi ? '#c2410c' : '#1e293b'}; display:flex; align-items:center; gap:5px;">
                                                <span class="material-symbols-outlined" style="font-size:16px; color:#ea580c;">local_shipping</span> D 8142 UK (Grand Max) Narik Rit 2
                                            </div>
                                            ${isAdi ? '<span style="font-size:10px; font-weight:800; background:#ea580c; color:#fff; padding:2px 7px; border-radius:12px;">✓ TERPILIH</span>' : '<span style="font-size:10px; font-weight:700; color:#94a3b8; border:1px solid #cbd5e1; padding:2px 7px; border-radius:12px;">PILIH</span>'}
                                        </div>
                                        <div style="font-size:10.5px; color:#64748b;">
                                            Bawa sisa ${nf.format(sisa)} Kg • <b>+1 Rit (Rp ${nf.format(tarifPerRit)})</b>
                                        </div>
                                    </button>

                                    <button type="button" onclick="selectMultiArmadaSisaOption('hilman_rit2')" style="width:100%; text-align:left; padding:10px 12px; border-radius:10px; cursor:pointer; transition:all 0.15s ease; border:2px solid ${isHilman ? '#2563eb' : '#e2e8f0'}; background:${isHilman ? '#eff6ff' : '#ffffff'}; box-shadow:${isHilman ? '0 2px 8px rgba(37,99,235,0.18)' : 'none'};">
                                        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:3px;">
                                            <div style="font-size:12.5px; font-weight:800; color:${isHilman ? '#1d4ed8' : '#1e293b'}; display:flex; align-items:center; gap:5px;">
                                                <span class="material-symbols-outlined" style="font-size:16px; color:#2563eb;">local_shipping</span> D 8707 UE (Carry) Narik Rit 2
                                            </div>
                                            ${isHilman ? '<span style="font-size:10px; font-weight:800; background:#2563eb; color:#fff; padding:2px 7px; border-radius:12px;">✓ TERPILIH</span>' : '<span style="font-size:10px; font-weight:700; color:#94a3b8; border:1px solid #cbd5e1; padding:2px 7px; border-radius:12px;">PILIH</span>'}
                                        </div>
                                        <div style="font-size:10.5px; color:#64748b;">
                                            Bawa sisa ${nf.format(sisa)} Kg • <b>+1 Rit (Rp ${nf.format(tarifPerRit)})</b>
                                        </div>
                                    </button>

                                    <button type="button" onclick="selectMultiArmadaSisaOption('truk_extra')" style="width:100%; text-align:left; padding:10px 12px; border-radius:10px; cursor:pointer; transition:all 0.15s ease; border:2px solid #0f766e; background:#f0fdfa;">
                                        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:3px;">
                                            <div style="font-size:12.5px; font-weight:800; color:#0f766e; display:flex; align-items:center; gap:5px;">
                                                <span class="material-symbols-outlined" style="font-size:16px; color:#0f766e;">rv_hookup</span> D 8749 UA (Truk) Bawa Sekalian
                                            </div>
                                            <span style="font-size:10px; font-weight:800; background:#0f766e; color:#fff; padding:2px 7px; border-radius:12px;">TAMBAH KE TRUK</span>
                                        </div>
                                        <div style="font-size:10.5px; color:#64748b;">
                                            Jatah Truk ditambah jadi ${nf.format(kg8749 + sisa)} Kg • <b>Tetap 1 Rit Truk</b>
                                        </div>
                                    </button>
                                </div>`;
                            } else {
                                let isBoth = curOpt === 'both_rit2';

                                optHtml += `
                                <div style="display:flex; flex-direction:column; gap:8px;">
                                    <button type="button" onclick="selectMultiArmadaSisaOption('both_rit2')" style="width:100%; text-align:left; padding:10px 12px; border-radius:10px; cursor:pointer; transition:all 0.15s ease; border:2px solid ${isBoth ? '#7c3aed' : '#e2e8f0'}; background:${isBoth ? '#f5f3ff' : '#ffffff'}; box-shadow:${isBoth ? '0 2px 8px rgba(124,58,237,0.18)' : 'none'};">
                                        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:3px;">
                                            <div style="font-size:12.5px; font-weight:800; color:${isBoth ? '#6b21a8' : '#1e293b'}; display:flex; align-items:center; gap:5px;">
                                                <span class="material-symbols-outlined" style="font-size:16px; color:#7c3aed;">local_shipping</span> D 8142 UK (Grand Max) & D 8707 UE (Carry) Narik Rit 2
                                            </div>
                                            ${isBoth ? '<span style="font-size:10px; font-weight:800; background:#7c3aed; color:#fff; padding:2px 7px; border-radius:12px;">✓ TERPILIH</span>' : '<span style="font-size:10px; font-weight:700; color:#94a3b8; border:1px solid #cbd5e1; padding:2px 7px; border-radius:12px;">PILIH</span>'}
                                        </div>
                                        <div style="font-size:10.5px; color:#64748b;">
                                            GranMax Rit 2 (1.500 Kg) + Carry Rit 2 (${nf.format(sisa - 1500)} Kg) • <b>+2 Rit (Rp ${nf.format(tarifPerRit * 2)})</b>
                                        </div>
                                    </button>

                                    <button type="button" onclick="selectMultiArmadaSisaOption('truk_extra')" style="width:100%; text-align:left; padding:10px 12px; border-radius:10px; cursor:pointer; transition:all 0.15s ease; border:2px solid #0f766e; background:#f0fdfa;">
                                        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:3px;">
                                            <div style="font-size:12.5px; font-weight:800; color:#0f766e; display:flex; align-items:center; gap:5px;">
                                                <span class="material-symbols-outlined" style="font-size:16px; color:#0f766e;">rv_hookup</span> D 8749 UA (Truk) Bawa Sekalian
                                            </div>
                                            <span style="font-size:10px; font-weight:800; background:#0f766e; color:#fff; padding:2px 7px; border-radius:12px;">TAMBAH KE TRUK</span>
                                        </div>
                                        <div style="font-size:10.5px; color:#64748b;">
                                            Jatah Truk ditambah jadi ${nf.format(kg8749 + sisa)} Kg • <b>Tetap 1 Rit Truk</b>
                                        </div>
                                    </button>
                                </div>`;
                            }

                            boxLangkah3.innerHTML = optHtml;
                        }
                    }

                    // Hitung total rit dan estimasi ongkir
                    let extraRit = 0;
                    if (sisa > 0 && window._multiArmadaSisaOption) {
                        if (window._multiArmadaSisaOption === 'adi_rit2' || window._multiArmadaSisaOption === 'hilman_rit2') extraRit = 1;
                        else if (window._multiArmadaSisaOption === 'both_rit2') extraRit = 2;
                    }

                    let totalRitAktif = rit8749 + rit8142 + rit8707 + extraRit;
                    let totalOngkirAktif = totalRitAktif * tarifPerRit;
                    let lblOngkir = document.getElementById('multi-armada-total-ongkir-label');
                    if (lblOngkir) lblOngkir.innerText = `Rp ${nf.format(totalOngkirAktif)} (${totalRitAktif} Rit)`;

                    // Update validation status box
                    let vBox = document.getElementById('multi-armada-validation-box');
                    let btn = document.getElementById('btn-konfirmasi-multi-armada');

                    if (vBox) {
                        if (Math.abs(sisa) < 0.1) {
                            vBox.style.background = '#f0fdf4';
                            vBox.style.color = '#15803d';
                            vBox.style.border = '1.5px solid #bbf7d0';
                            vBox.innerHTML = `<span class="material-symbols-outlined" style="font-size:18px;">check_circle</span> <span><b>Pas!</b> Semua ${nf.format(grandTotalKg)} Kg terbagi habis tanpa sisa.</span>`;
                            if (btn) btn.disabled = false;
                        } else if (sisa > 0) {
                            if (window._multiArmadaSisaOption) {
                                let optLabel = window._multiArmadaSisaOption === 'adi_rit2' ? 'GranMax Rit 2' :
                                               window._multiArmadaSisaOption === 'hilman_rit2' ? 'Carry Rit 2' :
                                               window._multiArmadaSisaOption === 'both_rit2' ? 'GranMax & Carry Rit 2' :
                                               'Alokasi Sisa';
                                vBox.style.background = '#f0fdf4';
                                vBox.style.color = '#15803d';
                                vBox.style.border = '1.5px solid #bbf7d0';
                                vBox.innerHTML = `<span class="material-symbols-outlined" style="font-size:18px;">check_circle</span> <span><b>Siap Kirim!</b> Sisa ${nf.format(sisa)} Kg dialokasikan via: <b>${optLabel}</b>.</span>`;
                                if (btn) btn.disabled = false;
                            } else {
                                vBox.style.background = '#fffbeb';
                                vBox.style.color = '#b45309';
                                vBox.style.border = '1.5px solid #fde68a';
                                vBox.innerHTML = `<span class="material-symbols-outlined" style="font-size:18px;">info</span> <span>Ada sisa <b>${nf.format(sisa)} Kg</b> belum terbagi. Pilih salah satu solusi di Langkah 3!</span>`;
                                if (btn) btn.disabled = true;
                            }
                        } else {
                            vBox.style.background = '#fef2f2';
                            vBox.style.color = '#b91c1c';
                            vBox.style.border = '1.5px solid #fecaca';
                            vBox.innerHTML = `<span class="material-symbols-outlined" style="font-size:18px;">error</span> <span>Alokasi berlebih <b>${nf.format(Math.abs(sisa))} Kg</b> dari total pesanan!</span>`;
                            if (btn) btn.disabled = true;
                        }
                    }
                }

                function konfirmasiMultiArmada() {
                    let nf = new Intl.NumberFormat('id-ID');
                    let grandTotalKg = window._multiArmadaGrandTotal || 0;
                    let tarifPerRit = window._multiArmadaTarifRit || 50000;

                    let chk8749 = document.getElementById('chk-armada-8749')?.checked;
                    let chk8142 = document.getElementById('chk-armada-8142')?.checked;
                    let chk8707 = document.getElementById('chk-armada-8707')?.checked;

                    let kg8749 = chk8749 ? (parseFloat(document.getElementById('input-kg-8749')?.value) || 0) : 0;
                    let kg8142 = chk8142 ? (parseFloat(document.getElementById('input-kg-8142')?.value) || 0) : 0;
                    let kg8707 = chk8707 ? (parseFloat(document.getElementById('input-kg-8707')?.value) || 0) : 0;

                    let plan = [];
                    if (kg8749 > 0) {
                        let r = kg8749 <= 1700 ? 1 : Math.max(1, Math.round(kg8749 / 1500));
                        plan.push({ armada: 'D 8749 UA', kg: kg8749, rit: r, nominal: r * tarifPerRit, label: 'D 8749 UA (Truk)' });
                    }
                    if (kg8142 > 0) {
                        plan.push({ armada: 'D 8142 UK', kg: kg8142, rit: 1, nominal: 1 * tarifPerRit, label: 'D 8142 UK (Grand Max - Rit 1)' });
                    }
                    if (kg8707 > 0) {
                        plan.push({ armada: 'D 8707 UE', kg: kg8707, rit: 1, nominal: 1 * tarifPerRit, label: 'D 8707 UE (Carry - Rit 1)' });
                    }

                    // Tambahkan alokasi sisa jika dipilih
                    let sisaOpt = window._multiArmadaSisaOption;
                    let sisaKg = window._multiArmadaSisaKg || 0;

                    if (sisaKg > 0 && sisaOpt) {
                        if (sisaOpt === 'adi_rit2') {
                            plan.push({ armada: 'D 8142 UK', kg: sisaKg, rit: 1, nominal: 1 * tarifPerRit, label: 'D 8142 UK (Grand Max - Rit 2)' });
                        } else if (sisaOpt === 'hilman_rit2') {
                            plan.push({ armada: 'D 8707 UE', kg: sisaKg, rit: 1, nominal: 1 * tarifPerRit, label: 'D 8707 UE (Carry - Rit 2)' });
                        } else if (sisaOpt === 'both_rit2') {
                            let p1 = Math.min(1500, sisaKg);
                            let p2 = sisaKg - p1;
                            plan.push({ armada: 'D 8142 UK', kg: p1, rit: 1, nominal: 1 * tarifPerRit, label: 'D 8142 UK (Grand Max - Rit 2)' });
                            if (p2 > 0) {
                                plan.push({ armada: 'D 8707 UE', kg: p2, rit: 1, nominal: 1 * tarifPerRit, label: 'D 8707 UE (Carry - Rit 2)' });
                            }
                        }
                    }

                    if (plan.length === 0) {
                        alert("Pilih minimal satu armada dan masukkan muatannya!");
                        return;
                    }

                    window.tempMultiArmadaPlan = plan;
                    let sortedPlan = [...plan].sort((a, b) => b.kg - a.kg);
                    let mainFleet = sortedPlan[0].armada;
                    window.tempSelectedArmada = mainFleet;
                    window.tempIsAmbilMandiri = false;

                    let totalRitSemua = plan.reduce((sum, p) => sum + p.rit, 0);
                    let totalOngkirSemua = totalRitSemua * tarifPerRit;
                    window.tempForceRitCount = totalRitSemua;

                    let inputOngkirEl = document.getElementById('ongkir');
                    if (inputOngkirEl) {
                        inputOngkirEl.value = totalOngkirSemua;
                        if (typeof formatOngkir === 'function') formatOngkir(inputOngkirEl);
                    }

                    let modal = document.getElementById('modal-multi-armada');
                    if (modal) {
                        modal.classList.add('hidden');
                        modal.style.display = 'none';
                    }

                    kirimData(window.tempKirimMode, true);
                }

                window.bukaModalMultiArmada = bukaModalMultiArmada;
                window.tutupModalMultiArmada = tutupModalMultiArmada;
                window.onMultiArmadaToggle = onMultiArmadaToggle;
                window.onMultiArmadaInputChange = onMultiArmadaInputChange;
                window.konfirmasiMultiArmada = konfirmasiMultiArmada;

                function prosesAmbilMandiriDariMulti() {
                    tutupModalMultiArmada();
                    prosesOngkirAmbil();
                }
                window.prosesAmbilMandiriDariMulti = prosesAmbilMandiriDariMulti;

                function getCabangKodeFromLokasi(lokasi) {
                    const mapLoc = { '/pm': 'PM', '/spn': 'SPN', '/rph': 'RPH', '/kandang': 'Kandang PM', '/spn_kandang': 'Kandang SPN' };
                    return mapLoc[lokasi] || 'PM';
                }

                function bangunBaseHash(payload, includeCabang = true) {
                    let rincianItems = [];
                    if (payload && payload.items) {
                        for (let pakan in payload.items) {
                            rincianItems.push(pakan + ":" + payload.items[pakan]);
                        }
                    }
                    let stringItem = rincianItems.join("|") + "_ONGKIR:" + ((payload && payload.ongkir) || "");
                    let core = `${payload.relasi}_${stringItem}_${payload.status}_${payload.tanggal}`;
                    if (!includeCabang) return core;
                    let cabangStr = getCabangKodeFromLokasi(payload.lokasi);
                    return `${cabangStr}_${core}`;
                }

                window.cblDailyTrxCache = window.cblDailyTrxCache || {};
                window.cblDailyTrxInFlight = window.cblDailyTrxInFlight || {};

                async function prefetchTransaksiHarian(tglInput) {
                    if (!navigator.onLine || typeof SUPA_URL === 'undefined') return [];
                    let tgl = tglInput || new Date().toISOString().split('T')[0];
                    if (window.cblDailyTrxInFlight[tgl]) return window.cblDailyTrxInFlight[tgl];

                    let req = (async () => {
                        try {
                            let controller = new AbortController();
                            let timer = setTimeout(() => controller.abort(), 3000);
                            let url = `${SUPA_URL}/rest/v1/transaksi_pakan?tanggal=eq.${encodeURIComponent(tgl)}&select=id,tanggal,cabang,status,relasi,pakan,qty,petugas,waktu_input,hash_str&order=id.desc&limit=500`;
                            let res = await fetch(url, {
                                headers: { 'apikey': SUPA_ANON_KEY, 'Authorization': `Bearer ${SUPA_ANON_KEY}` },
                                signal: controller.signal
                            });
                            clearTimeout(timer);
                            if (res.ok) {
                                let rows = await res.json();
                                if (Array.isArray(rows)) {
                                    window.cblDailyTrxCache[tgl] = { ts: Date.now(), rows: rows };
                                    return rows;
                                }
                            }
                        } catch (e) { /* Abaikan error prefetch di background */ }
                        return (window.cblDailyTrxCache[tgl] && window.cblDailyTrxCache[tgl].rows) || [];
                    })();

                    window.cblDailyTrxInFlight[tgl] = req;
                    try { return await req; } finally { delete window.cblDailyTrxInFlight[tgl]; }
                }

                function cariDuplikatDiRows(rows, payload, baseHash, legacyHash) {
                    if (!Array.isArray(rows) || rows.length === 0) return null;
                    let targetCabang = getCabangKodeFromLokasi(payload.lokasi).toLowerCase();
                    let targetRelasi = String(payload.relasi || '').trim().toLowerCase();
                    let targetStatus = String(payload.status || '').trim().toLowerCase();
                    let targetKeys = Object.keys(payload.items || {}).filter(k => (parseFloat(payload.items[k]) || 0) > 0);
                    if (targetKeys.length === 0) return null;

                    let groups = new Map();
                    rows.forEach(r => {
                        if (!r) return;
                        if (String(r.cabang || '').trim().toLowerCase() !== targetCabang) return;
                        if (String(r.status || '').trim().toLowerCase() !== targetStatus) return;
                        if (String(r.relasi || '').trim().toLowerCase() !== targetRelasi) return;

                        let pakanNama = String(r.pakan || '');
                        if (pakanNama === 'Ongkir Pengiriman') return;

                        let rawHash = String(r.hash_str || '');
                        let txKey = rawHash && pakanNama && rawHash.endsWith('_' + pakanNama)
                            ? rawHash.slice(0, -(pakanNama.length + 1))
                            : (rawHash || String(r.waktu_input || r.id || '').slice(0, 19));

                        if (!groups.has(txKey)) {
                            groups.set(txKey, {
                                txKey: txKey,
                                waktu_input: r.waktu_input,
                                petugas: r.petugas || 'Petugas',
                                items: {}
                            });
                        }
                        let g = groups.get(txKey);
                        g.items[pakanNama] = (g.items[pakanNama] || 0) + (parseFloat(r.qty) || 0);
                    });

                    for (let [, g] of groups) {
                        let hashMatch = (g.txKey === baseHash || g.txKey === legacyHash);
                        let gKeys = Object.keys(g.items);
                        let itemsMatch = gKeys.length === targetKeys.length && targetKeys.every(k =>
                            g.items[k] !== undefined && Math.abs((parseFloat(g.items[k]) || 0) - (parseFloat(payload.items[k]) || 0)) < 0.001
                        );

                        if (hashMatch || itemsMatch) {
                            let jamStr = '-';
                            if (g.waktu_input) {
                                try {
                                    jamStr = new Date(g.waktu_input).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
                                } catch (e) { jamStr = String(g.waktu_input).slice(11, 16); }
                            }
                            return { source: 'server', waktu: jamStr, petugas: g.petugas, teksWA: null };
                        }
                    }
                    return null;
                }

                async function cekDuplikatTransaksi(payload, baseHash, legacyHash, isMasukOrGilingan) {
                    // 1. Cek riwayat lokal (hari ini)
                    let now = new Date();
                    let todayStr = now.toLocaleDateString('id-ID');
                    let historyInput = JSON.parse(localStorage.getItem('history_input_v2') || "[]");
                    historyInput = historyInput.filter(h => h.dateStr === todayStr);
                    localStorage.setItem('history_input_v2', JSON.stringify(historyInput));

                    let dupLokal = historyInput.find(h => h.hash === baseHash || h.hash === legacyHash);
                    if (dupLokal) return { source: 'local', ...dupLokal };

                    // 2. Cek item yang sedang menunggu di keranjang aktif
                    if (Array.isArray(keranjangLaporan) && keranjangLaporan.length > 0) {
                        let dupKeranjang = keranjangLaporan.find(it => {
                            let hItem = bangunBaseHash(it, true);
                            return hItem === baseHash && !String(it.hashStr || '').includes('_copy_');
                        });
                        if (dupKeranjang) {
                            return {
                                source: 'keranjang',
                                waktu: 'di Keranjang saat ini',
                                petugas: dupKeranjang.petugas || activeUser || 'Anda',
                                teksWA: dupKeranjang.teksWA || null
                            };
                        }
                    }

                    // 3. Cek cache harian di RAM (termasuk update Realtime dari device lain)
                    let tgl = payload.tanggal;
                    let cached = window.cblDailyTrxCache && window.cblDailyTrxCache[tgl];
                    if (cached && Array.isArray(cached.rows)) {
                        let dupCached = cariDuplikatDiRows(cached.rows, payload, baseHash, legacyHash);
                        if (dupCached) return dupCached;
                    }

                    // 4. Cek live ke Supabase (timeout 2 detik) untuk Barang Masuk/Gilingan atau saat cache tanggal tsb belum ada
                    let cacheFresh = cached && (Date.now() - cached.ts < 45000);
                    if (navigator.onLine && (isMasukOrGilingan || !cacheFresh)) {
                        try {
                            let cabangStr = getCabangKodeFromLokasi(payload.lokasi);
                            let controller = new AbortController();
                            let timer = setTimeout(() => controller.abort(), 2000);
                            let url = `${SUPA_URL}/rest/v1/transaksi_pakan?tanggal=eq.${encodeURIComponent(tgl)}&cabang=eq.${encodeURIComponent(cabangStr)}&status=eq.${encodeURIComponent(payload.status)}&relasi=eq.${encodeURIComponent(payload.relasi)}&select=id,tanggal,cabang,status,relasi,pakan,qty,petugas,waktu_input,hash_str&order=id.desc&limit=100`;
                            let res = await fetch(url, {
                                headers: { 'apikey': SUPA_ANON_KEY, 'Authorization': `Bearer ${SUPA_ANON_KEY}` },
                                signal: controller.signal
                            });
                            clearTimeout(timer);
                            if (res.ok) {
                                let liveRows = await res.json();
                                if (Array.isArray(liveRows)) {
                                    // Perbarui cache harian untuk tanggal ini agar cek berikutnya makin cepat
                                    if (!window.cblDailyTrxCache[tgl]) {
                                        window.cblDailyTrxCache[tgl] = { ts: Date.now(), rows: liveRows };
                                    } else {
                                        let existingIds = new Set(window.cblDailyTrxCache[tgl].rows.map(r => r.id));
                                        liveRows.forEach(r => { if (!existingIds.has(r.id)) window.cblDailyTrxCache[tgl].rows.push(r); });
                                        window.cblDailyTrxCache[tgl].ts = Date.now();
                                    }
                                    let dupLive = cariDuplikatDiRows(liveRows, payload, baseHash, legacyHash);
                                    if (dupLive) return dupLive;
                                }
                            }
                        } catch (eLive) {
                            console.warn("Cek duplikat live dilewati (timeout/jaringan):", eLive.message || eLive);
                        }
                    }

                    return null;
                }

                function catatHistoryInputLokal(payload, teksWA) {
                    if (!payload || !payload.hashStr) return;
                    let now = new Date();
                    let todayStr = now.toLocaleDateString('id-ID');
                    let historyInput = JSON.parse(localStorage.getItem('history_input_v2') || "[]");
                    historyInput = historyInput.filter(h => h.dateStr === todayStr);
                    historyInput.push({
                        hash: payload.hashStr,
                        petugas: payload.petugas,
                        waktu: now.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }),
                        teksWA: teksWA || payload.teksWA || '',
                        dateStr: todayStr
                    });
                    localStorage.setItem('history_input_v2', JSON.stringify(historyInput));
                }

                window._isCheckingKirimData = false;
                function formatLabelArmadaWA(armadaRaw, isAmbilMandiri = false, multiArmadaPlan = null) {
                    if (Array.isArray(multiArmadaPlan) && multiArmadaPlan.length > 0) {
                        let planSummary = multiArmadaPlan
                            .map(p => `${p.label || p.armada} ${Number(p.kg || 0).toLocaleString('id-ID')} Kg`)
                            .join(', ');
                        return `Multi-Armada (${planSummary})`;
                    }

                    let arm = String(armadaRaw || '').trim();
                    let armLow = arm.toLowerCase();
                    if (isAmbilMandiri || armLow === 'ambil mandiri' || armLow === 'ambil sendiri') {
                        return 'Diambil Mandiri di Gudang';
                    }
                    if (!arm) return '';

                    let compact = arm.toUpperCase().replace(/\s+/g, '');
                    if (compact === 'D8707UE') return 'D 8707 UE (Carry)';
                    if (compact === 'D8142UK') return 'D 8142 UK (Grand Max)';
                    if (compact === 'D8749UA') return 'D 8749 UA (Truk)';
                    return arm;
                }

                async function kirimData(mode = 'langsung', skipOngkirModal = false) {
                    if (window._isCheckingKirimData) return;
                    window._isCheckingKirimData = true;
                    let btnTrigger = mode === 'keranjang' ? document.getElementById('btn-tambah-keranjang') : document.getElementById('btn-kirim-langsung');
                    let origBtnHtml = btnTrigger ? btnTrigger.innerHTML : null;
                    try {
                    tutupKeyboard();
                    let inputVal = document.getElementById('ekor').value.trim();
                    let isAngka = !isNaN(inputVal) && inputVal !== "";
                    let lokasiTerpilih = getLokasiAktif();
                    let isKandang = (lokasiTerpilih === '/kandang' || lokasiTerpilih === '/spn_kandang');
                    let valRelasi = isKandang ? document.getElementById('relasi_kandang').value : document.getElementById('relasi').value.trim();
                    let statusPilihan = document.getElementById('status').value;
                    let rLower = (valRelasi || "").toLowerCase();

                    // --- FILTER PENGECUALIAN POP-UP ONGKIR / DIKIRIM / DIAMBIL ---
                    let inputOngkirEl = document.getElementById('ongkir');
                    let ongkirNominal = parseFloat((inputOngkirEl?.value || '').replace(/[^0-9]/g, '')) || 0;
                    let relDataObj = globalRelasi.find(r => (r.nama || "").toLowerCase() === rLower);
                    let isKategoriMutasi = relDataObj && relDataObj.kategori && relDataObj.kategori.toLowerCase() === 'mutasi';
                    let isKategoriKonsumen = relDataObj && relDataObj.kategori && (
                        relDataObj.kategori.toLowerCase() === 'konsumen' || 
                        relDataObj.kategori.toLowerCase() === 'peternak' || 
                        relDataObj.kategori.toLowerCase() === 'mitra'
                    );

                    // 1. Relasi Gilingan (RL / RD / Darbun / Laktasi / Giling) -> Tidak ada ongkir & tanpa pop-up
                    let isGilinganRelasi = !isKategoriKonsumen && (
                        /\b(rl|rd)\b/i.test(valRelasi) || 
                        rLower === 'darbun' || 
                        rLower === 'laktasi' || 
                        rLower.includes('giling')
                    );

                    // 2. Laporan Pemakaian Kandang (Fasilitas Kandang atau Kelompok Sapi)
                    let kelompokSapi = ['kapalang', 'dewasa', 'jantan', 'laktasi', 'bunting', 'pedet', 'dara', 'kering', 'lokal', 'domba', 'kambing', 'kerbau', 'bx'];
                    let isKelompokSapi = !isKategoriKonsumen && kelompokSapi.includes(rLower);
                    let isPemakaianKandang = !isKategoriKonsumen && ongkirNominal === 0 && (
                        isKandang || 
                        isKelompokSapi || 
                        rLower === 'kandang' || 
                        rLower === 'kandang pm' || 
                        rLower === 'kandang spn'
                    );

                    // 3. Mutasi Cabang / Fasilitas Internal (RPH, SPN, Kandang, Pembibitan, Cibulakan, dll.)
                    let isMutasiInternal = !isKategoriKonsumen && (
                        isKategoriMutasi ||
                        rLower === 'rph' ||
                        rLower === 'spn' ||
                        rLower === 'pembibitan' ||
                        rLower === 'cibulakan' ||
                        rLower.includes('mutasi')
                    );

                    // 4. CEK & KONFIRMASI RELASI CERDAS (Anti-Typo / Anti-Akun Kembar sebelum simpan/ongkir)
                    if (!skipOngkirModal && statusPilihan === 'Keluar' && !isKandang && !isPemakaianKandang && !isGilinganRelasi && !isMutasiInternal && valRelasi && typeof window.konfirmasiRelasiCerdasSebelumKirimCBL === 'function') {
                        let konfRel = await window.konfirmasiRelasiCerdasSebelumKirimCBL(valRelasi);
                        if (!konfRel || !konfRel.ok) return;
                        if (konfRel.relasi && konfRel.relasi !== valRelasi) {
                            valRelasi = konfRel.relasi;
                            rLower = valRelasi.toLowerCase();
                            let inpRelEl = document.getElementById('relasi');
                            if (inpRelEl) inpRelEl.value = valRelasi;
                            if (konfRel.alamat && !document.getElementById('ekor').value.trim()) {
                                document.getElementById('ekor').value = konfRel.alamat;
                                inputVal = konfRel.alamat;
                            }
                            if (konfRel.noteAppend) {
                                let catEl = document.getElementById('catatan');
                                if (catEl && !catEl.value.includes(konfRel.noteAppend)) {
                                    catEl.value = catEl.value.trim() ? `${catEl.value.trim()} · ${konfRel.noteAppend}` : konfRel.noteAppend;
                                }
                            }
                            relDataObj = globalRelasi.find(r => (r.nama || "").toLowerCase() === rLower);
                            if (typeof updateLivePricingDisplay === 'function') updateLivePricingDisplay();
                        }
                    }

                    // Pop-up Dikirim / Diambil dikecualikan hanya untuk gilingan dan pemakaian pakan sapi sendiri
                    let skipPopupKirimAmbil = isGilinganRelasi || isPemakaianKandang;

                    let armadaSudahDitentukan = Boolean(window.tempSelectedArmada || (Array.isArray(window.tempMultiArmadaPlan) && window.tempMultiArmadaPlan.length > 0) || window.tempIsAmbilMandiri);

                    if (!skipOngkirModal && statusPilihan === 'Keluar' && !armadaSudahDitentukan && !skipPopupKirimAmbil) {
                        window.tempKirimMode = mode;

                        // 🚨 SATPAM MUATAN BESAR (> 7.500 Kg):
                        // Hitung total tonase (Kg) dari form yang diinput
                        let totalMuatanForm = 0;
                        if (typeof currentItems !== 'undefined') {
                            currentItems.forEach(function (item, index) {
                                let el = document.getElementById('qty-' + index);
                                if (el) {
                                    totalMuatanForm += (parseFloat(el.getAttribute('data-total')) || 0);
                                }
                            });
                        }

                        // Jika muatan melebihi batas 7.500 Kg dan bukan mutasi internal,
                        // LANGSUNG buka pop-up Multi-Armada tanpa transit ke modal pilihan armada biasa!
                        if (totalMuatanForm > 7500 && !isMutasiInternal) {
                            bukaModalMultiArmada();
                            return;
                        }

                        let subtext = document.getElementById('modal-ongkir-subtext');
                        if (subtext) {
                            subtext.innerText = isMutasiInternal 
                                ? "🚚 Mutasi Antar Cabang / Gudang (Tanpa Ongkir)" 
                                : "Pilih armada pengantaran atau ambil mandiri";
                        }
                        document.getElementById('modal-ongkir').classList.remove('hidden');
                        return;
                    }
                    // -------------------------------------------------------------

                    let isMutasiKandang = rLower.includes('kandang') || isMutasiInternal;

                    let isWajibEkor = isKandang || (statusPilihan === 'Keluar' && isKelompokSapi);
                    if (isWajibEkor && (!isAngka || parseFloat(inputVal) <= 0)) {
                        alert(isKandang
                            ? "⚠️ Jumlah Ekor wajib diisi untuk fasilitas Kandang!"
                            : `⚠️ Jumlah Ekor wajib diisi untuk pemakaian kelompok ternak (${valRelasi})!`);
                        document.getElementById('ekor')?.focus();
                        return;
                    }

                    let isBarangReturChecked = Boolean(document.getElementById('chk-barang-retur-masuk')?.checked);
                    let isReturTextMatch = rLower.includes('retur') || String(document.getElementById('catatan')?.value || '').toLowerCase().includes('retur');
                    let isReturMasukBebasSJ = isBarangReturChecked || isReturTextMatch || Boolean(window._returDOSelected);

                    if (!navigator.onLine && statusPilihan === 'Masuk' && !isMutasiKandang) { alert("Barang Masuk wajib ONLINE!"); return; }
                    if (statusPilihan === 'Masuk' && !fileBase64_SJ && !reusedUrlSJ && !isMutasiKandang && !isReturMasukBebasSJ) {
                        alert("Foto Surat Jalan wajib diisi! (Jika barang retur, centang 'Barang Retur' terlebih dahulu).");
                        return;
                    }

                    // 📦 AUTO-SUGGEST PO: Jika Barang Masuk belum ditautkan ke PO tapi ada PO MENUNGGU yang cocok pakan/tonasenya, konfirmasi 1-tap!
                    if (statusPilihan === 'Masuk' && !window.currentLinkedPOId && !isMutasiKandang && !isReturMasukBebasSJ && typeof window.konfirmasiAutoSuggestPOSebelumKirimCBL === 'function') {
                        let lanjutSimpanPO = await window.konfirmasiAutoSuggestPOSebelumKirimCBL();
                        if (!lanjutSimpanPO) return;
                    }

                    let inputNopolMasukVal = (statusPilihan === 'Masuk' && !isKandang)
                        ? String(document.getElementById('input_nopol_masuk')?.value || '').trim().toUpperCase()
                        : '';
                    let orangLuarBongkarVal = (statusPilihan === 'Masuk' && !isKandang)
                        ? Math.max(0, parseInt(window._orangLuarBongkarCount || 0, 10) || 0)
                        : 0;

                    // 🔥 SULAP: Paksa tanggal terisi dengan hari ini jika kosong, agar Hash (Sidik Jari) tidak kembar dengan hari sebelumnya!
                    let inputTglField = document.getElementById('tanggal').value;
                    let finalTglFix = inputTglField ? inputTglField : new Date().toISOString().split('T')[0];

                    // Hitung & validasi anti-dobel OPR Ekspedisi Truk Kantor (D 8749 UA: SJM 600rb/rit, KF 100/kg)
                    let oprEkspedisiPayload = null;
                    let chkOprEksp = document.getElementById('includeOprEkspedisi');
                    if (statusPilihan === 'Masuk' && chkOprEksp && chkOprEksp.checked && typeof hitungOprEkspedisiTrukAktif === 'function') {
                        let oprInfo = hitungOprEkspedisiTrukAktif();
                        if (oprInfo && oprInfo.eligible && oprInfo.nominal > 0) {
                            let allowOpr = true;
                            if (oprInfo.isSjm && navigator.onLine) {
                                try {
                                    let resCekOpr = await fetch(`${SUPA_URL}/rest/v1/cashflow?tanggal=eq.${encodeURIComponent(finalTglFix)}&kategori=eq.${encodeURIComponent('OPR Ekspedisi')}&relasi=ilike.*8749*&select=id,nominal,keterangan`, {
                                        headers: { 'apikey': SUPA_ANON_KEY, 'Authorization': `Bearer ${SUPA_ANON_KEY}` }
                                    });
                                    let existingOpr = resCekOpr.ok ? await resCekOpr.json().catch(() => []) : [];
                                    let hasSjmToday = (Array.isArray(existingOpr) ? existingOpr : []).some(r => String(r.keterangan || '').toLowerCase().includes('sjm'));
                                    if (hasSjmToday) {
                                        allowOpr = confirm(
                                            `⚠️ Sudah ada catatan OPR Ekspedisi SJM (Rp 600.000) pada ${finalTglFix} untuk Truk D 8749 UA.\n\nApakah ini Rit ke-2 di hari yang sama?\n• OK = Ya, Rit ke-2 (catat lagi Rp 600.000)\n• Batal = 1 Rit yang sama (lewati OPR Ekspedisi agar tidak dobel)`
                                        );
                                    }
                                } catch (eCekOpr) { }
                            }
                            if (allowOpr) {
                                oprEkspedisiPayload = { nominal: oprInfo.nominal, keterangan: oprInfo.keterangan, isSjm: oprInfo.isSjm };
                            }
                        }
                    }

                    let payload = {
                        device_id: window.myDeviceId,
                        petugas: activeUser,
                        lokasi: lokasiTerpilih,
                        tanggal: finalTglFix,
                        status: statusPilihan,
                        relasi: valRelasi,
                        forceRitCount: window.tempForceRitCount || null,
                        multiArmadaPlan: window.tempMultiArmadaPlan || null,
                        ekor: isAngka ? parseFloat(inputVal) : 0,
                        alamat: !isAngka ? inputVal : "",
                        ongkir: document.getElementById('ongkir').value,
                        catatan: document.getElementById('catatan').value,
                        blok_penyimpanan: document.querySelector('input[name="blok_radio"]:checked') ? document.querySelector('input[name="blok_radio"]:checked').value : "",
                        items: {},
                        detail_items: {},
                        nopol_masuk: inputNopolMasukVal,
                        reusedUrlSJ: (statusPilihan === 'Masuk' && reusedUrlSJ) ? reusedUrlSJ : "",
                        fileSJ: ((statusPilihan === 'Masuk' || (statusPilihan === 'Keluar' && lokasiTerpilih === '/spn')) && fileBase64_SJ) ? { base64: fileBase64_SJ, mime: fileMime_SJ } : null,
                        fileFotoTruk: (statusPilihan === 'Masuk' && !isKandang && fileBase64_Truk) ? { base64: fileBase64_Truk, mime: fileMime_Truk } : null,
                        isPending: true,
                        uangBongkar: document.getElementById('uangBongkar') ? document.getElementById('uangBongkar').checked : false,
                        oprEkspedisi: oprEkspedisiPayload,
                        kru_bongkar_ids: (statusPilihan === 'Masuk' && window._selectedKruBongkarIds) ? Array.from(window._selectedKruBongkarIds) : [],
                        orang_luar_bongkar: orangLuarBongkarVal,
                        kru_muat_keluar_ids: (statusPilihan === 'Keluar' && !isKandang && window._selectedKruMuatKeluarIds) ? Array.from(window._selectedKruMuatKeluarIds) : [],
                        kru_muat_keluar_roles: (statusPilihan === 'Keluar' && !isKandang && window._selectedKruMuatKeluarRoles) ? { ...window._selectedKruMuatKeluarRoles } : {},
                        kru_mutasi_ids: (statusPilihan === 'Keluar' && Array.isArray(window.tempKruMutasiIds)) ? [...window.tempKruMutasiIds] : [],
                        po_id: window.currentLinkedPOId
                    };
                    window.tempKruMutasiIds = [];
                    if (window._selectedKruBongkarIds) {
                        window._selectedKruBongkarIds.clear();
                        if (typeof renderKruBongkarMasukChips === 'function') renderKruBongkarMasukChips();
                    }
                    if (window._selectedKruMuatKeluarIds) {
                        window._selectedKruMuatKeluarIds.clear();
                        if (window._selectedKruMuatKeluarRoles) window._selectedKruMuatKeluarRoles = {};
                        if (typeof renderKruMuatKeluarChips === 'function') renderKruMuatKeluarChips();
                    }
                    window._orangLuarBongkarCount = 0;
                    let elOL = document.getElementById('val-orang-luar-bongkar');
                    if (elOL) elOL.innerText = '0';
                    let elNopolMsk = document.getElementById('input_nopol_masuk');
                    if (elNopolMsk) elNopolMsk.value = '';
                    let elChkRetur = document.getElementById('chk-barang-retur-masuk');
                    if (elChkRetur) { elChkRetur.checked = false; updateStatusWajibSJ(); }
                    let boxSalin = document.getElementById('box-daftar-salin-sj');
                    if (boxSalin) boxSalin.classList.add('hidden');
                    window.tempForceRitCount = null;
                    window.tempMultiArmadaPlan = null;

                    if (window.tempSelectedArmada) {
                        if (window.tempSelectedArmada === 'Ambil Mandiri' || window.tempIsAmbilMandiri) {
                            payload.isAmbilMandiri = true;
                            payload.armada = 'Ambil Mandiri';
                        } else {
                            payload.armada = window.tempSelectedArmada;
                        }
                        window.tempSelectedArmada = null; // reset
                        window.tempIsAmbilMandiri = false;
                    } else if (window.tempAmbilMandiriData && window.tempAmbilMandiriData.isAmbil) {
                        payload.isAmbilMandiri = true;
                        payload.armada = 'Ambil Mandiri';
                        window.tempAmbilMandiriData = null; // reset
                    }

                    payload.catatan = (payload.catatan || '').trim();

                    if (window.tempPendingSisaKg && window.tempPendingSisaKg > 0) {
                        let sisaFmt = Number(window.tempPendingSisaKg).toLocaleString('id-ID');
                        payload.catatan = `[SISA ${sisaFmt} Kg BELUM DIANTAR] ` + (payload.catatan || '');
                        window.tempPendingSisaKg = null; // reset
                    }

                    if (!payload.relasi) { alert("Relasi kosong!"); return; }

                    let totalItem = 0; let grandTotalKg = 0;
                    currentItems.forEach(function (item, index) {
                        let el = document.getElementById('qty-' + index);
                        let qty = parseFloat(el.getAttribute('data-total')) || 0;
                        if (qty > 0) {
                            payload.items[item.nama] = qty;
                            let tbi = (globalTargetKeluar[item.nama] && globalTargetKeluar[item.nama].batch_id) ? globalTargetKeluar[item.nama].batch_id : null;
                            payload.detail_items[item.nama] = { harga: item.harga, satuan: item.satuan, target_batch_id: tbi, tier: 'TUNGGAL' };
                            totalItem++;
                            grandTotalKg += qty;
                        }
                    });

                    let cekOngkir = parseFloat(String(payload.ongkir).replace(/[^0-9]/g, '')) || 0;
                    if (totalItem === 0 && cekOngkir === 0 && !payload.uangBongkar) {
                        alert("⚠️ Pilih minimal satu pakan, atau isi nominal Ongkir!");
                        return;
                    }

                    // --- HITUNG SKEMA HARGA (KELUAR KOMERSIAL) ATAU RETUR KONSUMEN (MASUK) ---
                    let isPenjualanKomersial = (!isKandang && statusPilihan === 'Keluar' && !isGilinganRelasi && !isPemakaianKandang && !isMutasiInternal);
                    let pricingSummary = null;
                    let returDampak = null;

                    if (isPenjualanKomersial && totalItem > 0) {
                        let isAdminPin = (typeof currentLoggedPin !== 'undefined' && currentLoggedPin === '1234');
                        let forceGrosir = Boolean(isAdminPin && document.getElementById('chk-override-grosir')?.checked);
                        pricingSummary = hitungSkemaHargaDO(payload.items, { forceGrosir, isKomersial: true, relasi: payload.relasi });
                        payload.kode_do = 'DO-' + finalTglFix.replace(/-/g, '') + '-' + String(Date.now()).slice(-6) + String(Math.floor(Math.random() * 90 + 10));
                        payload.forceGrosir = forceGrosir;

                        for (let pName in pricingSummary.itemDetails) {
                            if (payload.detail_items[pName]) {
                                payload.detail_items[pName].harga = pricingSummary.itemDetails[pName].harga;
                                payload.detail_items[pName].tier = pricingSummary.itemDetails[pName].tier;
                            }
                        }
                        if (forceGrosir && pricingSummary.totalAkumulasiKg < pricingSummary.minKg && !payload.catatan.includes('[OVERRIDE GROSIR ADMIN]')) {
                            payload.catatan = ('[OVERRIDE GROSIR ADMIN] ' + payload.catatan).trim();
                        }
                    } else if (!isKandang && statusPilihan === 'Masuk' && !isMutasiKandang && isRelasiKonsumenKomersial(valRelasi, lokasiTerpilih) && totalItem > 0) {
                        let selRetVal = document.getElementById('retur-do-select')?.value || '';
                        if (!selRetVal && (window._returDOListCache || []).length > 0) {
                            if (!confirm("Anda belum memilih DO Asal yang diretur.\n\nKlik OK jika ingin lanjut sebagai retur manual (harga 0 dulu, diisi Admin di Data Mentah), atau Cancel untuk memilih DO asal.")) {
                                return;
                            }
                        }
                        if (window._returDOSelected) {
                            let sifatRetur = document.getElementById('retur-sifat-tukar')?.checked ? 'tukar' : 'kurangi';
                            returDampak = hitungDampakReturDO(window._returDOSelected, payload.items, sifatRetur);
                            payload.kode_do_asal = returDampak.kode_do_asal;
                            payload.returMeta = returDampak;
                            for (let pName in returDampak.itemPrices) {
                                if (payload.detail_items[pName]) {
                                    payload.detail_items[pName].harga = returDampak.itemPrices[pName].harga;
                                    payload.detail_items[pName].tier = returDampak.itemPrices[pName].tier;
                                }
                            }
                            let doParts = String(returDampak.tanggal_do || '').split('-');
                            let tglDoIndo = doParts.length === 3 ? `${doParts[2]}/${doParts[1]}/${doParts[0]}` : returDampak.tanggal_do;
                            let sifatTxt = sifatRetur === 'tukar' ? 'Tukar Barang (Grosir Tetap)' : (returDampak.gugurGrosir ? 'Kurangi Order - Grosir Gugur ke Reguler' : 'Kurangi Order');
                            let ringkasDoAsal = window._returDOSelected.items.map(it => `${it.pakan} ${Number(it.qty).toLocaleString('id-ID')}kg`).join(', ');
                            let tagRetur = `[RETUR DO ${tglDoIndo} • ${sifatTxt} | Asal: ${ringkasDoAsal}]`;
                            payload.catatan = (tagRetur + (payload.catatan ? ' ' + payload.catatan : '')).trim();
                        }
                    } else if (isMutasiKandang || isGilinganRelasi || isPemakaianKandang) {
                        for (let pName in payload.detail_items) {
                            payload.detail_items[pName].harga = 0;
                            payload.detail_items[pName].tier = 'NON_JUAL';
                        }
                    }

                    let dObj = payload.tanggal ? new Date(payload.tanggal) : new Date();
                    let tglFormatShort = ("0" + dObj.getDate()).slice(-2) + "/" + ("0" + (dObj.getMonth() + 1)).slice(-2) + "/" + dObj.getFullYear().toString().substring(2);

                    // --- PREDIKSI FOLDER PAKET & URL FOTO BARANG MASUK / GILINGAN ---
                    let predictedUrlSJ = payload.reusedUrlSJ || "";
                    let predictedUrlTruk = "";
                    let hasNewSJ = Boolean((statusPilihan === 'Masuk' || (statusPilihan === 'Keluar' && lokasiTerpilih === '/spn')) && fileBase64_SJ);
                    let hasNewTruk = Boolean(statusPilihan === 'Masuk' && !isKandang && fileBase64_Truk);

                    if (hasNewSJ || hasNewTruk) {
                        let mapLoc = { '/pm': 'PM', '/spn': 'SPN', '/rph': 'RPH', '/kandang': 'Kandang_PM', '/spn_kandang': 'Kandang_SPN' };
                        let cabangStr = mapLoc[lokasiTerpilih] || 'PM';
                        let isGilingan = (statusPilihan === 'Keluar' && lokasiTerpilih === '/spn');
                        let dd = ("0" + dObj.getDate()).slice(-2);
                        let mm = ("0" + (dObj.getMonth() + 1)).slice(-2);
                        let yyyy = dObj.getFullYear().toString();
                        let yy = yyyy.slice(-2);

                        let now = new Date();
                        let jamMenit = ("0" + now.getHours()).slice(-2) + ("0" + now.getMinutes()).slice(-2);
                        let uniqueCode = (Date.now() % 1000).toString().padStart(3, '0');

                        let arrPakan = [];
                        for (let key in payload.items) {
                            let sNama = (typeof singkatNamaPakan === 'function') ? singkatNamaPakan(key) : key.slice(0, 4);
                            arrPakan.push(`${sNama}${Math.round(parseFloat(payload.items[key]) || 0)}`);
                        }
                        let pakanRingkas = arrPakan.length > 2 ? (arrPakan.slice(0, 2).join('_') + '_dll') : (arrPakan.join('_') || 'PAKAN');

                        if (isGilingan) {
                            let targetFolder = 'bukti_giling';
                            let rawNamaGiling = `GILING_${cabangStr}_${dd}${mm}${yy}_${pakanRingkas}_${jamMenit}_${uniqueCode}`;
                            let namaFilePasti = rawNamaGiling.replace(/[^a-zA-Z0-9]/g, '_') + '.jpg';
                            predictedUrlSJ = `${SUPA_URL}/storage/v1/object/public/berkas_cbl/${targetFolder}/${namaFilePasti}`;
                            payload.namaFileSJPasti = namaFilePasti;
                            payload.targetFolderSJPasti = targetFolder;
                            payload.urlSJPasti = predictedUrlSJ;
                        } else {
                            let nopolClean = String(payload.nopol_masuk || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
                            let folderKeyParts = [dd, cabangStr.replace(/[^A-Za-z0-9]/g, ''), pakanRingkas.replace(/[^A-Za-z0-9_]/g, '')];
                            if (nopolClean) folderKeyParts.push(nopolClean);
                            folderKeyParts.push(`${jamMenit}${uniqueCode}`);
                            let folderPaket = folderKeyParts.filter(Boolean).join('_').replace(/[^A-Za-z0-9_]/g, '_');
                            let targetFolder = `bukti_masuk/${yyyy}-${mm}/${folderPaket}`;
                            payload.targetFolderSJPasti = targetFolder;
                            if (hasNewSJ) {
                                payload.namaFileSJPasti = 'sj.jpg';
                                predictedUrlSJ = `${SUPA_URL}/storage/v1/object/public/berkas_cbl/${targetFolder}/sj.jpg`;
                                payload.urlSJPasti = predictedUrlSJ;
                            }
                            if (hasNewTruk) {
                                payload.namaFileTrukPasti = 'truk_muatan.jpg';
                                predictedUrlTruk = `${SUPA_URL}/storage/v1/object/public/berkas_cbl/${targetFolder}/truk_muatan.jpg`;
                                payload.urlFotoTrukPasti = predictedUrlTruk;
                            }
                        }
                    } else if (payload.reusedUrlSJ) {
                        payload.urlSJPasti = payload.reusedUrlSJ;
                        payload.sjUploadedDone = true;
                    }
                    // ---------------------------------------------------------

                    let rincianHTML = ``; let teksWA = ``;
                    let isMinusWarning = false;
                    let txtMinus = "";

                    if (!isKandang) {
                        rincianHTML += `<div style="display:flex; justify-content:space-between; margin-bottom:5px;"><span>Relasi:</span> <b style="color:#8AA624; font-size:14px;">${payload.relasi}</b></div>`;

                        let grandTotal = 0; let ringkasanItem = ""; let totalNilaiPakanModal = 0;
                        let nfModal = new Intl.NumberFormat('id-ID');
                        for (let key in payload.items) {
                            let qtyKg = payload.items[key]; grandTotal += qtyKg;
                            let itemIndex = currentItems.findIndex(i => i.nama === key);
                            let elTarget = document.getElementById('qty-' + itemIndex);
                            let jmlKarung = parseFloat(elTarget.getAttribute('data-karung')) || 0;
                            let itemObj = currentItems[itemIndex]; let satuan = itemObj.satuan || "Kg"; let namaKemasan = (satuan.toLowerCase() === 'ltr' || key.toLowerCase().includes('bio smart')) ? "Jirigen" : "Karung";
                            let detItem = payload.detail_items[key] || {};
                            let hargaSatItem = Number(detItem.harga) || 0;
                            let tierItem = detItem.tier || '';
                            let subRpItem = qtyKg * hargaSatItem;
                            if ((isPenjualanKomersial || returDampak) && hargaSatItem > 0) totalNilaiPakanModal += subRpItem;

                            let badgeTierHtml = '';
                            let tagTierWA = '';
                            if (isPenjualanKomersial && hargaSatItem > 0) {
                                let tColor = tierItem === 'GROSIR' ? '#15803d' : (tierItem === 'REGULER' ? '#b45309' : '#0369a1');
                                let tBg = tierItem === 'GROSIR' ? '#dcfce7' : (tierItem === 'REGULER' ? '#fef3c7' : '#e0f2fe');
                                badgeTierHtml = `<div style="font-size:10px; color:${tColor};"><span style="background:${tBg}; padding:1px 5px; border-radius:4px; font-weight:800;">${tierItem}</span> @Rp ${nfModal.format(hargaSatItem)}/Kg = <b>Rp ${nfModal.format(subRpItem)}</b></div>`;
                                tagTierWA = ` [${tierItem} @${nfModal.format(hargaSatItem)}]`;
                            } else if (returDampak && hargaSatItem > 0) {
                                badgeTierHtml = `<div style="font-size:10px; color:#b45309;">Retur @Rp ${nfModal.format(hargaSatItem)}/Kg = <b>-Rp ${nfModal.format(subRpItem)}</b></div>`;
                                tagTierWA = ` [Retur @${nfModal.format(hargaSatItem)}]`;
                            }

                            if (jmlKarung > 0) {
                                let formatKr = Number.isInteger(jmlKarung) ? jmlKarung : jmlKarung.toFixed(2);
                                rincianHTML += `<div style="margin-bottom:5px;"><div style="display:flex; justify-content:space-between;"><span>${key}</span> <b>${Number(qtyKg).toLocaleString('id-ID')} Kg <span style="font-weight:normal; font-size:10px; color:#888;">(${formatKr} ${namaKemasan})</span></b></div>${badgeTierHtml}</div>`;
                                ringkasanItem += `• ${key}: ${Number(qtyKg).toLocaleString('id-ID')} Kg | ${formatKr} ${namaKemasan}${tagTierWA}\n`;
                            } else {
                                rincianHTML += `<div style="margin-bottom:5px;"><div style="display:flex; justify-content:space-between;"><span>${key}</span> <b>${Number(qtyKg).toLocaleString('id-ID')} Kg</b></div>${badgeTierHtml}</div>`;
                                ringkasanItem += `• ${key}: ${Number(qtyKg).toLocaleString('id-ID')} Kg${tagTierWA}\n`;
                            }
                        }

                        rincianHTML += `<hr style="border:0; border-top:1px dashed #ccc; margin:10px 0;"><div style="display:flex; justify-content:space-between; font-size:15px; color:#8AA624;"><span><b>TOTAL:</b></span> <b>${Number(grandTotal).toLocaleString('id-ID')} Kg</b></div>`;
                        if (isPenjualanKomersial && totalNilaiPakanModal > 0) {
                            let skemaTxt = pricingSummary && pricingSummary.isGrosirAktif ? 'GROSIR' : 'REGULER';
                            rincianHTML += `<div style="display:flex; justify-content:space-between; margin-top:4px; font-size:12px; color:#1e3a8a; font-weight:800;"><span>Subtotal Pakan (${skemaTxt}):</span> <b>Rp ${nfModal.format(totalNilaiPakanModal)}</b></div>`;
                        } else if (returDampak && totalNilaiPakanModal > 0) {
                            rincianHTML += `<div style="display:flex; justify-content:space-between; margin-top:4px; font-size:12px; color:#b45309; font-weight:800;"><span>Nilai Retur Piutang:</span> <b>- Rp ${nfModal.format(totalNilaiPakanModal)}</b></div>`;
                            if (returDampak.gugurGrosir) {
                                rincianHTML += `<div style="margin-top:6px; padding:7px; background:#fef2f2; border:1px solid #fecaca; border-radius:6px; font-size:10.5px; color:#b91c1c; font-weight:700;">⚠️ Sisa akumulasi DO asal tinggal ${nfModal.format(returDampak.sisaAkumulasi)} Kg (&lt;500 Kg). DO asal otomatis dinaikkan ke Harga Reguler.</div>`;
                            }
                        }

                        let infoArmadaWA = formatLabelArmadaWA(payload.armada, payload.isAmbilMandiri, payload.multiArmadaPlan);

                        if (cekOngkir > 0) {
                            let ritInfo = payload.forceRitCount ? ` (${payload.forceRitCount} Rit)` : '';
                            rincianHTML += `<div style="display:flex; justify-content:space-between; margin-top:6px; font-size:12px; color:#15803d; font-weight:700;"><span>Ongkir Pengiriman${ritInfo}:</span> <b>Rp ${Number(cekOngkir).toLocaleString('id-ID')}</b></div>`;
                        }

                        if (payload.multiArmadaPlan && payload.multiArmadaPlan.length > 0) {
                            let planListHtml = payload.multiArmadaPlan.map(p => `• <b>${p.label || p.armada}</b>: ${Number(p.kg).toLocaleString('id-ID')} Kg (${p.rit} Rit)`).join('<br>');
                            rincianHTML += `<div style="margin-top:10px; padding:10px; background:#f5f3ff; color:#6b21a8; border:1px solid #ddd6fe; border-radius:8px; font-size:11px;"><b>Alokasi Multi-Armada:</b><div style="margin-top:4px;">${planListHtml}</div></div>`;
                        } else if (infoArmadaWA && payload.status !== 'Masuk') {
                            let safeArmadaHtml = String(infoArmadaWA).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
                            rincianHTML += `<div style="display:flex; justify-content:space-between; margin-top:4px; font-size:11.5px; color:#1e3a8a; font-weight:700; gap:8px;"><span>Armada:</span> <span style="text-align:right;">${safeArmadaHtml}</span></div>`;
                        }

                        if (payload.catatan) rincianHTML += `<div style="margin-top:12px; padding:10px; background:#fff3e0; color:#e65100; border-radius:8px; font-size:11px;"><b>Catatan:</b> ${payload.catatan}</div>`;

                        if (payload.uangBongkar) {
                            let tarifBm = getTarifBongkarMuatPerKg(payload.lokasi, payload.tanggal);
                            let biayaBongkar = Math.round(grandTotal * tarifBm);
                            rincianHTML += `<div style="margin-top:10px; padding:10px; background:#ffebee; color:#c62828; border-radius:8px; font-size:12px; border: 1px dashed #c62828;"><b>Bongkar Muat (@Rp ${tarifBm}/Kg - Cash Out):</b> Rp ${Number(biayaBongkar).toLocaleString('id-ID')}</div>`;
                        }

                        let locLabel = payload.lokasi === '/pm' ? 'PM' : payload.lokasi === '/spn' ? 'SPN' : 'RPH';

                        if (predictedUrlSJ || predictedUrlTruk) {
                            let safeTitleP = String(payload.relasi || 'Dokumentasi Masuk').replace(/'/g, "\\'");
                            let safeSubP = `${locLabel}${payload.nopol_masuk ? ' · NOPOL ' + payload.nopol_masuk : ''}`.replace(/'/g, "\\'");
                            let safeSJP = String(predictedUrlSJ || '').replace(/'/g, "\\'");
                            let safeTrukP = String(predictedUrlTruk || '').replace(/'/g, "\\'");
                            rincianHTML += `<div style="margin-top:8px; font-size:10px;"><button type="button" onclick="bukaModalGaleriPaketMasuk({ title: '${safeTitleP}', subtitle: '${safeSubP}', linkSJ: '${safeSJP}', linkTruk: '${safeTrukP}' })" style="background:#eff6ff; color:#1d4ed8; border:1px solid #bfdbfe; border-radius:6px; padding:4px 8px; font-size:10px; font-weight:700; cursor:pointer;">Lihat Paket Lampiran (${(predictedUrlSJ ? 1 : 0) + (predictedUrlTruk ? 1 : 0)} Foto)</button></div>`;
                        }

                        let tglFormatWA = ("0" + dObj.getDate()).slice(-2) + "/" + ("0" + (dObj.getMonth() + 1)).slice(-2) + "/" + dObj.getFullYear();
                        let infoAlamat = payload.alamat ? payload.alamat : (payload.ekor > 0 ? payload.ekor + " Ekor" : "-");

                        let usersListWA = (window.tripState && Array.isArray(window.tripState.cachedUsers)) ? window.tripState.cachedUsers : [];
                        let userMapWA = {};
                        usersListWA.forEach(u => { if (u && u.id) userMapWA[Number(u.id)] = u.nama; });
                        let formatNamaKruWA = (idsArr, olCount = 0) => {
                            let names = (Array.isArray(idsArr) ? idsArr : []).map(id => userMapWA[Number(id)] || '').filter(Boolean);
                            let olNum = Math.max(0, parseInt(olCount || 0, 10) || 0);
                            if (olNum > 0) names.push(`+${olNum} Orang Luar`);
                            return names.join(', ');
                        };

                        if (payload.status === 'Masuk') {
                            let infoKruMasukWA = formatNamaKruWA(payload.kru_bongkar_ids, payload.orang_luar_bongkar);
                            teksWA = `*LAPORAN PAKAN MASUK, ${tglFormatWA}*\n`;
                            let suppInfo = payload.ongkir ? `Supplier: ${payload.ongkir}` : `Gudang: ${payload.relasi}`;
                            teksWA += `*GUDANG ${locLabel} | ${suppInfo}*\n`;
                            if (payload.nopol_masuk) teksWA += `NOPOL Truk: ${payload.nopol_masuk}\n`;
                            if (infoAlamat !== "-") teksWA += `Alamat: ${infoAlamat}\n`;
                            teksWA += `${ringkasanItem}`;
                            teksWA += `Total: ${Number(grandTotal).toLocaleString('id-ID')} Kg\n\n`;
                            if (infoKruMasukWA) teksWA += `Kru: ${infoKruMasukWA}\n`;
                            teksWA += `Petugas: ${payload.petugas}\n`;

                            let paketLinkWA = buatLinkPaketWA(predictedUrlSJ, predictedUrlTruk, payload.nopol_masuk || '');
                            if (paketLinkWA) teksWA += `\n${paketLinkWA.label}: ${paketLinkWA.url}\n`;

                            let arrBawah = [];
                            if (payload.uangBongkar) {
                                let tarifBm = getTarifBongkarMuatPerKg(payload.lokasi, payload.tanggal);
                                let biayaBongkar = Math.round(grandTotal * tarifBm);
                                arrBawah.push(`Bongkar Muat (Cash Out): Rp ${Number(biayaBongkar).toLocaleString('id-ID')}`);
                            }
                            if (payload.catatan) arrBawah.push(`Catatan: ${payload.catatan}`);

                            if (arrBawah.length > 0) teksWA += `\n${arrBawah.join(' | ')}`;

                        } else {
                            let kruKeluarIdsWA = (Array.isArray(payload.kru_muat_keluar_ids) && payload.kru_muat_keluar_ids.length > 0)
                                ? payload.kru_muat_keluar_ids
                                : (Array.isArray(payload.kru_mutasi_ids) ? payload.kru_mutasi_ids : []);
                            let infoKruKeluarWA = formatNamaKruWA(kruKeluarIdsWA, 0);
                            let relasiLabel = payload.status === 'Keluar' ? 'Konsumen' : 'Relasi';
                            teksWA = `*LAPORAN PAKAN ${payload.status.toUpperCase()}, ${tglFormatWA}*\n`;
                            teksWA += `*GUDANG ${locLabel} | ${relasiLabel}: ${payload.relasi}*\n`;
                            if (infoAlamat !== "-") teksWA += `Alamat: ${infoAlamat}\n`;
                            if (cekOngkir > 0) teksWA += `Ongkir: ${payload.ongkir}\n`;
                            teksWA += `${ringkasanItem}`;
                            teksWA += `Total: ${Number(grandTotal).toLocaleString('id-ID')} Kg\n\n`;
                            if (infoArmadaWA) teksWA += `_Armada: ${infoArmadaWA}_\n`;
                            if (infoKruKeluarWA) teksWA += `Kru: ${infoKruKeluarWA}\n`;
                            teksWA += `Petugas: ${payload.petugas}\n`;

                            let linkNama = (payload.status === 'Keluar' && payload.lokasi === '/spn') ? 'Lampiran Giling' : 'Lampiran SJ';
                            if (predictedUrlSJ) teksWA += `\n🔗 ${linkNama}: ${predictedUrlSJ}\n`;

                            let arrBawah = [];
                            if (payload.catatan) arrBawah.push(`Catatan: ${payload.catatan}`);
                            if (arrBawah.length > 0) teksWA += `\n${arrBawah.join(' | ')}`;
                        }

                    } else {
                        rincianHTML += `<div style="display:flex; justify-content:space-between; margin-bottom:5px;"><span>Kandang:</span> <b style="color:#8AA624; font-size:14px;">${payload.relasi}</b></div>`;
                        rincianHTML += `<div style="display:flex; justify-content:space-between; margin-bottom:5px;"><span>Ekor:</span> <b>${payload.ekor || '-'}</b></div>`;
                        rincianHTML += `<hr style="border:0; border-top:1px dashed #ccc; margin:10px 0;">`;
                        let grandTotal = 0; let ringkasanItemKandang = "";

                        for (let key in payload.items) {
                            let qty = payload.items[key]; grandTotal += qty;
                            let avgTxt = (payload.ekor > 0) ? `${parseFloat((qty / payload.ekor).toFixed(2))}kg/Ekor` : "(Avg /ekor)";
                            rincianHTML += `<div style="display:flex; justify-content:space-between; margin-bottom:3px;"><span>${key}</span> <b>${qty} Kg <span style="font-weight:normal; font-size:10px; color:#888;">${avgTxt}</span></b></div>`;
                            ringkasanItemKandang += `• ${key}: ${qty} Kg ${avgTxt}\n`;

                            let sisaDiKandang = globalStokAktif[key] || 0;
                            if (qty > sisaDiKandang) {
                                isMinusWarning = true;
                                txtMinus += `⚠️ ${key} (Minus ${qty - sisaDiKandang} Kg)\n`;
                            }
                        }
                        let totalAvg = payload.ekor > 0 ? parseFloat((grandTotal / payload.ekor).toFixed(2)) : 0;
                        rincianHTML += `<hr style="border:0; border-top:1px dashed #ccc; margin:10px 0;"><div style="display:flex; justify-content:space-between; font-size:14px; color:#8AA624;"><span><b>TOTAL:</b></span> <b>${grandTotal} Kg <span style="font-weight:normal; font-size:10px; color:#888;">(${totalAvg}kg/Ekor)</span></b></div>`;

                        if (isMinusWarning) {
                            rincianHTML = `<div style="background:#ffebee; color:#c62828; padding:10px; border-radius:8px; border:1px dashed #c62828; font-size:11px; margin-bottom:15px; font-weight:bold;">
                      🚨 STOK KANDANG MINUS!<br>Harap segera lapor ke admin untuk mutasi stok dari gudang utama.<br>
                      ${txtMinus.replace(/\n/g, '<br>')}
                  </div>` + rincianHTML;
                        }

                        let tglFormatWA = ("0" + dObj.getDate()).slice(-2) + "/" + ("0" + (dObj.getMonth() + 1)).slice(-2) + "/" + dObj.getFullYear();
                        teksWA = `*LAPORAN PAKAN KANDANG, ${tglFormatWA}*\n\n`;
                        teksWA += `Kelompok: ${payload.relasi}\n`;
                        if (payload.ekor > 0) teksWA += `Jumlah: ${payload.ekor} Ekor\n`;
                        teksWA += `${ringkasanItemKandang}\n`;
                        teksWA += `*Total: ${grandTotal} Kg*\n\n`;

                        if (isMinusWarning) { teksWA += `🚨 *INFO ADMIN:* Laporan ini menyebabkan stok kandang minus. Segera cross-check dan Mutasi!\n\n`; }

                        teksWA += `_Petugas: ${payload.petugas}_`;
                    }

                    // Cek apakah ini transaksi gilingan (RD / RL)
                    let relasiCek = payload.relasi.toLowerCase();
                    let isGilingan = (relasiCek.includes("rd") || relasiCek.includes("rl"));

                    // Bypass WA jika lokasi di kandang ATAU transaksinya adalah gilingan
                    let skipWA = (payload.lokasi === '/kandang' || payload.lokasi === '/spn_kandang' || isGilingan);
                    if (isMinusWarning) {
                        skipWA = false;
                    }

                    // --- LOGIKA TOMBOL MODAL (ADMIN VS PETUGAS) ---
                    let isAdmin = (currentLoggedPin === "1234");
                    let btnSimpan = document.getElementById('btn-confirm-simpan');
                    let btnWA = document.getElementById('btn-confirm-wa');

                    if (skipWA) {
                        if (btnSimpan) btnSimpan.style.display = 'block';
                        if (btnWA) btnWA.style.display = 'none';
                    } else {
                        if (isAdmin) {
                            if (btnSimpan) btnSimpan.style.display = 'block';
                            if (btnWA) {
                                btnWA.style.display = 'block';
                                btnWA.innerHTML = '<span class="material-symbols-outlined" style="font-size:16px;">content_copy</span> Copy Laporan';
                            }
                        } else {
                            if (btnSimpan) btnSimpan.style.display = 'none';
                            if (btnWA) {
                                btnWA.style.display = 'block';
                                btnWA.innerHTML = '<span class="material-symbols-outlined" style="font-size:16px;">send_to_mobile</span> Lapor Admin (WA)';
                            }
                        }
                    }

                    // --- LOGIKA PROTEKSI DOUBLE INPUT CERDAS (LOKAL + KERANJANG + SERVER) ---
                    let hashStr = bangunBaseHash(payload, true);
                    let legacyHash = bangunBaseHash(payload, false);
                    let isMasukOrGilingan = (payload.status === "Masuk" || payload.status === "Masuk (Retur)" || isGilingan);

                    if (btnTrigger && navigator.onLine && isMasukOrGilingan) {
                        btnTrigger.innerHTML = `<span class="material-symbols-outlined icon-spin" style="font-size:16px;">sync</span> Memeriksa...`;
                    }
                    let duplikat = await cekDuplikatTransaksi(payload, hashStr, legacyHash, isMasukOrGilingan);
                    if (btnTrigger && origBtnHtml !== null) {
                        btnTrigger.innerHTML = origBtnHtml;
                    }

                    if (duplikat) {
                        if (isMasukOrGilingan) {
                            let sumberInfo = duplikat.source === 'server'
                                ? `sudah masuk ke server pada pukul ${duplikat.waktu} oleh ${duplikat.petugas}`
                                : (duplikat.source === 'keranjang'
                                    ? `sudah ada ${duplikat.waktu}`
                                    : `sudah diinput pada pukul ${duplikat.waktu}`);

                            let txtAlert = isGilingan ?
                                `⚠️ GILINGAN IDENTIK TERDETEKSI!\n\nCampuran gilingan dengan formula dan jumlah ini ${sumberInfo}.\n\nApakah ini memang gilingan KEDUA (berbeda) yang kebetulan formulanya sama persis? Klik OK untuk tetap menyimpan.` :
                                `⚠️ TRUK/BARANG IDENTIK TERDETEKSI!\n\nBarang dengan jenis dan jumlah ini ${sumberInfo}.\n\nApakah ini memang kiriman KEDUA (berbeda) yang kebetulan jumlahnya sama persis? Klik OK untuk tetap menyimpan.`;

                            let lanjut = confirm(txtAlert);
                            if (!lanjut) return;

                            // Tambahkan stempel copy unik per waktu + perangkat agar lolos dari unique_hash_str Supabase!
                            let devSuffix = String(window.myDeviceId || 'DEV').replace(/[^a-zA-Z0-9]/g, '').slice(-4);
                            hashStr = hashStr + "_copy_" + Date.now() + (devSuffix ? "_" + devSuffix : "");

                        } else {
                            let msg = `⚠️ STOP! DATA IDENTIK TERDETEKSI!\n\nData ini sudah masuk ke sistem pada pukul ${duplikat.waktu} oleh ${duplikat.petugas}.\n\nSistem mengunci input ganda agar database tidak rusak. Apakah Anda hanya ingin mengirim ulang Laporan WhatsApp ke Admin?`;
                            if (confirm(msg)) {
                                let waTeksCopy = duplikat.teksWA || teksWA;
                                if (currentLoggedPin === "1234") {
                                    let tempInput = document.createElement("textarea");
                                    tempInput.value = waTeksCopy;
                                    document.body.appendChild(tempInput);
                                    tempInput.select();
                                    document.execCommand("copy");
                                    document.body.removeChild(tempInput);
                                    alert("✅ Laporan berhasil di-copy! Silakan teruskan/paste manual ke grup WhatsApp.");
                                } else {
                                    let waUrl = `https://wa.me/${NOMOR_WA_ADMIN}?text=${encodeURIComponent(waTeksCopy)}`;
                                    window.open(waUrl, '_blank') || (window.location.href = waUrl);
                                }
                            }

                            if (payload.lokasi !== '/kandang') document.getElementById('relasi').value = "";
                            document.getElementById('ekor').value = ""; document.getElementById('ongkir').value = ""; document.getElementById('catatan').value = "";
                            currentItems.forEach((item, index) => {
                                let el = document.getElementById('qty-' + index);
                                el.value = ""; el.setAttribute('data-total', "0"); el.setAttribute('data-karung', "0");
                                if (document.getElementById('hasil-' + index)) document.getElementById('hasil-' + index).innerText = "= 0";
                                if (document.getElementById('lbl-karung-' + index)) document.getElementById('lbl-karung-' + index).innerText = "";
                            });
                            hapusSJ();
                            if (typeof hapusFotoTrukMasuk === 'function') hapusFotoTrukMasuk();
                            return;
                        }
                    }

                    payload.hashStr = hashStr;
                    payload.teksWA = teksWA; // Simpan teks per payload

                    if (mode === 'keranjang') {
                        keranjangLaporan.push(payload);

                        // SULAP OPTIMISTIC UI: POTONG STOK INSTAN SAAT MASUK KERANJANG
                        if (payload.lokasi === "/kandang" || payload.lokasi === "/spn_kandang") {
                            for (let pakan in payload.items) {
                                let qty = parseFloat(payload.items[pakan]) || 0;
                                if (globalStokAktif[pakan] === undefined) globalStokAktif[pakan] = 0;
                                if (payload.status === "Masuk") globalStokAktif[pakan] += qty;
                                else if (payload.status === "Keluar") globalStokAktif[pakan] -= qty;
                            }
                            localStorage.setItem('stok_live_ptcbl', JSON.stringify(globalStokAktif));
                            let ind = document.getElementById('stok-kandang-indicator');
                            if (ind) ind.innerHTML = ICON_CLOUD;
                            if (typeof renderMiniDashboardKandang === 'function') renderLiveStokDiInput();
                        }

                        renderKeranjang();

                        // Auto-reset Form
                        if (payload.lokasi !== '/kandang') document.getElementById('relasi').value = "";
                        document.getElementById('ekor').value = "";
                        document.getElementById('ongkir').value = "";
                        document.getElementById('catatan').value = "";
                        currentItems.forEach((item, index) => {
                            let el = document.getElementById('qty-' + index);
                            el.value = ""; el.setAttribute('data-total', "0"); el.setAttribute('data-karung', "0");
                            if (document.getElementById('hasil-' + index)) document.getElementById('hasil-' + index).innerText = "= 0";
                            if (document.getElementById('lbl-karung-' + index)) document.getElementById('lbl-karung-' + index).innerText = "";
                        });
                        hapusSJ();
                        if (typeof hapusFotoTrukMasuk === 'function') hapusFotoTrukMasuk();
                        if (typeof resetFormPricingDanRetur === 'function') resetFormPricingDanRetur();

                        // Mainkan suara sukses masuk keranjang
                        try {
                            let notifSound = new Audio('notifdatamasuk.mp3');
                            notifSound.play().catch(e => console.log("Browser memblokir suara otomatis"));
                        } catch (err) { }

                        // SweetAlert toast kalo ada? Kalo tidak alert biasa
                        alert("🛒 Ditambahkan ke Keranjang!\nBapak bisa lanjut input rombongan/menu pakan selanjutnya.");
                        return;
                    }

                    pendingPayload = payload;
                    pendingTeksWA = teksWA;
                    pendingStatusPilihan = statusPilihan;

                    document.getElementById('modal-confirm-body').innerHTML = rincianHTML;

                    // (Optimistic UI telah dipindahkan secara eksklusif ke dalam proses confirmSimpan)

                    // --- BUKA KUNCI TOMBOL SAAT MODAL MUNCUL ---
                    let btnSimpanModal = document.getElementById('btn-confirm-simpan');
                    let btnWAModal = document.getElementById('btn-confirm-wa');
                    if (btnSimpanModal) btnSimpanModal.disabled = false;
                    if (btnWAModal) btnWAModal.disabled = false;
                    // -------------------------------------------

                    document.getElementById('modal-confirm').classList.remove('hidden');
                    } finally {
                        if (btnTrigger && origBtnHtml !== null) btnTrigger.innerHTML = origBtnHtml;
                        window._isCheckingKirimData = false;
                    }
                }

                function tutupModalConfirm() {
                    document.getElementById('modal-confirm').classList.add('hidden');
                    window.tempSelectedArmada = null;
                    window.tempMultiArmadaPlan = null;
                    window.tempIsAmbilMandiri = false;
                    window.tempForceRitCount = null;
                    window.tempPendingSisaKg = null;
                }

                function renderKeranjang() {
                    let container = document.getElementById('keranjang-container');
                    let list = document.getElementById('keranjang-list');
                    let countLabel = document.getElementById('keranjang-count');

                    if (keranjangLaporan.length === 0) {
                        container.classList.add('hidden');
                        return;
                    }

                    container.classList.remove('hidden');
                    countLabel.innerText = keranjangLaporan.length;
                    list.innerHTML = "";

                    keranjangLaporan.forEach((item, index) => {
                        let itemsSummary = Object.entries(item.items).map(([k, v]) => `${k} (${v}Kg)`).join(', ');

                        let html = `
                <div style="background:#fff; border:1px solid #ddd; padding:10px; border-radius:8px; display:flex; justify-content:space-between; align-items:center;">
                    <div style="font-size:12px;">
                        <div style="font-weight:bold; color:#1a5c40;">${item.relasi} ${item.ekor > 0 ? `(${item.ekor} Ekor)` : ''}</div>
                        <div style="color:#666; font-size:11px; margin-top:3px;">${itemsSummary}</div>
                    </div>
                    <button onclick="hapusKeranjangItem(${index})" style="background:#ff5252; color:white; border:none; border-radius:6px; padding:6px 10px; cursor:pointer; font-size:11px; font-weight:bold; display:flex; align-items:center; gap:3px;">
                        <span class="material-symbols-outlined" style="font-size:14px;">delete</span> Hapus
                    </button>
                </div>`;
                        list.innerHTML += html;
                    });
                }

                function hapusKeranjangItem(index) {
                    if (confirm("Hapus laporan ini dari keranjang?")) {
                        let deletedItem = keranjangLaporan[index];

                        // REVERT STOK KANDANG JIKA DIHAPUS DARI KERANJANG
                        if (deletedItem.lokasi === "/kandang" || deletedItem.lokasi === "/spn_kandang") {
                            for (let pakan in deletedItem.items) {
                                let qty = parseFloat(deletedItem.items[pakan]) || 0;
                                if (globalStokAktif[pakan] !== undefined) {
                                    if (deletedItem.status === "Masuk") globalStokAktif[pakan] -= qty;
                                    else if (deletedItem.status === "Keluar") globalStokAktif[pakan] += qty;
                                }
                            }
                            localStorage.setItem('stok_live_ptcbl', JSON.stringify(globalStokAktif));
                            let ind = document.getElementById('stok-kandang-indicator');
                            if (ind) ind.innerHTML = ICON_CLOUD;
                            if (typeof renderMiniDashboardKandang === 'function') renderLiveStokDiInput();
                        }

                        keranjangLaporan.splice(index, 1);
                        renderKeranjang();
                    }
                }

                function kirimSemuaKeranjang() {
                    if (keranjangLaporan.length === 0) return;

                    let htmlSummary = `<div style="font-size:13px; margin-bottom:15px;">Anda akan mengirim <b>${keranjangLaporan.length}</b> laporan sekaligus.</div>`;

                    let rincianHTML = htmlSummary + `<div style="max-height:200px; overflow-y:auto; border:1px solid #ccc; padding:10px; border-radius:8px;">`;

                    keranjangLaporan.forEach((item, i) => {
                        let sumItems = Object.entries(item.items).map(([k, v]) => `${k} (${v}Kg)`).join('<br>');
                        rincianHTML += `
                <div style="margin-bottom:10px; border-bottom:1px dashed #eee; padding-bottom:10px;">
                    <b>${i + 1}. ${item.relasi}</b> ${item.ekor > 0 ? `(${item.ekor} Ekor)` : ''} - ${item.status}<br>
                    <span style="font-size:11px; color:#555;">${sumItems}</span>
                </div>`;
                    });
                    rincianHTML += `</div>`;

                    document.getElementById('modal-confirm-body').innerHTML = rincianHTML;

                    // Kita timpa fungsi global khusus untuk mode batch
                    pendingPayload = "BATCH_KERANJANG";

                    let btnSimpanModal = document.getElementById('btn-confirm-simpan');
                    let btnWAModal = document.getElementById('btn-confirm-wa');
                    if (btnSimpanModal) btnSimpanModal.disabled = false;
                    if (btnWAModal) btnWAModal.disabled = false;

                    document.getElementById('modal-confirm').classList.remove('hidden');
                }

                function suntikCacheOptimistic(payload) {
                    let dObj = payload.tanggal ? new Date(payload.tanggal) : new Date();
                    let rekM = dObj.getMonth() + 1;
                    let rekY = dObj.getFullYear();
                    let tglFormatStr = `${rekY}-${("0" + rekM).slice(-2)}-${("0" + dObj.getDate()).slice(-2)}`;

                    // =================================================================
                    // 1. UPDATE CACHE DASHBOARD MASTER (REKAP HARIAN)
                    // =================================================================
                    if (payload.jenis) {
                        let cacheKeyRekap = `rekap_cbl_${rekY}_${rekM}`;
                        let savedRekap = localStorage.getItem(cacheKeyRekap);

                        if (savedRekap) {
                            let parsedRekap = JSON.parse(savedRekap);
                            parsedRekap.rawCashflow.push({
                                tgl: tglFormatStr,
                                metode: payload.metode || "Cash",
                                katCF: payload.perkiraan || "Lainnya",
                                relasi: payload.relasi || "-",
                                debet: payload.jenis === 'Masuk' ? payload.nominal : 0,
                                kredit: payload.jenis === 'Keluar' ? payload.nominal : 0,
                                isPending: payload.isPending
                            });
                            localStorage.setItem(cacheKeyRekap, JSON.stringify(parsedRekap));
                            if (currentBulan == rekM && currentTahun == rekY) {
                                rawCashflowGlobal = parsedRekap.rawCashflow;
                                terapkanFilter();
                                if (document.getElementById(`cal-${tglFormatStr}`)) klikTanggalMaster(tglFormatStr);
                            }
                        }
                    } else {
                        let mapLoc = { '/pm': 'PM', '/spn': 'SPN', '/rph': 'RPH', '/kandang': 'PM' };
                        let cGudang = mapLoc[payload.lokasi] || 'PM';
                        let namaRelasi = payload.relasi.toLowerCase();
                        let namaOngkir = payload.ongkir ? payload.ongkir.toLowerCase() : "";
                        let cKat = "Penjualan";

                        // 🔥 LOGIKA LOKAL DIJADIKAN IDENTIK DENGAN LOGIKA SERVER
                        if (payload.status === "Masuk" || payload.status === "Masuk (Retur)") {
                            if (namaOngkir.includes("gudang") || namaRelasi.includes("mutasi")) cKat = "Mutasi";
                            else cKat = "Masuk";
                        } else {
                            if (namaRelasi.includes("rd") || namaRelasi.includes("rl") || namaRelasi.includes("darbun") || namaRelasi.includes("laktasi")) cKat = "Giling";
                            else if (payload.lokasi === '/kandang' || payload.lokasi === '/spn_kandang' || namaRelasi.includes("kandang") || namaRelasi.includes("cibulakan")) cKat = "Pemakaian";
                            else if (namaRelasi.includes("rph") || namaRelasi.includes("spn") || namaRelasi.includes("pembibitan") || namaRelasi.includes("mutasi")) cKat = "Mutasi";
                            else cKat = "Penjualan";
                        }

                        let pendingMaster = JSON.parse(localStorage.getItem('pending_master_data') || "[]");
                        let sPilihan = payload.status || "Keluar"; // FIX: Simpan status form

                        for (let p in payload.items) {
                            pendingMaster.push({
                                tgl: tglFormatStr, gudang: cGudang, kat: cKat, catGroup: cKat, status: sPilihan, relasi: payload.relasi, pakan: p, qty: payload.items[p], isPending: true, timestamp: Date.now(), lokasiAsli: payload.lokasi
                            });
                        }
                        localStorage.setItem('pending_master_data', JSON.stringify(pendingMaster));

                        if (currentBulan == rekM && currentTahun == rekY) {
                            let serverData = JSON.parse(localStorage.getItem(`rekap_cbl_${rekY}_${rekM}`) || '{"rawMaster":[]}').rawMaster;
                            let currentPending = pendingMaster.filter(x => x.tgl.startsWith(`${rekY}-${("0" + rekM).slice(-2)}`));
                            rawMasterGlobal = [...serverData, ...currentPending];
                            terapkanFilter();
                            if (document.getElementById(`cal-${tglFormatStr}`)) klikTanggalMaster(tglFormatStr);
                        }
                    }
                    // 2. SUNTIK SILUMAN KE CACHE ANALITIK (BIAR GAK USAH SYNC 1 TAHUN)
                    // =================================================================
                    let cacheKeyAnalytics = `analytics_raw_data_${rekY}`;
                    let savedAnalytics = localStorage.getItem(cacheKeyAnalytics);
                    if (savedAnalytics) {
                        let parsedAnalitik = JSON.parse(savedAnalytics);

                        if (payload.jenis) {
                            parsedAnalitik.cf.push({
                                bln: rekM,
                                debet: payload.jenis === 'Masuk' ? payload.nominal : 0,
                                kredit: payload.jenis === 'Keluar' ? payload.nominal : 0,
                                kat: payload.perkiraan || "Lainnya"
                            });
                        } else {
                            let mapLoc = { '/pm': 'PM', '/spn': 'SPN', '/rph': 'RPH', '/kandang': 'PM' };
                            let cGudang = mapLoc[payload.lokasi] || 'PM';
                            let namaRelasi = payload.relasi.toLowerCase();
                            let namaOngkir = payload.ongkir ? payload.ongkir.toLowerCase() : "";
                            let cKat = "penjualan";

                            if (namaRelasi.includes("rd") || namaRelasi.includes("rl")) {
                                cKat = "giling";
                            } else if (payload.status === "Masuk" || payload.status === "Masuk (Retur)") {
                                if (namaOngkir.includes("pm gudang") || namaOngkir.includes("spn gudang") || namaOngkir.includes("rph gudang")) cKat = "mutasi";
                                else cKat = "masuk";
                            } else {
                                if (payload.lokasi === '/kandang' || payload.lokasi === '/spn_kandang' || namaRelasi.includes("cibulakan")) cKat = "pemakaian";
                                else if (namaRelasi.includes("kandang") || namaRelasi.includes("rph") || namaRelasi.includes("spn") || namaRelasi.includes("pembibitan") || namaRelasi.includes("mutasi")) cKat = "mutasi";
                                else cKat = "penjualan";
                            }

                            let sPilihan = payload.status === 'Masuk' ? 'masuk' : 'keluar';

                            for (let p in payload.items) {
                                let itemQty = payload.items[p];
                                let itemHarga = (payload.detail_items && payload.detail_items[p]) ? payload.detail_items[p].harga : 0;

                                parsedAnalitik.master.push({
                                    bln: rekM,
                                    tglDb: dObj.getDate(),
                                    gudang: cGudang,
                                    kat: cKat,
                                    status: sPilihan,
                                    pakan: p,
                                    qty: itemQty,
                                    omzet: itemQty * itemHarga,
                                    hpp: 0, // Lokal ga hafal HPP-nya, diset 0 dulu. Ntar pas sync ke server otomatis bener.
                                    relasi: payload.relasi
                                });
                            }
                        }

                        // Simpan ulang memori 1 tahunnya yang udah diinjek
                        localStorage.setItem(cacheKeyAnalytics, JSON.stringify(parsedAnalitik));

                        // Kalau user kebetulan langsung pindah ke menu Analitik, datanya langsung update di layar
                        if (cacheDataGlobal) {
                            let currBln = document.getElementById('gl_bulan').value;
                            let currBlnVal = currBln === 'ALL' ? 'ALL' : parseInt(currBln);
                            cacheDataGlobal = mesinKalkulasiPWA(parsedAnalitik, currBlnVal, rekY);
                            if (!document.getElementById('page-analytics').classList.contains('hidden')) {
                                renderAnalyticsVisual(cacheDataGlobal);
                            }
                        }
                    }
                }

                function formatWA(nomor) {
                    if (!nomor) return "";
                    let no = String(nomor).replace(/\D/g, '');
                    if (no.startsWith('0')) no = '62' + no.substring(1);
                    return no;
                }

                function prosesReminderWA(namaKey) {
                    let d = dataPiutangLokal[namaKey];
                    // FIX: Menggunakan nama variabel yang benar (total_telat)
                    if (!d || d.total_telat <= 0) return;

                    let nf = new Intl.NumberFormat('id-ID');
                    let rincianTelat = "";

                    for (let dateStr in d.dates) {
                        let dateObj = d.dates[dateStr];
                        if (dateObj.isTelat && dateObj.sisaNyata > 0) {
                            if (dateObj.dp > 0) {
                                rincianTelat += `- Tgl ${dateObj.tgl}: *Rp ${nf.format(dateObj.sisaNyata)}* (Total Bon Rp ${nf.format(dateObj.tagihan)}, Ter-DP Rp ${nf.format(dateObj.dp)})\n`;
                            } else {
                                rincianTelat += `- Tgl ${dateObj.tgl}: *Rp ${nf.format(dateObj.sisaNyata)}*\n`;
                            }
                        }
                    }

                    let namaPeternak = namaKey.split('-')[0].trim();
                    // FIX: Menggunakan nama variabel yang benar dari database lokal
                    let nominalTelat = nf.format(d.total_telat);
                    let totalPiutang = nf.format(d.total_sisa);

                    let relData = globalRelasi.find(r => r.nama.toLowerCase() === namaPeternak.toLowerCase());
                    let hpRaw = relData ? relData.hp : "";
                    let hpFormated = formatWA(hpRaw);

                    let teksWA = `Assalamualaikum Bpk/Ibu ${namaPeternak},\n\nMengingatkan untuk tagihan pakan yang sudah jatuh tempo dengan rincian sebagai berikut:\n\n${rincianTelat}\n*Total Tagihan Jatuh Tempo: Rp ${nominalTelat}*\nTotal Semua Piutang: Rp ${totalPiutang}\n\nMohon dicek dan dikonfirmasi kembali. Terima kasih.`;

                    if (hpFormated) {
                        let waUrl = `https://wa.me/${hpFormated}?text=${encodeURIComponent(teksWA)}`;
                        window.open(waUrl, '_blank') || (window.location.href = waUrl);
                    } else {
                        let tempInput = document.createElement("textarea");
                        tempInput.value = teksWA;
                        document.body.appendChild(tempInput);
                        tempInput.select();
                        document.execCommand("copy");
                        document.body.removeChild(tempInput);
                        alert("⚠️ Nomor HP belum ada di database Konsumen.\n\n✅ Teks pengingat otomatis di-copy! Silakan paste manual di chat WhatsApp peternak.");
                    }
                }

                function generateTeksReminder(nama, nominalTelat, totalPiutang) {
                    let nf = new Intl.NumberFormat('id-ID');
                    return `Assalamualaikum Bpk/Ibu ${nama},\n\nPermisi, Berdasarkan catatan kami, terdapat tagihan pakan yang sudah melewati masa jatuh tempo sebesar *Rp ${nf.format(nominalTelat)}* (dari total saldo piutang Rp ${nf.format(totalPiutang)}).\n\nMohon kesediaannya untuk mengecek rekap tagihan tersebut. Jika ada kekeliruan data, silakan konfirmasi ke kami.\n\nTerima kasih banyak, Wa'alaikumsalam warahmatullahi wabarakatuh.`;
                }

                function kirimPesanReminder(nama, noHP, nominalTelat, totalPiutang) {
                    let teks = generateTeksReminder(nama, nominalTelat, totalPiutang);
                    let waUrl = `https://wa.me/${noHP}?text=${encodeURIComponent(teks)}`;
                    window.open(waUrl, '_blank') || (window.location.href = waUrl);
                }

                function copyPesanReminder(nama, nominalTelat, totalPiutang) {
                    let teks = generateTeksReminder(nama, nominalTelat, totalPiutang);
                    let tempInput = document.createElement("textarea");
                    tempInput.value = teks;
                    document.body.appendChild(tempInput);
                    tempInput.select();
                    document.execCommand("copy");
                    document.body.removeChild(tempInput);
                    alert("✅ Pesan berhasil di-copy! Silakan paste manual di WhatsApp.");
                }

                // VARIABEL GLOBAL ANTI JARI PETIR
                window.isSubmittingData = false;

                function prosesKonfirmasi(isLaporWA) {
                    // --- GERBANG BESI 1: Tolak mentah-mentah jika sedang proses ---
                    if (window.isSubmittingData) return;
                    window.isSubmittingData = true;

                    // --- GEMBOK UI ---
                    let btnSimpanModal = document.getElementById('btn-confirm-simpan');
                    let btnWAModal = document.getElementById('btn-confirm-wa');
                    if (btnSimpanModal) btnSimpanModal.disabled = true;
                    if (btnWAModal) btnWAModal.disabled = true;

                    tutupModalConfirm();

                    let btn = document.getElementById('btn-kirim');
                    if (!btn) btn = document.getElementById('btn-kirim-langsung');

                    if (btn) {
                        btn.innerHTML = `<span class="material-symbols-outlined" style="font-size:18px;">hourglass_empty</span> Memproses...`;
                        btn.disabled = true;
                    }

                    // PENGAMAN 2: Blok Try-Catch agar tombol tidak stuck jika terjadi error
                    try {
                        let payload = pendingPayload;

                        // =================================================================
                        // LOGIKA BATCH KERANJANG (KIRIM SEMUA)
                        // =================================================================
                        if (payload === "BATCH_KERANJANG") {
                            let allWatext = "*REKAP PENGIRIMAN BATCH (KERANJANG)*\n\n";

                            let batchPayload = {
                                isBatch: true,
                                items: JSON.parse(JSON.stringify(keranjangLaporan)) // Klon data
                            };

                            keranjangLaporan.forEach((itemPayload, index) => {
                                catatHistoryInputLokal(itemPayload, itemPayload.teksWA);
                                suntikCacheOptimistic(itemPayload);
                                allWatext += `--- Laporan ${index + 1} ---\n`;
                                allWatext += itemPayload.teksWA + "\n\n";
                            });

                            simpanKeAntrianLokal(batchPayload);

                            if (typeof renderLiveStokDiInput === 'function') renderLiveStokDiInput();

                            if (!navigator.onLine) updateStatusKoneksi();
                            else prosesAntreanBackground();

                            if (isLaporWA) {
                                if (currentLoggedPin === "1234") {
                                    let tempInput = document.createElement("textarea");
                                    tempInput.value = allWatext.trim();
                                    document.body.appendChild(tempInput);
                                    tempInput.select();
                                    document.execCommand("copy");
                                    document.body.removeChild(tempInput);
                                    alert("✅ Laporan berhasil di-copy! Silakan teruskan/paste manual ke grup WhatsApp.");
                                } else {
                                    let waUrl = `https://wa.me/${NOMOR_WA_ADMIN}?text=${encodeURIComponent(allWatext.trim())}`;
                                    setTimeout(() => {
                                        window.open(waUrl, '_blank') || (window.location.href = waUrl);
                                    }, 1500);
                                }
                            }

                            // Kosongkan keranjang
                            keranjangLaporan = [];
                            renderKeranjang();

                            if (btn) {
                                btn.innerHTML = `<span class="material-symbols-outlined" style="font-size:16px;">send</span> Kirim 1 Laporan`;
                                btn.disabled = false;
                            }
                            setTimeout(() => { window.isSubmittingData = false; }, 2000);
                            return; // SELESAI UNTUK BATCH!
                        }
                        // =================================================================

                        catatHistoryInputLokal(payload, pendingTeksWA);

                        suntikCacheOptimistic(payload);

                        // =================================================================
                        // SULAP OPTIMISTIC UI: UPDATE STOK LIVE SECARA INSTAN
                        // =================================================================
                        if (payload.lokasi === "/kandang" || payload.lokasi === "/spn_kandang") {
                            for (let pakan in payload.items) {
                                let qty = parseFloat(payload.items[pakan]) || 0;

                                if (globalStokAktif[pakan] === undefined) {
                                    globalStokAktif[pakan] = 0;
                                }

                                if (payload.status === "Masuk") {
                                    globalStokAktif[pakan] += qty;
                                } else if (payload.status === "Keluar") {
                                    globalStokAktif[pakan] -= qty;
                                }
                            }
                            localStorage.setItem('stok_live_ptcbl', JSON.stringify(globalStokAktif));
                            if (typeof renderLiveStokDiInput === 'function') renderLiveStokDiInput();
                        }
                        // =================================================================

                        // PENGIRIMAN DATA
                        simpanKeAntrianLokal(payload);

                        if (isLaporWA && pendingTeksWA) {
                            if (currentLoggedPin === "1234") {
                                let tempInput = document.createElement("textarea");
                                tempInput.value = pendingTeksWA;
                                document.body.appendChild(tempInput);
                                tempInput.select();
                                document.execCommand("copy");
                                document.body.removeChild(tempInput);
                                alert("✅ Laporan berhasil di-copy! Silakan teruskan/paste manual ke grup WhatsApp.");
                            } else {
                                let waUrl = `https://wa.me/${NOMOR_WA_ADMIN}?text=${encodeURIComponent(pendingTeksWA)}`;

                                btn.innerHTML = `<span class="material-symbols-outlined icon-spin" style="font-size:16px;">sync</span> Mengirim Laporan...`;

                                setTimeout(() => {
                                    window.open(waUrl, '_blank') || (window.location.href = waUrl);
                                }, 1500);
                            }
                        }

                        // Reset Form
                        if (payload.lokasi !== '/kandang') document.getElementById('relasi').value = "";
                        document.getElementById('ekor').value = "";
                        document.getElementById('ongkir').value = "";
                        document.getElementById('catatan').value = "";

                        currentItems.forEach((item, index) => {
                            let el = document.getElementById('qty-' + index);
                            el.value = "";
                            el.setAttribute('data-total', "0");
                            el.setAttribute('data-karung', "0");
                            if (document.getElementById('hasil-' + index)) document.getElementById('hasil-' + index).innerText = "= 0";
                            if (document.getElementById('lbl-karung-' + index)) document.getElementById('lbl-karung-' + index).innerText = "";
                        });
                        hapusSJ();
                        if (typeof hapusFotoTrukMasuk === 'function') hapusFotoTrukMasuk();
                        if (typeof resetFormPricingDanRetur === 'function') resetFormPricingDanRetur();

                        if (btn) {
                            btn.innerHTML = `<span class="material-symbols-outlined" style="font-size:16px;">send</span> Kirim 1 Laporan`;
                            btn.disabled = false;
                        }

                    } catch (err) {
                        // PENGAMAN 3: Jika terjadi error (seperti memori penuh), tangkap errornya dan buka kembali gembok tombol
                        console.error("Crash di prosesKonfirmasi:", err);
                        alert("❌ Gagal Memproses Laporan:\n" + err.message);

                        if (btn) {
                            btn.innerHTML = `<span class="material-symbols-outlined" style="font-size:16px;">send</span> Kirim 1 Laporan`;
                            btn.disabled = false;
                        }
                    } finally {
                        // PENGAMAN 4: Apapun yang terjadi (sukses atau error), gembok proses wajib dibuka lagi!
                        setTimeout(() => { window.isSubmittingData = false; }, 2000);
                    }
                }

                // ==========================================
                // GENERATOR CETAK PDF A4 PORTRAIT (BERSIH & STABIL DESKTOP/HP)
                // ==========================================
                async function cetakAnalitikPDF() {
                    if (!cacheDataGlobal) { alert("Tarik data analisa terlebih dahulu!"); return; }

                    let elemen = document.getElementById('gl_result');
                    if (!elemen || elemen.classList.contains('hidden')) {
                        alert("Data analitik belum ditampilkan. Klik tombol Sync terlebih dahulu!");
                        return;
                    }

                    let btn = document.getElementById('btn-pdf-analitik');
                    let oriBtnHtml = btn ? btn.innerHTML : '';
                    if (btn) {
                        btn.disabled = true;
                        btn.innerHTML = `<span class="material-symbols-outlined icon-spin" style="font-size:16px;">sync</span>`;
                    }

                    const restoreBtn = () => {
                        if (btn) {
                            btn.disabled = false;
                            btn.innerHTML = oriBtnHtml;
                        }
                    };

                    let bulanEl = document.getElementById('gl_bulan');
                    let textBulan = bulanEl && bulanEl.selectedIndex >= 0 ? bulanEl.options[bulanEl.selectedIndex].text : 'Semua Bulan';
                    let tahun = document.getElementById('gl_tahun')?.value || String(new Date().getFullYear());
                    let namaFile = `Laporan_Analitik_CBL_${textBulan}_${tahun}.pdf`;
                    let tglCetak = new Date().toLocaleDateString('id-ID', { day: '2-digit', month: 'long', year: 'numeric' });

                    let d = cacheDataGlobal;
                    let nf = new Intl.NumberFormat('id-ID');

                    // 1. Snapshot seluruh canvas Chart.js yang terlihat ke gambar PNG agar tidak hilang saat DOM di-clone
                    let liveCanvases = Array.from(elemen.querySelectorAll('canvas'));
                    let canvasSnapshots = liveCanvases.map(c => {
                        let card = c.closest('.rekap-card');
                        let isHidden = !c.offsetParent || (card && card.classList.contains('hidden'));
                        if (isHidden || c.width === 0 || c.height === 0) return null;
                        try {
                            return {
                                id: c.id || '',
                                dataUrl: c.toDataURL('image/png'),
                                width: c.offsetWidth || c.width,
                                height: c.offsetHeight || c.height
                            };
                        } catch (errCanvas) {
                            return null;
                        }
                    });

                    // 2. Clone konten #gl_result ke kontainer cetak bersih di luar .container (tanpa position:absolute)
                    let clone = elemen.cloneNode(true);
                    clone.id = 'gl_result_pdf_clone';
                    clone.className = '';
                    clone.style.cssText = 'display:block; width:100%; margin:0; padding:0; box-sizing:border-box;';

                    // Ganti semua <canvas> di clone dengan <img> hasil snapshot
                    let clonedCanvases = Array.from(clone.querySelectorAll('canvas'));
                    clonedCanvases.forEach((cClone, idx) => {
                        let snap = canvasSnapshots[idx];
                        let parentBox = cClone.parentElement;
                        if (snap && snap.dataUrl) {
                            let img = document.createElement('img');
                            img.src = snap.dataUrl;
                            img.alt = snap.id || 'Grafik Analitik';
                            img.style.cssText = 'width:100%; max-width:100%; height:auto; display:block; margin:0 auto;';
                            if (parentBox) {
                                parentBox.style.height = 'auto';
                                parentBox.style.minHeight = '0';
                            }
                            cClone.replaceWith(img);
                        } else if (parentBox) {
                            parentBox.remove();
                        }
                    });

                    // Rapikan grid KPI (7 kartu -> 4 kolom rapi)
                    let kpiGrid = clone.querySelector('.metrics-grid-desktop');
                    if (kpiGrid) {
                        kpiGrid.style.cssText = 'display:grid; grid-template-columns:repeat(4, 1fr); gap:8px; margin-bottom:12px;';
                    }
                    clone.querySelectorAll('.m-card').forEach(card => {
                        card.style.margin = '0';
                        card.style.padding = '8px 10px';
                        card.style.pageBreakInside = 'avoid';
                        card.style.breakInside = 'avoid';
                    });

                    // Sembunyikan kartu yang memang sedang hidden (mis. cardDailyGlobal saat Semua Bulan)
                    clone.querySelectorAll('.hidden').forEach(elHidden => {
                        elHidden.remove();
                    });

                    // Bersihkan tombol kontrol interaktif, input cari, dan radio toggle agar PDF tampil resmi
                    clone.querySelectorAll('.btn-top-mode, .btn-top-limit, #select-top-alamat, #top-pakan-dropdown-wrap, #select-top-sort, #input-top-search, #btn-cetak-top-konsumen, .radio-group, #search-lg').forEach(ctrl => {
                        let wrap = ctrl.closest('div[style*="display:inline-flex"], div[style*="position:relative"]');
                        if (ctrl.id === 'search-lg' && wrap) {
                            wrap.remove();
                        } else if (ctrl.classList.contains('radio-group')) {
                            ctrl.remove();
                        } else {
                            ctrl.remove();
                        }
                    });
                    let topToolbarWrap = clone.querySelector('#card-top-konsumen > div:first-child > div:last-child');
                    if (topToolbarWrap && !topToolbarWrap.textContent.trim()) {
                        topToolbarWrap.remove();
                    }

                    clone.querySelectorAll('.desktop-col-kg, .desktop-col-omzet').forEach(cell => {
                        cell.style.setProperty('display', 'table-cell', 'important');
                    });
                    clone.querySelectorAll('.mobile-only-sub').forEach(sub => {
                        sub.style.setProperty('display', 'none', 'important');
                    });
                    clone.querySelectorAll('#table-top-konsumen thead tr > th:last-child, #table-top-konsumen tbody tr.row-top-konsumen > td:last-child').forEach(chCell => {
                        chCell.remove();
                    });

                    // Buka semua wadah scroll (max-height / overflow-y:auto) agar seluruh baris tabel ikut tercetak
                    clone.querySelectorAll('[style*="max-height"], [style*="overflow-y"]').forEach(scrollBox => {
                        scrollBox.style.maxHeight = 'none';
                        scrollBox.style.overflowY = 'visible';
                        scrollBox.style.overflowX = 'visible';
                    });
                    clone.querySelectorAll('table').forEach(tbl => {
                        tbl.style.width = '100%';
                        tbl.style.maxWidth = '100%';
                        tbl.style.whiteSpace = 'normal';
                        tbl.style.fontSize = '9.5px';
                        tbl.style.borderCollapse = 'collapse';
                    });
                    clone.querySelectorAll('th, td').forEach(cell => {
                        cell.style.padding = '5px 4px';
                        cell.style.whiteSpace = 'normal';
                        cell.style.wordBreak = 'break-word';
                    });
                    clone.querySelectorAll('#table-top-konsumen th, #table-top-konsumen td').forEach(cell => {
                        if (cell.style.minWidth) cell.style.minWidth = '0';
                        if (cell.style.width === '130px') cell.style.width = '100px';
                        if (cell.style.width === '110px') cell.style.width = '82px';
                    });
                    clone.querySelectorAll('thead tr').forEach(trHead => {
                        trHead.style.position = 'static';
                    });
                    clone.querySelectorAll('tr').forEach(tr => {
                        tr.style.pageBreakInside = 'avoid';
                        tr.style.breakInside = 'avoid';
                    });
                    clone.querySelectorAll('.rekap-card').forEach(card => {
                        card.style.margin = '0 0 12px 0';
                        card.style.padding = '12px';
                        card.style.boxShadow = 'none';
                        card.style.border = '1px solid #cbd5e1';
                        card.style.width = '100%';
                        card.style.maxWidth = '100%';
                        card.style.overflow = 'hidden';
                        card.style.boxSizing = 'border-box';
                        let hasBigTable = card.querySelector('tbody tr:nth-child(6)');
                        if (!hasBigTable) {
                            card.style.pageBreakInside = 'avoid';
                            card.style.breakInside = 'avoid';
                        }
                    });

                    // Tambahkan ringkasan angka pelengkap grafik (teks siluman)
                    const appendPdfSummary = (selectorInsideCard, htmlContent) => {
                        let targetEl = clone.querySelector(selectorInsideCard);
                        let cardParent = targetEl ? targetEl.closest('.rekap-card') : null;
                        if (cardParent) {
                            let div = document.createElement('div');
                            div.className = 'pdf-teks-siluman';
                            div.innerHTML = htmlContent;
                            cardParent.appendChild(div);
                        }
                    };

                    appendPdfSummary('#pdf-mix', `<b>Detail Angka (${textBulan}):</b> Omzet Rp ${nf.format(d.omzet || 0)} | Volume ${nf.format(d.qty || 0)} Kg | Net Profit Rp ${nf.format(d.profit || 0)}`);
                    let pakanFormatList = (d.rankingPakan || []).map((x, idx) => `${idx + 1}. ${x.name}: ${nf.format(x.qty)} Kg`).join('<br>');
                    if (pakanFormatList) {
                        appendPdfSummary('#pdf-donut', `<b>Rincian Porsi Penjualan Pakan (${textBulan}):</b><br>${pakanFormatList}`);
                    }
                    let oprLabels = (d.chartOpr && Array.isArray(d.chartOpr.label)) ? d.chartOpr.label : [];
                    if (oprLabels.length > 0) {
                        let oprSummary = oprLabels.map((l, i) => `${l} (Rp ${nf.format((d.chartOpr.data && d.chartOpr.data[i]) || 0)})`).join(' &nbsp;•&nbsp; ');
                        appendPdfSummary('#pdf-opr', `<b>Rincian Biaya (OPR):</b> ${oprSummary}`);
                    }

                    // 3. Bungkus ke kontainer cetak resmi ber-Kop Surat CBL (flow normal, lebar aman A4 680px terpusat)
                    let reportEl = document.createElement('div');
                    reportEl.id = 'cbl-analytics-pdf-print-root';
                    reportEl.style.cssText = 'width:100%; max-width:680px; box-sizing:border-box; padding:10px 12px; background:#ffffff; font-family:Arial, Helvetica, sans-serif; color:#0f172a; margin:0 auto; overflow:hidden;';
                    reportEl.innerHTML = `
                        <div style="display:flex; align-items:center; justify-content:space-between; gap:10px; border-bottom:2px solid #1a5c40; padding-bottom:8px; margin-bottom:10px;">
                            <div style="display:flex; align-items:center; gap:10px; flex:1; min-width:0;">
                                <img src="https://raw.githubusercontent.com/wildansyif/pakan-cbl/2e732398572a6ac7d3512559c4344d40ab0902f9/Logo%20CBL.png" style="height:38px; width:auto; flex-shrink:0;" alt="Logo CBL" />
                                <div style="min-width:0;">
                                    <div style="font-size:13px; font-weight:bold; color:#1a5c40; letter-spacing:0.3px;">PT. CITA BENGGALA LESTARI</div>
                                    <div style="font-size:8.5px; color:#334155; font-weight:bold;">Divisi Logistik & Distribusi Pakan Ternak</div>
                                    <div style="font-size:8px; color:#64748b;">Cikahuripan RT.04/RW.10, Kec. Lembang, Kab. Bandung Barat 40391</div>
                                </div>
                            </div>
                            <div style="text-align:right; font-size:8.5px; color:#475569; flex-shrink:0; max-width:210px;">
                                <div style="font-weight:bold; color:#0f172a; font-size:9.5px;">PERIODE: ${textBulan} ${tahun}</div>
                                <div>Dicetak: ${tglCetak}</div>
                            </div>
                        </div>
                        <div style="text-align:center; margin-bottom:12px;">
                            <div style="font-size:13px; font-weight:bold; color:#0f172a; letter-spacing:0.4px;">LAPORAN ANALITIK BISNIS GLOBAL PAKAN</div>
                        </div>
                    `;
                    reportEl.appendChild(clone);
                    document.body.appendChild(reportEl);

                    try {
                        // Tunggu logo CBL selesai termuat (maks 1.5 detik)
                        await Promise.all(
                            Array.from(reportEl.querySelectorAll('img')).map(img =>
                                img.complete ? Promise.resolve() : new Promise(res => {
                                    img.onload = res;
                                    img.onerror = res;
                                    setTimeout(res, 1500);
                                })
                            )
                        );

                        if (typeof html2pdf !== 'undefined') {
                            let renderScale = reportEl.scrollHeight > 5500 ? 1.25 : 2;
                            let opt = {
                                margin: [8, 8, 8, 8],
                                filename: namaFile,
                                image: { type: 'jpeg', quality: 0.96 },
                                html2canvas: { scale: renderScale, useCORS: true, logging: false, scrollX: 0, scrollY: 0 },
                                pagebreak: { mode: ['css', 'legacy'], avoid: ['.m-card', '.avoid-break', 'tr'] },
                                jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' }
                            };
                            await html2pdf().set(opt).from(reportEl).save();
                        } else {
                            let printWin = window.open('', '_blank', 'width=900,height=700');
                            if (printWin) {
                                printWin.document.write(
                                    '<!DOCTYPE html><ht' + 'ml><he' + 'ad><title>' + namaFile + '</title></he' + 'ad>' +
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
                        console.error('Gagal cetak PDF analitik global:', e);
                        alert('Gagal mencetak dokumen: ' + (e && e.message ? e.message : e));
                    } finally {
                        if (reportEl.parentNode) document.body.removeChild(reportEl);
                        restoreBtn();
                    }
                }

                function renderChartOmzetRelasi(chartData) {
                    const ctx = document.getElementById('chartOmzetRelasi').getContext('2d');
                    if (chartKonsumen) chartKonsumen.destroy();

                    let qtyData = chartData.qty || new Array(chartData.labels.length).fill(0);

                    chartKonsumen = new Chart(ctx, {
                        data: {
                            labels: chartData.labels,
                            datasets: [
                                { type: 'line', label: 'Nilai Transaksi (Rp)', data: chartData.data, borderColor: '#FEA405', backgroundColor: '#FEA405', tension: 0.3, borderWidth: 2, yAxisID: 'yOmzet', order: 1 },
                                { type: 'bar', label: 'Volume (Kg)', data: qtyData, backgroundColor: '#8AA624', borderRadius: 4, yAxisID: 'yQty', order: 2 }
                            ]
                        },
                        options: {
                            responsive: true, maintainAspectRatio: false,
                            interaction: { mode: 'index', intersect: false },
                            plugins: { legend: { display: false }, datalabels: { display: false } },
                            scales: {
                                yOmzet: { type: 'linear', position: 'right', beginAtZero: true, grid: { drawOnChartArea: false }, ticks: { font: { size: 9 }, callback: function (val) { return 'Rp ' + Number(val / 1000000).toFixed(0) + ' Jt'; } } },
                                yQty: { type: 'linear', position: 'left', beginAtZero: true, ticks: { font: { size: 9 }, callback: function (val) { return val + ' Kg'; } } }
                            }
                        }
                    });
                }

                function bagikanLinkPortal(nama) {
                    let baseUrl = window.location.href.split('?')[0];
                    let namaPencarian = nama.split('-')[0].trim();
                    let token = btoa(encodeURIComponent(namaPencarian));
                    let magicLink = `${baseUrl}?token=${token}`;
                    let pesan = `Yth. Bapak/Ibu ${namaPencarian},\n\nBerikut adalah link Portal Member CBL Anda. Anda dapat memantau rincian tagihan, sisa piutang, riwayat pembayaran, serta ringkasan aktivitas pengambilan pakan secara mandiri.\n\nSilakan klik link berikut:\n${magicLink}\n\nData ini diperbarui otomatis secara Real-Time. Terima kasih atas kerja samanya.`;

                    // Otomatis salin link ke clipboard
                    if (navigator.clipboard && navigator.clipboard.writeText) {
                        navigator.clipboard.writeText(magicLink).catch(() => { });
                    }

                    let isLocal = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
                    let waUrl = `https://wa.me/?text=${encodeURIComponent(pesan)}`;

                    if (isLocal) {
                        let konfirmasi = confirm(`[MODE SERVER LOKAL]\nLink Portal untuk "${namaPencarian}" berhasil disalin ke clipboard:\n${magicLink}\n\n• Klik OK untuk LANGSUNG MEMBUKA Portal Konsumen di tab baru.\n• Klik CANCEL untuk membuka WhatsApp Web.`);
                        if (konfirmasi) {
                            window.open(magicLink, '_blank');
                            return;
                        }
                    }

                    window.open(waUrl, '_blank') || (window.location.href = waUrl);
                }

                window.isCustomerPortal = false;
                window.namaCustomerPortal = "";
                let map = null;
                let marker = null; // WAJIB ADA BIAR PETA HIDUP

                window.addEventListener('DOMContentLoaded', (event) => {
                    let params = new URLSearchParams(window.location.search);
                    let pPaket = params.get('paket');
                    if (pPaket) {
                        renderHalamanPublikPaketMasuk(params);
                        return;
                    }
                    let pToken = params.get('token');
                    if (!pToken) {
                        cobaAutoLoginSesiTersimpan();
                    }

                    if (pToken) {
                        window.isCustomerPortal = true;

                        try {
                            window.namaCustomerPortal = decodeURIComponent(atob(pToken));
                        } catch (e) {
                            alert("Link Portal tidak valid atau telah usang!"); return;
                        }

                        let namaPencarian = window.namaCustomerPortal.split('-')[0].trim();

                        document.body.classList.add('kiosk-mode');
                        document.querySelectorAll('.container').forEach(c => c.classList.add('hidden'));
                        document.getElementById('login-screen').style.setProperty('display', 'none', 'important');
                        document.getElementById('app-screen').classList.remove('hidden');

                        let stempelVIP = localStorage.getItem('is_member_cbl_' + namaPencarian);
                        let isLocal = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';

                        if (stempelVIP === 'SAH' || isLocal) {
                            bukaLayarPortalKonsumen(namaPencarian);
                        } else {
                            let loadingScreen = document.createElement('div');
                            loadingScreen.id = 'portal-init-loader';
                            loadingScreen.innerHTML = `<div style="text-align:center; padding-top:40vh; color:#8AA624;"><span class="material-symbols-outlined icon-spin" style="font-size:40px;">sync</span><br><br><b style="color:#1a5c40;">Memverifikasi Akun...</b></div>`;
                            document.body.appendChild(loadingScreen);

                            // 🚀 CEK STATUS MEMBER LANGSUNG KE SUPABASE
                            fetch(`${SUPA_URL}/rest/v1/master_relasi?nama=eq.${encodeURIComponent(namaPencarian)}&select=nama_lengkap`, {
                                headers: {
                                    'apikey': SUPA_ANON_KEY,
                                    'Authorization': `Bearer ${SUPA_ANON_KEY}`
                                }
                            })
                                .then(r => r.json())
                                .then(data => {
                                    document.getElementById('portal-init-loader').remove();

                                    // Jika data ditemukan DAN nama_lengkap sudah diisi, berarti sudah registrasi
                                    if (data.length > 0 && data[0].nama_lengkap) {
                                        localStorage.setItem('is_member_cbl_' + namaPencarian, 'SAH');
                                        bukaLayarPortalKonsumen(namaPencarian);
                                    } else {
                                        document.getElementById('page-registration').classList.remove('hidden');
                                        document.getElementById('reg_nama_sistem').value = namaPencarian;
                                        // Tandai label peta koordinat sebagai Opsional secara dinamis
                                        let lblMapReg = Array.from(document.querySelectorAll('#page-registration label')).find(l => /Titik Koordinat/i.test(l.textContent || ''));
                                        if (lblMapReg) lblMapReg.innerHTML = 'Titik Koordinat Kandang <span style="font-weight:600; color:#64748b; font-size:10.5px;">(Opsional — bisa dilewati jika sedang tidak di kandang)</span>';
                                        setTimeout(() => { initMapLeaflet(); }, 800);
                                    }
                                })
                                .catch(e => {
                                    if (document.getElementById('portal-init-loader')) document.getElementById('portal-init-loader').remove();
                                    alert("Gagal terhubung ke server Supabase. Periksa koneksi internet Anda.");
                                });
                        }
                    }
                });

                function switchSubMenuPortal(tab) {
                    let btnRingkasan = document.getElementById('tab-portal-ringkasan');
                    let btnRiwayat = document.getElementById('tab-portal-riwayat');
                    let viewRingkasan = document.getElementById('view-ringkasan-relasi');
                    let viewRiwayat = document.getElementById('view-portal-riwayat');
                    let btnScrollTop = document.getElementById('btn-scroll-top-portal');

                    if (tab === 'ringkasan') {
                        btnRingkasan?.classList.add('active');
                        btnRiwayat?.classList.remove('active');
                        viewRingkasan?.classList.remove('hidden');
                        viewRiwayat?.classList.add('hidden');
                        if (btnScrollTop) {
                            btnScrollTop.style.opacity = '0';
                            btnScrollTop.style.pointerEvents = 'none';
                            btnScrollTop.style.transform = 'translateY(15px)';
                        }
                    } else if (tab === 'riwayat') {
                        btnRiwayat?.classList.add('active');
                        btnRingkasan?.classList.remove('active');
                        viewRingkasan?.classList.add('hidden');
                        viewRiwayat?.classList.remove('hidden');

                        if (window.portalMutasiData && typeof prosesDanRenderKartuPiutangPortal === 'function') {
                            let namaRelasi = document.getElementById('analytics_relasi')?.value?.trim();
                            let defPeriode = document.getElementById('portal-kp-filter-periode')?.value || '2026';
                            if (!window.portalKpCachedState || window.portalKpCachedState.namaKonsumen !== namaRelasi) {
                                prosesDanRenderKartuPiutangPortal(window.portalMutasiData, namaRelasi, defPeriode);
                            }
                        }
                        updateScrollTopButtonPortal();
                    }
                }
                window.switchSubMenuPortal = switchSubMenuPortal;

                function scrollToTopPortalKP() {
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                    document.documentElement.scrollTo({ top: 0, behavior: 'smooth' });
                    document.body.scrollTo({ top: 0, behavior: 'smooth' });
                    let tableContainer = document.getElementById('portal-kp-table-container');
                    if (tableContainer) {
                        tableContainer.scrollTo({ top: 0, behavior: 'smooth' });
                    }
                }
                window.scrollToTopPortalKP = scrollToTopPortalKP;

                function updateScrollTopButtonPortal() {
                    let btn = document.getElementById('btn-scroll-top-portal');
                    let viewRiwayat = document.getElementById('view-portal-riwayat');
                    if (!btn || !viewRiwayat) return;

                    let isRiwayatActive = !viewRiwayat.classList.contains('hidden');
                    let scrollY = window.pageYOffset || document.documentElement.scrollTop || document.body.scrollTop || 0;

                    if (isRiwayatActive && scrollY > 200) {
                        btn.style.opacity = '1';
                        btn.style.pointerEvents = 'auto';
                        btn.style.transform = 'translateY(0)';
                    } else {
                        btn.style.opacity = '0';
                        btn.style.pointerEvents = 'none';
                        btn.style.transform = 'translateY(15px)';
                    }
                }
                window.addEventListener('scroll', updateScrollTopButtonPortal, { passive: true });

                function bukaLayarPortalKonsumen(namaPencarian) {
                    document.getElementById('page-registration').classList.add('hidden');
                    document.getElementById('page-analytics').classList.remove('hidden');
                    document.getElementById('view-global').classList.add('hidden');
                    document.getElementById('view-konsumen').classList.remove('hidden');

                    // Aktifkan sub-menu portal (Ringkasan & Riwayat Mutasi)
                    let portalTabs = document.getElementById('portal-submenu-tabs');
                    if (portalTabs) portalTabs.classList.remove('hidden');
                    switchSubMenuPortal('ringkasan');

                    // Sembunyikan navigasi atas internal analytics & form pencarian untuk member portal
                    let topTabs = document.querySelector('#page-analytics .analytics-tabs:not(#portal-submenu-tabs)');
                    if (topTabs) topTabs.classList.add('hidden');
                    let formGroupRelasi = document.querySelector('#view-konsumen .form-group');
                    if (formGroupRelasi) formGroupRelasi.classList.add('hidden');

                    let headerPortal = document.querySelector('#page-analytics h2');
                    let subHeaderPortal = document.querySelector('#page-analytics .sub-header');

                    if (headerPortal) headerPortal.innerHTML = `<span class="material-symbols-outlined" style="font-size:26px;">account_circle</span> Portal Member Pakan CBL`;
                    if (subHeaderPortal) subHeaderPortal.innerText = `Data Pribadi: ${namaPencarian}`;

                    let canvasGrafik = document.getElementById('chartOmzetRelasi');
                    if (canvasGrafik && canvasGrafik.parentElement && canvasGrafik.parentElement.previousElementSibling) {
                        canvasGrafik.parentElement.previousElementSibling.innerHTML = `<span class="material-symbols-outlined" style="font-size:18px;">show_chart</span> Grafik Transaksi Pribadi`;
                    }

                    document.getElementById('analytics_relasi').value = namaPencarian;
                    injectPortalMemberActionBarCBL(namaPencarian);
                    setTimeout(() => { tarikDataAnalytics(); }, 500);
                }

                // =========================================================================
                // PUSAT PESAN & LOG (app_inbox_logs) + TOMBOL NGAMBANG POJOK KANAN BAWAH
                // + PORTAL MEMBER: NOTIFIKASI PETERNAK & KRITIK SARAN (MODE ANONIM)
                // =========================================================================
                async function catatInboxLogCBL(opts = {}) {
                    if (!navigator.onLine || !opts || !opts.judul) return false;
                    try {
                        let res = await fetch(`${SUPA_URL}/rest/v1/app_inbox_logs`, {
                            method: 'POST',
                            headers: {
                                'apikey': SUPA_ANON_KEY,
                                'Authorization': `Bearer ${SUPA_ANON_KEY}`,
                                'Content-Type': 'application/json',
                                'Prefer': 'return=minimal'
                            },
                            body: JSON.stringify({
                                kategori: String(opts.kategori || 'ORDER').toUpperCase(),
                                judul: String(opts.judul || '').slice(0, 180),
                                pesan: String(opts.pesan || '').slice(0, 1200),
                                pengirim: String(opts.pengirim || (typeof activeUser !== 'undefined' && activeUser ? activeUser : 'Sistem')).slice(0, 80),
                                relasi: String(opts.relasi || '').slice(0, 120),
                                is_anonim: !!opts.is_anonim,
                                rating: opts.rating ? Number(opts.rating) : null,
                                meta: (opts.meta && typeof opts.meta === 'object') ? opts.meta : {},
                                dibaca: false
                            })
                        });
                        return res.ok;
                    } catch (e) {
                        console.warn('Gagal catat app_inbox_logs (non-fatal):', e);
                        return false;
                    }
                }
                window.catatInboxLogCBL = catatInboxLogCBL;

                function ensureInboxFabStylesCBL() {
                    if (document.getElementById('cbl-inbox-fab-styles')) return;
                    let st = document.createElement('style');
                    st.id = 'cbl-inbox-fab-styles';
                    st.textContent = `
                        .cbl-fab-floating {
                            position: fixed;
                            right: 16px;
                            bottom: 84px;
                            z-index: 850;
                            width: 44px;
                            height: 44px;
                            padding: 0;
                            border-radius: 15px;
                            border: 1.5px solid rgba(134, 239, 172, 0.58);
                            background: rgba(22, 163, 74, 0.85);
                            backdrop-filter: blur(10px);
                            -webkit-backdrop-filter: blur(10px);
                            color: #ffffff;
                            font-family: 'Plus Jakarta Sans', system-ui, sans-serif;
                            font-size: 12px;
                            font-weight: 800;
                            display: inline-flex;
                            align-items: center;
                            justify-content: center;
                            gap: 6px;
                            cursor: pointer;
                            box-shadow: 0 8px 22px rgba(21, 128, 61, 0.28), 0 2px 6px rgba(15, 23, 42, 0.14);
                            transition: transform 0.24s cubic-bezier(0.34, 1.56, 0.64, 1), opacity 0.2s ease, right 0.22s ease, width 0.22s ease, border-radius 0.22s ease, background 0.2s ease, box-shadow 0.2s ease;
                        }
                        .cbl-fab-floating.cbl-fab-auto-hidden {
                            opacity: 0 !important;
                            pointer-events: none !important;
                            transform: translateX(72px) scale(0.85) !important;
                        }
                        .cbl-fab-hide-mini {
                            position: absolute;
                            top: -7px;
                            left: -7px;
                            width: 19px;
                            height: 19px;
                            border-radius: 99px;
                            border: 1.5px solid #ffffff;
                            background: #334155;
                            color: #ffffff;
                            font-size: 11px;
                            font-weight: 900;
                            line-height: 1;
                            display: inline-flex;
                            align-items: center;
                            justify-content: center;
                            cursor: pointer;
                            box-shadow: 0 2px 6px rgba(15,23,42,0.3);
                            padding: 0;
                        }
                        .cbl-fab-floating.cbl-fab-docked {
                            right: 0 !important;
                            width: 22px !important;
                            height: 46px !important;
                            border-radius: 12px 0 0 12px !important;
                            border-right: none !important;
                            background: rgba(22, 163, 74, 0.72) !important;
                            box-shadow: -2px 4px 12px rgba(15,23,42,0.18) !important;
                        }
                        .cbl-fab-floating.cbl-fab-docked .cbl-fab-main-icon,
                        .cbl-fab-floating.cbl-fab-docked .cbl-fab-hide-mini {
                            display: none !important;
                        }
                        .cbl-fab-dock-arrow {
                            display: none;
                            font-size: 15px;
                            font-weight: 900;
                            line-height: 1;
                        }
                        .cbl-fab-floating.cbl-fab-docked .cbl-fab-dock-arrow {
                            display: inline-block !important;
                        }
                        .cbl-fab-floating.cbl-fab-docked .cbl-fab-badge {
                            top: -4px;
                            right: auto;
                            left: -5px;
                            min-width: 14px;
                            height: 14px;
                            font-size: 8.5px;
                            padding: 0 3px;
                        }
                        .cbl-fab-floating.cbl-fab-pill {
                            width: auto;
                            height: 42px;
                            padding: 0 13px;
                            border-radius: 14px;
                        }
                        .cbl-fab-floating:hover {
                            transform: translateY(-2px) scale(1.04);
                            background: rgba(21, 128, 61, 0.92);
                            box-shadow: 0 12px 26px rgba(21, 128, 61, 0.36);
                        }
                        .cbl-fab-floating:active { transform: scale(0.93); }
                        @media (min-width: 768px) {
                            .cbl-fab-floating { bottom: 22px; right: 22px; }
                        }
                        .cbl-fab-badge {
                            position: absolute;
                            top: -5px;
                            right: -5px;
                            min-width: 19px;
                            height: 19px;
                            padding: 0 5px;
                            border-radius: 99px;
                            background: #dc2626;
                            color: #ffffff;
                            font-size: 10px;
                            font-weight: 900;
                            display: inline-flex;
                            align-items: center;
                            justify-content: center;
                            border: 2px solid #ffffff;
                            box-shadow: 0 2px 6px rgba(220, 38, 38, 0.45);
                        }
                        .cbl-inbox-panel-backdrop {
                            position: fixed;
                            inset: 0;
                            z-index: 10090;
                            background: rgba(15, 23, 42, 0.42);
                            backdrop-filter: blur(2px);
                            -webkit-backdrop-filter: blur(2px);
                            display: flex;
                            align-items: flex-end;
                            justify-content: flex-end;
                            padding: 14px;
                            box-sizing: border-box;
                            opacity: 0;
                            transition: opacity 0.22s ease;
                        }
                        .cbl-inbox-panel-backdrop.open { opacity: 1; }
                        .cbl-inbox-panel-card {
                            width: 100%;
                            max-width: 460px;
                            height: min(82vh, 660px);
                            background: #ffffff;
                            border-radius: 20px;
                            overflow: hidden;
                            display: flex;
                            flex-direction: column;
                            box-shadow: 0 24px 60px rgba(15, 23, 42, 0.34);
                            border: 1px solid #e2e8f0;
                            transform-origin: bottom right;
                            transform: translateY(28px) scale(0.92);
                            opacity: 0;
                            transition: transform 0.32s cubic-bezier(0.34, 1.56, 0.64, 1), opacity 0.22s ease;
                        }
                        .cbl-inbox-panel-backdrop.open .cbl-inbox-panel-card {
                            transform: translateY(0) scale(1);
                            opacity: 1;
                        }
                        @media (max-width: 767px) {
                            .cbl-inbox-panel-backdrop { padding: 10px 10px 76px 10px; }
                            .cbl-inbox-panel-card { max-width: 100%; height: min(78vh, 600px); }
                        }
                        .cbl-acc-list {
                            background: #ffffff;
                            border: 1px solid #e2e8f0;
                            border-radius: 14px;
                            overflow: hidden;
                            box-shadow: 0 1px 4px rgba(15, 23, 42, 0.04);
                        }
                        .cbl-acc-item {
                            border-bottom: 1px solid #f1f5f9;
                            transition: background 0.16s ease;
                        }
                        .cbl-acc-item:last-child { border-bottom: none; }
                        .cbl-acc-item.unread { background: rgba(34, 197, 94, 0.055); }
                        .cbl-acc-head {
                            width: 100%;
                            padding: 9px 11px;
                            background: transparent;
                            border: none;
                            display: flex;
                            align-items: center;
                            justify-content: space-between;
                            gap: 8px;
                            text-align: left;
                            cursor: pointer;
                            font-family: inherit;
                        }
                        .cbl-acc-head:hover { background: rgba(15, 23, 42, 0.025); }
                        .cbl-acc-head:active { background: rgba(15, 23, 42, 0.045); }
                        .cbl-acc-body {
                            display: grid;
                            grid-template-rows: 0fr;
                            transition: grid-template-rows 0.22s cubic-bezier(0.22, 1, 0.36, 1);
                        }
                        .cbl-acc-item.open .cbl-acc-body { grid-template-rows: 1fr; }
                        .cbl-acc-inner { overflow: hidden; }
                        .cbl-acc-chev {
                            font-size: 16px;
                            color: #94a3b8;
                            transition: transform 0.2s ease, color 0.2s ease;
                            flex-shrink: 0;
                        }
                        .cbl-acc-item.open .cbl-acc-chev {
                            transform: rotate(180deg);
                            color: #15803d;
                        }
                    `;
                    document.head.appendChild(st);
                }

                function injectPortalMemberActionBarCBL(namaPencarian) {
                    if (!window.isCustomerPortal) return;
                    ensureInboxFabStylesCBL();
                    let subHdr = document.querySelector('#page-analytics .sub-header');
                    if (subHdr && subHdr.parentElement) {
                        let bar = document.getElementById('portal-member-action-bar');
                        if (!bar) {
                            bar = document.createElement('div');
                            bar.id = 'portal-member-action-bar';
                            bar.style.cssText = 'display:flex; gap:8px; flex-wrap:wrap; margin:10px 0 14px 0;';
                            subHdr.parentElement.insertBefore(bar, subHdr.nextSibling);
                        }
                        let safeNama = String(namaPencarian || '').replace(/'/g, "\\'");
                        bar.innerHTML = `
                            <button type="button" id="btn-portal-notif-peternak" onclick="if(typeof aktifkanNotifikasiPeternakCBL==='function') aktifkanNotifikasiPeternakCBL('${safeNama}')"
                                style="flex:1; min-width:145px; padding:9px 12px; border-radius:10px; border:1.5px solid #fcd34d; background:#fffbeb; color:#92400e; font-size:11.5px; font-weight:800; cursor:pointer; display:inline-flex; align-items:center; justify-content:center; gap:5px;">
                                <span class="material-symbols-outlined" style="font-size:16px;">notifications_active</span> Aktifkan Notif OTW &amp; Bayar
                            </button>
                        `;
                        updatePortalNotifBtnUI();
                    }

                    // Tombol Ngambang Kritik & Saran di pojok kanan bawah Portal Member
                    if (!document.getElementById('cbl-fab-portal-saran')) {
                        let fabP = document.createElement('button');
                        fabP.type = 'button';
                        fabP.id = 'cbl-fab-portal-saran';
                        fabP.className = 'cbl-fab-floating cbl-fab-pill';
                        fabP.style.bottom = '22px';
                        fabP.onclick = bukaModalKritikSaranPortalCBL;
                        fabP.innerHTML = `<span class="material-symbols-outlined" style="font-size:18px;">rate_review</span><span>Kritik &amp; Saran</span>`;
                        document.body.appendChild(fabP);
                    }

                    // Kartu ajakan halus ulasan Google Maps (bukan pop-up, hilang permanen jika diklik Sudah Ulas / Tutup)
                    const CBL_GMAPS_REVIEW_URL = 'https://g.page/r/Ce-sUtE2CFIBEBM/review';
                    const CBL_GMAPS_PLACE_URL = 'https://maps.app.goo.gl/p4qgtmgxyWqvhSgr9';
                    if (localStorage.getItem('cbl_gmaps_reviewed_done') !== '1' && !document.getElementById('portal-gmaps-review-card')) {
                        let ringkasanEl = document.getElementById('view-ringkasan-relasi');
                        if (ringkasanEl) {
                            let cardG = document.createElement('div');
                            cardG.id = 'portal-gmaps-review-card';
                            cardG.style.cssText = 'margin:16px 0 80px 0; background:linear-gradient(135deg, #fffbeb, #fef3c7); border:1.5px solid #fcd34d; border-radius:14px; padding:13px 14px; box-shadow:0 4px 12px rgba(245,158,11,0.12);';
                            cardG.innerHTML = `
                                <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px;">
                                    <div style="font-size:12.5px; font-weight:800; color:#78350f; display:flex; align-items:center; gap:5px;">
                                        <span style="font-size:16px;">⭐</span> Puas dengan Pakan &amp; Layanan PT CBL?
                                    </div>
                                    <button type="button" onclick="tutupKartuUlasanGmapsPortalCBL()" title="Tutup"
                                        style="background:rgba(120,53,15,0.08); border:none; color:#78350f; width:24px; height:24px; border-radius:7px; cursor:pointer; font-size:11px; font-weight:800;">✕</button>
                                </div>
                                <div style="font-size:11px; color:#92400e; margin-top:4px; line-height:1.45;">
                                    Dukungan ulasan singkat Anda di Google Maps sangat membantu kami melayani peternak lebih baik lagi.
                                </div>
                                <div style="display:flex; gap:6px; flex-wrap:wrap; margin-top:10px;">
                                    <a href="${CBL_GMAPS_REVIEW_URL}" target="_blank" onclick="tutupKartuUlasanGmapsPortalCBL()"
                                        style="flex:2; min-width:165px; text-align:center; background:#15803d; color:#ffffff; text-decoration:none; padding:8px 12px; border-radius:9px; font-size:11.5px; font-weight:800;">⭐ Tulis Ulasan di Google Maps</a>
                                    <a href="${CBL_GMAPS_PLACE_URL}" target="_blank"
                                        style="background:#ffffff; color:#78350f; border:1px solid #f59e0b; text-decoration:none; padding:8px 10px; border-radius:9px; font-size:11px; font-weight:800;">Lokasi</a>
                                    <button type="button" onclick="tutupKartuUlasanGmapsPortalCBL()"
                                        style="background:transparent; color:#92400e; border:1px solid rgba(146,64,14,0.28); padding:8px 10px; border-radius:9px; font-size:10.5px; font-weight:700; cursor:pointer;">Sudah Ulas</button>
                                </div>
                            `;
                            ringkasanEl.appendChild(cardG);
                        }
                    }
                }

                function tutupKartuUlasanGmapsPortalCBL() {
                    try { localStorage.setItem('cbl_gmaps_reviewed_done', '1'); } catch (e) {}
                    document.getElementById('portal-gmaps-review-card')?.remove();
                }
                window.tutupKartuUlasanGmapsPortalCBL = tutupKartuUlasanGmapsPortalCBL;

                async function updatePortalNotifBtnUI() {
                    let btn = document.getElementById('btn-portal-notif-peternak');
                    if (!btn) return;
                    let perm = ('Notification' in window) ? Notification.permission : 'unsupported';
                    let isSub = false;
                    if (perm === 'granted' && 'serviceWorker' in navigator) {
                        try {
                            let reg = await navigator.serviceWorker.ready;
                            let sub = await reg.pushManager.getSubscription();
                            isSub = !!sub;
                        } catch (e) {}
                    }
                    if (perm === 'granted' && isSub) {
                        btn.style.background = '#dcfce7';
                        btn.style.borderColor = '#86efac';
                        btn.style.color = '#15803d';
                        btn.innerHTML = `<span class="material-symbols-outlined" style="font-size:16px;">notifications_active</span> Notifikasi Aktif ✓`;
                    } else if (perm === 'denied') {
                        btn.style.background = '#fef2f2';
                        btn.style.borderColor = '#fecaca';
                        btn.style.color = '#b91c1c';
                        btn.innerHTML = `<span class="material-symbols-outlined" style="font-size:16px;">notifications_off</span> Notif Diblokir`;
                    }
                }
                window.updatePortalNotifBtnUI = updatePortalNotifBtnUI;

                function bukaModalKritikSaranPortalCBL(modeSumber = 'PETERNAK') {
                    ensureInboxFabStylesCBL();
                    document.getElementById('modal-kritik-saran-portal')?.remove();
                    window._portalFeedbackRating = 5;
                    let isInternal = (modeSumber === 'TIM_INTERNAL');
                    window._portalFeedbackMode = isInternal ? 'TIM_INTERNAL' : 'PETERNAK';

                    let katOpts = isInternal
                        ? `<option value="Operasional Gudang">Operasional Gudang</option>
                           <option value="Armada / Kendaraan">Armada / Kendaraan</option>
                           <option value="Insentif & Pembagian Kru">Insentif &amp; Pembagian Kru</option>
                           <option value="Manajemen / Sistem">Manajemen / Sistem</option>
                           <option value="Lainnya">Lainnya</option>`
                        : `<option value="Kualitas Pakan">Kualitas Pakan</option>
                           <option value="Pengiriman / Armada">Pengiriman / Armada</option>
                           <option value="Pelayanan / Admin">Pelayanan / Admin</option>
                           <option value="Lainnya">Lainnya</option>`;

                    let wrap = document.createElement('div');
                    wrap.id = 'modal-kritik-saran-portal';
                    wrap.className = 'cbl-inbox-panel-backdrop';
                    wrap.onclick = (e) => { if (e.target === wrap) tutupModalKritikSaranPortalCBL(); };
                    wrap.innerHTML = `
                        <div class="cbl-inbox-panel-card" style="height:auto; max-height:88vh; max-width:420px; padding:18px;">
                            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
                                <div style="font-size:15px; font-weight:900; color:#0f172a; display:flex; align-items:center; gap:6px;">
                                    <span class="material-symbols-outlined" style="font-size:20px; color:#15803d;">rate_review</span>
                                    ${isInternal ? 'Kritik &amp; Saran Tim / Kru' : 'Kritik &amp; Saran Pelanggan'}
                                </div>
                                <button type="button" onclick="tutupModalKritikSaranPortalCBL()"
                                    style="background:#f1f5f9; border:none; width:28px; height:28px; border-radius:8px; cursor:pointer; font-weight:800; color:#475569;">✕</button>
                            </div>
                            <div style="font-size:11.5px; color:#475569; margin-bottom:12px; line-height:1.45;">
                                ${isInternal
                                    ? 'Sampaikan keluhan lapangan, kendala armada, atau ide perbaikan langsung ke Admin Pusat. Centang Anonim jika ingin nama Anda disembunyikan.'
                                    : 'Masukan Anda sangat berharga untuk meningkatkan kualitas pakan &amp; pelayanan PT Cita Benggala Lestari.'}
                            </div>
                            <div style="margin-bottom:10px;">
                                <label style="font-size:11px; font-weight:800; color:#334155; display:block; margin-bottom:4px;">Kategori Masukan</label>
                                <select id="fb-portal-kategori" style="width:100%; padding:8px 10px; border-radius:9px; border:1px solid #cbd5e1; font-size:12px; font-weight:700; background:#f8fafc;">
                                    ${katOpts}
                                </select>
                            </div>
                            <div style="margin-bottom:10px;">
                                <label style="font-size:11px; font-weight:800; color:#334155; display:block; margin-bottom:4px;">${isInternal ? 'Penilaian Kondisi / Dukungan Kerja' : 'Penilaian Layanan'}</label>
                                <div id="fb-portal-stars" style="display:flex; gap:6px; font-size:26px; cursor:pointer; user-select:none;">
                                    ${[1, 2, 3, 4, 5].map(n => `<span data-star="${n}" onclick="setRatingFeedbackPortalCBL(${n})" style="color:#f59e0b;">★</span>`).join('')}
                                </div>
                            </div>
                            <div style="margin-bottom:10px;">
                                <label style="font-size:11px; font-weight:800; color:#334155; display:block; margin-bottom:4px;">Pesan / Kritik / Saran</label>
                                <textarea id="fb-portal-pesan" rows="4" placeholder="Tuliskan masukan, keluhan, atau saran Anda di sini..."
                                    style="width:100%; padding:9px 11px; border-radius:10px; border:1.5px solid #cbd5e1; font-size:12px; box-sizing:border-box; resize:vertical;"></textarea>
                            </div>
                            <label style="display:flex; align-items:flex-start; gap:8px; background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px; padding:9px 10px; margin-bottom:14px; cursor:pointer;">
                                <input type="checkbox" id="fb-portal-anonim" style="width:17px; height:17px; margin-top:1px; accent-color:#0f172a;">
                                <div style="font-size:11.5px; color:#0f172a; font-weight:700; line-height:1.35;">
                                    Sembunyikan nama saya (Kirim Anonim)
                                    <div style="font-size:10px; color:#64748b; font-weight:600; margin-top:2px;">Jika dicentang, nama akun Anda tidak akan disimpan sehingga 100% rahasia.</div>
                                </div>
                            </label>
                            <div style="display:flex; gap:8px;">
                                <button type="button" onclick="tutupModalKritikSaranPortalCBL()"
                                    style="flex:1; padding:10px; border-radius:9px; border:1px solid #cbd5e1; background:#f8fafc; color:#475569; font-size:12px; font-weight:800; cursor:pointer;">Batal</button>
                                <button type="button" id="btn-kirim-fb-portal" onclick="simpanKritikSaranPeternakCBL()"
                                    style="flex:2; padding:10px; border-radius:9px; border:none; background:#15803d; color:#ffffff; font-size:12px; font-weight:800; cursor:pointer;">Kirim Masukan</button>
                            </div>
                        </div>
                    `;
                    document.body.appendChild(wrap);
                    requestAnimationFrame(() => wrap.classList.add('open'));
                }
                window.bukaModalKritikSaranPortalCBL = bukaModalKritikSaranPortalCBL;

                function tutupModalKritikSaranPortalCBL() {
                    let el = document.getElementById('modal-kritik-saran-portal');
                    if (!el) return;
                    el.classList.remove('open');
                    setTimeout(() => el.remove(), 240);
                }
                window.tutupModalKritikSaranPortalCBL = tutupModalKritikSaranPortalCBL;

                function setRatingFeedbackPortalCBL(n) {
                    window._portalFeedbackRating = Number(n) || 5;
                    document.querySelectorAll('#fb-portal-stars [data-star]').forEach(el => {
                        let v = Number(el.getAttribute('data-star'));
                        el.style.color = v <= window._portalFeedbackRating ? '#f59e0b' : '#cbd5e1';
                    });
                }
                window.setRatingFeedbackPortalCBL = setRatingFeedbackPortalCBL;

                async function simpanKritikSaranPeternakCBL() {
                    let pesan = String(document.getElementById('fb-portal-pesan')?.value || '').trim();
                    let subKat = document.getElementById('fb-portal-kategori')?.value || 'Lainnya';
                    let isAnonim = !!document.getElementById('fb-portal-anonim')?.checked;
                    let rating = Number(window._portalFeedbackRating) || 5;
                    if (pesan.length < 4) return alert("Tuliskan pesan kritik atau saran terlebih dahulu.");

                    let btn = document.getElementById('btn-kirim-fb-portal');
                    if (btn) { btn.disabled = true; btn.innerText = 'Mengirim...'; }

                    try {
                        let isInternal = (window._portalFeedbackMode === 'TIM_INTERNAL');
                        let namaAsli = isInternal
                            ? ((typeof activeUser !== 'undefined' && activeUser) ? `${activeUser} (${typeof currentRole !== 'undefined' ? currentRole : 'Tim'})` : 'Petugas / Kru')
                            : (String(window.namaCustomerPortal || 'Peternak').split('-')[0].trim() || 'Peternak');
                        let namaPengirim = isAnonim ? (isInternal ? 'Tim Internal (Anonim)' : 'Peternak Anonim') : namaAsli;
                        let ok = await catatInboxLogCBL({
                            kategori: 'SARAN',
                            judul: `[${subKat}] ${namaPengirim}`,
                            pesan: pesan,
                            pengirim: namaPengirim,
                            relasi: isAnonim ? '' : namaPengirim,
                            is_anonim: isAnonim,
                            rating: rating,
                            meta: { sub_kategori: subKat, sumber: isInternal ? 'TIM_INTERNAL' : 'PETERNAK' }
                        });
                        if (!ok) throw new Error('Gagal mengirim masukan ke server.');

                        if (typeof window.kirimPushNotifCBL === 'function') {
                            window.kirimPushNotifCBL({
                                targetRoles: ['admin'],
                                title: `💬 ${isInternal ? 'Saran Tim' : 'Kritik & Saran'} (${namaPengirim})`,
                                body: `[${subKat} · ${'★'.repeat(rating)}] ${pesan.slice(0, 110)}`,
                                tag: `feedback-${Date.now()}`,
                                url: './'
                            });
                        }

                        if (!isInternal && rating >= 4) {
                            // Smart Happy-Path: Rating 4-5 bintang diarahkan halus ke Google Maps Review PT CBL
                            let cardModal = document.querySelector('#modal-kritik-saran-portal .cbl-inbox-panel-card');
                            if (cardModal) {
                                cardModal.innerHTML = `
                                    <div style="text-align:center; padding:8px 4px;">
                                        <div style="font-size:36px; margin-bottom:6px;">🙏⭐</div>
                                        <div style="font-size:15.5px; font-weight:900; color:#0f172a; margin-bottom:6px;">Hatur Nuhun atas Bintang ${rating}-nya!</div>
                                        <div style="font-size:12px; color:#475569; line-height:1.55; margin-bottom:16px;">
                                            Masukan Anda sudah kami terima${isAnonim ? ' secara <b>Anonim</b>' : ''}.<br>
                                            Jika berkenan, bantu PT Cita Benggala Lestari berkembang dengan membagikan ulasan singkat di Google Maps ya!
                                        </div>
                                        <div style="display:flex; flex-direction:column; gap:8px;">
                                            <a href="https://g.page/r/Ce-sUtE2CFIBEBM/review" target="_blank" onclick="tutupKartuUlasanGmapsPortalCBL(); tutupModalKritikSaranPortalCBL();"
                                                style="width:100%; box-sizing:border-box; padding:11px 14px; border-radius:10px; background:#15803d; color:#ffffff; text-decoration:none; font-size:12.5px; font-weight:800; display:inline-flex; align-items:center; justify-content:center; gap:6px;">
                                                ⭐ Tulis Ulasan di Google Maps
                                            </a>
                                            <button type="button" onclick="tutupModalKritikSaranPortalCBL()"
                                                style="width:100%; padding:9px 14px; border-radius:10px; border:1px solid #cbd5e1; background:#f8fafc; color:#64748b; font-size:12px; font-weight:700; cursor:pointer;">
                                                Nanti Saja
                                            </button>
                                        </div>
                                    </div>
                                `;
                                return;
                            }
                        }

                        tutupModalKritikSaranPortalCBL();
                        alert(`✅ Terima kasih! Masukan Anda telah terkirim ${isAnonim ? 'secara Anonim (nama disembunyikan)' : `atas nama ${namaPengirim}`}. Kami akan segera menindaklanjutinya.`);
                    } catch (err) {
                        alert("Gagal mengirim: " + err.message);
                        if (btn) { btn.disabled = false; btn.innerText = 'Kirim Masukan'; }
                    }
                }
                window.simpanKritikSaranPeternakCBL = simpanKritikSaranPeternakCBL;

                // ---- PUSAT PESAN & LOG TERINTEGRASI (FLOATING BUTTON POJOK KANAN BAWAH) ----
                window._cblInboxState = {
                    tab: 'ALL',
                    search: '',
                    limit: 30,
                    rows: [],
                    hasMore: false
                };

                function isInboxAdminPusatCBL() {
                    if (typeof window.isCurrentUserAdminPusatCBL === 'function') return window.isCurrentUserAdminPusatCBL();
                    let roleLow = String((typeof currentRole !== 'undefined' ? currentRole : '') || '').toLowerCase();
                    return roleLow === 'admin';
                }

                function isInboxPetugasRoleCBL() {
                    let roleLow = String((typeof currentRole !== 'undefined' ? currentRole : '') || '').toLowerCase();
                    return roleLow.includes('petugas');
                }

                function isInboxOprPengambilanRowCBL(r) {
                    if (!r) return false;
                    let kat = String(r.kategori || '').toUpperCase();
                    if (kat !== 'ARMADA') return false;
                    let meta = (r.meta && typeof r.meta === 'object') ? r.meta : {};
                    let judul = String(r.judul || '');
                    let isBiayaArm = Boolean(meta.kategori_biaya) || /biaya armada/i.test(judul);
                    if (!isBiayaArm) return false;
                    let txt = `${meta.kategori_biaya || ''} ${judul} ${r.pesan || ''}`.toLowerCase();
                    return txt.includes('opr') || txt.includes('ekspedisi') || txt.includes('ambil sjm') || txt.includes('ambil kf') || txt.includes('tebon');
                }

                function isInboxRowVisibleForRoleCBL(r, isAdm) {
                    if (!r) return false;
                    if (isAdm) return true;
                    // Sembunyikan biaya OPR pengambilan pakan untuk Kru / Supir / Petugas
                    if (isInboxOprPengambilanRowCBL(r)) return false;
                    // Privasi Pencairan (BAYAR_KRU): non-Admin hanya boleh melihat pencairan atas namanya sendiri
                    let kat = String(r.kategori || '').toUpperCase();
                    if (kat === 'BAYAR_KRU') {
                        let meLow = String((typeof activeUser !== 'undefined' ? activeUser : '') || '').trim().toLowerCase();
                        if (!meLow) return false;
                        let relLow = String(r.relasi || '').trim().toLowerCase();
                        let jdlLow = String(r.judul || '').toLowerCase();
                        return relLow === meLow || jdlLow.includes(meLow);
                    }
                    return true;
                }

                // Helper Anti-Duplikat Biaya Armada (Cashflow, Dompet Rembes, & Portal Supir)
                async function cekDuplikatBiayaArmadaCBL(opts = {}) {
                    try {
                        if (!navigator.onLine) return true;
                        let tgl = String(opts.tanggal || '').slice(0, 10);
                        let nom = Math.round(Number(opts.nominal) || 0);
                        if (!tgl || nom <= 0) return true;

                        let txt = String(opts.armadaText || '').toUpperCase();
                        let platKey = '';
                        if (txt.includes('8707') || txt.includes('8070') || txt.includes('CARRY')) platKey = '8707';
                        else if (txt.includes('8142') || txt.includes('GRAND MAX')) platKey = '8142';
                        else if (txt.includes('8749') || txt.includes('TRUK')) platKey = '8749';
                        if (!platKey) return true;

                        let res = await fetch(`${SUPA_URL}/rest/v1/cashflow?jenis=eq.Keluar&tanggal=eq.${encodeURIComponent(tgl)}&nominal=eq.${nom}&select=id,tanggal,kategori,relasi,keterangan,petugas&limit=10`, {
                            headers: { 'apikey': SUPA_ANON_KEY, 'Authorization': `Bearer ${SUPA_ANON_KEY}` }
                        });
                        if (!res.ok) return true;
                        let rows = await res.json();
                        let exclId = opts.excludeCashflowId ? Number(opts.excludeCashflowId) : 0;
                        let hit = (Array.isArray(rows) ? rows : []).find(r => {
                            if (exclId && Number(r.id) === exclId) return false;
                            let h = `${r.relasi || ''} ${r.keterangan || ''} ${r.kategori || ''}`.toUpperCase();
                            if (platKey === '8707') return h.includes('8707') || h.includes('8070') || h.includes('CARRY');
                            if (platKey === '8142') return h.includes('8142') || h.includes('GRAND MAX');
                            if (platKey === '8749') return h.includes('8749') || h.includes('TRUK');
                            return false;
                        });
                        if (!hit) return true;

                        let nf = new Intl.NumberFormat('id-ID');
                        let platDisp = platKey === '8707' ? 'D 8707 UE (Carry)' : (platKey === '8142' ? 'D 8142 UK (Grand Max)' : 'D 8749 UA (Truk)');
                        return confirm(
                            `⚠️ TERDETEKSI BIAYA ARMADA SERUPA (POTENSI DOBEL)!\n\n` +
                            `• Armada: ${platDisp}\n` +
                            `• Nominal: Rp ${nf.format(nom)} (${tgl})\n` +
                            `• Sudah dicatat oleh: ${hit.petugas || '-'}\n` +
                            `• Keterangan: ${hit.keterangan || hit.kategori || '-'}\n\n` +
                            `Jika sopir/admin sudah duluan mencatat, klik Cancel.\nApakah Anda yakin ini transaksi BERBEDA dan tetap ingin simpan?`
                        );
                    } catch (e) {
                        return true;
                    }
                }
                window.cekDuplikatBiayaArmadaCBL = cekDuplikatBiayaArmadaCBL;

                // Supabase Realtime Subscriber untuk Pusat Pesan & Log (live update tanpa refresh)
                window._cblInboxRealtimeCh = null;
                function initRealtimeInboxLogsCBL() {
                    if (window.isCustomerPortal || window._cblInboxRealtimeCh) return;
                    try {
                        let client = (typeof supaRealtimeClient !== 'undefined' && supaRealtimeClient)
                            ? supaRealtimeClient
                            : (window.supabase && typeof window.supabase.createClient === 'function'
                                ? window.supabase.createClient(SUPA_URL, SUPA_ANON_KEY)
                                : null);
                        if (!client || typeof client.channel !== 'function') return;

                        let debounceT = null;
                        window._cblInboxRealtimeCh = client
                            .channel('cbl-inbox-logs-live')
                            .on('postgres_changes', { event: '*', schema: 'public', table: 'app_inbox_logs' }, () => {
                                clearTimeout(debounceT);
                                debounceT = setTimeout(() => {
                                    if (typeof refreshUnreadBadgeInboxCBL === 'function') refreshUnreadBadgeInboxCBL();
                                    if (document.getElementById('cbl-inbox-drawer-wrap') && typeof muatDataInboxLogCBL === 'function') {
                                        muatDataInboxLogCBL(false);
                                    }
                                }, 350);
                            })
                            .subscribe();
                    } catch (eRt) {
                        console.warn('Realtime inbox listener non-fatal:', eRt);
                    }
                }
                window.initRealtimeInboxLogsCBL = initRealtimeInboxLogsCBL;

                function ensureFloatingInboxButtonCBL() {
                    if (window.isCustomerPortal) return;
                    let appScreen = document.getElementById('app-screen');
                    if (!appScreen || appScreen.classList.contains('hidden')) return;
                    let roleNow = String((typeof currentRole !== 'undefined' ? currentRole : '') || '').trim();
                    if (!roleNow) return;

                    ensureInboxFabStylesCBL();
                    if (!document.getElementById('cbl-fab-inbox-btn')) {
                        let btn = document.createElement('button');
                        btn.type = 'button';
                        btn.id = 'cbl-fab-inbox-btn';
                        btn.className = 'cbl-fab-floating';
                        let isDockedInit = false;
                        try { isDockedInit = localStorage.getItem('cbl_inbox_fab_docked_v1') === '1'; } catch (e) { }
                        if (isDockedInit) btn.classList.add('cbl-fab-docked');
                        btn.title = isDockedInit ? 'Tampilkan Tombol Pesan' : 'Pusat Pesan & Log';
                        btn.setAttribute('aria-label', 'Pusat Pesan & Log');
                        btn.onclick = (ev) => {
                            if (ev && ev.target && ev.target.closest && ev.target.closest('.cbl-fab-hide-mini')) return;
                            if (btn.classList.contains('cbl-fab-docked')) {
                                btn.classList.remove('cbl-fab-docked');
                                btn.title = 'Pusat Pesan & Log';
                                try { localStorage.setItem('cbl_inbox_fab_docked_v1', '0'); } catch (e) { }
                                return;
                            }
                            bukaPanelPesanLogCBL();
                        };
                        btn.innerHTML = `
                            <span class="cbl-fab-hide-mini" title="Sembunyikan ke pinggir" onclick="event.stopPropagation(); var b=document.getElementById('cbl-fab-inbox-btn'); if(b){b.classList.add('cbl-fab-docked'); b.title='Tampilkan Tombol Pesan'; try{localStorage.setItem('cbl_inbox_fab_docked_v1','1');}catch(e){}}">›</span>
                            <span class="cbl-fab-dock-arrow">‹</span>
                            <span class="material-symbols-outlined cbl-fab-main-icon" style="font-size:21px;">forum</span>
                            <span id="cbl-fab-inbox-badge" class="cbl-fab-badge hidden">0</span>
                        `;
                        document.body.appendChild(btn);

                        // Auto-hide otomatis saat keyboard HP / input fokus atau kalkulator/modal aktif
                        if (!window._cblFabAutoHideBound) {
                            window._cblFabAutoHideBound = true;
                            const syncFabAutoHide = () => {
                                let fab = document.getElementById('cbl-fab-inbox-btn');
                                if (!fab) return;
                                let ae = document.activeElement;
                                let tag = ae ? String(ae.tagName || '').toUpperCase() : '';
                                let isTyping = (tag === 'INPUT' && !['checkbox', 'radio', 'button', 'submit', 'file'].includes(String(ae.type || '').toLowerCase()))
                                    || tag === 'TEXTAREA' || tag === 'SELECT' || Boolean(ae && ae.isContentEditable);
                                let vpShrunk = Boolean(window.visualViewport && window.innerHeight && (window.innerHeight - window.visualViewport.height > 140));
                                fab.classList.toggle('cbl-fab-auto-hidden', isTyping || vpShrunk);
                            };
                            document.addEventListener('focusin', syncFabAutoHide, true);
                            document.addEventListener('focusout', () => setTimeout(syncFabAutoHide, 120), true);
                            if (window.visualViewport) {
                                window.visualViewport.addEventListener('resize', syncFabAutoHide);
                            }
                        }

                        refreshUnreadBadgeInboxCBL();
                        initRealtimeInboxLogsCBL();
                    }
                }

                async function refreshUnreadBadgeInboxCBL() {
                    if (window.isCustomerPortal || !navigator.onLine) return;
                    let bEl = document.getElementById('cbl-fab-inbox-badge');
                    if (!bEl) return;
                    let isAdm = isInboxAdminPusatCBL();
                    let canSeePemakaian = isAdm || isInboxPetugasRoleCBL();
                    let katFilter = isAdm
                        ? '&kategori=not.in.(DRAFT_INV,MASTER_TTD)'
                        : (canSeePemakaian ? '&kategori=in.(ORDER,PEMAKAIAN,ARMADA,BAYAR_KRU)' : '&kategori=in.(ORDER,ARMADA,BAYAR_KRU)');
                    let lastSeenKey = `cbl_inbox_seen_at_${String(typeof activeUser !== 'undefined' ? activeUser : 'u').toLowerCase()}`;
                    let lastSeenIso = localStorage.getItem(lastSeenKey) || '';
                    try {
                        let url = `${SUPA_URL}/rest/v1/app_inbox_logs?select=id,created_at,dibaca,kategori,judul,pesan,relasi,meta${katFilter}&order=created_at.desc&limit=50`;
                        let res = await fetch(url, {
                            headers: { 'apikey': SUPA_ANON_KEY, 'Authorization': `Bearer ${SUPA_ANON_KEY}` }
                        });
                        if (!res.ok) return;
                        let rows = await res.json();
                        let unreadCnt = (Array.isArray(rows) ? rows : []).filter(r => {
                            if (!isInboxRowVisibleForRoleCBL(r, isAdm)) return false;
                            if (isAdm) return !r.dibaca;
                            return !lastSeenIso || String(r.created_at || '') > lastSeenIso;
                        }).length;
                        bEl.innerText = unreadCnt > 99 ? '99+' : String(unreadCnt);
                        bEl.classList.toggle('hidden', unreadCnt === 0);
                    } catch (e) {}
                }
                window.refreshUnreadBadgeInboxCBL = refreshUnreadBadgeInboxCBL;

                setInterval(() => {
                    if (window.isCustomerPortal) {
                        document.getElementById('cbl-fab-inbox-btn')?.remove();
                        return;
                    }
                    let appScr = document.getElementById('app-screen');
                    if (appScr && !appScr.classList.contains('hidden')) {
                        ensureFloatingInboxButtonCBL();
                    } else {
                        document.getElementById('cbl-fab-inbox-btn')?.remove();
                    }
                }, 2200);

                async function bukaPanelPesanLogCBL() {
                    ensureInboxFabStylesCBL();
                    document.getElementById('cbl-inbox-drawer-wrap')?.remove();
                    let isAdm = isInboxAdminPusatCBL();
                    let canSeePemakaian = isAdm || isInboxPetugasRoleCBL();
                    window._cblInboxState.limit = 30;
                    if (!isAdm && (window._cblInboxState.tab === 'SARAN' || window._cblInboxState.tab === 'BAYAR')) {
                        window._cblInboxState.tab = 'ALL';
                    }
                    if (!canSeePemakaian && window._cblInboxState.tab === 'PEMAKAIAN') {
                        window._cblInboxState.tab = 'ALL';
                    }

                    let tabsDef = isAdm
                        ? [
                            { id: 'ALL', lbl: 'Semua' },
                            { id: 'ORDER', lbl: 'Order' },
                            { id: 'PEMAKAIAN', lbl: 'Pemakaian' },
                            { id: 'ARMADA', lbl: 'Armada' },
                            { id: 'BAYAR', lbl: 'Bayar' },
                            { id: 'KOREKSI', lbl: 'Koreksi' },
                            { id: 'SARAN', lbl: 'Saran' }
                        ]
                        : (canSeePemakaian
                            ? [
                                { id: 'ALL', lbl: 'Semua' },
                                { id: 'ORDER', lbl: 'Order' },
                                { id: 'PEMAKAIAN', lbl: 'Pemakaian' },
                                { id: 'ARMADA', lbl: 'Armada' },
                                { id: 'BAYAR_KRU', lbl: 'Pencairan' }
                            ]
                            : [
                                { id: 'ALL', lbl: 'Semua' },
                                { id: 'ORDER', lbl: 'Order' },
                                { id: 'ARMADA', lbl: 'Armada' },
                                { id: 'BAYAR_KRU', lbl: 'Pencairan' }
                            ]);

                    let wrap = document.createElement('div');
                    wrap.id = 'cbl-inbox-drawer-wrap';
                    wrap.className = 'cbl-inbox-panel-backdrop';
                    wrap.onclick = (e) => { if (e.target === wrap) tutupPanelPesanLogCBL(); };
                    wrap.innerHTML = `
                        <div class="cbl-inbox-panel-card">
                            <div style="padding:14px 16px 12px 16px; background:linear-gradient(135deg, #0f172a, #1e293b); color:#ffffff;">
                                <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
                                    <div>
                                        <div style="font-size:14.5px; font-weight:800; display:flex; align-items:center; gap:6px;">
                                            <span class="material-symbols-outlined" style="font-size:20px; color:#4ade80;">forum</span>
                                            Pusat Pesan &amp; Log Operasional
                                        </div>
                                        <div style="font-size:10.5px; color:#94a3b8; margin-top:2px;">
                                            ${isAdm ? 'Monitoring terpadu Order, Armada, Pembayaran Peternak &amp; Saran' : 'Pantauan Order semua cabang, Kinerja Armada &amp; Status Pencairan'}
                                        </div>
                                    </div>
                                    <button type="button" onclick="tutupPanelPesanLogCBL()"
                                        style="background:rgba(255,255,255,0.12); border:none; color:#ffffff; width:30px; height:30px; border-radius:9px; cursor:pointer; font-weight:800;">✕</button>
                                </div>
                                <div style="display:flex; gap:6px; margin-top:10px;">
                                    <input type="text" id="cbl-inbox-search-inp" value="${String(window._cblInboxState.search || '').replace(/"/g, '&quot;')}"
                                        placeholder="${isAdm ? 'Cari nama peternak (cek order/bayar), armada...' : 'Cari nama tujuan, pakan, armada...'}"
                                        oninput="onSearchInboxLogCBL(this.value)"
                                        style="flex:1; padding:7px 10px; border-radius:9px; border:1px solid rgba(255,255,255,0.18); background:rgba(255,255,255,0.10); color:#ffffff; font-size:11.5px; outline:none;">
                                    <button type="button" onclick="muatDataInboxLogCBL(true)" title="Segarkan"
                                        style="background:rgba(255,255,255,0.14); border:none; color:#ffffff; padding:0 10px; border-radius:9px; cursor:pointer; display:inline-flex; align-items:center;">
                                        <span class="material-symbols-outlined" style="font-size:17px;">refresh</span>
                                    </button>
                                </div>
                                <div id="cbl-inbox-tabs-bar" style="display:flex; gap:5px; margin-top:9px; overflow-x:auto; padding-bottom:2px;">
                                    ${tabsDef.map(t => `
                                        <button type="button" data-inbox-tab="${t.id}" onclick="setTabInboxLogCBL('${t.id}')"
                                            style="padding:5px 10px; border-radius:99px; font-size:11px; font-weight:800; cursor:pointer; white-space:nowrap; border:none; background:${window._cblInboxState.tab === t.id ? '#22c55e' : 'rgba(255,255,255,0.12)'}; color:${window._cblInboxState.tab === t.id ? '#052e16' : '#e2e8f0'};">
                                            ${t.lbl}
                                        </button>
                                    `).join('')}
                                </div>
                                <div id="cbl-inbox-armada-nopol-bar" style="display:${window._cblInboxState.tab === 'ARMADA' ? 'flex' : 'none'}; gap:5px; margin-top:7px; overflow-x:auto; padding-bottom:2px;">
                                    ${[
                                        { id: 'ALL', lbl: 'Semua Armada' },
                                        { id: '8707', lbl: 'D 8707 UE' },
                                        { id: '8142', lbl: 'D 8142 UK' },
                                        { id: '8749', lbl: 'D 8749 UA' },
                                        { id: 'LUAR', lbl: 'Sewa Luar' }
                                    ].map(a => {
                                        let curArm = window._cblInboxState.armadaFilter || 'ALL';
                                        let act = curArm === a.id;
                                        return `<button type="button" data-inbox-armada="${a.id}" onclick="setArmadaFilterInboxCBL('${a.id}')"
                                            style="padding:3px 9px; border-radius:99px; font-size:10px; font-weight:700; cursor:pointer; white-space:nowrap; border:1px solid ${act ? '#38bdf8' : 'rgba(255,255,255,0.18)'}; background:${act ? '#0ea5e9' : 'rgba(255,255,255,0.08)'}; color:${act ? '#ffffff' : '#cbd5e1'};">
                                            ${a.lbl}
                                        </button>`;
                                    }).join('')}
                                </div>
                            </div>
                            <div id="cbl-inbox-list-body" style="flex:1; overflow-y:auto; padding:12px; background:#f8fafc;">
                                <div style="text-align:center; padding:28px; color:#64748b; font-size:12px;">Memuat pesan &amp; log...</div>
                            </div>
                            <div style="padding:9px 12px; background:#ffffff; border-top:1px solid #e2e8f0; display:flex; justify-content:space-between; align-items:center; gap:6px; flex-wrap:wrap;">
                                <button type="button" onclick="tandaiSemuaInboxDibacaCBL()"
                                    style="background:#eff6ff; color:#1d4ed8; border:1px solid #bfdbfe; padding:6px 10px; border-radius:8px; font-size:10.5px; font-weight:800; cursor:pointer;">✓ Tandai Semua Dibaca</button>
                                ${isAdm ? `
                                    <div style="display:flex; gap:5px;">
                                        <button type="button" onclick="exportInboxLogsCsvCBL()"
                                            style="background:#f8fafc; color:#334155; border:1px solid #cbd5e1; padding:6px 9px; border-radius:8px; font-size:10.5px; font-weight:800; cursor:pointer;">Export CSV</button>
                                        <button type="button" onclick="bersihkanLogLamaInboxCBL()"
                                            style="background:#fef2f2; color:#dc2626; border:1px solid #fecaca; padding:6px 9px; border-radius:8px; font-size:10.5px; font-weight:800; cursor:pointer;">Bersihkan &gt;6 Bln</button>
                                    </div>
                                ` : `<button type="button" onclick="tutupPanelPesanLogCBL(); setTimeout(()=>bukaModalKritikSaranPortalCBL('TIM_INTERNAL'), 200);"
                                        style="background:#f0fdf4; color:#15803d; border:1px solid #86efac; padding:6px 10px; border-radius:8px; font-size:10.5px; font-weight:800; cursor:pointer; display:inline-flex; align-items:center; gap:4px;">
                                        <span class="material-symbols-outlined" style="font-size:14px;">rate_review</span> Kirim Kritik &amp; Saran
                                    </button>`}
                            </div>
                        </div>
                    `;
                    document.body.appendChild(wrap);
                    requestAnimationFrame(() => wrap.classList.add('open'));
                    await muatDataInboxLogCBL(true);
                }
                window.bukaPanelPesanLogCBL = bukaPanelPesanLogCBL;

                function tutupPanelPesanLogCBL() {
                    let el = document.getElementById('cbl-inbox-drawer-wrap');
                    if (!el) return;
                    el.classList.remove('open');
                    setTimeout(() => el.remove(), 240);
                }
                window.tutupPanelPesanLogCBL = tutupPanelPesanLogCBL;

                function setTabInboxLogCBL(tabId) {
                    window._cblInboxState.tab = tabId || 'ALL';
                    window._cblInboxState.limit = 30;
                    document.querySelectorAll('[data-inbox-tab]').forEach(btn => {
                        let act = btn.getAttribute('data-inbox-tab') === window._cblInboxState.tab;
                        btn.style.background = act ? '#22c55e' : 'rgba(255,255,255,0.12)';
                        btn.style.color = act ? '#052e16' : '#e2e8f0';
                    });
                    let armBar = document.getElementById('cbl-inbox-armada-nopol-bar');
                    if (armBar) armBar.style.display = (window._cblInboxState.tab === 'ARMADA') ? 'flex' : 'none';
                    muatDataInboxLogCBL(true);
                }
                window.setTabInboxLogCBL = setTabInboxLogCBL;

                function setArmadaFilterInboxCBL(nopolKey) {
                    window._cblInboxState.armadaFilter = nopolKey || 'ALL';
                    document.querySelectorAll('[data-inbox-armada]').forEach(btn => {
                        let act = btn.getAttribute('data-inbox-armada') === window._cblInboxState.armadaFilter;
                        btn.style.background = act ? '#0ea5e9' : 'rgba(255,255,255,0.08)';
                        btn.style.borderColor = act ? '#38bdf8' : 'rgba(255,255,255,0.18)';
                        btn.style.color = act ? '#ffffff' : '#cbd5e1';
                    });
                    renderInboxListCardsCBL();
                }
                window.setArmadaFilterInboxCBL = setArmadaFilterInboxCBL;

                let _inboxSearchTimer = null;
                function onSearchInboxLogCBL(val) {
                    window._cblInboxState.search = String(val || '').trim();
                    clearTimeout(_inboxSearchTimer);
                    _inboxSearchTimer = setTimeout(() => renderInboxListCardsCBL(), 150);
                }
                window.onSearchInboxLogCBL = onSearchInboxLogCBL;

                async function muatDataInboxLogCBL(resetLimit = false) {
                    let body = document.getElementById('cbl-inbox-list-body');
                    if (!body) return;
                    if (resetLimit) window._cblInboxState.limit = 30;
                    let st = window._cblInboxState;
                    let isAdm = isInboxAdminPusatCBL();
                    let canSeePemakaian = isAdm || isInboxPetugasRoleCBL();

                    let katQuery = '&kategori=not.in.(DRAFT_INV,MASTER_TTD)';
                    if (st.tab === 'ORDER') katQuery = '&kategori=eq.ORDER';
                    else if (st.tab === 'PEMAKAIAN' && canSeePemakaian) katQuery = '&kategori=eq.PEMAKAIAN';
                    else if (st.tab === 'ARMADA') katQuery = '&kategori=eq.ARMADA';
                    else if (st.tab === 'SARAN' && isAdm) katQuery = '&kategori=eq.SARAN';
                    else if (st.tab === 'KOREKSI' && isAdm) katQuery = '&kategori=eq.KOREKSI';
                    else if (st.tab === 'BAYAR' && isAdm) katQuery = '&kategori=in.(BAYAR_PAKAN,BAYAR_KRU)';
                    else if (st.tab === 'BAYAR_KRU') katQuery = '&kategori=eq.BAYAR_KRU';
                    else if (!isAdm) katQuery = canSeePemakaian ? '&kategori=in.(ORDER,PEMAKAIAN,ARMADA,BAYAR_KRU)' : '&kategori=in.(ORDER,ARMADA,BAYAR_KRU)';

                    try {
                        let fetchLimit = st.limit + 1;
                        let url = `${SUPA_URL}/rest/v1/app_inbox_logs?select=*${katQuery}&order=created_at.desc&limit=${fetchLimit}`;
                        let res = await fetch(url, {
                            headers: { 'apikey': SUPA_ANON_KEY, 'Authorization': `Bearer ${SUPA_ANON_KEY}` }
                        });
                        if (!res.ok) throw new Error('Gagal memuat tabel app_inbox_logs.');
                        let rows = await res.json();
                        rows = Array.isArray(rows) ? rows : [];
                        st.hasMore = rows.length > st.limit;
                        st.rows = st.hasMore ? rows.slice(0, st.limit) : rows;
                        renderInboxListCardsCBL();
                    } catch (err) {
                        body.innerHTML = `<div style="text-align:center; padding:24px; color:#dc2626; font-size:12px;">Gagal memuat log: ${err.message}</div>`;
                    }
                }
                window.muatDataInboxLogCBL = muatDataInboxLogCBL;

                function toggleInboxAccordionItemCBL(id) {
                    let st = window._cblInboxState || {};
                    let targetId = String(id);
                    let wasOpen = String(st.openId || '') === targetId;
                    st.openId = wasOpen ? null : targetId;
                    document.querySelectorAll('#cbl-inbox-list-body .cbl-acc-item').forEach(el => {
                        el.classList.toggle('open', !wasOpen && el.getAttribute('data-acc-id') === targetId);
                    });
                }
                window.toggleInboxAccordionItemCBL = toggleInboxAccordionItemCBL;

                function isInboxRowPemakaianKandangCBL(r) {
                    if (!r) return false;
                    let kat = String(r.kategori || '').toUpperCase();
                    if (kat === 'PEMAKAIAN') return true;
                    if (kat !== 'ORDER') return false;
                    let judulRaw = String(r.judul || '');
                    let meta = (r.meta && typeof r.meta === 'object') ? r.meta : {};
                    if (/masuk/i.test(judulRaw) || String(meta.status || '').toLowerCase() === 'masuk') return false;
                    let cabUp = String(meta.cabang || '').trim().toUpperCase();
                    let relLow = String(r.relasi || '').trim().toLowerCase();
                    let ternakList = ['kapalang', 'dewasa', 'jantan', 'laktasi', 'bunting', 'pedet', 'dara', 'kering', 'lokal', 'domba'];
                    return cabUp.includes('KANDANG') || /\(kandang/i.test(judulRaw) || ternakList.includes(relLow);
                }

                function extractKandangLabelInboxCBL(r) {
                    let meta = (r && r.meta && typeof r.meta === 'object') ? r.meta : {};
                    let cab = String(meta.cabang || '').trim();
                    if (!cab) {
                        let m = String(r?.judul || '').match(/\(([^)]+)\)/);
                        if (m) cab = m[1].trim();
                    }
                    let up = cab.toUpperCase();
                    if (!cab) return 'Kandang PM';
                    if (up === 'RPH' || up.includes('RPH')) return 'Kandang RPH';
                    if (up === 'SPN' || up.includes('SPN')) return 'Kandang SPN';
                    if (up === 'PM' || up.includes('PM')) return 'Kandang PM';
                    return /kandang/i.test(cab) ? cab : `Kandang ${cab}`;
                }

                function parseFeedItemsFromInboxRowCBL(r) {
                    let meta = (r && r.meta && typeof r.meta === 'object') ? r.meta : {};
                    let rawLines = [];
                    if (Array.isArray(meta.items_list) && meta.items_list.length > 0) {
                        rawLines = meta.items_list.map(x => String(x || ''));
                    } else {
                        let firstLine = String(r?.pesan || '').split('\n')[0] || '';
                        rawLines = firstLine.split(',').map(x => x.trim()).filter(Boolean);
                    }
                    let items = [];
                    rawLines.forEach(str => {
                        let m = str.match(/^(.+?):\s*([0-9.,]+)\s*([A-Za-z]+)?/);
                        if (m) {
                            let nm = m[1].trim();
                            let numClean = m[2].replace(/\./g, '').replace(',', '.');
                            let qty = parseFloat(numClean) || 0;
                            let sat = (m[3] || 'Kg').trim();
                            if (nm && qty > 0) items.push({ nama: nm, qty, satuan: sat });
                        }
                    });
                    return items;
                }

                function groupInboxDeliveryTimelineCBL(list, activeTab) {
                    let allowDeliveryGrp = (activeTab === 'ALL' || activeTab === 'ARMADA');
                    let allowPayoutGrp = (activeTab === 'ALL' || activeTab === 'BAYAR' || activeTab === 'BAYAR_KRU');
                    let allowPemakaianGrp = (activeTab === 'ALL' || activeTab === 'PEMAKAIAN');
                    if (!allowDeliveryGrp && !allowPayoutGrp && !allowPemakaianGrp) return list;
                    let out = [];
                    let groupMap = {};

                    list.forEach(r => {
                        let kat = String(r.kategori || '').toUpperCase();
                        let judulRaw = String(r.judul || '');
                        let meta = (r.meta && typeof r.meta === 'object') ? r.meta : {};
                        let isPemakaianRow = allowPemakaianGrp && isInboxRowPemakaianKandangCBL(r);
                        let isOrderKeluar = !isPemakaianRow && allowDeliveryGrp && (kat === 'ORDER') && !(/masuk/i.test(judulRaw) || String(meta.status || '').toLowerCase() === 'masuk');
                        let isArmadaTrip = allowDeliveryGrp && (kat === 'ARMADA') && !(Boolean(meta.kategori_biaya) || /biaya armada/i.test(judulRaw));
                        let isPayoutKru = allowPayoutGrp && (kat === 'BAYAR_KRU');

                        if (!isPemakaianRow && !isOrderKeluar && !isArmadaTrip && !isPayoutKru) {
                            out.push(r);
                            return;
                        }

                        let gKey = '';
                        let gKind = isPemakaianRow ? 'PEMAKAIAN' : (isPayoutKru ? 'PAYOUT' : 'DELIVERY');

                        if (isPemakaianRow) {
                            let tglKey = '';
                            if (r.created_at) {
                                let d = new Date(r.created_at);
                                if (!isNaN(d.getTime())) {
                                    tglKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
                                }
                            }
                            let kandangLbl = extractKandangLabelInboxCBL(r);
                            gKey = `PAKAI__${tglKey || 'TODAY'}__${kandangLbl.toLowerCase()}`;
                        } else if (isPayoutKru) {
                            let cId = Number(meta.claim_id || meta.klaim_id || 0);
                            if (cId > 0) {
                                gKey = `CLAIMID__${cId}`;
                            } else {
                                let relClean = String(r.relasi || '').split('-')[0].trim().toLowerCase();
                                let nomNum = Math.round(Number(meta.nominal) || 0);
                                let ymKey = r.created_at ? String(r.created_at).slice(0, 7) : '';
                                if (!relClean || nomNum <= 0) {
                                    out.push(r);
                                    return;
                                }
                                gKey = `CLAIM__${ymKey}__${relClean}__${nomNum}`;
                            }
                        } else {
                            // Prioritaskan pengelompokan exact via meta.trip_id (dari server trigger), fallback ke Tanggal + Relasi + Total Kg
                            let metaTripId = meta.trip_id ? Number(meta.trip_id) : 0;
                            if (metaTripId > 0) {
                                gKey = `TRIPID__${metaTripId}`;
                            } else {
                                let tglKey = '';
                                if (r.created_at) {
                                    let d = new Date(r.created_at);
                                    if (!isNaN(d.getTime())) {
                                        tglKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
                                    }
                                }
                                let relClean = String(r.relasi || '').split('-')[0].trim().toLowerCase();
                                if (!relClean || !tglKey) {
                                    out.push(r);
                                    return;
                                }
                                let kgNum = Math.round(Number(meta.total_kg) || 0);
                                gKey = kgNum > 0 ? `${tglKey}__${relClean}__${kgNum}` : `${tglKey}__${relClean}`;
                            }
                        }

                        if (!groupMap[gKey]) {
                            let grp = {
                                ...r,
                                _isTimelineGroup: true,
                                _timelineKind: gKind,
                                _timelineKey: gKey,
                                _timelineSteps: [r]
                            };
                            groupMap[gKey] = grp;
                            out.push(grp);
                        } else {
                            groupMap[gKey]._timelineSteps.push(r);
                            if (!r.dibaca) groupMap[gKey].dibaca = false;
                        }
                    });

                    return out.map(item => {
                        if (!item._isTimelineGroup) return item;
                        if (item._timelineKind !== 'PEMAKAIAN' && item._timelineSteps.length < 2) {
                            return item._timelineSteps[0];
                        }
                        let steps = [...item._timelineSteps].sort((a, b) =>
                            String(a.created_at || '').localeCompare(String(b.created_at || '')) || (Number(a.id) - Number(b.id))
                        );
                        let latest = steps[steps.length - 1];
                        let relDisplay = steps.map(s => s.relasi).find(Boolean) || latest.relasi || 'Transaksi';

                        if (item._timelineKind === 'PEMAKAIAN') {
                            let kandangLbl = extractKandangLabelInboxCBL(latest);
                            let kelompokMap = {};
                            let grandTotalKg = 0;
                            let nfP = new Intl.NumberFormat('id-ID');

                            steps.forEach(s => {
                                let kNama = String(s.relasi || 'Umum').trim() || 'Umum';
                                let kKey = kNama.toLowerCase();
                                if (!kelompokMap[kKey]) {
                                    kelompokMap[kKey] = {
                                        nama: kNama,
                                        totalKg: 0,
                                        count: 0,
                                        feedMap: {},
                                        petugasSet: new Set(),
                                        firstJam: '',
                                        lastJam: ''
                                    };
                                }
                                let grpK = kelompokMap[kKey];
                                grpK.count += 1;
                                if (s.pengirim) grpK.petugasSet.add(s.pengirim);
                                let sJam = s.created_at ? new Date(s.created_at).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) : '';
                                if (sJam) {
                                    if (!grpK.firstJam) grpK.firstJam = sJam;
                                    grpK.lastJam = sJam;
                                }
                                let parsedItems = parseFeedItemsFromInboxRowCBL(s);
                                let rowKg = 0;
                                parsedItems.forEach(it => {
                                    let fKey = `${it.nama}__${it.satuan}`;
                                    if (!grpK.feedMap[fKey]) grpK.feedMap[fKey] = { nama: it.nama, qty: 0, satuan: it.satuan };
                                    grpK.feedMap[fKey].qty += it.qty;
                                    rowKg += it.qty;
                                });
                                let metaKg = Math.round(Number(s.meta?.total_kg) || 0);
                                let finalRowKg = rowKg > 0 ? Math.round(rowKg) : metaKg;
                                grpK.totalKg += finalRowKg;
                                grandTotalKg += finalRowKg;
                            });

                            let kelompokList = Object.values(kelompokMap).sort((a, b) => b.totalKg - a.totalKg || a.nama.localeCompare(b.nama));
                            let copyLines = kelompokList.map(kl => {
                                let feedStr = Object.values(kl.feedMap).map(f => `${f.nama}: ${nfP.format(Math.round(f.qty))} ${f.satuan}`).join(', ');
                                return `• ${kl.nama} (${nfP.format(kl.totalKg)} Kg): ${feedStr || '-'}`;
                            });

                            return {
                                ...latest,
                                _isTimelineGroup: true,
                                _timelineKind: 'PEMAKAIAN',
                                _timelineSteps: steps,
                                _pemakaianKelompokList: kelompokList,
                                _pemakaianGrandTotalKg: grandTotalKg,
                                _timelineStage: 'PEMAKAIAN_GROUP',
                                judul: `${kandangLbl}${grandTotalKg > 0 ? ` · ${nfP.format(grandTotalKg)} Kg` : ''}`,
                                pesan: `Rekap Pemakaian ${kandangLbl} (Total ${nfP.format(grandTotalKg)} Kg):\n${copyLines.join('\n')}`
                            };
                        }

                        if (item._timelineKind === 'PAYOUT') {
                            let nomDisplay = steps.map(s => Math.round(Number(s.meta?.nominal) || 0)).find(n => n > 0) || 0;
                            let isPanggul = steps.some(s => String(s.meta?.jenis_klaim || '').toUpperCase() === 'UPAH_PANGGUL' || /panggul/i.test(String(s.judul || '')));
                            let hasTtd = steps.some(s => String(s.meta?.stage || '').toUpperCase() === 'TTD' || String(s.meta?.status || '').toUpperCase() === 'SELESAI_TTD' || /ttd/i.test(String(s.judul || '')));
                            let hasCair = steps.some(s => String(s.meta?.stage || '').toUpperCase() === 'PENCAIRAN' || String(s.meta?.status || '').toUpperCase() === 'CAIR' || /disetujui|cair\)/i.test(String(s.judul || '')));
                            let nfPay = new Intl.NumberFormat('id-ID');
                            let lblJenisPay = isPanggul ? 'Upah Panggul' : 'Insentif';
                            return {
                                ...latest,
                                _isTimelineGroup: true,
                                _timelineKind: 'PAYOUT',
                                _timelineSteps: steps,
                                _timelineStage: hasTtd ? 'PAYOUT_SELESAI' : (hasCair ? 'PAYOUT_CAIR' : 'PAYOUT_AJUAN'),
                                judul: `${lblJenisPay} ${relDisplay}${nomDisplay > 0 ? ` · Rp ${nfPay.format(nomDisplay)}` : ''}`,
                                pesan: steps.map(s => {
                                    let jam = s.created_at ? new Date(s.created_at).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) : '';
                                    return `[${jam}] ${s.judul} — ${s.pesan}`;
                                }).join('\n')
                            };
                        }

                        // DELIVERY TIMELINE (Order Keluar -> Berangkat -> Selesai)
                        let armDisplay = steps.map(s => (s.meta && s.meta.armada) || '').find(a => a && !/ambil sendiri/i.test(a)) || '';
                        let kgDisplay = steps.map(s => Math.round(Number(s.meta?.total_kg) || 0)).find(k => k > 0) || 0;
                        let hasSelesai = steps.some(s => String(s.meta?.status || '').toUpperCase() === 'SELESAI' || /selesai/i.test(String(s.judul || '')));
                        let hasOtw = steps.some(s => String(s.meta?.status || '').toUpperCase() === 'BERANGKAT' || /berangkat/i.test(String(s.judul || '')));

                        return {
                            ...latest,
                            _isTimelineGroup: true,
                            _timelineKind: 'DELIVERY',
                            _timelineSteps: steps,
                            _timelineStage: hasSelesai ? 'SELESAI' : (hasOtw ? 'OTW' : 'ORDER'),
                            judul: armDisplay ? `${relDisplay} · ${armDisplay}` : `${relDisplay}${kgDisplay ? ` (${new Intl.NumberFormat('id-ID').format(kgDisplay)} Kg)` : ''}`,
                            pesan: steps.map(s => {
                                let jam = s.created_at ? new Date(s.created_at).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) : '';
                                return `[${jam}] ${s.judul} — ${s.pesan}`;
                            }).join('\n')
                        };
                    });
                }

                function renderInboxListCardsCBL() {
                    let body = document.getElementById('cbl-inbox-list-body');
                    if (!body) return;
                    let st = window._cblInboxState;
                    let isAdm = isInboxAdminPusatCBL();
                    let q = String(st.search || '').toLowerCase();
                    let armFilter = (st.tab === 'ARMADA') ? (st.armadaFilter || 'ALL') : 'ALL';
                    let filteredRaw = (st.rows || []).filter(r => {
                        if (!isInboxRowVisibleForRoleCBL(r, isAdm)) return false;
                        let hay = `${r.judul || ''} ${r.pesan || ''} ${r.pengirim || ''} ${r.relasi || ''} ${r.kategori || ''}`.toLowerCase();
                        if (armFilter !== 'ALL') {
                            let armTarget = `${r.judul || ''} ${(r.meta && r.meta.armada) || ''} ${r.relasi || ''}`.toLowerCase();
                            let isInternalFleet = armTarget.includes('8707') || armTarget.includes('8070') || armTarget.includes('8142') || armTarget.includes('8749') || armTarget.includes('carry') || armTarget.includes('grand max') || armTarget.includes('truk');
                            if (armFilter === '8707' && !(armTarget.includes('8707') || armTarget.includes('8070') || armTarget.includes('carry'))) return false;
                            if (armFilter === '8142' && !(armTarget.includes('8142') || armTarget.includes('grand max'))) return false;
                            if (armFilter === '8749' && !(armTarget.includes('8749') || armTarget.includes('truk'))) return false;
                            if (armFilter === 'LUAR') {
                                if (isInternalFleet) return false;
                                if (!(armTarget.includes('sewa') || armTarget.includes('luar') || armTarget.includes('doyok') || armTarget.includes('uje'))) return false;
                            }
                        }
                        if (!q) return true;
                        return hay.includes(q);
                    });

                    let list = groupInboxDeliveryTimelineCBL(filteredRaw, st.tab);

                    if (list.length === 0) {
                        body.innerHTML = `<div style="text-align:center; padding:34px 16px; color:#94a3b8; font-size:12px;">Belum ada pesan atau log yang cocok.</div>`;
                        return;
                    }

                    const todayKey = new Date().toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });

                    let itemsHtml = list.map(r => {
                        let judulRaw = String(r.judul || '');
                        let kat = String(r.kategori || '').toUpperCase();
                        let meta = (r.meta && typeof r.meta === 'object') ? r.meta : {};

                        let ks = { lbl: kat || 'LOG', dot: '#64748b', bg: '#f1f5f9', col: '#334155' };
                        if (r._isTimelineGroup) {
                            if (r._timelineStage === 'PEMAKAIAN_GROUP') {
                                ks = { lbl: 'PAKAI', dot: '#0d9488', bg: '#ccfbf1', col: '#0f766e' };
                            } else if (r._timelineStage === 'PAYOUT_SELESAI') {
                                ks = { lbl: 'SELESAI ✓', dot: '#10b981', bg: '#d1fae5', col: '#047857' };
                            } else if (r._timelineStage === 'PAYOUT_CAIR') {
                                ks = { lbl: 'CAIR · TTD?', dot: '#a855f7', bg: '#f3e8ff', col: '#7e22ce' };
                            } else if (r._timelineStage === 'PAYOUT_AJUAN') {
                                ks = { lbl: 'AJUAN', dot: '#f59e0b', bg: '#fef3c7', col: '#b45309' };
                            } else if (r._timelineStage === 'SELESAI') {
                                ks = { lbl: 'SELESAI', dot: '#10b981', bg: '#d1fae5', col: '#047857' };
                            } else if (r._timelineStage === 'OTW') {
                                ks = { lbl: 'OTW', dot: '#f59e0b', bg: '#fef3c7', col: '#b45309' };
                            } else {
                                ks = { lbl: 'ORDER', dot: '#3b82f6', bg: '#eff6ff', col: '#1d4ed8' };
                            }
                        } else if (kat === 'ORDER') {
                            let isMasuk = /masuk/i.test(judulRaw) || String(meta.status || '').toLowerCase() === 'masuk';
                            ks = isMasuk
                                ? { lbl: 'MASUK', dot: '#0ea5e9', bg: '#e0f2fe', col: '#0369a1' }
                                : { lbl: 'ORDER', dot: '#3b82f6', bg: '#eff6ff', col: '#1d4ed8' };
                        } else if (kat === 'PEMAKAIAN') {
                            ks = { lbl: 'PAKAI', dot: '#0d9488', bg: '#ccfbf1', col: '#0f766e' };
                        } else if (kat === 'KOREKSI') {
                            ks = { lbl: 'KOREKSI', dot: '#7c3aed', bg: '#ede9fe', col: '#5b21b6' };
                        } else if (kat === 'SYSTEM_ERROR') {
                            ks = { lbl: 'ERROR', dot: '#dc2626', bg: '#fee2e2', col: '#991b1b' };
                        } else if (kat === 'ARMADA') {
                            let isBiayaArm = Boolean(meta.kategori_biaya) || /biaya armada/i.test(judulRaw);
                            if (isBiayaArm) {
                                // Prioritaskan kategori_biaya + judul dulu agar "Perbaikan & Sparepart (Filter Solar)" tidak salah jadi BBM
                                let primaryTxt = `${meta.kategori_biaya || ''} ${judulRaw}`.toLowerCase();
                                let fullTxt = `${primaryTxt} ${r.pesan || ''}`.toLowerCase();
                                if (primaryTxt.includes('servis') || primaryTxt.includes('service') || primaryTxt.includes('perbaikan') || primaryTxt.includes('sparepart') || primaryTxt.includes('oli') || primaryTxt.includes('perawatan')) {
                                    ks = { lbl: 'SERVIS', dot: '#4f46e5', bg: '#e0e7ff', col: '#3730a3' };
                                } else if (primaryTxt.includes('ban') || primaryTxt.includes('tambal') || primaryTxt.includes('angin')) {
                                    ks = { lbl: 'BAN', dot: '#dc2626', bg: '#fee2e2', col: '#b91c1c' };
                                } else if (primaryTxt.includes('bbm') || primaryTxt.includes('solar') || primaryTxt.includes('bensin')) {
                                    ks = { lbl: 'BBM', dot: '#ea580c', bg: '#ffedd5', col: '#c2410c' };
                                } else if (fullTxt.includes('servis') || fullTxt.includes('perbaikan') || fullTxt.includes('sparepart')) {
                                    ks = { lbl: 'SERVIS', dot: '#4f46e5', bg: '#e0e7ff', col: '#3730a3' };
                                } else if (fullTxt.includes('ban') || fullTxt.includes('tambal')) {
                                    ks = { lbl: 'BAN', dot: '#dc2626', bg: '#fee2e2', col: '#b91c1c' };
                                } else if (fullTxt.includes('bbm') || fullTxt.includes('solar') || fullTxt.includes('bensin')) {
                                    ks = { lbl: 'BBM', dot: '#ea580c', bg: '#ffedd5', col: '#c2410c' };
                                } else {
                                    ks = { lbl: 'OPR', dot: '#0284c7', bg: '#e0f2fe', col: '#0369a1' };
                                }
                            } else {
                                let isSelesai = String(meta.status || '').toUpperCase() === 'SELESAI' || /selesai/i.test(judulRaw);
                                ks = isSelesai
                                    ? { lbl: 'SELESAI', dot: '#10b981', bg: '#d1fae5', col: '#047857' }
                                    : { lbl: 'OTW', dot: '#f59e0b', bg: '#fef3c7', col: '#b45309' };
                            }
                        } else if (kat === 'BAYAR_PAKAN') {
                            ks = { lbl: 'BAYAR', dot: '#16a34a', bg: '#dcfce7', col: '#15803d' };
                        } else if (kat === 'BAYAR_KRU') {
                            ks = { lbl: 'CAIR', dot: '#a855f7', bg: '#f3e8ff', col: '#7e22ce' };
                        } else if (kat === 'SARAN') {
                            ks = { lbl: 'SARAN', dot: '#ec4899', bg: '#fce7f3', col: '#be185d' };
                        }

                        let dtObj = r.created_at ? new Date(r.created_at) : null;
                        let waktuShort = '-';
                        let waktuFull = '-';
                        if (dtObj && !isNaN(dtObj.getTime())) {
                            let jamStr = dtObj.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
                            let tglStr = dtObj.toLocaleDateString('id-ID', { day: '2-digit', month: 'short' });
                            let tglFullKey = dtObj.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
                            waktuShort = (tglFullKey === todayKey) ? jamStr : tglStr;
                            waktuFull = `${tglStr} ${jamStr}`;
                        }

                        let isUnread = Boolean(isAdm && !r.dibaca);
                        let isOpen = String(st.openId || '') === String(r.id);

                        let starInline = (kat === 'SARAN' && r.rating)
                            ? `<span style="color:#f59e0b; font-size:10.5px; font-weight:800; flex-shrink:0;">★${Math.min(5, r.rating)}</span>`
                            : '';
                        let starsFull = (kat === 'SARAN' && r.rating)
                            ? `<span style="color:#f59e0b; font-size:12px;">${'★'.repeat(Math.min(5, r.rating))}</span>`
                            : '';
                        let anonBadge = r.is_anonim
                            ? `<span style="background:#f1f5f9; color:#475569; font-size:9px; font-weight:800; padding:1px 6px; border-radius:99px;">ANONIM</span>`
                            : '';
                        let sumberBadge = (kat === 'SARAN' && meta.sumber)
                            ? (meta.sumber === 'TIM_INTERNAL'
                                ? `<span style="background:#dbeafe; color:#1d4ed8; font-size:9px; font-weight:800; padding:1px 6px; border-radius:99px;">TIM / KRU</span>`
                                : `<span style="background:#dcfce7; color:#15803d; font-size:9px; font-weight:800; padding:1px 6px; border-radius:99px;">PETERNAK</span>`)
                            : '';
                        let badgesRow = (sumberBadge || anonBadge || starsFull)
                            ? `<div style="display:flex; align-items:center; flex-wrap:wrap; gap:5px; margin-bottom:5px;">${sumberBadge}${anonBadge}${starsFull}</div>`
                            : '';

                        let copyPayload = encodeURIComponent(`${r.judul}\n${r.pesan}`);
                        let buktiHtml = ((kat === 'BAYAR_PAKAN' || kat === 'ARMADA') && meta.bukti_url && meta.bukti_url !== '-' && typeof window.buildBuktiDanInvoiceLinksCBL === 'function')
                            ? window.buildBuktiDanInvoiceLinksCBL(meta.bukti_url, meta.keterangan || r.pesan || '', 'pill')
                            : '';

                        let safeJudul = judulRaw.replace(/</g, '&lt;');
                        let safePesan = String(r.pesan || '').replace(/</g, '&lt;');
                        let safePengirim = String(r.pengirim || 'Sistem').replace(/</g, '&lt;');

                        let timelinePill = r._isTimelineGroup
                            ? (r._timelineKind === 'PEMAKAIAN' && Array.isArray(r._pemakaianKelompokList)
                                ? `<span style="background:#f0fdfa; color:#0f766e; border:1px solid #99f6e4; font-size:9px; font-weight:800; padding:1px 6px; border-radius:99px; flex-shrink:0;">${r._pemakaianKelompokList.length} kelompok</span>`
                                : `<span style="background:#f1f5f9; color:#475569; font-size:9px; font-weight:800; padding:1px 6px; border-radius:99px; flex-shrink:0;">${r._timelineSteps.length} tahap</span>`)
                            : '';

                        let bodyContentHtml = '';
                        if (r._isTimelineGroup && r._timelineKind === 'PEMAKAIAN' && Array.isArray(r._pemakaianKelompokList)) {
                            let nfPk = new Intl.NumberFormat('id-ID');
                            let klCards = r._pemakaianKelompokList.map(kl => {
                                let feedPills = Object.values(kl.feedMap).map(f =>
                                    `<span style="display:inline-block; background:#f0fdfa; color:#0f766e; border:1px solid #ccfbf1; font-size:10px; font-weight:700; padding:2px 7px; border-radius:6px;">${String(f.nama).replace(/</g, '&lt;')}: <b>${nfPk.format(Math.round(f.qty))} ${f.satuan}</b></span>`
                                ).join(' ');
                                let jamStr = (kl.firstJam && kl.lastJam && kl.firstJam !== kl.lastJam) ? `${kl.firstJam}–${kl.lastJam}` : (kl.lastJam || '');
                                let petStr = Array.from(kl.petugasSet || []).join(', ');
                                return `
                                    <div style="background:#ffffff; border:1px solid #e2e8f0; border-left:3px solid #0d9488; border-radius:8px; padding:8px 10px; margin-bottom:6px;">
                                        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
                                            <div style="font-size:11.5px; font-weight:800; color:#0f172a;">🐄 ${String(kl.nama).replace(/</g, '&lt;')}</div>
                                            <div style="font-size:11.5px; font-weight:900; color:#0f766e;">${nfPk.format(kl.totalKg)} Kg</div>
                                        </div>
                                        ${feedPills ? `<div style="display:flex; flex-wrap:wrap; gap:4px; margin-top:5px;">${feedPills}</div>` : ''}
                                        <div style="font-size:9.5px; color:#64748b; margin-top:4px;">${kl.count} laporan${jamStr ? ` · ${jamStr}` : ''}${petStr ? ` · Oleh: ${petStr.replace(/</g, '&lt;')}` : ''}</div>
                                    </div>
                                `;
                            }).join('');
                            bodyContentHtml = `<div style="padding-top:2px;">${klCards}</div>`;
                        } else if (r._isTimelineGroup && Array.isArray(r._timelineSteps)) {
                            let stepRows = r._timelineSteps.map((s, sIdx) => {
                                let sKat = String(s.kategori || '').toUpperCase();
                                let sJdl = String(s.judul || '');
                                let sMeta = (s.meta && typeof s.meta === 'object') ? s.meta : {};
                                let stepColor = '#3b82f6';
                                let stepTag = sKat === 'ORDER' ? 'ORDER' : sKat;
                                if (r._timelineKind === 'PAYOUT' || sKat === 'BAYAR_KRU') {
                                    let stMeta = String(sMeta.stage || sMeta.status || '').toUpperCase();
                                    if (stMeta === 'TTD' || stMeta === 'SELESAI_TTD' || /ttd/i.test(sJdl)) {
                                        stepColor = '#10b981';
                                        stepTag = 'TTD · SELESAI';
                                    } else if (stMeta === 'PENCAIRAN' || stMeta === 'CAIR' || /disetujui|cair\)/i.test(sJdl)) {
                                        stepColor = '#a855f7';
                                        stepTag = 'PENCAIRAN';
                                    } else {
                                        stepColor = '#f59e0b';
                                        stepTag = 'PENGAJUAN';
                                    }
                                } else {
                                    let isSelesaiStep = String(sMeta.status || '').toUpperCase() === 'SELESAI' || /selesai/i.test(sJdl);
                                    let isOtwStep = String(sMeta.status || '').toUpperCase() === 'BERANGKAT' || /berangkat/i.test(sJdl);
                                    stepColor = isSelesaiStep ? '#10b981' : (isOtwStep ? '#f59e0b' : '#3b82f6');
                                    stepTag = isSelesaiStep ? 'SELESAI' : (isOtwStep ? 'OTW' : (sKat === 'ORDER' ? 'ORDER' : sKat));
                                }
                                let sJam = s.created_at ? new Date(s.created_at).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) : '-';
                                let isLastStep = sIdx === r._timelineSteps.length - 1;
                                return `
                                    <div style="display:flex; gap:8px; position:relative; padding-bottom:${isLastStep ? '2px' : '9px'};">
                                        <div style="display:flex; flex-direction:column; align-items:center; width:12px; flex-shrink:0;">
                                            <span style="width:9px; height:9px; border-radius:99px; background:${stepColor}; margin-top:3px; flex-shrink:0;"></span>
                                            ${!isLastStep ? `<span style="width:2px; flex:1; background:#cbd5e1; margin-top:2px;"></span>` : ''}
                                        </div>
                                        <div style="flex:1; min-width:0;">
                                            <div style="font-size:11px; font-weight:800; color:#0f172a; display:flex; align-items:center; gap:5px; flex-wrap:wrap;">
                                                <span style="color:${stepColor}; font-size:9.5px; font-weight:900;">${stepTag}</span>
                                                <span>${sJdl.replace(/</g, '&lt;')}</span>
                                                <span style="font-size:10px; color:#64748b; font-weight:600;">· ${sJam}</span>
                                            </div>
                                            <div style="font-size:10.8px; color:#475569; line-height:1.45; white-space:pre-wrap; margin-top:2px;">${String(s.pesan || '').replace(/</g, '&lt;')}</div>
                                            <div style="font-size:9.5px; color:#94a3b8; margin-top:1px;">Oleh: ${String(s.pengirim || 'Sistem').replace(/</g, '&lt;')}</div>
                                        </div>
                                    </div>
                                `;
                            }).join('');
                            bodyContentHtml = `<div style="padding-top:2px;">${stepRows}</div>`;
                        } else {
                            bodyContentHtml = `${badgesRow}<div style="font-size:11.5px; color:#334155; line-height:1.5; white-space:pre-wrap;">${safePesan}</div>`;
                        }

                        return `
                            <div class="cbl-acc-item ${isUnread ? 'unread' : ''} ${isOpen ? 'open' : ''}" data-acc-id="${r.id}">
                                <button type="button" class="cbl-acc-head" onclick="toggleInboxAccordionItemCBL(${r.id})">
                                    <div style="display:flex; align-items:center; gap:6px; min-width:0; flex:1;">
                                        <span style="width:7px; height:7px; border-radius:99px; background:${ks.dot}; flex-shrink:0;"></span>
                                        <span style="background:${ks.bg}; color:${ks.col}; font-size:9px; font-weight:900; padding:2px 6px; border-radius:5px; letter-spacing:0.2px; flex-shrink:0;">${ks.lbl}</span>
                                        <span style="font-size:11.8px; font-weight:${isUnread ? '800' : '600'}; color:#0f172a; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${safeJudul}</span>
                                        ${timelinePill}
                                        ${starInline}
                                    </div>
                                    <div style="display:flex; align-items:center; gap:4px; flex-shrink:0;">
                                        <span style="font-size:10px; color:#64748b; font-weight:600;">${waktuShort}</span>
                                        <span class="material-symbols-outlined cbl-acc-chev">expand_more</span>
                                    </div>
                                </button>
                                <div class="cbl-acc-body">
                                    <div class="cbl-acc-inner">
                                        <div style="padding:7px 12px 10px 24px; border-top:1px dashed #e2e8f0; background:#f8fafc;">
                                            ${bodyContentHtml}
                                            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px; margin-top:8px; padding-top:6px; border-top:1px solid #eef2f6;">
                                                <div style="font-size:10px; color:#64748b; display:flex; align-items:center; flex-wrap:wrap; gap:5px;">
                                                    <span>${r._isTimelineGroup ? `Update terakhir: ${waktuFull}` : `Oleh: <b style="color:#0f172a;">${safePengirim}</b> · ${waktuFull}`}</span>
                                                    ${buktiHtml}
                                                </div>
                                                <div style="display:flex; gap:5px;">
                                                    ${(kat === 'ORDER' || r._isTimelineGroup) ? `<button type="button" onclick="event.stopPropagation(); navigator.clipboard?.writeText(decodeURIComponent('${copyPayload}')).then(()=>alert('Rincian alur order disalin!'))" style="background:#ffffff; color:#334155; border:1px solid #cbd5e1; padding:3px 8px; border-radius:6px; font-size:10px; font-weight:800; cursor:pointer;">Salin</button>` : ''}
                                                    ${isUnread ? `<button type="button" onclick="event.stopPropagation(); tandaiSatuInboxDibacaCBL(${r.id})" style="background:#eff6ff; color:#1d4ed8; border:1px solid #bfdbfe; padding:3px 8px; border-radius:6px; font-size:10px; font-weight:800; cursor:pointer;">✓ Dibaca</button>` : ''}
                                                    ${isAdm ? `<button type="button" onclick="event.stopPropagation(); hapusSatuInboxLogCBL(${r.id})" style="background:#ffffff; color:#dc2626; border:1px solid #fecaca; padding:3px 8px; border-radius:6px; font-size:10px; font-weight:700; cursor:pointer;">Hapus</button>` : ''}
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        `;
                    }).join('');

                    let html = `<div class="cbl-acc-list">${itemsHtml}</div>`;
                    if (st.hasMore) {
                        html += `<button type="button" onclick="window._cblInboxState.limit += 30; muatDataInboxLogCBL(false);" style="width:100%; padding:9px; border-radius:10px; border:1px dashed #94a3b8; background:#ffffff; color:#334155; font-size:11.5px; font-weight:800; cursor:pointer; margin-top:8px;">Muat Lebih Banyak...</button>`;
                    }
                    body.innerHTML = html;
                }

                async function tandaiSatuInboxDibacaCBL(id) {
                    try {
                        await fetch(`${SUPA_URL}/rest/v1/app_inbox_logs?id=eq.${id}`, {
                            method: 'PATCH',
                            headers: { 'apikey': SUPA_ANON_KEY, 'Authorization': `Bearer ${SUPA_ANON_KEY}`, 'Content-Type': 'application/json', 'Prefer': 'return=minimal' },
                            body: JSON.stringify({ dibaca: true })
                        });
                        await muatDataInboxLogCBL(false);
                        await refreshUnreadBadgeInboxCBL();
                    } catch (e) {}
                }
                window.tandaiSatuInboxDibacaCBL = tandaiSatuInboxDibacaCBL;

                async function tandaiSemuaInboxDibacaCBL() {
                    let isAdm = isInboxAdminPusatCBL();
                    let lastSeenKey = `cbl_inbox_seen_at_${String(typeof activeUser !== 'undefined' ? activeUser : 'u').toLowerCase()}`;
                    localStorage.setItem(lastSeenKey, new Date().toISOString());
                    if (isAdm) {
                        try {
                            await fetch(`${SUPA_URL}/rest/v1/app_inbox_logs?dibaca=eq.false`, {
                                method: 'PATCH',
                                headers: { 'apikey': SUPA_ANON_KEY, 'Authorization': `Bearer ${SUPA_ANON_KEY}`, 'Content-Type': 'application/json', 'Prefer': 'return=minimal' },
                                body: JSON.stringify({ dibaca: true })
                            });
                            await muatDataInboxLogCBL(false);
                        } catch (e) {}
                    }
                    await refreshUnreadBadgeInboxCBL();
                }
                window.tandaiSemuaInboxDibacaCBL = tandaiSemuaInboxDibacaCBL;

                async function hapusSatuInboxLogCBL(id) {
                    if (!confirm('Hapus catatan log ini?')) return;
                    try {
                        await fetch(`${SUPA_URL}/rest/v1/app_inbox_logs?id=eq.${id}`, {
                            method: 'DELETE',
                            headers: { 'apikey': SUPA_ANON_KEY, 'Authorization': `Bearer ${SUPA_ANON_KEY}` }
                        });
                        await muatDataInboxLogCBL(false);
                        await refreshUnreadBadgeInboxCBL();
                    } catch (e) {}
                }
                window.hapusSatuInboxLogCBL = hapusSatuInboxLogCBL;

                function exportInboxLogsCsvCBL() {
                    let rows = window._cblInboxState?.rows || [];
                    if (rows.length === 0) return alert('Belum ada data log untuk diekspor.');
                    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
                    let lines = ['Waktu,Kategori,Judul,Pesan,Pengirim,Relasi,Rating,Anonim'];
                    rows.forEach(r => {
                        lines.push([r.created_at, r.kategori, r.judul, r.pesan, r.pengirim, r.relasi, r.rating || '', r.is_anonim ? 'Ya' : 'Tidak'].map(esc).join(','));
                    });
                    let blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
                    let a = document.createElement('a');
                    a.href = URL.createObjectURL(blob);
                    a.download = `Arsip_Pesan_Log_CBL_${new Date().toISOString().slice(0, 10)}.csv`;
                    a.click();
                }
                window.exportInboxLogsCsvCBL = exportInboxLogsCsvCBL;

                async function bersihkanLogLamaInboxCBL() {
                    let dCutoff = new Date(Date.now() - 180 * 86400000).toISOString();
                    if (!confirm(`Hapus log operasional rutin (Order, Armada, Bayar) yang lebih tua dari 6 bulan (sebelum ${dCutoff.slice(0, 10)})?\n\n• Kritik & Saran Peternak TIDAK ikut dihapus.\n• Data transaksi asli di transaksi_pakan & cashflow tetap 100% aman.`)) return;
                    try {
                        let res = await fetch(`${SUPA_URL}/rest/v1/app_inbox_logs?kategori=neq.SARAN&created_at=lt.${encodeURIComponent(dCutoff)}`, {
                            method: 'DELETE',
                            headers: { 'apikey': SUPA_ANON_KEY, 'Authorization': `Bearer ${SUPA_ANON_KEY}` }
                        });
                        if (!res.ok) throw new Error('Gagal membersihkan log lama.');
                        alert('✅ Log operasional > 6 bulan berhasil dibersihkan.');
                        await muatDataInboxLogCBL(true);
                        await refreshUnreadBadgeInboxCBL();
                    } catch (err) {
                        alert('Gagal: ' + err.message);
                    }
                }
                window.bersihkanLogLamaInboxCBL = bersihkanLogLamaInboxCBL;

                // ==========================================
                // FUNGSI PETA INTERAKTIF (LEAFLET)
                // ==========================================
                function initMapLeaflet() {
                    if (map !== null) {
                        map.invalidateSize();
                        return;
                    }

                    // Titik Awal Default: Lembang, Jawa Barat
                    let defaultLat = -6.8143;
                    let defaultLng = 107.6186;

                    map = L.map('mapContainer').setView([defaultLat, defaultLng], 12);

                    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
                        attribution: '© OpenStreetMap'
                    }).addTo(map);

                    marker = L.marker([defaultLat, defaultLng], { draggable: true }).addTo(map);
                    updateLatLngInput(defaultLat, defaultLng);

                    // Geser Pin Manual
                    marker.on('dragend', function (e) {
                        let pos = marker.getLatLng();
                        updateLatLngInput(pos.lat, pos.lng);
                        map.panTo(pos);
                    });

                    // Tap / Klik Peta -> Pin Langsung Pindah!
                    map.on('click', function (e) {
                        marker.setLatLng(e.latlng);
                        updateLatLngInput(e.latlng.lat, e.latlng.lng);
                    });

                    setTimeout(() => { map.invalidateSize(); }, 500);
                }

                function updateLatLngInput(lat, lng) {
                    document.getElementById('reg_lat').value = lat;
                    document.getElementById('reg_lng').value = lng;
                    document.getElementById('gps_status').innerText = `Terkunci: ${lat.toFixed(5)}, ${lng.toFixed(5)}`;
                    document.getElementById('gps_status').style.color = "#8AA624";
                }

                function cariLokasiMap() {
                    let query = document.getElementById('reg_search_map').value;
                    if (!query) return alert("Ketik nama daerah atau kecamatan dulu!");

                    document.getElementById('gps_status').innerText = "Mencari lokasi...";

                    fetch(`https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(query)}`)
                        .then(res => res.json())
                        .then(data => {
                            if (data && data.length > 0) {
                                let lat = parseFloat(data[0].lat);
                                let lng = parseFloat(data[0].lon);
                                map.setView([lat, lng], 14);
                                marker.setLatLng([lat, lng]);
                                updateLatLngInput(lat, lng);
                            } else {
                                alert("Daerah tidak ditemukan. Coba kata kunci yang lebih spesifik.");
                                document.getElementById('gps_status').innerText = "Lokasi tidak ditemukan.";
                            }
                        }).catch(e => alert("Gagal mencari peta. Cek koneksi internet."));
                }

                function getLocationGPS() {
                    let status = document.getElementById('gps_status');
                    if (!navigator.geolocation) { alert("Browser HP Anda tidak mendukung fitur GPS."); return; }

                    status.innerText = "Mencari satelit GPS HP Anda...";

                    navigator.geolocation.getCurrentPosition(
                        function (position) {
                            let lat = position.coords.latitude;
                            let lng = position.coords.longitude;

                            if (map) {
                                map.setView([lat, lng], 16);
                                marker.setLatLng([lat, lng]);
                            }
                            updateLatLngInput(lat, lng);
                        },
                        function (error) {
                            let errorMsg = "Gagal mendapatkan GPS.";
                            if (error.code === error.PERMISSION_DENIED) errorMsg = "Izin lokasi ditolak HP.";
                            status.innerText = `❌ ${errorMsg}`; status.style.color = "#c62828";
                        },
                        { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
                    );
                }

                // ==========================================
                // SUBMIT REGISTRASI (BEBAS NIK & AMAN)
                // ==========================================
                function kirimPendaftaran() {
                    let elKategori = document.getElementById('reg_kategori');
                    let valKategori = elKategori ? elKategori.value : "Umum";

                    let namaSistem = document.getElementById('reg_nama_sistem').value;
                    let namaLengkap = document.getElementById('reg_nama_lengkap').value.trim();
                    let wa = document.getElementById('reg_wa').value.trim();
                    let latRaw = String(document.getElementById('reg_lat')?.value || '').trim();
                    let lngRaw = String(document.getElementById('reg_lng')?.value || '').trim();

                    if (!namaLengkap || !wa) {
                        alert("Mohon lengkapi Nama Lengkap dan No WhatsApp Aktif!"); return;
                    }

                    let btn = document.getElementById('btn_submit_reg');
                    let ori = btn.innerHTML;
                    btn.innerHTML = `<span class="material-symbols-outlined icon-spin">sync</span> Mengamankan Data...`;
                    btn.disabled = true;

                    // 🚀 PAYLOAD UNTUK SUPABASE (Titik koordinat opsional: JANGAN kirim null agar tidak menimpa GPS sopir!)
                    let supaPayload = {
                        nama: namaSistem, // Kolom Kunci (Primary/Unique)
                        nama_lengkap: namaLengkap,
                        kategori: valKategori,
                        wa: wa,
                        sapi_perah: parseInt(document.getElementById('reg_perah').value) || 0,
                        sapi_non_perah: parseInt(document.getElementById('reg_nonperah').value) || 0,
                        kapasitas_kandang: parseInt(document.getElementById('reg_kandang_cap').value) || 0,
                        kapasitas_gudang: parseFloat(document.getElementById('reg_gudang_cap').value) || 0,
                        akses_jalan: document.getElementById('reg_akses').value
                    };
                    let parsedLat = parseFloat(latRaw);
                    let parsedLng = parseFloat(lngRaw);
                    if (Number.isFinite(parsedLat) && Number.isFinite(parsedLng) && parsedLat !== 0 && parsedLng !== 0) {
                        supaPayload.lat = parsedLat;
                        supaPayload.lng = parsedLng;
                    }

                    // 🚀 TEMBAK KE SUPABASE DENGAN FITUR UPSERT (Update/Insert)
                    fetch(`${SUPA_URL}/rest/v1/master_relasi?on_conflict=nama`, {
                        method: 'POST',
                        headers: {
                            'apikey': SUPA_ANON_KEY,
                            'Authorization': `Bearer ${SUPA_ANON_KEY}`,
                            'Content-Type': 'application/json',
                            'Prefer': 'resolution=merge-duplicates', // Jika nama sudah ada, lakukan UPDATE (Timpa)
                            'x-pin-karyawan': (typeof currentLoggedPin !== 'undefined' && currentLoggedPin) ? currentLoggedPin : '1234'
                        },
                        body: JSON.stringify(supaPayload)
                    })
                        .then(async (res) => {
                            btn.innerHTML = ori; btn.disabled = false;
                            if (res.ok || res.status === 201) {
                                alert("Registrasi Berhasil! Selamat datang di Portal CBL.");
                                localStorage.setItem('is_member_cbl_' + namaSistem, 'SAH');
                                bukaLayarPortalKonsumen(namaSistem);
                            } else {
                                const err = await res.json();
                                alert("Gagal menyimpan data: " + err.message);
                            }
                        })
                        .catch(e => {
                            btn.innerHTML = ori; btn.disabled = false;
                            alert("Error koneksi jaringan. Gagal mendaftar.");
                        });
                }


                window.isEStatementLoaded = false;
                window.isFetchingEStatement = false;

                function fetchPreviewEStatement(isPreload = false) {
                    return;
                }

                function toggleInputCetakES() {
                    let tipe = document.getElementById('es-cetak-tipe').value;
                    document.getElementById('es-cetak-input-tahun').style.display = tipe === 'tahun' ? 'block' : 'none';
                    document.getElementById('es-cetak-input-bulan').style.display = tipe === 'bulan' ? 'flex' : 'none';
                    document.getElementById('es-cetak-input-rentang').style.display = tipe === 'rentang' ? 'flex' : 'none';
                }


                function bukaModalCetakKP() {
                    let namaKonsumen = document.getElementById('kp-filter-konsumen')?.value?.trim();
                    if (!namaKonsumen) {
                        alert("Silakan pilih / ketik nama konsumen terlebih dahulu sebelum mencetak!");
                        return;
                    }
                    window.cetakSource = 'kartu_piutang';
                    document.getElementById('es-cetak-format-container').style.display = 'block';
                    let selFormat = document.getElementById('es-cetak-format');
                    if (selFormat) selFormat.value = 'simple';

                    let curPeriode = document.getElementById('kp-filter-periode')?.value;
                    if (curPeriode && curPeriode !== 'ALL') {
                        let selTipe = document.getElementById('es-cetak-tipe');
                        if (selTipe) selTipe.value = 'tahun';
                        toggleInputCetakES();
                        let selTahun = document.getElementById('es-cetak-tahun');
                        if (selTahun) selTahun.value = curPeriode;
                    }
                    document.getElementById('modal-pengaturan-cetak-es').classList.remove('hidden');
                }

                function terapkanPreviewEStatement() {
                    let formatCetak = document.getElementById('es-cetak-format').value;
                    if (window.isCustomerPortal) formatCetak = 'simple';

                    let tipe = document.getElementById('es-cetak-tipe').value;
                    let options = { tipe: tipe, format: formatCetak };
                    if (tipe === 'tahun') {
                        options.tahun = document.getElementById('es-cetak-tahun').value;
                    } else if (tipe === 'bulan') {
                        options.bulan = document.getElementById('es-cetak-bulan').value;
                        options.tahun = document.getElementById('es-cetak-bulan-tahun').value;
                    } else if (tipe === 'rentang') {
                        options.startDate = document.getElementById('es-cetak-start').value;
                        options.endDate = document.getElementById('es-cetak-end').value;
                        if (!options.startDate || !options.endDate) {
                            return alert("Harap lengkapi rentang tanggal mulai dan akhir!");
                        }
                        let diff = (new Date(options.endDate) - new Date(options.startDate)) / (1000 * 60 * 60 * 24);
                        if (diff < 0) return alert("Tanggal akhir tidak boleh lebih kecil dari tanggal awal.");
                    }

                    document.getElementById('modal-pengaturan-cetak-es').classList.add('hidden');

                    if (window.cetakSource === 'portal_kartu_piutang') {
                        if (tipe === 'tahun' && options.tahun) {
                            let selPeriode = document.getElementById('portal-kp-filter-periode');
                            if (selPeriode) {
                                if (![...selPeriode.options].some(o => o.value === options.tahun)) {
                                    let opt = document.createElement('option');
                                    opt.value = options.tahun;
                                    opt.textContent = `Tahun ${options.tahun}`;
                                    selPeriode.appendChild(opt);
                                }
                                selPeriode.value = options.tahun;
                                if (typeof onPeriodChangePortalKP === 'function') onPeriodChangePortalKP();
                            }
                        }
                        return;
                    }

                    if (window.cetakSource === 'kartu_piutang') {
                        if (tipe === 'tahun') {
                            let selPeriode = document.getElementById('kp-filter-periode');
                            if (selPeriode) {
                                if (![...selPeriode.options].some(o => o.value === options.tahun)) {
                                    let opt = document.createElement('option');
                                    opt.value = options.tahun;
                                    opt.textContent = `Tahun ${options.tahun}`;
                                    selPeriode.appendChild(opt);
                                }
                                selPeriode.value = options.tahun;
                            }
                        }
                        muatKartuPiutang();
                        return;
                    }

                    window.esCurrentPreviewOptions = options;
                    window.isEStatementLoaded = false;
                    fetchPreviewEStatement();
                }

                function eksekusiCetakEStatement() {
                    let formatCetak = document.getElementById('es-cetak-format').value;
                    if (window.isCustomerPortal) formatCetak = 'simple';

                    let tipe = document.getElementById('es-cetak-tipe').value;
                    let options = { tipe: tipe, format: formatCetak };
                    if (tipe === 'tahun') {
                        options.tahun = document.getElementById('es-cetak-tahun').value;
                    } else if (tipe === 'bulan') {
                        options.bulan = document.getElementById('es-cetak-bulan').value;
                        options.tahun = document.getElementById('es-cetak-bulan-tahun').value;
                    } else if (tipe === 'rentang') {
                        options.startDate = document.getElementById('es-cetak-start').value;
                        options.endDate = document.getElementById('es-cetak-end').value;
                        if (!options.startDate || !options.endDate) {
                            return alert("Harap lengkapi rentang tanggal mulai dan akhir!");
                        }
                        let diff = (new Date(options.endDate) - new Date(options.startDate)) / (1000 * 60 * 60 * 24);
                        if (diff < 0) return alert("Tanggal akhir tidak boleh lebih kecil dari tanggal awal.");
                    }

                    document.getElementById('modal-pengaturan-cetak-es').classList.add('hidden');
                    cetakEStatement(options);
                }


                function cetakEStatement(tahunPilihan) {
                    let isKP = (window.cetakSource === 'kartu_piutang' || window.cetakSource === 'portal_kartu_piutang');
                    let namaKonsumen = (window.isCustomerPortal || window.cetakSource === 'portal_kartu_piutang')
                        ? (document.getElementById('analytics_relasi')?.value?.trim() || document.getElementById('kp-filter-konsumen')?.value?.trim() || '')
                        : (isKP ? (document.getElementById('kp-filter-konsumen')?.value?.trim() || '') : (document.getElementById('analytics_relasi')?.value?.trim() || ''));
                    if (!namaKonsumen) return alert("Pilih nama konsumen/relasi terlebih dahulu!");

                    let btn = (window.cetakSource === 'portal_kartu_piutang')
                        ? (document.getElementById('btn-cetak-portal-kp') || document.getElementById('btn-cetak-kp'))
                        : (isKP ? (document.getElementById('btn-cetak-kp') || document.getElementById('btn-cetak-es')) : document.getElementById('btn-cetak-es'));
                    let originalText = btn ? btn.innerHTML : '';
                    if (btn) {
                        btn.innerHTML = '<span class="material-symbols-outlined icon-spin" style="font-size:14px;">sync</span> <span style="font-size:10px; font-weight:bold;">Merakit...</span>';
                        btn.style.pointerEvents = 'none';
                    }

                    fetchSupabaseAll(`${SUPA_URL}/rest/v1/view_mutasi_piutang_detail?relasi=eq.${encodeURIComponent(namaKonsumen)}&order=tanggal.asc`)
                        .then(resData => {
                            if (resData.error) {
                                alert('Gagal mengambil data: ' + resData.message);
                            } else {
                                let processedData = olahDataEStatement(resData, tahunPilihan);
                                if (tahunPilihan.format === 'simple') {
                                    prosesDanDownloadPDFSimple(processedData, namaKonsumen, tahunPilihan);
                                } else {
                                    prosesDanDownloadPDF(processedData, namaKonsumen, tahunPilihan);
                                }
                            }
                        })
                        .catch(err => {
                            console.error(err);
                            alert('Terjadi kesalahan koneksi saat merakit dokumen cetak.');
                        })
                        .finally(() => {
                            if (btn) {
                                btn.innerHTML = originalText;
                                btn.style.pointerEvents = 'auto';
                            }
                        });
                }

                function prosesDanDownloadPDF(data, namaKonsumen, printOptions) {
                    let nf = new Intl.NumberFormat('id-ID');
                    let namaBulan = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

                    let namaKTP = data.namaLengkap ? data.namaLengkap : namaKonsumen.toUpperCase();
                    document.getElementById('es-nama').innerText = namaKTP;

                    // Format Periode Laporan Dinamis
                    let labelPeriode = "";
                    let labelBoxSummary = "RINGKASAN TAHUN BERJALAN";
                    if (typeof printOptions === 'object') {
                        if (printOptions.tipe === 'tahun') {
                            labelPeriode = "Tahun " + printOptions.tahun;
                        } else if (printOptions.tipe === 'bulan') {
                            labelPeriode = namaBulan[parseInt(printOptions.bulan) - 1] + " " + printOptions.tahun;
                            labelBoxSummary = "RINGKASAN PERIODE";
                        } else if (printOptions.tipe === 'rentang') {
                            let dStart = new Date(printOptions.startDate);
                            let dEnd = new Date(printOptions.endDate);
                            let strStart = dStart.getDate() + " " + namaBulan[dStart.getMonth()].substring(0, 3) + " " + dStart.getFullYear();
                            let strEnd = dEnd.getDate() + " " + namaBulan[dEnd.getMonth()].substring(0, 3) + " " + dEnd.getFullYear();
                            labelPeriode = strStart + " - " + strEnd;
                            labelBoxSummary = "RINGKASAN PERIODE";
                        }
                    } else {
                        labelPeriode = "Tahun " + printOptions; // Fallback
                    }

                    // Update UI label "Tahun Periode" to "Periode Laporan" if not already done in HTML (I'll do it via JS here as well for safety)
                    let elHeaderPeriode = document.getElementById('es-tahun').previousElementSibling;
                    if (elHeaderPeriode && elHeaderPeriode.innerText.includes("Tahun")) elHeaderPeriode.innerText = "Periode Laporan";

                    document.getElementById('es-tahun').innerText = labelPeriode;

                    let elBoxSummary = document.querySelector('#doc-pdf-estatement h4'); // Usually the H4 inside the ringkasan box
                    if (elBoxSummary) elBoxSummary.innerText = labelBoxSummary;

                    document.getElementById('es-waktu').innerText = new Date().toLocaleString('id-ID');

                    let relData = globalRelasi.find(r => r.nama.toLowerCase() === namaKonsumen.toLowerCase());
                    document.getElementById('es-alamat').innerText = relData && relData.alamat ? relData.alamat : "-";

                    document.getElementById('es-saldo-awal').innerText = 'Rp ' + nf.format(data.saldoAwal);
                    document.getElementById('es-total-tagihan').innerText = 'Rp ' + nf.format(data.totalTagihan);
                    document.getElementById('es-total-bayar').innerText = 'Rp ' + nf.format(data.totalBayar);
                    document.getElementById('es-saldo-akhir').innerText = 'Rp ' + nf.format(data.saldoAkhir);

                    let tbody = document.getElementById('es-tbody');
                    tbody.innerHTML = '';

                    if (typeof printOptions !== 'object' || printOptions.tipe === 'tahun') {
                        tbody.innerHTML += `
            <tr class="avoid-break" style="background-color: #f1f5f9; font-weight: bold; page-break-inside: avoid !important;">
                <td style="text-align: center;">01/01</td>
                <td>SALDO AWAL TAHUN</td>
                <td style="text-align: right;">-</td>
                <td style="text-align: right;">-</td>
                <td style="text-align: right; font-size: 12px;">${nf.format(data.saldoAwal)}</td>
            </tr>`;
                    }

                    let currentMonth = -1;
                    let subTagihan = 0, subBayar = 0;

                    data.mutasi.forEach((m, index) => {
                        if (currentMonth !== -1 && m.bulan !== currentMonth) {
                            tbody.innerHTML += `
                <tr class="avoid-break" style="background-color: #e2e8f0; text-align: center; font-weight: bold; page-break-inside: avoid !important;">
                    <td colspan="5">
                        --- REKAPITULASI ${namaBulan[currentMonth].toUpperCase()} --- <br>
                        <span style="font-size: 10px; font-weight: normal;">
                        Total Tagihan Baru: Rp ${nf.format(subTagihan)} | Total Pembayaran: Rp ${nf.format(subBayar)} | Saldo Akhir: Rp ${nf.format(data.mutasi[index - 1].saldo)}
                        </span>
                    </td>
                </tr>`;
                            subTagihan = 0; subBayar = 0;
                        }

                        currentMonth = m.bulan;
                        let barisHtml = '';

                        if (m.jenis === 'DO') {
                            subTagihan += m.tagihan;
                            let ketPakan = `<b>Pengambilan Pakan:</b><br>`;

                            if (m.items && m.items.length > 0) {
                                m.items.forEach(it => {
                                    let hargaSatuanStr = it.harga > 0 ? nf.format(it.harga) : nf.format(m.tagihan / (it.qty || 1));
                                    ketPakan += `• ${it.pakan} (${it.qty} Kg x @${hargaSatuanStr})<br>`;
                                });
                            }
                            let ketOngkir = m.ongkir > 0 ? `<br>+ Ongkir Pengiriman: Rp ${nf.format(m.ongkir)}` : '';

                            // SULAP JATUH TEMPO (PDF)
                            let hariIni = new Date(); hariIni.setHours(0, 0, 0, 0);
                            let dTrx = new Date(m.tglObj); dTrx.setHours(0, 0, 0, 0);
                            let jtDate = new Date(dTrx); jtDate.setDate(jtDate.getDate() + 15);
                            let selisihHari = Math.ceil((jtDate.getTime() - hariIni.getTime()) / (1000 * 60 * 60 * 24));

                            let txtJT = "";
                            if (selisihHari < 0) {
                                txtJT = `Telat ${Math.abs(selisihHari)} Hr`;
                            } else if (selisihHari === 0) {
                                txtJT = `Tempo Hari Ini`;
                            } else {
                                txtJT = `H-${selisihHari}`;
                            }

                            // SULAP STEMPEL (PDF)
                            let statusHtml = "";
                            let sisaTagihan = m.totalTagihanNota - m.terbayarNota;
                            if (sisaTagihan <= 0) {
                                statusHtml = `<div style="margin-top:4px; font-size:9px; color:#2e7d32; font-weight:bold;">[ LUNAS ]</div>`;
                            } else if (m.terbayarNota > 0) {
                                statusHtml = `<div style="margin-top:4px; font-size:9px; color:#e65100; font-weight:bold; line-height:1.2;">
                                        [ TER-DP ]<br>
                                        <span style="font-weight:normal; color:#555;">Telah dibayar: Rp ${nf.format(m.terbayarNota)}</span><br>
                                        <b style="color:#c62828;">Sisa Tunggakan: Rp ${nf.format(sisaTagihan)}</b>
                                      </div>`;
                            } else {
                                statusHtml = `<div style="margin-top:4px; font-size:9px; color:#c62828; font-weight:bold; line-height:1.2;">
                                        [ BELUM DIBAYAR ]<br>
                                        Sisa Tunggakan: Rp ${nf.format(sisaTagihan)}
                                      </div>`;
                            }

                            barisHtml = `
                <tr class="avoid-break" style="vertical-align: top; page-break-inside: avoid !important;">
                    <td style="text-align: center; padding: 6px;">${m.tglStr.substring(0, 5)}</td>
                    <td style="line-height: 1.4; padding: 6px;">${ketPakan} ${ketOngkir} ${statusHtml}</td>
                    <td style="text-align: right; color: #b91c1c; padding: 6px;">${nf.format(m.tagihan)}</td>
                    <td style="text-align: right; padding: 6px;">-</td>
                    <td style="text-align: right; font-weight: bold; padding: 6px;">${nf.format(m.saldo)}</td>
                </tr>`;
                        } else if (m.jenis === 'BAYAR') {
                            subBayar += m.bayar;
                            let ketHtml = `<b style="color:#15803d; font-size:11px;">Pembayaran (${m.metode || "Cash"})</b><br>`;

                            if (m.detailPotongan && m.detailPotongan.length > 0) {
                                ketHtml += `<span style="font-size:9px; color:#555; line-height:1.4;"><i>Memotong:</i><br>`;
                                m.detailPotongan.forEach(pot => {
                                    let sisaHtml = pot.sisaAkhir <= 0 ? `<b style="color:#8AA624;">Rp 0 (LUNAS)</b>` : `<b style="color:#c62828;">Rp ${nf.format(pot.sisaAkhir)}</b>`;
                                    ketHtml += `<span style="display:inline-block; margin-top:2px;">• Nota tgl ${pot.tglNota} : (Rp ${nf.format(pot.hutangSblm)}) - (Masuk Rp ${nf.format(pot.jumlah)}) = Sisa ${sisaHtml}</span><br>`;
                                });
                                ketHtml += `</span>`;
                            }
                            if (m.sisaDeposit > 0) {
                                ketHtml += `<span style="font-size:9px; color:#8AA624; font-weight:bold;">• Deposit/Sisa Uang: Rp ${nf.format(m.sisaDeposit)}</span>`;
                            }
                            if ((!m.detailPotongan || m.detailPotongan.length === 0) && (!m.sisaDeposit || m.sisaDeposit <= 0)) {
                                ketHtml += `<span style="font-size:9px; color:#888;"><i>Belum memotong nota manapun.</i></span>`;
                            }

                            barisHtml = `
                <tr class="avoid-break" style="background-color: #f8fafc; vertical-align: top; page-break-inside: avoid !important;">
                    <td style="text-align: center; padding: 6px;">${m.tglStr.substring(0, 5)}</td>
                    <td style="padding: 6px;">${ketHtml}</td>
                    <td style="text-align: right; padding: 6px;">-</td>
                    <td style="text-align: right; color: #15803d; font-weight: bold; padding: 6px;">${nf.format(m.bayar)}</td>
                    <td style="text-align: right; font-weight: bold; padding: 6px;">${nf.format(m.saldo)}</td>
                </tr>`;
                        }
                        tbody.innerHTML += barisHtml;
                    });

                    if (currentMonth !== -1 && data.mutasi.length > 0) {
                        tbody.innerHTML += `
            <tr class="avoid-break" style="background-color: #e2e8f0; text-align: center; font-weight: bold; page-break-inside: avoid !important;">
                <td colspan="5">
                    --- REKAPITULASI ${namaBulan[currentMonth].toUpperCase()} --- <br>
                    <span style="font-size: 10px; font-weight: normal;">
                    Total Tagihan Baru: Rp ${nf.format(subTagihan)} | Total Pembayaran: Rp ${nf.format(subBayar)} | Saldo Akhir: Rp ${nf.format(data.mutasi[data.mutasi.length - 1].saldo)}
                    </span>
                </td>
            </tr>`;
                    }

                    let element = document.getElementById('estatement-content');
                    let container = document.getElementById('estatement-container');

                    let oriHtmlWidth = document.documentElement.style.width;
                    let oriBodyWidth = document.body.style.width;
                    let oriOverflow = document.body.style.overflow;
                    document.documentElement.style.width = '794px';
                    document.body.style.width = '794px';
                    document.body.style.overflow = 'visible';

                    container.style.cssText = "display:block; position:absolute; top:0; left:0; width:794px !important; min-width:794px !important; z-index:999997; background:#fff;";
                    element.style.cssText = "width:794px !important; padding:30px 40px !important; box-sizing:border-box; background:#fff; margin:0 auto;";

                    let tirai = document.createElement('div');
                    tirai.id = 'tirai-pdf-es';
                    tirai.style.cssText = 'position:fixed; top:0; left:0; width:100vw; height:100vh; background:rgba(255,255,255,1); z-index:999999; display:flex; flex-direction:column; align-items:center; justify-content:center;';
                    tirai.innerHTML = `<span class="material-symbols-outlined icon-spin" style="font-size:40px; color:#8AA624; margin-bottom:10px;">sync</span><strong style="color:#1a5c40; font-size:16px;">Mengekstrak PDF...</strong><span style="font-size:12px; color:#888;">Menyesuaikan ukuran kertas.</span>`;
                    document.body.appendChild(tirai);

                    // 🔥 PERUBAHAN: Scale 1 agar browser HP tidak pingsan saat render 1 tahun penuh!
                    let opt = {
                        margin: [0.4, 0, 0.6, 0],
                        filename: 'E-Statement_' + namaKonsumen.replace(/\s+/g, '_') + '_' + (typeof printOptions === 'object' ? (printOptions.tipe === 'tahun' ? printOptions.tahun : (printOptions.tipe === 'bulan' ? printOptions.bulan + '_' + printOptions.tahun : 'Custom')) : printOptions) + '.pdf',
                        image: { type: 'jpeg', quality: 0.98 },
                        html2canvas: { scale: 1, useCORS: true, width: 794, windowWidth: 794, scrollY: 0, scrollX: 0 },
                        pagebreak: { mode: 'css', avoid: ['tr', 'td', '.avoid-break'] },
                        jsPDF: { unit: 'in', format: 'a4', orientation: 'portrait' }
                    };

                    setTimeout(() => {
                        html2pdf().set(opt).from(element).toPdf().get('pdf').then(function (pdf) {
                            let totalPages = pdf.internal.getNumberOfPages();
                            for (let i = 1; i <= totalPages; i++) {
                                pdf.setPage(i); pdf.setFontSize(9); pdf.setTextColor(120);
                                pdf.text('E-Statement Konsumen Pakan Ternak CBL', 0.5, pdf.internal.pageSize.getHeight() - 0.4);
                                pdf.text('Halaman ' + i + ' dari ' + totalPages, pdf.internal.pageSize.getWidth() - 1.3, pdf.internal.pageSize.getHeight() - 0.4);
                            }
                        }).save().then(() => {
                            document.documentElement.style.width = oriHtmlWidth;
                            document.body.style.width = oriBodyWidth;
                            document.body.style.overflow = oriOverflow;
                            container.style.cssText = "display:none;";
                            element.style.cssText = "padding: 0px 20px 10px 20px; font-family: 'Helvetica', 'Arial', sans-serif; color: #333; background: #fff; width: 100%; box-sizing: border-box;";
                            if (document.getElementById('tirai-pdf-es')) document.getElementById('tirai-pdf-es').remove();
                        }).catch(e => {
                            document.documentElement.style.width = oriHtmlWidth;
                            document.body.style.width = oriBodyWidth;
                            document.body.style.overflow = oriOverflow;
                            container.style.cssText = "display:none;";
                            if (document.getElementById('tirai-pdf-es')) document.getElementById('tirai-pdf-es').remove();
                        });
                    }, 800);
                }
                // ============================================
                // LOGIKA CETAK KARTU PIUTANG (SIMPLE)
                // ============================================
                function prosesDanDownloadPDFSimple(data, namaKonsumen, printOptions) {
                    let nf = new Intl.NumberFormat('id-ID');
                    let namaBulan = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Ags', 'Sep', 'Okt', 'Nov', 'Des'];

                    let namaKTP = data.namaLengkap ? data.namaLengkap : namaKonsumen.toUpperCase();

                    let labelPeriode = "";
                    if (typeof printOptions === 'object') {
                        if (printOptions.tipe === 'tahun') {
                            labelPeriode = "Tahun " + printOptions.tahun;
                        } else if (printOptions.tipe === 'bulan') {
                            labelPeriode = namaBulan[parseInt(printOptions.bulan) - 1] + " " + printOptions.tahun;
                        } else if (printOptions.tipe === 'rentang') {
                            let dStart = new Date(printOptions.startDate);
                            let dEnd = new Date(printOptions.endDate);
                            let strStart = dStart.getDate() + "/" + (dStart.getMonth() + 1).toString().padStart(2, '0') + "/" + dStart.getFullYear();
                            let strEnd = dEnd.getDate() + "/" + (dEnd.getMonth() + 1).toString().padStart(2, '0') + "/" + dEnd.getFullYear();
                            labelPeriode = strStart + " - " + strEnd;
                        } else if (printOptions.tipe === 'semua') {
                            labelPeriode = "KESELURUHAN";
                        }
                    } else {
                        labelPeriode = "Tahun " + printOptions;
                    }

                    let rowsHTML = "";
                    let currentSaldo = data.saldoAwal || 0;
                    let subTagihan = 0;
                    let subBayar = 0;

                    rowsHTML += `
            <tr style="border-bottom: 1px solid #ccc; background-color: #f8fafc; font-weight: bold; page-break-inside: avoid !important;">
                <td style="padding: 6px; text-align: center;">-</td>
                <td style="padding: 6px;">
                    <span style="color:#1e3a8a;">SALDO AWAL ${labelPeriode.toUpperCase()}</span><br>
                    <span style="font-size:9px; color:#666; font-weight:normal; display:block; margin-top:2px; line-height:1.3;">
                        • Akumulasi Tagihan Bawaan: Rp ${nf.format(data.totalTagihan || 0)}<br>
                        • Total Pembayaran Bawaan: Rp ${nf.format(data.totalBayar || 0)}
                    </span>
                </td>
                <td style="padding: 6px; text-align: right;">-</td>
                <td style="padding: 6px; text-align: right;">-</td>
                <td style="padding: 6px; text-align: right; font-weight: bold; color: #b91c1c;">${nf.format(data.saldoAwal || 0)}</td>
            </tr>`;

                    data.arrNota.forEach(nota => {
                        let tglParts = nota.tgl.split('-');
                        let tglStr = tglParts.length === 3 ? `${tglParts[2]}/${tglParts[1]}/${tglParts[0]}` : nota.tgl;

                        nota.items.forEach(item => {
                            // Cek apakah item masuk rentang yang dipilih. (Karena arrNota tidak difilter otomatis oleh prosesRow)
                            // Wait, arrNota is generated BEFORE filtering! So it contains ALL history!
                            // We need to filter it here based on printOptions!
                            let isWithin = false;
                            let tglObj = new Date(item.tgl);
                            let opt = printOptions;
                            if (opt.tipe === 'tahun') {
                                if (tglObj.getFullYear() === parseInt(opt.tahun)) isWithin = true;
                            } else if (opt.tipe === 'bulan') {
                                if (tglObj.getFullYear() === parseInt(opt.tahun) && tglObj.getMonth() + 1 === parseInt(opt.bulan)) isWithin = true;
                            } else if (opt.tipe === 'rentang') {
                                let d1 = new Date(opt.startDate); d1.setHours(0, 0, 0, 0);
                                let d2 = new Date(opt.endDate); d2.setHours(23, 59, 59, 999);
                                if (tglObj >= d1 && tglObj <= d2) isWithin = true;
                            } else if (opt.tipe === 'semua') {
                                isWithin = true;
                            }

                            if (isWithin) {
                                currentSaldo += item.nominal;
                                subTagihan += item.nominal;

                                let ketHtml = `<b>${item.pakan}</b> <span style="font-size:10px;">(${item.qty} ${item.satuan} x @${nf.format(item.qty > 0 ? (item.nominal / item.qty) : item.nominal)})</span>`;

                                rowsHTML += `
                        <tr style="border-bottom:1px solid #ddd; page-break-inside: avoid !important; vertical-align: top;">
                            <td style="padding:6px; text-align:center;">${tglStr}</td>
                            <td style="padding:6px; line-height:1.4;">${ketHtml}</td>
                            <td style="padding:6px; text-align:right; font-weight:bold;">${nf.format(item.nominal)}</td>
                            <td style="padding:6px; text-align:right;">-</td>
                            <td style="padding:6px; text-align:right; font-weight:bold;">${nf.format(currentSaldo)}</td>
                        </tr>`;
                            } else {
                                // Just accumulate balance if before period
                                // Actually, if it's before period, data.saldoAwal ALREADY includes this!
                                // So we MUST NOT accumulate currentSaldo for items before period, otherwise it double counts!
                                // Wait! data.saldoAwal is calculated by prosesRow.
                                // So currentSaldo should start at data.saldoAwal, and we ONLY add items that are isWithin!
                                // This logic is perfectly sound.
                            }
                        });

                        // attach payments
                        let attachedPayments = data.bayarArr.filter(p => {
                            if (!p.detailPotongan || p.detailPotongan.length === 0) return false;
                            let lastPot = p.detailPotongan[p.detailPotongan.length - 1];
                            return lastPot.tglNota === tglStr;
                        });

                        attachedPayments.forEach(p => {
                            let pTglObj = new Date(p.tgl);
                            let isWithin = false;
                            let opt = printOptions;
                            if (opt.tipe === 'tahun') {
                                if (pTglObj.getFullYear() === parseInt(opt.tahun)) isWithin = true;
                            } else if (opt.tipe === 'bulan') {
                                if (pTglObj.getFullYear() === parseInt(opt.tahun) && pTglObj.getMonth() + 1 === parseInt(opt.bulan)) isWithin = true;
                            } else if (opt.tipe === 'rentang') {
                                let d1 = new Date(opt.startDate); d1.setHours(0, 0, 0, 0);
                                let d2 = new Date(opt.endDate); d2.setHours(23, 59, 59, 999);
                                if (pTglObj >= d1 && pTglObj <= d2) isWithin = true;
                            } else if (opt.tipe === 'semua') {
                                isWithin = true;
                            }

                            if (isWithin) {
                                currentSaldo -= p.nominal;
                                subBayar += p.nominal;
                                let tglPParts = p.tgl.split('-');
                                let tglPStr = tglPParts.length === 3 ? `${tglPParts[2]}/${tglPParts[1]}/${tglPParts[0]}` : p.tgl;

                                let ketHtml = `<b>Pembayaran (${p.metode || 'Transfer'})</b>`;

                                rowsHTML += `
                        <tr style="border-bottom:1px solid #ddd; background-color:#f8fafc; page-break-inside: avoid !important; vertical-align: top;">
                            <td style="padding:6px; text-align:center;">${tglPStr}</td>
                            <td style="padding:6px; line-height:1.4;">${ketHtml}</td>
                            <td style="padding:6px; text-align:right;">-</td>
                            <td style="padding:6px; text-align:right; font-weight:bold;">${nf.format(p.nominal)}</td>
                            <td style="padding:6px; text-align:right; font-weight:bold;">${nf.format(currentSaldo)}</td>
                        </tr>`;
                            }
                        });
                    });

                    // CREATE TEMPORARY CONTAINER
                    let oriHtmlWidth = document.documentElement.style.width;
                    let oriBodyWidth = document.body.style.width;
                    let oriOverflow = document.body.style.overflow;
                    document.documentElement.style.width = '794px';
                    document.body.style.width = '794px';
                    document.body.style.overflow = 'visible';

                    let wrapper = document.createElement('div');
                    wrapper.style.cssText = "display:block; position:absolute; top:0; left:0; width:794px !important; min-width:794px !important; z-index:999997; background:#fff;";

                    let container = document.createElement('div');
                    container.style.cssText = "padding:20px; box-sizing:border-box; font-family:sans-serif; color:#000; width:100%;";

                    let dNow = new Date();
                    let waktuCetak = dNow.getDate() + "/" + (dNow.getMonth() + 1) + "/" + dNow.getFullYear() + ", " + dNow.getHours() + "." + (dNow.getMinutes() < 10 ? '0' : '') + dNow.getMinutes() + "." + (dNow.getSeconds() < 10 ? '0' : '') + dNow.getSeconds();
                    let alamatStr = (typeof dataPiutangLokal !== 'undefined' && dataPiutangLokal[namaKonsumen] && dataPiutangLokal[namaKonsumen].alamat) ? dataPiutangLokal[namaKonsumen].alamat : "-";
                    let ringkasanJudul = "RINGKASAN " + labelPeriode.toUpperCase();

                    let labelFile = "";
                    let optP = printOptions;
                    if (typeof optP === 'object') {
                        if (optP.tipe === 'tahun') {
                            labelFile = optP.tahun;
                        } else if (optP.tipe === 'bulan') {
                            labelFile = namaBulan[parseInt(optP.bulan) - 1] + "_" + optP.tahun;
                        } else if (optP.tipe === 'rentang') {
                            let d1 = new Date(optP.startDate);
                            let d2 = new Date(optP.endDate);
                            labelFile = d1.getDate() + "-" + d2.getDate() + "_" + namaBulan[d1.getMonth()] + "_" + optP.tahun;
                        } else if (optP.tipe === 'semua') {
                            labelFile = "SemuaRiwayat";
                        }
                    } else {
                        labelFile = optP;
                    }

                    container.innerHTML = `
            <div style="text-align: center; border-bottom: 2px solid #1e3a8a; padding-bottom: 8px; margin-bottom: 15px;">
                <h2 style="margin: 0; font-size: 22px; color: #1e3a8a;">PT CITA BENGGALA LESTARI (CBL)</h2>
                <p style="margin: 5px 0 0; font-size: 12px; font-weight: bold; color: #555;">Cikahuripan RT.04/RW.10,
                    Kec. Lembang, Kabupaten Bandung Barat, Kabupaten Bandung, Jawa Barat 40391</p>
            </div>

            <div style="text-align: center; margin-bottom: 15px;">
                <h3 style="margin: 0; font-size: 16px; letter-spacing: 1px; text-decoration: underline;">E-STATEMENT
                    MUTASI TAGIHAN</h3>
            </div>

            <table style="width: 100%; font-size: 11px; margin-bottom: 15px; border: none;">
                <tr style="border: none;">
                    <td style="width: 15%; border: none; padding: 2px;"><b>Nama Konsumen</b></td>
                    <td style="width: 2%; border: none; padding: 2px;">:</td>
                    <td style="width: 45%; border: none; padding: 2px;"><b>${namaKTP}</b></td>
                    <td style="width: 15%; border: none; padding: 2px;"><b>Periode Tagihan</b></td>
                    <td style="width: 2%; border: none; padding: 2px;">:</td>
                    <td style="width: 21%; border: none; padding: 2px;"><b>${labelPeriode}</b></td>
                </tr>
                <tr style="border: none;">
                    <td style="vertical-align: top; border: none; padding: 2px;"><b>Alamat</b></td>
                    <td style="vertical-align: top; border: none; padding: 2px;">:</td>
                    <td style="vertical-align: top; border: none; padding: 2px;">${alamatStr}</td>
                    <td style="vertical-align: top; border: none; padding: 2px;"><b>Waktu Cetak</b></td>
                    <td style="vertical-align: top; border: none; padding: 2px;">:</td>
                    <td style="vertical-align: top; border: none; padding: 2px;">${waktuCetak}</td>
                </tr>
            </table>

            <div style="background-color: #e2e8f0; text-align: center; font-weight: bold; padding: 8px; font-size: 11px; margin-bottom: 10px;">
                --- ${ringkasanJudul} --- <br>
                <span style="font-size: 10px; font-weight: normal;">
                Saldo Awal: Rp ${nf.format(data.saldoAwal || 0)} | Total Penambahan: Rp ${nf.format(subTagihan)} | Total Pembayaran: Rp ${nf.format(subBayar)} | Saldo Akhir: <b style="color: #b91c1c;">Rp ${nf.format(data.saldoAkhir)}</b>
                </span>
            </div>

            <table id="table-estatement" style="width:100%; border-collapse:collapse; font-size:11px;">
                    <thead>
                        <tr style="background-color:#1e3a8a; color:#fff;">
                            <th style="padding:6px; text-align:center !important; border:1px solid #ddd; width:10%;">Tanggal</th>
                            <th style="padding:6px; text-align:center !important; border:1px solid #ddd; width:42%;">Keterangan Transaksi</th>
                            <th style="padding:6px; text-align:center !important; border:1px solid #ddd; width:16%;">Tagihan (+)</th>
                            <th style="padding:6px; text-align:center !important; border:1px solid #ddd; width:16%;">Pembayaran (-)</th>
                            <th style="padding:6px; text-align:center !important; border:1px solid #ddd; width:16%;">Saldo</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${rowsHTML}
                    </tbody>
                </table>
            `;

                    wrapper.appendChild(container);
                    document.body.appendChild(wrapper);

                    let tirai = document.createElement('div');
                    tirai.id = 'tirai-pdf-es';
                    tirai.style.cssText = 'position:fixed; top:0; left:0; width:100vw; height:100vh; background:rgba(255,255,255,1); z-index:999999; display:flex; flex-direction:column; align-items:center; justify-content:center;';
                    tirai.innerHTML = `<span class="material-symbols-outlined icon-spin" style="font-size:40px; color:#8AA624; margin-bottom:10px;">sync</span><strong style="color:#1a5c40; font-size:16px;">Mengekstrak PDF...</strong><span style="font-size:12px; color:#888;">Menyiapkan Kartu Piutang.</span>`;
                    document.body.appendChild(tirai);

                    let opt = {
                        margin: [0.4, 0, 0.6, 0],
                        filename: 'E-Statement_' + namaKonsumen.replace(/\s+/g, '_') + '_' + labelFile + '.pdf',
                        image: { type: 'jpeg', quality: 0.98 },
                        html2canvas: { scale: 1, useCORS: true, width: 794, windowWidth: 794, scrollY: 0, scrollX: 0 },
                        pagebreak: { mode: 'css', avoid: ['tr', 'td', '.avoid-break'] },
                        jsPDF: { unit: 'in', format: 'a4', orientation: 'portrait' }
                    };

                    setTimeout(() => {
                        html2pdf().set(opt).from(container).toPdf().get('pdf').then(function (pdf) {
                            let totalPages = pdf.internal.getNumberOfPages();
                            for (let i = 1; i <= totalPages; i++) {
                                pdf.setPage(i); pdf.setFontSize(9); pdf.setTextColor(120);
                                pdf.text('E-Statement Konsumen Pakan Ternak CBL', 0.5, pdf.internal.pageSize.getHeight() - 0.4);
                                pdf.text('Halaman ' + i + ' dari ' + totalPages, pdf.internal.pageSize.getWidth() - 1.3, pdf.internal.pageSize.getHeight() - 0.4);
                            }
                        }).save().then(() => {
                            wrapper.remove();
                            if (document.getElementById('tirai-pdf-es')) document.getElementById('tirai-pdf-es').remove();
                            document.documentElement.style.width = oriHtmlWidth;
                            document.body.style.width = oriBodyWidth;
                            document.body.style.overflow = oriOverflow;
                        }).catch(e => {
                            container.remove();
                            if (document.getElementById('tirai-pdf-es')) document.getElementById('tirai-pdf-es').remove();
                            document.documentElement.style.width = oriHtmlWidth;
                            document.body.style.width = oriBodyWidth;
                            document.body.style.overflow = oriOverflow;
                        });
                    }, 800);
                }

