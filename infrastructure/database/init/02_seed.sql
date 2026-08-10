-- =============================================================================
-- Feature 1: Seed Users (development and testing only)
-- Owner: Thanmay (Issue #87)
-- =============================================================================
--
-- Purpose:
--   Inserts default admin, instructor, TA, and deactivated users so teammates can
--   test login, RBAC, and inactive-account handling before production data exists.
--
-- Functional requirements supported:
--   [F1-FR2]  Credentials stored as bcrypt hashes
--   [F1-FR3]  Admin and Instructor seed accounts
--   [F1-FR11] No plaintext passwords in this file
--   [F1-FR12] deactivated@example.com has is_active = FALSE
--
-- Dev credentials (document in PR / team chat — NOT for production):
--   admin@example.com        → password123  (admin, active)
--   instructor@example.com   → password123  (instructor, active)
--   instructor2@example.com  → password123  (instructor, active — UR2.20 collab demos)
--   ta@example.com           → password123  (teaching assistant, active)
--   deactivated@example.com  → password123  (inactive — login must fail)
--   Instructors invite additional TAs from a course's collaborator panel.
--
-- Hash algorithm: bcrypt ($2b$, cost factor 12)
-- Regenerate with:
--   python3 -c "import bcrypt; print(bcrypt.hashpw(b'password123', bcrypt.gensalt(12)).decode())"
--
-- Used by:
--   Khushi login API, Gabriel auth tests (#84), local Docker smoke tests
-- =============================================================================

INSERT INTO "user" (
    first_name,
    last_name,
    email,
    password_hash,
    role,
    is_active
)
VALUES
    -- Admin account — full system access after login
    (
        'Admin',
        'User',
        'admin@example.com',
        '$2b$12$E3qTNgEc6573zrElc91LR.OHW.hMTSsEO3twgfeI9rOqkRSoo5Zmy',
        'admin',
        TRUE
    ),

    -- Instructor account — standard teaching workflow access
    (
        'Instructor',
        'User',
        'instructor@example.com',
        '$2b$12$E3qTNgEc6573zrElc91LR.OHW.hMTSsEO3twgfeI9rOqkRSoo5Zmy',
        'instructor',
        TRUE
    ),

    -- Second instructor — local UR2.20 co-instructor / sharing demos only
    (
        'Instructor',
        'Two',
        'instructor2@example.com',
        '$2b$12$E3qTNgEc6573zrElc91LR.OHW.hMTSsEO3twgfeI9rOqkRSoo5Zmy',
        'instructor',
        TRUE
    ),

    -- Teaching assistant — DEMO101 membership/permissions are granted in 28_demo_ta_access.sql.
    (
        'Teaching',
        'Assistant',
        'ta@example.com',
        '$2b$12$E3qTNgEc6573zrElc91LR.OHW.hMTSsEO3twgfeI9rOqkRSoo5Zmy',
        'ta',
        TRUE
    ),

    -- Deactivated account — login must return forbidden/inactive error [F1-FR12]
    (
        'Deactivated',
        'User',
        'deactivated@example.com',
        '$2b$12$E3qTNgEc6573zrElc91LR.OHW.hMTSsEO3twgfeI9rOqkRSoo5Zmy',
        'instructor',
        FALSE
    )

-- Safe to re-run if email already exists (e.g. manual re-seed during dev)
ON CONFLICT (email) DO NOTHING;
