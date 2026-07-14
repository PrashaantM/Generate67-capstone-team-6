import { useEffect } from 'react'
import { useNavigate, useParams } from 'react-router-dom'

// The offering workspace (roster, question banks, exams) now lives inline
// on the course page itself — this route only exists so old links and
// bookmarks land somewhere useful, with the right offering pre-selected.
export default function CourseOfferingDetail() {
  const { courseId, offeringId } = useParams()
  const navigate = useNavigate()

  useEffect(() => {
    navigate(`/courses/${courseId}?offering=${offeringId}`, { replace: true })
  }, [courseId, offeringId, navigate])

  return null
}
