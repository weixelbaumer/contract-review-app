(function () {
  'use strict';

  // Two n8n webhooks, set in config.js (gitignored, copy config.example.js):
  // ingestion takes the PDF once after upload, chat takes one message per turn.
  const CONFIG = window.CONTRACT_REVIEW_CONFIG || {};
  const INGEST_WEBHOOK_URL = CONFIG.ingestWebhookUrl || '';
  const CHAT_WEBHOOK_URL = CONFIG.chatWebhookUrl || '';
  const MISSING_CONFIG_MESSAGE =
    'Webhook URLs are not configured. Copy config.example.js to config.js and fill them in.';
  const INGEST_FAILED_MESSAGE =
    'Indexing the contract failed. Please check your connection and upload the PDF again.';
  const NO_CONTRACT_MESSAGE = 'Please upload a PDF contract before asking a question.';
  const REQUEST_FAILED_MESSAGE =
    'Sorry, the request failed. Please check your connection and try again.';

  const dropZone = document.getElementById('drop-zone');
  const fileInput = document.getElementById('file-input');
  const uploadError = document.getElementById('upload-error');
  const viewer = document.getElementById('viewer');
  const pdfFrame = document.getElementById('pdf-frame');
  const fileName = document.getElementById('file-name');
  const ingestStatus = document.getElementById('ingest-status');
  const clearBtn = document.getElementById('clear-btn');

  const chatForm = document.getElementById('chat-form');
  const chatInput = document.getElementById('chat-input');
  const messages = document.getElementById('messages');

  const sendBtn = chatForm.querySelector('button[type="submit"]');

  let currentUrl = null;
  let currentFile = null;
  let isIndexing = false;
  let isSending = false;
  // Bumped on every upload/remove so a late ingestion reply for an old file is ignored.
  let ingestRun = 0;

  /* ---------- Contract upload ---------- */

  function isPdf(file) {
    return file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
  }

  function showError(text) {
    uploadError.textContent = text;
    uploadError.hidden = !text;
  }

  function updateChatEnabled() {
    const disabled = isIndexing || isSending;
    sendBtn.disabled = disabled;
    chatInput.disabled = disabled;
  }

  function setIndexing(value) {
    isIndexing = value;
    ingestStatus.hidden = !value;
    updateChatEnabled();
  }

  /** POST the PDF once to the ingestion webhook (binary form-data, field "data"). */
  async function ingestContract(file) {
    const run = ++ingestRun;
    setIndexing(true);
    try {
      if (!INGEST_WEBHOOK_URL || !CHAT_WEBHOOK_URL) throw new Error(MISSING_CONFIG_MESSAGE);
      const body = new FormData();
      body.append('data', file, file.name);
      const res = await fetch(INGEST_WEBHOOK_URL, { method: 'POST', body });
      if (!res.ok) throw new Error('Ingestion webhook returned HTTP ' + res.status);
      if (run !== ingestRun) return;
      setIndexing(false);
      chatInput.focus();
    } catch (err) {
      if (run !== ingestRun) return;
      console.error('Ingestion request failed:', err);
      clearFile();
      showError(err.message === MISSING_CONFIG_MESSAGE ? MISSING_CONFIG_MESSAGE : INGEST_FAILED_MESSAGE);
    }
  }

  function loadFile(file) {
    if (!file) return;
    if (!isPdf(file)) {
      showError('Please choose a PDF file.');
      return;
    }
    showError('');
    if (currentUrl) URL.revokeObjectURL(currentUrl);
    currentFile = file;
    currentUrl = URL.createObjectURL(file);
    pdfFrame.src = currentUrl;
    fileName.textContent = file.name;
    dropZone.hidden = true;
    viewer.hidden = false;
    clearBtn.hidden = false;
    ingestContract(file);
  }

  function clearFile() {
    ingestRun += 1;
    setIndexing(false);
    if (currentUrl) URL.revokeObjectURL(currentUrl);
    currentUrl = null;
    currentFile = null;
    pdfFrame.removeAttribute('src');
    fileInput.value = '';
    viewer.hidden = true;
    clearBtn.hidden = true;
    dropZone.hidden = false;
    showError('');
  }

  dropZone.addEventListener('click', () => fileInput.click());
  dropZone.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      fileInput.click();
    }
  });
  fileInput.addEventListener('change', () => loadFile(fileInput.files[0]));
  clearBtn.addEventListener('click', clearFile);

  ['dragenter', 'dragover'].forEach((type) =>
    dropZone.addEventListener(type, (e) => {
      e.preventDefault();
      dropZone.classList.add('dragover');
    })
  );
  ['dragleave', 'drop'].forEach((type) =>
    dropZone.addEventListener(type, (e) => {
      e.preventDefault();
      dropZone.classList.remove('dragover');
    })
  );
  dropZone.addEventListener('drop', (e) => loadFile(e.dataTransfer.files[0]));

  // Prevent the browser from navigating to a PDF dropped outside the zone.
  window.addEventListener('dragover', (e) => e.preventDefault());
  window.addEventListener('drop', (e) => e.preventDefault());

  /* ---------- Chat ---------- */

  function appendMessage(el) {
    messages.appendChild(el);
    messages.scrollTop = messages.scrollHeight;
    return el;
  }

  function addMessage(role, text, extraClass) {
    const el = document.createElement('div');
    el.className = 'message ' + role + (extraClass ? ' ' + extraClass : '');
    el.textContent = text;
    return appendMessage(el);
  }

  /**
   * Validate the webhook payload. n8n may wrap the object in an array.
   * @param {unknown} data
   * @returns {{response: string, citation: string[], reasoning: string}}
   */
  function normalizeReply(data) {
    const obj = Array.isArray(data) ? data[0] : data;
    if (!obj || typeof obj !== 'object' || typeof obj.response !== 'string') {
      throw new Error('Unexpected response shape from webhook');
    }
    const citation = Array.isArray(obj.citation)
      ? obj.citation.filter((c) => typeof c === 'string' && c.trim() !== '')
      : [];
    const reasoning = typeof obj.reasoning === 'string' ? obj.reasoning : '';
    return { response: obj.response, citation, reasoning };
  }

  function addSection(parent, label, child) {
    const wrap = document.createElement('div');
    wrap.className = 'reply-section';
    const title = document.createElement('div');
    title.className = 'reply-label';
    title.textContent = label;
    wrap.append(title, child);
    parent.appendChild(wrap);
  }

  function addAssistantReply(reply) {
    const el = document.createElement('div');
    el.className = 'message assistant';

    const answer = document.createElement('div');
    answer.textContent = reply.response;
    el.appendChild(answer);

    if (reply.citation.length > 0) {
      const list = document.createElement('ul');
      list.className = 'citations';
      reply.citation.forEach((text) => {
        const li = document.createElement('li');
        li.textContent = text;
        list.appendChild(li);
      });
      addSection(el, 'Citations', list);
    }

    if (reply.reasoning.trim() !== '') {
      const p = document.createElement('p');
      p.className = 'reasoning';
      p.textContent = reply.reasoning;
      addSection(el, 'Reasoning', p);
    }

    appendMessage(el);
  }

  async function askWebhook(message) {
    const body = new FormData();
    body.append('message', message);

    const res = await fetch(CHAT_WEBHOOK_URL, { method: 'POST', body });
    if (!res.ok) throw new Error('Webhook returned HTTP ' + res.status);
    return normalizeReply(await res.json());
  }

  function setSending(value) {
    isSending = value;
    updateChatEnabled();
    if (!value && !isIndexing) chatInput.focus();
  }

  chatForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const text = chatInput.value.trim();
    if (!text) return;

    if (!currentFile) {
      addMessage('assistant', NO_CONTRACT_MESSAGE);
      return;
    }

    addMessage('user', text);
    chatInput.value = '';
    setSending(true);
    const pending = addMessage('assistant', 'Reviewing contract…', 'pending');

    try {
      const reply = await askWebhook(text);
      pending.remove();
      addAssistantReply(reply);
    } catch (err) {
      console.error('Webhook request failed:', err);
      pending.remove();
      addMessage('assistant', REQUEST_FAILED_MESSAGE, 'error-message');
    } finally {
      setSending(false);
    }
  });
})();
