import * as Crypto from 'expo-crypto';
import { Directory, File, Paths } from 'expo-file-system';
import * as SQLite from 'expo-sqlite';

import {
  AppSettings,
  CreateScanInput,
  DocumentCorners,
  DocumentFilterPreset,
  LibraryFilter,
  LibrarySortOrder,
  ScanItem,
  ScanPage,
  ScanType,
} from '@/types/scan';
import { sanitizeDescription, sanitizeScanName } from '@/utils/validation';

const DB_NAME = 'scansense.db';
const MEDIA_FOLDER_NAME = 'scansense_media';

export const DEFAULT_APP_SETTINGS: AppSettings = {
  autoCaptureEnabled: true,
  defaultFilter: 'enhanced',
  hapticsEnabled: true,
};

interface ScanRow {
  id: string;
  name: string;
  type: ScanType;
  original_image_path: string;
  processed_image_path: string;
  created_at: number;
  updated_at: number;
  page_count: number;
  description: string;
  filter: DocumentFilterPreset;
  corners_json: string | null;
}

interface ScanPageRow {
  id: string;
  scan_id: string;
  page_index: number;
  original_uri: string;
  processed_uri: string;
  corners_json: string | null;
  filter: DocumentFilterPreset;
  rotation: number;
  width: number | null;
  height: number | null;
}

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

function getMediaRootDirectory(): Directory {
  const dir = new Directory(Paths.document, MEDIA_FOLDER_NAME);
  if (!dir.exists) {
    dir.create({ intermediates: true, idempotent: true });
  }
  return dir;
}

function getScanDirectory(scanId: string): Directory {
  const root = getMediaRootDirectory();
  const dir = new Directory(root, scanId);
  if (!dir.exists) {
    dir.create({ intermediates: true, idempotent: true });
  }
  return dir;
}

async function persistImageFile(
  sourceUri: string,
  scanId: string,
  fileName: string
): Promise<string> {
  const targetDir = getScanDirectory(scanId);
  const targetFile = new File(targetDir, fileName);

  if (sourceUri === targetFile.uri) {
    return targetFile.uri;
  }

  const sourceFile = new File(sourceUri);
  if (!sourceFile.exists) {
    throw new Error(`Source image file does not exist: ${sourceUri}`);
  }

  await sourceFile.copy(targetFile, { overwrite: true });
  return targetFile.uri;
}

export function doesLocalFileExist(uri: string | null | undefined): boolean {
  if (!uri) return false;
  try {
    return new File(uri).exists;
  } catch {
    return false;
  }
}

export async function getDatabase(): Promise<SQLite.SQLiteDatabase> {
  if (!dbPromise) {
    dbPromise = (async () => {
      const db = await SQLite.openDatabaseAsync(DB_NAME);
      await db.execAsync(`
        PRAGMA journal_mode = WAL;
        PRAGMA foreign_keys = ON;

        CREATE TABLE IF NOT EXISTS scans (
          id TEXT PRIMARY KEY NOT NULL,
          name TEXT NOT NULL,
          type TEXT NOT NULL CHECK(type IN ('document', 'object')),
          original_image_path TEXT NOT NULL,
          processed_image_path TEXT NOT NULL,
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL,
          page_count INTEGER NOT NULL DEFAULT 1,
          description TEXT NOT NULL DEFAULT '',
          filter TEXT NOT NULL DEFAULT 'original',
          corners_json TEXT
        );

        CREATE INDEX IF NOT EXISTS idx_scans_created_at ON scans(created_at DESC);
        CREATE INDEX IF NOT EXISTS idx_scans_type ON scans(type);

        CREATE TABLE IF NOT EXISTS scan_pages (
          id TEXT PRIMARY KEY NOT NULL,
          scan_id TEXT NOT NULL,
          page_index INTEGER NOT NULL,
          original_uri TEXT NOT NULL,
          processed_uri TEXT NOT NULL,
          corners_json TEXT,
          filter TEXT NOT NULL DEFAULT 'original',
          rotation INTEGER NOT NULL DEFAULT 0,
          width INTEGER,
          height INTEGER,
          FOREIGN KEY(scan_id) REFERENCES scans(id) ON DELETE CASCADE
        );

        CREATE INDEX IF NOT EXISTS idx_scan_pages_scan_id ON scan_pages(scan_id, page_index);

        CREATE TABLE IF NOT EXISTS app_settings (
          key TEXT PRIMARY KEY NOT NULL,
          value TEXT NOT NULL
        );
      `);
      return db;
    })();
  }
  return dbPromise;
}

function parseCorners(json: string | null): DocumentCorners | null {
  if (!json) return null;
  try {
    return JSON.parse(json) as DocumentCorners;
  } catch {
    return null;
  }
}

function mapRowToScanItem(row: ScanRow, pages?: ScanPage[]): ScanItem {
  return {
    id: row.id,
    name: row.name,
    type: row.type,
    originalImagePath: row.original_image_path,
    processedImagePath: row.processed_image_path,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    pageCount: row.page_count,
    description: row.description,
    filter: row.filter,
    corners: parseCorners(row.corners_json),
    pages,
  };
}

function mapPageRow(row: ScanPageRow): ScanPage {
  return {
    id: row.id,
    scanId: row.scan_id,
    pageIndex: row.page_index,
    originalUri: row.original_uri,
    processedUri: row.processed_uri,
    corners: parseCorners(row.corners_json),
    filter: row.filter,
    rotation: row.rotation,
    width: row.width ?? undefined,
    height: row.height ?? undefined,
  };
}

export async function createScan(input: CreateScanInput): Promise<ScanItem> {
  const db = await getDatabase();
  const scanId = Crypto.randomUUID();
  const now = Date.now();
  const cleanName = sanitizeScanName(input.name, input.type);
  const cleanDescription = sanitizeDescription(input.description ?? '');
  const filter: DocumentFilterPreset = input.filter ?? 'original';

  const pagesInput =
    input.pages && input.pages.length > 0
      ? input.pages
      : [
          {
            originalUri: input.originalImagePath,
            processedUri: input.processedImagePath,
            corners: input.corners ?? null,
            filter,
            rotation: 0,
          },
        ];

  const persistedPages: ScanPage[] = [];
  for (let i = 0; i < pagesInput.length; i++) {
    const p = pagesInput[i];
    const pageId = Crypto.randomUUID();
    const persistedOriginal = await persistImageFile(
      p.originalUri,
      scanId,
      `page_${i + 1}_orig.jpg`
    );
    const persistedProcessed =
      p.processedUri === p.originalUri
        ? persistedOriginal
        : await persistImageFile(p.processedUri, scanId, `page_${i + 1}_proc.jpg`);

    persistedPages.push({
      id: pageId,
      scanId,
      pageIndex: i,
      originalUri: persistedOriginal,
      processedUri: persistedProcessed,
      corners: p.corners ?? null,
      filter: p.filter ?? filter,
      rotation: p.rotation ?? 0,
      width: p.width,
      height: p.height,
    });
  }

  const primaryPage = persistedPages[0];
  const cornersJson = primaryPage.corners
    ? JSON.stringify(primaryPage.corners)
    : null;

  try {
    await db.withExclusiveTransactionAsync(async (txn) => {
      await txn.runAsync(
        `INSERT INTO scans (
          id, name, type, original_image_path, processed_image_path,
          created_at, updated_at, page_count, description, filter, corners_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        scanId,
        cleanName,
        input.type,
        primaryPage.originalUri,
        primaryPage.processedUri,
        now,
        now,
        persistedPages.length,
        cleanDescription,
        filter,
        cornersJson
      );

      for (const page of persistedPages) {
        await txn.runAsync(
          `INSERT INTO scan_pages (
            id, scan_id, page_index, original_uri, processed_uri,
            corners_json, filter, rotation, width, height
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          page.id,
          scanId,
          page.pageIndex,
          page.originalUri,
          page.processedUri,
          page.corners ? JSON.stringify(page.corners) : null,
          page.filter,
          page.rotation,
          page.width ?? null,
          page.height ?? null
        );
      }
    });
  } catch (error) {
    // Roll back persisted directory on DB failure
    try {
      const dir = new Directory(getMediaRootDirectory(), scanId);
      if (dir.exists) {
        dir.delete();
      }
    } catch {
      // Ignore cleanup errors
    }
    throw error;
  }

  return {
    id: scanId,
    name: cleanName,
    type: input.type,
    originalImagePath: primaryPage.originalUri,
    processedImagePath: primaryPage.processedUri,
    createdAt: now,
    updatedAt: now,
    pageCount: persistedPages.length,
    description: cleanDescription,
    filter,
    corners: primaryPage.corners,
    pages: persistedPages,
  };
}

export async function listScans(options?: {
  filter?: LibraryFilter;
  search?: string;
  sortOrder?: LibrarySortOrder;
  limit?: number;
}): Promise<ScanItem[]> {
  const db = await getDatabase();
  const filter = options?.filter ?? 'all';
  const search = options?.search?.trim() ?? '';
  const sortOrder = options?.sortOrder ?? 'newest';

  const clauses: string[] = [];
  const params: (string | number)[] = [];

  if (filter !== 'all') {
    clauses.push('type = ?');
    params.push(filter);
  }

  if (search.length > 0) {
    clauses.push('(LOWER(name) LIKE ? OR LOWER(description) LIKE ?)');
    const pattern = `%${search.toLowerCase()}%`;
    params.push(pattern, pattern);
  }

  const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const orderSql = sortOrder === 'oldest' ? 'ASC' : 'DESC';
  const limitSql = options?.limit ? `LIMIT ${Math.max(1, options.limit)}` : '';

  const rows = await db.getAllAsync<ScanRow>(
    `SELECT * FROM scans ${whereSql} ORDER BY created_at ${orderSql} ${limitSql}`,
    ...params
  );

  return rows.map((r) => mapRowToScanItem(r));
}

export async function getScanById(id: string): Promise<ScanItem | null> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<ScanRow>(
    'SELECT * FROM scans WHERE id = ?',
    id
  );
  if (!row) return null;

  const pageRows = await db.getAllAsync<ScanPageRow>(
    'SELECT * FROM scan_pages WHERE scan_id = ? ORDER BY page_index ASC',
    id
  );

  return mapRowToScanItem(row, pageRows.map(mapPageRow));
}

export async function renameScan(id: string, newName: string): Promise<ScanItem | null> {
  const db = await getDatabase();
  const existing = await getScanById(id);
  if (!existing) return null;

  const cleanName = sanitizeScanName(newName, existing.type);
  const now = Date.now();
  await db.runAsync(
    'UPDATE scans SET name = ?, updated_at = ? WHERE id = ?',
    cleanName,
    now,
    id
  );
  return getScanById(id);
}

export async function updateScanMetadata(
  id: string,
  updates: { name?: string; description?: string }
): Promise<ScanItem | null> {
  const db = await getDatabase();
  const existing = await getScanById(id);
  if (!existing) return null;

  const cleanName =
    updates.name !== undefined
      ? sanitizeScanName(updates.name, existing.type)
      : existing.name;
  const cleanDescription =
    updates.description !== undefined
      ? sanitizeDescription(updates.description)
      : existing.description;

  await db.runAsync(
    'UPDATE scans SET name = ?, description = ?, updated_at = ? WHERE id = ?',
    cleanName,
    cleanDescription,
    Date.now(),
    id
  );

  return getScanById(id);
}

export async function updateScanProcessedImage(
  id: string,
  params: {
    processedUri: string;
    corners: DocumentCorners | null;
    filter: DocumentFilterPreset;
    rotation?: number;
    pageIndex?: number;
  }
): Promise<ScanItem | null> {
  const db = await getDatabase();
  const existing = await getScanById(id);
  if (!existing) return null;

  const pageIndex = params.pageIndex ?? 0;
  const persistedProcessed = await persistImageFile(
    params.processedUri,
    id,
    `page_${pageIndex + 1}_proc_${Date.now()}.jpg`
  );
  const cornersJson = params.corners ? JSON.stringify(params.corners) : null;
  const now = Date.now();

  await db.withExclusiveTransactionAsync(async (txn) => {
    await txn.runAsync(
      `UPDATE scan_pages
       SET processed_uri = ?, corners_json = ?, filter = ?, rotation = ?
       WHERE scan_id = ? AND page_index = ?`,
      persistedProcessed,
      cornersJson,
      params.filter,
      params.rotation ?? 0,
      id,
      pageIndex
    );

    if (pageIndex === 0) {
      await txn.runAsync(
        `UPDATE scans
         SET processed_image_path = ?, corners_json = ?, filter = ?, updated_at = ?
         WHERE id = ?`,
        persistedProcessed,
        cornersJson,
        params.filter,
        now,
        id
      );
    } else {
      await txn.runAsync('UPDATE scans SET updated_at = ? WHERE id = ?', now, id);
    }
  });

  return getScanById(id);
}

export async function appendPageToScan(
  scanId: string,
  page: {
    originalUri: string;
    processedUri: string;
    corners: DocumentCorners | null;
    filter: DocumentFilterPreset;
    rotation?: number;
    width?: number;
    height?: number;
  }
): Promise<ScanItem | null> {
  const db = await getDatabase();
  const existing = await getScanById(scanId);
  if (!existing) return null;

  const nextIndex = existing.pages ? existing.pages.length : existing.pageCount;
  const pageId = Crypto.randomUUID();
  const persistedOriginal = await persistImageFile(
    page.originalUri,
    scanId,
    `page_${nextIndex + 1}_orig_${Date.now()}.jpg`
  );
  const persistedProcessed =
    page.processedUri === page.originalUri
      ? persistedOriginal
      : await persistImageFile(
          page.processedUri,
          scanId,
          `page_${nextIndex + 1}_proc_${Date.now()}.jpg`
        );

  const now = Date.now();

  await db.withExclusiveTransactionAsync(async (txn) => {
    await txn.runAsync(
      `INSERT INTO scan_pages (
        id, scan_id, page_index, original_uri, processed_uri,
        corners_json, filter, rotation, width, height
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      pageId,
      scanId,
      nextIndex,
      persistedOriginal,
      persistedProcessed,
      page.corners ? JSON.stringify(page.corners) : null,
      page.filter,
      page.rotation ?? 0,
      page.width ?? null,
      page.height ?? null
    );

    await txn.runAsync(
      'UPDATE scans SET page_count = ?, updated_at = ? WHERE id = ?',
      nextIndex + 1,
      now,
      scanId
    );
  });

  return getScanById(scanId);
}

export async function deleteScan(id: string): Promise<boolean> {
  const db = await getDatabase();
  const result = await db.runAsync('DELETE FROM scans WHERE id = ?', id);

  try {
    const dir = new Directory(getMediaRootDirectory(), id);
    if (dir.exists) {
      dir.delete();
    }
  } catch {
    // Non-fatal if file folder was already removed
  }

  return result.changes > 0;
}

export async function getScanCounts(): Promise<{
  totalDocuments: number;
  totalObjects: number;
  totalScans: number;
  storageBytes: number;
}> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{ type: ScanType; count: number }>(
    'SELECT type, COUNT(*) as count FROM scans GROUP BY type'
  );

  let totalDocuments = 0;
  let totalObjects = 0;
  for (const row of rows) {
    if (row.type === 'document') totalDocuments = row.count;
    if (row.type === 'object') totalObjects = row.count;
  }

  let storageBytes = 0;
  try {
    const mediaDir = getMediaRootDirectory();
    storageBytes = mediaDir.size ?? 0;
  } catch {
    storageBytes = 0;
  }

  return {
    totalDocuments,
    totalObjects,
    totalScans: totalDocuments + totalObjects,
    storageBytes,
  };
}

export async function getAppSettings(): Promise<AppSettings> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ value: string }>(
    'SELECT value FROM app_settings WHERE key = ?',
    'user_settings'
  );
  if (!row) return DEFAULT_APP_SETTINGS;
  try {
    return { ...DEFAULT_APP_SETTINGS, ...(JSON.parse(row.value) as Partial<AppSettings>) };
  } catch {
    return DEFAULT_APP_SETTINGS;
  }
}

export async function saveAppSettings(settings: AppSettings): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    'INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)',
    'user_settings',
    JSON.stringify(settings)
  );
}
