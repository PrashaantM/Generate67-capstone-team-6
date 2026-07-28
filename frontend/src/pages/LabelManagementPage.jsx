import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { NavLink, useParams } from 'react-router-dom'
import {
  createQuestionLabel,
  deleteQuestionLabel,
  fetchCourseLabels,
  getBackendErrorMessage,
  updateQuestionLabel,
} from '../api/client'
import { useSetPageMeta } from '../components/Layout'
import Modal from '../components/common/Modal'
import { countUsageByPaletteColor, LABEL_COLOR_PALETTE } from '../utils/labelColor'
import styles from './LabelManagementPage.module.css'

const EMPTY_FORM = { name: '', description: '', color: '' }

// `usageCounts`: Map from palette hex -> how many existing labels already
// use that color (see countUsageByPaletteColor). Shown as a small badge so
// picking a still-unused swatch is a glance, not a memory test.
function ColorSwatchPicker ({ value, onChange, usageCounts }) {
  return (
    <div>
      <div className={styles.colorSwatchGrid} role="radiogroup" aria-label="Label color">
        {LABEL_COLOR_PALETTE.map((color) => {
          const count = usageCounts?.get(color) ?? 0
          return (
            <button
              key={color}
              type="button"
              role="radio"
              aria-checked={value === color}
              aria-label={count > 0 ? `${color}, in use by ${count} label${count === 1 ? '' : 's'}` : color}
              className={`${styles.colorSwatch}${value === color ? ` ${styles.colorSwatchSelected}` : ''}`}
              style={{ background: color }}
              onClick={() => onChange(color)}
            >
              {count > 0 && <span className={styles.colorSwatchCount}>{count}</span>}
            </button>
          )
        })}
      </div>
      <p className={styles.colorSwatchLegend}>In use (number = count)</p>
    </div>
  )
}

export default function LabelManagementPage () {
  const { courseId } = useParams()
  const [labels, setLabels] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const [createOpen, setCreateOpen] = useState(false)
  const [createForm, setCreateForm] = useState(EMPTY_FORM)
  const [createError, setCreateError] = useState('')
  const [creating, setCreating] = useState(false)

  const [editingLabel, setEditingLabel] = useState(null)
  const [editForm, setEditForm] = useState(EMPTY_FORM)
  const [editError, setEditError] = useState('')
  const [saving, setSaving] = useState(false)

  const [confirmDelete, setConfirmDelete] = useState(null)
  const [deleteError, setDeleteError] = useState('')
  const [deleting, setDeleting] = useState(false)

  useSetPageMeta({ hideSidebar: true })

  const colorUsageCounts = useMemo(
    () => countUsageByPaletteColor(labels.map((label) => label.color)),
    [labels]
  )

  // First swatch nobody's used yet (falls back to the first swatch overall
  // once every color has at least one label on it).
  const nextUnusedColor = useMemo(
    () => LABEL_COLOR_PALETTE.find((color) => (colorUsageCounts.get(color) ?? 0) === 0) ?? LABEL_COLOR_PALETTE[0],
    [colorUsageCounts]
  )

  const loadLabels = useCallback(() => {
    setLoading(true)
    fetchCourseLabels(courseId)
      .then(setLabels)
      .catch((err) => setError(getBackendErrorMessage(err, 'Failed to load labels.')))
      .finally(() => setLoading(false))
  }, [courseId])

  useEffect(() => {
    loadLabels()
  }, [loadLabels])

  function openCreateModal () {
    setCreateForm({ ...EMPTY_FORM, color: nextUnusedColor })
    setCreateError('')
    setCreateOpen(true)
  }

  async function handleCreateSubmit (event) {
    event.preventDefault()
    const name = createForm.name.trim()
    if (!name) {
      setCreateError('Name is required.')
      return
    }

    setCreating(true)
    setCreateError('')
    try {
      const label = await createQuestionLabel(courseId, {
        name,
        description: createForm.description.trim() || null,
        color: createForm.color || null,
      })
      setLabels((current) => [...current, label].sort((a, b) => a.name.localeCompare(b.name)))
      setCreateOpen(false)
    } catch (err) {
      setCreateError(getBackendErrorMessage(err, 'Failed to create label.'))
    } finally {
      setCreating(false)
    }
  }

  function openEditModal (label) {
    setEditingLabel(label)
    setEditForm({
      name: label.name,
      description: label.description || '',
      color: label.color || '',
    })
    setEditError('')
  }

  async function handleEditSubmit (event) {
    event.preventDefault()
    const name = editForm.name.trim()
    if (!name) {
      setEditError('Name is required.')
      return
    }

    setSaving(true)
    setEditError('')
    try {
      const updated = await updateQuestionLabel(editingLabel.label_id, {
        name,
        description: editForm.description.trim() || null,
        color: editForm.color || null,
      })
      setLabels((current) =>
        current
          .map((label) => (label.label_id === updated.label_id ? updated : label))
          .sort((a, b) => a.name.localeCompare(b.name))
      )
      setEditingLabel(null)
    } catch (err) {
      setEditError(getBackendErrorMessage(err, 'Failed to update label.'))
    } finally {
      setSaving(false)
    }
  }

  async function handleConfirmDelete () {
    setDeleting(true)
    setDeleteError('')
    try {
      await deleteQuestionLabel(confirmDelete.label_id)
      setLabels((current) => current.filter((label) => label.label_id !== confirmDelete.label_id))
      setConfirmDelete(null)
    } catch (err) {
      setDeleteError(getBackendErrorMessage(err, 'Failed to delete label.'))
    } finally {
      setDeleting(false)
    }
  }

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <div>
          <nav className={styles.breadcrumb} aria-label="Breadcrumb">
            <NavLink to="/courses" className={styles.breadcrumbLink}>Courses</NavLink>
            <span className={styles.breadcrumbSeparator}>{'>'}</span>
            <NavLink to={`/courses/${courseId}/banks`} className={styles.breadcrumbLink}>Question Banks</NavLink>
            <span className={styles.breadcrumbSeparator}>{'>'}</span>
            <span className={styles.breadcrumbCurrent}>Manage Labels</span>
          </nav>
          <h1>Manage Labels</h1>
          <p className={styles.description}>
            Reusable labels replace free-text topics: create, rename, recolor, or retire them here.
          </p>
        </div>
        <button type="button" className={styles.primary} onClick={openCreateModal}>
          + New Label
        </button>
      </div>

      {error && <p className={styles.error} role="alert">{error}</p>}

      {loading && <p className={styles.message}>Loading labels...</p>}

      {!loading && labels.length === 0 && !error && (
        <div className={styles.empty}>
          <p>No labels yet. Create one to start organizing questions.</p>
        </div>
      )}

      {!loading && labels.length > 0 && (
        <ul className={styles.list}>
          {labels.map((label) => (
            <li key={label.label_id} className={styles.row}>
              <div className={styles.rowMain}>
                {label.color && (
                  <span className={styles.colorDot} style={{ background: label.color }} aria-hidden="true" />
                )}
                <span className={styles.labelName}>{label.name}</span>
                <span className={styles.usageCount}>
                  {label.usage_count} question{label.usage_count === 1 ? '' : 's'}
                </span>
              </div>
              {label.description && <p className={styles.labelDescription}>{label.description}</p>}
              <div className={styles.rowActions}>
                <button type="button" className={styles.secondary} onClick={() => openEditModal(label)}>
                  Rename / Recolor
                </button>
                <button
                  type="button"
                  className={styles.danger}
                  onClick={() => { setConfirmDelete(label); setDeleteError('') }}
                >
                  Delete
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <Modal open={createOpen} onClose={() => !creating && setCreateOpen(false)} title="Create Label">
        <form onSubmit={handleCreateSubmit} className={styles.form}>
          <label className={styles.formLabel}>
            Name:
            <input
              className={styles.formInput}
              value={createForm.name}
              onChange={(e) => setCreateForm((f) => ({ ...f, name: e.target.value }))}
              required
            />
          </label>
          <label className={styles.formLabel}>
            Description:
            <textarea
              className={styles.formTextarea}
              value={createForm.description}
              onChange={(e) => setCreateForm((f) => ({ ...f, description: e.target.value }))}
            />
          </label>
          <label className={styles.formLabel}>
            <span className={styles.formLabelRow}>
              Color:
              <span className={styles.formLabelHint}>Defaulted to an unused color</span>
            </span>
            <ColorSwatchPicker
              value={createForm.color}
              onChange={(color) => setCreateForm((f) => ({ ...f, color }))}
              usageCounts={colorUsageCounts}
            />
          </label>
          {createError && <p className={styles.error} role="alert">{createError}</p>}
          <div className={styles.formActions}>
            <button type="button" className={styles.secondary} onClick={() => setCreateOpen(false)} disabled={creating}>
              Cancel
            </button>
            <button type="submit" className={styles.primary} disabled={creating}>
              {creating ? 'Creating...' : 'Create'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal open={editingLabel !== null} onClose={() => !saving && setEditingLabel(null)} title="Edit Label">
        <form onSubmit={handleEditSubmit} className={styles.form}>
          <label className={styles.formLabel}>
            Name:
            <input
              className={styles.formInput}
              value={editForm.name}
              onChange={(e) => setEditForm((f) => ({ ...f, name: e.target.value }))}
              required
            />
          </label>
          <label className={styles.formLabel}>
            Description:
            <textarea
              className={styles.formTextarea}
              value={editForm.description}
              onChange={(e) => setEditForm((f) => ({ ...f, description: e.target.value }))}
            />
          </label>
          <label className={styles.formLabel}>
            Color:
            <ColorSwatchPicker
              value={editForm.color}
              onChange={(color) => setEditForm((f) => ({ ...f, color }))}
              usageCounts={colorUsageCounts}
            />
          </label>
          {editError && <p className={styles.error} role="alert">{editError}</p>}
          <div className={styles.formActions}>
            <button type="button" className={styles.secondary} onClick={() => setEditingLabel(null)} disabled={saving}>
              Cancel
            </button>
            <button type="submit" className={styles.primary} disabled={saving}>
              {saving ? 'Saving...' : 'Save'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal open={confirmDelete !== null} onClose={() => !deleting && setConfirmDelete(null)} title="Delete Label">
        {confirmDelete && (
          <div className={styles.form}>
            <p>
              {confirmDelete.usage_count > 0
                ? `This label is used by ${confirmDelete.usage_count} question${confirmDelete.usage_count === 1 ? '' : 's'}. Deleting it removes it from all of them.`
                : `Delete "${confirmDelete.name}"? This cannot be undone.`}
            </p>
            {deleteError && <p className={styles.error} role="alert">{deleteError}</p>}
            <div className={styles.formActions}>
              <button type="button" className={styles.secondary} onClick={() => setConfirmDelete(null)} disabled={deleting}>
                Cancel
              </button>
              <button type="button" className={styles.danger} onClick={handleConfirmDelete} disabled={deleting}>
                {deleting ? 'Deleting...' : 'Delete'}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}
