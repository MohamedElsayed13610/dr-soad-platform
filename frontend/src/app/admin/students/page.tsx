"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Download, FileSpreadsheet, KeyRound, Search, Trash2, UserCog } from "lucide-react";
import { Suspense, useEffect, useState } from "react";
import { toast } from "sonner";
import { StudentFolder } from "@/components/objects/student-folder";
import { FolderSkeleton } from "@/components/objects/skeletons";
import { GroupFormDialog, type GroupFormValues } from "@/components/groups/group-form-dialog";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { ErrorState } from "@/components/ui/error-state";
import { PreviewError } from "@/components/ui/preview-error";
import { Input } from "@/components/ui/input";
import { Pagination } from "@/components/ui/pagination";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useGroups, useMoveStudents } from "@/hooks/use-groups";
import { useBulkAction, useDeletePreview, useDeleteStudent, useResetPassword, useStudents } from "@/hooks/use-students";
import { api, ApiError, saveBlob } from "@/lib/api";
import { studentCount } from "@/lib/groups";
import { morphName } from "@/lib/motion";
import { stageLabel } from "@/lib/courses";
import { groupPair } from "@/lib/object-palette";
import { SUBSCRIPTION_WORD, folderOf, parseFolderFilters, pickedText, studentsSub } from "@/lib/student-folders";
import type { StudentRow, SubscriptionStatus } from "@/lib/types";
import { cn } from "@/lib/utils";
import { textDir } from "@/lib/objects";

const ALL = "__all__";
const FOLDERS_PAGE = 48;
const TABLE_PAGE = 25;

/** PHASE-R R6 `students` row (design v2 Main `students`): folders with search, group chips and a selection
 *  mode; a compact table for bulk work (from 640 px; phones only get the folders). Filters live in the URL. */
export default function AdminStudentsPage() {
  return (
    <Suspense fallback={<FoldersLoading />}>
      <StudentsScreen />
    </Suspense>
  );
}

function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const id = window.setTimeout(() => setV(value), ms);
    return () => window.clearTimeout(id);
  }, [value, ms]);
  return v;
}

function StudentsScreen() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const table = params.get("view") === "table";
  const url = parseFolderFilters(params);
  const [q, setQ] = useState("");
  const query = useDebounced(q.trim(), 250);

  const [picking, setPicking] = useState(false);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [resetTarget, setResetTarget] = useState<StudentRow | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<StudentRow | null>(null);
  const [bulkDelete, setBulkDelete] = useState(false);
  const [generatedPassword, setGeneratedPassword] = useState<{ name: string; password: string } | null>(null);
  const [bulkGroupOpen, setBulkGroupOpen] = useState(false);
  const [newGroupOpen, setNewGroupOpen] = useState(false);

  const { data, isLoading, error, refetch } = useStudents({
    q: query || undefined, group_id: url.group_id, no_group: url.no_group, subscription: url.subscription,
    page: url.page, page_size: table ? TABLE_PAGE : FOLDERS_PAGE,
  });
  const { data: groupsPage } = useGroups();
  const moveStudents = useMoveStudents();
  const deleteStudent = useDeleteStudent();
  const resetPassword = useResetPassword();
  const bulkAction = useBulkAction();
  const deletePreview = useDeletePreview(deleteTarget?.id ?? null);

  const students = data?.items ?? [];
  const groups = groupsPage?.items ?? [];
  const filtered = !!(query || url.group_id || url.no_group || url.subscription);
  // The selection bar: in picking mode on the folders, or as soon as something is ticked in the table.
  const barOpen = picking || (table && selected.size > 0);
  // Derived, not synced via an effect: if the selection empties while a dialog is open, it closes.
  const groupDialogOpen = bulkGroupOpen && selected.size > 0;

  function setParams(patch: Record<string, string | null>) {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) {
      if (v === null) next.delete(k);
      else next.set(k, v);
    }
    if (!("page" in patch)) next.delete("page");
    const qs = next.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }

  function toggleOne(id: number) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }
  function toggleAll() {
    setSelected(selected.size === students.length ? new Set() : new Set(students.map((s) => s.id)));
  }
  function stopPicking() {
    setPicking(false);
    setSelected(new Set());
  }

  async function handleReset(password?: string) {
    if (!resetTarget) return;
    try {
      const result = await resetPassword.mutateAsync({ id: resetTarget.id, password });
      if (result.generated_password) setGeneratedPassword({ name: resetTarget.full_name, password: result.generated_password });
      else toast.success("الباسورد اتغيّر");
      setResetTarget(null);
    } catch {
      // the global MutationCache shows the toast (app/providers.tsx)
    }
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    try {
      await deleteStudent.mutateAsync(deleteTarget.id);
      toast.success(`اتمسح ${deleteTarget.full_name}`);
      setDeleteTarget(null);
    } catch {
      // shown globally
    }
  }

  // Every bulk action guards an empty selection itself: the buttons are disabled then, and a dialog left
  // open after the selection emptied must never send an empty list.
  async function runBulk(action: "activate" | "deactivate" | "delete") {
    if (selected.size === 0) return;
    try {
      const result = await bulkAction.mutateAsync({ student_ids: [...selected], action });
      toast.success(`اتعمل على ${studentCount(result.affected)}`);
      setBulkDelete(false);
      stopPicking();
    } catch {
      // shown globally
    }
  }

  async function addSelectedToGroup(groupId: number) {
    if (selected.size === 0) return setBulkGroupOpen(false);
    try {
      const result = await bulkAction.mutateAsync({ student_ids: [...selected], action: "add_to_group", group_id: groupId });
      toast.success(`اتضاف ${studentCount(result.affected)} للجروب`);
      setBulkGroupOpen(false);
      stopPicking();
    } catch {
      // shown globally
    }
  }

  // «انقليهم لجروب جديد» (SPEC §16 D4, design v2 Main start="move"): one request makes the group and moves
  // the picked students into it with their points.
  function moveToNewGroup(values: GroupFormValues) {
    if (selected.size === 0) return setNewGroupOpen(false);
    moveStudents.mutate(
      { studentIds: [...selected], target: { new_group: values } },
      {
        onSuccess: ({ group, moved }) => {
          toast.success(`اتعمل ${group.name} واتنقل له ${studentCount(moved)}`);
          setNewGroupOpen(false);
          stopPicking();
        },
      },
    );
  }

  async function exportExcel() {
    try {
      const { blob, filename } = await api.getBlob(`/admin/students/export.xlsx`);
      saveBlob(blob, filename || "students.xlsx");
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "مقدرناش نطلّع الملف، جرّبي تاني");
    }
  }

  const chips: { key: string; label: string; on: boolean; color?: string; pick: () => void }[] = [
    { key: "all", label: "الكل", on: !url.group_id && !url.no_group, pick: () => setParams({ group: null, no_group: null }) },
    ...groups.map((g) => ({
      key: `g${g.id}`, label: g.name, on: url.group_id === g.id, color: groupPair(g.color_key).front,
      pick: () => setParams({ group: String(g.id), no_group: null }),
    })),
    { key: "none", label: "من غير جروب", on: !!url.no_group, pick: () => setParams({ group: null, no_group: "1" }) },
  ];

  return (
    <div className="pb-6">
      <header className="flex flex-wrap items-end justify-between gap-3.5">
        <div>
          <h1 className="font-display text-[34px] font-normal leading-tight sm:text-[44px]">الطلبة</h1>
          <p className="text-sm text-text-muted">{data ? studentsSub(data.total, picking) : "\u00a0"}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {!table ? (
            <button
              type="button"
              aria-pressed={picking}
              onClick={() => (picking ? stopPicking() : setPicking(true))}
              className={cn(
                "ds-press min-h-12 rounded-[15px] border-2 px-[18px] text-[15px] font-semibold",
                picking ? "border-accent bg-accent text-on-accent" : "border-border-strong bg-surface text-text hover:border-accent",
              )}
            >
              {picking ? "خلصت" : "اختاري طلبة"}
            </button>
          ) : null}
          <Link href="/admin/students/new" className="ds-press inline-flex min-h-12 items-center rounded-[15px] bg-accent px-[18px] text-[15px] font-bold text-on-accent">
            + طالب جديد
          </Link>
        </div>
      </header>

      <div className="mt-4 flex flex-wrap items-center gap-2.5">
        <label className="relative min-w-[220px] flex-[1_1_260px]">
          <span className="sr-only">دوري على طالب</span>
          <Search size={17} aria-hidden className="pointer-events-none absolute start-3.5 top-1/2 -translate-y-1/2 text-text-muted" />
          <Input className="h-12 rounded-[15px] ps-10" placeholder="دوري بالاسم أو الموبايل أو الكود" value={q} onChange={(e) => { setQ(e.target.value); if (url.page > 1) setParams({}); }} />
        </label>
        <Select value={url.subscription ?? ALL} onValueChange={(v) => setParams({ subscription: v === ALL ? null : v })}>
          <SelectTrigger aria-label="الاشتراك" className="h-12 w-44 rounded-[15px]"><SelectValue placeholder="الاشتراك" /></SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>كل الاشتراكات</SelectItem>
            {(Object.keys(SUBSCRIPTION_WORD) as SubscriptionStatus[]).map((s) => (
              <SelectItem key={s} value={s}>الاشتراك {SUBSCRIPTION_WORD[s]}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <div className="flex items-center gap-1 rounded-[15px] border border-border bg-surface p-1 max-sm:hidden" role="group" aria-label="طريقة العرض">
          {[["folders", "فولدرات"], ["table", "جدول"]].map(([v, label]) => (
            <button
              key={v}
              type="button"
              aria-pressed={(v === "table") === table}
              onClick={() => { stopPicking(); setParams({ view: v === "table" ? "table" : null }); }}
              className={cn("min-h-10 rounded-[11px] px-3.5 text-sm font-semibold", (v === "table") === table ? "bg-primary text-primary-fg" : "text-text-muted hover:text-text")}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-2.5 flex flex-wrap gap-2" role="group" aria-label="الجروبات">
        {chips.map((c) => (
          <button
            key={c.key}
            type="button"
            aria-pressed={c.on}
            onClick={c.pick}
            className={cn(
              "min-h-12 rounded-[15px] border px-4 text-sm font-medium transition-colors",
              c.on ? (c.color ? "border-transparent text-white" : "border-accent bg-accent text-on-accent") : "border-border bg-surface text-text hover:border-border-strong",
            )}
            style={c.on && c.color ? { background: c.color } : undefined}
          >
            <bdi dir={textDir(c.label)}>{c.label}</bdi>
          </button>
        ))}
      </div>

      <section aria-label="الطلبة" className="mt-5">
        {error ? <ErrorState message={error instanceof ApiError ? error.message : "مقدرناش نحمّل الطلبة، جرّبي تاني"} onRetry={() => refetch()} /> : null}
        {isLoading ? (
          <FoldersGridSkeleton />
        ) : students.length === 0 && !error ? (
          filtered ? (
            <p className="py-10 text-center font-hand text-lg font-semibold text-text-muted">مفيش طالب بالبيانات دي. جربي أول حرفين من اسمه.</p>
          ) : (
            <div className="grid min-h-[180px] place-items-center gap-2 rounded-[26px] border-2 border-dashed border-border p-6 text-center">
              <p className="font-hand text-xl font-semibold text-text-muted">لسه مفيش طلبة</p>
              <Link href="/admin/students/new" className="inline-flex min-h-11 items-center font-semibold text-primary-soft-fg underline-offset-4 hover:underline">ضيفي أول طالب</Link>
            </div>
          )
        ) : (
          <>
            <div className={cn("grid grid-cols-[repeat(auto-fill,minmax(min(100%,256px),1fr))] gap-4", table && "sm:hidden")}>
              {students.map((s, i) => (
                <StudentFolder
                  key={s.id}
                  {...folderOf(s)}
                  index={i}
                  {...(picking
                    ? { selected: selected.has(s.id), onToggle: () => toggleOne(s.id) }
                    : { href: `/admin/students/${s.id}`, morph: morphName("student", s.id) })}
                />
              ))}
            </div>
            {table ? (
              <StudentsTable
                students={students}
                selected={selected}
                onToggle={toggleOne}
                onToggleAll={toggleAll}
                onReset={setResetTarget}
                onDelete={setDeleteTarget}
              />
            ) : null}
            <Pagination page={data?.page || 1} pageSize={data?.page_size || FOLDERS_PAGE} total={data?.total || 0} onPageChange={(p) => setParams({ page: String(p) })} />
          </>
        )}
      </section>

      <div className="mt-6 flex flex-wrap gap-2">
        <Button variant="secondary" asChild>
          <Link href="/admin/students/new?tab=excel"><FileSpreadsheet size={17} aria-hidden /> ضيفي من Excel</Link>
        </Button>
        <Button variant="secondary" onClick={exportExcel}><Download size={17} aria-hidden /> نزّلي الطلبة Excel</Button>
      </div>

      {barOpen ? (
        <div role="toolbar" aria-label="اللي اخترتيهم" className="ds-rise sticky bottom-5 z-10 mx-auto mt-5 flex w-fit max-w-full flex-wrap items-center justify-center gap-2.5 rounded-[20px] bg-accent px-3 py-2.5 text-on-accent shadow-[var(--shadow-2)]">
          <strong className="px-1.5 text-[15px]">{pickedText(selected.size)}</strong>
          <BarButton strong disabled={selected.size === 0} onClick={() => { moveStudents.reset(); setNewGroupOpen(true); }}>انقليهم لجروب جديد</BarButton>
          <BarButton disabled={selected.size === 0} onClick={() => setBulkGroupOpen(true)}>ضيفيهم لجروب</BarButton>
          {table ? (
            <>
              <BarButton disabled={selected.size === 0} onClick={() => runBulk("activate")}>افتحي الحساب</BarButton>
              <BarButton disabled={selected.size === 0} onClick={() => runBulk("deactivate")}>اقفلي الحساب</BarButton>
              <BarButton disabled={selected.size === 0} onClick={() => setBulkDelete(true)}>امسحيهم</BarButton>
            </>
          ) : null}
          <BarButton onClick={stopPicking}>إلغاء</BarButton>
        </div>
      ) : null}

      <GroupFormDialog
        key={newGroupOpen ? "move-open" : "move-closed"}
        open={newGroupOpen && selected.size > 0}
        onOpenChange={setNewGroupOpen}
        title="جروب جديد"
        moving={selected.size}
        pending={moveStudents.isPending}
        error={moveStudents.error}
        onSubmit={moveToNewGroup}
      />

      <Dialog open={groupDialogOpen} onOpenChange={setBulkGroupOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogTitle>ضيفي {studentCount(selected.size)} لجروب</DialogTitle>
          <div className="mt-4 flex flex-col gap-2">
            {groups.map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => addSelectedToGroup(g.id)}
                className="flex min-h-12 items-center gap-3 rounded-[14px] border border-border px-3.5 text-start text-[15px] hover:bg-surface-2"
              >
                <span aria-hidden className="size-3 shrink-0 rounded-full" style={{ background: groupPair(g.color_key).front }} />
                <bdi dir={textDir(g.name)}>{g.name}</bdi>
              </button>
            ))}
          </div>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={bulkDelete && selected.size > 0}
        onOpenChange={setBulkDelete}
        title={`تمسحي ${studentCount(selected.size)}؟`}
        description="هيتمسح كل حاجة بتاعتهم ومش هترجع. أكوادهم مش هتتدّى لحد تاني."
        confirmLabel="امسحيهم"
        destructive
        loading={bulkAction.isPending}
        onConfirm={() => runBulk("delete")}
      />

      <ResetPasswordDialog target={resetTarget} onClose={() => setResetTarget(null)} onReset={handleReset} loading={resetPassword.isPending} />

      <ConfirmDialog
        open={!!deleteTarget}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title={`تمسحي ${deleteTarget?.full_name || ""}؟`}
        destructive
        confirmLabel="امسحيه"
        loading={deleteStudent.isPending}
        onConfirm={handleDelete}
        description={
          deletePreview.data
            ? `هيتمسح كل حاجة بتاعته ومش هترجع: ${deletePreview.data.groups} جروب، ${deletePreview.data.attempts} امتحان، ${deletePreview.data.attendance} حضور. كوده مش هيتدّى لطالب تاني.`
            : deletePreview.error ? <PreviewError onRetry={() => deletePreview.refetch()} /> : "بنشوف هيتمسح إيه…"
        }
      />

      <Dialog open={!!generatedPassword} onOpenChange={(open) => !open && setGeneratedPassword(null)}>
        {generatedPassword ? (
          <DialogContent className="text-center sm:max-w-sm">
            <DialogTitle>باسورد {generatedPassword.name} الجديد</DialogTitle>
            <DialogDescription>احفظيه دلوقتي، مش هيظهر تاني.</DialogDescription>
            <p dir="ltr" className="mt-4 rounded-[14px] bg-surface-2 py-3 font-num text-2xl tracking-wider">{generatedPassword.password}</p>
            <Button className="mt-4 w-full" onClick={() => setGeneratedPassword(null)}>تمام</Button>
          </DialogContent>
        ) : null}
      </Dialog>
    </div>
  );
}

function BarButton({ children, onClick, disabled, strong }: { children: string; onClick: () => void; disabled?: boolean; strong?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "ds-press min-h-[46px] rounded-[14px] px-4 text-[15px] font-semibold disabled:opacity-50",
        strong ? "bg-[#210A28] text-white" : "bg-white/55 text-[#210A28] hover:bg-white/80",
      )}
    >
      {children}
    </button>
  );
}

function StudentsTable({ students, selected, onToggle, onToggleAll, onReset, onDelete }: {
  students: StudentRow[];
  selected: Set<number>;
  onToggle: (id: number) => void;
  onToggleAll: () => void;
  onReset: (s: StudentRow) => void;
  onDelete: (s: StudentRow) => void;
}) {
  return (
    <div className="overflow-x-auto rounded-[20px] border border-border bg-surface max-sm:hidden">
      <table className="w-full text-sm">
        <thead className="bg-surface-2 text-xs text-text-muted">
          <tr>
            <th className="w-12 p-3"><Checkbox aria-label="اختاري الكل" checked={students.length > 0 && selected.size === students.length} onCheckedChange={onToggleAll} /></th>
            <th className="p-3 text-start">الطالب</th>
            <th className="p-3 text-start">الكود</th>
            <th className="p-3 text-start">الجروب</th>
            <th className="p-3 text-start">الاشتراك</th>
            <th className="p-3 text-start">الحساب</th>
            <th className="p-3 text-start"><span className="sr-only">حاجات</span></th>
          </tr>
        </thead>
        <tbody>
          {students.map((s) => (
            <tr key={s.id} className="border-t border-border">
              <td className="p-3"><Checkbox aria-label={`اختاري ${s.full_name}`} checked={selected.has(s.id)} onCheckedChange={() => onToggle(s.id)} /></td>
              <td className="p-3">
                <Link href={`/admin/students/${s.id}`} className="font-semibold hover:text-primary-soft-fg">{s.full_name}</Link>
                {s.phone ? <div dir="ltr" className="text-end text-xs text-text-muted">{s.phone}</div> : null}
              </td>
              <td dir="ltr" className="p-3 text-end font-num text-text-muted">{s.student_code || "—"}</td>
              <td className="p-3">
                {s.group_name ? (
                  <span className="inline-flex items-center gap-2">
                    <span aria-hidden className="size-2.5 rounded-full" style={{ background: groupPair(s.group_color).front }} />
                    <bdi dir={textDir(s.group_name)}>{s.group_name}</bdi>
                    {s.group_track && s.group_stage ? (
                      <span dir="ltr" className="rounded-full bg-surface-2 px-2 py-0.5 text-xs text-text-muted">{stageLabel(s.group_track, s.group_stage)}</span>
                    ) : null}
                  </span>
                ) : <span className="text-text-muted">من غير جروب</span>}
              </td>
              <td className="p-3"><StatusBadge value={s.effective_subscription} /></td>
              <td className="p-3"><StatusBadge value={s.is_active} /></td>
              <td className="p-3">
                <div className="flex items-center gap-1">
                  <Button variant="ghost" size="sm" asChild><Link href={`/admin/students/${s.id}`} aria-label={`ملف ${s.full_name}`}><UserCog size={16} aria-hidden /></Link></Button>
                  <Button variant="ghost" size="sm" onClick={() => onReset(s)} aria-label={`باسورد جديد لـ ${s.full_name}`}><KeyRound size={16} aria-hidden /></Button>
                  <Button variant="ghost" size="sm" onClick={() => onDelete(s)} aria-label={`امسحي ${s.full_name}`}><Trash2 size={16} aria-hidden className="text-danger-fg" /></Button>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ResetPasswordDialog({ target, onClose, onReset, loading }: { target: StudentRow | null; onClose: () => void; onReset: (password?: string) => void; loading: boolean }) {
  return (
    <Dialog open={!!target} onOpenChange={(open) => !open && onClose()}>
      {target ? (
        <DialogContent className="sm:max-w-sm">
          <DialogTitle>باسورد جديد لـ {target.full_name}</DialogTitle>
          <DialogDescription>سيبيها فاضية ونعمل واحد لوحدنا.</DialogDescription>
          <form
            className="mt-4 flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              const password = String(new FormData(e.currentTarget).get("password") || "").trim();
              onReset(password || undefined);
            }}
          >
            <Input name="password" dir="ltr" minLength={8} placeholder="الباسورد الجديد (لو عايزة)" aria-label="الباسورد الجديد" />
            <Button loading={loading}>غيّري الباسورد</Button>
          </form>
        </DialogContent>
      ) : null}
    </Dialog>
  );
}

function FoldersGridSkeleton() {
  return (
    <div aria-busy className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,256px),1fr))] gap-4">
      {Array.from({ length: 8 }, (_, i) => <FolderSkeleton key={i} className={i > 1 ? "max-sm:hidden" : undefined} />)}
    </div>
  );
}

function FoldersLoading() {
  return (
    <div className="flex flex-col gap-4">
      <Skeleton className="h-12 w-40" />
      <Skeleton className="h-12 w-full rounded-[15px]" />
      <FoldersGridSkeleton />
    </div>
  );
}
