-- SEED DATA (DEVELOPMENT ONLY)

-- Inserts default users for local development.
-- This runs only on first database initialization.

-- Password hashes below correspond to plaintext: "changeme"
-- Generate new hash:
--   python -c "from passlib.hash import bcrypt; print(bcrypt.hash('yourpassword'))"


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
ON CONFLICT (email) DO NOTHING;i
