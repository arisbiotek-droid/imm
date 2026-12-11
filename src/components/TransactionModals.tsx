import { useEffect, useMemo, useState } from 'react';
import { Check, Copy, Plus, RefreshCw, Search, Trash2, X } from 'lucide-react';
import { APPS_SCRIPT_CODE } from '../data/appsScriptTemplate';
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
} from '../types/inventory';
import { KONDISI_OPTIONS } from '../types/inventory';
import {
  buildKeluarItemsFromManualRows,
  buildKeluarItemsFromPicker,
  findMatchingMasukUnitsBySn,
  getAllAvailableMasukUnits,
  getKondisiStyle,
  type ManualKeluarRowDraft,
  normalizeCategory,
  splitSnList,
} from '../utils/inventoryHelpers';
import { ImageCaptureField } from './ImagePreview';

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

interface ModalShellProps {
  title: string;
  subtitle?: string;
  onClose: () => void;
  maxWidthClass?: string;
  children: React.ReactNode;
}

function ModalShell({
  title,
  subtitle,
  onClose,
  maxWidthClass = 'max-w-2xl',
  children,
}: ModalShellProps) {
  useEffect(() => {
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className={`bg-white border border-slate-200 rounded-2xl shadow-2xl w-full ${maxWidthClass} max-h-[90vh] flex flex-col overflow-hidden`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-3 shrink-0">
          <div>
            <h3 className="text-base font-bold text-slate-900">{title}</h3>
            {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>
        <div className="p-5 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}

/* ==================== 1. BARANG MASUK MODAL ==================== */

interface MasukModalProps {
  state: InventoryState;
  editingItem?: BarangMasukItem | null;
  prefillMaster?: DaftarBarangItem | null;
  onClose: () => void;
  onSubmit: (
    data: BarangMasukItem,
    isEdit: boolean,
    newMasterItem?: DaftarBarangItem
  ) => void;
  onPreviewImage: (links: string[], title: string, idx: number) => void;
}

export function MasukModal({
  state,
  editingItem,
  prefillMaster,
  onClose,
  onSubmit,
  onPreviewImage,
}: MasukModalProps) {
  const isEdit = Boolean(editingItem);

  const masterNamaList = useMemo(() => {
    const seen = new Set<string>();
    return state.daftar_barang
      .filter((b) => {
        const key = (b.nama || b.id || '').trim().toLowerCase();
        if (!key || seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .sort((a, b) => a.nama.localeCompare(b.nama, 'id'));
  }, [state.daftar_barang]);

  const initialSelectedNama = useMemo(() => {
    const raw =
      editingItem?.nama ||
      editingItem?.item_id ||
      prefillMaster?.nama ||
      masterNamaList[0]?.nama ||
      '';
    return normalizeCategory(editingItem?.item_id, raw, state.daftar_barang) || raw;
  }, [editingItem, prefillMaster, masterNamaList, state.daftar_barang]);

  const [tanggal, setTanggal] = useState(editingItem?.tanggal || todayIso());
  const [itemId, setItemId] = useState(initialSelectedNama);
  const [addingNewMaster, setAddingNewMaster] = useState(false);
  const [newMasterNama, setNewMasterNama] = useState('');
  const [newMasterCode, setNewMasterCode] = useState('');
  const [newMasterKet, setNewMasterKet] = useState('');

  const [namaLengkap, setNamaLengkap] = useState(
    editingItem?.nama_lengkap || prefillMaster?.nama || initialSelectedNama || ''
  );
  const [jumlah, setJumlah] = useState<number>(editingItem?.jumlah || 1);
  const [snList, setSnList] = useState<string[]>(() => {
    const raw = (editingItem?.barcode || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const qty = editingItem?.jumlah || 1;
    return Array.from({ length: qty }, (_, i) => raw[i] || '');
  });
  const [kondisi, setKondisi] = useState<KondisiBarang>(
    editingItem?.kondisi || (editingItem?.dari_penarikan ? 'Baik' : 'Baru')
  );
  const [suplier, setSuplier] = useState(editingItem?.suplier || 'EUROIMMUN');
  const [stokUntuk, setStokUntuk] = useState(editingItem?.stok_untuk || 'STOK');
  const [penerima, setPenerima] = useState(editingItem?.penerima || '');
  const [noInv, setNoInv] = useState(editingItem?.no_inv || '');
  const [linkGambar, setLinkGambar] = useState(editingItem?.link_gambar || '');

  const handleQtyChange = (nextQty: number) => {
    const clean = Math.max(1, Math.min(50, nextQty || 1));
    setJumlah(clean);
    setSnList((prev) => Array.from({ length: clean }, (_, i) => prev[i] || ''));
  };

  const handleSelectMaster = (val: string) => {
    if (val === '__ADD_NEW__') {
      setAddingNewMaster(true);
      setNewMasterNama('');
      return;
    }
    setAddingNewMaster(false);
    const prevCat = itemId;
    setItemId(val);
    if (!namaLengkap || namaLengkap === prevCat) {
      setNamaLengkap(val);
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const resolvedCategory = addingNewMaster ? newMasterNama.trim() : itemId.trim();
    if (!resolvedCategory) return;

    let newMasterItem: DaftarBarangItem | undefined;
    const alreadyExists = state.daftar_barang.some(
      (b) => b.nama.trim().toLowerCase() === resolvedCategory.toLowerCase()
    );
    if (!alreadyExists) {
      newMasterItem = {
        id: resolvedCategory,
        item_id: newMasterCode.trim() || resolvedCategory,
        nama: resolvedCategory,
        harga: '',
        ket: newMasterKet.trim(),
        stok: 0,
      };
    }

    const cleanBarcode = snList
      .map((s) => s.trim())
      .filter(Boolean)
      .join(', ');
    const payload: BarangMasukItem = {
      id: editingItem?.id || `BM-${Date.now()}`,
      tanggal,
      item_id: resolvedCategory,
      nama: resolvedCategory,
      nama_lengkap: (namaLengkap || resolvedCategory).trim(),
      barcode: cleanBarcode || '-',
      id_transaksi: editingItem?.id_transaksi || '-',
      jumlah,
      kondisi,
      suplier: suplier.trim() || '-',
      stok_untuk: stokUntuk.trim() || 'STOK',
      penerima: penerima.trim() || '-',
      no_inv: noInv.trim() || '-',
      link_gambar: linkGambar.trim(),
      keluar_sns: editingItem?.keluar_sns || [],
      dari_penarikan: editingItem?.dari_penarikan || false,
    };
    onSubmit(payload, isEdit, newMasterItem);
  };

  return (
    <ModalShell
      title={isEdit ? 'Edit Data Barang Masuk' : 'Catat Barang Masuk Baru'}
      subtitle="Pilih kategori dari DAFTAR BARANG (NAMA BARANG) atau tambah barang baru, lalu foto/unggah gambar unit"
      onClose={onClose}
    >
      <form onSubmit={handleSave} className="space-y-4 text-xs">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Tanggal Masuk</label>
            <input
              type="date"
              required
              value={tanggal}
              onChange={(e) => setTanggal(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:border-teal-500"
            />
          </div>
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block font-semibold text-slate-700">
                Kategori / Master Alat (DAFTAR BARANG)
              </label>
              <button
                type="button"
                onClick={() => setAddingNewMaster((prev) => !prev)}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-teal-700 hover:text-teal-800 cursor-pointer"
              >
                <Plus size={12} />
                {addingNewMaster ? 'Pilih dari Daftar' : 'Barang Baru'}
              </button>
            </div>
            {!addingNewMaster ? (
              <select
                required
                value={
                  masterNamaList.some((b) => b.nama === itemId) ? itemId : '__CUSTOM__'
                }
                onChange={(e) => handleSelectMaster(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-teal-500"
              >
                {!masterNamaList.some((b) => b.nama === itemId) && itemId && (
                  <option value="__CUSTOM__">{itemId} (Belum di Master)</option>
                )}
                {masterNamaList.map((b) => (
                  <option key={b.id} value={b.nama}>
                    {b.nama} (Stok: {b.stok})
                  </option>
                ))}
                <option value="__ADD_NEW__">+ Tambah Barang Baru ke DAFTAR BARANG...</option>
              </select>
            ) : (
              <input
                type="text"
                required
                value={newMasterNama}
                onChange={(e) => {
                  const val = e.target.value;
                  setNewMasterNama(val);
                  if (!namaLengkap || namaLengkap === newMasterNama) {
                    setNamaLengkap(val);
                  }
                }}
                placeholder="Ketik Nama Barang Baru (NAMA BARANG)..."
                className="w-full px-3 py-2 border border-teal-400 bg-teal-50/40 rounded-lg focus:outline-none focus:border-teal-600"
              />
            )}
          </div>
        </div>

        {addingNewMaster && (
          <div className="bg-teal-50/60 border border-teal-200 rounded-xl p-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-teal-900 mb-1">
                Kode / Item ID Baru (Opsional)
              </label>
              <input
                type="text"
                value={newMasterCode}
                onChange={(e) => setNewMasterCode(e.target.value)}
                placeholder="Contoh: 125 atau EL-NEW"
                className="w-full px-2.5 py-1.5 bg-white border border-teal-200 rounded-lg focus:outline-none focus:border-teal-500"
              />
            </div>
            <div>
              <label className="block font-semibold text-teal-900 mb-1">
                Keterangan Master Barang (Opsional)
              </label>
              <input
                type="text"
                value={newMasterKet}
                onChange={(e) => setNewMasterKet(e.target.value)}
                placeholder="Otomatis masuk sheet DAFTAR BARANG"
                className="w-full px-2.5 py-1.5 bg-white border border-teal-200 rounded-lg focus:outline-none focus:border-teal-500"
              />
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="sm:col-span-2">
            <label className="block font-semibold text-slate-700 mb-1">
              Nama Lengkap / Tipe Alat
            </label>
            <input
              type="text"
              required
              value={namaLengkap}
              onChange={(e) => setNamaLengkap(e.target.value)}
              placeholder="Contoh: EUROBlotOne, Microplate Incubator MB100-2A"
              className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:border-teal-500"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Jumlah Unit</label>
            <input
              type="number"
              min={1}
              max={50}
              required
              value={jumlah}
              onChange={(e) => handleQtyChange(parseInt(e.target.value, 10))}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:border-teal-500 tabular-nums"
            />
          </div>
        </div>

        <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2">
          <div className="flex items-center justify-between">
            <label className="font-semibold text-slate-700">
              Serial Number / Barcode ({jumlah} unit)
            </label>
            <span className="text-[11px] text-slate-500">Isi per baris unit</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-40 overflow-y-auto">
            {snList.map((sn, idx) => (
              <input
                key={idx}
                type="text"
                value={sn}
                onChange={(e) => {
                  const next = [...snList];
                  next[idx] = e.target.value;
                  setSnList(next);
                }}
                placeholder={`SN Unit #${idx + 1}`}
                className="px-2.5 py-1.5 font-mono text-xs bg-white border border-slate-200 rounded-md focus:outline-none focus:border-teal-500"
              />
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Kondisi Barang</label>
            <select
              value={kondisi}
              onChange={(e) => setKondisi(e.target.value as KondisiBarang)}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-teal-500"
            >
              {KONDISI_OPTIONS.map((k) => (
                <option key={k} value={k}>
                  {k}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Suplier / Asal</label>
            <input
              type="text"
              value={suplier}
              onChange={(e) => setSuplier(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:border-teal-500"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Stok Untuk</label>
            <input
              type="text"
              value={stokUntuk}
              onChange={(e) => setStokUntuk(e.target.value)}
              placeholder="STOK / Nama RS"
              className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:border-teal-500"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Penerima</label>
            <input
              type="text"
              value={penerima}
              onChange={(e) => setPenerima(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:border-teal-500"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">No. Invoice</label>
            <input
              type="text"
              value={noInv}
              onChange={(e) => setNoInv(e.target.value)}
              className="w-full px-3 py-2 font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-teal-500"
            />
          </div>
        </div>

        <ImageCaptureField
          label="Foto / Link Gambar Barang Masuk"
          value={linkGambar}
          onChange={setLinkGambar}
          onPreview={onPreviewImage}
          previewTitle="Pratinjau Foto Barang Masuk"
        />

        <div className="pt-2 flex items-center justify-end gap-2 border-t border-slate-200">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
          >
            Batal
          </button>
          <button
            type="submit"
            className="px-4 py-2 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-lg cursor-pointer"
          >
            {isEdit ? 'Simpan Perubahan' : 'Simpan Barang Masuk'}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

/* ==================== 2. BARANG KELUAR MODAL ==================== */

interface KeluarModalProps {
  state: InventoryState;
  editingItem?: BarangKeluarItem | null;
  prefillFromMasuk?: BarangMasukItem | null;
  onClose: () => void;
  onSubmit: (
    items: BarangKeluarItem[],
    selectedUnits: MasukUnit[],
    isEdit: boolean
  ) => void;
  onPreviewImage: (links: string[], title: string, idx: number) => void;
}

interface ManualRowState extends ManualKeluarRowDraft {
  rowId: string;
  userEdited: boolean;
}

export function KeluarModal({
  state,
  editingItem,
  prefillFromMasuk,
  onClose,
  onSubmit,
  onPreviewImage,
}: KeluarModalProps) {
  const isEdit = Boolean(editingItem);
  const availUnits = useMemo(
    () => getAllAvailableMasukUnits(state.barang_masuk),
    [state.barang_masuk]
  );

  const defaultCategory = state.daftar_barang[0]?.nama || '';

  const [mode, setMode] = useState<'picker' | 'manual'>(
    isEdit ? 'manual' : availUnits.length > 0 ? 'picker' : 'manual'
  );
  const [unitSearch, setUnitSearch] = useState(prefillFromMasuk?.barcode || '');
  const [selectedUids, setSelectedUids] = useState<string[]>(() => {
    if (!prefillFromMasuk) return [];
    return availUnits
      .filter((u) => u.masuk_id === prefillFromMasuk.id)
      .map((u) => u.uid);
  });
  const [pickerKondisiByUid, setPickerKondisiByUid] = useState<Record<string, KondisiBarang>>({});

  // Shared transaction fields
  const [tanggal, setTanggal] = useState(editingItem?.tanggal || todayIso());
  const [konsumen, setKonsumen] = useState(editingItem?.konsumen || '');
  const [alamat, setAlamat] = useState(editingItem?.alamat || '');
  const [noInv, setNoInv] = useState(editingItem?.no_inv || '');
  const [linkGambar, setLinkGambar] = useState(editingItem?.link_gambar || '');

  // Single-row state when editing an existing BarangKeluarItem
  const [editItemId, setEditItemId] = useState(editingItem?.item_id || defaultCategory);
  const [editNamaLengkap, setEditNamaLengkap] = useState(editingItem?.nama_lengkap || '');
  const [editBarcode, setEditBarcode] = useState(editingItem?.barcode || '');
  const [editJumlah, setEditJumlah] = useState<number>(editingItem?.jumlah || 1);
  const [editKondisi, setEditKondisi] = useState<KondisiBarang>(
    editingItem?.kondisi || 'Baik'
  );

  // Multi-row + per-unit SN state when creating manual Barang Keluar
  const [manualRows, setManualRows] = useState<ManualRowState[]>(() => {
    const qty = Math.max(1, Number(prefillFromMasuk?.jumlah) || 1);
    const preSns = splitSnList(prefillFromMasuk?.barcode);
    const cat = prefillFromMasuk
      ? normalizeCategory(prefillFromMasuk.item_id, prefillFromMasuk.nama, state.daftar_barang)
      : defaultCategory;
    return [
      {
        rowId: 'manual-row-1',
        item_id: cat,
        nama_lengkap: prefillFromMasuk?.nama_lengkap || cat || '',
        qty,
        snList: Array.from({ length: qty }, (_, i) => preSns[i] || ''),
        kondisi: prefillFromMasuk?.kondisi || 'Baik',
        userEdited: Boolean(prefillFromMasuk),
      },
    ];
  });

  const editSnMatch = useMemo(() => {
    if (!isEdit) return { matchedAvailable: [], alreadyOut: [], unmatchedSns: [] };
    return findMatchingMasukUnitsBySn(state.barang_masuk, editBarcode);
  }, [isEdit, state.barang_masuk, editBarcode]);

  const manualRowMatches = useMemo(() => {
    if (isEdit || mode !== 'manual') return [];
    return manualRows.map((row) =>
      findMatchingMasukUnitsBySn(state.barang_masuk, row.snList.join(', '))
    );
  }, [isEdit, mode, manualRows, state.barang_masuk]);

  const filteredUnits = useMemo(() => {
    const q = unitSearch.trim().toLowerCase();
    return availUnits.filter(
      (u) =>
        !q ||
        u.sn.toLowerCase().includes(q) ||
        u.nama_lengkap.toLowerCase().includes(q) ||
        u.nama.toLowerCase().includes(q) ||
        u.no_inv.toLowerCase().includes(q)
    );
  }, [availUnits, unitSearch]);

  const selectedUnits = useMemo(
    () => availUnits.filter((u) => selectedUids.includes(u.uid)),
    [availUnits, selectedUids]
  );

  const toggleUnit = (u: MasukUnit) => {
    setSelectedUids((prev) =>
      prev.includes(u.uid) ? prev.filter((id) => id !== u.uid) : [...prev, u.uid]
    );
  };

  const handleManualQtyChange = (rowIdx: number, nextQtyRaw: number) => {
    const cleanQty = Math.max(1, Math.min(50, nextQtyRaw || 1));
    setManualRows((prev) =>
      prev.map((row, idx) => {
        if (idx !== rowIdx) return row;
        return {
          ...row,
          qty: cleanQty,
          snList: Array.from({ length: cleanQty }, (_, i) => row.snList[i] || ''),
        };
      })
    );
  };

  const handleManualSnChange = (rowIdx: number, snIdx: number, value: string) => {
    setManualRows((prev) =>
      prev.map((row, idx) => {
        if (idx !== rowIdx) return row;
        const nextSnList = [...row.snList];
        nextSnList[snIdx] = value;

        const match = findMatchingMasukUnitsBySn(
          state.barang_masuk,
          nextSnList.join(', ')
        );
        if (match.matchedAvailable.length > 0 && !row.userEdited) {
          const first = match.matchedAvailable[0];
          return {
            ...row,
            snList: nextSnList,
            item_id: normalizeCategory(first.item_id, first.nama, state.daftar_barang),
            nama_lengkap: first.nama_lengkap,
            kondisi: first.kondisi,
          };
        }
        return { ...row, snList: nextSnList };
      })
    );
  };

  const handleAddManualRow = () => {
    setManualRows((prev) => [
      ...prev,
      {
        rowId: `manual-row-${Date.now()}-${prev.length + 1}`,
        item_id: defaultCategory,
        nama_lengkap: defaultCategory,
        qty: 1,
        snList: [''],
        kondisi: 'Baik',
        userEdited: false,
      },
    ]);
  };

  const handleRemoveManualRow = (rowIdx: number) => {
    setManualRows((prev) => (prev.length <= 1 ? prev : prev.filter((_, i) => i !== rowIdx)));
  };

  const totalOutputRows = useMemo(() => {
    if (isEdit) return 1;
    if (mode === 'picker') return selectedUnits.length;
    return manualRows.reduce((sum, row) => {
      if (row.qty === 1) {
        const splitCount = splitSnList(row.snList[0]).length;
        return sum + Math.max(1, splitCount);
      }
      return sum + Math.max(1, row.qty);
    }, 0);
  }, [isEdit, mode, selectedUnits.length, manualRows]);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();

    if (isEdit && editingItem) {
      const payload: BarangKeluarItem = {
        id: editingItem.id,
        tanggal,
        konsumen: konsumen.trim(),
        alamat: alamat.trim() || '-',
        no_inv: noInv.trim() || '-',
        item_id: editItemId.trim(),
        nama: editItemId.trim(),
        nama_lengkap: (editNamaLengkap || editItemId).trim(),
        barcode: editBarcode.trim() || '-',
        jumlah: editJumlah,
        id_transaksi: editingItem.id_transaksi || '-',
        kondisi: editKondisi,
        link_gambar: linkGambar.trim(),
        sudah_ditarik: editingItem.sudah_ditarik || false,
        tgl_tarik_terakhir: editingItem.tgl_tarik_terakhir || '',
      };
      onSubmit([payload], [], true);
      return;
    }

    const shared = {
      tanggal,
      konsumen,
      alamat,
      no_inv: noInv,
      link_gambar: linkGambar,
    };

    const resolveCategory = (rawId: string, rawNama: string) =>
      normalizeCategory(rawId, rawNama, state.daftar_barang);

    if (mode === 'picker') {
      if (selectedUnits.length === 0) return;
      const items = buildKeluarItemsFromPicker(selectedUnits, shared, {
        kondisiByUid: pickerKondisiByUid,
        resolveCategory,
      });
      onSubmit(items, selectedUnits, false);
      return;
    }

    const items = buildKeluarItemsFromManualRows(manualRows, shared, {
      resolveCategory,
    });
    onSubmit(items, [], false);
  };

  return (
    <ModalShell
      title={isEdit ? 'Edit Data Barang Keluar' : 'Catat Barang Keluar (Distribusi)'}
      subtitle="Pilih unit dari stok masuk atau input manual — setiap unit/barang dicatat sebagai baris tersendiri (list per barang)"
      onClose={onClose}
      maxWidthClass="max-w-3xl"
    >
      <form onSubmit={handleSave} className="space-y-4 text-xs">
        {!isEdit && (
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
            <div className="inline-flex rounded-lg border border-slate-200 p-0.5 bg-slate-50">
              <button
                type="button"
                onClick={() => setMode('picker')}
                className={`px-3 py-1.5 rounded-md font-medium cursor-pointer ${
                  mode === 'picker'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                Pilih dari Stok Masuk ({availUnits.length})
              </button>
              <button
                type="button"
                onClick={() => setMode('manual')}
                className={`px-3 py-1.5 rounded-md font-medium cursor-pointer ${
                  mode === 'manual'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                Input Manual
              </button>
            </div>
            {mode === 'picker' ? (
              <span className="text-xs font-semibold text-teal-700 tabular-nums">
                {selectedUids.length} unit dipilih
              </span>
            ) : (
              <span className="text-xs font-semibold text-slate-600 tabular-nums">
                {manualRows.length} jenis · {totalOutputRows} baris unit
              </span>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="keluar-tanggal" className="block font-semibold text-slate-700 mb-1">
              Tanggal Keluar
            </label>
            <input
              id="keluar-tanggal"
              type="date"
              required
              value={tanggal}
              onChange={(e) => setTanggal(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:border-teal-500"
            />
          </div>
          <div>
            <label htmlFor="keluar-konsumen" className="block font-semibold text-slate-700 mb-1">
              Customer / Rumah Sakit
            </label>
            <input
              id="keluar-konsumen"
              list="customers-datalist"
              required
              value={konsumen}
              onChange={(e) => setKonsumen(e.target.value)}
              placeholder="Nama RS / Klinik / Lab"
              className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:border-teal-500"
            />
            <datalist id="customers-datalist">
              {state.customers.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </div>
        </div>

        {/* PICKER MODE */}
        {!isEdit && mode === 'picker' && (
          <div className="space-y-3">
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2.5">
              <div className="relative">
                <Search
                  size={14}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                />
                <input
                  type="text"
                  aria-label="Cari SN atau nama alat siap keluar"
                  value={unitSearch}
                  onChange={(e) => setUnitSearch(e.target.value)}
                  placeholder="Cari SN atau nama alat yang siap keluar..."
                  className="w-full pl-8 pr-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs focus:outline-none focus:border-teal-500"
                />
              </div>
              <div className="max-h-44 overflow-y-auto divide-y divide-slate-200 bg-white border border-slate-200 rounded-lg">
                {filteredUnits.slice(0, 60).map((u) => {
                  const checked = selectedUids.includes(u.uid);
                  const kStyle = getKondisiStyle(u.kondisi);
                  return (
                    <label
                      key={u.uid}
                      className={`flex items-center justify-between gap-3 px-3 py-2 cursor-pointer hover:bg-slate-50 ${
                        checked ? 'bg-teal-50/70' : ''
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleUnit(u)}
                          className="rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                        />
                        <div className="min-w-0">
                          <p className="font-mono font-semibold text-slate-900 truncate">
                            {u.sn}
                            {u.dari_penarikan && (
                              <span className="ml-1.5 text-[10px] font-sans font-semibold text-teal-700">
                                (Retur)
                              </span>
                            )}
                          </p>
                          <p className="text-[11px] text-slate-500 truncate">
                            {u.nama_lengkap} · Masuk {u.tanggal}
                          </p>
                        </div>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-md border text-[10px] font-medium shrink-0 ${kStyle.bgClass} ${kStyle.borderClass} ${kStyle.textClass}`}
                      >
                        {u.kondisi}
                      </span>
                    </label>
                  );
                })}
                {filteredUnits.length === 0 && (
                  <p className="p-4 text-center text-slate-400">
                    Tidak ada unit siap keluar yang cocok. Gunakan mode Input Manual jika perlu.
                  </p>
                )}
              </div>
            </div>

            {selectedUnits.length > 0 && (
              <div
                data-testid="picker-selected-list"
                className="bg-teal-50/50 border border-teal-200 rounded-xl p-3 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="font-semibold text-teal-900">
                    Daftar Barang Dipilih ({selectedUnits.length} unit — dicatat per baris barang)
                  </p>
                  <button
                    type="button"
                    onClick={() => setSelectedUids([])}
                    className="text-[11px] font-medium text-teal-700 hover:text-teal-900 cursor-pointer"
                  >
                    Kosongkan Pilihan
                  </button>
                </div>
                <div className="max-h-48 overflow-y-auto divide-y divide-teal-100 bg-white border border-teal-200 rounded-lg">
                  {selectedUnits.map((u, idx) => {
                    const cat = normalizeCategory(u.item_id, u.nama, state.daftar_barang);
                    const unitKondisi = pickerKondisiByUid[u.uid] || u.kondisi || 'Baik';
                    return (
                      <div
                        key={u.uid}
                        className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 px-3 py-2"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="inline-flex items-center justify-center w-5 h-5 rounded bg-teal-100 text-teal-800 text-[10px] font-bold shrink-0 tabular-nums">
                            {idx + 1}
                          </span>
                          <div className="min-w-0">
                            <p className="font-semibold text-slate-900 truncate">
                              {u.nama_lengkap}
                            </p>
                            <p className="text-[11px] text-slate-500 truncate">
                              <span className="font-mono font-semibold text-slate-700">
                                {u.sn}
                              </span>{' '}
                              · {cat}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <select
                            aria-label={`Kondisi ${u.sn}`}
                            value={unitKondisi}
                            onChange={(e) =>
                              setPickerKondisiByUid((prev) => ({
                                ...prev,
                                [u.uid]: e.target.value as KondisiBarang,
                              }))
                            }
                            className="px-2 py-1 border border-slate-200 rounded-md bg-white text-[11px] focus:outline-none focus:border-teal-500"
                          >
                            {KONDISI_OPTIONS.map((k) => (
                              <option key={k} value={k}>
                                {k}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            aria-label={`Hapus ${u.sn}`}
                            onClick={() => toggleUnit(u)}
                            className="w-6 h-6 rounded-md flex items-center justify-center text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                          >
                            <X size={14} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {/* MANUAL MODE (MULTI-ITEM & PER-UNIT SN LIST) */}
        {!isEdit && mode === 'manual' && (
          <div className="space-y-3">
            <datalist id="master-items-keluar">
              {state.daftar_barang.map((b) => (
                <option key={b.id} value={b.nama} />
              ))}
            </datalist>

            {manualRows.map((row, rIdx) => {
              const rowMatch = manualRowMatches[rIdx] || {
                matchedAvailable: [],
                alreadyOut: [],
                unmatchedSns: [],
              };
              const katId = rIdx === 0 ? 'keluar-kategori' : `keluar-kategori-${rIdx}`;
              const namaId = rIdx === 0 ? 'keluar-nama' : `keluar-nama-${rIdx}`;
              const qtyId = rIdx === 0 ? 'keluar-qty' : `keluar-qty-${rIdx}`;
              const kondisiId = rIdx === 0 ? 'keluar-kondisi' : `keluar-kondisi-${rIdx}`;
              const snSingleId = rIdx === 0 ? 'keluar-sn' : `keluar-sn-${rIdx}`;

              return (
                <div
                  key={row.rowId}
                  data-testid={`manual-keluar-row-${rIdx}`}
                  className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-800">
                      Barang #{rIdx + 1}
                    </span>
                    {manualRows.length > 1 && (
                      <button
                        type="button"
                        aria-label={`Hapus Barang #${rIdx + 1}`}
                        onClick={() => handleRemoveManualRow(rIdx)}
                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-md cursor-pointer"
                      >
                        <Trash2 size={12} />
                        Hapus
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                    <div>
                      <label htmlFor={katId} className="block font-semibold text-slate-700 mb-1">
                        Kategori Alat
                      </label>
                      <input
                        id={katId}
                        list="master-items-keluar"
                        required
                        value={row.item_id}
                        onChange={(e) => {
                          const val = e.target.value;
                          setManualRows((prev) =>
                            prev.map((r, i) =>
                              i === rIdx
                                ? {
                                    ...r,
                                    item_id: val,
                                    nama_lengkap:
                                      !r.nama_lengkap || r.nama_lengkap === r.item_id
                                        ? val
                                        : r.nama_lengkap,
                                    userEdited: true,
                                  }
                                : r
                            )
                          );
                        }}
                        className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-teal-500"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label htmlFor={namaId} className="block font-semibold text-slate-700 mb-1">
                        Nama Lengkap Alat
                      </label>
                      <input
                        id={namaId}
                        type="text"
                        required
                        value={row.nama_lengkap}
                        onChange={(e) => {
                          const val = e.target.value;
                          setManualRows((prev) =>
                            prev.map((r, i) =>
                              i === rIdx
                                ? { ...r, nama_lengkap: val, userEdited: true }
                                : r
                            )
                          );
                        }}
                        className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-teal-500"
                      />
                    </div>
                    <div>
                      <label htmlFor={qtyId} className="block font-semibold text-slate-700 mb-1">
                        Qty
                      </label>
                      <input
                        id={qtyId}
                        type="number"
                        min={1}
                        max={50}
                        required
                        value={row.qty}
                        onChange={(e) =>
                          handleManualQtyChange(rIdx, parseInt(e.target.value, 10))
                        }
                        className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg tabular-nums focus:outline-none focus:border-teal-500"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-start">
                    <div>
                      <label htmlFor={kondisiId} className="block font-semibold text-slate-700 mb-1">
                        Kondisi Barang
                      </label>
                      <select
                        id={kondisiId}
                        value={row.kondisi}
                        onChange={(e) => {
                          const val = e.target.value as KondisiBarang;
                          setManualRows((prev) =>
                            prev.map((r, i) =>
                              i === rIdx ? { ...r, kondisi: val } : r
                            )
                          );
                        }}
                        className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-teal-500"
                      >
                        {KONDISI_OPTIONS.map((k) => (
                          <option key={k} value={k}>
                            {k}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="sm:col-span-3">
                      {row.qty === 1 ? (
                        <div>
                          <label
                            htmlFor={snSingleId}
                            className="block font-semibold text-slate-700 mb-1"
                          >
                            Serial Number
                          </label>
                          <input
                            id={snSingleId}
                            type="text"
                            value={row.snList[0] || ''}
                            onChange={(e) => handleManualSnChange(rIdx, 0, e.target.value)}
                            placeholder="SN Unit #1 (atau pisah koma jika >1)"
                            className="w-full px-3 py-2 bg-white font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-teal-500"
                          />
                        </div>
                      ) : (
                        <div className="bg-white border border-slate-200 rounded-lg p-2.5 space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="font-semibold text-slate-700">
                              Serial Number / Barcode ({row.qty} unit)
                            </span>
                            <span className="text-[11px] text-slate-500">
                              Isi per baris unit
                            </span>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-40 overflow-y-auto">
                            {row.snList.map((sn, snIdx) => (
                              <input
                                key={snIdx}
                                type="text"
                                aria-label={`Barang ${rIdx + 1} SN Unit #${snIdx + 1}`}
                                value={sn}
                                onChange={(e) =>
                                  handleManualSnChange(rIdx, snIdx, e.target.value)
                                }
                                placeholder={`SN Unit #${snIdx + 1}`}
                                className="w-full px-2.5 py-1.5 font-mono bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-teal-500"
                              />
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  {rowMatch.matchedAvailable.length > 0 && (
                    <div
                      data-testid="sn-match-status"
                      className="bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2 text-[11px] text-emerald-900"
                    >
                      <p className="font-semibold">
                        SN cocok dengan stok Barang Masuk ({rowMatch.matchedAvailable.length} unit tersedia)
                      </p>
                      <p className="text-emerald-700 mt-0.5">
                        {rowMatch.matchedAvailable
                          .map((u) => `${u.sn} (${u.nama_lengkap})`)
                          .join(', ')}{' '}
                        — stok barang masuk &amp; gudang akan otomatis berkurang saat disimpan.
                      </p>
                    </div>
                  )}

                  {rowMatch.alreadyOut.length > 0 && (
                    <div
                      data-testid="sn-already-out-warning"
                      className="bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 text-[11px] text-amber-900"
                    >
                      <p className="font-semibold">
                        Perhatian: SN sudah tercatat keluar ({rowMatch.alreadyOut.map((u) => u.sn).join(', ')})
                      </p>
                      <p className="text-amber-800 mt-0.5">
                        Stok Barang Masuk untuk SN ini sudah habis (0 unit tersisa) sehingga tidak dapat dikurangi lagi.
                      </p>
                    </div>
                  )}
                </div>
              );
            })}

            <button
              type="button"
              onClick={handleAddManualRow}
              className="w-full py-2 px-3 border border-dashed border-slate-300 hover:border-teal-500 hover:bg-teal-50/40 text-slate-700 hover:text-teal-800 rounded-xl font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Plus size={14} />
              Tambah Barang
            </button>
          </div>
        )}

        {/* EDIT EXISTING ITEM MODE */}
        {isEdit && (
          <div className="space-y-3">
            <datalist id="master-items-keluar">
              {state.daftar_barang.map((b) => (
                <option key={b.id} value={b.nama} />
              ))}
            </datalist>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label htmlFor="keluar-kategori" className="block font-semibold text-slate-700 mb-1">
                  Kategori Alat
                </label>
                <input
                  id="keluar-kategori"
                  list="master-items-keluar"
                  required
                  value={editItemId}
                  onChange={(e) => setEditItemId(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:border-teal-500"
                />
              </div>
              <div>
                <label htmlFor="keluar-nama" className="block font-semibold text-slate-700 mb-1">
                  Nama Lengkap Alat
                </label>
                <input
                  id="keluar-nama"
                  type="text"
                  required
                  value={editNamaLengkap}
                  onChange={(e) => setEditNamaLengkap(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:border-teal-500"
                />
              </div>
              <div>
                <label htmlFor="keluar-sn" className="block font-semibold text-slate-700 mb-1">
                  Serial Number
                </label>
                <input
                  id="keluar-sn"
                  type="text"
                  value={editBarcode}
                  onChange={(e) => setEditBarcode(e.target.value)}
                  className="w-full px-3 py-2 font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-teal-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="keluar-qty" className="block font-semibold text-slate-700 mb-1">
                  Qty
                </label>
                <input
                  id="keluar-qty"
                  type="number"
                  min={1}
                  required
                  value={editJumlah}
                  onChange={(e) => setEditJumlah(Math.max(1, parseInt(e.target.value, 10) || 1))}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg tabular-nums"
                />
              </div>
              <div>
                <label htmlFor="keluar-kondisi" className="block font-semibold text-slate-700 mb-1">
                  Kondisi Barang
                </label>
                <select
                  id="keluar-kondisi"
                  value={editKondisi}
                  onChange={(e) => setEditKondisi(e.target.value as KondisiBarang)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-teal-500"
                >
                  {KONDISI_OPTIONS.map((k) => (
                    <option key={k} value={k}>
                      {k}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {editSnMatch.matchedAvailable.length > 0 && (
              <div
                data-testid="sn-match-status"
                className="bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2 text-[11px] text-emerald-900"
              >
                <p className="font-semibold">
                  SN cocok dengan stok Barang Masuk ({editSnMatch.matchedAvailable.length} unit tersedia)
                </p>
              </div>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="keluar-noinv" className="block font-semibold text-slate-700 mb-1">
              No. Invoice / SJ
            </label>
            <input
              id="keluar-noinv"
              type="text"
              value={noInv}
              onChange={(e) => setNoInv(e.target.value)}
              className="w-full px-3 py-2 font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-teal-500"
            />
          </div>
          <div>
            <label htmlFor="keluar-alamat" className="block font-semibold text-slate-700 mb-1">
              Alamat / Kota
            </label>
            <input
              id="keluar-alamat"
              type="text"
              value={alamat}
              onChange={(e) => setAlamat(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:border-teal-500"
            />
          </div>
        </div>

        <ImageCaptureField
          label="Foto / Link Gambar Pengiriman (Kolom I Barang Keluar)"
          value={linkGambar}
          onChange={setLinkGambar}
          onPreview={onPreviewImage}
          previewTitle="Pratinjau Foto Barang Keluar"
        />

        <div className="pt-2 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200">
          <div className="text-[11px] text-slate-500">
            {!isEdit && totalOutputRows > 0 && (
              <span>
                Akan dicatat sebagai{' '}
                <strong className="text-slate-800">{totalOutputRows} baris</strong> di Barang
                Keluar (list per barang).
              </span>
            )}
          </div>
          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={!isEdit && mode === 'picker' && selectedUnits.length === 0}
              className="px-4 py-2 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg cursor-pointer"
            >
              {isEdit
                ? 'Simpan Perubahan'
                : totalOutputRows > 1
                ? `Simpan ${totalOutputRows} Barang Keluar`
                : 'Simpan Barang Keluar'}
            </button>
          </div>
        </div>
      </form>
    </ModalShell>
  );
}

/* ==================== 3. BARANG DITARIK MODAL ==================== */

interface DitarikModalProps {
  state: InventoryState;
  editingItem?: BarangDitarikItem | null;
  prefillFromKeluar?: BarangKeluarItem | null;
  onClose: () => void;
  onSubmit: (data: BarangDitarikItem, isEdit: boolean) => void;
  onPreviewImage: (links: string[], title: string, idx: number) => void;
}

export function DitarikModal({
  state,
  editingItem,
  prefillFromKeluar,
  onClose,
  onSubmit,
  onPreviewImage,
}: DitarikModalProps) {
  const isEdit = Boolean(editingItem);
  const activeOutItems = useMemo(
    () => state.barang_keluar.filter((k) => !k.sudah_ditarik).reverse(),
    [state.barang_keluar]
  );

  const [keluarSearch, setKeluarSearch] = useState('');
  const [selectedKeluarId, setSelectedKeluarId] = useState<string>(
    editingItem?.keluar_id || prefillFromKeluar?.id || ''
  );

  const [tanggalAsal, setTanggalAsal] = useState(
    editingItem?.tanggal || prefillFromKeluar?.tanggal || ''
  );
  const [tglTarik, setTglTarik] = useState(editingItem?.tgl_tarik || todayIso());
  const [konsumen, setKonsumen] = useState(
    editingItem?.konsumen || prefillFromKeluar?.konsumen || ''
  );
  const [itemId, setItemId] = useState(
    editingItem?.item_id || prefillFromKeluar?.item_id || state.daftar_barang[0]?.nama || ''
  );
  const [namaLengkap, setNamaLengkap] = useState(
    editingItem?.nama_lengkap || prefillFromKeluar?.nama_lengkap || ''
  );
  const [barcode, setBarcode] = useState(
    editingItem?.barcode || prefillFromKeluar?.barcode || ''
  );
  const [jumlah, setJumlah] = useState<number>(
    editingItem?.jumlah || prefillFromKeluar?.jumlah || 1
  );
  const [kondisi, setKondisi] = useState<KondisiBarang>(
    editingItem?.kondisi || 'Baik'
  );
  const [masukStok, setMasukStok] = useState<boolean>(
    editingItem ? Boolean(editingItem.masuk_stok) : true
  );
  const [linkGambar, setLinkGambar] = useState(editingItem?.link_gambar || '');

  const filteredOut = useMemo(() => {
    const q = keluarSearch.trim().toLowerCase();
    return activeOutItems.filter(
      (k) =>
        !q ||
        (k.barcode || '').toLowerCase().includes(q) ||
        (k.konsumen || '').toLowerCase().includes(q) ||
        (k.nama_lengkap || '').toLowerCase().includes(q)
    );
  }, [activeOutItems, keluarSearch]);

  const handlePickKeluar = (k: BarangKeluarItem) => {
    setSelectedKeluarId(k.id);
    setTanggalAsal(k.tanggal);
    setKonsumen(k.konsumen);
    setItemId(normalizeCategory(k.item_id, k.nama, state.daftar_barang));
    setNamaLengkap(k.nama_lengkap || k.nama);
    setBarcode(k.barcode);
    setJumlah(Number(k.jumlah) || 1);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const payload: BarangDitarikItem = {
      id: editingItem?.id || `BT-${Date.now()}`,
      tanggal: tanggalAsal || tglTarik,
      tgl_tarik: tglTarik,
      konsumen: konsumen.trim(),
      item_id: itemId.trim(),
      nama: itemId.trim(),
      nama_lengkap: (namaLengkap || itemId).trim(),
      barcode: barcode.trim() || '-',
      jumlah,
      kondisi,
      masuk_stok: masukStok,
      link_gambar: linkGambar.trim(),
      keluar_id: selectedKeluarId || undefined,
    };
    onSubmit(payload, isEdit);
  };

  return (
    <ModalShell
      title={isEdit ? 'Edit Data Penarikan Alat' : 'Catat Penarikan Alat dari Customer'}
      subtitle="Pilih unit yang sedang aktif di customer untuk ditarik dan kembalikan ke stok gudang"
      onClose={onClose}
      maxWidthClass="max-w-3xl"
    >
      <form onSubmit={handleSave} className="space-y-4 text-xs">
        {!isEdit && !prefillFromKeluar && (
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2">
            <div className="flex items-center justify-between">
              <p className="font-semibold text-slate-700">
                Pilih Unit Aktif di Customer ({activeOutItems.length} unit tersedia untuk ditarik)
              </p>
              {selectedKeluarId && (
                <button
                  type="button"
                  onClick={() => setSelectedKeluarId('')}
                  className="text-[11px] text-rose-600 hover:underline cursor-pointer"
                >
                  Reset Pilihan
                </button>
              )}
            </div>
            <div className="relative">
              <Search
                size={14}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                type="text"
                value={keluarSearch}
                onChange={(e) => setKeluarSearch(e.target.value)}
                placeholder="Cari customer RS, Serial Number, atau alat..."
                className="w-full pl-8 pr-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs focus:outline-none focus:border-teal-500"
              />
            </div>
            <div className="max-h-40 overflow-y-auto divide-y divide-slate-200 bg-white border border-slate-200 rounded-lg">
              {filteredOut.slice(0, 40).map((k) => {
                const picked = selectedKeluarId === k.id;
                return (
                  <button
                    key={k.id}
                    type="button"
                    onClick={() => handlePickKeluar(k)}
                    className={`w-full text-left px-3 py-2 flex items-center justify-between gap-2 hover:bg-slate-50 cursor-pointer ${
                      picked ? 'bg-rose-50/70' : ''
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900 truncate">
                        {k.konsumen} · <span className="font-mono">{k.barcode || '-'}</span>
                      </p>
                      <p className="text-[11px] text-slate-500 truncate">
                        {k.nama_lengkap || k.nama} · Keluar {k.tanggal}
                      </p>
                    </div>
                    <span className="text-[11px] font-medium text-teal-700 shrink-0">
                      {picked ? 'Terpilih' : 'Pilih'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Tanggal Penarikan</label>
            <input
              type="date"
              required
              value={tglTarik}
              onChange={(e) => setTglTarik(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:border-teal-500"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Tanggal Keluar Asal</label>
            <input
              type="text"
              value={tanggalAsal}
              onChange={(e) => setTanggalAsal(e.target.value)}
              placeholder="YYYY-MM-DD"
              className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:border-teal-500"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Customer / RS</label>
            <input
              list="customers-ditarik"
              required
              value={konsumen}
              onChange={(e) => setKonsumen(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:border-teal-500"
            />
            <datalist id="customers-ditarik">
              {state.customers.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Kategori Alat</label>
            <input
              list="master-items-ditarik"
              required
              value={itemId}
              onChange={(e) => setItemId(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:border-teal-500"
            />
            <datalist id="master-items-ditarik">
              {state.daftar_barang.map((b) => (
                <option key={b.id} value={b.nama} />
              ))}
            </datalist>
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Nama Lengkap Alat</label>
            <input
              type="text"
              required
              value={namaLengkap}
              onChange={(e) => setNamaLengkap(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:border-teal-500"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Serial Number</label>
            <input
              type="text"
              value={barcode}
              onChange={(e) => setBarcode(e.target.value)}
              className="w-full px-3 py-2 font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-teal-500"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Jumlah</label>
            <input
              type="number"
              min={1}
              required
              value={jumlah}
              onChange={(e) => setJumlah(Math.max(1, parseInt(e.target.value, 10) || 1))}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg tabular-nums"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-start">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Kondisi Barang Saat Ditarik
            </label>
            <select
              value={kondisi}
              onChange={(e) => {
                const val = e.target.value as KondisiBarang;
                setKondisi(val);
                if (val === 'Rusak') setMasukStok(false);
              }}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-teal-500"
            >
              {KONDISI_OPTIONS.map((k) => (
                <option key={k} value={k}>
                  {k}
                </option>
              ))}
            </select>
          </div>

          <div className="bg-teal-50/70 border border-teal-200 rounded-xl p-3">
            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={masukStok}
                onChange={(e) => setMasukStok(e.target.checked)}
                className="mt-0.5 rounded border-teal-400 text-teal-600 focus:ring-teal-500"
              />
              <div>
                <span className="font-semibold text-teal-900 block">
                  Kembalikan unit ke stok gudang
                </span>
                <span className="text-[11px] text-teal-700">
                  Menambah stok master gudang &amp; membuat unit siap didistribusikan kembali pada Barang Keluar.
                </span>
              </div>
            </label>
          </div>
        </div>

        <ImageCaptureField
          label="Foto / Link Gambar Bukti Penarikan (Opsional)"
          value={linkGambar}
          onChange={setLinkGambar}
          onPreview={onPreviewImage}
          previewTitle="Pratinjau Foto Penarikan"
        />

        <div className="pt-2 flex items-center justify-end gap-2 border-t border-slate-200">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
          >
            Batal
          </button>
          <button
            type="submit"
            className="px-4 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-lg cursor-pointer"
          >
            {isEdit ? 'Simpan Perubahan' : 'Simpan Penarikan'}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

/* ==================== 4. MASTER, STOK, CUSTOMER, PLAN, SYNC MODALS ==================== */

export function MasterItemModal({
  onClose,
  onSubmit,
}: {
  onClose: () => void;
  onSubmit: (item: DaftarBarangItem) => void;
}) {
  const [itemId, setItemId] = useState('');
  const [nama, setNama] = useState('');
  const [harga, setHarga] = useState('');
  const [ket, setKet] = useState('');
  const [stok, setStok] = useState(0);

  return (
    <ModalShell title="Tambah Item Master Barang" onClose={onClose} maxWidthClass="max-w-md">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit({
            id: `DB-${Date.now()}`,
            item_id: itemId.trim() || nama.trim(),
            nama: nama.trim(),
            harga: harga.trim(),
            ket: ket.trim(),
            stok,
          });
        }}
        className="space-y-3 text-xs"
      >
        <div>
          <label className="block font-semibold text-slate-700 mb-1">Kode / Item ID</label>
          <input
            type="text"
            value={itemId}
            onChange={(e) => setItemId(e.target.value)}
            placeholder="Contoh: 124 atau EL-PRO"
            className="w-full px-3 py-2 border border-slate-200 rounded-lg"
          />
        </div>
        <div>
          <label className="block font-semibold text-slate-700 mb-1">Nama Alat / Kategori</label>
          <input
            type="text"
            required
            value={nama}
            onChange={(e) => setNama(e.target.value)}
            className="w-full px-3 py-2 border border-slate-200 rounded-lg"
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Harga / Ket</label>
            <input
              type="text"
              value={harga}
              onChange={(e) => setHarga(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Stok Awal</label>
            <input
              type="number"
              min={0}
              value={stok}
              onChange={(e) => setStok(Math.max(0, parseInt(e.target.value, 10) || 0))}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg tabular-nums"
            />
          </div>
        </div>
        <div>
          <label className="block font-semibold text-slate-700 mb-1">Catatan</label>
          <input
            type="text"
            value={ket}
            onChange={(e) => setKet(e.target.value)}
            className="w-full px-3 py-2 border border-slate-200 rounded-lg"
          />
        </div>
        <div className="pt-2 flex justify-end gap-2 border-t border-slate-200">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-slate-700 bg-slate-100 rounded-lg cursor-pointer"
          >
            Batal
          </button>
          <button
            type="submit"
            className="px-4 py-2 font-semibold text-white bg-teal-600 rounded-lg cursor-pointer"
          >
            Simpan Item
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

export function EditStokModal({
  item,
  onClose,
  onSubmit,
}: {
  item: DaftarBarangItem;
  onClose: () => void;
  onSubmit: (id: string, newStok: number) => void;
}) {
  const [stok, setStok] = useState(item.stok);
  return (
    <ModalShell
      title="Ubah Stok Gudang"
      subtitle={item.nama}
      onClose={onClose}
      maxWidthClass="max-w-sm"
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit(item.id, stok);
        }}
        className="space-y-4 text-xs"
      >
        <div>
          <label className="block font-semibold text-slate-700 mb-1">Jumlah Stok Saat Ini</label>
          <input
            type="number"
            min={0}
            required
            value={stok}
            onChange={(e) => setStok(Math.max(0, parseInt(e.target.value, 10) || 0))}
            className="w-full px-3 py-2 text-base font-bold border border-slate-200 rounded-lg tabular-nums"
          />
        </div>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-slate-700 bg-slate-100 rounded-lg cursor-pointer"
          >
            Batal
          </button>
          <button
            type="submit"
            className="px-4 py-2 font-semibold text-white bg-teal-600 rounded-lg cursor-pointer"
          >
            Update Stok
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

export function CustomerModal({
  onClose,
  onSubmit,
}: {
  onClose: () => void;
  onSubmit: (name: string) => void;
}) {
  const [name, setName] = useState('');
  return (
    <ModalShell title="Tambah Customer / Rumah Sakit" onClose={onClose} maxWidthClass="max-w-md">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) onSubmit(name.trim());
        }}
        className="space-y-4 text-xs"
      >
        <div>
          <label className="block font-semibold text-slate-700 mb-1">
            Nama Rumah Sakit / Klinik / Laboratorium
          </label>
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Contoh: RSUP Dr. Kariadi Semarang"
            className="w-full px-3 py-2 border border-slate-200 rounded-lg"
          />
        </div>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-slate-700 bg-slate-100 rounded-lg cursor-pointer"
          >
            Batal
          </button>
          <button
            type="submit"
            className="px-4 py-2 font-semibold text-white bg-teal-600 rounded-lg cursor-pointer"
          >
            Tambah Customer
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

export function CustomerDetailModal({
  customerName,
  state,
  onClose,
}: {
  customerName: string;
  state: InventoryState;
  onClose: () => void;
}) {
  const outList = state.barang_keluar.filter(
    (k) => (k.konsumen || '').trim().toLowerCase() === customerName.trim().toLowerCase()
  );
  const pulledList = state.barang_ditarik.filter(
    (t) => (t.konsumen || '').trim().toLowerCase() === customerName.trim().toLowerCase()
  );

  return (
    <ModalShell
      title={customerName}
      subtitle={`${outList.length} catatan barang keluar · ${pulledList.length} penarikan`}
      onClose={onClose}
    >
      <div className="space-y-4 text-xs">
        <div>
          <h4 className="font-bold text-slate-800 mb-2">Riwayat Unit Terkirim</h4>
          {outList.length === 0 ? (
            <p className="text-slate-400">Belum ada unit dikirim ke customer ini.</p>
          ) : (
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
              {outList.map((k) => (
                <div key={k.id} className="p-2.5 flex items-center justify-between gap-2">
                  <div>
                    <p className="font-semibold text-slate-900">{k.nama_lengkap || k.nama}</p>
                    <p className="text-[11px] font-mono text-slate-500">
                      SN: {k.barcode || '-'} · {k.tanggal}
                    </p>
                  </div>
                  <span
                    className={`font-medium ${
                      k.sudah_ditarik ? 'text-rose-700' : 'text-emerald-700'
                    }`}
                  >
                    {k.sudah_ditarik ? 'Sudah Ditarik' : 'Aktif'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </ModalShell>
  );
}

export function Plan27Modal({
  editingItem,
  customers,
  onClose,
  onSubmit,
}: {
  editingItem?: Plan27Item | null;
  customers: string[];
  onClose: () => void;
  onSubmit: (item: Plan27Item, isEdit: boolean) => void;
}) {
  const isEdit = Boolean(editingItem);
  const [tanggal, setTanggal] = useState(editingItem?.tanggal || '2027-01-15');
  const [alat, setAlat] = useState(editingItem?.alat || '');
  const [spesifikasi, setSpesifikasi] = useState(editingItem?.spesifikasi || '');
  const [konsumen, setKonsumen] = useState(editingItem?.konsumen || '');
  const [sn, setSn] = useState(editingItem?.sn || '');
  const [jumlah, setJumlah] = useState(editingItem?.jumlah || 1);
  const [noInv, setNoInv] = useState(editingItem?.no_inv || '');
  const [parameter, setParameter] = useState(editingItem?.parameter || '');
  const [aksesoris, setAksesoris] = useState(editingItem?.aksesoris || '');
  const [status, setStatus] = useState<PlanStatus>(editingItem?.status || 'Planned');

  return (
    <ModalShell
      title={isEdit ? 'Edit Rencana Plan 2027' : 'Tambah Rencana Plan 2027'}
      onClose={onClose}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit(
            {
              trx_id: editingItem?.trx_id || `P27-${Date.now()}`,
              tanggal,
              alat: alat.trim(),
              spesifikasi: spesifikasi.trim(),
              konsumen: konsumen.trim(),
              sn: sn.trim(),
              jumlah,
              no_inv: noInv.trim(),
              parameter: parameter.trim(),
              aksesoris: aksesoris.trim(),
              status,
            },
            isEdit
          );
        }}
        className="space-y-3 text-xs"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Target Tanggal</label>
            <input
              type="date"
              required
              value={tanggal}
              onChange={(e) => setTanggal(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Status</label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as PlanStatus)}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
            >
              <option value="Planned">Planned</option>
              <option value="In Progress">In Progress</option>
              <option value="Installed">Installed</option>
            </select>
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Nama Alat</label>
            <input
              type="text"
              required
              value={alat}
              onChange={(e) => setAlat(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Customer / RS</label>
            <input
              list="plan-customers"
              required
              value={konsumen}
              onChange={(e) => setKonsumen(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg"
            />
            <datalist id="plan-customers">
              {customers.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Spesifikasi</label>
            <input
              type="text"
              value={spesifikasi}
              onChange={(e) => setSpesifikasi(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">SN Target</label>
            <input
              type="text"
              value={sn}
              onChange={(e) => setSn(e.target.value)}
              className="w-full px-3 py-2 font-mono border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Qty</label>
            <input
              type="number"
              min={1}
              value={jumlah}
              onChange={(e) => setJumlah(Math.max(1, parseInt(e.target.value, 10) || 1))}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg tabular-nums"
            />
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Parameter</label>
            <input
              type="text"
              value={parameter}
              onChange={(e) => setParameter(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Aksesoris / No Inv</label>
            <input
              type="text"
              value={aksesoris || noInv}
              onChange={(e) => {
                setAksesoris(e.target.value);
                setNoInv(e.target.value);
              }}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg"
            />
          </div>
        </div>
        <div className="pt-2 flex justify-end gap-2 border-t border-slate-200">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-slate-700 bg-slate-100 rounded-lg cursor-pointer"
          >
            Batal
          </button>
          <button
            type="submit"
            className="px-4 py-2 font-semibold text-white bg-indigo-600 rounded-lg cursor-pointer"
          >
            Simpan Plan
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

export function SyncSheetsModal({
  syncUrl,
  isSyncing,
  onSaveUrl,
  onPullNow,
  onClose,
}: {
  syncUrl: string;
  isSyncing: boolean;
  onSaveUrl: (url: string) => void;
  onPullNow: (url: string) => void;
  onClose: () => void;
}) {
  const [url, setUrl] = useState(syncUrl);
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    navigator.clipboard.writeText(APPS_SCRIPT_CODE);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <ModalShell
      title="Sinkronisasi Google Sheets (Apps Script)"
      subtitle="Mendukung pembacaan kolom Link Gambar, Kondisi Barang, dan pengembalian stok otomatis saat penarikan"
      onClose={onClose}
      maxWidthClass="max-w-3xl"
    >
      <div className="space-y-4 text-xs">
        <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
          <label className="block font-semibold text-slate-800">
            URL Web App Google Apps Script
          </label>
          <div className="flex flex-wrap gap-2">
            <input
              type="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://script.google.com/macros/s/....../exec"
              className="flex-1 min-w-[240px] px-3 py-2 font-mono text-[11px] bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-teal-500"
            />
            <button
              type="button"
              onClick={() => onSaveUrl(url)}
              className="px-3.5 py-2 font-semibold text-slate-800 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg cursor-pointer"
            >
              Simpan URL
            </button>
            <button
              type="button"
              disabled={isSyncing}
              onClick={() => onPullNow(url)}
              className="inline-flex items-center gap-1.5 px-4 py-2 font-semibold text-white bg-teal-600 hover:bg-teal-700 disabled:opacity-50 rounded-lg cursor-pointer"
            >
              <RefreshCw size={14} className={isSyncing ? 'animate-spin' : ''} />
              {isSyncing ? 'Menarik Data...' : 'Tarik Data Sekarang'}
            </button>
          </div>
          <p className="text-[11px] text-slate-500 leading-relaxed">
            Link gambar <strong>BARANG KELUAR</strong> (termasuk path foto AppSheet seperti <code className="font-mono">BARANG KELUAR_Images/....jpg</code>) dibaca &amp; ditulis pada <strong>Kolom I</strong>, lalu otomatis dicocokkan ke folder Google Drive oleh <strong>Code.gs</strong>. Daftar kategori barang membaca kolom <strong>NAMA BARANG</strong> pada sheet <strong>DAFTAR BARANG</strong>.
          </p>
        </div>

        <div>
          <div className="flex items-center justify-between mb-1.5">
            <span className="font-semibold text-slate-800">
              Kode Google Apps Script Terbaru (Code.gs)
            </span>
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-teal-700 bg-teal-50 hover:bg-teal-100 rounded-md cursor-pointer"
            >
              {copied ? <Check size={13} /> : <Copy size={13} />}
              {copied ? 'Tersalin!' : 'Salin Code.gs'}
            </button>
          </div>
          <pre className="p-3 bg-slate-900 text-slate-100 rounded-xl font-mono text-[11px] max-h-60 overflow-auto leading-relaxed">
            {APPS_SCRIPT_CODE}
          </pre>
        </div>
      </div>
    </ModalShell>
  );
}

export function ResetConfirmModal({
  onConfirm,
  onClose,
}: {
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <ModalShell
      title="Reset Data ke Bawaan Awal?"
      subtitle="Semua perubahan lokal yang belum disinkronkan ke Google Sheets akan dikembalikan ke data awal."
      onClose={onClose}
      maxWidthClass="max-w-md"
    >
      <div className="flex justify-end gap-2 pt-2">
        <button
          type="button"
          onClick={onClose}
          className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
        >
          Batal
        </button>
        <button
          type="button"
          onClick={onConfirm}
          className="px-4 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-lg cursor-pointer"
        >
          Ya, Reset Data
        </button>
      </div>
    </ModalShell>
  );
}
