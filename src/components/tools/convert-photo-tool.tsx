"use client";

import * as React from "react";
import { Plus, RotateCcw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { FileDropzone } from "@/components/shared/file-dropzone";
import { ProcessingState } from "@/components/shared/processing-state";
import { ResultState } from "@/components/shared/result-state";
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
  type ConvertPhotoResult,
  convertPhotoFormats,
} from "@/lib/image/convert-photo";
import type { PhotoExtension } from "@/lib/image/image-io";
import { getToolBySlug } from "@/lib/tools-config";

interface ConvertQueueItem {
  id: string;
  file: File;
  previewUrl: string;
}

export function ConvertPhotoTool() {
  const tool = getToolBySlug("konversi-foto");
  const addMoreInputRef = React.useRef<HTMLInputElement>(null);

  const [items, setItems] = React.useState<ConvertQueueItem[]>([]);
  const [targetFormat, setTargetFormat] =
    React.useState<PhotoExtension>("jpg");
  const [qualityPercent, setQualityPercent] = React.useState(90);

  const [stage, setStage] = React.useState<
    "upload" | "workspace" | "processing" | "result"
  >("upload");
  const [progress, setProgress] = React.useState(0);
  const [statusText, setStatusText] = React.useState("Memproses...");
  const [resultData, setResultData] = React.useState<ConvertPhotoResult | null>(
    null
  );

  const itemsRef = React.useRef<ConvertQueueItem[]>([]);
  React.useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  React.useEffect(() => {
    return () => {
      revokeObjectUrls(itemsRef.current.map((item) => item.previewUrl));
    };
  }, []);

  const appendFiles = (files: File[]) => {
    const newItems: ConvertQueueItem[] = files.map((file) => ({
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
    revokeObjectUrls(items.map((item) => item.previewUrl));
    setItems([]);
    setResultData(null);
    setProgress(0);
    setStage("upload");
  };

  const handleConvert = async () => {
    if (items.length === 0) return;

    setStage("processing");
    setProgress(5);
    setStatusText("Memulai konversi format...");

    try {
      const result = await convertPhotoFormats(
        items.map((item) => item.file),
        { targetFormat, qualityPercent },
        (pct, status) => {
          setProgress(pct);
          setStatusText(status);
        }
      );
      setResultData(result);
      setStage("result");
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Gagal mengonversi format foto."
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
        onFilesSelected={appendFiles}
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
        summaryText={`${items.length} foto berhasil dikonversi ke format ${targetFormat.toUpperCase()}.`}
        metrics={resultData.metrics}
        onDownload={() =>
          triggerBlobDownload(resultData.blob, resultData.filename)
        }
        onReset={handleReset}
      />
    );
  }

  const totalSize = getTotalBytes(items.map((item) => item.file));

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
      sidebarTitle="Format Tujuan"
      sidebarContent={
        <div className="space-y-4">
          <RadioGroup
            value={targetFormat}
            onValueChange={(val) =>
              setTargetFormat(String(val) as PhotoExtension)
            }
          >
            <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-border bg-background p-3 hover:border-primary/50">
              <RadioGroupItem value="jpg" className="mt-0.5" />
              <div className="space-y-0.5">
                <span className="block text-sm font-medium text-foreground">
                  JPG
                </span>
                <span className="block text-xs text-muted-foreground">
                  Ukuran hemat dengan latar putih untuk foto transparan.
                </span>
              </div>
            </label>

            <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-border bg-background p-3 hover:border-primary/50">
              <RadioGroupItem value="png" className="mt-0.5" />
              <div className="space-y-0.5">
                <span className="block text-sm font-medium text-foreground">
                  PNG
                </span>
                <span className="block text-xs text-muted-foreground">
                  Lossless dan mempertahankan latar transparan.
                </span>
              </div>
            </label>

            <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-border bg-background p-3 hover:border-primary/50">
              <RadioGroupItem value="webp" className="mt-0.5" />
              <div className="space-y-0.5">
                <span className="block text-sm font-medium text-foreground">
                  WebP
                </span>
                <span className="block text-xs text-muted-foreground">
                  Format web modern, sangat ringan dan dukung transparansi.
                </span>
              </div>
            </label>
          </RadioGroup>

          {targetFormat === "jpg" || targetFormat === "webp" ? (
            <div className="space-y-2.5 rounded-lg border border-border bg-background p-3">
              <div className="flex items-center justify-between text-xs">
                <Label className="text-xs font-medium">Kualitas Output</Label>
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
            </div>
          ) : (
            <p className="rounded-lg border border-border bg-background p-3 text-xs text-muted-foreground">
              PNG menggunakan kompresi lossless tanpa pengurangan kualitas piksel.
            </p>
          )}
        </div>
      }
      sidebarAction={
        <Button
          type="button"
          size="lg"
          className="w-full"
          disabled={items.length === 0}
          onClick={() => void handleConvert()}
        >
          Konversi ke {targetFormat.toUpperCase()}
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
