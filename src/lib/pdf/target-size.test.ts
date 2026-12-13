import { describe, expect, it, vi } from "vitest";
import {
  BYTES_PER_KB,
  BYTES_PER_MB,
  convertTargetUnitToBytes,
  findBestTargetPdf,
  isCompressionAbortedError,
  parseTargetSizeInput,
} from "@/lib/pdf/target-size";

function makeBytes(length: number, fill = 1): Uint8Array {
  return new Uint8Array(length).fill(fill);
}

describe("target-size unit helpers", () => {
  it("converts KB and MB using 1 KB = 1024 byte", () => {
    expect(BYTES_PER_KB).toBe(1024);
    expect(BYTES_PER_MB).toBe(1024 * 1024);
    expect(convertTargetUnitToBytes(200, "KB")).toBe(204_800);
    expect(convertTargetUnitToBytes(1.5, "MB")).toBe(1_572_864);
  });

  it("rejects empty, zero, or negative inputs", () => {
    expect(parseTargetSizeInput("", "KB").valid).toBe(false);
    expect(parseTargetSizeInput("0", "KB").valid).toBe(false);
    expect(parseTargetSizeInput("-50", "MB").valid).toBe(false);
    expect(parseTargetSizeInput("200", "KB")).toEqual({
      valid: true,
      targetBytes: 204_800,
      error: null,
    });
  });
});

describe("findBestTargetPdf", () => {
  it("returns original bytes immediately when file is already <= target", async () => {
    const original = makeBytes(100 * 1024, 9);
    const optimizeWithoutRaster = vi.fn(async () => makeBytes(80 * 1024));
    const renderAtDpiAndQuality = vi.fn(async () => makeBytes(50 * 1024));

    const result = await findBestTargetPdf(original, 150 * 1024, {
      optimizeWithoutRaster,
      renderAtDpiAndQuality,
    });

    expect(result.reachedTarget).toBe(true);
    expect(result.isRasterized).toBe(false);
    expect(result.strategy).toBe("original");
    expect(result.finalBytes).toBe(100 * 1024);
    expect(optimizeWithoutRaster).not.toHaveBeenCalled();
    expect(renderAtDpiAndQuality).not.toHaveBeenCalled();
  });

  it("returns non-raster structural optimization when it already meets target", async () => {
    const original = makeBytes(500 * 1024, 3);
    const structural = makeBytes(180 * 1024, 4);
    const optimizeWithoutRaster = vi.fn(async () => structural);
    const renderAtDpiAndQuality = vi.fn(async () => makeBytes(100 * 1024));

    const result = await findBestTargetPdf(original, 200 * 1024, {
      optimizeWithoutRaster,
      renderAtDpiAndQuality,
    });

    expect(result.reachedTarget).toBe(true);
    expect(result.isRasterized).toBe(false);
    expect(result.strategy).toBe("structural");
    expect(result.selectedDpi).toBeNull();
    expect(result.finalBytes).toBe(180 * 1024);
    expect(optimizeWithoutRaster).toHaveBeenCalledTimes(1);
    expect(renderAtDpiAndQuality).not.toHaveBeenCalled();
  });

  it("steps through DPI [150, 120, 96, 72] and binary-searches highest qualifying JPEG quality", async () => {
    const original = makeBytes(1_000_000, 1);
    const target = 300_000;
    const testedCalls: Array<{ dpi: number; quality: number }> = [];
    const releasedDpis: number[] = [];

    const sizeModel = (dpi: number, quality: number): number => {
      // 150 DPI stays above 300_000 even at q=0.35; 120 DPI hits <= 300_000 up to q=0.67
      if (dpi === 150) return Math.round(350_000 + quality * 400_000);
      if (dpi === 120) return Math.round(180_000 + quality * 179_000); // q=0.67 -> 299_930, q=0.68 -> 301_720
      return 120_000;
    };

    const result = await findBestTargetPdf(original, target, {
      optimizeWithoutRaster: async () => makeBytes(900_000),
      renderAtDpiAndQuality: async (dpi, quality) => {
        testedCalls.push({ dpi, quality });
        return makeBytes(sizeModel(dpi, quality));
      },
      releaseDpiResources: (dpi) => {
        releasedDpis.push(dpi);
      },
    });

    expect(result.reachedTarget).toBe(true);
    expect(result.isRasterized).toBe(true);
    expect(result.strategy).toBe("raster");
    expect(result.selectedDpi).toBe(120);
    expect(result.selectedQuality).toBe(0.67);
    expect(result.finalBytes).toBeLessThanOrEqual(target);
    // 150 DPI should only test q=0.35 and short-circuit without binary search
    expect(testedCalls.filter((c) => c.dpi === 150)).toEqual([
      { dpi: 150, quality: 0.35 },
    ]);
    expect(releasedDpis).toEqual([150, 120]);
  });

  it("selects quality 0.85 directly when max quality at first raster DPI already fits target", async () => {
    const original = makeBytes(600_000);
    const testedQualities: number[] = [];

    const result = await findBestTargetPdf(original, 450_000, {
      optimizeWithoutRaster: async () => makeBytes(550_000),
      renderAtDpiAndQuality: async (_dpi, quality) => {
        testedQualities.push(quality);
        return makeBytes(quality === 0.35 ? 200_000 : 410_000);
      },
    });

    expect(result.reachedTarget).toBe(true);
    expect(result.selectedDpi).toBe(150);
    expect(result.selectedQuality).toBe(0.85);
    expect(testedQualities).toEqual([0.35, 0.85]);
  });

  it("returns the overall smallest candidate with warning metadata when target cannot be reached", async () => {
    const original = makeBytes(2_000_000);
    const triedDpis: number[] = [];

    const result = await findBestTargetPdf(original, 100_000, {
      optimizeWithoutRaster: async () => makeBytes(1_800_000),
      renderAtDpiAndQuality: async (dpi, quality) => {
        triedDpis.push(dpi);
        return makeBytes(Math.round(dpi * 1_500 + quality * 200_000));
      },
    });

    expect(result.reachedTarget).toBe(false);
    expect(result.isRasterized).toBe(true);
    expect(result.selectedDpi).toBe(72);
    expect(result.selectedQuality).toBe(0.35);
    expect(triedDpis).toEqual([150, 120, 96, 72]);
    expect(result.finalBytes).toBe(Math.round(72 * 1_500 + 0.35 * 200_000));
  });

  it("prefers smaller non-raster structural PDF over larger rasterized output when target is unreachable", async () => {
    const original = makeBytes(20_000);
    const structural = makeBytes(15_000);

    const result = await findBestTargetPdf(original, 5_000, {
      optimizeWithoutRaster: async () => structural,
      renderAtDpiAndQuality: async () => makeBytes(30_000),
    });

    expect(result.reachedTarget).toBe(false);
    expect(result.isRasterized).toBe(false);
    expect(result.strategy).toBe("structural");
    expect(result.finalBytes).toBe(15_000);
  });

  it("aborts promptly via AbortSignal and releases DPI resources", async () => {
    const controller = new AbortController();
    const released: number[] = [];

    await expect(
      findBestTargetPdf(
        makeBytes(500_000),
        100_000,
        {
          optimizeWithoutRaster: async () => makeBytes(450_000),
          renderAtDpiAndQuality: async (dpi) => {
            controller.abort();
            return makeBytes(dpi * 2000);
          },
          releaseDpiResources: (dpi) => {
            released.push(dpi);
          },
        },
        controller.signal
      )
    ).rejects.toSatisfy((error: unknown) => isCompressionAbortedError(error));

    expect(released).toEqual([150]);
  });
});
