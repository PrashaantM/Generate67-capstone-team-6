import React from 'react'
import styles from './CsvPreviewTable.module.css'

export default function CsvPreviewTable ({ headers, rows, totalRowCount, maxRows = 5 }) {
  const previewRows = rows.slice(0, maxRows)
  const remaining = totalRowCount - previewRows.length

  return (
    <div className={styles.wrapper}>
      <div className={styles.tableScroll}>
        <table className={styles.table}>
          <thead>
            <tr>
              {headers.map(header => (
                <th key={header}>{header}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {previewRows.map((row, rowIndex) => (
              <tr key={rowIndex}>
                {headers.map(header => (
                  <td key={header}>{row[header]}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className={styles.meta}>
        {totalRowCount} row{totalRowCount === 1 ? '' : 's'} detected
        {remaining > 0 ? ` · showing first ${previewRows.length}` : ''}
      </p>
    </div>
  )
}
