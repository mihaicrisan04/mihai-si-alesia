"use client";

import { SliderPanel, type SliderDef } from "@/app/components/SliderPanel";

export interface PileParams {
  canvasWidth: number;
  tightness: number;
  scatter: number;
  rotation: number;
  photoSize: number;
  canvasHeight: number;
  offsetX: number;
  offsetY: number;
  stagger: number;
}

export const defaultPileParams: PileParams = {
  canvasWidth: 80,
  tightness: 4,
  scatter: 2,
  rotation: 35,
  photoSize: 14,
  canvasHeight: 9,
  offsetX: 0,
  offsetY: -1,
  stagger: 30,
};

const sliders: SliderDef<PileParams>[] = [
  { key: "canvasWidth", label: "Canvas width", min: 20, max: 100, step: 1 },
  { key: "tightness", label: "Tightness", min: 0, max: 100, step: 1 },
  { key: "scatter", label: "Scatter", min: 0, max: 50, step: 1 },
  { key: "rotation", label: "Rotation", min: 0, max: 45, step: 1 },
  { key: "photoSize", label: "Photo size", min: 8, max: 35, step: 1 },
  { key: "canvasHeight", label: "Canvas height", min: 3, max: 20, step: 1 },
  { key: "offsetX", label: "Offset X", min: -30, max: 30, step: 1 },
  { key: "offsetY", label: "Offset Y", min: -20, max: 20, step: 1 },
  { key: "stagger", label: "Stagger", min: 0, max: 100, step: 5 },
];

interface PileControlsProps {
  values: PileParams;
  onChange: (params: PileParams) => void;
  variant: "light" | "dark";
  onReshuffle?: () => void;
  onSaveConfig?: () => void;
}

export function PileControls({ values, onChange, variant, onReshuffle, onSaveConfig }: PileControlsProps) {
  const actions = [
    ...(onReshuffle ? [{ label: "Reshuffle", onClick: onReshuffle }] : []),
    ...(onSaveConfig ? [{ label: "Save", onClick: onSaveConfig }] : []),
  ];
  return (
    <SliderPanel
      title="Pile controls"
      sliders={sliders}
      values={values}
      defaults={defaultPileParams}
      onChange={onChange}
      variant={variant}
      actions={actions}
    />
  );
}
