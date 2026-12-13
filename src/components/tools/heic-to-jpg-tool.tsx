"use client";

import * as React from "react";
import { FileImage, Plus, RotateCcw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { FileDropzone } from "@/components/shared/file-dropzone";
import { ProcessingState } from "@/components/shared/processing-state";
import { ResultState, type ResultNotice } from "@/components/shared/result-state";
import { ToolWorkspace } from "@/components/shared/tool-workspace";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Slider } from "@/components/ui/slider";
import {
  formatBytes,
  getTotalBytes,
  isTotalSizeOverWarningLimit,
  triggerBlobDownload,
  validateSelectedFiles,
} from "@/lib/file-utils";
import {
  type HeicConvertResult,
  type HeicOutputFormat,
  convertHeicFiles,
} from "@/lib/image/heic-to-jpg";
import { getToolBySlug } from "@/lib/tools-config";

interface HeicQueueItem {
  id: string;
  file: File;
}

export function HeicToJpgTool() {
  const tool = getToolBySlug("heic-ke-jpg");
  const addMoreInputRef = React.useRef<HTMLInputElement>(null);

  const [items, setItems] = React.useState<HeicQueueItem[]>([]);
  const [targetFormat, setTargetFormat] =
    React.useState<HeicOutputFormat>("jpg");
  const [qualityPercent, setQualityPercent] = React.useState(90);

  const [stage, setStage] = React.useState<
    "upload" | "workspace" | "processing" | "result"
  >("upload");
  const [progress, setProgress] = React.useState(0);
  const [statusText, setStatusText] = React.useState("Memproses...");
  const [resultData, setResultData] = React.useState<HeicConvertResult | null>(
    null
  );

  const appendFiles = (files: File[]) => {
    const newItems: HeicQueueItem[] = files.map((file) => ({
      id: `${file.name}-${file.size}-${crypto.randomUUID()}`,
      file,
    }));

    setItems((prev) => {
      const next = [...prev, ...newItems];
      if (isTotalSizeOverWarningLimit(next.map((e) => e.file))) {
        toast.warning(
          `Total ukuran file (${formatBytes(getTotalBytes(next.map((e) => e.file)))}) melebihi 150 MB.`
        );
      }
      return next;
    });
    setStage("workspace");
  };

  const handleRemove = (id: string) => {
    setItems((prev) => {
      const next = prev.filter((item) => item.id !== id);
      if (next.length === 0) {
        setStage("upload");
      }
      return next;
    });
  };

  const handleReset = () => {
    setItems([]);
    setResultData(null);
    setProgress(0);
    setStage("upload");
  };

  const handleConvert = async () => {
    if (items.length === 0) return;

    setStage("processing");
    setProgress(5);
    setStatusText("Menyiapkan Web Worker HEIC...");

    try {
      const result = await convertHeicFiles(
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
        error instanceof Error ? error.message : "Gagal mengonversi file HEIC."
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
        helperNote="Diproses di Web Worker agar halaman tetap responsif. Jika 1 file gagal, file lainnya tetap lanjut diproses."
        onFilesSelected={appendFiles}
      />
    );
  }

  if (stage === "processing") {
    return <ProcessingState statusText={statusText} progress={progress} />;
  }

  if (stage === "result" && resultData) {
    const notices: ResultNotice[] = [];
    if (resultData.failedCount > 0) {
      notices.push({
        tone: "warning",
        text: `${resultData.failedCount} file gagal dikonversi dan dilewati tanpa menghentikan ${resultData.succeededCount} file yang berhasil.`,
      });
    }

    return (
      <ResultState
        filename={resultData.filename}
        fileSizeBytes={resultData.blob.size}
        summaryText={`${resultData.succeededCount} dari ${items.length} file HEIC berhasil dikonversi ke ${targetFormat.toUpperCase()}.`}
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
              <span>Tambah File</span>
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
              accept=".heic,.heif"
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
            {items.length} File HEIC • {formatBytes(totalSize)}
          </span>
        </>
      }
      sidebarTitle="Format Keluaran"
      sidebarContent={
        <div className="space-y-4">
          <RadioGroup
            value={targetFormat}
            onValueChange={(val) =>
              setTargetFormat(String(val) as HeicOutputFormat)
            }
          >
            <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-border bg-background p-3 hover:border-primary/50">
              <RadioGroupItem value="jpg" className="mt-0.5" />
              <div className="space-y-0.5">
                <span className="block text-sm font-medium text-foreground">
                  JPG
                </span>
                <span className="block text-xs text-muted-foreground">
                  Kompatibel di semua perangkat dengan ukuran hemat.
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
                  Kualitas lossless tanpa kompresi tambahan.
                </span>
              </div>
            </label>
          </RadioGroup>

          {targetFormat === "jpg" ? (
            <div className="space-y-2.5 rounded-lg border border-border bg-background p-3">
              <div className="flex items-center justify-between text-xs">
                <Label className="text-xs font-medium">Kualitas JPG</Label>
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
          ) : null}

          <p className="rounded-lg border border-border bg-background p-3 text-xs leading-relaxed text-muted-foreground">
            Semua file didekode terisolasi di Web Worker. Jika satu file rusak,
            file lain tetap diproses hingga selesai.
          </p>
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
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3">
        {items.map((item, idx) => (
          <div
            key={item.id}
            className="flex items-center justify-between gap-3 rounded-lg border border-border bg-background p-3"
          >
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex size-10 shrink-0 items-center justify-center rounded-md border border-border bg-muted text-muted-foreground">
                <FileImage className="size-5" strokeWidth={1.75} />
              </div>
              <div className="min-w-0">
                <p
                  className="truncate text-xs font-medium text-foreground"
                  title={item.file.name}
                >
                  #{idx + 1} {item.file.name}
                </p>
                <p className="mt-0.5 font-mono text-[11px] text-muted-foreground tabular-nums">
                  {formatBytes(item.file.size)}
                </p>
              </div>
            </div>

            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label={`Hapus ${item.file.name}`}
              onClick={() => handleRemove(item.id)}
              className="shrink-0 text-muted-foreground hover:text-destructive"
            >
              <Trash2 className="size-3.5" />
            </Button>
          </div>
        ))}
      </div>
    </ToolWorkspace>
  );
}
