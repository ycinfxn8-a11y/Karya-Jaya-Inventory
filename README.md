# Karya Jaya Inventory

**Sistem Informasi Akuntansi Inventory — Peternakan Karya Jaya**

Aplikasi web berbasis PWA (Progressive Web App) untuk manajemen inventaris menggunakan metode **FIFO (First In, First Out)**. Dibangun berdasarkan penelitian akademik tentang kebutuhan sistem akuntansi inventaris Peternakan Karya Jaya, menggantikan pencatatan manual menjadi sistem terkomputerisasi real-time.

## 🚀 Demo

| | |
|---|---|
| **URL** | [https://karyajaya.appwrite.network](https://karyajaya.appwrite.network) |
| **Email** | `admin@karyajaya.co.id` |
| **Password** | `Admin!23` |

---

## Daftar Isi

- [Teknologi](#teknologi)
- [Arsitektur](#arsitektur)
- [Struktur Database](#struktur-database)
- [Fitur Aplikasi](#fitur-aplikasi)
- [Cara Instalasi](#cara-instalasi)
- [Konfigurasi Appwrite](#konfigurasi-appwrite)
- [Script NPM](#script-npm)

---

## Teknologi

### Frontend
| Teknologi | Versi | Keterangan |
|---|---|---|
| **Vite** | ^5.4.0 | Build tool & dev server |
| **Vanilla JavaScript** | ES2022+ | Tanpa framework — single-file architecture |
| **CSS Custom Properties** | — | Design system berbasis CSS variables |

### Backend & Database
| Teknologi | Versi | Keterangan |
|---|---|---|
| **Appwrite Cloud** | ^16.0.2 | BaaS — Auth, Database, realtime |
| **Appwrite SDK JS** | ^16.0.2 | Client-side SDK |

### PWA
| Teknologi | Versi | Keterangan |
|---|---|---|
| **vite-plugin-pwa** | ^0.20.0 | Service Worker & Web App Manifest otomatis |
| **Workbox** | (via plugin) | Caching strategi NetworkFirst untuk Appwrite API |

### Ikon & Aset
| Teknologi | Keterangan |
|---|---|
| **Pillow (Python)** | Generasi ikon PNG multi-ukuran (192px, 512px) |
| **SVG** | Ikon vektor sumber (`icon.svg`) |
| **ICO** | Favicon multi-size (16/32/48px) |

---

## Arsitektur

```
karya-jaya-pwa-v3/
├── src/
│   └── main.js          # Seluruh aplikasi (~1.900 baris)
├── public/
│   ├── favicon.ico
│   ├── sw.js            # Service Worker (di-generate Vite PWA)
│   └── icons/
│       ├── icon.svg
│       ├── icon-192.png
│       └── icon-512.png
├── index.html
├── package.json
├── vite.config.js
└── README.md
```

### Pola State Management

Aplikasi menggunakan **single mutable state object** (`S`) dengan pola render ulang deklaratif:

```
State (S) → render() → innerHTML → attachEvents()
                ↓
         renderModalOnly() → modal-root.innerHTML → attachModalEvents()
```

- `render()` — render ulang seluruh shell (sidebar, topbar, halaman aktif)
- `renderModalOnly()` — render ulang hanya konten modal, tanpa menyentuh shell (mencegah flicker)
- `attachEvents()` — bind semua event listener level halaman
- `attachModalEvents()` — bind event listener di dalam modal (dipanggil ulang setiap modal di-render)

### Design System

Seluruh tema dikendalikan melalui CSS Custom Properties:

```css
--ac   : #2d6a4f   /* Primary — Forest Green */
--go   : #e9a13a   /* Gold / Warning */
--er   : #c0392b   /* Error / Danger */
--acl  : #eaf4ef   /* Primary light background */
--r    : 12px      /* Border radius card */
--rs   : 8px       /* Border radius small */
--sh0  : ...       /* Shadow card */
```

Font: **DM Serif Display** (heading) + **DM Sans** (body) via Google Fonts.

---

## Struktur Database

Database Appwrite: `karya_jaya_db`

### Koleksi

#### `barang`
Data master barang/produk inventaris.

| Field | Tipe | Keterangan |
|---|---|---|
| `kode_barang` | String | Kode unik barang |
| `nama_barang` | String | Nama barang |
| `satuan` | String | Satuan (Kg, Liter, Pcs, dll) |
| `kategori` | String | Pakan / Obat / Suplemen / Peralatan / Lainnya |
| `stok_awal` | Float | Stok ideal / target minimum |
| `stok_sekarang` | Float | Stok aktual (diperbarui otomatis oleh engine FIFO) |
| `harga_jual` | Float | Harga jual default |
| `keterangan` | String | Catatan opsional |
| `aktif` | Boolean | Status aktif/nonaktif |

#### `supplier`
Master data pemasok/supplier.

| Field | Tipe | Keterangan |
|---|---|---|
| `kode_supplier` | String | Kode unik supplier |
| `nama_supplier` | String | Nama perusahaan/supplier |
| `nama_kontak` | String | Nama PIC |
| `telepon` | String | Nomor telepon |
| `email` | String | Alamat email |
| `kota` | String | Kota domisili |
| `alamat` | String | Alamat lengkap |
| `aktif` | Boolean | Status aktif/nonaktif |

#### `pelanggan`
Master data pelanggan/pembeli.

| Field | Tipe | Keterangan |
|---|---|---|
| `kode_pelanggan` | String | Kode unik pelanggan |
| `nama_pelanggan` | String | Nama pelanggan |
| `telepon` | String | Nomor telepon |
| `email` | String | Alamat email |
| `kota` | String | Kota domisili |
| `jenis` | String | Perorangan / Perusahaan / Reseller / Lainnya |
| `alamat` | String | Alamat lengkap |
| `aktif` | Boolean | Status aktif/nonaktif |

#### `pembelian`
Header transaksi pembelian (satu record per faktur).

| Field | Tipe | Keterangan |
|---|---|---|
| `no_pembelian` | String | Nomor faktur (auto-generate: PB-YYYYMMDD-XXXX) |
| `tanggal_pembelian` | String | Tanggal transaksi |
| `supplier_id` | String | Relasi ke `supplier.$id` |
| `total_pembelian` | Float | Total nilai pembelian |
| `status` | String | `lunas` / `hutang` |
| `keterangan` | String | Catatan opsional |

#### `detail_pembelian`
Baris per barang dalam satu transaksi pembelian. **Setiap baris = satu batch FIFO.**

| Field | Tipe | Keterangan |
|---|---|---|
| `pembelian_id` | String | Relasi ke `pembelian.$id` |
| `barang_id` | String | Relasi ke `barang.$id` |
| `jumlah_masuk` | Integer | Kuantitas dibeli |
| `harga_beli_satuan` | Float | Harga per unit |
| `subtotal` | Float | Subtotal baris |
| `tanggal_masuk` | String | Tanggal masuk batch (untuk ordering FIFO) |
| `sisa_stok_batch` | Integer | Sisa stok batch ini (dikurangi tiap penjualan) |

#### `penjualan`
Header transaksi penjualan.

| Field | Tipe | Keterangan |
|---|---|---|
| `no_penjualan` | String | Nomor faktur (auto-generate: PJ-YYYYMMDD-XXXX) |
| `tanggal_penjualan` | String | Tanggal transaksi |
| `pelanggan_id` | String | Relasi ke `pelanggan.$id` (opsional) |
| `total_harga_jual` | Float | Total nilai penjualan |
| `total_harga_pokok` | Float | Total HPP hasil perhitungan FIFO |
| `laba_kotor` | Float | Laba kotor (total jual − total HPP) |
| `keterangan` | String | Catatan opsional |

#### `detail_penjualan`
Baris per barang dalam satu transaksi penjualan, menyimpan HPP per unit hasil FIFO.

| Field | Tipe | Keterangan |
|---|---|---|
| `penjualan_id` | String | Relasi ke `penjualan.$id` |
| `barang_id` | String | Relasi ke `barang.$id` |
| `jumlah_keluar` | Integer | Kuantitas dijual |
| `harga_jual_satuan` | Float | Harga jual per unit |
| `hpp_satuan` | Float | HPP per unit hasil alokasi FIFO |
| `subtotal_jual` | Float | Subtotal harga jual |
| `subtotal_hpp` | Float | Subtotal HPP |

#### `kartu_stok_fifo`
Buku besar persediaan perpetual — mencatat setiap mutasi masuk/keluar.

| Field | Tipe | Keterangan |
|---|---|---|
| `barang_id` | String | Relasi ke `barang.$id` |
| `tanggal` | String | Tanggal mutasi |
| `jenis` | String | `masuk` / `keluar` |
| `referensi_no` | String | Nomor faktur sumber |
| `masuk_qty` | Integer | Kuantitas masuk (jika jenis=masuk) |
| `masuk_harga` | Float | Nilai masuk |
| `keluar_qty` | Integer | Kuantitas keluar (jika jenis=keluar) |
| `keluar_harga` | Float | Nilai keluar (HPP FIFO) |
| `saldo_qty` | Integer | Saldo kuantitas berjalan |
| `saldo_nilai` | Float | Saldo nilai berjalan |

#### `laporan_keuangan`
Laporan ringkas per periode (bulanan/tahunan), di-generate manual.

| Field | Tipe | Keterangan |
|---|---|---|
| `periode` | String | Format `YYYY` atau `YYYY-MM` |
| `jenis_laporan` | String | `bulanan` / `tahunan` |
| `total_penjualan` | Float | Total pendapatan penjualan |
| `hpp` | Float | Total harga pokok penjualan |
| `laba_kotor` | Float | Laba kotor (penjualan − HPP) |
| `beban_operasional` | Float | Beban operasional (default 0) |
| `laba_bersih` | Float | Laba bersih (laba kotor − beban) |
| `nilai_persediaan_akhir` | Float | Nilai stok akhir periode dari kartu stok |
| `total_pembelian` | Float | Total pembelian periode |
| `jumlah_transaksi_beli` | Integer | Jumlah faktur pembelian |
| `jumlah_transaksi_jual` | Integer | Jumlah faktur penjualan |
| `tanggal_dibuat` | String | Tanggal generate laporan |

---

## Fitur Aplikasi

### 🔐 Autentikasi
- Login dengan email & password via Appwrite Auth
- Session persistence (tetap login setelah refresh)
- Logout
- **Lupa password** — kirim email recovery link via Appwrite
- **Reset password** — deteksi URL parameter `?userId=&secret=` dari link email, tampilkan form reset in-app tanpa redirect, validasi konfirmasi password live

### 📊 Dashboard
- Ringkasan 4 kartu statistik: Jenis Barang, Nilai Stok, Total Penjualan, Laba Kotor
- Tabel Pembelian Terbaru (5 transaksi terakhir)
- Tabel Penjualan Terbaru (5 transaksi terakhir) dengan laba kotor
- Navigasi cepat ke halaman masing-masing

### 📦 Data Barang
- CRUD lengkap: tambah, edit, hapus barang
- Field: kode, nama, satuan, kategori, stok ideal, harga jual, keterangan, status
- **Stok saat ini** read-only di form — hanya diperbarui otomatis oleh engine FIFO
- Progress bar stok: hijau (>50%), kuning (20–50%), merah (<20%) dibandingkan stok ideal
- Kategori: Pakan, Obat, Suplemen, Peralatan, Lainnya

### 🚚 Master Supplier
- CRUD lengkap: tambah, edit, hapus supplier
- Field: kode, nama, kontak, telepon, email, kota, alamat, keterangan, status
- Supplier wajib dipilih di setiap transaksi pembelian (required + validasi JS)

### 👥 Master Pelanggan
- CRUD lengkap: tambah, edit, hapus pelanggan
- Field: kode, nama, telepon, email, kota, jenis, alamat, keterangan, status
- Jenis pelanggan: Perorangan, Perusahaan, Reseller, Lainnya
- Kolom **Total Transaksi** dihitung otomatis dari cache data penjualan
- Pelanggan bersifat opsional pada transaksi penjualan (bisa "Umum")

### 🛒 Transaksi Pembelian
- Form master-detail: header faktur + baris barang dinamis
- Auto-generate nomor faktur (format `PB-YYYYMMDD-XXXX`)
- Tambah/hapus baris barang tanpa reload halaman (no flicker)
- Harga beli auto-fill dari data barang saat pilih dropdown
- Live subtotal per baris dan total faktur
- Status bayar: Lunas / Hutang
- **Engine FIFO saat simpan:**
  - Setiap baris dibuat sebagai batch baru di `detail_pembelian` dengan `sisa_stok_batch`
  - Kartu stok entri MASUK ditulis otomatis dengan saldo berjalan
  - `stok_sekarang` barang diperbarui

### 🏷️ Transaksi Penjualan
- Form master-detail serupa pembelian
- Auto-generate nomor faktur (format `PJ-YYYYMMDD-XXXX`)
- Pilih pelanggan opsional (dropdown dari master pelanggan)
- **Engine HPP FIFO saat simpan:**
  1. Validasi stok mencukupi dari batch aktif
  2. Hitung HPP per unit dari batch tertua (`getAktifBatch` → `hitungHppFifo`)
  3. Simpan header dengan `laba_kotor` terkalkulasi
  4. Per baris: simpan `detail_penjualan` dengan `hpp_satuan`
  5. Kurangi `sisa_stok_batch` pada batch yang dialokasikan (FIFO)
  6. Tulis kartu stok KELUAR dengan saldo berjalan
  7. Perbarui `stok_sekarang` barang

### 📋 Kartu Stok FIFO
- Buku besar persediaan perpetual — semua mutasi masuk & keluar
- Kolom: Tanggal, Barang, Jenis (Masuk/Keluar), Referensi faktur
- Kolom masuk: Qty & Nilai
- Kolom keluar: Qty & HPP (FIFO)
- Kolom saldo berjalan: Qty & Nilai
- Filter/cari berdasarkan nama barang atau nomor faktur

### 📈 Laporan Keuangan
- **Generator** laporan per bulan atau per tahun (pilih periode → Generate)
- **Laporan Laba Rugi:**
  - Pendapatan penjualan
  - HPP (FIFO)
  - Laba kotor + progress bar visual
  - Beban operasional
  - Laba bersih dengan warna indikator (hijau/merah)
- **Neraca Ringkas:**
  - Nilai persediaan akhir
  - Aktivitas periode (total pembelian, jumlah transaksi)
  - Gross margin % dan rasio HPP/Penjualan
- **Riwayat Laporan Tersimpan** — tabel semua periode yang pernah di-generate
- Laporan yang sudah ada di-update (bukan duplikat) jika generate ulang periode sama

### 🔍 Live Search dengan Debounce
- Semua halaman master & transaksi memiliki field pencarian
- **Debounce 280ms** — render hanya dipanggil setelah pengguna berhenti mengetik
- Reset otomatis ke halaman 1 saat query berubah
- Cakupan pencarian per halaman:
  - Barang: nama, kode
  - Supplier: nama, kode, kota
  - Pelanggan: nama, kode, telepon, kota
  - Pembelian: nomor faktur, nama supplier
  - Penjualan: nomor faktur
  - Kartu Stok: nama barang, nomor referensi

### 📄 Pagination
- Tersedia di semua halaman: Barang, Supplier, Pelanggan, Pembelian, Penjualan, Kartu Stok
- Opsi baris per halaman: **12 · 24 · 36 · 48**
- Navigasi: tombol ‹ prev, nomor halaman, next ›, dengan smart ellipsis (`…`) untuk banyak halaman
- Info: "X dari Y • halaman N/M"
- Pagination tidak ditampilkan jika semua data muat dalam satu halaman

### 📱 Progressive Web App (PWA)
- Installable di Android, iOS, dan desktop (Chrome/Edge)
- Service Worker via Workbox — caching strategi `NetworkFirst` untuk Appwrite API
- Precache semua aset statis (JS, CSS, HTML, ikon)
- Offline fallback untuk aset yang sudah di-cache
- Web App Manifest lengkap: nama, ikon, warna tema, `display: standalone`
- Custom ikon: "KJ" monogram dengan latar hijau forest (`#2d6a4f`) + aksen emas

### 🖥️ UI / UX
- **Sidebar navigasi** dengan label seksi: Utama, Master Data, Transaksi, Laporan
- Sidebar collapsible di mobile (hamburger menu + overlay)
- **Modal system** dua lapis:
  - Modal form (barang, supplier, pelanggan, pembelian, penjualan) dengan Batal/Simpan
  - Modal view detail transaksi (pembelian, penjualan) read-only dengan tombol Tutup
  - Klik overlay menutup modal
- **Toast notifications** — sukses (hijau) dan error (merah), auto-dismiss 3 detik
- Loading spinner untuk operasi async
- Tabel responsif: scroll horizontal di dalam elemen tabel saja (tidak mempengaruhi scroll halaman)
- `white-space:nowrap` pada semua kolom — data tidak dipaksa wrapping kecuali kolom nama (`.fm`)
- Hover effect pada baris tabel

---

## Cara Instalasi

### Prasyarat
- Node.js ≥ 18
- Akun [Appwrite Cloud](https://cloud.appwrite.io) atau Appwrite self-hosted

### Langkah

```bash
# 1. Clone / copy folder project
cd karya-jaya-pwa-v3

# 2. Install dependensi
npm install

# 3. Konfigurasi Appwrite (lihat bagian berikutnya)
# Edit src/main.js baris 16-18

# 4. Jalankan development server
npm run dev

# 5. Build untuk production
npm run build

# 6. Preview build
npm run preview
```

---

## Konfigurasi Appwrite

### 1. Buat Project di Appwrite Cloud

Masuk ke [cloud.appwrite.io](https://cloud.appwrite.io), buat project baru, catat **Project ID**.

### 2. Buat Database

Buat database dengan ID: `karya_jaya_db`

### 3. Buat Koleksi

Jalankan script inisialisasi (jika tersedia: `init.cjs`) atau buat koleksi secara manual sesuai skema di bagian [Struktur Database](#struktur-database).

Pastikan setiap koleksi memiliki **permission** yang sesuai untuk authenticated users.

### 4. Aktifkan Auth

Di Appwrite Console → Auth → Settings, aktifkan provider **Email/Password**.

### 5. Konfigurasi Environment

Salin `.env.example` menjadi `.env` lalu isi nilai yang sesuai:

```bash
cp .env.example .env
```

```env
VITE_APPWRITE_ENDPOINT=https://cloud.appwrite.io/v1
VITE_APPWRITE_PROJECT_ID=your_project_id_here
VITE_APPWRITE_DATABASE_ID=karya_jaya_db
```

> **Catatan:** Semua variabel harus diawali `VITE_` agar bisa diakses di kode melalui `import.meta.env`. File `.env` **jangan di-commit** ke version control — tambahkan ke `.gitignore`. Gunakan `.env.example` sebagai template.

### 6. Tambahkan Web Platform

Di Appwrite Console → Project Settings → Platforms, tambahkan platform **Web** dengan hostname:
- `localhost` (untuk development)
- Domain production Anda

---

## Script NPM

| Script | Perintah | Keterangan |
|---|---|---|
| `dev` | `npm run dev` | Jalankan dev server dengan HMR di `localhost:5173` |
| `build` | `npm run build` | Build production ke folder `dist/` |
| `preview` | `npm run preview` | Preview hasil build production secara lokal |

---

## Catatan Teknis

### Type Safety Appwrite
Appwrite menolak nilai float pada kolom bertipe Integer. Seluruh data numerik diproses melalui helper:

```js
const ri = n => Math.round(Number(n) || 0)        // Integer: stok, qty
const rf = n => Math.round((Number(n)||0)*100)/100 // Float 2 desimal: harga, nilai
```

### Algoritma FIFO
1. Saat **pembelian** → buat batch baru dengan `sisa_stok_batch = jumlah_masuk`
2. Saat **penjualan** → ambil batch aktif diurutkan `tanggal_masuk ASC` (tertua lebih dulu)
3. Alokasikan qty dari batch tertua, kurangi `sisa_stok_batch`
4. HPP per unit = weighted average dari batch yang dialokasikan
5. Batch dengan `sisa_stok_batch = 0` tidak lagi dimunculkan

### Render Architecture
Untuk mencegah flicker saat operasi dalam modal (tambah baris, hapus baris):
- Modal dirender dalam `<div id="modal-root">` yang terpisah dari shell
- `renderModalOnly()` hanya update `modal-root.innerHTML` tanpa menyentuh sidebar atau halaman
- `attachModalEvents()` di-bind ulang setiap kali modal dirender

---

*Dikembangkan untuk Peternakan Karya Jaya — Sistem Informasi Akuntansi Inventory berbasis FIFO.*