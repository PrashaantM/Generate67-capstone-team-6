import React, { useState } from 'react'
import { Link } from 'react-router-dom'
import client from '../api/client'
import styles from './LoginPage.module.css'

function resetPathFromUrl(url) {
  try {
    const parsed = new URL(url)
    return `${parsed.pathname}${parsed.search}`
  } catch {
    return url
  }
}

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('')
  const [errors, setErrors] = useState({})
  const [serverError, setServerError] = useState('')
  const [successMessage, setSuccessMessage] = useState('')
  const [devResetUrl, setDevResetUrl] = useState('')

  async function handleSubmit(e) {
    e.preventDefault()

    const newErrors = {}
    if (!email) newErrors.email = 'Email is required'
    if (Object.keys(newErrors).length > 0) {
      setErrors(newErrors)
      return
    }

    setErrors({})
    setServerError('')
    setSuccessMessage('')
    setDevResetUrl('')

    try {
      const response = await client.post('/auth/password-reset/request', { email })
      setSuccessMessage(response.data.message)
      if (response.data.reset_url) {
        setDevResetUrl(response.data.reset_url)
      }
    } catch (err) {
      if (err.response?.status === 422) {
        setServerError('Please enter a valid email address.')
      } else {
        setServerError('Server error. Please try again.')
      }
    }
  }

  return (
    <div className={styles.loginScreen}>
      <div className={styles.bgCircles} />
      <div className={styles.loginCard}>
        <div className={styles.loginLogo}>
          <div className={styles.loginLogoIcon}>EF</div>
          <div className={styles.loginLogoName}>
            Exam<span>Forge</span>
          </div>
        </div>

        <p className={styles.loginSubtitle}>
          Reset your instructor account password.
        </p>

        <form onSubmit={handleSubmit}>
          <div className={styles.formGroup}>
            <label htmlFor="email">Email</label>
            <input
              id="email"
              type="email"
              aria-label="Email"
              placeholder="you@university.edu"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            {errors.email && (
              <span role="alert" className={styles.fieldError}>{errors.email}</span>
            )}
          </div>

          {serverError && (
            <p role="alert" className={styles.serverError}>{serverError}</p>
          )}
          {successMessage && (
            <p role="status" className={styles.successMessage}>{successMessage}</p>
          )}
          {devResetUrl && (
            <p className={styles.devResetLink}>
              Development reset link:{' '}
              <Link to={resetPathFromUrl(devResetUrl)}>{devResetUrl}</Link>
            </p>
          )}

          <button type="submit" className={styles.submitBtn}>
            Send Reset Link
          </button>
        </form>

        <p className={styles.loginHint}>
          <Link to="/login">Back to sign in</Link>
        </p>
      </div>
    </div>
  )
}
