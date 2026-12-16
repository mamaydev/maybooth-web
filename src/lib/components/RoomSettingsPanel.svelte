<script lang="ts">
  import type { Catalog } from '../catalog/types';
  import { copy } from '../copy/id';
  import type { BackdropSpec } from '../renderer/looks';
  import type { PhotoCount } from '../renderer/strip-spec';
  import { designsForCapacity } from '../room/settings';
  import {
    ROOM_COUNTDOWNS,
    type RoomCountdown,
    type RoomSettings,
    type RoomSettingsPatch
  } from '../room/types';
  import DesignThumbnail from './DesignThumbnail.svelte';

  interface Props {
    catalog: Catalog;
    capacity: number;
    settings: RoomSettings;
    disabled?: boolean;
    saving?: boolean;
    onchange: (patch: RoomSettingsPatch) => void;
  }

  let {
    catalog,
    capacity,
    settings,
    disabled = false,
    saving = false,
    onchange
  }: Props = $props();

  const photoCount = $derived<PhotoCount>(
    capacity === 2 || capacity === 3 || capacity === 4 ? capacity : 4
  );
  const designs = $derived(designsForCapacity(catalog, capacity));
  const locked = $derived(disabled || saving);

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

<section class="panel" aria-labelledby="room-settings-heading" data-testid="room-settings-panel">
  <div class="head">
    <h2 id="room-settings-heading">{copy.settingsTitle}</h2>
    <p class="hint">{copy.roomSettingsHostNote}</p>
    {#if saving}
      <p class="saving" role="status">{copy.roomSettingsSaving}</p>
    {/if}
  </div>

  <fieldset class="picker" disabled={locked}>
    <legend>{copy.stripDesignLegend}</legend>
    <p class="hint">{copy.roomSettingsDesignHint}</p>
    <div class="designs">
      {#each designs as design (design.id)}
        <button
          type="button"
          class="design"
          aria-pressed={settings.design_id === design.id}
          data-testid={`room-design-${design.id}`}
          onclick={() => onchange({ design_id: design.id })}
        >
          <DesignThumbnail {design} photoCount={photoCount} />
          <span class="name">{design.name}</span>
          {#if design.isNew}
            <span class="badge">{copy.stripDesignNew}</span>
          {/if}
        </button>
      {/each}
    </div>
  </fieldset>

  <fieldset class="picker" disabled={locked}>
    <legend>{copy.stripPaperLegend}</legend>
    <p class="hint">{copy.roomSettingsPaperHint}</p>
    <div class="swatches">
      {#each catalog.papers as paper (paper.id)}
        <button
          type="button"
          class="swatch"
          aria-pressed={settings.paper_id === paper.id}
          aria-label={paper.name}
          title={paper.name}
          data-testid={`room-paper-${paper.id}`}
          onclick={() => onchange({ paper_id: paper.id })}
        >
          <span class="swatch-color" style={`background: ${paper.color};`}></span>
          <span class="name">{paper.name}</span>
        </button>
      {/each}
    </div>
  </fieldset>

  <fieldset class="picker" disabled={locked}>
    <legend>{copy.stripFilterLegend}</legend>
    <p class="hint">{copy.roomSettingsFilterHint}</p>
    <div class="filters">
      {#each catalog.filters as filter (filter.id)}
        <button
          type="button"
          class="filter"
          aria-pressed={settings.filter_id === filter.id}
          data-testid={`room-filter-${filter.id}`}
          onclick={() => onchange({ filter_id: filter.id })}
        >
          {filter.name}
        </button>
      {/each}
    </div>
  </fieldset>

  <fieldset class="picker" disabled={locked}>
    <legend>{copy.stripBackdropLegend}</legend>
    <p class="hint">{copy.roomSettingsBackdropHint}</p>
    <div class="backdrops">
      <button
        type="button"
        class="backdrop"
        aria-pressed={settings.background_id === null}
        data-testid="room-backdrop-off"
        onclick={() => onchange({ background_id: null })}
      >
        <span class="backdrop-preview backdrop-off"></span>
        <span class="name">{copy.roomSettingsBackdropOff}</span>
      </button>
      {#each catalog.backdrops as backdrop (backdrop.id)}
        <button
          type="button"
          class="backdrop"
          aria-pressed={settings.background_id === backdrop.id}
          data-testid={`room-backdrop-${backdrop.id}`}
          onclick={() => onchange({ background_id: backdrop.id })}
        >
          <span class="backdrop-preview" style={backdropStyle(backdrop)}></span>
          <span class="name">{backdrop.name}</span>
        </button>
      {/each}
    </div>
  </fieldset>

  <fieldset class="picker" disabled={locked}>
    <legend>{copy.roomSettingsCountdown}</legend>
    <div class="filters">
      {#each ROOM_COUNTDOWNS as seconds (seconds)}
        <button
          type="button"
          class="filter"
          aria-pressed={settings.countdown_seconds === seconds}
          data-testid={`room-countdown-${seconds}`}
          onclick={() => onchange({ countdown_seconds: seconds as RoomCountdown })}
        >
          {copy.roomSettingsCountdownOption(seconds)}
        </button>
      {/each}
    </div>
  </fieldset>
</section>

<style>
  .panel {
    display: grid;
    gap: var(--space-4);
    padding: var(--space-4);
    background: var(--color-surface);
    border: 1px solid var(--color-line);
    border-radius: var(--radius-lg);
    box-shadow: var(--shadow-1);
  }

  .head {
    display: grid;
    gap: var(--space-1);
  }

  h2 {
    margin: 0;
    font-size: var(--text-lg);
  }

  .picker {
    display: grid;
    gap: var(--space-3);
    min-width: 0;
    margin: 0;
    padding: 0;
    border: 0;
  }

  .picker:disabled {
    opacity: 0.7;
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

  .saving {
    margin: 0;
    color: var(--color-accent);
    font-size: var(--text-sm);
    font-weight: 600;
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

  .design:hover:not(:disabled) {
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

  button:disabled {
    cursor: not-allowed;
  }
</style>
