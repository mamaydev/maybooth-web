<script lang="ts">
  import { copy } from '../copy/id';
  import type { RoomMember } from '../room/types';

  interface Props {
    member: RoomMember;
    isSelf?: boolean;
    uploaded?: boolean | null;
  }

  let { member, isSelf = false, uploaded = null }: Props = $props();
</script>

<article
  class="tile"
  data-testid={`participant-${member.id}`}
  data-role={member.role}
  data-ready={member.ready ? 'true' : 'false'}
  data-connected={member.connected ? 'true' : 'false'}
  aria-label={`${member.display_name}${isSelf ? ` (${copy.roomYou})` : ''}`}
>
  <header class="head">
    <h3>{member.display_name}</h3>
    <div class="badges">
      {#if isSelf}
        <span class="badge you">{copy.roomYou}</span>
      {/if}
      <span class="badge role">
        {member.role === 'host' ? copy.roomRoleHost : copy.roomRoleParticipant}
      </span>
    </div>
  </header>
  <dl class="facts">
    <div>
      <dt>Status siap</dt>
      <dd class:ok={member.ready} data-testid={`participant-ready-${member.id}`}>
        {member.ready ? copy.roomReadyBadge : copy.roomNotReadyBadge}
      </dd>
    </div>
    <div>
      <dt>Koneksi</dt>
      <dd class:ok={member.connected} data-testid={`participant-connected-${member.id}`}>
        {member.connected ? copy.roomConnectedBadge : copy.roomDisconnectedBadge}
      </dd>
    </div>
    {#if uploaded !== null}
      <div>
        <dt>Foto</dt>
        <dd class:ok={uploaded} data-testid={`participant-upload-${member.id}`}>
          {uploaded ? copy.roomMemberUploaded : copy.roomMemberWaiting}
        </dd>
      </div>
    {/if}
  </dl>
</article>

<style>
  .tile {
    display: grid;
    gap: var(--space-2);
    padding: var(--space-3);
    background: var(--color-surface);
    border: 1px solid var(--color-line);
    border-radius: var(--radius-md);
    box-shadow: var(--shadow-1);
  }

  .head {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--space-2);
  }

  h3 {
    margin: 0;
    font-size: var(--text-md);
    overflow-wrap: anywhere;
  }

  .badges {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1);
  }

  .badge {
    padding: 0 var(--space-2);
    border-radius: 999px;
    font-size: var(--text-xs);
    font-weight: 600;
    background: var(--color-surface-muted);
    color: var(--color-ink-muted);
  }

  .badge.you {
    background: var(--color-accent-soft);
    color: var(--color-accent);
  }

  .facts {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(110px, 1fr));
    gap: var(--space-2);
    margin: 0;
  }

  .facts div {
    display: grid;
    gap: 2px;
  }

  dt {
    color: var(--color-ink-muted);
    font-size: var(--text-xs);
  }

  dd {
    margin: 0;
    font-size: var(--text-sm);
    font-weight: 600;
    color: var(--color-warning);
  }

  dd.ok {
    color: var(--color-success);
  }
</style>
