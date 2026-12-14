(() => {
  "use strict";
  const root = "/notes/concepts/";
  const byId = id => document.getElementById(id);
  const input = byId("conceptSearch");
  const results = byId("conceptResults");
  const wrapper = byId("searchResults");
  const count = byId("resultCount");
  const more = byId("moreConcepts");
  const pageSize = 20;
  const library = document.querySelector('.reader-crumbs a[href="/notes/"]');
  let normalize;
  let displayLabel;
  let oldRoutes;
  let matches = [];
  let shown = 0;
  let revision = 0;
  let lastQuery;
  let timer;

  function element(tag, text, className) {
    const node = document.createElement(tag);
    if (text) node.append(text);
    if (className) node.className = className;
    return node;
  }

  function link(url, title, className) {
    const a = element("a", title, className);
    a.href = url;
    return a;
  }

  // Only the mobile drawer needs a list of sections within the current topic.
  const directory = byId("reader-directory");
  const sections = [];
  document.addEventListener("reader:change", event => {
    sections.length = 0;
    directory.querySelector(".atlas-sections")?.remove();
    for (const link of directory.querySelectorAll(".atlas-tree a")) {
      if (link.pathname !== event.detail.path) {
        link.removeAttribute("aria-current");
        continue;
      }
      link.setAttribute("aria-current", "page");
      for (let node = link.parentElement; node && node !== directory; node = node.parentElement) {
        if (node.matches("details")) node.open = true;
      }
      if (directory.open) link.scrollIntoView({block: "nearest", behavior: "instant"});
    }
    restore();
    redirectLegacy();
  });
  directory.addEventListener("reader:open", () => {
    if (!sections.length) {
      const tree = directory.querySelector(".atlas-tree");
      const topic = tree.querySelector('a[aria-current="page"]');
      const list = element("ul", null, "atlas-sections");
      for (const heading of document.querySelectorAll(".atlas-topic > h3[id]")) {
        const item = element("li");
        const anchor = link("#" + encodeURIComponent(heading.id));
        // Keep the accessible MathML and the visible KaTeX layer together.
        for (const child of heading.childNodes) anchor.append(child.cloneNode(true));
        item.append(anchor);
        list.append(item);
        sections.push({heading, anchor});
      }
      if (!sections.length) return;
      if (topic) (topic.closest("summary") || topic).after(list);
      else tree.prepend(list);
    }
    let margin = parseFloat(getComputedStyle(sections[0].heading).scrollMarginTop) + 2;
    if (scrollY > 0 && innerHeight + scrollY >= document.documentElement.scrollHeight - 2) {
      const top = document.querySelector(".atlas-article :is(:target, [data-reader-target])")?.getBoundingClientRect().top;
      margin = top >= margin - 3 && top < innerHeight ? top + 2 : innerHeight;
    }
    let current;
    for (const {heading, anchor} of sections) {
      anchor.removeAttribute("aria-current");
      if (heading.getBoundingClientRect().top <= margin) current = anchor;
    }
    current?.setAttribute("aria-current", "location");
  });

  async function json(name) {
    const response = await fetch(root + name);
    if (!response.ok) throw Error(name);
    return response.json();
  }

  function versions(group) {
    const details = element("details", null, "result-sources");
    details.append(element("summary", group.entries.length + " 处表述"));
    const list = element("ul");
    for (const entry of group.entries) {
      const li = element("li");
      li.append(link(entry.atlasUrl, displayLabel(entry.course + " · " + entry.label)));
      if (entry.scope || entry.section) li.append(element("p", displayLabel(entry.scope || entry.section), "entry-scope"));
      list.append(li);
    }
    details.append(list);
    return details;
  }

  function renderNext() {
    const fragment = document.createDocumentFragment();
    const words = input.value.trim().split(/\s+/);
    for (const {topic, group, entry, url} of matches.slice(shown, shown + pageSize)) {
      const li = element("li");
      if (topic) {
        li.append(link(topic.url, topic.title, "result-title"), element("p", "主题", "result-source"));
      } else {
        li.append(link(url, displayLabel(group.title), "result-title"));
        const number = entry.label.replace(/（.+）$/, "");
        li.append(element("p", [entry.topicTitle, entry.course, number].filter(Boolean).join(" · "), "result-source"));
        if (!words.every(t => group.titleKey.includes(normalize(t)) || entry.labelKey.includes(normalize(t)))) {
          const preview = entry.preview ?? entry.text;
          const hit = words.map(t => preview.toLowerCase().indexOf(t.toLowerCase())).find(i => i >= 0);
          if (hit !== undefined) {
            const start = Math.max(0, hit - 24);
            li.append(element("p", (start ? "…" : "") + preview.slice(start, start + 112)
              + (preview.length > start + 112 ? "…" : ""), "result-excerpt"));
          }
        }
        if (group.entries.length > 1) li.append(versions(group));
      }
      fragment.append(li);
    }
    results.append(fragment);
    shown = Math.min(matches.length, shown + pageSize);
    more.hidden = shown >= matches.length;
  }

  async function render() {
    const query = input.value.trim();
    if (lastQuery === query) return;
    lastQuery = query;
    const version = ++revision;
    wrapper.hidden = !query;
    if (library) {
      library.href = query ? "/notes/?" + new URLSearchParams({q: query}) : "/notes/";
      library.textContent = query ? "在课程资料中查找 →" : "课程资料";
    }
    results.replaceChildren();
    more.hidden = true;
    shown = 0;
    matches = [];
    count.textContent = query ? "正在查找…" : "";
    if (!query) return;
    try {
      const engine = await import("./atlas-search.js?v=2");
      if (version !== revision) return;
      const hits = await engine.lookup(query);
      if (version !== revision) return;
      normalize = engine.normalize;
      displayLabel = engine.displayLabel;
      matches = hits;
      count.textContent = matches.length ? matches.length + " 个结果" : "没有找到匹配的条目，试试更短的关键词";
      renderNext();
    } catch {
      if (version !== revision) return;
      lastQuery = null;
      count.textContent = "搜索数据暂时无法加载，请重试";
    }
  }

  function syncQuery() {
    clearTimeout(timer);
    const url = new URL(location.href);
    if (input.value.trim()) url.searchParams.set("q", input.value.trim());
    else url.searchParams.delete("q");
    history.replaceState(history.state, "", url);
    render();
  }

  function restore() {
    clearTimeout(timer);
    input.value = new URL(location.href).searchParams.get("q") || "";
    render();
  }

  function fragment(url) {
    try { return decodeURIComponent(url.hash.slice(1)); }
    catch { return url.hash.slice(1); }
  }

  async function redirectLegacy() {
    const url = new URL(location.href);
    if (url.pathname.replace(/index\.html$/, "") !== root) return;
    const course = url.searchParams.get("course");
    const id = fragment(url);
    if (!course && (!id || document.getElementById(id))) return;
    try {
      oldRoutes ??= json("routes.json").catch(error => { oldRoutes = null; throw error; });
      const routes = await oldRoutes;
      if (url.href !== location.href) return;
      const requested = course + "/" + (url.searchParams.get("chapter") || "1");
      const chapter = course && (routes.chapters[requested] ||
        Object.entries(routes.chapters).find(([key]) => key.startsWith(course + "/"))?.[1]);
      const path = course && chapter
        ? routes.sources[chapter + "#" + id] || routes.sources[chapter] : routes.groups[id];
      if (!path) return;
      const target = new URL(path, location.origin);
      if (target.origin !== location.origin || !target.pathname.startsWith(root)) return;
      if (url.searchParams.get("q")) target.searchParams.set("q", url.searchParams.get("q"));
      if (target.href !== url.href) location.replace(target.href);
    } catch { /* The static book is readable while a legacy route is unavailable. */ }
  }

  byId("conceptForm").addEventListener("submit", event => { event.preventDefault(); syncQuery(); });
  input.addEventListener("input", event => {
    clearTimeout(timer);
    if (!event.isComposing) timer = setTimeout(syncQuery, 100);
  });
  input.addEventListener("compositionend", syncQuery);
  input.addEventListener("keydown", event => {
    if (!event.isComposing && event.key === "Escape" && input.value) {
      event.preventDefault();
      input.value = "";
      syncQuery();
    }
  });
  more.addEventListener("click", renderNext);
  window.addEventListener("popstate", restore);
  window.addEventListener("hashchange", redirectLegacy);
  restore();
  redirectLegacy();
})();
