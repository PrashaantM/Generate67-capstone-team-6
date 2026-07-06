import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { fetchExams, updateExam, duplicateExam } from '../api/client';

export default function ExamListView() {
  const [exams, setExams] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const navigate = useNavigate();

  useEffect(() => {
   loadExams();
  }, []);

  const loadExams = async () => {
    try {
      setLoading(true);
      const response = await fetchExams();

      // Directly set the data returned from the API
      setExams(response.data);
      setError(null);
    } catch (err) {
      setError('Failed to load exams. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  // --- Actions ---

  const handleEdit = (examId) => {
    navigate(`/exams/${examId}/edit`);
  };

  const handleViewVariants = (examId) => {
    navigate(`/exams/${examId}`);
  };

  const handleDuplicate = async (examId) => {
    try {
      const response = await duplicateExam(examId);
      const newExam = response.data;
      navigate(`/exams/${newExam.exam_id}/edit`);
    } catch (err) {
      alert('Failed to duplicate exam.');
    }
  };

  const handleArchive = async (examId) => {
    if (!window.confirm('Are you sure you want to archive this exam?')) return;

    try {
      await updateExam(examId, { status: 'archived' });
      alert('Exam archived successfully.');
      loadExams();
    } catch (err) {
      alert('Failed to archive exam.');
    }
  };

  // --- Tailwind Status Badges ---
  const getStatusBadge = (status) => {
    switch (status) {
      case 'finalized':
        return (
          <span className="bg-green-100 text-green-800 text-xs font-semibold px-2.5 py-0.5 rounded-full border border-green-200">
            Finalized
          </span>
        );
      case 'archived':
        return (
          <span className="bg-red-100 text-red-800 text-xs font-semibold px-2.5 py-0.5 rounded-full border border-red-200">
            Archived
          </span>
        );
      default:
        return (
          <span className="bg-gray-100 text-gray-800 text-xs font-semibold px-2.5 py-0.5 rounded-full border border-gray-200">
            Draft
          </span>
        );
    }
  };

  // --- Render ---
  if (loading) return <div className="p-6 text-center animate-pulse">Loading exams...</div>;

  return (
    <div className="p-6 max-w-7xl mx-auto">
      <header className="flex justify-between items-center mb-6">
        <h2 className="text-2xl font-bold text-gray-800">Manage Exams</h2>
        <button onClick={() => navigate('/exams/new')} className="bg-blue-600 text-white py-2 px-4 rounded shadow">
          + Create New Exam
        </button>
      </header>

      {error && <div className="bg-red-50 p-4 mb-6 rounded text-red-700">{error}</div>}

      {exams.length === 0 ? (
        <div className="text-center p-12 border-2 border-dashed rounded-lg text-gray-500">
          No exams found. Create one to get started!
        </div>
      ) : (
        <div data-testid="exam-table" className="bg-white rounded-lg shadow overflow-hidden border">
          <table className="min-w-full divide-y divide-gray-200">
            <thead>
              <tr>
                <th>Title</th>
                <th>Date</th>
                <th>Total Marks</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>

            <tbody>
              {exams.map((exam) => (
                <tr key={exam.exam_id}>
                  <td>{exam.exam_title}</td>

                  <td>{exam.exam_date ?? 'N/A'}</td>

                  <td>{exam.total_marks ?? 'N/A'}</td>

                  <td>{getStatusBadge(exam.status)}</td>

                  <td>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        aria-label={`Edit ${exam.exam_title}`}
                        onClick={() => handleEdit(exam.exam_id)}
                        className="text-blue-600 hover:underline text-sm"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        aria-label={`Duplicate ${exam.exam_title}`}
                        onClick={() => handleDuplicate(exam.exam_id)}
                        className="text-gray-700 hover:underline text-sm"
                      >
                        Duplicate
                      </button>
                      {exam.status === 'finalized' && (
                        <button
                          type="button"
                          aria-label={`View variants for ${exam.exam_title}`}
                          onClick={() => handleViewVariants(exam.exam_id)}
                          className="text-green-700 hover:underline text-sm"
                        >
                          Variants
                        </button>
                      )}
                      {exam.status !== 'archived' && (
                        <button
                          type="button"
                          aria-label={`Archive ${exam.exam_title}`}
                          onClick={() => handleArchive(exam.exam_id)}
                          className="text-red-600 hover:underline text-sm"
                        >
                          Archive
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

        </div>
      )}
    </div>
  );
}
