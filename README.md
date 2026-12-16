# Maybooth Web

Booth satu perangkat Sprint 5: Svelte 5, TypeScript, dan Vite. Pengguna memilih
mode, mengambil 1–4 foto lewat kamera atau unggahan, mengatur frame dengan zoom
dan geser, memilih desain strip, warna kertas, filter, dan latar studio, melihat
pratinjau 900 × 2700, lalu membuka dialog hasil untuk mengunduh atau membagikan
PNG, GIF animasi, dan video 5 detik. Katalog aktif dimuat asinkron dari
`GET /api/v1/catalog` dengan batas waktu 3.000 ms dan jatuh ke katalog bawaan
tanpa menghentikan booth bila API gagal. Footer halaman pilih mode menyediakan
dialog "Kirim masukan" anonim ke `POST /api/v1/feedback` (JSON tanpa berkas atau
media). Seluruh media dan turunannya diproses di perangkat; tidak ada unggahan
media.

Konteks workspace (bukan bagian repo ini): `docs/prd/sprint-5.md`,
`docs/prd/api-contract.md`, `docs/prd/sprint-4.md`, `docs/prd/sprint-3.md`,
`docs/prd/sprint-2.md`, `docs/prd/template-spec.md`,
`docs/prd/architecture.md`, `docs/prd/development.md`.

## Toolchain

- Node.js `26.15.0` (`.nvmrc`)
- npm `11.21.3` (lockfile disimpan)
- Runtime: browser modern dengan Canvas 2D, Web Worker, `MediaRecorder`, dan
  `canvas.captureStream` (Chromium 160.0.8195.19 diuji otomatis)

## Perintah

```sh
npm ci
npm run dev        # siapkan aset MediaPipe + Vite di http://127.0.0.1:5173
npm run check      # svelte-check
npm run lint       # eslint
npm run test       # vitest: sesi, unggah, kamera, renderer, look, desain, privasi, ekspor, katalog, masukan
npm run build      # salin WASM MediaPipe + vite build
npm run test:e2e   # build + Playwright chromium
```

`dev` dan `build` menjalankan `scripts/prepare-mediapipe.mjs` untuk menyalin
`vision_wasm_internal.{js,wasm}` dari `node_modules` ke `public/mediapipe/wasm`
(di-ignore). Model `public/models/selfie_segmenter.tflite` disimpan di repo.
`test:e2e` memerlukan browser Playwright: `npx playwright install chromium`.
Konfigurasi Chromium memakai kamera palsu (`--use-fake-device-for-media-stream`)
agar alur izin dan capture dapat diuji tanpa perangkat nyata.

## Struktur

- `src/App.svelte` — layar pilih mode/booth, state katalog aktif (`builtin`
  dulu lalu diganti hasil `loadCatalog()`), dan buka/tutup dialog masukan.
- `src/lib/components/ModeSelect.svelte` — halaman masuk, empat kartu mode, dan
  tombol "Kirim masukan" di footer.
- `src/lib/components/FeedbackDialog.svelte` — dialog modal masukan: kategori
  `Saran`/`Lapor bug`/`Lainnya`, pesan dengan penghitung code point `0/1000`,
  kontak dan referensi media teks opsional, validasi klien, pemetaan galat
  `422` per field, `429` + `Retry-After`, galat jaringan/`503` + "Coba lagi",
  keadaan mengirim/sukses, fokus terperangkap, Esc, dan `aria-live`; tanpa
  `<input type="file">`.
- `src/lib/catalog/types.ts`, `builtin.ts` — tipe `Catalog` dan katalog bawaan
  12 desain, 4 kertas, 8 filter, 12 latar (`source: 'builtin'`).
- `src/lib/catalog/validate.ts` — validasi ketat envelope `schema_version: 1`,
  `renderer {strip_spec: 2, look_spec: 1}`, item per jenis, spec v2/look v1,
  slug unik, konsistensi `id`/`name`/`is_new`, dan kelompok wajib.
- `src/lib/catalog/api.ts` — `loadCatalog` memakai `GET /api/v1/catalog` tanpa
  body/kredensial, `AbortController` + timeout 3.000 ms, dan `null` untuk semua
  kegagalan agar pemanggil memakai katalog bawaan.
- `src/lib/feedback/api.ts` — normalisasi/validasi masukan dan `submitFeedback`
  (`application/json`, field kosong dihilangkan, timeout 10 detik, pemetaan
  `201`/`400`/`413`/`415`/`422`/`429`/`503`/jaringan).
- `src/lib/components/Booth.svelte` — state sesi, kamera, unggah, capture,
  editor, reset, pengaturan suara, serta desain/kertas/filter/latar terpilih
  dari prop `catalog` (pilihan dipertahankan berdasarkan id/slug, jatuh ke item
  pertama yang sah bila hilang).
- `src/lib/components/CameraStage.svelte` — keadaan izin/kamera dan pratinjau.
- `src/lib/components/UploadPanel.svelte` — pemilih 1–4 berkas dan dropzone.
- `src/lib/components/FrameSlot.svelte`, `FrameEditor.svelte` — frame dan kontrol
  zoom/geser/ganti/hapus.
- `src/lib/components/StripStudio.svelte`, `DesignThumbnail.svelte`,
  `StripPreview.svelte` — pemilih desain/warna/filter/latar, thumbnail dari
  spec, pratinjau, status pemrosesan latar, aksi coba lagi, dan tombol
  "Lihat hasil".
- `src/lib/components/ResultDialog.svelte` — dialog modal hasil dengan tab Foto,
  GIF, dan Video; pratinjau; progres determinate; pembatalan; Coba lagi;
  fallback PNG; Web Share; unduhan; panduan menyimpan; fokus terperangkap, Esc,
  scroll lock, dan pengumuman `aria-live`.
- `src/lib/export/spec.ts` — kontrak P-04: dimensi, delay GIF, MIME dan durasi
  video, nama berkas, serta pemetaan reveal.
- `src/lib/export/render.ts` — render strip kanonik 900 × 2700 dan frame reveal
  dari sumber yang sama dengan pratinjau.
- `src/lib/export/png.ts` — `canvas.toBlob('image/png')` dengan sinyal batal.
- `src/lib/export/gif.ts`, `gif.worker.ts`, `gif-protocol.ts`, `gifenc.d.ts` —
  enkode GIF 450 × 1350 di Web Worker dengan `gifenc@1.0.3` (`quantize`,
  `applyPalette`, `GIFEncoder`), progres per frame, dan `terminate()` saat batal.
- `src/lib/export/video.ts` — `canvas.captureStream(30)` + `MediaRecorder`
  4 Mbps tanpa audio, fallback MIME MP4 → WebM VP9 → VP8 → WebM, progres
  berbasis waktu, dan penghentian trek stream saat batal/gagal/tutup.
- `src/lib/export/share.ts` — deteksi peramban dalam aplikasi, Web Share berkas,
  unduhan `<a download>`, dan pencabutan object URL tertunda.
- `src/lib/export/abort.ts` — `AbortError` dan pemeriksaannya.
- `src/lib/renderer/strip-source.ts` — tipe sumber render yang dibagikan
  pratinjau ke dialog hasil.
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

Nilai final P-01 dan P-03 tercatat di `docs/prd/sprint-1.md`, P-02 di
`docs/prd/sprint-2.md`, P-04/perluasan P-03 ekspor di `docs/prd/sprint-4.md`,
dan P-05 bagian S5 di `docs/prd/sprint-5.md` (kontrak final di
`docs/prd/api-contract.md` §2.1–2.2) pada workspace:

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
- **PNG (AC-20/CP-12):** 900 × 2700 RGBA 8-bit lossless, 0 piksel berbeda dengan
  pratinjau untuk 3 dan 4 foto; nama `maybooth-strip-{3|4}.png`.
- **GIF (AC-21/CP-12/13):** 450 × 1350 GIF89a, 3/4 frame reveal kumulatif,
  delay 1250 ms per frame, loop tanpa henti, durasi 3750/5000 ms; benchmark
  2 warm-up + 5 run harus selesai ≤8 detik.
- **Video (AC-22/CP-12/13):** 450 × 1350, `video/mp4;codecs=avc1.42E01E` →
  WebM, bitrate 4 Mbps, tanpa audio, durasi 5,0 ± 0,25 detik, selesai ≤10 detik;
  `<video controls muted playsinline preload="metadata">` dengan poster PNG.
- **Progres, batal, dan kegagalan (AC-23/24):** progres determinate untuk GIF dan
  video; batal mengembalikan kontrol ≤500 ms, menghentikan worker/stream,
  membersihkan URL, dan dapat dimulai ulang; kegagalan encoder menampilkan
  "Coba lagi" dan fallback PNG valid.
- **Memori (P-04):** pertumbuhan `JSHeapUsedSize` pasca-GC ≤1 MiB setelah 5
  siklus GIF; `Documents`, `Nodes`, dan `JSEventListeners` stabil; tidak ada
  worker, stream, atau object URL aktif tersisa setelah dialog ditutup.
- **Berbagi dan simpan (AC-25):** Web Share mengirim `File` dengan nama/tipe
  benar; `AbortError` bukan galat; tanpa Web Share hanya unduhan; UA peramban
  dalam aplikasi + perangkat sentuh menampilkan panduan buka di Safari/Chrome
  dan tekan lama; unduhan yang diblokir menampilkan panduan.
- **Aksesibilitas:** axe kritis 0 pada dialog hasil, fokus terperangkap dan
  kembali ke pemicu, navigasi tab panah/Home/End, Esc, `aria-live`, GIF
  Putar/Jeda, dan `prefers-reduced-motion: reduce` memulai GIF dalam keadaan
  dijeda.
- **Katalog (AC-27/CP-16):** respons sukses mengganti item dan mempertahankan
  pilihan berdasarkan slug; pilihan yang hilang jatuh ke item pertama yang sah;
  API mati, timeout 3.000 ms, `503`, HTML, JSON rusak, versi/kind/spec tidak
  sah, slug duplikat, dan kelompok wajib kosong mempertahankan katalog bawaan
  tanpa dialog galat; permintaan hanya `GET` tanpa body/kredensial.
- **Masukan (AC-28/CP-17):** dialog aksesibel dari footer, validasi klien,
  galat `422` per field tanpa nilai kiriman, sukses `201` + reset, `429` +
  `Retry-After`, galat jaringan/`503` + "Coba lagi"; JSON tanpa media/berkas dan
  tanpa `multipart/form-data`.
- **Privasi S5 (P-05):** request katalog dan masukan tidak membawa media,
  berkas, cookie, atau Authorization; alur booth dengan katalog aktif tetap 0
  transfer keluar; kontrol positif marker S5 terbukti gagal.

## Harness privasi

`tests/e2e/privacy.spec.ts` memasang route audit yang mencatat URL, metode, dan
body request sebelum memblokir transport. Kontrol:

- **Negatif unggah/editor** — unggah 4 foto, ubah transform, hapus, dan reset
  tidak menghasilkan request keluar.
- **Negatif kamera** — capture, pilih frame, dan reset tidak menghasilkan
  request keluar.
- **Positif S1** — request sintetis berisi marker dicatat sebelum `route.abort`,
  lalu audit gagal. Ini membuktikan harness mendeteksi percobaan transfer.
- **Positif S4** — request sintetis dengan marker S4 dicatat lalu diblokir;
  audit gagal dan membuktikan harness S4 aktif.
- **Negatif S4** — buka dialog, pratinjau/unduh PNG dan GIF, Web Share, batal
  video, kegagalan encoder GIF + fallback PNG, tutup dialog, reset, dan reload
  tidak menghasilkan request keluar; storage tetap kosong; worker terminated,
  stream berakhir, dan object URL tercabut.
- **Positif S5** — request sintetis dengan marker S5 dicatat lalu diblokir;
  audit gagal dan membuktikan harness S5 aktif.
- **Negatif S5** — katalog API dimuat dan formulir masukan dikirim tanpa media
  atau berkas; unggah foto dan pratinjau dengan katalog aktif tetap 0 transfer
  keluar; laporan `p05-s5-privacy-audit.json` mencatat request API tanpa
  cookie/Authorization/body media.

Marker: `S1_SYNTHETIC_MEDIA_MARKER_c41d` (S1),
`S3_SYNTHETIC_MEDIA_MARKER_4c1e` (pratinjau look S3),
`S4_SYNTHETIC_MEDIA_MARKER_9b3f` (ekspor S4), dan
`S5_SYNTHETIC_MEDIA_MARKER_5e2a` (katalog dan masukan S5). Fixture berupa PNG
sintetis kecil, berkas rusak, teks, dan potret sintetis yang dibuat di halaman;
tidak ada media nyata, token, atau kredensial.

## CI

Workflow pull request: `.github/workflows/ci.yml`. Check wajib pada `main`:
**`web / pr-verify`**. Isinya: `npm ci`, type check, lint, unit test, build, dan
browser e2e + audit privasi, termasuk matriks 12 desain, 4 warna, filter,
latar, paritas PNG, fallback latar, performa pratinjau, seluruh suite ekspor S4
(PNG/GIF/video, benchmark, progres/batal, kegagalan/fallback, Web Share, panduan
simpan, aksesibilitas, memori), serta suite S5 (katalog API + fallback, dialog
masukan, dan audit privasi katalog/masukan). Branch protection aktif dengan mode
strict dan `enforce_admins`; PR dengan check gagal tertahan.

## Verifikasi manual yang tersisa

Perangkat nyata iOS Safari dan Chrome Android belum diuji pada mesin ini.
Perilaku izin, orientasi, autoplay, pemutaran video MP4 di Safari iOS (AC-22),
Web Share/unduhan di webview dalam aplikasi (AC-25/CP-14), dan kualitas mask
rambut/tepi perlu dicatat saat perangkat tersedia; lihat tindak lanjut CP-03 di
`docs/prd/sprint-1.md` dan CP-03/CP-14 di `docs/prd/sprint-4.md`.
