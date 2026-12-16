/**
 * Dekode berkas gambar di perangkat.
 *
 * Object URL dibuat sementara untuk memvalidasi bahwa peramban dapat membaca
 * gambar. URL dikembalikan agar dapat dipakai sebagai sumber frame; pemanggil
 * bertanggung jawab mencabutnya saat frame diganti atau sesi direset.
 */
export async function decodeImageFile(file: File): Promise<string> {
  const url = URL.createObjectURL(file);

  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return url;
  } catch {
    URL.revokeObjectURL(url);
    throw new Error(`Berkas ${file.name} tidak dapat didekode sebagai gambar.`);
  }
}
