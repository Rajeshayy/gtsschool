"use client";

import styles from "./BackButton.module.css";

export function BackButton() {
  return (
    <button
      type="button"
      className={styles.button}
      aria-label="Go back"
      title="Go back"
      onClick={() => window.history.back()}
    >
      <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M19 12H5m7-7-7 7 7 7" />
      </svg>
    </button>
  );
}
