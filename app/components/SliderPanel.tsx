"use client";

import { useState } from "react";

export interface SliderDef<T> {
  key: keyof T;
  label: string;
  min: number;
  max: number;
  step: number;
}

interface SliderPanelProps<T extends { [K in keyof T]: number }> {
  title: string;
  sliders: SliderDef<T>[];
  values: T;
  defaults: T;
  onChange: (values: T) => void;
  variant: "light" | "dark";
  side?: "left" | "right";
  defaultOpen?: boolean;
  actions?: { label: string; onClick: () => void }[];
}

/** Floating panel of sliders for tuning a set of numeric parameters */
export function SliderPanel<T extends { [K in keyof T]: number }>({
  title,
  sliders,
  values,
  defaults,
  onChange,
  variant,
  side = "right",
  defaultOpen = false,
  actions = [],
}: SliderPanelProps<T>) {
  const [open, setOpen] = useState(defaultOpen);

  const isLight = variant === "light";
  const bg = isLight ? "rgba(242,236,227,0.95)" : "rgba(42,37,32,0.95)";
  const border = isLight ? "rgba(160,151,137,0.3)" : "rgba(138,126,114,0.3)";
  const text = isLight ? "#6b5e52" : "#c4b8a8";
  const textMuted = isLight ? "#a09789" : "#8a7e72";
  const accent = isLight ? "#8b5e5e" : "#d4c8b8";

  return (
    <div className={`fixed top-4 z-[60] ${side === "left" ? "left-4" : "right-4"}`} style={{ fontFamily: "var(--font-dm-sans)" }}>
      {!open && (
        <button
          onClick={() => setOpen(true)}
          className="w-10 h-10 rounded-full flex items-center justify-center backdrop-blur-sm transition-transform hover:scale-110"
          style={{ background: bg, border: `1px solid ${border}`, color: text }}
          aria-label={`Open ${title}`}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <line x1="4" y1="21" x2="4" y2="14" />
            <line x1="4" y1="10" x2="4" y2="3" />
            <line x1="12" y1="21" x2="12" y2="12" />
            <line x1="12" y1="8" x2="12" y2="3" />
            <line x1="20" y1="21" x2="20" y2="16" />
            <line x1="20" y1="12" x2="20" y2="3" />
            <line x1="1" y1="14" x2="7" y2="14" />
            <line x1="9" y1="8" x2="15" y2="8" />
            <line x1="17" y1="16" x2="23" y2="16" />
          </svg>
        </button>
      )}

      {open && (
        <div
          className="rounded-lg backdrop-blur-sm p-4 w-[280px] max-h-[calc(100svh-2rem)] overflow-y-auto shadow-lg"
          style={{ background: bg, border: `1px solid ${border}` }}
        >
          <div className="flex items-center justify-between mb-4">
            <span className="text-xs font-medium uppercase tracking-wider" style={{ color: textMuted }}>
              {title}
            </span>
            <button
              onClick={() => setOpen(false)}
              className="w-6 h-6 flex items-center justify-center rounded hover:opacity-70 transition-opacity"
              style={{ color: textMuted }}
              aria-label={`Close ${title}`}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
          </div>

          <div className="space-y-3">
            {sliders.map((s) => (
              <div key={String(s.key)}>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[11px]" style={{ color: text }}>
                    {s.label}
                  </label>
                  <span className="text-[11px] tabular-nums" style={{ color: accent }}>
                    {values[s.key]}
                  </span>
                </div>
                <input
                  type="range"
                  min={s.min}
                  max={s.max}
                  step={s.step}
                  value={values[s.key]}
                  onChange={(e) => {
                    const val = parseFloat(e.target.value);
                    onChange({ ...values, [s.key]: Math.round(val * 1000) / 1000 });
                  }}
                  className="w-full h-1 rounded-full appearance-none cursor-pointer"
                  style={{
                    background: `linear-gradient(to right, ${accent} ${((values[s.key] - s.min) / (s.max - s.min)) * 100}%, ${border} ${((values[s.key] - s.min) / (s.max - s.min)) * 100}%)`,
                    accentColor: accent,
                  }}
                />
              </div>
            ))}
          </div>

          {actions.length > 0 && (
            <div className="mt-4 flex gap-2">
              {actions.map((action) => (
                <button
                  key={action.label}
                  onClick={action.onClick}
                  className="flex-1 text-[11px] uppercase tracking-wider py-1.5 rounded transition-opacity hover:opacity-70"
                  style={{ color: textMuted, border: `1px solid ${border}` }}
                >
                  {action.label}
                </button>
              ))}
            </div>
          )}
          <button
            onClick={() => onChange({ ...defaults })}
            className="mt-2 w-full text-[11px] uppercase tracking-wider py-1.5 rounded transition-opacity hover:opacity-70"
            style={{ color: textMuted, border: `1px solid ${border}` }}
          >
            Reset defaults
          </button>
        </div>
      )}
    </div>
  );
}
