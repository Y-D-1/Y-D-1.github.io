(() => {
  "use strict";

  // Run independently of the navigation and the reader.
  function start() {
    const host = document.getElementById("particles-js");
    if (!host) return;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    canvas.style.cssText = "display:block;width:100%;height:100%";

    const light = {dots: ["#57606a", "#6e7781", "#424a53"], line: "#6e7781",
      opacity: .68, strength: .38, speed: 45, cap: 72, radius: 90};
    const dark = {dots: ["#8a8a8a", "#6b6b6b", "#a3a3a3"], line: "#8a8a8a",
      opacity: .45, strength: .28, speed: 54, cap: 64, radius: 100};
    const dots = [];
    let width, height, theme, pointer, frame, last = 0, activeUntil = 0;

    function add(x, y) {
      dots.push({x, y, vx: Math.random() - .5, vy: Math.random() - .5,
        radius: 2.5 * Math.random(), tint: Math.floor(Math.random() * 3),
        alpha: Math.random(), fading: false});
    }

    function resize() {
      const oldW = width, oldH = height;
      width = Math.max(1, host.clientWidth);
      height = Math.max(1, host.clientHeight);
      // Bound the backing store on high-DPI phones and large displays.
      const scale = Math.min(devicePixelRatio, 2, Math.sqrt(2400000 / (width * height)));
      canvas.width = Math.round(width * scale);
      canvas.height = Math.round(height * scale);
      ctx.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
      for (const dot of dots) {
        dot.x *= width / oldW;
        dot.y *= height / oldH;
      }
      const count = Math.min(theme.cap, Math.ceil(theme.cap * width * height / 900000));
      if (dots.length > count) dots.length = count;
      while (dots.length < count) add(Math.random() * width, Math.random() * height);
    }

    function draw(now) {
      frame = requestAnimationFrame(draw);
      const elapsed = now - last;
      if (elapsed < 1000 / (now < activeUntil ? 60 : 30) - 1) return;
      last = now;
      const dt = Math.min(elapsed, 55) / 1000;
      ctx.clearRect(0, 0, width, height);
      ctx.strokeStyle = theme.line;
      for (let i = dots.length - 1; i >= 0; i--) {
        const p = dots[i];
        if (p.fading && (p.alpha -= dt * 3) <= 0) {
          dots.splice(i, 1);
          continue;
        }
        p.x += p.vx * theme.speed * dt;
        p.y += p.vy * theme.speed * dt;
        if (pointer) {
          const x = p.x - pointer.x, y = p.y - pointer.y;
          const d = Math.sqrt(x * x + y * y);
          if (d && d < theme.radius) {
            const step = Math.min(180 * dt, theme.radius - d) / d;
            p.x += x * step;
            p.y += y * step;
          }
        }
        if (p.x < -3 || p.x > width + 3) p.x = p.x < 0 ? width : 0;
        if (p.y < -3 || p.y > height + 3) p.y = p.y < 0 ? height : 0;
        for (let j = i + 1; j < dots.length; j++) {
          const q = dots[j];
          const distance2 = (p.x - q.x) ** 2 + (p.y - q.y) ** 2;
          if (distance2 >= 140 ** 2) continue;
          ctx.globalAlpha = theme.strength * (1 - Math.sqrt(distance2) / 140);
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(q.x, q.y);
          ctx.stroke();
        }
        ctx.fillStyle = theme.dots[p.tint];
        ctx.globalAlpha = theme.opacity * p.alpha;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    function sync() {
      theme = document.documentElement.dataset.theme === "dark" ? dark : light;
      if (motion.matches || document.hidden) {
        cancelAnimationFrame(frame);
        frame = pointer = null;
        if (motion.matches) canvas.remove();
      } else {
        if (!canvas.isConnected) host.append(canvas);
        resize();
        if (!frame) frame = requestAnimationFrame(draw);
      }
    }
    window.addEventListener("pointermove", e => {
      if (frame && e.pointerType === "mouse") {
        pointer = {x: e.clientX, y: e.clientY};
        activeUntil = performance.now() + 350;
      }
    }, {passive: true});
    document.addEventListener("pointerleave", () => { pointer = null; });
    window.addEventListener("click", e => {
      if (!frame || !e.detail) return;
      if (dots.length >= theme.cap) {
        const edge = p => Math.min(p.x, p.y, width - p.x, height - p.y);
        const victim = dots.reduce((a, b) => edge(a) < edge(b) ? a : b);
        victim.fading = true;
        if (dots.length >= theme.cap + 4) dots.splice(dots.indexOf(victim), 1);
      }
      add(e.clientX, e.clientY);
      activeUntil = performance.now() + 350;
    });
    window.addEventListener("resize", () => { if (frame) resize(); });
    document.addEventListener("visibilitychange", sync);
    motion.addEventListener("change", sync);
    new MutationObserver(sync).observe(document.documentElement,
      {attributes: true, attributeFilter: ["data-theme"]});
    sync();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start, {once: true});
  else start();
})();
