import React, { useEffect, useRef, useState } from "react";
import Papa from "papaparse";
import CsvPreviewTable from "../common/CsvPreviewTable";
import Modal from "../common/Modal";
import styles from "./ReportExportPreviewModal.module.css";
const escapeHtml = (value) =>
  String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
function printableCsv(filename, headers, rows) {
  const headings = headers.map((value) => `<th>${escapeHtml(value)}</th>`).join("");
  const body = rows.map((row) => (
    `<tr>${headers.map((header) => `<td>${escapeHtml(row[header])}</td>`).join("")}</tr>`
  )).join("");
  return `<!doctype html><html><head><title>${escapeHtml(filename)}</title>
<style>body{font-family:system-ui,sans-serif;margin:24px;color:#111}h1{font-size:18px}
table{border-collapse:collapse;width:100%;font-size:11px}th,td{border:1px solid #bbb;padding:5px;text-align:left}th{background:#eee}</style>
</head><body><h1>${escapeHtml(filename)}</h1><table><thead><tr>${headings}</tr></thead>
<tbody>${body}</tbody></table></body></html>`;
}
export default function ReportExportPreviewModal({ preview, onClose }) {
  const [objectUrl, setObjectUrl] = useState("");
  const [csvData, setCsvData] = useState(null);
  const [previewError, setPreviewError] = useState("");
  const pdfFrameRef = useRef(null);
  useEffect(() => {
    if (!preview?.blob) return undefined;
    let active = true;
    const url = URL.createObjectURL(preview.blob);
    setObjectUrl(url);
    setCsvData(null);
    setPreviewError("");
    if (preview.format === "csv") {
      preview.blob.text().then((text) => {
        if (!active) return;
        const parsed = Papa.parse(text, { header: true, skipEmptyLines: true });
        setCsvData({ headers: parsed.meta.fields || [], rows: parsed.data });
      }).catch(() => {
        if (active) setPreviewError("Unable to display the CSV preview.");
      });
    }
    return () => {
      active = false;
      URL.revokeObjectURL(url);
    };
  }, [preview]);
  function handleDownload() {
    if (!objectUrl || !preview) return;
    const link = document.createElement("a");
    link.href = objectUrl;
    link.download = preview.filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
  }
  function handlePrint() {
    if (preview?.format === "pdf") {
      const frameWindow = pdfFrameRef.current?.contentWindow;
      if (frameWindow?.print) {
        frameWindow.focus?.();
        frameWindow.print();
      } else {
        const printWindow = window.open(objectUrl, "_blank");
        if (!printWindow) {
          setPreviewError("Allow pop-ups to print this PDF export.");
          return;
        }
        printWindow.opener = null;
        const printPdf = () => {
          printWindow.focus?.();
          printWindow.print?.();
        };
        if (printWindow.addEventListener) {
          printWindow.addEventListener("load", printPdf, { once: true });
        } else {
          printPdf();
        }
      }
      return;
    }
    if (!preview || !csvData) return;
    const printWindow = window.open("", "_blank");
    if (!printWindow) {
      setPreviewError("Allow pop-ups to print this CSV export.");
      return;
    }
    printWindow.opener = null;
    printWindow.document.write(
      printableCsv(preview.filename, csvData.headers, csvData.rows)
    );
    printWindow.document.close();
    printWindow.focus();
    printWindow.print();
  }

  const footer = (
    <>
      <button type="button" className={styles.secondaryButton} onClick={onClose}>Close</button>
      <button
        type="button"
        className={styles.secondaryButton}
        onClick={handlePrint}
        disabled={!objectUrl || (preview?.format === "csv" && !csvData)}
      >
        Print
      </button>
      <button type="button" className={styles.primaryButton} onClick={handleDownload} disabled={!objectUrl}>
        Download
      </button>
    </>
  );

  return (
    <Modal
      open={Boolean(preview)}
      onClose={onClose}
      title={preview ? `${preview.format.toUpperCase()} export preview` : ""}
      xwide
      footer={footer}
    >
      {preview && (
        <div className={styles.content}>
          <dl className={styles.details}>
            <div><dt>File</dt><dd>{preview.filename}</dd></div>
            {(preview.details || []).map(({ label, value }) => (
              <div key={label}><dt>{label}</dt><dd>{String(value)}</dd></div>
            ))}
          </dl>
          {previewError && <p className={styles.error} role="alert">{previewError}</p>}
          {preview.format === "pdf" ? (
            objectUrl && (
              <iframe
                ref={pdfFrameRef}
                className={styles.pdfFrame}
                src={objectUrl}
                title={`${preview.filename} preview`}
              />
            )
          ) : csvData ? (
            <CsvPreviewTable
              headers={csvData.headers}
              rows={csvData.rows}
              totalRowCount={csvData.rows.length}
              maxRows={100}
            />
          ) : (
            <p className={styles.loading}>Preparing CSV preview…</p>
          )}
        </div>
      )}
    </Modal>
  );
}
