<script lang="ts">
  import { onDestroy, onMount } from 'svelte';

  import type { Catalog } from '../catalog/types';
  import { copy } from '../copy/id';
  import { isAbortError } from '../export/abort';
  import {
    canShareFile,
    createShareFile,
    isInAppBrowser,
    revokePendingDownloads,
    triggerDownload
  } from '../export/share';
  import { drawFlipbookFrame } from '../flipbook/compose';
  import {
    exportFlipbookGif,
    exportFlipbookVideo,
    type FlipbookGifResult,
    type FlipbookVideoResult
  } from '../flipbook/export';
  import {
    recordFlipbookClip,
    recordingSupported,
    startFlipbookCamera,
    stopMediaStream,
    type RecordedClip
  } from '../flipbook/recorder';
  import { validateFlipbookTitle } from '../flipbook/title';

  interface Props {
    catalog: Catalog;
    onback: () => void;
  }

  let { catalog, onback }: Props = $props();

  const PREVIEW_WIDTH = 360;
  const PREVIEW_HEIGHT = 640;

  let coverId = $state('');
  let filterId = $state('');
  let backgroundId = $state('');
  let titleInput = $state('');

  const cover = $derived(catalog.covers.find((item) => item.id === coverId) ?? catalog.covers[0]!);
  const filter = $derived(
    catalog.filters.find((item) => item.id === filterId) ??
      catalog.filters.find((item) => item.id === 'asli') ??
      catalog.filters[0]!
  );
  const background = $derived(
    catalog.videoBackgrounds.find((item) => item.id === backgroundId) ?? catalog.videoBackgrounds[0]!
  );
  const titleCheck = $derived(validateFlipbookTitle(titleInput));
  const titleError = $derived(
    titleCheck.error === 'too_long'
      ? copy.flipbookTitleTooLong
      : titleCheck.error === 'invalid'
        ? copy.flipbookTitleInvalid
        : ''
  );
  const supported = recordingSupported();

  type CameraState = 'idle' | 'requesting' | 'ready' | 'denied' | 'unavailable';
  let cameraState = $state<CameraState>('idle');
  let stream = $state.raw<MediaStream | null>(null);
  let cameraError = $state('');
  let cameraVideo = $state<HTMLVideoElement | undefined>();

  type RecordState = 'idle' | 'recording' | 'recorded';
  interface ClipState extends RecordedClip {
    url: string;
  }
  let recordState = $state<RecordState>('idle');
  let recordProgress = $state(0);
  let recordError = $state('');
  let recordNotice = $state('');
  let clip = $state.raw<ClipState | null>(null);
  let clipVideo = $state<HTMLVideoElement | undefined>();
  let previewPlaying = $state(false);
  let recordingAbort: AbortController | null = null;

  interface ExportResultView {
    format: 'video' | 'gif';
    blob: Blob;
    url: string;
    fileName: string;
    mime: string;
    width: number;
    height: number;
    durationMs: number;
    encodeMs: number;
    frames?: number;
    delayMs?: number;
  }
  interface ExportState {
    status: 'idle' | 'running' | 'ready' | 'error';
    format: 'video' | 'gif' | null;
    progress: number;
    result?: ExportResultView;
    error?: string;
  }
  let exportState = $state.raw<ExportState>({ status: 'idle', format: null, progress: 0 });
  let exportNotice = $state('');
  let exportAbort: AbortController | null = null;
  let shareError = $state('');
  let showGuide = $state(false);
  let inApp = $state(false);
  let touch = $state(false);

  let previewCanvas = $state<HTMLCanvasElement | undefined>();
  let rafId = 0;
  let lastDraw = 0;
  let destroyed = false;

  const exportRunning = $derived(exportState.status === 'running');
  const canRecord = $derived(
    cameraState === 'ready' && titleCheck.ok && recordState !== 'recording' && supported
  );
  const canExport = $derived(Boolean(clip) && titleCheck.ok && !exportRunning);
  const exportResult = $derived(exportState.status === 'ready' ? exportState.result : undefined);
  const shareAvailable = $derived.by(() => {
    const result = exportResult;
    if (!result) {
      return false;
    }
    return canShareFile(createShareFile(result.blob, result.fileName, result.mime));
  });

  $effect(() => {
    if (!cameraVideo) {
      return;
    }
    cameraVideo.srcObject = stream;
    if (stream) {
      void cameraVideo.play().catch(() => {
        // Autoplay dapat diblokir; pengguna tetap dapat merekam.
      });
    }
  });

  $effect(() => {
    const el = clipVideo;
    const url = clip?.url;
    if (el && url) {
      el.load();
    }
  });

  function drawPreview(): void {
    const canvas = previewCanvas;
    if (!canvas) {
      return;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return;
    }
    let camera: HTMLVideoElement | null = null;
    let timeSec = 0;
    if (recordState === 'recorded' && clipVideo && clipVideo.readyState >= 2) {
      camera = clipVideo;
      timeSec = previewPlaying ? clipVideo.currentTime : 0;
    } else if (cameraState === 'ready' && cameraVideo && cameraVideo.readyState >= 2) {
      camera = cameraVideo;
      timeSec = performance.now() / 1000;
    }
    drawFlipbookFrame(ctx, {
      cover,
      background,
      filter,
      title: titleCheck.value,
      timeSec,
      width: PREVIEW_WIDTH,
      height: PREVIEW_HEIGHT,
      camera
    });
  }

  onMount(() => {
    inApp = isInAppBrowser(navigator.userAgent);
    touch = (navigator.maxTouchPoints ?? 0) > 0;
    const loop = (ts: number): void => {
      if (destroyed) {
        return;
      }
      if (ts - lastDraw >= 80) {
        lastDraw = ts;
        drawPreview();
      }
      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);
  });

  function cleanupAll(): void {
    destroyed = true;
    if (rafId !== 0) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    recordingAbort?.abort();
    exportAbort?.abort();
    stopMediaStream(stream);
    stream = null;
    if (clip) {
      URL.revokeObjectURL(clip.url);
      clip = null;
    }
    if (exportState.result) {
      URL.revokeObjectURL(exportState.result.url);
    }
    revokePendingDownloads();
  }

  onDestroy(() => {
    cleanupAll();
  });

  function leave(): void {
    cleanupAll();
    onback();
  }

  async function activateCamera(): Promise<void> {
    if (!titleCheck.ok || cameraState === 'requesting' || cameraState === 'ready') {
      return;
    }
    cameraState = 'requesting';
    cameraError = '';
    try {
      const next = await startFlipbookCamera();
      if (destroyed) {
        stopMediaStream(next);
        return;
      }
      stream = next;
      cameraState = 'ready';
    } catch (error) {
      const reason = error instanceof Error ? error.message : '';
      cameraState = reason === 'denied' ? 'denied' : 'unavailable';
      cameraError = cameraState === 'denied' ? copy.flipbookCameraDenied : copy.flipbookCameraUnavailable;
    }
  }

  function resetClip(): void {
    previewPlaying = false;
    if (clip) {
      URL.revokeObjectURL(clip.url);
    }
    clip = null;
    recordState = 'idle';
    recordProgress = 0;
    recordError = '';
    recordNotice = '';
  }

  async function startRecording(): Promise<void> {
    if (!stream || !canRecord) {
      return;
    }
    recordError = '';
    recordNotice = '';
    recordProgress = 0;
    previewPlaying = false;
    const controller = new AbortController();
    recordingAbort = controller;
    recordState = 'recording';
    try {
      const recorded = await recordFlipbookClip({
        stream,
        signal: controller.signal,
        onProgress: (value) => {
          if (recordingAbort === controller) {
            recordProgress = value;
          }
        }
      });
      if (recordingAbort !== controller || destroyed) {
        return;
      }
      if (clip) {
        URL.revokeObjectURL(clip.url);
      }
      const url = URL.createObjectURL(recorded.blob);
      clip = { ...recorded, url };
      recordState = 'recorded';
      recordProgress = 1;
    } catch (error) {
      if (recordingAbort !== controller) {
        return;
      }
      if (isAbortError(error)) {
        recordState = clip ? 'recorded' : 'idle';
        recordProgress = 0;
        recordNotice = copy.flipbookRecordCancelled;
      } else {
        recordState = clip ? 'recorded' : 'idle';
        recordProgress = 0;
        recordError = supported ? copy.flipbookRecordFailed : copy.flipbookRecordUnsupported;
      }
    } finally {
      if (recordingAbort === controller) {
        recordingAbort = null;
      }
    }
  }

  function cancelRecording(): void {
    recordingAbort?.abort();
  }

  function recordAgain(): void {
    if (recordState === 'recording') {
      return;
    }
    resetClip();
    if (cameraState !== 'ready') {
      void activateCamera();
    } else {
      void startRecording();
    }
  }

  async function togglePreview(): Promise<void> {
    if (!clipVideo || !clip) {
      return;
    }
    if (previewPlaying) {
      clipVideo.pause();
      previewPlaying = false;
      return;
    }
    clipVideo.currentTime = 0;
    try {
      await clipVideo.play();
      previewPlaying = true;
    } catch {
      previewPlaying = false;
    }
  }

  function clearExportResult(): void {
    if (exportState.result) {
      URL.revokeObjectURL(exportState.result.url);
    }
    exportState = { status: 'idle', format: null, progress: 0 };
    exportNotice = '';
    shareError = '';
    showGuide = false;
  }

  async function runExport(format: 'video' | 'gif'): Promise<void> {
    if (!clip || !titleCheck.ok || exportRunning) {
      return;
    }
    clearExportResult();
    const controller = new AbortController();
    exportAbort = controller;
    exportState = { status: 'running', format, progress: 0 };
    const source = {
      clip: clip.blob,
      cover,
      background,
      filter,
      title: titleCheck.value
    };
    try {
      let result: ExportResultView;
      if (format === 'video') {
        const video: FlipbookVideoResult = await exportFlipbookVideo(source, {
          signal: controller.signal,
          onProgress: (value) => {
            if (exportAbort === controller && exportState.status === 'running') {
              exportState = { ...exportState, progress: value };
            }
          }
        });
        result = {
          format,
          blob: video.blob,
          url: URL.createObjectURL(video.blob),
          fileName: video.fileName,
          mime: video.mime,
          width: video.width,
          height: video.height,
          durationMs: video.durationMs,
          encodeMs: video.encodeMs
        };
      } else {
        const gif: FlipbookGifResult = await exportFlipbookGif(source, {
          signal: controller.signal,
          onProgress: (value) => {
            if (exportAbort === controller && exportState.status === 'running') {
              exportState = { ...exportState, progress: value };
            }
          }
        });
        result = {
          format,
          blob: gif.blob,
          url: URL.createObjectURL(gif.blob),
          fileName: gif.fileName,
          mime: gif.mime,
          width: gif.width,
          height: gif.height,
          durationMs: gif.durationMs,
          encodeMs: gif.encodeMs,
          frames: gif.frames,
          delayMs: gif.delayMs
        };
      }
      if (exportAbort !== controller || destroyed) {
        URL.revokeObjectURL(result.url);
        return;
      }
      exportState = { status: 'ready', format, progress: 1, result };
    } catch (error) {
      if (exportAbort !== controller) {
        return;
      }
      if (isAbortError(error)) {
        exportState = { status: 'idle', format: null, progress: 0 };
        exportNotice = copy.flipbookExportCancelled;
      } else {
        exportState = {
          status: 'error',
          format,
          progress: 0,
          error: format === 'video' ? copy.flipbookVideoFailed : copy.flipbookGifFailed
        };
      }
    } finally {
      if (exportAbort === controller) {
        exportAbort = null;
      }
    }
  }

  function cancelExport(): void {
    exportAbort?.abort();
  }

  function retryExport(): void {
    const format = exportState.format ?? 'video';
    void runExport(format);
  }

  function exportOther(): void {
    const other = exportState.format === 'video' ? 'gif' : 'video';
    void runExport(other);
  }

  function downloadResult(): void {
    const result = exportResult;
    if (!result) {
      return;
    }
    const triggered = triggerDownload(result.blob, result.fileName);
    if (!triggered) {
      shareError = copy.flipbookDownloadFailed;
      showGuide = true;
    } else {
      shareError = '';
    }
  }

  async function shareResult(): Promise<void> {
    const result = exportResult;
    if (!result) {
      return;
    }
    const file = createShareFile(result.blob, result.fileName, result.mime);
    if (!canShareFile(file)) {
      shareError = copy.flipbookShareFailed;
      return;
    }
    try {
      await navigator.share({ files: [file], title: copy.flipbookShareTitle });
      shareError = '';
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        return;
      }
      shareError = copy.flipbookShareFailed;
      showGuide = true;
    }
  }

  function exportFormatLabel(format: 'video' | 'gif' | null): string {
    return format === 'gif' ? 'GIF' : 'Video';
  }

  function secondsText(ms: number): string {
    return (ms / 1000).toFixed(2);
  }
</script>

<main class="page">
  <header class="masthead">
    <button type="button" class="back" data-testid="flipbook-back" onclick={leave}>
      {copy.flipbookBack}
    </button>
    <p class="eyebrow">{copy.flipbookEyebrow}</p>
    <h1>{copy.flipbookHeading}</h1>
    <p class="intro">{copy.flipbookIntro}</p>
    <p class="note">{copy.flipbookReloadNote}</p>
  </header>

  <div class="layout">
    <section class="stage" aria-labelledby="flipbook-preview-heading">
      <h2 id="flipbook-preview-heading">{copy.flipbookPreviewHeading}</h2>
      <canvas
        bind:this={previewCanvas}
        width="360"
        height="640"
        class="preview-canvas"
        data-testid="flipbook-preview"
        data-record-state={recordState}
        data-clip-ready={clip ? 'true' : 'false'}
        data-clip-duration={clip ? clip.durationMs.toFixed(1) : ''}
        data-preview-playing={previewPlaying ? 'true' : 'false'}
        aria-label={copy.flipbookPreviewAlt}
      >{copy.flipbookPreviewAlt}</canvas>
      {#if clip}
        <p class="clip-meta" data-testid="flipbook-clip-meta">
          {copy.flipbookClipMeta(secondsText(clip.durationMs), Math.round(clip.sizeBytes / 1024))}
        </p>
        <div class="actions">
          <button type="button" data-testid="flipbook-preview-toggle" onclick={() => void togglePreview()}>
            {previewPlaying ? copy.flipbookPreviewPause : copy.flipbookPreviewPlay}
          </button>
          <button
            type="button"
            data-testid="flipbook-record-again"
            disabled={recordState === 'recording'}
            onclick={recordAgain}
          >
            {copy.flipbookRecordAgain}
          </button>
        </div>
      {/if}
      <video
        bind:this={clipVideo}
        class="raw-video"
        src={clip?.url}
        muted
        playsinline
        preload="auto"
        tabindex="-1"
        aria-hidden="true"
        onended={() => (previewPlaying = false)}
      ></video>
      <video
        bind:this={cameraVideo}
        class="raw-video"
        autoplay
        muted
        playsinline
        tabindex="-1"
        aria-hidden="true"
      ></video>
    </section>

    <div class="controls">
      <section aria-labelledby="flipbook-cover-heading">
        <h2 id="flipbook-cover-heading">{copy.flipbookCoverLegend}</h2>
        <p class="hint">{copy.flipbookCoverHint}</p>
        <div class="options" role="group" aria-label={copy.flipbookCoverLegend}>
          {#each catalog.covers as item (item.id)}
            <button
              type="button"
              class="option"
              class:selected={cover.id === item.id}
              data-testid={`flipbook-cover-${item.id}`}
              aria-pressed={cover.id === item.id}
              onclick={() => (coverId = item.id)}
            >
              {item.name}
            </button>
          {/each}
        </div>
      </section>

      <section class="field">
        <label for="flipbook-title">{copy.flipbookTitleLabel}</label>
        <input
          id="flipbook-title"
          data-testid="flipbook-title"
          type="text"
          autocomplete="off"
          value={titleInput}
          aria-invalid={!titleCheck.ok}
          aria-describedby="flipbook-title-hint flipbook-title-counter flipbook-title-error"
          oninput={(event) => {
            titleInput = (event.currentTarget as HTMLInputElement).value;
            recordError = '';
          }}
        />
        <p id="flipbook-title-hint" class="hint">{copy.flipbookTitleHint}</p>
        <p
          id="flipbook-title-counter"
          class="counter"
          class:over={titleCheck.count > 24}
          data-testid="flipbook-title-counter"
        >
          {copy.flipbookTitleCounter(titleCheck.count, 24)}
        </p>
        {#if titleError}
          <p id="flipbook-title-error" class="error" role="alert" data-testid="flipbook-title-error">
            {titleError}
          </p>
        {/if}
      </section>

      <section>
        <h2>{copy.flipbookFilterLegend}</h2>
        <div class="options" role="group" aria-label={copy.flipbookFilterLegend}>
          {#each catalog.filters as item (item.id)}
            <button
              type="button"
              class="option"
              class:selected={filter.id === item.id}
              data-testid={`flipbook-filter-${item.id}`}
              aria-pressed={filter.id === item.id}
              onclick={() => (filterId = item.id)}
            >
              {item.name}
            </button>
          {/each}
        </div>
      </section>

      <section>
        <h2>{copy.flipbookBackgroundLegend}</h2>
        <div class="options" role="group" aria-label={copy.flipbookBackgroundLegend}>
          {#each catalog.videoBackgrounds as item (item.id)}
            <button
              type="button"
              class="option"
              class:selected={background.id === item.id}
              data-testid={`flipbook-background-${item.id}`}
              aria-pressed={background.id === item.id}
              onclick={() => (backgroundId = item.id)}
            >
              {item.name}
            </button>
          {/each}
        </div>
      </section>
    </div>
  </div>

  <section class="camera" aria-labelledby="flipbook-camera-heading">
    <h2 id="flipbook-camera-heading">{copy.flipbookCameraHeading}</h2>
    {#if cameraState === 'idle' || cameraState === 'requesting'}
      <p>{copy.flipbookCameraExplain}</p>
      <button
        type="button"
        class="primary"
        data-testid="flipbook-camera-activate"
        disabled={!titleCheck.ok || cameraState === 'requesting' || !supported}
        onclick={() => void activateCamera()}
      >
        {cameraState === 'requesting' ? copy.flipbookCameraRequesting : copy.flipbookCameraActivate}
      </button>
      {#if !supported}
        <p class="error" role="alert">{copy.flipbookRecordUnsupported}</p>
      {/if}
    {:else if cameraState === 'ready'}
      <p class="status" role="status" data-testid="flipbook-camera-status">{copy.flipbookCameraReady}</p>
      {#if recordState !== 'recorded'}
        {#if recordState === 'recording'}
          <div class="progress-block">
            <p role="status" aria-live="polite" data-testid="flipbook-record-status">
              {copy.flipbookRecordProgress(Math.round(recordProgress * 100))}
            </p>
            <progress max="1" value={recordProgress} aria-label={copy.flipbookRecordProgress(Math.round(recordProgress * 100))}></progress>
            <button type="button" class="danger" data-testid="flipbook-record-cancel" onclick={cancelRecording}>
              {copy.flipbookRecordCancel}
            </button>
          </div>
        {:else}
          <button
            type="button"
            class="primary"
            data-testid="flipbook-record-start"
            disabled={!canRecord}
            onclick={() => void startRecording()}
          >
            {copy.flipbookRecordStart}
          </button>
        {/if}
      {/if}
      {#if recordNotice}
        <p class="status" role="status" data-testid="flipbook-record-notice">{recordNotice}</p>
      {/if}
      {#if recordError}
        <p class="error" role="alert">{recordError}</p>
      {/if}
      {#if recordState === 'recorded'}
        <p class="status" role="status">{copy.flipbookRecordDone}</p>
      {/if}
      {#if clip}
        <p class="hint">{copy.flipbookPreviewHint}</p>
      {/if}
    {:else}
      <div class="error" role="alert" data-testid="flipbook-camera-error">
        <p>{cameraError}</p>
        <div class="actions">
          <button type="button" data-testid="flipbook-camera-retry" onclick={() => void activateCamera()}>
            {copy.flipbookCameraRetry}
          </button>
          <button type="button" onclick={leave}>{copy.flipbookCameraBack}</button>
        </div>
      </div>
    {/if}
  </section>

  <section class="export" aria-labelledby="flipbook-export-heading">
    <h2 id="flipbook-export-heading">{copy.flipbookExportHeading}</h2>
    <p class="hint">{copy.flipbookExportIntro}</p>
    <div class="actions">
      <button
        type="button"
        class="primary"
        data-testid="flipbook-export-video"
        disabled={!canExport}
        onclick={() => void runExport('video')}
      >
        {copy.flipbookExportVideo}
      </button>
      <button
        type="button"
        class="primary"
        data-testid="flipbook-export-gif"
        disabled={!canExport}
        onclick={() => void runExport('gif')}
      >
        {copy.flipbookExportGif}
      </button>
    </div>

    {#if exportNotice}
      <p class="status" role="status" data-testid="flipbook-export-notice">{exportNotice}</p>
    {/if}

    {#if exportState.status === 'running'}
      <div class="progress-block">
        <p role="status" aria-live="polite" data-testid="flipbook-export-status">
          {copy.flipbookExporting(exportFormatLabel(exportState.format), Math.round(exportState.progress * 100))}
        </p>
        <progress max="1" value={exportState.progress} aria-label={copy.flipbookExporting(exportFormatLabel(exportState.format), Math.round(exportState.progress * 100))}></progress>
        <button type="button" class="danger" data-testid="flipbook-export-cancel" onclick={cancelExport}>
          {copy.flipbookExportCancel}
        </button>
      </div>
    {:else if exportState.status === 'error'}
      <div class="error" role="alert" data-testid="flipbook-export-error">
        <p>{exportState.error}</p>
        <div class="actions">
          <button type="button" data-testid="flipbook-export-retry" onclick={retryExport}>
            {copy.flipbookExportRetry}
          </button>
          <button type="button" data-testid="flipbook-export-other" onclick={exportOther}>
            {exportState.format === 'video' ? copy.flipbookExportGif : copy.flipbookExportVideo}
          </button>
        </div>
      </div>
    {:else if exportResult}
      <div
        class="result"
        data-testid="flipbook-export-result"
        data-format={exportResult.format}
        data-mime={exportResult.mime}
        data-width={exportResult.width}
        data-height={exportResult.height}
        data-duration-ms={exportResult.durationMs.toFixed(1)}
        data-encode-ms={exportResult.encodeMs.toFixed(1)}
        data-frames={exportResult.frames ?? ''}
        data-delay-ms={exportResult.delayMs ?? ''}
        data-file-name={exportResult.fileName}
        data-size-bytes={exportResult.blob.size}
      >
        <p class="status" role="status">{copy.flipbookExportReady}</p>
        {#if exportResult.format === 'gif'}
          <img src={exportResult.url} alt={copy.flipbookResultAlt} class="result-media" />
          <p class="hint">
            {copy.flipbookExportMeta.gif(exportResult.width, exportResult.height, exportResult.frames ?? 0, exportResult.delayMs ?? 0, exportResult.encodeMs)}
          </p>
        {:else}
          <video
            src={exportResult.url}
            class="result-media"
            controls
            muted
            playsinline
            aria-label={copy.flipbookResultVideoLabel}
          ></video>
          <p class="hint">
            {copy.flipbookExportMeta.video(exportResult.width, exportResult.height, secondsText(exportResult.durationMs), exportResult.encodeMs)}
          </p>
        {/if}
        <div class="actions">
          {#if shareAvailable}
            <button type="button" data-testid="flipbook-export-share" onclick={() => void shareResult()}>
              {copy.flipbookShare}
            </button>
          {/if}
          <button type="button" class="primary" data-testid="flipbook-export-download" onclick={downloadResult}>
            {copy.flipbookDownload}
          </button>
          <button type="button" data-testid="flipbook-guide-toggle" onclick={() => (showGuide = !showGuide)}>
            {copy.flipbookGuideToggle}
          </button>
        </div>
        {#if shareError}
          <p class="error" role="alert">{shareError}</p>
        {/if}
        {#if showGuide}
          <div class="guide" data-testid="flipbook-guide">
            <h3>{copy.flipbookGuideTitle}</h3>
            <p>{copy.resultGuideAlways}</p>
            {#if inApp}
              <p>{copy.resultGuideInApp}</p>
            {/if}
            {#if touch}
              <p>{exportResult.format === 'video' ? copy.flipbookGuideVideoTouch : copy.resultGuideTouch}</p>
            {:else}
              <p>{copy.resultGuideDesktop}</p>
            {/if}
          </div>
        {/if}
      </div>
    {/if}
  </section>
</main>

<style>
  .page {
    width: min(100% - 2rem, 1120px);
    margin: 0 auto;
    padding: var(--space-6) 0 var(--space-8);
    display: grid;
    gap: var(--space-5);
  }
  .masthead {
    display: grid;
    gap: var(--space-2);
  }
  .back {
    justify-self: start;
    min-height: 44px;
    padding: var(--space-2) var(--space-3);
    border: 1px solid var(--color-line);
    border-radius: var(--radius-md);
    background: var(--color-surface);
    color: var(--color-ink);
    cursor: pointer;
  }
  .eyebrow {
    margin: 0;
    color: var(--color-accent);
    font-size: var(--text-sm);
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }
  h1,
  h2,
  h3 {
    margin: 0;
  }
  h1 {
    font-size: var(--text-2xl);
  }
  h2 {
    font-size: var(--text-lg);
  }
  .intro,
  .hint,
  .note,
  .counter,
  .clip-meta {
    margin: 0;
    color: var(--color-ink-muted);
    font-size: var(--text-sm);
  }
  .layout {
    display: grid;
    grid-template-columns: minmax(240px, 340px) minmax(0, 1fr);
    gap: var(--space-5);
    align-items: start;
  }
  @media (max-width: 800px) {
    .layout {
      grid-template-columns: 1fr;
    }
  }
  .stage,
  .camera,
  .export,
  .controls section,
  .field {
    display: grid;
    gap: var(--space-3);
  }
  .stage,
  .camera,
  .export {
    padding: var(--space-4);
    background: var(--color-surface);
    border: 1px solid var(--color-line);
    border-radius: var(--radius-lg);
  }
  .preview-canvas {
    width: 100%;
    max-width: 360px;
    aspect-ratio: 9 / 16;
    height: auto;
    background: var(--color-surface-muted);
    border-radius: var(--radius-md);
    border: 1px solid var(--color-line);
  }
  .raw-video {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    opacity: 0;
    pointer-events: none;
  }
  .controls {
    display: grid;
    gap: var(--space-4);
  }
  .options {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
  .option {
    min-height: 44px;
    padding: var(--space-2) var(--space-3);
    border: 1px solid var(--color-line);
    border-radius: var(--radius-md);
    background: var(--color-surface);
    color: var(--color-ink);
    cursor: pointer;
  }
  .option.selected {
    border-color: var(--color-accent);
    background: var(--color-accent-soft);
    font-weight: 700;
  }
  input[type='text'] {
    min-height: 44px;
    padding: var(--space-2) var(--space-3);
    border: 1px solid var(--color-line);
    border-radius: var(--radius-md);
    font: inherit;
    color: var(--color-ink);
    background: var(--color-surface);
  }
  input[aria-invalid='true'] {
    border-color: var(--color-danger);
  }
  .counter.over {
    color: var(--color-danger);
    font-weight: 700;
  }
  .error {
    margin: 0;
    color: var(--color-danger);
    display: grid;
    gap: var(--space-2);
  }
  .status {
    margin: 0;
    color: var(--color-success);
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
  button {
    min-height: 44px;
    padding: var(--space-2) var(--space-4);
    border: 1px solid var(--color-accent);
    border-radius: var(--radius-md);
    background: var(--color-surface);
    color: var(--color-accent);
    font-weight: 600;
    cursor: pointer;
  }
  button.primary {
    background: var(--color-accent);
    color: var(--color-accent-ink);
  }
  button.danger {
    border-color: var(--color-danger);
    color: var(--color-danger);
  }
  button:disabled {
    cursor: not-allowed;
    opacity: 0.55;
  }
  .progress-block {
    display: grid;
    gap: var(--space-2);
    justify-items: start;
  }
  progress {
    width: 100%;
    max-width: 360px;
  }
  .result {
    display: grid;
    gap: var(--space-3);
  }
  .result-media {
    width: 100%;
    max-width: 280px;
    height: auto;
    border-radius: var(--radius-md);
    border: 1px solid var(--color-line);
    background: var(--color-surface-muted);
  }
  .guide {
    display: grid;
    gap: var(--space-2);
    padding: var(--space-3);
    background: var(--color-accent-soft);
    border-radius: var(--radius-md);
    font-size: var(--text-sm);
  }
  .guide p {
    margin: 0;
  }
</style>
