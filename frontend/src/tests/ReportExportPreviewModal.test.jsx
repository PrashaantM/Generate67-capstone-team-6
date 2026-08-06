import React from "react";
import "@testing-library/jest-dom/vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import ReportExportPreviewModal from "../components/reports/ReportExportPreviewModal";

describe("ReportExportPreviewModal", () => {
  const objectUrl = "about:blank";
  const createObjectURL = vi.fn(() => objectUrl);
  const revokeObjectURL = vi.fn();
  const originalCreateObjectURL = Object.getOwnPropertyDescriptor(
    URL,
    "createObjectURL"
  );
  const originalRevokeObjectURL = Object.getOwnPropertyDescriptor(
    URL,
    "revokeObjectURL"
  );

  beforeEach(() => {
    createObjectURL.mockClear();
    revokeObjectURL.mockClear();
    Object.defineProperty(URL, "createObjectURL", {
      configurable: true,
      writable: true,
      value: createObjectURL,
    });
    Object.defineProperty(URL, "revokeObjectURL", {
      configurable: true,
      writable: true,
      value: revokeObjectURL,
    });
  });

  afterEach(() => {
    if (originalCreateObjectURL) {
      Object.defineProperty(URL, "createObjectURL", originalCreateObjectURL);
    } else {
      delete URL.createObjectURL;
    }
    if (originalRevokeObjectURL) {
      Object.defineProperty(URL, "revokeObjectURL", originalRevokeObjectURL);
    } else {
      delete URL.revokeObjectURL;
    }
    vi.restoreAllMocks();
  });

  it("previews, downloads, and prints a complete CSV export", async () => {
    const user = userEvent.setup();
    const anchorClick = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => {});
    const printWindow = {
      opener: {},
      document: { write: vi.fn(), close: vi.fn() },
      focus: vi.fn(),
      print: vi.fn(),
    };
    vi.spyOn(window, "open").mockReturnValue(printWindow);

    render(
      <ReportExportPreviewModal
        preview={{
          blob: { text: vi.fn().mockResolvedValue(
            "student,score\nFatima Ali,8\nLeo Brown,7\n"
          ) },
          filename: "student-reports.csv",
          format: "csv",
          details: [{ label: "Students", value: 2 }],
        }}
        onClose={vi.fn()}
      />
    );

    expect(await screen.findByRole("cell", { name: "Fatima Ali" }))
      .toBeInTheDocument();
    expect(screen.getByText("2 rows detected")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Download" }));
    expect(anchorClick).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: "Print" }));
    expect(printWindow.document.write)
      .toHaveBeenCalledWith(expect.stringContaining("Leo Brown"));
    expect(printWindow.print).toHaveBeenCalledTimes(1);
  });

  it("prints a PDF through its embedded viewer and revokes its URL", async () => {
    const user = userEvent.setup();
    const { unmount } = render(
      <ReportExportPreviewModal
        preview={{ blob: {}, filename: "student-report.pdf", format: "pdf" }}
        onClose={vi.fn()}
      />
    );
    const frame = await screen.findByTitle(
      "student-report.pdf preview"
    );
    await waitFor(() => expect(frame.contentWindow).not.toBeNull());

    const frameFocus = vi.fn();
    const framePrint = vi.fn();
    Object.defineProperty(frame.contentWindow, "focus", {
      configurable: true,
      value: frameFocus,
    });
    Object.defineProperty(frame.contentWindow, "print", {
      configurable: true,
      value: framePrint,
    });

    await user.click(screen.getByRole("button", { name: "Print" }));
    expect(frameFocus).toHaveBeenCalledTimes(1);
    expect(framePrint).toHaveBeenCalledTimes(1);

    unmount();
    await waitFor(() =>
      expect(revokeObjectURL).toHaveBeenCalledWith(objectUrl)
    );
  });
});
