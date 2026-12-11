import { useCallback, useEffect, useState } from 'react';
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Building2,
  CalendarRange,
  CheckCircle2,
  ClipboardList,
  Database,
  History,
  LayoutDashboard,
  Menu,
  Package,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  X,
} from 'lucide-react';
import { DashboardView } from './components/DashboardView';
import { ImageLightboxModal } from './components/ImagePreview';
import {
  BarangDitarikView,
  BarangKeluarView,
  BarangMasukView,
  CustomersView,
  DaftarBarangView,
  LacakSnView,
  Plan27View,
  RiwayatView,
} from './components/TablesViews';
import {
  CustomerDetailModal,
  CustomerModal,
  DitarikModal,
  EditStokModal,
  KeluarModal,
  MasukModal,
  MasterItemModal,
  Plan27Modal,
  ResetConfirmModal,
  SyncSheetsModal,
} from './components/TransactionModals';
import {
  isGasHosted,
  loadInventoryState,
  loadSyncUrl,
  resetToInitialInventoryState,
  saveInventoryState,
  saveSyncUrl,
  syncPullFromSheets,
  syncPushToSheets,
} from './services/sheetsSync';
import type {
  BarangDitarikItem,
  BarangKeluarItem,
  BarangMasukItem,
  DaftarBarangItem,
  InventoryState,
  KondisiBarang,
  MasukUnit,
  Plan27Item,
  PlanStatus,
  TabKey,
} from './types/inventory';
import {
  applyBatchKeluarToMasuk,
  exportCsvRows,
  isRealSn,
  normalizeCategory,
  normalizeSn,
  reconcileKeluarEditOnMasuk,
} from './utils/inventoryHelpers';

interface ToastItem {
  id: number;
  message: string;
  type: 'success' | 'error' | 'info';
}

const TAB_TITLES: Record<TabKey, { title: string; subtitle: string }> = {
  dashboard: {
    title: 'Dashboard Analitik',
    subtitle: 'Ringkasan stok gudang, kondisi unit, tren distribusi, dan Plan 2027',
  },
  daftar_barang: {
    title: 'Daftar Master & Stok Barang',
    subtitle: 'Daftar kategori perangkat beserta stok siap gudang dan sebaran kondisi',
  },
  barang_masuk: {
    title: 'Barang Masuk Gudang',
    subtitle: 'Pencatatan unit masuk, serial number, kondisi awal, foto unit, dan stok retur',
  },
  barang_keluar: {
    title: 'Barang Keluar / Distribusi',
    subtitle: 'Distribusi alat ke Rumah Sakit & Lab lengkap dengan foto dan status penarikan',
  },
  barang_ditarik: {
    title: 'Barang Ditarik (Retur)',
    subtitle: 'Unit yang ditarik dari customer beserta kondisi dan pengembalian ke stok gudang',
  },
  plan_27: {
    title: 'Rencana Distribusi Plan 2027',
    subtitle: 'Agenda instalasi dan target kuartal tahun 2027',
  },
  customers: {
    title: 'Daftar Customer & Rumah Sakit',
    subtitle: 'Direktori instansi mitra beserta riwayat unit terpasang dan penarikan',
  },
  lacak_sn: {
    title: 'Lacak Serial Number',
    subtitle: 'Telusuri histori unit dari masuk, keluar, hingga penarikan dan gambar terkait',
  },
  riwayat: {
    title: 'Log Aktivitas Transaksi',
    subtitle: 'Jejak perubahan data dan pembaruan stok pada sesi aplikasi',
  },
};

export default function App() {
  const [state, setState] = useState<InventoryState>(() => loadInventoryState());
  const [activeTab, setActiveTab] = useState<TabKey>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [syncUrl, setSyncUrl] = useState(() => loadSyncUrl());
  const [isSyncing, setIsSyncing] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [globalSnQuery, setGlobalSnQuery] = useState('');

  // Image Lightbox state
  const [lightbox, setLightbox] = useState<{
    links: string[];
    title: string;
    index: number;
  } | null>(null);

  // Modals state
  const [masukModal, setMasukModal] = useState<{
    open: boolean;
    editing?: BarangMasukItem | null;
    prefillMaster?: DaftarBarangItem | null;
  }>({ open: false });
  const [keluarModal, setKeluarModal] = useState<{
    open: boolean;
    editing?: BarangKeluarItem | null;
    prefillMasuk?: BarangMasukItem | null;
  }>({ open: false });
  const [ditarikModal, setDitarikModal] = useState<{
    open: boolean;
    editing?: BarangDitarikItem | null;
    prefillKeluar?: BarangKeluarItem | null;
  }>({ open: false });
  const [masterModalOpen, setMasterModalOpen] = useState(false);
  const [editStokItem, setEditStokItem] = useState<DaftarBarangItem | null>(null);
  const [customerModalOpen, setCustomerModalOpen] = useState(false);
  const [selectedCustomerDetail, setSelectedCustomerDetail] = useState<string | null>(null);
  const [planModal, setPlanModal] = useState<{
    open: boolean;
    editing?: Plan27Item | null;
  }>({ open: false });
  const [syncModalOpen, setSyncModalOpen] = useState(false);
  const [resetModalOpen, setResetModalOpen] = useState(false);

  const showToast = useCallback(
    (message: string, type: ToastItem['type'] = 'success') => {
      const id = Date.now() + Math.floor(Math.random() * 1000);
      setToasts((prev) => [...prev, { id, message, type }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 3600);
    },
    []
  );

  useEffect(() => {
    saveInventoryState(state);
  }, [state]);

  const appendHistory = (
    prev: InventoryState,
    jenis: string,
    nama: string,
    sn: string,
    ket: string,
    kondisi?: KondisiBarang
  ): InventoryState['riwayat'] => {
    const waktu = new Date().toLocaleString('id-ID', {
      dateStyle: 'short',
      timeStyle: 'short',
    });
    return [{ waktu, jenis, nama, sn, ket, kondisi }, ...prev.riwayat].slice(0, 120);
  };

  const adjustMasterStock = (
    list: DaftarBarangItem[],
    rawItemId: string,
    rawNama: string,
    delta: number
  ): DaftarBarangItem[] => {
    const targetCat = normalizeCategory(rawItemId, rawNama, list);
    let matched = false;
    const updated = list.map((item) => {
      if (
        item.nama.toLowerCase() === targetCat.toLowerCase() ||
        String(item.item_id).toLowerCase() === rawItemId.trim().toLowerCase()
      ) {
        matched = true;
        return { ...item, stok: Math.max(0, (Number(item.stok) || 0) + delta) };
      }
      return item;
    });
    if (!matched && delta > 0 && targetCat) {
      updated.push({
        id: `DB-${Date.now()}`,
        item_id: rawItemId || targetCat,
        nama: targetCat,
        harga: '-',
        ket: 'Ditambahkan otomatis',
        stok: delta,
      });
    }
    return updated;
  };

  /**
   * Restores pulled unit back into stock:
   * 1. Increments master stock (`daftar_barang`).
   * 2. Removes SN from `keluar_sns` on matching `barang_masuk` row (so unit becomes selectable in Barang Keluar again),
   *    OR appends a `STOK RETUR` row in `barang_masuk` if the SN had no prior `barang_masuk` row.
   */
  const restorePulledUnitToStock = (
    prev: InventoryState,
    pulledItem: BarangDitarikItem
  ): {
    daftar_barang: DaftarBarangItem[];
    barang_masuk: BarangMasukItem[];
  } => {
    const nextMaster = adjustMasterStock(
      prev.daftar_barang,
      pulledItem.item_id,
      pulledItem.nama,
      Number(pulledItem.jumlah) || 1
    );

    const snNorm = normalizeSn(pulledItem.barcode);
    let restoredInExistingMasuk = false;

    const nextMasuk = prev.barang_masuk.map((m) => {
      if (restoredInExistingMasuk) return m;
      const usedList = m.keluar_sns || [];
      const matchingIdx = usedList.findIndex(
        (u) =>
          u === pulledItem.barcode ||
          (isRealSn(snNorm) && normalizeSn(u) === snNorm)
      );
      if (matchingIdx >= 0) {
        restoredInExistingMasuk = true;
        const remainingUsed = usedList.filter((_, i) => i !== matchingIdx);
        return {
          ...m,
          keluar_sns: remainingUsed,
          // Update condition if single-unit row; keep batch condition untouched
          kondisi:
            (Number(m.jumlah) || 1) === 1
              ? pulledItem.kondisi || m.kondisi || 'Baik'
              : m.kondisi,
        };
      }
      return m;
    });

    if (!restoredInExistingMasuk) {
      const cat = normalizeCategory(
        pulledItem.item_id,
        pulledItem.nama,
        nextMaster
      );
      nextMasuk.push({
        id: `BM-RET-${Date.now()}`,
        tanggal: pulledItem.tgl_tarik || pulledItem.tanggal,
        item_id: cat,
        nama: cat,
        nama_lengkap: pulledItem.nama_lengkap || pulledItem.nama || cat,
        barcode: pulledItem.barcode || '-',
        suplier: `Retur dari ${pulledItem.konsumen || 'Customer'}`,
        id_transaksi: pulledItem.id,
        jumlah: Number(pulledItem.jumlah) || 1,
        stok_untuk: 'STOK RETUR',
        penerima: 'Gudang',
        no_inv: '-',
        link_gambar: pulledItem.link_gambar || '',
        kondisi: pulledItem.kondisi || 'Baik',
        keluar_sns: [],
        dari_penarikan: true,
      });
    }

    return { daftar_barang: nextMaster, barang_masuk: nextMasuk };
  };

  /* -------------------- HANDLERS -------------------- */

  const handleSaveMasuk = async (
    item: BarangMasukItem,
    isEdit: boolean,
    newMasterItem?: DaftarBarangItem
  ) => {
    setState((prev) => {
      let baseMaster = prev.daftar_barang;
      if (
        newMasterItem &&
        !baseMaster.some(
          (b) => b.nama.trim().toLowerCase() === newMasterItem.nama.trim().toLowerCase()
        )
      ) {
        baseMaster = [...baseMaster, { ...newMasterItem, stok: 0 }];
      }

      if (isEdit) {
        const old = prev.barang_masuk.find((m) => m.id === item.id);
        const delta = (Number(item.jumlah) || 1) - (Number(old?.jumlah) || 1);
        const nextMaster =
          delta !== 0
            ? adjustMasterStock(baseMaster, item.item_id, item.nama, delta)
            : baseMaster;
        return {
          ...prev,
          daftar_barang: nextMaster,
          barang_masuk: prev.barang_masuk.map((m) => (m.id === item.id ? item : m)),
          riwayat: appendHistory(
            prev,
            'Edit Barang Masuk',
            item.nama_lengkap,
            item.barcode,
            `Diperbarui (${item.jumlah} unit)`,
            item.kondisi
          ),
        };
      }

      const nextMaster = adjustMasterStock(
        baseMaster,
        item.item_id,
        item.nama,
        Number(item.jumlah) || 1
      );
      return {
        ...prev,
        daftar_barang: nextMaster,
        barang_masuk: [...prev.barang_masuk, item],
        riwayat: appendHistory(
          prev,
          'Barang Masuk',
          item.nama_lengkap,
          item.barcode,
          `+${item.jumlah} unit dari ${item.suplier}`,
          item.kondisi
        ),
      };
    });

    setMasukModal({ open: false });
    showToast(
      newMasterItem
        ? `Item baru "${newMasterItem.nama}" ditambahkan ke Daftar Barang & dicatat masuk.`
        : isEdit
        ? 'Data barang masuk diperbarui.'
        : 'Barang masuk berhasil dicatat.'
    );
    if (newMasterItem) {
      await syncPushToSheets(syncUrl, 'add_daftar_barang', {
        ...newMasterItem,
        stok: 0,
      });
    }
    await syncPushToSheets(syncUrl, isEdit ? 'edit_barang_masuk' : 'add_barang_masuk', item);
  };

  const handleSaveKeluar = async (
    items: BarangKeluarItem[],
    selectedUnits: MasukUnit[],
    isEdit: boolean
  ) => {
    if (items.length === 0) return;
    let autoMatchedCount = 0;

    setState((prev) => {
      let nextCustomers = [...prev.customers];
      items.forEach((it) => {
        if (
          it.konsumen &&
          !nextCustomers.some((c) => c.toLowerCase() === it.konsumen.toLowerCase())
        ) {
          nextCustomers = [...nextCustomers, it.konsumen];
        }
      });

      if (isEdit) {
        const item = items[0];
        const old = prev.barang_keluar.find((k) => k.id === item.id);
        const delta = (Number(old?.jumlah) || 1) - (Number(item.jumlah) || 1);
        const nextMaster =
          delta !== 0
            ? adjustMasterStock(prev.daftar_barang, item.item_id, item.nama, delta)
            : prev.daftar_barang;
        const nextKeluar = prev.barang_keluar.map((k) => (k.id === item.id ? item : k));
        const { nextMasuk, matchedUnits } = reconcileKeluarEditOnMasuk(
          prev.barang_masuk,
          nextKeluar,
          old,
          item
        );
        autoMatchedCount = matchedUnits.length;

        return {
          ...prev,
          customers: nextCustomers,
          daftar_barang: nextMaster,
          barang_masuk: nextMasuk,
          barang_keluar: nextKeluar,
          riwayat: appendHistory(
            prev,
            'Edit Barang Keluar',
            item.nama_lengkap,
            item.barcode,
            `Tujuan: ${item.konsumen}`,
            item.kondisi
          ),
        };
      }

      let nextMaster = prev.daftar_barang;
      items.forEach((it) => {
        nextMaster = adjustMasterStock(
          nextMaster,
          it.item_id,
          it.nama,
          -(Number(it.jumlah) || 1)
        );
      });

      // Mark selected units OR auto-match SN(s) typed manually against barang_masuk
      const { nextMasuk, matchedUnits } = applyBatchKeluarToMasuk(
        prev.barang_masuk,
        items,
        selectedUnits
      );
      autoMatchedCount = selectedUnits.length === 0 ? matchedUnits.length : 0;

      const matchedSnNorms = new Set(
        matchedUnits.map((u) => normalizeSn(u.sn)).filter((s) => isRealSn(s))
      );

      let nextRiwayat = prev.riwayat;
      items.forEach((it) => {
        const isMatched =
          isRealSn(it.barcode) && matchedSnNorms.has(normalizeSn(it.barcode));
        nextRiwayat = appendHistory(
          { ...prev, riwayat: nextRiwayat },
          'Barang Keluar',
          it.nama_lengkap,
          it.barcode,
          isMatched
            ? `-${it.jumlah} unit ke ${it.konsumen} (SN cocok stok masuk berkurang)`
            : `-${it.jumlah} unit ke ${it.konsumen}`,
          it.kondisi
        );
      });

      return {
        ...prev,
        customers: nextCustomers,
        daftar_barang: nextMaster,
        barang_masuk: nextMasuk,
        barang_keluar: [...prev.barang_keluar, ...items],
        riwayat: nextRiwayat,
      };
    });

    setKeluarModal({ open: false });
    if (isEdit) {
      showToast('Data barang keluar diperbarui.');
      await syncPushToSheets(syncUrl, 'edit_barang_keluar', items[0]);
      return;
    }

    if (items.length === 1) {
      showToast(
        autoMatchedCount > 0
          ? `Barang keluar dicatat & ${autoMatchedCount} SN cocok otomatis mengurangi stok barang masuk.`
          : 'Barang keluar berhasil dicatat.'
      );
    } else {
      showToast(
        autoMatchedCount > 0
          ? `${items.length} baris barang keluar dicatat & ${autoMatchedCount} SN cocok otomatis mengurangi stok barang masuk.`
          : `${items.length} baris barang keluar berhasil dicatat (list per barang).`
      );
    }
    await syncPushToSheets(
      syncUrl,
      'add_barang_keluar',
      items.length > 1 ? { items } : items[0]
    );
  };

  const handleSaveDitarik = async (item: BarangDitarikItem, isEdit: boolean) => {
    setState((prev) => {
      if (isEdit) {
        const old = prev.barang_ditarik.find((t) => t.id === item.id);
        let nextMaster = prev.daftar_barang;
        let nextMasuk = prev.barang_masuk;

        // If user just enabled masuk_stok during edit
        if (!old?.masuk_stok && item.masuk_stok) {
          const res = restorePulledUnitToStock(prev, item);
          nextMaster = res.daftar_barang;
          nextMasuk = res.barang_masuk;
        }

        return {
          ...prev,
          daftar_barang: nextMaster,
          barang_masuk: nextMasuk,
          barang_ditarik: prev.barang_ditarik.map((t) => (t.id === item.id ? item : t)),
          riwayat: appendHistory(
            prev,
            'Edit Barang Ditarik',
            item.nama_lengkap,
            item.barcode,
            `${item.konsumen} · ${item.masuk_stok ? 'Masuk Stok' : 'Belum Masuk Stok'}`,
            item.kondisi
          ),
        };
      }

      // Mark corresponding Barang Keluar as sudah_ditarik
      const snNorm = normalizeSn(item.barcode);
      let markedKeluar = false;
      const nextKeluar = prev.barang_keluar.map((k) => {
        if (markedKeluar) return k;
        const matchById = item.keluar_id && k.id === item.keluar_id;
        const matchBySn =
          !k.sudah_ditarik &&
          isRealSn(snNorm) &&
          normalizeSn(k.barcode) === snNorm &&
          (!item.konsumen ||
            k.konsumen.trim().toLowerCase() === item.konsumen.trim().toLowerCase());
        if (matchById || matchBySn) {
          markedKeluar = true;
          return {
            ...k,
            sudah_ditarik: true,
            tgl_tarik_terakhir: item.tgl_tarik,
          };
        }
        return k;
      });

      let nextMaster = prev.daftar_barang;
      let nextMasuk = prev.barang_masuk;
      if (item.masuk_stok) {
        const res = restorePulledUnitToStock(prev, item);
        nextMaster = res.daftar_barang;
        nextMasuk = res.barang_masuk;
      }

      return {
        ...prev,
        daftar_barang: nextMaster,
        barang_masuk: nextMasuk,
        barang_keluar: nextKeluar,
        barang_ditarik: [...prev.barang_ditarik, item],
        riwayat: appendHistory(
          prev,
          'Penarikan Alat',
          item.nama_lengkap,
          item.barcode,
          item.masuk_stok
            ? `Ditarik dari ${item.konsumen} & dikembalikan ke stok gudang`
            : `Ditarik dari ${item.konsumen} (tidak masuk stok)`,
          item.kondisi
        ),
      };
    });

    setDitarikModal({ open: false });
    showToast(
      item.masuk_stok
        ? 'Penarikan dicatat & unit dikembalikan ke stok gudang.'
        : 'Penarikan alat berhasil dicatat.'
    );
    await syncPushToSheets(
      syncUrl,
      isEdit ? 'edit_barang_ditarik' : 'add_barang_ditarik',
      item
    );
  };

  const handleQuickReturnToStock = async (item: BarangDitarikItem) => {
    if (item.masuk_stok) return;
    const updated: BarangDitarikItem = { ...item, masuk_stok: true };
    setState((prev) => {
      const res = restorePulledUnitToStock(prev, updated);
      return {
        ...prev,
        daftar_barang: res.daftar_barang,
        barang_masuk: res.barang_masuk,
        barang_ditarik: prev.barang_ditarik.map((t) =>
          t.id === item.id ? updated : t
        ),
        riwayat: appendHistory(
          prev,
          'Retur ke Stok',
          item.nama_lengkap,
          item.barcode,
          `Unit dari ${item.konsumen} dikembalikan ke stok siap keluar`,
          item.kondisi
        ),
      };
    });
    showToast(`${item.nama_lengkap} (${item.barcode}) dimasukkan kembali ke stok gudang.`);
    await syncPushToSheets(syncUrl, 'edit_barang_ditarik', updated);
  };

  const handlePullFromSheets = async (urlToUse: string) => {
    setIsSyncing(true);
    try {
      saveSyncUrl(urlToUse);
      setSyncUrl(urlToUse);
      const nextState = await syncPullFromSheets(urlToUse);
      setState(nextState);
      showToast('Data berhasil ditarik dari Google Sheets dan disinkronkan.');
      setSyncModalOpen(false);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Gagal menarik data dari Google Sheets.',
        'error'
      );
    } finally {
      setIsSyncing(false);
    }
  };

  const handleGlobalSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (globalSnQuery.trim().length >= 2) {
      setActiveTab('lacak_sn');
    }
  };

  const navItems: Array<{
    key: TabKey;
    label: string;
    icon: React.ComponentType<{ size?: number; className?: string }>;
    badge?: number;
  }> = [
    { key: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    {
      key: 'daftar_barang',
      label: 'Daftar & Stok Barang',
      icon: Package,
      badge: state.daftar_barang.length,
    },
    {
      key: 'barang_masuk',
      label: 'Barang Masuk',
      icon: ArrowDownToLine,
      badge: state.barang_masuk.length,
    },
    {
      key: 'barang_keluar',
      label: 'Barang Keluar',
      icon: ArrowUpFromLine,
      badge: state.barang_keluar.length,
    },
    {
      key: 'barang_ditarik',
      label: 'Barang Ditarik',
      icon: RotateCcw,
      badge: state.barang_ditarik.length,
    },
    {
      key: 'plan_27',
      label: 'Plan 2027',
      icon: CalendarRange,
      badge: state.plan_27.length,
    },
    {
      key: 'customers',
      label: 'Customer RS / Lab',
      icon: Building2,
      badge: state.customers.length,
    },
    { key: 'lacak_sn', label: 'Lacak Serial Number', icon: Search },
    { key: 'riwayat', label: 'Riwayat Aktivitas', icon: History },
  ];

  const headerInfo = TAB_TITLES[activeTab];

  return (
    <div className="min-h-screen flex bg-[#F8FAFC] text-slate-900">
      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-950/60 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 bg-[#0F172A] text-slate-200 flex flex-col transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-teal-600 text-white flex items-center justify-center font-bold text-sm">
              MT
            </div>
            <div>
              <h1 className="text-sm font-bold text-white tracking-tight">
                MedTech Inventory
              </h1>
              <p className="text-[11px] text-slate-400">Sistem Distribusi Alat</p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Tutup menu navigasi"
            onClick={() => setMobileMenuOpen(false)}
            className="lg:hidden text-slate-400 hover:text-white cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => {
                  setActiveTab(item.key);
                  setMobileMenuOpen(false);
                }}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-teal-600 text-white'
                    : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Icon size={16} className={active ? 'text-white' : 'text-slate-400'} />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.badge !== undefined && (
                  <span
                    className={`text-[11px] tabular-nums ${
                      active ? 'text-teal-100' : 'text-slate-500'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-800 space-y-2">
          <button
            type="button"
            onClick={() => setSyncModalOpen(true)}
            className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-800/90 hover:bg-slate-800 text-xs text-slate-200 cursor-pointer"
          >
            <span className="flex items-center gap-2">
              <Database size={14} className="text-teal-400" />
              Sinkronisasi Sheets
            </span>
            <Settings size={13} className="text-slate-400" />
          </button>
          <button
            type="button"
            onClick={() => setResetModalOpen(true)}
            className="w-full flex items-center gap-2 px-3 py-1.5 rounded-lg text-[11px] text-slate-400 hover:text-rose-300 hover:bg-slate-800/60 cursor-pointer"
          >
            <ClipboardList size={13} />
            Reset Data Lokal
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-20 bg-white border-b border-slate-200 px-4 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Buka menu navigasi"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <Menu size={18} />
            </button>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-bold text-slate-900 truncate">
                {headerInfo.title}
              </h2>
              <p className="text-xs text-slate-500 truncate">{headerInfo.subtitle}</p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <form onSubmit={handleGlobalSearchSubmit} className="relative hidden sm:block">
              <Search
                size={14}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                type="text"
                value={globalSnQuery}
                onChange={(e) => setGlobalSnQuery(e.target.value)}
                placeholder="Lacak cepat SN..."
                className="w-44 lg:w-56 pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-teal-500 font-mono"
              />
            </form>

            {(syncUrl || isGasHosted()) && (
              <button
                type="button"
                disabled={isSyncing}
                onClick={() => handlePullFromSheets(syncUrl)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
              >
                <RefreshCw size={13} className={isSyncing ? 'animate-spin' : ''} />
                Sync
              </button>
            )}

            <button
              type="button"
              onClick={() => setMasukModal({ open: true })}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-lg cursor-pointer"
            >
              <ArrowDownToLine size={13} />
              Masuk
            </button>
            <button
              type="button"
              onClick={() => setKeluarModal({ open: true })}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-lg cursor-pointer"
            >
              <ArrowUpFromLine size={13} />
              Keluar
            </button>
            <button
              type="button"
              onClick={() => setDitarikModal({ open: true })}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-lg cursor-pointer"
            >
              <RotateCcw size={13} />
              Tarik
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
          {activeTab === 'dashboard' && (
            <DashboardView state={state} onNavigate={setActiveTab} />
          )}

          {activeTab === 'daftar_barang' && (
            <DaftarBarangView
              state={state}
              onAddMaster={() => setMasterModalOpen(true)}
              onEditStok={(item) => setEditStokItem(item)}
              onQuickMasuk={(item) =>
                setMasukModal({ open: true, prefillMaster: item })
              }
              onExportCsv={() =>
                exportCsvRows(
                  [
                    ['Item ID', 'Nama Alat', 'Harga', 'Stok', 'Keterangan'],
                    ...state.daftar_barang.map((b) => [
                      b.item_id,
                      b.nama,
                      b.harga,
                      b.stok,
                      b.ket,
                    ]),
                  ],
                  'daftar_barang_medtech.csv'
                )
              }
            />
          )}

          {activeTab === 'barang_masuk' && (
            <BarangMasukView
              state={state}
              onAddMasuk={() => setMasukModal({ open: true })}
              onEditMasuk={(item) => setMasukModal({ open: true, editing: item })}
              onKirimFromMasuk={(item) =>
                setKeluarModal({ open: true, prefillMasuk: item })
              }
              onPreviewImage={(links, title, index) =>
                setLightbox({ links, title, index })
              }
              onExportCsv={() =>
                exportCsvRows(
                  [
                    [
                      'ID',
                      'Tanggal',
                      'Item ID',
                      'Nama Alat',
                      'Serial Number',
                      'Kondisi',
                      'Qty',
                      'Suplier',
                      'Stok Untuk',
                      'No Invoice',
                      'Link Gambar',
                    ],
                    ...state.barang_masuk.map((m) => [
                      m.id,
                      m.tanggal,
                      m.item_id,
                      m.nama_lengkap,
                      m.barcode,
                      m.kondisi || 'Baru',
                      m.jumlah,
                      m.suplier,
                      m.stok_untuk,
                      m.no_inv,
                      m.link_gambar || '',
                    ]),
                  ],
                  'barang_masuk_medtech.csv'
                )
              }
            />
          )}

          {activeTab === 'barang_keluar' && (
            <BarangKeluarView
              state={state}
              onAddKeluar={() => setKeluarModal({ open: true })}
              onEditKeluar={(item) => setKeluarModal({ open: true, editing: item })}
              onPullFromKeluar={(item) =>
                setDitarikModal({ open: true, prefillKeluar: item })
              }
              onPreviewImage={(links, title, index) =>
                setLightbox({ links, title, index })
              }
              onExportCsv={() =>
                exportCsvRows(
                  [
                    [
                      'ID',
                      'Tanggal',
                      'Customer',
                      'Item ID',
                      'Nama Alat',
                      'Serial Number',
                      'Kondisi',
                      'Status',
                      'Qty',
                      'No Invoice',
                      'Link Gambar',
                    ],
                    ...state.barang_keluar.map((k) => [
                      k.id,
                      k.tanggal,
                      k.konsumen,
                      k.item_id,
                      k.nama_lengkap,
                      k.barcode,
                      k.kondisi || 'Baik',
                      k.sudah_ditarik ? 'Sudah Ditarik' : 'Aktif',
                      k.jumlah,
                      k.no_inv,
                      k.link_gambar || '',
                    ]),
                  ],
                  'barang_keluar_medtech.csv'
                )
              }
            />
          )}

          {activeTab === 'barang_ditarik' && (
            <BarangDitarikView
              state={state}
              onAddDitarik={() => setDitarikModal({ open: true })}
              onEditDitarik={(item) => setDitarikModal({ open: true, editing: item })}
              onReturnToStock={handleQuickReturnToStock}
              onPreviewImage={(links, title, index) =>
                setLightbox({ links, title, index })
              }
              onExportCsv={() =>
                exportCsvRows(
                  [
                    [
                      'ID',
                      'Tgl Keluar Asal',
                      'Tgl Tarik',
                      'Customer',
                      'Nama Alat',
                      'Serial Number',
                      'Kondisi',
                      'Masuk Stok Lagi',
                      'Qty',
                      'Link Gambar',
                    ],
                    ...state.barang_ditarik.map((t) => [
                      t.id,
                      t.tanggal,
                      t.tgl_tarik,
                      t.konsumen,
                      t.nama_lengkap,
                      t.barcode,
                      t.kondisi || 'Baik',
                      t.masuk_stok ? 'Ya' : 'Tidak',
                      t.jumlah,
                      t.link_gambar || '',
                    ]),
                  ],
                  'barang_ditarik_medtech.csv'
                )
              }
            />
          )}

          {activeTab === 'plan_27' && (
            <Plan27View
              state={state}
              onAddPlan={() => setPlanModal({ open: true })}
              onEditPlan={(item) => setPlanModal({ open: true, editing: item })}
              onUpdatePlanStatus={async (trxId, status: PlanStatus) => {
                setState((prev) => ({
                  ...prev,
                  plan_27: prev.plan_27.map((p) =>
                    p.trx_id === trxId ? { ...p, status } : p
                  ),
                }));
                showToast(`Status Plan 2027 diperbarui menjadi ${status}.`);
                await syncPushToSheets(syncUrl, 'update_plan_status', {
                  trx_id: trxId,
                  status,
                });
              }}
            />
          )}

          {activeTab === 'customers' && (
            <CustomersView
              state={state}
              onAddCustomer={() => setCustomerModalOpen(true)}
              onSelectCustomer={(name) => setSelectedCustomerDetail(name)}
            />
          )}

          {activeTab === 'lacak_sn' && (
            <LacakSnView
              key={globalSnQuery}
              state={state}
              initialQuery={globalSnQuery}
              onPreviewImage={(links, title, index) =>
                setLightbox({ links, title, index })
              }
            />
          )}

          {activeTab === 'riwayat' && <RiwayatView state={state} />}
        </main>
      </div>

      {/* Lightbox Modal */}
      <ImageLightboxModal
        links={lightbox?.links || null}
        title={lightbox?.title || ''}
        initialIndex={lightbox?.index || 0}
        onClose={() => setLightbox(null)}
      />

      {/* Transaction & Utility Modals */}
      {masukModal.open && (
        <MasukModal
          state={state}
          editingItem={masukModal.editing}
          prefillMaster={masukModal.prefillMaster}
          onClose={() => setMasukModal({ open: false })}
          onSubmit={handleSaveMasuk}
          onPreviewImage={(links, title, index) => setLightbox({ links, title, index })}
        />
      )}

      {keluarModal.open && (
        <KeluarModal
          state={state}
          editingItem={keluarModal.editing}
          prefillFromMasuk={keluarModal.prefillMasuk}
          onClose={() => setKeluarModal({ open: false })}
          onSubmit={handleSaveKeluar}
          onPreviewImage={(links, title, index) => setLightbox({ links, title, index })}
        />
      )}

      {ditarikModal.open && (
        <DitarikModal
          state={state}
          editingItem={ditarikModal.editing}
          prefillFromKeluar={ditarikModal.prefillKeluar}
          onClose={() => setDitarikModal({ open: false })}
          onSubmit={handleSaveDitarik}
          onPreviewImage={(links, title, index) => setLightbox({ links, title, index })}
        />
      )}

      {masterModalOpen && (
        <MasterItemModal
          onClose={() => setMasterModalOpen(false)}
          onSubmit={async (newItem) => {
            setState((prev) => ({
              ...prev,
              daftar_barang: [...prev.daftar_barang, newItem],
              riwayat: appendHistory(
                prev,
                'Master Baru',
                newItem.nama,
                newItem.item_id,
                `Stok awal ${newItem.stok}`
              ),
            }));
            setMasterModalOpen(false);
            showToast('Item master baru ditambahkan.');
            await syncPushToSheets(syncUrl, 'add_master_item', newItem);
          }}
        />
      )}

      {editStokItem && (
        <EditStokModal
          item={editStokItem}
          onClose={() => setEditStokItem(null)}
          onSubmit={async (id, newStok) => {
            const targetName = editStokItem.nama;
            setState((prev) => ({
              ...prev,
              daftar_barang: prev.daftar_barang.map((b) =>
                b.id === id ? { ...b, stok: newStok } : b
              ),
              riwayat: appendHistory(
                prev,
                'Ubah Stok',
                targetName,
                editStokItem.item_id,
                `Stok diatur menjadi ${newStok}`
              ),
            }));
            setEditStokItem(null);
            showToast(`Stok ${targetName} diperbarui menjadi ${newStok}.`);
            await syncPushToSheets(syncUrl, 'update_stok', { id, stok: newStok });
          }}
        />
      )}

      {customerModalOpen && (
        <CustomerModal
          onClose={() => setCustomerModalOpen(false)}
          onSubmit={async (name) => {
            setState((prev) => ({
              ...prev,
              customers: prev.customers.some((c) => c.toLowerCase() === name.toLowerCase())
                ? prev.customers
                : [...prev.customers, name],
            }));
            setCustomerModalOpen(false);
            showToast(`Customer "${name}" ditambahkan.`);
            await syncPushToSheets(syncUrl, 'add_customer', { nama: name });
          }}
        />
      )}

      {selectedCustomerDetail && (
        <CustomerDetailModal
          customerName={selectedCustomerDetail}
          state={state}
          onClose={() => setSelectedCustomerDetail(null)}
        />
      )}

      {planModal.open && (
        <Plan27Modal
          editingItem={planModal.editing}
          customers={state.customers}
          onClose={() => setPlanModal({ open: false })}
          onSubmit={async (item, isEdit) => {
            setState((prev) => ({
              ...prev,
              plan_27: isEdit
                ? prev.plan_27.map((p) => (p.trx_id === item.trx_id ? item : p))
                : [...prev.plan_27, item],
            }));
            setPlanModal({ open: false });
            showToast(isEdit ? 'Plan 2027 diperbarui.' : 'Plan 2027 ditambahkan.');
            await syncPushToSheets(
              syncUrl,
              isEdit ? 'edit_plan_27' : 'add_plan_27',
              item
            );
          }}
        />
      )}

      {syncModalOpen && (
        <SyncSheetsModal
          syncUrl={syncUrl}
          isSyncing={isSyncing}
          onSaveUrl={(url) => {
            saveSyncUrl(url);
            setSyncUrl(url);
            showToast('URL Apps Script disimpan.');
          }}
          onPullNow={handlePullFromSheets}
          onClose={() => setSyncModalOpen(false)}
        />
      )}

      {resetModalOpen && (
        <ResetConfirmModal
          onClose={() => setResetModalOpen(false)}
          onConfirm={() => {
            const initial = resetToInitialInventoryState();
            setState(initial);
            setResetModalOpen(false);
            showToast('Data lokal dikembalikan ke bawaan awal.', 'info');
          }}
        />
      )}

      {/* Toasts */}
      <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`px-4 py-3 rounded-xl shadow-lg border text-xs font-medium flex items-center gap-2 ${
              t.type === 'error'
                ? 'bg-rose-900 border-rose-700 text-white'
                : t.type === 'info'
                ? 'bg-slate-900 border-slate-700 text-white'
                : 'bg-teal-900 border-teal-700 text-white'
            }`}
          >
            <CheckCircle2 size={15} className="shrink-0" />
            <span>{t.message}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
