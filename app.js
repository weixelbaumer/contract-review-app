(function () {
  'use strict';

  // Two n8n webhooks, set in config.js (gitignored, copy config.example.js):
  // ingestion takes the PDF once after upload, chat takes one message per turn.
  const CONFIG = window.APP_CONFIG || {};
  const INGEST_WEBHOOK_URL = CONFIG.ingestWebhookUrl || '';
  const CHAT_WEBHOOK_URL = CONFIG.chatWebhookUrl || '';
  const MISSING_CONFIG_MESSAGE =
    'Webhook URLs are not configured. Copy config.example.js to config.js and fill them in.';
  const INGEST_FAILED_MESSAGE =
    'Indexing the contract failed, so the n8n Agent cannot answer yet. Please check your connection and upload the PDF again.';
  const REQUEST_FAILED_MESSAGE =
    'Sorry, the request failed. Please check your connection and try again.';
  const AGENT_LABELS = { n8n: 'n8n Agent', foundry: 'Foundry Agent' };

  const dropZone = document.getElementById('drop-zone');
  const fileInput = document.getElementById('file-input');
  const uploadError = document.getElementById('upload-error');
  const viewer = document.getElementById('viewer');
  const fileName = document.getElementById('file-name');
  const ingestStatus = document.getElementById('ingest-status');
  const clearBtn = document.getElementById('clear-btn');
  const replaceBtn = document.getElementById('replace-btn');

  const chatForm = document.getElementById('chat-form');
  const chatInput = document.getElementById('chat-input');
  const messages = document.getElementById('messages');
  const agentSelect = document.getElementById('agent-select');
  const foundryNote = document.getElementById('foundry-note');

  const sendBtn = chatForm.querySelector('button[type="submit"]');

  let currentFile = null;
  // Display name of the open contract (file name without extension); keys the saved chat history.
  let currentContractName = '';
  let isIndexing = false;
  let isIngested = false; // the open contract is indexed by n8n
  let isSending = false;
  // Bumped on every upload/remove so late replies for an old contract are ignored.
  let contractRun = 0;
  let historyReady = Promise.resolve();

  /* ---------- Contract upload ---------- */

  function isPdf(file) {
    return file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
  }

  function showError(text) {
    uploadError.textContent = text;
    uploadError.hidden = !text;
  }

  function updateChatEnabled() {
    // Foundry reads the contract text itself, only the n8n Agent needs the index.
    const isReady = agentSelect.value === 'foundry' || isIngested;
    const disabled = isSending || !isReady;
    agentSelect.disabled = isSending;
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
    if (isIndexing || isIngested) return;
    const run = contractRun;
    setIndexing(true);
    try {
      if (!INGEST_WEBHOOK_URL || !CHAT_WEBHOOK_URL) throw new Error(MISSING_CONFIG_MESSAGE);
      const body = new FormData();
      body.append('data', file, file.name);
      const res = await fetch(INGEST_WEBHOOK_URL, { method: 'POST', body });
      if (!res.ok) throw new Error('Ingestion webhook returned HTTP ' + res.status);
      await historyReady;
      if (run !== contractRun) return;
      isIngested = true;
      setIndexing(false);
      chatInput.focus();
    } catch (err) {
      if (run !== contractRun) return;
      console.error('Ingestion request failed:', err);
      setIndexing(false); // the PDF stays open: the Foundry Agent can still use it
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
    contractRun += 1;
    isIngested = false;
    setIndexing(false);
    currentFile = file;
    currentContractName = window.ChatStore.contractNameFromFile(file.name);
    resetThread();
    fileName.textContent = file.name;
    dropZone.hidden = true;
    viewer.hidden = false;
    clearBtn.hidden = false;
    replaceBtn.hidden = false;
    // pdf-viewer.js shows the PDF, analysis.js starts with empty tabs.
    document.dispatchEvent(new CustomEvent('contract:opened', { detail: { file } }));
    historyReady = restoreHistory(currentContractName, contractRun);
    if (agentSelect.value === 'n8n') ingestContract(file);
  }

  function clearFile() {
    contractRun += 1;
    isIngested = false;
    setIndexing(false);
    currentFile = null;
    currentContractName = '';
    resetThread();
    fileInput.value = '';
    viewer.hidden = true;
    clearBtn.hidden = true;
    replaceBtn.hidden = true;
    dropZone.hidden = false;
    showError('');
    document.dispatchEvent(new CustomEvent('contract:closed'));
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
  replaceBtn.addEventListener('click', () => {
    fileInput.value = ''; // choosing the same file again must also count as a change
    fileInput.click();
  });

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

  /* ---------- Agent selection ---------- */

  function onAgentChange() {
    const isFoundry = agentSelect.value === 'foundry';
    foundryNote.hidden = !isFoundry;
    showError('');
    updateChatEnabled();
    // Uploaded while Foundry was selected, or indexing failed earlier: index it now.
    if (!isFoundry && currentFile) ingestContract(currentFile);
  }

  function markNotConfigured(agent) {
    const option = agentSelect.querySelector('option[value="' + agent + '"]');
    option.disabled = true;
    option.textContent = AGENT_LABELS[agent] + ' (not configured)';
  }

  const isN8nConfigured = Boolean(INGEST_WEBHOOK_URL && CHAT_WEBHOOK_URL);
  const isFoundryConfigured = window.FoundryAgent.isConfigured;
  if (!isFoundryConfigured) markNotConfigured('foundry');
  // Without n8n on this computer, start with the agent that works. n8n stays the default otherwise.
  if (!isN8nConfigured && isFoundryConfigured) markNotConfigured('n8n');
  agentSelect.value = !isN8nConfigured && isFoundryConfigured ? 'foundry' : 'n8n';
  agentSelect.addEventListener('change', onAgentChange);
  onAgentChange();

  /* ---------- Chat ---------- */

  function appendMessage(el) {
    messages.appendChild(el);
    messages.scrollTop = messages.scrollHeight;
    return el;
  }

  function buildMessage(role, text, extraClass) {
    const el = document.createElement('div');
    el.className = 'message ' + role + (extraClass ? ' ' + extraClass : '');
    el.textContent = text;
    return el;
  }

  function addMessage(role, text, extraClass) {
    return appendMessage(buildMessage(role, text, extraClass));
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

  /** Build an assistant message element (answer, citations, reasoning). Used by the live chat and by history. */
  function buildAssistantReply(reply) {
    const el = document.createElement('div');
    el.className = 'message assistant';

    if (reply.agent) {
      const agent = document.createElement('div');
      agent.className = 'reply-agent';
      agent.textContent = AGENT_LABELS[reply.agent] || reply.agent;
      el.appendChild(agent);
    }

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

    if (reply.trace) el.appendChild(buildTrace(reply.trace));
    return el;
  }

  /** Collapsible technical details of one Foundry call. Not saved, so history does not show them. */
  function buildTrace(trace) {
    const details = document.createElement('details');
    details.className = 'trace';
    const summary = document.createElement('summary');
    summary.textContent = 'Trace';
    const list = document.createElement('dl');
    [
      ['Agent', trace.agentName],
      ['HTTP status', trace.status],
      ['Latency', (trace.latencyMs / 1000).toFixed(1) + ' s'],
      ['Contract text', trace.contract],
      ['Tokens', trace.tokens],
      ['Response ID', trace.responseId],
      ['Request ID', trace.requestId],
    ].forEach(([label, value]) => {
      const term = document.createElement('dt');
      term.textContent = label;
      const text = document.createElement('dd');
      text.textContent = String(value);
      list.append(term, text);
    });
    details.append(summary, list);
    return details;
  }

  function addAssistantReply(reply) {
    appendMessage(buildAssistantReply(reply));
  }

  // Message builders shared with history.js so saved chats look identical to a live chat.
  window.ContractReviewUI = Object.freeze({
    buildUserMessage: (text) => buildMessage('user', text),
    buildAssistantReply,
    buildTrace,
  });

  /* ---------- Saved chats (Supabase) ---------- */

  /** Remove every message except the onboarding one (a new contract starts a new thread). */
  function resetThread() {
    messages.querySelectorAll('.message:not(.welcome)').forEach((el) => el.remove());
  }

  /**
   * Show the earlier conversation of the contract that was just opened. Never throws: if history
   * cannot be loaded the chat simply starts empty (the History panel is where errors are shown).
   */
  async function restoreHistory(contractName, run) {
    try {
      const rows = await window.ChatStore.loadConversation(contractName);
      if (run !== contractRun || rows.length === 0) return;
      const fragment = document.createDocumentFragment();
      rows.forEach((row) => {
        fragment.appendChild(buildMessage('user', row.question));
        fragment.appendChild(buildAssistantReply(row));
      });
      // Above anything asked in the meantime: Foundry does not wait for the history.
      messages.querySelector('.welcome').after(fragment);
      messages.scrollTop = messages.scrollHeight;
    } catch (err) {
      console.warn('Could not load earlier messages:', err);
    }
  }

  /** Save one exchange in the background. Failures are logged only: the chat must never notice. */
  function saveExchange(contractName, question, reply) {
    Promise.resolve()
      .then(() =>
        window.ChatStore.saveMessage({
          contractName,
          question,
          response: reply.response,
          citation: reply.citation,
          reasoning: reply.reasoning,
          agent: reply.agent,
        })
      )
      .catch((err) => console.warn('Could not save chat message:', err));
  }

  async function askWebhook(message) {
    const body = new FormData();
    body.append('message', message);

    const res = await fetch(CHAT_WEBHOOK_URL, { method: 'POST', body });
    if (!res.ok) throw new Error('Webhook returned HTTP ' + res.status);
    return normalizeReply(await res.json());
  }

  async function askFoundry(question) {
    const run = contractRun;
    const contract = await window.PdfViewer.getText();
    if (run !== contractRun) throw new Error('The contract was changed before the question was sent.');
    if (currentFile && !contract) window.PdfViewer.notify('This PDF has no readable text, so the agent answers without it.');
    const { text, trace } = await window.FoundryAgent.ask(question, contract);
    return { ...window.FoundryAgent.parseAnswer(text), trace };
  }

  function addFoundryError(err, question) {
    const el = addMessage('assistant', err.message, 'error-message');
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.className = 'btn btn--secondary retry-btn';
    retry.textContent = 'Retry';
    retry.addEventListener('click', () => {
      if (isSending) return;
      el.remove();
      sendQuestion(question, 'foundry');
    });
    el.appendChild(retry);
    messages.scrollTop = messages.scrollHeight;
  }

  function setSending(value) {
    isSending = value;
    updateChatEnabled();
    if (!value && !isIndexing) chatInput.focus();
  }

  async function sendQuestion(text, agent) {
    const contractName = currentContractName || window.ChatStore.contractNameFromFile('');
    // contractRun changes whenever a contract is opened or removed: a reply for an old contract is not shown.
    const run = contractRun;
    setSending(true);
    const pending = addMessage('assistant', 'Reviewing contract…', 'pending');

    try {
      const reply = await (agent === 'foundry' ? askFoundry(text) : askWebhook(text));
      reply.agent = agent;
      pending.remove();
      if (run === contractRun) addAssistantReply(reply);
      saveExchange(contractName, text, reply); // still saved under the contract it was asked about
    } catch (err) {
      console.error('Request to the ' + AGENT_LABELS[agent] + ' failed:', err);
      pending.remove();
      if (run !== contractRun) return;
      if (agent === 'foundry') addFoundryError(err, text);
      else addMessage('assistant', REQUEST_FAILED_MESSAGE, 'error-message');
    } finally {
      setSending(false);
    }
  }

  chatForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const text = chatInput.value.trim();
    if (!text || sendBtn.disabled) return;
    addMessage('user', text);
    chatInput.value = '';
    sendQuestion(text, agentSelect.value);
  });
})();
