# Local Auth, God Admin, and Email Testing

How to run and verify account invites, activation, and password reset locally.

## Roles

| Role | Who | Can do |
|------|-----|--------|
| **God admin** | Email matching `GOD_ADMIN_EMAIL` (default `admin@example.com`) | Invite/resend **admins**; everything a normal admin can do |
| **Admin** | Invited by god admin | Create/manage **instructors** |
| **Instructor** | Invited by an admin | Courses, exams, results, etc. |

There is **no TA login role** in the design docs. Students do not log in.

God admin is **not** a separate DB role. It is whichever activated `admin` user matches `GOD_ADMIN_EMAIL`. To hand off ownership: create/activate the new admin, set `GOD_ADMIN_EMAIL` to their email, restart the backend.

## Seed logins (from `02_seed.sql`)

| Email | Password | Notes |
|-------|----------|--------|
| `admin@example.com` | `password123` | Default god admin when `GOD_ADMIN_EMAIL=admin@example.com` |
| `instructor@example.com` | `password123` | Active instructor |
| `deactivated@example.com` | `password123` | Inactive (cannot log in) |

## Local email = Mailpit (free)

Compose includes **Mailpit**. The backend sends SMTP to `mailpit:1025`. You read messages in the UI — nothing goes to real inboxes.

- Mailpit UI: http://localhost:8025  
- App: http://localhost:5173  
- API: http://localhost:8000  

Required `.env` (see `.env.example`):

```env
GOD_ADMIN_EMAIL=admin@example.com
EMAIL_BACKEND=smtp
SMTP_HOST=mailpit
SMTP_PORT=1025
SMTP_USE_TLS=false
SMTP_FROM_EMAIL=no-reply@examforge.local
```

```bash
docker compose up -d
```

## Password rules (new passwords only)

When activating or resetting, passwords must be:

- at least **8 characters**
- include at least one **letter**
- include at least one **number**

Example: `CampusPass1`

## Manual test plan (use `@example.com` only)

### 1) God admin invites an admin

1. Log in as `admin@example.com` / `password123`
2. Open **Admin Accounts** → **Invite Admin**
3. Invite e.g. `dept.admin@example.com`
4. Open http://localhost:8025 → open “Activate your ExamForge account”
5. Follow the link / go to `/activate-account`, enter the code + a strong password
6. Log in as that admin — you should **not** see **Admin Accounts** (god-only)

### 2) Admin invites an instructor

1. As `dept.admin@example.com`, open **Instructor Accounts** → **Add Account**
2. Invite e.g. `new.instructor@example.com`
3. Open Mailpit again → activate that instructor
4. Log in as the instructor and confirm the instructor dashboard

### 3) Forgot password

1. Log out → **Forgot your password?**
2. Request a code for an activated account
3. Read the code in Mailpit → set a new password (letter + number, 8+)

## Automated tests (Docker)

```bash
docker compose exec -T backend pytest \
  tests/test_god_admin.py \
  tests/test_password_rules.py \
  tests/test_password_reset.py \
  tests/test_password_reset_email.py \
  tests/test_account_activation.py \
  tests/test_email_service.py \
  -q

docker compose exec -T frontend npm test -- --run \
  src/tests/ForgotPasswordPage.test.jsx \
  src/tests/ActivateAccountPage.test.jsx
```

## Security notes

- Activation/reset OTPs are stored **hashed**; passwords use **bcrypt**
- Codes expire; failed guesses lock out after max attempts
- Invite emails never contain the user’s password
- Activation links only prefill email (or point at the page); the OTP is still required
- Do not commit real SMTP credentials or personal inboxes into git
