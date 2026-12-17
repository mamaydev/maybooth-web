<script lang="ts">
  import { onDestroy, onMount } from 'svelte';

  import {
    buildVideoConstraints,
    classifyCameraError
  } from '../camera/camera';
  import { captureVideoFrame } from '../camera/capture';
  import type { Catalog } from '../catalog/types';
  import { copy } from '../copy/id';
  import {
    deleteRoom,
    getRoom,
    issueEventsTicket,
    patchSettings,
    postConsent,
    postReady,
    postStart,
    uploadFrame
  } from '../room/api';
  import {
    RoomConnection,
    type RoomConnectionStatus
  } from '../room/connection';
  import {
    describeRoomError,
    type DescribedRoomError
  } from '../room/error-messages';
  import { isRoomApiError, isTerminalRoomCode } from '../room/errors';
  import {
    clearRoomSession,
    loadRoomSession,
    type StoredRoomSession
  } from '../room/storage';
  import {
    applyEvent,
    applySnapshot,
    findSelf,
    type RoomClientState
  } from '../room/state';
  import {
    captureTriggered,
    deadlinePassed,
    millisecondsUntil
  } from '../room/time';
  import {
    isTerminalState,
    type RoomInfo,
    type RoomServerMessage,
    type RoomSettingsPatch,
    type RoomSnapshot
  } from '../room/types';
  import { createIdempotencyKey } from '../room/upload';
  import ConsentDialog from './ConsentDialog.svelte';
  import RoomCapture, { type CapturePhase } from './RoomCapture.svelte';
  import type { RoomCameraState } from './RoomCamera.svelte';
  import RoomConfirmDialog from './RoomConfirmDialog.svelte';
  import RoomEntry from './RoomEntry.svelte';
  import RoomErrorDialog from './RoomErrorDialog.svelte';
  import RoomLobby from './RoomLobby.svelte';
  import RoomResult from './RoomResult.svelte';
  import StatusBanner from './StatusBanner.svelte';

  interface Props {
    roomId: string;
    catalog: Catalog;
    initialCode?: string;
    onleave: () => void;
  }

  let { roomId, catalog, initialCode = '', onleave }: Props = $props();

  interface TerminalNotice {
    message: string;
    code: string;
  }

  // svelte-ignore state_referenced_locally
  let session = $state.raw<StoredRoomSession | null>(loadRoomSession(roomId));
  let clientState = $state.raw<RoomClientState | null>(null);
  let connectionStatus = $state<RoomConnectionStatus>('connecting');
  let clockOffsetMs = $state(0);
  let nowMs = $state(Date.now());
  let loading = $state(false);
  let loadError = $state<DescribedRoomError | null>(null);
  let fatalError = $state<DescribedRoomError | null>(null);
  let terminalNotice = $state<TerminalNotice | null>(null);

  let cameraState = $state<RoomCameraState>('idle');
  let cameraError = $state('');
  let stream = $state.raw<MediaStream | undefined>(undefined);

  let capturePhase = $state<CapturePhase>('idle');
  let captureError = $state('');
  let captureErrorCode = $state('');
  let canRetryUpload = $state(false);

  let actionError = $state('');
  let actionErrorCode = $state('');
  let busyReady = $state(false);
  let busyStart = $state(false);
  let savingSettings = $state(false);
  let closeConfirmOpen = $state(false);
  let closeBusy = $state(false);
  let renewOpen = $state(false);
  let renewSubmitting = $state(false);

  let videoEl: HTMLVideoElement | undefined;
  let connection: RoomConnection | null = null;
  let ticker: ReturnType<typeof setInterval> | undefined;
  let initRun = 0;
  let destroyed = false;
  let cameraGeneration = 0;
  let captureInFlight = false;
  let uploadInFlight = false;
  let captureAttempted = false;
  let captureStartKey = '';
  let deadlineReconciled = false;
  let retentionReconciled = false;
  let pendingBlob: Blob | null = null;
  let pendingKey = '';
  let renewalAutoOpened = false;

  const snapshot = $derived(clientState?.snapshot ?? null);
  const room = $derived(snapshot?.room ?? null);
  const self = $derived(
    snapshot && session ? findSelf(snapshot, session.memberId) : undefined
  );
  const isHost = $derived((self?.role ?? session?.role) === 'host');
  const consentRenewNeeded = $derived(
    Boolean(
      self &&
        !self.consent_current &&
        room &&
        !isTerminalState(room.state) &&
        !terminalNotice
    )
  );
  const countdown = $derived.by(() => {
    const current = room;
    if (!current || current.state !== 'capturing' || !current.capture_at) {
      return null;
    }
    const remaining = millisecondsUntil(
      current.capture_at,
      clockOffsetMs,
      nowMs
    );
    if (remaining === null) {
      return null;
    }
    return Math.max(0, Math.ceil(remaining / 1000));
  });
  const deadlineRemaining = $derived.by(() => {
    const current = room;
    if (
      !current ||
      current.state !== 'capturing' ||
      !current.capture_deadline
    ) {
      return null;
    }
    const remaining = millisecondsUntil(
      current.capture_deadline,
      clockOffsetMs,
      nowMs
    );
    if (remaining === null) {
      return null;
    }
    return Math.max(0, Math.ceil(remaining / 1000));
  });
  const connectionLabel = $derived.by(() => {
    switch (connectionStatus) {
      case 'online':
        return copy.roomOnline;
      case 'connecting':
        return copy.roomConnecting;
      case 'reconnecting':
        return copy.roomReconnecting;
      default:
        return '';
    }
  });

  $effect(() => {
    if (consentRenewNeeded && !renewalAutoOpened) {
      renewalAutoOpened = true;
      renewOpen = true;
    }
    if (!consentRenewNeeded) {
      renewalAutoOpened = false;
      renewOpen = false;
    }
  });

  onMount(() => {
    if (session) {
      void startSession();
    }
  });

  onDestroy(() => {
    destroyed = true;
    initRun += 1;
    shutdownLive();
  });

  function stopCamera(): void {
    cameraGeneration += 1;
    const current = stream;
    stream = undefined;
    current?.getTracks().forEach((track) => track.stop());
    cameraState = 'idle';
    cameraError = '';
    videoEl = undefined;
  }

  function shutdownLive(): void {
    connection?.close();
    connection = null;
    if (ticker !== undefined) {
      clearInterval(ticker);
      ticker = undefined;
    }
    stopCamera();
  }

  function clearActionError(): void {
    actionError = '';
    actionErrorCode = '';
  }

  function handleActionError(error: unknown): void {
    const described = describeRoomError(error);
    actionError = described.message;
    actionErrorCode = described.code;
    if (isRoomApiError(error)) {
      if (error.code === 'consent_required') {
        renewOpen = true;
      }
      if (
        error.code === 'room_closed' ||
        error.code === 'room_expired' ||
        error.code === 'media_expired' ||
        error.code === 'invalid_credential' ||
        error.code === 'room_not_found'
      ) {
        void reconcile(true);
      }
    }
  }

  function terminalMessageFor(current: RoomInfo): string {
    if (current.state === 'expired') {
      switch (current.close_reason) {
        case 'retention_elapsed':
          return copy.roomTerminalRetention;
        case 'waiting_expired':
          return copy.roomTerminalWaitingExpired;
        default:
          return copy.roomTerminalExpired;
      }
    }
    if (current.state === 'closed') {
      switch (current.close_reason) {
        case 'host_closed':
          return copy.roomTerminalHostClosed;
        case 'capture_incomplete':
          return copy.roomTerminalCaptureIncomplete;
        default:
          return copy.roomTerminalClosed;
      }
    }
    return copy.roomTerminalClosed;
  }

  function enterTerminal(current: RoomInfo): void {
    if (terminalNotice) {
      return;
    }
    terminalNotice = {
      message: terminalMessageFor(current),
      code: current.state === 'expired' ? 'room_expired' : 'room_closed'
    };
    connection?.close();
    connection = null;
    if (ticker !== undefined) {
      clearInterval(ticker);
      ticker = undefined;
    }
    stopCamera();
    capturePhase = 'idle';
    pendingBlob = null;
    pendingKey = '';
    canRetryUpload = false;
  }

  function enterTerminalFromError(error: unknown): void {
    if (!isRoomApiError(error)) {
      return;
    }
    const code = error.code;
    let message: string = copy.roomTerminalClosed;
    if (code === 'room_expired') {
      message = copy.roomTerminalExpired;
    } else if (code === 'media_expired') {
      message = copy.roomTerminalRetention;
    }
    terminalNotice = { message, code };
    connection?.close();
    connection = null;
    if (ticker !== undefined) {
      clearInterval(ticker);
      ticker = undefined;
    }
    stopCamera();
  }

  function enterFatal(described: DescribedRoomError): void {
    fatalError = described;
    connection?.close();
    connection = null;
    if (ticker !== undefined) {
      clearInterval(ticker);
      ticker = undefined;
    }
    stopCamera();
    if (
      described.code === 'invalid_credential' ||
      described.code === 'room_not_found'
    ) {
      clearRoomSession(roomId);
    }
  }

  function isFatalCode(code: string): boolean {
    return (
      code === 'room_not_found' ||
      code === 'invalid_credential' ||
      code === 'forbidden'
    );
  }

  function adoptSnapshot(
    next: RoomSnapshot,
    options: { seedOffset?: boolean } = {}
  ): void {
    clientState = applySnapshot(clientState, next);
    if (options.seedOffset) {
      clockOffsetMs = next.room.server_time_ms - Date.now();
    }
    nowMs = Date.now();
    if (isTerminalState(next.room.state)) {
      enterTerminal(next.room);
      return;
    }
    if (next.room.state === 'result_available') {
      stopCamera();
    }
  }

  function handleServerMessage(message: RoomServerMessage): void {
    if (message.type === 'snapshot') {
      if (!session) {
        return;
      }
      adoptSnapshot(message.snapshot);
      return;
    }
    if (!clientState) {
      return;
    }
    const next = applyEvent(clientState, message);
    if (next === clientState) {
      return;
    }
    clientState = next;
    if (message.type === 'room.state_changed') {
      if (isTerminalState(message.state)) {
        enterTerminal(next.snapshot.room);
      } else if (message.state === 'result_available') {
        stopCamera();
      }
    }
  }

  function connectRealtime(): void {
    if (!session || destroyed) {
      return;
    }
    const token = session.token;
    const current = new RoomConnection({
      roomId,
      issueTicket: async () =>
        (await issueEventsTicket(roomId, token)).ticket,
      onMessage: handleServerMessage,
      onStatus: (status) => {
        connectionStatus = status;
      },
      onOffset: (offset) => {
        clockOffsetMs = offset;
        nowMs = Date.now();
      },
      onFatal: (error) => {
        if (isRoomApiError(error) && isTerminalRoomCode(error.code)) {
          enterTerminalFromError(error);
          return;
        }
        const described = describeRoomError(error);
        if (isFatalCode(described.code)) {
          enterFatal(described);
        }
      },
      onlineTarget: typeof window === 'undefined' ? undefined : window
    });
    connection = current;
    current.start();
  }

  function ensureTicker(): void {
    if (ticker !== undefined) {
      return;
    }
    ticker = setInterval(() => {
      tick();
    }, 50);
  }

  async function startSession(): Promise<void> {
    if (!session || destroyed) {
      return;
    }
    const run = ++initRun;
    shutdownLive();
    loading = true;
    loadError = null;
    fatalError = null;
    terminalNotice = null;
    clientState = null;
    connectionStatus = 'connecting';
    clearActionError();
    resetCaptureRuntime();
    const token = session.token;

    try {
      const snap = await getRoom(roomId, token);
      if (run !== initRun || destroyed || !session || session.token !== token) {
        return;
      }
      if (!findSelf(snap, session.memberId)) {
        enterFatal({
          code: 'invalid_credential',
          message: copy.roomInvalidCredential
        });
        return;
      }
      adoptSnapshot(snap, { seedOffset: true });
      if (terminalNotice || fatalError) {
        return;
      }
      ensureTicker();
      connectRealtime();
    } catch (error) {
      if (run !== initRun || destroyed) {
        return;
      }
      if (isRoomApiError(error)) {
        if (isTerminalRoomCode(error.code)) {
          if (
            error.code === 'media_expired' ||
            error.code === 'room_closed' ||
            error.code === 'room_expired'
          ) {
            enterTerminalFromError(error);
          } else {
            enterFatal(describeRoomError(error));
          }
          return;
        }
        if (isFatalCode(error.code)) {
          enterFatal(describeRoomError(error));
          return;
        }
      }
      loadError = describeRoomError(error);
    } finally {
      if (run === initRun) {
        loading = false;
      }
    }
  }

  function resetCaptureRuntime(): void {
    capturePhase = 'idle';
    captureError = '';
    captureErrorCode = '';
    canRetryUpload = false;
    pendingBlob = null;
    pendingKey = '';
    captureAttempted = false;
    captureStartKey = '';
    deadlineReconciled = false;
    retentionReconciled = false;
    captureInFlight = false;
    uploadInFlight = false;
  }

  async function reconcile(silent = false): Promise<void> {
    if (!session || destroyed || terminalNotice || fatalError) {
      return;
    }
    const token = session.token;
    try {
      const snap = await getRoom(roomId, token);
      if (destroyed || !session || session.token !== token || terminalNotice) {
        return;
      }
      adoptSnapshot(snap);
    } catch (error) {
      if (destroyed || terminalNotice) {
        return;
      }
      if (isRoomApiError(error)) {
        if (
          error.code === 'room_closed' ||
          error.code === 'room_expired' ||
          error.code === 'media_expired'
        ) {
          enterTerminalFromError(error);
          return;
        }
        if (isFatalCode(error.code)) {
          enterFatal(describeRoomError(error));
          return;
        }
        if (!silent) {
          handleActionError(error);
        }
      } else if (!silent) {
        handleActionError(error);
      }
    }
  }

  function tick(): void {
    const stamp = Date.now();
    nowMs = stamp;
    const currentState = clientState;
    if (!currentState) {
      return;
    }
    const currentRoom = currentState.snapshot.room;
    if (isTerminalState(currentRoom.state)) {
      return;
    }

    if (currentRoom.state === 'capturing' && currentRoom.start_at) {
      if (captureStartKey !== currentRoom.start_at) {
        captureStartKey = currentRoom.start_at;
        captureAttempted = false;
        deadlineReconciled = false;
        captureInFlight = false;
        uploadInFlight = false;
        pendingBlob = null;
        pendingKey = '';
        canRetryUpload = false;
        captureError = '';
        captureErrorCode = '';
        const ownFrame = session
          ? currentState.snapshot.frames.find(
              (frame) => frame.participant_id === session?.memberId
            )
          : undefined;
        if (ownFrame) {
          capturePhase = 'uploaded';
          captureAttempted = true;
        } else {
          capturePhase = 'idle';
        }
      }

      if (
        !deadlineReconciled &&
        currentRoom.capture_deadline &&
        deadlinePassed(currentRoom.capture_deadline, clockOffsetMs, stamp)
      ) {
        deadlineReconciled = true;
        void reconcile(true);
      }

      if (
        !captureAttempted &&
        currentRoom.capture_at &&
        captureTriggered(currentRoom.capture_at, clockOffsetMs, stamp)
      ) {
        captureAttempted = true;
        void captureNow();
      }
    } else if (
      currentRoom.state === 'result_available' &&
      currentRoom.media_delete_at &&
      !retentionReconciled &&
      deadlinePassed(currentRoom.media_delete_at, clockOffsetMs, stamp)
    ) {
      retentionReconciled = true;
      void reconcile(true);
    }
  }

  function handleVideo(element: HTMLVideoElement | undefined): void {
    videoEl = element;
  }

  async function activateCamera(): Promise<void> {
    if (cameraState === 'requesting' || cameraState === 'ready') {
      return;
    }
    const generation = ++cameraGeneration;
    cameraError = '';
    cameraState = 'requesting';
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new DOMException('Kamera tidak didukung.', 'NotSupportedError');
      }
      const next = await navigator.mediaDevices.getUserMedia(
        buildVideoConstraints('user')
      );
      if (generation !== cameraGeneration || destroyed) {
        next.getTracks().forEach((track) => {
          track.stop();
        });
        return;
      }
      const previous = stream;
      previous?.getTracks().forEach((track) => {
        track.stop();
      });
      stream = next;
      cameraState = 'ready';
    } catch (error) {
      if (generation !== cameraGeneration) {
        return;
      }
      stream?.getTracks().forEach((track) => {
        track.stop();
      });
      stream = undefined;
      cameraState = classifyCameraError(error);
      cameraError =
        cameraState === 'denied'
          ? copy.roomCameraDenied
          : copy.roomCameraUnavailable;
    }
  }

  function waitForVideo(video: HTMLVideoElement): Promise<void> {
    if (video.videoWidth > 0) {
      return Promise.resolve();
    }
    return new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => {
        cleanup();
        reject(new Error(copy.roomCameraNotReady));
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

  function setCaptureFailure(message: string, code = ''): void {
    capturePhase = 'error';
    captureError = message;
    captureErrorCode = code;
  }

  async function uploadPending(): Promise<void> {
    if (!session || destroyed || uploadInFlight) {
      return;
    }
    const blob = pendingBlob;
    const key = pendingKey;
    if (!blob || !key) {
      return;
    }
    const token = session.token;
    uploadInFlight = true;
    capturePhase = 'uploading';
    captureError = '';
    captureErrorCode = '';
    canRetryUpload = false;

    try {
      const response = await uploadFrame(roomId, token, blob, key);
      if (destroyed || !session || session.token !== token) {
        return;
      }
      capturePhase = 'uploaded';
      canRetryUpload = false;
      if (response.room_state === 'result_available') {
        stopCamera();
      }
      await reconcile(true);
    } catch (error) {
      if (destroyed || !session || session.token !== token) {
        return;
      }
      const described = describeRoomError(error);
      setCaptureFailure(described.message, described.code);
      const terminalCode =
        isRoomApiError(error) && isTerminalRoomCode(error.code);
      const closedCode =
        isRoomApiError(error) &&
        (error.code === 'capture_closed' || error.code === 'invalid_state');
      const consentCode =
        isRoomApiError(error) && error.code === 'consent_required';
      canRetryUpload =
        !terminalCode && !closedCode && !consentCode && Boolean(pendingBlob && pendingKey);
      if (consentCode) {
        renewOpen = true;
      }
      if (terminalCode || closedCode) {
        await reconcile(true);
      }
    } finally {
      uploadInFlight = false;
    }
  }

  async function captureNow(): Promise<void> {
    if (captureInFlight || uploadInFlight || !session || destroyed) {
      return;
    }
    const currentRoom = clientState?.snapshot.room;
    if (!currentRoom || currentRoom.state !== 'capturing') {
      return;
    }
    captureInFlight = true;
    pendingBlob = null;
    pendingKey = '';
    canRetryUpload = false;
    captureError = '';
    captureErrorCode = '';
    capturePhase = 'capturing';

    try {
      const video = videoEl;
      if (cameraState !== 'ready' || !video) {
        setCaptureFailure(copy.roomCameraNotReady);
        return;
      }
      await waitForVideo(video);
      if (destroyed) {
        return;
      }
      const blob = await captureVideoFrame(video, true);
      pendingBlob = blob;
      pendingKey = createIdempotencyKey();
    } catch {
      setCaptureFailure(copy.roomCaptureFailed);
      return;
    } finally {
      captureInFlight = false;
    }

    if (pendingBlob && pendingKey) {
      await uploadPending();
    }
  }

  function retryUpload(): void {
    void uploadPending();
  }

  function retake(): void {
    if (uploadInFlight) {
      return;
    }
    pendingBlob = null;
    pendingKey = '';
    canRetryUpload = false;
    void captureNow();
  }

  async function toggleReady(): Promise<void> {
    if (!session || !self || busyReady) {
      return;
    }
    clearActionError();
    busyReady = true;
    const token = session.token;
    try {
      const snap = await postReady(roomId, token, !self.ready);
      if (destroyed || !session || session.token !== token) {
        return;
      }
      adoptSnapshot(snap);
    } catch (error) {
      if (!destroyed) {
        handleActionError(error);
      }
    } finally {
      busyReady = false;
    }
  }

  async function updateSettings(patch: RoomSettingsPatch): Promise<void> {
    if (!session || !isHost || savingSettings) {
      return;
    }
    if (!room || room.state !== 'waiting') {
      return;
    }
    clearActionError();
    savingSettings = true;
    const token = session.token;
    try {
      const snap = await patchSettings(roomId, token, patch);
      if (destroyed || !session || session.token !== token) {
        return;
      }
      adoptSnapshot(snap);
    } catch (error) {
      if (!destroyed) {
        handleActionError(error);
      }
    } finally {
      savingSettings = false;
    }
  }

  async function startRoom(): Promise<void> {
    if (!session || !isHost || busyStart) {
      return;
    }
    clearActionError();
    busyStart = true;
    const token = session.token;
    try {
      const snap = await postStart(roomId, token);
      if (destroyed || !session || session.token !== token) {
        return;
      }
      adoptSnapshot(snap);
    } catch (error) {
      if (!destroyed) {
        handleActionError(error);
      }
    } finally {
      busyStart = false;
    }
  }

  async function confirmClose(): Promise<void> {
    if (!session || closeBusy) {
      return;
    }
    clearActionError();
    closeBusy = true;
    const token = session.token;
    try {
      const snap = await deleteRoom(roomId, token);
      if (destroyed || !session || session.token !== token) {
        return;
      }
      closeConfirmOpen = false;
      adoptSnapshot(snap);
      if (isTerminalState(snap.room.state)) {
        enterTerminal(snap.room);
      }
    } catch (error) {
      closeConfirmOpen = false;
      if (!destroyed) {
        handleActionError(error);
      }
    } finally {
      closeBusy = false;
    }
  }

  async function acceptRenew(): Promise<void> {
    if (!session || !room || renewSubmitting) {
      return;
    }
    renewSubmitting = true;
    const token = session.token;
    try {
      const snap = await postConsent(roomId, token, room.policy_version);
      if (destroyed || !session || session.token !== token) {
        return;
      }
      adoptSnapshot(snap);
      renewOpen = false;
      clearActionError();
    } catch (error) {
      renewOpen = false;
      if (!destroyed) {
        handleActionError(error);
      }
    } finally {
      renewSubmitting = false;
    }
  }

  function handleJoined(): void {
    if (typeof location !== 'undefined' && location.hash) {
      // Fragmen undangan sudah dikonsumsi; hilangkan dari address bar agar
      // tidak ikut terbaca ulang saat reload atau dibagikan tanpa sengaja.
      window.history.replaceState(
        null,
        '',
        `${location.pathname}${location.search}`
      );
    }
    session = loadRoomSession(roomId);
    if (session) {
      void startSession();
    }
  }

  function handleFatalClose(): void {
    fatalError = null;
    onleave();
  }

  function handleResultTerminal(error: unknown): void {
    if (!isRoomApiError(error)) {
      return;
    }
    if (isTerminalRoomCode(error.code)) {
      enterTerminalFromError(error);
    }
  }

  function retryLoad(): void {
    void startSession();
  }
</script>

{#if !session}
  <RoomEntry
    mode="join"
    {roomId}
    {initialCode}
    onenter={handleJoined}
    onback={onleave}
  />
{:else}
  <main class="page">
    <header class="masthead">
      <button
        type="button"
        class="back"
        data-testid="room-back"
        onclick={onleave}
      >
        {copy.roomBack}
      </button>
      <div class="title-row">
        <div>
          <p class="eyebrow">{copy.appName} · {copy.roomEyebrow}</p>
          <h1>{room ? copy.roomHeading(room.capacity) : copy.roomEyebrow}</h1>
        </div>
        {#if snapshot && isHost && !terminalNotice && !fatalError}
          <button
            type="button"
            class="close-room"
            data-testid="room-close"
            onclick={() => {
              closeConfirmOpen = true;
            }}
          >
            {copy.roomCloseAction}
          </button>
        {/if}
      </div>
      {#if snapshot && !terminalNotice && !fatalError && connectionLabel}
        <p
          class="connection"
          class:online={connectionStatus === 'online'}
          role="status"
          data-testid="room-connection-status"
          data-status={connectionStatus}
        >
          {connectionLabel}
        </p>
      {/if}
    </header>

    {#if fatalError}
      <section class="fatal" data-testid="room-fatal">
        <p>{fatalError.message}</p>
      </section>
    {:else if loading && !snapshot}
      <section class="status-card" role="status" data-testid="room-loading">
        <p>{copy.roomConnecting}</p>
      </section>
    {:else if loadError && !snapshot}
      <section class="status-card" data-testid="room-load-error">
        <StatusBanner tone="error" message={loadError.message}>
          <p class="code" data-testid="room-load-error-code">
            {copy.roomErrorCode(loadError.code)}
          </p>
          <button
            type="button"
            class="secondary"
            data-testid="room-load-retry"
            onclick={retryLoad}
          >
            {copy.roomRetry}
          </button>
        </StatusBanner>
      </section>
    {:else if terminalNotice}
      <section class="terminal" data-testid="room-terminal">
        <h2>{copy.roomTerminalTitle}</h2>
        <p class="terminal-message" data-testid="room-terminal-message">
          {terminalNotice.message}
        </p>
        <p class="code" data-testid="room-terminal-code">
          {copy.roomErrorCode(terminalNotice.code)}
        </p>
        <button
          type="button"
          class="primary"
          data-testid="room-terminal-back"
          onclick={onleave}
        >
          {copy.roomTerminalBack}
        </button>
      </section>
    {:else if snapshot && room}
      {#if consentRenewNeeded && !renewOpen}
        <StatusBanner tone="warning" message={copy.roomConsentRequiredError}>
          <button
            type="button"
            class="secondary"
            data-testid="room-renew-open"
            onclick={() => {
              renewOpen = true;
            }}
          >
            {copy.roomConsentRenewAction}
          </button>
        </StatusBanner>
      {/if}

      {#if actionError}
        <div data-testid="room-action-error-wrap">
          <StatusBanner tone="error" message={actionError}>
            {#if actionErrorCode}
              <p class="code" data-testid="room-action-error-code">
                {copy.roomErrorCode(actionErrorCode)}
              </p>
            {/if}
          </StatusBanner>
        </div>
      {/if}

      {#if room.state === 'waiting'}
        <RoomLobby
          {snapshot}
          {catalog}
          selfId={session.memberId}
          {isHost}
          {cameraState}
          {stream}
          {cameraError}
          {savingSettings}
          {busyReady}
          {busyStart}
          onactivateCamera={() => {
            void activateCamera();
          }}
          onretryCamera={() => {
            void activateCamera();
          }}
          onvideo={handleVideo}
          onsettings={(patch) => {
            void updateSettings(patch);
          }}
          onready={() => {
            void toggleReady();
          }}
          onstart={() => {
            void startRoom();
          }}
        />
      {:else if room.state === 'capturing'}
        <RoomCapture
          {snapshot}
          selfId={session.memberId}
          {cameraState}
          {stream}
          {cameraError}
          phase={capturePhase}
          {captureError}
          {captureErrorCode}
          {countdown}
          {deadlineRemaining}
          {canRetryUpload}
          onactivateCamera={() => {
            void activateCamera();
          }}
          onretryCamera={() => {
            void activateCamera();
          }}
          onvideo={handleVideo}
          oncapture={() => {
            void captureNow();
          }}
          onretryupload={retryUpload}
          onretake={retake}
        />
      {:else if room.state === 'result_available'}
        <RoomResult
          {snapshot}
          {catalog}
          {roomId}
          token={session.token}
          onterminal={handleResultTerminal}
        />
      {/if}
    {:else}
      <section class="status-card" role="status" data-testid="room-loading">
        <p>{copy.roomConnecting}</p>
      </section>
    {/if}

    <RoomConfirmDialog
      open={closeConfirmOpen}
      title={copy.roomCloseConfirmTitle}
      body={copy.roomCloseConfirmBody}
      confirmLabel={copy.roomCloseConfirmAccept}
      cancelLabel={copy.roomCloseConfirmCancel}
      busy={closeBusy}
      onconfirm={() => {
        void confirmClose();
      }}
      oncancel={() => {
        if (!closeBusy) {
          closeConfirmOpen = false;
        }
      }}
    />

    {#if room}
      <ConsentDialog
        open={renewOpen && consentRenewNeeded}
        policyVersion={room.policy_version}
        renew
        submitting={renewSubmitting}
        onaccept={() => {
          void acceptRenew();
        }}
        oncancel={() => {
          if (!renewSubmitting) {
            renewOpen = false;
          }
        }}
      />
    {/if}

    <RoomErrorDialog
      open={Boolean(fatalError)}
      message={fatalError?.message ?? ''}
      code={fatalError?.code ?? ''}
      onclose={handleFatalClose}
    />
  </main>
{/if}

<style>
  .page {
    width: min(100% - 2rem, 1120px);
    margin: 0 auto;
    padding: var(--space-6) 0 var(--space-8);
    display: grid;
    gap: var(--space-4);
  }

  .masthead {
    display: grid;
    gap: var(--space-2);
    justify-items: start;
  }

  .title-row {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    justify-content: space-between;
    gap: var(--space-3);
    width: 100%;
  }

  .title-row > div {
    display: grid;
    gap: var(--space-1);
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

  .back,
  .secondary,
  .close-room {
    min-height: 44px;
    padding: var(--space-2) var(--space-4);
    border-radius: var(--radius-md);
    font-weight: 600;
    cursor: pointer;
  }

  .back,
  .secondary {
    border: 1px solid var(--color-accent);
    background: var(--color-surface);
    color: var(--color-accent);
  }

  .back:hover,
  .secondary:hover {
    background: var(--color-accent-soft);
  }

  .close-room {
    border: 1px solid var(--color-danger);
    background: var(--color-surface);
    color: var(--color-danger);
  }

  .close-room:hover {
    background: #f7e6e6;
  }

  .connection {
    margin: 0;
    padding: var(--space-1) var(--space-3);
    border-radius: 999px;
    background: var(--color-surface-muted);
    color: var(--color-ink-muted);
    font-size: var(--text-xs);
    font-weight: 600;
  }

  .connection.online {
    background: var(--color-accent-soft);
    color: var(--color-accent);
  }

  .status-card {
    padding: var(--space-4);
    background: var(--color-surface);
    border: 1px solid var(--color-line);
    border-radius: var(--radius-lg);
  }

  .status-card p {
    margin: 0;
  }

  .terminal {
    display: grid;
    justify-items: start;
    gap: var(--space-3);
    padding: var(--space-6);
    background: var(--color-surface);
    border: 1px solid var(--color-line);
    border-radius: var(--radius-lg);
    box-shadow: var(--shadow-1);
  }

  .terminal h2 {
    margin: 0;
    font-size: var(--text-xl);
  }

  .terminal-message {
    margin: 0;
    color: var(--color-ink-muted);
  }

  .code {
    margin: 0;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: var(--text-xs);
  }

  .primary {
    min-height: 44px;
    padding: var(--space-2) var(--space-4);
    border: 1px solid var(--color-accent);
    border-radius: var(--radius-md);
    background: var(--color-accent);
    color: var(--color-accent-ink);
    font-weight: 600;
    cursor: pointer;
  }

  .primary:hover {
    filter: brightness(1.08);
  }

  .fatal {
    padding: var(--space-4);
    background: var(--color-surface);
    border: 1px solid var(--color-line);
    border-radius: var(--radius-lg);
  }

  .fatal p {
    margin: 0;
    color: var(--color-ink-muted);
  }
</style>
