"use client";

import Link from "next/link";
import { Brand } from "@/components/brand";
import { ErrorState } from "@/components/ui/error-state";
import { useLogout, useMe } from "@/hooks/use-auth";
import { useMyChildren } from "@/hooks/use-parent";
import { ApiError } from "@/lib/api";

/** بوابة ولي الأمر (SPEC §12). The per-child overview of design Parent-Portal comes in P6 part 2. */
export default function ParentHomePage() {
  const { data: me } = useMe();
  const { data, error, refetch } = useMyChildren();
  const logout = useLogout();
  const mustChange = error instanceof ApiError && error.code === "PASSWORD_CHANGE_REQUIRED";
  return (
    <main className="mx-auto flex min-h-dvh max-w-[520px] flex-col gap-4 bg-bg px-4 py-6">
      <div className="flex items-center justify-between">
        <Brand compact />
        <button type="button" onClick={() => logout.mutate()} className="text-sm text-text-muted hover:text-text">خروج</button>
      </div>
      <div>
        <div className="text-[13px] text-text-muted">بوابة ولي الأمر</div>
        <h1 className="text-2xl font-bold">أهلاً {me?.full_name ?? ""}</h1>
      </div>
      {mustChange ? (
        <Link href="/change-password" className="ds-press flex h-12 items-center justify-center rounded-2xl bg-accent font-semibold text-on-accent">
          اختار باسورد جديد الأول
        </Link>
      ) : error ? (
        <ErrorState message={error instanceof ApiError ? error.message : "تعذر التحميل"} onRetry={() => refetch()} />
      ) : (
        <ul className="flex flex-col gap-2">
          {(data ?? []).map((c) => (
            <li key={c.id} className="rounded-2xl border border-border bg-surface p-4 font-semibold">{c.full_name}</li>
          ))}
        </ul>
      )}
    </main>
  );
}
