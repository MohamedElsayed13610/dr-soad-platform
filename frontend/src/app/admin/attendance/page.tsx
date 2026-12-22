"use client";

import { AttendanceScreen } from "@/components/attendance/attendance-screen";

// SPEC §10 / design Admin-Attendance: opens on the running session (else the latest one).
export default function AttendancePage() {
  return <AttendanceScreen sessionId={null} />;
}
