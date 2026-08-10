"""Tests for parametric exam auto-generation (Issue 5.2)."""

import random
from decimal import Decimal

import pytest

from app.services.exam_auto_generation import (
    ANY_DIFFICULTY_BUCKET,
    DEFAULT_MARKS_BY_DIFFICULTY,
    DIFFICULTY_LEVELS,
    InsufficientQuestionsError,
    _compute_reconciliation_plan,
    _mandatory_difficulty_errors,
    _mandatory_overflow_error,
    _select_removal_candidates,
    _validate_distribution_against_config,
    apply_difficulty_distribution,
    bucket_levels,
    bucket_of,
    calculate_marks_by_difficulty,
    normalize_distribution,
    resolve_default_marks,
    target_counts,
)


class TestDistributionHelpers:
    def test_mandatory_difficulty_errors_for_missing_metadata(self):
        errors = _mandatory_difficulty_errors(
            [{"question_id": 42, "difficulty": None}]
        )
        assert len(errors) == 1
        assert "Mandatory question 42" in errors[0]

    def test_mandatory_difficulty_errors_empty_for_valid_rows(self):
        assert _mandatory_difficulty_errors(
            [{"question_id": 1, "difficulty": "easy"}]
        ) == []

    def test_normalize_distribution_fills_missing_levels(self):
        assert normalize_distribution({"easy": 2}) == {
            "easy": 2,
            "medium": 0,
            "hard": 0,
        }

    def test_calculate_marks_by_difficulty_uses_defaults(self):
        assert calculate_marks_by_difficulty("easy") == Decimal("1")
        assert calculate_marks_by_difficulty("medium") == DEFAULT_MARKS_BY_DIFFICULTY["medium"]
        assert calculate_marks_by_difficulty("hard") == Decimal("3")

    def test_calculate_marks_by_difficulty_uses_custom_map(self):
        custom = {"easy": Decimal("2.5"), "medium": Decimal("4"), "hard": Decimal("6")}
        assert calculate_marks_by_difficulty("medium", custom) == Decimal("4")


class TestResolveDefaultMarks:
    def test_falls_back_to_difficulty_default_with_no_points_or_override(self):
        assert resolve_default_marks(None, "medium") == DEFAULT_MARKS_BY_DIFFICULTY["medium"]

    def test_uses_points_when_no_override_is_given(self):
        assert resolve_default_marks(Decimal("2.5"), "easy") == Decimal("2.5")

    def test_zero_points_falls_back_to_difficulty_default_instead_of_zero_marks(self):
        # points == 0 is a legitimate bank-level "ungraded" default (see
        # QuestionCreate.points), but exam_question.marks must stay positive
        # -- Finalize rejects any active question with marks <= 0 -- so this
        # must land on the difficulty default, not propagate a 0.
        assert resolve_default_marks(Decimal("0"), "medium") == DEFAULT_MARKS_BY_DIFFICULTY["medium"]
        assert resolve_default_marks(0, "hard") == Decimal("3")

    def test_uses_points_when_marks_by_difficulty_is_none(self):
        assert resolve_default_marks(Decimal("4"), "hard", None) == Decimal("4")

    def test_explicit_override_for_this_difficulty_wins_over_points(self):
        override = {"easy": Decimal("9")}
        assert resolve_default_marks(Decimal("2.5"), "easy", override) == Decimal("9")

    def test_points_wins_when_override_does_not_cover_this_difficulty(self):
        # A partial marks_by_difficulty override (only "easy" here) doesn't
        # count as an explicit decision for "medium" -- points still applies.
        override = {"easy": Decimal("9")}
        assert resolve_default_marks(Decimal("2.5"), "medium", override) == Decimal("2.5")

    def test_partial_override_falls_through_to_difficulty_default_for_uncovered_level(self):
        # A partial marks_by_difficulty override (only "easy" here) doesn't
        # cover "medium", and there's no points either -- this must land on
        # DEFAULT_MARKS_BY_DIFFICULTY["medium"], not calculate_marks_by_
        # difficulty's flat-1 fallback for a key its dict doesn't contain.
        # This is exactly the case the auto-generation UI produces whenever
        # an instructor edits only one difficulty's marks field.
        override = {"easy": Decimal("9")}
        expected = DEFAULT_MARKS_BY_DIFFICULTY["medium"]
        assert resolve_default_marks(None, "medium", override) == expected

    def test_partial_override_does_not_leak_into_an_uncovered_level_with_custom_values(self):
        # Same as above but with a non-default custom map, to prove the
        # fallback truly ignores the caller's partial dict for an uncovered
        # difficulty rather than merely happening to match the default.
        override = {"easy": Decimal("9")}
        assert resolve_default_marks(None, "hard", override) == Decimal("3")

    def test_accepts_a_float_points_value(self):
        assert resolve_default_marks(2.5, "easy") == Decimal("2.5")

    def test_blank_count_scales_the_difficulty_default(self):
        # A five-blank cloze is five answers' worth of work, so it must not
        # enter the exam on the same flat 2 marks a one-line MCQ gets.
        expected = DEFAULT_MARKS_BY_DIFFICULTY["medium"] * 5
        assert resolve_default_marks(None, "medium", blank_count=5) == expected

    def test_blank_count_does_not_scale_points(self):
        # A Respondus "Points:" directive is a total for the question, not a
        # per-blank figure, so an imported 4 stays 4 across three blanks.
        assert resolve_default_marks(Decimal("4"), "hard", blank_count=3) == Decimal("4")

    def test_blank_count_does_not_scale_an_explicit_override(self):
        # "medium is worth 2 on this exam" is a decision the instructor just
        # made by hand; scaling it to 6 behind their back is worse than the
        # underweighting the blank_count multiplier exists to fix.
        override = {"medium": Decimal("2")}
        assert resolve_default_marks(None, "medium", override, blank_count=3) == Decimal("2")

    def test_absent_or_single_blank_leaves_the_difficulty_default_alone(self):
        # Short answer and MC/MA/TF report 0 blanks, and a cloze whose blanks
        # were never recorded must still be worth its plain default.
        expected = DEFAULT_MARKS_BY_DIFFICULTY["medium"]
        assert resolve_default_marks(None, "medium", blank_count=None) == expected
        assert resolve_default_marks(None, "medium", blank_count=0) == expected
        assert resolve_default_marks(None, "medium", blank_count=1) == expected

    def test_zero_points_still_scales_by_blank_count(self):
        # points == 0 falls through to the difficulty default (see above), and
        # that fallback is the branch blank_count scales.
        expected = DEFAULT_MARKS_BY_DIFFICULTY["easy"] * 4
        assert resolve_default_marks(Decimal("0"), "easy", blank_count=4) == expected


class TestApplyDifficultyDistribution:
    def test_samples_exact_counts_per_level(self):
        import random

        available = {
            "easy": [{"question_id": 1}, {"question_id": 2}, {"question_id": 3}],
            "medium": [{"question_id": 4}, {"question_id": 5}],
            "hard": [{"question_id": 6}],
        }
        selected = apply_difficulty_distribution(
            available,
            {"easy": 2, "medium": 1, "hard": 1},
            random.Random(7),
        )
        assert len(selected) == 4
        easy_ids = {row["question_id"] for row in selected if row["question_id"] in {1, 2, 3}}
        assert len(easy_ids) == 2

    def test_raises_when_not_enough_questions(self):
        import random

        available = {"easy": [{"question_id": 1}], "medium": [], "hard": []}
        with pytest.raises(InsufficientQuestionsError):
            apply_difficulty_distribution(
                available,
                {"easy": 2, "medium": 0, "hard": 0},
                random.Random(1),
            )

    def test_is_deterministic_with_seed(self):
        import random

        available = {
            "easy": [{"question_id": i} for i in range(1, 6)],
            "medium": [{"question_id": i} for i in range(6, 11)],
            "hard": [{"question_id": i} for i in range(11, 14)],
        }
        distribution = {"easy": 2, "medium": 3, "hard": 1}
        first = apply_difficulty_distribution(available, distribution, random.Random("seed-a"))
        second = apply_difficulty_distribution(available, distribution, random.Random("seed-a"))
        assert [row["question_id"] for row in first] == [row["question_id"] for row in second]


def _row(question_id, difficulty=None, is_mandatory=False, exam_question_id=None):
    return {
        "exam_question_id": exam_question_id or question_id,
        "question_id": question_id,
        "difficulty": difficulty,
        "is_mandatory": is_mandatory,
        "marks": Decimal("1"),
        "question_text": f"Q{question_id}",
    }


class TestSelectRemovalCandidates:
    def test_prefers_non_mandatory_before_mandatory(self):
        rows = [
            _row(1, is_mandatory=True),
            _row(2, is_mandatory=False),
            _row(3, is_mandatory=True),
            _row(4, is_mandatory=False),
        ]
        selected = _select_removal_candidates(rows, 2, random.Random(1))
        assert len(selected) == 2
        assert all(not row["is_mandatory"] for row in selected)

    def test_never_returns_mandatory_rows_even_when_count_exceeds_non_mandatory(self):
        rows = [
            _row(1, is_mandatory=True),
            _row(2, is_mandatory=False),
        ]
        selected = _select_removal_candidates(rows, 2, random.Random(1))
        assert {row["question_id"] for row in selected} == {2}
        assert all(not row["is_mandatory"] for row in selected)

    def test_returns_empty_for_non_positive_count(self):
        rows = [_row(1)]
        assert _select_removal_candidates(rows, 0, random.Random(1)) == []


class TestComputeReconciliationPlan:
    def test_growth_covered_partly_by_reinclude_candidates(self):
        # Target easy count grows from 1 -> 4: 3 more needed. Two excluded
        # easy rows are already sitting there and should be used first;
        # the remaining 1 must come from the pool.
        target = {"easy": 4, "medium": 0, "hard": 0}
        included_by_difficulty = {"easy": 1, "medium": 0, "hard": 0}
        excluded_rows = {
            "easy": [_row(10, "easy"), _row(11, "easy")],
            "medium": [],
            "hard": [],
        }
        included_rows = {"easy": [_row(1, "easy")], "medium": [], "hard": []}
        available = {"easy": 5, "medium": 0, "hard": 0}

        plan = _compute_reconciliation_plan(
            target, included_by_difficulty, excluded_rows, included_rows, available
        )

        assert plan.added_by_difficulty["easy"] == 3
        assert [row["question_id"] for row in plan.reinclude_candidates_by_difficulty["easy"]] == [10, 11]
        assert plan.fresh_needed_by_difficulty["easy"] == 1
        assert not plan.has_shortfall

    def test_growth_uses_only_as_many_reincludes_as_needed(self):
        target = {"easy": 2, "medium": 0, "hard": 0}
        included_by_difficulty = {"easy": 1, "medium": 0, "hard": 0}
        excluded_rows = {"easy": [_row(10, "easy"), _row(11, "easy"), _row(12, "easy")], "medium": [], "hard": []}
        included_rows = {"easy": [_row(1, "easy")], "medium": [], "hard": []}
        available = {"easy": 5, "medium": 0, "hard": 0}

        plan = _compute_reconciliation_plan(
            target, included_by_difficulty, excluded_rows, included_rows, available
        )

        assert len(plan.reinclude_candidates_by_difficulty["easy"]) == 1
        assert plan.fresh_needed_by_difficulty["easy"] == 0

    def test_shrink_flags_mandatory_conflict_when_non_mandatory_insufficient(self):
        target = {"easy": 0, "medium": 0, "hard": 0}
        included_by_difficulty = {"easy": 2, "medium": 0, "hard": 0}
        included_rows = {
            "easy": [_row(1, "easy", is_mandatory=True), _row(2, "easy", is_mandatory=False)],
            "medium": [],
            "hard": [],
        }
        excluded_rows = {"easy": [], "medium": [], "hard": []}
        available = {"easy": 0, "medium": 0, "hard": 0}

        plan = _compute_reconciliation_plan(
            target, included_by_difficulty, excluded_rows, included_rows, available,
            rng=random.Random(1),
        )

        assert plan.removed_by_difficulty["easy"] == 2
        removed_ids = {row["question_id"] for row in plan.remove_candidates_by_difficulty["easy"]}
        assert removed_ids == {2}
        assert not any(row["is_mandatory"] for row in plan.remove_candidates_by_difficulty["easy"])
        assert plan.mandatory_conflict["easy"] == 1
        assert plan.has_mandatory_conflict

    def test_shrink_no_mandatory_conflict_when_non_mandatory_is_enough(self):
        target = {"easy": 1, "medium": 0, "hard": 0}
        included_by_difficulty = {"easy": 3, "medium": 0, "hard": 0}
        included_rows = {
            "easy": [
                _row(1, "easy", is_mandatory=True),
                _row(2, "easy", is_mandatory=False),
                _row(3, "easy", is_mandatory=False),
            ],
            "medium": [],
            "hard": [],
        }
        excluded_rows = {"easy": [], "medium": [], "hard": []}
        available = {"easy": 0, "medium": 0, "hard": 0}

        plan = _compute_reconciliation_plan(
            target, included_by_difficulty, excluded_rows, included_rows, available,
            rng=random.Random(1),
        )

        assert plan.mandatory_conflict["easy"] == 0
        assert not plan.has_mandatory_conflict

    def test_shrink_never_touches_mandatory_when_non_mandatory_is_enough(self):
        target = {"easy": 1, "medium": 0, "hard": 0}
        included_by_difficulty = {"easy": 3, "medium": 0, "hard": 0}
        included_rows = {
            "easy": [
                _row(1, "easy", is_mandatory=True),
                _row(2, "easy", is_mandatory=False),
                _row(3, "easy", is_mandatory=False),
            ],
            "medium": [],
            "hard": [],
        }
        excluded_rows = {"easy": [], "medium": [], "hard": []}
        available = {"easy": 0, "medium": 0, "hard": 0}

        plan = _compute_reconciliation_plan(
            target, included_by_difficulty, excluded_rows, included_rows, available,
            rng=random.Random(1),
        )

        assert plan.removed_by_difficulty["easy"] == 2
        assert all(not row["is_mandatory"] for row in plan.remove_candidates_by_difficulty["easy"])

    def test_distribution_only_edit_with_same_total(self):
        # Total stays 4 but shifts one slot from medium to hard.
        target = {"easy": 2, "medium": 0, "hard": 2}
        included_by_difficulty = {"easy": 2, "medium": 1, "hard": 1}
        included_rows = {
            "easy": [_row(1, "easy"), _row(2, "easy")],
            "medium": [_row(3, "medium")],
            "hard": [_row(4, "hard")],
        }
        excluded_rows = {"easy": [], "medium": [], "hard": []}
        available = {"easy": 0, "medium": 0, "hard": 5}

        plan = _compute_reconciliation_plan(
            target, included_by_difficulty, excluded_rows, included_rows, available,
            rng=random.Random(1),
        )

        assert plan.added_by_difficulty["hard"] == 1
        assert plan.removed_by_difficulty["medium"] == 1
        assert plan.added_by_difficulty["easy"] == 0
        assert plan.removed_by_difficulty["easy"] == 0

    def test_shortfall_detection_when_pool_cannot_cover_gap(self):
        target = {"easy": 5, "medium": 0, "hard": 0}
        included_by_difficulty = {"easy": 1, "medium": 0, "hard": 0}
        included_rows = {"easy": [_row(1, "easy")], "medium": [], "hard": []}
        excluded_rows = {"easy": [_row(10, "easy")], "medium": [], "hard": []}
        available = {"easy": 1, "medium": 0, "hard": 0}

        plan = _compute_reconciliation_plan(
            target, included_by_difficulty, excluded_rows, included_rows, available
        )

        # Needs 4 more; 1 reinclude candidate covers 1, leaving 3 needed;
        # only 1 available in the pool -> shortfall of 2.
        assert plan.fresh_needed_by_difficulty["easy"] == 3
        assert plan.shortfall["easy"] == 2
        assert plan.has_shortfall

    def test_no_shortfall_when_pool_exactly_covers_gap(self):
        target = {"easy": 3, "medium": 0, "hard": 0}
        included_by_difficulty = {"easy": 1, "medium": 0, "hard": 0}
        included_rows = {"easy": [_row(1, "easy")], "medium": [], "hard": []}
        excluded_rows = {"easy": [], "medium": [], "hard": []}
        available = {"easy": 2, "medium": 0, "hard": 0}

        plan = _compute_reconciliation_plan(
            target, included_by_difficulty, excluded_rows, included_rows, available
        )

        assert plan.fresh_needed_by_difficulty["easy"] == 2
        assert not plan.has_shortfall

    def test_no_change_when_target_matches_current(self):
        target = {"easy": 2, "medium": 0, "hard": 0}
        included_by_difficulty = {"easy": 2, "medium": 0, "hard": 0}
        included_rows = {"easy": [_row(1, "easy"), _row(2, "easy")], "medium": [], "hard": []}
        excluded_rows = {"easy": [], "medium": [], "hard": []}
        available = {"easy": 0, "medium": 0, "hard": 0}

        plan = _compute_reconciliation_plan(
            target, included_by_difficulty, excluded_rows, included_rows, available
        )

        assert plan.added_by_difficulty == {"easy": 0, "medium": 0, "hard": 0}
        assert plan.removed_by_difficulty == {"easy": 0, "medium": 0, "hard": 0}
        assert not plan.has_shortfall


class TestUntargetedDifficulty:
    """Auto-generation with difficulty targeting off ("give me N questions").

    The doc's ordinary workflow: the instructor sets Questions per exam and
    nothing else. Stored as an empty difficulty_distribution, which collapses
    every question into the single ANY_DIFFICULTY_BUCKET pseudo-level.
    """

    def test_bucket_levels_switches_on_whether_a_split_was_asked_for(self):
        assert bucket_levels({}) == (ANY_DIFFICULTY_BUCKET,)
        assert bucket_levels({"easy": 0, "medium": 0, "hard": 0}) == (ANY_DIFFICULTY_BUCKET,)
        assert bucket_levels({"easy": 3}) == DIFFICULTY_LEVELS

    def test_bucket_of_handles_a_difficulty_less_question(self):
        # Defensive only: question.difficulty is NOT NULL in the schema.
        assert bucket_of(None, (ANY_DIFFICULTY_BUCKET,)) == ANY_DIFFICULTY_BUCKET
        assert bucket_of("easy", (ANY_DIFFICULTY_BUCKET,)) == ANY_DIFFICULTY_BUCKET
        # Under a split there is no band to count such a question in.
        assert bucket_of(None, DIFFICULTY_LEVELS) is None

    def test_target_counts_uses_questions_per_exam_when_untargeted(self):
        assert target_counts({}, 10, (ANY_DIFFICULTY_BUCKET,)) == {ANY_DIFFICULTY_BUCKET: 10}
        assert target_counts({"easy": 4, "medium": 6}, 10, DIFFICULTY_LEVELS) == {
            "easy": 4, "medium": 6, "hard": 0,
        }

    def test_selection_draws_the_requested_count_ignoring_difficulty(self):
        available = {
            ANY_DIFFICULTY_BUCKET: [
                {"question_id": i, "difficulty": None} for i in range(1, 11)
            ]
        }
        selected = apply_difficulty_distribution(
            available,
            {ANY_DIFFICULTY_BUCKET: 4},
            random.Random(7),
            (ANY_DIFFICULTY_BUCKET,),
        )
        assert len(selected) == 4
        assert len({row["question_id"] for row in selected}) == 4

    def test_selection_raises_when_the_pool_is_too_small(self):
        available = {ANY_DIFFICULTY_BUCKET: [{"question_id": 1, "difficulty": "easy"}]}
        with pytest.raises(InsufficientQuestionsError) as exc:
            apply_difficulty_distribution(
                available,
                {ANY_DIFFICULTY_BUCKET: 3},
                random.Random(1),
                (ANY_DIFFICULTY_BUCKET,),
            )
        # The message must not talk about a difficulty distribution the
        # instructor never configured.
        assert "need 2 more question" in str(exc.value)
        assert "difficulty distribution" not in str(exc.value)

    def test_mandatory_questions_need_no_difficulty_when_untargeted(self):
        rows = [{"question_id": 42, "difficulty": None}]
        assert _mandatory_difficulty_errors(rows, (ANY_DIFFICULTY_BUCKET,)) == []
        assert len(_mandatory_difficulty_errors(rows, DIFFICULTY_LEVELS)) == 1

    def test_more_mandatory_than_slots_is_blocked(self):
        # The doc's "6 mandatory but the exam only allows 5" rule.
        assert _mandatory_overflow_error(6, 5).startswith("6 mandatory questions selected")
        assert _mandatory_overflow_error(5, 5) is None
        assert _mandatory_overflow_error(1, 1) is None

    def test_validate_distribution_only_checks_the_count_when_untargeted(self):
        assert _validate_distribution_against_config({}, 10, (ANY_DIFFICULTY_BUCKET,)) == []
        assert _validate_distribution_against_config({}, 0, (ANY_DIFFICULTY_BUCKET,)) != []

    def test_reconciliation_plans_by_total_when_untargeted(self):
        levels = (ANY_DIFFICULTY_BUCKET,)
        target = {ANY_DIFFICULTY_BUCKET: 5}
        included_rows = {ANY_DIFFICULTY_BUCKET: [_row(i, None) for i in range(1, 4)]}
        excluded_rows = {ANY_DIFFICULTY_BUCKET: []}

        plan = _compute_reconciliation_plan(
            target,
            {ANY_DIFFICULTY_BUCKET: 3},
            excluded_rows,
            included_rows,
            {ANY_DIFFICULTY_BUCKET: 10},
            levels=levels,
        )

        assert plan.added_by_difficulty == {ANY_DIFFICULTY_BUCKET: 2}
        assert plan.fresh_needed_by_difficulty == {ANY_DIFFICULTY_BUCKET: 2}
        assert not plan.has_shortfall
        assert not plan.has_mandatory_conflict

    def test_reconciliation_shrink_protects_mandatory_when_untargeted(self):
        levels = (ANY_DIFFICULTY_BUCKET,)
        rows = [_row(1, None), _row(2, None)]
        rows[0]["is_mandatory"] = True
        rows[1]["is_mandatory"] = True

        plan = _compute_reconciliation_plan(
            {ANY_DIFFICULTY_BUCKET: 1},
            {ANY_DIFFICULTY_BUCKET: 2},
            {ANY_DIFFICULTY_BUCKET: []},
            {ANY_DIFFICULTY_BUCKET: rows},
            {ANY_DIFFICULTY_BUCKET: 0},
            levels=levels,
        )

        assert plan.has_mandatory_conflict
        assert plan.mandatory_conflict[ANY_DIFFICULTY_BUCKET] == 1
