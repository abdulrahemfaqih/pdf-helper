export interface HeicDecodeRequest {
  id: string;
  buffer: ArrayBuffer;
}

export type HeicDecodeResponse =
  | {
      id: string;
      ok: true;
      width: number;
      height: number;
      rgba: ArrayBuffer;
    }
  | {
      id: string;
      ok: false;
      error: string;
    };

interface WorkerGlobalScopeLike {
  onmessage: ((event: MessageEvent<HeicDecodeRequest>) => void) | null;
  postMessage: (
    message: HeicDecodeResponse,
    transfer?: Transferable[]
  ) => void;
}

const workerScope = globalThis as unknown as WorkerGlobalScopeLike;

let libheifPromise: Promise<
  import("libheif-js/libheif-wasm/libheif-bundle.mjs").LibHeifModule
> | null = null;

async function getLibHeif() {
  if (!libheifPromise) {
    libheifPromise = import(
      "libheif-js/libheif-wasm/libheif-bundle.mjs"
    ).then(async (mod) => await mod.default());
  }
  return libheifPromise;
}

workerScope.onmessage = async (event: MessageEvent<HeicDecodeRequest>) => {
  const { id, buffer } = event.data;
  try {
    const libheif = await getLibHeif();
    const decoder = new libheif.HeifDecoder();
    const decodedImages = decoder.decode(new Uint8Array(buffer));

    if (!decodedImages || decodedImages.length === 0) {
      throw new Error("File HEIC/HEIF tidak berisi gambar yang dapat dibaca.");
    }

    const primaryImage = decodedImages[0];
    const width = primaryImage.get_width();
    const height = primaryImage.get_height();

    if (width <= 0 || height <= 0) {
      primaryImage.free?.();
      throw new Error("Dimensi gambar HEIC tidak valid.");
    }

    const rgba = new Uint8ClampedArray(width * height * 4);
    try {
      await new Promise<void>((resolve, reject) => {
        primaryImage.display({ data: rgba, width, height }, (displayData) => {
          if (!displayData) {
            reject(new Error("Dekoder gagal merender piksel gambar HEIC."));
            return;
          }
          resolve();
        });
      });
    } finally {
      for (const img of decodedImages) {
        img.free?.();
      }
    }

    const transferableBuffer = rgba.buffer;
    workerScope.postMessage(
      {
        id,
        ok: true,
        width,
        height,
        rgba: transferableBuffer,
      },
      [transferableBuffer]
    );
  } catch (error) {
    workerScope.postMessage({
      id,
      ok: false,
      error:
        error instanceof Error
          ? error.message
          : "Gagal memproses file HEIC/HEIF.",
    });
  }
};
