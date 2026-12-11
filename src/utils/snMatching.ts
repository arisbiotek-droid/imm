import type {
  BarangKeluarItem,
  BarangMasukItem,
  KondisiBarang,
  MasukUnit,
} from '../types/inventory';

export function normalizeSn(raw?: string): string {
  if (!raw) return '';
  let s = String(raw).trim();
  // Remove leading SN prefix like "SN :", "SN:", "sn."
  s = s.replace(/^sn\s*[:.]?\s*/i, '').trim();
  // Remove trailing ".0" from numeric spreadsheet exports like "33537.0"
  if (/^\d+\.0$/.test(s)) {
    s = s.slice(0, -2);
  }
  return s.replace(/\s+/g, ' ').toUpperCase();
}

export function isRealSn(sn: string): boolean {
  const norm = normalizeSn(sn);
  if (!norm || norm === '-' || norm === 'SN' || norm === 'SN:') return false;
  if (norm.includes('-UNIT-')) return false;
  return norm.length >= 3;
}

export function splitSnList(raw?: string): string[] {
  if (!raw) return [];
  return String(raw)
    .split(/[,;\r\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function parseMasukUnits(r: BarangMasukItem): MasukUnit[] {
  const qty = Math.max(1, Math.round(Number(r.jumlah) || 1));
  const rawSns = splitSnList(r.barcode);

  const units: string[] = [];
  for (let i = 0; i < qty; i++) {
    const sn =
      rawSns[i] ||
      (rawSns.length === 1 && qty === 1 ? rawSns[0] : `${r.id}-UNIT-${i + 1}`);
    units.push(sn);
  }
  if (rawSns.length > qty) {
    for (let i = qty; i < rawSns.length; i++) {
      units.push(rawSns[i]);
    }
  }

  const usedNormSet = new Set((r.keluar_sns || []).map((s) => normalizeSn(s)));
  const usedRawSet = new Set(r.keluar_sns || []);

  return units.map((sn, idx) => {
    const isUsed =
      usedRawSet.has(sn) || (isRealSn(sn) && usedNormSet.has(normalizeSn(sn)));
    return {
      uid: `${r.id}__${idx}__${sn}`,
      masuk_id: r.id,
      sn,
      used: isUsed,
      item_id: r.item_id || r.nama,
      nama: r.nama || r.item_id,
      nama_lengkap: r.nama_lengkap || r.nama || r.item_id,
      tanggal: r.tanggal,
      suplier: r.suplier,
      stok_untuk: r.stok_untuk,
      no_inv: r.no_inv,
      kondisi: r.kondisi || (r.dari_penarikan ? 'Baik' : 'Baru'),
      link_gambar: r.link_gambar || '',
      dari_penarikan: r.dari_penarikan,
    };
  });
}

export function getAllAvailableMasukUnits(
  barangMasuk: BarangMasukItem[]
): MasukUnit[] {
  const list: MasukUnit[] = [];
  barangMasuk.forEach((r) => {
    parseMasukUnits(r).forEach((u) => {
      if (!u.used) list.push(u);
    });
  });
  return list;
}

export interface SnMatchResult {
  matchedAvailable: MasukUnit[];
  alreadyOut: MasukUnit[];
  unmatchedSns: string[];
}

export function findMatchingMasukUnitsBySn(
  barangMasuk: BarangMasukItem[],
  rawBarcode: string
): SnMatchResult {
  const inputSns = splitSnList(rawBarcode);
  const allUnits = barangMasuk.flatMap((m) => parseMasukUnits(m));
  const claimedUids = new Set<string>();

  const matchedAvailable: MasukUnit[] = [];
  const alreadyOut: MasukUnit[] = [];
  const unmatchedSns: string[] = [];

  for (const rawSn of inputSns) {
    const snNorm = normalizeSn(rawSn);
    if (!isRealSn(snNorm)) {
      if (rawSn && rawSn !== '-') unmatchedSns.push(rawSn);
      continue;
    }

    const availMatch = allUnits.find(
      (u) =>
        !u.used &&
        !claimedUids.has(u.uid) &&
        isRealSn(u.sn) &&
        normalizeSn(u.sn) === snNorm
    );

    if (availMatch) {
      claimedUids.add(availMatch.uid);
      matchedAvailable.push(availMatch);
      continue;
    }

    const usedMatch = allUnits.find(
      (u) => u.used && isRealSn(u.sn) && normalizeSn(u.sn) === snNorm
    );
    if (usedMatch) {
      alreadyOut.push(usedMatch);
    } else {
      unmatchedSns.push(rawSn);
    }
  }

  return { matchedAvailable, alreadyOut, unmatchedSns };
}

export function applyKeluarSnDeduction(
  barangMasuk: BarangMasukItem[],
  selectedUnits: MasukUnit[],
  rawBarcode: string
): { nextMasuk: BarangMasukItem[]; matchedUnits: MasukUnit[] } {
  const unitsToMark =
    selectedUnits.length > 0
      ? selectedUnits
      : findMatchingMasukUnitsBySn(barangMasuk, rawBarcode).matchedAvailable;

  if (unitsToMark.length === 0) {
    return { nextMasuk: barangMasuk, matchedUnits: [] };
  }

  const selectedByMasukId = new Map<string, string[]>();
  unitsToMark.forEach((u) => {
    const arr = selectedByMasukId.get(u.masuk_id) || [];
    arr.push(u.sn);
    selectedByMasukId.set(u.masuk_id, arr);
  });

  const nextMasuk = barangMasuk.map((m) => {
    const snsToMark = selectedByMasukId.get(m.id);
    if (!snsToMark || snsToMark.length === 0) return m;

    const merged = [...(m.keluar_sns || [])];
    for (const sn of snsToMark) {
      const snNorm = normalizeSn(sn);
      const alreadyPresent = merged.some(
        (existing) =>
          existing === sn || (isRealSn(snNorm) && normalizeSn(existing) === snNorm)
      );
      if (!alreadyPresent) {
        merged.push(sn);
      }
    }
    return { ...m, keluar_sns: merged };
  });

  return { nextMasuk, matchedUnits: unitsToMark };
}

export function reconcileKeluarEditOnMasuk(
  barangMasuk: BarangMasukItem[],
  nextKeluarList: BarangKeluarItem[],
  oldKeluar: BarangKeluarItem | undefined,
  newKeluar: BarangKeluarItem
): { nextMasuk: BarangMasukItem[]; matchedUnits: MasukUnit[] } {
  const oldSns = oldKeluar ? splitSnList(oldKeluar.barcode) : [];
  const newSnsNorm = new Set(
    newKeluar.sudah_ditarik
      ? []
      : splitSnList(newKeluar.barcode)
          .map((s) => normalizeSn(s))
          .filter((s) => isRealSn(s))
  );

  // Release any SN that was previously in oldKeluar and is no longer active in newKeluar
  const activeElsewhereNorm = new Set<string>();
  nextKeluarList.forEach((k) => {
    if (k.id === newKeluar.id || k.sudah_ditarik) return;
    splitSnList(k.barcode).forEach((s) => {
      const norm = normalizeSn(s);
      if (isRealSn(norm)) activeElsewhereNorm.add(norm);
    });
  });

  const toRelease = new Set<string>();
  oldSns.forEach((s) => {
    const norm = normalizeSn(s);
    if (isRealSn(norm) && !newSnsNorm.has(norm) && !activeElsewhereNorm.has(norm)) {
      toRelease.add(norm);
    }
  });

  let workingMasuk = barangMasuk;
  if (toRelease.size > 0) {
    workingMasuk = barangMasuk.map((m) => {
      const existing = m.keluar_sns || [];
      if (existing.length === 0) return m;
      const filtered = existing.filter((s) => !toRelease.has(normalizeSn(s)));
      if (filtered.length === existing.length) return m;
      return { ...m, keluar_sns: filtered };
    });
  }

  if (newKeluar.sudah_ditarik) {
    return { nextMasuk: workingMasuk, matchedUnits: [] };
  }

  return applyKeluarSnDeduction(workingMasuk, [], newKeluar.barcode);
}

export interface KeluarSharedFields {
  tanggal: string;
  konsumen: string;
  alamat: string;
  no_inv: string;
  link_gambar: string;
}

export interface ManualKeluarRowDraft {
  item_id: string;
  nama_lengkap: string;
  qty: number;
  snList: string[];
  kondisi: KondisiBarang;
}

export function buildKeluarItemsFromPicker(
  selectedUnits: MasukUnit[],
  shared: KeluarSharedFields,
  options?: {
    baseTimestamp?: number;
    kondisiByUid?: Record<string, KondisiBarang>;
    resolveCategory?: (itemId: string, nama: string) => string;
  }
): BarangKeluarItem[] {
  const baseTs = options?.baseTimestamp ?? Date.now();
  const resolveCategory =
    options?.resolveCategory || ((itemId: string, nama: string) => itemId || nama);

  return selectedUnits.map((u, idx) => {
    const cat = resolveCategory(u.item_id, u.nama).trim();
    const kondisi = options?.kondisiByUid?.[u.uid] || u.kondisi || 'Baik';
    return {
      id: selectedUnits.length === 1 ? `BK-${baseTs}` : `BK-${baseTs}-${idx + 1}`,
      tanggal: shared.tanggal,
      konsumen: shared.konsumen.trim(),
      alamat: shared.alamat.trim() || '-',
      no_inv: shared.no_inv.trim() || '-',
      item_id: cat,
      nama: cat,
      nama_lengkap: (u.nama_lengkap || u.nama || cat).trim(),
      barcode: (u.sn || '').trim() || '-',
      jumlah: 1,
      id_transaksi: '-',
      kondisi,
      link_gambar: shared.link_gambar.trim(),
      sudah_ditarik: false,
      tgl_tarik_terakhir: '',
    };
  });
}

export function buildKeluarItemsFromManualRows(
  rows: ManualKeluarRowDraft[],
  shared: KeluarSharedFields,
  options?: {
    baseTimestamp?: number;
    resolveCategory?: (itemId: string, nama: string) => string;
  }
): BarangKeluarItem[] {
  const baseTs = options?.baseTimestamp ?? Date.now();
  const resolveCategory =
    options?.resolveCategory || ((itemId: string, nama: string) => itemId || nama);

  const unitDrafts: Array<{
    cat: string;
    nama_lengkap: string;
    sn: string;
    kondisi: KondisiBarang;
  }> = [];

  for (const row of rows) {
    const qty = Math.max(1, Math.round(Number(row.qty) || 1));
    const cat = resolveCategory(row.item_id.trim(), row.item_id.trim()).trim();
    const fullName = (row.nama_lengkap || cat).trim();

    if (qty === 1) {
      const splitSns = splitSnList(row.snList[0]);
      if (splitSns.length > 1) {
        for (const sn of splitSns) {
          unitDrafts.push({
            cat,
            nama_lengkap: fullName,
            sn: sn || '-',
            kondisi: row.kondisi,
          });
        }
        continue;
      }
    }

    for (let i = 0; i < qty; i++) {
      const raw = (row.snList[i] || '').trim();
      unitDrafts.push({
        cat,
        nama_lengkap: fullName,
        sn: raw || '-',
        kondisi: row.kondisi,
      });
    }
  }

  return unitDrafts.map((unit, idx) => ({
    id: unitDrafts.length === 1 ? `BK-${baseTs}` : `BK-${baseTs}-${idx + 1}`,
    tanggal: shared.tanggal,
    konsumen: shared.konsumen.trim(),
    alamat: shared.alamat.trim() || '-',
    no_inv: shared.no_inv.trim() || '-',
    item_id: unit.cat,
    nama: unit.cat,
    nama_lengkap: unit.nama_lengkap,
    barcode: unit.sn,
    jumlah: 1,
    id_transaksi: '-',
    kondisi: unit.kondisi,
    link_gambar: shared.link_gambar.trim(),
    sudah_ditarik: false,
    tgl_tarik_terakhir: '',
  }));
}

export function applyBatchKeluarToMasuk(
  barangMasuk: BarangMasukItem[],
  items: BarangKeluarItem[],
  selectedUnits: MasukUnit[]
): { nextMasuk: BarangMasukItem[]; matchedUnits: MasukUnit[] } {
  if (selectedUnits.length > 0) {
    return applyKeluarSnDeduction(barangMasuk, selectedUnits, '');
  }

  let workingMasuk = barangMasuk;
  const matchedUnits: MasukUnit[] = [];

  for (const item of items) {
    const res = applyKeluarSnDeduction(workingMasuk, [], item.barcode);
    workingMasuk = res.nextMasuk;
    if (res.matchedUnits.length > 0) {
      matchedUnits.push(...res.matchedUnits);
    }
  }

  return { nextMasuk: workingMasuk, matchedUnits };
}

