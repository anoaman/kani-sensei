# Kani Sensei Platform — Phase 9: less to look at, a better drill

## Shell

- Three places: Today, Levels, Read. A bar at the bottom on phones, in the
  header on wider screens.
- Practice, Theme and Sound are in Menu. Look up stays in the header.
- The app no longer waits for `/api/overview` before it draws anything.

## Screens

- **Today:** what's left, the streak and one button. Today's read and
  "5 more" appear once the set is done.
- **Levels:** started levels, the next one, and the rest folded. The Memory
  sky moved here and only draws levels that have been started.
- **A level:** items below Guru are in the open, kanji first. The rest, and
  the extra links, are folded.
- **Read:** stories and levels up to the highest one started. The rest, and
  pasting your own text, are folded.
- **Practice:** starts from the levels in the course, not the old WaniKani
  snapshot.

## Drill

`CourseSession.jsx` runs the round and `DrillParts.jsx` holds the pieces.

- The drill is pinned to `visualViewport`, so the answer box and button sit
  just above the phone keyboard.
- One input stays mounted for the whole set. Swapping or disabling it would
  close the keyboard between questions.
- After a right answer the button doesn't move. When both halves are in, the
  item shows where it went.
- After a miss the keyboard goes away: read the hint, then one quick tap
  exercise with the answer hidden. It can be skipped and is never sent or
  scored.

| Missed | Exercise |
|--------|----------|
| Reading | Build it from kana |
| Meaning, kanji with two or more parts | Tap the parts |
| Meaning, word with two or more kanji | Build the word in order |
| Meaning, anything else | Pick it from four |

Most level 1 kanji have a single part, usually themselves, which is why
"tap the parts" isn't used for everything. `exercise.js` picks the exercise;
`npm test` in `web/` covers it.

## Type and colour

- PT Serif for headings and big numbers, Lato for everything else, Noto Serif
  JP for Japanese. PT Serif and Lato only come in 400 and 700, so those are
  the only weights used.
- Light is bone white `#f9f7f2`, dark is near-black `#111111`. The dotted
  paper texture is gone. The same two values live in `styles.css`,
  `theme.jsx`, `index.html` and the manifest.

## Not changed

Scheduling, grading, the API and the database. Practice rounds and the phone
gate keep their own question screens.
