# Photo gallery

Use Bun (`bun dev`, `bun run lint`, `bun run build`). Keep static export, unoptimized Next Image and `MotionConfig reducedMotion="user"`. Keep robots metadata and the `X-Robots-Tag` header. A robots.txt disallow would hide `noindex` from crawlers.

## Photos

1. Put gallery JPG/PNG files in `public/`. `bun run optimize` converts to WebP (2000px max, quality 82) and **deletes originals**.
2. Dev and build regenerate ignored 640px previews (`bun run thumbs`). Use `getPhotos()` for both layouts. Grids load thumbs, the FLIP zoom modal loads originals on demand.
3. Mosaic-only inputs belong anywhere under ignored `photos/`. Rebuild manually with `bun run mosaic` on a machine with those files. Include `public/mosaic/` in the requested commit. Builds must never regenerate it.

## Visual checks

- Check scattered prints on `/` and the film-grain grid on `/alt`. Type `mia` to toggle both tuning panels. Click the mosaic to replay. Preserve deterministic R2 placement and splitmix32 scatter.
- Tune `TARGET`, `COLS` and tint in `scripts/generate-mosaic.ts`, fall defaults in `MosaicControls.tsx`. Landed tiles use the smallest sufficient image on the picture canvas. Flying tiles spiral inward from a ring on the header canvas, leaving the centre clear. Decode and split the largest image in the worker to avoid stalls. Keep the baked sepia `ghost` preview over `.developing-print` for slow loads.
- Icons share a square crop of `public/IMG_8724.webp`.

## Production

Only push or deploy on explicit request. A direct request suffices. Pushing `main` deploys when Vercel is active. While paused, deploy Cloudflare manually with `bun run build && bunx wrangler deploy` (`./out`). Keep `public/_headers` in sync with `vercel.json`.
