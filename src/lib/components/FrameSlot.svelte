<script lang="ts">
  import { copy } from '../copy/id';
  import { frameTransformStyle } from '../session/frames';
  import type { Frame } from '../session/types';

  interface Props {
    frame?: Frame;
    index: number;
    selected: boolean;
    onselect: () => void;
  }

  let { frame, index, selected, onselect }: Props = $props();
</script>

<button
  type="button"
  class="slot"
  class:filled={Boolean(frame)}
  aria-pressed={selected}
  aria-label={`${copy.frameLabel(index + 1)}${frame ? '' : ` — ${copy.frameEmpty}`}`}
  onclick={onselect}
  data-testid={`frame-${index}`}
  data-filled={frame ? 'true' : 'false'}
>
  <span class="label">{copy.frameLabel(index + 1)}</span>
  {#if frame}
    <span class="image-wrap">
      <img
        src={frame.url}
        alt={copy.frameAlt(index + 1)}
        style:transform={frameTransformStyle(frame)}
      />
    </span>
    <span class="meta">{frame.name}</span>
  {:else}
    <span class="empty">{copy.frameEmpty}</span>
  {/if}
</button>

<style>
  .slot {
    display: grid;
    grid-template-rows: auto 1fr auto;
    gap: var(--space-2);
    min-height: 180px;
    padding: var(--space-3);
    text-align: left;
    background: var(--color-surface);
    color: var(--color-ink);
    border: 1px solid var(--color-line);
    border-radius: var(--radius-md);
    cursor: pointer;
  }

  .slot[aria-pressed='true'] {
    border-color: var(--color-accent);
    box-shadow: 0 0 0 2px var(--color-accent-soft);
  }

  .label {
    font-size: var(--text-sm);
    font-weight: 600;
  }

  .image-wrap {
    display: block;
    overflow: hidden;
    min-height: 120px;
    background: var(--color-surface-muted);
    border-radius: var(--radius-sm);
  }

  img {
    display: block;
    width: 100%;
    height: 100%;
    min-height: 120px;
    object-fit: cover;
    transform-origin: center;
  }

  .empty {
    display: grid;
    place-items: center;
    min-height: 120px;
    color: var(--color-ink-muted);
    font-size: var(--text-sm);
    border: 1px dashed var(--color-line);
    border-radius: var(--radius-sm);
  }

  .meta {
    overflow: hidden;
    color: var(--color-ink-muted);
    font-size: var(--text-xs);
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
