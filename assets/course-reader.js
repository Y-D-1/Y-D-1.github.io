(() => {
  "use strict";
  const book = document.querySelector(".course-book");
  const sidebar = document.querySelector(".reader-sidebar");
  const directory = sidebar?.querySelector("#reader-directory");
  if (!book || !directory) return;
  const mobile = matchMedia("(max-width: 780px)");

  function destination(link) {
    try {
      return document.getElementById(decodeURIComponent(link.hash.slice(1)));
    } catch {
      return null;
    }
  }

  const chapters = Array.from(directory.querySelectorAll(".reader-chapter-link"), link => {
    const row = link.parentElement;
    const sections = Array.from(row.querySelectorAll(".reader-branch a"), link => ({
      link, target: destination(link)
    })).filter(item => item.target);
    return {link, target: destination(link), branch: row.querySelector(".reader-branch"), sections};
  }).filter(item => item.target);
  if (!chapters.length) return;

  function fitDirectory() {
    directory.open = !mobile.matches;
  }
  fitDirectory();
  mobile.addEventListener("change", fitDirectory);
  directory.addEventListener("click", event => {
    const link = event.target.closest("a");
    if (mobile.matches && link && event.button === 0 && !event.metaKey && !event.ctrlKey
        && !event.shiftKey && !event.altKey) directory.open = false;
  });

  let activeChapter;
  let activeLink;
  let frame = 0;
  function track() {
    frame = 0;
    // Use the same offset as fragment navigation, including the mobile directory.
    // A brief final chapter can stop below this offset when the page reaches its end.
    const atEnd = window.scrollY > 0 && window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
    const top = atEnd ? window.innerHeight : parseFloat(getComputedStyle(chapters[0].target).scrollMarginTop) + 2;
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

  directory.querySelectorAll("[aria-current]").forEach(link => link.removeAttribute("aria-current"));
  window.addEventListener("scroll", schedule, {passive: true});
  window.addEventListener("resize", schedule, {passive: true});
  book.addEventListener("notes:typeset", schedule, true);
  track();
})();
