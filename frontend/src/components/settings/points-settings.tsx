"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { ErrorState } from "@/components/ui/error-state";
import { Input, Label } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useAcademySettings, useUpdateAcademySettings } from "@/hooks/use-admin-settings";
import { useMe } from "@/hooks/use-auth";
import { ApiError } from "@/lib/api";
import { POINT_FIELDS, pointFieldError, weekExample, type PointSettingKey, type PointValues } from "@/lib/points";

/**
 * «النقط» on الإعدادات (SPEC §16 D10, brief R3.3): what each source pays. Only the primary admin
 * edits; assistants see the values. 0 switches a source off.
 */
export function PointsSettings() {
  const { data, isLoading, error, refetch } = useAcademySettings();
  const { data: me, error: meError, refetch: refetchMe } = useMe();
  const canEdit = Boolean(me?.is_primary_admin);
  const update = useUpdateAcademySettings();
  const [edits, setEdits] = useState<Partial<Record<PointSettingKey, string>>>({});

  if (error) return <ErrorState message={error instanceof ApiError ? error.message : "مقدرناش نحمّل الإعدادات، جرّبي تاني"} onRetry={() => refetch()} />;
  if (meError) return <ErrorState message={meError instanceof ApiError ? meError.message : "مقدرناش نتأكد من حسابك، جرّبي تاني"} onRetry={() => refetchMe()} />;
  if (isLoading || !data) return <Skeleton className="h-96 w-full max-w-2xl" />;

  const text = (key: PointSettingKey) => edits[key] ?? String(data[key]);
  const errors = Object.fromEntries(POINT_FIELDS.map((f) => [f.key, pointFieldError(f, text(f.key))])) as Record<PointSettingKey, string | null>;
  const valid = POINT_FIELDS.every((f) => errors[f.key] === null);
  const values = Object.fromEntries(POINT_FIELDS.map((f) => [f.key, valid ? Number(text(f.key)) : data[f.key]])) as PointValues;
  const changed = POINT_FIELDS.some((f) => edits[f.key] !== undefined && Number(edits[f.key]) !== data[f.key]);

  function save() {
    if (!valid) return;
    update.mutate(values, {
      onSuccess: () => {
        setEdits({});
        toast.success("اتحفظت قيم النقط");
      },
    });
  }

  return (
    <div className="flex flex-col gap-6">
      <Card className="max-w-2xl">
        <CardHeader><CardTitle>النقط</CardTitle></CardHeader>
        <p className="-mt-2 mb-4 text-caption text-text-muted">
          النقط بتتحسب لوحدها من الحضور والدروس والامتحانات، وتقدري تعدّليها بإيدك من صفحة الجروب. 0 يعني المصدر ده مقفول.
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          {POINT_FIELDS.map((field) => {
            const id = `points-${field.key}`;
            const err = errors[field.key];
            return (
              <div key={field.key}>
                <Label htmlFor={id}>{field.label}</Label>
                <Input
                  id={id}
                  type="number"
                  inputMode="numeric"
                  step={1}
                  min={field.min}
                  max={field.max}
                  dir="ltr"
                  className="mt-1.5 text-right font-num"
                  value={text(field.key)}
                  disabled={!canEdit}
                  aria-invalid={err ? true : undefined}
                  aria-describedby={`${id}-hint`}
                  onChange={(e) => setEdits((s) => ({ ...s, [field.key]: e.target.value }))}
                />
                <p id={`${id}-hint`} className={err ? "mt-1 text-caption text-danger-fg" : "mt-1 text-caption text-text-subtle"}>
                  {err ?? field.hint}
                </p>
              </div>
            );
          })}
        </div>
        <p className="mt-4 rounded-2xl bg-surface-2 px-3.5 py-2.5 text-caption text-text-muted">{weekExample(values)}</p>
      </Card>

      {canEdit ? (
        <Button className="self-start" onClick={save} loading={update.isPending} disabled={!valid || !changed}>
          حفظ النقط
        </Button>
      ) : (
        <p className="text-caption text-text-subtle">التعديل للأدمن الرئيسي بس.</p>
      )}
    </div>
  );
}
