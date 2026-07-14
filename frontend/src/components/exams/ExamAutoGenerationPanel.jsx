import React from 'react'
import useAutoGenerationPanel from '../../hooks/useAutoGenerationPanel'
import ExamAutoGenerationActions from './ExamAutoGenerationActions'
import ExamAutoGenerationConfig from './ExamAutoGenerationConfig'
import GenerationPreviewModal from './GenerationPreviewModal'
import QuestionBrowserPane from './QuestionBrowserPane'
import styles from './ExamAutoGenerationPanel.module.css'

function defaultLayout ({ config, pool, actions }) {
  return (
    <div className={styles.page}>
      {config}
      {pool}
      {actions}
    </div>
  )
}

export default function ExamAutoGenerationPanel ({
  examId,
  courseId,
  availableQuestions,
  attachedQuestions,
  onGenerated,
  onError,
  disabled = false,
  constructionConfig,
  children = defaultLayout,
}) {
  const panel = useAutoGenerationPanel({
    examId,
    courseId,
    availableQuestions,
    attachedQuestions,
    onGenerated,
    onError,
    disabled,
    constructionConfig,
  })

  if (panel.loading) {
    return children({
      config: <p className={styles.meta}>Loading auto-generation settings...</p>,
      pool: null,
      actions: null,
    })
  }

  return children({
    config: <ExamAutoGenerationConfig {...panel} />,
    pool: (
      <QuestionBrowserPane
        questions={panel.poolQuestions}
        readOnly
        title="Linked Question Pool"
        description="Preview of questions available from linked question banks."
        emptyTitle="No linked question banks"
        emptyDescription="Link a question bank in the settings panel to preview its questions here."
      />
    ),
    actions: (
      <>
        <ExamAutoGenerationActions {...panel} />
        <GenerationPreviewModal
          preview={panel.preview}
          loading={panel.previewLoading}
          onClose={() => panel.setPreview(null)}
          onConfirm={panel.handlePreviewConfirm}
        />
      </>
    ),
  })
}
