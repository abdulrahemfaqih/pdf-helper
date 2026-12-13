"use client";

import type { ResultFileMetric } from "@/components/shared/result-state";
import { makeUniqueFilename, stripFileExtension } from "@/lib/file-utils";
import {
  DEFAULT_PHOTO_DPI,
  MAX_PHOTO_DPI,
  MAX_PHOTO_SIDE_PX,
  MIN_PHOTO_DPI,
  cmToPixels,
  parsePositiveNumericInput,
} from "@/lib/image/crop-math";
import {
  decodePhotoWithExif,
  inferPhotoMime,
  mimeToPhotoExt,
  renderBitmapToPhotoBlob,
} from "@/lib/image/image-io";
import { createZipBlob, yieldToMainThread } from "@/lib/pdf/zip";

export type ResizeUnit = "px" | "percent" | "cm";

export interface ResizePhotoOptions {
  unit: ResizeUnit;
  rawWidth: string;
  rawHeight: string;
  rawPercent: string;
  rawDpi: string;
  lockAspectRatio: boolean;
}

export interface ResizePhotoResult {
  blob: Blob;
  filename: string;
  metrics: ResultFileMetric[];
}

function clampResizeSide(px: number): number {
  return Math.max(1, Math.min(MAX_PHOTO_SIDE_PX, Math.round(px)));
}

export function resolveResizeOutputDimensions(
  srcWidth: number,
  srcHeight: number,
  options: ResizePhotoOptions
): { valid: boolean; widthPx: number; heightPx: number; dpiUsed: number | null; error: string | null } {
  if (options.unit === "percent") {
    const pct = parsePositiveNumericInput(options.rawPercent);
    if (pct === null || pct > 1000) {
      return {
        valid: false,
        widthPx: srcWidth,
        heightPx: srcHeight,
        dpiUsed: null,
        error: "Persentase harus antara 1% sampai 1000%.",
      };
    }
    const widthPx = clampResizeSide((srcWidth * pct) / 100);
    const heightPx = clampResizeSide((srcHeight * pct) / 100);
    return { valid: true, widthPx, heightPx, dpiUsed: null, error: null };
  }

  let dpi = DEFAULT_PHOTO_DPI;
  let dpiUsed: number | null = null;
  if (options.unit === "cm") {
    const parsedDpi = parsePositiveNumericInput(options.rawDpi);
    if (
      parsedDpi === null ||
      parsedDpi < MIN_PHOTO_DPI ||
      parsedDpi > MAX_PHOTO_DPI
    ) {
      return {
        valid: false,
        widthPx: srcWidth,
        heightPx: srcHeight,
        dpiUsed: null,
        error: `DPI harus antara ${MIN_PHOTO_DPI} sampai ${MAX_PHOTO_DPI}.`,
      };
    }
    dpi = Math.round(parsedDpi);
    dpiUsed = dpi;
  }

  const wVal = parsePositiveNumericInput(options.rawWidth);
  const hVal = parsePositiveNumericInput(options.rawHeight);

  if (wVal === null || (!options.lockAspectRatio && hVal === null)) {
    return {
      valid: false,
      widthPx: srcWidth,
      heightPx: srcHeight,
      dpiUsed,
      error: "Masukkan ukuran yang valid (lebih besar dari 0).",
    };
  }

  const rawTargetW =
    options.unit === "cm" ? cmToPixels(wVal, dpi) : Math.round(wVal);

  let widthPx = rawTargetW;
  let heightPx: number;

  if (options.lockAspectRatio) {
    heightPx = Math.round((widthPx * srcHeight) / srcWidth);
  } else {
    heightPx =
      options.unit === "cm" ? cmToPixels(hVal!, dpi) : Math.round(hVal!);
  }

  if (
    widthPx < 1 ||
    widthPx > MAX_PHOTO_SIDE_PX ||
    heightPx < 1 ||
    heightPx > MAX_PHOTO_SIDE_PX
  ) {
    return {
      valid: false,
      widthPx,
      heightPx,
      dpiUsed,
      error: `Dimensi hasil melebihi batas (1 sampai ${MAX_PHOTO_SIDE_PX.toLocaleString("id-ID")} px).`,
    };
  }

  widthPx = clampResizeSide(widthPx);
  heightPx = clampResizeSide(heightPx);

  return { valid: true, widthPx, heightPx, dpiUsed, error: null };
}

export async function resizePhotoFiles(
  files: File[],
  options: ResizePhotoOptions,
  onProgress?: (percent: number, status: string) => void
): Promise<ResizePhotoResult> {
  if (files.length === 0) {
    throw new Error("Tambahkan minimal 1 foto untuk diubah ukurannya.");
  }

  const usedNames = new Set<string>();
  const outputs: Array<{ filename: string; blob: Blob }> = [];
  const metrics: ResultFileMetric[] = [];

  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    onProgress?.(
      Math.round((i / files.length) * 90),
      `Mengubah ukuran ${file.name} (${i + 1}/${files.length})...`
    );
    await yieldToMainThread();

    const bitmap = await decodePhotoWithExif(file);
    try {
      const target = resolveResizeOutputDimensions(
        bitmap.width,
        bitmap.height,
        options
      );
      if (!target.valid) {
        throw new Error(`${file.name}: ${target.error ?? "Ukuran tidak valid."}`);
      }

      const mimeType = inferPhotoMime(file);
      const ext = mimeToPhotoExt(mimeType);
      const desiredName = `${stripFileExtension(file.name)}-${target.widthPx}x${target.heightPx}.${ext}`;
      const uniqueName = makeUniqueFilename(usedNames, desiredName);

      const outBlob = await renderBitmapToPhotoBlob(bitmap, {
        targetWidth: target.widthPx,
        targetHeight: target.heightPx,
        mimeType,
        quality: 0.92,
        dpi: target.dpiUsed,
      });

      outputs.push({ filename: uniqueName, blob: outBlob });
      metrics.push({
        name: file.name,
        beforeBytes: file.size,
        afterBytes: outBlob.size,
        note: `${bitmap.width}×${bitmap.height} px → ${target.widthPx}×${target.heightPx} px${target.dpiUsed ? ` (${target.dpiUsed} DPI)` : ""}`,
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
    filename: "foto-ubah-ukuran.zip",
    metrics,
  };
}
