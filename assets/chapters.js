// Find within the current article, independently of the library and atlas indexes.
(() => {
  "use strict";
  const directory = document.getElementById("reader-directory");
  const article = document.querySelector(".reader-content > article.note-reading");
  if (!directory || !article) return;

  const form = document.createElement("form");
  form.className = "chapter-search";
  form.setAttribute("role", "search");
  form.setAttribute("aria-label", "本章内容");
  form.innerHTML = [
    '<div class="chapter-search-row">',
    '  <input id="chapterSearch" type="search" aria-label="搜索本章" placeholder="搜索本章" aria-controls="chapterResults" autocomplete="off" spellcheck="false" enterkeyhint="search">',
    '  <button type="button" hidden>清除</button>',
    '</div>',
    '<div class="chapter-search-panel" hidden>',
    '  <div class="chapter-search-tools">',
    '    <span role="status"></span>',
    '    <button type="button" aria-label="上一处" title="上一处 (Shift + Enter)"></button>',
    '    <button type="button" aria-label="下一处" title="下一处 (Enter)"></button>',
    '  </div>',
    '  <div class="chapter-results" id="chapterResults"></div>',
    '</div>'
  ].join("");
  directory.before(form);
  const input = form.querySelector("input");
  const [clear, previous, next] = form.querySelectorAll("button");
  const panel = form.querySelector(".chapter-search-panel");
  const count = panel.querySelector("[role=status]");
  const list = form.querySelector(".chapter-results");
  let rows, timer, fallback;
  let matches = [];
  let first = 0;
  let current = -1;
  let query = "";

  function fold(text) {
    return text.normalize("NFKD").toLowerCase().replace(/[\s\p{M}\u200b-\u200d\u2060-\u2064]/gu, "")
      .replace(/[‐‑–—−]/g, "-");
  }

  // Walk only on first use. Read each formula once and never split KaTeX nodes.
  // Keep inline links and emphasis together, but don't match across paragraphs.
  function indexArticle() {
    const rows = [];
    let row;
    function read(node) {
      let text;
      if (node.nodeType === Node.TEXT_NODE) {
        text = node.data;
      } else if (node.nodeType === Node.ELEMENT_NODE) {
        if (node.matches("nav, summary, button, script, style, svg, [hidden], .permalink, .concept-backlink, .atlas-source")) return;
        if (!node.matches(".katex")) {
          const block = node.matches("section, div, h2, h3, h4, h5, p, li, dt, dd, td, th, figcaption, br");
          if (block) row = null;
          node.childNodes.forEach(read);
          if (block) row = null;
          return;
        }
        text = (node.querySelector("math") || node).textContent;
      }
      if (!text || (!row && !text.trim())) return;
      if (!row) {
        row = {text: "", parts: []};
        rows.push(row);
      }
      const start = row.text.length;
      row.text += text;
      row.parts.push({node, start, end: row.text.length});
    }
    read(article);
    for (const row of rows) row.key = fold(row.text);
    return rows;
  }

  // Map normalized offsets back to the original UTF-16 positions only for the
  // snippets actually displayed. Whitespace, accents and math alphabets vary.
  function bounds({row, at}) {
    if (!row.offsets) {
      row.offsets = [];
      let i = 0;
      for (const char of row.text) {
        for (let n = fold(char).length; n; n--) row.offsets.push(i);
        i += char.length;
      }
    }
    const from = row.offsets[at];
    const last = row.offsets[at + query.length - 1];
    const to = last + (row.text.codePointAt(last) > 0xffff ? 2 : 1);
    return {from, to};
  }

  // Load short batches in either direction. Shift+Enter can go straight to
  // the last occurrence of a common symbol without rendering thousands of rows.
  function renderMore(before = false) {
    const start = before ? Math.max(0, first - 24) : first + list.childElementCount;
    const end = before ? first : Math.min(start + 24, matches.length);
    const batch = document.createDocumentFragment();
    for (let i = start; i < end; i++) {
      const hit = matches[i];
      const {from, to} = bounds(hit);
      const text = hit.row.text;
      const button = document.createElement("button");
      button.type = "button";
      const mark = document.createElement("mark");
      mark.textContent = text.slice(from, to);
      const answer = hit.row.parts[0].node.parentElement.closest("details.exercise-answer:not([open])");
      if (answer) {
        // Do not give away a hidden solution in its search preview.
        const exercise = document.getElementById(answer.dataset.for);
        const label = exercise?.querySelector(".theorem-title strong")?.firstChild?.textContent.split(/[（(]/)[0];
        button.append((label || "习题") + " · 解答 · ", mark);
      } else {
        // Keep short headings and theorem numbers intact in the preview.
        const left = from > 23 ? "…" + Array.from(text.slice(0, from)).slice(-12).join("") : text.slice(0, from);
        const right = text.length - to > 24 ? Array.from(text.slice(to)).slice(0, 16).join("") + "…" : text.slice(to);
        button.append(left, mark, right);
      }
      button.addEventListener("click", () => jump(i));
      batch.append(button);
    }
    if (before) {
      const anchor = list.firstElementChild;
      const top = anchor.getBoundingClientRect().top;
      list.prepend(batch);
      first = start;
      list.scrollTop += anchor.getBoundingClientRect().top - top;
    } else {
      list.append(batch);
    }
  }

  function unmark() {
    CSS.highlights?.delete("chapter-match");
    fallback?.removeAttribute("data-search-match");
    fallback = null;
  }

  function search() {
    clearTimeout(timer);
    clear.hidden = !input.value;
    const term = fold(input.value);
    if (term === query) return;
    query = term;
    unmark();
    current = -1;
    first = 0;
    matches = [];
    list.replaceChildren();
    directory.toggleAttribute("inert", Boolean(term));
    panel.hidden = !term;
    if (!term) return;
    rows ??= indexArticle();
    for (const row of rows) {
      for (let at = row.key.indexOf(term); at !== -1; at = row.key.indexOf(term, at + term.length)) {
        matches.push({row, at});
      }
    }
    count.textContent = matches.length ? "共 " + matches.length + " 处" : "本章未找到";
    previous.hidden = next.hidden = matches.length < 2;
    renderMore();
  }

  // KaTeX lays out some fractions and scripts in a different order from MathML.
  // Narrow to individual glyphs only when their normalized reading order agrees.
  function narrowFormula(range, formula, source, at) {
    const visible = formula.querySelector(".katex-html");
    if (!visible) return;
    const text = visible.textContent;
    if (fold(text) !== fold(source)) return;
    const {from, to} = bounds({row: {text}, at});
    const walker = document.createTreeWalker(visible, NodeFilter.SHOW_TEXT);
    let offset = 0;
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const end = offset + node.length;
      if (offset <= from && from < end) range.setStart(node, from - offset);
      if (to <= end) {
        range.setEnd(node, to - offset);
        break;
      }
      offset = end;
    }
  }

  function jump(index) {
    const hit = matches[index];
    if (!hit) return;
    const {from, to} = bounds(hit);
    const a = hit.row.parts.find(part => part.end > from);
    const b = hit.row.parts.find(part => part.end >= to);
    const range = document.createRange();
    if (a.node.nodeType === Node.TEXT_NODE) range.setStart(a.node, from - a.start);
    else range.setStartBefore(a.node);
    if (b.node.nodeType === Node.TEXT_NODE) range.setEnd(b.node, to - b.start);
    else range.setEndAfter(b.node);
    if (a === b && a.node.nodeType === Node.ELEMENT_NODE) {
      narrowFormula(range, a.node, hit.row.text.slice(a.start, a.end), hit.at - fold(hit.row.text.slice(0, a.start)).length);
    }
    const parent = a.node.parentElement;
    const answer = parent.closest("details.exercise-answer");
    if (answer) answer.open = true;
    unmark();
    if (CSS.highlights && window.Highlight) {
      CSS.highlights.set("chapter-match", new Highlight(range));
    } else {
      fallback = parent;
      fallback.setAttribute("data-search-match", "");
    }
    list.children[current - first]?.removeAttribute("aria-current");
    current = index;
    count.textContent = (index + 1) + " / " + matches.length;
    if (!list.children[index - first]) {
      first = Math.max(0, index - 12);
      list.replaceChildren();
      renderMore();
    }
    const button = list.children[index - first];
    button.setAttribute("aria-current", "true");
    button.scrollIntoView({block: "nearest", behavior: "instant"});
    article.dispatchEvent(new CustomEvent("reader:find", {detail: range}));
  }

  function move(step) {
    search();
    const n = matches.length;
    if (n) jump(current < 0 && step < 0 ? n - 1 : (current + step + n) % n);
  }
  function reset() {
    input.value = "";
    search();
  }
  function schedule() {
    clearTimeout(timer);
    if (input.value) timer = setTimeout(search, 80);
    else search();
  }
  input.addEventListener("input", event => { if (!event.isComposing) schedule(); });
  input.addEventListener("compositionend", schedule);
  input.addEventListener("keydown", event => {
    if (event.isComposing || event.keyCode === 229) return;
    if (event.key === "Enter") move(event.shiftKey ? -1 : 1);
    else if (event.key === "ArrowDown") move(1);
    else if (event.key === "ArrowUp") move(-1);
    else return;
    event.preventDefault();
  });
  form.addEventListener("keydown", event => {
    if (event.key === "Escape" && input.value && !event.isComposing) {
      event.preventDefault();
      clear.click();
    }
  });
  form.addEventListener("submit", event => { event.preventDefault(); move(1); });
  previous.addEventListener("click", () => move(-1));
  next.addEventListener("click", () => move(1));
  clear.addEventListener("click", () => { reset(); input.focus({preventScroll: true}); });
  list.addEventListener("scroll", () => {
    if (first && list.scrollTop < 80) renderMore(true);
    else if (list.scrollHeight - list.scrollTop - list.clientHeight < 80) renderMore();
  }, {passive: true});
  article.addEventListener("reader:change", () => { reset(); rows = null; });
})();

// Progressive navigation within a single published book. Each URL is still a complete page.
(() => {
  "use strict";
  const directory = document.getElementById("reader-directory");
  const content = document.querySelector(".reader-content");
  const article = content?.querySelector("article.note-reading");
  if (!directory || !article || !/^https?:$/.test(location.protocol)) return;

  const atlas = article.id === "atlasArticle";
  const canonical = document.querySelector('link[rel="canonical"]');
  const companionSelector = '.reader-editions a[href^="/notes/"]';
  const companion = document.querySelector(companionSelector);
  const pathOf = url => url.pathname.replace(/\/index\.html$/, "/");
  const pages = new Set([pathOf(location)]);
  // A bare #section in the original directory belongs to the original chapter.
  // Keep that association even after pushState changes the document's base URL.
  const directoryLinks = [];
  for (const link of directory.querySelectorAll("a[href]")) {
    if (link.origin !== location.origin) continue;
    const path = pathOf(link);
    pages.add(path);
    if (!atlas) directoryLinks.push({link, path, hash: link.hash});
  }
  if (atlas) pages.add("/notes/concepts/");
  if (pages.size < 2) return;

  const pending = new Map();
  const assets = new Map();
  let currentPath = pathOf(location);
  let revision = 0;
  let loading = false;

  // Share in-flight requests with the intent preloader. Keep only a few HTML strings,
  // never the DOM trees (which may contain tens of thousands of math elements).
  function read(path, priority) {
    if (pending.has(path)) return pending.get(path);
    const request = fetch(path, {mode: "same-origin", priority, headers: {Accept: "text/html"}})
      .then(response => {
        if (!response.ok || response.redirected || !response.headers.get("Content-Type")?.includes("text/html")) {
          throw Error("Unavailable chapter");
        }
        return response.text();
      });
    pending.set(path, request);
    request.catch(() => { if (pending.get(path) === request) pending.delete(path); });
    if (pending.size > 3) pending.delete(pending.keys().next().value);
    return request;
  }

  document.addEventListener("reader:warm", event => {
    const path = event.detail;
    if (!pages.has(path)) return;
    event.preventDefault();
    if (path !== currentPath) read(path, "low");
  });

  // Some landing pages have no math, citations or interactive diagrams. Only these
  // known local features may be added on demand. Never execute fetched inline scripts.
  const optional = /^\/assets\/(?:katex\/katex\.min\.css|(?:previews|convergence)\.(?:css|js))(?:\?v=[a-z0-9]+)?$/;
  function feature(tag, path) {
    if (assets.has(path)) return assets.get(path);
    const attr = tag === "script" ? "src" : "href";
    if (document.head.querySelector(tag + '[' + attr + '="' + path + '"]')) return;
    const node = document.createElement(tag);
    if (tag === "link") node.rel = "stylesheet";
    node[attr] = path;
    const loaded = new Promise((resolve, reject) => {
      node.onload = resolve;
      node.onerror = () => {
        node.remove();
        assets.delete(path);
        reject(Error("Missing reader asset"));
      };
    });
    assets.set(path, loaded);
    document.head.append(node);
    return loaded;
  }

  async function prepare(path, visit) {
    const text = await read(path, "high");
    if (visit !== revision) return;
    const doc = new DOMParser().parseFromString(text, "text/html");
    const next = doc.querySelector(".reader-content > article.note-reading");
    if (!next || !doc.title || (atlas ? next.id !== "atlasArticle" :
        !next.dataset.course || next.dataset.course !== article.dataset.course)) {
      throw Error("Unexpected chapter");
    }
    const needs = [];
    for (const node of doc.head.querySelectorAll('link[rel="stylesheet"], script[src]')) {
      const file = node.getAttribute("src") || node.getAttribute("href");
      if (optional.test(file)) needs.push(feature(node.localName, file));
    }
    await Promise.all(needs);
    return {
      next, title: doc.title,
      companionPath: doc.querySelector(companionSelector)?.getAttribute("href"),
      previews: doc.querySelector("script[data-previews]")?.dataset.previews
    };
  }

  // Keep small, per-history-entry reading positions. The element offset compensates
  // for offscreen blocks whose estimated heights change on a return visit.
  const positions = new Map();
  function entry() {
    if (!history.state?.readerKey) {
      history.replaceState({...history.state, readerKey: performance.now()}, "");
    }
    return history.state.readerKey;
  }
  let key = entry();
  function remember() {
    const blocks = article.querySelectorAll(".course-chapter > *, .atlas-unit, .atlas-topic > h3");
    // A paragraph or the space between formulas often has no id. The ordinal of
    // the nearest block is stable while the browser is estimating offscreen heights.
    let low = 0, high = blocks.length;
    const line = Math.min(105, innerHeight / 3);
    while (low < high) {
      const mid = (low + high) >>> 1;
      if (blocks[mid].getBoundingClientRect().top <= line) low = mid + 1;
      else high = mid;
    }
    const anchor = blocks[low - 1];
    positions.set(key, {
      y: scrollY, block: low - 1, top: anchor?.getBoundingClientRect().top,
      answers: Array.from(article.querySelectorAll("details.exercise-answer[open]"), el => el.dataset.for)
    });
    if (positions.size > 60) positions.delete(positions.keys().next().value);
  }

  function finish() {
    if (!loading) return;
    loading = false;
    content.removeAttribute("aria-busy");
    document.documentElement.classList.remove("page-loading");
  }
  function cancel() {
    revision++;
    finish();
  }

  async function change(url, back = false) {
    const visit = ++revision;
    const path = pathOf(url);
    loading = true;
    content.setAttribute("aria-busy", "true");
    document.documentElement.classList.add("page-loading");
    try {
      const page = await prepare(path, visit);
      if (visit !== revision) return;
      pending.delete(path);
      if (!back) {
        remember();
        history.scrollRestoration = "manual";
        history.pushState({readerKey: performance.now()}, "", url);
      }
      key = entry();
      currentPath = path;
      const position = back ? positions.get(key) : null;
      const {next, title, previews} = page;
      document.title = title;
      if (canonical) canonical.href = path;
      if (companion && page.companionPath) companion.href = page.companionPath;
      for (const {link, path: owner, hash} of directoryLinks) {
        const href = owner === path && hash ? hash : owner + hash;
        if (link.getAttribute("href") !== href) link.setAttribute("href", href);
      }
      if (next.dataset.bookmarks) article.dataset.bookmarks = next.dataset.bookmarks;
      else delete article.dataset.bookmarks;
      const preview = document.querySelector('script[src^="/assets/previews.js"]');
      if (preview) {
        if (previews) preview.dataset.previews = previews;
        else delete preview.dataset.previews;
      }
      // Keep the article, directory, header, cursor, drawer and search form alive.
      // Move only the new article contents and its related/previous/next links.
      const footer = Array.from(next.parentElement.children).filter(node => node !== next);
      article.replaceChildren(...next.childNodes);
      for (const old of Array.from(content.children)) if (old !== article) old.remove();
      content.append(...footer);
      if (position?.answers.length) {
        for (const answer of article.querySelectorAll("details.exercise-answer")) {
          if (position.answers.includes(answer.dataset.for)) answer.open = true;
        }
      }
      finish();
      article.dispatchEvent(new CustomEvent("reader:change", {bubbles: true, detail: {position, path}}));
      article.tabIndex = -1;
      article.focus({preventScroll: true});
    } catch {
      if (visit !== revision) return;
      // A direct navigation remains available if a cached edition or asset is incompatible.
      if (back || url.href === location.href) location.replace(url.href);
      else location.assign(url.href);
    } finally {
      if (visit === revision) finish();
    }
  }

  document.addEventListener("click", event => {
    if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey ||
        event.altKey || event.shiftKey) return;
    const link = event.target.closest?.("a[href]");
    if (!link || link.hasAttribute("download") || (link.target && link.target !== "_self")) return;
    const url = new URL(link.href);
    const path = pathOf(url);
    if (url.origin !== location.origin || !pages.has(path) || path === currentPath ||
        url.search || link.hasAttribute("aria-haspopup")) {
      cancel();
      return;
    }
    event.preventDefault();
    change(url);
  });
  window.addEventListener("popstate", () => {
    cancel();
    const path = pathOf(location);
    if (path !== currentPath && pages.has(path)) {
      remember();
      change(new URL(location.href), true);
    } else {
      key = entry();
    }
  });
  window.addEventListener("pagehide", cancel);
})();
