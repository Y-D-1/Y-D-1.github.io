(function () {
  "use strict";

  var reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var readerAssets = document.currentScript?.dataset.readerAssets;

  function prepareChapters() {
    if (!location.pathname.startsWith("/notes/")) return;
    var connection = navigator.connection;
    var canWarm = () => !document.hidden && !connection?.saveData &&
      !/^(slow-2g|2g|3g)$/.test(connection?.effectiveType);
    const canPrefetch = document.createElement("link").relList.supports?.("prefetch");

    function prefetch(href) {
      if (!canPrefetch) return;
      const hint = document.createElement("link");
      hint.rel = "prefetch";
      hint.fetchPriority = "low";
      hint.href = href;
      document.head.append(hint);
    }

    // Allow one automatic next chapter and a few deliberate choices, never a full book.
    const pages = new Set();
    function warm(link) {
      if (!link || !canWarm() || pages.size >= 3 || link.origin !== location.origin ||
          link.pathname === location.pathname || !/^\/notes\/.+(?:\/|\.html)$/.test(link.pathname) ||
          link.search || link.hasAttribute("download") || pages.has(link.pathname)) return;
      pages.add(link.pathname);
      const hint = new CustomEvent("reader:warm", {detail: link.pathname, cancelable: true});
      if (document.dispatchEvent(hint)) prefetch(link.pathname);
    }

    // A brief pause on a chapter, including a nested formula, signals intent.
    // Do not intercept clicks or change history. Hash links stay in the current page.
    const targets = ".reader-toc a, .reader-next a, .atlas-tree a, .atlas-next a, " +
      ".library-course a, .concept-entry, .related-chapters a, .reader-editions a";
    let timer;
    let hovered;
    function cancel() {
      clearTimeout(timer);
      hovered = null;
    }
    document.addEventListener("pointerover", event => {
      if (event.pointerType !== "mouse" || !(event.target instanceof Element)) return;
      const link = event.target.closest("a[href]");
      if (!link || link === hovered || !link.matches(targets)) return;
      hovered = link;
      timer = setTimeout(() => warm(link), 85);
    });
    document.addEventListener("pointerout", event => {
      if (hovered && !hovered.contains(event.relatedTarget)) cancel();
    });
    document.addEventListener("click", cancel, true);
    document.addEventListener("focusin", event => {
      if (event.target.matches(":focus-visible")) warm(event.target.closest(targets));
    });
    window.addEventListener("pagehide", cancel);

    function idle() {
      if (!canWarm()) return;
      if (readerAssets) {
        // Small shared files only. Never download the entire course list.
        for (const file of readerAssets.split(" ")) prefetch("/assets/" + file);
        for (const face of ["16px KaTeX_Main", "italic 16px KaTeX_Math", "16px KaTeX_AMS"]) {
          document.fonts.load(face).catch(() => {});
        }
      } else {
        const next = document.querySelector(".reader-next a:last-child");
        if (next?.querySelector("small")?.textContent.startsWith("下")) warm(next);
      }
    }
    function scheduleIdle() {
      if ("requestIdleCallback" in window) requestIdleCallback(idle);
      else setTimeout(idle, 350);
    }
    window.addEventListener("load", scheduleIdle, {once: true});
    document.addEventListener("reader:change", () => {
      cancel();
      pages.clear();
      scheduleIdle();
    });
  }

  function initPageNavigation() {
    // Leave requests, cancellation and history to the browser. The new document holds
    // the outgoing snapshot only until its own first layout is ready.
    if (!window.navigation) return;
    const clear = () => document.documentElement.classList.remove("page-loading");
    window.navigation.addEventListener("navigate", event => {
      const target = new URL(event.destination.url);
      if (event.destination.sameDocument || target.origin !== location.origin ||
          event.downloadRequest != null || !/[/]$|[.]html$/.test(target.pathname)) return;
      document.documentElement.classList.add("page-loading");
      event.signal.addEventListener("abort", clear, {once: true});
    });
    window.navigation.addEventListener("navigateerror", clear);
    window.addEventListener("pagehide", clear);
    window.addEventListener("pageshow", clear);
  }

  function initNav() {
    var toggle = document.querySelector(".nav-toggle");
    var links = document.getElementById("navLinks");
    var navbar = document.querySelector(".navbar");
    if (!links) return;

    function closeMenu() {
      links.classList.remove("is-open");
      toggle.setAttribute("aria-expanded", "false");
    }

    if (toggle && navbar) {
      toggle.addEventListener("click", function () {
        var open = links.classList.toggle("is-open");
        toggle.setAttribute("aria-expanded", String(open));
        if (open) navbar.classList.remove("is-hidden");
      });
      links.addEventListener("click", function (event) {
        if (event.target.closest("a")) closeMenu();
      });
      document.addEventListener("click", function (event) {
        if (!navbar.contains(event.target)) closeMenu();
      });
      document.addEventListener("keydown", function (event) {
        if (event.key === "Escape" && links.classList.contains("is-open")) {
          closeMenu();
          toggle.focus();
        }
      });
    }

    if (!navbar) return;
    var lastScroll = 0;
    window.addEventListener("scroll", function () {
      var scrollTop = window.pageYOffset || document.documentElement.scrollTop;
      if (scrollTop > lastScroll && scrollTop > 80 && !links.classList.contains("is-open")) {
        navbar.classList.add("is-hidden");
      } else {
        navbar.classList.remove("is-hidden");
      }
      lastScroll = scrollTop <= 0 ? 0 : scrollTop;
    }, { passive: true });
  }

  function initCustomCursor() {
    var cursorPreference = window.matchMedia("(pointer: fine) and (prefers-reduced-motion: no-preference)");
    var cursor = document.querySelector(".site-cursor");
    var dot = document.querySelector(".site-cursor-dot");
    if (!cursor || !dot) return;

    var interactive = 'a[href], button:enabled, summary, [role="button"]';
    var frame = null;
    var visible = false;
    var mouseX = 0;
    var mouseY = 0;
    var ringX = mouseX;
    var ringY = mouseY;
    var dotOffsetX = 0;
    var dotOffsetY = 0;
    var maxDrift = 5;

    function clampDotOffset(dx, dy) {
      var dist = Math.sqrt(dx * dx + dy * dy);
      if (dist > maxDrift) {
        var ratio = maxDrift / dist;
        return { x: dx * ratio, y: dy * ratio };
      }
      return { x: dx, y: dy };
    }

    function applyCursorPosition() {
      cursor.style.transform = "translate3d(" + ringX + "px," + ringY + "px,0)";

      var scale = document.body.classList.contains("is-cursor-active") ? 0.5 : 1;
      dot.style.transform =
        "translate(calc(-50% + " + dotOffsetX + "px), calc(-50% + " + dotOffsetY + "px)) scale(" + scale + ")";
    }

    function snapCursorToMouse() {
      ringX = mouseX;
      ringY = mouseY;
      dotOffsetX = 0;
      dotOffsetY = 0;
      applyCursorPosition();
    }

    function animateCursor() {
      frame = null;
      ringX += (mouseX - ringX) * 0.38;
      ringY += (mouseY - ringY) * 0.38;

      var targetOffsetX = mouseX - ringX;
      var targetOffsetY = mouseY - ringY;
      dotOffsetX += (targetOffsetX - dotOffsetX) * 0.58;
      dotOffsetY += (targetOffsetY - dotOffsetY) * 0.58;

      var offset = clampDotOffset(dotOffsetX, dotOffsetY);
      dotOffsetX = offset.x;
      dotOffsetY = offset.y;

      if (Math.max(Math.abs(targetOffsetX), Math.abs(targetOffsetY),
                   Math.abs(dotOffsetX), Math.abs(dotOffsetY)) < 0.05) {
        snapCursorToMouse();
        return;
      }
      applyCursorPosition();
      frame = requestAnimationFrame(animateCursor);
    }

    function hideCursor() {
      if (!visible) return;
      visible = false;
      if (frame !== null) cancelAnimationFrame(frame);
      frame = null;
      document.body.classList.remove("has-custom-cursor", "is-cursor-active");
    }

    function trackPointer(event) {
      if (!cursorPreference.matches || event.pointerType !== "mouse" ||
          !(event.target instanceof Element) ||
          event.target.closest("input, textarea, select, [contenteditable]:not([contenteditable=false]), iframe")) {
        hideCursor();
        return;
      }
      mouseX = event.clientX;
      mouseY = event.clientY;
      document.body.classList.toggle("is-cursor-active", Boolean(event.target.closest(interactive)));
      if (!visible) {
        visible = true;
        snapCursorToMouse();
        document.body.classList.add("has-custom-cursor");
      } else if (frame === null) {
        frame = requestAnimationFrame(animateCursor);
      }
    }

    document.addEventListener("pointerover", trackPointer, true);
    document.addEventListener("pointermove", trackPointer, true);
    document.addEventListener("pointerdown", trackPointer, true);
    document.addEventListener("pointercancel", hideCursor, true);
    document.addEventListener("pointerout", function (event) {
      if (!event.relatedTarget) hideCursor();
    }, true);
    window.addEventListener("blur", hideCursor);
    document.addEventListener("visibilitychange", hideCursor);
    cursorPreference.addEventListener("change", hideCursor);
  }

  function initTypeWriter() {
    var el = document.getElementById("typedText");
    if (!el || reducedMotion) {
      if (el) el.textContent = el.dataset.texts.split("||")[0];
      return;
    }

    var texts = (el.getAttribute("data-texts") || "鱼栋一").split("||");
    var textIndex = 0;
    var charIndex = 0;
    var deleting = false;

    function tick() {
      var current = texts[textIndex] || "";
      if (deleting) {
        charIndex -= 1;
        el.textContent = current.substring(0, charIndex);
        if (charIndex === 0) {
          deleting = false;
          textIndex = (textIndex + 1) % texts.length;
          setTimeout(tick, 400);
          return;
        }
        setTimeout(tick, 35);
        return;
      }

      charIndex += 1;
      el.textContent = current.substring(0, charIndex);
      if (charIndex === current.length) {
        setTimeout(function () {
          deleting = true;
          tick();
        }, 2000);
        return;
      }
      setTimeout(tick, 75);
    }

    tick();
  }

  function initScrollReveal() {
    var sections = document.querySelectorAll(".section");
    if (!sections.length || !("IntersectionObserver" in window)) {
      sections.forEach(function (s) { s.classList.add("visible"); });
      return;
    }

    var observer = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            entry.target.classList.add("visible");
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12 }
    );

    sections.forEach(function (section) {
      observer.observe(section);
    });
  }

  function initTheme() {
    var root = document.documentElement;
    var toggle = document.querySelector(".theme-toggle");
    var meta = document.getElementById("themeColorMeta");

    function applyTheme(theme) {
      var next = theme === "light" ? "light" : "dark";
      root.setAttribute("data-theme", next);
      try {
        localStorage.setItem("site-theme", next);
      } catch (error) {
        /* private browsing may block storage */
      }
      if (meta) {
        meta.setAttribute("content", next === "light" ? "#ffffff" : "#0a0a0a");
      }
      if (toggle) {
        toggle.setAttribute("aria-pressed", next === "light" ? "true" : "false");
      }
    }

    if (toggle) {
      toggle.addEventListener("click", function () {
        var current = root.getAttribute("data-theme") === "light" ? "light" : "dark";
        applyTheme(current === "light" ? "dark" : "light");
        var links = document.getElementById("navLinks");
        var navToggle = document.querySelector(".nav-toggle");
        if (links) links.classList.remove("is-open");
        if (navToggle) navToggle.setAttribute("aria-expanded", "false");
      });
    }

    applyTheme(root.getAttribute("data-theme") || "light");
  }

  function isEditableTarget(target) {
    if (!target || !target.closest) return false;
    return Boolean(
      target.closest("input, textarea, select, [contenteditable='true'], [contenteditable='']")
    );
  }

  function initWeChatCopy() {
    const button = document.querySelector(".wechat-copy");
    if (!button) return;
    const manual = button.parentElement.querySelector(".wechat-manual");
    const field = manual.querySelector("input");
    const toast = document.createElement("div");
    toast.className = "contact-toast";
    toast.setAttribute("role", "status");
    document.body.append(toast);
    manual.hidden = true;
    button.hidden = false;
    let timer;

    function notify(message) {
      clearTimeout(timer);
      toast.textContent = message;
      timer = setTimeout(() => { toast.textContent = ""; }, 2400);
    }

    function selectAccount() {
      button.hidden = true;
      manual.hidden = false;
      field.focus({preventScroll: true});
      field.select();
    }

    button.addEventListener("click", async () => {
      try {
        if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(field.value);
        } else {
          selectAccount();
          if (!document.execCommand("copy")) throw new Error("Copy unavailable");
          manual.hidden = true;
          button.hidden = false;
          button.focus({preventScroll: true});
        }
        notify("已经复制到剪切板了");
      } catch {
        selectAccount();
        notify("请手动复制微信号");
      }
    });
  }

  function initNoSelect() {
    if (document.body.classList.contains("is-reader")) return;
    var app = document.getElementById("app");
    if (!app) return;

    app.addEventListener("selectstart", function (event) {
      if (isEditableTarget(event.target)) return;
      event.preventDefault();
    });

    app.addEventListener("copy", function (event) {
      if (isEditableTarget(event.target)) return;
      event.preventDefault();
    });

    app.addEventListener("cut", function (event) {
      if (isEditableTarget(event.target)) return;
      event.preventDefault();
    });
  }

  document.addEventListener("DOMContentLoaded", function () {
    initTheme();
    initNav();
    initPageNavigation();
    prepareChapters();
    initNoSelect();
    initWeChatCopy();
    initCustomCursor();
    initTypeWriter();
    initScrollReveal();
  });
})();
