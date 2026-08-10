"""
Exam result analytics helpers for UR2.12 summary statistics.
"""

from collections import defaultdict
from math import ceil, sqrt
from statistics import median, pstdev

from app.schemas.questions import MANUALLY_GRADED_QUESTION_TYPES
from app.services.variant_labels import fetch_variant_version_map


SCORE_DISTRIBUTION_BUCKETS = (
    ("0-49%", 0, 50),
    ("50-59%", 50, 60),
    ("60-69%", 60, 70),
    ("70-79%", 70, 80),
    ("80-89%", 80, 90),
    ("90-100%", 90, 100),
)

#: Bumped whenever compute_exam_summary's returned shape changes.
#:
#: exam_analytics_cache stores the whole summary as jsonb and nothing
#: invalidates it when the code changes, so a row cached before a new field was
#: added keeps being served without it -- the field simply never reaches the
#: client, for as long as the exam's results are untouched. Readers compare this
#: against the cached row and recompute on a mismatch, so adding a field means
#: bumping this and nothing else.
EXAM_SUMMARY_SCHEMA_VERSION = 2

# Shared by the two writers of exam_analytics_cache: analysis.py's
# get_exam_summary (cache-miss fallback) and the worker's compute_analytics
# task. Both cache a compute_exam_summary(..., variant_id=None) result under
# the same shape, so they share one upsert statement rather than keeping two
# copies in sync by hand.
UPSERT_EXAM_ANALYTICS_CACHE_SQL = """
    INSERT INTO exam_analytics_cache (exam_id, summary, computed_at)
    VALUES ($1, $2::jsonb, now())
    ON CONFLICT (exam_id) DO UPDATE
    SET summary = $2::jsonb, computed_at = now()
"""


async def request_exam_analytics_refresh(db, exam_id: int) -> None:
    """Queue a cached-summary rebuild and drop the stale cached row.

    Every writer that changes an exam's results must touch
    analytics_refresh_queue before exam_analytics_cache. compute_analytics
    (worker/worker_app/tasks.py) claims a queue row before it can know which
    cache row to touch, so its lock order is fixed as queue-then-cache; a
    request handler locking cache-then-queue for the same exam could deadlock
    against it. Callers share this helper rather than repeating the pair, so
    that order cannot drift.

    Dropping the cache immediately (rather than waiting for the worker to
    overwrite it) means a request landing before the next worker poll
    recomputes live instead of serving pre-change numbers. If the worker never
    runs, this costs a cache warm, not correctness.
    """
    await db.execute(
        """
        INSERT INTO analytics_refresh_queue (exam_id)
        VALUES ($1)
        ON CONFLICT (exam_id) DO UPDATE SET requested_at = now()
        """,
        exam_id,
    )
    await db.execute(
        "DELETE FROM exam_analytics_cache WHERE exam_id = $1",
        exam_id,
    )


def _to_float(value) -> float:
    if value is None:
        return 0.0
    return float(value)


def _validate_item_values(
    item_score_values: list[float],
    total_scores: list[float],
) -> None:
    if len(item_score_values) != len(total_scores):
        raise ValueError(
            "Correctness values and total scores must have the same length."
        )


def calculate_median_percentage(values: list[float]) -> float:
    if not values:
        return 0.0
    return round(float(median(values)), 2)


def calculate_standard_deviation(values: list[float]) -> float:
    if len(values) < 2:
        return 0.0
    return round(float(pstdev(values)), 2)


def build_score_distribution(percentages: list[float]) -> list[dict]:
    invalid_percentages = [
        value
        for value in percentages
        if value < 0 or value > 100
    ]
    if invalid_percentages:
        raise ValueError("Percentages must be between 0 and 100.")

    buckets = []

    for index, (label, lower, upper) in enumerate(
        SCORE_DISTRIBUTION_BUCKETS
    ):
        is_last_bucket = index == len(SCORE_DISTRIBUTION_BUCKETS) - 1

        if is_last_bucket:
            count = sum(
                1
                for value in percentages
                if lower <= value <= upper
            )
        else:
            count = sum(
                1
                for value in percentages
                if lower <= value < upper
            )

        buckets.append({"label": label, "count": count})

    return buckets


def summarize_percentages(percentages: list[float]) -> dict:
    if not percentages:
        return {
            "student_count": 0,
            "average_percentage": 0.0,
            "standard_deviation": 0.0,
            "median_percentage": 0.0,
            "min_percentage": 0.0,
            "max_percentage": 0.0,
        }

    return {
        "student_count": len(percentages),
        "average_percentage": round(sum(percentages) / len(percentages), 2),
        "standard_deviation": calculate_standard_deviation(percentages),
        "median_percentage": calculate_median_percentage(percentages),
        "min_percentage": round(min(percentages), 2),
        "max_percentage": round(max(percentages), 2),
    }


def calculate_question_difficulty(
    item_score_values: list[float],
) -> float:
    if not item_score_values:
        return 0.0

    return round(
        sum(item_score_values) / len(item_score_values),
        4,
    )


def calculate_point_biserial(
    item_score_values: list[float],
    total_scores: list[float],
) -> float:
    _validate_item_values(item_score_values, total_scores)

    if len(item_score_values) < 2:
        return 0.0

    item_score_deviation = pstdev(item_score_values)
    total_score_deviation = pstdev(total_scores)

    if item_score_deviation == 0 or total_score_deviation == 0:
        return 0.0

    item_score_mean = sum(item_score_values) / len(item_score_values)
    total_score_mean = sum(total_scores) / len(total_scores)

    covariance = sum(
        (item_score - item_score_mean)
        * (total_score - total_score_mean)
        for item_score, total_score in zip(
            item_score_values,
            total_scores,
            strict=True,
        )
    ) / len(item_score_values)

    correlation = covariance / (
        item_score_deviation * total_score_deviation
    )

    correlation = max(-1.0, min(1.0, correlation))
    return round(correlation, 4)


def calculate_discrimination_index(
    item_score_values: list[float],
    total_scores: list[float],
) -> float:
    _validate_item_values(item_score_values, total_scores)

    if len(item_score_values) < 2:
        return 0.0

    if max(total_scores) == min(total_scores):
        return 0.0

    ranked_results = sorted(
        zip(total_scores, item_score_values, strict=True),
        key=lambda result: result[0],
    )

    # item analysis commonly compares the upper and lower 27 percent
    group_size = max(1, ceil(len(ranked_results) * 0.27))

    lower_group = ranked_results[:group_size]
    upper_group = ranked_results[-group_size:]

    lower_average_score = (
        sum(item_score for _, item_score in lower_group)
        / group_size
    )
    upper_average_score = (
        sum(item_score for _, item_score in upper_group)
        / group_size
    )

    return round(upper_average_score - lower_average_score, 4)


def build_item_statistics(
    item_score_values: list[float],
    total_scores: list[float],
) -> dict:
    _validate_item_values(item_score_values, total_scores)

    return {
        "difficulty": calculate_question_difficulty(item_score_values),
        "point_biserial": calculate_point_biserial(
            item_score_values,
            total_scores,
        ),
        "discrimination_index": calculate_discrimination_index(
            item_score_values,
            total_scores,
        ),
    }


def percentage_from_row(row) -> float:
    return round(_to_float(row["percentage"]), 2)


def summarize_grading_progress(question_rows) -> dict:
    """Split an exam's questions into fully graded and still-awaiting sets.

    A manually graded response is imported with grading_status 'pending' and
    only becomes 'graded' once someone enters its marks. Until every response
    for a question is settled, that question contributes nothing to the
    statistics: including it would report a difficulty and a discrimination
    index derived from whichever responses happened to be graded first, which
    reads as a real measurement rather than a partial one.
    """
    question_marks_by_id: dict[int, float] = {}
    pending_by_question: dict[int, int] = defaultdict(int)
    manual_question_ids: set[int] = set()

    for row in question_rows:
        exam_question_id = row["exam_question_id"]
        question_marks_by_id[exam_question_id] = float(row["question_marks"])
        if row["question_type"] in MANUALLY_GRADED_QUESTION_TYPES:
            manual_question_ids.add(exam_question_id)
        if row["grading_status"] == "pending":
            pending_by_question[exam_question_id] += 1

    fully_graded_question_ids = {
        exam_question_id
        for exam_question_id in question_marks_by_id
        if pending_by_question[exam_question_id] == 0
    }

    return {
        "fully_graded_question_ids": fully_graded_question_ids,
        "awaiting_grading_question_ids": (
            set(question_marks_by_id) - fully_graded_question_ids
        ),
        "responses_awaiting_grading": sum(pending_by_question.values()),
        # Every hand-graded question, graded or not. The count of what is still
        # awaiting would drop to zero once grading finishes, and the grading
        # screen has to stay reachable after that: regrading one student's marks
        # lives there, and that is used after grading rather than during it.
        "manual_question_ids": manual_question_ids,
        # Denominator for every student's percentage. Exam-level rather than
        # per-student so two students are always compared on the same scale.
        "graded_marks_total": sum(
            marks
            for exam_question_id, marks in question_marks_by_id.items()
            if exam_question_id in fully_graded_question_ids
        ),
    }


def build_graded_percentages(question_rows, grading: dict) -> dict[int, float]:
    """Each student's percentage over the fully graded questions only.

    Used while grading is still in progress. The percentage stored on
    student_exam_result is scored against the exam's whole mark total, so an
    ungraded question contributes nothing while its marks stay in the
    denominator, understating every student by the same amount. Rescoring over
    the graded questions keeps the summary, the distribution and the
    per-variant figures consistent with the questions they are drawn from.

    Once grading finishes the stored percentage becomes authoritative again --
    the grading endpoints rewrite it whenever a mark changes -- so this is not
    used for an exam that has nothing left to grade.
    """
    graded_marks_total = grading["graded_marks_total"]
    if graded_marks_total <= 0:
        return {}

    awarded_by_student: dict[int, float] = defaultdict(float)

    for row in question_rows:
        if row["exam_question_id"] not in grading["fully_graded_question_ids"]:
            continue
        awarded_by_student[row["student_exam_result_id"]] += float(
            row["marks_awarded"]
        )

    return {
        student_exam_result_id: round(
            (awarded / graded_marks_total) * 100,
            2,
        )
        for student_exam_result_id, awarded in awarded_by_student.items()
    }


async def compute_exam_summary(
    db,
    exam_id: int,
    variant_id: int | None = None,
) -> dict:
    """
    Build the same result-statistics payload GET /analysis/exams/{exam_id}/summary
    returns, live from student_exam_result/student_question_response.

    Extracted out of the router so both the request path (a cache-miss
    fallback — see analysis.py::get_exam_summary) and the worker's
    compute_analytics task (which pre-computes the variant_id=None case
    into exam_analytics_cache) call the exact same aggregation logic.
    `db` accepts either a pooled connection from the FastAPI get_db
    dependency or a raw asyncpg.Connection acquired by the worker.
    """
    score_rows = await db.fetch(
        """
        SELECT
            ser.student_exam_result_id,
            ser.variant_id,
            ev.variant_label,
            ser.percentage
        FROM student_exam_result ser
        JOIN result_upload ru
            ON ru.upload_id = ser.upload_id
        JOIN exam_variant ev
            ON ev.variant_id = ser.variant_id
        WHERE ru.exam_id = $1
        AND ru.status = 'processed'
        AND (
            $2::integer IS NULL
            OR ser.variant_id = $2
        )
        ORDER BY
            ev.variant_label,
            ser.percentage
        """,
        exam_id,
        variant_id,
    )

    question_rows = await db.fetch(
        """
        SELECT
            eq.exam_question_id,
            eq.question_number,
            eq.marks AS question_marks,
            COALESCE(q.question_type, 'mc') AS question_type,
            q.general_feedback_correct,
            q.general_feedback_incorrect,
            ser.student_exam_result_id,
            ser.percentage,
            sqr.grading_status,
            sqr.is_correct,
            sqr.marks_awarded
        FROM student_question_response sqr
        JOIN student_exam_result ser
            ON ser.student_exam_result_id =
                sqr.student_exam_result_id
        JOIN result_upload ru
            ON ru.upload_id = ser.upload_id
        JOIN variant_question vq
            ON vq.variant_question_id =
                sqr.variant_question_id
        JOIN exam_question eq
            ON eq.exam_question_id = vq.exam_question_id
        JOIN question q
            ON q.question_id = eq.question_id
        WHERE ru.exam_id = $1
        AND ru.status = 'processed'
        AND (
            $2::integer IS NULL
            OR ser.variant_id = $2
        )
        ORDER BY
            eq.question_number,
            ser.student_exam_result_id
        """,
        exam_id,
        variant_id,
    )

    grading = summarize_grading_progress(question_rows)
    # With nothing left to grade, the stored percentage is authoritative and
    # every figure below is read from it exactly as it always was: results
    # import writes it against the exam's full mark total, and the grading
    # endpoints rewrite it whenever a mark changes. Rescoring only happens
    # while grading is in progress, when the stored value is provisional.
    grading_in_progress = bool(grading["responses_awaiting_grading"])
    percentage_by_student = (
        build_graded_percentages(question_rows, grading)
        if grading_in_progress
        else {}
    )

    def student_percentage(row) -> float | None:
        if grading_in_progress:
            return percentage_by_student.get(row["student_exam_result_id"])
        if row["percentage"] is None:
            return None
        return percentage_from_row(row)

    question_results = defaultdict(
        lambda: {
            "question_number": 0,
            "general_feedback_correct": None,
            "general_feedback_incorrect": None,
            "awaiting_grading_count": 0,
            "item_score_values": [],
            "correctness_values": [],
            "total_scores": [],
        }
    )

    for row in question_rows:
        exam_question_id = row["exam_question_id"]
        question_result = question_results[exam_question_id]
        question_result["question_number"] = row["question_number"]
        question_result["general_feedback_correct"] = row[
            "general_feedback_correct"
        ]
        question_result["general_feedback_incorrect"] = row[
            "general_feedback_incorrect"
        ]

        if row["grading_status"] == "pending":
            question_result["awaiting_grading_count"] += 1
            continue

        # A question is left out of the statistics until every student has
        # been graded for it, so a half-graded question cannot report a
        # difficulty derived from whichever responses happen to be done.
        if exam_question_id not in grading["fully_graded_question_ids"]:
            continue

        total_score = student_percentage(row)
        if total_score is None:
            continue

        question_marks = float(row["question_marks"])
        marks_awarded = float(row["marks_awarded"])

        item_score = 0.0
        if question_marks > 0:
            item_score = marks_awarded / question_marks

        question_result["item_score_values"].append(item_score)
        question_result["correctness_values"].append(bool(row["is_correct"]))
        question_result["total_scores"].append(total_score)

    questions = []

    for exam_question_id, result in question_results.items():
        item_score_values = result["item_score_values"]
        correctness_values = result["correctness_values"]
        total_scores = result["total_scores"]
        is_fully_graded = (
            exam_question_id in grading["fully_graded_question_ids"]
        )

        if is_fully_graded:
            item_statistics = build_item_statistics(
                item_score_values,
                total_scores,
            )
        else:
            item_statistics = {
                "difficulty": None,
                "point_biserial": None,
                "discrimination_index": None,
            }

        questions.append(
            {
                "exam_question_id": exam_question_id,
                "question_number": result["question_number"],
                "response_count": len(item_score_values),
                "correct_count": sum(
                    1 for is_correct in correctness_values if is_correct
                ),
                "awaiting_grading_count": result["awaiting_grading_count"],
                "is_fully_graded": is_fully_graded,
                "difficulty": item_statistics["difficulty"],
                "point_biserial": item_statistics["point_biserial"],
                "discrimination_index": item_statistics["discrimination_index"],
                "general_feedback_correct": result["general_feedback_correct"],
                "general_feedback_incorrect": result["general_feedback_incorrect"],
            }
        )

    questions.sort(key=lambda question: question["question_number"])

    # Ordered by score_rows (variant_label, then percentage) so the summary and
    # the distribution are built from the same student set as before.
    student_percentages = [
        (row, student_percentage(row))
        for row in score_rows
    ]
    percentages = [
        percentage
        for _, percentage in student_percentages
        if percentage is not None
    ]
    summary = summarize_percentages(percentages)

    # A student whose percentage cannot be worked out yet still has a result.
    # While grading is in progress a student scores None until something they
    # answered has been graded, and on an exam where every question is hand
    # graded that was all of them: the summary came back with no students at
    # all, which the analysis page reads as an import that produced nothing. It
    # then showed "no results yet" and, in the same branch, withheld the banner
    # saying grading is what is outstanding.
    if grading_in_progress:
        summary["student_count"] = len(student_percentages)

    variant_results = defaultdict(
        lambda: {
            "variant_label": "",
            "percentages": [],
        }
    )

    for row, percentage in student_percentages:
        if percentage is None:
            continue

        variant_result = variant_results[row["variant_id"]]
        variant_result["variant_label"] = row["variant_label"]
        variant_result["percentages"].append(percentage)

    version_by_id = await fetch_variant_version_map(db, exam_id)

    variants = []

    for current_variant_id, result in variant_results.items():
        variant_summary = summarize_percentages(result["percentages"])

        variants.append(
            {
                "variant_id": current_variant_id,
                "variant_label": result["variant_label"],
                "version_number": version_by_id.get(current_variant_id),
                **variant_summary,
            }
        )

    variants.sort(key=lambda variant: variant["variant_label"])

    return {
        "schema_version": EXAM_SUMMARY_SCHEMA_VERSION,
        "exam_id": exam_id,
        "selected_variant_id": variant_id,
        **summary,
        "questions_awaiting_grading": len(
            grading["awaiting_grading_question_ids"]
        ),
        "responses_awaiting_grading": grading["responses_awaiting_grading"],
        "manual_grading_question_count": len(grading["manual_question_ids"]),
        "score_distribution": build_score_distribution(percentages),
        "questions": questions,
        "variants": variants,
    }
