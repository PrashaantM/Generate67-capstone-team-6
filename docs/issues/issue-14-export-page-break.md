# ISSUE 14: Page Break in Exam Export Between Questions and Answer Key

## Official Requirements Mapping

### User Requirements (UR)
- **UR2.11**: Must be able to export exam docx and PDFs (print-ready)
  - **🎯 PRIMARY REQUIREMENT**: Exports must be print-ready with proper formatting

### Functional Requirements (FR)
- **FR4.2**: The system will generate printable exam documents and corresponding answer keys from selected questions and question banks
  - **🎯 PRIMARY REQUIREMENT**: Documents must be properly formatted for printing
- **FR4.3**: Each exam version is exportable as a docx and PDF (with version codes)
  - *Implication*: Both formats must have consistent formatting

---

## Main Issue Description

**Title:** Add Page Break Between Questions and Answer Key in Exports (FR4.2, UR2.11)

**Description:**
Currently, exported exam documents (DOCX/PDF) may display the answer key section immediately following the last question on the same page. This creates practical problems:

1. **Distribution Issues**: Cannot easily distribute exam without answer key (need to manually remove pages)
2. **Printing Issues**: Cannot print student copy and answer key separately
3. **Professional Appearance**: Answer key appearing mid-page looks unprofessional
4. **Security Risk**: Accidental distribution of answer key with exam

FR4.2 requires "printable exam documents and corresponding answer keys" - the lack of page separation makes this requirement only partially compliant.

**Current Problems:**
1. Answer key may start on same page as last question
2. No option to export answer key as separate file
3. Difficult to print student copy without answer key
4. Not truly "print-ready" per UR2.11

**Use Case:**
Instructor wants to:
1. Print 100 student exam copies (questions only)
2. Print 1 instructor answer key copy
3. Print 1 copy of full exam (questions + answer key) for file

Currently requires manually editing PDF to remove answer key pages, which is error-prone.

**Goal:**
Ensure exported exams are truly print-ready (UR2.11) by adding automatic page break before answer key section (FR4.2) and providing export options for separate files.

**Acceptance Criteria:**
- [ ] **UR2.11 Compliance**: Exports are print-ready with proper page breaks
- [ ] **FR4.2 Compliance**: Answer key clearly separated from questions
- [ ] **FR4.3 Compliance**: Both DOCX and PDF formats have page breaks
- [ ] Page break automatically inserted before "Answer Key" section
- [ ] Answer key always starts on new page
- [ ] Page break works in DOCX export
- [ ] Page break works in PDF export
- [ ] Export option to include/exclude answer key
- [ ] Export option to generate separate answer key file
- [ ] Page formatting preserved (headers, footers, page numbers)
- [ ] Works with 1-question exams (answer key on page 2)
- [ ] Works with 100-question exams (answer key after all questions)
- [ ] Print preview shows page break correctly

**Technical Scope:**
- Modify DOCX export generation
- Modify PDF export generation
- Add export options API parameters
- Update export UI with options
- Test with various exam lengths

**Regulatory Compliance:**
- Supports secure exam administration (separate distribution)
- Professional exam documents per UR2.11
- Proper answer key handling per FR4.2

---

## Sub-Task 14.1: Update DOCX Export Generator

**Title:** Add Page Break Before Answer Key in DOCX Export (FR4.3)

**Official Requirements:**
- **FR4.3**: Each exam version is exportable as docx
- **FR4.2**: Generate printable exam documents and corresponding answer keys
- **UR2.11**: Export exam docx (print-ready)

**Description:**
Modify the DOCX generation code to insert a page break before the answer key section. Ensure page formatting (headers, footers, page numbers) continues correctly after the break.

**Implementation Tasks:**

1. **Locate current DOCX generation code**:
   - Find: `backend/app/services/exports.py` or similar
   - Identify where answer key section starts
   - Review current document structure

2. **Add page break using python-docx** (or equivalent library):
   ```python
   from docx.enum.text import WD_BREAK
   
   def generate_exam_docx(exam_data, variant_data, include_answer_key=True):
       doc = Document()
       
       # Add exam header
       add_exam_header(doc, exam_data, variant_data)
       
       # Add questions section
       add_questions_section(doc, variant_data.questions)
       
       # Add page break before answer key
       if include_answer_key:
           doc.add_page_break()  # or paragraph.add_run().add_break(WD_BREAK.PAGE)
           
           # Add answer key section
           add_answer_key_section(doc, variant_data.answer_key)
       
       return doc
   ```

3. **Add section break if headers/footers differ**:
   ```python
   # If answer key needs different headers
   from docx.enum.section import WD_SECTION
   
   section = doc.add_section(WD_SECTION.NEW_PAGE)
   section.header.paragraphs[0].text = "Answer Key"
   ```

4. **Verify page numbering**:
   - Ensure page numbers continue correctly after break
   - Test: Page 1-5 questions, Page 6+ answer key
   - Option to restart page numbering for answer key section

5. **Add visual separator** (optional enhancement):
   ```python
   # Add clear heading before page break
   doc.add_paragraph("End of Exam Questions", style='Heading1')
   doc.add_page_break()
   doc.add_paragraph("Answer Key", style='Heading1')
   ```

6. **Test with various exam lengths**:
   - 1 question (answer key on page 2)
   - 10 questions (answer key on page 3-4)
   - 50 questions (answer key on page 15+)
   - Questions with images (ensure break not mid-image)

7. **Handle edge case - empty answer key**:
   ```python
   if include_answer_key and variant_data.answer_key:
       doc.add_page_break()
       add_answer_key_section(doc, variant_data.answer_key)
   ```

**Acceptance Criteria:**
- [ ] **FR4.3 Compliance**: DOCX export has page break before answer key
- [ ] **UR2.11 Compliance**: DOCX is print-ready with proper formatting
- [ ] Page break inserted before "Answer Key" heading
- [ ] Page numbers continue correctly across break
- [ ] Works with 1-question exam
- [ ] Works with 100-question exam
- [ ] Works with exams containing images
- [ ] Section break used if headers/footers need to differ
- [ ] Answer key always starts on new page
- [ ] Manual testing shows proper page break in MS Word

**Files to Create/Modify:**
- `backend/app/services/exports.py` (or wherever DOCX generation is)
- `backend/app/services/docx_generator.py` (if separate)
- `backend/tests/test_exports.py` (add page break tests)

**Dependencies:**
- None

---

## Sub-Task 14.2: Update PDF Export Generator

**Title:** Add Page Break Before Answer Key in PDF Export (FR4.3)

**Official Requirements:**
- **FR4.3**: Each exam version is exportable as PDF
- **FR4.2**: Generate printable exam documents and corresponding answer keys
- **UR2.11**: Export exam PDFs (print-ready)

**Description:**
Modify the PDF generation code to insert a page break before the answer key section. PDF generation may use different approach than DOCX (HTML-to-PDF, direct PDF library, etc.).

**Implementation Tasks:**

1. **Determine PDF generation method**:
   - **Option A**: HTML-to-PDF (WeasyPrint, wkhtmltopdf, Playwright)
   - **Option B**: Direct PDF library (ReportLab, FPDF)
   - **Option C**: DOCX-to-PDF conversion (uses 14.1 implementation)

2. **If using HTML-to-PDF** (most likely):
   ```python
   # In HTML template
   def generate_exam_html(exam_data, variant_data, include_answer_key=True):
       html = f"""
       <!DOCTYPE html>
       <html>
       <head>
           <style>
               .page-break {{
                   page-break-before: always;
               }}
               @media print {{
                   .page-break {{
                       page-break-before: always;
                   }}
               }}
           </style>
       </head>
       <body>
           <!-- Exam header -->
           <div class="exam-header">...</div>
           
           <!-- Questions -->
           <div class="questions-section">
               {render_questions(variant_data.questions)}
           </div>
           
           <!-- Page break before answer key -->
           {f'<div class="page-break"></div>' if include_answer_key else ''}
           
           <!-- Answer key -->
           {f'<div class="answer-key-section"><h1>Answer Key</h1>{render_answer_key(variant_data.answer_key)}</div>' if include_answer_key else ''}
       </body>
       </html>
       """
       return html
   ```

3. **If using ReportLab** (direct PDF generation):
   ```python
   from reportlab.platypus import PageBreak, Paragraph
   
   def generate_exam_pdf(exam_data, variant_data, include_answer_key=True):
       story = []
       
       # Add exam header
       story.append(generate_header(exam_data, variant_data))
       
       # Add questions
       for question in variant_data.questions:
           story.append(generate_question(question))
       
       # Add page break
       if include_answer_key:
           story.append(PageBreak())
           story.append(Paragraph("<b>Answer Key</b>", heading_style))
           
           # Add answer key
           for answer in variant_data.answer_key:
               story.append(generate_answer(answer))
       
       doc.build(story)
   ```

4. **Test with various page sizes**:
   - Letter (8.5" x 11")
   - A4 (210mm x 297mm)
   - Legal (8.5" x 14")

5. **Verify page break in print preview**:
   - Open PDF in Adobe Reader
   - Check print preview
   - Verify answer key starts on new page

6. **Test page numbering**:
   - Ensure page numbers render correctly
   - Test: "Page X of Y" format
   - Verify answer key page numbers continue sequence

7. **Add visual separator** (optional):
   ```html
   <!-- Clear end of questions marker -->
   <div style="text-align: center; margin: 20px 0; font-weight: bold;">
       - End of Exam Questions -
   </div>
   <div class="page-break"></div>
   <h1>Answer Key</h1>
   ```

**Acceptance Criteria:**
- [ ] **FR4.3 Compliance**: PDF export has page break before answer key
- [ ] **UR2.11 Compliance**: PDF is print-ready with proper formatting
- [ ] Page break inserted before answer key section
- [ ] Works with Letter and A4 page sizes
- [ ] Page numbers continue correctly
- [ ] Works with 1-question exam
- [ ] Works with 100-question exam
- [ ] Print preview shows page break
- [ ] Answer key always starts on new page
- [ ] Works with images in questions

**Files to Create/Modify:**
- `backend/app/services/exports.py`
- `backend/app/services/pdf_generator.py` (if separate)
- `backend/app/templates/exam_export.html` (if HTML-to-PDF)
- `backend/tests/test_pdf_exports.py` (add page break tests)

**Dependencies:**
- None (can be done in parallel with 14.1)

---

## Sub-Task 14.3: Add Export Options

**Title:** Add UI Options for Answer Key Inclusion and Separation (FR4.2)

**Official Requirements:**
- **FR4.2**: Generate printable exam documents and corresponding answer keys
- **UR2.11**: Export exam docx and PDFs

**Description:**
Add UI controls allowing instructors to choose whether to include answer key and whether to export as combined or separate files. Enhances FR4.2 "documents and corresponding answer keys" by providing flexibility.

**Implementation Tasks:**

1. **Update export API endpoints**:
   ```python
   class ExportOptionsRequest(BaseModel):
       include_answer_key: bool = True
       separate_files: bool = False  # If True, generate 2 files
       format: Literal["pdf", "docx"] = "pdf"
   
   @router.post("/exports/{exam_id}/variants/{variant_id}/download")
   async def export_variant(
       exam_id: int,
       variant_id: int,
       options: ExportOptionsRequest,
       db=Depends(get_db),
       current_user: dict = Depends(require_instructor)
   ):
       if options.separate_files and options.include_answer_key:
           # Generate two files: exam and answer key
           exam_file = generate_export(
               variant_data, 
               format=options.format,
               include_answer_key=False
           )
           answer_key_file = generate_export(
               variant_data,
               format=options.format,
               only_answer_key=True
           )
           # Return as ZIP
           return zip_files([exam_file, answer_key_file])
       else:
           # Generate single file
           return generate_export(
               variant_data,
               format=options.format,
               include_answer_key=options.include_answer_key
           )
   ```

2. **Create export options modal** in UI:
   ```jsx
   function ExportOptionsModal({ variant, onExport, onClose }) {
       const [includeAnswerKey, setIncludeAnswerKey] = useState(true);
       const [separateFiles, setSeparateFiles] = useState(false);
       const [format, setFormat] = useState('pdf');
       
       return (
           <Modal>
               <h3>Export Options</h3>
               
               <RadioGroup label="Format">
                   <Radio value="pdf" checked={format === 'pdf'} 
                          onChange={() => setFormat('pdf')}>
                       PDF (Recommended)
                   </Radio>
                   <Radio value="docx" checked={format === 'docx'} 
                          onChange={() => setFormat('docx')}>
                       Microsoft Word (.docx)
                   </Radio>
               </RadioGroup>
               
               <Checkbox 
                   checked={includeAnswerKey}
                   onChange={e => setIncludeAnswerKey(e.target.checked)}
                   label="Include Answer Key"
               />
               
               {includeAnswerKey && (
                   <RadioGroup label="Answer Key Location">
                       <Radio value="combined" 
                              checked={!separateFiles}
                              onChange={() => setSeparateFiles(false)}>
                           Combined (Questions on pages 1-X, Answer Key on page X+1)
                       </Radio>
                       <Radio value="separate" 
                              checked={separateFiles}
                              onChange={() => setSeparateFiles(true)}>
                           Separate Files (2 files: Exam.pdf + AnswerKey.pdf)
                       </Radio>
                   </RadioGroup>
               )}
               
               <ButtonGroup>
                   <Button onClick={onClose}>Cancel</Button>
                   <Button primary onClick={() => onExport({ 
                       includeAnswerKey, 
                       separateFiles, 
                       format 
                   })}>
                       Export
                   </Button>
               </ButtonGroup>
           </Modal>
       );
   }
   ```

3. **Update export button behavior**:
   - Replace simple "Export PDF" button with "Export..." button
   - Opens modal with options
   - Shows format preview based on selections

4. **Generate separate files when requested**:
   ```python
   def generate_answer_key_only(variant_data, format='pdf'):
       """Generate standalone answer key document."""
       if format == 'pdf':
           return generate_answer_key_pdf(variant_data)
       else:
           return generate_answer_key_docx(variant_data)
   
   def generate_exam_only(variant_data, format='pdf'):
       """Generate exam without answer key."""
       return generate_export(variant_data, format, include_answer_key=False)
   ```

5. **Create ZIP file for separate exports**:
   ```python
   import zipfile
   from io import BytesIO
   
   def create_export_zip(exam_file, answer_key_file, variant_label):
       zip_buffer = BytesIO()
       with zipfile.ZipFile(zip_buffer, 'w', zipfile.ZIP_DEFLATED) as zip_file:
           zip_file.writestr(
               f"Exam_{variant_label}.{format}",
               exam_file.read()
           )
           zip_file.writestr(
               f"AnswerKey_{variant_label}.{format}",
               answer_key_file.read()
           )
       zip_buffer.seek(0)
       return zip_buffer
   ```

6. **Update filename conventions**:
   - Combined: `{exam_title}_Variant_{label}.pdf`
   - Exam only: `{exam_title}_Variant_{label}_Exam.pdf`
   - Answer key: `{exam_title}_Variant_{label}_AnswerKey.pdf`
   - ZIP: `{exam_title}_Variant_{label}_Export.zip`

7. **Add download tracking** (FR1.4):
   ```python
   await log_export_action(
       db,
       action="export.download",
       user_id=current_user["sub"],
       exam_id=exam_id,
       variant_id=variant_id,
       options={
           "format": options.format,
           "include_answer_key": options.include_answer_key,
           "separate_files": options.separate_files
       }
   )
   ```

**Acceptance Criteria:**
- [ ] **FR4.2 Enhancement**: Options for combined or separate answer keys
- [ ] **UR2.11 Enhancement**: Flexible export options for print-ready documents
- [ ] Export options modal implemented
- [ ] Checkbox: "Include Answer Key" functional
- [ ] Radio: "Combined" vs "Separate Files" functional
- [ ] Format selector: PDF vs DOCX functional
- [ ] Separate files option generates ZIP with 2 files
- [ ] Exam-only export has no answer key
- [ ] Answer-key-only export works
- [ ] Filenames follow convention
- [ ] Export actions logged for audit (FR1.4)

**Files to Create/Modify:**
- `frontend/src/components/exams/ExportOptionsModal.jsx` (new)
- `frontend/src/components/exams/ExamVariantPanel.jsx` (update export button)
- `backend/app/routers/exports.py` (update endpoints)
- `backend/app/schemas/exports.py` (add options schema)
- `backend/app/services/exports.py` (add ZIP generation)

**Dependencies:**
- Sub-tasks 14.1 and 14.2 must be completed first

---

## Sub-Task 14.4: Testing and Edge Cases

**Title:** Comprehensive Testing of Export Page Breaks and Options

**Official Requirements:**
- **UR2.11**: Export must be print-ready
- **FR4.2**: Generate printable documents
- **FR4.3**: Export as docx and PDF

**Description:**
Test all export scenarios to ensure page breaks work correctly in all cases and export options function properly. Verify compliance with UR2.11 "print-ready" requirement.

**Implementation Tasks:**

1. **Test single-question exams**:
   - Generate 1-question exam
   - Export PDF and DOCX
   - Verify: Question on page 1, answer key on page 2
   - Test with/without answer key option

2. **Test multi-page question exams**:
   - Generate 100-question exam
   - Export PDF and DOCX
   - Verify: Answer key starts on new page after all questions
   - Verify: Page numbers correct throughout

3. **Test exams with images**:
   - Add questions with embedded images
   - Verify: Page break not mid-image
   - Verify: Images render correctly in both sections
   - Test with large images (full-page)

4. **Test with long questions**:
   - Add questions with long text (paragraph-length)
   - Verify: Page breaks respect question boundaries
   - Verify: Questions not split across pages awkwardly

5. **Test print preview functionality**:
   - Open exported PDF in Adobe Reader
   - Check "Print Preview"
   - Verify: Page break visible at 100% zoom
   - Verify: Page break renders in print preview
   - Print to PDF and verify page break maintained

6. **Test separate file export**:
   - Export with "Separate Files" option
   - Verify: ZIP contains 2 files
   - Verify: Exam file has no answer key
   - Verify: Answer key file is standalone document
   - Verify: Both files open correctly

7. **Test without answer key**:
   - Export with "Include Answer Key" unchecked
   - Verify: No answer key section in document
   - Verify: No extra blank pages
   - Verify: Document ends after last question

8. **Test page size variations**:
   - Export with Letter page size
   - Export with A4 page size
   - Verify: Page break works for both sizes
   - Verify: Content fits properly on each size

9. **Test edge case - no questions**:
   - Try to export variant with 0 questions
   - Verify: Graceful error or empty document
   - Verify: No crash

10. **Test edge case - no answer key data**:
    - Export exam where answer key is empty
    - Verify: No answer key section shown
    - Verify: No error thrown

11. **Cross-platform testing**:
    - Test DOCX in Microsoft Word (Windows)
    - Test DOCX in Microsoft Word (Mac)
    - Test DOCX in LibreOffice
    - Test DOCX in Google Docs
    - Verify: Page break renders correctly in all

12. **Automated test suite**:
    ```python
    def test_docx_export_has_page_break():
        variant = create_test_variant_with_questions(10)
        docx_bytes = generate_exam_docx(variant, include_answer_key=True)
        
        doc = Document(BytesIO(docx_bytes))
        # Find page break element
        has_page_break = any(
            run.element.xml.find('w:br w:type="page"') is not None
            for paragraph in doc.paragraphs
            for run in paragraph.runs
        )
        assert has_page_break, "DOCX should contain page break before answer key"
    
    def test_pdf_export_has_page_break():
        variant = create_test_variant_with_questions(10)
        pdf_bytes = generate_exam_pdf(variant, include_answer_key=True)
        
        # Use PyPDF2 or similar to check page count
        pdf_reader = PdfReader(BytesIO(pdf_bytes))
        # Verify answer key starts on different page than questions
        assert len(pdf_reader.pages) >= 2, "PDF should have multiple pages"
    
    def test_separate_files_export():
        variant = create_test_variant_with_questions(10)
        zip_bytes = export_variant_separate_files(variant)
        
        with ZipFile(BytesIO(zip_bytes)) as zip_file:
            assert len(zip_file.namelist()) == 2, "ZIP should contain 2 files"
            assert any('Exam' in name for name in zip_file.namelist())
            assert any('AnswerKey' in name for name in zip_file.namelist())
    ```

**Acceptance Criteria:**
- [ ] **UR2.11 Compliance Verified**: All exports are truly print-ready
- [ ] **FR4.2 Compliance Verified**: Documents and answer keys properly formatted
- [ ] **FR4.3 Compliance Verified**: Both DOCX and PDF formats work
- [ ] All test scenarios pass
- [ ] Page break renders correctly in all tested applications
- [ ] Print preview shows page break
- [ ] Edge cases handled gracefully
- [ ] Separate file export works correctly
- [ ] Automated tests added to test suite
- [ ] Manual testing checklist completed
- [ ] Cross-platform compatibility verified
- [ ] Documentation updated with export examples

**Files to Create/Modify:**
- `backend/tests/test_exports.py` (add comprehensive tests)
- `backend/tests/test_pdf_generation.py` (add PDF-specific tests)
- `backend/tests/test_docx_generation.py` (add DOCX-specific tests)
- `docs/testing/export-test-scenarios.md` (manual test checklist)
- `docs/user-guide/exporting-exams.md` (user documentation)

**Dependencies:**
- All previous sub-tasks (14.1, 14.2, 14.3) must be completed

---

## Requirements Traceability Matrix - Issue 14

| Requirement | Sub-Task | Implementation | Verification |
|------------|----------|----------------|--------------|
| UR2.11 (export print-ready) | 14.1, 14.2, 14.3 | Page breaks in both formats | Print testing |
| FR4.2 (printable documents) | 14.1, 14.2, 14.3 | Answer key separation | Format testing |
| FR4.3 (export docx and PDF) | 14.1, 14.2 | Page break in both formats | Cross-format testing |
| FR1.4 (audit logging) | 14.3 | Export action logging | Audit log tests |

---

## Success Criteria

### Functional
- [ ] Page break before answer key in DOCX
- [ ] Page break before answer key in PDF
- [ ] Export options functional (include/exclude, separate)
- [ ] Works with 1-100 question exams
- [ ] Works with images in questions

### Technical
- [ ] Automated tests for page breaks
- [ ] Cross-platform compatibility verified
- [ ] Performance: Export < 2 seconds for 100-question exam
- [ ] ZIP generation works for separate files

### User Experience
- [ ] Print preview shows page break
- [ ] Export options clear and intuitive
- [ ] Filenames descriptive and consistent
- [ ] Instructions/tooltips explain options

---

## Testing Checklist

### Manual Testing
- [ ] Single-question exam (page 1: question, page 2: answer key)
- [ ] 100-question exam (answer key after all questions)
- [ ] Exam with images (page break not mid-image)
- [ ] Print preview shows page break
- [ ] DOCX opens correctly in MS Word
- [ ] DOCX opens correctly in LibreOffice
- [ ] PDF opens correctly in Adobe Reader
- [ ] Separate files export creates ZIP with 2 files
- [ ] Exam-only export has no answer key
- [ ] Answer-key-only export works

### Automated Testing
- [ ] Page break present in DOCX
- [ ] Page break present in PDF
- [ ] Export with options API works
- [ ] ZIP contains correct files
- [ ] Export logging works
- [ ] Edge case: 0 questions
- [ ] Edge case: No answer key data

---

## Estimated Effort: 0.5-1 day

- **14.1 DOCX Page Break**: 0.25 days (2 hours)
- **14.2 PDF Page Break**: 0.25 days (2 hours)
- **14.3 Export Options**: 0.25 days (2 hours)
- **14.4 Testing**: 0.25 days (2 hours)

**Total:** 1 day (8 hours) - **Can be completed faster if straightforward**

---

## Notes

### Quick Implementation Path
If time-constrained, implement in this order for fastest value:
1. Add page break to PDF export (most used format) - 2 hours
2. Add page break to DOCX export - 2 hours
3. Basic testing - 1 hour
4. *Optional enhancements:* Export options, separate files - 3 hours

**Minimum Viable Implementation:** 3-4 hours (steps 1-3 only)

### Low-Risk Change
This is a low-risk, high-value change:
- No database changes
- No API breaking changes
- Isolated to export generation code
- Immediate user benefit
- Easy to test and verify
