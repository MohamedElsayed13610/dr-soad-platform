"use client";

import Link from "next/link";
import { CheckCircle2, Download, FileSpreadsheet, UploadCloud, XCircle } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useImportCommit, useImportPreview } from "@/hooks/use-students";
import { api, ApiError, saveBlob } from "@/lib/api";
import type { ImportCommitResult, ImportPreview } from "@/lib/types";

/** «من Excel», the third way to add students (PHASE-R R6): the template, a preview with each row's
 *  errors, then the save and the passwords file. */
export function ExcelImport() {
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [result, setResult] = useState<ImportCommitResult | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const previewMutation = useImportPreview();
  const commitMutation = useImportCommit();

  // downloadTemplate/downloadCredentials call api.getBlob/postBlob directly (not through
  // useMutation), so they get no automatic error handling at all — each needs its own try/catch.
  async function downloadTemplate() {
    try {
      const { blob, filename } = await api.getBlob("/admin/students/import/template.xlsx");
      saveBlob(blob, filename || "students-template.xlsx");
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "مقدرناش ننزّل القالب، جرّبي تاني");
    }
  }

  async function onFileSelected(file: File) {
    setResult(null);
    try {
      const data = await previewMutation.mutateAsync(file);
      setPreview(data);
    } catch {
      // rendered inline via previewMutation.error below (hooks/use-students.ts marks it silent)
    }
  }

  async function commit() {
    if (!preview) return;
    const validRows = preview.rows.filter((r) => r.errors.length === 0).map((r) => r.data);
    try {
      const data = await commitMutation.mutateAsync(validRows);
      setResult(data);
      setPreview(null);
    } catch {
      // toast already shown globally (app/providers.tsx MutationCache)
    }
  }

  async function downloadCredentials() {
    if (!result) return;
    const rows = result.created.filter((r) => r.generated_password).map((r) => ({ student_code: r.student_code, full_name: r.full_name, password: r.generated_password as string }));
    if (!rows.length) return;
    try {
      const { blob, filename } = await api.postBlob("/admin/students/credentials.xlsx", { rows });
      saveBlob(blob, filename || "student-credentials.xlsx");
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "مقدرناش ننزّل الباسوردات، جرّبي تاني");
    }
  }

  return (
    <div className="max-w-3xl">
      <p className="text-sm text-text-muted">نزّلي القالب، املّيه، وارفعيه هنا: هتشوفي غلط كل سطر قبل ما يتحفظ. لحد 2000 سطر أو 2 ميجا.</p>

      {!preview && !result ? (
        <section className="mt-4 flex flex-col items-center gap-4 rounded-[26px] border-2 border-dashed border-border px-6 py-12 text-center">
          <UploadCloud size={32} aria-hidden className="text-primary-soft-fg" />
          <div className="flex flex-col gap-1">
            <Button variant="secondary" onClick={downloadTemplate}>
              <Download size={16} aria-hidden /> نزّلي القالب
            </Button>
            <span className="text-xs text-text-muted">أعمدته بالعربي والإنجليزي</span>
          </div>
          <Button loading={previewMutation.isPending} onClick={() => fileInput.current?.click()}>
            <FileSpreadsheet size={16} aria-hidden /> اختاري ملف Excel أو CSV
          </Button>
          <input ref={fileInput} type="file" accept=".xlsx,.csv" className="hidden" onChange={(e) => e.target.files?.[0] && onFileSelected(e.target.files[0])} />
          {previewMutation.error ? <p role="alert" className="text-sm text-danger-fg">{(previewMutation.error as Error).message}</p> : null}
        </section>
      ) : null}

      {preview ? (
        <section className="mt-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-[16px] bg-surface-2 px-4 py-3 text-sm">
            <span>
              <Badge tone="success">{preview.valid_count} جاهز</Badge>{" "}
              {preview.error_count > 0 ? <Badge tone="danger">{preview.error_count} فيه غلط</Badge> : null}
            </span>
            <div className="flex gap-2">
              <Button variant="secondary" size="sm" onClick={() => setPreview(null)}>إلغاء</Button>
              <Button size="sm" onClick={commit} loading={commitMutation.isPending} disabled={preview.valid_count === 0}>
                احفظي {preview.valid_count} طالب
              </Button>
            </div>
          </div>

          <div className="mt-4 overflow-x-auto rounded-[16px] border border-border">
            <table className="w-full text-sm">
              <thead className="bg-surface-2 text-xs text-text-muted">
                <tr>
                  <th className="p-2 text-start">#</th>
                  <th className="p-2 text-start">الكود</th>
                  <th className="p-2 text-start">الاسم</th>
                  <th className="p-2 text-start">الحالة</th>
                </tr>
              </thead>
              <tbody>
                {preview.rows.map((row) => (
                  <tr key={row.row_no} className={`border-t border-border ${row.errors.length ? "bg-danger-soft/40" : ""}`}>
                    <td className="p-2 text-text-muted">{row.row_no}</td>
                    <td className="p-2 ltr text-text-muted">{row.data.student_code || "(هيتعمل لوحده)"}</td>
                    <td className="p-2">{row.data.full_name}</td>
                    <td className="p-2">
                      {row.errors.length ? (
                        <span className="flex items-center gap-1 text-danger-fg"><XCircle size={14} aria-hidden /> {row.errors.join("، ")}</span>
                      ) : (
                        <span className="flex items-center gap-1 text-success-fg"><CheckCircle2 size={14} aria-hidden /> جاهز</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {result ? (
        <section className="mt-4 flex flex-col gap-4">
          <div className="rounded-[16px] bg-success-soft px-4 py-3 text-sm text-success-fg">
            اتضاف {result.created.length} طالب{result.failed.length ? `، و${result.failed.length} ماتضافوش` : ""}.
          </div>
          {result.created.some((r) => r.generated_password) ? (
            <Button variant="secondary" onClick={downloadCredentials}>
              <Download size={16} aria-hidden /> نزّلي الأكواد والباسوردات (Excel)
            </Button>
          ) : null}
          <Button asChild><Link href="/admin/students">روحي للطلبة</Link></Button>
        </section>
      ) : null}
    </div>
  );
}
