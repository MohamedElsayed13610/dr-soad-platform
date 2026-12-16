"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { AlertTriangle, ArrowRight, GraduationCap, Pencil, Plus, Search, Trash2, UserPlus, UsersRound, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { GroupFormDialog } from "@/components/groups/group-form-dialog";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ErrorState } from "@/components/ui/error-state";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useCourses } from "@/hooks/use-courses";
import {
  useAddByGrade,
  useAddMembers,
  useAssignCourse,
  useDeleteGroup,
  useGroup,
  useGroupMembers,
  useRemoveCourse,
  useRemoveMember,
  useUpdateGroup,
  type GroupPayload,
} from "@/hooks/use-groups";
import { useStudents } from "@/hooks/use-students";
import { ApiError } from "@/lib/api";
import { STAGE_LABEL, TRACK_LABEL } from "@/lib/courses";

const GRADES = ["G10", "G11", "G12"] as const;

export default function GroupDetailPage() {
  const params = useParams<{ id: string }>();
  const groupId = Number(params.id);

  const { data: group, isLoading, error, refetch } = useGroup(groupId);
  const { data: members } = useGroupMembers(groupId);
  const { data: courses } = useCourses();
  const addMembers = useAddMembers(groupId);
  const removeMember = useRemoveMember(groupId);
  const addByGrade = useAddByGrade(groupId);
  const assignCourse = useAssignCourse(groupId);
  const removeCourse = useRemoveCourse(groupId);
  const updateGroup = useUpdateGroup(groupId);
  const deleteGroup = useDeleteGroup();
  const router = useRouter();
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [inUseInfo, setInUseInfo] = useState<{ live_sessions: string[]; exams: string[] } | null>(null);

  const [addMemberOpen, setAddMemberOpen] = useState(false);
  const [gradeOpen, setGradeOpen] = useState(false);
  const [gradeChoice, setGradeChoice] = useState<string>("G10");
  const [gradePreviewCount, setGradePreviewCount] = useState<number | null>(null);
  const [courseToAssign, setCourseToAssign] = useState("");

  if (isLoading) return <Skeleton className="h-96 w-full" />;
  if (error || !group) return <ErrorState message={error instanceof ApiError ? error.message : "تعذر تحميل المجموعة"} onRetry={() => refetch()} />;

  async function previewGrade() {
    try {
      const result = await addByGrade.mutateAsync({ gradeLevel: gradeChoice, dryRun: true });
      setGradePreviewCount(result.would_add ?? 0);
    } catch {
      // toast already shown globally (app/providers.tsx MutationCache)
    }
  }

  async function confirmGrade() {
    try {
      const result = await addByGrade.mutateAsync({ gradeLevel: gradeChoice, dryRun: false });
      toast.success(`تمت إضافة ${result.added ?? 0} طالب`);
      setGradeOpen(false);
      setGradePreviewCount(null);
    } catch {
      // toast already shown globally
    }
  }

  async function assignSelectedCourse() {
    if (!courseToAssign) return;
    try {
      await assignCourse.mutateAsync({ courseId: Number(courseToAssign) });
      setCourseToAssign("");
      toast.success("تم إسناد الكورس للمجموعة");
    } catch {
      // toast already shown globally
    }
  }

  function saveGroup(payload: GroupPayload) {
    updateGroup.mutate(payload, {
      onSuccess: () => {
        setEditOpen(false);
        toast.success("اتحفظ");
      },
    });
  }

  async function removeGroup() {
    if (!group) return;
    try {
      await deleteGroup.mutateAsync(group.id);
      toast.success(`اتمسح ${group.name}`);
      router.push("/admin/groups");
    } catch (err) {
      setDeleteOpen(false);
      if (err instanceof ApiError && err.code === "GROUP_IN_USE") setInUseInfo(err.details as { live_sessions: string[]; exams: string[] });
    }
  }

  const availableCourses = (courses || []).filter((c) => !group.courses.some((gc) => gc.id === c.id));

  return (
    <div className="ds-admin-page max-w-3xl">
      <Link href="/admin/groups" className="flex items-center gap-1.5 text-body-sm text-text-muted hover:text-text">
        <ArrowRight size={16} className="rtl-flip" /> رجوع للجروبات
      </Link>

      <header className="mt-3 flex flex-wrap items-start justify-between gap-3 border-b border-border pb-6">
        <div className="min-w-0">
          <h1 className="text-h1">{group.name}</h1>
          <p className="mt-1 text-body-sm text-text-muted">
            {group.course_title ? (
              <>
                الكورس: <bdi dir="ltr">{group.course_title}</bdi>
                {group.track && group.stage ? ` · ${TRACK_LABEL[group.track]} ${STAGE_LABEL[group.stage]}` : ""}
              </>
            ) : (
              "من غير كورس"
            )}
            {" · "}المواعيد: {group.schedule_text || "لسه متحددتش"}
          </p>
          {group.description ? <p className="mt-1 text-body-sm text-text-muted">{group.description}</p> : null}
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" size="sm" onClick={() => { updateGroup.reset(); setEditOpen(true); }}><Pencil size={15} /> تعديل</Button>
          <Button variant="ghost" size="sm" className="text-danger-fg" onClick={() => setDeleteOpen(true)}><Trash2 size={15} /> حذف</Button>
        </div>
      </header>

      <Card className="mt-6">
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="flex items-center gap-2"><UsersRound size={17} /> الأعضاء</CardTitle>
              <CardDescription>{group.members_count} طالب</CardDescription>
            </div>
            <div className="flex gap-2">
              <Button variant="secondary" size="sm" onClick={() => setGradeOpen(true)}><GraduationCap size={15} /> إضافة صف كامل</Button>
              <Button size="sm" onClick={() => setAddMemberOpen(true)}><UserPlus size={15} /> إضافة طالب</Button>
            </div>
          </div>
        </CardHeader>
        <div className="flex flex-col gap-2">
          {(members?.items || []).map((m) => (
            <div key={m.id} className="flex items-center justify-between rounded-md border border-border px-3 py-2 text-body-sm">
              <span>{m.full_name} <span className="text-caption ltr">({m.student_code})</span></span>
              <button onClick={() => removeMember.mutate(m.id)} className="text-text-subtle hover:text-danger-fg" aria-label="إزالة">
                <X size={15} />
              </button>
            </div>
          ))}
          {(members?.items.length || 0) === 0 ? <p className="text-body-sm text-text-muted">لا يوجد أعضاء بعد.</p> : null}
        </div>
      </Card>

      <Card className="mt-6">
        <CardHeader>
          <CardTitle>الكورسات المسندة للمجموعة</CardTitle>
          <CardDescription>كل عضو في المجموعة يحصل على وصول لهذه الكورسات تلقائيًا.</CardDescription>
        </CardHeader>
        <div className="flex flex-col gap-2">
          {group.courses.map((c) => (
            <div key={c.id} className="flex items-center justify-between rounded-md border border-border px-3 py-2 text-body-sm">
              <span>{c.title}</span>
              <button onClick={() => removeCourse.mutate(c.id)} className="text-text-subtle hover:text-danger-fg" aria-label="إزالة"><Trash2 size={15} /></button>
            </div>
          ))}
          {availableCourses.length > 0 ? (
            <div className="mt-2 flex items-center gap-2">
              <Select value={courseToAssign} onValueChange={setCourseToAssign}>
                <SelectTrigger><SelectValue placeholder="إسناد كورس..." /></SelectTrigger>
                <SelectContent>
                  {availableCourses.map((c) => <SelectItem key={c.id} value={String(c.id)}>{c.title}</SelectItem>)}
                </SelectContent>
              </Select>
              <Button size="sm" onClick={assignSelectedCourse} disabled={!courseToAssign}><Plus size={15} /></Button>
            </div>
          ) : null}
        </div>
      </Card>

      <GroupFormDialog
        key={editOpen ? "edit-open" : "edit-closed"}
        open={editOpen}
        onOpenChange={setEditOpen}
        title="تعديل الجروب"
        submitLabel="حفظ"
        initial={{ name: group.name, course_id: group.course_id, schedule_text: group.schedule_text }}
        pending={updateGroup.isPending}
        error={updateGroup.error}
        onSubmit={saveGroup}
      />

      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title={`حذف ${group.name}؟`}
        destructive
        loading={deleteGroup.isPending}
        onConfirm={() => void removeGroup()}
        description="هيتمسح الجروب ونقط طلبته فيه. الطلبة نفسهم ونتايجهم بيفضلوا زي ما هم."
      />

      <Dialog open={!!inUseInfo} onOpenChange={(open) => !open && setInUseInfo(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-danger-fg"><AlertTriangle size={19} /> مينفعش يتمسح</DialogTitle>
            <DialogDescription>الجروب مربوط بحصص أو امتحانات. غيّريها أو امسحيها الأول.</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2 text-body-sm">
            {inUseInfo?.live_sessions.map((t) => <span key={`s-${t}`} className="rounded-md bg-surface-2 px-3 py-2">حصة: <bdi dir="ltr">{t}</bdi></span>)}
            {inUseInfo?.exams.map((t) => <span key={`e-${t}`} className="rounded-md bg-surface-2 px-3 py-2">امتحان: <bdi dir="ltr">{t}</bdi></span>)}
          </div>
        </DialogContent>
      </Dialog>

      <AddMemberDialog open={addMemberOpen} onOpenChange={setAddMemberOpen} groupId={groupId} onAdd={(id) => addMembers.mutate([id])} existingIds={new Set((members?.items || []).map((m) => m.id))} />

      <Dialog open={gradeOpen} onOpenChange={(open) => { setGradeOpen(open); if (!open) setGradePreviewCount(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>إضافة كل طلاب صف للمجموعة</DialogTitle>
            <DialogDescription>هيضيف طلاب الصف المختار اللي لسه مش في أي جروب.</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-4">
            <Select value={gradeChoice} onValueChange={(v) => { setGradeChoice(v); setGradePreviewCount(null); }}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {GRADES.map((g) => <SelectItem key={g} value={g}>{g}</SelectItem>)}
              </SelectContent>
            </Select>
            {gradePreviewCount === null ? (
              <Button onClick={previewGrade} loading={addByGrade.isPending}>معاينة العدد</Button>
            ) : (
              <>
                <p className="text-body-sm">سيتم إضافة <strong>{gradePreviewCount}</strong> طالب جديد لهذه المجموعة.</p>
                <Button onClick={confirmGrade} loading={addByGrade.isPending} disabled={gradePreviewCount === 0}>تأكيد الإضافة</Button>
              </>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function AddMemberDialog({ open, onOpenChange, onAdd, existingIds }: { open: boolean; onOpenChange: (open: boolean) => void; groupId: number; onAdd: (id: number) => void; existingIds: Set<number> }) {
  const [q, setQ] = useState("");
  const { data } = useStudents({ q, page: 1, page_size: 10 });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>إضافة طالب للمجموعة</DialogTitle>
          <DialogDescription>ابحث بالاسم أو Student ID.</DialogDescription>
        </DialogHeader>
        <div className="relative">
          <Search size={16} className="pointer-events-none absolute start-3.5 top-1/2 -translate-y-1/2 text-text-subtle" />
          <Input className="ps-9" placeholder="ابحث..." value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
        </div>
        <div className="mt-3 flex max-h-72 flex-col gap-1 overflow-y-auto">
          {(data?.items || []).map((s) => (
            <button
              key={s.id}
              disabled={existingIds.has(s.id)}
              onClick={() => onAdd(s.id)}
              className="flex items-center justify-between rounded-md px-3 py-2 text-start text-body-sm hover:bg-surface-2 disabled:opacity-40"
            >
              <span>{s.full_name} <span className="text-caption ltr">({s.student_code})</span></span>
              {existingIds.has(s.id) ? (
                <Badge tone="neutral">عضو بالفعل</Badge>
              ) : s.groups_count > 0 ? (
                // One group per student (DECISIONS P1-1): adding moves them here with their points.
                <Badge tone="warning">في جروب تاني · هيتنقل</Badge>
              ) : (
                <Plus size={15} />
              )}
            </button>
          ))}
          {q && (data?.items.length || 0) === 0 ? <p className="p-3 text-body-sm text-text-muted">لا نتائج.</p> : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
