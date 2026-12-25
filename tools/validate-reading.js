/*
 * validate-reading.js — reading sets of Practice (spec 14).
 *
 *   reading/read-<level>-<n>.json   version 1, kind "reading", topic null, id = file name, title, intro,
 *                                   focusTopics: 1–2 syllabus topics of the level, passage of the level's length,
 *                                   glossary with words that occur in the passage (inflected forms count),
 *                                   items <id>-01 … -09: 6 multiple-choice (kind "reading"), then 3 gap-fill, 9–12 gaps
 *   Every level has exactly 3 texts (read-<level>-1 … -3); a level without any text: STRICT_LEVELS.
 * Every item: validate-items.js. Warnings: a retelling that repeats the passage (5 words in a row, or the words around
 * a gap), because the passage stays visible and copying must not solve a gap.
 * A glossary entry may have "form": the form used in the passage, when it is far from the dictionary form.
 * Returns { texts }.
 */
"use strict";

const path = require("path");
const V = require("./validate-lib");
const I = require("./validate-items");

require("../js/exercise-logic.js");
const X = global.window.LM.exLogic;

const PER_LEVEL = 3, QUESTIONS = 6, GAP_ITEMS = 3, GAPS = [9, 12], COPY_RUN = 5;
const WORDS = { A1: [80, 120], A2: [120, 170], B1: [180, 250], B2: [250, 350], C1: [350, 450], C2: [400, 550] };
const GLOSSARY = { A1: [6, 10], A2: [6, 10], B1: [6, 10], B2: [4, 8], C1: [4, 8], C2: [4, 8] };
// false while the texts are written level by level: a level without any text is then only a warning
const STRICT_LEVELS = false;

/** Does a word of a dictionary form occur in the text in any inflected form? Same start: 60% of the word, at least 2 letters. */
function sameWord(L, lemma, token) {
  const a = L.fold(lemma), b = L.fold(token);
  if (a === b) return true;
  const n = Math.max(2, Math.ceil(a.length * 0.6));
  return b.length >= n && a.slice(0, n) === b.slice(0, n) && Math.abs(a.length - b.length) <= 5;
}

/** A glossary entry: one of its variants ("a / b", a gender tag in brackets ignored) has all its words in the text. */
function inPassage(L, entry, tokens) {
  const source = entry.form || entry.pl;
  return String(source).replace(/\([^)]*\)/g, " ").split("/").some(function (variant) {
    const ws = V.words(variant);
    return ws.length > 0 && ws.every(function (w) {
      return entry.form ? tokens.indexOf(w) !== -1 : tokens.some(function (t) { return sameWord(L, w, t); });
    });
  });
}

/** The words of a gap-fill text with the model answers in place; hints in brackets removed. marks: index of each gap's last word. */
function filled(it) {
  const out = [], marks = [];
  String(it.text || "").replace(/\([^)]*\)/g, " ").split(/(\{\{\d+\}\})/).forEach(function (part) {
    const m = /^\{\{(\d+)\}\}$/.exec(part);
    const gap = m && it.gaps && it.gaps[Number(m[1]) - 1];
    V.words(gap ? (gap.accepted || [""])[0] : part).forEach(function (w) { out.push(w); });
    if (gap) marks.push(out.length - 1);
  });
  return { words: out, marks: marks };
}

function hasRun(hay, needle) {
  return needle.length > 0 && (" " + hay.join(" ") + " ").indexOf(" " + needle.join(" ") + " ") !== -1;
}

function checkCopy(ctx, where, it, tokens) {
  const f = filled(it);
  for (let i = 0; i + COPY_RUN <= f.words.length; i++) {
    const run = f.words.slice(i, i + COPY_RUN);
    if (hasRun(tokens, run)) { ctx.warn(where, "the retelling repeats the text: " + JSON.stringify(run.join(" "))); break; }
  }
  f.marks.forEach(function (k, g) {
    const before = f.words.slice(Math.max(0, k - 2), k + 1);
    if (before.length === 3 && hasRun(tokens, before)) ctx.warn(where, "gap " + (g + 1) + " can be copied from the text: " + JSON.stringify(before.join(" ")));
  });
}

function checkText(ctx, file, level, n) {
  const rel = ctx.rel(file);
  const d = V.readJson(ctx, file);
  if (!d) return;
  const id = "read-" + level.toLowerCase() + "-" + n;
  if (d.version !== 1) ctx.err(rel, "version must be 1");
  if (d.id !== id) ctx.err(rel, "id " + d.id + " ≠ file name");
  if (d.kind !== "reading") ctx.err(rel, "kind must be \"reading\"");
  if (d.topic !== null) ctx.err(rel, "topic must be null (the grammar goes into focusTopics)");
  if (d.level !== level) ctx.err(rel, "level " + d.level + " ≠ file name");
  if (!V.nonEmpty(d.title)) ctx.err(rel, "title missing"); else V.charset(ctx, rel + " title", d.title);
  if (!V.nonEmpty(d.intro)) ctx.err(rel, "intro missing");

  const focus = Array.isArray(d.focusTopics) ? d.focusTopics : [];
  if (focus.length < 1 || focus.length > 2 || new Set(focus).size !== focus.length) ctx.err(rel, "focusTopics: 1–2 different topic ids");
  focus.forEach(function (t) {
    if (!ctx.topics[t]) ctx.err(rel, "focus topic " + JSON.stringify(t) + " not in syllabus");
    else if (ctx.topics[t].level !== level) ctx.err(rel, "focus topic " + t + " is not from " + level);
  });

  if (!V.nonEmpty(d.passage)) { ctx.err(rel, "passage missing"); return; }
  V.targetText(ctx, rel + " passage", d.passage);
  const count = X.passageWords(d.passage), lim = WORDS[level];
  if (count < lim[0] || count > lim[1]) ctx.err(rel, "passage " + count + " words (expected " + lim[0] + "–" + lim[1] + ")");
  const tokens = V.words(X.passageLines(d.passage).join(" "));

  const glossary = Array.isArray(d.glossary) ? d.glossary : [], g = GLOSSARY[level];
  if (glossary.length < g[0] || glossary.length > g[1]) ctx.err(rel, "glossary: " + glossary.length + " entries (expected " + g[0] + "–" + g[1] + ")");
  const seen = new Set();
  glossary.forEach(function (e, i) {
    const w = rel + " glossary #" + (i + 1);
    if (!e || !V.nonEmpty(e.pl) || !V.nonEmpty(e.en)) { ctx.err(w, "pl and en are required"); return; }
    V.charset(ctx, w, e.pl);
    if (seen.has(e.pl)) ctx.err(w, "duplicate entry " + e.pl);
    seen.add(e.pl);
    if (!inPassage(ctx.L, e, tokens)) ctx.err(w, JSON.stringify(e.form || e.pl) + " is not in the passage");
  });

  const items = Array.isArray(d.items) ? d.items : [];
  if (items.length !== QUESTIONS + GAP_ITEMS) ctx.err(rel, items.length + " items (expected " + QUESTIONS + " questions and " + GAP_ITEMS + " gap-fill items)");
  let gaps = 0;
  items.forEach(function (it, i) {
    const w = rel + " #" + (i + 1);
    const want = id + "-" + String(i + 1).padStart(2, "0");
    if (!it || it.id !== want) ctx.err(w, "item id must be " + want);
    if (!it) return;
    if (ctx.itemIds.has(it.id)) ctx.err(w, "duplicate item id " + it.id + " (ids are unique in the whole bank)");
    ctx.itemIds.add(it.id);
    if (!(Array.isArray(it.tags) && it.tags.length)) ctx.warn(w, "no tags");
    if (i < QUESTIONS) {
      if (it.type !== "multiple-choice" || it.kind !== "reading") ctx.err(w, "items 1–" + QUESTIONS + " are multiple-choice with kind \"reading\"");
      if (Array.isArray(it.options) && it.options.length !== 4) ctx.err(w, "a reading question has 4 options");
    } else if (it.type !== "gap-fill") ctx.err(w, "the last " + GAP_ITEMS + " items are gap-fill");
    else {
      const k = (it.gaps || []).length;
      gaps += k;
      if (k < 3 || k > 4) ctx.err(w, "3–4 gaps (has " + k + ")");
      checkCopy(ctx, w, it, tokens);
    }
    I.checkItem(ctx, w, Object.assign({ level: d.level }, it), d);
  });
  if (gaps < GAPS[0] || gaps > GAPS[1]) ctx.err(rel, gaps + " gaps (expected " + GAPS[0] + "–" + GAPS[1] + ")");
  const pos = items.slice(0, QUESTIONS).map(function (it) { return it && it.correct; });
  if (pos.length === QUESTIONS && new Set(pos).size < 3) ctx.warn(rel, "the correct options are in fewer than 3 positions [" + pos.join(",") + "]");
}

module.exports = function validateReading(ctx) {
  const dir = ctx.path("reading");
  const files = V.list(dir, /\.json$/);
  const perLevel = {};
  files.forEach(function (f) {
    const m = /^read-(a1|a2|b1|b2|c1|c2)-([1-9])\.json$/.exec(f);
    if (!m) { ctx.err(ctx.rel(path.join(dir, f)), "file name must be read-<level>-<n>.json"); return; }
    const L = m[1].toUpperCase();
    (perLevel[L] = perLevel[L] || []).push(m[2]);
    checkText(ctx, path.join(dir, f), L, m[2]);
  });
  if (ctx.full) ctx.LEVELS.forEach(function (L) {
    const have = (perLevel[L] || []).join(",");
    if (have === "1,2,3") return;
    const msg = L + ": texts " + (have || "none") + " (expected exactly " + PER_LEVEL + ": 1,2,3)";
    if (have || STRICT_LEVELS) ctx.err(ctx.rel(dir), msg);
    else ctx.warn(ctx.rel(dir), msg);
  });
  return { texts: files.length };
};
module.exports.inPassage = inPassage;
