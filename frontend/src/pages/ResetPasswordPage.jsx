import React, { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import client from '../api/client'
import styles from './LoginPage.module.css'

export default function ResetPasswordPage() {
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const token = searchParams.get('token') || ''

  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [errors, setErrors] = useState({})
  const [serverError, setServerError] = useState('')
  const [successMessage, setSuccessMessage] = useState('')

  async function handleSubmit(e) {
    e.preventDefault()

    const newErrors = {}
    if (!token) newErrors.token = 'Reset token is missing from the link.'
    if (!password) newErrors.password = 'New password is required'
    if (password && password.length < 8) {
      newErrors.password = 'Password must be at least 8 characters'
    }
    if (!confirmPassword) newErrors.confirmPassword = 'Please confirm your password'
    if (password && confirmPassword && password !== confirmPassword) {
      newErrors.confirmPassword = 'Passwords do not match'
    }
    if (Object.keys(newErrors).length > 0) {
      setErrors(newErrors)
      return
    }

    setErrors({})
    setServerError('')
    setSuccessMessage('')

    try {
      const response = await client.post('/auth/password-reset/confirm', {
        token,
        new_password: password,
      })
      setSuccessMessage(response.data.message)
      setTimeout(() => navigate('/login'), 1500)
    } catch (err) {
      if (err.response?.status === 400) {
        setServerError(err.response.data.detail || 'Invalid or expired reset token')
      } else if (err.response?.status === 422) {
        setServerError('Please enter a valid password of at least 8 characters.')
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
          Choose a new password for your instructor account.
        </p>

        <form onSubmit={handleSubmit}>
          {!token && (
            <p role="alert" className={styles.serverError}>
              This reset link is invalid. Request a new password reset.
            </p>
          )}

          <div className={styles.formGroup}>
            <label htmlFor="password">New Password</label>
            <input
              id="password"
              type="password"
              aria-label="New Password"
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            {errors.password && (
              <span role="alert" className={styles.fieldError}>{errors.password}</span>
            )}
          </div>

          <div className={styles.formGroup}>
            <label htmlFor="confirmPassword">Confirm Password</label>
            <input
              id="confirmPassword"
              type="password"
              aria-label="Confirm Password"
              placeholder="••••••••"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
            />
            {errors.confirmPassword && (
              <span role="alert" className={styles.fieldError}>{errors.confirmPassword}</span>
            )}
          </div>

          {serverError && (
            <p role="alert" className={styles.serverError}>{serverError}</p>
          )}
          {successMessage && (
            <p role="status" className={styles.successMessage}>{successMessage}</p>
          )}

          <button type="submit" className={styles.submitBtn} disabled={!token}>
            Update Password
          </button>
        </form>

        <p className={styles.loginHint}>
          <Link to="/forgot-password">Request a new reset link</Link>
          {' · '}
          <Link to="/login">Back to sign in</Link>
        </p>
      </div>
    </div>
  )
}
