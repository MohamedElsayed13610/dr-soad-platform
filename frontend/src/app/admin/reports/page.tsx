"use client";

import { useState } from "react";
import { toast } from "sonner";
import { ParentReportsView } from "@/components/reports/parent-reports-view";
import { AttendanceView, ExamView, PerformanceView, SubscriptionsView } from "@/components/reports/report-views";
import { ErrorState } from "@/components/ui/error-state";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useBranding } from "@/hooks/use-branding";
import { useExams } from "@/hooks/use-exams";
import { useExamResults, useGroupAttendance, useGroupPerformance, useParentReports, useSubscriptionsReport } from "@/hooks/use-group-reports";
import { useGroupsBoard } from "@/hooks/use-groups";
import { api, ApiError, saveBlob } from "@/lib/api";
import { cairoMonth, monthOptions, reportQuery, type ReportKind } from "@/lib/reports";
import type { GroupCard } from "@/lib/types";
import { cn } from "@/lib/utils";

const TYPES: { kind: ReportKind; name: string; hint: string }[] = [
  { kind: "performance", name: "أداء الجروب", hint: "درجات ودروس وترتيب" },
  { kind: "attendance", name: "الحضور والغياب", hint: "كل طالب في كل حصة" },
  { kind: "parents", name: "تقرير ولي الأمر", hint: "شهري لكل طالب" },
  { kind: "exam", name: "نتايج امتحان", hint: "كل الطلبة في امتحان واحد" },
  { kind: "subscriptions", name: "الاشتراكات", hint: "اللي هيخلص الشهر ده" },
];
const STAGE = { basics: "البيزكس", advanced: "الأدفانسد" } as const;
const ALL = "all";
const chip = "h-11 w-auto gap-1.5 rounded-xl border-border bg-surface px-3.5 text-[13px]";

/** التقارير · اعملي تقرير (design Admin-Reports, SPEC §13). */
export default function AdminReportsPage() {
  const { data: branding } = useBranding();
  const { data: board, error: boardError, refetch } = useGroupsBoard();
  const [kind, setKind] = useState<ReportKind>("performance");
  const [month, setMonth] = useState(() => cairoMonth());
  const [pickedGroup, setPickedGroup] = useState<number | null>(null);
  const [pickedExam, setPickedExam] = useState<number | null>(null);
  const [downloading, setDownloading] = useState<"xlsx" | "pdf" | null>(null);

  const groups: GroupCard[] = board ? [...board.basics, ...board.advanced, ...board.no_course] : [];
  // Subscriptions may cover every group; the group reports need one.
  const groupId = pickedGroup ?? (kind === "subscriptions" ? null : groups[0]?.id ?? null);
  const group = groups.find((g) => g.id === groupId);
  const exams = useExams({ course_id: group?.course_id ?? undefined, page_size: 50 }, kind === "exam");
  const examList = kind === "exam" ? exams.data?.items.filter((e) => e.kind !== "practice") ?? [] : [];
  const examId = pickedExam !== null && examList.some((e) => e.id === pickedExam) ? pickedExam : examList[0]?.id ?? null;

  const perf = useGroupPerformance(groupId, month, kind === "performance");
  const att = useGroupAttendance(groupId, month, kind === "attendance");
  const exam = useExamResults(examId, groupId, kind === "exam");
  const subs = useSubscriptionsReport(month, groupId, kind === "subscriptions");
  const parents = useParentReports(groupId, month, kind === "parents");
  const current = { performance: perf, attendance: att, exam, subscriptions: subs, parents }[kind];

  async function download(format: "xlsx" | "pdf") {
    setDownloading(format);
    try {
      const qs = reportQuery({ kind, group_id: groupId, month: kind === "exam" ? null : month, exam_id: kind === "exam" ? examId : null });
      const { blob, filename } = await api.getBlob(`/admin/reports/export.${format}${qs}`);
      saveBlob(blob, filename || `report-${kind}.${format}`);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "مقدرناش ننزّل التقرير، جرّبي تاني");
    } finally {
      setDownloading(null);
    }
  }

  if (boardError) return <ErrorState message={boardError instanceof ApiError ? boardError.message : "مقدرناش نحمّل الجروبات، جرّبي تاني"} onRetry={() => refetch()} />;

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <div className="text-[13px] text-text-muted">التقارير</div>
          <h1 className="m-0 mt-0.5 font-display text-[40px] font-normal leading-tight">اعملي تقرير</h1>
        </div>
        <button type="button" onClick={() => download("xlsx")} disabled={downloading !== null} className="ds-press min-h-12 rounded-[15px] border border-border bg-surface px-4 text-sm font-semibold text-success-fg disabled:opacity-60">
          {downloading === "xlsx" ? "بيتحمّل…" : "تحميل Excel"}
        </button>
        <button type="button" onClick={() => download("pdf")} disabled={downloading !== null} className="ds-press min-h-12 rounded-[15px] bg-primary px-[18px] text-sm font-semibold text-primary-fg disabled:opacity-60">
          {downloading === "pdf" ? "بيتحمّل…" : "تحميل PDF"}
        </button>
      </div>

      <div className="mt-5 grid grid-cols-[repeat(auto-fit,minmax(170px,1fr))] gap-2.5" role="tablist" aria-label="نوع التقرير">
        {TYPES.map((t) => {
          const on = t.kind === kind;
          return (
            <button
              key={t.kind}
              type="button"
              role="tab"
              aria-selected={on}
              onClick={() => setKind(t.kind)}
              className={cn("ds-press rounded-[20px] border-2 p-4 text-right", on ? "border-accent bg-deep text-on-dark" : "border-border bg-surface text-text")}
            >
              <div className="text-[15px] font-semibold">{t.name}</div>
              <div className="mt-1 text-xs opacity-80">{t.hint}</div>
            </button>
          );
        })}
      </div>

      <div className="mt-3.5 flex flex-wrap gap-2 text-[13px]">
        <Select value={groupId === null ? ALL : String(groupId)} onValueChange={(v) => { setPickedGroup(v === ALL ? null : Number(v)); setPickedExam(null); }}>
          <SelectTrigger className={chip} aria-label="الجروب">
            <span className="text-text-muted">الجروب:</span> <strong><SelectValue placeholder="اختاري" /></strong>
          </SelectTrigger>
          <SelectContent>
            {kind === "subscriptions" ? <SelectItem value={ALL}>كل الجروبات</SelectItem> : null}
            {groups.map((g) => <SelectItem key={g.id} value={String(g.id)}>{g.name}</SelectItem>)}
          </SelectContent>
        </Select>
        {kind === "exam" ? (
          <Select value={examId === null ? "" : String(examId)} onValueChange={(v) => setPickedExam(Number(v))}>
            <SelectTrigger className={chip} aria-label="الامتحان">
              <span className="text-text-muted">الامتحان:</span> <strong><SelectValue placeholder="مفيش امتحانات" /></strong>
            </SelectTrigger>
            <SelectContent>
              {examList.map((e) => <SelectItem key={e.id} value={String(e.id)}><bdi dir="auto">{e.title}</bdi></SelectItem>)}
            </SelectContent>
          </Select>
        ) : (
          <Select value={month} onValueChange={setMonth}>
            <SelectTrigger className={chip} aria-label="الفترة">
              <span className="text-text-muted">الفترة:</span> <strong><SelectValue /></strong>
            </SelectTrigger>
            <SelectContent>
              {monthOptions().map((m) => <SelectItem key={m.value} value={m.value}>{m.label}</SelectItem>)}
            </SelectContent>
          </Select>
        )}
        {group?.stage ? (
          <span className="flex h-11 items-center gap-1.5 rounded-xl border border-border bg-surface px-3.5">
            <span className="text-text-muted">المرحلة:</span> <strong>{STAGE[group.stage]}</strong>
          </span>
        ) : null}
      </div>

      {board && groups.length === 0 && kind !== "subscriptions" ? (
        <p className="mt-4 rounded-[26px] border border-border bg-surface p-[22px] text-sm text-text-muted">لسه مفيش جروبات.</p>
      ) : kind === "exam" && examId === null && !exams.isPending ? (
        <p className="mt-4 rounded-[26px] border border-border bg-surface p-[22px] text-sm text-text-muted">مفيش امتحانات لمرحلة الجروب ده.</p>
      ) : current.error ? (
        <div className="mt-4"><ErrorState message={current.error instanceof ApiError ? current.error.message : "مقدرناش نحمّل التقرير، جرّبي تاني"} onRetry={() => current.refetch()} /></div>
      ) : (
        <>
          {kind === "performance" && perf.data ? <PerformanceView data={perf.data} /> : null}
          {kind === "attendance" && att.data ? <AttendanceView data={att.data} /> : null}
          {kind === "parents" && parents.data ? <ParentReportsView key={`${groupId}-${month}`} data={parents.data} brand={branding?.display_name ?? ""} /> : null}
          {kind === "exam" && exam.data ? <ExamView data={exam.data} /> : null}
          {kind === "subscriptions" && subs.data ? <SubscriptionsView data={subs.data} brand={branding?.display_name ?? ""} /> : null}
          {!current.data ? <div className="ds-skel mt-4 h-[260px] rounded-[26px]" aria-busy="true" /> : null}
        </>
      )}
    </div>
  );
}
