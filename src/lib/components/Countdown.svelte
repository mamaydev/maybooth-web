<script lang="ts">
  import { copy } from '../copy/id';

  interface Props {
    value: number;
    current: number;
    total: number;
    oncancel: () => void;
  }

  let { value, current, total, oncancel }: Props = $props();
</script>

<div class="countdown" role="status" aria-live="assertive" data-testid="countdown">
  <p class="number">{value === 0 ? copy.countdownSmile : value}</p>
  <p class="progress">{copy.countdownProgress(current, total)}</p>
  <button type="button" class="cancel" onclick={oncancel}>{copy.countdownCancel}</button>
</div>

<style>
  .countdown {
    position: absolute;
    inset: 0;
    display: grid;
    place-content: center;
    justify-items: center;
    gap: var(--space-2);
    padding: var(--space-4);
    background: rgb(27 26 23 / 72%);
    color: #fff;
    text-align: center;
    border-radius: var(--radius-md);
  }

  .number {
    margin: 0;
    font-size: var(--text-3xl, 2.5rem);
    font-weight: 800;
    line-height: 1;
  }

  .progress {
    margin: 0;
    font-size: var(--text-sm);
  }

  .cancel {
    min-height: 44px;
    margin-top: var(--space-2);
    padding: var(--space-2) var(--space-4);
    color: #fff;
    background: transparent;
    border: 1px solid #fff;
    border-radius: var(--radius-md);
    cursor: pointer;
  }

  .cancel:hover {
    background: rgb(255 255 255 / 16%);
  }
</style>
