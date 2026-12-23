"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bell, BookX, ChartNoAxesColumn, House, LogOut, PlayCircle, Radio, ScrollText, UserRound } from "lucide-react";
import { type ComponentType } from "react";
import { Brand } from "@/components/brand";
import { ThemeToggle } from "@/components/theme-toggle";
import { useLogout, useMe } from "@/hooks/use-auth";
import { useCachedDashboard } from "@/hooks/use-dashboard";
import { pillOnCurrent } from "@/lib/motion";

type NavItem = { href: string; label: string; icon: ComponentType<{ size?: number; "aria-hidden"?: boolean }>; also?: string[] };

// The design's floating dock (design/Student-Home.dc.html and the other student screens).
const dock: NavItem[] = [
  { href: "/dashboard", label: "الرئيسية", icon: House },
  { href: "/lessons", label: "الدروس", icon: PlayCircle },
  { href: "/live", label: "اللايف", icon: Radio },
  { href: "/exams", label: "الامتحانات", icon: ScrollText },
  { href: "/mistakes", label: "أخطائي", icon: BookX },
  { href: "/analytics", label: "تحليلاتي", icon: ChartNoAxesColumn },
  { href: "/profile", label: "حسابي", icon: UserRound },
];

const circle =
  "relative flex size-11 items-center justify-center rounded-full border border-border bg-surface text-text transition-colors hover:border-accent";

export function StudentShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { data: me } = useMe();
  const logout = useLogout();
  // Reads the dashboard from the cache only (never fetches here), so the bell's dot costs no request.
  const { data: dashboard } = useCachedDashboard();
  const unread = dashboard?.unread_notifications ?? 0;

  const under = (href: string) => pathname === href || pathname.startsWith(`${href}/`);
  const isActive = (item: NavItem) => under(item.href) || (item.also ?? []).some(under);

  return (
    <div className="ds-wash min-h-dvh">
      <header className="mx-auto flex max-w-[1280px] flex-wrap items-center gap-3 px-4 py-4 sm:gap-4 sm:px-8 sm:py-[22px]">
        <Link href="/dashboard" aria-label="الرئيسية">
          <Brand />
        </Link>
        <div className="ms-auto flex items-center gap-2 sm:gap-3">
          <Link href="/notifications" aria-label={unread ? `الإشعارات (${unread} جديد)` : "الإشعارات"} className={circle}>
            <Bell size={19} aria-hidden />
            {unread ? <span className="absolute end-[10px] top-[9px] size-[9px] rounded-full border-2 border-surface bg-accent" /> : null}
          </Link>
          <ThemeToggle className={circle} />
          <button type="button" onClick={() => logout.mutate()} aria-label="تسجيل الخروج" title="تسجيل الخروج" className={circle}>
            <LogOut size={18} aria-hidden />
          </button>
          <Link
            href="/profile"
            aria-label="حسابي"
            className="flex size-11 items-center justify-center rounded-full bg-[var(--brand-200)] font-semibold text-primary"
          >
            {me?.full_name.charAt(0) ?? ""}
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-[1280px] px-4 pb-[130px] sm:px-8">{children}</main>

      <nav
        ref={pillOnCurrent}
        aria-label="القائمة"
        className="fixed bottom-4 left-1/2 z-30 flex max-w-[calc(100vw-16px)] -translate-x-1/2 gap-0.5 overflow-x-auto rounded-[28px] border border-rail-line bg-dock p-2 shadow-[var(--dock-shadow)] backdrop-blur-[16px] sm:bottom-6 sm:gap-1.5 sm:p-2.5"
        style={{ marginBottom: "env(safe-area-inset-bottom)" }}
      >
        {/* The highlight is the item's ::before (ds-pill), so it slides between items (R5.4). */}
        {dock.map((item) => {
          const active = isActive(item);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={`ds-pill ds-tap flex shrink-0 flex-col items-center gap-1 rounded-[20px] px-2.5 py-2.5 text-[11px] transition-[transform,translate,scale,background] duration-[250ms] ease-[var(--ease)] hover:-translate-y-2.5 hover:scale-[1.12] sm:px-[13px] sm:text-xs ${
                active ? "text-on-accent" : "text-rail-muted hover:bg-rail-hover hover:text-rail-fg"
              }`}
            >
              <item.icon size={20} aria-hidden />
              {item.label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
