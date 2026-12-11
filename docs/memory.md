# Student Exam Client — Memory Log

## Phase 8 (Completed)
- Built `TypingExamView.tsx` with live WPM/Accuracy metrics, countdown timer, autosave, auto-submit.
- Built login/join screen in `App.tsx` with session code + admission number flow.
- Realtime subscription on `exams.exam_sessions` and `exams.exam_participants` connected.

## Phase 9 — Restyle to Stitch Design (Completed: 2026-08-26)
Files changed:
- `docs/design.md` — **NEW**: Source of truth for all Stitch tokens (colors, typography, spacing, components) extracted from `Student Login-exam system.html` and `typing exam.html`.
- `tailwind.config.js` — Added full Stitch color palette, fontSize scale (`text-headline-md`, `text-label-code`, etc.), spacing tokens (`px-inline-padding`, `max-w-container-max-width`), and fontFamily aliases.
- `src/index.css` — Rewrote custom CSS classes: `.pin-input` (64×64px, JetBrains Mono), `.std-input` (Inter, 20px), `.btn-hero` (64px height, Inter 24px). Added `::selection` styling and full-height html/body/#root reset.
- `src/App.tsx` — Rebuilt login screen to match `Student Login-exam system.html` exactly: `max-w-[800px]` card, 6 discrete PIN boxes (maxLength=1 each), Stitch token classes on all labels/headings/buttons.
- `src/components/TypingExamView.tsx` — Rebuilt typing exam screen to match `typing exam.html` exactly: header uses `text-headline-md font-headline-md`, timer uses `font-headline-md font-bold`, textarea/passage use `font-label-code`, footer metrics use `text-helper-text font-helper-text`, spacing uses `px-inline-padding` and `max-w-container-max-width` tokens.
- `index.html` — Removed old hardcoded `bg-slate-950` body class (now set by React tree).

## Screens still needing reference images
| Screen | Status |
| --- | --- |
| Join Exam / Login | ✅ Restyled to Stitch spec |
| Typing Exam Interface | ✅ Restyled to Stitch spec |
| Results / Submitted View | ⚠️ No reference image provided — styled consistently with dark theme but not from Stitch reference |

## Architectural Notes
- **Two-step fetch pattern** applies here too: any cross-schema relational queries (exams → public) must avoid nested PostgREST embeds — use separate `.from()` calls.
- Student client uses `supabase.schema('exams')` for participant/session writes.
- `public.passages` view used for passage fetch (no schema override needed).
