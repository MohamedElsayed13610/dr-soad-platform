"use client";

import { useRouter, useParams } from "next/navigation";
import { AlertTriangle, CheckCircle2, Clock, Lock, ShieldAlert, Trophy } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { BeadBar, ExamTopBar, type SaveStatus } from "@/components/exam-runner/exam-chrome";
import { QuestionView } from "@/components/exam-runner/question-view";
import { ReferenceSheet } from "@/components/exam-runner/reference-sheet";
import { clearExamMarks, useExamMarks } from "@/components/exam-runner/use-exam-marks";
import { ErrorState } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { useAttempt, useAutosaveAnswers, useReportViolation, useSubmitAttempt } from "@/hooks/use-student-exams";
import { ApiError } from "@/lib/api";
import { examSubtitle, keyAction, submitSummary } from "@/lib/exam-runner";
import type { AnswerIn, AttemptPayload, AttemptQuestionOut, ExamResult, ViolationType } from "@/lib/types";

export default function ExamAttemptPage() {
  const params = useParams<{ attemptId: string }>();
  const attemptId = Number(params.attemptId);
  const { data, isLoading, error, refetch } = useAttempt(attemptId);
  const status = data?.status;
  useEffect(() => {
    if (status && status !== "in_progress") clearExamMarks(attemptId);
  }, [status, attemptId]);

  if (isLoading) return <Skeleton className="h-[70vh] w-full" />;
  if (error || !data) return <ErrorState message={error instanceof ApiError ? error.message : "تعذر تحميل المحاولة"} onRetry={() => refetch()} />;

  if (data.status === "locked") return <LockedScreen violationCount={data.violation_count} violationLimit={data.violation_limit} />;
  if (data.status === "submitted" || data.status === "expired") return <ClosedScreen status={data.status} />;
  // Only a running attempt carries its questions; any other state starts from the exam page.
  if (data.status !== "in_progress") return <NotStartedScreen />;

  return <ActiveRunner attemptId={attemptId} initial={data} />;
}

// ------------------------------------------------------------------------------ closed states ----

function BackToExams() {
  const router = useRouter();
  return <Button className="mt-4" onClick={() => router.push("/exams")}>الامتحانات</Button>;
}

function LockedScreen({ violationCount, violationLimit }: { violationCount: number; violationLimit: number }) {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-3 rounded-lg border border-danger-soft bg-danger-soft py-14 px-6 text-center">
      <Lock size={28} className="text-danger-fg" />
      <h2 className="text-h3">المحاولة مقفلة</h2>
      <p className="text-body-sm text-danger-fg">
        تم قفل هذه المحاولة بعد {violationCount} من {violationLimit} مخالفات مسموحة (مغادرة الصفحة أو تبديل النافذة). تواصل مع الإدارة لإعادة فتحها.
      </p>
      <BackToExams />
    </div>
  );
}

function NotStartedScreen() {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-3 rounded-lg border border-border bg-surface-2 py-14 px-6 text-center">
      <Clock size={28} className="text-text-muted" />
      <h2 className="text-h3">المحاولة لسه ما بدأتش</h2>
      <p className="text-body-sm text-text-muted">ابدأ الامتحان من صفحة الامتحانات عشان الوقت يبدأ يتحسب.</p>
      <BackToExams />
    </div>
  );
}

function ClosedScreen({ status }: { status: "submitted" | "expired" }) {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-3 rounded-lg border border-border bg-surface-2 py-14 px-6 text-center">
      <CheckCircle2 size={28} className="text-text-muted" />
      <h2 className="text-h3">{status === "submitted" ? "تم تسليم هذه المحاولة من قبل" : "انتهى وقت هذه المحاولة"}</h2>
      <p className="text-body-sm text-text-muted">النتيجة متاحة في صفحة الامتحان.</p>
      <BackToExams />
    </div>
  );
}

function ResultScreen({ result }: { result: ExamResult }) {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-4 rounded-lg border border-border bg-surface py-14 px-6 text-center shadow-[var(--shadow-1)]">
      {result.passed ? <Trophy size={32} className="text-accent-fg" /> : <AlertTriangle size={32} className="text-warning-fg" />}
      <div>
        <h2 className="text-h1">{result.percentage}%</h2>
        <p className="mt-1 text-body-sm text-text-muted">{result.score_points} من {result.total_points} نقطة</p>
      </div>
      <Badge tone={result.passed ? "success" : "danger"}>{result.passed ? "ناجح" : "غير ناجح"}</Badge>
      <BackToExams />
    </div>
  );
}

const VIOLATION_LABEL: Record<ViolationType, string> = {
  page_hidden: "غادرت صفحة الامتحان أو بدّلت التطبيق",
  window_blur: "خرجت من نافذة الامتحان",
  fullscreen_exit: "خرجت من وضع ملء الشاشة",
};

// Centered modal (not just a toast) shown every time a violation is recorded, per the product
// requirement -- explains what was detected and the running count, in Arabic, on desktop and
// mobile alike. Dismissible (Escape/outside click/"فهمت") since the point is that the student
// notices and returns to the exam, not that they're trapped.
function ViolationModal({ info, onClose }: { info: { type: ViolationType; count: number; limit: number }; onClose: () => void }) {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="text-center">
        <DialogHeader>
          <div className="mx-auto flex size-14 items-center justify-center rounded-full bg-danger-soft text-danger-fg">
            <ShieldAlert size={26} />
          </div>
          <DialogTitle className="mt-2">تم رصد مخالفة</DialogTitle>
          <DialogDescription>{VIOLATION_LABEL[info.type]}. هذا يُحتسب كمخالفة أثناء الامتحان.</DialogDescription>
        </DialogHeader>
        <p className="text-body-sm">
          عدد المخالفات: <strong className="text-danger-fg">{info.count}</strong> من {info.limit}.
          {info.count >= info.limit - 1 ? " مخالفة إضافية واحدة ستؤدي لقفل المحاولة." : " تجاوز الحد المسموح يؤدي لقفل المحاولة تلقائيًا."}
        </p>
        <Button className="mt-2 w-full" onClick={onClose}>فهمت، أكمل الامتحان</Button>
      </DialogContent>
    </Dialog>
  );
}

// -------------------------------------------------------------------------------- active runner ----

function toAnswerList(answers: Record<number, number | null>): AnswerIn[] {
  return Object.entries(answers).map(([questionId, choiceId]) => ({ question_id: Number(questionId), choice_id: choiceId }));
}

function ActiveRunner({ attemptId, initial }: { attemptId: number; initial: AttemptPayload }) {
  const autosave = useAutosaveAnswers(attemptId);
  const submitAttempt = useSubmitAttempt(attemptId);
  const reportViolationMutation = useReportViolation(attemptId);

  const questions = [...initial.questions].sort((a, b) => a.position - b.position);

  const [answers, setAnswers] = useState<Record<number, number | null>>(() => {
    const map: Record<number, number | null> = {};
    for (const q of questions) map[q.id] = initial.saved_answers[q.id] ?? null;
    return map;
  });
  const [currentIndex, setCurrentIndex] = useState(0);
  const [violationCount, setViolationCount] = useState(initial.violation_count);
  const [violationModal, setViolationModal] = useState<{ type: ViolationType; count: number; limit: number } | null>(null);
  const [locked, setLocked] = useState(false);
  const [closedStatus, setClosedStatus] = useState<"submitted" | "expired" | null>(null);
  const [result, setResult] = useState<ExamResult | null>(null);
  const [confirmSubmitOpen, setConfirmSubmitOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [remainingMs, setRemainingMs] = useState(() => new Date(initial.expires_at).getTime() - new Date(initial.server_now).getTime());
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("idle");
  // A retry in flight must not hide an unresolved "not saved" warning; only a success clears it.
  const markSaving = useCallback(() => setSaveStatus((prev) => (prev === "error" ? "error" : "saving")), []);

  const answersRef = useRef(answers);
  // Continue numbering above what the server already stored: after a page refresh, restarting at
  // 0 would make the server ignore every save (and the final submit's answers) as stale.
  const clientSeqRef = useRef(initial.last_client_seq ?? 0);
  const lastSavedSeqRef = useRef(initial.last_client_seq ?? 0);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const autoSubmittedRef = useRef(false);
  const serverOffsetRef = useRef(0);
  const expiresAtMsRef = useRef(new Date(initial.expires_at).getTime());

  useEffect(() => {
    answersRef.current = answers;
  }, [answers]);

  // Set once on mount: how far the server's clock was from ours when this payload was issued, so
  // the countdown stays server-authoritative even if the client's clock is off.
  useEffect(() => {
    serverOffsetRef.current = new Date(initial.server_now).getTime() - Date.now();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const active = !locked && !closedStatus && !result;

  // Warm the browser's image cache with every question image up front, so moving between
  // questions never waits on a fetch. Holding the elements keeps them in the in-memory cache.
  const preloadedImagesRef = useRef<HTMLImageElement[]>([]);
  useEffect(() => {
    const urls = new Set<string>();
    for (const q of initial.questions) if (q.image_url) urls.add(q.image_url);
    preloadedImagesRef.current = [...urls].map((url) => {
      const img = new window.Image();
      img.decoding = "async";
      img.src = url;
      return img;
    });
    return () => {
      preloadedImagesRef.current = [];
    };
  }, [initial]);

  // ------------------------------------------------------------------------------- submit ----

  const handleSubmit = useCallback(async () => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    clientSeqRef.current += 1;
    setSubmitting(true);
    try {
      const res = await submitAttempt.mutateAsync({ clientSeq: clientSeqRef.current, answers: toAnswerList(answersRef.current) });
      setResult(res);
    } catch (err) {
      if (err instanceof ApiError && err.status === 423) setLocked(true);
      else if (err instanceof ApiError && err.code === "ATTEMPT_EXPIRED") setClosedStatus("expired");
      else if (err instanceof ApiError && err.code === "ATTEMPT_NOT_ACTIVE") setClosedStatus("submitted");
      // otherwise the global toast already surfaced the error; let the student retry manually
    } finally {
      setSubmitting(false);
    }
  }, [submitAttempt]);

  // ------------------------------------------------------------------------- server-authoritative countdown ----

  useEffect(() => {
    const tick = () => {
      const remaining = expiresAtMsRef.current - (Date.now() + serverOffsetRef.current);
      setRemainingMs(remaining);
      if (remaining <= 0 && !autoSubmittedRef.current && active) {
        autoSubmittedRef.current = true;
        handleSubmit();
      }
    };
    tick();
    const interval = setInterval(tick, 1000);
    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  // ------------------------------------------------------------------------------------ autosave ----

  // Answers changed since the server last acknowledged them (question id -> latest choice). Each
  // autosave sends only these, not the whole sheet. An entry is dropped only once a save carrying
  // that exact value succeeds, so a failed save is simply folded into the next one, and every
  // newer save is a superset of any older one still in flight.
  const pendingRef = useRef(new Map<number, number | null>());
  const flushRef = useRef<() => void>(() => {});

  const flushAutosave = useCallback(async () => {
    const pending = pendingRef.current;
    if (pending.size === 0) return; // nothing changed since the last acknowledged save
    const batch = new Map(pending);
    // A fresh seq per request (not per click): a retry of an unacknowledged batch must never look
    // to the server like a stale duplicate of itself.
    clientSeqRef.current += 1;
    const seq = clientSeqRef.current;
    markSaving();
    try {
      const res = await autosave.mutateAsync({ clientSeq: seq, answers: [...batch].map(([question_id, choice_id]) => ({ question_id, choice_id })) });
      expiresAtMsRef.current = new Date(res.expires_at).getTime();
      // A newer save already succeeded and carried everything this one did -- nothing to update.
      if (seq < lastSavedSeqRef.current) return;
      if (!res.saved) {
        // Even a fresh seq wasn't newer than the server's: another tab/device has saved past us.
        setSaveStatus("error");
        return;
      }
      lastSavedSeqRef.current = seq;
      for (const [questionId, choiceId] of batch) {
        if (pending.get(questionId) === choiceId) pending.delete(questionId);
      }
      if (pending.size === 0) setSaveStatus("saved");
      // otherwise newer changes are queued behind this save, and their own flush reports the outcome
    } catch (err) {
      if (err instanceof ApiError && err.status === 423) setLocked(true);
      else if (err instanceof ApiError && err.code === "ATTEMPT_EXPIRED") setClosedStatus("expired");
      else if (err instanceof ApiError && err.code === "ATTEMPT_NOT_ACTIVE") setClosedStatus("submitted");
      else if (seq < lastSavedSeqRef.current) return; // superseded by a newer successful save
      else if (err instanceof ApiError && err.status === 429) {
        // Over the server's per-attempt autosave rate: not a failure -- the answers are still
        // pending, so just try again shortly.
        if (debounceRef.current) clearTimeout(debounceRef.current);
        debounceRef.current = setTimeout(() => flushRef.current(), 1200);
      } else setSaveStatus("error");
    }
  }, [autosave, markSaving]);

  useEffect(() => {
    flushRef.current = flushAutosave;
  }, [flushAutosave]);

  function setAnswer(questionId: number, choiceId: number) {
    if (!active) return;
    const next = answersRef.current[questionId] === choiceId ? null : choiceId;
    answersRef.current = { ...answersRef.current, [questionId]: next };
    setAnswers(answersRef.current);
    pendingRef.current.set(questionId, next);
    markSaving();
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(flushAutosave, 900);
  }

  // Safety-net autosave every 20s in case the debounced save above never fired or failed. It's a
  // no-op (no request at all) while nothing is pending.
  useEffect(() => {
    if (!active) return;
    const interval = setInterval(flushAutosave, 20_000);
    return () => clearInterval(interval);
  }, [active, flushAutosave]);

  // -------------------------------------------------------------------------- anti-cheat reporting ----

  // Client-side dedupe on top of the server's own 3s debounce: switching tabs fires both
  // visibilitychange *and* blur for the same real action, and a stray extra event within the same
  // instant shouldn't cost a second network request (the server would just discard it anyway, but
  // this avoids sending it at all and avoids two near-simultaneous modals for one leave).
  const lastViolationSentAtRef = useRef(0);
  const violationCountRef = useRef(initial.violation_count);
  useEffect(() => {
    violationCountRef.current = violationCount;
  }, [violationCount]);

  const reportViolation = useCallback(async (type: ViolationType) => {
    const now = Date.now();
    if (now - lastViolationSentAtRef.current < 3000) return;
    lastViolationSentAtRef.current = now;
    const previousCount = violationCountRef.current;
    try {
      const res = await reportViolationMutation.mutateAsync({ type, wasOffline: !navigator.onLine });
      setViolationCount(res.violation_count);
      if (res.locked) {
        // A locked response already switches the whole screen to LockedScreen below -- that full
        // takeover is the warning, so no separate modal is needed on top of it.
        setLocked(true);
      } else if (res.violation_count > previousCount) {
        // The server ignores a report while offline (network loss isn't a violation) -- only pop
        // the modal when the count actually moved.
        setViolationModal({ type, count: res.violation_count, limit: initial.violation_limit });
      }
    } catch {
      // best-effort — the server debounces/ignores duplicates on its own
    }
  }, [reportViolationMutation, initial.violation_limit]);

  useEffect(() => {
    if (!active) return;
    function onVisibility() {
      if (document.hidden) reportViolation("page_hidden");
    }
    function onBlur() {
      reportViolation("window_blur");
    }
    function onFullscreenChange() {
      if (!document.fullscreenElement) reportViolation("fullscreen_exit");
    }
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("blur", onBlur);
    document.addEventListener("fullscreenchange", onFullscreenChange);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("blur", onBlur);
      document.removeEventListener("fullscreenchange", onFullscreenChange);
    };
  }, [active, reportViolation]);

  // Refresh/navigation/tab-close guard while the attempt is still active — the backend deadline
  // (not this timer) is what actually decides when the attempt ends, so this is purely a "are you
  // sure" nudge, matching the documented tab-leave behavior above (no stronger claim than that).
  useEffect(() => {
    if (!active) return;
    function handler(e: BeforeUnloadEvent) {
      e.preventDefault();
      e.returnValue = "";
    }
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [active]);

  // -------------------------------------------------------- client-only marks + keyboard (SPEC §6.3) ----

  const marks = useExamMarks(attemptId);
  const [sheetOpen, setSheetOpen] = useState(false);
  useEffect(() => {
    if (!active) clearExamMarks(attemptId);
  }, [active, attemptId]);

  // A–D pick, arrows move. The handler reads fresh state through a ref so the listener is bound
  // once per active run.
  const onKeyRef = useRef<(e: KeyboardEvent) => void>(() => {});
  useEffect(() => {
    onKeyRef.current = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey || e.repeat) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable], [role=dialog]")) return;
      const action = keyAction(e.key);
      if (!action) return;
      e.preventDefault();
      if ("move" in action) {
        setCurrentIndex((i) => Math.min(questions.length - 1, Math.max(0, i + action.move)));
        return;
      }
      const q = questions[currentIndex];
      const choice = q?.choices.find((c) => c.label === action.pick);
      if (q && choice) pick(q.id, choice.id);
    };
  });
  useEffect(() => {
    if (!active) return;
    const handler = (e: KeyboardEvent) => onKeyRef.current(e);
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [active]);

  /** Picking a struck-out choice un-strikes it; striking the chosen one clears the answer. */
  function pick(questionId: number, choiceId: number) {
    if (marks.isStruck(questionId, choiceId)) marks.unstrike(questionId, choiceId);
    setAnswer(questionId, choiceId);
  }
  function strike(questionId: number, choiceId: number) {
    if (!marks.isStruck(questionId, choiceId) && answersRef.current[questionId] === choiceId) setAnswer(questionId, choiceId);
    marks.toggleStrike(questionId, choiceId);
  }

  // ---------------------------------------------------------------------------------------- render ----

  if (locked) return <LockedScreen violationCount={violationCount} violationLimit={initial.violation_limit} />;
  if (closedStatus) return <ClosedScreen status={closedStatus} />;
  if (result) return <ResultScreen result={result} />;

  const question = questions[currentIndex] as AttemptQuestionOut;
  const isAnswered = (i: number) => {
    const id = questions[i]?.id;
    return id !== undefined && answers[id] !== null && answers[id] !== undefined;
  };
  const answeredCount = questions.filter((_, i) => isAnswered(i)).length;
  const last = currentIndex === questions.length - 1;
  const sheetUrl = initial.reference_sheet_url;

  // Design Exam: the whole screen is the paper. It covers the student shell (top bar z-30, dock
  // z-30); dialogs (z-50) still open above it.
  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-paper text-paper-ink">
      <ExamTopBar
        subtitle={examSubtitle(initial.course_stage, initial.exam_kind)}
        title={initial.exam_title}
        remainingMs={remainingMs}
        saveStatus={saveStatus}
        violations={{ count: violationCount, limit: initial.violation_limit }}
        onSheet={sheetUrl ? () => setSheetOpen(true) : null}
        onSubmit={() => setConfirmSubmitOpen(true)}
      />

      <main className="flex-1 overflow-y-auto px-4 pt-5 sm:px-10 sm:pt-7">
        <QuestionView
          question={question}
          index={currentIndex}
          total={questions.length}
          answered={answeredCount}
          selected={answers[question.id] ?? null}
          flagged={marks.isFlagged(question.id)}
          onFlag={() => marks.toggleFlag(question.id)}
          onPick={(choiceId) => pick(question.id, choiceId)}
          isStruck={(choiceId) => marks.isStruck(question.id, choiceId)}
          onStrike={(choiceId) => strike(question.id, choiceId)}
        />
      </main>

      <BeadBar
        count={questions.length}
        isAnswered={isAnswered}
        isFlagged={(i) => marks.isFlagged(questions[i]?.id ?? -1)}
        current={currentIndex}
        onSelect={setCurrentIndex}
        onPrev={() => setCurrentIndex((i) => Math.max(0, i - 1))}
        onNext={() => (last ? setConfirmSubmitOpen(true) : setCurrentIndex((i) => i + 1))}
        nextLabel={last ? "سلّم" : "التالي"}
      />

      <ConfirmDialog
        open={confirmSubmitOpen}
        onOpenChange={setConfirmSubmitOpen}
        title="تسلّم الامتحان؟"
        confirmLabel="سلّم"
        cancelLabel="أكمّل حل"
        loading={submitting}
        onConfirm={async () => { setConfirmSubmitOpen(false); await handleSubmit(); }}
        description={submitSummary(questions.length - answeredCount, questions.filter((q) => marks.isFlagged(q.id)).length)}
      />

      {sheetUrl ? (
        <Dialog open={sheetOpen} onOpenChange={setSheetOpen}>
          <ReferenceSheet url={sheetUrl} />
        </Dialog>
      ) : null}

      {violationModal ? <ViolationModal info={violationModal} onClose={() => setViolationModal(null)} /> : null}
    </div>
  );
}
