/**
 * Mengambil satu frame dari elemen video ke Blob JPEG.
 *
 * Cermin diterapkan saat menggambar agar hasil foto mengikuti pratinjau.
 * Tidak ada data yang dikirim ke jaringan; Blob dipakai untuk object URL lokal.
 */
export async function captureVideoFrame(
  video: HTMLVideoElement,
  mirror: boolean
): Promise<Blob> {
  const width = video.videoWidth;
  const height = video.videoHeight;

  if (width <= 0 || height <= 0) {
    throw new Error('Pratinjau kamera belum siap.');
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');

  if (!context) {
    throw new Error('Konteks Canvas 2D tidak tersedia.');
  }

  if (mirror) {
    context.translate(width, 0);
    context.scale(-1, 1);
  }
  context.drawImage(video, 0, 0, width, height);

  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob(resolve, 'image/jpeg', 0.9);
  });

  if (!blob) {
    throw new Error('Foto gagal disiapkan dari pratinjau kamera.');
  }

  return blob;
}
