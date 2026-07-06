import React from "react"
import { NavLink, Outlet, useNavigate, useLocation } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import styles from './Layout.module.css'

/* ------------------------------------------------------------------ */
/*                             helpers                                */
/* ------------------------------------------------------------------ */

function NavIcon({ path }) {
  return (
    <svg
      className={styles.navIcon}
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      aria-hidden="true"
    >
      <path d={path} />
    </svg>
  )
}

const INSTRUCTOR_NAV = [
  {
    section: 'Overview',
    items: [
      { label: 'Dashboard', to: '/dashboard', icon: 'M2 2h7v7H2zM11 2h7v7h-7zM2 11h7v7H2zM11 11h7v7h-7z' },
    ],
  },
  {
    section: 'Teaching',
    items: [
      { label: 'Courses', to: '/courses', icon: 'M2 6l8-4 8 4v8l-8 4-8-4V6z' },
      { label: 'Question Banks', to: '/question-banks', icon: 'M9 3H5a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9M15 3l2 2-8 8H7v-2l8-8z' },
      { label: 'Exams', to: '/exams', icon: 'M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2' },
    ],
  },
  {
    section: 'Data',
    items: [
      { label: 'Exports', to: '/exports', icon: 'M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4' },
    ],
  },
]

const ADMIN_NAV = [
  {
    section: 'Overview',
    items: [
      { label: 'Dashboard', to: '/dashboard', icon: 'M2 2h7v7H2zM11 2h7v7h-7zM2 11h7v7H2zM11 11h7v7h-7z' },
    ],
  },
  {
    section: 'Management',
    items: [
      { label: 'Instructor Accounts', to: '/admin/instructors', icon: 'M17 21v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2M12 7a4 4 0 1 0 0-8 4 4 0 0 0 0 8z' },
      { label: 'Permissions', to: '/admin/permissions', icon: 'M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z' },
    ],
  },
]

const PAGE_TITLES = {
  '/dashboard': 'Dashboard',
  '/courses': 'Courses',
  '/question-banks': 'Question Banks',
  '/exams': 'Exam Management',
  '/exports': 'Exports',
  '/admin/instructors': 'Instructor Accounts',
  '/admin/permissions': 'Permissions',
}

function getPageTitle(pathname) {
  if (pathname.startsWith('/offerings/') && pathname.endsWith('/roster')) {
    return 'Student Roster'
  }

  if (pathname.startsWith('/exams/') && pathname.endsWith('/build')) {
    return 'Exam Builder'
  }

  if (pathname.startsWith('/exams/')) {
    return 'Exam Details'
  }

  if (pathname.startsWith('/courses/') && pathname.endsWith('/banks')) {
    return 'Question Banks'
  }

  if (pathname.startsWith('/courses/') && pathname.endsWith('/banks')) {
    return 'Question Banks'
  }
  return PAGE_TITLES[pathname] ?? 'ExamForge'
}

function decodePayload(token) {
  const part = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
  return JSON.parse(atob(part))
}

function getInitials(token) {
  try {
    const payload = decodePayload(token)
    const email = payload.sub || payload.email || ''
    return email.slice(0, 2).toUpperCase() || '??'
  } catch {
    return '??'
  }
}

function getEmail(token) {
  try {
    const payload = decodePayload(token)
    return payload.sub || payload.email || 'User'
  } catch {
    return 'User'
  }
}

/* ------------------------------------------------------------------ */
/*                              layout                                */
/* ------------------------------------------------------------------ */

export default function Layout() {
  const { role, token, logout } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()

  const navGroups = role === 'admin' ? ADMIN_NAV : INSTRUCTOR_NAV
  const initials = token ? getInitials(token) : '??'
  const email = token ? getEmail(token) : ''
  const roleLabel = role === 'admin' ? 'Administrator' : 'Instructor'
  const pageTitle = getPageTitle(location.pathname)

  function handleLogout() {
    logout()
    navigate('/login')
  }

  return (
    <div className={styles.shell}>
      {/* -------------------------- sidebar -------------------------- */}
      <aside className={styles.sidebar}>
        <div className={styles.sidebarLogo}>
          <div className={styles.sidebarLogoIcon}>EF</div>
          <div className={styles.sidebarLogoText}>
            ExamForge
            <span>{roleLabel}</span>
          </div>
        </div>

        <nav aria-label="Sidebar" className={styles.sidebarNav}>
          {navGroups.map(({ section, items }) => (
            <div key={section} className={styles.navSection}>
              <div className={styles.navSectionLabel}>{section}</div>
              {items.map(({ label, to, icon }) => (
                <NavLink
                  key={to}
                  to={to}
                  className={({ isActive }) =>
                    `${styles.navItem}${isActive ? ' ' + styles.active : ''}`
                  }
                >
                  <NavIcon path={icon} />
                  {label}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>

        <div className={styles.sidebarBottom}>
          <div className={styles.userAvatar}>{initials}</div>
          <div className={styles.userInfo}>
            <div className={styles.userName}>{email}</div>
            <div className={styles.userRole}>{roleLabel}</div>
          </div>
          <button className={styles.logoutBtn} onClick={handleLogout}>
            Log out
          </button>
        </div>
      </aside>

      {/* --------------------------- main --------------------------- */}
      <div className={styles.mainArea}>
        <header className={styles.topbar}>
          <div className={styles.topbarTitle}>{pageTitle}</div>
        </header>
        <main className={styles.contentArea}>
          <Outlet />
        </main>
      </div>
    </div>
  )
}
