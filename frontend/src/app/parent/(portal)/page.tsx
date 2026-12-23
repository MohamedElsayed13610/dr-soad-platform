"use client";

import { AbsenceCard, ChildFolder, LastExams, LessonsGrid, ParentStats, SubscriptionCard, TeacherNote } from "@/components/parent/parent-cards";
import { useChild } from "@/components/parent/parent-shell";

/** بوابة ولي الأمر · الرئيسية (design v2 Parent, Phase R4). */
export default function ParentHomePage() {
  const o = useChild();
  return (
    <>
      <ChildFolder o={o} />
      <AbsenceCard o={o} />
      <ParentStats o={o} />
      <LastExams o={o} />
      <LessonsGrid o={o} />
      <TeacherNote o={o} />
      <SubscriptionCard o={o} />
    </>
  );
}
