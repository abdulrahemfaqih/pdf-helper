"use client";

import * as React from "react";
import { Lock, Plus, RotateCcw, Trash2, Unlock } from "lucide-react";
import { toast } from "sonner";
import { FileDropzone } from "@/components/shared/file-dropzone";
import { ProcessingState } from "@/components/shared/processing-state";
import { ResultState } from "@/components/shared/result-state";
import { ToolWorkspace } from "@/components/shared/tool-workspace";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  formatBytes,
  getTotalBytes,
  isTotalSizeOverWarningLimit,
  revokeObjectUrls,
  triggerBlobDownload,
  validateSelectedFiles,
} from "@/lib/file-utils";
import {
  DEFAULT_PHOTO_DPI,
  parsePositiveNumericInput,
  pixelsToUnitValue,
} from "@/lib/image/crop-math";
import { readPhotoDimensions } from "@/lib/image/image-io";
import {
  type ResizePhotoResult,
  type ResizeUnit,
  resizePhotoFiles,
  resolveResizeOutputDimensions,
} from "@/lib/image/resize-photo";
import { getToolBySlug } from "@/lib/tools-config";
import { cn } from "@/lib/utils";

interface ResizeQueueItem {
  id: string;
  file: File;
  previewUrl: string;
  width: number;
  height: number;
}

const PERCENT_PRESETS = ["25", "50", "75", "150"];
const DPI_PRESETS = ["150", "300"];

export function ResizePhotoTool() {
  const tool = getToolBySlug("ubah-ukuran-foto");
  const addMoreInputRef = React.useRef<HTMLInputElement>(null);

  const [items, setItems] = React.useState<ResizeQueueItem[]>([]);
  const [unit, setUnit] = React.useState<ResizeUnit>("px");
  const [rawWidth, setRawWidth] = React.useState("1080");
  const [rawHeight, setRawHeight] = React.useState("1080");
  const [rawPercent, setRawPercent] = React.useState("50");
  const [rawDpi, setRawDpi] = React.useState(String(DEFAULT_PHOTO_DPI));
  const [lockAspectRatio, setLockAspectRatio] = React.useState(true);

  const [stage, setStage] = React.useState<
    "upload" | "workspace" | "processing" | "result"
  >("upload");
  const [progress, setProgress] = React.useState(0);
  const [statusText, setStatusText] = React.useState("Memproses...");
  const [resultData, setResultData] = React.useState<ResizePhotoResult | null>(
    null
  );

  const itemsRef = React.useRef<ResizeQueueItem[]>([]);
  React.useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  React.useEffect(() => {
    return () => {
      revokeObjectUrls(itemsRef.current.map((item) => item.previewUrl));
    };
  }, []);

  const primaryItem = items[0] ?? null;

  const appendFiles = React.useCallback(
    async (files: File[]) => {
      const loaded: ResizeQueueItem[] = [];
      for (const file of files) {
        try {
          const dims = await readPhotoDimensions(file);
          loaded.push({
            id: `${file.name}-${file.size}-${crypto.randomUUID()}`,
            file,
            previewUrl: URL.createObjectURL(file),
            width: dims.width,
            height: dims.height,
          });
        } catch {
          toast.error(`Gagal membaca gambar ${file.name}.`);
        }
      }

      if (loaded.length === 0) return;

      const wasEmpty = itemsRef.current.length === 0;
      if (wasEmpty && loaded[0]) {
        const first = loaded[0];
        setRawWidth(String(first.width));
        setRawHeight(String(first.height));
      }

      setItems((prev) => {
        const next = [...prev, ...loaded];
        if (isTotalSizeOverWarningLimit(next.map((e) => e.file))) {
          toast.warning(
            `Total ukuran foto (${formatBytes(getTotalBytes(next.map((e) => e.file)))}) melebihi 150 MB.`
          );
        }
        return next;
      });
      setStage("workspace");
    },
    []
  );

  const handleUnitChange = (nextUnit: ResizeUnit) => {
    if (nextUnit === unit) return;
    const dpiNum = parsePositiveNumericInput(rawDpi) ?? DEFAULT_PHOTO_DPI;
    if (nextUnit !== "percent" && unit !== "percent" && primaryItem) {
      const wNum = parsePositiveNumericInput(rawWidth);
      const hNum = parsePositiveNumericInput(rawHeight);
      if (wNum !== null && hNum !== null) {
        const curPx = resolveResizeOutputDimensions(
          primaryItem.width,
          primaryItem.height,
          {
            unit,
            rawWidth,
            rawHeight,
            rawPercent,
            rawDpi,
            lockAspectRatio,
          }
        );
        if (curPx.valid) {
          setRawWidth(
            String(pixelsToUnitValue(curPx.widthPx, nextUnit, dpiNum))
          );
          setRawHeight(
            String(pixelsToUnitValue(curPx.heightPx, nextUnit, dpiNum))
          );
        }
      }
    } else if (nextUnit === "cm" && primaryItem) {
      setRawWidth(String(pixelsToUnitValue(primaryItem.width, "cm", dpiNum)));
      setRawHeight(String(pixelsToUnitValue(primaryItem.height, "cm", dpiNum)));
    } else if (nextUnit === "px" && primaryItem) {
      setRawWidth(String(primaryItem.width));
      setRawHeight(String(primaryItem.height));
    }
    setUnit(nextUnit);
  };

  const handleWidthInput = (nextRawW: string) => {
    setRawWidth(nextRawW);
    if (!lockAspectRatio || !primaryItem) return;
    const parsedW = parsePositiveNumericInput(nextRawW);
    if (parsedW === null) return;
    const proportionalH = (parsedW * primaryItem.height) / primaryItem.width;
    setRawHeight(
      unit === "cm"
        ? String(Number(proportionalH.toFixed(2)))
        : String(Math.max(1, Math.round(proportionalH)))
    );
  };

  const handleHeightInput = (nextRawH: string) => {
    setRawHeight(nextRawH);
    if (!lockAspectRatio || !primaryItem) return;
    const parsedH = parsePositiveNumericInput(nextRawH);
    if (parsedH === null) return;
    const proportionalW = (parsedH * primaryItem.width) / primaryItem.height;
    setRawWidth(
      unit === "cm"
        ? String(Number(proportionalW.toFixed(2)))
        : String(Math.max(1, Math.round(proportionalW)))
    );
  };

  const handleToggleLock = () => {
    const nextLocked = !lockAspectRatio;
    setLockAspectRatio(nextLocked);
    if (nextLocked && primaryItem && unit !== "percent") {
      const parsedW = parsePositiveNumericInput(rawWidth);
      if (parsedW !== null) {
        const proportionalH =
          (parsedW * primaryItem.height) / primaryItem.width;
        setRawHeight(
          unit === "cm"
            ? String(Number(proportionalH.toFixed(2)))
            : String(Math.max(1, Math.round(proportionalH)))
        );
      }
    }
  };

  const handleRemove = (id: string) => {
    setItems((prev) => {
      const target = prev.find((item) => item.id === id);
      if (target) {
        URL.revokeObjectURL(target.previewUrl);
      }
      const next = prev.filter((item) => item.id !== id);
      if (next.length === 0) {
        setStage("upload");
      }
      return next;
    });
  };

  const handleReset = () => {
    revokeObjectUrls(items.map((item) => item.previewUrl));
    setItems([]);
    setResultData(null);
    setProgress(0);
    setStage("upload");
  };

  const resizeOptions = {
    unit,
    rawWidth,
    rawHeight,
    rawPercent,
    rawDpi,
    lockAspectRatio,
  };

  const primaryValidation = primaryItem
    ? resolveResizeOutputDimensions(
        primaryItem.width,
        primaryItem.height,
        resizeOptions
      )
    : null;

  const handleResize = async () => {
    if (items.length === 0) return;

    setStage("processing");
    setProgress(5);
    setStatusText("Memulai perubahan ukuran foto...");

    try {
      const result = await resizePhotoFiles(
        items.map((item) => item.file),
        resizeOptions,
        (pct, status) => {
          setProgress(pct);
          setStatusText(status);
        }
      );
      setResultData(result);
      setStage("result");
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Gagal mengubah ukuran foto."
      );
      setStage("workspace");
    }
  };

  if (stage === "upload") {
    return (
      <FileDropzone
        title={tool.title}
        description={tool.description}
        acceptLabel={tool.acceptLabel}
        acceptExtensions={tool.acceptExtensions}
        multiple
        onFilesSelected={(files) => void appendFiles(files)}
      />
    );
  }

  if (stage === "processing") {
    return <ProcessingState statusText={statusText} progress={progress} />;
  }

  if (stage === "result" && resultData) {
    return (
      <ResultState
        filename={resultData.filename}
        fileSizeBytes={resultData.blob.size}
        summaryText={`${items.length} foto berhasil diubah ukurannya tanpa pemotongan.`}
        metrics={resultData.metrics}
        onDownload={() =>
          triggerBlobDownload(resultData.blob, resultData.filename)
        }
        onReset={handleReset}
      />
    );
  }

  const totalSize = getTotalBytes(items.map((item) => item.file));
  const isInvalid = primaryValidation ? !primaryValidation.valid : true;

  return (
    <ToolWorkspace
      toolbar={
        <>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="gap-1.5"
              onClick={() => addMoreInputRef.current?.click()}
            >
              <Plus className="size-3.5" />
              <span>Tambah Foto</span>
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="gap-1.5 text-muted-foreground"
              onClick={handleReset}
            >
              <RotateCcw className="size-3.5" />
              <span>Reset</span>
            </Button>
            <input
              ref={addMoreInputRef}
              type="file"
              accept=".jpg,.jpeg,.png,.webp"
              multiple
              className="sr-only"
              onChange={(event) => {
                if (event.target.files?.length) {
                  const { valid, rejectedNames } = validateSelectedFiles(
                    Array.from(event.target.files),
                    tool.acceptExtensions
                  );
                  if (rejectedNames.length > 0) {
                    toast.error(
                      `Format tidak didukung: ${rejectedNames.join(", ")}`
                    );
                  }
                  if (valid.length > 0) {
                    void appendFiles(valid);
                  }
                  event.target.value = "";
                }
              }}
            />
          </div>

          <span className="font-mono text-xs text-muted-foreground tabular-nums">
            {items.length} Foto • {formatBytes(totalSize)}
          </span>
        </>
      }
      sidebarTitle="Pengaturan Ukuran"
      sidebarContent={
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label className="text-xs font-medium">Satuan</Label>
            <div className="grid grid-cols-3 gap-1 rounded-lg border border-border bg-muted p-1">
              {(
                [
                  { id: "px", label: "Piksel (px)" },
                  { id: "percent", label: "Persen (%)" },
                  { id: "cm", label: "cm (DPI)" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleUnitChange(opt.id)}
                  className={cn(
                    "rounded-md px-2 py-1.5 text-xs font-medium transition-colors",
                    unit === opt.id
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {unit === "percent" ? (
            <div className="space-y-2.5 rounded-lg border border-border bg-background p-3">
              <Label className="text-xs font-medium">Skala Persentase (%)</Label>
              <Input
                type="text"
                inputMode="decimal"
                value={rawPercent}
                onChange={(e) => setRawPercent(e.target.value)}
                placeholder="50"
                className="font-mono text-sm tabular-nums"
              />
              <div className="flex flex-wrap gap-1.5">
                {PERCENT_PRESETS.map((pct) => (
                  <button
                    key={pct}
                    type="button"
                    onClick={() => setRawPercent(pct)}
                    className={cn(
                      "rounded-md border px-2 py-1 font-mono text-[11px] transition-colors",
                      rawPercent.trim() === pct
                        ? "border-primary bg-accent-blue font-medium text-primary"
                        : "border-border bg-card text-foreground hover:border-primary/50"
                    )}
                  >
                    {pct}%
                  </button>
                ))}
              </div>
              <p className="text-[11px] text-muted-foreground">
                Menjaga proporsi asli setiap foto secara otomatis.
              </p>
            </div>
          ) : (
            <div className="space-y-3 rounded-lg border border-border bg-background p-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-foreground">
                  Dimensi ({unit})
                </span>
                <Button
                  type="button"
                  variant={lockAspectRatio ? "secondary" : "outline"}
                  size="xs"
                  onClick={handleToggleLock}
                  className="gap-1.5"
                >
                  {lockAspectRatio ? (
                    <>
                      <Lock className="size-3 text-primary" />
                      <span>Rasio Terkunci</span>
                    </>
                  ) : (
                    <>
                      <Unlock className="size-3" />
                      <span>Bebas</span>
                    </>
                  )}
                </Button>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <Label className="text-[11px] text-muted-foreground">
                    Lebar ({unit})
                  </Label>
                  <Input
                    type="text"
                    inputMode="decimal"
                    value={rawWidth}
                    onChange={(e) => handleWidthInput(e.target.value)}
                    className="font-mono text-sm tabular-nums"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] text-muted-foreground">
                    Tinggi ({unit})
                  </Label>
                  <Input
                    type="text"
                    inputMode="decimal"
                    value={rawHeight}
                    disabled={lockAspectRatio && items.length > 1}
                    onChange={(e) => handleHeightInput(e.target.value)}
                    className="font-mono text-sm tabular-nums"
                  />
                </div>
              </div>

              {unit === "cm" ? (
                <div className="space-y-1.5 border-t border-border pt-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <Label className="text-[11px] text-muted-foreground">
                      DPI Cetak
                    </Label>
                    <div className="flex gap-1">
                      {DPI_PRESETS.map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setRawDpi(preset)}
                          className={cn(
                            "rounded border px-2 py-0.5 font-mono text-[11px]",
                            rawDpi.trim() === preset
                              ? "border-primary bg-accent-blue text-primary"
                              : "border-border bg-card text-muted-foreground"
                          )}
                        >
                          {preset}
                        </button>
                      ))}
                    </div>
                  </div>
                  <Input
                    type="text"
                    inputMode="numeric"
                    value={rawDpi}
                    onChange={(e) => setRawDpi(e.target.value)}
                    className="font-mono text-xs tabular-nums"
                  />
                </div>
              ) : null}

              {items.length > 1 && lockAspectRatio ? (
                <p className="text-[11px] leading-relaxed text-muted-foreground">
                  Pada batch multi-foto dengan rasio terkunci, Lebar menjadi
                  acuan dan Tinggi tiap foto mengikuti rasio aslinya.
                </p>
              ) : null}
            </div>
          )}

          {primaryValidation && !primaryValidation.valid && primaryValidation.error ? (
            <p className="text-xs text-destructive">{primaryValidation.error}</p>
          ) : primaryValidation?.valid ? (
            <p className="rounded-lg border border-border bg-background p-2.5 font-mono text-xs text-foreground tabular-nums">
              {items.length === 1 ? "Hasil: " : "Contoh foto #1: "}
              {primaryValidation.widthPx} × {primaryValidation.heightPx} px
              {primaryValidation.dpiUsed
                ? ` (${primaryValidation.dpiUsed} DPI)`
                : ""}
            </p>
          ) : null}
        </div>
      }
      sidebarAction={
        <Button
          type="button"
          size="lg"
          className="w-full"
          disabled={items.length === 0 || isInvalid}
          onClick={() => void handleResize()}
        >
          Ubah Ukuran Foto
        </Button>
      }
    >
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
        {items.map((item) => {
          const itemPreview = resolveResizeOutputDimensions(
            item.width,
            item.height,
            resizeOptions
          );

          return (
            <div
              key={item.id}
              className="flex flex-col rounded-lg border border-border bg-background p-2.5"
            >
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
                  {item.width}×{item.height}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  aria-label={`Hapus ${item.file.name}`}
                  onClick={() => handleRemove(item.id)}
                  className="text-muted-foreground hover:text-destructive"
                >
                  <Trash2 className="size-3.5" />
                </Button>
              </div>

              <div className="relative flex aspect-square w-full items-center justify-center overflow-hidden rounded-md border border-border bg-muted">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={item.previewUrl}
                  alt={item.file.name}
                  className="h-full w-full object-contain"
                />
              </div>

              <div className="mt-2 min-w-0">
                <p
                  className="truncate text-xs font-medium text-foreground"
                  title={item.file.name}
                >
                  {item.file.name}
                </p>
                <p className="mt-0.5 font-mono text-[11px] text-primary tabular-nums">
                  →{" "}
                  {itemPreview.valid
                    ? `${itemPreview.widthPx}×${itemPreview.heightPx} px`
                    : "Tidak valid"}
                </p>
              </div>
            </div>
          );
        })}
      </div>
    </ToolWorkspace>
  );
}
