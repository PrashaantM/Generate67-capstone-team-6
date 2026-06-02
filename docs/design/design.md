<h1 align="center">Design Documentation</h1>
<div align="center"><strong>Team 06</strong></div>

| Student Name | Student Number |
|---|---|
| Ishaan Singh Yadav | 92298769 |
| Thanmay Gopal | 40631657 |
| Kohei Sawabe | 54743190 |
| Gabriel Sofekun | 30503395 |
| Prashaant Mudgala | 52030210 |
| Khushi Lakshmi Kishan | 76552520 | 

<h2 align="center"><strong>ER Diagram</strong></h2>

![ER Diagram](er-diagram.png)

<h3 align="center"><strong>ER Explanation</strong></h3>

| Index | Entity | Attributes | Relationships | Explanation |
|---|---|---|---|---|
| 1 | User | userId : int (PK); firstName : String; lastName : String; email : String (unique); passwordHash : String; role : enum(admin, instructor); isActive : Boolean; createdByUserId : int nullable (FK) | User creates many Courses; User creates many Question Banks; User creates many Exams; User uploads many Result Uploads; User may create many User Accounts; Each User Account may be created by zero or one User | Stores admin and instructor accounts. Keeps login information, role information, account status, and account creation tracking. |
| 2 | Course | courseId : int (PK); createdByUserId : int (FK); courseName : String; courseCode : String; courseDescription : String | User to Course – One to Many; Course to Course Offering – One to Many; Course to Question Bank – One to Many | Stores general course information. A course can run many times in different terms or sections, so Course Offering is kept separate. |
| 3 | CourseOffering | offeringId : int (PK); courseId : int (FK); startDate : Date; endDate : Date; section : String; term : String; year : int | Course to Course Offering – One to Many; Course Offering to Exam – One to Many | Represents a specific run of a course, such as COSC 499 Summer 2026 Section 001. |
| 4 | QuestionBank | bankId : int (PK); courseId : int (FK); createdByUserId : int (FK); bankName : String; description : String | Course to Question Bank – One to Many; User to Question Bank – One to Many; Question Bank to Question Bank Question – One to Many | Groups questions for a course. Does not directly own questions because questions can be reused in more than one bank or exam. |
| 5 | Question Bank Question | questionBankQuestionId : int (PK); bankId : int (FK); questionId : int (FK); sourceLabel : String; sourceExamName : String; sourceYear : int; notes : String | Question Bank to Question Bank Question – One to Many; Question to Question Bank Question – One to Many | Connects questions to question banks and stores source/history details. Helps instructors know where a question came from. |
| 6 | Question | questionId : int (PK); questionText : String; difficulty : String; topic : String; learningOutcome : String nullable; status : enum(draft, active, archived) | Question to Question Bank Question – One to Many; Question to Answer Option – One to Many; Question to Exam Question – One to Many | Stores the reusable question text and metadata. Archiving protects old questions that have already been used in past exams. |
| 7 | Answer Option | answerOptionId : int (PK); questionId : int (FK); optionText : String; defaultLabel : String; isCorrect : Boolean | Question to Answer Option – One to Many; Answer Option to Variant Answer Option – One to Many | Stores the possible answer choices for a question. The defaultLabel is the original label; the final shuffled label is stored in Variant Answer Option. |
| 8 | Exam | examId : int (PK); offeringId : int (FK); createdByUserId : int (FK); examTitle : String; examDate : Date; instructions : Text; totalMarks : float; status : enum(draft, finalized, archived) | Course Offering to Exam – One to Many; User to Exam – One to Many; Exam to Exam Question – One to Many; Exam to Exam Variant – One to Many; Exam to Result Upload – One to Many | Stores the main exam information. Selected questions are stored separately in Exam Question so reusable questions can be used with exam-specific marks and order. |
| 9 | Exam Question | examQuestionId : int (PK); examId : int (FK); questionId : int (FK); questionNumber : int; marks : float | Exam to Exam Question – One to Many; Question to Exam Question – One to Many; Exam Question to Variant Question – One to Many | Connects a reusable question to a specific exam. Stores exam-specific details like marks and question number. |
| 10 | Exam Variant | variantId : int (PK); examId : int (FK); variantLabel : String; generatedAt : Date; status : enum(generated, finalized, exported) | Exam to Exam Variant – One to Many; Exam Variant to Variant Question – One to Many; Exam Variant to Student Exam Result – One to Many | Represents a version of the exam. Once finalized/exported, the question order and answer mappings should not be edited directly. |
| 11 | Variant Question | variantQuestionId : int (PK); variantId : int (FK); examQuestionId : int (FK); questionNumber : int | Exam Variant to Variant Question – One to Many; Exam Question to Variant Question – One to Many; Variant Question to Variant Answer Option – One to Many; Variant Question to Student Question Response – One to Many | Stores where an exam question appears in a specific variant. For example, original exam Q1 may become Q3 in Variant A. |
| 12 | Variant Answer Option | variantAnswerOptionId : int (PK); variantQuestionId : int (FK); answerOptionId : int (FK); optionLabel : String | Variant Question to Variant Answer Option – One to Many; Answer Option to Variant Answer Option – One to Many; Variant Answer Option to Student Question Response – One to Many | Stores the shuffled option label for a specific variant. Lets the same answer text appear as different labels in different variants. |
| 13 | Student | studentId : int (PK); studentNumber : String (unique); firstName : String; lastName : String; email : String | Student to Student Exam Result – One to Many | Stores student information imported from result files. Students are separate from Users because they do not log into the system. |
| 14 | Result Upload | uploadId : int (PK); examId : int (FK); uploadedByUserId : int (FK); fileName : String; uploadDate : DateTime; status : enum(uploaded, validated, processed, failed) | Exam to Result Upload – One to Many; User to Result Upload – One to Many; Result Upload to Student Exam Result – One to Many | Stores metadata about an uploaded results file. It belongs to an exam, while each student's result stores which variant that student wrote. |
| 15 | Student Exam Result | studentExamResultId : int (PK); uploadId : int (FK); studentId : int (FK); variantId : int (FK); totalScore : float; percentage : float | Result Upload to Student Exam Result – One to Many; Student to Student Exam Result – One to Many; Exam Variant to Student Exam Result – One to Many; Student Exam Result to Student Question Response – One to Many | Stores one student's overall result for an exam upload, including the variant they wrote and their total score. |
| 16 | Student Question Response | studentQuestionResponseId : int (PK); studentExamResultId : int (FK); variantQuestionId : int (FK); selectedVariantAnswerOptionId : int nullable (FK); isCorrect : Boolean; marksAwarded : float | Student Exam Result to Student Question Response – One to Many; Variant Question to Student Question Response – One to Many; Variant Answer Option to Student Question Response – One to Many | Stores each answer a student gave. Links the answer to the exact variant question and variant answer option, so grading works even when questions and options are shuffled. |

<h2 align="center"><strong>UML Diagram</strong></h2>

![UML Diagram](uml-diagram.png)

<h3 align="center"><strong>UML Explanation</strong></h3>

| Class | Attributes | Methods | Relationships | Explanation |
|---|---|---|---|---|
| User | userId : int; firstName : String; lastName : String; email : String; passwordHash : String; role : enum(admin, instructor); isActive : Boolean; createdByUserId : int nullable | login(); logout(); updateProfile(); createUser(); deactivateUser(); manageUserAccount(); createCourse(); createCourseOffering(); createQuestionBank(); createQuestion(); createExam(); generateExamVariant(); finalizeExamVariant(); exportExamPDF(); uploadResults(); viewAnalytics() | Course - Association: User 1 to Course 0..; QuestionBank - Association: User 1 to QuestionBank 0..; Exam - Association: User 1 to Exam 0..; ResultUpload - Association: User 1 to ResultUpload 0..; User - Self Association: User 0..1 to User 0..*, A User account may be created by another User; AnalyticsService - Dependency: User uses AnalyticsService based on role; PDFExportService - Dependency: User uses PDFExportService based on role; CSVImportService - Dependency: User uses CSVImportService based on role | The user class represents a user from our user group that can access the system. A user can either be an admin or instructor which is represented by a role and isActive attribute. The createdByUserId attribute shows which user created another account when an admin creates an instructor account. This class will handle login, logout, profile updates, account management, and other main actions such as creating courses, question banks, exams, variants and uploading results to view analytics. Admin related methods are createUser(), deactivateUser(), and manageUserAccount(). |
| Course | courseId : int; createdByUserId : int; courseName : String; courseCode : String; courseDescription : String | createOffering(); updateCourse(); viewCourseDetails() | User - Association: Course 0..* to User 1; CourseOffering - Composition: Course 1 to CourseOffering 0..; QuestionBank - Composition: Course 1 to QuestionBank 0.. | The Course class represents the main academic course record. It keeps the general course details that usually stay the same across term like course name, code and description. The method createOffering() allows a course to be open for a specific term or section which separates the permanent course information from specific course deliverables. |
| CourseOffering | offeringId : int; courseId : int; startDate : Date; endDate : Date; section : String; term : String; year : int | addExam(); viewExams(); viewResultsByOffering() | Course - Composition: CourseOffering 0..* to Course 1; Exam - Composition: CourseOffering 1 to Exam 0..*; AnalyticsService - Dependency: AnalyticsService uses CourseOffering | The CourseOffering class represents a course being taught in a particular term, year, and section. Attributes such as term, year, section, startDate, and endDate define when and how that course instance runs. Methods like addExam() and viewResultsByOffering() show that exams and analytics are connected to a specific offering, not just the general course. |
| QuestionBank | bankId : int; courseId : int; createdByUserId : int; bankName : String; description : String | addQuestion(); linkExistingQuestion(); editQuestion(); searchQuestions(); archiveQuestion() | User - Association: QuestionBank 0..* to User 1; Course - Composition: QuestionBank 0..* to Course 1; QuestionBankQuestion - Composition: QuestionBank 1 to QuestionBankQuestion 0..* | The QuestionBank class manages a reusable collection of questions for a course. It supports adding new questions, linking existing questions, searching questions, editing questions, and archiving questions. The purpose of this class is to help instructors organize questions without forcing every question to belong to only one place. |
| QuestionBankQuestion | questionBankQuestionId : int; bankId : int; questionId : int; sourceLabel : String; sourceExamName : String; sourceYear : int; notes : String | updateSourceDetails(); removeFromQuestionBank() | QuestionBank - Composition: QuestionBankQuestion 0..* to QuestionBank 1; Question - Association: QuestionBankQuestion 0..* to Question 1 | The QuestionBankQuestion class is a connector class between QuestionBank and Question. Its purpose is not just linking, but also storing context about the question’s source. Attributes like sourceLabel, sourceExamName, sourceYear, and notes explain where the question came from or why it was added. The method removeFromQuestionBank() removes the link from the bank without necessarily deleting the original question. |
| Question | questionId : int; questionText : String; difficulty : String; topic : String; learningOutcome : String nullable; status : enum(draft, active, archived) | addAnswerOption(); updateQuestion(); archiveQuestion(); createRevisedCopy() | QuestionBankQuestion - Association: Question 1 to QuestionBankQuestion 0..; AnswerOption - Composition: Question 1 to AnswerOption 1..; ExamQuestion - Association: Question 1 to ExamQuestion 0..* | The Question class stores the actual question content and its academic metadata. Attributes like difficulty, topic, and learningOutcome help instructors classify and search questions. The status attribute is important because questions should usually be archived instead of deleted once used. The method createRevisedCopy() allows a question to be updated safely by creating a newer version instead of changing historical exam data. |
| AnswerOption | answerOptionId : int; questionId : int; optionText : String; defaultLabel : String; isCorrect : Boolean | markAsCorrect(); updateOption(); createRevisedCopy() | Question - Composition: AnswerOption 1..* to Question 1; VariantAnswerOption - Association: AnswerOption 1 to VariantAnswerOption 0..* | The AnswerOption class stores the possible answers for a question. The isCorrect attribute identifies the correct answer in the original question setup. The defaultLabel attribute stores the original label, such as A, B, C, or D, but this may change when variants are generated. The method createRevisedCopy() supports safe editing when an answer option has already been used before. |
| Exam | examId : int; offeringId : int; createdByUserId : int; examTitle : String; examDate : Date; instructions : Text; totalMarks : float; status : enum(draft, finalized, archived) | addQuestion(); removeQuestion(); updateQuestionOrder(); generateVariant(); exportExamPDF(); uploadResults() | CourseOffering - Composition: Exam 0..* to CourseOffering 1; User - Association: Exam 0..* to User 1; ExamQuestion - Composition: Exam 1 to ExamQuestion 1..; ExamVariant - Composition: Exam 1 to ExamVariant 0..; ResultUpload - Association: Exam 1 to ResultUpload 0..*; PDFExportService - Dependency: PDFExportService uses Exam | The Exam class represents an assessment created for a specific course offering. It controls the overall exam structure, including title, date, instructions, total marks, and status. Methods like addQuestion(), removeQuestion(), and updateQuestionOrder() manage the question structure of the exam. Methods like generateVariant(), exportExamPDF(), and uploadResults() show the main workflow after an exam is created. |
| ExamQuestion | examQuestionId : int; examId : int; questionId : int; questionNumber : int; marks : float | updateMarks(); updateQuestionNumber() | Exam - Composition: ExamQuestion 1..* to Exam 1; Question - Association: ExamQuestion 0..* to Question 1; VariantQuestion - Association: ExamQuestion 1 to VariantQuestion 0..* | The ExamQuestion class links a question to a specific exam and stores exam-specific details. This is needed because the same question may have different marks or question numbers in different exams. Methods like updateMarks() and updateQuestionNumber() only affect how the question appears in that exam, not the original reusable question itself. |
| ExamVariant | variantId : int; examId : int; variantLabel : String; generatedAt : Date; status : enum(generated, finalized, exported) | generateQuestionOrder(); generateAnswerKey(); finalizeVariant(); exportVariantPDF() | Exam - Composition: ExamVariant 0..* to Exam 1; VariantQuestion - Composition: ExamVariant 1 to VariantQuestion 1..; StudentExamResult - Association: ExamVariant 1 to StudentExamResult 0..; PDFExportService - Dependency: PDFExportService uses ExamVariant; AnalyticsService - Dependency: AnalyticsService uses ExamVariant | The ExamVariant class represents one generated version of an exam. It is responsible for storing the final variant label, generation time, and variant status. Methods such as generateQuestionOrder() and generateAnswerKey() show that this class handles the generated structure of a variant. finalizeVariant() is important because once a variant is finalized, the order and answer mapping should not be changed casually. |
| VariantQuestion | variantQuestionId : int; variantId : int; examQuestionId : int; questionNumber : int | assignQuestionOrder() | ExamVariant - Composition: VariantQuestion 1..* to ExamVariant 1; ExamQuestion - Association: VariantQuestion 0..* to ExamQuestion 1; VariantAnswerOption - Composition: VariantQuestion 1 to VariantAnswerOption 1..; StudentQuestionResponse - Association: VariantQuestion 1 to StudentQuestionResponse 0.. | The VariantQuestion class stores the position of an exam question inside a specific variant. It explains how the same exam question can appear as a different question number in different variants. The method assignQuestionOrder() is used when the system generates or stores the shuffled question sequence. |
| VariantAnswerOption | variantAnswerOptionId : int; variantQuestionId : int; answerOptionId : int; optionLabel : String | assignOptionLabel() | VariantQuestion - Composition: VariantAnswerOption 1..* to VariantQuestion 1; AnswerOption - Association: VariantAnswerOption 0..* to AnswerOption 1; StudentQuestionResponse - Association: VariantAnswerOption 1 to StudentQuestionResponse 0..* | The VariantAnswerOption class stores the final label assigned to an answer option inside a specific variant. For example, an answer that was originally option A may appear as option C in Variant B. The optionLabel attribute is important because it is what the student sees on the variant paper. This class helps the system generate accurate answer keys for shuffled options. |
| Student | studentId : int; studentNumber : String; firstName : String; lastName : String; email : String | updateStudentInfo(); viewExamResults() | StudentExamResult - Association: Student 1 to StudentExamResult 0..*; CSVImportService - Dependency: CSVImportService uses Student | The Student class represents students whose exam results are imported into the system. Students are separate from User because they do not log in or perform system actions. The method viewExamResults() represents accessing stored results for a student, while updateStudentInfo() supports correcting imported student details if required. |
| ResultUpload | uploadId : int; examId : int; uploadedByUserId : int; fileName : String; uploadDate : DateTime; status : enum(uploaded, validated, processed, failed) | uploadCSV(); validateCSV(); processResults() | Exam - Association: ResultUpload 0..* to Exam 1; User - Association: ResultUpload 0..* to User 1; StudentExamResult - Composition: ResultUpload 1 to StudentExamResult 1..* | The ResultUpload class represents a result file uploaded into the system. It tracks the file name, upload date, uploader, exam, and processing status. Methods like validateCSV() and processResults() show the steps needed before the uploaded file becomes usable result data. The status attribute helps track whether the upload succeeded or failed. |
| StudentExamResult | studentExamResultId : int; uploadId : int; studentId : int; variantId : int; totalScore : float; percentage : float | calculatePercentage(); viewQuestionResponses() | ResultUpload - Composition: StudentExamResult 1..* to ResultUpload 1; Student - Association: StudentExamResult 0..* to Student 1; ExamVariant - Association: StudentExamResult 0..* to ExamVariant 1; StudentQuestionResponse - Composition: StudentExamResult 1 to StudentQuestionResponse 1..* | The StudentExamResult class stores one student’s overall performance for one exam attempt. It connects the student, the uploaded file, and the variant written by the student. The methods calculatePercentage() and viewQuestionResponses() show that this class works at the overall result level, while detailed question-level answers are stored separately. |
| StudentQuestionResponse | studentQuestionResponseId : int; studentExamResultId : int; variantQuestionId : int; selectedVariantAnswerOptionId : int nullable; isCorrect : Boolean; marksAwarded : float | checkAnswer(); calculateMarks() | StudentExamResult - Composition: StudentQuestionResponse 1..* to StudentExamResult 1; VariantQuestion - Association: StudentQuestionResponse 0..* to VariantQuestion 1; VariantAnswerOption - Association: StudentQuestionResponse 0..* to VariantAnswerOption 0..1 | The StudentQuestionResponse class stores the answer chosen by a student for a specific variant question. It records whether the response was correct and how many marks were awarded. The selectedVariantAnswerOptionId attribute is nullable because a student may leave a question blank. The methods checkAnswer() and calculateMarks() support marking each response. |
| AnalyticsService | N/A | calculateClassAverage(); calculateMedian(); calculateHighestScore(); calculateLowestScore(); calculateQuestionPerformance(); compareVariants(); compareOfferings() | StudentExamResult - Dependency: AnalyticsService uses StudentExamResult; StudentQuestionResponse - Dependency: AnalyticsService uses StudentQuestionResponse; ExamVariant - Dependency: AnalyticsService uses ExamVariant; CourseOffering - Dependency: AnalyticsService uses CourseOffering | The AnalyticsService class handles calculations and comparisons rather than storing permanent data. It uses result and response data to calculate class averages, medians, highest and lowest scores, question performance, variant comparisons, and offering comparisons. This is a service class because analytics logic is better separated from data classes like Exam, StudentExamResult, and StudentQuestionResponse. |
| PDFExportService | N/A | exportExamPDF(); exportVariantPDF(); exportAnswerKeyPDF() | Exam - Dependency: PDFExportService uses Exam; ExamVariant - Dependency: PDFExportService uses ExamVariant; VariantQuestion - Dependency: PDFExportService uses VariantQuestion; VariantAnswerOption - Dependency: PDFExportService uses VariantAnswerOption; AnswerOption - Dependency: PDFExportService uses AnswerOption | The PDFExportService class handles PDF generation. It uses exam and variant data to export exam papers, variant papers, and answer keys. This is a service class because exporting is a system operation, not something that should be stored directly as part of one data entity. |
| CSVImportService | N/A | validateFile(); parseCSV(); importStudentResults(); importQuestionResponses() | ResultUpload - Dependency: CSVImportService uses ResultUpload; Student - Dependency: CSVImportService uses Student; StudentExamResult - Dependency: CSVImportService uses StudentExamResult; StudentQuestionResponse - Dependency: CSVImportService uses StudentQuestionResponse; ExamVariant - Dependency: CSVImportService uses ExamVariant; VariantQuestion - Dependency: CSVImportService uses VariantQuestion; VariantAnswerOption - Dependency: CSVImportService uses VariantAnswerOption | The CSVImportService class handles importing result files. It validates the file, reads the CSV data, imports student results, and imports individual question responses. This is a service class because CSV processing involves logic across many classes, including Student, ResultUpload, StudentExamResult, StudentQuestionResponse, ExamVariant, VariantQuestion, and VariantAnswerOption. |

<h2 align="center"><strong>System Architecture</strong></h2>

![System Architecture](system-architecture.png)

<h3 align="center"><strong>System Architecture Explanation</strong></h3>

### System Architecture: Three-Tier Client-Server Architecture with a Layered Backend

The platform we will be working on will be following a three-tier client-server architecture where the tiers are as follows: the presentation layer, the application layer, the data layer. This division will allow us to work on different subsystems simultaneously. This will have low coupling and high cohesion which makes the system more maintainable, improves testability, and gives a clear separation between user interface, business logic and the data storage, 

Presentation Layer: Will use React and consists of dashboard, workflows for the primary and secondary users which are instructors and administrators respectively. 

Application Layer: It will be divided into an API layer and a Process layer. The API layer will use FastAPI for authentication, authorization and routing. The Process layer on the other hand will handle the business logic for course management, question bank management, exam creation, variant generation, importing of results as well as performance analytics. This division between layers within the application layer will ensure that validation and business logic and independently maintainable. 

Data Layer: It will use PostgreSQL for storing data such as users, courses, exams, questions and question banks, variants, results and performance analytics. 

The reason why authentication and authorization are placed in the API layer is because all requests made must be validated before the users can access the platform. Course management, question bank management, exam management, and variant generation are all separate components in the Process layer because they represent independent subsystems with their own responsibilities. Importing CSV and processing results are separated from exam generation because uploading results will also require its own validation and processing pipeline. Performance analytics and exporting functionality are also separated because they use existing exams and results rather than creating new data. 

The system will be deployed using containers to support scaling horizontally while allowing individual layers to be scaled independently. 

<h2 align="center"><strong>Data Flow Diagrams</strong></h2>

<h3 align="center"><strong>DFD L0</strong></h3>

![Data Flow Diagram Level 0](dfd-l0.png)

<h3 align="center"><strong>DFD L1</strong></h3>

![Data Flow Diagram Level 1](dfd-l1.png)

<p>The legend for the above diagrams can be found below:</p>

<img src="legend.png" alt="Legend" width="30%">

<h3 align="center"><strong>DFD Explanation</strong></h3>

### System boundary

The Exam generation and analysis system manages optically marked multiple-choice exams. It interacts with two external entities: the instructor and administrator. Outside its boundary, the system exchanges data such as exam data and user credentials.

### External entities

Instructor: the primary user who creates exams, supplies marking data, and consumes the generated results and analysis.

Administrator: the user who maintains the platform by managing instructor accounts and controlling permission.


<h3 align="center"><strong>DFD L0 Explanation Table</strong></h3>

| Data Flow | From | To | Description |
|---|---|---|---|
| Login credential | Instructor | Exam Generation and Analysis System | The instructor's credentials submitted to authenticate and gain access to the system. |
| MCQs | Instructor | Exam Generation and Analysis System | Multiple-choice questions provided by the instructor to build exams and question banks. |
| Marked result | Instructor | Exam Generation and Analysis System | Scanned and marked answer sheets submitted so the system can record and process exam outcomes. |
| Course info & Exam details | Instructor | Exam Generation and Analysis System | Course and exam configuration data used to set up classes, exams, and exam variants. |
| MCQ result | Exam Generation and Analysis System | Instructor | Individual exam scores returned to the instructor on a per-student and per-question basis. |
| Exam analysis | Exam Generation and Analysis System | Instructor | Aggregated statistics and performance visualizations generated to help the instructor interpret class-level results. |
| Exam PDF | Exam Generation and Analysis System | Instructor | The generated exam document produced for the instructor to download and distribute. |
| Validation errors | Exam Generation and Analysis System | Instructor | Errors detected while importing and validating marked results, reported back to the instructor. |
| Login credential | Administrator | Exam Generation and Analysis System | The administrator's credentials submitted to authenticate and access administrative functions. |
| User management actions | Administrator | Exam Generation and Analysis System | Account and permission operations issued by the administrator to manage system users. |
| User management data | Exam Generation and Analysis System | Administrator | User and account information returned to support administrative oversight. |
| Exported results (CSV/report) | Exam Generation and Analysis System | Instructor | Exam results and analysis exported in CSV/report form for the instructor to download for grading or reporting. |
| Answer key PDF | System | Instructor | Answer key exported separately from student copy |

<h3 align="center"><strong>L1 Explanation</strong></h3>

Processes 2.0–7.0 run within the authenticated, role-checked session established by 1.0.

3.0 covers creating exams / generating variants / export.

### Data Stores

D1 User Store: stores user accounts and credentials.

D2 Question Bank: stores the pool of multiple-choice questions.

D3 Exam Store: stores generated exams, variants, and answer keys.

D4 Course data: stores courses and offers information.

D5 Result Store: stores validated exam results.

D6 File / Artifact Store: stores uploaded result files and generated/exported PDF and CSV artifacts.

<h3 align="center"><strong>DFD L1 Explanation Table</strong></h3>

| Data Flow | From | To | Description |
|---|---|---|---|
| Login credential | Administrator | 1.0 Authenticate & Authorize | Administrator credentials submitted for authentication. |
| Login credential | Instructor | 1.0 Authenticate & Authorize | Instructor credentials submitted for authentication. |
| validate user | 1.0 Authenticate & Authorize | D1 User Store | A query to check the submitted credentials against stored records. |
| User record | D1 User Store | 1.0 Authenticate & Authorize | The stored user record returned for validation. |
| MCQs | Instructor | 2.0 Manage MCQs | Questions submitted by the instructor to be created or edited. |
| MCQs | 2.0 Manage MCQs | D2 Question Bank | Questions written to the question bank. |
| MCQs | D2 Question Bank | 2.0 Manage MCQs | Existing questions read from the question bank. |
| Exam details | Instructor | 3.0 Create Exam, Generate Variants & Export | Exam configuration provided by the instructor. |
| fetch questions | 3.0 Create Exam, Generate Variants & Export | D2 Question Bank | A read of questions from the bank to assemble the exam. |
| Store exam + variants + keys | 3.0 Create Exam, Generate Variants & Export | D3 Exam Store | The generated exam, its variants, and answer keys persisted to storage. |
| Exam PDF | 3.0 Create Exam, Generate Variants & Export | Instructor | The generated exam document returned for download. |
| Course Info | Instructor | 4.0 Manage course & offerings | Course information submitted by the instructor. |
| read/write course data | 4.0 Manage course & offerings | D4 Course data | Course data read from and written to storage. |
| Marked result | Instructor | 5.0 Import & validate results | Scanned and marked answer sheets submitted for processing. |
| Validation errors | 5.0 Import & validate results | Instructor | Errors detected during validation, reported back to the instructor. |
| validated results | 5.0 Import & validate results | D5 Result Store | Successfully validated results written to storage. |
| Result Data | D5 Result Store | 6.0 Export Result & Analysis | Stored results read for analysis. |
| Exam metadata | D3 Exam Store | 6.0 Export Result & Analysis | Exam information read to provide context for analysis. |
| MCQ result, Exam analysis, exported results (CSV/report) | 6.0 Export Result & Analysis | Instructor | Individual scores and aggregated analysis returned to the instructor. |
| User management actions | Administrator | 7.0 Manage Users | Account operations (create, edit, deactivate instructor account). |
| User Management Data | 7.0 Manage Users | Administrator | User and account information returned for oversight. |
| Update users | 7.0 Manage Users | D1 User Store | Account changes written to the user store. |
| User records | D1 User Store | 7.0 Manage Users | User data read for management. |
| Course / Offering data | D4 Course data | 6.0 Export Result & Analysis | Course and offering info (term, year, section) read to filter analytics and compare offerings. |
| uploaded file | 5.0 Import & validate results | D6 File / Artifact Store | Uploaded marked result CSV file persisted to artifact storage for processing and reference. |
| generated PDFs | 3.0 Create Exam, Generate Variants & Export | D6 File / Artifact Store | Generated exam variant and answer key PDF files persisted to artifact storage for instructor download. |
| exported CSV/report | 6.0 Export Result & Analysis | D6 File / Artifact Store | Exported result CSV and analysis report files persisted to artifact storage for instructor download. |
| Course offering | D4 Course data | 3.0 Create Exam, Generate Variants & Export | Course and section context used when creating the exam. |
| exam variant / answer key data | D3 Exam score | 5.0 Import & validate results | Exam metadata used to validate the uploaded results. |

<h2 align="center"><strong>Use Case Diagram</strong></h2>

![Use Case Diagram](use-case.png)


<h3 align="center"><strong>Use Case Explanation</strong></h3>

<h3><strong>System Overview</strong></h3>

The Exam Generation & Analysis System is a web-based platform that supports the creation, management, distribution, and analysis of multiple-choice examinations. The system enables administrators to manage users, permissions, courses, and question banks, while instructors can construct exams, generate randomized variants, import marked results, analyze student performance, and export reports.

<h3><strong>Actors</strong></h3>

<h4><strong>Admin</strong></h4>

The administrator is responsible for managing system configuration, user accounts, permissions, courses, and question banks.

<strong>Responsibilities</strong>

- Log into the system
- Manage courses and course offerings
- Manage instructor accounts
- Manage system permissions
- Manage question banks

<h4><strong>Instructor</strong></h4>

The instructor is responsible for creating exams, generating variants, importing results, viewing analytics, and exporting reports.

<strong>Responsibilities</strong>

- Construct exams
- Generate exam variants
- Export exams
- Review imported results
- View analytics dashboards
- Export results and reports

<h3><strong>Use Cases</strong></h3>

<h4 ><strong>UC-01: Login</strong></h4>

<strong>Primary Actor</strong>

Admin

<strong>Description</strong>

Allows an administrator to access the system using valid credentials.

<strong>Preconditions</strong>

- Administrator account exists.
- Administrator is active.

<strong>Main Flow</strong>

1. Admin enters credentials.
2. System authenticates the user.
3. System grants access to authorized functions.

<strong>Includes</strong>

- Authenticate User

<strong>Postconditions</strong>

User is successfully logged in.

<h4 ><strong>UC-02: Authenticate User</strong></h4>

<strong>Primary Actor</strong>

System

<strong>Description</strong>

Validates user credentials against stored account information.

<strong>Preconditions</strong>

Credentials are provided.

<strong>Main Flow</strong>

1. System receives credentials.
2. System compares credentials against stored user data.
3. System confirms authentication.

<strong>Postconditions</strong>

User identity is verified.

<h4 ><strong>UC-03: Manage Courses and Course Offerings</strong></h4>

<strong>Primary Actor</strong>

Admin

<strong>Description</strong>

Allows administrators to create, update, and manage courses and their offerings.

<strong>Preconditions</strong>

Admin is authenticated.

<strong>Main Flow</strong>

1. Admin selects course management.
2. Admin creates or modifies course information.
3. Admin creates or updates course offerings.
4. System saves changes.

<strong>Postconditions</strong>

Course information is updated.

<h4 ><strong>UC-04: Manage Instructor Accounts</strong></h4>

<strong>Primary Actor</strong>

Admin

<strong>Description</strong>

Allows administrators to create, update, activate, or deactivate instructor accounts.

<strong>Preconditions</strong>

Admin is authenticated.

<strong>Main Flow</strong>

1. Admin selects instructor management.
2. Admin creates or edits instructor details.
3. System validates account information.
4. System saves changes.

<strong>Extended By</strong>

- Authorize by Role

<strong>Postconditions</strong>

Instructor account information is updated.

<h4><strong>UC-05: Manage System Permissions</strong></h4>

<strong>Primary Actor</strong>

Admin

<strong>Description</strong>

Allows administrators to manage user roles and permissions.

<strong>Preconditions</strong>

Admin is authenticated.

<strong>Main Flow</strong>

1. Admin accesses permission settings.
2. Admin assigns or modifies permissions.
3. System updates role assignments.

<strong>Extended By</strong>

- Authorize by Role

<strong>Postconditions</strong>

Permissions are updated.

<h4 ><strong>UC-06: Authorize by Role</strong></h4>

<strong>Description</strong>

Applies role-based access control to determine available system functions.

<strong>Extends</strong>

- Manage Instructor Accounts
- Manage System Permissions

<strong>Postconditions</strong>

Appropriate permissions are enforced.

<h4 ><strong>UC-07: Manage Question Bank</strong></h4>

<strong>Primary Actor</strong>

Admin

<strong>Description</strong>

Allows administrators to maintain collections of reusable exam questions.

<strong>Preconditions</strong>

Admin is authenticated.

<strong>Main Flow</strong>

1. Admin accesses a question bank.
2. Admin uploads or edits questions.
3. System validates uploaded files.
4. System parses CSV content.
5. Questions are added or updated.

<strong>Includes</strong>

- Validate Uploaded Files
- Parse CSV

<strong>Postconditions</strong>

Question bank is updated.

<h4 ><strong>UC-08: Validate Uploaded Files</strong></h4>

<strong>Description</strong>

Validates uploaded files before processing.

<strong>Included By</strong>

- Manage Question Bank
- Import Marked Results

<strong>Main Flow</strong>

1. System receives uploaded file.
2. System verifies file type and format.
3. System confirms validity.

<strong>Postconditions</strong>

File is approved for processing.

<h4 ><strong>UC-09: Parse CSV</strong></h4>

<strong>Description</strong>

Extracts data from uploaded CSV files.

<strong>Included By</strong>

- Manage Question Bank
- Import Marked Results

<strong>Main Flow</strong>

1. System reads CSV file.
2. System extracts records.
3. System converts data into system format.

<strong>Postconditions</strong>

Data is available for import.

<h3 ><strong>Exam Construction and Variants</strong></h3>

<h4 ><strong>UC-10: Construct Exam</strong></h4>

<strong>Primary Actor</strong>

Instructor

<strong>Description</strong>

Allows instructors to create exams using available questions.

<strong>Preconditions</strong>

- Instructor is authenticated.
- Question bank contains questions.

<strong>Main Flow</strong>

1. Instructor creates a new exam.
2. Instructor selects questions.
3. Instructor configures exam settings.
4. System saves the exam.

<strong>Extended By</strong>

- Save as Draft
- Duplicate Existing Exam

<strong>Postconditions</strong>

Exam is created.

<h4 ><strong>UC-11: Save as Draft</strong></h4>

<strong>Description</strong>

Allows instructors to save unfinished exams.

<strong>Extends</strong>

- Construct Exam

<strong>Postconditions</strong>

Draft version is stored.

<h4 ><strong>UC-12: Duplicate Existing Exam</strong></h4>

<strong>Description</strong>

Allows instructors to create a copy of an existing exam.

<strong>Extends</strong>

- Construct Exam

<strong>Postconditions</strong>

New exam is created from an existing template.

<h4 ><strong>UC-13: Generate Exam Variants</strong></h4>

<strong>Primary Actor</strong>

Instructor

<strong>Description</strong>

Generates multiple randomized versions of an exam.

<strong>Preconditions</strong>

Exam exists.

<strong>Main Flow</strong>

1. Instructor selects an exam.
2. System generates variants.
3. System creates answer keys.

<strong>Includes</strong>

- Randomize Question and Option Order
- Generate Answer Keys

<strong>Postconditions</strong>

Exam variants are generated.

<h4 ><strong>UC-14: Randomize Question and Option Order</strong></h4>

<strong>Description</strong>

Randomizes question sequence and answer option ordering.

<strong>Included By</strong>

- Generate Exam Variants

<strong>Postconditions</strong>

Variant ordering is generated.

<h4 ><strong>UC-15: Generate Answer Keys</strong></h4>

<strong>Description</strong>

Creates answer keys for generated variants.

<strong>Included By</strong>

- Generate Exam Variants

<strong>Postconditions</strong>

Variant answer keys are created.

<h3 ><strong>Exam Export</strong></h3>

<h4><strong>UC-16: Export Exam</strong></h4>

<strong>Primary Actor</strong>

Instructor

<strong>Description</strong>

Exports finalized exams for distribution.

<strong>Preconditions</strong>

Exam is finalized.

<strong>Main Flow</strong>

1. Instructor selects an exam.
2. Instructor requests export.
3. System generates export file.

<strong>Includes</strong>

- Export as PDF

<strong>Postconditions</strong>

Exam file is produced.

<h4><strong>UC-17: Export as PDF</strong></h4>

<strong>Description</strong>

Generates a PDF version of the exam.

<strong>Included By</strong>

- Export Exam

<strong>Postconditions</strong>

PDF file is generated.

<h3 ><strong>Results Import and Review</strong></h3>

<h4><strong>UC-18: Review Imported Results</strong></h4>

<strong>Primary Actor</strong>

Instructor

<strong>Description</strong>

Allows instructors to review imported exam results.

<strong>Preconditions</strong>

Results have been uploaded.

<strong>Main Flow</strong>

1. Instructor accesses imported results.
2. System displays imported data.
3. Instructor verifies imported information.

<strong>Includes</strong>

- Import Marked Results

<strong>Postconditions</strong>

Results are available for analysis.

<h4 ><strong>UC-19: Import Marked Results</strong></h4>

<strong>Primary Actor</strong>

Instructor

<strong>Description</strong>

Imports marked examination results from external sources.

<strong>Preconditions</strong>

Result file exists.

<strong>Main Flow</strong>

1. Instructor uploads results file.
2. System validates file.
3. System parses CSV data.
4. Student results are imported.
5. Question responses are imported.

<strong>Includes</strong>

- Validate Uploaded Files
- Parse CSV
- Import Student Exam Results
- Import Question Responses

<strong>Postconditions</strong>

Results are stored in the system.

<h4 ><strong>UC-20: Import Student Exam Results</strong></h4>

<strong>Description</strong>

Imports student-level examination scores.

<strong>Included By</strong>

- Import Marked Results

<strong>Postconditions</strong>

Student scores are stored.

<h4 ><strong>UC-21: Import Question Responses</strong></h4>

<strong>Description</strong>

Imports detailed student responses for each question.

<strong>Included By</strong>

- Import Marked Results

<strong>Postconditions</strong>

Question-level response data is stored.

<h3 ><strong>Analytics and Reporting</strong></h3>

<h4 ><strong>UC-22: View Analytics Dashboard</strong></h4>

<strong>Primary Actor</strong>

Instructor

<strong>Description</strong>

Displays exam performance metrics and visual analytics.

<strong>Preconditions</strong>

Results data exists.

<strong>Main Flow</strong>

1. Instructor opens analytics dashboard.
2. System calculates statistics.
3. System displays analytics.

<strong>Includes</strong>

- Calculate Summary Statistics

<strong>Extended By</strong>

- Compare Year-over-Year
- Filter Analytics

<strong>Postconditions</strong>

Analytics are displayed.

<h4 ><strong>UC-23: Calculate Summary Statistics</strong></h4>

<strong>Description</strong>

Calculates performance metrics for analytics.

<strong>Included By</strong>

- View Analytics Dashboard

<strong>Postconditions</strong>

Statistics are generated.

<h4><strong>UC-24: Compare Year-over-Year</strong></h4>

<strong>Description</strong>

Allows comparison of performance across academic years.

<strong>Extends</strong>

- View Analytics Dashboard

<strong>Postconditions</strong>

Comparative analysis is displayed.

<h4 ><strong>UC-25: Filter Analytics</strong></h4>

<strong>Description</strong>

Allows instructors to filter analytics results.

<strong>Extends</strong>

- View Analytics Dashboard

<strong>Postconditions</strong>

Filtered analytics are displayed.

<h4><strong>UC-26: Export Results and Reports</strong></h4>

<strong>Primary Actor</strong>

Instructor

<strong>Description</strong>

Exports examination results and analytical reports.

<strong>Preconditions</strong>

Results data exists.

<strong>Main Flow</strong>

1. Instructor selects export option.
2. System generates report.
3. Report is exported.

<strong>Includes</strong>

- Export CSV / Summary Statistics

<strong>Postconditions</strong>

Report is exported.

<h4><strong>UC-27: Export CSV / Summary Statistics</strong></h4>

<strong>Description</strong>

Generates CSV exports and statistical summaries.

<strong>Included By</strong>

- Export Results and Reports

<strong>Postconditions</strong>

CSV files and summary reports are generated.

<h3 ><strong>Relationship Summary</strong></h3>

<h4><strong>Include Relationships</strong></h4>

- Login → Authenticate User
- Manage Question Bank → Validate Uploaded Files
- Manage Question Bank → Parse CSV
- Generate Exam Variants → Randomize Question and Option Order
- Generate Exam Variants → Generate Answer Keys
- Export Exam → Export as PDF
- Review Imported Results → Import Marked Results
- Import Marked Results → Validate Uploaded Files
- Import Marked Results → Parse CSV
- Import Marked Results → Import Student Exam Results
- Import Marked Results → Import Question Responses
- View Analytics Dashboard → Calculate Summary Statistics
- Export Results and Reports → Export CSV / Summary Statistics

<h4 ><strong>Extend Relationships</strong></h4>

- Authorize by Role → Manage Instructor Accounts
- Authorize by Role → Manage System Permissions
- Save as Draft → Construct Exam
- Duplicate Existing Exam → Construct Exam
- Compare Year-over-Year → View Analytics Dashboard
- Filter Analytics → View Analytics Dashboard

This documentation is consistent with the final use case diagram and the ERD, including the change to internal authentication.

<h2 align="center"><strong>Prototype Mock-Up UIs</strong></h2>

<h3 align="center"><strong>Instructor Workflow Screens</strong></h3>

The instructor workflow shows how an instructor moves through the main exam management process in the system.

- The instructor first logs into the platform and is taken to the instructor dashboard, where the main functions are accessible.
- The instructor can manage courses and course offerings so that exams and results are linked to the correct course context.
- The instructor can maintain the question bank by viewing existing questions, adding new questions, and importing questions from the question bank.
- After setting up the question bank, the instructor can create a new exam and build it by selecting reusable questions.
- The instructor can then generate randomized exam variants and answer keys for distribution.
- Once the exam is ready, the instructor can preview and export the exam as a PDF.
- After marking is completed externally, the instructor can upload marked result CSV files into the system.
- The system displays imported student results so the instructor can review performance data.
- The instructor can view analytics dashboards to understand exam performance, question-level trends, and overall class results.
- Finally, the instructor can export grade reports and summary reports for record keeping or further analysis.

![01 Login Instructor](01_login_instructor.png)

![02 Instructor Dashboard](02_instructor_dashboard.png)

![03 Manage Courses](03_manage_courses.png)

![04 Create Course](04_create_course.png)

![05 Question Bank](05_question_bank.png)

![06 Add Question](06_add_question.png)

![07 Import Questions CSV](07_import_questions_csv.png)

![08 Exams List](08_exams_list.png)

![09 Create Exam](09_create_exam.png)

![10 Exam Builder](10_exam_builder.png)

![11 Generate Variants](11_generate_variants.png)

![12 Preview Export PDF](12_preview_export_pdf.png)

![13 Upload Results](13_upload_results.png)

![14 Student Results](14_student_results.png)

![15 Analytics](15_analytics.png)

![16 Export Grade Report](16_export_grade_report.png)

<h3 align="center"><strong>Administrator Workflow Screens</strong></h3>

The administrator workflow shows how an administrator manages system access and platform control.

- The administrator logs into the system using authorized admin credentials.
- After logging in, the administrator is taken to the admin dashboard, where system management functions are available.
- The administrator can manage instructor accounts by viewing existing users and updating account details.
- The administrator can create new instructor accounts so instructors can access the platform.
- The administrator can activate or deactivate accounts when access needs to be granted or removed.
- The administrator can manage permissions to control what different users are allowed to access.
- This workflow supports role-based access control and helps keep the system secure and organized.

![17 Login Admin](17_login_admin.png)

![18 Admin Dashboard](18_admin_dashboard.png)

![19 Manage Accounts](19_manage_accounts.png)

![20 Add Instructor Account](20_add_instructor_account.png)

![21 Manage Permissions](21_manage_permissions.png)