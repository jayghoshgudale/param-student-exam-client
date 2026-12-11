import React, { useState, useEffect, useRef, useCallback } from 'react';
import { supabase } from '../lib/supabaseClient';
import { ExamSession, ExamParticipant, Student, Passage } from '../types';

interface TypingExamViewProps {
  session: ExamSession;
  participant: ExamParticipant;
  student: Student;
  authToken: string;
  onSubmitted: () => void;
}

export const TypingExamView: React.FC<TypingExamViewProps> = ({
  session,
  participant,
  student,
  authToken,
  onSubmitted,
}) => {
  const [passage, setPassage] = useState<Passage | null>(null);
  const [loadingPassage, setLoadingPassage] = useState(true);
  const [typedText, setTypedText] = useState<string>(participant.submission_data?.typed_text || '');
  const [isStarted, setIsStarted] = useState<boolean>(!!participant.started_at);
  const [isSubmitted, setIsSubmitted] = useState<boolean>(participant.status === 'submitted');
  const [submitting, setSubmitting] = useState<boolean>(false);

  // Timer & Realtime Stats
  const durationMinutes = session.exam_templates?.duration_minutes || 10;
  const targetWpm = session.exam_templates?.config?.target_wpm || 30;
  const targetAccuracy = session.exam_templates?.config?.target_accuracy || 90;

  const [timeLeft, setTimeLeft] = useState<number>(durationMinutes * 60);
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(0);
  const [wpm, setWpm] = useState<number>(participant.wpm || 0);
  const [accuracy, setAccuracy] = useState<number>(participant.accuracy || 100);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const autosaveTimerRef = useRef<any>(null);

  // 1. Fetch Passage
  useEffect(() => {
    fetchPassage();
  }, [session]);

  const fetchPassage = async () => {
    setLoadingPassage(true);
    try {
      const passageId = session.exam_templates?.config?.passage_id;
      let query = supabase.from('passages').select('*');

      if (passageId) {
        query = query.eq('id', passageId);
      }

      const { data, error } = await query.limit(1);

      if (error) throw error;
      if (data && data.length > 0) {
        setPassage(data[0]);
      } else {
        // Fallback default passage
        setPassage({
          id: 'default',
          title: 'Speed Evaluation Sample',
          content:
            'Param Computers Admissions & Examination Portal provides seamless evaluation for typing speed and accuracy. Practice daily to improve typing efficiency and precision.',
          language: 'en',
          difficulty: 'easy',
          created_at: new Date().toISOString(),
        });
      }
    } catch (err) {
      console.error('Error fetching passage:', err);
    } finally {
      setLoadingPassage(false);
    }
  };

  // 2. Metrics Calculation
  const calculateMetrics = useCallback(
    (currentTyped: string, currentElapsedSec: number) => {
      if (!passage) return { calculatedWpm: 0, calculatedAccuracy: 100 };

      const passageChars = passage.content.split('');
      const typedChars = currentTyped.split('');

      let correctCount = 0;
      typedChars.forEach((ch, idx) => {
        if (idx < passageChars.length && ch === passageChars[idx]) {
          correctCount++;
        }
      });

      const totalTyped = typedChars.length;
      const acc = totalTyped > 0 ? Math.round((correctCount / totalTyped) * 100) : 100;

      // Standard WPM = (Words typed correctly) / elapsedMinutes, where 1 word = 5 chars
      const elapsedMins = Math.max(currentElapsedSec / 60, 1 / 60);
      const calculatedWpm = Math.round(correctCount / 5 / elapsedMins);

      return { calculatedWpm, calculatedAccuracy: acc };
    },
    [passage]
  );

  // 3. Timer Countdown
  useEffect(() => {
    if (!isStarted || isSubmitted) return;

    const timer = setInterval(() => {
      setTimeLeft((prevTime) => {
        if (prevTime <= 1) {
          clearInterval(timer);
          handleFinalSubmit(); // Auto-submit when time reaches zero
          return 0;
        }
        return prevTime - 1;
      });

      setElapsedSeconds((prev) => prev + 1);
    }, 1000);

    return () => clearInterval(timer);
  }, [isStarted, isSubmitted]);

  // Recalculate metrics on typed text or timer update
  useEffect(() => {
    if (isStarted && !isSubmitted) {
      const { calculatedWpm, calculatedAccuracy } = calculateMetrics(typedText, elapsedSeconds);
      setWpm(calculatedWpm);
      setAccuracy(calculatedAccuracy);
    }
  }, [typedText, elapsedSeconds, isStarted, isSubmitted, calculateMetrics]);

  // 4. Autosave logic (Debounced) — uses secure save_exam_progress RPC
  const triggerAutosave = useCallback(
    async (text: string, currentWpm: number, currentAcc: number) => {
      if (!participant || isSubmitted) return;

      const progressPct = passage ? Math.min(100, Math.round((text.length / passage.content.length) * 100)) : 0;

      try {
        await supabase.rpc('save_exam_progress', {
          p_participant_id: participant.id,
          p_auth_token: authToken,
          p_wpm: currentWpm,
          p_accuracy: currentAcc,
          p_submission_data: {
            typed_text: text,
            progress_pct: progressPct,
            last_autosave: new Date().toISOString(),
          },
        });
      } catch (err) {
        console.warn('Autosave warning:', err);
      }
    },
    [participant, passage, isSubmitted, authToken]
  );

  const handleInputChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    if (isSubmitted) return;

    if (!isStarted) {
      setIsStarted(true);
      // Mark started via RPC — fire and forget, don't block UI
      supabase.rpc('save_exam_progress', {
        p_participant_id: participant.id,
        p_auth_token: authToken,
        p_submission_data: { started: true },
      }).then(() => {});
    }

    const val = e.target.value;
    setTypedText(val);

    // Schedule debounced autosave
    if (autosaveTimerRef.current) clearTimeout(autosaveTimerRef.current);
    autosaveTimerRef.current = setTimeout(() => {
      const { calculatedWpm, calculatedAccuracy } = calculateMetrics(val, elapsedSeconds);
      triggerAutosave(val, calculatedWpm, calculatedAccuracy);
    }, 2000);
  };

  // 5. Final Submit Handler — uses secure submit_exam RPC
  const handleFinalSubmit = async () => {
    if (isSubmitted || submitting) return;

    setSubmitting(true);
    try {
      const { calculatedWpm, calculatedAccuracy } = calculateMetrics(typedText, elapsedSeconds);
      const progressPct = passage
        ? Math.min(100, Math.round((typedText.length / passage.content.length) * 100))
        : 100;

      const { data: rpcData, error } = await supabase.rpc('submit_exam', {
        p_participant_id: participant.id,
        p_auth_token: authToken,
        p_score: null,
        p_wpm: calculatedWpm,
        p_accuracy: calculatedAccuracy,
        p_submission_data: {
          typed_text: typedText,
          progress_pct: progressPct,
          time_taken_seconds: elapsedSeconds,
        },
      });

      if (error) throw error;
      if (!rpcData?.success) throw new Error(rpcData?.message || 'Submission failed.');

      // Update local wpm/accuracy from server-authoritative response
      setWpm(rpcData.score ?? calculatedWpm);
      setAccuracy(calculatedAccuracy);
      setIsSubmitted(true);
      onSubmitted();
    } catch (err: any) {
      console.error('Submission error:', err);
      alert(`Failed to submit exam: ${err.message}`);
    } finally {
      setSubmitting(false);
    }
  };

  const formatTime = (secs: number) => {
    const mins = Math.floor(secs / 60);
    const remainingSecs = secs % 60;
    return `${mins.toString().padStart(2, '0')}:${remainingSecs.toString().padStart(2, '0')}`;
  };

  const passageContent = passage?.content || '';
  const isMarathi = passage?.language === 'mr';
  const progressPct = passageContent
    ? Math.min(100, Math.round((typedText.length / passageContent.length) * 100))
    : 0;

  if (loadingPassage) {
    return (
      <div className="flex-1 flex items-center justify-center p-12 text-on-surface-variant">
        <span className="material-symbols-outlined animate-spin text-[32px] text-primary mr-3">
          progress_activity
        </span>
        <span className="font-body-md text-body-md">Loading reference passage...</span>
      </div>
    );
  }

  // Render Submitted Results View — styled per design.md light tokens
  if (isSubmitted) {
    const passed = wpm >= targetWpm && accuracy >= targetAccuracy;

    return (
      <div className="min-h-screen w-full bg-background flex items-center justify-center p-6">
        <div className="bg-surface-container-lowest border border-outline-variant rounded-lg p-8 md:p-10 shadow-sm max-w-[600px] w-full space-y-6 text-center">
          <div
            className={`w-16 h-16 rounded-full flex items-center justify-center mx-auto border ${
              passed
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-600'
                : 'bg-amber-500/10 border-amber-500/30 text-amber-600'
            }`}
          >
            <span className="material-symbols-outlined text-[36px]">
              {passed ? 'verified' : 'analytics'}
            </span>
          </div>

          <div className="space-y-1">
            <span
              className={`inline-block px-3 py-1 rounded-full text-label-caps font-label-caps uppercase border ${
                passed
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700'
                  : 'bg-rose-500/10 border-rose-500/30 text-rose-700'
              }`}
            >
              {passed ? 'Exam Passed' : 'Assessment Completed'}
            </span>

            <h2 className="font-headline-md text-headline-md text-on-surface font-semibold pt-2">
              Typing Test Results
            </h2>
            <p className="font-body-sm text-body-sm text-on-surface-variant">
              Student: <strong className="text-on-surface">{student.full_name}</strong> ({student.admission_no})
            </p>
          </div>

          {/* Results Metrics Grid */}
          <div className="grid grid-cols-3 gap-4 bg-surface-container-low p-5 rounded-lg border border-outline-variant">
            <div>
              <div className="font-label-caps text-label-caps text-on-surface-variant uppercase">Speed</div>
              <div className="font-data-mono text-display-lg font-semibold text-primary mt-1">{wpm} <span className="font-body-sm text-body-sm font-normal">WPM</span></div>
              <div className="font-body-sm text-[11px] text-on-surface-variant mt-1">Target: {targetWpm} WPM</div>
            </div>

            <div>
              <div className="font-label-caps text-label-caps text-on-surface-variant uppercase">Accuracy</div>
              <div className="font-data-mono text-display-lg font-semibold text-emerald-600 mt-1">{accuracy}<span className="font-body-sm text-body-sm font-normal">%</span></div>
              <div className="font-body-sm text-[11px] text-on-surface-variant mt-1">Target: {targetAccuracy}%</div>
            </div>

            <div>
              <div className="font-label-caps text-label-caps text-on-surface-variant uppercase">Time Taken</div>
              <div className="font-data-mono text-display-lg font-semibold text-on-surface mt-1">
                {formatTime(elapsedSeconds)}
              </div>
              <div className="font-body-sm text-[11px] text-on-surface-variant mt-1">Max: {durationMinutes} Mins</div>
            </div>
          </div>

          <p className="font-body-sm text-body-sm text-on-surface-variant">
            Your results have been recorded and saved to the examination server.
          </p>
        </div>
      </div>
    );
  }

  // Render Split-Panel Kiosk Typing Interface matching Stitch `new typing exam.html`
  return (
    <div className="min-h-screen w-full bg-background text-on-surface font-sans flex flex-col select-none">
      {/* Top Header Bar — matching new typing exam.html */}
      <header className="fixed top-0 w-full bg-background border-b border-surface-container-high z-10 h-20 px-6 lg:px-8 max-w-[1440px] left-0 right-0 mx-auto flex justify-between items-center">
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-primary text-[28px]" style={{ fontVariationSettings: "'FILL' 1" }}>
              assignment
            </span>
            <span className="font-headline-md text-headline-md text-on-surface font-semibold tracking-tight">
              ExamFocus
            </span>
          </div>
          <span className="text-surface-container-highest font-light">|</span>
          <span className="font-title-sm text-title-sm text-on-surface-variant">
            Typing Test — {isMarathi ? 'Marathi' : 'English'}
          </span>
        </div>

        {/* Timer Badge */}
        <div className="bg-surface-container-lowest border border-surface-container-high rounded px-4 py-2 flex items-center gap-2 shadow-[0_1px_2px_rgba(0,0,0,0.05)]">
          <span className="material-symbols-outlined text-primary-container text-[20px]" style={{ fontVariationSettings: "'FILL' 1" }}>
            timer
          </span>
          <span className="font-data-mono text-data-mono text-primary font-medium tracking-wider">
            {formatTime(timeLeft)}
          </span>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 mt-20 p-6 lg:p-8 flex flex-col max-w-[1440px] mx-auto w-full h-[calc(100vh-80px)]">
        <div className="flex-1 flex flex-col md:flex-row gap-6 min-h-0">
          {/* Left Panel: User Input */}
          <div className="flex-1 flex flex-col bg-surface-container-lowest border border-surface-container-high rounded-lg shadow-[0_1px_2px_rgba(0,0,0,0.05)] overflow-hidden">
            <div className="bg-surface-container-low px-4 py-3 border-b border-surface-container-high flex justify-between items-center">
              <span className="font-label-caps text-label-caps text-on-surface-variant uppercase tracking-wider">
                Your Typing Area
              </span>
              <span className="font-body-sm text-body-sm text-on-surface-variant">
                {student.full_name} ({student.admission_no})
              </span>
            </div>
            <div className="flex-1 p-4 relative">
              <textarea
                ref={textareaRef}
                value={typedText}
                onChange={handleInputChange}
                placeholder={isMarathi ? 'येथे टाइप करणे सुरू करा...' : 'Start typing here...'}
                lang={isMarathi ? 'mr' : 'en'}
                disabled={isSubmitted || submitting}
                spellCheck={false}
                autoFocus
                className="w-full h-full resize-none border-none focus:ring-0 p-0 font-data-mono text-data-mono text-on-background bg-transparent focus:outline-none leading-relaxed"
              />
            </div>
          </div>

          {/* Right Panel: Reference Passage with Highlighting */}
          <div className="flex-1 flex flex-col bg-surface-container-lowest border border-surface-container-high rounded-lg shadow-[0_1px_2px_rgba(0,0,0,0.05)] overflow-hidden">
            <div className="bg-surface-container-low px-4 py-3 border-b border-surface-container-high flex justify-between items-center">
              <span className="font-label-caps text-label-caps text-on-surface-variant uppercase tracking-wider">
                Reference Passage
              </span>
              <span className="font-body-sm text-body-sm text-on-surface-variant">
                {passage?.title || 'Standard Test'}
              </span>
            </div>
            <div
              lang={isMarathi ? 'mr' : 'en'}
              className="flex-1 p-4 overflow-y-auto font-data-mono text-data-mono text-on-surface-variant leading-relaxed whitespace-pre-wrap"
            >
              {passageContent.split('').map((char, index) => {
                let charStyle = 'text-on-surface-variant/50'; // Untyped
                if (index < typedText.length) {
                  if (typedText[index] === char) {
                    charStyle = 'text-primary font-semibold bg-primary/10'; // Correct
                  } else {
                    charStyle = 'text-error font-semibold underline decoration-error bg-error-container/40'; // Incorrect
                  }
                } else if (index === typedText.length) {
                  charStyle = 'bg-primary-container text-on-primary animate-pulse'; // Current cursor
                }

                return (
                  <span key={index} className={`transition-colors duration-75 ${charStyle}`}>
                    {char}
                  </span>
                );
              })}
            </div>
          </div>
        </div>

        {/* Bottom Bar: Real-time Stats & Action */}
        <footer className="mt-6 flex flex-col sm:flex-row items-center justify-between gap-4 bg-surface-container-lowest border border-surface-container-high p-4 rounded-lg shadow-[0_1px_2px_rgba(0,0,0,0.05)] shrink-0">
          <div className="flex items-center gap-8 w-full sm:w-auto justify-around sm:justify-start">
            {/* Speed WPM */}
            <div>
              <div className="font-label-caps text-label-caps text-on-surface-variant uppercase tracking-wider">
                Gross Speed
              </div>
              <div className="flex items-baseline gap-1 mt-0.5">
                <span className="font-display-lg text-display-lg text-on-surface font-semibold">{wpm}</span>
                <span className="font-body-sm text-body-sm text-on-surface-variant font-normal">WPM</span>
              </div>
            </div>

            <div className="w-px h-10 bg-surface-container-highest hidden sm:block"></div>

            {/* Accuracy */}
            <div>
              <div className="font-label-caps text-label-caps text-on-surface-variant uppercase tracking-wider">
                Accuracy
              </div>
              <div className="flex items-baseline gap-1 mt-0.5">
                <span className="font-display-lg text-display-lg text-on-surface font-semibold">{accuracy}</span>
                <span className="font-body-sm text-body-sm text-on-surface-variant font-normal">%</span>
              </div>
            </div>

            <div className="w-px h-10 bg-surface-container-highest hidden sm:block"></div>

            {/* Progress */}
            <div>
              <div className="font-label-caps text-label-caps text-on-surface-variant uppercase tracking-wider">
                Progress
              </div>
              <div className="flex items-center gap-3 mt-2">
                <div className="w-24 h-1.5 bg-surface-container-highest rounded-full overflow-hidden">
                  <div className="h-full bg-primary-container rounded-full transition-all duration-300" style={{ width: `${progressPct}%` }} />
                </div>
                <span className="font-body-sm text-body-sm text-on-surface font-medium">{progressPct}%</span>
              </div>
            </div>
          </div>

          {/* Action Button */}
          <button
            onClick={handleFinalSubmit}
            disabled={submitting || !isStarted}
            className="w-full sm:w-auto bg-primary-container text-on-primary font-title-sm text-title-sm px-6 py-2 rounded-lg hover:bg-primary transition-colors flex items-center justify-center gap-2 h-10 whitespace-nowrap cursor-pointer disabled:opacity-50"
          >
            <span>{submitting ? 'Submitting...' : 'Submit Exam'}</span>
            <span className="material-symbols-outlined text-[18px]">check_circle</span>
          </button>
        </footer>
      </main>
    </div>
  );
};
