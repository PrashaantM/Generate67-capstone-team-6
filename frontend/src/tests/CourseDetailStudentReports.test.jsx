import React from "react";
import "@testing-library/jest-dom/vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  MemoryRouter,
  Route,
  Routes,
  useLocation,
} from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import CourseDetail from "../pages/CourseDetail";
import { fetchCourse, fetchCourseOfferings } from "../api/courses";
import { fetchRoster } from "../api/roster";
import { fetchOfferingBanks } from "../api/question_bank";
import { fetchExams } from "../api/client";
import { getOfferingReportAvailability } from "../api/reports";


vi.mock("../api/courses", () => ({
  fetchCourse: vi.fn(),
  fetchCourseOfferings: vi.fn(),
  createCourseOffering: vi.fn(),
  updateCourseOffering: vi.fn(),
  archiveCourseOffering: vi.fn(),
  unarchiveCourseOffering: vi.fn(),
}));

vi.mock("../api/roster", () => ({
  fetchRoster: vi.fn(),
  removeRosterStudent: vi.fn(),
  updateRosterStudent: vi.fn(),
}));

vi.mock("../api/question_bank", () => ({
  fetchOfferingBanks: vi.fn(),
  updateBankStatus: vi.fn(),
}));

vi.mock("../api/client", () => ({
  fetchExams: vi.fn(),
  createBlankExam: vi.fn(),
  getBackendErrorMessage: vi.fn((_error, fallback) => fallback),
}));

vi.mock("../api/reports", () => ({
  getOfferingReportAvailability: vi.fn(),
}));


const COURSE = {
  course_id: 1,
  course_code: "COSC 499",
  course_name: "Capstone Project",
  status: "active",
};

const OFFERING = {
  offering_id: 10,
  course_id: 1,
  term: "Summer",
  year: 2026,
  section: "001",
  start_date: null,
  end_date: null,
  status: "active",
};

const STUDENT = {
  offering_roster_id: 1,
  student_id: 55,
  first_name: "Fatima",
  last_name: "Ali",
  student_number: "10010020",
  email: "fatima@example.edu",
  enrolled_at: "2026-07-01T00:00:00Z",
};


function LocationProbe() {
  const location = useLocation();
  return <div data-testid="location-probe">{location.pathname}{location.search}</div>;
}


function renderCourse() {
  return render(
    <MemoryRouter initialEntries={["/courses/1?offering=10"]}>
      <Routes>
        <Route path="/courses/:courseId" element={<CourseDetail />} />
        <Route
          path="/offerings/:offeringId/reports"
          element={<LocationProbe />}
        />
        <Route
          path="/offerings/:offeringId/reports/students/:studentId"
          element={<LocationProbe />}
        />
      </Routes>
    </MemoryRouter>
  );
}


beforeEach(() => {
  vi.clearAllMocks();
  fetchCourse.mockResolvedValue({ data: COURSE });
  fetchCourseOfferings.mockResolvedValue({ data: [OFFERING] });
  fetchRoster.mockResolvedValue([STUDENT]);
  fetchOfferingBanks.mockResolvedValue([]);
  fetchExams.mockResolvedValue({
    data: [
      {
        exam_id: 99,
        offering_id: 10,
        exam_title: "Final Exam",
        status: "finalized",
      },
    ],
  });
  getOfferingReportAvailability.mockResolvedValue({
    offering_id: 10,
    course_id: 1,
    course_code: "COSC 499",
    course_name: "Capstone Project",
    term: "Summer",
    year: 2026,
    section: "001",
    exams: [
      {
        exam_id: 99,
        exam_title: "Final Exam",
        status: "finalized",
        result_count: 1,
      },
    ],
    student_results: [
      {
        student_id: 55,
        exam_ids: [99],
      },
    ],
  });
});


describe("CourseDetail student report entry points", () => {
  it("opens the offering-wide report page from the roster header icon", async () => {
    const user = userEvent.setup();
    renderCourse();

    await screen.findByText("Fatima Ali");
    await user.click(
      screen.getByRole("button", { name: "View student reports" })
    );

    await waitFor(() => {
      expect(screen.getByTestId("location-probe")).toHaveTextContent(
        "/offerings/10/reports?courseId=1"
      );
    });
  });

  it("opens one student's report from the action left of Remove", async () => {
    const user = userEvent.setup();
    renderCourse();

    await screen.findByText("Fatima Ali");
    await user.click(
      screen.getByRole("button", {
        name: "View report for Fatima Ali",
      })
    );

    await waitFor(() => {
      expect(screen.getByTestId("location-probe")).toHaveTextContent(
        "/offerings/10/reports/students/55?courseId=1"
      );
    });
  });

  it("shows reports for a finalized exam when processed results exist", async () => {
    renderCourse();

    await screen.findByText("Fatima Ali");
    expect(
      await screen.findByRole("button", { name: "View student reports" })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", {
        name: "View report for Fatima Ali",
      })
    ).toBeInTheDocument();
  });

  it("does not show reporting actions before any exam has processed results", async () => {
    getOfferingReportAvailability.mockResolvedValue({
      offering_id: 10,
      course_id: 1,
      course_code: "COSC 499",
      course_name: "Capstone Project",
      term: "Summer",
      year: 2026,
      section: "001",
      exams: [],
      student_results: [],
    });

    renderCourse();

    await screen.findByText("Fatima Ali");
    expect(
      screen.queryByRole("button", { name: "View student reports" })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", {
        name: "View report for Fatima Ali",
      })
    ).not.toBeInTheDocument();
  });
});
