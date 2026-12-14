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
