<script lang="ts">
  import { copy } from '../copy/id';

  interface Props {
    open: boolean;
    oncancel: () => void;
    onconfirm: () => void;
  }

  let { open, oncancel, onconfirm }: Props = $props();
  let dialogEl: HTMLDialogElement | undefined = $state();

  $effect(() => {
    if (!dialogEl) {
      return;
    }
    if (open && !dialogEl.open) {
      dialogEl.showModal();
    } else if (!open && dialogEl.open) {
      dialogEl.close();
    }
  });
</script>

<dialog
  bind:this={dialogEl}
  aria-labelledby="reset-title"
  oncancel={(event) => {
    event.preventDefault();
    oncancel();
  }}
>
  <h2 id="reset-title">{copy.resetTitle}</h2>
  <p>{copy.resetBody}</p>
  <div class="actions">
    <button type="button" onclick={oncancel}>{copy.resetCancel}</button>
    <button type="button" class="danger" onclick={onconfirm}>{copy.resetConfirm}</button>
  </div>
</dialog>

<style>
  dialog {
    width: min(100% - 2rem, 420px);
    padding: var(--space-6);
    border: 1px solid var(--color-line);
    border-radius: var(--radius-lg);
    background: var(--color-surface);
    color: var(--color-ink);
    box-shadow: var(--shadow-2);
  }

  dialog::backdrop {
    background: rgb(27 26 23 / 48%);
  }

  h2 {
    margin: 0 0 var(--space-2);
    font-size: var(--text-lg);
  }

  p {
    margin: 0 0 var(--space-4);
    color: var(--color-ink-muted);
    font-size: var(--text-sm);
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: var(--space-2);
  }

  button {
    min-height: 44px;
    padding: var(--space-2) var(--space-4);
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
    background: var(--color-danger);
    color: #fff;
  }

  .danger:hover {
    filter: brightness(1.08);
    background: var(--color-danger);
  }
</style>
