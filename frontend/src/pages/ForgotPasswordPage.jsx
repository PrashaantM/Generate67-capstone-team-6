import React, { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import client from '../api/client'
import { PASSWORD_RULES_MESSAGE, validateNewPassword } from '../utils/passwordRules'
import SiteFooter from '../components/common/SiteFooter'
import styles from './LoginPage.module.css'

export default function ForgotPasswordPage() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()

  // URLSearchParams.get() returns only the first occurrence of a repeated
  // key (e.g. ?email=a@x.com&email=b@x.com resolves to "a@x.com") — a
  // duplicated param is silently ignored rather than merged or erroring.
  const urlEmail = searchParams.get('email') || ''
  const urlStep = searchParams.get('step')

  const [email, setEmail] = useState(urlEmail)
  const [emailError, setEmailError] = useState('')
  const [serverError, setServerError] = useState('')
  const [requestMessage, setRequestMessage] = useState('')
  // Email reset links include step=reset so recipients land on the code +
  // new-password form. OTP is never taken from the URL.
  const [codeRequested, setCodeRequested] = useState(
    () => urlStep === 'reset' && Boolean(urlEmail),
  )

  const [otpCode, setOtpCode] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [confirmErrors, setConfirmErrors] = useState({})
  const [confirmServerError, setConfirmServerError] = useState('')
  const [successMessage, setSuccessMessage] = useState('')

  // Which email/step combo from the URL has already been applied to state,
  // so a client-side navigation to a different emailed link — without a
  // full page reload — re-syncs the form instead of silently keeping a
  // previous session's OTP/password inputs (or wrong account) around.
  const consumedParams = useRef(`${urlEmail}|${urlStep || ''}`)

  useEffect(() => {
    if (!urlEmail && !urlStep) return

    const signature = `${urlEmail}|${urlStep || ''}`
    if (signature !== consumedParams.current) {
      consumedParams.current = signature
      setEmail(urlEmail)
      setCodeRequested(urlStep === 'reset' && Boolean(urlEmail))
      setOtpCode('')
      setPassword('')
      setConfirmPassword('')
      setConfirmErrors({})
      setConfirmServerError('')
      setRequestMessage('')
      setServerError('')
      setSuccessMessage('')
    }

    // The email (and step flag) only need to reach this component's state
    // once. Strip them from the visible URL immediately so they don't
    // linger in the address bar, browser history, or get replayed via the
    // Referer header on later same-app navigation.
    navigate('/forgot-password', { replace: true })
  }, [urlEmail, urlStep, navigate])

  async function requestCode() {
    setServerError('')
    setRequestMessage('')
    setOtpCode('')
    setConfirmErrors({})
    setConfirmServerError('')

    try {
      const response = await client.post('/auth/password-reset/request', { email })
      setRequestMessage(response.data.message)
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
          <img className={styles.loginLogoIcon} src="/GenerateLogo.png" alt="Generate67" />
          <div className={styles.loginLogoName}>
            Generate67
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
      <SiteFooter className={styles.authFooter} />
    </div>
  )
}
