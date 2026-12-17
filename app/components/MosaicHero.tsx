"use client";

import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "motion/react";
import { MosaicControls, defaultMosaicParams, type MosaicParams } from "@/app/components/MosaicControls";
import type { Mosaic } from "@/app/lib/mosaic";
import { loadDetailChunks, type Cut } from "@/app/lib/detailChunks";

// The screen is the floor: every photo starts up near the viewer's eye and
// falls away from them along z until it lies flat in its cell. Photos are let
// go from a ring around the picture and spiral inward, like a funnel.

const SHADOW_ALPHA = 0.16;
const SHADOW_COLOR = "#3a2c22";
/** Last part of the fall, in which a photo snaps from beside its cell into it */
const SNAP_SPAN = 0.15;
/** Twist of a photo that hangs one cell off its place, in radians */
const SNAP_TWIST = 0.3;
const MAX_PIXEL_RATIO = 2;
const DETAIL_CHUNK_CELLS = 20;
/** A load quicker than this shows no developing print at all */
const PRINT_DELAY_MS = 350;
/** The developing print comes up to GHOST_PEAK over DEVELOP_MS, then breathes down by GHOST_BREATH and back */
const GHOST_PEAK = 0.42;
const GHOST_BREATH = 0.14;
const DEVELOP_MS = 6000;
const BREATH_MS = 9000;

function ghostAlphaAt(elapsed: number) {
  if (elapsed <= 0) return 0;
  if (elapsed < DEVELOP_MS) return GHOST_PEAK * (1 - (1 - elapsed / DEVELOP_MS) ** 3);
  const breath = (1 - Math.cos((2 * Math.PI * (elapsed - DEVELOP_MS)) / BREATH_MS)) / 2;
  return GHOST_PEAK - GHOST_BREATH * breath;
}
/** Bitmaps that have had their first, slow draw */
const warmChunks = new WeakSet<ImageBitmap>();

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

/**
 * Runs the falling-photos animation. Photos in the air are drawn on `air`; once one lands it is
 * painted onto `picture`, which fills `box`. While the images load, a faint preview
 * develops on `picture` over the paper `print`; the photos then land on top of it. Returns its cleanup.
 */
function startMosaic(
  air: HTMLCanvasElement,
  picture: HTMLCanvasElement,
  print: HTMLElement,
  box: HTMLElement,
  mosaic: Mosaic,
  params: MosaicParams,
  animate: boolean,
) {
  const { cols, rows } = mosaic;
  const ctx = air.getContext("2d")!;
  const pictureCtx = picture.getContext("2d")!;
  const image = new Image();
  const ghost = new Image();
  let ghostAlpha = 0;
  let developFrame = 0;
  // Photos in the air are magnified, so they are cut from the most detailed mosaic. Browsers draw
  // from a very large image slowly, so it is split into bitmaps of DETAIL_CHUNK_CELLS cells a side.
  const detail = mosaic.sources[mosaic.sources.length - 1];
  const detailCellSize = detail.width / cols;
  const detailDownload = new AbortController();
  let detailChunks: ImageBitmap[] | null = null;
  let detailReady = false;
  let pictureLoaded = false;
  let stopped = false;
  const drops = animate ? scheduleDrops(cols, rows, params) : [];
  const hasLanded = new Uint8Array(drops.length);
  let firstUnsettled = 0;
  let startedAt = 0;
  let frame = 0;
  let measuredLayout = "";
  // Where the picture lies under the air canvas, in that canvas's pixels
  const floor = { x: 0, y: 0, width: 0, height: 0 };
  // The area the release ring is sized to, in air canvas pixels; the canvas itself runs on below it
  const stage = { width: 0, height: 0 };

  const cellSize = () => floor.width / cols;
  const isRunning = () => firstUnsettled < drops.length;
  const settleOf = (drop: Drop, elapsed: number) => (elapsed - drop.startsAt - drop.fallMs) / params.settleMs;
  const hasSettled = (drop: Drop, elapsed: number) => params.settleFlash <= 0 || settleOf(drop, elapsed) >= 1;

  const drawPhoto = (
    target: CanvasRenderingContext2D,
    source: HTMLImageElement,
    drop: Drop,
    x: number,
    y: number,
    width: number,
    height: number,
  ) => {
    const sourceSize = source.width / cols;
    target.drawImage(source, drop.col * sourceSize, drop.row * sourceSize, sourceSize, sourceSize, x, y, width, height);
  };

  const drawDetail = (drop: Drop, x: number, y: number, size: number) => {
    if (!detailChunks) return drawPhoto(ctx, image, drop, x, y, size, size);
    const chunksAcross = Math.ceil(cols / DETAIL_CHUNK_CELLS);
    const chunk = detailChunks[Math.floor(drop.row / DETAIL_CHUNK_CELLS) * chunksAcross + Math.floor(drop.col / DETAIL_CHUNK_CELLS)];
    const sourceX = (drop.col % DETAIL_CHUNK_CELLS) * detailCellSize;
    const sourceY = (drop.row % DETAIL_CHUNK_CELLS) * detailCellSize;
    ctx.drawImage(chunk, sourceX, sourceY, detailCellSize, detailCellSize, x, y, size, size);
  };

  /** Cell edges are rounded to whole pixels so neighbours leave no seam */
  const drawLanded = (drop: Drop) => {
    const left = Math.round((drop.col * picture.width) / cols);
    const top = Math.round((drop.row * picture.height) / rows);
    const right = Math.round(((drop.col + 1) * picture.width) / cols);
    const bottom = Math.round(((drop.row + 1) * picture.height) / rows);
    drawPhoto(pictureCtx, image, drop, left, top, right - left, bottom - top);
  };

  const fillCell = (drop: Drop, color: string, alpha: number) => {
    const size = cellSize();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.fillRect(floor.x + drop.col * size, floor.y + drop.row * size, size, size);
    ctx.globalAlpha = 1;
  };

  /** A photo above the floor, centred on (x, y) */
  const drawLifted = (drop: Drop, x: number, y: number, scale: number, angle: number, alpha: number) => {
    const size = cellSize();
    const cos = Math.cos(angle) * scale;
    const sin = Math.sin(angle) * scale;
    ctx.globalAlpha = alpha;
    ctx.setTransform(cos, sin, -sin, cos, x, y);
    drawDetail(drop, -size / 2, -size / 2, size);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
  };

  const drawFalling = (drop: Drop, progress: number) => {
    const height = params.releaseHeight * (1 - progress * progress);
    const scale = 1 / (1 - height);
    const size = cellSize();
    const restX = floor.x + (drop.col + 0.5) * size;
    const restY = floor.y + (drop.row + 0.5) * size;
    const centreX = floor.x + floor.width / 2;
    const centreY = floor.y + floor.height / 2;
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

    fillCell(drop, SHADOW_COLOR, SHADOW_ALPHA * progress);
    // Many photos start outside the screen; a rotated square never reaches past its half diagonal
    const reach = size * scale * Math.SQRT1_2;
    if (x + reach < 0 || x - reach > air.width || y + reach < 0 || y - reach > air.height) return;
    const angle = drop.tilt * height + drop.hangTwist * hang * SNAP_TWIST;
    drawLifted(drop, x, y, scale, angle, Math.min(1, progress / 0.2));
  };

  /** Photos still falling below the stage dissolve toward the bottom of the canvas */
  const fadeOutBelowStage = () => {
    const fade = ctx.createLinearGradient(0, stage.height, 0, air.height);
    fade.addColorStop(0, "rgba(0, 0, 0, 0)");
    fade.addColorStop(1, "#000");
    ctx.globalCompositeOperation = "destination-out";
    ctx.fillStyle = fade;
    ctx.fillRect(0, stage.height, air.width, air.height - stage.height);
    ctx.globalCompositeOperation = "source-over";
  };

  const draw = (now: number) => {
    const elapsed = now - startedAt;
    ctx.clearRect(0, 0, air.width, air.height);
    while (isRunning() && hasLanded[firstUnsettled] && hasSettled(drops[firstUnsettled], elapsed)) firstUnsettled++;

    for (let i = firstUnsettled; i < drops.length && drops[i].startsAt <= elapsed; i++) {
      const drop = drops[i];
      const progress = (elapsed - drop.startsAt) / drop.fallMs;
      if (progress < 1) {
        drawFalling(drop, progress);
        continue;
      }
      if (!hasLanded[i]) {
        hasLanded[i] = 1;
        drawLanded(drop);
      }
      // A landed photo catches the light for a moment, then fades to its own colours
      if (!hasSettled(drop, elapsed)) fillCell(drop, "#fff", params.settleFlash * (1 - settleOf(drop, elapsed)) ** 2);
    }
    fadeOutBelowStage();
  };

  const render = (now: number) => {
    draw(now);
    if (isRunning()) frame = requestAnimationFrame(render);
    else delete print.dataset.developing;
  };

  const drawGhost = () => {
    pictureCtx.clearRect(0, 0, picture.width, picture.height);
    if (!ghost.naturalWidth) return;
    pictureCtx.globalAlpha = ghostAlpha;
    pictureCtx.drawImage(ghost, 0, 0, picture.width, picture.height);
    pictureCtx.globalAlpha = 1;
  };
  /** Drawn frame by frame: as a CSS animation it stayed unpainted on phones until the page finished loading */
  const develop = (startsAt: number) => (now: number) => {
    ghostAlpha = ghostAlphaAt(now - startsAt);
    drawGhost();
    developFrame = requestAnimationFrame(develop(startsAt));
  };
  const showPrint = () => {
    print.dataset.developing = "true";
    developFrame = requestAnimationFrame(develop(performance.now()));
  };

  const drawPicture = () => {
    if (!isRunning()) {
      if (pictureLoaded) pictureCtx.drawImage(image, 0, 0, picture.width, picture.height);
      return;
    }
    drawGhost();
    drops.forEach((drop, i) => {
      if (hasLanded[i]) drawLanded(drop);
    });
  };

  const measure = () => {
    const airRatio = pixelRatio();
    const airRect = air.getBoundingClientRect();
    const boxRect = box.getBoundingClientRect();
    const stageRect = (air.offsetParent ?? air).getBoundingClientRect();
    // Phones fire resize when the address bar hides, without anything here moving
    const layout = [airRect.width, airRect.height, boxRect.left - airRect.left, boxRect.top - airRect.top, boxRect.width].join();
    if (layout === measuredLayout) return;
    measuredLayout = layout;

    air.width = Math.round(airRect.width * airRatio);
    air.height = Math.round(airRect.height * airRatio);
    stage.width = stageRect.width * airRatio;
    stage.height = stageRect.height * airRatio;
    floor.x = (boxRect.left - airRect.left) * airRatio;
    floor.y = (boxRect.top - airRect.top) * airRatio;
    floor.width = boxRect.width * airRatio;
    floor.height = boxRect.height * airRatio;
    picture.width = Math.round(boxRect.width * pixelRatio());
    picture.height = Math.round(boxRect.height * pixelRatio());

    // Resizing wiped both canvases; repaint now instead of showing an empty frame
    drawPicture();
    if (startedAt && isRunning()) draw(performance.now());
  };

  // The box moves when the window changes even if its own size doesn't
  const resize = new ResizeObserver(measure);
  const start = () => {
    if (stopped || !pictureLoaded || (animate && !detailReady)) return;
    clearTimeout(printTimer);
    cancelAnimationFrame(developFrame);
    startedAt = performance.now();
    drawPicture();
    if (isRunning()) frame = requestAnimationFrame(render);
  };
  const detailCuts = () => {
    const cuts: Cut[] = [];
    for (let row = 0; row < rows; row += DETAIL_CHUNK_CELLS) {
      for (let col = 0; col < cols; col += DETAIL_CHUNK_CELLS) {
        const width = Math.min(DETAIL_CHUNK_CELLS, cols - col) * detailCellSize;
        const height = Math.min(DETAIL_CHUNK_CELLS, rows - row) * detailCellSize;
        cuts.push({ x: col * detailCellSize, y: row * detailCellSize, width, height });
      }
    }
    return cuts;
  };
  /** A bitmap's first draw is slow, so each gets one tiny draw in a frame of its own beforehand */
  const warmUp = (chunks: ImageBitmap[], whenWarm: () => void) => {
    let next = 0;
    const warmNext = () => {
      if (stopped) return;
      while (next < chunks.length && warmChunks.has(chunks[next])) next++;
      if (next === chunks.length) return whenWarm();
      warmChunks.add(chunks[next]);
      ctx.drawImage(chunks[next], 0, 0, 1, 1);
      ctx.clearRect(0, 0, 1, 1);
      frame = requestAnimationFrame(warmNext);
    };
    warmNext();
  };
  const detailLoaded = (chunks: ImageBitmap[] | null) => {
    if (stopped) return;
    detailChunks = chunks;
    warmUp(chunks ?? [], () => {
      detailReady = true;
      start();
    });
  };
  const printTimer = animate ? window.setTimeout(showPrint, PRINT_DELAY_MS) : undefined;
  ghost.src = mosaic.ghost;
  image.src = pickSource(mosaic.sources, box.getBoundingClientRect().width * pixelRatio()).src;
  image.decode().then(() => {
    pictureLoaded = true;
    start();
  }, () => cancelAnimationFrame(developFrame));
  // Sizing the canvases now keeps that work out of the moment the photos start to fall
  resize.observe(box);
  window.addEventListener("resize", measure);
  // Without the detailed mosaic the photos fall from the picture's own image
  if (animate) loadDetailChunks(detail.src, detailCuts(), detailDownload.signal).then(detailLoaded, () => detailLoaded(null));

  return () => {
    cancelAnimationFrame(frame);
    resize.disconnect();
    window.removeEventListener("resize", measure);
    stopped = true;
    clearTimeout(printTimer);
    cancelAnimationFrame(developFrame);
    delete print.dataset.developing;
    detailDownload.abort();
  };
}

/**
 * The picture sits in the button; photos in the air are drawn on a second canvas over the nearest
 * positioned ancestor, so they can fall in from outside the picture. That canvas runs on below the
 * ancestor, where photos fade out, so scrolling mid-fall shows no hard edge.
 */
export function MosaicHero({ mosaic, showControls = false }: { mosaic: Mosaic; showControls?: boolean }) {
  const boxRef = useRef<HTMLButtonElement>(null);
  const pictureRef = useRef<HTMLCanvasElement>(null);
  const printRef = useRef<HTMLDivElement>(null);
  const airRef = useRef<HTMLCanvasElement>(null);
  const reducedMotion = useReducedMotion();
  const [replay, setReplay] = useState(0);
  const [params, setParams] = useState<MosaicParams>(defaultMosaicParams);

  useEffect(() => {
    if (!boxRef.current || !pictureRef.current || !printRef.current || !airRef.current) return;
    return startMosaic(airRef.current, pictureRef.current, printRef.current, boxRef.current, mosaic, params, !reducedMotion);
  }, [mosaic, params, reducedMotion, replay]);

  const detailSrc = mosaic.sources[mosaic.sources.length - 1].src;

  return (
    <>
      {/* Starts the largest download with the page instead of after hydration */}
      <link rel="preload" as="fetch" crossOrigin="anonymous" href={detailSrc} media="(prefers-reduced-motion: no-preference)" />
      <button
        ref={boxRef}
        type="button"
        aria-label="Mihai & Alesia, a picture made of all our pictures. Press to replay."
        onClick={() => setReplay((n) => n + 1)}
        className="relative block cursor-pointer"
        style={{
          aspectRatio: `${mosaic.cols} / ${mosaic.rows}`,
          width: `min(100%, calc(70svh * ${mosaic.cols / mosaic.rows}))`,
        }}
      >
        <div ref={printRef} className="developing-print absolute inset-0" />
        <canvas ref={pictureRef} className="absolute inset-0 h-full w-full" />
      </button>
      <canvas ref={airRef} className="pointer-events-none absolute inset-x-0 top-0 z-10 h-[calc(100%+30svh)] w-full" />
      {showControls && (
        <MosaicControls values={params} onChange={setParams} onReplay={() => setReplay((n) => n + 1)} />
      )}
    </>
  );
}
