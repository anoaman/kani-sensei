# Kani Sensei Platform — Phase 8: a once-a-day drill

WaniKani's drill, on a schedule for someone who shows up once a day.
Typed answers, meaning and reading asked separately and shuffled, and a miss
comes back three questions later until it's right. What changed is when an
item comes back on later days, and how many items a day holds.

## Relearn

| Round | Next round |
|-------|------------|
| Any miss | Tomorrow |
| 1st clean | Tomorrow |
| 2nd clean | Two days later |
| 3rd clean | Guru 1, then WaniKani's 1 week, 2 weeks, 1 month, 4 months |

Relearn used to ask for three clean passes in one sitting. In Rawson et al.
(2018), one correct recall in each of three spaced sessions held 68% a week
later, against 26% for three in a single session. The one and two day gaps are
our choice, not the study's. Waits are whole Jakarta days, so a round at 23:50
is due again the next morning.

- An item gets one scored round per day. Another go before it's due is Study
  ahead: a clean round doesn't move it, a miss does.
- Check now works like every other mode: a miss comes back until it's right,
  and the first try decides between Guru and Relearn.
- Sessions open on a question. The answer card before a relearn is gone; the
  hint shows after a miss, for the missed half only.
- Word audio waits until the reading has been asked.

## Today's set

Five items. Seats go in this order:

1. Kanji still holding up a level, at most three of five while others wait
2. Items part-way through Relearn
3. Due reviews, oldest first, with one seat always held for them
4. Other relearns
5. Unchecked items

Radicals get at most one seat in five. Any seat a cap leaves empty is filled
from what was held back. The day ends on a sentence using a missed word.

`POST /api/course?action=more` adds five more once the set is done. The day
stays complete, so extras never risk the streak. A day that was built at 20
items and never started is rebuilt at five.

## Home

Today's set is the one drill on Home. The warm-up is gone, which also stops
Home from saving a new drill session on every visit. The notebook and custom
rounds are under Practice. The phone gate is unchanged.

## Limits

- Five a day clears a big backlog slowly. "5 more" is the way to go faster.
- If nothing is due, there is no set that day and the streak breaks unless you
  start another level.
