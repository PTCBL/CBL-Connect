/**
 * CBL CONNECT — AI SMART RECEIPT ASSISTANT & ALIAS MATCHER
 * - Membaca bukti transfer via Supabase Edge Function (scan-bukti-transfer / Gemini Flash Vision)
 * - 3 Lampu Validasi Keamanan (Status Transaksi, Rekening Tujuan PT Cita Benggala Lestari, Anti-Duplikat)
 * - 4 Lapis Pencocokan Relasi (Alias Rekening -> Nominal Persis Piutang -> Kemiripan Nama/Berita -> Manual)
 * - Kamus Alias Rekening belajar otomatis (dengan pengaman agen BRILink)
 */

(function () {
    const REKENING_RESMI_LABEL = {
        BCA: 'BCA 1374444550',
        BNI: 'BNI 1328167257'
    };

    window._cfAiMeta = null;
    window._cfAliasCache = null;
    window._cfAliasLoadedAt = 0;

    function normAliasName(str) {
        return String(str || '')
            .toUpperCase()
            .replace(/[^A-Z0-9\s]/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();
    }

    function escapeHtmlAI(str) {
        return String(str || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function formatIdrAI(num) {
        return 'Rp ' + new Intl.NumberFormat('id-ID').format(Number(num) || 0);
    }

    function getSupaHeadersAI() {
        return {
            'apikey': SUPA_ANON_KEY,
            'Authorization': `Bearer ${SUPA_ANON_KEY}`,
            'Content-Type': 'application/json'
        };
    }

    // =========================================================================
    // 1. KAMUS ALIAS REKENING (SUPABASE: relasi_alias_rekening)
    // =========================================================================
    async function loadAliasRekeningCache(force = false) {
        const now = Date.now();
        if (!force && Array.isArray(window._cfAliasCache) && (now - window._cfAliasLoadedAt) < 120000) {
            return window._cfAliasCache;
        }
        try {
            const res = await fetch(`${SUPA_URL}/rest/v1/relasi_alias_rekening?select=*&order=dipakai_count.desc`, {
                headers: getSupaHeadersAI()
            });
            if (!res.ok) return window._cfAliasCache || [];
            const rows = await res.json();
            window._cfAliasCache = Array.isArray(rows) ? rows : [];
            window._cfAliasLoadedAt = now;
            return window._cfAliasCache;
        } catch (e) {
            return window._cfAliasCache || [];
        }
    }

    async function simpanAliasRekeningSetelahCF(relasiNama, forceWithoutCheckbox = false) {
        try {
            const meta = window._cfAiMeta;
            const chk = document.getElementById('chk-cf-ai-simpan-alias');
            if (!meta || !meta.nama_pengirim || !relasiNama) return false;
            if (!forceWithoutCheckbox && (!chk || !chk.checked)) return false;

            const normName = normAliasName(meta.nama_pengirim);
            if (!normName || normName.length < 3) return false;

            // Cek apakah sudah ada agar dipakai_count bisa bertambah
            const existing = (window._cfAliasCache || []).find(a => a.nama_rekening_norm === normName);
            const payload = {
                nama_rekening_norm: normName,
                nama_rekening_asli: meta.nama_pengirim,
                bank_pengirim: meta.bank_pengirim || null,
                relasi_nama: relasiNama,
                dipakai_count: existing ? (Number(existing.dipakai_count || 1) + 1) : 1,
                updated_by: (typeof activeUser !== 'undefined' && activeUser) ? activeUser : 'Admin',
                updated_at: new Date().toISOString()
            };

            const res = await fetch(`${SUPA_URL}/rest/v1/relasi_alias_rekening?on_conflict=nama_rekening_norm`, {
                method: 'POST',
                headers: {
                    ...getSupaHeadersAI(),
                    'Prefer': 'resolution=merge-duplicates,return=minimal'
                },
                body: JSON.stringify(payload)
            });

            if (res.ok) {
                await loadAliasRekeningCache(true);
                return true;
            }
            return false;
        } catch (e) {
            console.warn('[AI Bukti] Gagal menyimpan alias rekening:', e);
            return false;
        }
    }
    window.simpanAliasRekeningSetelahCF = simpanAliasRekeningSetelahCF;

    window.simpanAliasRekeningSekarang = async function () {
        const rel = document.getElementById('cf_relasi')?.value?.trim() || '';
        if (!rel) {
            alert('Pilih dulu nama Relasi di form bawah sebelum menyimpan alias rekening!');
            document.getElementById('cf_relasi')?.focus();
            return;
        }
        const btn = document.getElementById('btn-cf-ai-simpan-alias-now');
        if (btn) { btn.disabled = true; btn.innerText = 'Menyimpan...'; }
        const ok = await simpanAliasRekeningSetelahCF(rel, true);
        if (btn) {
            btn.disabled = false;
            btn.innerText = ok ? '✓ Tersimpan' : 'Gagal Simpan';
            if (ok) {
                btn.style.background = '#dcfce7';
                btn.style.color = '#166534';
                btn.style.borderColor = '#86efac';
            }
        }
    };

    // Kompres khusus untuk kirim cepat ke AI Vision (tetap tajam untuk teks, payload 60-70% lebih kecil)
    function siapkanGambarRinganUntukAI(dataUrl) {
        return new Promise((resolve) => {
            try {
                const img = new Image();
                img.onload = function () {
                    const MAX_W = 720;
                    let w = img.width;
                    let h = img.height;
                    if (w > MAX_W) { h = Math.round(h * (MAX_W / w)); w = MAX_W; }
                    const c = document.createElement('canvas');
                    c.width = Math.max(1, w);
                    c.height = Math.max(1, h);
                    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
                    resolve(c.toDataURL('image/jpeg', 0.68));
                };
                img.onerror = () => resolve(dataUrl);
                img.src = dataUrl;
            } catch (e) {
                resolve(dataUrl);
            }
        });
    }

    // =========================================================================
    // 2. CEK ANTI-DUPLIKAT KE TABEL CASHFLOW
    // =========================================================================
    async function cekDuplikatCashflowAI(dataAi, relasiTerpilih) {
        const hasil = { isDuplicate: false, reason: '', matches: [] };
        try {
            // Prioritas 1: Cek Nomor Referensi (jika kolom no_referensi sudah ada di DB)
            if (dataAi.no_referensi && dataAi.no_referensi.length >= 5) {
                const refEnc = encodeURIComponent(dataAi.no_referensi);
                const resRef = await fetch(
                    `${SUPA_URL}/rest/v1/cashflow?no_referensi=eq.${refEnc}&select=id,tanggal,relasi,nominal,keterangan&limit=3`,
                    { headers: getSupaHeadersAI() }
                );
                if (resRef.ok) {
                    const rows = await resRef.json();
                    if (Array.isArray(rows) && rows.length > 0) {
                        hasil.isDuplicate = true;
                        hasil.matches = rows;
                        hasil.reason = `No. Referensi "${dataAi.no_referensi}" sudah pernah dicatat (${rows[0].tanggal} · ${rows[0].relasi} · ${formatIdrAI(rows[0].nominal)})`;
                        return hasil;
                    }
                }
            }

            // Prioritas 2: Cek kombinasi Tanggal + Nominal (Masuk) — tetap jalan meski kolom no_referensi belum dimigrasi
            if (dataAi.tanggal && dataAi.nominal > 0) {
                const resComb = await fetch(
                    `${SUPA_URL}/rest/v1/cashflow?tanggal=eq.${encodeURIComponent(dataAi.tanggal)}&nominal=eq.${dataAi.nominal}&jenis=eq.Masuk&select=id,tanggal,relasi,nominal,keterangan&limit=5`,
                    { headers: getSupaHeadersAI() }
                );
                if (resComb.ok) {
                    const rows = await resComb.json();
                    if (Array.isArray(rows) && rows.length > 0) {
                        // Jika no_referensi ada di teks keterangan lama, pasti duplikat
                        const exactRefInKet = dataAi.no_referensi
                            ? rows.find(r => String(r.keterangan || '').includes(dataAi.no_referensi))
                            : null;
                        if (exactRefInKet) {
                            hasil.isDuplicate = true;
                            hasil.matches = [exactRefInKet];
                            hasil.reason = `No. Referensi "${dataAi.no_referensi}" ditemukan di transaksi ${exactRefInKet.tanggal} (${exactRefInKet.relasi})`;
                            return hasil;
                        }
                        // Jika relasi sama atau nominal besar unik di tanggal yang sama
                        const sameRel = relasiTerpilih
                            ? rows.find(r => String(r.relasi || '').toLowerCase() === relasiTerpilih.toLowerCase())
                            : null;
                        const hit = sameRel || rows[0];
                        hasil.isDuplicate = true;
                        hasil.matches = [hit];
                        hasil.reason = `Sudah ada uang masuk ${formatIdrAI(hit.nominal)} pada ${hit.tanggal} untuk ${hit.relasi}. Pastikan bukan bukti yang sama!`;
                        return hasil;
                    }
                }
            }
        } catch (e) {
            console.warn('[AI Bukti] Gagal cek duplikat:', e);
        }
        return hasil;
    }

    // =========================================================================
    // 3. 4-LAPIS PENCOCOKAN RELASI (ANTI SALAH POTONG PIUTANG)
    // =========================================================================
    function getDaftarNamaRelasiAktif() {
        const set = new Set();
        if (typeof dataPiutangLokal !== 'undefined' && dataPiutangLokal) {
            Object.keys(dataPiutangLokal).forEach(k => { if (k) set.add(k); });
        }
        if (typeof globalRelasi !== 'undefined' && Array.isArray(globalRelasi)) {
            globalRelasi.forEach(r => { if (r && r.nama) set.add(r.nama); });
        }
        return Array.from(set);
    }

    async function cocokkanRelasi4Lapis(dataAi) {
        const result = {
            autoRelasi: null,      // Hijau: pasti cocok dari kamus alias
            autoSource: '',
            suggestions: []        // Kuning: saran 1-tap (nominal persis / kemiripan nama)
        };

        const namaPengirimNorm = normAliasName(dataAi.nama_pengirim);
        const aliases = await loadAliasRekeningCache(false);

        // LAPIS 1: Kamus Alias Rekening (Pasti / Hijau)
        if (namaPengirimNorm && !dataAi.is_brilink) {
            const hitAlias = aliases.find(a => a.nama_rekening_norm === namaPengirimNorm);
            if (hitAlias && hitAlias.relasi_nama) {
                result.autoRelasi = hitAlias.relasi_nama;
                result.autoSource = `Alias Rekening: ${hitAlias.nama_rekening_asli}`;
                return result;
            }
        }

        const addedSugg = new Set();
        const pushSugg = (nama, reason, priority) => {
            if (!nama || addedSugg.has(nama.toLowerCase())) return;
            addedSugg.add(nama.toLowerCase());
            result.suggestions.push({ nama, reason, priority });
        };

        // LAPIS 2A: Pencocokan Nominal Persis vs Draft Invoice Aktif (termasuk nominal SETELAH DISKON!)
        const nom = Number(dataAi.nominal) || 0;
        if (nom > 0) {
            try {
                const draftPool = [];
                const localDrafts = JSON.parse(localStorage.getItem('cbl_invoice_drafts_v1') || '{}');
                Object.values(localDrafts).forEach(dr => { if (dr && dr.noInv) draftPool.push(dr); });
                if (navigator.onLine) {
                    const resDr = await fetch(`${SUPA_URL}/rest/v1/app_inbox_logs?kategori=eq.DRAFT_INV&select=relasi,meta&order=created_at.desc&limit=40`, {
                        headers: getSupaHeadersAI()
                    }).catch(() => null);
                    if (resDr && resDr.ok) {
                        const rowsDr = await resDr.json().catch(() => []);
                        (Array.isArray(rowsDr) ? rowsDr : []).forEach(r => { if (r?.meta?.noInv) draftPool.push(r.meta); });
                    }
                }
                draftPool.forEach(dr => {
                    const grand = Math.round(Number(dr.grandTotalNum) || 0);
                    const sub = Math.round(Number(dr.subtotalNum) || 0);
                    const namaDr = dr.namaKonsumen || dr.namaRelasi || dr.relasi || '';
                    if (!namaDr) return;
                    if (grand > 0 && grand === nom) {
                        const ketDisk = Number(dr.diskonNum) > 0 ? ' (setelah diskon)' : '';
                        pushSugg(namaDr, `Persis Draft Invoice ${dr.noInv}${ketDisk}`, 0);
                    } else if (sub > 0 && sub === nom) {
                        pushSugg(namaDr, `Persis Subtotal Draft Invoice ${dr.noInv}`, 1);
                    }
                });
            } catch (eDr) { }
        }

        // LAPIS 2B: Pencocokan Nominal Persis vs Piutang Aktif / Nota Belum Lunas
        if (nom > 0 && typeof dataPiutangLokal !== 'undefined' && dataPiutangLokal) {
            Object.entries(dataPiutangLokal).forEach(([namaKey, d]) => {
                if (!d) return;
                if (Math.round(d.total_sisa || 0) === nom) {
                    pushSugg(namaKey, `Nominal persis = Total Piutang`, 1);
                    return;
                }
                if (Math.round(d.total_telat || 0) === nom) {
                    pushSugg(namaKey, `Nominal persis = Tagihan Jatuh Tempo`, 1);
                    return;
                }
                if (d.dates && typeof d.dates === 'object') {
                    const matchedDate = Object.values(d.dates).find(
                        dt => dt && !dt.isLokal && Math.round(dt.sisaNyata || 0) === nom
                    );
                    if (matchedDate) {
                        pushSugg(namaKey, `Nominal persis = Nota Tgl ${matchedDate.tgl}`, 2);
                    }
                }
            });
        }

        // LAPIS 3: Kemiripan Nama Pengirim & Berita Transfer terhadap Daftar Relasi
        const searchBlob = normAliasName(`${dataAi.nama_pengirim || ''} ${dataAi.berita_transfer || ''}`);
        const stopWords = new Set(['BPK', 'BAPAK', 'IBU', 'PAK', 'BU', 'KANG', 'HAJI', 'HJ', 'PT', 'CV', 'UD', 'TB', 'TOKO', 'TRANSFER', 'PAKAN', 'BAYAR', 'LUNAS', 'DP', 'CICIL', 'BRILINK', 'AGEN', 'BANK']);
        const tokens = searchBlob.split(' ').filter(t => t.length >= 3 && !stopWords.has(t));

        if (tokens.length > 0) {
            const allRelasi = getDaftarNamaRelasiAktif();
            allRelasi.forEach(rel => {
                const relNorm = normAliasName(rel);
                const relTokens = relNorm.split(' ').filter(t => t.length >= 3 && !stopWords.has(t));
                const matched = tokens.filter(tk => relTokens.some(rt => rt === tk || rt.includes(tk) || tk.includes(rt)));
                if (matched.length > 0) {
                    pushSugg(rel, `Cocok nama/berita: "${matched.slice(0, 2).join(' ')}"`, 3);
                }
            });
        }

        result.suggestions.sort((a, b) => a.priority - b.priority);
        result.suggestions = result.suggestions.slice(0, 4);
        return result;
    }

    // =========================================================================
    // 4. SUSUN KETERANGAN RAPI UNTUK JURNAL
    // =========================================================================
    function bangunKeteranganJurnalAI(dataAi) {
        const parts = [];
        const bankTujuan = dataAi.bank_tujuan || '';
        const noTujuan = dataAi.no_rekening_tujuan || '';

        if (bankTujuan && noTujuan) {
            parts.push(`Transfer ke ${bankTujuan} ${noTujuan}`);
        } else if (bankTujuan) {
            parts.push(`Transfer ke ${bankTujuan}`);
        } else {
            parts.push('Transfer Bank');
        }

        if (dataAi.is_brilink) {
            parts.push(dataAi.nama_pengirim ? `Via BRILink (${dataAi.nama_pengirim})` : 'Via BRILink');
        } else if (dataAi.bank_pengirim && dataAi.nama_pengirim) {
            parts.push(`Dari ${dataAi.bank_pengirim} a.n. ${dataAi.nama_pengirim}`);
        } else if (dataAi.nama_pengirim) {
            parts.push(`a.n. ${dataAi.nama_pengirim}`);
        } else if (dataAi.bank_pengirim) {
            parts.push(`Dari ${dataAi.bank_pengirim}`);
        }

        if (dataAi.no_referensi) {
            parts.push(`Ref: ${dataAi.no_referensi}`);
        }

        return parts.join(' | ');
    }

    // =========================================================================
    // 5. RENDER PANEL HASIL AI & 3 LAMPU VALIDASI KEAMANAN
    // =========================================================================
    function getAiPanelEl() {
        return document.getElementById('cf_ai_panel');
    }

    function resetAiPanelCF() {
        window._cfAiMeta = null;
        const panel = getAiPanelEl();
        if (panel) {
            panel.innerHTML = '';
            panel.classList.add('hidden');
        }
        const elBank = document.getElementById('cf_bank_tujuan');
        const elRef = document.getElementById('cf_no_referensi');
        if (elBank) elBank.value = '';
        if (elRef) elRef.value = '';
    }
    window.resetAiPanelCF = resetAiPanelCF;

    function syncTransferDetailVisibilityCF() {
        const row = document.getElementById('cf_transfer_detail_row');
        if (!row) return;
        const metEl = document.querySelector('input[name="cf_metode"]:checked');
        const isTf = metEl && metEl.value === 'Transfer';
        row.classList.toggle('hidden', !isTf);
    }
    window.syncTransferDetailVisibilityCF = syncTransferDetailVisibilityCF;

    document.addEventListener('DOMContentLoaded', () => {
        document.querySelectorAll('input[name="cf_metode"]').forEach(r => {
            r.addEventListener('change', syncTransferDetailVisibilityCF);
        });
        const elRel = document.getElementById('cf_relasi');
        if (elRel) {
            elRel.addEventListener('change', () => updatePreviewNotaAiPanel());
            elRel.addEventListener('input', () => updatePreviewNotaAiPanel());
        }
        syncTransferDetailVisibilityCF();
    });

    function buildPreviewNotaHtmlUntukRelasi(namaRelasi, nominalBayar) {
        if (!namaRelasi || typeof dataPiutangLokal === 'undefined' || !dataPiutangLokal) return '';
        const keyMatch = Object.keys(dataPiutangLokal).find(k => k.toLowerCase() === namaRelasi.toLowerCase())
            || Object.keys(dataPiutangLokal).find(k => k.split('-')[0].trim().toLowerCase() === namaRelasi.toLowerCase());
        const d = keyMatch ? dataPiutangLokal[keyMatch] : null;
        if (!d) return '';

        const sisaTotal = Math.round(d.total_sisa || 0);
        const nom = Math.round(Number(nominalBayar) || 0);
        const notaAktif = Object.values(d.dates || {})
            .filter(dt => dt && !dt.isLokal && Math.round(dt.sisaNyata || 0) > 0)
            .slice(0, 4);

        let statusAlokasi = '';
        if (sisaTotal <= 0) {
            statusAlokasi = `<span style="color:#0369a1; font-weight:700;">Masuk sebagai Deposit (${formatIdrAI(nom)})</span>`;
        } else if (nom === sisaTotal) {
            statusAlokasi = `<span style="color:#15803d; font-weight:700;">Lunas 100% semua piutang aktif!</span>`;
        } else if (nom > sisaTotal) {
            statusAlokasi = `<span style="color:#0369a1; font-weight:700;">Lunas semua piutang + sisa ${formatIdrAI(nom - sisaTotal)} jadi Deposit</span>`;
        } else if (nom > 0) {
            statusAlokasi = `<span style="color:#b45309; font-weight:700;">Cicilan / parsial (Sisa piutang setelah bayar: ${formatIdrAI(sisaTotal - nom)})</span>`;
        }

        const notaListHtml = notaAktif.length > 0
            ? `<div style="margin-top:4px; display:flex; flex-wrap:wrap; gap:4px;">${notaAktif.map(n => {
                const isExact = Math.round(n.sisaNyata || 0) === nom;
                return `<span style="background:${isExact ? '#dcfce7' : '#ffffff'}; color:${isExact ? '#166534' : '#475569'}; border:1px solid ${isExact ? '#86efac' : '#cbd5e1'}; border-radius:6px; padding:2px 6px; font-size:10px; font-weight:${isExact ? '800' : '600'};">Nota ${escapeHtmlAI(n.tgl)}: ${formatIdrAI(n.sisaNyata)}${isExact ? ' ✓ Pas' : ''}</span>`;
            }).join('')}</div>`
            : '';

        return `
            <div style="margin-top:8px; padding:7px 9px; background:#eff6ff; border:1px solid #bfdbfe; border-radius:8px; font-size:11px; color:#1e3a8a;">
                <div><b>📋 Preview Kartu Piutang (${escapeHtmlAI(keyMatch)}):</b> Total Piutang ${formatIdrAI(sisaTotal)}</div>
                ${statusAlokasi ? `<div style="font-size:10.5px; margin-top:2px;">→ ${statusAlokasi}</div>` : ''}
                ${notaListHtml}
            </div>
        `;
    }

    function updatePreviewNotaAiPanel() {
        const box = document.getElementById('cf_ai_nota_preview');
        if (!box) return;
        const rel = document.getElementById('cf_relasi')?.value?.trim() || '';
        const nom = parseInt(String(document.getElementById('cf_nominal')?.value || '').replace(/[^0-9]/g, ''), 10) || (window._cfAiMeta?.raw?.nominal || 0);
        box.innerHTML = buildPreviewNotaHtmlUntukRelasi(rel, nom);
    }

    function renderAiLoadingPanel() {
        const panel = getAiPanelEl();
        if (!panel) return;
        panel.classList.remove('hidden');
        panel.innerHTML = `
            <div style="background:#f0fdf4; border:1.5px solid #86efac; border-radius:10px; padding:12px; margin-bottom:12px; display:flex; align-items:center; gap:10px;">
                <span class="material-symbols-outlined icon-spin" style="color:#15803d; font-size:22px;">sync</span>
                <div>
                    <div style="font-size:12px; font-weight:800; color:#166534;">AI Vision sedang membaca bukti transfer...</div>
                    <div style="font-size:11px; color:#4b5563;">Mengecek nominal, tanggal, rekening tujuan PT Cita Benggala Lestari, referensi & duplikat.</div>
                </div>
            </div>
        `;
    }

    window.pilihSaranRelasiAI = function (namaRelasi) {
        const elRel = document.getElementById('cf_relasi');
        if (elRel) {
            elRel.value = namaRelasi;
            elRel.dispatchEvent(new Event('input', { bubbles: true }));
            elRel.dispatchEvent(new Event('change', { bubbles: true }));
        }
        // Highlight tombol saran yang dipilih
        document.querySelectorAll('.btn-ai-saran-relasi').forEach(btn => {
            const isSel = btn.getAttribute('data-relasi') === namaRelasi;
            btn.style.background = isSel ? '#15803d' : '#fffbeb';
            btn.style.color = isSel ? '#ffffff' : '#92400e';
            btn.style.borderColor = isSel ? '#15803d' : '#fcd34d';
        });
    };

    function renderAiResultPanel(dataAi, matchRes, dupRes, isMasuk) {
        const panel = getAiPanelEl();
        if (!panel) return;
        panel.classList.remove('hidden');

        // Lampu 1: Status Transaksi
        const statusOk = dataAi.status_transaksi === 'BERHASIL';
        const badgeStatus = statusOk
            ? `<span style="background:#dcfce7; color:#166534; padding:3px 8px; border-radius:99px; font-size:10px; font-weight:800;">🟢 Status: BERHASIL</span>`
            : `<span style="background:#fee2e2; color:#991b1b; padding:3px 8px; border-radius:99px; font-size:10px; font-weight:800;">🔴 Status: ${escapeHtmlAI(dataAi.status_transaksi)}</span>`;

        // Lampu 2: Rekening Tujuan (khusus Uang Masuk)
        let badgeTujuan = '';
        let tujuanWarnHtml = '';
        if (isMasuk) {
            const vt = dataAi.validasi_tujuan || {};
            if (vt.valid) {
                badgeTujuan = `<span style="background:#dcfce7; color:#166534; padding:3px 8px; border-radius:99px; font-size:10px; font-weight:800;">🟢 Tujuan: ${escapeHtmlAI(vt.matched_account || 'PT CBL')}</span>`;
            } else {
                badgeTujuan = `<span style="background:#fee2e2; color:#991b1b; padding:3px 8px; border-radius:99px; font-size:10px; font-weight:800;">🔴 Tujuan Tidak Cocok</span>`;
                tujuanWarnHtml = `<div style="margin-top:6px; padding:7px 9px; background:#fef2f2; border:1px solid #fecaca; border-radius:8px; font-size:11px; color:#991b1b; font-weight:600;">⚠️ ${escapeHtmlAI(vt.reason || 'Pastikan tujuan transfer ke BCA 1374444550 atau BNI 1328167257 a.n. Cita Benggala Lestari PT.')}</div>`;
            }
        }

        // Lampu 3: Anti-Duplikat
        const badgeDup = dupRes.isDuplicate
            ? `<span style="background:#fee2e2; color:#991b1b; padding:3px 8px; border-radius:99px; font-size:10px; font-weight:800;">🔴 DUPLIKAT TERDETEKSI</span>`
            : `<span style="background:#dcfce7; color:#166534; padding:3px 8px; border-radius:99px; font-size:10px; font-weight:800;">🟢 Belum Pernah Dicatat</span>`;

        const dupWarnHtml = dupRes.isDuplicate
            ? `<div style="margin-top:6px; padding:7px 9px; background:#fef2f2; border:1.5px solid #ef4444; border-radius:8px; font-size:11px; color:#991b1b; font-weight:700;">🚨 PERINGATAN DUPLIKAT: ${escapeHtmlAI(dupRes.reason)}</div>`
            : '';

        // Info Relasi (Hijau / Kuning / Kosong)
        let relasiBoxHtml = '';
        if (isMasuk) {
            if (matchRes.autoRelasi) {
                relasiBoxHtml = `
                    <div style="margin-top:8px; padding:7px 9px; background:#f0fdf4; border:1px solid #86efac; border-radius:8px; font-size:11px; color:#166534;">
                        🟢 <b>Relasi otomatis terisi: ${escapeHtmlAI(matchRes.autoRelasi)}</b>
                        <div style="font-size:10px; color:#4b5563; margin-top:2px;">Cocok via ${escapeHtmlAI(matchRes.autoSource)}</div>
                    </div>`;
            } else if (matchRes.suggestions.length > 0) {
                const btns = matchRes.suggestions.map(s => `
                    <button type="button" class="btn-ai-saran-relasi" data-relasi="${escapeHtmlAI(s.nama)}"
                        onclick="pilihSaranRelasiAI('${escapeHtmlAI(s.nama).replace(/'/g, "\\'")}')"
                        style="background:#fffbeb; color:#92400e; border:1.5px solid #fcd34d; border-radius:8px; padding:6px 9px; font-size:11px; font-weight:700; cursor:pointer; text-align:left; font-family:'Poppins',sans-serif;">
                        <div>${escapeHtmlAI(s.nama)}</div>
                        <div style="font-size:9.5px; font-weight:500; opacity:0.85;">${escapeHtmlAI(s.reason)}</div>
                    </button>`).join('');
                relasiBoxHtml = `
                    <div style="margin-top:8px; padding:8px 9px; background:#fffbeb; border:1px solid #fde68a; border-radius:8px;">
                        <div style="font-size:11px; font-weight:700; color:#92400e; margin-bottom:6px;">🟡 Saran Relasi (Tap 1x untuk memilih):</div>
                        <div style="display:flex; flex-wrap:wrap; gap:6px;">${btns}</div>
                    </div>`;
            } else {
                relasiBoxHtml = `
                    <div style="margin-top:8px; padding:7px 9px; background:#f8fafc; border:1px solid #cbd5e1; border-radius:8px; font-size:11px; color:#475569;">
                        ⚪ Pengirim <b>${escapeHtmlAI(dataAi.nama_pengirim || 'tidak terbaca')}</b> belum ada di kamus alias. Silakan pilih <b>Relasi</b> di bawah.
                    </div>`;
            }
        }

        // Checkbox Simpan Alias Rekening (dengan pengaman BRILink)
        let aliasCheckHtml = '';
        if (isMasuk && dataAi.nama_pengirim) {
            const checkedAttr = dataAi.is_brilink ? '' : 'checked';
            const brilinkNote = dataAi.is_brilink
                ? `<div style="font-size:10px; color:#b45309; margin-top:2px;">⚠️ Terdeteksi struk agen BRILink — sengaja tidak dicentang agar tidak terkunci ke 1 peternak.</div>`
                : `<div style="font-size:10px; color:#64748b; margin-top:2px;">Transaksi berikutnya dari rekening ini otomatis mengisi Relasi yang kamu pilih.</div>`;
            aliasCheckHtml = `
                <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; margin-top:8px; padding:7px 9px; background:#ffffff; border:1px solid #e2e8f0; border-radius:8px;">
                    <label style="display:flex; align-items:flex-start; gap:7px; cursor:pointer; flex:1;">
                        <input type="checkbox" id="chk-cf-ai-simpan-alias" ${checkedAttr} style="margin-top:2px; width:15px; height:15px; accent-color:#15803d;">
                        <div style="font-size:11px; color:#1e293b; line-height:1.35;">
                            <b>Ingat rekening "${escapeHtmlAI(dataAi.nama_pengirim)}"</b> untuk Relasi terpilih
                            ${brilinkNote}
                        </div>
                    </label>
                    <button type="button" id="btn-cf-ai-simpan-alias-now" onclick="simpanAliasRekeningSekarang()"
                        style="background:#f8fafc; color:#1e293b; border:1px solid #cbd5e1; border-radius:7px; padding:5px 8px; font-size:10px; font-weight:700; cursor:pointer; white-space:nowrap; font-family:'Poppins',sans-serif;">
                        Simpan Alias
                    </button>
                </div>`;
        }

        // Ringkasan ekstraksi
        const adminNote = dataAi.biaya_admin > 0 ? ` · Biaya admin bank ${formatIdrAI(dataAi.biaya_admin)} (diabaikan)` : '';
        const aiNoteHtml = dataAi.catatan_ai
            ? `<div style="margin-top:5px; font-size:10.5px; color:#b45309;">📝 Catatan AI: ${escapeHtmlAI(dataAi.catatan_ai)}</div>`
            : '';

        const hasRedFlag = (!statusOk) || (isMasuk && !(dataAi.validasi_tujuan && dataAi.validasi_tujuan.valid)) || dupRes.isDuplicate;
        const borderColor = hasRedFlag ? '#ef4444' : '#22c55e';
        const headerBg = hasRedFlag ? '#fef2f2' : '#f0fdf4';
        const headerTitleColor = hasRedFlag ? '#991b1b' : '#166534';

        const elRelNow = document.getElementById('cf_relasi')?.value?.trim() || matchRes.autoRelasi || '';
        const notaPreviewHtml = isMasuk ? buildPreviewNotaHtmlUntukRelasi(elRelNow, dataAi.nominal) : '';

        const speedBadge = dataAi._clientElapsedSec
            ? `<span style="font-size:9.5px; font-weight:600; color:#64748b; margin-left:4px;">(${escapeHtmlAI(dataAi._clientElapsedSec)} dtk)</span>`
            : '';

        panel.innerHTML = `
            <div style="background:#ffffff; border:1.5px solid ${borderColor}; border-radius:12px; overflow:hidden; margin-bottom:12px; box-shadow:0 2px 8px rgba(0,0,0,0.05);">
                <div style="background:${headerBg}; padding:8px 11px; display:flex; align-items:center; justify-content:space-between; border-bottom:1px solid rgba(0,0,0,0.06);">
                    <div style="font-size:11.5px; font-weight:800; color:${headerTitleColor}; display:flex; align-items:center; gap:5px;">
                        <span class="material-symbols-outlined" style="font-size:16px;">auto_awesome</span>
                        Hasil Scan AI Bukti Transfer ${speedBadge}
                    </div>
                    <button type="button" onclick="resetAiPanelCF()" style="background:transparent; border:none; color:#64748b; font-size:11px; cursor:pointer; padding:2px 4px;">Tutup</button>
                </div>
                <div style="padding:10px 11px;">
                    <div style="display:flex; flex-wrap:wrap; gap:5px;">
                        ${badgeStatus}
                        ${badgeTujuan}
                        ${badgeDup}
                    </div>
                    <div style="margin-top:8px; font-size:11px; color:#334155; background:#f8fafc; padding:7px 9px; border-radius:8px; line-height:1.5;">
                        <div><b>Nominal:</b> <span style="color:#15803d; font-weight:800;">${formatIdrAI(dataAi.nominal)}</span>${escapeHtmlAI(adminNote)}</div>
                        <div><b>Tgl Struk:</b> ${escapeHtmlAI(dataAi.tanggal || '-')}${dataAi.jam ? ' · ' + escapeHtmlAI(dataAi.jam) : ''} &nbsp;|&nbsp; <b>Ref:</b> ${escapeHtmlAI(dataAi.no_referensi || '-')}</div>
                        <div><b>Pengirim:</b> ${escapeHtmlAI(dataAi.nama_pengirim || '-')}${dataAi.bank_pengirim ? ' (' + escapeHtmlAI(dataAi.bank_pengirim) + ')' : ''}</div>
                    </div>
                    ${tujuanWarnHtml}
                    ${dupWarnHtml}
                    ${relasiBoxHtml}
                    <div id="cf_ai_nota_preview">${notaPreviewHtml}</div>
                    ${aliasCheckHtml}
                    ${aiNoteHtml}
                </div>
            </div>
        `;
    }

    // =========================================================================
    // 6. FUNGSI UTAMA: SCAN BUKTI TRANSFER AI
    // =========================================================================
    async function scanBuktiTransferAI(imageDataUrl) {
        if (!imageDataUrl) return;

        const fromAiBar = Boolean(window._cfTriggerFromAiBar);
        window._cfTriggerFromAiBar = false;

        const jenisEl = document.querySelector('input[name="cf_jenis"]:checked');
        const isMasuk = !jenisEl || jenisEl.value === 'Masuk';
        const metodeEl = document.querySelector('input[name="cf_metode"]:checked');
        const isCashManual = metodeEl && metodeEl.value === 'Cash';

        // Jika user sengaja memilih CASH lalu upload foto kuitansi lewat Lampiran biasa (bukan tombol Scan Bukti Transfer AI),
        // jangan jalankan AI Transfer agar tidak memaksa metode jadi TRANSFER atau memunculkan warning rekening bank.
        if (isMasuk && isCashManual && !fromAiBar) {
            resetAiPanelCF();
            return;
        }

        renderAiLoadingPanel();

        const tStartClient = performance.now();
        try {
            const lightImg = await siapkanGambarRinganUntukAI(imageDataUrl);
            // Jika user langsung ke menu Cashflow (belum pernah buka Piutang), tarik data piutang di background agar preview nota & saran nominal selalu akurat
            if (isMasuk && (typeof dataPiutangLokal === 'undefined' || Object.keys(dataPiutangLokal || {}).length === 0) && typeof tarikDataPiutang === 'function') {
                Promise.resolve(tarikDataPiutang()).then(() => updatePreviewNotaAiPanel()).catch(() => {});
            }
            // Preload cache alias paralel sambil nunggu AI Vision
            const [res] = await Promise.all([
                fetch(`${SUPA_URL}/functions/v1/scan-bukti-transfer`, {
                    method: 'POST',
                    headers: getSupaHeadersAI(),
                    body: JSON.stringify({
                        imageBase64: lightImg,
                        mimeType: 'image/jpeg'
                    })
                }),
                isMasuk ? loadAliasRekeningCache(false) : Promise.resolve()
            ]);

            const json = await res.json().catch(() => null);
            if (!res.ok || !json || !json.ok || !json.data) {
                throw new Error((json && json.error) ? json.error : `HTTP ${res.status}`);
            }

            const dataAi = json.data;

            // 1. Isi Metode = Transfer (jika Uang Masuk)
            if (isMasuk) {
                const metTf = document.getElementById('met_tf');
                if (metTf) {
                    metTf.checked = true;
                    syncTransferDetailVisibilityCF();
                }
            }

            // 2. Isi Tanggal Transaksi dari struk
            const elTgl = document.getElementById('cf_tanggal');
            if (elTgl && dataAi.tanggal) {
                elTgl.value = dataAi.tanggal;
                elTgl.dispatchEvent(new Event('change', { bubbles: true }));
            }

            // 3. Isi Nominal bersih
            const elNom = document.getElementById('cf_nominal');
            if (elNom && dataAi.nominal > 0) {
                elNom.value = String(dataAi.nominal);
                if (typeof formatRupiah === 'function') formatRupiah(elNom);
                elNom.dispatchEvent(new Event('input', { bubbles: true }));
            }

            // 4. Isi Keterangan rapi untuk jurnal (dengan bank tujuan & referensi)
            const elKet = document.getElementById('cf_deskripsi');
            if (elKet) {
                elKet.value = bangunKeteranganJurnalAI(dataAi);
            }

            // 5 & 6. Jalankan 4 Lapis Pencocokan Relasi + Cek Anti-Duplikat secara PARALEL (lebih cepat!)
            const elRel = document.getElementById('cf_relasi');
            const relAwal = elRel ? elRel.value.trim() : '';
            const [matchRes, dupRes] = isMasuk
                ? await Promise.all([
                    cocokkanRelasi4Lapis(dataAi),
                    cekDuplikatCashflowAI(dataAi, relAwal)
                ])
                : [{ autoRelasi: null, autoSource: '', suggestions: [] }, { isDuplicate: false, reason: '', matches: [] }];

            if (isMasuk && matchRes.autoRelasi && elRel) {
                elRel.value = matchRes.autoRelasi;
                elRel.dispatchEvent(new Event('input', { bubbles: true }));
                elRel.dispatchEvent(new Event('change', { bubbles: true }));
            }

            dataAi._clientElapsedSec = ((performance.now() - tStartClient) / 1000).toFixed(1);

            // Simpan metadata untuk saat kirimCashflow()
            const bankTujuanLabel = dataAi.validasi_tujuan?.matched_account
                || (dataAi.bank_tujuan && REKENING_RESMI_LABEL[dataAi.bank_tujuan] ? REKENING_RESMI_LABEL[dataAi.bank_tujuan] : dataAi.bank_tujuan)
                || null;

            // Isi juga input form Bank Tujuan & No. Referensi agar terlihat & bisa diedit manual
            const elBankTujuan = document.getElementById('cf_bank_tujuan');
            if (elBankTujuan && bankTujuanLabel) {
                const matchOpt = Array.from(elBankTujuan.options).find(o => o.value === bankTujuanLabel);
                elBankTujuan.value = matchOpt ? bankTujuanLabel : 'Lainnya';
            }
            const elNoRef = document.getElementById('cf_no_referensi');
            if (elNoRef && dataAi.no_referensi) {
                elNoRef.value = dataAi.no_referensi;
            }

            window._cfAiMeta = {
                no_referensi: dataAi.no_referensi || null,
                bank_tujuan: bankTujuanLabel,
                nama_pengirim: dataAi.nama_pengirim || null,
                bank_pengirim: dataAi.bank_pengirim || null,
                is_brilink: Boolean(dataAi.is_brilink),
                duplicateFound: dupRes.isDuplicate,
                duplicateReason: dupRes.reason || '',
                validasiTujuanOk: isMasuk ? Boolean(dataAi.validasi_tujuan?.valid) : true,
                statusTransaksi: dataAi.status_transaksi,
                raw: dataAi
            };

            // 7. Tampilkan Panel Hasil & 3 Lampu Keamanan
            renderAiResultPanel(dataAi, matchRes, dupRes, isMasuk);

        } catch (err) {
            console.warn('[AI Bukti] Edge Function gagal/belum aktif, fallback ke OCR lokal:', err);
            const panel = getAiPanelEl();
            if (panel) {
                panel.classList.remove('hidden');
                panel.innerHTML = `
                    <div style="background:#fffbeb; border:1px solid #fcd34d; border-radius:10px; padding:9px 11px; margin-bottom:12px; font-size:11px; color:#92400e;">
                        ⚠️ <b>AI Vision belum merespon</b> (${escapeHtmlAI(err.message)}). Mencoba baca nominal lewat mode cadangan...
                    </div>
                `;
            }
            if (typeof window.ekstrakNominalDariStrukLegacy === 'function') {
                window.ekstrakNominalDariStrukLegacy(imageDataUrl);
            }
        }
    }

    window.scanBuktiTransferAI = scanBuktiTransferAI;
})();
