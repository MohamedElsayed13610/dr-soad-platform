"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BookOpen, ClipboardCheck, FileText, House, Library, LogOut, Megaphone, Menu, Palette, Radio, ScrollText, Settings, UserRound, UsersRound, X } from "lucide-react";
import { useState, type ComponentType } from "react";
import { Brand } from "@/components/brand";
import { ThemeToggle } from "@/components/theme-toggle";
import { useLogout, useMe } from "@/hooks/use-auth";
import { pillOnCurrent } from "@/lib/motion";

type NavItem = { href: string; label: string; icon: ComponentType<{ size?: number; "aria-hidden"?: boolean }>; primaryOnly?: boolean };

// The design's dark rail (design/Admin-Groups.dc.html and the other admin screens), in its order.
// Courses, live sessions and announcements aren't in the design's rail but still exist, so they sit
// where they fit the teacher's work (DECISIONS P1-10).
const mainNav: NavItem[] = [
  { href: "/admin", label: "الرئيسية", icon: House },
  { href: "/admin/students", label: "الطلبة", icon: UserRound },
  { href: "/admin/groups", label: "الجروبات", icon: UsersRound },
  { href: "/admin/lessons", label: "الدروس", icon: BookOpen },
  { href: "/admin/live", label: "اللايف", icon: Radio },
  { href: "/admin/attendance", label: "الحضور", icon: ClipboardCheck },
  { href: "/admin/bank", label: "بنك الأسئلة", icon: Library },
  { href: "/admin/exams", label: "الامتحانات", icon: ScrollText },
  { href: "/admin/reports", label: "التقارير", icon: FileText },
  { href: "/admin/announcements", label: "الإعلانات", icon: Megaphone },
];
const bottomNav: NavItem[] = [
  { href: "/admin/settings/appearance", label: "المظهر", icon: Palette, primaryOnly: true },
  { href: "/admin/settings", label: "الإعدادات", icon: Settings },
];

const itemClass =
  "ds-tap flex w-[76px] flex-col items-center gap-[3px] rounded-[16px] py-2 text-xs leading-tight transition-[background,transform,scale] duration-200 hover:scale-[1.06]";
// Design v2: the rail is light in light mode (surface + border) and deep in dark mode (--rail tokens).
const idle = "text-rail-muted hover:bg-rail-hover hover:text-rail-fg";

export function AdminShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { data: me } = useMe();
  const logout = useLogout();
  const [mobileOpen, setMobileOpen] = useState(false);

  const visible = (items: NavItem[]) => items.filter((item) => !item.primaryOnly || me?.is_primary_admin);
  // The most specific matching item wins, so /admin/settings/appearance lights up "المظهر" only.
  const activeHref = [...mainNav, ...bottomNav]
    .filter((item) => (item.href === "/admin" ? pathname === "/admin" : pathname === item.href || pathname.startsWith(`${item.href}/`)))
    .reduce<string | null>((best, item) => (!best || item.href.length > best.length ? item.href : best), null);

  const link = (item: NavItem) => {
    const active = item.href === activeHref;
    return (
      <Link
        key={item.href}
        href={item.href}
        onClick={() => setMobileOpen(false)}
        aria-current={active ? "page" : undefined}
        className={`ds-pill ${itemClass} ${active ? "text-on-accent" : idle}`}
      >
        <item.icon size={20} aria-hidden />
        {item.label}
      </Link>
    );
  };

  const rail = (
    <nav ref={pillOnCurrent} aria-label="قائمة الإدارة" className="flex h-full w-[92px] flex-col items-center gap-1 overflow-y-auto border-e border-rail-line bg-rail py-[18px]">
      <Link href="/admin" aria-label="الرئيسية" className="mb-3" onClick={() => setMobileOpen(false)}>
        <Brand compact />
      </Link>
      {visible(mainNav).map(link)}
      <div className="mt-auto flex flex-col items-center gap-1 pt-3">
        {visible(bottomNav).map(link)}
        <ThemeToggle className={`${itemClass} ${idle} min-h-11 justify-center`} />
        {me ? (
          <Link href="/change-password" title={me.full_name} className={`${itemClass} ${idle}`}>
            <span className="flex size-6 items-center justify-center rounded-full bg-accent text-xs font-semibold text-on-accent" aria-hidden>
              {me.full_name.charAt(0)}
            </span>
            حسابي
          </Link>
        ) : null}
        <button type="button" onClick={() => logout.mutate()} className={`${itemClass} ${idle}`}>
          <LogOut size={20} aria-hidden />
          خروج
        </button>
      </div>
    </nav>
  );

  return (
    <div className="ds-wash flex min-h-dvh">
      <aside className="sticky top-0 hidden h-dvh shrink-0 lg:block">{rail}</aside>

      {mobileOpen ? <button aria-label="إغلاق القائمة" onClick={() => setMobileOpen(false)} className="fixed inset-0 z-40 bg-black/40 lg:hidden" /> : null}
      <aside
        className={`fixed inset-y-0 start-0 z-50 transition-transform duration-[var(--t-slow)] lg:hidden ${
          mobileOpen ? "translate-x-0" : "translate-x-full ltr:-translate-x-full"
        }`}
      >
        {/* Sits outside the rail, so it's only rendered while the drawer is open (it would cover
            the menu button otherwise). */}
        {mobileOpen ? (
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            aria-label="إغلاق"
            className="absolute -end-11 top-3 flex size-9 items-center justify-center rounded-full bg-surface text-text shadow-[var(--shadow-2)]"
          >
            <X size={18} />
          </button>
        ) : null}
        {rail}
      </aside>

      <div className="flex min-h-dvh min-w-0 flex-1 flex-col">
        {/* Phones only: the design has no top bar; the rail opens as a drawer here. */}
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-border bg-surface/95 px-3 backdrop-blur lg:hidden">
          <button
            onClick={() => setMobileOpen(true)}
            aria-label="فتح القائمة"
            className="flex size-10 items-center justify-center rounded-md text-text-muted hover:bg-surface-2"
          >
            <Menu size={22} />
          </button>
          <Brand compact />
        </header>
        <main className="min-w-0 flex-1 px-4 py-5 lg:px-[30px] lg:py-[26px]">{children}</main>
      </div>
    </div>
  );
}
