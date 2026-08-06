# Local Auth, God Admin, and Email Testing

How to run and verify account invites, activation, and password reset locally.

## Roles

| Role | Who | Can do |
|------|-----|--------|
| **God admin** | Email matching `GOD_ADMIN_EMAIL` (default `admin@example.com` in development) | Invite/resend **admins**; everything a normal admin can do |
| **Admin** | Invited by god admin | Create/manage **instructors** |
| **Instructor** | Invited by an admin | Courses, exams, results, etc. |

There is **no TA login role** in the design docs. Students do not log in.

God admin is **not** a separate DB role. It is whichever activated `admin` user matches `GOD_ADMIN_EMAIL`. To hand off ownership: create/activate the new admin, set `GOD_ADMIN_EMAIL` to their email, restart the backend.

Outside development, `GOD_ADMIN_EMAIL` is **required**. The API will not start if it is missing or blank.

Docker Compose passes the value through as blank when unset (`GOD_ADMIN_EMAIL: ${GOD_ADMIN_EMAIL:-}`). It does **not** inject `admin@example.com`, so a production-style compose start without the variable fails closed in the backend rather than silently promoting the seed account.

## Seed logins (from `02_seed.sql`)

| Email | Password | Notes |
|-------|----------|--------|
| `admin@example.com` | `password123` | Default god admin when `GOD_ADMIN_EMAIL=admin@example.com` |
| `instructor@example.com` | `password123` | Active instructor |
| `instructor2@example.com` | `password123` | Second active instructor for UR2.20 co-instructor testing (dev seed only) |
| `deactivated@example.com` | `password123` | Inactive (cannot log in) |

## Local email = Mailpit (dev profile only)

Mailpit is **optional** and runs only with the compose `dev` profile. The backend does not depend on it. SMTP port 1025 stays on the Docker network (not published to the host). The UI binds to loopback only.

```bash
docker compose --profile dev up -d
```

- Mailpit UI: http://127.0.0.1:8025
- App: http://localhost:5173
- API: http://localhost:8000

Required `.env` for Mailpit delivery (see `.env.example`):

```env
GOD_ADMIN_EMAIL=admin@example.com
EMAIL_BACKEND=smtp
SMTP_HOST=mailpit
SMTP_PORT=1025
SMTP_USE_TLS=false
SMTP_FROM_EMAIL=no-reply@localhost
```

Without Mailpit, leave `EMAIL_BACKEND` unset in development — emails log to the backend console.

Outside development, configure a real SMTP server. Mailpit/localhost hosts are rejected at startup.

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
4. Open http://127.0.0.1:8025 → open “Activate your account”
5. Follow the link / go to `/activate-account`, enter the code + a strong password
6. Log in as that admin — you should **not** see **Admin Accounts** (god-only)

### 2) Admin invites an instructor

1. As `dept.admin@example.com`, open **Instructor Accounts** → **Add Account**
2. Invite e.g. `new.instructor@example.com`
3. Open Mailpit again → activate that instructor
4. Log in as the instructor and confirm the instructor dashboard

### 3) Forgot password

1. Log out → **Forgot your password?**
2. Request a code for an **activated** account (`activated_at` set). Unactivated accounts get the same generic success message but no email (by design).
3. Open http://127.0.0.1:8025 → open “Reset your password”
4. Use the emailed link (`/forgot-password?email=...&step=reset`) or paste the 6-digit code on that screen and set a new password (letter + number, 8+)
5. The OTP is never in the URL or API JSON response; it is stored hashed server-side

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
  src/tests/ActivateAccountPage.test.jsx \
  src/tests/AdminAccounts.test.jsx
```

## Security notes

- Activation/reset OTPs are stored **hashed**; passwords use **bcrypt**
- Codes expire; failed guesses lock out after max attempts
- Invite emails never contain the user’s password
- Activation links only prefill email (or point at the page); the OTP is still required
- Password reset responses are identical for known and unknown emails (no `dev_otp`)
- Do not commit real SMTP credentials or personal inboxes into git

### Password reset link security review (fix/628)

**No exploitable vulnerability was found** in the `?email=...&step=reset`
emailed link: the URL only ever carries a non-secret email + step flag (the
OTP is never in it), and `/auth/password-reset/confirm` independently
re-validates the OTP against the DB row for the *submitted* `email` no
matter which URL got the user to the form — a code minted for one account
cannot be replayed against another (`test_confirm_rejects_cross_account_otp_substitution`
in `backend/tests/test_password_reset.py`). Landing on the reset step via a
crafted/pasted link changes only client-side UI state; it triggers no
request and grants no capability the public, unauthenticated
`/password-reset/request` and `/password-reset/confirm` endpoints didn't
already expose.

That said, an email address in a URL is exposure surface even without a
technical bypass, so this PR also hardens the flow against **privacy,
abuse, and phishing** risk rather than an authentication flaw:

- **Referrer leakage**: `frontend/index.html` now sets
  `<meta name="referrer" content="strict-origin-when-cross-origin">` so the
  email in the URL isn't replayed via the `Referer` header to a
  cross-origin destination (or over a downgraded connection) if the user
  navigates away from the page.
- **Browser history / URL bar exposure**: `ForgotPasswordPage` strips
  `email`/`step` from the visible URL via `history.replaceState` (React
  Router's `navigate(..., { replace: true })`) immediately after reading
  them into component state, instead of leaving them in the address bar
  and history entry for the rest of the session.
- **Stale state across accounts**: if the SPA navigates from one emailed
  link to a different one without a full page reload, the form now
  re-syncs to the new email and clears any OTP/password already typed for
  the previous account (`test_confirm_rejects_cross_account_otp_substitution`,
  and the frontend's "clears stale OTP/password and re-syncs to the new
  email" test).
- **Phishing pretext (not a technical bypass)**: a personalized reset link
  (`.../forgot-password?email=victim@...&step=reset`) reads as more
  legitimate than a generic one, which could make a phishing email more
  convincing. This is a social-engineering risk inherent to any
  personalized deep link, not something the code can close — user
  awareness / anti-phishing training is the mitigation, not a code change.
- **CSRF model**: `/password-reset/confirm` has no cookie/session for a
  forged cross-site request to ride on, and only accepts
  `application/json` (a plain HTML `<form>` cannot send that), so a
  classic CSRF-style form POST is rejected outright — see
  `test_password_reset_confirm_rejects_non_json_form_encoded_request`.
- **Server-side enforcement**: password strength (8+ chars, letter + digit)
  and OTP validity (correct, unexpired, unused, correct account) are
  enforced by the API itself, not just the frontend form — confirmed by
  posting directly to `/password-reset/confirm` with a bypassed/absent
  frontend in `test_password_reset_confirm_rejects_password_without_digit`,
  `..._without_letter`, and the existing `..._rejects_short_password`.
