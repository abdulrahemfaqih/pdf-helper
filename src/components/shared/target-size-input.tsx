"use client";

import * as React from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  type TargetSizeUnit,
  parseTargetSizeInput,
} from "@/lib/pdf/target-size";
import { cn } from "@/lib/utils";

export interface TargetSizePreset {
  label: string;
  value: string;
  unit: TargetSizeUnit;
}

interface TargetSizeInputProps {
  label?: string;
  value: string;
  unit: TargetSizeUnit;
  presets: TargetSizePreset[];
  helperText?: string;
  onChange: (value: string, unit: TargetSizeUnit) => void;
}

export function TargetSizeInput({
  label = "Batas Ukuran",
  value,
  unit,
  presets,
  helperText = "1 KB = 1024 byte.",
  onChange,
}: TargetSizeInputProps) {
  const inputId = React.useId();
  const validation = parseTargetSizeInput(value, unit);

  return (
    <div className="space-y-2.5 rounded-lg border border-border bg-background p-3">
      <div className="space-y-1.5">
        <Label htmlFor={inputId} className="text-xs font-medium text-foreground">
          {label}
        </Label>
        <div className="flex items-center gap-2">
          <Input
            id={inputId}
            type="text"
            inputMode="decimal"
            value={value}
            onChange={(event) => onChange(event.target.value, unit)}
            placeholder="cth. 500"
            aria-invalid={!validation.valid}
            className="h-8 flex-1 font-mono text-sm tabular-nums"
          />
          <div
            role="group"
            aria-label="Satuan ukuran"
            className="inline-flex h-8 shrink-0 overflow-hidden rounded-lg border border-border bg-muted p-0.5"
          >
            {(["KB", "MB"] as const).map((option) => {
              const active = unit === option;
              return (
                <button
                  key={option}
                  type="button"
                  onClick={() => onChange(value, option)}
                  className={cn(
                    "rounded-md px-2.5 text-xs font-medium transition-colors",
                    active
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  {option}
                </button>
              );
            })}
          </div>
        </div>
        {!validation.valid && validation.error ? (
          <p className="text-[11px] text-destructive">{validation.error}</p>
        ) : null}
      </div>

      <div className="space-y-1">
        <span className="block text-[11px] text-muted-foreground">
          Preset cepat:
        </span>
        <div className="flex flex-wrap gap-1.5">
          {presets.map((preset) => {
            const isActive =
              value.trim() === preset.value && unit === preset.unit;
            return (
              <button
                key={preset.label}
                type="button"
                onClick={() => onChange(preset.value, preset.unit)}
                className={cn(
                  "rounded-md border px-2 py-1 font-mono text-[11px] transition-colors",
                  isActive
                    ? "border-primary bg-accent-blue font-medium text-primary"
                    : "border-border bg-card text-foreground hover:border-primary/50"
                )}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      </div>

      {helperText ? (
        <p className="text-[11px] leading-relaxed text-muted-foreground">
          {helperText}
        </p>
      ) : null}
    </div>
  );
}
