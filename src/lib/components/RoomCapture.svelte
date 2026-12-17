<script lang="ts">
  import { copy } from '../copy/id';
  import type { RoomSnapshot } from '../room/types';
  import ParticipantTile from './ParticipantTile.svelte';
  import RoomCamera, { type RoomCameraState } from './RoomCamera.svelte';
  import StatusBanner from './StatusBanner.svelte';

  export type CapturePhase =
    | 'idle'
    | 'capturing'
    | 'uploading'
    | 'uploaded'
    | 'error';

  interface Props {
    snapshot: RoomSnapshot;
    selfId: string;
    cameraState: RoomCameraState;
    stream?: MediaStream;
    cameraError: string;
    phase: CapturePhase;
    captureError?: string;
    captureErrorCode?: string;
    countdown: number | null;
    deadlineRemaining: number | null;
    canRetryUpload?: boolean;
    onactivateCamera: () => void;
    onretryCamera: () => void;
    onvideo: (element: HTMLVideoElement | undefined) => void;
    oncapture: () => void;
    onretryupload: () => void;
    onretake: () => void;
  }

  let {
    snapshot,
    selfId,
    cameraState,
    stream,
    cameraError,
    phase,
    captureError = '',
    captureErrorCode = '',
    countdown,
    deadlineRemaining,
    canRetryUpload = false,
    onactivateCamera,
    onretryCamera,
    onvideo,
    oncapture,
    onretryupload,
    onretake
  }: Props = $props();

  const room = $derived(snapshot.room);
  const uploadedIds = $derived(
    new Set(snapshot.frames.map((frame) => frame.participant_id))
  );
  const showCountdown = $derived(phase !== 'uploaded' && countdown !== null);
  const windowClosed = $derived(
    deadlineRemaining !== null && deadlineRemaining <= 0
  );
</script>

<section class="capture" aria-labelledby="room-capture-heading" data-testid="room-capture">
  <header class="head">
    <h2 id="room-capture-heading">{copy.roomCapturingTitle}</h2>
    <p class="intro">{copy.roomCapturingIntro}</p>
    {#if deadlineRemaining !== null}
      <p
        class="deadline"
        class:closed={windowClosed}
        role="status"
        data-testid="room-capture-window"
      >
        {windowClosed
          ? copy.roomCaptureWindowClosed
          : copy.roomCaptureWindowLeft(deadlineRemaining)}
      </p>
    {/if}
  </header>

  <div class="columns">
    <div class="column">
      <RoomCamera
        {cameraState}
        {stream}
        error={cameraError}
        onactivate={onactivateCamera}
        onretry={onretryCamera}
        {onvideo}
      >
        {#snippet overlay()}
          {#if showCountdown}
            <div
              class="countdown"
              role="status"
              aria-live="assertive"
              data-testid="room-countdown"
              data-countdown={countdown}
              data-phase={phase}
            >
              <p class="number">{countdown === 0 ? copy.countdownSmile : countdown}</p>
              <p class="progress">{copy.roomCapturingIntro}</p>
            </div>
          {/if}
        {/snippet}
      </RoomCamera>

      {#if phase === 'uploaded'}
        <StatusBanner tone="success" message={copy.roomUploaded} />
      {:else if phase === 'uploading'}
        <StatusBanner tone="info" message={copy.roomUploading} />
      {:else if phase === 'capturing'}
        <StatusBanner tone="info" message={copy.roomCapturingBusy} />
      {:else if phase === 'error'}
        <StatusBanner tone="error" message={captureError || copy.roomCaptureFailed}>
          {#if captureErrorCode}
            <p class="code" data-testid="room-capture-error-code">
              {copy.roomErrorCode(captureErrorCode)}
            </p>
          {/if}
          {#if canRetryUpload}
            <button type="button" data-testid="room-upload-retry" onclick={onretryupload}>
              {copy.roomUploadRetry}
            </button>
          {:else if !windowClosed}
            <button type="button" data-testid="room-capture-retry" onclick={oncapture}>
              {copy.roomCaptureNow}
            </button>
          {/if}
        </StatusBanner>
      {:else if countdown === 0 && cameraState !== 'ready'}
        <StatusBanner tone="warning" message={copy.roomCameraNotReady} />
      {/if}

      <div class="actions">
        {#if phase === 'uploaded' && !windowClosed}
          <button type="button" class="secondary" data-testid="room-retake" onclick={onretake}>
            {copy.roomRetake}
          </button>
        {/if}
      </div>

      <p class="progress-text" role="status" aria-live="polite" data-testid="room-frame-progress">
        {copy.roomFrameProgress(snapshot.frames.length, room.capacity)}
      </p>
    </div>

    <div class="column">
      <section class="members" aria-labelledby="capture-members-heading">
        <h3 id="capture-members-heading">{copy.roomParticipantsHeading}</h3>
        <div class="player-grid">
          {#each snapshot.members as member (member.id)}
            <div data-testid={`capture-member-${member.id}`} data-uploaded={uploadedIds.has(member.id) ? 'true' : 'false'}>
              <ParticipantTile
                {member}
                isSelf={member.id === selfId}
                uploaded={uploadedIds.has(member.id)}
              />
            </div>
          {/each}
        </div>
      </section>
    </div>
  </div>
</section>

<style>
  .capture {
    display: grid;
    gap: var(--space-6);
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

  .deadline {
    margin: 0;
    justify-self: start;
    padding: var(--space-1) var(--space-3);
    border-radius: 999px;
    background: var(--color-accent-soft);
    color: var(--color-accent);
    font-size: var(--text-xs);
    font-weight: 700;
  }

  .deadline.closed {
    background: #f7e6e6;
    color: var(--color-danger);
  }

  .columns {
    display: grid;
    gap: var(--space-6);
  }

  .column {
    display: grid;
    gap: var(--space-4);
    align-content: start;
    min-width: 0;
  }

  .countdown {
    position: absolute;
    inset: 0;
    display: grid;
    place-content: center;
    justify-items: center;
    gap: var(--space-2);
    padding: var(--space-4);
    background: rgb(27 26 23 / 66%);
    color: #fff;
    text-align: center;
  }

  .number {
    margin: 0;
    font-size: 3rem;
    font-weight: 800;
    line-height: 1;
  }

  .countdown .progress {
    margin: 0;
    font-size: var(--text-sm);
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }

  .actions button,
  .code + button {
    min-height: 44px;
    padding: var(--space-2) var(--space-4);
    border: 1px solid var(--color-accent);
    border-radius: var(--radius-md);
    background: var(--color-surface);
    color: var(--color-accent);
    font-weight: 600;
    cursor: pointer;
  }

  .actions button:hover,
  .code + button:hover {
    background: var(--color-accent-soft);
  }

  .progress-text {
    margin: 0;
    font-weight: 600;
  }

  .code {
    margin: 0;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: var(--text-xs);
  }

  .members {
    display: grid;
    gap: var(--space-3);
  }

  .members h3 {
    margin: 0;
    font-size: var(--text-md);
  }

  .player-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
    gap: var(--space-3);
  }

  @media (min-width: 900px) {
    .columns {
      grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
      align-items: start;
    }
  }
</style>
