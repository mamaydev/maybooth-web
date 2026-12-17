<script lang="ts">
  import type { Catalog } from '../catalog/types';
  import { copy } from '../copy/id';
  import { resolveRoomLooks } from '../room/settings';
  import type {
    RoomSettingsPatch,
    RoomSnapshot
  } from '../room/types';
  import ParticipantTile from './ParticipantTile.svelte';
  import RoomCamera, { type RoomCameraState } from './RoomCamera.svelte';
  import RoomCode from './RoomCode.svelte';
  import RoomSettingsPanel from './RoomSettingsPanel.svelte';
  import StatusBanner from './StatusBanner.svelte';

  interface Props {
    snapshot: RoomSnapshot;
    catalog: Catalog;
    selfId: string;
    isHost: boolean;
    cameraState: RoomCameraState;
    stream?: MediaStream;
    cameraError: string;
    savingSettings?: boolean;
    busyReady?: boolean;
    busyStart?: boolean;
    actionError?: string;
    actionErrorCode?: string;
    onactivateCamera: () => void;
    onretryCamera: () => void;
    onvideo: (element: HTMLVideoElement | undefined) => void;
    onsettings: (patch: RoomSettingsPatch) => void;
    onready: () => void;
    onstart: () => void;
  }

  let {
    snapshot,
    catalog,
    selfId,
    isHost,
    cameraState,
    stream,
    cameraError,
    savingSettings = false,
    busyReady = false,
    busyStart = false,
    actionError = '',
    actionErrorCode = '',
    onactivateCamera,
    onretryCamera,
    onvideo,
    onsettings,
    onready,
    onstart
  }: Props = $props();

  const room = $derived(snapshot.room);
  const self = $derived(snapshot.members.find((member) => member.id === selfId));
  const allReady = $derived(
    snapshot.members.length > 0 && snapshot.members.every((member) => member.ready)
  );
  const canStart = $derived(
    isHost &&
      room.state === 'waiting' &&
      snapshot.members.length >= 2 &&
      allReady &&
      !busyStart
  );
  const looks = $derived.by(() => {
    try {
      return resolveRoomLooks(catalog, room.settings, room.capacity);
    } catch {
      return null;
    }
  });
  const invitePath = $derived(
    room.invite_path ?? `/room/${room.id}#kode=${room.invite_code ?? ''}`
  );
</script>

<section class="lobby" aria-labelledby="room-lobby-heading" data-testid="room-lobby">
  <header class="lobby-head">
    <div>
      <h2 id="room-lobby-heading">{copy.roomLobbyTitle}</h2>
      <p class="subtitle">{copy.roomWaitingState}</p>
    </div>
    <p class="count" data-testid="room-participant-count">
      {copy.roomParticipantCount(snapshot.members.length, room.capacity)}
    </p>
  </header>

  {#if isHost && room.invite_code}
    <RoomCode code={room.invite_code} {invitePath} />
  {/if}

  <section class="participants" aria-labelledby="room-participants-heading">
    <h3 id="room-participants-heading">{copy.roomParticipantsHeading}</h3>
    <div class="player-grid">
      {#each snapshot.members as member (member.id)}
        <ParticipantTile {member} isSelf={member.id === selfId} />
      {/each}
    </div>
  </section>

  <div class="columns">
    <div class="column">
      <RoomCamera
        {cameraState}
        {stream}
        error={cameraError}
        onactivate={onactivateCamera}
        onretry={onretryCamera}
        {onvideo}
      />

      <div class="actions">
        <button
          type="button"
          class="ready"
          aria-pressed={self?.ready ?? false}
          disabled={busyReady || room.state !== 'waiting'}
          data-testid="room-ready"
          onclick={onready}
        >
          {self?.ready ? copy.roomUnreadyAction : copy.roomReadyAction}
        </button>
        {#if isHost}
          <button
            type="button"
            class="primary"
            disabled={!canStart}
            data-testid="room-start"
            onclick={onstart}
          >
            {copy.roomStartAction}
          </button>
        {/if}
      </div>
      {#if isHost}
        <p class="hint">{copy.roomStartHint}</p>
      {/if}

      {#if actionError}
        <StatusBanner tone="error" message={actionError}>
          {#if actionErrorCode}
            <p class="code" data-testid="room-action-error-code">{copy.roomErrorCode(actionErrorCode)}</p>
          {/if}
        </StatusBanner>
      {/if}
    </div>

    <div class="column">
      {#if isHost}
        <RoomSettingsPanel
          {catalog}
          capacity={room.capacity}
          settings={room.settings}
          disabled={room.state !== 'waiting'}
          saving={savingSettings}
          onchange={onsettings}
        />
      {:else}
        <section class="summary" aria-labelledby="room-summary-heading" data-testid="room-settings-summary">
          <h3 id="room-summary-heading">{copy.roomSettingsReadonly}</h3>
          {#if looks}
            <dl>
              <div>
                <dt>{copy.stripDesignLegend}</dt>
                <dd data-testid="room-summary-design">{looks.design.name}</dd>
              </div>
              <div>
                <dt>{copy.stripPaperLegend}</dt>
                <dd data-testid="room-summary-paper">{looks.paper.name}</dd>
              </div>
              <div>
                <dt>{copy.stripFilterLegend}</dt>
                <dd data-testid="room-summary-filter">{looks.filter.name}</dd>
              </div>
              <div>
                <dt>{copy.stripBackdropLegend}</dt>
                <dd data-testid="room-summary-backdrop">
                  {looks.backdrop ? looks.backdrop.name : copy.roomSettingsBackdropOff}
                </dd>
              </div>
              <div>
                <dt>{copy.roomSettingsCountdown}</dt>
                <dd data-testid="room-summary-countdown">
                  {copy.roomSettingsCountdownOption(room.settings.countdown_seconds)}
                </dd>
              </div>
            </dl>
          {/if}
          <p class="hint">{copy.roomSettingsHostNote}</p>
        </section>
      {/if}
    </div>
  </div>
</section>

<style>
  .lobby {
    display: grid;
    gap: var(--space-6);
  }

  .lobby-head {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    justify-content: space-between;
    gap: var(--space-2);
  }

  .lobby-head h2 {
    margin: 0 0 var(--space-1);
    font-size: var(--text-xl);
  }

  .subtitle {
    margin: 0;
    color: var(--color-ink-muted);
    font-size: var(--text-sm);
  }

  .count {
    margin: 0;
    padding: var(--space-1) var(--space-3);
    border-radius: 999px;
    background: var(--color-accent-soft);
    color: var(--color-accent);
    font-size: var(--text-sm);
    font-weight: 600;
  }

  .participants {
    display: grid;
    gap: var(--space-3);
  }

  .participants h3 {
    margin: 0;
    font-size: var(--text-md);
  }

  .player-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
    gap: var(--space-3);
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

  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }

  .actions button {
    min-height: 44px;
    padding: var(--space-2) var(--space-4);
    border-radius: var(--radius-md);
    font-weight: 600;
    cursor: pointer;
  }

  .ready {
    border: 1px solid var(--color-accent);
    background: var(--color-surface);
    color: var(--color-accent);
  }

  .ready[aria-pressed='true'] {
    background: var(--color-accent);
    color: var(--color-accent-ink);
  }

  .ready:hover:not(:disabled) {
    background: var(--color-accent-soft);
  }

  .ready[aria-pressed='true']:hover:not(:disabled) {
    background: var(--color-accent);
  }

  .primary {
    border: 1px solid var(--color-accent);
    background: var(--color-accent);
    color: var(--color-accent-ink);
  }

  .primary:hover:not(:disabled) {
    filter: brightness(1.08);
  }

  button:disabled {
    cursor: not-allowed;
    opacity: 0.55;
  }

  .hint {
    margin: 0;
    color: var(--color-ink-muted);
    font-size: var(--text-xs);
  }

  .code {
    margin: 0;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: var(--text-xs);
  }

  .summary {
    display: grid;
    gap: var(--space-3);
    padding: var(--space-4);
    background: var(--color-surface);
    border: 1px solid var(--color-line);
    border-radius: var(--radius-lg);
    box-shadow: var(--shadow-1);
  }

  .summary h3 {
    margin: 0;
    font-size: var(--text-md);
  }

  .summary dl {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
    gap: var(--space-3);
    margin: 0;
  }

  .summary dl div {
    display: grid;
    gap: 2px;
  }

  .summary dt {
    color: var(--color-ink-muted);
    font-size: var(--text-xs);
  }

  .summary dd {
    margin: 0;
    font-size: var(--text-sm);
    font-weight: 600;
  }

  @media (min-width: 900px) {
    .columns {
      grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
      align-items: start;
    }
  }
</style>
