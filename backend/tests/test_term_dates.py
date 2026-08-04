"""Unit tests for course offering term date auto-fill logic."""

from datetime import date, timedelta

import pytest

from app.services.term_dates import CANONICAL_TERMS, compute_term_dates

MONDAY = 0
TUESDAY = 1

SAMPLE_YEARS = [2025, 2026, 2027, 2030]


@pytest.mark.parametrize("year", SAMPLE_YEARS)
def test_winter_term_1_starts_on_a_tuesday_in_september(year):
    start, end = compute_term_dates("Winter Term 1", year)

    assert start.weekday() == TUESDAY
    assert start.year == year
    assert start.month == 9
    assert end >= start


@pytest.mark.parametrize("year", SAMPLE_YEARS)
def test_winter_term_1_starts_the_day_after_labour_day(year):
    start, _ = compute_term_dates("Winter Term 1", year)

    labour_day = start - timedelta(days=1)
    assert labour_day.weekday() == MONDAY
    assert labour_day.month == 9
    assert labour_day.day <= 7


@pytest.mark.parametrize("year", SAMPLE_YEARS)
def test_winter_term_2_falls_in_the_following_year(year):
    start, end = compute_term_dates("Winter Term 2", year)

    assert start.year == year + 1
    assert end.year == year + 1
    assert start.month == 1
    assert end >= start


@pytest.mark.parametrize("year", SAMPLE_YEARS)
def test_winter_term_2_starts_on_a_tuesday_with_a_break_after_new_years(year):
    start, _ = compute_term_dates("Winter Term 2", year)

    assert start.weekday() == TUESDAY
    assert (start - date(year + 1, 1, 1)).days >= 3


@pytest.mark.parametrize("year", SAMPLE_YEARS)
def test_summer_term_1_is_may_to_june(year):
    start, end = compute_term_dates("Summer Term 1", year)

    assert start == date(year, 5, 1)
    assert end == date(year, 6, 30)


@pytest.mark.parametrize("year", SAMPLE_YEARS)
def test_summer_term_2_is_july_to_august(year):
    start, end = compute_term_dates("Summer Term 2", year)

    assert start == date(year, 7, 1)
    assert end == date(year, 8, 31)


@pytest.mark.parametrize("year", SAMPLE_YEARS)
def test_combined_summer_term_spans_both_summer_terms(year):
    start, end = compute_term_dates("Summer Term 1 and Summer Term 2", year)
    summer_1_start, _ = compute_term_dates("Summer Term 1", year)
    _, summer_2_end = compute_term_dates("Summer Term 2", year)

    assert start == summer_1_start
    assert end == summer_2_end


def test_all_canonical_terms_are_computable():
    for term in CANONICAL_TERMS:
        start, end = compute_term_dates(term, 2026)
        assert start <= end


def test_unknown_term_raises_value_error():
    with pytest.raises(ValueError):
        compute_term_dates("Fall", 2026)
