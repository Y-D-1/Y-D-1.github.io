(function () {
  "use strict";

  var reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function initPageNavigation() {
    if (!window.fetch || !window.AbortController || !/^https?:$/.test(location.protocol)) return;
    let visit;

    function destination(event) {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey ||
          event.shiftKey || event.altKey) return;
      const link = event.target.closest("a[href]");
      if (!(link instanceof HTMLAnchorElement) || link.hasAttribute("download") ||
          (link.target && link.target !== "_self") || link.origin !== location.origin) return;
      const url = new URL(link.href);
      const page = url.pathname;
      if (page !== "/" && !(page.startsWith("/notes/") && (page.endsWith("/") || page.endsWith(".html")))) return;
      if (url.pathname === location.pathname && url.search === location.search) return;
      return url;
    }

    async function prepare(url, signal) {
      // Warm the normal HTTP cache, keeping the browser in charge of history and scripts.
      const options = {signal, mode: "same-origin"};
      const response = await fetch(url, options);
      if (!response.ok || !response.headers.get("content-type")?.includes("text/html")) return;
      const html = await response.text();
      const head = new DOMParser().parseFromString(html.split("</head>", 1)[0], "text/html");
      const fontHint = 'link[rel="preload"][as="font"][href]';
      const selector = fontHint + ', link[rel="stylesheet"][href], script[src]';
      const source = node => node.getAttribute("href") || node.getAttribute("src");
      const loaded = new Set(Array.from(document.head.querySelectorAll(selector), source));
      const assets = new Map();
      // Reuse the destination's font hints for in-site navigation as well as direct visits.
      for (const node of head.querySelectorAll(selector)) {
        const path = source(node);
        if (path?.startsWith("/assets/") && !loaded.has(path)) {
          assets.set(path, node.matches(fontHint) ? "high" : "auto");
        }
      }
      if (html.includes("<math") && !window.MathJax && !navigator.connection?.saveData) {
        assets.set("/assets/mathjax/mml-chtml.js", "auto");
      }
      if (url.pathname === "/") assets.set("/images/image.jpg", "auto");
      await Promise.allSettled([...assets].map(async ([path, priority]) =>
        (await fetch(path, {...options, priority})).arrayBuffer()));
    }

    function cancel() {
      document.documentElement.classList.remove("page-loading");
      if (!visit) return;
      clearTimeout(visit.timeout);
      visit.controller.abort();
      visit = null;
    }

    document.addEventListener("click", event => {
      const url = destination(event);
      if (!url) {
        if (event.target.closest("a[href]")) cancel();
        return;
      }
      event.preventDefault();
      if (visit?.url.href === url.href) return;
      cancel();
      const current = visit = {url, controller: new AbortController()};
      document.documentElement.classList.add("page-loading");
      function open() {
        if (visit !== current) return;
        visit = null;
        clearTimeout(current.timeout);
        location.assign(url.href);
      }
      // A failed or slow preload must never prevent ordinary navigation.
      current.timeout = setTimeout(open, 3500);
      prepare(url, current.controller.signal).then(open, open);
    });
    window.addEventListener("keydown", event => { if (event.key === "Escape") cancel(); });
    for (const name of ["pagehide", "popstate", "hashchange"]) window.addEventListener(name, cancel);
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
      cursor.style.left = ringX + "px";
      cursor.style.top = ringY + "px";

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
      ringX += (mouseX - ringX) * 0.38;
      ringY += (mouseY - ringY) * 0.38;

      var targetOffsetX = mouseX - ringX;
      var targetOffsetY = mouseY - ringY;
      dotOffsetX += (targetOffsetX - dotOffsetX) * 0.58;
      dotOffsetY += (targetOffsetY - dotOffsetY) * 0.58;

      var offset = clampDotOffset(dotOffsetX, dotOffsetY);
      dotOffsetX = offset.x;
      dotOffsetY = offset.y;

      applyCursorPosition();
      frame = requestAnimationFrame(animateCursor);
    }

    function hideCursor() {
      if (frame === null) return;
      cancelAnimationFrame(frame);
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
      if (frame === null) {
        snapCursorToMouse();
        document.body.classList.add("has-custom-cursor");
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

  function getTheme() {
    return document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark";
  }

  var PARTICLE_PER_CLICK = 1;
  var PARTICLE_MAX = { light: 72, dark: 64 };
  var particleVanishLoopRunning = false;

  function getParticleMax(theme) {
    return theme === "light" ? PARTICLE_MAX.light : PARTICLE_MAX.dark;
  }

  function particleEdgeDistance(particle, width, height) {
    return Math.min(particle.x, particle.y, width - particle.x, height - particle.y);
  }

  function startParticleVanishLoop() {
    if (particleVanishLoopRunning) return;
    particleVanishLoopRunning = true;

    function tick() {
      var pJS = window.pJSDom && window.pJSDom[0] && window.pJSDom[0].pJS;
      if (!pJS || !pJS.particles || !Array.isArray(pJS.particles.array)) {
        particleVanishLoopRunning = false;
        return;
      }

      var stillVanishing = false;
      var particles = pJS.particles.array;

      for (var i = particles.length - 1; i >= 0; i -= 1) {
        var particle = particles[i];
        if (!particle.__vanishing) continue;

        stillVanishing = true;
        particle.opacity = Math.max(0, particle.opacity - 0.045);
        if (particle.opacity <= 0.02) {
          particles.splice(i, 1);
        }
      }

      if (stillVanishing) {
        requestAnimationFrame(tick);
      } else {
        particleVanishLoopRunning = false;
      }
    }

    requestAnimationFrame(tick);
  }

  function vanishEdgeParticles(pJS, count) {
    if (!count || !pJS.particles || !Array.isArray(pJS.particles.array)) return;

    var width = pJS.canvas.w;
    var height = pJS.canvas.h;
    var candidates = pJS.particles.array.filter(function (particle) {
      return !particle.__vanishing;
    });

    candidates.sort(function (a, b) {
      return particleEdgeDistance(a, width, height) - particleEdgeDistance(b, width, height);
    });

    for (var i = 0; i < count && i < candidates.length; i += 1) {
      candidates[i].__vanishing = true;
    }

    if (count > 0) {
      startParticleVanishLoop();
    }
  }

  function trimParticlesToMax(pJS, max) {
    if (!pJS.particles || !Array.isArray(pJS.particles.array)) return;
    var activeCount = pJS.particles.array.filter(function (particle) {
      return !particle.__vanishing;
    }).length;
    var excess = activeCount - max;
    if (excess > 0) {
      vanishEdgeParticles(pJS, excess);
    }
  }

  function bindParticleClickLimit(pJS) {
    if (!pJS || pJS.__clickCapBound || !pJS.fn || !pJS.fn.modes || !pJS.fn.modes.pushParticles) return;
    pJS.__clickCapBound = true;

    var originalPush = pJS.fn.modes.pushParticles;
    pJS.fn.modes.pushParticles = function (count, position) {
      originalPush.call(this, count, position);
      trimParticlesToMax(pJS, getParticleMax(getTheme()));
    };
  }

  function particlesConfig(theme) {
    var isLight = theme === "light";
    return {
      particles: {
        number: { value: isLight ? 72 : 64, density: { enable: true, value_area: 900 } },
        color: { value: isLight ? ["#57606a", "#6e7781", "#424a53"] : ["#8a8a8a", "#6b6b6b", "#a3a3a3"] },
        shape: { type: "circle" },
        opacity: { value: isLight ? 0.68 : 0.45, random: true },
        size: { value: isLight ? 2.4 : 2.5, random: true },
        line_linked: {
          enable: true,
          distance: 140,
          color: isLight ? "#6e7781" : "#8a8a8a",
          opacity: isLight ? 0.38 : 0.28,
          width: 1
        },
        move: {
          enable: true,
          speed: isLight ? 1.5 : 1.8,
          direction: "none",
          out_mode: "out"
        }
      },
      interactivity: {
        detect_on: "window",
        events: {
          onhover: { enable: true, mode: "repulse" },
          onclick: { enable: true, mode: "push" },
          resize: true
        },
        modes: {
          repulse: { distance: isLight ? 90 : 100, duration: 0.35 },
          push: { particles_nb: PARTICLE_PER_CLICK }
        }
      },
      retina_detect: true
    };
  }

  function ensureParticles(theme) {
    if (reducedMotion || !document.getElementById("particles-js") || !window.particlesJS) return;

    if (!window.pJSDom || !Array.isArray(window.pJSDom) || !window.pJSDom.length || !window.pJSDom[0].pJS) {
      if (!Array.isArray(window.pJSDom)) {
        window.pJSDom = [];
      }
      window.particlesJS("particles-js", particlesConfig(theme));
      if (window.pJSDom && window.pJSDom[0] && window.pJSDom[0].pJS) {
        bindParticleClickLimit(window.pJSDom[0].pJS);
        trimParticlesToMax(window.pJSDom[0].pJS, getParticleMax(theme));
      }
      return;
    }

    bindParticleClickLimit(window.pJSDom[0].pJS);
    syncParticleTheme(theme);
  }

  function syncParticleTheme(theme) {
    if (!window.pJSDom || !window.pJSDom.length || !window.pJSDom[0].pJS || typeof hexToRgb !== "function") {
      ensureParticles(theme);
      return;
    }

    var pJS = window.pJSDom[0].pJS;
    var config = particlesConfig(theme);
    var colors = config.particles.color.value;

    pJS.particles.color.value = colors;
    pJS.particles.opacity.value = config.particles.opacity.value;
    pJS.particles.line_linked.color = config.particles.line_linked.color;
    pJS.particles.line_linked.opacity = config.particles.line_linked.opacity;

    for (var i = 0; i < pJS.particles.array.length; i += 1) {
      if (pJS.particles.array[i].__vanishing) continue;
      pJS.particles.array[i].color.rgb = hexToRgb(colors[i % colors.length]);
      pJS.particles.array[i].opacity = config.particles.opacity.value;
    }

    trimParticlesToMax(pJS, getParticleMax(theme));
  }

  function initParticles() {
    if (reducedMotion || !document.getElementById("particles-js")) return;

    function boot() {
      ensureParticles(getTheme());
    }

    if (window.particlesJS) {
      boot();
    } else {
      window.addEventListener("load", boot);
    }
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

    function applyTheme(theme, options) {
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
      if (options && options.syncParticles) {
        syncParticleTheme(next);
      }
    }

    if (toggle) {
      toggle.addEventListener("click", function () {
        var current = root.getAttribute("data-theme") === "light" ? "light" : "dark";
        applyTheme(current === "light" ? "dark" : "light", { syncParticles: true });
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
    initNoSelect();
    initWeChatCopy();
    initCustomCursor();
    initTypeWriter();
    initParticles();
    initScrollReveal();
  });
})();
