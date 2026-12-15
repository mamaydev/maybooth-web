# Maybooth Web

Fondasi frontend Sprint 0: Svelte 5, TypeScript, dan Vite. Halaman demo merender
satu strip sintetis dari spesifikasi template memakai HTML Canvas.

Konteks workspace (bukan bagian repo ini): `docs/prd/sprint-0.md`,
`docs/prd/architecture.md`, `docs/prd/development.md`.

## Toolchain

- Node.js `26.15.0` (`.nvmrc`)
- npm `11.21.3` (lockfile disimpan)

## Perintah

```sh
npm ci
npm run dev        # http://127.0.0.1:5173, proxy /api -> 127.0.0.1:8080
npm run check      # svelte-check
npm run lint       # eslint
npm run test       # vitest: renderer + audit privasi
npm run build      # vite build
npm run test:e2e   # build + Playwright chromium
```

`test:e2e` memerlukan browser Playwright: `npx playwright install chromium`.

## Renderer dan fixture

- `src/lib/renderer/render-strip.ts` — renderer murni ke buffer RGBA. Geometri,
  background, dan warna slot berasal dari data; tidak ada cabang per `id`.
- `src/lib/fixtures/s0-strip.json` — fixture dasar 120 × 240, tiga slot.
- `src/lib/fixtures/s0-strip-offset.json` — varian dengan `x` slot pertama 20.
- `src/lib/fixtures/s0-sources.json` — warna tiga sumber sintetis.
- `src/lib/components/StripPreview.svelte` — menggambar buffer ke Canvas 2D.

Uji piksel berjalan di dua lapis: unit test buffer (`vitest`) dan pembacaan
`getImageData` dari canvas hasil build (`Playwright`).

## Harness privasi

`tests/e2e/privacy.spec.ts` memasang route audit yang mencatat URL, metode, dan
body request sebelum memblokir transport. Dua kontrol:

- **Negatif** — demo dirender dengan marker fixture, tidak ada request keluar,
  audit lulus dengan nol percobaan.
- **Positif** — request sintetis berisi marker dicatat sebelum `route.abort`,
  lalu audit gagal. Ini membuktikan harness mendeteksi percobaan transfer.

Marker: `S0_SYNTHETIC_MEDIA_MARKER_7f3a`. Tidak ada media nyata, token, atau
kredensial dalam fixture.

## CI

Workflow pull request: `.github/workflows/ci.yml`. Nama check yang akan
diwajibkan: **`web / pr-verify`**. Isinya: `npm ci`, type check, lint, unit test,
build, dan browser smoke + audit privasi.

Workflow ini belum dijalankan di GitHub pada Sprint 0 karena push/PR memerlukan
otorisasi terpisah. Perintah lokal di atas adalah padanan yang dijalankan CI.
