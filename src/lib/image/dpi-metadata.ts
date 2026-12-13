/**
 * Binary DPI metadata injection for JPEG (JFIF APP0) and PNG (pHYs chunk).
 * Ensures print sizes (cm/mm) open at accurate physical dimensions in image viewers & editors.
 */

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

export function computePngCrc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function writeUint16BE(target: Uint8Array, offset: number, value: number): void {
  target[offset] = (value >>> 8) & 0xff;
  target[offset + 1] = value & 0xff;
}

function writeUint32BE(target: Uint8Array, offset: number, value: number): void {
  target[offset] = (value >>> 24) & 0xff;
  target[offset + 1] = (value >>> 16) & 0xff;
  target[offset + 2] = (value >>> 8) & 0xff;
  target[offset + 3] = value & 0xff;
}

function readUint16BE(source: Uint8Array, offset: number): number {
  return (source[offset] << 8) | source[offset + 1];
}

function readUint32BE(source: Uint8Array, offset: number): number {
  return (
    ((source[offset] << 24) |
      (source[offset + 1] << 16) |
      (source[offset + 2] << 8) |
      source[offset + 3]) >>>
    0
  );
}

function clampDpiUint16(dpi: number): number {
  if (!Number.isFinite(dpi) || dpi <= 0) {
    throw new Error("Nilai DPI harus lebih besar dari 0.");
  }
  return Math.max(1, Math.min(65535, Math.round(dpi)));
}

/**
 * Sets or inserts a JFIF APP0 DPI header in JPEG bytes (units = 1 for dots/inch).
 */
export function setJpegDpi(jpegBytes: Uint8Array, dpi: number): Uint8Array {
  if (jpegBytes.length < 4 || jpegBytes[0] !== 0xff || jpegBytes[1] !== 0xd8) {
    throw new Error("Data bukan file JPEG yang valid.");
  }

  const safeDpi = clampDpiUint16(dpi);
  const out = new Uint8Array(jpegBytes);

  // Scan segments after SOI (FF D8) up to SOS (FF DA) looking for JFIF APP0
  let offset = 2;
  while (offset + 4 <= out.length) {
    if (out[offset] !== 0xff) break;
    const marker = out[offset + 1];
    if (marker === 0xda || marker === 0xd9) break; // SOS or EOI

    // Markers without length payload
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) {
      offset += 2;
      continue;
    }

    const segLength = readUint16BE(out, offset + 2);
    if (segLength < 2 || offset + 2 + segLength > out.length) break;

    if (
      marker === 0xe0 &&
      segLength >= 16 &&
      out[offset + 4] === 0x4a && // 'J'
      out[offset + 5] === 0x46 && // 'F'
      out[offset + 6] === 0x49 && // 'I'
      out[offset + 7] === 0x46 && // 'F'
      out[offset + 8] === 0x00
    ) {
      // JFIF layout: [FF E0] [len:2] [JFIF\0:5] [ver:2] [units:1] [Xden:2] [Yden:2]
      out[offset + 11] = 1; // 1 = pixels per inch
      writeUint16BE(out, offset + 12, safeDpi);
      writeUint16BE(out, offset + 14, safeDpi);
      return out;
    }

    offset += 2 + segLength;
  }

  // Insert JFIF APP0 immediately after SOI (FF D8)
  const app0 = new Uint8Array(18);
  app0[0] = 0xff;
  app0[1] = 0xe0;
  writeUint16BE(app0, 2, 16);
  app0[4] = 0x4a; // J
  app0[5] = 0x46; // F
  app0[6] = 0x49; // I
  app0[7] = 0x46; // F
  app0[8] = 0x00;
  app0[9] = 1;
  app0[10] = 1;
  app0[11] = 1; // DPI
  writeUint16BE(app0, 12, safeDpi);
  writeUint16BE(app0, 14, safeDpi);
  app0[16] = 0;
  app0[17] = 0;

  const merged = new Uint8Array(out.length + app0.length);
  merged.set(out.subarray(0, 2), 0);
  merged.set(app0, 2);
  merged.set(out.subarray(2), 2 + app0.length);
  return merged;
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function buildPngPhysChunk(dpi: number): Uint8Array {
  const safeDpi = clampDpiUint16(dpi);
  const pixelsPerMeter = Math.max(1, Math.round(safeDpi / 0.0254));
  const chunk = new Uint8Array(4 + 4 + 9 + 4);
  writeUint32BE(chunk, 0, 9);
  // 'pHYs'
  chunk[4] = 0x70;
  chunk[5] = 0x48;
  chunk[6] = 0x59;
  chunk[7] = 0x73;
  writeUint32BE(chunk, 8, pixelsPerMeter);
  writeUint32BE(chunk, 12, pixelsPerMeter);
  chunk[16] = 1; // unit = meter

  const crc = computePngCrc32(chunk.subarray(4, 17));
  writeUint32BE(chunk, 17, crc);
  return chunk;
}

/**
 * Inserts or replaces the PNG pHYs chunk with exact pixels-per-meter for the requested DPI.
 */
export function setPngDpi(pngBytes: Uint8Array, dpi: number): Uint8Array {
  if (pngBytes.length < 33) {
    throw new Error("Data bukan file PNG yang valid.");
  }
  for (let i = 0; i < PNG_SIGNATURE.length; i++) {
    if (pngBytes[i] !== PNG_SIGNATURE[i]) {
      throw new Error("Header PNG tidak valid.");
    }
  }

  const physChunk = buildPngPhysChunk(dpi);
  const chunksBeforePhys: Uint8Array[] = [];
  const chunksAfterPhys: Uint8Array[] = [];
  let replacedExisting = false;
  let passedIhdr = false;
  let offset = 8;

  while (offset + 12 <= pngBytes.length) {
    const length = readUint32BE(pngBytes, offset);
    const totalChunkLen = 12 + length;
    if (offset + totalChunkLen > pngBytes.length) {
      throw new Error("Struktur chunk PNG rusak.");
    }

    const type = String.fromCharCode(
      pngBytes[offset + 4],
      pngBytes[offset + 5],
      pngBytes[offset + 6],
      pngBytes[offset + 7]
    );
    const slice = pngBytes.subarray(offset, offset + totalChunkLen);

    if (type === "IHDR") {
      chunksBeforePhys.push(slice);
      passedIhdr = true;
    } else if (type === "pHYs") {
      if (!replacedExisting) {
        chunksAfterPhys.push(physChunk);
        replacedExisting = true;
      }
    } else if (!passedIhdr) {
      chunksBeforePhys.push(slice);
    } else {
      chunksAfterPhys.push(slice);
    }

    offset += totalChunkLen;
    if (type === "IEND") break;
  }

  const assembledParts: Uint8Array[] = [
    pngBytes.subarray(0, 8),
    ...chunksBeforePhys,
    ...(replacedExisting ? [] : [physChunk]),
    ...chunksAfterPhys,
  ];

  const totalBytes = assembledParts.reduce((sum, part) => sum + part.length, 0);
  const result = new Uint8Array(totalBytes);
  let cursor = 0;
  for (const part of assembledParts) {
    result.set(part, cursor);
    cursor += part.length;
  }
  return result;
}

export async function applyDpiMetadataToBlob(
  blob: Blob,
  mimeType: "image/jpeg" | "image/png" | "image/webp",
  dpi: number | null | undefined
): Promise<Blob> {
  if (!dpi || !Number.isFinite(dpi) || dpi <= 0 || mimeType === "image/webp") {
    return blob;
  }

  const bytes = new Uint8Array(await blob.arrayBuffer());
  const patched =
    mimeType === "image/jpeg" ? setJpegDpi(bytes, dpi) : setPngDpi(bytes, dpi);
  return new Blob([new Uint8Array(patched)], { type: mimeType });
}
