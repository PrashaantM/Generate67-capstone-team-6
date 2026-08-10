"""Current Legal & Privacy Notice version for FR12.2 acceptance."""

LEGAL_NOTICE_VERSION = "1.0"

# Stable 403 detail used by auth deps and frontend redirect handling.
LEGAL_NOTICE_REQUIRED_DETAIL = "Legal & Privacy Notice acceptance required"


def has_accepted_current_legal_notice(accepted_at, accepted_version: str | None) -> bool:
    """True when the user accepted the notice currently in force."""
    return accepted_at is not None and accepted_version == LEGAL_NOTICE_VERSION
