"use client";

import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "motion/react";
import { MosaicControls, defaultMosaicParams, type MosaicParams } from "@/app/components/MosaicControls";
import type { Mosaic } from "@/app/lib/mosaic";

// The screen is the floor: every photo starts up near the viewer's eye and
// falls away from them along z until it lies flat in its cell. Photos are let
// go from a ring around the picture and spiral inward, like a funnel.

const SHADOW_ALPHA = 0.16;
/** Last part of the fall, in which a photo snaps from beside its cell into it */
const SNAP_SPAN = 0.15;
/** Twist of a photo that hangs one cell off its place, in radians */
const SNAP_TWIST = 0.3;
const MAX_PIXEL_RATIO = 2;

interface Drop {
  col: number;
  row: number;
  startsAt: number;
  fallMs: number;
  tilt: number;
  driftX: number;
  driftY: number;
  /** Where the photo hangs before it snaps in, as a share of the snap distance */
  hangX: number;
  hangY: number;
  hangTwist: number;
}

const spread = (max: number) => (Math.random() * 2 - 1) * max;
const pixelRatio = () => Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO);

/** Drops in the order they start, so a frame can stop at the first one still waiting */
function scheduleDrops(cols: number, rows: number, params: MosaicParams): Drop[] {
  const drops: Drop[] = [];
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      drops.push({
        col,
        row,
        startsAt: Math.random() * params.releaseMs,
        fallMs: params.fallMs * (0.8 + Math.random() * 0.4),
        tilt: spread(params.maxTilt),
        driftX: spread(params.maxDrift),
        driftY: spread(params.maxDrift),
        hangX: spread(1),
        hangY: spread(1),
        hangTwist: spread(1),
      });
    }
  }
  return drops.sort((a, b) => a.startsAt - b.startsAt);
}

/** Smallest source that still fills `devicePixels` across, else the largest */
function pickSource(sources: Mosaic["sources"], devicePixels: number) {
  return sources.find((source) => source.width >= devicePixels) ?? sources[sources.length - 1];
}

/** Runs the falling-photos animation on `canvas`, landing the picture over `box`. Returns its cleanup. */
function startMosaic(
  canvas: HTMLCanvasElement,
  box: HTMLElement,
  mosaic: Mosaic,
  params: MosaicParams,
  animate: boolean,
) {
  const { cols, rows } = mosaic;
  const ctx = canvas.getContext("2d")!;
  const landed = document.createElement("canvas");
  const landedCtx = landed.getContext("2d")!;
  const image = new Image();
  const drops = animate ? scheduleDrops(cols, rows, params) : [];
  const hasLanded = new Uint8Array(drops.length);
  let firstFalling = 0;
  let startedAt = 0;
  let frame = 0;
  let measuredLayout = "";
  // The picture's rectangle on the canvas, in device pixels
  const picture = { x: 0, y: 0, width: 0, height: 0 };
  // The area the release ring is sized to, in device pixels; the canvas itself runs on below it
  const stage = { width: 0, height: 0 };

  const cellLeft = (col: number) => Math.round((col * picture.width) / cols);
  const cellTop = (row: number) => Math.round((row * picture.height) / rows);
  const cellSize = () => picture.width / cols;

  const drawPhoto = (target: CanvasRenderingContext2D, drop: Drop, x: number, y: number, width: number, height: number) => {
    const sourceSize = image.naturalWidth / cols;
    target.drawImage(image, drop.col * sourceSize, drop.row * sourceSize, sourceSize, sourceSize, x, y, width, height);
  };

  const drawLanded = (target: CanvasRenderingContext2D, drop: Drop, originX: number, originY: number) => {
    const x = cellLeft(drop.col);
    const y = cellTop(drop.row);
    drawPhoto(target, drop, originX + x, originY + y, cellLeft(drop.col + 1) - x, cellTop(drop.row + 1) - y);
  };

  const drawShadow = (restX: number, restY: number, alpha: number) => {
    const size = cellSize();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = "#3a2c22";
    ctx.fillRect(restX - size / 2, restY - size / 2, size, size);
    ctx.globalAlpha = 1;
  };

  /** A photo above the floor, centred on (x, y) */
  const drawLifted = (drop: Drop, x: number, y: number, scale: number, angle: number, alpha: number) => {
    const size = cellSize();
    const cos = Math.cos(angle) * scale;
    const sin = Math.sin(angle) * scale;
    ctx.globalAlpha = alpha;
    ctx.setTransform(cos, sin, -sin, cos, x, y);
    drawPhoto(ctx, drop, -size / 2, -size / 2, size, size);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
  };

  const drawFalling = (drop: Drop, progress: number) => {
    const height = params.releaseHeight * (1 - progress * progress);
    const scale = 1 / (1 - height);
    const size = cellSize();
    const restX = picture.x + (drop.col + 0.5) * size;
    const restY = picture.y + (drop.row + 0.5) * size;
    const centreX = picture.x + picture.width / 2;
    const centreY = picture.y + picture.height / 2;
    // The cell keeps its direction from the centre but is pushed out onto the release ring
    const outX = (drop.col + 0.5) / cols - 0.5;
    const outY = (drop.row + 0.5) / rows - 0.5;
    const fromCentre = Math.hypot(outX, outY) || 1;
    const ring = params.ringInner + (fromCentre / Math.SQRT1_2) * (params.ringOuter - params.ringInner);
    const releaseX = (outX / fromCentre) * ring * (stage.width / 2);
    const releaseY = (outY / fromCentre) * ring * (stage.height / 2);

    const towardRelease = (scale - 1) / (1 / (1 - params.releaseHeight) - 1);
    const funnelX = restX - centreX + (releaseX - (restX - centreX)) * towardRelease;
    const funnelY = restY - centreY + (releaseY - (restY - centreY)) * towardRelease;
    const swirl = params.swirlTurns * 2 * Math.PI * towardRelease;
    // Held at full until the last stretch of the fall, then let go faster and faster
    const hang = params.snap * (1 - Math.max(0, (progress - (1 - SNAP_SPAN)) / SNAP_SPAN) ** 3);
    const x =
      centreX + funnelX * Math.cos(swirl) - funnelY * Math.sin(swirl) +
      (drop.driftX * height + drop.hangX * hang) * size;
    const y =
      centreY + funnelX * Math.sin(swirl) + funnelY * Math.cos(swirl) +
      (drop.driftY * height + drop.hangY * hang) * size;

    drawShadow(restX, restY, SHADOW_ALPHA * progress);
    const angle = drop.tilt * height + drop.hangTwist * hang * SNAP_TWIST;
    drawLifted(drop, x, y, scale, angle, Math.min(1, progress / 0.2));
  };

  /** A landed photo catches the light for a moment, then fades to its own colours */
  const drawSettling = (drop: Drop, settle: number) => {
    const x = cellLeft(drop.col);
    const y = cellTop(drop.row);
    drawLanded(ctx, drop, picture.x, picture.y);
    ctx.globalAlpha = params.settleFlash * (1 - settle) ** 2;
    ctx.fillStyle = "#fff";
    ctx.fillRect(picture.x + x, picture.y + y, cellLeft(drop.col + 1) - x, cellTop(drop.row + 1) - y);
    ctx.globalAlpha = 1;
  };

  const drawFinished = () => ctx.drawImage(image, picture.x, picture.y, picture.width, picture.height);
  const isFalling = () => firstFalling < drops.length;

  const draw = (now: number) => {
    const elapsed = now - startedAt;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    while (isFalling() && hasLanded[firstFalling]) firstFalling++;
    if (isFalling()) ctx.drawImage(landed, picture.x, picture.y);
    else drawFinished();

    for (let i = firstFalling; i < drops.length && drops[i].startsAt <= elapsed; i++) {
      if (hasLanded[i]) continue;
      const drop = drops[i];
      const progress = (elapsed - drop.startsAt) / drop.fallMs;
      if (progress < 1) {
        drawFalling(drop, progress);
        continue;
      }
      const settle = (elapsed - drop.startsAt - drop.fallMs) / params.settleMs;
      if (params.settleFlash > 0 && settle < 1) {
        drawSettling(drop, settle);
        continue;
      }
      hasLanded[i] = 1;
      drawLanded(landedCtx, drop, 0, 0);
      drawLanded(ctx, drop, picture.x, picture.y);
    }
  };

  const render = (now: number) => {
    draw(now);
    if (isFalling()) frame = requestAnimationFrame(render);
  };

  const measure = () => {
    const ratio = pixelRatio();
    const canvasRect = canvas.getBoundingClientRect();
    const boxRect = box.getBoundingClientRect();
    const stageRect = (canvas.offsetParent ?? canvas).getBoundingClientRect();
    // Phones fire resize when the address bar hides, without anything here moving
    const layout = [canvasRect.width, canvasRect.height, boxRect.left - canvasRect.left, boxRect.top - canvasRect.top, boxRect.width, ratio].join();
    if (layout === measuredLayout) return;
    measuredLayout = layout;

    canvas.width = Math.round(canvasRect.width * ratio);
    canvas.height = Math.round(canvasRect.height * ratio);
    stage.width = stageRect.width * ratio;
    stage.height = stageRect.height * ratio;
    picture.x = Math.round((boxRect.left - canvasRect.left) * ratio);
    picture.y = Math.round((boxRect.top - canvasRect.top) * ratio);
    landed.width = picture.width = Math.round(boxRect.width * ratio);
    landed.height = picture.height = Math.round(boxRect.height * ratio);

    if (!isFalling()) return drawFinished();
    drops.forEach((drop, i) => {
      if (hasLanded[i]) drawLanded(landedCtx, drop, 0, 0);
    });
    // Resizing wiped the canvas; repaint now instead of showing an empty frame
    draw(performance.now());
  };

  // The box moves when the window changes even if its own size doesn't
  const resize = new ResizeObserver(measure);
  image.onload = () => {
    startedAt = performance.now();
    resize.observe(box);
    window.addEventListener("resize", measure);
    if (isFalling()) frame = requestAnimationFrame(render);
  };
  image.src = pickSource(mosaic.sources, box.getBoundingClientRect().width * pixelRatio()).src;

  return () => {
    cancelAnimationFrame(frame);
    resize.disconnect();
    window.removeEventListener("resize", measure);
    image.onload = null;
    // Frees the cache now; Safari is slow to reclaim canvases
    landed.width = 0;
  };
}

/**
 * Renders a canvas over its nearest positioned ancestor, so photos can fall in from outside the picture.
 * The canvas runs on below that ancestor and fades out, so scrolling mid-fall shows no hard edge.
 */
export function MosaicHero({ mosaic, showControls = false }: { mosaic: Mosaic; showControls?: boolean }) {
  const boxRef = useRef<HTMLButtonElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const reducedMotion = useReducedMotion();
  const [replay, setReplay] = useState(0);
  const [params, setParams] = useState<MosaicParams>(defaultMosaicParams);

  useEffect(() => {
    if (!boxRef.current || !canvasRef.current) return;
    return startMosaic(canvasRef.current, boxRef.current, mosaic, params, !reducedMotion);
  }, [mosaic, params, reducedMotion, replay]);

  return (
    <>
      <button
        ref={boxRef}
        type="button"
        aria-label="Mihai & Alesia, a picture made of all our pictures. Press to replay."
        onClick={() => setReplay((n) => n + 1)}
        className="block cursor-pointer"
        style={{
          aspectRatio: `${mosaic.cols} / ${mosaic.rows}`,
          width: `min(100%, calc(70svh * ${mosaic.cols / mosaic.rows}))`,
        }}
      />
      <canvas ref={canvasRef} className="pointer-events-none absolute inset-x-0 top-0 z-10 h-[calc(100%+30svh)] w-full [mask-image:linear-gradient(to_bottom,#000_calc(100%-30svh),transparent)]" />
      {showControls && (
        <MosaicControls values={params} onChange={setParams} onReplay={() => setReplay((n) => n + 1)} />
      )}
    </>
  );
}
