<script lang="ts">
  import { onDestroy, tick } from 'svelte';

  interface Props {
    open: boolean;
    title: string;
    body: string;
    confirmLabel: string;
    cancelLabel: string;
    busy?: boolean;
    onconfirm: () => void;
    oncancel: () => void;
  }

  let {
    open,
    title,
    body,
    confirmLabel,
    cancelLabel,
    busy = false,
    onconfirm,
    oncancel
  }: Props = $props();

  let dialogEl: HTMLDialogElement | undefined = $state();
  let dialogOpen = $state(false);
  let previousFocus: HTMLElement | null = null;

  function restoreFocus(): void {
    const target = previousFocus;
    previousFocus = null;
    if (target && document.contains(target)) {
      target.focus();
    }
  }

  function focusableElements(): HTMLElement[] {
    const root = dialogEl;
    if (!root) {
      return [];
    }
    return Array.from(root.querySelectorAll<HTMLElement>('button')).filter(
      (element) =>
        !(element as HTMLButtonElement).disabled &&
        element.getClientRects().length > 0
    );
  }

  function handleKeydown(event: KeyboardEvent): void {
    if (event.key !== 'Tab') {
      return;
    }
    const focusable = focusableElements();
    if (focusable.length === 0) {
      event.preventDefault();
      return;
    }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (!first || !last) {
      return;
    }
    const active = document.activeElement;
    if (!dialogEl?.contains(active)) {
      event.preventDefault();
      first.focus();
      return;
    }
    if (event.shiftKey && active === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  }

  function requestCancel(): void {
    if (!busy) {
      oncancel();
    }
  }

  $effect(() => {
    const el = dialogEl;
    if (!el) {
      return;
    }
    if (open && !el.open) {
      previousFocus =
        document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null;
      dialogOpen = true;
      el.showModal();
      void tick().then(() => {
        if (el.open) {
          el.querySelector<HTMLButtonElement>('[data-testid="room-confirm-cancel"]')?.focus();
        }
      });
    } else if (!open && el.open) {
      el.close();
      dialogOpen = false;
      restoreFocus();
    }
  });

  onDestroy(() => {
    if (dialogEl?.open) {
      dialogEl.close();
    }
  });
</script>

<dialog
  bind:this={dialogEl}
  class="confirm-dialog"
  aria-labelledby="room-confirm-title"
  aria-describedby="room-confirm-body"
  data-testid="room-confirm-dialog"
  oncancel={(event) => {
    event.preventDefault();
    requestCancel();
  }}
  onkeydown={handleKeydown}
>
  {#if dialogOpen}
    <h2 id="room-confirm-title">{title}</h2>
    <p id="room-confirm-body">{body}</p>
    <div class="actions">
      <button
        type="button"
        class="secondary"
        data-testid="room-confirm-cancel"
        disabled={busy}
        onclick={requestCancel}
      >
        {cancelLabel}
      </button>
      <button
        type="button"
        class="danger"
        data-testid="room-confirm-accept"
        disabled={busy}
        onclick={onconfirm}
      >
        {confirmLabel}
      </button>
    </div>
  {/if}
</dialog>

<style>
  .confirm-dialog {
    width: min(100% - 2rem, 460px);
    padding: var(--space-6);
    border: 1px solid var(--color-line);
    border-radius: var(--radius-lg);
    background: var(--color-surface);
    color: var(--color-ink);
    box-shadow: var(--shadow-2);
  }

  .confirm-dialog::backdrop {
    background: rgb(27 26 23 / 48%);
  }

  h2 {
    margin: 0 0 var(--space-3);
    font-size: var(--text-xl);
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

  .actions button {
    min-height: 44px;
    padding: var(--space-2) var(--space-4);
    border-radius: var(--radius-md);
    font-weight: 600;
    cursor: pointer;
  }

  .secondary {
    border: 1px solid var(--color-accent);
    background: var(--color-surface);
    color: var(--color-accent);
  }

  .secondary:hover:not(:disabled) {
    background: var(--color-accent-soft);
  }

  .danger {
    border: 1px solid var(--color-danger);
    background: var(--color-danger);
    color: #fff;
  }

  .danger:hover:not(:disabled) {
    filter: brightness(1.08);
  }

  button:disabled {
    cursor: not-allowed;
    opacity: 0.55;
  }
</style>
