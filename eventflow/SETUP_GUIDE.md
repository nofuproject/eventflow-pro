# Panduan Lengkap Instalasi & Deployment EventFlow Pro

Selamat datang di **EventFlow Pro** — Sistem Manajemen Event Terpadu berbasis **Google Apps Script & Google Sheets**. Sistem ini dirancang untuk menangani seluruh siklus hidup acara skala besar (dari pra-event, pendaftaran tiket, pembayaran Midtrans, operasional Hari-H, logistik, check-in QR scanner, evaluasi NPS, hingga laporan LPJ teraudit WTP).

---

## 1. Daftar File Sistem Lengkap (45 File)

### A. Backend Google Apps Script (15 File `.gs`)
Semua logika bisnis, validasi keamanan, hashing kredensial, dan komunikasi Google Sheets berada pada file-file berikut:

| No | File Script | Fungsi & Deskripsi |
|---|---|---|
| 1 | `Code.gs` | Router utama HTTP (`doGet` untuk routing halaman HTML & API GET, `doPost` untuk 38+ aksi API, webhook Midtrans, dan injection template) |
| 2 | `Constants.gs` | Konfigurasi global, daftar nama 22 sheet Google Sheets, enum roles (5 level), status pembayaran, dan status check-in |
| 3 | `Database.gs` | Engine database ORM Google Sheets (`readAll`, `findOne`, `insertRow`, `updateRow`, `setupDatabase` auto-create 22 tab & initial seed) |
| 4 | `Auth.gs` | Autentikasi sesi SHA-256 panitia, login/logout, verifikasi sesi, token reset password, dan fallback aktif Google user |
| 5 | `Events.gs` | CRUD Event & Tiket, kalkulasi serapan kuota, event publik, switch status event, dan kustomisasi kuesioner |
| 6 | `Registrations.gs` | Pendaftaran publik peserta, checkout kupon/promo, validasi kuota anti-double booking (LockService), Midtrans webhook, dan check-in QR |
| 7 | `Finance.gs` | Laporan keuangan operasional, realisasi anggaran per divisi, pengajuan penarikan dana (Payout Escrow), dan 2FA OTP |
| 8 | `Staff.gs` | Manajemen data 64 panitia, struktur divisi, job desk assignment, pendaftaran vendor/sponsor, dan KPI dashboard |
| 9 | `WhatsApp.gs` | Integrasi Meta WhatsApp Cloud API untuk blast broadcast tiket, pengingat hari-H, dan notifikasi kelulusan berkas |
| 10 | `Divisions.gs` | Wizard setup 3 langkah, alokasi anggaran divisi, checklist kesiapan teknis, dan aktivasi modul toggle |
| 11 | `Evaluations.gs` | Engine kuesioner NPS (Net Promoter Score), survei umpan balik, upload foto galeri Drive, dan generator E-Sertifikat digital |
| 12 | `Logistics.gs` | Manajemen inventaris 438 aset, valuasi polis Zurich Rp 1,485 M, scanner barcode/RFID, dan pemindahan rak penyimpanan |
| 13 | `Rundown.gs` | Stage Command Center, timeline rundown multi-hari, monitor status sesi live, dan penanggung jawab panggung |
| 14 | `Tasks.gs` | Board Kanban & Checklist tugas divisi, delegasi PIC, due date, status task (TODO, IN_PROGRESS, DONE), dan team report |
| 15 | `Volunteer.gs` | Portal seleksi berkas volunteer, rekrutmen form publik, batch approve/reject, template email lolos, dan ekspor data sheet |

---

### B. Antarmuka Pengguna / Frontend (30 File `.html`)

#### Modul Admin & Panitia (Internal Portal):
1. `login.html` — Portal otentikasi login resmi panitia & lead coordinator.
2. `dashboard.html` — Command Center utama: KPI penjualan tiket, real-time check-in, dan serapan anggaran.
3. `buat-event.html` — Wizard pembuatan event baru 3-langkah (Informasi Dasar, Struktur Divisi, Anggaran & Tiket).
4. `tiket.html` — Manajemen kuota tiket, harga, status penjualan, dan builder kuesioner kustom form registrasi.
5. `panitia.html` — Direktori 64 anggota panitia, alokasi divisi, perubahan role massal, dan filter tim.
6. `job-desk.html` — Kanban Board interaktif & checklist penugasan operasional per divisi.
7. `rundown.html` — Stage Command Center Hari-H: jadwal rundown detik-per-detik, penanda live, dan switch status sesi.
8. `expo-map.html` — Denah layout expo Hall 1 & 2 interaktif (snap-to-grid 0.5m), alokasi daya listrik (kVA), dan LAN/WiFi.
9. `logistik.html` — Telemetri gudang Depot Hall B: 438 item, valuasi polis Rp 1.485 M, scanner barcode, dan rak aset.
10. `checkin.html` — Kiosk turnstile check-in on-site, scanner QR tiket peserta via kamera web/laser, dan PIN override supervisor.
11. `keuangan.html` — Laporan keuangan komprehensif, mutasi cashflow, audit serapan per divisi, dan penarikan escrow Midtrans.
12. `volunteer.html` — Dashboard seleksi administrasi berkas volunteer, filter divisi preferensi, dan batch lolos berkas.
13. `vendor-sponsor.html` — Manajemen kemitraan vendor/sponsor, status kontrak, nilai sponsor, dan penempatan booth.
14. `broadcast.html` / `whatsapp.html` — Pusat automasi campaign WhatsApp: broadcast pengingat H-1, update rundown, dan blast tiket.
15. `id-card.html` — Generator cetak ID Card panitia, narasumber, dan media secara massal dengan QR badge terenkripsi.
16. `feedback.html` — NPS Hub: evaluasi pengunjung, CSAT 4.82/5, analisis sentimen AI, dan ranking kepuasan sesi.
17. `galeri.html` / `wall-of-fame.html` — Social proof Wall of Fame: kurasi foto dokumentasi unggahan pengunjung dan mode slideshow panggung.
18. `lpj.html` — Pusat Laporan Pertanggungjawaban (LPJ): audit WTP, digital signature matrix e-Materai Peruri, dan buku flipbook preview.
19. `settings.html` — Pengaturan payment gateway Midtrans (Sandbox/Production), RBAC 5-Role hak akses, dan modul on/off toggle.
20. `reset-password.html` — Portal pemulihan kata sandi panitia (permintaan tautan reset email).
21. `set-password.html` — Form penetapan kata sandi baru berstandar enkripsi SHA-256.

#### Halaman Publik & Peserta:
22. `public-event.html` — Landing page publik resmi acara (jadwal, narasumber, sponsor tier, dan FAQ).
23. `public-register.html` — Formulir pendaftaran publik peserta, checkout multi-kategori tiket, kupon diskon, dan metode pembayaran.
24. `public-survey.html` — Kuesioner evaluasi pengalaman peserta, rating 1-5 bintang, skala NPS 0-10, upload foto momen, dan reward e-sertifikat.
25. `public-verify.html` — Portal publik verifikasi keaslian E-Sertifikat dengan lookup kode hash SHA-256 & verifikasi e-Sign.
26. `public-certificate.html` — Pratinjau penuh PDF E-Sertifikat A4 landscape siap cetak (300 DPI high-definition).
27. `payment-success.html` — Halaman redirect sukses pembayaran Midtrans (Order ID, download pass, dan instruksi hari-H).
28. `payment-pending.html` — Halaman instruksi nomor Virtual Account / QRIS dengan countdown timer pembayaran.
29. `payment-error.html` — Halaman bantuan penanganan transaksi gagal atau kedaluwarsa beserta tombol retry.
30. `404.html` — Halaman error 404 berstandar antarmuka EventFlow Pro dengan panduan navigasi kembali.

---

## 2. Langkah-Langkah Deployment ke Google Apps Script

### Langkah 1: Buat Google Spreadsheet Baru
1. Buka [Google Sheets](https://sheets.google.com).
2. Buat spreadsheet baru dan beri nama, misalnya: **EventFlow Pro Database**.
3. Salin **Spreadsheet ID** dari URL browser:
   `https://docs.google.com/spreadsheets/d/`**`[SALIN_ID_INI]`**`/edit`
4. Biarkan spreadsheet kosong. Tab akan dibuat otomatis oleh skrip pada Langkah 5.

---

### Langkah 2: Buat Project Google Apps Script
1. Buka [Google Apps Script Dashboard](https://script.google.com).
2. Klik **New Project** (Proyek Baru).
3. Beri nama proyek: **EventFlow Pro WebApp**.

---

### Langkah 3: Salin File ke Apps Script Editor
Di sidebar kiri editor Apps Script:
1. **Untuk 15 File Backend:**
   - Klik tombol **+** di sebelah *Files* → pilih **Script**.
   - Beri nama sesuai nama file tanpa ekstensi (contoh: `Code`, `Constants`, `Database`, `Auth`, dst.).
   - Hapus kode bawaan dan tempel (paste) seluruh isi dari file `.gs` terkait.
2. **Untuk 30 File Frontend:**
   - Klik tombol **+** di sebelah *Files* → pilih **HTML**.
   - Beri nama sesuai nama file tanpa ekstensi (contoh: `login`, `dashboard`, `tiket`, `public-register`, `public-survey`, dst.).
   - Hapus kode bawaan dan tempel (paste) seluruh isi dari file `.html` terkait.

---

### Langkah 4: Konfigurasi Script Properties (Kredensial Rahasia)
1. Di panel kiri Apps Script, klik ikon roda gigi **Project Settings** (⚙️).
2. Scroll ke bawah ke bagian **Script Properties**.
3. Klik tombol **Add script property** dan masukkan parameter berikut:

| Property Key | Contoh / Deskripsi Nilai |
|---|---|
| `SPREADSHEET_ID` | Salin ID spreadsheet dari Langkah 1 |
| `SECRET_KEY` | String acak 32 karakter untuk hashing HMAC (contoh: `EfPro_Sec_9847120485912489012489012`) |
| `MIDTRANS_SERVER_KEY` | Server Key dari Midtrans Sandbox / Production (contoh: `SB-Mid-server-...`) |
| `MIDTRANS_CLIENT_KEY` | Client Key dari Midtrans Sandbox / Production (contoh: `SB-Mid-client-...`) |
| `MIDTRANS_IS_PRODUCTION` | `false` (untuk sandbox) atau `true` (untuk live event) |
| `WA_PHONE_NUMBER_ID` | Phone Number ID dari Meta Developer Portal (opsional jika modul WA aktif) |
| `WA_ACCESS_TOKEN` | System User Access Token Meta Graph API (opsional) |

---

### Langkah 5: Inisialisasi Database Otomatis (Satu Klik)
1. Kembali ke editor kode (`Code.gs` atau `Database.gs`).
2. Pada dropdown pilihan fungsi di toolbar atas editor, pilih fungsi: **`setupDatabase`**.
3. Klik tombol **Run** (▶ Jalankan).
4. Klik **Review Permissions** (Tinjau Izin) dan pilih akun Google Anda.
5. Klik **Advanced** (Lanjutan) → **Go to EventFlow Pro (unsafe)** → Klik **Allow** (Izinkan).
6. Buka Google Spreadsheet Anda. Anda akan melihat **22 tab sheet** otomatis terbuat lengkap dengan:
   - Header biru navy `#001b44` dengan teks tebal putih.
   - Baris pertama dibekukan (*frozen top row*).
   - Lebar kolom disesuaikan otomatis (*auto-fit column width*).
   - Data awal otomatis disuntikkan: akun Super Admin (`admin@eventflow.id` / `admin123`), event TechConf 2025 (`EVT-2025-001`), divisi kerja, dan kategori tiket.

---

### Langkah 6: Deploy sebagai Aplikasi Web (Web App)
1. Di pojok kanan atas editor Apps Script, klik tombol biru **Deploy** → **New deployment**.
2. Klik ikon gerigi (⚙️) di sebelah *Select type* → pilih **Web app**.
3. Atur konfigurasi berikut:
   - **Description**: `EventFlow Pro Production v1.0`
   - **Execute as**: **Me (emailanda@gmail.com)** *(Sangat penting agar pengunjung tidak dimintai login akun Google)*
   - **Who has access**: **Anyone** *(Semua orang bisa mengakses halaman pendaftaran publik dan scanner tiket)*
4. Klik tombol **Deploy**.
5. Salin **Web app URL**:
   `https://script.google.com/macros/s/[DEPLOYMENT_ID]/exec`

---

## 3. Navigasi & Alur Penggunaan

Setelah aplikasi di-deploy, Anda dapat mengakses seluruh portal melalui parameter URL `?page=...`:

| Kebutuhan Pengguna | Tautan URL |
|---|---|
| **Login Panitia** | `https://script.google.com/macros/s/[ID]/exec?page=login` |
| **Dashboard Komando** | `https://script.google.com/macros/s/[ID]/exec?page=dashboard` |
| **Landing Page Publik** | `https://script.google.com/macros/s/[ID]/exec?page=public-event` |
| **Pendaftaran Tiket Publik** | `https://script.google.com/macros/s/[ID]/exec?page=public-register` |
| **Survei & Klaim Sertifikat** | `https://script.google.com/macros/s/[ID]/exec?page=public-survey` |
| **Verifikasi Sertifikat** | `https://script.google.com/macros/s/[ID]/exec?page=public-verify` |
| **Turnstile Check-In Scanner** | `https://script.google.com/macros/s/[ID]/exec?page=checkin` |
| **Denah Booth Expo** | `https://script.google.com/macros/s/[ID]/exec?page=expo-map` |
| **Inventaris Logistik** | `https://script.google.com/macros/s/[ID]/exec?page=logistik` |
| **Pusat Dokumen LPJ** | `https://script.google.com/macros/s/[ID]/exec?page=lpj` |

> [!TIP]
> **Kredensial Default Login:**
> - Email: `admin@eventflow.id`
> - Kata Sandi: `admin123`
>
> Setelah login pertama kali, disarankan untuk memperbarui kata sandi Anda melalui menu **Pengaturan** atau **Reset Kata Sandi**. Seluruh data operasional (nama peserta, panitia, transaksi, dan inventaris) akan otomatis tersimpan rapi dan dapat Anda edit langsung di Google Sheets Anda.
