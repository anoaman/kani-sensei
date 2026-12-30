# Kani Sensei Platform — Phase 10: easier to start

Between 9 October and 21 November, 11 of 15 daily sets had nothing done.
Starting was the problem, so this phase is about the first minute.

## The first question is on Today

- `/` and `/today` are one screen. `/` shows the first question inline;
  `/today` is the same component filling the screen. The input is never
  remounted between them, because that would close the phone keyboard.
- On a phone, tapping the box opens the drill. With a mouse the cursor is
  already in the box and the drill opens on the first answer.
- Going back part-way returns to Today at the next question.
- On phones the brush kanji appears once the set is done.
- An app resumed on a later day fetches that day's set. A failed load says so
  and offers a retry; it used to say nothing was due.

## Easier after a break

If nothing in a daily set has been finished for 7 days (`BREAK_DAYS`), the next
set takes the strongest items: highest stage, then fewest past misses. Radicals
still get one seat in five at most. A set that was already built that day but
not started is swapped. Once one item is done the set stays put, and the next
day is back to the usual order.

Only daily sets count as activity here. Rounds started from a level page don't.

## Practice

Practice runs on the same drill. `rounds.js` holds the two sources of
questions: the course, which is scored, and practice, which isn't. Practice
still never touches the course or today's set.

Gone with the old screen: multiple choice, reverse, the 60-second blitz and
"I knew it". 114 of the 115 saved sessions were typed recall. The API still
supports all of them.

## Phone gate

Retired: 21 opens over two days in October, 6 passed, none since. `/gate` opens
Today. `/api/gate` always answers "open", so an old iPhone Shortcut can't lock
anything. The `gates` table and its rows are untouched, and `drill.py` keeps
its unused timer and miss-limit rules.
