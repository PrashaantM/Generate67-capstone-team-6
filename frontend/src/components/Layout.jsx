import React, { Suspense } from "react"
import { useState, createContext, useContext, useEffect, useMemo, useRef } from 'react'
import { Link, NavLink, Outlet, useNavigate, useLocation } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useTheme } from '../context/ThemeContext'
import SiteFooter from './common/SiteFooter'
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

// Top-bar nav links (after Courses) that route to existing standalone pages.
const INSTRUCTOR_MENU_LINKS = [
  { label: 'Exams', to: '/exams', icon: 'M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2' },
  { label: 'Question Banks', to: '/question-banks', icon: 'M4 4h12v12H4zM7 8h6M7 11h6M7 14h3' },
  { label: 'Exports', to: '/exports', icon: 'M10 12V3m0 0L7 6m3-3l3 3M4 14v2a2 2 0 002 2h8a2 2 0 002-2v-2' },
]

const TA_MENU_LINKS = [
  { label: 'Exams', to: '/exams', icon: 'M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012 2' },
]

const ADMIN_MENU_LINKS = [
  { label: 'Overview', to: '/dashboard', icon: 'M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6' },
  { label: 'Instructor Accounts', to: '/admin/instructors', icon: 'M17 21v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2M12 7a4 4 0 1 0 0-8 4 4 0 0 0 0 8z' },
  { label: 'TA Accounts', to: '/admin/tas', icon: 'M17 21v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2M12 7a4 4 0 1 0 0-8 4 4 0 0 0 0 8z' },
  { label: 'Admin Accounts', to: '/admin/admins', icon: 'M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z', godAdminOnly: true },
  { label: 'Audit Logs', to: '/admin/audit-logs', icon: 'M4 3h12v14H4zM7 7h6M7 10h6M7 13h4' },
  { label: 'Privacy & Retention', to: '/admin/retention', icon: 'M10 2l6 3v5c0 4-2.5 6.5-6 8-3.5-1.5-6-4-6-8V5l6-3zM7 10l2 2 4-4' },
]

const PAGE_TITLES = {
  '/': 'Courses',
  '/dashboard': 'Dashboard',
  '/question-banks': 'Question Banks',
  '/exams': 'Exam Management',
  '/exports': 'Exports',
  '/results/upload': 'Results Upload',
  '/admin/instructors': 'Instructor Accounts',
  '/admin/tas': 'TA Accounts',
  '/admin/admins': 'Admin Accounts',
  '/admin/audit-logs': 'Audit Logs',
  '/admin/retention': 'Privacy & Retention',
}

function getDefaultTitle(pathname) {
  if (pathname.startsWith('/offerings/') && pathname.endsWith('/roster')) {
    return 'Student Roster'
  }

  if (pathname.startsWith('/exams/')) {
    return 'Exam Details'
  }

  return PAGE_TITLES[pathname] ?? 'Generate67'
}

/** Role-aware app home: admins use /dashboard; instructors and TAs use Courses at /. */
export function getHomePath(role) {
  return role === 'admin' ? '/dashboard' : '/'
}

// Pages that own their own full-width layout (no contextual sidebar unless
// they explicitly opt in via useSetPageMeta).
const TOP_LEVEL_PATHS = new Set([
  '/',
  '/dashboard',
  ...INSTRUCTOR_MENU_LINKS.map((l) => l.to),
  ...ADMIN_MENU_LINKS.map((l) => l.to),
])

// Bank detail pages (/banks/:id) belong to Question Banks even though their
// URL doesn't start with /question-banks, so the top-bar item needs its own
// active check instead of NavLink's default prefix match.
function isNavItemActive(pathname, to) {
  if (to === '/question-banks') {
    return pathname === to || pathname.startsWith('/banks/')
  }
  return pathname === to || pathname.startsWith(`${to}/`)
}

// Generic back/breadcrumb trail for any nested route whose own page hasn't
// opted into useSetPageMeta yet (e.g. real course/exam titles). Pages can
// override this with real entity names once they're wired up.
function getDefaultBreadcrumb(pathname) {
  const segments = pathname.split('/').filter(Boolean)

  if (segments[0] === 'courses' && segments.length >= 2) {
    const courseId = segments[1]
    const crumbs = [{ label: 'Courses', to: '/' }]
    if (segments[2] === 'offerings') {
      crumbs.push({ label: 'Back to Course Details', to: `/?course=${courseId}` })
      crumbs.push({ label: 'Offering Details' })
    } else {
      crumbs.push({ label: 'Course Details' })
    }
    return crumbs
  }

  if (segments[0] === 'banks' && segments.length >= 2) {
    return [{ label: 'Question Banks', to: '/question-banks' }, { label: 'Question Bank Details' }]
  }

  if (segments[0] === 'offerings' && segments[2] === 'roster') {
    return [{ label: 'Courses', to: '/' }, { label: 'Student Roster' }]
  }

  if (segments[0] === 'exams' && segments.length >= 2) {
    const examId = segments[1]
    const crumbs = [{ label: 'Exams', to: '/exams' }]
    if (segments[1] === 'new') {
      crumbs.push({ label: 'New Exam' })
    } else if (segments[2] === 'analysis') {
      crumbs.push({ label: 'Exam Details', to: `/exams/${examId}` })
      crumbs.push({ label: 'Exam Analysis' })
    } else {
      crumbs.push({ label: 'Exam Details' })
    }
    return crumbs
  }

  return []
}

function getInitials(user) {
  if (!user) return '??'
  const first = user.first_name?.[0] ?? ''
  const last = user.last_name?.[0] ?? ''
  return (first + last).toUpperCase() || '??'
}

const THEME_OPTIONS = [
  { value: 'light', label: 'Light Mode' },
  { value: 'dark', label: 'Dark Mode' },
  { value: 'grey', label: 'Grey Mode' },
]

// WAI-ARIA radiogroup pattern: arrow keys move selection and focus between
// options (wrapping at the ends), Home/End jump to the first/last option,
// and only the checked option sits in the tab order (roving tabindex) so
// Tab enters/exits the group in one stop instead of stepping through
// every theme.
function ThemeRadioGroup({ theme, setTheme }) {
  const optionRefs = useRef([])

  function selectIndex(index) {
    const option = THEME_OPTIONS[index]
    setTheme(option.value)
    optionRefs.current[index]?.focus()
  }

  function handleKeyDown(event, index) {
    switch (event.key) {
      case 'ArrowRight':
      case 'ArrowDown':
        event.preventDefault()
        selectIndex((index + 1) % THEME_OPTIONS.length)
        break
      case 'ArrowLeft':
      case 'ArrowUp':
        event.preventDefault()
        selectIndex((index - 1 + THEME_OPTIONS.length) % THEME_OPTIONS.length)
        break
      case 'Home':
        event.preventDefault()
        selectIndex(0)
        break
      case 'End':
        event.preventDefault()
        selectIndex(THEME_OPTIONS.length - 1)
        break
      default:
        break
    }
  }

  return (
    <div className={styles.themeOptions} role="radiogroup" aria-label="Theme">
      {THEME_OPTIONS.map(({ value, label }, index) => {
        const checked = theme === value
        return (
          <button
            key={value}
            ref={(el) => { optionRefs.current[index] = el }}
            type="button"
            role="radio"
            aria-checked={checked}
            tabIndex={checked ? 0 : -1}
            className={`${styles.themeOption}${checked ? ' ' + styles.themeOptionActive : ''}`}
            onClick={() => setTheme(value)}
            onKeyDown={(event) => handleKeyDown(event, index)}
          >
            <span className={`${styles.themeSwatch} ${styles[`swatch-${value}`]}`} aria-hidden="true" />
            {label}
          </button>
        )
      })}
    </div>
  )
}

const FAQ_ITEMS = [
  {
    id: 'create-exam',
    question: 'How do I create a new exam?',
    answer: 'Open Exams, click New Exam, pick the course offering, then attach or auto-generate questions from your question banks.',
  },
  {
    id: 'mark-as-ready',
    question: 'What happens when I mark an exam as ready?',
    answer: 'Its questions, order, and marks are locked for good, and you can start generating variants for students.',
  },
  {
    id: 'variants',
    question: 'How do exam variants work?',
    answer: 'Each variant reshuffles the question order and answer choices so students seated near each other don’t share the same layout. Generate them from the Exam Variants section once the exam is ready.',
  },
  {
    id: 'upload-results',
    question: 'How do I upload student results?',
    answer: 'From Upload Results, choose the exam and upload a CSV with a variant_label (or variant_id) column plus each student’s per-question answers.',
  },
  {
    id: 'export',
    question: 'How do I export an exam?',
    answer: 'Open Exports, choose the exam and a variant, then download a PDF or DOCX that includes the instructor answer key.',
  },
  {
    id: 'labels',
    question: 'How do question labels work?',
    answer: 'Labels help you organize and filter questions inside a question bank -- attach one or more to a question, then filter by label while building an exam.',
  },
]

function FaqPopup({ onClose }) {
  const [activeId, setActiveId] = useState(null)
  const active = FAQ_ITEMS.find((item) => item.id === activeId)

  return (
    <div className={styles.overlay} role="dialog" aria-modal="true" aria-labelledby="faq-title" onClick={onClose}>
      <div className={styles.profileModal} onClick={(e) => e.stopPropagation()}>
        <h2 id="faq-title" className={styles.profileModalTitle}>Frequently Asked Questions</h2>

        <ul className={styles.faqList}>
          {FAQ_ITEMS.map((item) => (
            <li key={item.id}>
              <button type="button" className={styles.faqLink} onClick={() => setActiveId(item.id)}>
                {item.question}
              </button>
            </li>
          ))}
        </ul>

        <button className={styles.profileCloseBtn} onClick={onClose}>
          Close
        </button>
      </div>

      {active && (
        <div
          className={styles.overlay}
          role="dialog"
          aria-modal="true"
          aria-labelledby="faq-answer-title"
          onClick={(e) => { e.stopPropagation(); setActiveId(null) }}
        >
          <div className={styles.faqAnswerCard} onClick={(e) => e.stopPropagation()}>
            <h3 id="faq-answer-title" className={styles.faqAnswerQuestion}>{active.question}</h3>
            <p className={styles.faqAnswerText}>{active.answer}</p>
            <button className={styles.profileCloseBtn} onClick={() => setActiveId(null)}>
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

function ProfilePopup({ user, roleLabel, showHelp, onHelp, onClose }) {
  const { theme, setTheme } = useTheme()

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

        <div className={styles.profileField}>
          <div className={styles.label}>Theme</div>
          <ThemeRadioGroup theme={theme} setTheme={setTheme} />
        </div>

        {showHelp && (
          <button type="button" className={styles.profileHelpBtn} onClick={onHelp}>
            <NavIcon path="M10 18a8 8 0 100-16 8 8 0 000 16zM10 14v-.01M10 11a1.8 1.8 0 011-1.6c.6-.35 1-1 1-1.7A2 2 0 0010 6a2 2 0 00-2 1.8" />
            Help &amp; Onboarding
          </button>
        )}

        <button className={styles.profileCloseBtn} onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/*             page -> layout contextual metadata (sidebar)           */
/* ------------------------------------------------------------------ */
/*
 * Pages opt into a contextual sidebar (breadcrumb trail beyond the
 * current page, and/or a list of links scoped to the active section)
 * by calling useSetPageMeta from within the page component. Pages that
 * don't call it get no sidebar at all, so the content area gets the
 * full window width instead of reserving space nothing is using.
 */
const PageMetaContext = createContext(null)

export function useSetPageMeta(meta, enabled = true) {
  const setPageMeta = useContext(PageMetaContext)
  const metaKey = JSON.stringify(meta)

  useEffect(() => {
    if (!enabled) return undefined

    setPageMeta?.(meta)

    return () => setPageMeta?.(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [metaKey, enabled])
}

/* ------------------------------------------------------------------ */
/*                              layout                                */
/* ------------------------------------------------------------------ */

export default function Layout() {
  const { role, user, logout } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [showProfile, setShowProfile] = useState(false)
  const [showFaq, setShowFaq] = useState(false)
  const [pageMeta, setPageMeta] = useState(null)

  const menuLinks = role === 'admin'
    ? ADMIN_MENU_LINKS.filter((link) => !link.godAdminOnly || user?.is_god_admin)
    : role === 'ta' ? TA_MENU_LINKS : INSTRUCTOR_MENU_LINKS
  const initials = getInitials(user)
  const displayName = user ? `${user.first_name ?? ''} ${user.last_name ?? ''}`.trim() : ''
  const roleLabel = role === 'admin' ? 'Administrator' : role === 'ta' ? 'Teaching Assistant' : 'Instructor'
  const isTopLevel = TOP_LEVEL_PATHS.has(location.pathname)
  const breadcrumb = pageMeta?.breadcrumb ?? (isTopLevel ? [] : getDefaultBreadcrumb(location.pathname))
  const sidebarItems = pageMeta?.sidebarItems ?? []
  const showSidebar = (!isTopLevel || sidebarItems.length > 0) && !pageMeta?.hideSidebar
  const title = pageMeta?.title ?? getDefaultTitle(location.pathname)

  useEffect(() => {
    document.title = title === 'Generate67' ? 'Generate67' : `${title} · Generate67`
  }, [title])

  function handleLogout() {
    logout()
    navigate('/login')
  }

  function handleHelpAndOnboarding() {
    setShowProfile(false)
    setShowFaq(true)
  }

  const outletContext = useMemo(() => ({ setPageMeta }), [])
  const coursesActive = location.pathname === '/'
  const homePath = getHomePath(role)

  return (
    <>
      <div className={styles.shell}>
        {/* -------------------------- top bar -------------------------- */}
        <header className={styles.topbar}>
          <Link to={homePath} className={styles.brand} aria-label="Go to home">
            <img className={styles.brandIcon} src="/GenerateLogo.png" alt="" />
            <span className={styles.brandText}>Generate67</span>
          </Link>

          <div className={styles.topbarRight}>
            <nav aria-label="Primary" className={styles.topNavInline}>
              {role !== 'admin' && (
                <Link
                  to="/"
                  aria-current={coursesActive ? 'page' : undefined}
                  className={`${styles.navItem}${coursesActive ? ' ' + styles.active : ''}`}
                >
                  Courses
                </Link>
              )}
              {menuLinks.map(({ label, to }) => {
                const active = isNavItemActive(location.pathname, to)
                return (
                  <Link
                    key={to}
                    to={to}
                    aria-current={active ? 'page' : undefined}
                    className={`${styles.navItem}${active ? ' ' + styles.active : ''}`}
                  >
                    {label}
                  </Link>
                )
              })}
            </nav>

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
        </header>

        {showProfile && (
          <ProfilePopup
            user={user}
            roleLabel={roleLabel}
            showHelp={role !== 'admin'}
            onHelp={handleHelpAndOnboarding}
            onClose={() => setShowProfile(false)}
          />
        )}

        {showFaq && <FaqPopup onClose={() => setShowFaq(false)} />}

        {/* --------------------------- body ----------------------------- */}
        <div className={styles.body}>
          {showSidebar && (
            <aside className={styles.sidebar} aria-label="Section navigation">
              <button type="button" className={styles.backBtn} onClick={() => navigate(-1)}>
                <NavIcon path="M12 15l-5-5 5-5M7 10h8" />
                Back
              </button>

              {breadcrumb.length > 0 && (
                <nav className={styles.breadcrumbBox} aria-label="Breadcrumb">
                  {breadcrumb.map((crumb, i) => (
                    <div key={i} className={styles.breadcrumbItem}>
                      {crumb.to ? (
                        <Link to={crumb.to} className={styles.breadcrumbBtn}>
                          {crumb.label}
                        </Link>
                      ) : (
                        <span className={styles.breadcrumbCurrent}>{crumb.label}</span>
                      )}
                    </div>
                  ))}
                </nav>
              )}

              {sidebarItems.length > 0 && (
                <div className={styles.sidebarSection}>
                  <div className={styles.navSectionLabel}>{pageMeta?.sidebarTitle ?? 'On this page'}</div>
                  {sidebarItems.map(({ label, to, icon, onClick }) => (
                    onClick ? (
                      <button key={label} type="button" className={styles.sidebarNavItem} onClick={onClick}>
                        {icon && <NavIcon path={icon} />}
                        {label}
                      </button>
                    ) : (
                      <NavLink
                        key={to}
                        to={to}
                        className={({ isActive }) =>
                          `${styles.sidebarNavItem}${isActive ? ' ' + styles.active : ''}`
                        }
                      >
                        {icon && <NavIcon path={icon} />}
                        {label}
                      </NavLink>
                    )
                  ))}
                </div>
              )}
            </aside>
          )}

          <main className={`${styles.contentArea}${showSidebar ? '' : ' ' + styles.contentAreaFull}`}>
            <PageMetaContext.Provider value={setPageMeta}>
              <Suspense fallback={<p style={{ padding: '2rem' }}>Loading…</p>}>
                <Outlet context={outletContext} />
              </Suspense>
            </PageMetaContext.Provider>
          </main>
        </div>
      </div>

      {/* Deliberately a sibling of .shell rather than a child: .shell stays
          exactly 100vh, so nothing above loses a pixel and the strip lives just
          below the fold. Scrolling the document brings it up, top bar included. */}
      <SiteFooter className={styles.appFooter} />
    </>
  )
}
