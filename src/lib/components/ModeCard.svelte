<script lang="ts">
  interface Props {
    title: string;
    description: string;
    status?: string;
    disabled?: boolean;
    onselect?: () => void;
  }

  let { title, description, status, disabled = false, onselect }: Props = $props();
</script>

<button
  type="button"
  class="mode-card"
  {disabled}
  aria-label={status ? `${title} — ${status}` : title}
  onclick={() => onselect?.()}
>
  <span class="title">{title}</span>
  <span class="description">{description}</span>
  {#if status}
    <span class="status">{status}</span>
  {/if}
</button>

<style>
  .mode-card {
    display: grid;
    gap: var(--space-2);
    width: 100%;
    min-height: 150px;
    padding: var(--space-6);
    text-align: left;
    background: var(--color-surface);
    color: var(--color-ink);
    border: 1px solid var(--color-line);
    border-radius: var(--radius-lg);
    box-shadow: var(--shadow-1);
    cursor: pointer;
    transition:
      border-color var(--motion-fast) ease,
      box-shadow var(--motion-fast) ease,
      transform var(--motion-fast) ease;
  }

  .mode-card:hover:not(:disabled) {
    border-color: var(--color-accent);
    box-shadow: var(--shadow-2);
    transform: translateY(-2px);
  }

  .mode-card:disabled {
    cursor: not-allowed;
    background: var(--color-surface-muted);
    color: var(--color-ink-muted);
  }

  .title {
    font-size: var(--text-lg);
    font-weight: 700;
  }

  .description {
    font-size: var(--text-sm);
    color: var(--color-ink-muted);
    line-height: 1.5;
  }

  .status {
    align-self: end;
    justify-self: start;
    margin-top: var(--space-2);
    padding: var(--space-1) var(--space-3);
    font-size: var(--text-xs);
    font-weight: 600;
    color: var(--color-warning);
    background: var(--color-surface);
    border: 1px solid var(--color-warning);
    border-radius: 999px;
  }

  @media (prefers-reduced-motion: reduce) {
    .mode-card {
      transition: none;
    }
  }
</style>
