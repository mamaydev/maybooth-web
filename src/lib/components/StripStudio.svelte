<script lang="ts">
  import type { BackdropSpec, FilterSpec, PaperSpec } from '../renderer/looks';
  import type { StripDesign, StripPhoto } from '../renderer/strip-spec';
  import type {
    StripPreviewState,
    StripRenderSource
  } from '../renderer/strip-source';
  import { copy } from '../copy/id';
  import DesignThumbnail from './DesignThumbnail.svelte';
  import ResultDialog from './ResultDialog.svelte';
  import StripPreview from './StripPreview.svelte';

  interface Props {
    designs: readonly StripDesign[];
    selectedId: string;
    photos: readonly StripPhoto[];
    papers: readonly PaperSpec[];
    filters: readonly FilterSpec[];
    backdrops: readonly BackdropSpec[];
    selectedPaperId: string | null;
    selectedFilterId: string;
    selectedBackdropId: string | null;
    onselect: (id: string) => void;
    onselectpaper: (id: string | null) => void;
    onselectfilter: (id: string) => void;
    onselectbackdrop: (id: string | null) => void;
  }

  let {
    designs,
    selectedId,
    photos,
    papers,
    filters,
    backdrops,
    selectedPaperId,
    selectedFilterId,
    selectedBackdropId,
    onselect,
    onselectpaper,
    onselectfilter,
    onselectbackdrop
  }: Props = $props();

  let previewReady = $state(false);
  let previewSource = $state.raw<StripRenderSource | null>(null);
  let resultOpen = $state(false);

  const marker = 'S3_SYNTHETIC_MEDIA_MARKER_4c1e';
  const selected = $derived(designs.find((design) => design.id === selectedId) ?? designs[0]);
  const selectedPaper = $derived(
    selectedPaperId === null
      ? null
      : (papers.find((paper) => paper.id === selectedPaperId) ?? null)
  );
  const selectedFilter = $derived(
    filters.find((filter) => filter.id === selectedFilterId) ?? filters[0]
  );
  const selectedBackdrop = $derived(
    selectedBackdropId === null
      ? null
      : (backdrops.find((backdrop) => backdrop.id === selectedBackdropId) ?? null)
  );
  const ready = $derived(photos.length >= 3);
  const photoCount = $derived(photos.length === 4 ? 4 : 3);
  const previewLabel = $derived(
    selected
      ? copy.stripPreviewLabel(selected.name, photoCount)
      : copy.stripHeading
  );

  function handlePreviewState(state: StripPreviewState): void {
    previewReady = state.ready;
    previewSource = state.source;
  }

  function openResult(): void {
    if (!ready || !previewReady || !previewSource) {
      return;
    }
    resultOpen = true;
  }

  function backdropStyle(backdrop: BackdropSpec): string {
    const [first, second] = backdrop.colors;
    if (backdrop.kind === 'gradient') {
      return `background: linear-gradient(${backdrop.angle ?? 90}deg, ${first}, ${second});`;
    }
    if (backdrop.pattern === 'wood') {
      return `background-color: ${first}; background-image: repeating-linear-gradient(0deg, ${second} 0 2px, transparent 2px 9px);`;
    }
    if (backdrop.pattern === 'linen') {
      return `background-color: ${first}; background-image: repeating-linear-gradient(0deg, ${second} 0 1px, transparent 1px 7px), repeating-linear-gradient(90deg, ${second} 0 1px, transparent 1px 7px);`;
    }
    return `background-color: ${first}; background-image: repeating-linear-gradient(0deg, transparent 0 10px, ${second} 10px 12px), repeating-linear-gradient(90deg, transparent 0 22px, ${second} 22px 24px);`;
  }
</script>

<section class="studio" aria-labelledby="strip-heading" data-testid="strip-studio">
  <header class="studio-head">
    <div>
      <h2 id="strip-heading">{copy.stripHeading}</h2>
      <p>{copy.stripIntro}</p>
    </div>
    {#if ready && selected}
      <p class="status" role="status">{copy.stripStatus(selected.name, photoCount)}</p>
    {/if}
  </header>

  <div class="studio-body">
    <div class="preview-col">
      {#if selected && selectedFilter && ready}
        <StripPreview
          design={selected}
          {photoCount}
          {photos}
          {marker}
          label={previewLabel}
          paper={selectedPaper}
          filter={selectedFilter}
          backdrop={selectedBackdrop}
          onstate={handlePreviewState}
        />
        <button
          type="button"
          class="open-result"
          disabled={!previewReady || !previewSource}
          data-testid="open-result"
          onclick={openResult}
        >
          {copy.resultOpen}
        </button>
      {:else}
        <div class="empty">
          <p>{copy.stripEmpty}</p>
          <p class="empty-hint">{copy.stripEmptyHint}</p>
        </div>
      {/if}
    </div>

    <div class="controls">
      <fieldset class="picker" data-testid="design-picker">
        <legend>{copy.stripDesignLegend}</legend>
        <p class="hint">{copy.stripDesignHint}</p>
        <div class="designs">
          {#each designs as design (design.id)}
            <button
              type="button"
              class="design"
              aria-pressed={selectedId === design.id}
              data-testid={`design-${design.id}`}
              onclick={() => onselect(design.id)}
            >
              <DesignThumbnail {design} />
              <span class="name">{design.name}</span>
              {#if design.isNew}
                <span class="badge">{copy.stripDesignNew}</span>
              {/if}
            </button>
          {/each}
        </div>
      </fieldset>

      <fieldset class="picker" data-testid="paper-picker">
        <legend>{copy.stripPaperLegend}</legend>
        <p class="hint">{copy.stripPaperHint}</p>
        <div class="swatches">
          <button
            type="button"
            class="swatch"
            aria-pressed={selectedPaperId === null}
            aria-label={copy.stripPaperDefault}
            title={copy.stripPaperDefault}
            data-testid="paper-default"
            onclick={() => onselectpaper(null)}
          >
            <span class="swatch-color swatch-default"></span>
            <span class="name">{copy.stripPaperDefault}</span>
          </button>
          {#each papers as paper (paper.id)}
            <button
              type="button"
              class="swatch"
              aria-pressed={selectedPaperId === paper.id}
              aria-label={paper.name}
              title={paper.name}
              data-testid={`paper-${paper.id}`}
              onclick={() => onselectpaper(paper.id)}
            >
              <span class="swatch-color" style={`background: ${paper.color};`}></span>
              <span class="name">{paper.name}</span>
            </button>
          {/each}
        </div>
      </fieldset>

      <fieldset class="picker" data-testid="filter-picker">
        <legend>{copy.stripFilterLegend}</legend>
        <p class="hint">{copy.stripFilterHint}</p>
        <div class="filters">
          {#each filters as filter (filter.id)}
            <button
              type="button"
              class="filter"
              aria-pressed={selectedFilterId === filter.id}
              data-testid={`filter-${filter.id}`}
              onclick={() => onselectfilter(filter.id)}
            >
              {filter.name}
            </button>
          {/each}
        </div>
      </fieldset>

      <fieldset class="picker" data-testid="backdrop-picker">
        <legend>{copy.stripBackdropLegend}</legend>
        <p class="hint">{copy.stripBackdropHint}</p>
        <div class="backdrops">
          <button
            type="button"
            class="backdrop"
            aria-pressed={selectedBackdropId === null}
            data-testid="backdrop-off"
            onclick={() => onselectbackdrop(null)}
          >
            <span class="backdrop-preview backdrop-off"></span>
            <span class="name">{copy.stripBackdropOff}</span>
          </button>
          {#each backdrops as backdrop (backdrop.id)}
            <button
              type="button"
              class="backdrop"
              aria-pressed={selectedBackdropId === backdrop.id}
              data-testid={`backdrop-${backdrop.id}`}
              onclick={() => onselectbackdrop(backdrop.id)}
            >
              <span class="backdrop-preview" style={backdropStyle(backdrop)}></span>
              <span class="name">{backdrop.name}</span>
            </button>
          {/each}
        </div>
      </fieldset>
    </div>
  </div>

  <ResultDialog
    open={resultOpen}
    source={previewSource}
    onclose={() => (resultOpen = false)}
  />
</section>

<style>
  .studio {
    display: grid;
    gap: var(--space-4);
    padding: var(--space-4);
    background: var(--color-surface);
    border: 1px solid var(--color-line);
    border-radius: var(--radius-lg);
    box-shadow: var(--shadow-1);
  }

  .studio-head {
    display: flex;
    flex-wrap: wrap;
    align-items: start;
    justify-content: space-between;
    gap: var(--space-2);
  }

  .studio-head h2 {
    margin: 0 0 var(--space-1);
    font-size: var(--text-lg);
  }

  .studio-head p {
    margin: 0;
    color: var(--color-ink-muted);
    font-size: var(--text-sm);
  }

  .status {
    padding: var(--space-1) var(--space-3);
    color: var(--color-accent);
    background: var(--color-accent-soft);
    border-radius: 999px;
    font-size: var(--text-xs);
    font-weight: 600;
  }

  .studio-body {
    display: grid;
    gap: var(--space-6);
  }

  .preview-col {
    display: grid;
    justify-items: center;
    align-content: start;
    gap: var(--space-3);
  }

  .open-result {
    min-height: 44px;
    padding: var(--space-2) var(--space-4);
    border: 1px solid var(--color-accent);
    border-radius: var(--radius-md);
    background: var(--color-accent);
    color: var(--color-accent-ink);
    font-weight: 600;
    cursor: pointer;
  }

  .open-result:hover:not(:disabled) {
    filter: brightness(1.08);
  }

  .open-result:disabled {
    cursor: not-allowed;
    opacity: 0.55;
  }

  .empty {
    display: grid;
    place-content: center;
    gap: var(--space-2);
    width: min(100%, 300px);
    aspect-ratio: 1 / 3;
    padding: var(--space-6);
    text-align: center;
    background: var(--color-surface-muted);
    border: 1px dashed var(--color-line);
    border-radius: var(--radius-md);
  }

  .empty p {
    margin: 0;
    color: var(--color-ink-muted);
    font-size: var(--text-sm);
  }

  .empty .empty-hint {
    font-size: var(--text-xs);
  }

  .controls {
    display: grid;
    gap: var(--space-5);
    min-width: 0;
  }

  .picker {
    display: grid;
    gap: var(--space-3);
    min-width: 0;
    margin: 0;
    padding: 0;
    border: 0;
  }

  legend {
    padding: 0;
    font-size: var(--text-sm);
    font-weight: 600;
  }

  .hint {
    margin: 0;
    color: var(--color-ink-muted);
    font-size: var(--text-xs);
  }

  .designs {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(86px, 1fr));
    gap: var(--space-3);
  }

  .design {
    position: relative;
    display: grid;
    gap: var(--space-2);
    min-height: 44px;
    padding: var(--space-2);
    text-align: left;
    background: var(--color-surface);
    color: var(--color-ink);
    border: 1px solid var(--color-line);
    border-radius: var(--radius-md);
    cursor: pointer;
  }

  .design:hover {
    border-color: var(--color-accent);
  }

  .design[aria-pressed='true'] {
    border-color: var(--color-accent);
    box-shadow: 0 0 0 2px var(--color-accent-soft);
  }

  .name {
    font-size: var(--text-xs);
    font-weight: 600;
    line-height: 1.3;
  }

  .badge {
    justify-self: start;
    padding: 0 var(--space-2);
    color: var(--color-accent-ink);
    background: var(--color-accent);
    border-radius: 999px;
    font-size: 0.65rem;
    font-weight: 700;
    letter-spacing: 0.02em;
  }

  .swatches {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-3);
  }

  .swatch {
    display: grid;
    gap: var(--space-1);
    justify-items: center;
    min-width: 72px;
    min-height: 44px;
    padding: var(--space-1);
    background: var(--color-surface);
    color: var(--color-ink);
    border: 1px solid var(--color-line);
    border-radius: var(--radius-md);
    cursor: pointer;
  }

  .swatch[aria-pressed='true'] {
    border-color: var(--color-accent);
    box-shadow: 0 0 0 2px var(--color-accent-soft);
  }

  .swatch-color {
    display: block;
    width: 44px;
    height: 32px;
    border: 1px solid var(--color-line);
    border-radius: var(--radius-sm);
  }

  .swatch-default {
    background:
      linear-gradient(135deg, transparent 46%, var(--color-line) 46% 54%, transparent 54%),
      var(--color-surface-muted);
  }

  .filters {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }

  .filter {
    min-height: 44px;
    padding: var(--space-1) var(--space-3);
    background: var(--color-surface);
    color: var(--color-ink);
    border: 1px solid var(--color-line);
    border-radius: 999px;
    font-size: var(--text-sm);
    cursor: pointer;
  }

  .filter[aria-pressed='true'] {
    color: var(--color-accent-ink);
    background: var(--color-accent);
    border-color: var(--color-accent);
  }

  .backdrops {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(92px, 1fr));
    gap: var(--space-3);
  }

  .backdrop {
    display: grid;
    gap: var(--space-1);
    min-height: 44px;
    padding: var(--space-1);
    text-align: left;
    background: var(--color-surface);
    color: var(--color-ink);
    border: 1px solid var(--color-line);
    border-radius: var(--radius-md);
    cursor: pointer;
  }

  .backdrop[aria-pressed='true'] {
    border-color: var(--color-accent);
    box-shadow: 0 0 0 2px var(--color-accent-soft);
  }

  .backdrop-preview {
    display: block;
    height: 48px;
    border: 1px solid var(--color-line);
    border-radius: var(--radius-sm);
  }

  .backdrop-off {
    background:
      linear-gradient(45deg, transparent 46%, var(--color-line) 46% 54%, transparent 54%),
      var(--color-surface-muted);
  }

  @media (min-width: 760px) {
    .studio-body {
      grid-template-columns: minmax(220px, 300px) minmax(0, 1fr);
      align-items: start;
    }
  }
</style>
