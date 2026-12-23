"use client";

import Link from "next/link";
import { CalendarDays, Download, MessageCircle, Pencil } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { useBranding } from "@/hooks/use-branding";
import { useAttendanceSheet, useLiveSessions, useUpdateAttendance } from "@/hooks/use-live-sessions";
import { api, ApiError, saveBlob } from "@/lib/api";
import {
  PENCIL_CHOICES, STATUS_META, cairoTime, defaultSession, minutesLate, phaseOf, pillLabel, pillSessions, sessionLine, weekday,
} from "@/lib/attendance";
import type { AdminLiveSession, AttendanceRow, AttendanceSheet, FollowUpRow } from "@/lib/types";
import { cn } from "@/lib/utils";
import { absentMessage, followUpMessage, lateMessage, normalizeEgyptPhone, waLink } from "@/lib/whatsapp";

const DAY_MS = 86_400_000;

/** Sessions near today for the pills and the "كل الحصص" list (bounded, stable per day). */
function useNearbySessions() {
  const range = useMemo(() => {
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);
    return { from: new Date(today.getTime() - 45 * DAY_MS).toISOString(), to: new Date(today.getTime() + 31 * DAY_MS).toISOString() };
  }, []);
  return useLiveSessions(range);
}

/** SPEC §10 / design Admin-Attendance: the live roster fills itself as students join from the platform. */
export function AttendanceScreen({ sessionId }: { sessionId: number | null }) {
  const sessions = useNearbySessions();
  const list = sessions.data ?? [];
  const chosen = sessionId ?? defaultSession(list)?.id ?? null;
  const sheet = useAttendanceSheet(chosen);

  if (sessions.error) return <ErrorState message={sessions.error instanceof ApiError ? sessions.error.message : "مقدرناش نحمّل الحصص، جرّبي تاني"} onRetry={() => sessions.refetch()} />;

  return (
    <div className="ds-admin-page">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="text-sm font-semibold text-accent">الحصص اللايف</div>
          <h1 className="mt-1 text-[28px] font-bold sm:text-[32px]">الحضور والغياب</h1>
        </div>
        {list.length ? <SessionPills sessions={list} selected={chosen} /> : null}
      </header>

      {sessions.isLoading || (chosen !== null && sheet.isLoading) ? (
        <div className="mt-5 flex flex-col gap-4">
          <Skeleton className="h-40 rounded-[28px]" />
          <Skeleton className="h-96 rounded-[24px]" />
        </div>
      ) : chosen === null ? (
        <div className="mt-6">
          <EmptyState
            icon={CalendarDays}
            title="مفيش حصص قريبة"
            description="اعملي حصة لايف من صفحة الحصص، والحضور هيتسجّل لوحده أول ما الطلبة يدخلوا من المنصة."
          />
          <div className="mt-3 text-center">
            <Link href="/admin/live" className="text-sm text-accent underline">صفحة الحصص</Link>
          </div>
        </div>
      ) : sheet.error || !sheet.data ? (
        <div className="mt-5">
          <ErrorState message={sheet.error instanceof ApiError ? sheet.error.message : "مقدرناش نحمّل الحضور، جرّبي تاني"} onRetry={() => sheet.refetch()} />
        </div>
      ) : (
        <Roster sheet={sheet.data} />
      )}
    </div>
  );
}

function SessionPills({ sessions, selected }: { sessions: AdminLiveSession[]; selected: number | null }) {
  const [all, setAll] = useState(false);
  const nav = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!all) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !nav.current?.contains(e.target as Node)) setAll(false);
    };
    document.addEventListener("keydown", close);
    document.addEventListener("pointerdown", close);
    return () => {
      document.removeEventListener("keydown", close);
      document.removeEventListener("pointerdown", close);
    };
  }, [all]);
  const pills = pillSessions(sessions, selected);
  const sorted = [...sessions].sort((a, b) => Date.parse(b.starts_at) - Date.parse(a.starts_at));
  const pill = "inline-flex min-h-11 items-center rounded-full border px-4 text-sm transition-colors";
  return (
    <nav ref={nav} aria-label="الحصص" className="relative flex flex-wrap gap-2">
      {pills.map((s) => (
        <Link
          key={s.id}
          href={`/admin/attendance/${s.id}`}
          aria-current={s.id === selected ? "page" : undefined}
          className={cn(pill, s.id === selected ? "border-primary bg-primary text-primary-fg" : "border-border bg-surface text-text hover:border-accent")}
        >
          {pillLabel(s.starts_at)}
        </Link>
      ))}
      <button type="button" aria-expanded={all} onClick={() => setAll((v) => !v)} className={cn(pill, "border-border bg-surface text-text hover:border-accent")}>
        كل الحصص
      </button>
      {all ? (
        <ul className="absolute end-0 top-full z-20 mt-2 max-h-80 w-[min(92vw,360px)] overflow-auto rounded-[18px] border border-border bg-surface p-1.5 shadow-[var(--shadow-2)]">
          {sorted.map((s) => (
            <li key={s.id}>
              <Link href={`/admin/attendance/${s.id}`} onClick={() => setAll(false)} className="flex min-h-11 items-center justify-between gap-3 rounded-xl px-3 py-2 text-sm hover:bg-primary-soft">
                <bdi dir="ltr" className="truncate">{s.title}</bdi>
                <span className="flex-none text-xs text-text-muted">{pillLabel(s.starts_at)} · {cairoTime(s.starts_at)}</span>
              </Link>
            </li>
          ))}
          <li className="mt-1 border-t border-border pt-1">
            <Link href="/admin/live" className="flex min-h-11 items-center rounded-xl px-3 text-sm font-semibold text-accent-fg hover:bg-primary-soft">كل الحصص اللايف</Link>
          </li>
        </ul>
      ) : null}
    </nav>
  );
}

// ------------------------------------------------------------------------------------ roster ----

function sortRows(rows: AttendanceRow[]): AttendanceRow[] {
  // Who joined first, then everyone else by name (stable while the roster polls).
  return [...rows].sort((a, b) => {
    if (a.joined_at && b.joined_at) return Date.parse(a.joined_at) - Date.parse(b.joined_at);
    if (a.joined_at || b.joined_at) return a.joined_at ? -1 : 1;
    return a.full_name.localeCompare(b.full_name, "ar");
  });
}

function Roster({ sheet }: { sheet: AttendanceSheet }) {
  const { session, counts } = sheet;
  const phase = phaseOf(session);
  const rows = sortRows(sheet.students);
  const [picked, setPicked] = useState<number | null>(null);
  const [editing, setEditing] = useState<number | null>(null);
  const update = useUpdateAttendance(session.id);
  const needsMessage = rows.filter((r) => r.status === "late" || r.status === "absent");
  const target = rows.find((r) => r.student_id === picked) ?? needsMessage[0] ?? null;

  async function exportXlsx() {
    try {
      const { blob, filename } = await api.getBlob(`/admin/live-sessions/${session.id}/attendance.xlsx`);
      saveBlob(blob, filename || "attendance.xlsx");
    } catch {
      // toast shown globally
    }
  }

  const tiles = [
    { label: "حاضر", n: counts.present, bg: "rgba(126,224,176,.14)", fg: "#9BEBC4" },
    { label: "متأخر", n: counts.late, bg: "rgba(242,196,107,.16)", fg: "#F7D58A" },
    phase === "ended"
      ? { label: "غايب", n: counts.absent, bg: "rgba(255,123,123,.14)", fg: "#FFB1B1" }
      : { label: "لسه", n: counts.unmarked + counts.absent, bg: "rgba(255,123,123,.14)", fg: "#FFB1B1" },
    ...(counts.excused ? [{ label: "بعذر", n: counts.excused, bg: "rgba(160,174,255,.16)", fg: "#C3CCFF" }] : []),
  ];

  return (
    <>
      <section className="relative mt-5 overflow-hidden rounded-[28px] bg-deep p-5 text-on-dark sm:p-6" aria-label="الحصة">
        <div aria-hidden className="pointer-events-none absolute -left-[80px] -top-[110px] size-[280px] rounded-full bg-accent opacity-25 blur-[70px]" />
        <div className="relative flex flex-wrap items-center gap-5">
          <div className="min-w-[min(100%,320px)] flex-1">
            <PhaseChip phase={phase} />
            <h2 className="mt-2.5 text-[19px] font-semibold sm:text-[21px]">
              <bdi dir="rtl">{session.group_name ?? session.course_title}</bdi>
              {(session.group_name ?? "").includes(weekday(session.starts_at)) ? "" : ` · ${weekday(session.starts_at)}`} · <bdi dir="ltr">{session.title}</bdi>
            </h2>
            <p className="mt-1 text-[13px] text-on-dark-muted">{sessionLine(session)}</p>
          </div>
          <div className="flex flex-wrap gap-2.5">
            {tiles.map((t) => (
              <div key={t.label} className="min-w-[72px] rounded-[18px] px-3.5 py-2.5 text-center" style={{ background: t.bg, color: t.fg }}>
                <div className="font-num text-[26px] font-bold leading-none">{t.n}</div>
                <div className="mt-1 text-xs">{t.label}</div>
              </div>
            ))}
          </div>
          <button type="button" onClick={exportXlsx} className="ds-press flex min-h-11 items-center gap-1.5 rounded-full border border-on-dark-line px-4 text-[13px] text-on-dark-muted hover:text-on-dark">
            <Download size={14} aria-hidden /> Excel
          </button>
        </div>
      </section>

      <div className="mt-4 flex flex-wrap items-start gap-4">
        <section className="min-w-0 flex-[1_1_560px] rounded-[24px] border border-border bg-surface p-2 sm:p-3" aria-label="الطلبة">
          <div className="hidden grid-cols-[minmax(0,1fr)_110px_120px_100px] gap-3 px-3 py-2 text-xs text-text-muted sm:grid">
            <span>الطالب</span>
            <span>دخل الساعة</span>
            <span>الحالة</span>
            <span />
          </div>
          {rows.length === 0 ? (
            <p className="p-4 text-sm text-text-muted">مفيش طلبة في الجروب ده.</p>
          ) : (
            <ul>
              {rows.map((r) => (
                <RosterRow
                  key={r.student_id}
                  row={r}
                  startsAt={session.starts_at}
                  editing={editing === r.student_id}
                  onEdit={() => setEditing(editing === r.student_id ? null : r.student_id)}
                  onPickWa={() => setPicked(r.student_id)}
                  picked={target?.student_id === r.student_id}
                  pending={update.isPending && update.variables?.studentId === r.student_id}
                  onStatus={(status) => {
                    update.mutate({ studentId: r.student_id, status }, { onSuccess: () => setEditing(null) });
                  }}
                />
              ))}
            </ul>
          )}
        </section>

        <aside className="flex min-w-[min(100%,300px)] flex-[1_1_300px] flex-col gap-4 lg:max-w-[360px]">
          <Rules threshold={sheet.late_threshold_minutes} />
          <WhatsAppCard row={target} session={session} />
          <FollowUp rows={sheet.follow_up} />
        </aside>
      </div>
    </>
  );
}

function PhaseChip({ phase }: { phase: "upcoming" | "live" | "ended" }) {
  if (phase === "live") {
    return (
      <span className="inline-flex items-center gap-2 rounded-full bg-[rgba(229,83,75,.18)] px-3 py-1 text-xs font-semibold text-[#FFB1B1]">
        <span aria-hidden className="size-2 animate-pulse rounded-full bg-[#E5534B]" />
        لايف دلوقتي
      </span>
    );
  }
  return (
    <span className="inline-flex rounded-full bg-on-dark-tint px-3 py-1 text-xs text-on-dark-muted">
      {phase === "upcoming" ? "الحصة الجاية" : "الحصة خلصت · الغياب اتسجّل لوحده"}
    </span>
  );
}

function StatusBadge({ status }: { status: AttendanceRow["status"] }) {
  const m = STATUS_META[status];
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium" style={{ background: m.soft, color: m.text }}>
      <i aria-hidden className="size-1.5 rounded-full" style={{ background: m.dot }} />
      {m.label}
    </span>
  );
}

function RosterRow({
  row, startsAt, editing, onEdit, onPickWa, picked, pending, onStatus,
}: {
  row: AttendanceRow; startsAt: string; editing: boolean; onEdit: () => void; onPickWa: () => void; picked: boolean; pending: boolean;
  onStatus: (status: string) => void;
}) {
  const late = row.status === "late" ? minutesLate(row.joined_at, startsAt) : null;
  const joined = row.joined_at ? cairoTime(row.joined_at) : "—";
  return (
    <li className={cn("rounded-[16px] transition-colors", picked ? "bg-primary-soft" : "hover:bg-primary-soft/60")}>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-3 py-2.5 sm:grid-cols-[minmax(0,1fr)_110px_120px_100px]">
        <span className="flex min-w-0 items-center gap-2.5">
          <span aria-hidden className="flex size-9 flex-none items-center justify-center rounded-full bg-primary-soft text-sm font-semibold text-primary-soft-fg">
            {row.full_name.trim().charAt(0)}
          </span>
          <span className="min-w-0">
            <span className="block truncate text-sm font-medium">{row.full_name}</span>
            <span className="block text-xs text-text-muted sm:hidden">
              {joined}
              {late ? ` · +${late} د` : ""}
            </span>
          </span>
        </span>
        <span className="hidden font-num text-sm sm:block">
          {joined}
          {late ? <span className="ms-1 text-xs text-warning-fg">+{late} د</span> : null}
        </span>
        <span className="hidden sm:block"><StatusBadge status={row.status} /></span>
        <span className="flex items-center justify-end gap-1.5">
          <span className="sm:hidden"><StatusBadge status={row.status} /></span>
          {row.status === "late" || row.status === "absent" ? (
            <button
              type="button"
              onClick={onPickWa}
              aria-label={`واتساب لولي أمر ${row.full_name}`}
              className="flex size-11 items-center justify-center rounded-full bg-[#E6F5EC] text-[#17663C] hover:bg-[#d2eedd]"
            >
              <MessageCircle size={15} aria-hidden />
            </button>
          ) : null}
          <button
            type="button"
            onClick={onEdit}
            aria-expanded={editing}
            aria-label={`غيّري حالة ${row.full_name}`}
            className="flex size-11 items-center justify-center rounded-full border border-border text-text-muted hover:border-accent hover:text-text"
          >
            <Pencil size={14} aria-hidden />
          </button>
        </span>
      </div>
      {editing ? (
        <div className="flex flex-wrap items-center gap-1.5 px-3 pb-3" role="group" aria-label={`حالة ${row.full_name}`}>
          {PENCIL_CHOICES.map((s) => (
            <button
              key={s}
              type="button"
              disabled={pending}
              aria-pressed={row.status === s}
              onClick={() => onStatus(s)}
              className={cn("min-h-11 rounded-full border px-4 text-sm disabled:opacity-60", row.status === s ? "border-transparent" : "border-border bg-surface")}
              style={row.status === s ? { background: STATUS_META[s].soft, color: STATUS_META[s].text } : undefined}
            >
              {STATUS_META[s].label}
            </button>
          ))}
          <span className="text-xs text-text-muted">«بعذر» بس لو ولي الأمر بلّغ</span>
        </div>
      ) : null}
    </li>
  );
}

// ------------------------------------------------------------------------------------- aside ----

function Rules({ threshold }: { threshold: number }) {
  const rules: { status: keyof typeof STATUS_META; text: string }[] = [
    { status: "present", text: `دخل الحصة من المنصة قبل ما يعدّي ${threshold} دقيقة` },
    { status: "late", text: `دخل بعد أول ${threshold} دقيقة` },
    { status: "absent", text: "الحصة خلصت وهو مادخلش" },
    { status: "excused", text: "بالقلم بس، لو ولي الأمر بلّغ" },
  ];
  return (
    <div className="rounded-[24px] border border-border bg-surface p-5">
      <h2 className="text-base font-semibold">بيتسجّل لوحده</h2>
      <ul className="mt-3 flex flex-col gap-2.5 text-[13px]">
        {rules.map((r) => (
          <li key={r.status} className="flex items-start gap-2.5">
            <i aria-hidden className="mt-1.5 size-2 flex-none rounded-full" style={{ background: STATUS_META[r.status].dot }} />
            <span>
              <strong>{STATUS_META[r.status].label}:</strong> {r.text}
            </span>
          </li>
        ))}
      </ul>
      <div className="mt-4 flex items-center gap-2 text-[13px] text-text-muted">
        التأخير يبدأ بعد
        <span className="rounded-lg bg-primary-soft px-2 py-0.5 font-num text-base font-bold text-text">{threshold}</span>
        دقيقة
        <Link href="/admin/settings" className="ms-auto inline-flex min-h-11 items-center px-2 text-[13px] font-semibold text-accent-fg underline">غيّريها</Link>
      </div>
    </div>
  );
}

function WhatsAppCard({ row, session }: { row: AttendanceRow | null; session: AdminLiveSession }) {
  const { data: branding } = useBranding();
  const brand = branding?.display_name ?? "";
  if (!row) {
    return (
      <div className="rounded-[24px] border border-border bg-surface p-5 text-sm text-text-muted">
        <h2 className="mb-1.5 text-base font-semibold text-text">رسايل أولياء الأمور</h2>
        لما حد يتأخر أو يغيب، رسالة ولي أمره هتظهر هنا جاهزة.
      </div>
    );
  }
  const text = row.status === "late"
    ? lateMessage({ name: row.full_name, startsAt: session.starts_at, joinedAt: row.joined_at, brand })
    : absentMessage({ name: row.full_name, startsAt: session.starts_at, brand });
  const href = waLink(row.guardian_phone, text);
  const phone = normalizeEgyptPhone(row.guardian_phone);
  return (
    <div className="rounded-[24px] border border-[#CDEBD9] bg-[#F3FBF6] p-5 text-[#17331F]">
      <div className="flex items-center gap-3">
        <span aria-hidden className="flex size-10 flex-none items-center justify-center rounded-full bg-[#25D366] text-white">
          <MessageCircle size={19} />
        </span>
        <div className="min-w-0">
          <div className="truncate text-sm font-semibold">رسالة لولي أمر {row.full_name}</div>
          <div dir="ltr" className="text-end font-num text-xs opacity-75">{phone ? `+${phone}` : "مفيش رقم لولي الأمر"}</div>
        </div>
      </div>
      <p className="mt-3 whitespace-pre-line rounded-[16px] bg-white p-3.5 text-[13px] leading-6 shadow-[0_1px_0_rgba(23,51,31,.08)]">{text}</p>
      {href ? (
        <a href={href} target="_blank" rel="noreferrer" className="ds-press mt-3 flex h-11 items-center justify-center gap-2 rounded-[14px] bg-[#128C4B] text-sm font-semibold text-white">
          <MessageCircle size={16} aria-hidden /> افتح واتساب بالرسالة دي
        </a>
      ) : (
        <span aria-disabled className="mt-3 flex h-11 items-center justify-center gap-2 rounded-[14px] bg-[#128C4B] text-sm font-semibold text-white opacity-50">
          ضيفي رقم ولي الأمر من صفحة الطالب
        </span>
      )}
      <p className="mt-2.5 text-xs opacity-75">مفيش حاجة بتتبعت لوحدها. الزرار بيفتح شات ولي الأمر والرسالة مكتوبة، وإنتي اللي بتدوسي إرسال.</p>
    </div>
  );
}

function FollowUp({ rows }: { rows: FollowUpRow[] }) {
  const { data: branding } = useBranding();
  const brand = branding?.display_name ?? "";
  return (
    <div className="rounded-[24px] bg-[#FDEDEB] p-5 text-[#5E1A14]">
      <h2 className="text-base font-semibold text-[#9B2C22]">محتاجين متابعة</h2>
      {rows.length ? (
        <ul className="mt-2.5 flex flex-col gap-2 text-[13px]">
          {rows.map((r) => {
            const href = waLink(r.guardian_phone, followUpMessage({ name: r.full_name, reason: r.reason, count: r.count, brand }));
            return (
              <li key={`${r.student_id}-${r.reason}`} className="flex items-center gap-2">
                <span className="min-w-0 flex-1">
                  <strong>{r.full_name}</strong> · {r.reason === "absent_streak" ? "غاب آخر حصتين ورا بعض" : `اتأخر ${r.count} مرات الشهر ده`}
                </span>
                {href ? (
                  <a href={href} target="_blank" rel="noreferrer" aria-label={`واتساب لولي أمر ${r.full_name}`} className="flex size-11 flex-none items-center justify-center rounded-full bg-white/70 text-[#17663C]">
                    <MessageCircle size={15} aria-hidden />
                  </a>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="mt-2 text-[13px] opacity-80">مفيش حد محتاج متابعة دلوقتي.</p>
      )}
      <p className="mt-3 text-xs opacity-70">غياب حصتين ورا بعض، أو تأخير 4 مرات أو أكتر في نفس الشهر.</p>
    </div>
  );
}
