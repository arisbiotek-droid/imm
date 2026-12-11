export type KondisiBarang = 'Baru' | 'Baik' | 'Perlu Servis' | 'Rusak';

export const KONDISI_OPTIONS: KondisiBarang[] = [
  'Baru',
  'Baik',
  'Perlu Servis',
  'Rusak',
];

export type PlanStatus = 'Planned' | 'In Progress' | 'Installed';

export type TabKey =
  | 'dashboard'
  | 'daftar_barang'
  | 'barang_masuk'
  | 'barang_keluar'
  | 'barang_ditarik'
  | 'plan_27'
  | 'customers'
  | 'lacak_sn'
  | 'riwayat';

export interface DaftarBarangItem {
  id: string;
  item_id: string;
  nama: string;
  harga: string;
  ket: string;
  stok: number;
}

export interface BarangMasukItem {
  id: string;
  tanggal: string;
  item_id: string;
  barcode: string;
  nama: string;
  nama_lengkap: string;
  suplier: string;
  id_transaksi: string;
  jumlah: number;
  stok_untuk: string;
  penerima: string;
  no_inv: string;
  link_gambar?: string;
  kondisi?: KondisiBarang;
  keluar_sns?: string[];
  dari_penarikan?: boolean;
}

export interface BarangKeluarItem {
  id: string;
  tanggal: string;
  item_id: string;
  barcode: string;
  nama: string;
  konsumen: string;
  id_transaksi: string;
  jumlah: number;
  nama_lengkap: string;
  alamat: string;
  no_inv: string;
  link_gambar?: string;
  kondisi?: KondisiBarang;
  sudah_ditarik?: boolean;
  tgl_tarik_terakhir?: string;
}

export interface BarangDitarikItem {
  id: string;
  tanggal: string;
  item_id: string;
  barcode: string;
  nama: string;
  konsumen: string;
  jumlah: number;
  nama_lengkap: string;
  tgl_tarik: string;
  kondisi?: KondisiBarang;
  masuk_stok?: boolean;
  link_gambar?: string;
  keluar_id?: string;
}

export interface Plan27Item {
  trx_id: string;
  tanggal: string;
  spesifikasi: string;
  sn: string;
  alat: string;
  konsumen: string;
  jumlah: number;
  no_inv: string;
  parameter: string;
  aksesoris: string;
  status?: PlanStatus;
}

export interface RiwayatItem {
  waktu: string;
  jenis: string;
  nama: string;
  sn: string;
  ket: string;
  kondisi?: KondisiBarang;
}

export interface InventoryState {
  daftar_barang: DaftarBarangItem[];
  barang_masuk: BarangMasukItem[];
  barang_keluar: BarangKeluarItem[];
  barang_ditarik: BarangDitarikItem[];
  customers: string[];
  plan_27: Plan27Item[];
  riwayat: RiwayatItem[];
}

export interface MasukUnit {
  uid: string;
  masuk_id: string;
  sn: string;
  used: boolean;
  item_id: string;
  nama: string;
  nama_lengkap: string;
  tanggal: string;
  suplier: string;
  stok_untuk: string;
  no_inv: string;
  kondisi: KondisiBarang;
  link_gambar: string;
  dari_penarikan?: boolean;
}
