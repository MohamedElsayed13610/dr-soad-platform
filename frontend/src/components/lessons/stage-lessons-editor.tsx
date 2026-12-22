"use client";

import { ChevronDown, ChevronUp, FileText, Link as LinkIcon, Pencil, Plus, Trash2 } from "lucide-react";
import { FormEvent, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ErrorState } from "@/components/ui/error-state";
import { Input, Label } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  useAddLesson,
  useAddMaterial,
  useAddSection,
  useCourse,
  useDeleteLesson,
  useDeleteMaterial,
  useDeleteSection,
  useReorderLessons,
  useReorderSections,
  useUpdateLesson,
  useUpdateSection,
  useUploadFile,
} from "@/hooks/use-courses";
import { initialVideoChoice, LessonVideoField } from "@/components/lessons/lesson-video-field";
import { ApiError } from "@/lib/api";
import { videoBadge, videoPayload, type VideoChoice } from "@/lib/lesson-video";
import type { AdminLesson, AdminSection } from "@/lib/types";

function swap(ids: number[], id: number, direction: -1 | 1): number[] | null {
  const idx = ids.indexOf(id);
  const other = idx + direction;
  if (idx < 0 || other < 0 || other >= ids.length) return null;
  const next = [...ids];
  [next[idx], next[other]] = [next[other] as number, next[idx] as number];
  return next;
}

/** الدروس (SPEC §16 D1, brief R1): one stage's units and lessons. The stage's course stays behind
 * the scenes; the admin only sees lessons. */
export function StageLessonsEditor({ courseId, stageLabel }: { courseId: number; stageLabel: string }) {
  const { data: course, isLoading, error, refetch } = useCourse(courseId);
  const addSection = useAddSection(courseId);
  const updateSection = useUpdateSection(courseId);
  const deleteSection = useDeleteSection(courseId);
  const reorderSections = useReorderSections(courseId);
  const [newSectionOpen, setNewSectionOpen] = useState(false);

  if (isLoading) return <Skeleton className="mt-4 h-72 w-full rounded-[24px]" />;
  if (error || !course) return <ErrorState message={error instanceof ApiError ? error.message : "مقدرناش نحمّل الدروس، جرّبي تاني"} onRetry={() => refetch()} />;

  async function handleAddSection(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const title = String(new FormData(e.currentTarget).get("title") || "").trim();
    if (!title) return;
    try {
      await addSection.mutateAsync(title);
      setNewSectionOpen(false);
    } catch {
      // toast already shown globally
    }
  }

  async function moveSection(section: AdminSection, direction: -1 | 1) {
    const ids = swap(course!.sections.map((s) => s.id), section.id, direction);
    if (ids) await reorderSections.mutateAsync(ids).catch(() => undefined);
  }

  return (
    <section className="mt-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-body-sm text-text-muted">
          {course.lesson_count} درس في {stageLabel} · الطلبة بيشوفوهم حسب مرحلة الجروب
        </p>
        <Button size="sm" onClick={() => setNewSectionOpen(true)}><Plus size={15} /> ضيفي وحدة</Button>
      </div>

      {course.sections.length === 0 ? (
        <p className="rounded-[20px] border border-dashed border-border py-10 text-center text-body-sm text-text-muted">
          مفيش وحدات لسه. ضيفي أول وحدة وبعدين ضيفي الدروس جواها.
        </p>
      ) : (
        <div className="flex flex-col gap-3">
          {course.sections.map((section, index) => (
            <SectionCard
              key={section.id}
              courseId={courseId}
              section={section}
              isFirst={index === 0}
              isLast={index === course.sections.length - 1}
              onMove={(dir) => moveSection(section, dir)}
              onRename={(title) => updateSection.mutateAsync({ id: section.id, title })}
              onDelete={() => deleteSection.mutateAsync(section.id)}
            />
          ))}
        </div>
      )}

      <Dialog open={newSectionOpen} onOpenChange={setNewSectionOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>وحدة جديدة</DialogTitle>
            <DialogDescription>الوحدات بتنظّم الدروس جوه المرحلة.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleAddSection} className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="section-title">اسم الوحدة</Label>
              <Input id="section-title" name="title" required minLength={2} placeholder="Algebra" dir="ltr" autoFocus />
            </div>
            <Button loading={addSection.isPending}>ضيفي</Button>
          </form>
        </DialogContent>
      </Dialog>
    </section>
  );
}

function SectionCard({
  courseId, section, isFirst, isLast, onMove, onRename, onDelete,
}: {
  courseId: number;
  section: AdminSection;
  isFirst: boolean;
  isLast: boolean;
  onMove: (dir: -1 | 1) => void;
  onRename: (title: string) => Promise<unknown>;
  onDelete: () => Promise<unknown>;
}) {
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [newLessonOpen, setNewLessonOpen] = useState(false);
  const addLesson = useAddLesson(courseId);
  const reorderLessons = useReorderLessons(courseId);

  async function saveRename(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const title = String(new FormData(e.currentTarget).get("title") || "").trim();
    if (title) await onRename(title).catch(() => undefined);
    setEditing(false);
  }

  async function handleAddLesson(e: FormEvent<HTMLFormElement>, video: VideoChoice) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    try {
      await addLesson.mutateAsync({
        sectionId: section.id,
        title: String(form.get("title") || "").trim(),
        duration_minutes: Number(form.get("duration_minutes") || 20),
        ...videoPayload(video),
      });
      setNewLessonOpen(false);
    } catch {
      // toast already shown globally
    }
  }

  async function moveLesson(lesson: AdminLesson, direction: -1 | 1) {
    const ids = swap(section.lessons.map((l) => l.id), lesson.id, direction);
    if (ids) await reorderLessons.mutateAsync({ sectionId: section.id, ids }).catch(() => undefined);
  }

  return (
    <Card className="rounded-[22px]">
      <div className="flex items-center justify-between gap-2">
        {editing ? (
          <form onSubmit={saveRename} className="flex flex-1 items-center gap-2">
            <Input name="title" defaultValue={section.title} autoFocus className="h-11" dir="ltr" />
            <Button size="sm" type="submit">حفظ</Button>
            <Button size="sm" variant="ghost" type="button" onClick={() => setEditing(false)}>إلغاء</Button>
          </form>
        ) : (
          <button type="button" className="min-h-11 text-start text-h3 hover:text-primary" onClick={() => setEditing(true)} dir="ltr">{section.title}</button>
        )}
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="icon" disabled={isFirst} onClick={() => onMove(-1)} aria-label="طلّعي الوحدة لفوق"><ChevronUp size={16} /></Button>
          <Button variant="ghost" size="icon" disabled={isLast} onClick={() => onMove(1)} aria-label="نزّلي الوحدة لتحت"><ChevronDown size={16} /></Button>
          <Button variant="ghost" size="icon" onClick={() => setConfirmDelete(true)} aria-label="امسحي الوحدة"><Trash2 size={16} className="text-danger-fg" /></Button>
        </div>
      </div>

      <div className="mt-3 flex flex-col gap-2">
        {section.lessons.map((lesson, index) => (
          <LessonRow
            key={lesson.id}
            courseId={courseId}
            lesson={lesson}
            isFirst={index === 0}
            isLast={index === section.lessons.length - 1}
            onMove={(dir) => moveLesson(lesson, dir)}
          />
        ))}
        <Button variant="secondary" size="sm" className="self-start" onClick={() => setNewLessonOpen(true)}>
          <Plus size={15} /> ضيفي درس
        </Button>
      </div>

      <Dialog open={newLessonOpen} onOpenChange={setNewLessonOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>درس جديد في <bdi dir="ltr">{section.title}</bdi></DialogTitle>
          </DialogHeader>
          <LessonFields onSubmit={handleAddLesson} loading={addLesson.isPending} submitLabel="ضيفي الدرس" />
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={`تمسحي وحدة ${section.title}؟`}
        destructive
        onConfirm={async () => { await onDelete().catch(() => undefined); setConfirmDelete(false); }}
        description={`هيتمسح معاها ${section.lessons.length} درس.`}
      />
    </Card>
  );
}

function LessonFields({ lesson, onSubmit, loading, submitLabel }: { lesson?: AdminLesson; onSubmit: (e: FormEvent<HTMLFormElement>, video: VideoChoice) => void; loading: boolean; submitLabel: string }) {
  const [video, setVideo] = useState<VideoChoice>(() => initialVideoChoice(lesson));
  return (
    <form onSubmit={(e) => onSubmit(e, video)} className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="lesson-title">اسم الدرس</Label>
        <Input id="lesson-title" name="title" required minLength={2} defaultValue={lesson?.title} dir="ltr" autoFocus />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="duration">المدة (دقيقة)</Label>
        <Input id="duration" name="duration_minutes" type="number" min={1} max={600} defaultValue={lesson?.duration_minutes ?? 20} />
        {video.mode === "zoom" ? <p className="text-caption text-text-subtle">مدة تسجيل Zoom بتتحط هنا لوحدها لما تحفظي.</p> : null}
      </div>
      <LessonVideoField lesson={lesson} value={video} onChange={setVideo} />
      <Button loading={loading}>{submitLabel}</Button>
    </form>
  );
}

function LessonRow({ courseId, lesson, isFirst, isLast, onMove }: { courseId: number; lesson: AdminLesson; isFirst: boolean; isLast: boolean; onMove: (dir: -1 | 1) => void }) {
  const [expanded, setExpanded] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [materialOpen, setMaterialOpen] = useState(false);
  const [materialMode, setMaterialMode] = useState<"link" | "upload">("link");
  const deleteLesson = useDeleteLesson(courseId);
  const updateLesson = useUpdateLesson(courseId);
  const addMaterial = useAddMaterial(courseId);
  const deleteMaterial = useDeleteMaterial(courseId);
  const uploadFile = useUploadFile();
  const badge = videoBadge(lesson.video);

  async function handleEdit(e: FormEvent<HTMLFormElement>, video: VideoChoice) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    try {
      await updateLesson.mutateAsync({
        id: lesson.id,
        title: String(form.get("title") || "").trim(),
        duration_minutes: Number(form.get("duration_minutes") || 20),
        ...videoPayload(video),
      });
      setEditOpen(false);
    } catch {
      // toast already shown globally
    }
  }

  async function handleAddMaterial(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const title = String(form.get("title") || "").trim();
    try {
      if (materialMode === "link") {
        await addMaterial.mutateAsync({ lessonId: lesson.id, title, material_type: "link", url: String(form.get("url") || "").trim() });
      } else {
        const file = form.get("file") as File;
        if (!file || file.size === 0) return;
        const uploaded = await uploadFile.mutateAsync({ file, purpose: "material_pdf" });
        await addMaterial.mutateAsync({ lessonId: lesson.id, title, material_type: "file", file_id: uploaded.id });
      }
      setMaterialOpen(false);
    } catch {
      // toast already shown globally
    }
  }

  return (
    <div className="rounded-[16px] border border-border">
      <div className="flex items-center justify-between gap-2 px-3 py-1.5">
        <button type="button" className="flex min-h-11 flex-1 items-center gap-2 text-start text-body-sm" onClick={() => setExpanded((v) => !v)} aria-expanded={expanded}>
          <ChevronDown size={15} className={`transition-transform ${expanded ? "" : "-rotate-90"}`} />
          <bdi dir="ltr">{lesson.title}</bdi>
          <Badge tone={badge.tone} className="px-2 py-0.5 text-caption">{badge.label}</Badge>
          <span className="text-caption text-text-subtle">{lesson.materials.length} ملف</span>
        </button>
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="icon" onClick={() => setEditOpen(true)} aria-label="عدّلي الدرس"><Pencil size={14} /></Button>
          <Button variant="ghost" size="icon" disabled={isFirst} onClick={() => onMove(-1)} aria-label="طلّعي الدرس لفوق"><ChevronUp size={14} /></Button>
          <Button variant="ghost" size="icon" disabled={isLast} onClick={() => onMove(1)} aria-label="نزّلي الدرس لتحت"><ChevronDown size={14} /></Button>
          <Button variant="ghost" size="icon" onClick={() => setConfirmDelete(true)} aria-label="امسحي الدرس"><Trash2 size={14} className="text-danger-fg" /></Button>
        </div>
      </div>

      {expanded ? (
        <div className="flex flex-col gap-1.5 border-t border-border px-3 py-3">
          {lesson.materials.map((m) => (
            <div key={m.id} className="flex items-center justify-between rounded-md bg-surface-2 px-3 py-1.5 text-body-sm">
              <span className="flex items-center gap-1.5">
                {m.material_type === "file" ? <FileText size={14} /> : <LinkIcon size={14} />} {m.title}
              </span>
              <button type="button" onClick={() => deleteMaterial.mutate(m.id)} className="flex size-11 items-center justify-center text-text-subtle hover:text-danger-fg" aria-label="امسحي الملف"><Trash2 size={13} /></button>
            </div>
          ))}
          <Button variant="ghost" size="sm" className="self-start" onClick={() => setMaterialOpen(true)}><Plus size={14} /> ضيفي ملف</Button>
        </div>
      ) : null}

      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>تعديل الدرس</DialogTitle>
          </DialogHeader>
          <LessonFields lesson={lesson} onSubmit={handleEdit} loading={updateLesson.isPending} submitLabel="احفظي" />
        </DialogContent>
      </Dialog>

      <Dialog open={materialOpen} onOpenChange={setMaterialOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>ملف لـ <bdi dir="ltr">{lesson.title}</bdi></DialogTitle>
          </DialogHeader>
          <div className="mb-3 flex gap-2">
            <Button size="sm" variant={materialMode === "link" ? "primary" : "secondary"} type="button" onClick={() => setMaterialMode("link")}>لينك</Button>
            <Button size="sm" variant={materialMode === "upload" ? "primary" : "secondary"} type="button" onClick={() => setMaterialMode("upload")}>ارفعي PDF</Button>
          </div>
          <form onSubmit={handleAddMaterial} className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="material-title">اسم الملف</Label>
              <Input id="material-title" name="title" required minLength={2} />
            </div>
            {materialMode === "link" ? (
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="material-url">اللينك</Label>
                <Input id="material-url" name="url" dir="ltr" required placeholder="https://..." />
              </div>
            ) : (
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="material-file">ملف PDF (لحد 20 ميجا)</Label>
                <input id="material-file" name="file" type="file" accept="application/pdf" required className="text-body-sm" />
              </div>
            )}
            <Button loading={addMaterial.isPending || uploadFile.isPending}>ضيفي</Button>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={`تمسحي درس ${lesson.title}؟`}
        destructive
        onConfirm={async () => { await deleteLesson.mutateAsync(lesson.id).catch(() => undefined); setConfirmDelete(false); }}
        description="هيتمسح الدرس وكل ملفاته."
      />
    </div>
  );
}
