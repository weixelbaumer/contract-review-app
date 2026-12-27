(function () {
  'use strict';

  // PDF viewer built on pdf.js (canvas + text layer) so clauses can be highlighted.
  // app.js announces the open contract with the events "contract:opened" and "contract:closed".
  // Other scripts use window.PdfViewer: locate(), goTo(), getText(), notify().

  const CDN = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/';
  const WORKER_URL = CDN + 'pdf.worker.min.js';
  const WORKER_INTEGRITY = 'sha384-SnzOobpRMLXZ52iJvZm/C0fYw0OQemTXzTjIsdsfMcrCtCEe9qgzxTd3RSklO5x2';
  // Fonts and character maps for PDFs that do not embed their own (cdnjs does not host these).
  const ASSETS = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/';
  const CSS_UNITS = 96 / 72; // PDF points to CSS pixels: this scale is shown as 100%
  const ZOOM_STEP = 0.1;
  const MIN_ZOOM = 0.3;
  const MAX_ZOOM = 3;
  const MAX_FIT_ZOOM = 1.5;
  const MAX_CANVAS_PIXELS = 16000000;
  const TOAST_MS = 4000;
  const NOTE_FALLBACK = 'Highlighting is unavailable for this PDF.';

  const $ = (id) => document.getElementById(id);
  const viewer = $('viewer');
  const toolbar = $('pdf-toolbar');
  const scroller = $('pdf-scroll');
  const note = $('pdf-note');
  const toast = $('pdf-toast');
  const pageForm = $('page-form');
  const pageInput = $('page-input');
  const pageTotal = $('page-total');
  const zoomLabel = $('zoom-level');
  const searchToggle = $('pdf-search-toggle');
  const searchBar = $('pdf-search');
  const searchInput = $('pdf-search-input');
  const searchCount = $('pdf-search-count');

  let run = 0; // bumped on open/close: late work for an old PDF is ignored
  let doc = null;
  let pages = []; // {number, page, el, content, index, task, renderedZoom, marks}
  let zoom = 1;
  let isFit = true;
  let currentPage = 1;
  let ready = Promise.resolve(false); // resolves to true when pdf.js shows the PDF
  let observer = null;
  let fallbackUrl = null;
  let fallbackFrame = null;
  let highlights = []; // {page, start, end}
  let activeHighlight = -1;
  let searchRun = 0;
  let toastTimer = 0;

  /* ---------- Loading ---------- */

  let workerReady = null;

  /** Runs pdf.js on the main thread: slower, but works where web workers are blocked. */
  function loadMainThreadWorker() {
    return new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = WORKER_URL;
      script.integrity = WORKER_INTEGRITY;
      script.crossOrigin = 'anonymous';
      script.onload = resolve; // defines window.pdfjsWorker, which pdf.js then uses directly
      script.onerror = () => reject(new Error('The pdf.js worker could not be loaded.'));
      document.head.appendChild(script);
    });
  }

  /** A worker from a CDN origin is blocked, above all on file://, so it is started from a Blob URL. */
  function prepareWorker() {
    if (!workerReady) {
      workerReady = fetch(WORKER_URL, { integrity: WORKER_INTEGRITY })
        .then((res) => {
          if (!res.ok) throw new Error('pdf.js worker: HTTP ' + res.status);
          return res.text();
        })
        .then((code) => {
          const blob = new Blob([code], { type: 'text/javascript' });
          window.pdfjsLib.GlobalWorkerOptions.workerSrc = URL.createObjectURL(blob);
        })
        .catch((err) => {
          console.warn('pdf.js worker from Blob failed, using the main thread:', err);
          return loadMainThreadWorker();
        })
        .catch((err) => {
          workerReady = null; // allow another try with the next upload
          throw err;
        });
    }
    return workerReady;
  }

  async function loadDocument(file) {
    if (!window.pdfjsLib) throw new Error('pdf.js could not be loaded.');
    await prepareWorker();
    const read = async () =>
      window.pdfjsLib.getDocument({
        data: new Uint8Array(await file.arrayBuffer()),
        isEvalSupported: false, // a crafted PDF must not run code in this page (CVE-2024-4367)
        cMapUrl: ASSETS + 'cmaps/',
        cMapPacked: true,
        standardFontDataUrl: ASSETS + 'standard_fonts/',
      }).promise;
    try {
      return await read();
    } catch (err) {
      const isFileProblem = ['InvalidPDFException', 'PasswordException', 'MissingPDFException'].includes(err.name);
      if (isFileProblem || window.pdfjsWorker) throw err;
      console.warn('pdf.js failed with a worker, retrying on the main thread:', err);
      await loadMainThreadWorker();
      return read();
    }
  }

  function reset() {
    run += 1;
    searchRun += 1;
    if (observer) observer.disconnect();
    pages.forEach((entry) => entry.task && entry.task.cancel());
    if (doc) doc.destroy();
    if (fallbackUrl) URL.revokeObjectURL(fallbackUrl);
    doc = null;
    pages = [];
    observer = null;
    fallbackUrl = null;
    fallbackFrame = null;
    highlights = [];
    activeHighlight = -1;
    currentPage = 1;
    isFit = true;
    scroller.replaceChildren();
    scroller.scrollTop = 0;
    note.hidden = true;
    toast.hidden = true;
    searchInput.value = '';
    searchCount.textContent = '';
    searchBar.hidden = true;
    searchToggle.setAttribute('aria-expanded', 'false');
    setToolbarEnabled(false);
    pageInput.value = '1';
    pageTotal.textContent = '';
  }

  async function open(file) {
    reset();
    const id = run;
    showNote('Loading PDF…');
    try {
      const loaded = await loadDocument(file);
      if (id !== run) {
        loaded.destroy();
        return false;
      }
      doc = loaded;
      const numbers = Array.from({ length: loaded.numPages }, (_, i) => i + 1);
      const loadedPages = await Promise.all(numbers.map((number) => loaded.getPage(number)));
      if (id !== run) return false;
      pages = loadedPages.map(createPage);
      scroller.replaceChildren(...pages.map((entry) => entry.el));
      note.hidden = true;
      pageTotal.textContent = 'of ' + pages.length;
      pageInput.max = String(pages.length);
      setToolbarEnabled(true);
      setZoom(fitZoom());
      observePages();
      return true;
    } catch (err) {
      if (id !== run) return false;
      console.error('pdf.js could not show this PDF:', err);
      showFallback(file);
      return false;
    }
  }

  function createPage(page, i) {
    const el = document.createElement('div');
    el.className = 'pdf-page';
    el.setAttribute('role', 'group');
    el.setAttribute('aria-label', 'Page ' + (i + 1));
    return { number: i + 1, page, el, content: null, index: null, task: null, renderedZoom: 0, textDivs: [], textItems: [] };
  }

  /** Last resort: the browser's own viewer. Page jumps still work, highlighting does not. */
  function showFallback(file) {
    pages = [];
    fallbackUrl = URL.createObjectURL(file);
    showFallbackPage(1);
    showNote(NOTE_FALLBACK);
    pageInput.disabled = false;
    pageForm.querySelector('button').disabled = false;
    pageInput.removeAttribute('max');
  }

  function showFallbackPage(number) {
    // A new frame each time: changing only the #page part does not move every browser's viewer.
    fallbackFrame = document.createElement('iframe');
    fallbackFrame.className = 'pdf-fallback';
    fallbackFrame.title = 'Contract PDF preview';
    fallbackFrame.src = fallbackUrl + '#page=' + number;
    scroller.replaceChildren(fallbackFrame);
  }

  function setToolbarEnabled(enabled) {
    toolbar.querySelectorAll('button, input').forEach((control) => { control.disabled = !enabled; });
  }

  function showNote(text) {
    note.textContent = text;
    note.hidden = false;
  }

  function notify(text) {
    clearTimeout(toastTimer);
    toast.textContent = text;
    toast.hidden = false;
    toastTimer = setTimeout(() => { toast.hidden = true; }, TOAST_MS);
  }

  /* ---------- Rendering ---------- */

  function fitZoom() {
    const widest = Math.max(...pages.map((entry) => entry.page.getViewport({ scale: CSS_UNITS }).width));
    const style = getComputedStyle(scroller);
    const room = scroller.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    return Math.min(Math.max(room / widest, MIN_ZOOM), MAX_FIT_ZOOM);
  }

  function setZoom(value) {
    // Keep the same spot of the same page in view.
    const anchor = pages[currentPage - 1];
    const ratio = anchor && anchor.el.offsetHeight
      ? (scroller.scrollTop - anchor.el.offsetTop) / anchor.el.offsetHeight
      : 0;
    zoom = Math.min(Math.max(value, MIN_ZOOM), MAX_ZOOM);
    zoomLabel.textContent = Math.round(zoom * 100) + '%';
    pages.forEach((entry) => {
      const viewport = entry.page.getViewport({ scale: zoom * CSS_UNITS });
      entry.el.style.width = Math.floor(viewport.width) + 'px';
      entry.el.style.height = Math.floor(viewport.height) + 'px';
    });
    if (anchor && ratio > 0) scroller.scrollTop = anchor.el.offsetTop + ratio * anchor.el.offsetHeight;
    pages.filter((entry) => entry.isNear).forEach(renderSafely);
  }

  /** Only pages near the visible area keep a canvas, so long contracts stay light. */
  function observePages() {
    observer = new IntersectionObserver((entries) => {
      entries.forEach(({ target, isIntersecting }) => {
        const entry = pages.find((candidate) => candidate.el === target);
        if (!entry) return;
        entry.isNear = isIntersecting;
        if (isIntersecting) renderSafely(entry);
        else unrender(entry);
      });
    }, { root: scroller, rootMargin: '800px 0px' });
    pages.forEach((entry) => observer.observe(entry.el));
  }

  function unrender(entry) {
    if (entry.task) entry.task.cancel();
    entry.task = null;
    entry.renderedZoom = 0;
    entry.rendering = null;
    entry.run = (entry.run || 0) + 1;
    entry.textDivs = [];
    entry.el.replaceChildren();
  }

  function renderSafely(entry) {
    renderPage(entry).catch((err) => {
      if (err && err.name === 'RenderingCancelledException') return;
      console.error('Page ' + entry.number + ' could not be rendered:', err);
    });
  }

  /** Resolves when the text layer exists; the canvas is painted in parallel. */
  function renderPage(entry) {
    if (entry.renderedZoom === zoom && entry.rendering) return entry.rendering;
    if (entry.task) entry.task.cancel();
    entry.renderedZoom = zoom;
    entry.run = (entry.run || 0) + 1;
    entry.rendering = drawPage(entry, zoom, entry.run);
    return entry.rendering;
  }

  async function drawPage(entry, atZoom, run) {
    const viewport = entry.page.getViewport({ scale: atZoom * CSS_UNITS });
    const canvas = document.createElement('canvas');
    const pixels = viewport.width * viewport.height;
    const ratio = Math.min(window.devicePixelRatio || 1, Math.sqrt(MAX_CANVAS_PIXELS / pixels));
    canvas.width = Math.floor(viewport.width * ratio);
    canvas.height = Math.floor(viewport.height * ratio);

    entry.task = entry.page.render({
      canvasContext: canvas.getContext('2d'),
      viewport,
      transform: [ratio, 0, 0, ratio, 0, 0],
    });
    entry.task.promise.catch((err) => {
      if (err.name !== 'RenderingCancelledException') console.error('Page ' + entry.number + ' could not be painted:', err);
    });

    const content = await getContent(entry);
    if (entry.run !== run || entry.renderedZoom !== atZoom) return;
    const layer = document.createElement('div');
    layer.className = 'textLayer';
    layer.style.setProperty('--scale-factor', String(viewport.scale));
    const textDivs = [];
    await window.pdfjsLib.renderTextLayer({ textContentSource: content, container: layer, viewport, textDivs }).promise;
    if (entry.run !== run || entry.renderedZoom !== atZoom) return;
    entry.textDivs = textDivs;
    entry.el.replaceChildren(canvas, layer);
    paintHighlights(entry);
  }

  async function getContent(entry) {
    if (!entry.contentPromise) entry.contentPromise = entry.page.getTextContent();
    entry.content = await entry.contentPromise;
    return entry.content;
  }

  async function getIndex(entry) {
    if (!entry.index) {
      const content = await getContent(entry);
      entry.index = window.TextMatch.buildIndex(content.items.map((item) => item.str));
    }
    return entry.index;
  }

  /* ---------- Highlighting ---------- */

  function paintHighlights(entry) {
    if (!entry.textDivs.length || !entry.index) return;
    const strings = entry.content.items.map((item) => item.str);
    entry.el.querySelectorAll('mark').forEach((mark) => {
      const div = mark.parentElement;
      if (div) div.textContent = div.textContent; // drops the marks, keeps the text
    });
    const byItem = new Map();
    highlights.forEach((highlight, i) => {
      if (highlight.page !== entry.number) return;
      window.TextMatch.toRanges(entry.index, highlight).forEach((range) => {
        if (!byItem.has(range.item)) byItem.set(range.item, []);
        byItem.get(range.item).push({ ...range, isActive: i === activeHighlight });
      });
    });
    byItem.forEach((ranges, item) => {
      const text = strings[item];
      const nodes = [];
      let position = 0;
      ranges.forEach((range) => {
        const mark = document.createElement('mark');
        mark.className = range.isActive ? 'is-active' : '';
        mark.textContent = text.slice(range.from, range.to);
        nodes.push(text.slice(position, range.from), mark);
        position = range.to;
      });
      nodes.push(text.slice(position));
      entry.textDivs[item].replaceChildren(...nodes);
    });
  }

  function repaintAll() {
    pages.forEach(paintHighlights);
  }

  /** Scroll to the active highlight and mark it. */
  async function showActiveHighlight() {
    const id = run;
    const highlight = highlights[activeHighlight];
    const entry = pages[highlight.page - 1];
    scrollToPage(entry.number);
    await getIndex(entry);
    entry.isNear = true;
    await renderPage(entry);
    if (id !== run || highlights[activeHighlight] !== highlight) return;
    repaintAll();
    const mark = entry.el.querySelector('mark.is-active');
    if (!mark) return;
    const box = scroller.getBoundingClientRect();
    const target = mark.getBoundingClientRect();
    scroller.scrollTop += target.top - box.top - box.height / 3;
    if (target.left < box.left || target.right > box.right) scroller.scrollLeft += target.left - box.left - 24;
    updateCurrentPage();
  }

  /**
   * Find a clause anywhere in the PDF: the full quote first, then its longest matching part,
   * then the shorter fallback phrases.
   * @param {string} quote
   * @param {string[]} [phrases]
   * @param {number} [preferredPage] searched first, so repeated wording resolves to the right page
   * @returns {Promise<{page: number, start: number, end: number, isExact: boolean} | null>}
   */
  async function locate(quote, phrases = [], preferredPage = 0) {
    const id = run;
    if (!(await ready) || id !== run) return null;
    const ordered = pages.slice().sort((a, b) => (b.number === preferredPage) - (a.number === preferredPage));
    const indexes = await Promise.all(ordered.map(getIndex));
    if (id !== run) return null;
    const { findPhrase, findLongest } = window.TextMatch;
    const attempts = [
      [findPhrase, quote, true],
      [findLongest, quote, false],
      ...phrases.map((phrase) => [findPhrase, phrase, false]),
    ];
    for (const [find, text, isExact] of attempts) {
      for (let i = 0; i < ordered.length; i += 1) {
        const match = find(indexes[i], text);
        if (match) return { page: ordered[i].number, ...match, isExact };
      }
    }
    return null;
  }

  /**
   * Jump to a page and highlight a place returned by locate().
   * @returns {Promise<boolean>} true when something was highlighted
   */
  async function goTo(number, match) {
    const id = run;
    const isShown = await ready;
    if (id !== run) return false;
    if (!isShown) {
      if (fallbackUrl) showFallbackPage(number);
      return false;
    }
    closeSearch();
    highlights = match ? [match] : [];
    activeHighlight = match ? 0 : -1;
    if (match) await showActiveHighlight();
    else {
      repaintAll();
      scrollToPage(number);
    }
    // On narrow screens the panes are stacked: bring the PDF into view.
    if (window.matchMedia('(max-width: 767px)').matches) viewer.scrollIntoView({ block: 'start' });
    return Boolean(match);
  }

  /**
   * The text of the open PDF, page by page. Pages are read once and kept.
   * @returns {Promise<{text: string, pages: number} | null>} null without a PDF or without readable text
   */
  async function getText() {
    const id = run;
    if (!(await ready) || id !== run) return null;
    const contents = await Promise.all(pages.map(getContent));
    if (id !== run) return null;
    const texts = contents.map((content) =>
      content.items.map((item) => item.str + (item.hasEOL ? '\n' : '')).join('').trim());
    if (!texts.some(Boolean)) return null;
    return { text: texts.map((text, i) => '[Page ' + (i + 1) + ']\n' + text).join('\n\n'), pages: texts.length };
  }

  /* ---------- Page navigation ---------- */

  function scrollToPage(number) {
    const entry = pages[Math.min(Math.max(number, 1), pages.length) - 1];
    if (!entry) return;
    scroller.scrollTop = entry.el.offsetTop - 8;
    setCurrentPage(entry.number);
  }

  function setCurrentPage(number) {
    currentPage = number;
    if (document.activeElement !== pageInput) pageInput.value = String(number);
    $('page-prev').disabled = number <= 1;
    $('page-next').disabled = number >= pages.length;
  }

  function updateCurrentPage() {
    if (!pages.length) return;
    const line = scroller.scrollTop + scroller.clientHeight / 3;
    const isAtEnd = scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 2;
    const passed = pages.filter((entry) => entry.el.offsetTop <= line);
    const last = isAtEnd && scroller.scrollTop > 0 ? pages[pages.length - 1] : passed[passed.length - 1];
    setCurrentPage((last || pages[0]).number);
  }

  $('page-prev').addEventListener('click', () => scrollToPage(currentPage - 1));
  $('page-next').addEventListener('click', () => scrollToPage(currentPage + 1));
  pageForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const number = Number.parseInt(pageInput.value, 10);
    if (!Number.isInteger(number) || number < 1 || (pages.length && number > pages.length)) {
      notify(pages.length ? 'Enter a page from 1 to ' + pages.length + '.' : 'Enter a page number.');
      pageInput.select();
      return;
    }
    if (pages.length) scrollToPage(number);
    else if (fallbackUrl) showFallbackPage(number);
  });
  pageForm.addEventListener('focusout', (event) => {
    // Moving on to the Go button must keep the typed number.
    if (pages.length && !pageForm.contains(event.relatedTarget)) pageInput.value = String(currentPage);
  });
  scroller.addEventListener('scroll', updateCurrentPage, { passive: true });

  /* ---------- Zoom ---------- */

  function zoomBy(step) {
    isFit = false;
    setZoom(Math.round((zoom + step) * 10) / 10);
  }
  $('zoom-out').addEventListener('click', () => zoomBy(-ZOOM_STEP));
  $('zoom-in').addEventListener('click', () => zoomBy(ZOOM_STEP));
  $('zoom-level').addEventListener('click', () => {
    isFit = true;
    setZoom(fitZoom());
  });

  let resizeTimer = 0;
  new ResizeObserver(() => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (pages.length && isFit && scroller.clientWidth && Math.abs(fitZoom() - zoom) > 0.01) setZoom(fitZoom());
    }, 150);
  }).observe(scroller);

  /* ---------- Text search ---------- */

  function openSearch() {
    searchBar.hidden = false;
    searchToggle.setAttribute('aria-expanded', 'true');
    searchInput.focus();
  }

  function closeSearch() {
    if (searchBar.hidden) return;
    searchRun += 1;
    searchBar.hidden = true;
    searchToggle.setAttribute('aria-expanded', 'false');
    searchInput.value = '';
    searchCount.textContent = '';
    highlights = [];
    activeHighlight = -1;
    repaintAll();
  }

  async function runSearch() {
    const id = ++searchRun;
    const query = searchInput.value;
    const indexes = await Promise.all(pages.map(getIndex));
    if (id !== searchRun) return;
    highlights = indexes.flatMap((index, i) =>
      window.TextMatch.findAll(index, query).map((match) => ({ page: i + 1, ...match }))
    );
    const next = highlights.findIndex((highlight) => highlight.page >= currentPage);
    activeHighlight = highlights.length ? Math.max(next, 0) : -1;
    await showSearchResult(query.trim() !== '');
  }

  async function showSearchResult(hasQuery) {
    if (highlights.length) {
      searchCount.textContent = activeHighlight + 1 + ' of ' + highlights.length;
      await showActiveHighlight();
    } else {
      searchCount.textContent = hasQuery ? 'No results' : '';
      repaintAll();
    }
  }

  function stepSearch(step) {
    if (!highlights.length) return;
    activeHighlight = (activeHighlight + step + highlights.length) % highlights.length;
    showSearchResult(true);
  }

  searchToggle.addEventListener('click', () => {
    if (searchBar.hidden) openSearch();
    else closeSearch();
  });
  searchInput.addEventListener('input', runSearch);
  searchBar.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      closeSearch();
      searchToggle.focus();
    } else if (event.key === 'Enter' && event.target === searchInput) {
      event.preventDefault();
      stepSearch(event.shiftKey ? -1 : 1);
    }
  });
  $('pdf-search-prev').addEventListener('click', () => stepSearch(-1));
  $('pdf-search-next').addEventListener('click', () => stepSearch(1));
  $('pdf-search-close').addEventListener('click', () => {
    closeSearch();
    searchToggle.focus();
  });

  /* ---------- Wiring ---------- */

  document.addEventListener('contract:opened', (event) => { ready = open(event.detail.file); });
  document.addEventListener('contract:closed', () => {
    reset();
    ready = Promise.resolve(false);
  });

  window.PdfViewer = Object.freeze({ locate, goTo, notify, getText });
})();
