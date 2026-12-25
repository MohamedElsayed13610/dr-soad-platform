"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AlertTriangle, CheckCircle2, Clock, Download, FileBarChart, Lock, MessageCircle, RotateCw, Unlock } from "lucide-react";
import { FormEvent, useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Input, Label, Textarea } from "@/components/ui/input";
import { Pagination } from "@/components/ui/pagination";
import { Skeleton } from "@/components/ui/skeleton";
import { useAttemptDetail, useExamAttempts, useGrantExtraTime, useGrantNewAttempt, useLateStudents, useReopenForStudent, useUnlockAttempt } from "@/hooks/use-admin-attempts";
import { useBranding } from "@/hooks/use-branding";
import { api, ApiError, saveBlob } from "@/lib/api";
import { formatCairo } from "@/lib/cairo-time";
import { textDir } from "@/lib/objects";
import type { AdminAttemptDetail, AdminAttemptRow, AdminExamDetail, AttemptStatus, LateStudent } from "@/lib/types";
import { reopenedMessage, waLink } from "@/lib/whatsapp";

const STATUS_LABEL: Record<AttemptStatus, string> = {
  granted: "اتفتحله تاني", in_progress: "بيحل دلوقتي", locked: "مقفولة", submitted: "سلّم", expired: "الوقت خلص", superseded: "اتبدّلت",
};
const STATUS_TONE: Record<AttemptStatus, "neutral" | "info" | "success" | "danger" | "primary" | "warning"> = {
  granted: "info", in_progress: "primary", locked: "danger", submitted: "success", expired: "neutral", superseded: "neutral",
};
const STATUS_OPTIONS: AttemptStatus[] = ["granted", "in_progress", "locked", "submitted", "expired", "superseded"];

const LATE_SHOWN = 5;

/** «اللي فاتهم الامتحان» (PHASE-R R6): after the window closed, who never tried it, with
 *  «افتحي الامتحان للطالب ده تاني» and, once opened, a ready WhatsApp message. */
function LateStudentsBlock({ exam }: { exam: AdminExamDetail }) {
  const { data, error, refetch } = useLateStudents(exam.id);
  const reopen = useReopenForStudent(exam.id);
  const { data: branding } = useBranding();
  const [opened, setOpened] = useState<LateStudent[]>([]);
  const [busy, setBusy] = useState<number | null>(null);
  const [all, setAll] = useState(false);
  if (error) {
    return <ErrorState message={error instanceof ApiError ? error.message : "مقدرناش نحمّل اللي فاتهم الامتحان، جرّبي تاني"} onRetry={() => refetch()} />;
  }
  if (!data?.window_closed || (!data.items.length && !opened.length)) return null;
  const shown = all ? data.items : data.items.slice(0, LATE_SHOWN);

  async function open(student: LateStudent) {
    setBusy(student.student_id);
    try {
      await reopen.mutateAsync({ student_id: student.student_id });
      setOpened((list) => [...list, student]);
      toast.success(`اتفتح لـ ${student.full_name}`);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "مقدرناش نفتحه، جرّبي تاني");
    } finally {
      setBusy(null);
    }
  }

  return (
    <section aria-label="اللي فاتهم الامتحان" className="mb-5 rounded-[24px] border border-border bg-surface p-5 shadow-[var(--sh)]">
      <h3 className="m-0 font-display text-[24px] font-normal">اللي فاتهم الامتحان</h3>
      <p className="mt-1 text-sm text-text-muted">الميعاد قفل وهم ما دخلوش خالص. لو فتحتيه لحد فيهم، الوقت بيبدأ من أول ما يدوس ابدأ.</p>
      <ul className="mt-3 flex flex-col gap-2">
        {opened.map((st) => {
          const wa = waLink(st.phone, reopenedMessage(st.full_name, exam.title, branding?.display_name ?? ""));
          return (
            <li key={st.student_id} className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-[16px] bg-success-soft px-4 py-2.5">
              <span className="min-w-0 flex-[1_1_200px]">
                <strong className="block truncate">{st.full_name}</strong>
                <span className="text-[13px] text-success-fg">اتفتحله تاني</span>
              </span>
              {wa ? (
                <a href={wa} target="_blank" rel="noreferrer" className="ds-press inline-flex min-h-11 items-center gap-2 rounded-[14px] bg-surface px-4 text-sm font-semibold">
                  <MessageCircle size={16} aria-hidden /> ابعتيله على واتساب
                </a>
              ) : null}
            </li>
          );
        })}
        {shown.map((st) => (
          <li key={st.student_id} className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-[16px] bg-surface-2 px-4 py-2.5">
            <span className="min-w-0 flex-[1_1_200px]">
              <Link href={`/admin/students/${st.student_id}`} className="block truncate font-semibold hover:underline">{st.full_name}</Link>
              <span className="text-[13px] text-text-muted">
                <span dir="ltr">{st.student_code}</span>
                {st.group_name ? <> · <bdi dir={textDir(st.group_name)}>{st.group_name}</bdi></> : null}
              </span>
            </span>
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => void open(st)}
              className="ds-press inline-flex min-h-11 items-center justify-center gap-2 rounded-[14px] bg-accent px-4 text-sm font-semibold text-on-accent disabled:opacity-60 max-sm:w-full"
            >
              <RotateCw size={15} aria-hidden /> افتحي الامتحان للطالب ده تاني
            </button>
          </li>
        ))}
      </ul>
      {data.items.length > LATE_SHOWN ? (
        <button type="button" aria-expanded={all} onClick={() => setAll((v) => !v)} className="mt-2 inline-flex min-h-11 items-center rounded-[12px] px-3 text-sm font-semibold text-accent-fg hover:bg-surface-2">
          {all ? "اعرضي أقل" : `شوفي الباقيين (${data.items.length - LATE_SHOWN})`}
        </button>
      ) : null}
    </section>
  );
}

export function AttemptsTab({ exam }: { exam: AdminExamDetail }) {
  // `?status=locked` (the admin home's «محاولات امتحان مقفولة», foundation rule 1.3.8) opens filtered.
  const wanted = useSearchParams().get("status");
  const [status, setStatus] = useState<string>(STATUS_OPTIONS.find((s) => s === wanted) ?? "");
  const [page, setPage] = useState(1);
  const [openAttemptId, setOpenAttemptId] = useState<number | null>(null);
  const [exporting, setExporting] = useState(false);
  const { data, isLoading, error, refetch } = useExamAttempts(exam.id, status || null, page);

  async function exportResults() {
    setExporting(true);
    try {
      const { blob, filename } = await api.getBlob(`/admin/exams/${exam.id}/results.xlsx`);
      saveBlob(blob, filename || `results-${exam.id}.xlsx`);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "مقدرناش نصدّر النتايج، جرّبي تاني");
    } finally {
      setExporting(false);
    }
  }

  const score = (row: AdminAttemptRow) => (row.percentage !== null ? `${row.percentage}%` : "–");

  return (
    <div>
      <LateStudentsBlock exam={exam} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="m-0 flex-[1_1_280px] text-sm text-text-muted">كل محاولات الطلبة. دوسي على أي طالب تشوفي إجاباته، وتفتحي القفل أو تزوّدي وقت أو تديله محاولة جديدة.</p>
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="حالة المحاولة"
            value={status}
            onChange={(e) => { setStatus(e.target.value); setPage(1); }}
            className="h-12 rounded-[15px] border border-border bg-surface px-3 text-sm"
          >
            <option value="">كل الحالات</option>
            {STATUS_OPTIONS.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
          </select>
          <Button variant="secondary" onClick={exportResults} loading={exporting} className="h-12 rounded-[15px]">
            <Download size={15} aria-hidden /> نزّلي النتايج Excel
          </Button>
        </div>
      </div>

      <div className="mt-4">
        {error ? (
          <ErrorState message={error instanceof ApiError ? error.message : "مقدرناش نحمّل المحاولات، جرّبي تاني"} onRetry={() => refetch()} />
        ) : isLoading ? (
          <div className="flex flex-col gap-2">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-14 w-full" />)}</div>
        ) : (data?.items.length || 0) === 0 ? (
          <EmptyState icon={Clock} title="لسه مفيش محاولات" description="محدش بدأ الامتحان ده لسه." />
        ) : (
          <>
            <div className="overflow-x-auto rounded-[20px] border border-border bg-surface max-sm:hidden">
              <table className="w-full text-sm">
                <thead className="bg-surface-2 text-[13px] text-text-muted">
                  <tr>
                    <th scope="col" className="p-3 text-start font-medium">الطالب</th>
                    <th scope="col" className="p-3 text-start font-medium">المحاولة</th>
                    <th scope="col" className="p-3 text-start font-medium">الحالة</th>
                    <th scope="col" className="p-3 text-start font-medium">المخالفات</th>
                    <th scope="col" className="p-3 text-start font-medium">جاوب</th>
                    <th scope="col" className="p-3 text-start font-medium">النتيجة</th>
                    <th scope="col" className="p-3 text-start font-medium">بدأ</th>
                  </tr>
                </thead>
                <tbody>
                  {data?.items.map((row) => (
                    <tr key={row.attempt_id} className="border-t border-border hover:bg-surface-2">
                      <th scope="row" className="p-2 text-start font-normal">
                        <button type="button" onClick={() => setOpenAttemptId(row.attempt_id)} className="flex min-h-11 flex-col items-start justify-center rounded-[12px] px-1 text-start hover:underline">
                          <span className="font-semibold">{row.student.full_name}</span>
                          <span dir="ltr" className="text-[13px] text-text-muted">{row.student.student_code}</span>
                        </button>
                      </th>
                      <td className="p-3 font-num">#{row.attempt_no}</td>
                      <td className="p-3"><Badge tone={STATUS_TONE[row.status]}>{STATUS_LABEL[row.status]}</Badge></td>
                      <td className="p-3">{row.violation_count > 0 ? <span className="flex items-center gap-1 text-warning-fg"><AlertTriangle size={13} aria-hidden /> {row.violation_count}</span> : "–"}</td>
                      <td className="p-3 font-num" dir="ltr">{row.answered_count}/{row.question_count}</td>
                      <td className="p-3 font-num font-semibold" dir="ltr">{score(row)}</td>
                      <td className="p-3 text-[13px] text-text-muted">{formatCairo(row.started_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="flex flex-col gap-2 sm:hidden">
              {data?.items.map((row) => (
                <li key={row.attempt_id}>
                  <button type="button" onClick={() => setOpenAttemptId(row.attempt_id)} className="flex min-h-16 w-full items-center gap-3 rounded-[16px] border border-border bg-surface px-4 py-2.5 text-start">
                    <span className="min-w-0 flex-1">
                      <strong className="block truncate text-[15px]">{row.student.full_name}</strong>
                      <span className="flex flex-wrap items-center gap-x-2 text-[13px] text-text-muted">
                        <Badge tone={STATUS_TONE[row.status]}>{STATUS_LABEL[row.status]}</Badge>
                        <span>محاولة {row.attempt_no} · جاوب <span dir="ltr">{row.answered_count}/{row.question_count}</span></span>
                        {row.violation_count > 0 ? <span className="text-warning-fg">{row.violation_count} مخالفة</span> : null}
                      </span>
                    </span>
                    <strong dir="ltr" className="font-num text-lg">{score(row)}</strong>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
        {data ? <div className="mt-3"><Pagination page={page} pageSize={data.page_size} total={data.total} onPageChange={setPage} /></div> : null}
      </div>

      <Dialog open={openAttemptId !== null} onOpenChange={(open) => !open && setOpenAttemptId(null)}>
        {openAttemptId !== null ? <AttemptDetailDialog attemptId={openAttemptId} /> : null}
      </Dialog>
    </div>
  );
}

function AttemptDetailDialog({ attemptId }: { attemptId: number }) {
  const { data: attempt, isLoading, error, refetch } = useAttemptDetail(attemptId);
  const [actionOpen, setActionOpen] = useState<"unlock" | "extra-time" | "new-attempt" | null>(null);

  if (isLoading || !attempt) {
    return (
      <DialogContent>
        <DialogHeader><DialogTitle>المحاولة</DialogTitle></DialogHeader>
        {error ? <ErrorState message={error instanceof ApiError ? error.message : "مقدرناش نحمّل المحاولة، جرّبي تاني"} onRetry={() => refetch()} /> : <Skeleton className="h-64 w-full" />}
      </DialogContent>
    );
  }

  const canUnlock = attempt.status === "locked";
  const canExtraTime = attempt.status === "in_progress" || attempt.status === "locked";
  const canNewAttempt = attempt.status === "in_progress" || attempt.status === "locked" || attempt.status === "submitted" || attempt.status === "expired";

  return (
    <DialogContent className="sm:max-w-2xl">
      <DialogHeader>
        <DialogTitle>{attempt.student.full_name} — محاولة #{attempt.attempt_no}</DialogTitle>
        <DialogDescription>{attempt.student.student_code} · {STATUS_LABEL[attempt.status]}</DialogDescription>
      </DialogHeader>

      <div className="flex max-h-[70vh] flex-col gap-5 overflow-y-auto">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Stat label="النتيجة" value={`${attempt.percentage}% (${attempt.score_points}/${attempt.total_points})`} />
          <Stat label="المخالفات" value={`${attempt.violation_count}/${attempt.violation_limit}`} />
          <Stat label="وقت إضافي" value={`${attempt.extra_minutes} دقيقة`} />
          <Stat label="بدأ" value={formatCairo(attempt.started_at)} />
        </div>

        {attempt.lock_reason ? (
          <div className="flex items-center gap-2 rounded-md bg-danger-soft px-4 py-2.5 text-body-sm text-danger-fg">
            <Lock size={15} /> اتقفلت عشان: {attempt.lock_reason}
          </div>
        ) : null}
        {attempt.granted_reason ? (
          <div className="flex items-center gap-2 rounded-md bg-info-soft px-4 py-2.5 text-body-sm text-info-fg">
            <RotateCw size={15} /> اتفتحت تاني عشان: {attempt.granted_reason}
          </div>
        ) : null}

        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" disabled={!canUnlock} onClick={() => setActionOpen("unlock")}><Unlock size={14} /> افتحي القفل</Button>
          <Button size="sm" variant="secondary" disabled={!canExtraTime} onClick={() => setActionOpen("extra-time")}><Clock size={14} /> زوّدي وقت</Button>
          <Button size="sm" variant="secondary" disabled={!canNewAttempt} onClick={() => setActionOpen("new-attempt")}><RotateCw size={14} /> اديله محاولة جديدة</Button>
          {attempt.status === "submitted" || attempt.status === "expired" ? (
            <Link href={`/admin/attempts/${attempt.attempt_id}/report`} className="inline-flex h-9 items-center gap-1.5 rounded-md bg-primary-soft px-3 text-body-sm font-medium text-primary-soft-fg">
              <FileBarChart size={14} aria-hidden /> التقرير كله
            </Link>
          ) : null}
        </div>

        <section>
          <h4 className="text-label text-text-muted">الإجابات</h4>
          <div className="mt-2 flex flex-col gap-1.5">
            {attempt.answers.map((a) => (
              <div key={a.question_id} className="flex items-center justify-between gap-2 rounded-md border border-border px-3 py-2 text-body-sm">
                <span className="flex-1 truncate">سؤال {a.position}: {a.prompt_text || "(صورة)"}</span>
                <span className={`flex items-center gap-1 ${a.is_correct ? "text-success-fg" : a.choice_label ? "text-danger-fg" : "text-text-subtle"}`}>
                  {a.is_correct ? <CheckCircle2 size={14} /> : null}
                  {a.choice_label || "ما جاوبش"} {a.correct_label && a.choice_label !== a.correct_label ? `(الصح: ${a.correct_label})` : ""}
                </span>
              </div>
            ))}
          </div>
        </section>

        <section>
          <h4 className="text-label text-text-muted">اللي حصل في المحاولة</h4>
          <div className="mt-2 flex flex-col gap-1.5">
            {attempt.events.map((e) => (
              <div key={e.id} className="flex items-center justify-between gap-2 text-caption text-text-muted">
                <span>{EVENT_LABEL[e.event_type] || e.event_type}{e.detail ? ` — ${e.detail}` : ""}{e.actor_name ? ` (${e.actor_name})` : ""}</span>
                <span className="shrink-0">{formatCairo(e.created_at)}</span>
              </div>
            ))}
          </div>
        </section>
      </div>

      <Dialog open={actionOpen !== null} onOpenChange={(open) => !open && setActionOpen(null)}>
        {actionOpen === "unlock" ? <UnlockForm attempt={attempt} onDone={() => setActionOpen(null)} /> : null}
        {actionOpen === "extra-time" ? <ExtraTimeForm attempt={attempt} onDone={() => setActionOpen(null)} /> : null}
        {actionOpen === "new-attempt" ? <NewAttemptForm attempt={attempt} onDone={() => setActionOpen(null)} /> : null}
      </Dialog>
    </DialogContent>
  );
}

const EVENT_LABEL: Record<string, string> = {
  started: "بدأ", resumed: "رجع كمّل", violation: "مخالفة", locked: "اتقفلت",
  unlocked: "اتفتح القفل", extra_time: "اتزوّد وقت", new_attempt: "اتفتحت محاولة جديدة", superseded: "اتبدّلت",
  submitted: "سلّم", expired: "الوقت خلص",
};

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md bg-surface-2 px-3 py-2 text-center">
      <div className="text-body-sm font-semibold">{value}</div>
      <div className="text-caption text-text-subtle">{label}</div>
    </div>
  );
}

function UnlockForm({ attempt, onDone }: { attempt: AdminAttemptDetail; onDone: () => void }) {
  const unlock = useUnlockAttempt(attempt.attempt_id);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    try {
      await unlock.mutateAsync({ reason: String(form.get("reason") || "").trim(), extra_minutes: Number(form.get("extra_minutes") || 0) });
      toast.success("اتفتح القفل");
      onDone();
    } catch {
      // surfaced via unlock.error below
    }
  }

  return (
    <DialogContent>
      <DialogHeader>
        <DialogTitle>افتحي قفل المحاولة</DialogTitle>
        <DialogDescription>المخالفات بتتصفّر، ولو الوقت كان خلص الطالب بياخد وقت جديد يكمّل فيه.</DialogDescription>
      </DialogHeader>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="reason">ليه؟</Label>
          <Textarea id="reason" name="reason" required minLength={1} rows={3} autoFocus />
        </div>
        <div className="flex flex-col gap-1.5 max-w-[200px]">
          <Label htmlFor="extra_minutes">دقايق زيادة (لو عايزة)</Label>
          <Input id="extra_minutes" name="extra_minutes" type="number" min={0} max={360} defaultValue={0} />
        </div>
        {unlock.error ? <p className="text-body-sm text-danger-fg">{(unlock.error as ApiError).message}</p> : null}
        <Button loading={unlock.isPending}>افتحي القفل</Button>
      </form>
    </DialogContent>
  );
}

function ExtraTimeForm({ attempt, onDone }: { attempt: AdminAttemptDetail; onDone: () => void }) {
  const grantExtraTime = useGrantExtraTime(attempt.attempt_id);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    try {
      await grantExtraTime.mutateAsync({ reason: String(form.get("reason") || "").trim(), minutes: Number(form.get("minutes") || 0) });
      toast.success("اتزوّد الوقت");
      onDone();
    } catch {
      // surfaced via grantExtraTime.error below
    }
  }

  return (
    <DialogContent>
      <DialogHeader>
        <DialogTitle>زوّدي وقت للمحاولة</DialogTitle>
        <DialogDescription>الوقت بيتزوّد على الميعاد الحالي، أو من دلوقتي لو الوقت كان خلص.</DialogDescription>
      </DialogHeader>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="reason">ليه؟</Label>
          <Textarea id="reason" name="reason" required minLength={1} rows={3} autoFocus />
        </div>
        <div className="flex flex-col gap-1.5 max-w-[200px]">
          <Label htmlFor="minutes">كام دقيقة</Label>
          <Input id="minutes" name="minutes" type="number" min={1} max={360} required defaultValue={10} />
        </div>
        {grantExtraTime.error ? <p className="text-body-sm text-danger-fg">{(grantExtraTime.error as ApiError).message}</p> : null}
        <Button loading={grantExtraTime.isPending}>زوّدي الوقت</Button>
      </form>
    </DialogContent>
  );
}

function NewAttemptForm({ attempt, onDone }: { attempt: AdminAttemptDetail; onDone: () => void }) {
  const grantNewAttempt = useGrantNewAttempt(attempt.attempt_id);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    try {
      await grantNewAttempt.mutateAsync({ reason: String(form.get("reason") || "").trim(), extra_minutes: Number(form.get("extra_minutes") || 0) });
      toast.success("اتفتحتله محاولة جديدة");
      onDone();
    } catch {
      // surfaced via grantNewAttempt.error below
    }
  }

  return (
    <DialogContent>
      <DialogHeader>
        <DialogTitle>اديله محاولة جديدة</DialogTitle>
        <DialogDescription>
          {attempt.status === "in_progress" || attempt.status === "locked"
            ? "المحاولة دي بتتبدّل بواحدة جديدة، حتى لو المحاولات خلصت أو الميعاد قفل. الوقت بيبدأ لما الطالب يدوس «ابدأ»."
            : "الطالب بياخد محاولة جديدة حتى لو المحاولات خلصت أو الميعاد قفل، والمحاولة دي بتفضل زي ما هي."}
        </DialogDescription>
      </DialogHeader>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="reason">ليه؟</Label>
          <Textarea id="reason" name="reason" required minLength={1} rows={3} autoFocus />
        </div>
        <div className="flex flex-col gap-1.5 max-w-[200px]">
          <Label htmlFor="extra_minutes">دقايق زيادة (لو عايزة)</Label>
          <Input id="extra_minutes" name="extra_minutes" type="number" min={0} max={360} defaultValue={0} />
        </div>
        {grantNewAttempt.error ? <p className="text-body-sm text-danger-fg">{(grantNewAttempt.error as ApiError).message}</p> : null}
        <Button loading={grantNewAttempt.isPending}>اديله المحاولة</Button>
      </form>
    </DialogContent>
  );
}
