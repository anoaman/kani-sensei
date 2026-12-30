import unittest
from datetime import date, datetime, timedelta, timezone

import shared.course as course
import shared.daily as daily
from shared.daily import DAILY_SIZE, build_set, streak_from, today

NOW = datetime(2026, 12, 29, 14, 0, tzinfo=timezone.utc)


def item(subject_id, object_type="vocabulary", stage=0, level=1, passed=False, due_days_ago=0, position=None):
    return {
        "id": subject_id, "type": object_type, "level": level, "stage": stage,
        "available_at": NOW - timedelta(days=due_days_ago),
        "position": subject_id if position is None else position, "level_passed": passed,
    }


class FakeDailyDb:
    """Just enough of the database to build, extend and finish a day."""

    def __init__(self, pool, row=None):
        self.pool = pool
        self.row = row
        self.writes = 0

    def has_relation(self, _name):
        return True

    def execute(self, sql, args=None, fetch=False):
        text = " ".join(sql.split())
        if text.startswith("select subject_ids"):
            return [tuple(self.row)] if self.row else []
        if text.startswith("select day from daily_sets"):
            return []
        if text.startswith("select c.subject_id, s.object_type, c.level"):
            skip = set(args[0])
            return [
                (i["id"], i["type"], i["level"], i["stage"], i["available_at"], i["position"], i["level_passed"])
                for i in self.pool if i["id"] not in skip
            ]
        if text.startswith("insert into daily_sets"):
            self.writes += 1
            self.row = [list(args[1]), [], None]
            return []
        if text.startswith("update daily_sets set subject_ids"):
            self.writes += 1
            self.row[0] = list(args[0])
            return []
        raise AssertionError(text)


class DailyTests(unittest.TestCase):
    def test_day_rolls_over_at_wib_midnight(self):
        self.assertEqual(today(datetime(2026, 10, 9, 16, 59, tzinfo=timezone.utc)), date(2026, 10, 9))
        self.assertEqual(today(datetime(2026, 10, 9, 17, 0, tzinfo=timezone.utc)), date(2026, 10, 10))

    def test_streak_counts_today_when_done(self):
        days = [date(2026, 10, 9), date(2026, 10, 8), date(2026, 10, 7)]
        self.assertEqual(streak_from(days, date(2026, 10, 9)), 3)

    def test_open_today_does_not_break_yesterdays_streak(self):
        days = [date(2026, 10, 8), date(2026, 10, 7)]
        self.assertEqual(streak_from(days, date(2026, 10, 9)), 2)

    def test_missed_day_resets(self):
        days = [date(2026, 10, 9), date(2026, 10, 7), date(2026, 10, 6)]
        self.assertEqual(streak_from(days, date(2026, 10, 9)), 1)
        self.assertEqual(streak_from([date(2026, 10, 7)], date(2026, 10, 9)), 0)


class BuildSetTests(unittest.TestCase):
    def test_kanji_that_pass_the_level_come_first(self):
        pool = [item(n, stage=2) for n in range(10)] + [item(100, "kanji", stage=2), item(101, "kanji")]
        self.assertEqual(build_set(pool, 5)[:2], [100, 101])

    def test_kanji_on_a_passed_level_get_no_priority(self):
        pool = [item(1, stage=3), item(100, "kanji", stage=2, passed=True)]
        self.assertEqual(build_set(pool, 5), [1, 100])

    def test_a_new_level_of_kanji_leaves_room_for_the_rest(self):
        pool = [item(n, "kanji", level=2) for n in range(35)]
        pool += [item(200, stage=3), item(300, stage=5, due_days_ago=9)]
        self.assertEqual(sorted(build_set(pool, 5)), [0, 1, 2, 200, 300])

    def test_an_overdue_review_always_gets_a_seat(self):
        pool = [item(n, stage=3) for n in range(20)]
        pool += [item(300, stage=5, due_days_ago=2), item(301, stage=6, due_days_ago=40)]
        picked = build_set(pool, 5)
        self.assertIn(301, picked)
        self.assertNotIn(300, picked)

    def test_items_closest_to_guru_go_first(self):
        pool = [item(1, stage=2), item(2, stage=3), item(3, stage=4)]
        self.assertEqual(build_set(pool, 2), [3, 2])

    def test_radicals_take_one_seat_in_five(self):
        pool = [item(n, "radical", stage=5, due_days_ago=50) for n in range(10)]
        pool += [item(100 + n, stage=5, due_days_ago=5) for n in range(10)]
        self.assertEqual(sum(1 for n in build_set(pool, 5) if n < 100), 1)

    def test_a_radical_only_pool_still_fills_the_day(self):
        self.assertEqual(build_set([item(n, "radical") for n in range(9)], 5), [0, 1, 2, 3, 4])

    def test_a_kanji_only_pool_still_fills_the_day(self):
        self.assertEqual(build_set([item(n, "kanji") for n in range(9)], 5), [0, 1, 2, 3, 4])

    def test_short_pool_makes_a_short_day(self):
        self.assertEqual(build_set([item(1), item(2)], 5), [1, 2])
        self.assertEqual(build_set([], 5), [])


class DayTests(unittest.TestCase):
    def setUp(self):
        daily._SCHEMA_READY = course._SCHEMA_READY = True
        self.pool = [item(n) for n in range(30)]

    def test_a_day_is_five_items(self):
        self.assertEqual(DAILY_SIZE, 5)
        self.assertEqual(daily.fetch_daily(FakeDailyDb(self.pool), with_items=False)["total"], 5)

    def test_an_untouched_twenty_item_day_shrinks_to_five(self):
        db = FakeDailyDb(self.pool, [list(range(10, 30)), [], None])
        self.assertEqual(daily.fetch_daily(db, with_items=False)["total"], 5)

    def test_a_day_already_under_way_is_left_alone(self):
        db = FakeDailyDb(self.pool, [list(range(20)), [3], None])
        self.assertEqual(daily.fetch_daily(db, with_items=False)["total"], 20)
        self.assertEqual(db.writes, 0)

    def test_five_more_after_the_day_is_done(self):
        db = FakeDailyDb(self.pool, [list(range(5)), list(range(5)), NOW])
        result = daily.extend_daily(db)
        self.assertEqual((result["done"], result["total"]), (5, 10))
        self.assertTrue(result["completed"])  # the streak is already safe
        self.assertEqual(len(set(db.row[0])), 10)

    def test_no_extras_until_the_set_is_done(self):
        db = FakeDailyDb(self.pool, [list(range(5)), [0], None])
        self.assertEqual(daily.extend_daily(db)["total"], 5)
        self.assertEqual(db.writes, 0)

    def test_more_is_only_offered_when_something_is_left(self):
        done = [list(range(5)), list(range(5)), NOW]
        self.assertTrue(daily.fetch_daily(FakeDailyDb(self.pool, list(done)), with_items=False)["more"])
        self.assertFalse(daily.fetch_daily(FakeDailyDb(self.pool[:5], list(done)), with_items=False)["more"])
        self.assertFalse(daily.fetch_daily(FakeDailyDb(self.pool), with_items=False)["more"])


if __name__ == "__main__":
    unittest.main()
