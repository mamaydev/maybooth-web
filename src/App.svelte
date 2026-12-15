<script lang="ts">
  import StripPreview from './lib/components/StripPreview.svelte';
  import { copy } from './lib/copy/id';
  import privacyFixture from './lib/fixtures/s0-privacy.json';
  import offsetFixture from './lib/fixtures/s0-strip-offset.json';
  import initialFixture from './lib/fixtures/s0-strip.json';
  import sourceFixture from './lib/fixtures/s0-sources.json';
  import type { StripSources, StripSpec } from './lib/renderer/render-strip';

  const variants: ReadonlyArray<{ label: string; spec: StripSpec }> = [
    { label: copy.initialVariant, spec: initialFixture as StripSpec },
    { label: copy.offsetVariant, spec: offsetFixture as StripSpec }
  ];

  const sources = sourceFixture as StripSources;
  const marker = privacyFixture.marker;

  let activeIndex = $state(0);
  const active = $derived(variants[activeIndex]);

  const status = $derived(
    active
      ? copy.statusTemplate(active.spec.id, active.spec.canvas.width, active.spec.canvas.height)
      : copy.statusIdle
  );
</script>

<svelte:head>
  <title>{copy.appName} — {copy.demoTitle}</title>
</svelte:head>

<main class="page">
  <header class="masthead">
    <p class="eyebrow">{copy.appName} · {copy.demoEyebrow}</p>
    <h1>{copy.demoTitle}</h1>
    <p class="intro">{copy.demoIntro}</p>
  </header>

  <section class="panel preview-panel" aria-labelledby="preview-heading">
    <h2 id="preview-heading">{copy.previewTitle}</h2>
    {#if active}
      <StripPreview spec={active.spec} {sources} {marker} />
    {/if}
  </section>

  <section class="panel" aria-labelledby="controls-heading">
    <h2 id="controls-heading">{copy.controlsTitle}</h2>
    <p class="help">{copy.controlsHelp}</p>

    <div class="actions" role="group" aria-label={copy.controlsTitle}>
      {#each variants as variant, index (variant.spec.id)}
        <button
          type="button"
          aria-pressed={activeIndex === index}
          onclick={() => (activeIndex = index)}
        >
          {variant.label}
        </button>
      {/each}
    </div>

    <p class="status" aria-live="polite" data-testid="render-status">{status}</p>

    {#if active}
      <dl class="details">
        <div>
          <dt>{copy.labelTemplate}</dt>
          <dd><code>{active.spec.id}</code></dd>
        </div>
        <div>
          <dt>{copy.labelCanvas}</dt>
          <dd>{active.spec.canvas.width} × {active.spec.canvas.height}</dd>
        </div>
        <div>
          <dt>{copy.labelSlots}</dt>
          <dd>{active.spec.slots.length}</dd>
        </div>
        <div>
          <dt>{copy.labelMarker}</dt>
          <dd><code>{marker}</code></dd>
        </div>
      </dl>
    {/if}
  </section>

  <aside class="panel privacy" aria-labelledby="privacy-heading">
    <h2 id="privacy-heading">{copy.privacyTitle}</h2>
    <p>{copy.privacyBody}</p>
  </aside>

  <footer class="footer">{copy.footer}</footer>
</main>

<style>
  .page {
    width: min(100% - 2rem, 960px);
    margin: 0 auto;
    padding: var(--space-8) 0 var(--space-6);
    display: grid;
    gap: var(--space-6);
  }

  .masthead {
    display: grid;
    gap: var(--space-2);
  }

  .eyebrow {
    margin: 0;
    color: var(--color-accent);
    font-size: var(--text-sm);
    font-weight: 600;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }

  h1 {
    margin: 0;
    font-size: var(--text-2xl);
    line-height: 1.15;
  }

  h2 {
    margin: 0 0 var(--space-3);
    font-size: var(--text-lg);
  }

  .intro,
  .help,
  .footer {
    margin: 0;
    color: var(--color-ink-muted);
  }

  .panel {
    padding: var(--space-6);
    background: var(--color-surface);
    border: 1px solid var(--color-line);
    border-radius: var(--radius-lg);
    box-shadow: var(--shadow-1);
  }

  .preview-panel {
    background: var(--color-surface-muted);
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-3);
    margin-top: var(--space-4);
  }

  button {
    min-height: 44px;
    padding: var(--space-2) var(--space-4);
    border: 1px solid var(--color-accent);
    border-radius: var(--radius-md);
    background: var(--color-surface);
    color: var(--color-accent);
    font-size: var(--text-md);
    font-weight: 600;
    cursor: pointer;
    transition:
      background-color var(--motion-fast) ease,
      color var(--motion-fast) ease;
  }

  button:hover {
    background: var(--color-accent-soft);
  }

  button[aria-pressed='true'] {
    background: var(--color-accent);
    color: var(--color-accent-ink);
  }

  .status {
    margin: var(--space-4) 0 0;
    font-size: var(--text-sm);
    color: var(--color-ink-muted);
  }

  .details {
    display: grid;
    gap: var(--space-2);
    margin: var(--space-4) 0 0;
    padding-top: var(--space-4);
    border-top: 1px solid var(--color-line);
    font-size: var(--text-sm);
  }

  .details div {
    display: flex;
    justify-content: space-between;
    gap: var(--space-4);
  }

  dt {
    color: var(--color-ink-muted);
  }

  dd {
    margin: 0;
    text-align: right;
    overflow-wrap: anywhere;
  }

  code {
    font-size: 0.9em;
  }

  .privacy {
    border-left: 4px solid var(--color-accent);
  }

  .footer {
    font-size: var(--text-sm);
    text-align: center;
  }

  @media (min-width: 900px) {
    .page {
      grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    }

    .masthead,
    .preview-panel,
    .footer {
      grid-column: 1 / -1;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    button {
      transition: none;
    }
  }
</style>
