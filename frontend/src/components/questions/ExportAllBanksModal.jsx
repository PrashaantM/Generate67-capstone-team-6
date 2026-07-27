import React, { useState } from 'react'
import QuestionBankExportModal from './QuestionBankExportModal'
import styles from './QuestionBankExportModal.module.css'

const ALL_COURSES = 'all'

export default function ExportAllBanksModal ({ open, onClose, courseGroups }) {
  const [selectedCourseId, setSelectedCourseId] = useState(ALL_COURSES)

  const isAllCourses = selectedCourseId === ALL_COURSES
  const selectedGroup = isAllCourses
    ? null
    : courseGroups.find(g => String(g.course.course_id) === selectedCourseId)

  const bankIds = isAllCourses
    ? courseGroups.flatMap(g => g.banks.map(b => b.bank_id))
    : (selectedGroup?.banks.map(b => b.bank_id) ?? [])

  const courseId = isAllCourses ? undefined : selectedGroup?.course.course_id

  return (
    <QuestionBankExportModal
      open={open}
      onClose={onClose}
      bankIds={bankIds}
      courseId={courseId}
      title={isAllCourses ? 'Export All Question Banks' : `Export ${selectedGroup?.course.course_name}`}
      topSlot={
        <div className={styles.fieldGroup}>
          <label className={styles.label} htmlFor="export-course-select">Course</label>
          <select
            id="export-course-select"
            className={styles.select}
            value={selectedCourseId}
            onChange={e => setSelectedCourseId(e.target.value)}
          >
            <option value={ALL_COURSES}>All Courses</option>
            {courseGroups.map(({ course }) => (
              <option key={course.course_id} value={course.course_id}>
                {course.course_name} ({course.course_code})
              </option>
            ))}
          </select>
        </div>
      }
    />
  )
}
