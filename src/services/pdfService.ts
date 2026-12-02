import { Directory, File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Image } from 'react-native';

export interface GeneratedPdfResult {
  uri: string;
  fileName: string;
  pageCount: number;
  fileSizeBytes: number;
}

const PDF_PAGE_WIDTH_PT = 612;
const PDF_PAGE_HEIGHT_PT = 792;
const PDF_PAGE_MARGIN_PT = 18;
const PDF_CONTENT_WIDTH_PT = PDF_PAGE_WIDTH_PT - PDF_PAGE_MARGIN_PT * 2;
const PDF_CONTENT_HEIGHT_PT = PDF_PAGE_HEIGHT_PT - PDF_PAGE_MARGIN_PT * 2;
const MAX_PDF_IMAGE_DIMENSION = 1240;

function sanitizePdfFileName(title: string): string {
  const cleaned = title
    .trim()
    .replace(/[^a-zA-Z0-9_\-\s]/g, '')
    .replace(/\s+/g, '_');
  return cleaned.length > 0 ? `${cleaned}.pdf` : `ScanSense_${Date.now()}.pdf`;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function normalizeLocalUri(uri: string): string {
  const trimmed = uri.trim();
  if (trimmed.startsWith('/')) {
    return `file://${trimmed}`;
  }
  return trimmed;
}

function getDimensionsSafe(
  uri: string
): Promise<{ width: number; height: number } | null> {
  return new Promise((resolve) => {
    Image.getSize(
      uri,
      (width, height) => resolve({ width, height }),
      () => resolve(null)
    );
  });
}

/**
 * Downscales large camera photos before base64 embedding so Android WebView
 * print rendering does not fail or stall on multi-megabyte data URLs.
 */
async function readOptimizedPageDataUri(uri: string): Promise<string> {
  const normalizedUri = normalizeLocalUri(uri);
  const sourceFile = new File(normalizedUri);
  if (!sourceFile.exists) {
    throw new Error('One or more scanned page images are missing on disk.');
  }

  let tempUri: string | null = null;
  try {
    const dims = await getDimensionsSafe(normalizedUri);
    const context = ImageManipulator.manipulate(normalizedUri);

    if (dims && Math.max(dims.width, dims.height) > MAX_PDF_IMAGE_DIMENSION) {
      if (dims.width >= dims.height) {
        context.resize({ width: MAX_PDF_IMAGE_DIMENSION });
      } else {
        context.resize({ height: MAX_PDF_IMAGE_DIMENSION });
      }
    }

    const rendered = await context.renderAsync();
    const saved = await rendered.saveAsync({
      format: SaveFormat.JPEG,
      compress: 0.8,
    });
    tempUri = saved.uri;

    const tempFile = new File(saved.uri);
    if (tempFile.exists) {
      const base64 = await tempFile.base64();
      if (base64.length > 0) {
        return `data:image/jpeg;base64,${base64}`;
      }
    }
  } catch {
    // Fall back to direct read if ImageManipulator is unavailable in tests or edge formats
  } finally {
    if (tempUri && tempUri !== normalizedUri) {
      try {
        const cleanup = new File(tempUri);
        if (cleanup.exists) {
          cleanup.delete();
        }
      } catch {
        // Ignore cleanup errors
      }
    }
  }

  const base64 = await sourceFile.base64();
  if (!base64) {
    throw new Error('Scanned page image is empty or unreadable.');
  }
  const ext = sourceFile.extension.toLowerCase() === '.png' ? 'png' : 'jpeg';
  return `data:image/${ext};base64,${base64}`;
}

export async function generateDocumentPdf(params: {
  title: string;
  pageUris: string[];
}): Promise<GeneratedPdfResult> {
  const validUris = params.pageUris
    .map((u) => (typeof u === 'string' ? u.trim() : ''))
    .filter((u) => u.length > 0);

  if (validUris.length === 0) {
    throw new Error('At least one scanned page is required to generate a PDF.');
  }

  const dataUris: string[] = [];
  for (const uri of validUris) {
    dataUris.push(await readOptimizedPageDataUri(uri));
  }

  const safeTitle = escapeHtml(params.title || 'ScanSense Document');
  const pagesHtml = dataUris
    .map(
      (src, index) => `
      <div class="page">
        <img src="${src}" alt="Page ${index + 1}" />
      </div>`
    )
    .join('\n');

  const html = `<!DOCTYPE html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>${safeTitle}</title>
    <style>
      @page {
        size: ${PDF_PAGE_WIDTH_PT}pt ${PDF_PAGE_HEIGHT_PT}pt;
        margin: ${PDF_PAGE_MARGIN_PT}pt;
      }
      * {
        box-sizing: border-box;
      }
      html, body {
        margin: 0;
        padding: 0;
        background-color: #ffffff;
      }
      .page {
        width: ${PDF_CONTENT_WIDTH_PT}pt;
        height: ${PDF_CONTENT_HEIGHT_PT}pt;
        display: flex;
        align-items: center;
        justify-content: center;
        page-break-after: always;
        break-after: page;
        overflow: hidden;
        background-color: #ffffff;
      }
      .page:last-child {
        page-break-after: auto;
        break-after: auto;
      }
      img {
        max-width: 100%;
        max-height: 100%;
        width: auto;
        height: auto;
        object-fit: contain;
        display: block;
      }
    </style>
  </head>
  <body>
    ${pagesHtml}
  </body>
</html>`;

  const printResult = await Print.printToFileAsync({
    html,
    width: PDF_PAGE_WIDTH_PT,
    height: PDF_PAGE_HEIGHT_PT,
    base64: false,
  });

  if (!printResult?.uri) {
    throw new Error('PDF generation did not return an output file.');
  }

  const generatedPdf = new File(normalizeLocalUri(printResult.uri));
  const generatedInfo = generatedPdf.info();
  if (!generatedPdf.exists || !generatedInfo.size || generatedInfo.size <= 0) {
    throw new Error('Generated PDF file is empty or missing.');
  }

  const exportDir = new Directory(Paths.cache, 'scansense_exports');
  if (!exportDir.exists) {
    exportDir.create({ intermediates: true, idempotent: true });
  }

  const fileName = sanitizePdfFileName(params.title);
  const targetPdf = new File(exportDir, fileName);

  if (targetPdf.exists) {
    try {
      targetPdf.delete();
    } catch {
      // Ignore stale file delete error before overwrite
    }
  }

  await generatedPdf.copy(targetPdf, { overwrite: true });

  const targetInfo = targetPdf.info();
  if (!targetPdf.exists || !targetInfo.size || targetInfo.size <= 0) {
    throw new Error('PDF export file could not be saved to cache storage.');
  }

  // Clean up temporary print file if distinct
  try {
    if (generatedPdf.uri !== targetPdf.uri && generatedPdf.exists) {
      generatedPdf.delete();
    }
  } catch {
    // Ignore cleanup errors
  }

  return {
    uri: targetPdf.uri,
    fileName,
    pageCount: dataUris.length,
    fileSizeBytes: targetInfo.size,
  };
}

export async function shareFileUri(
  uri: string,
  options: { mimeType: string; uti: string; dialogTitle?: string }
): Promise<void> {
  const normalizedUri = normalizeLocalUri(uri);
  const file = new File(normalizedUri);
  const info = file.info();
  if (!file.exists || (info.size !== undefined && info.size <= 0)) {
    throw new Error('The file to export could not be found or is empty.');
  }
  const available = await Sharing.isAvailableAsync();
  if (!available) {
    throw new Error('System sharing is unavailable on this device.');
  }
  await Sharing.shareAsync(normalizedUri, {
    mimeType: options.mimeType,
    UTI: options.uti,
    dialogTitle: options.dialogTitle,
  });
}
