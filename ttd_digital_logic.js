// ============================================================================
// MODUL TTD DIGITAL KUITANSI INSENTIF & UPAH PANGGUL (PT CBL)
// - Canvas TTD Halus (Tinta Biru Pulpen #1d3b8b, Background 100% Transparan)
// - Upload Foto TTD Kertas Putih -> Auto-Transparan Biru Pulpen
// - Master TTD Admin (A. Wildan) Sinkron Cloud & Bisa Diperbarui Kapan Saja
// - TTD Kru / Pak Agus via Link Kuitansi (Verifikasi PIN) atau Langsung dari Dompet
// - Integrasi Timeline Grouping (Pengajuan -> Pencairan -> TTD -> Selesai)
// ============================================================================

(function () {
    const TTD_PEN_COLOR = '#1d3b8b'; // Biru pulpen realistis (tajam di print warna & hitam-putih)
    const MASTER_TTD_LS_KEY = 'cbl_master_ttd_admin_v1';
    const MASTER_TTD_INBOX_KAT = 'MASTER_TTD';
    const MASTER_TTD_RELASI_KEY = 'admin_master_ttd';

    function formatWaktuTtdIndoCBL(isoStr) {
        if (!isoStr) return '-';
        try {
            let d = new Date(isoStr);
            if (isNaN(d.getTime())) return String(isoStr).slice(0, 16);
            return d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' }) +
                ' ' + d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) + ' WIB';
        } catch (e) {
            return String(isoStr).slice(0, 16);
        }
    }
    window.formatWaktuTtdIndoCBL = formatWaktuTtdIndoCBL;

    // ------------------------------------------------------------------------
    // 1. SIGNATURE PAD CANVAS (SMOOTH BEZIER, HIGH-DPI, TOUCH + MOUSE + PEN)
    // ------------------------------------------------------------------------
    function initCblSignaturePad(canvas, opts = {}) {
        if (!canvas) return null;
        const penColor = opts.penColor || TTD_PEN_COLOR;
        const ctx = canvas.getContext('2d');
        const ratio = Math.min(Math.max(window.devicePixelRatio || 1, 1), 2.5);

        function resizeCanvas(preserve = false) {
            let prevUrl = (preserve && !hasDrawn) ? null : (preserve ? canvas.toDataURL('image/png') : null);
            let rect = canvas.getBoundingClientRect();
            let cssW = Math.max(260, Math.round(rect.width || canvas.clientWidth || 320));
            let cssH = Math.max(130, Math.round(rect.height || canvas.clientHeight || 160));
            canvas.width = Math.round(cssW * ratio);
            canvas.height = Math.round(cssH * ratio);
            ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            ctx.strokeStyle = penColor;
            if (prevUrl) {
                let img = new Image();
                img.onload = () => ctx.drawImage(img, 0, 0, cssW, cssH);
                img.src = prevUrl;
            }
        }

        let isDrawing = false;
        let hasDrawn = false;
        let lastPt = null;
        let lastMid = null;
        let lastWidth = 2.4;

        canvas.style.touchAction = 'none';
        resizeCanvas(false);

        function getPoint(e) {
            let rect = canvas.getBoundingClientRect();
            let clientX = e.clientX;
            let clientY = e.clientY;
            if (e.touches && e.touches.length > 0) {
                clientX = e.touches[0].clientX;
                clientY = e.touches[0].clientY;
            }
            return {
                x: clientX - rect.left,
                y: clientY - rect.top,
                t: Date.now()
            };
        }

        function startDraw(e) {
            if (e.cancelable) e.preventDefault();
            isDrawing = true;
            let pt = getPoint(e);
            lastPt = pt;
            lastMid = pt;
            lastWidth = 2.5;
            // Titik kecil jika hanya tap
            ctx.beginPath();
            ctx.fillStyle = penColor;
            ctx.arc(pt.x, pt.y, 1.3, 0, Math.PI * 2);
            ctx.fill();
            hasDrawn = true;
            if (typeof opts.onChange === 'function') opts.onChange(true);
        }

        function moveDraw(e) {
            if (!isDrawing) return;
            if (e.cancelable) e.preventDefault();
            let pt = getPoint(e);
            let dx = pt.x - lastPt.x;
            let dy = pt.y - lastPt.y;
            let dist = Math.hypot(dx, dy);
            if (dist < 1.2) return;

            let dt = Math.max(1, pt.t - lastPt.t);
            let vel = dist / dt;
            let targetWidth = Math.max(1.6, Math.min(3.4, 3.2 - vel * 0.9));
            let strokeW = lastWidth * 0.7 + targetWidth * 0.3;

            let mid = { x: (lastPt.x + pt.x) / 2, y: (lastPt.y + pt.y) / 2 };
            ctx.beginPath();
            ctx.strokeStyle = penColor;
            ctx.lineWidth = strokeW;
            ctx.moveTo(lastMid.x, lastMid.y);
            ctx.quadraticCurveTo(lastPt.x, lastPt.y, mid.x, mid.y);
            ctx.stroke();

            lastPt = pt;
            lastMid = mid;
            lastWidth = strokeW;
            hasDrawn = true;
        }

        function endDraw(e) {
            if (!isDrawing) return;
            if (e && e.cancelable) e.preventDefault();
            isDrawing = false;
            lastPt = null;
            lastMid = null;
        }

        if (window.PointerEvent) {
            canvas.addEventListener('pointerdown', startDraw);
            canvas.addEventListener('pointermove', moveDraw);
            window.addEventListener('pointerup', endDraw);
            canvas.addEventListener('pointercancel', endDraw);
        } else {
            canvas.addEventListener('mousedown', startDraw);
            canvas.addEventListener('mousemove', moveDraw);
            window.addEventListener('mouseup', endDraw);
            canvas.addEventListener('touchstart', startDraw, { passive: false });
            canvas.addEventListener('touchmove', moveDraw, { passive: false });
            window.addEventListener('touchend', endDraw);
        }

        return {
            clear() {
                let rect = canvas.getBoundingClientRect();
                ctx.clearRect(0, 0, Math.max(canvas.width, rect.width * ratio), Math.max(canvas.height, rect.height * ratio));
                hasDrawn = false;
                if (typeof opts.onChange === 'function') opts.onChange(false);
            },
            isEmpty() {
                return !hasDrawn;
            },
            resize: resizeCanvas,
            async toTrimmedPngBlob() {
                return trimCanvasToTransparentPngBlobCBL(canvas);
            }
        };
    }
    window.initCblSignaturePad = initCblSignaturePad;

    function trimCanvasToTransparentPngBlobCBL(sourceCanvas) {
        return new Promise((resolve) => {
            try {
                let w = sourceCanvas.width;
                let h = sourceCanvas.height;
                let sCtx = sourceCanvas.getContext('2d');
                let imgData = sCtx.getImageData(0, 0, w, h).data;
                let minX = w, minY = h, maxX = 0, maxY = 0, found = false;

                for (let y = 0; y < h; y++) {
                    for (let x = 0; x < w; x++) {
                        let a = imgData[(y * w + x) * 4 + 3];
                        if (a > 15) {
                            if (x < minX) minX = x;
                            if (x > maxX) maxX = x;
                            if (y < minY) minY = y;
                            if (y > maxY) maxY = y;
                            found = true;
                        }
                    }
                }
                if (!found) return resolve(null);

                let pad = 16;
                minX = Math.max(0, minX - pad);
                minY = Math.max(0, minY - pad);
                maxX = Math.min(w - 1, maxX + pad);
                maxY = Math.min(h - 1, maxY + pad);
                let cropW = Math.max(10, maxX - minX + 1);
                let cropH = Math.max(10, maxY - minY + 1);

                // Standarisasi ukuran maksimal 520px agar ringan (~8-18 KB) tapi super tajam saat print PDF
                let maxOutW = 520;
                let scale = cropW > maxOutW ? (maxOutW / cropW) : 1;
                let outC = document.createElement('canvas');
                outC.width = Math.max(1, Math.round(cropW * scale));
                outC.height = Math.max(1, Math.round(cropH * scale));
                outC.getContext('2d').drawImage(sourceCanvas, minX, minY, cropW, cropH, 0, 0, outC.width, outC.height);
                outC.toBlob(b => resolve(b), 'image/png');
            } catch (e) {
                sourceCanvas.toBlob(b => resolve(b), 'image/png');
            }
        });
    }

    // Konversi foto TTD di kertas putih -> PNG transparan tinta biru pulpen (#1d3b8b)
    async function konversiFotoTtdKeBiruTransparanCBL(fileObj) {
        return new Promise((resolve, reject) => {
            let fr = new FileReader();
            fr.onerror = () => reject(new Error('Gagal membaca file foto TTD.'));
            fr.onload = () => {
                let img = new Image();
                img.onerror = () => reject(new Error('File bukan gambar yang valid.'));
                img.onload = async () => {
                    try {
                        let maxDim = 700;
                        let w = img.naturalWidth || img.width;
                        let h = img.naturalHeight || img.height;
                        let sc = Math.min(1, maxDim / Math.max(w, h));
                        w = Math.max(1, Math.round(w * sc));
                        h = Math.max(1, Math.round(h * sc));

                        let c = document.createElement('canvas');
                        c.width = w;
                        c.height = h;
                        let ctx = c.getContext('2d');
                        ctx.drawImage(img, 0, 0, w, h);

                        let imageData = ctx.getImageData(0, 0, w, h);
                        let d = imageData.data;

                        // Hitung brightness rata-rata kertas agar adaptif terhadap pencahayaan foto
                        let sumLum = 0;
                        for (let i = 0; i < d.length; i += 16) {
                            sumLum += (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
                        }
                        let avgPaper = sumLum / (d.length / 16);
                        let threshold = Math.max(130, Math.min(220, avgPaper - 32));

                        for (let i = 0; i < d.length; i += 4) {
                            let lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
                            if (lum >= threshold) {
                                d[i + 3] = 0; // Kertas putih -> transparan total
                            } else {
                                // Goresan tinta -> biru pulpen #1d3b8b dengan anti-aliasing halus
                                let strength = Math.min(1, (threshold - lum) / Math.max(30, threshold * 0.55));
                                d[i] = 29;
                                d[i + 1] = 59;
                                d[i + 2] = 139;
                                d[i + 3] = Math.round(Math.min(255, strength * 255 * 1.15));
                            }
                        }
                        ctx.putImageData(imageData, 0, 0);
                        let blob = await trimCanvasToTransparentPngBlobCBL(c);
                        resolve(blob);
                    } catch (err) {
                        reject(err);
                    }
                };
                img.src = fr.result;
            };
            fr.readAsDataURL(fileObj);
        });
    }
    window.konversiFotoTtdKeBiruTransparanCBL = konversiFotoTtdKeBiruTransparanCBL;

    // ------------------------------------------------------------------------
    // 2. UPLOAD PNG TTD KE SUPABASE STORAGE (berkas_cbl/ttd_kuitansi/...)
    // ------------------------------------------------------------------------
    async function uploadPngTtdKeStorageCBL(pngBlob, subFolder, fileName) {
        if (!pngBlob) throw new Error('Gambar TTD kosong.');
        let cleanPath = `${subFolder}/${fileName}`;
        let res = await fetch(`${SUPA_URL}/storage/v1/object/berkas_cbl/${cleanPath}`, {
            method: 'POST',
            headers: {
                'apikey': SUPA_ANON_KEY,
                'Authorization': `Bearer ${SUPA_ANON_KEY}`,
                'Content-Type': 'image/png'
            },
            body: pngBlob
        });
        if (!res.ok && res.status !== 409) {
            let txt = await res.text().catch(() => `HTTP ${res.status}`);
            throw new Error(`Gagal upload TTD ke Storage (${res.status}: ${txt})`);
        }
        return `${SUPA_URL}/storage/v1/object/public/berkas_cbl/${cleanPath}`;
    }

    // ------------------------------------------------------------------------
    // 3. MASTER TTD ADMIN (A. WILDAN) — CLOUD + LOCAL SYNC
    // ------------------------------------------------------------------------
    function getMasterTtdAdminLocalCBL() {
        try {
            let raw = localStorage.getItem(MASTER_TTD_LS_KEY);
            if (!raw) return null;
            let obj = JSON.parse(raw);
            return (obj && obj.url) ? obj : null;
        } catch (e) {
            return null;
        }
    }

    async function ambilMasterTtdAdminCBL(forceCloud = false) {
        let localObj = getMasterTtdAdminLocalCBL();
        if (localObj && !forceCloud) return localObj;
        if (navigator.onLine && typeof SUPA_URL !== 'undefined' && typeof SUPA_ANON_KEY !== 'undefined') {
            try {
                let res = await fetch(`${SUPA_URL}/rest/v1/app_inbox_logs?kategori=eq.${MASTER_TTD_INBOX_KAT}&relasi=eq.${MASTER_TTD_RELASI_KEY}&select=meta,created_at&order=created_at.desc&limit=1`, {
                    headers: { 'apikey': SUPA_ANON_KEY, 'Authorization': `Bearer ${SUPA_ANON_KEY}` }
                });
                if (res.ok) {
                    let rows = await res.json();
                    if (Array.isArray(rows) && rows[0] && rows[0].meta && rows[0].meta.url) {
                        let cloudObj = rows[0].meta;
                        try { localStorage.setItem(MASTER_TTD_LS_KEY, JSON.stringify(cloudObj)); } catch (e) { }
                        return cloudObj;
                    }
                }
            } catch (e) { }
        }
        return localObj;
    }
    window.ambilMasterTtdAdminCBL = ambilMasterTtdAdminCBL;

    async function simpanMasterTtdAdminCBL(pngBlob, signerName = 'A. Wildan') {
        let now = new Date();
        let dd = String(now.getDate()).padStart(2, '0');
        let mm = String(now.getMonth() + 1).padStart(2, '0');
        let yyyy = now.getFullYear();
        let hh = String(now.getHours()).padStart(2, '0');
        let min = String(now.getMinutes()).padStart(2, '0');
        let sec = String(now.getSeconds()).padStart(2, '0');
        let fileName = `TTD_Admin_${dd}${mm}${yyyy}_${hh}-${min}-${sec}.png`;

        let url = await uploadPngTtdKeStorageCBL(pngBlob, 'ttd_kuitansi/master', fileName);
        let obj = {
            url,
            signed_by: signerName || 'A. Wildan',
            updated_at: now.toISOString()
        };

        try { localStorage.setItem(MASTER_TTD_LS_KEY, JSON.stringify(obj)); } catch (e) { }

        if (navigator.onLine) {
            let h = { 'apikey': SUPA_ANON_KEY, 'Authorization': `Bearer ${SUPA_ANON_KEY}`, 'Content-Type': 'application/json', 'Prefer': 'return=minimal' };
            await fetch(`${SUPA_URL}/rest/v1/app_inbox_logs?kategori=eq.${MASTER_TTD_INBOX_KAT}&relasi=eq.${MASTER_TTD_RELASI_KEY}`, { method: 'DELETE', headers: h }).catch(() => { });
            await fetch(`${SUPA_URL}/rest/v1/app_inbox_logs`, {
                method: 'POST',
                headers: h,
                body: JSON.stringify({
                    kategori: MASTER_TTD_INBOX_KAT,
                    judul: 'Master TTD Admin',
                    pesan: `Master TTD ${obj.signed_by}`,
                    pengirim: obj.signed_by,
                    relasi: MASTER_TTD_RELASI_KEY,
                    meta: obj,
                    dibaca: true
                })
            });
        }
        return obj;
    }
    window.simpanMasterTtdAdminCBL = simpanMasterTtdAdminCBL;

    // Modal Atur / Perbarui Master TTD Admin
    async function bukaModalAturMasterTtdAdminCBL() {
        let old = document.getElementById('modal-master-ttd-admin');
        if (old) old.remove();

        let existingMaster = await ambilMasterTtdAdminCBL(true);
        let modal = document.createElement('div');
        modal.id = 'modal-master-ttd-admin';
        modal.style.cssText = 'position:fixed; inset:0; background:rgba(15,23,42,0.68); z-index:999995; display:flex; align-items:center; justify-content:center; padding:14px; backdrop-filter:blur(2px);';
        modal.innerHTML = `
            <div style="background:#ffffff; border-radius:16px; width:100%; max-width:440px; max-height:92vh; overflow-y:auto; box-shadow:0 20px 45px rgba(0,0,0,0.28); font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
                <div style="background:linear-gradient(135deg,#1e3a8a,#1d4ed8); color:#fff; padding:14px 16px; display:flex; justify-content:space-between; align-items:center; border-radius:16px 16px 0 0;">
                    <div>
                        <div style="font-size:14.5px; font-weight:900;">✍️ Master TTD Digital Admin</div>
                        <div style="font-size:11px; opacity:0.9; margin-top:2px;">Otomatis menempel di setiap Kuitansi Insentif &amp; Slip Panggul yang di-ACC</div>
                    </div>
                    <button type="button" onclick="document.getElementById('modal-master-ttd-admin')?.remove()" style="background:rgba(255,255,255,0.2); border:none; color:#fff; width:30px; height:30px; border-radius:8px; cursor:pointer; font-size:15px; font-weight:800;">✕</button>
                </div>

                <div style="padding:14px 16px;">
                    ${existingMaster ? `
                        <div style="background:#f0fdf4; border:1px solid #86efac; border-radius:10px; padding:10px 12px; margin-bottom:12px; text-align:center;">
                            <div style="font-size:10.5px; font-weight:800; color:#15803d; margin-bottom:6px;">✅ Master TTD Aktif Saat Ini (${existingMaster.signed_by || 'A. Wildan'})</div>
                            <img src="${existingMaster.url}" alt="Master TTD Admin" style="max-height:70px; max-width:100%; object-fit:contain; display:block; margin:0 auto;">
                            <div style="font-size:9.5px; color:#64748b; margin-top:4px;">Diperbarui: ${formatWaktuTtdIndoCBL(existingMaster.updated_at)}</div>
                        </div>
                    ` : `
                        <div style="background:#fffbeb; border:1px solid #fde68a; border-radius:10px; padding:9px 12px; margin-bottom:12px; font-size:11px; color:#92400e;">
                            Belum ada Master TTD tersimpan. Coret sekali di bawah (tinta <b>biru pulpen</b>) atau upload foto TTD di kertas putih.
                        </div>
                    `}

                    <div style="font-size:11.5px; font-weight:800; color:#334155; margin-bottom:6px;">Coret TTD Baru di Sini (Tinta Biru Pulpen):</div>
                    <div style="position:relative; border:2px dashed #93c5fd; border-radius:12px; background:#f8fafc; overflow:hidden;">
                        <canvas id="canvas-master-ttd-admin" style="width:100%; height:175px; display:block; cursor:crosshair;"></canvas>
                        <div style="position:absolute; bottom:6px; left:0; right:0; text-align:center; pointer-events:none; font-size:10px; color:#94a3b8;">Goreskan tanda tangan di area ini</div>
                    </div>

                    <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-top:8px; flex-wrap:wrap;">
                        <button type="button" id="btn-clear-master-ttd" style="background:#f1f5f9; color:#334155; border:1px solid #cbd5e1; padding:6px 11px; border-radius:8px; font-size:11px; font-weight:800; cursor:pointer;">🧹 Ulangi Coretan</button>
                        <label style="background:#eff6ff; color:#1d4ed8; border:1px solid #bfdbfe; padding:6px 11px; border-radius:8px; font-size:11px; font-weight:800; cursor:pointer; display:inline-flex; align-items:center; gap:4px;">
                            📷 Atau Upload Foto TTD Kertas
                            <input type="file" id="inp-upload-master-ttd" accept="image/*" style="display:none;">
                        </label>
                    </div>

                    <div id="wrap-preview-upload-master-ttd" style="display:none; margin-top:10px; background:#eff6ff; border:1px solid #93c5fd; border-radius:10px; padding:10px; text-align:center;">
                        <div style="font-size:10.5px; font-weight:800; color:#1d4ed8; margin-bottom:5px;">Preview Hasil Foto TTD (Otomatis Transparan Biru Pulpen):</div>
                        <img id="img-preview-upload-master-ttd" style="max-height:76px; max-width:100%; object-fit:contain; display:block; margin:0 auto;">
                    </div>

                    <div id="status-master-ttd-admin" style="font-size:11px; font-weight:700; margin-top:10px; text-align:center; display:none;"></div>

                    <div style="display:flex; gap:8px; margin-top:14px;">
                        <button type="button" onclick="document.getElementById('modal-master-ttd-admin')?.remove()" style="flex:1; padding:10px; border-radius:10px; border:1px solid #cbd5e1; background:#fff; color:#475569; font-weight:800; font-size:12px; cursor:pointer;">Batal</button>
                        <button type="button" id="btn-save-master-ttd-admin" style="flex:2; padding:10px; border-radius:10px; border:none; background:#1d4ed8; color:#fff; font-weight:800; font-size:12.5px; cursor:pointer;">💾 Simpan Master TTD</button>
                    </div>
                </div>
            </div>
        `;
        document.body.appendChild(modal);

        let canvas = document.getElementById('canvas-master-ttd-admin');
        let pad = initCblSignaturePad(canvas, { penColor: TTD_PEN_COLOR });
        let uploadedPngBlob = null;

        document.getElementById('btn-clear-master-ttd').onclick = () => {
            pad.clear();
            uploadedPngBlob = null;
            let pw = document.getElementById('wrap-preview-upload-master-ttd');
            if (pw) pw.style.display = 'none';
        };

        document.getElementById('inp-upload-master-ttd').onchange = async (ev) => {
            let f = ev.target.files?.[0];
            if (!f) return;
            let stEl = document.getElementById('status-master-ttd-admin');
            stEl.style.display = 'block';
            stEl.style.color = '#1d4ed8';
            stEl.innerText = '⏳ Menghapus background putih & mengubah ke tinta biru pulpen...';
            try {
                uploadedPngBlob = await konversiFotoTtdKeBiruTransparanCBL(f);
                if (!uploadedPngBlob) throw new Error('Goresan TTD tidak terdeteksi di foto.');
                let prevImg = document.getElementById('img-preview-upload-master-ttd');
                let prevWrap = document.getElementById('wrap-preview-upload-master-ttd');
                prevImg.src = URL.createObjectURL(uploadedPngBlob);
                prevWrap.style.display = 'block';
                pad.clear();
                stEl.style.color = '#15803d';
                stEl.innerText = '✅ Siap disimpan! Klik Simpan Master TTD.';
            } catch (err) {
                uploadedPngBlob = null;
                stEl.style.color = '#dc2626';
                stEl.innerText = '❌ ' + err.message;
            }
        };

        document.getElementById('btn-save-master-ttd-admin').onclick = async () => {
            let btn = document.getElementById('btn-save-master-ttd-admin');
            let stEl = document.getElementById('status-master-ttd-admin');
            let finalBlob = uploadedPngBlob;
            if (!finalBlob) {
                if (pad.isEmpty()) {
                    alert('Silakan coret tanda tangan terlebih dahulu atau upload foto TTD kertas.');
                    return;
                }
                finalBlob = await pad.toTrimmedPngBlob();
            }
            if (!finalBlob) return alert('Gagal memproses gambar tanda tangan.');

            btn.disabled = true;
            btn.innerText = '⏳ Menyimpan ke Cloud...';
            stEl.style.display = 'block';
            stEl.style.color = '#1d4ed8';
            stEl.innerText = 'Mengunggah Master TTD transparan ke Storage...';
            try {
                await simpanMasterTtdAdminCBL(finalBlob, 'A. Wildan');
                stEl.style.color = '#15803d';
                stEl.innerText = '✅ Master TTD Admin berhasil disimpan & sinkron di semua perangkat!';
                setTimeout(() => {
                    document.getElementById('modal-master-ttd-admin')?.remove();
                    if (typeof renderRekapPayrollAdmin === 'function') renderRekapPayrollAdmin();
                }, 900);
            } catch (err) {
                btn.disabled = false;
                btn.innerText = '💾 Simpan Master TTD';
                stEl.style.color = '#dc2626';
                stEl.innerText = '❌ ' + err.message;
            }
        };
    }
    window.bukaModalAturMasterTtdAdminCBL = bukaModalAturMasterTtdAdminCBL;

    // ------------------------------------------------------------------------
    // 4. SIMPAN TTD KRU / PAK AGUS KE RECORD KLAIM + NOTIF + TIMELINE GROUPING
    // ------------------------------------------------------------------------
    async function fetchClaimRowByIdCBL(claimId) {
        let res = await fetch(`${SUPA_URL}/rest/v1/trip_pengiriman?id=eq.${encodeURIComponent(claimId)}&select=*&limit=1`, {
            headers: { 'apikey': SUPA_ANON_KEY, 'Authorization': `Bearer ${SUPA_ANON_KEY}` }
        });
        if (!res.ok) throw new Error('Gagal mengambil data klaim dari server.');
        let rows = await res.json();
        if (!Array.isArray(rows) || !rows[0]) throw new Error('Data kuitansi klaim tidak ditemukan.');
        return rows[0];
    }

    async function simpanTtdKruKeKlaimCBL(claimId, pngBlob, opts = {}) {
        let row = await fetchClaimRowByIdCBL(claimId);
        let oldMeta = (typeof parseManifestSafe === 'function' ? parseManifestSafe(row)[0] : (Array.isArray(row.manifest_items) ? row.manifest_items[0] : null)) || {};
        if (oldMeta.ttd_kru && oldMeta.ttd_kru.url && !opts.allowOverwrite) {
            throw new Error('Kuitansi ini sudah ditandatangani sebelumnya dan terkunci.');
        }

        let now = new Date();
        let yyyy = now.getFullYear();
        let mm = String(now.getMonth() + 1).padStart(2, '0');
        let dd = String(now.getDate()).padStart(2, '0');
        let hh = String(now.getHours()).padStart(2, '0');
        let min = String(now.getMinutes()).padStart(2, '0');
        let sec = String(now.getSeconds()).padStart(2, '0');

        let namaKru = opts.signerName || oldMeta.nama_kru || 'Kru';
        let safeNama = String(namaKru).replace(/[^a-zA-Z0-9]/g, '_').slice(0, 24) || 'Kru';
        let subFolder = `ttd_kuitansi/${yyyy}-${mm}`;
        let fileName = `TTD_${safeNama}_Klaim${claimId}_${dd}${mm}${yyyy}_${hh}-${min}-${sec}.png`;

        let ttdUrl = await uploadPngTtdKeStorageCBL(pngBlob, subFolder, fileName);

        let ua = navigator.userAgent || '';
        let deviceLbl = /iPhone|iPad/i.test(ua) ? 'iPhone/iPad' : (/Android/i.test(ua) ? 'Android' : 'Desktop');

        let ttdKruObj = {
            url: ttdUrl,
            signed_at: now.toISOString(),
            signed_by: namaKru,
            device: deviceLbl
        };

        // Jika TTD Admin belum sempat terpasang (misal klaim lama sebelum fitur TTD), otomatis pasangkan Master TTD Admin
        let ttdAdminObj = oldMeta.ttd_admin || null;
        if (!ttdAdminObj || !ttdAdminObj.url) {
            let masterAdm = await ambilMasterTtdAdminCBL(false);
            if (masterAdm && masterAdm.url) {
                ttdAdminObj = {
                    url: masterAdm.url,
                    signed_at: oldMeta.tanggal_cair || now.toISOString(),
                    signed_by: masterAdm.signed_by || 'A. Wildan'
                };
            }
        }

        let newMeta = {
            ...oldMeta,
            ttd_kru: ttdKruObj,
            ttd_admin: ttdAdminObj
        };

        let headersPatch = (typeof getSupaWriteHeaders === 'function')
            ? getSupaWriteHeaders('minimal')
            : { 'apikey': SUPA_ANON_KEY, 'Authorization': `Bearer ${SUPA_ANON_KEY}`, 'Content-Type': 'application/json', 'Prefer': 'return=minimal' };

        let resPatch = await fetch(`${SUPA_URL}/rest/v1/trip_pengiriman?id=eq.${encodeURIComponent(claimId)}`, {
            method: 'PATCH',
            headers: headersPatch,
            body: JSON.stringify({ manifest_items: [newMeta] })
        });
        if (!resPatch.ok) {
            let txt = await resPatch.text().catch(() => `HTTP ${resPatch.status}`);
            throw new Error(`Gagal menyimpan TTD ke database (${resPatch.status}: ${txt})`);
        }

        // Catat ke Pusat Pesan & Log (app_inbox_logs) -> otomatis tergabung dalam timeline Pengajuan -> Pencairan -> TTD -> Selesai!
        let nf = new Intl.NumberFormat('id-ID');
        let nomVal = Math.round(Number(oldMeta.nominal) || 0);
        let jenisLbl = oldMeta.jenis_klaim === 'UPAH_PANGGUL' ? 'Slip Upah Panggul' : 'Kuitansi Insentif';
        try {
            let logPayload = {
                kategori: 'BAYAR_KRU',
                judul: `TTD Selesai (${jenisLbl}): ${namaKru}`,
                pesan: `Rp ${nf.format(nomVal)} · Ditandatangani digital oleh ${namaKru} (${formatWaktuTtdIndoCBL(ttdKruObj.signed_at)}) · Berkas siap cetak!`,
                pengirim: namaKru,
                relasi: namaKru,
                meta: {
                    claim_id: Number(claimId),
                    stage: 'TTD',
                    status: 'SELESAI_TTD',
                    nominal: nomVal,
                    jenis_klaim: oldMeta.jenis_klaim || 'INSENTIF_MUAT',
                    ttd_kru_url: ttdUrl,
                    signed_at: ttdKruObj.signed_at
                },
                dibaca: false
            };
            if (typeof window.catatInboxLogCBL === 'function') {
                window.catatInboxLogCBL(logPayload);
            } else {
                await fetch(`${SUPA_URL}/rest/v1/app_inbox_logs`, {
                    method: 'POST',
                    headers: { 'apikey': SUPA_ANON_KEY, 'Authorization': `Bearer ${SUPA_ANON_KEY}`, 'Content-Type': 'application/json', 'Prefer': 'return=minimal' },
                    body: JSON.stringify(logPayload)
                });
            }
        } catch (eLog) { }

        // Kirim Push Notif real-time ke Admin Pusat
        try {
            if (typeof window.kirimPushNotifCBL === 'function') {
                window.kirimPushNotifCBL({
                    targetRoles: ['admin'],
                    title: `✍️ ${namaKru} Sudah TTD Kuitansi`,
                    body: `${jenisLbl} Rp ${nf.format(nomVal)} (#${claimId}) sudah ditandatangani & siap cetak.`,
                    tag: `ttd-klaim-${claimId}`,
                    url: './'
                });
            }
        } catch (ePush) { }

        return { ttd_kru: ttdKruObj, ttd_admin: ttdAdminObj, meta: newMeta };
    }
    window.simpanTtdKruKeKlaimCBL = simpanTtdKruKeKlaimCBL;

    async function resetTtdKruAdminCBL(claimId, namaKru = '') {
        if (!confirm(`Reset tanda tangan digital ${namaKru || 'kru'} untuk Kuitansi #${claimId}?\n\nKru perlu menandatangani ulang lewat link kuitansi atau menu Dompet.`)) return;
        try {
            let row = await fetchClaimRowByIdCBL(claimId);
            let oldMeta = (typeof parseManifestSafe === 'function' ? parseManifestSafe(row)[0] : (Array.isArray(row.manifest_items) ? row.manifest_items[0] : null)) || {};
            let newMeta = { ...oldMeta, ttd_kru: null };
            let headersPatch = (typeof getSupaWriteHeaders === 'function')
                ? getSupaWriteHeaders('minimal')
                : { 'apikey': SUPA_ANON_KEY, 'Authorization': `Bearer ${SUPA_ANON_KEY}`, 'Content-Type': 'application/json', 'Prefer': 'return=minimal' };
            let res = await fetch(`${SUPA_URL}/rest/v1/trip_pengiriman?id=eq.${encodeURIComponent(claimId)}`, {
                method: 'PATCH',
                headers: headersPatch,
                body: JSON.stringify({ manifest_items: [newMeta] })
            });
            if (!res.ok) throw new Error('Gagal mereset TTD.');
            alert(`✅ TTD ${namaKru || 'kru'} berhasil direset. Silakan kirim ulang link TTD.`);
            if (typeof renderRekapPayrollAdmin === 'function') renderRekapPayrollAdmin();
        } catch (err) {
            alert('Gagal reset TTD: ' + err.message);
        }
    }
    window.resetTtdKruAdminCBL = resetTtdKruAdminCBL;

    // ------------------------------------------------------------------------
    // 5. KIRIM / SALIN LINK TTD KUITANSI KE WA (1 KLIK)
    // ------------------------------------------------------------------------
    async function kirimLinkTtdKlaimWaCBL(claimId, namaKru, nominal, periodeLabel = '', jenisKlaim = 'INSENTIF_MUAT') {
        let baseUrl = window.location.href.split('?')[0];
        let linkTtd = `${baseUrl}?klaim_kru=${encodeURIComponent(namaKru)}&periode=${encodeURIComponent(periodeLabel || 'Pencairan')}&claim_id=${encodeURIComponent(claimId)}`;
        let nf = new Intl.NumberFormat('id-ID');
        let jenisTxt = jenisKlaim === 'UPAH_PANGGUL' ? 'Slip Upah Panggul' : 'Kuitansi Insentif Muat';
        let teksWa = `*TANDA TANGAN DIGITAL — ${jenisTxt.toUpperCase()}*\n` +
            `PT CBL - Logistik Pakan\n\n` +
            `Halo *${namaKru}*, pencairan saldo sebesar *Rp ${nf.format(Math.round(Number(nominal) || 0))}*` +
            `${periodeLabel ? ` (${periodeLabel})` : ''} sudah diproses.\n\n` +
            `Silakan klik link di bawah ini untuk cek rincian & bubuhkan *Tanda Tangan Digital* tanda terima langsung dari HP:\n` +
            `${linkTtd}\n\n` +
            `_(Masukkan PIN akun CBL Connect jika diminta verifikasi)_`;

        try {
            if (navigator.clipboard && navigator.clipboard.writeText) {
                await navigator.clipboard.writeText(teksWa);
            }
        } catch (e) { }

        if (navigator.share) {
            try {
                await navigator.share({ title: `Link TTD ${jenisTxt} - ${namaKru}`, text: teksWa });
                return;
            } catch (e) {
                if (e && e.name === 'AbortError') return;
            }
        }
        alert(`✅ Link & pesan TTD untuk ${namaKru} sudah disalin ke clipboard!\n\nTinggal Paste (Tempel) di chat WhatsApp ${namaKru}.`);
    }
    window.kirimLinkTtdKlaimWaCBL = kirimLinkTtdKlaimWaCBL;

    // ------------------------------------------------------------------------
    // 6. PANEL TTD DIGITAL DI HALAMAN LINK KUITANSI PUBLIK (?klaim_kru=...&claim_id=...)
    // ------------------------------------------------------------------------
    async function renderPanelTtdDiAuditPublikCBL(containerEl, targetClaim, targetUser, onSignedCallback) {
        if (!containerEl || !targetClaim || !targetUser) return;

        let ttdKru = targetClaim.ttd_kru || null;
        let ttdAdmin = targetClaim.ttd_admin || null;
        if (!ttdAdmin || !ttdAdmin.url) {
            let mAdm = await ambilMasterTtdAdminCBL(false);
            if (mAdm && mAdm.url && targetClaim.status === 'CAIR') {
                ttdAdmin = { url: mAdm.url, signed_at: targetClaim.disetujui_pada || targetClaim.tanggal, signed_by: mAdm.signed_by || 'A. Wildan' };
            }
        }

        let nf = new Intl.NumberFormat('id-ID');
        let isLoggedAsOwner = Boolean(
            typeof activeUser !== 'undefined' &&
            activeUser &&
            String(activeUser).toLowerCase().trim() === String(targetUser.nama || '').toLowerCase().trim()
        );
        let isLoggedAsAdmin = Boolean(
            typeof activeRole !== 'undefined' && String(activeRole).toLowerCase().includes('admin')
        );

        let adminBoxHtml = (ttdAdmin && ttdAdmin.url)
            ? `<div style="background:#f8fafc; border:1px solid #cbd5e1; border-radius:10px; padding:10px; text-align:center;">
                    <div style="font-size:10px; font-weight:800; color:#475569; margin-bottom:4px;">Disetujui Oleh (Admin)</div>
                    <img src="${ttdAdmin.url}" alt="TTD Admin" style="height:56px; max-width:100%; object-fit:contain; display:block; margin:0 auto;">
                    <div style="font-size:11px; font-weight:800; color:#0f172a; margin-top:3px;">${ttdAdmin.signed_by || 'A. Wildan'}</div>
                    <div style="font-size:9px; color:#15803d; font-weight:700;">✅ ${formatWaktuTtdIndoCBL(ttdAdmin.signed_at)}</div>
               </div>`
            : `<div style="background:#f8fafc; border:1px dashed #cbd5e1; border-radius:10px; padding:10px; text-align:center;">
                    <div style="font-size:10px; font-weight:800; color:#475569; margin-bottom:4px;">Disetujui Oleh (Admin)</div>
                    <div style="height:56px; display:flex; align-items:center; justify-content:center; font-size:10.5px; color:#94a3b8;">${targetClaim.status === 'CAIR' ? 'Disetujui (Belum ada Master TTD)' : 'Menunggu ACC Admin'}</div>
                    <div style="font-size:11px; font-weight:800; color:#0f172a; margin-top:3px;">A. Wildan</div>
               </div>`;

        // CASE A: SUDAH DITANDATANGANI KRU -> TAMPILKAN STATUS LENGKAP & TERKUNCI + TOMBOL CETAK KUITANSI
        if (ttdKru && ttdKru.url) {
            containerEl.innerHTML = `
                <div style="background:#ffffff; border:2px solid #16a34a; border-radius:14px; padding:14px 16px; margin-bottom:14px; box-shadow:0 4px 14px rgba(22,163,74,0.08);">
                    <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap; margin-bottom:10px;">
                        <div style="font-size:13.5px; font-weight:900; color:#15803d; display:flex; align-items:center; gap:6px;">
                            <span>✅ Tanda Tangan Digital Lengkap</span>
                        </div>
                        <span style="background:#dcfce7; color:#15803d; font-size:10px; font-weight:900; padding:3px 9px; border-radius:99px;">TERKUNCI &amp; SAH</span>
                    </div>

                    <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px; margin-bottom:12px;">
                        ${adminBoxHtml}
                        <div style="background:#f0fdf4; border:1px solid #86efac; border-radius:10px; padding:10px; text-align:center;">
                            <div style="font-size:10px; font-weight:800; color:#166534; margin-bottom:4px;">Diterima Oleh (${targetUser.role || 'Kru'})</div>
                            <img src="${ttdKru.url}" alt="TTD Kru" style="height:56px; max-width:100%; object-fit:contain; display:block; margin:0 auto;">
                            <div style="font-size:11px; font-weight:800; color:#0f172a; margin-top:3px;">${ttdKru.signed_by || targetUser.nama}</div>
                            <div style="font-size:9px; color:#15803d; font-weight:700;">✅ ${formatWaktuTtdIndoCBL(ttdKru.signed_at)}</div>
                        </div>
                    </div>

                    <div style="display:flex; gap:8px; flex-wrap:wrap;">
                        ${targetClaim.jenis_klaim === 'UPAH_PANGGUL' ? `
                            <button type="button" id="btn-audit-cetak-slip-panggul" style="flex:1; background:#7e22ce; color:#fff; border:none; padding:10px 14px; border-radius:10px; font-size:12px; font-weight:800; cursor:pointer;">🖨️ Cetak / Unduh Slip Upah Panggul Lengkap TTD</button>
                        ` : `
                            <button type="button" id="btn-audit-cetak-kuitansi" style="flex:1; background:#1d4ed8; color:#fff; border:none; padding:10px 14px; border-radius:10px; font-size:12px; font-weight:800; cursor:pointer;">🖨️ Cetak / Unduh Kuitansi Lengkap TTD</button>
                        `}
                    </div>
                </div>
            `;

            let btnCetak = document.getElementById('btn-audit-cetak-kuitansi');
            if (btnCetak) {
                btnCetak.onclick = () => {
                    if (typeof window.cetakSlipKlaimDriver === 'function') {
                        window.cetakSlipKlaimDriver(targetUser, null, targetClaim.periode_label || 'Pencairan', targetClaim);
                    }
                };
            }
            let btnCetakPanggul = document.getElementById('btn-audit-cetak-slip-panggul');
            if (btnCetakPanggul) {
                btnCetakPanggul.onclick = () => {
                    if (typeof window.cetakSlipUpahPanggulAgus === 'function') {
                        window.cetakSlipUpahPanggulAgus({
                            claimId: targetClaim.id,
                            claimObj: targetClaim,
                            nominalAjuan: targetClaim.nominal,
                            tglAjuan: targetClaim.tanggal || '',
                            catatan: targetClaim.catatan || ''
                        });
                    }
                };
            }
            return;
        }

        // CASE B: BELUM DITANDATANGANI -> TAMPILKAN PANEL TTD INTERAKTIF (DENGAN VERIFIKASI PIN JIKA BELUM LOGIN)
        let needPin = !isLoggedAsOwner;
        containerEl.innerHTML = `
            <div style="background:#ffffff; border:2px solid #2563eb; border-radius:14px; padding:14px 16px; margin-bottom:14px; box-shadow:0 4px 16px rgba(37,99,235,0.10);">
                <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap; margin-bottom:8px;">
                    <div style="font-size:14px; font-weight:900; color:#1e3a8a;">✍️ Tanda Tangan Digital Penerima</div>
                    <span style="background:#dbeafe; color:#1d4ed8; font-size:10px; font-weight:900; padding:3px 9px; border-radius:99px;">MENUNGGU TTD ${String(targetUser.nama || '').toUpperCase()}</span>
                </div>
                <div style="font-size:11.5px; color:#475569; margin-bottom:10px; line-height:1.45;">
                    Khusus untuk <b>${targetUser.nama}</b> — bubuhkan tanda tangan di bawah sebagai tanda terima pencairan sebesar <b style="color:#15803d;">Rp ${nf.format(targetClaim.nominal || 0)}</b>.
                </div>

                ${needPin ? `
                    <div id="wrap-pin-verif-ttd" style="background:#f8fafc; border:1px solid #cbd5e1; border-radius:10px; padding:10px 12px; margin-bottom:10px;">
                        <label style="display:block; font-size:11px; font-weight:800; color:#334155; margin-bottom:5px;">🔐 Verifikasi PIN Akun CBL Connect (${targetUser.nama}):</label>
                        <input type="password" id="inp-pin-verif-ttd-publik" inputmode="numeric" autocomplete="off" placeholder="Ketik PIN akun ${targetUser.nama}..."
                               style="width:100%; box-sizing:border-box; padding:9px 12px; border:1.5px solid #93c5fd; border-radius:8px; font-size:14px; font-weight:800; letter-spacing:3px; background:#fff;">
                        <div style="font-size:10px; color:#64748b; margin-top:4px;">Pengaman agar link ini tidak bisa ditandatangani oleh orang lain.</div>
                    </div>
                ` : `
                    <div style="background:#f0fdf4; border:1px solid #86efac; border-radius:8px; padding:7px 10px; margin-bottom:10px; font-size:11px; font-weight:700; color:#15803d;">
                        ✅ Terverifikasi otomatis sebagai <b>${targetUser.nama}</b> (sudah login di perangkat ini).
                    </div>
                `}

                <div style="font-size:11px; font-weight:800; color:#334155; margin-bottom:5px;">Coret Tanda Tangan Anda di Kotak Ini (Tinta Biru Pulpen):</div>
                <div style="position:relative; border:2px dashed #60a5fa; border-radius:12px; background:#f8fafc; overflow:hidden;">
                    <canvas id="canvas-ttd-kru-publik" style="width:100%; height:175px; display:block; cursor:crosshair;"></canvas>
                    <div style="position:absolute; bottom:6px; left:0; right:0; text-align:center; pointer-events:none; font-size:10px; color:#94a3b8;">Goreskan tanda tangan memakai jari di area ini</div>
                </div>

                <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-top:8px;">
                    <button type="button" id="btn-clear-ttd-publik" style="background:#f1f5f9; color:#334155; border:1px solid #cbd5e1; padding:6px 12px; border-radius:8px; font-size:11px; font-weight:800; cursor:pointer;">🧹 Ulangi</button>
                    <span style="font-size:10px; color:#64748b;">Tinta biru pulpen · Latar transparan</span>
                </div>

                <label style="display:flex; align-items:flex-start; gap:8px; margin-top:11px; padding:9px 10px; background:#eff6ff; border:1px solid #bfdbfe; border-radius:9px; font-size:11px; color:#1e3a8a; cursor:pointer; line-height:1.4;">
                    <input type="checkbox" id="chk-setuju-ttd-publik" style="margin-top:2px; width:16px; height:16px; flex-shrink:0;">
                    <span>Saya (<b>${targetUser.nama}</b>) menyatakan telah memeriksa rincian &amp; menerima dana pencairan sebesar <b>Rp ${nf.format(targetClaim.nominal || 0)}</b> dengan benar.</span>
                </label>

                <div id="status-ttd-kru-publik" style="display:none; font-size:11.5px; font-weight:700; text-align:center; margin-top:10px;"></div>

                <button type="button" id="btn-submit-ttd-publik" style="width:100%; margin-top:12px; padding:12px; border-radius:10px; border:none; background:#16a34a; color:#ffffff; font-size:13.5px; font-weight:900; cursor:pointer; box-shadow:0 4px 12px rgba(22,163,74,0.28);">
                    ✍️ Simpan Tanda Tangan Digital
                </button>
                ${isLoggedAsAdmin && !isLoggedAsOwner ? `<div style="font-size:10px; color:#64748b; text-align:center; margin-top:7px;">Mode Admin: Anda bisa melihat preview ini, namun TTD penerima tetap membutuhkan PIN milik ${targetUser.nama}.</div>` : ''}
            </div>
        `;

        let canvas = document.getElementById('canvas-ttd-kru-publik');
        let pad = initCblSignaturePad(canvas, { penColor: TTD_PEN_COLOR });
        document.getElementById('btn-clear-ttd-publik').onclick = () => pad.clear();

        document.getElementById('btn-submit-ttd-publik').onclick = async () => {
            let stEl = document.getElementById('status-ttd-kru-publik');
            let btn = document.getElementById('btn-submit-ttd-publik');
            let chk = document.getElementById('chk-setuju-ttd-publik');

            if (needPin) {
                let pinInput = String(document.getElementById('inp-pin-verif-ttd-publik')?.value || '').trim();
                let userPinReal = String(targetUser.pin || '').trim();
                if (!pinInput) {
                    alert(`Masukkan PIN akun CBL Connect milik ${targetUser.nama} terlebih dahulu.`);
                    document.getElementById('inp-pin-verif-ttd-publik')?.focus();
                    return;
                }
                if (userPinReal && pinInput !== userPinReal) {
                    alert(`❌ PIN salah! Pastikan Anda memasukkan PIN akun milik ${targetUser.nama}.`);
                    return;
                }
            }

            if (pad.isEmpty()) {
                alert('Silakan goreskan tanda tangan di kotak yang tersedia.');
                return;
            }
            if (!chk?.checked) {
                alert('Centang pernyataan tanda terima dana terlebih dahulu.');
                return;
            }

            btn.disabled = true;
            btn.innerText = '⏳ Menyimpan Tanda Tangan...';
            stEl.style.display = 'block';
            stEl.style.color = '#1d4ed8';
            stEl.innerText = 'Mengunggah TTD transparan & mengunci kuitansi...';

            try {
                let pngBlob = await pad.toTrimmedPngBlob();
                let savedRes = await simpanTtdKruKeKlaimCBL(targetClaim.id, pngBlob, { signerName: targetUser.nama });
                targetClaim.ttd_kru = savedRes.ttd_kru;
                targetClaim.ttd_admin = savedRes.ttd_admin;
                stEl.style.color = '#15803d';
                stEl.innerText = '✅ Berhasil! Tanda tangan sudah tertempel permanen di kuitansi.';
                setTimeout(async () => {
                    await renderPanelTtdDiAuditPublikCBL(containerEl, targetClaim, targetUser, onSignedCallback);
                    if (typeof onSignedCallback === 'function') onSignedCallback(savedRes);
                }, 700);
            } catch (err) {
                btn.disabled = false;
                btn.innerText = '✍️ Simpan Tanda Tangan Digital';
                stEl.style.color = '#dc2626';
                stEl.innerText = '❌ ' + err.message;
            }
        };
    }
    window.renderPanelTtdDiAuditPublikCBL = renderPanelTtdDiAuditPublikCBL;

    // ------------------------------------------------------------------------
    // 7. MODAL TTD LANGSUNG DI DALAM APLIKASI (DOMPET KRU & PORTAL PAK AGUS)
    // ------------------------------------------------------------------------
    async function bukaModalTtdKlaimInAppCBL(claimId) {
        let old = document.getElementById('modal-ttd-klaim-inapp');
        if (old) old.remove();

        let modal = document.createElement('div');
        modal.id = 'modal-ttd-klaim-inapp';
        modal.style.cssText = 'position:fixed; inset:0; background:rgba(15,23,42,0.7); z-index:999996; display:flex; align-items:center; justify-content:center; padding:14px; backdrop-filter:blur(2px);';
        modal.innerHTML = `
            <div style="background:#f8fafc; border-radius:16px; width:100%; max-width:460px; max-height:92vh; overflow-y:auto; box-shadow:0 20px 45px rgba(0,0,0,0.3); font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
                <div style="background:linear-gradient(135deg,#1e3a8a,#2563eb); color:#fff; padding:13px 16px; display:flex; justify-content:space-between; align-items:center; border-radius:16px 16px 0 0;">
                    <div style="font-size:14px; font-weight:900;">✍️ Tanda Tangan Digital Kuitansi #${claimId}</div>
                    <button type="button" onclick="document.getElementById('modal-ttd-klaim-inapp')?.remove()" style="background:rgba(255,255,255,0.2); border:none; color:#fff; width:30px; height:30px; border-radius:8px; cursor:pointer; font-size:15px; font-weight:800;">✕</button>
                </div>
                <div id="body-modal-ttd-klaim-inapp" style="padding:14px;">
                    <div style="text-align:center; padding:26px; color:#64748b; font-size:12px;">⏳ Memuat data kuitansi...</div>
                </div>
            </div>
        `;
        document.body.appendChild(modal);

        try {
            let row = await fetchClaimRowByIdCBL(claimId);
            let claim = (typeof parseKlaimKruRecord === 'function') ? parseKlaimKruRecord(row) : null;
            if (!claim) throw new Error('Format data klaim tidak valid.');
            let users = (window.tripState && Array.isArray(window.tripState.cachedUsers) && window.tripState.cachedUsers.length > 0)
                ? window.tripState.cachedUsers
                : await fetch(`${SUPA_URL}/rest/v1/users_app?select=*`, { headers: { 'apikey': SUPA_ANON_KEY, 'Authorization': `Bearer ${SUPA_ANON_KEY}` } }).then(r => r.json());
            let targetUser = (Array.isArray(users) ? users : []).find(u => Number(u.id) === Number(claim.user_id))
                || { id: claim.user_id, nama: claim.nama_kru, role: claim.role_kru || 'kru', pin: '' };

            let bodyEl = document.getElementById('body-modal-ttd-klaim-inapp');
            await renderPanelTtdDiAuditPublikCBL(bodyEl, claim, targetUser, () => {
                if (typeof loadDompetInsentifSaya === 'function') loadDompetInsentifSaya();
                if (typeof loadDompetPakAgus === 'function') loadDompetPakAgus();
                if (typeof renderRekapPayrollAdmin === 'function') renderRekapPayrollAdmin();
            });
        } catch (err) {
            let bodyEl = document.getElementById('body-modal-ttd-klaim-inapp');
            if (bodyEl) bodyEl.innerHTML = `<div style="padding:20px; text-align:center; color:#dc2626; font-size:12.5px; font-weight:700;">❌ ${err.message}</div>`;
        }
    }
    window.bukaModalTtdKlaimInAppCBL = bukaModalTtdKlaimInAppCBL;
})();
