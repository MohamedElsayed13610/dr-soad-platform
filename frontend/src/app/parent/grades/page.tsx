"use client";

import { ExamRow, KpiRow, LessonsGrid } from "@/components/parent/parent-cards";
import { useChild } from "@/components/parent/parent-shell";

/** بوابة ولي الأمر · الدرجات: averages, rank, strong / needs-review lessons, the last 20 exams. */
export default function ParentGradesPage() {
  const o = useChild();
  return (
    <>
      <h1 className="mt-4 text-[20px] font-bold">درجات {o.child.full_name.trim().split(/\s+/)[0]}</h1>
      <KpiRow o={o} />
      <LessonsGrid o={o} />
      <section className="mt-3 rounded-[24px] border border-border bg-surface p-4">
        <h2 className="text-[15px] font-semibold">الامتحانات</h2>
        {o.exams.length ? (
          <ul>{o.exams.map((e, i) => <ExamRow key={i} e={e} />)}</ul>
        ) : (
          <p className="mt-2 text-[13px] text-text-muted">لسه مفيش امتحانات اتحلّت.</p>
        )}
        <p className="mt-3 text-[11px] leading-[1.6] text-text-muted">الموك بيظهر بالدرجة من 800، والكويز بالنقط.</p>
      </section>
    </>
  );
}
