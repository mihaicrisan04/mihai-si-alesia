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
- **`app/components/PileControls.tsx`** — Interactive slider panel for tuning ScatteredPile parameters (canvas size, tightness, scatter, rotation, photo size). Hidden by default; toggle by typing "mia" on the keyboard.

### Utilities

- **`app/lib/photos.ts`** — `getPhotos()` reads all images from `/public` at build time. Returns `Photo[]` with `src`, `thumb` (640px preview from `/public/thumbs`, gitignored) and `alt`. All gallery pages call this.
- **`app/lib/useClickOutside.ts`** / **`app/lib/useScrollLock.ts`** — Custom hooks used by PolaroidImage modal.

### Design Pages

| Route | Name | Key Pattern |
|-------|------|-------------|
| `/` | Scattered Prints | ScatteredPile (light theme) with hidden controls (type "mia" to toggle) |
| `/alt` | Analog Memory | Polaroid grid with film grain overlay |

### Path Alias

`@/*` maps to the project root (configured in tsconfig.json).

### Image Handling

Next.js Image component with `images: { unoptimized: true }` (required for static export). All photos live in `/public` as pre-optimized WebP files. `scripts/generate-thumbs.ts` (runs automatically before `dev`/`build`, or via `bun run thumbs`) generates 640px WebP thumbnails into `/public/thumbs` — gallery grids render thumbs, the zoom modal loads the original on demand.

### Adding Photos

1. Drop the new JPG/PNG files into `/public`.
2. `bun run optimize` converts them to WebP (max 2000px, quality 82) and deletes the originals.
3. `bun run build` regenerates thumbnails and picks up the new photos automatically.
4. Push to `main` — Vercel deploys production from it.

### Indexing

The site is intentionally hidden from search engines: `robots` metadata in `layout.tsx` plus an `X-Robots-Tag` header in `vercel.json`. Don't add a `robots.txt` `Disallow` — it would stop crawlers from seeing the `noindex`.

### Icons

`app/favicon.ico`, `app/icon.png` and `app/apple-icon.png` are a square crop of `public/IMG_8724.webp`.
