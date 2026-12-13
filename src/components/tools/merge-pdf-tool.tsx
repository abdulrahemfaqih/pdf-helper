"use client";

import * as React from "react";
import {
  DndContext,
  type DragEndEvent,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  rectSortingStrategy,
  sortableKeyboardCoordinates,
  useSortable,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical, Plus, RotateCcw, Trash2 } from "lucide-react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { toast } from "sonner";
import { FileDropzone } from "@/components/shared/file-dropzone";
import { PdfThumbnail } from "@/components/shared/pdf-thumbnail";
import { ProcessingState } from "@/components/shared/processing-state";
import { ResultState, type ResultNotice } from "@/components/shared/result-state";
import {
  TargetSizeInput,
  type TargetSizePreset,
} from "@/components/shared/target-size-input";
import { ToolWorkspace } from "@/components/shared/tool-workspace";
import { Button } from "@/components/ui/button";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  formatBytes,
  getReadablePdfError,
  getTotalBytes,
  isTotalSizeOverWarningLimit,
  triggerBlobDownload,
  validateSelectedFiles,
} from "@/lib/file-utils";
import { type MergePdfResult, mergePdfFiles } from "@/lib/pdf/merge";
import { disposePdfDocument, loadPdfJsDocument } from "@/lib/pdf/pdfjs-worker";
import {
  type TargetSizeUnit,
  isCompressionAbortedError,
  parseTargetSizeInput,
} from "@/lib/pdf/target-size";
import { getToolBySlug } from "@/lib/tools-config";

interface PdfQueueItem {
  id: string;
  file: File;
  pdfDoc: PDFDocumentProxy;
  pageCount: number;
}

type OutputSizeMode = "unlimited" | "limited";

const MERGE_TARGET_PRESETS: TargetSizePreset[] = [
  { label: "200 KB", value: "200", unit: "KB" },
  { label: "500 KB", value: "500", unit: "KB" },
  { label: "1 MB", value: "1", unit: "MB" },
  { label: "2 MB", value: "2", unit: "MB" },
  { label: "5 MB", value: "5", unit: "MB" },
];

function SortablePdfCard({
  item,
  index,
  onRemove,
}: {
  item: PdfQueueItem;
  index: number;
  onRemove: (id: string) => void;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: item.id });

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`group relative flex flex-col rounded-lg border bg-background p-3 transition-shadow ${
        isDragging ? "z-20 border-primary shadow-md" : "border-border"
      }`}
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <button
          type="button"
          {...attributes}
          {...listeners}
          aria-label={`Geser urutan ${item.file.name}`}
          className="flex items-center gap-1 rounded px-1 py-0.5 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground cursor-grab active:cursor-grabbing"
        >
          <GripVertical className="size-3.5" />
          <span className="font-mono tabular-nums">#{index + 1}</span>
        </button>

        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          aria-label={`Hapus ${item.file.name}`}
          onClick={() => onRemove(item.id)}
          className="text-muted-foreground hover:text-destructive"
        >
          <Trash2 className="size-3.5" />
        </Button>
      </div>

      <PdfThumbnail pdfDoc={item.pdfDoc} pageNumber={1} targetWidth={200} />

      <div className="mt-2.5 min-w-0">
        <p
          className="truncate text-xs font-medium text-foreground"
          title={item.file.name}
        >
          {item.file.name}
        </p>
        <p className="mt-0.5 font-mono text-[11px] text-muted-foreground tabular-nums">
          {item.pageCount} hal. • {formatBytes(item.file.size)}
        </p>
      </div>
    </div>
  );
}

export function MergePdfTool() {
  const tool = getToolBySlug("gabungkan-pdf");
  const addMoreInputRef = React.useRef<HTMLInputElement>(null);
  const abortControllerRef = React.useRef<AbortController | null>(null);

  const [items, setItems] = React.useState<PdfQueueItem[]>([]);
  const [outputMode, setOutputMode] =
    React.useState<OutputSizeMode>("unlimited");
  const [targetValue, setTargetValue] = React.useState("1");
  const [targetUnit, setTargetUnit] = React.useState<TargetSizeUnit>("MB");

  const [stage, setStage] = React.useState<
    "upload" | "workspace" | "processing" | "result"
  >("upload");
  const [progress, setProgress] = React.useState(0);
  const [statusText, setStatusText] = React.useState("Memproses...");
  const [resultData, setResultData] = React.useState<MergePdfResult | null>(
    null
  );

  const itemsRef = React.useRef<PdfQueueItem[]>([]);
  React.useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  React.useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
      for (const item of itemsRef.current) {
        void disposePdfDocument(item.pdfDoc);
      }
    };
  }, []);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const appendFiles = React.useCallback(async (files: File[]) => {
    const loaded: PdfQueueItem[] = [];
    for (const file of files) {
      try {
        const pdfDoc = await loadPdfJsDocument(file);
        loaded.push({
          id: `${file.name}-${file.size}-${crypto.randomUUID()}`,
          file,
          pdfDoc,
          pageCount: pdfDoc.numPages,
        });
      } catch (error) {
        toast.error(`${file.name}: ${getReadablePdfError(error)}`);
      }
    }

    if (loaded.length > 0) {
      setItems((prev) => {
        const next = [...prev, ...loaded];
        if (isTotalSizeOverWarningLimit(next.map((entry) => entry.file))) {
          toast.warning(
            `Total ukuran file (${formatBytes(getTotalBytes(next.map((e) => e.file)))}) melebihi 150 MB.`
          );
        }
        return next;
      });
      setStage("workspace");
    }
  }, []);

  const handleRemove = (id: string) => {
    setItems((prev) => {
      const target = prev.find((item) => item.id === id);
      if (target) {
        void disposePdfDocument(target.pdfDoc);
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
    for (const item of items) {
      void disposePdfDocument(item.pdfDoc);
    }
    setItems([]);
    setResultData(null);
    setProgress(0);
    setStage("upload");
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    setItems((prev) => {
      const oldIndex = prev.findIndex((item) => item.id === active.id);
      const newIndex = prev.findIndex((item) => item.id === over.id);
      if (oldIndex === -1 || newIndex === -1) return prev;
      return arrayMove(prev, oldIndex, newIndex);
    });
  };

  const targetValidation = parseTargetSizeInput(targetValue, targetUnit);

  const handleMerge = async () => {
    if (items.length < 2) {
      toast.error("Tambahkan minimal 2 file PDF untuk digabungkan.");
      return;
    }

    if (
      outputMode === "limited" &&
      (!targetValidation.valid || !targetValidation.targetBytes)
    ) {
      toast.error(targetValidation.error ?? "Batas ukuran tidak valid.");
      return;
    }

    const controller = new AbortController();
    abortControllerRef.current = controller;

    setStage("processing");
    setProgress(5);
    setStatusText("Memulai penggabungan PDF...");

    try {
      const result = await mergePdfFiles(
        items.map((item) => item.file),
        {
          maxTargetBytes:
            outputMode === "limited"
              ? (targetValidation.targetBytes ?? undefined)
              : undefined,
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
        toast.info("Penggabungan PDF dibatalkan.");
      } else {
        toast.error(getReadablePdfError(error));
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
        onFilesSelected={(files) => void appendFiles(files)}
      />
    );
  }

  if (stage === "processing") {
    return (
      <ProcessingState
        statusText={statusText}
        progress={progress}
        onCancel={() => {
          abortControllerRef.current?.abort();
        }}
      />
    );
  }

  if (stage === "result" && resultData) {
    const notices: ResultNotice[] = [];
    let targetStatusNote: string;
    let statusTone: "neutral" | "success" | "warning" = "neutral";

    if (resultData.targetBytes === null) {
      targetStatusNote = "Tanpa batas ukuran (tanpa kompresi tambahan).";
    } else if (resultData.alreadyUnderTarget) {
      targetStatusNote = `Target ${formatBytes(resultData.targetBytes)} terpenuhi langsung tanpa kompresi.`;
      statusTone = "success";
    } else if (resultData.reachedTarget) {
      const detail = resultData.isRasterized
        ? ` (${resultData.selectedDpi ?? 150} DPI, kualitas ${Math.round((resultData.selectedQuality ?? 0.5) * 100)}%)`
        : " (optimasi tanpa rasterisasi)";
      targetStatusNote = `Target ${formatBytes(resultData.targetBytes)} tercapai${detail}.`;
      statusTone = "success";
    } else {
      targetStatusNote = `Target ${formatBytes(resultData.targetBytes)} belum tercapai — hasil terkecil diberikan.`;
      statusTone = "warning";
      notices.push({
        tone: "warning",
        text: `Ukuran gabungan akhir (${formatBytes(resultData.finalBytes)}) masih melebihi batas ${formatBytes(resultData.targetBytes)}. Hasil terkecil tetap disediakan.`,
      });
    }

    if (resultData.isRasterized) {
      notices.push({
        tone: "info",
        text: "Sebagian atau seluruh halaman dirasterisasi menjadi gambar untuk memenuhi batas ukuran, sehingga teks di dalam PDF hasil tidak bisa diseleksi lagi.",
      });
    }

    return (
      <ResultState
        filename={resultData.filename}
        fileSizeBytes={resultData.finalBytes}
        summaryText={`${items.length} file PDF digabungkan. Total input: ${formatBytes(resultData.totalInputBytes)} → Ukuran akhir: ${formatBytes(resultData.finalBytes)}.`}
        notices={notices}
        metrics={[
          {
            name: `Total ${items.length} File Input → Hasil Akhir`,
            beforeBytes: resultData.totalInputBytes,
            afterBytes: resultData.finalBytes,
            note: targetStatusNote,
            statusTone,
          },
        ]}
        onDownload={() =>
          triggerBlobDownload(resultData.blob, resultData.filename)
        }
        onReset={handleReset}
      />
    );
  }

  const totalPages = items.reduce((sum, item) => sum + item.pageCount, 0);
  const totalSize = getTotalBytes(items.map((item) => item.file));
  const isTargetInvalid =
    outputMode === "limited" && !targetValidation.valid;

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
              accept=".pdf"
              multiple
              className="sr-only"
              onChange={(event) => {
                if (event.target.files?.length) {
                  const { valid, rejectedNames } = validateSelectedFiles(
                    Array.from(event.target.files),
                    [".pdf"]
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
            {items.length} File • {totalPages} Halaman
          </span>
        </>
      }
      sidebarContent={
        <div className="space-y-4 text-sm">
          <p className="text-xs leading-relaxed text-muted-foreground">
            Seret kartu dokumen untuk mengatur urutan penggabungan dari kiri ke
            kanan.
          </p>

          <div className="space-y-1.5 rounded-lg border border-border bg-background p-3 text-xs">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Jumlah file</span>
              <span className="font-mono font-medium tabular-nums">
                {items.length}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Total halaman</span>
              <span className="font-mono font-medium tabular-nums">
                {totalPages}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Total ukuran</span>
              <span className="font-mono font-medium tabular-nums">
                {formatBytes(totalSize)}
              </span>
            </div>
          </div>

          <div className="space-y-2">
            <span className="block text-xs font-semibold text-foreground">
              Ukuran Keluaran
            </span>
            <RadioGroup
              value={outputMode}
              onValueChange={(val) =>
                setOutputMode(String(val) as OutputSizeMode)
              }
            >
              <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-border bg-background p-2.5 hover:border-primary/50">
                <RadioGroupItem value="unlimited" className="mt-0.5" />
                <div className="space-y-0.5">
                  <span className="block text-xs font-medium text-foreground">
                    Tanpa Batas
                  </span>
                  <span className="block text-[11px] text-muted-foreground">
                    Gabungkan dokumen tanpa kompresi tambahan.
                  </span>
                </div>
              </label>

              <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-border bg-background p-2.5 hover:border-primary/50">
                <RadioGroupItem value="limited" className="mt-0.5" />
                <div className="space-y-0.5">
                  <span className="block text-xs font-medium text-foreground">
                    Maksimal KB / MB
                  </span>
                  <span className="block text-[11px] text-muted-foreground">
                    Kompres otomatis bila hasil gabungan melebihi batas.
                  </span>
                </div>
              </label>
            </RadioGroup>

            {outputMode === "limited" ? (
              <TargetSizeInput
                label="Ukuran Maksimal Hasil"
                value={targetValue}
                unit={targetUnit}
                presets={MERGE_TARGET_PRESETS}
                helperText="Dokumen digabung dulu, lalu dikompres bila ukurannya melebihi batas (1 KB = 1024 byte)."
                onChange={(nextVal, nextUnit) => {
                  setTargetValue(nextVal);
                  setTargetUnit(nextUnit);
                }}
              />
            ) : null}
          </div>

          {items.length < 2 ? (
            <p className="text-xs text-destructive">
              Tambahkan minimal 1 file PDF lagi untuk mulai menggabungkan.
            </p>
          ) : null}
        </div>
      }
      sidebarAction={
        <Button
          type="button"
          size="lg"
          className="w-full"
          disabled={items.length < 2 || isTargetInvalid}
          onClick={() => void handleMerge()}
        >
          Gabungkan PDF
        </Button>
      }
    >
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragEnd={handleDragEnd}
      >
        <SortableContext
          items={items.map((item) => item.id)}
          strategy={rectSortingStrategy}
        >
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
            {items.map((item, idx) => (
              <SortablePdfCard
                key={item.id}
                item={item}
                index={idx}
                onRemove={handleRemove}
              />
            ))}
          </div>
        </SortableContext>
      </DndContext>
    </ToolWorkspace>
  );
}
