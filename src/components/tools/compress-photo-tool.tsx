"use client";

import * as React from "react";
import { Plus, RotateCcw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { FileDropzone } from "@/components/shared/file-dropzone";
import { ProcessingState } from "@/components/shared/processing-state";
import { ResultState, type ResultNotice } from "@/components/shared/result-state";
import {
  TargetSizeInput,
  type TargetSizePreset,
} from "@/components/shared/target-size-input";
import { ToolWorkspace } from "@/components/shared/tool-workspace";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Slider } from "@/components/ui/slider";
import {
  formatBytes,
  getTotalBytes,
  isTotalSizeOverWarningLimit,
  revokeObjectUrls,
  triggerBlobDownload,
  validateSelectedFiles,
} from "@/lib/file-utils";
import {
  type CompressPhotoMode,
  type CompressPhotoResult,
  compressPhotoFiles,
} from "@/lib/image/compress-photo";
import {
  type TargetSizeUnit,
  isCompressionAbortedError,
  parseTargetSizeInput,
} from "@/lib/pdf/target-size";
import { getToolBySlug } from "@/lib/tools-config";

interface PhotoQueueItem {
  id: string;
  file: File;
  previewUrl: string;
}

const PHOTO_TARGET_PRESETS: TargetSizePreset[] = [
  { label: "100 KB", value: "100", unit: "KB" },
  { label: "200 KB", value: "200", unit: "KB" },
  { label: "500 KB", value: "500", unit: "KB" },
  { label: "1 MB", value: "1", unit: "MB" },
];

export function CompressPhotoTool() {
  const tool = getToolBySlug("kompres-foto");
  const addMoreInputRef = React.useRef<HTMLInputElement>(null);
  const abortControllerRef = React.useRef<AbortController | null>(null);

  const [items, setItems] = React.useState<PhotoQueueItem[]>([]);
  const [mode, setMode] = React.useState<CompressPhotoMode>("target");
  const [targetValue, setTargetValue] = React.useState("200");
  const [targetUnit, setTargetUnit] = React.useState<TargetSizeUnit>("KB");
  const [allowDownscale, setAllowDownscale] = React.useState(true);
  const [qualityPercent, setQualityPercent] = React.useState(80);

  const [stage, setStage] = React.useState<
    "upload" | "workspace" | "processing" | "result"
  >("upload");
  const [progress, setProgress] = React.useState(0);
  const [statusText, setStatusText] = React.useState("Memproses...");
  const [resultData, setResultData] =
    React.useState<CompressPhotoResult | null>(null);

  const itemsRef = React.useRef<PhotoQueueItem[]>([]);
  React.useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  React.useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
      revokeObjectUrls(itemsRef.current.map((item) => item.previewUrl));
    };
  }, []);

  const appendFiles = (files: File[]) => {
    const newItems: PhotoQueueItem[] = files.map((file) => ({
      id: `${file.name}-${file.size}-${crypto.randomUUID()}`,
      file,
      previewUrl: URL.createObjectURL(file),
    }));

    setItems((prev) => {
      const next = [...prev, ...newItems];
      if (isTotalSizeOverWarningLimit(next.map((e) => e.file))) {
        toast.warning(
          `Total ukuran foto (${formatBytes(getTotalBytes(next.map((e) => e.file)))}) melebihi 150 MB.`
        );
      }
      return next;
    });
    setStage("workspace");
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
    abortControllerRef.current?.abort();
    revokeObjectUrls(items.map((item) => item.previewUrl));
    setItems([]);
    setResultData(null);
    setProgress(0);
    setStage("upload");
  };

  const targetValidation = parseTargetSizeInput(targetValue, targetUnit);

  const handleCompress = async () => {
    if (items.length === 0) return;

    if (
      mode === "target" &&
      (!targetValidation.valid || !targetValidation.targetBytes)
    ) {
      toast.error(targetValidation.error ?? "Target ukuran tidak valid.");
      return;
    }

    const controller = new AbortController();
    abortControllerRef.current = controller;

    setStage("processing");
    setProgress(5);
    setStatusText("Memulai kompresi foto...");

    try {
      const result = await compressPhotoFiles(
        items.map((item) => item.file),
        {
          mode,
          targetBytes:
            mode === "target"
              ? (targetValidation.targetBytes ?? undefined)
              : undefined,
          allowDownscale,
          qualityPercent,
        },
        (pct, status) => {
          setProgress(pct);
          setStatusText(status);
        },
        controller.signal
      );
      setResultData(result);
      setStage("result");
    } catch (error) {
      if (controller.signal.aborted || isCompressionAbortedError(error)) {
        toast.info("Kompresi foto dibatalkan.");
      } else {
        toast.error(
          error instanceof Error ? error.message : "Gagal mengompres foto."
        );
      }
      setStage("workspace");
    } finally {
      abortControllerRef.current = null;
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
        onFilesSelected={appendFiles}
      />
    );
  }

  if (stage === "processing") {
    return (
      <ProcessingState
        statusText={statusText}
        progress={progress}
        onCancel={() => abortControllerRef.current?.abort()}
      />
    );
  }

  if (stage === "result" && resultData) {
    const savedTotal =
      resultData.totalBeforeBytes > 0
        ? Math.round(
            ((resultData.totalBeforeBytes - resultData.totalAfterBytes) /
              resultData.totalBeforeBytes) *
              100
          )
        : 0;

    const notices: ResultNotice[] = [];
    if (resultData.anyTargetMissed) {
      notices.push({
        tone: "warning",
        text: "Sebagian foto tidak dapat mencapai target ukuran yang diminta. Hasil terkecil tetap disediakan.",
      });
    }

    return (
      <ResultState
        filename={resultData.filename}
        fileSizeBytes={resultData.blob.size}
        summaryText={`Total ukuran: ${formatBytes(resultData.totalBeforeBytes)} → ${formatBytes(resultData.totalAfterBytes)} (${savedTotal >= 0 ? `Hemat ${savedTotal}%` : `+${Math.abs(savedTotal)}%`})`}
        notices={notices}
        metrics={resultData.metrics}
        onDownload={() =>
          triggerBlobDownload(resultData.blob, resultData.filename)
        }
        onReset={handleReset}
      />
    );
  }

  const totalSize = getTotalBytes(items.map((item) => item.file));
  const hasPng = items.some((item) =>
    item.file.name.toLowerCase().endsWith(".png")
  );
  const isTargetInvalid = mode === "target" && !targetValidation.valid;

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
                    appendFiles(valid);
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
      sidebarTitle="Pengaturan Kompresi"
      sidebarContent={
        <div className="space-y-4">
          <RadioGroup
            value={mode}
            onValueChange={(val) => setMode(String(val) as CompressPhotoMode)}
          >
            <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-border bg-background p-3 hover:border-primary/50">
              <RadioGroupItem value="target" className="mt-0.5" />
              <div className="space-y-0.5">
                <span className="block text-sm font-medium text-foreground">
                  Target Ukuran
                </span>
                <span className="block text-xs text-muted-foreground">
                  Atur batas maksimal ukuran KB/MB per foto.
                </span>
              </div>
            </label>

            <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-border bg-background p-3 hover:border-primary/50">
              <RadioGroupItem value="quality" className="mt-0.5" />
              <div className="space-y-0.5">
                <span className="block text-sm font-medium text-foreground">
                  Atur Kualitas Manual
                </span>
                <span className="block text-xs text-muted-foreground">
                  Tentukan persentase kualitas JPG/WebP dengan slider.
                </span>
              </div>
            </label>
          </RadioGroup>

          {mode === "target" ? (
            <div className="space-y-3">
              <TargetSizeInput
                label="Maksimal per Foto"
                value={targetValue}
                unit={targetUnit}
                presets={PHOTO_TARGET_PRESETS}
                helperText="1 KB = 1024 byte. Berlaku per foto."
                onChange={(nextVal, nextUnit) => {
                  setTargetValue(nextVal);
                  setTargetUnit(nextUnit);
                }}
              />

              <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-border bg-background p-3 text-xs">
                <input
                  type="checkbox"
                  checked={allowDownscale}
                  onChange={(event) => setAllowDownscale(event.target.checked)}
                  className="mt-0.5 size-4 rounded border-border accent-primary"
                />
                <span className="leading-relaxed text-foreground">
                  Turunkan dimensi piksel secara bertahap jika penurunan kualitas
                  saja belum cukup mencapai target.
                </span>
              </label>
            </div>
          ) : (
            <div className="space-y-2.5 rounded-lg border border-border bg-background p-3">
              <div className="flex items-center justify-between text-xs">
                <Label className="text-xs font-medium">Kualitas Gambar</Label>
                <span className="font-mono font-semibold text-primary tabular-nums">
                  {qualityPercent}%
                </span>
              </div>
              <Slider
                min={10}
                max={100}
                step={1}
                value={[qualityPercent]}
                onValueChange={(val) => {
                  const next = Array.isArray(val) ? val[0] : Number(val);
                  if (Number.isFinite(next)) setQualityPercent(next);
                }}
              />
              <p className="text-[11px] text-muted-foreground">
                Berlaku untuk JPG dan WebP. Angka lebih rendah menghasilkan file
                lebih kecil.
              </p>
            </div>
          )}

          {hasPng ? (
            <p className="rounded-lg border border-border bg-background p-3 text-[11px] leading-relaxed text-muted-foreground">
              Catatan: Foto PNG bersifat lossless sehingga pengurangan ukuran
              terutama mengandalkan penurunan dimensi (atau konversi ke JPG/WebP
              melalui alat Konversi Format).
            </p>
          ) : null}
        </div>
      }
      sidebarAction={
        <Button
          type="button"
          size="lg"
          className="w-full"
          disabled={items.length === 0 || isTargetInvalid}
          onClick={() => void handleCompress()}
        >
          Kompres Foto
        </Button>
      }
    >
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
        {items.map((item) => (
          <div
            key={item.id}
            className="flex flex-col rounded-lg border border-border bg-background p-2.5"
          >
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
                {formatBytes(item.file.size)}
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

            <p
              className="mt-2 truncate text-xs font-medium text-foreground"
              title={item.file.name}
            >
              {item.file.name}
            </p>
          </div>
        ))}
      </div>
    </ToolWorkspace>
  );
}
