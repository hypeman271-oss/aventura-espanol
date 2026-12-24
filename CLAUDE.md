# Project guide - Aventura Espanol

A single-file Spanish-learning PWA. Everything is `index.html` (vanilla JS/CSS,
no build step, no framework). It deploys to GitHub Pages automatically on push
to `main`.

## Hard rule: reuse, don't reinvent (DRY)

**Write shared logic once and call it. Never copy-paste a pattern into a second
place.** Before writing any code, search `index.html` for an existing helper
that already does it. If the same logic would live in two places, extract one
function/helper and have both call it. If you must add a new cross-cutting
helper, put it next to the related ones and route all callers through it.

This is a firm requirement, not a preference. Duplicated logic silently drifts
apart (that is how the microphone ended up behaving differently in every
exercise). A bug fix must land in exactly one place.

When you touch a feature and notice it duplicates an existing pattern,
consolidate it as part of the change.

## Shared helpers - use these, don't hand-roll equivalents

- **Speech output (TTS):** `speak(text, lang?, rate?, onend?, onboundary?)` -
  the only way to speak; `stopSpeaking()` the only way to silence it. Respects
  Silent mode. In the Android app the WebView has no `speechSynthesis`, so
  `speak` uses the native TextToSpeech plugin there (`nativeTts()`); never
  call `speechSynthesis` directly.
- **Speech input (mic):** `listenOnce({ status, micBtn, onFinal, ... })` and
  `stopListening()` - the only way to use the microphone. `onFinal(alts)`
  receives the transcript alternatives; do the site-specific matching there.
- **AI request:** `aiFetch(body)` - the only place with the Anthropic endpoint
  + headers. Build the body, call `aiFetch`, handle the response.
- **AI JSON reply:** `parseAiJson(text)` - extract a JSON object/array from a
  model reply (tolerates prose/code fences). Returns `null` if unparseable.
- **Screens + navigation:** `show(screenId)` toggles the screens in `SCREENS`.
  Cleanup when leaving a screen (timers, players) lives ONLY in `SCREEN_LEAVE`;
  rebuilds on entry in `SCREEN_ENTER`. The four bottom tabs are `TAB_SCREENS`
  (home = Today, practice, mycards = Words, progress = Me); `openTab(tab)`.
- **Leaving / going back:** `goHome()` returns to the last tab (show() stops
  the mic + speech and runs the cleanup). `appBack()` is the single "Back"
  behaviour (phone Back via `initBackNav()`, every lesson ✕ via
  `[data-close]`): close sheet/word tip -> up one level (`SUB_BACK`) -> leave
  the screen -> Today. Add a `SUB_BACK` entry for any new sub-view.
- **Lesson shell (every sequential exercise):** a `.hud` top bar with the
  `lesson-x` ✕ button + `.progressbar`; `lessonProg(id, done, total)` writes
  "3/10" and fills the bar; `lessonFeedback(el, ok|false|null, html, quiet?)`
  is the only way to show a verdict (green/red sheet in `.lesson-foot`, sound,
  vibration, and closes the keyboard); `lockTextBox(el)` to disable an answered
  text box (closes the keyboard first); `fbSnap`/`fbRestore` for review snapshots; `mcqMark(wrap,
  answer, picked, {collapse?})` marks multiple-choice buttons.
- **No answer leaks:** a card that shows English and asks for the Spanish
  (`RECALL_MODES`: en2es, type, speak) must not play the Spanish before it is
  answered - `speakPrompt()` checks `promptAudioLocked()` and
  `syncPromptAudio()` hides the speaker until `resolveAnswer` reveals it.
- **Continue where you left off:** one saved spot (`aventura_resume`, the most
  recent). A resumable exercise registers in `RESUME` with `active()`,
  `save()`, `restore(data)`, `label(data)`; `saveResume()` runs on leaving a
  screen (`show()`), the driving ✕/Back, and the app going to the background;
  a round that ends calls `clearResume(kind)`. Today shows the ▶️ Continue
  card (`renderResumeCard`). `appBack()` and `show()` save before leaving, so a
  new exercise only needs its registry entry + a `clearResume` in its end.
  Sequential drills (questions in X.pool/X.q, X.i, X.score) just add a row
  to `SEQ_DRILLS`. A resumed round must go through the same "show it" function
  as a new one (`genderGo`, `memGo`, `searchGo`, `showStory`, `scLaunch(...,
  from)`), never a second copy of the setup.
- **End of a round:** `endScreen(el, { icon, title, score, total?, msg?,
  extraHtml?, onAgain, onDone?, party? })`; `celebrate(perfect)` for screens
  with their own results layout.
- **Feedback effects:** `sfx("good"|"bad"|"done")`, `haptic(kind)`,
  `confetti()` - all respect Silent mode / reduced motion.
- **Are-you-sure:** `confirmSheet({ title, body?, okLabel?, danger? })` ->
  Promise<boolean>. Never use the browser's `confirm()`.
- **Phone keyboard:** `hideKeyboard()` is the only way to close it (the only
  `.blur()` in the app; it makes the box read-only for an instant so Android
  really drops the keyboard, and in the Android app also calls the native
  `@capacitor/keyboard` `hide()` - the web view can lose track of a keyboard
  it opened, and then no blur reaches Android). `lessonFeedback`, `lockTextBox`, `show()` and
  `scResolve` call it; any new typed answer must reach it through one of those
  or call it directly. Never blur, disable or redraw a focused box first -
  Android then keeps the keyboard up with nothing focused.
- **Clipboard:** `copyText(txt, view, okMsg, say)` to copy; `readClipboard()`
  to read (native Clipboard plugin in the Android app, web API elsewhere;
  `null` if blocked). Never call `navigator.clipboard` directly.
- **Progress rows:** `catRowHtml(name, pct, count, attrs?)` - the one
  name / bar / count row (Me tab topics, driving readiness).
- **Selectable chip rows:** `chipRow(container, items, { label, selected,
  onPick, className? })` - for any row of `sc-chip` toggle buttons.
- **Persistence:** `lsGet/lsSet/lsGetJSON/lsSetJSON(key, default)` - the only
  way to touch `localStorage` (they never throw and give defaults). Defined in
  the `<head>` script so the theme applies before first paint.
- **Theme + styling:** colors come from CSS variables (`--bg`, `--surface`,
  `--line`, `--text`, `--muted`, `--brand`, `--good`, `--bad`, `--gold`,
  `--games`...), light by default with `:root[data-theme="dark"]` overrides;
  `getTheme/setTheme/applyTheme`. Never hard-code `#fff` text or white/black
  rgba fills - use the variables so both themes work. Buttons: `.btn` +
  `.primary` / `.brand` / `.accent2` / `.games` / `.danger`.
- **Word data:** `emojiFor(word)` (picture), `glossFor(word)` / `richGloss(word)`
  (meaning, with verb tense/person), `cleanWord`, `stripArticle`,
  `conjugationInfo`; `sameMeaningWords(es)` / `synonymHit` (other words with
  the same English, accepted as answers). Words live in `VOCAB`; example sentences in `SENTENCES`;
  learned meanings in `USER_GLOSS` / `WORD_GLOSS`; pictures in `WORD_EMOJI`.
- **Review pager:** `makeRev(backId,nextId)` + `revReset/revPush/revShow/revNext/revBack` - the shared "Back to review earlier steps" controller for every sequential exercise (daily practice, free play, Listening, Scramble, conjugation, tense). Each step registers a restore() closure.
- **Verbs:** `conjugate(inf)` is the one conjugation engine (all tenses,
  imperative, gerund, participle, reflexives; irregulars in `G_YO`,
  `PRET_STRONG`, `FUT_STEM`, `VERB_OVERRIDE`, stem-change lists). `appVerbs()`
  lists every verb in the app; `conjugationInfo(word)` (long-press) reads
  `verbFormIndex()`; `regionPersons()` gives the persons for the region
  (vosotros only for Spain). `CONJUG` is the hand-checked table the engine
  must match. `startConjug({ verbs, tense?, from? })` is the one typed
  conjugation drill (Grammar uses the core verbs; Verb Tables passes all /
  irregular / one verb).
- **SRS:** `creditReview`, `schedule`, `buildSession`, `saveStore`.
- **Activity progress (every activity):** `recordResult` is the one place a
  result updates the schedule - words via `creditReview` (store.cards), other
  items (Tricky Words, driving questions) via `creditItem` (store.items).
  A right answer before an item is due counts toward accuracy but does not
  push it further out (only due reviews grow the interval); a wrong answer
  always resets it.
  `pickByProgress(items, n, keyOf)` chooses a round's content (weak/overdue
  first + ~30% new; time since `last` practised rotates the rest in - every
  result stamps `last`). Practice ahead (nothing due) picks through it too. `activityLevel()` (1-3 from `wordsLearned()`, thresholds
  `LEVEL_AT`) and `tune(key)` / `LEVEL_TUNING` set difficulty; `fitLevel`
  filters by size. A new activity must record results and pick through these.

## Content conventions

- Colombian Spanish by default (region is switchable). Every VOCAB word needs a
  real emoji (never the placeholder note icon) AND an example sentence in
  `SENTENCES`. Every word appearing in a sentence must be glossable - after
  adding content, audit that `emojiFor`/`glossFor` cover it (zero placeholders,
  zero undefined words).

- Driving study guide: lessons live in `DRIVE_GUIDE` (words, `[es, en]`
  reading, facts with their source); a `DRIVE_QS` question joins a lesson's
  check with `g: "<lesson id>"` and gets a "Read about this" link. Verify
  every rule against Ley 769 de 2002 (Código Nacional de Tránsito) and cite
  the article; write original text (the CALE question bank is not public).
  Every word in a reading must be glossable (add to `WORD_GLOSS`).

## Definition of done

1. Verify the change in the browser (open `index.html`), exercising the real
   feature - not just that it "looks right." Prefer the in-app browser tools.
2. Check the console: **zero errors**. Check both the light and dark themes
   at a phone size (about 390x844).
3. Commit with a clear message and push (this deploys to GitHub Pages).
