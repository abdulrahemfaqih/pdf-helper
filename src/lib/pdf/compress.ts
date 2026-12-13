"use client";

import type { PDFDocumentProxy } from "pdfjs-dist";
import type { ResultFileMetric } from "@/components/shared/result-state";
import {
  formatBytes,
  getReadablePdfError,
  stripFileExtension,
} from "@/lib/file-utils";
import { disposePdfDocument, loadPdfJsDocument } from "@/lib/pdf/pdfjs-worker";
import {
  type TargetSizeResult,
  findBestTargetPdf,
  isCompressionAbortedError,
  throwIfAborted,
} from "@/lib/pdf/target-size";
import { createZipBlob, yieldToMainThread } from "@/lib/pdf/zip";

export type CompressionLevel = "light" | "recommended" | "extreme";
export type CompressionMode = CompressionLevel | "target";

export interface CompressPdfOptions {
  mode: CompressionMode;
  targetBytes?: number;
}

export interface CompressPdfResult {
  blob: Blob;
  filename: string;
  metrics: ResultFileMetric[];
  totalBeforeBytes: number;
  totalAfterBytes: number;
  anyRasterized: boolean;
  anyTargetMissed: boolean;
  targetBytes: number | null;
}

const RASTER_PRESETS: Record<
  Exclude<CompressionLevel, "light">,
  { dpi: number; jpegQuality: number }
> = {
  recommended: { dpi: 115, jpegQuality: 0.72 },
  extreme: { dpi: 80, jpegQuality: 0.44 },
};

// Limit total cached RGBA canvas pixels per DPI (~144 MB max RAM) to stay safe on huge PDFs.
const MAX_CACHED_CANVAS_PIXELS = 36_000_000;

interface CachedDpiPage {
  canvas: HTMLCanvasElement;
  baseWidth: number;
  baseHeight: number;
}

/** Rewrites PDF using object streams without rasterizing text/vector content. */
export async function optimizePdfBytesWithoutRaster(
  originalBytes: Uint8Array,
  signal?: AbortSignal
): Promise<Uint8Array> {
  throwIfAborted(signal);
  const { PDFDocument } = await import("pdf-lib");
  const pdfDoc = await PDFDocument.load(originalBytes);
  throwIfAborted(signal);
  const saved = await pdfDoc.save({
    useObjectStreams: true,
    addDefaultPage: false,
    objectsPerTick: 50,
  });
  return saved.byteLength < originalBytes.byteLength ? saved : originalBytes;
}

function clearCanvas(canvas: HTMLCanvasElement): void {
  canvas.width = 0;
  canvas.height = 0;
}

async function canvasToJpegBytes(
  canvas: HTMLCanvasElement,
  quality: number
): Promise<Uint8Array> {
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/jpeg", quality)
  );
  if (!blob) {
    throw new Error("Gagal mengonversi halaman ke JPEG.");
  }
  return new Uint8Array(await blob.arrayBuffer());
}

async function renderPageCanvas(
  pdfDoc: PDFDocumentProxy,
  pageNum: number,
  dpi: number,
  signal?: AbortSignal
): Promise<CachedDpiPage> {
  throwIfAborted(signal);
  const page = await pdfDoc.getPage(pageNum);
  const baseViewport = page.getViewport({ scale: 1 });
  const renderViewport = page.getViewport({ scale: dpi / 72 });

  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.floor(renderViewport.width));
  canvas.height = Math.max(1, Math.floor(renderViewport.height));

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    clearCanvas(canvas);
    page.cleanup();
    throw new Error("Browser gagal membuat kanvas kompresi.");
  }

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  try {
    await page.render({
      canvas,
      viewport: renderViewport,
    }).promise;
  } catch (err) {
    clearCanvas(canvas);
    page.cleanup();
    throw err;
  }

  page.cleanup();
  return {
    canvas,
    baseWidth: baseViewport.width,
    baseHeight: baseViewport.height,
  };
}

async function buildRasterPdfFromCanvases(
  pages: CachedDpiPage[],
  quality: number,
  signal?: AbortSignal
): Promise<Uint8Array> {
  const { PDFDocument } = await import("pdf-lib");
  const outDoc = await PDFDocument.create();

  for (const item of pages) {
    throwIfAborted(signal);
    await yieldToMainThread();
    const jpgBytes = await canvasToJpegBytes(item.canvas, quality);
    const embedded = await outDoc.embedJpg(jpgBytes);
    const outPage = outDoc.addPage([item.baseWidth, item.baseHeight]);
    outPage.drawImage(embedded, {
      x: 0,
      y: 0,
      width: item.baseWidth,
      height: item.baseHeight,
    });
  }

  throwIfAborted(signal);
  return outDoc.save({ useObjectStreams: true });
}

async function renderPdfAtDpiAndQuality(
  pdfDoc: PDFDocumentProxy,
  dpi: number,
  quality: number,
  onPageProgress?: (pageNum: number, totalPages: number) => void,
  signal?: AbortSignal
): Promise<Uint8Array> {
  const { PDFDocument } = await import("pdf-lib");
  const outDoc = await PDFDocument.create();
  const totalPages = pdfDoc.numPages;

  for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
    throwIfAborted(signal);
    onPageProgress?.(pageNum, totalPages);
    await yieldToMainThread();

    const rendered = await renderPageCanvas(pdfDoc, pageNum, dpi, signal);
    let jpgBytes: Uint8Array;
    try {
      jpgBytes = await canvasToJpegBytes(rendered.canvas, quality);
    } finally {
      clearCanvas(rendered.canvas);
    }

    const embedded = await outDoc.embedJpg(jpgBytes);
    const outPage = outDoc.addPage([rendered.baseWidth, rendered.baseHeight]);
    outPage.drawImage(embedded, {
      x: 0,
      y: 0,
      width: rendered.baseWidth,
      height: rendered.baseHeight,
    });
  }

  throwIfAborted(signal);
  return outDoc.save({ useObjectStreams: true });
}

async function canCacheDpiPages(
  pdfDoc: PDFDocumentProxy,
  dpi: number
): Promise<boolean> {
  const scale = dpi / 72;
  let totalPixels = 0;
  for (let p = 1; p <= pdfDoc.numPages; p++) {
    const page = await pdfDoc.getPage(p);
    const vp = page.getViewport({ scale });
    totalPixels += Math.floor(vp.width) * Math.floor(vp.height);
    page.cleanup();
    if (totalPixels > MAX_CACHED_CANVAS_PIXELS) {
      return false;
    }
  }
  return true;
}

/**
 * Compresses PDF bytes down to an exact byte ceiling using the layered engine:
 * original <= target -> non-raster structural optimize -> DPI [150,120,96,72] + JPEG [0.35..0.85].
 */
export async function compressPdfBytesToTarget(
  originalBytes: Uint8Array,
  targetBytes: number,
  onProgress?: (percent: number, status: string) => void,
  signal?: AbortSignal,
  labelPrefix?: string
): Promise<TargetSizeResult> {
  let sharedPdfDoc: PDFDocumentProxy | null = null;
  const dpiCanvasCache = new Map<number, CachedDpiPage[]>();
  const prefix = labelPrefix ? `${labelPrefix}: ` : "";

  const releaseCacheForDpi = (dpi: number) => {
    const cached = dpiCanvasCache.get(dpi);
    if (cached) {
      for (const page of cached) {
        clearCanvas(page.canvas);
      }
      dpiCanvasCache.delete(dpi);
    }
  };

  try {
    return await findBestTargetPdf(
      originalBytes,
      targetBytes,
      {
        optimizeWithoutRaster: (innerSignal) =>
          optimizePdfBytesWithoutRaster(originalBytes, innerSignal),
        renderAtDpiAndQuality: async (dpi, quality, innerSignal) => {
          throwIfAborted(innerSignal);
          if (!sharedPdfDoc) {
            sharedPdfDoc = await loadPdfJsDocument(originalBytes);
          }

          let cachedPages = dpiCanvasCache.get(dpi);
          if (!cachedPages && (await canCacheDpiPages(sharedPdfDoc, dpi))) {
            const pages: CachedDpiPage[] = [];
            try {
              for (let p = 1; p <= sharedPdfDoc.numPages; p++) {
                throwIfAborted(innerSignal);
                onProgress?.(
                  15,
                  `${prefix}Merender ${dpi} DPI halaman ${p}/${sharedPdfDoc.numPages}...`
                );
                await yieldToMainThread();
                pages.push(
                  await renderPageCanvas(sharedPdfDoc, p, dpi, innerSignal)
                );
              }
              dpiCanvasCache.set(dpi, pages);
              cachedPages = pages;
            } catch (err) {
              for (const created of pages) {
                clearCanvas(created.canvas);
              }
              throw err;
            }
          }

          if (cachedPages) {
            return buildRasterPdfFromCanvases(cachedPages, quality, innerSignal);
          }

          return renderPdfAtDpiAndQuality(
            sharedPdfDoc,
            dpi,
            quality,
            undefined,
            innerSignal
          );
        },
        releaseDpiResources: releaseCacheForDpi,
        onProgress: (info) => {
          onProgress?.(info.percent, `${prefix}${info.status}`);
        },
      },
      signal
    );
  } finally {
    for (const dpi of Array.from(dpiCanvasCache.keys())) {
      releaseCacheForDpi(dpi);
    }
    if (sharedPdfDoc) {
      await disposePdfDocument(sharedPdfDoc);
    }
  }
}

async function compressSingleRasterPreset(
  file: File,
  preset: { dpi: number; jpegQuality: number },
  onPageProgress: (pageIdx: number, pageCount: number) => void,
  signal?: AbortSignal
): Promise<Uint8Array> {
  const pdfDoc = await loadPdfJsDocument(file);
  try {
    return await renderPdfAtDpiAndQuality(
      pdfDoc,
      preset.dpi,
      preset.jpegQuality,
      onPageProgress,
      signal
    );
  } finally {
    await disposePdfDocument(pdfDoc);
  }
}

function buildTargetMetricNote(res: TargetSizeResult): {
  note: string;
  statusTone: ResultFileMetric["statusTone"];
} {
  if (res.strategy === "original") {
    return {
      note: `Sudah di bawah target ${formatBytes(res.targetBytes)} (file asli).`,
      statusTone: "success",
    };
  }
  if (!res.isRasterized && res.reachedTarget) {
    return {
      note: "Target tercapai tanpa rasterisasi (teks tetap dapat diseleksi).",
      statusTone: "success",
    };
  }
  if (res.reachedTarget && res.selectedDpi && res.selectedQuality !== null) {
    return {
      note: `Target tercapai (${res.selectedDpi} DPI, kualitas ${Math.round(res.selectedQuality * 100)}%) — halaman dirasterisasi.`,
      statusTone: "success",
    };
  }
  if (res.isRasterized) {
    return {
      note: `Target ${formatBytes(res.targetBytes)} belum tercapai — hasil terkecil diberikan (${res.selectedDpi ?? 72} DPI, teks dirasterisasi).`,
      statusTone: "warning",
    };
  }
  return {
    note: `Target ${formatBytes(res.targetBytes)} belum tercapai — hasil terkecil tanpa rasterisasi diberikan.`,
    statusTone: "warning",
  };
}

export async function compressPdfFiles(
  files: File[],
  options: CompressPdfOptions,
  onProgress?: (percent: number, status: string) => void,
  signal?: AbortSignal
): Promise<CompressPdfResult> {
  if (files.length === 0) {
    throw new Error("Tambahkan minimal 1 file PDF untuk dikompres.");
  }

  if (
    options.mode === "target" &&
    (!options.targetBytes || options.targetBytes <= 0)
  ) {
    throw new Error("Masukkan target ukuran file yang valid.");
  }

  const outputs: Array<{ filename: string; bytes: Uint8Array }> = [];
  const metrics: ResultFileMetric[] = [];
  let totalBeforeBytes = 0;
  let totalAfterBytes = 0;
  let anyRasterized = false;
  let anyTargetMissed = false;

  for (let i = 0; i < files.length; i++) {
    throwIfAborted(signal);

    const file = files[i];
    const baseSliceStart = (i / files.length) * 90;
    const baseSliceSpan = 90 / files.length;

    let compressedBytes: Uint8Array;
    let metricNote: string | undefined;
    let statusTone: ResultFileMetric["statusTone"] = "neutral";

    try {
      if (options.mode === "target") {
        const originalBytes = new Uint8Array(await file.arrayBuffer());
        const targetResult = await compressPdfBytesToTarget(
          originalBytes,
          options.targetBytes!,
          (pct, status) => {
            const overallPct = baseSliceStart + (pct / 100) * baseSliceSpan;
            onProgress?.(Math.round(overallPct), status);
          },
          signal,
          files.length > 1 ? `${file.name} (${i + 1}/${files.length})` : file.name
        );

        compressedBytes = targetResult.bytes;
        if (targetResult.isRasterized) anyRasterized = true;
        if (!targetResult.reachedTarget) anyTargetMissed = true;
        const formatted = buildTargetMetricNote(targetResult);
        metricNote = formatted.note;
        statusTone = formatted.statusTone;
      } else if (options.mode === "light") {
        onProgress?.(
          Math.round(baseSliceStart),
          `Mengoptimalkan ${file.name} (${i + 1}/${files.length})...`
        );
        await yieldToMainThread();
        const originalBytes = new Uint8Array(await file.arrayBuffer());
        compressedBytes = await optimizePdfBytesWithoutRaster(
          originalBytes,
          signal
        );
        metricNote = "Optimasi struktur tanpa rasterisasi (teks tetap vektor).";
      } else {
        const preset = RASTER_PRESETS[options.mode];
        compressedBytes = await compressSingleRasterPreset(
          file,
          preset,
          (pageNum, totalPages) => {
            const pct =
              baseSliceStart + ((pageNum - 1) / totalPages) * baseSliceSpan;
            onProgress?.(
              Math.round(pct),
              `Mengompres ${file.name}: halaman ${pageNum} dari ${totalPages}...`
            );
          },
          signal
        );
        anyRasterized = true;
        metricNote = `Dirasterisasi (${preset.dpi} DPI, teks tidak dapat diseleksi).`;
      }
    } catch (error) {
      if (isCompressionAbortedError(error)) {
        throw error;
      }
      throw new Error(`${file.name}: ${getReadablePdfError(error)}`);
    }

    const outName = `${stripFileExtension(file.name)}-kompres.pdf`;
    outputs.push({ filename: outName, bytes: compressedBytes });
    metrics.push({
      name: file.name,
      beforeBytes: file.size,
      afterBytes: compressedBytes.byteLength,
      note: metricNote,
      statusTone,
    });
    totalBeforeBytes += file.size;
    totalAfterBytes += compressedBytes.byteLength;
  }

  if (outputs.length === 1) {
    onProgress?.(100, "Selesai");
    return {
      blob: new Blob([new Uint8Array(outputs[0].bytes)], {
        type: "application/pdf",
      }),
      filename: outputs[0].filename,
      metrics,
      totalBeforeBytes,
      totalAfterBytes,
      anyRasterized,
      anyTargetMissed,
      targetBytes: options.mode === "target" ? (options.targetBytes ?? null) : null,
    };
  }

  throwIfAborted(signal);
  onProgress?.(92, "Mengemas file terkompresi ke ZIP...");
  const zipBlob = await createZipBlob(
    outputs.map((item) => ({ filename: item.filename, data: item.bytes })),
    (zipPct) => {
      onProgress?.(92 + Math.round(zipPct * 0.08), "Mengemas ke arsip ZIP...");
    }
  );
  onProgress?.(100, "Selesai");

  return {
    blob: zipBlob,
    filename: "pdf-terkompres.zip",
    metrics,
    totalBeforeBytes,
    totalAfterBytes,
    anyRasterized,
    anyTargetMissed,
    targetBytes: options.mode === "target" ? (options.targetBytes ?? null) : null,
  };
}
