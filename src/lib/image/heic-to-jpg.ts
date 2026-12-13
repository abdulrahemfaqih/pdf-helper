"use client";

import type { ResultFileMetric } from "@/components/shared/result-state";
import { makeUniqueFilename, stripFileExtension } from "@/lib/file-utils";
import type {
  HeicDecodeRequest,
  HeicDecodeResponse,
} from "@/lib/image/heic.worker";
import {
  extToPhotoMime,
  renderImageDataToPhotoBlob,
} from "@/lib/image/image-io";
import { createZipBlob, yieldToMainThread } from "@/lib/pdf/zip";

export type HeicOutputFormat = "jpg" | "png";

export interface HeicConvertOptions {
  targetFormat: HeicOutputFormat;
  qualityPercent: number; // 10..100 for JPG
}

export interface HeicConvertResult {
  blob: Blob;
  filename: string;
  metrics: ResultFileMetric[];
  succeededCount: number;
  failedCount: number;
}

function decodeHeicViaWorker(
  worker: Worker,
  id: string,
  buffer: ArrayBuffer
): Promise<{ width: number; height: number; rgba: ArrayBuffer }> {
  return new Promise((resolve, reject) => {
    const handleMessage = (event: MessageEvent<HeicDecodeResponse>) => {
      const payload = event.data;
      if (payload.id !== id) return;
      cleanup();
      if (payload.ok) {
        resolve({
          width: payload.width,
          height: payload.height,
          rgba: payload.rgba,
        });
      } else {
        reject(new Error(payload.error));
      }
    };

    const handleError = (event: ErrorEvent) => {
      cleanup();
      reject(
        new Error(event.message || "Terjadi kesalahan pada Web Worker HEIC.")
      );
    };

    const cleanup = () => {
      worker.removeEventListener("message", handleMessage);
      worker.removeEventListener("error", handleError);
    };

    worker.addEventListener("message", handleMessage);
    worker.addEventListener("error", handleError);

    const request: HeicDecodeRequest = { id, buffer };
    worker.postMessage(request, [buffer]);
  });
}

export async function convertHeicFiles(
  files: File[],
  options: HeicConvertOptions,
  onProgress?: (percent: number, status: string) => void
): Promise<HeicConvertResult> {
  if (files.length === 0) {
    throw new Error("Tambahkan minimal 1 file HEIC/HEIF untuk dikonversi.");
  }

  const targetMime = extToPhotoMime(options.targetFormat);
  const quality = Math.max(0.1, Math.min(1, options.qualityPercent / 100));
  const usedNames = new Set<string>();
  const outputs: Array<{ filename: string; blob: Blob }> = [];
  const metrics: ResultFileMetric[] = [];
  let succeededCount = 0;
  let failedCount = 0;

  const worker = new Worker(new URL("./heic.worker.ts", import.meta.url), {
    type: "module",
  });

  try {
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      onProgress?.(
        Math.round((i / files.length) * 90),
        `Mengonversi ${file.name} (${i + 1}/${files.length}) di Web Worker...`
      );
      await yieldToMainThread();

      try {
        const buffer = await file.arrayBuffer();
        const decoded = await decodeHeicViaWorker(
          worker,
          `heic-${i}`,
          buffer
        );
        const imageData = new ImageData(
          new Uint8ClampedArray(decoded.rgba),
          decoded.width,
          decoded.height
        );
        const outBlob = await renderImageDataToPhotoBlob(
          imageData,
          targetMime,
          quality
        );

        const outName = makeUniqueFilename(
          usedNames,
          `${stripFileExtension(file.name)}.${options.targetFormat}`
        );
        outputs.push({ filename: outName, blob: outBlob });
        metrics.push({
          name: file.name,
          beforeBytes: file.size,
          afterBytes: outBlob.size,
          note: `${decoded.width}×${decoded.height} px • Berhasil ke ${options.targetFormat.toUpperCase()}`,
          statusTone: "success",
        });
        succeededCount += 1;
      } catch (error) {
        failedCount += 1;
        metrics.push({
          name: file.name,
          beforeBytes: file.size,
          afterBytes: 0,
          note: `Gagal: ${error instanceof Error ? error.message : "File HEIC tidak dapat didekode."}`,
          statusTone: "warning",
        });
      }
    }
  } finally {
    worker.terminate();
  }

  if (outputs.length === 0) {
    throw new Error(
      "Seluruh file HEIC/HEIF gagal dikonversi. Pastikan file tidak rusak."
    );
  }

  if (outputs.length === 1) {
    onProgress?.(100, "Selesai");
    return {
      blob: outputs[0].blob,
      filename: outputs[0].filename,
      metrics,
      succeededCount,
      failedCount,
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
    filename: `heic-ke-${options.targetFormat}.zip`,
    metrics,
    succeededCount,
    failedCount,
  };
}
