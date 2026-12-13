"use client";

import type { ResultFileMetric } from "@/components/shared/result-state";
import { formatBytes, stripFileExtension } from "@/lib/file-utils";
import {
  type PhotoMimeType,
  decodePhotoWithExif,
  inferPhotoMime,
  mimeToPhotoExt,
  renderBitmapToPhotoBlob,
} from "@/lib/image/image-io";
import { throwIfAborted } from "@/lib/pdf/target-size";
import { createZipBlob, yieldToMainThread } from "@/lib/pdf/zip";

export type CompressPhotoMode = "target" | "quality";

export interface CompressPhotoOptions {
  mode: CompressPhotoMode;
  targetBytes?: number;
  allowDownscale: boolean;
  qualityPercent: number; // 10..100 for quality slider mode
}

export interface CompressPhotoResult {
  blob: Blob;
  filename: string;
  metrics: ResultFileMetric[];
  totalBeforeBytes: number;
  totalAfterBytes: number;
  anyTargetMissed: boolean;
}

const SCALE_STEPS = [1, 0.85, 0.72, 0.6, 0.5, 0.4, 0.3, 0.22] as const;
const MIN_QUALITY_PCT = 15;
const MAX_QUALITY_PCT = 92;

interface CompressedSinglePhoto {
  blob: Blob;
  reachedTarget: boolean;
  downscaledTo?: { width: number; height: number };
  qualityUsed?: number;
}

async function compressSinglePhotoToTarget(
  file: File,
  mimeType: PhotoMimeType,
  targetBytes: number,
  allowDownscale: boolean,
  signal?: AbortSignal
): Promise<CompressedSinglePhoto> {
  throwIfAborted(signal);
  if (file.size <= targetBytes) {
    return { blob: file, reachedTarget: true };
  }

  const bitmap = await decodePhotoWithExif(file);
  try {
    let smallest: { blob: Blob; downscaledTo?: { width: number; height: number }; qualityUsed?: number } = {
      blob: file,
    };

    const consider = (
      candidate: Blob,
      downscaledTo?: { width: number; height: number },
      qualityUsed?: number
    ) => {
      if (candidate.size < smallest.blob.size) {
        smallest = { blob: candidate, downscaledTo, qualityUsed };
      }
    };

    const scales = allowDownscale ? SCALE_STEPS : ([1] as const);
    const isLossy = mimeType === "image/jpeg" || mimeType === "image/webp";

    for (const scale of scales) {
      throwIfAborted(signal);
      await yieldToMainThread();

      const targetW = Math.max(16, Math.round(bitmap.width * scale));
      const targetH = Math.max(16, Math.round(bitmap.height * scale));
      const scaledDims = scale < 1 ? { width: targetW, height: targetH } : undefined;

      if (!isLossy) {
        const pngBlob = await renderBitmapToPhotoBlob(bitmap, {
          targetWidth: targetW,
          targetHeight: targetH,
          mimeType,
        });
        consider(pngBlob, scaledDims);
        if (pngBlob.size <= targetBytes) {
          return {
            blob: pngBlob,
            reachedTarget: true,
            downscaledTo: scaledDims,
          };
        }
        continue;
      }

      const minQ = MIN_QUALITY_PCT / 100;
      const minBlob = await renderBitmapToPhotoBlob(bitmap, {
        targetWidth: targetW,
        targetHeight: targetH,
        mimeType,
        quality: minQ,
      });
      consider(minBlob, scaledDims, minQ);

      if (minBlob.size > targetBytes) {
        continue;
      }

      throwIfAborted(signal);
      const maxQ = MAX_QUALITY_PCT / 100;
      const maxBlob = await renderBitmapToPhotoBlob(bitmap, {
        targetWidth: targetW,
        targetHeight: targetH,
        mimeType,
        quality: maxQ,
      });
      consider(maxBlob, scaledDims, maxQ);

      if (maxBlob.size <= targetBytes) {
        return {
          blob: maxBlob,
          reachedTarget: true,
          downscaledTo: scaledDims,
          qualityUsed: maxQ,
        };
      }

      let lo = MIN_QUALITY_PCT + 1;
      let hi = MAX_QUALITY_PCT - 1;
      let bestPassing = { blob: minBlob, quality: minQ };

      while (lo <= hi) {
        throwIfAborted(signal);
        const mid = Math.floor((lo + hi) / 2);
        const q = mid / 100;
        const cand = await renderBitmapToPhotoBlob(bitmap, {
          targetWidth: targetW,
          targetHeight: targetH,
          mimeType,
          quality: q,
        });
        consider(cand, scaledDims, q);

        if (cand.size <= targetBytes) {
          bestPassing = { blob: cand, quality: q };
          lo = mid + 1;
        } else {
          hi = mid - 1;
        }
      }

      return {
        blob: bestPassing.blob,
        reachedTarget: true,
        downscaledTo: scaledDims,
        qualityUsed: bestPassing.quality,
      };
    }

    return {
      blob: smallest.blob,
      reachedTarget: false,
      downscaledTo: smallest.downscaledTo,
      qualityUsed: smallest.qualityUsed,
    };
  } finally {
    bitmap.close();
  }
}

export async function compressPhotoFiles(
  files: File[],
  options: CompressPhotoOptions,
  onProgress?: (percent: number, status: string) => void,
  signal?: AbortSignal
): Promise<CompressPhotoResult> {
  if (files.length === 0) {
    throw new Error("Tambahkan minimal 1 foto untuk dikompres.");
  }

  if (
    options.mode === "target" &&
    (!options.targetBytes || options.targetBytes <= 0)
  ) {
    throw new Error("Masukkan target ukuran file yang valid.");
  }

  const outputs: Array<{ filename: string; blob: Blob }> = [];
  const metrics: ResultFileMetric[] = [];
  let totalBeforeBytes = 0;
  let totalAfterBytes = 0;
  let anyTargetMissed = false;

  for (let i = 0; i < files.length; i++) {
    throwIfAborted(signal);
    const file = files[i];
    const mimeType = inferPhotoMime(file);
    const ext = mimeToPhotoExt(mimeType);
    const outName = `${stripFileExtension(file.name)}-kompres.${ext}`;

    onProgress?.(
      Math.round((i / files.length) * 90),
      `Mengompres ${file.name} (${i + 1}/${files.length})...`
    );
    await yieldToMainThread();

    let outBlob: Blob;
    let note: string;
    let statusTone: ResultFileMetric["statusTone"] = "neutral";

    if (options.mode === "target") {
      const targetBytes = options.targetBytes!;
      const res = await compressSinglePhotoToTarget(
        file,
        mimeType,
        targetBytes,
        options.allowDownscale,
        signal
      );
      outBlob = res.blob;
      if (res.reachedTarget) {
        statusTone = "success";
        if (res.blob === file) {
          note = `Sudah di bawah target ${formatBytes(targetBytes)} (file asli).`;
        } else {
          const parts: string[] = ["Target tercapai"];
          if (res.qualityUsed) {
            parts.push(`kualitas ${Math.round(res.qualityUsed * 100)}%`);
          }
          if (res.downscaledTo) {
            parts.push(
              `dimensi disesuaikan ${res.downscaledTo.width}×${res.downscaledTo.height} px`
            );
          }
          note = parts.join(" • ");
        }
      } else {
        anyTargetMissed = true;
        statusTone = "warning";
        note =
          mimeType === "image/png" && !options.allowDownscale
            ? "Target belum tercapai (PNG lossless & penurunan dimensi dimatikan) — hasil terkecil diberikan."
            : "Target belum tercapai — hasil terkecil diberikan.";
      }
    } else {
      const bitmap = await decodePhotoWithExif(file);
      try {
        const q = Math.max(0.1, Math.min(1, options.qualityPercent / 100));
        outBlob = await renderBitmapToPhotoBlob(bitmap, {
          targetWidth: bitmap.width,
          targetHeight: bitmap.height,
          mimeType,
          quality: q,
        });
        note =
          mimeType === "image/png"
            ? "PNG menggunakan kompresi lossless (dimensi asli dipertahankan)."
            : `Dikompres dengan kualitas ${Math.round(q * 100)}%.`;
      } finally {
        bitmap.close();
      }
    }

    outputs.push({ filename: outName, blob: outBlob });
    metrics.push({
      name: file.name,
      beforeBytes: file.size,
      afterBytes: outBlob.size,
      note,
      statusTone,
    });
    totalBeforeBytes += file.size;
    totalAfterBytes += outBlob.size;
  }

  if (outputs.length === 1) {
    onProgress?.(100, "Selesai");
    return {
      blob: outputs[0].blob,
      filename: outputs[0].filename,
      metrics,
      totalBeforeBytes,
      totalAfterBytes,
      anyTargetMissed,
    };
  }

  throwIfAborted(signal);
  onProgress?.(92, "Mengemas foto terkompresi ke ZIP...");
  const zipBlob = await createZipBlob(
    outputs.map((item) => ({ filename: item.filename, data: item.blob })),
    (pct) => {
      onProgress?.(92 + Math.round(pct * 0.08), "Mengemas ke arsip ZIP...");
    }
  );
  onProgress?.(100, "Selesai");

  return {
    blob: zipBlob,
    filename: "foto-terkompres.zip",
    metrics,
    totalBeforeBytes,
    totalAfterBytes,
    anyTargetMissed,
  };
}
