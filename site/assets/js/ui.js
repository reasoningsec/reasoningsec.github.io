(function () {
  "use strict";

  var root = document.documentElement;
  var body = document.body;
  var still = root.classList.contains("still");
  var scene = window.Scene || null;

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function smooth(a, b, v) { var t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
  function pad(n, len) { var s = String(n); while (s.length < len) s = "0" + s; return s; }

  var stops = [];
  var hudSec = document.querySelector(".hud-sec");
  var hudName = document.querySelector(".hud-name");
  var hudAddr = document.querySelector(".hud-addr");
  var hudFill = document.querySelector(".hud-bar i");

  function readStop(el) {
    var shift = (el.dataset.shift || "0,0").split(",");
    return {
      el: el,
      shape: parseFloat(el.dataset.shape || "0"),
      x: parseFloat(shift[0]) || 0,
      y: parseFloat(shift[1]) || 0,
      dim: parseFloat(el.dataset.dim || "1"),
      scale: parseFloat(el.dataset.scale || "1"),
      name: el.dataset.name || "",
    };
  }

  function initStops() {
    var els = document.querySelectorAll("main [data-shape]");
    if (els.length) Array.prototype.forEach.call(els, function (el) { stops.push(readStop(el)); });
    else stops.push(readStop(body));
  }

  function onScroll() {
    var vh = window.innerHeight;
    var vw = window.innerWidth;
    var y = window.scrollY || window.pageYOffset || 0;
    var max = Math.max(1, document.documentElement.scrollHeight - vh);
    var progress = clamp(y / max, 0, 1);
    var portrait = vw / vh < 0.9;

    var a = stops[0], b = stops[0], f = 0, index = 0;
    if (stops.length > 1) {
      var mid = vh * 0.5;
      for (var i = 0; i < stops.length; i++) {
        var r = stops[i].el.getBoundingClientRect();
        stops[i].c = r.top + Math.min(r.height, vh) * 0.5;
      }
      index = 0;
      for (var j = 0; j < stops.length - 1; j++) if (mid >= stops[j + 1].c) index = j + 1;
      a = stops[index];
      b = stops[Math.min(index + 1, stops.length - 1)];
      if (a !== b) f = smooth(0.22, 0.8, (mid - a.c) / Math.max(1, b.c - a.c));
      if (mid < stops[0].c) f = 0;
    }

    var shown = f > 0.5 ? b : a;
    if (scene) {
      // With motion paused, show a still for each section without morphing.
      if (still) { a = b = shown; f = 0; }
      var shape = a.shape + (b.shape - a.shape) * f;
      var sx = a.x + (b.x - a.x) * f;
      var sy = a.y + (b.y - a.y) * f;
      var dim = a.dim + (b.dim - a.dim) * f;
      var scale = a.scale + (b.scale - a.scale) * f;
      if (portrait) { sx *= 0.12; sy = sy * 0.5 + 0.18; scale *= 0.66; dim *= 0.88; }
      // On narrow layouts the scene sits directly behind the reading column.
      if (stops.length > 1 && vw <= 960) {
        dim *= 1 - 0.85 * smooth(0, 0.9, shape);
      }
      // On reading pages the object fades back once the text begins.
      if (stops.length === 1) dim *= 1 - 0.72 * smooth(0.25, 1.1, y / vh);
      scene.set(shape, sx, sy, dim, scale);
    }

    var number = stops.length > 1 ? stops.indexOf(shown) + 1 : 1;
    if (hudSec) hudSec.textContent = pad(number, 2) + " / " + pad(stops.length, 2);
    if (hudName && hudName.textContent !== shown.name) hudName.textContent = shown.name;
    if (hudAddr) hudAddr.textContent = "0x" + pad(Math.round(y).toString(16).toUpperCase(), 6);
    if (hudFill) hudFill.style.transform = "scaleX(" + progress.toFixed(4) + ")";
  }

  var ticking = false;
  function requestScroll() {
    if (ticking) return;
    ticking = true;
    window.requestAnimationFrame(function () { ticking = false; onScroll(); });
  }

  function initMotion() {
    if (!scene) return;
    var button = document.createElement("button");
    button.className = "motion";
    button.type = "button";
    function label() {
      button.title = still ? "Play background animation" : "Pause background animation";
      button.setAttribute("aria-label", button.title);
    }
    label();
    button.addEventListener("click", function () {
      still = !still;
      root.classList.toggle("still", still);
      scene.setStill(still);
      onScroll();
      label();
      try {
        window.sessionStorage.setItem("scene-motion", still ? "paused" : "playing");
      } catch (e) { /* The control still works for this page. */ }
    });
    document.querySelector(".top").after(button);
  }

  function initClock() {
    var clocks = document.querySelectorAll("[data-clock]");
    if (!clocks.length || !window.Intl) return;
    var fmt;
    try {
      fmt = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Paris", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });
    } catch (e) { return; }
    function tick() {
      var text = "Paris " + fmt.format(new Date());
      clocks.forEach(function (el) { el.textContent = text; });
    }
    tick();
    window.setInterval(tick, 1000);
  }

  function initCopy() {
    if (!navigator.clipboard || !navigator.clipboard.writeText) return;
    Array.prototype.forEach.call(document.querySelectorAll(".code"), function (block) {
      var head = block.querySelector(".code-head");
      var pre = block.querySelector("pre");
      if (!head || !pre) return;
      var button = document.createElement("button");
      button.type = "button";
      button.className = "copy";
      button.textContent = "copy";
      button.addEventListener("click", function () {
        navigator.clipboard.writeText(pre.textContent).then(
          function () { button.textContent = "copied"; window.setTimeout(function () { button.textContent = "copy"; }, 1500); },
          function () { button.textContent = "failed"; }
        );
      });
      head.appendChild(button);
    });
  }

  initStops();
  initMotion();
  initClock();
  initCopy();
  onScroll();
  if (scene) scene.jump();
  window.addEventListener("scroll", requestScroll, { passive: true });
  window.addEventListener("resize", requestScroll);
})();
