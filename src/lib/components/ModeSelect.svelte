<script lang="ts">
  import { copy } from '../copy/id';
  import ModeCard from './ModeCard.svelte';

  interface Props {
    onselect: (mode: 'camera' | 'upload' | 'room' | 'flipbook') => void;
    onfeedback: () => void;
  }

  let { onselect, onfeedback }: Props = $props();
</script>

<main class="page">
  <header class="masthead">
    <p class="eyebrow">{copy.appName} · {copy.modeSelectEyebrow}</p>
    <h1>{copy.modeSelectTitle}</h1>
    <p class="intro">{copy.modeSelectIntro}</p>
  </header>

  <section class="modes" aria-label={copy.modeSelectTitle}>
    <ModeCard
      title={copy.modeCameraTitle}
      description={copy.modeCameraDescription}
      onselect={() => onselect('camera')}
    />
    <ModeCard
      title={copy.modeUploadTitle}
      description={copy.modeUploadDescription}
      onselect={() => onselect('upload')}
    />
    <ModeCard
      title={copy.modeRoomTitle}
      description={copy.modeRoomDescription}
      onselect={() => onselect('room')}
    />
    <ModeCard
      title={copy.modeFlipbookTitle}
      description={copy.modeFlipbookDescription}
      onselect={() => onselect('flipbook')}
    />
  </section>

  <aside class="privacy-note" aria-labelledby="privacy-heading">
    <h2 id="privacy-heading">Privasi</h2>
    <p>{copy.modePrivacyNote}</p>
    <p>{copy.modePrivacyRoomNote}</p>
  </aside>

  <footer class="footer">
    <p>{copy.footer}</p>
    <button type="button" class="feedback-link" onclick={onfeedback}>
      {copy.feedbackOpen}
    </button>
  </footer>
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

  .intro {
    margin: 0;
    color: var(--color-ink-muted);
  }

  .modes {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
    gap: var(--space-4);
  }

  .privacy-note {
    padding: var(--space-4);
    border-left: 4px solid var(--color-accent);
    background: var(--color-accent-soft);
    border-radius: var(--radius-md);
  }

  .privacy-note h2 {
    margin: 0 0 var(--space-2);
    font-size: var(--text-md);
  }

  .privacy-note p {
    margin: 0;
    color: var(--color-ink-muted);
    font-size: var(--text-sm);
  }

  .footer {
    display: grid;
    justify-items: center;
    gap: var(--space-2);
  }

  .footer p {
    margin: 0;
    color: var(--color-ink-muted);
    font-size: var(--text-sm);
    text-align: center;
  }

  .feedback-link {
    min-height: 44px;
    padding: var(--space-2) var(--space-4);
    border: 1px solid var(--color-accent);
    border-radius: var(--radius-md);
    background: var(--color-surface);
    color: var(--color-accent);
    font-weight: 600;
    cursor: pointer;
  }

  .feedback-link:hover {
    background: var(--color-accent-soft);
  }
</style>
