<script lang="ts">
  import { copy } from '../copy/id';

  interface Props {
    disabled?: boolean;
    onfiles: (files: File[]) => void;
    onactivated?: () => void;
  }

  let { disabled = false, onfiles, onactivated }: Props = $props();

  let inputEl: HTMLInputElement | undefined = $state();
  let dragging = $state(false);

  function submit(files: FileList | null): void {
    if (!files || files.length === 0) {
      return;
    }
    onfiles(Array.from(files));
  }

  function handleInput(): void {
    submit(inputEl?.files ?? null);
    if (inputEl) {
      inputEl.value = '';
    }
  }

  function handleDrop(event: DragEvent): void {
    event.preventDefault();
    dragging = false;
    submit(event.dataTransfer?.files ?? null);
  }
</script>

<section class="panel" aria-labelledby="upload-heading">
  <h2 id="upload-heading">{copy.uploadTitle}</h2>
  <p class="help">{copy.uploadHelp}</p>

  <div
    class="dropzone"
    class:dragging
    role="group"
    aria-label={copy.uploadTitle}
    ondragover={(event) => {
      event.preventDefault();
      dragging = true;
    }}
    ondragleave={() => (dragging = false)}
    ondrop={handleDrop}
  >
    <button type="button" class="choose" {disabled} onclick={() => inputEl?.click()}>
      {copy.uploadChoose}
    </button>
    <p class="drop">{copy.uploadDrop}</p>
    <input
      bind:this={inputEl}
      type="file"
      accept="image/jpeg,image/png,image/webp"
      multiple
      hidden
      data-testid="upload-input"
      onchange={handleInput}
      onclick={() => onactivated?.()}
    />
  </div>
</section>

<style>
  .panel {
    display: grid;
    gap: var(--space-3);
    padding: var(--space-4);
    background: var(--color-surface-muted);
    border: 1px solid var(--color-line);
    border-radius: var(--radius-lg);
  }

  h2 {
    margin: 0;
    font-size: var(--text-lg);
  }

  .help {
    margin: 0;
    color: var(--color-ink-muted);
    font-size: var(--text-sm);
  }

  .dropzone {
    display: grid;
    justify-items: start;
    gap: var(--space-3);
    padding: var(--space-6);
    background: var(--color-surface);
    border: 1px dashed var(--color-line);
    border-radius: var(--radius-md);
  }

  .dropzone.dragging {
    border-color: var(--color-accent);
    background: var(--color-accent-soft);
  }

  .choose {
    min-height: 44px;
    padding: var(--space-2) var(--space-4);
    border: 1px solid var(--color-accent);
    border-radius: var(--radius-md);
    background: var(--color-accent);
    color: var(--color-accent-ink);
    font-weight: 600;
    cursor: pointer;
  }

  .choose:disabled {
    cursor: not-allowed;
    opacity: 0.6;
  }

  .drop {
    margin: 0;
    color: var(--color-ink-muted);
    font-size: var(--text-sm);
  }
</style>
