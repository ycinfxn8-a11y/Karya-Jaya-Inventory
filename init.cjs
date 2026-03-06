/**
 * Appwrite Database Schema Initialization
 * Sistem Informasi Akuntansi Inventory - Metode FIFO
 * Peternakan Karya Jaya, Gedong Patean Kendal
 *
 * Jalankan file ini dengan: node init.cjs
 * Pastikan sudah menginstall: npm install node-appwrite
 */

const sdk = require("node-appwrite");

// ─── KONFIGURASI ────────────────────────────────────────────────────────────
const APPWRITE_ENDPOINT = "https://cloud.appwrite.io/v1"; // ganti jika self-hosted
const APPWRITE_PROJECT_ID = "YOUR_PROJECT_ID";
const APPWRITE_API_KEY = "YOUR_API_KEY";
const DATABASE_ID = "karya_jaya_db";
const DATABASE_NAME = "Karya Jaya Inventory DB";

// ─── COLLECTION IDs ─────────────────────────────────────────────────────────
const COLLECTIONS = {
  BARANG: "barang",
  SUPPLIER: "supplier",
  PELANGGAN: "pelanggan",
  PEMBELIAN: "pembelian",
  DETAIL_PEMBELIAN: "detail_pembelian",
  PENJUALAN: "penjualan",
  DETAIL_PENJUALAN: "detail_penjualan",
  KARTU_STOK_FIFO: "kartu_stok_fifo",
  LAPORAN_KEUANGAN: "laporan_keuangan",
};

// ─── INISIALISASI CLIENT ─────────────────────────────────────────────────────
const client = new sdk.Client()
  .setEndpoint(APPWRITE_ENDPOINT)
  .setProject(APPWRITE_PROJECT_ID)
  .setKey(APPWRITE_API_KEY);

const databases = new sdk.Databases(client);

// ─── HELPER ──────────────────────────────────────────────────────────────────
async function createCollectionSafe(dbId, colId, colName, permissions = []) {
  try {
    const col = await databases.createCollection(
      dbId,
      colId,
      colName,
      permissions
    );
    console.log(`  ✅ Collection dibuat: ${colName} (${colId})`);
    return col;
  } catch (e) {
    if (e.code === 409) {
      console.log(`  ⚠️  Collection sudah ada: ${colName}`);
    } else {
      console.error(`  ❌ Gagal membuat collection ${colName}:`, e.message);
      throw e;
    }
  }
}

async function addAttr(fn, label) {
  try {
    await fn();
    console.log(`    + Atribut: ${label}`);
  } catch (e) {
    if (e.code === 409) {
      console.log(`    ~ Sudah ada: ${label}`);
    } else {
      console.error(`    ✗ Gagal: ${label} —`, e.message);
    }
  }
}

// Tunggu agar Appwrite selesai memproses atribut sebelumnya
const delay = (ms) => new Promise((res) => setTimeout(res, ms));

// ─── MAIN ─────────────────────────────────────────────────────────────────────
async function main() {
  console.log("=".repeat(60));
  console.log(" Inisialisasi Database Appwrite - Peternakan Karya Jaya");
  console.log("=".repeat(60));

  // 1. Buat Database
  try {
    await databases.create(DATABASE_ID, DATABASE_NAME);
    console.log(`\n✅ Database dibuat: ${DATABASE_NAME}`);
  } catch (e) {
    if (e.code === 409) {
      console.log(`\n⚠️  Database sudah ada: ${DATABASE_NAME}`);
    } else {
      throw e;
    }
  }

  // ═══════════════════════════════════════════════════════════
  // COLLECTION 1: BARANG
  // Menyimpan master data barang (jagung, katul, konsentrat, dll)
  // ═══════════════════════════════════════════════════════════
  console.log("\n📦 [1/9] Membuat collection: BARANG");
  await createCollectionSafe(DATABASE_ID, COLLECTIONS.BARANG, "Barang", [
    sdk.Permission.read(sdk.Role.any()),
    sdk.Permission.create(sdk.Role.users()),
    sdk.Permission.update(sdk.Role.users()),
    sdk.Permission.delete(sdk.Role.users()),
  ]);
  await delay(500);

  await addAttr(
    () =>
      databases.createStringAttribute(
        DATABASE_ID,
        COLLECTIONS.BARANG,
        "kode_barang",
        20,
        true
      ),
    "kode_barang (string, required)"
  );
  await addAttr(
    () =>
      databases.createStringAttribute(
        DATABASE_ID,
        COLLECTIONS.BARANG,
        "nama_barang",
        100,
        true
      ),
    "nama_barang (string, required)"
  );
  await addAttr(
    () =>
      databases.createStringAttribute(
        DATABASE_ID,
        COLLECTIONS.BARANG,
        "satuan",
        20,
        true
      ),
    "satuan (string, required) — contoh: Kg, Liter, Pcs"
  );
  await addAttr(
    () =>
      databases.createFloatAttribute(
        DATABASE_ID,
        COLLECTIONS.BARANG,
        "stok_awal",
        false,
        0
      ),
    "stok_awal (float, default 0) — stok ideal/target minimum, boleh desimal"
  );
  await addAttr(
    () =>
      databases.createFloatAttribute(
        DATABASE_ID,
        COLLECTIONS.BARANG,
        "stok_sekarang",
        false,
        0
      ),
    "stok_sekarang (float, default 0) — diperbarui otomatis oleh engine FIFO"
  );
  await addAttr(
    () =>
      databases.createFloatAttribute(
        DATABASE_ID,
        COLLECTIONS.BARANG,
        "harga_jual",
        false,
        0
      ),
    "harga_jual (float)"
  );
  await addAttr(
    () =>
      databases.createStringAttribute(
        DATABASE_ID,
        COLLECTIONS.BARANG,
        "kategori",
        50,
        false
      ),
    "kategori (string) — contoh: Pakan, Obat, Suplemen"
  );
  await addAttr(
    () =>
      databases.createStringAttribute(
        DATABASE_ID,
        COLLECTIONS.BARANG,
        "keterangan",
        255,
        false
      ),
    "keterangan (string)"
  );
  await addAttr(
    () =>
      databases.createBooleanAttribute(
        DATABASE_ID,
        COLLECTIONS.BARANG,
        "aktif",
        false,
        true
      ),
    "aktif (boolean, default true)"
  );

  // Index unik untuk kode_barang
  await delay(1000);
  try {
    await databases.createIndex(
      DATABASE_ID,
      COLLECTIONS.BARANG,
      "idx_kode_barang",
      "unique",
      ["kode_barang"]
    );
    console.log("    + Index unik: kode_barang");
  } catch (e) {
    console.log("    ~ Index kode_barang sudah ada atau gagal:", e.message);
  }

  // ═══════════════════════════════════════════════════════════
  // COLLECTION 2: SUPPLIER
  // ═══════════════════════════════════════════════════════════
  console.log("\n🏭 [2/9] Membuat collection: SUPPLIER");
  await createCollectionSafe(DATABASE_ID, COLLECTIONS.SUPPLIER, "Supplier", [
    sdk.Permission.read(sdk.Role.users()),
    sdk.Permission.create(sdk.Role.users()),
    sdk.Permission.update(sdk.Role.users()),
    sdk.Permission.delete(sdk.Role.users()),
  ]);
  await delay(500);

  await addAttr(
    () =>
      databases.createStringAttribute(
        DATABASE_ID,
        COLLECTIONS.SUPPLIER,
        "kode_supplier",
        20,
        true
      ),
    "kode_supplier"
  );
  await addAttr(
    () =>
      databases.createStringAttribute(
        DATABASE_ID,
        COLLECTIONS.SUPPLIER,
        "nama_supplier",
        100,
        true
      ),
    "nama_supplier"
  );
  await addAttr(
    () =>
      databases.createStringAttribute(
        DATABASE_ID,
        COLLECTIONS.SUPPLIER,
        "alamat",
        255,
        false
      ),
    "alamat"
  );
  await addAttr(
    () =>
      databases.createStringAttribute(
        DATABASE_ID,
        COLLECTIONS.SUPPLIER,
        "telepon",
        20,
        false
      ),
    "telepon"
  );
  await addAttr(
    () =>
      databases.createStringAttribute(
        DATABASE_ID,
        COLLECTIONS.SUPPLIER,
        "email",
        100,
        false
      ),
    "email"
  );
  await addAttr(
    () =>
      databases.createStringAttribute(
        DATABASE_ID,
        COLLECTIONS.SUPPLIER,
        "nama_kontak",
        100,
        false
      ),
    "nama_kontak (PIC supplier)"
  );
  await addAttr(
    () =>
      databases.createStringAttribute(
        DATABASE_ID,
        COLLECTIONS.SUPPLIER,
        "kota",
        100,
        false
      ),
    "kota"
  );
  await addAttr(
    () =>
      databases.createStringAttribute(
        DATABASE_ID,
        COLLECTIONS.SUPPLIER,
        "keterangan",
        255,
        false
      ),
    "keterangan"
  );
  await addAttr(
    () =>
      databases.createBooleanAttribute(
        DATABASE_ID,
        COLLECTIONS.SUPPLIER,
        "aktif",
        false,
        true
      ),
    "aktif (boolean, default true)"
  );

  // ═══════════════════════════════════════════════════════════
  // COLLECTION 3: PELANGGAN
  // ═══════════════════════════════════════════════════════════
  console.log("\n👤 [3/9] Membuat collection: PELANGGAN");
  await createCollectionSafe(
    DATABASE_ID,
    COLLECTIONS.PELANGGAN,
    "Pelanggan",
    [
      sdk.Permission.read(sdk.Role.users()),
      sdk.Permission.create(sdk.Role.users()),
      sdk.Permission.update(sdk.Role.users()),
      sdk.Permission.delete(sdk.Role.users()),
    ]
  );
  await delay(500);

  await addAttr(
    () =>
      databases.createStringAttribute(
        DATABASE_ID,
        COLLECTIONS.PELANGGAN,
        "kode_pelanggan",
        20,
        true
      ),
    "kode_pelanggan"
  );
  await addAttr(
    () =>
      databases.createStringAttribute(
        DATABASE_ID,
        COLLECTIONS.PELANGGAN,
        "nama_pelanggan",
        100,
        true
      ),
    "nama_pelanggan"
  );
  await addAttr(
    () =>
      databases.createStringAttribute(
        DATABASE_ID,
        COLLECTIONS.PELANGGAN,
        "alamat",
        255,
        false
      ),
    "alamat"
  );
  await addAttr(
    () =>
      databases.createStringAttribute(
        DATABASE_ID,
        COLLECTIONS.PELANGGAN,
        "telepon",
        20,
        false
      ),
    "telepon"
  );
  await addAttr(
    () =>
      databases.createStringAttribute(
        DATABASE_ID,
        COLLECTIONS.PELANGGAN,
        "email",
        100,
        false
      ),
    "email"
  );
  await addAttr(
    () =>
      databases.createStringAttribute(
        DATABASE_ID,
        COLLECTIONS.PELANGGAN,
        "kota",
        100,
        false
      ),
    "kota"
  );
  await addAttr(
    () =>
      databases.createStringAttribute(
        DATABASE_ID,
        COLLECTIONS.PELANGGAN,
        "jenis",
        30,
        false,
        "Perorangan"
      ),
    "jenis (Perorangan/Perusahaan/Reseller/Lainnya, default Perorangan)"
  );
  await addAttr(
    () =>
      databases.createStringAttribute(
        DATABASE_ID,
        COLLECTIONS.PELANGGAN,
        "keterangan",
        255,
        false
      ),
    "keterangan"
  );
  await addAttr(
    () =>
      databases.createBooleanAttribute(
        DATABASE_ID,
        COLLECTIONS.PELANGGAN,
        "aktif",
        false,
        true
      ),
    "aktif (boolean, default true)"
  );

  // ═══════════════════════════════════════════════════════════
  // COLLECTION 4: PEMBELIAN (Header transaksi pembelian)
  // ═══════════════════════════════════════════════════════════
  console.log("\n🛒 [4/9] Membuat collection: PEMBELIAN");
  await createCollectionSafe(
    DATABASE_ID,
    COLLECTIONS.PEMBELIAN,
    "Pembelian",
    [
      sdk.Permission.read(sdk.Role.users()),
      sdk.Permission.create(sdk.Role.users()),
      sdk.Permission.update(sdk.Role.users()),
      sdk.Permission.delete(sdk.Role.users()),
    ]
  );
  await delay(500);

  await addAttr(
    () =>
      databases.createStringAttribute(
        DATABASE_ID,
        COLLECTIONS.PEMBELIAN,
        "no_pembelian",
        30,
        true
      ),
    "no_pembelian (nomor faktur)"
  );
  await addAttr(
    () =>
      databases.createDatetimeAttribute(
        DATABASE_ID,
        COLLECTIONS.PEMBELIAN,
        "tanggal_pembelian",
        true
      ),
    "tanggal_pembelian (datetime)"
  );
  await addAttr(
    () =>
      databases.createStringAttribute(
        DATABASE_ID,
        COLLECTIONS.PEMBELIAN,
        "supplier_id",
        36,
        true
      ),
    "supplier_id (relasi ke Supplier)"
  );
  await addAttr(
    () =>
      databases.createFloatAttribute(
        DATABASE_ID,
        COLLECTIONS.PEMBELIAN,
        "total_pembelian",
        true
      ),
    "total_pembelian (float)"
  );
  await addAttr(
    () =>
      databases.createStringAttribute(
        DATABASE_ID,
        COLLECTIONS.PEMBELIAN,
        "status",
        20,
        false,
        "lunas"
      ),
    "status (lunas/hutang)"
  );
  await addAttr(
    () =>
      databases.createStringAttribute(
        DATABASE_ID,
        COLLECTIONS.PEMBELIAN,
        "keterangan",
        255,
        false
      ),
    "keterangan"
  );

  // ═══════════════════════════════════════════════════════════
  // COLLECTION 5: DETAIL_PEMBELIAN
  // Tiap baris = 1 barang dalam 1 transaksi pembelian
  // Digunakan untuk mencatat batch/lot FIFO (harga per batch)
  // ═══════════════════════════════════════════════════════════
  console.log("\n📋 [5/9] Membuat collection: DETAIL_PEMBELIAN");
  await createCollectionSafe(
    DATABASE_ID,
    COLLECTIONS.DETAIL_PEMBELIAN,
    "Detail Pembelian",
    [
      sdk.Permission.read(sdk.Role.users()),
      sdk.Permission.create(sdk.Role.users()),
      sdk.Permission.update(sdk.Role.users()),
      sdk.Permission.delete(sdk.Role.users()),
    ]
  );
  await delay(500);

  await addAttr(
    () =>
      databases.createStringAttribute(
        DATABASE_ID,
        COLLECTIONS.DETAIL_PEMBELIAN,
        "pembelian_id",
        36,
        true
      ),
    "pembelian_id (relasi ke Pembelian)"
  );
  await addAttr(
    () =>
      databases.createStringAttribute(
        DATABASE_ID,
        COLLECTIONS.DETAIL_PEMBELIAN,
        "barang_id",
        36,
        true
      ),
    "barang_id (relasi ke Barang)"
  );
  await addAttr(
    () =>
      databases.createFloatAttribute(
        DATABASE_ID,
        COLLECTIONS.DETAIL_PEMBELIAN,
        "jumlah_masuk",
        true
      ),
    "jumlah_masuk (float — qty yang dibeli, boleh desimal)"
  );
  await addAttr(
    () =>
      databases.createFloatAttribute(
        DATABASE_ID,
        COLLECTIONS.DETAIL_PEMBELIAN,
        "harga_beli_satuan",
        true
      ),
    "harga_beli_satuan (harga per unit saat pembelian)"
  );
  await addAttr(
    () =>
      databases.createFloatAttribute(
        DATABASE_ID,
        COLLECTIONS.DETAIL_PEMBELIAN,
        "subtotal",
        true
      ),
    "subtotal = jumlah_masuk * harga_beli_satuan"
  );
  // *** Kunci FIFO: sisa stok dari batch ini yang belum terjual ***
  await addAttr(
    () =>
      databases.createFloatAttribute(
        DATABASE_ID,
        COLLECTIONS.DETAIL_PEMBELIAN,
        "sisa_stok_batch",
        false,
        0
      ),
    "sisa_stok_batch (float — FIFO: sisa dari batch ini, awalnya = jumlah_masuk)"
  );
  await addAttr(
    () =>
      databases.createDatetimeAttribute(
        DATABASE_ID,
        COLLECTIONS.DETAIL_PEMBELIAN,
        "tanggal_masuk",
        false
      ),
    "tanggal_masuk (untuk urutan FIFO)"
  );

  // ═══════════════════════════════════════════════════════════
  // COLLECTION 6: PENJUALAN (Header transaksi penjualan)
  // ═══════════════════════════════════════════════════════════
  console.log("\n💰 [6/9] Membuat collection: PENJUALAN");
  await createCollectionSafe(
    DATABASE_ID,
    COLLECTIONS.PENJUALAN,
    "Penjualan",
    [
      sdk.Permission.read(sdk.Role.users()),
      sdk.Permission.create(sdk.Role.users()),
      sdk.Permission.update(sdk.Role.users()),
      sdk.Permission.delete(sdk.Role.users()),
    ]
  );
  await delay(500);

  await addAttr(
    () =>
      databases.createStringAttribute(
        DATABASE_ID,
        COLLECTIONS.PENJUALAN,
        "no_penjualan",
        30,
        true
      ),
    "no_penjualan (nomor faktur)"
  );
  await addAttr(
    () =>
      databases.createDatetimeAttribute(
        DATABASE_ID,
        COLLECTIONS.PENJUALAN,
        "tanggal_penjualan",
        true
      ),
    "tanggal_penjualan"
  );
  await addAttr(
    () =>
      databases.createStringAttribute(
        DATABASE_ID,
        COLLECTIONS.PENJUALAN,
        "pelanggan_id",
        36,
        false
      ),
    "pelanggan_id (relasi ke Pelanggan, opsional)"
  );
  await addAttr(
    () =>
      databases.createFloatAttribute(
        DATABASE_ID,
        COLLECTIONS.PENJUALAN,
        "total_harga_jual",
        true
      ),
    "total_harga_jual"
  );
  await addAttr(
    () =>
      databases.createFloatAttribute(
        DATABASE_ID,
        COLLECTIONS.PENJUALAN,
        "total_harga_pokok",
        true
      ),
    "total_harga_pokok (HPP, dihitung dari FIFO)"
  );
  await addAttr(
    () =>
      databases.createFloatAttribute(
        DATABASE_ID,
        COLLECTIONS.PENJUALAN,
        "laba_kotor",
        false
      ),
    "laba_kotor = total_harga_jual - total_harga_pokok"
  );
  await addAttr(
    () =>
      databases.createStringAttribute(
        DATABASE_ID,
        COLLECTIONS.PENJUALAN,
        "keterangan",
        255,
        false
      ),
    "keterangan"
  );

  // ═══════════════════════════════════════════════════════════
  // COLLECTION 7: DETAIL_PENJUALAN
  // ═══════════════════════════════════════════════════════════
  console.log("\n📋 [7/9] Membuat collection: DETAIL_PENJUALAN");
  await createCollectionSafe(
    DATABASE_ID,
    COLLECTIONS.DETAIL_PENJUALAN,
    "Detail Penjualan",
    [
      sdk.Permission.read(sdk.Role.users()),
      sdk.Permission.create(sdk.Role.users()),
      sdk.Permission.update(sdk.Role.users()),
      sdk.Permission.delete(sdk.Role.users()),
    ]
  );
  await delay(500);

  await addAttr(
    () =>
      databases.createStringAttribute(
        DATABASE_ID,
        COLLECTIONS.DETAIL_PENJUALAN,
        "penjualan_id",
        36,
        true
      ),
    "penjualan_id (relasi ke Penjualan)"
  );
  await addAttr(
    () =>
      databases.createStringAttribute(
        DATABASE_ID,
        COLLECTIONS.DETAIL_PENJUALAN,
        "barang_id",
        36,
        true
      ),
    "barang_id (relasi ke Barang)"
  );
  await addAttr(
    () =>
      databases.createFloatAttribute(
        DATABASE_ID,
        COLLECTIONS.DETAIL_PENJUALAN,
        "jumlah_keluar",
        true
      ),
    "jumlah_keluar (float — qty terjual, boleh desimal)"
  );
  await addAttr(
    () =>
      databases.createFloatAttribute(
        DATABASE_ID,
        COLLECTIONS.DETAIL_PENJUALAN,
        "harga_jual_satuan",
        true
      ),
    "harga_jual_satuan"
  );
  await addAttr(
    () =>
      databases.createFloatAttribute(
        DATABASE_ID,
        COLLECTIONS.DETAIL_PENJUALAN,
        "hpp_satuan",
        true
      ),
    "hpp_satuan (HPP per unit dari FIFO)"
  );
  await addAttr(
    () =>
      databases.createFloatAttribute(
        DATABASE_ID,
        COLLECTIONS.DETAIL_PENJUALAN,
        "subtotal_jual",
        true
      ),
    "subtotal_jual = jumlah_keluar * harga_jual_satuan"
  );
  await addAttr(
    () =>
      databases.createFloatAttribute(
        DATABASE_ID,
        COLLECTIONS.DETAIL_PENJUALAN,
        "subtotal_hpp",
        true
      ),
    "subtotal_hpp = jumlah_keluar * hpp_satuan"
  );

  // ═══════════════════════════════════════════════════════════
  // COLLECTION 8: KARTU_STOK_FIFO
  // Kartu stok perpetual — mencatat setiap mutasi masuk/keluar
  // berdasarkan urutan FIFO. Ini adalah inti sistem FIFO.
  // ═══════════════════════════════════════════════════════════
  console.log("\n📊 [8/9] Membuat collection: KARTU_STOK_FIFO");
  await createCollectionSafe(
    DATABASE_ID,
    COLLECTIONS.KARTU_STOK_FIFO,
    "Kartu Stok FIFO",
    [
      sdk.Permission.read(sdk.Role.users()),
      sdk.Permission.create(sdk.Role.users()),
      sdk.Permission.update(sdk.Role.users()),
      sdk.Permission.delete(sdk.Role.users()),
    ]
  );
  await delay(500);

  await addAttr(
    () =>
      databases.createStringAttribute(
        DATABASE_ID,
        COLLECTIONS.KARTU_STOK_FIFO,
        "barang_id",
        36,
        true
      ),
    "barang_id"
  );
  await addAttr(
    () =>
      databases.createDatetimeAttribute(
        DATABASE_ID,
        COLLECTIONS.KARTU_STOK_FIFO,
        "tanggal",
        true
      ),
    "tanggal transaksi"
  );
  await addAttr(
    () =>
      databases.createStringAttribute(
        DATABASE_ID,
        COLLECTIONS.KARTU_STOK_FIFO,
        "jenis",
        10,
        true
      ),
    "jenis: 'masuk' atau 'keluar'"
  );
  await addAttr(
    () =>
      databases.createStringAttribute(
        DATABASE_ID,
        COLLECTIONS.KARTU_STOK_FIFO,
        "referensi_id",
        36,
        false
      ),
    "referensi_id (id pembelian atau penjualan)"
  );
  await addAttr(
    () =>
      databases.createStringAttribute(
        DATABASE_ID,
        COLLECTIONS.KARTU_STOK_FIFO,
        "referensi_no",
        30,
        false
      ),
    "referensi_no (no faktur pembelian/penjualan)"
  );
  // Kolom MASUK
  await addAttr(
    () =>
      databases.createFloatAttribute(
        DATABASE_ID,
        COLLECTIONS.KARTU_STOK_FIFO,
        "masuk_qty",
        false,
        0
      ),
    "masuk_qty (float)"
  );
  await addAttr(
    () =>
      databases.createFloatAttribute(
        DATABASE_ID,
        COLLECTIONS.KARTU_STOK_FIFO,
        "masuk_harga",
        false,
        0
      ),
    "masuk_harga (harga satuan)"
  );
  await addAttr(
    () =>
      databases.createFloatAttribute(
        DATABASE_ID,
        COLLECTIONS.KARTU_STOK_FIFO,
        "masuk_total",
        false,
        0
      ),
    "masuk_total"
  );
  // Kolom KELUAR
  await addAttr(
    () =>
      databases.createFloatAttribute(
        DATABASE_ID,
        COLLECTIONS.KARTU_STOK_FIFO,
        "keluar_qty",
        false,
        0
      ),
    "keluar_qty (float)"
  );
  await addAttr(
    () =>
      databases.createFloatAttribute(
        DATABASE_ID,
        COLLECTIONS.KARTU_STOK_FIFO,
        "keluar_harga",
        false,
        0
      ),
    "keluar_harga (HPP dari batch FIFO tertua)"
  );
  await addAttr(
    () =>
      databases.createFloatAttribute(
        DATABASE_ID,
        COLLECTIONS.KARTU_STOK_FIFO,
        "keluar_total",
        false,
        0
      ),
    "keluar_total"
  );
  // Kolom SALDO (saldo berjalan)
  await addAttr(
    () =>
      databases.createFloatAttribute(
        DATABASE_ID,
        COLLECTIONS.KARTU_STOK_FIFO,
        "saldo_qty",
        false,
        0
      ),
    "saldo_qty (float — stok setelah transaksi)"
  );
  await addAttr(
    () =>
      databases.createFloatAttribute(
        DATABASE_ID,
        COLLECTIONS.KARTU_STOK_FIFO,
        "saldo_nilai",
        false,
        0
      ),
    "saldo_nilai (nilai persediaan setelah transaksi)"
  );

  // Index untuk query kartu stok per barang, urut tanggal
  await delay(1000);
  try {
    await databases.createIndex(
      DATABASE_ID,
      COLLECTIONS.KARTU_STOK_FIFO,
      "idx_barang_tanggal",
      "key",
      ["barang_id", "tanggal"]
    );
    console.log("    + Index: barang_id + tanggal");
  } catch (e) {
    console.log("    ~ Index sudah ada:", e.message);
  }

  // ═══════════════════════════════════════════════════════════
  // COLLECTION 9: LAPORAN_KEUANGAN
  // Snapshot laporan bulanan/tahunan (L/R, Neraca ringkas)
  // ═══════════════════════════════════════════════════════════
  console.log("\n📑 [9/9] Membuat collection: LAPORAN_KEUANGAN");
  await createCollectionSafe(
    DATABASE_ID,
    COLLECTIONS.LAPORAN_KEUANGAN,
    "Laporan Keuangan",
    [
      sdk.Permission.read(sdk.Role.users()),
      sdk.Permission.create(sdk.Role.users()),
      sdk.Permission.update(sdk.Role.users()),
      sdk.Permission.delete(sdk.Role.users()),
    ]
  );
  await delay(500);

  await addAttr(
    () =>
      databases.createStringAttribute(
        DATABASE_ID,
        COLLECTIONS.LAPORAN_KEUANGAN,
        "periode",
        7,
        true
      ),
    "periode (contoh: 2025-03)"
  );
  await addAttr(
    () =>
      databases.createStringAttribute(
        DATABASE_ID,
        COLLECTIONS.LAPORAN_KEUANGAN,
        "jenis_laporan",
        30,
        true
      ),
    "jenis_laporan: laba_rugi / neraca / stok_akhir"
  );
  await addAttr(
    () =>
      databases.createFloatAttribute(
        DATABASE_ID,
        COLLECTIONS.LAPORAN_KEUANGAN,
        "total_penjualan",
        false,
        0
      ),
    "total_penjualan"
  );
  await addAttr(
    () =>
      databases.createFloatAttribute(
        DATABASE_ID,
        COLLECTIONS.LAPORAN_KEUANGAN,
        "hpp",
        false,
        0
      ),
    "hpp (harga pokok penjualan)"
  );
  await addAttr(
    () =>
      databases.createFloatAttribute(
        DATABASE_ID,
        COLLECTIONS.LAPORAN_KEUANGAN,
        "laba_kotor",
        false,
        0
      ),
    "laba_kotor = total_penjualan - hpp"
  );
  await addAttr(
    () =>
      databases.createFloatAttribute(
        DATABASE_ID,
        COLLECTIONS.LAPORAN_KEUANGAN,
        "beban_operasional",
        false,
        0
      ),
    "beban_operasional"
  );
  await addAttr(
    () =>
      databases.createFloatAttribute(
        DATABASE_ID,
        COLLECTIONS.LAPORAN_KEUANGAN,
        "laba_bersih",
        false,
        0
      ),
    "laba_bersih = laba_kotor - beban_operasional"
  );
  await addAttr(
    () =>
      databases.createFloatAttribute(
        DATABASE_ID,
        COLLECTIONS.LAPORAN_KEUANGAN,
        "nilai_persediaan_akhir",
        false,
        0
      ),
    "nilai_persediaan_akhir (dari kartu stok FIFO)"
  );
  await addAttr(
    () =>
      databases.createFloatAttribute(
        DATABASE_ID,
        COLLECTIONS.LAPORAN_KEUANGAN,
        "total_pembelian",
        false,
        0
      ),
    "total_pembelian (total nilai pembelian periode ini)"
  );
  await addAttr(
    () =>
      databases.createIntegerAttribute(
        DATABASE_ID,
        COLLECTIONS.LAPORAN_KEUANGAN,
        "jumlah_transaksi_jual",
        false,
        0
      ),
    "jumlah_transaksi_jual (integer)"
  );
  await addAttr(
    () =>
      databases.createIntegerAttribute(
        DATABASE_ID,
        COLLECTIONS.LAPORAN_KEUANGAN,
        "jumlah_transaksi_beli",
        false,
        0
      ),
    "jumlah_transaksi_beli (integer)"
  );
  await addAttr(
    () =>
      databases.createStringAttribute(
        DATABASE_ID,
        COLLECTIONS.LAPORAN_KEUANGAN,
        "dibuat_oleh",
        100,
        false
      ),
    "dibuat_oleh"
  );
  await addAttr(
    () =>
      databases.createDatetimeAttribute(
        DATABASE_ID,
        COLLECTIONS.LAPORAN_KEUANGAN,
        "tanggal_dibuat",
        false
      ),
    "tanggal_dibuat"
  );

  // ─── SELESAI ───────────────────────────────────────────────
  console.log("\n" + "=".repeat(60));
  console.log(" ✅ Inisialisasi database selesai!");
  console.log("=".repeat(60));
  console.log(`
📌 RINGKASAN SKEMA DATABASE
─────────────────────────────────────────────────
 1. barang            → Master data barang/pakan
 2. supplier          → Master data pemasok
 3. pelanggan         → Master data pelanggan
 4. pembelian         → Header transaksi pembelian
 5. detail_pembelian  → Detail + tracking batch FIFO
 6. penjualan         → Header transaksi penjualan
 7. detail_penjualan  → Detail + HPP FIFO per item
 8. kartu_stok_fifo   → Kartu persediaan perpetual
 9. laporan_keuangan  → Snapshot laporan keuangan
─────────────────────────────────────────────────
 ⚡ Alur FIFO:
    Pembelian → detail_pembelian (batch + sisa_stok_batch)
    Penjualan → kurangi sisa_stok_batch tertua lebih dulu
    kartu_stok_fifo mencatat setiap mutasi dengan saldo
─────────────────────────────────────────────────
`);
}

main().catch((err) => {
  console.error("\n❌ Fatal Error:", err);
  process.exit(1);
});
