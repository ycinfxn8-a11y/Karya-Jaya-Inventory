// ============================================================
//  KARYA JAYA INVENTORY — main.js  (v3)
//  Vite + Vanilla JS + Appwrite
//
//  BARU di v3:
//  ▸ Engine FIFO otomatis saat pembelian & penjualan
//  ▸ Kartu Stok terisi otomatis (masuk & keluar per batch)
//  ▸ HPP per unit dihitung dari batch FIFO tertua
//  ▸ Laporan Keuangan: Laba Rugi + Neraca + per periode
//  ▸ Generate laporan manual per bulan/tahun
// ============================================================

import { Client, Account, Databases, Query, ID } from 'appwrite'

// ─── CONFIG ──────────────────────────────────────────────────
const APPWRITE_ENDPOINT = import.meta.env.VITE_APPWRITE_ENDPOINT
const APPWRITE_PROJECT  = import.meta.env.VITE_APPWRITE_PROJECT_ID
const DB                = import.meta.env.VITE_APPWRITE_DATABASE_ID

const C = {
  BARANG           : 'barang',
  SUPPLIER         : 'supplier',
  PELANGGAN        : 'pelanggan',
  PEMBELIAN        : 'pembelian',
  DETAIL_PEMBELIAN : 'detail_pembelian',
  PENJUALAN        : 'penjualan',
  DETAIL_PENJUALAN : 'detail_penjualan',
  KARTU_STOK       : 'kartu_stok_fifo',
  LAPORAN          : 'laporan_keuangan',
}

const client  = new Client().setEndpoint(APPWRITE_ENDPOINT).setProject(APPWRITE_PROJECT)
const account = new Account(client)
const db      = new Databases(client)

// ─── STATE ───────────────────────────────────────────────────
let S = {
  user    : null,
  page    : 'login',
  loading : false,
  toast   : null,
  sidebar : false,
  search  : '',
  modal   : null,
  draft   : null,
  resetParams : null,
  pg      : 1,          // halaman aktif (reset tiap ganti page/search)
  perPage : 12,         // baris per halaman
  laporanFilter : { tahun: new Date().getFullYear(), bulan: '' },
  data: {
    barang:[], supplier:[], pelanggan:[],
    pembelian:[], penjualan:[],
    kartuStok:[], laporan:[],
    dashStats: null,
  },
}

// ─── ROUTER ──────────────────────────────────────────────────
const go = (page) => {
  S.page = page; S.sidebar = false; S.search = ''; S.pg = 1
  S.modal = null; S.draft = null
  render()
  ;({
    dashboard : loadDashboard,
    barang    : loadBarang,
    supplier  : loadSupplier,
    pelanggan : loadPelanggan,
    pembelian : loadPembelian,
    penjualan : loadPenjualan,
    stok      : loadKartuStok,
    laporan   : loadLaporan,
  })[page]?.()
  window.scrollTo(0, 0)
}

// ─── TOAST / BUSY ────────────────────────────────────────────
const toast = (msg, type = 'ok') => {
  S.toast = { msg, type }; render()
  setTimeout(() => { S.toast = null; render() }, 3800)
}
const busy = (v) => { S.loading = v; render() }

// ─── AUTH ────────────────────────────────────────────────────
const checkSession = async () => {
  // Deteksi link reset password dari email Appwrite (?userId=…&secret=…)
  const params = new URLSearchParams(location.search)
  const userId = params.get('userId')
  const secret = params.get('secret')
  if (userId && secret) {
    S.resetParams = { userId, secret }
    S.page = 'reset'
    render()
    return
  }
  try   { S.user = await account.get(); go('dashboard') }
  catch { go('login') }
}
const login = async (email, pass) => {
  busy(true)
  try {
    await account.createEmailPasswordSession(email, pass)
    S.user = await account.get()
    toast(`Selamat datang, ${S.user.name || S.user.email}!`)
    go('dashboard')
  } catch(e) { toast(e.message || 'Login gagal.', 'err') }
  finally { busy(false) }
}
const logout = async () => {
  try { await account.deleteSession('current') } catch {}
  S.user = null; go('login'); toast('Berhasil keluar.')
}
const forgotPw = async (email) => {
  busy(true)
  try {
    await account.createRecovery(email, `${location.origin}`)
    toast('Link reset dikirim. Cek inbox Anda.'); go('login')
  } catch(e) { toast(e.message || 'Gagal mengirim email.', 'err') }
  finally { busy(false) }
}

const resetPw = async (userId, secret, pass, pass2) => {
  if (!pass || pass.length < 8) {
    toast('Password minimal 8 karakter.', 'err'); return
  }
  if (pass !== pass2) {
    toast('Konfirmasi password tidak cocok.', 'err'); return
  }
  busy(true)
  try {
    await account.updateRecovery(userId, secret, pass)
    toast('Password berhasil diubah! Silakan login.')
    // bersihkan query string lalu ke login
    history.replaceState(null, '', location.pathname)
    S.resetParams = null
    go('login')
  } catch(e) { toast(e.message || 'Gagal mengubah password.', 'err') }
  finally { busy(false) }
}

// ─── LOADERS ─────────────────────────────────────────────────
const loadDashboard = async () => {
  try {
    const [barang, beli, jual] = await Promise.all([
      db.listDocuments(DB, C.BARANG,    [Query.limit(200)]),
      db.listDocuments(DB, C.PEMBELIAN, [Query.orderDesc('$createdAt'), Query.limit(5)]),
      db.listDocuments(DB, C.PENJUALAN, [Query.orderDesc('$createdAt'), Query.limit(5)]),
    ])
    S.data.dashStats = {
      jumlahBarang   : barang.total,
      nilaiStok      : barang.documents.reduce((s,b)=>s+(b.stok_sekarang*(b.harga_jual||0)),0),
      totalPenjualan : jual.documents.reduce((s,p)=>s+(p.total_harga_jual||0),0),
      totalLaba      : jual.documents.reduce((s,p)=>s+(p.laba_kotor||0),0),
      recentBeli     : beli.documents,
      recentJual     : jual.documents,
    }; render()
  } catch(e) { toast('Gagal memuat dashboard.','err') }
}

const loadBarang = async () => {
  busy(true)
  try {
    const r = await db.listDocuments(DB, C.BARANG, [Query.orderAsc('nama_barang'), Query.limit(200)])
    S.data.barang = r.documents; render()
  } catch { toast('Gagal memuat barang.','err') } finally { busy(false) }
}

const loadSupplier = async () => {
  busy(true)
  try {
    const r = await db.listDocuments(DB, C.SUPPLIER, [Query.orderAsc('nama_supplier'), Query.limit(200)])
    S.data.supplier = r.documents; render()
  } catch { toast('Gagal memuat supplier.','err') } finally { busy(false) }
}

const loadPelanggan = async () => {
  busy(true)
  try {
    const r = await db.listDocuments(DB, C.PELANGGAN, [Query.orderAsc('nama_pelanggan'), Query.limit(200)])
    S.data.pelanggan = r.documents; render()
  } catch { toast('Gagal memuat pelanggan.','err') } finally { busy(false) }
}

const loadPembelian = async () => {
  busy(true)
  try {
    const [p, s, b] = await Promise.all([
      db.listDocuments(DB, C.PEMBELIAN, [Query.orderDesc('tanggal_pembelian'), Query.limit(200)]),
      db.listDocuments(DB, C.SUPPLIER,  [Query.orderAsc('nama_supplier'), Query.limit(200)]),
      db.listDocuments(DB, C.BARANG,    [Query.orderAsc('nama_barang'), Query.limit(200)]),
    ])
    S.data.pembelian = p.documents
    S.data.supplier  = s.documents
    S.data.barang    = b.documents; render()
  } catch { toast('Gagal memuat pembelian.','err') } finally { busy(false) }
}

const loadPenjualan = async () => {
  busy(true)
  try {
    const [p, b, pl] = await Promise.all([
      db.listDocuments(DB, C.PENJUALAN, [Query.orderDesc('tanggal_penjualan'), Query.limit(200)]),
      db.listDocuments(DB, C.BARANG,    [Query.orderAsc('nama_barang'), Query.limit(200)]),
      db.listDocuments(DB, C.PELANGGAN, [Query.orderAsc('nama_pelanggan'), Query.limit(200)]),
    ])
    S.data.penjualan = p.documents
    S.data.barang    = b.documents
    S.data.pelanggan = pl.documents; render()
  } catch { toast('Gagal memuat penjualan.','err') } finally { busy(false) }
}

const loadKartuStok = async () => {
  busy(true)
  try {
    const [ks, b] = await Promise.all([
      db.listDocuments(DB, C.KARTU_STOK, [Query.orderDesc('tanggal'), Query.limit(500)]),
      db.listDocuments(DB, C.BARANG,     [Query.orderAsc('nama_barang'), Query.limit(200)]),
    ])
    S.data.kartuStok = ks.documents
    S.data.barang    = b.documents; render()
  } catch { toast('Gagal memuat kartu stok.','err') } finally { busy(false) }
}

const loadLaporan = async () => {
  busy(true)
  try {
    const r = await db.listDocuments(DB, C.LAPORAN, [Query.orderDesc('periode'), Query.limit(120)])
    S.data.laporan = r.documents; render()
  } catch { toast('Gagal memuat laporan.','err') } finally { busy(false) }
}

const fetchDetailBeli = async (id) => {
  try {
    const r = await db.listDocuments(DB, C.DETAIL_PEMBELIAN,
      [Query.equal('pembelian_id', id), Query.limit(100)])
    return r.documents
  } catch { return [] }
}
const fetchDetailJual = async (id) => {
  try {
    const r = await db.listDocuments(DB, C.DETAIL_PENJUALAN,
      [Query.equal('penjualan_id', id), Query.limit(100)])
    return r.documents
  } catch { return [] }
}

// ─── FIFO ENGINE ─────────────────────────────────────────────
// Ambil semua batch pembelian suatu barang, urut tanggal_masuk ASC
// Kembalikan array batch dengan sisa_stok_batch > 0
const getAktifBatch = async (barangId) => {
  const r = await db.listDocuments(DB, C.DETAIL_PEMBELIAN, [
    Query.equal('barang_id', barangId),
    Query.greaterThan('sisa_stok_batch', 0),
    Query.orderAsc('tanggal_masuk'),
    Query.limit(200),
  ])
  return r.documents   // [ { $id, harga_beli_satuan, sisa_stok_batch, tanggal_masuk, ... } ]
}

// Hitung HPP FIFO untuk qty tertentu dari batch-batch aktif (read-only, tidak update DB)
// Return { hpp_total, hpp_satuan_rata, alokasi:[ {batchId, qty, harga} ] }
const hitungHppFifo = (batches, qtyDiminta) => {
  let sisa   = qtyDiminta
  let hppTotal = 0
  const alokasi = []

  for (const batch of batches) {
    if (sisa <= 0) break
    const diambil = Math.min(sisa, batch.sisa_stok_batch)
    hppTotal += diambil * batch.harga_beli_satuan
    alokasi.push({ batchId: batch.$id, qty: diambil, harga: batch.harga_beli_satuan })
    sisa -= diambil
  }

  const hppSatuan = qtyDiminta > 0 ? hppTotal / qtyDiminta : 0
  return { hpp_total: hppTotal, hpp_satuan_rata: hppSatuan, alokasi, kurang: sisa }
}

// Ambil saldo terakhir kartu stok suatu barang
const getSaldoTerakhir = async (barangId) => {
  try {
    const r = await db.listDocuments(DB, C.KARTU_STOK, [
      Query.equal('barang_id', barangId),
      Query.orderDesc('tanggal'),
      Query.limit(1),
    ])
    if (r.documents.length) {
      return {
        qty  : rf(r.documents[0].saldo_qty),
        nilai: rf(r.documents[0].saldo_nilai),
      }
    }
  } catch {}
  // fallback ke field barang
  const b = S.data.barang.find(x => x.$id === barangId)
  return { qty: rf(b?.stok_sekarang || 0), nilai: 0 }
}

// ─── SAVE PEMBELIAN ───────────────────────────────────────────
// Alur: header → detail_pembelian → kartu_stok (masuk) → update stok barang
const savePembelian = async () => {
  const d = S.draft
  if (!d) return
  if (!d.header.no_pembelian || !d.header.tanggal_pembelian) {
    toast('No. faktur & tanggal wajib diisi.', 'err'); return
  }
  if (!d.header.supplier_id) {
    toast('Supplier wajib dipilih.', 'err'); return
  }
  if (!d.rows.length || d.rows.some(r => !r.barang_id || !r.jumlah || !r.harga_satuan)) {
    toast('Lengkapi semua baris barang (pilih barang, qty & harga).', 'err'); return
  }

  busy(true)
  try {
    const tgl     = new Date(d.header.tanggal_pembelian).toISOString()
    const total   = rf(d.rows.reduce((s, r) => s + rf(rf(r.jumlah) * rf(r.harga_satuan)), 0))

    // 1. Simpan header pembelian
    const header = await db.createDocument(DB, C.PEMBELIAN, ID.unique(), {
      no_pembelian      : d.header.no_pembelian,
      tanggal_pembelian : tgl,
      supplier_id       : d.header.supplier_id || null,
      status            : d.header.status || 'lunas',
      keterangan        : d.header.keterangan || '',
      total_pembelian   : total,
    })

    // 2. Proses per baris secara berurutan (bukan Promise.all agar saldo berjalan benar)
    for (const row of d.rows) {
      const jumlah   = rf(row.jumlah)
      const harga    = rf(row.harga_satuan)
      const subtotal = rf(jumlah * harga)

      // 2a. Simpan detail_pembelian (batch FIFO baru)
      await db.createDocument(DB, C.DETAIL_PEMBELIAN, ID.unique(), {
        pembelian_id      : header.$id,
        barang_id         : row.barang_id,
        jumlah_masuk      : jumlah,
        harga_beli_satuan : harga,
        subtotal          : subtotal,
        sisa_stok_batch   : jumlah,   // awalnya penuh
        tanggal_masuk     : tgl,
      })

      // 2b. Baca saldo kartu stok terakhir
      const saldo = await getSaldoTerakhir(row.barang_id)
      const newQty   = rf(saldo.qty + jumlah)
      const newNilai = rf(saldo.nilai + subtotal)

      // 2c. Tulis baris kartu stok (MASUK)
      await db.createDocument(DB, C.KARTU_STOK, ID.unique(), {
        barang_id    : row.barang_id,
        tanggal      : tgl,
        jenis        : 'masuk',
        referensi_id : header.$id,
        referensi_no : d.header.no_pembelian,
        masuk_qty    : jumlah,
        masuk_harga  : harga,
        masuk_total  : subtotal,
        keluar_qty   : 0,
        keluar_harga : 0,
        keluar_total : 0,
        saldo_qty    : newQty,
        saldo_nilai  : newNilai,
      })

      // 2d. Update stok barang
      const barang = S.data.barang.find(b => b.$id === row.barang_id)
      await db.updateDocument(DB, C.BARANG, row.barang_id, {
        stok_sekarang: rf((barang?.stok_sekarang || 0) + jumlah),
      })
    }

    toast('Pembelian disimpan & kartu stok diperbarui!')
    S.modal = null; S.draft = null; loadPembelian()
  } catch(e) {
    console.error(e)
    toast(e.message || 'Gagal menyimpan pembelian.', 'err')
  } finally { busy(false) }
}

// ─── SAVE PENJUALAN ───────────────────────────────────────────
// Alur: validasi stok → HPP FIFO → header → detail_penjualan
//       → update sisa_stok_batch per batch → kartu_stok (keluar) → update stok barang
const savePenjualan = async () => {
  const d = S.draft
  if (!d) return
  if (!d.header.no_penjualan || !d.header.tanggal_penjualan) {
    toast('No. faktur & tanggal wajib diisi.', 'err'); return
  }
  if (!d.rows.length || d.rows.some(r => !r.barang_id || !r.jumlah || !r.harga_jual)) {
    toast('Lengkapi semua baris barang.', 'err'); return
  }

  busy(true)
  try {
    const tgl = new Date(d.header.tanggal_penjualan).toISOString()

    // --- Pra-validasi: cek stok & hitung HPP FIFO untuk semua baris ---
    const rencana = []   // { row, batches, alokasi, hpp_total, hpp_satuan_rata }
    for (const row of d.rows) {
      const batches = await getAktifBatch(row.barang_id)
      const { hpp_total, hpp_satuan_rata, alokasi, kurang } = hitungHppFifo(batches, rf(row.jumlah))
      if (kurang > 0) {
        const nm = S.data.barang.find(b=>b.$id===row.barang_id)?.nama_barang || row.barang_id
        toast(`Stok ${nm} tidak mencukupi (kurang ${fmtNum(kurang)} unit).`, 'err')
        busy(false); return
      }
      rencana.push({ row, batches, alokasi, hpp_total, hpp_satuan_rata })
    }

    // --- Hitung total header ---
    const totalJual = rf(rencana.reduce((s,x) => s + rf(x.row.jumlah) * rf(x.row.harga_jual), 0))
    const totalHpp  = rf(rencana.reduce((s,x) => s + x.hpp_total, 0))

    // 1. Simpan header penjualan
    const header = await db.createDocument(DB, C.PENJUALAN, ID.unique(), {
      no_penjualan      : d.header.no_penjualan,
      tanggal_penjualan : tgl,
      pelanggan_id      : d.header.pelanggan_id || null,
      keterangan        : d.header.keterangan || '',
      total_harga_jual  : totalJual,
      total_harga_pokok : totalHpp,
      laba_kotor        : rf(totalJual - totalHpp),
    })

    // 2. Proses per baris
    for (const { row, alokasi, hpp_total, hpp_satuan_rata } of rencana) {
      const jumlah       = rf(row.jumlah)
      const hargaJual    = rf(row.harga_jual)
      const subtotalJual = rf(jumlah * hargaJual)
      const subtotalHpp  = rf(hpp_total)
      const hppSatuan    = rf(hpp_satuan_rata)

      // 2a. Simpan detail_penjualan
      await db.createDocument(DB, C.DETAIL_PENJUALAN, ID.unique(), {
        penjualan_id      : header.$id,
        barang_id         : row.barang_id,
        jumlah_keluar     : jumlah,
        harga_jual_satuan : hargaJual,
        hpp_satuan        : hppSatuan,
        subtotal_jual     : subtotalJual,
        subtotal_hpp      : subtotalHpp,
      })

      // 2b. Update sisa_stok_batch di tiap batch FIFO yang dipakai
      for (const alok of alokasi) {
        const batch = await db.getDocument(DB, C.DETAIL_PEMBELIAN, alok.batchId)
        await db.updateDocument(DB, C.DETAIL_PEMBELIAN, alok.batchId, {
          sisa_stok_batch: rf(batch.sisa_stok_batch - alok.qty),
        })
      }

      // 2c. Baca saldo kartu stok terakhir
      const saldo = await getSaldoTerakhir(row.barang_id)
      const newQty   = rf(saldo.qty - jumlah)
      const newNilai = rf(Math.max(0, saldo.nilai - subtotalHpp))

      // 2d. Tulis baris kartu stok (KELUAR)
      await db.createDocument(DB, C.KARTU_STOK, ID.unique(), {
        barang_id    : row.barang_id,
        tanggal      : tgl,
        jenis        : 'keluar',
        referensi_id : header.$id,
        referensi_no : d.header.no_penjualan,
        masuk_qty    : 0,
        masuk_harga  : 0,
        masuk_total  : 0,
        keluar_qty   : jumlah,
        keluar_harga : hppSatuan,
        keluar_total : subtotalHpp,
        saldo_qty    : newQty,
        saldo_nilai  : newNilai,
      })

      // 2e. Update stok barang
      const barang = S.data.barang.find(b => b.$id === row.barang_id)
      await db.updateDocument(DB, C.BARANG, row.barang_id, {
        stok_sekarang: rf(Math.max(0, (barang?.stok_sekarang || 0) - jumlah)),
      })
    }

    toast('Penjualan disimpan & HPP FIFO dihitung otomatis!')
    S.modal = null; S.draft = null; loadPenjualan()
  } catch(e) {
    console.error(e)
    toast(e.message || 'Gagal menyimpan penjualan.', 'err')
  } finally { busy(false) }
}

// ─── LAPORAN KEUANGAN ─────────────────────────────────────────
// Generate laporan untuk periode tahun-bulan tertentu
// Mengambil semua transaksi periode tsb, rekap L/R + nilai persediaan akhir
const generateLaporan = async (tahun, bulan) => {
  busy(true)
  try {
    const periode = bulan ? `${tahun}-${String(bulan).padStart(2,'0')}` : `${tahun}`

    // Batas tanggal
    const tglMulai = bulan
      ? new Date(`${tahun}-${String(bulan).padStart(2,'0')}-01T00:00:00.000Z`).toISOString()
      : new Date(`${tahun}-01-01T00:00:00.000Z`).toISOString()
    const tglAkhir = bulan
      ? new Date(new Date(tglMulai).setMonth(new Date(tglMulai).getMonth()+1)-1).toISOString()
      : new Date(`${tahun}-12-31T23:59:59.999Z`).toISOString()

    // Ambil semua penjualan periode ini
    const rPenjualan = await db.listDocuments(DB, C.PENJUALAN, [
      Query.greaterThanEqual('tanggal_penjualan', tglMulai),
      Query.lessThanEqual('tanggal_penjualan', tglAkhir),
      Query.limit(500),
    ])
    // Ambil semua pembelian periode ini
    const rPembelian = await db.listDocuments(DB, C.PEMBELIAN, [
      Query.greaterThanEqual('tanggal_pembelian', tglMulai),
      Query.lessThanEqual('tanggal_pembelian', tglAkhir),
      Query.limit(500),
    ])
    // Nilai persediaan akhir (dari kartu stok — ambil saldo terakhir tiap barang)
    const rBarang = await db.listDocuments(DB, C.BARANG, [Query.limit(200)])
    let nilaiPersediaan = 0
    for (const brg of rBarang.documents) {
      // ambil entri kartu stok terakhir di atau sebelum tglAkhir
      try {
        const ks = await db.listDocuments(DB, C.KARTU_STOK, [
          Query.equal('barang_id', brg.$id),
          Query.lessThanEqual('tanggal', tglAkhir),
          Query.orderDesc('tanggal'),
          Query.limit(1),
        ])
        if (ks.documents.length) nilaiPersediaan += ks.documents[0].saldo_nilai || 0
        else nilaiPersediaan += (brg.stok_sekarang||0) * (brg.harga_jual||0) * 0  // 0 kalau belum ada kartu
      } catch {}
    }

    const totalPenjualan = rPenjualan.documents.reduce((s,p)=>s+(p.total_harga_jual||0),0)
    const totalHpp       = rPenjualan.documents.reduce((s,p)=>s+(p.total_harga_pokok||0),0)
    const labaKotor      = totalPenjualan - totalHpp
    const totalPembelian = rPembelian.documents.reduce((s,p)=>s+(p.total_pembelian||0),0)
    // Beban operasional disederhanakan = biaya pembelian yg tidak masuk HPP (opsional, bisa 0)
    const bebanOps       = 0
    const labaBersih     = labaKotor - bebanOps
    const jmlTrxJual     = rPenjualan.total
    const jmlTrxBeli     = rPembelian.total

    // Cek apakah laporan periode ini sudah ada
    const rExist = await db.listDocuments(DB, C.LAPORAN, [
      Query.equal('periode', periode), Query.limit(1)
    ])

    const payload = {
      periode,
      jenis_laporan      : bulan ? 'bulanan' : 'tahunan',
      total_penjualan    : totalPenjualan,
      hpp                : totalHpp,
      laba_kotor         : labaKotor,
      beban_operasional  : bebanOps,
      laba_bersih        : labaBersih,
      nilai_persediaan_akhir : nilaiPersediaan,
      total_pembelian    : totalPembelian,
      jumlah_transaksi_jual : jmlTrxJual,
      jumlah_transaksi_beli : jmlTrxBeli,
      dibuat_oleh        : S.user?.email || '',
      tanggal_dibuat     : new Date().toISOString(),
    }

    if (rExist.documents.length) {
      await db.updateDocument(DB, C.LAPORAN, rExist.documents[0].$id, payload)
      toast(`Laporan ${periode} diperbarui.`)
    } else {
      await db.createDocument(DB, C.LAPORAN, ID.unique(), payload)
      toast(`Laporan ${periode} berhasil dibuat!`)
    }

    loadLaporan()
  } catch(e) {
    console.error(e)
    toast(e.message || 'Gagal generate laporan.', 'err')
  } finally { busy(false) }
}

// ─── CRUD: SUPPLIER ──────────────────────────────────────────
const saveSupplier = async (data, id=null) => {
  busy(true)
  try {
    if (id) await db.updateDocument(DB, C.SUPPLIER, id, data)
    else    await db.createDocument(DB, C.SUPPLIER, ID.unique(), data)
    toast(id ? 'Supplier diperbarui.' : 'Supplier ditambahkan.')
    S.modal = null; loadSupplier()
  } catch(e) { toast(e.message||'Gagal menyimpan.','err') } finally { busy(false) }
}
const deleteSupplier = async (id) => {
  if (!confirm('Hapus supplier ini?')) return
  busy(true)
  try { await db.deleteDocument(DB, C.SUPPLIER, id); toast('Supplier dihapus.'); loadSupplier() }
  catch(e) { toast(e.message||'Gagal.','err') } finally { busy(false) }
}

const savePelanggan = async (data, id=null) => {
  busy(true)
  try {
    if (id) await db.updateDocument(DB, C.PELANGGAN, id, data)
    else    await db.createDocument(DB, C.PELANGGAN, ID.unique(), data)
    toast(id ? 'Pelanggan diperbarui.' : 'Pelanggan ditambahkan.')
    S.modal = null; loadPelanggan()
  } catch(e) { toast(e.message||'Gagal menyimpan.','err') } finally { busy(false) }
}
const deletePelanggan = async (id) => {
  if (!confirm('Hapus pelanggan ini?')) return
  busy(true)
  try { await db.deleteDocument(DB, C.PELANGGAN, id); toast('Pelanggan dihapus.'); loadPelanggan() }
  catch(e) { toast(e.message||'Gagal.','err') } finally { busy(false) }
}

// ─── CRUD: BARANG ─────────────────────────────────────────────
const saveBarang = async (data, id=null) => {
  busy(true)
  try {
    if (id) await db.updateDocument(DB, C.BARANG, id, data)
    else    await db.createDocument(DB, C.BARANG, ID.unique(), data)
    toast(id ? 'Barang diperbarui.' : 'Barang ditambahkan.')
    S.modal = null; loadBarang()
  } catch(e) { toast(e.message||'Gagal.','err') } finally { busy(false) }
}
const deleteBarang = async (id) => {
  if (!confirm('Hapus barang ini?')) return
  busy(true)
  try { await db.deleteDocument(DB, C.BARANG, id); toast('Barang dihapus.'); loadBarang() }
  catch(e) { toast(e.message||'Gagal.','err') } finally { busy(false) }
}

// ─── UTILS ───────────────────────────────────────────────────
const fmt      = n => new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR',minimumFractionDigits:0}).format(n||0)
const fmtNum   = n => new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 }).format(n||0)
const fmtDate  = d => d ? new Date(d).toLocaleDateString('id-ID',{day:'2-digit',month:'short',year:'numeric'}) : '-'
const genNo    = p => `${p}-${new Date().getFullYear()}-${String(Date.now()).slice(-5)}`
const brgName  = id => S.data.barang.find(b=>b.$id===id)?.nama_barang || id
const supName  = id => S.data.supplier.find(s=>s.$id===id)?.nama_supplier || '-'

// Appwrite type safety:
// rf() → Float 2 desimal (qty, stok, harga, nilai — semua boleh desimal)
// ri() → Integer (hitungan transaksi saja — jumlah_transaksi_jual/beli)
const rf = n => Math.round((Number(n) || 0) * 100) / 100

// ─── DEBOUNCE ────────────────────────────────────────────────
const debounce = (fn, ms = 280) => {
  let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms) }
}

// ─── PAGINATION ──────────────────────────────────────────────
const PER_PAGE_OPTS = [12, 24, 36, 48]

// Slice filtered items to current page
const paginate = (items) => {
  const start = (S.pg - 1) * S.perPage
  return items.slice(start, start + S.perPage)
}

// Render bottom pagination bar
const renderPager = (totalFiltered, totalAll) => {
  const pages = Math.max(1, Math.ceil(totalFiltered / S.perPage))
  if (pages === 1 && totalFiltered === totalAll && totalFiltered <= S.perPage) return ''
  const cur = Math.min(S.pg, pages)

  // page buttons: always show first, last, cur-1, cur, cur+1
  const shown = new Set([1, pages, cur - 1, cur, cur + 1].filter(p => p >= 1 && p <= pages))
  const btns = []; let prev = 0
  for (const p of [...shown].sort((a,b)=>a-b)) {
    if (p - prev > 1) btns.push(`<span class="pg-gap">…</span>`)
    btns.push(`<button class="pg-btn${p===cur?' pg-on':''}" data-pg="${p}">${p}</button>`)
    prev = p
  }

  return `<div class="pager">
    <div class="pg-info">${totalFiltered} dari ${totalAll} • halaman ${cur}/${pages}</div>
    <div class="pg-nav">
      <button class="pg-btn" data-pg="${cur-1}" ${cur<=1?'disabled':''}>‹</button>
      ${btns.join('')}
      <button class="pg-btn" data-pg="${cur+1}" ${cur>=pages?'disabled':''}>›</button>
    </div>
    <div class="pg-size">
      Baris: ${PER_PAGE_OPTS.map(n=>`<button class="pg-btn${n===S.perPage?' pg-on':''}" data-pp="${n}">${n}</button>`).join('')}
    </div>
  </div>`
}

const BULAN = ['Januari','Februari','Maret','April','Mei','Juni',
               'Juli','Agustus','September','Oktober','November','Desember']

// ─── CSS ─────────────────────────────────────────────────────
const CSS = `
*,*::before,*::after{box-sizing:border-box;margin:0;padding:0}
:root{
  --w:#fff;--off:#f8f7f5;--bl:#f0ede8;--border:#e8e4de;
  --t:#1a1814;--t2:#5a554e;--t3:#9a948c;
  --ac:#2d6a4f;--acl:#e8f4ee;--ach:#245c43;
  --go:#c9933a;--gol:#fdf6e8;
  --er:#c0392b;--erl:#fdf0ee;
  --in:#2471a3;--inl:#eaf3fb;
  --pu:#6d3fa0;--pul:#f3eeff;
  --sh0:0 1px 2px rgba(0,0,0,.04);--sh1:0 2px 8px rgba(0,0,0,.07);
  --sh2:0 4px 20px rgba(0,0,0,.09);--sh3:0 8px 40px rgba(0,0,0,.14);
  --r:12px;--rs:8px;--rl:18px;
  --fd:'DM Serif Display',Georgia,serif;--fb:'DM Sans',system-ui,sans-serif;
  --sw:262px;--hh:64px;--tr:.2s cubic-bezier(.4,0,.2,1)
}
html{font-size:16px;-webkit-text-size-adjust:100%}
body{font-family:var(--fb);background:var(--off);color:var(--t);min-height:100dvh;line-height:1.6;overflow-x:hidden}
#app{min-height:100dvh}

/* AUTH */
.aw{min-height:100dvh;display:grid;grid-template-columns:1fr 1fr;animation:fi .5s ease}
@media(max-width:768px){.aw{grid-template-columns:1fr}}
.ap{background:var(--ac);display:flex;flex-direction:column;justify-content:flex-end;padding:48px;position:relative;overflow:hidden}
@media(max-width:768px){.ap{display:none}}
.ap::before{content:'';position:absolute;inset:0;background:url("data:image/svg+xml,%3Csvg width='60' height='60' xmlns='http://www.w3.org/2000/svg'%3E%3Cg fill='%23fff' fill-opacity='.04'%3E%3Cpath d='M36 34v-4h-2v4h-4v2h4v4h2v-4h4v-2h-4zm0-30V0h-2v4h-4v2h4v4h2V6h4V4h-4zM6 34v-4H4v4H0v2h4v4h2v-4h4v-2H6zM6 4V0H4v4H0v2h4v4h2V6h4V4H6z'/%3E%3C/g%3E%3C/svg%3E")}
.apl{position:absolute;top:48px;left:48px;font-family:var(--fd);font-size:1.5rem;color:rgba(255,255,255,.9);letter-spacing:-.02em}
.apc{position:relative;z-index:1}
.apb{display:inline-block;background:rgba(255,255,255,.15);color:rgba(255,255,255,.9);padding:6px 14px;border-radius:100px;font-size:.75rem;font-weight:500;letter-spacing:.06em;text-transform:uppercase;margin-bottom:20px;backdrop-filter:blur(8px)}
.ap h2{font-family:var(--fd);font-size:clamp(2rem,3.5vw,2.8rem);color:#fff;line-height:1.15;margin-bottom:16px;letter-spacing:-.02em}
.ap p{color:rgba(255,255,255,.7);font-size:.95rem;font-weight:300;line-height:1.7}
.aps{display:flex;gap:24px;margin-top:40px;padding-top:32px;border-top:1px solid rgba(255,255,255,.15)}
.asn{font-family:var(--fd);font-size:1.6rem;color:#fff;line-height:1}
.asl{font-size:.75rem;color:rgba(255,255,255,.6);margin-top:4px}
.afw{background:var(--w);display:flex;align-items:center;justify-content:center;padding:48px 40px}
@media(max-width:480px){.afw{padding:32px 24px}}
.afi{width:100%;max-width:380px}
.aml{display:none;font-family:var(--fd);font-size:1.5rem;color:var(--ac);margin-bottom:8px;letter-spacing:-.02em}
@media(max-width:768px){.aml{display:block}}
.atg{font-size:.8rem;color:var(--t3);margin-bottom:40px;letter-spacing:.04em;text-transform:uppercase}
.ath{font-family:var(--fd);font-size:2rem;color:var(--t);letter-spacing:-.02em;margin-bottom:6px;line-height:1.2}
.asu{font-size:.9rem;color:var(--t3);margin-bottom:36px}
.demo-box{margin-top:24px;padding:14px 16px;background:var(--acl);border:1.5px dashed var(--ac);border-radius:var(--rs)}
.demo-lbl{font-size:.72rem;font-weight:700;color:var(--ac);letter-spacing:.07em;text-transform:uppercase;margin-bottom:10px}
.demo-row{display:flex;justify-content:space-between;align-items:center;font-size:.82rem;padding:3px 0;gap:8px}
.demo-row span{color:var(--t3);flex-shrink:0}
.demo-row code{background:var(--w);border:1px solid var(--border);border-radius:4px;padding:2px 7px;font-size:.8rem;color:var(--t);font-family:monospace;letter-spacing:.02em}
.demo-row a{color:var(--ac);font-size:.8rem;word-break:break-all}

/* FIELDS */
.f{margin-bottom:16px}
.f label{display:block;font-size:.78rem;font-weight:500;color:var(--t2);margin-bottom:5px;letter-spacing:.02em}
.f input,.f select,.f textarea{width:100%;padding:10px 14px;border:1.5px solid var(--border);border-radius:var(--rs);font-family:var(--fb);font-size:.9rem;color:var(--t);background:var(--w);outline:none;transition:border-color var(--tr),box-shadow var(--tr);appearance:none}
.f input:focus,.f select:focus,.f textarea:focus{border-color:var(--ac);box-shadow:0 0 0 3px var(--acl)}
.f input::placeholder{color:var(--t3)}
.iiw{position:relative}.iiw input{padding-left:44px}
.ii{position:absolute;left:14px;top:50%;transform:translateY(-50%);color:var(--t3);pointer-events:none}

/* BUTTONS */
.btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;padding:10px 20px;border-radius:var(--rs);font-family:var(--fb);font-size:.88rem;font-weight:500;cursor:pointer;border:none;transition:all var(--tr);white-space:nowrap;user-select:none}
.btn:disabled{opacity:.6;pointer-events:none}
.btn-p{background:var(--ac);color:#fff;width:100%;padding:13px;font-size:.95rem}
.btn-p:hover{background:var(--ach);transform:translateY(-1px);box-shadow:var(--sh1)}
.btn-g{background:transparent;color:var(--t2);border:1.5px solid var(--border)}
.btn-g:hover{border-color:var(--ac);background:var(--acl);color:var(--ac)}
.btn-sm{padding:7px 14px;font-size:.78rem;border-radius:6px;width:auto!important}
.bic{width:32px;height:32px;padding:0;border-radius:6px;background:transparent;border:1.5px solid var(--border);color:var(--t2);display:inline-flex;align-items:center;justify-content:center;cursor:pointer;transition:all var(--tr)}
.bic:hover{background:var(--off)}
.link{color:var(--ac);font-size:.875rem;text-decoration:none;font-weight:500;cursor:pointer;transition:color var(--tr)}
.link:hover{color:var(--ach);text-decoration:underline}

/* SHELL */
.shell{display:flex;min-height:100dvh}
.sbar{width:var(--sw);background:var(--w);border-right:1px solid var(--bl);display:flex;flex-direction:column;position:fixed;left:0;top:0;bottom:0;z-index:200;transition:transform var(--tr);box-shadow:var(--sh0)}
@media(max-width:1024px){.sbar{transform:translateX(-100%)}.sbar.open{transform:translateX(0);box-shadow:var(--sh3)}}
.slogo{padding:20px 22px 16px;border-bottom:1px solid var(--bl)}
.sln{font-family:var(--fd);font-size:1.2rem;color:var(--t);letter-spacing:-.02em}
.sls{font-size:.68rem;color:var(--t3);text-transform:uppercase;letter-spacing:.06em}
.snav{flex:1;padding:12px 10px;overflow-y:auto}
.nsl{font-size:.66rem;font-weight:600;color:var(--t3);letter-spacing:.1em;text-transform:uppercase;padding:12px 12px 5px}
.ni{display:flex;align-items:center;gap:10px;padding:9px 12px;border-radius:var(--rs);color:var(--t2);font-size:.85rem;cursor:pointer;transition:all var(--tr);margin-bottom:1px}
.ni:hover{background:var(--off);color:var(--t)}.ni.on{background:var(--acl);color:var(--ac);font-weight:500}
.ni svg{flex-shrink:0;opacity:.8}.ni.on svg{opacity:1}
.suser{padding:12px;border-top:1px solid var(--bl)}
.suc{display:flex;align-items:center;gap:10px;padding:10px;border-radius:var(--rs);background:var(--off)}
.av{width:32px;height:32px;border-radius:50%;background:var(--ac);color:#fff;display:flex;align-items:center;justify-content:center;font-family:var(--fd);font-size:.85rem;flex-shrink:0}
.un{font-size:.82rem;font-weight:500;color:var(--t);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ur{font-size:.68rem;color:var(--t3)}
.mc{flex:1;margin-left:var(--sw);min-height:100dvh;display:flex;flex-direction:column;overflow-x:hidden;min-width:0}
@media(max-width:1024px){.mc{margin-left:0}}
.tbar{height:var(--hh);background:var(--w);border-bottom:1px solid var(--bl);display:flex;align-items:center;padding:0 22px;gap:12px;position:sticky;top:0;z-index:100;box-shadow:var(--sh0)}
.tbm{display:none;align-items:center;justify-content:center;width:36px;height:36px;border-radius:7px;border:1.5px solid var(--border);background:transparent;cursor:pointer;color:var(--t2);flex-shrink:0}
@media(max-width:1024px){.tbm{display:flex}}
.tbt{font-family:var(--fd);font-size:1.05rem;color:var(--t);letter-spacing:-.01em;flex:1}
.tlb{display:flex;align-items:center;gap:7px;padding:7px 13px;border-radius:var(--rs);border:1.5px solid var(--border);background:transparent;color:var(--t2);font-size:.82rem;font-family:var(--fb);cursor:pointer;transition:all var(--tr)}
.tlb:hover{background:var(--erl);border-color:var(--er);color:var(--er)}
.pg{padding:22px;flex:1}
@media(max-width:640px){.pg{padding:16px 14px}}
.sov{display:none;position:fixed;inset:0;background:rgba(0,0,0,.3);z-index:150}
.sov.show{display:block}

/* PAGE HEADER */
.ph{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;margin-bottom:20px;flex-wrap:wrap}
.ptit{font-family:var(--fd);font-size:1.55rem;color:var(--t);letter-spacing:-.02em;line-height:1.2}
.psub{font-size:.82rem;color:var(--t3);margin-top:3px}

/* STATS */
.sg{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin-bottom:20px}
@media(max-width:1100px){.sg{grid-template-columns:repeat(2,1fr)}}
@media(max-width:480px){.sg{grid-template-columns:1fr}}
.sc{background:var(--w);border:1px solid var(--bl);border-radius:var(--r);padding:16px 18px;box-shadow:var(--sh0);transition:box-shadow var(--tr),transform var(--tr)}
.sc:hover{box-shadow:var(--sh1);transform:translateY(-1px)}
.si{width:36px;height:36px;border-radius:8px;display:flex;align-items:center;justify-content:center;margin-bottom:12px}
.sv{font-family:var(--fd);font-size:1.35rem;color:var(--t);letter-spacing:-.02em;line-height:1;margin-bottom:2px}
.slb{font-size:.76rem;color:var(--t3)}

/* TABLE */
.tw{border-radius:var(--r);border:1px solid var(--bl);background:var(--w);box-shadow:var(--sh0);overflow:hidden}
.ttb{display:flex;align-items:center;justify-content:space-between;padding:13px 16px;border-bottom:1px solid var(--bl);gap:10px;flex-wrap:wrap}
.ttit{font-weight:600;font-size:.85rem;color:var(--t)}
.si-inp{padding:7px 12px 7px 32px;border:1.5px solid var(--border);border-radius:var(--rs);font-family:var(--fb);font-size:.83rem;width:190px;outline:none;
  background:var(--off) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='14' height='14' viewBox='0 0 24 24' fill='none' stroke='%239a948c' stroke-width='2'%3E%3Ccircle cx='11' cy='11' r='8'/%3E%3Cpath d='m21 21-4.35-4.35'/%3E%3C/svg%3E") no-repeat 9px center;
  color:var(--t);transition:border-color var(--tr)}
.si-inp:focus{border-color:var(--ac);box-shadow:0 0 0 3px var(--acl);outline:none}
@media(max-width:480px){.si-inp{width:100%}}
.tbl-scroll{overflow-x:auto;-webkit-overflow-scrolling:touch}
.tbl-scroll::-webkit-scrollbar{height:5px}
.tbl-scroll::-webkit-scrollbar-track{background:var(--off)}
.tbl-scroll::-webkit-scrollbar-thumb{background:var(--border);border-radius:3px}
.tbl-scroll::-webkit-scrollbar-thumb:hover{background:var(--t3)}
table{border-collapse:collapse;white-space:nowrap;min-width:100%}
thead tr{background:var(--off);border-bottom:1px solid var(--bl)}
th{padding:8px 13px;text-align:left;font-size:.7rem;font-weight:600;color:var(--t3);letter-spacing:.06em;text-transform:uppercase;white-space:nowrap}
td{padding:10px 13px;font-size:.845rem;color:var(--t);border-bottom:1px solid var(--bl);white-space:nowrap}
tr:last-child td{border-bottom:none}
tr:hover td{background:var(--off)}
.tda{display:flex;gap:5px;align-items:center}
.tr{text-align:right}
.badge{display:inline-flex;align-items:center;padding:2px 8px;border-radius:100px;font-size:.68rem;font-weight:500;letter-spacing:.02em}
.bg{background:var(--acl);color:var(--ac)}.bo{background:var(--gol);color:var(--go)}
.br{background:var(--erl);color:var(--er)}.bb{background:var(--inl);color:var(--in)}
.bp{background:var(--pul);color:var(--pu)}
.empty{text-align:center;padding:48px 20px;color:var(--t3)}
.empty svg{margin-bottom:12px;opacity:.35}.empty p{font-size:.875rem}
.stk-bar{height:3px;background:var(--border);border-radius:2px;overflow:hidden;margin-top:4px}
.stk-fill{height:100%;border-radius:2px}
.pager{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;padding:12px 16px;border-top:1px solid var(--bl);font-size:.8rem;color:var(--t3)}
.pg-nav{display:flex;align-items:center;gap:3px}
.pg-size{display:flex;align-items:center;gap:4px}
.pg-size::before{content:'Baris:';color:var(--t3);font-size:.78rem;margin-right:2px}
.pg-btn{min-width:30px;height:30px;padding:0 7px;border-radius:6px;border:1.5px solid var(--border);background:var(--w);color:var(--t2);font-size:.8rem;font-family:var(--fb);cursor:pointer;transition:all var(--tr)}
.pg-btn:hover:not(:disabled){border-color:var(--ac);color:var(--ac);background:var(--acl)}
.pg-btn:disabled{opacity:.35;cursor:default}
.pg-btn.pg-on{background:var(--ac);border-color:var(--ac);color:#fff;font-weight:600}
.pg-gap{padding:0 4px;color:var(--t3);line-height:30px}
.pg-info{color:var(--t3);font-size:.78rem}

/* MODAL */
.mov{position:fixed;inset:0;background:rgba(0,0,0,.3);backdrop-filter:blur(4px);z-index:500;display:flex;align-items:center;justify-content:center;padding:18px;animation:fi .15s ease}
.mo{background:var(--w);border-radius:var(--rl);box-shadow:var(--sh3);width:100%;max-width:640px;max-height:93dvh;overflow-y:auto;animation:su .2s ease;display:flex;flex-direction:column}
.mo-lg{max-width:900px}
.moh{padding:20px 22px 0;display:flex;align-items:center;justify-content:space-between;flex-shrink:0}
.mot{font-family:var(--fd);font-size:1.2rem;color:var(--t)}
.mox{width:28px;height:28px;border-radius:6px;border:none;background:var(--off);color:var(--t2);display:flex;align-items:center;justify-content:center;cursor:pointer;transition:background var(--tr)}
.mox:hover{background:var(--border)}
.mob{padding:16px 22px}
.mof{padding:12px 22px 20px;display:flex;gap:8px;justify-content:flex-end;border-top:1px solid var(--bl);flex-shrink:0;flex-wrap:wrap}

/* FORM GRID */
.fg{display:grid;grid-template-columns:1fr 1fr;gap:12px}
@media(max-width:520px){.fg{grid-template-columns:1fr}}
.fg .full{grid-column:1/-1}
hr{border:none;border-top:1px solid var(--bl);margin:14px 0}

/* DETAIL TABLE in form */
.dt{width:100%;border-collapse:collapse;font-size:.82rem}
.dt th{background:var(--off);padding:7px 9px;text-align:left;font-size:.68rem;font-weight:600;color:var(--t3);letter-spacing:.05em;text-transform:uppercase;border-bottom:1px solid var(--bl)}
.dt td{padding:7px 9px;border-bottom:1px solid var(--bl);vertical-align:middle}
.dt tr:last-child td{border-bottom:none}
.dt input,.dt select{padding:6px 9px;border:1.5px solid var(--border);border-radius:5px;font-family:var(--fb);font-size:.82rem;color:var(--t);background:var(--w);outline:none;width:100%;transition:border-color var(--tr)}
.dt input:focus,.dt select:focus{border-color:var(--ac);box-shadow:0 0 0 2px var(--acl)}
.dt-wrap{border:1px solid var(--bl);border-radius:var(--rs);overflow-x:auto;-webkit-overflow-scrolling:touch;margin-bottom:12px;width:100%}
.dt-wrap::-webkit-scrollbar{height:5px}
.dt-wrap::-webkit-scrollbar-track{background:var(--off)}
.dt-wrap::-webkit-scrollbar-thumb{background:var(--border);border-radius:3px}
.dt{min-width:480px}
.dt-foot{display:flex;justify-content:space-between;align-items:center;padding:9px 13px;background:var(--off);border-top:1px solid var(--bl)}
.dt-tot{font-family:var(--fd);font-size:.95rem;color:var(--t);letter-spacing:-.01em}
.hpp-hint{font-size:.7rem;color:var(--in);background:var(--inl);padding:2px 7px;border-radius:4px;white-space:nowrap}

/* LAPORAN */
.lap-grid{display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-bottom:20px}
@media(max-width:900px){.lap-grid{grid-template-columns:1fr}}
.lr-card{background:var(--w);border:1px solid var(--bl);border-radius:var(--r);padding:20px;box-shadow:var(--sh0)}
.lr-title{font-family:var(--fd);font-size:1rem;color:var(--t);margin-bottom:14px;padding-bottom:10px;border-bottom:1px solid var(--bl)}
.lr-row{display:flex;justify-content:space-between;align-items:baseline;padding:6px 0;font-size:.855rem;border-bottom:1px solid var(--bl)}
.lr-row:last-child{border-bottom:none}
.lr-lbl{color:var(--t2)}
.lr-val{font-weight:500;text-align:right}
.lr-total{display:flex;justify-content:space-between;align-items:baseline;padding:10px 12px;background:var(--acl);border-radius:8px;margin-top:10px}
.lr-total .lr-lbl{color:var(--ach);font-weight:600;font-size:.85rem}
.lr-total .lr-val{color:var(--ach);font-family:var(--fd);font-size:1.1rem}
.lr-neg{color:var(--er)!important}
.gen-box{background:var(--w);border:1px solid var(--bl);border-radius:var(--r);padding:18px 20px;box-shadow:var(--sh0);display:flex;align-items:flex-end;gap:12px;flex-wrap:wrap;margin-bottom:20px}
.gen-box .f{margin-bottom:0;flex:1;min-width:120px}
.period-tabs{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:16px}
.ptab{padding:6px 14px;border-radius:6px;border:1.5px solid var(--border);background:transparent;font-size:.8rem;font-family:var(--fb);cursor:pointer;color:var(--t2);transition:all var(--tr)}
.ptab.on{background:var(--ac);border-color:var(--ac);color:#fff}
.ptab:hover:not(.on){border-color:var(--ac);color:var(--ac)}

/* DETAIL VIEW */
.dv-row{display:flex;justify-content:space-between;padding:7px 0;border-bottom:1px solid var(--bl);font-size:.855rem}
.dv-row:last-child{border-bottom:none}
.dv-lbl{color:var(--t3)}.dv-val{font-weight:500;text-align:right}

/* TOAST */
.tst{position:fixed;bottom:20px;right:20px;z-index:1000;animation:sir .3s ease}
@media(max-width:480px){.tst{left:12px;right:12px;bottom:12px}}
@media(max-width:640px){
  .pager{flex-direction:column;align-items:flex-start;gap:8px}
  .pg-size::before{display:none}
}
.tst div{display:flex;align-items:center;gap:10px;padding:12px 16px;border-radius:var(--r);font-size:.855rem;box-shadow:var(--sh2);max-width:340px}
.tok{background:var(--ac);color:#fff}.terr{background:var(--er);color:#fff}

/* LOADER */
.ldr{display:flex;align-items:center;justify-content:center;padding:48px}
.spin{width:28px;height:28px;border:2.5px solid var(--border);border-top-color:var(--ac);border-radius:50%;animation:sp .7s linear infinite}
.spin-sm{width:15px;height:15px;border-width:2px}

/* DASH GRID */
.dgrid{display:grid;grid-template-columns:1fr 1fr;gap:16px}
@media(max-width:900px){.dgrid{grid-template-columns:1fr}}

/* MISC */
.fm{font-weight:500;white-space:normal;min-width:120px;max-width:240px}.ts{font-size:.875rem}.tx{font-size:.74rem}.td{color:var(--t3)}.ta{color:var(--ac)}.ter{color:var(--er)}
.flex{display:flex;align-items:center}.gap2{gap:8px}.mla{margin-left:auto}
.mt3{margin-top:12px}.mb3{margin-bottom:12px}
.hm{}@media(max-width:640px){.hm{display:none!important}}
.info-box{background:var(--inl);border:1px solid #c5dff5;border-radius:8px;padding:10px 14px;font-size:.8rem;color:var(--in);margin-bottom:14px}

@keyframes fi{from{opacity:0}to{opacity:1}}
@keyframes su{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:translateY(0)}}
@keyframes sir{from{opacity:0;transform:translateX(16px)}to{opacity:1;transform:translateX(0)}}
@keyframes sp{to{transform:rotate(360deg)}}
`

const injectCSS = () => {
  if (document.getElementById('kj3')) return
  const s = document.createElement('style'); s.id = 'kj3'; s.textContent = CSS
  document.head.appendChild(s)
}

// ─── ICONS ───────────────────────────────────────────────────
const I = {
  home  :`<svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>`,
  box   :`<svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/></svg>`,
  truck :`<svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><rect x="1" y="3" width="15" height="13" rx="1"/><path d="M16 8h4l3 5v3h-7V8z"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/></svg>`,
  cart  :`<svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/><path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"/></svg>`,
  tag   :`<svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><line x1="7" y1="7" x2="7.01" y2="7"/></svg>`,
  chart :`<svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>`,
  file  :`<svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>`,
  edit  :`<svg width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>`,
  trash :`<svg width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>`,
  plus  :`<svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>`,
  logout:`<svg width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>`,
  email :`<svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/><polyline points="22,6 12,13 2,6"/></svg>`,
  lock  :`<svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>`,
  menu  :`<svg width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></svg>`,
  eye   :`<svg width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>`,
  gen   :`<svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>`,
  dl    :`<svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>`,
  users :`<svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>`,
}

// ─── NAV ─────────────────────────────────────────────────────
const NAV = [
  { page:'dashboard', label:'Dashboard',        icon:'home',  sec:'Utama' },
  { page:'barang',    label:'Data Barang',       icon:'box',   sec:'Master Data' },
  { page:'supplier',  label:'Master Supplier',   icon:'truck', sec:'Master Data' },
  { page:'pelanggan', label:'Master Pelanggan',  icon:'users', sec:'Master Data' },
  { page:'pembelian', label:'Pembelian',          icon:'cart',  sec:'Transaksi' },
  { page:'penjualan', label:'Penjualan',          icon:'tag',   sec:'Transaksi' },
  { page:'stok',      label:'Kartu Stok FIFO',   icon:'chart', sec:'Laporan' },
  { page:'laporan',   label:'Laporan Keuangan',  icon:'file',  sec:'Laporan' },
]

// ─── MAIN RENDER ─────────────────────────────────────────────
const render = () => {
  const app = document.getElementById('app'); if (!app) return
  injectCSS()
  let html = S.user ? renderShell()
           : S.page === 'reset'  ? renderReset()
           : S.page === 'forgot' ? renderForgot()
           : renderLogin()
  // Modal lives in its own root so renderModalOnly() can update it independently
  html += `<div id="modal-root">${S.modal ? renderModal() : ''}</div>`
  if (S.toast) html += `<div class="tst"><div class="${S.toast.type==='ok'?'tok':'terr'}">${S.toast.type==='ok'?'✓':'✕'} ${S.toast.msg}</div></div>`
  app.innerHTML = html
  attachEvents()
}

// ─── AUTH PAGES ───────────────────────────────────────────────
const renderLogin = () => `
<div class="aw">
  <div class="ap"><div class="apl">Karya Jaya</div>
    <div class="apc"><span class="apb">Sistem Informasi Akuntansi</span>
      <h2>Kelola Inventory<br><em>Dengan Presisi</em></h2>
      <p>Metode FIFO otomatis — HPP dihitung per batch pembelian.<br>Laporan keuangan ter-generate real-time.</p>
      <div class="aps">
        <div><div class="asn">FIFO</div><div class="asl">Auto HPP</div></div>
        <div><div class="asn">Real-time</div><div class="asl">Kartu Stok</div></div>
        <div><div class="asn">L/R</div><div class="asl">Laporan Otomatis</div></div>
      </div>
    </div>
  </div>
  <div class="afw"><div class="afi">
    <div class="aml">Karya Jaya</div>
    <div class="atg">Inventory · Peternakan Gedong Kendal</div>
    <h1 class="ath">Selamat Datang</h1>
    <p class="asu">Masuk untuk mengelola data inventory Anda</p>
    <form id="lf">
      <div class="f"><label>Email</label>
        <div class="iiw"><span class="ii">${I.email}</span>
          <input type="email" id="le" placeholder="admin@karyajaya.co.id" required autocomplete="email"/></div></div>
      <div class="f"><label>Password</label>
        <div class="iiw"><span class="ii">${I.lock}</span>
          <input type="password" id="lp" placeholder="••••••••" required autocomplete="current-password"/></div></div>
      <div style="text-align:right;margin-bottom:20px"><span class="link" data-nav="forgot">Lupa password?</span></div>
      <button type="submit" class="btn btn-p" ${S.loading?'disabled':''}>
        ${S.loading?'<span class="spin spin-sm"></span> Memproses…':'Masuk ke Dashboard'}</button>
    </form>
    <div class="demo-box">
      <div class="demo-lbl">🔑 Akun Demo</div>
      <div class="demo-row"><span>URL</span><a href="https://karyajaya.appwrite.network" target="_blank" rel="noopener">karyajaya.appwrite.network</a></div>
      <div class="demo-row"><span>Email</span><code>admin@karyajaya.co.id</code></div>
      <div class="demo-row"><span>Password</span><code>Admin!23</code></div>
    </div>
  </div></div>
</div>`

const renderForgot = () => `
<div class="aw">
  <div class="ap"><div class="apl">Karya Jaya</div>
    <div class="apc"><span class="apb">Pemulihan Akun</span>
      <h2>Reset<br><em>Password Anda</em></h2>
      <p>Masukkan email terdaftar, kami kirimkan tautan reset password.</p>
    </div>
  </div>
  <div class="afw"><div class="afi">
    <div class="aml">Karya Jaya</div>
    <div class="atg">Pemulihan Akun</div>
    <h1 class="ath">Lupa Password?</h1>
    <p class="asu">Masukkan email terdaftar Anda</p>
    <form id="ff">
      <div class="f"><label>Email</label>
        <div class="iiw"><span class="ii">${I.email}</span>
          <input type="email" id="fe" placeholder="email@karyajaya.com" required/></div></div>
      <button type="submit" class="btn btn-p" style="margin-bottom:14px" ${S.loading?'disabled':''}>
        ${S.loading?'<span class="spin spin-sm"></span> Mengirim…':'Kirim Link Reset'}</button>
      <div style="text-align:center"><span class="link" data-nav="login">← Kembali ke Login</span></div>
    </form>
  </div></div>
</div>`

const renderReset = () => `
<div class="aw">
  <div class="ap"><div class="apl">Karya Jaya</div>
    <div class="apc"><span class="apb">Pemulihan Akun</span>
      <h2>Buat Password<br><em>Baru</em></h2>
      <p>Masukkan password baru Anda. Gunakan minimal 8 karakter agar akun tetap aman.</p>
      <div class="aps">
        <div><div class="asn">Aman</div><div class="asl">Min. 8 karakter</div></div>
        <div><div class="asn">Sekali</div><div class="asl">Link hanya 1x pakai</div></div>
      </div>
    </div>
  </div>
  <div class="afw"><div class="afi">
    <div class="aml">Karya Jaya</div>
    <div class="atg">Buat Password Baru</div>
    <h1 class="ath">Password Baru</h1>
    <p class="asu">Masukkan dan konfirmasi password baru Anda</p>
    <form id="rf">
      <div class="f"><label>Password Baru</label>
        <div class="iiw"><span class="ii">${I.lock}</span>
          <input type="password" id="rp1" placeholder="Minimal 8 karakter" required minlength="8" autocomplete="new-password"/></div></div>
      <div class="f"><label>Konfirmasi Password</label>
        <div class="iiw"><span class="ii">${I.lock}</span>
          <input type="password" id="rp2" placeholder="Ulangi password baru" required minlength="8" autocomplete="new-password"/></div></div>
      <div id="pw-match" style="font-size:.8rem;margin-bottom:16px;min-height:18px"></div>
      <button type="submit" class="btn btn-p" ${S.loading?'disabled':''}>
        ${S.loading?'<span class="spin spin-sm"></span> Menyimpan…':'Simpan Password Baru'}</button>
    </form>
    <div style="text-align:center;margin-top:18px">
      <span class="link" data-nav="login">← Batal, kembali ke Login</span>
    </div>
  </div></div>
</div>`

// ─── SHELL ────────────────────────────────────────────────────
const renderShell = () => {
  const init = (S.user?.name||S.user?.email||'U')[0].toUpperCase()
  const secs = [...new Set(NAV.map(n=>n.sec))]
  return `
<div class="shell">
  <div class="sov ${S.sidebar?'show':''}" id="sov"></div>
  <aside class="sbar ${S.sidebar?'open':''}">
    <div class="slogo"><div class="sln">Karya Jaya</div><div class="sls">Inventory · FIFO</div></div>
    <nav class="snav">
      ${secs.map(sec=>`<div class="nsl">${sec}</div>
        ${NAV.filter(n=>n.sec===sec).map(n=>`
          <div class="ni ${S.page===n.page?'on':''}" data-nav="${n.page}">${I[n.icon]} ${n.label}</div>
        `).join('')}`).join('')}
    </nav>
    <div class="suser"><div class="suc">
      <div class="av">${init}</div>
      <div style="flex:1;min-width:0"><div class="un">${S.user?.name||S.user?.email}</div><div class="ur">Administrator</div></div>
    </div></div>
  </aside>
  <div class="mc">
    <header class="tbar">
      <button class="tbm" id="mbtn">${I.menu}</button>
      <div class="tbt">${NAV.find(n=>n.page===S.page)?.label||''}</div>
      <button class="tlb" id="lbtn">${I.logout} <span class="hm">Keluar</span></button>
    </header>
    <main class="pg">
      ${S.loading ? '<div class="ldr"><div class="spin"></div></div>' : renderPage()}
    </main>
  </div>
</div>`
}

const renderPage = () => ({
  dashboard : renderDashboard,
  barang    : renderBarang,
  supplier  : renderSupplier,
  pelanggan : renderPelanggan,
  pembelian : renderPembelian,
  penjualan : renderPenjualan,
  stok      : renderKartuStok,
  laporan   : renderLaporan,
}[S.page]?.() || '<p>Halaman tidak ditemukan.</p>')

// ─── DASHBOARD ────────────────────────────────────────────────
const renderDashboard = () => {
  const d = S.data.dashStats
  if (!d) return '<div class="ldr"><div class="spin"></div></div>'
  return `
  <div class="ph"><div><h1 class="ptit">Dashboard</h1><p class="psub">Ringkasan Peternakan Karya Jaya</p></div></div>
  <div class="sg">
    <div class="sc"><div class="si" style="background:var(--acl)">${I.box}</div>
      <div class="sv">${fmtNum(d.jumlahBarang)}</div><div class="slb">Jenis Barang</div></div>
    <div class="sc"><div class="si" style="background:var(--gol)">${I.chart}</div>
      <div class="sv" style="font-size:1.1rem">${fmt(d.nilaiStok)}</div><div class="slb">Nilai Stok</div></div>
    <div class="sc"><div class="si" style="background:var(--inl)">${I.tag}</div>
      <div class="sv" style="font-size:1.1rem">${fmt(d.totalPenjualan)}</div><div class="slb">Total Penjualan</div></div>
    <div class="sc"><div class="si" style="background:#f0faf5">${I.file}</div>
      <div class="sv" style="font-size:1.1rem">${fmt(d.totalLaba)}</div><div class="slb">Laba Kotor</div></div>
  </div>
  <div class="dgrid">
    <div class="tw">
      <div class="ttb"><div class="ttit">Pembelian Terbaru</div><span class="link ts" data-nav="pembelian">Lihat semua →</span></div>
      ${d.recentBeli.length?`<div class="tbl-scroll"><table><thead><tr><th>Faktur</th><th>Tanggal</th><th class="tr">Total</th></tr></thead>
      <tbody>${d.recentBeli.map(p=>`<tr><td class="fm">${p.no_pembelian}</td><td class="td">${fmtDate(p.tanggal_pembelian)}</td><td class="tr">${fmt(p.total_pembelian)}</td></tr>`).join('')}</tbody></table></div>`
      :'<div class="empty"><p>Belum ada pembelian.</p></div>'}
    </div>
    <div class="tw">
      <div class="ttb"><div class="ttit">Penjualan Terbaru</div><span class="link ts" data-nav="penjualan">Lihat semua →</span></div>
      ${d.recentJual.length?`<div class="tbl-scroll"><table><thead><tr><th>Faktur</th><th>Tanggal</th><th class="tr">Laba</th></tr></thead>
      <tbody>${d.recentJual.map(p=>`<tr><td class="fm">${p.no_penjualan}</td><td class="td">${fmtDate(p.tanggal_penjualan)}</td><td class="tr"><span class="badge bg">${fmt(p.laba_kotor)}</span></td></tr>`).join('')}</tbody></table></div>`
      :'<div class="empty"><p>Belum ada penjualan.</p></div>'}
    </div>
  </div>`
}

// ─── BARANG ───────────────────────────────────────────────────
const renderBarang = () => {
  const q = S.search.toLowerCase()
  const filtered = S.data.barang.filter(b=>b.nama_barang?.toLowerCase().includes(q)||b.kode_barang?.toLowerCase().includes(q))
  const items = paginate(filtered)
  return `
  <div class="ph"><div><h1 class="ptit">Data Barang</h1><p class="psub">${S.data.barang.length} item</p></div>
    <button class="btn btn-p btn-sm" id="btn-add-brg">${I.plus} Tambah Barang</button></div>
  <div class="tw">
    <div class="ttb"><div class="ttit">Daftar Barang</div>
      <input class="si-inp" id="sch" placeholder="Cari nama / kode…" value="${S.search}" autocomplete="off"/></div>
    ${items.length?`<div class="tbl-scroll"><table class="rt"><thead><tr><th>Kode</th><th>Nama</th><th>Kategori</th><th>Satuan</th><th class="tr">Stok</th><th class="tr">Harga Jual</th><th>Status</th><th></th></tr></thead>
    <tbody>${items.map(b=>{
      const pct=Math.min(100,(b.stok_sekarang/(b.stok_awal||b.stok_sekarang||1))*100)
      const clr=pct>50?'var(--ac)':pct>20?'var(--go)':'var(--er)'
      return `<tr>
        <td data-label="Kode"><span class="badge bb">${b.kode_barang}</span></td>
        <td data-label="Nama" class="fm">${b.nama_barang}</td>
        <td data-label="Kategori" class="td">${b.kategori||'-'}</td>
        <td data-label="Satuan">${b.satuan}</td>
        <td data-label="Stok" class="tr"><strong>${fmtNum(b.stok_sekarang)}</strong>
          <div class="stk-bar"><div class="stk-fill" style="width:${pct}%;background:${clr}"></div></div></td>
        <td data-label="Harga Jual" class="tr">${fmt(b.harga_jual)}</td>
        <td data-label="Status"><span class="badge ${b.aktif?'bg':'br'}">${b.aktif?'Aktif':'Nonaktif'}</span></td>
        <td class="td-act"><div class="tda">
          <button class="bic" data-edit-brg="${b.$id}">${I.edit}</button>
          <button class="bic" data-del-brg="${b.$id}" style="color:var(--er)">${I.trash}</button>
        </div></td></tr>`}).join('')}</tbody></table></div>
    ${renderPager(filtered.length, S.data.barang.length)}`
    :`<div class="empty">${I.box}<p>${q?'Tidak ada hasil.':'Belum ada data barang.'}</p></div>`}
  </div>`
}

// ─── SUPPLIER ────────────────────────────────────────────────
const renderSupplier = () => {
  const q = S.search.toLowerCase()
  const filtered = S.data.supplier.filter(s=>s.nama_supplier?.toLowerCase().includes(q)||s.kode_supplier?.toLowerCase().includes(q)||s.kota?.toLowerCase().includes(q))
  const items = paginate(filtered)
  return `
  <div class="ph"><div><h1 class="ptit">Master Supplier</h1><p class="psub">${S.data.supplier.length} supplier</p></div>
    <button class="btn btn-p btn-sm" id="btn-add-sup">${I.plus} Tambah Supplier</button></div>
  <div class="tw">
    <div class="ttb"><div class="ttit">Daftar Supplier</div>
      <input class="si-inp" id="sch" placeholder="Cari nama, kode, kota…" value="${S.search}" autocomplete="off"/></div>
    ${items.length?`<div class="tbl-scroll"><table class="rt"><thead><tr><th>Kode</th><th>Nama Supplier</th><th>Kontak</th><th>Telepon</th><th>Kota</th><th>Status</th><th></th></tr></thead>
    <tbody>${items.map(s=>`<tr>
      <td data-label="Kode"><span class="badge bb">${s.kode_supplier}</span></td>
      <td data-label="Nama"><div class="fm">${s.nama_supplier}</div>${s.email?`<div class="tx td">${s.email}</div>`:''}</td>
      <td data-label="Kontak" class="td">${s.nama_kontak||'-'}</td>
      <td data-label="Telepon">${s.telepon||'-'}</td>
      <td data-label="Kota">${s.kota||'-'}</td>
      <td data-label="Status"><span class="badge ${s.aktif!==false?'bg':'br'}">${s.aktif!==false?'Aktif':'Nonaktif'}</span></td>
      <td class="td-act"><div class="tda">
        <button class="bic" data-edit-sup="${s.$id}">${I.edit}</button>
        <button class="bic" data-del-sup="${s.$id}" style="color:var(--er)">${I.trash}</button>
      </div></td></tr>`).join('')}</tbody></table></div>
    ${renderPager(filtered.length, S.data.supplier.length)}`
    :`<div class="empty">${I.truck}<p>${q?'Tidak ada hasil.':'Belum ada data supplier.'}</p></div>`}
  </div>`
}

// ─── PELANGGAN LIST ───────────────────────────────────────────
const renderPelanggan = () => {
  const q = S.search.toLowerCase()
  const filtered = S.data.pelanggan.filter(p =>
    p.nama_pelanggan?.toLowerCase().includes(q) ||
    p.kode_pelanggan?.toLowerCase().includes(q) ||
    p.telepon?.toLowerCase().includes(q) ||
    p.kota?.toLowerCase().includes(q))
  const items = paginate(filtered)
  return `
  <div class="ph"><div><h1 class="ptit">Master Pelanggan</h1><p class="psub">${S.data.pelanggan.length} pelanggan</p></div>
    <button class="btn btn-p btn-sm" id="btn-add-pel">${I.plus} Tambah Pelanggan</button></div>
  <div class="tw">
    <div class="ttb"><div class="ttit">Daftar Pelanggan</div>
      <input class="si-inp" id="sch" placeholder="Cari nama, kode, kota…" value="${S.search}" autocomplete="off"/></div>
    ${items.length ? `<div class="tbl-scroll"><table class="rt"><thead><tr>
      <th>Kode</th><th>Nama Pelanggan</th><th>Telepon</th><th>Kota</th>
      <th class="tr">Total Transaksi</th><th>Status</th><th></th>
    </tr></thead>
    <tbody>${items.map(p => {
      const totalBeli = S.data.penjualan
        .filter(j => j.pelanggan_id === p.$id)
        .reduce((s, j) => s + (j.total_harga_jual||0), 0)
      return `<tr>
        <td data-label="Kode"><span class="badge bb">${p.kode_pelanggan||'-'}</span></td>
        <td data-label="Nama"><div class="fm">${p.nama_pelanggan}</div>${p.email?`<div class="tx td">${p.email}</div>`:''}</td>
        <td data-label="Telepon">${p.telepon||'-'}</td>
        <td data-label="Kota" class="td">${p.kota||'-'}</td>
        <td data-label="Total Transaksi" class="tr">${totalBeli?fmt(totalBeli):'<span class="td tx">-</span>'}</td>
        <td data-label="Status"><span class="badge ${p.aktif!==false?'bg':'br'}">${p.aktif!==false?'Aktif':'Nonaktif'}</span></td>
        <td class="td-act"><div class="tda">
          <button class="bic" data-edit-pel="${p.$id}">${I.edit}</button>
          <button class="bic" data-del-pel="${p.$id}" style="color:var(--er)">${I.trash}</button>
        </div></td>
      </tr>`}).join('')}
    </tbody></table></div>
    ${renderPager(filtered.length, S.data.pelanggan.length)}`
    : `<div class="empty">${I.users}
       <p>${q?'Tidak ada hasil pencarian.':'Belum ada data pelanggan.'}</p>
       ${!q?`<button class="btn btn-p btn-sm" id="btn-add-pel2" style="margin-top:12px">${I.plus} Tambah Pelanggan Pertama</button>`:''}
       </div>`}
  </div>`
}

// ─── PEMBELIAN LIST ───────────────────────────────────────────
const renderPembelian = () => {
  const q = S.search.toLowerCase()
  const filtered = S.data.pembelian.filter(p=>p.no_pembelian?.toLowerCase().includes(q)||supName(p.supplier_id).toLowerCase().includes(q))
  const items = paginate(filtered)
  return `
  <div class="ph"><div><h1 class="ptit">Transaksi Pembelian</h1><p class="psub">${S.data.pembelian.length} transaksi</p></div>
    <button class="btn btn-p btn-sm" id="btn-add-beli">${I.plus} Catat Pembelian</button></div>
  <div class="tw">
    <div class="ttb"><div class="ttit">Riwayat Pembelian</div>
      <input class="si-inp" id="sch" placeholder="Cari faktur / supplier…" value="${S.search}" autocomplete="off"/></div>
    ${items.length?`<div class="tbl-scroll"><table class="rt"><thead><tr><th>No. Faktur</th><th>Tanggal</th><th>Supplier</th><th class="tr">Total</th><th>Status</th><th></th></tr></thead>
    <tbody>${items.map(p=>`<tr>
      <td data-label="No. Faktur" class="fm">${p.no_pembelian}</td>
      <td data-label="Tanggal">${fmtDate(p.tanggal_pembelian)}</td>
      <td data-label="Supplier" class="td">${supName(p.supplier_id)}</td>
      <td data-label="Total" class="tr"><strong>${fmt(p.total_pembelian)}</strong></td>
      <td data-label="Status"><span class="badge ${p.status==='lunas'?'bg':'bo'}">${p.status||'lunas'}</span></td>
      <td class="td-act"><button class="bic" data-view-beli="${p.$id}" title="Detail">${I.eye}</button></td>
    </tr>`).join('')}</tbody></table></div>
    ${renderPager(filtered.length, S.data.pembelian.length)}`
    :`<div class="empty">${I.cart}<p>Belum ada transaksi pembelian.</p></div>`}
  </div>`
}

// ─── PENJUALAN LIST ───────────────────────────────────────────
const renderPenjualan = () => {
  const q = S.search.toLowerCase()
  const filtered = S.data.penjualan.filter(p=>p.no_penjualan?.toLowerCase().includes(q))
  const items = paginate(filtered)
  return `
  <div class="ph"><div><h1 class="ptit">Transaksi Penjualan</h1><p class="psub">${S.data.penjualan.length} transaksi</p></div>
    <button class="btn btn-p btn-sm" id="btn-add-jual">${I.plus} Catat Penjualan</button></div>
  <div class="tw">
    <div class="ttb"><div class="ttit">Riwayat Penjualan</div>
      <input class="si-inp" id="sch" placeholder="Cari faktur…" value="${S.search}" autocomplete="off"/></div>
    ${items.length?`<div class="tbl-scroll"><table class="rt"><thead><tr><th>No. Faktur</th><th>Tanggal</th><th class="tr">Total Jual</th><th class="tr">HPP (FIFO)</th><th class="tr">Laba Kotor</th><th></th></tr></thead>
    <tbody>${items.map(p=>`<tr>
      <td data-label="No. Faktur" class="fm">${p.no_penjualan}</td>
      <td data-label="Tanggal">${fmtDate(p.tanggal_penjualan)}</td>
      <td data-label="Total Jual" class="tr">${fmt(p.total_harga_jual)}</td>
      <td data-label="HPP (FIFO)" class="tr td">${fmt(p.total_harga_pokok)}</td>
      <td data-label="Laba Kotor" class="tr"><span class="badge bg">${fmt(p.laba_kotor)}</span></td>
      <td class="td-act"><button class="bic" data-view-jual="${p.$id}" title="Detail">${I.eye}</button></td>
    </tr>`).join('')}</tbody></table></div>
    ${renderPager(filtered.length, S.data.penjualan.length)}`
    :`<div class="empty">${I.tag}<p>Belum ada transaksi penjualan.</p></div>`}
  </div>`
}

// ─── KARTU STOK ───────────────────────────────────────────────
const renderKartuStok = () => {
  const q = S.search.toLowerCase()
  const filtered = S.data.kartuStok.filter(k=>
    brgName(k.barang_id).toLowerCase().includes(q)||k.referensi_no?.toLowerCase().includes(q))
  const items = paginate(filtered)
  return `
  <div class="ph"><div><h1 class="ptit">Kartu Stok FIFO</h1>
    <p class="psub">Mutasi persediaan perpetual — HPP otomatis per batch</p></div></div>
  <div class="tw">
    <div class="ttb"><div class="ttit">Mutasi Barang</div>
      <input class="si-inp" id="sch" placeholder="Cari barang / faktur…" value="${S.search}" autocomplete="off"/></div>
    ${items.length?`<div class="tbl-scroll"><table class="rt"><thead><tr>
      <th>Tanggal</th><th>Barang</th><th>Jenis</th><th>Referensi</th>
      <th class="tr">Masuk Qty</th><th class="tr">Masuk Harga</th>
      <th class="tr">Keluar Qty</th><th class="tr">Keluar HPP</th>
      <th class="tr">Saldo Qty</th><th class="tr">Nilai Saldo</th>
    </tr></thead>
    <tbody>${items.map(k=>`<tr>
      <td data-label="Tanggal" style="white-space:nowrap">${fmtDate(k.tanggal)}</td>
      <td data-label="Barang" class="fm">${brgName(k.barang_id)}</td>
      <td data-label="Jenis"><span class="badge ${k.jenis==='masuk'?'bg':'bo'}">${k.jenis==='masuk'?'↓ Masuk':'↑ Keluar'}</span></td>
      <td data-label="Referensi" class="td">${k.referensi_no||'-'}</td>
      <td data-label="Masuk Qty" class="tr">${k.masuk_qty?`<strong>${fmtNum(k.masuk_qty)}</strong>`:'-'}</td>
      <td data-label="Masuk Harga" class="tr">${k.masuk_harga?fmt(k.masuk_harga):'-'}</td>
      <td data-label="Keluar Qty" class="tr">${k.keluar_qty?`<strong>${fmtNum(k.keluar_qty)}</strong>`:'-'}</td>
      <td data-label="Keluar HPP" class="tr">${k.keluar_harga?`<span class="hpp-hint">${fmt(k.keluar_harga)}</span>`:'-'}</td>
      <td data-label="Saldo Qty" class="tr"><strong>${fmtNum(k.saldo_qty)}</strong></td>
      <td data-label="Nilai Saldo" class="tr">${fmt(k.saldo_nilai)}</td>
    </tr>`).join('')}</tbody></table></div>
    ${renderPager(filtered.length, S.data.kartuStok.length)}`
    :`<div class="empty">${I.chart}<p>Belum ada mutasi stok. Lakukan transaksi pembelian untuk memulai.</p></div>`}
  </div>`
}

// ─── LAPORAN KEUANGAN ─────────────────────────────────────────
const renderLaporan = () => {
  const lf   = S.laporanFilter
  const tahunOpts = Array.from({length:5},(_,i)=>new Date().getFullYear()-i)
  const aktif = S.data.laporan.find(l=>l.periode===
    (lf.bulan ? `${lf.tahun}-${String(lf.bulan).padStart(2,'0')}` : `${lf.tahun}`))

  const pctBar = (val, max) => {
    if (!max) return ''
    const p = Math.min(100, Math.round((val/max)*100))
    return `<div style="height:4px;background:var(--border);border-radius:2px;margin-top:4px;overflow:hidden">
      <div style="height:100%;width:${p}%;background:var(--ac);border-radius:2px"></div></div>`
  }

  return `
  <div class="ph"><div><h1 class="ptit">Laporan Keuangan</h1>
    <p class="psub">Laba Rugi & Neraca Persediaan — FIFO</p></div></div>

  <!-- Generator -->
  <div class="gen-box">
    <div class="f"><label>Tahun</label>
      <select id="lap-tahun">
        ${tahunOpts.map(y=>`<option value="${y}" ${lf.tahun==y?'selected':''}>${y}</option>`).join('')}
      </select></div>
    <div class="f"><label>Bulan (kosongkan = tahunan)</label>
      <select id="lap-bulan">
        <option value="">-- Semua Bulan (Tahunan) --</option>
        ${BULAN.map((b,i)=>`<option value="${i+1}" ${lf.bulan==i+1?'selected':''}>${b}</option>`).join('')}
      </select></div>
    <button class="btn btn-p btn-sm" id="btn-gen-lap" style="height:40px;align-self:flex-end">
      ${I.gen} Generate Laporan</button>
  </div>

  <!-- Tabs periode tersimpan -->
  ${S.data.laporan.length ? `
  <div class="period-tabs">
    ${S.data.laporan.slice(0,12).map(l=>`
      <button class="ptab ${aktif?.$id===l.$id?'on':''}" data-lap-id="${l.$id}">${l.periode}</button>
    `).join('')}
  </div>` : ''}

  ${aktif ? `
  <!-- LAPORAN AKTIF -->
  <div class="lap-grid">

    <!-- Laporan Laba Rugi -->
    <div class="lr-card">
      <div class="lr-title">📊 Laporan Laba Rugi — ${aktif.periode}</div>
      <div class="lr-row"><span class="lr-lbl">Pendapatan Penjualan</span>
        <span class="lr-val">${fmt(aktif.total_penjualan)}</span></div>
      ${pctBar(aktif.total_penjualan, aktif.total_penjualan)}
      <div class="lr-row"><span class="lr-lbl">Harga Pokok Penjualan (HPP)</span>
        <span class="lr-val ter">(${fmt(aktif.hpp)})</span></div>
      ${pctBar(aktif.hpp, aktif.total_penjualan)}
      <div class="lr-total">
        <span class="lr-lbl">Laba Kotor</span>
        <span class="lr-val">${fmt(aktif.laba_kotor)}</span>
      </div>
      <div style="margin-top:12px">
        <div class="lr-row"><span class="lr-lbl">Beban Operasional</span>
          <span class="lr-val ter">(${fmt(aktif.beban_operasional||0)})</span></div>
      </div>
      <div class="lr-total" style="margin-top:8px;background:${aktif.laba_bersih>=0?'var(--acl)':'var(--erl)'}">
        <span class="lr-lbl" style="color:${aktif.laba_bersih>=0?'var(--ach)':'var(--er)'}">Laba Bersih</span>
        <span class="lr-val" style="color:${aktif.laba_bersih>=0?'var(--ach)':'var(--er)'}">${fmt(aktif.laba_bersih)}</span>
      </div>
    </div>

    <!-- Neraca Ringkas -->
    <div class="lr-card">
      <div class="lr-title">🏦 Neraca Ringkas — ${aktif.periode}</div>
      <div style="font-size:.75rem;font-weight:600;color:var(--t3);letter-spacing:.07em;text-transform:uppercase;margin-bottom:8px">AKTIVA LANCAR</div>
      <div class="lr-row"><span class="lr-lbl">Nilai Persediaan Akhir</span>
        <span class="lr-val">${fmt(aktif.nilai_persediaan_akhir)}</span></div>
      <div class="lr-row"><span class="lr-lbl">Pendapatan Penjualan</span>
        <span class="lr-val">${fmt(aktif.total_penjualan)}</span></div>
      <hr style="margin:10px 0"/>
      <div style="font-size:.75rem;font-weight:600;color:var(--t3);letter-spacing:.07em;text-transform:uppercase;margin-bottom:8px">AKTIVITAS PERIODE</div>
      <div class="lr-row"><span class="lr-lbl">Total Pembelian</span>
        <span class="lr-val ter">${fmt(aktif.total_pembelian)}</span></div>
      <div class="lr-row"><span class="lr-lbl">Jml Transaksi Beli</span>
        <span class="lr-val">${fmtNum(aktif.jumlah_transaksi_beli||0)} transaksi</span></div>
      <div class="lr-row"><span class="lr-lbl">Jml Transaksi Jual</span>
        <span class="lr-val">${fmtNum(aktif.jumlah_transaksi_jual||0)} transaksi</span></div>
      <hr style="margin:10px 0"/>
      <div style="font-size:.75rem;font-weight:600;color:var(--t3);letter-spacing:.07em;text-transform:uppercase;margin-bottom:8px">MARGIN</div>
      <div class="lr-row"><span class="lr-lbl">Gross Margin</span>
        <span class="lr-val ta">${aktif.total_penjualan?Math.round((aktif.laba_kotor/aktif.total_penjualan)*100):0}%</span></div>
      <div class="lr-row"><span class="lr-lbl">Rasio HPP / Penjualan</span>
        <span class="lr-val">${aktif.total_penjualan?Math.round((aktif.hpp/aktif.total_penjualan)*100):0}%</span></div>
      <div class="lr-row"><span class="lr-lbl">Jenis Laporan</span>
        <span class="lr-val"><span class="badge bp">${aktif.jenis_laporan}</span></span></div>
    </div>
  </div>

  <!-- Tabel semua laporan tersimpan -->
  <div class="tw">
    <div class="ttb"><div class="ttit">Riwayat Laporan Tersimpan</div>
      <span class="tx td">${S.data.laporan.length} periode</span></div>
    <div class="tbl-scroll"><table class="rt"><thead><tr>
      <th>Periode</th><th>Jenis</th>
      <th class="tr">Penjualan</th><th class="tr">HPP</th>
      <th class="tr">Laba Kotor</th><th class="tr">Laba Bersih</th>
      <th class="tr">Persediaan Akhir</th><th>Dibuat</th>
    </tr></thead>
    <tbody>${S.data.laporan.map(l=>`<tr>
      <td data-label="Periode" class="fm">${l.periode}</td>
      <td data-label="Jenis"><span class="badge ${l.jenis_laporan==='bulanan'?'bb':'bp'}">${l.jenis_laporan}</span></td>
      <td data-label="Penjualan" class="tr">${fmt(l.total_penjualan)}</td>
      <td data-label="HPP" class="tr td">${fmt(l.hpp)}</td>
      <td data-label="Laba Kotor" class="tr">${fmt(l.laba_kotor)}</td>
      <td data-label="Laba Bersih" class="tr"><strong class="${l.laba_bersih>=0?'ta':'ter'}">${fmt(l.laba_bersih)}</strong></td>
      <td data-label="Persediaan Akhir" class="tr">${fmt(l.nilai_persediaan_akhir)}</td>
      <td data-label="Dibuat" class="td">${fmtDate(l.tanggal_dibuat)}</td>
    </tr>`).join('')}</tbody></table></div>
  </div>`
  : `
  <div class="empty" style="background:var(--w);border:1px solid var(--bl);border-radius:var(--r);padding:56px 24px">
    ${I.file}
    <p style="margin-bottom:16px">Pilih tahun &amp; bulan, lalu klik <strong>Generate Laporan</strong> untuk membuat laporan keuangan.</p>
    <p class="tx td">Laporan dihitung otomatis dari data transaksi pembelian, penjualan, dan kartu stok FIFO.</p>
  </div>`}
  `
}

// ─── MODALS ───────────────────────────────────────────────────
const renderModal = () => {
  const m = S.modal; if (!m) return ''
  const wrap = (cls, inner) => `<div class="mov" id="mov"><div class="mo ${cls||''}">${inner}</div></div>`
  const head = t => `<div class="moh"><div class="mot">${t}</div><button class="mox" id="mcls">×</button></div>`
  const foot = (sid, sl) => `<div class="mof"><button class="btn btn-g btn-sm" id="mcan">Batal</button><button class="btn btn-p btn-sm" id="${sid}">${sl}</button></div>`

  // BARANG FORM
  if (m.type==='barang') {
    const b=m.data||{}
    return wrap('',`${head(b.$id?'Edit Barang':'Tambah Barang')}
    <div class="mob"><div class="fg">
      <div class="f"><label>Kode Barang *</label><input id="f-kb" value="${b.kode_barang||''}" placeholder="BRG-001"/></div>
      <div class="f"><label>Nama Barang *</label><input id="f-nb" value="${b.nama_barang||''}" placeholder="Jagung"/></div>
      <div class="f"><label>Satuan *</label><input id="f-sat" value="${b.satuan||''}" placeholder="Kg"/></div>
      <div class="f"><label>Kategori</label><select id="f-kat"><option value="">Pilih…</option>
        ${['Pakan','Obat','Suplemen','Peralatan','Lainnya'].map(k=>`<option ${b.kategori===k?'selected':''} value="${k}">${k}</option>`).join('')}
      </select></div>
      <div class="f"><label>Stok Ideal</label><input type="number" id="f-sa" value="${b.stok_awal||0}" min="0" step=".01"/></div>
      <div class="f"><label>Stok Saat Ini</label><input type="number" id="f-ss" value="${b.stok_sekarang||0}" min="0" step=".01" disabled style="opacity:.55;cursor:not-allowed;background:var(--off)"/></div>
      <div class="f full"><label>Harga Jual (Rp)</label><input type="number" id="f-hj" value="${b.harga_jual||0}" min="0" step="100"/></div>
      <div class="f full"><label>Keterangan</label><input id="f-ket" value="${b.keterangan||''}" placeholder="Opsional"/></div>
    </div></div>${foot('msb-brg',b.$id?'Simpan Perubahan':'Tambah Barang')}`)
  }

  // SUPPLIER FORM
  if (m.type==='supplier') {
    const s=m.data||{}
    return wrap('',`${head(s.$id?'Edit Supplier':'Tambah Supplier')}
    <div class="mob"><div class="fg">
      <div class="f"><label>Kode Supplier *</label><input id="f-ks" value="${s.kode_supplier||''}" placeholder="SUP-001"/></div>
      <div class="f"><label>Nama Supplier *</label><input id="f-ns" value="${s.nama_supplier||''}" placeholder="PT. Pakan Mandiri"/></div>
      <div class="f"><label>Nama Kontak</label><input id="f-nk" value="${s.nama_kontak||''}" placeholder="Budi Santoso"/></div>
      <div class="f"><label>Telepon</label><input id="f-tel" value="${s.telepon||''}" placeholder="08123456789"/></div>
      <div class="f"><label>Email</label><input type="email" id="f-em" value="${s.email||''}" placeholder="supplier@email.com"/></div>
      <div class="f"><label>Kota</label><input id="f-kot" value="${s.kota||''}" placeholder="Semarang"/></div>
      <div class="f full"><label>Alamat</label><input id="f-alm" value="${s.alamat||''}" placeholder="Jl. Raya No. 1…"/></div>
      <div class="f full"><label>Keterangan</label><input id="f-kets" value="${s.keterangan||''}" placeholder="Opsional"/></div>
    </div></div>${foot('msb-sup',s.$id?'Simpan Perubahan':'Tambah Supplier')}`)
  }

  // PELANGGAN FORM
  if (m.type==='pelanggan') {
    const p=m.data||{}
    return wrap('',`${head(p.$id?'Edit Pelanggan':'Tambah Pelanggan')}
    <div class="mob"><div class="fg">
      <div class="f"><label>Kode Pelanggan *</label><input id="f-kp" value="${p.kode_pelanggan||''}" placeholder="PEL-001"/></div>
      <div class="f"><label>Nama Pelanggan *</label><input id="f-np" value="${p.nama_pelanggan||''}" placeholder="Budi Santoso"/></div>
      <div class="f"><label>Telepon</label><input id="f-telp" value="${p.telepon||''}" placeholder="08123456789"/></div>
      <div class="f"><label>Email</label><input type="email" id="f-emp" value="${p.email||''}" placeholder="pelanggan@email.com"/></div>
      <div class="f"><label>Kota</label><input id="f-kotp" value="${p.kota||''}" placeholder="Semarang"/></div>
      <div class="f"><label>Jenis</label><select id="f-jenp">
        ${['Perorangan','Perusahaan','Reseller','Lainnya'].map(j=>`<option ${(p.jenis||'Perorangan')===j?'selected':''} value="${j}">${j}</option>`).join('')}
      </select></div>
      <div class="f full"><label>Alamat</label><input id="f-almp" value="${p.alamat||''}" placeholder="Jl. Raya No. 1…"/></div>
      <div class="f full"><label>Keterangan</label><input id="f-ketp" value="${p.keterangan||''}" placeholder="Opsional"/></div>
    </div></div>${foot('msb-pel',p.$id?'Simpan Perubahan':'Tambah Pelanggan')}`)
  }

  // PEMBELIAN FORM (master-detail)
  if (m.type==='beli-form') {
    const d=S.draft||{header:{},rows:[]}; const h=d.header
    const tot=d.rows.reduce((s,r)=>s+r.subtotal,0)
    const supOpts=S.data.supplier.map(s=>`<option value="${s.$id}" ${h.supplier_id===s.$id?'selected':''}>${s.nama_supplier}</option>`).join('')
    const brgOpts=S.data.barang.map(b=>`<option value="${b.$id}" data-h="${b.harga_jual||0}">${b.nama_barang} (Stok: ${fmtNum(b.stok_sekarang)} ${b.satuan})</option>`).join('')
    return wrap('mo-lg',`${head('Form Pembelian Baru')}
    <div class="mob">
      <div class="fg mb3">
        <div class="f"><label>No. Faktur *</label><input id="h-nob" value="${h.no_pembelian||genNo('PB')}"/></div>
        <div class="f"><label>Tanggal *</label><input type="date" id="h-tgl" value="${h.tanggal_pembelian||new Date().toISOString().split('T')[0]}"/></div>
        <div class="f"><label>Supplier *</label><select id="h-sup" required><option value="">-- Pilih Supplier --</option>${supOpts}</select></div>
        <div class="f"><label>Status Bayar</label><select id="h-sts">
          <option value="lunas" ${h.status==='lunas'?'selected':''}>Lunas</option>
          <option value="hutang" ${h.status==='hutang'?'selected':''}>Hutang</option>
        </select></div>
        <div class="f full"><label>Keterangan</label><input id="h-ket" value="${h.keterangan||''}" placeholder="Opsional"/></div>
      </div><hr/>
      <div class="info-box">ℹ Setiap baris pembelian akan membuat <strong>batch FIFO baru</strong>. HPP penjualan nanti dihitung otomatis dari batch tertua.</div>
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px">
        <div style="font-weight:600;font-size:.87rem">Daftar Barang Dibeli</div>
        <button class="btn btn-g btn-sm" id="btn-add-rb">${I.plus} Tambah Baris</button>
      </div>
      <div class="dt-wrap">
        <table class="dt"><thead><tr>
          <th style="min-width:210px">Barang</th><th style="min-width:90px">Jumlah</th>
          <th style="min-width:130px">Harga Beli/unit (Rp)</th><th style="min-width:120px;text-align:right">Subtotal</th><th style="width:36px"></th>
        </tr></thead>
        <tbody id="rows-b">
          ${d.rows.length?d.rows.map((r,i)=>rowBeliHtml(r,i,brgOpts)).join('')
            :`<tr id="empty-rb"><td colspan="5" style="text-align:center;color:var(--t3);padding:20px;font-size:.83rem">
              Klik "+ Tambah Baris" untuk menambahkan barang</td></tr>`}
        </tbody></table>
        <div class="dt-foot">
          <span class="td tx">${d.rows.length} baris item</span>
          <div class="dt-tot">Total: <strong id="tot-b">${fmt(tot)}</strong></div>
        </div>
      </div>
    </div>${foot('msb-beli','Simpan & Proses FIFO')}`)
  }

  // PENJUALAN FORM (master-detail)
  if (m.type==='jual-form') {
    const d=S.draft||{header:{},rows:[]}; const h=d.header
    const totJ=d.rows.reduce((s,r)=>s+r.subtotal_jual,0)
    const plOpts=S.data.pelanggan.map(p=>`<option value="${p.$id}" ${h.pelanggan_id===p.$id?'selected':''}>${p.nama_pelanggan}</option>`).join('')
    const brgOpts=S.data.barang.map(b=>`<option value="${b.$id}" data-j="${b.harga_jual||0}" data-stok="${b.stok_sekarang||0}">${b.nama_barang} (Stok: ${fmtNum(b.stok_sekarang)} ${b.satuan})</option>`).join('')
    return wrap('mo-lg',`${head('Form Penjualan Baru')}
    <div class="mob">
      <div class="fg mb3">
        <div class="f"><label>No. Faktur *</label><input id="h-noj" value="${h.no_penjualan||genNo('PJ')}"/></div>
        <div class="f"><label>Tanggal *</label><input type="date" id="h-tglj" value="${h.tanggal_penjualan||new Date().toISOString().split('T')[0]}"/></div>
        <div class="f full"><label>Pelanggan (Opsional)</label>
          <select id="h-pel"><option value="">-- Umum --</option>${plOpts}</select></div>
        <div class="f full"><label>Keterangan</label><input id="h-ketj" value="${h.keterangan||''}" placeholder="Opsional"/></div>
      </div><hr/>
      <div class="info-box">ℹ <strong>HPP dihitung otomatis</strong> dari batch pembelian tertua (FIFO) saat Anda klik Simpan. Kolom HPP di bawah hanya estimasi — nilai final dari database.</div>
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px">
        <div style="font-weight:600;font-size:.87rem">Daftar Barang Terjual</div>
        <button class="btn btn-g btn-sm" id="btn-add-rj">${I.plus} Tambah Baris</button>
      </div>
      <div class="dt-wrap">
        <table class="dt"><thead><tr>
          <th style="min-width:210px">Barang</th><th style="min-width:80px">Jumlah</th>
          <th style="min-width:120px">Harga Jual/unit (Rp)</th>
          <th style="min-width:110px;text-align:right">Subtotal Jual</th><th style="width:36px"></th>
        </tr></thead>
        <tbody id="rows-j">
          ${d.rows.length?d.rows.map((r,i)=>rowJualHtml(r,i,brgOpts)).join('')
            :`<tr id="empty-rj"><td colspan="5" style="text-align:center;color:var(--t3);padding:20px;font-size:.83rem">
              Klik "+ Tambah Baris" untuk menambahkan barang</td></tr>`}
        </tbody></table>
        <div class="dt-foot">
          <span class="td tx">${d.rows.length} baris item</span>
          <div><div style="font-size:.76rem;color:var(--in)">HPP dihitung FIFO saat simpan</div>
          <div class="dt-tot">Total Jual: <strong id="tot-j">${fmt(totJ)}</strong></div></div>
        </div>
      </div>
    </div>${foot('msb-jual','Simpan & Hitung HPP FIFO')}`)
  }

  // VIEW DETAIL PEMBELIAN
  if (m.type==='view-beli') {
    const {header:h, rows} = m.data
    return wrap('',`${head('Detail Pembelian')}
    <div class="mob">
      <div class="dv-row"><span class="dv-lbl">No. Faktur</span><span class="dv-val fm">${h.no_pembelian}</span></div>
      <div class="dv-row"><span class="dv-lbl">Tanggal</span><span class="dv-val">${fmtDate(h.tanggal_pembelian)}</span></div>
      <div class="dv-row"><span class="dv-lbl">Supplier</span><span class="dv-val">${supName(h.supplier_id)}</span></div>
      <div class="dv-row"><span class="dv-lbl">Status</span><span class="dv-val"><span class="badge ${h.status==='lunas'?'bg':'bo'}">${h.status||'lunas'}</span></span></div>
      ${h.keterangan?`<div class="dv-row"><span class="dv-lbl">Keterangan</span><span class="dv-val">${h.keterangan}</span></div>`:''}
      <hr/>
      <div style="font-weight:600;font-size:.85rem;margin-bottom:10px">Rincian Barang & Batch FIFO</div>
      ${rows.length?`<div class="dt-wrap"><table class="dt"><thead><tr>
        <th>Barang</th><th class="tr">Jumlah</th><th class="tr">Harga Beli</th><th class="tr">Subtotal</th><th class="tr">Sisa Batch</th>
      </tr></thead><tbody>
        ${rows.map(r=>`<tr>
          <td>${brgName(r.barang_id)}</td><td class="tr">${fmtNum(r.jumlah_masuk)}</td>
          <td class="tr">${fmt(r.harga_beli_satuan)}</td><td class="tr"><strong>${fmt(r.subtotal)}</strong></td>
          <td class="tr"><span class="badge ${r.sisa_stok_batch>0?'bg':'br'}">${fmtNum(r.sisa_stok_batch)}</span></td>
        </tr>`).join('')}
      </tbody></table>
      <div class="dt-foot"><span class="td tx">${rows.length} item</span>
        <div class="dt-tot">Total: <strong>${fmt(h.total_pembelian)}</strong></div>
      </div></div>`:'<p class="td ts">Tidak ada detail.</p>'}
    </div><div class="mof"><button class="btn btn-g btn-sm" data-close-modal>Tutup</button></div>`)
  }

  // VIEW DETAIL PENJUALAN
  if (m.type==='view-jual') {
    const {header:h, rows} = m.data
    return wrap('',`${head('Detail Penjualan')}
    <div class="mob">
      <div class="dv-row"><span class="dv-lbl">No. Faktur</span><span class="dv-val fm">${h.no_penjualan}</span></div>
      <div class="dv-row"><span class="dv-lbl">Tanggal</span><span class="dv-val">${fmtDate(h.tanggal_penjualan)}</span></div>
      <div class="dv-row"><span class="dv-lbl">Total Penjualan</span><span class="dv-val">${fmt(h.total_harga_jual)}</span></div>
      <div class="dv-row"><span class="dv-lbl">HPP (FIFO)</span><span class="dv-val td">${fmt(h.total_harga_pokok)}</span></div>
      <div class="dv-row"><span class="dv-lbl">Laba Kotor</span><span class="dv-val ta fm">${fmt(h.laba_kotor)}</span></div>
      ${h.keterangan?`<div class="dv-row"><span class="dv-lbl">Keterangan</span><span class="dv-val">${h.keterangan}</span></div>`:''}
      <hr/>
      <div style="font-weight:600;font-size:.85rem;margin-bottom:10px">Rincian Barang</div>
      ${rows.length?`<div class="dt-wrap"><table class="dt"><thead><tr>
        <th>Barang</th><th class="tr">Qty</th><th class="tr">Harga Jual</th>
        <th class="tr">HPP/unit (FIFO)</th><th class="tr">Laba/unit</th><th class="tr">Subtotal</th>
      </tr></thead><tbody>
        ${rows.map(r=>`<tr>
          <td>${brgName(r.barang_id)}</td><td class="tr">${fmtNum(r.jumlah_keluar)}</td>
          <td class="tr">${fmt(r.harga_jual_satuan)}</td>
          <td class="tr"><span class="hpp-hint">${fmt(r.hpp_satuan)}</span></td>
          <td class="tr ta">${fmt((r.harga_jual_satuan||0)-(r.hpp_satuan||0))}</td>
          <td class="tr"><strong>${fmt(r.subtotal_jual)}</strong></td>
        </tr>`).join('')}
      </tbody></table>
      <div class="dt-foot"><span class="td tx">${rows.length} item</span>
        <div class="dt-tot">Total: <strong>${fmt(h.total_harga_jual)}</strong></div>
      </div></div>`:'<p class="td ts">Tidak ada detail.</p>'}
    </div><div class="mof"><button class="btn btn-g btn-sm" data-close-modal>Tutup</button></div>`)
  }
  return ''
}

// ─── ROW HTML HELPERS ─────────────────────────────────────────
const rowBeliHtml = (row,i,brgOpts) => `
  <tr data-row="${i}">
    <td><select class="rb-b" data-i="${i}"><option value="">-- Pilih Barang --</option>
      ${brgOpts.replace(`value="${row.barang_id}"`,`value="${row.barang_id}" selected`)}</select></td>
    <td><input type="number" class="rb-q" data-i="${i}" value="${row.jumlah||1}" min=".01" step=".01"/></td>
    <td><input type="number" class="rb-h" data-i="${i}" value="${row.harga_satuan||0}" min="0" step="100"/></td>
    <td class="tr"><strong class="rb-s" data-i="${i}">${fmt(row.subtotal||0)}</strong></td>
    <td><button class="bic rb-x" data-i="${i}" style="color:var(--er)">${I.trash}</button></td>
  </tr>`

const rowJualHtml = (row,i,brgOpts) => `
  <tr data-row="${i}">
    <td><select class="rj-b" data-i="${i}"><option value="">-- Pilih Barang --</option>
      ${brgOpts.replace(`value="${row.barang_id}"`,`value="${row.barang_id}" selected`)}</select></td>
    <td><input type="number" class="rj-q" data-i="${i}" value="${row.jumlah||1}" min=".01" step=".01"/></td>
    <td><input type="number" class="rj-hj" data-i="${i}" value="${row.harga_jual||0}" min="0" step="100"/></td>
    <td class="tr"><strong class="rj-s" data-i="${i}">${fmt(row.subtotal_jual||0)}</strong></td>
    <td><button class="bic rj-x" data-i="${i}" style="color:var(--er)">${I.trash}</button></td>
  </tr>`

// ─── SYNC DRAFT ───────────────────────────────────────────────
const syncB = () => {
  if (!S.draft) return
  S.draft.header.no_pembelian      = document.getElementById('h-nob')?.value.trim()
  S.draft.header.tanggal_pembelian = document.getElementById('h-tgl')?.value
  S.draft.header.supplier_id       = document.getElementById('h-sup')?.value||null
  S.draft.header.status            = document.getElementById('h-sts')?.value
  S.draft.header.keterangan        = document.getElementById('h-ket')?.value.trim()
  S.draft.rows.forEach((_,i) => {
    S.draft.rows[i].barang_id    = document.querySelector(`.rb-b[data-i="${i}"]`)?.value
    S.draft.rows[i].jumlah       = parseFloat(document.querySelector(`.rb-q[data-i="${i}"]`)?.value)||0
    S.draft.rows[i].harga_satuan = parseFloat(document.querySelector(`.rb-h[data-i="${i}"]`)?.value)||0
    S.draft.rows[i].subtotal     = S.draft.rows[i].jumlah * S.draft.rows[i].harga_satuan
  })
}
const syncJ = () => {
  if (!S.draft) return
  S.draft.header.no_penjualan      = document.getElementById('h-noj')?.value.trim()
  S.draft.header.tanggal_penjualan = document.getElementById('h-tglj')?.value
  S.draft.header.pelanggan_id      = document.getElementById('h-pel')?.value||null
  S.draft.header.keterangan        = document.getElementById('h-ketj')?.value.trim()
  S.draft.rows.forEach((_,i) => {
    S.draft.rows[i].barang_id    = document.querySelector(`.rj-b[data-i="${i}"]`)?.value
    S.draft.rows[i].jumlah       = parseFloat(document.querySelector(`.rj-q[data-i="${i}"]`)?.value)||0
    S.draft.rows[i].harga_jual   = parseFloat(document.querySelector(`.rj-hj[data-i="${i}"]`)?.value)||0
    S.draft.rows[i].subtotal_jual= S.draft.rows[i].jumlah * S.draft.rows[i].harga_jual
  })
}

// Live subtotal update (no re-render)
const liveTotB = (i) => {
  const q=parseFloat(document.querySelector(`.rb-q[data-i="${i}"]`)?.value)||0
  const h=parseFloat(document.querySelector(`.rb-h[data-i="${i}"]`)?.value)||0
  const el=document.querySelector(`.rb-s[data-i="${i}"]`); if(el) el.textContent=fmt(q*h)
  let t=0; document.querySelectorAll('[data-row]').forEach(tr=>{
    const ii=tr.dataset.row
    t+=(parseFloat(document.querySelector(`.rb-q[data-i="${ii}"]`)?.value)||0)*
       (parseFloat(document.querySelector(`.rb-h[data-i="${ii}"]`)?.value)||0)
  }); const ft=document.getElementById('tot-b'); if(ft) ft.textContent=fmt(t)
}
const liveTotJ = (i) => {
  const q=parseFloat(document.querySelector(`.rj-q[data-i="${i}"]`)?.value)||0
  const h=parseFloat(document.querySelector(`.rj-hj[data-i="${i}"]`)?.value)||0
  const el=document.querySelector(`.rj-s[data-i="${i}"]`); if(el) el.textContent=fmt(q*h)
  let t=0; document.querySelectorAll('[data-row]').forEach(tr=>{
    const ii=tr.dataset.row
    t+=(parseFloat(document.querySelector(`.rj-q[data-i="${ii}"]`)?.value)||0)*
       (parseFloat(document.querySelector(`.rj-hj[data-i="${ii}"]`)?.value)||0)
  }); const ft=document.getElementById('tot-j'); if(ft) ft.textContent=fmt(t)
}

// ─── MODAL EVENTS ─────────────────────────────────────────────
// Dipanggil setelah renderModalOnly() dan di akhir attachEvents()
const attachModalEvents = () => {
  const closeModal = () => { S.modal=null; S.draft=null; renderModalOnly() }

  // × header, Batal footer, Tutup footer view, overlay
  document.getElementById('mcls')?.addEventListener('click', closeModal)
  document.getElementById('mcan')?.addEventListener('click', closeModal)
  document.querySelectorAll('[data-close-modal]').forEach(el=>el.addEventListener('click', closeModal))
  document.getElementById('mov')?.addEventListener('click', e=>{
    if(e.target===e.currentTarget) closeModal()
  })

  // ── BARANG form (dibuka dari page, tapi save-nya dalam modal) ──
  document.getElementById('msb-brg')?.addEventListener('click',()=>{
    const id=S.modal?.data?.$id
    const data={kode_barang:document.getElementById('f-kb').value.trim(),nama_barang:document.getElementById('f-nb').value.trim(),
      satuan:document.getElementById('f-sat').value.trim(),kategori:document.getElementById('f-kat').value,
      stok_awal:parseFloat(document.getElementById('f-sa').value)||0,stok_sekarang:parseFloat(document.getElementById('f-ss').value)||0,
      harga_jual:parseFloat(document.getElementById('f-hj').value)||0,keterangan:document.getElementById('f-ket').value.trim(),aktif:true}
    if(!data.kode_barang||!data.nama_barang||!data.satuan){toast('Kode, nama, satuan wajib.','err');return}
    saveBarang(data,id||null)
  })

  // ── SUPPLIER form ──
  document.getElementById('msb-sup')?.addEventListener('click',()=>{
    const id=S.modal?.data?.$id
    const data={kode_supplier:document.getElementById('f-ks').value.trim(),nama_supplier:document.getElementById('f-ns').value.trim(),
      nama_kontak:document.getElementById('f-nk').value.trim(),telepon:document.getElementById('f-tel').value.trim(),
      email:document.getElementById('f-em').value.trim(),kota:document.getElementById('f-kot').value.trim(),
      alamat:document.getElementById('f-alm').value.trim(),keterangan:document.getElementById('f-kets').value.trim(),aktif:true}
    if(!data.kode_supplier||!data.nama_supplier){toast('Kode dan nama wajib.','err');return}
    saveSupplier(data,id||null)
  })

  // ── PELANGGAN form ──
  document.getElementById('msb-pel')?.addEventListener('click',()=>{
    const id=S.modal?.data?.$id
    const data={
      kode_pelanggan : document.getElementById('f-kp').value.trim(),
      nama_pelanggan : document.getElementById('f-np').value.trim(),
      telepon        : document.getElementById('f-telp').value.trim(),
      email          : document.getElementById('f-emp').value.trim(),
      kota           : document.getElementById('f-kotp').value.trim(),
      jenis          : document.getElementById('f-jenp').value,
      alamat         : document.getElementById('f-almp').value.trim(),
      keterangan     : document.getElementById('f-ketp').value.trim(),
      aktif          : true,
    }
    if(!data.kode_pelanggan||!data.nama_pelanggan){toast('Kode dan nama wajib.','err');return}
    savePelanggan(data,id||null)
  })

  // ── PEMBELIAN form rows ──
  document.getElementById('btn-add-rb')?.addEventListener('click',()=>{
    syncB(); S.draft.rows.push({barang_id:'',jumlah:1,harga_satuan:0,subtotal:0})
    renderModalOnly()})
  document.querySelectorAll('.rb-b').forEach(sel=>sel.addEventListener('change',e=>{
    const i=e.target.dataset.i; const opt=e.target.options[e.target.selectedIndex]
    const hEl=document.querySelector(`.rb-h[data-i="${i}"]`); if(hEl&&opt.dataset.h) hEl.value=opt.dataset.h
    liveTotB(i)}))
  document.querySelectorAll('.rb-q,.rb-h').forEach(inp=>inp.addEventListener('input',e=>liveTotB(e.target.dataset.i)))
  document.querySelectorAll('.rb-x').forEach(btn=>btn.addEventListener('click',e=>{
    syncB(); S.draft.rows.splice(parseInt(e.currentTarget.dataset.i),1); renderModalOnly()}))
  document.getElementById('msb-beli')?.addEventListener('click',()=>{syncB();savePembelian()})

  // ── PENJUALAN form rows ──
  document.getElementById('btn-add-rj')?.addEventListener('click',()=>{
    syncJ(); S.draft.rows.push({barang_id:'',jumlah:1,harga_jual:0,subtotal_jual:0})
    renderModalOnly()})
  document.querySelectorAll('.rj-b').forEach(sel=>sel.addEventListener('change',e=>{
    const i=e.target.dataset.i; const opt=e.target.options[e.target.selectedIndex]
    const hEl=document.querySelector(`.rj-hj[data-i="${i}"]`); if(hEl&&opt.dataset.j) hEl.value=opt.dataset.j
    liveTotJ(i)}))
  document.querySelectorAll('.rj-q,.rj-hj').forEach(inp=>inp.addEventListener('input',e=>liveTotJ(e.target.dataset.i)))
  document.querySelectorAll('.rj-x').forEach(btn=>btn.addEventListener('click',e=>{
    syncJ(); S.draft.rows.splice(parseInt(e.currentTarget.dataset.i),1); renderModalOnly()}))
  document.getElementById('msb-jual')?.addEventListener('click',()=>{syncJ();savePenjualan()})
}

// Update only the modal DOM — no shell re-render, no flicker
const renderModalOnly = () => {
  const root = document.getElementById('modal-root')
  if (!root) { render(); return }
  root.innerHTML = S.modal ? renderModal() : ''
  attachModalEvents()
}

// ─── EVENTS ───────────────────────────────────────────────────
const attachEvents = () => {
  // nav & sidebar
  document.querySelectorAll('[data-nav]').forEach(el=>el.addEventListener('click',()=>go(el.dataset.nav)))
  document.getElementById('mbtn')?.addEventListener('click',()=>{S.sidebar=!S.sidebar;render()})
  document.getElementById('sov')?.addEventListener('click',()=>{S.sidebar=false;render()})

  // auth
  document.getElementById('lbtn')?.addEventListener('click',logout)
  document.getElementById('lf')?.addEventListener('submit',e=>{e.preventDefault();login(document.getElementById('le').value,document.getElementById('lp').value)})
  document.getElementById('ff')?.addEventListener('submit',e=>{e.preventDefault();forgotPw(document.getElementById('fe').value)})

  // reset password (dari link email)
  document.getElementById('rf')?.addEventListener('submit', e => {
    e.preventDefault()
    const p = S.resetParams
    if (!p) { toast('Link reset tidak valid.', 'err'); return }
    resetPw(p.userId, p.secret,
      document.getElementById('rp1').value,
      document.getElementById('rp2').value)
  })
  // live match indicator
  const rp1 = document.getElementById('rp1')
  const rp2 = document.getElementById('rp2')
  const matchEl = document.getElementById('pw-match')
  const checkMatch = () => {
    if (!matchEl || !rp2.value) { if(matchEl) matchEl.textContent=''; return }
    if (rp1.value === rp2.value) {
      matchEl.innerHTML = '<span style="color:var(--ac)">✓ Password cocok</span>'
    } else {
      matchEl.innerHTML = '<span style="color:var(--er)">✕ Password tidak cocok</span>'
    }
  }
  rp1?.addEventListener('input', checkMatch)
  rp2?.addEventListener('input', checkMatch)

  // search
  // search — debounce 280ms, reset ke halaman 1
  const doSearch = debounce(val => { S.search = val; S.pg = 1; render() })
  document.getElementById('sch')?.addEventListener('input', e => doSearch(e.target.value))

  // pagination — page jump dan per-page selector
  document.querySelectorAll('[data-pg]').forEach(el => el.addEventListener('click', () => {
    const p = parseInt(el.dataset.pg); if (!isNaN(p) && p >= 1) { S.pg = p; render() }
  }))
  document.querySelectorAll('[data-pp]').forEach(el => el.addEventListener('click', () => {
    S.perPage = parseInt(el.dataset.pp); S.pg = 1; render()
  }))

  // ── BARANG ──
  document.getElementById('btn-add-brg')?.addEventListener('click',()=>{S.modal={type:'barang',data:{}};renderModalOnly()})
  document.querySelectorAll('[data-edit-brg]').forEach(el=>el.addEventListener('click',()=>{
    S.modal={type:'barang',data:S.data.barang.find(x=>x.$id===el.dataset.editBrg)};renderModalOnly()}))
  document.querySelectorAll('[data-del-brg]').forEach(el=>el.addEventListener('click',()=>deleteBarang(el.dataset.delBrg)))

  // ── SUPPLIER ──
  document.getElementById('btn-add-sup')?.addEventListener('click',()=>{S.modal={type:'supplier',data:{}};renderModalOnly()})
  document.querySelectorAll('[data-edit-sup]').forEach(el=>el.addEventListener('click',()=>{
    S.modal={type:'supplier',data:S.data.supplier.find(x=>x.$id===el.dataset.editSup)};renderModalOnly()}))
  document.querySelectorAll('[data-del-sup]').forEach(el=>el.addEventListener('click',()=>deleteSupplier(el.dataset.delSup)))

  // ── PELANGGAN ──
  document.getElementById('btn-add-pel')?.addEventListener('click',()=>{S.modal={type:'pelanggan',data:{}};renderModalOnly()})
  document.getElementById('btn-add-pel2')?.addEventListener('click',()=>{S.modal={type:'pelanggan',data:{}};renderModalOnly()})
  document.querySelectorAll('[data-edit-pel]').forEach(el=>el.addEventListener('click',()=>{
    S.modal={type:'pelanggan',data:S.data.pelanggan.find(x=>x.$id===el.dataset.editPel)};renderModalOnly()}))
  document.querySelectorAll('[data-del-pel]').forEach(el=>el.addEventListener('click',()=>deletePelanggan(el.dataset.delPel)))

  // ── PEMBELIAN ──
  document.getElementById('btn-add-beli')?.addEventListener('click',()=>{S.draft={header:{},rows:[]};S.modal={type:'beli-form'};renderModalOnly()})
  document.querySelectorAll('[data-view-beli]').forEach(el=>el.addEventListener('click',async()=>{
    const h=S.data.pembelian.find(p=>p.$id===el.dataset.viewBeli); busy(true)
    const rows=await fetchDetailBeli(h.$id); busy(false)
    S.modal={type:'view-beli',data:{header:h,rows}}; renderModalOnly()}))

  // ── PENJUALAN ──
  document.getElementById('btn-add-jual')?.addEventListener('click',()=>{S.draft={header:{},rows:[]};S.modal={type:'jual-form'};renderModalOnly()})
  document.querySelectorAll('[data-view-jual]').forEach(el=>el.addEventListener('click',async()=>{
    const h=S.data.penjualan.find(p=>p.$id===el.dataset.viewJual); busy(true)
    const rows=await fetchDetailJual(h.$id); busy(false)
    S.modal={type:'view-jual',data:{header:h,rows}}; renderModalOnly()}))

  // ── LAPORAN ──
  document.getElementById('lap-tahun')?.addEventListener('change',e=>{S.laporanFilter.tahun=parseInt(e.target.value);render()})
  document.getElementById('lap-bulan')?.addEventListener('change',e=>{S.laporanFilter.bulan=parseInt(e.target.value)||'';render()})
  document.getElementById('btn-gen-lap')?.addEventListener('click',()=>{
    generateLaporan(S.laporanFilter.tahun, S.laporanFilter.bulan||null)})
  document.querySelectorAll('[data-lap-id]').forEach(el=>el.addEventListener('click',()=>{
    const l=S.data.laporan.find(x=>x.$id===el.dataset.lapId)
    if(!l) return
    const [yr,mo]=(l.periode||'').split('-')
    S.laporanFilter.tahun=parseInt(yr)||new Date().getFullYear()
    S.laporanFilter.bulan=mo?parseInt(mo):''
    render()
  }))

  // modal close (dari shell — untuk modal yang dibuka via render() penuh)
  attachModalEvents()
}

// ─── PWA ─────────────────────────────────────────────────────
if ('serviceWorker' in navigator)
  window.addEventListener('load',()=>navigator.serviceWorker.register('/sw.js').catch(()=>{}))

// ─── BOOT ────────────────────────────────────────────────────
injectCSS(); render(); checkSession()