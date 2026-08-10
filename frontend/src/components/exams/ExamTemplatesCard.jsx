import React from 'react'
import styles from './ExamAutoGenerationPanel.module.css'

export default function ExamTemplatesCard ({
  templates,
  selectedTemplateId,
  onSelect,
  onSave,
  // False until the configuration differs from what was loaded or last
  // applied -- saving a template identical to one that already exists just
  // clutters the list.
  canSave = true,
}) {
  return (
    <section className={styles.section} aria-labelledby="templates-heading">
      <h3 id="templates-heading">Exam Templates</h3>
      <div className={styles.templatesRow}>
        <label className={styles.visuallyHidden} htmlFor="exam-template-select">Exam template</label>
        <select
          id="exam-template-select"
          className={styles.templateSelect}
          value={selectedTemplateId}
          onChange={(event) => onSelect(event.target.value)}
        >
          <option value="">— Choose a template —</option>
          {templates.map((template) => (
            <option key={template.preset_id} value={template.preset_id}>{template.name}</option>
          ))}
        </select>
        <button
          type="button"
          className={styles.secondary}
          onClick={onSave}
          disabled={!canSave}
          title={canSave ? undefined : 'Change the configuration before saving it as a template'}
        >
          Save Current as Template
        </button>
      </div>
    </section>
  )
}
