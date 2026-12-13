declare module "libheif-js/libheif-wasm/libheif-bundle.mjs" {
  export interface HeifDecodedImage {
    get_width(): number;
    get_height(): number;
    display(
      imageData: { data: Uint8ClampedArray; width: number; height: number },
      callback: (displayData: { data: Uint8ClampedArray } | null) => void
    ): void;
    free?: () => void;
  }

  export interface HeifDecoderInstance {
    decode(data: Uint8Array): HeifDecodedImage[];
  }

  export interface LibHeifModule {
    HeifDecoder: new () => HeifDecoderInstance;
  }

  export default function initLibHeif(): Promise<LibHeifModule> | LibHeifModule;
}
