"use client";

import { SliderPanel, type SliderDef } from "@/app/components/SliderPanel";

/** How the photos of the hero mosaic fall into place */
export type MosaicParams = {
  /** Window over which photos are let go, in ms */
  releaseMs: number;
  fallMs: number;
  /** Height a photo is released from: 0 is the floor, 1 is the viewer's eye */
  releaseHeight: number;
  /** The ring photos are released from, relative to the screen: 0 is its centre, 1 its edge */
  ringInner: number;
  ringOuter: number;
  /** Turns a photo makes around the centre on its way down */
  swirlTurns: number;
  /** Largest tilt of a photo at release, in radians; it flattens as it lands */
  maxTilt: number;
  /** Largest sideways drift at release, in cells */
  maxDrift: number;
  /** How far off its cell a photo hangs before snapping in at the end of the fall, in cells; 0 turns it off */
  snap: number;
  /** How bright a photo flashes as it lands, from 0 (off) to 1 (white) */
  settleFlash: number;
  settleMs: number;
};

export const defaultMosaicParams: MosaicParams = {
  releaseMs: 2100,
  fallMs: 1100,
  releaseHeight: 0.85,
  ringInner: 0.7,
  ringOuter: 1.85,
  swirlTurns: 0.1,
  maxTilt: 0.05,
  maxDrift: 6,
  snap: 0.5,
  settleFlash: 0.35,
  settleMs: 260,
};

const sliders: SliderDef<MosaicParams>[] = [
  { key: "swirlTurns", label: "Swirl (turns)", min: -1, max: 1, step: 0.01 },
  { key: "ringInner", label: "Ring inner edge", min: 0, max: 1.5, step: 0.05 },
  { key: "ringOuter", label: "Ring outer edge", min: 0.5, max: 2.5, step: 0.05 },
  { key: "releaseHeight", label: "Release height", min: 0.5, max: 0.97, step: 0.01 },
  { key: "releaseMs", label: "Release window (ms)", min: 500, max: 8000, step: 100 },
  { key: "fallMs", label: "Fall time (ms)", min: 300, max: 3000, step: 50 },
  { key: "maxTilt", label: "Tilt", min: 0, max: 1.5, step: 0.05 },
  { key: "maxDrift", label: "Drift", min: 0, max: 8, step: 0.25 },
  { key: "snap", label: "Snap", min: 0, max: 4, step: 0.1 },
  { key: "settleFlash", label: "Landing flash", min: 0, max: 1, step: 0.05 },
  { key: "settleMs", label: "Flash time (ms)", min: 50, max: 800, step: 10 },
];

interface MosaicControlsProps {
  values: MosaicParams;
  onChange: (params: MosaicParams) => void;
  onReplay: () => void;
}

export function MosaicControls({ values, onChange, onReplay }: MosaicControlsProps) {
  const copyConfig = () => {
    const config = JSON.stringify(values, null, 2);
    console.log("Mosaic config:\n" + config);
    navigator.clipboard.writeText(config).catch(() => {});
  };
  return (
    <SliderPanel
      title="Mosaic controls"
      sliders={sliders}
      values={values}
      defaults={defaultMosaicParams}
      onChange={onChange}
      variant="light"
      side="left"
      defaultOpen
      actions={[
        { label: "Replay", onClick: onReplay },
        { label: "Copy", onClick: copyConfig },
      ]}
    />
  );
}
