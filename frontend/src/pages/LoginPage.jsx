import React from "react"
import { useState } from 'react'
import { useNavigate, Navigate, Link } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import client from '../api/client'
import SiteFooter from '../components/common/SiteFooter'
import { hasAcceptedCurrentLegalNotice } from '../content/legalNotice'
import styles from './LoginPage.module.css'

export default function LoginPage() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [rememberMe, setRememberMe] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const [errors, setErrors] = useState({})
  const [serverError, setServerError] = useState('')
  const { login, token, role, user } = useAuth()
  const navigate = useNavigate()

  if (token) {
    if (!hasAcceptedCurrentLegalNotice(user)) {
      return <Navigate to="/accept-legal-notice" replace />
    }
    return <Navigate to={role === 'admin' ? '/dashboard' : '/'} replace />
  }

  async function handleSubmit(e) {
    e.preventDefault()

    const newErrors = {}
    if (!email) newErrors.email = 'Email is required'
    if (!password) newErrors.password = 'Password is required'
    if (Object.keys(newErrors).length > 0) {
      setErrors(newErrors)
      return
    }

    setErrors({})
    setServerError('')

    try {
      const response = await client.post('/auth/login', { email, password })
      const { access_token, role, user } = response.data
      login(access_token, role, user, rememberMe)
      if (!hasAcceptedCurrentLegalNotice(user)) {
        navigate('/accept-legal-notice')
      } else {
        navigate(role === 'admin' ? '/dashboard' : '/')
      }
    } catch (err) {
      if (err.response?.status === 401) {
        setServerError('Invalid email or password')
      } else if (err.response?.status === 422) {
        setServerError('Please enter a valid email address and password.')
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
          <img className={styles.loginLogoImage} src="/Generate67.png" alt="Generate67" />
        </div>

        <form onSubmit={handleSubmit}>
          <div className={styles.formGroup}>
            <label htmlFor="email">Email</label>
            <input
              id="email"
              name="username"
              type="email"
              autoComplete="username"
              aria-label="Email"
              placeholder="you@university.edu"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            {errors.email && (
              <span role="alert" className={styles.fieldError}>{errors.email}</span>
            )}
          </div>

          <div className={styles.formGroup}>
            <label htmlFor="password">Password</label>
            <div className={styles.passwordField}>
              <input
                id="password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                aria-label="Password"
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <button
                type="button"
                className={styles.passwordToggle}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                aria-pressed={showPassword}
                onClick={() => setShowPassword((current) => !current)}
              >
                {showPassword ? (
                  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                    <path d="M2 10s3-6 8-6 8 6 8 6-3 6-8 6-8-6-8-6z" strokeLinecap="round" strokeLinejoin="round" />
                    <circle cx="10" cy="10" r="2.4" />
                  </svg>
                ) : (
                  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                    <path d="M2 10s3-6 8-6 8 6 8 6-3 6-8 6-8-6-8-6z" strokeLinecap="round" strokeLinejoin="round" />
                    <circle cx="10" cy="10" r="2.4" />
                    <path d="M3 3l14 14" strokeLinecap="round" />
                  </svg>
                )}
              </button>
            </div>
            {errors.password && (
              <span role="alert" className={styles.fieldError}>{errors.password}</span>
            )}
          </div>

          <div className={styles.rememberRow}>
            <label className={styles.rememberLabel}>
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
              />
              Remember me
            </label>
            <Link to="/forgot-password">Forgot your password?</Link>
          </div>

          {serverError && (
            <p role="alert" className={styles.serverError}>{serverError}</p>
          )}

          <button type="submit" className={styles.submitBtn}>
            Log In
          </button>
        </form>

        <p className={styles.accountNotice}>
          Accounts are created by an administrator. Contact your administrator to get an account, then verify your email to sign in.
        </p>
        <p className={styles.loginHint}>
          <Link to="/legal">Legal notice</Link>
        </p>
      </div>
      <SiteFooter className={styles.authFooter} />
    </div>
  )
}
