"use client";

import Image from "next/image";
import Link from "next/link";
import { ArrowLeft, Eye, EyeOff, IdCard, LockKeyhole } from "lucide-react";
import { FormEvent, useState } from "react";
import { Brand } from "@/components/brand";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { useLogin } from "@/hooks/use-auth";
import { ApiError } from "@/lib/api";

export default function LoginPage() {
  const login = useLogin();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(true);
  const [showPassword, setShowPassword] = useState(false);

  function submit(event: FormEvent) {
    event.preventDefault();
    login.mutate({ identifier, password, remember });
  }

  const errorMessage =
    login.error instanceof ApiError ? login.error.message : login.isError ? "مقدرناش ندخّلك، جرّب تاني" : null;

  return (
    <main className="grid min-h-dvh lg:grid-cols-2">
      <section className="flex flex-col justify-center gap-8 p-6 sm:p-10 lg:p-16">
        <div className="flex items-center justify-between">
          <Brand />
          <Link href="/" className="flex min-h-11 items-center gap-1.5 rounded-[12px] px-2 text-body-sm text-text-muted hover:text-text">
            ارجع للموقع <ArrowLeft size={16} className="rtl-flip" />
          </Link>
        </div>

        <div className="mx-auto w-full max-w-sm">
          <span className="text-overline text-primary">STUDENT PORTAL</span>
          <h1 className="m-0 mt-2 font-display text-[40px] font-normal leading-tight">أهلًا بيك من جديد 👋</h1>
          <p className="mt-2 text-body-sm text-text-muted">الطالب يدخل بكود الطالب، والأدمن بإيميل الإدارة.</p>

          <form onSubmit={submit} className="mt-8 flex flex-col gap-5">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="identifier">كود الطالب أو الإيميل</Label>
              <div className="relative">
                <IdCard size={18} className="pointer-events-none absolute start-3.5 top-1/2 -translate-y-1/2 text-text-subtle" />
                <Input
                  id="identifier"
                  dir="ltr"
                  className="ps-10"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  required
                  placeholder="DS-000123"
                  autoCapitalize="characters"
                />
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="password">الباسورد</Label>
              <div className="relative">
                <LockKeyhole size={18} className="pointer-events-none absolute start-3.5 top-1/2 -translate-y-1/2 text-text-subtle" />
                <Input
                  id="password"
                  dir="ltr"
                  type={showPassword ? "text" : "password"}
                  className="ps-10 pe-12"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? "خبّي الباسورد" : "ورّيني الباسورد"}
                  aria-pressed={showPassword}
                  className="absolute end-0.5 top-1/2 flex size-11 -translate-y-1/2 items-center justify-center rounded-[12px] text-text-subtle hover:text-text"
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-x-3 text-body-sm">
              <label className="flex min-h-11 items-center gap-2 text-text-muted">
                <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} className="size-4 rounded border-border" />
                افتكرني
              </label>
              <span className="text-text-subtle">لو نسيت الباسورد كلّمنا على واتساب.</span>
            </div>

            {errorMessage ? (
              <p role="alert" className="rounded-md bg-danger-soft px-3.5 py-2.5 text-body-sm text-danger-fg">
                {errorMessage}
              </p>
            ) : null}

            <Button size="lg" loading={login.isPending} className="mt-2">
              ادخل <ArrowLeft size={18} className="rtl-flip" />
            </Button>
          </form>
          {/* Parents have their own page: the child's code + their phone (Phase R4). */}
          <Link href="/parent/login" className="mx-auto mt-4 flex min-h-11 w-fit items-center px-3 text-body-sm font-semibold text-primary underline-offset-4 hover:underline">
            ولي أمر؟ ادخل من هنا
          </Link>
        </div>
      </section>

      <aside className="relative hidden overflow-hidden bg-[var(--theme-bg-deep)] lg:flex lg:flex-col lg:justify-end lg:p-16">
        <div
          className="pointer-events-none absolute -start-24 -top-32 size-[520px] rounded-full opacity-30 blur-[90px]"
          style={{ background: "var(--theme-accent)" }}
        />
        <div className="relative z-10 mx-auto flex h-[420px] w-[360px] items-end justify-center">
          <div className="absolute bottom-0 size-[340px] rounded-full opacity-90" style={{ background: "var(--theme-accent)" }} />
          <Image src="/dr-soad.png" alt="د. سعاد حسن" width={430} height={560} priority className="relative h-auto w-[320px]" />
        </div>
        <blockquote className="relative z-10 mt-8 text-h1 text-[var(--theme-on-bg)]">«نحو جيل يفهم… لا يحفظ فقط»</blockquote>
        <div className="relative z-10 mt-6 flex items-center gap-3 rounded-lg bg-white/10 px-5 py-4 text-[var(--theme-on-bg)] backdrop-blur" dir="ltr">
          <strong className="text-body-lg font-semibold">Dr. Soad Hassan</strong>
          <span className="text-overline text-[var(--brand-200)]">EST · SAT Math</span>
        </div>
      </aside>
    </main>
  );
}
