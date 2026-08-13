// Initial in-memory dataset for the GitHub Pages demo. Everything the mock
// adapter serves is read from (and written back into) this shape via
// store.js -- there is no real database behind it.

function studentId(n) {
  return `STU-${n.toString(16).padStart(24, '0')}`
}

export function buildSeed() {
  const now = new Date()
  const isoDaysAgo = (days) => new Date(now.getTime() - days * 86400000).toISOString()

  return {
    version: 1,

    nextIds: {
      user: 4,
      course: 2,
      offering: 2,
      bank: 2,
      question: 7,
      label: 3,
      exam: 2,
      examQuestion: 5,
      pool: 1,
      variant: 3,
      preset: 1,
      upload: 2,
      response: 5,
      rosterStudent: 6,
      auditLog: 6,
      grade: 1,
      answerOption: 15,
      job: 1,
    },

    users: [
      {
        user_id: 1,
        first_name: 'Ada',
        last_name: 'Admin',
        email: 'admin@demo.local',
        password: 'demo1234',
        role: 'admin',
        is_god_admin: true,
        department: 'IT Services',
        is_active: true,
        legal_notice_accepted: true,
        legal_notice_version: '1.0',
        activation_email_sent: true,
      },
      {
        user_id: 2,
        first_name: 'Isaac',
        last_name: 'Instructor',
        email: 'instructor@demo.local',
        password: 'demo1234',
        role: 'instructor',
        is_god_admin: false,
        department: 'Computer Science',
        is_active: true,
        legal_notice_accepted: true,
        legal_notice_version: '1.0',
        activation_email_sent: true,
      },
      {
        user_id: 3,
        first_name: 'Tara',
        last_name: 'Assistant',
        email: 'ta@demo.local',
        password: 'demo1234',
        role: 'ta',
        is_god_admin: false,
        department: 'Computer Science',
        is_active: true,
        legal_notice_accepted: true,
        legal_notice_version: '1.0',
        activation_email_sent: true,
      },
    ],

    courses: [
      {
        course_id: 1,
        course_code: 'COSC 499',
        course_name: 'Capstone Software Project',
        status: 'active',
        created_by_user_id: 2,
      },
    ],

    offerings: [
      {
        offering_id: 1,
        course_id: 1,
        term: 'Winter',
        year: 2026,
        section: '001',
        status: 'active',
      },
    ],

    courseMembers: [
      { course_id: 1, user_id: 2, role: 'owner' },
      { course_id: 1, user_id: 3, role: 'ta' },
    ],

    taAssignments: [
      {
        course_id: 1,
        user_id: 3,
        offering_id: 1,
        can_view_exams: true,
        can_view_roster: true,
        can_view_results: true,
        can_view_analytics: true,
        can_grade: true,
      },
    ],

    labels: [
      { label_id: 1, course_id: 1, name: 'Core Concept', color: '#4f7cff' },
      { label_id: 2, course_id: 1, name: 'Needs Review', color: '#e0a72e' },
    ],

    banks: [
      {
        bank_id: 1,
        course_id: 1,
        bank_name: 'Midterm Question Bank',
        description: 'Core algorithms and data structures questions.',
        status: 'active',
        topics: ['Algorithms', 'Data Structures'],
        learning_outcomes: ['Analyze algorithmic complexity', 'Apply core data structures'],
        created_by_user_id: 2,
      },
    ],

    questions: [
      {
        question_id: 1,
        bank_id: 1,
        question_type: 'mc',
        question_text: 'What is the average-case time complexity of binary search on a sorted array of n elements?',
        difficulty: 'easy',
        topic: 'Algorithms',
        learning_outcome: 'Analyze algorithmic complexity',
        status: 'active',
        points: 1,
        label_ids: [1],
        general_feedback_correct: 'Correct -- binary search halves the search space each step.',
        general_feedback_incorrect: 'Review how binary search partitions the array each iteration.',
        answer_options: [
          { answer_option_id: 1, option_text: 'O(log n)', is_correct: true, is_displayed: true },
          { answer_option_id: 2, option_text: 'O(n)', is_correct: false, is_displayed: true },
          { answer_option_id: 3, option_text: 'O(n log n)', is_correct: false, is_displayed: true },
          { answer_option_id: 4, option_text: 'O(1)', is_correct: false, is_displayed: true },
        ],
      },
      {
        question_id: 2,
        bank_id: 1,
        question_type: 'ma',
        question_text: 'Which of the following data structures provide O(1) average-case insertion?',
        difficulty: 'medium',
        topic: 'Data Structures',
        learning_outcome: 'Apply core data structures',
        status: 'active',
        points: 2,
        label_ids: [1],
        general_feedback_correct: null,
        general_feedback_incorrect: null,
        answer_options: [
          { answer_option_id: 5, option_text: 'Hash table', is_correct: true, is_displayed: true },
          { answer_option_id: 6, option_text: 'Dynamic array (amortized)', is_correct: true, is_displayed: true },
          { answer_option_id: 7, option_text: 'Sorted array', is_correct: false, is_displayed: true },
          { answer_option_id: 8, option_text: 'Balanced BST', is_correct: false, is_displayed: true },
        ],
      },
      {
        question_id: 3,
        bank_id: 1,
        question_type: 'tf',
        question_text: 'A stack is a FIFO (first-in-first-out) data structure.',
        difficulty: 'easy',
        topic: 'Data Structures',
        learning_outcome: 'Apply core data structures',
        status: 'active',
        points: 1,
        label_ids: [],
        answer_options: [
          { answer_option_id: 9, option_text: 'True', is_correct: false, is_displayed: true },
          { answer_option_id: 10, option_text: 'False', is_correct: true, is_displayed: true },
        ],
      },
      {
        question_id: 4,
        bank_id: 1,
        question_type: 'short_answer',
        question_text: 'Name the traversal order that visits a binary tree\'s nodes as: left subtree, node, right subtree.',
        difficulty: 'medium',
        topic: 'Data Structures',
        learning_outcome: 'Apply core data structures',
        status: 'active',
        points: 2,
        label_ids: [2],
        accepted_answers: [{ answer_text: 'in-order', blank_key: null }, { answer_text: 'inorder', blank_key: null }],
      },
      {
        question_id: 5,
        bank_id: 1,
        question_type: 'cloze',
        question_text: 'A [[blank1]] sort algorithm has a worst-case time complexity of O(n^2), while [[blank2]] sort has a worst-case of O(n log n).',
        difficulty: 'hard',
        topic: 'Algorithms',
        learning_outcome: 'Analyze algorithmic complexity',
        status: 'active',
        points: 2,
        label_ids: [],
        accepted_answers: [
          { answer_text: 'bubble', blank_key: 'blank1' },
          { answer_text: 'merge', blank_key: 'blank2' },
        ],
      },
      {
        question_id: 6,
        bank_id: 1,
        question_type: 'mc',
        question_text: 'Which sorting algorithm is generally considered unstable?',
        difficulty: 'medium',
        topic: 'Algorithms',
        learning_outcome: 'Analyze algorithmic complexity',
        status: 'active',
        points: 1,
        label_ids: [],
        answer_options: [
          { answer_option_id: 11, option_text: 'Quicksort', is_correct: true, is_displayed: true },
          { answer_option_id: 12, option_text: 'Merge sort', is_correct: false, is_displayed: true },
          { answer_option_id: 13, option_text: 'Insertion sort', is_correct: false, is_displayed: true },
          { answer_option_id: 14, option_text: 'Bubble sort', is_correct: false, is_displayed: true },
        ],
      },
    ],

    exams: [
      {
        exam_id: 1,
        exam_title: 'Midterm Exam',
        course_id: 1,
        offering_id: 1,
        status: 'ready',
        created_by_user_id: 2,
        exam_date: isoDaysAgo(10),
      },
    ],

    examQuestions: [
      { exam_question_id: 1, exam_id: 1, question_id: 1, position: 1, points: 1 },
      { exam_question_id: 2, exam_id: 1, question_id: 2, position: 2, points: 2 },
      { exam_question_id: 3, exam_id: 1, question_id: 3, position: 3, points: 1 },
      { exam_question_id: 4, exam_id: 1, question_id: 4, position: 4, points: 2 },
    ],

    constructionConfigs: {
      1: { exam_id: 1, mode: 'manual', variant_count: 2, strategy: 'both', random_seed: 424242 },
    },

    pools: [],
    presets: [],

    variants: [
      {
        variant_id: 1,
        exam_id: 1,
        variant_label: 'A',
        version_number: 1,
        strategy: 'both',
        status: 'generated',
        question_order: [1, 2, 3, 4],
      },
      {
        variant_id: 2,
        exam_id: 1,
        variant_label: 'B',
        version_number: 1,
        strategy: 'both',
        status: 'generated',
        question_order: [3, 1, 4, 2],
      },
    ],

    variantAssignments: [
      { student_id: 1, offering_id: 1, variant_id: 1 },
      { student_id: 2, offering_id: 1, variant_id: 2 },
      { student_id: 3, offering_id: 1, variant_id: 1 },
      { student_id: 4, offering_id: 1, variant_id: 2 },
      { student_id: 5, offering_id: 1, variant_id: 1 },
    ],

    rosterStudents: [
      { student_id: 1, offering_id: 1, student_number: 'S1000001', first_name: 'Priya', last_name: 'Nair', email: 'priya.nair@demo.local', anonymous_id: studentId(1) },
      { student_id: 2, offering_id: 1, student_number: 'S1000002', first_name: 'Liam', last_name: 'Osei', email: 'liam.osei@demo.local', anonymous_id: studentId(2) },
      { student_id: 3, offering_id: 1, student_number: 'S1000003', first_name: 'Mei', last_name: 'Chen', email: 'mei.chen@demo.local', anonymous_id: studentId(3) },
      { student_id: 4, offering_id: 1, student_number: 'S1000004', first_name: 'Noah', last_name: 'Fischer', email: 'noah.fischer@demo.local', anonymous_id: studentId(4) },
      { student_id: 5, offering_id: 1, student_number: 'S1000005', first_name: 'Sofia', last_name: 'Rossi', email: 'sofia.rossi@demo.local', anonymous_id: studentId(5) },
    ],

    uploads: [
      {
        upload_id: 1,
        exam_id: 1,
        file_name: 'midterm_scan_results.csv',
        upload_date: isoDaysAgo(3),
        status: 'processed',
      },
    ],

    // One response per student per exam question, seeded so the grading
    // queue and reports pages have something real to show.
    responses: [
      { response_id: 1, exam_id: 1, exam_question_id: 1, student_id: 1, selected_option_ids: [1], marks_awarded: 1, graded: true, grader_comment: null, graded_by_user_id: null },
      { response_id: 2, exam_id: 1, exam_question_id: 2, student_id: 1, selected_option_ids: [5, 6], marks_awarded: 2, graded: true, grader_comment: null, graded_by_user_id: null },
      { response_id: 3, exam_id: 1, exam_question_id: 4, student_id: 1, free_text: 'in order', marks_awarded: null, graded: false, grader_comment: null, graded_by_user_id: null },
      { response_id: 4, exam_id: 1, exam_question_id: 4, student_id: 2, free_text: 'pre-order', marks_awarded: null, graded: false, grader_comment: null, graded_by_user_id: null },
    ],

    gradeHistory: [],

    auditLogs: [
      { audit_id: 1, actor_email: 'admin@demo.local', action: 'admin.instructor.create', created_at: isoDaysAgo(20), details: 'Created instructor account instructor@demo.local', target_label: 'instructor@demo.local', target_type: 'user', success: true },
      { audit_id: 2, actor_email: 'instructor@demo.local', action: 'course.create', created_at: isoDaysAgo(18), details: 'Created course COSC 499', target_label: 'COSC 499', target_type: 'course', success: true },
      { audit_id: 3, actor_email: 'instructor@demo.local', action: 'question_bank.import', created_at: isoDaysAgo(15), details: 'Imported 6 questions into Midterm Question Bank', target_label: 'Midterm Question Bank', target_type: 'question_bank', success: true },
      { audit_id: 4, actor_email: 'instructor@demo.local', action: 'exam.create', created_at: isoDaysAgo(12), details: 'Created exam Midterm Exam', target_label: 'Midterm Exam', target_type: 'exam', success: true },
      { audit_id: 5, actor_email: 'instructor@demo.local', action: 'results.upload', created_at: isoDaysAgo(3), details: 'Uploaded midterm_scan_results.csv', target_label: 'Midterm Exam', target_type: 'exam', success: true },
    ],

    retentionPolicy: {
      student_retention_days: 365,
      offering_retention_days: 730,
    },
  }
}
