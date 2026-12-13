import { describe, expect, it } from "vitest";
import { setJpegDpi, setPngDpi } from "@/lib/image/dpi-metadata";

function createMinimalJpegWithJfif(): Uint8Array {
  return new Uint8Array([
    0xff, 0xd8, // SOI
    0xff, 0xe0, 0x00, 0x10, // APP0 len=16
    0x4a, 0x46, 0x49, 0x46, 0x00, // "JFIF\0"
    0x01, 0x01, // v1.1
    0x00, // units=0
    0x00, 0x01, 0x00, 0x01, // X=1, Y=1
    0x00, 0x00,
    0xff, 0xd9, // EOI
  ]);
}

function createMinimalJpegWithoutJfif(): Uint8Array {
  return new Uint8Array([
    0xff, 0xd8, // SOI
    0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00, // minimal SOS
    0xff, 0xd9, // EOI
  ]);
}

function createMinimalPng(): Uint8Array {
  // Valid PNG signature + 13-byte IHDR chunk + 0-byte IEND chunk
  return new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    0x00, 0x00, 0x00, 0x0d, // IHDR len=13
    0x49, 0x48, 0x44, 0x52, // 'IHDR'
    0x00, 0x00, 0x00, 0x01, // width=1
    0x00, 0x00, 0x00, 0x01, // height=1
    0x08, 0x06, 0x00, 0x00, 0x00,
    0x1f, 0x15, 0xc4, 0x89, // IHDR CRC
    0x00, 0x00, 0x00, 0x00, // IEND len=0
    0x49, 0x45, 0x4e, 0x44, // 'IEND'
    0xae, 0x42, 0x60, 0x82, // IEND CRC
  ]);
}

describe("dpi-metadata", () => {
  it("updates existing JFIF APP0 DPI in-place", () => {
    const src = createMinimalJpegWithJfif();
    const out = setJpegDpi(src, 300);

    expect(out.length).toBe(src.length);
    expect(out[13]).toBe(1); // units = DPI
    expect((out[14] << 8) | out[15]).toBe(300);
    expect((out[16] << 8) | out[17]).toBe(300);
  });

  it("inserts JFIF APP0 DPI when JPEG lacks APP0", () => {
    const src = createMinimalJpegWithoutJfif();
    const out = setJpegDpi(src, 150);

    expect(out[0]).toBe(0xff);
    expect(out[1]).toBe(0xd8);
    expect(out[2]).toBe(0xff);
    expect(out[3]).toBe(0xe0);
    expect(out[13]).toBe(1);
    expect((out[14] << 8) | out[15]).toBe(150);
    expect((out[16] << 8) | out[17]).toBe(150);
    expect(out.length).toBe(src.length + 18);
  });

  it("inserts and updates PNG pHYs chunk with accurate pixels per meter", () => {
    const src = createMinimalPng();
    const with300 = setPngDpi(src, 300);
    // IHDR ends at byte 33 (8 + 25), so pHYs starts at offset 33
    expect(String.fromCharCode(...with300.subarray(37, 41))).toBe("pHYs");
    const ppm300 =
      ((with300[41] << 24) |
        (with300[42] << 16) |
        (with300[43] << 8) |
        with300[44]) >>>
      0;
    expect(ppm300).toBe(Math.round(300 / 0.0254)); // 11811
    expect(with300[49]).toBe(1); // unit = meter

    // Re-applying with 150 DPI replaces pHYs rather than duplicating it
    const with150 = setPngDpi(with300, 150);
    expect(with150.length).toBe(with300.length);
    const ppm150 =
      ((with150[41] << 24) |
        (with150[42] << 16) |
        (with150[43] << 8) |
        with150[44]) >>>
      0;
    expect(ppm150).toBe(Math.round(150 / 0.0254)); // 5906
  });
});
