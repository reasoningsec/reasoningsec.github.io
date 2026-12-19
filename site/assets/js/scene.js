// WebGL point cloud. ui.js sets the target shape and camera offset on scroll.
(function () {
  "use strict";

  var canvas = document.querySelector(".scene");
  if (!canvas) return;

  var root = document.documentElement;
  var still = root.classList.contains("still");
  var gl = null;
  try {
    gl = canvas.getContext("webgl", { antialias: false, alpha: true, premultipliedAlpha: false, powerPreference: "high-performance" });
  } catch (e) {
    gl = null;
  }
  if (!gl) {
    root.classList.add("no-gl");
    return;
  }

  var SHAPES = ["box", "slabs", "field", "globe", "ring"];
  var small = Math.min(window.innerWidth, window.innerHeight) < 700;
  var COUNT = small ? 42000 : 110000;

  // Use a fixed seed to keep particle positions stable across page loads.
  var seed = 0x2f6e2b1;
  function rnd() {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    var t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  var box = new Float32Array(COUNT * 3);
  var slabs = new Float32Array(COUNT * 3);
  var field = new Float32Array(COUNT * 3);
  var globe = new Float32Array(COUNT * 3);
  var ring = new Float32Array(COUNT * 3);
  var misc = new Float32Array(COUNT * 4); // delay, size, tint, accent

  var H = 0.82; // half side of the box
  var LAYERS = 9;

  function snap(v, steps) {
    return (Math.round(((v / H) * 0.5 + 0.5) * steps) / steps - 0.5) * 2 * H;
  }

  function latLon(lat, lon, r) {
    var a = (lat * Math.PI) / 180;
    var b = (lon * Math.PI) / 180;
    return [r * Math.cos(a) * Math.sin(b), r * Math.sin(a), r * Math.cos(a) * Math.cos(b)];
  }

  // Conference locations in latitude and longitude.
  var CITIES = [
    [48.85, 2.35],
    [45.5, -73.57],
    [37.77, -122.42],
    [52.52, 13.4],
  ];
  var R = 1.08;

  function slerp(a, b, t) {
    var dot = (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (R * R);
    var om = Math.acos(Math.max(-1, Math.min(1, dot)));
    var so = Math.sin(om) || 1;
    var ka = Math.sin((1 - t) * om) / so;
    var kb = Math.sin(t * om) / so;
    return [a[0] * ka + b[0] * kb, a[1] * ka + b[1] * kb, a[2] * ka + b[2] * kb];
  }

  for (var i = 0; i < COUNT; i++) {
    var o = i * 3;
    var x, y, z;
    var accent = 0;
    var u = rnd();

    // Cube faces and circuit traces
    var layer = Math.floor(rnd() * LAYERS);
    if (u < 0.62) {
      var face = Math.floor(rnd() * 6);
      var a = (rnd() * 2 - 1) * H;
      var b = (rnd() * 2 - 1) * H;
      var k = rnd();
      if (k < 0.34) a = snap(a, 14);
      else if (k < 0.68) b = snap(b, 14);
      else if (k < 0.74) { a = snap(a, 7); b = snap(b, 7); }
      var s = face % 2 ? H : -H;
      if (face < 2) { x = s; y = a; z = b; }
      else if (face < 4) { x = a; y = s; z = b; }
      else { x = a; y = b; z = s; }
      if (k > 0.985) accent = 1;
    } else {
      // interior: the layers that only show once the box is opened
      x = (rnd() * 2 - 1) * H;
      z = (rnd() * 2 - 1) * H;
      var kk = rnd();
      if (kk < 0.45) x = snap(x, 10);
      else if (kk < 0.9) z = snap(z, 10);
      y = ((layer + 0.5) / LAYERS - 0.5) * 2 * H;
      if (kk > 0.975) accent = 1;
    }
    box[o] = x; box[o + 1] = y; box[o + 2] = z;

    // Exploded layers
    var ly = Math.min(LAYERS - 1, Math.max(0, Math.floor(((y / H) * 0.5 + 0.5) * LAYERS)));
    var centre = ((ly + 0.5) / LAYERS - 0.5) * 2 * H;
    var dir = ly % 2 ? 1 : -1;
    slabs[o] = x + dir * 0.34 * ((ly % 3) + 1) * 0.5;
    slabs[o + 1] = centre * 2.15 + (y - centre) * 0.35;
    slabs[o + 2] = z + (ly % 3 - 1) * 0.22;

    // Memory grid
    var fx = (rnd() * 2 - 1) * 3.4;
    var fz = (rnd() * 2 - 1) * 3.4;
    if (rnd() < 0.72) fz = Math.round(fz * 9) / 9;
    else fx = Math.round(fx * 5) / 5;
    field[o] = fx; field[o + 1] = -0.55; field[o + 2] = fz;

    // Globe with arcs from Paris
    var g = rnd();
    var p;
    if (g < 0.86) {
      var yy = 1 - 2 * rnd();
      var rr = Math.sqrt(1 - yy * yy);
      var th = rnd() * Math.PI * 2;
      if (rnd() < 0.45) yy = Math.round(yy * 14) / 14, rr = Math.sqrt(1 - yy * yy);
      p = [R * rr * Math.sin(th), R * yy, R * rr * Math.cos(th)];
    } else if (g < 0.95) {
      var ci = 1 + Math.floor(rnd() * 3);
      var t = rnd();
      var from = latLon(CITIES[0][0], CITIES[0][1], R);
      var to = latLon(CITIES[ci][0], CITIES[ci][1], R);
      p = slerp(from, to, t);
      var lift = 1 + Math.sin(t * Math.PI) * (ci === 3 ? 0.06 : 0.22);
      p = [p[0] * lift, p[1] * lift, p[2] * lift];
      accent = 1;
    } else {
      var c = CITIES[Math.floor(rnd() * 4)];
      var h = R * (1 + rnd() * rnd() * 0.5);
      p = latLon(c[0] + (rnd() - 0.5) * 1.2, c[1] + (rnd() - 0.5) * 1.2, h);
      accent = 1;
    }
    globe[o] = p[0]; globe[o + 1] = p[1]; globe[o + 2] = p[2];

    // Ring
    var ang = rnd() * Math.PI * 2;
    var band = rnd();
    var rad = band < 0.5 ? 1.25 + (rnd() - 0.5) * 0.03 : 0.55 + Math.pow(rnd(), 0.6) * 1.35;
    var thick = band < 0.5 ? 0.012 : 0.02 + (rnd() - 0.5) * 0.05;
    ring[o] = Math.cos(ang) * rad;
    ring[o + 1] = thick + Math.sin(ang * 6 + rad * 8) * 0.03;
    ring[o + 2] = Math.sin(ang) * rad;

    var m = i * 4;
    misc[m] = rnd();
    misc[m + 1] = 0.45 + rnd() * rnd() * 1.6;
    misc[m + 2] = rnd();
    misc[m + 3] = accent;
  }

  var VERT = [
    "precision highp float;",
    "attribute vec3 aBox, aSlabs, aField, aGlobe, aRing;",
    "attribute vec4 aMisc;",
    "uniform float uP, uTime, uAspect, uScale, uSize, uDim;",
    "uniform vec2 uShift, uMouse, uTilt;",
    "varying float vAlpha;",
    "varying vec3 vColor;",
    "mat2 rot(float a){ float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }",
    "void main(){",
    "  float k = floor(uP);",
    "  float f = uP - k;",
    "  float g = clamp(f * 1.55 - aMisc.x * 0.55, 0.0, 1.0);",
    "  g = g * g * (3.0 - 2.0 * g);",
    "  float q = k + g;",
    "  float w0 = max(0.0, 1.0 - abs(q));",
    "  float w1 = max(0.0, 1.0 - abs(q - 1.0));",
    "  float w2 = max(0.0, 1.0 - abs(q - 2.0));",
    "  float w3 = max(0.0, 1.0 - abs(q - 3.0));",
    "  float w4 = max(0.0, 1.0 - abs(q - 4.0));",
    "  vec3 field = aField;",
    "  field.y += sin(field.x * 1.7 + uTime * 0.6) * 0.12 + sin(field.z * 2.3 - uTime * 0.45) * 0.1;",
    "  vec3 ring = aRing;",
    "  ring.xz = rot(uTime * 0.12 * (0.4 + aMisc.z)) * ring.xz;",
    "  ring.yz = rot(-1.05) * ring.yz;",
    "  ring.xy = rot(0.35) * ring.xy;",
    "  vec3 globe = aGlobe;",
    "  globe.xz = rot(uTime * 0.07 + 0.5) * globe.xz;",
    "  globe.xy = rot(0.3) * globe.xy;",
    "  vec3 solid = aBox * w0 + aSlabs * w1;",
    "  solid.xz = rot(uTime * 0.11 + 0.6) * solid.xz;",
    "  solid.yz = rot(0.42) * solid.yz;",
    "  vec3 fld = field;",
    "  fld.yz = rot(0.5) * fld.yz;",
    "  vec3 pos = solid + fld * w2 + globe * w3 + ring * w4;",
    // turbulence while travelling between two shapes
    "  float moving = sin(g * 3.14159);",
    "  vec3 n = vec3(sin(pos.y * 3.1 + aMisc.z * 6.28 + uTime * 0.5), cos(pos.z * 2.7 + aMisc.x * 6.28), sin(pos.x * 3.3 + uTime * 0.4));",
    "  pos += n * moving * 0.55;",
    "  pos.xz = rot(uTilt.x) * pos.xz;",
    "  pos.yz = rot(uTilt.y) * pos.yz;",
    "  pos *= uScale;",
    "  float cam = 4.4;",
    "  float depth = cam - pos.z;",
    "  float persp = 2.1 / depth;",
    "  vec2 clip = vec2(pos.x * persp / uAspect, pos.y * persp) + uShift;",
    // the pointer pushes the points away
    "  vec2 d = clip - uMouse;",
    "  d.x *= uAspect;",
    "  float dist = length(d);",
    "  float push = smoothstep(0.42, 0.0, dist);",
    "  vec2 away = normalize(d + vec2(0.0001)) * push * 0.16;",
    "  away.x /= uAspect;",
    "  clip += away;",
    "  gl_Position = vec4(clip, 0.0, 1.0);",
    "  gl_PointSize = max(1.0, uSize * aMisc.y * persp * (1.0 + push * 1.6));",
    "  float fog = clamp(1.25 - (depth - 2.6) * 0.34, 0.12, 1.0);",
    "  vec3 ice = mix(vec3(0.55, 0.68, 0.86), vec3(0.93, 0.97, 1.0), aMisc.z);",
    "  vec3 hot = vec3(1.0, 0.263, 0.149);",
    "  vColor = mix(ice, hot, aMisc.w);",
    "  vAlpha = fog * uDim * mix(0.62, 1.0, aMisc.w) * (1.0 + push * 1.2);",
    "}",
  ].join("\n");

  var FRAG = [
    "precision mediump float;",
    "varying float vAlpha;",
    "varying vec3 vColor;",
    "void main(){",
    "  vec2 c = gl_PointCoord - 0.5;",
    "  float a = smoothstep(0.5, 0.15, length(c));",
    "  gl_FragColor = vec4(vColor, a * vAlpha);",
    "}",
  ].join("\n");

  function compile(type, src) {
    var sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) return null;
    return sh;
  }

  var vs = compile(gl.VERTEX_SHADER, VERT);
  var fs = compile(gl.FRAGMENT_SHADER, FRAG);
  var prog = gl.createProgram();
  if (!vs || !fs) {
    root.classList.add("no-gl");
    return;
  }
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    root.classList.add("no-gl");
    return;
  }
  gl.useProgram(prog);

  function attrib(name, data, size) {
    var loc = gl.getAttribLocation(prog, name);
    if (loc < 0) return;
    var buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
  }
  attrib("aBox", box, 3);
  attrib("aSlabs", slabs, 3);
  attrib("aField", field, 3);
  attrib("aGlobe", globe, 3);
  attrib("aRing", ring, 3);
  attrib("aMisc", misc, 4);

  var U = {};
  ["uP", "uTime", "uAspect", "uScale", "uSize", "uDim", "uShift", "uMouse", "uTilt"].forEach(function (n) {
    U[n] = gl.getUniformLocation(prog, n);
  });

  gl.disable(gl.DEPTH_TEST);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
  gl.clearColor(0, 0, 0, 0);

  var state = {
    target: 0, p: 0,
    shiftX: 0, shiftY: 0, tShiftX: 0, tShiftY: 0,
    dim: 0, tDim: 1,
    scale: 1, tScale: 1,
    mx: 9, my: 9, tmx: 9, tmy: 9,
    tiltX: 0, tiltY: 0,
  };
  var width = 0, height = 0, dpr = 1, aspect = 1;

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    canvas.width = Math.max(1, Math.round(width * dpr));
    canvas.height = Math.max(1, Math.round(height * dpr));
    aspect = width / Math.max(1, height);
    gl.viewport(0, 0, canvas.width, canvas.height);
  }

  var running = false;
  var frameId;
  var last = 0;
  var clock = 0;

  function frame(now) {
    if (!running) return;
    var dt = Math.min(0.05, (now - last) / 1000 || 0.016);
    last = now;
    clock += dt;
    var ease = 1 - Math.pow(0.0018, dt);
    var slow = 1 - Math.pow(0.02, dt);

    state.p += (state.target - state.p) * ease;
    state.shiftX += (state.tShiftX - state.shiftX) * slow;
    state.shiftY += (state.tShiftY - state.shiftY) * slow;
    state.dim += (state.tDim - state.dim) * slow;
    state.scale += (state.tScale - state.scale) * slow;
    state.mx += (state.tmx - state.mx) * ease;
    state.my += (state.tmy - state.my) * ease;
    var tx = Math.abs(state.tmx) < 2 ? state.tmx * 0.22 : 0;
    var ty = Math.abs(state.tmy) < 2 ? -state.tmy * 0.14 : 0;
    state.tiltX += (tx - state.tiltX) * slow;
    state.tiltY += (ty - state.tiltY) * slow;

    draw();
    frameId = window.requestAnimationFrame(frame);
  }

  function draw() {
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform1f(U.uP, Math.max(0, Math.min(SHAPES.length - 1, state.p)));
    gl.uniform1f(U.uTime, clock);
    gl.uniform1f(U.uAspect, aspect);
    gl.uniform1f(U.uScale, state.scale);
    gl.uniform1f(U.uSize, (small ? 4.2 : 5.2) * dpr * (height / 900));
    gl.uniform1f(U.uDim, state.dim);
    gl.uniform2f(U.uShift, state.shiftX, state.shiftY);
    gl.uniform2f(U.uMouse, state.mx, state.my);
    gl.uniform2f(U.uTilt, state.tiltX, state.tiltY);
    gl.drawArrays(gl.POINTS, 0, COUNT);
  }

  function start() {
    if (running || still) return;
    running = true;
    last = window.performance.now();
    frameId = window.requestAnimationFrame(frame);
  }
  function stop() {
    window.cancelAnimationFrame(frameId);
    running = false;
  }

  window.addEventListener("resize", function () {
    resize();
    if (still) draw();
  });
  document.addEventListener("visibilitychange", function () {
    if (document.hidden) stop();
    else start();
  });
  window.addEventListener("pointermove", function (e) {
    if (e.pointerType === "touch") return;
    state.tmx = (e.clientX / Math.max(1, width)) * 2 - 1;
    state.tmy = -((e.clientY / Math.max(1, height)) * 2 - 1);
  }, { passive: true });
  document.addEventListener("pointerleave", function () {
    state.tmx = 9;
    state.tmy = 9;
  });
  canvas.addEventListener("webglcontextlost", function (e) {
    e.preventDefault();
    stop();
    root.classList.add("no-gl");
  });

  resize();

  window.Scene = {
    shapes: SHAPES,
    setStill: function (paused) {
      still = paused;
      if (still) stop();
      else start();
    },
    // Fractional shape indices interpolate between adjacent shapes. Offsets use clip space.
    set: function (p, shiftX, shiftY, dim, scale) {
      state.target = p;
      state.tShiftX = shiftX;
      state.tShiftY = shiftY;
      state.tDim = dim;
      state.tScale = scale;
      if (still) {
        state.p = p; state.shiftX = shiftX; state.shiftY = shiftY; state.dim = dim; state.scale = scale;
        draw();
      }
    },
    jump: function () {
      state.dim = state.tDim;
      state.p = state.target;
      state.shiftX = state.tShiftX;
      state.shiftY = state.tShiftY;
      state.scale = state.tScale;
    },
  };

  root.classList.add("gl");
  start();
})();
