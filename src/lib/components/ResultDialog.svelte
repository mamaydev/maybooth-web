<script lang="ts">
  import { onDestroy } from 'svelte';

  import { copy } from '../copy/id';
  import { isAbortError } from '../export/abort';
  import { encodeGif } from '../export/gif';
  import { encodePng } from '../export/png';
  import {
    canShareFile,
    createShareFile,
    isInAppBrowser,
    revokePendingDownloads,
    triggerDownload
  } from '../export/share';
  import { exportFileName, type ExportFormat } from '../export/spec';
  import { encodeVideo } from '../export/video';
  import type { StripRenderSource } from '../renderer/strip-source';

  interface Props {
    open: boolean;
    source: StripRenderSource | null;
    onclose: () => void;
  }

  let { open, source, onclose }: Props = $props();

  type ResultTab = 'photo' | 'gif' | 'video';
  type JobStatus = 'idle' | 'loading' | 'ready' | 'error';

  interface ExportSlot {
    status: JobStatus;
    progress: number;
    blob?: Blob;
    url?: string;
    mime?: string;
    error?: string;
    elapsedMs?: number;
  }

  const tabs: readonly ResultTab[] = ['photo', 'gif', 'video'];

  let dialogEl: HTMLDialogElement | undefined = $state();
  let sessionOpen = $state(false);
  let sessionSource = $state.raw<StripRenderSource | null>(null);
  let activeTab = $state<ResultTab>('photo');
  let photo = $state<ExportSlot>({ status: 'idle', progress: 0 });
  let gif = $state<ExportSlot>({ status: 'idle', progress: 0 });
  let video = $state<ExportSlot>({ status: 'idle', progress: 0 });
  let notice = $state('');
  let shareError = $state('');
  let showGuide = $state(false);
  let gifPlaying = $state(true);
  let inApp = $state(false);
  let touch = $state(false);
  let pendingQueued = $state<ResultTab | null>(null);

  const controllers: Partial<Record<ResultTab, AbortController>> = {};
  const startedAt: Partial<Record<ResultTab, number>> = {};
  let pendingPngDownload = false;
  let previousOverflow: string | null = null;

  const activeSlot = $derived(getSlot(activeTab));
  const anyLoading = $derived(
    photo.status === 'loading' ||
      gif.status === 'loading' ||
      video.status === 'loading'
  );
  const shareSupported = $derived.by(() => {
    const slot = activeSlot;
    if (slot.status !== 'ready' || !slot.blob) {
      return false;
    }
    const file = createShareFile(
      slot.blob,
      fileNameFor(activeTab, slot),
      fileTypeFor(slot)
    );
    return canShareFile(file);
  });

  function getSlot(tab: ResultTab): ExportSlot {
    if (tab === 'photo') {
      return photo;
    }
    if (tab === 'gif') {
      return gif;
    }
    return video;
  }

  function setSlot(tab: ResultTab, next: ExportSlot): void {
    if (tab === 'photo') {
      photo = next;
    } else if (tab === 'gif') {
      gif = next;
    } else {
      video = next;
    }
  }

  function labelFor(tab: ResultTab): string {
    return tab === 'photo' ? 'PNG' : tab === 'gif' ? 'GIF' : 'video';
  }

  function titleFor(tab: ResultTab): string {
    return tab === 'photo' ? 'PNG' : tab === 'gif' ? 'GIF' : 'Video';
  }

  function tabLabel(tab: ResultTab): string {
    if (tab === 'photo') {
      return copy.resultTabPhoto;
    }
    if (tab === 'gif') {
      return copy.resultTabGif;
    }
    return copy.resultTabVideo;
  }

  function formatFor(tab: ResultTab): ExportFormat {
    return tab === 'photo' ? 'png' : tab === 'gif' ? 'gif' : 'video';
  }

  function fileNameFor(tab: ResultTab, slot: ExportSlot): string {
    const count = sessionSource?.photoCount ?? 4;
    if (tab === 'video') {
      const extension = slot.blob?.type.includes('mp4') ? 'mp4' : 'webm';
      return exportFileName(count, formatFor(tab), extension);
    }
    return exportFileName(count, formatFor(tab));
  }

  function fileTypeFor(slot: ExportSlot): string {
    return slot.mime ?? slot.blob?.type ?? 'application/octet-stream';
  }

  function prefersReducedMotion(): boolean {
    return (
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  }

  function lockBody(): void {
    if (typeof document === 'undefined' || previousOverflow !== null) {
      return;
    }
    previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
  }

  function unlockBody(): void {
    if (typeof document === 'undefined' || previousOverflow === null) {
      return;
    }
    document.body.style.overflow = previousOverflow;
    previousOverflow = null;
  }

  function updateProgress(
    tab: ResultTab,
    value: number,
    controller: AbortController
  ): void {
    if (controllers[tab] !== controller || controller.signal.aborted) {
      return;
    }
    const slot = getSlot(tab);
    if (slot.status !== 'loading') {
      return;
    }
    const progress = Math.min(1, Math.max(0, value));
    if (Math.round(progress * 100) === Math.round(slot.progress * 100)) {
      return;
    }
    setSlot(tab, { ...slot, progress });
  }

  function completeJob(
    tab: ResultTab,
    controller: AbortController,
    next: ExportSlot
  ): boolean {
    if (controllers[tab] !== controller || controller.signal.aborted) {
      return false;
    }
    delete controllers[tab];
    const started = startedAt[tab];
    delete startedAt[tab];
    setSlot(tab, {
      ...next,
      elapsedMs: started === undefined ? undefined : performance.now() - started
    });
    return true;
  }

  function handleDownloadResult(triggered: boolean): void {
    if (triggered) {
      shareError = '';
      return;
    }
    shareError = copy.resultDownloadFailed;
    showGuide = true;
  }

  async function runPng(
    src: StripRenderSource,
    controller: AbortController
  ): Promise<void> {
    try {
      const blob = await encodePng(src, { signal: controller.signal });
      const url = URL.createObjectURL(blob);
      const completed = completeJob('photo', controller, {
        status: 'ready',
        progress: 1,
        blob,
        url,
        mime: 'image/png'
      });
      if (!completed) {
        URL.revokeObjectURL(url);
        return;
      }
      if (pendingPngDownload) {
        pendingPngDownload = false;
        handleDownloadResult(
          triggerDownload(blob, fileNameFor('photo', getSlot('photo')))
        );
      }
    } catch (error) {
      if (isAbortError(error) || controller.signal.aborted) {
        return;
      }
      pendingPngDownload = false;
      completeJob('photo', controller, {
        status: 'error',
        progress: 0,
        error: copy.resultPngFailed
      });
    }
  }

  async function runGif(
    src: StripRenderSource,
    controller: AbortController
  ): Promise<void> {
    try {
      const result = await encodeGif(src, {
        signal: controller.signal,
        onProgress: (value) => updateProgress('gif', value, controller)
      });
      const url = URL.createObjectURL(result.blob);
      const completed = completeJob('gif', controller, {
        status: 'ready',
        progress: 1,
        blob: result.blob,
        url,
        mime: 'image/gif'
      });
      if (!completed) {
        URL.revokeObjectURL(url);
      }
    } catch (error) {
      if (isAbortError(error) || controller.signal.aborted) {
        return;
      }
      completeJob('gif', controller, {
        status: 'error',
        progress: 0,
        error: copy.resultFailed('GIF')
      });
    }
  }

  async function runVideo(
    src: StripRenderSource,
    controller: AbortController
  ): Promise<void> {
    try {
      const result = await encodeVideo(src, {
        signal: controller.signal,
        onProgress: (value) => updateProgress('video', value, controller)
      });
      const url = URL.createObjectURL(result.blob);
      const completed = completeJob('video', controller, {
        status: 'ready',
        progress: 1,
        blob: result.blob,
        url,
        mime: result.blob.type || 'video/mp4'
      });
      if (!completed) {
        URL.revokeObjectURL(url);
      }
    } catch (error) {
      if (isAbortError(error) || controller.signal.aborted) {
        return;
      }
      completeJob('video', controller, {
        status: 'error',
        progress: 0,
        error: copy.resultFailed('Video')
      });
    }
  }

  function startJob(tab: ResultTab): void {
    const src = sessionSource;
    if (!src || controllers[tab]) {
      return;
    }
    if (Object.values(controllers).some(Boolean)) {
      return;
    }
    const current = getSlot(tab);
    if (current.status === 'loading' || current.status === 'ready') {
      return;
    }
    if (current.url) {
      URL.revokeObjectURL(current.url);
    }
    const controller = new AbortController();
    controllers[tab] = controller;
    startedAt[tab] = performance.now();
    setSlot(tab, { status: 'loading', progress: 0 });
    notice = '';
    shareError = '';
    if (tab === 'photo') {
      void runPng(src, controller);
    } else if (tab === 'gif') {
      void runGif(src, controller);
    } else {
      void runVideo(src, controller);
    }
  }

  function cancelJob(tab: ResultTab): void {
    const controller = controllers[tab];
    if (!controller) {
      return;
    }
    delete controllers[tab];
    delete startedAt[tab];
    controller.abort();
    const slot = getSlot(tab);
    if (slot.url) {
      URL.revokeObjectURL(slot.url);
    }
    if (tab === 'photo') {
      pendingPngDownload = false;
    }
    if (pendingQueued === tab) {
      pendingQueued = null;
    }
    setSlot(tab, { status: 'idle', progress: 0 });
    shareError = '';
    notice = copy.resultCancelled(labelFor(tab));
  }

  function selectTab(tab: ResultTab): void {
    if (activeTab === tab) {
      return;
    }
    activeTab = tab;
    notice = '';
    shareError = '';
    showGuide = false;
    pendingQueued = null;
    if (getSlot(tab).status === 'idle') {
      if (anyLoading) {
        pendingQueued = tab;
      } else {
        startJob(tab);
      }
    }
  }

  function handleTabKeydown(event: KeyboardEvent, current: ResultTab): void {
    if (
      event.key !== 'ArrowRight' &&
      event.key !== 'ArrowLeft' &&
      event.key !== 'Home' &&
      event.key !== 'End'
    ) {
      return;
    }
    event.preventDefault();
    let index = tabs.indexOf(current);
    if (event.key === 'ArrowRight') {
      index = (index + 1) % tabs.length;
    } else if (event.key === 'ArrowLeft') {
      index = (index - 1 + tabs.length) % tabs.length;
    } else if (event.key === 'Home') {
      index = 0;
    } else {
      index = tabs.length - 1;
    }
    const target = tabs[index];
    if (!target) {
      return;
    }
    selectTab(target);
    requestAnimationFrame(() => {
      document.getElementById(`result-tab-${target}`)?.focus();
    });
  }

  function downloadSlot(tab: ResultTab): void {
    const slot = getSlot(tab);
    if (slot.status !== 'ready' || !slot.blob) {
      shareError = '';
      showGuide = false;
      return;
    }
    handleDownloadResult(triggerDownload(slot.blob, fileNameFor(tab, slot)));
  }

  function downloadPngFallback(): void {
    if (photo.status === 'ready' && photo.blob) {
      handleDownloadResult(
        triggerDownload(photo.blob, fileNameFor('photo', photo))
      );
      return;
    }
    pendingPngDownload = true;
    activeTab = 'photo';
    pendingQueued = null;
    notice = '';
    shareError = '';
    if (photo.status === 'idle' || photo.status === 'error') {
      if (photo.url) {
        URL.revokeObjectURL(photo.url);
      }
      startJob('photo');
    }
  }

  async function shareSlot(tab: ResultTab): Promise<void> {
    const slot = getSlot(tab);
    if (slot.status !== 'ready' || !slot.blob) {
      return;
    }
    const file = createShareFile(
      slot.blob,
      fileNameFor(tab, slot),
      fileTypeFor(slot)
    );
    shareError = '';
    try {
      const nav = navigator as Navigator & {
        share?: (data: { files: File[]; title: string }) => Promise<void>;
      };
      if (typeof nav.share !== 'function') {
        throw new Error('Web Share tidak tersedia.');
      }
      await nav.share({ files: [file], title: copy.resultShareTitle });
    } catch (error) {
      if (isAbortError(error)) {
        return;
      }
      shareError = copy.resultShareFailed;
      showGuide = true;
    }
  }

  function toggleGif(): void {
    gifPlaying = !gifPlaying;
    notice = gifPlaying ? copy.resultGifPlaying : copy.resultGifPaused;
  }

  function cleanupSession(): void {
    sessionOpen = false;
    pendingQueued = null;
    for (const tab of tabs) {
      const controller = controllers[tab];
      if (controller) {
        delete controllers[tab];
        controller.abort();
      }
      delete startedAt[tab];
      const slot = getSlot(tab);
      if (slot.url) {
        URL.revokeObjectURL(slot.url);
      }
      setSlot(tab, { status: 'idle', progress: 0 });
    }
    pendingPngDownload = false;
    shareError = '';
    notice = '';
    showGuide = false;
    revokePendingDownloads();
    unlockBody();
  }

  function requestClose(): void {
    if (dialogEl?.open) {
      cleanupSession();
      dialogEl.close();
    }
    onclose();
  }

  function focusableElements(): HTMLElement[] {
    const root = dialogEl;
    if (!root) {
      return [];
    }
    const candidates = root.querySelectorAll<HTMLElement>(
      'button, [href], input, select, textarea, [tabindex]'
    );
    return Array.from(candidates).filter(
      (element) =>
        element.tabIndex >= 0 &&
        !(element as HTMLButtonElement).disabled &&
        !element.hasAttribute('hidden') &&
        element.getClientRects().length > 0
    );
  }

  function handleDialogKeydown(event: KeyboardEvent): void {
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

  $effect(() => {
    if (!anyLoading && pendingQueued !== null) {
      const tab = pendingQueued;
      pendingQueued = null;
      if (activeTab === tab && getSlot(tab).status === 'idle') {
        startJob(tab);
      }
    }
  });

  $effect(() => {
    const el = dialogEl;
    if (!el) {
      return;
    }
    if (open && !el.open) {
      cleanupSession();
      sessionSource = source;
      activeTab = 'photo';
      gifPlaying = !prefersReducedMotion();
      inApp =
        typeof navigator !== 'undefined' &&
        isInAppBrowser(navigator.userAgent);
      touch =
        typeof navigator !== 'undefined' &&
        ((navigator.maxTouchPoints ?? 0) > 0 ||
          (typeof window !== 'undefined' &&
            typeof window.matchMedia === 'function' &&
            window.matchMedia('(pointer: coarse)').matches));
      sessionOpen = true;
      el.showModal();
      lockBody();
      if (sessionSource) {
        startJob('photo');
      }
    } else if (!open && el.open) {
      cleanupSession();
      el.close();
    }
  });

  onDestroy(() => {
    if (dialogEl?.open) {
      cleanupSession();
      dialogEl.close();
    } else {
      cleanupSession();
    }
  });
</script>

<dialog
  bind:this={dialogEl}
  class="result-dialog"
  aria-labelledby="result-title"
  data-testid="result-dialog"
  oncancel={(event) => {
    event.preventDefault();
    requestClose();
  }}
  onkeydown={handleDialogKeydown}
>
  {#if sessionOpen && sessionSource}
    <header class="result-head">
      <div>
        <h2 id="result-title">{copy.resultTitle}</h2>
        <p class="subtitle">
          {copy.resultSubtitle(sessionSource.design.name, sessionSource.photoCount)}
        </p>
      </div>
      <button
        type="button"
        class="close"
        aria-label={copy.resultClose}
        data-testid="result-close"
        onclick={requestClose}
      >
        ×
      </button>
    </header>

    <div class="tabs" role="tablist" aria-label={copy.resultTabsLabel}>
      {#each tabs as tab (tab)}
        <button
          type="button"
          role="tab"
          id={`result-tab-${tab}`}
          aria-selected={activeTab === tab}
          aria-controls="result-panel"
          tabindex={activeTab === tab ? 0 : -1}
          data-testid={`result-tab-${tab}`}
          onclick={() => selectTab(tab)}
          onkeydown={(event) => handleTabKeydown(event, tab)}
        >
          {tabLabel(tab)}
        </button>
      {/each}
    </div>

    <div
      id="result-panel"
      class="panel"
      role="tabpanel"
      aria-labelledby={`result-tab-${activeTab}`}
      tabindex="0"
      data-testid={`result-panel-${activeTab}`}
    >
      <div class="media">
        {#if activeTab === 'photo'}
          {#if photo.status === 'ready' && photo.url}
            <img
              class="preview-image"
              src={photo.url}
              alt={copy.resultPhotoAlt(
                sessionSource.design.name,
                sessionSource.photoCount
              )}
              data-testid="result-photo-preview"
            />
          {:else}
            <div class="placeholder" aria-hidden="true">{copy.resultTabPhoto}</div>
          {/if}
        {:else if activeTab === 'gif'}
          {#if gif.status === 'ready' && gif.url}
            {#if gifPlaying}
              <img
                class="preview-image"
                src={gif.url}
                alt={copy.resultGifAlt(
                  sessionSource.design.name,
                  sessionSource.photoCount
                )}
                data-testid="result-gif-preview"
                data-gif-state="playing"
              />
            {:else}
              <img
                class="preview-image"
                src={photo.url ?? gif.url}
                alt={copy.resultGifAlt(
                  sessionSource.design.name,
                  sessionSource.photoCount
                )}
                data-testid="result-gif-preview"
                data-gif-state="paused"
              />
            {/if}
            <button
              type="button"
              class="secondary toggle"
              aria-pressed={gifPlaying}
              data-testid="gif-toggle"
              onclick={toggleGif}
            >
              {gifPlaying ? copy.resultGifPause : copy.resultGifPlay}
            </button>
          {:else}
            <div class="placeholder" aria-hidden="true">{copy.resultTabGif}</div>
          {/if}
        {:else if video.status === 'ready' && video.url}
          <video
            class="preview-video"
            src={video.url}
            poster={photo.url}
            controls
            muted
            playsinline
            preload="metadata"
            aria-label={copy.resultVideoAlt(
              sessionSource.design.name,
              sessionSource.photoCount
            )}
            data-testid="result-video-preview"
          ></video>
        {:else}
          <div class="placeholder" aria-hidden="true">{copy.resultTabVideo}</div>
        {/if}
      </div>

      <div class="status-area">
        {#if activeSlot.status === 'loading'}
          <div class="progress-block" data-testid={`loading-${activeTab}`}>
            {#if activeTab === 'photo'}
              <p role="status" aria-live="polite">{copy.resultPreparing.photo}</p>
              <div
                class="progress indeterminate"
                role="progressbar"
                aria-label={copy.resultProgressLabel(labelFor(activeTab))}
              ></div>
            {:else}
              <p role="status" aria-live="polite" data-testid={`progress-text-${activeTab}`}>
                {copy.resultProgress(
                  labelFor(activeTab),
                  Math.round(activeSlot.progress * 100)
                )}
              </p>
              <div
                class="progress"
                role="progressbar"
                aria-label={copy.resultProgressLabel(labelFor(activeTab))}
                aria-valuemin="0"
                aria-valuemax="100"
                aria-valuenow={Math.round(activeSlot.progress * 100)}
                data-testid={`progress-${activeTab}`}
              >
                <span
                  class="progress-fill"
                  style={`width: ${Math.round(activeSlot.progress * 100)}%`}
                ></span>
              </div>
            {/if}
            <div class="actions">
              <button
                type="button"
                class="secondary"
                data-testid={`cancel-${activeTab}`}
                onclick={() => cancelJob(activeTab)}
              >
                {copy.resultCancel}
              </button>
            </div>
          </div>
        {:else if activeSlot.status === 'error'}
          <div
            class="error-block"
            role="alert"
            data-testid={`error-${activeTab}`}
            data-encode-ms={activeSlot.elapsedMs?.toFixed(2) ?? ''}
          >
            <p>{activeSlot.error ?? copy.resultFailed(titleFor(activeTab))}</p>
            <div class="actions">
              <button
                type="button"
                class="secondary"
                disabled={anyLoading}
                data-testid={`retry-${activeTab}`}
                onclick={() => startJob(activeTab)}
              >
                {copy.resultRetry}
              </button>
              {#if activeTab !== 'photo'}
                <button
                  type="button"
                  class="primary"
                  data-testid={`fallback-png-${activeTab}`}
                  onclick={downloadPngFallback}
                >
                  {copy.resultDownloadPng}
                </button>
              {/if}
            </div>
          </div>
        {:else if activeSlot.status === 'ready'}
          <div
            class="ready-block"
            data-testid={`ready-${activeTab}`}
            data-encode-ms={activeSlot.elapsedMs?.toFixed(2) ?? ''}
            data-bytes={activeSlot.blob?.size ?? 0}
            data-mime={fileTypeFor(activeSlot)}
          >
            <p class="ready-note">{copy.resultReady}</p>
            <div class="actions">
              <button
                type="button"
                class="primary"
                data-testid={`download-${activeTab}`}
                onclick={() => downloadSlot(activeTab)}
              >
                {copy.resultDownload[activeTab]}
              </button>
              {#if shareSupported}
                <button
                  type="button"
                  class="secondary"
                  data-testid={`share-${activeTab}`}
                  onclick={() => shareSlot(activeTab)}
                >
                  {copy.resultShare}
                </button>
              {/if}
              <button
                type="button"
                class="ghost"
                aria-expanded={showGuide}
                aria-controls="save-guide"
                data-testid="guide-toggle"
                onclick={() => (showGuide = !showGuide)}
              >
                {copy.resultGuideToggle}
              </button>
            </div>
            {#if !shareSupported}
              <p class="hint">{copy.resultShareUnsupported}</p>
            {/if}
          </div>
        {:else}
          <div class="idle-block" data-testid={`idle-${activeTab}`}>
            <p>{anyLoading ? copy.resultWaitOther : copy.resultIdle}</p>
            <button
              type="button"
              class="primary"
              disabled={anyLoading}
              data-testid={`start-${activeTab}`}
              onclick={() => startJob(activeTab)}
            >
              {copy.resultStart[activeTab]}
            </button>
          </div>
        {/if}

        {#if notice}
          <p class="notice" role="status" aria-live="polite" data-testid="result-notice">
            {notice}
          </p>
        {/if}
        {#if shareError}
          <p class="share-error" role="alert" data-testid="result-share-error">
            {shareError}
          </p>
        {/if}
      </div>

      {#if showGuide}
        <section
          id="save-guide"
          class="guide"
          aria-labelledby="save-guide-title"
          data-testid="save-guide"
        >
          <h3 id="save-guide-title">{copy.resultGuideTitle}</h3>
          {#if inApp}
            <p>{copy.resultGuideInApp}</p>
          {/if}
          <p>{copy.resultGuideAlways}</p>
          <p>{touch ? copy.resultGuideTouch : copy.resultGuideDesktop}</p>
        </section>
      {/if}
    </div>
  {/if}
</dialog>

<style>
  .result-dialog {
    width: min(100% - 2rem, 720px);
    max-height: min(100dvh - 2rem, 920px);
    padding: var(--space-6);
    border: 1px solid var(--color-line);
    border-radius: var(--radius-lg);
    background: var(--color-surface);
    color: var(--color-ink);
    box-shadow: var(--shadow-2);
    overflow: auto;
    overscroll-behavior: contain;
  }

  .result-dialog::backdrop {
    background: rgb(27 26 23 / 48%);
  }

  .result-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: var(--space-3);
  }

  .result-head h2 {
    margin: 0 0 var(--space-1);
    font-size: var(--text-xl);
  }

  .subtitle {
    margin: 0;
    color: var(--color-ink-muted);
    font-size: var(--text-sm);
  }

  .close {
    min-width: 44px;
    min-height: 44px;
    padding: 0;
    border: 1px solid var(--color-line);
    border-radius: var(--radius-md);
    background: var(--color-surface);
    color: var(--color-ink);
    font-size: var(--text-xl);
    line-height: 1;
    cursor: pointer;
  }

  .close:hover {
    background: var(--color-accent-soft);
  }

  .tabs {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    margin: var(--space-4) 0;
  }

  .tabs [role='tab'] {
    min-height: 44px;
    padding: var(--space-2) var(--space-4);
    border: 1px solid var(--color-line);
    border-radius: var(--radius-md);
    background: var(--color-surface);
    color: var(--color-ink);
    font-weight: 600;
    cursor: pointer;
  }

  .tabs [role='tab'][aria-selected='true'] {
    border-color: var(--color-accent);
    background: var(--color-accent);
    color: var(--color-accent-ink);
  }

  .tabs [role='tab']:hover:not([aria-selected='true']) {
    background: var(--color-accent-soft);
  }

  .panel {
    display: grid;
    gap: var(--space-4);
  }

  .media {
    display: grid;
    justify-items: center;
    align-content: center;
    gap: var(--space-3);
    min-height: 240px;
    padding: var(--space-4);
    background: var(--color-surface-muted);
    border: 1px solid var(--color-line);
    border-radius: var(--radius-md);
  }

  .preview-image,
  .preview-video {
    display: block;
    max-width: 100%;
    max-height: min(55vh, 520px);
    width: auto;
    height: auto;
    border: 1px solid var(--color-line);
    border-radius: var(--radius-md);
    background: var(--color-surface);
  }

  .preview-image {
    aspect-ratio: 1 / 3;
  }

  .preview-video {
    aspect-ratio: 1 / 3;
  }

  .placeholder {
    display: grid;
    place-items: center;
    width: min(100%, 180px);
    aspect-ratio: 1 / 3;
    padding: var(--space-3);
    border: 1px dashed var(--color-line);
    border-radius: var(--radius-md);
    background: var(--color-surface);
    color: var(--color-ink-muted);
    font-size: var(--text-sm);
    text-align: center;
  }

  .status-area {
    display: grid;
    gap: var(--space-3);
  }

  .progress-block,
  .error-block,
  .idle-block,
  .ready-block {
    display: grid;
    gap: var(--space-3);
  }

  .progress-block p,
  .error-block p,
  .idle-block p,
  .ready-note,
  .hint {
    margin: 0;
    font-size: var(--text-sm);
    color: var(--color-ink-muted);
  }

  .error-block {
    padding: var(--space-3);
    border: 1px solid var(--color-danger);
    border-radius: var(--radius-md);
    background: var(--color-surface);
  }

  .error-block p {
    color: var(--color-danger);
    font-weight: 600;
  }

  .progress {
    height: 10px;
    border: 1px solid var(--color-line);
    border-radius: 999px;
    background: var(--color-surface-muted);
    overflow: hidden;
  }

  .progress-fill {
    display: block;
    height: 100%;
    background: var(--color-accent);
  }

  .progress.indeterminate {
    background: repeating-linear-gradient(
      135deg,
      var(--color-accent-soft) 0 8px,
      var(--color-surface-muted) 8px 16px
    );
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }

  .actions button,
  .toggle {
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

  .secondary:hover:not(:disabled),
  .ghost:hover:not(:disabled) {
    background: var(--color-accent-soft);
  }

  .ghost {
    border: 1px solid var(--color-line);
    background: var(--color-surface);
    color: var(--color-ink);
  }

  button:disabled {
    cursor: not-allowed;
    opacity: 0.55;
  }

  .notice {
    margin: 0;
    padding: var(--space-2) var(--space-3);
    border-radius: var(--radius-md);
    background: var(--color-accent-soft);
    font-size: var(--text-sm);
  }

  .share-error {
    margin: 0;
    color: var(--color-danger);
    font-size: var(--text-sm);
  }

  .guide {
    display: grid;
    gap: var(--space-2);
    padding: var(--space-4);
    border: 1px solid var(--color-line);
    border-radius: var(--radius-md);
    background: var(--color-surface-muted);
  }

  .guide h3 {
    margin: 0;
    font-size: var(--text-md);
  }

  .guide p {
    margin: 0;
    color: var(--color-ink);
    font-size: var(--text-sm);
  }

  @media (max-width: 640px) {
    .result-dialog {
      padding: var(--space-4);
    }
  }
</style>
