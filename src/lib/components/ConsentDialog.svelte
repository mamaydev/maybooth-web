<script lang="ts">
  import { onDestroy, tick } from 'svelte';

  import { copy } from '../copy/id';

  interface Props {
    open: boolean;
    policyVersion: string;
    renew?: boolean;
    submitting?: boolean;
    onaccept: () => void;
    oncancel: () => void;
  }

  let {
    open,
    policyVersion,
    renew = false,
    submitting = false,
    onaccept,
    oncancel
  }: Props = $props();

  let dialogEl: HTMLDialogElement | undefined = $state();
  let dialogOpen = $state(false);
  let previousFocus: HTMLElement | null = null;

  const title = $derived(
    renew ? copy.roomConsentRenewTitle : copy.roomConsentTitle
  );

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
    const candidates = root.querySelectorAll<HTMLElement>('button, [href]');
    return Array.from(candidates).filter(
      (element) =>
        !(element as HTMLButtonElement).disabled &&
        element.tabIndex >= 0 &&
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
    if (event.shiftKey) {
      if (active === first) {
        event.preventDefault();
        last.focus();
      }
      return;
    }
    if (active === last) {
      event.preventDefault();
      first.focus();
    }
  }

  function requestCancel(): void {
    if (submitting) {
      return;
    }
    oncancel();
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
          el.querySelector<HTMLButtonElement>('[data-testid="consent-accept"]')?.focus();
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
  class="consent-dialog"
  aria-labelledby="consent-title"
  aria-describedby="consent-description"
  data-testid="consent-dialog"
  data-policy-version={policyVersion}
  oncancel={(event) => {
    event.preventDefault();
    requestCancel();
  }}
  onkeydown={handleKeydown}
>
  {#if dialogOpen}
    <h2 id="consent-title">{title}</h2>
    {#if renew}
      <p id="consent-description" class="lead">{copy.roomConsentRenewIntro}</p>
    {:else}
      <p id="consent-description" class="lead">{copy.roomConsentPurpose}</p>
    {/if}
    <ul class="points">
      <li>{copy.roomConsentPurpose}</li>
      <li>{copy.roomConsentRoute}</li>
      <li>{copy.roomConsentRecipients}</li>
      <li>{copy.roomConsentRetention}</li>
      <li>{copy.roomConsentAge}</li>
    </ul>
    <div class="actions">
      <button
        type="button"
        class="secondary"
        data-testid="consent-cancel"
        disabled={submitting}
        onclick={requestCancel}
      >
        {copy.roomConsentCancel}
      </button>
      <button
        type="button"
        class="primary"
        data-testid="consent-accept"
        disabled={submitting}
        onclick={onaccept}
      >
        {submitting ? copy.roomConsentSubmitting : copy.roomConsentAccept}
      </button>
    </div>
  {/if}
</dialog>

<style>
  .consent-dialog {
    width: min(100% - 2rem, 560px);
    max-height: min(100dvh - 2rem, 760px);
    padding: var(--space-6);
    border: 1px solid var(--color-line);
    border-radius: var(--radius-lg);
    background: var(--color-surface);
    color: var(--color-ink);
    box-shadow: var(--shadow-2);
    overflow: auto;
    overscroll-behavior: contain;
  }

  .consent-dialog::backdrop {
    background: rgb(27 26 23 / 48%);
  }

  h2 {
    margin: 0 0 var(--space-3);
    font-size: var(--text-xl);
  }

  .lead {
    margin: 0 0 var(--space-3);
    color: var(--color-ink);
    font-size: var(--text-sm);
    font-weight: 600;
  }

  .points {
    display: grid;
    gap: var(--space-2);
    margin: 0 0 var(--space-4);
    padding-left: var(--space-4);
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

  .primary {
    border: 1px solid var(--color-accent);
    background: var(--color-accent);
    color: var(--color-accent-ink);
  }

  .primary:hover:not(:disabled) {
    filter: brightness(1.08);
  }

  .secondary {
    border: 1px solid var(--color-accent);
    background: var(--color-surface);
    color: var(--color-accent);
  }

  .secondary:hover:not(:disabled) {
    background: var(--color-accent-soft);
  }

  button:disabled {
    cursor: not-allowed;
    opacity: 0.55;
  }

  @media (max-width: 560px) {
    .consent-dialog {
      padding: var(--space-4);
    }
  }
</style>
