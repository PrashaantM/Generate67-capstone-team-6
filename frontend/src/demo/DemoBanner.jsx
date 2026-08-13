import React, { useState } from 'react'
import { resetDemoState } from './store'

const BAR_HEIGHT = 40

const barStyle = {
  position: 'fixed',
  top: 0,
  left: 0,
  right: 0,
  zIndex: 999999,
  height: BAR_HEIGHT,
  display: 'flex',
  alignItems: 'center',
  gap: 12,
  padding: '0 14px',
  background: '#1c1440',
  color: '#f4f2ff',
  fontSize: 13,
  fontFamily: 'Inter, system-ui, sans-serif',
  boxShadow: '0 1px 6px rgba(0,0,0,0.25)',
}

const panelStyle = {
  position: 'fixed',
  top: BAR_HEIGHT,
  right: 12,
  zIndex: 999999,
  background: '#ffffff',
  color: '#1c1440',
  border: '1px solid #d8d4ee',
  borderRadius: 8,
  padding: '12px 14px',
  fontSize: 13,
  fontFamily: 'Inter, system-ui, sans-serif',
  boxShadow: '0 8px 24px rgba(0,0,0,0.18)',
  width: 300,
  lineHeight: 1.5,
}

const buttonStyle = {
  background: 'transparent',
  border: '1px solid rgba(244,242,255,0.5)',
  color: '#f4f2ff',
  borderRadius: 6,
  padding: '4px 10px',
  fontSize: 12,
  cursor: 'pointer',
}

function CredentialRow({ role, email }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, marginBottom: 4 }}>
      <span style={{ color: '#6a63a8' }}>{role}</span>
      <code>{email} / demo1234</code>
    </div>
  )
}

export default function DemoBanner() {
  const [open, setOpen] = useState(false)

  return (
    <>
      <div style={barStyle}>
        <strong>Demo Mode</strong>
        <span style={{ opacity: 0.85 }}>
          Sample data only — everything runs in your browser, nothing is saved to a real server.
        </span>
        <span style={{ flex: 1 }} />
        <button style={buttonStyle} onClick={() => setOpen((v) => !v)}>
          {open ? 'Hide demo logins' : 'Demo logins'}
        </button>
        <button
          style={buttonStyle}
          onClick={() => {
            if (window.confirm('Reset all demo data back to the seeded sample? This clears anything you changed in this browser.')) {
              resetDemoState()
              window.location.reload()
            }
          }}
        >
          Reset demo data
        </button>
      </div>
      {open && (
        <div style={panelStyle}>
          <p style={{ marginTop: 0, fontWeight: 600 }}>Sign in as:</p>
          <CredentialRow role="Admin" email="admin@demo.local" />
          <CredentialRow role="Instructor" email="instructor@demo.local" />
          <CredentialRow role="TA" email="ta@demo.local" />
          <p style={{ marginBottom: 0, color: '#6a63a8' }}>
            Everything is faked in-browser (localStorage) — no real accounts, uploads, or exports leave your machine.
          </p>
        </div>
      )}
    </>
  )
}

export { BAR_HEIGHT }
