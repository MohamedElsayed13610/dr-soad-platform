"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, FormEvent, useContext, useState } from "react";
import { ThemeToggle } from "@/components/theme-toggle";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { ErrorState } from "@/components/ui/error-state";
import { useAddChild, useParentLogout, useParentOverview } from "@/hooks/use-parent";
import { ApiError } from "@/lib/api";
import { firstName, type ParentOverview } from "@/lib/parent";
import { cn } from "@/lib/utils";

const ChildContext = createContext<ParentOverview | null>(null);

/** The overview of the child picked in the switcher (one request, shared by the tabs). */
export function useChild(): ParentOverview {
  const value = useContext(ChildContext);
  if (!value) throw new Error("useChild outside ParentShell");
  return value;
}

const TABS = [
  { href: "/parent", label: "الرئيسية" },
  { href: "/parent/attendance", label: "الحضور" },
  { href: "/parent/grades", label: "الدرجات" },
  { href: "/parent/reports", label: "التقارير" },
];

/** Design v2 Parent (mobile first, Phase R4): header, the children and «+ ابن تاني», the tab's
 * content, the dark tab bar. */
export function ParentShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const logout = useParentLogout();
  const [picked, setPicked] = useState<number | null>(null);
  const [adding, setAdding] = useState(false);
  const { data, error, isPending, refetch } = useParentOverview(picked);

  return (
    <div className="ds-wash flex min-h-dvh justify-center text-text">
      <div className="flex w-full max-w-[480px] flex-col">
        <main className="flex flex-1 flex-col gap-4 px-[18px] pb-[104px] pt-5">
          <header className="flex items-center justify-between gap-2.5">
            <div>
              <div className="text-[13px] text-text-muted">بوابة ولي الأمر</div>
              <div className="text-[26px] font-bold leading-[1.25]">أهلاً بحضرتك</div>
            </div>
            <div className="flex items-center gap-2">
              <ThemeToggle className="flex size-11 items-center justify-center rounded-[14px] border border-border bg-surface text-text-muted hover:text-text" />
              <button type="button" onClick={() => logout.mutate()} className="min-h-11 rounded-[14px] border border-border bg-surface px-4 text-sm">
                خروج
              </button>
            </div>
          </header>

          {data ? (
            <div role="group" aria-label="أولادك" className="flex flex-wrap gap-2">
              {data.children.map((k) => {
                const on = k.id === data.child.id;
                return (
                  <button
                    key={k.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setPicked(k.id)}
                    className={cn(
                      "min-h-[46px] rounded-[15px] border-2 px-4 text-[15px] font-semibold",
                      on ? "border-text bg-text text-bg" : "border-border bg-surface text-text",
                    )}
                  >
                    {firstName(k.full_name)}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => setAdding(true)}
                className="min-h-[46px] rounded-[15px] border-2 border-dashed border-text-muted px-4 text-[15px] font-semibold"
              >
                + ابن تاني
              </button>
            </div>
          ) : null}

          {error ? (
            <ErrorState message={error instanceof ApiError ? error.message : "تعذر التحميل"} onRetry={() => refetch()} />
          ) : isPending || !data ? (
            <div className="flex flex-col gap-3" aria-busy="true">
              <div className="h-[190px] animate-pulse rounded-[24px] bg-surface-2" />
              <div className="h-[110px] animate-pulse rounded-[22px] bg-surface-2" />
            </div>
          ) : (
            <ChildContext.Provider value={data}>{children}</ChildContext.Provider>
          )}
        </main>

        <nav
          aria-label="القائمة"
          className="fixed inset-x-0 bottom-0 z-30 mx-auto w-full max-w-[480px] px-[18px]"
          style={{ paddingBottom: "max(14px, env(safe-area-inset-bottom))" }}
        >
          <div className="flex gap-1 rounded-[22px] bg-deep p-2 text-on-dark shadow-[0_12px_30px_-14px_rgb(42_11_46/0.6)]">
            {TABS.map(({ href, label }) => {
              const on = pathname === href;
              return (
                <Link
                  key={href}
                  href={href}
                  aria-current={on ? "page" : undefined}
                  className={cn("grid min-h-12 flex-1 place-items-center rounded-[15px] text-sm font-semibold", on ? "bg-accent text-on-accent" : "text-on-dark")}
                >
                  {label}
                </Link>
              );
            })}
          </div>
        </nav>
      </div>

      <AddChildSheet open={adding} onOpenChange={setAdding} onAdded={(id) => setPicked(id)} known={data?.children.map((c) => c.id) ?? []} />
    </div>
  );
}

/** «ضيف ابن تاني»: the other child's code; the backend checks that their guardian phone is this
 * parent's phone (SPEC §16 D12). */
function AddChildSheet({ open, onOpenChange, onAdded, known }: { open: boolean; onOpenChange: (v: boolean) => void; onAdded: (id: number) => void; known: number[] }) {
  const add = useAddChild();
  const [code, setCode] = useState("");

  function close(v: boolean) {
    onOpenChange(v);
    if (!v) {
      setCode("");
      add.reset();
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!code.trim()) return;
    add.mutate(code.trim(), {
      onSuccess: (kids) => {
        const fresh = kids.find((k) => !known.includes(k.id));
        if (fresh) onAdded(fresh.id);
        close(false);
      },
    });
  }

  const error = add.error ? (add.error instanceof ApiError ? add.error.message : "حصلت مشكلة، جرّب تاني.") : "";
  const field = "min-h-14 w-full rounded-2xl border-2 border-border bg-surface px-4 text-right font-num text-lg font-bold text-text outline-none focus:border-text";
  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent side="bottom" hideClose className="bg-bg">
        <form onSubmit={submit} className="flex flex-col gap-3.5">
          <DialogTitle className="text-[28px] font-bold leading-[1.25]">ضيف ابن تاني</DialogTitle>
          <DialogDescription className="text-sm leading-[1.7] text-text-muted">اكتب كوده بس. لازم يكون رقمك هو المتسجل عنده برضه.</DialogDescription>
          <label className="flex flex-col gap-[7px] text-[15px] font-semibold">
            كود الابن التاني
            <input
              value={code}
              onChange={(e) => {
                setCode(e.target.value);
                if (add.isError) add.reset();
              }}
              dir="ltr"
              autoComplete="off"
              autoCapitalize="characters"
              placeholder="DS-000021"
              className={field}
              maxLength={32}
            />
          </label>
          <p role="alert" className="min-h-[22px] text-sm leading-[1.6] text-danger-fg">{error}</p>
          <div className="flex gap-2.5">
            <button type="submit" disabled={add.isPending} className="min-h-14 flex-1 rounded-[17px] bg-accent text-[17px] font-bold text-on-accent disabled:opacity-60">
              ضيفه
            </button>
            <button type="button" onClick={() => close(false)} className="min-h-14 rounded-[17px] border border-border bg-surface px-[22px] text-base">
              إلغاء
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
