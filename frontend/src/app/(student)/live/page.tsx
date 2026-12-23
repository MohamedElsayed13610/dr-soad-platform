"use client";

import Image from "next/image";
import { ArrowLeft, PlayCircle } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { ErrorState } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { useBranding } from "@/hooks/use-branding";
import { useJoinLiveSession, useMyLivePage } from "@/hooks/use-my-live-sessions";
import { ApiError } from "@/lib/api";
import {
  PAST_STATUS, countdown, donut, lateAfter, liveChip, pastDate, pastLabel, phaseOf, time, weekStrip, whenLabel,
} from "@/lib/live";
import { safeHref } from "@/lib/safe-url";
import type { LivePage, LiveSessionCard } from "@/lib/types";
import { cn } from "@/lib/utils";

/** A clock for the countdown: every second within a day of the session, else every 30 s. */
function useClock(next: LiveSessionCard | null): number {
  const [now, setNow] = useState(() => Date.now());
  const near = !!next && Date.parse(next.starts_at) - now < 86_400_000;
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), near ? 1000 : 30_000);
    return () => window.clearInterval(id);
  }, [near]);
  return now;
}

/** SPEC §10 / design Student-Live. */
export default function StudentLivePage() {
  const { data, isLoading, error, refetch } = useMyLivePage();

  if (isLoading) {
    return (
      <div className="flex flex-col gap-5">
        <Skeleton className="h-12 w-72" />
        <Skeleton className="h-[300px] rounded-[34px]" />
        <Skeleton className="h-32 rounded-[22px]" />
      </div>
    );
  }
  if (error || !data) return <ErrorState message={error instanceof ApiError ? error.message : "مقدرناش نحمّل الحصص، جرّب تاني"} onRetry={() => refetch()} />;
  return <LiveScreen page={data} refetch={refetch} />;
}

function LiveScreen({ page, refetch }: { page: LivePage; refetch: () => void }) {
  const now = useClock(page.next);
  const ended = useRef<number | null>(null);
  const next = page.next;
  const phase = next ? phaseOf(next, now) : null;

  // The session on screen just ended: fetch once for the next one.
  useEffect(() => {
    if (next && phase === "ended" && ended.current !== next.id) {
      ended.current = next.id;
      refetch();
    }
  }, [next, phase, refetch]);

  const title = page.group_name ? `${page.group_name}${page.schedule_text && !page.group_name.includes(page.schedule_text) ? ` · ${page.schedule_text}` : ""}` : "حصصي";

  return (
    <div>
      <header>
        <div className="text-sm font-semibold text-text-muted">الحصص اللايف</div>
        <h1 className="mt-1 font-display text-[34px] font-normal leading-tight sm:text-[44px]"><bdi dir="rtl">{title}</bdi></h1>
      </header>

      <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-12">
        <Hero page={page} now={now} />
        <MyAttendance counts={page.attendance} />
        <Week page={page} now={now} />
        <Past page={page} />
      </div>
    </div>
  );
}

// -------------------------------------------------------------------------------------- hero ----

function Hero({ page, now }: { page: LivePage; now: number }) {
  const { data: branding } = useBranding();
  const brand = branding?.display_name ?? "";
  const join = useJoinLiveSession();
  const next = page.next;
  const phase = next ? phaseOf(next, now) : null;

  async function enter() {
    if (!next) return;
    try {
      const result = await join.mutateAsync(next.id);
      // Same-tab navigation right after recording attendance (spec Q3/A19), not a new tab.
      const target = safeHref(result.join_url);
      if (target) window.location.assign(target);
    } catch (err) {
      if (err instanceof ApiError && err.code === "JOIN_NOT_OPEN") toast.error("زرار الدخول لسه ما فتحش");
      else if (err instanceof ApiError && err.code === "SESSION_ENDED") toast.error("الحصة دي خلصت");
      // anything else is shown globally
    }
  }

  const joined = next && (next.my_attendance.status === "present" || next.my_attendance.status === "late");
  const minutes = next ? Math.round((Date.parse(next.ends_at) - Date.parse(next.starts_at)) / 60_000) : 0;

  return (
    <section className="ds-rise relative flex min-h-[300px] flex-wrap items-center gap-6 overflow-hidden rounded-[34px] bg-deep p-6 text-on-dark sm:p-[30px] lg:col-span-8" aria-label="الحصة الجاية">
      <div aria-hidden className="pointer-events-none absolute -left-[140px] -top-[180px] size-[460px] rounded-full bg-accent opacity-30 blur-[80px]" />
      <div className="relative min-w-0 flex-[1_1_320px]">
        {!next || phase === "ended" ? (
          <>
            <h2 className="text-[24px] font-bold">مفيش حصص جاية دلوقتي</h2>
            <p className="mt-2 text-[15px] text-on-dark-muted">أول ما الحصة الجاية تتحدد هتلاقيها هنا بالعد التنازلي.</p>
          </>
        ) : (
          <>
            {phase === "live" ? (
              <div className="inline-flex items-center gap-2.5 rounded-full bg-[rgba(126,224,176,.15)] px-3.5 py-[7px] text-[13px] text-[#9BEBC4]">
                <span aria-hidden className="ds-eq flex h-3.5 items-end gap-0.5"><span /><span /><span /></span>
                {liveChip(next.starts_at, now)}
              </div>
            ) : (
              <div className="inline-flex items-center gap-2 rounded-full bg-on-dark-tint px-3.5 py-[7px] text-[13px] text-[#F3B6C6]">
                الحصة الجاية · {whenLabel(next.starts_at, now)}
              </div>
            )}
            <h2 dir="ltr" className="mb-1.5 mt-3.5 text-right text-[26px] font-bold sm:text-[30px]">{next.title}</h2>
            <div className="text-[15px] text-[#E9C9D3]">{brand ? `مع ${brand} · ` : ""}{minutes} دقيقة</div>

            {phase === "upcoming" || phase === "open" ? (
              <div className="mt-5 flex gap-2.5" role="timer" aria-label="فاضل على الحصة">
                {countdown(next.starts_at, now).map((c) => (
                  <div key={c.l} className="min-w-[70px] rounded-2xl bg-[rgba(252,239,243,.08)] p-2.5 text-center">
                    <div className="font-num text-[30px] font-bold leading-tight">{c.v}</div>
                    <div className="text-xs text-[#F3B6C6]">{c.l}</div>
                  </div>
                ))}
              </div>
            ) : null}

            {phase === "upcoming" ? (
              <div className="mt-3.5 text-[13px] text-[#E9C9D3]">زرار الدخول بيفتح قبل الحصة بـ {page.join_open_minutes} دقايق</div>
            ) : (
              <>
                <button
                  type="button"
                  onClick={enter}
                  disabled={join.isPending}
                  className={cn(
                    "ds-tap mt-[22px] inline-flex items-center gap-2.5 rounded-full bg-accent px-[30px] py-4 text-[18px] font-bold text-on-accent transition-transform hover:-translate-y-0.5 hover:scale-[1.03] disabled:opacity-70",
                    !joined && "ds-glow",
                  )}
                >
                  {joined ? "ارجع للحصة" : "ادخل الحصة"}
                  <ArrowLeft size={20} aria-hidden />
                </button>
                <div className="mt-3.5 text-[13px] text-[#F7D58A]">
                  {joined
                    ? `اتسجّل حضورك${next.my_attendance.status === "late" ? " متأخر" : ""}${next.my_attendance.joined_at ? ` الساعة ${time(next.my_attendance.joined_at)}` : ""}`
                    : `حضورك بيتسجّل أول ما تدخل · لو دخلت بعد ${lateAfter(next.starts_at, page.late_threshold_minutes)} هتتسجّل متأخر`}
                </div>
              </>
            )}
          </>
        )}
      </div>
      <div className="relative mx-auto size-[150px] flex-none overflow-hidden rounded-full border-[5px] border-[rgba(243,182,198,.5)] bg-accent sm:mx-0 sm:size-[200px]">
        <Image src="/dr-soad.png" alt={brand} width={250} height={325} className="-ms-[19px] mt-1.5 w-[188px] max-w-none sm:-ms-[25px] sm:mt-2 sm:w-[250px]" />
      </div>
    </section>
  );
}

// -------------------------------------------------------------------------------- attendance ----

function MyAttendance({ counts }: { counts: LivePage["attendance"] }) {
  const d = donut(counts);
  const r = 42;
  const c = 2 * Math.PI * r;
  const gap = d.arcs.length > 1 ? 2.5 : 0; // the 2px surface gap between segments
  return (
    <section className="ds-rise rounded-[30px] border border-border bg-surface p-6 lg:col-span-4" aria-labelledby="my-attendance">
      <h2 id="my-attendance" className="text-[17px] font-semibold">حضوري</h2>
      <div className="mt-3.5 flex items-center gap-4">
        <svg viewBox="0 0 100 100" className="size-[120px] flex-none -rotate-90" aria-hidden>
          <circle cx="50" cy="50" r={r} fill="none" stroke="currentColor" strokeWidth="12" className="text-border" />
          {d.arcs.map((a) => (
            <circle
              key={a.key}
              cx="50" cy="50" r={r} fill="none" stroke={a.color} strokeWidth="12"
              strokeDasharray={`${Math.max(0, a.size * c - gap)} ${c}`}
              strokeDashoffset={-a.start * c}
            />
          ))}
          <text x="50" y="50" transform="rotate(90 50 50)" textAnchor="middle" dominantBaseline="central" className="fill-text font-num text-[20px] font-bold">
            {d.rate === null ? "—" : `${d.rate}%`}
          </text>
        </svg>
        <ul className="flex flex-col gap-2 text-[13px]">
          {d.parts.map((p) => (
            <li key={p.key} className="flex items-center gap-2">
              <i aria-hidden className="size-2.5 rounded-[3px]" style={{ background: p.color }} />
              {p.label} <span className="font-num font-semibold">{p.n}</span>
            </li>
          ))}
        </ul>
      </div>
      <p className="mt-3.5 text-xs leading-[1.7] text-text-muted">
        {d.total ? `حضرت ${counts.present + counts.late} من ${d.total} حصة. ` : "لسه مفيش حصص خلصت. "}
        كل حصة بتحضرها بتظهر لولي أمرك في البوابة
      </p>
    </section>
  );
}

// -------------------------------------------------------------------------------------- week ----

function Week({ page, now }: { page: LivePage; now: number }) {
  const days = weekStrip(page.week, now);
  return (
    <section className="lg:col-span-12" aria-labelledby="this-week">
      <h2 id="this-week" className="mb-3 text-[18px] font-bold">الأسبوع ده</h2>
      <ol className="-mx-1 flex snap-x gap-2.5 overflow-x-auto px-1 pb-1 lg:grid lg:grid-cols-7 lg:overflow-visible">
        {days.map((d) => (
          <li
            key={d.key}
            aria-current={d.today ? "date" : undefined}
            className={cn(
              "ds-tap min-h-[110px] min-w-[112px] flex-none snap-start rounded-[22px] border p-3.5 transition-transform hover:-translate-y-1 lg:min-w-0",
              d.today ? "border-transparent bg-[#3A1240] text-[#FCEFF3]" : d.items.length ? "border-border bg-surface" : "border-border bg-surface-2",
            )}
          >
            <div className="text-xs opacity-80">{d.day}</div>
            <div className="font-num text-[24px] font-bold">{d.date}</div>
            {d.items.map((it, i) => (
              <div
                key={i}
                dir={it.kind === "session" ? "ltr" : undefined}
                className={cn(
                  "mt-2 rounded-[10px] px-2 py-1.5 text-xs",
                  it.today ? "bg-accent text-on-accent" : it.kind === "exam" ? "bg-[#F6EEFB] text-[#4B2A5C]" : "bg-primary-soft text-primary-soft-fg",
                  it.kind === "session" && "text-right",
                )}
              >
                {it.text}
              </div>
            ))}
          </li>
        ))}
      </ol>
    </section>
  );
}

// -------------------------------------------------------------------------------------- past ----

function Past({ page }: { page: LivePage }) {
  return (
    <section className="rounded-[28px] border border-border bg-surface px-3.5 py-2.5 lg:col-span-12" aria-labelledby="past-sessions">
      <div className="flex flex-wrap items-center justify-between gap-2 p-2.5">
        <h2 id="past-sessions" className="text-[17px] font-semibold">الحصص اللي فاتت</h2>
        <span className="text-[13px] text-text-muted">التسجيل بيتحط في الدروس بعد الحصة</span>
      </div>
      {page.past.length === 0 ? (
        <p className="border-t border-border px-2.5 py-4 text-sm text-text-muted">لسه مفيش حصص فاتت.</p>
      ) : (
        <ul>
          {page.past.map((p) => {
            const m = PAST_STATUS[p.status];
            // The API's own access-checked redirect (SECURITY.md B4), never the stored link.
            const href = p.recording_open_url?.startsWith("/api/") ? p.recording_open_url : null;
            return (
              <li
                key={p.id}
                className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 rounded-xl border-t border-border px-2.5 py-3 transition-colors hover:bg-primary-soft/60 sm:grid-cols-[150px_minmax(0,1fr)_120px_150px]"
              >
                <span className="text-[13px] text-text-muted">{pastDate(p.starts_at)}</span>
                <span dir="ltr" className="col-start-1 row-start-2 text-right text-[15px] font-medium sm:col-start-auto sm:row-start-auto">{p.title}</span>
                <span className="justify-self-end rounded-full px-3 py-1 text-xs sm:justify-self-start" style={{ background: m.bg, color: m.fg }}>
                  {pastLabel(p.status, p.minutes_late)}
                </span>
                {href ? (
                  <a href={href} target="_blank" rel="noreferrer" className="flex min-h-11 items-center gap-1.5 justify-self-end text-[13px] font-semibold text-primary-soft-fg underline-offset-4 hover:underline sm:justify-self-start">
                    <PlayCircle size={15} aria-hidden /> شوف التسجيل
                  </a>
                ) : (
                  <span className="justify-self-end text-xs text-text-muted sm:justify-self-start">التسجيل لسه ما نزلش</span>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
