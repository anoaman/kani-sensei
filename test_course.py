import unittest
from datetime import datetime, timedelta, timezone

from shared.course import (
    GURU,
    RELEARN_FLOOR,
    answer,
    level_summary,
    mode_for,
    next_available,
    outcome,
    review_stage,
    stage_bucket,
    stage_name,
)

NOW = datetime(2026, 10, 8, 22, 47, tzinfo=timezone.utc)


class OutcomeTests(unittest.TestCase):
    def test_check_clean_goes_straight_to_guru(self):
        self.assertEqual(outcome("check", 0, 0, 0), GURU)

    def test_check_any_miss_goes_to_relearn(self):
        self.assertEqual(outcome("check", 0, 0, 1), RELEARN_FLOOR)

    def test_relearn_takes_three_clean_passes(self):
        stage = outcome("check", 0, 1, 0)
        for _ in range(3):
            stage = outcome("relearn", stage, 0, 0)
        self.assertEqual(stage, GURU)

    def test_relearn_slips_one_but_not_below_floor(self):
        self.assertEqual(outcome("relearn", 4, 2, 1), 3)
        self.assertEqual(outcome("relearn", RELEARN_FLOOR, 1, 0), RELEARN_FLOOR)

    def test_stage_names(self):
        self.assertEqual(stage_name(0), "Unchecked")
        self.assertEqual(stage_name(2), "Relearn ○○○")
        self.assertEqual(stage_name(4), "Relearn ●●○")
        self.assertEqual(stage_name(5), "Guru 1")

    def test_ahead_never_promotes_but_misses_count(self):
        self.assertEqual(outcome("ahead", 6, 0, 0), 6)
        self.assertEqual(outcome("ahead", 6, 1, 0), 4)

    def test_review_uses_wanikani_penalty(self):
        self.assertEqual(review_stage(5, 0, 0), 6)
        self.assertEqual(review_stage(8, 2, 2), 4)
        self.assertEqual(review_stage(3, 5, 5), RELEARN_FLOOR)


class ClockTests(unittest.TestCase):
    # NOW is 05:47 on Oct 9 in Jakarta; days roll over at 17:00 UTC.
    def test_unchecked_items_are_open_now(self):
        self.assertEqual(next_available(0, NOW), NOW)

    def test_a_miss_comes_back_tomorrow(self):
        self.assertEqual(next_available(RELEARN_FLOOR, NOW), datetime(2026, 10, 9, 17, 0, tzinfo=timezone.utc))

    def test_first_clean_round_waits_until_tomorrow(self):
        self.assertEqual(next_available(3, NOW), datetime(2026, 10, 9, 17, 0, tzinfo=timezone.utc))

    def test_second_clean_round_waits_two_days(self):
        self.assertEqual(next_available(4, NOW), datetime(2026, 10, 10, 17, 0, tzinfo=timezone.utc))

    def test_late_night_practice_is_still_due_the_next_morning(self):
        late = datetime(2026, 10, 9, 16, 50, tzinfo=timezone.utc)  # 23:50 in Jakarta
        self.assertEqual(next_available(3, late), datetime(2026, 10, 9, 17, 0, tzinfo=timezone.utc))

    def test_guru_waits_a_week_rounded_down(self):
        self.assertEqual(next_available(GURU, NOW), datetime(2026, 10, 15, 21, 0, tzinfo=timezone.utc))
        self.assertIsNone(next_available(9, NOW))

    def test_mode_for(self):
        self.assertEqual(mode_for(0, NOW, NOW), "check")
        self.assertEqual(mode_for(2, NOW - timedelta(minutes=1), NOW), "relearn")
        self.assertEqual(mode_for(2, None, NOW), "relearn")
        self.assertEqual(mode_for(6, NOW - timedelta(minutes=1), NOW), "reviews")
        self.assertEqual(mode_for(6, NOW + timedelta(days=3), NOW), "ahead")
        self.assertIsNone(mode_for(9, None, NOW))

    def test_relearn_done_today_only_counts_as_early_practice(self):
        self.assertEqual(mode_for(3, NOW + timedelta(hours=10), NOW), "ahead")


class SummaryTests(unittest.TestCase):
    def item(self, kind, stage, available_at=None):
        return {"type": kind, "in_course": True, "stage": stage,
                "bucket": stage_bucket(stage), "available_at": available_at}

    def test_counts_and_next_mode(self):
        items = [self.item("kanji", 5, "2026-10-20T00:00:00+00:00") for _ in range(9)]
        items.append(self.item("kanji", 6, "2026-10-08T10:00:00+00:00"))
        items.append(self.item("radical", 2, NOW.isoformat()))
        items.append(self.item("vocabulary", 0, NOW.isoformat()))
        summary = level_summary(items, (NOW, None, 0), NOW)
        self.assertEqual((summary["reviews"], summary["relearn"], summary["check"], summary["ahead"]), (1, 1, 1, 9))
        self.assertEqual(summary["next_mode"], "reviews")
        self.assertEqual((summary["kanji_guru"], summary["kanji_needed"]), (10, 9))
        self.assertTrue(summary["next_review_at"].startswith("2026-10-20"))

    def test_relearn_waiting_for_tomorrow_is_not_due(self):
        summary = level_summary([self.item("kanji", 3, "2026-10-09T17:00:00+00:00")], (NOW, None, 0), NOW)
        self.assertEqual((summary["relearn"], summary["ahead"]), (0, 1))
        self.assertIsNone(summary["next_mode"])
        self.assertTrue(summary["next_review_at"].startswith("2026-10-09T17"))

    def test_buckets(self):
        self.assertEqual(stage_bucket(0), "unchecked")
        self.assertEqual(stage_bucket(3), "relearn")
        self.assertEqual(stage_bucket(9), "burned")


class FakeCourseDb:
    def __init__(self, meaning="Big", readings=None, raw=None, stage=0, available_at=NOW):
        self.available_at = available_at
        self.meaning = meaning
        self.readings = readings or [{"reading": "だい", "accepted_answer": True}]
        self.raw = raw or {}
        self.stage = stage
        self.meaning_ok = False
        self.reading_ok = False
        self.meaning_wrong = 0
        self.reading_wrong = 0
        self.updates = []

    def has_relation(self, name):
        return True

    def execute(self, sql, args=None, fetch=False):
        if "meaning_taken" in sql:
            return []
        if "meaning_blacklist" in sql:
            return [(self.raw,)]
        if "from course_items" in sql and fetch:
            return [(
                1, self.stage, self.available_at,
                self.meaning_ok, self.reading_ok, self.meaning_wrong, self.reading_wrong,
                "kanji", self.meaning,
                [{"meaning": self.meaning, "primary": True}],
                self.readings,
                self.raw,
            )]
        if "count(*) filter (where s.object_type = 'kanji')" in sql:
            return [(10, 0, None)]
        if "select meanings, readings from wk_subjects" in sql:
            return [([{"meaning": self.meaning}], self.readings)]
        if "update course_items" in sql:
            self.updates.append(args)
            if args and "srs_stage" not in sql:
                self.meaning_ok, self.reading_ok, self.meaning_wrong, self.reading_wrong = args[:4]
            elif args:
                self.stage = args[0]
                if not args[2]:  # keep_clock
                    self.available_at = args[3]
                self.meaning_ok = self.reading_ok = False
                self.meaning_wrong = self.reading_wrong = 0
            return []
        return []


class AnswerTests(unittest.TestCase):
    def test_a_near_miss_shakes(self):
        db = FakeCourseDb()
        result = answer(db, 1, "meaning", text="bgi")
        self.assertTrue(result["retry"])
        self.assertTrue(result["close"])
        self.assertIn("spelling", result["hint"])
        self.assertEqual(db.updates, [])

    def test_second_look_counts_a_near_miss(self):
        db = FakeCourseDb()
        result = answer(db, 1, "meaning", text="bgi", second_look=True)
        self.assertFalse(result.get("retry"))
        self.assertFalse(result["correct"])
        self.assertTrue(db.updates)

    def test_a_missed_check_stays_open_until_it_is_right(self):
        db = FakeCourseDb()
        missed = answer(db, 1, "meaning", gave_up=True)
        self.assertFalse(missed["item_done"])
        self.assertFalse(db.meaning_ok)
        self.assertFalse(answer(db, 1, "reading", text="だい")["item_done"])
        done = answer(db, 1, "meaning", text="big")
        self.assertTrue(done["item_done"])
        self.assertEqual(done["stage"], RELEARN_FLOOR)

    def test_a_clean_check_still_goes_straight_to_guru(self):
        db = FakeCourseDb()
        answer(db, 1, "meaning", text="big")
        self.assertEqual(answer(db, 1, "reading", text="だい")["stage"], GURU)

    def test_only_one_clean_round_counts_per_day(self):
        db = FakeCourseDb(stage=2)
        for _ in range(3):
            answer(db, 1, "meaning", text="big")
            result = answer(db, 1, "reading", text="だい")
        self.assertEqual(result["mode"], "ahead")
        self.assertEqual(result["stage"], 3)


if __name__ == "__main__":
    unittest.main()

