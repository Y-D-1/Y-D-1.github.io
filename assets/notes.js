(() => {
  "use strict";
  const search = document.getElementById("courseSearch");
  const clear = document.getElementById("clearSearch");
  const tabs = document.querySelectorAll(".library-types [data-type]");
  const branches = document.querySelectorAll(".library-branch");
  const count = document.getElementById("searchResults");
  const empty = document.getElementById("emptyCourses");
  const atlas = document.querySelector(".concept-entry");
  const preview = document.getElementById("atlasPreview");
  const hitsList = preview.querySelector("ul");
  const more = preview.querySelector(".all-results");
  const previewSize = 3;
  let timer;
  let revision = 0;
  const names = {all: "资料", notes: "笔记", exercises: "习题集"};

  function category() {
    const url = new URL(location.href);
    const value = url.searchParams.get("type") ||
      ({"#workbooks": "exercises", "#lecture-notes": "notes"}[url.hash]);
    return Object.hasOwn(names, value) ? value : "all";
  }

  function highlight(link, query) {
    if (link.hasAttribute("data-label")) {
      // Never split the visible and accessible layers of a formula.
      for (const mark of link.querySelectorAll(":scope > mark")) mark.replaceWith(...mark.childNodes);
      link.normalize();
      if (!query) return;
      const at = link.dataset.label.toLowerCase().indexOf(query);
      if (at < 0) return;
      let offset = 0;
      for (const node of Array.from(link.childNodes)) {
        const text = node.querySelector?.("math")?.textContent ?? node.textContent;
        const start = Math.max(0, at - offset);
        const end = Math.min(text.length, at + query.length - offset);
        offset += text.length;
        if (start >= end) continue;
        const mark = document.createElement("mark");
        if (node.nodeType === Node.TEXT_NODE) {
          mark.textContent = text.slice(start, end);
          node.replaceWith(text.slice(0, start), mark, text.slice(end));
        } else {
          node.replaceWith(mark);
          mark.append(node);
        }
      }
      return;
    }
    const text = link.textContent;
    const at = query ? text.toLowerCase().indexOf(query) : -1;
    if (at < 0) {
      if (link.childElementCount) link.textContent = text;
      return;
    }
    const match = document.createElement("mark");
    match.textContent = text.slice(at, at + query.length);
    link.replaceChildren(text.slice(0, at), match, text.slice(at + query.length));
  }

  function withQuery(path, query) {
    const url = new URL(path, location.href);
    if (query) url.searchParams.set("q", query);
    else url.searchParams.delete("q");
    return url;
  }

  async function searchAtlas(query, version) {
    try {
      const {lookup, displayLabel} = await import("./atlas-search.js?v=2");
      if (revision !== version) return;
      const hits = await lookup(query);
      if (revision !== version) return;
      if (!hits.length) {
        count.textContent = "没有匹配结果";
        empty.textContent = "试试更短的关键词，或换一个课程名称";
        empty.hidden = false;
        return;
      }
      const fragment = document.createDocumentFragment();
      for (const {title, url, entry} of hits.slice(0, previewSize)) {
        const row = document.createElement("li");
        const link = document.createElement("a");
        link.href = url;
        const name = document.createElement("strong");
        name.append(displayLabel(title));
        const source = document.createElement("small");
        source.textContent = entry ? [entry.course, entry.label.replace(/（.+）$/, "")].filter(Boolean).join(" · ") : "主题";
        link.append(name, source);
        row.append(link);
        fragment.append(row);
      }
      hitsList.replaceChildren(fragment);
      more.hidden = hits.length <= previewSize;
      more.href = atlas.href;
      atlas.textContent = "进入笔记全览 →";
      count.textContent = "全览中有 " + hits.length + " 个结果";
      preview.hidden = false;
    } catch {
      if (revision !== version) return;
      count.textContent = "全览加载失败";
      empty.textContent = "课程和章节中没有匹配项，按回车重试笔记全览搜索";
      empty.hidden = false;
    }
  }

  // Keep each reader's expanded chapter lists when a temporary search ends.
  let originalOpen = null;
  function update(immediate = false) {
    clearTimeout(timer);
    const version = ++revision;
    const type = category();
    const text = search.value.trim();
    const query = text.toLowerCase();
    atlas.href = withQuery("/notes/concepts/", text);
    atlas.textContent = text ? "在全览中查找 →" : "阅读笔记全览 →";
    preview.hidden = true;
    empty.hidden = true;
    if (query && !originalOpen) originalOpen = new Set(document.querySelectorAll(".library-course details[open]"));
    let total = 0;
    for (const tab of tabs) {
      tab.href = withQuery(tab.href, text);
      if (tab.dataset.type === type) tab.setAttribute("aria-current", "page");
      else tab.removeAttribute("aria-current");
    }
    for (const branch of branches) {
      const namedBranch = branch.querySelector("h2").textContent.toLowerCase().includes(query);
      let branchCount = 0;
      for (const course of branch.querySelectorAll(".library-course")) {
        const link = course.querySelector("h3 a");
        const details = course.querySelector("details");
        // Match the start of each label so "Graduate" excludes "Undergraduate".
        const level = course.querySelector(".course-level").textContent.toLowerCase();
        const namedCourse = namedBranch || link.textContent.toLowerCase().includes(query) ||
          course.querySelector("time").textContent.includes(query) ||
          level.startsWith(query) || level.split(" · ").some(label => label.startsWith(query));
        let foundChapter = false;
        for (const row of course.querySelectorAll("li")) {
          const chapter = row.querySelector("a");
          const hit = (chapter.dataset.label ?? chapter.textContent).toLowerCase().includes(query);
          row.hidden = !namedCourse && !hit;
          foundChapter ||= hit;
          highlight(chapter, query);
        }
        course.hidden = (type !== "all" && course.dataset.type !== type) || (!namedCourse && !foundChapter);
        if (query) details.open = (!namedCourse && foundChapter) || originalOpen.has(details);
        else if (originalOpen) details.open = originalOpen.has(details);
        highlight(link, query);
        if (!course.hidden) branchCount++;
      }
      branch.hidden = branchCount === 0;
      total += branchCount;
    }
    if (!query) originalOpen = null;
    clear.hidden = !search.value;
    count.textContent = (query ? "找到 " : "共 ") + total + " 份" + names[type];
    // Don't fetch the full-text index for browsing or successful catalog searches.
    if (query && total === 0) {
      count.textContent = "正在查找全览…";
      timer = setTimeout(() => searchAtlas(text, version), immediate ? 0 : 350);
    }
  }

  function sync(immediate = false) {
    const url = withQuery(location.href, search.value.trim());
    if (url.href !== location.href) history.replaceState(history.state, "", url);
    update(immediate);
  }

  function restore() {
    search.value = new URL(location.href).searchParams.get("q") || "";
    update(true);
  }

  for (const tab of tabs) {
    tab.addEventListener("click", event => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      const url = new URL(tab.href);
      url.hash = "";
      if (url.href !== location.href) history.pushState(null, "", url);
      update(true);
    });
  }
  window.addEventListener("popstate", restore);
  search.addEventListener("input", event => { if (!event.isComposing) sync(); });
  search.addEventListener("compositionend", () => sync());
  search.addEventListener("keydown", event => {
    if (event.isComposing || event.keyCode === 229) return;
    if (event.key === "Enter") {
      event.preventDefault();
      sync(true);
    } else if (event.key === "Escape" && search.value) {
      event.preventDefault();
      clear.click();
    }
  });
  clear.addEventListener("click", () => { search.value = ""; sync(); search.focus(); });
  restore();
})();
