"use client";

import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "motion/react";
import type { Mosaic } from "@/app/lib/mosaic";

/** Window over which tiles start dropping */
const RAIN_MS = 3200;
/** Share of that window spent letting the bottom rows go first; the rest is random */
const BOTTOM_FIRST = 0.35;
/** Fall time of a tile crossing the whole canvas; shorter drops scale by sqrt, like gravity */
const FULL_FALL_MS = 950;
const MIN_FALL_MS = 320;
const MAX_PIXEL_RATIO = 2;

interface Drop {
  col: number;
  row: number;
  startsAt: number;
  /** Multiplier on the fall time, so neighbours don't drop in lockstep */
  fallScale: number;
}

/** Drops in the order they start, so a frame can stop at the first one still waiting */
function scheduleRain(cols: number, rows: number): Drop[] {
  const drops: Drop[] = [];
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const bottomFirst = (1 - (row + 1) / rows) * BOTTOM_FIRST;
      const scatter = Math.random() * (1 - BOTTOM_FIRST);
      drops.push({ col, row, startsAt: (bottomFirst + scatter) * RAIN_MS, fallScale: 0.85 + Math.random() * 0.3 });
    }
  }
  return drops.sort((a, b) => a.startsAt - b.startsAt);
}

const pixelRatio = () => Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO);

/** Smallest source that still fills `devicePixels` across, else the largest */
function pickSource(sources: Mosaic["sources"], devicePixels: number) {
  return sources.find((source) => source.width >= devicePixels) ?? sources[sources.length - 1];
}

export function MosaicHero({ mosaic }: { mosaic: Mosaic }) {
  const { sources, cols, rows } = mosaic;
  const boxRef = useRef<HTMLButtonElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const reducedMotion = useReducedMotion();
  const [replay, setReplay] = useState(0);

  useEffect(() => {
    const box = boxRef.current;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!box || !canvas || !ctx) return;

    const image = new Image();
    const landed = document.createElement("canvas");
    const landedCtx = landed.getContext("2d")!;
    const drops = scheduleRain(cols, rows);
    const hasLanded = new Uint8Array(drops.length);
    let firstFalling = 0;
    let startedAt = 0;
    let frame = 0;
    // Canvas geometry in device pixels; `sky` is the strip above the picture tiles fall through
    let tile = 0;
    let sky = 0;

    const isRaining = () => firstFalling < drops.length;

    const drawTile = (target: CanvasRenderingContext2D, drop: Drop, y: number) => {
      const sw = image.naturalWidth / cols;
      const sh = image.naturalHeight / rows;
      target.drawImage(image, drop.col * sw, drop.row * sh, sw, sh, drop.col * tile, y, tile, tile);
    };

    const drawFinished = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(image, 0, sky, tile * cols, tile * rows);
    };

    const measure = () => {
      const rect = box.getBoundingClientRect();
      const skyCss = rect.top + window.scrollY;
      tile = Math.max(1, Math.round((rect.width * pixelRatio()) / cols));
      sky = Math.round((skyCss * tile * cols) / rect.width);
      canvas.width = landed.width = tile * cols;
      canvas.height = landed.height = tile * rows + sky;
      canvas.style.height = `${rect.height + skyCss}px`;
      if (!isRaining()) return drawFinished();
      drops.forEach((drop, i) => {
        if (hasLanded[i]) drawTile(landedCtx, drop, sky + drop.row * tile);
      });
    };

    const render = (now: number) => {
      const elapsed = now - startedAt;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(landed, 0, 0);

      while (firstFalling < drops.length && hasLanded[firstFalling]) firstFalling++;
      for (let i = firstFalling; i < drops.length && drops[i].startsAt <= elapsed; i++) {
        if (hasLanded[i]) continue;
        const drop = drops[i];
        const restY = sky + drop.row * tile;
        const distance = restY + tile;
        const fallMs = Math.max(MIN_FALL_MS, FULL_FALL_MS * drop.fallScale * Math.sqrt(distance / canvas.height));
        const progress = (elapsed - drop.startsAt) / fallMs;
        if (progress >= 1) {
          hasLanded[i] = 1;
          drawTile(landedCtx, drop, restY);
          drawTile(ctx, drop, restY);
        } else {
          drawTile(ctx, drop, -tile + distance * progress * progress);
        }
      }

      if (isRaining()) {
        frame = requestAnimationFrame(render);
      } else {
        drawFinished();
      }
    };

    // The box's page offset feeds `sky`, so the window is watched as well as the box
    const resize = new ResizeObserver(measure);

    image.onload = () => {
      if (reducedMotion) firstFalling = drops.length;
      startedAt = performance.now();
      resize.observe(box);
      window.addEventListener("resize", measure);
      if (isRaining()) frame = requestAnimationFrame(render);
    };
    image.src = pickSource(sources, box.getBoundingClientRect().width * pixelRatio()).src;

    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      window.removeEventListener("resize", measure);
      image.onload = null;
    };
  }, [sources, cols, rows, reducedMotion, replay]);

  return (
    <button
      ref={boxRef}
      type="button"
      aria-label="Mihai & Alesia, a picture made of all our pictures. Press to replay."
      onClick={() => setReplay((n) => n + 1)}
      className="relative block cursor-pointer"
      style={{ aspectRatio: `${cols} / ${rows}`, width: `min(100%, calc(70svh * ${cols / rows}))` }}
    >
      <canvas ref={canvasRef} className="pointer-events-none absolute bottom-0 left-0 w-full" />
    </button>
  );
}
