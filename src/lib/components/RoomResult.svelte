<script lang="ts">
  import { onDestroy, untrack } from 'svelte';

  import type { Catalog } from '../catalog/types';
  import { copy } from '../copy/id';
  import { isAbortError } from '../export/abort';
  import { triggerDownload } from '../export/share';
  import { fetchFrameContent } from '../room/api';
  import {
    composeRoomStrip,
    type RoomCompositeProgress,
    type RoomCompositeResult
  } from '../room/composite';
  import { describeRoomError } from '../room/error-messages';
  import { isRoomApiError, isTerminalRoomCode } from '../room/errors';
  import { framesInMemberOrder } from '../room/state';
  import type { RoomSnapshot } from '../room/types';
  import StatusBanner from './StatusBanner.svelte';

  interface Props {
    snapshot: RoomSnapshot;
    catalog: Catalog;
    roomId: string;
    token: string;
    onterminal?: (error: unknown) => void;
  }

  let { snapshot, catalog, roomId, token, onterminal }: Props = $props();

  type ResultStatus = 'loading' | 'ready' | 'error';

  let status = $state<ResultStatus>('loading');
  let progressLabel = $state<string>(copy.roomResultLoading);
  let result = $state.raw<RoomCompositeResult | null>(null);
  let previewUrl = $state('');
  let errorMessage = $state('');
  let errorCode = $state('');
  let terminalError = $state(false);
  let downloadFailed = $state(false);

  let controller: AbortController | null = null;
  let runId = 0;

  const signature = $derived.by(() => {
    const room = snapshot.room;
    const settings = room.settings;
    const frames = framesInMemberOrder(snapshot)
      .map((frame) => frame.id)
      .join(',');
    return [
      room.id,
      room.capacity,
      settings.design_id,
      settings.paper_id,
      settings.filter_id,
      settings.background_id ?? '',
      frames
    ].join('|');
  });

  function releasePreview(): void {
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
      previewUrl = '';
    }
  }

  function cancelCompose(): void {
    controller?.abort();
    controller = null;
  }

  function progressText(progress: RoomCompositeProgress): string {
    if (progress.phase === 'encode') {
      return copy.roomResultEncoding;
    }
    return copy.roomResultComposing(progress.done, progress.total);
  }

  async function startCompose(): Promise<void> {
    cancelCompose();
    const run = ++runId;
    const localController = new AbortController();
    controller = localController;

    status = 'loading';
    progressLabel = copy.roomResultLoading;
    errorMessage = '';
    errorCode = '';
    terminalError = false;
    downloadFailed = false;
    result = null;
    releasePreview();

    try {
      const composite = await composeRoomStrip({
        snapshot,
        catalog,
        loadFrame: (frame, signal) =>
          fetchFrameContent(roomId, frame.id, token, { signal }),
        signal: localController.signal,
        onProgress: (progress) => {
          if (run !== runId) {
            return;
          }
          progressLabel = progressText(progress);
        }
      });
      if (run !== runId) {
        return;
      }
      const url = URL.createObjectURL(composite.blob);
      previewUrl = url;
      result = composite;
      status = 'ready';
      progressLabel = '';
    } catch (error) {
      if (run !== runId || isAbortError(error)) {
        return;
      }
      const described = describeRoomError(error);
      errorMessage = described.message;
      errorCode = described.code;
      status = 'error';
      progressLabel = '';
      if (isRoomApiError(error) && isTerminalRoomCode(error.code)) {
        terminalError = true;
        onterminal?.(error);
      }
    }
  }

  function download(): void {
    if (!result) {
      return;
    }
    downloadFailed = false;
    const ok = triggerDownload(result.blob, result.fileName);
    if (!ok) {
      downloadFailed = true;
    }
  }

  function retry(): void {
    void startCompose();
  }

  $effect(() => {
    const currentSignature = signature;
    if (!currentSignature) {
      return;
    }
    untrack(() => {
      void startCompose();
    });
    return () => {
      runId += 1;
      cancelCompose();
    };
  });

  onDestroy(() => {
    runId += 1;
    cancelCompose();
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
    }
  });
</script>

<section class="result" aria-labelledby="room-result-heading" data-testid="room-result">
  <header class="head">
    <h2 id="room-result-heading">{copy.roomResultTitle}</h2>
    <p class="intro">{copy.roomResultIntro}</p>
  </header>

  {#if status === 'loading'}
    <div class="loading" role="status" aria-live="polite">
      <p data-testid="room-result-progress">{progressLabel}</p>
    </div>
  {:else if status === 'error'}
    <StatusBanner tone="error" message={errorMessage || copy.roomResultFailed}>
      {#if errorCode}
        <p class="code" data-testid="room-result-error-code">
          {copy.roomErrorCode(errorCode)}
        </p>
      {/if}
      {#if !terminalError}
        <button
          type="button"
          class="secondary"
          data-testid="room-result-retry"
          onclick={retry}
        >
          {copy.roomResultRetry}
        </button>
      {/if}
    </StatusBanner>
  {:else if result}
    <div class="preview-frame">
      <img
        src={previewUrl}
        alt={copy.roomResultPreviewAlt(result.designName, result.photoCount)}
        width="900"
        height="2700"
        data-testid="room-result-preview"
      />
    </div>
    <p class="meta" data-testid="room-result-meta">
      {copy.roomResultMeta(result.designName, result.photoCount)}
    </p>
    <div class="actions">
      <button
        type="button"
        class="primary"
        data-testid="room-download"
        onclick={download}
      >
        {copy.roomDownloadHd}
      </button>
    </div>
    {#if downloadFailed}
      <div class="download-error" role="alert" data-testid="room-download-error">
        {copy.roomDownloadFailed}
      </div>
    {/if}
  {/if}

  <p class="retention">{copy.roomRetentionNote}</p>
</section>

<style>
  .result {
    display: grid;
    gap: var(--space-4);
    padding: var(--space-6);
    background: var(--color-surface);
    border: 1px solid var(--color-line);
    border-radius: var(--radius-lg);
    box-shadow: var(--shadow-1);
  }

  .head {
    display: grid;
    gap: var(--space-2);
  }

  h2 {
    margin: 0;
    font-size: var(--text-xl);
  }

  .intro {
    margin: 0;
    color: var(--color-ink-muted);
    font-size: var(--text-sm);
  }

  .loading {
    display: grid;
    gap: var(--space-2);
    padding: var(--space-6);
    border: 1px dashed var(--color-line);
    border-radius: var(--radius-md);
    background: var(--color-surface-muted);
  }

  .loading p {
    margin: 0;
    font-weight: 600;
  }

  .preview-frame {
    display: grid;
    justify-items: center;
    padding: var(--space-3);
    background: var(--color-surface-muted);
    border-radius: var(--radius-md);
    max-height: 70vh;
    overflow: auto;
  }

  .preview-frame img {
    display: block;
    width: auto;
    height: auto;
    max-width: 100%;
    max-height: 62vh;
    border-radius: var(--radius-sm);
    box-shadow: var(--shadow-2);
  }

  .meta {
    margin: 0;
    font-size: var(--text-sm);
    font-weight: 600;
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }

  .primary,
  .secondary {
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

  .primary:hover {
    filter: brightness(1.08);
  }

  .secondary {
    border: 1px solid var(--color-accent);
    background: var(--color-surface);
    color: var(--color-accent);
  }

  .secondary:hover {
    background: var(--color-accent-soft);
  }

  .code {
    margin: 0;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: var(--text-xs);
  }

  .download-error {
    padding: var(--space-3);
    border: 1px solid var(--color-danger);
    border-radius: var(--radius-md);
    color: var(--color-danger);
    font-size: var(--text-sm);
  }

  .retention {
    margin: 0;
    color: var(--color-ink-muted);
    font-size: var(--text-xs);
  }
</style>
