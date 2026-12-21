(() => {
  "use strict";
  const article = document.querySelector("article.note-reading");
  if (!article) return;
  // Give atlas subheadings shareable fragments before restoring an incoming link.
  // Use the first permanent reference in each section, independent of its order.
  function labelSections() {
    if (article.id !== "atlasArticle") return;
    for (const heading of article.querySelectorAll(".atlas-topic > h3")) {
      const topic = heading.parentElement;
      const ref = topic.id || topic.querySelector("[id]")?.id;
      if (ref && !heading.id) heading.id = "heading-" + ref;
    }
  }
  labelSections();
  article.addEventListener("reader:change", labelSections);
  const directory = document.getElementById("reader-directory");
  if (directory) {
    const mobile = matchMedia("(max-width: 780px), (max-width: 960px) and (pointer: coarse)");
    const sidebar = directory.closest(".reader-sidebar");
    const layout = sidebar.parentElement;
    const tools = document.querySelector(".navbar__tools");
    const cursor = document.querySelector(".site-cursor");
    let drawer;
    let trigger;

    function closeDrawer() {
      if (drawer?.open) drawer.close();
      if (cursor && cursor.parentElement === drawer) document.body.prepend(cursor);
      trigger?.setAttribute("aria-expanded", "false");
      if (mobile.matches) directory.open = false;
    }

    function openDrawer() {
      document.querySelector('.nav-toggle[aria-expanded="true"]')?.click();
      directory.open = true;
      // A native modal sits above even the highest z-index on narrow desktops.
      if (cursor) drawer.append(cursor);
      drawer.showModal();
      trigger.setAttribute("aria-expanded", "true");
      // The course reader tracks headings only while its directory is open.
      directory.dispatchEvent(new Event("reader:open"));
      if (directory.inert) return;
      const active = directory.querySelector('a[aria-current="location"]') ||
        directory.querySelector('a[aria-current="page"]');
      if (active) {
        for (let node = active.parentElement; node && node !== directory; node = node.parentElement) {
          if (node.matches("details")) node.open = true;
        }
        const box = directory.getBoundingClientRect();
        const row = active.getBoundingClientRect();
        directory.scrollTop += row.top - box.top - (box.height - row.height) / 2;
      } else directory.scrollTop = 0;
    }

    function createDrawer() {
      drawer = document.createElement("dialog");
      drawer.id = "readerDrawer";
      drawer.className = "reader-drawer";
      const label = directory.querySelector("summary").textContent;
      drawer.setAttribute("aria-label", label);
      const header = document.createElement("header");
      header.textContent = label;
      const close = document.createElement("button");
      close.type = "button";
      close.textContent = "×";
      close.setAttribute("aria-label", "关闭目录");
      close.addEventListener("click", closeDrawer);
      header.append(close);
      drawer.append(header);
      layout.after(drawer);
      trigger = document.createElement("button");
      trigger.type = "button";
      trigger.className = "directory-toggle";
      trigger.textContent = "目录";
      trigger.setAttribute("aria-haspopup", "dialog");
      trigger.setAttribute("aria-expanded", "false");
      trigger.setAttribute("aria-controls", drawer.id);
      trigger.addEventListener("click", openDrawer);
      tools.prepend(trigger);
      drawer.addEventListener("close", () => { if (!drawer.open) closeDrawer(); });
      drawer.addEventListener("click", event => {
        if (event.target === drawer && event.clientX >= drawer.getBoundingClientRect().right) closeDrawer();
      });
      window.addEventListener("pagehide", closeDrawer);
      article.addEventListener("reader:change", closeDrawer);
      article.addEventListener("reader:find", closeDrawer);
    }

    function fit() {
      // Move the existing sidebar so the mobile and desktop links always agree.
      if (mobile.matches && tools && typeof HTMLDialogElement !== "undefined" && HTMLDialogElement.prototype.showModal) {
        if (!drawer) createDrawer();
        closeDrawer();
        drawer.append(sidebar);
      } else {
        closeDrawer();
        if (sidebar.parentElement !== layout) layout.prepend(sidebar);
        directory.open = !mobile.matches;
      }
    }
    fit();
    mobile.addEventListener("change", fit);
    window.addEventListener("pageshow", event => { if (event.persisted && mobile.matches) fit(); });
    directory.addEventListener("click", event => {
      if (mobile.matches && event.target.closest("a[href]") && !event.ctrlKey && !event.metaKey &&
          !event.shiftKey && !event.altKey && !event.defaultPrevented) closeDrawer();
    });
  }
  const nearby = new Set();
  const dirty = new Set();
  const inlineFormulas = new WeakMap();
  let frame = 0;

  const units = article.matches(".course-book") ? ".course-chapter > *"
    : article.id === "atlasArticle" ? ".atlas-unit, .atlas-intro" : "";
  if (units) maintainFragment();

  let closedBeforePrint = [];
  window.addEventListener("beforeprint", () => {
    closedBeforePrint = article.querySelectorAll("details.exercise-answer:not([open])");
    for (const answer of closedBeforePrint) answer.open = true;
  });
  window.addEventListener("afterprint", () => {
    for (const answer of closedBeforePrint) answer.open = false;
    closedBeforePrint = [];
  });

  function maintainFragment() {
    // Images and final font metrics can move a deep link after the initial scroll.
    let pinnedTarget;
    let anchorFrame;
    let offset;
    let marker;
    function align() {
      if (!(pinnedTarget?.startContainer ?? pinnedTarget)?.isConnected) return;
      if (offset != null) {
        const rect = pinnedTarget.getBoundingClientRect();
        const math = pinnedTarget.startContainer?.parentElement?.closest(".math.display, .math.wide-formula");
        if (math && math.scrollWidth > math.clientWidth) {
          const box = math.getBoundingClientRect();
          if (rect.left < box.left || rect.right > box.right) {
            math.scrollLeft += rect.left - box.left - Math.max(0, (box.width - rect.width) / 2);
          }
        }
        const delta = rect.top - offset;
        if (Math.abs(delta) > 1) window.scrollBy({top: delta, behavior: "instant"});
      } else {
        pinnedTarget.scrollIntoView({block: "start", behavior: "instant"});
      }
    }
    function alignAnchor() {
      if (!pinnedTarget || anchorFrame) return;
      anchorFrame = requestAnimationFrame(() => {
        anchorFrame = 0;
        align();
      });
    }

    function trackAnchor(position, changed = false) {
      marker?.removeAttribute("data-reader-target");
      marker = null;
      let id = location.hash.slice(1);
      try { id = decodeURIComponent(id); } catch { /* Keep the literal fragment. */ }
      const target = document.getElementById(id);
      pinnedTarget = target && article.contains(target) ? target : null;
      offset = null;
      if (changed && pinnedTarget) {
        // pushState does not update the browser's :target pseudo-class.
        marker = pinnedTarget;
        marker.setAttribute("data-reader-target", "");
      }
      if (position) {
        pinnedTarget = article.querySelectorAll(".course-chapter > *, .atlas-unit, .atlas-topic > h3")[position.block];
        offset = position.top;
        if (!pinnedTarget) window.scrollTo({top: position.y, behavior: "instant"});
      } else if (changed && !pinnedTarget) {
        window.scrollTo({top: 0, behavior: "instant"});
      }
      const answer = pinnedTarget?.closest("details.exercise-answer");
      if (answer) answer.open = true;
      if (changed) align();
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
    window.addEventListener("hashchange", () => trackAnchor());
    // A search match can sit deep inside a long proof. Pin its exact line as the
    // surrounding formulas settle, without adding an entry to browser history.
    article.addEventListener("reader:find", event => {
      pinnedTarget = event.detail;
      offset = Math.max(85, innerHeight * .32);
      alignAnchor();
    });
    article.addEventListener("reader:change", event => trackAnchor(event.detail.position, true));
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
  let observer;
  if (units && "IntersectionObserver" in window) {
    observer = new IntersectionObserver(entries => {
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

  let generation = 0;
  function layout() {
    const current = ++generation;
    nearby.clear();
    dirty.clear();
    if (observer) {
      observer.takeRecords();
      observer.disconnect();
      for (const block of article.querySelectorAll(units)) {
        if (block.querySelector(".math.inline")) observer.observe(block);
      }
    } else {
      nearby.add(article);
      measureSoon(article);
    }
    window.notesReady = (async () => {
      const pictures = visibleImages();
      await new Promise(requestAnimationFrame);
      await Promise.allSettled([document.fonts.ready, ...(await pictures).map(image => image.decode())]);
      if (current !== generation) return;
      await new Promise(requestAnimationFrame);
      if (current !== generation) return;
      measure();
      article.dispatchEvent(new Event("notes:typeset"));
      await new Promise(requestAnimationFrame);
    })();
  }
  article.addEventListener("reader:change", layout);
  layout();
})();
