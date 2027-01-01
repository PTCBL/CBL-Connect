                // ==========================================
                // HELPER GLOBAL: PAKET BUKTI BAYAR & DRAFT INVOICE (TOP-LEVEL!)
                // ==========================================
                function buildBuktiDanInvoiceLinksCBL(buktiUrlRaw, keteranganRaw, styleMode = 'pill') {
                    let bUrl = String(buktiUrlRaw || '').trim();
                    let ket = String(keteranganRaw || '');
                    let hasValidUrl = bUrl.length > 5 && bUrl !== '-';
                    let mInv = ket.match(/\[INV:([A-Za-z0-9\-_\/]+)\]/i);
                    let invTag = mInv ? mInv[1] : '';
                    let isPdfBukti = hasValidUrl && bUrl.toLowerCase().includes('.pdf');

                    let invPdfUrl = '';
                    if (isPdfBukti) {
                        invPdfUrl = bUrl;
                    } else if (hasValidUrl && invTag && bUrl.includes('/pembayaran_pakan/')) {
                        let baseFolder = bUrl.substring(0, bUrl.lastIndexOf('/'));
                        let safeInvFile = invTag.replace(/[^a-zA-Z0-9-_]/g, '_');
                        invPdfUrl = `${baseFolder}/invoice_${safeInvFile}.pdf`;
                    }

                    let html = '';
                    if (styleMode === 'inline') {
                        if (hasValidUrl && !isPdfBukti) {
                            html += `<a href="${bUrl}" target="_blank" style="margin-left:5px; color:#4A90E2; text-decoration:none;"><span class="material-symbols-outlined" style="font-size:14px; vertical-align:middle;">receipt_long</span> Bukti</a>`;
                        }
                        if (invPdfUrl) {
                            html += `<a href="${invPdfUrl}" target="_blank" style="margin-left:6px; color:#15803d; text-decoration:none; font-weight:700;"><span class="material-symbols-outlined" style="font-size:14px; vertical-align:middle;">description</span> Invoice</a>`;
                        }
                    } else {
                        if (hasValidUrl && !isPdfBukti) {
                            html += `<a href="${bUrl}" target="_blank" onclick="event.stopPropagation();" style="margin-left:6px; background:#e3f2fd; padding:2px 6px; border-radius:8px; color:#1565c0; text-decoration:none; display:inline-flex; align-items:center; gap:3px; font-size:9px; font-weight:600; line-height:1;"><span class="material-symbols-outlined" style="font-size:11px;">receipt_long</span> Bukti Bayar</a>`;
                        }
                        if (invPdfUrl) {
                            html += `<a href="${invPdfUrl}" target="_blank" onclick="event.stopPropagation();" style="margin-left:5px; background:#dcfce7; padding:2px 6px; border-radius:8px; color:#15803d; text-decoration:none; display:inline-flex; align-items:center; gap:3px; font-size:9px; font-weight:700; line-height:1;"><span class="material-symbols-outlined" style="font-size:11px;">description</span> Invoice</a>`;
                        }
                    }
                    return html;
                }
                window.buildBuktiDanInvoiceLinksCBL = buildBuktiDanInvoiceLinksCBL;

                async function simpanDraftInvoiceLokalCBL(namaRelasi, draftObj) {
                    try {
                        let key = String(namaRelasi || '').split('-')[0].trim().toLowerCase();
                        if (!key || !draftObj) return false;
                        let savedObj = { ...draftObj, savedAt: new Date().toISOString() };
                        let all = JSON.parse(localStorage.getItem('cbl_invoice_drafts_v1') || '{}');
                        all[key] = savedObj;
                        let entries = Object.entries(all).sort((a, b) => String(b[1].savedAt || '').localeCompare(String(a[1].savedAt || ''))).slice(0, 40);
                        localStorage.setItem('cbl_invoice_drafts_v1', JSON.stringify(Object.fromEntries(entries)));

                        if (navigator.onLine && typeof SUPA_URL !== 'undefined' && typeof SUPA_ANON_KEY !== 'undefined') {
                            let h = { 'apikey': SUPA_ANON_KEY, 'Authorization': `Bearer ${SUPA_ANON_KEY}`, 'Content-Type': 'application/json', 'Prefer': 'return=minimal' };
                            await fetch(`${SUPA_URL}/rest/v1/app_inbox_logs?kategori=eq.DRAFT_INV&relasi=ilike.${encodeURIComponent(key)}`, { method: 'DELETE', headers: h }).catch(() => {});
                            let resPost = await fetch(`${SUPA_URL}/rest/v1/app_inbox_logs`, {
                                method: 'POST',
                                headers: h,
                                body: JSON.stringify({
                                    kategori: 'DRAFT_INV',
                                    judul: String(savedObj.noInv || 'DRAFT'),
                                    pesan: `Draft Invoice ${savedObj.noInv || ''}`,
                                    pengirim: (typeof activeUser !== 'undefined' && activeUser) ? activeUser : 'Admin',
                                    relasi: key,
                                    meta: savedObj,
                                    dibaca: true
                                })
                            });
                            return resPost.ok;
                        }
                        return true;
                    } catch (e) {
                        console.warn('Gagal simpan draft invoice:', e);
                        return false;
                    }
                }
                window.simpanDraftInvoiceLokalCBL = simpanDraftInvoiceLokalCBL;

                function ambilDraftInvoiceLokalCBL(namaRelasi) {
                    try {
                        let key = String(namaRelasi || '').split('-')[0].trim().toLowerCase();
                        if (!key) return null;
                        let all = JSON.parse(localStorage.getItem('cbl_invoice_drafts_v1') || '{}');
                        return all[key] || null;
                    } catch (e) { return null; }
                }
                window.ambilDraftInvoiceLokalCBL = ambilDraftInvoiceLokalCBL;

                async function ambilDraftInvoiceCloudAtauLokalCBL(namaRelasi) {
                    let key = String(namaRelasi || '').split('-')[0].trim().toLowerCase();
                    if (!key) return null;
                    let localDraft = ambilDraftInvoiceLokalCBL(key);
                    if (navigator.onLine && typeof SUPA_URL !== 'undefined' && typeof SUPA_ANON_KEY !== 'undefined') {
                        try {
                            let res = await fetch(`${SUPA_URL}/rest/v1/app_inbox_logs?kategori=eq.DRAFT_INV&relasi=ilike.${encodeURIComponent(key)}&select=id,meta,created_at&order=created_at.desc&limit=1`, {
                                headers: { 'apikey': SUPA_ANON_KEY, 'Authorization': `Bearer ${SUPA_ANON_KEY}` }
                            });
                            if (res.ok) {
                                let rows = await res.json();
                                if (Array.isArray(rows) && rows.length > 0 && rows[0]?.meta?.noInv) {
                                    let cloudDraft = rows[0].meta;
                                    if (!localDraft || String(cloudDraft.savedAt || rows[0].created_at || '') >= String(localDraft.savedAt || '')) {
                                        return cloudDraft;
                                    }
                                }
                            }
                        } catch (e) {}
                    }
                    return localDraft;
                }
                window.ambilDraftInvoiceCloudAtauLokalCBL = ambilDraftInvoiceCloudAtauLokalCBL;

                function hapusDraftInvoiceLokalCBL(namaRelasi) {
                    try {
                        let key = String(namaRelasi || '').split('-')[0].trim().toLowerCase();
                        if (!key) return;
                        let all = JSON.parse(localStorage.getItem('cbl_invoice_drafts_v1') || '{}');
                        delete all[key];
                        localStorage.setItem('cbl_invoice_drafts_v1', JSON.stringify(all));
                        if (navigator.onLine && typeof SUPA_URL !== 'undefined' && typeof SUPA_ANON_KEY !== 'undefined') {
                            fetch(`${SUPA_URL}/rest/v1/app_inbox_logs?kategori=eq.DRAFT_INV&relasi=ilike.${encodeURIComponent(key)}`, {
                                method: 'DELETE',
                                headers: { 'apikey': SUPA_ANON_KEY, 'Authorization': `Bearer ${SUPA_ANON_KEY}` }
                            }).catch(() => {});
                        }
                    } catch (e) {}
                }
                window.hapusDraftInvoiceLokalCBL = hapusDraftInvoiceLokalCBL;

                // ==========================================
                // FITUR TOP KONSUMEN & PROPORSI PAKAN
                // ==========================================
                const PAKAN_COLOR_PALETTE = {
                    'Mako A-20': '#ea580c',          // Oranye
                    'Mako S-20': '#2563eb',          // Biru
                    'Mako C-20': '#0284c7',          // Biru Langit
                    'Silase Jagung Manis': '#65a30d', // Hijau Limau
                    'Silase Jagung': '#65a30d',
                    'Pongkol Singkong': '#d97706',    // Amber / Kuning Tua
                    'Rapen Kedelai': '#9333ea',       // Ungu
                    'Mako SP-15': '#78350f',          // Coklat
                    'Kopra': '#0d9488',               // Teal
                    'Mako KF3': '#e11d48',            // Rose
                    'KFZS': '#4338ca',                // Indigo
                    'Mix Calf': '#059669',            // Hijau Zamrud
                    'Lainnya': '#94a3b8'              // Abu-abu
                };

                function getPakanColor(name, idx) {
                    if (!name) return '#94a3b8';
                    let clean = name.trim().toLowerCase();
                    for (let k in PAKAN_COLOR_PALETTE) {
                        if (clean.includes(k.toLowerCase())) return PAKAN_COLOR_PALETTE[k];
                    }
                    const fallback = ['#10b981', '#f59e0b', '#6366f1', '#ec4899', '#14b8a6', '#8b5cf6', '#f97316', '#06b6d4'];
                    return fallback[(idx || 0) % fallback.length];
                }

                window.currentTopLimit = 5;
                window.currentTopSort = 'omzet'; // 'omzet' | 'volume'
                window.currentTopSearch = '';
                window.currentTopViewMode = 'konsumen'; // 'konsumen' | 'alamat'
                window.currentTopAlamatFilter = 'ALL';
                window.currentTopPakanFilters = new Set();
                window.expandedTopKonsumen = new Set();
                window.currentDisplayedTopKonsumen = [];

                if (!window._topPakanDocListenerBound) {
                    window._topPakanDocListenerBound = true;
                    document.addEventListener('click', function (e) {
                        let wrap = document.getElementById('top-pakan-dropdown-wrap');
                        let pop = document.getElementById('popover-top-pakan');
                        if (pop && !pop.classList.contains('hidden') && wrap && !wrap.contains(e.target)) {
                            pop.classList.add('hidden');
                        }
                    });
                }

                window.toggleTopPakanPopover = function (e) {
                    if (e) e.stopPropagation();
                    let pop = document.getElementById('popover-top-pakan');
                    if (pop) pop.classList.toggle('hidden');
                };

                window.toggleTopPakanFilterOption = function (encodedName, isChecked) {
                    let pName = decodeURIComponent(encodedName || '');
                    if (!pName) return;
                    if (isChecked) window.currentTopPakanFilters.add(pName);
                    else window.currentTopPakanFilters.delete(pName);
                    renderTopKonsumenView();
                };

                window.clearTopPakanFilter = function () {
                    window.currentTopPakanFilters.clear();
                    renderTopKonsumenView();
                };

                function escapeTopHtml(str) {
                    return String(str == null ? '' : str)
                        .replace(/&/g, '&amp;')
                        .replace(/</g, '&lt;')
                        .replace(/>/g, '&gt;')
                        .replace(/"/g, '&quot;')
                        .replace(/'/g, '&#39;');
                }

                function normalizeRegionalAlamat(raw) {
                    let clean = String(raw == null ? '' : raw).replace(/\s+/g, ' ').trim();
                    if (!clean || clean === '-' || clean.toLowerCase() === 'null' || clean.toLowerCase() === 'undefined') {
                        return 'Alamat Belum Diisi';
                    }
                    return clean.split(' ').map(w => {
                        if (!w) return '';
                        if (w.length <= 3 && w === w.toUpperCase() && /^[A-Z0-9.\-]+$/.test(w)) return w;
                        return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
                    }).join(' ');
                }

                function getRelasiAlamatLookup() {
                    let lookup = {};
                    let sources = [];
                    try {
                        let cached = JSON.parse(localStorage.getItem('data_relasi_cbl') || '[]');
                        if (Array.isArray(cached)) sources.push(...cached);
                    } catch (e) { }
                    if (typeof globalRelasi !== 'undefined' && Array.isArray(globalRelasi)) {
                        sources.push(...globalRelasi);
                    }
                    sources.forEach(item => {
                        if (!item || !item.nama) return;
                        let key = String(item.nama).trim().toLowerCase();
                        let al = String(item.alamat || '').trim();
                        if (key && al && al !== '-') lookup[key] = al;
                    });
                    return lookup;
                }

                function resolveKonsumenAlamat(namaRelasi, fallbackAlamat, lookupObj) {
                    let lookup = lookupObj || getRelasiAlamatLookup();
                    let key = String(namaRelasi || '').trim().toLowerCase();
                    let chosen = (key && lookup[key]) ? lookup[key] : fallbackAlamat;
                    return normalizeRegionalAlamat(chosen);
                }

                function formatTopPct(pct) {
                    let val = Number(pct) || 0;
                    if (val <= 0) return '0%';
                    if (val < 1) return Math.max(val, 0.01).toFixed(2) + '%';
                    if (val > 99 && val < 100) return Math.min(val, 99.99).toFixed(2) + '%';
                    return val.toFixed(1) + '%';
                }

                window.setTopKonsumenMode = function (mode, btnEl) {
                    window.currentTopViewMode = (mode === 'alamat') ? 'alamat' : 'konsumen';
                    document.querySelectorAll('.btn-top-mode').forEach(b => {
                        b.style.background = 'transparent';
                        b.style.color = '#64748b';
                        b.style.fontWeight = '600';
                    });
                    if (btnEl) {
                        btnEl.style.background = '#1a5c40';
                        btnEl.style.color = '#fff';
                        btnEl.style.fontWeight = '700';
                    }
                    let searchEl = document.getElementById('input-top-search');
                    if (searchEl) {
                        searchEl.placeholder = window.currentTopViewMode === 'alamat' ? 'Cari alamat / konsumen...' : 'Cari relasi / alamat...';
                    }
                    let thEl = document.getElementById('th-top-entity');
                    if (thEl) {
                        thEl.textContent = window.currentTopViewMode === 'alamat' ? 'Wilayah / Alamat' : 'Nama Relasi';
                    }
                    renderTopKonsumenView();
                };

                window.setTopKonsumenAlamatFilter = function (alamatVal) {
                    window.currentTopAlamatFilter = alamatVal || 'ALL';
                    renderTopKonsumenView();
                };

                window.setTopKonsumenLimit = function (limit, btnEl) {
                    window.currentTopLimit = limit;
                    document.querySelectorAll('.btn-top-limit').forEach(b => {
                        b.style.background = 'transparent';
                        b.style.color = '#64748b';
                        b.style.fontWeight = '600';
                    });
                    if (btnEl) {
                        btnEl.style.background = '#8AA624';
                        btnEl.style.color = '#fff';
                        btnEl.style.fontWeight = '700';
                    }
                    renderTopKonsumenView();
                };

                window.setTopKonsumenSort = function (sortMode) {
                    window.currentTopSort = sortMode;
                    renderTopKonsumenView();
                };

                window.setTopKonsumenSearch = function (val) {
                    window.currentTopSearch = (val || '').trim().toLowerCase();
                    renderTopKonsumenView();
                };

                window.toggleExpandTopKonsumenIdx = function (idx) {
                    let k = window.currentDisplayedTopKonsumen ? window.currentDisplayedTopKonsumen[idx] : null;
                    if (!k) return;
                    let expandKey = (window.currentTopViewMode || 'konsumen') + '::' + k.n;
                    if (window.expandedTopKonsumen.has(expandKey)) {
                        window.expandedTopKonsumen.delete(expandKey);
                    } else {
                        window.expandedTopKonsumen.add(expandKey);
                    }
                    renderTopKonsumenView();
                };

                function populateTopAlamatDropdown(enrichedKonsumen) {
                    let sel = document.getElementById('select-top-alamat');
                    if (!sel) return;
                    let counts = {};
                    enrichedKonsumen.forEach(k => {
                        let al = k.alamat || 'Alamat Belum Diisi';
                        counts[al] = (counts[al] || 0) + 1;
                    });
                    let regions = Object.keys(counts).sort((a, b) => {
                        if (a === 'Alamat Belum Diisi') return 1;
                        if (b === 'Alamat Belum Diisi') return -1;
                        return a.localeCompare(b, 'id-ID');
                    });
                    let optsHtml = `<option value="ALL">Semua Wilayah (${regions.length})</option>`;
                    regions.forEach(r => {
                        optsHtml += `<option value="${escapeTopHtml(r)}">${escapeTopHtml(r)} (${counts[r]})</option>`;
                    });
                    sel.innerHTML = optsHtml;
                    if (window.currentTopAlamatFilter !== 'ALL' && !counts[window.currentTopAlamatFilter]) {
                        window.currentTopAlamatFilter = 'ALL';
                    }
                    sel.value = window.currentTopAlamatFilter;
                }

                function populateTopPakanFilterUI(enrichedKonsumen) {
                    let pakanTotals = {};
                    enrichedKonsumen.forEach(k => {
                        (k.items || []).forEach(it => {
                            if (!it || !it.name) return;
                            if (!pakanTotals[it.name]) pakanTotals[it.name] = { q: 0, o: 0 };
                            pakanTotals[it.name].q += Number(it.q) || 0;
                            pakanTotals[it.name].o += Number(it.o) || 0;
                        });
                    });

                    let allPakans = Object.keys(pakanTotals).sort((a, b) => (pakanTotals[b].q - pakanTotals[a].q) || a.localeCompare(b, 'id-ID'));

                    // Bersihkan pilihan pakan yang sudah tidak ada di periode aktif
                    Array.from(window.currentTopPakanFilters).forEach(name => {
                        if (!pakanTotals[name]) window.currentTopPakanFilters.delete(name);
                    });

                    let selArr = Array.from(window.currentTopPakanFilters);
                    let btnEl = document.getElementById('btn-top-pakan-filter');
                    let lblEl = document.getElementById('label-top-pakan-filter');
                    let countInfoEl = document.getElementById('top-pakan-count-info');
                    if (lblEl) {
                        if (selArr.length === 0) lblEl.textContent = 'Semua Pakan';
                        else if (selArr.length === 1) lblEl.textContent = selArr[0];
                        else lblEl.textContent = `${selArr.length} Pakan Dipilih`;
                    }
                    if (btnEl) {
                        if (selArr.length > 0) {
                            btnEl.style.borderColor = '#8AA624';
                            btnEl.style.background = '#f7fee7';
                            btnEl.style.color = '#365314';
                            btnEl.style.fontWeight = '700';
                        } else {
                            btnEl.style.borderColor = '#cbd5e1';
                            btnEl.style.background = '#fff';
                            btnEl.style.color = '#334155';
                            btnEl.style.fontWeight = '600';
                        }
                    }
                    if (countInfoEl) {
                        countInfoEl.textContent = selArr.length > 0
                            ? `${selArr.length} Jenis Pakan Aktif`
                            : `Semua Jenis Pakan (${allPakans.length})`;
                    }

                    let listEl = document.getElementById('list-top-pakan-checks');
                    if (!listEl) return;
                    if (allPakans.length === 0) {
                        listEl.innerHTML = `<div style="font-size:11px; color:#94a3b8; padding:6px;">Belum ada data jenis pakan.</div>`;
                        return;
                    }

                    let nf = new Intl.NumberFormat('id-ID');
                    listEl.innerHTML = allPakans.map((pName, idx) => {
                        let checked = window.currentTopPakanFilters.has(pName);
                        let color = getPakanColor(pName, idx);
                        let encoded = encodeURIComponent(pName);
                        return `
                            <label style="display:flex; align-items:center; justify-content:space-between; gap:6px; padding:5px 7px; border-radius:6px; cursor:pointer; font-size:11px; background:${checked ? '#f7fee7' : 'transparent'}; border:1px solid ${checked ? '#bef264' : 'transparent'};">
                                <span style="display:flex; align-items:center; gap:6px; min-width:0;">
                                    <input type="checkbox" ${checked ? 'checked' : ''} onchange="toggleTopPakanFilterOption('${encoded}', this.checked)" style="cursor:pointer; accent-color:#65a30d;">
                                    <span style="width:8px; height:8px; border-radius:50%; background:${color}; flex-shrink:0;"></span>
                                    <span style="font-weight:${checked ? '700' : '500'}; color:#0f172a; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeTopHtml(pName)}</span>
                                </span>
                                <span style="font-size:10px; color:#64748b; flex-shrink:0;">${nf.format(pakanTotals[pName].q)} Kg</span>
                            </label>
                        `;
                    }).join('');
                }

                function applyPakanFilterToEntity(entity, selectedSet, hasFilter, sortMode) {
                    let totalAllKg = Number(entity.q) || 0;
                    let totalAllOmzet = Number(entity.v) || 0;

                    if (!hasFilter) {
                        let normalizedItems = (entity.items || []).map(it => ({
                            ...it,
                            pctOfTotal: Number(it.pct) || 0,
                            pctOfSelected: Number(it.pct) || 0
                        }));
                        return {
                            ...entity,
                            totalAllKg,
                            totalAllOmzet,
                            penetrationPct: 100,
                            isPakanFiltered: false,
                            items: normalizedItems
                        };
                    }

                    let matchedRaw = (entity.items || []).filter(it => selectedSet.has(it.name));
                    let selKg = 0, selOmzet = 0;
                    matchedRaw.forEach(it => {
                        selKg += Number(it.q) || 0;
                        selOmzet += Number(it.o) || 0;
                    });
                    if (selKg <= 0 && selOmzet <= 0) return null;

                    let matchedItems = matchedRaw.map(it => {
                        let iq = Number(it.q) || 0;
                        return {
                            name: it.name,
                            q: iq,
                            o: Number(it.o) || 0,
                            pct: totalAllKg > 0 ? (iq / totalAllKg * 100) : 0,
                            pctOfTotal: totalAllKg > 0 ? (iq / totalAllKg * 100) : 0,
                            pctOfSelected: selKg > 0 ? (iq / selKg * 100) : 0
                        };
                    }).sort((a, b) => b.q - a.q);

                    let out = {
                        ...entity,
                        q: selKg,
                        v: selOmzet,
                        totalAllKg,
                        totalAllOmzet,
                        penetrationPct: totalAllKg > 0 ? (selKg / totalAllKg * 100) : 0,
                        isPakanFiltered: true,
                        items: matchedItems
                    };

                    if (Array.isArray(entity.consumers)) {
                        let filteredConsumers = entity.consumers
                            .map(c => applyPakanFilterToEntity(c, selectedSet, true, sortMode))
                            .filter(Boolean)
                            .sort((a, b) => sortMode === 'volume' ? (b.q - a.q) : (b.v - a.v));
                        out.totalRegionConsumers = entity.consumerCount || entity.consumers.length;
                        out.consumers = filteredConsumers;
                        out.consumerCount = filteredConsumers.length;
                    }

                    return out;
                }

                function buildTopAlamatGroups(konsumenList, sortMode) {
                    let regMap = {};
                    konsumenList.forEach(k => {
                        let al = k.alamat || 'Alamat Belum Diisi';
                        if (!regMap[al]) {
                            regMap[al] = {
                                n: al,
                                alamat: al,
                                v: 0,
                                q: 0,
                                ongkir: 0,
                                itemsMap: {},
                                consumers: []
                            };
                        }
                        let g = regMap[al];
                        g.v += Number(k.v) || 0;
                        g.q += Number(k.q) || 0;
                        g.ongkir += Number(k.ongkir) || 0;
                        g.consumers.push({
                            n: k.n,
                            q: Number(k.q) || 0,
                            v: Number(k.v) || 0,
                            ongkir: Number(k.ongkir) || 0,
                            items: k.items || []
                        });
                        (k.items || []).forEach(it => {
                            if (!g.itemsMap[it.name]) g.itemsMap[it.name] = { q: 0, o: 0 };
                            g.itemsMap[it.name].q += Number(it.q) || 0;
                            g.itemsMap[it.name].o += Number(it.o) || 0;
                        });
                    });

                    return Object.values(regMap).map(g => {
                        let itemsArr = Object.keys(g.itemsMap).map(pName => ({
                            name: pName,
                            q: g.itemsMap[pName].q,
                            o: g.itemsMap[pName].o,
                            pct: g.q > 0 ? (g.itemsMap[pName].q / g.q * 100) : 0
                        })).sort((a, b) => b.q - a.q);

                        let sortedConsumers = [...g.consumers].sort((a, b) => {
                            return sortMode === 'volume' ? (b.q - a.q) : (b.v - a.v);
                        });

                        return {
                            n: g.n,
                            alamat: g.alamat,
                            v: g.v,
                            q: g.q,
                            ongkir: g.ongkir,
                            consumerCount: sortedConsumers.length,
                            totalRegionConsumers: sortedConsumers.length,
                            consumers: sortedConsumers,
                            items: itemsArr
                        };
                    });
                }

                function getProcessedTopViewState() {
                    let rawList = window.allTopKonsumenData || [];
                    let lookup = getRelasiAlamatLookup();
                    let enriched = rawList.map(k => ({
                        ...k,
                        alamat: resolveKonsumenAlamat(k.n, k.alamat, lookup)
                    }));

                    populateTopAlamatDropdown(enriched);
                    populateTopPakanFilterUI(enriched);

                    let mode = window.currentTopViewMode || 'konsumen';
                    let sortMode = window.currentTopSort || 'omzet';
                    let alamatFilter = window.currentTopAlamatFilter || 'ALL';
                    let search = window.currentTopSearch || '';
                    let pakanSet = window.currentTopPakanFilters || new Set();
                    let hasPakanFilter = pakanSet.size > 0;
                    let selectedPakans = Array.from(pakanSet);

                    let byAlamat = (alamatFilter !== 'ALL')
                        ? enriched.filter(k => k.alamat === alamatFilter)
                        : enriched;

                    let dataset;
                    if (mode === 'alamat') {
                        let fullRegions = buildTopAlamatGroups(byAlamat, sortMode)
                            .map(g => applyPakanFilterToEntity(g, pakanSet, hasPakanFilter, sortMode))
                            .filter(Boolean);
                        dataset = search
                            ? fullRegions.filter(g =>
                                (g.n || '').toLowerCase().includes(search) ||
                                (g.consumers || []).some(c => (c.n || '').toLowerCase().includes(search))
                            )
                            : fullRegions;
                    } else {
                        let pakanFilteredKonsumen = byAlamat
                            .map(k => applyPakanFilterToEntity(k, pakanSet, hasPakanFilter, sortMode))
                            .filter(Boolean);
                        dataset = search
                            ? pakanFilteredKonsumen.filter(k =>
                                (k.n || '').toLowerCase().includes(search) ||
                                (k.alamat || '').toLowerCase().includes(search)
                            )
                            : pakanFilteredKonsumen;
                    }

                    let fullSorted = [...dataset].sort((a, b) => {
                        return sortMode === 'volume' ? ((b.q || 0) - (a.q || 0)) : ((b.v || 0) - (a.v || 0));
                    });

                    let totalFilteredKg = 0, totalFilteredOmzet = 0, totalFilteredOngkir = 0, totalFilteredAllKg = 0;
                    fullSorted.forEach(item => {
                        totalFilteredKg += Number(item.q) || 0;
                        totalFilteredOmzet += Number(item.v) || 0;
                        totalFilteredOngkir += Number(item.ongkir) || 0;
                        totalFilteredAllKg += Number(item.totalAllKg) || 0;
                    });

                    let limit = window.currentTopLimit;
                    let displayed = (limit === 'ALL') ? fullSorted : fullSorted.slice(0, parseInt(limit) || 5);

                    let totalDisplayedKg = 0, totalDisplayedOmzet = 0, totalDisplayedOngkir = 0, totalDisplayedAllKg = 0;
                    displayed.forEach(item => {
                        totalDisplayedKg += Number(item.q) || 0;
                        totalDisplayedOmzet += Number(item.v) || 0;
                        totalDisplayedOngkir += Number(item.ongkir) || 0;
                        totalDisplayedAllKg += Number(item.totalAllKg) || 0;
                    });

                    return {
                        mode,
                        sortMode,
                        limit,
                        alamatFilter,
                        hasPakanFilter,
                        selectedPakans,
                        search,
                        totalFound: fullSorted.length,
                        fullSorted,
                        displayed,
                        totalFilteredKg,
                        totalFilteredOmzet,
                        totalFilteredOngkir,
                        totalFilteredAllKg,
                        totalDisplayedKg,
                        totalDisplayedOmzet,
                        totalDisplayedOngkir,
                        totalDisplayedAllKg
                    };
                }

                function renderTopKonsumenView() {
                    let tbody = document.querySelector('#table-top-konsumen tbody');
                    if (!tbody) return;

                    let nf = new Intl.NumberFormat('id-ID');
                    let state = getProcessedTopViewState();
                    let { mode, sortMode, limit, alamatFilter, hasPakanFilter, selectedPakans, totalFound, displayed, totalFilteredKg, totalFilteredOmzet, totalDisplayedKg, totalDisplayedOmzet, totalDisplayedOngkir, totalDisplayedAllKg } = state;

                    window.currentDisplayedTopKonsumen = displayed;

                    let thEl = document.getElementById('th-top-entity');
                    if (thEl) {
                        thEl.textContent = mode === 'alamat' ? 'Wilayah / Alamat' : 'Nama Relasi';
                    }

                    // 4. Update Header Card Title
                    let titleEl = document.getElementById('title-top-konsumen');
                    if (titleEl) {
                        let entityLabel = mode === 'alamat' ? 'Wilayah / Alamat' : 'Konsumen';
                        let labelLimit = (limit === 'ALL') ? `Semua ${entityLabel} (${totalFound})` : `Top ${limit} ${entityLabel}`;
                        let labelSort = (sortMode === 'volume') ? 'Volume Pakan (Kg)' : 'Omzet Pakan (Rp)';
                        let filterInfo = (alamatFilter !== 'ALL') ? ` • Wilayah: ${escapeTopHtml(alamatFilter)}` : '';
                        let pakanInfo = hasPakanFilter
                            ? ` • Pakan: ${selectedPakans.length === 1 ? escapeTopHtml(selectedPakans[0]) : selectedPakans.length + ' Dipilih'}`
                            : '';
                        titleEl.innerHTML = `${labelLimit} <span style="font-size:11px; font-weight:600; color:#888;">(Berdasarkan ${labelSort}${filterInfo}${pakanInfo})</span>`;
                    }

                    let summaryEl = document.getElementById('top-konsumen-summary');
                    if (displayed.length === 0) {
                        tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; padding:24px; color:#94a3b8;">Tidak ada data ${mode === 'alamat' ? 'wilayah' : 'konsumen'} yang sesuai filter.</td></tr>`;
                        let legEl = document.getElementById('top-konsumen-legend');
                        if (legEl) legEl.innerHTML = '';
                        if (summaryEl) summaryEl.innerHTML = `<span style="color:#94a3b8;">Menampilkan 0 data.</span>`;
                        return;
                    }

                    let pakanDiambilSet = new Map();
                    let html = "";

                    displayed.forEach((k, idx) => {
                        let rank = idx + 1;
                        let badgeRankStyle = "color:#64748b; font-weight:700;";
                        if (rank === 1) badgeRankStyle = "background:#fef3c7; color:#b45309; border:1px solid #fde68a; font-weight:800; border-radius:6px; padding:2px 7px;";
                        else if (rank === 2) badgeRankStyle = "background:#f1f5f9; color:#475569; border:1px solid #cbd5e1; font-weight:800; border-radius:6px; padding:2px 7px;";
                        else if (rank === 3) badgeRankStyle = "background:#ffedd5; color:#c2410c; border:1px solid #fed7aa; font-weight:800; border-radius:6px; padding:2px 7px;";

                        let shareMetricPct = sortMode === 'volume'
                            ? (totalFilteredKg > 0 ? (k.q / totalFilteredKg * 100) : 0)
                            : (totalFilteredOmzet > 0 ? (k.v / totalFilteredOmzet * 100) : 0);

                        // Segment progress bar & chip proporsi pakan (Opsi A saat filter pakan aktif: bar proporsi vs total semua pakan wilayah/konsumen)
                        let segmentsHtml = "";
                        let chipsHtml = "";
                        (k.items || []).forEach((it, i) => {
                            let color = getPakanColor(it.name, i);
                            pakanDiambilSet.set(it.name, color);

                            let barPct = k.isPakanFiltered ? (it.pctOfTotal || 0) : (it.pct || 0);
                            if (barPct > 0) {
                                let titleTxt = k.isPakanFiltered
                                    ? `${escapeTopHtml(it.name)}: ${nf.format(it.q)} Kg (${formatTopPct(barPct)} dari total ${nf.format(k.totalAllKg)} Kg)`
                                    : `${escapeTopHtml(it.name)}: ${nf.format(it.q)} Kg (${formatTopPct(barPct)})`;
                                segmentsHtml += `<div style="width:${barPct}%; background:${color}; height:100%;" title="${titleTxt}"></div>`;
                            }
                            if (i < 3) {
                                let chipSuffix = k.isPakanFiltered ? `${formatTopPct(barPct)} <span style="color:#94a3b8; font-weight:500;">dr total</span>` : formatTopPct(barPct);
                                chipsHtml += `<span style="display:inline-flex; align-items:center; gap:3px; font-size:10px; color:#475569; background:#f8fafc; border:1px solid #e2e8f0; border-radius:4px; padding:1px 5px;"><span style="width:6px; height:6px; border-radius:50%; background:${color}; flex-shrink:0;"></span><b>${escapeTopHtml(it.name)}:</b> ${chipSuffix}</span>`;
                            }
                        });

                        if ((k.items || []).length > 3) {
                            chipsHtml += `<span style="font-size:9.5px; color:#94a3b8; align-self:center;">+${k.items.length - 3} lagi</span>`;
                        }
                        if (k.isPakanFiltered) {
                            chipsHtml += `<span style="display:inline-flex; align-items:center; gap:3px; font-size:9.5px; font-weight:700; color:#365314; background:#ecfccb; border:1px solid #bef264; border-radius:4px; padding:1px 5px;">Fokus: ${formatTopPct(k.penetrationPct)} (${nf.format(k.q)}/${nf.format(k.totalAllKg)} Kg)</span>`;
                        }

                        let expandKey = mode + '::' + k.n;
                        let isExpanded = window.expandedTopKonsumen.has(expandKey);
                        let chevronIcon = isExpanded ? 'expand_less' : 'expand_more';

                        let subMetaHtml = '';
                        if (mode === 'alamat') {
                            let cBadge = (k.isPakanFiltered && k.totalRegionConsumers && k.totalRegionConsumers !== k.consumerCount)
                                ? `${k.consumerCount}/${k.totalRegionConsumers} Konsumen`
                                : `${k.consumerCount} Konsumen`;
                            subMetaHtml = `<div style="display:flex; flex-wrap:wrap; align-items:center; gap:5px; margin-top:3px;">` +
                                `<span style="font-size:10px; font-weight:700; color:#15803d; background:#dcfce7; border:1px solid #bbf7d0; border-radius:4px; padding:1px 6px;">${cBadge}</span>` +
                                `<span style="font-size:10px; color:#64748b;">${k.isPakanFiltered ? 'Sebaran' : 'Porsi'}: <b>${formatTopPct(shareMetricPct)}</b></span>` +
                                `</div>`;
                        } else {
                            let isUnsetAlamat = !k.alamat || k.alamat === 'Alamat Belum Diisi';
                            subMetaHtml = `<div style="display:flex; flex-wrap:wrap; align-items:center; gap:4px; margin-top:2px; font-size:10.5px; color:${isUnsetAlamat ? '#94a3b8' : '#475569'};">` +
                                `<span class="material-symbols-outlined" style="font-size:12px; color:${isUnsetAlamat ? '#cbd5e1' : '#8AA624'};">location_on</span>` +
                                `<span>${escapeTopHtml(k.alamat || 'Alamat Belum Diisi')}</span>` +
                                `<span style="color:#cbd5e1;">•</span>` +
                                `<span style="font-size:10px; color:#64748b;">${k.isPakanFiltered ? 'Sebaran' : 'Porsi'}: <b>${formatTopPct(shareMetricPct)}</b></span>` +
                                `</div>`;
                        }

                        // Baris Utama Konsumen / Wilayah
                        html += `
                    <tr class="row-top-konsumen" onclick="toggleExpandTopKonsumenIdx(${idx})" style="cursor:pointer; border-bottom:1px solid #f1f5f9; transition:background 0.15s; ${isExpanded ? 'background:#f8fafc;' : ''}">
                        <td style="padding:10px 8px; vertical-align:middle; text-align:center;">
                            <span style="${badgeRankStyle}">#${rank}</span>
                        </td>
                        <td style="padding:10px 8px; vertical-align:middle;">
                            <div style="font-weight:750; color:#0f172a; font-size:12.5px;">${escapeTopHtml(k.n)}</div>
                            ${subMetaHtml}
                            <!-- Teks bantu tampilan HP -->
                            <div class="mobile-only-sub" style="font-size:11px; color:#64748b; margin-top:2px;">
                                ${nf.format(k.q)} Kg &nbsp;•&nbsp; <b style="color:#15803d;">Rp ${nf.format(k.v)}</b>
                            </div>
                        </td>
                        <td class="desktop-col-kg" style="padding:10px 8px; text-align:right; font-weight:700; color:#334155; vertical-align:middle;">
                            ${nf.format(k.q)} Kg
                        </td>
                        <td class="desktop-col-omzet" style="padding:10px 8px; text-align:right; font-weight:800; color:#15803d; vertical-align:middle;">
                            Rp ${nf.format(k.v)}
                        </td>
                        <td style="padding:10px 8px; vertical-align:middle; min-width:170px;">
                            <div style="display:flex; width:100%; height:9px; border-radius:5px; overflow:hidden; background:#e2e8f0; box-shadow:inset 0 1px 2px rgba(0,0,0,0.06); margin-bottom:4px;">
                                ${segmentsHtml || '<div style="width:100%; background:#e2e8f0;"></div>'}
                            </div>
                            <div style="display:flex; flex-wrap:wrap; gap:4px;">
                                ${chipsHtml || '<span style="font-size:10px; color:#94a3b8;">-</span>'}
                            </div>
                        </td>
                        <td style="padding:10px 4px; text-align:center; vertical-align:middle;">
                            <span class="material-symbols-outlined" style="font-size:18px; color:#64748b;">${chevronIcon}</span>
                        </td>
                    </tr>
                `;

                        // Baris Detail Akordeon
                        if (isExpanded) {
                            let itemBoxes = (k.items || []).map(it => {
                                let color = getPakanColor(it.name);
                                let subPct = k.isPakanFiltered
                                    ? `<span style="color:#64748b;">(${formatTopPct(it.pctOfTotal)} dr total${selectedPakans.length > 1 ? ` • ${formatTopPct(it.pctOfSelected)} dr pilihan` : ''})</span>`
                                    : `<span style="color:#64748b;">(${formatTopPct(it.pct)})</span>`;
                                return `
                            <div style="background:#ffffff; border:1px solid #e2e8f0; border-left:3px solid ${color}; border-radius:6px; padding:7px 10px;">
                                <div style="font-size:11px; font-weight:700; color:#0f172a; margin-bottom:2px;">${escapeTopHtml(it.name)}</div>
                                <div style="font-size:11px; color:#334155;">
                                    <b>${nf.format(it.q)} Kg</b> ${subPct}
                                </div>
                                <div style="font-size:11px; font-weight:700; color:#15803d; margin-top:1px;">
                                    Rp ${nf.format(it.o)}
                                </div>
                            </div>
                        `;
                            }).join('');

                            let regionalConsumersHtml = '';
                            if (mode === 'alamat' && Array.isArray(k.consumers) && k.consumers.length > 0) {
                                let cRows = k.consumers.map((c, cIdx) => {
                                    let cPct = sortMode === 'volume'
                                        ? (k.q > 0 ? (c.q / k.q * 100) : 0)
                                        : (k.v > 0 ? (c.v / k.v * 100) : 0);
                                    let cFocusNote = (c.isPakanFiltered && c.totalAllKg > 0)
                                        ? ` <span style="font-size:9.5px; color:#64748b;">(${formatTopPct(c.penetrationPct)} dr ${nf.format(c.totalAllKg)} Kg)</span>`
                                        : '';
                                    return `
                                    <tr style="border-bottom:1px solid #f1f5f9;">
                                        <td style="padding:5px 6px; color:#64748b; text-align:center;">${cIdx + 1}</td>
                                        <td style="padding:5px 6px; font-weight:600; color:#0f172a;">${escapeTopHtml(c.n)}${cFocusNote}</td>
                                        <td style="padding:5px 6px; text-align:right; color:#334155;">${nf.format(c.q)} Kg</td>
                                        <td style="padding:5px 6px; text-align:right; font-weight:700; color:#15803d;">Rp ${nf.format(c.v)}</td>
                                        <td style="padding:5px 6px; text-align:right; color:#64748b;">${formatTopPct(cPct)}</td>
                                    </tr>`;
                                }).join('');

                                regionalConsumersHtml = `
                                    <div style="margin-top:12px; padding-top:10px; border-top:1px solid #e2e8f0;">
                                        <div style="font-size:11px; font-weight:800; color:#1e293b; margin-bottom:6px; display:flex; align-items:center; gap:5px;">
                                            <span class="material-symbols-outlined" style="font-size:14px; color:#1a5c40;">group</span>
                                            Daftar Konsumen ${k.isPakanFiltered ? 'Pakan Terpilih ' : ''}di Wilayah ${escapeTopHtml(k.n)} (${k.consumerCount})
                                        </div>
                                        <div style="overflow-x:auto;">
                                            <table style="width:100%; border-collapse:collapse; font-size:11px; background:#f8fafc; border-radius:6px; overflow:hidden;">
                                                <thead>
                                                    <tr style="background:#eef2f6; color:#475569; border-bottom:1px solid #cbd5e1;">
                                                        <th style="padding:5px 6px; text-align:center; width:30px;">#</th>
                                                        <th style="padding:5px 6px; text-align:left;">Konsumen</th>
                                                        <th style="padding:5px 6px; text-align:right;">Volume</th>
                                                        <th style="padding:5px 6px; text-align:right;">Omzet Pakan</th>
                                                        <th style="padding:5px 6px; text-align:right;">Porsi Wilayah</th>
                                                    </tr>
                                                </thead>
                                                <tbody>${cRows}</tbody>
                                            </table>
                                        </div>
                                    </div>
                                `;
                            }

                            let totalVsNote = k.isPakanFiltered
                                ? `<div style="font-size:10px; color:#365314; background:#f7fee7; border:1px solid #bef264; border-radius:6px; padding:5px 8px; margin-bottom:8px;">` +
                                  `Fokus Pakan Terpilih: <b>${nf.format(k.q)} Kg</b> (<b>${formatTopPct(k.penetrationPct)}</b>) dari total seluruh pengambilan <b>${nf.format(k.totalAllKg)} Kg</b> (Rp ${nf.format(k.totalAllOmzet)}).` +
                                  `</div>`
                                : '';

                            html += `
                        <tr style="background:#f8fafc; border-bottom:2px solid #e2e8f0;">
                            <td colspan="6" style="padding:10px 14px;">
                                <div style="background:#ffffff; border:1px solid #e2e8f0; border-radius:10px; padding:12px 14px; box-shadow:0 1px 3px rgba(0,0,0,0.03);">
                                    <div style="display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:6px; margin-bottom:8px; border-bottom:1px solid #f1f5f9; padding-bottom:6px;">
                                        <div style="font-size:11.5px; font-weight:800; color:#0f172a;">
                                            Rincian Pakan ${mode === 'alamat' ? 'Wilayah' : ''}: <span style="color:#0284c7;">${escapeTopHtml(k.n)}</span>
                                        </div>
                                        <div style="font-size:10.5px; color:#64748b;">
                                            Total${k.isPakanFiltered ? ' Pilihan' : ''}: <b>${nf.format(k.q)} Kg</b> • Omzet: <b style="color:#15803d;">Rp ${nf.format(k.v)}</b>
                                        </div>
                                    </div>
                                    ${totalVsNote}
                                    <div style="display:grid; grid-template-columns:repeat(auto-fill, minmax(180px, 1fr)); gap:8px;">
                                        ${itemBoxes || '<div style="color:#94a3b8; font-size:11px;">Tidak ada rincian item.</div>'}
                                    </div>
                                    ${regionalConsumersHtml}
                                    ${k.ongkir > 0 ? `
                                        <div style="margin-top:8px; padding-top:6px; border-top:1px dashed #e2e8f0; font-size:10.5px; color:#64748b; display:flex; align-items:center; gap:4px;">
                                            <span class="material-symbols-outlined" style="font-size:14px; color:#0284c7;">local_shipping</span>
                                            <span>Transaksi ongkir terpisah: <b>Rp ${nf.format(k.ongkir)}</b> (tidak digabung ke omzet pakan).</span>
                                        </div>
                                    ` : ''}
                                </div>
                            </td>
                        </tr>
                    `;
                        }
                    });

                    tbody.innerHTML = html;

                    if (summaryEl) {
                        let shownLabel = displayed.length < totalFound
                            ? `Ditampilkan <b>${displayed.length}</b> dari <b>${totalFound}</b> ${mode === 'alamat' ? 'wilayah' : 'konsumen'}`
                            : `Total <b>${totalFound}</b> ${mode === 'alamat' ? 'wilayah' : 'konsumen'}`;
                        let shareKgPct = totalFilteredKg > 0 ? (totalDisplayedKg / totalFilteredKg * 100) : 0;
                        let shareOmzetPct = totalFilteredOmzet > 0 ? (totalDisplayedOmzet / totalFilteredOmzet * 100) : 0;
                        let pctNote = displayed.length < totalFound
                            ? ` <span style="color:#64748b; font-size:10px;">(${formatTopPct(shareKgPct)} Vol • ${formatTopPct(shareOmzetPct)} Omzet dari total filter)</span>`
                            : '';
                        let focusSummaryNote = hasPakanFilter && totalDisplayedAllKg > 0
                            ? `<span>Penetrasi: <b style="color:#365314;">${formatTopPct(totalDisplayedKg / totalDisplayedAllKg * 100)}</b> <span style="color:#64748b; font-weight:500;">(dr ${nf.format(totalDisplayedAllKg)} Kg)</span></span>`
                            : '';
                        summaryEl.innerHTML =
                            `<div>${shownLabel}${pctNote}</div>` +
                            `<div style="display:flex; flex-wrap:wrap; gap:10px; font-weight:700;">` +
                            `<span>Volume${hasPakanFilter ? ' Pilihan' : ''}: <b style="color:#0f172a;">${nf.format(totalDisplayedKg)} Kg</b></span>` +
                            `<span>Omzet${hasPakanFilter ? ' Pilihan' : ''}: <b style="color:#15803d;">Rp ${nf.format(totalDisplayedOmzet)}</b></span>` +
                            focusSummaryNote +
                            (totalDisplayedOngkir > 0 && !hasPakanFilter ? `<span>Ongkir: <b style="color:#0284c7;">Rp ${nf.format(totalDisplayedOngkir)}</b></span>` : '') +
                            `</div>`;
                    }

                    // Render Legend Warna Pakan
                    let legEl = document.getElementById('top-konsumen-legend');
                    if (legEl) {
                        let legHtml = '<span style="font-weight:700; color:#475569; margin-right:4px;">Keterangan Warna:</span>';
                        pakanDiambilSet.forEach((color, pName) => {
                            legHtml += `<span style="display:inline-flex; align-items:center; gap:3px; margin-right:8px;"><span style="width:8px; height:8px; border-radius:50%; background:${color};"></span>${escapeTopHtml(pName)}</span>`;
                        });
                        if (hasPakanFilter) {
                            legHtml += `<span style="display:inline-flex; align-items:center; gap:3px; margin-right:8px;"><span style="width:8px; height:8px; border-radius:50%; background:#e2e8f0;"></span>Pakan Lainnya (Pembanding Total)</span>`;
                        }
                        legEl.innerHTML = legHtml;
                    }
                }

                window.cetakLaporanTopKonsumen = function () {
                    if (!window.allTopKonsumenData || window.allTopKonsumenData.length === 0) {
                        alert("Tarik data Analytics terlebih dahulu sebelum mencetak laporan!");
                        return;
                    }

                    let state = getProcessedTopViewState();
                    if (!state.displayed || state.displayed.length === 0) {
                        alert("Tidak ada data yang ditampilkan untuk dicetak.");
                        return;
                    }

                    let btn = document.getElementById('btn-cetak-top-konsumen');
                    let oriHtml = btn ? btn.innerHTML : '';
                    if (btn) {
                        btn.disabled = true;
                        btn.innerHTML = `<span class="material-symbols-outlined icon-spin" style="font-size:14px;">sync</span> PDF...`;
                    }

                    const restoreBtn = () => {
                        if (btn) {
                            btn.disabled = false;
                            btn.innerHTML = oriHtml;
                        }
                    };

                    let nf = new Intl.NumberFormat('id-ID');
                    let bulanEl = document.getElementById('gl_bulan');
                    let tahunEl = document.getElementById('gl_tahun');
                    let textBulan = bulanEl && bulanEl.selectedIndex >= 0 ? bulanEl.options[bulanEl.selectedIndex].text : 'Semua Bulan';
                    let textTahun = tahunEl ? tahunEl.value : new Date().getFullYear();
                    let tglCetak = new Date().toLocaleDateString('id-ID', { day: '2-digit', month: 'long', year: 'numeric' });

                    let isAlamatMode = state.mode === 'alamat';
                    let judulLaporan = isAlamatMode
                        ? 'LAPORAN PENJUALAN & SEBARAN PAKAN PER WILAYAH'
                        : 'LAPORAN TOP KONSUMEN & PROPORSI PENJUALAN PAKAN';
                    let limitText = state.limit === 'ALL'
                        ? `Semua (${state.totalFound})`
                        : `Top ${Math.min(parseInt(state.limit) || 5, state.totalFound)} dari ${state.totalFound}`;
                    let sortText = state.sortMode === 'volume' ? 'Volume (Kg)' : 'Omzet Pakan (Rp)';
                    let filterWilayahText = state.alamatFilter !== 'ALL' ? state.alamatFilter : 'Semua Wilayah';
                    let filterPakanText = state.hasPakanFilter ? state.selectedPakans.join(', ') : 'Semua Pakan';
                    let searchNote = state.search ? ` | Pencarian: "${state.search}"` : '';

                    let denomKg = state.totalFilteredKg > 0 ? state.totalFilteredKg : 1;
                    let denomOmzet = state.totalFilteredOmzet > 0 ? state.totalFilteredOmzet : 1;

                    let rowsHtml = state.displayed.map((k, idx) => {
                        let rank = idx + 1;
                        let sharePct = state.sortMode === 'volume'
                            ? (k.q / denomKg * 100)
                            : (k.v / denomOmzet * 100);

                        let barSegs = '';
                        let itemsSummary = (k.items || []).map((it, i) => {
                            let color = getPakanColor(it.name, i);
                            let barPct = k.isPakanFiltered ? (it.pctOfTotal || 0) : (it.pct || 0);
                            if (barPct > 0) {
                                barSegs += `<div style="width:${barPct}%; background:${color}; height:100%;"></div>`;
                            }
                            let pctLabel = k.isPakanFiltered
                                ? `${formatTopPct(barPct)} dr total`
                                : formatTopPct(barPct);
                            return `<span style="display:inline-block; margin-right:6px; white-space:nowrap;"><span style="display:inline-block; width:6px; height:6px; border-radius:50%; background:${color}; margin-right:3px; vertical-align:middle;"></span><b>${escapeTopHtml(it.name)}</b>: ${nf.format(it.q)} Kg (${pctLabel})</span>`;
                        }).join('');

                        let focusPrintNote = k.isPakanFiltered
                            ? `<div style="font-size:7.8px; color:#365314; margin-top:2px;"><b>Fokus Terpilih:</b> ${formatTopPct(k.penetrationPct)} (${nf.format(k.q)} dari ${nf.format(k.totalAllKg)} Kg total ${isAlamatMode ? 'wilayah' : 'konsumen'})</div>`
                            : '';

                        let entitySub = isAlamatMode
                            ? `<div style="font-size:8px; color:#475569; margin-top:2px;">${k.consumerCount} Konsumen: ${escapeTopHtml((k.consumers || []).slice(0, 5).map(c => c.n).join(', '))}${k.consumers && k.consumers.length > 5 ? `, +${k.consumers.length - 5} lainnya` : ''}</div>`
                            : `<div style="font-size:8px; color:#64748b; margin-top:1px;">Wilayah: ${escapeTopHtml(k.alamat || 'Alamat Belum Diisi')}</div>`;

                        return `
                            <tr style="border-bottom:1px solid #cbd5e1; page-break-inside:avoid;">
                                <td style="padding:6px 5px; text-align:center; font-weight:bold; color:#334155; vertical-align:top;">#${rank}</td>
                                <td style="padding:6px 6px; vertical-align:top;">
                                    <div style="font-weight:bold; font-size:9.5px; color:#0f172a;">${escapeTopHtml(k.n)}</div>
                                    ${entitySub}
                                </td>
                                <td style="padding:6px 6px; text-align:right; font-weight:bold; color:#0f172a; vertical-align:top; white-space:nowrap;">${nf.format(k.q)} Kg</td>
                                <td style="padding:6px 6px; text-align:right; font-weight:bold; color:#15803d; vertical-align:top; white-space:nowrap;">Rp ${nf.format(k.v)}</td>
                                <td style="padding:6px 5px; text-align:right; color:#475569; vertical-align:top; white-space:nowrap;">${formatTopPct(sharePct)}</td>
                                <td style="padding:6px 6px; vertical-align:top;">
                                    <div style="display:flex; width:100%; height:6px; border-radius:3px; overflow:hidden; background:#e2e8f0; margin-bottom:3px;">
                                        ${barSegs || '<div style="width:100%; background:#e2e8f0;"></div>'}
                                    </div>
                                    <div style="font-size:8px; line-height:1.35; color:#334155;">${itemsSummary || '-'}</div>
                                    ${focusPrintNote}
                                </td>
                            </tr>
                        `;
                    }).join('');

                    let reportEl = document.createElement('div');
                    reportEl.style.width = '100%';
                    reportEl.style.maxWidth = '720px';
                    reportEl.style.boxSizing = 'border-box';
                    reportEl.style.padding = '14px 16px';
                    reportEl.style.background = '#ffffff';
                    reportEl.style.fontFamily = 'Arial, Helvetica, sans-serif';
                    reportEl.style.color = '#0f172a';

                    reportEl.innerHTML = `
                        <div style="display:flex; align-items:center; justify-content:space-between; border-bottom:2px solid #1a5c40; padding-bottom:8px; margin-bottom:10px;">
                            <div style="display:flex; align-items:center; gap:10px;">
                                <img src="https://raw.githubusercontent.com/wildansyif/pakan-cbl/2e732398572a6ac7d3512559c4344d40ab0902f9/Logo%20CBL.png" style="height:38px; width:auto;" alt="Logo CBL" />
                                <div>
                                    <div style="font-size:13px; font-weight:bold; color:#1a5c40; letter-spacing:0.3px;">PT. CITA BENGGALA LESTARI</div>
                                    <div style="font-size:8.5px; color:#334155; font-weight:bold;">Divisi Logistik & Distribusi Pakan Ternak</div>
                                    <div style="font-size:8px; color:#64748b;">Cikahuripan RT.04/RW.10, Kec. Lembang, Kab. Bandung Barat 40391</div>
                                </div>
                            </div>
                            <div style="text-align:right; font-size:8px; color:#475569;">
                                <div style="font-weight:bold; color:#0f172a; font-size:9px;">PERIODE: ${escapeTopHtml(textBulan)} ${escapeTopHtml(textTahun)}</div>
                                <div>Dicetak: ${escapeTopHtml(tglCetak)}</div>
                            </div>
                        </div>

                        <div style="text-align:center; margin-bottom:10px;">
                            <div style="font-size:12px; font-weight:bold; color:#0f172a; letter-spacing:0.4px;">${judulLaporan}</div>
                            <div style="font-size:8.5px; color:#475569; margin-top:2px;">
                                Tampilan: <b>${escapeTopHtml(limitText)}</b> | Urutan: <b>${escapeTopHtml(sortText)}</b> | Wilayah: <b>${escapeTopHtml(filterWilayahText)}</b> | Pakan: <b>${escapeTopHtml(filterPakanText)}</b>${escapeTopHtml(searchNote)}
                            </div>
                        </div>

                        <div style="display:flex; gap:8px; margin-bottom:10px;">
                            <div style="flex:1; background:#f8fafc; border:1px solid #cbd5e1; border-radius:6px; padding:6px 8px;">
                                <div style="font-size:8px; color:#64748b;">TOTAL DITAMPILKAN</div>
                                <div style="font-size:11px; font-weight:bold; color:#0f172a;">${state.displayed.length} ${isAlamatMode ? 'Wilayah' : 'Konsumen'}</div>
                            </div>
                            <div style="flex:1; background:#f8fafc; border:1px solid #cbd5e1; border-radius:6px; padding:6px 8px;">
                                <div style="font-size:8px; color:#64748b;">TOTAL VOLUME PAKAN</div>
                                <div style="font-size:11px; font-weight:bold; color:#0f172a;">${nf.format(state.totalDisplayedKg)} Kg</div>
                            </div>
                            <div style="flex:1; background:#f0fdf4; border:1px solid #86efac; border-radius:6px; padding:6px 8px;">
                                <div style="font-size:8px; color:#166534;">TOTAL OMZET PAKAN</div>
                                <div style="font-size:11px; font-weight:bold; color:#15803d;">Rp ${nf.format(state.totalDisplayedOmzet)}</div>
                            </div>
                            ${state.totalDisplayedOngkir > 0 ? `
                            <div style="flex:1; background:#eff6ff; border:1px solid #bfdbfe; border-radius:6px; padding:6px 8px;">
                                <div style="font-size:8px; color:#1d4ed8;">ONGKIR TERPISAH</div>
                                <div style="font-size:11px; font-weight:bold; color:#1e40af;">Rp ${nf.format(state.totalDisplayedOngkir)}</div>
                            </div>` : ''}
                        </div>

                        <table style="width:100%; border-collapse:collapse; font-size:9px; border:1px solid #94a3b8;">
                            <thead>
                                <tr style="background:#1a5c40; color:#ffffff;">
                                    <th style="padding:6px 5px; text-align:center; width:28px;">#</th>
                                    <th style="padding:6px 6px; text-align:left; width:155px;">${isAlamatMode ? 'Wilayah / Alamat' : 'Nama Relasi & Wilayah'}</th>
                                    <th style="padding:6px 6px; text-align:right; width:72px;">Total (Kg)</th>
                                    <th style="padding:6px 6px; text-align:right; width:92px;">Omzet Pakan</th>
                                    <th style="padding:6px 5px; text-align:right; width:44px;">Porsi</th>
                                    <th style="padding:6px 6px; text-align:left;">Komposisi Pengambilan Pakan</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${rowsHtml}
                            </tbody>
                            <tfoot>
                                <tr style="background:#f1f5f9; font-weight:bold; border-top:1.5px solid #0f172a; font-size:9px;">
                                    <td colspan="2" style="padding:6px 6px;">TOTAL (${state.displayed.length} ${isAlamatMode ? 'WILAYAH' : 'KONSUMEN'})</td>
                                    <td style="padding:6px 6px; text-align:right;">${nf.format(state.totalDisplayedKg)} Kg</td>
                                    <td style="padding:6px 6px; text-align:right; color:#15803d;">Rp ${nf.format(state.totalDisplayedOmzet)}</td>
                                    <td style="padding:6px 5px; text-align:right;">${formatTopPct(state.sortMode === 'volume' ? (state.totalDisplayedKg / denomKg * 100) : (state.totalDisplayedOmzet / denomOmzet * 100))}</td>
                                    <td style="padding:6px 6px; font-weight:normal; font-size:8px; color:#475569;">
                                        ${state.displayed.length < state.totalFound ? `Selisih ${state.totalFound - state.displayed.length} ${isAlamatMode ? 'wilayah' : 'konsumen'} lain tidak tercetak sesuai pilihan Top.` : 'Menampilkan seluruh data sesuai filter aktif.'}
                                    </td>
                                </tr>
                            </tfoot>
                        </table>

                        <div style="margin-top:22px; display:flex; justify-content:space-between; text-align:center; font-size:8.5px; color:#334155; page-break-inside:avoid;">
                            <div style="width:35%;">
                                <div>Disiapkan Oleh,</div>
                                <div style="margin-top:36px; font-weight:bold; border-bottom:1px solid #0f172a; display:inline-block; min-width:120px;">( Admin / Logistik Pakan )</div>
                            </div>
                            <div style="width:35%;">
                                <div>Mengetahui,</div>
                                <div style="margin-top:36px; font-weight:bold; border-bottom:1px solid #0f172a; display:inline-block; min-width:120px;">( Manajer Operasional )</div>
                            </div>
                        </div>
                    `;

                    let safePeriod = `${textBulan}_${textTahun}`.replace(/[^a-zA-Z0-9_-]/g, '_');
                    let filePrefix = isAlamatMode ? 'Laporan_Regional_Alamat' : 'Laporan_Top_Konsumen';
                    let filename = `${filePrefix}_${safePeriod}.pdf`;

                    if (typeof html2pdf !== 'undefined') {
                        document.body.appendChild(reportEl);
                        let opt = {
                            margin: [8, 8, 8, 8],
                            filename: filename,
                            image: { type: 'jpeg', quality: 0.98 },
                            html2canvas: { scale: 2, useCORS: true, logging: false },
                            jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' }
                        };
                        html2pdf().set(opt).from(reportEl).save().then(() => {
                            if (reportEl.parentNode) document.body.removeChild(reportEl);
                            restoreBtn();
                        }).catch(err => {
                            console.error('Gagal cetak PDF Top Konsumen:', err);
                            if (reportEl.parentNode) document.body.removeChild(reportEl);
                            restoreBtn();
                            alert('Gagal mengekspor PDF: ' + (err && err.message ? err.message : err));
                        });
                    } else {
                        restoreBtn();
                        let printWin = window.open('', '_blank', 'width=900,height=700');
                        if (printWin) {
                            printWin.document.write(
                                '<!DOCTYPE html><ht' + 'ml><he' + 'ad><title>' + escapeTopHtml(filename) +
                                '</title></he' + 'ad><bo' + 'dy style="margin:0; padding:12px;">' +
                                reportEl.outerHTML +
                                '</bo' + 'dy></ht' + 'ml>'
                            );
                            printWin.document.close();
                            printWin.focus();
                            setTimeout(() => { printWin.print(); }, 350);
                        } else {
                            alert('Popup diblokir browser dan library PDF belum termuat.');
                        }
                    }
                };

                function renderChartMix() {
                    if (!cacheDataGlobal) return;
                    let d = cacheDataGlobal;
                    let mode = document.querySelector('input[name="view_chart_mode"]:checked').value;
                    let nf = new Intl.NumberFormat('id-ID');
                    let labels = [], qtyData = [], omzetData = [], growthArr = [];

                    if (mode === 'mom') {
                        labels = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Ags", "Sep", "Okt", "Nov", "Des"];
                        qtyData = d.chartMix.qty;
                        omzetData = d.chartMix.omzet;
                    } else {
                        labels = ["Q1", "Q2", "Q3", "Q4"];
                        for (let i = 0; i < 4; i++) {
                            qtyData.push((d.chartMix.qty[i * 3] || 0) + (d.chartMix.qty[i * 3 + 1] || 0) + (d.chartMix.qty[i * 3 + 2] || 0));
                            omzetData.push((d.chartMix.omzet[i * 3] || 0) + (d.chartMix.omzet[i * 3 + 1] || 0) + (d.chartMix.omzet[i * 3 + 2] || 0));
                        }
                    }

                    let dtdMixInfo = (mode === 'mom' && d.growth && d.growth.chartMixDtd) ? d.growth.chartMixDtd : null;
                    for (let i = 0; i < labels.length; i++) {
                        if (dtdMixInfo && i === dtdMixInfo.monthIdx) {
                            growthArr.push(dtdMixInfo.pctDtd);
                        } else {
                            let curr = qtyData[i];
                            let prev = i === 0 ? 0 : qtyData[i - 1];
                            let pct = prev === 0 ? (curr > 0 ? 100 : 0) : ((curr - prev) / prev) * 100;
                            growthArr.push(pct);
                        }
                    }

                    let ctxMix = document.getElementById('chartMixGlobal').getContext('2d');
                    if (chMix) chMix.destroy();

                    chMix = new Chart(ctxMix, {
                        type: 'line',
                        data: {
                            labels: labels,
                            datasets: [
                                { type: 'line', label: 'Omzet (Rp)', data: omzetData, borderColor: 'rgba(219, 228, 201, 0.8)', backgroundColor: 'rgba(219, 228, 201, 0.4)', fill: true, tension: 0.4, pointRadius: 0, yAxisID: 'yOmzet', order: 3 },
                                { type: 'bar', label: 'Volume (Kg)', data: qtyData, backgroundColor: 'rgba(138, 166, 36, 0.8)', yAxisID: 'yQty', borderRadius: 4, order: 2 },
                                { type: 'line', label: 'Growth (%)', data: growthArr, borderColor: '#1b5e20', backgroundColor: '#1b5e20', tension: 0.1, borderWidth: 2, pointRadius: 3, yAxisID: 'yGrowth', order: 1 }
                            ]
                        },
                        options: {
                            responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
                            scales: {
                                yQty: { type: 'linear', position: 'left', ticks: { display: true, font: { size: 9 }, callback: (val) => val / 1000 + 't' }, beginAtZero: true },
                                yOmzet: { type: 'linear', position: 'right', grid: { drawOnChartArea: false }, ticks: { display: true, font: { size: 9 }, callback: (val) => val / 1000000 + ' Jt' }, beginAtZero: true },
                                yGrowth: { type: 'linear', position: 'right', display: false, min: -300, suggestedMax: 150 }
                            },
                            plugins: {
                                legend: { display: true, position: 'bottom', labels: { boxWidth: 10, font: { size: 9 } } },
                                datalabels: { display: false },
                                tooltip: {
                                    callbacks: {
                                        label: function (c) {
                                            if (c.dataset.yAxisID === 'yOmzet') return 'Omzet: Rp ' + nf.format(c.raw);
                                            if (c.dataset.yAxisID === 'yQty') return 'Volume: ' + nf.format(c.raw) + ' Kg';
                                            if (c.dataset.yAxisID === 'yGrowth') {
                                                let sign = c.raw > 0 ? '+' : '';
                                                if (dtdMixInfo && c.dataIndex === dtdMixInfo.monthIdx) {
                                                    let mtmSign = dtdMixInfo.pctMtm > 0 ? '+' : '';
                                                    return `Growth DtD (1-${dtdMixInfo.cutoffDay}): ${sign}${c.raw.toFixed(1)}% | MtM: ${mtmSign}${dtdMixInfo.pctMtm.toFixed(1)}%`;
                                                }
                                                return 'Growth MtM: ' + sign + c.raw.toFixed(1) + '%';
                                            }
                                            return '';
                                        }
                                    }
                                }
                            }
                        }
                    });
                }

                function renderLossGain(data, isFiltered) {
                    let card = document.getElementById('card-loss-gain'); if (!isFiltered) { card.classList.add('hidden'); return; } card.classList.remove('hidden');
                    globalLossGainData = data || []; document.getElementById('search-lg').value = ""; let totalGain = 0; let totalLoss = 0;
                    globalLossGainData.forEach(d => { if (d.diff > 0) { totalGain += d.diff; } else if (d.diff < 0) { totalLoss += Math.abs(d.diff); } });
                    document.getElementById('lg_total_gain').innerText = `+${new Intl.NumberFormat('id-ID').format(totalGain)}`; document.getElementById('lg_total_loss').innerText = `-${new Intl.NumberFormat('id-ID').format(totalLoss)}`;
                    let net = totalGain - totalLoss; let netEl = document.getElementById('lg_net_growth'); netEl.innerText = `${net >= 0 ? '+' : ''}${new Intl.NumberFormat('id-ID').format(net)} Kg`; netEl.style.color = net >= 0 ? '#8AA624' : '#FEA405';
                    filterLossGain();
                }

                function filterLossGain() {
                    let kw = document.getElementById('search-lg').value.toLowerCase(); let filtered = globalLossGainData.filter(d => d.relasi.toLowerCase().includes(kw));
                    let gains = []; let losses = []; filtered.forEach(d => { if (d.diff > 0) gains.push(d); else if (d.diff < 0) losses.push(d); });
                    gains.sort((a, b) => b.diff - a.diff); losses.sort((a, b) => a.diff - b.diff);
                    let limitGain = kw !== "" ? gains.length : 5; let limitLoss = kw !== "" ? losses.length : 5;
                    let buildList = (arr, isGain, limit) => { let html = ""; arr.slice(0, limit).forEach((item, idx) => { let color = isGain ? '#8AA624' : '#FEA405'; let sign = isGain ? '+' : ''; let rincian = item.items.map(it => { let itSign = it.diff > 0 ? '+' : ''; let itColor = it.diff > 0 ? '#8AA624' : (it.diff < 0 ? '#FEA405' : '#888'); return `<div style="display:flex; justify-content:space-between; font-size:9px; color:#666; margin-top:2px;"><span>- ${it.p}</span><span style="color:${itColor}; font-weight:bold;">${itSign}${new Intl.NumberFormat('id-ID').format(it.diff)}</span></div>`; }).join(''); html += `<div style="border:1px solid #DBE4C9; padding:5px; border-radius:5px; margin-bottom:5px; cursor:pointer; background:#fff;" onclick="toggleDetail('lg_${isGain ? 'g' : 'l'}_${idx}')"><div style="display:flex; justify-content:space-between; align-items:center;"><span style="font-size:10px; font-weight:bold; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; max-width:70px;">${item.relasi}</span><span style="font-size:11px; font-weight:bold; color:${color};">${sign}${new Intl.NumberFormat('id-ID').format(item.diff)}</span></div><div id="lg_${isGain ? 'g' : 'l'}_${idx}" class="hidden" style="margin-top:5px; border-top:1px dashed #DBE4C9; padding-top:5px;">${rincian}</div></div>`; }); return html || `<div style="text-align:center; font-size:10px; color:#888;">Nihil</div>`; };
                    document.getElementById('list_gain').innerHTML = buildList(gains, true, limitGain); document.getElementById('list_loss').innerHTML = buildList(losses, false, limitLoss);
                }

                function toggleDetail(id) { document.getElementById(id).classList.toggle('hidden'); }

                let periodeDeltaPiutang = 30; // Default 30 hari (opsi: 15 atau 30)
                let sortAgingMode = 'sisa'; // 'sisa' atau 'delta'

                function switchTabPiutang(tab) {
                    document.getElementById('tab-piutang-dashboard').classList.remove('active');
                    document.getElementById('tab-piutang-invoice').classList.remove('active');
                    document.getElementById('view-piutang-dashboard').classList.add('hidden');
                    document.getElementById('view-piutang-invoice').classList.add('hidden');

                    document.getElementById('tab-piutang-' + tab).classList.add('active');
                    document.getElementById('view-piutang-' + tab).classList.remove('hidden');

                    if (tab === 'dashboard' && typeof dataPiutangLokal !== 'undefined' && Object.keys(dataPiutangLokal).length > 0) {
                        renderAgingDashboard();
                    }
                }

                function setPeriodeDeltaPiutang(hari) {
                    window._customDeltaGlobal = null;
                    periodeDeltaPiutang = hari === 15 ? 15 : 30;
                    let btn15 = document.getElementById('btn-delta-15');
                    let btn30 = document.getElementById('btn-delta-30');
                    if (btn15 && btn30) {
                        btn15.style.background = periodeDeltaPiutang === 15 ? '#1a5c40' : 'transparent';
                        btn15.style.color = periodeDeltaPiutang === 15 ? '#fff' : '#64748b';
                        btn30.style.background = periodeDeltaPiutang === 30 ? '#1a5c40' : 'transparent';
                        btn30.style.color = periodeDeltaPiutang === 30 ? '#fff' : '#64748b';
                    }
                    renderAgingDashboard();
                }

                function toggleSortAgingPiutang() {
                    sortAgingMode = sortAgingMode === 'sisa' ? 'delta' : 'sisa';
                    let btnSort = document.getElementById('btn-sort-aging');
                    if (btnSort) {
                        btnSort.innerText = sortAgingMode === 'delta' ? 'Urut: Delta Terbesar' : 'Urut: Total Piutang';
                    }
                    renderAgingDashboard();
                }

                function getDeltaKonsumen(d, hari, namaKonsumen) {
                    if (window._customDeltaGlobal && namaKonsumen && window._customDeltaGlobal.map) {
                        return window._customDeltaGlobal.map[namaKonsumen] || { tagihan: 0, bayar: 0, net: 0, rawNet: 0 };
                    }
                    let key = hari === 15 ? 'd15' : 'd30';
                    let raw = (d && d.delta && d.delta[key]) ? d.delta[key] : { tagihan: 0, bayar: 0, net: 0 };
                    let rawNet = (raw.tagihan || 0) - (raw.bayar || 0);
                    let saldoAkhir = (d && d.total_sisa !== undefined) ? d.total_sisa : ((d && d.total) || 0);
                    let saldoAwal = saldoAkhir - rawNet;
                    let piutangAkhir = Math.max(0, saldoAkhir);
                    let piutangAwal = Math.max(0, saldoAwal);
                    let netEfektif = piutangAkhir - piutangAwal;
                    return { tagihan: raw.tagihan || 0, bayar: raw.bayar || 0, net: netEfektif, rawNet: rawNet };
                }

                let chartAgingPiutang;

                function simpanCachePiutang(data) {
                    try {
                        // Buat salinan ringkas tanpa data bloated (buang riwayat_all dan buang raw database row)
                        let slim = {};
                        for (let r in data) {
                            let item = data[r];
                            slim[r] = {
                                total_sisa: item.total_sisa,
                                alamat: item.alamat || "-",
                                total_telat: item.total_telat,
                                total_sehat: item.total_sehat,
                                aging: item.aging,
                                delta: item.delta,
                                dates: item.dates,
                                riwayat: (item.riwayat || []).map(b => ({
                                    tgl: b.tgl,
                                    nominal: b.nominal,
                                    sisaBayar: b.sisaBayar,
                                    metode: b.metode,
                                    pakanRetur: b.pakanRetur,
                                    detailPotongan: b.detailPotongan,
                                    isTunaiLangsung: b.isTunaiLangsung,
                                    isTarikDeposit: b.isTarikDeposit,
                                    bukti_url: b.bukti_url
                                }))
                            };
                        }
                        localStorage.removeItem('piutang_ptcbl_cache');
                        localStorage.setItem('piutang_ptcbl_cache', JSON.stringify(slim));
                    } catch (err) {
                        console.warn("Storage quota exceeded saat simpan piutang cache. Membersihkan cache lama...", err);
                        try {
                            localStorage.removeItem('data_relasi_cbl');
                            let minimal = {};
                            for (let r in data) {
                                let item = data[r];
                                if (Math.abs(item.total_sisa || 0) > 0.01 || (item.aging && item.aging.total_telat > 0) || Object.keys(item.dates || {}).length > 0) {
                                    minimal[r] = {
                                        total_sisa: item.total_sisa,
                                        alamat: item.alamat || "-",
                                        total_telat: item.total_telat,
                                        total_sehat: item.total_sehat,
                                        aging: item.aging,
                                        delta: item.delta,
                                        dates: item.dates,
                                        riwayat: (item.riwayat || []).slice(0, 3).map(b => ({
                                            tgl: b.tgl,
                                            nominal: b.nominal,
                                            sisaBayar: b.sisaBayar,
                                            metode: b.metode,
                                            pakanRetur: b.pakanRetur,
                                            detailPotongan: b.detailPotongan
                                        }))
                                    };
                                }
                            }
                            localStorage.removeItem('piutang_ptcbl_cache');
                            localStorage.setItem('piutang_ptcbl_cache', JSON.stringify(minimal));
                        } catch (err2) {
                            console.warn("localStorage penuh. Data piutang tetap aktif di memori sesi saat ini.", err2);
                        }
                    }
                }

                function tarikDataPiutang(forceSync = false) {
                    let cached = localStorage.getItem('piutang_ptcbl_cache');
                    if (cached && !forceSync) {
                        try {
                            let parsedCache = JSON.parse(cached);
                            let keysCache = Object.keys(parsedCache || {});
                            let hasDeltaCache = keysCache.length === 0 || keysCache.some(k => parsedCache[k] && parsedCache[k].delta);
                            dataPiutangLokal = parsedCache;
                            renderAgingDashboard();
                            renderListPiutang();
                            if (hasDeltaCache || !navigator.onLine) return;
                        } catch (e) {
                            console.warn("Gagal parse cache piutang, reload dari server...", e);
                        }
                    }

                    let btn = document.getElementById('btn-sync-piutang');
                    if (btn) btn.innerHTML = `<span class="material-symbols-outlined icon-spin" style="font-size:18px;">sync</span>`;
                    document.getElementById('piutang-loader').classList.remove('hidden');

                    if (!navigator.onLine) {
                        if (!cached) alert("Wajib online untuk tarik data pertama kali!");
                        return;
                    }

                    Promise.all([
                        fetchSupabaseAll(`${SUPA_URL}/rest/v1/view_rekap_piutang?select=*`),
                        fetchSupabaseAll(`${SUPA_URL}/rest/v1/view_mutasi_piutang_detail?order=tanggal.asc`)
                    ])
                        .then(([rekapData, mutasiData]) => {
                            document.getElementById('piutang-loader').classList.add('hidden');
                            if (btn) btn.innerHTML = `<span class="material-symbols-outlined" style="font-size:18px;">sync</span>`;

                            if (rekapData.error) throw new Error(rekapData.message);
                            if (mutasiData.error) throw new Error(mutasiData.message);

                            let serverData = {};
                            let mutasiGrouped = {};

                            mutasiData.forEach(row => {
                                let r = row.relasi;
                                if (!mutasiGrouped[r]) mutasiGrouped[r] = { tagihan: [], bayar: [] };

                                let namaPkn = row.pakan_kategori || 'Pakan';
                                let statusMutasi = String(row.status || "").toLowerCase();
                                let jenisMutasi = String(row.jenis_mutasi || "").toLowerCase();
                                let ketMutasi = String(row.keterangan || "").toLowerCase();

                                let nominalUniversal = parseFloat(row.nominal) || parseFloat(row.tagihan) || parseFloat(row.pembayaran) || 0;
                                let qtyFisik = parseFloat(row.qty) || 0;

                                let isBayar = jenisMutasi === "pembayaran" || namaPkn.toLowerCase().includes("bayar");
                                let isReturBarang = (jenisMutasi === "retur barang") || statusMutasi.includes('retur') || (isBayar && qtyFisik > 0 && !namaPkn.toLowerCase().includes("bayar"));

                                // 🔥 KONSEP NOTA KREDIT: Retur masuk keranjang Uang Masuk
                                if (isBayar || isReturBarang) {
                                    let isTunaiLangsung = namaPkn.toLowerCase().includes('bayar tunai');
                                    let metodeBayar = isReturBarang ? "Retur Barang" : (row.metode || "Cash");
                                    let nominalMasuk = Math.abs(nominalUniversal);

                                    mutasiGrouped[r].bayar.push({
                                        tgl: row.tanggal,
                                        sisaBayar: nominalMasuk,
                                        nominal: nominalMasuk,
                                        detailPotongan: [],
                                        bukti_url: row.bukti_url,
                                        isTunaiLangsung: isTunaiLangsung && !isReturBarang,
                                        metode: metodeBayar,
                                        pakanRetur: isReturBarang ? namaPkn : "", // Simpan nama pakan untuk UI
                                        raw: row
                                    });
                                }
                                else {
                                    let nominalTagihan = Math.abs(nominalUniversal);
                                    let qtyTagihan = Math.abs(qtyFisik);

                                    let isTarikDeposit = namaPkn.toLowerCase().includes('tarik deposit') || jenisMutasi.includes('tarik deposit') || statusMutasi.includes('tarik deposit') || ketMutasi.includes('tarik deposit');
                                    let namaPakanInvoice = namaPkn;

                                    if (isTarikDeposit) {
                                        namaPakanInvoice = "Tarik Deposit / Penyesuaian Kas";
                                        qtyTagihan = 0;
                                        row.satuan = "-";
                                    }

                                    mutasiGrouped[r].tagihan.push({
                                        tgl: row.tanggal, pakan: namaPakanInvoice, qty: qtyTagihan,
                                        satuan: row.satuan || 'Kg', harga_satuan: parseFloat(row.harga_satuan) || (qtyTagihan > 0 ? Math.round(nominalTagihan / qtyTagihan) : 0), nominal: nominalTagihan, terbayar: 0, raw: row
                                    });
                                }
                            });

                            rekapData.forEach(d => {
                                let rLower = String(d.relasi || '').toLowerCase().trim();
                                let relMatchObj = (Array.isArray(globalRelasi) ? globalRelasi : []).find(r => (r.nama || '').toLowerCase() === rLower);
                                let isRelKonsumen = relMatchObj && relMatchObj.kategori && (
                                    relMatchObj.kategori.toLowerCase() === 'konsumen' || 
                                    relMatchObj.kategori.toLowerCase() === 'peternak' || 
                                    relMatchObj.kategori.toLowerCase() === 'mitra'
                                );
                                let kelompokSapi = ['bx', 'domba', 'rd', 'rl', 'darbun', 'laktasi', 'kapalang', 'dewasa', 'jantan', 'pedet', 'kerbau', 'bunting', 'kambing'];
                                if (!isRelKonsumen && (rLower === 'kandang' || rLower === 'kandang pm' || rLower === 'kandang spn' || rLower === 'kandang rph' || rLower === 'pm' || rLower === 'spn' || rLower === 'rph' || rLower === 'cibulakan' || rLower.includes('pembibitan') || kelompokSapi.includes(rLower))) return;

                                let namaRelasi = d.relasi;
                                let sisaPiutangDB = parseFloat(d.sisa_piutang);

                                serverData[namaRelasi] = {
                                    total_sisa: sisaPiutangDB, alamat: d.alamat || "-", isLoaded: true, dates: {}, riwayat: [],
                                    aging: { sehat: 0, t15: 0, t30: 0, t60: 0, total_telat: 0 },
                                    delta: {
                                        d15: { tagihan: 0, bayar: 0, net: 0 },
                                        d30: { tagihan: 0, bayar: 0, net: 0 }
                                    }
                                };

                                if (mutasiGrouped[namaRelasi]) {
                                    let listTagihan = mutasiGrouped[namaRelasi].tagihan;
                                    let listBayar = mutasiGrouped[namaRelasi].bayar;

                                    // Hitung Delta Piutang (15 Hari & 30 Hari terakhir) dari mutasi lengkap
                                    let todayDelta = new Date(); todayDelta.setHours(0, 0, 0, 0);
                                    let hitungUmurHari = (tglStr) => {
                                        let p = String(tglStr || '').split('-');
                                        if (p.length !== 3) return 9999;
                                        let dt = new Date(p[0], p[1] - 1, p[2]);
                                        dt.setHours(0, 0, 0, 0);
                                        return Math.floor((todayDelta.getTime() - dt.getTime()) / (1000 * 60 * 60 * 24));
                                    };
                                    listTagihan.forEach(item => {
                                        let umur = hitungUmurHari(item.tgl);
                                        if (umur <= 15) serverData[namaRelasi].delta.d15.tagihan += item.nominal;
                                        if (umur <= 30) serverData[namaRelasi].delta.d30.tagihan += item.nominal;
                                    });
                                    listBayar.forEach(item => {
                                        let umur = hitungUmurHari(item.tgl);
                                        if (umur <= 15) serverData[namaRelasi].delta.d15.bayar += item.nominal;
                                        if (umur <= 30) serverData[namaRelasi].delta.d30.bayar += item.nominal;
                                    });
                                    serverData[namaRelasi].delta.d15.net = serverData[namaRelasi].delta.d15.tagihan - serverData[namaRelasi].delta.d15.bayar;
                                    serverData[namaRelasi].delta.d30.net = serverData[namaRelasi].delta.d30.tagihan - serverData[namaRelasi].delta.d30.bayar;

                                    let groupedNota = {};
                                    listTagihan.forEach(item => {
                                        // 🔥 TAMBAHAN: Buat wadah potonganMasuk untuk menyimpan riwayat DP di dalam nota
                                        if (!groupedNota[item.tgl]) groupedNota[item.tgl] = { tgl: item.tgl, totalTagihan: 0, terbayar: 0, items: [], potonganMasuk: [] };
                                        groupedNota[item.tgl].totalTagihan += item.nominal;
                                        groupedNota[item.tgl].items.push({ pakan: item.pakan, qty: item.qty, harga_satuan: item.harga_satuan, nominal: item.nominal, satuan: item.satuan });
                                    });
                                    let arrNota = Object.values(groupedNota).sort((a, b) => new Date(a.tgl) - new Date(b.tgl));

                                    // 🔥 PERSIAPAN: MENGHITUNG HUTANG LAMA (TERSEMBUNYI)
                                    let sumTagihanLayar = 0;
                                    arrNota.forEach(n => { sumTagihanLayar += n.totalTagihan; });
                                    let sumBayarLayar = 0;
                                    listBayar.forEach(b => { sumBayarLayar += b.nominal; });


                                    let sisaHutangTersembunyi = (sisaPiutangDB + sumBayarLayar) - sumTagihanLayar;
                                    if (sisaHutangTersembunyi < 0) sisaHutangTersembunyi = 0;

                                    // FASE 1: EXACT MATCHING (Khusus Bayar Tunai)
                                    for (let i = 0; i < listBayar.length; i++) {
                                        let uangMasuk = listBayar[i];
                                        if (uangMasuk.sisaBayar > 0 && uangMasuk.isTunaiLangsung) {
                                            let matchedNota = arrNota.find(n => n.tgl === uangMasuk.tgl && n.totalTagihan > 0 && n.terbayar === 0 && !n.isExactMatched);
                                            if (matchedNota) {
                                                let dipotong = Math.min(matchedNota.totalTagihan, uangMasuk.sisaBayar);
                                                let tglParts = matchedNota.tgl.split('-');
                                                let tglIndo = tglParts.length === 3 ? `${tglParts[2]}/${tglParts[1]}/${tglParts[0]}` : matchedNota.tgl;

                                                uangMasuk.detailPotongan.push({
                                                    tglNota: tglIndo, hutangSblm: matchedNota.totalTagihan, jumlah: dipotong, sisaAkhir: matchedNota.totalTagihan - dipotong, isTunai: true, items: matchedNota.items
                                                });
                                                if (!matchedNota.potonganMasuk) matchedNota.potonganMasuk = [];
                                                matchedNota.potonganMasuk.push({ nominal: dipotong, metode: uangMasuk.metode, pakanRetur: uangMasuk.pakanRetur, tglBayar: tglIndo });

                                                matchedNota.terbayar += dipotong;
                                                uangMasuk.sisaBayar -= dipotong;

                                                if (matchedNota.terbayar >= matchedNota.totalTagihan) matchedNota.isExactMatched = true;
                                            }
                                        }
                                    }

                                    // 🔥 FASE 1.1: PRIORITAS DISKON TANGGAL SAMA (SAME-DAY DISCOUNT MATCHING)
                                    for (let i = 0; i < listBayar.length; i++) {
                                        let uangMasuk = listBayar[i];
                                        let isDiskon = (parseFloat(uangMasuk.raw?.diskon) > 0) || String(uangMasuk.raw?.keterangan || '').toLowerCase().includes('diskon');
                                        if (uangMasuk.sisaBayar > 0 && isDiskon) {
                                            let matchedNota = arrNota.find(n => n.tgl === uangMasuk.tgl && (n.totalTagihan - n.terbayar) > 0);
                                            if (matchedNota) {
                                                let sisaNota = matchedNota.totalTagihan - matchedNota.terbayar;
                                                let dipotong = Math.min(sisaNota, uangMasuk.sisaBayar);
                                                let tglParts = matchedNota.tgl.split('-');
                                                let tglIndo = tglParts.length === 3 ? `${tglParts[2]}/${tglParts[1]}/${tglParts[0]}` : matchedNota.tgl;

                                                uangMasuk.detailPotongan.push({
                                                    tglNota: tglIndo, hutangSblm: sisaNota, jumlah: dipotong, sisaAkhir: sisaNota - dipotong, isDiskon: true, items: matchedNota.items
                                                });
                                                if (!matchedNota.potonganMasuk) matchedNota.potonganMasuk = [];
                                                matchedNota.potonganMasuk.push({ nominal: dipotong, metode: "Diskon", pakanRetur: "", tglBayar: tglIndo });

                                                matchedNota.terbayar += dipotong;
                                                uangMasuk.sisaBayar -= dipotong;

                                                if (matchedNota.terbayar >= matchedNota.totalTagihan) matchedNota.isExactMatched = true;
                                            }
                                        }
                                    }

                                    // 🔥 FASE 1.5: BAYAR TUNGGAKAN LAMA TERLEBIH DAHULU
                                    let idxBayarHidden = 0;
                                    while (sisaHutangTersembunyi > 0 && idxBayarHidden < listBayar.length) {
                                        let uangMasuk = listBayar[idxBayarHidden];
                                        if (uangMasuk.sisaBayar <= 0) { idxBayarHidden++; continue; }

                                        let dipotong = Math.min(sisaHutangTersembunyi, uangMasuk.sisaBayar);
                                        if (dipotong > 0) {
                                            uangMasuk.detailPotongan.push({
                                                tglNota: "Tunggakan Lama (Sblmnya)",
                                                hutangSblm: sisaHutangTersembunyi,
                                                jumlah: dipotong,
                                                sisaAkhir: sisaHutangTersembunyi - dipotong
                                            });
                                            uangMasuk.sisaBayar -= dipotong;
                                            sisaHutangTersembunyi -= dipotong;
                                        }
                                        if (uangMasuk.sisaBayar <= 0) idxBayarHidden++;
                                    }

                                    // ===============================================================
                                    // FASE 2 & 3 UNIFIED: REVERSE FIFO DELTA (SINKRONISASI MUTLAK)
                                    // ===============================================================
                                    let sumBayarSisa = 0;
                                    listBayar.forEach(b => { sumBayarSisa += b.sisaBayar; });

                                    let sisaUnpaidCurrent = sisaPiutangDB;
                                    for (let i = arrNota.length - 1; i >= 0; i--) {
                                        let nota = arrNota[i];
                                        if (nota.isExactMatched) {
                                            nota.sisaNyata = 0; nota.terbayar_display = nota.totalTagihan;
                                            continue;
                                        }
                                        if (sisaUnpaidCurrent >= nota.totalTagihan) {
                                            nota.sisaNyata = nota.totalTagihan; sisaUnpaidCurrent -= nota.totalTagihan;
                                        } else {
                                            nota.sisaNyata = Math.max(0, sisaUnpaidCurrent); sisaUnpaidCurrent = 0;
                                        }
                                        nota.terbayar_display = nota.totalTagihan - nota.sisaNyata;
                                    }

                                    let sisaUnpaidBefore = sisaPiutangDB + sumBayarSisa;
                                    for (let i = arrNota.length - 1; i >= 0; i--) {
                                        let nota = arrNota[i];
                                        if (nota.isExactMatched) { nota.sisaNyataBefore = 0; continue; }

                                        if (sisaUnpaidBefore >= nota.totalTagihan) {
                                            nota.sisaNyataBefore = nota.totalTagihan; sisaUnpaidBefore -= nota.totalTagihan;
                                        } else {
                                            nota.sisaNyataBefore = Math.max(0, sisaUnpaidBefore); sisaUnpaidBefore = 0;
                                        }
                                        nota.jatahDipotong = nota.sisaNyataBefore - nota.sisaNyata;
                                    }

                                    let indexBayar = 0;
                                    for (let i = 0; i < arrNota.length; i++) {
                                        let nota = arrNota[i];
                                        if (!nota.jatahDipotong || nota.jatahDipotong <= 0) continue;

                                        let sisaHutangNotaVisual = nota.sisaNyataBefore;
                                        while (nota.jatahDipotong > 0 && indexBayar < listBayar.length) {
                                            let uangMasuk = listBayar[indexBayar];
                                            if (uangMasuk.sisaBayar <= 0) { indexBayar++; continue; }

                                            let dipotong = Math.min(nota.jatahDipotong, uangMasuk.sisaBayar);
                                            if (dipotong > 0) {
                                                let tglParts = nota.tgl.split('-');
                                                let tglIndo = tglParts.length === 3 ? `${tglParts[2]}/${tglParts[1]}/${tglParts[0]}` : nota.tgl;

                                                uangMasuk.detailPotongan.push({
                                                    tglNota: tglIndo, hutangSblm: sisaHutangNotaVisual, jumlah: dipotong, sisaAkhir: sisaHutangNotaVisual - dipotong, items: nota.items
                                                });
                                                sisaHutangNotaVisual -= dipotong;

                                                let tglBayarParts = uangMasuk.tgl.split('-');
                                                let tglBayarIndo = tglBayarParts.length === 3 ? `${tglBayarParts[2]}/${tglBayarParts[1]}/${tglBayarParts[0]}` : uangMasuk.tgl;
                                                if (!nota.potonganMasuk) nota.potonganMasuk = [];
                                                nota.potonganMasuk.push({ nominal: dipotong, metode: uangMasuk.metode, pakanRetur: uangMasuk.pakanRetur, tglBayar: tglBayarIndo });
                                            }
                                            nota.jatahDipotong -= dipotong;
                                            uangMasuk.sisaBayar -= dipotong;
                                            if (uangMasuk.sisaBayar <= 0) indexBayar++;
                                        }
                                    }

                                    let hariIni = new Date(); hariIni.setHours(0, 0, 0, 0);
                                    arrNota.forEach(nota => {
                                        let sisaNyata = nota.sisaNyata;
                                        let parts = nota.tgl.split('-');
                                        let tglFormated = parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : nota.tgl;
                                        let dTrx = parts.length === 3 ? new Date(parts[0], parts[1] - 1, parts[2]) : new Date();
                                        dTrx.setHours(0, 0, 0, 0);

                                        let ageDays = Math.floor((hariIni.getTime() - dTrx.getTime()) / (1000 * 60 * 60 * 24));

                                        // Tampilkan jika belum lunas ATAU (Lunas dan umur <= 30 hari)
                                        if (Math.abs(sisaNyata) > 0.01 || ageDays <= 30) {

                                            if (ageDays <= 15) serverData[namaRelasi].aging.sehat += sisaNyata;
                                            else if (ageDays >= 16 && ageDays <= 30) serverData[namaRelasi].aging.t15 += sisaNyata;
                                            else if (ageDays >= 31 && ageDays <= 60) serverData[namaRelasi].aging.t30 += sisaNyata;
                                            else if (ageDays > 60) serverData[namaRelasi].aging.t60 += sisaNyata;

                                            if (ageDays > 15) serverData[namaRelasi].aging.total_telat += sisaNyata;

                                            let jtDate = new Date(dTrx); jtDate.setDate(jtDate.getDate() + 15);
                                            let selisihHari = Math.ceil((jtDate.getTime() - hariIni.getTime()) / (1000 * 60 * 60 * 24));
                                            let telatNih = selisihHari < 0;
                                            let statusJtTxt = selisihHari < 0 ? `Terlambat ${Math.abs(selisihHari)} hari` : (selisihHari === 0 ? `Jatuh Tempo Hari Ini` : `H-${selisihHari}`);

                                            // Jika ternyata sudah lunas (potong deposit)
                                            if (Math.abs(sisaNyata) <= 0.01) {
                                                statusJtTxt = "Lunas / Potong Deposit";
                                                telatNih = false;
                                            }

                                            // 🔥 LEMPAR potonganMasuk KE DALAM CACHE
                                            serverData[namaRelasi].dates[tglFormated] = { isLokal: false, tgl: tglFormated, tagihan: nota.totalTagihan, dp: nota.terbayar_display, sisaNyata: sisaNyata, jt: statusJtTxt, isTelat: telatNih, items: nota.items, potonganMasuk: nota.potonganMasuk };
                                        }
                                    });

                                    let sisaDeposit = 0;
                                    while (indexBayar < listBayar.length) { sisaDeposit += listBayar[indexBayar].sisaBayar; indexBayar++; }
                                    if (sisaDeposit > 0) {
                                        let tglDepo = ("0" + hariIni.getDate()).slice(-2) + "/" + ("0" + (hariIni.getMonth() + 1)).slice(-2) + "/" + hariIni.getFullYear();
                                        serverData[namaRelasi].dates["DEPO-" + tglDepo] = { isLokal: false, tgl: tglDepo, tagihan: 0, dp: sisaDeposit, sisaNyata: -sisaDeposit, jt: "", isTelat: false, items: [{ pakan: "Deposit / Uang Lebih", qty: 0, nominal: -sisaDeposit, satuan: "-" }] };
                                    }
                                    serverData[namaRelasi].riwayat = [...listBayar].reverse().slice(0, 5);
                                    serverData[namaRelasi].riwayat_all = [...listBayar];
                                }

                                serverData[namaRelasi].total_telat = serverData[namaRelasi].aging.total_telat;
                                serverData[namaRelasi].total_sehat = serverData[namaRelasi].aging.sehat;
                            });

                            dataPiutangLokal = serverData;
                            simpanCachePiutang(serverData);
                            renderAgingDashboard();
                            renderListPiutang();

                            // 🔥 SINKRONISASI SILUMAN (UPDATE URAIAN FIFO KE CASHFLOW)
                            setTimeout(() => syncUraianFifoToDatabase(serverData), 1500); // delay dikit biar UI ga lag

                        }).catch(e => {
                            console.error(e);
                            document.getElementById('piutang-loader').classList.add('hidden');
                            if (btn) btn.innerHTML = `<span class="material-symbols-outlined">sync</span>`;
                            alert("Gagal memuat rekap piutang: " + e.message);
                        });
                }

                function syncUraianFifoToDatabase(serverData) {
                    let updates = [];
                    let nf = new Intl.NumberFormat('id-ID');

                    for (let relasi in serverData) {
                        if (!serverData[relasi].riwayat_all) continue;

                        serverData[relasi].riwayat_all.forEach(bayar => {
                            // Hanya proses data yang asalnya dari tabel cashflow (pembayaran)
                            if (bayar.raw && bayar.raw.sumber === 'CASHFLOW') {
                                let idCf = bayar.raw.id_sumber;

                                // Rakit teks potongan nota dari hasil kalkulasi memori
                                // Cek apakah berbeda dengan di database
                                let dbUraian = bayar.raw.uraian_fifo || "";

                                // Rakit teks potongan nota dari hasil kalkulasi memori
                                let uraianText = "[Deposit / Saldo Menganggur]";
                                if (bayar.detailPotongan && bayar.detailPotongan.length > 0) {
                                    let teksPotong = (typeof formatDetailPotonganNota === 'function')
                                        ? formatDetailPotonganNota(bayar.detailPotongan, nf)
                                        : bayar.detailPotongan.map(p => `Nota ${p.tglNota} (Rp ${nf.format(p.jumlah)})`).join('; ');
                                    uraianText = `[Memotong: ${teksPotong}]`;
                                }

                                if (uraianText !== dbUraian && idCf) {
                                    updates.push({ id: idCf, uraian_fifo: uraianText });
                                }
                            }
                        });
                    }

                    // Jika ada yang berubah / belum tersimpan, kirim ke database secara background
                    if (updates.length > 0) {
                        console.log(`Menyinkronkan ${updates.length} Uraian FIFO ke Database Cashflow...`);

                        // Gunakan antrian Paralel Batch (Lebih aman dari Bulk Upsert jika kena block RLS)
                        async function prosesBatch() {
                            let batchSize = 20; // 20 request bersamaan, tidak bikin macet
                            for (let i = 0; i < updates.length; i += batchSize) {
                                let batch = updates.slice(i, i + batchSize);

                                let promises = batch.map(upd =>
                                    fetch(`${SUPA_URL}/rest/v1/cashflow?id=eq.${upd.id}`, {
                                        method: 'PATCH',
                                        headers: {
                                            'apikey': SUPA_ANON_KEY,
                                            'Authorization': `Bearer ${SUPA_ANON_KEY}`,
                                            'Content-Type': 'application/json'
                                        },
                                        body: JSON.stringify({ uraian_fifo: upd.uraian_fifo })
                                    }).then(async res => {
                                        if (!res.ok) {
                                            let err = await res.json().catch(() => ({}));
                                            console.error("Gagal PATCH ID", upd.id, res.status, err);
                                        }
                                    }).catch(e => console.error("Error Network:", e))
                                );

                                // Tunggu 20 request ini selesai dulu sebelum gas 20 berikutnya
                                await Promise.all(promises);
                                console.log(`Selesai sinkronisasi ${i + batch.length} dari ${updates.length}...`);
                            }
                            console.log("✅ BOOM! SEMUA 100% SINKRON!");
                        }

                        prosesBatch();
                    }
                }

                function tarikDataAnalytics() {
                    let namaRelasi = document.getElementById('analytics_relasi').value.trim();
                    if (!namaRelasi) { alert("Nama relasi harus diisi!"); return; }

                    let cacheKey = `analytics_relasi_cbl_v3_${namaRelasi.toLowerCase()}`;
                    let savedData = localStorage.getItem(cacheKey);
                    let nf = new Intl.NumberFormat('id-ID');

                    let renderAnalisaData = function (d) {
                        document.getElementById('an_profil').innerText = d.profil;
                        document.getElementById('an_qty').innerText = nf.format(d.qty) + " Kg";
                        document.getElementById('an_siklus').innerText = d.siklus;

                        let basePiutang = d.keuangan.totalPiutang;
                        if (basePiutang === 0) basePiutang = 1;
                        let pctSehat = (d.keuangan.piutangSehat / basePiutang) * 100, pctTelat = (d.keuangan.piutangTelat / basePiutang) * 100;

                        document.getElementById('bar_sehat').style.width = pctSehat + "%";
                        document.getElementById('lbl_sehat').innerText = Math.round(pctSehat) + "%";
                        document.getElementById('lbl_nm_sehat').innerText = "Rp " + nf.format(d.keuangan.piutangSehat);
                        document.getElementById('bar_telat').style.width = pctTelat + "%";
                        document.getElementById('lbl_telat').innerText = Math.round(pctTelat) + "%";
                        document.getElementById('lbl_nm_telat').innerText = "Rp " + nf.format(d.keuangan.piutangTelat);

                        let htmlPiutang = "";
                        if (d.piutangAktif && d.piutangAktif.length > 0) {
                            d.piutangAktif.forEach((p, idx) => {
                                let borderColor = String(p.status).toLowerCase().includes('terlambat') ? '#c62828' : '#FEA405';
                                let isAdaDP = p.dp > 0;

                                let totalItems = 0;
                                let itemDetail = p.items.map(it => {
                                    totalItems += it.nominal;
                                    let safeSatuan = it.satuan || (it.pakan.toLowerCase().includes('ongkir') ? 'Rit' : 'Kg');
                                    return `<div style="display:flex; justify-content:space-between; margin-bottom:4px; font-size:11px;"><span>• ${it.pakan} (${it.qty} ${safeSatuan})</span><span style="font-weight:bold;">Rp ${nf.format(it.nominal)}</span></div>`;
                                }).join('');

                                let ongkir = p.tagihan - totalItems;
                                if (ongkir > 0 && !isAdaDP) {
                                    itemDetail += `<div style="display:flex; justify-content:space-between; margin-bottom:4px; font-size:11px;"><span>• Ongkos Kirim / Lainnya</span><span style="font-weight:bold;">Rp ${nf.format(ongkir)}</span></div>`;
                                }

                                let ketDP = "";
                                if (isAdaDP) {
                                    ketDP = `<div style="background:#fff8e1; border:1px dashed #FEA405; padding:8px; border-radius:6px; font-size:10px; color:#e65100; margin-bottom:10px; line-height:1.4;">
                                      <div style="display:flex; justify-content:space-between;"><span>Total Bon Awal:</span> <b>Rp ${nf.format(p.tagihan)}</b></div>
                                      <div style="display:flex; justify-content:space-between;"><span>Telah di-DP:</span> <b>- Rp ${nf.format(p.dp)}</b></div>
                                      <div style="display:flex; justify-content:space-between; border-top:1px solid #ffe082; margin-top:4px; padding-top:4px;"><span>Sisa Saldo:</span> <b style="color:#c62828;">Rp ${nf.format(p.total)}</b></div>
                                   </div>`;
                                }

                                htmlPiutang += `
                      <div class="rekap-card" style="margin-bottom:10px; border-left:4px solid ${borderColor}; cursor:pointer;" onclick="document.getElementById('det-${idx}').classList.toggle('hidden')">
                          <div style="display:flex; justify-content:space-between; align-items:flex-start;">
                              <div>
                                  <b style="font-size:13px;">${p.tgl}</b>
                                  <div style="font-size:10px; color:${borderColor}; font-weight:bold;">${p.status}</div>
                              </div>
                              <div style="text-align:right;">
                                  <div style="font-weight:bold; font-size:14px; color:#c62828;">Rp ${nf.format(p.total)}</div>
                                  <div style="font-size:9px; color:#888;">Lihat Rincian ▾</div>
                              </div>
                          </div>
                          <div id="det-${idx}" class="hidden" style="margin-top:10px; padding-top:10px; border-top:1px dashed #ccc;">
                              ${ketDP}
                              ${itemDetail}
                          </div>
                      </div>`;
                            });
                        }
                        document.getElementById('an_piutang_aktif').innerHTML = htmlPiutang || "<div style='font-size:11px; color:#888; text-align:center;'>Tidak ada tagihan aktif</div>";

                        let totalSemuaPiutang = (d.keuangan.piutangSehat || 0) + (d.keuangan.piutangTelat || 0);
                        let titlePiutang = document.getElementById('an_piutang_aktif').previousElementSibling;
                        titlePiutang.style.display = "flex";
                        titlePiutang.style.justifyContent = "space-between";
                        titlePiutang.innerHTML = `<div style="display:flex; align-items:center; gap:5px;"><span class="material-symbols-outlined" style="font-size:18px;">shopping_cart</span> Tagihan Aktif</div> <div style="color:#c62828; font-size:15px;">Rp ${nf.format(totalSemuaPiutang)}</div>`;

                        let htmlBayar = "";
                        if (d.riwayatBayar && d.riwayatBayar.length > 0) {
                            d.riwayatBayar.forEach((b, idx) => {
                                htmlBayar += `
                          <div class="rank-item" style="border-left-color:#8AA624; display:block;">
                              <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:1px dashed #DBE4C9; padding-bottom:6px; margin-bottom:6px;">
                                  <span style="font-weight:bold; color:#1a5c40;">Tgl: ${b.tgl} ${b.link}</span>
                                  <strong style="color:#8AA624; font-size:13px;">+ Rp ${nf.format(b.nominal)}</strong>
                              </div>
                              <div style="font-size:11px; color:#555; line-height:1.5;">
                                  ${b.ket}
                              </div>
                          </div>`;
                            });
                        }
                        document.getElementById('an_riwayat_bayar').innerHTML = htmlBayar || "<div style='font-size:11px; color:#888; text-align:center;'>Belum ada riwayat pembayaran</div>";

                        let htmlRank = d.rankingProduk.slice(0, 5).map((str, index) => {
                            let p = str.split(':');
                            return p.length === 2 ? `<div class="rank-item" style="cursor:default;"><span><b>#${index + 1}</b> ${p[0]}</span> <strong>${nf.format(p[1])} Kg</strong></div>` : "";
                        }).join('');
                        document.getElementById('an_rank_produk').innerHTML = htmlRank || "<div style='font-size:11px; color:#888; text-align:center;'>Belum ada data pakan</div>";

                        if (d.chart) renderChartOmzetRelasi(d.chart);
                        document.getElementById('analytics-result').classList.remove('hidden');
                        if (window.isCustomerPortal) {
                            document.getElementById('portal-submenu-tabs')?.classList.remove('hidden');
                        }
                    };

                    if (savedData) { renderAnalisaData(JSON.parse(savedData)); }
                    else { document.getElementById('analytics-result').classList.add('hidden'); }

                    if (!navigator.onLine) { if (!savedData) alert("Fitur Analitik wajib menggunakan koneksi internet!"); return; }
                    document.getElementById('analytics-loader').classList.remove('hidden');

                    Promise.all([
                        fetchSupabaseAll(`${SUPA_URL}/rest/v1/master_relasi?nama=eq.${encodeURIComponent(namaRelasi)}&select=*`),
                        fetchSupabaseAll(`${SUPA_URL}/rest/v1/view_mutasi_piutang_detail?relasi=eq.${encodeURIComponent(namaRelasi)}&order=tanggal.asc`),
                        fetchSupabaseAll(`${SUPA_URL}/rest/v1/view_rekap_piutang?relasi=eq.${encodeURIComponent(namaRelasi)}&select=sisa_piutang`)
                    ])
                        .then(([profilData, mutasiData, rekapData]) => {
                            document.getElementById('analytics-loader').classList.add('hidden');
                            if (mutasiData.error) throw new Error(mutasiData.message);

                            let profilText = "- - Umum";
                            if (profilData && profilData.length > 0) {
                                let p = profilData[0];
                                profilText = `${p.kategori || 'Umum'} ${p.alamat ? '- ' + p.alamat : ''}`;
                            }

                            let tagihanArr = [];
                            let bayarArr = [];
                            let totalQty = 0;
                            let produkGroup = {};
                            let chartGroup = {};
                            let lastTgl = null;
                            let totalHariSiklus = 0, hitunganSiklus = 0;

                            mutasiData.forEach(row => {
                                let nominal = parseFloat(row.nominal) || parseFloat(row.tagihan) || parseFloat(row.pembayaran) || 0;
                                let tglObj = new Date(row.tanggal);

                                let namaPkn = row.pakan_kategori || 'Pakan';
                                let statusMutasi = String(row.status || "").toLowerCase();
                                let jenisMutasi = String(row.jenis_mutasi || "").toLowerCase();
                                let ketMutasi = String(row.keterangan || "").toLowerCase();

                                let isBayar = jenisMutasi === "pembayaran" || namaPkn.toLowerCase().includes("bayar");
                                let qtyFisik = parseFloat(row.qty) || 0;
                                let isReturBarang = (jenisMutasi === "retur barang") || statusMutasi.includes('retur') || (isBayar && qtyFisik > 0 && !namaPkn.toLowerCase().includes("bayar"));

                                if (isBayar || isReturBarang) {
                                    let isTunaiLangsung = namaPkn.toLowerCase().includes('bayar tunai');
                                    let metodeBayar = isReturBarang ? "Retur Barang" : (row.metode || "Cash");

                                    bayarArr.push({
                                        tgl: row.tanggal, nominal: Math.abs(nominal), sisaBayar: Math.abs(nominal), detailPotongan: [], isTunaiLangsung: isTunaiLangsung && !isReturBarang,
                                        metode: metodeBayar, pakanRetur: isReturBarang ? namaPkn : "", bukti_url: row.bukti_url, raw: row
                                    });
                                } else {
                                    let nominalTagihan = Math.abs(nominal);
                                    let qtyTagihan = Math.abs(qtyFisik);

                                    let isTarikDeposit = namaPkn.toLowerCase().includes('tarik deposit') || jenisMutasi.includes('tarik deposit') || statusMutasi.includes('tarik deposit') || ketMutasi.includes('tarik deposit');

                                    if (!isTarikDeposit) {
                                        totalQty += qtyTagihan;
                                        produkGroup[namaPkn] = (produkGroup[namaPkn] || 0) + qtyTagihan;

                                        let blnKey = row.tanggal.substring(0, 7);
                                        if (!chartGroup[blnKey]) chartGroup[blnKey] = { o: 0, q: 0 };
                                        chartGroup[blnKey].o += nominalTagihan;
                                        chartGroup[blnKey].q += qtyTagihan;

                                        if (lastTgl) {
                                            let diffDays = (tglObj - lastTgl) / (1000 * 60 * 60 * 24);
                                            if (diffDays > 0) { totalHariSiklus += diffDays; hitunganSiklus++; }
                                        }
                                        lastTgl = tglObj;
                                    }

                                    let namaPakanInvoice = namaPkn;
                                    if (isTarikDeposit) {
                                        namaPakanInvoice = "Tarik Deposit / Penyesuaian Kas";
                                        qtyTagihan = 0;
                                        row.satuan = "-";
                                    }

                                    tagihanArr.push({ tgl: row.tanggal, pakan: namaPakanInvoice, qty: qtyTagihan, satuan: row.satuan || '-', nominal: nominalTagihan, terbayar: 0, raw: row });
                                }
                            });

                            let keuangan = { totalPiutang: 0, piutangSehat: 0, piutangTelat: 0 };
                            let piutangAktif = [];
                            let riwayatBayar = [];
                            let groupedNota = {};

                            tagihanArr.forEach(item => {
                                if (!groupedNota[item.tgl]) groupedNota[item.tgl] = { tgl: item.tgl, totalTagihan: 0, terbayar: 0, items: [] };
                                groupedNota[item.tgl].totalTagihan += item.nominal;
                                groupedNota[item.tgl].items.push(item);
                            });
                            let arrNota = Object.values(groupedNota).sort((a, b) => new Date(a.tgl) - new Date(b.tgl));

                            // 🔥 PERSIAPAN: MENGHITUNG HUTANG LAMA (TERSEMBUNYI)
                            let sumTagihanLayar = 0;
                            arrNota.forEach(n => { sumTagihanLayar += n.totalTagihan; });
                            let sumBayarLayar = 0;
                            bayarArr.forEach(b => { sumBayarLayar += b.nominal; });

                            let sisaPiutangDBData = (rekapData && rekapData.length > 0) ? parseFloat(rekapData[0].sisa_piutang) : 0;
                            let sisaHutangTersembunyi = (sisaPiutangDBData + sumBayarLayar) - sumTagihanLayar;
                            if (sisaHutangTersembunyi < 0) sisaHutangTersembunyi = 0;

                            // FASE 1: EXACT MATCHING
                            for (let i = 0; i < bayarArr.length; i++) {
                                let uangMasuk = bayarArr[i];
                                if (uangMasuk.sisaBayar > 0 && uangMasuk.isTunaiLangsung) {
                                    let matchedNota = arrNota.find(n => n.tgl === uangMasuk.tgl && n.totalTagihan > 0 && n.terbayar === 0 && !n.isExactMatched);
                                    if (matchedNota) {
                                        let dipotong = Math.min(matchedNota.totalTagihan, uangMasuk.sisaBayar);
                                        let tglParts = matchedNota.tgl.split('-');
                                        let tglIndo = tglParts.length === 3 ? `${tglParts[2]}/${tglParts[1]}/${tglParts[0]}` : matchedNota.tgl;

                                        uangMasuk.detailPotongan.push({
                                            tglNota: tglIndo, hutangSblm: matchedNota.totalTagihan, jumlah: dipotong, sisaAkhir: matchedNota.totalTagihan - dipotong, isTunai: true
                                        });
                                        matchedNota.terbayar += dipotong;
                                        uangMasuk.sisaBayar -= dipotong;

                                        if (matchedNota.terbayar >= matchedNota.totalTagihan) matchedNota.isExactMatched = true;
                                    }
                                }
                            }

                            // 🔥 FASE 1.5: BAYAR TUNGGAKAN LAMA TERLEBIH DAHULU
                            let idxBayarHidden = 0;
                            while (sisaHutangTersembunyi > 0 && idxBayarHidden < bayarArr.length) {
                                let uangMasuk = bayarArr[idxBayarHidden];
                                if (uangMasuk.sisaBayar <= 0) { idxBayarHidden++; continue; }

                                let dipotong = Math.min(sisaHutangTersembunyi, uangMasuk.sisaBayar);
                                if (dipotong > 0) {
                                    uangMasuk.detailPotongan.push({
                                        tglNota: "Tunggakan Lama (Sblmnya)",
                                        hutangSblm: sisaHutangTersembunyi,
                                        jumlah: dipotong,
                                        sisaAkhir: sisaHutangTersembunyi - dipotong
                                    });
                                    uangMasuk.sisaBayar -= dipotong;
                                    sisaHutangTersembunyi -= dipotong;
                                }
                                if (uangMasuk.sisaBayar <= 0) idxBayarHidden++;
                            }

                            // ===============================================================
                            // FASE 2 & 3 UNIFIED: REVERSE FIFO DELTA (SINKRONISASI MUTLAK)
                            // ===============================================================
                            let sumBayarSisa = 0;
                            bayarArr.forEach(b => { sumBayarSisa += b.sisaBayar; });

                            let sisaUnpaidCurrent = sisaPiutangDBData;
                            for (let i = arrNota.length - 1; i >= 0; i--) {
                                let nota = arrNota[i];
                                if (nota.isExactMatched) {
                                    nota.sisaNyata = 0; nota.terbayar_display = nota.totalTagihan;
                                    continue;
                                }
                                if (sisaUnpaidCurrent >= nota.totalTagihan) {
                                    nota.sisaNyata = nota.totalTagihan; sisaUnpaidCurrent -= nota.totalTagihan;
                                } else {
                                    nota.sisaNyata = Math.max(0, sisaUnpaidCurrent); sisaUnpaidCurrent = 0;
                                }
                                nota.terbayar_display = nota.totalTagihan - nota.sisaNyata;
                            }

                            let sisaUnpaidBefore = sisaPiutangDBData + sumBayarSisa;
                            for (let i = arrNota.length - 1; i >= 0; i--) {
                                let nota = arrNota[i];
                                if (nota.isExactMatched) { nota.sisaNyataBefore = 0; continue; }

                                if (sisaUnpaidBefore >= nota.totalTagihan) {
                                    nota.sisaNyataBefore = nota.totalTagihan; sisaUnpaidBefore -= nota.totalTagihan;
                                } else {
                                    nota.sisaNyataBefore = Math.max(0, sisaUnpaidBefore); sisaUnpaidBefore = 0;
                                }
                                nota.jatahDipotong = nota.sisaNyataBefore - nota.sisaNyata;
                            }

                            let indexBayar = 0;
                            for (let i = 0; i < arrNota.length; i++) {
                                let nota = arrNota[i];
                                if (!nota.jatahDipotong || nota.jatahDipotong <= 0) continue;

                                let sisaHutangNotaVisual = nota.sisaNyataBefore;
                                while (nota.jatahDipotong > 0 && indexBayar < bayarArr.length) {
                                    let uangMasuk = bayarArr[indexBayar];
                                    if (uangMasuk.sisaBayar <= 0) { indexBayar++; continue; }

                                    let dipotong = Math.min(nota.jatahDipotong, uangMasuk.sisaBayar);
                                    if (dipotong > 0) {
                                        let tglParts = nota.tgl.split('-');
                                        let tglIndo = tglParts.length === 3 ? `${tglParts[2]}/${tglParts[1]}/${tglParts[0]}` : nota.tgl;

                                        uangMasuk.detailPotongan.push({
                                            tglNota: tglIndo, hutangSblm: sisaHutangNotaVisual, jumlah: dipotong, sisaAkhir: sisaHutangNotaVisual - dipotong
                                        });
                                        sisaHutangNotaVisual -= dipotong;
                                    }
                                    nota.jatahDipotong -= dipotong;
                                    uangMasuk.sisaBayar -= dipotong;
                                    if (uangMasuk.sisaBayar <= 0) indexBayar++;
                                }
                            }

                            let hariIni = new Date(); hariIni.setHours(0, 0, 0, 0);

                            arrNota.forEach(nota => {
                                let sisaNyata = nota.sisaNyata;
                                if (Math.abs(sisaNyata) > 0.01) {
                                    let parts = nota.tgl.split('-');
                                    let tglFormated = parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : nota.tgl;
                                    let dTrx = parts.length === 3 ? new Date(parts[0], parts[1] - 1, parts[2]) : new Date();
                                    dTrx.setHours(0, 0, 0, 0);
                                    let jtDate = new Date(dTrx); jtDate.setDate(jtDate.getDate() + 15);

                                    let selisihHari = Math.ceil((jtDate.getTime() - hariIni.getTime()) / (1000 * 60 * 60 * 24));
                                    let telatNih = selisihHari < 0;

                                    let statusTxt = "";
                                    if (selisihHari < 0) {
                                        statusTxt = `Terlambat ${Math.abs(selisihHari)} Hari`;
                                    } else if (selisihHari === 0) {
                                        statusTxt = "Jatuh Tempo Hari Ini";
                                    } else {
                                        statusTxt = `Jatuh Tempo H-${selisihHari}`;
                                    }

                                    piutangAktif.push({
                                        tgl: tglFormated, status: statusTxt, total: sisaNyata, tagihan: nota.totalTagihan, dp: nota.terbayar_display, items: nota.items
                                    });

                                    keuangan.totalPiutang += sisaNyata;
                                    if (telatNih) keuangan.piutangTelat += sisaNyata;
                                    else keuangan.piutangSehat += sisaNyata;
                                }
                            });

                            let riwayatTerbalik = [...bayarArr].reverse().slice(0, 10);
                            riwayatTerbalik.forEach(byr => {
                                let bParts = byr.tgl.split('-');
                                let bTglStr = bParts.length === 3 ? `${bParts[2]}/${bParts[1]}/${bParts[0]}` : byr.tgl;
                                let ketText = ``;

                                if (byr.metode === "Retur Barang") {
                                    ketText += `<b style="color:#e65100; font-size:11px;">[BARANG DIKEMBALIKAN] ${byr.pakanRetur || 'Pakan'}</b><br>`;
                                } else {
                                    ketText += `<b style="color:#15803d; font-size:11px;">Pembayaran (${byr.metode || "Cash"})</b><br>`;
                                }

                                if (byr.detailPotongan && byr.detailPotongan.length > 0) {
                                    ketText += `<span style="font-size:9px; color:#555; line-height:1.4;"><i>Memotong:</i><br>`;
                                    byr.detailPotongan.forEach(pot => {
                                        if (pot.isTunai) {
                                            ketText += `<span style="display:inline-block; margin-top:2px;">• <b style="color:#15803d;">[BAYAR TUNAI]</b> Lunas nota tgl ${pot.tglNota}</span><br>`;
                                        } else {
                                            let sisaHtml = pot.sisaAkhir <= 0 ? `<b style="color:#8AA624;">Rp 0 (LUNAS)</b>` : `<b style="color:#c62828;">Rp ${nf.format(pot.sisaAkhir)}</b>`;
                                            ketText += `<span style="color:#555; display:inline-block; margin-top:2px;">• Nota tgl ${pot.tglNota} : (Rp ${nf.format(pot.hutangSblm)}) - (Masuk Rp ${nf.format(pot.jumlah)}) = Sisa ${sisaHtml}</span><br>`;
                                        }
                                    });
                                    ketText += `</span>`;
                                }
                                if (byr.sisaBayar > 0) ketText += `<span style="color:#8AA624; font-weight:bold; display:inline-block; margin-top:4px;">• Sisa Uang / Deposit : Rp ${nf.format(byr.sisaBayar)}</span><br>`;
                                if (ketText === '' || ketText.includes('Pembayaran')) {
                                    if (byr.detailPotongan.length === 0 && byr.sisaBayar <= 0) ketText += `<i style="color:#888;">Belum digunakan.</i>`;
                                }

                                let linkBukti = buildBuktiDanInvoiceLinksCBL(byr.bukti_url, byr.keterangan || byr.raw?.keterangan || '', 'inline');
                                riwayatBayar.push({ tgl: bTglStr, nominal: byr.nominal, ket: ketText, link: linkBukti });
                            });

                            let siklusStr = hitunganSiklus > 0 ? `Rata-rata ${Math.round(totalHariSiklus / hitunganSiklus)} hari sekali` : "Belum ada pola";

                            let rankingProduk = Object.keys(produkGroup)
                                .map(k => `${k}:${produkGroup[k]}`)
                                .sort((a, b) => parseFloat(b.split(':')[1]) - parseFloat(a.split(':')[1]));

                            let sortedBln = Object.keys(chartGroup).sort();
                            let chartLabels = []; let chartOmzet = []; let chartQty = [];
                            sortedBln.forEach(b => {
                                let bParts = b.split('-');
                                let mName = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Ags', 'Sep', 'Okt', 'Nov', 'Des'][parseInt(bParts[1]) - 1];
                                chartLabels.push(`${mName} ${bParts[0].substring(2)}`);
                                chartOmzet.push(chartGroup[b].o);
                                chartQty.push(chartGroup[b].q);
                            });

                            chartLabels = chartLabels.slice(-6);
                            chartOmzet = chartOmzet.slice(-6);
                            chartQty = chartQty.slice(-6);

                            let finalData = {
                                profil: profilText,
                                qty: totalQty,
                                siklus: siklusStr,
                                keuangan: keuangan,
                                piutangAktif: piutangAktif,
                                riwayatBayar: riwayatBayar,
                                rankingProduk: rankingProduk,
                                chart: { labels: chartLabels, data: chartOmzet, qty: chartQty }
                            };

                            localStorage.setItem(cacheKey, JSON.stringify(finalData));
                            renderAnalisaData(finalData);

                            // Auto render Kartu Piutang untuk Portal Konsumen
                            window.portalMutasiData = mutasiData;
                            if (typeof prosesDanRenderKartuPiutangPortal === 'function') {
                                let selP = document.getElementById('portal-kp-filter-periode');
                                let defPeriode = selP ? selP.value : '2026';
                                prosesDanRenderKartuPiutangPortal(mutasiData, namaRelasi, defPeriode);
                            }
                        })
                        .catch(e => {
                            document.getElementById('analytics-loader').classList.add('hidden');
                            alert("Error menarik data Analisa Supabase: " + e.message);
                        });
                }

                function olahDataEStatement(dataSupabase, tahunTarget) {
                    let tagihanArr = [];
                    let bayarArr = [];

                    dataSupabase.forEach(row => {
                        let namaPkn = row.pakan_kategori || 'Pakan';
                        let statusMutasi = String(row.status || "").toLowerCase();
                        let jenisMutasi = String(row.jenis_mutasi || "").toLowerCase();
                        let ketMutasi = String(row.keterangan || "").toLowerCase();

                        let nominal = parseFloat(row.nominal) || parseFloat(row.tagihan) || parseFloat(row.pembayaran) || 0;
                        let qtyFisik = parseFloat(row.qty) || 0;
                        let isBayar = jenisMutasi === "pembayaran" || namaPkn.toLowerCase().includes("bayar");
                        let isReturBarang = (jenisMutasi === "retur barang") || statusMutasi.includes('retur') || (isBayar && qtyFisik > 0 && !namaPkn.toLowerCase().includes("bayar"));

                        if (isBayar || isReturBarang) {
                            let isTunaiLangsung = namaPkn.toLowerCase().includes('bayar tunai');
                            let metodeBayar = isReturBarang ? "Retur Barang" : (row.metode || "Cash");

                            bayarArr.push({
                                tgl: row.tanggal, nominal: Math.abs(nominal), sisaBayar: Math.abs(nominal), detailPotongan: [],
                                metode: metodeBayar, pakanRetur: isReturBarang ? namaPkn : "", bukti_url: row.bukti_url, raw: row, isTunaiLangsung: isTunaiLangsung && !isReturBarang
                            });
                        } else {
                            let nominalTagihan = Math.abs(nominal);
                            let qtyTagihan = Math.abs(qtyFisik);

                            let namaPakanInvoice = namaPkn;
                            let isTarikDeposit = namaPkn.toLowerCase().includes('tarik deposit') || jenisMutasi.includes('tarik deposit') || statusMutasi.includes('tarik deposit') || ketMutasi.includes('tarik deposit');

                            if (isTarikDeposit) {
                                namaPakanInvoice = "Tarik Deposit / Penyesuaian Kas";
                                qtyTagihan = 0;
                                row.satuan = "-";
                                row.tagihan = nominalTagihan;
                                row.pakan_kategori = namaPakanInvoice;
                            }

                            tagihanArr.push({ tgl: row.tanggal, pakan: namaPakanInvoice, qty: qtyTagihan, satuan: row.satuan || 'Kg', nominal: nominalTagihan, terbayar: 0, raw: row });
                        }
                    });

                    let groupedNota = {};
                    tagihanArr.forEach(item => {
                        if (!groupedNota[item.tgl]) groupedNota[item.tgl] = { tgl: item.tgl, totalTagihan: 0, terbayar: 0, items: [] };
                        groupedNota[item.tgl].totalTagihan += item.nominal;
                        groupedNota[item.tgl].items.push(item);
                    });
                    let arrNota = Object.values(groupedNota).sort((a, b) => new Date(a.tgl) - new Date(b.tgl));

                    // FASE 1: EXACT MATCHING E-STATEMENT
                    for (let i = 0; i < bayarArr.length; i++) {
                        let uangMasuk = bayarArr[i];
                        if (uangMasuk.sisaBayar > 0 && uangMasuk.isTunaiLangsung) {
                            let matchedNota = arrNota.find(n => n.tgl === uangMasuk.tgl && n.totalTagihan > 0 && n.terbayar === 0 && !n.isExactMatched);
                            if (matchedNota) {
                                let dipotong = Math.min(matchedNota.totalTagihan, uangMasuk.sisaBayar);
                                let tglParts = matchedNota.tgl.split('-');
                                let tglIndo = tglParts.length === 3 ? `${tglParts[2]}/${tglParts[1]}/${tglParts[0]}` : matchedNota.tgl;

                                uangMasuk.detailPotongan.push({
                                    tglNota: tglIndo, hutangSblm: matchedNota.totalTagihan, jumlah: dipotong, sisaAkhir: matchedNota.totalTagihan - dipotong, isTunai: true
                                });
                                matchedNota.terbayar += dipotong;
                                uangMasuk.sisaBayar -= dipotong;

                                if (matchedNota.terbayar >= matchedNota.totalTagihan) {
                                    matchedNota.isExactMatched = true;
                                }
                            }
                        }
                    }

                    // FASE 2: PURE FIFO E-STATEMENT
                    let indexBayar = 0;
                    for (let i = 0; i < arrNota.length; i++) {
                        let nota = arrNota[i];
                        if (nota.totalTagihan < 0) continue;

                        let sisaHutangNota = nota.totalTagihan - nota.terbayar;

                        while (sisaHutangNota > 0 && indexBayar < bayarArr.length) {
                            let uangMasuk = bayarArr[indexBayar];
                            if (uangMasuk.sisaBayar <= 0) { indexBayar++; continue; }
                            let dipotong = Math.min(sisaHutangNota, uangMasuk.sisaBayar);

                            if (dipotong > 0) {
                                let tglParts = nota.tgl.split('-');
                                let tglIndo = tglParts.length === 3 ? `${tglParts[2]}/${tglParts[1]}/${tglParts[0]}` : nota.tgl;
                                uangMasuk.detailPotongan.push({
                                    tglNota: tglIndo, hutangSblm: sisaHutangNota, jumlah: dipotong, sisaAkhir: sisaHutangNota - dipotong
                                });
                            }

                            nota.terbayar += dipotong; uangMasuk.sisaBayar -= dipotong; sisaHutangNota -= dipotong;
                            if (uangMasuk.sisaBayar <= 0) indexBayar++;
                        }

                        nota.sisaNyata = nota.totalTagihan - nota.terbayar;
                        nota.terbayar_display = nota.terbayar;
                    }

                    let saldoAwal = 0, totalTagihan = 0, totalBayar = 0;
                    let groupBulanTgl = {};

                    let prosesRow = (row, detailPotongan = [], sisaDeposit = 0, tagihanTerbayar = 0, isPayment = false, pakanReturName = "") => {
                        let tglObj = new Date(row.tanggal);

                        let isBefore = false;
                        let isWithin = false;

                        let opt = tahunTarget; // tahunTarget now can be an object
                        if (typeof opt !== 'object') {
                            // Fallback to old behavior (full year)
                            if (tglObj.getFullYear() < parseInt(opt)) isBefore = true;
                            else if (tglObj.getFullYear() === parseInt(opt)) isWithin = true;
                        } else {
                            if (opt.tipe === 'tahun') {
                                if (tglObj.getFullYear() < parseInt(opt.tahun)) isBefore = true;
                                else if (tglObj.getFullYear() === parseInt(opt.tahun)) isWithin = true;
                            } else if (opt.tipe === 'bulan') {
                                let optTahun = parseInt(opt.tahun);
                                let optBulan = parseInt(opt.bulan);
                                let rTahun = tglObj.getFullYear();
                                let rBulan = tglObj.getMonth() + 1;

                                if (rTahun < optTahun || (rTahun === optTahun && rBulan < optBulan)) {
                                    isBefore = true;
                                } else if (rTahun === optTahun && rBulan === optBulan) {
                                    isWithin = true;
                                }
                            } else if (opt.tipe === 'rentang') {
                                let start = new Date(opt.startDate);
                                start.setHours(0, 0, 0, 0);
                                let end = new Date(opt.endDate);
                                end.setHours(23, 59, 59, 999);

                                if (tglObj < start) isBefore = true;
                                else if (tglObj >= start && tglObj <= end) isWithin = true;
                            } else if (opt.tipe === 'semua') {
                                isWithin = true;
                            }
                        }

                        let namaPkn = row.pakan_kategori || 'Pakan';
                        let nom = parseFloat(row.tagihan) || parseFloat(row.pembayaran) || parseFloat(row.nominal) || 0;

                        if (isBefore) {
                            saldoAwal += isPayment ? -Math.abs(nom) : Math.abs(nom);
                        } else if (isWithin) {
                            let rTahun = tglObj.getFullYear();
                            let key = row.tanggal + "_" + (isPayment ? "BAYAR" : "DO");
                            if (!groupBulanTgl[key]) {
                                let infoNota = arrNota.find(n => n.tgl === row.tanggal) || { totalTagihan: 0, terbayar: 0 };

                                groupBulanTgl[key] = {
                                    tglObj: tglObj,
                                    bulan: tglObj.getMonth(),
                                    tglStr: ("0" + tglObj.getDate()).slice(-2) + "/" + ("0" + (tglObj.getMonth() + 1)).slice(-2) + "/" + rTahun.toString().substring(2),
                                    jenis: isPayment ? "BAYAR" : "DO",
                                    tagihan: 0, bayar: 0, items: [], ongkir: 0,
                                    metode: isPayment ? (row.metode || "Cash") : "",
                                    pakanRetur: pakanReturName,
                                    detailPotongan: [],
                                    sisaDeposit: 0,
                                    totalTagihanNota: infoNota.totalTagihan,
                                    terbayarNota: infoNota.terbayar
                                };
                            }

                            if (isPayment) {
                                groupBulanTgl[key].bayar += Math.abs(nom);
                                if (detailPotongan.length > 0) groupBulanTgl[key].detailPotongan.push(...detailPotongan);
                                if (sisaDeposit > 0) groupBulanTgl[key].sisaDeposit += sisaDeposit;
                            } else {
                                groupBulanTgl[key].tagihan += Math.abs(nom);
                                if (namaPkn.toLowerCase().includes("ongkir")) {
                                    groupBulanTgl[key].ongkir += Math.abs(nom);
                                } else {
                                    groupBulanTgl[key].items.push({ pakan: namaPkn, qty: parseFloat(row.qty) || 0, harga: parseFloat(row.harga_satuan) || 0 });
                                }
                            }
                        }
                    };

                    tagihanArr.forEach(t => prosesRow(t.raw, [], 0, t.terbayar, false, ""));
                    bayarArr.forEach(b => prosesRow(b.raw, b.detailPotongan, b.sisaBayar, 0, true, b.pakanRetur));

                    let mutasiAkhir = [];
                    let runningSaldo = saldoAwal;
                    let sortedKeys = Object.values(groupBulanTgl).sort((a, b) => {
                        if (a.tglObj.getTime() !== b.tglObj.getTime()) return a.tglObj - b.tglObj;
                        return a.jenis === "DO" ? -1 : 1;
                    });

                    sortedKeys.forEach(g => {
                        totalTagihan += g.tagihan;
                        totalBayar += g.bayar;
                        runningSaldo += (g.tagihan - g.bayar);
                        g.saldo = runningSaldo;
                        mutasiAkhir.push(g);
                    });

                    return { saldoAwal: saldoAwal, totalTagihan: totalTagihan, totalBayar: totalBayar, saldoAkhir: runningSaldo, mutasi: mutasiAkhir, arrNota: arrNota, bayarArr: bayarArr };
                }

                function renderAgingDashboard() {
                    let nf = new Intl.NumberFormat('id-ID');
                    let tbody = document.getElementById('tbody-aging-piutang');
                    let tfoot = document.getElementById('tfoot-aging-piutang');
                    let thDelta = document.getElementById('th-delta-piutang');
                    let customDelta = window._customDeltaGlobal || null;
                    if (thDelta) {
                        thDelta.innerText = customDelta ? `Delta (${customDelta.shortLabel})` : `Delta (${periodeDeltaPiutang}H)`;
                    }
                    // Sinkronkan input tanggal saat mode preset (15H / 30H)
                    if (!customDelta) {
                        let inpM = document.getElementById('delta-tgl-mulai');
                        let inpA = document.getElementById('delta-tgl-akhir');
                        if (inpM && inpA) {
                            let tEnd = new Date(); tEnd.setHours(0, 0, 0, 0);
                            let tStart = new Date(tEnd); tStart.setDate(tEnd.getDate() - periodeDeltaPiutang);
                            let toYmd = (dt) => `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
                            inpM.value = toYmd(tStart);
                            inpA.value = toYmd(tEnd);
                        }
                    }

                    let html = "";
                    let tSisa = 0, tSehat = 0, t15 = 0, t30 = 0, t60 = 0;
                    let tDeltaTagihan = 0, tDeltaBayar = 0, tDeltaNet = 0;

                    // Sort: default Total Piutang terbesar, atau Delta terbesar
                    let keys = Object.keys(dataPiutangLokal);
                    if (sortAgingMode === 'delta') {
                        keys.sort((a, b) => getDeltaKonsumen(dataPiutangLokal[b], periodeDeltaPiutang, b).net - getDeltaKonsumen(dataPiutangLokal[a], periodeDeltaPiutang, a).net);
                    } else {
                        keys.sort((a, b) => (dataPiutangLokal[b]?.total_sisa || 0) - (dataPiutangLokal[a]?.total_sisa || 0));
                    }

                    keys.forEach(k => {
                        let d = dataPiutangLokal[k];
                        if (!d) return;
                        let aging = d.aging || { sehat: 0, t15: 0, t30: 0, t60: 0, total_telat: 0 };
                        let dSisa = d.total_sisa !== undefined ? d.total_sisa : (d.total || 0);
                        let dTelat = d.total_telat !== undefined ? d.total_telat : (aging.total_telat || 0);
                        let dSehat = aging.sehat || d.total_sehat || 0;
                        let dt15 = aging.t15 || 0;
                        let dt30 = aging.t30 || 0;
                        let dt60 = aging.t60 || 0;

                        let dlt = getDeltaKonsumen(d, periodeDeltaPiutang, k);
                        tDeltaTagihan += dlt.tagihan;
                        tDeltaBayar += dlt.bayar;
                        tDeltaNet += dlt.net;

                        tSisa += dSisa; tSehat += dSehat; t15 += dt15; t30 += dt30; t60 += dt60;

                        let btnRemind = dTelat > 0
                            ? `<button type="button" onclick="reminderCepatWA('${k.replace(/'/g, "\\'")}')" style="background:#2196F3; color:white; border:none; padding:4px 8px; border-radius:4px; font-size:10px; font-weight:bold; cursor:pointer; display:inline-flex; align-items:center; gap:2px;"><span class="material-symbols-outlined" style="font-size:12px;">send_to_mobile</span> WA</button>`
                            : `<span style="color:#8AA624; font-size:10px; font-weight:bold; padding:0 4px;">Aman</span>`;
                        let btnGrafik = `<button type="button" onclick="bukaGrafikPiutangKonsumen('${k.replace(/'/g, "\\'")}', event)" style="background:#eff6ff; color:#1d4ed8; border:1px solid #bfdbfe; padding:3px 7px; border-radius:4px; font-size:10px; font-weight:bold; cursor:pointer; display:inline-flex; align-items:center; gap:2px;" title="Lihat grafik arus & saldo piutang"><span class="material-symbols-outlined" style="font-size:12px;">monitoring</span> Grafik</button>`;
                        let aksiCell = `<div style="display:inline-flex; align-items:center; justify-content:center; gap:5px;">${btnRemind}${btnGrafik}</div>`;

                        let warnaSisa = dSisa < 0 ? '#8AA624' : (dSisa === 0 ? '#888' : '#000');
                        let displaySisa = dSisa < 0 ? `- Rp ${nf.format(Math.abs(dSisa))}` : `Rp ${nf.format(dSisa)}`;

                        let warnaDelta = dlt.net > 0 ? '#c62828' : (dlt.net < 0 ? '#2e7d32' : '#888');
                        let displayDelta = dlt.net > 0 ? `+Rp ${nf.format(Math.round(dlt.net))}` : (dlt.net < 0 ? `-Rp ${nf.format(Math.round(Math.abs(dlt.net)))}` : `Rp 0`);
                        let titleDelta = `Pengambilan ${periodeDeltaPiutang}H: Rp ${nf.format(Math.round(dlt.tagihan))} | Uang Masuk: Rp ${nf.format(Math.round(dlt.bayar))}`;
                        let fmtRingkas = (v) => {
                            let a = Math.abs(v || 0);
                            if (a >= 1e9) return (a / 1e9).toFixed(1).replace(/\.0$/, '') + 'M';
                            if (a >= 1e6) return (a / 1e6).toFixed(1).replace(/\.0$/, '') + 'jt';
                            if (a >= 1e3) return Math.round(a / 1e3) + 'rb';
                            return Math.round(a);
                        };
                        let subDeltaHtml = (dlt.tagihan > 0 || dlt.bayar > 0)
                            ? `<div style="font-size:9px; font-weight:normal; color:#64748b; margin-top:2px;">Ambil ${fmtRingkas(dlt.tagihan)} · Masuk ${fmtRingkas(dlt.bayar)}</div>`
                            : '';

                        html += `<tr style="border-bottom:1px solid #eee; background:#fff;">
                    <td style="padding:8px 10px; font-weight:bold; color:#333;">${k}</td>
                    <td style="padding:8px 10px; text-align:right; font-weight:bold; color:${warnaSisa};">${displaySisa}</td>
                    <td style="padding:8px 10px; text-align:right; font-weight:bold; color:${warnaDelta};" title="${titleDelta}">${displayDelta}${subDeltaHtml}</td>
                    <td style="padding:8px 10px; text-align:right; color:#2e7d32;">Rp ${nf.format(dSehat)}</td>
                    <td style="padding:8px 10px; text-align:right; color:#f57c00;">Rp ${nf.format(dt15)}</td>
                    <td style="padding:8px 10px; text-align:right; color:#e65100;">Rp ${nf.format(dt30)}</td>
                    <td style="padding:8px 10px; text-align:right; color:#c62828;">Rp ${nf.format(dt60)}</td>
                    <td style="padding:8px 10px; text-align:center;">${aksiCell}</td>
                </tr>`;
                    });

                    if (html === "") html = `<tr><td colspan="8" style="text-align:center; padding:15px; color:#888;">Tidak ada piutang aktif.</td></tr>`;
                    tbody.innerHTML = html;

                    let warnaTotalDelta = tDeltaNet > 0 ? '#c62828' : (tDeltaNet < 0 ? '#2e7d32' : '#333');
                    let displayTotalDelta = tDeltaNet > 0 ? `+Rp ${nf.format(Math.round(tDeltaNet))}` : (tDeltaNet < 0 ? `-Rp ${nf.format(Math.round(Math.abs(tDeltaNet)))}` : `Rp 0`);

                    tfoot.innerHTML = `<tr>
                <td style="padding:10px; text-align:left;">TOTAL KESELURUHAN</td>
                <td style="padding:10px; text-align:right; color:#000;">Rp ${nf.format(tSisa)}</td>
                <td style="padding:10px; text-align:right; color:${warnaTotalDelta};">${displayTotalDelta}</td>
                <td style="padding:10px; text-align:right; color:#2e7d32;">Rp ${nf.format(tSehat)}</td>
                <td style="padding:10px; text-align:right; color:#f57c00;">Rp ${nf.format(t15)}</td>
                <td style="padding:10px; text-align:right; color:#e65100;">Rp ${nf.format(t30)}</td>
                <td style="padding:10px; text-align:right; color:#c62828;">Rp ${nf.format(t60)}</td>
                <td></td>
            </tr>`;

                    // Update Card Ringkasan Arus & Delta Piutang
                    let elSumTagihan = document.getElementById('delta_sum_tagihan');
                    let elSumBayar = document.getElementById('delta_sum_bayar');
                    let elSumNet = document.getElementById('delta_sum_net');
                    let elBanner = document.getElementById('delta_sum_banner');

                    if (elSumTagihan) elSumTagihan.innerText = `Rp ${nf.format(Math.round(tDeltaTagihan))}`;
                    if (elSumBayar) elSumBayar.innerText = `Rp ${nf.format(Math.round(tDeltaBayar))}`;
                    if (elSumNet) {
                        elSumNet.innerText = displayTotalDelta;
                        elSumNet.style.color = warnaTotalDelta;
                    }
                    if (elBanner) {
                        let rasioBayar = tDeltaTagihan > 0 ? Math.round((tDeltaBayar / tDeltaTagihan) * 100) : (tDeltaBayar > 0 ? 100 : 0);
                        let teksPeriodeGlobal = customDelta ? `periode ${customDelta.fullLabel}` : `${periodeDeltaPiutang} hari terakhir`;
                        if (tDeltaNet > 0) {
                            elBanner.style.background = '#ffebee';
                            elBanner.style.color = '#b71c1c';
                            elBanner.innerHTML = `<b>Minimal uang masuk Rp ${nf.format(Math.round(tDeltaNet))}</b> lagi agar total piutang ${teksPeriodeGlobal} tidak bertambah (rasio bayar: <b>${rasioBayar}%</b>).`;
                        } else if (tDeltaNet < 0) {
                            elBanner.style.background = '#e8f5e9';
                            elBanner.style.color = '#1b5e20';
                            elBanner.innerHTML = `Total piutang <b>menyusut Rp ${nf.format(Math.round(Math.abs(tDeltaNet)))}</b> pada ${teksPeriodeGlobal} — uang masuk melampaui tagihan baru (rasio bayar: <b>${rasioBayar}%</b>).`;
                        } else {
                            elBanner.style.background = '#f1f5f9';
                            elBanner.style.color = '#475569';
                            elBanner.innerHTML = `Arus piutang <b>impas (seimbang)</b> pada ${teksPeriodeGlobal}.`;
                        }
                    }

                    if (chartAgingPiutang) chartAgingPiutang.destroy();
                    let ctx = document.getElementById('chartAgingPiutang').getContext('2d');

                    let totalTelatChart = t15 + t30 + t60;
                    let grandTotal = tSehat + totalTelatChart;
                    if (grandTotal === 0) grandTotal = 1;

                    let pSehat = (tSehat / grandTotal * 100).toFixed(1);
                    let p15 = (t15 / grandTotal * 100).toFixed(1);
                    let p30 = (t30 / grandTotal * 100).toFixed(1);
                    let p60 = (t60 / grandTotal * 100).toFixed(1);

                    chartAgingPiutang = new Chart(ctx, {
                        type: 'bar',
                        data: {
                            labels: ['Rasio Kesehatan Piutang'],
                            datasets: [
                                { label: 'Sehat (<=15 Hr)', data: [pSehat], backgroundColor: '#2e7d32', stack: 'Stack 0' },
                                { label: 'Telat >15 Hr', data: [p15], backgroundColor: '#f57c00', stack: 'Stack 0' },
                                { label: 'Telat >30 Hr', data: [p30], backgroundColor: '#e65100', stack: 'Stack 0' },
                                { label: 'Telat >60 Hr', data: [p60], backgroundColor: '#c62828', stack: 'Stack 0' }
                            ]
                        },
                        options: {
                            indexAxis: 'y', responsive: true, maintainAspectRatio: false,
                            scales: { x: { stacked: true, max: 100, display: false }, y: { stacked: true, display: false } },
                            plugins: {
                                legend: { position: 'bottom', labels: { boxWidth: 10, font: { size: 10 } } },
                                datalabels: { color: '#fff', font: { weight: 'bold', size: 10 }, formatter: (val) => val > 0 ? val + '%' : '' },
                                tooltip: { callbacks: { label: function (context) { return context.dataset.label + ': ' + context.raw + '%'; } } }
                            }
                        }
                    });
                }

                function filterPiutang() {
                    let val = document.getElementById('search-piutang').value.toLowerCase();
                    let cards = document.querySelectorAll('.card-piutang-item');
                    cards.forEach(c => {
                        let nama = c.getAttribute('data-nama');
                        if (nama.includes(val)) c.style.display = 'block';
                        else c.style.display = 'none';
                    });
                }

                function renderListPiutang() {
                    let nf = new Intl.NumberFormat('id-ID'); let html = "";
                    let keys = Object.keys(dataPiutangLokal);

                    // KODE BARU: Sorting Terbesar ke Terkecil
                    keys.sort((a, b) => dataPiutangLokal[b].total_sisa - dataPiutangLokal[a].total_sisa);

                    let globalSehat = 0;
                    let globalTelat = 0;
                    let listTelatHtml = "";

                    keys.forEach(namaKey => {
                        let d = dataPiutangLokal[namaKey];
                        let safeClass = namaKey.replace(/[\s\W]/g, '');

                        let isDeposit = d.total_sisa < 0;
                        let isLunas = d.total_sisa === 0;
                        let warnaBorder = isDeposit ? "#8AA624" : (isLunas ? "#888" : (d.total_telat > 0 ? "#c62828" : "#8AA624"));
                        let displayTotal = isDeposit ? `- Rp ${nf.format(Math.abs(d.total_sisa))}` : `Rp ${nf.format(d.total_sisa)}`;

                        // KALKULASI REKAP GLOBAL & LIST JATUH TEMPO
                        if (d.total_sisa > 0) {
                            globalSehat += d.total_sehat || 0;
                            globalTelat += d.total_telat || 0;

                            if (d.total_telat > 0) {
                                listTelatHtml += `
                        <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:1px solid #eee; padding:8px 0;">
                            <div>
                                <div style="font-size:12px; font-weight:bold; color:#333;">${namaKey}</div>
                                <div style="font-size:10px; color:#c62828; font-weight:bold;">Telat: Rp ${nf.format(d.total_telat)}</div>
                            </div>
                            <button onclick="reminderCepatWA('${namaKey.replace(/'/g, "\\'")}')" style="background:#2196F3; color:white; border:none; padding:5px 10px; border-radius:4px; font-size:10px; font-weight:bold; cursor:pointer; display:flex; align-items:center; gap:3px;">
                                <span class="material-symbols-outlined" style="font-size:12px;">send_to_mobile</span> WA
                            </button>
                        </div>`;
                            }
                        }

                        let teksStatus = "";
                        if (isDeposit) {
                            teksStatus = `<div style="margin-top:4px;"><small style="color:#8AA624; font-weight:bold;"><span class="material-symbols-outlined" style="font-size:12px; vertical-align:middle;">account_balance_wallet</span> Deposit / Lebih Bayar</small></div>`;
                        } else if (isLunas) {
                            teksStatus = `<div style="margin-top:4px;"><small style="color:#888; font-weight:bold;"><span class="material-symbols-outlined" style="font-size:12px; vertical-align:middle;">check_circle</span> Lunas (Tidak Ada Tagihan)</small></div>`;
                        } else {
                            if (d.total_telat > 0 && d.total_sehat > 0) {
                                teksStatus = `<div style="line-height:1.4; margin-top:4px;"><small style="color:#c62828; font-weight:bold;"><span class="material-symbols-outlined" style="font-size:12px; vertical-align:middle;">warning</span> Telat: Rp ${nf.format(d.total_telat)}</small><br><small style="color:#8AA624; font-weight:bold;"><span class="material-symbols-outlined" style="font-size:12px; vertical-align:middle;">task_alt</span> Sehat: Rp ${nf.format(d.total_sehat)}</small></div>`;
                            } else if (d.total_telat > 0) {
                                teksStatus = `<div style="margin-top:4px;"><small style="color:#c62828; font-weight:bold;"><span class="material-symbols-outlined" style="font-size:12px; vertical-align:middle;">warning</span> Telat: Rp ${nf.format(d.total_telat)}</small></div>`;
                            } else {
                                teksStatus = `<div style="margin-top:4px;"><small style="color:#8AA624; font-weight:bold;"><span class="material-symbols-outlined" style="font-size:12px; vertical-align:middle;">task_alt</span> Sehat: Rp ${nf.format(d.total_sehat)}</small></div>`;
                            }
                        }

                        html += `<div class="rekap-card card-piutang-item" data-nama="${namaKey.toLowerCase()}" style="border-left: 4px solid ${warnaBorder}; margin-bottom: 12px; background: ${isDeposit ? '#f8fdf4' : (isLunas ? '#f5f5f5' : '#fff')}; opacity: ${isLunas ? '0.7' : '1'};">
                      <div style="display:flex; justify-content:space-between; align-items:center; cursor:pointer;" onclick="bukaDetailPiutang('${namaKey.replace(/'/g, "\\'")}', '${safeClass}', ${d.total_sisa})">
                          <div style="flex:1;"><strong style="font-size:14px; display:block;">${namaKey}</strong>${teksStatus}</div>
                          <div style="font-size:16px; font-weight:bold; text-align:right; color: ${isDeposit ? '#8AA624' : (isLunas ? '#888' : '#333')}">${displayTotal}</div>
                      </div>
                      
                      <div id="det_piutang_${safeClass}" class="hidden" style="margin-top:15px; border-top:1px dashed #DBE4C9; padding-top:10px;">
                          <div id="loader_det_${safeClass}" style="text-align:center; font-size:11px; color:#FEA405;"><span class="material-symbols-outlined icon-spin" style="font-size:14px; vertical-align:middle;">sync</span> Menarik rincian nota & bayar...</div>
                          <div id="content_det_${safeClass}" class="hidden"></div>
                      </div>
                  </div>`;
                    });

                    document.getElementById('piutang-list').innerHTML = html || "<div style='text-align:center; padding:20px;'>Tidak ada piutang/deposit aktif.</div>";

                    // INJEKSI HASIL HITUNGAN KE KOTAK DASHBOARD
                    let elSehat = document.getElementById('piutang_global_sehat');
                    let elTelat = document.getElementById('piutang_global_telat');
                    let elListTelat = document.getElementById('list_jatuh_tempo_global');

                    if (elSehat) elSehat.innerText = "Sehat: Rp " + nf.format(globalSehat);
                    if (elTelat) elTelat.innerText = "Rp " + nf.format(globalTelat);
                    if (elListTelat) elListTelat.innerHTML = listTelatHtml || "<div style='text-align:center; font-size:11px; color:#888; padding:10px;'>Alhamdulillah, semua piutang sehat/lancar! 🎉</div>";
                }

                function bukaDetailPiutang(namaRelasi, safeClass) {
                    let container = document.getElementById(`det_piutang_${safeClass}`);
                    let content = document.getElementById(`content_det_${safeClass}`);
                    let loader = document.getElementById(`loader_det_${safeClass}`);

                    if (!container.classList.contains('hidden')) { container.classList.add('hidden'); return; }
                    container.classList.remove('hidden');

                    if (loader) loader.classList.add('hidden');
                    if (content) content.classList.remove('hidden');

                    let nf = new Intl.NumberFormat('id-ID');
                    let d = dataPiutangLokal[namaRelasi];
                    let totalSisaKalkulasi = 0;
                    let htmlItems = "";

                    let arrDates = Object.values(d.dates).sort((a, b) => {
                        let partA = a.tgl.split('/'); let dA = new Date(partA[2], partA[1] - 1, partA[0]).getTime();
                        let partB = b.tgl.split('/'); let dB = new Date(partB[2], partB[1] - 1, partB[0]).getTime();
                        return dA - dB;
                    });

                    // Filter: Jika peternak tidak punya deposit (total_sisa >= 0),
                    // maka SEMBUNYIKAN pengambilan pakan yang sudah lunas (sisaNyata <= 0)
                    if (d.total_sisa >= 0) {
                        arrDates = arrDates.filter(nota => nota.sisaNyata > 0);
                    }

                    arrDates.forEach(nota => {
                        totalSisaKalkulasi += nota.sisaNyata;
                        let rincianHtml = nota.items.map(it => {
                            let warnaNominal = it.nominal < 0 ? "#8AA624" : "#333";
                            return `<div style="display:flex; justify-content:space-between; font-size:11px; color:#555; padding:4px 0; border-bottom:1px solid #f0f0f0;">
                              <span>- ${it.pakan} (${it.qty} ${it.satuan})</span>
                              <span style="font-weight:bold; color:${warnaNominal};">Rp ${nf.format(it.nominal)}</span>
                          </div>`;
                        }).join('');

                        // 🔥 SMART VALIDATOR UNTUK TAMPILAN RINCIAN LAYAR
                        let sumPotongan = 0;
                        if (nota.potonganMasuk) nota.potonganMasuk.forEach(p => sumPotongan += Math.abs(p.nominal));

                        if (nota.potonganMasuk && nota.potonganMasuk.length > 0 && Math.abs(sumPotongan - nota.dp) < 1) {
                            let potongHtml = nota.potonganMasuk.map(pot => {
                                let textDepan = pot.metode === "Retur Barang" ? `[RETUR: ${pot.pakanRetur}]` : `[BAYAR: ${pot.metode}]`;
                                let colorText = pot.metode === "Retur Barang" ? "#e65100" : "#15803d";
                                return `<div style="display:flex; justify-content:space-between; font-size:10px; color:${colorText}; padding:3px 0; border-bottom:1px dashed #eee;">
                                  <span><i>- ${textDepan} tgl ${pot.tglBayar}</i></span>
                                  <span style="font-weight:bold;">- Rp ${nf.format(pot.nominal)}</span>
                              </div>`;
                            }).join('');
                            rincianHtml += `<div style="margin-top:5px; padding-top:5px; border-top:1px solid #ddd;">${potongHtml}</div>`;
                        }

                        let lampu = nota.isTelat ? `<span class="material-symbols-outlined" style="font-size:16px; color:#c62828; vertical-align:middle;">error</span>` : `<span class="material-symbols-outlined" style="font-size:16px; color:#FEA405; vertical-align:middle;">schedule</span>`;
                        let warnaJT = nota.isTelat ? "#c62828" : "#888";
                        let valStr = encodeURIComponent(JSON.stringify(nota));

                        let infoKanan = `<div style="text-align:right;">
                                    <div style="font-weight:bold; color:#888; font-size:11px; text-decoration:line-through;">Rp ${nf.format(Math.abs(nota.tagihan))}</div>
                                    <div style="font-size:9px; color:#FEA405; font-weight:bold;">Ter-DP: Rp ${nf.format(nota.dp)}</div>
                                    <div style="font-weight:bold; color:#333; font-size:13px; margin-top:2px;">Rp ${nf.format(nota.sisaNyata)}</div>
                                 </div>`;
                        if (nota.dp === 0) infoKanan = `<div style="font-weight:bold; color:#333; text-align:right; font-size:13px;">Rp ${nf.format(nota.sisaNyata)}</div>`;

                        htmlItems += `<div style="padding:10px 0; border-bottom:1px solid #eee;">
                  <div style="display:flex; justify-content:space-between; align-items:flex-start;">
                      <div style="display:flex; align-items:flex-start; gap:8px;">
                          <input type="checkbox" id="chk_${safeClass}_${nota.tgl.replace(/\//g, '')}" class="chk-inv-${safeClass}" value='${valStr}' data-nominal="${nota.sisaNyata}" style="width:20px; height:20px; margin-top:2px;" ${nota.sisaNyata > 0 ? 'checked' : ''} onchange="hitungPreviewSubtotal('${safeClass}')">
                          <div style="cursor:pointer; line-height:1.2;" onclick="document.getElementById('rincian_${safeClass}_${nota.tgl.replace(/\//g, '')}').classList.toggle('hidden')">
                              <b style="color:#8AA624; font-size:13px;">${lampu} ${nota.tgl}</b><br>
                              <span style="font-size:10px; font-weight:bold; color:${warnaJT};">${nota.jt}</span><br>
                              <span style="font-size:10px; color:#888;">(Lihat rincian ▾)</span>
                          </div>
                      </div>
                      ${infoKanan}
                  </div>
                  <div id="rincian_${safeClass}_${nota.tgl.replace(/\//g, '')}" class="hidden" style="margin-top:8px; border-top:1px dashed #DBE4C9; padding-top:8px; padding-left:28px;">${rincianHtml}</div>
              </div>`;
                    });

                    let riwayatHtml = "";
                    if (d.riwayat.length > 0) {
                        riwayatHtml = `<div style="margin-top:15px; border-top:1px dashed #DBE4C9; padding-top:10px; margin-bottom: 10px;">
                  <strong style="font-size:12px; color:#8AA624; display:flex; align-items:center; gap:5px; margin-bottom:8px;"><span class="material-symbols-outlined" style="font-size:16px;">history</span> Riwayat Saldo & Uang Masuk</strong>
                  <div style="max-height:200px; overflow-y:auto;">`;
                        d.riwayat.forEach((byr, idxRw) => {
                            let bParts = byr.tgl.split('-'); let bTglStr = bParts.length === 3 ? `${bParts[2]}/${bParts[1]}/${bParts[0].substring(2)}` : byr.tgl;

                            let totalNominalAsli = byr.nominal !== undefined ? byr.nominal : 0;
                            if (byr.nominal === undefined) {
                                totalNominalAsli = byr.sisaBayar;
                                byr.detailPotongan.forEach(pot => { totalNominalAsli += pot.jumlah; });
                            }

                            let ketText = ``;

                            // SULAP TEKS: Munculkan keterangan Pakan Retur
                            if (byr.metode === "Retur Barang") {
                                ketText += `<b style="color:#e65100; font-size:11px;">[BARANG DIKEMBALIKAN] ${byr.pakanRetur || 'Pakan'}</b><br>`;
                            }

                            if (byr.detailPotongan && byr.detailPotongan.length > 0) {
                                ketText += `<span style="font-size:9px; color:#555; line-height:1.4;"><i>Memotong:</i><br>`;
                                byr.detailPotongan.forEach(pot => {
                                    let nParts = pot.tglNota.split('-'); let nTglStr = nParts.length === 3 ? `${nParts[2]}/${nParts[1]}/${nParts[0].substring(2)}` : pot.tglNota;
                                    if (pot.isTunai) {
                                        ketText += `• <b style="color:#15803d;">[BAYAR TUNAI]</b> Nota ${nTglStr}<br>`;
                                    } else {
                                        ketText += `• ${nTglStr}: (Rp ${nf.format(pot.hutangSblm)}) - Rp ${nf.format(pot.jumlah)} = Sisa Rp ${nf.format(pot.sisaAkhir)}<br>`;
                                    }
                                });
                                ketText += `</span>`;
                            }

                            if (byr.sisaBayar > 0 && !byr.isTarikDeposit) ketText += `Sisa DP: Rp ${nf.format(byr.sisaBayar)}<br>`;

                            if (byr.isTarikDeposit) {
                                ketText = `<i style="color:#c62828;">Penarikan Deposit / Pembulatan Tagihan</i>`;
                            } else if (ketText === '' || ketText.includes('BARANG DIKEMBALIKAN')) {
                                if (byr.detailPotongan.length === 0 && byr.sisaBayar <= 0) ketText += `<i>Belum digunakan.</i>`;
                            }

                            let linkBukti = (typeof buildBuktiDanInvoiceLinksCBL === 'function')
                                ? buildBuktiDanInvoiceLinksCBL(byr.bukti_url, byr.keterangan || byr.raw?.keterangan || '', 'pill')
                                : ((byr.bukti_url && byr.bukti_url.length > 5 && byr.bukti_url !== "-") ? `<a href="${byr.bukti_url}" target="_blank" onclick="event.stopPropagation();" style="margin-left:8px; background:#e3f2fd; padding:2px 6px; border-radius:8px; color:#1565c0; text-decoration:none; display:inline-flex; align-items:center; gap:3px; font-size:9px; font-weight:600; line-height:1;"><span class="material-symbols-outlined" style="font-size:11px;">receipt_long</span> Bukti Bayar</a>` : "");

                            let warnaNominal = totalNominalAsli < 0 ? '#c62828' : '#8AA624';
                            let tandaNominal = totalNominalAsli < 0 ? '-' : '+';
                            let bgWarna = totalNominalAsli < 0 ? '#fff3e0' : '#f8fdf4';
                            let borderWarna = totalNominalAsli < 0 ? '#ffe0b2' : '#DBE4C9';

                            riwayatHtml += `<div style="background:${bgWarna}; border:1px solid ${borderWarna}; border-radius:6px; padding:8px; margin-bottom:6px; cursor:pointer;" onclick="document.getElementById('det_rw_${safeClass}_${idxRw}').classList.toggle('hidden')">
                      <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:1px solid #eee; padding-bottom:4px;">
                          <div><span style="font-weight:bold; font-size:11px;">Tgl: ${bTglStr}</span> ${linkBukti}</div>
                          <span style="color:${warnaNominal}; font-weight:bold; font-size:11px;">${tandaNominal} Rp ${nf.format(Math.abs(totalNominalAsli))}</span>
                      </div>
                      <div id="det_rw_${safeClass}_${idxRw}" class="hidden" style="margin-top:6px; font-size:10px; color:#555; line-height:1.4;">${ketText}</div>
                  </div>`;
                        });
                        riwayatHtml += `</div></div>`;
                    }

                    let actionButtons = "";
                    if (htmlItems !== "") {
                        actionButtons = `
                <div style="display:flex; justify-content:space-between; margin-bottom:10px; font-size:11px; font-weight:bold;">
                    <span style="color:#8AA624; cursor:pointer; padding:5px 8px; border:1px solid #8AA624; border-radius:4px;" onclick="toggleSelectSemua('${safeClass}', true)"><span class="material-symbols-outlined" style="font-size:14px; vertical-align:middle;">check_box</span> Pilih Semua</span>
                    <span style="color:#FEA405; cursor:pointer; padding:5px 8px; border:1px solid #FEA405; border-radius:4px;" onclick="toggleSelectSemua('${safeClass}', false)"><span class="material-symbols-outlined" style="font-size:14px; vertical-align:middle;">check_box_outline_blank</span> Kosongkan</span>
                </div>
                <div style="max-height: 250px; overflow-y: auto; padding-right:5px; margin-bottom:10px;">${htmlItems}</div>
                <div style="display:flex; justify-content:space-between; font-weight:bold; font-size:13px; margin-bottom:10px; border-top:1px solid #DBE4C9; padding-top:10px;">
                    <span>Total Pilihan:</span><span id="tot_pilihan_${safeClass}" style="color:#8AA624;">Rp ${nf.format(totalSisaKalkulasi)}</span>
                </div>`;

                        if (!window.isCustomerPortal) {
                            actionButtons += `
                    ${riwayatHtml}
                    <div style="display:flex; gap:10px;">
                        <button class="btn-submit" onclick="siapkanInvoice('${namaRelasi.replace(/'/g, "\\'")}')" style="margin-top:5px; font-size:13px; padding:10px; background:#8AA624; flex:1;"><span class="material-symbols-outlined" style="font-size:16px;">print</span> Cetak Invoice</button>
                    </div>
                    <div style="display:flex; gap:10px; margin-top:5px;">
                        <button class="btn-submit" onclick="reminderCepatWA('${namaRelasi.replace(/'/g, "\\'")}')" style="margin-top:0; font-size:11px; padding:8px; background:#FEA405; flex:1;"><span class="material-symbols-outlined" style="font-size:14px;">notifications_active</span> Reminder WA</button>
                        <button class="btn-submit" onclick="bagikanLinkPortal('${namaRelasi.replace(/'/g, "\\'")}')" style="margin-top:0; font-size:11px; padding:8px; background:#4A90E2; flex:1;"><span class="material-symbols-outlined" style="font-size:14px;">link</span> Link Portal</button>
                    </div>`;
                        } else { actionButtons += riwayatHtml; }
                    } else {
                        actionButtons = `
                ${riwayatHtml}
                <div style="text-align:center; padding:15px; background:#f8fdf4; border:1px dashed #8AA624; border-radius:8px; color:#8AA624; font-weight:bold;">Konsumen ini sedang tidak memiliki tunggakan (Lunas/Deposit).</div>`;

                        if (!window.isCustomerPortal) {
                            actionButtons += `
                    <div style="display:flex; justify-content:center; margin-top:10px;">
                        <button class="btn-submit" onclick="bagikanLinkPortal('${namaRelasi.replace(/'/g, "\\'")}')" style="margin-top:0; font-size:11px; padding:8px; background:#4A90E2; width:auto;"><span class="material-symbols-outlined" style="font-size:14px;">link</span> Bagikan Link Portal Konsumen</button>
                    </div>`;
                        }
                    }

                    content.innerHTML = actionButtons;
                }

                function reminderCepatWA(namaKey) {
                    let d = dataPiutangLokal[namaKey];
                    if (!d || d.total_telat <= 0) return;

                    let namaPeternak = namaKey.split('-')[0].trim();
                    let relData = globalRelasi.find(r => r.nama.toLowerCase() === namaPeternak.toLowerCase());
                    let hpRaw = relData ? (relData.wa || relData.hp) : "";
                    let hpFormated = formatWA(hpRaw);

                    let nf = new Intl.NumberFormat('id-ID');
                    let nominalTelat = d.total_telat;
                    let totalPiutang = d.total_sisa;

                    let rincianTelat = "";
                    let arrDates = Object.values(d.dates).sort((a, b) => {
                        let pA = a.tgl.split('/'); let dA = new Date(pA[2], pA[1] - 1, pA[0]).getTime();
                        let pB = b.tgl.split('/'); let dB = new Date(pB[2], pB[1] - 1, pB[0]).getTime();
                        return dA - dB;
                    });

                    arrDates.forEach(dateObj => {
                        if (dateObj.isTelat && dateObj.sisaNyata > 0) {
                            if (dateObj.dp > 0) {
                                rincianTelat += `- Tgl ${dateObj.tgl}: *Rp ${nf.format(dateObj.sisaNyata)}* (Total Bon Rp ${nf.format(dateObj.tagihan)}, Ter-DP Rp ${nf.format(dateObj.dp)})\n`;
                            } else {
                                rincianTelat += `- Tgl ${dateObj.tgl}: *Rp ${nf.format(dateObj.sisaNyata)}*\n`;
                            }
                        }
                    });

                    let teksWA = `Assalamualaikum Bpk/Ibu ${namaPeternak},\n\nMengingatkan untuk tagihan pakan yang sudah jatuh tempo dengan rincian sebagai berikut:\n\n${rincianTelat}\n*Total Tagihan Jatuh Tempo: Rp ${nf.format(nominalTelat)}*\nTotal Semua Piutang: Rp ${nf.format(totalPiutang)}\n\nJika Bapak/Ibu sudah melakukan transfer, mohon bantuannya mengirimkan foto bukti transfer ke WA ini agar Kartu Piutang langsung kami perbarui. Terima kasih.`;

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
                        alert("⚠️ Nomor WA belum ada di database Konsumen.\n\n✅ Teks pengingat otomatis di-copy! Silakan paste manual di chat WhatsApp peternak.");
                    }
                }

                function toggleSelectSemua(safeClass, isSelect) { let checkboxes = document.querySelectorAll(`.chk-inv-${safeClass}`); checkboxes.forEach(cb => { cb.checked = isSelect; }); hitungPreviewSubtotal(safeClass); }
                function hitungPreviewSubtotal(safeClass) { let checkboxes = document.querySelectorAll(`.chk-inv-${safeClass}:checked`); let subtotal = 0; checkboxes.forEach(cb => { subtotal += parseFloat(cb.getAttribute('data-nominal')); }); document.getElementById(`tot_pilihan_${safeClass}`).innerText = "Rp " + new Intl.NumberFormat('id-ID').format(subtotal); }

                function siapkanInvoice(namaKey) {
                    namaKonsumenAktif = namaKey; let safeClass = namaKey.replace(/[\s\W]/g, ''); let checkboxes = document.querySelectorAll(`.chk-inv-${safeClass}:checked`);
                    if (checkboxes.length === 0) return alert("Pilih minimal 1 tanggal pengambilan untuk di-invoice!");

                    itemInvoiceTerpilih = [];
                    Array.from(checkboxes).forEach(cb => {
                        let parsed;
                        try {
                            parsed = JSON.parse(decodeURIComponent(cb.value));
                        } catch (e) {
                            parsed = JSON.parse(cb.value.replace(/&#39;/g, "'"));
                        }

                        // 1. Masukkan Rincian Item Pakan
                        if (parsed.items) {
                            parsed.items.forEach(i => {
                                i.tgl = parsed.tgl;
                                itemInvoiceTerpilih.push(i);
                            });
                        }

                        // 🔥 SMART VALIDATOR: Cek apakah riwayat potongan selaras dengan sisa DP di layar
                        let sumPotongan = 0;
                        if (parsed.potonganMasuk) {
                            parsed.potonganMasuk.forEach(p => sumPotongan += Math.abs(p.nominal));
                        }

                        // JIKA SELARAS (Kasus Rumini / Mulki) -> Cetak rincian dengan urutan DP
                        if (parsed.potonganMasuk && parsed.potonganMasuk.length > 0 && Math.abs(sumPotongan - parsed.dp) < 1) {
                            parsed.potonganMasuk.forEach((pot, indexPot) => {
                                let prefix = pot.metode === "Retur Barang" ? `[Potongan Retur: ${pot.pakanRetur || 'Pakan'}]` : `[Potong Deposit]`;
                                let teksTgl = pot.tglBayar ? ` Uang masuk tgl ${pot.tglBayar}` : "";

                                itemInvoiceTerpilih.push({
                                    tgl: parsed.tgl, // 🔥 KUNCI MUTLAK: Tetap pakai Tanggal DO Pengambilan (01/08/2026)
                                    isPotongan: true,
                                    pakan: `${prefix}${teksTgl}`, // Hasil: [Potongan DP 1] Uang masuk tgl 19/08/2026
                                    qty: 0,
                                    satuan: '-',
                                    nominal: -Math.abs(pot.nominal)
                                });
                            });
                        }
                        // JIKA BENTROK KARENA HUTANG LAMA TERSEMBUNYI (Kasus Asep Dani)
                        else if (parsed.dp > 0) {
                            let tglTeks = "";
                            if (parsed.potonganMasuk && parsed.potonganMasuk.length > 0) {
                                let uniqueDates = [...new Set(parsed.potonganMasuk.map(p => p.tglBayar))];
                                tglTeks = ` Uang masuk tgl ${uniqueDates.join(', ')}`;
                            }

                            itemInvoiceTerpilih.push({
                                tgl: parsed.tgl, // 🔥 KUNCI MUTLAK: Tetap pakai Tanggal DO Pengambilan
                                isPotongan: true,
                                pakan: `[Potong Deposit / Bayar Sebagian]${tglTeks}`,
                                qty: 0,
                                satuan: '-',
                                nominal: -Math.abs(parsed.dp)
                            });
                        }
                    });

                    // Urutkan: Pakan di atas, Ongkir di tengah, Potongan Retur/DP paling bawah
                    itemInvoiceTerpilih.sort((a, b) => {
                        let tglA = a.tgl.split('/'); let dateA = new Date(tglA[2], tglA[1] - 1, tglA[0]).getTime();
                        let tglB = b.tgl.split('/'); let dateB = new Date(tglB[2], tglB[1] - 1, tglB[0]).getTime();
                        if (dateA !== dateB) return dateA - dateB;

                        let isPotA = a.isPotongan ? 1 : 0;
                        let isPotB = b.isPotongan ? 1 : 0;
                        if (isPotA !== isPotB) return isPotA - isPotB;

                        let isOngkirA = a.pakan ? a.pakan.toLowerCase().includes('ongkir') : false;
                        let isOngkirB = b.pakan ? b.pakan.toLowerCase().includes('ongkir') : false;
                        if (isOngkirA && !isOngkirB) return 1;
                        if (!isOngkirA && isOngkirB) return -1;
                        return 0;
                    });

                    document.getElementById('inv_input_cash').checked = false;
                    document.getElementById('wrap_inv_nominal').classList.add('hidden');
                    document.getElementById('inv_nominal_cash').value = "";
                    document.getElementById('inv_input_diskon').checked = false;
                    document.getElementById('inv_input_ket').value = "";
                    document.getElementById('inv_input_tgl').valueAsDate = new Date();

                    updatePreviewInvoice();
                    let modalInvEl = document.getElementById('modal-invoice');
                    if (modalInvEl) {
                        // Pindahkan ke document.body agar selalu tampil di atas sidebar menu (#main-nav) & tidak terkunci stacking context
                        if (modalInvEl.parentElement !== document.body) document.body.appendChild(modalInvEl);
                        modalInvEl.classList.remove('hidden');
                        modalInvEl.scrollTop = 0;
                    }
                }

                function terbilangRupiah(angka) {
                    var bilangan = ['', 'Satu', 'Dua', 'Tiga', 'Empat', 'Lima', 'Enam', 'Tujuh', 'Delapan', 'Sembilan', 'Sepuluh', 'Sebelas'];
                    if (angka < 12) return bilangan[angka]; if (angka < 20) return terbilangRupiah(angka - 10) + ' Belas'; if (angka < 100) return terbilangRupiah(Math.floor(angka / 10)) + ' Puluh ' + bilangan[angka % 10]; if (angka < 200) return 'Seratus ' + terbilangRupiah(angka - 100); if (angka < 1000) return terbilangRupiah(Math.floor(angka / 100)) + ' Ratus ' + terbilangRupiah(angka % 100); if (angka < 2000) return 'Seribu ' + terbilangRupiah(angka - 1000); if (angka < 1000000) return terbilangRupiah(Math.floor(angka / 1000)) + ' Ribu ' + terbilangRupiah(angka % 1000); if (angka < 1000000000) return terbilangRupiah(Math.floor(angka / 1000000)) + ' Juta ' + terbilangRupiah(angka % 1000000); return 'Nominal terlalu besar';
                }
                function toggleInputCashIn() {
                    let chk = document.getElementById('inv_input_cash');
                    let wrap = document.getElementById('wrap_inv_nominal');
                    let input = document.getElementById('inv_nominal_cash');
                    if (chk.checked) {
                        wrap.classList.remove('hidden');
                        // Tarik angka grand total dari atribut modal
                        let grandTotal = parseFloat(document.getElementById('modal-invoice').getAttribute('data-total')) || 0;
                        input.value = new Intl.NumberFormat('id-ID').format(grandTotal);
                        input.setAttribute('data-max', grandTotal);
                    } else {
                        wrap.classList.add('hidden');
                        input.value = "";
                    }
                }

                function formatAndValidateCashIn(el) {
                    let val = el.value.replace(/[^0-9]/g, '');
                    if (val !== "") {
                        let num = parseFloat(val);
                        // Batasan 'max' dicabut sesuai permintaan agar bisa bayar lebih dari plafon tagihan
                        el.value = new Intl.NumberFormat('id-ID').format(num);
                    } else {
                        el.value = "";
                    }
                }

                function updatePreviewInvoice() {
                    let nf = new Intl.NumberFormat('id-ID'); let valInputTgl = document.getElementById('inv_input_tgl').value; let tgl = valInputTgl ? new Date(valInputTgl) : new Date();
                    let dd = ("0" + tgl.getDate()).slice(-2), mm = ("0" + (tgl.getMonth() + 1)).slice(-2), yy = tgl.getFullYear().toString().slice(-2); let tglText = `${dd}/${mm}/${tgl.getFullYear()}`;
                    let namaBersih = namaKonsumenAktif.split('-')[0].replace(/^(Bpk\.\s*|Ibu\.\s*)/i, '').trim(); let firstLetter = namaBersih.charAt(0).toUpperCase(); let consonantsNama = namaBersih.substring(1).replace(/[AEIOUaeiou\s\.\-]/g, '').toUpperCase(); let kodeNama = firstLetter + (consonantsNama.length >= 2 ? consonantsNama.substring(0, 2) : (consonantsNama + "XX").substring(0, 2));
                    let alamatStr = (dataPiutangLokal[namaKonsumenAktif] && dataPiutangLokal[namaKonsumenAktif].alamat) ? dataPiutangLokal[namaKonsumenAktif].alamat : ""; let consAlamat = alamatStr.replace(/[AEIOUaeiou\s\.\,\-]/g, '').toUpperCase(); let kodeAlamat = (consAlamat.length >= 3 ? consAlamat.substring(0, 3) : (consAlamat + "XXX").substring(0, 3));
                    let displayNoInv = `INV-${dd}/${mm}/${yy}-${kodeNama}-${kodeAlamat}`; let safeFileNameNo = `INV ${namaKonsumenAktif} - INV-${dd}${mm}${yy}-${kodeNama}-${kodeAlamat}`;

                    let isDiskonChecked = document.getElementById('inv_input_diskon').checked;
                    let diskon = 0;
                    if (isDiskonChecked) {
                        let totalQtyDiskon = 0;

                        itemInvoiceTerpilih.forEach(it => {
                            // FIX: Pakai tglText yang formatnya dd/MM/yyyy (4 digit tahun)
                            if (!it.isSisa && it.tgl === tglText) {
                                if (typeof isPakanDiskonCash === 'function' ? isPakanDiskonCash(it.pakan) : (String(it.pakan).toLowerCase().includes("mako") || String(it.pakan).toLowerCase().includes("meal mix") || String(it.pakan).toLowerCase().includes("kopra"))) {
                                    totalQtyDiskon += (parseFloat(it.qty) || 0);
                                }
                            }
                        });
                        diskon = totalQtyDiskon * 50;
                    }

                    let ket = document.getElementById('inv_input_ket').value || "-";

                    let currentSisaPiutang = dataPiutangLokal[namaKonsumenAktif] ? dataPiutangLokal[namaKonsumenAktif].total_sisa : 0;
                    if (currentSisaPiutang < -0.01) {
                        let depositUpdate = Math.abs(currentSisaPiutang) + diskon;
                        if (ket === "-") ket = "";
                        else ket += "\n\n";
                        ket += `Info: Sisa Saldo/Deposit: Rp ${nf.format(depositUpdate)}`;
                    }

                    document.getElementById('inv_pdf_no').innerText = displayNoInv; document.getElementById('inv_pdf_tgl').innerText = tglText; document.getElementById('inv_pdf_nama').innerText = namaKonsumenAktif.split('-')[0].trim(); document.getElementById('inv_pdf_alamat').innerText = alamatStr || "-";
                    let len = itemInvoiceTerpilih.length;
                    let effectiveLen = len > 10 ? Math.ceil(len / 2) : len;
                    let pad = "6px"; let fSize = "11px"; let lHeight = "1.4"; let headSize = "11px"; let printArea = document.getElementById('area-cetak-invoice');
                    printArea.style.padding = "25px 40px 10px 40px";
                    if (effectiveLen > 6) { pad = "4px"; fSize = "10px"; lHeight = "1.3"; headSize = "10px"; }
                    if (effectiveLen > 10) { pad = "3px"; fSize = "9px"; lHeight = "1.2"; headSize = "9px"; printArea.style.padding = "20px 35px 10px 35px"; }

                    let ths = document.querySelectorAll('.inv-table th'); ths.forEach(th => { th.style.padding = pad; th.style.fontSize = headSize; });

                    // --- ADJUST POTONGAN DEPOSIT SECARA DINAMIS JIKA ADA DISKON ---
                    if (diskon > 0) {
                        let feedSubtotal = 0;
                        itemInvoiceTerpilih.forEach(it => {
                            if (!it.isPotongan && !it.isSisa) {
                                let qty = parseFloat(it.qty) || 1;
                                let hargaRec = Number(it.hargaSatuan || it.harga_satuan || 0);
                                if (hargaRec <= 0 && Number(it.nominal) > 0 && qty > 0) {
                                    hargaRec = Number(it.nominal) / qty;
                                }
                                if (hargaRec <= 0 && (!it.nominal || Number(it.nominal) === 0)) {
                                    let matchPakan = typeof getMasterPakanInfo === 'function'
                                        ? getMasterPakanInfo(it.pakan)
                                        : ((window.currentItems || []).find(x => x.nama.toLowerCase() === it.pakan.toLowerCase()));
                                    if (matchPakan && matchPakan.harga > 0) {
                                        let fallbackHarga = (Number(matchPakan.harga_grosir) > 0 && qty >= (window.GROSIR_MIN_KG || 500)) ? matchPakan.harga_grosir : matchPakan.harga;
                                        feedSubtotal += fallbackHarga * qty;
                                    } else {
                                        feedSubtotal += Number(it.nominal) || 0;
                                    }
                                } else {
                                    feedSubtotal += Number(it.nominal) > 0 ? Number(it.nominal) : (hargaRec * qty);
                                }
                            }
                        });

                        let realTagihan = feedSubtotal - diskon;
                        let totalPotongan = 0;
                        itemInvoiceTerpilih.forEach(it => {
                            if (it.isPotongan) totalPotongan += Math.abs(it.nominal);
                        });

                        if (totalPotongan > realTagihan && realTagihan >= 0) {
                            let kelebihan = totalPotongan - realTagihan;
                            for (let i = 0; i < itemInvoiceTerpilih.length; i++) {
                                let it = itemInvoiceTerpilih[i];
                                if (it.isPotongan) {
                                    let nom = Math.abs(it.nominal);
                                    if (kelebihan > 0) {
                                        let potongIni = Math.min(nom, kelebihan);
                                        it.nominal = -(nom - potongIni);
                                        kelebihan -= potongIni;
                                    }
                                }
                            }
                        }
                    }

                    let groupedItems = {};
                    itemInvoiceTerpilih.forEach(it => {
                        if (!groupedItems[it.tgl]) groupedItems[it.tgl] = { pakanItems: [], potonganItems: [], totalAsli: 0, totalPotongan: 0 };
                        if (it.isPotongan || it.isSisa) {
                            groupedItems[it.tgl].potonganItems.push(it);
                            groupedItems[it.tgl].totalPotongan += Math.abs(it.nominal);
                        } else {
                            groupedItems[it.tgl].pakanItems.push(it);

                            let dynamicNominal = Number(it.nominal) || 0;
                            let qtyItem = parseFloat(it.qty) || 0;
                            let hargaItem = Number(it.hargaSatuan || it.harga_satuan || 0);
                            if (hargaItem <= 0 && dynamicNominal > 0 && qtyItem > 0) {
                                hargaItem = dynamicNominal / qtyItem;
                            }
                            if (hargaItem > 0) {
                                it.hargaSatuan = hargaItem;
                                if (dynamicNominal <= 0 && qtyItem > 0) {
                                    dynamicNominal = hargaItem * qtyItem;
                                    it.nominal = dynamicNominal;
                                }
                            } else if (dynamicNominal <= 0) {
                                let matchPakan = typeof getMasterPakanInfo === 'function'
                                    ? getMasterPakanInfo(it.pakan)
                                    : ((window.currentItems || []).find(x => x.nama.toLowerCase() === it.pakan.toLowerCase()));
                                if (matchPakan && matchPakan.harga > 0) {
                                    let qty = qtyItem || 1;
                                    let fallbackHarga = (Number(matchPakan.harga_grosir) > 0 && qty >= (window.GROSIR_MIN_KG || 500)) ? matchPakan.harga_grosir : matchPakan.harga;
                                    dynamicNominal = fallbackHarga * qty;
                                    it.nominal = dynamicNominal;
                                    it.hargaSatuan = fallbackHarga;
                                }
                            }
                            groupedItems[it.tgl].totalAsli += dynamicNominal;
                        }
                    });

                    let subtotal = 0;
                    let barisIndex = 1;
                    let uniqueTgls = [...new Set(itemInvoiceTerpilih.map(it => it.tgl))];

                    let allTrs = [];
                    let vectorRows = [];
                    const formatNamaPakanInvoice = (namaPakan, hargaSatuanVal, tglIso) => {
                        const baseNama = String(namaPakan || '');
                        if (!tglIso || tglIso < '2026-12-05' || baseNama.toLowerCase().includes('ongkir')) {
                            return baseNama;
                        }
                        const info = typeof getMasterPakanInfo === 'function' ? getMasterPakanInfo(baseNama) : null;
                        if (!info || Number(info.harga_grosir || 0) <= 0) return baseNama;
                        const hBulat = Math.round(Number(hargaSatuanVal || 0));
                        if (hBulat === Math.round(Number(info.harga_grosir))) return `${baseNama} (Grosir)`;
                        if (hBulat === Math.round(Number(info.harga || 0))) return `${baseNama} (Reguler)`;
                        return baseNama;
                    };

                    uniqueTgls.forEach(tgl => {
                        let group = groupedItems[tgl];
                        if (group.pakanItems.length === 0 && group.potonganItems.length === 0) return;

                        let pTgl = String(tgl || '').split('/');
                        let tglIso = pTgl.length === 3 ? `${pTgl[2]}-${pTgl[1]}-${pTgl[0]}` : '';

                        let sisaBersih = group.totalAsli - group.totalPotongan;
                        subtotal += sisaBersih;

                        if (group.totalPotongan > 0) {
                            let rincianArr = group.pakanItems.map(it => {
                                let harga = it.hargaSatuan > 0 ? it.hargaSatuan : (it.nominal / (it.qty || 1));
                                let safeSatuan = it.satuan || (it.pakan.toLowerCase().includes('ongkir') ? 'Rit' : 'Kg');
                                if (it.pakan.toLowerCase().includes('ongkir')) {
                                    return `(${it.pakan} Rp ${nf.format(harga)})`;
                                }
                                let namaTampil = formatNamaPakanInvoice(it.pakan, harga, tglIso);
                                return `(${namaTampil} ${it.qty}${safeSatuan} x @${nf.format(harga)})`;
                            });
                            let deskripsi = rincianArr.join(" + ");

                            let ketList = group.potonganItems.map(p => {
                                let pName = p.pakan.replace(/\[.*?\]/g, '').trim();
                                return pName;
                            }).filter(Boolean);
                            let uniqueKets = [...new Set(ketList)].join(", ");

                            let labelPotongan = sisaBersih > 0 ? "DP" : "Potong Deposit";
                            let infoKeterangan = uniqueKets ? `(${labelPotongan} ${uniqueKets})` : `(${labelPotongan})`;

                            if (deskripsi === "") {
                                deskripsi = `<b>Total: Rp ${nf.format(group.totalAsli)} - Rp ${nf.format(group.totalPotongan)} ${infoKeterangan}</b>`;
                            } else {
                                deskripsi += `<br><span style="color:#000; font-size:0.9em;"><b>Total: Rp ${nf.format(group.totalAsli)} - Rp ${nf.format(group.totalPotongan)} ${infoKeterangan}</b></span>`;
                            }

                            let rowNo = barisIndex++;
                            let plainDescTop = rincianArr.join(" + ");
                            let plainDescBold = `Total: Rp ${nf.format(group.totalAsli)} - Rp ${nf.format(group.totalPotongan)} ${infoKeterangan}`;
                            vectorRows.push({
                                no: String(rowNo),
                                tgl: String(tgl || ''),
                                isMerged: true,
                                descTop: plainDescTop,
                                descBold: plainDescBold,
                                total: nf.format(sisaBersih)
                            });

                            allTrs.push(`<tr style="page-break-inside: avoid; break-inside: avoid; font-size:${fSize}; line-height:${lHeight}; color:#000000; font-weight:500;">
                            <td style="padding:${pad}; border:0.5px solid #000; text-align:center;">${rowNo}</td>
                            <td style="padding:${pad}; border:0.5px solid #000; text-align:center;">${tgl}</td>
                            <td colspan="4" style="padding:${pad}; border:0.5px solid #000; text-align:left;">${deskripsi}</td>
                            <td style="padding:${pad}; border:0.5px solid #000; text-align:right;">${nf.format(sisaBersih)}</td>
                        </tr>`);
                        } else {
                            group.pakanItems.forEach(it => {
                                let harga = it.hargaSatuan > 0 ? it.hargaSatuan : (it.nominal / (it.qty || 1));
                                let safeSatuan = it.satuan || (it.pakan.toLowerCase().includes('ongkir') ? 'Rit' : 'Kg');
                                let namaTampil = formatNamaPakanInvoice(it.pakan, harga, tglIso);
                                let rowNo = barisIndex++;
                                vectorRows.push({
                                    no: String(rowNo),
                                    tgl: String(tgl || ''),
                                    isMerged: false,
                                    deskripsi: namaTampil,
                                    qty: nf.format(it.qty),
                                    satuan: safeSatuan,
                                    harga: nf.format(harga),
                                    total: nf.format(it.nominal)
                                });
                                allTrs.push(`<tr style="page-break-inside: avoid; break-inside: avoid; font-size:${fSize}; line-height:${lHeight}; color:#000000; font-weight:500;">
                                <td style="padding:${pad}; border:0.5px solid #000; text-align:center;">${rowNo}</td>
                                <td style="padding:${pad}; border:0.5px solid #000; text-align:center;">${tgl}</td>
                                <td style="padding:${pad}; border:0.5px solid #000; text-align:left;">${namaTampil}</td>
                                <td style="padding:${pad}; border:0.5px solid #000; text-align:right;">${nf.format(it.qty)}</td>
                                <td style="padding:${pad}; border:0.5px solid #000; text-align:center;">${safeSatuan}</td>
                                <td style="padding:${pad}; border:0.5px solid #000; text-align:right;">${nf.format(harga)}</td>
                                <td style="padding:${pad}; border:0.5px solid #000; text-align:right;">${nf.format(it.nominal)}</td>
                            </tr>`);
                            });
                        }
                    });

                    // LOGIKA PEMBAGIAN HALAMAN ADAPTIF (SMART THRESHOLD)
                    let totalBaris = allTrs.length;
                    let finalHtmlItems = "";
                    let splitIndex = -1;
                    let isSplit = false;

                    // Cek apakah ada baris dengan deskripsi panjang / rincian DP bertingkat (menggunakan colspan=4 atau ada <br>)
                    let isAdaDeskripsiPanjang = allTrs.length > 0 && (allTrs[0].includes('<br>') || allTrs[0].includes('colspan="4"'));

                    // Jika baris 1 panjang (ada rincian DP tebal), batasnya 7 baris (sehingga 8 baris jadi 4 & 4, 10 baris jadi 5 & 5).
                    // Jika semua baris normal, ambang batas tetap di sweet spot 10 baris!
                    let ambangBatasSplit = isAdaDeskripsiPanjang ? 7 : 10;

                    if (totalBaris > ambangBatasSplit) {
                        splitIndex = Math.floor(totalBaris / 2);
                        isSplit = true;
                    }

                    for (let i = 0; i < totalBaris; i++) {
                        finalHtmlItems += allTrs[i];
                        if (isSplit && i === splitIndex - 1) {
                            // Tutup table pertama, tambahkan div page break dan nomor halaman (tanpa paksa height:340px agar tidak luber ke halaman 3!)
                            finalHtmlItems += `</tbody></table>
                    <div style="text-align:right; font-size:10px; font-style:italic; font-weight:600; color:#444; margin-top:8px; border-top: 1px solid #ccc; padding-top:4px;">Halaman 1 dari 2</div>
                    <div class="html2pdf__page-break" style="height:0px; display:block; border:none; margin:0; padding:0; page-break-before:always; break-before:page;"></div>
                    <table class="inv-table" style="width:100%; border-collapse:collapse; margin-bottom:10px; border:0.5px solid #000;">
                        <thead>
                            <tr style="background:#444444;">
                                <th style="background:#444444 !important; color:#ffffff !important; border: 0.5px solid #000; text-align:center; width:5%; padding:${pad}; font-size:${headSize};">No.</th>
                                <th style="background:#444444 !important; color:#ffffff !important; border: 0.5px solid #000; text-align:center; width:15%; padding:${pad}; font-size:${headSize};">Tanggal DO</th>
                                <th style="background:#444444 !important; color:#ffffff !important; border: 0.5px solid #000; text-align:center; width:35%; padding:${pad}; font-size:${headSize};">Deskripsi</th>
                                <th style="background:#444444 !important; color:#ffffff !important; border: 0.5px solid #000; text-align:center; width:10%; padding:${pad}; font-size:${headSize};">Qty</th>
                                <th style="background:#444444 !important; color:#ffffff !important; border: 0.5px solid #000; text-align:center; width:8%; padding:${pad}; font-size:${headSize};">Satuan</th>
                                <th style="background:#444444 !important; color:#ffffff !important; border: 0.5px solid #000; text-align:center; width:12%; padding:${pad}; font-size:${headSize};">Harga</th>
                                <th style="background:#444444 !important; color:#ffffff !important; border: 0.5px solid #000; text-align:center; width:15%; padding:${pad}; font-size:${headSize};">Total</th>
                            </tr>
                        </thead>
                        <tbody id="inv_pdf_items_page2" style="color:#000000; font-weight:500;">`;
                        }
                    }

                    let grandTotal = subtotal - diskon;

                    document.getElementById('inv_table_wrapper').innerHTML = `
                <table class="inv-table" style="width:100%; border-collapse:collapse; margin-bottom:10px; border:0.5px solid #000;">
                    <thead>
                        <tr style="background:#444444;">
                            <th style="background:#444444 !important; color:#ffffff !important; border: 0.5px solid #000; text-align:center; width:5%; padding:${pad}; font-size:${headSize};">No.</th>
                            <th style="background:#444444 !important; color:#ffffff !important; border: 0.5px solid #000; text-align:center; width:15%; padding:${pad}; font-size:${headSize};">Tanggal DO</th>
                            <th style="background:#444444 !important; color:#ffffff !important; border: 0.5px solid #000; text-align:center; width:35%; padding:${pad}; font-size:${headSize};">Deskripsi</th>
                            <th style="background:#444444 !important; color:#ffffff !important; border: 0.5px solid #000; text-align:center; width:10%; padding:${pad}; font-size:${headSize};">Qty</th>
                            <th style="background:#444444 !important; color:#ffffff !important; border: 0.5px solid #000; text-align:center; width:8%; padding:${pad}; font-size:${headSize};">Satuan</th>
                            <th style="background:#444444 !important; color:#ffffff !important; border: 0.5px solid #000; text-align:center; width:12%; padding:${pad}; font-size:${headSize};">Harga</th>
                            <th style="background:#444444 !important; color:#ffffff !important; border: 0.5px solid #000; text-align:center; width:15%; padding:${pad}; font-size:${headSize};">Total</th>
                        </tr>
                    </thead>
                    <tbody id="inv_pdf_items" style="color:#000000; font-weight:500;">
                        ${finalHtmlItems}
                    </tbody>
                </table>
            `;

                    document.getElementById('inv_pdf_subtotal').innerText = nf.format(subtotal); document.getElementById('inv_pdf_diskon').innerText = diskon > 0 ? nf.format(diskon) : "0"; document.getElementById('inv_pdf_grandtotal').innerText = nf.format(grandTotal); document.getElementById('inv_pdf_ket').innerText = ket;

                    let teksTerbilang = terbilangRupiah(grandTotal) + " Rupiah";
                    document.getElementById('inv_pdf_terbilang').innerHTML = `Terbilang: ${teksTerbilang}`;

                    let elHal2 = document.getElementById('inv_halaman_2');
                    if (elHal2) {
                        elHal2.style.display = isSplit ? "block" : "none";
                    }


                    window._lastInvoicePdfData = {
                        noInv: displayNoInv,
                        tglText: tglText,
                        nama: namaKonsumenAktif.split('-')[0].trim(),
                        alamat: alamatStr || '-',
                        ket: ket,
                        rows: vectorRows,
                        subtotalStr: nf.format(subtotal),
                        diskonStr: diskon > 0 ? nf.format(diskon) : '0',
                        grandTotalStr: nf.format(grandTotal),
                        terbilang: `Terbilang: ${teksTerbilang}`
                    };

                    document.getElementById('modal-invoice').setAttribute('data-no', displayNoInv); document.getElementById('modal-invoice').setAttribute('data-filename', safeFileNameNo); document.getElementById('modal-invoice').setAttribute('data-total', grandTotal);
                }

                // Generator PDF Vector A5 Landscape murni berbasis jsPDF (100% presisi, anti-kepotong di Desktop & HP, anti-font-boosting, auto multi-halaman rapi)
                async function buildInvoiceVectorA5PdfBlobCBL(data) {
                    let pdf = null;
                    if (window.jspdf && typeof window.jspdf.jsPDF === 'function') {
                        pdf = new window.jspdf.jsPDF({ unit: 'mm', format: 'a5', orientation: 'landscape' });
                    } else if (typeof window.jsPDF === 'function') {
                        pdf = new window.jsPDF({ unit: 'mm', format: 'a5', orientation: 'landscape' });
                    } else {
                        // Ambil instance jsPDF asli langsung dari html2pdf (jangan pakai seed.constructor karena di jsPDF factory ia merujuk ke Object!)
                        let seed = await html2pdf()
                            .set({ margin: 0, html2canvas: { scale: 1, width: 40, height: 20 }, jsPDF: { unit: 'mm', format: 'a5', orientation: 'landscape' } })
                            .from('<div style="width:40px;height:20px;background:#ffffff;"></div>')
                            .toPdf()
                            .get('pdf');
                        pdf = seed;
                        // Hapus halaman pancingan agar tersisa 1 halaman A5 Landscape vektor kosong murni
                        if (pdf && typeof pdf.addPage === 'function' && typeof pdf.deletePage === 'function') {
                            pdf.addPage('a5', 'landscape');
                            pdf.deletePage(1);
                        } else if (pdf && typeof pdf.setFillColor === 'function') {
                            pdf.setFillColor(255, 255, 255);
                            pdf.rect(0, 0, 210, 148, 'F');
                        }
                    }
                    if (!pdf || typeof pdf.setTextColor !== 'function') {
                        throw new Error('Engine jsPDF tidak tersedia.');
                    }

                    const PAGE_W = 210;
                    const PAGE_H = 148;
                    const M_X = 10;
                    const CONTENT_W = PAGE_W - (M_X * 2); // 190 mm
                    const MAX_Y = PAGE_H - 9; // 139 mm

                    // Lebar 7 kolom tepat = 190 mm
                    const cols = [
                        { key: 'no', label: 'No.', w: 10, align: 'center' },
                        { key: 'tgl', label: 'Tanggal DO', w: 27, align: 'center' },
                        { key: 'deskripsi', label: 'Deskripsi', w: 69, align: 'left' },
                        { key: 'qty', label: 'Qty', w: 19, align: 'right' },
                        { key: 'satuan', label: 'Satuan', w: 15, align: 'center' },
                        { key: 'harga', label: 'Harga', w: 22, align: 'right' },
                        { key: 'total', label: 'Total', w: 28, align: 'right' }
                    ];
                    const colX = [];
                    let accX = M_X;
                    cols.forEach(c => { colX.push(accX); accX += c.w; });

                    const drawTableHeader = (yPos) => {
                        const hh = 7;
                        pdf.setFillColor(68, 68, 68);
                        pdf.setDrawColor(0, 0, 0);
                        pdf.setLineWidth(0.2);
                        pdf.rect(M_X, yPos, CONTENT_W, hh, 'FD');
                        pdf.setTextColor(255, 255, 255);
                        pdf.setFont('helvetica', 'bold');
                        pdf.setFontSize(8.5);
                        cols.forEach((c, idx) => {
                            if (idx > 0) pdf.line(colX[idx], yPos, colX[idx], yPos + hh);
                            pdf.text(c.label, colX[idx] + c.w / 2, yPos + 4.7, { align: 'center' });
                        });
                        return yPos + hh;
                    };

                    // 1. HEADER INVOICE (Halaman 1)
                    let y = 10;
                    pdf.setTextColor(0, 0, 0);
                    pdf.setFont('helvetica', 'bold');
                    pdf.setFontSize(15.5);
                    pdf.text('INVOICE', PAGE_W / 2, y + 3, { align: 'center' });
                    y += 5.2;
                    pdf.setDrawColor(0, 0, 0);
                    pdf.setLineWidth(0.55);
                    pdf.line(M_X, y, PAGE_W - M_X, y);
                    y += 4;

                    // Kiri: Badge PT CBL (lebar pas mengikuti panjang teks) + Alamat Perusahaan
                    const hdrStartY = y;
                    const brandTitle = 'PT Cita Benggala Lestari';
                    pdf.setFont('helvetica', 'bold');
                    pdf.setFontSize(12);
                    const brandBoxW = pdf.getTextWidth(brandTitle) + 7;
                    pdf.setFillColor(13, 71, 161);
                    if (typeof pdf.roundedRect === 'function') {
                        pdf.roundedRect(M_X, hdrStartY, brandBoxW, 8.2, 0.8, 0.8, 'F');
                    } else {
                        pdf.rect(M_X, hdrStartY, brandBoxW, 8.2, 'F');
                    }
                    pdf.setTextColor(255, 255, 255);
                    pdf.text(brandTitle, M_X + 3.5, hdrStartY + 5.6);

                    pdf.setTextColor(30, 30, 30);
                    pdf.setFont('helvetica', 'normal');
                    pdf.setFontSize(7.2);
                    pdf.text('Cikahuripan RT.04/RW.10, Kec. Lembang, Kabupaten', M_X, hdrStartY + 12);
                    pdf.text('Bandung Barat, Kabupaten Bandung, Jawa Barat 40391', M_X, hdrStartY + 15.2);
                    let leftBottomY = hdrStartY + 17.5;

                    // Kanan: Info Invoice & Pelanggan
                    const infoX = 112;
                    const valX = 138;
                    const valMaxW = PAGE_W - M_X - valX;
                    let ry = hdrStartY + 3;
                    pdf.setTextColor(0, 0, 0);
                    pdf.setFontSize(8.2);
                    const drawInfoRow = (lbl, val, isBoldVal = false) => {
                        pdf.setFont('helvetica', 'normal');
                        pdf.text(lbl, infoX, ry);
                        pdf.text(':', valX - 2.5, ry);
                        pdf.setFont('helvetica', isBoldVal ? 'bold' : 'normal');
                        let lines = pdf.splitTextToSize(String(val || '-'), valMaxW);
                        pdf.text(lines, valX, ry);
                        ry += Math.max(4.1, lines.length * 3.6 + 0.5);
                    };
                    drawInfoRow('No. Invoice', data.noInv, true);
                    drawInfoRow('Tanggal Invoice', data.tglText, false);
                    drawInfoRow('Kepada Yth', data.nama, true);
                    drawInfoRow('Alamat', data.alamat || '-', false);

                    y = Math.max(leftBottomY, ry) + 2;

                    // 2. TABEL ITEM (Auto multi-page presisi + pembagian seimbang agar Total tidak sendirian di halaman terakhir!)
                    let rows = Array.isArray(data.rows) ? data.rows : [];
                    let bodyFontSize = rows.length > 12 ? 7.8 : 8.3;
                    let lineStep = rows.length > 12 ? 3.2 : 3.5;

                    // Pre-hitung tinggi setiap baris & tinggi blok footer agar pembagian halaman 100% seimbang
                    let liveKet = String(document.getElementById('inv_pdf_ket')?.innerText || data.ket || '-').trim() || '-';
                    const noteBoxW = 97;
                    pdf.setFont('helvetica', 'normal');
                    pdf.setFontSize(7.4);
                    let ketLines = pdf.splitTextToSize(`Keterangan: ${liveKet}`, noteBoxW - 5);
                    let noteBoxH = 35.5 + Math.max(1, ketLines.length) * 3.3 + 1.5;
                    let footerNeedH = Math.max(noteBoxH, 32) + 4;

                    let measuredRows = rows.map(r => {
                        pdf.setFont('helvetica', 'normal');
                        pdf.setFontSize(bodyFontSize);
                        let descLines = [];
                        let boldLines = [];
                        let rowH = 6.2;
                        if (r.isMerged) {
                            let mergedW = cols[2].w + cols[3].w + cols[4].w + cols[5].w;
                            if (r.descTop) descLines = pdf.splitTextToSize(String(r.descTop), mergedW - 3.5);
                            pdf.setFont('helvetica', 'bold');
                            if (r.descBold) boldLines = pdf.splitTextToSize(String(r.descBold), mergedW - 3.5);
                            rowH = Math.max(6.4, (descLines.length + boldLines.length) * lineStep + 2.8);
                        } else {
                            descLines = pdf.splitTextToSize(String(r.deskripsi || ''), cols[2].w - 3.5);
                            rowH = Math.max(6.2, descLines.length * lineStep + 2.6);
                        }
                        return { r, descLines, boldLines, rowH };
                    });

                    let totalRowsH = measuredRows.reduce((s, m) => s + m.rowH, 0);
                    let tableHeaderH = 7;
                    let fitsInOnePage = (y + tableHeaderH + totalRowsH + footerNeedH) <= MAX_Y;

                    if (!fitsInOnePage) {
                        measuredRows.forEach(m => {
                            m.rowH = Math.max(m.rowH + 1.2, m.r.isMerged ? 10.0 : 7.4);
                        });
                    }

                    let reserveTailCount = (!fitsInOnePage && measuredRows.length >= 4) ? 3 : (!fitsInOnePage && measuredRows.length >= 2 ? 1 : 0);

                    // Kelompokkan baris per halaman dulu agar tiap halaman bisa merenggangkan tinggi barisnya
                    // secara proporsional memenuhi kanvas (tanpa ruang kosong melompong di Halaman 1!)
                    let pagesRows = [];
                    let curPageRows = [];
                    let simY = y + tableHeaderH;
                    measuredRows.forEach((mr, idx) => {
                        let isOverflowBreak = (curPageRows.length > 0 && simY + mr.rowH > MAX_Y);
                        let remainingAfterThis = measuredRows.slice(idx).reduce((s, m) => s + m.rowH, 0);
                        let isAntiOrphanFooterBreak = (
                            curPageRows.length > 0 &&
                            reserveTailCount > 0 &&
                            idx === measuredRows.length - reserveTailCount &&
                            (simY + remainingAfterThis <= MAX_Y) &&
                            (simY + remainingAfterThis + footerNeedH > MAX_Y)
                        );
                        if (isOverflowBreak || isAntiOrphanFooterBreak) {
                            pagesRows.push(curPageRows);
                            curPageRows = [];
                            simY = 10 + tableHeaderH;
                        }
                        curPageRows.push(mr);
                        simY += mr.rowH;
                    });
                    if (curPageRows.length > 0) pagesRows.push(curPageRows);

                    // Jika > 1 halaman, lebarkan tinggi baris di halaman non-akhir agar penuh rapi sampai bawah kertas
                    if (pagesRows.length > 1) {
                        pagesRows.forEach((pRows, pIdx) => {
                            if (pRows.length === 0) return;
                            let startYPage = (pIdx === 0 ? y : 10) + tableHeaderH;
                            let usedH = pRows.reduce((s, m) => s + m.rowH, 0);
                            if (pIdx < pagesRows.length - 1) {
                                let targetBottom = MAX_Y - 2.5;
                                let availH = targetBottom - startYPage;
                                let extra = Math.min(12, Math.max(0, (availH - usedH) / pRows.length));
                                if (extra > 0.2) pRows.forEach(m => { m.rowH += extra; });
                            } else {
                                // Halaman terakhir: tambah ruang napas ringan agar proporsional dengan halaman sebelumnya
                                let targetBottomFinal = (MAX_Y - 2.5) - footerNeedH;
                                let availHFinal = targetBottomFinal - startYPage;
                                let extraFinal = Math.min(4.5, Math.max(0, (availHFinal - usedH) / pRows.length));
                                if (extraFinal > 0.2) pRows.forEach(m => { m.rowH += extraFinal; });
                            }
                        });
                    }

                    // Render tiap halaman beserta barisnya (teks center vertikal rapi di setiap sel)
                    pagesRows.forEach((pRows, pIdx) => {
                        if (pIdx > 0) {
                            pdf.addPage();
                            y = 10;
                        }
                        y = drawTableHeader(y);

                        pRows.forEach((mr) => {
                            let { r, descLines, boldLines, rowH } = mr;
                            pdf.setDrawColor(0, 0, 0);
                            pdf.setLineWidth(0.2);
                            pdf.rect(M_X, y, CONTENT_W, rowH, 'S');
                            pdf.setTextColor(0, 0, 0);
                            pdf.setFontSize(bodyFontSize);

                            let midY = y + rowH / 2 + 1.1;

                            if (r.isMerged) {
                                pdf.line(colX[1], y, colX[1], y + rowH);
                                pdf.line(colX[2], y, colX[2], y + rowH);
                                pdf.line(colX[6], y, colX[6], y + rowH);

                                pdf.setFont('helvetica', 'normal');
                                pdf.text(String(r.no), colX[0] + cols[0].w / 2, midY, { align: 'center' });
                                pdf.text(String(r.tgl), colX[1] + cols[1].w / 2, midY, { align: 'center' });

                                let totalLines = descLines.length + boldLines.length;
                                let blockH = totalLines * lineStep;
                                let ty = y + Math.max(3.6, (rowH - blockH) / 2 + 2.6);
                                if (descLines.length > 0) {
                                    pdf.setFont('helvetica', 'normal');
                                    pdf.text(descLines, colX[2] + 1.8, ty);
                                    ty += descLines.length * lineStep;
                                }
                                if (boldLines.length > 0) {
                                    pdf.setFont('helvetica', 'bold');
                                    pdf.text(boldLines, colX[2] + 1.8, ty);
                                }

                                pdf.setFont('helvetica', 'normal');
                                pdf.text(String(r.total), colX[6] + cols[6].w - 1.8, midY, { align: 'right' });
                            } else {
                                for (let ci = 1; ci < cols.length; ci++) {
                                    pdf.line(colX[ci], y, colX[ci], y + rowH);
                                }
                                pdf.setFont('helvetica', 'normal');
                                pdf.text(String(r.no), colX[0] + cols[0].w / 2, midY, { align: 'center' });
                                pdf.text(String(r.tgl), colX[1] + cols[1].w / 2, midY, { align: 'center' });
                                let descBlockH = descLines.length * lineStep;
                                let tyDesc = descLines.length === 1 ? midY : (y + Math.max(3.6, (rowH - descBlockH) / 2 + 2.6));
                                pdf.text(descLines, colX[2] + 1.8, tyDesc);
                                pdf.text(String(r.qty), colX[3] + cols[3].w - 1.8, midY, { align: 'right' });
                                pdf.text(String(r.satuan), colX[4] + cols[4].w / 2, midY, { align: 'center' });
                                pdf.text(String(r.harga), colX[5] + cols[5].w - 1.8, midY, { align: 'right' });
                                pdf.text(String(r.total), colX[6] + cols[6].w - 1.8, midY, { align: 'right' });
                            }

                            y += rowH;
                        });
                    });

                    // 3. BLOK FOOTER: CATATAN (Kiri) + SUBTOTAL / DISKON / TOTAL / TERBILANG (Kanan)
                    if (y + footerNeedH > MAX_Y) {
                        pdf.addPage();
                        y = 12;
                    } else {
                        y += 4;
                    }

                    // Kotak Catatan Kiri
                    pdf.setFillColor(249, 249, 249);
                    pdf.setDrawColor(0, 0, 0);
                    pdf.setLineWidth(0.2);
                    pdf.rect(M_X, y, noteBoxW, noteBoxH, 'FD');

                    let ny = y + 4.2;
                    const nx = M_X + 2.5;
                    pdf.setTextColor(0, 0, 0);
                    pdf.setFont('helvetica', 'bold');
                    pdf.setFontSize(7.2);
                    pdf.text('Catatan:', nx, ny);
                    ny += 3.2;

                    pdf.setFont('helvetica', 'normal');
                    pdf.setFontSize(6.8);
                    let noteRules = [
                        'Diskon berlaku hanya pada tanggal penerbitan invoice dan tidak berlaku untuk transaksi',
                        'pada tanggal berikutnya.',
                        'Harga Grosir berlaku untuk pengambilan minimal 500 kg dalam 1 DO; di bawah 500 kg',
                        'berlaku Harga Reguler.'
                    ];
                    noteRules.forEach(ln => { pdf.text(ln, nx, ny); ny += 2.8; });
                    ny += 1.6;
                    pdf.text('Pembayaran ditransfer ke:', nx, ny); ny += 2.9;
                    pdf.setFont('helvetica', 'bold');
                    pdf.text('- BCA: 1374444550', nx, ny); ny += 2.8;
                    pdf.text('- BNI: 1328167257', nx, ny); ny += 2.8;
                    pdf.setFont('helvetica', 'normal');
                    pdf.text('a/n. Cita Benggala Lestari PT', nx, ny); ny += 2.6;

                    pdf.setDrawColor(150, 150, 150);
                    pdf.setLineWidth(0.18);
                    if (typeof pdf.setLineDashPattern === 'function') pdf.setLineDashPattern([1.2, 1], 0);
                    pdf.line(nx, ny, M_X + noteBoxW - 2.5, ny);
                    if (typeof pdf.setLineDashPattern === 'function') pdf.setLineDashPattern([], 0);
                    ny += 3.2;
                    pdf.setFont('helvetica', 'bold');
                    pdf.setFontSize(7.4);
                    pdf.text(ketLines, nx, ny);

                    // Ringkasan Nominal Kanan
                    const totX = 122;
                    const totRightX = PAGE_W - M_X;
                    let sy = y + 4.5;
                    pdf.setTextColor(0, 0, 0);
                    pdf.setFont('helvetica', 'normal');
                    pdf.setFontSize(9);
                    pdf.text('Subtotal:', totX, sy);
                    pdf.text(String(data.subtotalStr || '0'), totRightX, sy, { align: 'right' });
                    sy += 5;

                    pdf.text('Diskon:', totX, sy);
                    pdf.text(String(data.diskonStr || '0'), totRightX, sy, { align: 'right' });
                    sy += 3.2;

                    pdf.setDrawColor(0, 0, 0);
                    pdf.setLineWidth(0.28);
                    pdf.line(totX, sy, totRightX, sy);
                    sy += 5.4;

                    pdf.setFont('helvetica', 'bold');
                    pdf.setFontSize(11.5);
                    pdf.text('Total:', totX, sy);
                    pdf.text(String(data.grandTotalStr || '0'), totRightX, sy, { align: 'right' });
                    sy += 2.4;

                    pdf.line(totX, sy, totRightX, sy);
                    sy += 4.6;

                    pdf.setFont('helvetica', 'bolditalic');
                    pdf.setFontSize(7.5);
                    let terbLines = pdf.splitTextToSize(String(data.terbilang || ''), totRightX - totX);
                    pdf.text(terbLines, totRightX, sy, { align: 'right' });

                    // 4. NOMOR HALAMAN (Hanya muncul jika > 1 halaman)
                    let totalPages = pdf.internal.getNumberOfPages();
                    if (totalPages > 1) {
                        for (let p = 1; p <= totalPages; p++) {
                            pdf.setPage(p);
                            pdf.setDrawColor(200, 200, 200);
                            pdf.setLineWidth(0.2);
                            pdf.line(M_X, PAGE_H - 7.5, PAGE_W - M_X, PAGE_H - 7.5);
                            pdf.setTextColor(90, 90, 90);
                            pdf.setFont('helvetica', 'italic');
                            pdf.setFontSize(7.5);
                            pdf.text(`Halaman ${p} dari ${totalPages}`, PAGE_W - M_X, PAGE_H - 3.8, { align: 'right' });
                        }
                    }

                    return pdf.output('blob');
                }
                window.buildInvoiceVectorA5PdfBlobCBL = buildInvoiceVectorA5PdfBlobCBL;

                async function prosesCetakDanShare() {
                    if (!navigator.onLine) return alert("Wajib online untuk generate PDF!");
                    let btn = document.getElementById('btn_cetak_inv'); let statusLabel = document.getElementById('inv_status_upload'); let noInv = document.getElementById('modal-invoice').getAttribute('data-no'); let fileNameInv = document.getElementById('modal-invoice').getAttribute('data-filename'); let totalTagihan = document.getElementById('modal-invoice').getAttribute('data-total'); let nf = new Intl.NumberFormat('id-ID');

                    // -- TANGKAP INPUT AUTO CASH-IN & DISKON --
                    let isCashIn = document.getElementById('inv_input_cash').checked;
                    let nominalCashIn = isCashIn ? (parseInt(document.getElementById('inv_nominal_cash').value.replace(/[^0-9]/g, '')) || 0) : 0;
                    let isDiskonChecked = document.getElementById('inv_input_diskon').checked;
                    let diskonInv = isDiskonChecked ? (parseInt(document.getElementById('inv_pdf_diskon').innerText.replace(/[^0-9]/g, '')) || 0) : 0;

                    // -- BENTUK PESAN WA & COPY DI AWAL (Solusi untuk bug Safari Clipboard) --
                    let namaP = namaKonsumenAktif.split('-')[0].trim();
                    let periodeTgl = "-";
                    if (itemInvoiceTerpilih && itemInvoiceTerpilih.length > 0) {
                        let tglAwal = itemInvoiceTerpilih[0].tgl;
                        let tglAkhir = itemInvoiceTerpilih[itemInvoiceTerpilih.length - 1].tgl;
                        periodeTgl = (tglAwal === tglAkhir) ? tglAwal : `${tglAwal} - ${tglAkhir}`;
                    }
                    let currentSisa = dataPiutangLokal[namaKonsumenAktif] ? dataPiutangLokal[namaKonsumenAktif].total_sisa : 0;
                    let tagihanAsli = parseFloat(totalTagihan) || 0;
                    if (tagihanAsli < 0) tagihanAsli = 0;

                    let pesanWA = `Yth. Bapak/Ibu ${namaP},\nBerikut kami lampirkan invoice tagihan pakan dengan rincian:\n• Nama Peternak: *${namaP}*\n• Total Tagihan: *Rp ${nf.format(tagihanAsli)}*\n• Periode Pengambilan: *${periodeTgl}*\nMohon kesediaannya untuk mengecek lampiran tersebut. Silakan konfirmasi jika terdapat kekeliruan data. Terima kasih.`;

                    if (currentSisa < -0.01) {
                        let depositUpdate = Math.abs(currentSisa) + diskonInv;
                        pesanWA += `\n\n*(Info: Sisa Saldo/Deposit Anda saat ini adalah Rp ${nf.format(depositUpdate)})*`;
                    }
                    if (isCashIn && nominalCashIn > 0 && nominalCashIn == tagihanAsli) {
                        pesanWA = `Yth. Bapak/Ibu ${namaP},\nBerikut kami lampirkan Invoice sekaligus kwitansi lunas atas pengambilan pakan periode *${periodeTgl}* senilai *Rp ${nf.format(tagihanAsli)}*. Terima kasih banyak atas pembayarannya.`;
                    }

                    // Sisipkan Link Portal Member HANYA jika peternak belum registrasi (nama_lengkap masih kosong di master_relasi)
                    try {
                        let resRegCheck = await fetch(`${SUPA_URL}/rest/v1/master_relasi?nama=eq.${encodeURIComponent(namaP)}&select=nama_lengkap&limit=1`, {
                            headers: { 'apikey': SUPA_ANON_KEY, 'Authorization': `Bearer ${SUPA_ANON_KEY}` }
                        });
                        let regRows = resRegCheck.ok ? await resRegCheck.json() : [];
                        let sudahLengkap = Array.isArray(regRows) && regRows.length > 0 && String(regRows[0]?.nama_lengkap || '').trim().length > 0;
                        if (!sudahLengkap) {
                            let portalToken = btoa(encodeURIComponent(namaP));
                            let portalLiveUrl = `https://ptcbl.github.io/CBL-Connect/?token=${portalToken}`;
                            pesanWA += `\n\n📱 *Portal Member CBL*\nPantau kartu piutang & riwayat pakan Anda secara real-time di:\n${portalLiveUrl}`;
                        }
                    } catch (eReg) {}

                    try {
                        if (navigator.clipboard && navigator.clipboard.writeText) {
                            navigator.clipboard.writeText(pesanWA);
                        }
                    } catch (err) { }

                    btn.innerHTML = `<span class="material-symbols-outlined" style="font-size:18px;">hourglass_empty</span> Memproses...`; btn.disabled = true; statusLabel.innerText = "Mengekstrak dokumen A5...";

                    try {
                        let pdfData = window._lastInvoicePdfData;
                        if (!pdfData) throw new Error("Data preview invoice belum siap.");
                        let liveKetSnap = String(document.getElementById('inv_pdf_ket')?.innerText || pdfData.ket || '-').trim() || '-';
                        let tglInvIso = document.getElementById('inv_input_tgl')?.value || new Date().toISOString().split('T')[0];

                        // Cek apakah peternak punya tanggungan piutang di tanggal SEBELUM tanggal invoice (syarat ketat diskon!)
                        let adaTanggunganTglSebelumnya = false;
                        try {
                            let ptgRec = dataPiutangLokal?.[namaKonsumenAktif];
                            if (ptgRec && Array.isArray(ptgRec.detail_do)) {
                                let tglSetDiInvoice = new Set((itemInvoiceTerpilih || []).map(it => String(it.tgl || '')));
                                adaTanggunganTglSebelumnya = ptgRec.detail_do.some(d => {
                                    let sisaDo = Number(d.sisa || d.total || 0);
                                    if (sisaDo <= 100) return false;
                                    let p = String(d.tgl || '').split('/');
                                    let doIso = p.length === 3 ? `${p[2]}-${p[1]}-${p[0]}` : String(d.tgl || '');
                                    return doIso && doIso < tglInvIso && !tglSetDiInvoice.has(String(d.tgl || ''));
                                });
                            }
                        } catch (ePtgCek) {}

                        let snapWithKet = {
                            ...pdfData,
                            ket: liveKetSnap,
                            fileNameInv: fileNameInv,
                            grandTotalNum: tagihanAsli,
                            diskonNum: diskonInv,
                            tglIso: tglInvIso,
                            adaPiutangLama: adaTanggunganTglSebelumnya
                        };

                        const pdfBlob = await buildInvoiceVectorA5PdfBlobCBL(snapWithKet);
                        const filePdf = new File([pdfBlob], `${fileNameInv}.pdf`, { type: 'application/pdf' });

                        // 1. HANYA catat ke Cashflow saat cetak invoice JIKA benar-benar Bayar Tunai Langsung (nominalCashIn > 0)!
                        //    Diskon TIDAK BOLEH masuk cashflow sebelum uang pembayaran benar-benar diterima (anti-selisih tempo 15 hari).
                        if (isCashIn && nominalCashIn > 0) {
                            let diskonSahCashIn = diskonInv;
                            if (diskonInv > 0 && (nominalCashIn < tagihanAsli || adaTanggunganTglSebelumnya)) {
                                let alasanTolak = adaTanggunganTglSebelumnya
                                    ? 'Peternak masih memiliki tanggungan piutang di tanggal sebelumnya'
                                    : `Nominal bayar tunai (Rp ${nf.format(nominalCashIn)}) kurang dari total tagihan (Rp ${nf.format(tagihanAsli)})`;
                                if (!confirm(`⚠️ Aturan Diskon Hari Sama:\n${alasanTolak}.\n\nKlik OK untuk tetap mencatat diskon Rp ${nf.format(diskonInv)}, atau Batal untuk mencatat tanpa diskon (Rp 0).`)) {
                                    diskonSahCashIn = 0;
                                }
                            }
                            statusLabel.innerText = "Menyimpan paket Invoice & Cashflow...";
                            let nowObjInv = new Date();
                            let tglNowIso = nowObjInv.toISOString().split('T')[0];
                            let ymNow = tglNowIso.slice(0, 7);
                            let tglNowParts = tglNowIso.split('-');
                            let tglNowCompact = `${tglNowParts[2] || '01'}${tglNowParts[1] || '01'}${tglNowParts[0] || nowObjInv.getFullYear()}`;
                            let tglNowIndo = `${tglNowParts[2] || '01'}-${tglNowParts[1] || '01'}-${tglNowParts[0] || nowObjInv.getFullYear()}`;
                            let jamMenitNow = `${String(nowObjInv.getHours()).padStart(2, '0')}-${String(nowObjInv.getMinutes()).padStart(2, '0')}`;
                            let safeNamaFolder = namaP.replace(/[^a-zA-Z0-9]/g, '_').slice(0, 28) || 'Konsumen';
                            let rawNoFile = String(noInv || fileNameInv).replace(/[^a-zA-Z0-9-_]/g, '_');
                            let safeNoFile = `${tglNowIndo}_${safeNamaFolder}_${rawNoFile}`;
                            let pdfPath = `pembayaran_pakan/${ymNow}/${safeNamaFolder}_${tglNowCompact}_${jamMenitNow}/invoice_${safeNoFile}.pdf`;

                            let resStorage = await fetch(`${SUPA_URL}/storage/v1/object/berkas_cbl/${pdfPath}`, {
                                method: 'POST',
                                headers: { 'apikey': SUPA_ANON_KEY, 'Authorization': `Bearer ${SUPA_ANON_KEY}`, 'Content-Type': 'application/pdf' },
                                body: pdfBlob
                            });

                            let linkPdfSupa = "-";
                            if (resStorage.ok || resStorage.status === 409) {
                                linkPdfSupa = `${SUPA_URL}/storage/v1/object/public/berkas_cbl/${pdfPath}`;
                            }

                            let ketText = (diskonSahCashIn > 0)
                                ? `Pembayaran Tunai + Diskon via Cetak Invoice [INV:${safeNoFile}]`
                                : `Pembayaran tunai via Cetak Invoice [INV:${safeNoFile}]`;

                            let cfPayload = {
                                tanggal: tglNowIso,
                                jenis: "Masuk",
                                metode: "Cash",
                                kategori: "Bayar Pakan",
                                relasi: namaP,
                                nominal: nominalCashIn,
                                diskon: diskonSahCashIn,
                                keterangan: ketText,
                                bukti_url: linkPdfSupa,
                                petugas: activeUser || 'Admin'
                            };
                            if (typeof hapusDraftInvoiceLokalCBL === 'function') hapusDraftInvoiceLokalCBL(namaP);
                            if (typeof window.kirimPushNotifKePeternakCBL === 'function') {
                                window.kirimPushNotifKePeternakCBL(namaP, {
                                    title: '✅ Pembayaran Diterima — PT CBL',
                                    body: `Terima kasih! Pembayaran tunai Rp ${nf.format(nominalCashIn)} telah kami terima & tercatat di Kartu Piutang Anda.`,
                                    tag: `bayar-${Date.now()}`
                                });
                            }
                            let resCFInv = await fetch(`${SUPA_URL}/rest/v1/cashflow`, {
                                method: 'POST',
                                headers: { 'apikey': SUPA_ANON_KEY, 'Authorization': `Bearer ${SUPA_ANON_KEY}`, 'Content-Type': 'application/json', 'Prefer': 'return=minimal' },
                                body: JSON.stringify(cfPayload)
                            });
                            if (resCFInv && resCFInv.ok && typeof broadcastRealtimeUpdate === 'function') {
                                broadcastRealtimeUpdate(cfPayload);
                            }
                        } else {
                            // Tagihan biasa (belum dibayar): simpan draft ke lokal & Cloud (AWAIT dulu sebelum Share Sheet iOS membuka WA!)
                            statusLabel.innerText = "Menyimpan draft invoice (sinkron HP & Laptop)...";
                            if (typeof simpanDraftInvoiceLokalCBL === 'function') await simpanDraftInvoiceLokalCBL(namaP, snapWithKet);
                        }

                        if (navigator.share) {
                            await navigator.share({ title: 'Invoice Pakan CBL', text: pesanWA, files: [filePdf] });
                            statusLabel.innerText = "Berhasil dibagikan! (Draft tersimpan & pesan WA disalin)";
                            setTimeout(() => { document.getElementById('modal-invoice').classList.add('hidden'); }, 3500);
                        } else {
                            // Fallback Desktop (Chrome/Mac): langsung unduh PDF otomatis + draft sudah tersimpan!
                            let dlUrl = URL.createObjectURL(pdfBlob);
                            let aDl = document.createElement('a');
                            aDl.href = dlUrl;
                            aDl.download = `${fileNameInv}.pdf`;
                            document.body.appendChild(aDl);
                            aDl.click();
                            aDl.remove();
                            setTimeout(() => URL.revokeObjectURL(dlUrl), 3000);
                            statusLabel.innerText = "✅ PDF diunduh & Draft Invoice tersimpan (siap dilampirkan di Cashflow)!";
                            setTimeout(() => { document.getElementById('modal-invoice').classList.add('hidden'); }, 3000);
                        }
                    } catch (e) {
                        statusLabel.innerText = "⚠️ Gagal mencetak dokumen."; console.log(e);
                    } finally {
                        // 👇 BLOK INI YANG DITAMBAHKAN UNTUK MERESET TOMBOL SETELAH SELESAI / ERROR
                        btn.innerHTML = `<span class="material-symbols-outlined" style="font-size:18px;">share</span> SHARE PDF WA`;
                        btn.disabled = false;
                    }
                }

                function getLokasiAktif() {
                    let u = document.querySelector('input[name="lokasi_utama"]:checked').value;
                    let s = document.querySelector('input[name="sub_lokasi"]:checked').value;
                    if (u === 'PM' && s === 'gudang') return '/pm';
                    if (u === 'PM' && s === 'kandang') return '/kandang';
                    if (u === 'SPN' && s === 'gudang') return '/spn';
                    if (u === 'SPN' && s === 'kandang') return '/spn_kandang';
                    if (u === 'RPH') return '/rph';
                    return '/pm';
                }
                function updateSubLokasi() {
                    let u = document.querySelector('input[name="lokasi_utama"]:checked').value;
                    let groupSub = document.getElementById('group-sub-lokasi');
                    if (u === 'PM' || u === 'SPN') {
                        groupSub.classList.remove('hidden');
                    } else {
                        groupSub.classList.add('hidden'); document.getElementById('sub_gudang').checked = true;
                    }
                    gantiLokasi();
                }

                // ==========================================
                // MESIN KLASIFIKASI HARGA PAKAN (GROSIR >= 500 KG vs REGULER)
                // ==========================================
                window.GROSIR_MIN_KG = 500;
                window.GROSIR_MIN_RIIL_KG = 490;
                window.GROSIR_TOL_SUSUT_RATIO = 0.10;
                window.GROSIR_TOL_SUSUT_MAX_KG = 10;
                window.allMasterPakan = window.allMasterPakan || [];

                (function initCachedAllMasterPakan() {
                    try {
                        let cachedAll = localStorage.getItem('master_pakan_all_v2');
                        if (cachedAll) {
                            let parsed = JSON.parse(cachedAll);
                            if (Array.isArray(parsed)) window.allMasterPakan = parsed;
                        }
                    } catch (e) { }
                })();

                function normalizeMasterPakanRow(p) {
                    if (!p) return null;
                    return {
                        id: p.id,
                        nama: p.jenis_pakan || p.nama || '',
                        alias: p.alias || '',
                        harga: Number(p.harga_jual !== undefined ? p.harga_jual : p.harga) || 0,
                        harga_grosir: Number(p.harga_grosir) || 0,
                        ikut_akumulasi_grosir: Boolean(p.ikut_akumulasi_grosir),
                        dapat_diskon_cash: Boolean(p.dapat_diskon_cash),
                        satuan: p.satuan || 'Kg',
                        kemasan: Number(p.kemasan) || 0,
                        singkatan: p.singkatan_pakan || p.singkatan || '',
                        lokasi_aktif: p.lokasi_aktif || 'ALL'
                    };
                }

                async function ensureAllMasterPakanLoaded(forceRefresh = false) {
                    if (!forceRefresh && Array.isArray(window.allMasterPakan) && window.allMasterPakan.length > 0) {
                        return window.allMasterPakan;
                    }
                    if (!navigator.onLine) return window.allMasterPakan || [];
                    try {
                        let res = await fetch(`${SUPA_URL}/rest/v1/master_pakan?select=*`, {
                            headers: { 'apikey': SUPA_ANON_KEY, 'Authorization': `Bearer ${SUPA_ANON_KEY}` }
                        });
                        if (res.ok) {
                            let rows = await res.json();
                            if (Array.isArray(rows)) {
                                window.allMasterPakan = rows.map(normalizeMasterPakanRow).filter(Boolean);
                                try { localStorage.setItem('master_pakan_all_v2', JSON.stringify(window.allMasterPakan)); } catch (e) { }
                            }
                        }
                    } catch (e) {
                        console.warn("Gagal muat allMasterPakan:", e);
                    }
                    return window.allMasterPakan || [];
                }
                window.ensureAllMasterPakanLoaded = ensureAllMasterPakanLoaded;

                function getMasterPakanInfo(pakanName) {
                    let key = String(pakanName || '').trim().toLowerCase();
                    if (!key) return null;
                    if (typeof currentItems !== 'undefined' && Array.isArray(currentItems)) {
                        let mCur = currentItems.find(x => x && String(x.nama || '').trim().toLowerCase() === key);
                        if (mCur) return mCur;
                    }
                    if (Array.isArray(window.allMasterPakan)) {
                        let mAll = window.allMasterPakan.find(x => x && String(x.nama || '').trim().toLowerCase() === key);
                        if (mAll) return mAll;
                    }
                    return null;
                }
                window.getMasterPakanInfo = getMasterPakanInfo;

                function isPakanDiskonCash(pakanName) {
                    let info = getMasterPakanInfo(pakanName);
                    if (info && typeof info.dapat_diskon_cash === 'boolean') {
                        return info.dapat_diskon_cash;
                    }
                    let low = String(pakanName || '').trim().toLowerCase();
                    return low.includes('mako') || low.includes('mix feed') || low.includes('meal mix') ||
                        low.includes('kopra') || low.includes('mix calf') || low.includes('kfzs') || low.includes('pellet s-22');
                }
                window.isPakanDiskonCash = isPakanDiskonCash;

                function getKategoriRelasiMaster(relasiName) {
                    let key = String(relasiName || '').trim().toLowerCase();
                    if (!key || typeof globalRelasi === 'undefined' || !Array.isArray(globalRelasi)) return '';
                    let match = globalRelasi.find(r => String(r.nama || '').trim().toLowerCase() === key);
                    return match && match.kategori ? String(match.kategori).trim().toLowerCase() : '';
                }

                function isRelasiSelaluGrosir(relasiName) {
                    let key = String(relasiName || '').trim().toLowerCase();
                    if (!key || typeof globalRelasi === 'undefined' || !Array.isArray(globalRelasi)) return false;
                    let match = globalRelasi.find(r => String(r.nama || '').trim().toLowerCase() === key);
                    return Boolean(match && match.selalu_grosir);
                }
                window.isRelasiSelaluGrosir = isRelasiSelaluGrosir;

                function isRelasiKonsumenKomersial(relasiName, lokasiOrCabang = '') {
                    let val = String(relasiName || '').trim();
                    let rLow = val.toLowerCase();
                    if (!rLow) return false;
                    let locLow = String(lokasiOrCabang || '').trim().toLowerCase();
                    if (locLow === '/kandang' || locLow === '/spn_kandang' || locLow.includes('kandang')) return false;

                    let kat = getKategoriRelasiMaster(val);
                    if (kat === 'konsumen' || kat === 'peternak' || kat === 'mitra') return true;
                    if (kat === 'supplier' || kat === 'mutasi') return false;

                    let kelompokSapi = ['kapalang', 'dewasa', 'jantan', 'pedet', 'kerbau', 'bunting', 'bx', 'domba', 'kambing', 'sapi campur'];
                    let internalNames = ['kandang', 'kandang pm', 'kandang spn', 'kandang rph', 'spn', 'pm', 'rph', 'pembibitan', 'cibulakan', 'gudang', 'gudang pm', 'gudang spn', 'gudang rph', 'mutasi', 'rd', 'rl', 'darbun', 'laktasi'];
                    if (kelompokSapi.includes(rLow) || internalNames.includes(rLow)) return false;
                    if (rLow.startsWith('koreksi') || rLow.includes('mutasi') || /\b(rl|rd)\b/i.test(val) || rLow.includes('giling')) return false;
                    return kat === 'umum';
                }
                window.isRelasiKonsumenKomersial = isRelasiKonsumenKomersial;

                function hitungQtyEfektifAkumulasi(qty, kemasan) {
                    let q = Number(qty) || 0;
                    let kem = Number(kemasan) || 0;
                    if (q <= 0) return 0;
                    if (kem > 0) {
                        let karungTarget = Math.ceil(q / kem);
                        let kgTarget = karungTarget * kem;
                        let selisihKurang = kgTarget - q;
                        let maxSusut = Math.min(window.GROSIR_TOL_SUSUT_MAX_KG || 10, kgTarget * (window.GROSIR_TOL_SUSUT_RATIO || 0.10));
                        if (selisihKurang > 0 && selisihKurang <= maxSusut) {
                            return kgTarget;
                        }
                    }
                    return q;
                }

                function evaluasiSyaratGrosirDO(itemsMap, options = {}) {
                    let minKg = Number(options.minKg) || window.GROSIR_MIN_KG || 500;
                    let minRiilKg = Number(options.minRiilKg) || window.GROSIR_MIN_RIIL_KG || 490;
                    let forceGrosir = Boolean(options.forceGrosir);
                    let isKomersial = options.isKomersial !== false;
                    let relasiKhususGrosir = Boolean(options.isRelasiKhususGrosir) || (options.relasi ? isRelasiSelaluGrosir(options.relasi) : false);

                    let totalRiilKg = 0;
                    let totalEfektifRawKg = 0;

                    for (let pakanName in (itemsMap || {})) {
                        if (String(pakanName || '').toLowerCase().includes('ongkir')) continue;
                        let qty = parseFloat(itemsMap[pakanName]) || 0;
                        if (qty <= 0) continue;

                        let info = getMasterPakanInfo(pakanName);
                        if (!info || !info.ikut_akumulasi_grosir) continue;

                        totalRiilKg += qty;
                        totalEfektifRawKg += hitungQtyEfektifAkumulasi(qty, info.kemasan);
                    }

                    let lolosToleransiTimbang = (totalRiilKg < minKg) && (totalRiilKg >= minRiilKg) && (totalEfektifRawKg >= minKg);
                    let totalAkumulasiKg = lolosToleransiTimbang ? totalEfektifRawKg : totalRiilKg;
                    let isGrosirAktif = isKomersial && (forceGrosir || relasiKhususGrosir || totalRiilKg >= minKg || lolosToleransiTimbang);

                    return {
                        minKg,
                        minRiilKg,
                        totalRiilKg,
                        totalEfektifRawKg,
                        totalAkumulasiKg,
                        kurangKg: isGrosirAktif ? 0 : Math.max(0, minKg - totalAkumulasiKg),
                        lolosToleransiTimbang,
                        relasiKhususGrosir,
                        isGrosirAktif
                    };
                }
                window.evaluasiSyaratGrosirDO = evaluasiSyaratGrosirDO;

                function hitungSkemaHargaDO(itemsMap, options = {}) {
                    let minKg = Number(options.minKg) || window.GROSIR_MIN_KG || 500;
                    let forceGrosir = Boolean(options.forceGrosir);
                    let isKomersial = options.isKomersial !== false;

                    let evalSyarat = evaluasiSyaratGrosirDO(itemsMap, options);
                    let totalAkumulasiKg = evalSyarat.totalAkumulasiKg;
                    let isGrosirAktif = evalSyarat.isGrosirAktif;
                    let totalTagihanPakan = 0;
                    let itemDetails = {};

                    for (let pakanName in (itemsMap || {})) {
                        if (String(pakanName || '').toLowerCase().includes('ongkir')) continue;
                        let qty = parseFloat(itemsMap[pakanName]) || 0;
                        if (qty <= 0) continue;

                        let info = getMasterPakanInfo(pakanName);
                        let hargaReguler = info ? (Number(info.harga) || 0) : 0;
                        let hargaGrosir = info ? (Number(info.harga_grosir) || 0) : 0;
                        let hasTier = hargaGrosir > 0;
                        let ikutAkumulasi = Boolean(info && info.ikut_akumulasi_grosir);
                        let satuan = info ? (info.satuan || 'Kg') : 'Kg';
                        let kemasan = info ? (Number(info.kemasan) || 0) : 0;

                        let harga = 0;
                        let tier = 'NON_JUAL';
                        if (isKomersial) {
                            if (hasTier) {
                                harga = isGrosirAktif ? hargaGrosir : hargaReguler;
                                tier = isGrosirAktif ? 'GROSIR' : 'REGULER';
                            } else {
                                harga = hargaReguler;
                                tier = 'TUNGGAL';
                            }
                        }

                        let subtotal = qty * harga;
                        totalTagihanPakan += subtotal;
                        itemDetails[pakanName] = {
                            qty,
                            harga,
                            hargaReguler,
                            hargaGrosir,
                            hasTier,
                            ikutAkumulasi,
                            tier,
                            satuan,
                            kemasan,
                            subtotal
                        };
                    }

                    return {
                        minKg,
                        minRiilKg: evalSyarat.minRiilKg,
                        totalRiilKg: evalSyarat.totalRiilKg,
                        totalAkumulasiKg,
                        kurangKg: evalSyarat.kurangKg,
                        lolosToleransiTimbang: evalSyarat.lolosToleransiTimbang,
                        relasiKhususGrosir: evalSyarat.relasiKhususGrosir,
                        isGrosirAktif,
                        forceGrosir,
                        isKomersial,
                        totalTagihanPakan,
                        itemDetails
                    };
                }
                window.hitungSkemaHargaDO = hitungSkemaHargaDO;

                function formatHargaKemasanText(item, activeTier = null) {
                    if (!item) return '';
                    let nf = new Intl.NumberFormat('id-ID');
                    let kemasan = Number(item.kemasan) || 0;
                    let satuan = String(item.satuan || 'Kg');
                    let namaLow = String(item.nama || '').toLowerCase();
                    let unitLabel = kemasan > 0
                        ? ((satuan.toLowerCase() === 'ltr' || namaLow.includes('bio smart')) ? 'Jirigen' : 'Karung')
                        : satuan;
                    let mult = kemasan > 0 ? kemasan : 1;

                    let regUnit = (Number(item.harga) || 0) * mult;
                    let groUnit = (Number(item.harga_grosir) || 0) * mult;

                    let formatRingkas = (nominal) => {
                        if (nominal >= 1000 && nominal % 1000 === 0) {
                            return nf.format(nominal / 1000) + 'rb';
                        }
                        return 'Rp ' + nf.format(nominal);
                    };

                    if (groUnit > 0) {
                        let regStyle = activeTier === 'REGULER'
                            ? 'background:#d97706; color:#ffffff; font-weight:800; box-shadow:0 1px 2px rgba(217,119,6,0.28);'
                            : (activeTier === 'GROSIR'
                                ? 'color:#94a3b8; font-weight:600; text-decoration:line-through;'
                                : 'color:#64748b; font-weight:600;');
                        let groStyle = activeTier === 'GROSIR'
                            ? 'background:#16a34a; color:#ffffff; font-weight:800; box-shadow:0 1px 2px rgba(22,163,74,0.28);'
                            : 'color:#64748b; font-weight:600;';
                        return `<div style="display:inline-flex; flex-wrap:wrap; align-items:center; gap:5px; margin-bottom:2px;">
                            <div style="display:inline-flex; align-items:center; background:#f1f5f9; border:1px solid #cbd5e1; border-radius:999px; padding:2px; gap:2px; line-height:1.15;">
                                <span style="font-size:10.5px; padding:2px 7px; border-radius:999px; ${regStyle}">Reg ${formatRingkas(regUnit)}</span>
                                <span style="font-size:10.5px; padding:2px 7px; border-radius:999px; ${groStyle}">Gro ${formatRingkas(groUnit)}</span>
                            </div>
                            <span style="font-size:10.5px; color:#64748b; font-weight:700;">/${unitLabel}</span>
                        </div>`;
                    }

                    if (regUnit <= 0) return '';
                    let badgePenggenap = item.ikut_akumulasi_grosir
                        ? ` <span style="font-size:10px; color:#2563eb; font-weight:700;">• Hitung 500Kg</span>`
                        : '';
                    return `<div style="width:100%; margin-bottom:2px;">Rp ${nf.format(regUnit)} / ${unitLabel}${badgePenggenap}</div>`;
                }

                function gantiLokasi() {
                    let lokasi = getLokasiAktif();
                    let inputRelasi = document.getElementById('wrapper-relasi');
                    let selKandang = document.getElementById('relasi_kandang');
                    let labelRelasi = document.getElementById('label-relasi');
                    let inputEkor = document.getElementById('ekor');

                    if (lokasi === '/kandang' || lokasi === '/spn_kandang') {
                        labelRelasi.innerText = "Kelompok Sapi";
                        inputRelasi.classList.add('hidden');
                        selKandang.classList.remove('hidden');
                        inputEkor.placeholder = "Wajib isi jumlah ekor...";
                        inputEkor.previousElementSibling.innerText = "Jumlah Ekor";
                    } else {
                        labelRelasi.innerText = "Nama Relasi / Tujuan";
                        inputRelasi.classList.remove('hidden');
                        selKandang.classList.add('hidden');
                        inputEkor.placeholder = "Cth: 10 atau Jln..";
                        inputEkor.previousElementSibling.innerText = "Ekor / Alamat";
                    }

                    cekStatusSJ();

                    let cacheKeyV2 = 'pakan_data_v2_' + lokasi;
                    let cachedData = localStorage.getItem(cacheKeyV2);
                    if (cachedData) {
                        try {
                            let parsed = JSON.parse(cachedData);
                            if (parsed && parsed.data) {
                                if (typeof syncMasterPakanSingkatanMap === 'function') {
                                    syncMasterPakanSingkatanMap(parsed.data);
                                }
                                renderPakan(parsed);
                            } else { throw new Error("Invalid format"); }
                        } catch (e) {
                            console.log("Cache pakan korup, menghapus cache...");
                            localStorage.removeItem(cacheKeyV2);
                            document.getElementById('product-list').innerHTML = '<div class="loader">Membutuhkan koneksi internet...</div>';
                        }
                    } else {
                        localStorage.removeItem('pakan_data_' + lokasi);
                        document.getElementById('product-list').innerHTML = '<div class="loader">Membutuhkan koneksi internet...</div>';
                    }

                    // 🚀 TEMBAK LANGSUNG KE MASTER PAKAN SUPABASE
                    if (navigator.onLine) {
                        let mapFilter = { '/pm': 'PM', '/spn': 'SPN', '/rph': 'RPH', '/kandang': 'PM', '/spn_kandang': 'SPN' };
                        let cabangSaatIni = mapFilter[lokasi] || 'PM';

                        fetch(`${SUPA_URL}/rest/v1/master_pakan?select=*`, {
                            headers: {
                                'apikey': SUPA_ANON_KEY,
                                'Authorization': `Bearer ${SUPA_ANON_KEY}`
                            }
                        })
                            .then(res => res.json())
                            .then(data => {
                                if (!Array.isArray(data)) throw new Error("Format master_pakan tidak valid");

                                window.allMasterPakan = data.map(normalizeMasterPakanRow).filter(Boolean);
                                try { localStorage.setItem('master_pakan_all_v2', JSON.stringify(window.allMasterPakan)); } catch (e) { }

                                // FILTER: Sembunyikan pakan jika lokasi_aktif-nya diisi tulisan 'HIDDEN' (case-insensitive)
                                let pakanTersedia = data.filter(p => {
                                    let lokAktif = String(p.lokasi_aktif || '').trim();
                                    let lokUpper = lokAktif.toUpperCase();
                                    return lokUpper !== 'HIDDEN' &&
                                        (!lokAktif ||
                                            lokUpper === 'ALL' ||
                                            lokUpper.includes(cabangSaatIni.toUpperCase()));
                                });

                                if (typeof syncMasterPakanSingkatanMap === 'function') {
                                    syncMasterPakanSingkatanMap(data);
                                }

                                let formattedData = {
                                    status: 'success',
                                    data: pakanTersedia.map(normalizeMasterPakanRow).filter(Boolean)
                                };

                                // URUTKAN BERDASARKAN ID (Dari terkecil ke terbesar)
                                formattedData.data.sort((a, b) => a.id - b.id);

                                localStorage.setItem(cacheKeyV2, JSON.stringify(formattedData));
                                renderPakan(formattedData);
                            })
                            .catch(e => {
                                console.log("Gagal fetch master pakan Supabase:", e);
                                if (!cachedData) {
                                    document.getElementById('product-list').innerHTML = '<div class="loader">Gagal mengambil data dari server</div>';
                                }
                            });
                    }

                    // 👇 INI PERUBAHANNYA: Menarik sisa stok live dari semua gudang
                    tarikStokAktifUntukInput();
                }

                // Variabel global baru untuk menampung stok live di form input
                let globalStokAktif = {};
                let globalTargetKeluar = {}; // { pakan: { type: 'auto'|'manual', batch_id: 123, label: 'BLOK A' } }
                let globalDetailStok = {}; // { pakan: [ {id, tanggal_masuk, blok, qty_sisa} ] }

                async function tarikStokAktifUntukInput() {
                    let lokasi = getLokasiAktif(); // Cek user sedang pilih lokasi apa
                    let mapLoc = { '/pm': 'PM', '/spn': 'SPN', '/rph': 'RPH', '/kandang': 'Kandang PM', '/spn_kandang': 'Kandang SPN' };
                    let cabangAktif = mapLoc[lokasi] || 'PM';

                    try {
                        // Tembak data ke stok_batch khusus untuk gudang yang sedang dipilih
                        let res = await fetch(`${SUPA_URL}/rest/v1/stok_batch?cabang=eq.${cabangAktif}&qty_sisa=gt.0&select=id,tanggal_masuk,pakan,blok,qty_sisa&order=tanggal_masuk.asc`, {
                            headers: { 'apikey': SUPA_ANON_KEY, 'Authorization': `Bearer ${SUPA_ANON_KEY}` }
                        });
                        let data = await res.json();

                        if (!Array.isArray(data)) {
                            alert("Error dari Supabase: " + JSON.stringify(data));
                            return;
                        }

                        globalStokAktif = {};
                        globalDetailStok = {};
                        data.forEach(item => {
                            if (!globalStokAktif[item.pakan]) {
                                globalStokAktif[item.pakan] = 0;
                                globalDetailStok[item.pakan] = [];
                            }
                            globalStokAktif[item.pakan] += item.qty_sisa;
                            globalDetailStok[item.pakan].push(item);

                            // Auto target
                            if (!globalTargetKeluar[item.pakan]) {
                                globalTargetKeluar[item.pakan] = { type: 'auto', batch_id: null, label: 'Otomatis FIFO' };
                            }
                        });

                        renderLiveStokDiInput();
                    } catch (e) {
                        alert("Gagal tarik stok live: " + e.message);
                        console.error("Gagal tarik stok live", e);
                    }
                }

                function renderLiveStokDiInput() {
                    // 1. Sembunyikan dan kosongkan blok hijau (Banner atas)
                    let container = document.getElementById('dashboard-kandang-container');
                    if (container) {
                        container.innerHTML = "";
                        container.classList.add('hidden');
                    }

                    // 2. Suntik angka stok secara dinamis ke teks di sebelah harga (Inline)
                    currentItems.forEach(function (item, index) {
                        let sisaStok = globalStokAktif[item.nama] || 0;
                        let infoEl = document.getElementById('info-stok-' + index);

                        if (infoEl) {
                            let warnaStok = sisaStok <= 0 ? "#c62828" : "#1a5c40";
                            let bgStok = sisaStok <= 0 ? "#ffebee" : "#e8f0d8";

                            // Ubah warna dan teks secara instan
                            infoEl.style.color = warnaStok;
                            infoEl.style.backgroundColor = bgStok;
                            infoEl.innerHTML = `<span class="material-symbols-outlined" style="font-size:12px;">history</span> Sisa: ${new Intl.NumberFormat('id-ID').format(sisaStok)} Kg`;
                        }
                        // Update target badge also
                        let bdg = document.getElementById('target-badge-' + index);
                        if (bdg) {
                            let tgt = globalTargetKeluar[item.nama] || { type: 'auto', batch_id: null, label: 'Auto FIFO' };

                            // Force reset to auto if switching warehouses or syncing
                            if (tgt.type === 'auto' || !tgt.batch_id) {
                                let autoBlockText = 'Auto FIFO';
                                if (globalDetailStok[item.nama] && globalDetailStok[item.nama].length > 0) {
                                    let tertua = globalDetailStok[item.nama][0];
                                    let blokNama = tertua.blok || 'Tanpa Blok';
                                    let blokTotal = globalDetailStok[item.nama].filter(x => x.blok == tertua.blok).reduce((s, x) => s + x.qty_sisa, 0);
                                    autoBlockText = `Auto FIFO: ${blokNama} [${new Intl.NumberFormat('id-ID').format(blokTotal)}]`;
                                }
                                tgt.label = autoBlockText;
                                tgt.type = 'auto';
                                tgt.batch_id = null;
                                globalTargetKeluar[item.nama] = tgt;

                                bdg.innerHTML = `${autoBlockText} ▼`;
                                bdg.style.background = '#e8f0d8';
                                bdg.style.color = '#1a5c40';
                                bdg.style.borderColor = '#c8d8b4';
                            } else {
                                bdg.innerHTML = `Batch Aktif: ${tgt.label} ▼`;
                                bdg.style.background = '#e3f2fd';
                                bdg.style.color = '#1565c0';
                                bdg.style.borderColor = '#90caf9';
                            }
                        }

                        // 3. Panggil kalkulasi ulang untuk memicu alarm merah di kotak input (jika angka sedang diketik)
                        let inputEl = document.getElementById('qty-' + index);
                        if (inputEl && inputEl.value !== "") {
                            hitungCalc(index);
                        }
                    });
                }

                function flushStokKandang(pakan, sisaQty) {
                    let u = document.querySelector('input[name="lokasi_utama"]:checked').value;
                    let ket = prompt(`Kuras/Reject sisa ${sisaQty} Kg ${pakan} di Kandang ${u}.\n\nMasukkan Keterangan Laporan (Wajib):`, "Penyesuaian sisa pakan kandang");
                    if (ket === null) return;
                    if (ket.trim() === "") return alert("Keterangan wajib diisi untuk laporan atasan!");
                    if (!confirm(`Yakin sapu bersih ${sisaQty} Kg ${pakan}? Data akan memotong stok sebagai Koreksi.`)) return;

                    let payloadFlush = {
                        device_id: window.myDeviceId, petugas: activeUser, lokasi: '/kandang', tanggal: new Date().toISOString().split('T')[0],
                        status: "Koreksi Kandang", relasi: "Sapu Bersih", ekor: 0, alamat: `Kuras Kandang ${u}`, ongkir: "", catatan: ket,
                        items: { [pakan]: sisaQty }, detail_items: { [pakan]: { harga: 0, satuan: "Kg" } }, hashStr: `FLUSH_${pakan}_${sisaQty}_${Date.now()}`
                    };

                    let loader = document.getElementById('loader-kandang');
                    loader.classList.remove('hidden'); loader.innerText = "Mengeksekusi Sapu Bersih...";

                    // SUNTIK STOK KANDANG LOKAL SECARA INSTAN
                    if (globalStokAktif[pakan] !== undefined) {
                        globalStokAktif[pakan] -= sisaQty;
                        if (globalStokAktif[pakan] < 0) globalStokAktif[pakan] = 0;
                    }
                    localStorage.setItem('stok_live_ptcbl', JSON.stringify(globalStokAktif));

                    setTimeout(() => {
                        suntikCacheOptimistic(payloadFlush);
                        simpanKeAntrianLokal(payloadFlush);
                        loader.classList.add('hidden');
                        renderLiveStokDiInput();
                        alert("✅ Stok kandang berhasil dikuras!\nData akan tersinkronisasi ke database secara otomatis.");
                    }, 500);
                }

                function renderPakan(response) {
                    currentItems = response.data || [];
                    let html = '';
                    if (currentItems.length === 0) {
                        html = '<div class="loader">Tidak ada data pakan</div>';
                    } else {
                        let isKandang = (getLokasiAktif() === "/kandang" || getLokasiAktif() === "/spn_kandang");

                        currentItems.forEach(function (item, index) {
                            let formatHarga = new Intl.NumberFormat('id-ID').format(item.harga || 0);
                            let labelInput = item.satuan || "Kg";

                            // 1. Trik Label Sisa Stok di Samping Nama
                            let sisaStok = globalStokAktif[item.nama] || 0;
                            let warnaStok = sisaStok <= 0 ? "#c62828" : "#1a5c40";
                            let bgStok = sisaStok <= 0 ? "#ffebee" : "#e8f0d8";
                            // TAMBAHAN: onclick, cursor pointer, dan box-shadow agar terlihat seperti tombol
                            infoStok = `<span id="info-stok-${index}" onclick="cekRiwayatPakan('${item.nama}')" title="Klik untuk lihat riwayat" style="margin-left:8px; font-size:10px; font-weight:bold; color:${warnaStok}; background:${bgStok}; padding:3px 8px; border-radius:12px; display:inline-flex; align-items:center; gap:3px; cursor:pointer; box-shadow:0 2px 5px rgba(0,0,0,0.1);">
                            <span class="material-symbols-outlined" style="font-size:12px;">history</span> Sisa: ${new Intl.NumberFormat('id-ID').format(sisaStok)} Kg
                        </span>`;

                            // 2. Trik Menyusun Elemen Alert & Harga (Format Per Karung + Grosir/Reguler)
                            let textHargaHtml = typeof formatHargaKemasanText === 'function'
                                ? formatHargaKemasanText(item, null)
                                : (item.harga > 0 ? `Rp ${formatHarga} / Kg` : ``);
                            let divHargaStok = `<div class="item-price" style="display:flex; align-items:center; flex-wrap:wrap; margin-top:5px; gap:4px;">
                                <div id="harga-info-${index}" style="width:100%;">${textHargaHtml}</div>
                                <div style="display:flex; align-items:center; flex-wrap:wrap; gap:5px; width:100%;">
                                    ${infoStok}
                                    <span id="live-subtotal-${index}" style="display:none; font-size:10px; font-weight:800; padding:2px 7px; border-radius:10px;"></span>
                                </div>
                            </div>`;
                            let divWarning = `<div id="warn-stok-${index}" style="font-size:9px; color:#c62828; font-weight:bold; display:none; margin-top:5px; padding:4px 8px; background:#ffebee; border-radius:6px; border:1px dashed #ef9a9a; width:fit-content;">⚠️ Melebihi batas sisa stok!</div>`;
                            let autoBlockText = 'Auto FIFO';
                            if (globalDetailStok[item.nama] && globalDetailStok[item.nama].length > 0) {
                                let tertua = globalDetailStok[item.nama][0];
                                let blokNama = tertua.blok || 'Tanpa Blok';
                                let blokTotal = globalDetailStok[item.nama].filter(x => x.blok == tertua.blok).reduce((s, x) => s + x.qty_sisa, 0);
                                autoBlockText = `Auto FIFO: ${blokNama} [${new Intl.NumberFormat('id-ID').format(blokTotal)}]`;
                            }
                            let tgt = globalTargetKeluar[item.nama] || { type: 'auto' };
                            let labelTgt = tgt.type === 'auto' ? autoBlockText : `Batch Aktif: ${tgt.label}`;
                            let divTarget = `<div id="target-badge-${index}" class="target-keluar-badge hidden" onclick="bukaRadarStok('${item.nama}', ${index})" style="font-size:10px; color:#1a5c40; background:#e8f0d8; padding:3px 6px; border-radius:4px; margin-top:8px; margin-bottom:8px; cursor:pointer; width:fit-content; border:1px solid #c8d8b4; box-shadow:0 1px 3px rgba(0,0,0,0.1);">${labelTgt} ▼</div>`;
                            divWarning = divTarget + divWarning;

                            if (item.kemasan > 0) {
                                let stepValue = item.kemasan;
                                html += `<div class="menu-item">
                                    <div class="item-info">
                                        <div class="item-name">${item.nama}</div>
                                        ${divHargaStok}
                                        ${divWarning}
                                    </div>
                                    <div class="counter-box" style="flex-direction: column; align-items: flex-end; gap: 2px;">
                                        <div style="display:flex; align-items:center; gap:5px;">
                                            <div class="btn-qty" onclick="ubahQty(${index}, -${stepValue})">-</div>
                                            <input type="text" id="qty-${index}" class="qty-input calc-input" style="width: 55px !important; text-align:center !important; padding:0 !important;" placeholder="0" onclick="bukaKeyboard(${index})" readonly data-total="0" data-karung="0" data-kemasan="${stepValue}" data-satuan="${item.satuan}">
                                            <div class="btn-qty" onclick="ubahQty(${index}, ${stepValue})">+</div>
                                            <span style="font-size:12px; font-weight:bold;">${labelInput}</span>
                                        </div>
                                        <span id="lbl-karung-${index}" style="font-size:11px; color:#e91e63; font-weight:bold; height:14px; margin-right: 20px;"></span>
                                    </div>
                                </div>`;
                            } else {
                                html += `<div class="menu-item">
                                    <div class="item-info" style="flex: 1;">
                                        <div class="item-name">${item.nama}</div>
                                        ${divHargaStok}
                                        ${divWarning}
                                    </div>
                                    <div class="counter-box" style="flex: 1.5; justify-content: flex-end;">
                                        <input type="text" id="qty-${index}" class="qty-input calc-input" placeholder="Cth: 35+28" onclick="bukaKeyboard(${index})" readonly data-total="0" data-karung="0" data-kemasan="0" data-satuan="${item.satuan}">
                                        <span id="hasil-${index}" class="hasil-calc">= 0</span>
                                        <span style="font-size:12px; font-weight:bold; margin-left:5px;">${labelInput}</span>
                                    </div>
                                </div>`;
                            }
                        });
                    }
                    document.getElementById('product-list').innerHTML = html;
                    if (typeof updateLivePricingDisplay === 'function') updateLivePricingDisplay();
                    setTimeout(() => { cekStatusSJ(); }, 100);
                }

                // ==========================================
                // LIVE BANNER AKUMULASI GROSIR & PANEL RETUR KONSUMEN
                // ==========================================
                window._returDOListCache = [];
                window._returDORelasiLast = '';
                window._returDOSelected = null;

                function getFormItemsMap() {
                    let map = {};
                    if (typeof currentItems !== 'undefined' && Array.isArray(currentItems)) {
                        currentItems.forEach((item, index) => {
                            let el = document.getElementById('qty-' + index);
                            let q = el ? (parseFloat(el.getAttribute('data-total')) || 0) : 0;
                            if (q > 0) map[item.nama] = q;
                        });
                    }
                    return map;
                }

                function isFormCommercialSaleMode() {
                    let statusEl = document.getElementById('status');
                    let statusVal = statusEl ? statusEl.value : 'Keluar';
                    if (statusVal !== 'Keluar') return false;
                    let lokasi = typeof getLokasiAktif === 'function' ? getLokasiAktif() : '/pm';
                    if (lokasi === '/kandang' || lokasi === '/spn_kandang') return false;
                    let relEl = document.getElementById('relasi');
                    let relVal = relEl ? relEl.value.trim() : '';
                    if (!relVal) return true; // default tampilkan info harga saat belum pilih relasi
                    let rLow = relVal.toLowerCase();
                    let isKons = isRelasiKonsumenKomersial(relVal, lokasi);
                    if (isKons) return true;
                    let kat = getKategoriRelasiMaster(relVal);
                    if (kat === 'mutasi') return false;
                    let nonJualList = ['kandang', 'kandang pm', 'kandang spn', 'kandang rph', 'spn', 'pm', 'rph', 'pembibitan', 'cibulakan', 'gudang', 'gudang pm', 'gudang spn', 'gudang rph', 'mutasi', 'rd', 'rl', 'darbun', 'laktasi', 'kapalang', 'dewasa', 'jantan', 'pedet', 'kerbau', 'bunting', 'bx', 'domba', 'kambing'];
                    if (nonJualList.includes(rLow) || rLow.includes('mutasi') || /\b(rl|rd)\b/i.test(relVal) || rLow.includes('giling')) return false;
                    return true;
                }

                function updateLivePricingDisplay() {
                    let banner = document.getElementById('banner-akumulasi-grosir');
                    let itemsMap = getFormItemsMap();
                    let isKomersial = isFormCommercialSaleMode();
                    let chkOverride = document.getElementById('chk-override-grosir');
                    let wrapOverride = document.getElementById('wrap-override-grosir');
                    let isAdmin = (typeof currentLoggedPin !== 'undefined' && currentLoggedPin === '1234');
                    let forceGrosir = Boolean(isAdmin && chkOverride && chkOverride.checked);
                    let relVal = document.getElementById('relasi')?.value?.trim() || '';

                    let calc = hitungSkemaHargaDO(itemsMap, { forceGrosir, isKomersial, relasi: relVal });
                    let nf = new Intl.NumberFormat('id-ID');

                    if (banner) {
                        if (!isKomersial) {
                            banner.classList.add('hidden');
                        } else {
                            banner.classList.remove('hidden');
                            let txtEl = document.getElementById('banner-akumulasi-text');
                            let bdgEl = document.getElementById('banner-akumulasi-badge');
                            let barEl = document.getElementById('banner-akumulasi-bar');
                            let pct = Math.min(100, Math.round((calc.totalAkumulasiKg / calc.minKg) * 100));

                            if (calc.isGrosirAktif) {
                                banner.style.background = '#f0fdf4';
                                banner.style.borderColor = '#86efac';
                                if (txtEl) {
                                    txtEl.style.color = '#15803d';
                                    if (calc.relasiKhususGrosir && calc.totalRiilKg < calc.minKg && !calc.lolosToleransiTimbang) {
                                        txtEl.innerText = `Relasi Prioritas Grosir: ${relVal} (${nf.format(calc.totalRiilKg)} Kg • Tanpa Min. 500 Kg)`;
                                    } else if (calc.forceGrosir && calc.totalAkumulasiKg < calc.minKg) {
                                        txtEl.innerText = `Override Grosir Admin Aktif (${nf.format(calc.totalRiilKg)} Kg)`;
                                    } else if (calc.lolosToleransiTimbang) {
                                        txtEl.innerText = `Syarat Grosir Terpenuhi: ${nf.format(calc.totalRiilKg)} Kg (setara ${nf.format(calc.totalAkumulasiKg)} Kg tol. karung)`;
                                    } else {
                                        txtEl.innerText = `Syarat Grosir Terpenuhi: ${nf.format(calc.totalRiilKg)} Kg`;
                                    }
                                }
                                if (bdgEl) {
                                    bdgEl.innerText = 'HARGA GROSIR';
                                    bdgEl.style.background = '#16a34a';
                                    bdgEl.style.color = '#ffffff';
                                }
                                if (barEl) { barEl.style.width = '100%'; barEl.style.background = '#16a34a'; }
                            } else {
                                banner.style.background = '#fffbeb';
                                banner.style.borderColor = '#fcd34d';
                                if (txtEl) {
                                    txtEl.style.color = '#92400e';
                                    txtEl.innerText = `Syarat Grosir: ${nf.format(calc.totalAkumulasiKg)} / ${nf.format(calc.minKg)} Kg (Kurang ${nf.format(calc.kurangKg)} Kg)`;
                                }
                                if (bdgEl) {
                                    bdgEl.innerText = 'REGULER';
                                    bdgEl.style.background = '#fef3c7';
                                    bdgEl.style.color = '#b45309';
                                }
                                if (barEl) { barEl.style.width = pct + '%'; barEl.style.background = '#f59e0b'; }
                            }

                            if (wrapOverride) {
                                if (isAdmin) wrapOverride.classList.remove('hidden');
                                else wrapOverride.classList.add('hidden');
                            }
                        }
                    }

                    if (typeof currentItems !== 'undefined' && Array.isArray(currentItems)) {
                        currentItems.forEach((item, index) => {
                            let hargaInfoEl = document.getElementById('harga-info-' + index);
                            let subEl = document.getElementById('live-subtotal-' + index);
                            let det = calc.itemDetails[item.nama];
                            let hasTier = Number(item.harga_grosir || 0) > 0;
                            let activeTier = (hasTier && isKomersial)
                                ? (calc.isGrosirAktif ? 'GROSIR' : 'REGULER')
                                : null;

                            if (hargaInfoEl) {
                                hargaInfoEl.innerHTML = formatHargaKemasanText(item, activeTier);
                            }
                            if (subEl) {
                                if (det && det.qty > 0 && isKomersial && det.harga > 0) {
                                    subEl.style.display = 'inline-flex';
                                    if (det.tier === 'GROSIR') {
                                        subEl.style.background = '#dcfce7';
                                        subEl.style.color = '#15803d';
                                        subEl.innerText = `Grosir: Rp ${nf.format(det.subtotal)}`;
                                    } else if (det.tier === 'REGULER') {
                                        subEl.style.background = '#fef3c7';
                                        subEl.style.color = '#b45309';
                                        subEl.innerText = `Reguler: Rp ${nf.format(det.subtotal)}`;
                                    } else {
                                        subEl.style.background = '#e0f2fe';
                                        subEl.style.color = '#0369a1';
                                        subEl.innerText = `Rp ${nf.format(det.subtotal)}`;
                                    }
                                } else {
                                    subEl.style.display = 'none';
                                    subEl.innerText = '';
                                }
                            }
                        });
                    }
                }
                window.updateLivePricingDisplay = updateLivePricingDisplay;

                function cekPanelReturKonsumen() {
                    let container = document.getElementById('container-retur-do');
                    if (!container) return;
                    let statusVal = document.getElementById('status')?.value || 'Keluar';
                    let lokasi = typeof getLokasiAktif === 'function' ? getLokasiAktif() : '/pm';
                    let relVal = document.getElementById('relasi')?.value?.trim() || '';

                    if (statusVal !== 'Masuk' || lokasi === '/kandang' || lokasi === '/spn_kandang' || !relVal) {
                        container.classList.add('hidden');
                        window._returDOSelected = null;
                        return;
                    }

                    let isKons = isRelasiKonsumenKomersial(relVal, lokasi);
                    if (!isKons) {
                        container.classList.add('hidden');
                        window._returDOSelected = null;
                        return;
                    }

                    container.classList.remove('hidden');
                    if (window._returDORelasiLast.toLowerCase() !== relVal.toLowerCase()) {
                        muatDaftarReturDOKonsumen(false);
                    }
                }
                window.cekPanelReturKonsumen = cekPanelReturKonsumen;

                async function muatDaftarReturDOKonsumen(force = false) {
                    let relVal = document.getElementById('relasi')?.value?.trim() || '';
                    let sel = document.getElementById('retur-do-select');
                    let prevEl = document.getElementById('retur-do-preview');
                    if (!relVal || !sel) return;
                    if (!navigator.onLine) {
                        sel.innerHTML = '<option value="__MANUAL__">Offline - Input Retur Manual</option>';
                        if (prevEl) prevEl.innerHTML = '<span style="color:#b45309;">Offline: daftar DO tidak bisa ditarik.</span>';
                        return;
                    }
                    if (!force && window._returDORelasiLast.toLowerCase() === relVal.toLowerCase() && window._returDOListCache.length > 0) {
                        return;
                    }

                    window._returDORelasiLast = relVal;
                    sel.innerHTML = '<option value="">Memuat daftar DO konsumen...</option>';
                    if (prevEl) prevEl.innerHTML = '';
                    window._returDOSelected = null;

                    try {
                        await ensureAllMasterPakanLoaded();
                        let dCut = new Date();
                        dCut.setDate(dCut.getDate() - 90);
                        let startStr = dCut.toISOString().split('T')[0];

                        let [resOut, resRet] = await Promise.all([
                            fetch(`${SUPA_URL}/rest/v1/transaksi_pakan?relasi=eq.${encodeURIComponent(relVal)}&status=ilike.*keluar*&tanggal=gte.${startStr}&order=tanggal.desc,id.desc&limit=300`, {
                                headers: { 'apikey': SUPA_ANON_KEY, 'Authorization': `Bearer ${SUPA_ANON_KEY}` }
                            }),
                            fetch(`${SUPA_URL}/rest/v1/transaksi_pakan?relasi=eq.${encodeURIComponent(relVal)}&status=ilike.*masuk*&kode_do_asal=not.is.null&order=tanggal.desc,id.desc&limit=200`, {
                                headers: { 'apikey': SUPA_ANON_KEY, 'Authorization': `Bearer ${SUPA_ANON_KEY}` }
                            })
                        ]);

                        let outRows = resOut.ok ? await resOut.json() : [];
                        let retRows = resRet.ok ? await resRet.json() : [];

                        let returPerDO = {};
                        (Array.isArray(retRows) ? retRows : []).forEach(r => {
                            if (!r || !r.kode_do_asal) return;
                            let catLow = String(r.catatan || '').toLowerCase();
                            if (catLow.includes('tukar barang')) return;
                            let key = r.kode_do_asal;
                            if (!returPerDO[key]) returPerDO[key] = { totalAkumulasi: 0, perPakan: {} };
                            let q = parseFloat(r.qty) || 0;
                            let pName = r.pakan || '';
                            returPerDO[key].perPakan[pName] = (returPerDO[key].perPakan[pName] || 0) + q;
                            let info = getMasterPakanInfo(pName);
                            if (info && info.ikut_akumulasi_grosir) {
                                returPerDO[key].totalAkumulasi += q;
                            }
                        });

                        let doGroups = {};
                        (Array.isArray(outRows) ? outRows : []).forEach(r => {
                            if (!r) return;
                            let pLow = String(r.pakan || '').toLowerCase();
                            if (pLow.includes('ongkir')) return;
                            if ((parseFloat(r.qty) || 0) <= 0) return;

                            let doKey = r.kode_do || ('LEGACY_' + r.tanggal + '_' + String(r.waktu_input || r.id).slice(0, 16));
                            if (!doGroups[doKey]) {
                                doGroups[doKey] = {
                                    kode_do_key: doKey,
                                    hasKodeDO: Boolean(r.kode_do),
                                    tanggal: r.tanggal,
                                    cabang: r.cabang || 'PM',
                                    relasi: r.relasi || relVal,
                                    items: [],
                                    totalAkumulasiAwal: 0,
                                    isGrosirAwal: false
                                };
                            }
                            doGroups[doKey].items.push(r);
                            let q = parseFloat(r.qty) || 0;
                            let info = getMasterPakanInfo(r.pakan);
                            if (info && info.ikut_akumulasi_grosir) {
                                doGroups[doKey].totalAkumulasiAwal += q;
                            }
                            if (r.tier_harga === 'GROSIR' || (info && info.harga_grosir > 0 && Number(r.harga_satuan) === info.harga_grosir)) {
                                doGroups[doKey].isGrosirAwal = true;
                            }
                        });

                        let doList = Object.values(doGroups).map(g => {
                            let prevRet = returPerDO[g.kode_do_key] || { totalAkumulasi: 0, perPakan: {} };
                            g.totalSudahDireturAkumulasi = prevRet.totalAkumulasi || 0;
                            g.sudahDireturPerPakan = prevRet.perPakan || {};
                            return g;
                        }).sort((a, b) => {
                            if (a.tanggal !== b.tanggal) return b.tanggal.localeCompare(a.tanggal);
                            return (b.items[0]?.id || 0) - (a.items[0]?.id || 0);
                        });

                        window._returDOListCache = doList;
                        let nf = new Intl.NumberFormat('id-ID');
                        let optHtml = '<option value="">-- Pilih Pengambilan (DO) yang Diretur --</option>';
                        doList.forEach(g => {
                            let parts = String(g.tanggal || '').split('-');
                            let tglIndo = parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : g.tanggal;
                            let sumItems = g.items.map(it => `${it.pakan} ${nf.format(it.qty)}kg`).join(' + ');
                            let tierTag = g.isGrosirAwal ? 'GROSIR' : 'REGULER/TETAP';
                            optHtml += `<option value="${g.kode_do_key}">${tglIndo} [${g.cabang}] • ${sumItems} [${tierTag}]</option>`;
                        });
                        optHtml += '<option value="__MANUAL__">Tanpa Tautan DO Spesifik (Manual)</option>';
                        sel.innerHTML = optHtml;
                        if (prevEl) prevEl.innerHTML = doList.length === 0
                            ? '<i>Belum ada riwayat DO keluar 90 hari terakhir untuk konsumen ini.</i>'
                            : '<i>Pilih DO asal di atas agar harga retur & status grosir terhitung otomatis.</i>';
                    } catch (e) {
                        console.error("Gagal muat daftar DO retur:", e);
                        sel.innerHTML = '<option value="__MANUAL__">Gagal muat DO - Pilih Manual</option>';
                    }
                }
                window.muatDaftarReturDOKonsumen = muatDaftarReturDOKonsumen;

                function onPilihReturDOChange() {
                    let sel = document.getElementById('retur-do-select');
                    let val = sel ? sel.value : '';
                    if (!val || val === '__MANUAL__') {
                        window._returDOSelected = null;
                    } else {
                        window._returDOSelected = (window._returDOListCache || []).find(d => d.kode_do_key === val) || null;
                    }
                    renderPreviewReturDO();
                }
                window.onPilihReturDOChange = onPilihReturDOChange;

                function hitungDampakReturDO(doObj, returItemsMap, sifatRetur = 'kurangi') {
                    if (!doObj) return null;
                    let totalAkumulasiReturIni = 0;
                    let sisaItemsMap = {};
                    let canonicalNameByLow = {};

                    (doObj.items || []).forEach(it => {
                        let pName = String(it.pakan || '').trim();
                        if (!pName) return;
                        let pLow = pName.toLowerCase();
                        canonicalNameByLow[pLow] = canonicalNameByLow[pLow] || pName;
                        let canon = canonicalNameByLow[pLow];
                        sisaItemsMap[canon] = (sisaItemsMap[canon] || 0) + (parseFloat(it.qty) || 0);
                    });
                    for (let pPrev in (doObj.sudahDireturPerPakan || {})) {
                        let canon = canonicalNameByLow[String(pPrev || '').trim().toLowerCase()] || pPrev;
                        sisaItemsMap[canon] = Math.max(0, (sisaItemsMap[canon] || 0) - (parseFloat(doObj.sudahDireturPerPakan[pPrev]) || 0));
                    }
                    for (let pName in (returItemsMap || {})) {
                        let q = parseFloat(returItemsMap[pName]) || 0;
                        if (q <= 0) continue;
                        let info = getMasterPakanInfo(pName);
                        if (info && info.ikut_akumulasi_grosir) totalAkumulasiReturIni += q;
                        if (sifatRetur === 'kurangi') {
                            let canon = canonicalNameByLow[String(pName || '').trim().toLowerCase()] || pName;
                            sisaItemsMap[canon] = Math.max(0, (sisaItemsMap[canon] || 0) - q);
                        }
                    }

                    let relasiDO = doObj.relasi || (doObj.items && doObj.items[0] ? doObj.items[0].relasi : '');
                    let sisaEval = evaluasiSyaratGrosirDO(sisaItemsMap, { isKomersial: true, relasi: relasiDO });
                    let sisaAkumulasi = sisaEval.totalAkumulasiKg;
                    let gugurGrosir = (sifatRetur === 'kurangi') && Boolean(doObj.isGrosirAwal) && (!sisaEval.isGrosirAktif);

                    let itemPrices = {};
                    let totalNominalRetur = 0;
                    for (let pName in (returItemsMap || {})) {
                        let q = parseFloat(returItemsMap[pName]) || 0;
                        if (q <= 0) continue;
                        let info = getMasterPakanInfo(pName);
                        let doItem = doObj.items.find(it => String(it.pakan || '').trim().toLowerCase() === String(pName).trim().toLowerCase());
                        let hargaDO = doItem ? (Number(doItem.harga_satuan) || 0) : (info ? (Number(info.harga) || 0) : 0);
                        let hargaReg = info ? (Number(info.harga) || 0) : hargaDO;
                        let hasTier = Boolean(info && Number(info.harga_grosir) > 0);

                        let hargaRetur = hargaDO;
                        let tierRetur = 'RETUR_TUNGGAL';
                        if (hasTier) {
                            if (gugurGrosir) {
                                hargaRetur = hargaReg;
                                tierRetur = 'RETUR_REGULER';
                            } else {
                                hargaRetur = hargaDO > 0 ? hargaDO : (doObj.isGrosirAwal ? info.harga_grosir : hargaReg);
                                tierRetur = (hargaRetur === Number(info.harga_grosir)) ? 'RETUR_GROSIR' : 'RETUR_REGULER';
                            }
                        }
                        totalNominalRetur += q * hargaRetur;
                        itemPrices[pName] = { qty: q, harga: hargaRetur, tier: tierRetur, subtotal: q * hargaRetur };
                    }

                    let upgradeItems = [];
                    if (gugurGrosir) {
                        doObj.items.forEach(it => {
                            let info = getMasterPakanInfo(it.pakan);
                            if (info && Number(info.harga_grosir) > 0 && Number(it.harga_satuan) < Number(info.harga)) {
                                upgradeItems.push({
                                    id: it.id,
                                    pakan: it.pakan,
                                    qty: Number(it.qty) || 0,
                                    hargaLama: Number(it.harga_satuan) || 0,
                                    hargaBaru: Number(info.harga),
                                    catatanLama: it.catatan || ''
                                });
                            }
                        });
                    }

                    return {
                        kode_do_asal: doObj.kode_do_key,
                        tanggal_do: doObj.tanggal,
                        sifat: sifatRetur,
                        totalAkumulasiAwal: doObj.totalAkumulasiAwal || 0,
                        totalSudahDireturSebelumnya: doObj.totalSudahDireturAkumulasi || 0,
                        totalAkumulasiReturIni,
                        sisaAkumulasi,
                        gugurGrosir,
                        itemPrices,
                        totalNominalRetur,
                        upgradeItems
                    };
                }
                window.hitungDampakReturDO = hitungDampakReturDO;

                function renderPreviewReturDO() {
                    let prevEl = document.getElementById('retur-do-preview');
                    let container = document.getElementById('container-retur-do');
                    if (!prevEl || !container || container.classList.contains('hidden')) return;

                    let doObj = window._returDOSelected;
                    if (!doObj) {
                        let selVal = document.getElementById('retur-do-select')?.value;
                        prevEl.innerHTML = selVal === '__MANUAL__'
                            ? '<span style="color:#92400e;">Mode Manual: harga retur akan tercatat 0 dulu (diisi Admin di Data Mentah).</span>'
                            : '<i>Pilih DO asal di atas untuk melihat kalkulasi harga retur otomatis.</i>';
                        return;
                    }

                    let sifatRetur = document.getElementById('retur-sifat-tukar')?.checked ? 'tukar' : 'kurangi';
                    let returMap = getFormItemsMap();
                    let dampak = hitungDampakReturDO(doObj, returMap, sifatRetur);
                    let nf = new Intl.NumberFormat('id-ID');
                    let parts = String(doObj.tanggal || '').split('-');
                    let tglIndo = parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : doObj.tanggal;

                    let rincianDO = doObj.items.map(it => `• ${it.pakan}: ${nf.format(it.qty)} Kg @Rp ${nf.format(it.harga_satuan)}`).join('<br>');
                    let statusHtml = '';
                    if (sifatRetur === 'tukar') {
                        statusHtml = `<div style="margin-top:6px; padding:6px 8px; background:#eff6ff; border:1px solid #bfdbfe; border-radius:6px; color:#1e40af; font-weight:700;">Tukar Barang: Hak harga DO asal dipertahankan.</div>`;
                    } else if (dampak.gugurGrosir) {
                        let selisihUpgrade = dampak.upgradeItems.reduce((s, u) => s + ((u.hargaBaru - u.hargaLama) * u.qty), 0);
                        statusHtml = `<div style="margin-top:6px; padding:6px 8px; background:#fef2f2; border:1px solid #fecaca; border-radius:6px; color:#b91c1c;">
                            <b>⚠️ Grosir Gugur!</b> Sisa akumulasi DO tinggal <b>${nf.format(dampak.sisaAkumulasi)} Kg</b> (&lt; 500 Kg).<br>
                            DO asal otomatis naik ke Reguler (+Rp ${nf.format(selisihUpgrade)}) dan retur dihitung pakai Harga Reguler.
                        </div>`;
                    } else if (doObj.isGrosirAwal) {
                        statusHtml = `<div style="margin-top:6px; padding:6px 8px; background:#f0fdf4; border:1px solid #bbf7d0; border-radius:6px; color:#15803d; font-weight:700;">✓ Sisa DO ${nf.format(dampak.sisaAkumulasi)} Kg (&ge; 500 Kg): Tetap Harga Grosir.</div>`;
                    }

                    let estPotong = dampak.totalNominalRetur > 0
                        ? `<div style="margin-top:5px; font-weight:800; color:#92400e;">Nilai Retur (Potong Piutang): Rp ${nf.format(dampak.totalNominalRetur)}</div>`
                        : '';

                    prevEl.innerHTML = `<div style="background:#fff; padding:8px; border-radius:8px; border:1px solid #fde68a;">
                        <div style="font-weight:700; color:#78350f; margin-bottom:3px;">Detail DO Asal (${tglIndo}):</div>
                        <div style="font-size:10.5px; color:#555;">${rincianDO}</div>
                        ${estPotong}
                        ${statusHtml}
                    </div>`;
                }
                window.renderPreviewReturDO = renderPreviewReturDO;

                function resetFormPricingDanRetur() {
                    let chk = document.getElementById('chk-override-grosir');
                    if (chk) chk.checked = false;
                    window._returDOSelected = null;
                    window._returDORelasiLast = '';
                    window._returDOListCache = [];
                    let sel = document.getElementById('retur-do-select');
                    if (sel) sel.innerHTML = '<option value="">-- Pilih DO yang Diretur --</option>';
                    let prev = document.getElementById('retur-do-preview');
                    if (prev) prev.innerHTML = '';
                    let radKurangi = document.getElementById('retur-sifat-kurangi');
                    if (radKurangi) radKurangi.checked = true;
                    document.getElementById('container-retur-do')?.classList.add('hidden');
                    updateLivePricingDisplay();
                }
                window.resetFormPricingDanRetur = resetFormPricingDanRetur;

                function fetchMasterRelasi() {
                    if ((!Array.isArray(globalRelasi) || globalRelasi.length === 0)) {
                        try {
                            let cachedRel = JSON.parse(localStorage.getItem('data_relasi_cbl') || '[]');
                            if (Array.isArray(cachedRel) && cachedRel.length > 0) globalRelasi = cachedRel;
                        } catch (eCache) { }
                    }

                    if (navigator.onLine) {
                        // 🚀 TEMBAK LANGSUNG KE MASTER RELASI SUPABASE (Hanya ambil kolom aman + selalu_grosir)
                        fetch(`${SUPA_URL}/rest/v1/master_relasi?select=nama,kategori,alamat,selalu_grosir`, {
                            headers: {
                                'apikey': SUPA_ANON_KEY,
                                'Authorization': `Bearer ${SUPA_ANON_KEY}`
                            }
                        })
                            .then(res => {
                                if (!res.ok) throw new Error('HTTP ' + res.status);
                                return res.json();
                            })
                            .then(data => {
                                if (!Array.isArray(data)) return;
                                globalRelasi = data.map(r => ({
                                    nama: r.nama,
                                    kategori: r.kategori || 'Umum',
                                    selalu_grosir: Boolean(r.selalu_grosir),
                                    wa: '',     // 🔴 Dikosongkan demi privasi
                                    alamat: r.alamat || '',
                                    lat: 0,     // 🔴 Dikosongkan demi privasi
                                    lng: 0      // 🔴 Dikosongkan demi privasi
                                }));

                                globalRelasi.sort((a, b) => a.nama.localeCompare(b.nama));

                                // Simpan cache yang baru (versi Supabase)
                                localStorage.setItem('data_relasi_cbl', JSON.stringify(globalRelasi));
                                if (typeof updateLivePricingDisplay === 'function') updateLivePricingDisplay();
                                if (typeof muatCacheRiwayatRelasiTxCBL === 'function') muatCacheRiwayatRelasiTxCBL();
                            })
                            .catch(e => console.log("Gagal muat master relasi dari Supabase", e));
                    }
                    if (typeof muatCacheRiwayatRelasiTxCBL === 'function') muatCacheRiwayatRelasiTxCBL();
                }

                // =========================================================================
                // SMART RELASI MATCHER (Master Relasi + Riwayat transaksi_pakan) & RPH EKOR
                // =========================================================================
                const KELOMPOK_TERNAK_CBL = ['kapalang', 'dewasa', 'jantan', 'laktasi', 'bunting', 'pedet', 'dara', 'kering', 'lokal', 'domba', 'kambing', 'kerbau', 'bx'];
                const PANGGILAN_RELASI_STOPWORDS = new Set(['pak', 'pa', 'bpk', 'bapak', 'bu', 'ibu', 'kang', 'mang', 'h', 'hj', 'haji', 'bos', 'boss', 'anak', 'mas', 'bang', 'teh', 'aa', 'om', 'tante', 'sdr', 'pt', 'cv', 'ud', 'kandang', 'peternak']);

                window._riwayatRelasiTxCache = [];
                try {
                    let savedRx = JSON.parse(localStorage.getItem('cbl_riwayat_relasi_tx_v1') || '[]');
                    if (Array.isArray(savedRx)) window._riwayatRelasiTxCache = savedRx;
                } catch (eRx) { }

                async function muatCacheRiwayatRelasiTxCBL(force = false) {
                    if (!navigator.onLine || typeof SUPA_URL === 'undefined') return;
                    if (!force && window._riwayatRelasiTxLoadedAt && (Date.now() - window._riwayatRelasiTxLoadedAt) < 180000) return;
                    window._riwayatRelasiTxLoadedAt = Date.now();
                    try {
                        let res = await fetch(`${SUPA_URL}/rest/v1/transaksi_pakan?status=eq.Keluar&select=relasi,alamat&order=id.desc&limit=1500`, {
                            headers: { 'apikey': SUPA_ANON_KEY, 'Authorization': `Bearer ${SUPA_ANON_KEY}` }
                        });
                        if (!res.ok) return;
                        let rows = await res.json();
                        let mapUniq = {};
                        (Array.isArray(rows) ? rows : []).forEach(r => {
                            let nm = String(r.relasi || '').trim();
                            let low = nm.toLowerCase();
                            if (!nm || nm === '-' || low.startsWith('koreksi') || KELOMPOK_TERNAK_CBL.includes(low)) return;
                            if (!mapUniq[low]) {
                                mapUniq[low] = { nama: nm, alamat: (r.alamat && r.alamat !== '-') ? String(r.alamat).trim() : '', count: 1 };
                            } else {
                                mapUniq[low].count += 1;
                                if (!mapUniq[low].alamat && r.alamat && r.alamat !== '-') mapUniq[low].alamat = String(r.alamat).trim();
                            }
                        });
                        window._riwayatRelasiTxCache = Object.values(mapUniq).sort((a, b) => b.count - a.count || a.nama.localeCompare(b.nama));
                        try { localStorage.setItem('cbl_riwayat_relasi_tx_v1', JSON.stringify(window._riwayatRelasiTxCache.slice(0, 400))); } catch (eLs) { }
                    } catch (e) { }
                }
                window.muatCacheRiwayatRelasiTxCBL = muatCacheRiwayatRelasiTxCBL;

                function bersihkanTokenRelasiCBL(str) {
                    return String(str || '')
                        .toLowerCase()
                        .replace(/[^a-z0-9\s]/g, ' ')
                        .split(/\s+/)
                        .filter(w => w.length > 0 && !PANGGILAN_RELASI_STOPWORDS.has(w));
                }

                function hitungLevenshteinCBL(a, b) {
                    a = String(a || ''); b = String(b || '');
                    if (!a) return b.length; if (!b) return a.length;
                    let dp = Array.from({ length: a.length + 1 }, (_, i) => [i]);
                    for (let j = 1; j <= b.length; j++) dp[0][j] = j;
                    for (let i = 1; i <= a.length; i++) {
                        for (let j = 1; j <= b.length; j++) {
                            let cost = a[i - 1] === b[j - 1] ? 0 : 1;
                            dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
                        }
                    }
                    return dp[a.length][b.length];
                }

                function cariSaranRelasiCerdasCBL(rawInput, opts = {}) {
                    let qRaw = String(rawInput || '').trim();
                    let qLow = qRaw.toLowerCase();
                    if (!qLow) return [];
                    let qTokens = bersihkanTokenRelasiCBL(qRaw);
                    let qCleanStr = qTokens.join(' ') || qLow;
                    let maxRes = opts.limit || 12;

                    // Gabungkan Master Relasi (prioritas utama) + Riwayat transaksi_pakan (yang belum ada di Master)
                    let masterSet = new Set();
                    let candidates = [];
                    (Array.isArray(globalRelasi) ? globalRelasi : []).forEach(r => {
                        let nm = String(r.nama || '').trim();
                        if (!nm) return;
                        masterSet.add(nm.toLowerCase());
                        candidates.push({ nama: nm, alamat: r.alamat || '', kategori: r.kategori || '', source: 'master' });
                    });
                    if (opts.includeHistory !== false && Array.isArray(window._riwayatRelasiTxCache)) {
                        window._riwayatRelasiTxCache.forEach(r => {
                            let nm = String(r.nama || '').trim();
                            if (!nm || masterSet.has(nm.toLowerCase())) return;
                            candidates.push({ nama: nm, alamat: r.alamat || '', kategori: '', source: 'riwayat', count: r.count || 1 });
                        });
                    }

                    let scored = [];
                    candidates.forEach(c => {
                        let nmLow = c.nama.toLowerCase();
                        let almLow = String(c.alamat || '').toLowerCase();
                        let cTokens = bersihkanTokenRelasiCBL(c.nama);
                        let almTokens = bersihkanTokenRelasiCBL(c.alamat);
                        let cAllTokens = [...cTokens, ...almTokens];
                        let score = 0;

                        if (nmLow === qLow) score = 100;
                        else if (cTokens.join(' ') === qCleanStr && qCleanStr.length >= 2) score = 96;
                        else if (nmLow.includes(qLow)) score = 88;
                        else if (qCleanStr.length >= 2 && nmLow.includes(qCleanStr)) score = 85;
                        else if (qTokens.length > 0 && cTokens.length > 0) {
                            let hitExact = 0;
                            let hitFuzzy = 0;
                            qTokens.forEach(qt => {
                                if (cTokens.some(ct => ct === qt)) {
                                    hitExact += 1;
                                } else if (cTokens.some(ct => (ct.length >= 3 && qt.length >= 3 && (ct.includes(qt) || qt.includes(ct))) || (ct.length === 1 && qt.startsWith(ct)))) {
                                    hitFuzzy += 0.85;
                                } else if (almTokens.some(at => at === qt || (at.length >= 3 && qt.length >= 3 && (at.includes(qt) || qt.includes(at))))) {
                                    hitFuzzy += 0.65;
                                } else if (qt.length >= 4 && cTokens.some(ct => ct.length >= 4 && hitungLevenshteinCBL(qt, ct) <= 1)) {
                                    hitFuzzy += 0.8;
                                }
                            });
                            let primaryMatched = cTokens.some(ct => qTokens.some(qt => ct === qt || (ct.length >= 3 && qt.length >= 3 && (ct.includes(qt) || qt.includes(ct))) || (ct.length >= 4 && qt.length >= 4 && hitungLevenshteinCBL(qt, ct) <= 1)));
                            if (primaryMatched) {
                                let ratio = (hitExact + hitFuzzy) / Math.max(qTokens.length, 1);
                                score = Math.round(62 + Math.min(22, ratio * 22));
                            } else if (qCleanStr.length >= 4 && cTokens.length > 0) {
                                let minDist = Math.min(...cTokens.map(ct => hitungLevenshteinCBL(qCleanStr, ct)));
                                if (minDist <= 2 && Math.max(qCleanStr.length, cTokens[0].length) >= 4) {
                                    score = 64 - (minDist * 4);
                                }
                            }
                        }

                        if (score >= (opts.minScore || 58)) {
                            // Beri bonus kecil untuk Master Relasi resmi
                            let finalScore = score + (c.source === 'master' ? 4 : 0);
                            scored.push({ ...c, score: finalScore });
                        }
                    });

                    scored.sort((a, b) => b.score - a.score || (a.source === 'master' ? -1 : 1) || a.nama.localeCompare(b.nama));
                    return scored.slice(0, maxRes);
                }
                window.cariSaranRelasiCerdasCBL = cariSaranRelasiCerdasCBL;

                function updateLabelEkorRphDinamisCBL() {
                    try {
                        let lok = (typeof getLokasiAktif === 'function') ? getLokasiAktif() : '';
                        let st = document.getElementById('status')?.value || 'Keluar';
                        let lbl = document.getElementById('label-ekor');
                        let inpEkor = document.getElementById('ekor');
                        if (!lbl || !inpEkor) return;
                        if (lok !== '/kandang' && lok !== '/spn_kandang' && st === 'Keluar') {
                            let relLow = String(document.getElementById('relasi')?.value || '').trim().toLowerCase();
                            let isTernak = KELOMPOK_TERNAK_CBL.includes(relLow);
                            if (isTernak) {
                                lbl.innerText = 'Jumlah Ekor (Wajib)';
                                inpEkor.placeholder = 'Wajib isi angka ekor (cth: 15)';
                                inpEkor.inputMode = 'numeric';
                            } else {
                                lbl.innerText = 'Alamat / Wilayah';
                                inpEkor.placeholder = 'Cth: Batu Lonceng...';
                                inpEkor.inputMode = 'text';
                            }
                        }
                    } catch (e) { }
                }
                window.updateLabelEkorRphDinamisCBL = updateLabelEkorRphDinamisCBL;

                function konfirmasiRelasiCerdasSebelumKirimCBL(valRelasi) {
                    return new Promise((resolve) => {
                        let qRaw = String(valRelasi || '').trim();
                        let qLow = qRaw.toLowerCase();
                        if (!qRaw || KELOMPOK_TERNAK_CBL.includes(qLow)) return resolve({ ok: true, relasi: qRaw, noteAppend: '' });

                        // 1. Cek cocok persis di Master Relasi -> otomatis rapikan kapitalisasi tanpa ganggu petugas
                        let exactMaster = (Array.isArray(globalRelasi) ? globalRelasi : []).find(r => String(r.nama || '').trim().toLowerCase() === qLow);
                        if (exactMaster) return resolve({ ok: true, relasi: exactMaster.nama, alamat: exactMaster.alamat || '', noteAppend: '' });

                        // 2. Cek cocok persis di Riwayat transaksi_pakan -> otomatis rapikan kapitalisasi
                        let exactHist = (Array.isArray(window._riwayatRelasiTxCache) ? window._riwayatRelasiTxCache : []).find(r => String(r.nama || '').trim().toLowerCase() === qLow);
                        if (exactHist) return resolve({ ok: true, relasi: exactHist.nama, alamat: exactHist.alamat || '', noteAppend: '' });

                        // 3. Belum cocok persis -> cari saran cerdas dari Master Relasi & Riwayat Transaksi!
                        let suggestions = cariSaranRelasiCerdasCBL(qRaw, { limit: 5, minScore: 55, includeHistory: true });
                        let oldMod = document.getElementById('modal-konfirmasi-relasi-cerdas');
                        if (oldMod) oldMod.remove();

                        let modal = document.createElement('div');
                        modal.id = 'modal-konfirmasi-relasi-cerdas';
                        modal.style.cssText = 'position:fixed; inset:0; background:rgba(15,23,42,0.68); z-index:999992; display:flex; align-items:center; justify-content:center; padding:14px; backdrop-filter:blur(2px);';

                        let suggHtml = suggestions.length > 0
                            ? suggestions.map((s, idx) => `
                                <button type="button" data-sugg-idx="${idx}" style="width:100%; text-align:left; background:#f0fdf4; border:1.5px solid #86efac; border-radius:10px; padding:10px 12px; margin-bottom:7px; cursor:pointer; display:flex; justify-content:space-between; align-items:center; gap:8px;">
                                    <div>
                                        <div style="font-size:13px; font-weight:900; color:#15803d;">✅ Pakai "${String(s.nama).replace(/</g, '&lt;')}"</div>
                                        ${s.alamat ? `<div style="font-size:10.5px; color:#475569; margin-top:2px;">📍 ${String(s.alamat).replace(/</g, '&lt;')}</div>` : ''}
                                    </div>
                                    <span style="font-size:9.5px; font-weight:800; padding:2px 7px; border-radius:99px; flex-shrink:0; background:${s.source === 'master' ? '#dcfce7' : '#e0f2fe'}; color:${s.source === 'master' ? '#166534' : '#0369a1'};">
                                        ${s.source === 'master' ? 'Master' : 'Pernah Beli'}
                                    </span>
                                </button>
                            `).join('')
                            : `<div style="font-size:11.5px; color:#64748b; background:#f8fafc; border:1px dashed #cbd5e1; border-radius:9px; padding:10px; margin-bottom:10px; text-align:center;">Tidak ditemukan nama mirip di Master Relasi maupun Riwayat Order.</div>`;

                        modal.innerHTML = `
                            <div style="background:#ffffff; border-radius:16px; width:100%; max-width:420px; max-height:90vh; overflow-y:auto; box-shadow:0 20px 45px rgba(0,0,0,0.3); font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
                                <div style="background:linear-gradient(135deg,#b45309,#d97706); color:#fff; padding:13px 16px; border-radius:16px 16px 0 0;">
                                    <div style="font-size:14px; font-weight:900;">⚠️ Cek Nama Relasi Biar Akun Rapi</div>
                                    <div style="font-size:11px; opacity:0.95; margin-top:2px;">Nama <b>"${qRaw.replace(/</g, '&lt;')}"</b> belum persis sama dengan daftar resmi.</div>
                                </div>
                                <div style="padding:14px 16px;">
                                    ${suggestions.length > 0 ? `<div style="font-size:11.5px; font-weight:800; color:#334155; margin-bottom:8px;">Apakah maksud Anda salah satu akun ini?</div>` : ''}
                                    ${suggHtml}
                                    <div style="border-top:1px dashed #e2e8f0; margin-top:10px; padding-top:10px; display:flex; flex-direction:column; gap:7px;">
                                        <button type="button" id="btn-rel-tetap-baru" style="width:100%; padding:10px 12px; border-radius:10px; border:1px solid #cbd5e1; background:#f8fafc; color:#334155; font-size:11.5px; font-weight:800; cursor:pointer;">
                                            ➕ Ini Konsumen Baru, Tetap Pakai "${qRaw.replace(/</g, '&lt;')}"
                                        </button>
                                        <button type="button" id="btn-rel-batal-edit" style="width:100%; padding:8px; border-radius:10px; border:none; background:transparent; color:#64748b; font-size:11.5px; font-weight:700; cursor:pointer;">
                                            Kembali &amp; Ubah Manual
                                        </button>
                                    </div>
                                </div>
                            </div>
                        `;
                        document.body.appendChild(modal);

                        modal.querySelectorAll('[data-sugg-idx]').forEach(btnEl => {
                            btnEl.onclick = () => {
                                let picked = suggestions[Number(btnEl.getAttribute('data-sugg-idx'))];
                                modal.remove();
                                let extraNote = (qRaw.toLowerCase() !== picked.nama.toLowerCase()) ? `Pengambil: ${qRaw}` : '';
                                resolve({ ok: true, relasi: picked.nama, alamat: picked.alamat || '', noteAppend: extraNote, matchedFromSugg: true });
                            };
                        });

                        document.getElementById('btn-rel-tetap-baru').onclick = () => {
                            modal.remove();
                            // Kirim info ringan ke Pusat Pesan Admin bahwa ada konsumen baru di luar master_relasi
                            try {
                                if (navigator.onLine && typeof window.catatInboxLogCBL === 'function') {
                                    window.catatInboxLogCBL({
                                        kategori: 'KOREKSI',
                                        judul: `Relasi Baru di Luar Master: ${qRaw}`,
                                        pesan: `Diinput oleh ${typeof activeUser !== 'undefined' ? activeUser : 'Petugas'} sebagai konsumen baru. Cek & daftarkan di Master Relasi jika perlu.`,
                                        pengirim: typeof activeUser !== 'undefined' ? activeUser : 'Petugas',
                                        relasi: qRaw,
                                        meta: { jenis: 'RELASI_BARU', relasi_input: qRaw }
                                    });
                                }
                            } catch (eLogRel) { }
                            resolve({ ok: true, relasi: qRaw, noteAppend: '' });
                        };

                        document.getElementById('btn-rel-batal-edit').onclick = () => {
                            modal.remove();
                            document.getElementById('relasi')?.focus();
                            resolve({ ok: false });
                        };
                    });
                }
                window.konfirmasiRelasiCerdasSebelumKirimCBL = konfirmasiRelasiCerdasSebelumKirimCBL;

                function tampilkanSaran(inputElement, listId, isGudang) {
                    let val = inputElement.value;
                    let listContainer = document.getElementById(listId);
                    listContainer.innerHTML = "";
                    listContainer.classList.add('hidden');
                    if (isGudang && typeof updateLabelEkorRphDinamisCBL === 'function') updateLabelEkorRphDinamisCBL();
                    if (!val || !val.trim()) return;

                    let matches = cariSaranRelasiCerdasCBL(val, { limit: 12, minScore: 58, includeHistory: true });
                    if (matches.length > 0) {
                        listContainer.classList.remove('hidden');
                        let qCleanHighlight = bersihkanTokenRelasiCBL(val).join('|') || val.trim();
                        let regex = null;
                        try { regex = new RegExp(`(${qCleanHighlight.split('|').map(escapeRegExp).filter(Boolean).join('|')})`, "gi"); } catch (eRxH) { }
                        matches.forEach(match => {
                            let div = document.createElement("div");
                            div.className = "autocomplete-item";
                            let namaHtml = regex ? match.nama.replace(regex, "<strong>$1</strong>") : match.nama;
                            let srcTag = match.source === 'riwayat'
                                ? `<span style="font-size:9px; font-weight:800; background:#e0f2fe; color:#0369a1; padding:1px 5px; border-radius:6px; margin-left:6px;">Pernah Beli</span>`
                                : '';
                            div.innerHTML = `${namaHtml}${srcTag}`;
                            if (match.alamat) div.innerHTML += `<span class="alamat-hint">${match.alamat}</span>`;
                            div.addEventListener("click", function () {
                                inputElement.value = match.nama;
                                listContainer.innerHTML = "";
                                listContainer.classList.add('hidden');
                                inputElement.dispatchEvent(new Event('change', { bubbles: true }));
                                if (isGudang && match.alamat && getLokasiAktif() !== '/kandang' && getLokasiAktif() !== '/spn_kandang') {
                                    document.getElementById('ekor').value = match.alamat;
                                }
                                if (isGudang) {
                                    if (typeof updateLabelEkorRphDinamisCBL === 'function') updateLabelEkorRphDinamisCBL();
                                    if (typeof cekPanelReturKonsumen === 'function') cekPanelReturKonsumen();
                                    if (typeof updateLivePricingDisplay === 'function') updateLivePricingDisplay();
                                }
                            });
                            listContainer.appendChild(div);
                        });
                    }
                }
                document.addEventListener("click", function (e) { if (e.target.id !== "relasi") document.getElementById("saran-relasi-gudang")?.classList.add("hidden"); if (e.target.id !== "cf_relasi") document.getElementById("saran-relasi-cf")?.classList.add("hidden"); if (e.target.id !== "analytics_relasi") document.getElementById("saran-relasi-analytics")?.classList.add("hidden"); if (e.target.id !== "jurnal-relasi") document.getElementById("saran-relasi-jurnal")?.classList.add("hidden"); if (e.target.id !== "kp-filter-konsumen") document.getElementById("saran-relasi-kp")?.classList.add("hidden"); if (e.target.id !== "filter-pakan") document.getElementById("saran-pakan-stok")?.classList.add("hidden"); });

                function cekStatusSJ() {
                    let status = document.getElementById('status').value;
                    let lokasiAktif = getLokasiAktif();
                    let labelElement = document.getElementById('label-slot-sj') || document.querySelector('#container-sj label');
                    let isLokasiKandang = (lokasiAktif === '/kandang' || lokasiAktif === '/spn_kandang');

                    if (status === 'Masuk') {
                        document.getElementById('container-sj').classList.remove('hidden');
                        document.getElementById('group-bongkar').classList.remove('hidden');
                        let grpKruBongkar = document.getElementById('group-kru-bongkar-masuk');
                        if (typeof window.muatCachePOMenungguCBL === 'function') window.muatCachePOMenungguCBL(false);
                        if (typeof window.renderAutoSuggestPOBarangMasukCBL === 'function') setTimeout(() => window.renderAutoSuggestPOBarangMasukCBL(), 120);
                        let grpNopol = document.getElementById('group-nopol-masuk');
                        let slotTruk = document.getElementById('slot-foto-truk-masuk');
                        if (grpKruBongkar) {
                            if (isLokasiKandang) grpKruBongkar.classList.add('hidden');
                            else {
                                grpKruBongkar.classList.remove('hidden');
                                if (typeof renderKruBongkarMasukChips === 'function') renderKruBongkarMasukChips();
                            }
                        }
                        document.getElementById('group-kru-muat-keluar')?.classList.add('hidden');
                        if (grpNopol) {
                            if (isLokasiKandang) grpNopol.classList.add('hidden');
                            else grpNopol.classList.remove('hidden');
                        }
                        if (slotTruk) {
                            if (isLokasiKandang) slotTruk.classList.add('hidden');
                            else slotTruk.classList.remove('hidden');
                        }
                        if (document.getElementById('container-tarik-po')) document.getElementById('container-tarik-po').classList.remove('hidden');
                        if (document.getElementById('container-blok')) document.getElementById('container-blok').classList.remove('hidden');
                        document.querySelectorAll('.target-keluar-badge').forEach(el => el.classList.add('hidden'));
                        if (labelElement) labelElement.innerHTML = '<span class="material-symbols-outlined" style="font-size:16px;">description</span> Slot 1: Lampiran Surat Jalan';
                        if (typeof updateStatusWajibSJ === 'function') updateStatusWajibSJ();
                        if (typeof updateEstimasiOprEkspedisi === 'function') updateEstimasiOprEkspedisi();
                        if (typeof prefetchTransaksiHarian === 'function') {
                            let tglVal = document.getElementById('tanggal') ? document.getElementById('tanggal').value : '';
                            prefetchTransaksiHarian(tglVal || new Date().toISOString().split('T')[0]);
                        }
                    } else if (status === 'Keluar' && lokasiAktif === '/spn') {
                        document.getElementById('container-sj').classList.remove('hidden');
                        document.getElementById('group-bongkar').classList.add('hidden');
                        document.getElementById('group-kru-bongkar-masuk')?.classList.add('hidden');
                        let grpKruKeluarSpn = document.getElementById('group-kru-muat-keluar');
                        if (grpKruKeluarSpn) {
                            grpKruKeluarSpn.classList.remove('hidden');
                            if (typeof renderKruMuatKeluarChips === 'function') renderKruMuatKeluarChips();
                        }
                        document.getElementById('group-nopol-masuk')?.classList.add('hidden');
                        document.getElementById('slot-foto-truk-masuk')?.classList.add('hidden');
                        if (document.getElementById('container-tarik-po')) document.getElementById('container-tarik-po').classList.add('hidden');
                        if (document.getElementById('container-blok')) document.getElementById('container-blok').classList.add('hidden');
                        document.querySelectorAll('.target-keluar-badge').forEach(el => el.classList.remove('hidden'));
                        if (labelElement) labelElement.innerHTML = '<span class="material-symbols-outlined" style="font-size:16px;">description</span> Lampiran Catatan Giling';
                        let badgeWajib = document.getElementById('badge-wajib-sj');
                        if (badgeWajib) { badgeWajib.innerText = 'Opsional'; badgeWajib.style.background = '#e2e8f0'; badgeWajib.style.color = '#475569'; }
                    } else {
                        document.getElementById('container-sj').classList.add('hidden');
                        document.getElementById('group-bongkar').classList.add('hidden');
                        document.getElementById('group-kru-bongkar-masuk')?.classList.add('hidden');
                        let grpKruKeluar = document.getElementById('group-kru-muat-keluar');
                        if (grpKruKeluar) {
                            if (status === 'Keluar' && !isLokasiKandang) {
                                grpKruKeluar.classList.remove('hidden');
                                if (typeof renderKruMuatKeluarChips === 'function') renderKruMuatKeluarChips();
                            } else {
                                grpKruKeluar.classList.add('hidden');
                            }
                        }
                        document.getElementById('group-nopol-masuk')?.classList.add('hidden');
                        document.getElementById('slot-foto-truk-masuk')?.classList.add('hidden');
                        if (document.getElementById('container-tarik-po')) document.getElementById('container-tarik-po').classList.add('hidden');
                        if (document.getElementById('container-blok')) document.getElementById('container-blok').classList.add('hidden');
                        if (status === 'Keluar') document.querySelectorAll('.target-keluar-badge').forEach(el => el.classList.remove('hidden'));
                        else document.querySelectorAll('.target-keluar-badge').forEach(el => el.classList.add('hidden'));
                        hapusSJ();
                        if (typeof hapusFotoTrukMasuk === 'function') hapusFotoTrukMasuk();
                    }
                    if (typeof cekPanelReturKonsumen === 'function') cekPanelReturKonsumen();
                    if (typeof updateLivePricingDisplay === 'function') updateLivePricingDisplay();
                    if (typeof updateEstimasiBongkar === 'function') updateEstimasiBongkar();
                }

                function ubahOrangLuarBongkar(delta) {
                    let cur = Math.max(0, parseInt(window._orangLuarBongkarCount || 0, 10) || 0);
                    cur = Math.max(0, Math.min(20, cur + delta));
                    window._orangLuarBongkarCount = cur;
                    let el = document.getElementById('val-orang-luar-bongkar');
                    if (el) el.innerText = String(cur);
                }
                window.ubahOrangLuarBongkar = ubahOrangLuarBongkar;

                function isiNopolTrukCbl() {
                    let inp = document.getElementById('input_nopol_masuk');
                    if (inp) inp.value = 'D 8749 UA';
                    if (typeof updateEstimasiOprEkspedisi === 'function') updateEstimasiOprEkspedisi();
                }
                window.isiNopolTrukCbl = isiNopolTrukCbl;

                function updateStatusWajibSJ() {
                    let isRetur = Boolean(document.getElementById('chk-barang-retur-masuk')?.checked);
                    let badge = document.getElementById('badge-wajib-sj');
                    if (!badge) return;
                    if (isRetur) {
                        badge.innerText = 'Opsional (Retur)';
                        badge.style.background = '#e0f2fe';
                        badge.style.color = '#0369a1';
                    } else {
                        badge.innerText = 'Wajib';
                        badge.style.background = '#fef3c7';
                        badge.style.color = '#b45309';
                    }
                }
                window.updateStatusWajibSJ = updateStatusWajibSJ;

                function ekstrakPathArsipDariUrl(url) {
                    let s = String(url || '');
                    let idx = s.indexOf('/berkas_cbl/');
                    if (idx !== -1) {
                        let rel = decodeURIComponent(s.slice(idx + '/berkas_cbl/'.length));
                        let parts = rel.split('/');
                        if (parts.length >= 2) return parts.slice(0, -1).join(' / ');
                        return rel;
                    }
                    return s;
                }

                function salinPathArsipGDrive(pathText) {
                    if (!pathText) return;
                    if (navigator.clipboard && navigator.clipboard.writeText) {
                        navigator.clipboard.writeText(pathText).then(() => alert("Nama folder arsip disalin: " + pathText));
                    } else {
                        prompt("Salin nama folder arsip berikut:", pathText);
                    }
                }
                window.salinPathArsipGDrive = salinPathArsipGDrive;

                function handleImgArsipFallback(imgEl, urlStr) {
                    if (!imgEl || !imgEl.parentElement) return;
                    let folderPath = ekstrakPathArsipDariUrl(urlStr);
                    let safePath = folderPath.replace(/'/g, "\\'");
                    imgEl.style.display = 'none';
                    let fb = document.createElement('div');
                    fb.style.cssText = 'padding:16px 12px; background:#fffbeb; border:1px dashed #f59e0b; border-radius:8px; text-align:center;';
                    fb.innerHTML = `
                        <span class="material-symbols-outlined" style="font-size:28px; color:#d97706;">cloud_done</span>
                        <div style="font-size:11.5px; font-weight:800; color:#92400e; margin-top:4px;">Foto Sudah Diarsipkan / Tidak Tersedia di Server</div>
                        <div style="font-size:10.5px; color:#78350f; margin-top:4px; word-break:break-all;">Folder Arsip Google Drive:<br><b>${folderPath}</b></div>
                        <button type="button" onclick="salinPathArsipGDrive('${safePath}')"
                            style="margin-top:8px; background:#f59e0b; color:#ffffff; border:none; border-radius:6px; padding:5px 10px; font-size:10.5px; font-weight:800; cursor:pointer; display:inline-flex; align-items:center; gap:4px;">
                            <span class="material-symbols-outlined" style="font-size:14px;">content_copy</span> Salin Nama Folder
                        </button>
                    `;
                    imgEl.parentElement.appendChild(fb);
                }
                window.handleImgArsipFallback = handleImgArsipFallback;

                function bukaModalGaleriPaketMasuk(opts = {}) {
                    let modal = document.getElementById('modal-galeri-paket-masuk');
                    let titleEl = document.getElementById('galeri-paket-title');
                    let subEl = document.getElementById('galeri-paket-subtitle');
                    let bodyEl = document.getElementById('galeri-paket-body');
                    if (!modal || !bodyEl) return;

                    if (titleEl) {
                        titleEl.innerHTML = `<span class="material-symbols-outlined" style="font-size:18px; color:#15803d;">photo_library</span><span>${opts.title || 'Paket Dokumentasi Masuk'}</span>`;
                    }
                    if (subEl) subEl.innerText = opts.subtitle || '';

                    let cards = [];
                    if (opts.linkSJ) {
                        let safeUrl = String(opts.linkSJ).replace(/'/g, "\\'");
                        cards.push(`
                            <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px; padding:10px; display:flex; flex-direction:column; gap:8px;">
                                <div style="display:flex; justify-content:space-between; align-items:center;">
                                    <span style="font-size:11.5px; font-weight:800; color:#15803d; display:inline-flex; align-items:center; gap:4px;">
                                        <span class="material-symbols-outlined" style="font-size:15px;">description</span> Surat Jalan
                                    </span>
                                    <a href="${opts.linkSJ}" target="_blank" style="font-size:10.5px; font-weight:700; color:#1d4ed8; text-decoration:none; display:inline-flex; align-items:center; gap:2px;">
                                        <span class="material-symbols-outlined" style="font-size:14px;">open_in_new</span> Buka Penuh
                                    </a>
                                </div>
                                <div style="background:#ffffff; border-radius:8px; padding:4px; border:1px solid #e2e8f0; text-align:center;">
                                    <img src="${opts.linkSJ}" alt="Surat Jalan" onerror="handleImgArsipFallback(this, '${safeUrl}')"
                                        style="max-width:100%; max-height:360px; border-radius:6px; object-fit:contain; display:block; margin:0 auto;">
                                </div>
                            </div>
                        `);
                    }
                    if (opts.linkTruk) {
                        let safeUrlT = String(opts.linkTruk).replace(/'/g, "\\'");
                        cards.push(`
                            <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px; padding:10px; display:flex; flex-direction:column; gap:8px;">
                                <div style="display:flex; justify-content:space-between; align-items:center;">
                                    <span style="font-size:11.5px; font-weight:800; color:#1e40af; display:inline-flex; align-items:center; gap:4px;">
                                        <span class="material-symbols-outlined" style="font-size:15px;">local_shipping</span> Foto Truk / Nopol & Muatan
                                    </span>
                                    <a href="${opts.linkTruk}" target="_blank" style="font-size:10.5px; font-weight:700; color:#1d4ed8; text-decoration:none; display:inline-flex; align-items:center; gap:2px;">
                                        <span class="material-symbols-outlined" style="font-size:14px;">open_in_new</span> Buka Penuh
                                    </a>
                                </div>
                                <div style="background:#ffffff; border-radius:8px; padding:4px; border:1px solid #e2e8f0; text-align:center;">
                                    <img src="${opts.linkTruk}" alt="Foto Truk & Muatan" onerror="handleImgArsipFallback(this, '${safeUrlT}')"
                                        style="max-width:100%; max-height:360px; border-radius:6px; object-fit:contain; display:block; margin:0 auto;">
                                </div>
                            </div>
                        `);
                    }

                    bodyEl.innerHTML = cards.length > 0
                        ? cards.join('')
                        : `<div style="text-align:center; color:#64748b; font-size:12px; padding:20px;">Tidak ada lampiran foto pada transaksi ini.</div>`;
                    modal.classList.remove('hidden');
                }
                window.bukaModalGaleriPaketMasuk = bukaModalGaleriPaketMasuk;

                function tutupModalGaleriPaketMasuk() {
                    document.getElementById('modal-galeri-paket-masuk')?.classList.add('hidden');
                }
                window.tutupModalGaleriPaketMasuk = tutupModalGaleriPaketMasuk;

                function buatLinkPaketWA(linkSJ, linkTruk, nopol = '') {
                    let s = String(linkSJ || '').trim();
                    let t = String(linkTruk || '').trim();
                    if (!s && !t) return null;
                    if (s && !t) return { label: 'Lampiran SJ', url: s };
                    if (!s && t) return { label: 'Foto Truk/Muatan', url: t };

                    let baseUrl = `${window.location.origin}${window.location.pathname}`;
                    let marker = '/berkas_cbl/';
                    let idxS = s.indexOf(marker);
                    let idxT = t.indexOf(marker);
                    let relS = idxS !== -1 ? s.slice(idxS + marker.length) : s;
                    let relT = idxT !== -1 ? t.slice(idxT + marker.length) : t;
                    let nopolQ = nopol ? `&nopol=${encodeURIComponent(String(nopol).trim().toUpperCase())}` : '';

                    if (idxS !== -1 && idxT !== -1 && relS.endsWith('/sj.jpg') && relT.endsWith('/truk_muatan.jpg')) {
                        let folderS = relS.slice(0, -('/sj.jpg'.length));
                        let folderT = relT.slice(0, -('/truk_muatan.jpg'.length));
                        if (folderS === folderT) {
                            return {
                                label: 'Lampiran Paket (SJ & Foto Truk)',
                                url: `${baseUrl}?paket=${encodeURIComponent(folderS)}&f=st${nopolQ}`
                            };
                        }
                    }

                    return {
                        label: 'Lampiran Paket (SJ & Foto Truk)',
                        url: `${baseUrl}?paket=1&sj=${encodeURIComponent(relS)}&truk=${encodeURIComponent(relT)}${nopolQ}`
                    };
                }
                window.buatLinkPaketWA = buatLinkPaketWA;

                function renderHalamanPublikPaketMasuk(params) {
                    let paketVal = params.get('paket') || '';
                    let fFlag = params.get('f') || 'st';
                    let sjParam = params.get('sj') || '';
                    let trukParam = params.get('truk') || '';
                    let nopolParam = params.get('nopol') || '';

                    let baseStorage = `${SUPA_URL}/storage/v1/object/public/berkas_cbl/`;
                    let resolveUrl = (rel) => {
                        if (!rel) return '';
                        if (/^https?:\/\//i.test(rel)) return rel;
                        return baseStorage + rel.replace(/^\/+/, '');
                    };

                    let urlSJ = '';
                    let urlTruk = '';
                    if (paketVal && paketVal !== '1') {
                        let cleanFolder = paketVal.replace(/^\/+|\/+$/g, '');
                        if (fFlag.includes('s')) urlSJ = `${baseStorage}${cleanFolder}/sj.jpg`;
                        if (fFlag.includes('t')) urlTruk = `${baseStorage}${cleanFolder}/truk_muatan.jpg`;
                    }
                    if (sjParam) urlSJ = resolveUrl(sjParam);
                    if (trukParam) urlTruk = resolveUrl(trukParam);

                    let folderLabel = (paketVal && paketVal !== '1') ? paketVal : ekstrakPathArsipDariUrl(urlSJ || urlTruk);

                    let loginEl = document.getElementById('login-screen');
                    if (loginEl) loginEl.style.setProperty('display', 'none', 'important');
                    let appEl = document.getElementById('app-screen');
                    if (appEl) appEl.classList.add('hidden');

                    let existing = document.getElementById('public-paket-masuk-viewer');
                    if (existing) existing.remove();

                    let cardsHtml = '';
                    if (urlSJ) {
                        let safeS = urlSJ.replace(/'/g, "\\'");
                        cardsHtml += `
                            <div style="background:#ffffff; border:1px solid #e2e8f0; border-radius:12px; padding:12px; box-shadow:0 2px 8px rgba(15,23,42,0.05);">
                                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
                                    <span style="font-size:12.5px; font-weight:800; color:#15803d; display:inline-flex; align-items:center; gap:5px;">
                                        <span class="material-symbols-outlined" style="font-size:17px;">description</span> Surat Jalan
                                    </span>
                                    <a href="${urlSJ}" target="_blank" style="font-size:11px; font-weight:700; color:#1d4ed8; text-decoration:none; display:inline-flex; align-items:center; gap:3px;">
                                        <span class="material-symbols-outlined" style="font-size:15px;">open_in_new</span> Buka Penuh
                                    </a>
                                </div>
                                <div style="background:#f8fafc; border-radius:8px; padding:6px; border:1px solid #e2e8f0; text-align:center;">
                                    <img src="${urlSJ}" alt="Surat Jalan" onerror="handleImgArsipFallback(this, '${safeS}')"
                                        style="max-width:100%; max-height:70vh; border-radius:6px; object-fit:contain; display:block; margin:0 auto;">
                                </div>
                            </div>
                        `;
                    }
                    if (urlTruk) {
                        let safeT = urlTruk.replace(/'/g, "\\'");
                        cardsHtml += `
                            <div style="background:#ffffff; border:1px solid #e2e8f0; border-radius:12px; padding:12px; box-shadow:0 2px 8px rgba(15,23,42,0.05);">
                                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
                                    <span style="font-size:12.5px; font-weight:800; color:#1e40af; display:inline-flex; align-items:center; gap:5px;">
                                        <span class="material-symbols-outlined" style="font-size:17px;">local_shipping</span> Foto Truk / Nopol & Muatan
                                    </span>
                                    <a href="${urlTruk}" target="_blank" style="font-size:11px; font-weight:700; color:#1d4ed8; text-decoration:none; display:inline-flex; align-items:center; gap:3px;">
                                        <span class="material-symbols-outlined" style="font-size:15px;">open_in_new</span> Buka Penuh
                                    </a>
                                </div>
                                <div style="background:#f8fafc; border-radius:8px; padding:6px; border:1px solid #e2e8f0; text-align:center;">
                                    <img src="${urlTruk}" alt="Foto Truk & Muatan" onerror="handleImgArsipFallback(this, '${safeT}')"
                                        style="max-width:100%; max-height:70vh; border-radius:6px; object-fit:contain; display:block; margin:0 auto;">
                                </div>
                            </div>
                        `;
                    }

                    let viewer = document.createElement('div');
                    viewer.id = 'public-paket-masuk-viewer';
                    viewer.style.cssText = 'min-height:100vh; background:#f1f5f9; padding:16px 14px 36px; box-sizing:border-box; font-family:Poppins, sans-serif;';
                    viewer.innerHTML = `
                        <div style="max-width:780px; margin:0 auto;">
                            <div style="background:linear-gradient(135deg, #14532d 0%, #166534 100%); color:#ffffff; border-radius:14px; padding:14px 16px; margin-bottom:14px; display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap; box-shadow:0 8px 20px rgba(20,83,45,0.2);">
                                <div>
                                    <div style="font-size:10px; font-weight:700; letter-spacing:0.8px; text-transform:uppercase; opacity:0.85;">CBL Connect · Dokumentasi Masuk</div>
                                    <div style="font-size:16px; font-weight:800; margin-top:2px; display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                                        <span>Paket Lampiran Barang Masuk</span>
                                        ${nopolParam ? `<span style="background:rgba(255,255,255,0.2); padding:2px 8px; border-radius:6px; font-size:12px;">${nopolParam}</span>` : ''}
                                    </div>
                                    ${folderLabel ? `<div style="font-size:10.5px; opacity:0.85; margin-top:4px; word-break:break-all;">Paket: ${folderLabel}</div>` : ''}
                                </div>
                                <a href="${window.location.origin}${window.location.pathname}"
                                    style="background:#ffffff; color:#14532d; text-decoration:none; font-size:11px; font-weight:800; padding:7px 12px; border-radius:8px; display:inline-flex; align-items:center; gap:4px;">
                                    <span class="material-symbols-outlined" style="font-size:15px;">home</span> Buka Aplikasi
                                </a>
                            </div>
                            <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(290px, 1fr)); gap:14px;">
                                ${cardsHtml || '<div style="background:#fff; padding:24px; border-radius:12px; text-align:center; color:#64748b; font-size:12.5px;">Tidak ada lampiran foto pada tautan ini.</div>'}
                            </div>
                        </div>
                    `;
                    document.body.appendChild(viewer);
                }
                window.renderHalamanPublikPaketMasuk = renderHalamanPublikPaketMasuk;

                function parseLinkDokumentasiMasuk(catatanStr) {
                    let txt = String(catatanStr || '');
                    let linkSJ = '';
                    let linkTruk = '';
                    let mSJ = txt.match(/Link SJ:\s*(https?:\/\/[^\s\n]+)/i);
                    if (mSJ && mSJ[1]) linkSJ = mSJ[1].trim().replace(/ /g, '%20');
                    let mTruk = txt.match(/Link Foto Truk:\s*(https?:\/\/[^\s\n]+)/i);
                    if (mTruk && mTruk[1]) linkTruk = mTruk[1].trim().replace(/ /g, '%20');
                    let cleanText = txt
                        .replace(/\n?Link SJ:\s*https?:\/\/[^\s\n]+/gi, '')
                        .replace(/\n?Link Foto Truk:\s*https?:\/\/[^\s\n]+/gi, '')
                        .trim();
                    return { linkSJ, linkTruk, cleanText };
                }
                window.parseLinkDokumentasiMasuk = parseLinkDokumentasiMasuk;

                async function bukaDaftarSalinSJHariIni() {
                    let box = document.getElementById('box-daftar-salin-sj');
                    if (!box) return;
                    if (!box.classList.contains('hidden')) {
                        box.classList.add('hidden');
                        return;
                    }
                    box.classList.remove('hidden');
                    box.innerHTML = `<div style="font-size:11px; color:#64748b; text-align:center; padding:8px;">Memuat data Barang Masuk hari ini...</div>`;

                    let tglVal = (document.getElementById('tanggal') && document.getElementById('tanggal').value)
                        ? document.getElementById('tanggal').value
                        : new Date().toISOString().split('T')[0];

                    try {
                        let res = await fetch(`${SUPA_URL}/rest/v1/transaksi_pakan?status=eq.Masuk&tanggal=eq.${encodeURIComponent(tglVal)}&select=id,waktu_input,cabang,relasi,armada,catatan,pakan,qty&order=waktu_input.desc&limit=60`, {
                            headers: { 'apikey': SUPA_ANON_KEY, 'Authorization': `Bearer ${SUPA_ANON_KEY}` }
                        });
                        if (!res.ok) throw new Error('HTTP ' + res.status);
                        let rows = await res.json();
                        let uniqueMap = new Map();
                        (Array.isArray(rows) ? rows : []).forEach(r => {
                            let parsed = parseLinkDokumentasiMasuk(r.catatan);
                            if (!parsed.linkSJ && !r.armada) return;
                            let key = (parsed.linkSJ || '') + '|' + (r.armada || '') + '|' + (r.relasi || '');
                            if (!uniqueMap.has(key)) {
                                let jam = r.waktu_input ? new Date(r.waktu_input).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) : '';
                                uniqueMap.set(key, {
                                    cabang: r.cabang || '-',
                                    relasi: r.relasi || 'Supplier',
                                    nopol: String(r.armada || '').trim(),
                                    linkSJ: parsed.linkSJ,
                                    jam: jam,
                                    pakans: [`${r.pakan} (${r.qty} Kg)`]
                                });
                            } else {
                                let cur = uniqueMap.get(key);
                                if (cur.pakans.length < 3) cur.pakans.push(`${r.pakan} (${r.qty} Kg)`);
                            }
                        });

                        let list = Array.from(uniqueMap.values());
                        if (list.length === 0) {
                            box.innerHTML = `<div style="font-size:11px; color:#64748b; text-align:center; padding:8px;">Belum ada Barang Masuk ber-SJ / Nopol pada tanggal ${tglVal}.</div>`;
                            return;
                        }

                        window._salinSJListCache = list;
                        box.innerHTML = `
                            <div style="font-size:10.5px; font-weight:800; color:#334155; margin-bottom:6px;">Pilih kedatangan hari ini (1 SJ turun di 2 gudang):</div>
                            ${list.map((item, idx) => `
                                <button type="button" onclick="pilihSalinSJHariIni(${idx})"
                                    style="width:100%; text-align:left; background:#f8fafc; border:1px solid #e2e8f0; border-radius:7px; padding:7px 9px; margin-bottom:5px; cursor:pointer; display:flex; justify-content:space-between; align-items:center; gap:8px;">
                                    <div style="min-width:0; flex:1;">
                                        <div style="font-size:11.5px; font-weight:800; color:#0f172a; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">
                                            ${item.relasi} <span style="font-weight:600; color:#64748b;">(${item.cabang}${item.jam ? ' · ' + item.jam : ''})</span>
                                        </div>
                                        <div style="font-size:10px; color:#475569; margin-top:2px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">
                                            ${item.nopol ? 'NOPOL: ' + item.nopol + ' · ' : ''}${item.pakans.join(', ')}
                                        </div>
                                    </div>
                                    <span style="background:#dcfce7; color:#15803d; font-size:10px; font-weight:800; padding:3px 7px; border-radius:6px; flex-shrink:0;">Pakai</span>
                                </button>
                            `).join('')}
                        `;
                    } catch (err) {
                        box.innerHTML = `<div style="font-size:11px; color:#dc2626; text-align:center; padding:8px;">Gagal memuat daftar SJ hari ini.</div>`;
                    }
                }
                window.bukaDaftarSalinSJHariIni = bukaDaftarSalinSJHariIni;

                function pilihSalinSJHariIni(idx) {
                    let item = (window._salinSJListCache || [])[idx];
                    if (!item) return;
                    if (item.nopol) {
                        let inpNopol = document.getElementById('input_nopol_masuk');
                        if (inpNopol) inpNopol.value = item.nopol.toUpperCase();
                    }
                    if (item.linkSJ) {
                        hapusSJ();
                        reusedUrlSJ = item.linkSJ;
                        let banner = document.getElementById('sj_reused_banner');
                        let bText = document.getElementById('sj_reused_text');
                        if (banner) banner.classList.remove('hidden');
                        if (bText) bText.innerText = `Link SJ dari ${item.cabang} (${item.relasi}${item.nopol ? ' · ' + item.nopol : ''})`;
                        let prevCont = document.getElementById('sj_preview_container');
                        let prevImg = document.getElementById('sj_preview');
                        if (prevCont) prevCont.style.display = 'block';
                        if (prevImg) prevImg.src = item.linkSJ;
                        let btnPutar = document.getElementById('btn-putar-sj');
                        let btnCrop = document.getElementById('btn-crop-sj');
                        if (btnPutar) btnPutar.style.display = 'none';
                        if (btnCrop) btnCrop.style.display = 'none';
                    }
                    let box = document.getElementById('box-daftar-salin-sj');
                    if (box) box.classList.add('hidden');
                }
                window.pilihSalinSJHariIni = pilihSalinSJHariIni;

                async function pasteImageFromClipboard(type) {
                    try {
                        const items = await navigator.clipboard.read();
                        let found = false;
                        for (let item of items) {
                            for (let t of item.types) {
                                if (t.startsWith('image/')) {
                                    let blob = await item.getType(t);
                                    if (type === 'SJ') prosesFileGambarSJ(blob);
                                    else if (type === 'TRUK') prosesFileGambarTruk(blob);
                                    else prosesFileGambarCF(blob);
                                    found = true;
                                    break;
                                }
                            }
                            if (found) break;
                        }
                        if (!found) alert("Copy gambar terlebih dahulu!");
                    } catch (e) {
                        alert("Browser menolak paste otomatis atau tidak ada gambar. Gunakan tombol 'Pilih File' di atas.");
                    }
                }
                window._scanCacheSJ = null;
                function toggleScanSJ() { /* Auto-scan dinonaktifkan, foto selalu asli */ }
                window.toggleScanSJ = toggleScanSJ;

                async function kompresDataUrlAgarRamping(dataUrl, maxBase64Bytes = 380000) {
                    if (!dataUrl || typeof dataUrl !== 'string') return { dataUrl: '', base64: '' };
                    let b64Init = dataUrl.split(',')[1] || '';
                    if (b64Init.length <= maxBase64Bytes) {
                        return { dataUrl, base64: b64Init };
                    }
                    return new Promise((resolve) => {
                        let img = new Image();
                        img.onload = function () {
                            let steps = [[1000, 0.65], [900, 0.55], [800, 0.48], [680, 0.42]];
                            let bestUrl = dataUrl;
                            let bestB64 = b64Init;
                            for (let [maxDim, qual] of steps) {
                                let w = img.naturalWidth || img.width || maxDim;
                                let h = img.naturalHeight || img.height || maxDim;
                                let scale = Math.min(1, maxDim / Math.max(w, h));
                                let cw = Math.max(1, Math.round(w * scale));
                                let ch = Math.max(1, Math.round(h * scale));
                                let cv = document.createElement('canvas');
                                cv.width = cw; cv.height = ch;
                                let cx = cv.getContext('2d');
                                cx.drawImage(img, 0, 0, cw, ch);
                                let candUrl = cv.toDataURL('image/jpeg', qual);
                                let candB64 = candUrl.split(',')[1] || '';
                                if (candB64.length < bestB64.length) {
                                    bestUrl = candUrl;
                                    bestB64 = candB64;
                                }
                                if (bestB64.length <= maxBase64Bytes) break;
                            }
                            resolve({ dataUrl: bestUrl, base64: bestB64 });
                        };
                        img.onerror = function () { resolve({ dataUrl, base64: b64Init }); };
                        img.src = dataUrl;
                    });
                }

                function previewSJ(input) { let file = input.files[0]; if (file) { prosesFileGambarSJ(file); } else { hapusSJ(); } }
                function prosesFileGambarSJ(file) {
                    reusedUrlSJ = "";
                    document.getElementById('sj_reused_banner')?.classList.add('hidden');
                    let btnPutar = document.getElementById('btn-putar-sj');
                    let btnCrop = document.getElementById('btn-crop-sj');
                    if (btnPutar) btnPutar.style.display = 'inline-flex';
                    if (btnCrop) btnCrop.style.display = 'inline-flex';

                    let reader = new FileReader();
                    reader.onload = function (e) {
                        let container = document.getElementById('sj_preview_container');
                        if (container) container.style.display = 'block';
                        let preview = document.getElementById('sj_preview');
                        if (preview) preview.src = e.target.result;

                        let img = new Image();
                        img.onload = async function () {
                            let canvas = document.createElement('canvas');
                            const MAX_WIDTH = 1100;
                            let w = img.width;
                            let h = img.height;
                            if (w > MAX_WIDTH) { h *= MAX_WIDTH / w; w = MAX_WIDTH; }
                            canvas.width = Math.max(1, Math.round(w));
                            canvas.height = Math.max(1, Math.round(h));
                            let ctx = canvas.getContext('2d');
                            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
                            let rawUrl = canvas.toDataURL('image/jpeg', 0.78);
                            let comp = await kompresDataUrlAgarRamping(rawUrl);

                            window._scanCacheSJ = {
                                scannedDataUrl: comp.dataUrl,
                                originalDataUrl: comp.dataUrl,
                                base64Scanned: comp.base64,
                                base64Original: comp.base64,
                                corners: null,
                                currentMode: 'original'
                            };
                            if (preview) preview.src = comp.dataUrl;
                            fileBase64_SJ = comp.base64;
                            fileMime_SJ = 'image/jpeg';
                            let pz = document.getElementById('paste-zone-sj');
                            if (pz) pz.innerHTML = `<span class="material-symbols-outlined" style="font-size:17px; color:#15803d;">check_circle</span> <b>Foto SJ siap diunggah</b>`;
                            if (typeof window.ekstrakNopolDariFotoLokalCBL === 'function') {
                                window.ekstrakNopolDariFotoLokalCBL(comp.dataUrl, 'Foto SJ');
                            }
                        };
                        img.src = e.target.result;
                    };
                    reader.readAsDataURL(file);
                }
                function hapusSJ() {
                    window._scanCacheSJ = null;
                    reusedUrlSJ = "";
                    document.getElementById('sj_reused_banner')?.classList.add('hidden');
                    let cont = document.getElementById('sj_preview_container');
                    if (cont) cont.style.display = 'none';
                    let inp = document.getElementById('input_sj');
                    if (inp) inp.value = "";
                    let pz = document.getElementById('paste-zone-sj');
                    if (pz) pz.innerHTML = `<span class="material-symbols-outlined" style="font-size:18px;">content_paste</span> <b>Paste Gambar SJ</b>`;
                    let btnPutar = document.getElementById('btn-putar-sj');
                    let btnCrop = document.getElementById('btn-crop-sj');
                    if (btnPutar) btnPutar.style.display = 'inline-flex';
                    if (btnCrop) btnCrop.style.display = 'inline-flex';
                    fileBase64_SJ = "";
                    fileMime_SJ = "";
                }

                // SLOT 2: FOTO TRUK / NOPOL & MUATAN (OPSIONAL)
                function previewFotoTrukMasuk(input) { let file = input.files[0]; if (file) { prosesFileGambarTruk(file); } else { hapusFotoTrukMasuk(); } }
                window.previewFotoTrukMasuk = previewFotoTrukMasuk;
                function prosesFileGambarTruk(file) {
                    let reader = new FileReader();
                    reader.onload = function (e) {
                        let container = document.getElementById('truk_preview_container');
                        if (container) container.style.display = 'block';
                        let preview = document.getElementById('truk_preview');
                        if (preview) preview.src = e.target.result;

                        let img = new Image();
                        img.onload = async function () {
                            let canvas = document.createElement('canvas');
                            const MAX_WIDTH = 1100;
                            let w = img.width;
                            let h = img.height;
                            if (w > MAX_WIDTH) { h *= MAX_WIDTH / w; w = MAX_WIDTH; }
                            canvas.width = Math.max(1, Math.round(w));
                            canvas.height = Math.max(1, Math.round(h));
                            let ctx = canvas.getContext('2d');
                            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
                            let rawUrl = canvas.toDataURL('image/jpeg', 0.78);
                            let comp = await kompresDataUrlAgarRamping(rawUrl);

                            window._scanCacheTruk = {
                                scannedDataUrl: comp.dataUrl,
                                originalDataUrl: comp.dataUrl,
                                base64Scanned: comp.base64,
                                base64Original: comp.base64,
                                corners: null,
                                currentMode: 'original'
                            };
                            if (preview) preview.src = comp.dataUrl;
                            fileBase64_Truk = comp.base64;
                            fileMime_Truk = 'image/jpeg';
                            let pz = document.getElementById('paste-zone-truk');
                            if (pz) pz.innerHTML = `<span class="material-symbols-outlined" style="font-size:16px; color:#15803d;">check_circle</span> <b>Foto Truk / Muatan siap diunggah</b>`;
                            if (typeof window.ekstrakNopolDariFotoLokalCBL === 'function') {
                                window.ekstrakNopolDariFotoLokalCBL(comp.dataUrl, 'Foto Truk');
                            }
                        };
                        img.src = e.target.result;
                    };
                    reader.readAsDataURL(file);
                }

                // =========================================================================
                // OCR LOKAL PLAT NOMOR (TESSERACT.JS — 0 API, JALAN LANGSUNG DI PERANGKAT)
                // =========================================================================
                const KODE_WILAYAH_NOPOL_ID = new Set([
                    'A','B','D','E','F','G','H','K','L','M','N','P','R','S','T','W','Z',
                    'AA','AB','AD','AE','AG','BA','BB','BD','BE','BG','BH','BK','BL','BM','BN','BP',
                    'DA','DB','DC','DD','DE','DG','DH','DK','DL','DM','DN','DP','DR','DS','DT','DW',
                    'EA','EB','ED','KB','KH','KT','KU','PA','PB'
                ]);

                function ekstrakNopolDariTeksOcrCBL(rawText) {
                    if (!rawText) return '';
                    let clean = String(rawText).toUpperCase().replace(/[^A-Z0-9\s\-:.]/g, ' ');
                    let fixDigits = (s) => s.replace(/[OQ]/g, '0').replace(/[IL]/g, '1').replace(/S/g, '5').replace(/B/g, '8');
                    let fixLetters = (s) => s.replace(/0/g, 'O').replace(/1/g, 'I').replace(/8/g, 'B').replace(/5/g, 'S');

                    let candidates = [];
                    let lines = clean.split(/[\r\n]+/);
                    lines.forEach(line => {
                        let hasKeyword = /\b(NOPOL|NO\s*POL|POLISI|PLAT|TRUK|ARMADA|KENDARAAN|MOBIL)\b/.test(line);
                        let rx = /\b([A-Z018]{1,2})\s*[-]?\s*([0-9OQILSB]{1,4})\s*[-]?\s*([A-Z0185]{1,3})\b/g;
                        let m;
                        while ((m = rx.exec(line)) !== null) {
                            let p1 = fixLetters(m[1]).replace(/[^A-Z]/g, '');
                            let p2 = fixDigits(m[2]).replace(/[^0-9]/g, '');
                            let p3 = fixLetters(m[3]).replace(/[^A-Z]/g, '');
                            if (!KODE_WILAYAH_NOPOL_ID.has(p1)) continue;
                            if (p2.length < 3 || p2.length > 4) continue; // Nopol truk umumnya 4 digit (minimal 3)
                            if (p3.length < 1 || p3.length > 3) continue;
                            // Hindari false positive seperti tanggal/kode barang (misal "B 2026 KG", "T 1000 KG")
                            if (['KG', 'GR', 'ML', 'LT', 'RP', 'NO', 'DO', 'PO', 'SJ', 'PT', 'CV', 'UD'].includes(p3)) continue;
                            if (Number(p2) >= 2020 && Number(p2) <= 2035 && p3.length <= 2 && !hasKeyword) continue;

                            let formatted = `${p1} ${p2} ${p3}`;
                            let score = (hasKeyword ? 50 : 0) + (p2.length === 4 ? 25 : 10) + (p3.length >= 2 ? 15 : 5);
                            if (formatted === 'D 8749 UA' || formatted === 'D 8707 UE' || formatted === 'D 8142 UK') score += 40;
                            candidates.push({ formatted, score });
                        }
                    });

                    if (candidates.length === 0) return '';
                    candidates.sort((a, b) => b.score - a.score);
                    return candidates[0].formatted;
                }

                async function ekstrakNopolDariFotoLokalCBL(dataUrl, sumberLabel = 'Foto') {
                    try {
                        if (typeof Tesseract === 'undefined' || !dataUrl) return;
                        let stVal = document.getElementById('status')?.value || '';
                        let inpNopol = document.getElementById('input_nopol_masuk');
                        if (stVal !== 'Masuk' || !inpNopol) return;
                        // Jangan timpa jika petugas sudah mengisi manual
                        if (inpNopol.value.trim().length >= 4) return;

                        let stEl = document.getElementById('nopol-ocr-status');
                        if (stEl) {
                            stEl.style.display = 'block';
                            stEl.style.color = '#1d4ed8';
                            stEl.innerText = `🔍 Membaca plat nomor dari ${sumberLabel}...`;
                        }

                        // Preprocessing grayscale + boost kontras di canvas offscreen agar OCR lokal lebih tajam
                        let preppedUrl = await new Promise((resolve) => {
                            let im = new Image();
                            im.onload = () => {
                                try {
                                    let maxW = 1000;
                                    let w = im.width, h = im.height;
                                    if (w > maxW) { h = Math.round(h * (maxW / w)); w = maxW; }
                                    let c = document.createElement('canvas');
                                    c.width = Math.max(1, w);
                                    c.height = Math.max(1, h);
                                    let ctx = c.getContext('2d');
                                    ctx.filter = 'grayscale(100%) contrast(155%)';
                                    ctx.drawImage(im, 0, 0, c.width, c.height);
                                    resolve(c.toDataURL('image/jpeg', 0.85));
                                } catch (eC) { resolve(dataUrl); }
                            };
                            im.onerror = () => resolve(dataUrl);
                            im.src = dataUrl;
                        });

                        let res = await Tesseract.recognize(preppedUrl, 'eng');
                        let txt = res?.data?.text || '';
                        let nopolFound = ekstrakNopolDariTeksOcrCBL(txt);

                        // Cek lagi kalau selama proses user sudah ketik manual
                        if (inpNopol.value.trim().length >= 4) {
                            if (stEl) stEl.style.display = 'none';
                            return;
                        }

                        if (nopolFound) {
                            inpNopol.value = nopolFound;
                            if (typeof updateEstimasiOprEkspedisi === 'function') updateEstimasiOprEkspedisi();
                            if (stEl) {
                                stEl.style.display = 'block';
                                stEl.style.color = '#15803d';
                                stEl.innerText = `✨ Terbaca otomatis dari ${sumberLabel}: ${nopolFound} (silakan cek/ubah jika kurang pas)`;
                            }
                        } else {
                            if (stEl) stEl.style.display = 'none';
                        }
                    } catch (eOcrNopol) {
                        let stEl = document.getElementById('nopol-ocr-status');
                        if (stEl) stEl.style.display = 'none';
                    }
                }
                window.ekstrakNopolDariFotoLokalCBL = ekstrakNopolDariFotoLokalCBL;
                function hapusFotoTrukMasuk() {
                    window._scanCacheTruk = null;
                    let cont = document.getElementById('truk_preview_container');
                    if (cont) cont.style.display = 'none';
                    let inp = document.getElementById('input_foto_truk');
                    if (inp) inp.value = "";
                    let pz = document.getElementById('paste-zone-truk');
                    if (pz) pz.innerHTML = `<span class="material-symbols-outlined" style="font-size:16px;">content_paste</span> <b>Paste Foto Truk / Nopol</b>`;
                    fileBase64_Truk = "";
                    fileMime_Truk = "";
                }
                window.hapusFotoTrukMasuk = hapusFotoTrukMasuk;

                async function putarFotoTrukMasuk(degrees = 90) {
                    if (!window._scanCacheTruk || typeof CBLDocScanner === 'undefined') return;
                    let rot = await CBLDocScanner.rotateImage(window._scanCacheTruk.scannedDataUrl, degrees);
                    let comp = await kompresDataUrlAgarRamping(rot.dataUrl);
                    window._scanCacheTruk.scannedDataUrl = comp.dataUrl;
                    window._scanCacheTruk.originalDataUrl = comp.dataUrl;
                    window._scanCacheTruk.base64Scanned = comp.base64;
                    window._scanCacheTruk.base64Original = comp.base64;
                    window._scanCacheTruk.corners = null;
                    let img = document.getElementById('truk_preview');
                    if (img) img.src = comp.dataUrl;
                    fileBase64_Truk = comp.base64;
                }
                window.putarFotoTrukMasuk = putarFotoTrukMasuk;

                function bukaModalCropFotoTruk() {
                    if (typeof CBLDocScanner === 'undefined') return;
                    CBLDocScanner.bukaModalCropManual('TRUK', async function(res) {
                        if (res && res.scannedDataUrl) {
                            let comp = await kompresDataUrlAgarRamping(res.scannedDataUrl);
                            window._scanCacheTruk.scannedDataUrl = comp.dataUrl;
                            window._scanCacheTruk.base64Scanned = comp.base64;
                            window._scanCacheTruk.corners = res.corners;
                            let img = document.getElementById('truk_preview');
                            if (img) img.src = comp.dataUrl;
                            fileBase64_Truk = comp.base64;
                        }
                    }, { skipMagicFilter: true });
                }
                window.bukaModalCropFotoTruk = bukaModalCropFotoTruk;
                function updateKategoriCashflow() {
                    let jenisRadio = document.querySelector('input[name="cf_jenis"]:checked');
                    let jenis = jenisRadio ? jenisRadio.value : 'Masuk';
                    let sel = document.getElementById('cf_perkiraan');
                    if (!sel) return;
                    sel.innerHTML = "";
                    let arr = jenis === 'Masuk' ? KATG_MASUK : KATG_KELUAR;
                    arr.forEach(k => {
                        let opt = document.createElement('option');
                        opt.value = k; opt.innerHTML = k;
                        sel.appendChild(opt);
                    });
                    onKategoriCashflowChange();
                }

                function onKategoriCashflowChange() {
                    let jenisRadio = document.querySelector('input[name="cf_jenis"]:checked');
                    let jenis = jenisRadio ? jenisRadio.value : 'Keluar';
                    let kat = document.getElementById('cf_perkiraan')?.value || '';
                    let isArmada = (jenis === 'Keluar' && typeof KATG_ARMADA_LIST !== 'undefined' && KATG_ARMADA_LIST.includes(kat));

                    let labelRelasi = document.getElementById('cf_label_relasi');
                    let relasiNormal = document.getElementById('cf_relasi_normal');
                    let relasiArmada = document.getElementById('cf_relasi_armada');
                    let colLiter = document.getElementById('cf_col_liter');
                    let inputRelasi = document.getElementById('cf_relasi');
                    let inputDesk = document.getElementById('cf_deskripsi');

                    if (inputDesk) {
                        if (jenis === 'Keluar' && kat === 'OPR Ekspedisi Pakan') {
                            if (!inputDesk.value.trim()) inputDesk.value = '[OPR] ';
                        } else if (inputDesk.value.trim() === '[OPR]') {
                            inputDesk.value = '';
                        }
                    }

                    if (isArmada) {
                        if (labelRelasi) labelRelasi.innerHTML = `<span class="material-symbols-outlined" style="font-size:16px; color:#0f766e; vertical-align:middle;">local_shipping</span> Pilih Armada CBL <span style="color:#dc2626; font-size:11px;">*Wajib</span>:`;
                        if (relasiNormal) relasiNormal.classList.add('hidden');
                        if (relasiArmada) relasiArmada.classList.remove('hidden');

                        if (colLiter) colLiter.style.display = (kat === 'BBM / Solar') ? 'block' : 'none';

                        let curVal = inputRelasi ? inputRelasi.value : '';
                        if (curVal !== 'D 8707 UE' && curVal !== 'D 8142 UK' && curVal !== 'D 8749 UA') {
                            pilihArmadaCF('D 8707 UE');
                        } else {
                            pilihArmadaCF(curVal);
                        }
                    } else {
                        if (labelRelasi) labelRelasi.innerHTML = `Relasi (Dari / Ke)`;
                        if (relasiNormal) relasiNormal.classList.remove('hidden');
                        if (relasiArmada) relasiArmada.classList.add('hidden');
                        if (inputRelasi && (inputRelasi.value === 'D 8707 UE' || inputRelasi.value === 'D 8142 UK' || inputRelasi.value === 'D 8749 UA')) {
                            inputRelasi.value = '';
                        }
                    }
                }

                function pilihArmadaCF(armada) {
                    let inputRelasi = document.getElementById('cf_relasi');
                    if (inputRelasi) inputRelasi.value = armada;

                    document.querySelectorAll('.btn-cf-armada').forEach(btn => {
                        let isSel = (btn.dataset.armada === armada);
                        btn.style.borderColor = isSel ? '#0f766e' : '#cbd5e1';
                        btn.style.background = isSel ? '#f0fdfa' : '#ffffff';
                        btn.style.boxShadow = isSel ? '0 0 0 2px #0f766e' : 'none';
                    });
                }

                window.updateKategoriCashflow = updateKategoriCashflow;
                window.onKategoriCashflowChange = onKategoriCashflowChange;
                window.pilihArmadaCF = pilihArmadaCF;

                function ekstrakNominalDariStruk(imageSrc) {
                    if (typeof window.scanBuktiTransferAI === 'function') {
                        window.scanBuktiTransferAI(imageSrc);
                        return;
                    }
                    ekstrakNominalDariStrukLegacy(imageSrc);
                }

                function ekstrakNominalDariStrukLegacy(imageSrc) {
                    let inputNominal = document.getElementById('cf_nominal');
                    let labelNominal = inputNominal.previousElementSibling;
                    let labelAsli = labelNominal.innerHTML;

                    // Ganti label jadi loading
                    labelNominal.innerHTML = `Nominal Bayar (Rp) <span style="color:#FEA405; font-size:10px; margin-left:5px;"><span class="material-symbols-outlined icon-spin" style="font-size:12px; vertical-align:middle;">sync</span> AI sedang membaca struk...</span>`;

                    Tesseract.recognize(
                        imageSrc,
                        'ind+eng', // Bahasa Indo + Inggris
                        { logger: m => { } } // Biar console log rapi
                    ).then(({ data: { text } }) => {
                        // 1. Coba cari teks yang diawali Rp, IDR, Nominal, atau Jumlah
                        let regexTarget = /(?:rp|idr|jumlah|nominal|transfer|total)[\s\.\:\-]*((?:\d{1,3}[\.\,])+\d{3}|\d{4,})/i;
                        let match = text.match(regexTarget);

                        let angkaDitemukan = 0;

                        if (match && match[1]) {
                            angkaDitemukan = parseInt(match[1].replace(/[^0-9]/g, ''));
                        } else {
                            // 2. Fallback: Cari semua format angka ribuan (titik/koma) dan ambil yang paling GEDE
                            let semuaAngka = text.match(/(?:\d{1,3}[\.\,])+\d{3}/g);
                            if (semuaAngka) {
                                let maxAngka = 0;
                                semuaAngka.forEach(a => {
                                    let num = parseInt(a.replace(/[^0-9]/g, ''));
                                    if (num > maxAngka) maxAngka = num;
                                });
                                angkaDitemukan = maxAngka;
                            }
                        }

                        if (angkaDitemukan > 0) {
                            inputNominal.value = angkaDitemukan;
                            formatRupiah(inputNominal); // Format ribuan
                            labelNominal.innerHTML = `Nominal Bayar (Rp) <span style="color:#8AA624; font-size:10px; margin-left:5px;">✅ Otomatis Terisi!</span>`;
                        } else {
                            labelNominal.innerHTML = `Nominal Bayar (Rp) <span style="color:#c62828; font-size:10px; margin-left:5px;">❌ Angka burem, ketik manual ya!</span>`;
                        }

                        // Kembalikan label ke normal setelah 5 detik
                        setTimeout(() => { labelNominal.innerHTML = labelAsli; }, 5000);

                    }).catch(err => {
                        labelNominal.innerHTML = `Nominal Bayar (Rp) <span style="color:#c62828; font-size:10px; margin-left:5px;">❌ Gagal baca gambar</span>`;
                        setTimeout(() => { labelNominal.innerHTML = labelAsli; }, 3000);
                    });
                }
                window.ekstrakNominalDariStrukLegacy = ekstrakNominalDariStrukLegacy;

                function formatRupiah(input) {
                    let val = input.value.replace(/[^0-9]/g, '');
                    if (val !== "") {
                        input.value = new Intl.NumberFormat('id-ID').format(val);
                    } else {
                        input.value = "";
                    }
                }

                function formatOngkir(input) {
                    let val = input.value;
                    let statusPilihan = document.getElementById('status').value;

                    // JIKA BARANG KELUAR: Wajib Angka (Tolak Huruf)
                    if (statusPilihan === 'Keluar') {
                        if (/[^0-9.,]/.test(val)) {
                            alert("⚠️ Peringatan: Untuk Barang Keluar, kolom Ongkir hanya boleh diisi dengan format Angka!");
                        }

                        let numStr = val.replace(/[^0-9]/g, '');
                        if (numStr !== "") {
                            input.value = new Intl.NumberFormat('id-ID').format(numStr);
                        } else {
                            input.value = "";
                        }
                    }
                    // JIKA BARANG MASUK: Bebas Huruf (Untuk Supplier)
                    else {
                        if (/^[0-9.,]+$/.test(val)) {
                            let numStr = val.replace(/[^0-9]/g, '');
                            if (numStr !== "") {
                                input.value = new Intl.NumberFormat('id-ID').format(numStr);
                            }
                        }
                        // Jika ada hurufnya, sistem membiarkannya sebagai teks (Supplier)
                    }
                }

                function previewBukti(input) {
                    let file = input.files[0];
                    if (file) {
                        prosesFileGambarCF(file);
                    } else {
                        hapusBukti();
                    }
                }

                window._scanCacheCF = null;
                function toggleScanCF() {
                    if (!window._scanCacheCF) return;
                    let btn = document.getElementById('btn-toggle-scan-cf');
                    let text = document.getElementById('cf_scan_status_text');
                    let img = document.getElementById('cf_preview');
                    if (window._scanCacheCF.currentMode === 'scan') {
                        window._scanCacheCF.currentMode = 'original';
                        if (img) img.src = window._scanCacheCF.originalDataUrl;
                        fileBase64_Global = window._scanCacheCF.base64Original;
                        if (text) text.innerText = 'Foto Asli Kamera';
                        if (btn) btn.innerText = 'Pakai Scan';
                    } else {
                        window._scanCacheCF.currentMode = 'scan';
                        if (img) img.src = window._scanCacheCF.scannedDataUrl;
                        fileBase64_Global = window._scanCacheCF.base64Scanned;
                        if (text) text.innerText = '✨ Auto-Scan Aktif (Dokumen Rapi)';
                        if (btn) btn.innerText = 'Lihat Asli';
                    }
                }
                window.toggleScanCF = toggleScanCF;

                function prosesFileGambarCF(file) {
                    let reader = new FileReader();
                    reader.onload = function (e) {
                        let container = document.getElementById('cf_preview_container');
                        if (container) container.style.display = 'block';
                        let preview = document.getElementById('cf_preview');
                        if (preview) preview.src = e.target.result;

                        let img = new Image();
                        img.onload = async function () {
                            let canvas = document.createElement('canvas');
                            const MAX_WIDTH = 1100;
                            let w = img.width;
                            let h = img.height;
                            if (w > MAX_WIDTH) { h *= MAX_WIDTH / w; w = MAX_WIDTH; }
                            canvas.width = Math.max(1, Math.round(w));
                            canvas.height = Math.max(1, Math.round(h));
                            let ctx = canvas.getContext('2d');
                            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
                            let rawUrl = canvas.toDataURL('image/jpeg', 0.78);
                            let comp = await kompresDataUrlAgarRamping(rawUrl);

                            window._scanCacheCF = {
                                scannedDataUrl: comp.dataUrl,
                                originalDataUrl: comp.dataUrl,
                                base64Scanned: comp.base64,
                                base64Original: comp.base64,
                                corners: null,
                                currentMode: 'original'
                            };
                            if (preview) preview.src = comp.dataUrl;
                            fileBase64_Global = comp.base64;
                            fileMime_Global = 'image/jpeg';
                            let pz = document.getElementById('paste-zone');
                            if (pz) pz.innerHTML = `<span class="material-symbols-outlined" style="font-size:17px; color:#15803d;">check_circle</span> <b>Foto bukti siap diunggah</b>`;

                            // 🔥 TRIGGER AI PEMBACA NOMINAL DENGAN GAMBAR ASLI TERKOMPRES 🔥
                            if (comp.dataUrl && typeof ekstrakNominalDariStruk === 'function') {
                                ekstrakNominalDariStruk(comp.dataUrl);
                            }
                        };
                        img.src = e.target.result;
                    };
                    reader.readAsDataURL(file);
                }

                function hapusBukti() {
                    window._scanCacheCF = null;
                    if (typeof window.resetAiPanelCF === 'function') window.resetAiPanelCF();
                    document.getElementById('cf_preview_container').style.display = 'none';
                    document.getElementById('cf_bukti').value = "";
                    document.getElementById('paste-zone').innerHTML = `<span class="material-symbols-outlined" style="font-size:18px;">content_paste</span> <b>Paste Gambar dari WA</b>`;
                    fileBase64_Global = "";
                    fileMime_Global = "";
                }

