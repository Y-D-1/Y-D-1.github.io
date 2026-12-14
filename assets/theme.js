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
    const reading = location.pathname.startsWith("/notes/") &&
      !["/notes/", "/notes/index.html"].includes(location.pathname);
    // Start the budget at pagereveal, after the navigation response has arrived.
    // A slow image or a font used far down the chapter must not freeze the old page.
    const timeout = setTimeout(reveal, reading ? 120 : 2000);
    const cleanup = () => {
      clearTimeout(timeout);
      root.classList.remove("waiting-for-content");
    };
    viewTransition.finished.then(cleanup, cleanup);
    Promise.all([initialized, viewTransition.ready]).then(async () => {
      if (reading) {
        // The full layout pass still runs for anchors, wide formulas and previews.
        // Only wait here for the three faces preloaded for the first screen.
        if (document.querySelector('link[rel="preload"][href*="/katex/"]')) {
          await Promise.allSettled(["16px KaTeX_Main", "italic 16px KaTeX_Math", "16px KaTeX_AMS"]
            .map(face => document.fonts.load(face)));
        }
        return;
      }
      // Account for the final text metrics before positioning a link into the course list.
      await new Promise(requestAnimationFrame);
      await document.fonts.ready;
      if (location.hash && performance.getEntriesByType("navigation")[0]?.type === "navigate") {
        document.querySelector(":target")?.scrollIntoView({behavior: "instant"});
      }
    }).then(reveal, reveal);
  }, {once: true});
})();
