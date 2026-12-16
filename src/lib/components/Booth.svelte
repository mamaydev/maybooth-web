<script lang="ts">
  import { onDestroy, tick } from 'svelte';

  import { playFeedback } from '../audio/feedback';
  import {
    buildVideoConstraints,
    classifyCameraError,
    remainingShots
  } from '../camera/camera';
  import type { Catalog } from '../catalog/types';
  import { captureVideoFrame } from '../camera/capture';
  import { copy } from '../copy/id';
  import {
    addFrame,
    removeFrame,
    replaceFrame,
    updateFrameTransform
  } from '../session/frames';
  import {
    CAPTURE_COUNTS,
    MAX_FRAMES,
    SESSION_DEFAULTS,
    TIMER_OPTIONS,
    type CaptureCount,
    type Facing,
    type Frame,
    type TimerSeconds
  } from '../session/types';
  import { decodeImageFile } from '../upload/decode';
  import { validateUploadBatch } from '../upload/validate';
  import CameraStage, { type CameraState } from './CameraStage.svelte';
  import FrameEditor from './FrameEditor.svelte';
  import FrameSlot from './FrameSlot.svelte';
  import ResetDialog from './ResetDialog.svelte';
  import StatusBanner from './StatusBanner.svelte';
  import StripStudio from './StripStudio.svelte';
  import UploadPanel from './UploadPanel.svelte';

  interface Props {
    initialInput: 'camera' | 'upload';
    catalog: Catalog;
    onback: () => void;
  }

  let { initialInput, catalog, onback }: Props = $props();

  // svelte-ignore state_referenced_locally
  let inputMode = $state<'camera' | 'upload'>(initialInput);
  let frames = $state<Frame[]>([]);
  let targetCount = $state<CaptureCount>(SESSION_DEFAULTS.targetCount);
  let timerSeconds = $state<TimerSeconds>(SESSION_DEFAULTS.timerSeconds);
  let mirror = $state(SESSION_DEFAULTS.mirror);
  let facing = $state<Facing>(SESSION_DEFAULTS.facing);
  let sound = $state(SESSION_DEFAULTS.sound);
  // svelte-ignore state_referenced_locally
  let selectedDesignId = $state(catalog.designs[0]?.id ?? '');
  let selectedPaperId = $state<string | null>(null);
  // svelte-ignore state_referenced_locally
  let selectedFilterId = $state(catalog.filters[0]?.id ?? '');
  let selectedBackdropId = $state<string | null>(null);

  let cameraState = $state<CameraState>('idle');
  let cameraError = $state('');
  let stream: MediaStream | undefined = $state();
  let videoEl: HTMLVideoElement | undefined = $state();

  let countdown = $state<number | null>(null);
  let sequenceRunning = $state(false);
  let sequenceCurrent = $state(0);
  let sequenceTotal = $state(0);

  let selectedIndex = $state<number | null>(null);
  let notice = $state('');
  let error = $state('');
  let busy = $state(false);

  let resetOpen = $state(false);
  let backAfterReset = $state(false);
  let frameCounter = 0;

  const selectedFrame = $derived(
    selectedIndex !== null ? frames[selectedIndex] : undefined
  );
  const remaining = $derived(remainingShots(targetCount, frames.length));
  const cameraReady = $derived(cameraState === 'ready' && !sequenceRunning && !busy);
  const canSequence = $derived(cameraReady && remaining > 0);
  const canSnap = $derived(cameraReady && frames.length < MAX_FRAMES);
  const stripPhotos = $derived(
    frames.map((frame) => ({
      url: frame.url,
      name: frame.name,
      transform: { zoom: frame.zoom, panX: frame.panX, panY: frame.panY }
    }))
  );

  $effect(() => {
    if (selectedIndex !== null && selectedIndex >= frames.length) {
      selectedIndex = null;
    }
  });

  $effect(() => {
    if (!catalog.designs.some((design) => design.id === selectedDesignId)) {
      selectedDesignId = catalog.designs[0]?.id ?? '';
    }
    if (
      selectedPaperId !== null &&
      !catalog.papers.some((paper) => paper.id === selectedPaperId)
    ) {
      selectedPaperId = null;
    }
    if (!catalog.filters.some((filter) => filter.id === selectedFilterId)) {
      selectedFilterId = catalog.filters[0]?.id ?? '';
    }
    if (
      selectedBackdropId !== null &&
      !catalog.backdrops.some((backdrop) => backdrop.id === selectedBackdropId)
    ) {
      selectedBackdropId = null;
    }
  });

  onDestroy(() => stopStream());

  function nextId(): string {
    frameCounter += 1;
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
    return `frame-${frameCounter}`;
  }

  function stopStream(): void {
    stream?.getTracks().forEach((track) => track.stop());
    stream = undefined;
  }

  function delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  async function activateCamera(): Promise<void> {
    if (cameraState === 'requesting') {
      return;
    }
    error = '';
    notice = '';
    cameraState = 'requesting';
    cameraError = '';

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new DOMException('Kamera tidak didukung.', 'NotSupportedError');
      }
      let next: MediaStream;
      try {
        next = await navigator.mediaDevices.getUserMedia(buildVideoConstraints(facing));
      } catch (firstError) {
        if (facing === 'environment') {
          facing = 'user';
          next = await navigator.mediaDevices.getUserMedia(buildVideoConstraints(facing));
        } else {
          throw firstError;
        }
      }
      stopStream();
      stream = next;
      cameraState = 'ready';
      notice = copy.captureReady;
    } catch (cause) {
      stopStream();
      cameraState = classifyCameraError(cause);
      cameraError =
        cameraState === 'denied' ? copy.cameraDenied : copy.cameraUnavailable;
    }
  }

  async function flipCamera(): Promise<void> {
    facing = facing === 'user' ? 'environment' : 'user';
    if (cameraState === 'ready' || cameraState === 'requesting') {
      stopStream();
      cameraState = 'idle';
      await activateCamera();
    }
  }

  async function waitForVideo(video: HTMLVideoElement): Promise<void> {
    if (video.videoWidth > 0) {
      return;
    }
    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => {
        cleanup();
        reject(new Error(copy.cameraNotReady));
      }, 5000);
      const check = (): void => {
        if (video.videoWidth > 0) {
          cleanup();
          resolve();
        }
      };
      const cleanup = (): void => {
        clearTimeout(timeout);
        video.removeEventListener('loadedmetadata', check);
        video.removeEventListener('playing', check);
      };
      video.addEventListener('loadedmetadata', check);
      video.addEventListener('playing', check);
      check();
    });
  }

  async function captureInto(index: number | null): Promise<void> {
    const video = videoEl;
    if (!video) {
      throw new Error(copy.cameraNotReady);
    }
    await waitForVideo(video);
    const blob = await captureVideoFrame(video, mirror);
    const url = URL.createObjectURL(blob);
    const frame: Frame = {
      id: nextId(),
      source: 'camera',
      url,
      name: `kamera-${frames.length + 1}.jpg`,
      zoom: 1,
      panX: 0,
      panY: 0
    };

    if (index !== null && frames[index]) {
      const previous = frames[index];
      frames = replaceFrame(frames, previous.id, frame);
      URL.revokeObjectURL(previous.url);
      selectedIndex = index;
    } else {
      frames = addFrame(frames, frame);
      selectedIndex = frames.length - 1;
    }
    playFeedback('shutter', sound);
  }

  async function startSequence(): Promise<void> {
    if (!canSequence) {
      return;
    }
    error = '';
    notice = '';
    sequenceRunning = true;
    sequenceTotal = targetCount;
    sequenceCurrent = frames.length + 1;
    const startCount = frames.length;

    try {
      for (let index = frames.length; index < targetCount; index += 1) {
        sequenceCurrent = index + 1;
        for (let second = timerSeconds; second > 0; second -= 1) {
          if (!sequenceRunning) {
            return;
          }
          countdown = second;
          playFeedback('tick', sound);
          await delay(1000);
        }
        if (!sequenceRunning) {
          return;
        }
        countdown = 0;
        await captureInto(null);
        if (!sequenceRunning) {
          return;
        }
      }
      notice = copy.sequenceDone(targetCount - startCount);
    } catch (cause) {
      error = cause instanceof Error ? cause.message : copy.captureFailed;
    } finally {
      countdown = null;
      sequenceRunning = false;
    }
  }

  function cancelSequence(): void {
    if (!sequenceRunning) {
      return;
    }
    sequenceRunning = false;
    countdown = null;
    notice = copy.sequenceCancelled;
  }

  async function snapOne(): Promise<void> {
    if (!canSnap) {
      return;
    }
    error = '';
    notice = '';
    busy = true;
    try {
      await captureInto(null);
      notice = copy.singleAdded;
    } catch (cause) {
      error = cause instanceof Error ? cause.message : copy.captureFailed;
    } finally {
      busy = false;
    }
  }

  async function retakeSelected(): Promise<void> {
    if (!selectedFrame || !cameraReady) {
      return;
    }
    const index = selectedIndex;
    if (index === null) {
      return;
    }
    error = '';
    notice = '';
    sequenceRunning = true;
    sequenceCurrent = index + 1;
    sequenceTotal = targetCount;
    try {
      for (let second = timerSeconds; second > 0; second -= 1) {
        if (!sequenceRunning) {
          return;
        }
        countdown = second;
        playFeedback('tick', sound);
        await delay(1000);
      }
      if (!sequenceRunning) {
        return;
      }
      countdown = 0;
      await captureInto(index);
      notice = copy.singleAdded;
    } catch (cause) {
      error = cause instanceof Error ? cause.message : copy.captureFailed;
    } finally {
      countdown = null;
      sequenceRunning = false;
    }
  }

  async function handleUploads(files: File[]): Promise<void> {
    if (files.length === 0 || busy) {
      return;
    }
    busy = true;
    error = '';
    notice = '';
    try {
      const validation = validateUploadBatch(files, frames.length);
      const messages = validation.rejected.map(({ file, code }) =>
        copy.uploadRejection[code](file.name)
      );
      const nextFrames: Frame[] = [];

      for (const file of validation.accepted) {
        try {
          const url = await decodeImageFile(file);
          nextFrames.push({
            id: nextId(),
            source: 'upload',
            url,
            name: file.name,
            zoom: 1,
            panX: 0,
            panY: 0
          });
        } catch {
          messages.push(copy.uploadRejection.decode(file.name));
        }
      }

      if (nextFrames.length > 0) {
        frames = [...frames, ...nextFrames].slice(0, MAX_FRAMES);
        notice = copy.uploadAdded(nextFrames.length);
      }
      if (messages.length > 0) {
        error = messages.join(' ');
      }
    } finally {
      busy = false;
    }
  }

  async function handleReplace(files: File[]): Promise<void> {
    const current = selectedFrame;
    if (!current || files.length === 0 || busy) {
      return;
    }
    const file = files[0];
    if (!file) {
      return;
    }
    const validation = validateUploadBatch([file], 0, 1);
    const rejection = validation.rejected[0];
    if (rejection) {
      error = copy.uploadRejection[rejection.code](file.name);
      return;
    }

    busy = true;
    error = '';
    notice = '';
    try {
      const url = await decodeImageFile(file);
      frames = replaceFrame(frames, current.id, {
        id: current.id,
        source: 'upload',
        url,
        name: file.name,
        zoom: 1,
        panX: 0,
        panY: 0
      });
      URL.revokeObjectURL(current.url);
      notice = copy.uploadAdded(1);
    } catch {
      error = copy.uploadRejection.decode(file.name);
    } finally {
      busy = false;
    }
  }

  function deleteSelected(): void {
    const current = selectedFrame;
    if (!current) {
      return;
    }
    URL.revokeObjectURL(current.url);
    frames = removeFrame(frames, current.id);
    selectedIndex = null;
    notice = copy.deleteDone;
    error = '';
  }

  function transformSelected(
    patch: Partial<Pick<Frame, 'zoom' | 'panX' | 'panY'>>
  ): void {
    const current = selectedFrame;
    if (!current) {
      return;
    }
    frames = updateFrameTransform(frames, current.id, patch);
  }

  function setTargetCount(count: CaptureCount): void {
    if (frames.length > 0) {
      notice = copy.targetLocked;
      return;
    }
    targetCount = count;
  }

  function requestBack(): void {
    if (frames.length > 0) {
      backAfterReset = true;
      resetOpen = true;
      return;
    }
    onback();
  }

  function cancelReset(): void {
    resetOpen = false;
    backAfterReset = false;
  }

  function confirmReset(): void {
    for (const frame of frames) {
      URL.revokeObjectURL(frame.url);
    }
    frames = [];
    selectedIndex = null;
    selectedDesignId = catalog.designs[0]?.id ?? '';
    selectedPaperId = null;
    selectedFilterId = catalog.filters[0]?.id ?? '';
    selectedBackdropId = null;
    targetCount = SESSION_DEFAULTS.targetCount;
    timerSeconds = SESSION_DEFAULTS.timerSeconds;
    mirror = SESSION_DEFAULTS.mirror;
    facing = SESSION_DEFAULTS.facing;
    sound = SESSION_DEFAULTS.sound;
    stopStream();
    cameraState = 'idle';
    cameraError = '';
    countdown = null;
    sequenceRunning = false;
    notice = copy.resetDone;
    error = '';
    resetOpen = false;

    if (backAfterReset) {
      backAfterReset = false;
      onback();
    }
  }

  function handleVideo(element: HTMLVideoElement | undefined): void {
    videoEl = element;
  }

  function selectDesign(id: string): void {
    const design = catalog.designs.find((entry) => entry.id === id);
    if (!design || design.id === selectedDesignId) {
      return;
    }
    selectedDesignId = design.id;
    notice = copy.stripDesignSelected(design.name);
    error = '';
  }

  function selectPaper(id: string | null): void {
    if (id === null) {
      if (selectedPaperId === null) {
        return;
      }
      selectedPaperId = null;
      notice = copy.stripPaperDefaultSelected;
      error = '';
      return;
    }
    const paper = catalog.papers.find((entry) => entry.id === id);
    if (!paper || paper.id === selectedPaperId) {
      return;
    }
    selectedPaperId = paper.id;
    notice = copy.stripPaperSelected(paper.name);
    error = '';
  }

  function selectFilter(id: string): void {
    const filter = catalog.filters.find((entry) => entry.id === id);
    if (!filter || filter.id === selectedFilterId) {
      return;
    }
    selectedFilterId = filter.id;
    notice = copy.stripFilterSelected(filter.name);
    error = '';
  }

  function selectBackdrop(id: string | null): void {
    if (id === null) {
      if (selectedBackdropId === null) {
        return;
      }
      selectedBackdropId = null;
      notice = copy.stripBackdropOffSelected;
      error = '';
      return;
    }
    const backdrop = catalog.backdrops.find((entry) => entry.id === id);
    if (!backdrop || backdrop.id === selectedBackdropId) {
      return;
    }
    selectedBackdropId = backdrop.id;
    notice = copy.stripBackdropSelected(backdrop.name);
    error = '';
  }

  async function switchToUpload(): Promise<void> {
    inputMode = 'upload';
    await tick();
  }
</script>

<main class="page">
  <header class="masthead">
    <button type="button" class="back" onclick={requestBack}>{copy.boothBack}</button>
    <p class="eyebrow">{copy.appName} · {copy.appTagline}</p>
    <h1>{inputMode === 'camera' ? copy.boothCameraHeading : copy.boothUploadHeading}</h1>
    <p class="intro">
      {inputMode === 'camera' ? copy.boothPrivacyCamera : copy.boothPrivacyUpload}
    </p>
  </header>

  <div class="layout">
    <div class="main-col">
      <div class="tabs" role="group" aria-label="Sumber foto">
        <button
          type="button"
          aria-pressed={inputMode === 'camera'}
          onclick={() => (inputMode = 'camera')}
        >
          {copy.boothTabCamera}
        </button>
        <button
          type="button"
          aria-pressed={inputMode === 'upload'}
          onclick={() => (inputMode = 'upload')}
        >
          {copy.boothTabUpload}
        </button>
      </div>

      {#if inputMode === 'camera'}
        <CameraStage
          {cameraState}
          {stream}
          error={cameraError}
          {mirror}
          {countdown}
          current={sequenceCurrent}
          total={sequenceTotal}
          onactivate={activateCamera}
          onretry={activateCamera}
          onupload={switchToUpload}
          oncancel={cancelSequence}
          onvideo={handleVideo}
        />
      {:else}
        <UploadPanel disabled={busy} onfiles={handleUploads} />
      {/if}

      {#if error}
        <StatusBanner tone="error" message={error} />
      {/if}
      {#if notice}
        <StatusBanner tone="info" message={notice} />
      {/if}

      <section class="frames" aria-labelledby="frames-heading">
        <div class="frames-head">
          <h2 id="frames-heading">{copy.framesTitle}</h2>
          <p>{copy.frameSelectHint}</p>
        </div>
        <div class="frame-grid">
          {#each Array.from({ length: targetCount }, (_, index) => index) as index (index)}
            <FrameSlot
              frame={frames[index]}
              {index}
              selected={selectedIndex === index}
              onselect={() => (selectedIndex = index)}
            />
          {/each}
        </div>
      </section>

      <StripStudio
        designs={catalog.designs}
        selectedId={selectedDesignId}
        photos={stripPhotos}
        papers={catalog.papers}
        filters={catalog.filters}
        backdrops={catalog.backdrops}
        {selectedPaperId}
        {selectedFilterId}
        {selectedBackdropId}
        onselect={selectDesign}
        onselectpaper={selectPaper}
        onselectfilter={selectFilter}
        onselectbackdrop={selectBackdrop}
      />
    </div>

    <aside class="side-col">
      <section class="settings" aria-labelledby="settings-heading">
        <h2 id="settings-heading">{copy.settingsTitle}</h2>

        <fieldset>
          <legend>{copy.targetLabel}</legend>
          <div class="choices">
            {#each CAPTURE_COUNTS as count (count)}
              <button
                type="button"
                aria-pressed={targetCount === count}
                disabled={frames.length > 0}
                onclick={() => setTargetCount(count)}
              >
                {copy.targetOption(count)}
              </button>
            {/each}
          </div>
          {#if frames.length > 0}
            <p class="hint">{copy.targetLocked}</p>
          {/if}
        </fieldset>

        <fieldset>
          <legend>{copy.timerLabel}</legend>
          <div class="choices">
            {#each TIMER_OPTIONS as seconds (seconds)}
              <button
                type="button"
                aria-pressed={timerSeconds === seconds}
                onclick={() => (timerSeconds = seconds)}
              >
                {copy.timerOption(seconds)}
              </button>
            {/each}
          </div>
        </fieldset>

        <div class="toggles">
          <button
            type="button"
            aria-pressed={mirror}
            onclick={() => (mirror = !mirror)}
          >
            {mirror ? copy.mirrorOn : copy.mirrorOff}
          </button>
          <button
            type="button"
            aria-pressed={sound}
            onclick={() => (sound = !sound)}
          >
            {sound ? copy.soundOn : copy.soundOff}
          </button>
          <button
            type="button"
            disabled={cameraState !== 'ready' || sequenceRunning}
            onclick={flipCamera}
          >
            {copy.flipCamera}
          </button>
        </div>

        <p class="facing">
          {facing === 'user' ? copy.facingUser : copy.facingEnvironment}
        </p>

        {#if inputMode === 'camera'}
          <div class="capture-actions">
            <button
              type="button"
              class="primary"
              disabled={!canSequence}
              onclick={startSequence}
            >
              {sequenceRunning
                ? copy.captureBusy
                : remaining > 0
                  ? copy.captureSequence(remaining)
                  : copy.framesFull}
            </button>
            <button type="button" disabled={!canSnap} onclick={snapOne}>
              {copy.captureOne}
            </button>
          </div>
        {/if}
      </section>

      {#if selectedFrame}
        <FrameEditor
          frame={selectedFrame}
          index={selectedIndex ?? 0}
          canRetake={inputMode === 'camera' && cameraState === 'ready' && !sequenceRunning}
          onretake={retakeSelected}
          onreplace={handleReplace}
          ondelete={deleteSelected}
          ontransform={transformSelected}
        />
      {/if}

      <button type="button" class="reset" onclick={() => (resetOpen = true)}>
        {copy.reset}
      </button>

      <p class="reload-note">{copy.boothReloadNote}</p>
    </aside>
  </div>

  <footer class="footer">{copy.footer}</footer>
</main>

<ResetDialog open={resetOpen} oncancel={cancelReset} onconfirm={confirmReset} />

<style>
  .page {
    width: min(100% - 2rem, 1120px);
    margin: 0 auto;
    padding: var(--space-8) 0 var(--space-6);
    display: grid;
    gap: var(--space-6);
  }

  .masthead {
    display: grid;
    gap: var(--space-2);
    justify-items: start;
  }

  .back {
    min-height: 44px;
    padding: var(--space-1) var(--space-3);
    border: 1px solid var(--color-line);
    border-radius: var(--radius-md);
    background: var(--color-surface);
    color: var(--color-accent);
    font-size: var(--text-sm);
    cursor: pointer;
  }

  .back:hover {
    background: var(--color-accent-soft);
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
    max-width: 64ch;
  }

  .layout {
    display: grid;
    gap: var(--space-6);
  }

  .main-col,
  .side-col {
    display: grid;
    gap: var(--space-4);
    align-content: start;
  }

  .tabs {
    display: flex;
    gap: var(--space-2);
  }

  .tabs button {
    min-height: 44px;
    padding: var(--space-2) var(--space-4);
    border: 1px solid var(--color-line);
    border-radius: var(--radius-md);
    background: var(--color-surface);
    color: var(--color-ink);
    font-weight: 600;
    cursor: pointer;
  }

  .tabs button[aria-pressed='true'] {
    border-color: var(--color-accent);
    background: var(--color-accent);
    color: var(--color-accent-ink);
  }

  .frames {
    display: grid;
    gap: var(--space-3);
  }

  .frames-head {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--space-2);
  }

  .frames-head h2 {
    margin: 0;
    font-size: var(--text-lg);
  }

  .frames-head p {
    margin: 0;
    color: var(--color-ink-muted);
    font-size: var(--text-sm);
  }

  .frame-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
    gap: var(--space-3);
  }

  .settings {
    display: grid;
    gap: var(--space-4);
    padding: var(--space-4);
    background: var(--color-surface);
    border: 1px solid var(--color-line);
    border-radius: var(--radius-lg);
    box-shadow: var(--shadow-1);
  }

  .settings h2 {
    margin: 0;
    font-size: var(--text-lg);
  }

  fieldset {
    display: grid;
    gap: var(--space-2);
    margin: 0;
    padding: 0;
    border: 0;
  }

  legend {
    padding: 0;
    font-size: var(--text-sm);
    font-weight: 600;
  }

  .choices {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }

  .choices button,
  .toggles button,
  .capture-actions button,
  .reset {
    min-height: 44px;
    padding: var(--space-2) var(--space-3);
    border: 1px solid var(--color-accent);
    border-radius: var(--radius-md);
    background: var(--color-surface);
    color: var(--color-accent);
    font-weight: 600;
    cursor: pointer;
  }

  .choices button[aria-pressed='true'],
  .toggles button[aria-pressed='true'] {
    background: var(--color-accent);
    color: var(--color-accent-ink);
  }

  button:disabled {
    cursor: not-allowed;
    opacity: 0.55;
  }

  button:hover:not(:disabled) {
    background: var(--color-accent-soft);
  }

  .choices button[aria-pressed='true']:hover:not(:disabled),
  .toggles button[aria-pressed='true']:hover:not(:disabled) {
    background: var(--color-accent);
  }

  .toggles {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }

  .facing {
    margin: 0;
    color: var(--color-ink-muted);
    font-size: var(--text-sm);
  }

  .capture-actions {
    display: grid;
    gap: var(--space-2);
  }

  .primary {
    background: var(--color-accent);
    color: var(--color-accent-ink);
  }

  .primary:hover:not(:disabled) {
    filter: brightness(1.08);
    background: var(--color-accent);
  }

  .hint {
    margin: 0;
    color: var(--color-ink-muted);
    font-size: var(--text-xs);
  }

  .reset {
    justify-self: start;
    border-color: var(--color-danger);
    color: var(--color-danger);
  }

  .reset:hover {
    background: #f7e6e6;
  }

  .reload-note {
    margin: 0;
    color: var(--color-ink-muted);
    font-size: var(--text-xs);
  }

  .footer {
    color: var(--color-ink-muted);
    font-size: var(--text-sm);
    text-align: center;
  }

  @media (min-width: 900px) {
    .layout {
      grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr);
    }
  }
</style>
