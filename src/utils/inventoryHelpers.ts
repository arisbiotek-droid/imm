import type {
  BarangDitarikItem,
  BarangKeluarItem,
  BarangMasukItem,
  DaftarBarangItem,
  InventoryState,
  KondisiBarang,
} from '../types/inventory';
import {
  isRealSn,
  normalizeSn,
  parseMasukUnits,
  splitSnList,
} from './snMatching';

export {
  applyBatchKeluarToMasuk,
  applyKeluarSnDeduction,
  buildKeluarItemsFromManualRows,
  buildKeluarItemsFromPicker,
  findMatchingMasukUnitsBySn,
  getAllAvailableMasukUnits,
  isRealSn,
  normalizeSn,
  parseMasukUnits,
  reconcileKeluarEditOnMasuk,
  splitSnList,
} from './snMatching';
export type {
  KeluarSharedFields,
  ManualKeluarRowDraft,
  SnMatchResult,
} from './snMatching';

const MONTH_MAP: Record<string, string> = {
  jan: '01',
  feb: '02',
  mar: '03',
  apr: '04',
  mei: '05',
  may: '05',
  jun: '06',
  jul: '07',
  agu: '08',
  aug: '08',
  sep: '09',
  okt: '10',
  oct: '10',
  nov: '11',
  des: '12',
  dec: '12',
};

const ITEM_ID_ALIASES: Record<string, string> = {
  '1': 'Analyzer I',
  '1.0': 'Analyzer I',
  '2': 'Analyzer I-2P',
  '2.0': 'Analyzer I-2P',
  '4': 'Scanner',
  '4.0': 'Scanner',
  '9': 'EUROBlot Master',
  '9.0': 'EUROBlot Master',
  '10': 'EUROBlot One',
  '10.0': 'EUROBlot One',
  '18': 'Microscope EuroStar III Plus',
  '18.0': 'Microscope EuroStar III Plus',
  '21': 'Monitor',
  '21.0': 'Monitor',
  '22': 'Printer',
  '22.0': 'Printer',
  '30': 'ELISA Reader',
  '30.0': 'ELISA Reader',
  '35': 'Shaker',
  '35.0': 'Shaker',
  '40': 'UPS',
  '40.0': 'UPS',
  '45': 'Komputer',
  '45.0': 'Komputer',
  '55': 'EPA',
  '55.0': 'EPA',
  '56': 'IF Sprinter',
  '56.0': 'IF Sprinter',
  '58': 'Microplate Incubator',
  '58.0': 'Microplate Incubator',
  '59': 'Washer',
  '59.0': 'Washer',
  '89': 'Mouse',
  '89.0': 'Mouse',
  '99': 'ELM II',
  '99.0': 'ELM II',
  '118': 'Camera Mikroskop',
  '118.0': 'Camera Mikroskop',
  '119': 'Camera Adapter P95-C 1/2" 0.5x',
  '119.0': 'Camera Adapter P95-C 1/2" 0.5x',
  '123': 'Laptop',
  '123.0': 'Laptop',
  '222': 'Kabel ATEN',
  '222.0': 'Kabel ATEN',
  '223': 'Keyboard',
  '223.0': 'Keyboard',
  '234': 'Wireless USB Adapter TL-WN 727N TP-LINK',
  '234.0': 'Wireless USB Adapter TL-WN 727N TP-LINK',
  '401': 'Meja Informa',
  '401.0': 'Meja Informa',
  '28235': 'EPML',
  '1344': 'SERVER',
  shaker: 'Shaker',
  elm: 'ELM II',
  'monitor dell': 'Monitor',
  'camera adapter': 'Camera Adapter P95-C 1/2" 0.5x',
  meja: 'Meja Informa',
  'microplate incubator mb100-2a': 'Microplate Incubator',
};

export function normalizeCategory(
  rawItemId?: string,
  rawNama?: string,
  masterList?: DaftarBarangItem[]
): string {
  const candidates = [rawItemId, rawNama]
    .map((s) => (s || '').trim())
    .filter(Boolean);

  for (const cand of candidates) {
    const lower = cand.toLowerCase();
    if (ITEM_ID_ALIASES[lower]) return ITEM_ID_ALIASES[lower];
    if (masterList) {
      const exact = masterList.find(
        (m) =>
          m.nama.toLowerCase() === lower ||
          String(m.item_id).toLowerCase() === lower
      );
      if (exact) return exact.nama;
    }
  }

  return candidates[0] || 'Lain-lain';
}

export function extractYear(dateStr?: string): string {
  if (!dateStr) return '';
  const s = String(dateStr).trim();
  const isoMatch = s.match(/^(\d{4})-\d{2}-\d{2}/);
  if (isoMatch) return isoMatch[1];
  const slashMatch = s.match(/^\d{1,2}\/\d{1,2}\/(\d{2,4})/);
  if (slashMatch) {
    return slashMatch[1].length === 2 ? `20${slashMatch[1]}` : slashMatch[1];
  }
  const dashMatch = s.match(/^\d{1,2}-[A-Za-z]{3}-(\d{2,4})/);
  if (dashMatch) {
    const y = dashMatch[1];
    return y.length === 2 ? `20${y}` : y;
  }
  const dmyMatch = s.match(/^\d{1,2}-\d{1,2}-(\d{4})/);
  if (dmyMatch) return dmyMatch[1];
  return '';
}

export function toComparableDate(dateStr?: string): string {
  if (!dateStr) return '';
  const s = String(dateStr).trim();
  const isoMatch = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
  const dmyText = s.match(/^(\d{1,2})-([A-Za-z]{3})-(\d{2,4})/);
  if (dmyText) {
    const m = MONTH_MAP[dmyText[2].toLowerCase()] || '01';
    const y = dmyText[3].length === 2 ? `20${dmyText[3]}` : dmyText[3];
    const d = dmyText[1].padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  return '';
}

export function extractQuarter27(dateStr?: string): string {
  if (!dateStr) return 'Lainnya';
  const s = String(dateStr).trim();
  let month: number | null = null;
  const iso = s.match(/^\d{4}-(\d{2})-\d{2}/);
  if (iso) month = parseInt(iso[1], 10);
  const dmy = s.match(/^\d{1,2}-([A-Za-z]{3})-\d{2,4}/);
  if (!month && dmy) {
    const m = MONTH_MAP[dmy[1].toLowerCase()];
    if (m) month = parseInt(m, 10);
  }
  if (!month) return 'Lainnya';
  if (month <= 3) return 'Q1 2027';
  if (month <= 6) return 'Q2 2027';
  if (month <= 9) return 'Q3 2027';
  return 'Q4 2027';
}

export function isAppSheetImagePath(val: string): boolean {
  const s = (val || '').trim();
  if (!s || /^(https?:\/\/|data:image\/|\/)/i.test(s)) return false;
  return /_Images\//i.test(s) || /\.(jpe?g|png|gif|webp|bmp|heic)(\?.*)?$/i.test(s);
}

export function isValidImageEntry(val: string): boolean {
  const s = (val || '').trim();
  if (!s || s === '-' || s.toLowerCase() === 'null' || s.toLowerCase() === 'none') return false;
  if (/^(https?:\/\/|data:image\/|\/)/i.test(s)) return true;
  return isAppSheetImagePath(s);
}

export function parseImageLinks(raw?: string): string[] {
  if (!raw) return [];
  const text = String(raw).trim();
  if (!text) return [];

  const results: string[] = [];
  // Split by newline first so base64 data URLs on separate lines stay intact
  const lines = text.split(/\r?\n+/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    if (/^data:image\//i.test(line)) {
      // If multiple URLs were accidentally concatenated on one line after base64, split only before http(s):// or data:image/
      const parts = line.split(/,\s*(?=(?:https?:\/\/|data:image\/|\/))/i);
      for (const p of parts) {
        const clean = p.trim();
        if (isValidImageEntry(clean)) results.push(clean);
      }
    } else {
      const parts = line.split(',');
      for (const p of parts) {
        const clean = p.trim();
        if (isValidImageEntry(clean)) results.push(clean);
      }
    }
  }
  return results;
}

export function extractGoogleDriveId(url: string): string | null {
  if (!url || /^data:/i.test(url) || isAppSheetImagePath(url)) return null;
  const fileMatch = url.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/i);
  if (fileMatch) return fileMatch[1];
  const openMatch = url.match(/drive\.google\.com\/(?:open|uc|thumbnail)\?[^#]*\bid=([a-zA-Z0-9_-]+)/i);
  if (openMatch) return openMatch[1];
  const docsMatch = url.match(/\/d\/([a-zA-Z0-9_-]{15,})/i);
  if (docsMatch && url.includes('google.com')) return docsMatch[1];
  return null;
}

export function resolveDisplayImageUrl(url: string): string {
  if (/^data:image\//i.test(url) || isAppSheetImagePath(url)) return url;
  const driveId = extractGoogleDriveId(url);
  if (driveId) {
    return `https://drive.google.com/thumbnail?id=${driveId}&sz=w1000`;
  }
  return url;
}

export function getImageFallbackCandidates(url: string): string[] {
  if (/^data:image\//i.test(url)) return [url];
  if (isAppSheetImagePath(url)) return [];
  const driveId = extractGoogleDriveId(url);
  if (driveId) {
    return [
      `https://drive.google.com/thumbnail?id=${driveId}&sz=w1000`,
      `https://lh3.googleusercontent.com/d/${driveId}=w1000`,
      `https://drive.google.com/uc?export=view&id=${driveId}`,
    ];
  }
  return [url];
}

export function normalizeKondisi(raw?: string, fallback: KondisiBarang = 'Baik'): KondisiBarang {
  const v = (raw || '').trim().toLowerCase();
  if (!v) return fallback;
  if (v.includes('baru') || v === 'new') return 'Baru';
  if (v.includes('servis') || v.includes('kalibrasi') || v.includes('perbaikan')) return 'Perlu Servis';
  if (v.includes('rusak') || v.includes('broken') || v.includes('afkir')) return 'Rusak';
  if (v.includes('baik') || v.includes('bagus') || v.includes('layak') || v === 'good') return 'Baik';
  return fallback;
}

export function getKondisiStyle(kondisi?: KondisiBarang): {
  label: KondisiBarang;
  textClass: string;
  bgClass: string;
  borderClass: string;
} {
  const k = kondisi || 'Baik';
  switch (k) {
    case 'Baru':
      return {
        label: 'Baru',
        textClass: 'text-indigo-700',
        bgClass: 'bg-indigo-50',
        borderClass: 'border-indigo-200',
      };
    case 'Baik':
      return {
        label: 'Baik',
        textClass: 'text-emerald-700',
        bgClass: 'bg-emerald-50',
        borderClass: 'border-emerald-200',
      };
    case 'Perlu Servis':
      return {
        label: 'Perlu Servis',
        textClass: 'text-amber-700',
        bgClass: 'bg-amber-50',
        borderClass: 'border-amber-200',
      };
    case 'Rusak':
      return {
        label: 'Rusak',
        textClass: 'text-rose-700',
        bgClass: 'bg-rose-50',
        borderClass: 'border-rose-200',
      };
  }
}

/**
 * Reconciles historical Barang Masuk, Barang Keluar, and Barang Ditarik so:
 * 1. Serial numbers in Barang Keluar that were pulled back in Barang Ditarik are tagged `sudah_ditarik`.
 * 2. Serial numbers in Barang Masuk that went out (and were NOT subsequently pulled back) are marked in `keluar_sns`.
 * 3. Missing `kondisi` fields are initialized cleanly without overwriting user edits.
 */
export function reconcileInventoryState(
  raw: Omit<InventoryState, 'riwayat'> & { riwayat?: InventoryState['riwayat'] }
): InventoryState {
  const daftar_barang: DaftarBarangItem[] = (raw.daftar_barang || []).map((b) => ({
    ...b,
    stok: Number(b.stok) || 0,
  }));

  // Build map of pulled-back records by normalized SN & keluar_id
  const ditarikByKeluarId = new Map<string, BarangDitarikItem>();
  const ditarikBySn = new Map<string, BarangDitarikItem[]>();

  const barang_ditarik: BarangDitarikItem[] = (raw.barang_ditarik || []).map((t) => {
    const normalizedItem: BarangDitarikItem = {
      ...t,
      jumlah: Number(t.jumlah) || 1,
      kondisi: normalizeKondisi(t.kondisi, 'Baik'),
      masuk_stok: t.masuk_stok !== undefined ? Boolean(t.masuk_stok) : false,
      link_gambar: t.link_gambar || '',
    };
    if (normalizedItem.keluar_id) {
      ditarikByKeluarId.set(normalizedItem.keluar_id, normalizedItem);
    }
    const snNorm = normalizeSn(normalizedItem.barcode);
    if (isRealSn(snNorm)) {
      const arr = ditarikBySn.get(snNorm) || [];
      arr.push(normalizedItem);
      ditarikBySn.set(snNorm, arr);
    }
    return normalizedItem;
  });

  // Tag Barang Keluar items that were already pulled back
  const activeKeluarSnDates = new Map<string, string[]>();
  const barang_keluar: BarangKeluarItem[] = (raw.barang_keluar || []).map((k) => {
    const kSns = splitSnList(k.barcode);
    const snNorms = kSns.map((s) => normalizeSn(s)).filter((s) => isRealSn(s));
    const keluarDate = toComparableDate(k.tanggal);
    let pulled = k.sudah_ditarik || false;
    let pullDate = k.tgl_tarik_terakhir || '';

    if (!pulled && ditarikByKeluarId.has(k.id)) {
      pulled = true;
      pullDate = ditarikByKeluarId.get(k.id)?.tgl_tarik || '';
    } else if (!pulled && snNorms.length > 0) {
      for (const snNorm of snNorms) {
        if (!ditarikBySn.has(snNorm)) continue;
        const pulls = ditarikBySn.get(snNorm) || [];
        const matchingPull = pulls.find((p) => {
          const pd = toComparableDate(p.tgl_tarik);
          // If pull has same customer or pull date >= keluar date
          const sameCust =
            p.konsumen &&
            k.konsumen &&
            p.konsumen.trim().toLowerCase() === k.konsumen.trim().toLowerCase();
          if (pd && keluarDate) return pd >= keluarDate;
          return sameCust;
        });
        if (matchingPull) {
          pulled = true;
          pullDate = matchingPull.tgl_tarik || matchingPull.tanggal || '';
          break;
        }
      }
    }

    if (!pulled && snNorms.length > 0) {
      snNorms.forEach((snNorm) => {
        const dates = activeKeluarSnDates.get(snNorm) || [];
        dates.push(keluarDate || '9999-99-99');
        activeKeluarSnDates.set(snNorm, dates);
      });
    }

    return {
      ...k,
      jumlah: Number(k.jumlah) || 1,
      kondisi: normalizeKondisi(k.kondisi, 'Baik'),
      link_gambar: k.link_gambar || '',
      sudah_ditarik: pulled,
      tgl_tarik_terakhir: pullDate,
    };
  });

  // Mark Barang Masuk units that currently went out and haven't been returned (1-to-1 per SN)
  const barang_masuk: BarangMasukItem[] = (raw.barang_masuk || []).map((m) => {
    const existingUsed = Array.isArray(m.keluar_sns) ? [...m.keluar_sns] : [];
    const existingNormSet = new Set(existingUsed.map((s) => normalizeSn(s)));
    const masukDate = toComparableDate(m.tanggal);
    const rawSns = splitSnList(m.barcode);

    rawSns.forEach((sn) => {
      const snNorm = normalizeSn(sn);
      if (!isRealSn(snNorm)) return;
      if (existingNormSet.has(snNorm)) {
        // Consume one matching active keluar date if present so another batch isn't also marked
        const outDates = activeKeluarSnDates.get(snNorm);
        if (outDates && outDates.length > 0) {
          const idx = outDates.findIndex((od) => !masukDate || od >= masukDate);
          if (idx >= 0) outDates.splice(idx, 1);
        }
        return;
      }
      if (activeKeluarSnDates.has(snNorm)) {
        const outDates = activeKeluarSnDates.get(snNorm) || [];
        const matchIdx = outDates.findIndex((od) => !masukDate || od >= masukDate);
        if (matchIdx >= 0) {
          outDates.splice(matchIdx, 1);
          existingUsed.push(sn);
          existingNormSet.add(snNorm);
        }
      }
    });

    return {
      ...m,
      jumlah: Number(m.jumlah) || 1,
      kondisi: normalizeKondisi(m.kondisi, m.dari_penarikan ? 'Baik' : 'Baru'),
      link_gambar: m.link_gambar || '',
      keluar_sns: existingUsed,
    };
  });

  return {
    daftar_barang,
    barang_masuk,
    barang_keluar,
    barang_ditarik,
    customers: Array.isArray(raw.customers) ? [...raw.customers] : [],
    plan_27: (raw.plan_27 || []).map((p) => ({
      ...p,
      jumlah: Number(p.jumlah) || 1,
      status: p.status || 'Planned',
    })),
    riwayat: Array.isArray(raw.riwayat) ? raw.riwayat : [],
  };
}

export function exportCsvRows(rows: Array<Array<string | number | boolean | undefined>>, filename: string): void {
  const csvContent = rows
    .map((row) =>
      row
        .map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`)
        .join(',')
    )
    .join('\n');
  const blob = new Blob(['\ufeff' + csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
