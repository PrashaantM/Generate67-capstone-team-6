import React, { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import client from '../api/client'
import { PASSWORD_RULES_MESSAGE, validateNewPassword } from '../utils/passwordRules'
import styles from './LoginPage.module.css'

export default function ForgotPasswordPage() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()

  const [email, setEmail] = useState(() => searchParams.get('email') || '')
  const [emailError, setEmailError] = useState('')
  const [serverError, setServerError] = useState('')
  const [requestMessage, setRequestMessage] = useState('')
  const [devOtp, setDevOtp] = useState('')
  const [codeRequested, setCodeRequested] = useState(false)

  const [otpCode, setOtpCode] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [confirmErrors, setConfirmErrors] = useState({})
  const [confirmServerError, setConfirmServerError] = useState('')
  const [successMessage, setSuccessMessage] = useState('')

  async function requestCode() {
    setServerError('')
    setRequestMessage('')
    setDevOtp('')
    setOtpCode('')
    setConfirmErrors({})
    setConfirmServerError('')

    try {
      const response = await client.post('/auth/password-reset/request', { email })
      setRequestMessage(response.data.message)
      if (response.data.dev_otp) {
        setDevOtp(response.data.dev_otp)
      }
      setCodeRequested(true)
    } catch (err) {
      if (err.response?.status === 422) {
        setServerError('Please enter a valid email address.')
      } else {
        setServerError('Server error. Please try again.')
      }
    }
  }

  async function handleEmailSubmit(e) {
    e.preventDefault()
    if (!email) {
      setEmailError('Email is required')
      return
    }
    setEmailError('')
    await requestCode()
  }

  async function handleResend(e) {
    e.preventDefault()
    await requestCode()
  }

  async function handleConfirmSubmit(e) {
    e.preventDefault()

    const newErrors = {}
    if (!otpCode) newErrors.otpCode = 'Verification code is required'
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
    if (Object.keys(newErrors).length > 0) {
      setConfirmErrors(newErrors)
      return
    }

    setConfirmErrors({})
    setConfirmServerError('')
    setSuccessMessage('')

    try {
      const response = await client.post('/auth/password-reset/confirm', {
        email,
        otp_code: otpCode,
        new_password: password,
      })
      setSuccessMessage(response.data.message)
      setTimeout(() => navigate('/login'), 1500)
    } catch (err) {
      if (err.response?.status === 400) {
        setConfirmServerError(err.response.data.detail || 'Invalid or expired verification code')
      } else if (err.response?.status === 422) {
        setConfirmServerError(`Please enter a valid code and a ${PASSWORD_RULES_MESSAGE.toLowerCase()}.`)
      } else {
        setConfirmServerError('Server error. Please try again.')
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

        {!codeRequested ? (
          <>
            <p className={styles.loginSubtitle}>
              Enter your email and we'll send you a 6-digit verification code to reset your password.
            </p>

            <form onSubmit={handleEmailSubmit}>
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
                {emailError && (
                  <span role="alert" className={styles.fieldError}>{emailError}</span>
                )}
              </div>

              {serverError && (
                <p role="alert" className={styles.serverError}>{serverError}</p>
              )}

              <button type="submit" className={styles.submitBtn}>
                Send Verification Code
              </button>
            </form>
          </>
        ) : (
          <>
            <p className={styles.loginSubtitle}>
              Enter the verification code from your email, along with a new password.
            </p>

            {requestMessage && (
              <p role="status" className={styles.successMessage}>{requestMessage}</p>
            )}
            {devOtp && (
              <p className={styles.devResetLink}>
                Development code (visible only in dev mode): <strong>{devOtp}</strong>
              </p>
            )}
            {serverError && (
              <p role="alert" className={styles.serverError}>{serverError}</p>
            )}

            <form onSubmit={handleConfirmSubmit}>
              <div className={styles.formGroup}>
                <label htmlFor="otpCode">Verification Code</label>
                <input
                  id="otpCode"
                  type="text"
                  inputMode="numeric"
                  aria-label="Verification Code"
                  placeholder="123456"
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value)}
                />
                {confirmErrors.otpCode && (
                  <span role="alert" className={styles.fieldError}>{confirmErrors.otpCode}</span>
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
                {confirmErrors.password && (
                  <span role="alert" className={styles.fieldError}>{confirmErrors.password}</span>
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
                {confirmErrors.confirmPassword && (
                  <span role="alert" className={styles.fieldError}>{confirmErrors.confirmPassword}</span>
                )}
              </div>

              {confirmServerError && (
                <p role="alert" className={styles.serverError}>{confirmServerError}</p>
              )}
              {successMessage && (
                <p role="status" className={styles.successMessage}>{successMessage}</p>
              )}

              <button type="submit" className={styles.submitBtn}>
                Update Password
              </button>
            </form>

            <p className={styles.loginHint}>
              Didn't get a code? <a href="#" onClick={handleResend}>Resend code</a>
            </p>
          </>
        )}

        <p className={styles.loginHint}>
          <Link to="/login">Back to sign in</Link>
        </p>
      </div>
    </div>
  )
}
