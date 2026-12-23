"use client";

import Link from "next/link";
import { ArrowLeft, KeyRound } from "lucide-react";
import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { Brand } from "@/components/brand";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { useMe } from "@/hooks/use-auth";
import { api, ApiError } from "@/lib/api";
import type { LoginResponse } from "@/lib/types";

// Self-service page, reachable from Profile (student) or the account menu (admin). Optional for
// both. Parents have no password since Phase R4 (child's code + phone).
export default function ChangePasswordPage() {
  const router = useRouter();
  const { data: me } = useMe();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [mismatchError, setMismatchError] = useState("");

  const home = (role: string | undefined) => (role === "admin" ? "/admin" : "/profile");
  const backHref = home(me?.role);
  // Admin copy is feminine (Dr. Soad); students get the masculine form like their other pages.
  const she = me?.role === "admin";

  const mutation = useMutation<LoginResponse, ApiError>({
    mutationFn: () => api.post<LoginResponse>("/auth/change-password", { current_password: currentPassword, new_password: newPassword }),
    onSuccess: (data) => {
      toast.success("الباسورد اتغيّر");
      router.push(home(data.user.role));
    },
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    setMismatchError("");
    if (newPassword !== confirmPassword) {
      setMismatchError("الباسورد الجديد مش زي التأكيد");
      return;
    }
    mutation.mutate();
  }

  const errorMessage = mismatchError || (mutation.error instanceof ApiError ? mutation.error.message : null);

  return (
    <main className="ds-wash flex min-h-dvh items-center justify-center px-4">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex items-center justify-between">
          <Brand compact />
          <Link href={backHref} className="flex min-h-11 items-center gap-1.5 rounded-[12px] px-2 text-body-sm text-text-muted hover:text-text">
            <ArrowLeft size={16} className="rtl-flip" /> {she ? "ارجعي" : "ارجع"}
          </Link>
        </div>
        <div className="rounded-[26px] border border-border bg-surface p-6 shadow-[var(--sh)]">
          <span className="flex size-11 items-center justify-center rounded-full bg-primary-soft text-primary-soft-fg">
            <KeyRound size={20} />
          </span>
          <h1 className="m-0 mt-4 font-display text-[32px] font-normal leading-tight">{she ? "غيّري الباسورد" : "غيّر الباسورد"}</h1>
          <p className="mt-1 text-body-sm text-text-muted">
            {she ? "مش لازم، غيّريه في أي وقت." : "مش لازم، غيّره في أي وقت."} 8 حروف على الأقل.
          </p>

          <form onSubmit={submit} className="mt-6 flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="current">الباسورد الحالي</Label>
              <Input id="current" dir="ltr" type="password" required value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="new">الباسورد الجديد</Label>
              <Input id="new" dir="ltr" type="password" required minLength={8} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="confirm">{she ? "اكتبي الباسورد الجديد تاني" : "اكتب الباسورد الجديد تاني"}</Label>
              <Input id="confirm" dir="ltr" type="password" required minLength={8} value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} />
            </div>
            {errorMessage ? (
              <p role="alert" className="rounded-md bg-danger-soft px-3.5 py-2.5 text-body-sm text-danger-fg">
                {errorMessage}
              </p>
            ) : null}
            <Button size="lg" loading={mutation.isPending} className="mt-2">
              {she ? "احفظي الباسورد الجديد" : "احفظ الباسورد الجديد"}
            </Button>
          </form>
        </div>
      </div>
    </main>
  );
}
