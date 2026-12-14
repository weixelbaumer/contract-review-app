(function () {
  'use strict';

  // Feedback form. Kept separate from app.js so the contract review integration stays untouched.
  // Saves to Supabase through the shared client (supabase-client.js). The public anon key is safe
  // in the browser only because Row Level Security limits it to INSERT on this table (see
  // supabase/schema.sql).

  const FEEDBACK_TABLE = 'feedback';
  const COMMENT_REQUIRED = 'Please write your feedback.';
  const RATING_REQUIRED = 'Please choose a rating from 1 to 5.';
  const EMAIL_INVALID = 'Please enter a valid email address, or leave it empty.';
  const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  const openBtn = document.getElementById('feedback-btn');
  const dialog = document.getElementById('feedback-dialog');
  const form = document.getElementById('feedback-form');
  const closeBtn = document.getElementById('feedback-close');
  const cancelBtn = document.getElementById('feedback-cancel');
  const submitBtn = document.getElementById('feedback-submit');
  const submitLabel = submitBtn.querySelector('.btn-label');
  const spinner = submitBtn.querySelector('.spinner');
  const errorBanner = document.getElementById('feedback-error');
  const successView = document.getElementById('feedback-success');
  const doneBtn = document.getElementById('feedback-done');

  const commentInput = document.getElementById('feedback-comment');
  const nameInput = document.getElementById('feedback-name');
  const emailInput = document.getElementById('feedback-email');
  const ratingField = document.getElementById('rating-field');
  const ratingInputs = Array.from(form.querySelectorAll('input[name="rating"]'));

  const errorEls = {
    rating: document.getElementById('rating-error'),
    comment: document.getElementById('comment-error'),
    email: document.getElementById('email-error'),
  };

  let isSubmitting = false;

  /* ---------- Supabase ---------- */

  /** Insert one row into the feedback table. Empty optional fields are stored as null. */
  async function submitFeedback(payload) {
    const row = {
      rating: payload.rating,
      feedback: payload.comment,
      name: payload.name || null,
      email: payload.email || null,
    };
    const { error } = await window.ContractReviewSupabase.getClient().from(FEEDBACK_TABLE).insert(row);
    if (error) throw new Error('Supabase error: ' + error.message);
  }

  /* ---------- Validation ---------- */

  function selectedRating() {
    const checked = ratingInputs.find((input) => input.checked);
    return checked ? Number(checked.value) : null;
  }

  function validate() {
    const rating = selectedRating();
    const comment = commentInput.value.trim();
    const email = emailInput.value.trim();
    return {
      rating: Number.isInteger(rating) && rating >= 1 && rating <= 5 ? '' : RATING_REQUIRED,
      comment: comment === '' ? COMMENT_REQUIRED : '',
      email: email !== '' && !EMAIL_PATTERN.test(email) ? EMAIL_INVALID : '',
    };
  }

  function showFieldError(key, message) {
    const el = errorEls[key];
    el.textContent = message;
    el.hidden = !message;
    const target = key === 'rating' ? ratingField : key === 'comment' ? commentInput : emailInput;
    const attr = key === 'rating' ? 'data-invalid' : 'aria-invalid';
    if (message) target.setAttribute(attr, 'true');
    else target.removeAttribute(attr);
  }

  function clearErrors() {
    Object.keys(errorEls).forEach((key) => showFieldError(key, ''));
    errorBanner.hidden = true;
  }

  function firstInvalidControl(errors) {
    if (errors.rating) return ratingInputs[0];
    if (errors.comment) return commentInput;
    if (errors.email) return emailInput;
    return null;
  }

  /* ---------- UI state ---------- */

  function setSubmitting(value) {
    isSubmitting = value;
    submitBtn.disabled = value;
    cancelBtn.disabled = value;
    closeBtn.disabled = value;
    spinner.hidden = !value;
    submitLabel.textContent = value ? 'Sending…' : 'Send feedback';
    form.setAttribute('aria-busy', String(value));
    form.querySelectorAll('input, textarea').forEach((el) => { el.disabled = value; });
  }

  function resetForm() {
    form.reset();
    clearErrors();
    setSubmitting(false);
    form.hidden = false;
    successView.hidden = true;
  }

  function openDialog() {
    resetForm();
    dialog.showModal();
    ratingInputs[0].focus();
  }

  function closeDialog() {
    if (isSubmitting) return;
    dialog.close();
  }

  function showSuccess() {
    form.hidden = true;
    successView.hidden = false;
    successView.focus();
  }

  /* ---------- Submit ---------- */

  async function handleSubmit(event) {
    event.preventDefault();
    if (isSubmitting) return; // no duplicate submissions

    const errors = validate();
    Object.keys(errorEls).forEach((key) => showFieldError(key, errors[key]));
    errorBanner.hidden = true;
    const invalid = firstInvalidControl(errors);
    if (invalid) {
      invalid.focus();
      return;
    }

    const payload = {
      rating: selectedRating(),
      comment: commentInput.value.trim(),
      name: nameInput.value.trim(),
      email: emailInput.value.trim(),
    };

    setSubmitting(true);
    try {
      await submitFeedback(payload);
      setSubmitting(false);
      showSuccess();
    } catch (err) {
      console.error('Feedback submit failed:', err);
      setSubmitting(false);
      errorBanner.hidden = false;
      submitBtn.focus();
    }
  }

  /* ---------- Wiring ---------- */

  openBtn.addEventListener('click', openDialog);
  closeBtn.addEventListener('click', closeDialog);
  cancelBtn.addEventListener('click', closeDialog);
  doneBtn.addEventListener('click', closeDialog);
  form.addEventListener('submit', handleSubmit);

  // Esc must not close the dialog while a submit is in flight.
  dialog.addEventListener('cancel', (event) => {
    if (isSubmitting) event.preventDefault();
  });

  // Click on the backdrop (the dialog element itself) closes it.
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) closeDialog();
  });

  // Clear a field's error as soon as the user fixes it.
  ratingInputs.forEach((input) => input.addEventListener('change', () => showFieldError('rating', '')));
  commentInput.addEventListener('input', () => {
    if (commentInput.value.trim() !== '') showFieldError('comment', '');
  });
  emailInput.addEventListener('input', () => showFieldError('email', ''));
})();
