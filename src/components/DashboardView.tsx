import { useEffect, useMemo, useRef } from 'react';
import Chart from 'chart.js/auto';
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Building2,
  CalendarRange,
  PackageCheck,
  RotateCcw,
} from 'lucide-react';
import type { InventoryState, KondisiBarang, TabKey } from '../types/inventory';
import { KONDISI_OPTIONS } from '../types/inventory';
import {
  extractQuarter27,
  extractYear,
  getAllAvailableMasukUnits,
  getKondisiStyle,
  normalizeCategory,
} from '../utils/inventoryHelpers';

interface DashboardViewProps {
  state: InventoryState;
  onNavigate: (tab: TabKey) => void;
}

export function DashboardView({ state, onNavigate }: DashboardViewProps) {
  const chartYearlyRef = useRef<HTMLCanvasElement | null>(null);
  const chartTopItemsRef = useRef<HTMLCanvasElement | null>(null);
  const chartTopCustomersRef = useRef<HTMLCanvasElement | null>(null);
  const chartPlan27Ref = useRef<HTMLCanvasElement | null>(null);

  const metrics = useMemo(() => {
    const totalStok = state.daftar_barang.reduce(
      (sum, item) => sum + (Number(item.stok) || 0),
      0
    );
    const totalMasuk = state.barang_masuk.reduce(
      (sum, item) => sum + (Number(item.jumlah) || 1),
      0
    );
    const availUnits = getAllAvailableMasukUnits(state.barang_masuk);
    const totalKeluar = state.barang_keluar.reduce(
      (sum, item) => sum + (Number(item.jumlah) || 1),
      0
    );
    const ditarikDariKeluar = state.barang_keluar
      .filter((k) => k.sudah_ditarik)
      .reduce((sum, item) => sum + (Number(item.jumlah) || 1), 0);
    const aktifKeluar = Math.max(0, totalKeluar - ditarikDariKeluar);

    const totalDitarik = state.barang_ditarik.reduce(
      (sum, item) => sum + (Number(item.jumlah) || 1),
      0
    );
    const kembaliStok = state.barang_ditarik
      .filter((t) => t.masuk_stok)
      .reduce((sum, item) => sum + (Number(item.jumlah) || 1), 0);

    const totalPlan27 = state.plan_27.reduce(
      (sum, item) => sum + (Number(item.jumlah) || 1),
      0
    );

    const kondisiMasuk: Record<KondisiBarang, number> = {
      Baru: 0,
      Baik: 0,
      'Perlu Servis': 0,
      Rusak: 0,
    };
    availUnits.forEach((u) => {
      kondisiMasuk[u.kondisi] = (kondisiMasuk[u.kondisi] || 0) + 1;
    });

    const kondisiKeluar: Record<KondisiBarang, number> = {
      Baru: 0,
      Baik: 0,
      'Perlu Servis': 0,
      Rusak: 0,
    };
    state.barang_keluar.forEach((k) => {
      const cond = k.kondisi || 'Baik';
      kondisiKeluar[cond] = (kondisiKeluar[cond] || 0) + (Number(k.jumlah) || 1);
    });

    const kondisiDitarik: Record<KondisiBarang, number> = {
      Baru: 0,
      Baik: 0,
      'Perlu Servis': 0,
      Rusak: 0,
    };
    state.barang_ditarik.forEach((t) => {
      const cond = t.kondisi || 'Baik';
      kondisiDitarik[cond] = (kondisiDitarik[cond] || 0) + (Number(t.jumlah) || 1);
    });

    const latestKeluar = [...state.barang_keluar]
      .slice(-6)
      .reverse();

    return {
      totalStok,
      totalMasuk,
      siapKeluarCount: availUnits.length,
      totalKeluar,
      aktifKeluar,
      ditarikDariKeluar,
      totalDitarik,
      kembaliStok,
      totalPlan27,
      kondisiMasuk,
      kondisiKeluar,
      kondisiDitarik,
      latestKeluar,
    };
  }, [state]);

  useEffect(() => {
    Chart.defaults.font.family = "'Plus Jakarta Sans', sans-serif";
    Chart.defaults.color = '#64748B';

    const charts: Chart[] = [];

    // 1. Yearly Masuk vs Keluar
    if (chartYearlyRef.current) {
      const yearMap = new Map<string, { masuk: number; keluar: number }>();
      state.barang_masuk.forEach((m) => {
        const y = extractYear(m.tanggal);
        if (!y) return;
        const curr = yearMap.get(y) || { masuk: 0, keluar: 0 };
        curr.masuk += Number(m.jumlah) || 1;
        yearMap.set(y, curr);
      });
      state.barang_keluar.forEach((k) => {
        const y = extractYear(k.tanggal);
        if (!y) return;
        const curr = yearMap.get(y) || { masuk: 0, keluar: 0 };
        curr.keluar += Number(k.jumlah) || 1;
        yearMap.set(y, curr);
      });
      const years = Array.from(yearMap.keys()).sort();

      charts.push(
        new Chart(chartYearlyRef.current, {
          type: 'bar',
          data: {
            labels: years,
            datasets: [
              {
                label: 'Barang Masuk',
                data: years.map((y) => yearMap.get(y)?.masuk || 0),
                backgroundColor: '#0D9488',
                borderRadius: 6,
                barPercentage: 0.7,
              },
              {
                label: 'Barang Keluar',
                data: years.map((y) => yearMap.get(y)?.keluar || 0),
                backgroundColor: '#D97706',
                borderRadius: 6,
                barPercentage: 0.7,
              },
            ],
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
              legend: { position: 'top', align: 'end' },
            },
            scales: {
              y: { beginAtZero: true, grid: { color: '#F1F5F9' } },
              x: { grid: { display: false } },
            },
          },
        })
      );
    }

    // 2. Top 10 Item Keluar
    if (chartTopItemsRef.current) {
      const itemCounts = new Map<string, number>();
      state.barang_keluar.forEach((k) => {
        const cat = normalizeCategory(k.item_id, k.nama, state.daftar_barang);
        itemCounts.set(cat, (itemCounts.get(cat) || 0) + (Number(k.jumlah) || 1));
      });
      const top10 = Array.from(itemCounts.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 10);

      charts.push(
        new Chart(chartTopItemsRef.current, {
          type: 'bar',
          data: {
            labels: top10.map(([name]) =>
              name.length > 26 ? `${name.slice(0, 24)}…` : name
            ),
            datasets: [
              {
                label: 'Total Unit Keluar',
                data: top10.map(([, count]) => count),
                backgroundColor: '#0F172A',
                borderRadius: 5,
                barThickness: 16,
              },
            ],
          },
          options: {
            indexAxis: 'y',
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { display: false } },
            scales: {
              x: { beginAtZero: true, grid: { color: '#F1F5F9' } },
              y: { grid: { display: false } },
            },
          },
        })
      );
    }

    // 3. Top 10 Customers
    if (chartTopCustomersRef.current) {
      const custCounts = new Map<string, number>();
      state.barang_keluar.forEach((k) => {
        const cust = (k.konsumen || '').trim();
        if (!cust || cust === '-') return;
        custCounts.set(cust, (custCounts.get(cust) || 0) + (Number(k.jumlah) || 1));
      });
      const topCust = Array.from(custCounts.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 10);

      charts.push(
        new Chart(chartTopCustomersRef.current, {
          type: 'bar',
          data: {
            labels: topCust.map(([name]) =>
              name.length > 28 ? `${name.slice(0, 26)}…` : name
            ),
            datasets: [
              {
                label: 'Unit Terpasang',
                data: topCust.map(([, count]) => count),
                backgroundColor: '#0284C7',
                borderRadius: 5,
                barThickness: 16,
              },
            ],
          },
          options: {
            indexAxis: 'y',
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { display: false } },
            scales: {
              x: { beginAtZero: true, grid: { color: '#F1F5F9' } },
              y: { grid: { display: false } },
            },
          },
        })
      );
    }

    // 4. Plan 2027 per Quarter
    if (chartPlan27Ref.current) {
      const qCounts = new Map<string, number>([
        ['Q1 2027', 0],
        ['Q2 2027', 0],
        ['Q3 2027', 0],
        ['Q4 2027', 0],
        ['Lainnya', 0],
      ]);
      state.plan_27.forEach((p) => {
        const q = extractQuarter27(p.tanggal);
        qCounts.set(q, (qCounts.get(q) || 0) + (Number(p.jumlah) || 1));
      });
      const qLabels = Array.from(qCounts.keys()).filter(
        (k) => k !== 'Lainnya' || (qCounts.get(k) || 0) > 0
      );

      charts.push(
        new Chart(chartPlan27Ref.current, {
          type: 'bar',
          data: {
            labels: qLabels,
            datasets: [
              {
                label: 'Rencana Unit 2027',
                data: qLabels.map((q) => qCounts.get(q) || 0),
                backgroundColor: ['#4F46E5', '#6366F1', '#818CF8', '#0D9488', '#94A3B8'],
                borderRadius: 6,
                barPercentage: 0.55,
              },
            ],
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { display: false } },
            scales: {
              y: { beginAtZero: true, grid: { color: '#F1F5F9' } },
              x: { grid: { display: false } },
            },
          },
        })
      );
    }

    return () => {
      charts.forEach((c) => c.destroy());
    };
  }, [state]);

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
        <button
          type="button"
          onClick={() => onNavigate('daftar_barang')}
          className="text-left bg-white border border-slate-200 hover:border-teal-400 rounded-xl p-4 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-slate-500 mb-2">
            <span className="text-xs font-medium">Stok Gudang</span>
            <PackageCheck size={16} className="text-teal-600" />
          </div>
          <p className="text-2xl font-bold text-slate-900 tabular-nums">
            {metrics.totalStok.toLocaleString('id-ID')}
          </p>
          <p className="text-[11px] text-slate-500 mt-1 tabular-nums">
            {state.daftar_barang.length} item master
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('barang_masuk')}
          className="text-left bg-white border border-slate-200 hover:border-teal-400 rounded-xl p-4 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-slate-500 mb-2">
            <span className="text-xs font-medium">Barang Masuk</span>
            <ArrowDownToLine size={16} className="text-emerald-600" />
          </div>
          <p className="text-2xl font-bold text-slate-900 tabular-nums">
            {metrics.totalMasuk.toLocaleString('id-ID')}
          </p>
          <p className="text-[11px] text-emerald-700 font-medium mt-1 tabular-nums">
            {metrics.siapKeluarCount} unit siap keluar
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('barang_keluar')}
          className="text-left bg-white border border-slate-200 hover:border-teal-400 rounded-xl p-4 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-slate-500 mb-2">
            <span className="text-xs font-medium">Barang Keluar</span>
            <ArrowUpFromLine size={16} className="text-amber-600" />
          </div>
          <p className="text-2xl font-bold text-slate-900 tabular-nums">
            {metrics.totalKeluar.toLocaleString('id-ID')}
          </p>
          <p className="text-[11px] text-slate-500 mt-1 tabular-nums">
            {metrics.aktifKeluar} aktif · {metrics.ditarikDariKeluar} ditarik
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('barang_ditarik')}
          className="text-left bg-white border border-slate-200 hover:border-teal-400 rounded-xl p-4 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-slate-500 mb-2">
            <span className="text-xs font-medium">Barang Ditarik</span>
            <RotateCcw size={16} className="text-rose-600" />
          </div>
          <p className="text-2xl font-bold text-slate-900 tabular-nums">
            {metrics.totalDitarik.toLocaleString('id-ID')}
          </p>
          <p className="text-[11px] text-teal-700 font-medium mt-1 tabular-nums">
            {metrics.kembaliStok} masuk stok lagi
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('customers')}
          className="text-left bg-white border border-slate-200 hover:border-teal-400 rounded-xl p-4 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-slate-500 mb-2">
            <span className="text-xs font-medium">Customer RS</span>
            <Building2 size={16} className="text-sky-600" />
          </div>
          <p className="text-2xl font-bold text-slate-900 tabular-nums">
            {state.customers.length.toLocaleString('id-ID')}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">Rumah Sakit & Lab</p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('plan_27')}
          className="text-left bg-white border border-slate-200 hover:border-teal-400 rounded-xl p-4 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-slate-500 mb-2">
            <span className="text-xs font-medium">Plan 2027</span>
            <CalendarRange size={16} className="text-indigo-600" />
          </div>
          <p className="text-2xl font-bold text-slate-900 tabular-nums">
            {metrics.totalPlan27.toLocaleString('id-ID')}
          </p>
          <p className="text-[11px] text-slate-500 mt-1 tabular-nums">
            {state.plan_27.length} agenda instalasi
          </p>
        </button>
      </div>

      {/* Condition Breakdown Panel */}
      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Rekap Kondisi Barang
            </h3>
            <p className="text-xs text-slate-500">
              Sebaran kondisi unit siap di gudang, unit keluar, dan unit hasil penarikan
            </p>
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="border border-slate-200 rounded-lg p-3.5 bg-slate-50/60">
            <p className="text-xs font-semibold text-slate-700 mb-2.5">
              Unit Siap Keluar (Masuk Gudang)
            </p>
            <div className="grid grid-cols-2 gap-2">
              {KONDISI_OPTIONS.map((k) => {
                const style = getKondisiStyle(k);
                return (
                  <div
                    key={`masuk-${k}`}
                    className={`flex items-center justify-between px-2.5 py-1.5 rounded-md border ${style.bgClass} ${style.borderClass}`}
                  >
                    <span className={`text-xs font-medium ${style.textClass}`}>{k}</span>
                    <span className={`text-xs font-bold tabular-nums ${style.textClass}`}>
                      {metrics.kondisiMasuk[k]}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="border border-slate-200 rounded-lg p-3.5 bg-slate-50/60">
            <p className="text-xs font-semibold text-slate-700 mb-2.5">
              Riwayat Barang Keluar
            </p>
            <div className="grid grid-cols-2 gap-2">
              {KONDISI_OPTIONS.map((k) => {
                const style = getKondisiStyle(k);
                return (
                  <div
                    key={`keluar-${k}`}
                    className={`flex items-center justify-between px-2.5 py-1.5 rounded-md border ${style.bgClass} ${style.borderClass}`}
                  >
                    <span className={`text-xs font-medium ${style.textClass}`}>{k}</span>
                    <span className={`text-xs font-bold tabular-nums ${style.textClass}`}>
                      {metrics.kondisiKeluar[k]}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="border border-slate-200 rounded-lg p-3.5 bg-slate-50/60">
            <p className="text-xs font-semibold text-slate-700 mb-2.5">
              Unit Barang Ditarik
            </p>
            <div className="grid grid-cols-2 gap-2">
              {KONDISI_OPTIONS.map((k) => {
                const style = getKondisiStyle(k);
                return (
                  <div
                    key={`ditarik-${k}`}
                    className={`flex items-center justify-between px-2.5 py-1.5 rounded-md border ${style.bgClass} ${style.borderClass}`}
                  >
                    <span className={`text-xs font-medium ${style.textClass}`}>{k}</span>
                    <span className={`text-xs font-bold tabular-nums ${style.textClass}`}>
                      {metrics.kondisiDitarik[k]}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <h3 className="text-sm font-semibold text-slate-900 mb-1">
            Tren Masuk vs Keluar per Tahun
          </h3>
          <p className="text-xs text-slate-500 mb-4">
            Perbandingan total unit masuk gudang dan distribusi keluar setiap tahun
          </p>
          <div className="h-64">
            <canvas ref={chartYearlyRef} />
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <h3 className="text-sm font-semibold text-slate-900 mb-1">
            Top 10 Kategori Alat Terdistribusi
          </h3>
          <p className="text-xs text-slate-500 mb-4">
            Kategori perangkat dengan volume pengiriman tertinggi
          </p>
          <div className="h-64">
            <canvas ref={chartTopItemsRef} />
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <h3 className="text-sm font-semibold text-slate-900 mb-1">
            Top 10 Customer / Rumah Sakit
          </h3>
          <p className="text-xs text-slate-500 mb-4">
            Instansi penerima unit terbanyak sepanjang histori distribusi
          </p>
          <div className="h-64">
            <canvas ref={chartTopCustomersRef} />
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <h3 className="text-sm font-semibold text-slate-900 mb-1">
            Jadwal Distribusi Plan 2027 per Kuartal
          </h3>
          <p className="text-xs text-slate-500 mb-4">
            Estimasi kebutuhan unit alat pada rencana instalasi tahun 2027
          </p>
          <div className="h-64">
            <canvas ref={chartPlan27Ref} />
          </div>
        </div>
      </div>

      {/* Recent Activity Summary */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Transaksi Barang Keluar Terbaru
            </h3>
            <p className="text-xs text-slate-500">
              6 catatan pengiriman terakhir ke Rumah Sakit / Lab
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('barang_keluar')}
            className="text-xs font-semibold text-teal-700 hover:text-teal-800 cursor-pointer"
          >
            Lihat Semua &rarr;
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 uppercase tracking-wider border-b border-slate-200">
              <tr>
                <th className="px-4 py-2.5 font-semibold">Tanggal</th>
                <th className="px-4 py-2.5 font-semibold">Customer / RS</th>
                <th className="px-4 py-2.5 font-semibold">Alat</th>
                <th className="px-4 py-2.5 font-semibold">Serial Number</th>
                <th className="px-4 py-2.5 font-semibold">Kondisi</th>
                <th className="px-4 py-2.5 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {metrics.latestKeluar.map((k) => {
                const kStyle = getKondisiStyle(k.kondisi);
                return (
                  <tr key={k.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-2.5 text-slate-600 whitespace-nowrap tabular-nums">
                      {k.tanggal || '-'}
                    </td>
                    <td className="px-4 py-2.5 font-medium text-slate-800">
                      {k.konsumen || '-'}
                    </td>
                    <td className="px-4 py-2.5 text-slate-700">
                      {k.nama_lengkap || k.nama || k.item_id}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-slate-700">
                      {k.barcode || '-'}
                    </td>
                    <td className="px-4 py-2.5 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-medium ${kStyle.bgClass} ${kStyle.borderClass} ${kStyle.textClass}`}
                      >
                        {kStyle.label}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 whitespace-nowrap">
                      {k.sudah_ditarik ? (
                        <span className="text-rose-700 font-medium">Sudah Ditarik</span>
                      ) : (
                        <span className="text-emerald-700 font-medium">Aktif di RS</span>
                      )}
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
