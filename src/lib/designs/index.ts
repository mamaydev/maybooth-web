import filmPerak from './film-perak.json';
import garisNeon from './garis-neon.json';
import klasikKertas from './klasik-kertas.json';
import kolaseKisi from './kolase-kisi.json';
import polaroidMini from './polaroid-mini.json';
import studioHijau from './studio-hijau.json';
import sudutKrem from './sudut-krem.json';
import tiketMalam from './tiket-malam.json';
import { validateDesign, type StripDesign } from '../renderer/strip-spec';

/**
 * Katalog bawaan S2. Setiap entri divalidasi saat modul dimuat agar kesalahan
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
  sudutKrem
].map(validateDesign);

export function findDesign(id: string): StripDesign | undefined {
  return stripDesigns.find((design) => design.id === id);
}
