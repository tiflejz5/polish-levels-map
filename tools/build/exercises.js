/*
 * build/exercises.js — exercise sets and mixes.
 *
 * Sources: content/exercises/topics.json (topic id → [set ids]), content/exercises/<set id>.json,
 *          content/exercises/mixes.json, content/reading/read-<level>-<n>.json (reading texts, spec 14: kind "reading",
 *          no topic, never in the topics map), and item-format sets of active exams (content/exams/<id>/manifest.json).
 * Output:  data/sets/<set id>.js   (LM.SETS = LM.SETS || {})[id] = full set   (lazy)
 *          data/sets-index.js      LM.SETS_INDEX = { version, topics, sets (cards without items, with the tags of their
 *                                  items: the Case Lab finds sets by tag), mixes, caseByTopic (topic → Case Lab card) }
 *
 * A map entry without its file is skipped with a warning. Content rules: npm run validate.
 */
"use strict";

const path = require("path");
const C = require("./common");

function typeCounts(items) {
  const out = {};
  items.forEach(function (it) { out[it.type] = (out[it.type] || 0) + 1; });
  return out;
}

/** Tags used by the items of a set (sorted, unique). */
function tagsOf(items) {
  const out = [];
  items.forEach(function (it) { (it.tags || []).forEach(function (t) { if (out.indexOf(t) === -1) out.push(t); }); });
  return out.sort();
}

module.exports = function buildExercises() {
  // Points of a set card: the same function the app uses (js/exercise-logic.js)
  global.window = global.window || global;
  require(path.join(C.ROOT, "js", "config.js"));
  require(path.join(C.ROOT, "js", "lang.js"));
  require(path.join(C.ROOT, "js", "exercise-logic.js"));
  const pointsOf = function (items) { return items.reduce(function (s, it) { return s + global.window.LM.exLogic.maxPoints(it); }, 0); };

  const mapFile = C.content("exercises", "topics.json");
  const map = C.exists(mapFile) ? C.readJson(mapFile) : { topics: {} };
  const topics = {};
  const sets = {};

  const writeSet = function (setId, set, source) {
    return C.writeData("sets/" + setId + ".js", source, "(LM.SETS = LM.SETS || {})[" + JSON.stringify(setId) + "] = " + JSON.stringify(set) + ";");
  };

  Object.keys(map.topics || {}).forEach(function (topic) {
    (map.topics[topic] || []).forEach(function (setId) {
      const file = C.content("exercises", setId + ".json");
      if (!C.exists(file)) { C.warn("exercises/topics.json: no file for set " + setId + " (skipped)"); return; }
      const set = C.readJson(file);
      set.items = (set.items || []).map(function (it) {
        return Object.assign({ topic: set.topic || null, level: set.level || null, tags: [], setId: setId }, it);
      });
      const out = writeSet(setId, set, "content/exercises/" + setId + ".json");
      (topics[topic] = topics[topic] || []).push(setId);
      sets[setId] = {
        id: setId, topic: set.topic || topic, level: set.level || null, title: set.title || setId, intro: set.intro || "",
        count: set.items.length, points: pointsOf(set.items), types: typeCounts(set.items),
        defaultMode: set.defaultMode === "exam" ? "exam" : "learn", file: out, tags: tagsOf(set.items)
      };
    });
  });

  // Reading texts (spec 14)
  let nReading = 0;
  C.list(C.content("reading"), /^read-[abc][12]-\d+\.json$/).sort().forEach(function (f) {
    const set = C.readJson(C.content("reading", f));
    set.items = set.items.map(function (it) { return Object.assign({ topic: null, level: set.level, tags: [], setId: set.id }, it); });
    const out = writeSet(set.id, set, "content/reading/" + f);
    sets[set.id] = {
      id: set.id, kind: "reading", topic: null, level: set.level, title: set.title, intro: set.intro || "",
      count: set.items.length, points: pointsOf(set.items), types: typeCounts(set.items), defaultMode: "learn", file: out,
      tags: tagsOf(set.items), words: global.window.LM.exLogic.passageWords(set.passage), focusTopics: set.focusTopics || []
    };
    nReading++;
  });

  // Item-format sets of active exams (spec 12); the exam's own data is built by build/exams.js
  const regFile = path.join(C.examsDir(), "registry.json");
  const exams = C.exists(regFile) ? (C.readJson(regFile).exams || []) : [];
  exams.forEach(function (exam) {
    const dir = path.join(C.examsDir(), exam.id);
    if (exam.status !== "active" || !C.exists(path.join(dir, "manifest.json"))) return;
    C.readJson(path.join(dir, "manifest.json")).sections.forEach(function (sec) {
      (sec.exerciseGroups || []).forEach(function (g) {
        g.sets.forEach(function (meta) {
          const file = path.join(dir, meta.file);
          if (!C.exists(file)) { C.warn("exams/" + exam.id + ": no file " + meta.file + " (skipped)"); return; }
          const set = C.readJson(file);
          if (!Array.isArray(set.items)) { C.warn("exams/" + exam.id + ": " + meta.file + " has no items (skipped)"); return; }
          set.items = set.items.map(function (it) { return Object.assign({ topic: set.topic || null, level: set.level || null, tags: [], setId: meta.id }, it); });
          const out = writeSet(meta.id, set, C.examsSource() + "/" + exam.id + "/" + meta.file);
          sets[meta.id] = {
            id: meta.id, topic: null, level: set.level || null, title: set.title || meta.label, intro: set.intro || "",
            count: set.items.length, points: pointsOf(set.items), types: typeCounts(set.items),
            defaultMode: set.defaultMode === "exam" ? "exam" : "learn", file: out, exam: exam.id, group: g.label,
            hasPassage: !!set.passage, listening: set.items.some(function (it) { return it.kind === "listening"; })
          };
        });
      });
    });
  });

  const mixFile = C.content("exercises", "mixes.json");
  const mixes = C.exists(mixFile) ? (C.readJson(mixFile).mixes || []) : [];

  // caseByTopic: the "See it in the Case Lab" link at the end of a topic page (the first card listing the topic)
  const caseByTopic = {};
  const casesFile = C.content("lab", "cases.json");
  (C.exists(casesFile) ? (C.readJson(casesFile).cases || []) : []).forEach(function (c) {
    (c.topicIds || []).forEach(function (t) { if (!caseByTopic[t]) caseByTopic[t] = c.id; });
  });
  C.writeData("sets-index.js", ["content/exercises/", "content/reading/", "content/exams/", "content/lab/cases.json"],
    "LM.SETS_INDEX = " + JSON.stringify({ version: 1, topics: topics, sets: sets, mixes: mixes, caseByTopic: caseByTopic }) + ";");
  const nItems = Object.keys(sets).reduce(function (s, k) { return s + sets[k].count; }, 0);
  return "exercises: " + Object.keys(sets).length + " sets (" + nReading + " reading texts), " + nItems + " items, " + mixes.length + " mixes";
};
