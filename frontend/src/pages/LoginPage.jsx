import { useState } from 'react'
import { useNavigate, Navigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import client from '../api/client'
import styles from './LoginPage.module.css'

export default function LoginPage() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [activeTab, setActiveTab] = useState('instructor')
  const [errors, setErrors] = useState({})
  const [serverError, setServerError] = useState('')
  const { login, token } = useAuth()
  const navigate = useNavigate()

  if (token) return <Navigate to="/dashboard" replace />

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
      const { access_token, role } = response.data
      login(access_token, role)
      navigate('/dashboard')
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
          <div className={styles.loginLogoIcon}>EF</div>
          <div className={styles.loginLogoName}>
            Exam<span>Forge</span>
          </div>
        </div>

        <p className={styles.loginSubtitle}>
          Exam creation, variants, and analytics — in one place.
        </p>

        <div className={styles.loginTabs} role="tablist">
          <button
            role="tab"
            aria-selected={activeTab === 'instructor'}
            className={`${styles.loginTab} ${activeTab === 'instructor' ? styles.active : ''}`}
            onClick={() => setActiveTab('instructor')}
            type="button"
          >
            Instructor
          </button>
          <button
            role="tab"
            aria-selected={activeTab === 'administrator'}
            className={`${styles.loginTab} ${activeTab === 'administrator' ? styles.active : ''}`}
            onClick={() => setActiveTab('administrator')}
            type="button"
          >
            Administrator
          </button>
        </div>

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
            <label htmlFor="password">Password</label>
            <input
              id="password"
              type="password"
              aria-label="Password"
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            {errors.password && (
              <span role="alert" className={styles.fieldError}>{errors.password}</span>
            )}
          </div>

          {serverError && (
            <p role="alert" className={styles.serverError}>{serverError}</p>
          )}

          <button type="submit" className={styles.submitBtn}>
            Sign In
          </button>
        </form>

        <p className={styles.loginHint}>
          Sign in with your university credentials.
        </p>
      </div>
    </div>
  )
}
