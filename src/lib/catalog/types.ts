import type { BackdropSpec, FilterSpec, PaperSpec } from '../renderer/looks';
import type { StripDesign } from '../renderer/strip-spec';

export type CatalogSource = 'builtin' | 'api';

export interface Catalog {
  readonly designs: readonly StripDesign[];
  readonly papers: readonly PaperSpec[];
  readonly filters: readonly FilterSpec[];
  readonly backdrops: readonly BackdropSpec[];
  readonly source: CatalogSource;
}
