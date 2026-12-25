"use client";

import Image from "next/image";
import { useState } from "react";
import { Check } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ErrorState } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { useAcademySettings, useUpdateAppearance } from "@/hooks/use-admin-settings";
import { useMe } from "@/hooks/use-auth";
import { useUploadFile } from "@/hooks/use-courses";
import { ApiError } from "@/lib/api";
import { CUSTOM_THEME_NAME, isHexColor, resolveTheme, THEME_PRESETS, type ThemePreset } from "@/lib/themes";
import { STATUS_COLORS } from "@/lib/thresholds";
import type { AppearanceUpdate } from "@/lib/types";

// Design: docs/dr-soad/design/Admin-Appearance.dc.html. Only the primary admin saves (SPEC §2);
// assistants see the page read-only.

type Draft = {
  theme_key?: string;
  custom_primary?: string;
  custom_accent?: string;
  /** undefined = untouched, null = remove the logo, string = a newly uploaded logo file id */
  logo_file_id?: string | null;
  logo_preview?: string | null;
};

const DARK_PREVIEW = { page: "#17121A", card: "#221B26", line: "#3A2E40", text: "#F4EDF5", soft: "#2E2533" };

export default function AppearancePage() {
  const { data, isLoading, error, refetch } = useAcademySettings();
  const { data: me, error: meError, refetch: refetchMe } = useMe();
  const canEdit = Boolean(me?.is_primary_admin);
  const save = useUpdateAppearance();
  const upload = useUploadFile();
  // Only explicit edits are held in state; the shown values are derived from the saved settings.
  const [draft, setDraft] = useState<Draft>({});
  const [previewDark, setPreviewDark] = useState(false);

  if (error) return <ErrorState message={error instanceof ApiError ? error.message : "مقدرناش نحمّل الإعدادات، جرّبي تاني"} onRetry={() => refetch()} />;
  if (meError) return <ErrorState message={meError instanceof ApiError ? meError.message : "مقدرناش نتأكد من حسابك، جرّبي تاني"} onRetry={() => refetchMe()} />;
  if (isLoading || !data) return <Skeleton className="h-[640px] w-full" />;

  const themeKey = draft.theme_key ?? data.theme_key;
  const customPrimary = draft.custom_primary ?? data.custom_primary ?? "#3A1240";
  const customAccent = draft.custom_accent ?? data.custom_accent ?? "#E0577A";
  const current = resolveTheme({ theme_key: themeKey, custom_primary: customPrimary, custom_accent: customAccent });
  const customTheme = resolveTheme({ theme_key: "custom", custom_primary: customPrimary, custom_accent: customAccent });
  const cards: ThemePreset[] = [...THEME_PRESETS, customTheme];
  const logoSrc = draft.logo_file_id === null ? null : draft.logo_preview ?? data.logo_url;
  const dirty = Object.keys(draft).length > 0;

  async function onSave() {
    const payload: AppearanceUpdate = { theme_key: themeKey };
    if (themeKey === "custom") {
      payload.custom_primary = customPrimary;
      payload.custom_accent = customAccent;
    }
    if (draft.logo_file_id !== undefined) payload.logo_file_id = draft.logo_file_id;
    try {
      await save.mutateAsync(payload);
      setDraft({});
      toast.success("اتحفظ المظهر واتطبّق على المنصة");
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "مقدرناش نحفظ، جرّبي تاني");
    }
  }

  async function onLogoPicked(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const uploaded = await upload.mutateAsync({ file, purpose: "logo" });
      setDraft((d) => ({ ...d, logo_file_id: uploaded.id, logo_preview: URL.createObjectURL(file) }));
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "مقدرناش نرفع اللوجو، جرّبي تاني");
    }
  }

  const pv = previewDark
    ? { page: DARK_PREVIEW.page, card: DARK_PREVIEW.card, line: DARK_PREVIEW.line, text: DARK_PREVIEW.text, soft: DARK_PREVIEW.soft }
    : { page: current.page, card: "#FFFFFF", line: "#F1E4EA", text: "#2A0C30", soft: current.soft };

  return (
    <div className="ds-admin-page">
      <div className="flex flex-wrap items-center gap-3.5">
        <div className="min-w-0 flex-1">
          <div className="text-body-sm text-text-muted">الإعدادات</div>
          <h1 className="m-0 mt-0.5 font-display text-[40px] font-normal leading-tight">المظهر</h1>
        </div>
        {canEdit ? (
          <Button size="lg" onClick={onSave} loading={save.isPending} disabled={!dirty || upload.isPending}>
            احفظ وطبّق على المنصة
          </Button>
        ) : (
          <p className="text-caption text-text-subtle">التعديل للأدمن الرئيسي بس.</p>
        )}
      </div>

      <div className="mt-6 flex flex-wrap items-start gap-6">
        <section className="min-w-0 flex-[1_1_520px]">
          <h2 className="mb-3 text-[17px] font-semibold">اختاري ثيم</h2>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(170px,1fr))] gap-3">
            {cards.map((t) => {
              const on = t.key === themeKey;
              return (
                <button
                  key={t.key}
                  type="button"
                  disabled={!canEdit}
                  aria-pressed={on}
                  onClick={() => setDraft((d) => ({ ...d, theme_key: t.key }))}
                  className="ds-tap group overflow-hidden rounded-[20px] bg-surface text-start transition-[transform,translate,scale,rotate,box-shadow] duration-300 [transition-timing-function:var(--ease)] enabled:hover:-translate-y-1.5 enabled:hover:-rotate-[0.6deg] enabled:hover:shadow-[var(--shadow-3)] disabled:cursor-default"
                  style={{ border: on ? "2.5px solid var(--theme-accent)" : "1px solid var(--border)" }}
                >
                  <div className="relative h-[84px] overflow-hidden" style={{ background: t.bg }}>
                    <div className="absolute -top-10 size-[110px] rounded-full opacity-45" style={{ background: t.accent, left: -30 }} />
                    <span className="absolute bottom-2.5 right-3 rounded-full px-2.5 py-1 text-xs" style={{ background: t.accent, color: t.onAccent }}>
                      ابدأ
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 px-3 py-2.5">
                    <span className="flex-1 text-[13px] font-medium text-text">{t.key === "custom" ? CUSTOM_THEME_NAME : t.name}</span>
                    {on ? (
                      <span className="flex size-[22px] items-center justify-center rounded-full bg-[var(--theme-accent)] text-[var(--theme-on-accent)]">
                        <Check size={12} strokeWidth={3} />
                      </span>
                    ) : null}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="mt-6 grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-3.5 rounded-[22px] border border-border bg-surface p-[18px]">
            <div>
              <div className="text-sm font-semibold">لون مخصص</div>
              <div className="mt-0.5 text-xs text-text-muted">لو عايزة ألوان مش في الثيمات</div>
              <div className="mt-2.5 flex gap-2.5">
                <ColorInput
                  label="الأساسي"
                  value={customPrimary}
                  disabled={!canEdit}
                  onChange={(v) => setDraft((d) => ({ ...d, custom_primary: v, theme_key: "custom" }))}
                />
                <ColorInput
                  label="المميز"
                  value={customAccent}
                  disabled={!canEdit}
                  onChange={(v) => setDraft((d) => ({ ...d, custom_accent: v, theme_key: "custom" }))}
                />
              </div>
            </div>
            <div>
              <div className="text-sm font-semibold">الطالب يقدر يختار</div>
              <div className="mt-0.5 text-xs text-text-muted">فاتح أو غامق بس، والثيم من عندك</div>
              <button
                type="button"
                onClick={() => setPreviewDark((v) => !v)}
                aria-label="المعاينة غامقة"
                aria-pressed={previewDark}
                className="mt-2 flex min-h-11 items-center gap-2.5 text-[13px] text-text-muted"
              >
                <span className="relative block h-[30px] w-[52px] rounded-full transition-colors" style={{ background: previewDark ? "var(--theme-bg)" : "#E8D9DF" }}>
                  <span
                    className="absolute top-[3px] size-6 rounded-full bg-white transition-[right] duration-200"
                    style={{ right: previewDark ? 25 : 3 }}
                  />
                </span>
                {previewDark ? "المعاينة: غامق" : "المعاينة: فاتح"}
              </button>
            </div>
            <div>
              <div className="text-sm font-semibold">اللوجو وصورة الدكتورة</div>
              <div className="mt-2.5 flex gap-2.5">
                <label
                  className={`flex size-16 items-center justify-center overflow-hidden rounded-2xl border border-dashed border-[var(--brand-200)] bg-[var(--brand-50)] text-xs text-[var(--brand-400)] ${canEdit ? "cursor-pointer" : ""}`}
                >
                  {logoSrc ? (
                    // The saved logo is a redirect to a short-lived signed URL; a fresh upload is a blob: URL.
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={logoSrc} alt="اللوجو" className="size-full object-contain" />
                  ) : upload.isPending ? (
                    "…"
                  ) : (
                    "اللوجو"
                  )}
                  <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" disabled={!canEdit} onChange={onLogoPicked} />
                </label>
                <div className="size-16 overflow-hidden rounded-2xl" style={{ background: "var(--theme-accent)" }}>
                  <Image src="/dr-soad.png" alt="د. سعاد حسن" width={80} height={104} className="-ms-2 mt-1 w-20 max-w-none" />
                </div>
              </div>
              {canEdit && logoSrc ? (
                <button type="button" className="mt-1.5 text-xs text-text-muted underline" onClick={() => setDraft((d) => ({ ...d, logo_file_id: null, logo_preview: null }))}>
                  شيل اللوجو
                </button>
              ) : null}
            </div>
          </div>
        </section>

        <aside className="min-w-[300px] flex-[0_1_420px]">
          <h2 className="mb-3 text-[17px] font-semibold">معاينة مباشرة</h2>
          <div className="rounded-[28px] border p-[18px] transition-colors duration-500" style={{ background: pv.page, borderColor: pv.line }}>
            <div className="flex items-center gap-2" dir="rtl">
              <span className="size-[30px] rounded-[9px]" style={{ background: current.bg }} />
              <strong className="text-[13px]" style={{ color: pv.text }} dir="ltr">
                {data.display_name}
              </strong>
              <span className="ms-auto size-[30px] rounded-full" style={{ background: pv.soft }} />
            </div>
            <div className="relative mt-3.5 overflow-hidden rounded-[22px] p-[18px]" style={{ background: current.bg, color: current.onBg }}>
              <div className="absolute -left-10 -top-[60px] size-[150px] rounded-full opacity-35" style={{ background: current.accent }} />
              <div className="relative text-xs opacity-85">صباح الخير يا يوسف</div>
              <div className="relative mt-1 text-lg font-bold">فاضلك 3 دروس وتخلص البيزكس</div>
              <div className="relative mt-3 h-2 rounded-lg bg-white/20">
                <div className="h-2 w-[82%] rounded-lg" style={{ background: current.accent }} />
              </div>
            </div>
            <div className="mt-2.5 grid grid-cols-2 gap-2.5">
              <div className="rounded-[18px] p-3.5" style={{ background: current.accent, color: current.onAccent }}>
                <div className="text-xs opacity-85">الخطوة الجاية</div>
                <div className="mt-1 text-sm font-semibold" dir="ltr">Quiz · Linear</div>
                <span className="mt-2.5 inline-block rounded-full px-3 py-1 text-xs" style={{ background: current.bg, color: current.onBg }}>
                  ابدأ
                </span>
              </div>
              <div className="rounded-[18px] border p-3.5" style={{ background: pv.card, borderColor: pv.line, color: pv.text }}>
                <div className="text-xs opacity-75">متوسطك</div>
                <div className="ds-num mt-0.5 text-[26px] font-bold">78%</div>
                <div className="mt-2 h-1.5 rounded-md" style={{ background: pv.soft }}>
                  <div className="h-1.5 w-[78%] rounded-md" style={{ background: current.accent }} />
                </div>
              </div>
            </div>
            <div className="mt-2.5 flex gap-1.5 text-xs" dir="ltr">
              <span className="rounded-full px-2.5 py-1" style={{ background: STATUS_COLORS.mastered.soft, color: STATUS_COLORS.mastered.text }}>Mastered</span>
              <span className="rounded-full px-2.5 py-1" style={{ background: STATUS_COLORS.needs_work.soft, color: STATUS_COLORS.needs_work.text }}>Needs work</span>
              <span className="rounded-full px-2.5 py-1" style={{ background: STATUS_COLORS.needs_improvement.soft, color: STATUS_COLORS.needs_improvement.text }}>
                Needs improvement
              </span>
            </div>
          </div>
          <div className="mt-2.5 text-xs leading-relaxed text-text-muted">ألوان التحليلات (أخضر/أصفر/أحمر) ثابتة في كل الثيمات عشان معناها ميتغيرش.</div>
        </aside>
      </div>
    </div>
  );
}

function ColorInput({ label, value, disabled, onChange }: { label: string; value: string; disabled: boolean; onChange: (value: string) => void }) {
  return (
    <label className="flex items-center gap-2 text-[13px] text-text-muted">
      <input
        type="color"
        value={isHexColor(value) ? value : "#000000"}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value.toUpperCase())}
        className="size-10 cursor-pointer rounded-[10px] border-0 bg-transparent disabled:cursor-default"
      />
      {label}
    </label>
  );
}
