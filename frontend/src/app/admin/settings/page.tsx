"use client";

import Link from "next/link";
import { useState } from "react";
import { KeyRound, Plus, ScrollText, Settings2, ShieldCheck, Star, Trash2, UserCog } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Input, Label } from "@/components/ui/input";
import { Pagination } from "@/components/ui/pagination";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PointsSettings } from "@/components/settings/points-settings";
import { ReferenceSheetCard } from "@/components/settings/reference-sheet-card";
import { ZoomCard } from "@/components/settings/zoom-card";
import {
  useAcademySettings, useAdminAccounts, useAuditLog, useCreateAdminAccount,
  useDeleteAdminAccount, useResetAdminPassword, useUpdateAcademySettings, useUpdateAdminAccount,
} from "@/hooks/use-admin-settings";
import { useMe } from "@/hooks/use-auth";
import { ApiError } from "@/lib/api";
import { formatCairo } from "@/lib/cairo-time";
import type { AcademySettingsOut, AdminAccountOut } from "@/lib/types";

export default function AdminSettingsPage() {
  // Admin accounts and the activity log are the primary admin's only (SECURITY.md B10).
  const { data: me } = useMe();
  const isPrimary = me?.is_primary_admin === true;
  return (
    <div className="ds-admin-page">
      <header className="border-b border-border pb-6">
        <h1 className="text-h1">الإعدادات</h1>
        <p className="mt-1 text-body-sm text-text-muted">إعدادات المنصة، حسابات الإدارة، وسجل النشاط.</p>
      </header>

      <Tabs defaultValue="branding" className="mt-6">
        <TabsList className="flex-wrap">
          <TabsTrigger value="branding"><Settings2 size={15} className="me-1.5 inline" /> بيانات المنصة</TabsTrigger>
          <TabsTrigger value="rules"><ShieldCheck size={15} className="me-1.5 inline" /> الحدود</TabsTrigger>
          <TabsTrigger value="points"><Star size={15} className="me-1.5 inline" /> النقط</TabsTrigger>
          {isPrimary ? <TabsTrigger value="admins"><UserCog size={15} className="me-1.5 inline" /> حسابات الإدارة</TabsTrigger> : null}
          {isPrimary ? <TabsTrigger value="audit"><ScrollText size={15} className="me-1.5 inline" /> سجل النشاط</TabsTrigger> : null}
        </TabsList>

        <TabsContent value="branding" className="mt-6"><BrandingSection /></TabsContent>
        <TabsContent value="rules" className="mt-6"><RulesSection /></TabsContent>
        <TabsContent value="points" className="mt-6"><PointsSettings /></TabsContent>
        {isPrimary ? <TabsContent value="admins" className="mt-6"><AdminsSection /></TabsContent> : null}
        {isPrimary ? <TabsContent value="audit" className="mt-6"><AuditSection /></TabsContent> : null}
      </Tabs>
      {/* Backup status/controls are deliberately not surfaced here (Scope E): backup is
          technical-operator functionality only, never shown to the academy admin. */}
    </div>
  );
}

// ------------------------------------------------------------------------------------ branding ----

function BrandingSection() {
  const { data, isLoading, error, refetch } = useAcademySettings();
  const { data: me } = useMe();
  const canEdit = Boolean(me?.is_primary_admin);
  const update = useUpdateAcademySettings();
  // Only tracks explicit edits, not a copy of `data` — avoids the set-state-in-effect antipattern
  // (same derived-value approach as the student dashboard's course selector).
  const [edits, setEdits] = useState<{ display_name?: string; whatsapp_url?: string }>({});
  const form = data ? { display_name: edits.display_name ?? data.display_name, whatsapp_url: edits.whatsapp_url ?? data.whatsapp_url } : null;

  if (error) return <ErrorState message={error instanceof ApiError ? error.message : "تعذر تحميل الإعدادات"} onRetry={() => refetch()} />;
  if (isLoading || !data || !form) return <Skeleton className="h-64 w-full" />;

  async function save() {
    if (!form) return;
    try {
      await update.mutateAsync(form);
      setEdits({});
      toast.success("تم حفظ الإعدادات");
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "تعذر الحفظ");
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <Card className="max-w-xl">
        <CardHeader><CardTitle>بيانات المنصة</CardTitle></CardHeader>
        <div className="flex flex-col gap-4">
          <div>
            <Label htmlFor="display_name">اسم المنصة</Label>
            <Input id="display_name" dir="ltr" className="mt-1.5" disabled={!canEdit} value={form.display_name} onChange={(e) => setEdits((s) => ({ ...s, display_name: e.target.value }))} />
          </div>
          <div>
            <Label htmlFor="whatsapp_url">رابط واتساب</Label>
            <Input id="whatsapp_url" dir="ltr" className="mt-1.5" disabled={!canEdit} placeholder="https://wa.me/2010..." value={form.whatsapp_url} onChange={(e) => setEdits((s) => ({ ...s, whatsapp_url: e.target.value }))} />
          </div>
          {data.updated_at ? <p className="text-caption text-text-subtle">آخر تحديث: {formatCairo(data.updated_at)}{data.updated_by_name ? ` — ${data.updated_by_name}` : ""}</p> : null}
          {canEdit ? (
            <Button className="self-start" onClick={save} loading={update.isPending}>حفظ</Button>
          ) : (
            <p className="text-caption text-text-subtle">التعديل للأدمن الرئيسي بس.</p>
          )}
        </div>
      </Card>
      <ZoomCard />
      <Card className="max-w-xl">
        <CardHeader><CardTitle>المظهر</CardTitle></CardHeader>
        <p className="text-body-sm text-text-muted">الثيم والألوان واللوجو بقوا في صفحة المظهر.</p>
        <Button asChild variant="secondary" className="mt-4 self-start">
          <Link href="/admin/settings/appearance">افتحي صفحة المظهر</Link>
        </Button>
      </Card>
    </div>
  );
}

// --------------------------------------------------------------------------------------- rules ----

type RulesEdits = Partial<
  Pick<
    AcademySettingsOut,
    | "late_threshold_minutes" | "violation_limit" | "join_open_minutes_before" | "exam_submit_grace_seconds"
    | "est_mock_minutes" | "scaled_base" | "scaled_per_correct"
  >
>;

function RulesSection() {
  const { data, isLoading, error, refetch } = useAcademySettings();
  const { data: me } = useMe();
  const canEdit = Boolean(me?.is_primary_admin);
  const update = useUpdateAcademySettings();
  const [edits, setEdits] = useState<RulesEdits>({});
  const form: AcademySettingsOut | null = data ? { ...data, ...edits } : null;

  if (error) return <ErrorState message={error instanceof ApiError ? error.message : "تعذر تحميل الإعدادات"} onRetry={() => refetch()} />;
  if (isLoading || !form) return <Skeleton className="h-96 w-full" />;

  async function save() {
    if (!form) return;
    try {
      await update.mutateAsync({
        late_threshold_minutes: form.late_threshold_minutes,
        violation_limit: form.violation_limit, join_open_minutes_before: form.join_open_minutes_before,
        exam_submit_grace_seconds: form.exam_submit_grace_seconds,
        est_mock_minutes: form.est_mock_minutes, scaled_base: form.scaled_base, scaled_per_correct: form.scaled_per_correct,
      });
      setEdits({});
      toast.success("تم حفظ الإعدادات");
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "تعذر الحفظ");
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <Card className="max-w-2xl">
        <CardHeader><CardTitle>حدود الحضور والامتحانات</CardTitle></CardHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <Label htmlFor="late_threshold">حد التأخير (دقائق)</Label>
            <Input id="late_threshold" type="number" className="mt-1.5" value={form.late_threshold_minutes} onChange={(e) => setEdits((s) => ({ ...s, late_threshold_minutes: Number(e.target.value) }))} />
          </div>
          <div>
            <Label htmlFor="violation_limit">حد مخالفات الامتحان</Label>
            <Input id="violation_limit" type="number" className="mt-1.5" value={form.violation_limit} onChange={(e) => setEdits((s) => ({ ...s, violation_limit: Number(e.target.value) }))} />
          </div>
          <div>
            <Label htmlFor="join_open">فتح الانضمام قبل الحصة (دقائق)</Label>
            <Input id="join_open" type="number" className="mt-1.5" value={form.join_open_minutes_before} onChange={(e) => setEdits((s) => ({ ...s, join_open_minutes_before: Number(e.target.value) }))} />
          </div>
          <div>
            <Label htmlFor="grace">مهلة تسليم الامتحان (ثواني)</Label>
            <Input id="grace" type="number" className="mt-1.5" value={form.exam_submit_grace_seconds} onChange={(e) => setEdits((s) => ({ ...s, exam_submit_grace_seconds: Number(e.target.value) }))} />
          </div>
        </div>
      </Card>

      <Card className="max-w-2xl">
        <CardHeader><CardTitle>الموك والسكور</CardTitle></CardHeader>
        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <Label htmlFor="est_mock_minutes">مدة موك EST (دقائق)</Label>
            <Input id="est_mock_minutes" type="number" min={10} max={300} className="mt-1.5" value={form.est_mock_minutes} onChange={(e) => setEdits((s) => ({ ...s, est_mock_minutes: Number(e.target.value) }))} />
          </div>
          <div>
            <Label htmlFor="scaled_per_correct">نقط كل إجابة صح</Label>
            <Input id="scaled_per_correct" type="number" min={1} max={100} className="mt-1.5" value={form.scaled_per_correct} onChange={(e) => setEdits((s) => ({ ...s, scaled_per_correct: Number(e.target.value) }))} />
          </div>
          <div>
            <Label htmlFor="scaled_base">السكور الأساسي</Label>
            <Input id="scaled_base" type="number" min={0} max={790} className="mt-1.5" value={form.scaled_base} onChange={(e) => setEdits((s) => ({ ...s, scaled_base: Number(e.target.value) }))} />
          </div>
        </div>
        <p className="mt-3 text-caption text-text-muted">
          السكور = عدد الصح × <span className="font-num">{form.scaled_per_correct}</span> + <span className="font-num">{form.scaled_base}</span>، وأقصاه <span className="font-num">800</span>.
          {" "}يعني 50 صح = <span className="font-num">{Math.min(800, 50 * form.scaled_per_correct + form.scaled_base)}</span>.
        </p>
      </Card>

      <ReferenceSheetCard url={data?.reference_sheet_url ?? null} canEdit={canEdit} />

      {canEdit ? (
        <Button className="self-start" onClick={save} loading={update.isPending}>حفظ التغييرات</Button>
      ) : (
        <p className="text-caption text-text-subtle">التعديل للأدمن الرئيسي بس.</p>
      )}
    </div>
  );
}

// -------------------------------------------------------------------------------------- admins ----

const EMPTY_CREATE_FORM = { full_name: "", email: "", title: "", password: "" };

function AdminsSection() {
  const { data, isLoading, error, refetch } = useAdminAccounts();
  const { data: me } = useMe();
  const createAdmin = useCreateAdminAccount();
  const updateAdmin = useUpdateAdminAccount();
  const deleteAdmin = useDeleteAdminAccount();
  const resetPassword = useResetAdminPassword();

  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_CREATE_FORM);
  const [deleteTarget, setDeleteTarget] = useState<AdminAccountOut | null>(null);
  const [resetTarget, setResetTarget] = useState<AdminAccountOut | null>(null);
  const [resetPasswordValue, setResetPasswordValue] = useState("");

  const canManageAdmins = me?.is_primary_admin === true;

  async function submitCreate() {
    try {
      await createAdmin.mutateAsync({ full_name: form.full_name, email: form.email, title: form.title || undefined, password: form.password });
      toast.success("تم إنشاء الحساب");
      setCreateOpen(false);
      setForm(EMPTY_CREATE_FORM);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "تعذر إنشاء الحساب");
    }
  }

  async function toggleActive(admin: AdminAccountOut) {
    try {
      await updateAdmin.mutateAsync({ id: admin.id, payload: { is_active: !admin.is_active } });
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "تعذر تحديث الحساب");
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    try {
      await deleteAdmin.mutateAsync(deleteTarget.id);
      toast.success("تم حذف الحساب");
      setDeleteTarget(null);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "تعذر حذف الحساب");
    }
  }

  async function submitReset() {
    if (!resetTarget) return;
    try {
      await resetPassword.mutateAsync({ id: resetTarget.id, payload: { new_password: resetPasswordValue } });
      toast.success(`تم تغيير كلمة مرور ${resetTarget.full_name}`);
      setResetTarget(null);
      setResetPasswordValue("");
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "تعذر تغيير كلمة المرور");
    }
  }

  if (error) return <ErrorState message={error instanceof ApiError ? error.message : "تعذر تحميل الحسابات"} onRetry={() => refetch()} />;
  if (isLoading) return <Skeleton className="h-64 w-full" />;

  return (
    <div>
      {canManageAdmins ? (
        <div className="mb-4 flex justify-end">
          <Button onClick={() => setCreateOpen(true)}><Plus size={16} /> حساب إداري جديد</Button>
        </div>
      ) : (
        <p className="mb-4 text-body-sm text-text-muted">إدارة الحسابات الإدارية (إنشاء، حذف، إيقاف، إعادة تعيين كلمة المرور) متاحة للأدمن الرئيسي فقط.</p>
      )}

      {(data?.length || 0) === 0 ? (
        <EmptyState icon={UserCog} title="لا يوجد حسابات إدارية" description="أضف أول حساب إداري." />
      ) : (
        <div className="overflow-hidden rounded-lg border border-border">
          {data!.map((admin) => (
            <div key={admin.id} className="flex items-center justify-between gap-3 border-b border-border px-4 py-3 text-body-sm last:border-b-0">
              <div>
                <div className="flex items-center gap-2 font-medium">
                  {admin.full_name}
                  {admin.id === me?.id ? <span className="font-normal text-text-subtle">(أنت)</span> : null}
                  {admin.is_primary ? <Badge tone="primary">الأدمن الرئيسي</Badge> : null}
                </div>
                <div className="text-caption text-text-subtle">{admin.email}{admin.title ? ` · ${admin.title}` : ""}</div>
              </div>
              <div className="flex items-center gap-3">
                {admin.last_login_at ? <span className="text-caption text-text-subtle">آخر دخول {formatCairo(admin.last_login_at)}</span> : null}
                {canManageAdmins ? (
                  <>
                    <Button variant="ghost" size="icon" title="إعادة تعيين كلمة المرور" onClick={() => setResetTarget(admin)}><KeyRound size={16} /></Button>
                    <Switch checked={admin.is_active} onCheckedChange={() => toggleActive(admin)} disabled={admin.id === me?.id || admin.is_primary} />
                    <Button variant="ghost" size="icon" onClick={() => setDeleteTarget(admin)} disabled={admin.id === me?.id || admin.is_primary}><Trash2 size={16} /></Button>
                  </>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      )}

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>حساب إداري جديد</DialogTitle></DialogHeader>
          <div className="flex flex-col gap-3">
            <div>
              <Label htmlFor="new-admin-name">الاسم الكامل</Label>
              <Input id="new-admin-name" className="mt-1.5" value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} />
            </div>
            <div>
              <Label htmlFor="new-admin-email">البريد الإلكتروني</Label>
              <Input id="new-admin-email" type="email" className="mt-1.5" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </div>
            <div>
              <Label htmlFor="new-admin-title">المسمى الوظيفي (اختياري)</Label>
              <Input id="new-admin-title" className="mt-1.5" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
            </div>
            <div>
              <Label htmlFor="new-admin-password">كلمة المرور</Label>
              <Input id="new-admin-password" type="password" dir="ltr" minLength={8} className="mt-1.5" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
              <p className="mt-1 text-caption text-text-subtle">أدخل كلمة مرور للحساب الجديد مباشرة — لا يتم توليدها تلقائيًا.</p>
            </div>
            <Button className="self-start" onClick={submitCreate} loading={createAdmin.isPending} disabled={!form.full_name || !form.email || form.password.length < 8}>إنشاء</Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={resetTarget !== null} onOpenChange={(open) => { if (!open) { setResetTarget(null); setResetPasswordValue(""); } }}>
        <DialogContent>
          <DialogHeader><DialogTitle>إعادة تعيين كلمة مرور {resetTarget?.full_name}</DialogTitle></DialogHeader>
          <div className="flex flex-col gap-3">
            <div>
              <Label htmlFor="reset-password">كلمة المرور الجديدة</Label>
              <Input id="reset-password" type="password" dir="ltr" minLength={8} className="mt-1.5" value={resetPasswordValue} onChange={(e) => setResetPasswordValue(e.target.value)} />
            </div>
            <Button className="self-start" onClick={submitReset} loading={resetPassword.isPending} disabled={resetPasswordValue.length < 8}>حفظ كلمة المرور</Button>
          </div>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={deleteTarget !== null} onOpenChange={(open) => !open && setDeleteTarget(null)}
        title={`حذف حساب ${deleteTarget?.full_name || ""}؟`} destructive confirmLabel="حذف" loading={deleteAdmin.isPending}
        onConfirm={confirmDelete}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------------------- audit ----

function AuditSection() {
  const [page, setPage] = useState(1);
  const { data, isLoading, error, refetch } = useAuditLog(page);

  if (error) return <ErrorState message={error instanceof ApiError ? error.message : "تعذر تحميل سجل النشاط"} onRetry={() => refetch()} />;
  if (isLoading && !data) return <Skeleton className="h-64 w-full" />;
  if (!data || data.items.length === 0) return <EmptyState icon={ScrollText} title="لا يوجد نشاط مسجل بعد" description="أي إجراء إداري (إضافة، تعديل، حذف) هيظهر هنا." />;

  return (
    <div>
      <div className="overflow-hidden rounded-lg border border-border">
        {data.items.map((row) => (
          <div key={row.id} className="flex items-center justify-between gap-3 border-b border-border px-4 py-3 text-body-sm last:border-b-0">
            <div>
              <span className="font-medium">{row.actor_label || "النظام"}</span>
              <span className="text-text-muted"> — {row.action}</span>
              <Badge tone="neutral" className="ms-2">{row.entity_type}#{row.entity_id}</Badge>
            </div>
            <span className="text-caption text-text-subtle">{formatCairo(row.created_at)}</span>
          </div>
        ))}
      </div>
      <div className="mt-3"><Pagination page={data.page} pageSize={data.page_size} total={data.total} onPageChange={setPage} /></div>
    </div>
  );
}

