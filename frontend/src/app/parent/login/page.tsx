"use client";

import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";
import { Brand } from "@/components/brand";
import { useBranding } from "@/hooks/use-branding";
import { useParentLogin } from "@/hooks/use-parent";
import { LOGIN_HELP_MESSAGE, whatsappWithText } from "@/lib/parent";

const FIELD =
  "min-h-14 w-full rounded-2xl border-2 border-border bg-surface px-4 text-right font-num text-lg font-bold text-text outline-none focus:border-text";

/** Design v2 Parent · login (SPEC §16 D11, Phase R4): the child's code + the parent's phone, no
 * password. Every wrong try gets the same answer; the 5th locks for 15 minutes (backend). */
export default function ParentLoginPage() {
  const login = useParentLogin();
  const { data: branding } = useBranding();
  const [code, setCode] = useState("");
  const [phone, setPhone] = useState("");
  const [fails, setFails] = useState(0);
  const [lockedUntil, setLockedUntil] = useState(0);
  const locked = lockedUntil > 0;

  // The lock lifts by itself when the backend's window ends (Retry-After).
  useEffect(() => {
    if (!lockedUntil) return;
    const timer = window.setTimeout(() => setLockedUntil(0), Math.max(0, lockedUntil - Date.now()));
    return () => window.clearTimeout(timer);
  }, [lockedUntil]);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (locked || login.isPending) return;
    login.mutate(
      { student_code: code.trim(), phone: phone.trim() },
      {
        onError: (err) => {
          setFails((n) => n + 1);
          if (err.status === 429) {
            const seconds = Number(err.details.retry_after) || 15 * 60;
            setLockedUntil(Date.now() + seconds * 1000);
          }
        },
      },
    );
  }

  // The backend's words for every failure (one generic message, or the lock); a network problem
  // is the only text written here.
  const error = login.error ? (login.error.status ? login.error.message : "مفيش اتصال. جرّب تاني.") : "";
  const help = whatsappWithText(branding?.whatsapp_url, LOGIN_HELP_MESSAGE);

  function edit(set: (v: string) => void) {
    return (e: React.ChangeEvent<HTMLInputElement>) => {
      set(e.target.value);
      if (login.isError && !locked) login.reset();
    };
  }

  return (
    <div className="ds-wash flex min-h-dvh justify-center text-text">
      <main className="flex w-full max-w-[480px] flex-col gap-[22px] px-[22px] pb-7 pt-8">
        <Brand />

        <div className="mt-3.5">
          <div className="inline-block rounded-t-[14px] bg-[#5E1238] px-5 py-2 text-[13px] font-semibold text-white">لأولياء الأمور بس</div>
          <div
            className="rounded-[24px] rounded-ss-none px-[22px] py-6 text-white"
            style={{ background: "radial-gradient(ellipse at 4% 125%, #5E1238 0%, #5E1238 34%, transparent 82%), #A84C08" }}
          >
            <h1 className="text-[38px] font-bold leading-[1.2]">بوابة ولي الأمر</h1>
            <p className="mt-1.5 text-base leading-[1.7]">تابع الحضور والدرجات وملاحظات د. سعاد أول بأول.</p>
          </div>
        </div>

        <form onSubmit={submit} noValidate className={fails ? (fails % 2 ? "ds-shake-a" : "ds-shake-b") : undefined}>
          <div className="flex flex-col gap-4">
            <label className="flex flex-col gap-[7px] text-[15px] font-semibold">
              كود ابنك أو بنتك
              <input
                value={code}
                onChange={edit(setCode)}
                dir="ltr"
                autoComplete="off"
                autoCapitalize="characters"
                placeholder="DS-000005"
                maxLength={32}
                required
                className={FIELD}
              />
            </label>
            <label className="flex flex-col gap-[7px] text-[15px] font-semibold">
              رقم موبايلك
              <input
                value={phone}
                onChange={edit(setPhone)}
                dir="ltr"
                inputMode="tel"
                autoComplete="tel"
                placeholder="01001234567"
                maxLength={40}
                required
                className={FIELD}
              />
              <span className="text-[13px] font-normal text-text-muted">نفس الرقم المتسجل عند د. سعاد. من غير باسورد.</span>
            </label>
            <p role="alert" className="min-h-11 text-sm leading-[1.6] text-danger-fg">{error}</p>
            <button
              type="submit"
              disabled={locked || login.isPending || !code.trim() || !phone.trim()}
              className="min-h-[58px] rounded-[18px] bg-text text-lg font-bold text-bg disabled:opacity-60"
            >
              دخول
            </button>
          </div>
        </form>

        <div className="mt-auto flex flex-col gap-2.5 rounded-[22px] border border-border bg-surface p-[18px] text-sm leading-[1.7]">
          <span>مش عارف الكود؟ هتلاقيه في حساب ابنك، أو اسأل د. سعاد.</span>
          {help ? (
            <a href={help} target="_blank" rel="noreferrer" className="grid min-h-[46px] place-items-center rounded-[14px] border-2 border-text font-semibold">
              كلّم د. سعاد على واتساب
            </a>
          ) : null}
        </div>
        <Link href="/login" className="grid min-h-11 place-items-center self-center text-sm text-primary-soft-fg underline underline-offset-4">
          طالب؟ الدخول بتاعك من صفحة تانية
        </Link>
      </main>
    </div>
  );
}
