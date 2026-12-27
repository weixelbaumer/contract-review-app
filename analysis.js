(function () {
  'use strict';

  // Right panel: the Chat / Key Legal Terms / Risk Analysis tabs, the "Review Contract" wizard and
  // the "Original AI Reasoning" drawer. All content comes from ANALYSIS_DATA (analysis-data.js),
  // PDF jumps go through PdfViewer (pdf-viewer.js). Results live in memory only.

  const DATA = window.ANALYSIS_DATA;
  const ALL_TERM_IDS = DATA.categories.flatMap((category) => category.terms.map((term) => term.id));
  const SAMPLE_WORDING = 'Sample wording, not taken from your PDF.';
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const ICONS = {
    chevron: ['M6 9l6 6 6-6'],
    pin: ['M12 21s-6-5.3-6-10a6 6 0 0 1 12 0c0 4.7-6 10-6 10z', 'M12 8.5v5M9.5 11h5'],
    sparkle: ['M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z', 'M18.5 16v4M16.5 18h4'],
  };
  const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

  const $ = (id) => document.getElementById(id);

  let fileName = '';
  let contractId = 0; // bumped whenever a contract is opened or removed
  let run = 0; // bumped per contract and per analysis: late results are ignored
  let status = 'empty'; // empty | loading | ready | error
  let analysis = null; // {terms, risks, createdAt}
  let settings = defaultSettings();
  let riskFilter = null; // null | 'risk' | 'favourable'
  let isSummaryOpen = false;

  function defaultSettings() {
    return { contractType: DATA.contractTypes[0], playbook: DATA.playbooks[0].id, terms: new Set(ALL_TERM_IDS) };
  }

  /* ---------- DOM helpers ---------- */

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function button(className, text, onClick) {
    const node = el('button', className, text);
    node.type = 'button';
    node.addEventListener('click', onClick);
    return node;
  }

  function icon(name) {
    const svg = document.createElementNS(SVG_NS, 'svg');
    const attributes = { viewBox: '0 0 24 24', width: 16, height: 16, fill: 'none', stroke: 'currentColor',
      'stroke-width': 1.75, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' };
    Object.entries(attributes).forEach(([key, value]) => svg.setAttribute(key, value));
    ICONS[name].forEach((d) => {
      const path = document.createElementNS(SVG_NS, 'path');
      path.setAttribute('d', d);
      svg.appendChild(path);
    });
    return svg;
  }

  function iconButton(name, label, onClick) {
    const node = button('icon-btn icon-btn--round', undefined, onClick);
    node.setAttribute('aria-label', label);
    node.title = label;
    node.appendChild(icon(name));
    return node;
  }

  const matches = (query, ...texts) => {
    const needle = query.trim().toLowerCase();
    return texts.some((text) => text.toLowerCase().includes(needle));
  };

  /* ---------- Tabs ---------- */

  const tabBar = $('tab-bar');
  const tabs = Array.from(tabBar.querySelectorAll('[role="tab"]'));

  function selectTab(tab) {
    closeDrawer();
    tabs.forEach((candidate) => {
      const isSelected = candidate === tab;
      candidate.setAttribute('aria-selected', String(isSelected));
      candidate.tabIndex = isSelected ? 0 : -1;
      // Panels are stacked and only made invisible, so the chat keeps its scroll position.
      const panel = $(candidate.getAttribute('aria-controls'));
      panel.classList.toggle('is-inactive', !isSelected);
      panel.inert = !isSelected;
    });
  }

  tabs.forEach((tab) => tab.addEventListener('click', () => selectTab(tab)));
  tabBar.addEventListener('keydown', (event) => {
    const current = tabs.indexOf(document.activeElement);
    const target = { ArrowRight: current + 1, ArrowLeft: current - 1, Home: 0, End: tabs.length - 1 }[event.key];
    if (current === -1 || target === undefined) return;
    event.preventDefault();
    const next = tabs[(target + tabs.length) % tabs.length];
    selectTab(next);
    next.focus();
  });

  /* ---------- PDF jumps ---------- */

  /** Look up every clause in the open PDF, so page chips show where the text really is. */
  async function resolvePlaces(result) {
    await Promise.all(result.terms.map(async (term) => {
      term.place = await window.PdfViewer.locate(term.citation, term.phrases, term.pages[0]);
      if (term.place) term.pages = [term.place.page];
    }));
    await Promise.all(result.risks.map(async (risk) => {
      risk.place = await window.PdfViewer.locate(risk.citations[0], risk.phrases, risk.page);
      if (risk.place) risk.page = risk.place.page;
    }));
  }

  async function jump(page, place) {
    const isHighlighted = await window.PdfViewer.goTo(page, place);
    if (isHighlighted) return;
    window.PdfViewer.notify(await window.PdfViewer.getText()
      ? 'This sample clause is not in your PDF.'
      : 'Highlighting is not available: this PDF has no readable text.');
  }

  /* ---------- Analysis state ---------- */

  async function startAnalysis() {
    const id = ++run;
    status = 'loading';
    analysis = null;
    riskFilter = null;
    isSummaryOpen = false;
    render();
    try {
      const result = await DATA.getAnalysis(Array.from(settings.terms), settings.playbook);
      if (id !== run) return;
      await resolvePlaces(result);
      if (id !== run) return;
      analysis = { ...result, createdAt: new Date() };
      status = 'ready';
    } catch (err) {
      if (id !== run) return;
      console.error('The analysis failed:', err);
      status = 'error';
    }
    render();
  }

  function resetAnalysis() {
    run += 1;
    contractId += 1;
    exportResult.hidden = true;
    status = 'empty';
    analysis = null;
    settings = defaultSettings();
    riskFilter = null;
    isSummaryOpen = false;
    termSearch.value = '';
    riskSearch.value = '';
    if (wizard.open) wizard.close();
    selectTab(tabs[0]);
    render();
  }

  function render() {
    const isReady = status === 'ready';
    [['terms', 'Pull the key legal terms out of this contract, each with its clause and page.'],
      ['risks', 'Compare this contract with your playbook and see risks and favourable clauses.']].forEach(([name, text]) => {
      $(name + '-content').hidden = !isReady;
      $(name + '-state').hidden = isReady;
      $(name + '-state').replaceChildren(...stateView(text));
    });
    $('sample-label').hidden = !isReady;
    updateExportButton();
    if (!isReady) return;
    renderTerms();
    renderRisks();
  }

  function stateView(emptyText) {
    if (status === 'loading') {
      const spinner = el('span', 'spinner');
      spinner.setAttribute('aria-hidden', 'true');
      return [spinner, el('p', 'analysis-state-text', 'Analysing the contract…')];
    }
    if (status === 'error') {
      const banner = el('p', 'banner banner--danger', 'The analysis could not be completed.');
      return [banner, button('btn btn--secondary', 'Try again', startAnalysis)];
    }
    return [el('p', 'analysis-state-text', emptyText), button('btn btn--primary', 'Review Contract', () => openWizard(1))];
  }

  /* ---------- Accordion ---------- */

  /** @param {{key: string, head: Node[], body: () => Node[]}} item */
  function accordionItem(prefix, item, openKeys) {
    const card = el('li', 'accordion-item');
    const head = button('accordion-head', undefined, () => setOpen(!openKeys.has(item.key)));
    const body = el('div', 'accordion-body');
    body.id = prefix + '-' + item.key;
    head.setAttribute('aria-controls', body.id);
    head.append(...item.head, icon('chevron'));
    body.append(...item.body());

    function setOpen(isOpen) {
      openKeys[isOpen ? 'add' : 'delete'](item.key);
      head.setAttribute('aria-expanded', String(isOpen));
      body.hidden = !isOpen;
    }
    setOpen(openKeys.has(item.key));
    card.append(head, body);
    return card;
  }

  function fillList(list, items, emptyText) {
    list.replaceChildren(...(items.length ? items : [el('li', 'list-empty', emptyText)]));
  }

  /** Swap a text for a textarea with Save and Cancel. Edits last until the page is closed. */
  function editText(node, label, value, onSave, onDone) {
    const form = el('form', 'inline-edit');
    const input = el('textarea');
    input.setAttribute('aria-label', label);
    input.rows = 3;
    input.value = value;
    const save = el('button', 'btn btn--primary', 'Save');
    save.type = 'submit';
    const actions = el('div', 'inline-edit-actions');
    actions.append(button('btn btn--secondary', 'Cancel', onDone), save);
    form.append(input, actions);
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const text = input.value.trim();
      if (text && text !== value) onSave(text);
      onDone();
    });
    form.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      onDone();
    });
    node.replaceChildren(form);
    input.focus();
  }

  /* ---------- Key Legal Terms ---------- */

  const termSearch = $('term-search');
  const openTerms = new Set();

  function renderTerms() {
    const shown = analysis.terms.filter((term) => matches(termSearch.value, term.name, term.value));
    fillList($('terms-list'), shown.map(termItem), 'No key terms match your search.');
    $('terms-summary').hidden = !isSummaryOpen;
    $('summary-btn').setAttribute('aria-expanded', String(isSummaryOpen));
    if (isSummaryOpen) {
      $('terms-summary').replaceChildren(
        el('h3', 'summary-title', 'Summary'),
        el('p', 'summary-text', analysis.terms.map((term) => term.name + ': ' + term.value).join('. ') + '.'),
        el('p', 'sample-note', 'Put together from the sample terms below.')
      );
    }
  }

  function termItem(term) {
    const name = el('span', 'accordion-title', term.name);
    const value = el('span', 'accordion-value', term.value);
    return accordionItem('term', { key: term.id, head: [name, value], body: () => termBody(term) }, openTerms);
  }

  function termBody(term) {
    const valueRow = el('div', 'detail-row');
    const valueText = el('p', 'detail-text', term.value);
    const edit = button('text-btn', 'Edit', () => {
      edit.hidden = true;
      editText(valueText, 'Clause value of ' + term.name, term.value, (text) => {
        term.value = text;
        term.isValueEdited = true;
      }, () => {
        renderTerms();
        const card = document.getElementById('term-' + term.id);
        if (card) card.querySelector('.text-btn').focus();
      });
    });
    edit.setAttribute('aria-label', 'Edit clause value of ' + term.name);
    const label = el('div', 'detail-head');
    label.append(el('h4', 'detail-label', term.isValueEdited ? 'Clause value (edited)' : 'Clause value'), edit);
    valueRow.append(label, valueText);

    const pageRow = el('div', 'detail-row');
    const chips = el('div', 'chip-row');
    term.pages.forEach((page) => {
      const chip = button('page-chip', 'Page ' + page, () => jump(page, term.place));
      chip.setAttribute('aria-label', 'Go to page ' + page + ' for ' + term.name);
      chips.appendChild(chip);
    });
    pageRow.append(el('h4', 'detail-label', 'Page number'), chips);

    const justify = button('btn btn--secondary', 'View Justification', () => openDrawer({
      source: term,
      clause: term.name,
      answer: term.value,
      reasoningKey: 'justification',
      citations: [{ page: term.pages[0], text: term.citation, place: term.place }],
    }, justify));
    return [valueRow, pageRow, justify];
  }

  /** CSV that Excel opens directly. */
  function exportTerms() {
    const cell = (value) => {
      const text = String(value);
      const safe = /^[=+\-@\t\r]/.test(text) ? "'" + text : text; // never let a cell run as a formula
      return '"' + safe.replace(/"/g, '""') + '"';
    };
    const rows = [['Key term', 'Value', 'Pages', 'Justification', 'Source'],
      ...analysis.terms.map((term) => [term.name, term.value, term.pages.join(', '), term.justification, 'Sample analysis'])];
    const csv = '\uFEFF' + rows.map((row) => row.map(cell).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const link = el('a');
    link.href = url;
    link.download = window.ChatStore.contractNameFromFile(fileName) + ' - key terms (sample).csv';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  /* Export To Airtable: the Foundry agent reads the contract and saves the record with its own tool. */

  const exportBtn = $('export-airtable-btn');
  const exportResult = $('export-result');
  let isExporting = false;

  function updateExportButton() {
    const { isConfigured } = window.FoundryAgent;
    // aria-disabled keeps the button focusable, so keyboard users can reach the reason.
    exportBtn.setAttribute('aria-disabled', String(isExporting || !isConfigured));
    exportBtn.setAttribute('aria-busy', String(isExporting));
    exportBtn.textContent = isExporting ? 'Exporting…' : 'Export To Airtable';
    const hint = isConfigured ? '' : 'Add your Azure key to foundry-config.js first';
    exportBtn.parentElement.title = hint;
    $('airtable-hint').textContent = hint;
  }

  function showExport(...nodes) {
    exportResult.replaceChildren(...nodes);
    exportResult.hidden = false;
    exportResult.parentElement.scrollTop = 0;
  }

  async function exportToAirtable() {
    if (isExporting || !window.FoundryAgent.isConfigured) return; // one click must never save twice
    const exportedFile = fileName;
    const id = contractId;
    isExporting = true;
    updateExportButton();
    exportResult.hidden = true;
    try {
      const contract = await window.PdfViewer.getText();
      if (id !== contractId) return;
      if (!contract) {
        showExport(el('p', 'banner banner--danger', 'This PDF has no readable text, so there is nothing to export.'));
        return;
      }
      const { text, trace } = await window.FoundryAgent.ask(window.FoundryAgent.exportInstruction, contract);
      const answer = window.FoundryAgent.parseAnswer(text).response;
      const result = window.FoundryAgent.parseExport(answer);
      if (id === contractId) showExportResult(result, answer, trace);
      else window.PdfViewer.notify('Airtable export of ' + exportedFile + ': ' + (result.recordId || 'save not confirmed'));
    } catch (err) {
      console.error('The Airtable export failed:', err);
      if (id === contractId) showExportError(err);
      else window.PdfViewer.notify('Airtable export of ' + exportedFile + ' failed.');
    } finally {
      isExporting = false;
      updateExportButton();
    }
  }

  function showExportResult({ values, recordId }, answer, trace) {
    const nodes = [el('h3', 'summary-title', recordId ? 'Airtable record reported by the agent' : 'The save could not be confirmed')];
    if (Object.values(values).some(Boolean)) {
      const list = el('dl', 'export-values');
      Object.entries(values).forEach(([field, value]) => list.append(el('dt', '', field), el('dd', '', value || 'Not reported')));
      if (recordId) list.append(el('dt', '', 'Record ID'), el('dd', '', recordId));
      nodes.push(list);
    } else if (recordId) nodes.push(el('p', 'summary-text', 'Record ID: ' + recordId));
    if (!recordId) {
      nodes.push(el('p', 'sample-note', 'The agent named no Airtable record ID. Check your table before you export again. Its reply:'),
        el('p', 'summary-text export-reply', answer));
    }
    nodes.push(window.ContractReviewUI.buildTrace(trace));
    showExport(...nodes);
  }

  function showExportError(err) {
    const banner = el('p', 'banner banner--danger', err.message);
    banner.setAttribute('role', 'alert');
    const nodes = [banner];
    // Without an HTTP error the agent may have finished its work unseen.
    if (!err.status || err.status < 400) nodes.push(el('p', 'sample-note', 'The record may already be saved. Check your table before you retry.'));
    nodes.push(button('btn btn--secondary retry-btn', 'Retry', exportToAirtable));
    showExport(...nodes);
  }

  exportBtn.addEventListener('click', exportToAirtable);
  termSearch.addEventListener('input', renderTerms);
  $('export-excel-btn').addEventListener('click', exportTerms);
  $('manage-terms-btn').addEventListener('click', () => openWizard(1));
  $('summary-btn').addEventListener('click', () => {
    isSummaryOpen = !isSummaryOpen;
    renderTerms();
  });

  /* ---------- Risk Analysis ---------- */

  const riskSearch = $('risk-search');
  const openRisks = new Set();
  const filterButtons = [['risk', 'Risk', $('filter-risk')], ['favourable', 'Favourable', $('filter-favourable')]];

  function renderRisks() {
    filterButtons.forEach(([key, label, node]) => {
      node.textContent = label + ' ' + analysis.risks.filter((risk) => risk.status === key).length;
      node.setAttribute('aria-pressed', String(riskFilter === key));
    });
    const shown = analysis.risks.filter((risk) =>
      (!riskFilter || risk.status === riskFilter) && matches(riskSearch.value, risk.title, risk.topic));
    fillList($('risks-list'), shown.map(riskItem), 'No findings match your search or filter.');
  }

  function riskItem(risk) {
    const badge = el('span', 'status-badge status-badge--' + risk.status, risk.status === 'risk' ? 'Risk' : 'Favourable');
    const body = () => {
      const row = el('div', 'risk-actions');
      const sparkle = iconButton('sparkle', 'Show AI reasoning for ' + risk.title, () => openDrawer({
        source: risk,
        clause: risk.topic,
        answer: risk.title,
        reasoningKey: 'reasoning',
        citations: risk.citations.map((text) => ({ page: risk.page, text, place: risk.place })),
        consequences: risk.consequences,
        solution: risk.solution,
      }, sparkle));
      row.append(iconButton('pin', 'Show clause in the PDF: ' + risk.title, () => jump(risk.page, risk.place)), sparkle);
      return [el('span', 'topic-pill', risk.topic), el('p', 'detail-text', risk.explanation), row];
    };
    return accordionItem('finding', { key: risk.id, head: [el('span', 'accordion-title', risk.title), badge], body }, openRisks);
  }

  riskSearch.addEventListener('input', renderRisks);
  filterButtons.forEach(([key, , node]) => node.addEventListener('click', () => {
    riskFilter = riskFilter === key ? null : key;
    renderRisks();
  }));
  $('view-playbook-btn').addEventListener('click', () => openWizard(2, true));

  /* ---------- Reasoning drawer ---------- */

  const drawer = $('reasoning-drawer');
  const drawerBody = $('drawer-body');
  const panelStack = $('panel-stack');
  let drawerItem = null;
  let drawerOpener = null;

  function openDrawer(item, opener) {
    drawerItem = item;
    drawerOpener = opener;
    renderDrawer();
    drawer.hidden = false;
    panelStack.inert = true;
    $('drawer-back').focus();
  }

  function closeDrawer() {
    if (drawer.hidden) return;
    drawer.hidden = true;
    panelStack.inert = false;
    if (drawerOpener && drawerOpener.isConnected) drawerOpener.focus();
    drawerItem = null;
  }

  function drawerCard(label, tone, content) {
    const card = el('section', 'reason-card');
    card.append(el('h4', 'reason-tag reason-tag--' + tone, label), content);
    return card;
  }

  function renderDrawer() {
    const { source, clause, answer, reasoningKey, citations, consequences, solution } = drawerItem;
    $('drawer-created').textContent = 'Created on ' + dateFormat.format(analysis.createdAt);
    const meta = el('div', 'reason-meta');
    meta.append(el('span', 'reason-tag reason-tag--info', 'AI Reasoning'), el('span', 'reason-file', fileName),
      el('span', 'reason-clause', 'Clause: ' + clause));

    const reasoningText = el('p', 'detail-text', source[reasoningKey]);
    const list = el('ul', 'reason-citations');
    citations.forEach((citation) => {
      const li = el('li');
      li.appendChild(button('citation-btn', 'Page ' + citation.page + ': \u201C' + citation.text + '\u201D',
        () => jump(citation.page, citation.place)));
      if (!citation.place || !citation.place.isExact) li.appendChild(el('p', 'sample-note', SAMPLE_WORDING));
      list.appendChild(li);
    });

    const cards = [
      drawerCard('Answer', 'info', el('p', 'detail-text', answer)),
      el('p', 'generated-label', source.isReasoningEdited ? 'Edited by you' : 'AI generated'),
      drawerCard('Reasoning', 'danger', reasoningText),
      drawerCard('Citations', 'success', list),
    ];
    if (consequences) cards.push(drawerCard('Consequences', 'danger', el('p', 'detail-text', consequences)));
    if (solution) cards.push(drawerCard('Solution', 'success', el('p', 'detail-text', solution)));
    drawerBody.replaceChildren(meta, el('p', 'sample-note', 'Sample analysis: not a real AI result.'), ...cards);

    const edit = $('drawer-edit');
    edit.disabled = false;
    edit.onclick = () => {
      edit.disabled = true;
      editText(reasoningText, 'AI reasoning', source[reasoningKey], (text) => {
        source[reasoningKey] = text;
        source.isReasoningEdited = true;
      }, () => {
        renderDrawer();
        edit.focus();
      });
    };
  }

  $('drawer-back').addEventListener('click', closeDrawer);
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !drawer.hidden && !document.querySelector('dialog[open]')) closeDrawer();
  });

  /* ---------- Wizard ---------- */

  const wizard = $('wizard-dialog');
  const nextBtn = $('wizard-next');
  const backBtn = $('wizard-back');
  const typeSelects = [$('wizard-type-1'), $('wizard-type-2')];
  const playbookSelect = $('wizard-playbook');
  const categorySearch = $('category-search');
  const clauseSearch = $('clause-search');
  let draft = null; // a copy of the settings, kept only when the analysis starts
  let step = 1;
  let isReadOnly = false;
  let activeCategory = DATA.categories[0].id;
  let activeClause = '';

  function openWizard(startStep, readOnly = false) {
    draft = { ...settings, terms: new Set(settings.terms) };
    isReadOnly = readOnly;
    activeCategory = DATA.categories[0].id;
    activeClause = '';
    categorySearch.value = '';
    clauseSearch.value = '';
    $('wizard-title').textContent = readOnly ? 'Playbook' : 'Review Contract';
    $('wizard-file').textContent = fileName;
    $('wizard-steps').hidden = readOnly;
    typeSelects.forEach((select) => { select.disabled = readOnly; });
    playbookSelect.disabled = readOnly;
    wizard.showModal();
    showStep(startStep);
  }

  function showStep(number) {
    step = number;
    $('wizard-step-1').hidden = step !== 1;
    $('wizard-step-2').hidden = step !== 2;
    Array.from($('wizard-steps').children).forEach((item, i) => {
      item.classList.toggle('is-done', i + 1 < step);
      if (i + 1 === step) item.setAttribute('aria-current', 'step');
      else item.removeAttribute('aria-current');
    });
    backBtn.hidden = isReadOnly;
    backBtn.textContent = step === 1 ? 'Cancel' : 'Back';
    nextBtn.textContent = isReadOnly ? 'Close' : step === 1 ? 'Continue' : 'Start Analysis';
    renderWizard();
    $('wizard-body').scrollTop = 0;
    $('wizard-title').focus();
  }

  function setOptions(select, options, value) {
    select.replaceChildren(...options.map(([id, name]) => new Option(name, id, false, id === value)));
  }

  function renderWizard() {
    typeSelects.forEach((select) => setOptions(select, DATA.contractTypes.map((type) => [type, type]), draft.contractType));
    const playbooks = DATA.playbooks.filter((playbook) => playbook.contractType === draft.contractType);
    setOptions(playbookSelect, playbooks.map((playbook) => [playbook.id, playbook.name]), draft.playbook);
    renderCategories();
    renderCategoryTerms();
    renderClauses();
    updateSelection();
  }

  function updateSelection() {
    nextBtn.disabled = !isReadOnly && draft.terms.size === 0;
    $('wizard-hint').hidden = isReadOnly || draft.terms.size > 0;
    $('enable-all').checked = draft.terms.size === ALL_TERM_IDS.length;
    DATA.categories.forEach((category) => {
      const count = document.getElementById('count-' + category.id);
      if (count) count.textContent = category.terms.filter((term) => draft.terms.has(term.id)).length + '/' + category.terms.length;
    });
  }

  /** A list of buttons where one is current (categories, playbook clauses). */
  function pickList(list, items, activeId, emptyText, onPick) {
    list.replaceChildren(...(items.length ? items.map((item) => {
      const li = el('li');
      const pick = button('pick-item', undefined, () => {
        onPick(item.id);
        list.querySelector('[aria-current="true"]').focus();
      });
      pick.append(el('span', '', item.name));
      if (item.countId) {
        const count = el('span', 'pick-count');
        count.id = item.countId;
        pick.append(count);
      }
      if (item.id === activeId) pick.setAttribute('aria-current', 'true');
      li.appendChild(pick);
      return li;
    }) : [el('li', 'list-empty', emptyText)]));
  }

  function renderCategories() {
    const shown = DATA.categories.filter((category) =>
      matches(categorySearch.value, category.name, ...category.terms.map((term) => term.name)));
    if (shown.length && !shown.some((category) => category.id === activeCategory)) activeCategory = shown[0].id;
    pickList($('category-list'), shown.map((category) => ({ ...category, countId: 'count-' + category.id })), activeCategory,
      'No categories found.', (id) => {
        activeCategory = id;
        renderCategories();
        renderCategoryTerms();
      });
    updateSelection();
  }

  function renderCategoryTerms() {
    const category = DATA.categories.find((candidate) => candidate.id === activeCategory);
    $('category-title').textContent = category.name;
    $('category-terms').replaceChildren(...category.terms.map((term) => {
      const label = el('label', 'check-row');
      const input = el('input');
      input.type = 'checkbox';
      input.checked = draft.terms.has(term.id);
      input.addEventListener('change', () => {
        draft.terms[input.checked ? 'add' : 'delete'](term.id);
        updateSelection();
      });
      label.append(input, el('span', '', term.name));
      return label;
    }));
  }

  function renderClauses() {
    const playbook = DATA.playbooks.find((candidate) => candidate.id === draft.playbook);
    const shown = playbook.clauses.map((id) => ({ id, ...DATA.clauses[id] }))
      .filter((clause) => matches(clauseSearch.value, clause.name, clause.text));
    if (!shown.some((clause) => clause.id === activeClause)) activeClause = shown.length ? shown[0].id : '';
    pickList($('clause-list'), shown, activeClause, 'No clauses found.', (id) => {
      activeClause = id;
      renderClauses();
    });
    const clause = shown.find((candidate) => candidate.id === activeClause);
    $('clause-title').textContent = clause ? clause.name : 'No clause selected';
    $('clause-text').textContent = clause ? clause.text : '';
  }

  typeSelects.forEach((select) => select.addEventListener('change', () => {
    draft.contractType = select.value;
    draft.playbook = DATA.playbooks.find((playbook) => playbook.contractType === select.value).id;
    renderWizard();
  }));
  playbookSelect.addEventListener('change', () => {
    draft.playbook = playbookSelect.value;
    renderClauses();
  });
  categorySearch.addEventListener('input', () => {
    renderCategories();
    renderCategoryTerms();
  });
  clauseSearch.addEventListener('input', renderClauses);
  $('enable-all').addEventListener('change', (event) => {
    draft.terms = new Set(event.target.checked ? ALL_TERM_IDS : []);
    renderCategoryTerms();
    updateSelection();
  });
  backBtn.addEventListener('click', () => {
    if (step === 1) wizard.close();
    else showStep(1);
  });
  nextBtn.addEventListener('click', () => {
    if (isReadOnly) wizard.close();
    else if (step === 1) showStep(2);
    else {
      settings = draft;
      wizard.close();
      startAnalysis();
    }
  });
  $('wizard-close').addEventListener('click', () => wizard.close());
  // Keep Tab inside the dialog instead of letting it wander into the browser's own controls.
  wizard.addEventListener('keydown', (event) => {
    if (event.key !== 'Tab') return;
    const focusable = Array.from(wizard.querySelectorAll('button, input, select')).filter((node) => !node.disabled && node.offsetParent);
    const [first, last] = [focusable[0], focusable[focusable.length - 1]];
    if (event.shiftKey && (document.activeElement === first || document.activeElement === $('wizard-title'))) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  });

  /* ---------- Contract changes ---------- */

  document.addEventListener('contract:opened', (event) => {
    fileName = event.detail.file.name;
    openTerms.clear();
    openRisks.clear();
    resetAnalysis();
  });
  document.addEventListener('contract:closed', resetAnalysis);
  render();
})();
