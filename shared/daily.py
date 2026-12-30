"""Today's set: a few items a day, picked for you, so there's nothing to decide.

The set is picked once per WIB day and frozen. Seats go, in order, to kanji
still holding up a level, items part-way through Relearn, overdue reviews,
other relearns, then unchecked items. Caps keep one group from taking the
whole day. An item counts the first time a round of it finishes. Finishing the
set completes the day; consecutive completed days are the streak. Extras can
be added after that and never put the streak back at risk.

After a week away the first set is the opposite: the strongest items, to make
starting easy. It goes back to normal once one item of it is done.
"""

from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
from math import ceil

from shared.course import (
    GURU,
    QUEUE_COLUMNS,
    RELEARN_FLOOR,
    TYPE_ORDER,
    WIB,
    ensure_schema as ensure_course_schema,
    queue_item,
)

DAILY_SIZE = 5
# Days without finishing an item before the next set starts easy.
BREAK_DAYS = 7
# Share of the seats that level-passing kanji may take while others wait.
KANJI_SHARE = 0.6

_PASSES_LEVEL, _PART_WAY, _REVIEW, _RELEARN, _CHECK = range(5)


def _tier(item):
    stage = item["stage"]
    if item["type"] == "kanji" and stage < GURU and not item["level_passed"]:
        return _PASSES_LEVEL
    if stage >= GURU:
        return _REVIEW
    if stage > RELEARN_FLOOR:
        return _PART_WAY
    return _RELEARN if stage > 0 else _CHECK


def _order(item):
    tier = _tier(item)
    first = item["available_at"].timestamp() if tier == _REVIEW else -item["stage"]
    return (tier, first, item["level"], TYPE_ORDER.get(item["type"], 3), item["position"], item["id"])


def _easy_order(item):
    return (-item["stage"], item["wrong"], item["level"], TYPE_ORDER.get(item["type"], 3), item["position"], item["id"])


def build_set(items, size, easy=False):
    """Pick a day's items from everything due. Returns subject ids.

    One seat in five is held for the oldest review and radicals get at most
    one in five. Anything held back by a cap fills seats nobody else can.
    An easy set takes the strongest items instead; only the radical cap holds.
    """
    ordered = sorted(items, key=_easy_order if easy else _order)
    fifth = max(1, size // 5)
    held = min(fifth, sum(1 for item in ordered if _tier(item) == _REVIEW))
    kanji_cap = ceil(size * KANJI_SHARE)
    if easy:
        held, kanji_cap = 0, size
    chosen, deferred = [], []
    kanji = radicals = others = 0
    for item in ordered:
        if len(chosen) >= size:
            break
        tier = _tier(item)
        radical = item["type"] == "radical"
        if (
            (tier != _REVIEW and others >= size - held)
            or (tier == _PASSES_LEVEL and kanji >= kanji_cap)
            or (radical and radicals >= fifth)
        ):
            deferred.append(item["id"])
            continue
        kanji += tier == _PASSES_LEVEL
        radicals += radical
        others += tier != _REVIEW
        chosen.append(item["id"])
    return chosen + deferred[: size - len(chosen)]


SCHEMA = """
create table if not exists daily_sets (
    day           date primary key,
    subject_ids   bigint[] not null,
    done_ids      bigint[] not null default '{}',
    created_at    timestamptz not null default now(),
    completed_at  timestamptz
)
"""

_SCHEMA_READY = False


def ensure_schema(db):
    global _SCHEMA_READY
    if _SCHEMA_READY:
        return
    ensure_course_schema(db)
    try:
        if db.has_relation("public.daily_sets"):
            _SCHEMA_READY = True
            return
    except Exception:
        pass
    db.execute(SCHEMA)
    _SCHEMA_READY = True


def today(now=None):
    return (now or datetime.now(timezone.utc)).astimezone(WIB).date()


def streak_from(days, current):
    """Consecutive completed days ending today, or yesterday if today's still open."""
    done = set(days)
    cursor = current if current in done else current - timedelta(days=1)
    count = 0
    while cursor in done:
        count += 1
        cursor -= timedelta(days=1)
    return count


def _pick(db, size, skip=(), easy=False):
    rows = db.execute(
        """
        select c.subject_id, s.object_type, c.level, c.srs_stage, c.available_at,
               coalesce((s.raw->>'lesson_position')::int, 0), l.passed_at is not null,
               coalesce(c.wrong_count, 0)
        from course_items c
        join wk_subjects s on s.id = c.subject_id
        left join course_levels l on l.level = c.level
        where c.srs_stage between 0 and 8
          and (c.available_at is null or c.available_at <= now())
          and not (c.subject_id = any(%s::bigint[]))
        """,
        [list(skip)],
        fetch=True,
    )
    epoch = datetime.fromtimestamp(0, timezone.utc)
    return build_set(
        [
            {
                "id": int(subject_id), "type": object_type, "level": level, "stage": int(stage or 0),
                "available_at": available_at or epoch, "position": position, "level_passed": passed, "wrong": wrong,
            }
            for subject_id, object_type, level, stage, available_at, position, passed, wrong in rows
        ],
        size,
        easy,
    )


def _row(db, day):
    rows = db.execute(
        "select subject_ids, done_ids, completed_at from daily_sets where day = %s",
        [day],
        fetch=True,
    )
    return rows[0] if rows else None


def _been_away(db, day):
    """True when the last day with anything finished is a week or more back."""
    rows = db.execute(
        "select max(day) from daily_sets where cardinality(done_ids) > 0 and day < %s", [day], fetch=True
    )
    last = rows[0][0] if rows else None
    if last is None:
        return False
    last = last if isinstance(last, date) else date.fromisoformat(str(last))
    return (day - last).days >= BREAK_DAYS


def _streak(db, day):
    rows = db.execute(
        "select day from daily_sets where completed_at is not null and day > %s order by day desc",
        [day - timedelta(days=400)],
        fetch=True,
    )
    return streak_from([row[0] if isinstance(row[0], date) else date.fromisoformat(str(row[0])) for row in rows], day)


def fetch_daily(db, size=DAILY_SIZE, with_items=True):
    """Today's set (built on first open) with the items still to do.

    with_items=False is the cheap home-page version: counts and streak only.
    """
    ensure_schema(db)
    day = today()
    row = _row(db, day)
    back = not (row and row[1]) and _been_away(db, day)
    if row is None:
        picked = _pick(db, size, easy=back)
        if picked:
            db.execute(
                "insert into daily_sets (day, subject_ids) values (%s, %s) on conflict (day) do nothing",
                [day, picked],
            )
            row = _row(db, day)
    elif not row[1] and (back or len(row[0]) > size):
        # Never started, and built before the easy set or the five-item day.
        picked = _pick(db, size, easy=back)
        if picked and picked != [int(x) for x in row[0]]:
            db.execute("update daily_sets set subject_ids = %s where day = %s", [picked, day])
            row = _row(db, day)
    subject_ids, done_ids, completed_at = row or ([], [], None)
    subject_ids = [int(x) for x in subject_ids or []]
    done = {int(x) for x in done_ids or []}
    remaining = [sid for sid in subject_ids if sid not in done]
    items = []
    more = bool(subject_ids) and not remaining and bool(_pick(db, 1, subject_ids))
    if remaining and not with_items:
        return {
            "day": day.isoformat(),
            "total": len(subject_ids),
            "done": len(subject_ids) - len(remaining),
            "completed": completed_at is not None,
            "streak": _streak(db, day),
            "more": more,
            "back": back,
            "items": [],
        }
    if remaining:
        rows = db.execute(
            f"""
            select {QUEUE_COLUMNS}
            from course_items c
            join wk_subjects s on s.id = c.subject_id
            where c.subject_id = any(%s) and c.srs_stage between 0 and 8
            """,
            [remaining],
            fetch=True,
        )
        by_id = {int(r[0]): r for r in rows}
        items = [queue_item(by_id[sid]) for sid in remaining if sid in by_id]
    return {
        "day": day.isoformat(),
        "total": len(subject_ids),
        "done": len(subject_ids) - len(items),
        "completed": completed_at is not None or (bool(subject_ids) and not items),
        "streak": _streak(db, day),
        "more": more,
        "back": back,
        "items": items,
    }


def extend_daily(db, size=DAILY_SIZE):
    """Add a few more items once today's set is finished."""
    ensure_schema(db)
    day = today()
    row = _row(db, day)
    if row and row[0] and set(row[0]) <= set(row[1] or []):
        extra = _pick(db, size, row[0])
        if extra:
            db.execute("update daily_sets set subject_ids = %s where day = %s", [list(row[0]) + extra, day])
    return fetch_daily(db, with_items=False)


def mark_done(db, subject_id):
    """Count a finished round toward today's set. Returns progress, or None if not in it."""
    ensure_schema(db)
    day = today()
    rows = db.execute(
        """
        update daily_sets
        set done_ids = case when %s = any(done_ids) then done_ids else array_append(done_ids, %s) end
        where day = %s and %s = any(subject_ids)
        returning subject_ids, cardinality(done_ids), completed_at
        """,
        [subject_id, subject_id, day, subject_id],
        fetch=True,
    )
    if not rows:
        return None
    subject_ids, done, completed_at = rows[0]
    total = len(subject_ids)
    just_completed = False
    if done >= total and completed_at is None:
        db.execute("update daily_sets set completed_at = now() where day = %s and completed_at is null", [day])
        just_completed = True
    return {
        "done": done,
        "total": total,
        "completed": done >= total,
        "just_completed": just_completed,
        "more": done >= total and bool(_pick(db, 1, subject_ids)),
        "streak": _streak(db, day) if just_completed else None,
    }
