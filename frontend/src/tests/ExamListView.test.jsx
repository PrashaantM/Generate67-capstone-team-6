import { vi, describe, it, expect, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import ExamListView from '../pages/ExamListView';
import * as api from '../api/client';

vi.mock('../api/client', () => ({
  fetchExams: vi.fn(),
  updateExam: vi.fn(),
  duplicateExam: vi.fn(),
}));

const renderWithRouter = (ui) => {
  return render(<MemoryRouter>{ui}</MemoryRouter>);
};

describe('ExamListView Component', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders exam data successfully', async () => {
    const mockData = {
      data: [{
        exam_id: 101,
        exam_title: "Math Final",
        exam_date: "2026-12-15",
        total_marks: 100,
        status: "draft"
      }]
    };
    api.fetchExams.mockResolvedValue(mockData);

    renderWithRouter(<ExamListView />);

    // 1. Wait for the exam title to appear in the document
    const examTitle = await screen.findByRole('cell', { name: "Math Final" });
    expect(api.fetchExams).toHaveBeenCalledTimes(1);
    expect(screen.getByText('2026-12-15')).toBeInTheDocument();
    expect(screen.getByText('100')).toBeInTheDocument();
    expect(screen.getByText('Draft')).toBeInTheDocument();



    // 2. Now verify the table is in the document
    const table = screen.getByTestId('exam-table');
    expect(table).toBeInTheDocument();
  });

  it('renders exam data successfully with N/A fallbacks', async () => {
    api.fetchExams.mockResolvedValue({
      data: [{
        exam_id: 102,
        exam_title: "Physics",
        exam_date: null,
        total_marks: null,
        status: "draft"
      }]
    });
    

    renderWithRouter(<ExamListView />);

    // Wait for the title
    await screen.findByText('Physics');

    // Verify title is present
    expect(screen.getAllByText('N/A')).toHaveLength(2); // One for date, one for total marks
  });

  it('displays an error message if the API call fails', async () => {
    api.fetchExams.mockRejectedValue(new Error('Network Error'));

    renderWithRouter(<ExamListView />);

    // Wait for the error div to appear
    const errorMsg = await screen.findByText('Failed to load exams. Please try again.');
    expect(errorMsg).toBeInTheDocument();
  });


  //empty test to ensure the test suite runs without errors
  it('renders empty state when API returns no exams', async () => {
    api.fetchExams.mockResolvedValue({ data: [] });

    renderWithRouter(<ExamListView />);

    expect(
      await screen.findByText(/No exams found/i)
    ).toBeInTheDocument();

    expect(screen.queryByTestId('exam-table')).not.toBeInTheDocument();
  });

it('renders multiple exams correctly', async () => {
    api.fetchExams.mockResolvedValue({
      data: [
        {
          exam_id: 1,
          exam_title: "Chemistry Midterm",
          exam_date: "2026-11-20",
          total_marks: 80,
          status: "published"
        },
        {
          exam_id: 104,
          exam_title: "Biology Final",
          exam_date: "2026-12-10",
          total_marks: 90,
          status: "finalized"
        }
      ]
    });

    renderWithRouter(<ExamListView />);

    // Verify both exam titles are present
    expect(await screen.findByText("Chemistry Midterm")).toBeInTheDocument();
    expect(await screen.findByText("Biology Final")).toBeInTheDocument();
    expect(api.fetchExams).toHaveBeenCalledTimes(1);
  });

  //renders total marks as 0 instead of N/A
  it('renders total marks as 0 instead of N/A', async () => {
    api.fetchExams.mockResolvedValue({
      data: [{
        exam_id: 105,
        exam_title: "History Quiz",
        exam_date: "2026-10-05",
        total_marks: 0,
        status: "draft"
      }]
    });

    renderWithRouter(<ExamListView />);
    await screen.findByText('History Quiz');
    expect(screen.getByText('0')).toBeInTheDocument();
    expect(screen.queryByText('N/A')).not.toBeInTheDocument();  
  });


});
