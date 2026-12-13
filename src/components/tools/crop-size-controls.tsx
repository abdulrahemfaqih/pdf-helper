"use client";

import * as React from "react";
import { ArrowLeftRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  DEFAULT_PHOTO_DPI,
  DIGITAL_CROP_PRESETS,
  PRINT_CROP_PRESETS,
  type PhotoSizeUnit,
  pixelsToUnitValue,
  resolveTargetCropDimensions,
} from "@/lib/image/crop-math";
import { cn } from "@/lib/utils";

export interface CropSizeState {
  rawWidth: string;
  rawHeight: string;
  unit: PhotoSizeUnit;
  rawDpi: string;
}

interface CropSizeControlsProps {
  value: CropSizeState;
  naturalWidth: number;
  naturalHeight: number;
  onChange: (next: CropSizeState) => void;
  compact?: boolean;
}

export function CropSizeControls({
  value,
  naturalWidth,
  naturalHeight,
  onChange,
  compact = false,
}: CropSizeControlsProps) {
  const resolution = resolveTargetCropDimensions(
    value.rawWidth,
    value.rawHeight,
    value.unit,
    value.rawDpi
  );

  const handleUnitChange = (nextUnit: PhotoSizeUnit) => {
    if (nextUnit === value.unit) return;
    const dpiNum = Number(value.rawDpi) > 0 ? Number(value.rawDpi) : DEFAULT_PHOTO_DPI;
    if (resolution.valid && resolution.widthPx && resolution.heightPx) {
      onChange({
        ...value,
        unit: nextUnit,
        rawWidth: String(
          pixelsToUnitValue(resolution.widthPx, nextUnit, dpiNum)
        ),
        rawHeight: String(
          pixelsToUnitValue(resolution.heightPx, nextUnit, dpiNum)
        ),
      });
    } else {
      onChange({ ...value, unit: nextUnit });
    }
  };

  const handleSwap = () => {
    onChange({
      ...value,
      rawWidth: value.rawHeight,
      rawHeight: value.rawWidth,
    });
  };

  const handleOriginalPreset = () => {
    const clampedW = Math.min(10_000, Math.max(16, naturalWidth));
    const clampedH = Math.min(10_000, Math.max(16, naturalHeight));
    onChange({
      ...value,
      unit: "px",
      rawWidth: String(clampedW),
      rawHeight: String(clampedH),
    });
  };

  const isOriginalPresetActive =
    value.unit === "px" &&
    Number(value.rawWidth) === Math.min(10_000, Math.max(16, naturalWidth)) &&
    Number(value.rawHeight) === Math.min(10_000, Math.max(16, naturalHeight));

  return (
    <div className="space-y-3">
      <div className="space-y-1.5">
        <span className="block text-[11px] font-medium text-muted-foreground">
          Preset Cetak (300 DPI)
        </span>
        <div className="flex flex-wrap gap-1.5">
          {PRINT_CROP_PRESETS.map((preset) => {
            const active =
              value.unit === "cm" &&
              value.rawWidth.trim() === String(preset.width) &&
              value.rawHeight.trim() === String(preset.height);
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() =>
                  onChange({
                    unit: "cm",
                    rawWidth: String(preset.width),
                    rawHeight: String(preset.height),
                    rawDpi: value.rawDpi || String(DEFAULT_PHOTO_DPI),
                  })
                }
                className={cn(
                  "rounded-md border px-2 py-1 font-mono text-[11px] transition-colors",
                  active
                    ? "border-primary bg-accent-blue font-medium text-primary"
                    : "border-border bg-background text-foreground hover:border-primary/50"
                )}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="space-y-1.5">
        <span className="block text-[11px] font-medium text-muted-foreground">
          Preset Digital & Asli
        </span>
        <div className="flex flex-wrap gap-1.5">
          {DIGITAL_CROP_PRESETS.map((preset) => {
            const active =
              value.unit === "px" &&
              value.rawWidth.trim() === String(preset.width) &&
              value.rawHeight.trim() === String(preset.height);
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() =>
                  onChange({
                    ...value,
                    unit: "px",
                    rawWidth: String(preset.width),
                    rawHeight: String(preset.height),
                  })
                }
                className={cn(
                  "rounded-md border px-2 py-1 font-mono text-[11px] transition-colors",
                  active
                    ? "border-primary bg-accent-blue font-medium text-primary"
                    : "border-border bg-background text-foreground hover:border-primary/50"
                )}
              >
                {preset.width}×{preset.height}
              </button>
            );
          })}
          <button
            type="button"
            onClick={handleOriginalPreset}
            className={cn(
              "rounded-md border px-2 py-1 text-[11px] font-medium transition-colors",
              isOriginalPresetActive
                ? "border-primary bg-accent-blue text-primary"
                : "border-border bg-background text-foreground hover:border-primary/50"
            )}
          >
            Ukuran Asli ({naturalWidth}×{naturalHeight})
          </button>
        </div>
      </div>

      <div className="space-y-2.5 rounded-lg border border-border bg-background p-3">
        <div className="flex items-center justify-between gap-2">
          <Label className="text-xs font-medium">Ukuran Kustom</Label>
          <div className="inline-flex rounded-md border border-border bg-muted p-0.5 text-[11px]">
            {(["px", "cm", "mm"] as const).map((u) => (
              <button
                key={u}
                type="button"
                onClick={() => handleUnitChange(u)}
                className={cn(
                  "rounded px-2 py-0.5 font-mono font-medium transition-colors",
                  value.unit === u
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                {u}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-end gap-1.5">
          <div className="flex-1 space-y-1">
            <Label className="text-[11px] text-muted-foreground">
              Lebar ({value.unit})
            </Label>
            <Input
              type="text"
              inputMode="decimal"
              value={value.rawWidth}
              onChange={(e) =>
                onChange({ ...value, rawWidth: e.target.value })
              }
              aria-label={`Lebar (${value.unit})`}
              className="h-8 font-mono text-sm tabular-nums"
            />
          </div>

          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            onClick={handleSwap}
            title="Tukar Lebar & Tinggi"
            aria-label="Tukar Lebar dan Tinggi"
            className="shrink-0"
          >
            <ArrowLeftRight className="size-3.5" />
          </Button>

          <div className="flex-1 space-y-1">
            <Label className="text-[11px] text-muted-foreground">
              Tinggi ({value.unit})
            </Label>
            <Input
              type="text"
              inputMode="decimal"
              value={value.rawHeight}
              onChange={(e) =>
                onChange({ ...value, rawHeight: e.target.value })
              }
              aria-label={`Tinggi (${value.unit})`}
              className="h-8 font-mono text-sm tabular-nums"
            />
          </div>
        </div>

        {value.unit === "cm" || value.unit === "mm" ? (
          <div className="space-y-1.5 border-t border-border pt-2">
            <div className="flex items-center justify-between gap-2">
              <Label className="text-[11px] text-muted-foreground">
                Resolusi Cetak (DPI)
              </Label>
              <div className="flex gap-1">
                {["150", "300"].map((presetDpi) => (
                  <button
                    key={presetDpi}
                    type="button"
                    onClick={() => onChange({ ...value, rawDpi: presetDpi })}
                    className={cn(
                      "rounded border px-2 py-0.5 font-mono text-[11px]",
                      value.rawDpi.trim() === presetDpi
                        ? "border-primary bg-accent-blue text-primary"
                        : "border-border bg-card text-muted-foreground"
                    )}
                  >
                    {presetDpi}
                  </button>
                ))}
              </div>
            </div>
            <Input
              type="text"
              inputMode="numeric"
              value={value.rawDpi}
              onChange={(e) => onChange({ ...value, rawDpi: e.target.value })}
              aria-label="Nilai DPI"
              className="h-8 font-mono text-xs tabular-nums"
            />
          </div>
        ) : null}

        {resolution.valid && resolution.widthPx && resolution.heightPx ? (
          <p
            className={cn(
              "rounded border border-border bg-muted px-2.5 py-1.5 font-mono text-foreground tabular-nums",
              compact ? "text-[11px]" : "text-xs"
            )}
          >
            {value.unit === "cm" || value.unit === "mm"
              ? `${value.rawWidth.trim()} × ${value.rawHeight.trim()} ${value.unit} = ${resolution.widthPx} × ${resolution.heightPx} px (${resolution.dpiUsed} DPI)`
              : `Ukuran hasil: ${resolution.widthPx} × ${resolution.heightPx} px`}
          </p>
        ) : resolution.error ? (
          <p className="text-[11px] text-destructive">{resolution.error}</p>
        ) : null}
      </div>
    </div>
  );
}
