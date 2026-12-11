import { useMemo, useState } from 'react';
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Building2,
  ChevronLeft,
  ChevronRight,
  Download,
  Edit3,
  PackagePlus,
  Plus,
  RotateCcw,
  Search,
} from 'lucide-react';
import type {
  BarangDitarikItem,
  BarangKeluarItem,
  BarangMasukItem,
  DaftarBarangItem,
  InventoryState,
  KondisiBarang,
  Plan27Item,
  PlanStatus,
} from '../types/inventory';
import { KONDISI_OPTIONS } from '../types/inventory';
import {
  extractQuarter27,
  extractYear,
  getAllAvailableMasukUnits,
  getKondisiStyle,
  normalizeCategory,
  parseMasukUnits,
  splitSnList,
} from '../utils/inventoryHelpers';
import { ImageThumbnailCell } from './ImagePreview';

const PAGE_SIZE = 25;

function KondisiBadge({ kondisi }: { kondisi?: KondisiBarang }) {
  const s = getKondisiStyle(kondisi);
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-medium whitespace-nowrap ${s.bgClass} ${s.borderClass} ${s.textClass}`}
    >
      {s.label}
    </span>
  );
}

interface PaginationBarProps {
  page: number;
  totalItems: number;
  pageSize?: number;
  onPageChange: (p: number) => void;
}

function PaginationBar({
  page,
  totalItems,
  pageSize = PAGE_SIZE,
  onPageChange,
}: PaginationBarProps) {
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  if (totalItems <= pageSize) {
    return (
      <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 text-xs text-slate-500 tabular-nums">
        Menampilkan {totalItems} data
      </div>
    );
  }
  const start = (page - 1) * pageSize + 1;
  const end = Math.min(totalItems, page * pageSize);

  return (
    <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-4 text-xs text-slate-600">
      <span className="tabular-nums">
        Menampilkan {start}–{end} dari {totalItems} data
      </span>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
        >
          <ChevronLeft size={14} />
          Prev
        </button>
        <span className="px-2 font-medium tabular-nums">
          {page} / {totalPages}
        </span>
        <button
          type="button"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
        >
          Next
          <ChevronRight size={14} />
        </button>
      </div>
    </div>
  );
}

/* ========================= 1. DAFTAR BARANG ========================= */

interface DaftarBarangViewProps {
  state: InventoryState;
  onAddMaster: () => void;
  onEditStok: (item: DaftarBarangItem) => void;
  onQuickMasuk: (item: DaftarBarangItem) => void;
  onExportCsv: () => void;
}

export function DaftarBarangView({
  state,
  onAddMaster,
  onEditStok,
  onQuickMasuk,
  onExportCsv,
}: DaftarBarangViewProps) {
  const [search, setSearch] = useState('');
  const [stokFilter, setStokFilter] = useState<'all' | 'ready' | 'empty'>('all');

  const availUnitsByCategory = useMemo(() => {
    const map = new Map<string, Record<KondisiBarang, number>>();
    getAllAvailableMasukUnits(state.barang_masuk).forEach((u) => {
      const cat = normalizeCategory(u.item_id, u.nama, state.daftar_barang);
      const curr = map.get(cat) || {
        Baru: 0,
        Baik: 0,
        'Perlu Servis': 0,
        Rusak: 0,
      };
      curr[u.kondisi] = (curr[u.kondisi] || 0) + 1;
      map.set(cat, curr);
    });
    return map;
  }, [state.barang_masuk, state.daftar_barang]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.daftar_barang.filter((item) => {
      if (stokFilter === 'ready' && item.stok <= 0) return false;
      if (stokFilter === 'empty' && item.stok > 0) return false;
      if (!q) return true;
      return (
        item.nama.toLowerCase().includes(q) ||
        String(item.item_id).toLowerCase().includes(q) ||
        (item.ket || '').toLowerCase().includes(q)
      );
    });
  }, [state.daftar_barang, search, stokFilter]);

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[260px]">
          <div className="relative flex-1 max-w-sm">
            <Search
              size={15}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama alat, item ID, keterangan..."
              className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-teal-500"
            />
          </div>
          <select
            value={stokFilter}
            onChange={(e) => setStokFilter(e.target.value as 'all' | 'ready' | 'empty')}
            className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-teal-500"
          >
            <option value="all">Semua Stok</option>
            <option value="ready">Tersedia (&gt; 0)</option>
            <option value="empty">Kosong (0)</option>
          </select>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onExportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
          >
            <Download size={14} />
            Export CSV
          </button>
          <button
            type="button"
            onClick={onAddMaster}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-lg cursor-pointer"
          >
            <Plus size={14} />
            Tambah Item Master
          </button>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 uppercase tracking-wider border-b border-slate-200">
              <tr>
                <th className="px-4 py-3 font-semibold">Item ID</th>
                <th className="px-4 py-3 font-semibold">Nama Alat / Kategori</th>
                <th className="px-4 py-3 font-semibold">Harga / Spesifikasi</th>
                <th className="px-4 py-3 font-semibold">Stok Gudang</th>
                <th className="px-4 py-3 font-semibold">Kondisi Unit Siap Keluar</th>
                <th className="px-4 py-3 font-semibold text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((item) => {
                const condSummary = availUnitsByCategory.get(item.nama);
                return (
                  <tr key={item.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono text-slate-500">{item.item_id}</td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-900">{item.nama}</p>
                      {item.ket && (
                        <p className="text-[11px] text-slate-500 mt-0.5">{item.ket}</p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-600">{item.harga || '-'}</td>
                    <td className="px-4 py-3 tabular-nums">
                      <span
                        className={`inline-flex items-center px-2.5 py-1 rounded-md border font-bold text-xs ${
                          item.stok > 0
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                            : 'bg-slate-100 border-slate-200 text-slate-500'
                        }`}
                      >
                        {item.stok} unit
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      {condSummary ? (
                        <div className="flex flex-wrap gap-1.5">
                          {KONDISI_OPTIONS.filter((k) => condSummary[k] > 0).map((k) => {
                            const s = getKondisiStyle(k);
                            return (
                              <span
                                key={k}
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-medium tabular-nums ${s.bgClass} ${s.borderClass} ${s.textClass}`}
                              >
                                {k}: {condSummary[k]}
                              </span>
                            );
                          })}
                        </div>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onEditStok(item)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer"
                        >
                          <Edit3 size={12} />
                          Ubah Stok
                        </button>
                        <button
                          type="button"
                          onClick={() => onQuickMasuk(item)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-teal-700 bg-teal-50 hover:bg-teal-100 rounded-md cursor-pointer"
                        >
                          <ArrowDownToLine size={12} />
                          Masuk
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-slate-400">
                    Tidak ada item master yang cocok dengan pencarian.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

/* ========================= 2. BARANG MASUK ========================= */

interface BarangMasukViewProps {
  state: InventoryState;
  onAddMasuk: () => void;
  onEditMasuk: (item: BarangMasukItem) => void;
  onKirimFromMasuk: (item: BarangMasukItem) => void;
  onPreviewImage: (links: string[], title: string, idx: number) => void;
  onExportCsv: () => void;
}

export function BarangMasukView({
  state,
  onAddMasuk,
  onEditMasuk,
  onKirimFromMasuk,
  onPreviewImage,
  onExportCsv,
}: BarangMasukViewProps) {
  const [search, setSearch] = useState('');
  const [yearFilter, setYearFilter] = useState('all');
  const [availFilter, setAvailFilter] = useState<'all' | 'ready' | 'used'>('all');
  const [kondisiFilter, setKondisiFilter] = useState<'all' | KondisiBarang>('all');
  const [page, setPage] = useState(1);

  const years = useMemo(() => {
    const s = new Set<string>();
    state.barang_masuk.forEach((m) => {
      const y = extractYear(m.tanggal);
      if (y) s.add(y);
    });
    return Array.from(s).sort().reverse();
  }, [state.barang_masuk]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...state.barang_masuk]
      .reverse()
      .filter((m) => {
        if (yearFilter !== 'all' && extractYear(m.tanggal) !== yearFilter) return false;
        const kond = m.kondisi || (m.dari_penarikan ? 'Baik' : 'Baru');
        if (kondisiFilter !== 'all' && kond !== kondisiFilter) return false;

        if (availFilter !== 'all') {
          const units = parseMasukUnits(m);
          const hasAvail = units.some((u) => !u.used);
          if (availFilter === 'ready' && !hasAvail) return false;
          if (availFilter === 'used' && hasAvail) return false;
        }

        if (!q) return true;
        return (
          (m.barcode || '').toLowerCase().includes(q) ||
          (m.nama_lengkap || '').toLowerCase().includes(q) ||
          (m.nama || '').toLowerCase().includes(q) ||
          (m.item_id || '').toLowerCase().includes(q) ||
          (m.suplier || '').toLowerCase().includes(q) ||
          (m.no_inv || '').toLowerCase().includes(q) ||
          (m.stok_untuk || '').toLowerCase().includes(q)
        );
      });
  }, [state.barang_masuk, search, yearFilter, availFilter, kondisiFilter]);

  const paged = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE;
    return filtered.slice(start, start + PAGE_SIZE);
  }, [filtered, page]);

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[260px]">
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search
              size={15}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
            />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Cari SN, nama alat, suplier, invoice..."
              className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-teal-500"
            />
          </div>

          <select
            value={yearFilter}
            onChange={(e) => {
              setYearFilter(e.target.value);
              setPage(1);
            }}
            className="px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-white"
          >
            <option value="all">Semua Tahun</option>
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>

          <select
            value={availFilter}
            onChange={(e) => {
              setAvailFilter(e.target.value as 'all' | 'ready' | 'used');
              setPage(1);
            }}
            className="px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-white"
          >
            <option value="all">Semua Status Unit</option>
            <option value="ready">Tersedia / Siap Keluar</option>
            <option value="used">Sudah Keluar</option>
          </select>

          <select
            value={kondisiFilter}
            onChange={(e) => {
              setKondisiFilter(e.target.value as 'all' | KondisiBarang);
              setPage(1);
            }}
            className="px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-white"
          >
            <option value="all">Semua Kondisi</option>
            {KONDISI_OPTIONS.map((k) => (
              <option key={k} value={k}>
                {k}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onExportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
          >
            <Download size={14} />
            Export CSV
          </button>
          <button
            type="button"
            onClick={onAddMasuk}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-lg cursor-pointer"
          >
            <Plus size={14} />
            Catat Barang Masuk
          </button>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 uppercase tracking-wider border-b border-slate-200">
              <tr>
                <th className="px-4 py-3 font-semibold">Tanggal</th>
                <th className="px-4 py-3 font-semibold">Alat &amp; Stok Untuk</th>
                <th className="px-4 py-3 font-semibold">Serial Number</th>
                <th className="px-4 py-3 font-semibold">Kondisi</th>
                <th className="px-4 py-3 font-semibold">Gambar</th>
                <th className="px-4 py-3 font-semibold">Suplier / Asal</th>
                <th className="px-4 py-3 font-semibold">Invoice</th>
                <th className="px-4 py-3 font-semibold">Sisa Stok</th>
                <th className="px-4 py-3 font-semibold text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {paged.map((m) => {
                const units = parseMasukUnits(m);
                const availCount = units.filter((u) => !u.used).length;
                return (
                  <tr key={m.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 whitespace-nowrap text-slate-600 tabular-nums">
                      <p>{m.tanggal || '-'}</p>
                      <p className="text-[10px] font-mono text-slate-400">{m.id}</p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-900">
                        {m.nama_lengkap || m.nama || m.item_id}
                      </p>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        {m.nama || m.item_id}
                        {m.stok_untuk ? ` · ${m.stok_untuk}` : ''}
                      </p>
                      {m.dari_penarikan && (
                        <span className="inline-block mt-1 text-[10px] font-semibold text-teal-700 bg-teal-50 border border-teal-200 px-1.5 py-0.5 rounded">
                          Stok Retur Penarikan
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1 max-w-[230px]">
                        {units.map((u) => (
                          <span
                            key={u.uid}
                            title={u.used ? 'Sudah didistribusikan keluar' : 'Siap keluar'}
                            className={`font-mono text-[11px] px-1.5 py-0.5 rounded border ${
                              u.used
                                ? 'line-through bg-slate-100 text-slate-400 border-slate-200'
                                : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            }`}
                          >
                            {u.sn}
                          </span>
                        ))}
                      </div>
                      <p className="text-[10px] text-slate-500 mt-1 tabular-nums">
                        {availCount}/{units.length} unit siap keluar
                      </p>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <KondisiBadge kondisi={m.kondisi || (m.dari_penarikan ? 'Baik' : 'Baru')} />
                    </td>
                    <td className="px-4 py-3">
                      <ImageThumbnailCell
                        rawLinks={m.link_gambar}
                        title={`${m.nama_lengkap || m.nama} (${m.barcode || m.id})`}
                        onPreview={onPreviewImage}
                      />
                    </td>
                    <td className="px-4 py-3 text-slate-700">
                      <p>{m.suplier || '-'}</p>
                      {m.penerima && m.penerima !== '-' && (
                        <p className="text-[11px] text-slate-400">PIC: {m.penerima}</p>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-600">{m.no_inv || '-'}</td>
                    <td className="px-4 py-3 whitespace-nowrap tabular-nums">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-md border font-bold text-xs ${
                          availCount > 0
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                            : 'bg-slate-100 border-slate-200 text-slate-500'
                        }`}
                      >
                        {availCount} / {units.length}
                      </span>
                      <p className="text-[10px] text-slate-500 mt-0.5">
                        {availCount > 0
                          ? `Sisa ${availCount} dari ${m.jumlah}`
                          : `Habis (0 dari ${m.jumlah})`}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onEditMasuk(m)}
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer"
                        >
                          <Edit3 size={12} />
                          Edit
                        </button>
                        {availCount > 0 && (
                          <button
                            type="button"
                            onClick={() => onKirimFromMasuk(m)}
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-md cursor-pointer"
                          >
                            <ArrowUpFromLine size={12} />
                            Keluar
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {paged.length === 0 && (
                <tr>
                  <td colSpan={9} className="px-4 py-10 text-center text-slate-400">
                    Tidak ada catatan barang masuk yang sesuai filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <PaginationBar
          page={page}
          totalItems={filtered.length}
          onPageChange={setPage}
        />
      </div>
    </div>
  );
}

/* ========================= 3. BARANG KELUAR ========================= */

interface BarangKeluarViewProps {
  state: InventoryState;
  onAddKeluar: () => void;
  onEditKeluar: (item: BarangKeluarItem) => void;
  onPullFromKeluar: (item: BarangKeluarItem) => void;
  onPreviewImage: (links: string[], title: string, idx: number) => void;
  onExportCsv: () => void;
}

export function BarangKeluarView({
  state,
  onAddKeluar,
  onEditKeluar,
  onPullFromKeluar,
  onPreviewImage,
  onExportCsv,
}: BarangKeluarViewProps) {
  const [search, setSearch] = useState('');
  const [yearFilter, setYearFilter] = useState('all');
  const [catFilter, setCatFilter] = useState('all');
  const [kondisiFilter, setKondisiFilter] = useState<'all' | KondisiBarang>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'pulled'>('all');
  const [viewMode, setViewMode] = useState<'table' | 'by_customer' | 'by_item'>('table');
  const [page, setPage] = useState(1);

  const years = useMemo(() => {
    const s = new Set<string>();
    state.barang_keluar.forEach((k) => {
      const y = extractYear(k.tanggal);
      if (y) s.add(y);
    });
    return Array.from(s).sort().reverse();
  }, [state.barang_keluar]);

  const categories = useMemo(() => {
    const s = new Set<string>();
    state.barang_keluar.forEach((k) => {
      s.add(normalizeCategory(k.item_id, k.nama, state.daftar_barang));
    });
    return Array.from(s).sort();
  }, [state.barang_keluar, state.daftar_barang]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...state.barang_keluar]
      .reverse()
      .filter((k) => {
        if (yearFilter !== 'all' && extractYear(k.tanggal) !== yearFilter) return false;
        const cat = normalizeCategory(k.item_id, k.nama, state.daftar_barang);
        if (catFilter !== 'all' && cat !== catFilter) return false;
        const kond = k.kondisi || 'Baik';
        if (kondisiFilter !== 'all' && kond !== kondisiFilter) return false;
        if (statusFilter === 'active' && k.sudah_ditarik) return false;
        if (statusFilter === 'pulled' && !k.sudah_ditarik) return false;

        if (!q) return true;
        return (
          (k.barcode || '').toLowerCase().includes(q) ||
          (k.konsumen || '').toLowerCase().includes(q) ||
          (k.nama_lengkap || '').toLowerCase().includes(q) ||
          (k.nama || '').toLowerCase().includes(q) ||
          (k.no_inv || '').toLowerCase().includes(q) ||
          cat.toLowerCase().includes(q)
        );
      });
  }, [
    state.barang_keluar,
    state.daftar_barang,
    search,
    yearFilter,
    catFilter,
    kondisiFilter,
    statusFilter,
  ]);

  const paged = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE;
    return filtered.slice(start, start + PAGE_SIZE);
  }, [filtered, page]);

  const groupedByCustomer = useMemo(() => {
    const map = new Map<string, BarangKeluarItem[]>();
    filtered.forEach((k) => {
      const cust = (k.konsumen || 'Tanpa Customer').trim();
      const arr = map.get(cust) || [];
      arr.push(k);
      map.set(cust, arr);
    });
    return Array.from(map.entries()).sort((a, b) => b[1].length - a[1].length);
  }, [filtered]);

  const groupedByItem = useMemo(() => {
    const map = new Map<string, BarangKeluarItem[]>();
    filtered.forEach((k) => {
      const cat = normalizeCategory(k.item_id, k.nama, state.daftar_barang);
      const arr = map.get(cat) || [];
      arr.push(k);
      map.set(cat, arr);
    });
    return Array.from(map.entries()).sort((a, b) => b[1].length - a[1].length);
  }, [filtered, state.daftar_barang]);

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[260px]">
            <div className="relative flex-1 min-w-[200px] max-w-xs">
              <Search
                size={15}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Cari SN, customer RS, alat, invoice..."
                className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-teal-500"
              />
            </div>

            <select
              value={yearFilter}
              onChange={(e) => {
                setYearFilter(e.target.value);
                setPage(1);
              }}
              className="px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-white"
            >
              <option value="all">Semua Tahun</option>
              {years.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>

            <select
              value={catFilter}
              onChange={(e) => {
                setCatFilter(e.target.value);
                setPage(1);
              }}
              className="px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-white max-w-[180px]"
            >
              <option value="all">Semua Kategori</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            <select
              value={kondisiFilter}
              onChange={(e) => {
                setKondisiFilter(e.target.value as 'all' | KondisiBarang);
                setPage(1);
              }}
              className="px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-white"
            >
              <option value="all">Semua Kondisi</option>
              {KONDISI_OPTIONS.map((k) => (
                <option key={k} value={k}>
                  {k}
                </option>
              ))}
            </select>

            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as 'all' | 'active' | 'pulled');
                setPage(1);
              }}
              className="px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-white"
            >
              <option value="all">Semua Status</option>
              <option value="active">Aktif di Customer</option>
              <option value="pulled">Sudah Ditarik</option>
            </select>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onExportCsv}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
            >
              <Download size={14} />
              Export CSV
            </button>
            <button
              type="button"
              onClick={onAddKeluar}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-lg cursor-pointer"
            >
              <Plus size={14} />
              Catat Barang Keluar
            </button>
          </div>
        </div>

        <div className="flex items-center justify-between pt-2 border-t border-slate-100">
          <div className="inline-flex rounded-lg border border-slate-200 p-0.5 bg-slate-50">
            {[
              { key: 'table', label: 'Tabel Detail' },
              { key: 'by_customer', label: 'Kelompok per Customer RS' },
              { key: 'by_item', label: 'Kelompok per Alat' },
            ].map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setViewMode(tab.key as 'table' | 'by_customer' | 'by_item')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  viewMode === tab.key
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
          <span className="text-xs text-slate-500 tabular-nums">
            {filtered.length} catatan cocok
          </span>
        </div>
      </div>

      {viewMode === 'table' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 uppercase tracking-wider border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3 font-semibold">Tanggal</th>
                  <th className="px-4 py-3 font-semibold">Customer / RS</th>
                  <th className="px-4 py-3 font-semibold">Alat &amp; Kategori</th>
                  <th className="px-4 py-3 font-semibold">Serial Number</th>
                  <th className="px-4 py-3 font-semibold">Kondisi</th>
                  <th className="px-4 py-3 font-semibold">Status Unit</th>
                  <th className="px-4 py-3 font-semibold">Gambar</th>
                  <th className="px-4 py-3 font-semibold">Invoice</th>
                  <th className="px-4 py-3 font-semibold">Qty</th>
                  <th className="px-4 py-3 font-semibold text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {paged.map((k) => {
                  const cat = normalizeCategory(k.item_id, k.nama, state.daftar_barang);
                  return (
                    <tr
                      key={k.id}
                      className={
                        k.sudah_ditarik ? 'bg-rose-50/30 hover:bg-rose-50/50' : 'hover:bg-slate-50/70'
                      }
                    >
                      <td className="px-4 py-3 whitespace-nowrap text-slate-600 tabular-nums">
                        <p>{k.tanggal || '-'}</p>
                        <p className="text-[10px] font-mono text-slate-400">{k.id}</p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900">{k.konsumen || '-'}</p>
                        {k.alamat && k.alamat !== '-' && (
                          <p className="text-[11px] text-slate-500 truncate max-w-[200px]">
                            {k.alamat}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-900">
                          {k.nama_lengkap || k.nama || cat}
                        </p>
                        <p className="text-[11px] text-slate-500">{cat}</p>
                      </td>
                      <td className="px-4 py-3">
                        {(() => {
                          const sns = splitSnList(k.barcode);
                          if (sns.length > 1) {
                            return (
                              <div className="flex flex-wrap gap-1 max-w-[230px]">
                                {sns.map((sn, i) => (
                                  <span
                                    key={`${k.id}-sn-${i}`}
                                    className="font-mono text-[11px] px-1.5 py-0.5 rounded border bg-slate-50 text-slate-800 border-slate-200"
                                  >
                                    {sn}
                                  </span>
                                ))}
                              </div>
                            );
                          }
                          return (
                            <span className="font-mono text-slate-800 whitespace-nowrap">
                              {k.barcode || '-'}
                            </span>
                          );
                        })()}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <KondisiBadge kondisi={k.kondisi || 'Baik'} />
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        {k.sudah_ditarik ? (
                          <div>
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md border border-rose-200 bg-rose-50 text-rose-700 text-[11px] font-medium">
                              Sudah Ditarik
                            </span>
                            {k.tgl_tarik_terakhir && (
                              <p className="text-[10px] text-slate-500 mt-0.5 tabular-nums">
                                {k.tgl_tarik_terakhir}
                              </p>
                            )}
                          </div>
                        ) : (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md border border-emerald-200 bg-emerald-50 text-emerald-700 text-[11px] font-medium">
                            Aktif di RS
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <ImageThumbnailCell
                          rawLinks={k.link_gambar}
                          title={`${k.konsumen || 'Keluar'} - ${k.barcode || k.nama_lengkap}`}
                          onPreview={onPreviewImage}
                        />
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-600">{k.no_inv || '-'}</td>
                      <td className="px-4 py-3 font-semibold text-slate-800 tabular-nums">
                        {k.jumlah}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onEditKeluar(k)}
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer"
                          >
                            <Edit3 size={12} />
                            Edit
                          </button>
                          {!k.sudah_ditarik && (
                            <button
                              type="button"
                              onClick={() => onPullFromKeluar(k)}
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-md cursor-pointer"
                            >
                              <RotateCcw size={12} />
                              Tarik Alat
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {paged.length === 0 && (
                  <tr>
                    <td colSpan={10} className="px-4 py-10 text-center text-slate-400">
                      Tidak ada catatan barang keluar yang sesuai filter.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <PaginationBar page={page} totalItems={filtered.length} onPageChange={setPage} />
        </div>
      )}

      {viewMode === 'by_customer' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {groupedByCustomer.map(([cust, items]) => (
            <div
              key={cust}
              className="bg-white border border-slate-200 rounded-xl p-4 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
                <h4 className="text-xs font-bold text-slate-900">{cust}</h4>
                <span className="text-xs font-semibold text-teal-700 tabular-nums">
                  {items.reduce((s, i) => s + (Number(i.jumlah) || 1), 0)} unit
                </span>
              </div>
              <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                {items.map((i) => (
                  <div
                    key={i.id}
                    className="flex items-center justify-between gap-2 text-xs py-1 border-b border-slate-50 last:border-0"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-slate-800 truncate">
                        {i.nama_lengkap || i.nama}
                      </p>
                      <p className="text-[11px] text-slate-500 font-mono">
                        {i.barcode || '-'} · {i.tanggal}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <KondisiBadge kondisi={i.kondisi || 'Baik'} />
                      {i.sudah_ditarik && (
                        <span className="text-[10px] font-semibold text-rose-700">
                          Ditarik
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {viewMode === 'by_item' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {groupedByItem.map(([cat, items]) => (
            <div
              key={cat}
              className="bg-white border border-slate-200 rounded-xl p-4 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
                <h4 className="text-xs font-bold text-slate-900">{cat}</h4>
                <span className="text-xs font-semibold text-amber-700 tabular-nums">
                  {items.reduce((s, i) => s + (Number(i.jumlah) || 1), 0)} unit keluar
                </span>
              </div>
              <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                {items.map((i) => (
                  <div
                    key={i.id}
                    className="flex items-center justify-between gap-2 text-xs py-1 border-b border-slate-50 last:border-0"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-slate-800 truncate">{i.konsumen}</p>
                      <p className="text-[11px] text-slate-500 font-mono">
                        {i.barcode || '-'} · {i.tanggal}
                      </p>
                    </div>
                    <KondisiBadge kondisi={i.kondisi || 'Baik'} />
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ========================= 4. BARANG DITARIK ========================= */

interface BarangDitarikViewProps {
  state: InventoryState;
  onAddDitarik: () => void;
  onEditDitarik: (item: BarangDitarikItem) => void;
  onReturnToStock: (item: BarangDitarikItem) => void;
  onPreviewImage: (links: string[], title: string, idx: number) => void;
  onExportCsv: () => void;
}

export function BarangDitarikView({
  state,
  onAddDitarik,
  onEditDitarik,
  onReturnToStock,
  onPreviewImage,
  onExportCsv,
}: BarangDitarikViewProps) {
  const [search, setSearch] = useState('');
  const [kondisiFilter, setKondisiFilter] = useState<'all' | KondisiBarang>('all');
  const [stokStatusFilter, setStokStatusFilter] = useState<'all' | 'in_stock' | 'not_stock'>('all');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...state.barang_ditarik]
      .reverse()
      .filter((t) => {
        const kond = t.kondisi || 'Baik';
        if (kondisiFilter !== 'all' && kond !== kondisiFilter) return false;
        if (stokStatusFilter === 'in_stock' && !t.masuk_stok) return false;
        if (stokStatusFilter === 'not_stock' && t.masuk_stok) return false;
        if (!q) return true;
        return (
          (t.barcode || '').toLowerCase().includes(q) ||
          (t.konsumen || '').toLowerCase().includes(q) ||
          (t.nama_lengkap || '').toLowerCase().includes(q) ||
          (t.nama || '').toLowerCase().includes(q)
        );
      });
  }, [state.barang_ditarik, search, kondisiFilter, stokStatusFilter]);

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[260px]">
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search
              size={15}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari SN, customer, nama alat..."
              className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-teal-500"
            />
          </div>

          <select
            value={kondisiFilter}
            onChange={(e) => setKondisiFilter(e.target.value as 'all' | KondisiBarang)}
            className="px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-white"
          >
            <option value="all">Semua Kondisi</option>
            {KONDISI_OPTIONS.map((k) => (
              <option key={k} value={k}>
                {k}
              </option>
            ))}
          </select>

          <select
            value={stokStatusFilter}
            onChange={(e) =>
              setStokStatusFilter(e.target.value as 'all' | 'in_stock' | 'not_stock')
            }
            className="px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-white"
          >
            <option value="all">Semua Status Stok</option>
            <option value="in_stock">Masuk Stok Lagi</option>
            <option value="not_stock">Belum Masuk Stok</option>
          </select>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onExportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
          >
            <Download size={14} />
            Export CSV
          </button>
          <button
            type="button"
            onClick={onAddDitarik}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-lg cursor-pointer"
          >
            <RotateCcw size={14} />
            Catat Penarikan Alat
          </button>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 uppercase tracking-wider border-b border-slate-200">
              <tr>
                <th className="px-4 py-3 font-semibold">Tgl Keluar Asal</th>
                <th className="px-4 py-3 font-semibold">Tgl Penarikan</th>
                <th className="px-4 py-3 font-semibold">Customer / RS</th>
                <th className="px-4 py-3 font-semibold">Alat &amp; Kategori</th>
                <th className="px-4 py-3 font-semibold">Serial Number</th>
                <th className="px-4 py-3 font-semibold">Kondisi</th>
                <th className="px-4 py-3 font-semibold">Status Stok Gudang</th>
                <th className="px-4 py-3 font-semibold">Gambar</th>
                <th className="px-4 py-3 font-semibold">Qty</th>
                <th className="px-4 py-3 font-semibold text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((t) => {
                const cat = normalizeCategory(t.item_id, t.nama, state.daftar_barang);
                return (
                  <tr key={t.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 whitespace-nowrap text-slate-500 tabular-nums">
                      {t.tanggal || '-'}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap font-medium text-slate-800 tabular-nums">
                      {t.tgl_tarik || '-'}
                    </td>
                    <td className="px-4 py-3 font-semibold text-slate-900">
                      {t.konsumen || '-'}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900">
                        {t.nama_lengkap || t.nama || cat}
                      </p>
                      <p className="text-[11px] text-slate-500">{cat}</p>
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-800 whitespace-nowrap">
                      {t.barcode || '-'}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <KondisiBadge kondisi={t.kondisi || 'Baik'} />
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {t.masuk_stok ? (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md border border-teal-200 bg-teal-50 text-teal-800 text-[11px] font-medium">
                          Sudah Masuk Stok
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md border border-slate-200 bg-slate-100 text-slate-600 text-[11px] font-medium">
                          Belum Masuk Stok
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <ImageThumbnailCell
                        rawLinks={t.link_gambar}
                        title={`Penarikan - ${t.barcode || t.nama_lengkap}`}
                        onPreview={onPreviewImage}
                      />
                    </td>
                    <td className="px-4 py-3 font-semibold text-slate-800 tabular-nums">
                      {t.jumlah}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {!t.masuk_stok && (
                          <button
                            type="button"
                            onClick={() => onReturnToStock(t)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-teal-700 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-md cursor-pointer"
                          >
                            <PackagePlus size={12} />
                            Masukkan ke Stok
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onEditDitarik(t)}
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer"
                        >
                          <Edit3 size={12} />
                          Edit
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={10} className="px-4 py-10 text-center text-slate-400">
                    Belum ada data barang ditarik yang sesuai filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

/* ========================= 5. PLAN 2027 ========================= */

interface Plan27ViewProps {
  state: InventoryState;
  onAddPlan: () => void;
  onEditPlan: (item: Plan27Item) => void;
  onUpdatePlanStatus: (trxId: string, status: PlanStatus) => void;
}

export function Plan27View({
  state,
  onAddPlan,
  onEditPlan,
  onUpdatePlanStatus,
}: Plan27ViewProps) {
  const [search, setSearch] = useState('');
  const [quarterFilter, setQuarterFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | PlanStatus>('all');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.plan_27.filter((p) => {
      if (quarterFilter !== 'all' && extractQuarter27(p.tanggal) !== quarterFilter) {
        return false;
      }
      if (statusFilter !== 'all' && (p.status || 'Planned') !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        (p.alat || '').toLowerCase().includes(q) ||
        (p.konsumen || '').toLowerCase().includes(q) ||
        (p.sn || '').toLowerCase().includes(q) ||
        (p.spesifikasi || '').toLowerCase().includes(q) ||
        (p.parameter || '').toLowerCase().includes(q)
      );
    });
  }, [state.plan_27, search, quarterFilter, statusFilter]);

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[260px]">
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search
              size={15}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari alat, RS, SN, parameter..."
              className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-teal-500"
            />
          </div>

          <select
            value={quarterFilter}
            onChange={(e) => setQuarterFilter(e.target.value)}
            className="px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-white"
          >
            <option value="all">Semua Kuartal</option>
            <option value="Q1 2027">Q1 2027</option>
            <option value="Q2 2027">Q2 2027</option>
            <option value="Q3 2027">Q3 2027</option>
            <option value="Q4 2027">Q4 2027</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | PlanStatus)}
            className="px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-white"
          >
            <option value="all">Semua Status</option>
            <option value="Planned">Planned</option>
            <option value="In Progress">In Progress</option>
            <option value="Installed">Installed</option>
          </select>
        </div>

        <button
          type="button"
          onClick={onAddPlan}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg cursor-pointer"
        >
          <Plus size={14} />
          Tambah Plan 2027
        </button>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 uppercase tracking-wider border-b border-slate-200">
              <tr>
                <th className="px-4 py-3 font-semibold">Target Tanggal</th>
                <th className="px-4 py-3 font-semibold">Alat &amp; Spesifikasi</th>
                <th className="px-4 py-3 font-semibold">Customer / RS</th>
                <th className="px-4 py-3 font-semibold">SN / Qty</th>
                <th className="px-4 py-3 font-semibold">Parameter &amp; Aksesoris</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((p) => {
                const st = p.status || 'Planned';
                return (
                  <tr key={p.trx_id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 whitespace-nowrap tabular-nums">
                      <p className="font-medium text-slate-800">{p.tanggal || '-'}</p>
                      <p className="text-[11px] text-indigo-600 font-medium">
                        {extractQuarter27(p.tanggal)}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-900">{p.alat || '-'}</p>
                      {p.spesifikasi && (
                        <p className="text-[11px] text-slate-500">{p.spesifikasi}</p>
                      )}
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-800">
                      {p.konsumen || '-'}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-mono text-slate-700">{p.sn || '-'}</p>
                      <p className="text-[11px] text-slate-500 tabular-nums">
                        {p.jumlah} unit · Inv {p.no_inv || '-'}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-slate-600 max-w-[240px]">
                      {p.parameter && <p className="truncate">{p.parameter}</p>}
                      {p.aksesoris && (
                        <p className="text-[11px] text-slate-400 truncate">
                          Aks: {p.aksesoris}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <select
                        value={st}
                        onChange={(e) =>
                          onUpdatePlanStatus(p.trx_id, e.target.value as PlanStatus)
                        }
                        className={`px-2 py-1 text-[11px] font-semibold rounded-md border cursor-pointer ${
                          st === 'Installed'
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                            : st === 'In Progress'
                            ? 'bg-amber-50 border-amber-200 text-amber-700'
                            : 'bg-indigo-50 border-indigo-200 text-indigo-700'
                        }`}
                      >
                        <option value="Planned">Planned</option>
                        <option value="In Progress">In Progress</option>
                        <option value="Installed">Installed</option>
                      </select>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onEditPlan(p)}
                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer"
                      >
                        <Edit3 size={12} />
                        Edit
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

/* ========================= 6. CUSTOMERS ========================= */

interface CustomersViewProps {
  state: InventoryState;
  onAddCustomer: () => void;
  onSelectCustomer: (customerName: string) => void;
}

export function CustomersView({
  state,
  onAddCustomer,
  onSelectCustomer,
}: CustomersViewProps) {
  const [search, setSearch] = useState('');

  const customerStats = useMemo(() => {
    const keluarCount = new Map<string, number>();
    const activeCount = new Map<string, number>();
    const tarikCount = new Map<string, number>();

    state.barang_keluar.forEach((k) => {
      const c = (k.konsumen || '').trim();
      if (!c) return;
      const qty = Number(k.jumlah) || 1;
      keluarCount.set(c, (keluarCount.get(c) || 0) + qty);
      if (!k.sudah_ditarik) {
        activeCount.set(c, (activeCount.get(c) || 0) + qty);
      }
    });

    state.barang_ditarik.forEach((t) => {
      const c = (t.konsumen || '').trim();
      if (!c) return;
      tarikCount.set(c, (tarikCount.get(c) || 0) + (Number(t.jumlah) || 1));
    });

    const q = search.trim().toLowerCase();
    return state.customers
      .filter((c) => !q || c.toLowerCase().includes(q))
      .map((name) => ({
        name,
        totalOut: keluarCount.get(name) || 0,
        activeOut: activeCount.get(name) || 0,
        pulled: tarikCount.get(name) || 0,
      }))
      .sort((a, b) => b.totalOut - a.totalOut);
  }, [state.customers, state.barang_keluar, state.barang_ditarik, search]);

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search
            size={15}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
          />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari Rumah Sakit, Klinik, Lab..."
            className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-teal-500"
          />
        </div>
        <button
          type="button"
          onClick={onAddCustomer}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-lg cursor-pointer"
        >
          <Plus size={14} />
          Tambah Customer
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {customerStats.map((c) => (
          <button
            key={c.name}
            type="button"
            onClick={() => onSelectCustomer(c.name)}
            className="text-left bg-white border border-slate-200 hover:border-teal-400 rounded-xl p-4 transition-colors cursor-pointer"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-sky-50 border border-sky-200 text-sky-700 flex items-center justify-center shrink-0">
                  <Building2 size={15} />
                </div>
                <p className="text-xs font-bold text-slate-900 truncate">{c.name}</p>
              </div>
            </div>
            <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-600 tabular-nums">
              <span>Aktif: <strong className="text-emerald-700">{c.activeOut}</strong></span>
              <span>Total Kirim: <strong>{c.totalOut}</strong></span>
              <span>Ditarik: <strong className="text-rose-700">{c.pulled}</strong></span>
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}

/* ========================= 7. LACAK SN ========================= */

interface LacakSnViewProps {
  state: InventoryState;
  initialQuery?: string;
  onPreviewImage: (links: string[], title: string, idx: number) => void;
}

export function LacakSnView({
  state,
  initialQuery = '',
  onPreviewImage,
}: LacakSnViewProps) {
  const [query, setQuery] = useState(initialQuery);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q.length < 2) return null;

    const masuk = state.barang_masuk.filter(
      (m) =>
        (m.barcode || '').toLowerCase().includes(q) ||
        (m.nama_lengkap || '').toLowerCase().includes(q) ||
        (m.no_inv || '').toLowerCase().includes(q)
    );
    const keluar = state.barang_keluar.filter(
      (k) =>
        (k.barcode || '').toLowerCase().includes(q) ||
        (k.konsumen || '').toLowerCase().includes(q) ||
        (k.nama_lengkap || '').toLowerCase().includes(q) ||
        (k.no_inv || '').toLowerCase().includes(q)
    );
    const ditarik = state.barang_ditarik.filter(
      (t) =>
        (t.barcode || '').toLowerCase().includes(q) ||
        (t.konsumen || '').toLowerCase().includes(q) ||
        (t.nama_lengkap || '').toLowerCase().includes(q)
    );
    const plan = state.plan_27.filter(
      (p) =>
        (p.sn || '').toLowerCase().includes(q) ||
        (p.konsumen || '').toLowerCase().includes(q) ||
        (p.alat || '').toLowerCase().includes(q)
    );

    return { masuk, keluar, ditarik, plan };
  }, [query, state]);

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <h3 className="text-sm font-semibold text-slate-900 mb-1">
          Lacak Jejak Serial Number (SN / Barcode)
        </h3>
        <p className="text-xs text-slate-500 mb-3">
          Masukkan minimal 2 karakter Serial Number, No. Invoice, atau nama customer untuk melacak histori masuk, keluar, penarikan, kondisi, dan foto unit.
        </p>
        <div className="relative max-w-lg">
          <Search
            size={16}
            className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
          />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Contoh: 33537, R2211119, RSUD..."
            className="w-full pl-10 pr-4 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-teal-500 font-mono"
          />
        </div>
      </div>

      {results && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-700">
              Histori Barang Masuk ({results.masuk.length})
            </h4>
            {results.masuk.length === 0 ? (
              <p className="text-xs text-slate-400">Tidak ditemukan di Barang Masuk.</p>
            ) : (
              results.masuk.map((m) => (
                <div
                  key={m.id}
                  className="p-3 rounded-lg border border-slate-200 bg-slate-50/70 flex items-start justify-between gap-3 text-xs"
                >
                  <div className="space-y-1 min-w-0">
                    <p className="font-semibold text-slate-900">
                      {m.nama_lengkap || m.nama}
                    </p>
                    <p className="font-mono text-slate-700 break-all">
                      SN: {m.barcode || '-'}
                    </p>
                    <p className="text-slate-500">
                      {m.tanggal} · Suplier: {m.suplier || '-'} · Inv: {m.no_inv || '-'}
                    </p>
                    <div className="pt-1 flex items-center gap-2">
                      <KondisiBadge kondisi={m.kondisi || 'Baru'} />
                      {m.dari_penarikan && (
                        <span className="text-[11px] font-medium text-teal-700">
                          Retur ke Stok
                        </span>
                      )}
                    </div>
                  </div>
                  <ImageThumbnailCell
                    rawLinks={m.link_gambar}
                    title={`Masuk - ${m.barcode}`}
                    onPreview={onPreviewImage}
                  />
                </div>
              ))
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-amber-700">
              Histori Barang Keluar ({results.keluar.length})
            </h4>
            {results.keluar.length === 0 ? (
              <p className="text-xs text-slate-400">Tidak ditemukan di Barang Keluar.</p>
            ) : (
              results.keluar.map((k) => (
                <div
                  key={k.id}
                  className="p-3 rounded-lg border border-slate-200 bg-slate-50/70 flex items-start justify-between gap-3 text-xs"
                >
                  <div className="space-y-1 min-w-0">
                    <p className="font-semibold text-slate-900">{k.konsumen}</p>
                    <p className="text-slate-700">{k.nama_lengkap || k.nama}</p>
                    <p className="font-mono text-slate-700">SN: {k.barcode || '-'}</p>
                    <p className="text-slate-500">
                      {k.tanggal} · Inv: {k.no_inv || '-'}
                    </p>
                    <div className="pt-1 flex items-center gap-2">
                      <KondisiBadge kondisi={k.kondisi || 'Baik'} />
                      <span
                        className={`text-[11px] font-semibold ${
                          k.sudah_ditarik ? 'text-rose-700' : 'text-emerald-700'
                        }`}
                      >
                        {k.sudah_ditarik
                          ? `Sudah Ditarik (${k.tgl_tarik_terakhir || '-'})`
                          : 'Aktif di Customer'}
                      </span>
                    </div>
                  </div>
                  <ImageThumbnailCell
                    rawLinks={k.link_gambar}
                    title={`Keluar - ${k.barcode}`}
                    onPreview={onPreviewImage}
                  />
                </div>
              ))
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-rose-700">
              Histori Penarikan Alat ({results.ditarik.length})
            </h4>
            {results.ditarik.length === 0 ? (
              <p className="text-xs text-slate-400">Tidak ditemukan di Barang Ditarik.</p>
            ) : (
              results.ditarik.map((t) => (
                <div
                  key={t.id}
                  className="p-3 rounded-lg border border-slate-200 bg-slate-50/70 flex items-start justify-between gap-3 text-xs"
                >
                  <div className="space-y-1 min-w-0">
                    <p className="font-semibold text-slate-900">{t.konsumen}</p>
                    <p className="text-slate-700">{t.nama_lengkap || t.nama}</p>
                    <p className="font-mono text-slate-700">SN: {t.barcode || '-'}</p>
                    <p className="text-slate-500">Tgl Tarik: {t.tgl_tarik || '-'}</p>
                    <div className="pt-1 flex items-center gap-2">
                      <KondisiBadge kondisi={t.kondisi || 'Baik'} />
                      <span className="text-[11px] font-medium text-teal-700">
                        {t.masuk_stok ? 'Masuk Stok Lagi' : 'Belum Masuk Stok'}
                      </span>
                    </div>
                  </div>
                  <ImageThumbnailCell
                    rawLinks={t.link_gambar}
                    title={`Ditarik - ${t.barcode}`}
                    onPreview={onPreviewImage}
                  />
                </div>
              ))
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-indigo-700">
              Rencana Plan 2027 ({results.plan.length})
            </h4>
            {results.plan.length === 0 ? (
              <p className="text-xs text-slate-400">Tidak ditemukan di Plan 2027.</p>
            ) : (
              results.plan.map((p) => (
                <div
                  key={p.trx_id}
                  className="p-3 rounded-lg border border-slate-200 bg-slate-50/70 space-y-1 text-xs"
                >
                  <p className="font-semibold text-slate-900">{p.konsumen}</p>
                  <p className="text-slate-700">{p.alat}</p>
                  <p className="font-mono text-slate-600">SN: {p.sn || '-'}</p>
                  <p className="text-slate-500">
                    {p.tanggal} · Status: {p.status || 'Planned'}
                  </p>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/* ========================= 8. RIWAYAT ========================= */

export function RiwayatView({ state }: { state: InventoryState }) {
  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      <div className="px-5 py-3.5 border-b border-slate-200">
        <h3 className="text-sm font-semibold text-slate-900">
          Log Aktivitas Sesi &amp; Transaksi
        </h3>
        <p className="text-xs text-slate-500">
          Riwayat perubahan stok, input barang, dan penarikan unit terbaru
        </p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 text-slate-500 uppercase tracking-wider border-b border-slate-200">
            <tr>
              <th className="px-4 py-3 font-semibold">Waktu</th>
              <th className="px-4 py-3 font-semibold">Jenis</th>
              <th className="px-4 py-3 font-semibold">Alat / Item</th>
              <th className="px-4 py-3 font-semibold">SN / Barcode</th>
              <th className="px-4 py-3 font-semibold">Kondisi</th>
              <th className="px-4 py-3 font-semibold">Keterangan</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {state.riwayat.map((r, idx) => (
              <tr key={`${r.waktu}-${idx}`} className="hover:bg-slate-50/70">
                <td className="px-4 py-3 whitespace-nowrap text-slate-500 tabular-nums">
                  {r.waktu}
                </td>
                <td className="px-4 py-3 font-semibold text-slate-800 whitespace-nowrap">
                  {r.jenis}
                </td>
                <td className="px-4 py-3 font-medium text-slate-900">{r.nama}</td>
                <td className="px-4 py-3 font-mono text-slate-700">{r.sn || '-'}</td>
                <td className="px-4 py-3 whitespace-nowrap">
                  {r.kondisi ? <KondisiBadge kondisi={r.kondisi} /> : <span className="text-slate-400">—</span>}
                </td>
                <td className="px-4 py-3 text-slate-600">{r.ket}</td>
              </tr>
            ))}
            {state.riwayat.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-slate-400">
                  Belum ada aktivitas tercatat pada sesi ini.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
