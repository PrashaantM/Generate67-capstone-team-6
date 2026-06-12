import styles from './Permissions.module.css'

export default function Permissions() {
  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <h1 className={styles.title}>Permissions</h1>
        <p className={styles.subtitle}>Role-based access control and system permissions</p>
      </div>
      <div className={styles.card}>
        <p className={styles.placeholder}>
          Permission management will be implemented in a future sprint.
        </p>
      </div>
    </div>
  )
}
