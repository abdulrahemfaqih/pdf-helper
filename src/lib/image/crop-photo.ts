"use client";

import { stripFileExtension } from "@/lib/file-utils";
import {
  type PhotoOutputFormat,
  type PixelRect,
  buildCropOutputFilename,
  clampCropRectToBounds,
} from "@/lib/image/crop-math";
import { applyDpiMetadataToBlob } from "@/lib/image/dpi-metadata";
import {
  type PhotoMimeType,
  canvasToPhotoBlob,
  clearCanvas,
  inferPhotoMime,
  mimeToPhotoExt,
} from "@/lib/image/image-io";

export interface ExportCroppedPhotoInput {
  workingBitmap: ImageBitmap;
  originalFile: File;
  cropAreaPixels: PixelRect;
  targetWidthPx: number;
  targetHeightPx: number;
  outputFormat: PhotoOutputFormat;
  appliedDpi: number | null; // non-null only for cm / mm units
  maxFileSizeKb: number | null;
}

export interface ExportCroppedPhotoResult {
  blob: Blob;
  filename: string;
  mimeType: PhotoMimeType;
  widthPx: number;
  heightPx: number;
  maxBytesRequested: number | null;
  reachedMaxBytes: boolean;
  qualityUsed: number | null;
}

const MIN_CROP_QUALITY_PCT = 10;
const MAX_CROP_QUALITY_PCT = 95;

function resolveTargetMime(
  originalFile: File,
  outputFormat: PhotoOutputFormat
): PhotoMimeType {
  if (outputFormat === "jpeg") return "image/jpeg";
  if (outputFormat === "png") return "image/png";
  if (outputFormat === "webp") return "image/webp";
  return inferPhotoMime(originalFile);
}

/**
 * Exports an exact targetWidthPx x targetHeightPx crop from workingBitmap
 * without empty borders, respecting alpha (PNG/WebP), white background (JPG),
 * optional max KB ceiling without changing dimensions, and print DPI metadata.
 */
export async function exportCroppedPhoto(
  input: ExportCroppedPhotoInput
): Promise<ExportCroppedPhotoResult> {
  const {
    workingBitmap,
    originalFile,
    cropAreaPixels,
    targetWidthPx,
    targetHeightPx,
    outputFormat,
    appliedDpi,
    maxFileSizeKb,
  } = input;

  const mimeType = resolveTargetMime(originalFile, outputFormat);
  const ext = mimeToPhotoExt(mimeType);
  const filename = buildCropOutputFilename(
    stripFileExtension(originalFile.name),
    targetWidthPx,
    targetHeightPx,
    ext
  );

  const canvas = document.createElement("canvas");
  canvas.width = targetWidthPx;
  canvas.height = targetHeightPx;

  try {
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Browser gagal membuat kanvas pemrosesan foto.");
    }

    if (mimeType === "image/jpeg") {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, targetWidthPx, targetHeightPx);
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";

    const clampedSource = clampCropRectToBounds(
      cropAreaPixels,
      workingBitmap.width,
      workingBitmap.height
    );

    ctx.drawImage(
      workingBitmap,
      clampedSource.x,
      clampedSource.y,
      clampedSource.width,
      clampedSource.height,
      0,
      0,
      targetWidthPx,
      targetHeightPx
    );

    const encodeAtQuality = async (quality?: number): Promise<Blob> => {
      const encoded = await canvasToPhotoBlob(canvas, mimeType, quality);
      return await applyDpiMetadataToBlob(encoded, mimeType, appliedDpi);
    };

    const maxBytes =
      maxFileSizeKb && maxFileSizeKb > 0
        ? Math.round(maxFileSizeKb * 1024)
        : null;

    // Without KB limit or for lossless PNG: encode once cleanly at high quality
    if (!maxBytes || mimeType === "image/png") {
      const blob = await encodeAtQuality(mimeType === "image/png" ? undefined : 0.92);
      return {
        blob,
        filename,
        mimeType,
        widthPx: targetWidthPx,
        heightPx: targetHeightPx,
        maxBytesRequested: maxBytes,
        reachedMaxBytes: maxBytes ? blob.size <= maxBytes : true,
        qualityUsed: mimeType === "image/png" ? null : 0.92,
      };
    }

    // Binary search highest JPEG/WebP quality [10%..95%] <= maxBytes without altering dimensions
    const maxBlob = await encodeAtQuality(MAX_CROP_QUALITY_PCT / 100);
    if (maxBlob.size <= maxBytes) {
      return {
        blob: maxBlob,
        filename,
        mimeType,
        widthPx: targetWidthPx,
        heightPx: targetHeightPx,
        maxBytesRequested: maxBytes,
        reachedMaxBytes: true,
        qualityUsed: MAX_CROP_QUALITY_PCT / 100,
      };
    }

    const minBlob = await encodeAtQuality(MIN_CROP_QUALITY_PCT / 100);
    if (minBlob.size > maxBytes) {
      return {
        blob: minBlob,
        filename,
        mimeType,
        widthPx: targetWidthPx,
        heightPx: targetHeightPx,
        maxBytesRequested: maxBytes,
        reachedMaxBytes: false,
        qualityUsed: MIN_CROP_QUALITY_PCT / 100,
      };
    }

    let lo = MIN_CROP_QUALITY_PCT + 1;
    let hi = MAX_CROP_QUALITY_PCT - 1;
    let bestBlob = minBlob;
    let bestQ = MIN_CROP_QUALITY_PCT / 100;

    while (lo <= hi) {
      const mid = Math.floor((lo + hi) / 2);
      const q = mid / 100;
      const cand = await encodeAtQuality(q);

      if (cand.size <= maxBytes) {
        bestBlob = cand;
        bestQ = q;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }

    return {
      blob: bestBlob,
      filename,
      mimeType,
      widthPx: targetWidthPx,
      heightPx: targetHeightPx,
      maxBytesRequested: maxBytes,
      reachedMaxBytes: true,
      qualityUsed: bestQ,
    };
  } finally {
    clearCanvas(canvas);
  }
}
