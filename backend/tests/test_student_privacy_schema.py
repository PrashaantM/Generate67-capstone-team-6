"""Static guards for canonical student privacy schema parity."""

from pathlib import Path


REPO_ROOT = Path(__file__).resolve().parents[2]
MIGRATION = (
    REPO_ROOT
    / "infrastructure"
    / "database"
    / "migrations"
    / "0030_student_privacy_identity_and_retention.sql"
)
FRESH_INIT = (
    REPO_ROOT
    / "infrastructure"
    / "database"
    / "init"
    / "18_course_member_and_anonymous_id.sql"
)


def _normalized(path: Path) -> str:
    return " ".join(path.read_text(encoding="utf-8").lower().split())


def test_migration_sets_opaque_database_default_for_anonymous_id():
    sql = _normalized(MIGRATION)

    assert "alter column anonymous_id set not null" in sql
    assert "alter column anonymous_id set default" in sql
    assert "gen_random_bytes(12)" in sql
    assert "'stu-'" in sql
    assert "create unique index if not exists student_anonymous_id_unique" in sql


def test_fresh_init_matches_privacy_identity_invariants():
    migration = _normalized(MIGRATION)
    fresh = _normalized(FRESH_INIT)

    required = (
        "alter column anonymous_id set not null",
        "alter column anonymous_id set default",
        "gen_random_bytes(12)",
        "alter column student_number drop not null",
        "pii_scrubbed_at",
        "pii_scrubbed_by",
        "create unique index if not exists student_anonymous_id_unique",
    )

    for fragment in required:
        assert fragment in migration
        assert fragment in fresh


def test_legacy_pk_derived_ids_are_rotated_in_upgrade_and_fresh_init():
    for path in (MIGRATION, FRESH_INIT):
        sql = _normalized(path)
        assert "anonymous_id ~ '^s[0-9]{6}$'" in sql
        assert "gen_random_bytes(12)" in sql
