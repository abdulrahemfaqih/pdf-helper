export type PhotoSizeUnit = "px" | "cm" | "mm";
export type PhotoOutputFormat = "original" | "jpeg" | "png" | "webp";

export const MIN_PHOTO_SIDE_PX = 16;
export const MAX_PHOTO_SIDE_PX = 10_000;
export const DEFAULT_PHOTO_DPI = 300;
export const MIN_PHOTO_DPI = 1;
export const MAX_PHOTO_DPI = 2400;

export const PRINT_CROP_PRESETS: Array<{
  id: string;
  label: string;
  width: number;
  height: number;
  unit: "cm";
}> = [
  { id: "2x3cm", label: "2 × 3 cm", width: 2, height: 3, unit: "cm" },
  { id: "3x4cm", label: "3 × 4 cm", width: 3, height: 4, unit: "cm" },
  { id: "4x6cm", label: "4 × 6 cm", width: 4, height: 6, unit: "cm" },
];

export const DIGITAL_CROP_PRESETS: Array<{
  id: string;
  label: string;
  width: number;
  height: number;
  unit: "px";
}> = [
  { id: "1080x1080", label: "1080 × 1080 px", width: 1080, height: 1080, unit: "px" },
  { id: "1080x1350", label: "1080 × 1350 px", width: 1080, height: 1350, unit: "px" },
  { id: "1080x1920", label: "1080 × 1920 px", width: 1080, height: 1920, unit: "px" },
  { id: "1920x1080", label: "1920 × 1080 px", width: 1920, height: 1080, unit: "px" },
];

export interface PixelRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface CropDimensionResolution {
  valid: boolean;
  widthPx: number | null;
  heightPx: number | null;
  dpiUsed: number | null;
  error: string | null;
}

/** Converts centimeters to integer pixels using px = round(cm / 2.54 * DPI). */
export function cmToPixels(cm: number, dpi: number): number {
  return Math.round((cm / 2.54) * dpi);
}

/** Converts millimeters to integer pixels using px = round((mm / 10) / 2.54 * DPI). */
export function mmToPixels(mm: number, dpi: number): number {
  return Math.round((mm / 25.4) * dpi);
}

/** Converts a physical/pixel input into integer pixels according to unit and DPI. */
export function unitValueToPixels(
  value: number,
  unit: PhotoSizeUnit,
  dpi: number
): number {
  if (unit === "cm") return cmToPixels(value, dpi);
  if (unit === "mm") return mmToPixels(value, dpi);
  return Math.round(value);
}

/** Converts pixel count back to target unit (useful for unit switching in UI). */
export function pixelsToUnitValue(
  px: number,
  unit: PhotoSizeUnit,
  dpi: number
): number {
  if (unit === "cm") return Number(((px / dpi) * 2.54).toFixed(2));
  if (unit === "mm") return Number(((px / dpi) * 25.4).toFixed(1));
  return Math.round(px);
}

export function parsePositiveNumericInput(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const parsed = Number(trimmed.replace(",", "."));
  if (!Number.isFinite(parsed) || parsed <= 0) return null;
  return parsed;
}

/** Validates and converts user width/height inputs (px/cm/mm) + DPI into exact target pixels. */
export function resolveTargetCropDimensions(
  rawWidth: string,
  rawHeight: string,
  unit: PhotoSizeUnit,
  rawDpi: string
): CropDimensionResolution {
  const widthVal = parsePositiveNumericInput(rawWidth);
  const heightVal = parsePositiveNumericInput(rawHeight);

  if (widthVal === null || heightVal === null) {
    return {
      valid: false,
      widthPx: null,
      heightPx: null,
      dpiUsed: null,
      error: "Lebar dan tinggi harus diisi dengan angka lebih besar dari 0.",
    };
  }

  let dpiUsed: number | null = null;
  if (unit === "cm" || unit === "mm") {
    const parsedDpi = parsePositiveNumericInput(rawDpi);
    if (
      parsedDpi === null ||
      parsedDpi < MIN_PHOTO_DPI ||
      parsedDpi > MAX_PHOTO_DPI
    ) {
      return {
        valid: false,
        widthPx: null,
        heightPx: null,
        dpiUsed: null,
        error: `DPI harus antara ${MIN_PHOTO_DPI} sampai ${MAX_PHOTO_DPI}.`,
      };
    }
    dpiUsed = Math.round(parsedDpi);
  }

  const effectiveDpi = dpiUsed ?? DEFAULT_PHOTO_DPI;
  const widthPx = unitValueToPixels(widthVal, unit, effectiveDpi);
  const heightPx = unitValueToPixels(heightVal, unit, effectiveDpi);

  if (
    widthPx < MIN_PHOTO_SIDE_PX ||
    widthPx > MAX_PHOTO_SIDE_PX ||
    heightPx < MIN_PHOTO_SIDE_PX ||
    heightPx > MAX_PHOTO_SIDE_PX
  ) {
    return {
      valid: false,
      widthPx,
      heightPx,
      dpiUsed,
      error: `Ukuran hasil harus antara ${MIN_PHOTO_SIDE_PX} sampai ${MAX_PHOTO_SIDE_PX.toLocaleString("id-ID")} px per sisi.`,
    };
  }

  return {
    valid: true,
    widthPx,
    heightPx,
    dpiUsed,
    error: null,
  };
}

/** Computes bounding box dimensions of a width x height image rotated by angle degrees. */
export function getRotatedBoundingSize(
  width: number,
  height: number,
  rotationDeg: number
): { width: number; height: number } {
  const normalized = ((rotationDeg % 360) + 360) % 360;
  if (normalized === 90 || normalized === 270) {
    return { width: height, height: width };
  }
  if (normalized === 0 || normalized === 180) {
    return { width, height };
  }
  const rad = (normalized * Math.PI) / 180;
  return {
    width: Math.abs(Math.cos(rad) * width) + Math.abs(Math.sin(rad) * height),
    height: Math.abs(Math.sin(rad) * width) + Math.abs(Math.cos(rad) * height),
  };
}

/**
 * Clamps and rounds the crop rectangle strictly inside [0, sourceWidth] x [0, sourceHeight]
 * so sub-pixel rounding never exposes empty gaps at image boundaries.
 */
export function clampCropRectToBounds(
  rect: PixelRect,
  sourceWidth: number,
  sourceHeight: number
): PixelRect {
  const maxW = Math.max(1, Math.round(sourceWidth));
  const maxH = Math.max(1, Math.round(sourceHeight));

  const width = Math.max(1, Math.min(maxW, Math.round(rect.width)));
  const height = Math.max(1, Math.min(maxH, Math.round(rect.height)));

  const x = Math.max(0, Math.min(maxW - width, Math.round(rect.x)));
  const y = Math.max(0, Math.min(maxH - height, Math.round(rect.y)));

  return { x, y, width, height };
}

/** Returns true if cropping will upscale pixels beyond original source resolution. */
export function isCropUpscaled(
  croppedWidthPx: number,
  croppedHeightPx: number,
  targetWidthPx: number,
  targetHeightPx: number
): boolean {
  return croppedWidthPx < targetWidthPx || croppedHeightPx < targetHeightPx;
}

export function clampZoom(
  nextZoom: number,
  minZoom = 1,
  maxZoom = 5
): number {
  if (!Number.isFinite(nextZoom)) return minZoom;
  return Math.max(minZoom, Math.min(maxZoom, Number(nextZoom.toFixed(3))));
}

/** Formats output filename as {nama-asli}-{lebar}x{tinggi}.{ekstensi}. */
export function buildCropOutputFilename(
  baseName: string,
  widthPx: number,
  heightPx: number,
  extension: "jpg" | "png" | "webp"
): string {
  const cleanBase = baseName.trim() || "foto";
  return `${cleanBase}-${Math.round(widthPx)}x${Math.round(heightPx)}.${extension}`;
}

/** Orthogonal 2x2 matrix `[a, b, c, d]` for Canvas `transform(a, b, c, d, 0, 0)`. */
export type OrthogonalMatrix = readonly [number, number, number, number];

export const IDENTITY_TRANSFORM: OrthogonalMatrix = [1, 0, 0, 1];

function normalizeSignedZero(value: number): number {
  return value === 0 ? 0 : value;
}

/** Multiplies screen-space operation L * R where matrix [a, b, c, d] maps (x,y) -> (a*x + c*y, b*x + d*y). */
function multiply2x2(
  left: OrthogonalMatrix,
  right: OrthogonalMatrix
): OrthogonalMatrix {
  const [la, lb, lc, ld] = left;
  const [ra, rb, rc, rd] = right;
  return [
    normalizeSignedZero(la * ra + lc * rb),
    normalizeSignedZero(lb * ra + ld * rb),
    normalizeSignedZero(la * rc + lc * rd),
    normalizeSignedZero(lb * rc + ld * rd),
  ];
}

export function rotateMatrixCw90(matrix: OrthogonalMatrix): OrthogonalMatrix {
  return multiply2x2([0, 1, -1, 0], matrix);
}

export function flipMatrixHorizontal(
  matrix: OrthogonalMatrix
): OrthogonalMatrix {
  return multiply2x2([-1, 0, 0, 1], matrix);
}

export function flipMatrixVertical(
  matrix: OrthogonalMatrix
): OrthogonalMatrix {
  return multiply2x2([1, 0, 0, -1], matrix);
}

export function isIdentityTransform(matrix: OrthogonalMatrix): boolean {
  return (
    matrix[0] === 1 && matrix[1] === 0 && matrix[2] === 0 && matrix[3] === 1
  );
}

export function getTransformedDimensions(
  width: number,
  height: number,
  matrix: OrthogonalMatrix
): { width: number; height: number } {
  const [a, b, c, d] = matrix;
  return {
    width: Math.abs(a) * width + Math.abs(c) * height,
    height: Math.abs(b) * width + Math.abs(d) * height,
  };
}

/**
 * Clamps cropper offset { x, y } within the valid cover bounds so keyboard
 * nudging never pushes the image outside the fixed crop frame.
 */
export function clampCropPosition(
  position: { x: number; y: number },
  zoom: number,
  mediaSize: { width: number; height: number },
  cropSize: { width: number; height: number }
): { x: number; y: number } {
  const maxOffsetX = Math.max(0, (mediaSize.width * zoom - cropSize.width) / 2);
  const maxOffsetY = Math.max(
    0,
    (mediaSize.height * zoom - cropSize.height) / 2
  );
  return {
    x: Math.max(-maxOffsetX, Math.min(maxOffsetX, position.x)),
    y: Math.max(-maxOffsetY, Math.min(maxOffsetY, position.y)),
  };
}

