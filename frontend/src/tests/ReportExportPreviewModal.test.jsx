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

    const csvBlob = new Blob(
      ["student,score\nFatima Ali,8\nLeo Brown,7\n"],
      { type: "text/csv" }
    );

    render(
      <ReportExportPreviewModal
        preview={{
          blob: csvBlob,
          filename: "student-reports.csv",
          format: "csv",
          details: [{ label: "Students", value: 2 }],
        }}
        onClose={vi.fn()}
      />
    );

    expect(await screen.findByRole("cell", { name: "Fatima Ali" }))
      .toBeInTheDocument();
    expect(createObjectURL).toHaveBeenCalledWith(csvBlob);
    expect(screen.getByText("2 rows detected")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Download" }));
    expect(anchorClick).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: "Print" }));
    expect(printWindow.document.write)
      .toHaveBeenCalledWith(expect.stringContaining("Leo Brown"));
    expect(printWindow.print).toHaveBeenCalledTimes(1);
  });

  it("shows a clear error when the CSV print popup is blocked", async () => {
    const user = userEvent.setup();
    vi.spyOn(window, "open").mockReturnValue(null);
    const csvBlob = new Blob(
      ["student,score\nFatima Ali,8\n"],
      { type: "text/csv" }
    );

    render(
      <ReportExportPreviewModal
        preview={{
          blob: csvBlob,
          filename: "student-reports.csv",
          format: "csv",
        }}
        onClose={vi.fn()}
      />
    );

    await screen.findByRole("cell", { name: "Fatima Ali" });
    await user.click(screen.getByRole("button", { name: "Print" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Allow pop-ups to print this CSV export."
    );
  });

  it("prints a PDF through its embedded viewer and revokes its URL", async () => {
    const user = userEvent.setup();
    const { unmount } = render(
      <ReportExportPreviewModal
        preview={{ blob: new Blob(["%PDF-1.4"], { type: "application/pdf" }), filename: "student-report.pdf", format: "pdf" }}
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
  it("falls back to a new window when the embedded PDF viewer cannot print", async () => {
    const user = userEvent.setup();
    const pdfBlob = new Blob(["%PDF-1.4"], { type: "application/pdf" });
    const printWindow = {
      opener: {},
      addEventListener: vi.fn(),
      focus: vi.fn(),
      print: vi.fn(),
    };
    const openSpy = vi.spyOn(window, "open").mockReturnValue(printWindow);

    render(
      <ReportExportPreviewModal
        preview={{ blob: pdfBlob, filename: "student-report.pdf", format: "pdf" }}
        onClose={vi.fn()}
      />
    );

    const frame = await screen.findByTitle("student-report.pdf preview");
    await waitFor(() => expect(frame.contentWindow).not.toBeNull());
    Object.defineProperty(frame.contentWindow, "print", {
      configurable: true,
      value: undefined,
    });

    await user.click(screen.getByRole("button", { name: "Print" }));

    expect(openSpy).toHaveBeenCalledWith(objectUrl, "_blank");
    expect(printWindow.opener).toBeNull();
    expect(printWindow.addEventListener).toHaveBeenCalledWith(
      "load",
      expect.any(Function),
      { once: true }
    );
    const onLoad = printWindow.addEventListener.mock.calls[0][1];
    onLoad();
    expect(printWindow.focus).toHaveBeenCalledTimes(1);
    expect(printWindow.print).toHaveBeenCalledTimes(1);
  });

  it("shows a clear error when the PDF fallback popup is blocked", async () => {
    const user = userEvent.setup();
    const pdfBlob = new Blob(["%PDF-1.4"], { type: "application/pdf" });
    vi.spyOn(window, "open").mockReturnValue(null);

    render(
      <ReportExportPreviewModal
        preview={{ blob: pdfBlob, filename: "student-report.pdf", format: "pdf" }}
        onClose={vi.fn()}
      />
    );

    const frame = await screen.findByTitle("student-report.pdf preview");
    await waitFor(() => expect(frame.contentWindow).not.toBeNull());
    Object.defineProperty(frame.contentWindow, "print", {
      configurable: true,
      value: undefined,
    });

    await user.click(screen.getByRole("button", { name: "Print" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Allow pop-ups to print this PDF export."
    );
  });

});
