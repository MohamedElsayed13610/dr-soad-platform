"use client";

import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { AddStudentForm } from "@/components/students/add-student-form";

// The form reads ?group= (useSearchParams), so it sits in its own Suspense boundary.
export default function AddStudentPage() {
  return (
    <Suspense fallback={<Skeleton className="h-[640px] w-full rounded-[26px]" />}>
      <AddStudentForm />
    </Suspense>
  );
}
