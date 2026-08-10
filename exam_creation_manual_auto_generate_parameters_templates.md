# Exam Creation: Manual vs. Auto-Generate vs. Parameters vs. Templates

## 1. Manual Selection

### What is it?

Manual selection means the instructor chooses the exact questions that will be included in the exam. The system does not randomly select questions.

### What the instructor does

The instructor views the **Question Pool**, selects questions using `+`, and can mark specific selected questions as **Mandatory**.

### Purpose

To give the instructor complete control over the exact questions in the exam.

### Normal Example

The pool contains 20 questions.

The instructor wants:

- Q2
- Q5
- Q8
- Q13
- Q17

They manually select those five questions.

The exam contains exactly those five questions.

### Example with Mandatory Questions

The instructor manually selects:

- Q2
- Q5
- Q8
- Q13
- Q17

They mark:

- Q2 → **Mandatory**
- Q13 → **Mandatory**

The complete exam still contains all five selected questions, but Q2 and Q13 are protected as required questions if variants are later created.

### Other Examples

- Creating a carefully designed midterm with specific questions.
- Selecting questions that target specific learning objectives.
- Creating a small quiz where manually choosing questions is faster than configuring auto-generation.

---

## 2. Auto-Generate

### What is it?

Auto-generation means the instructor provides the rules, and the system automatically chooses the questions from the **Question Pool**.

### What the instructor does

The instructor:

1. Selects/configures the Question Pool.
2. Optionally marks specific questions as **Mandatory**.
3. Sets the number of questions.
4. Clicks **Auto-generate exam**.

### Purpose

To avoid manually choosing every question while still allowing the instructor to control important requirements.

### How Do They Select Questions as Mandatory if the System Is Choosing the Questions?

Mandatory questions are still selected from the visible **Question Pool before generation**.

The instructor is not manually selecting the entire exam. They are only identifying questions that must be included.

For example:

```text
Q2 → Mandatory
Q5 → Mandatory
Other questions → Optional
```

The system then chooses the remaining questions automatically.

### Normal Example

```text
Pool = 30 questions
Questions per exam = 10
Mandatory = 0
```

The system randomly selects 10 questions from the 30.

### Example with Mandatory Questions

```text
Pool = 30 questions
Questions per exam = 10
Mandatory = Q4 and Q18
```

The system includes Q4 and Q18, then randomly selects 8 of the remaining 28 questions.

Result:

```text
2 Mandatory + 8 Random = 10 Questions
```

Another generated exam can contain the same mandatory questions but different optional questions.

### Other Examples

- Combining multiple question banks into one pool and randomly selecting from all of them.
- Creating multiple variants where mandatory questions remain included while optional questions vary or shuffle.
- Creating practice quizzes where the instructor simply says, "Give me 10 questions from this pool."

---

## 3. Parameters / Generation Configuration

### What is it?

Parameters are the rules that tell the **Auto-Generate system how the exam should be constructed**.

They are not the actual questions.

Examples include:

- Questions per exam
- Shuffle
- Optional advanced settings such as difficulty

### Will This Appear on the Manual Selection Screen or Auto-Generate Screen?

Parameters should primarily appear in the **Generation Configuration** area of the Auto-Generate workflow.

They should not be a large separate workflow.

Manual selection generally does not need these settings because the instructor is already choosing the exact questions.

Recommended structure:

```text
Question Pool
    ↓
Generation Configuration
    ↓
Auto-generate Exam
```

### Purpose

To tell the system **how to construct the exam**, rather than telling it which exact questions to use.

### How Do They Select Questions as Mandatory?

Mandatory should be a **property of an individual question in the Question Pool**, not simply a numeric parameter such as:

```text
Mandatory count = 2
```

Instead, the instructor marks:

```text
Q4 → Mandatory
Q18 → Mandatory
```

Then the Parameters specify:

```text
Questions per exam = 10
```

The system derives that two questions are mandatory and randomly selects the remaining eight.

### Normal Example

```text
Pool = 30
Questions per exam = 10
Shuffle = ON
No mandatory questions
```

The system randomly selects 10 questions.

### Example with Mandatory Questions

```text
Pool = 30
Questions per exam = 10
Q4 and Q18 = Mandatory
```

The system calculates:

```text
10 required - 2 mandatory = 8 random
```

It then selects eight other questions.

### Other Examples

- If 6 questions are mandatory but the exam only allows 5, generation should be blocked because the rules conflict.
- If the pool contains only 8 questions but the exam requires 10, generation should be blocked.
- Difficulty can be placed under **Advanced Options** rather than making it part of the normal workflow.

---

## 4. Templates

### What is it?

A Template is a **saved set of Parameters / Generation Configuration** that can be reused for future exams.

Example:

### "Standard Quiz"

```text
Questions per exam = 10
Shuffle = ON
```

A template does **not normally contain the actual questions or mandatory questions**.

### Will This Appear on the Manual Selection Screen or Auto-Generate Screen?

Templates should appear within the **Generation Configuration / Auto-Generate** area.

For example:

```text
Template: [ Standard Quiz ▼ ]
```

Selecting the template populates the Generation Configuration below it.

### Purpose

To avoid repeatedly configuring the same generation rules.

Templates are reusable starting points, not separate exam-generation methods.

### How Do They Select Questions as Mandatory?

Mandatory questions should still be selected from the **current exam's Question Pool**.

Templates should not determine which specific questions are mandatory because that would make them tied to a particular question pool.

Recommended workflow:

```text
Question Pool
    ↓
Mark Mandatory Questions
    ↓
Apply Template
    ↓
Review Configuration
    ↓
Auto-generate
```

### Normal Example

The instructor creates a template called **"Weekly Quiz"**:

```text
Questions per exam = 10
Shuffle = ON
```

For the next quiz, they select the template.

The configuration is automatically populated, and the system then selects 10 questions from that exam's current pool.

### Example with Mandatory Questions

The instructor applies **"Weekly Quiz"**:

```text
Questions per exam = 10
Shuffle = ON
```

For this particular exam, they mark:

```text
Q4 → Mandatory
Q12 → Mandatory
Q20 → Mandatory
```

The system generates:

```text
3 Mandatory + 7 Random = 10 Questions
```

The **template provided the rules**; the **Question Pool provided the mandatory questions**.

### Other Examples

```text
"Weekly Quiz"   → 10 questions
"Midterm"       → 30 questions
"Practice Quiz" → 5 questions
```

The same template can be used with completely different question banks because it stores configuration, not the questions themselves.

---

## Overall Mental Model

| Concept | Meaning |
|---|---|
| **Question Pool** | What questions are available? |
| **Manual Selection** | I choose the exact questions. |
| **Auto-Generate** | The system chooses the questions for me. |
| **Parameters** | These are the rules the system uses when choosing. |
| **Template** | Save those rules so I can reuse them. |
| **Generate Variants** | Take the constructed exam and create different student versions. |

---

## Recommended Workflow

```text
Question Pool
    ↓
Mark specific questions as Mandatory (optional)
    ↓
Manual Selection OR Auto-Generate
    ↓
If Auto-Generate:
Apply Template (optional)
    ↓
Generation Configuration / Parameters
    ↓
Auto-generate Exam
    ↓
Generate Variants
```
