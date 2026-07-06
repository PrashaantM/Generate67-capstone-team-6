
import { describe, expect, it, vi } from "vitest";
import api from "../api/client";
import { getExamSimilarity } from "../api/analysis";

vi.mock("../api/client", () => ({
  default: {
    get: vi.fn(),
  },
}));

describe("analysis api", () => {
  it("fetches exam similarity results for an exam", async () => {
    const mockResponse = {
      exam_id: 1,
      variant_count: 2,
      question_count: 1,
      overall_similarity_score: 1,
      questions: [],
    };

    api.get.mockResolvedValueOnce({ data: mockResponse });

    const result = await getExamSimilarity(1);

    expect(api.get).toHaveBeenCalledWith("/analysis/exams/1/similarity");
    expect(result).toEqual(mockResponse);
  });
});
