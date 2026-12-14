(() => {
  "use strict";
  const book = document.querySelector(".course-book");
  const sidebar = document.querySelector(".reader-sidebar");
  const directory = sidebar?.querySelector("#reader-directory");

  function fragmentId(hash) {
    try {
      return decodeURIComponent(hash.slice(1));
    } catch {
      return "";
    }
  }

  function sameTabLink(event) {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey
        || event.shiftKey || event.altKey) return null;
    const link = event.target.closest("a[href]");
    return link && (!link.target || link.target === "_self") && !link.hasAttribute("download") ? link : null;
  }

  if (book) {
    const indexUrl = new URL("bookmarks.json", location.href);
    let index;
    let navigation = 0;
    const invalidate = () => { navigation++; };

    async function followBookmark() {
      const visit = ++navigation;
      if (book.dataset.bookmarks !== "bookmarks.json") return;
      const original = new URL(location.href);
      const canonical = document.querySelector('link[rel="canonical"]');
      if (canonical && new URL(canonical.href).pathname !== original.pathname.replace(/\/index\.html$/, "/")) return;
      const id = fragmentId(original.hash);
      if (!id || document.getElementById(id)) return;

      index ??= fetch(indexUrl, {mode: "same-origin"})
        .then(response => response.ok ? response.json() : null)
        .catch(() => null);
      const chapters = await index;
      if (!chapters || visit !== navigation || original.href !== location.href
          || document.getElementById(id)) return;

      for (const [file, ids] of Object.entries(chapters)) {
        if (/^(?:chapter-\d+(?:-\d+)?|overview|index)\.html$/.test(file) && Array.isArray(ids) && ids.includes(id)) {
          original.pathname = new URL(file === "index.html" ? "./" : file, indexUrl).pathname;
          location.replace(original.href);
          return;
        }
      }
    }

    if (window.navigation) {
      window.navigation.addEventListener("navigate", event => {
        if (!event.destination.sameDocument || event.destination.url !== location.href) invalidate();
      });
    } else {
      document.addEventListener("click", event => {
        const link = sameTabLink(event);
        if (link && link.href !== location.href) invalidate();
      });
    }
    window.addEventListener("pagehide", invalidate);
    window.addEventListener("pageshow", event => { if (event.persisted) followBookmark(); });
    window.addEventListener("hashchange", followBookmark);
    book.addEventListener("reader:change", followBookmark);
    followBookmark();
  }

  if (!book || !directory) return;
  const mobile = matchMedia("(max-width: 780px), (max-width: 960px) and (pointer: coarse)");

  function destination(url, container) {
    if (!url.hash || url.origin !== location.origin || url.pathname !== location.pathname
        || url.search !== location.search) return null;
    const target = document.getElementById(fragmentId(url.hash));
    return container.contains(target) ? target : null;
  }

  let activeChapter;
  let activeLink;
  let frame = 0;
  function selectChapter() {
    const chapter = book.querySelector(".course-chapter");
    const link = Array.from(directory.querySelectorAll(".reader-chapter-link"))
      .find(link => destination(link, book) === chapter);
    if (!link) return;
    const branch = link.parentElement.querySelector(".reader-branch");
    const sections = Array.from(branch?.querySelectorAll("a") ?? [], item => ({
      link: item, target: destination(item, chapter)
    })).filter(item => item.target);
    if (activeChapter?.branch && activeChapter.branch !== branch) activeChapter.branch.open = false;
    directory.querySelectorAll("[aria-current], .current-chapter").forEach(item => {
      item.removeAttribute("aria-current");
      item.classList.remove("current-chapter");
    });
    activeChapter = {link, branch, sections, target: chapter};
    activeLink = null;
    link.classList.add("current-chapter");
    if (branch) branch.open = true;
    schedule();
  }
  function track() {
    frame = 0;
    if (!directory.open || !activeChapter) return;
    let top = parseFloat(getComputedStyle(activeChapter.target).scrollMarginTop) + 2;
    if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2) {
      // Near the footer several fragment links can share the same final scroll position.
      const fragmentTop = destination(location, book)?.getBoundingClientRect().top;
      if (fragmentTop >= top - 3 && fragmentTop < window.innerHeight) top = fragmentTop + 2;
      else if (window.scrollY > 0) top = window.innerHeight;
    }
    let link = activeChapter.link;
    for (const section of activeChapter.sections) {
      if (section.target.getBoundingClientRect().top > top) break;
      link = section.link;
    }
    if (link === activeLink) return;
    activeLink?.removeAttribute("aria-current");
    activeLink = link;
    link.setAttribute("aria-current", "location");
    if (!mobile.matches && directory.open) {
      const bounds = sidebar.getBoundingClientRect();
      const highlight = link.getBoundingClientRect();
      if (highlight.height && highlight.bottom > bounds.bottom) sidebar.scrollTop += highlight.bottom - bounds.bottom;
      else if (highlight.height && highlight.top < bounds.top) sidebar.scrollTop += highlight.top - bounds.top;
    }
  }
  function schedule() {
    if (directory.open && !frame) frame = requestAnimationFrame(track);
  }

  window.addEventListener("scroll", schedule, {passive: true});
  window.addEventListener("resize", schedule, {passive: true});
  window.addEventListener("hashchange", schedule);
  window.addEventListener("pageshow", schedule);
  directory.addEventListener("toggle", schedule);
  directory.addEventListener("reader:open", track);
  book.addEventListener("notes:typeset", schedule, true);
  book.addEventListener("reader:change", selectChapter);
  selectChapter();
})();
