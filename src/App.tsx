import React, { useState, useEffect, useRef } from 'react';
import { supabase } from './lib/supabaseClient';
import { ExamSession, Student, ExamParticipant } from './types';
import { TypingExamView } from './components/TypingExamView';
import { ProgrammingExamView } from './components/ProgrammingExamView';

export const App: React.FC = () => {
  const [pinChars, setPinChars] = useState<string[]>(['', '', '', '', '', '']);
  const [admissionNo, setAdmissionNo] = useState('');
  const [studentPin, setStudentPin] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const pinRefs = [
    useRef<HTMLInputElement>(null),
    useRef<HTMLInputElement>(null),
    useRef<HTMLInputElement>(null),
    useRef<HTMLInputElement>(null),
    useRef<HTMLInputElement>(null),
    useRef<HTMLInputElement>(null),
  ];

  // Derived sessionCode from PIN boxes
  const sessionCode = pinChars.join('').trim().toUpperCase();

  // Active Session State
  const [activeSession, setActiveSession] = useState<ExamSession | null>(null);
  const [currentStudent, setCurrentStudent] = useState<Student | null>(null);
  const [participant, setParticipant] = useState<ExamParticipant | null>(null);
  const [authToken, setAuthToken] = useState<string | null>(null);

  useEffect(() => {
    if (!activeSession || !participant) return;

    // Subscribe to Realtime updates on exam_sessions (for status changes like ended/cancelled)
    // Note: exam_participants Realtime won't fire for anon users since direct table access is
    // removed. The kiosk polls via get_my_exam_participant RPC if needed.
    const sessionChannel = supabase
      .channel(`session-${activeSession.id}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'exam_sessions',
          filter: `id=eq.${activeSession.id}`,
        },
        (payload) => {
          if (payload.new) {
            setActiveSession(payload.new as ExamSession);
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(sessionChannel);
    };
  }, [activeSession?.id, participant?.id]);

  const handlePinChange = (index: number, value: string) => {
    // Handle paste of multiple characters
    if (value.length > 1) {
      const cleanVal = value.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 6);
      const newPin = ['', '', '', '', '', ''];
      for (let i = 0; i < cleanVal.length; i++) {
        newPin[i] = cleanVal[i];
      }
      setPinChars(newPin);
      const nextFocus = Math.min(cleanVal.length, 5);
      pinRefs[nextFocus].current?.focus();
      return;
    }

    const char = value.toUpperCase();
    const newPin = [...pinChars];
    newPin[index] = char;
    setPinChars(newPin);

    if (char && index < 5) {
      pinRefs[index + 1].current?.focus();
    }
  };

  const handlePinKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !pinChars[index] && index > 0) {
      pinRefs[index - 1].current?.focus();
    }
  };

  const handleJoinSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sessionCode || !admissionNo.trim() || !studentPin.trim()) {
      setErrorMsg('Please enter Session Code, Admission Number, and Student Exam PIN.');
      return;
    }

    setLoading(true);
    setErrorMsg(null);

    try {
      // ── STEP 1: Call the SECURITY DEFINER RPC ──────────────────────────────
      const { data: rpcRows, error: rpcErr } = await supabase.rpc('validate_and_join', {
        p_session_code: sessionCode.trim().toUpperCase(),
        p_admission_no: admissionNo.trim(),
        p_student_pin: studentPin.trim(),
      });

      if (rpcErr) {
        console.error('[validate_and_join] RPC error:', rpcErr);
        throw new Error(rpcErr.message || 'Could not contact server. Check your connection and try again.');
      }

      const result = Array.isArray(rpcRows) ? rpcRows[0] : rpcRows;

      if (!result?.success) {
        throw new Error(result?.message || 'Could not join exam. Please check your details.');
      }

      const issuedToken = result.auth_token;
      if (!issuedToken) {
        throw new Error('Authentication token was not issued. Please contact your instructor.');
      }

      // ── STEP 2: Fetch full session + template details ──────────────────────
      const { data: sessData, error: sessErr } = await supabase
        .from('exam_sessions')
        .select('*, exam_templates(*)')
        .eq('id', result.session_id)
        .single();

      if (sessErr || !sessData) {
        throw new Error('Session found but could not load session details. Try again.');
      }

      // ── STEP 3: Fetch the participant row using the secure RPC ──────────────
      const { data: partData, error: partErr } = await supabase.rpc('get_my_exam_participant', {
        p_participant_id: result.participant_id,
        p_auth_token: issuedToken,
      });

      if (partErr || !partData || !partData.success) {
        throw new Error(partData?.message || partErr?.message || 'Joined session but could not load participant record. Try again.');
      }

      // The RPC returns participant fields flattened at the top level alongside 'success'.
      // Build a typed ExamParticipant from the response.
      const participantRecord: ExamParticipant = {
        id: partData.id,
        session_id: partData.session_id,
        student_id: partData.student_id,
        status: partData.status,
        started_at: partData.started_at ?? null,
        submitted_at: partData.submitted_at ?? null,
        score: partData.score ?? null,
        accuracy: partData.accuracy ?? null,
        wpm: partData.wpm ?? null,
        submission_data: partData.submission_data ?? {},
        proctoring_logs: partData.proctoring_logs ?? [],
        created_at: partData.created_at ?? new Date().toISOString(),
      };

      // ── STEP 4: Build a minimal Student object from RPC response only ──────
      const minimalStudent = {
        id: result.student_id as string,
        admission_no: admissionNo.trim(),
        full_name: result.student_name as string,
        email: null,
        phone: null,
      };

      setAuthToken(issuedToken);
      setActiveSession(sessData);
      setCurrentStudent(minimalStudent as any);
      setParticipant(participantRecord);
    } catch (err: any) {
      console.error('[handleJoinSession]', err);
      setErrorMsg(err.message || 'Could not join exam. Please check your details.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-background text-on-surface flex flex-col select-none font-sans antialiased">
      {!activeSession ? (
        /* ── LOGIN / JOIN EXAM — matches New-Student Login-exam system.html ── */
        <main className="min-h-screen w-full flex flex-col justify-center items-center p-4">
          <div className="bg-surface-container-lowest rounded-lg border border-outline-variant p-8 md:p-12 shadow-[0_4px_6px_-1px_rgb(0,0,0,0.1),0_2px_4px_-2px_rgb(0,0,0,0.1)] flex flex-col items-center w-full max-w-[480px]">
            {/* Brand Logo / Icon */}
            <div className="mb-8 w-16 h-16 rounded-md overflow-hidden bg-surface-container flex items-center justify-center border border-outline-variant">
              <span className="material-symbols-outlined text-[36px] text-primary" style={{ fontVariationSettings: "'FILL' 1" }}>
                assignment
              </span>
            </div>

            {/* Heading */}
            <h1 className="font-headline-md text-headline-md text-on-surface mb-2 text-center">
              Enter Exam Session
            </h1>
            <p className="font-body-md text-body-md text-on-surface-variant mb-8 text-center">
              Ask your instructor for the session code
            </p>

            <form onSubmit={handleJoinSession} className="w-full space-y-6">
              {/* Session Code PIN Inputs */}
              <div className="space-y-2">
                <label className="block font-title-sm text-title-sm text-on-surface text-center">
                  Session Code
                </label>
                <div className="flex justify-center items-center gap-2 sm:gap-3" id="pin-container">
                  {pinChars.map((char, index) => (
                    <React.Fragment key={index}>
                      {index === 3 && (
                        <div className="w-4 flex items-center justify-center">
                          <span className="block w-2 h-0.5 bg-outline-variant"></span>
                        </div>
                      )}
                      <input
                        ref={pinRefs[index]}
                        type="text"
                        maxLength={1}
                        value={char}
                        onChange={(e) => handlePinChange(index, e.target.value)}
                        onKeyDown={(e) => handlePinKeyDown(index, e)}
                        autoFocus={index === 0}
                        autoComplete="off"
                        spellCheck={false}
                        className="pin-input"
                      />
                    </React.Fragment>
                  ))}
                </div>
              </div>

              {/* Admission Number Input */}
              <div className="space-y-2">
                <label htmlFor="admission-number" className="block font-title-sm text-title-sm text-on-surface">
                  Admission Number
                </label>
                <input
                  id="admission-number"
                  type="text"
                  placeholder="e.g. STU-2023-001"
                  value={admissionNo}
                  onChange={(e) => setAdmissionNo(e.target.value)}
                  className="std-input"
                  required
                />
              </div>

              {/* Student Exam PIN Input */}
              <div className="space-y-2">
                <label htmlFor="student-pin" className="block font-title-sm text-title-sm text-on-surface">
                  Exam PIN
                </label>
                <input
                  id="student-pin"
                  type="password"
                  placeholder="Enter your exam PIN"
                  value={studentPin}
                  onChange={(e) => setStudentPin(e.target.value)}
                  className="std-input"
                  autoComplete="off"
                  required
                />
                <p className="font-body-sm text-body-sm text-on-surface-variant">
                  Your PIN is set by the instructor. Contact them if you haven't received it.
                </p>
              </div>

              {/* Error Message */}
              {errorMsg && (
                <div className="flex items-center gap-2 p-3 bg-error-container rounded-md" id="error-message">
                  <span className="material-symbols-outlined text-error text-[18px]">error</span>
                  <p className="font-body-sm text-body-sm text-error">{errorMsg}</p>
                </div>
              )}

              {/* Action Button */}
              <button
                type="submit"
                disabled={loading}
                className="w-full h-12 bg-primary-container text-on-primary font-title-sm text-title-sm rounded-md hover:bg-primary transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {loading ? (
                  <>
                    <span className="material-symbols-outlined animate-spin text-[18px]">progress_activity</span>
                    <span>Connecting...</span>
                  </>
                ) : (
                  <>
                    <span>Join Exam</span>
                    <span className="material-symbols-outlined text-[18px]">arrow_forward</span>
                  </>
                )}
              </button>
            </form>
          </div>

          {/* Support Footer */}
          <div className="mt-8 text-center">
            <p className="font-body-sm text-body-sm text-outline">
              Need assistance? <span className="text-primary hover:underline cursor-pointer">Contact Lab Support</span>
            </p>
          </div>
        </main>
      ) : (
        /* ── ACTIVE EXAM VIEW — TYPING vs PROGRAMMING ──────────────── */
        participant &&
        currentStudent &&
        authToken && (
          activeSession.exam_templates?.type === 'programming' ? (
            <ProgrammingExamView
              session={activeSession}
              participant={participant}
              student={currentStudent}
              authToken={authToken}
              onSubmitted={() => {
                console.log('Programming Exam submitted!');
              }}
            />
          ) : (
            <TypingExamView
              session={activeSession}
              participant={participant}
              student={currentStudent}
              authToken={authToken}
              onSubmitted={() => {
                console.log('Typing Exam submitted!');
              }}
            />
          )
        )
      )}
    </div>
  );
};
