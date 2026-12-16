<script lang="ts">
  import type { StripDesign, StripPhoto } from '../renderer/strip-spec';
  import { copy } from '../copy/id';
  import DesignThumbnail from './DesignThumbnail.svelte';
  import StripPreview from './StripPreview.svelte';

  interface Props {
    designs: readonly StripDesign[];
    selectedId: string;
    photos: readonly StripPhoto[];
    onselect: (id: string) => void;
  }

  let { designs, selectedId, photos, onselect }: Props = $props();

  const marker = 'S2_SYNTHETIC_MEDIA_MARKER_2f9c';
  const selected = $derived(designs.find((design) => design.id === selectedId) ?? designs[0]);
  const ready = $derived(photos.length >= 3);
  const photoCount = $derived(photos.length === 4 ? 4 : 3);
  const previewLabel = $derived(
    selected
      ? copy.stripPreviewLabel(selected.name, photoCount)
      : copy.stripHeading
  );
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
      {#if selected && ready}
        <StripPreview
          design={selected}
          {photoCount}
          {photos}
          {marker}
          label={previewLabel}
        />
      {:else}
        <div class="empty">
          <p>{copy.stripEmpty}</p>
          <p class="empty-hint">{copy.stripEmptyHint}</p>
        </div>
      {/if}
    </div>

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
  </div>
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
    place-items: center;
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

  @media (min-width: 760px) {
    .studio-body {
      grid-template-columns: minmax(220px, 300px) minmax(0, 1fr);
      align-items: start;
    }
  }
</style>
