(() => {
  "use strict";
  const search = document.getElementById("courseSearch");
  const clear = document.getElementById("clearSearch");
  const tabs = document.querySelectorAll(".library-types [data-type]");
  const branches = document.querySelectorAll(".library-branch");
  const count = document.getElementById("searchResults");
  const empty = document.getElementById("emptyCourses");
  const names = {all: "资料", notes: "笔记", exercises: "习题集"};

  function category() {
    const url = new URL(location.href);
    const value = url.searchParams.get("type") ||
      ({"#workbooks": "exercises", "#lecture-notes": "notes"}[url.hash]);
    return Object.hasOwn(names, value) ? value : "all";
  }

  function highlight(link, query) {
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

  // Keep each reader's expanded chapter lists when a temporary search ends.
  let originalOpen = null;
  function update() {
    const type = category();
    const query = search.value.trim().toLowerCase();
    if (query && !originalOpen) originalOpen = new Set(document.querySelectorAll(".library-course details[open]"));
    let total = 0;
    for (const tab of tabs) {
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
          const hit = chapter.textContent.toLowerCase().includes(query);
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
    empty.hidden = total > 0;
  }

  for (const tab of tabs) {
    tab.addEventListener("click", event => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      const url = new URL(tab.href);
      url.hash = "";
      if (url.href !== location.href) history.pushState(null, "", url);
      update();
    });
  }
  window.addEventListener("popstate", update);
  search.addEventListener("input", update);
  clear.addEventListener("click", () => { search.value = ""; update(); search.focus(); });
  update();
})();
