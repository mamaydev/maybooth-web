# Maybooth Web

Booth satu perangkat Sprint 2: Svelte 5, TypeScript, dan Vite. Pengguna memilih
mode, mengambil 1–4 foto lewat kamera atau unggahan, mengatur frame dengan zoom
dan geser, memilih desain strip, lalu melihat pratinjau 900 × 2700. Seluruh media
diproses di perangkat.

Konteks workspace (bukan bagian repo ini): `docs/prd/sprint-2.md`,
`docs/prd/template-spec.md`, `docs/prd/architecture.md`,
`docs/prd/development.md`.

## Toolchain

- Node.js `26.15.0` (`.nvmrc`)
- npm `11.21.3` (lockfile disimpan)

## Perintah

```sh
npm ci
npm run dev        # http://127.0.0.1:5173, proxy /api -> 127.0.0.1:8080
npm run check      # svelte-check
npm run lint       # eslint
npm run test       # vitest: sesi, unggah, kamera, renderer, desain, privasi
npm run build      # vite build
npm run test:e2e   # build + Playwright chromium
```

`test:e2e` memerlukan browser Playwright: `npx playwright install chromium`.
Konfigurasi Chromium memakai kamera palsu (`--use-fake-device-for-media-stream`)
agar alur izin dan capture dapat diuji tanpa perangkat nyata.

## Struktur Sprint 2

- `src/lib/components/ModeSelect.svelte` — halaman masuk dan empat kartu mode.
- `src/lib/components/Booth.svelte` — state sesi, kamera, unggah, capture,
  editor, reset, pengaturan suara, dan desain terpilih.
- `src/lib/components/CameraStage.svelte` — keadaan izin/kamera dan pratinjau.
- `src/lib/components/UploadPanel.svelte` — pemilih 1–4 berkas dan dropzone.
- `src/lib/components/FrameSlot.svelte`, `FrameEditor.svelte` — frame dan kontrol
  zoom/geser/ganti/hapus.
- `src/lib/components/StripStudio.svelte`, `DesignThumbnail.svelte`,
  `StripPreview.svelte` — pemilih desain, thumbnail dari spec, dan pratinjau.
- `src/lib/renderer/strip-spec.ts` — tipe dan validasi spec v2.
- `src/lib/renderer/draw-strip.ts` — renderer Canvas: cover-crop, transform,
  dekorasi, overlay, dan pengukuran setelah flush piksel.
- `src/lib/designs/` — 8 spec JSON dan katalog yang divalidasi saat dimuat.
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

## Harness privasi

`tests/e2e/privacy.spec.ts` memasang route audit yang mencatat URL, metode, dan
body request sebelum memblokir transport. Tiga kontrol:

- **Negatif unggah/editor** — unggah 4 foto, ubah transform, hapus, dan reset
  tidak menghasilkan request keluar.
- **Negatif kamera** — capture, pilih frame, dan reset tidak menghasilkan
  request keluar.
- **Positif** — request sintetis berisi marker dicatat sebelum `route.abort`,
  lalu audit gagal. Ini membuktikan harness mendeteksi percobaan transfer.

Marker: `S1_SYNTHETIC_MEDIA_MARKER_c41d`. Fixture berupa PNG sintetis kecil,
berkas rusak, dan teks; tidak ada media nyata, token, atau kredensial.

## CI

Workflow pull request: `.github/workflows/ci.yml`. Check wajib pada `main`:
**`web / pr-verify`**. Isinya: `npm ci`, type check, lint, unit test, build, dan
browser smoke + audit privasi, termasuk matriks desain, paritas PNG, dan
performa pratinjau. Branch protection aktif dengan mode strict dan
`enforce_admins`; PR dengan check gagal tertahan.

## Verifikasi manual yang tersisa

Perangkat nyata iOS Safari dan Chrome Android belum diuji pada mesin ini.
Perilaku izin, orientasi, dan autoplay perlu dicatat saat perangkat tersedia;
lihat tindak lanjut CP-03 di `docs/prd/sprint-1.md`.
