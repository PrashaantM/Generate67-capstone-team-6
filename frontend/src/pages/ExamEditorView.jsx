import React, { useState, useEffect } from 'react';
import { useParams } from 'react-router-dom';
import { fetchExamById, fetchQuestions } from '../api/client';

export default function ExamEditorView() {
  const { id } = useParams();
  const [examDetails, setExamDetails] = useState(null);
  const [availableQuestions, setAvailableQuestions] = useState([]);
  const [selectedQuestionIds, setSelectedQuestionIds] = useState([]);

  useEffect(() => {
    // 1. Fetch data
    const loadData = async () => {
      try {
        const examRes = await fetchExamById(id);
        setExamDetails(examRes.data);
        // Assuming bankId is part of the exam details, or fetched separately
        const questionsRes = await fetchQuestions(examRes.data.bank_id || 1);
        setAvailableQuestions(questionsRes.data);
      } catch (err) {
        console.error("Failed to load editor data", err);
      }
    };
    loadData();
  }, [id]);

  const toggleQuestion = (questionId) => {
    setSelectedQuestionIds(prev =>
      prev.includes(questionId)
        ? prev.filter(qId => qId !== questionId)
        : [...prev, questionId]
    );
  };

  if (!examDetails) return <div className="p-6">Loading exam editor...</div>;

  return (
    <div className="p-6 max-w-6xl mx-auto">
      <h2 className="text-2xl font-bold mb-6">Editing: {examDetails.exam_title}</h2>

      <div className="grid grid-cols-2 gap-8">
        {/* Column 1: Available Questions */}
        <div className="border p-4 rounded shadow-sm">
          <h3 className="font-semibold mb-3">Question Bank</h3>
          <ul className="space-y-2">
            {availableQuestions.map(q => (
              <li key={q.id} className="p-2 border rounded flex justify-between">
                {q.text}
                <button
                  onClick={() => toggleQuestion(q.id)}
                  className="text-sm bg-blue-500 text-white px-2 py-1 rounded"
                >
                  {selectedQuestionIds.includes(q.id) ? 'Remove' : 'Add'}
                </button>
              </li>
            ))}
          </ul>
        </div>

        {/* Column 2: Selected Questions */}
        <div className="border p-4 rounded shadow-sm bg-gray-50">
          <h3 className="font-semibold mb-3">Selected for Exam</h3>
          <ul className="space-y-2">
            {availableQuestions
              .filter(q => selectedQuestionIds.includes(q.id))
              .map(q => <li key={q.id} className="p-2 border bg-white rounded">{q.text}</li>)}
          </ul>
        </div>
      </div>

      <button className="mt-6 bg-green-600 text-white py-2 px-6 rounded font-bold">
        Save Exam Configuration
      </button>
    </div>
  );
}
