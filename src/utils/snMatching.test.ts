import test from 'node:test';
import assert from 'node:assert/strict';
import type { BarangKeluarItem, BarangMasukItem } from '../types/inventory';
import { reconcileInventoryState } from './inventoryHelpers';
import {
  applyBatchKeluarToMasuk,
  applyKeluarSnDeduction,
  buildKeluarItemsFromManualRows,
  buildKeluarItemsFromPicker,
  findMatchingMasukUnitsBySn,
  parseMasukUnits,
  reconcileKeluarEditOnMasuk,
} from './snMatching';

function makeMasuk(overrides: Partial<BarangMasukItem> = {}): BarangMasukItem {
  return {
    id: 'BM-1',
    tanggal: '2026-01-10',
    item_id: 'Microscope EuroStar III Plus',
    nama: 'Microscope EuroStar III Plus',
    nama_lengkap: 'Microscope EuroStar III Plus',
    barcode: '33535, 33536, 33537, 33538',
    suplier: 'Euroimmun',
    id_transaksi: 'TRX-1',
    jumlah: 4,
    stok_untuk: 'STOK',
    penerima: 'Gudang',
    no_inv: 'MIC-001',
    kondisi: 'Baru',
    keluar_sns: [],
    ...overrides,
  };
}

function makeKeluar(overrides: Partial<BarangKeluarItem> = {}): BarangKeluarItem {
  return {
    id: 'BK-1',
    tanggal: '2026-02-01',
    item_id: 'Microscope EuroStar III Plus',
    nama: 'Microscope EuroStar III Plus',
    nama_lengkap: 'Microscope EuroStar III Plus',
    konsumen: 'RS Uji',
    alamat: 'Jakarta',
    no_inv: 'SJ-001',
    barcode: '33535',
    jumlah: 1,
    id_transaksi: '-',
    kondisi: 'Baik',
    ...overrides,
  };
}

test('manual Barang Keluar with matching SN (including SN: prefix) deducts Barang Masuk stock', () => {
  const masuk = [makeMasuk()];
  const { nextMasuk, matchedUnits } = applyKeluarSnDeduction(
    masuk,
    [],
    'SN : 33535'
  );

  assert.equal(matchedUnits.length, 1);
  assert.equal(matchedUnits[0].sn, '33535');

  const unitsAfter = parseMasukUnits(nextMasuk[0]);
  const availAfter = unitsAfter.filter((u) => !u.used);
  assert.equal(availAfter.length, 3);
  assert.equal(unitsAfter.find((u) => u.sn === '33535')?.used, true);
  assert.equal(unitsAfter.find((u) => u.sn === '33536')?.used, false);
});

test('multi-SN manual Barang Keluar deducts multiple matching units from Barang Masuk', () => {
  const masuk = [makeMasuk()];
  const { nextMasuk, matchedUnits } = applyKeluarSnDeduction(
    masuk,
    [],
    '33535, 33537'
  );

  assert.equal(matchedUnits.length, 2);
  const availAfter = parseMasukUnits(nextMasuk[0]).filter((u) => !u.used);
  assert.equal(availAfter.length, 2);
  assert.deepEqual(
    availAfter.map((u) => u.sn),
    ['33536', '33538']
  );
});

test('prevents double deduction and reports alreadyOut when SN is already distributed', () => {
  const masuk = [makeMasuk({ keluar_sns: ['33535'] })];
  const match = findMatchingMasukUnitsBySn(masuk, '33535');

  assert.equal(match.matchedAvailable.length, 0);
  assert.equal(match.alreadyOut.length, 1);
  assert.equal(match.alreadyOut[0].sn, '33535');

  const { nextMasuk, matchedUnits } = applyKeluarSnDeduction(masuk, [], '33535');
  assert.equal(matchedUnits.length, 0);
  assert.deepEqual(nextMasuk[0].keluar_sns, ['33535']);
});

test('deducts only one available batch row when two Barang Masuk rows share the same SN', () => {
  const masuk = [
    makeMasuk({ id: 'BM-OLD', barcode: 'SN-DUP-01', jumlah: 1, keluar_sns: [] }),
    makeMasuk({ id: 'BM-NEW', barcode: 'SN-DUP-01', jumlah: 1, keluar_sns: [] }),
  ];

  const { nextMasuk, matchedUnits } = applyKeluarSnDeduction(
    masuk,
    [],
    'SN-DUP-01'
  );

  assert.equal(matchedUnits.length, 1);
  assert.equal(matchedUnits[0].masuk_id, 'BM-OLD');
  assert.deepEqual(nextMasuk[0].keluar_sns, ['SN-DUP-01']);
  assert.deepEqual(nextMasuk[1].keluar_sns, []);
});

test('editing Barang Keluar SN releases old SN back to Barang Masuk and deducts new SN', () => {
  const masuk = [makeMasuk({ keluar_sns: ['33535'] })];
  const oldKeluar = makeKeluar({ id: 'BK-1', barcode: '33535' });
  const newKeluar = makeKeluar({ id: 'BK-1', barcode: '33536' });

  const { nextMasuk, matchedUnits } = reconcileKeluarEditOnMasuk(
    masuk,
    [newKeluar],
    oldKeluar,
    newKeluar
  );

  assert.equal(matchedUnits.length, 1);
  assert.equal(matchedUnits[0].sn, '33536');
  assert.deepEqual(nextMasuk[0].keluar_sns, ['33536']);

  const unitsAfter = parseMasukUnits(nextMasuk[0]);
  assert.equal(unitsAfter.find((u) => u.sn === '33535')?.used, false);
  assert.equal(unitsAfter.find((u) => u.sn === '33536')?.used, true);
});

test('unmatched SN returns unmatchedSns cleanly without touching Barang Masuk', () => {
  const masuk = [makeMasuk()];
  const match = findMatchingMasukUnitsBySn(masuk, 'NON-EXISTENT-999');

  assert.equal(match.matchedAvailable.length, 0);
  assert.equal(match.alreadyOut.length, 0);
  assert.deepEqual(match.unmatchedSns, ['NON-EXISTENT-999']);
});

test('reconcileInventoryState deducts multi-SN Barang Keluar against Barang Masuk 1-to-1', () => {
  const reconciled = reconcileInventoryState({
    daftar_barang: [
      {
        id: 'Microscope EuroStar III Plus',
        item_id: '18.0',
        nama: 'Microscope EuroStar III Plus',
        harga: '',
        ket: '',
        stok: 4,
      },
    ],
    barang_masuk: [makeMasuk()],
    barang_keluar: [
      makeKeluar({
        id: 'BK-MULTI',
        tanggal: '2026-02-05',
        barcode: 'SN : 33535, 33537',
        jumlah: 2,
      }),
    ],
    barang_ditarik: [],
    customers: ['RS Uji'],
    plan_27: [],
  });

  const availAfter = parseMasukUnits(reconciled.barang_masuk[0]).filter(
    (u) => !u.used
  );
  assert.equal(availAfter.length, 2);
  assert.deepEqual(
    availAfter.map((u) => u.sn),
    ['33536', '33538']
  );
});

test('buildKeluarItemsFromPicker creates separate per-item rows preserving each unit identity', () => {
  const masukA = makeMasuk({
    id: 'BM-A',
    item_id: 'Microscope EuroStar III Plus',
    nama: 'Microscope EuroStar III Plus',
    nama_lengkap: 'Microscope EuroStar III Plus',
    barcode: '33535',
    jumlah: 1,
  });
  const masukB = makeMasuk({
    id: 'BM-B',
    item_id: 'Scanner',
    nama: 'Scanner',
    nama_lengkap: 'Scanner Lide 300',
    barcode: 'SCAN-01',
    jumlah: 1,
    kondisi: 'Baik',
  });
  const units = [...parseMasukUnits(masukA), ...parseMasukUnits(masukB)];

  const items = buildKeluarItemsFromPicker(
    units,
    {
      tanggal: '2026-12-11',
      konsumen: 'RS Harapan',
      alamat: 'Bandung',
      no_inv: 'SJ-99',
      link_gambar: '',
    },
    {
      baseTimestamp: 1000,
      kondisiByUid: { [units[0].uid]: 'Baik' },
    }
  );

  assert.equal(items.length, 2);
  assert.equal(items[0].id, 'BK-1000-1');
  assert.equal(items[0].item_id, 'Microscope EuroStar III Plus');
  assert.equal(items[0].barcode, '33535');
  assert.equal(items[0].kondisi, 'Baik');
  assert.equal(items[0].jumlah, 1);

  assert.equal(items[1].id, 'BK-1000-2');
  assert.equal(items[1].item_id, 'Scanner');
  assert.equal(items[1].nama_lengkap, 'Scanner Lide 300');
  assert.equal(items[1].barcode, 'SCAN-01');
  assert.equal(items[1].jumlah, 1);
});

test('buildKeluarItemsFromManualRows expands multi-qty and multi-item rows into per-unit list and deducts batch', () => {
  const masuk = [makeMasuk()];
  const items = buildKeluarItemsFromManualRows(
    [
      {
        item_id: 'Microscope EuroStar III Plus',
        nama_lengkap: 'Microscope EuroStar III Plus',
        qty: 2,
        snList: ['33535', '33536'],
        kondisi: 'Baru',
      },
      {
        item_id: 'Scanner',
        nama_lengkap: 'Scanner Lide 300',
        qty: 1,
        snList: ['SCAN-88'],
        kondisi: 'Baik',
      },
    ],
    {
      tanggal: '2026-12-11',
      konsumen: 'RS Sentosa',
      alamat: 'Jakarta',
      no_inv: 'SJ-100',
      link_gambar: '',
    },
    { baseTimestamp: 2000 }
  );

  assert.equal(items.length, 3);
  assert.deepEqual(
    items.map((i) => [i.item_id, i.barcode, i.jumlah]),
    [
      ['Microscope EuroStar III Plus', '33535', 1],
      ['Microscope EuroStar III Plus', '33536', 1],
      ['Scanner', 'SCAN-88', 1],
    ]
  );

  const { nextMasuk, matchedUnits } = applyBatchKeluarToMasuk(masuk, items, []);
  assert.equal(matchedUnits.length, 2);
  const availAfter = parseMasukUnits(nextMasuk[0]).filter((u) => !u.used);
  assert.deepEqual(
    availAfter.map((u) => u.sn),
    ['33537', '33538']
  );
});

