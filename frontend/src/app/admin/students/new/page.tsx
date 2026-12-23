"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { Skeleton } from "@/components/ui/skeleton";
import { AddStudentForm } from "@/components/students/add-student-form";
import { QuickAdd } from "@/components/students/quick-add";

// «إضافة طلبة» (PHASE-R R6): the quick add (one by one, a pasted list, Excel); `?full=1` is the form
// with every field. Both read the URL (useSearchParams), so they sit in a Suspense boundary.
export default function AddStudentPage() {
  return (
    <Suspense fallback={<Skeleton className="h-[640px] w-full rounded-[26px]" />}>
      <AddStudents />
    </Suspense>
  );
}

function AddStudents() {
  const params = useSearchParams();
  return params.get("full") === "1" ? <AddStudentForm /> : <QuickAdd />;
}
