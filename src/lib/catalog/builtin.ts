import { stripDesigns } from '../designs';
import { backdropSpecs, filterSpecs, paperSpecs } from '../renderer/looks';
import type { Catalog } from './types';

/**
 * Katalog bawaan yang ikut dibundel. Selalu tersedia agar alur booth tidak
 * bergantung pada API katalog.
 */
export const builtinCatalog: Catalog = {
  designs: stripDesigns,
  papers: paperSpecs,
  filters: filterSpecs,
  backdrops: backdropSpecs,
  source: 'builtin'
};
