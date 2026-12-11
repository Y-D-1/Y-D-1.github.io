(() => {
  "use strict";
  const article = document.querySelector("article.note-reading");
  if (!article) return;
  const nearby = new Set();
  let library;
  let queue = Promise.resolve();
  let frame = 0;

  const units = article.matches(".course-book") ? ".course-chapter > *"
    : article.id === "atlasArticle" ? ".atlas-unit, .atlas-intro" : "";
  if (units) maintainFragment();

  function maintainFragment() {
    // Typesetting nearby formulas can move the native fragment after the browser has scrolled to it.
    let pinnedTarget;
    let anchorFrame;
    function alignAnchor() {
      if (!pinnedTarget || anchorFrame) return;
      anchorFrame = requestAnimationFrame(() => {
        anchorFrame = 0;
        pinnedTarget?.scrollIntoView({block: "start", behavior: "instant"});
      });
    }

    function trackAnchor() {
      let id = location.hash.slice(1);
      try { id = decodeURIComponent(id); } catch { /* Keep the literal fragment. */ }
      const target = document.getElementById(id);
      pinnedTarget = target && article.contains(target) ? target : null;
      alignAnchor();
    }

    for (const event of ["wheel", "touchstart", "pointerdown", "keydown"]) {
      window.addEventListener(event, () => { pinnedTarget = null; }, {passive: true, capture: true});
    }
    article.addEventListener("load", alignAnchor, true);
    window.addEventListener("load", alignAnchor);
    window.addEventListener("hashchange", trackAnchor);
    document.addEventListener("notes:typeset", alignAnchor, true);
    if (performance.getEntriesByType("navigation")[0]?.type !== "back_forward") trackAnchor();
  }

  function schedule() {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      const updates = [];
      for (const container of nearby) {
        for (const span of container.querySelectorAll("span.math.inline")) {
          const formula = span.querySelector(":scope > mjx-container, :scope > math");
          const parent = span.closest("p, li, dd, td, th, .note-reading");
          if (!formula || !parent?.clientWidth) continue;
          const wide = formula.getBoundingClientRect().width > parent.clientWidth + 1;
          if (span.classList.contains("wide-formula") !== wide) updates.push([span, wide]);
        }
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

  const scheduled = new WeakSet();
  function typeset(container) {
    if (scheduled.has(container) || !container.querySelector(".math > math")) return;
    scheduled.add(container);
    queue = queue.then(async () => {
      await load();
      if (!nearby.has(container)) return;
      await window.MathJax.typesetPromise([container]);
      schedule();
      await document.fonts.ready;
      schedule();
      container.dispatchEvent(new Event("notes:typeset"));
    }).catch(schedule).finally(() => scheduled.delete(container));
  }

  window.addEventListener("resize", schedule, {passive: true});
  if (units && "IntersectionObserver" in window) {
    const observer = new IntersectionObserver(entries => {
      for (const {target, isIntersecting} of entries) {
        if (isIntersecting) {
          nearby.add(target);
          typeset(target);
        } else {
          nearby.delete(target);
        }
      }
      schedule();
    }, {rootMargin: "600px 0px"});
    for (const block of article.querySelectorAll(units)) {
      if (block.querySelector(".math")) observer.observe(block);
    }
  } else {
    nearby.add(article);
    typeset(article);
    schedule();
  }
})();
