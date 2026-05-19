# mihai și alesia

a tiny photo gallery for me and alesia. two design layouts. scroll, look at things.

live → https://mihai-si-alesia.vercel.app

## pages

| path | layout | notes |
|------|--------|-------|
| `/` | scattered prints | photos dropped on a light canvas via R2 quasirandom sequence + splitmix32 PRNG for even distribution. type `mia` to reveal hidden controls and tune the scatter |
| `/alt` | analog memory | polaroid grid with a film grain overlay. click any polaroid for a FLIP-animated zoom |

## stack

- next.js 16 (app router, static export)
- react 19 + typescript (strict)
- tailwind v4
- motion v12 (the framer-motion successor)
- sharp for image preprocessing

## run

```bash
bun install
bun dev
```

photos live in `/public` as pre-optimized webp. `bun run optimize` regenerates them via sharp.

## build & deploy

```bash
bun run build
```

outputs static files to `out/`. deployed automatically to vercel on push to main.
