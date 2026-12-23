"use client";

import { useEffect, useRef, useState } from "react";
import { chartDomain, chartTicks, labelSide, lineYAt } from "@/lib/analytics";
import type { AnalyticsPoint, AnalyticsStage } from "@/lib/types";

const H = 256;
const TOP = 24;
const BASE = 200; // y of the lowest grid line
const LEFT = 44;
const RIGHT = 24;
const MIN_LABEL_GAP = 46;
const LABEL_HALF = 22; // half a value label's width, to look for lines around it

type Pt = { x: number; y: number };
const pathOf = (pts: Pt[]) => pts.map((p, i) => `${i ? "L" : "M"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join("");

/** The design's line of quiz % / mock scaled scores against the group's average (design v2 Main
 *  «السكور قصاد الجروب», PHASE-R R5.5): ticks in quarters, a filled area under her line, the group's
 *  average dashed, the newest (or hovered) value labelled on whichever side keeps clear of both lines.
 *  Drawn at the card's real width so text stays readable on a phone; hover / focus a point for its
 *  exam; a table carries the same numbers for screen readers. */
export function TrendChart({ stage, points, max, who = "إنت", refName = "متوسط الجروب", word: wordProp }: {
  stage: AnalyticsStage;
  points: AnalyticsPoint[];
  max: number;
  /** Her line's name: «إنت» on her own page, «الطالب» on the admin's student file. */
  who?: string;
  /** The dashed line's name: the group's average, or the top score on the group file. */
  refName?: string;
  /** The x-axis word («كويز 1», «امتحان 1»); by stage when left out. */
  word?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(680);
  const [active, setActive] = useState<number | null>(null);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => entry && setWidth(Math.max(260, Math.round(entry.contentRect.width))));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const advanced = stage === "advanced";
  const averages = points.flatMap((p) => (p.group_avg == null ? [] : [p.group_avg]));
  const domain = chartDomain(stage, [...points.map((p) => p.value), ...averages], max);
  const [low, high] = domain;
  const ticks = chartTicks(domain);
  const y = (v: number) => TOP + ((high - v) / (high - low)) * (BASE - TOP);
  const x0 = LEFT + 26;
  const x1 = width - RIGHT;
  const x = (i: number) => (points.length === 1 ? (x0 + x1) / 2 : x0 + (i * (x1 - x0)) / (points.length - 1));
  const spacing = points.length > 1 ? (x1 - x0) / (points.length - 1) : Infinity;
  const every = Math.max(1, Math.ceil(MIN_LABEL_GAP / spacing));
  const dots = points.map((p, i) => ({ ...p, i, cx: x(i), cy: y(p.value), ay: p.group_avg == null ? null : y(p.group_avg) }));
  const main: Pt[] = dots.map((d) => ({ x: d.cx, y: d.cy }));
  // The dashed line breaks where an exam has no group average.
  const refRuns: Pt[][] = [];
  dots.forEach((d) => {
    if (d.ay == null) return void refRuns.push([]);
    if (!refRuns.length) refRuns.push([]);
    refRuns[refRuns.length - 1]!.push({ x: d.cx, y: d.ay });
  });
  const refs = refRuns.filter((run) => run.length);
  const hasRef = averages.length > 0;
  const first = dots[0];
  const lastDot = dots[dots.length - 1];
  const format = (v: number) => (advanced ? String(Math.round(v)) : `${Math.round(v)}%`);
  const word = wordProp ?? (advanced ? "موك" : "كويز");
  const shown = active != null ? dots[active] : lastDot;
  const hovered = active != null ? dots[active] : undefined;

  let labelY = 0;
  if (shown) {
    const around = [shown.cx - LABEL_HALF, shown.cx + LABEL_HALF];
    const near = [
      ...around.map((at) => lineYAt(main, at)),
      ...refs.flatMap((run) => [...around, shown.cx].map((at) => lineYAt(run, at))),
      // A lone dashed point still takes space.
      ...refs.filter((run) => run.length === 1 && run[0]!.x === shown.cx).map((run) => run[0]!.y),
    ].filter((v): v is number => v != null);
    labelY = labelSide(shown.cy, near, 0, BASE) === "above" ? shown.cy - 14 : shown.cy + 25;
  }

  return (
    <div ref={box} className="relative mt-3" onMouseLeave={() => setActive(null)}>
      {points.length === 0 ? (
        <div className="flex h-[250px] items-center justify-center rounded-[18px] bg-primary-soft text-sm text-text-muted">
          {advanced ? "أول موك هتحله هيظهر هنا" : "أول كويز هتحله هيظهر هنا"}
        </div>
      ) : (
        <>
          {hasRef ? (
            <div className="mb-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-text-muted">
              <span className="flex items-center gap-1.5">
                <i aria-hidden className="h-[3px] w-5 rounded-full bg-[var(--chart-line)]" />
                {who}
              </span>
              <span className="flex items-center gap-1.5">
                <svg aria-hidden width="22" height="4" className="stroke-text-muted">
                  <path d="M1 2H21" strokeWidth={2} strokeDasharray="5 4" strokeLinecap="round" />
                </svg>
                {refName}
              </span>
            </div>
          ) : null}
          <svg direction="ltr" width={width} height={H} viewBox={`0 0 ${width} ${H}`} role="img" aria-label={advanced ? "خط بياني لسكور الموك" : "خط بياني لنسب الكويزات"} className="block max-w-full">
            <g className="stroke-border" strokeWidth={1}>
              {ticks.map((t) => <path key={t} d={`M${LEFT} ${y(t)}H${width - 10}`} />)}
            </g>
            <g className="fill-text-muted font-num" fontSize={12}>
              {ticks.map((t) => (
                <text key={t} x={LEFT - 8} y={y(t) + 4} textAnchor="end">{format(t)}</text>
              ))}
            </g>
            {first && lastDot && dots.length > 1 ? (
              <path d={`${pathOf(main)}L${lastDot.cx} ${BASE}L${first.cx} ${BASE}Z`} fill="var(--chart-line)" fillOpacity={0.14} />
            ) : null}
            {hovered ? <path d={`M${hovered.cx} ${TOP - 8}V${BASE}`} className="stroke-text-muted" strokeDasharray="3 4" /> : null}
            <g className="stroke-text-muted" fill="none" strokeWidth={2} strokeDasharray="7 6" strokeLinecap="round">
              {refs.map((run, i) => (run.length > 1 ? <path key={i} d={pathOf(run)} /> : <path key={i} d={`M${run[0]!.x - 8} ${run[0]!.y}H${run[0]!.x + 8}`} strokeDasharray="none" />))}
            </g>
            <path d={pathOf(main)} fill="none" stroke="var(--chart-line)" strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
            {dots.map((d) => (
              <circle key={d.attempt_id} cx={d.cx} cy={d.cy} r={d === shown ? 7 : 5.5} className="fill-surface stroke-text" strokeWidth={2.5} />
            ))}
            {shown ? (
              <text x={shown.cx} y={labelY} textAnchor="middle" className="fill-text font-num" fontSize={13} fontWeight={700} stroke="var(--surface)" strokeWidth={4} paintOrder="stroke">
                {format(shown.value)}
              </text>
            ) : null}
            <g className="fill-text-muted" fontSize={12}>
              {points.map((p, i) =>
                i % every === 0 || i === points.length - 1 ? (
                  <text key={p.attempt_id} x={x(i)} y={H - 18} textAnchor="middle" direction="rtl">{`${word} ${i + 1}`}</text>
                ) : null,
              )}
            </g>
            {/* Hit targets wider than the dots; keyboard users tab through them. */}
            {dots.map((d) => (
              <rect
                key={d.attempt_id}
                x={d.cx - Math.min(spacing, 80) / 2}
                y={0}
                width={Math.min(spacing, 80)}
                height={H}
                fill="transparent"
                tabIndex={0}
                aria-label={`${d.title}: ${format(d.value)}${d.group_avg == null ? "" : `، ${refName} ${format(d.group_avg)}`}`}
                onMouseEnter={() => setActive(d.i)}
                onFocus={() => setActive(d.i)}
                onBlur={() => setActive(null)}
                className="cursor-pointer outline-none"
              />
            ))}
          </svg>
          {hovered ? (
            <div
              role="status"
              className="pointer-events-none absolute z-10 -translate-x-1/2 rounded-xl border border-border bg-surface px-3 py-2 text-xs shadow-[var(--shadow-1)]"
              style={{ left: Math.min(Math.max(hovered.cx, 80), width - 80), top: Math.max(0, hovered.cy - 82) }}
            >
              <bdi dir="ltr" className="block max-w-[180px] truncate font-medium">{hovered.title}</bdi>
              <span className="font-num text-sm font-bold">{format(hovered.value)}</span>
              {hovered.group_avg == null ? null : (
                <span className="block text-text-muted">
                  {refName} <span className="font-num">{format(hovered.group_avg)}</span>
                </span>
              )}
            </div>
          ) : null}
          {/* A table ignores sr-only's 1px width, so a wrapper hides it (it pushed a 360 px page sideways). */}
          <div className="sr-only">
            <table>
              <caption>{wordProp ? `نسبة كل ${wordProp}` : advanced ? "سكور كل موك" : "نسبة كل كويز"}</caption>
              <thead>
                <tr>
                  <th scope="col">{advanced ? "الموك" : "الكويز"}</th>
                  <th scope="col">{who}</th>
                  {hasRef ? <th scope="col">{refName}</th> : null}
                </tr>
              </thead>
              <tbody>
                {points.map((p) => (
                  <tr key={p.attempt_id}>
                    <th scope="row">{p.title}</th>
                    <td>{format(p.value)}</td>
                    {hasRef ? <td>{p.group_avg == null ? "—" : format(p.group_avg)}</td> : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
