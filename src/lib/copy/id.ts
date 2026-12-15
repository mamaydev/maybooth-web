export const copy = {
  appName: 'Maybooth',
  demoEyebrow: 'Fondasi Sprint 0',
  demoTitle: 'Render strip dari spesifikasi',
  demoIntro:
    'Halaman ini memakai fixture sintetis. Tidak ada kamera, unggahan, atau pengiriman media.',
  privacyTitle: 'Privasi demo',
  privacyBody:
    'Seluruh render berjalan di perangkat ini. Marker uji hanya ada di DOM dan tidak dikirim ke jaringan.',
  previewTitle: 'Pratinjau strip',
  previewAlt: 'Strip sintetis berisi tiga bidang warna sesuai urutan slot.',
  controlsTitle: 'Pilih data template',
  controlsHelp:
    'Kedua tombol memakai renderer yang sama. Hanya data spesifikasi yang berbeda.',
  initialVariant: 'Tampilkan strip awal',
  offsetVariant: 'Tampilkan varian offset',
  statusIdle: 'Menampilkan s0-strip.',
  statusTemplate: (id: string, width: number, height: number) =>
    `Menampilkan ${id} pada kanvas ${width} × ${height} piksel.`,
  detailsTitle: 'Detail spesifikasi',
  labelTemplate: 'Template',
  labelCanvas: 'Kanvas',
  labelSlots: 'Slot',
  labelMarker: 'Marker uji privasi',
  footer:
    'Demo ini bukan identitas visual final. Palet dan tipografi menunggu keputusan D-11.'
} as const;
