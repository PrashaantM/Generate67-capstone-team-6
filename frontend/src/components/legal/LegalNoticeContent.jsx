import React from 'react'
import {
  LEGAL_NOTICE_SECTIONS,
  LEGAL_NOTICE_TITLE,
  LEGAL_NOTICE_VERSION,
} from '../../content/legalNotice'
import styles from './LegalNoticeContent.module.css'

function SectionBody({ paragraphs = [], bullets = [] }) {
  return (
    <>
      {paragraphs.map((text) => (
        <p key={text.slice(0, 48)}>{text}</p>
      ))}
      {bullets.length > 0 && (
        <ul>
          {bullets.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      )}
    </>
  )
}

export default function LegalNoticeContent({ className = '' }) {
  return (
    <article className={`${styles.article}${className ? ` ${className}` : ''}`}>
      <header className={styles.header}>
        <h1>{LEGAL_NOTICE_TITLE}</h1>
        <p className={styles.meta}>Version {LEGAL_NOTICE_VERSION} · August 2026</p>
        <p>
          Please read this before you use ExamForge. It covers the open-source
          license, how you should use the app, and how we handle personal data.
        </p>
      </header>

      {LEGAL_NOTICE_SECTIONS.map((section) => (
        <section key={section.id} className={styles.section} aria-labelledby={`legal-${section.id}`}>
          <h2 id={`legal-${section.id}`}>{section.heading}</h2>
          <SectionBody paragraphs={section.paragraphs} bullets={section.bullets} />
          {(section.subsections || []).map((sub) => (
            <div key={sub.heading} className={styles.subsection}>
              <h3>{sub.heading}</h3>
              <SectionBody paragraphs={sub.paragraphs} bullets={sub.bullets} />
            </div>
          ))}
        </section>
      ))}

      <p className={styles.acceptanceNote}>
        By checking “I agree”, you confirm that you have read this notice.
      </p>
    </article>
  )
}
