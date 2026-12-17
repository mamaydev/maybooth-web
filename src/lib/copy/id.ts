export const copy = {
  appName: 'Maybooth',
  appTagline: 'Photobooth satu perangkat',
  previewAlt: 'Strip sintetis pada kanvas pratinjau',
  footer:
    'Demo ini memakai token visual sementara. Nama, palet, dan tipografi final menunggu keputusan D-11.',

  modeSelectEyebrow: 'Mulai tanpa akun',
  modeSelectTitle: 'Pilih mode',
  modeSelectIntro:
    'Mulai dari kamera, unggah foto, room bersama teman, atau flipbook video pendek.',
  modeCameraTitle: 'Kamera',
  modeCameraDescription: 'Ambil 3–4 foto berurutan dengan hitung mundur.',
  modeUploadTitle: 'Unggah',
  modeUploadDescription: 'Pilih 1–4 foto dari perangkatmu.',
  modeRoomTitle: 'Room',
  modeRoomDescription:
    'Buat room 2–4 orang, ambil satu foto masing-masing, lalu unduh strip bersama.',
  modeFlipbookTitle: 'Flipbook',
  modeFlipbookDescription:
    'Pilih sampul, judul, filter, dan latar video lalu rekam flipbook 5 detik.',
  modeComingSoon: 'Segera hadir',
  modePrivacyNote:
    'Mode kamera, unggah, dan flipbook memproses media di perangkatmu. Tidak ada foto atau video yang dikirim ke server.',
  modePrivacyRoomNote:
    'Room mengirim satu foto tiap peserta ke server Maybooth hanya untuk menyusun strip bersama, lalu menghapusnya otomatis.',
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
  feedbackGenericError: 'Masukan belum terkirim. Coba lagi.',

  roomBack: 'Kembali ke pilihan mode',
  roomEyebrow: 'Room online',
  roomHeading: (capacity: number) => `Room ${capacity} orang`,
  roomJoinViaLinkHint:
    'Punya tautan undangan? Buka tautan dari pembuat room untuk bergabung.',
  roomJoinLinkMissing:
    'Tautan undangan belum memuat kode. Masukkan kode 8 karakter dari pembuat room.',
  roomCreateTitle: 'Buat room baru',
  roomCreateIntro:
    'Ajak 2–4 orang mengambil satu foto masing-masing, lalu susun strip bersama.',
  roomJoinTitle: 'Gabung room',
  roomJoinIntro:
    'Isi nama tampilan lalu masukkan kode undangan dari pembuat room.',
  roomCapacityLabel: 'Kapasitas peserta',
  roomCapacityOption: (count: number) => `${count} orang`,
  roomNameLabel: 'Nama tampilan',
  roomNameHint: '2–24 karakter. Nama tampil di lobi room.',
  roomCodeLabel: 'Kode undangan',
  roomCodeHint: '8 karakter dari tautan undangan.',
  roomCreateAction: 'Buat room',
  roomJoinAction: 'Gabung room',
  roomSubmitting: 'Menyiapkan…',
  roomEntryPrivacyNote:
    'Room adalah mode yang mengirim foto ke server Maybooth. Foto dikirim hanya untuk menyusun strip bersama dan dihapus otomatis 15 menit setelah sesi selesai atau room ditutup.',
  roomConsentTitle: 'Sebelum masuk room',
  roomConsentRenewTitle: 'Persetujuan diperbarui',
  roomConsentRenewIntro:
    'Kebijakan room diperbarui. Setujui lagi untuk melanjutkan unggah dan akses foto.',
  roomConsentPurpose:
    'Room memakai kamera dan mengirim satu foto dari setiap peserta ke server Maybooth hanya untuk menyusun strip bersama.',
  roomConsentRoute: 'Foto dikirim lewat koneksi HTTPS ke server Maybooth.',
  roomConsentRecipients:
    'Foto dan strip sementara hanya dapat diakses peserta room ini.',
  roomConsentRetention:
    'Foto dihapus otomatis 15 menit setelah sesi selesai atau room ditutup.',
  roomConsentAge:
    'Dengan lanjut, kamu menyatakan berusia 13 tahun atau lebih.',
  roomConsentAccept: 'Setuju dan lanjut',
  roomConsentCancel: 'Batal',
  roomConsentSubmitting: 'Menyimpan persetujuan…',
  roomConsentRenewAction: 'Setujui kebijakan terbaru',
  roomNameRequired: 'Isi nama tampilan terlebih dahulu.',
  roomNameTooShort: 'Nama tampilan minimal 2 karakter.',
  roomNameTooLong: 'Nama tampilan maksimal 24 karakter.',
  roomNameInvalid: 'Nama tampilan memuat karakter yang tidak didukung.',
  roomNameBlocked: 'Nama tampilan tidak dapat dipakai. Gunakan nama lain.',
  roomCodeRequired: 'Isi kode undangan terlebih dahulu.',
  roomConsentInvalid: 'Persetujuan belum berlaku. Setujui kebijakan terbaru.',
  roomValidationSummary: 'Periksa kembali isian yang ditandai.',
  roomErrorCode: (code: string) => `Kode: ${code}`,
  roomFull:
    'Room sudah penuh. Jumlah peserta sudah mencapai kapasitas room.',
  roomAlreadyStarted:
    'Room sudah dimulai. Kamu tidak dapat bergabung sebagai peserta baru.',
  roomExpired: 'Room sudah kedaluwarsa.',
  roomClosed: 'Room sudah ditutup.',
  roomInvalidJoinCode:
    'Kode undangan salah. Periksa kembali kode dari tautan undangan.',
  roomNotFound:
    'Room tidak ditemukan. Mungkin tautan sudah tidak berlaku atau room sudah dibersihkan.',
  roomInvalidCredential:
    'Sesi room ini tidak lagi valid. Kembali ke halaman masuk room.',
  roomForbidden: 'Hanya pembuat room yang dapat melakukan tindakan ini.',
  roomNotEnough:
    'Room membutuhkan minimal dua peserta sebelum dapat dimulai.',
  roomNotAllReady:
    'Semua peserta harus menandai siap sebelum room dimulai.',
  roomInvalidState:
    'Tindakan ini tidak tersedia pada keadaan room saat ini.',
  roomCaptureClosed: 'Waktu pengambilan foto sudah habis.',
  roomConsentRequiredError:
    'Persetujuan kebijakan terbaru diperlukan sebelum melanjutkan.',
  roomMediaExpired:
    'Masa simpan foto room sudah berakhir. Foto tidak dapat diakses lagi.',
  roomRateLimited: (seconds: number) =>
    `Terlalu banyak permintaan. Coba lagi dalam ${seconds} detik.`,
  roomUnavailable:
    'Server room belum dapat dijangkau. Coba lagi beberapa saat lagi.',
  roomNetworkError:
    'Koneksi bermasalah. Periksa jaringan lalu coba lagi.',
  roomGenericError: 'Terjadi kesalahan. Coba lagi.',
  roomRetry: 'Coba lagi',
  roomLobbyTitle: 'Lobi room',
  roomWaitingState: 'Menunggu peserta siap',
  roomInviteHeading: 'Kode undangan',
  roomInviteHint:
    'Peserta memasukkan kode ini setelah membuka tautan undangan. Token room tidak pernah ada di tautan.',
  roomCopyCode: 'Salin kode',
  roomCopyLink: 'Salin tautan',
  roomCopied: 'Kode undangan disalin.',
  roomLinkCopied: 'Tautan undangan disalin.',
  roomCopyFailed: 'Tidak dapat menyalin otomatis. Salin teks secara manual.',
  roomParticipantsHeading: 'Peserta room',
  roomParticipantCount: (count: number, capacity: number) =>
    `${count} dari ${capacity} peserta`,
  roomRoleHost: 'Pembuat',
  roomRoleParticipant: 'Peserta',
  roomYou: 'kamu',
  roomReadyBadge: 'Siap',
  roomNotReadyBadge: 'Belum siap',
  roomConnectedBadge: 'Terhubung',
  roomDisconnectedBadge: 'Terputus',
  roomReadyAction: 'Tandai siap',
  roomUnreadyAction: 'Batalkan siap',
  roomStartAction: 'Mulai room',
  roomStartHint:
    'Semua peserta harus siap. Room dapat dimulai dengan minimal 2 peserta.',
  roomCloseAction: 'Tutup room',
  roomCloseConfirmTitle: 'Tutup room?',
  roomCloseConfirmBody:
    'Room akan ditutup untuk semua peserta dan foto dihapus otomatis. Tindakan ini tidak dapat dibatalkan.',
  roomCloseConfirmCancel: 'Batal',
  roomCloseConfirmAccept: 'Ya, tutup room',
  roomSettingsHostNote:
    'Pengaturan berlaku untuk semua peserta dan hanya dapat diubah pembuat sebelum room dimulai.',
  roomSettingsReadonly: 'Pengaturan room',
  roomSettingsCountdown: 'Hitung mundur',
  roomSettingsCountdownOption: (seconds: number) => `${seconds} detik`,
  roomSettingsDesignHint: 'Hanya desain yang mendukung jumlah slot sesuai kapasitas room.',
  roomSettingsPaperHint: 'Warna kertas tidak mengubah foto atau filter.',
  roomSettingsFilterHint: 'Filter diterapkan saat strip disusun dari foto room.',
  roomSettingsBackdropHint: 'Latar opsional diterapkan saat strip disusun di klien.',
  roomSettingsBackdropOff: 'Tanpa latar',
  roomSettingsSaving: 'Menyimpan pengaturan…',
  roomSettingsSaved: 'Pengaturan room diperbarui.',
  roomCameraHeading: 'Pratinjau kamera',
  roomCameraExplain:
    'Aktifkan kamera untuk mengambil satu foto saat room dimulai. Foto dikirim ke server room setelah hitung mundur selesai.',
  roomCameraActivate: 'Aktifkan kamera',
  roomCameraRequesting: 'Meminta izin kamera…',
  roomCameraVideoLabel: 'Pratinjau kamera room',
  roomCameraReady: 'Kamera siap.',
  roomCameraDenied:
    'Kamera belum diizinkan. Buka izin lewat ikon di bilah alamat, lalu coba lagi.',
  roomCameraUnavailable:
    'Kamera tidak tersedia di perangkat atau peramban ini.',
  roomCameraRetry: 'Coba lagi',
  roomCameraNotReady:
    'Kamera belum siap saat hitung mundur selesai. Aktifkan kamera lalu ambil foto sebelum waktu habis.',
  roomCapturingTitle: 'Ambil foto',
  roomCapturingIntro: 'Satu foto per peserta, diambil bersamaan setelah hitung mundur.',
  roomCaptureWindowLeft: (seconds: number) => `Sisa waktu ${seconds} detik`,
  roomCaptureWindowClosed: 'Jendela pengambilan foto sudah berakhir.',
  roomCapturingBusy: 'Mengambil foto…',
  roomUploading: 'Mengirim foto…',
  roomUploaded: 'Foto terkirim. Menunggu peserta lain…',
  roomCaptureFailed: 'Foto gagal diambil. Coba lagi sebelum waktu habis.',
  roomUploadFailed:
    'Foto belum terkirim. Periksa koneksi lalu coba lagi.',
  roomUploadRetry: 'Kirim ulang',
  roomCaptureNow: 'Ambil foto',
  roomRetake: 'Ambil ulang foto',
  roomFrameProgress: (received: number, total: number) =>
    `${received} dari ${total} foto terkumpul.`,
  roomMemberUploaded: 'Sudah mengirim',
  roomMemberWaiting: 'Menunggu foto',
  roomReconnecting: 'Koneksi terputus. Menyambung ulang…',
  roomConnecting: 'Menghubungkan ke room…',
  roomOnline: 'Terhubung ke room.',
  roomResultTitle: 'Strip room siap',
  roomResultIntro:
    'Susunan strip memakai desain dan pengaturan room. Unduhan berupa PNG HD 900 × 2700.',
  roomResultLoading: 'Menyiapkan strip…',
  roomResultComposing: (done: number, total: number) =>
    `Menyusun foto ${done} dari ${total}…`,
  roomResultDownloadPhase: 'Mengunduh foto room…',
  roomResultEncoding: 'Mengodekan PNG HD…',
  roomResultFailed: 'Strip gagal disusun. Coba lagi.',
  roomResultRetry: 'Susun ulang',
  roomResultPreviewAlt: (designName: string, count: number) =>
    `Pratinjau strip room ${designName} dengan ${count} foto`,
  roomResultMeta: (designName: string, count: number) =>
    `${designName} · ${count} foto · PNG 900 × 2700`,
  roomDownloadHd: 'Unduh HD PNG',
  roomDownloadFailed:
    'Unduhan tidak dapat dijalankan di peramban ini. Coba buka di Safari atau Chrome.',
  roomRetentionNote:
    'Foto room dan pratinjau dihapus otomatis 15 menit setelah semua foto terkumpul atau saat room ditutup.',
  roomTerminalTitle: 'Room berakhir',
  roomTerminalHostClosed: 'Room ditutup oleh pembuat.',
  roomTerminalCaptureIncomplete:
    'Waktu pengambilan habis sebelum semua foto terkumpul.',
  roomTerminalRetention:
    'Masa simpan foto room sudah berakhir. Foto telah kedaluwarsa dan tidak dapat diakses lagi.',
  roomTerminalWaitingExpired:
    'Room kedaluwarsa karena tidak dimulai tepat waktu.',
  roomTerminalExpired: 'Room sudah kedaluwarsa.',
  roomTerminalClosed: 'Room sudah ditutup.',
  roomTerminalBack: 'Kembali ke pilihan mode',
  roomFatalTitle: 'Room tidak dapat dibuka',
  roomCloseDialogLabel: 'Tutup dialog',
  roomLeaveTitle: 'Kembali ke pilihan mode?',
  roomLeaveBody:
    'Sesi room tetap tersimpan di tab ini, tetapi kamu keluar dari layar room. Pembuat yang menutup room akan mengakhiri sesi untuk semua peserta.',

  flipbookBack: 'Kembali ke pilihan mode',
  flipbookEyebrow: 'Flipbook lokal',
  flipbookHeading: 'Flipbook',
  flipbookIntro:
    'Pilih sampul, isi judul, filter, dan latar video lalu rekam 5 detik. Semua media diproses di perangkatmu.',
  flipbookReloadNote:
    'Muat ulang halaman akan mengosongkan sesi flipbook ini. Rekaman dan hasil tidak disimpan di perangkat.',
  flipbookCoverLegend: 'Sampul flipbook',
  flipbookCoverHint: 'Pilih sampul; pratinjau langsung mengikuti pilihanmu.',
  flipbookCoverSelected: (name: string) => `Sampul ${name} dipilih.`,
  flipbookTitleLabel: 'Judul sampul (opsional)',
  flipbookTitleHint: 'Maksimal 24 karakter. Judul kosong juga boleh.',
  flipbookTitleCounter: (count: number, max: number) => `${count}/${max}`,
  flipbookTitleTooLong: 'Judul maksimal 24 karakter.',
  flipbookTitleInvalid: 'Judul memuat karakter yang tidak didukung.',
  flipbookFilterLegend: 'Filter foto',
  flipbookFilterSelected: (name: string) => `Filter ${name} dipilih.`,
  flipbookBackgroundLegend: 'Latar video',
  flipbookBackgroundSelected: (name: string) => `Latar ${name} dipilih.`,
  flipbookCameraHeading: 'Kamera flipbook',
  flipbookCameraExplain:
    'Aktifkan kamera untuk merekam flipbook. Media pada mode ini diproses di perangkatmu.',
  flipbookCameraActivate: 'Buka kamera',
  flipbookCameraRequesting: 'Meminta izin kamera…',
  flipbookCameraLabel: 'Pratinjau kamera flipbook',
  flipbookCameraDenied:
    'Kamera belum diizinkan. Buka izin lewat ikon di bilah alamat, lalu coba lagi.',
  flipbookCameraUnavailable: 'Kamera tidak tersedia di perangkat atau peramban ini.',
  flipbookCameraRetry: 'Coba lagi',
  flipbookCameraReady: 'Kamera siap. Tekan Mulai rekam untuk merekam 5 detik.',
  flipbookCameraNotReady: 'Kamera belum siap.',
  flipbookRecordStart: 'Mulai rekam',
  flipbookRecordCancel: 'Batal',
  flipbookRecordProgress: (percent: number) => `Merekam… ${percent}%`,
  flipbookRecordDone: 'Rekaman siap dipratinjau.',
  flipbookRecordCancelled: 'Rekaman dibatalkan. Buffer rekaman sudah dibersihkan.',
  flipbookRecordFailed: 'Rekaman gagal. Coba lagi.',
  flipbookRecordUnsupported:
    'Peramban ini tidak mendukung perekaman video. Coba di Safari atau Chrome terbaru.',
  flipbookRecordAgain: 'Rekam ulang',
  flipbookPreviewHeading: 'Pratinjau',
  flipbookPreviewAlt: 'Pratinjau komposisi flipbook',
  flipbookPreviewPlay: 'Putar pratinjau',
  flipbookPreviewPause: 'Jeda pratinjau',
  flipbookPreviewHint: 'Rekaman tersimpan di memori sesi. Ganti sampul, filter, atau latar tanpa menghapus rekaman.',
  flipbookClipMeta: (seconds: string, kb: number) =>
    `Rekaman ${seconds} dtk · ${kb} KB`,
  flipbookExportHeading: 'Ekspor flipbook',
  flipbookExportIntro: 'Pilih format, lalu bagikan atau unduh hasilnya.',
  flipbookExportVideo: 'Ekspor video',
  flipbookExportGif: 'Ekspor GIF',
  flipbookExporting: (label: string, percent: number) =>
    `Menyiapkan ${label}… ${percent}%`,
  flipbookExportCancel: 'Batal',
  flipbookExportCancelled: 'Ekspor dibatalkan dan berkas sementara dibersihkan.',
  flipbookExportReady: 'Flipbook siap diunduh atau dibagikan.',
  flipbookVideoFailed: 'Video gagal dibuat. Coba lagi, atau ekspor GIF.',
  flipbookGifFailed: 'GIF gagal dibuat. Coba lagi, atau ekspor video.',
  flipbookExportRetry: 'Coba lagi',
  flipbookDownload: 'Unduh',
  flipbookShare: 'Bagikan',
  flipbookShareTitle: 'Flipbook Maybooth',
  flipbookShareFailed:
    'Berbagi tidak tersedia saat ini. Gunakan tombol unduh atau panduan menyimpan.',
  flipbookDownloadFailed:
    'Unduhan tidak dapat dijalankan di peramban ini. Ikuti panduan menyimpan di bawah.',
  flipbookGuideToggle: 'Tidak bisa menyimpan?',
  flipbookGuideTitle: 'Cara menyimpan hasil',
  flipbookGuideVideoTouch:
    'Tekan lama video hasil, lalu pilih Simpan ke Galeri, atau gunakan tombol unduh.',
  flipbookExportMeta: {
    video: (width: number, height: number, seconds: string, encodeMs: number) =>
      `Video ${width} × ${height} · ${seconds} dtk · ${Math.round(encodeMs)} ms`,
    gif: (width: number, height: number, frames: number, delayMs: number, encodeMs: number) =>
      `GIF ${width} × ${height} · ${frames} frame · ${delayMs} ms/frame · ${Math.round(encodeMs)} ms`
  },
  flipbookResultAlt: 'Hasil GIF flipbook',
  flipbookResultVideoLabel: 'Hasil video flipbook',
  flipbookCameraBack: 'Kembali ke pilihan mode'
} as const;
