# Param Computers — Student Exam Kiosk Client

> A secure, focused desktop examination client built with Electron, React, TypeScript, and Supabase. Used by students in computer institute laboratories for real-time typing speed/accuracy evaluations and sandboxed programming exams.

---

## Features

- 🖥️ **Locked Examination Kiosk**: Fullscreen Electron application preventing accidental desktop navigation during exams.
- ⌨️ **Real-Time Typing Examination**: Character-by-character live passage comparison (English & Marathi Devanagari), live WPM, accuracy %, elapsed timer, and debounced progress synchronization.
- 💻 **Monaco Code Editor**: VS Code-powered editor for programming evaluations (Python, JavaScript, C++, C, Java) with syntax highlighting and automatic countdown timers.
- 🔒 **Zero-Trust Bearer Token Architecture**: Students verify identity using their session code, admission number, and 6-digit bcrypt-hashed Exam PIN. No direct table read or write access is granted to anonymous clients; all interaction flows through cryptographically hashed one-time tokens and server-authoritative RPCs.
- ⚙️ **Automated Server Grading**: Programming submissions are routed through a sandboxed Supabase Edge Function integrating with Judge0; student scores are computed server-side without revealing hidden test cases.

---

## Prerequisites

Before launching the student kiosk, ensure you have:

- **Node.js**: v18.0.0 or higher ([Download Node.js](https://nodejs.org/))
- **npm**: v9.0.0 or higher
- **A Configured Supabase Backend**: Set up using the [`param-admissions`](https://github.com/YOUR_USERNAME/param-admissions) repository.

---

## Installation & Setup

### Step 1: Clone or Download

```bash
git clone https://github.com/YOUR_USERNAME/param-student-exam-client.git
cd param-student-exam-client
```

### Step 2: Install Dependencies

```bash
npm install
```

### Step 3: Configure Environment Variables

1. Copy the example configuration file:

   **Windows (PowerShell):**
   ```powershell
   Copy-Item .env.example .env
   ```

   **Mac / Linux / Bash:**
   ```bash
   cp .env.example .env
   ```

2. Open `.env` and fill in your Supabase project credentials (use the **same** Supabase project as your admissions admin dashboard):

   ```env
   VITE_SUPABASE_URL=https://your-project-ref.supabase.co
   VITE_SUPABASE_ANON_KEY=your-supabase-anon-key-here
   ```

> ⚠️ **Important**: Never commit `.env` to version control. The client only needs the public `anon` key. Never put the `service_role` key in this client.

---

## Running the Application

### Development Mode (Electron + Vite HMR)

To run the student kiosk locally:

```bash
npm run dev
```

### Browser Preview (Vite Only)

To test UI screens directly in a standard browser:

```bash
npm run dev:react
```
*Accessible at `http://localhost:5174`.*

---

## Packaging Standalone Installer

To build the standalone Windows installer (`.exe`) for laboratory computers:

```bash
# 1. Typecheck and build React bundle
npm run build:react

# 2. Package with electron-builder
npm run dist
```

The installer will be generated in `dist-installer/`.

---

## Student Exam Workflow

1. **Enter Exam Session**: The student enters the 6-character **Session Code** provided on the lab whiteboard, their institute **Admission Number**, and their personal **Exam PIN** (assigned by the instructor in the Admissions admin dashboard).
2. **Identity Verification**: The client invokes the `validate_and_join` RPC. Upon success, an in-memory session bearer token is issued.
3. **Examination In Progress**:
   - For **Typing Exams**: The student types the reference text. Progress and metrics are continuously autosaved via `save_exam_progress`.
   - For **Programming Exams**: The student writes code in the Monaco editor against problem requirements. Autosaves occur every 10 seconds.
4. **Final Submission**:
   - Typing exams are evaluated and submitted via `submit_exam`.
   - Programming exams call the `grade-submission` Supabase Edge Function to execute tests against Judge0 and record official grades.

---

## Troubleshooting

### "Invalid session code. Please verify and try again"
- Ensure an exam session is currently marked as **Active** or **Scheduled** in the admin dashboard.
- Double-check the 6-character session code.

### "Invalid student exam PIN"
- Have the instructor open the student's profile in the admissions app and click **Set / Reset Exam PIN** to verify or assign a new PIN.
- If the account was locked due to 5 failed attempts, the instructor can click **Unlock Account**.

### "Could not contact server. Check your connection"
- Ensure `.env` is properly populated with the correct `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
- Check local internet/intranet connectivity.

---

## License

This project does not currently have a public open-source license attached. All rights are reserved by the author.
