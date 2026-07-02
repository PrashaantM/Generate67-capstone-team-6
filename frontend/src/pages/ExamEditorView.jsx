import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { fetchExamById } from '../api/client';

export default function ExamEditorView() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [examDetails, setExamDetails] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    // ONLY fetch exam metadata. Question fetching is reserved for Feature 11.
    fetchExamById(id)
      .then(res => setExamDetails(res.data))
      .catch(err => setError("Failed to load exam details."));
  }, [id]);

  if (error) return <div className="p-6 text-red-600">{error}</div>;
  if (!examDetails) return <div className="p-6">Loading exam details...</div>;

  return (
    <div className="p-6 max-w-4xl mx-auto">
      <header className="mb-6 flex justify-between items-center">
        <div>
          <h2 className="text-2xl font-bold text-gray-800">
            Exam Settings: {examDetails.exam_title}
          </h2>
          <p className="text-gray-500">Status: {examDetails.status}</p>
        </div>
        <button
          onClick={() => navigate('/exams')}
          className="text-blue-600 hover:underline"
        >
          &larr; Back to Exams
        </button>
      </header>

      <div className="bg-yellow-50 border-l-4 border-yellow-400 p-4 mb-6">
        <p className="text-yellow-700">
          <strong>Note:</strong> The Interactive Question Builder is currently under development (Feature 11).
          Question selection and bank routing will be integrated here in a future PR.
        </p>
      </div>

      <div className="bg-white shadow rounded-lg p-6 border border-gray-200">
        <h3 className="text-lg font-semibold mb-4">Exam Metadata</h3>
        {/* Future PRs can add the form to update Title, Date, Duration here */}
        <p className="text-gray-600 mb-2"><strong>Subject:</strong> {examDetails.subject}</p>
        <p className="text-gray-600 mb-2"><strong>Date:</strong> {new Date(examDetails.exam_date).toLocaleDateString()}</p>
        <p className="text-gray-600"><strong>Duration:</strong> {examDetails.duration} mins</p>
      </div>
    </div>
  );
}
