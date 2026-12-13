export const BYTES_PER_KB = 1024;
export const BYTES_PER_MB = 1024 * 1024;

export const TARGET_SIZE_DPI_STEPS = [150, 120, 96, 72] as const;
export const TARGET_SIZE_MIN_QUALITY_PCT = 35; // 0.35
export const TARGET_SIZE_MAX_QUALITY_PCT = 85; // 0.85

export type TargetSizeUnit = "KB" | "MB";
export type TargetCompressionStrategy = "original" | "structural" | "raster";

export interface TargetSizeProgress {
  percent: number;
  status: string;
}

export interface TargetSizeResult {
  bytes: Uint8Array;
  reachedTarget: boolean;
  isRasterized: boolean;
  strategy: TargetCompressionStrategy;
  selectedDpi: number | null;
  selectedQuality: number | null;
  originalBytes: number;
  finalBytes: number;
  targetBytes: number;
}

export interface TargetSizeCallbacks {
  optimizeWithoutRaster: (signal?: AbortSignal) => Promise<Uint8Array>;
  renderAtDpiAndQuality: (
    dpi: number,
    quality: number,
    signal?: AbortSignal
  ) => Promise<Uint8Array>;
  releaseDpiResources?: (dpi: number) => Promise<void> | void;
  onProgress?: (progress: TargetSizeProgress) => void;
}

export class TargetCompressionAbortedError extends Error {
  constructor(message = "Proses dibatalkan oleh pengguna.") {
    super(message);
    this.name = "AbortError";
  }
}

export function isCompressionAbortedError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  return (
    error.name === "AbortError" ||
    error.message.toLowerCase().includes("dibatalkan")
  );
}

export function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw new TargetCompressionAbortedError();
  }
}

/** Converts KB/MB into exact binary bytes (1 KB = 1024 byte). */
export function convertTargetUnitToBytes(
  value: number,
  unit: TargetSizeUnit
): number {
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error("Target ukuran harus berupa angka lebih besar dari 0.");
  }
  const multiplier = unit === "MB" ? BYTES_PER_MB : BYTES_PER_KB;
  return Math.max(1, Math.round(value * multiplier));
}

export function parseTargetSizeInput(
  rawValue: string,
  unit: TargetSizeUnit
): { valid: boolean; targetBytes: number | null; error: string | null } {
  const trimmed = rawValue.trim();
  if (!trimmed) {
    return {
      valid: false,
      targetBytes: null,
      error: "Masukkan target ukuran file terlebih dahulu.",
    };
  }

  const parsed = Number(trimmed.replace(",", "."));
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return {
      valid: false,
      targetBytes: null,
      error: "Target ukuran harus lebih besar dari 0.",
    };
  }

  return {
    valid: true,
    targetBytes: convertTargetUnitToBytes(parsed, unit),
    error: null,
  };
}

interface CandidateSnapshot {
  bytes: Uint8Array;
  strategy: TargetCompressionStrategy;
  isRasterized: boolean;
  selectedDpi: number | null;
  selectedQuality: number | null;
}

/**
 * Pure target-size search engine for PDF documents:
 * 1. Return original bytes immediately if already <= targetBytes.
 * 2. Attempt non-raster structural optimization.
 * 3. Step through DPI [150, 120, 96, 72] and binary-search JPEG quality
 *    [0.35 .. 0.85] to select the highest quality that fits <= targetBytes.
 * 4. If no attempt satisfies targetBytes, return the smallest candidate overall.
 */
export async function findBestTargetPdf(
  originalBytes: Uint8Array,
  targetBytes: number,
  callbacks: TargetSizeCallbacks,
  signal?: AbortSignal
): Promise<TargetSizeResult> {
  if (!Number.isFinite(targetBytes) || targetBytes <= 0) {
    throw new Error("Target ukuran harus berupa angka lebih besar dari 0.");
  }

  throwIfAborted(signal);

  const originalSize = originalBytes.byteLength;
  if (originalSize <= targetBytes) {
    callbacks.onProgress?.({
      percent: 100,
      status: "Ukuran file sudah memenuhi target.",
    });
    return {
      bytes: originalBytes,
      reachedTarget: true,
      isRasterized: false,
      strategy: "original",
      selectedDpi: null,
      selectedQuality: null,
      originalBytes: originalSize,
      finalBytes: originalSize,
      targetBytes,
    };
  }

  let smallest: CandidateSnapshot = {
    bytes: originalBytes,
    strategy: "original",
    isRasterized: false,
    selectedDpi: null,
    selectedQuality: null,
  };

  const trackSmallest = (candidate: CandidateSnapshot) => {
    if (candidate.bytes.byteLength < smallest.bytes.byteLength) {
      smallest = candidate;
    }
  };

  callbacks.onProgress?.({
    percent: 10,
    status: "Mencoba optimasi struktur PDF tanpa rasterisasi...",
  });

  throwIfAborted(signal);
  const structuralBytes = await callbacks.optimizeWithoutRaster(signal);
  throwIfAborted(signal);
  const structuralCandidate: CandidateSnapshot = {
    bytes: structuralBytes,
    strategy: structuralBytes.byteLength < originalSize ? "structural" : "original",
    isRasterized: false,
    selectedDpi: null,
    selectedQuality: null,
  };
  trackSmallest(structuralCandidate);

  if (structuralBytes.byteLength <= targetBytes) {
    callbacks.onProgress?.({
      percent: 100,
      status: "Target tercapai tanpa merasterisasi halaman.",
    });
    return {
      bytes: structuralCandidate.bytes,
      reachedTarget: true,
      isRasterized: false,
      strategy: structuralCandidate.strategy,
      selectedDpi: null,
      selectedQuality: null,
      originalBytes: originalSize,
      finalBytes: structuralCandidate.bytes.byteLength,
      targetBytes,
    };
  }

  const totalDpis = TARGET_SIZE_DPI_STEPS.length;

  for (let dpiIdx = 0; dpiIdx < totalDpis; dpiIdx++) {
    throwIfAborted(signal);
    const dpi = TARGET_SIZE_DPI_STEPS[dpiIdx];
    const dpiProgressStart = 20 + Math.round((dpiIdx / totalDpis) * 75);
    const dpiProgressSpan = Math.round(75 / totalDpis);

    try {
      callbacks.onProgress?.({
        percent: dpiProgressStart,
        status: `Menguji rasterisasi ${dpi} DPI...`,
      });

      const minQuality = TARGET_SIZE_MIN_QUALITY_PCT / 100;
      const minBytes = await callbacks.renderAtDpiAndQuality(
        dpi,
        minQuality,
        signal
      );
      throwIfAborted(signal);
      const minCandidate: CandidateSnapshot = {
        bytes: minBytes,
        strategy: "raster",
        isRasterized: true,
        selectedDpi: dpi,
        selectedQuality: minQuality,
      };
      trackSmallest(minCandidate);

      // If even minimum JPEG quality (0.35) exceeds target at this DPI, skip binary search for this DPI.
      if (minBytes.byteLength > targetBytes) {
        continue;
      }

      throwIfAborted(signal);
      const maxQuality = TARGET_SIZE_MAX_QUALITY_PCT / 100;
      callbacks.onProgress?.({
        percent: dpiProgressStart + Math.round(dpiProgressSpan * 0.25),
        status: `Mencari kualitas terbaik pada ${dpi} DPI...`,
      });

      const maxBytes = await callbacks.renderAtDpiAndQuality(
        dpi,
        maxQuality,
        signal
      );
      throwIfAborted(signal);
      const maxCandidate: CandidateSnapshot = {
        bytes: maxBytes,
        strategy: "raster",
        isRasterized: true,
        selectedDpi: dpi,
        selectedQuality: maxQuality,
      };
      trackSmallest(maxCandidate);

      if (maxBytes.byteLength <= targetBytes) {
        callbacks.onProgress?.({
          percent: 100,
          status: `Target tercapai pada ${dpi} DPI (kualitas 85%).`,
        });
        return {
          bytes: maxBytes,
          reachedTarget: true,
          isRasterized: true,
          strategy: "raster",
          selectedDpi: dpi,
          selectedQuality: maxQuality,
          originalBytes: originalSize,
          finalBytes: maxBytes.byteLength,
          targetBytes,
        };
      }

      // Binary search integer quality percentages [36..84] to find highest quality <= targetBytes.
      let bestPassing: CandidateSnapshot = minCandidate;
      let lo = TARGET_SIZE_MIN_QUALITY_PCT + 1;
      let hi = TARGET_SIZE_MAX_QUALITY_PCT - 1;
      let step = 0;

      while (lo <= hi) {
        throwIfAborted(signal);
        const mid = Math.floor((lo + hi) / 2);
        const q = mid / 100;
        step += 1;

        callbacks.onProgress?.({
          percent: Math.min(
            95,
            dpiProgressStart + Math.round(dpiProgressSpan * (0.25 + step * 0.1))
          ),
          status: `Menguji ${dpi} DPI dengan kualitas ${mid}%...`,
        });

        const candBytes = await callbacks.renderAtDpiAndQuality(dpi, q, signal);
        throwIfAborted(signal);
        const candSnapshot: CandidateSnapshot = {
          bytes: candBytes,
          strategy: "raster",
          isRasterized: true,
          selectedDpi: dpi,
          selectedQuality: q,
        };
        trackSmallest(candSnapshot);

        if (candBytes.byteLength <= targetBytes) {
          bestPassing = candSnapshot;
          lo = mid + 1;
        } else {
          hi = mid - 1;
        }
      }

      callbacks.onProgress?.({
        percent: 100,
        status: `Target tercapai pada ${dpi} DPI (kualitas ${Math.round((bestPassing.selectedQuality ?? minQuality) * 100)}%).`,
      });
      return {
        bytes: bestPassing.bytes,
        reachedTarget: true,
        isRasterized: true,
        strategy: "raster",
        selectedDpi: bestPassing.selectedDpi,
        selectedQuality: bestPassing.selectedQuality,
        originalBytes: originalSize,
        finalBytes: bestPassing.bytes.byteLength,
        targetBytes,
      };
    } finally {
      await callbacks.releaseDpiResources?.(dpi);
    }
  }

  callbacks.onProgress?.({
    percent: 100,
    status: "Target belum tercapai; hasil terkecil dipilih.",
  });

  return {
    bytes: smallest.bytes,
    reachedTarget: false,
    isRasterized: smallest.isRasterized,
    strategy: smallest.strategy,
    selectedDpi: smallest.selectedDpi,
    selectedQuality: smallest.selectedQuality,
    originalBytes: originalSize,
    finalBytes: smallest.bytes.byteLength,
    targetBytes,
  };
}
