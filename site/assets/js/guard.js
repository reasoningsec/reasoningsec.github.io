// Run before first paint to set the frame and motion classes.
(function () {
  "use strict";
  var root = document.documentElement;

  // A CSP meta tag cannot enforce frame-ancestors.
  if (window.top !== window.self) {
    root.classList.add("framed");
    try {
      window.top.location = window.self.location.href;
    } catch (e) {
      /* cross-origin parent: stay hidden */
    }
  }

  root.classList.add("js");

  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  try {
    var preference = window.sessionStorage.getItem("scene-motion");
    if (preference) reduce = preference === "paused";
  } catch (e) { /* Use the system preference when storage is disabled. */ }
  root.classList.toggle("still", reduce);
})();
