import {
  validateBackdrop,
  validateFilter,
  validatePaper,
  type BackdropSpec,
  type FilterSpec,
  type PaperSpec
} from '../renderer/looks';
import { validateDesign, type StripDesign } from '../renderer/strip-spec';
import type { Catalog } from './types';

export const CATALOG_SCHEMA_VERSION = 1;
export const CATALOG_STRIP_SPEC = 2;
export const CATALOG_LOOK_SPEC = 1;

const KINDS = ['strip_design', 'paper', 'filter', 'background'] as const;
type CatalogKind = (typeof KINDS)[number];
const SLUG_PATTERN = /^[a-z0-9-]+$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Memvalidasi respons `GET /api/v1/catalog`. Mengembalikan `null` untuk semua
 * penyimpangan agar pemanggil dapat memakai katalog bawaan.
 */
export function validateCatalogResponse(value: unknown): Catalog | null {
  try {
    if (!isRecord(value)) {
      return null;
    }
    if (value.schema_version !== CATALOG_SCHEMA_VERSION) {
      return null;
    }
    if (!isRecord(value.renderer)) {
      return null;
    }
    if (
      value.renderer.strip_spec !== CATALOG_STRIP_SPEC ||
      value.renderer.look_spec !== CATALOG_LOOK_SPEC
    ) {
      return null;
    }
    if (!Array.isArray(value.items) || value.items.length === 0) {
      return null;
    }

    const designs: StripDesign[] = [];
    const papers: PaperSpec[] = [];
    const filters: FilterSpec[] = [];
    const backdrops: BackdropSpec[] = [];
    const seen = new Set<string>();

    for (const raw of value.items) {
      if (!isRecord(raw)) {
        return null;
      }
      const { kind, slug, name, is_new: isNew, sort_order: sortOrder, spec } = raw;
      if (typeof kind !== 'string' || !KINDS.includes(kind as CatalogKind)) {
        return null;
      }
      if (typeof slug !== 'string' || !SLUG_PATTERN.test(slug)) {
        return null;
      }
      if (typeof name !== 'string' || name.trim() === '' || name.length > 60) {
        return null;
      }
      if (typeof isNew !== 'boolean') {
        return null;
      }
      if (
        typeof sortOrder !== 'number' ||
        !Number.isInteger(sortOrder) ||
        sortOrder < 0
      ) {
        return null;
      }
      const key = `${kind}:${slug}`;
      if (seen.has(key)) {
        return null;
      }
      seen.add(key);

      if (kind === 'strip_design') {
        const design = validateDesign(spec);
        if (
          design.id !== slug ||
          design.name !== name ||
          (design.isNew === true) !== isNew
        ) {
          return null;
        }
        designs.push(design);
      } else if (kind === 'paper') {
        const paper = validatePaper(spec);
        if (paper.id !== slug || paper.name !== name) {
          return null;
        }
        papers.push(paper);
      } else if (kind === 'filter') {
        const filter = validateFilter(spec);
        if (filter.id !== slug || filter.name !== name) {
          return null;
        }
        filters.push(filter);
      } else {
        const backdrop = validateBackdrop(spec);
        if (backdrop.id !== slug || backdrop.name !== name) {
          return null;
        }
        backdrops.push(backdrop);
      }
    }

    if (
      designs.length === 0 ||
      papers.length === 0 ||
      filters.length === 0 ||
      backdrops.length === 0
    ) {
      return null;
    }
    for (const design of designs) {
      if (!design.variants['3'] || !design.variants['4']) {
        return null;
      }
    }

    return {
      designs,
      papers,
      filters,
      backdrops,
      source: 'api'
    };
  } catch {
    return null;
  }
}
