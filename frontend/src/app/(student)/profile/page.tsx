"use client";

import Link from "next/link";
import { KeyRound, LogOut } from "lucide-react";
import type { ReactNode } from "react";
import { FileHeader } from "@/components/objects/file-header";
import { ErrorState } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { ThemeToggle } from "@/components/theme-toggle";
import { useLogout } from "@/hooks/use-auth";
import { useMyProfile } from "@/hooks/use-dashboard";
import { ApiError } from "@/lib/api";
import { groupPair } from "@/lib/object-palette";
import { subscriptionChip } from "@/lib/student-profile";

const row = "ds-press flex min-h-[52px] w-full items-center gap-3 rounded-2xl bg-surface-2 px-4 text-[15px] font-semibold";

/** The student's own file (PHASE-R R6): who she is, her group and stage, her phones (the guardian's
 *  is read-only: the admin changes it, it also opens the parent portal), and her account. */
export default function ProfilePage() {
  const { data: me, isLoading, error, refetch } = useMyProfile();
  const logout = useLogout();

  if (error) return <ErrorState message={error instanceof ApiError ? error.message : "مقدرناش نحمّل ملفك، جرّب تاني"} onRetry={() => refetch()} />;
  if (isLoading || !me) {
    return (
      <div aria-busy="true" className="mx-auto flex max-w-[860px] flex-col gap-4">
        <Skeleton className="h-52 w-full rounded-[30px]" />
        <Skeleton className="h-48 w-full rounded-[24px]" />
      </div>
    );
  }

  const chip = subscriptionChip(me.subscription_status, me.subscription_expires_at);
  return (
    <div className="mx-auto flex max-w-[860px] flex-col gap-4">
      <FileHeader label="ملفي" tag={me.student_code ?? undefined} pair={groupPair(me.group_color)} title={me.full_name}>
        <div className="flex flex-wrap gap-2 text-sm">
          {me.group_name ? (
            <span className="rounded-full bg-white/20 px-3 py-1">
              جروب <bdi>{me.group_name}</bdi>
            </span>
          ) : (
            <span className="rounded-full bg-white/20 px-3 py-1">لسه مش في جروب</span>
          )}
          {me.stage_label ? (
            <span dir="ltr" className="rounded-full bg-white/20 px-3 py-1">{me.stage_label}</span>
          ) : null}
          <span className="rounded-full bg-white/90 px-3 py-1 font-semibold text-[#210A28]">الاشتراك {chip.text}</span>
        </div>
      </FileHeader>

      <Panel title="بياناتي">
        <dl className="grid gap-2.5 sm:grid-cols-2">
          <Fact name="الكود" value={me.student_code} ltr />
          <Fact name="رقمك" value={me.phone} ltr />
          <Fact name="رقم ولي الأمر" value={me.guardian_phone} ltr note="لو عايز تغيّره كلّم د. سعاد" />
          {me.address ? <Fact name="العنوان" value={me.address} /> : null}
        </dl>
      </Panel>

      <Panel title="حسابي">
        <div className="grid gap-2.5 sm:grid-cols-3">
          <Link href="/change-password" className={row}>
            <KeyRound size={19} aria-hidden /> غيّر الباسورد
          </Link>
          <ThemeToggle labelled className={row} />
          <button type="button" onClick={() => logout.mutate()} className={`${row} text-danger-fg`}>
            <LogOut size={19} aria-hidden /> اخرج من حسابك
          </button>
        </div>
      </Panel>
    </div>
  );
}

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-[24px] border border-border bg-surface p-[18px] shadow-[var(--shadow-1)] sm:p-[22px]">
      <h2 className="mb-3 font-display text-2xl font-normal">{title}</h2>
      {children}
    </section>
  );
}

function Fact({ name, value, ltr, note }: { name: string; value: string | null | undefined; ltr?: boolean; note?: string }) {
  return (
    <div className="rounded-2xl bg-surface-2 px-4 py-3">
      <dt className="text-xs text-text-muted">{name}</dt>
      <dd dir={ltr ? "ltr" : undefined} className={ltr ? "text-right font-num text-base font-bold" : "text-base font-bold"}>
        {value || "—"}
      </dd>
      {note ? <p className="mt-0.5 text-xs text-text-muted">{note}</p> : null}
    </div>
  );
}
