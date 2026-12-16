<script lang="ts">
  import { copy } from '../copy/id';

  interface Props {
    code: string;
    invitePath?: string;
  }

  let { code, invitePath }: Props = $props();

  let notice = $state('');
  let failed = $state(false);
  let timeout: ReturnType<typeof setTimeout> | undefined;

  async function copyText(value: string, success: string): Promise<void> {
    if (timeout !== undefined) {
      clearTimeout(timeout);
    }
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error('clipboard');
      }
      await navigator.clipboard.writeText(value);
      notice = success;
      failed = false;
    } catch {
      notice = copy.roomCopyFailed;
      failed = true;
    }
    timeout = setTimeout(() => {
      notice = '';
      failed = false;
    }, 4000);
  }

  function inviteUrl(): string | undefined {
    if (!invitePath) {
      return undefined;
    }
    if (typeof location === 'undefined') {
      return invitePath;
    }
    return new URL(invitePath, location.origin).toString();
  }

  function copyCode(): void {
    void copyText(code, copy.roomCopied);
  }

  function copyLink(): void {
    const url = inviteUrl();
    if (url) {
      void copyText(url, copy.roomLinkCopied);
    }
  }
</script>

<section class="code-box" aria-labelledby="room-code-heading" data-testid="room-code-panel">
  <h3 id="room-code-heading">{copy.roomInviteHeading}</h3>
  <p class="code" data-testid="room-code">{code}</p>
  <p class="hint">{copy.roomInviteHint}</p>
  <div class="actions">
    <button type="button" data-testid="room-copy-code" onclick={copyCode}>
      {copy.roomCopyCode}
    </button>
    {#if invitePath}
      <button type="button" data-testid="room-copy-link" onclick={copyLink}>
        {copy.roomCopyLink}
      </button>
    {/if}
  </div>
  {#if notice}
    <p class="notice" role="status" aria-live="polite" data-testid="room-copy-notice" class:failed>
      {notice}
    </p>
  {/if}
</section>

<style>
  .code-box {
    display: grid;
    gap: var(--space-2);
    padding: var(--space-4);
    background: var(--color-accent-soft);
    border: 1px solid var(--color-accent);
    border-radius: var(--radius-md);
  }

  h3 {
    margin: 0;
    font-size: var(--text-sm);
  }

  .code {
    margin: 0;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: var(--text-2xl);
    font-weight: 800;
    letter-spacing: 0.18em;
  }

  .hint {
    margin: 0;
    color: var(--color-ink-muted);
    font-size: var(--text-xs);
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }

  .actions button {
    min-height: 44px;
    padding: var(--space-2) var(--space-3);
    border: 1px solid var(--color-accent);
    border-radius: var(--radius-md);
    background: var(--color-surface);
    color: var(--color-accent);
    font-weight: 600;
    cursor: pointer;
  }

  .actions button:hover {
    background: var(--color-surface-muted);
  }

  .notice {
    margin: 0;
    color: var(--color-success);
    font-size: var(--text-xs);
  }

  .notice.failed {
    color: var(--color-danger);
  }
</style>
