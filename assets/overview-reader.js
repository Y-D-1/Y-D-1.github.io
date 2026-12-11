(() => {
  "use strict";

  const byId = id => document.getElementById(id);
  const article = byId("overviewArticle");
  if (!article) return;

  const directory = byId("reader-directory");
  const coursesMenu = byId("overviewCourses");
  const toc = byId("overviewToc");
  const turn = byId("overviewTurn");
  const sourceChapter = byId("sourceChapter");
  const readerPdf = byId("readerPdf");
  const mobile = matchMedia("(max-width: 780px)");
  const paths = new Map();
  const courses = new Map();
  const sequence = [];
  const overviewPath = "/notes/concepts/";
  let active;
  let pending;
  let revision = 0;
  let anchorAfterTypeset;
  let ready = false;

  const pathKey = path => path.replace(/\/index\.html$/, "/");
  const datasetTarget = link => courses.get(link.dataset.overviewCourse)?.get(Number(link.dataset.overviewChapter));

  function overviewURL(target, hash) {
    const url = new URL(overviewPath, location.origin);
    url.searchParams.set("course", target.course.slug);
    url.searchParams.set("chapter", target.chapter.order);
    url.hash = hash || "";
    return url;
  }

  function locationTarget(url) {
    const book = courses.get(url.searchParams.get("course"));
    if (!book) return null;
    return book.get(Number(url.searchParams.get("chapter"))) || book.values().next().value;
  }

  function setLink(link, target, hash) {
    link.href = overviewURL(target, hash).href;
    link.dataset.overviewCourse = target.course.slug;
    link.dataset.overviewChapter = target.chapter.order;
  }

  // Source fragments and relative figures belong to the course URL, even when
  // the browser shows them under the overview URL.
  function adaptLinks(container, target) {
    const base = new URL(target.chapter.url, location.origin);
    for (const link of container.querySelectorAll("a[href]")) {
      const url = new URL(link.getAttribute("href"), base);
      const chapter = datasetTarget(link) || (url.origin === location.origin && paths.get(pathKey(url.pathname)));
      if (chapter) setLink(link, chapter, url.hash);
      else link.href = url.href;
    }
    for (const img of container.querySelectorAll("img[src]")) {
      img.src = new URL(img.getAttribute("src"), base).href;
    }
  }

  function adaptToc(nav, target) {
    for (const li of nav.querySelectorAll("ol > li")) {
      const chapter = li.querySelector(".reader-chapter-link");
      if (!chapter) continue;
      const path = new URL(chapter.getAttribute("href"), new URL(target.chapter.url, location.origin)).pathname;
      if (!datasetTarget(chapter) && !paths.has(pathKey(path))) li.remove();
    }
    adaptLinks(nav, target);
  }

  function showNeighbors(target) {
    turn.replaceChildren();
    for (const [offset, label] of [[-1, "上一章"], [1, "下一章"]]) {
      const neighbor = sequence[target.position + offset];
      if (!neighbor) continue;
      const link = document.createElement("a");
      const caption = document.createElement("small");
      caption.textContent = label;
      const title = neighbor.course === target.course
        ? neighbor.chapter.title : neighbor.course.title + " · " + neighbor.chapter.title;
      link.append(caption, title);
      setLink(link, neighbor);
      turn.append(link);
    }
  }

  function updateBook(target) {
    active = target;
    article.dataset.course = target.course.slug;
    article.dataset.chapter = target.chapter.order;
    byId("overviewCourseTitle").textContent = target.course.title;
    for (const link of coursesMenu.querySelectorAll("a[data-overview-course]")) {
      if (link.dataset.overviewCourse === target.course.slug) link.setAttribute("aria-current", "true");
      else link.removeAttribute("aria-current");
    }
    sourceChapter.href = target.chapter.url;
    document.title = target.chapter.title + " · " + target.course.title + " · 笔记全览";
    showNeighbors(target);
  }

  function anchorNode(hash) {
    if (!hash) return null;
    let id;
    try { id = decodeURIComponent(hash.slice(1)); }
    catch { return null; }
    const node = document.getElementById(id);
    return node && article.contains(node) ? node : null;
  }

  function scrollToReading(hash, moveFocus) {
    const anchor = anchorNode(hash);
    if (anchor) {
      anchor.scrollIntoView({block: "start", behavior: "instant"});
      anchorAfterTypeset = hash;
    } else {
      window.scrollTo({top: 0, behavior: "instant"});
    }
    if (moveFocus) {
      const heading = anchor || article.querySelector("h2");
      if (heading) {
        heading.setAttribute("tabindex", "-1");
        heading.focus({preventScroll: true});
      }
    }
  }

  function notifyNavigation(target, hash) {
    document.dispatchEvent(new CustomEvent("overview:navigate", {
      detail: {course: target.course.slug, chapter: target.chapter.order, hash}
    }));
  }

  async function navigate(target, hash, {push = false, scroll = true} = {}) {
    const version = ++revision;
    pending?.abort();
    pending = null;
    anchorAfterTypeset = null;
    article.removeAttribute("aria-busy");
    if (push) {
      const url = overviewURL(target, hash);
      if (location.href !== url.href) history.pushState(null, "", url);
      notifyNavigation(target, hash);
    }

    if (active !== target) {
      const request = new AbortController();
      pending = request;
      article.setAttribute("aria-busy", "true");
      try {
        const response = await fetch(target.chapter.url, {signal: request.signal});
        if (!response.ok) throw Error("chapter");
        const page = new DOMParser().parseFromString(await response.text(), "text/html");
        if (version !== revision) return;
        const text = page.querySelector("article.note-reading");
        const nav = page.querySelector(".reader-toc");
        const pdf = page.querySelector('.reader-heading a[href^="/files/"]');
        if (!text || !nav || !pdf) throw Error("chapter");
        adaptLinks(text, target);
        adaptToc(nav, target);
        article.dispatchEvent(new Event("notes:clear"));
        article.replaceChildren(text);
        const related = page.querySelector(".related-chapters");
        if (related) {
          adaptLinks(related, target);
          article.append(related);
        }
        toc.replaceChildren(nav);
        readerPdf.href = pdf.getAttribute("href");
        updateBook(target);
        article.dispatchEvent(new Event("notes:math", {bubbles: true}));
      } catch {
        if (version === revision) location.replace(target.chapter.url + hash);
        return;
      } finally {
        if (version === revision) {
          article.removeAttribute("aria-busy");
          pending = null;
        }
      }
    }

    if (push) {
      coursesMenu.open = false;
      if (mobile.matches) directory.open = false;
    }
    if (scroll) scrollToReading(hash, push);
  }

  function restore() {
    if (!ready) return;
    const url = new URL(location.href);
    const target = locationTarget(url) || sequence[0];
    const scroll = Boolean(url.hash && (url.searchParams.has("course") || anchorNode(url.hash)));
    navigate(target, url.hash, {scroll});
  }

  document.addEventListener("click", event => {
    if (!ready || event.defaultPrevented || event.button !== 0 || event.altKey ||
        event.ctrlKey || event.metaKey || event.shiftKey) return;
    const link = event.target.closest("a[href]");
    if (!link || link === sourceChapter || link.hasAttribute("download") || (link.target && link.target !== "_self")) return;
    const url = new URL(link.href);
    if (url.origin !== location.origin) return;
    const target = datasetTarget(link) || (pathKey(url.pathname) === overviewPath && locationTarget(url));
    if (!target) return;
    event.preventDefault();
    navigate(target, url.hash, {push: true});
  });

  // pushState-driven chapter navigation is restored by popstate. Native hash
  // changes for legacy comparison links are handled by the search component.
  window.addEventListener("popstate", restore);
  const cancelAlignment = () => { anchorAfterTypeset = null; };
  window.addEventListener("wheel", cancelAlignment, {passive: true});
  window.addEventListener("touchstart", cancelAlignment, {passive: true});
  window.addEventListener("keydown", cancelAlignment);
  article.addEventListener("notes:typeset", () => {
    if (anchorAfterTypeset) anchorNode(anchorAfterTypeset)?.scrollIntoView({block: "start", behavior: "instant"});
    anchorAfterTypeset = null;
  });

  function fitDirectory() { directory.open = !mobile.matches; }
  fitDirectory();
  mobile.addEventListener("change", fitDirectory);

  async function start() {
    const response = await fetch("/notes/catalog.json");
    if (!response.ok) throw Error("catalog");
    const catalog = await response.json();
    for (const course of catalog.courses) {
      const chapters = new Map();
      for (const chapter of course.chapters) {
        if (/^(前言|序言|导言)$/.test(chapter.title)) continue;
        const target = {course, chapter, position: sequence.length};
        chapters.set(chapter.order, target);
        paths.set(pathKey(chapter.url), target);
        sequence.push(target);
      }
      if (chapters.size) courses.set(course.slug, chapters);
    }
    const initial = courses.get(article.dataset.course)?.get(Number(article.dataset.chapter));
    if (!initial) return;
    adaptLinks(coursesMenu, initial);
    adaptToc(toc, initial);
    adaptLinks(article, initial);
    updateBook(initial);
    ready = true;
    restore();
  }

  // The course directory retains every original chapter URL, including the
  // editions whose filenames do not match their chapter order.
  start().catch(async () => {
    const url = new URL(location.href);
    const course = url.searchParams.get("course");
    const order = Number(url.searchParams.get("chapter"));
    const entry = [...coursesMenu.querySelectorAll("a[data-overview-course]")].find(a => a.dataset.overviewCourse === course);
    if (!entry || (article.dataset.course === course && Number(article.dataset.chapter) === order)) return;
    let source = new URL(entry.getAttribute("href"), location.href);
    if (order > 0 && order !== Number(entry.dataset.overviewChapter)) {
      try {
        const response = await fetch(source);
        if (response.ok) {
          const page = new DOMParser().parseFromString(await response.text(), "text/html");
          const links = page.querySelectorAll(".reader-toc .reader-chapter-link");
          if (links[order - 1]) source = new URL(links[order - 1].getAttribute("href"), source);
        }
      } catch { /* The first chapter still provides the full course directory. */ }
    }
    source.hash = url.hash;
    location.replace(source);
  });
})();
