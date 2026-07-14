import React from 'react'
import FormField from '../common/FormField'
import styles from './QuestionFilterSidebar.module.css'

export default function QuestionFilterSidebar ({ filters, onUpdateFilter, onReset, hasActiveFilters, facets }) {
  return (
    <div className={styles.sidebar}>
      <div className={styles.header}>
        <h3>Filters</h3>
        {hasActiveFilters && (
          <button type="button" className={styles.reset} onClick={onReset}>
            Reset
          </button>
        )}
      </div>

      <FormField label="Search">
        <input
          type="search"
          value={filters.search}
          onChange={event => onUpdateFilter('search', event.target.value)}
          placeholder="Search question text..."
        />
      </FormField>

      <FormField label="Difficulty">
        <select
          value={filters.difficulty}
          onChange={event => onUpdateFilter('difficulty', event.target.value)}
        >
          <option value="">All difficulties</option>
          {facets.difficulties.map(difficulty => (
            <option key={difficulty} value={difficulty}>{difficulty}</option>
          ))}
        </select>
      </FormField>

      <FormField label="Topic">
        <select
          value={filters.topic}
          onChange={event => onUpdateFilter('topic', event.target.value)}
        >
          <option value="">All topics</option>
          {facets.topics.map(topic => (
            <option key={topic} value={topic}>{topic}</option>
          ))}
        </select>
      </FormField>

      <FormField label="Learning outcome">
        <select
          value={filters.learningOutcome}
          onChange={event => onUpdateFilter('learningOutcome', event.target.value)}
        >
          <option value="">All learning outcomes</option>
          {facets.learningOutcomes.map(outcome => (
            <option key={outcome} value={outcome}>{outcome}</option>
          ))}
        </select>
      </FormField>
    </div>
  )
}
