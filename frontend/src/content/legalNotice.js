/** Shown on /legal and the first-login accept screen. Version must match the API. */
export const LEGAL_NOTICE_VERSION = '1.0'

/** Stable detail from the backend 403 when acceptance is missing/outdated. */
export const LEGAL_NOTICE_REQUIRED_DETAIL =
  'Legal & Privacy Notice acceptance required'

/** True only when the cached user accepted the notice version currently in force. */
export function hasAcceptedCurrentLegalNotice(user) {
  return Boolean(
    user?.legal_notice_accepted &&
      user?.legal_notice_version === LEGAL_NOTICE_VERSION,
  )
}

export const LEGAL_NOTICE_TITLE = 'Legal notice'

export const LEGAL_NOTICE_SECTIONS = [
  {
    id: 'license',
    heading: 'Software license',
    paragraphs: [
      'ExamForge is open source under the MIT License. The full text lives in the LICENSE file in our GitHub repo. Short version: you can use, copy, and change the code as long as you keep the copyright notice. The software is provided as-is — we are not liable if something goes wrong.',
      'Copyright (c) 2026 Capstone Team 6',
    ],
  },
  {
    id: 'using-the-app',
    heading: 'Using this app',
    paragraphs: [
      'This site is for instructors, TAs, and admins who have been given an account. Students do not log in.',
      'Accounts are created by an admin. Do not share your login. Only work with the courses and offerings you are assigned to.',
      'Keep student marks, roster details, and answer keys private. Do not upload personal information you do not need for marking or analysis.',
      'You are responsible for the content you put in — question banks, exams, rosters, and uploaded result files.',
      'This is a class project / pilot build. It may go down for updates or bugs. Do not treat it like a production university system yet.',
    ],
  },
  {
    id: 'privacy',
    heading: 'Privacy and student data',
    paragraphs: [
      'We take privacy seriously and aim to follow the same kinds of rules schools care about under FIPPA and GDPR (only store what you need, limit who can see it, and do not keep identifiable student data forever).',
    ],
    subsections: [
      {
        heading: 'What we store',
        paragraphs: [
          'For staff: name, email, role, password hash, whether the account is active, when this notice was accepted, and audit logs for important actions.',
          'For students: student number, name, email if provided, an anonymous ID for reports, plus exam answers and scores for the offering. Students never sign in themselves.',
        ],
      },
      {
        heading: 'Why we store it',
        paragraphs: [
          'So staff can sign in, build exams, import marks, run reports, and so we have a record of sensitive admin actions. We do not sell data or use it for ads.',
        ],
      },
      {
        heading: 'Who can see it',
        paragraphs: [
          'Admins can manage accounts and view audit logs. Instructors see their own courses. TAs only see what they were granted. Students have no login.',
        ],
      },
      {
        heading: 'How we protect it',
        paragraphs: [
          'Access is role-based. Reports and exports can use anonymous student IDs, and instructors can work from those anonymized views. Permanently removing student names and emails is an admin retention operation, and it only runs where the retention rules allow it. Sensitive actions are logged.',
        ],
      },
      {
        heading: 'How long we keep it',
        paragraphs: [
          'Course and exam records may stay around for marking and review. For this pilot we aim to drop or anonymize student names and emails about 12 months after an offering ends. An admin can scrub them earlier through the retention tools when an offering qualifies. Anonymized scores may stay for history.',
        ],
      },
      {
        heading: 'Your job as staff',
        paragraphs: [
          'Only download identified student data when you need it. Prefer anonymous exports when you share with others. Keep any files you download secure.',
        ],
      },
      {
        heading: 'Questions or requests',
        paragraphs: [
          'Talk to your course instructor or an admin for privacy questions and data removal requests. Do not post student or personal information in a public GitHub issue.',
        ],
      },
    ],
  },
]
