import React from "react";
import styles from "./ReportIconButton.module.css";


export default function ReportIconButton({
  label,
  onClick,
  disabled = false,
}) {
  return (
    <button
      type="button"
      className={styles.button}
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
    >
      <svg
        className={styles.icon}
        viewBox="0 0 24 24"
        aria-hidden="true"
        focusable="false"
      >
        <path d="M5 19V10h3v9H5Zm5 0V5h3v14h-3Zm5 0v-7h3v7h-3Z" />
        <path d="M4 21h16" />
      </svg>
    </button>
  );
}
