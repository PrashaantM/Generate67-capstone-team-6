import React from 'react'
import ReactDOM from 'react-dom/client'
import './index.css'
import ExamParametersPanel from './components/exams/ExamParametersPanel'

function Harness () {
  return (
    <div style={{ maxWidth: 1100, margin: '40px auto', padding: '0 20px' }}>
      <ExamParametersPanel examId="1" examStatus="draft" attachedQuestions={[]} />
    </div>
  )
}

ReactDOM.createRoot(document.getElementById('root')).render(<Harness />)
