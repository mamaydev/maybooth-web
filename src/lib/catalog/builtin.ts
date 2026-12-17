import { stripDesigns } from '../designs';
import { flipbookCovers, videoBackgrounds } from '../flipbook/spec';
import { backdropSpecs, filterSpecs, paperSpecs } from '../renderer/looks';
import type { Catalog } from './types';

/**
 * Katalog bawaan yang ikut dibundel. Selalu tersedia agar alur booth dan
 * flipbook tidak bergantung pada API katalog.
 */
export const builtinCatalog: Catalog = {
  designs: stripDesigns,
  papers: paperSpecs,
  filters: filterSpecs,
  backdrops: backdropSpecs,
  covers: flipbookCovers,
  videoBackgrounds,
  source: 'builtin'
};
