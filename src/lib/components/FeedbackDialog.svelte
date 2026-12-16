<script lang="ts">
  import { onDestroy, tick } from 'svelte';

  import { copy } from '../copy/id';
  import {
    FEEDBACK_CATEGORIES,
    MAX_MESSAGE_LENGTH,
    submitFeedback,
    validateFeedbackValues,
    type FeedbackCategory,
    type FeedbackFieldErrors
  } from '../feedback/api';

  interface Props {
    open: boolean;
    onclose: () => void;
  }

  type FieldName = keyof FeedbackFieldErrors;
  type FormStatus = 'idle' | 'submitting' | 'success' | 'error';

  let { open, onclose }: Props = $props();

  const FIELDS: readonly FieldName[] = [
    'category',
    'message',
    'contact',
    'mediaReference'
  ];
  const SERVER_FIELDS: Record<string, FieldName> = {
    category: 'category',
    message: 'message',
    contact: 'contact',
    media_reference: 'mediaReference'
  };
  const INPUT_IDS: Record<Exclude<FieldName, 'category'>, string> = {
    message: 'feedback-message',
    contact: 'feedback-contact',
    mediaReference: 'feedback-media'
  };

  let dialogEl: HTMLDialogElement | undefined = $state();
  let dialogOpen = $state(false);
  let category = $state<FeedbackCategory>('saran');
  let message = $state('');
  let contact = $state('');
  let mediaReference = $state('');
  let fieldErrors = $state<FeedbackFieldErrors>({});
  let formError = $state('');
  let errorCode = $state('');
  let retryAvailable = $state(false);
  let formStatus = $state<FormStatus>('idle');
  let previousFocus: HTMLElement | null = null;
  let requestSeq = 0;

  const messageLength = $derived(Array.from(message).length);
  const submitting = $derived(formStatus === 'submitting');

  function resetForm(): void {
    category = 'saran';
    message = '';
    contact = '';
    mediaReference = '';
    fieldErrors = {};
    formError = '';
    errorCode = '';
    retryAvailable = false;
    formStatus = 'idle';
  }

  function errorMessage(field: FieldName, code: string): string {
    if (field === 'category') {
      return code === 'required'
        ? copy.feedbackCategoryRequired
        : copy.feedbackCategoryInvalid;
    }
    if (field === 'message') {
      if (code === 'required') {
        return copy.feedbackMessageRequired;
      }
      if (code === 'too_long') {
        return copy.feedbackMessageTooLong;
      }
      return copy.feedbackMessageInvalid;
    }
    if (field === 'contact') {
      return code === 'too_long'
        ? copy.feedbackContactTooLong
        : copy.feedbackContactInvalid;
    }
    return code === 'too_long'
      ? copy.feedbackMediaTooLong
      : copy.feedbackMediaInvalid;
  }

  function mapClientErrors(errors: FeedbackFieldErrors): FeedbackFieldErrors {
    const mapped: FeedbackFieldErrors = {};
    for (const field of FIELDS) {
      const code = errors[field];
      if (code) {
        mapped[field] = errorMessage(field, code);
      }
    }
    return mapped;
  }

  function mapServerErrors(fields: Record<string, string>): FeedbackFieldErrors {
    const mapped: FeedbackFieldErrors = {};
    for (const [key, code] of Object.entries(fields)) {
      const field = SERVER_FIELDS[key];
      if (field && code) {
        mapped[field] = errorMessage(field, code);
      }
    }
    return mapped;
  }

  async function focusFirstError(errors: FeedbackFieldErrors): Promise<void> {
    await tick();
    const field = FIELDS.find((name) => errors[name]);
    if (!field) {
      return;
    }
    if (field === 'category') {
      dialogEl?.querySelector<HTMLInputElement>('input[name="feedback-category"]')?.focus();
      return;
    }
    document.getElementById(INPUT_IDS[field])?.focus();
  }

  function handleFieldEdit(field: FieldName): void {
    if (fieldErrors[field]) {
      const next = { ...fieldErrors };
      delete next[field];
      fieldErrors = next;
    }
    if (errorCode === 'validation_failed') {
      formError = '';
      errorCode = '';
      if (formStatus === 'error') {
        formStatus = 'idle';
      }
    }
  }

  function handleMessageInput(event: Event): void {
    message = (event.currentTarget as HTMLTextAreaElement).value;
    handleFieldEdit('message');
  }

  function handleContactInput(event: Event): void {
    contact = (event.currentTarget as HTMLInputElement).value;
    handleFieldEdit('contact');
  }

  function handleMediaInput(event: Event): void {
    mediaReference = (event.currentTarget as HTMLInputElement).value;
    handleFieldEdit('mediaReference');
  }

  async function handleSubmit(event?: SubmitEvent): Promise<void> {
    event?.preventDefault();
    if (submitting) {
      return;
    }

    const validation = validateFeedbackValues({
      category,
      message,
      contact,
      mediaReference
    });
    if (!validation.payload) {
      const mapped = mapClientErrors(validation.errors);
      fieldErrors = mapped;
      formError = copy.feedbackValidationSummary;
      errorCode = 'validation_failed';
      retryAvailable = false;
      formStatus = 'error';
      await focusFirstError(mapped);
      return;
    }

    fieldErrors = {};
    formError = '';
    errorCode = '';
    retryAvailable = false;
    formStatus = 'submitting';
    const seq = ++requestSeq;
    const result = await submitFeedback(validation.payload);
    if (seq !== requestSeq) {
      return;
    }

    if (result.ok) {
      resetForm();
      formStatus = 'success';
      await tick();
      dialogEl
        ?.querySelector<HTMLButtonElement>('[data-testid="feedback-success-close"]')
        ?.focus();
      return;
    }

    if (result.code === 'validation_failed' && result.fields) {
      const mapped = mapServerErrors(result.fields);
      if (Object.keys(mapped).length > 0) {
        fieldErrors = mapped;
        formError = copy.feedbackValidationSummary;
        errorCode = 'validation_failed';
        formStatus = 'error';
        await focusFirstError(mapped);
        return;
      }
    }

    formStatus = 'error';
    errorCode = result.code;
    retryAvailable =
      result.code === 'network' ||
      result.code === 'feedback_unavailable' ||
      result.code === 'unexpected' ||
      (typeof result.status === 'number' && result.status >= 500);

    if (result.code === 'rate_limited') {
      formError = copy.feedbackRateLimited(result.retryAfter ?? 600);
    } else if (result.code === 'network') {
      formError = copy.feedbackNetworkError;
    } else if (result.code === 'payload_too_large') {
      formError = copy.feedbackTooLarge;
    } else if (
      result.code === 'feedback_unavailable' ||
      (typeof result.status === 'number' && result.status >= 500)
    ) {
      formError = copy.feedbackServerError;
    } else if (result.code === 'unexpected') {
      formError = copy.feedbackGenericError;
    } else {
      formError = copy.feedbackGenericError;
    }
  }

  function restoreFocus(): void {
    const target = previousFocus;
    previousFocus = null;
    if (target && document.contains(target)) {
      target.focus();
    }
  }

  function requestClose(): void {
    requestSeq += 1;
    if (dialogEl?.open) {
      dialogEl.close();
    }
    dialogOpen = false;
    onclose();
    restoreFocus();
  }

  function focusableElements(): HTMLElement[] {
    const root = dialogEl;
    if (!root) {
      return [];
    }
    const candidates = root.querySelectorAll<HTMLElement>(
      'button, [href], input, select, textarea, [tabindex]'
    );
    return Array.from(candidates).filter((element) => {
      if (
        element.tabIndex < 0 ||
        (element as HTMLButtonElement).disabled ||
        element.hasAttribute('hidden') ||
        element.getClientRects().length === 0
      ) {
        return false;
      }
      if (
        element instanceof HTMLInputElement &&
        element.type === 'radio' &&
        !element.checked
      ) {
        return false;
      }
      return true;
    });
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
    const el = dialogEl;
    if (!el) {
      return;
    }
    if (open && !el.open) {
      previousFocus =
        document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null;
      requestSeq += 1;
      resetForm();
      dialogOpen = true;
      el.showModal();
      void tick().then(() => {
        if (el.open) {
          el.querySelector<HTMLInputElement>(
            'input[name="feedback-category"]:checked'
          )?.focus();
        }
      });
    } else if (!open && el.open) {
      requestSeq += 1;
      el.close();
      dialogOpen = false;
      restoreFocus();
    }
  });

  onDestroy(() => {
    requestSeq += 1;
    if (dialogEl?.open) {
      dialogEl.close();
    }
  });
</script>

<dialog
  bind:this={dialogEl}
  class="feedback-dialog"
  aria-labelledby="feedback-title"
  aria-describedby={formStatus === 'success' ? undefined : 'feedback-description'}
  data-testid="feedback-dialog"
  oncancel={(event) => {
    event.preventDefault();
    requestClose();
  }}
  onkeydown={handleDialogKeydown}
>
  {#if dialogOpen}
    <header class="dialog-head">
      <div>
        <h2 id="feedback-title">
          {formStatus === 'success' ? copy.feedbackSuccessTitle : copy.feedbackTitle}
        </h2>
        {#if formStatus !== 'success'}
          <p id="feedback-description" class="description">{copy.feedbackDescription}</p>
        {/if}
      </div>
      <button
        type="button"
        class="close"
        aria-label={copy.feedbackClose}
        data-testid="feedback-close"
        onclick={requestClose}
      >
        ×
      </button>
    </header>

    {#if formStatus === 'success'}
      <div class="success" role="status" data-testid="feedback-success">
        <p>{copy.feedbackSuccessBody}</p>
        <div class="actions">
          <button
            type="button"
            class="primary"
            data-testid="feedback-success-close"
            onclick={requestClose}
          >
            {copy.feedbackSuccessClose}
          </button>
        </div>
      </div>
    {:else}
      <form
        class="form"
        novalidate
        aria-busy={submitting}
        onsubmit={handleSubmit}
      >
        <fieldset
          class="field"
          aria-describedby={fieldErrors.category ? 'feedback-category-error' : undefined}
        >
          <legend>{copy.feedbackCategoryLegend}</legend>
          <div class="categories">
            {#each FEEDBACK_CATEGORIES as option (option)}
              <label class="category-option">
                <input
                  type="radio"
                  name="feedback-category"
                  value={option}
                  checked={category === option}
                  aria-describedby={fieldErrors.category
                    ? 'feedback-category-error'
                    : undefined}
                  onchange={() => {
                    category = option;
                    handleFieldEdit('category');
                  }}
                />
                <span>{copy.feedbackCategories[option]}</span>
              </label>
            {/each}
          </div>
          {#if fieldErrors.category}
            <p
              class="field-error"
              id="feedback-category-error"
              data-testid="feedback-category-error"
            >
              {fieldErrors.category}
            </p>
          {/if}
        </fieldset>

        <div class="field">
          <div class="label-row">
            <label for="feedback-message">{copy.feedbackMessageLabel}</label>
            <span
              id="feedback-message-counter"
              class="counter"
              class:over={messageLength > MAX_MESSAGE_LENGTH}
              data-testid="feedback-message-counter"
            >
              {copy.feedbackMessageCounter(messageLength, MAX_MESSAGE_LENGTH)}
            </span>
          </div>
          <textarea
            id="feedback-message"
            name="message"
            rows="5"
            value={message}
            aria-invalid={fieldErrors.message ? 'true' : undefined}
            aria-describedby={`feedback-message-hint feedback-message-counter${
              fieldErrors.message ? ' feedback-message-error' : ''
            }`}
            oninput={handleMessageInput}
          ></textarea>
          <p id="feedback-message-hint" class="hint">{copy.feedbackMessageHint}</p>
          {#if fieldErrors.message}
            <p
              class="field-error"
              id="feedback-message-error"
              data-testid="feedback-message-error"
            >
              {fieldErrors.message}
            </p>
          {/if}
        </div>

        <div class="field">
          <label for="feedback-contact">{copy.feedbackContactLabel}</label>
          <input
            id="feedback-contact"
            name="contact"
            type="text"
            value={contact}
            aria-invalid={fieldErrors.contact ? 'true' : undefined}
            aria-describedby={`feedback-contact-hint${
              fieldErrors.contact ? ' feedback-contact-error' : ''
            }`}
            oninput={handleContactInput}
          />
          <p id="feedback-contact-hint" class="hint">{copy.feedbackContactHint}</p>
          {#if fieldErrors.contact}
            <p
              class="field-error"
              id="feedback-contact-error"
              data-testid="feedback-contact-error"
            >
              {fieldErrors.contact}
            </p>
          {/if}
        </div>

        <div class="field">
          <label for="feedback-media">{copy.feedbackMediaLabel}</label>
          <input
            id="feedback-media"
            name="media_reference"
            type="text"
            value={mediaReference}
            aria-invalid={fieldErrors.mediaReference ? 'true' : undefined}
            aria-describedby={`feedback-media-hint${
              fieldErrors.mediaReference ? ' feedback-media-error' : ''
            }`}
            oninput={handleMediaInput}
          />
          <p id="feedback-media-hint" class="hint">{copy.feedbackMediaHint}</p>
          {#if fieldErrors.mediaReference}
            <p
              class="field-error"
              id="feedback-media-error"
              data-testid="feedback-media-error"
            >
              {fieldErrors.mediaReference}
            </p>
          {/if}
        </div>

        {#if formError}
          <div class="form-error" role="alert" data-testid="feedback-error">
            <p>{formError}</p>
          </div>
        {/if}

        <div class="actions">
          <button type="button" class="secondary" onclick={requestClose}>
            {copy.feedbackCancel}
          </button>
          <button type="submit" class="primary" disabled={submitting}>
            {submitting
              ? copy.feedbackSubmitting
              : retryAvailable
                ? copy.feedbackRetry
                : copy.feedbackSubmit}
          </button>
        </div>
      </form>
    {/if}
  {/if}
</dialog>

<style>
  .feedback-dialog {
    width: min(100% - 2rem, 560px);
    max-height: min(90vh, 760px);
    padding: var(--space-6);
    border: 1px solid var(--color-line);
    border-radius: var(--radius-lg);
    background: var(--color-surface);
    color: var(--color-ink);
    box-shadow: var(--shadow-2);
    overflow: auto;
    overscroll-behavior: contain;
  }

  .feedback-dialog::backdrop {
    background: rgb(27 26 23 / 48%);
  }

  .dialog-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: var(--space-3);
  }

  .dialog-head h2 {
    margin: 0 0 var(--space-1);
    font-size: var(--text-xl);
  }

  .description {
    margin: 0;
    color: var(--color-ink-muted);
    font-size: var(--text-sm);
  }

  .close {
    flex: 0 0 auto;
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

  .form {
    display: grid;
    gap: var(--space-4);
    margin-top: var(--space-4);
  }

  .field {
    display: grid;
    gap: var(--space-2);
    min-width: 0;
    margin: 0;
    padding: 0;
    border: 0;
  }

  .field label,
  .field legend {
    padding: 0;
    font-size: var(--text-sm);
    font-weight: 600;
  }

  .label-row {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--space-2);
  }

  .counter {
    color: var(--color-ink-muted);
    font-size: var(--text-xs);
    font-variant-numeric: tabular-nums;
  }

  .counter.over {
    color: var(--color-danger);
    font-weight: 700;
  }

  .categories {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }

  .category-option {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    min-height: 44px;
    padding: var(--space-2) var(--space-3);
    border: 1px solid var(--color-line);
    border-radius: var(--radius-md);
    background: var(--color-surface);
    cursor: pointer;
  }

  .category-option:has(input:checked) {
    border-color: var(--color-accent);
    background: var(--color-accent-soft);
  }

  .category-option input {
    width: 1.1rem;
    height: 1.1rem;
    margin: 0;
    accent-color: var(--color-accent);
  }

  input[type='text'],
  textarea {
    width: 100%;
    min-height: 44px;
    padding: var(--space-2) var(--space-3);
    border: 1px solid var(--color-line);
    border-radius: var(--radius-md);
    background: var(--color-surface);
    color: var(--color-ink);
    font: inherit;
  }

  textarea {
    resize: vertical;
    min-height: 120px;
  }

  input[type='text'][aria-invalid='true'],
  textarea[aria-invalid='true'] {
    border-color: var(--color-danger);
  }

  .hint {
    margin: 0;
    color: var(--color-ink-muted);
    font-size: var(--text-xs);
  }

  .field-error {
    margin: 0;
    color: var(--color-danger);
    font-size: var(--text-sm);
    font-weight: 600;
  }

  .form-error {
    padding: var(--space-3);
    border: 1px solid var(--color-danger);
    border-radius: var(--radius-md);
    background: var(--color-surface);
  }

  .form-error p {
    margin: 0;
    color: var(--color-danger);
    font-size: var(--text-sm);
    font-weight: 600;
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: var(--space-2);
  }

  .actions button {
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

  .secondary:hover:not(:disabled) {
    background: var(--color-accent-soft);
  }

  .actions button:disabled {
    cursor: not-allowed;
    opacity: 0.55;
  }

  .success {
    display: grid;
    gap: var(--space-4);
    margin-top: var(--space-4);
    padding: var(--space-4);
    border: 1px solid var(--color-success);
    border-radius: var(--radius-md);
    background: var(--color-accent-soft);
  }

  .success p {
    margin: 0;
    color: var(--color-ink);
    font-size: var(--text-sm);
  }

  @media (max-width: 560px) {
    .feedback-dialog {
      padding: var(--space-4);
    }
  }
</style>
