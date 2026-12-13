"use client";

import type { ResultFileMetric } from "@/components/shared/result-state";
import { makeUniqueFilename, stripFileExtension } from "@/lib/file-utils";
import {
  type PhotoExtension,
  decodePhotoWithExif,
  extToPhotoMime,
  renderBitmapToPhotoBlob,
} from "@/lib/image/image-io";
import { createZipBlob, yieldToMainThread } from "@/lib/pdf/zip";

export interface ConvertPhotoOptions {
  targetFormat: PhotoExtension;
  qualityPercent: number; // 10..100 for jpg/webp
}

export interface ConvertPhotoResult {
  blob: Blob;
  filename: string;
  metrics: ResultFileMetric[];
}

export async function convertPhotoFormats(
  files: File[],
  options: ConvertPhotoOptions,
  onProgress?: (percent: number, status: string) => void
): Promise<ConvertPhotoResult> {
  if (files.length === 0) {
    throw new Error("Tambahkan minimal 1 foto untuk dikonversi.");
  }

  const targetMime = extToPhotoMime(options.targetFormat);
  const quality = Math.max(0.1, Math.min(1, options.qualityPercent / 100));
  const usedNames = new Set<string>();
  const outputs: Array<{ filename: string; blob: Blob }> = [];
  const metrics: ResultFileMetric[] = [];

  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    onProgress?.(
      Math.round((i / files.length) * 90),
      `Mengonversi ${file.name} (${i + 1}/${files.length})...`
    );
    await yieldToMainThread();

    const bitmap = await decodePhotoWithExif(file);
    try {
      const outBlob = await renderBitmapToPhotoBlob(bitmap, {
        targetWidth: bitmap.width,
        targetHeight: bitmap.height,
        mimeType: targetMime,
        quality,
      });

      const outName = makeUniqueFilename(
        usedNames,
        `${stripFileExtension(file.name)}.${options.targetFormat}`
      );
      outputs.push({ filename: outName, blob: outBlob });
      metrics.push({
        name: file.name,
        beforeBytes: file.size,
        afterBytes: outBlob.size,
        note: `${bitmap.width}×${bitmap.height} px • Format ${options.targetFormat.toUpperCase()}`,
        statusTone: "success",
      });
    } finally {
      bitmap.close();
    }
  }

  if (outputs.length === 1) {
    onProgress?.(100, "Selesai");
    return {
      blob: outputs[0].blob,
      filename: outputs[0].filename,
      metrics,
    };
  }

  onProgress?.(92, "Mengemas foto ke arsip ZIP...");
  const zipBlob = await createZipBlob(
    outputs.map((item) => ({ filename: item.filename, data: item.blob })),
    (pct) => {
      onProgress?.(92 + Math.round(pct * 0.08), "Mengemas ke arsip ZIP...");
    }
  );
  onProgress?.(100, "Selesai");

  return {
    blob: zipBlob,
    filename: `foto-ke-${options.targetFormat}.zip`,
    metrics,
  };
}
