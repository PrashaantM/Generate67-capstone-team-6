import { describe, it, expect, beforeAll } from 'vitest'
import client from '../api/client'
import { installDemoApi } from '../demo/adapter'
import { resetDemoState } from '../demo/store'

beforeAll(() => {
  resetDemoState()
  installDemoApi()
})

async function loginAs(email) {
  const res = await client.post('/auth/login', { email, password: 'demo1234' })
  sessionStorage.setItem('token', res.data.access_token)
  sessionStorage.setItem('role', res.data.role)
  return res.data
}

describe('GitHub Pages demo mock adapter', () => {
  it('logs in seeded users and rejects bad credentials', async () => {
    const { role, user } = await loginAs('instructor@demo.local')
    expect(role).toBe('instructor')
    expect(user.email).toBe('instructor@demo.local')
    expect(user.password).toBeUndefined()

    await expect(
      client.post('/auth/login', { email: 'nope@demo.local', password: 'x' })
    ).rejects.toMatchObject({ response: { status: 401 } })
  })

  it('lists seeded courses and banks', async () => {
    await loginAs('instructor@demo.local')
    const courses = await client.get('/courses')
    expect(courses.data.length).toBeGreaterThan(0)
    const banks = await client.get(`/banks/${courses.data[0].course_id}`)
    expect(banks.data.length).toBeGreaterThan(0)
  })

  it('creates a question bank and a multiple-choice question', async () => {
    await loginAs('instructor@demo.local')
    const bankRes = await client.post('/banks', { course_id: 1, bank_name: 'Test Bank' })
    expect(bankRes.status).toBe(201)

    const qRes = await client.post(`/banks/${bankRes.data.bank_id}/questions`, {
      question_type: 'mc',
      question_text: 'Q?',
      difficulty: 'easy',
      status: 'active',
      points: 1,
      answer_options: [{ option_text: 'A' }, { option_text: 'B' }],
      correct_option_indices: [0],
    })
    expect(qRes.data.answer_options[0].is_correct).toBe(true)
    expect(qRes.data.answer_options[1].is_correct).toBe(false)
  })

  it('creates an exam, attaches questions, and generates variants', async () => {
    await loginAs('instructor@demo.local')
    const examRes = await client.post('/exams', {
      exam_title: `Test Exam ${Date.now()}`,
      course_id: 1,
      offering_id: 1,
    })
    const examId = examRes.data.exam_id

    const bulkRes = await client.post(`/exams/${examId}/questions/bulk`, { question_ids: [1, 2, 3] })
    expect(bulkRes.data).toHaveLength(3)

    const genRes = await client.post(`/exams/${examId}/generate-variants`, { variant_count: 2 })
    const jobId = genRes.data.job_id

    await new Promise((resolve) => setTimeout(resolve, 1200))
    const jobStatus = await client.get(`/exams/${examId}/generate-variants/jobs/${jobId}`)
    expect(jobStatus.data.status).toBe('completed')

    const variants = await client.get(`/exams/${examId}/variants`)
    expect(variants.data).toHaveLength(2)
  }, 10000)

  it('rejects a duplicate exam title on the same offering with the exact backend detail string', async () => {
    await loginAs('instructor@demo.local')
    const title = `Dup Exam ${Date.now()}`
    await client.post('/exams', { exam_title: title, course_id: 1, offering_id: 1 })
    await expect(client.post('/exams', { exam_title: title, course_id: 1, offering_id: 1 })).rejects.toMatchObject({
      response: {
        status: 409,
        data: { detail: 'An exam with this title already exists for this Course Offering' },
      },
    })
  })

  it('submits grading marks for a short-answer response', async () => {
    await loginAs('instructor@demo.local')
    const responses = await client.get('/grading/exams/1/questions/4/responses')
    expect(responses.data.length).toBeGreaterThan(0)

    const first = responses.data[0]
    const marksRes = await client.put(`/grading/responses/${first.response_id}/marks`, { marks: 2 })
    expect(marksRes.data.graded).toBe(true)
    expect(marksRes.data.marks_awarded).toBe(2)
  })

  it('serves audit logs to an admin', async () => {
    await loginAs('admin@demo.local')
    const logs = await client.get('/admin/audit-logs', { params: { limit: 10 } })
    expect(logs.data.logs.length).toBeGreaterThan(0)
    expect(logs.data.total).toBeGreaterThan(0)
  })

  it('generates a real PDF blob for a variant export', async () => {
    await loginAs('instructor@demo.local')
    const res = await client.get('/exports/1/variants/1/pdf', { responseType: 'blob' })
    expect(res.data).toBeInstanceOf(Blob)
    expect(res.data.size).toBeGreaterThan(0)
  })

  it('404s an unmapped endpoint instead of hanging or throwing an unhandled error', async () => {
    await loginAs('instructor@demo.local')
    await expect(client.get('/totally/not/a/real/endpoint')).rejects.toMatchObject({
      response: { status: 404 },
    })
  })
})
