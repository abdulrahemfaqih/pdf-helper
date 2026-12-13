"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import type { Area, MediaSize, Point, Size } from "react-easy-crop";
import {
  AlertTriangle,
  Crosshair,
  FlipHorizontal,
  FlipVertical,
  ImagePlus,
  RotateCcw,
  RotateCw,
} from "lucide-react";
import { toast } from "sonner";
import { FileDropzone } from "@/components/shared/file-dropzone";
import { ResultState, type ResultNotice } from "@/components/shared/result-state";
import { ToolWorkspace } from "@/components/shared/tool-workspace";
import {
  CropSizeControls,
  type CropSizeState,
} from "@/components/tools/crop-size-controls";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { formatBytes, triggerBlobDownload } from "@/lib/file-utils";
import {
  DEFAULT_PHOTO_DPI,
  IDENTITY_TRANSFORM,
  type OrthogonalMatrix,
  type PhotoOutputFormat,
  type PixelRect,
  clampCropPosition,
  clampCropRectToBounds,
  clampZoom,
  flipMatrixHorizontal,
  flipMatrixVertical,
  isCropUpscaled,
  isIdentityTransform,
  parsePositiveNumericInput,
  resolveTargetCropDimensions,
  rotateMatrixCw90,
} from "@/lib/image/crop-math";
import {
  type ExportCroppedPhotoResult,
  exportCroppedPhoto,
} from "@/lib/image/crop-photo";
import {
  canvasToPhotoBlob,
  clearCanvas,
  decodePhotoWithExif,
  inferPhotoMime,
  renderTransformedCanvas,
} from "@/lib/image/image-io";
import { getToolBySlug } from "@/lib/tools-config";

const EasyCropper = dynamic(
  () => import("@/components/tools/cropper-canvas-inner"),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full w-full items-center justify-center text-xs text-muted-foreground">
        Memuat editor foto...
      </div>
    ),
  }
);

const FORMAT_LABELS: Record<PhotoOutputFormat, string> = {
  original: "Sama seperti asli",
  jpeg: "JPG (latar putih)",
  png: "PNG (dukung transparan)",
  webp: "WebP (ringan & transparan)",
};

export function CropPhotoTool() {
  const tool = getToolBySlug("potong-foto");
  const replaceInputRef = React.useRef<HTMLInputElement>(null);
  const livePreviewCanvasRef = React.useRef<HTMLCanvasElement>(null);

  const [sourceFile, setSourceFile] = React.useState<File | null>(null);
  const [baseBitmap, setBaseBitmap] = React.useState<ImageBitmap | null>(null);
  const [workingBitmap, setWorkingBitmap] = React.useState<ImageBitmap | null>(
    null
  );
  const [workingUrl, setWorkingUrl] = React.useState<string | null>(null);
  const [transformMatrix, setTransformMatrix] =
    React.useState<OrthogonalMatrix>(IDENTITY_TRANSFORM);

  const [stage, setStage] = React.useState<
    "upload" | "choose-size" | "editor" | "result"
  >("upload");

  const [sizeState, setSizeState] = React.useState<CropSizeState>({
    rawWidth: "3",
    rawHeight: "4",
    unit: "cm",
    rawDpi: String(DEFAULT_PHOTO_DPI),
  });

  const [crop, setCrop] = React.useState<Point>({ x: 0, y: 0 });
  const [zoom, setZoom] = React.useState(1);
  const [isDragging, setIsDragging] = React.useState(false);
  const [croppedAreaPixels, setCroppedAreaPixels] =
    React.useState<PixelRect | null>(null);
  const [mediaSize, setMediaSize] = React.useState<MediaSize | null>(null);
  const [cropSize, setCropSize] = React.useState<Size | null>(null);

  const [outputFormat, setOutputFormat] =
    React.useState<PhotoOutputFormat>("original");
  const [maxKbInput, setMaxKbInput] = React.useState("");
  const [isExporting, setIsExporting] = React.useState(false);
  const [resultData, setResultData] =
    React.useState<ExportCroppedPhotoResult | null>(null);

  // Track active resources for strict unmount cleanup
  const resourcesRef = React.useRef<{
    url: string | null;
    base: ImageBitmap | null;
    working: ImageBitmap | null;
  }>({ url: null, base: null, working: null });

  React.useEffect(() => {
    resourcesRef.current = {
      url: workingUrl,
      base: baseBitmap,
      working: workingBitmap,
    };
  }, [workingUrl, baseBitmap, workingBitmap]);

  React.useEffect(() => {
    return () => {
      if (resourcesRef.current.url) {
        URL.revokeObjectURL(resourcesRef.current.url);
      }
      resourcesRef.current.base?.close();
      if (
        resourcesRef.current.working &&
        resourcesRef.current.working !== resourcesRef.current.base
      ) {
        resourcesRef.current.working.close();
      }
    };
  }, []);

  const cleanupAllResources = React.useCallback(() => {
    if (workingUrl) {
      URL.revokeObjectURL(workingUrl);
    }
    if (baseBitmap) {
      baseBitmap.close();
    }
    if (workingBitmap && workingBitmap !== baseBitmap) {
      workingBitmap.close();
    }
    setWorkingUrl(null);
    setBaseBitmap(null);
    setWorkingBitmap(null);
    setSourceFile(null);
    setCroppedAreaPixels(null);
    setMediaSize(null);
    setCropSize(null);
    setResultData(null);
  }, [baseBitmap, workingBitmap, workingUrl]);

  const rebuildWorkingImage = React.useCallback(
    async (
      nextBase: ImageBitmap,
      file: File,
      matrix: OrthogonalMatrix
    ) => {
      let nextWorkingBitmap: ImageBitmap;
      let nextBlob: Blob;

      if (isIdentityTransform(matrix)) {
        nextWorkingBitmap = nextBase;
        const canvas = renderTransformedCanvas(nextBase, matrix);
        try {
          nextBlob = await canvasToPhotoBlob(canvas, inferPhotoMime(file), 0.94);
        } finally {
          clearCanvas(canvas);
        }
      } else {
        const canvas = renderTransformedCanvas(nextBase, matrix);
        try {
          nextWorkingBitmap = await createImageBitmap(canvas);
          nextBlob = await canvasToPhotoBlob(canvas, inferPhotoMime(file), 0.94);
        } finally {
          clearCanvas(canvas);
        }
      }

      const nextUrl = URL.createObjectURL(nextBlob);

      setWorkingUrl((prevUrl) => {
        if (prevUrl) URL.revokeObjectURL(prevUrl);
        return nextUrl;
      });
      setWorkingBitmap((prevWorking) => {
        if (prevWorking && prevWorking !== nextBase) {
          prevWorking.close();
        }
        return nextWorkingBitmap;
      });
      setTransformMatrix(matrix);
      setCrop({ x: 0, y: 0 });
      setZoom(1);
    },
    []
  );

  const handleLoadFile = React.useCallback(
    async (file: File) => {
      try {
        const decoded = await decodePhotoWithExif(file);
        const canvas = renderTransformedCanvas(decoded, IDENTITY_TRANSFORM);
        let urlBlob: Blob;
        try {
          urlBlob = await canvasToPhotoBlob(
            canvas,
            inferPhotoMime(file),
            0.94
          );
        } finally {
          clearCanvas(canvas);
        }
        const initialUrl = URL.createObjectURL(urlBlob);

        if (workingUrl) URL.revokeObjectURL(workingUrl);
        if (baseBitmap) baseBitmap.close();
        if (workingBitmap && workingBitmap !== baseBitmap) {
          workingBitmap.close();
        }

        setSourceFile(file);
        setBaseBitmap(decoded);
        setWorkingBitmap(decoded);
        setWorkingUrl(initialUrl);
        setTransformMatrix(IDENTITY_TRANSFORM);
        setCrop({ x: 0, y: 0 });
        setZoom(1);
        setCroppedAreaPixels(null);
        setResultData(null);
        setStage("choose-size");
      } catch {
        toast.error(`Gagal membaca foto ${file.name}.`);
      }
    },
    [baseBitmap, workingBitmap, workingUrl]
  );

  const resolvedSize = resolveTargetCropDimensions(
    sizeState.rawWidth,
    sizeState.rawHeight,
    sizeState.unit,
    sizeState.rawDpi
  );

  const handleSizeChangeInEditor = (next: CropSizeState) => {
    setSizeState(next);
    // D2: When target size changes in editor, frame tracks new ratio and photo re-centers
    setCrop({ x: 0, y: 0 });
    setZoom(1);
  };

  const handleRotate90 = async () => {
    if (!baseBitmap || !sourceFile) return;
    const nextMatrix = rotateMatrixCw90(transformMatrix);
    await rebuildWorkingImage(baseBitmap, sourceFile, nextMatrix);
  };

  const handleFlipH = async () => {
    if (!baseBitmap || !sourceFile) return;
    const nextMatrix = flipMatrixHorizontal(transformMatrix);
    await rebuildWorkingImage(baseBitmap, sourceFile, nextMatrix);
  };

  const handleFlipV = async () => {
    if (!baseBitmap || !sourceFile) return;
    const nextMatrix = flipMatrixVertical(transformMatrix);
    await rebuildWorkingImage(baseBitmap, sourceFile, nextMatrix);
  };

  const handleCenterCrop = () => {
    setCrop({ x: 0, y: 0 });
  };

  const handleResetTransform = async () => {
    if (!baseBitmap || !sourceFile) return;
    if (!isIdentityTransform(transformMatrix)) {
      await rebuildWorkingImage(baseBitmap, sourceFile, IDENTITY_TRANSFORM);
    } else {
      setCrop({ x: 0, y: 0 });
      setZoom(1);
    }
  };

  const updateZoomClamped = React.useCallback(
    (nextZoomRaw: number) => {
      const nextZoom = clampZoom(nextZoomRaw, 1, 5);
      setZoom(nextZoom);
      if (mediaSize && cropSize) {
        setCrop((prev) =>
          clampCropPosition(prev, nextZoom, mediaSize, cropSize)
        );
      }
    },
    [cropSize, mediaSize]
  );

  // Keyboard shortcuts (D2): Arrows nudge 1 px (Shift: 10 px), + / - zoom
  const applyEditorKey = React.useCallback(
    (event: {
      key: string;
      shiftKey: boolean;
      target: EventTarget | null;
      preventDefault: () => void;
      stopPropagation: () => void;
    }) => {
      if (stage !== "editor") return false;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)
      ) {
        return false;
      }

      const step = event.shiftKey ? 10 : 1;
      let dx = 0;
      let dy = 0;

      if (event.key === "ArrowLeft") dx = -step;
      else if (event.key === "ArrowRight") dx = step;
      else if (event.key === "ArrowUp") dy = -step;
      else if (event.key === "ArrowDown") dy = step;
      else if (event.key === "+" || event.key === "=") {
        event.preventDefault();
        event.stopPropagation();
        updateZoomClamped(zoom + 0.1);
        return true;
      } else if (event.key === "-" || event.key === "_") {
        event.preventDefault();
        event.stopPropagation();
        updateZoomClamped(zoom - 0.1);
        return true;
      } else {
        return false;
      }

      event.preventDefault();
      event.stopPropagation();
      setCrop((prev) => {
        const candidate = { x: prev.x + dx, y: prev.y + dy };
        if (mediaSize && cropSize) {
          return clampCropPosition(candidate, zoom, mediaSize, cropSize);
        }
        return candidate;
      });
      return true;
    },
    [cropSize, mediaSize, stage, updateZoomClamped, zoom]
  );

  React.useEffect(() => {
    if (stage !== "editor") return;
    const handleWindowKeyDown = (event: KeyboardEvent) => {
      applyEditorKey(event);
    };
    window.addEventListener("keydown", handleWindowKeyDown, true);
    return () => window.removeEventListener("keydown", handleWindowKeyDown, true);
  }, [applyEditorKey, stage]);

  // Render live cropped mini-preview canvas whenever crop coordinates or target dimensions update
  React.useEffect(() => {
    if (
      stage !== "editor" ||
      !workingBitmap ||
      !croppedAreaPixels ||
      !resolvedSize.valid ||
      !resolvedSize.widthPx ||
      !resolvedSize.heightPx
    ) {
      return;
    }

    const canvas = livePreviewCanvasRef.current;
    if (!canvas) return;

    const rafId = window.requestAnimationFrame(() => {
      const targetAspect = resolvedSize.widthPx! / resolvedSize.heightPx!;
      const maxBox = 128;
      const previewW =
        targetAspect >= 1 ? maxBox : Math.max(24, Math.round(maxBox * targetAspect));
      const previewH =
        targetAspect >= 1 ? Math.max(24, Math.round(maxBox / targetAspect)) : maxBox;

      canvas.width = previewW;
      canvas.height = previewH;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      const clamped = clampCropRectToBounds(
        croppedAreaPixels,
        workingBitmap.width,
        workingBitmap.height
      );

      if (
        outputFormat === "jpeg" ||
        (outputFormat === "original" &&
          sourceFile &&
          inferPhotoMime(sourceFile) === "image/jpeg")
      ) {
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, previewW, previewH);
      } else {
        ctx.clearRect(0, 0, previewW, previewH);
      }

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(
        workingBitmap,
        clamped.x,
        clamped.y,
        clamped.width,
        clamped.height,
        0,
        0,
        previewW,
        previewH
      );
    });

    return () => window.cancelAnimationFrame(rafId);
  }, [
    croppedAreaPixels,
    outputFormat,
    resolvedSize.heightPx,
    resolvedSize.valid,
    resolvedSize.widthPx,
    sourceFile,
    stage,
    workingBitmap,
  ]);

  const maxKbParsed = maxKbInput.trim()
    ? parsePositiveNumericInput(maxKbInput)
    : null;
  const maxKbInvalid = maxKbInput.trim() !== "" && maxKbParsed === null;

  const handleDownloadResult = async () => {
    if (
      !workingBitmap ||
      !sourceFile ||
      !croppedAreaPixels ||
      !resolvedSize.valid ||
      !resolvedSize.widthPx ||
      !resolvedSize.heightPx ||
      maxKbInvalid
    ) {
      return;
    }

    setIsExporting(true);
    try {
      const exported = await exportCroppedPhoto({
        workingBitmap,
        originalFile: sourceFile,
        cropAreaPixels: croppedAreaPixels,
        targetWidthPx: resolvedSize.widthPx,
        targetHeightPx: resolvedSize.heightPx,
        outputFormat,
        appliedDpi: resolvedSize.dpiUsed,
        maxFileSizeKb: maxKbParsed,
      });

      setResultData(exported);
      triggerBlobDownload(exported.blob, exported.filename);
      setStage("result");
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Gagal mengekspor foto."
      );
    } finally {
      setIsExporting(false);
    }
  };

  if (stage === "upload") {
    return (
      <FileDropzone
        title={tool.title}
        description={tool.description}
        acceptLabel={tool.acceptLabel}
        acceptExtensions={tool.acceptExtensions}
        multiple={false}
        onFilesSelected={(files) => {
          if (files[0]) void handleLoadFile(files[0]);
        }}
      />
    );
  }

  if (stage === "choose-size" && baseBitmap && sourceFile) {
    return (
      <div className="mx-auto my-6 w-full max-w-xl rounded-xl border border-border bg-card p-6">
        <div className="mb-5 flex items-center justify-between gap-3 border-b border-border pb-4">
          <div className="min-w-0">
            <h1 className="text-lg font-semibold text-foreground">
              Pilih Ukuran Hasil
            </h1>
            <p className="mt-0.5 truncate font-mono text-xs text-muted-foreground tabular-nums">
              {sourceFile.name} • Asli {baseBitmap.width} × {baseBitmap.height}{" "}
              px
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              cleanupAllResources();
              setStage("upload");
            }}
          >
            Ganti Foto
          </Button>
        </div>

        <CropSizeControls
          value={sizeState}
          naturalWidth={baseBitmap.width}
          naturalHeight={baseBitmap.height}
          onChange={setSizeState}
        />

        <div className="mt-6 flex justify-end gap-2">
          <Button
            type="button"
            size="lg"
            disabled={!resolvedSize.valid}
            onClick={() => {
              setCrop({ x: 0, y: 0 });
              setZoom(1);
              setStage("editor");
            }}
          >
            Atur Posisi Foto
          </Button>
        </div>
      </div>
    );
  }

  if (stage === "result" && resultData) {
    const notices: ResultNotice[] = [];
    if (resultData.maxBytesRequested && !resultData.reachedMaxBytes) {
      notices.push({
        tone: "warning",
        text: `Batas maksimal ${Math.round(resultData.maxBytesRequested / 1024)} KB belum tercapai tanpa mengubah dimensi (${resultData.widthPx}×${resultData.heightPx} px). Hasil terkecil (${formatBytes(resultData.blob.size)}) disediakan.`,
      });
    }

    return (
      <ResultState
        filename={resultData.filename}
        fileSizeBytes={resultData.blob.size}
        summaryText={`Dimensi tepat ${resultData.widthPx} × ${resultData.heightPx} px${resolvedSize.dpiUsed ? ` (${resolvedSize.dpiUsed} DPI tertulis ke metadata)` : ""}.`}
        notices={notices}
        downloadLabel="Unduh Lagi"
        secondaryAction={{
          label: "Edit Lagi",
          onClick: () => setStage("editor"),
        }}
        resetLabel="Foto Baru"
        onDownload={() =>
          triggerBlobDownload(resultData.blob, resultData.filename)
        }
        onReset={() => {
          cleanupAllResources();
          setStage("upload");
        }}
      />
    );
  }

  const targetW = resolvedSize.valid && resolvedSize.widthPx ? resolvedSize.widthPx : 300;
  const targetH = resolvedSize.valid && resolvedSize.heightPx ? resolvedSize.heightPx : 400;
  const aspect = targetW / targetH;
  const upscaledWarning =
    croppedAreaPixels !== null &&
    resolvedSize.valid &&
    isCropUpscaled(
      croppedAreaPixels.width,
      croppedAreaPixels.height,
      targetW,
      targetH
    );

  return (
    <div>
      <ToolWorkspace
        toolbar={
          <>
            <div className="flex flex-wrap items-center gap-1.5">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="gap-1.5"
                onClick={() => replaceInputRef.current?.click()}
              >
                <ImagePlus className="size-3.5" />
                <span>Ganti Foto</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="gap-1.5"
                onClick={() => void handleRotate90()}
              >
                <RotateCw className="size-3.5" />
                <span>Putar 90°</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="gap-1.5"
                onClick={() => void handleFlipH()}
              >
                <FlipHorizontal className="size-3.5" />
                <span>Balik H</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="gap-1.5"
                onClick={() => void handleFlipV()}
              >
                <FlipVertical className="size-3.5" />
                <span>Balik V</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="gap-1.5"
                onClick={handleCenterCrop}
              >
                <Crosshair className="size-3.5" />
                <span>Tengahkan</span>
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="gap-1.5 text-muted-foreground"
                onClick={() => void handleResetTransform()}
              >
                <RotateCcw className="size-3.5" />
                <span>Reset</span>
              </Button>
              <input
                ref={replaceInputRef}
                type="file"
                accept=".jpg,.jpeg,.png,.webp"
                className="sr-only"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) {
                    void handleLoadFile(file);
                    event.target.value = "";
                  }
                }}
              />
            </div>

            <span className="font-mono text-xs font-medium text-foreground tabular-nums">
              {targetW} × {targetH} px
            </span>
          </>
        }
        sidebarTitle="Pengaturan Potong & Output"
        sidebarContent={
          <div className="space-y-4">
            <CropSizeControls
              value={sizeState}
              naturalWidth={baseBitmap?.width ?? targetW}
              naturalHeight={baseBitmap?.height ?? targetH}
              onChange={handleSizeChangeInEditor}
              compact
            />

            {upscaledWarning ? (
              <div className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-background p-2.5 text-xs text-foreground">
                <AlertTriangle className="mt-0.5 size-4 shrink-0 text-destructive" />
                <span>
                  Hasil bisa terlihat buram: area foto terpakai (
                  {croppedAreaPixels.width}×{croppedAreaPixels.height} px) lebih
                  kecil dari target {targetW}×{targetH} px.
                </span>
              </div>
            ) : null}

            <div className="space-y-3 rounded-lg border border-border bg-background p-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-medium">Format Keluaran</Label>
                <Select
                  value={outputFormat}
                  onValueChange={(val) =>
                    setOutputFormat(String(val) as PhotoOutputFormat)
                  }
                >
                  <SelectTrigger className="w-full bg-background">
                    <SelectValue>{FORMAT_LABELS[outputFormat]}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {(Object.keys(FORMAT_LABELS) as PhotoOutputFormat[]).map(
                      (fmt) => (
                        <SelectItem key={fmt} value={fmt}>
                          {FORMAT_LABELS[fmt]}
                        </SelectItem>
                      )
                    )}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-medium">
                  Maksimal ukuran file (KB, opsional)
                </Label>
                <Input
                  type="text"
                  inputMode="decimal"
                  placeholder="cth. 200 (tanpa batas jika kosong)"
                  value={maxKbInput}
                  onChange={(e) => setMaxKbInput(e.target.value)}
                  aria-invalid={maxKbInvalid}
                  className="h-8 font-mono text-xs tabular-nums"
                />
                {maxKbInvalid ? (
                  <p className="text-[11px] text-destructive">
                    Masukkan angka KB lebih besar dari 0.
                  </p>
                ) : (
                  <p className="text-[11px] text-muted-foreground">
                    Menurunkan kualitas JPEG/WebP tanpa mengubah dimensi{" "}
                    {targetW}×{targetH} px.
                  </p>
                )}
              </div>
            </div>

            <div className="rounded-lg border border-border bg-background p-3">
              <div className="mb-2 flex items-center justify-between text-xs">
                <span className="font-medium text-foreground">
                  Preview Langsung
                </span>
                <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
                  {targetW} × {targetH} px
                </span>
              </div>
              <div className="flex min-h-[112px] items-center justify-center rounded-md border border-border bg-muted p-2">
                <canvas
                  ref={livePreviewCanvasRef}
                  className="max-h-28 max-w-full rounded-xs border border-border/60"
                />
              </div>
            </div>
          </div>
        }
        sidebarAction={
          <Button
            type="button"
            size="lg"
            className="w-full"
            disabled={
              !resolvedSize.valid ||
              !croppedAreaPixels ||
              maxKbInvalid ||
              isExporting
            }
            onClick={() => void handleDownloadResult()}
          >
            {isExporting ? "Menyiapkan File..." : "Unduh Hasil"}
          </Button>
        }
      >
        <div className="space-y-3">
          <div
            tabIndex={0}
            aria-label="Kanvas potong foto. Gunakan drag, scroll, panah 1px (Shift 10px), serta + dan - untuk zoom."
            className="relative h-[380px] w-full overflow-hidden rounded-xl border border-border bg-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:h-[480px]"
          >
            {workingUrl ? (
              <EasyCropper
                image={workingUrl}
                crop={crop}
                zoom={zoom}
                minZoom={1}
                maxZoom={5}
                rotation={0}
                aspect={aspect}
                cropShape="rect"
                objectFit="contain"
                restrictPosition
                zoomWithScroll
                zoomSpeed={0.4}
                showGrid={isDragging}
                roundCropAreaPixels
                onCropChange={(nextCrop) => setCrop(nextCrop)}
                onZoomChange={(nextZoom) => updateZoomClamped(nextZoom)}
                onCropComplete={(_area: Area, areaPixels: Area) =>
                  setCroppedAreaPixels(areaPixels)
                }
                onCropAreaChange={(_area: Area, areaPixels: Area) =>
                  setCroppedAreaPixels(areaPixels)
                }
                onMediaLoaded={(m) => setMediaSize(m)}
                onCropSizeChange={(s) => setCropSize(s)}
                onInteractionStart={() => setIsDragging(true)}
                onInteractionEnd={() => setIsDragging(false)}
              />
            ) : null}
          </div>

          <div className="flex flex-col gap-3 rounded-lg border border-border bg-card px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-1 items-center gap-3">
              <Label className="shrink-0 text-xs font-medium">Zoom</Label>
              <Slider
                min={1}
                max={5}
                step={0.05}
                value={[zoom]}
                onValueChange={(val) => {
                  const next = Array.isArray(val) ? val[0] : Number(val);
                  if (Number.isFinite(next)) updateZoomClamped(next);
                }}
                className="flex-1"
              />
              <span className="w-12 shrink-0 text-right font-mono text-xs font-semibold text-primary tabular-nums">
                {Math.round(zoom * 100)}%
              </span>
            </div>

            <p className="text-[11px] text-muted-foreground">
              Geser: Drag atau Panah (Shift: 10 px) • Zoom: Slider, Scroll,
              Pinch, atau + / -
            </p>
          </div>
        </div>
      </ToolWorkspace>
    </div>
  );
}
