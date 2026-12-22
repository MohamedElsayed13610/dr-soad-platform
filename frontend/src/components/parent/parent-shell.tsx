"use client";

import { CalendarCheck, FileText, House, LogOut, NotebookPen } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useContext, useState } from "react";
import { Brand } from "@/components/brand";
import { ThemeToggle } from "@/components/theme-toggle";
import { ErrorState } from "@/components/ui/error-state";
import { useLogout, useMe } from "@/hooks/use-auth";
import { useParentOverview } from "@/hooks/use-parent";
import { ApiError } from "@/lib/api";
import type { ParentOverview } from "@/lib/parent";
import { cn } from "@/lib/utils";

const ChildContext = createContext<ParentOverview | null>(null);

/** The overview of the child picked in the switcher (one request, shared by the tabs). */
export function useChild(): ParentOverview {
  const value = useContext(ChildContext);
  if (!value) throw new Error("useChild outside ParentShell");
  return value;
}

const TABS = [
  { href: "/parent", label: "الرئيسية", icon: House },
  { href: "/parent/attendance", label: "الحضور", icon: CalendarCheck },
  { href: "/parent/grades", label: "الدرجات", icon: NotebookPen },
  { href: "/parent/reports", label: "التقارير", icon: FileText },
];

/** Design Parent-Portal (mobile first): header, child switcher, the tab's content, bottom tabs. */
export function ParentShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { data: me } = useMe();
  const logout = useLogout();
  const [picked, setPicked] = useState<number | null>(null);
  const { data, error, isPending, refetch } = useParentOverview(picked);
  const mustChange = error instanceof ApiError && error.code === "PASSWORD_CHANGE_REQUIRED";
  const circle = "flex size-11 items-center justify-center rounded-full border border-border bg-surface text-text-muted hover:text-text";

  return (
    <div className="min-h-dvh bg-bg pb-[100px] text-text">
      <div className="mx-auto max-w-[560px]">
        <header className="flex items-center gap-2.5 px-[18px] pt-[18px]">
          <Brand compact />
          <div className="min-w-0 flex-1">
            <div className="text-xs text-text-muted">بوابة ولي الأمر</div>
            <div className="truncate text-base font-bold">أهلاً {me?.full_name ?? ""}</div>
          </div>
          <ThemeToggle className={circle} />
          <button type="button" onClick={() => logout.mutate()} aria-label="خروج" title="خروج" className={circle}>
            <LogOut size={18} aria-hidden className="rtl-flip" />
          </button>
        </header>

        {data && data.children.length > 1 ? (
          <div className="flex gap-2 overflow-x-auto px-[18px] pt-3.5" role="tablist" aria-label="الأبناء">
            {data.children.map((k) => {
              const on = k.id === data.child.id;
              return (
                <button
                  key={k.id}
                  type="button"
                  role="tab"
                  aria-selected={on}
                  onClick={() => setPicked(k.id)}
                  className={cn(
                    "ds-press flex h-11 flex-none items-center gap-2 rounded-full border ps-2 pe-3.5 text-sm",
                    on ? "border-accent bg-deep text-on-dark" : "border-border bg-surface text-text",
                  )}
                >
                  <span className="flex size-[30px] items-center justify-center rounded-full bg-[var(--brand-200)] text-[13px] font-bold text-primary">
                    {k.full_name.trim().charAt(0)}
                  </span>
                  {k.full_name.trim().split(/\s+/)[0]}
                </button>
              );
            })}
          </div>
        ) : null}

        <main className="px-[18px]">
          {mustChange ? (
            <Link href="/change-password" className="ds-press mt-6 flex h-12 items-center justify-center rounded-2xl bg-accent font-semibold text-on-accent">
              اختار باسورد جديد الأول
            </Link>
          ) : error ? (
            <div className="mt-6">
              <ErrorState message={error instanceof ApiError ? error.message : "تعذر التحميل"} onRetry={() => refetch()} />
            </div>
          ) : isPending || !data ? (
            <div className="mt-4 flex flex-col gap-3" aria-busy="true">
              <div className="h-[220px] animate-pulse rounded-[28px] bg-surface-2" />
              <div className="h-[110px] animate-pulse rounded-[20px] bg-surface-2" />
            </div>
          ) : (
            <ChildContext.Provider value={data}>{children}</ChildContext.Provider>
          )}
        </main>
      </div>

      <nav aria-label="القائمة" className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-surface" style={{ paddingBottom: "env(safe-area-inset-bottom)" }}>
        <div className="mx-auto flex h-[78px] max-w-[560px] items-center justify-around pb-1.5">
          {TABS.map(({ href, label, icon: Icon }) => {
            const on = pathname === href;
            return (
              <Link key={href} href={href} aria-current={on ? "page" : undefined} className={cn("flex min-w-[60px] flex-col items-center gap-[3px] text-[11px]", on ? "text-accent-fg" : "text-text-muted")}>
                <Icon size={22} aria-hidden />
                {label}
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
