import { on, fail } from '../router'
import { getState, logAudit } from '../store'
import { issueDemoToken } from '../jwt'

export function sanitizeUser(user) {
  if (!user) return null
  const { password, ...rest } = user
  return rest
}

export function registerAuthRoutes() {
  on('post', '/auth/login', ({ body }) => {
    const state = getState()
    const email = (body?.email || '').trim().toLowerCase()
    const user = state.users.find((u) => u.email.toLowerCase() === email)

    if (!user || user.password !== body?.password) {
      logAudit({ actor_email: email || 'unknown', action: 'auth.login.failure', details: 'Invalid credentials', success: false })
      fail(401, 'Invalid email or password')
    }
    if (!user.is_active) {
      fail(403, 'This account has been deactivated.')
    }

    logAudit({ actor_email: user.email, action: 'auth.login.success', details: 'Signed in', success: true })

    return {
      data: {
        access_token: issueDemoToken(user),
        role: user.role,
        user: sanitizeUser(user),
      },
    }
  })

  on('post', '/auth/account-activation/confirm', () => {
    fail(400, 'Account activation is not available in the GitHub Pages demo. Use one of the seeded demo accounts shown in the banner instead.')
  })

  on('post', '/auth/password-reset/request', () => ({
    data: { message: 'If an account exists for this email, a reset link has been sent. (Demo mode: no email is actually sent -- use one of the seeded demo accounts.)' },
  }))

  on('post', '/auth/password-reset/confirm', () => {
    fail(400, 'Password reset is not available in the GitHub Pages demo. Use one of the seeded demo accounts shown in the banner instead.')
  })

  on('post', '/auth/legal-notice/accept', ({ auth }) => {
    const state = getState()
    const user = state.users.find((u) => u.user_id === auth?.user_id)
    if (user) {
      user.legal_notice_accepted = true
      user.legal_notice_version = '1.0'
    }
    return { data: { legal_notice_version: '1.0' } }
  })
}
