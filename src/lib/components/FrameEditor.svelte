<script lang="ts">
  import { copy } from '../copy/id';
  import {
    PAN_MAX,
    PAN_MIN,
    ZOOM_MAX,
    ZOOM_MIN
  } from '../session/frames';
  import type { Frame } from '../session/types';

  interface Props {
    frame: Frame;
    index: number;
    canRetake: boolean;
    onretake: () => void;
    onreplace: (files: File[]) => void;
    ondelete: () => void;
    ontransform: (patch: Partial<Pick<Frame, 'zoom' | 'panX' | 'panY'>>) => void;
  }

  let { frame, index, canRetake, onretake, onreplace, ondelete, ontransform }: Props =
    $props();

  let replaceInput: HTMLInputElement | undefined = $state();

  function handleReplace(): void {
    const files = replaceInput?.files;
    if (files && files.length > 0) {
      onreplace(Array.from(files));
    }
    if (replaceInput) {
      replaceInput.value = '';
    }
  }
</script>

<section class="editor" aria-labelledby="editor-heading">
  <h3 id="editor-heading">{copy.editorTitle(index + 1)}</h3>
  <p class="hint">{copy.transformHint}</p>

  <label class="control">
    <span>{copy.zoomLabel} <strong>{copy.zoomValue(Math.round(frame.zoom * 100))}</strong></span>
    <input
      type="range"
      min={ZOOM_MIN}
      max={ZOOM_MAX}
      step="0.05"
      value={frame.zoom}
      data-testid="zoom"
      oninput={(event) => ontransform({ zoom: Number(event.currentTarget.value) })}
    />
  </label>

  <label class="control">
    <span>{copy.panXLabel} <strong>{Math.round(frame.panX)}%</strong></span>
    <input
      type="range"
      min={PAN_MIN}
      max={PAN_MAX}
      step="1"
      value={frame.panX}
      data-testid="pan-x"
      oninput={(event) => ontransform({ panX: Number(event.currentTarget.value) })}
    />
  </label>

  <label class="control">
    <span>{copy.panYLabel} <strong>{Math.round(frame.panY)}%</strong></span>
    <input
      type="range"
      min={PAN_MIN}
      max={PAN_MAX}
      step="1"
      value={frame.panY}
      data-testid="pan-y"
      oninput={(event) => ontransform({ panY: Number(event.currentTarget.value) })}
    />
  </label>

  <div class="actions">
    {#if canRetake}
      <button type="button" onclick={onretake}>{copy.retake}</button>
    {/if}
    <button type="button" onclick={() => replaceInput?.click()}>{copy.replace}</button>
    <button type="button" class="danger" onclick={ondelete}>{copy.deleteFrame}</button>
  </div>

  <input
    bind:this={replaceInput}
    type="file"
    accept="image/jpeg,image/png,image/webp"
    hidden
    data-testid="replace-input"
    onchange={handleReplace}
  />
</section>

<style>
  .editor {
    display: grid;
    gap: var(--space-3);
    padding: var(--space-4);
    background: var(--color-surface);
    border: 1px solid var(--color-line);
    border-radius: var(--radius-md);
  }

  h3 {
    margin: 0;
    font-size: var(--text-md);
  }

  .hint {
    margin: 0;
    color: var(--color-ink-muted);
    font-size: var(--text-xs);
  }

  .control {
    display: grid;
    gap: var(--space-1);
    font-size: var(--text-sm);
  }

  .control span {
    display: flex;
    justify-content: space-between;
    gap: var(--space-2);
  }

  input[type='range'] {
    width: 100%;
    min-height: 44px;
    accent-color: var(--color-accent);
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }

  button {
    min-height: 44px;
    padding: var(--space-2) var(--space-3);
    border: 1px solid var(--color-accent);
    border-radius: var(--radius-md);
    background: var(--color-surface);
    color: var(--color-accent);
    font-weight: 600;
    cursor: pointer;
  }

  button:hover {
    background: var(--color-accent-soft);
  }

  .danger {
    border-color: var(--color-danger);
    color: var(--color-danger);
  }

  .danger:hover {
    background: #f7e6e6;
  }
</style>
