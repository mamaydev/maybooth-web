# Maybooth Web

Booth satu perangkat, room online 2–4 orang, dan flipbook (Sprint 7): Svelte 5,
TypeScript, dan Vite. Pengguna memilih mode:

- **Kamera / Unggah** — mengambil 1–4 foto, mengatur frame, desain strip, warna
  kertas, filter, latar studio, melihat pratinjau 900 × 2700, lalu mengunduh
  atau membagikan PNG, GIF animasi, dan video 5 detik. Seluruh media diproses
  di perangkat; tidak ada unggahan media.
- **Room online 2–4 orang** — `/room` membuat room (kapasitas 2–4, persetujuan
  eksplisit, tautan undangan `/room/{id}#kode=…`), lobi dengan kode undangan,
  peserta, status siap, pengaturan khusus pembuat (desain/kertas/filter/latar/
  hitung mundur) yang tersinkron lewat WebSocket, hitung mundur tersinkron
  `time_sync`, satu jepretan kamera per peserta diunggah sementara ke API,
  komposit strip di klien masing-masing, lalu unduh PNG HD 900 × 2700. Room
  adalah satu-satunya mode yang mengirim media ke server Maybooth (satu frame
  per peserta, dihapus otomatis 15 menit setelah sesi selesai atau saat room
  ditutup). Layar room tidak pernah mengklaim semua diproses di perangkat.
- **Flipbook** — `/flipbook` memilih 8 sampul, judul opsional maksimum 24 code
  point Unicode setelah trim + NFC, filter, dan 6 latar video prosedural;
  kamera diminta setelah aksi eksplisit; rekam 5 detik dengan progres/batal,
  pratinjau, rekam ulang, ganti sampul/filter/latar tanpa menghapus rekaman
  mentah; ekspor video 720 × 1280 (MP4/WebM, 5 dtk, 4 Mbps, tanpa audio) atau
  GIF 450 × 800 (50 frame × 100 ms, worker `gifenc`), dengan fallback,
  bagikan, unduh, dan panduan. Seluruh media diproses di perangkat dan hanya hidup di memori
  sesi; tidak ada unggahan media atau storage persisten.

Katalog aktif dimuat asinkron dari `GET /api/v1/catalog` dengan batas waktu
3.000 ms dan jatuh ke katalog bawaan tanpa menghentikan booth bila API gagal.
Katalog mendukung varian strip `"2"` opsional (minimal 4 desain) di samping
varian `"3"`/`"4"`; room memfilter desain sesuai kapasitas dan merender slot
sisa sebagai placeholder bila anggota lebih sedikit dari kapasitas. Footer
halaman pilih mode menyediakan dialog "Kirim masukan" anonim ke
`POST /api/v1/feedback` (JSON tanpa berkas atau media). Token room hanya
disimpan di `sessionStorage` per tab dan tidak pernah masuk URL, WebSocket, atau
`localStorage`.

Konteks workspace (bukan bagian repo ini): `docs/prd/sprint-6.md`,
`docs/prd/api-contract.md` (§4 room), `docs/prd/sprint-5.md`,
`docs/prd/sprint-4.md`, `docs/prd/sprint-3.md`, `docs/prd/sprint-2.md`,
`docs/prd/template-spec.md`, `docs/prd/architecture.md`,
`docs/prd/development.md`.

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
npm run test       # vitest: sesi, unggah, kamera, renderer, look, desain, privasi, ekspor, katalog, masukan, room
npm run build      # salin WASM MediaPipe + vite build
npm run test:e2e   # build + Playwright chromium (room memakai server tiruan; live di-skip)
```

`dev` dan `build` menjalankan `scripts/prepare-mediapipe.mjs` untuk menyalin
`vision_wasm_internal.{js,wasm}` dari `node_modules` ke `public/mediapipe/wasm`
(di-ignore). Model `public/models/selfie_segmenter.tflite` disimpan di repo.
`test:e2e` memerlukan browser Playwright: `npx playwright install chromium`.
Konfigurasi Chromium memakai kamera palsu (`--use-fake-device-for-media-stream`)
agar alur izin dan capture dapat diuji tanpa perangkat nyata.

Proxy Vite `server` (5173) dan `preview` (4173) meneruskan `/api` ke
`http://127.0.0.1:8080` dengan `ws: true` sehingga REST dan WebSocket room
same-origin saat dev/e2e.

### Uji live room (opsional, butuh API Go + PostgreSQL)

`tests/e2e/room-live.spec.ts` hanya berjalan bila `S6_LIVE=1` dan API lokal
tersedia di port `8080` (proxy Vite preview). CI biasa melewatinya. Variabel:

| Variabel | Default | Kegunaan |
| --- | --- | --- |
| `S6_LIVE` | kosong | `1` untuk mengaktifkan lima tes live |
| `S6_EVIDENCE_DIR` | `../.s6-evidence/live` | Folder JSON/PNG/screenshot bukti |
| `S6_API_BASE` | `http://127.0.0.1:8080` | Base URL API untuk seed/verifikasi langsung |
| `S6_MAIN_API_LOG` | kosong | Path log stdout API utama untuk pemeriksaan sentinel |
| `S6_LIFECYCLE_API_BASE` | kosong | API kedua dengan TTL pendek (`8081`) untuk tes lifecycle |
| `S6_LIFECYCLE_DB_URL` | kosong | Koneksi PostgreSQL database lifecycle (untuk query pembersihan) |
| `S6_LIFECYCLE_MEDIA_DIR` | kosong | Direktori media API lifecycle (cek berkas/orphan) |

Tes live mencakup alur penuh UI kapasitas 2/3/4 + PNG 900 × 2700 identik,
pengukuran countdown P-05 (5 pengulangan per kapasitas, latensi 100 ms jitter
±40 ms lewat harness), putus total 3 detik AC-35, matriks otorisasi/isolasi/
sentinel log, dan lifecycle AC-37 dengan jam nyata. Detail bukti dan hasil ada
di `.s6-evidence/README.md` (tidak di-commit).

## Struktur

- `src/App.svelte` — routing `/`, `/room`, `/room/{id}` (termasuk kode undangan
  dari fragmen `#kode=` dan `popstate`), layar pilih mode/booth/room, state
  katalog aktif (`builtin` dulu lalu diganti hasil `loadCatalog()`), judul
  dinamis, dan buka/tutup dialog masukan.
- `src/lib/components/ModeSelect.svelte` — halaman masuk, empat kartu mode
  aktif (Kamera, Unggah, Room, Flipbook), catatan privasi mode lokal terpisah
  dari catatan privasi room, dan tombol "Kirim masukan" di footer.
- `src/lib/components/FlipbookScreen.svelte` — layar Flipbook lengkap (sampul,
  judul + penghitung, filter, latar video, izin kamera, rekam 5 dtk, pratinjau,
  rekam ulang, ekspor video/GIF, fallback, bagikan/unduh/panduan).
- `src/lib/components/FeedbackDialog.svelte` — dialog modal masukan: kategori
  `Saran`/`Lapor bug`/`Lainnya`, pesan dengan penghitung code point `0/1000`,
  kontak dan referensi media teks opsional, validasi klien, pemetaan galat
  `422` per field, `429` + `Retry-After`, galat jaringan/`503` + "Coba lagi",
  keadaan mengirim/sukses, fokus terperangkap, Esc, dan `aria-live`; tanpa
  `<input type="file">`.
- `src/lib/catalog/types.ts`, `builtin.ts` — tipe `Catalog` dan katalog bawaan
  16 desain, 4 kertas, 8 filter, 12 latar, 8 sampul, 6 latar video
  (`source: 'builtin'`).
- `src/lib/catalog/validate.ts` — validasi ketat envelope `schema_version: 1`,
  `renderer {strip_spec: 2, look_spec: 1, flipbook_cover_spec: 1,
  video_background_spec: 1}`, item per jenis (termasuk `flipbook_cover` dan
  `video_background`), spec v2/look v1/flipbook v1, slug unik, konsistensi
  `id`/`name`/`is_new`, kelompok wajib, dan toleransi API lama tanpa jenis
  flipbook (memakai bawaan flipbook).
- `src/lib/flipbook/` — `spec.ts` (validator + katalog sampul/latar video),
  `compose.ts` (komposisi 720 × 1280: latar video prosedural, kamera berfilter
  di jendela sampul, overlay + judul), `title.ts` (24 code point setelah trim +
  NFC), `recorder.ts` (kamera + MediaRecorder 5 dtk, progres, batal, cleanup),
  `export.ts` + `flipbook-gif.worker.ts` (video MediaRecorder dan GIF worker
  streaming `gifenc`), unit test.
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
- `src/lib/designs/` — 12 spec JSON dan katalog yang divalidasi saat dimuat;
  4 desain memiliki varian `"2"` di samping `"3"`/`"4"` (`klasik-kertas`,
  `film-perak`, `polaroid-mini`, `kolase-kisi`).
- `src/lib/session/frames.ts` — operasi frame murni dan batas transform.
- `src/lib/upload/validate.ts` — validasi tipe, ukuran, dan jumlah berkas.
- `src/lib/camera/camera.ts`, `capture.ts` — constraint kamera, klasifikasi
  galat, dan pengambilan frame ke Blob.
- `src/lib/audio/feedback.ts` — bunyi timer dan jepretan setelah gestur pengguna.
- `src/lib/privacy/audit.ts` — penilaian percobaan transfer media.
- `src/lib/room/` — modul room: `types.ts`, `errors.ts` (`RoomApiError`),
  `api.ts` (REST `/api/v1/rooms`), `storage.ts` (sesi token di `sessionStorage`
  per tab), `state.ts` (reducer snapshot + event ber-`seq`, `framesInMemberOrder`),
  `time.ts` (offset median 3 sampel `time_sync`, sebaran pairwise), `settings.ts`
  (filter desain per kapasitas, fallback look), `upload.ts` (Idempotency-Key),
  `connection.ts` (tiket WS sekali pakai, reconnect backoff, time sync),
  `composite.ts` (komposit klien frame anggota → strip 900 × 2700, slot
  placeholder bila anggota < kapasitas), `error-messages.ts`, dan `room.test.ts`.
- `src/lib/components/Room*.svelte`, `ParticipantTile.svelte`,
  `ConsentDialog.svelte`, `RoomCode.svelte` — layar dan dialog room: form
  buat/gabung (`RoomEntry`), dialog persetujuan awal/ulang (`ConsentDialog`),
  lobi (`RoomLobby` + `RoomCamera` + `RoomSettingsPanel` + `ParticipantTile`),
  layar hitung mundur & ambil/unggah/retry (`RoomCapture`), layar hasil unduh HD
  (`RoomResult`), dialog konfirmasi/galat (`RoomConfirmDialog`,
  `RoomErrorDialog`), dan orkestrator (`RoomScreen`).
- `tests/e2e/support/room-mock.ts` — server room tiruan in-process (REST + WS,
  tiket sekali pakai, snapshot, event ber-seq, `time_sync`, idempotensi unggah,
  retensi, hook kegagalan/expiry) untuk e2e CI; `tests/e2e/room.spec.ts` berisi
  8 tes multi-konteks; `tests/e2e/room-live.spec.ts` berisi 5 tes live gated.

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
- **Room S6 (AC-31–37 / CP-19–23):** e2e mock multi-konteks kapasitas 2/3/4
  (persetujuan batal/lanjut, pengaturan tersinkron, otorisasi 403, siap,
  hitung mundur, unggah, PNG HD 900 × 2700 identik, unduh, axe kritis 0, token
  hanya di `sessionStorage`, egress hanya origin aplikasi, pembersihan fragmen
  undangan, retensi terminal), AC-33 empat kode/pesan berbeda, consent ulang,
  tutup room + Esc, reconnect + reload tanpa anggota ganda, dan retry unggah
  dengan `Idempotency-Key` sama. Tes live (gated) memverifikasi alur yang sama
  terhadap API Go + PostgreSQL, ditambah P-05 countdown ≤250 ms (5 ulangan ×
  kapasitas 2/3/4 pada latensi 100 ms ±40 ms), putus total 3 detik AC-35,
  matriks otorisasi/isolasi/sentinel log, dan lifecycle AC-37.
- **Mode lokal tetap tanpa egress:** regresi booth kamera/unggah/ekspor dan
  copy privasi mode lokal tidak berubah; hanya layar room yang menyatakan
  pengiriman satu frame per peserta ke server untuk komposit bersama.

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
browser e2e + audit privasi, termasuk matriks 16 desain, 4 warna, filter,
latar, paritas PNG, fallback latar, performa pratinjau, seluruh suite ekspor S4
(PNG/GIF/video, benchmark, progres/batal, kegagalan/fallback, Web Share, panduan
simpan, aksesibilitas, memori), suite S5 (katalog API + fallback, dialog
masukan, audit privasi katalog/masukan), serta suite S6 (8 e2e room mock dengan
server tiruan; 5 tes live di-skip karena `S6_LIVE` tidak diatur). Branch
protection aktif dengan mode strict dan `enforce_admins`; PR dengan check gagal
tertahan.

## Verifikasi manual yang tersisa

Perangkat nyata iOS Safari dan Chrome Android belum diuji pada mesin ini.
Perilaku izin, orientasi, autoplay, pemutaran video MP4 di Safari iOS (AC-22),
Web Share/unduhan di webview dalam aplikasi (AC-25/CP-14), dan kualitas mask
rambut/tepi perlu dicatat saat perangkat tersedia; lihat tindak lanjut CP-03 di
`docs/prd/sprint-1.md` dan CP-03/CP-14 di `docs/prd/sprint-4.md`. Untuk room:
uji dua perangkat nyata dengan kamera/izin nyata, WebSocket lewat ingress
produksi (S8), dan Safari iOS (notifikasi/getUserMedia/unduhan PNG HD) tetap
terbuka; verifikasi otomatis S6 memakai Chromium headless dengan kamera palsu
dan backend lokal.
