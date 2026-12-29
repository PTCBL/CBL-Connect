// ====================================================================
// WEB PUSH NOTIFICATION CLIENT (CBL CONNECT PWA)
// ====================================================================

const CBL_VAPID_PUBLIC_KEY = 'BNAjowCLYaYtMCIYWncJBYQ_CGwIlWvRENpBc-7vEcZJ23nL_cpaGgmyWgT3I0qnYsv2xeAB3Uv_1uvUUc_deBo';

function urlBase64ToUint8ArrayCBL(base64String) {
    let padding = '='.repeat((4 - (base64String.length % 4)) % 4);
    let base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
    let rawData = window.atob(base64);
    let outputArray = new Uint8Array(rawData.length);
    for (let i = 0; i < rawData.length; ++i) {
        outputArray[i] = rawData.charCodeAt(i);
    }
    return outputArray;
}

function isWebPushSupportedCBL() {
    return ('serviceWorker' in navigator) && ('PushManager' in window) && ('Notification' in window);
}
window.isWebPushSupportedCBL = isWebPushSupportedCBL;

function getKonsumenPushRoleTagCBL(namaRelasi) {
    let clean = String(namaRelasi || '').split('-')[0].trim().toLowerCase().replace(/\s+/g, ' ');
    return clean ? `konsumen:${clean}` : '';
}
window.getKonsumenPushRoleTagCBL = getKonsumenPushRoleTagCBL;

async function simpanPushSubscriptionKeSupabase(subscription, overrideOpts = null) {
    if (!subscription || !navigator.onLine) return false;
    let jsonSub = subscription.toJSON ? subscription.toJSON() : null;
    if (!jsonSub || !jsonSub.endpoint || !jsonSub.keys?.p256dh || !jsonSub.keys?.auth) return false;

    let uid = window.activeUserId || null;
    let uname = (typeof activeUser !== 'undefined' && activeUser) ? activeUser : 'User';
    let urole = (typeof currentRole !== 'undefined' && currentRole) ? currentRole : 'kru';

    if (overrideOpts && overrideOpts.role) {
        uid = null;
        uname = overrideOpts.nama || uname;
        urole = overrideOpts.role;
    } else if (window.isCustomerPortal && window.namaCustomerPortal) {
        let namaClean = String(window.namaCustomerPortal).split('-')[0].trim();
        uid = null;
        uname = `${namaClean} (Peternak)`;
        urole = getKonsumenPushRoleTagCBL(namaClean) || 'konsumen';
    }

    let payload = {
        user_id: uid ? Number(uid) : null,
        user_nama: uname,
        user_role: urole,
        endpoint: jsonSub.endpoint,
        p256dh: jsonSub.keys.p256dh,
        auth: jsonSub.keys.auth,
        user_agent: String(navigator.userAgent || '').slice(0, 200),
        updated_at: new Date().toISOString()
    };

    try {
        let res = await fetch(`${SUPA_URL}/rest/v1/push_subscriptions?on_conflict=endpoint`, {
            method: 'POST',
            headers: {
                'apikey': SUPA_ANON_KEY,
                'Authorization': `Bearer ${SUPA_ANON_KEY}`,
                'Content-Type': 'application/json',
                'Prefer': 'resolution=merge-duplicates,return=minimal'
            },
            body: JSON.stringify(payload)
        });
        return res.ok;
    } catch (e) {
        console.warn("Gagal simpan push subscription:", e);
        return false;
    }
}

async function updateTombolNotifPushUI() {
    let btns = [
        document.getElementById('btn-push-notif-driver'),
        document.getElementById('btn-push-notif-top')
    ].filter(Boolean);

    if (btns.length === 0) return;

    if (!isWebPushSupportedCBL()) {
        btns.forEach(b => b.classList.add('hidden'));
        return;
    }

    let perm = Notification.permission;
    let isSubscribed = false;
    if (perm === 'granted') {
        try {
            let reg = await navigator.serviceWorker.ready;
            let sub = await reg.pushManager.getSubscription();
            isSubscribed = !!sub;
        } catch (e) { }
    }

    btns.forEach(btn => {
        btn.classList.remove('hidden');
        if (perm === 'granted' && isSubscribed) {
            btn.dataset.pushActive = '1';
            btn.style.background = '#dcfce7';
            btn.style.color = '#15803d';
            btn.style.borderColor = '#86efac';
            btn.title = 'Notifikasi HP Aktif';
            btn.innerHTML = `<span class="material-symbols-outlined" style="font-size:16px;">notifications_active</span>`;
        } else if (perm === 'denied') {
            btn.dataset.pushActive = '0';
            btn.style.background = '#fee2e2';
            btn.style.color = '#b91c1c';
            btn.style.borderColor = '#fecaca';
            btn.title = 'Notifikasi diblokir di pengaturan browser HP';
            btn.innerHTML = `<span class="material-symbols-outlined" style="font-size:16px;">notifications_off</span>`;
        } else {
            btn.dataset.pushActive = '0';
            btn.style.background = '#fef3c7';
            btn.style.color = '#b45309';
            btn.style.borderColor = '#fcd34d';
            btn.title = 'Notifikasi belum aktif — klik untuk aktifkan';
            btn.innerHTML = `<span class="material-symbols-outlined" style="font-size:16px;">notifications_off</span>`;
        }
    });
}
window.updateTombolNotifPushUI = updateTombolNotifPushUI;

async function syncPushSubscriptionJikaSudahIzin() {
    if (!isWebPushSupportedCBL() || !navigator.onLine) return;
    if (Notification.permission === 'granted') {
        try {
            let reg = await navigator.serviceWorker.ready;
            let sub = await reg.pushManager.getSubscription();
            if (!sub) {
                sub = await reg.pushManager.subscribe({
                    userVisibleOnly: true,
                    applicationServerKey: urlBase64ToUint8ArrayCBL(CBL_VAPID_PUBLIC_KEY)
                });
            }
            if (sub) await simpanPushSubscriptionKeSupabase(sub);
        } catch (e) {
            console.warn("Silent push sync gagal:", e);
        }
    }
    await updateTombolNotifPushUI();
    cekTampilkanPromptNotifPush();
}
window.syncPushSubscriptionJikaSudahIzin = syncPushSubscriptionJikaSudahIzin;

function cekTampilkanPromptNotifPush() {
    if (!isWebPushSupportedCBL() || !navigator.onLine) return;
    if (!window.isSecureContext && location.hostname !== 'localhost') return;
    if (Notification.permission !== 'default') return;

    // Jangan spam dalam hari yang sama jika user klik "Nanti Saja"
    let todayStr = new Date().toISOString().split('T')[0];
    if (localStorage.getItem('cbl_push_prompt_dismissed_date') === todayStr) return;
    if (document.getElementById('modal-prompt-notif-push-cbl')) return;

    setTimeout(() => {
        if (Notification.permission !== 'default') return;
        if (document.getElementById('modal-prompt-notif-push-cbl')) return;
        let roleLow = String((typeof currentRole !== 'undefined' ? currentRole : '') || '').toLowerCase();
        let isAdm = (roleLow === 'admin');
        let descTxt = isAdm
            ? 'Aktifkan notifikasi agar HP langsung menerima info monitoring order keluar, armada berangkat/selesai, dan pengajuan pencairan meskipun aplikasi sedang ditutup.'
            : 'Aktifkan notifikasi agar HP langsung berbunyi saat ada orderan pengiriman baru lengkap dengan estimasi insentifnya, meskipun aplikasi sedang ditutup.';

        let wrap = document.createElement('div');
        wrap.id = 'modal-prompt-notif-push-cbl';
        wrap.style.cssText = 'position:fixed; inset:0; background:rgba(15,23,42,0.68); backdrop-filter:blur(2px); z-index:10090; display:flex; align-items:center; justify-content:center; padding:16px; box-sizing:border-box;';
        wrap.innerHTML = `
            <div style="background:#ffffff; border-radius:16px; width:100%; max-width:360px; padding:20px 18px; box-shadow:0 20px 40px rgba(0,0,0,0.28); text-align:center;">
                <div style="width:52px; height:52px; border-radius:14px; background:#eff6ff; color:#1d4ed8; display:inline-flex; align-items:center; justify-content:center; margin-bottom:10px;">
                    <span class="material-symbols-outlined" style="font-size:28px;">notifications_active</span>
                </div>
                <div style="font-size:15px; font-weight:800; color:#0f172a; margin-bottom:6px;">Aktifkan Notifikasi HP</div>
                <div style="font-size:12px; color:#475569; line-height:1.5; margin-bottom:16px;">${descTxt}</div>
                <div style="display:flex; flex-direction:column; gap:8px;">
                    <button type="button" onclick="terimaPromptNotifPushCBL()"
                        style="width:100%; padding:11px 14px; border-radius:10px; border:none; background:#15803d; color:#ffffff; font-size:13px; font-weight:800; cursor:pointer; display:inline-flex; align-items:center; justify-content:center; gap:6px;">
                        <span class="material-symbols-outlined" style="font-size:17px;">check_circle</span> Aktifkan Sekarang
                    </button>
                    <button type="button" onclick="tundaPromptNotifPushCBL()"
                        style="width:100%; padding:9px 14px; border-radius:10px; border:1px solid #e2e8f0; background:#f8fafc; color:#64748b; font-size:12px; font-weight:700; cursor:pointer;">
                        Nanti Saja
                    </button>
                </div>
            </div>
        `;
        document.body.appendChild(wrap);
    }, 1800);
}

async function terimaPromptNotifPushCBL() {
    let el = document.getElementById('modal-prompt-notif-push-cbl');
    if (el) el.remove();
    await aktifkanNotifikasiPushCBL();
}
window.terimaPromptNotifPushCBL = terimaPromptNotifPushCBL;

function tundaPromptNotifPushCBL() {
    let todayStr = new Date().toISOString().split('T')[0];
    localStorage.setItem('cbl_push_prompt_dismissed_date', todayStr);
    let el = document.getElementById('modal-prompt-notif-push-cbl');
    if (el) el.remove();
}
window.tundaPromptNotifPushCBL = tundaPromptNotifPushCBL;

async function aktifkanNotifikasiPushCBL() {
    if (!isWebPushSupportedCBL()) {
        return alert("Browser ini belum mendukung Web Push Notification. Gunakan Google Chrome (Android) atau tambahkan ke Layar Utama (iPhone iOS 16.4+).");
    }
    if (!window.isSecureContext && location.hostname !== 'localhost') {
        return alert("Notifikasi hanya bisa diaktifkan melalui link HTTPS (bukan IP lokal).");
    }
    if (Notification.permission === 'denied') {
        return alert("Izin notifikasi sedang diblokir di browser ini.\n\nCara mengaktifkan:\n1. Ketuk ikon gembok / pengaturan di samping alamat web Chrome\n2. Pilih Izin / Permissions -> Notifikasi -> Izinkan\n3. Muat ulang halaman.");
    }

    try {
        let perm = await Notification.requestPermission();
        if (perm !== 'granted') {
            await updateTombolNotifPushUI();
            return alert("Izin notifikasi belum diberikan. Tanpa izin ini, notif orderan tidak bisa muncul di HP.");
        }

        let reg = await navigator.serviceWorker.ready;
        let sub = await reg.pushManager.getSubscription();
        if (!sub) {
            sub = await reg.pushManager.subscribe({
                userVisibleOnly: true,
                applicationServerKey: urlBase64ToUint8ArrayCBL(CBL_VAPID_PUBLIC_KEY)
            });
        }

        let saved = await simpanPushSubscriptionKeSupabase(sub);
        await updateTombolNotifPushUI();
        if (saved) {
            alert("Notifikasi HP berhasil diaktifkan! Pengingat orderan & monitoring akan langsung masuk ke layar HP meski aplikasi sedang ditutup.");
        } else {
            alert("Izin notifikasi aktif di HP, namun gagal menyimpan ke server (cek tabel push_subscriptions di Supabase).");
        }
    } catch (e) {
        console.error("Gagal aktifkan Web Push:", e);
        alert("Gagal mengaktifkan notifikasi: " + e.message);
    }
}
window.aktifkanNotifikasiPushCBL = aktifkanNotifikasiPushCBL;

async function kirimPushNotifCBL(opts) {
    if (!opts || !navigator.onLine) return;
    try {
        await fetch(`${SUPA_URL}/functions/v1/send-push`, {
            method: 'POST',
            headers: {
                'apikey': SUPA_ANON_KEY,
                'Authorization': `Bearer ${SUPA_ANON_KEY}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                targetUserIds: Array.isArray(opts.targetUserIds) ? opts.targetUserIds : [],
                targetRoles: Array.isArray(opts.targetRoles) ? opts.targetRoles : [],
                excludeUserId: opts.excludeUserId || null,
                title: opts.title || 'CBL Connect',
                body: opts.body || '',
                tag: opts.tag || 'cbl-notif',
                url: opts.url || './'
            })
        });
    } catch (e) {
        console.warn("Push notif tidak terkirim (non-fatal):", e);
    }
}
window.kirimPushNotifCBL = kirimPushNotifCBL;

async function aktifkanNotifikasiPeternakCBL(namaPeternak) {
    let namaClean = String(namaPeternak || window.namaCustomerPortal || '').split('-')[0].trim();
    if (!namaClean) return;
    if (!isWebPushSupportedCBL()) {
        return alert("Browser ini belum mendukung notifikasi HP. Gunakan Chrome (Android) atau tambahkan Portal ini ke Layar Utama (iPhone iOS 16.4+).");
    }
    if (!window.isSecureContext && location.hostname !== 'localhost') {
        return alert("Notifikasi hanya bisa diaktifkan melalui link HTTPS resmi.");
    }
    if (Notification.permission === 'denied') {
        return alert("Izin notifikasi sedang diblokir di browser HP Anda. Buka pengaturan situs Chrome lalu izinkan Notifikasi.");
    }
    try {
        let perm = await Notification.requestPermission();
        if (perm !== 'granted') return alert("Izin notifikasi belum diaktifkan.");
        let reg = await navigator.serviceWorker.ready;
        let sub = await reg.pushManager.getSubscription();
        if (!sub) {
            sub = await reg.pushManager.subscribe({
                userVisibleOnly: true,
                applicationServerKey: urlBase64ToUint8ArrayCBL(CBL_VAPID_PUBLIC_KEY)
            });
        }
        let roleTag = getKonsumenPushRoleTagCBL(namaClean);
        let ok = await simpanPushSubscriptionKeSupabase(sub, { nama: `${namaClean} (Peternak)`, role: roleTag });
        if (typeof window.updatePortalNotifBtnUI === 'function') window.updatePortalNotifBtnUI();
        if (ok) {
            alert("✅ Notifikasi Portal Member aktif!\n\nAnda akan langsung mendapat info saat pakan sedang dikirim (OTW) dan saat pembayaran Anda sudah tercatat.");
        } else {
            alert("Izin aktif di HP, namun gagal mendaftarkan ke server. Coba lagi saat koneksi stabil.");
        }
    } catch (err) {
        alert("Gagal mengaktifkan notifikasi: " + err.message);
    }
}
window.aktifkanNotifikasiPeternakCBL = aktifkanNotifikasiPeternakCBL;

async function kirimPushNotifKePeternakCBL(namaPeternak, opts = {}) {
    let namaClean = String(namaPeternak || '').split('-')[0].trim();
    if (!namaClean || !navigator.onLine) return;
    let roleTag = getKonsumenPushRoleTagCBL(namaClean);
    if (!roleTag) return;
    let portalUrl = `./?token=${btoa(encodeURIComponent(namaClean))}`;
    await kirimPushNotifCBL({
        targetRoles: [roleTag],
        title: opts.title || 'Info PT Cita Benggala Lestari',
        body: opts.body || '',
        tag: opts.tag || `konsumen-${Date.now()}`,
        url: opts.url || portalUrl
    });
}
window.kirimPushNotifKePeternakCBL = kirimPushNotifKePeternakCBL;
