(() => {
  "use strict";
  const byId = id => document.getElementById(id);
  const search = byId("conceptSearch");
  const course = byId("conceptCourse");
  const panel = byId("conceptPanel");
  const mobile = window.matchMedia("(max-width: 730px)");
  const pageSize = 24;
  let concepts = [];
  let index = new Map();
  let active = "";
  let mode = "comparison";
  let limit = pageSize;
  let hits = [];

  function element(tag, text, className) {
    const node = document.createElement(tag);
    if (text != null) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function hashFor(id) { return "#" + encodeURIComponent(id); }
  function hashId() {
    try { return decodeURIComponent(location.hash.slice(1)); }
    catch { return ""; }
  }

  function conceptLink(item) {
    const link = element("a", item.title);
    link.href = hashFor(item.id);
    link.dataset.concept = item.id;
    return link;
  }

  function sameLink(url, base = location.href) {
    try {
      const parsed = new URL(url, base);
      return parsed.origin === location.origin ? parsed : null;
    } catch { return null; }
  }

  function sourceBody(entry, sourceURL) {
    // Source snippets have been generated from the static course chapters.
    const template = element("template");
    template.innerHTML = entry.html;
    const content = template.content;
    content.querySelectorAll("script, style, iframe, object, embed, link, form, .permalink").forEach(node => node.remove());
    for (const node of content.querySelectorAll("*")) {
      node.removeAttribute("id");
      for (const name of node.getAttributeNames()) {
        if (name.startsWith("on")) node.removeAttribute(name);
      }
      if (node.hasAttribute("href")) {
        try {
          const href = new URL(node.getAttribute("href"), sourceURL);
          if (["http:", "https:", "mailto:"].includes(href.protocol)) node.setAttribute("href", href.href);
          else node.removeAttribute("href");
        } catch { node.removeAttribute("href"); }
      }
      if (node.hasAttribute("src")) {
        const src = sameLink(node.getAttribute("src"), sourceURL);
        if (src) node.setAttribute("src", src.href);
        else node.removeAttribute("src");
      }
    }
    const body = element("div", null, "note-reading");
    body.append(content);
    return body;
  }

  function sourceEntry(entry) {
    const article = element("article", null, "source-entry");
    const head = element("header");
    head.append(element("h3", entry.course));
    const url = sameLink(entry.url);
    if (url) {
      const jump = element("a", "查看课程原文");
      jump.href = url.href;
      jump.setAttribute("aria-label", "查看《" + entry.course + "》原文：" + entry.label);
      head.append(jump);
    }
    article.append(head);
    const body = sourceBody(entry, url?.href || location.href);
    if (entry.label && !body.querySelector(".theorem-title")) {
      article.append(element("p", entry.label, "entry-label"));
    }
    article.append(body);
    if (entry.scope) {
      const scope = element("p", null, "entry-scope");
      scope.append(element("strong", "适用范围　"), entry.scope);
      article.append(scope);
    }
    return article;
  }

  function linkList(title, links) {
    const area = element("nav", null, "related-concepts");
    area.setAttribute("aria-label", title);
    area.append(element("h3", title));
    const list = element("ul");
    for (const link of links) {
      const li = element("li");
      li.append(link);
      list.append(li);
    }
    area.append(list);
    return area;
  }

  function showPanel(item) {
    panel.replaceChildren();
    if (!item) {
      panel.append(element("p", "没有找到符合条件的概念。"));
      const reset = element("button", "查看全部概念", "reset-concepts");
      reset.type = "button";
      reset.addEventListener("click", () => { course.value = ""; search.value = ""; mode = "all"; filter(); search.focus(); });
      panel.append(reset);
      return;
    }

    const topic = element("article", null, "concept-topic");
    const head = element("header");
    const title = element("h2", item.title);
    title.id = item.id;
    title.tabIndex = -1;
    const permalink = element("a", "¶");
    permalink.href = hashFor(item.id);
    permalink.setAttribute("aria-label", item.title + "的永久链接");
    title.append(permalink);
    head.append(title);
    if (item.description) head.append(element("p", item.description));
    const entries = item.entries.filter(entry => !course.value || entry.slug === course.value);
    if (entries.length < item.entries.length) {
      const compare = element("button", "对照全部 " + item.entries.length + " 个版本", "show-all-entries");
      compare.type = "button";
      compare.addEventListener("click", () => { course.value = ""; filter(); focusHeading(); });
      head.append(compare);
    }
    topic.append(head, ...entries.map(sourceEntry));
    const statementLinks = (item.statements || []).flatMap(record => {
      const url = sameLink(record.url);
      if (!url) return [];
      const link = element("a", record.label + " · " + record.course);
      link.href = url.href;
      return [link];
    });
    if (statementLinks.length) topic.append(linkList("同节定理与命题", statementLinks));
    const related = (item.related || []).filter(id => index.has(id) && id !== item.id).map(id => conceptLink(index.get(id)));
    if (related.length) topic.append(linkList("相关概念", related));
    panel.append(topic);
  }

  function showList() {
    const list = byId("conceptList");
    const page = hits.slice(0, limit);
    const selected = index.get(active);
    if (selected && !page.includes(selected) && hits.includes(selected)) page.unshift(selected);
    const rows = page.map(item => {
      const li = element("li");
      const link = conceptLink(item);
      if (item.id === active) link.setAttribute("aria-current", "true");
      li.append(link);
      return li;
    });
    list.replaceChildren(...rows);
    byId("moreConcepts").hidden = hits.length <= limit;
    byId("resultCount").textContent = "（" + hits.length + "）";
  }

  function syncHash(push) {
    if (hashId() === active) return;
    const url = location.pathname + location.search + (active ? hashFor(active) : "");
    history[push ? "pushState" : "replaceState"](null, "", url);
  }

  function filter(sync = true) {
    const query = search.value.trim().toLocaleLowerCase();
    hits = concepts.filter(item => {
      if (mode === "comparison" && !item.multi) return false;
      if (course.value && !item.entries.some(entry => entry.slug === course.value)) return false;
      return !query || item.keywords.includes(query);
    });
    if (!hits.some(item => item.id === active)) active = hits[0]?.id || "";
    limit = pageSize;
    byId("compareMode").setAttribute("aria-pressed", String(mode === "comparison"));
    byId("allMode").setAttribute("aria-pressed", String(mode === "all"));
    showList();
    showPanel(index.get(active));
    if (sync) syncHash(false);
  }

  function focusHeading() {
    const title = panel.querySelector("h2");
    if (!title) return;
    title.focus({ preventScroll: true });
    if (mobile.matches || title.getBoundingClientRect().top < 70) title.scrollIntoView({ block: "start" });
  }

  function navigate(id, push, focus) {
    const item = index.get(id);
    if (!item) return;
    if (!hits.includes(item)) {
      search.value = "";
      if (!item.multi) mode = "all";
      if (!item.entries.some(entry => entry.slug === course.value)) course.value = "";
    }
    active = id;
    filter(false);
    syncHash(push);
    if (mobile.matches) byId("conceptIndex").open = false;
    if (focus) focusHeading();
  }

  async function init() {
    const response = await fetch("data.json");
    if (!response.ok) throw Error();
    const data = await response.json();
    concepts = data.concepts.filter(item => Array.isArray(item.entries) && item.entries.length).map(item => ({
      ...item,
      multi: item.mode ? item.mode === "comparison" : item.entries.length > 1,
      keywords: [item.title, item.description, ...item.entries.flatMap(e => [e.label, e.course])].join(" ").toLocaleLowerCase()
    }));
    if (!concepts.length) throw Error();
    index = new Map(concepts.map(item => [item.id, item]));
    const names = new Map();
    for (const item of concepts) for (const entry of item.entries) names.set(entry.slug, entry.course);
    for (const [slug, name] of [...names].sort((a, b) => a[1].localeCompare(b[1], "zh-CN"))) course.add(new Option(name, slug));
    const initial = index.get(hashId());
    if (initial) active = initial.id;
    if ((initial && !initial.multi) || !concepts.some(item => item.multi)) mode = "all";
    byId("conceptIndex").open = !mobile.matches;
    byId("conceptBrowser").hidden = false;
    byId("conceptFallback").hidden = true;
    filter();
  }

  byId("compareMode").addEventListener("click", () => { mode = "comparison"; filter(); });
  byId("allMode").addEventListener("click", () => { mode = "all"; filter(); });
  byId("moreConcepts").addEventListener("click", () => { limit += pageSize; showList(); });
  course.addEventListener("change", () => filter());
  let hadQuery = false;
  search.addEventListener("input", () => {
    if (!hadQuery && search.value.trim()) mode = "all";
    hadQuery = Boolean(search.value.trim());
    if (mobile.matches) byId("conceptIndex").open = Boolean(search.value.trim());
    filter();
  });
  byId("conceptBrowser").addEventListener("click", event => {
    const link = event.target.closest("a[data-concept]");
    if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    navigate(link.dataset.concept, true, true);
  });
  window.addEventListener("hashchange", () => {
    const id = hashId();
    if (index.has(id)) navigate(id, false, true);
  });
  init().catch(() => {
    byId("conceptBrowser").hidden = true;
    byId("conceptFallback").hidden = false;
    byId("loadStatus").textContent = "概念索引暂时无法加载，仍可从以下入口阅读课程原文。";
  });
})();
