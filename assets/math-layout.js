(() => {
  "use strict";
  const overview = document.getElementById("overviewArticle");
  const containers = overview ? [overview, document.getElementById("conceptPanel")].filter(Boolean)
    : Array.from(document.querySelectorAll("article.note-reading"));
  if (!containers.length) return;
  let library;
  let queue = Promise.resolve();
  let frame = 0;

  function schedule() {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      const updates = [];
      for (const span of containers.flatMap(node => Array.from(node.querySelectorAll("span.math.inline")))) {
        const formula = span.querySelector(":scope > mjx-container, :scope > math");
        const parent = span.closest("p, li, dd, td, th, .note-reading");
        if (!formula || !parent?.clientWidth) continue;
        const wide = formula.getBoundingClientRect().width > parent.clientWidth + 1;
        if (span.classList.contains("wide-formula") !== wide) updates.push([span, wide]);
      }
      for (const [span, wide] of updates) span.classList.toggle("wide-formula", wide);
    });
  }

  function load() {
    if (!library) {
      library = new Promise((resolve, reject) => {
        window.MathJax = {
          startup: {typeset: false},
          options: {enableMenu: false},
          chtml: {fontURL: "/assets/mathjax/woff-v2", matchFontHeight: false}
        };
        const script = document.createElement("script");
        script.src = "/assets/mathjax/mml-chtml.js";
        script.addEventListener("load", () => window.MathJax.startup.promise.then(resolve, reject));
        script.addEventListener("error", reject);
        document.head.append(script);
      });
    }
    return library;
  }

  function typeset(container) {
    if (!container.querySelector(".math > math")) return;
    queue = queue.then(async () => {
      await load();
      if (!container.isConnected || !container.querySelector(".math > math")) return;
      await window.MathJax.typesetPromise([container]);
      schedule();
      await document.fonts.ready;
      schedule();
      container.dispatchEvent(new Event("notes:typeset"));
    }).catch(schedule);
  }

  window.addEventListener("resize", schedule, {passive: true});
  for (const container of containers) {
    container.addEventListener("notes:clear", () => window.MathJax?.typesetClear?.([container]));
    container.addEventListener("notes:math", () => typeset(container));
    typeset(container);
  }
  schedule();
})();
