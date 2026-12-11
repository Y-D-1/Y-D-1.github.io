(() => {
  "use strict";

  function fitInlineMath(container) {
    const column = container.querySelector(".note-reading") || container;
    const pageWidth = column.getBoundingClientRect().width;
    if (!pageWidth) return;
    const updates = [];
    for (const span of container.querySelectorAll("span.math.inline")) {
      const formula = span.querySelector("math");
      const parent = span.closest("p, li, dd, td, th") || column;
      if (!formula || !parent.clientWidth) continue;
      const width = Math.min(pageWidth, parent.clientWidth);
      const standalone = formula.getBoundingClientRect().width > width + 1;
      if (standalone !== span.classList.contains("wide-formula")) updates.push([span, standalone]);
    }
    for (const [span, standalone] of updates) span.classList.toggle("wide-formula", standalone);
  }

  const container = document.querySelector("#conceptPanel, article.note-reading");
  if (!container) return;
  let pending = 0;
  function schedule() {
    if (pending) return;
    pending = requestAnimationFrame(() => {
      pending = 0;
      fitInlineMath(container);
    });
  }
  window.addEventListener("resize", schedule, {passive: true});
  if (container.id === "conceptPanel") new MutationObserver(schedule).observe(container, {childList:true,subtree:true});
  if (document.fonts) document.fonts.ready.then(schedule);
  schedule();
})();
