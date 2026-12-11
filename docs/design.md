# Student Exam Client — Design System Pointer & Delta

This project directly reuses the color, typography, and shape tokens defined in the Admissions platform source of truth:
👉 `param-admissions/docs/design.md`

Refer to `param-admissions/docs/design.md` for full token definitions (`:root` color tokens, typography scales, shape/elevation standards, and error state guidelines).

---

## Kiosk Layout & Delta Patterns

While sharing the same visual identity and token values as the Admissions app, the Student Exam Client operates in a **fullscreen kiosk environment**. The differences and kiosk-specific patterns are documented below:

### 1. Fullscreen Kiosk Layout (No Sidebar)
* **Login View**: Centered card layout (`max-w-[480px]`) on a full-screen light background (`var(--background)`). Uses standard 8px rounded corners (`rounded-lg`), 1px borders (`border-outline-variant`), and primary container buttons (`bg-primary-container`).
* **Kiosk Header Bar**: Replaces the admin sidebar with a fixed top header (`h-20`, `border-b border-surface-container-high`) displaying the app brand (`ExamFocus`), current subject title, and a dedicated timer badge (`bg-surface-container-lowest border border-surface-container-high rounded px-4 py-2`).

### 2. Split-Panel Typing Exam Pattern
* **Dual Cards**: Two equal-width, side-by-side cards (`flex-1 bg-surface-container-lowest border border-surface-container-high rounded-lg`).
* **Header Strips**: Each panel features a `bg-surface-container-low` header bar with uppercase tracking labels (`font-label-caps`).
* **Monospace Text**: Both the typing textarea and the reference passage render in `font-data-mono` (`JetBrains Mono`, `13px / 20px leading-relaxed`) for consistent character alignment.
* **Character Highlighting**:
  * **Correct**: `text-primary font-semibold bg-primary/10`
  * **Incorrect**: `text-error font-semibold underline decoration-error bg-error-container/40`
  * **Untyped**: `text-on-surface-variant/50`
  * **Current Position**: `bg-primary-container text-on-primary animate-pulse`

### 3. Stat-Card Metrics Footer
* **Stats Footer**: Fixed bottom panel containing real-time performance indicators (`Gross Speed`, `Accuracy`, `Progress`) formatted with the same typography scale as admin stat cards (`font-label-caps` for labels, `font-display-lg` for numeric values, and `font-body-sm` for unit labels).

---

## Screen Coverage Status

* [x] **Student Login Screen** (`App.tsx`) — Light kiosk card, PIN inputs, std-input, primary button.
* [x] **Typing Exam View** (`TypingExamView.tsx`) — Kiosk header, split-panel typing area, real-time stats footer.
* [x] **Exam Results Summary** (`TypingExamView.tsx`) — Centered result card with pass/fail badges and score metrics.
* [ ] **Theory (MCQ) View** — Planned for Phase 9.
* [ ] **Practical (File Submission) View** — Planned for Phase 9.
