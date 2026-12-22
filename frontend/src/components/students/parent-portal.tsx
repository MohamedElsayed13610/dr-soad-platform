"use client";

import { MessageCircle } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { usePortalActions } from "@/hooks/use-parent-admin";
import { ApiError } from "@/lib/api";
import type { StudentOverview } from "@/lib/types";
import { cn } from "@/lib/utils";
import { localPhone, normalizeEgyptPhone, portalInviteMessage, waLink } from "@/lib/whatsapp";

/** Design Admin-Student: "● بوابة ولي الأمر شغالة" in the header; opens the portal panel (SPEC §12). */
export function PortalChip({ data, brand }: { data: StudentOverview; brand: string }) {
  const [open, setOpen] = useState(false);
  const on = data.parent_portal.enabled;
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn("rounded-full px-2.5 py-0.5 text-[13px] underline-offset-4 hover:underline", on ? "text-success-on-dark" : "text-on-dark-muted")}
      >
        {on ? "● بوابة ولي الأمر شغالة" : "○ بوابة ولي الأمر مقفولة"}
      </button>
      <PortalDialog open={open} onOpenChange={setOpen} data={data} brand={brand} />
    </>
  );
}

function PortalDialog({ open, onOpenChange, data, brand }: { open: boolean; onOpenChange: (v: boolean) => void; data: StudentOverview; brand: string }) {
  const { student, parent_portal: portal } = data;
  const actions = usePortalActions(student.id);
  const [form, setForm] = useState({ name: student.guardian_name, phone: student.guardian_phone, relation: student.guardian_relation });
  const [code, setCode] = useState<string | null>(null);
  const [confirmOff, setConfirmOff] = useState(false);
  const error = actions.enable.error ?? actions.reset.error;
  const link = typeof window === "undefined" ? "" : `${window.location.origin}/login`;
  const phone = portal.phone || normalizeEgyptPhone(form.phone) || "";
  const invite = portal.enabled ? waLink(phone, portalInviteMessage({ child: student.full_name, phone, code, link, brand })) : null;

  async function enable() {
    try {
      const r = await actions.enable.mutateAsync(form);
      setCode(r.generated_code);
      toast.success("البوابة اشتغلت");
    } catch {
      // shown below
    }
  }
  async function reset() {
    try {
      setCode((await actions.reset.mutateAsync()).generated_code);
    } catch {
      // shown below
    }
  }
  async function disable() {
    try {
      await actions.disable.mutateAsync();
      setConfirmOff(false);
      setCode(null);
      toast.success("البوابة اتقفلت");
    } catch {
      // global toast
    }
  }

  const input = "h-11 w-full rounded-[14px] border border-border bg-surface px-3 text-sm outline-none focus:border-accent";
  return (
    <Dialog open={open} onOpenChange={(v) => { onOpenChange(v); if (!v) setCode(null); }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>بوابة ولي الأمر</DialogTitle>
          <DialogDescription>ولي الأمر بيشوف الحضور والدرجات وملاحظاتك اللي بتختاريها والتقارير الشهرية، من غير ما يقدر يغيّر حاجة.</DialogDescription>
        </DialogHeader>

        {portal.enabled ? (
          <div className="flex flex-col gap-3 text-sm">
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 rounded-2xl bg-surface-2 p-3.5">
              <dt className="text-text-muted">الاسم</dt><dd>{portal.name}{portal.relation ? ` · ${portal.relation}` : ""}</dd>
              <dt className="text-text-muted">رقم الدخول</dt><dd dir="ltr" className="text-right font-num">{localPhone(portal.phone)}</dd>
              <dt className="text-text-muted">دخل البوابة</dt><dd>{portal.has_logged_in ? "أيوه" : "لسه"}</dd>
              {portal.siblings ? <><dt className="text-text-muted">الحساب</dt><dd>نفس الحساب لـ {portal.siblings + 1} طلبة</dd></> : null}
            </dl>
            {code ? (
              <div className="rounded-2xl bg-deep p-3.5 text-on-dark">
                <div className="text-xs text-on-dark-accent">الكود الجديد · بيظهر مرة واحدة</div>
                <div dir="ltr" className="mt-1 text-right font-num text-2xl font-bold tracking-[1px]">{code}</div>
              </div>
            ) : null}
            {invite ? (
              <a href={invite} target="_blank" rel="noreferrer" className="ds-press flex h-11 items-center justify-center gap-2 rounded-[14px] bg-[#128C4B] text-sm font-semibold text-white">
                <MessageCircle size={17} aria-hidden /> {code ? "ابعتي الكود على واتساب" : "ابعتي لينك البوابة على واتساب"}
              </a>
            ) : null}
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={reset} disabled={actions.reset.isPending} className="h-10 flex-1 rounded-[14px] border border-border text-sm disabled:opacity-60">
                كود جديد
              </button>
              <button type="button" onClick={() => setConfirmOff(true)} className="h-10 flex-1 rounded-[14px] text-sm text-danger-fg hover:bg-danger-soft">
                اقفل البوابة
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-2.5 text-sm">
            <label className="flex flex-col gap-1 text-[13px] text-text-muted">اسم ولي الأمر
              <input className={input} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} maxLength={120} />
            </label>
            <label className="flex flex-col gap-1 text-[13px] text-text-muted">موبايل (واتساب) · بيدخل بيه
              <input className={cn(input, "text-right font-num")} dir="ltr" type="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} maxLength={40} />
            </label>
            <label className="flex flex-col gap-1 text-[13px] text-text-muted">صلة القرابة
              <input className={input} value={form.relation} onChange={(e) => setForm({ ...form, relation: e.target.value })} maxLength={40} />
            </label>
            <button type="button" onClick={enable} disabled={actions.enable.isPending} className="ds-press mt-1 h-11 rounded-[14px] bg-accent font-semibold text-on-accent disabled:opacity-60">
              فعّل البوابة
            </button>
          </div>
        )}
        {error ? <p role="alert" className="text-sm text-danger-fg">{error instanceof ApiError ? error.message : "حصلت مشكلة"}</p> : null}
      </DialogContent>
      <ConfirmDialog
        open={confirmOff}
        onOpenChange={setConfirmOff}
        title="تقفلي بوابة ولي الأمر؟"
        description={portal.siblings ? "الطالب ده بس هيتشال من الحساب، وإخواته هيفضلوا ظاهرين." : "ولي الأمر هيخرج من البوابة ومش هيقدر يدخل تاني لحد ما تفعّليها."}
        confirmLabel="اقفلها"
        destructive
        loading={actions.disable.isPending}
        onConfirm={disable}
      />
    </Dialog>
  );
}
