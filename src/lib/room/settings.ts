import type { Catalog } from '../catalog/types';
import type { BackdropSpec, FilterSpec, PaperSpec } from '../renderer/looks';
import {
  supportsPhotoCount,
  type StripDesign
} from '../renderer/strip-spec';
import type { RoomSettings } from './types';

export interface ResolvedRoomLooks {
  design: StripDesign;
  paper: PaperSpec;
  filter: FilterSpec;
  backdrop: BackdropSpec | null;
}

export function designsForCapacity(
  catalog: Catalog,
  capacity: number
): readonly StripDesign[] {
  return catalog.designs.filter((design) =>
    supportsPhotoCount(design, capacity)
  );
}

export function resolveRoomDesign(
  catalog: Catalog,
  settings: RoomSettings,
  capacity: number
): StripDesign {
  const available = designsForCapacity(catalog, capacity);
  const selected = available.find(
    (design) => design.id === settings.design_id
  );
  const fallback = selected ?? available[0];
  if (!fallback) {
    throw new Error('Tidak ada desain strip untuk kapasitas room ini.');
  }
  return fallback;
}

export function resolveRoomLooks(
  catalog: Catalog,
  settings: RoomSettings,
  capacity: number
): ResolvedRoomLooks {
  const design = resolveRoomDesign(catalog, settings, capacity);
  const paper =
    catalog.papers.find((entry) => entry.id === settings.paper_id) ??
    catalog.papers[0];
  const filter =
    catalog.filters.find((entry) => entry.id === settings.filter_id) ??
    catalog.filters[0];
  const backdrop =
    settings.background_id === null
      ? null
      : (catalog.backdrops.find(
          (entry) => entry.id === settings.background_id
        ) ?? null);
  if (!paper || !filter) {
    throw new Error('Katalog look room tidak lengkap.');
  }
  return { design, paper, filter, backdrop };
}

export function nextDesignAfterCapacityChange(
  catalog: Catalog,
  capacity: number,
  currentDesignId: string
): string {
  const available = designsForCapacity(catalog, capacity);
  if (available.some((design) => design.id === currentDesignId)) {
    return currentDesignId;
  }
  return available[0]?.id ?? '';
}
