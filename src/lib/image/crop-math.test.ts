import { describe, expect, it } from "vitest";
import {
  buildCropOutputFilename,
  clampCropRectToBounds,
  clampZoom,
  cmToPixels,
  getRotatedBoundingSize,
  isCropUpscaled,
  mmToPixels,
  pixelsToUnitValue,
  resolveTargetCropDimensions,
} from "@/lib/image/crop-math";

describe("crop-math unit conversions", () => {
  it("converts cm and mm accurately using px = round(cm / 2.54 * DPI)", () => {
    expect(cmToPixels(3, 300)).toBe(354);
    expect(cmToPixels(4, 300)).toBe(472);
    expect(cmToPixels(2, 300)).toBe(236);
    expect(cmToPixels(6, 300)).toBe(709);
    expect(mmToPixels(30, 300)).toBe(354);
    expect(mmToPixels(40, 150)).toBe(236);
  });

  it("converts pixels back into physical or pixel units", () => {
    expect(pixelsToUnitValue(354, "cm", 300)).toBeCloseTo(3.0, 1);
    expect(pixelsToUnitValue(354, "mm", 300)).toBeCloseTo(30.0, 0);
    expect(pixelsToUnitValue(1080, "px", 300)).toBe(1080);
  });

  it("rejects empty, zero, negative, and out-of-range dimensions", () => {
    expect(resolveTargetCropDimensions("", "400", "px", "300").valid).toBe(false);
    expect(resolveTargetCropDimensions("0", "400", "px", "300").valid).toBe(false);
    expect(resolveTargetCropDimensions("-100", "400", "px", "300").valid).toBe(false);
    expect(resolveTargetCropDimensions("15", "400", "px", "300").valid).toBe(false);
    expect(resolveTargetCropDimensions("10001", "400", "px", "300").valid).toBe(false);
    expect(resolveTargetCropDimensions("3", "4", "cm", "0").valid).toBe(false);

    expect(resolveTargetCropDimensions("300", "400", "px", "300")).toEqual({
      valid: true,
      widthPx: 300,
      heightPx: 400,
      dpiUsed: null,
      error: null,
    });

    expect(resolveTargetCropDimensions("3", "4", "cm", "300")).toEqual({
      valid: true,
      widthPx: 354,
      heightPx: 472,
      dpiUsed: 300,
      error: null,
    });
  });
});

describe("crop-math coordinate & quality calculations", () => {
  it("computes rotated bounding box size accurately", () => {
    expect(getRotatedBoundingSize(4000, 3000, 0)).toEqual({ width: 4000, height: 3000 });
    expect(getRotatedBoundingSize(4000, 3000, 90)).toEqual({ width: 3000, height: 4000 });
    expect(getRotatedBoundingSize(4000, 3000, 180)).toEqual({ width: 4000, height: 3000 });
    expect(getRotatedBoundingSize(4000, 3000, 270)).toEqual({ width: 3000, height: 4000 });
  });

  it("clamps crop rect inside bounds without overflowing or exposing empty areas", () => {
    expect(
      clampCropRectToBounds({ x: -2.4, y: 10.6, width: 300.2, height: 400.4 }, 300, 410)
    ).toEqual({
      x: 0,
      y: 10,
      width: 300,
      height: 400,
    });

    expect(
      clampCropRectToBounds({ x: 100, y: 100, width: 300, height: 400 }, 350, 450)
    ).toEqual({
      x: 50,
      y: 50,
      width: 300,
      height: 400,
    });
  });

  it("detects upscaling blur condition accurately", () => {
    expect(isCropUpscaled(299, 400, 300, 400)).toBe(true);
    expect(isCropUpscaled(300, 399, 300, 400)).toBe(true);
    expect(isCropUpscaled(300, 400, 300, 400)).toBe(false);
    expect(isCropUpscaled(900, 1200, 300, 400)).toBe(false);
  });

  it("clamps zoom within 1x to 5x (500%) and builds output filenames", () => {
    expect(clampZoom(0.5)).toBe(1);
    expect(clampZoom(6.2)).toBe(5);
    expect(clampZoom(2.3456)).toBe(2.346);
    expect(buildCropOutputFilename("pas-foto", 354, 472, "jpg")).toBe(
      "pas-foto-354x472.jpg"
    );
  });

  it("composes orthogonal rotate and screen-space flips accurately", async () => {
    const {
      IDENTITY_TRANSFORM,
      flipMatrixHorizontal,
      flipMatrixVertical,
      getTransformedDimensions,
      rotateMatrixCw90,
    } = await import("@/lib/image/crop-math");

    const rotated = rotateMatrixCw90(IDENTITY_TRANSFORM);
    expect(getTransformedDimensions(400, 300, rotated)).toEqual({
      width: 300,
      height: 400,
    });

    // Flip horizontally twice returns to original transform
    const flippedTwice = flipMatrixHorizontal(flipMatrixHorizontal(rotated));
    expect(flippedTwice).toEqual(rotated);

    // Rotate 90 CW four times returns to identity
    const fullTurn = rotateMatrixCw90(
      rotateMatrixCw90(rotateMatrixCw90(rotated))
    );
    expect(fullTurn).toEqual(IDENTITY_TRANSFORM);

    // Flip horizontal + vertical equals 180 deg rotation
    const flipHV = flipMatrixVertical(flipMatrixHorizontal(IDENTITY_TRANSFORM));
    const rot180 = rotateMatrixCw90(rotateMatrixCw90(IDENTITY_TRANSFORM));
    expect(flipHV).toEqual(rot180);
  });

  it("clamps crop position within zoom and frame bounds", async () => {
    const { clampCropPosition } = await import("@/lib/image/crop-math");
    // Media 400x400, crop 200x200 at zoom 1 -> maxOffset = (400*1 - 200)/2 = 100
    expect(
      clampCropPosition(
        { x: 140, y: -120 },
        1,
        { width: 400, height: 400 },
        { width: 200, height: 200 }
      )
    ).toEqual({ x: 100, y: -100 });

    // At zoom 2, maxOffset = (800 - 200)/2 = 300
    expect(
      clampCropPosition(
        { x: 140, y: -120 },
        2,
        { width: 400, height: 400 },
        { width: 200, height: 200 }
      )
    ).toEqual({ x: 140, y: -120 });
  });
});
