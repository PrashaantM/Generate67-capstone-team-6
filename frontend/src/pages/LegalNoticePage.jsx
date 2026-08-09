import React from 'react'
import { Link } from 'react-router-dom'
import LegalNoticeContent from '../components/legal/LegalNoticeContent'
import SiteFooter from '../components/common/SiteFooter'
import styles from './LegalNoticePage.module.css'

export default function LegalNoticePage() {
  return (
    <div className={styles.page}>
      <div className={styles.bgCircles} />
      <main className={styles.panel}>
        <p className={styles.back}>
          <Link to="/login">← Back to sign in</Link>
        </p>
        <LegalNoticeContent />
      </main>
      <SiteFooter className={styles.footer} />
    </div>
  )
}
