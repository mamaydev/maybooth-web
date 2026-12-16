export const copy = {
  appName: 'Maybooth',
  appTagline: 'Photobooth satu perangkat',
  previewAlt: 'Strip sintetis pada kanvas pratinjau',
  footer:
    'Demo ini memakai token visual sementara. Nama, palet, dan tipografi final menunggu keputusan D-11.',

  modeSelectEyebrow: 'Mulai tanpa akun',
  modeSelectTitle: 'Pilih mode',
  modeSelectIntro:
    'Mulai dari kamera atau unggah foto. Room dan Flipbook menyusul di sprint berikutnya.',
  modeCameraTitle: 'Kamera',
  modeCameraDescription: 'Ambil 3–4 foto berurutan dengan hitung mundur.',
  modeUploadTitle: 'Unggah',
  modeUploadDescription: 'Pilih 1–4 foto dari perangkatmu.',
  modeRoomTitle: 'Room',
  modeRoomDescription: 'Foto bersama teman dari tempat berbeda.',
  modeFlipbookTitle: 'Flipbook',
  modeFlipbookDescription: 'Rekam video pendek dan jadikan flipbook.',
  modeComingSoon: 'Segera hadir',
  modePrivacyNote:
    'Mode kamera dan unggah memproses foto di perangkatmu. Tidak ada foto yang dikirim ke server.',
  modeCardAction: (title: string) => `Buka mode ${title}`,

  boothBack: 'Kembali ke pilihan mode',
  boothCameraHeading: 'Booth kamera',
  boothUploadHeading: 'Booth unggah',
  boothTabCamera: 'Kamera',
  boothTabUpload: 'Unggah',
  boothPrivacyCamera:
    'Aktifkan kamera untuk memotret. Foto di mode ini diproses di perangkatmu.',
  boothPrivacyUpload:
    'Berkas dibaca dan diatur di perangkatmu. Tidak ada foto yang dikirim ke server.',
  boothReloadNote:
    'Muat ulang halaman akan mengosongkan sesi ini. Foto tidak disimpan di perangkat.',

  cameraStageTitle: 'Pratinjau kamera',
  cameraExplain:
    'Aktifkan kamera untuk memotret. Foto di mode ini diproses di perangkatmu.',
  cameraActivate: 'Aktifkan kamera',
  cameraRequesting: 'Meminta izin kamera…',
  cameraVideoLabel: 'Pratinjau kamera langsung',
  cameraDenied:
    'Kamera belum diizinkan. Buka izin lewat ikon di bilah alamat, lalu coba lagi. Kamu juga bisa memilih unggah foto.',
  cameraUnavailable:
    'Kamera tidak tersedia di perangkat atau peramban ini. Pilih unggah foto untuk melanjutkan.',
  cameraRetry: 'Coba lagi',
  cameraUploadInstead: 'Unggah foto',
  cameraNotReady: 'Kamera belum siap.',
  cameraReady: 'Kamera siap.',
  captureFailed:
    'Pengambilan foto gagal. Frame yang sudah jadi tetap tersimpan; coba lagi bila kamera sudah siap.',
  captureReady: 'Kamera siap. Pilih jumlah foto lalu mulai mengambil.',

  settingsTitle: 'Pengaturan sesi',
  targetLabel: 'Jumlah foto',
  targetOption: (count: number) => `${count} foto`,
  targetLocked: 'Jumlah foto dikunci karena sudah ada frame.',
  timerLabel: 'Timer',
  timerOption: (seconds: number) => `${seconds} detik`,
  mirrorOn: 'Cermin aktif',
  mirrorOff: 'Cermin nonaktif',
  flipCamera: 'Ganti kamera',
  facingUser: 'Kamera depan',
  facingEnvironment: 'Kamera belakang',
  soundOn: 'Suara aktif',
  soundOff: 'Suara nonaktif',
  captureSequence: (count: number) => `Ambil ${count} foto`,
  captureOne: 'Ambil satu foto',
  captureBusy: 'Menyiapkan…',
  framesFull: 'Semua slot sudah terisi. Hapus atau ganti frame untuk mengambil foto lagi.',
  sequenceDone: (count: number) => `${count} foto selesai diambil.`,
  sequenceCancelled:
    'Pengambilan dibatalkan. Foto yang sudah jadi tetap tersimpan.',
  countdownSmile: 'Senyum!',
  countdownProgress: (current: number, total: number) =>
    `Foto ${current} dari ${total}`,
  countdownCancel: 'Batal',

  framesTitle: 'Frame foto',
  frameLabel: (index: number) => `Foto ${index}`,
  frameEmpty: 'Belum ada foto',
  frameSelectHint: 'Pilih frame untuk mengatur.',
  frameSelected: (index: number) => `Foto ${index} dipilih.`,
  frameAlt: (index: number) => `Foto ${index} pada sesi booth`,

  editorTitle: (index: number) => `Atur foto ${index}`,
  zoomLabel: 'Zoom',
  zoomValue: (percent: number) => `${percent}%`,
  panXLabel: 'Geser horizontal',
  panYLabel: 'Geser vertikal',
  retake: 'Ambil ulang',
  replace: 'Ganti berkas',
  deleteFrame: 'Hapus foto',
  deleteDone: 'Foto dihapus.',
  transformHint: 'Perubahan hanya berlaku pada frame yang dipilih.',

  reset: 'Reset sesi',
  resetTitle: 'Reset sesi?',
  resetBody:
    'Semua foto dan pengaturan sesi akan dihapus. Tindakan ini tidak dapat dibatalkan.',
  resetCancel: 'Batal',
  resetConfirm: 'Ya, reset',
  resetDone: 'Sesi direset.',

  stripHeading: 'Pratinjau strip',
  stripIntro: 'Pratinjau memakai frame dan pengaturan yang sama dengan sesi ini.',
  stripEmpty: 'Ambil 3 atau 4 foto untuk melihat strip.',
  stripEmptyHint: 'Desain dapat dipilih sekarang; pratinjau muncul setelah foto cukup.',
  stripDesignLegend: 'Desain strip',
  stripDesignHint: 'Pindah desain tidak mengubah foto atau urutannya.',
  stripDesignNew: 'Baru',
  stripDesignSelected: (name: string) => `Desain ${name} dipilih.`,
  stripPaperLegend: 'Warna kertas',
  stripPaperHint: 'Warna kertas tidak mengubah foto, filter, atau latar.',
  stripPaperDefault: 'Bawaan desain',
  stripPaperSelected: (name: string) => `Kertas ${name} dipilih.`,
  stripPaperDefaultSelected: 'Warna kertas kembali ke bawaan desain.',
  stripFilterLegend: 'Filter foto',
  stripFilterHint: 'Filter diterapkan pada foto, bukan pada dekorasi strip.',
  stripFilterSelected: (name: string) => `Filter ${name} dipilih.`,
  stripBackdropLegend: 'Latar studio',
  stripBackdropHint: 'Latar opsional diproses di perangkat. Tanpa latar, foto asli dipakai.',
  stripBackdropOff: 'Tanpa latar',
  stripBackdropSelected: (name: string) => `Latar ${name} dipilih.`,
  stripBackdropOffSelected: 'Latar dinonaktifkan.',
  stripBackdropLoading: 'Menyiapkan latar…',
  stripBackdropFailed:
    'Latar gagal diproses. Strip memakai foto asli; frame dan filter tetap tersimpan.',
  stripBackdropRetry: 'Coba lagi',
  stripPreviewLabel: (name: string, count: number) =>
    `Pratinjau strip ${name} dengan ${count} foto`,
  stripStatus: (name: string, count: number) => `${name} · ${count} foto`,

  uploadTitle: 'Unggah foto',
  uploadHelp:
    'Pilih 1–4 foto. Format JPEG, PNG, atau WebP, maksimal 20 MB per foto.',
  uploadChoose: 'Pilih foto',
  uploadDrop: 'atau lepas foto di sini',
  uploadAdded: (count: number) => `${count} foto ditambahkan.`,
  singleAdded: 'Foto ditambahkan.',
  uploadNone: 'Tidak ada berkas dipilih.',
  uploadRejection: {
    type: (name: string) =>
      `${name}: tipe berkas tidak didukung. Gunakan JPEG, PNG, atau WebP.`,
    size: (name: string) => `${name}: ukuran melebihi 20 MB.`,
    count: (name: string) => `${name}: melebihi batas 4 foto per sesi.`,
    decode: (name: string) => `${name}: berkas tidak dapat dibaca sebagai gambar.`
  },
  uploadFailure: 'Beberapa berkas tidak dapat dipakai. Frame yang berhasil tetap disimpan.',

  resultOpen: 'Lihat hasil',
  resultTitle: 'Strip kamu sudah jadi.',
  resultSubtitle: (designName: string, count: number) =>
    `${designName} · ${count} foto`,
  resultTabsLabel: 'Format hasil',
  resultTabPhoto: 'Foto',
  resultTabGif: 'GIF',
  resultTabVideo: 'Video',
  resultClose: 'Tutup dialog hasil',
  resultPhotoAlt: (designName: string, count: number) =>
    `Hasil strip ${designName} dengan ${count} foto`,
  resultGifAlt: (designName: string, count: number) =>
    `GIF animasi strip ${designName} dengan ${count} foto`,
  resultVideoAlt: (designName: string, count: number) =>
    `Video strip ${designName} dengan ${count} foto`,
  resultGifPlay: 'Putar',
  resultGifPause: 'Jeda',
  resultGifPaused: 'GIF dijeda.',
  resultGifPlaying: 'GIF diputar.',
  resultPreparing: {
    photo: 'Menyiapkan PNG…',
    gif: 'Menyiapkan GIF…',
    video: 'Menyiapkan video…'
  },
  resultProgress: (label: string, percent: number) =>
    `Menyiapkan ${label}… ${percent}%`,
  resultProgressLabel: (label: string) => `Progres pembuatan ${label}`,
  resultCancel: 'Batal',
  resultCancelled: (label: string) => `Pembuatan ${label} dibatalkan.`,
  resultFailed: (label: string) =>
    `${label} gagal dibuat. Coba lagi, atau unduh PNG.`,
  resultPngFailed: 'PNG gagal dibuat. Coba lagi.',
  resultRetry: 'Coba lagi',
  resultDownload: {
    photo: 'Unduh PNG',
    gif: 'Unduh GIF',
    video: 'Unduh video'
  },
  resultDownloadPng: 'Unduh PNG',
  resultShare: 'Bagikan',
  resultShareTitle: 'Strip Maybooth',
  resultShareFailed:
    'Berbagi tidak tersedia saat ini. Gunakan tombol unduh atau panduan menyimpan.',
  resultShareUnsupported:
    'Berbagi langsung tidak didukung di peramban ini. Gunakan tombol unduh.',
  resultDownloadFailed:
    'Unduhan tidak dapat dijalankan di peramban ini. Ikuti panduan menyimpan di bawah.',
  resultReady: 'Siap diunduh atau dibagikan.',
  resultWaitOther: 'Selesaikan atau batalkan proses lain terlebih dahulu.',
  resultGuideToggle: 'Tidak bisa menyimpan?',
  resultGuideTitle: 'Cara menyimpan hasil',
  resultGuideInApp:
    'Unduhan mungkin tidak berjalan di peramban dalam aplikasi. Buka halaman ini di Safari atau Chrome, lalu unduh dari sana.',
  resultGuideTouch: 'Tekan lama gambar hasil, lalu pilih Simpan ke Galeri.',
  resultGuideDesktop:
    'Gunakan menu unduh peramban, atau klik kanan gambar lalu pilih Simpan gambar sebagai.',
  resultGuideAlways:
    'Jika tombol unduh tidak berfungsi, tekan lama gambar hasil, atau buka halaman ini di Safari/Chrome.',
  resultStart: {
    photo: 'Buat PNG',
    gif: 'Buat GIF',
    video: 'Buat video'
  },
  resultIdle: 'Pilih tombol di bawah untuk membuat berkas.',

  feedbackOpen: 'Kirim masukan',
  feedbackTitle: 'Kirim masukan',
  feedbackDescription:
    'Masukanmu membantu kami memperbaiki Maybooth. Jangan sertakan data pribadi, foto, atau berkas.',
  feedbackClose: 'Tutup dialog masukan',
  feedbackCategoryLegend: 'Kategori',
  feedbackCategories: {
    saran: 'Saran',
    bug: 'Lapor bug',
    lainnya: 'Lainnya'
  },
  feedbackMessageLabel: 'Pesan',
  feedbackMessageHint:
    'Jelaskan saran atau kendala yang kamu alami. Baris baru dan tab diperbolehkan.',
  feedbackMessageCounter: (length: number, max: number) => `${length}/${max}`,
  feedbackContactLabel: 'Kontak (opsional)',
  feedbackContactHint: 'Nama atau surel bila kamu bersedia dihubungi.',
  feedbackMediaLabel: 'Referensi media (opsional)',
  feedbackMediaHint:
    'Tulis nama desain atau format sebagai teks rujukan. Jangan menempel tautan atau mengunggah berkas.',
  feedbackCategoryRequired: 'Pilih kategori masukan.',
  feedbackCategoryInvalid: 'Kategori tidak dikenali.',
  feedbackMessageRequired: 'Tulis pesan terlebih dahulu.',
  feedbackMessageTooLong: 'Pesan maksimal 1000 karakter.',
  feedbackMessageInvalid: 'Pesan memuat karakter yang tidak didukung.',
  feedbackContactTooLong: 'Kontak maksimal 200 karakter.',
  feedbackContactInvalid: 'Kontak memuat karakter yang tidak didukung.',
  feedbackMediaTooLong: 'Referensi media maksimal 200 karakter.',
  feedbackMediaInvalid: 'Referensi media memuat karakter yang tidak didukung.',
  feedbackValidationSummary: 'Periksa kembali isian yang ditandai.',
  feedbackSubmit: 'Kirim masukan',
  feedbackSubmitting: 'Mengirim…',
  feedbackCancel: 'Batal',
  feedbackRetry: 'Coba lagi',
  feedbackSuccessTitle: 'Masukan terkirim',
  feedbackSuccessBody: 'Terima kasih. Masukanmu sudah kami terima.',
  feedbackSuccessClose: 'Tutup',
  feedbackRateLimited: (seconds: number) =>
    `Terlalu banyak masukan. Coba lagi dalam ${seconds} detik.`,
  feedbackNetworkError:
    'Masukan belum terkirim karena koneksi bermasalah. Periksa koneksi lalu coba lagi.',
  feedbackServerError:
    'Masukan belum dapat disimpan saat ini. Coba lagi beberapa saat lagi.',
  feedbackTooLarge:
    'Masukan terlalu besar. Persingkat isian lalu coba lagi.',
  feedbackGenericError: 'Masukan belum terkirim. Coba lagi.'
} as const;
