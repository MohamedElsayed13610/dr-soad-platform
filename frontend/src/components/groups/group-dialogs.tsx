"use client";

import { AlertTriangle } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAddByGrade, useGroupsBoard, useMoveMember, useRemoveMember } from "@/hooks/use-groups";
import { ApiError } from "@/lib/api";
import { STAGE_LABEL } from "@/lib/courses";

type Member = { student_id: number; full_name: string; points: number };

/** «انقلي طالب لجروب تاني»: the points go with the student. Mount it only while open: it loads the
 *  groups list for the targets. */
export function MoveDialog({ groupId, members, onOpenChange }: { groupId: number; members: Member[]; onOpenChange: (open: boolean) => void }) {
  const [studentId, setStudentId] = useState("");
  const [toGroupId, setToGroupId] = useState("");
  const board = useGroupsBoard();
  const move = useMoveMember(groupId);
  const targets = board.data ? [...board.data.basics, ...board.data.advanced, ...board.data.no_course].filter((g) => g.id !== groupId) : [];

  async function submit() {
    const student = members.find((m) => String(m.student_id) === studentId);
    const target = targets.find((g) => String(g.id) === toGroupId);
    if (!student || !target) return;
    try {
      await move.mutateAsync({ studentId: student.student_id, toGroupId: target.id });
      toast.success(`${student.full_name} اتنقل لـ ${target.name} بنقطه`);
      onOpenChange(false);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "النقل ما تمش، جرّبي تاني");
    }
  }

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>انقلي طالب لجروب تاني</DialogTitle>
          <DialogDescription>النقط بتتنقل مع الطالب، ونتايجه بتفضل محفوظة.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label>الطالب</Label>
            <Select value={studentId} onValueChange={setStudentId}>
              <SelectTrigger><SelectValue placeholder="اختاري الطالب" /></SelectTrigger>
              <SelectContent>
                {members.map((m) => (
                  <SelectItem key={m.student_id} value={String(m.student_id)}>
                    {m.full_name} · {m.points.toLocaleString("en-US")} نقطة
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label>الجروب الجديد</Label>
            <Select value={toGroupId} onValueChange={setToGroupId}>
              <SelectTrigger><SelectValue placeholder={board.isLoading ? "بنحمّل الجروبات…" : "اختاري الجروب"} /></SelectTrigger>
              <SelectContent>
                {targets.map((g) => (
                  <SelectItem key={g.id} value={String(g.id)}>
                    {g.name}
                    {g.stage ? ` · ${STAGE_LABEL[g.stage]}` : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {board.data && !targets.length ? <p className="text-[13px] text-text-muted">مفيش جروب تاني لسه. اعمليه من صفحة الجروبات.</p> : null}
          </div>
          <Button onClick={() => void submit()} disabled={!studentId || !toGroupId} loading={move.isPending}>
            انقليه
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** «شيلي طالب من الجروب»: he stays a student, with his results; only his points in this group go. */
export function RemoveDialog({ groupId, members, onOpenChange }: { groupId: number; members: Member[]; onOpenChange: (open: boolean) => void }) {
  const [studentId, setStudentId] = useState("");
  const remove = useRemoveMember(groupId);
  const student = members.find((m) => String(m.student_id) === studentId);

  async function submit() {
    if (!student) return;
    try {
      await remove.mutateAsync(student.student_id);
      toast.success(`${student.full_name} خرج من الجروب`);
      onOpenChange(false);
    } catch {
      // global toast
    }
  }

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>شيلي طالب من الجروب</DialogTitle>
          <DialogDescription>الطالب بيفضل على المنصة بنتايجه، بس نقطه في الجروب ده بتتمسح.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <Select value={studentId} onValueChange={setStudentId}>
            <SelectTrigger aria-label="الطالب"><SelectValue placeholder="اختاري الطالب" /></SelectTrigger>
            <SelectContent>
              {members.map((m) => (
                <SelectItem key={m.student_id} value={String(m.student_id)}>{m.full_name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button variant="danger" onClick={() => void submit()} disabled={!student} loading={remove.isPending}>
            شيليه
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

const GRADES = ["G10", "G11", "G12"] as const;

/** «ضيفي صف كامل»: every student of a grade who has no group yet; the count first. */
export function GradeDialog({ groupId, onOpenChange }: { groupId: number; onOpenChange: (open: boolean) => void }) {
  const [grade, setGrade] = useState<string>("G10");
  const [count, setCount] = useState<number | null>(null);
  const addByGrade = useAddByGrade(groupId);

  async function preview() {
    try {
      setCount((await addByGrade.mutateAsync({ gradeLevel: grade, dryRun: true })).would_add ?? 0);
    } catch {
      // global toast
    }
  }
  async function confirm() {
    try {
      const result = await addByGrade.mutateAsync({ gradeLevel: grade, dryRun: false });
      toast.success(`اتضاف ${result.added ?? 0} طالب`);
      onOpenChange(false);
    } catch {
      // global toast
    }
  }

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>ضيفي صف كامل للجروب</DialogTitle>
          <DialogDescription>بيضيف طلبة الصف ده اللي لسه مش في أي جروب.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <Select value={grade} onValueChange={(v) => { setGrade(v); setCount(null); }}>
            <SelectTrigger aria-label="الصف"><SelectValue /></SelectTrigger>
            <SelectContent>
              {GRADES.map((g) => <SelectItem key={g} value={g}>{g}</SelectItem>)}
            </SelectContent>
          </Select>
          {count === null ? (
            <Button onClick={() => void preview()} loading={addByGrade.isPending}>شوفي العدد</Button>
          ) : (
            <>
              <p className="text-sm">هيتضاف <strong className="font-num">{count}</strong> طالب للجروب ده.</p>
              <Button onClick={() => void confirm()} loading={addByGrade.isPending} disabled={count === 0}>ضيفيهم</Button>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Shown when a delete is refused because sessions or exams still use the group. */
export function InUseDialog({ info, onOpenChange }: { info: { live_sessions: string[]; exams: string[] }; onOpenChange: (open: boolean) => void }) {
  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-danger-fg"><AlertTriangle size={19} aria-hidden /> مينفعش يتمسح</DialogTitle>
          <DialogDescription>الجروب مربوط بحصص أو امتحانات. غيّريها أو امسحيها الأول.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-2 text-sm">
          {info.live_sessions.map((t) => <span key={`s-${t}`} className="rounded-[12px] bg-surface-2 px-3 py-2">حصة: <bdi dir="ltr">{t}</bdi></span>)}
          {info.exams.map((t) => <span key={`e-${t}`} className="rounded-[12px] bg-surface-2 px-3 py-2">امتحان: <bdi dir="ltr">{t}</bdi></span>)}
        </div>
      </DialogContent>
    </Dialog>
  );
}
