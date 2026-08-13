import { on, fail } from '../router'
import { getState, nextId, logAudit } from '../store'
import { sanitizeUser } from './auth'

function courseWithComputedFields(course) {
  return { ...course }
}

export function registerCourseRoutes() {
  on('get', '/courses', () => {
    const state = getState()
    return { data: state.courses.map(courseWithComputedFields) }
  })

  on('get', '/courses/term-templates', () => ({
    data: [
      { term: 'Fall', year: new Date().getFullYear() },
      { term: 'Winter', year: new Date().getFullYear() },
      { term: 'Summer', year: new Date().getFullYear() },
    ],
  }))

  on('get', '/courses/offerings/bulk', ({ query }) => {
    const state = getState()
    const ids = String(query.course_ids || '').split(',').filter(Boolean).map(Number)
    const result = {}
    ids.forEach((courseId) => {
      result[courseId] = state.offerings.filter((o) => o.course_id === courseId)
    })
    return { data: result }
  })

  on('get', '/courses/:id', ({ params }) => {
    const state = getState()
    const course = state.courses.find((c) => c.course_id === Number(params.id))
    if (!course) fail(404, 'Course not found')
    return { data: courseWithComputedFields(course) }
  })

  on('post', '/courses', ({ body, auth }) => {
    const state = getState()
    const course = {
      course_id: nextId('course'),
      course_code: body.course_code,
      course_name: body.course_name,
      status: 'active',
      created_by_user_id: auth?.user_id ?? null,
    }
    state.courses.push(course)
    state.courseMembers.push({ course_id: course.course_id, user_id: auth?.user_id, role: 'owner' })
    logAudit({ actor_email: auth?.email, action: 'course.create', details: `Created course ${course.course_code}`, target_label: course.course_code, target_type: 'course' })
    return { data: course, status: 201 }
  })

  on('patch', '/courses/:id', ({ params, body }) => {
    const state = getState()
    const course = state.courses.find((c) => c.course_id === Number(params.id))
    if (!course) fail(404, 'Course not found')
    Object.assign(course, body)
    return { data: course }
  })

  on('patch', '/courses/:id/archive', ({ params }) => {
    const state = getState()
    const course = state.courses.find((c) => c.course_id === Number(params.id))
    if (!course) fail(404, 'Course not found')
    course.status = 'archived'
    return { data: course }
  })

  on('patch', '/courses/:id/unarchive', ({ params }) => {
    const state = getState()
    const course = state.courses.find((c) => c.course_id === Number(params.id))
    if (!course) fail(404, 'Course not found')
    course.status = 'active'
    return { data: course }
  })

  on('get', '/courses/:id/offerings', ({ params }) => {
    const state = getState()
    return { data: state.offerings.filter((o) => o.course_id === Number(params.id)) }
  })

  on('get', '/courses/:id/offerings/next-section', ({ params, query }) => {
    const state = getState()
    const siblings = state.offerings.filter(
      (o) => o.course_id === Number(params.id) && o.term === query.term && String(o.year) === String(query.year)
    )
    const next = siblings.length + 1
    return { data: { section: String(next).padStart(3, '0') } }
  })

  on('post', '/courses/:id/offerings', ({ params, body }) => {
    const state = getState()
    const offering = {
      offering_id: nextId('offering'),
      course_id: Number(params.id),
      status: 'active',
      ...body,
    }
    state.offerings.push(offering)
    return { data: offering, status: 201 }
  })

  on('patch', '/courses/:id/offerings/:oid', ({ params, body }) => {
    const state = getState()
    const offering = state.offerings.find((o) => o.offering_id === Number(params.oid))
    if (!offering) fail(404, 'Offering not found')
    Object.assign(offering, body)
    return { data: offering }
  })

  on('patch', '/courses/:id/offerings/:oid/archive', ({ params }) => {
    const state = getState()
    const offering = state.offerings.find((o) => o.offering_id === Number(params.oid))
    if (!offering) fail(404, 'Offering not found')
    offering.status = 'archived'
    return { data: offering }
  })

  on('patch', '/courses/:id/offerings/:oid/unarchive', ({ params }) => {
    const state = getState()
    const offering = state.offerings.find((o) => o.offering_id === Number(params.oid))
    if (!offering) fail(404, 'Offering not found')
    offering.status = 'active'
    return { data: offering }
  })

  on('get', '/courses/:id/members', ({ params }) => {
    const state = getState()
    const members = state.courseMembers.filter((m) => m.course_id === Number(params.id))
    return {
      data: members.map((m) => {
        const user = state.users.find((u) => u.user_id === m.user_id)
        return { ...sanitizeUser(user), role: m.role }
      }),
    }
  })

  on('get', '/courses/:id/members/history', () => ({ data: [] }))

  on('get', '/courses/:id/collaborator-candidates', ({ query }) => {
    const state = getState()
    const q = (query.q || '').toLowerCase()
    return {
      data: state.users
        .filter((u) => u.role === 'instructor' && u.email.toLowerCase().includes(q))
        .map(sanitizeUser),
    }
  })

  on('post', '/courses/:id/members', ({ params, body }) => {
    const state = getState()
    const user = state.users.find((u) => u.email.toLowerCase() === (body.email || '').toLowerCase())
    if (!user) fail(404, 'No demo user with that email. Try instructor@demo.local or ta@demo.local.')
    state.courseMembers.push({ course_id: Number(params.id), user_id: user.user_id, role: user.role === 'ta' ? 'ta' : 'co_instructor' })
    return { data: sanitizeUser(user), status: 201 }
  })

  on('post', '/courses/:id/collaborator-invites', ({ params, body }) => {
    const state = getState()
    const emails = body.emails || (body.email ? [body.email] : [])
    const results = emails.map((email) => {
      const user = state.users.find((u) => u.email.toLowerCase() === email.toLowerCase())
      if (!user) return { status: 'not_found', email }
      state.courseMembers.push({ course_id: Number(params.id), user_id: user.user_id, role: user.role === 'ta' ? 'ta' : 'co_instructor' })
      return { status: 'added', email, first_name: user.first_name, last_name: user.last_name }
    })
    return { data: { results, error_count: results.filter((r) => r.status !== 'added').length } }
  })

  on('delete', '/courses/:id/members/:userId', ({ params }) => {
    const state = getState()
    state.courseMembers = state.courseMembers.filter(
      (m) => !(m.course_id === Number(params.id) && m.user_id === Number(params.userId))
    )
    return { data: { message: 'Removed' } }
  })

  on('get', '/courses/:id/tas/:taUserId/assignments', ({ params }) => {
    const state = getState()
    return {
      data: state.taAssignments.filter(
        (a) => a.course_id === Number(params.id) && a.user_id === Number(params.taUserId)
      ),
    }
  })

  on('put', '/courses/:id/tas/:taUserId/assignments', ({ params, body }) => {
    const state = getState()
    state.taAssignments = state.taAssignments.filter(
      (a) => !(a.course_id === Number(params.id) && a.user_id === Number(params.taUserId))
    )
    const assignments = (body.assignments || []).map((a) => ({
      course_id: Number(params.id),
      user_id: Number(params.taUserId),
      ...a,
    }))
    state.taAssignments.push(...assignments)
    return { data: assignments }
  })
}
