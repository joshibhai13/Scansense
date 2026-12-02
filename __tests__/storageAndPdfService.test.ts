import { Image } from 'react-native';

import { generateDocumentPdf } from '@/services/pdfService';
import {
  appendPageToScan,
  createScan,
  deleteScan,
  getAppSettings,
  getScanById,
  getScanCounts,
  listScans,
  renameScan,
  saveAppSettings,
} from '@/services/storageService';

// Mock FileSystem + SQLite + Print + Sharing for storage & PDF tests
const mockFiles = new Map<string, { content: string; size: number }>();
const mockDeletedDirs: string[] = [];

function mockJoinUri(parts: (string | { uri: string })[]): string {
  return parts
    .map((p) => (typeof p === 'string' ? p : p.uri).replace(/\/+$/, ''))
    .join('/');
}

jest.mock('expo-crypto', () => {
  let seq = 0;
  return {
    randomUUID: () => `uuid-${++seq}`,
  };
});

jest.mock('expo-file-system', () => {
  class MockDirectory {
    uri: string;
    constructor(...parts: (string | { uri: string })[]) {
      this.uri = mockJoinUri(parts);
    }
    get exists() {
      return true;
    }
    get size() {
      let total = 0;
      for (const [k, v] of mockFiles.entries()) {
        if (k.startsWith(this.uri)) total += v.size;
      }
      return total;
    }
    create() {}
    delete() {
      mockDeletedDirs.push(this.uri);
      for (const key of Array.from(mockFiles.keys())) {
        if (key.startsWith(this.uri)) mockFiles.delete(key);
      }
    }
  }

  class MockFile {
    uri: string;
    constructor(...parts: (string | { uri: string })[]) {
      this.uri = mockJoinUri(parts);
    }
    get exists() {
      return mockFiles.has(this.uri);
    }
    get extension() {
      const idx = this.uri.lastIndexOf('.');
      return idx >= 0 ? this.uri.slice(idx) : '';
    }
    info() {
      const entry = mockFiles.get(this.uri);
      return { exists: Boolean(entry), size: entry?.size ?? 0, uri: this.uri };
    }
    async base64() {
      return mockFiles.get(this.uri)?.content ?? '';
    }
    async copy(dest: MockFile) {
      const src = mockFiles.get(this.uri);
      if (!src) throw new Error(`Missing source ${this.uri}`);
      mockFiles.set(dest.uri, { ...src });
    }
    delete() {
      mockFiles.delete(this.uri);
    }
  }

  return {
    Paths: {
      document: 'file:///app_docs',
      cache: 'file:///app_cache',
    },
    Directory: MockDirectory,
    File: MockFile,
  };
});

// Minimal SQLite store backing scans, scan_pages, and app_settings
const scanRows: Record<string, any> = {};
const pageRows: any[] = [];
const settingsRows: Record<string, string> = {};

jest.mock('expo-sqlite', () => {
  const mockDb = {
    execAsync: jest.fn().mockResolvedValue(undefined),
    withExclusiveTransactionAsync: jest.fn(async (cb: (txn: any) => Promise<void>) => {
      await cb(mockDb);
    }),
    runAsync: jest.fn(async (sql: string, ...args: any[]) => {
      if (sql.startsWith('INSERT INTO scans')) {
        const [
          id,
          name,
          type,
          original_image_path,
          processed_image_path,
          created_at,
          updated_at,
          page_count,
          description,
          filter,
          corners_json,
        ] = args;
        scanRows[id] = {
          id,
          name,
          type,
          original_image_path,
          processed_image_path,
          created_at,
          updated_at,
          page_count,
          description,
          filter,
          corners_json,
        };
        return { changes: 1, lastInsertRowId: 1 };
      }
      if (sql.startsWith('INSERT INTO scan_pages')) {
        const [
          id,
          scan_id,
          page_index,
          original_uri,
          processed_uri,
          corners_json,
          filter,
          rotation,
          width,
          height,
        ] = args;
        pageRows.push({
          id,
          scan_id,
          page_index,
          original_uri,
          processed_uri,
          corners_json,
          filter,
          rotation,
          width,
          height,
        });
        return { changes: 1, lastInsertRowId: 1 };
      }
      if (sql.startsWith('UPDATE scans SET name = ?, description = ?')) {
        const [name, description, updated_at, id] = args;
        if (scanRows[id]) {
          scanRows[id].name = name;
          scanRows[id].description = description;
          scanRows[id].updated_at = updated_at;
          return { changes: 1 };
        }
        return { changes: 0 };
      }
      if (sql.startsWith('UPDATE scans SET name = ?, updated_at = ?')) {
        const [name, updated_at, id] = args;
        if (scanRows[id]) {
          scanRows[id].name = name;
          scanRows[id].updated_at = updated_at;
          return { changes: 1 };
        }
        return { changes: 0 };
      }
      if (sql.startsWith('UPDATE scans SET page_count = ?')) {
        const [page_count, updated_at, id] = args;
        if (scanRows[id]) {
          scanRows[id].page_count = page_count;
          scanRows[id].updated_at = updated_at;
        }
        return { changes: 1 };
      }
      if (sql.startsWith('DELETE FROM scans')) {
        const [id] = args;
        const existed = Boolean(scanRows[id]);
        delete scanRows[id];
        return { changes: existed ? 1 : 0 };
      }
      if (sql.startsWith('INSERT OR REPLACE INTO app_settings')) {
        const [key, value] = args;
        settingsRows[key] = value;
        return { changes: 1 };
      }
      return { changes: 0 };
    }),
    getAllAsync: jest.fn(async (sql: string, ...args: any[]) => {
      if (sql.includes('GROUP BY type')) {
        const docs = Object.values(scanRows).filter((r) => r.type === 'document').length;
        const objs = Object.values(scanRows).filter((r) => r.type === 'object').length;
        return [
          { type: 'document', count: docs },
          { type: 'object', count: objs },
        ];
      }
      if (sql.includes('FROM scan_pages')) {
        const [scanId] = args;
        return pageRows
          .filter((p) => p.scan_id === scanId)
          .sort((a, b) => a.page_index - b.page_index);
      }
      let rows = Object.values(scanRows);
      if (sql.includes('type = ?')) {
        const typeVal = args[0];
        rows = rows.filter((r) => r.type === typeVal);
      }
      if (sql.includes('LOWER(name) LIKE ?')) {
        const pattern = String(args[args.length - 1]).replace(/%/g, '');
        rows = rows.filter(
          (r) =>
            r.name.toLowerCase().includes(pattern) ||
            r.description.toLowerCase().includes(pattern)
        );
      }
      rows.sort((a, b) =>
        sql.includes('ASC') ? a.created_at - b.created_at : b.created_at - a.created_at
      );
      return rows;
    }),
    getFirstAsync: jest.fn(async (sql: string, ...args: any[]) => {
      if (sql.includes('FROM app_settings')) {
        const val = settingsRows[args[0]];
        return val ? { value: val } : null;
      }
      return scanRows[args[0]] ?? null;
    }),
  };
  return {
    openDatabaseAsync: jest.fn().mockResolvedValue(mockDb),
  };
});

const mockPrintToFileAsync = jest.fn();
jest.mock('expo-print', () => ({
  printToFileAsync: (opts: unknown) => mockPrintToFileAsync(opts),
}));

jest.mock('expo-sharing', () => ({
  isAvailableAsync: jest.fn().mockResolvedValue(true),
  shareAsync: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('expo-image-manipulator', () => ({
  ImageManipulator: {
    manipulate: jest.fn(() => {
      throw new Error('fallback to direct base64 in unit test');
    }),
  },
  SaveFormat: { JPEG: 'jpeg', PNG: 'png' },
}));

describe('storageService & pdfService', () => {
  beforeEach(() => {
    jest
      .spyOn(Image, 'getSize')
      .mockImplementation((_uri, success) => success(320, 240));
    mockFiles.clear();
    mockDeletedDirs.length = 0;
    for (const k of Object.keys(scanRows)) delete scanRows[k];
    pageRows.length = 0;
    for (const k of Object.keys(settingsRows)) delete settingsRows[k];
    mockPrintToFileAsync.mockReset();

    mockFiles.set('file:///tmp/doc1.jpg', { content: 'RkFLRV9KUEdfMQ==', size: 2048 });
    mockFiles.set('file:///tmp/doc2.jpg', { content: 'RkFLRV9KUEdfMg==', size: 3072 });
    mockFiles.set('file:///tmp/obj1.jpg', { content: 'RkFLRV9PQko=', size: 4096 });
  });

  it('creates, queries, renames, appends pages to, and deletes scans with file cleanup', async () => {
    const doc = await createScan({
      name: 'Tax Invoice 2026',
      type: 'document',
      originalImagePath: 'file:///tmp/doc1.jpg',
      processedImagePath: 'file:///tmp/doc1.jpg',
      filter: 'enhanced',
    });

    const obj = await createScan({
      name: 'Sony Headphones',
      type: 'object',
      originalImagePath: 'file:///tmp/obj1.jpg',
      processedImagePath: 'file:///tmp/obj1.jpg',
      description: 'WH-1000XM5 black case',
    });

    expect(doc.pageCount).toBe(1);
    expect(obj.type).toBe('object');

    const all = await listScans({ filter: 'all' });
    expect(all).toHaveLength(2);

    const searchObj = await listScans({ search: 'WH-1000XM5' });
    expect(searchObj).toHaveLength(1);
    expect(searchObj[0].id).toBe(obj.id);

    const renamed = await renameScan(doc.id, 'Updated Tax Invoice');
    expect(renamed?.name).toBe('Updated Tax Invoice');

    const appended = await appendPageToScan(doc.id, {
      originalUri: 'file:///tmp/doc2.jpg',
      processedUri: 'file:///tmp/doc2.jpg',
      corners: null,
      filter: 'enhanced',
    });
    expect(appended?.pageCount).toBe(2);
    expect(appended?.pages).toHaveLength(2);

    const counts = await getScanCounts();
    expect(counts.totalDocuments).toBe(1);
    expect(counts.totalObjects).toBe(1);

    const deleted = await deleteScan(doc.id);
    expect(deleted).toBe(true);
    expect(await getScanById(doc.id)).toBeNull();
    expect(mockDeletedDirs.some((d) => d.includes(doc.id))).toBe(true);
  });

  it('persists and loads app settings', async () => {
    const initial = await getAppSettings();
    expect(initial.autoCaptureEnabled).toBe(true);

    await saveAppSettings({
      autoCaptureEnabled: false,
      defaultFilter: 'bw',
      hapticsEnabled: false,
    });
    const loaded = await getAppSettings();
    expect(loaded).toEqual({
      autoCaptureEnabled: false,
      defaultFilter: 'bw',
      hapticsEnabled: false,
    });
  });

  it('generates multi-page PDF with embedded page images and rejects missing files', async () => {
    mockPrintToFileAsync.mockImplementationOnce(async ({ html }: { html: string }) => {
      expect(html).toContain('data:image/jpeg;base64,RkFLRV9KUEdfMQ==');
      expect(html).toContain('data:image/jpeg;base64,RkFLRV9KUEdfMg==');
      mockFiles.set('file:///tmp/print_out.pdf', {
        content: 'JVBERi0xLjQ=',
        size: 10240,
      });
      return { uri: 'file:///tmp/print_out.pdf' };
    });

    const pdf = await generateDocumentPdf({
      title: 'My Invoice',
      pageUris: ['file:///tmp/doc1.jpg', 'file:///tmp/doc2.jpg'],
    });

    expect(pdf.pageCount).toBe(2);
    expect(pdf.fileName).toBe('My_Invoice.pdf');
    expect(pdf.fileSizeBytes).toBe(10240);

    await expect(
      generateDocumentPdf({
        title: 'Broken',
        pageUris: ['file:///tmp/nonexistent.jpg'],
      })
    ).rejects.toThrow(/missing on disk/i);

    await expect(
      generateDocumentPdf({
        title: 'Empty',
        pageUris: [],
      })
    ).rejects.toThrow(/at least one scanned page/i);

    mockPrintToFileAsync.mockImplementationOnce(async () => {
      mockFiles.set('file:///tmp/empty_out.pdf', {
        content: '',
        size: 0,
      });
      return { uri: 'file:///tmp/empty_out.pdf' };
    });

    await expect(
      generateDocumentPdf({
        title: 'ZeroByte',
        pageUris: ['file:///tmp/doc1.jpg'],
      })
    ).rejects.toThrow(/empty or missing/i);
  });
});
