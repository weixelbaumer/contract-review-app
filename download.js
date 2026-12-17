(function () {
  'use strict';

  // "Download Responses": exports the most recent saved chats from Supabase (chat_messages) as
  // config.jsonl (one JSON object per line, Azure AI Foundry Single Turn format), oldest first,
  // without id or created_at. Used as the evaluation dataset in Lab 3.3.

  const FILE_NAME = 'config.jsonl';
  const PRESETS = [5, 10, 20];
  const LOAD_FAILED_MESSAGE = 'We could not load your saved responses. Please check your connection and try again.';
  const DOWNLOAD_FAILED_MESSAGE = 'The download failed and no file was created. Please try again.';
  const EMPTY_MESSAGE = 'No saved responses yet. Ask a question about a contract first, then come back.';

  const openBtn = document.getElementById('download-btn');
  const dialog = document.getElementById('download-dialog');
  const closeBtn = document.getElementById('download-close');
  const body = document.getElementById('download-body');

  let isDownloading = false;
  // Only the newest load may update the dialog.
  let loadId = 0;

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function banner(message) {
    const node = el('p', 'banner banner--danger', message);
    node.setAttribute('role', 'alert');
    return node;
  }

  /* ---------- States ---------- */

  function renderLoading() {
    const node = el('p', 'download-status', 'Checking saved responses…');
    node.setAttribute('role', 'status');
    body.replaceChildren(node);
  }

  function renderEmpty() {
    body.replaceChildren(el('p', 'download-status', EMPTY_MESSAGE));
  }

  function renderLoadError() {
    const retry = el('button', 'btn btn--secondary', 'Try again');
    retry.type = 'button';
    retry.addEventListener('click', load);
    body.replaceChildren(banner(LOAD_FAILED_MESSAGE), retry);
    retry.focus();
  }

  function renderChoices(total) {
    const noun = total === 1 ? 'saved response' : 'saved responses';
    const intro = el('p', 'download-status', 'You have ' + total + ' ' + noun + '. How many of the most recent do you want to download?');
    const group = el('div', 'download-options');
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', 'Number of responses to download');

    const options = PRESETS.map((n) => ({ label: 'Last ' + n, count: n, disabled: n > total }))
      .concat([{ label: 'All', count: total, disabled: false }]);
    options.forEach((option) => {
      const btn = el('button', 'btn btn--secondary', option.label);
      btn.type = 'button';
      btn.disabled = option.disabled;
      btn.addEventListener('click', () => download(option.count));
      group.appendChild(btn);
    });

    const slot = el('div', 'download-error');
    slot.id = 'download-error';
    body.replaceChildren(intro, group, slot);
    group.querySelector('button:not(:disabled)').focus();
  }

  /* ---------- Actions ---------- */

  async function load() {
    const id = ++loadId;
    renderLoading();
    try {
      const total = await window.ChatStore.countMessages();
      if (id !== loadId) return;
      if (total === 0) renderEmpty();
      else renderChoices(total);
    } catch (err) {
      console.warn('Counting saved responses failed:', err);
      if (id !== loadId) return;
      renderLoadError();
    }
  }

  // Foundry "Single Turn" row, same keys and order as data-sample.jsonl. ground_truth is not stored
  // in the app, so it is left empty here and filled in later from the lab CSV.
  function toFoundryRow(row) {
    return {
      query: row.question,
      ground_truth: '',
      response: row.response,
      context: row.citation.join('\n\n'),
    };
  }

  function saveAsFile(rows) {
    const jsonl = rows.map((row) => JSON.stringify(toFoundryRow(row))).join('\n') + '\n';
    const blob = new Blob([jsonl], { type: 'application/x-ndjson' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = FILE_NAME;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  async function download(count) {
    if (isDownloading) return; // no double downloads
    const buttons = Array.from(body.querySelectorAll('.download-options button'));
    const wasDisabled = buttons.map((btn) => btn.disabled);
    isDownloading = true;
    body.setAttribute('aria-busy', 'true');
    buttons.forEach((btn) => { btn.disabled = true; });
    const slot = document.getElementById('download-error');
    slot.replaceChildren();
    try {
      const rows = await window.ChatStore.loadRecentForExport(count);
      if (rows.length === 0) throw new Error('No rows returned');
      saveAsFile(rows);
      dialog.close();
    } catch (err) {
      console.warn('Downloading responses failed:', err);
      slot.replaceChildren(banner(DOWNLOAD_FAILED_MESSAGE));
    } finally {
      buttons.forEach((btn, i) => { btn.disabled = wasDisabled[i]; });
      isDownloading = false;
      body.setAttribute('aria-busy', 'false');
    }
  }

  /* ---------- Wiring ---------- */

  openBtn.addEventListener('click', () => {
    dialog.showModal();
    load(); // count again on every open so new chats are included
  });
  closeBtn.addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => { loadId += 1; });
  // Esc must not close the dialog mid-download.
  dialog.addEventListener('cancel', (event) => {
    if (isDownloading) event.preventDefault();
  });
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog && !isDownloading) dialog.close();
  });
})();
