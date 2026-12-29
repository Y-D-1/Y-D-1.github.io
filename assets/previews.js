(() => {
  "use strict";
  const article = document.querySelector("article.note-reading");
  if (!article || !window.HTMLDialogElement?.prototype.showModal) return;
  const script = document.currentScript;
  let source, here;

  // The build includes just the excerpts linked from this chapter. Reuse an
  // in-flight idle request when a reader opens a reference on a slow connection.
  let loading;
  function load(priority) {
    const request = loading ??= fetch(source, {mode: "same-origin", priority})
      .then(response => {
        if (!response.ok) throw new Error("Unavailable chapter excerpts");
        return response.json();
      }).catch(error => {
        if (loading === request) loading = null;
        throw error;
      });
    return loading;
  }
  function bindChapter() {
    version++;
    if (panel?.open) panel.close();
    opener = null;
    loading = null;
    source = script.dataset.previews;
    if (!source) return;
    here = location.pathname.replace(/index\.html$/, "");
    for (const link of article.querySelectorAll('a[href^="/notes/"][href*="#"]')) {
      if (!link.hash || link.pathname === here ||
          link.closest("nav, .workbook-link, .permalink, .footnote-back")) continue;
      link.setAttribute("aria-haspopup", "dialog");
    }
    if (navigator.connection?.saveData) return;
    const chapter = source;
    Promise.resolve(window.notesReady).then(() => {
      const warm = () => { if (chapter === source) load("low").catch(() => {}); };
      if (window.requestIdleCallback) requestIdleCallback(warm, {timeout: 1800});
      else setTimeout(warm, 400);
    });
  }

  let panel, body, heading, original, opener;
  let version = 0;
  article.addEventListener("reader:change", bindChapter);
  bindChapter();
  function fitMath() {
    if (!panel.open) return;
    const readings = [];
    for (const formula of body.querySelectorAll(".math.inline > .katex")) {
      const parent = formula.closest("p, li, dd, td, th, .note-reading");
      readings.push([formula.parentElement, formula.getBoundingClientRect().width > parent.clientWidth + 1]);
    }
    for (const [span, wide] of readings) span.classList.toggle("wide-formula", wide);
  }

  function createPanel() {
    panel = document.createElement("dialog");
    panel.className = "reference-preview";
    panel.setAttribute("aria-labelledby", "reference-title");
    panel.innerHTML = '<header><h2 id="reference-title"></h2><a>打开原文</a>' +
      '<button type="button" aria-label="关闭预览" autofocus>×</button></header>' +
      '<div class="note-reading" tabindex="0" aria-live="polite"></div>';
    body = panel.querySelector(".note-reading");
    heading = panel.querySelector("h2");
    original = panel.querySelector("a");
    document.body.append(panel);
    panel.querySelector("button").addEventListener("click", () => panel.close());
    panel.addEventListener("click", event => {
      if (event.target !== panel) return;
      const rect = panel.getBoundingClientRect();
      if (event.clientX < rect.left || event.clientX > rect.right ||
          event.clientY < rect.top || event.clientY > rect.bottom) panel.close();
    });
    panel.addEventListener("close", () => {
      if (panel.open) return;
      version++;
      const cursor = panel.querySelector(".site-cursor");
      if (cursor) document.body.prepend(cursor);
      body.replaceChildren();
      opener?.focus({preventScroll: true});
      opener = null;
    });
    window.addEventListener("pagehide", () => { if (panel.open) panel.close(); });
    if (window.ResizeObserver) new ResizeObserver(fitMath).observe(body);
    else window.addEventListener("resize", fitMath, {passive: true});
    document.fonts.addEventListener("loadingdone", fitMath);
  }

  async function display(link) {
    const current = ++version;
    const href = link.getAttribute("href");
    const comparison = link.dataset.comparison;
    heading.textContent = comparison ? "对照定义" : "引用";
    // Each definition in a comparison already links to its own source.
    original.hidden = Boolean(comparison);
    original.href = href;
    body.textContent = "正在加载…";
    body.setAttribute("aria-busy", "true");
    body.scrollTop = 0;
    try {
      const excerpts = await load("high");
      if (current !== version || !panel.open) return;
      // Only static, same-origin HTML generated from the typeset notes.
      const [title, markup] = excerpts[comparison ? "compare:" + comparison : href];
      heading.innerHTML = title;
      body.innerHTML = markup;
      const id = link.closest("[data-kind]")?.id;
      for (const course of body.querySelectorAll(".comparison-source a")) {
        if (course.pathname === here && decodeURIComponent(course.hash.slice(1)) === id) {
          course.setAttribute("aria-current", "location");
          course.after(" · 当前");
        }
      }
      body.scrollTop = 0;
      requestAnimationFrame(fitMath);
    } catch {
      if (current !== version || !panel.open) return;
      loading = null;
      body.textContent = "暂时无法载入预览　";
      const retry = document.createElement("button");
      retry.type = "button";
      retry.textContent = "重试";
      retry.addEventListener("click", () => {
        panel.querySelector("button").focus({preventScroll: true});
        display(link);
      });
      body.append(retry);
    } finally {
      if (current === version) body.removeAttribute("aria-busy");
    }
  }

  article.addEventListener("click", event => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey ||
        event.shiftKey || event.altKey) return;
    const link = event.target.closest('a[aria-haspopup="dialog"]');
    if (!link || link.hasAttribute("download") || (link.target && link.target !== "_self")) return;
    event.preventDefault();
    if (!panel) createPanel();
    opener = link;
    const cursor = document.querySelector(".site-cursor");
    if (cursor) panel.append(cursor);
    panel.showModal();
    display(link);
  });
})();
