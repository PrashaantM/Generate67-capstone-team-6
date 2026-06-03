-- MCQ Exam Management Platform — Development Seed Data
--
-- Runs automatically after 01_schema.sql on first container startup.
-- DO NOT apply to staging or production.
--
-- Passwords below are bcrypt hashes of the string "changeme".
-- Generate a real hash: python -c "from passlib.hash import bcrypt; print(bcrypt.hash('yourpassword'))"

\set ON_ERROR_STOP on

INSERT INTO users (email, password_hash, role, first_name, last_name)
VALUES
    (
        'admin@example.com',
        '$2b$12$EixZaYVK1fsbw1ZfbX3OXePaWxn96p36rjOR2C4UmkBB5cxaAi1wm',
        'administrator',
        'Admin',
        'User'
    ),
    (
        'instructor@example.com',
        '$2b$12$EixZaYVK1fsbw1ZfbX3OXePaWxn96p36rjOR2C4UmkBB5cxaAi1wm',
        'instructor',
        'Test',
        'Instructor'
    )
ON CONFLICT (email) DO NOTHING;
