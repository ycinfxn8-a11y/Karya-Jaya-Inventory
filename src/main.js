// ============================================================
//  KARYA JAYA INVENTORY — main.js
//  Vite + Vanilla JS + Appwrite
//  Sistem Informasi Akuntansi Inventory (Metode FIFO)
// ============================================================

import { Client, Account, Databases, Query, ID } from 'appwrite'

// ─── APPWRITE CONFIG ─────────────────────────────────────────
const APPWRITE_ENDPOINT = import.meta.env.VITE_APPWRITE_ENDPOINT   || 'https://cloud.appwrite.io/v1'
const APPWRITE_PROJECT_ID = import.meta.env.VITE_APPWRITE_PROJECT_ID || 'YOUR_PROJECT_ID'
const DATABASE_ID = import.meta.env.VITE_APPWRITE_DB_ID ||'karya_jaya_db'

const C = {
  BARANG: 'barang',
  SUPPLIER: 'supplier',
  PELANGGAN: 'pelanggan',
  PEMBELIAN: 'pembelian',
  DETAIL_PEMBELIAN: 'detail_pembelian',
  PENJUALAN: 'penjualan',
  DETAIL_PENJUALAN: 'detail_penjualan',
  KARTU_STOK: 'kartu_stok_fifo',
  LAPORAN: 'laporan_keuangan',
}

const client = new Client().setEndpoint(APPWRITE_ENDPOINT).setProject(APPWRITE_PROJECT_ID)
const account = new Account(client)
const db = new Databases(client)

// ─── STATE ───────────────────────────────────────────────────
let state = {
  user: null,
  page: 'login',       // login | forgot | dashboard | barang | pembelian | penjualan | laporan | stok
  loading: false,
  toast: null,
  sidebar: false,
  data: {
    barang: [], supplier: [], pelanggan: [],
    pembelian: [], penjualan: [], kartuStok: [],
    dashStats: null,
  },
  modal: null,         // { type, data }
  tableFilter: '',
}

// ─── ROUTER ──────────────────────────────────────────────────
const navigate = (page, opts = {}) => {
  state.page = page
  state.sidebar = false
  state.tableFilter = ''
  if (opts.data) state.data = { ...state.data, ...opts.data }
  render()
  if (page === 'dashboard') loadDashboard()
  if (page === 'barang') loadBarang()
  if (page === 'pembelian') loadPembelian()
  if (page === 'penjualan') loadPenjualan()
  if (page === 'stok') loadKartuStok()
  if (page === 'laporan') loadLaporan()
  window.scrollTo(0, 0)
}

// ─── TOAST ───────────────────────────────────────────────────
const showToast = (msg, type = 'success') => {
  state.toast = { msg, type }
  render()
  setTimeout(() => { state.toast = null; render() }, 3500)
}

// ─── AUTH ─────────────────────────────────────────────────────
const checkSession = async () => {
  try {
    state.user = await account.get()
    navigate('dashboard')
  } catch {
    navigate('login')
  }
}

const login = async (email, password) => {
  setLoading(true)
  try {
    await account.createEmailPasswordSession(email, password)
    state.user = await account.get()
    showToast(`Selamat datang, ${state.user.name || state.user.email}!`)
    navigate('dashboard')
  } catch (e) {
    showToast(e.message || 'Login gagal. Periksa email & password.', 'error')
  } finally {
    setLoading(false)
  }
}

const logout = async () => {
  try {
    await account.deleteSession('current')
  } catch {}
  state.user = null
  navigate('login')
  showToast('Berhasil keluar.')
}

const forgotPassword = async (email) => {
  setLoading(true)
  try {
    await account.createRecovery(email, `${window.location.origin}/reset`)
    showToast('Email reset password telah dikirim. Cek inbox Anda.')
    navigate('login')
  } catch (e) {
    showToast(e.message || 'Gagal mengirim email reset.', 'error')
  } finally {
    setLoading(false)
  }
}

const setLoading = (v) => { state.loading = v; render() }

// ─── DATA LOADERS ─────────────────────────────────────────────
const loadDashboard = async () => {
  try {
    const [barang, pembelian, penjualan] = await Promise.all([
      db.listDocuments(DATABASE_ID, C.BARANG, [Query.limit(100)]),
      db.listDocuments(DATABASE_ID, C.PEMBELIAN, [Query.orderDesc('$createdAt'), Query.limit(5)]),
      db.listDocuments(DATABASE_ID, C.PENJUALAN, [Query.orderDesc('$createdAt'), Query.limit(5)]),
    ])
    const totalNilaiStok = barang.documents.reduce((s, b) => s + (b.stok_sekarang * b.harga_jual || 0), 0)
    const totalPenjualanBulan = penjualan.documents.reduce((s, p) => s + (p.total_harga_jual || 0), 0)
    const totalLabaBulan = penjualan.documents.reduce((s, p) => s + (p.laba_kotor || 0), 0)
    state.data.dashStats = {
      jumlahBarang: barang.total,
      nilaiStok: totalNilaiStok,
      penjualanBulan: totalPenjualanBulan,
      labaBulan: totalLabaBulan,
      recentPembelian: pembelian.documents,
      recentPenjualan: penjualan.documents,
    }
    render()
  } catch (e) { showToast('Gagal memuat dashboard.', 'error') }
}

const loadBarang = async () => {
  setLoading(true)
  try {
    const r = await db.listDocuments(DATABASE_ID, C.BARANG, [Query.orderAsc('nama_barang'), Query.limit(100)])
    state.data.barang = r.documents; render()
  } catch { showToast('Gagal memuat data barang.', 'error') }
  finally { setLoading(false) }
}

const loadPembelian = async () => {
  setLoading(true)
  try {
    const [p, s] = await Promise.all([
      db.listDocuments(DATABASE_ID, C.PEMBELIAN, [Query.orderDesc('tanggal_pembelian'), Query.limit(100)]),
      db.listDocuments(DATABASE_ID, C.SUPPLIER, [Query.orderAsc('nama_supplier'), Query.limit(100)]),
    ])
    state.data.pembelian = p.documents
    state.data.supplier = s.documents
    render()
  } catch { showToast('Gagal memuat data pembelian.', 'error') }
  finally { setLoading(false) }
}

const loadPenjualan = async () => {
  setLoading(true)
  try {
    const [p, b, pl] = await Promise.all([
      db.listDocuments(DATABASE_ID, C.PENJUALAN, [Query.orderDesc('tanggal_penjualan'), Query.limit(100)]),
      db.listDocuments(DATABASE_ID, C.BARANG, [Query.orderAsc('nama_barang'), Query.limit(100)]),
      db.listDocuments(DATABASE_ID, C.PELANGGAN, [Query.orderAsc('nama_pelanggan'), Query.limit(100)]),
    ])
    state.data.penjualan = p.documents
    state.data.barang = b.documents
    state.data.pelanggan = pl.documents
    render()
  } catch { showToast('Gagal memuat data penjualan.', 'error') }
  finally { setLoading(false) }
}

const loadKartuStok = async () => {
  setLoading(true)
  try {
    const [ks, b] = await Promise.all([
      db.listDocuments(DATABASE_ID, C.KARTU_STOK, [Query.orderDesc('tanggal'), Query.limit(200)]),
      db.listDocuments(DATABASE_ID, C.BARANG, [Query.orderAsc('nama_barang'), Query.limit(100)]),
    ])
    state.data.kartuStok = ks.documents
    state.data.barang = b.documents
    render()
  } catch { showToast('Gagal memuat kartu stok.', 'error') }
  finally { setLoading(false) }
}

const loadLaporan = async () => {
  setLoading(true)
  try {
    const r = await db.listDocuments(DATABASE_ID, C.LAPORAN, [Query.orderDesc('periode'), Query.limit(50)])
    state.data.laporan = r.documents; render()
  } catch { showToast('Gagal memuat laporan.', 'error') }
  finally { setLoading(false) }
}

// ─── CRUD ─────────────────────────────────────────────────────
const saveBarang = async (data, id = null) => {
  setLoading(true)
  try {
    if (id) await db.updateDocument(DATABASE_ID, C.BARANG, id, data)
    else await db.createDocument(DATABASE_ID, C.BARANG, ID.unique(), data)
    showToast(id ? 'Data barang diperbarui.' : 'Barang berhasil ditambahkan.')
    state.modal = null
    loadBarang()
  } catch (e) { showToast(e.message || 'Gagal menyimpan barang.', 'error') }
  finally { setLoading(false) }
}

const deleteBarang = async (id) => {
  if (!confirm('Hapus barang ini? Stok terkait juga akan terpengaruh.')) return
  setLoading(true)
  try {
    await db.deleteDocument(DATABASE_ID, C.BARANG, id)
    showToast('Barang dihapus.'); loadBarang()
  } catch (e) { showToast(e.message || 'Gagal menghapus.', 'error') }
  finally { setLoading(false) }
}

// ─── UTILS ───────────────────────────────────────────────────
const fmt = (n) => new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', minimumFractionDigits: 0 }).format(n || 0)
const fmtDate = (d) => d ? new Date(d).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' }) : '-'
const fmtNum = (n) => new Intl.NumberFormat('id-ID').format(n || 0)

// ─── CSS ──────────────────────────────────────────────────────
const injectStyles = () => {
  if (document.getElementById('kj-styles')) return
  const style = document.createElement('style')
  style.id = 'kj-styles'
  style.textContent = `
    *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }

    :root {
      --white: #ffffff;
      --off: #f8f7f5;
      --surface: #fdfcfb;
      --border: #e8e4de;
      --border-light: #f0ede8;
      --text: #1a1814;
      --text-2: #5a554e;
      --text-3: #9a948c;
      --accent: #2d6a4f;
      --accent-light: #e8f4ee;
      --accent-hover: #245c43;
      --gold: #c9933a;
      --gold-light: #fdf6e8;
      --danger: #c0392b;
      --danger-light: #fdf0ee;
      --info: #2471a3;
      --info-light: #eaf3fb;
      --shadow-xs: 0 1px 2px rgba(0,0,0,0.04);
      --shadow-sm: 0 2px 8px rgba(0,0,0,0.06);
      --shadow-md: 0 4px 20px rgba(0,0,0,0.08);
      --shadow-lg: 0 8px 40px rgba(0,0,0,0.12);
      --radius: 12px;
      --radius-sm: 8px;
      --radius-lg: 18px;
      --font-display: 'DM Serif Display', Georgia, serif;
      --font-body: 'DM Sans', system-ui, sans-serif;
      --sidebar-w: 260px;
      --header-h: 64px;
      --transition: 0.2s cubic-bezier(0.4, 0, 0.2, 1);
    }

    html { font-size: 16px; -webkit-text-size-adjust: 100%; }

    body {
      font-family: var(--font-body);
      background: var(--off);
      color: var(--text);
      min-height: 100dvh;
      line-height: 1.6;
      overflow-x: hidden;
    }

    #app { min-height: 100dvh; }

    /* ── AUTH LAYOUT ── */
    .auth-wrap {
      min-height: 100dvh;
      display: grid;
      grid-template-columns: 1fr 1fr;
      animation: fadeIn 0.5s ease;
    }
    @media (max-width: 768px) {
      .auth-wrap { grid-template-columns: 1fr; }
    }

    .auth-panel {
      background: var(--accent);
      display: flex;
      flex-direction: column;
      justify-content: flex-end;
      padding: 48px;
      position: relative;
      overflow: hidden;
    }
    @media (max-width: 768px) { .auth-panel { display: none; } }

    .auth-panel::before {
      content: '';
      position: absolute; inset: 0;
      background: url("data:image/svg+xml,%3Csvg width='60' height='60' viewBox='0 0 60 60' xmlns='http://www.w3.org/2000/svg'%3E%3Cg fill='none' fill-rule='evenodd'%3E%3Cg fill='%23ffffff' fill-opacity='0.04'%3E%3Cpath d='M36 34v-4h-2v4h-4v2h4v4h2v-4h4v-2h-4zm0-30V0h-2v4h-4v2h4v4h2V6h4V4h-4zM6 34v-4H4v4H0v2h4v4h2v-4h4v-2H6zM6 4V0H4v4H0v2h4v4h2V6h4V4H6z'/%3E%3C/g%3E%3C/g%3E%3C/svg%3E");
    }

    .auth-panel-logo {
      position: absolute; top: 48px; left: 48px;
      font-family: var(--font-display);
      font-size: 1.5rem;
      color: rgba(255,255,255,0.9);
      letter-spacing: -0.02em;
    }

    .auth-panel-content { position: relative; z-index: 1; }

    .auth-panel-badge {
      display: inline-block;
      background: rgba(255,255,255,0.15);
      color: rgba(255,255,255,0.9);
      padding: 6px 14px;
      border-radius: 100px;
      font-size: 0.75rem;
      font-weight: 500;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      margin-bottom: 20px;
      backdrop-filter: blur(8px);
    }

    .auth-panel h2 {
      font-family: var(--font-display);
      font-size: clamp(2rem, 3.5vw, 2.8rem);
      color: #fff;
      line-height: 1.15;
      margin-bottom: 16px;
      letter-spacing: -0.02em;
    }

    .auth-panel p {
      color: rgba(255,255,255,0.7);
      font-size: 0.95rem;
      font-weight: 300;
      line-height: 1.7;
    }

    .auth-panel-stats {
      display: flex;
      gap: 24px;
      margin-top: 40px;
      padding-top: 32px;
      border-top: 1px solid rgba(255,255,255,0.15);
    }

    .auth-stat { flex: 1; }
    .auth-stat-num {
      font-family: var(--font-display);
      font-size: 1.6rem;
      color: #fff;
      line-height: 1;
    }
    .auth-stat-label {
      font-size: 0.75rem;
      color: rgba(255,255,255,0.6);
      margin-top: 4px;
    }

    .auth-form-wrap {
      background: var(--white);
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 48px 40px;
    }
    @media (max-width: 480px) { .auth-form-wrap { padding: 32px 24px; } }

    .auth-form-inner { width: 100%; max-width: 380px; }

    .auth-mobile-logo {
      display: none;
      font-family: var(--font-display);
      font-size: 1.5rem;
      color: var(--accent);
      margin-bottom: 8px;
      letter-spacing: -0.02em;
    }
    @media (max-width: 768px) { .auth-mobile-logo { display: block; } }

    .auth-tagline {
      font-size: 0.8rem;
      color: var(--text-3);
      margin-bottom: 40px;
      letter-spacing: 0.04em;
      text-transform: uppercase;
    }

    .auth-title {
      font-family: var(--font-display);
      font-size: 2rem;
      color: var(--text);
      letter-spacing: -0.02em;
      margin-bottom: 6px;
      line-height: 1.2;
    }

    .auth-subtitle {
      font-size: 0.9rem;
      color: var(--text-3);
      margin-bottom: 36px;
    }

    /* ── FORM ELEMENTS ── */
    .field { margin-bottom: 20px; }

    .field label {
      display: block;
      font-size: 0.8rem;
      font-weight: 500;
      color: var(--text-2);
      margin-bottom: 6px;
      letter-spacing: 0.02em;
    }

    .field input, .field select, .field textarea {
      width: 100%;
      padding: 12px 16px;
      border: 1.5px solid var(--border);
      border-radius: var(--radius-sm);
      font-family: var(--font-body);
      font-size: 0.95rem;
      color: var(--text);
      background: var(--white);
      outline: none;
      transition: border-color var(--transition), box-shadow var(--transition);
      appearance: none;
    }

    .field input:focus, .field select:focus, .field textarea:focus {
      border-color: var(--accent);
      box-shadow: 0 0 0 3px var(--accent-light);
    }

    .field input::placeholder { color: var(--text-3); }

    .input-icon-wrap { position: relative; }
    .input-icon-wrap input { padding-left: 44px; }
    .input-icon {
      position: absolute;
      left: 14px;
      top: 50%;
      transform: translateY(-50%);
      color: var(--text-3);
      pointer-events: none;
    }

    /* ── BUTTONS ── */
    .btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      padding: 12px 24px;
      border-radius: var(--radius-sm);
      font-family: var(--font-body);
      font-size: 0.9rem;
      font-weight: 500;
      cursor: pointer;
      border: none;
      transition: all var(--transition);
      text-decoration: none;
      white-space: nowrap;
      user-select: none;
    }

    .btn:disabled { opacity: 0.6; pointer-events: none; }

    .btn-primary {
      background: var(--accent);
      color: #fff;
      width: 100%;
      padding: 14px;
      font-size: 0.95rem;
    }
    .btn-primary:hover { background: var(--accent-hover); transform: translateY(-1px); box-shadow: var(--shadow-sm); }
    .btn-primary:active { transform: translateY(0); }

    .btn-ghost {
      background: transparent;
      color: var(--accent);
      border: 1.5px solid var(--border);
    }
    .btn-ghost:hover { border-color: var(--accent); background: var(--accent-light); }

    .btn-sm { padding: 7px 14px; font-size: 0.8rem; border-radius: 6px; }

    .btn-danger { background: var(--danger); color: #fff; }
    .btn-danger:hover { background: #a93226; }

    .btn-icon {
      width: 36px; height: 36px;
      padding: 0;
      border-radius: 8px;
      background: transparent;
      border: 1.5px solid var(--border);
      color: var(--text-2);
      display: inline-flex; align-items: center; justify-content: center;
      cursor: pointer;
      transition: all var(--transition);
    }
    .btn-icon:hover { background: var(--off); border-color: var(--text-3); }

    .link {
      color: var(--accent);
      font-size: 0.875rem;
      text-decoration: none;
      font-weight: 500;
      cursor: pointer;
      transition: color var(--transition);
    }
    .link:hover { color: var(--accent-hover); text-decoration: underline; }

    /* ── APP SHELL ── */
    .app-shell {
      display: flex;
      min-height: 100dvh;
    }

    /* ── SIDEBAR ── */
    .sidebar {
      width: var(--sidebar-w);
      background: var(--white);
      border-right: 1px solid var(--border-light);
      display: flex;
      flex-direction: column;
      position: fixed;
      left: 0; top: 0; bottom: 0;
      z-index: 200;
      transition: transform var(--transition);
      box-shadow: var(--shadow-sm);
    }

    @media (max-width: 1024px) {
      .sidebar {
        transform: translateX(-100%);
      }
      .sidebar.open {
        transform: translateX(0);
        box-shadow: var(--shadow-lg);
      }
    }

    .sidebar-logo {
      padding: 24px 24px 20px;
      border-bottom: 1px solid var(--border-light);
    }
    .sidebar-logo-name {
      font-family: var(--font-display);
      font-size: 1.3rem;
      color: var(--text);
      letter-spacing: -0.02em;
    }
    .sidebar-logo-sub {
      font-size: 0.72rem;
      color: var(--text-3);
      text-transform: uppercase;
      letter-spacing: 0.06em;
    }

    .sidebar-nav { flex: 1; padding: 16px 12px; overflow-y: auto; }

    .nav-section-label {
      font-size: 0.68rem;
      font-weight: 600;
      color: var(--text-3);
      letter-spacing: 0.1em;
      text-transform: uppercase;
      padding: 12px 12px 6px;
    }

    .nav-item {
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 10px 12px;
      border-radius: var(--radius-sm);
      color: var(--text-2);
      font-size: 0.9rem;
      font-weight: 400;
      cursor: pointer;
      transition: all var(--transition);
      margin-bottom: 2px;
      text-decoration: none;
    }
    .nav-item:hover { background: var(--off); color: var(--text); }
    .nav-item.active {
      background: var(--accent-light);
      color: var(--accent);
      font-weight: 500;
    }
    .nav-item svg { flex-shrink: 0; opacity: 0.8; }
    .nav-item.active svg { opacity: 1; }

    .sidebar-user {
      padding: 16px;
      border-top: 1px solid var(--border-light);
    }

    .sidebar-user-card {
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 12px;
      border-radius: var(--radius-sm);
      background: var(--off);
    }

    .user-avatar {
      width: 36px; height: 36px;
      border-radius: 50%;
      background: var(--accent);
      color: #fff;
      display: flex; align-items: center; justify-content: center;
      font-family: var(--font-display);
      font-size: 0.95rem;
      flex-shrink: 0;
    }

    .user-info { flex: 1; min-width: 0; }
    .user-name { font-size: 0.85rem; font-weight: 500; color: var(--text); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .user-role { font-size: 0.72rem; color: var(--text-3); }

    /* ── MAIN CONTENT ── */
    .main-content {
      flex: 1;
      margin-left: var(--sidebar-w);
      min-height: 100dvh;
      display: flex;
      flex-direction: column;
    }
    @media (max-width: 1024px) { .main-content { margin-left: 0; } }

    /* ── TOP BAR ── */
    .topbar {
      height: var(--header-h);
      background: var(--white);
      border-bottom: 1px solid var(--border-light);
      display: flex;
      align-items: center;
      padding: 0 28px;
      gap: 16px;
      position: sticky;
      top: 0;
      z-index: 100;
      box-shadow: var(--shadow-xs);
    }

    .topbar-menu-btn {
      display: none;
      align-items: center; justify-content: center;
      width: 40px; height: 40px;
      border-radius: 8px;
      border: 1.5px solid var(--border);
      background: transparent;
      cursor: pointer;
      color: var(--text-2);
      flex-shrink: 0;
    }
    @media (max-width: 1024px) { .topbar-menu-btn { display: flex; } }

    .topbar-title {
      font-family: var(--font-display);
      font-size: 1.15rem;
      color: var(--text);
      letter-spacing: -0.01em;
      flex: 1;
    }

    .topbar-actions { display: flex; align-items: center; gap: 10px; }

    .topbar-logout {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 8px 14px;
      border-radius: var(--radius-sm);
      border: 1.5px solid var(--border);
      background: transparent;
      color: var(--text-2);
      font-size: 0.85rem;
      font-family: var(--font-body);
      cursor: pointer;
      transition: all var(--transition);
    }
    .topbar-logout:hover { background: var(--danger-light); border-color: var(--danger); color: var(--danger); }

    /* ── PAGE CONTENT ── */
    .page { padding: 28px; flex: 1; }
    @media (max-width: 640px) { .page { padding: 20px 16px; } }

    .page-header {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 16px;
      margin-bottom: 28px;
      flex-wrap: wrap;
    }

    .page-title {
      font-family: var(--font-display);
      font-size: 1.7rem;
      color: var(--text);
      letter-spacing: -0.02em;
      line-height: 1.2;
    }
    .page-subtitle { font-size: 0.875rem; color: var(--text-3); margin-top: 4px; }

    /* ── CARDS ── */
    .card {
      background: var(--white);
      border: 1px solid var(--border-light);
      border-radius: var(--radius);
      box-shadow: var(--shadow-xs);
    }

    .card-pad { padding: 24px; }

    .stats-grid {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 16px;
      margin-bottom: 28px;
    }
    @media (max-width: 1100px) { .stats-grid { grid-template-columns: repeat(2, 1fr); } }
    @media (max-width: 540px) { .stats-grid { grid-template-columns: 1fr; } }

    .stat-card {
      background: var(--white);
      border: 1px solid var(--border-light);
      border-radius: var(--radius);
      padding: 20px 22px;
      box-shadow: var(--shadow-xs);
      transition: box-shadow var(--transition), transform var(--transition);
    }
    .stat-card:hover { box-shadow: var(--shadow-sm); transform: translateY(-1px); }

    .stat-icon {
      width: 40px; height: 40px;
      border-radius: 10px;
      display: flex; align-items: center; justify-content: center;
      margin-bottom: 16px;
    }

    .stat-val {
      font-family: var(--font-display);
      font-size: 1.5rem;
      color: var(--text);
      letter-spacing: -0.02em;
      line-height: 1;
      margin-bottom: 4px;
    }

    .stat-label { font-size: 0.8rem; color: var(--text-3); }
    .stat-trend { font-size: 0.75rem; color: var(--accent); margin-top: 6px; }

    /* ── TABLE ── */
    .table-wrap {
      overflow-x: auto;
      border-radius: var(--radius);
      border: 1px solid var(--border-light);
      background: var(--white);
      box-shadow: var(--shadow-xs);
    }

    .table-toolbar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 16px 20px;
      border-bottom: 1px solid var(--border-light);
      gap: 12px;
      flex-wrap: wrap;
    }

    .table-toolbar-title {
      font-weight: 600;
      font-size: 0.9rem;
      color: var(--text);
    }

    .search-input {
      padding: 8px 14px 8px 36px;
      border: 1.5px solid var(--border);
      border-radius: var(--radius-sm);
      font-family: var(--font-body);
      font-size: 0.875rem;
      width: 220px;
      outline: none;
      background: var(--off) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='%239a948c' stroke-width='2'%3E%3Ccircle cx='11' cy='11' r='8'/%3E%3Cpath d='m21 21-4.35-4.35'/%3E%3C/svg%3E") no-repeat 10px center;
      color: var(--text);
      transition: border-color var(--transition), box-shadow var(--transition);
    }
    .search-input:focus { border-color: var(--accent); box-shadow: 0 0 0 3px var(--accent-light); outline: none; }
    @media (max-width: 480px) { .search-input { width: 100%; } }

    table { width: 100%; border-collapse: collapse; min-width: 480px; }

    thead tr { background: var(--off); border-bottom: 1px solid var(--border-light); }
    th {
      padding: 10px 16px;
      text-align: left;
      font-size: 0.75rem;
      font-weight: 600;
      color: var(--text-3);
      letter-spacing: 0.06em;
      text-transform: uppercase;
      white-space: nowrap;
    }

    td { padding: 12px 16px; font-size: 0.875rem; color: var(--text); border-bottom: 1px solid var(--border-light); }
    tr:last-child td { border-bottom: none; }
    tr:hover td { background: var(--off); }

    .td-actions { display: flex; gap: 6px; align-items: center; }

    .badge {
      display: inline-flex;
      align-items: center;
      padding: 3px 10px;
      border-radius: 100px;
      font-size: 0.72rem;
      font-weight: 500;
      letter-spacing: 0.03em;
    }
    .badge-green { background: var(--accent-light); color: var(--accent); }
    .badge-gold { background: var(--gold-light); color: var(--gold); }
    .badge-red { background: var(--danger-light); color: var(--danger); }
    .badge-blue { background: var(--info-light); color: var(--info); }

    /* ── EMPTY STATE ── */
    .empty-state {
      text-align: center;
      padding: 56px 24px;
      color: var(--text-3);
    }
    .empty-state svg { margin-bottom: 16px; opacity: 0.4; }
    .empty-state p { font-size: 0.9rem; }

    /* ── MODAL ── */
    .modal-overlay {
      position: fixed;
      inset: 0;
      background: rgba(0,0,0,0.3);
      backdrop-filter: blur(4px);
      z-index: 500;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 24px;
      animation: fadeIn 0.15s ease;
    }

    .modal {
      background: var(--white);
      border-radius: var(--radius-lg);
      box-shadow: var(--shadow-lg);
      width: 100%;
      max-width: 500px;
      max-height: 90dvh;
      overflow-y: auto;
      animation: slideUp 0.2s ease;
    }

    .modal-header {
      padding: 24px 24px 0;
      display: flex;
      align-items: center;
      justify-content: space-between;
    }

    .modal-title { font-family: var(--font-display); font-size: 1.3rem; color: var(--text); }

    .modal-close {
      width: 32px; height: 32px;
      border-radius: 8px;
      border: none;
      background: var(--off);
      color: var(--text-2);
      display: flex; align-items: center; justify-content: center;
      cursor: pointer;
      font-size: 1.2rem;
      transition: background var(--transition);
    }
    .modal-close:hover { background: var(--border); }

    .modal-body { padding: 20px 24px 24px; }

    .modal-footer {
      padding: 16px 24px 24px;
      display: flex;
      gap: 10px;
      justify-content: flex-end;
      border-top: 1px solid var(--border-light);
    }

    /* ── OVERLAY (sidebar backdrop) ── */
    .sidebar-overlay {
      display: none;
      position: fixed; inset: 0;
      background: rgba(0,0,0,0.3);
      z-index: 150;
    }
    .sidebar-overlay.show { display: block; }

    /* ── TOAST ── */
    .toast-wrap {
      position: fixed;
      bottom: 24px; right: 24px;
      z-index: 1000;
      animation: slideInRight 0.3s ease;
    }
    @media (max-width: 480px) { .toast-wrap { left: 16px; right: 16px; bottom: 16px; } }

    .toast {
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 14px 18px;
      border-radius: var(--radius);
      font-size: 0.875rem;
      box-shadow: var(--shadow-md);
      max-width: 360px;
    }
    .toast-success { background: var(--accent); color: #fff; }
    .toast-error { background: var(--danger); color: #fff; }

    /* ── LOADER ── */
    .loader-wrap {
      display: flex; align-items: center; justify-content: center;
      padding: 48px;
    }
    .spinner {
      width: 32px; height: 32px;
      border: 3px solid var(--border);
      border-top-color: var(--accent);
      border-radius: 50%;
      animation: spin 0.7s linear infinite;
    }

    /* ── DASHBOARD GRID ── */
    .dash-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 20px;
    }
    @media (max-width: 900px) { .dash-grid { grid-template-columns: 1fr; } }

    .recent-table td:first-child { font-weight: 500; }
    .text-right { text-align: right; }

    /* ── DIVIDER ── */
    .divider { border: none; border-top: 1px solid var(--border-light); margin: 20px 0; }

    /* ── ANIMATIONS ── */
    @keyframes fadeIn {
      from { opacity: 0 }
      to { opacity: 1 }
    }
    @keyframes slideUp {
      from { opacity: 0; transform: translateY(16px) }
      to { opacity: 1; transform: translateY(0) }
    }
    @keyframes slideInRight {
      from { opacity: 0; transform: translateX(20px) }
      to { opacity: 1; transform: translateX(0) }
    }
    @keyframes spin {
      to { transform: rotate(360deg) }
    }

    /* ── RESPONSIVE HELPERS ── */
    .hide-mobile { }
    @media (max-width: 640px) { .hide-mobile { display: none !important; } }
    .flex { display: flex; }
    .gap-2 { gap: 8px; }
    .ml-auto { margin-left: auto; }
    .text-sm { font-size: 0.875rem; }
    .text-xs { font-size: 0.75rem; }
    .text-muted { color: var(--text-3); }
    .text-accent { color: var(--accent); }
    .font-medium { font-weight: 500; }
    .mt-4 { margin-top: 16px; }
    .mb-4 { margin-bottom: 16px; }

    /* ── FORM GRID ── */
    .form-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
    @media (max-width: 500px) { .form-grid { grid-template-columns: 1fr; } }
    .form-grid .full { grid-column: 1 / -1; }

    /* ── STOK INDICATOR ── */
    .stok-bar {
      height: 4px;
      background: var(--border);
      border-radius: 2px;
      overflow: hidden;
      margin-top: 6px;
    }
    .stok-fill {
      height: 100%;
      border-radius: 2px;
      transition: width 0.5s ease;
    }
  `
  document.head.appendChild(style)
}

// ─── SVG ICONS ────────────────────────────────────────────────
const icon = {
  home: `<svg width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>`,
  box: `<svg width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/></svg>`,
  cart: `<svg width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/><path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"/></svg>`,
  tag: `<svg width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><line x1="7" y1="7" x2="7.01" y2="7"/></svg>`,
  chart: `<svg width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>`,
  file: `<svg width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>`,
  edit: `<svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>`,
  trash: `<svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>`,
  plus: `<svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>`,
  logout: `<svg width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>`,
  email: `<svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/><polyline points="22,6 12,13 2,6"/></svg>`,
  lock: `<svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>`,
  menu: `<svg width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></svg>`,
  x: `<svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`,
  eye: `<svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>`,
}

// ─── RENDER ───────────────────────────────────────────────────
const render = () => {
  const app = document.getElementById('app')
  if (!app) return

  injectStyles()

  let html = ''

  if (!state.user) {
    html = state.page === 'forgot' ? renderForgot() : renderLogin()
  } else {
    html = renderApp()
  }

  if (state.toast) {
    html += `
      <div class="toast-wrap" id="toast">
        <div class="toast toast-${state.toast.type}">
          ${state.toast.type === 'success' ? '✓' : '✕'} ${state.toast.msg}
        </div>
      </div>`
  }

  if (state.modal) html += renderModal()

  app.innerHTML = html
  attachEvents()
}

// ─── LOGIN PAGE ───────────────────────────────────────────────
const renderLogin = () => `
  <div class="auth-wrap">
    <div class="auth-panel">
      <div class="auth-panel-logo">Karya Jaya</div>
      <div class="auth-panel-content">
        <span class="auth-panel-badge">Sistem Informasi Akuntansi</span>
        <h2>Kelola Inventory<br><em>Dengan Presisi</em></h2>
        <p>Pencatatan stok barang secara real-time menggunakan metode FIFO. Data akurat, laporan cepat, keputusan tepat.</p>
        <div class="auth-panel-stats">
          <div class="auth-stat"><div class="auth-stat-num">FIFO</div><div class="auth-stat-label">Metode Pencatatan</div></div>
          <div class="auth-stat"><div class="auth-stat-num">Real-time</div><div class="auth-stat-label">Update Stok</div></div>
          <div class="auth-stat"><div class="auth-stat-num">PWA</div><div class="auth-stat-label">Akses di mana saja</div></div>
        </div>
      </div>
    </div>

    <div class="auth-form-wrap">
      <div class="auth-form-inner">
        <div class="auth-mobile-logo">Karya Jaya</div>
        <div class="auth-tagline">Inventory · Peternakan Gedong Kendal</div>
        <h1 class="auth-title">Selamat Datang</h1>
        <p class="auth-subtitle">Masuk untuk mengelola data inventory Anda</p>

        <form id="login-form">
          <div class="field">
            <label>Email</label>
            <div class="input-icon-wrap">
              <span class="input-icon">${icon.email}</span>
              <input type="email" id="login-email" placeholder="admin@karyajaya.com" required autocomplete="email" />
            </div>
          </div>
          <div class="field">
            <label>Password</label>
            <div class="input-icon-wrap">
              <span class="input-icon">${icon.lock}</span>
              <input type="password" id="login-pass" placeholder="••••••••" required autocomplete="current-password" />
            </div>
          </div>

          <div style="text-align:right; margin-bottom:24px;">
            <span class="link" data-nav="forgot">Lupa password?</span>
          </div>

          <button type="submit" class="btn btn-primary" ${state.loading ? 'disabled' : ''}>
            ${state.loading ? '<span class="spinner" style="width:18px;height:18px;border-width:2px;"></span> Memproses...' : 'Masuk ke Dashboard'}
          </button>
        </form>
      </div>
    </div>
  </div>`

// ─── FORGOT PASSWORD PAGE ─────────────────────────────────────
const renderForgot = () => `
  <div class="auth-wrap">
    <div class="auth-panel">
      <div class="auth-panel-logo">Karya Jaya</div>
      <div class="auth-panel-content">
        <span class="auth-panel-badge">Pemulihan Akun</span>
        <h2>Reset<br><em>Password Anda</em></h2>
        <p>Masukkan email yang terdaftar. Kami akan mengirimkan tautan untuk membuat password baru.</p>
      </div>
    </div>

    <div class="auth-form-wrap">
      <div class="auth-form-inner">
        <div class="auth-mobile-logo">Karya Jaya</div>
        <div class="auth-tagline">Pemulihan Akun</div>
        <h1 class="auth-title">Lupa Password?</h1>
        <p class="auth-subtitle">Kami akan kirimkan tautan reset ke email Anda</p>

        <form id="forgot-form">
          <div class="field">
            <label>Email Terdaftar</label>
            <div class="input-icon-wrap">
              <span class="input-icon">${icon.email}</span>
              <input type="email" id="forgot-email" placeholder="email@karyajaya.com" required autocomplete="email" />
            </div>
          </div>

          <button type="submit" class="btn btn-primary" style="margin-bottom:16px;" ${state.loading ? 'disabled' : ''}>
            ${state.loading ? '<span class="spinner" style="width:18px;height:18px;border-width:2px;"></span> Mengirim...' : 'Kirim Link Reset'}
          </button>

          <div style="text-align:center;">
            <span class="link" data-nav="login">← Kembali ke Login</span>
          </div>
        </form>
      </div>
    </div>
  </div>`

// ─── APP SHELL ────────────────────────────────────────────────
const NAV = [
  { page: 'dashboard', label: 'Dashboard', icon: 'home', section: 'utama' },
  { page: 'barang', label: 'Data Barang', icon: 'box', section: 'utama' },
  { page: 'pembelian', label: 'Pembelian', icon: 'cart', section: 'transaksi' },
  { page: 'penjualan', label: 'Penjualan', icon: 'tag', section: 'transaksi' },
  { page: 'stok', label: 'Kartu Stok FIFO', icon: 'chart', section: 'laporan' },
  { page: 'laporan', label: 'Laporan Keuangan', icon: 'file', section: 'laporan' },
]

const renderApp = () => {
  const userInitial = (state.user?.name || state.user?.email || 'U')[0].toUpperCase()
  const sections = [...new Set(NAV.map(n => n.section))]

  return `
    <div class="app-shell">
      <!-- Sidebar Overlay -->
      <div class="sidebar-overlay ${state.sidebar ? 'show' : ''}" id="sidebar-overlay"></div>

      <!-- Sidebar -->
      <aside class="sidebar ${state.sidebar ? 'open' : ''}">
        <div class="sidebar-logo">
          <div class="sidebar-logo-name">Karya Jaya</div>
          <div class="sidebar-logo-sub">Sistem Inventory · FIFO</div>
        </div>

        <nav class="sidebar-nav">
          ${sections.map(sec => `
            <div class="nav-section-label">${sec}</div>
            ${NAV.filter(n => n.section === sec).map(n => `
              <div class="nav-item ${state.page === n.page ? 'active' : ''}" data-nav="${n.page}">
                ${icon[n.icon]} ${n.label}
              </div>`).join('')}
          `).join('')}
        </nav>

        <div class="sidebar-user">
          <div class="sidebar-user-card">
            <div class="user-avatar">${userInitial}</div>
            <div class="user-info">
              <div class="user-name">${state.user?.name || state.user?.email}</div>
              <div class="user-role">Administrator</div>
            </div>
          </div>
        </div>
      </aside>

      <!-- Main -->
      <div class="main-content">
        <header class="topbar">
          <button class="topbar-menu-btn" id="menu-btn">${icon.menu}</button>
          <div class="topbar-title">${NAV.find(n => n.page === state.page)?.label || 'Dashboard'}</div>
          <div class="topbar-actions">
            <button class="topbar-logout" id="logout-btn">${icon.logout} <span class="hide-mobile">Keluar</span></button>
          </div>
        </header>

        <main class="page">
          ${renderPage()}
        </main>
      </div>
    </div>`
}

const renderPage = () => {
  if (state.loading) return `<div class="loader-wrap"><div class="spinner"></div></div>`
  switch (state.page) {
    case 'dashboard': return renderDashboard()
    case 'barang': return renderBarang()
    case 'pembelian': return renderPembelian()
    case 'penjualan': return renderPenjualan()
    case 'stok': return renderKartuStok()
    case 'laporan': return renderLaporan()
    default: return '<p>Halaman tidak ditemukan.</p>'
  }
}

// ─── DASHBOARD ────────────────────────────────────────────────
const renderDashboard = () => {
  const s = state.data.dashStats
  if (!s) return `<div class="loader-wrap"><div class="spinner"></div></div>`

  return `
    <div class="page-header">
      <div>
        <h1 class="page-title">Dashboard</h1>
        <p class="page-subtitle">Ringkasan aktivitas Peternakan Karya Jaya</p>
      </div>
    </div>

    <div class="stats-grid">
      <div class="stat-card">
        <div class="stat-icon" style="background:var(--accent-light);">${icon.box}</div>
        <div class="stat-val">${fmtNum(s.jumlahBarang)}</div>
        <div class="stat-label">Total Jenis Barang</div>
        <div class="stat-trend">Aktif di sistem</div>
      </div>
      <div class="stat-card">
        <div class="stat-icon" style="background:var(--gold-light);">${icon.chart}</div>
        <div class="stat-val" style="font-size:1.2rem;">${fmt(s.nilaiStok)}</div>
        <div class="stat-label">Nilai Stok Sekarang</div>
        <div class="stat-trend">Berdasarkan harga jual</div>
      </div>
      <div class="stat-card">
        <div class="stat-icon" style="background:var(--info-light);">${icon.tag}</div>
        <div class="stat-val" style="font-size:1.2rem;">${fmt(s.penjualanBulan)}</div>
        <div class="stat-label">Total Penjualan</div>
        <div class="stat-trend">5 transaksi terakhir</div>
      </div>
      <div class="stat-card">
        <div class="stat-icon" style="background:#f0faf5;">${icon.file}</div>
        <div class="stat-val" style="font-size:1.2rem;">${fmt(s.labaBulan)}</div>
        <div class="stat-label">Laba Kotor</div>
        <div class="stat-trend">Setelah HPP (FIFO)</div>
      </div>
    </div>

    <div class="dash-grid">
      <div class="table-wrap">
        <div class="table-toolbar">
          <div class="table-toolbar-title">Pembelian Terbaru</div>
          <span class="link text-sm" data-nav="pembelian">Lihat semua →</span>
        </div>
        ${s.recentPembelian.length ? `
        <table>
          <thead><tr><th>No. Faktur</th><th>Tanggal</th><th class="text-right">Total</th></tr></thead>
          <tbody>
            ${s.recentPembelian.map(p => `
              <tr>
                <td class="font-medium">${p.no_pembelian}</td>
                <td class="text-muted">${fmtDate(p.tanggal_pembelian)}</td>
                <td class="text-right">${fmt(p.total_pembelian)}</td>
              </tr>`).join('')}
          </tbody>
        </table>` : `<div class="empty-state"><p>Belum ada data pembelian.</p></div>`}
      </div>

      <div class="table-wrap">
        <div class="table-toolbar">
          <div class="table-toolbar-title">Penjualan Terbaru</div>
          <span class="link text-sm" data-nav="penjualan">Lihat semua →</span>
        </div>
        ${s.recentPenjualan.length ? `
        <table>
          <thead><tr><th>No. Faktur</th><th>Tanggal</th><th class="text-right">Laba</th></tr></thead>
          <tbody>
            ${s.recentPenjualan.map(p => `
              <tr>
                <td class="font-medium">${p.no_penjualan}</td>
                <td class="text-muted">${fmtDate(p.tanggal_penjualan)}</td>
                <td class="text-right"><span class="badge badge-green">${fmt(p.laba_kotor)}</span></td>
              </tr>`).join('')}
          </tbody>
        </table>` : `<div class="empty-state"><p>Belum ada data penjualan.</p></div>`}
      </div>
    </div>`
}

// ─── BARANG ───────────────────────────────────────────────────
const renderBarang = () => {
  const filter = state.tableFilter.toLowerCase()
  const items = state.data.barang.filter(b =>
    b.nama_barang?.toLowerCase().includes(filter) ||
    b.kode_barang?.toLowerCase().includes(filter) ||
    b.kategori?.toLowerCase().includes(filter)
  )

  return `
    <div class="page-header">
      <div>
        <h1 class="page-title">Data Barang</h1>
        <p class="page-subtitle">${state.data.barang.length} item terdaftar</p>
      </div>
      <button class="btn btn-primary" id="btn-tambah-barang" style="width:auto;">
        ${icon.plus} Tambah Barang
      </button>
    </div>

    <div class="table-wrap">
      <div class="table-toolbar">
        <div class="table-toolbar-title">Daftar Barang</div>
        <input class="search-input" id="tbl-search" placeholder="Cari barang..." value="${state.tableFilter}" />
      </div>
      ${items.length ? `
      <table>
        <thead>
          <tr>
            <th>Kode</th><th>Nama Barang</th><th>Kategori</th>
            <th>Satuan</th><th class="text-right">Stok</th>
            <th class="text-right">Harga Jual</th><th>Status</th><th></th>
          </tr>
        </thead>
        <tbody>
          ${items.map(b => {
            const pct = Math.min(100, (b.stok_sekarang / (b.stok_awal || 1)) * 100)
            const stokColor = pct > 50 ? 'var(--accent)' : pct > 20 ? 'var(--gold)' : 'var(--danger)'
            return `
            <tr>
              <td><span class="badge badge-blue">${b.kode_barang}</span></td>
              <td class="font-medium">${b.nama_barang}</td>
              <td class="text-muted">${b.kategori || '-'}</td>
              <td>${b.satuan}</td>
              <td class="text-right">
                <strong>${fmtNum(b.stok_sekarang)}</strong>
                <div class="stok-bar"><div class="stok-fill" style="width:${pct}%;background:${stokColor};"></div></div>
              </td>
              <td class="text-right">${fmt(b.harga_jual)}</td>
              <td><span class="badge ${b.aktif ? 'badge-green' : 'badge-red'}">${b.aktif ? 'Aktif' : 'Nonaktif'}</span></td>
              <td>
                <div class="td-actions">
                  <button class="btn-icon btn-edit-barang" data-id="${b.$id}" title="Edit">${icon.edit}</button>
                  <button class="btn-icon" data-id="${b.$id}" data-action="del-barang" title="Hapus" style="color:var(--danger);">${icon.trash}</button>
                </div>
              </td>
            </tr>`}).join('')}
        </tbody>
      </table>` : `
      <div class="empty-state">
        ${icon.box}
        <p>${filter ? 'Tidak ada hasil pencarian.' : 'Belum ada data barang. Klik "Tambah Barang" untuk mulai.'}</p>
      </div>`}
    </div>`
}

// ─── PEMBELIAN ────────────────────────────────────────────────
const renderPembelian = () => {
  const filter = state.tableFilter.toLowerCase()
  const items = state.data.pembelian.filter(p =>
    p.no_pembelian?.toLowerCase().includes(filter)
  )

  return `
    <div class="page-header">
      <div>
        <h1 class="page-title">Transaksi Pembelian</h1>
        <p class="page-subtitle">${state.data.pembelian.length} transaksi tercatat</p>
      </div>
      <button class="btn btn-primary" id="btn-tambah-pembelian" style="width:auto;">
        ${icon.plus} Catat Pembelian
      </button>
    </div>

    <div class="table-wrap">
      <div class="table-toolbar">
        <div class="table-toolbar-title">Riwayat Pembelian</div>
        <input class="search-input" id="tbl-search" placeholder="Cari no. faktur..." value="${state.tableFilter}" />
      </div>
      ${items.length ? `
      <table>
        <thead><tr><th>No. Faktur</th><th>Tanggal</th><th>Supplier</th><th class="text-right">Total</th><th>Status</th><th></th></tr></thead>
        <tbody>
          ${items.map(p => `
            <tr>
              <td class="font-medium">${p.no_pembelian}</td>
              <td>${fmtDate(p.tanggal_pembelian)}</td>
              <td class="text-muted">${p.supplier_id || '-'}</td>
              <td class="text-right"><strong>${fmt(p.total_pembelian)}</strong></td>
              <td><span class="badge ${p.status === 'lunas' ? 'badge-green' : 'badge-gold'}">${p.status || 'lunas'}</span></td>
              <td><div class="td-actions"><button class="btn-icon" title="Detail" data-action="view-pembelian" data-id="${p.$id}">${icon.eye}</button></div></td>
            </tr>`).join('')}
        </tbody>
      </table>` : `
      <div class="empty-state">${icon.cart}<p>Belum ada transaksi pembelian.</p></div>`}
    </div>`
}

// ─── PENJUALAN ────────────────────────────────────────────────
const renderPenjualan = () => {
  const filter = state.tableFilter.toLowerCase()
  const items = state.data.penjualan.filter(p =>
    p.no_penjualan?.toLowerCase().includes(filter)
  )

  return `
    <div class="page-header">
      <div>
        <h1 class="page-title">Transaksi Penjualan</h1>
        <p class="page-subtitle">${state.data.penjualan.length} transaksi tercatat</p>
      </div>
      <button class="btn btn-primary" id="btn-tambah-penjualan" style="width:auto;">
        ${icon.plus} Catat Penjualan
      </button>
    </div>

    <div class="table-wrap">
      <div class="table-toolbar">
        <div class="table-toolbar-title">Riwayat Penjualan</div>
        <input class="search-input" id="tbl-search" placeholder="Cari no. faktur..." value="${state.tableFilter}" />
      </div>
      ${items.length ? `
      <table>
        <thead><tr><th>No. Faktur</th><th>Tanggal</th><th class="text-right">Total Jual</th><th class="text-right">HPP</th><th class="text-right">Laba Kotor</th><th></th></tr></thead>
        <tbody>
          ${items.map(p => `
            <tr>
              <td class="font-medium">${p.no_penjualan}</td>
              <td>${fmtDate(p.tanggal_penjualan)}</td>
              <td class="text-right">${fmt(p.total_harga_jual)}</td>
              <td class="text-right text-muted">${fmt(p.total_harga_pokok)}</td>
              <td class="text-right"><span class="badge badge-green">${fmt(p.laba_kotor)}</span></td>
              <td><div class="td-actions"><button class="btn-icon" title="Detail" data-action="view-penjualan" data-id="${p.$id}">${icon.eye}</button></div></td>
            </tr>`).join('')}
        </tbody>
      </table>` : `
      <div class="empty-state">${icon.tag}<p>Belum ada transaksi penjualan.</p></div>`}
    </div>`
}

// ─── KARTU STOK ───────────────────────────────────────────────
const renderKartuStok = () => {
  const filter = state.tableFilter.toLowerCase()
  const items = state.data.kartuStok.filter(k =>
    k.barang_id?.toLowerCase().includes(filter) ||
    k.referensi_no?.toLowerCase().includes(filter)
  )

  return `
    <div class="page-header">
      <div>
        <h1 class="page-title">Kartu Stok FIFO</h1>
        <p class="page-subtitle">Catatan mutasi persediaan secara perpetual</p>
      </div>
    </div>

    <div class="table-wrap">
      <div class="table-toolbar">
        <div class="table-toolbar-title">Mutasi Barang</div>
        <input class="search-input" id="tbl-search" placeholder="Cari barang / faktur..." value="${state.tableFilter}" />
      </div>
      ${items.length ? `
      <table>
        <thead>
          <tr>
            <th>Tanggal</th><th>Barang</th><th>Jenis</th><th>Referensi</th>
            <th class="text-right">Masuk (Qty)</th><th class="text-right">Keluar (Qty)</th>
            <th class="text-right">Saldo Qty</th><th class="text-right">Nilai Saldo</th>
          </tr>
        </thead>
        <tbody>
          ${items.map(k => `
            <tr>
              <td>${fmtDate(k.tanggal)}</td>
              <td class="font-medium">${state.data.barang.find(b => b.$id === k.barang_id)?.nama_barang || k.barang_id}</td>
              <td><span class="badge ${k.jenis === 'masuk' ? 'badge-green' : 'badge-gold'}">${k.jenis === 'masuk' ? '↓ Masuk' : '↑ Keluar'}</span></td>
              <td class="text-muted">${k.referensi_no || '-'}</td>
              <td class="text-right">${k.masuk_qty ? fmtNum(k.masuk_qty) : '-'}</td>
              <td class="text-right">${k.keluar_qty ? fmtNum(k.keluar_qty) : '-'}</td>
              <td class="text-right"><strong>${fmtNum(k.saldo_qty)}</strong></td>
              <td class="text-right">${fmt(k.saldo_nilai)}</td>
            </tr>`).join('')}
        </tbody>
      </table>` : `
      <div class="empty-state">${icon.chart}<p>Belum ada data mutasi stok.</p></div>`}
    </div>`
}

// ─── LAPORAN ──────────────────────────────────────────────────
const renderLaporan = () => {
  const items = state.data.laporan || []
  return `
    <div class="page-header">
      <div>
        <h1 class="page-title">Laporan Keuangan</h1>
        <p class="page-subtitle">Rekap laba rugi dan nilai persediaan akhir</p>
      </div>
    </div>

    <div class="table-wrap">
      <div class="table-toolbar">
        <div class="table-toolbar-title">Rekap Laporan</div>
      </div>
      ${items.length ? `
      <table>
        <thead>
          <tr>
            <th>Periode</th><th>Jenis</th>
            <th class="text-right">Total Penjualan</th><th class="text-right">HPP</th>
            <th class="text-right">Laba Kotor</th><th class="text-right">Laba Bersih</th>
            <th class="text-right">Nilai Persediaan</th>
          </tr>
        </thead>
        <tbody>
          ${items.map(l => `
            <tr>
              <td class="font-medium">${l.periode}</td>
              <td><span class="badge badge-blue">${l.jenis_laporan}</span></td>
              <td class="text-right">${fmt(l.total_penjualan)}</td>
              <td class="text-right text-muted">${fmt(l.hpp)}</td>
              <td class="text-right">${fmt(l.laba_kotor)}</td>
              <td class="text-right"><strong class="text-accent">${fmt(l.laba_bersih)}</strong></td>
              <td class="text-right">${fmt(l.nilai_persediaan_akhir)}</td>
            </tr>`).join('')}
        </tbody>
      </table>` : `
      <div class="empty-state">${icon.file}<p>Belum ada data laporan keuangan.</p></div>`}
    </div>`
}

// ─── MODAL ────────────────────────────────────────────────────
const renderModal = () => {
  const m = state.modal
  if (!m) return ''

  let content = ''

  if (m.type === 'barang') {
    const b = m.data || {}
    content = `
      <div class="modal-header">
        <div class="modal-title">${b.$id ? 'Edit Barang' : 'Tambah Barang'}</div>
        <button class="modal-close" id="modal-close">×</button>
      </div>
      <div class="modal-body">
        <div class="form-grid">
          <div class="field">
            <label>Kode Barang *</label>
            <input type="text" id="f-kode" value="${b.kode_barang || ''}" placeholder="ex: BRG-001" required />
          </div>
          <div class="field">
            <label>Nama Barang *</label>
            <input type="text" id="f-nama" value="${b.nama_barang || ''}" placeholder="ex: Jagung" required />
          </div>
          <div class="field">
            <label>Satuan *</label>
            <input type="text" id="f-satuan" value="${b.satuan || ''}" placeholder="ex: Kg" required />
          </div>
          <div class="field">
            <label>Kategori</label>
            <select id="f-kategori">
              <option value="">Pilih kategori</option>
              ${['Pakan', 'Obat', 'Suplemen', 'Peralatan', 'Lainnya'].map(k => `<option ${b.kategori === k ? 'selected' : ''} value="${k}">${k}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label>Stok Awal</label>
            <input type="number" id="f-stok-awal" value="${b.stok_awal || 0}" min="0" step="0.01" />
          </div>
          <div class="field">
            <label>Stok Sekarang</label>
            <input type="number" id="f-stok" value="${b.stok_sekarang || 0}" min="0" step="0.01" />
          </div>
          <div class="field full">
            <label>Harga Jual (Rp)</label>
            <input type="number" id="f-harga" value="${b.harga_jual || 0}" min="0" step="100" />
          </div>
          <div class="field full">
            <label>Keterangan</label>
            <input type="text" id="f-ket" value="${b.keterangan || ''}" placeholder="Opsional" />
          </div>
        </div>
      </div>
      <div class="modal-footer">
        <button class="btn btn-ghost" id="modal-cancel">Batal</button>
        <button class="btn btn-primary" id="modal-save-barang" data-id="${b.$id || ''}" style="width:auto;">
          ${b.$id ? 'Simpan Perubahan' : 'Tambahkan Barang'}
        </button>
      </div>`
  }

  if (m.type === 'pembelian') {
    content = `
      <div class="modal-header">
        <div class="modal-title">Catat Pembelian Baru</div>
        <button class="modal-close" id="modal-close">×</button>
      </div>
      <div class="modal-body">
        <div class="form-grid">
          <div class="field">
            <label>No. Faktur *</label>
            <input type="text" id="f-no-beli" placeholder="ex: PB-2025-001" required />
          </div>
          <div class="field">
            <label>Tanggal *</label>
            <input type="date" id="f-tgl-beli" value="${new Date().toISOString().split('T')[0]}" required />
          </div>
          <div class="field full">
            <label>Supplier ID</label>
            <select id="f-supplier">
              <option value="">-- Pilih Supplier --</option>
              ${state.data.supplier.map(s => `<option value="${s.$id}">${s.nama_supplier}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label>Total Pembelian (Rp) *</label>
            <input type="number" id="f-total-beli" placeholder="0" min="0" step="100" required />
          </div>
          <div class="field">
            <label>Status</label>
            <select id="f-status-beli">
              <option value="lunas">Lunas</option>
              <option value="hutang">Hutang</option>
            </select>
          </div>
          <div class="field full">
            <label>Keterangan</label>
            <input type="text" id="f-ket-beli" placeholder="Opsional" />
          </div>
        </div>
      </div>
      <div class="modal-footer">
        <button class="btn btn-ghost" id="modal-cancel">Batal</button>
        <button class="btn btn-primary" id="modal-save-pembelian" style="width:auto;">Simpan Pembelian</button>
      </div>`
  }

  if (m.type === 'penjualan') {
    content = `
      <div class="modal-header">
        <div class="modal-title">Catat Penjualan Baru</div>
        <button class="modal-close" id="modal-close">×</button>
      </div>
      <div class="modal-body">
        <div class="form-grid">
          <div class="field">
            <label>No. Faktur *</label>
            <input type="text" id="f-no-jual" placeholder="ex: PJ-2025-001" required />
          </div>
          <div class="field">
            <label>Tanggal *</label>
            <input type="date" id="f-tgl-jual" value="${new Date().toISOString().split('T')[0]}" required />
          </div>
          <div class="field full">
            <label>Pelanggan</label>
            <select id="f-pelanggan">
              <option value="">-- Umum / Tanpa Pelanggan --</option>
              ${state.data.pelanggan.map(p => `<option value="${p.$id}">${p.nama_pelanggan}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label>Total Harga Jual (Rp) *</label>
            <input type="number" id="f-total-jual" placeholder="0" min="0" step="100" required />
          </div>
          <div class="field">
            <label>Total HPP (Rp)</label>
            <input type="number" id="f-total-hpp" placeholder="0" min="0" step="100" />
          </div>
          <div class="field full">
            <label>Keterangan</label>
            <input type="text" id="f-ket-jual" placeholder="Opsional" />
          </div>
        </div>
      </div>
      <div class="modal-footer">
        <button class="btn btn-ghost" id="modal-cancel">Batal</button>
        <button class="btn btn-primary" id="modal-save-penjualan" style="width:auto;">Simpan Penjualan</button>
      </div>`
  }

  return `<div class="modal-overlay" id="modal-overlay"><div class="modal">${content}</div></div>`
}

// ─── EVENTS ───────────────────────────────────────────────────
const attachEvents = () => {
  // Nav links
  document.querySelectorAll('[data-nav]').forEach(el => {
    el.addEventListener('click', () => navigate(el.dataset.nav))
  })

  // Menu toggle
  document.getElementById('menu-btn')?.addEventListener('click', () => {
    state.sidebar = !state.sidebar; render()
  })

  document.getElementById('sidebar-overlay')?.addEventListener('click', () => {
    state.sidebar = false; render()
  })

  // Auth
  document.getElementById('logout-btn')?.addEventListener('click', logout)

  document.getElementById('login-form')?.addEventListener('submit', e => {
    e.preventDefault()
    login(document.getElementById('login-email').value, document.getElementById('login-pass').value)
  })

  document.getElementById('forgot-form')?.addEventListener('submit', e => {
    e.preventDefault()
    forgotPassword(document.getElementById('forgot-email').value)
  })

  // Search
  document.getElementById('tbl-search')?.addEventListener('input', e => {
    state.tableFilter = e.target.value; render()
  })

  // Barang
  document.getElementById('btn-tambah-barang')?.addEventListener('click', () => {
    state.modal = { type: 'barang', data: {} }; render()
  })

  document.querySelectorAll('.btn-edit-barang').forEach(btn => {
    btn.addEventListener('click', () => {
      const item = state.data.barang.find(b => b.$id === btn.dataset.id)
      state.modal = { type: 'barang', data: item }; render()
    })
  })

  document.querySelectorAll('[data-action="del-barang"]').forEach(btn => {
    btn.addEventListener('click', () => deleteBarang(btn.dataset.id))
  })

  document.getElementById('modal-save-barang')?.addEventListener('click', () => {
    const id = document.getElementById('modal-save-barang').dataset.id
    const data = {
      kode_barang: document.getElementById('f-kode').value.trim(),
      nama_barang: document.getElementById('f-nama').value.trim(),
      satuan: document.getElementById('f-satuan').value.trim(),
      kategori: document.getElementById('f-kategori').value,
      stok_awal: parseFloat(document.getElementById('f-stok-awal').value) || 0,
      stok_sekarang: parseFloat(document.getElementById('f-stok').value) || 0,
      harga_jual: parseFloat(document.getElementById('f-harga').value) || 0,
      keterangan: document.getElementById('f-ket').value.trim(),
      aktif: true,
    }
    if (!data.kode_barang || !data.nama_barang || !data.satuan) {
      showToast('Kode, nama, dan satuan wajib diisi.', 'error'); return
    }
    saveBarang(data, id || null)
  })

  // Pembelian
  document.getElementById('btn-tambah-pembelian')?.addEventListener('click', () => {
    state.modal = { type: 'pembelian' }; render()
  })

  document.getElementById('modal-save-pembelian')?.addEventListener('click', async () => {
    const no = document.getElementById('f-no-beli').value.trim()
    const tgl = document.getElementById('f-tgl-beli').value
    const total = parseFloat(document.getElementById('f-total-beli').value) || 0
    if (!no || !tgl || !total) { showToast('Harap lengkapi data wajib.', 'error'); return }
    setLoading(true)
    try {
      await db.createDocument(DATABASE_ID, C.PEMBELIAN, ID.unique(), {
        no_pembelian: no,
        tanggal_pembelian: new Date(tgl).toISOString(),
        supplier_id: document.getElementById('f-supplier').value || null,
        total_pembelian: total,
        status: document.getElementById('f-status-beli').value,
        keterangan: document.getElementById('f-ket-beli').value.trim(),
      })
      showToast('Pembelian berhasil dicatat.')
      state.modal = null; loadPembelian()
    } catch (e) { showToast(e.message || 'Gagal menyimpan.', 'error') }
    finally { setLoading(false) }
  })

  // Penjualan
  document.getElementById('btn-tambah-penjualan')?.addEventListener('click', () => {
    state.modal = { type: 'penjualan' }; render()
  })

  document.getElementById('modal-save-penjualan')?.addEventListener('click', async () => {
    const no = document.getElementById('f-no-jual').value.trim()
    const tgl = document.getElementById('f-tgl-jual').value
    const totalJual = parseFloat(document.getElementById('f-total-jual').value) || 0
    const totalHpp = parseFloat(document.getElementById('f-total-hpp').value) || 0
    if (!no || !tgl || !totalJual) { showToast('Harap lengkapi data wajib.', 'error'); return }
    setLoading(true)
    try {
      await db.createDocument(DATABASE_ID, C.PENJUALAN, ID.unique(), {
        no_penjualan: no,
        tanggal_penjualan: new Date(tgl).toISOString(),
        pelanggan_id: document.getElementById('f-pelanggan').value || null,
        total_harga_jual: totalJual,
        total_harga_pokok: totalHpp,
        laba_kotor: totalJual - totalHpp,
        keterangan: document.getElementById('f-ket-jual').value.trim(),
      })
      showToast('Penjualan berhasil dicatat.')
      state.modal = null; loadPenjualan()
    } catch (e) { showToast(e.message || 'Gagal menyimpan.', 'error') }
    finally { setLoading(false) }
  })

  // Modal close
  document.getElementById('modal-close')?.addEventListener('click', () => { state.modal = null; render() })
  document.getElementById('modal-cancel')?.addEventListener('click', () => { state.modal = null; render() })
  document.getElementById('modal-overlay')?.addEventListener('click', e => {
    if (e.target === e.currentTarget) { state.modal = null; render() }
  })
}

// ─── PWA SERVICE WORKER ───────────────────────────────────────
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {})
  })
}

// ─── BOOT ─────────────────────────────────────────────────────
injectStyles()
render()
checkSession()
