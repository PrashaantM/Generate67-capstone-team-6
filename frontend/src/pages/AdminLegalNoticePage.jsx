import React from 'react'
import LegalNoticeContent from '../components/legal/LegalNoticeContent'
import styles from './AdminLegalNoticePage.module.css'

export default function AdminLegalNoticePage() {
  return (
    <div className={styles.page}>
      <LegalNoticeContent />
    </div>
  )
}
