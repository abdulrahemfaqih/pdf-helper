"use client";

import { applyDpiMetadataToBlob } from "@/lib/image/dpi-metadata";
import {
  type OrthogonalMatrix,
  type PixelRect,
  clampCropRectToBounds,
  getTransformedDimensions,
} from "@/lib/image/crop-math";

export type PhotoMimeType = "image/jpeg" | "image/png" | "image/webp";
export type PhotoExtension = "jpg" | "png" | "webp";

export function clearCanvas(canvas: HTMLCanvasElement): void {
  canvas.width = 0;
  canvas.height = 0;
}

export function inferPhotoMime(file: File): PhotoMimeType {
  const lowerType = file.type.toLowerCase();
  if (lowerType === "image/png") return "image/png";
  if (lowerType === "image/webp") return "image/webp";
  if (
    lowerType === "image/jpeg" ||
    lowerType === "image/jpg" ||
    lowerType === "image/pjpeg"
  ) {
    return "image/jpeg";
  }

  const lowerName = file.name.toLowerCase();
  if (lowerName.endsWith(".png")) return "image/png";
  if (lowerName.endsWith(".webp")) return "image/webp";
  return "image/jpeg";
}

export function mimeToPhotoExt(mime: PhotoMimeType): PhotoExtension {
  if (mime === "image/png") return "png";
  if (mime === "image/webp") return "webp";
  return "jpg";
}

export function extToPhotoMime(ext: PhotoExtension | "jpeg"): PhotoMimeType {
  if (ext === "png") return "image/png";
  if (ext === "webp") return "image/webp";
  return "image/jpeg";
}

/** Decodes an image respecting EXIF orientation. Caller must call bitmap.close(). */
export async function decodePhotoWithExif(
  source: File | Blob
): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(source, { imageOrientation: "from-image" });
  } catch {
    // Fallback if browser fails imageOrientation option
    return await createImageBitmap(source);
  }
}

export async function readPhotoDimensions(
  file: File
): Promise<{ width: number; height: number }> {
  const bitmap = await decodePhotoWithExif(file);
  try {
    return { width: bitmap.width, height: bitmap.height };
  } finally {
    bitmap.close();
  }
}

export async function canvasToPhotoBlob(
  canvas: HTMLCanvasElement,
  mimeType: PhotoMimeType,
  quality?: number
): Promise<Blob> {
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(
      resolve,
      mimeType,
      mimeType === "image/png" ? undefined : quality
    )
  );
  if (!blob) {
    throw new Error("Browser gagal mengekspor hasil gambar.");
  }
  return blob;
}

/** Creates a preview/working canvas from baseBitmap with D4 orthogonal matrix transform. */
export function renderTransformedCanvas(
  baseBitmap: ImageBitmap,
  matrix: OrthogonalMatrix
): HTMLCanvasElement {
  const { width: outW, height: outH } = getTransformedDimensions(
    baseBitmap.width,
    baseBitmap.height,
    matrix
  );

  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(outW));
  canvas.height = Math.max(1, Math.round(outH));

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    clearCanvas(canvas);
    throw new Error("Browser gagal membuat kanvas gambar.");
  }

  const [a, b, c, d] = matrix;
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.transform(a, b, c, d, 0, 0);
  ctx.drawImage(baseBitmap, -baseBitmap.width / 2, -baseBitmap.height / 2);

  return canvas;
}

export async function renderBitmapToPhotoBlob(
  bitmap: ImageBitmap,
  options: {
    targetWidth: number;
    targetHeight: number;
    mimeType: PhotoMimeType;
    quality?: number;
    sourceRect?: PixelRect;
    dpi?: number | null;
  }
): Promise<Blob> {
  const targetWidth = Math.max(1, Math.round(options.targetWidth));
  const targetHeight = Math.max(1, Math.round(options.targetHeight));

  const canvas = document.createElement("canvas");
  canvas.width = targetWidth;
  canvas.height = targetHeight;

  try {
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Browser gagal membuat kanvas pemrosesan foto.");
    }

    if (options.mimeType === "image/jpeg") {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, targetWidth, targetHeight);
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";

    if (options.sourceRect) {
      const clamped = clampCropRectToBounds(
        options.sourceRect,
        bitmap.width,
        bitmap.height
      );
      ctx.drawImage(
        bitmap,
        clamped.x,
        clamped.y,
        clamped.width,
        clamped.height,
        0,
        0,
        targetWidth,
        targetHeight
      );
    } else {
      ctx.drawImage(bitmap, 0, 0, targetWidth, targetHeight);
    }

    const encoded = await canvasToPhotoBlob(
      canvas,
      options.mimeType,
      options.quality ?? 0.92
    );
    return await applyDpiMetadataToBlob(
      encoded,
      options.mimeType,
      options.dpi
    );
  } finally {
    clearCanvas(canvas);
  }
}

export async function renderImageDataToPhotoBlob(
  imageData: ImageData,
  mimeType: PhotoMimeType,
  quality = 0.92
): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = imageData.width;
  canvas.height = imageData.height;

  try {
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Browser gagal membuat kanvas untuk konversi.");
    }

    if (mimeType === "image/jpeg") {
      const tempCanvas = document.createElement("canvas");
      tempCanvas.width = imageData.width;
      tempCanvas.height = imageData.height;
      try {
        const tempCtx = tempCanvas.getContext("2d");
        if (!tempCtx) throw new Error("Gagal membuat kanvas sementara.");
        tempCtx.putImageData(imageData, 0, 0);
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(tempCanvas, 0, 0);
      } finally {
        clearCanvas(tempCanvas);
      }
    } else {
      ctx.putImageData(imageData, 0, 0);
    }

    return await canvasToPhotoBlob(canvas, mimeType, quality);
  } finally {
    clearCanvas(canvas);
  }
}
