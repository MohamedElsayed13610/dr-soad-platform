"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { toast } from "sonner";
import { ExcelImport } from "@/components/students/excel-import";
import { useBranding } from "@/hooks/use-branding";
import { useGroups } from "@/hooks/use-groups";
import { useDeleteStudent, useQuickAdd, useQuickCheck } from "@/hooks/use-students";
import { api, ApiError, saveBlob } from "@/lib/api";
import { studentCount } from "@/lib/groups";
import { groupPair } from "@/lib/object-palette";
import { SAMPLE_LIST, parseLines, saveAllLabel } from "@/lib/quick-add";
import type { AdminGroup, QuickAddRow } from "@/lib/types";
import { cn } from "@/lib/utils";
import { credentialsMessage, waLink } from "@/lib/whatsapp";
import { textDir } from "@/lib/objects";

type Tab = "one" | "paste" | "excel";
const TABS: [Tab, string][] = [["one", "واحد ورا التاني"], ["paste", "ليستة مرة واحدة"], ["excel", "من Excel"]];

/** One student just added: what the «اتضافوا دلوقتي» list shows, with the password shown only here. */
type Added = { id: number; name: string; code: string; password: string | null; phone: string; group: string; color: number | null };

function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const id = window.setTimeout(() => setV(value), ms);
    return () => window.clearTimeout(id);
  }, [value, ms]);
  return v;
}

const inputClass =
  "min-h-[54px] w-full rounded-[15px] border-2 border-border bg-bg px-4 text-[17px] outline-none transition-colors focus:border-accent";

/** «إضافة طلبة» (PHASE-R R6 `students/new`, design v2 Main `add` / `paste`): pick the group, then one by one
 *  with Enter, or a pasted list checked line by line, or the Excel import. Every added student can be undone
 *  and gets a ready WhatsApp message with their code and password. */
export function QuickAdd() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const tab: Tab = params.get("tab") === "paste" ? "paste" : params.get("tab") === "excel" ? "excel" : "one";
  const { data: groupsPage } = useGroups();
  const groups = groupsPage?.items ?? [];
  const wanted = Number(params.get("group"));
  const [picked, setPicked] = useState<number | null | undefined>(undefined);
  // The group: the one picked here, else ?group=, else the first one.
  const groupId = picked !== undefined ? picked : groups.find((g) => g.id === wanted)?.id ?? groups[0]?.id ?? null;
  const group = groups.find((g) => g.id === groupId) ?? null;
  const [added, setAdded] = useState<Added[]>([]);

  function setTab(next: Tab) {
    const p = new URLSearchParams(params);
    if (next === "one") p.delete("tab");
    else p.set("tab", next);
    const qs = p.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }

  function remember(rows: QuickAddRow[]) {
    const fresh = rows.filter((r) => r.status === "created" && r.student_id).map((r) => ({
      id: r.student_id!, name: r.full_name, code: r.student_code ?? "", password: r.generated_password, phone: r.phone,
      group: group?.name ?? "من غير جروب", color: group?.color_key ?? null,
    }));
    setAdded((prev) => [...fresh.reverse(), ...prev]);
    return fresh.length;
  }

  return (
    <div className="pb-8">
      <div className="text-[13px] text-text-muted">
        <Link href="/admin/students" className="inline-flex min-h-11 items-center hover:text-text">الطلبة</Link> / جديد
      </div>
      <h1 className="mt-0.5 font-display text-[34px] font-normal leading-tight sm:text-[44px]">إضافة طلبة</h1>

      <div className="mt-5 flex flex-wrap items-start gap-5">
        <section
          aria-label="إضافة طلبة"
          className="min-w-0 flex-[1_1_520px] overflow-hidden rounded-[26px] border border-border bg-surface shadow-[var(--shadow-1)]"
        >
          <div className="p-5 text-white" style={{ background: group ? `linear-gradient(135deg, ${groupPair(group.color_key).front}, ${groupPair(group.color_key).deep})` : "#5B4A66" }}>
            <div className="text-sm font-semibold opacity-90">هيتضافوا لجروب</div>
            <div role="group" aria-label="الجروب" className="mt-2.5 flex flex-wrap gap-2">
              {groups.map((g) => (
                <GroupChip key={g.id} group={g} on={g.id === groupId} onPick={() => setPicked(g.id)} />
              ))}
              <button
                type="button"
                aria-pressed={groupId === null}
                onClick={() => setPicked(null)}
                className={cn("min-h-11 rounded-[13px] px-3.5 text-sm font-medium", groupId === null ? "bg-white text-[#210A28]" : "bg-black/25 text-white hover:bg-black/35")}
              >
                من غير جروب
              </button>
            </div>
          </div>

          <div className="flex flex-col gap-4 p-5">
            <div role="group" aria-label="طريقة الإضافة" className="flex flex-wrap gap-1 rounded-[16px] bg-surface-2 p-1">
              {TABS.map(([t, label]) => (
                <button
                  key={t}
                  type="button"
                  aria-pressed={tab === t}
                  onClick={() => setTab(t)}
                  className={cn("min-h-11 flex-1 rounded-[12px] px-3 text-[15px] font-semibold", tab === t ? "bg-surface text-text shadow-[var(--shadow-1)]" : "text-text-muted hover:text-text")}
                >
                  {label}
                </button>
              ))}
            </div>
            {tab === "one" ? <OneByOne groupId={groupId} onAdded={remember} /> : null}
            {tab === "paste" ? <PasteList groupId={groupId} onAdded={remember} /> : null}
            {tab === "excel" ? <ExcelImport /> : null}
          </div>
        </section>

        {added.length ? <AddedList added={added} onUndone={(id) => setAdded((prev) => prev.filter((a) => a.id !== id))} /> : null}
      </div>
    </div>
  );
}

function GroupChip({ group, on, onPick }: { group: AdminGroup; on: boolean; onPick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onPick}
      className={cn("min-h-11 rounded-[13px] px-3.5 text-sm font-medium", on ? "bg-white text-[#210A28]" : "bg-black/25 text-white hover:bg-black/35")}
    >
      <bdi dir={textDir(group.name)}>{group.name}</bdi>
    </button>
  );
}

// ------------------------------------------------------------------------------- one by one ----

function OneByOne({ groupId, onAdded }: { groupId: number | null; onAdded: (rows: QuickAddRow[]) => number }) {
  const [form, setForm] = useState({ name: "", phone: "", address: "" });
  const [error, setError] = useState("");
  const nameRef = useRef<HTMLInputElement>(null);
  const phoneRef = useRef<HTMLInputElement>(null);
  const save = useQuickAdd();

  async function saveOne() {
    if (save.isPending) return;
    if (form.name.trim().length < 2) {
      setError("اكتبي الاسم");
      nameRef.current?.focus();
      return;
    }
    try {
      const { rows } = await save.mutateAsync({ group_id: groupId, students: [{ full_name: form.name, phone: form.phone, address: form.address }] });
      const row = rows[0];
      if (row?.status !== "created") {
        setError(row?.message ?? "مقدرناش نضيفه، جرّبي تاني");
        (row?.status === "name" ? nameRef : phoneRef).current?.focus();
        return;
      }
      onAdded(rows);
      setForm({ name: "", phone: "", address: "" });
      setError("");
      nameRef.current?.focus();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "مقدرناش نضيفه، جرّبي تاني");
    }
  }

  const enterSaves = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      void saveOne();
    }
  };
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setForm((f) => ({ ...f, [k]: e.target.value }));
    setError("");
  };

  return (
    <div className="flex flex-col gap-3.5">
      <label className="flex flex-col gap-1.5 text-sm font-medium">
        اسم الطالب
        <input
          ref={nameRef}
          className={inputClass}
          value={form.name}
          onChange={set("name")}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              phoneRef.current?.focus();
            }
          }}
          autoComplete="off"
          maxLength={120}
          placeholder="الاسم الثنائي كفاية"
          autoFocus
        />
      </label>
      <label className="flex flex-col gap-1.5 text-sm font-medium">
        الموبايل
        <input ref={phoneRef} className={cn(inputClass, "text-right font-num")} dir="ltr" inputMode="tel" value={form.phone} onChange={set("phone")} onKeyDown={enterSaves} autoComplete="off" maxLength={40} placeholder="01x xxxx xxxx" />
      </label>
      <label className="flex flex-col gap-1.5 text-sm font-medium">
        العنوان (اختياري)
        <input className={inputClass} value={form.address} onChange={set("address")} onKeyDown={enterSaves} autoComplete="off" maxLength={200} placeholder="ممكن يتكمل بعدين" />
      </label>
      <p role="status" className="min-h-[22px] text-sm text-danger-fg">{error}</p>
      <button
        type="button"
        onClick={() => void saveOne()}
        disabled={save.isPending}
        className="ds-press min-h-14 rounded-[17px] bg-accent text-[17px] font-bold text-on-accent disabled:opacity-60"
      >
        {save.isPending ? "بنضيفه…" : "ضيفي وهاتي اللي بعده"}
      </button>
      <p className="text-center text-[13px] text-text-muted">من الكيبورد: Enter ينقلك للموبايل، وEnter تاني يحفظ ويفضّي الخانات</p>
      <Link href="/admin/students/new?full=1" className="inline-flex min-h-11 items-center justify-center text-sm font-semibold text-primary-soft-fg underline-offset-4 hover:underline">
        عايزة تكتبي كل بياناته؟ (ولي الأمر، المدرسة، آخر الاشتراك)
      </Link>
    </div>
  );
}

// -------------------------------------------------------------------------------- paste list ----

function PasteList({ groupId, onAdded }: { groupId: number | null; onAdded: (rows: QuickAddRow[]) => number }) {
  const [text, setText] = useState("");
  const typed = useDebounced(text, 400);
  const lines = parseLines(typed);
  const students = lines.map(({ full_name, phone }) => ({ full_name, phone }));
  const check = useQuickCheck(groupId, students);
  const save = useQuickAdd();
  const rows = check.data && check.data.rows.length === lines.length ? check.data.rows : [];
  const ready = rows.filter((r) => r.status === "ready").length;
  // The statuses belong to what's in the box now (the debounce caught up and the check answered).
  const settled = text === typed && rows.length === lines.length && !check.isFetching;

  async function saveAll() {
    if (!ready || save.isPending) return;
    try {
      const result = await save.mutateAsync({ group_id: groupId, students });
      const n = onAdded(result.rows);
      // What didn't go in stays in the box for a fix.
      setText(lines.filter((_, i) => result.rows[i]?.status !== "created").map((l) => l.line).join("\n"));
      toast.success(`اتضاف ${studentCount(n)}`);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "مقدرناش نضيفهم، جرّبي تاني");
    }
  }

  return (
    <div className="flex flex-col gap-3.5">
      <label className="flex flex-col gap-1.5 text-sm font-medium">
        كل طالب في سطر: الاسم والموبايل
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={6}
          placeholder="الصقي من واتساب أو إكسل"
          className="min-h-40 w-full resize-y rounded-[15px] border-2 border-border bg-bg px-4 py-3.5 leading-[1.8] outline-none focus:border-accent"
        />
      </label>
      {!text ? (
        <button type="button" onClick={() => setText(SAMPLE_LIST)} className="min-h-11 self-start rounded-[13px] border border-border px-4 text-sm hover:bg-surface-2">
          جربي بمثال
        </button>
      ) : null}
      {rows.length ? (
        <ul aria-label="الليستة" aria-busy={check.isFetching || !settled} className="flex flex-col gap-[7px]">
          {rows.map((r, i) => {
            const ok = r.status === "ready";
            return (
              <li key={`${i}-${lines[i]?.line}`} className="flex min-h-12 flex-wrap items-center gap-x-3 gap-y-0.5 rounded-[14px] bg-surface-2 px-3.5 py-1.5">
                <strong className="min-w-0 flex-1 truncate text-[15px] font-semibold">{r.full_name || "من غير اسم"}</strong>
                {r.phone ? <span dir="ltr" className="font-num text-sm text-text-muted">{r.phone}</span> : null}
                <span className={cn("rounded-full px-2.5 py-0.5 text-[13px] font-semibold", ok ? "bg-success-soft text-success-fg" : "bg-danger-soft text-danger-fg")}>{r.message}</span>
              </li>
            );
          })}
        </ul>
      ) : null}
      <button
        type="button"
        onClick={() => void saveAll()}
        disabled={!ready || !settled || save.isPending}
        className={cn("ds-press min-h-14 rounded-[17px] text-[17px] font-bold disabled:cursor-not-allowed", ready && settled ? "bg-accent text-on-accent" : "bg-surface-2 text-text-muted")}
      >
        {save.isPending ? "بنضيفهم…" : saveAllLabel(settled ? ready : 0, lines.length)}
      </button>
    </div>
  );
}

// ------------------------------------------------------------------------- اتضافوا دلوقتي ----

function AddedList({ added, onUndone }: { added: Added[]; onUndone: (id: number) => void }) {
  const { data: brand } = useBranding();
  const remove = useDeleteStudent();
  const origin = typeof window === "undefined" ? "" : window.location.origin;
  const withPasswords = added.filter((a) => a.password);

  async function undo(a: Added) {
    try {
      await remove.mutateAsync(a.id);
      onUndone(a.id);
      toast.success(`اتشال ${a.name}`);
    } catch {
      // shown globally
    }
  }

  async function downloadPasswords() {
    try {
      const rows = withPasswords.map((a) => ({ student_code: a.code, full_name: a.name, password: a.password as string }));
      const { blob, filename } = await api.postBlob("/admin/students/credentials.xlsx", { rows });
      saveBlob(blob, filename || "student-credentials.xlsx");
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "مقدرناش ننزّل الباسوردات، جرّبي تاني");
    }
  }

  return (
    <section aria-label="اتضافوا دلوقتي" className="min-w-0 flex-[1_1_320px] rounded-[26px] border border-border bg-surface p-5 shadow-[var(--shadow-1)]">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="font-display text-2xl font-normal">اتضافوا دلوقتي</h2>
        <strong className="font-num text-lg">{added.length}</strong>
      </div>
      <p className="mt-1 text-[13px] text-text-muted">الباسورد بيظهر هنا بس، ابعتيه أو نزّليه قبل ما تقفلي الصفحة.</p>
      <ul className="mt-3 flex flex-col gap-2">
        {added.map((a) => {
          const wa = waLink(a.phone, credentialsMessage({ name: a.name, code: a.code, password: a.password, link: `${origin}/login`, brand: brand?.display_name ?? "المنصة" }));
          return (
            <li key={a.id} className="ds-rise flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-[15px] bg-surface-2 px-3.5 py-2.5">
              <span aria-hidden className="size-3 shrink-0 rounded-full" style={{ background: a.color !== null ? groupPair(a.color).front : "#5B4A66" }} />
              <span className="flex min-w-0 flex-1 flex-col">
                <strong className="truncate text-[15px] font-semibold">{a.name}</strong>
                <span className="text-[13px] text-text-muted"><bdi dir={textDir(a.group)}>{a.group}</bdi>، <span dir="ltr" className="whitespace-nowrap font-num">{a.phone}</span></span>
                <span dir="ltr" className="text-end font-num text-[13px]">{a.code}{a.password ? ` · ${a.password}` : ""}</span>
              </span>
              <span className="flex gap-1.5">
                {wa ? (
                  <a href={wa} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center rounded-[12px] bg-[#25D366] px-3 text-sm font-semibold text-[#073B1E]">
                    ابعتيله الكود
                  </a>
                ) : null}
                <button
                  type="button"
                  onClick={() => void undo(a)}
                  disabled={remove.isPending}
                  aria-label={`تراجع عن ${a.name}`}
                  className="min-h-11 rounded-[12px] border border-border px-3 text-sm font-semibold hover:bg-surface"
                >
                  تراجع
                </button>
              </span>
            </li>
          );
        })}
      </ul>
      {withPasswords.length ? (
        <button type="button" onClick={() => void downloadPasswords()} className="mt-3 inline-flex min-h-11 items-center text-sm font-semibold text-primary-soft-fg underline-offset-4 hover:underline">
          نزّلي الأكواد والباسوردات Excel
        </button>
      ) : null}
    </section>
  );
}
