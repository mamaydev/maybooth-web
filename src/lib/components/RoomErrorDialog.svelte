<script lang="ts">
  import { onDestroy, tick } from 'svelte';

  import { copy } from '../copy/id';

  interface Props {
    open: boolean;
    message: string;
    code?: string;
    onclose: () => void;
  }

  let { open, message, code = '', onclose }: Props = $props();

  let dialogEl: HTMLDialogElement | undefined = $state();
  let dialogOpen = $state(false);
  let previousFocus: HTMLElement | null = null;

  function close(): void {
    onclose();
  }

  function handleKeydown(event: KeyboardEvent): void {
    if (event.key !== 'Tab') {
      return;
    }
    const buttons = Array.from(
      dialogEl?.querySelectorAll<HTMLElement>('button') ?? []
    ).filter((element) => element.getClientRects().length > 0);
    if (buttons.length === 0) {
      event.preventDefault();
      return;
    }
    const first = buttons[0];
    const last = buttons[buttons.length - 1];
    if (!first || !last) {
      return;
    }
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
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
          el.querySelector<HTMLButtonElement>('[data-testid="room-error-close"]')?.focus();
        }
      });
    } else if (!open && el.open) {
      el.close();
      dialogOpen = false;
      const target = previousFocus;
      previousFocus = null;
      if (target && document.contains(target)) {
        target.focus();
      }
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
  class="error-dialog"
  role="alertdialog"
  aria-modal="true"
  aria-labelledby="room-error-title"
  aria-describedby="room-error-message"
  data-testid="room-error-dialog"
  data-error-code={code}
  oncancel={(event) => {
    event.preventDefault();
    close();
  }}
  onkeydown={handleKeydown}
>
  {#if dialogOpen}
    <h2 id="room-error-title">{copy.roomFatalTitle}</h2>
    <p id="room-error-message" class="message">{message}</p>
    {#if code}
      <p class="code" data-testid="room-error-code">{copy.roomErrorCode(code)}</p>
    {/if}
    <div class="actions">
      <button
        type="button"
        class="primary"
        data-testid="room-error-close"
        onclick={close}
      >
        {copy.roomTerminalBack}
      </button>
    </div>
  {/if}
</dialog>

<style>
  .error-dialog {
    width: min(100% - 2rem, 480px);
    padding: var(--space-6);
    border: 1px solid var(--color-danger);
    border-radius: var(--radius-lg);
    background: var(--color-surface);
    color: var(--color-ink);
    box-shadow: var(--shadow-2);
  }

  .error-dialog::backdrop {
    background: rgb(27 26 23 / 48%);
  }

  h2 {
    margin: 0 0 var(--space-3);
    font-size: var(--text-xl);
    color: var(--color-danger);
  }

  .message {
    margin: 0 0 var(--space-2);
    font-size: var(--text-sm);
  }

  .code {
    margin: 0 0 var(--space-4);
    color: var(--color-ink-muted);
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: var(--text-xs);
  }

  .actions {
    display: flex;
    justify-content: flex-end;
  }

  .primary {
    min-height: 44px;
    padding: var(--space-2) var(--space-4);
    border: 1px solid var(--color-accent);
    border-radius: var(--radius-md);
    background: var(--color-accent);
    color: var(--color-accent-ink);
    font-weight: 600;
    cursor: pointer;
  }

  .primary:hover {
    filter: brightness(1.08);
  }
</style>
