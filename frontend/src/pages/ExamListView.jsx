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

     // Only inject mock data if we are NOT in a test environment
    // and if the database is actually empty
    const isTest = process.env.NODE_ENV === 'test';

    if (response.data.length === 0 && !isTest) {
      setExams([
        { exam_id: 101, exam_title: "Mock Midterm", subject: "COSC 499", exam_date: "2026-06-30", duration: 120, total_marks: 100, status: "draft" },
        { exam_id: 102, exam_title: "Mock Final", subject: "COSC 499", exam_date: "2026-08-14", duration: 180, total_marks: 150, status: "finalized" }
      ]);
    } else {
      setExams(response.data);
    }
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

  if (loading) {
    return (
      <div className="flex justify-center items-center h-64">
        <p className="text-gray-500 text-lg animate-pulse">Loading exams...</p>
      </div>
    );
  }

  return (
    <div className="p-6 max-w-7xl mx-auto">
      {/* Header Area */}
      <header className="flex justify-between items-center mb-6">
        <h2 className="text-2xl font-bold text-gray-800">Manage Exams</h2>
        <button
          onClick={() => navigate('/exams/new')}
          className="bg-blue-600 hover:bg-blue-700 text-white font-medium py-2 px-4 rounded shadow transition-colors duration-200"
        >
          + Create New Exam
        </button>
      </header>

      {/* Error State */}
      {error && (
        <div role="alert" className="bg-red-50 border-l-4 border-red-500 text-red-700 p-4 mb-6 rounded shadow-sm">
          <p>{error}</p>
        </div>
      )}

      {/* Empty State vs Table */}
      {exams.length === 0 && !error ? (
        <div className="bg-gray-50 border-2 border-dashed border-gray-300 rounded-lg p-12 text-center">
          <p className="text-gray-500 text-lg">No exams found. Create one to get started!</p>
        </div>
      ) : (
        <div className="bg-white rounded-lg shadow overflow-hidden border border-gray-200">
          <table className="min-w-full divide-y divide-gray-200 text-left">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-6 py-3 text-xs font-medium text-gray-500 uppercase tracking-wider">Exam ID</th>
                <th className="px-6 py-3 text-xs font-medium text-gray-500 uppercase tracking-wider">Title</th>
                <th className="px-6 py-3 text-xs font-medium text-gray-500 uppercase tracking-wider">Subject</th>
                <th className="px-6 py-3 text-xs font-medium text-gray-500 uppercase tracking-wider">Date</th>
                <th className="px-6 py-3 text-xs font-medium text-gray-500 uppercase tracking-wider">Duration</th>
                <th className="px-6 py-3 text-xs font-medium text-gray-500 uppercase tracking-wider">Marks</th>
                <th className="px-6 py-3 text-xs font-medium text-gray-500 uppercase tracking-wider">Status</th>
                <th className="px-6 py-3 text-xs font-medium text-gray-500 uppercase tracking-wider text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-200">
              {exams.map((exam) => (
                <tr key={exam.exam_id} className="hover:bg-gray-50 transition-colors duration-150">
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">#{exam.exam_id}</td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900">{exam.exam_title}</td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">{exam.subject}</td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                    {new Date(exam.exam_date).toLocaleDateString()}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">{exam.duration} mins</td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">{exam.total_marks}</td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    {getStatusBadge(exam.status)}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm flex gap-2 justify-center">
                    <button
                      onClick={() => handleEdit(exam.exam_id)}
                      className="bg-white hover:bg-gray-100 text-gray-700 border border-gray-300 py-1 px-3 rounded shadow-sm transition-colors"
                    >
                      Edit
                    </button>
                    <button
                      onClick={() => handleDuplicate(exam.exam_id)}
                      className="bg-white hover:bg-gray-100 text-gray-700 border border-gray-300 py-1 px-3 rounded shadow-sm transition-colors"
                    >
                      Duplicate
                    </button>
                    <button
                      onClick={() => handleArchive(exam.exam_id)}
                      disabled={exam.status === 'archived'}
                      className="bg-red-50 hover:bg-red-100 text-red-600 border border-red-200 py-1 px-3 rounded shadow-sm transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      Archive
                    </button>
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
