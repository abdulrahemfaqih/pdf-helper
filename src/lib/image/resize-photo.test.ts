import { describe, expect, it } from "vitest";
import { resolveResizeOutputDimensions } from "@/lib/image/resize-photo";

describe("resize-photo pure calculations", () => {
  it("scales proportionally in percent mode", () => {
    const res = resolveResizeOutputDimensions(2000, 1000, {
      unit: "percent",
      rawWidth: "",
      rawHeight: "",
      rawPercent: "50",
      rawDpi: "300",
      lockAspectRatio: true,
    });

    expect(res).toEqual({
      valid: true,
      widthPx: 1000,
      heightPx: 500,
      dpiUsed: null,
      error: null,
    });
  });

  it("computes locked and unlocked pixel dimensions cleanly", () => {
    const locked = resolveResizeOutputDimensions(1600, 1200, {
      unit: "px",
      rawWidth: "800",
      rawHeight: "999",
      rawPercent: "100",
      rawDpi: "300",
      lockAspectRatio: true,
    });
    expect(locked.valid).toBe(true);
    expect(locked.widthPx).toBe(800);
    expect(locked.heightPx).toBe(600);

    const unlocked = resolveResizeOutputDimensions(1600, 1200, {
      unit: "px",
      rawWidth: "800",
      rawHeight: "999",
      rawPercent: "100",
      rawDpi: "300",
      lockAspectRatio: false,
    });
    expect(unlocked.valid).toBe(true);
    expect(unlocked.widthPx).toBe(800);
    expect(unlocked.heightPx).toBe(999);
  });

  it("computes cm + DPI conversion and reports dpiUsed", () => {
    const res = resolveResizeOutputDimensions(3000, 4000, {
      unit: "cm",
      rawWidth: "3",
      rawHeight: "4",
      rawPercent: "100",
      rawDpi: "300",
      lockAspectRatio: true,
    });

    expect(res).toEqual({
      valid: true,
      widthPx: 354,
      heightPx: 472,
      dpiUsed: 300,
      error: null,
    });
  });
});
