"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bell, BookX, ChartNoAxesColumn, Ellipsis, House, LogOut, PlayCircle, Radio, ScrollText, UserRound } from "lucide-react";
import { useId, useState, type ComponentType } from "react";
import { Brand } from "@/components/brand";
import { ThemeToggle } from "@/components/theme-toggle";
import { useLogout, useMe } from "@/hooks/use-auth";
import { useCachedDashboard } from "@/hooks/use-dashboard";
import { pillOnCurrent, pillOnDock } from "@/lib/motion";
import { cn } from "@/lib/utils";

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
// Phones (PHASE-R R6): the first four, and «المزيد» opens the rest above the dock (design v2 `dockM`).
const dockMain = dock.slice(0, 4);
const dockMore = dock.slice(4);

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
  // Open only on the page it was opened on, so going anywhere closes it.
  const [moreOn, setMoreOn] = useState<string | null>(null);
  const moreOpen = moreOn === pathname;
  const moreId = useId();
  const inMore = dockMore.some(isActive);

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
        className="fixed bottom-4 left-1/2 z-30 flex max-w-[calc(100vw-16px)] -translate-x-1/2 gap-0.5 overflow-x-auto rounded-[28px] border border-rail-line bg-dock p-2 shadow-[var(--dock-shadow)] backdrop-blur-[16px] max-sm:hidden sm:bottom-6 sm:gap-1.5 sm:p-2.5"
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
              className={`ds-pill ds-tap flex shrink-0 flex-col items-center gap-1 rounded-[20px] px-2.5 py-2.5 text-xs transition-[transform,translate,scale,background] duration-[250ms] ease-[var(--ease)] hover:-translate-y-2.5 hover:scale-[1.12] sm:px-[13px] ${
                active ? "text-on-accent" : "text-rail-muted hover:bg-rail-hover hover:text-rail-fg"
              }`}
            >
              <item.icon size={20} aria-hidden />
              {item.label}
            </Link>
          );
        })}
      </nav>

      {/* Phones: four items and «المزيد», the whole width (design v2 `dk-mob`). */}
      {moreOpen ? <div aria-hidden className="fixed inset-0 z-20 sm:hidden" onClick={() => setMoreOn(null)} /> : null}
      <nav
        ref={pillOnDock}
        aria-label="القائمة"
        className="fixed inset-x-3 bottom-3 z-30 flex gap-0.5 rounded-[24px] border border-rail-line bg-dock p-2 shadow-[var(--dock-shadow)] backdrop-blur-[16px] sm:hidden"
        style={{ marginBottom: "env(safe-area-inset-bottom)" }}
        onKeyDown={(e) => {
          if (e.key === "Escape" && moreOpen) setMoreOn(null);
        }}
      >
        {dockMain.map((item) => {
          const active = isActive(item);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "ds-pill ds-tap flex min-h-[54px] min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-[16px] text-xs font-semibold transition-[transform,scale] duration-200",
                active ? "text-on-accent" : "text-rail-muted",
              )}
            >
              <item.icon size={20} aria-hidden />
              {item.label}
            </Link>
          );
        })}
        <button
          type="button"
          aria-expanded={moreOpen}
          aria-controls={moreId}
          aria-current={inMore ? "true" : undefined}
          onClick={() => setMoreOn(moreOpen ? null : pathname)}
          className={cn(
            "ds-pill ds-tap flex min-h-[54px] min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-[16px] text-xs font-semibold transition-[transform,scale,background] duration-200",
            inMore ? "text-on-accent" : moreOpen ? "bg-surface-2 text-text" : "text-rail-muted",
          )}
        >
          <Ellipsis size={20} aria-hidden />
          المزيد
        </button>
        {moreOpen ? (
          <ul
            id={moreId}
            aria-label="باقي القائمة"
            className="ds-rise absolute inset-x-0 bottom-[calc(100%+8px)] flex flex-col gap-0.5 rounded-[22px] border border-rail-line bg-dock p-2 shadow-[var(--dock-shadow)] backdrop-blur-[16px]"
          >
            {dockMore.map((item) => {
              const active = isActive(item);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    onClick={() => setMoreOn(null)}
                    className={cn(
                      "flex min-h-[50px] items-center gap-3 rounded-[15px] px-4 text-base font-semibold",
                      active ? "bg-accent text-on-accent" : "text-text hover:bg-rail-hover",
                    )}
                  >
                    <item.icon size={20} aria-hidden />
                    {item.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : null}
      </nav>
    </div>
  );
}
