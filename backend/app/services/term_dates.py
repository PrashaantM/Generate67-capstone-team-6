"""
Computes default start/end dates for the platform's 5 canonical course
offering terms, given a `year`, so the New Offering UI can auto-fill
Start/End dates instead of requiring instructors to type them.

Year semantics mirror how UBC itself labels these sessions, and deliberately
differ by term family because the two families' real-world labels do:

- Winter (Winter Term 1 / Winter Term 2): `year` is the Winter session's
  September start year, e.g. entering 2026 for the "2026W" session returns
  Winter Term 1 in September-December 2026 and Winter Term 2 in
  January-April `year + 1` (2027). Winter Term 2 never shares a calendar
  year with Winter Term 1 of the same session.
- Summer (Summer Term 1 / Summer Term 2 / the combined option): `year` is
  the Summer session's own calendar year, e.g. entering 2027 for the
  "2027S" session returns dates entirely within May-August 2027. A Summer
  session is not part of the preceding Winter session's year numbering —
  it is a separate session labelled by the calendar year it actually runs
  in, so `year` is never shifted for Summer terms.

In short: `year` is always "the year printed in that session's own label"
(2026W or 2027S), not a single academic-year anchor shared across every
term. Callers (e.g. the term-templates endpoint) pass whatever `year` the
instructor entered for the specific term they're creating.
"""

from datetime import date, timedelta

MONDAY = 0
TUESDAY = 1
FRIDAY = 4

WINTER_TERM_1 = "Winter Term 1"
WINTER_TERM_2 = "Winter Term 2"
SUMMER_TERM_1 = "Summer Term 1"
SUMMER_TERM_2 = "Summer Term 2"
SUMMER_TERM_1_AND_2 = "Summer Term 1 and Summer Term 2"

CANONICAL_TERMS = [
    WINTER_TERM_1,
    WINTER_TERM_2,
    SUMMER_TERM_1,
    SUMMER_TERM_2,
    SUMMER_TERM_1_AND_2,
]


def _first_weekday_on_or_after(start: date, weekday: int) -> date:
    """Returns the first date on/after `start` that falls on the given weekday (0=Monday)."""
    days_ahead = (weekday - start.weekday()) % 7
    return start + timedelta(days=days_ahead)


def _labour_day(year: int) -> date:
    """Labour Day: the first Monday of September."""
    return _first_weekday_on_or_after(date(year, 9, 1), MONDAY)


def _roll_back_to_weekday(day: date) -> date:
    """Rolls a date back to the nearest weekday if it lands on a weekend."""
    while day.weekday() >= 5:
        day -= timedelta(days=1)
    return day


def _winter_term_1_dates(year: int) -> tuple[date, date]:
    start = _labour_day(year) + timedelta(days=1)
    end = _roll_back_to_weekday(start + timedelta(weeks=13, days=-1))
    return start, end


def _winter_term_2_dates(year: int) -> tuple[date, date]:
    next_year = year + 1
    jan_1 = date(next_year, 1, 1)
    start = _first_weekday_on_or_after(jan_1 + timedelta(days=1), TUESDAY)
    if jan_1.weekday() >= FRIDAY:
        start += timedelta(weeks=1)
    end = _roll_back_to_weekday(start + timedelta(weeks=14, days=-1))
    return start, end


def compute_term_dates(term: str, year: int) -> tuple[date, date]:
    """
    Returns (start_date, end_date) for one of CANONICAL_TERMS in the given
    session year. Raises ValueError for any other term string.
    """
    if term == WINTER_TERM_1:
        return _winter_term_1_dates(year)
    if term == WINTER_TERM_2:
        return _winter_term_2_dates(year)
    if term == SUMMER_TERM_1:
        return date(year, 5, 1), date(year, 6, 30)
    if term == SUMMER_TERM_2:
        return date(year, 7, 1), date(year, 8, 31)
    if term == SUMMER_TERM_1_AND_2:
        return date(year, 5, 1), date(year, 8, 31)

    raise ValueError(f"Unknown term: {term!r}")
