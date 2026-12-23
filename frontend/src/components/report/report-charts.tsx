"use client";

import { bigScore } from "@/lib/report";
import type { AttemptReport, ReportLesson } from "@/lib/types";

const card = "rounded-[28px] border border-border bg-surface p-6";

/** Correct / wrong / skipped. 2px gaps between segments; the legend carries the counts. */
export function ResultDonut({ correct, wrong, skipped }: { correct: number; wrong: number; skipped: number }) {
  const total = correct + wrong + skipped;
  const r = 70;
  const c = 2 * Math.PI * r;
  const parts = [
    { key: "correct", label: "صح", value: correct, color: "var(--res-correct)" },
    { key: "wrong", label: "غلط", value: wrong, color: "var(--res-wrong)" },
    { key: "skipped", label: "متروك", value: skipped, color: "var(--res-skip)" },
  ];
  const shown = parts.filter((p) => p.value > 0);
  const gap = shown.length > 1 ? 2 : 0;
  let offset = 0;
  return (
    <div className={card}>
      <div className="text-[13px] font-semibold text-text-muted">صح وغلط</div>
      <div className="my-3.5 flex justify-center">
        <svg viewBox="0 0 180 180" className="size-[180px] -rotate-90" role="img" aria-label={`صح ${correct}، غلط ${wrong}، متروك ${skipped} من ${total}`}>
          <circle cx="90" cy="90" r={r} fill="none" stroke="var(--surface-2)" strokeWidth="26" />
          {shown.map((p) => {
            const len = (p.value / total) * c;
            const seg = (
              <circle key={p.key} cx="90" cy="90" r={r} fill="none" stroke={p.color} strokeWidth="26"
                strokeDasharray={`${Math.max(0, len - gap)} ${c}`} strokeDashoffset={-offset}>
                <title>{`${p.label}: ${p.value} من ${total}`}</title>
              </circle>
            );
            offset += len;
            return seg;
          })}
          <text x="90" y="90" transform="rotate(90 90 90)" textAnchor="middle" dominantBaseline="central" className="fill-current font-num text-[26px] font-bold">
            {correct}/{total}
          </text>
        </svg>
      </div>
      <table className="sr-only">
        <caption>صح وغلط</caption>
        <tbody>
          {parts.map((p) => (
            <tr key={p.key}>
              <th scope="row">{p.label}</th>
              <td>{p.value} من {total}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div aria-hidden className="flex justify-center gap-4 text-[13px]">
        {parts.map((p) => (
          <span key={p.key} className="flex items-center gap-1.5">
            <i aria-hidden className="size-2.5 rounded-full" style={{ background: p.color }} />
            {p.label} {p.value}
          </span>
        ))}
      </div>
    </div>
  );
}

const short = (name: string) => (name.length > 16 ? `${name.slice(0, 15)}…` : name);

/** Per-lesson percentage. A radar needs three lessons; fewer read better as bars. */
export function LessonRadar({ lessons }: { lessons: ReportLesson[] }) {
  if (lessons.length < 3) {
    return (
      <div className={card}>
        <div className="text-[13px] font-semibold text-text-muted">الأداء في الدروس</div>
        <div className="mt-6 flex flex-col gap-4">
          {lessons.map((l) => (
            <div key={l.key}>
              <div className="flex justify-between text-sm">
                <bdi dir="ltr">{l.name}</bdi>
                <strong className="font-num">{l.percentage}%</strong>
              </div>
              <div className="mt-1.5 h-3 rounded-full bg-surface-2" role="img" aria-label={`${l.name}: ${l.percentage}%`}>
                <div className="h-3 rounded-full bg-[var(--chart-line)]" style={{ width: `${l.percentage}%` }} />
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }
  const cx = 180;
  const cy = 150;
  const R = 100;
  const n = lessons.length;
  const angle = (i: number) => -Math.PI / 2 + (2 * Math.PI * i) / n;
  const at = (i: number, k: number) => [cx + Math.cos(angle(i)) * R * k, cy + Math.sin(angle(i)) * R * k] as const;
  const ring = (k: number) => lessons.map((_, i) => at(i, k).join(",")).join(" ");
  const shape = lessons.map((l, i) => at(i, l.percentage / 100).join(",")).join(" ");
  return (
    <div className={card}>
      <div className="text-[13px] font-semibold text-text-muted">الأداء في الدروس</div>
      <svg viewBox="0 0 360 300" className="mt-2 w-full" role="img" aria-label="نسبة الصح في كل درس">
        {[0.25, 0.5, 0.75, 1].map((k) => (
          <polygon key={k} points={ring(k)} fill="none" stroke="var(--border)" strokeWidth="1" />
        ))}
        {/* The rings' values along the first spoke (R5.5: ticks at 25/50/75/100). */}
        <g className="fill-[var(--text-muted)] font-num" fontSize="12" textAnchor="start">
          {[25, 50, 75, 100].map((v) => (
            <text key={v} x={cx + 4} y={cy - R * (v / 100) + 3} stroke="var(--surface)" strokeWidth="3" paintOrder="stroke">{v}</text>
          ))}
        </g>
        {lessons.map((_, i) => {
          const [x, y] = at(i, 1);
          return <line key={i} x1={cx} y1={cy} x2={x} y2={y} stroke="var(--border)" strokeWidth="1" />;
        })}
        <polygon points={shape} fill="var(--chart-line)" fillOpacity="0.16" stroke="var(--chart-line)" strokeWidth="2" strokeLinejoin="round" />
        {lessons.map((l, i) => {
          const [x, y] = at(i, l.percentage / 100);
          const [lx, ly] = at(i, 1.14);
          const anchor = Math.abs(lx - cx) < 8 ? "middle" : lx > cx ? "start" : "end";
          return (
            <g key={l.key}>
              <circle cx={x} cy={y} r="8" fill="transparent">
                <title>{`${l.name}: ${l.percentage}%`}</title>
              </circle>
              <circle cx={x} cy={y} r="4" fill="var(--chart-line)" stroke="var(--surface)" strokeWidth="2" pointerEvents="none" />
              <text x={lx} y={ly} textAnchor={anchor} dominantBaseline="central" direction="ltr" className="fill-[var(--text-muted)] text-[10px]">
                {short(l.name)}
              </text>
            </g>
          );
        })}
      </svg>
      <table className="sr-only">
        <caption>نسبة الصح في كل درس</caption>
        <tbody>
          {lessons.map((l) => (
            <tr key={l.key}>
              <th scope="row">{l.name}</th>
              <td>{l.percentage}%</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Points for Basics, scaled score for mocks, with the formula. Dark in both modes. */
export function ScoreCard({ report }: { report: AttemptReport }) {
  const big = bigScore(report);
  return (
    <div className="flex flex-col rounded-[28px] bg-deep p-6 text-on-dark">
      <div className="text-[13px] font-semibold text-on-dark-accent">{big.title}</div>
      <div className="flex flex-1 flex-col items-center justify-center gap-3 py-3">
        <div dir="ltr">
          <strong className="font-num text-[64px] leading-none sm:text-[76px]">{big.num}</strong>
          <span className="font-num text-2xl text-on-dark-muted">{big.of}</span>
        </div>
        <div className="h-3.5 w-full rounded-full bg-on-dark-tint">
          <div className="h-3.5 rounded-full bg-accent" style={{ width: `${Math.round(Math.max(0, Math.min(1, big.bar)) * 100)}%` }} />
        </div>
        <div dir="ltr" className="flex w-full justify-between text-xs text-on-dark-muted">
          <span>{big.min}</span>
          <span>{big.max}</span>
        </div>
        <span className="rounded-[14px] bg-on-dark-tint px-3.5 py-2 text-[13px] text-on-dark-accent">{big.formula}</span>
      </div>
    </div>
  );
}
