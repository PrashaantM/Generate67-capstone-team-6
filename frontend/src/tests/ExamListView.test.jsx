import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom'; // Keep this for .toBeInTheDocument()
import { BrowserRouter } from 'react-router-dom';
import { vi } from 'vitest';
import ExamListView from '../pages/ExamListView';
import * as clientAPI from '../api/client';

// 1. Mock the specific functions from your API client
vi.mock('../api/client', () => ({
  fetchExams: vi.fn(),
  updateExam: vi.fn(),
  duplicateExam: vi.fn()
}));

// Wrap the component in a Router because it uses the `useNavigate` hook
const renderWithRouter = (ui) => {
  return render(<BrowserRouter>{ui}</BrowserRouter>);
};

describe('ExamListView Component', () => {

  beforeEach(() => {
    // Clear any previous mock tracking before each test
    vi.clearAllMocks();
  });

  test('displays loading indicator initially', () => {
    // We don't resolve the promise immediately so we can see the loading state
    clientAPI.fetchExams.mockImplementation(() => new Promise(() => {}));

    renderWithRouter(<ExamListView />);

    expect(screen.getByText(/Loading exams.../i)).toBeInTheDocument();
  });

  test('renders exam data successfully', async () => {
    const mockData = {
      data: [
        {
          exam_id: 101,
          exam_title: "Math Final",
          subject: "MATH 101",
          exam_date: "2026-12-15",
          duration: 180,
          total_marks: 100,
          status: "finalized"
        }
      ]
    };

    clientAPI.fetchExams.mockResolvedValue(mockData);

    renderWithRouter(<ExamListView />);

    // Wait for the API call to resolve and the table to render
    await waitFor(() => {
      expect(screen.getByText('Math Final')).toBeInTheDocument();
    });

    expect(screen.getByText('#101')).toBeInTheDocument();
    expect(screen.getByText('MATH 101')).toBeInTheDocument();
    expect(screen.getByText('Finalized')).toBeInTheDocument();
  });

  test('displays empty state when no exams are returned', async () => {
    clientAPI.fetchExams.mockResolvedValue({ data: [] });

    renderWithRouter(<ExamListView />);

    await waitFor(() => {
      expect(screen.getByText(/No exams found/i)).toBeInTheDocument();
    });
  });

  test('displays an error message if the API call fails', async () => {
    clientAPI.fetchExams.mockRejectedValue(new Error('Network Error'));

    renderWithRouter(<ExamListView />);

    await waitFor(() => {
      expect(screen.getByText(/Failed to load exams/i)).toBeInTheDocument();
    });
  });
});
