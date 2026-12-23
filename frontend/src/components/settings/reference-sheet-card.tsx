"use client";

import { useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { useUpdateAcademySettings } from "@/hooks/use-admin-settings";
import { uploadQuestionImage } from "@/hooks/use-bank";
import { ApiError } from "@/lib/api";

/** SPEC §6.3: the formula sheet students open with "القوانين" during an exam. */
export function ReferenceSheetCard({ url, canEdit }: { url: string | null; canEdit: boolean }) {
  const update = useUpdateAcademySettings();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  async function upload(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    try {
      const id = await uploadQuestionImage(file);
      await update.mutateAsync({ reference_sheet_file_id: id });
      toast.success("اتحفظت ورقة القوانين");
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "مقدرناش نرفع الصورة، جرّبي تاني");
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  async function remove() {
    try {
      await update.mutateAsync({ reference_sheet_file_id: null });
      toast.success("اتشالت ورقة القوانين");
    } catch {
      // global toast
    }
  }

  return (
    <Card className="max-w-2xl">
      <CardHeader>
        <CardTitle>ورقة القوانين</CardTitle>
      </CardHeader>
      <p className="text-body-sm text-text-muted">صورة بتظهر للطالب لما يدوس «القوانين» جوه الامتحان.</p>
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL
        <img src={url} alt="ورقة القوانين" className="mt-3 max-h-72 rounded-lg border border-border object-contain" />
      ) : (
        <p className="mt-3 rounded-lg border border-dashed border-border p-4 text-body-sm text-text-muted">لسه مفيش ورقة قوانين.</p>
      )}
      {canEdit ? (
        <div className="mt-3 flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => input.current?.click()} loading={busy}>
            {url ? "غيّر الصورة" : "ارفع صورة"}
          </Button>
          {url ? (
            <Button variant="ghost" onClick={remove} disabled={busy}>
              شيل الصورة
            </Button>
          ) : null}
          <input ref={input} type="file" accept="image/*" hidden onChange={(e) => void upload(e.target.files?.[0])} />
        </div>
      ) : null}
    </Card>
  );
}
