(() => {
  let theme = "light";
  try {
    if (localStorage.getItem("site-theme") === "dark") theme = "dark";
  } catch {
    // Storage may be unavailable in a private browser.
  }
  document.documentElement.setAttribute("data-theme", theme);
})();
