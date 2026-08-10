import React, { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import client from '../api/client'
import { PASSWORD_RULES_MESSAGE, validateNewPassword } from '../utils/passwordRules'
import SiteFooter from '../components/common/SiteFooter'
import styles from './LoginPage.module.css'

export default function ActivateAccountPage() {
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()

  const [email, setEmail] = useState(searchParams.get('email') || '')
  const [otpCode, setOtpCode] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [acceptLegalNotice, setAcceptLegalNotice] = useState(false)
  const [errors, setErrors] = useState({})
  const [serverError, setServerError] = useState('')
  const [successMessage, setSuccessMessage] = useState('')

  async function handleSubmit(e) {
    e.preventDefault()

    const newErrors = {}
    if (!email) newErrors.email = 'Email is required'
    if (!otpCode) newErrors.otpCode = 'Activation code is required'
    else if (!/^\d{6}$/.test(otpCode)) newErrors.otpCode = 'Enter the 6-digit code'
    if (!password) newErrors.password = 'New password is required'
    else {
      const passwordError = validateNewPassword(password)
      if (passwordError) newErrors.password = passwordError
    }
    if (!confirmPassword) newErrors.confirmPassword = 'Please confirm your password'
    if (password && confirmPassword && password !== confirmPassword) {
      newErrors.confirmPassword = 'Passwords do not match'
    }
    if (!acceptLegalNotice) {
      newErrors.acceptLegalNotice = 'You must accept the Legal & Privacy Notice'
    }
    if (Object.keys(newErrors).length > 0) {
      setErrors(newErrors)
      return
    }

    setErrors({})
    setServerError('')
    setSuccessMessage('')

    try {
      const response = await client.post('/auth/account-activation/confirm', {
        email: email.trim(),
        otp_code: otpCode.trim(),
        new_password: password,
        accept_legal_notice: true,
      })
      setSuccessMessage(response.data.message)
      setTimeout(() => navigate('/login'), 1500)
    } catch (err) {
      if (err.response?.status === 400) {
        const detail = err.response.data?.detail
        const message = typeof detail === 'string'
          ? detail
          : 'Invalid or expired activation code'
        setServerError(
          message === 'Invalid or expired activation code'
            ? `${message}. Contact your administrator for a new one.`
            : message
        )
      } else if (err.response?.status === 422) {
        const detail = err.response.data?.detail
        const first = Array.isArray(detail) ? detail[0]?.msg : null
        setServerError(
          first
          || `Please enter a valid email, code, accept the Legal & Privacy Notice, and ${PASSWORD_RULES_MESSAGE.toLowerCase()}.`,
        )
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
          <img className={styles.loginLogoIcon} src="/GenerateLogo.png" alt="Generate67" />
          <div className={styles.loginLogoName}>
            Generate67
          </div>
        </div>

        <p className={styles.loginSubtitle}>
          Enter the activation code sent to your email along with a new password
          (at least 8 characters, including a letter and a number) to finish setting up your account.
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

          <div className={styles.formGroup}>
            <label htmlFor="otpCode">Activation Code</label>
            <input
              id="otpCode"
              type="text"
              inputMode="numeric"
              aria-label="Activation Code"
              placeholder="123456"
              value={otpCode}
              onChange={(e) => setOtpCode(e.target.value)}
            />
            {errors.otpCode && (
              <span role="alert" className={styles.fieldError}>{errors.otpCode}</span>
            )}
          </div>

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

          <div className={styles.formGroup}>
            <label className={styles.rememberLabel}>
              <input
                type="checkbox"
                checked={acceptLegalNotice}
                onChange={(e) => setAcceptLegalNotice(e.target.checked)}
                aria-label="I agree to the Legal and Privacy Notice"
              />
              <span>
                I agree to the{' '}
                <Link to="/legal" target="_blank" rel="noreferrer">
                  legal notice
                </Link>
              </span>
            </label>
            {errors.acceptLegalNotice && (
              <span role="alert" className={styles.fieldError}>{errors.acceptLegalNotice}</span>
            )}
          </div>

          {serverError && (
            <p role="alert" className={styles.serverError}>{serverError}</p>
          )}
          {successMessage && (
            <p role="status" className={styles.successMessage}>{successMessage}</p>
          )}

          <button type="submit" className={styles.submitBtn}>
            Activate Account
          </button>
        </form>

        <p className={styles.loginHint}>
          <Link to="/login">Back to sign in</Link>
        </p>
      </div>
      <SiteFooter className={styles.authFooter} />
    </div>
  )
}
