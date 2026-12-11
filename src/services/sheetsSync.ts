import { INITIAL_DATA } from '../data/initialData';
import type { InventoryState } from '../types/inventory';
import {
  extractGoogleDriveId,
  isAppSheetImagePath,
  reconcileInventoryState,
} from '../utils/inventoryHelpers';

const STORAGE_KEY = 'medtech_inventory_v2';
const SYNC_URL_KEY = 'medtech_sync_url_v1';

interface GoogleScriptRunner {
  withSuccessHandler: (cb: (res: unknown) => void) => GoogleScriptRunner;
  withFailureHandler: (cb: (err: unknown) => void) => GoogleScriptRunner;
  getAllData?: () => void;
  apiAction?: (action: string, payload: unknown) => void;
  getImageData?: (idOrPath: string) => void;
}

declare global {
  interface Window {
    google?: {
      script?: {
        run?: GoogleScriptRunner;
      };
    };
  }
}

export function isGasHosted(): boolean {
  return typeof window !== 'undefined' && Boolean(window.google?.script?.run);
}

export function loadSyncUrl(): string {
  try {
    return localStorage.getItem(SYNC_URL_KEY) || '';
  } catch {
    return '';
  }
}

export function saveSyncUrl(url: string): void {
  try {
    localStorage.setItem(SYNC_URL_KEY, url.trim());
  } catch {
    // ignore storage quota errors
  }
}

export function loadInventoryState(): InventoryState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return reconcileInventoryState(parsed);
    }
  } catch {
    // fall back to initial bundled dataset
  }
  return reconcileInventoryState(INITIAL_DATA);
}

export function saveInventoryState(state: InventoryState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage quota errors
  }
}

export function resetToInitialInventoryState(): InventoryState {
  const initial = reconcileInventoryState(INITIAL_DATA);
  saveInventoryState(initial);
  return initial;
}

export async function syncPullFromSheets(syncUrl: string): Promise<InventoryState> {
  if (isGasHosted() && window.google?.script?.run) {
    const data = await new Promise<Record<string, unknown>>((resolve, reject) => {
      window.google!.script!.run!
        .withSuccessHandler((res) => resolve(res as Record<string, unknown>))
        .withFailureHandler((err) => reject(err))
        .getAllData?.();
    });
    if (data && (data.status === 'success' || data.status === 'ok')) {
      const inner = (data.data as Record<string, unknown>) || data;
      return reconcileInventoryState({
        daftar_barang: (inner.daftar_barang as InventoryState['daftar_barang']) || [],
        barang_masuk: (inner.barang_masuk as InventoryState['barang_masuk']) || [],
        barang_keluar: (inner.barang_keluar as InventoryState['barang_keluar']) || [],
        barang_ditarik: (inner.barang_ditarik as InventoryState['barang_ditarik']) || [],
        customers: (inner.customers as string[]) || [],
        plan_27: (inner.plan_27 as InventoryState['plan_27']) || [],
        riwayat: [],
      });
    }
    throw new Error('Respon Apps Script tidak valid.');
  }

  const cleanUrl = syncUrl.trim();
  if (!cleanUrl) {
    throw new Error('URL Google Apps Script belum diatur.');
  }

  const separator = cleanUrl.includes('?') ? '&' : '?';
  const resp = await fetch(`${cleanUrl}${separator}action=getAll`);
  if (!resp.ok) {
    throw new Error(`Gagal menghubungi server (${resp.status}).`);
  }
  const json = await resp.json();
  if (json.status !== 'success' && json.status !== 'ok') {
    throw new Error(json.message || 'Gagal membaca data dari Google Sheets.');
  }
  const payload = json.data || json;

  return reconcileInventoryState({
    daftar_barang: payload.daftar_barang || [],
    barang_masuk: payload.barang_masuk || [],
    barang_keluar: payload.barang_keluar || [],
    barang_ditarik: payload.barang_ditarik || [],
    customers: payload.customers || [],
    plan_27: payload.plan_27 || [],
    riwayat: [],
  });
}

export async function syncPushToSheets(
  syncUrl: string,
  action: string,
  payload: unknown
): Promise<{ synced: boolean; error?: string }> {
  if (isGasHosted() && window.google?.script?.run) {
    try {
      await new Promise<void>((resolve, reject) => {
        window.google!.script!.run!
          .withSuccessHandler(() => resolve())
          .withFailureHandler((err) => reject(err))
          .apiAction?.(action, payload);
      });
      return { synced: true };
    } catch (err) {
      return {
        synced: false,
        error: err instanceof Error ? err.message : 'Gagal sinkronisasi via GAS.',
      };
    }
  }

  const cleanUrl = syncUrl.trim();
  if (!cleanUrl) {
    return { synced: false };
  }

  try {
    await fetch(cleanUrl, {
      method: 'POST',
      mode: 'no-cors',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action, payload }),
    });
    return { synced: true };
  } catch (err) {
    return {
      synced: false,
      error: err instanceof Error ? err.message : 'Gagal mengirim data ke Google Sheets.',
    };
  }
}

/* ==================== DRIVE / APPSHEET IMAGE PROXY CACHE ==================== */

const resolvedImageCache = new Map<string, string | null>();
const inflightImageRequests = new Map<string, Promise<string | null>>();

export function getCachedProxyImage(rawUrl: string): string | null | undefined {
  return resolvedImageCache.get(rawUrl);
}

export async function fetchDriveImageFromSheets(rawUrl: string): Promise<string | null> {
  if (resolvedImageCache.has(rawUrl)) {
    return resolvedImageCache.get(rawUrl) ?? null;
  }

  const existingPromise = inflightImageRequests.get(rawUrl);
  if (existingPromise) return existingPromise;

  const driveId = extractGoogleDriveId(rawUrl);
  const isAppSheet = isAppSheetImagePath(rawUrl);
  if (!driveId && !isAppSheet) {
    return null;
  }

  const syncUrl = loadSyncUrl();
  if (!isGasHosted() && !syncUrl) {
    return null;
  }

  const task = (async (): Promise<string | null> => {
    try {
      if (isGasHosted() && window.google?.script?.run?.getImageData) {
        const res = await new Promise<{ status?: string; dataUrl?: string }>(
          (resolve, reject) => {
            window.google!.script!.run!
              .withSuccessHandler((r) => resolve((r as { status?: string; dataUrl?: string }) || {}))
              .withFailureHandler((err) => reject(err))
              .getImageData?.(driveId || rawUrl);
          }
        );
        const val = res?.dataUrl || null;
        resolvedImageCache.set(rawUrl, val);
        return val;
      }

      const cleanUrl = syncUrl.trim();
      const separator = cleanUrl.includes('?') ? '&' : '?';
      const params = new URLSearchParams({ action: 'getImage' });
      if (driveId) params.set('id', driveId);
      params.set('path', rawUrl);

      const resp = await fetch(`${cleanUrl}${separator}${params.toString()}`);
      if (!resp.ok) {
        resolvedImageCache.set(rawUrl, null);
        return null;
      }
      const json = await resp.json();
      const dataUrl = typeof json?.dataUrl === 'string' && json.dataUrl ? json.dataUrl : null;
      resolvedImageCache.set(rawUrl, dataUrl);
      return dataUrl;
    } catch {
      resolvedImageCache.set(rawUrl, null);
      return null;
    } finally {
      inflightImageRequests.delete(rawUrl);
    }
  })();

  inflightImageRequests.set(rawUrl, task);
  return task;
}
