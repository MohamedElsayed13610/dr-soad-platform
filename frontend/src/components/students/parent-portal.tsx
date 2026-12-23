"use client";

import { MessageCircle } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { usePortalSwitch } from "@/hooks/use-parent-admin";
import type { StudentOverview } from "@/lib/types";
import { cn } from "@/lib/utils";
import { portalInviteMessage, waLink } from "@/lib/whatsapp";

const SEEN = new Intl.DateTimeFormat("ar-EG-u-nu-latn", { timeZone: "Africa/Cairo", day: "numeric", month: "long" });

/** The student file's header: "● بوابة ولي الأمر شغالة" / "مقفولة"; opens the switch (Phase R4). */
export function PortalChip({ data, brand, className }: { data: StudentOverview; brand: string; className?: string }) {
  const [open, setOpen] = useState(false);
  const on = data.parent_portal.open;
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn("rounded-full px-2.5 py-0.5 text-[13px] underline-offset-4 hover:underline", on ? "text-success-on-dark" : "text-on-dark-muted", className)}
      >
        {on ? "● بوابة ولي الأمر شغالة" : "○ بوابة ولي الأمر مقفولة"}
      </button>
      <PortalDialog open={open} onOpenChange={setOpen} data={data} brand={brand} />
    </>
  );
}

/** «بوابة ولي الأمر»: one switch. The parent logs in with the child's code + the guardian phone
 * saved on this file; nothing to generate or send except, by hand, the link on WhatsApp. */
function PortalDialog({ open, onOpenChange, data, brand }: { open: boolean; onOpenChange: (v: boolean) => void; data: StudentOverview; brand: string }) {
  const { student, parent_portal: portal } = data;
  const toggle = usePortalSwitch(student.id);
  const link = typeof window === "undefined" ? "" : `${window.location.origin}/parent/login`;
  const invite = portal.open && student.student_code
    ? waLink(student.guardian_phone, portalInviteMessage({ child: student.full_name, code: student.student_code, link, brand }))
    : null;

  function change(enabled: boolean) {
    toggle.mutate(enabled, { onSuccess: () => toast.success(enabled ? "البوابة اشتغلت" : "البوابة اتقفلت") });
  }

  const status = !portal.enabled
    ? "مقفولة: ولي الأمر مش هيقدر يدخل بكود الطالب ده."
    : !portal.phone_ok
      ? "مستنية رقم موبايل ولي الأمر في ملف الطالب، وبعدها تشتغل لوحدها."
      : portal.has_logged_in
        ? `شغالة · ولي الأمر دخل${portal.last_login_at ? ` آخر مرة ${SEEN.format(new Date(portal.last_login_at))}` : ""}.`
        : "شغالة · ولي الأمر لسه ما دخلش.";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>بوابة ولي الأمر</DialogTitle>
          <DialogDescription>
            ولي الأمر بيدخل بكود الطالب ورقم موبايله المتسجل هنا، من غير باسورد. بيشوف الحضور والدرجات وملاحظاتك اللي بتختاريها والتقارير الشهرية، من غير ما يقدر يغيّر حاجة.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3 text-sm">
          <label className="flex cursor-pointer items-center gap-3 rounded-2xl bg-surface-2 p-3.5">
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">بوابة ولي الأمر</span>
              <span className={cn("block text-xs", portal.open ? "text-success-fg" : "text-text-muted")}>{status}</span>
            </span>
            <Switch checked={portal.enabled} onCheckedChange={change} disabled={toggle.isPending} aria-label="بوابة ولي الأمر" />
          </label>
          {invite ? (
            <a href={invite} target="_blank" rel="noreferrer" className="ds-press flex h-11 items-center justify-center gap-2 rounded-[14px] bg-[#128C4B] text-sm font-semibold text-white">
              <MessageCircle size={17} aria-hidden /> ابعتي لينك البوابة على واتساب
            </a>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
