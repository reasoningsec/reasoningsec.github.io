#!/usr/bin/env node
// Validate the static files before publishing to Pages.

import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join, relative, dirname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SITE = join(ROOT, "site");
const ORIGIN = "https://reasoningsec.github.io";

const CSP =
  "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; " +
  "font-src 'self'; base-uri 'none'; form-action 'none'; " +
  "require-trusted-types-for 'script'";

const ALLOWED_EXT = new Set([
  ".html", ".css", ".js", ".svg", ".png", ".jpg", ".jpeg", ".webp", ".avif",
  ".woff2", ".txt", ".xml", ".pdf", "",
]);

const errors = [];
const fail = (file, msg) => errors.push(`${relative(ROOT, file)}: ${msg}`);

function walk(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...walk(p));
    else out.push(p);
  }
  return out;
}

function attrs(tag) {
  const map = {};
  const re = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;
  const inner = tag.replace(/^<\/?[a-zA-Z0-9]+/, "").replace(/\/?>$/, "");
  let m;
  while ((m = re.exec(inner))) map[m[1].toLowerCase()] = m[2] ?? m[3] ?? m[4] ?? "";
  return map;
}

function isExternal(url) {
  return /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(url) || url.startsWith("//");
}

function resolveInternal(file, url) {
  const clean = url.split("#")[0].split("?")[0];
  if (clean === "") return file;
  const base = clean.startsWith("/") ? join(SITE, clean) : resolve(dirname(file), clean);
  if (base !== SITE && !base.startsWith(SITE + sep)) return null;
  if (existsSync(base) && statSync(base).isDirectory()) return join(base, "index.html");
  return base;
}

const files = walk(SITE);

// Only expected file types are published.
for (const f of files) {
  const name = f.split(sep).pop();
  const ext = name.includes(".") ? name.slice(name.lastIndexOf(".")) : "";
  if (name === ".nojekyll") continue;
  if (!ALLOWED_EXT.has(ext.toLowerCase())) fail(f, `unexpected file type "${ext}"`);
}

// Per-page checks.
const pages = files.filter((f) => f.endsWith(".html"));
for (const file of pages) {
  const raw = readFileSync(file, "utf8");
  const html = raw.replace(/<!--[\s\S]*?-->/g, "");

  const cspTags = [...html.matchAll(/<meta\b[^>]*http-equiv\s*=\s*["']?Content-Security-Policy["']?[^>]*>/gi)];
  if (cspTags.length !== 1) fail(file, `expected exactly one CSP <meta>, found ${cspTags.length}`);
  else if (attrs(cspTags[0][0]).content !== CSP) fail(file, "CSP differs from the baseline in tools/check.mjs");

  const headStart = html.indexOf("<head>");
  const cspAt = cspTags[0] ? cspTags[0].index : -1;
  const firstLoad = html.search(/<(script|link|style)\b/i);
  if (cspAt === -1 || headStart === -1 || (firstLoad !== -1 && firstLoad < cspAt)) {
    fail(file, "the CSP <meta> must come before any <script>, <link> or <style>");
  }

  if (!/<meta\s+name="referrer"\s+content="no-referrer">/i.test(html)) fail(file, 'missing <meta name="referrer" content="no-referrer">');
  if (!/^<!doctype html>/i.test(raw)) fail(file, "missing <!doctype html>");
  if (/http:\/\//i.test(html.replace(/xmlns="http:\/\/www\.w3\.org\/[^"]*"/g, ""))) fail(file, "contains an http:// URL");

  for (const banned of ["base", "iframe", "frame", "object", "embed", "form", "style", "applet"]) {
    if (new RegExp(`<${banned}\\b`, "i").test(html)) fail(file, `<${banned}> is not allowed`);
  }

  for (const m of html.matchAll(/<[a-zA-Z][^>]*>/g)) {
    const tag = m[0];
    const name = tag.match(/^<([a-zA-Z0-9]+)/)[1].toLowerCase();
    const a = attrs(tag);

    for (const key of Object.keys(a)) {
      if (/^on[a-z]+$/.test(key)) fail(file, `inline event handler "${key}" on <${name}>`);
      if (key === "style") fail(file, `inline style attribute on <${name}>`);
      if (key === "srcdoc") fail(file, `srcdoc attribute on <${name}>`);
    }
    for (const key of ["href", "src", "action", "formaction", "poster", "data"]) {
      if (a[key] && /^\s*(javascript|data|vbscript):/i.test(a[key])) fail(file, `${key}="${a[key].slice(0, 30)}" uses a forbidden scheme`);
    }

    if (name === "script") {
      if (!a.src) fail(file, "inline <script> is not allowed");
      else if (isExternal(a.src)) fail(file, `script loaded from another origin: ${a.src}`);
      else if (!existsSync(resolveInternal(file, a.src) ?? "")) fail(file, `script not found: ${a.src}`);
    }

    if (["img", "source", "video", "audio", "track"].includes(name)) {
      for (const key of ["src", "srcset", "poster"]) {
        if (!a[key]) continue;
        for (const part of a[key].split(",")) {
          const url = part.trim().split(/\s+/)[0];
          if (isExternal(url)) fail(file, `<${name}> loads from another origin: ${url}`);
          else if (!existsSync(resolveInternal(file, url) ?? "")) fail(file, `<${name}> file not found: ${url}`);
        }
      }
      if (name === "img" && a.alt === undefined) fail(file, "<img> without alt");
    }

    if (name === "link" && a.href) {
      const rel = (a.rel || "").toLowerCase();
      if (isExternal(a.href)) fail(file, `<link rel="${rel}"> points at another origin: ${a.href}`);
      else if (!existsSync(resolveInternal(file, a.href) ?? "")) fail(file, `<link> target not found: ${a.href}`);
    }

    if (name === "a" && a.href !== undefined) {
      if (isExternal(a.href)) {
        if (!a.href.startsWith("https://")) fail(file, `external link is not https: ${a.href}`);
        const rel = (a.rel || "").split(/\s+/);
        if (!rel.includes("noopener") || !rel.includes("noreferrer")) fail(file, `external link without rel="noopener noreferrer": ${a.href}`);
      } else {
        const target = resolveInternal(file, a.href);
        if (!target || !existsSync(target)) fail(file, `broken internal link: ${a.href}`);
      }
    }
  }
}

// JavaScript baseline: no dynamic code, no HTML sinks, no network.
for (const file of files.filter((f) => f.endsWith(".js"))) {
  const js = readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
  const banned = [
    [/\beval\s*\(/, "eval()"],
    [/\bnew\s+Function\b/, "new Function"],
    [/\.(innerHTML|outerHTML)\b/, "innerHTML/outerHTML"],
    [/\binsertAdjacentHTML\b/, "insertAdjacentHTML"],
    [/\bdocument\.write/, "document.write"],
    [/\b(fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon|importScripts)\b/, "network API"],
    [/\bimport\s*\(/, "dynamic import"],
    [/https?:\/\//, "hard-coded URL"],
  ];
  for (const [re, what] of banned) if (re.test(js)) fail(file, `${what} is not allowed`);
}

// CSS baseline: no remote imports or remote url().
for (const file of files.filter((f) => f.endsWith(".css"))) {
  const css = readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  if (/@import/i.test(css)) fail(file, "@import is not allowed");
  for (const m of css.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/g)) {
    if (isExternal(m[1])) fail(file, `remote url(): ${m[1]}`);
    else if (!existsSync(resolve(dirname(file), m[1]))) fail(file, `url() target not found: ${m[1]}`);
  }
}

// Conference articles appear in both Writing and Talks.
const writingIndex = readFileSync(join(SITE, "writing", "index.html"), "utf8");
const feedFile = join(SITE, "feed.xml");
const feed = existsSync(feedFile) ? readFileSync(feedFile, "utf8") : "";
if (!feed) fail(feedFile, "feed.xml is missing");
for (const section of ["writing", "talks"]) {
  const dir = join(SITE, section);
  if (!existsSync(dir)) continue;
  const index = section === "writing" ? writingIndex : readFileSync(join(dir, "index.html"), "utf8");
  for (const slug of readdirSync(dir)) {
    if (!statSync(join(dir, slug)).isDirectory()) continue;
    const page = join(dir, slug, "index.html");
    if (!existsSync(page)) { fail(join(dir, slug), "directory without index.html"); continue; }
    if (!index.includes(`href="${slug}/"`)) fail(page, `not linked from ${section}/index.html`);
    if (section === "talks" && !writingIndex.includes(`href="../talks/${slug}/"`)) {
      fail(page, "not linked from writing/index.html");
    }
    if (!feed.includes(`${ORIGIN}/${section}/${slug}/`)) fail(page, "not listed in feed.xml");
  }
}

// security.txt exists and has not expired.
const sec = join(SITE, ".well-known", "security.txt");
if (!existsSync(sec)) fail(sec, "security.txt is missing");
else {
  const m = readFileSync(sec, "utf8").match(/^Expires:\s*(.+)$/m);
  if (!m || Number.isNaN(Date.parse(m[1]))) fail(sec, "missing or invalid Expires");
  else if (Date.parse(m[1]) < Date.now()) fail(sec, "Expires date has passed, renew it");
}
if (!existsSync(join(SITE, ".nojekyll"))) fail(join(SITE, ".nojekyll"), "missing (.well-known would not be published)");

if (errors.length) {
  console.error(`check failed: ${errors.length} problem(s)\n`);
  for (const e of errors) console.error("  - " + e);
  process.exit(1);
}
console.log(`check passed: ${pages.length} pages, ${files.length} files`);
