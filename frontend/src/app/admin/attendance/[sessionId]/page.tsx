"use client";

import { useParams } from "next/navigation";
import { AttendanceScreen } from "@/components/attendance/attendance-screen";

export default function AttendanceSessionPage() {
  const id = Number(useParams<{ sessionId: string }>().sessionId);
  return <AttendanceScreen sessionId={Number.isFinite(id) ? id : null} />;
}
