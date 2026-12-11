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

  if (book?.dataset.bookmarks === "bookmarks.json") {
    const indexUrl = new URL(book.dataset.bookmarks, location.href);
    let index;
    let navigation = 0;
    const invalidate = () => { navigation++; };

    async function followBookmark() {
      const visit = ++navigation;
      const original = new URL(location.href);
      const id = fragmentId(original.hash);
      if (!id || document.getElementById(id)) return;

      index ??= fetch(indexUrl, {mode: "same-origin"})
        .then(response => response.ok ? response.json() : null)
        .catch(() => null);
      const chapters = await index;
      if (!chapters || visit !== navigation || original.href !== location.href
          || document.getElementById(id)) return;

      for (const [file, ids] of Object.entries(chapters)) {
        if (/^(?:chapter-\d+(?:-\d+)?|overview)\.html$/.test(file) && Array.isArray(ids) && ids.includes(id)) {
          original.pathname = new URL(file, indexUrl).pathname;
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
    followBookmark();
  }

  if (!book || !directory) return;
  const mobile = matchMedia("(max-width: 780px)");

  function destination(url, container) {
    if (!url.hash || url.origin !== location.origin || url.pathname !== location.pathname
        || url.search !== location.search) return null;
    const target = document.getElementById(fragmentId(url.hash));
    return container.contains(target) ? target : null;
  }

  const chapters = [];
  for (const link of directory.querySelectorAll(".reader-chapter-link")) {
    const target = destination(link, book);
    if (!target?.matches(".course-chapter")) continue;
    const branch = link.parentElement.querySelector(".reader-branch");
    const sections = Array.from(branch?.querySelectorAll("a") ?? [], link => ({
      link, target: destination(link, target)
    })).filter(item => item.target);
    chapters.push({link, target, branch, sections});
  }
  if (!chapters.length) return;

  function fitDirectory() {
    directory.open = !mobile.matches;
  }
  fitDirectory();
  mobile.addEventListener("change", fitDirectory);
  directory.addEventListener("click", event => {
    if (mobile.matches && sameTabLink(event)) directory.open = false;
  });

  let activeChapter;
  let activeLink;
  let frame = 0;
  function track() {
    frame = 0;
    let top = parseFloat(getComputedStyle(chapters[0].target).scrollMarginTop) + 2;
    if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2) {
      // Near the footer several fragment links can share the same final scroll position.
      const fragmentTop = destination(location, book)?.getBoundingClientRect().top;
      if (fragmentTop >= top - 3 && fragmentTop < window.innerHeight) top = fragmentTop + 2;
      else if (window.scrollY > 0) top = window.innerHeight;
    }
    let chapter = chapters[0];
    for (const item of chapters) {
      if (item.target.getBoundingClientRect().top > top) break;
      chapter = item;
    }
    let link = chapter.link;
    for (const section of chapter.sections) {
      if (section.target.getBoundingClientRect().top > top) break;
      link = section.link;
    }
    if (chapter !== activeChapter) {
      activeChapter?.link.classList.remove("current-chapter");
      if (activeChapter?.branch) activeChapter.branch.open = false;
      chapter.link.classList.add("current-chapter");
      if (chapter.branch) chapter.branch.open = true;
      activeChapter = chapter;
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
    if (!frame) frame = requestAnimationFrame(track);
  }

  directory.querySelectorAll("[aria-current], .current-chapter").forEach(link => {
    link.removeAttribute("aria-current");
    link.classList.remove("current-chapter");
  });
  window.addEventListener("scroll", schedule, {passive: true});
  window.addEventListener("resize", schedule, {passive: true});
  window.addEventListener("hashchange", schedule);
  window.addEventListener("pageshow", schedule);
  book.addEventListener("notes:typeset", schedule, true);
  track();
})();
