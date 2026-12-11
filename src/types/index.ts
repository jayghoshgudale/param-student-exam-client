export type SessionStatus = 'draft' | 'scheduled' | 'active' | 'completed' | 'cancelled';
export type ParticipantStatus = 'assigned' | 'in_progress' | 'submitted' | 'abandoned' | 'disqualified';

export interface ProgrammingTestCase {
  id: string;
  input: string;
  expected_output: string;
}

export interface TestResultItem {
  test_case: number;
  passed: boolean;
  input?: string;
  expected_output?: string;
  actual_output?: string;
  stdout?: string;
  stderr?: string | null;
  status?: string;
  time?: string;
  execution_time?: string | number;
  memory?: number;
  error?: string;
}

export interface ExamTemplateConfig {
  passage_id?: string;
  target_wpm?: number;
  target_accuracy?: number;
  language?: 'en' | 'mr';
  language_id?: number;
  language_name?: string;
  problem_statement?: string;
  starter_code?: string;
  sample_test_cases?: ProgrammingTestCase[];
  total_test_cases?: number;
  test_cases?: ProgrammingTestCase[];
  [key: string]: any;
}

export interface ExamTemplate {
  id: string;
  title: string;
  type: string;
  description: string | null;
  duration_minutes: number;
  passing_score: number | null;
  config: ExamTemplateConfig;
  created_at: string;
}

export interface Passage {
  id: string;
  title: string;
  content: string;
  language: 'en' | 'mr';
  difficulty: 'easy' | 'medium' | 'hard';
  created_at: string;
}

export interface ExamSession {
  id: string;
  session_code: string;
  template_id: string;
  batch_id: string | null;
  title: string;
  status: SessionStatus;
  scheduled_start: string | null;
  scheduled_end: string | null;
  actual_start: string | null;
  actual_end: string | null;
  created_at: string;
  exam_templates?: ExamTemplate;
}

export interface Student {
  id: string;
  admission_no: string;
  full_name: string;
  email?: string;
  phone?: string;
}

export interface ExamParticipant {
  id: string;
  session_id: string;
  student_id: string;
  status: ParticipantStatus;
  started_at: string | null;
  submitted_at: string | null;
  score: number | null;
  accuracy: number | null;
  wpm: number | null;
  submission_data: {
    typed_text?: string;
    progress_pct?: number;
    code?: string;
    test_cases_passed?: number;
    total_test_cases?: number;
    test_results?: TestResultItem[];
    graded_at?: string;
    [key: string]: any;
  };
  proctoring_logs?: any[];
  created_at?: string;
}
