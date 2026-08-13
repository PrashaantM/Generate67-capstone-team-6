import { on, fail } from '../router'
import { getState, nextId, logAudit } from '../store'
import { sanitizeUser } from './auth'

function createAccount(role, body, auth) {
  const state = getState()
  const email = (body.email || '').toLowerCase()
  if (state.users.some((u) => u.email.toLowerCase() === email)) {
    fail(409, `An account with email ${body.email} already exists.`)
  }
  const user = {
    user_id: nextId('user'),
    first_name: body.first_name,
    last_name: body.last_name,
    email: body.email,
    password: 'demo1234',
    role,
    is_god_admin: false,
    department: body.department ?? null,
    is_active: body.is_active ?? true,
    legal_notice_accepted: false,
    legal_notice_version: null,
    activation_email_sent: true,
  }
  state.users.push(user)
  logAudit({ actor_email: auth?.email, action: `admin.${role}.create`, details: `Created ${role} account ${user.email}`, target_label: user.email, target_type: 'user' })
  return user
}

export function registerAdminRoutes() {
  on('get', '/admin/stats', () => {
    const state = getState()
    return {
      data: {
        pending_count: state.users.filter((u) => !u.legal_notice_accepted).length,
        active_count: state.users.filter((u) => u.is_active).length,
        instructor_count: state.users.filter((u) => u.role === 'instructor').length,
        audit_event_count: state.auditLogs.length,
        active_course_count: state.courses.filter((c) => c.status === 'active').length,
        exam_count: state.exams.length,
        result_row_count: state.responses.length,
      },
    }
  })

  on('get', '/admin/users', () => {
    const state = getState()
    return { data: state.users.filter((u) => u.role === 'instructor').map(sanitizeUser) }
  })
  on('post', '/admin/users', ({ body, auth }) => ({ data: sanitizeUser(createAccount('instructor', body, auth)), status: 201 }))
  on('patch', '/admin/users/:id', ({ params, body }) => {
    const state = getState()
    const user = state.users.find((u) => u.user_id === Number(params.id))
    if (!user) fail(404, 'Account not found')
    Object.assign(user, body)
    return { data: sanitizeUser(user) }
  })
  on('delete', '/admin/users/:id', ({ params }) => {
    const state = getState()
    state.users = state.users.filter((u) => u.user_id !== Number(params.id))
    return { data: { message: 'Deleted' } }
  })
  on('post', '/admin/users/:id/resend-activation', () => ({ data: { activation_email_sent: true } }))

  on('get', '/admin/tas', () => {
    const state = getState()
    return { data: state.users.filter((u) => u.role === 'ta').map(sanitizeUser) }
  })
  on('post', '/admin/tas', ({ body, auth }) => ({ data: sanitizeUser(createAccount('ta', body, auth)), status: 201 }))
  on('patch', '/admin/tas/:id', ({ params, body }) => {
    const state = getState()
    const user = state.users.find((u) => u.user_id === Number(params.id))
    if (!user) fail(404, 'Account not found')
    Object.assign(user, body)
    return { data: sanitizeUser(user) }
  })
  on('post', '/admin/tas/:id/resend-activation', () => ({ data: { activation_email_sent: true } }))

  on('get', '/admin/admins', () => {
    const state = getState()
    return { data: state.users.filter((u) => u.role === 'admin').map(sanitizeUser) }
  })
  on('post', '/admin/admins', ({ body, auth }) => ({ data: sanitizeUser(createAccount('admin', body, auth)), status: 201 }))
  on('post', '/admin/admins/:id/resend-activation', () => ({ data: { activation_email_sent: true } }))

  on('get', '/admin/audit-logs', ({ query }) => {
    const state = getState()
    let logs = state.auditLogs
    if (query.action) logs = logs.filter((l) => l.action === query.action)
    if (query.actor_email) logs = logs.filter((l) => l.actor_email.toLowerCase().includes(query.actor_email.toLowerCase()))
    if (query.success != null && query.success !== '') logs = logs.filter((l) => String(l.success) === String(query.success))
    if (query.created_after) logs = logs.filter((l) => l.created_at >= query.created_after)
    if (query.created_before) logs = logs.filter((l) => l.created_at <= query.created_before)

    const total = logs.length
    const offset = Number(query.offset) || 0
    const limit = Number(query.limit) || 50
    return { data: { logs: logs.slice(offset, offset + limit), total } }
  })

  on('get', '/admin/retention/overview', () => {
    const state = getState()
    return {
      data: {
        inventory: {
          student_count: state.rosterStudents.length,
          offering_count: state.offerings.length,
        },
        policy: state.retentionPolicy,
      },
    }
  })

  on('post', '/admin/retention/student/preview', ({ body }) => {
    const state = getState()
    const student = state.rosterStudents.find((s) => s.anonymous_id === body.anonymous_id)
    return { data: { eligible: Boolean(student), already_scrubbed: !student, anonymous_id: body.anonymous_id } }
  })

  on('post', '/admin/retention/student/execute', ({ body, auth }) => {
    const state = getState()
    const student = state.rosterStudents.find((s) => s.anonymous_id === body.anonymous_id)
    if (!student) fail(404, 'Student not found')
    student.first_name = 'Scrubbed'
    student.last_name = 'Student'
    student.email = null
    logAudit({ actor_email: auth?.email, action: 'admin.retention.student.execute', details: `Scrubbed ${body.anonymous_id}`, target_type: 'student' })
    return { data: { message: 'Student data scrubbed.' } }
  })

  on('post', '/admin/retention/offering/preview', ({ body }) => {
    const state = getState()
    const students = state.rosterStudents.filter((s) => s.offering_id === body.offering_id)
    return { data: { eligible: students.length > 0, students_eligible: students.length, offering_id: body.offering_id } }
  })

  on('post', '/admin/retention/offering/execute', ({ body, auth }) => {
    const state = getState()
    state.rosterStudents.forEach((s) => {
      if (s.offering_id === body.offering_id) {
        s.first_name = 'Scrubbed'
        s.last_name = 'Student'
        s.email = null
      }
    })
    logAudit({ actor_email: auth?.email, action: 'admin.retention.offering.execute', details: `Scrubbed offering ${body.offering_id}`, target_type: 'offering' })
    return { data: { message: 'Offering data scrubbed.' } }
  })
}
