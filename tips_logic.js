// ====================================================================
// PANDUAN INTERAKTIF (SPOTLIGHT TOUR) & MENU TIPS BERBASIS TUPOKSI
// ====================================================================

const CBL_WHATS_NEW_VERSION = 'v149_tour_tips_intro';

function getTipsRoleProfileCBL() {
    let roleLow = String((typeof currentRole !== 'undefined' ? currentRole : '') || '').trim().toLowerCase();
    let userLow = String((typeof activeUser !== 'undefined' ? activeUser : '') || '').trim().toLowerCase();

    if (roleLow === 'admin') return 'admin';
    if (roleLow.includes('sopir') || roleLow.includes('supir') || roleLow.includes('driver')) return 'sopir';
    if (roleLow.includes('kernek') || roleLow.includes('kernet') || roleLow.includes('kandang')) return 'kru_non_sopir';
    if (roleLow.includes('petugas pm') || (userLow.includes('agus') && !roleLow.includes('truk'))) return 'petugas_pm';
    if (roleLow.includes('petugas spn') || userLow.includes('zulfi')) return 'petugas_spn';
    return 'petugas_umum';
}

function getTipsDataByProfile(profile) {
    if (profile === 'sopir') {
        return {
            labelRole: 'Sopir Lapangan',
            whatsNewTitle: 'Ada Fitur Baru untuk Sopir!',
            whatsNewItems: [
                { icon: 'help', title: 'Tombol Panduan & Tips (?) di Kanan Atas', desc: 'Bingung cara pakai fitur? Ketuk ikon (?) di kanan atas kapan saja untuk membaca panduan singkat atau mengulang Tur Interaktif.' },
                { icon: 'history', title: 'Tab Riwayat & Transparansi', desc: 'Sekarang bisa cek semua orderan & pembagian kru selama 7 hari / bulan ini, lengkap dengan kolom pencarian.' },
                { icon: 'gavel', title: 'Ajukan & Setujui Sanggahan (Maks. 7 Hari)', desc: 'Merasa ikut muat/antar tapi lupa dicatat, atau nama salah masuk? Ajukan sanggahan! Kamu juga bisa bantu setujui sanggahan teman di orderanmu.' },
                { icon: 'notifications_active', title: 'Notifikasi Orderan di HP', desc: 'Aktifkan ikon lonceng di atas biar HP langsung bunyi saat ada orderan baru lengkap dengan estimasi insentifnya.' }
            ],
            tipsCards: [
                {
                    icon: 'local_shipping',
                    title: 'Konfirmasi Berangkat & Selesai (+ Kunci GPS)',
                    steps: [
                        'Saat mau berangkat dari gudang, klik <b>Mulai Antar</b> pada orderan yang tampil di tab <b>Order Kirim</b>.',
                        'Begitu tiba di kandang konsumen, pastikan GPS HP menyala lalu klik <b>Selesai &amp; Claim</b>.',
                        '<b>Penting:</b> Jika orderan tidak dikonfirmasi selesai, insentif tidak akan masuk ke dompet tabungan.'
                    ]
                },
                {
                    icon: 'history',
                    title: 'Cek Riwayat, Cari Orderan & Sanggahan',
                    steps: [
                        'Buka tab <b>Riwayat</b> di bagian bawah untuk melihat semua orderan &amp; siapa saja kru yang tercatat.',
                        'Gunakan kotak <b>Cari</b> untuk mencari nama konsumen, jenis pakan, atau nama teman.',
                        'Jika kamu ikut tapi belum masuk daftar (atau salah tercatat), klik <b>Ajukan Sanggahan</b> (berlaku maks. 7 hari).',
                        'Jika teman mengajukan sanggahan pada orderan tempat namamu tercatat, kamu bisa langsung klik <b>Setujui</b> atau <b>Tolak</b>.'
                    ],
                    actionLabel: 'Buka Tab Riwayat',
                    actionFn: "tutupModalTipsCBL(); if(typeof switchDriverPortalTab==='function') switchDriverPortalTab('riwayat');"
                },
                {
                    icon: 'groups',
                    title: 'Beda "Ikut Antar" vs "Muat Saja"',
                    steps: [
                        '<b>Insentif (Rp) &amp; Tonase Muat</b> tetap dibagi rata untuk semua kru yang terlibat.',
                        'Bedanya hanya di hitungan <b>Rit</b>: kru yang ikut mengantar dapat Rit, sedangkan yang cuma bantu muat di gudang tidak dihitung Rit.',
                        'Ketuk label <b>Ikut Antar / Muat Saja</b> di samping nama jika ada pengecualian.'
                    ]
                },
                {
                    icon: 'notifications_active',
                    title: 'Aktifkan Notifikasi HP',
                    steps: [
                        'Ketuk ikon <b>Lonceng</b> di kanan atas lalu pilih <b>Izinkan</b>.',
                        'HP akan berbunyi saat ada orderan baru (lengkap dengan estimasi insentif) meski aplikasi sedang ditutup.'
                    ],
                    actionLabel: 'Aktifkan Notif Sekarang',
                    actionFn: "tutupModalTipsCBL(); if(typeof aktifkanNotifikasiPushCBL==='function') aktifkanNotifikasiPushCBL();"
                },
                {
                    icon: 'account_balance_wallet',
                    title: 'Dompet Saya & Pencairan Tabungan',
                    steps: [
                        'Buka tab <b>Dompet Saya</b> untuk melihat saldo tabungan insentif yang sudah terkumpul.',
                        'Pengajuan pencairan mandiri di HP berlaku maksimal <b>1x dalam sebulan</b>. Sisa saldo di luar pencairan tetap aman dan lanjut ke bulan berikutnya.',
                        'Catatan <b>Bongkar Masuk</b> tampil sebagai informasi saja karena upahnya cair tunai harian.'
                    ]
                },
                {
                    icon: 'directions_car',
                    title: 'Catat Bensin, Tambal Ban & Servis (Log Armada)',
                    steps: [
                        'Pastikan mobil yang kamu pakai hari ini sudah sesuai di pilihan <b>Armada Bertugas</b>.',
                        'Buka tab <b>Log Armada</b> (atau tombol Laporan Bensin) untuk mencatat isi bensin, tambal ban, atau servis beserta foto struknya.'
                    ]
                }
            ],
            tourSteps: [
                {
                    selector: '#btn-tips-panduan-driver',
                    title: 'Tombol Panduan & Tips (?)',
                    desc: 'Kenalkan! Kapan saja kamu lupa cara pakai fitur atau mau mengulang tur ini, cukup ketuk ikon tanda tanya (?) di kanan atas ini.',
                    beforeShow: () => { if (typeof switchDriverPortalTab === 'function') switchDriverPortalTab('order'); }
                },
                {
                    selector: '#btn-push-notif-driver',
                    title: 'Aktifkan Lonceng Notifikasi',
                    desc: 'Ketuk ikon lonceng ini → pilih "Izinkan". Nantinya HP langsung bunyi tiap ada orderan baru lengkap dengan estimasi insentifnya, meski aplikasi sedang ditutup.',
                    beforeShow: () => { if (typeof switchDriverPortalTab === 'function') switchDriverPortalTab('order'); }
                },
                {
                    selector: '#driver-portal-armada-select',
                    title: '2. Pilih Armada Bertugas Hari Ini',
                    desc: 'Pastikan mobil yang kamu bawa hari ini sudah sesuai di sini (Carry / Grand Max / Truk). Kalau ganti mobil atau backup teman, tinggal ubah di dropdown ini.',
                    beforeShow: () => { if (typeof switchDriverPortalTab === 'function') switchDriverPortalTab('order'); }
                },
                {
                    selector: '#driver-order-cards-list',
                    title: '3. Cara Jalankan Orderan (Berangkat → Selesai)',
                    desc: 'Orderan dari gudang masuk ke sini. Langkahnya: (1) Cek nama kru lalu klik "Mulai Antar" pas berangkat, (2) Pas sudah tiba di kandang konsumen, nyalakan GPS lalu klik "Selesai & Claim". Ingat: jika tidak diklik selesai, insentif tidak masuk dompet!',
                    beforeShow: () => { if (typeof switchDriverPortalTab === 'function') switchDriverPortalTab('order'); }
                },
                {
                    selector: '#input-search-riwayat-kru',
                    title: '4. Tab Riwayat & Kolom Pencarian (Baru!)',
                    desc: 'Di sini kamu bisa melihat semua orderan & pembagian kru biar transparan. Ketik nama konsumen, jenis pakan, atau nama teman di kotak Cari ini untuk menemukan orderan dengan cepat.',
                    beforeShow: () => { if (typeof switchDriverPortalTab === 'function') switchDriverPortalTab('riwayat'); },
                    delayMs: 550
                },
                {
                    selector: '.btn-sanggah-riwayat-kru',
                    title: '5. Cara Ajukan Sanggahan (Maks. 7 Hari)',
                    desc: 'Merasa ikut muat/antar tapi belum masuk daftar, atau namamu salah dimasukkan? Klik tombol "Ajukan Sanggahan" ini lalu pilih alasannya (Minta Masuk / Minta Keluar / Ubah Antar↔Muat). Nanti Admin atau teman kru yang tercatat bisa langsung klik Setujui!',
                    beforeShow: () => { if (typeof switchDriverPortalTab === 'function') switchDriverPortalTab('riwayat'); },
                    delayMs: 450
                },
                {
                    selector: '#nav-driver-armada',
                    title: '6. Tab Log Armada (Bensin, Ban & Servis)',
                    desc: 'Khusus sopir: gunakan tab ini untuk mencatat isi bensin, tambal ban, atau servis mobil lengkap dengan foto struknya.',
                    beforeShow: () => { if (typeof switchDriverPortalTab === 'function') switchDriverPortalTab('armada'); }
                },
                {
                    selector: '#dompet-total-upah',
                    title: '7. Tab Dompet Saya & Pencairan',
                    desc: 'Saldo tabungan insentifmu tampil di sini. Untuk cairkan, klik tombol "Ajukan Pencairan" (maks. 1x per bulan). Tenang, sisa saldo di luar pencairan tetap aman untuk bulan depan!',
                    beforeShow: () => { if (typeof switchDriverPortalTab === 'function') switchDriverPortalTab('dompet'); },
                    delayMs: 450
                }
            ]
        };
    }

    if (profile === 'kru_non_sopir') {
        return {
            labelRole: 'Kru Lapangan (Kernek / Kandang)',
            whatsNewTitle: 'Ada Fitur Baru untuk Kru!',
            whatsNewItems: [
                { icon: 'help', title: 'Tombol Panduan & Tips (?) di Kanan Atas', desc: 'Bingung cara pakai fitur? Ketuk ikon (?) di kanan atas kapan saja untuk membaca panduan singkat atau mengulang Tur Interaktif.' },
                { icon: 'history', title: 'Tab Riwayat & Transparansi', desc: 'Sekarang bisa cek semua orderan & siapa saja kru yang tercatat, lengkap dengan fitur pencarian.' },
                { icon: 'gavel', title: 'Ajukan & Setujui Sanggahan (Maks. 7 Hari)', desc: 'Ikut bantu muat/antar tapi belum masuk daftar? Atau nama keliru masuk? Langsung ajukan sanggahan di Tab Riwayat!' },
                { icon: 'notifications_active', title: 'Notifikasi Orderan di HP', desc: 'Aktifkan lonceng di kanan atas supaya HP langsung bunyi saat namamu dipilih di orderan baru + kelihatan estimasi insentifnya.' }
            ],
            tipsCards: [
                {
                    icon: 'local_shipping',
                    title: 'Cek Orderan & Bantu Muat',
                    steps: [
                        'Buka tab <b>Order Kirim</b> untuk melihat orderan yang sedang antre atau sedang berjalan.',
                        'Jika ikut membantu muat pakan <b>Ambil Mandiri</b> (dan belum dicatat Pak Agus), kamu bisa pilih nama kru yang terlibat lalu klik konfirmasi.'
                    ]
                },
                {
                    icon: 'history',
                    title: 'Cek Riwayat & Ajukan Sanggahan',
                    steps: [
                        'Buka tab <b>Riwayat</b> di bawah untuk melihat transparansi pembagian kru semua orderan.',
                        'Kalau kamu ikut membantu tapi belum tercatat, atau salah tercatat, ketuk <b>Ajukan Sanggahan</b> (berlaku maks. 7 hari).',
                        'Sanggahan bisa disetujui oleh <b>Admin Pusat</b> atau <b>teman kru/sopir yang tercatat</b> pada orderan tersebut.'
                    ],
                    actionLabel: 'Buka Tab Riwayat',
                    actionFn: "tutupModalTipsCBL(); if(typeof switchDriverPortalTab==='function') switchDriverPortalTab('riwayat');"
                },
                {
                    icon: 'groups',
                    title: 'Beda "Ikut Antar" vs "Muat Saja"',
                    steps: [
                        'Tenang: <b>Insentif (Rp) &amp; Tonase Muat</b> tetap dibagi rata sama besar.',
                        'Jika kamu ikut berangkat menemani sopir, pastikan label di samping namamu adalah <b>Ikut Antar</b> supaya Rit ikut tercatat.'
                    ]
                },
                {
                    icon: 'notifications_active',
                    title: 'Aktifkan Notifikasi HP',
                    steps: [
                        'Ketuk ikon <b>Lonceng</b> di kanan atas lalu pilih <b>Izinkan</b> agar HP bunyi tiap ada orderan baru atau hasil sanggahan.'
                    ],
                    actionLabel: 'Aktifkan Notif Sekarang',
                    actionFn: "tutupModalTipsCBL(); if(typeof aktifkanNotifikasiPushCBL==='function') aktifkanNotifikasiPushCBL();"
                },
                {
                    icon: 'account_balance_wallet',
                    title: 'Cek Dompet & Pengajuan Pencairan',
                    steps: [
                        'Buka tab <b>Dompet Saya</b> untuk cek saldo tabungan insentif yang sudah masuk.',
                        'Pengajuan pencairan mandiri di HP maksimal <b>1x dalam 1 bulan</b>. Sisa saldo tetap aman untuk bulan berikutnya.'
                    ]
                }
            ],
            tourSteps: [
                {
                    selector: '#btn-tips-panduan-driver',
                    title: 'Tombol Panduan & Tips (?)',
                    desc: 'Kenalkan! Kapan saja kamu lupa cara pakai fitur atau mau mengulang tur ini, cukup ketuk ikon tanda tanya (?) di kanan atas ini.',
                    beforeShow: () => { if (typeof switchDriverPortalTab === 'function') switchDriverPortalTab('order'); }
                },
                {
                    selector: '#btn-push-notif-driver',
                    title: 'Aktifkan Lonceng Notifikasi',
                    desc: 'Ketuk ikon lonceng ini → pilih "Izinkan". HP langsung bunyi tiap namamu masuk ke orderan baru lengkap dengan estimasi insentifnya!',
                    beforeShow: () => { if (typeof switchDriverPortalTab === 'function') switchDriverPortalTab('order'); }
                },
                {
                    selector: '#driver-order-cards-list',
                    title: '2. Tab Order Kirim & Bantu Muat',
                    desc: 'Orderan aktif dan antrean muat tampil di sini. Kamu bisa memantau orderan yang sedang jalan atau konfirmasi jika ikut membantu muat.',
                    beforeShow: () => { if (typeof switchDriverPortalTab === 'function') switchDriverPortalTab('order'); }
                },
                {
                    selector: '#input-search-riwayat-kru',
                    title: '3. Tab Riwayat & Kolom Cari (Baru!)',
                    desc: 'Cek daftar kru & jatah insentif semua orderan di sini! Ketik nama konsumen, jenis pakan, atau nama teman di kolom Cari ini.',
                    beforeShow: () => { if (typeof switchDriverPortalTab === 'function') switchDriverPortalTab('riwayat'); },
                    delayMs: 550
                },
                {
                    selector: '.btn-sanggah-riwayat-kru',
                    title: '4. Cara Ajukan Sanggahan (Maks. 7 Hari)',
                    desc: 'Merasa ikut bantu muat/antar tapi belum tercatat, atau salah masuk nama? Klik tombol "Ajukan Sanggahan" ini lalu pilih alasannya (Minta Masuk / Minta Keluar / Ubah Antar↔Muat). Aman dicoba, tidak menghapus data!',
                    beforeShow: () => { if (typeof switchDriverPortalTab === 'function') switchDriverPortalTab('riwayat'); },
                    delayMs: 450
                },
                {
                    selector: '#dompet-total-upah',
                    title: '5. Tab Dompet Saya & Pencairan',
                    desc: 'Lihat total tabungan insentifmu di sini dan klik "Ajukan Pencairan" jika mau menarik (maks. 1x per bulan). Sisa saldo tetap aman untuk bulan berikutnya!',
                    beforeShow: () => { if (typeof switchDriverPortalTab === 'function') switchDriverPortalTab('dompet'); },
                    delayMs: 450
                }
            ]
        };
    }

    if (profile === 'petugas_pm' || profile === 'petugas_spn' || profile === 'petugas_umum') {
        let isPm = (profile === 'petugas_pm');
        let isSpn = (profile === 'petugas_spn');
        let roleLbl = isPm ? 'Petugas Gudang PM' : (isSpn ? 'Petugas Gudang SPN' : 'Petugas Lapangan');

        let tipsCards = [
            {
                icon: 'fact_check',
                title: 'Kirim Laporan Harian WA lewat Tutup Shift / Review (Gak Perlu Ketik Manual!)',
                steps: [
                    'Setiap akhir shift / sore hari, klik tombol <b>Tutup Shift &amp; Review Harian</b> di bagian bawah form Laporan.',
                    'Periksa ulang semua transaksi masuk &amp; keluar hari ini — kalau ada salah angka Kg tinggal klik <b>Edit</b>.',
                    'Kalau ada pakan lupa terinput di DO yang sama, klik tombol <b>+ Pakan</b> (tanpa bikin ongkir atau rit dobel!).',
                    'Jika semua sudah cocok, langsung klik <b>Kirim Laporan ke WA</b> — teks rekap rapi otomatis jadi tanpa ketik manual!'
                ]
            },
            {
                icon: 'local_shipping',
                title: 'Live Monitor Armada & DO Menunggu',
                steps: [
                    'Di bagian atas menu Laporan, langsung terlihat mobil mana yang sedang <b>di jalan</b> (lengkap estimasi tiba &amp; kembali) dan mana yang <b>standby di gudang</b>.',
                    'Jika ada pill kuning <b>Menunggu (X)</b>, ketuk untuk melihat orderan mana yang belum diklik berangkat oleh kru.'
                ]
            },
            {
                icon: 'inventory_2',
                title: 'Input Barang Keluar & Pilih Kru Langsung',
                steps: [
                    'Saat input Barang Keluar, bisa langsung centang kru yang ikut muat/antar (opsional) agar kru tinggal 1 klik Mulai Antar.',
                    'Khusus <b>Ambil Mandiri</b>: jika kru sudah dicentang saat laporan, orderan otomatis langsung berstatus <b>Selesai</b>.'
                ]
            },
            {
                icon: 'photo_camera',
                title: 'Input Barang Masuk (2 Foto + NOPOL + Orang Luar)',
                steps: [
                    'Isi <b>NOPOL Truk Ekspedisi</b>, foto <b>Surat Jalan (Slot 1)</b> dan <b>Foto Truk/Muatan (Slot 2)</b>.',
                    'Jika 1 Surat Jalan turun di 2 gudang, cukup klik <b>Salin SJ &amp; Nopol Hari Ini</b> biar tidak perlu foto ulang.',
                    'Centang kru yang ikut bongkar + tambah jumlah <b>Orang Luar</b> jika ada tenaga luar.'
                ]
            }
        ];

        if (isPm) {
            tipsCards.push({
                icon: 'account_balance_wallet',
                title: 'Dompet Upah Panggul & Insentif Muat',
                steps: [
                    'Buka menu <b>Dompet</b> di navigasi untuk melihat saldo gabungan Upah Panggul &amp; Insentif Bantu Muat.',
                    'Pengajuan pencairan dipisah per kantong dan bisa langsung cetak slip PDF resmi.'
                ]
            });
        }
        if (isSpn) {
            tipsCards.push({
                icon: 'manufacturing',
                title: 'Pengajuan Upah Giling & Cek Bukti Transfer',
                steps: [
                    'Saat mencetak PDF pengajuan upah giling di menu <b>Rekap Giling</b>, pengajuan otomatis tercatat ke Admin.',
                    'Status pencairan &amp; foto <b>Bukti Transfer</b> dari Admin bisa dipantau langsung di riwayat pengajuan.'
                ]
            });
        }

        let tourSteps = [
            {
                selector: '#btn-tips-panduan-top',
                title: 'Tombol Panduan & Tips (?)',
                desc: 'Kenalkan! Kapan saja lupa cara pakai fitur atau mau mengulang tur ini, cukup ketuk ikon tanda tanya (?) di kanan atas ini.',
                beforeShow: () => {
                    document.getElementById('modal-review-harian')?.classList.add('hidden');
                    if (typeof pindahMenu === 'function') pindahMenu('input');
                }
            },
            {
                selector: '#btn-push-notif-top',
                title: 'Ikon Lonceng Notifikasi',
                desc: 'Ketuk ikon lonceng ini agar HP selalu menerima notifikasi penting dari sistem secara otomatis.',
                beforeShow: () => {
                    document.getElementById('modal-review-harian')?.classList.add('hidden');
                    if (typeof pindahMenu === 'function') pindahMenu('input');
                }
            },
            {
                selector: '#live-armada-tracker-box',
                title: '2. Live Monitor Armada & Antrean Menunggu',
                desc: 'Di sini langsung kelihatan mobil mana yang sedang di jalan (ada animasi & perkiraan jam kembali) dan mana yang standby di gudang. Ketuk pill kuning "Menunggu" untuk cek DO yang belum diklik berangkat oleh kru.',
                beforeShow: () => {
                    document.getElementById('modal-review-harian')?.classList.add('hidden');
                    if (typeof pindahMenu === 'function') pindahMenu('input');
                }
            },
            {
                selector: '#btn-tutup-shift',
                title: '3. Tombol Tutup Shift & Review Harian',
                desc: 'Sore hari gak perlu ketik laporan manual lagi di WA! Klik tombol ini untuk mengecek seluruh transaksi hari ini, revisi tonase, tambah pakan susulan, dan kirim laporan harian otomatis ke WA. Yuk kita buka dalamnya sekarang!',
                beforeShow: () => {
                    document.getElementById('modal-review-harian')?.classList.add('hidden');
                    if (typeof pindahMenu === 'function') pindahMenu('input');
                }
            },
            {
                selector: '.btn-tambah-pakan-review',
                title: '4. Cara Tambah Jenis Pakan Susulan (+ Pakan)',
                desc: 'Kalau ada jenis pakan yang lupa dimasukkan pada DO ini, JANGAN bikin laporan baru dari awal (biar ongkir & rit tidak dobel). Cukup klik tombol biru "+ Pakan" ini → pilih jenis pakan & Kg → Simpan!',
                beforeShow: () => {
                    let m = document.getElementById('modal-review-harian');
                    if (m && m.classList.contains('hidden') && typeof bukaReviewHarian === 'function') bukaReviewHarian();
                },
                delayMs: 850
            },
            {
                selector: '.btn-edit-qty-review',
                title: '5. Cara Revisi / Koreksi Tonase (Kg)',
                desc: 'Kalau ada salah ketik angka Kg, klik tombol "Edit" tepat di sebelah jenis pakannya → masukkan Qty Benar & alasannya → Simpan. Tonase di Audit & Insentif Kru otomatis ikut berubah!',
                beforeShow: () => {
                    let m = document.getElementById('modal-review-harian');
                    if (m && m.classList.contains('hidden') && typeof bukaReviewHarian === 'function') bukaReviewHarian();
                },
                delayMs: 400
            },
            {
                selector: '#btn-kirim-wa-review',
                title: '6. Cara Kirim Laporan Harian ke WA (Otomatis!)',
                desc: 'Setelah semua data hari ini dicek dan cocok, tinggal klik tombol biru "Kirim Laporan ke WA Wildan" di bawah ini! Teks rekap lengkap langsung jadi otomatis dan siap kirim ke WA tanpa ketik manual.',
                beforeShow: () => {
                    let m = document.getElementById('modal-review-harian');
                    if (m && m.classList.contains('hidden') && typeof bukaReviewHarian === 'function') bukaReviewHarian();
                },
                delayMs: 350
            }
        ];

        if (isPm) {
            tourSteps.push({
                selector: '#nav-dompet-agus',
                title: '7. Menu Dompet Upah Panggul & Muat',
                desc: 'Cek rincian harian Upah Panggul & Insentif Bantu Muat di sini, lengkap dengan tombol pengajuan pencairan dan cetak slip PDF.',
                beforeShow: () => { document.getElementById('modal-review-harian')?.classList.add('hidden'); }
            });
        }

        return {
            labelRole: roleLbl,
            whatsNewTitle: 'Fitur Baru Memudahkan Laporan Harian!',
            whatsNewItems: [
                { icon: 'help', title: 'Tombol Panduan & Tips (?) di Kanan Atas', desc: 'Kapan saja butuh panduan langkah-demi-langkah atau mau mengulang Tur Interaktif, cukup ketuk ikon (?) di kanan atas.' },
                { icon: 'local_shipping', title: 'Live Monitor Armada di Atas Laporan', desc: 'Langsung kelihatan mobil mana sedang mengantar, mobil standby, dan daftar DO yang masih menunggu berangkat.' },
                { icon: 'add_circle', title: 'Tombol "+ Pakan" & Kirim Laporan WA di Review Harian', desc: 'Ada pakan lupa terinput? Tambah langsung lewat Review Harian tanpa dobel ongkir, lalu kirim rekap WA otomatis tanpa ketik manual!' },
                { icon: 'check_circle', title: 'Ambil Mandiri Otomatis Selesai', desc: 'Kalau kru sudah dipilih saat input Ambil Mandiri, status langsung Selesai tanpa perlu diklik lagi oleh kru.' }
            ],
            tipsCards,
            tourSteps
        };
    }

    // Default: Admin Pusat
    return {
        labelRole: 'Admin Pusat',
        whatsNewTitle: 'Ringkasan Fitur Baru Admin!',
        whatsNewItems: [
            { icon: 'help', title: 'Tombol Panduan & Tips (?) di Kanan Atas', desc: 'Kapan saja mau cek ringkasan fitur atau jalankan ulang Tur Interaktif, ketuk ikon (?) di kanan atas.' },
            { icon: 'gavel', title: 'Antrean Sanggahan Kru & Search Debounce', desc: 'Verifikasi sanggahan kru langsung di tab Audit Pembagian Kru, lengkap dengan pencarian instan & Reset Titik GPS 1 klik.' },
            { icon: 'fact_check', title: 'Lengkapi Data Masuk, Edit Relasi & "+ Pakan"', desc: 'Di Review Harian & Rekap, kamu bisa melengkapi Supplier/NOPOL/PO/Foto 2 Slot, ubah relasi, atau tambah pakan susulan — semua otomatis sinkron ke Audit.' },
            { icon: 'notifications_active', title: 'Notifikasi Monitoring HP', desc: 'Aktifkan ikon lonceng di atas untuk menerima push notif order keluar, armada berangkat/selesai, darurat, sanggahan, & pencairan.' }
        ],
        tipsCards: [
            {
                icon: 'gavel',
                title: 'Verifikasi Sanggahan, Search & Reset GPS di Audit',
                steps: [
                    'Buka <b>Rekap → Log &amp; Perawatan Armada → Sharing Tonase → Audit Pembagian Kru</b>.',
                    'Antrean sanggahan kru muncul otomatis di bagian atas (dengan badge merah di nama tab).',
                    'Klik <b>GPS Ada (Cek)</b> untuk buka Google Maps, atau klik ikon merah di sebelahnya untuk reset titik yang meleset.'
                ]
            },
            {
                icon: 'fact_check',
                title: 'Lengkapi Barang Masuk, Edit Relasi & Tambah Pakan',
                steps: [
                    'Buka <b>Tutup Shift / Review Harian</b> (atau Rekap Kalender) → klik <b>Lengkapi Data</b> pada Barang Masuk untuk isi Supplier, NOPOL, PO, &amp; ganti foto 2 slot.',
                    'Klik <b>Edit</b> pada item untuk koreksi Qty atau <b>Ubah Relasi</b> (otomatis sinkron ke Audit &amp; Harga DO), atau klik <b>+ Pakan</b> untuk pakan susulan.'
                ]
            },
            {
                icon: 'notifications_active',
                title: 'Aktifkan Notifikasi Monitoring HP',
                steps: [
                    'Ketuk ikon <b>Lonceng</b> di top bar Laporan agar seluruh notifikasi operasional masuk ke Notification Center HP.'
                ],
                actionLabel: 'Aktifkan Notif Sekarang',
                actionFn: "tutupModalTipsCBL(); if(typeof aktifkanNotifikasiPushCBL==='function') aktifkanNotifikasiPushCBL();"
            }
        ],
        tourSteps: [
            {
                selector: '#btn-tips-panduan-top',
                title: 'Tombol Panduan & Tips (?)',
                desc: 'Ketuk ikon tanda tanya (?) ini kapan saja untuk membuka daftar panduan cepat atau mengulang Tur Interaktif.',
                beforeShow: () => { if (typeof pindahMenu === 'function') pindahMenu('input'); }
            },
            {
                selector: '#btn-push-notif-top',
                title: 'Notifikasi Monitoring Admin',
                desc: 'Aktifkan ikon lonceng ini agar info order keluar, armada berangkat/selesai, sanggahan kru, dan pengajuan pencairan langsung masuk ke HP kamu.',
                beforeShow: () => { if (typeof pindahMenu === 'function') pindahMenu('input'); }
            },
            {
                selector: '#live-armada-tracker-box',
                title: '2. Live Monitor Armada Real-Time',
                desc: 'Pantau armada yang sedang mengantar (lengkap animasi & estimasi tiba/kembali) serta daftar DO yang belum diklik berangkat oleh kru.',
                beforeShow: () => { if (typeof pindahMenu === 'function') pindahMenu('input'); }
            },
            {
                selector: '#btn-tutup-shift',
                title: '3. Review Harian: + Pakan, Edit Relasi & Lengkapi Masuk',
                desc: 'Semua koreksi Admin (Tambah Pakan, Edit Qty/Relasi, Lengkapi Data Masuk) ada di sini dan otomatis sinkron ke Audit & Insentif Kru.',
                beforeShow: () => { if (typeof pindahMenu === 'function') pindahMenu('input'); }
            }
        ]
    };
}

// ====================================================================
// MODAL DAFTAR TIPS & PANDUAN (ACCORDION + TOMBOL MULAI TUR INTERAKTIF)
// ====================================================================
function bukaModalTipsCBL() {
    tutupModalTipsCBL();
    let profile = getTipsRoleProfileCBL();
    let data = getTipsDataByProfile(profile);

    let cardsHtml = data.tipsCards.map((c, idx) => `
        <div style="border:1px solid #e2e8f0; border-radius:10px; overflow:hidden; margin-bottom:8px; background:#ffffff;">
            <button type="button" onclick="toggleTipsAccordionCBL(${idx})"
                style="width:100%; background:#f8fafc; border:none; padding:10px 12px; text-align:left; cursor:pointer; display:flex; justify-content:space-between; align-items:center; gap:8px;">
                <span style="display:flex; align-items:center; gap:8px; font-size:12px; font-weight:800; color:#0f172a;">
                    <span class="material-symbols-outlined" style="font-size:18px; color:#15803d;">${c.icon}</span>
                    <span>${c.title}</span>
                </span>
                <span id="tips-chev-${idx}" class="material-symbols-outlined" style="font-size:18px; color:#64748b; transition:transform 0.2s;">expand_more</span>
            </button>
            <div id="tips-body-${idx}" class="${idx === 0 ? '' : 'hidden'}" style="padding:10px 12px; border-top:1px solid #f1f5f9; font-size:11.5px; color:#334155; line-height:1.55;">
                <ol style="margin:0; padding-left:18px;">
                    ${c.steps.map(s => `<li style="margin-bottom:4px;">${s}</li>`).join('')}
                </ol>
                ${c.actionLabel ? `
                    <div style="margin-top:8px;">
                        <button type="button" onclick="${c.actionFn}"
                            style="background:#eff6ff; color:#1d4ed8; border:1px solid #bfdbfe; border-radius:7px; padding:6px 10px; font-size:11px; font-weight:800; cursor:pointer;">
                            ${c.actionLabel}
                        </button>
                    </div>
                ` : ''}
            </div>
        </div>
    `).join('');

    let wrap = document.createElement('div');
    wrap.id = 'modal-tips-panduan-cbl';
    wrap.onclick = (e) => { if (e.target === wrap) tutupModalTipsCBL(); };
    wrap.style.cssText = 'position:fixed; inset:0; background:rgba(15,23,42,0.72); backdrop-filter:blur(2px); z-index:10085; display:flex; align-items:center; justify-content:center; padding:14px; box-sizing:border-box;';
    wrap.innerHTML = `
        <div style="background:#ffffff; border-radius:15px; width:100%; max-width:460px; max-height:90vh; overflow:hidden; display:flex; flex-direction:column; box-shadow:0 20px 44px rgba(0,0,0,0.32);">
            <div style="padding:13px 16px; border-bottom:1px solid #e2e8f0; background:#f8fafc; display:flex; justify-content:space-between; align-items:center; gap:8px;">
                <div>
                    <div style="font-size:14.5px; font-weight:800; color:#0f172a; display:flex; align-items:center; gap:6px;">
                        <span class="material-symbols-outlined" style="font-size:20px; color:#15803d;">tips_and_updates</span>
                        Panduan &amp; Tips (${data.labelRole})
                    </div>
                    <div style="font-size:10.5px; color:#64748b; margin-top:2px;">Tenang, semua panduan ini aman dipraktekkan tanpa merusak data.</div>
                </div>
                <button type="button" onclick="tutupModalTipsCBL()"
                    style="border:1px solid #cbd5e1; background:#fff; color:#475569; border-radius:8px; width:30px; height:30px; display:flex; align-items:center; justify-content:center; cursor:pointer;">
                    <span class="material-symbols-outlined" style="font-size:18px;">close</span>
                </button>
            </div>
            <div style="padding:12px 16px; overflow-y:auto; flex:1;">
                <button type="button" onclick="tutupModalTipsCBL(); mulaiTurInteraktifCBL();"
                    style="width:100%; margin-bottom:12px; padding:11px 14px; border-radius:10px; border:none; background:linear-gradient(135deg, #15803d, #16a34a); color:#ffffff; font-size:12.5px; font-weight:800; cursor:pointer; display:flex; align-items:center; justify-content:center; gap:7px; box-shadow:0 4px 12px rgba(22,163,74,0.28);">
                    <span class="material-symbols-outlined" style="font-size:18px;">play_circle</span>
                    Mulai Tur Interaktif (Diarahkan ke Tombolnya!)
                </button>
                ${cardsHtml}
            </div>
        </div>
    `;
    document.body.appendChild(wrap);
}
window.bukaModalTipsCBL = bukaModalTipsCBL;

function tutupModalTipsCBL() {
    document.getElementById('modal-tips-panduan-cbl')?.remove();
}
window.tutupModalTipsCBL = tutupModalTipsCBL;

function toggleTipsAccordionCBL(idx) {
    let body = document.getElementById(`tips-body-${idx}`);
    let chev = document.getElementById(`tips-chev-${idx}`);
    if (!body) return;
    let willOpen = body.classList.contains('hidden');
    body.classList.toggle('hidden', !willOpen);
    if (chev) chev.style.transform = willOpen ? 'rotate(180deg)' : 'rotate(0deg)';
}
window.toggleTipsAccordionCBL = toggleTipsAccordionCBL;

// ====================================================================
// POP-UP "INFO FITUR BARU" (1X PER VERSI & PER ROLE)
// ====================================================================
function cekTampilkanWhatsNewCBL() {
    let profile = getTipsRoleProfileCBL();
    let storageKey = `cbl_whats_new_seen_${CBL_WHATS_NEW_VERSION}_${profile}`;
    if (localStorage.getItem(storageKey) === '1') return;

    setTimeout(() => {
        if (localStorage.getItem(storageKey) === '1') return;
        // Jika modal prompt notifikasi push sedang terbuka, tunda agar tidak bertumpuk
        if (document.getElementById('modal-prompt-notif-push-cbl')) return;
        if (document.getElementById('modal-whats-new-cbl')) return;

        let data = getTipsDataByProfile(profile);
        let itemsHtml = data.whatsNewItems.map(it => `
            <div style="display:flex; align-items:flex-start; gap:10px; text-align:left; background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px; padding:9px 11px; margin-bottom:8px;">
                <span class="material-symbols-outlined" style="font-size:20px; color:#15803d; flex-shrink:0; margin-top:1px;">${it.icon}</span>
                <div>
                    <div style="font-size:12px; font-weight:800; color:#0f172a;">${it.title}</div>
                    <div style="font-size:11px; color:#475569; line-height:1.45; margin-top:2px;">${it.desc}</div>
                </div>
            </div>
        `).join('');

        let wrap = document.createElement('div');
        wrap.id = 'modal-whats-new-cbl';
        wrap.style.cssText = 'position:fixed; inset:0; background:rgba(15,23,42,0.72); backdrop-filter:blur(2px); z-index:10088; display:flex; align-items:center; justify-content:center; padding:16px; box-sizing:border-box;';
        wrap.innerHTML = `
            <div style="background:#ffffff; border-radius:16px; width:100%; max-width:400px; padding:18px; box-shadow:0 20px 44px rgba(0,0,0,0.32); text-align:center;">
                <div style="width:48px; height:48px; border-radius:13px; background:#dcfce7; color:#15803d; display:inline-flex; align-items:center; justify-content:center; margin-bottom:8px;">
                    <span class="material-symbols-outlined" style="font-size:26px;">auto_awesome</span>
                </div>
                <div style="font-size:15px; font-weight:800; color:#0f172a; margin-bottom:3px;">${data.whatsNewTitle}</div>
                <div style="font-size:11px; color:#64748b; margin-bottom:12px;">Khusus untuk ${data.labelRole}</div>
                <div style="max-height:50vh; overflow-y:auto; margin-bottom:12px;">${itemsHtml}</div>
                <div style="display:flex; flex-direction:column; gap:7px;">
                    <button type="button" onclick="mulaiTurDariWhatsNewCBL('${storageKey}')"
                        style="width:100%; padding:11px 14px; border-radius:10px; border:none; background:#15803d; color:#ffffff; font-size:12.5px; font-weight:800; cursor:pointer; display:inline-flex; align-items:center; justify-content:center; gap:6px;">
                        <span class="material-symbols-outlined" style="font-size:18px;">play_circle</span> Mulai Tur Interaktif (±1 Menit)
                    </button>
                    <button type="button" onclick="tutupWhatsNewCBL('${storageKey}')"
                        style="width:100%; padding:9px 14px; border-radius:10px; border:1px solid #e2e8f0; background:#f8fafc; color:#64748b; font-size:12px; font-weight:700; cursor:pointer;">
                        Paham, Tutup
                    </button>
                </div>
            </div>
        `;
        document.body.appendChild(wrap);
    }, 2800);
}
window.cekTampilkanWhatsNewCBL = cekTampilkanWhatsNewCBL;

function tutupWhatsNewCBL(storageKey) {
    if (storageKey) localStorage.setItem(storageKey, '1');
    document.getElementById('modal-whats-new-cbl')?.remove();
}
window.tutupWhatsNewCBL = tutupWhatsNewCBL;

function mulaiTurDariWhatsNewCBL(storageKey) {
    tutupWhatsNewCBL(storageKey);
    mulaiTurInteraktifCBL();
}
window.mulaiTurDariWhatsNewCBL = mulaiTurDariWhatsNewCBL;

// ====================================================================
// ENGINE SPOTLIGHT WALKTHROUGH (INTERAKTIF SOROT LANGSUNG KE TOMBOL)
// ====================================================================
window._cblTourState = { active: false, steps: [], idx: 0 };

function mulaiTurInteraktifCBL() {
    let profile = getTipsRoleProfileCBL();
    let data = getTipsDataByProfile(profile);
    if (!data || !Array.isArray(data.tourSteps) || data.tourSteps.length === 0) {
        return bukaModalTipsCBL();
    }
    akhiriTurInteraktifCBL();
    window._cblTourState = { active: true, steps: data.tourSteps, idx: 0 };
    tampilkanLangkahTurCBL(0, 1);
}
window.mulaiTurInteraktifCBL = mulaiTurInteraktifCBL;

function akhiriTurInteraktifCBL() {
    window._cblTourState.active = false;
    document.getElementById('cbl-tour-spotlight')?.remove();
    document.getElementById('cbl-tour-tooltip')?.remove();
    document.getElementById('cbl-tour-blocker')?.remove();
}
window.akhiriTurInteraktifCBL = akhiriTurInteraktifCBL;

function tampilkanLangkahTurCBL(stepIdx, dir = 1) {
    let st = window._cblTourState;
    if (!st.active) return;
    if (stepIdx < 0 || stepIdx >= st.steps.length) {
        akhiriTurInteraktifCBL();
        return;
    }

    st.idx = stepIdx;
    let step = st.steps[stepIdx];
    try { if (typeof step.beforeShow === 'function') step.beforeShow(); } catch (e) { }

    let waitBeforeMs = Number(step.delayMs) || 220;
    setTimeout(() => {
        if (!window._cblTourState.active) return;
        let targetEl = step.selector ? document.querySelector(step.selector) : null;
        let rect = targetEl ? targetEl.getBoundingClientRect() : null;
        let isVisible = targetEl && rect && (rect.width > 0 || rect.height > 0) && !targetEl.classList.contains('hidden');

        if (!isVisible) {
            // Lewati mulus ke langkah berikutnya jika elemen sedang tidak tampil
            let nextIdx = stepIdx + (dir >= 0 ? 1 : -1);
            if (nextIdx >= 0 && nextIdx < st.steps.length) {
                tampilkanLangkahTurCBL(nextIdx, dir);
                return;
            } else {
                akhiriTurInteraktifCBL();
                return;
            }
        }

        targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });

        setTimeout(() => {
            if (!window._cblTourState.active) return;
            renderOverlaySpotlightCBL(targetEl, step, stepIdx, st.steps.length);
        }, 280);
    }, waitBeforeMs);
}

function renderOverlaySpotlightCBL(targetEl, step, idx, total) {
    document.getElementById('cbl-tour-spotlight')?.remove();
    document.getElementById('cbl-tour-tooltip')?.remove();
    document.getElementById('cbl-tour-blocker')?.remove();

    let rect = targetEl.getBoundingClientRect();
    let pad = 6;
    let top = Math.max(4, rect.top - pad);
    let left = Math.max(4, rect.left - pad);
    let width = Math.min(window.innerWidth - 8, rect.width + pad * 2);
    let height = Math.min(window.innerHeight - 8, rect.height + pad * 2);

    // Blocker klik agar user tidak salah pencet tombol belakang saat tur
    let blocker = document.createElement('div');
    blocker.id = 'cbl-tour-blocker';
    blocker.style.cssText = 'position:fixed; inset:0; z-index:10092; background:transparent;';
    document.body.appendChild(blocker);

    // Kotak Spotlight bercahaya
    let spot = document.createElement('div');
    spot.id = 'cbl-tour-spotlight';
    spot.style.cssText = `position:fixed; top:${top}px; left:${left}px; width:${width}px; height:${height}px; border-radius:10px; border:2.5px solid #22c55e; box-shadow:0 0 0 9999px rgba(15,23,42,0.72), 0 0 18px rgba(34,197,94,0.65); z-index:10093; pointer-events:none; transition:all 0.25s ease;`;
    document.body.appendChild(spot);

    // Balon penjelasan bahasa awam
    let tip = document.createElement('div');
    tip.id = 'cbl-tour-tooltip';
    let tipWidth = Math.min(340, window.innerWidth - 24);
    let placeBelow = (top + height + 190) < window.innerHeight;
    let tipTop = placeBelow ? (top + height + 12) : Math.max(12, top - 180);
    let tipLeft = Math.max(12, Math.min(window.innerWidth - tipWidth - 12, left + (width / 2) - (tipWidth / 2)));

    let isFirst = (idx === 0);
    let isLast = (idx === total - 1);

    tip.style.cssText = `position:fixed; top:${tipTop}px; left:${tipLeft}px; width:${tipWidth}px; background:#ffffff; border-radius:14px; padding:14px 15px; box-shadow:0 16px 36px rgba(0,0,0,0.35); z-index:10095; box-sizing:border-box;`;
    tip.innerHTML = `
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:5px;">
            <span style="font-size:10px; font-weight:800; color:#15803d; background:#dcfce7; padding:2px 8px; border-radius:99px;">Langkah ${idx + 1} dari ${total}</span>
            <button type="button" onclick="akhiriTurInteraktifCBL()" style="background:none; border:none; color:#94a3b8; font-size:11px; font-weight:700; cursor:pointer;">Tutup</button>
        </div>
        <div style="font-size:13.5px; font-weight:800; color:#0f172a; margin-bottom:5px;">${step.title}</div>
        <div style="font-size:11.5px; color:#334155; line-height:1.5; margin-bottom:12px;">${step.desc}</div>
        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
            ${!isFirst
                ? `<button type="button" onclick="tampilkanLangkahTurCBL(${idx - 1}, -1)" style="padding:7px 12px; border-radius:8px; border:1px solid #cbd5e1; background:#f8fafc; color:#475569; font-size:11.5px; font-weight:700; cursor:pointer;">Kembali</button>`
                : `<span></span>`}
            <button type="button" onclick="${isLast ? 'akhiriTurInteraktifCBL()' : `tampilkanLangkahTurCBL(${idx + 1}, 1)`}"
                style="padding:8px 16px; border-radius:8px; border:none; background:#15803d; color:#ffffff; font-size:12px; font-weight:800; cursor:pointer; display:inline-flex; align-items:center; gap:4px;">
                ${isLast ? 'Selesai' : 'Lanjut'} <span class="material-symbols-outlined" style="font-size:15px;">${isLast ? 'check_circle' : 'arrow_forward'}</span>
            </button>
        </div>
    `;
    document.body.appendChild(tip);

    // Pastikan balon tooltip tidak keluar batas bawah layar setelah dirender
    let actualRect = tip.getBoundingClientRect();
    if (actualRect.bottom > window.innerHeight - 10) {
        let adjustedTop = Math.max(10, top - actualRect.height - 12);
        tip.style.top = adjustedTop + 'px';
    }
}
window.tampilkanLangkahTurCBL = tampilkanLangkahTurCBL;
