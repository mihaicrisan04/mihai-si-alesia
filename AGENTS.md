# AGENTS.md

This file provides guidance to coding agents when working with code in this repository.

## Commands

```bash
bun dev          # Start dev server (localhost:3000)
bun run build    # Production build
bun run lint     # ESLint
bun start        # Start production server
```

Package manager is **Bun** (not npm/yarn).

## Architecture

This is a **Next.js 16 photo gallery** (App Router, React 19, TypeScript) presenting couple photos in 2 design layouts. Static export (`output: "export"`) deployed to Vercel.

### Tech Stack

- Next.js 16 with App Router
- React 19, TypeScript (strict mode)
- Tailwind CSS v4 (imported via `@import "tailwindcss"` in globals.css)
- **Motion** library (v12, successor to Framer Motion) for animations; layout.tsx wraps the app in `MotionConfig reducedMotion="user"`
- Fonts loaded in layout.tsx: Geist (base), Cormorant Garamond (/alt), DM Sans (captions/controls), Geist Pixel Circle (/)

### Key Components

- **`app/components/motion.tsx`** — Reusable scroll-triggered animation primitives (FadeInUp, FadeIn, SlideIn, ScaleIn, DrawLine, TextReveal, ScrollProgress, StaggerContainer/StaggerItem). Used across most gallery pages.
- **`app/components/PolaroidImage.tsx`** — Interactive polaroid card with click-to-zoom modal using FLIP animation, portal rendering, escape/click-outside dismissal. Supports light/dark themes.
- **`app/components/ScatteredPile.tsx`** — Scattered photo layout using R2 quasirandom sequence for even distribution and splitmix32 PRNG for rotation/scatter. Powers the `/` page.
- **`app/components/MosaicHero.tsx`** — Hero of `/`: one picture made of all the photos, drawn on a canvas. Tiles are slices of the pre-built mosaic image that fall along z, from the viewer onto the screen, into place (click to replay). Landed photos are painted on a canvas inside the picture; photos in the air are drawn on a second canvas that covers the whole header (and fades out below it) and are cut from the most detailed mosaic image, split into smaller bitmaps because drawing from one very large image is slow. Photos are released from a ring around the screen and spiral inward like a funnel, leaving the centre mostly clear. Its motion is driven by `MosaicParams` (defaults in `MosaicControls.tsx`). The detailed image is decoded and cut up in a worker (`app/lib/detailChunks.ts`) so the page never stalls. If loading takes more than a moment, a blurred sepia preview of the picture (`ghost` in `meta.json`, blur and tone baked in by the script) is painted onto the picture canvas over a sheet of paper (`.developing-print`) and slowly develops in the empty frame like a print, and the photos land on top of it.
- **`app/components/PileControls.tsx`** / **`app/components/MosaicControls.tsx`** — Slider panels for tuning ScatteredPile (top right) and the MosaicHero fall (top left), both built on the generic `SliderPanel.tsx`. Hidden by default; toggle both by typing "mia" on the keyboard.

### Utilities

- **`app/lib/photos.ts`** — `getPhotos()` reads all images from `/public` at build time. Returns `Photo[]` with `src`, `thumb` (640px preview from `/public/thumbs`, gitignored) and `alt`. All gallery pages call this.
- **`app/lib/mosaic.ts`** — `getMosaic()` reads the grid size, image widths and tiny preview of the hero mosaic in `/public/mosaic`.
- **`app/lib/useClickOutside.ts`** / **`app/lib/useScrollLock.ts`** — Custom hooks used by PolaroidImage modal.

### Design Pages

| Route | Name | Key Pattern |
|-------|------|-------------|
| `/` | Scattered Prints | MosaicHero, then ScatteredPile (light theme) with hidden controls (type "mia" to toggle) |
| `/alt` | Analog Memory | Polaroid grid with film grain overlay |

### Path Alias

`@/*` maps to the project root (configured in tsconfig.json).

### Image Handling

Next.js Image component with `images: { unoptimized: true }` (required for static export). All photos live in `/public` as pre-optimized WebP files. `scripts/generate-thumbs.ts` (runs automatically before `dev`/`build`, or via `bun run thumbs`) generates 640px WebP thumbnails into `/public/thumbs` — gallery grids render thumbs, the zoom modal loads the original on demand.

`scripts/generate-mosaic.ts` (`bun run mosaic`, run by hand) builds the hero mosaic into `/public/mosaic` at several widths (the picture loads the smallest that covers the screen, falling photos use the largest): it matches every grid cell of the `TARGET` picture to the closest photo and tints it toward the cell colour. Tiles come from the gallery photos in `/public` plus everything under `/photos` (any depth), which is mosaic-only, gitignored and never shown in the gallery. Because `/photos` only exists locally, `/public/mosaic` is committed and builds never regenerate it. `TARGET`, grid density (`COLS`) and tint strength are constants at the top of the script.

### Adding Photos

1. Drop the new JPG/PNG files into `/public`.
2. `bun run optimize` converts them to WebP (max 2000px, quality 82) and deletes the originals.
3. `bun run build` regenerates thumbnails and picks up the new photos automatically.
4. `bun run mosaic` rebuilds the hero mosaic with the new photos; commit `/public/mosaic`. Mosaic-only photos go in `/photos` instead of `/public`.
5. Push to `main` — Vercel deploys production from it.

### Cloudflare (temporary)

While the Vercel project is paused the site is also served by a Cloudflare Worker with static assets (`wrangler.jsonc`, serving `./out`). Deploy by hand: `bun run build && bunx wrangler deploy`. `public/_headers` is the Cloudflare counterpart of `vercel.json`; keep the two in sync.

### Indexing

The site is intentionally hidden from search engines: `robots` metadata in `layout.tsx` plus an `X-Robots-Tag` header in `vercel.json`. Don't add a `robots.txt` `Disallow` — it would stop crawlers from seeing the `noindex`.

### Icons

`app/favicon.ico`, `app/icon.png` and `app/apple-icon.png` are a square crop of `public/IMG_8724.webp`.
