import { chromium } from 'playwright'

const payload = Buffer.from(JSON.stringify({ sub: 'prof@university.edu', role: 'instructor', email: 'prof@university.edu' })).toString('base64')
const fakeToken = `eyJhbGciOiJIUzI1NiJ9.${payload}.fakesig`

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
await page.goto('http://localhost:5174/login')
await page.evaluate((token) => {
  localStorage.setItem('token', token)
  localStorage.setItem('role', 'instructor')
}, fakeToken)

for (const [name, path] of [['exports', '/exports'], ['results', '/results/upload'], ['admin-instructors', '/admin/instructors']]) {
  await page.goto(`http://localhost:5174${path}`)
  await page.waitForTimeout(1000)
  await page.screenshot({ path: `/private/tmp/claude-501/-Users-prashaantmudgala-capstone-team-6/32b35e70-90de-46fd-8170-a6e5e9047752/scratchpad/shots/${name}.png`, fullPage: true })
}
await browser.close()
