(() => {
  "use strict";
  const article = document.querySelector("article.note-reading");
  if (!article) return;
  const nearby = new Set();
  let library;
  const dirty = new Set();
  const inlineFormulas = new WeakMap();
  let frame = 0;

  const units = article.matches(".course-book") ? ".course-chapter > *"
    : article.id === "atlasArticle" ? ".atlas-unit, .atlas-intro" : "";
  if (units) maintainFragment();

  const answers = article.querySelectorAll("details.exercise-answer");
  if (answers.length) {
    let closedBeforePrint = [];
    window.addEventListener("beforeprint", () => {
      closedBeforePrint = Array.from(answers).filter(answer => !answer.open);
      for (const answer of closedBeforePrint) answer.open = true;
    });
    window.addEventListener("afterprint", () => {
      for (const answer of closedBeforePrint) answer.open = false;
    });
  }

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
      const answer = pinnedTarget?.closest("details.exercise-answer");
      if (answer) answer.open = true;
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

  function measureSoon(container) {
    dirty.add(container);
    if (!frame) frame = requestAnimationFrame(measure);
  }

  function measure() {
    frame = 0;
    const updates = [];
    const widths = new Map();
    for (const block of dirty) {
      if (!nearby.has(block)) continue;
      let formulas = inlineFormulas.get(block);
      if (!formulas) {
        formulas = Array.from(block.querySelectorAll("span.math.inline"), span => ({
          span,
          parent: span.closest("p, li, dd, td, th, .note-reading")
        }));
        inlineFormulas.set(block, formulas);
      }
      for (const {span, parent} of formulas) {
        // MathJax replaces the math child. The surrounding inline span is stable.
        const formula = span.firstElementChild;
        if (!parent || !formula?.matches("math, mjx-container")) continue;
        if (!widths.has(parent)) widths.set(parent, parent.clientWidth);
        const available = widths.get(parent);
        if (!available) continue;
        const wide = formula.getBoundingClientRect().width > available + 1;
        if (span.classList.contains("wide-formula") !== wide) updates.push([span, wide]);
      }
    }
    dirty.clear();
    for (const [span, wide] of updates) span.classList.toggle("wide-formula", wide);
  }

  function remeasureNearby() {
    for (const block of nearby) measureSoon(block);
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

  const pending = new Set();
  const rendered = new WeakSet();
  let running = false;

  // The first observer delivery can come after window.load, especially at a deep link.
  let ready;
  let settling = false;
  window.notesReady = new Promise(resolve => { ready = resolve; });

  async function settleFirstView() {
    if (!ready || settling || running || pending.size) return;
    settling = true;
    await new Promise(requestAnimationFrame);
    const pictures = Array.from(article.querySelectorAll("img")).filter(image => {
      const rect = image.getBoundingClientRect();
      return image.getClientRects().length && rect.top < innerHeight && rect.bottom >= 0;
    });
    await Promise.allSettled([document.fonts.ready, ...pictures.map(image => image.decode())]);
    await new Promise(requestAnimationFrame);
    settling = false;
    if (running || pending.size) return;
    ready();
    ready = null;
  }

  async function renderPending() {
    if (running || !pending.size) return;
    running = true;
    let batch = [];
    try {
      await load();
      // Select after startup so a fragment jump or a scroll can cancel old work.
      batch = Array.from(pending).slice(0, 8);
      for (const block of batch) pending.delete(block);
      if (!batch.length) return;
      await window.MathJax.typesetPromise(batch);
      for (const block of batch) rendered.add(block);
      await document.fonts.ready;
      for (const block of batch) {
        if (nearby.has(block)) measureSoon(block);
        block.dispatchEvent(new Event("notes:typeset"));
      }
    } catch {
      // The native MathML remains readable if the optional renderer fails to load.
      if (!batch.length) pending.clear();
      for (const block of batch) if (nearby.has(block)) measureSoon(block);
    } finally {
      running = false;
      if (pending.size) requestAnimationFrame(renderPending);
      else settleFirstView();
    }
  }

  function enter(block) {
    nearby.add(block);
    measureSoon(block);
    if (!rendered.has(block) && block.querySelector(".math > math")) pending.add(block);
  }

  window.addEventListener("resize", remeasureNearby, {passive: true});
  document.fonts?.addEventListener("loadingdone", remeasureNearby);
  if (units && "IntersectionObserver" in window) {
    let watching = false;
    const observer = new IntersectionObserver(entries => {
      for (const {target, isIntersecting} of entries) {
        if (isIntersecting) {
          enter(target);
        } else {
          nearby.delete(target);
          pending.delete(target);
          dirty.delete(target);
        }
      }
      renderPending();
      settleFirstView();
    }, {rootMargin: "600px 0px"});
    // Observe answer bodies and diagram explanations separately. Their controls stay
    // visible while the math inside is folded, including in the combined atlas.
    function watch(block) {
      if (block.matches(".exercise-answer")) {
        watch(block.querySelector(".answer-body"));
      } else if (block.matches(".interactive-convergence")) {
        for (const panel of block.querySelectorAll(".relation-panel")) watch(panel);
      } else if (block.matches(".atlas-unit") && block.querySelector(".exercise-answer, .interactive-convergence")) {
        for (const child of block.children) watch(child);
      } else if (block.querySelector(".math")) {
        watching = true;
        observer.observe(block);
      }
    }
    for (const block of article.querySelectorAll(units)) watch(block);
    if (!watching) settleFirstView();
  } else {
    enter(article);
    renderPending();
    settleFirstView();
  }
})();
