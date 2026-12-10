(() => {
  const input = document.getElementById("courseSearch");
  const clear = document.getElementById("clearSearch");
  const results = document.getElementById("searchResults");
  const courses = Array.from(document.querySelectorAll("#notesList article"), card => {
    const link = card.querySelector(".course-title a");
    return { card, link, title: link.textContent, keywords: card.textContent.toLowerCase() };
  });

  function filterCourses() {
    const query = input.value.trim().toLowerCase();
    let count = 0;
    for (const { card, link, title, keywords } of courses) {
      card.hidden = !keywords.includes(query);
      link.textContent = title;
      if (card.hidden) continue;

      count++;
      const index = title.toLowerCase().indexOf(query);
      if (query && index >= 0) {
        const mark = document.createElement("mark");
        mark.textContent = title.slice(index, index + query.length);
        link.replaceChildren(title.slice(0, index), mark, title.slice(index + query.length));
      }
    }
    clear.hidden = !input.value;
    if (!query) {
      results.textContent = "支持按课程中文名搜索。";
    } else if (count) {
      results.textContent = "找到 " + count + " 门课程。";
    } else {
      results.textContent = "未找到包含「" + input.value.trim() + "」的课程。";
    }
  }

  input.addEventListener("input", filterCourses);
  clear.addEventListener("click", () => {
    input.value = "";
    filterCourses();
    input.focus();
  });
  filterCourses();
})();
