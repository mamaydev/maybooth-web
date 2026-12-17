<script lang="ts">
  import { copy } from '../copy/id';
  import { createRoom, joinRoom } from '../room/api';
  import {
    describeRoomError,
    roomNameError,
    validateRoomName
  } from '../room/error-messages';
  import { errorFields } from '../room/errors';
  import { saveRoomSession } from '../room/storage';
  import {
    ROOM_CAPACITIES,
    ROOM_POLICY_VERSION,
    type RoomCapacity
  } from '../room/types';
  import ConsentDialog from './ConsentDialog.svelte';

  interface Props {
    mode?: 'create' | 'join';
    roomId?: string;
    initialCode?: string;
    onenter: (roomId: string) => void;
    onback: () => void;
  }

  let {
    mode = 'create',
    roomId = '',
    initialCode = '',
    onenter,
    onback
  }: Props = $props();

  let capacity = $state<RoomCapacity>(2);
  let displayName = $state('');
  // svelte-ignore state_referenced_locally
  let code = $state(initialCode ?? '');
  let consentOpen = $state(false);
  let submitting = $state(false);
  let nameError = $state('');
  let codeError = $state('');
  let formError = $state('');
  let errorCode = $state('');

  const title = $derived(
    mode === 'create' ? copy.roomCreateTitle : copy.roomJoinTitle
  );
  const intro = $derived(
    mode === 'create' ? copy.roomCreateIntro : copy.roomJoinIntro
  );

  function clearErrors(): void {
    nameError = '';
    codeError = '';
    formError = '';
    errorCode = '';
  }

  function validate(): boolean {
    clearErrors();
    const nameResult = validateRoomName(displayName);
    if (nameResult) {
      nameError = roomNameError(nameResult);
    }
    if (mode === 'join' && code.trim() === '') {
      codeError = copy.roomCodeRequired;
    }
    if (nameError || codeError) {
      formError = copy.roomValidationSummary;
      return false;
    }
    return true;
  }

  function submit(event: SubmitEvent): void {
    event.preventDefault();
    if (submitting) {
      return;
    }
    if (validate()) {
      consentOpen = true;
    }
  }

  async function acceptConsent(): Promise<void> {
    if (submitting) {
      return;
    }
    submitting = true;
    clearErrors();
    const consent = { accepted: true as const, policy_version: ROOM_POLICY_VERSION };
    const normalizedName = displayName.trim().normalize('NFC');
    try {
      if (mode === 'create') {
        const response = await createRoom({
          capacity,
          display_name: normalizedName,
          consent
        });
        const id = response.snapshot.room.id;
        saveRoomSession(id, {
          token: response.token,
          memberId: response.member.id,
          role: response.member.role
        });
        consentOpen = false;
        onenter(id);
      } else {
        const response = await joinRoom(roomId, {
          code: code.trim().toUpperCase(),
          display_name: normalizedName,
          consent
        });
        saveRoomSession(roomId, {
          token: response.token,
          memberId: response.member.id,
          role: response.member.role
        });
        consentOpen = false;
        onenter(roomId);
      }
    } catch (error) {
      consentOpen = false;
      const fields = errorFields(error);
      if (fields.display_name) {
        nameError = roomNameError(fields.display_name);
      }
      if (fields.code) {
        codeError =
          fields.code === 'required' ? copy.roomCodeRequired : copy.roomInvalidJoinCode;
      }
      if (fields.consent) {
        formError = copy.roomConsentInvalid;
      }
      const described = describeRoomError(error);
      if (!formError) {
        formError =
          described.message === copy.roomValidationSummary
            ? copy.roomValidationSummary
            : described.message;
      }
      errorCode = described.code;
    } finally {
      submitting = false;
    }
  }
</script>

<main class="page">
  <header class="masthead">
    <button type="button" class="back" data-testid="room-entry-back" onclick={onback}>
      {copy.roomBack}
    </button>
    <p class="eyebrow">{copy.appName} · {copy.roomEyebrow}</p>
    <h1>{title}</h1>
    <p class="intro">{intro}</p>
  </header>

  <div class="layout">
    <form class="card" novalidate onsubmit={submit}>
      {#if mode === 'create'}
        <fieldset class="capacities">
          <legend>{copy.roomCapacityLabel}</legend>
          <div class="capacity-options">
            {#each ROOM_CAPACITIES as count (count)}
              <label class="capacity" class:selected={capacity === count}>
                <input
                  type="radio"
                  name="room-capacity"
                  value={count}
                  checked={capacity === count}
                  data-testid={`room-capacity-${count}`}
                  onchange={() => {
                    capacity = count;
                    clearErrors();
                  }}
                />
                <span>{copy.roomCapacityOption(count)}</span>
              </label>
            {/each}
          </div>
        </fieldset>
      {/if}

      {#if mode === 'join'}
        <div class="field">
          <label for="room-code">{copy.roomCodeLabel}</label>
          <input
            id="room-code"
            name="code"
            type="text"
            inputmode="text"
            autocomplete="off"
            autocapitalize="characters"
            spellcheck="false"
            placeholder="ABCD2345"
            class="code-input"
            aria-invalid={codeError ? 'true' : 'false'}
            aria-describedby={codeError ? 'room-code-hint room-code-error' : 'room-code-hint'}
            bind:value={code}
            oninput={() => {
              if (codeError) codeError = '';
              if (formError) formError = '';
              errorCode = '';
            }}
          />
          <p id="room-code-hint" class="hint">{copy.roomCodeHint}</p>
          {#if codeError}
            <p id="room-code-error" class="field-error" data-testid="room-code-error">
              {codeError}
            </p>
          {/if}
        </div>
      {/if}

      <div class="field">
        <label for="room-display-name">{copy.roomNameLabel}</label>
        <input
          id="room-display-name"
          name="display_name"
          type="text"
          autocomplete="nickname"
          aria-invalid={nameError ? 'true' : 'false'}
          aria-describedby={nameError ? 'room-name-hint room-name-error' : 'room-name-hint'}
          bind:value={displayName}
          oninput={() => {
            if (nameError) nameError = '';
            if (formError) formError = '';
            errorCode = '';
          }}
        />
        <p id="room-name-hint" class="hint">{copy.roomNameHint}</p>
        {#if nameError}
          <p id="room-name-error" class="field-error" data-testid="room-name-error">
            {nameError}
          </p>
        {/if}
      </div>

      {#if formError}
        <div class="error" role="alert" data-testid="room-entry-error">
          <p>{formError}</p>
          {#if errorCode}
            <p class="error-code" data-testid="room-entry-error-code">
              {copy.roomErrorCode(errorCode)}
            </p>
          {/if}
        </div>
      {/if}

      <div class="actions">
        <button
          type="submit"
          class="primary"
          disabled={submitting}
          data-testid="room-submit"
        >
          {submitting
            ? copy.roomSubmitting
            : mode === 'create'
              ? copy.roomCreateAction
              : copy.roomJoinAction}
        </button>
      </div>

      {#if mode === 'create'}
        <p class="link-hint">{copy.roomJoinViaLinkHint}</p>
      {:else if !code}
        <p class="link-hint">{copy.roomJoinLinkMissing}</p>
      {/if}
    </form>

    <aside class="privacy-note" aria-labelledby="room-entry-privacy-heading">
      <h2 id="room-entry-privacy-heading">Privasi room</h2>
      <p>{copy.roomEntryPrivacyNote}</p>
    </aside>
  </div>

  <ConsentDialog
    open={consentOpen}
    policyVersion={ROOM_POLICY_VERSION}
    {submitting}
    onaccept={() => void acceptConsent()}
    oncancel={() => {
      if (!submitting) {
        consentOpen = false;
      }
    }}
  />
</main>

<style>
  .page {
    width: min(100% - 2rem, 960px);
    margin: 0 auto;
    padding: var(--space-6) 0 var(--space-8);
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
    border: 1px solid var(--color-accent);
    border-radius: var(--radius-md);
    background: var(--color-surface);
    color: var(--color-accent);
    font-weight: 600;
    cursor: pointer;
  }

  .back:hover {
    background: var(--color-accent-soft);
  }

  .eyebrow {
    margin: var(--space-2) 0 0;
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

  .layout {
    display: grid;
    gap: var(--space-6);
  }

  .card {
    display: grid;
    gap: var(--space-4);
    padding: var(--space-6);
    background: var(--color-surface);
    border: 1px solid var(--color-line);
    border-radius: var(--radius-lg);
    box-shadow: var(--shadow-1);
  }

  .capacities {
    margin: 0;
    padding: 0;
    border: 0;
    display: grid;
    gap: var(--space-2);
  }

  legend,
  .field label {
    padding: 0;
    font-size: var(--text-sm);
    font-weight: 600;
  }

  .capacity-options {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }

  .capacity {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    min-height: 44px;
    padding: var(--space-2) var(--space-4);
    border: 1px solid var(--color-line);
    border-radius: var(--radius-md);
    background: var(--color-surface);
    cursor: pointer;
  }

  .capacity.selected {
    border-color: var(--color-accent);
    background: var(--color-accent-soft);
    color: var(--color-accent);
    font-weight: 600;
  }

  .capacity input {
    accent-color: var(--color-accent);
  }

  .field {
    display: grid;
    gap: var(--space-1);
  }

  input[type='text'] {
    width: 100%;
    min-height: 44px;
    padding: var(--space-2) var(--space-3);
    border: 1px solid var(--color-line);
    border-radius: var(--radius-md);
    background: var(--color-surface);
    color: var(--color-ink);
    font: inherit;
  }

  input[aria-invalid='true'] {
    border-color: var(--color-danger);
  }

  .code-input {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    letter-spacing: 0.12em;
    text-transform: uppercase;
  }

  .hint {
    margin: 0;
    color: var(--color-ink-muted);
    font-size: var(--text-xs);
  }

  .link-hint {
    margin: 0;
    color: var(--color-ink-muted);
    font-size: var(--text-sm);
  }

  .field-error {
    margin: 0;
    color: var(--color-danger);
    font-size: var(--text-sm);
    font-weight: 600;
  }

  .error {
    display: grid;
    gap: var(--space-1);
    padding: var(--space-3) var(--space-4);
    border: 1px solid var(--color-danger);
    border-left-width: 4px;
    border-radius: var(--radius-md);
    background: var(--color-surface);
    color: var(--color-danger);
    font-size: var(--text-sm);
  }

  .error p {
    margin: 0;
  }

  .error-code {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: var(--text-xs);
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }

  .primary {
    min-height: 44px;
    padding: var(--space-2) var(--space-6);
    border: 1px solid var(--color-accent);
    border-radius: var(--radius-md);
    background: var(--color-accent);
    color: var(--color-accent-ink);
    font-weight: 600;
    cursor: pointer;
  }

  .primary:hover:not(:disabled) {
    filter: brightness(1.08);
  }

  .primary:disabled {
    cursor: not-allowed;
    opacity: 0.6;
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

  @media (min-width: 900px) {
    .layout {
      grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr);
      align-items: start;
    }
  }
</style>
