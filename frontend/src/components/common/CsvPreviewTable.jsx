import React from 'react'
import styles from './CsvPreviewTable.module.css'

export default function CsvPreviewTable ({ headers, rows, totalRowCount, maxRows = 5, rowMeta, headerHasError = false }) {
  const previewRows = rows.slice(0, maxRows)
  const previewMeta = rowMeta ? rowMeta.slice(0, maxRows) : null
  const remaining = totalRowCount - previewRows.length
  const invalidCount = rowMeta ? rowMeta.filter(meta => meta.errors.length > 0).length : 0

  return (
    <div className={styles.wrapper}>
      <div className={styles.tableScroll}>
        <table className={styles.table}>
          <thead>
            <tr>
              {previewMeta && <th className={headerHasError ? styles.invalidHeaderCell : undefined}>Row</th>}
              {headers.map((header, headerIndex) => (
                <th
                  key={`${header}-${headerIndex}`}
                  className={headerHasError ? styles.invalidHeaderCell : undefined}
                >
                  {header}
                </th>
              ))}
              {previewMeta && <th className={headerHasError ? styles.invalidHeaderCell : undefined}>Issues</th>}
            </tr>
          </thead>
          <tbody>
            {previewRows.map((row, rowIndex) => {
              const meta = previewMeta ? previewMeta[rowIndex] : null
              const hasErrors = meta ? meta.errors.length > 0 : false
              return (
                <tr key={rowIndex} className={hasErrors ? styles.invalidRow : undefined}>
                  {meta && <td>{meta.rowNumber}</td>}
                  {headers.map((header, headerIndex) => (
                    <td key={`${header}-${headerIndex}`}>{row[header]}</td>
                  ))}
                  {meta && (
                    <td className={hasErrors ? styles.issueCell : undefined}>
                      {hasErrors ? meta.errors.join('; ') : '—'}
                    </td>
                  )}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <p className={styles.meta}>
        {totalRowCount} row{totalRowCount === 1 ? '' : 's'} detected
        {remaining > 0 ? ` · showing first ${previewRows.length}` : ''}
        {rowMeta ? ` · ${invalidCount} invalid` : ''}
      </p>
    </div>
  )
}
