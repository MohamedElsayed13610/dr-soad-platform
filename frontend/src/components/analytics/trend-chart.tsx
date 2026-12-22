"use client";

import { useEffect, useRef, useState } from "react";
import { chartDomain } from "@/lib/analytics";
import type { AnalyticsPoint, AnalyticsStage } from "@/lib/types";

const H = 250;
const TOP = 30;
const BASE = 195; // y of the lowest grid line, as in the design
const LEFT = 44;
const RIGHT = 24;
const MIN_LABEL_GAP = 46;

/** The design's line of quiz % / mock scaled scores, drawn at the card's real width so text stays
 *  readable on a phone. One series, so no legend; the newest value is labelled; hover / focus a point
 *  for its exam; a table carries the same numbers for screen readers. */
export function TrendChart({ stage, points, max }: { stage: AnalyticsStage; points: AnalyticsPoint[]; max: number }) {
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
  const [low, high] = chartDomain(stage, points.map((p) => p.value), max);
  const ticks = [0, 1, 2, 3].map((i) => high - ((high - low) / 3) * i);
  const y = (v: number) => TOP + ((high - v) / (high - low)) * (BASE - TOP);
  const x0 = LEFT + 26;
  const x1 = width - RIGHT;
  const x = (i: number) => (points.length === 1 ? (x0 + x1) / 2 : x0 + (i * (x1 - x0)) / (points.length - 1));
  const spacing = points.length > 1 ? (x1 - x0) / (points.length - 1) : Infinity;
  const every = Math.max(1, Math.ceil(MIN_LABEL_GAP / spacing));
  const dots = points.map((p, i) => ({ ...p, i, cx: x(i), cy: y(p.value) }));
  const line = dots.map((d) => `${d.cx.toFixed(1)},${d.cy.toFixed(1)}`).join(" ");
  const first = dots[0];
  const lastDot = dots[dots.length - 1];
  const format = (v: number) => (advanced ? String(Math.round(v)) : `${Math.round(v)}%`);
  const word = advanced ? "موك" : "كويز";
  const shown = active != null ? dots[active] : lastDot;
  const hovered = active != null ? dots[active] : undefined;

  return (
    <div ref={box} className="relative mt-3" onMouseLeave={() => setActive(null)}>
      {points.length === 0 ? (
        <div className="flex h-[250px] items-center justify-center rounded-[18px] bg-primary-soft text-sm text-text-muted">
          {advanced ? "أول موك هتحله هيظهر هنا" : "أول كويز هتحله هيظهر هنا"}
        </div>
      ) : (
        <>
          <svg direction="ltr" width={width} height={H} viewBox={`0 0 ${width} ${H}`} role="img" aria-label={advanced ? "خط بياني لسكور الموك" : "خط بياني لنسب الكويزات"} className="block max-w-full">
            <g className="stroke-border" strokeWidth={1}>
              {ticks.map((t) => <path key={t} d={`M${LEFT} ${y(t)}H${width - 10}`} />)}
            </g>
            <g className="fill-text-muted font-num" fontSize={11}>
              {ticks.map((t) => (
                <text key={t} x={LEFT - 8} y={y(t) + 4} textAnchor="end">{format(t)}</text>
              ))}
            </g>
            {first && lastDot && dots.length > 1 ? (
              <polygon points={`${line} ${lastDot.cx},${BASE} ${first.cx},${BASE}`} className="fill-accent" fillOpacity={0.1} />
            ) : null}
            {hovered ? <path d={`M${hovered.cx} ${TOP - 8}V${BASE}`} className="stroke-text-muted" strokeDasharray="3 4" /> : null}
            <polyline points={line} fill="none" className="stroke-accent" strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
            {dots.map((d) => (
              <circle key={d.attempt_id} cx={d.cx} cy={d.cy} r={d === shown ? 7 : 5.5} className="fill-surface stroke-text" strokeWidth={2.5} />
            ))}
            {shown ? (
              <text x={shown.cx} y={shown.cy - 14} textAnchor="middle" className="fill-text font-num" fontSize={13} fontWeight={700}>
                {format(shown.value)}
              </text>
            ) : null}
            <g className="fill-text-muted" fontSize={11}>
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
                aria-label={`${d.title}: ${format(d.value)}`}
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
              style={{ left: Math.min(Math.max(hovered.cx, 80), width - 80), top: Math.max(0, hovered.cy - 74) }}
            >
              <bdi dir="ltr" className="block max-w-[180px] truncate font-medium">{hovered.title}</bdi>
              <span className="font-num text-sm font-bold">{format(hovered.value)}</span>
            </div>
          ) : null}
          <table className="sr-only">
            <caption>{advanced ? "سكور كل موك" : "نسبة كل كويز"}</caption>
            <tbody>
              {points.map((p) => (
                <tr key={p.attempt_id}>
                  <th scope="row">{p.title}</th>
                  <td>{format(p.value)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </div>
  );
}
