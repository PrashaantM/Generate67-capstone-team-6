import { useEffect, useState } from 'react'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000'

export default function App() {
  const [status, setStatus] = useState(null)
  const [error, setError] = useState(null)

  useEffect(() => {
    fetch(`${API_URL}/api/v1/status`)
      .then((r) => r.json())
      .then(setStatus)
      .catch((e) => setError(e.message))
  }, [])

  return (
    <div style={{ fontFamily: 'sans-serif', maxWidth: 600, margin: '60px auto', padding: '0 20px' }}>
      <h1>MCQ Exam Management Platform</h1>
      <h2>Backend Status</h2>
      {error && <p style={{ color: 'red' }}>Error: {error}</p>}
      {status ? (
        <pre style={{ background: '#f4f4f4', padding: 16, borderRadius: 6 }}>
          {JSON.stringify(status, null, 2)}
        </pre>
      ) : (
        !error && <p>Connecting to backend…</p>
      )}
      <p>
        <a href={`${API_URL}/api/v1/docs`} target="_blank" rel="noreferrer">
          Open API Docs (Swagger)
        </a>
      </p>
    </div>
  )
}
