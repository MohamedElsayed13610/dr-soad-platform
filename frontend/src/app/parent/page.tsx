"use client";

import { AbsenceAlert, ChildHero, KpiRow, LastExams, LessonsGrid, MonthlyReportCard, SubscriptionCard, TeacherNote } from "@/components/parent/parent-cards";
import { useChild } from "@/components/parent/parent-shell";

/** بوابة ولي الأمر · الرئيسية (design Parent-Portal). */
export default function ParentHomePage() {
  const o = useChild();
  return (
    <>
      <ChildHero o={o} />
      <AbsenceAlert o={o} />
      <KpiRow o={o} />
      <LastExams o={o} />
      <LessonsGrid o={o} />
      <TeacherNote o={o} />
      <MonthlyReportCard />
      <SubscriptionCard o={o} />
    </>
  );
}
