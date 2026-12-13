(() => {
  let theme = "light";
  try {
    if (localStorage.getItem("site-theme") === "dark") theme = "dark";
  } catch {
    // Storage may be unavailable in a private browser.
  }
  document.documentElement.setAttribute("data-theme", theme);

  // Register in the head, before the browser captures the first frame of a new page.
  const initialized = new Promise(resolve => document.addEventListener("DOMContentLoaded", resolve, {once: true}));
  window.addEventListener("pagereveal", ({viewTransition}) => {
    if (!viewTransition) return;
    const root = document.documentElement;
    root.classList.add("waiting-for-content");
    const reveal = () => viewTransition.skipTransition();
    const timeout = setTimeout(reveal, 2000);
    viewTransition.finished.finally(() => {
      clearTimeout(timeout);
      root.classList.remove("waiting-for-content");
    });
    Promise.all([initialized, viewTransition.ready]).then(async () => {
      if (window.notesReady) return window.notesReady;
      // Account for the final text metrics before positioning a link into the course list.
      await new Promise(requestAnimationFrame);
      await document.fonts.ready;
      if (location.hash && performance.getEntriesByType("navigation")[0]?.type === "navigate") {
        document.querySelector(":target")?.scrollIntoView({behavior: "instant"});
      }
    }).then(reveal, reveal);
  }, {once: true});
})();
