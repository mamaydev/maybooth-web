import filmPerak from './film-perak.json';
import garisNeon from './garis-neon.json';
import klasikKertas from './klasik-kertas.json';
import kolaseKisi from './kolase-kisi.json';
import polaroidMini from './polaroid-mini.json';
import studioHijau from './studio-hijau.json';
import sudutKrem from './sudut-krem.json';
import tiketMalam from './tiket-malam.json';
import bingkaiDaun from './bingkai-daun.json';
import pitaSenja from './pita-senja.json';
import kisiBiru from './kisi-biru.json';
import arsipKota from './arsip-kota.json';
import albumLinen from './album-linen.json';
import jendelaPagi from './jendela-pagi.json';
import malamBintang from './malam-bintang.json';
import karnavalKertas from './karnaval-kertas.json';
import { validateDesign, type StripDesign } from '../renderer/strip-spec';

/**
 * Katalog bawaan S3. Setiap entri divalidasi saat modul dimuat agar kesalahan
 * spec gagal cepat, bukan menjadi render yang salah.
 */
export const stripDesigns: readonly StripDesign[] = [
  klasikKertas,
  filmPerak,
  polaroidMini,
  kolaseKisi,
  tiketMalam,
  garisNeon,
  studioHijau,
  sudutKrem,
  bingkaiDaun,
  pitaSenja,
  kisiBiru,
  arsipKota,
  albumLinen,
  jendelaPagi,
  malamBintang,
  karnavalKertas
].map(validateDesign);

export function findDesign(id: string): StripDesign | undefined {
  return stripDesigns.find((design) => design.id === id);
}
