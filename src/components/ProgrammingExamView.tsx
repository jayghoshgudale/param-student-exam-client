import React, { useState, useEffect, useRef } from 'react';
import Editor from '@monaco-editor/react';
import { supabase } from '../lib/supabaseClient';
import { ExamSession, Student, ExamParticipant } from '../types';

interface ProgrammingExamViewProps {
  session: ExamSession;
  participant: ExamParticipant;
  student: Student;
  authToken: string;
  onSubmitted?: () => void;
}

export const ProgrammingExamView: React.FC<ProgrammingExamViewProps> = ({
  session,
  participant,
  student,
  authToken,
  onSubmitted,
}) => {
  const config = session.exam_templates?.config || {};
  const problemStatement = config.problem_statement || 'Write a program to solve the given task.';
  const starterCode = config.starter_code || '# Write your solution here\n';
  const languageName = config.language_name || 'Python 3.12';
  const sampleTestCases = config.sample_test_cases || [];

  // Determine Monaco editor language string
  const getMonacoLang = (name: string) => {
    const lower = name.toLowerCase();
    if (lower.includes('python')) return 'python';
    if (lower.includes('javascript') || lower.includes('node')) return 'javascript';
    if (lower.includes('c++') || lower.includes('cpp')) return 'cpp';
    if (lower.includes('c (')) return 'c';
    if (lower.includes('java')) return 'java';
    return 'plaintext';
  };

  const monacoLang = getMonacoLang(languageName);

  const [code, setCode] = useState<string>(
    participant.submission_data?.code || starterCode
  );
  const [isSubmitted, setIsSubmitted] = useState<boolean>(
    participant.status === 'submitted'
  );
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [submissionResult, setSubmissionResult] = useState<any>(
    participant.submission_data?.test_results ? {
      score: participant.score,
      test_cases_passed: participant.submission_data.test_cases_passed,
      total_test_cases: participant.submission_data.total_test_cases,
      test_results: participant.submission_data.test_results,
    } : null
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Timer Countdown (minutes to seconds)
  const durationMins = session.exam_templates?.duration_minutes || 30;
  const [secondsRemaining, setSecondsRemaining] = useState<number>(durationMins * 60);

  useEffect(() => {
    if (isSubmitted) return;

    // Calculate initial remaining seconds based on participant started_at
    const startMs = participant.started_at
      ? new Date(participant.started_at).getTime()
      : Date.now();
    const elapsedSecs = Math.floor((Date.now() - startMs) / 1000);
    const totalSecs = durationMins * 60;
    const initialRem = Math.max(0, totalSecs - elapsedSecs);
    setSecondsRemaining(initialRem);

    const timer = setInterval(() => {
      setSecondsRemaining((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          // Auto submit when time runs out
          handleAutoSubmit();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [isSubmitted, durationMins, participant.started_at]);

  // Periodic autosave via secure save_exam_progress RPC (every 10 seconds)
  const codeRef = useRef(code);
  codeRef.current = code;

  useEffect(() => {
    if (isSubmitted) return;

    const interval = setInterval(async () => {
      try {
        await supabase.rpc('save_exam_progress', {
          p_participant_id: participant.id,
          p_auth_token: authToken,
          p_submission_data: {
            ...participant.submission_data,
            code: codeRef.current,
          },
        });
      } catch (err) {
        console.error('Autosave error:', err);
      }
    }, 10000);

    return () => clearInterval(interval);
  }, [isSubmitted, participant.id, authToken]);

  const handleAutoSubmit = () => {
    if (!isSubmitted && !submitting) {
      handleSubmitCode();
    }
  };

  const handleSubmitCode = async () => {
    setSubmitting(true);
    setErrorMsg(null);

    try {
      // 1. Invoke Edge Function for automated Judge0 grading
      // The Edge Function requires participant_id, auth_token, and code.
      const { data, error } = await supabase.functions.invoke('grade-submission', {
        body: {
          participant_id: participant.id,
          auth_token: authToken,
          code: code,
        },
      });

      if (error) {
        throw new Error(error.message || 'Failed to trigger submission evaluation.');
      }

      if (!data?.success) {
        throw new Error(data?.error || 'Grading process failed. Please try again.');
      }

      setSubmissionResult(data);
      setIsSubmitted(true);
      if (onSubmitted) onSubmitted();
    } catch (err: any) {
      console.error('[handleSubmitCode]', err);
      setErrorMsg(err.message || 'Submission error. Check your code and connection.');
    } finally {
      setSubmitting(false);
    }
  };

  const formatTimer = (totalSeconds: number) => {
    const mins = Math.floor(totalSeconds / 60);
    const secs = totalSeconds % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  };

  return (
    <div className="h-screen w-screen flex flex-col bg-[#0f172a] text-slate-100 font-sans select-none overflow-hidden">
      {/* ── Top Header Navigation ──────────────────────────────────────────────── */}
      <header className="h-16 bg-[#1e293b] border-b border-slate-700/60 px-6 flex items-center justify-between shrink-0 shadow-md">
        {/* Left Title & Metadata */}
        <div className="flex items-center gap-4">
          <div className="w-10 h-10 rounded-lg bg-indigo-500/10 border border-indigo-500/30 flex items-center justify-center text-indigo-400 font-mono font-bold">
            <span className="material-symbols-outlined text-[24px]">terminal</span>
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="font-bold text-base text-slate-100">{session.title}</h1>
              <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 uppercase">
                {languageName}
              </span>
            </div>
            <p className="text-xs text-slate-400">
              Student: <strong className="text-slate-200">{student.full_name}</strong> ({student.admission_no})
            </p>
          </div>
        </div>

        {/* Center Timer */}
        <div className="flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0f172a] border border-slate-700 font-mono">
          <span className="material-symbols-outlined text-amber-400 text-[20px] animate-pulse">timer</span>
          <span className="text-xs text-slate-400 uppercase font-semibold">Time Remaining:</span>
          <span className={`text-base font-bold ${secondsRemaining < 300 ? 'text-rose-400 animate-bounce' : 'text-emerald-400'}`}>
            {formatTimer(secondsRemaining)}
          </span>
        </div>

        {/* Right Action Button */}
        <div>
          {isSubmitted ? (
            <div className="flex items-center gap-2 px-4 py-2 bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 rounded-lg font-bold text-sm">
              <span className="material-symbols-outlined text-[18px]">check_circle</span>
              <span>Submitted</span>
            </div>
          ) : (
            <button
              onClick={handleSubmitCode}
              disabled={submitting}
              className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-bold text-sm rounded-lg transition-colors shadow-lg shadow-indigo-600/30 flex items-center gap-2 cursor-pointer"
            >
              {submitting ? (
                <>
                  <span className="material-symbols-outlined animate-spin text-[18px]">sync</span>
                  <span>Executing & Grading...</span>
                </>
              ) : (
                <>
                  <span className="material-symbols-outlined text-[18px]">play_arrow</span>
                  <span>Submit & Run Tests</span>
                </>
              )}
            </button>
          )}
        </div>
      </header>

      {/* ── Main Split View ─────────────────────────────────────────────────── */}
      <div className="flex-1 flex overflow-hidden">
        {/* Left Panel: Problem Statement & Test Cases */}
        <div className="w-1/2 bg-[#1e293b]/40 border-r border-slate-700/60 p-6 overflow-y-auto space-y-6">
          {/* Problem Statement Card */}
          <div className="bg-[#1e293b] border border-slate-700/80 rounded-xl p-5 shadow-sm space-y-3">
            <h2 className="text-lg font-bold text-slate-100 flex items-center gap-2">
              <span className="material-symbols-outlined text-indigo-400">description</span>
              <span>Problem Statement</span>
            </h2>
            <div className="text-sm text-slate-300 leading-relaxed font-sans whitespace-pre-wrap">
              {problemStatement}
            </div>
          </div>

          {/* Test Cases Overview */}
          <div className="space-y-3">
            <h3 className="text-sm font-bold text-slate-200 uppercase tracking-wider flex items-center gap-2">
              <span className="material-symbols-outlined text-slate-400 text-[18px]">checklist</span>
              <span>Sample Test Cases ({sampleTestCases.length})</span>
            </h3>

            {sampleTestCases.length === 0 ? (
              <div className="bg-[#1e293b] border border-slate-700/80 rounded-xl p-4 text-xs text-slate-400">
                Hidden grading test cases will be evaluated server-side upon submission.
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3">
                {sampleTestCases.map((tc, idx) => (
                  <div key={tc.id || idx} className="bg-[#1e293b] border border-slate-700/80 rounded-xl p-4 space-y-2">
                    <div className="text-xs font-bold text-indigo-300 font-mono">
                      Sample Test Case #{idx + 1}
                    </div>
                    <div className="grid grid-cols-2 gap-3 text-xs font-mono">
                      <div>
                        <span className="text-slate-400 block mb-1">Standard Input:</span>
                        <pre className="bg-[#0f172a] p-2.5 rounded border border-slate-800 text-slate-200 overflow-x-auto min-h-[38px]">
                          {tc.input || '(empty input)'}
                        </pre>
                      </div>
                      <div>
                        <span className="text-slate-400 block mb-1">Expected Output:</span>
                        <pre className="bg-[#0f172a] p-2.5 rounded border border-slate-800 text-emerald-300 overflow-x-auto min-h-[38px]">
                          {tc.expected_output}
                        </pre>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right Panel: Monaco Code Editor */}
        <div className="w-1/2 flex flex-col bg-[#0f172a]">
          {/* Editor Sub-Header */}
          <div className="h-10 bg-[#1e293b] border-b border-slate-700/60 px-4 flex items-center justify-between text-xs text-slate-400 font-mono">
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-[16px] text-slate-400">code</span>
              <span>solution.{monacoLang === 'python' ? 'py' : monacoLang === 'javascript' ? 'js' : monacoLang === 'cpp' ? 'cpp' : 'txt'}</span>
            </div>
            <div className="flex items-center gap-3">
              <span className="text-emerald-400 flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping"></span>
                Autosave Enabled
              </span>
            </div>
          </div>

          {/* Monaco Editor Container */}
          <div className="flex-1 relative">
            <Editor
              height="100%"
              language={monacoLang}
              theme="vs-dark"
              value={code}
              onChange={(value) => setCode(value || '')}
              options={{
                readOnly: isSubmitted || submitting,
                fontSize: 14,
                fontFamily: "'JetBrains Mono', 'Fira Code', monospace",
                minimap: { enabled: false },
                scrollBeyondLastLine: false,
                automaticLayout: true,
                tabSize: 4,
                wordWrap: 'on',
                lineNumbersMinChars: 3,
              }}
            />
          </div>

          {/* Footer Error Notice */}
          {errorMsg && (
            <div className="p-3 bg-rose-500/10 border-t border-rose-500/30 text-rose-400 text-xs font-mono flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-[16px]">warning</span>
                <span>{errorMsg}</span>
              </div>
              <button onClick={() => setErrorMsg(null)} className="text-slate-400 hover:text-slate-200">
                Dismiss
              </button>
            </div>
          )}
        </div>
      </div>

      {/* ── Submission Results Modal Overlay ─────────────────────────────────────── */}
      {isSubmitted && submissionResult && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-6">
          <div className="bg-[#1e293b] border border-slate-700 max-w-2xl w-full rounded-2xl p-6 space-y-6 shadow-2xl animate-in fade-in zoom-in-95 duration-200">
            {/* Header */}
            <div className="text-center space-y-2">
              <div className="w-16 h-16 rounded-full bg-indigo-500/20 text-indigo-400 border border-indigo-500/40 flex items-center justify-center mx-auto mb-2">
                <span className="material-symbols-outlined text-[36px]">workspace_premium</span>
              </div>
              <h2 className="text-2xl font-bold text-slate-100">Exam Submission Graded</h2>
              <p className="text-sm text-slate-400">
                Your code was evaluated against all automated server-side test cases via Judge0.
              </p>
            </div>

            {/* Score Metrics */}
            <div className="grid grid-cols-2 gap-4 p-4 rounded-xl bg-[#0f172a] border border-slate-800 text-center font-mono">
              <div>
                <span className="text-xs text-slate-400 uppercase font-sans">Final Score</span>
                <div className="text-3xl font-bold text-indigo-400 mt-1">
                  {submissionResult.score ?? participant.score ?? 0}%
                </div>
              </div>
              <div>
                <span className="text-xs text-slate-400 uppercase font-sans">Test Cases Passed</span>
                <div className="text-3xl font-bold text-emerald-400 mt-1">
                  {submissionResult.passed_test_cases ?? submissionResult.test_cases_passed ?? 0} / {submissionResult.total_test_cases ?? config.total_test_cases ?? sampleTestCases.length}
                </div>
              </div>
            </div>

            {/* Test Results Breakdown */}
            {(submissionResult.results || submissionResult.test_results) && (
              <div className="space-y-3">
                <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider">Test Case Results</h4>
                <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                  {(submissionResult.results || submissionResult.test_results).map((tr: any, idx: number) => (
                    <div
                      key={idx}
                      className={`p-3 rounded-lg border text-xs font-mono flex items-center justify-between ${
                        tr.passed
                          ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                          : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <span className="material-symbols-outlined text-[16px]">
                          {tr.passed ? 'check_circle' : 'cancel'}
                        </span>
                        <span>Test Case #{tr.test_case}</span>
                      </div>
                      <div className="flex items-center gap-4">
                        <span>Expected: {tr.expected_output}</span>
                        <span className="font-bold">{tr.passed ? 'PASSED' : 'FAILED'}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Close / Return Button */}
            <div className="pt-2">
              <button
                onClick={() => window.location.reload()}
                className="w-full py-3 bg-indigo-600 hover:bg-indigo-500 text-white font-bold rounded-xl transition-colors shadow-lg cursor-pointer"
              >
                Return to Login Screen
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
