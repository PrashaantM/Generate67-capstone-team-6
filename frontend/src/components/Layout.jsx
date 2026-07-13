import React from "react"
import { useState } from 'react'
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
      // NEW EXAM LINK
      {label: 'Exams', to: '/exams', icon: 'M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2'},
      { label: 'Exports', to: '/exports', icon: 'M10 3v9m0 0l-3-3m3 3l3-3M4 15v1a2 2 0 002 2h8a2 2 0 002-2v-1' },
      { label: 'Results Upload', to: '/results/upload', icon: 'M4 4h12v12H4zM7 8h6M7 11h6M7 14h3' },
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

  return PAGE_TITLES[pathname] ?? 'ExamForge'
}

function getInitials(user) {
  if (!user) return '??'
  const first = user.first_name?.[0] ?? ''
  const last = user.last_name?.[0] ?? ''
  return (first + last).toUpperCase() || '??'
}

function ProfilePopup({ user, roleLabel, onClose }) {
  return (
    <div className={styles.overlay} role="dialog" aria-modal="true" aria-labelledby="profile-title" onClick={onClose}>
      <div className={styles.profileModal} onClick={(e) => e.stopPropagation()}>
        <div className={styles.profileModalHeader}>
          <div className={styles.userAvatar}>{getInitials(user)}</div>
          <div>
            <h2 id="profile-title" className={styles.profileModalTitle}>
              {user ? `${user.first_name} ${user.last_name}` : 'Account'}
            </h2>
            <span className={styles.profileModalRole}>{roleLabel}</span>
          </div>
        </div>

        <div className={styles.profileField}>
          <div className={styles.label}>Email</div>
          <div className={styles.profileValue}>{user?.email ?? '—'}</div>
        </div>

        <button className={styles.profileCloseBtn} onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/*                              layout                                */
/* ------------------------------------------------------------------ */

export default function Layout() {
  const { role, user, logout } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [showProfile, setShowProfile] = useState(false)

  const navGroups = role === 'admin' ? ADMIN_NAV : INSTRUCTOR_NAV
  const initials = getInitials(user)
  const displayName = user ? `${user.first_name ?? ''} ${user.last_name ?? ''}`.trim() : ''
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
          <button
            type="button"
            className={styles.profileTrigger}
            onClick={() => setShowProfile(true)}
            aria-haspopup="dialog"
          >
            <div className={styles.userAvatar}>{initials}</div>
            <div className={styles.userInfo}>
              <div className={styles.userName}>{displayName}</div>
              <div className={styles.userRole}>{roleLabel}</div>
            </div>
          </button>
          <button className={styles.logoutBtn} onClick={handleLogout}>
            Log out
          </button>
        </div>
      </aside>

      {showProfile && (
        <ProfilePopup user={user} roleLabel={roleLabel} onClose={() => setShowProfile(false)} />
      )}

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
