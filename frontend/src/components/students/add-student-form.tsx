"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { MessageCircle } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { useBranding } from "@/hooks/use-branding";
import { useGroupsBoard } from "@/hooks/use-groups";
import { useCreateStudent } from "@/hooks/use-students";
import { ApiError } from "@/lib/api";
import type { CourseStage, CourseTrack } from "@/lib/courses";
import type { Grade, GroupCard, StudentDetail } from "@/lib/types";
import { cn } from "@/lib/utils";
import { credentialsMessage, localPhone, portalInviteMessage, waLink } from "@/lib/whatsapp";
import { Switch } from "@/components/ui/switch";

const GRADES: { value: Grade; label: string }[] = [
  { value: "G10", label: "Grade 10" },
  { value: "G11", label: "Grade 11" },
  { value: "G12", label: "Grade 12" },
];
const TRACKS: { value: CourseTrack; label: string }[] = [
  { value: "est", label: "EST" },
  { value: "sat", label: "SAT" },
];
const STAGES: { value: CourseStage; label: string }[] = [
  { value: "basics", label: "البيزكس" },
  { value: "advanced", label: "الأدفانسد" },
];

const EMPTY = { name: "", phone: "", address: "", school: "", guardianName: "", guardianPhone: "", guardianRelation: "" };

/** "2027-01-31" (end of that day in the browser) → still active? Empty means no end date. */
export function subscriptionActive(date: string, now = new Date()): boolean {
  return !date || new Date(`${date}T23:59:59`).getTime() >= now.getTime();
}

function Section({ step, title, tint, children }: { step: number; title: string; tint?: boolean; children: ReactNode }) {
  return (
    <section className={cn("ds-rise rounded-[26px] border border-border p-[22px]", tint ? "bg-primary-soft" : "bg-surface")}>
      <h2 className="mb-3.5 flex items-center gap-2 text-[17px] font-semibold">
        <span className={cn("flex size-[26px] items-center justify-center rounded-lg font-num text-[13px]", tint ? "bg-accent text-on-accent" : "bg-primary text-primary-fg")}>
          {step}
        </span>
        {title}
      </h2>
      {children}
    </section>
  );
}

const inputClass =
  "h-[46px] rounded-[14px] border border-border bg-surface px-3.5 text-[15px] text-text outline-none transition-[border-color,box-shadow] duration-200 focus:border-accent focus:shadow-[0_0_0_4px_color-mix(in_srgb,var(--theme-accent)_15%,transparent)] disabled:opacity-60";

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="flex flex-col gap-1.5 text-[13px] text-text-muted">{label}{children}</label>;
}

function Options<T extends string>({ value, options, onPick, latin }: { value: T | null; options: { value: T; label: string }[]; onPick: (v: T) => void; latin?: boolean }) {
  return (
    <div className="flex gap-1.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          onClick={() => onPick(o.value)}
          className={cn(
            "h-[46px] flex-1 rounded-[14px] border-[1.5px] text-sm transition-[background,border-color,transform] duration-200 hover:-translate-y-0.5",
            latin && "font-num font-bold",
            value === o.value ? "border-primary bg-primary text-primary-fg" : "border-border bg-surface text-text",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Add-student screen (design/Admin-AddStudent.dc.html). `?group=<id>` preselects the group. */
export function AddStudentForm() {
  const params = useSearchParams();
  const presetGroup = Number(params.get("group")) || null;
  const { data: branding } = useBranding();
  const { data: board } = useGroupsBoard();
  const create = useCreateStudent();

  const [form, setForm] = useState(EMPTY);
  const [grade, setGrade] = useState<Grade | null>(null);
  const [track, setTrack] = useState<CourseTrack>("est");
  const [stage, setStage] = useState<CourseStage>("basics");
  const [groupId, setGroupId] = useState<number | null>(null);
  const [endsOn, setEndsOn] = useState("");
  const [saved, setSaved] = useState<{ student: StudentDetail; password: string | null; parentCode: string | null; parentPhone: string | null } | null>(null);
  // "فعّل بوابة ولي الأمر" (SPEC §12); it only applies once there is a guardian number.
  const [portal, setPortal] = useState(true);
  const [done, setDone] = useState(false);

  const allGroups = useMemo(() => (board ? [...board.basics, ...board.advanced, ...board.no_course] : []), [board]);
  const groups = allGroups.filter((g) => g.track === track && g.stage === stage);
  const picked: GroupCard | undefined = allGroups.find((g) => g.id === groupId);

  // ?group= from the groups screen: take that group's track and stage too.
  const [presetApplied, setPresetApplied] = useState(false);
  if (!presetApplied && presetGroup && board) {
    setPresetApplied(true);
    const g = allGroups.find((x) => x.id === presetGroup);
    if (g) {
      if (g.track) setTrack(g.track);
      if (g.stage) setStage(g.stage);
      setGroupId(g.id);
    }
  }

  const set = (key: keyof typeof EMPTY) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const brand = branding?.display_name ?? "";
  const meta = [picked?.name, GRADES.find((g) => g.value === grade)?.label].filter(Boolean).join(" · ");
  const active = subscriptionActive(endsOn);

  async function save(another: boolean) {
    if (form.name.trim().length < 2) {
      toast.error("اكتبي اسم الطالب");
      return;
    }
    try {
      const result = await create.mutateAsync({
        full_name: form.name.trim(),
        phone: form.phone.trim(),
        address: form.address.trim(),
        school: form.school.trim(),
        guardian_name: form.guardianName.trim(),
        guardian_phone: form.guardianPhone.trim(),
        guardian_relation: form.guardianRelation.trim(),
        grade_level: grade,
        subscription_status: "active",
        subscription_expires_at: endsOn ? new Date(`${endsOn}T23:59:59`).toISOString() : null,
        group_ids: groupId ? [groupId] : [],
        parent_portal: portal && form.guardianPhone.trim() !== "",
      });
      setSaved({ student: result.student, password: result.generated_password, parentCode: result.parent_code, parentPhone: result.parent_phone });
      toast.success(`اتحفظ ${result.student.full_name}`);
      if (another) setForm(EMPTY);
      else setDone(true);
    } catch {
      // shown inline below the save button (useCreateStudent is silent)
    }
  }

  function startAnother() {
    setForm(EMPTY);
    setDone(false);
    create.reset();
  }

  const link = typeof window === "undefined" ? "" : `${window.location.origin}/login`;
  const message = saved
    ? credentialsMessage({ name: saved.student.full_name, code: saved.student.student_code ?? "", password: saved.password, link, brand })
    : "";
  const toStudent = saved ? waLink(saved.student.phone, message) : null;
  // With the portal on, the guardian gets the portal invite instead of the student's login.
  const guardianMessage = saved?.parentPhone
    ? portalInviteMessage({ child: saved.student.full_name, phone: saved.parentPhone, code: saved.parentCode, link, brand })
    : message;
  const toGuardian = saved ? waLink(saved.student.guardian_phone, guardianMessage) : null;
  const showSaved = saved && done;

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <div className="text-[13px] text-text-muted">
            <Link href="/admin/students" className="hover:text-text">الطلبة</Link> / جديد
          </div>
          <h1 className="mt-0.5 text-[28px] font-bold">إضافة طالب</h1>
        </div>
        <Link href="/admin/students/import" className="ds-press flex h-11 items-center rounded-[14px] border border-border bg-surface px-4 text-sm text-text">
          استيراد من Excel
        </Link>
      </div>

      <div className="mt-[22px] flex flex-wrap items-start gap-5">
        <fieldset disabled={done} className="flex min-w-0 flex-[1_1_560px] flex-col gap-4">
          <Section step={1} title="بيانات الطالب">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="الاسم بالكامل">
                <input className={inputClass} value={form.name} onChange={set("name")} maxLength={120} autoComplete="off" required />
              </Field>
              <Field label="موبايل الطالب">
                <input className={cn(inputClass, "text-right font-num")} dir="ltr" type="tel" value={form.phone} onChange={set("phone")} maxLength={40} placeholder="010 0000 0000" />
              </Field>
              <Field label="المدرسة">
                <input className={inputClass} value={form.school} onChange={set("school")} maxLength={160} />
              </Field>
              <div className="flex flex-col gap-1.5 text-[13px] text-text-muted">
                السنة الدراسية
                <Options value={grade} options={GRADES} onPick={setGrade} />
              </div>
              <div className="sm:col-span-2">
                <Field label="العنوان (اختياري)">
                  <input className={inputClass} value={form.address} onChange={set("address")} maxLength={200} placeholder="ممكن يتكمل بعدين" />
                </Field>
              </div>
            </div>
          </Section>

          <Section step={2} title="المسار والجروب">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5 text-[13px] text-text-muted">
                الامتحان
                <Options value={track} options={TRACKS} latin onPick={(v) => { setTrack(v); setGroupId(null); }} />
              </div>
              <div className="flex flex-col gap-1.5 text-[13px] text-text-muted">
                المرحلة
                <Options value={stage} options={STAGES} onPick={(v) => { setStage(v); setGroupId(null); }} />
              </div>
            </div>
            <div className="mb-2 mt-3.5 text-[13px] text-text-muted">الجروب</div>
            {groups.length ? (
              <div className="grid grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-2.5">
                {groups.map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    aria-pressed={g.id === groupId}
                    onClick={() => setGroupId(g.id === groupId ? null : g.id)}
                    className={cn(
                      "rounded-2xl border-[1.5px] px-3.5 py-3 text-start transition-[background,border-color,transform] duration-200 hover:-translate-y-0.5",
                      g.id === groupId ? "border-accent bg-primary-soft" : "border-border bg-surface",
                    )}
                  >
                    <div className="text-sm font-semibold">{g.name}</div>
                    <div className="mt-0.5 text-xs text-text-muted">{g.schedule_text || `${g.members_count} طالب`}</div>
                  </button>
                ))}
              </div>
            ) : (
              <p className="rounded-2xl border-[1.5px] border-dashed border-border p-4 text-[13px] text-text-muted">
                لسه مفيش جروب للمسار ده. <Link href="/admin/groups" className="text-accent">اعملي جروب</Link> أو احفظي الطالب من غير جروب.
              </p>
            )}
          </Section>

          <Section step={3} title="ولي الأمر" tint>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="اسم ولي الأمر">
                <input className={inputClass} value={form.guardianName} onChange={set("guardianName")} maxLength={120} />
              </Field>
              <Field label="موبايل (واتساب)">
                <input className={cn(inputClass, "text-right font-num")} dir="ltr" type="tel" value={form.guardianPhone} onChange={set("guardianPhone")} maxLength={40} placeholder="012 0000 0000" />
              </Field>
              <Field label="صلة القرابة">
                <input className={inputClass} value={form.guardianRelation} onChange={set("guardianRelation")} maxLength={40} placeholder="الأب" />
              </Field>
            </div>
            <label className="mt-3 flex cursor-pointer items-center gap-3 rounded-2xl bg-surface p-3.5">
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold">فعّل بوابة ولي الأمر</span>
                <span className="block text-xs text-text-muted">
                  {portal && !form.guardianPhone.trim() ? "اكتبي رقم ولي الأمر عشان البوابة تشتغل" : "يشوف الحضور والدرجات والتقارير الشهرية من موبايله"}
                </span>
              </span>
              <Switch checked={portal} onCheckedChange={setPortal} aria-label="فعّل بوابة ولي الأمر" />
            </label>
          </Section>

          <Section step={4} title="الاشتراك">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="ينتهي في">
                <input className={cn(inputClass, "text-right font-num")} dir="ltr" type="date" value={endsOn} onChange={(e) => setEndsOn(e.target.value)} />
              </Field>
              <div className="flex flex-col gap-1.5 text-[13px] text-text-muted">
                الحالة
                <span className={cn("flex h-[46px] items-center justify-center rounded-[14px] text-sm font-semibold", active ? "bg-success-soft text-success-fg" : "bg-danger-soft text-danger-fg")}>
                  {active ? "نشط" : "منتهي"}
                </span>
              </div>
            </div>
          </Section>
        </fieldset>

        <aside className="flex min-w-[300px] flex-[0_1_360px] flex-col gap-3.5 lg:sticky lg:top-6">
          <div className="relative overflow-hidden rounded-[30px] bg-deep p-6 text-on-dark">
            <div aria-hidden className="pointer-events-none absolute -left-20 -top-[90px] size-60 rounded-full bg-accent opacity-30 blur-[50px]" />
            <div className="relative flex items-center gap-2 text-xs text-on-dark-accent">
              <bdi dir="ltr">{brand}</bdi> · كارنيه الطالب
            </div>
            <div className="relative mt-[18px] flex items-center gap-3.5">
              <span className="flex size-[62px] flex-none items-center justify-center rounded-[20px] bg-[var(--brand-200)] text-[26px] font-bold text-primary">
                {(showSaved ? saved.student.full_name : form.name).trim().charAt(0) || "؟"}
              </span>
              <div className="min-w-0">
                <div className="truncate text-[19px] font-bold">{(showSaved ? saved.student.full_name : form.name) || "اسم الطالب"}</div>
                <div className="text-[13px] text-on-dark-muted">{meta || "اختاري الجروب والسنة"}</div>
              </div>
            </div>
            <div className="relative mt-[18px] grid grid-cols-2 gap-2.5">
              <div className="rounded-[14px] bg-on-dark-tint px-3 py-2.5">
                <div className="text-[11px] text-on-dark-accent">كود الطالب</div>
                <div className="font-num text-xl font-bold tracking-[1px]" dir="ltr">{showSaved ? saved.student.student_code : "—"}</div>
              </div>
              <div className="rounded-[14px] bg-on-dark-tint px-3 py-2.5">
                <div className="text-[11px] text-on-dark-accent">كلمة السر المؤقتة</div>
                <div className="font-num text-xl font-bold tracking-[1px]" dir="ltr">{showSaved ? saved.password ?? "—" : "—"}</div>
              </div>
            </div>
            {showSaved && saved.parentPhone ? (
              <div className="relative mt-2.5 rounded-[14px] bg-on-dark-tint px-3 py-2.5">
                <div className="text-[11px] text-on-dark-accent">بوابة ولي الأمر</div>
                <div className="mt-0.5 flex flex-wrap items-baseline justify-between gap-2 font-num" dir="ltr">
                  <span className="text-sm">{localPhone(saved.parentPhone)}</span>
                  <span className="text-lg font-bold tracking-[1px]">{saved.parentCode ?? "نفس الحساب"}</span>
                </div>
              </div>
            ) : null}
            <div className="relative mt-3.5 rounded-xl bg-on-dark-tint px-3 py-2.5 text-xs leading-[1.7] text-on-dark-muted">
              {showSaved ? "الكود وكلمة السر بيظهروا مرة واحدة بس، ابعتيهم دلوقتي." : "الكود وكلمة السر بيتولّدوا لما تحفظي."} بيدخل الحصص اللايف من المنصة، وحضوره بيتسجّل لوحده
            </div>
          </div>

          {create.error ? (
            <p role="alert" className="rounded-2xl bg-danger-soft px-4 py-3 text-sm text-danger-fg">
              {create.error instanceof ApiError ? create.error.message : "تعذر حفظ الطالب"}
            </p>
          ) : null}

          {done && saved ? (
            <Link href={`/admin/students/${saved.student.id}`} className="ds-press flex h-[52px] items-center justify-center rounded-2xl bg-accent text-base font-semibold text-on-accent">
              افتح ملف الطالب
            </Link>
          ) : (
            <button
              type="button"
              disabled={create.isPending}
              onClick={() => save(false)}
              className="ds-press h-[52px] rounded-2xl bg-accent text-base font-semibold text-on-accent disabled:opacity-60"
            >
              {create.isPending ? "بيتحفظ…" : "احفظ الطالب"}
            </button>
          )}

          <div className="flex flex-col gap-2 rounded-[22px] border border-border bg-surface p-4">
            <div className="text-sm font-semibold">ابعتي البيانات على واتساب</div>
            <div className="text-xs leading-[1.6] text-text-muted">
              {saved
                ? `بيانات ${saved.student.full_name} (${saved.student.student_code}). الزرار بيفتح الشات والرسالة جاهزة فيها الكود وكلمة السر ولينك المنصة`
                : "بعد الحفظ، الزرار بيفتح الشات والرسالة جاهزة فيها الكود وكلمة السر ولينك المنصة"}
            </div>
            <WaButton href={toStudent} label="للطالب" tone="soft" missing={saved ? "مفيش رقم موبايل للطالب" : null} />
            <WaButton href={toGuardian} label={saved?.parentPhone ? "لولي الأمر · لينك البوابة" : "لولي الأمر"} tone="solid" missing={saved ? "مفيش رقم لولي الأمر" : null} />
          </div>

          {done ? (
            <button type="button" onClick={startAnother} className="h-[46px] rounded-2xl border border-border bg-surface text-sm text-text">
              ضيف طالب تاني
            </button>
          ) : (
            <button
              type="button"
              disabled={create.isPending}
              onClick={() => save(true)}
              className="h-[46px] rounded-2xl border border-border bg-surface text-sm text-text disabled:opacity-60"
            >
              احفظ وضيف طالب تاني
            </button>
          )}
        </aside>
      </div>
    </div>
  );
}

function WaButton({ href, label, tone, missing }: { href: string | null; label: string; tone: "soft" | "solid"; missing: string | null }) {
  const look = tone === "soft" ? "bg-success-soft text-success-fg" : "bg-[#128C4B] text-white";
  if (!href) {
    return (
      <span aria-disabled className={cn("flex h-11 items-center justify-center gap-2 rounded-[14px] text-sm font-semibold opacity-50", look)} title={missing ?? undefined}>
        <MessageCircle size={17} aria-hidden /> {label}
        {missing ? <span className="text-xs font-normal">· {missing}</span> : null}
      </span>
    );
  }
  return (
    <a href={href} target="_blank" rel="noreferrer" className={cn("ds-press flex h-11 items-center justify-center gap-2 rounded-[14px] text-sm font-semibold", look)}>
      <MessageCircle size={17} aria-hidden /> {label}
    </a>
  );
}
