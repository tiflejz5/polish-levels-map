# Spec 14 — Reading texts in Practice

Practice gets a section "Reading": 3 texts for every level A1–C2, 18 in total. One task = a Polish text on top, comprehension questions below it, then a gap-fill part. Every text and task is original (CLAUDE.md rule 8).

## 1. Data — `content/reading/read-<level>-<n>.json`

The set format of spec 07 §5 with four extra fields, so the exercise engine runs it unchanged:

```
{ "version": 1, "id": "read-a1-1", "kind": "reading", "topic": null, "level": "A1",
  "title": "…", "intro": "…", "focusTopics": ["<1–2 syllabus topic ids of the level>"],
  "passage": "…", "glossary": [{ "pl": "…", "en": "…" }], "items": [ … ] }
```

| Field | Language and rules |
|---|---|
| `title`, `passage` | Polish. The passage is Markdown: paragraphs, and in a dialogue one line per turn with the speaker in bold (`**Ola:** …`) |
| `intro` | English, one sentence: the text type and the situation, without giving away an answer |
| `glossary` | 6–10 entries at A1–B1, 4–8 at B2–C2; `pl` in the dictionary form, `en` a short gloss. The word occurs in the text, in any inflected form; when that form looks very different (*pies*, *psa*), an optional `form` gives it for the validator |
| `items` | ids `<set id>-01` … `-09`: 6 × `multiple-choice` with `kind: "reading"`, then 3 × `gap-fill` with 3–4 gaps each, 9–12 gaps in total |

**Questions** (items 1–6): prompt and options in Polish at the level of the text, `explanation` and `optionNotes` in English, the explanation points to the place in the text. They cover the main idea, two details, sequence or cause, inference, and the meaning of a word in context. None can be answered without the text.

**Gap-fill** (items 7–9): together they retell the text in different words and forms. No sentence is copied: the text stays visible, so copying must not solve a gap. Gaps test the focus grammar (base form in brackets in `text`, after the gap) and key vocabulary of the text (an English gloss in `gaps[].hint`).

**Length in words** (Markdown marks and speaker labels not counted): A1 80–120 · A2 120–170 · B1 180–250 · B2 250–350 · C1 350–450 · C2 400–550.

**Text types:** three different ones per level (a story, an e-mail or a dialogue, an article …). C1–C2 differ from lower levels in register, implication and style, not only in length.

**Grammar** only from the level and below (`content/syllabus.json`). `focusTopics` may name a topic that has no page yet.

## 2. Build and validators

- `tools/build/exercises.js` writes `data/sets/<id>.js` and an entry in `LM.SETS_INDEX.sets` with `kind: "reading"`, `topic: null`, `words`, `focusTopics`. The sets are never listed in `SETS_INDEX.topics`.
- `tools/validate-reading.js` (part of `npm run validate`): id = file name, level, title, intro, exactly 3 texts per level, text length, 6 questions and 3 gap-fill items in this order, 9–12 gaps, glossary size and glossary words present in the text, focus topics of the same level in the syllabus, item ids, plus every item rule of `validate-items.js`. It warns when a retelling repeats 5 words in a row from the text, or the two words before a gap together with its answer.
- A level without its three texts is an error (`STRICT_LEVELS`; it was a warning while the texts were being written).
- `tools/strip-keys.js`: each text once in `texts`, every task of the set points to it; `--no-text` leaves the texts out (the "answerable without the text?" check).
- Search index: group "exercises", category "Reading".

## 3. UI

- **Practice:** the section "Reading" above "Topic sets", with its own level filter that behaves like the one of the topic sets. A card shows the level stripe, title, length in words, focus grammar, best and last score.
- **A reading set** (`kind: "reading"`): the text on top at full reading width, the current item below it, on every screen size. The text cannot be folded. Under it: a listen button (hidden without a Polish voice), a foldable glossary, "Go to the question". Other sets with a passage keep the side-by-side layout of DESIGN.md 3.9.
- **Moving on:** "Next" keeps the reader at the question, not at the top of the page. "Back to text" in the item card goes to the text.
- **Order:** a repeated set keeps the item order (questions, then the retelling); only the options are shuffled.
- **Result:** score, "Grammar in this text" with links to the focus topics (a title without a link when the level is "soon" or the page does not exist), and the text under a fold.

## 4. Side effects of `topic: null`

| Place | Rule |
|---|---|
| Mistake log | category "Reading" for every item of a reading set, no Handbook topic, source "Set: <title>" |
| Review session | a returning reading item is shown together with its text (`LM.mistakeTask.load` returns the set) |
| Attempt log, stats | counted by type and level, not in "Accuracy by topic" |
| Weak spots, mixes, generator | never: they draw from `SETS_INDEX.topics` |
| Case Lab "Practice this case" | reading sets are skipped, even when a tag matches |
| "I know this" suggestion | never asked: no topic |
| Back links | "Back to Practice" |
| Notes, "Report a mistake" | the set id (`set:read-a1-1`, `read-a1-1`) |

Progress rings, the trail and the rule "an available level is complete" do not look at reading texts.

## 5. Conflicts with the code and other specs

1. **"Soon" levels (spec 06 E1).** A soon level has no links and is not in the search index. Reading texts are the exception: all six levels are shown and can be found in search. `levels.json` does not change.
2. **Set rules (spec 07 §5).** 8–12 items of at least four types, id = topic id + number. Reading sets have 9 items of two types and an id without a topic, so they live in their own folder with their own validator.
3. **Repeating a set.** The engine shuffles the items ("new order"); a reading set does not (§3).
4. **Scroll.** The engine goes to the top after every "Next", which here means back to the start of the text (§3).
5. **Passage panel.** The existing one is foldable and side by side from 1100 px (§3).
6. **Mistake log category.** It comes from the topic's syllabus category, so `topic: null` gave "Other" (§4).
7. **Review session.** `startSingle` received only the item, without the text of its set (§4).
8. **Generator.** The list of item types was collected from all sets, not only topic sets; now topic sets only.
9. **Spec 10 §2** counts batches by syllabus unit. Here a batch is one level (3 texts), with the calibration stop after A1 only.
