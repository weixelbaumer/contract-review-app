(function () {
  'use strict';

  // "Chat history" panel: a list of contracts with saved chats, and a read-only view of one
  // conversation. Data comes from ChatStore (chat-store.js); messages are rendered with the same
  // builders as the live chat (ContractReviewUI in app.js), so they look identical.

  const LOAD_FAILED_MESSAGE = 'We could not load your chat history. Please check your connection and try again.';
  const EMPTY_TITLE = 'No chat history yet';
  const EMPTY_TEXT = 'Questions you ask about a contract are saved here.';
  const SKELETON_ROWS = 3;

  const openBtn = document.getElementById('history-btn');
  const dialog = document.getElementById('history-dialog');
  const closeBtn = document.getElementById('history-close');
  const backBtn = document.getElementById('history-back');
  const title = document.getElementById('history-title');
  const body = document.getElementById('history-body');

  // Only the newest request may update the view (a slow reply must not overwrite a newer one).
  let requestId = 0;

  const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function setBody(...nodes) {
    body.replaceChildren(...nodes);
    body.setAttribute('aria-busy', 'false');
  }

  function setHeader(text, showBack) {
    title.textContent = text;
    backBtn.hidden = !showBack;
  }

  /** Replacing the body or hiding the Back button can drop keyboard focus; keep it inside the dialog. */
  function keepFocusInside(fallback) {
    const active = document.activeElement;
    if (!dialog.contains(active) || active.hidden) fallback.focus();
  }

  /* ---------- States ---------- */

  function renderLoading() {
    body.setAttribute('aria-busy', 'true');
    const rows = [];
    for (let i = 0; i < SKELETON_ROWS; i += 1) rows.push(el('div', 'skeleton-row'));
    const wrap = el('div', 'history-skeleton', '');
    wrap.setAttribute('role', 'status');
    wrap.setAttribute('aria-label', 'Loading chat history');
    wrap.append(...rows);
    body.replaceChildren(wrap);
  }

  function renderEmpty() {
    const box = el('div', 'history-empty');
    box.append(el('p', 'history-empty-title', EMPTY_TITLE), el('p', 'history-empty-text', EMPTY_TEXT));
    setBody(box);
  }

  function renderError(retry) {
    const banner = el('p', 'banner banner--danger', LOAD_FAILED_MESSAGE);
    banner.setAttribute('role', 'alert');
    const retryBtn = el('button', 'btn btn--secondary', 'Try again');
    retryBtn.type = 'button';
    retryBtn.addEventListener('click', retry);
    const wrap = el('div', 'history-error');
    wrap.append(banner, retryBtn);
    setBody(wrap);
    retryBtn.focus();
  }

  /* ---------- Contract list ---------- */

  function contractItem(contract) {
    const li = el('li');
    const btn = el('button', 'history-item');
    btn.type = 'button';
    const name = el('span', 'history-item-name', contract.name);
    const count = contract.count === 1 ? '1 question' : contract.count + ' questions';
    const meta = el('span', 'history-item-meta', count + ' · ' + dateFormat.format(new Date(contract.lastMessageAt)));
    btn.append(name, meta);
    btn.addEventListener('click', () => showConversation(contract.name));
    li.appendChild(btn);
    return li;
  }

  async function showList() {
    const id = ++requestId;
    setHeader('Chat history', false);
    renderLoading();
    keepFocusInside(closeBtn);
    try {
      const contracts = await window.ChatStore.listContracts();
      if (id !== requestId) return;
      if (contracts.length === 0) {
        renderEmpty();
        return;
      }
      const list = el('ul', 'history-list');
      contracts.forEach((contract) => list.appendChild(contractItem(contract)));
      setBody(list);
    } catch (err) {
      console.warn('Loading chat history failed:', err);
      if (id !== requestId) return;
      renderError(showList);
    }
  }

  /* ---------- One conversation ---------- */

  async function showConversation(contractName) {
    const id = ++requestId;
    setHeader(contractName, true);
    renderLoading();
    keepFocusInside(backBtn);
    try {
      const rows = await window.ChatStore.loadConversation(contractName);
      if (id !== requestId) return;
      if (rows.length === 0) {
        renderEmpty();
        return;
      }
      const thread = el('div', 'history-thread');
      rows.forEach((row) => {
        thread.appendChild(window.ContractReviewUI.buildUserMessage(row.question));
        thread.appendChild(window.ContractReviewUI.buildAssistantReply(row));
      });
      setBody(thread);
    } catch (err) {
      console.warn('Loading conversation failed:', err);
      if (id !== requestId) return;
      renderError(() => showConversation(contractName));
    }
  }

  /* ---------- Wiring ---------- */

  openBtn.addEventListener('click', () => {
    dialog.showModal();
    showList(); // refetch on every open so newly saved messages always appear
  });
  closeBtn.addEventListener('click', () => dialog.close());
  backBtn.addEventListener('click', showList);
  dialog.addEventListener('close', () => { requestId += 1; });
  // Click on the backdrop (the dialog element itself) closes it.
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });
})();
