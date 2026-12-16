# Maybooth Web

Booth satu perangkat Sprint 3: Svelte 5, TypeScript, dan Vite. Pengguna memilih
mode, mengambil 1–4 foto lewat kamera atau unggahan, mengatur frame dengan zoom
dan geser, memilih desain strip, warna kertas, filter, dan latar studio, lalu
melihat pratinjau 900 × 2700. Seluruh media diproses di perangkat.

Konteks workspace (bukan bagian repo ini): `docs/prd/sprint-3.md`,
`docs/prd/sprint-2.md`, `docs/prd/template-spec.md`, `docs/prd/architecture.md`,
`docs/prd/development.md`.

## Toolchain

- Node.js `26.15.0` (`.nvmrc`)
- npm `11.21.3` (lockfile disimpan)

## Perintah

```sh
npm ci
npm run dev        # siapkan aset MediaPipe + Vite di http://127.0.0.1:5173
npm run check      # svelte-check
npm run lint       # eslint
npm run test       # vitest: sesi, unggah, kamera, renderer, look, desain, privasi
npm run build      # salin WASM MediaPipe + vite build
npm run test:e2e   # build + Playwright chromium
```

`dev` dan `build` menjalankan `scripts/prepare-mediapipe.mjs` untuk menyalin
`vision_wasm_internal.{js,wasm}` dari `node_modules` ke `public/mediapipe/wasm`
(di-ignore). Model `public/models/selfie_segmenter.tflite` disimpan di repo.
`test:e2e` memerlukan browser Playwright: `npx playwright install chromium`.
Konfigurasi Chromium memakai kamera palsu (`--use-fake-device-for-media-stream`)
agar alur izin dan capture dapat diuji tanpa perangkat nyata.

## Struktur Sprint 3

- `src/lib/components/ModeSelect.svelte` — halaman masuk dan empat kartu mode.
- `src/lib/components/Booth.svelte` — state sesi, kamera, unggah, capture,
  editor, reset, pengaturan suara, serta desain/kertas/filter/latar terpilih.
- `src/lib/components/CameraStage.svelte` — keadaan izin/kamera dan pratinjau.
- `src/lib/components/UploadPanel.svelte` — pemilih 1–4 berkas dan dropzone.
- `src/lib/components/FrameSlot.svelte`, `FrameEditor.svelte` — frame dan kontrol
  zoom/geser/ganti/hapus.
- `src/lib/components/StripStudio.svelte`, `DesignThumbnail.svelte`,
  `StripPreview.svelte` — pemilih desain/warna/filter/latar, thumbnail dari
  spec, pratinjau, status pemrosesan latar, dan aksi coba lagi.
- `src/lib/renderer/strip-spec.ts` — tipe dan validasi spec v2.
- `src/lib/renderer/looks.ts` — katalog tervalidasi 4 kertas, 8 filter, dan 12
  latar prosedural.
- `src/lib/renderer/photo-pipeline.ts` — normalisasi 600 × 800, komposit mask,
  filter matriks, dan `EmptyMaskError`.
- `src/lib/renderer/segmenter.ts` — dynamic import MediaPipe, delegate CPU,
  timeout muat/inference, dan pemuatan lazy.
- `src/lib/renderer/draw-strip.ts` — renderer Canvas: background kertas,
  cover-crop, transform, dekorasi, overlay, dan pengukuran setelah flush piksel.
- `src/lib/designs/` — 12 spec JSON dan katalog yang divalidasi saat dimuat.
- `src/lib/session/frames.ts` — operasi frame murni dan batas transform.
- `src/lib/upload/validate.ts` — validasi tipe, ukuran, dan jumlah berkas.
- `src/lib/camera/camera.ts`, `capture.ts` — constraint kamera, klasifikasi
  galat, dan pengambilan frame ke Blob.
- `src/lib/audio/feedback.ts` — bunyi timer dan jepretan setelah gestur pengguna.
- `src/lib/privacy/audit.ts` — penilaian percobaan transfer media.

## Profil uji

Nilai final P-01 dan P-03 tercatat di `docs/prd/sprint-1.md`, sedangkan P-02
tercatat di `docs/prd/sprint-2.md` pada workspace:

- Timer 3/5/10 detik, capture 3/4 foto, kamera depan/belakang.
- JPEG/PNG/WebP, maksimal 20 MB per berkas, maksimal 4 foto per sesi.
- Tidak ada `localStorage`, `sessionStorage`, atau IndexedDB untuk media.
- Reload mengosongkan sesi; halaman menampilkan pemberitahuan.
- Semua desain memakai kanvas 900 × 2700 untuk 3/4 foto; paritas PNG lossless
  diuji 0 piksel berbeda dan render pratinjau median ≤100 ms.
- 4 warna kertas, 8 pilihan filter (7 transform + Asli), dan 12 latar diuji pada
  3/4 foto; median filter ≤150 ms per frame 600 × 800.
- Latar memakai MediaPipe selfie segmenter (CPU, lazy load); kegagalan model,
  WASM, atau mask kosong harus menghasilkan strip tanpa latar dan aksi coba lagi.

## Harness privasi

`tests/e2e/privacy.spec.ts` memasang route audit yang mencatat URL, metode, dan
body request sebelum memblokir transport. Tiga kontrol:

- **Negatif unggah/editor** — unggah 4 foto, ubah transform, hapus, dan reset
  tidak menghasilkan request keluar.
- **Negatif kamera** — capture, pilih frame, dan reset tidak menghasilkan
  request keluar.
- **Positif** — request sintetis berisi marker dicatat sebelum `route.abort`,
  lalu audit gagal. Ini membuktikan harness mendeteksi percobaan transfer.

Marker: `S1_SYNTHETIC_MEDIA_MARKER_c41d` (S1) dan
`S3_SYNTHETIC_MEDIA_MARKER_4c1e` (pratinjau look S3). Fixture berupa PNG
sintetis kecil, berkas rusak, teks, dan potret sintetis yang dibuat di halaman;
tidak ada media nyata, token, atau kredensial.

## CI

Workflow pull request: `.github/workflows/ci.yml`. Check wajib pada `main`:
**`web / pr-verify`**. Isinya: `npm ci`, type check, lint, unit test, build, dan
browser smoke + audit privasi, termasuk matriks 12 desain, 4 warna, filter,
latar, paritas PNG, fallback latar, dan performa pratinjau. Branch protection
aktif dengan mode strict dan `enforce_admins`; PR dengan check gagal tertahan.

## Verifikasi manual yang tersisa

Perangkat nyata iOS Safari dan Chrome Android belum diuji pada mesin ini.
Perilaku izin, orientasi, dan autoplay perlu dicatat saat perangkat tersedia;
lihat tindak lanjut CP-03 di `docs/prd/sprint-1.md`.
