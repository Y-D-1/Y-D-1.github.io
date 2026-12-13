(() => {
  "use strict";
  const article = document.querySelector("article.note-reading");
  if (!article) return;
  const directory = document.getElementById("reader-directory");
  if (directory) {
    const mobile = matchMedia("(max-width: 780px), (max-width: 960px) and (pointer: coarse)");
    // Native details starts closed, so small screens never paint the full table of contents.
    const fit = () => { directory.open = !mobile.matches; };
    fit();
    mobile.addEventListener("change", fit);
    window.addEventListener("pageshow", event => { if (event.persisted && mobile.matches) fit(); });
    directory.addEventListener("click", event => {
      if (mobile.matches && event.target.closest("a[href]") && !event.ctrlKey && !event.metaKey &&
          !event.shiftKey && !event.altKey && !event.defaultPrevented) directory.open = false;
    });
  }
  const nearby = new Set();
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
    // Images and final font metrics can move a deep link after the initial scroll.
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
    // As an offscreen section enters layout its estimated height becomes exact.
    // Keep the chosen heading in place until the reader starts scrolling.
    if (window.ResizeObserver) new ResizeObserver(alignAnchor).observe(article);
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
        const formula = span.firstElementChild;
        if (!parent || !formula?.matches(".katex")) continue;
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

  // KaTeX is already in the document. Only unusually wide inline formulas need a scroll area.
  if (units && "IntersectionObserver" in window) {
    const observer = new IntersectionObserver(entries => {
      for (const {target, isIntersecting} of entries) {
        if (isIntersecting) {
          nearby.add(target);
          measureSoon(target);
        } else {
          nearby.delete(target);
          dirty.delete(target);
        }
      }
    }, {rootMargin: "600px 0px"});
    for (const block of article.querySelectorAll(units)) {
      if (block.querySelector(".math.inline")) observer.observe(block);
    }
  } else {
    nearby.add(article);
    measureSoon(article);
  }
  window.addEventListener("resize", remeasureNearby, {passive: true});
  article.addEventListener("toggle", remeasureNearby, true);
  article.addEventListener("click", event => {
    if (event.target.closest(".relation-arrow")) remeasureNearby();
  });
  document.fonts.addEventListener("loadingdone", remeasureNearby);

  // Measuring every image directly forces layout of distant, otherwise skipped sections.
  function visibleImages() {
    const images = article.querySelectorAll("img");
    if (!images.length) return [];
    if (!window.IntersectionObserver) return Array.from(images).filter(image => {
      const rect = image.getBoundingClientRect();
      return rect.width && rect.top < innerHeight && rect.bottom >= 0;
    });
    return new Promise(resolve => {
      const observer = new IntersectionObserver(entries => {
        observer.disconnect();
        resolve(entries.filter(entry => entry.isIntersecting).map(entry => entry.target));
      });
      images.forEach(image => observer.observe(image));
    });
  }

  window.notesReady = (async () => {
    const pictures = visibleImages();
    await new Promise(requestAnimationFrame);
    await Promise.allSettled([document.fonts.ready, ...(await pictures).map(image => image.decode())]);
    await new Promise(requestAnimationFrame);
    measure();
    article.dispatchEvent(new Event("notes:typeset"));
    await new Promise(requestAnimationFrame);
  })();
})();
