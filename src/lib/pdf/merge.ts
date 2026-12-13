"use client";

import { getReadablePdfError, getTotalBytes } from "@/lib/file-utils";
import { compressPdfBytesToTarget } from "@/lib/pdf/compress";
import { isCompressionAbortedError, throwIfAborted } from "@/lib/pdf/target-size";
import { yieldToMainThread } from "@/lib/pdf/zip";

export interface MergePdfOptions {
  maxTargetBytes?: number;
}

export interface MergePdfResult {
  blob: Blob;
  filename: string;
  totalInputBytes: number;
  mergedRawBytes: number;
  finalBytes: number;
  targetBytes: number | null;
  reachedTarget: boolean;
  alreadyUnderTarget: boolean;
  isRasterized: boolean;
  selectedDpi: number | null;
  selectedQuality: number | null;
}

export async function mergePdfFiles(
  files: File[],
  options?: MergePdfOptions,
  onProgress?: (percent: number, status: string) => void,
  signal?: AbortSignal
): Promise<MergePdfResult> {
  if (files.length < 2) {
    throw new Error("Tambahkan minimal 2 file PDF untuk digabungkan.");
  }

  const maxTargetBytes = options?.maxTargetBytes;
  if (maxTargetBytes !== undefined && (!Number.isFinite(maxTargetBytes) || maxTargetBytes <= 0)) {
    throw new Error("Batas ukuran keluaran harus lebih besar dari 0.");
  }

  throwIfAborted(signal);
  const { PDFDocument } = await import("pdf-lib");
  const merged = await PDFDocument.create();
  const hasLimit = typeof maxTargetBytes === "number" && maxTargetBytes > 0;
  const mergeProgressSpan = hasLimit ? 40 : 90;

  for (let i = 0; i < files.length; i++) {
    throwIfAborted(signal);
    const file = files[i];
    onProgress?.(
      Math.round((i / files.length) * mergeProgressSpan),
      `Membaca file ${i + 1} dari ${files.length}: ${file.name}`
    );
    await yieldToMainThread();

    try {
      const bytes = await file.arrayBuffer();
      const sourceDoc = await PDFDocument.load(bytes);
      const indices = sourceDoc.getPageIndices();
      const copiedPages = await merged.copyPages(sourceDoc, indices);
      for (const page of copiedPages) {
        merged.addPage(page);
      }
    } catch (error) {
      if (isCompressionAbortedError(error)) {
        throw error;
      }
      throw new Error(`${file.name}: ${getReadablePdfError(error)}`);
    }
  }

  throwIfAborted(signal);
  onProgress?.(hasLimit ? 43 : 95, "Menyusun dokumen gabungan...");
  await yieldToMainThread();
  const mergedBytes = await merged.save();
  const totalInputBytes = getTotalBytes(files);
  const mergedRawBytes = mergedBytes.byteLength;

  if (!hasLimit) {
    onProgress?.(100, "Selesai");
    return {
      blob: new Blob([new Uint8Array(mergedBytes)], { type: "application/pdf" }),
      filename: "gabungan.pdf",
      totalInputBytes,
      mergedRawBytes,
      finalBytes: mergedRawBytes,
      targetBytes: null,
      reachedTarget: true,
      alreadyUnderTarget: true,
      isRasterized: false,
      selectedDpi: null,
      selectedQuality: null,
    };
  }

  if (mergedRawBytes <= maxTargetBytes) {
    onProgress?.(100, "Selesai");
    return {
      blob: new Blob([new Uint8Array(mergedBytes)], { type: "application/pdf" }),
      filename: "gabungan.pdf",
      totalInputBytes,
      mergedRawBytes,
      finalBytes: mergedRawBytes,
      targetBytes: maxTargetBytes,
      reachedTarget: true,
      alreadyUnderTarget: true,
      isRasterized: false,
      selectedDpi: null,
      selectedQuality: null,
    };
  }

  const targetRes = await compressPdfBytesToTarget(
    mergedBytes,
    maxTargetBytes,
    (pct, status) => {
      onProgress?.(Math.min(99, 45 + Math.round((pct / 100) * 55)), status);
    },
    signal,
    "Kompresi gabungan"
  );

  onProgress?.(100, "Selesai");
  return {
    blob: new Blob([new Uint8Array(targetRes.bytes)], { type: "application/pdf" }),
    filename: "gabungan.pdf",
    totalInputBytes,
    mergedRawBytes,
    finalBytes: targetRes.bytes.byteLength,
    targetBytes: maxTargetBytes,
    reachedTarget: targetRes.reachedTarget,
    alreadyUnderTarget: false,
    isRasterized: targetRes.isRasterized,
    selectedDpi: targetRes.selectedDpi,
    selectedQuality: targetRes.selectedQuality,
  };
}
