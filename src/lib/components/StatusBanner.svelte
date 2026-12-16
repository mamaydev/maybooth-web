<script lang="ts">
  interface Props {
    tone?: 'info' | 'success' | 'warning' | 'error';
    message: string;
    children?: import('svelte').Snippet;
  }

  let { tone = 'info', message, children }: Props = $props();
</script>

<div
  class="banner {tone}"
  role={tone === 'error' ? 'alert' : 'status'}
  aria-live={tone === 'error' ? 'assertive' : 'polite'}
>
  <p>{message}</p>
  {#if children}
    <div class="actions">
      {@render children()}
    </div>
  {/if}
</div>

<style>
  .banner {
    display: grid;
    gap: var(--space-3);
    padding: var(--space-4);
    border-radius: var(--radius-md);
    border: 1px solid var(--color-line);
    background: var(--color-surface);
    font-size: var(--text-sm);
  }

  .banner p {
    margin: 0;
  }

  .banner.info {
    border-left: 4px solid var(--color-accent);
  }

  .banner.success {
    border-left: 4px solid var(--color-success);
  }

  .banner.warning {
    border-left: 4px solid var(--color-warning);
  }

  .banner.error {
    border-left: 4px solid var(--color-danger);
    color: var(--color-danger);
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
</style>
