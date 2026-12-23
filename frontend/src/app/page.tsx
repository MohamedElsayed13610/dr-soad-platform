import Image from "next/image";
import Link from "next/link";
import { BrandMark } from "@/components/brand-mark";
import { WhatsAppLink } from "@/components/landing/whatsapp-link";
import s from "./landing.module.css";

// Public landing page — docs/dr-soad/design/Main.dc.html, copy exactly as in the design.
// Theme colours: --theme-bg-deep (#2A0C30), --theme-bg (#3A1240), --theme-accent (#E0577A).
// The student results section stays as placeholders until the teacher sends real results (SPEC §13).

const DEEP = "var(--theme-bg-deep)";
const PLUM = "var(--theme-bg)";
const ROSE = "var(--theme-accent)";

function Kicker({ children, color = ROSE }: { children: React.ReactNode; color?: string }) {
  return <div style={{ fontSize: 14, color, fontWeight: 600 }}>{children}</div>;
}

function Chip({ children, dark = false }: { children: React.ReactNode; dark?: boolean }) {
  return (
    <span dir="ltr" style={{ padding: "7px 14px", borderRadius: 999, background: dark ? "rgba(252,239,243,.12)" : "#fff", fontSize: 13 }}>
      {children}
    </span>
  );
}

function Bar({ label, value, color, text }: { label: string; value: number; color: string; text: string }) {
  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between" }} dir="ltr">
        <span>{label}</span>
        <span style={{ color: text }}>{value}%</span>
      </div>
      <div style={{ height: 8, borderRadius: 8, background: "rgba(252,239,243,.1)", marginTop: 6 }}>
        <div style={{ width: `${Math.max(value, 4)}%`, height: 8, borderRadius: 8, background: color }} />
      </div>
    </div>
  );
}

function Feature({ icon, title, body }: { icon: React.ReactNode; title: string; body: string }) {
  return (
    <div className={s.lift} style={{ borderRadius: 26, padding: 26, background: "#FCEFF3" }}>
      <svg aria-hidden="true" width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="var(--theme-accent)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        {icon}
      </svg>
      <h3 style={{ margin: "14px 0 6px", fontSize: 19, fontWeight: 600 }}>{title}</h3>
      <p style={{ margin: 0, fontSize: 14, lineHeight: 1.8, color: "#6B3E58" }}>{body}</p>
    </div>
  );
}

function Step({ n, title, body, badgeBg, badgeFg }: { n: string; title: string; body: string; badgeBg: string; badgeFg: string }) {
  return (
    <div className={s.step} style={{ borderRadius: 28, padding: 30, border: "1px solid #F3D3DD", background: "#fff" }}>
      <div
        className="ds-num"
        style={{ width: 54, height: 54, borderRadius: 18, background: badgeBg, color: badgeFg, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 22, fontWeight: 700 }}
      >
        {n}
      </div>
      <h3 style={{ margin: "20px 0 8px", fontSize: 22, fontWeight: 600 }}>{title}</h3>
      <p style={{ margin: 0, fontSize: 15, lineHeight: 1.8, color: "#6B3E58" }}>{body}</p>
    </div>
  );
}

export default function LandingPage() {
  return (
    <div dir="rtl" className={s.page}>
      {/* ---------------------------------------------------------------- hero ---- */}
      <section id="top" style={{ position: "relative", background: DEEP, color: "#FCEFF3", overflow: "hidden" }}>
        <div className={s.drift} style={{ position: "absolute", width: 620, height: 620, borderRadius: "50%", background: ROSE, opacity: 0.28, filter: "blur(90px)", left: -120, top: -160 }} />
        <div className={s.drift} style={{ position: "absolute", width: 420, height: 420, borderRadius: "50%", background: "#8B3A8F", opacity: 0.45, filter: "blur(90px)", right: -80, bottom: -120, animationDelay: "-6s" }} />
        <svg aria-hidden="true" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", opacity: 0.07 }} preserveAspectRatio="none" viewBox="0 0 1440 900">
          <g stroke="#F3B6C6" strokeWidth="1" fill="none">
            <path d="M0 90H1440M0 180H1440M0 270H1440M0 360H1440M0 450H1440M0 540H1440M0 630H1440M0 720H1440M0 810H1440" />
            <path d="M120 0V900M240 0V900M360 0V900M480 0V900M600 0V900M720 0V900M840 0V900M960 0V900M1080 0V900M1200 0V900M1320 0V900" />
          </g>
        </svg>

        <header className={s.nav} style={{ position: "relative", maxWidth: 1240, margin: "0 auto", padding: "22px 32px", display: "flex", alignItems: "center", gap: 28, flexWrap: "wrap" }}>
          <a href="#top" style={{ display: "flex", alignItems: "center", gap: 10, color: "#FCEFF3" }}>
            <BrandMark size={40} variant="outline" />
            <span dir="ltr" style={{ display: "flex", flexDirection: "column", lineHeight: 1.15 }}>
              <strong style={{ fontSize: 17, fontWeight: 600, letterSpacing: 0.2 }}>Dr. Soad Hassan</strong>
              <span style={{ fontSize: 12, color: "#F3B6C6", letterSpacing: 1.5 }}>EST · SAT MATH</span>
            </span>
          </a>
          <nav aria-label="أقسام الصفحة" style={{ display: "flex", gap: 26, fontSize: 15, marginInlineStart: "auto", flexWrap: "wrap" }}>
            <a href="#tracks" style={{ color: "#F7DCE4" }}>المسارات</a>
            <a href="#how" style={{ color: "#F7DCE4" }}>المذاكرة</a>
            <a href="#analytics" style={{ color: "#F7DCE4" }}>بعد الامتحان</a>
            <a href="#results" style={{ color: "#F7DCE4" }}>نتايج الطلبة</a>
          </nav>
          <Link href="/parent/login" style={{ color: "#F7DCE4", fontSize: 14 }}>
            ولي أمر؟
          </Link>
          <Link href="/login" className={s.ghost} style={{ padding: "10px 18px", borderRadius: 999, border: "1px solid rgba(243,182,198,.45)", color: "#FCEFF3", fontSize: 14 }}>
            تسجيل الدخول
          </Link>
        </header>

        <div style={{ position: "relative", maxWidth: 1240, margin: "0 auto", padding: "40px 32px 0", display: "flex", flexWrap: "wrap", alignItems: "flex-end", gap: 40 }}>
          <div style={{ flex: "1 1 480px", minWidth: 0, paddingBottom: 90 }}>
            <div className={s.rise} style={{ display: "inline-flex", alignItems: "center", gap: 8, padding: "7px 14px", borderRadius: 999, background: "rgba(252,239,243,.08)", border: "1px solid rgba(243,182,198,.3)", fontSize: 13, color: "#F3B6C6" }}>
              <span style={{ width: 8, height: 8, borderRadius: "50%", background: ROSE }} />
              حصص لايف أونلاين · EST و SAT
            </div>
            <h1 className={`${s.rise} ${s.d1} ${s.h1}`} style={{ margin: "22px 0 0", lineHeight: 1.2, fontWeight: 700, letterSpacing: -0.5 }}>
              ماث EST و SAT
              <br />
              مع <span style={{ color: "#F3B6C6" }}>د. سعاد حسن</span>
            </h1>
            <p className={`${s.rise} ${s.d2}`} style={{ margin: "22px 0 0", fontSize: 19, lineHeight: 1.8, color: "#E9C9D3", maxWidth: 520 }}>
              د. سعاد بتشرح الماث خطوة بخطوة، بأمثلة شبه اللي بتيجي في الامتحان. بتبدأ معاك من الأساسيات، لحد ما تحل امتحانات EST وSAT الحقيقية وإنت واثق من نفسك.
            </p>
            <p className={`${s.rise} ${s.d2}`} style={{ margin: "14px 0 0", fontSize: 15, color: "#F3B6C6" }}>
              «نحو جيل يفهم… لا يحفظ فقط»
            </p>
            <div className={`${s.rise} ${s.d3}`} style={{ display: "flex", gap: 12, marginTop: 32, flexWrap: "wrap" }}>
              <WhatsAppLink className={s.btn} style={{ display: "inline-flex", alignItems: "center", gap: 10, padding: "16px 28px", borderRadius: 999, background: ROSE, color: "var(--theme-on-accent)", fontSize: 17, fontWeight: 600 }}>
                احجز على واتساب
                <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M19 12H5M11 6l-6 6 6 6" />
                </svg>
              </WhatsAppLink>
              <a href="#how" className={s.ghost} style={{ display: "inline-flex", alignItems: "center", padding: "16px 24px", borderRadius: 999, border: "1px solid rgba(243,182,198,.45)", color: "#FCEFF3", fontSize: 17 }}>
                المذاكرة ماشية إزاي
              </a>
            </div>
          </div>

          <div className={s.heroArt}>
            <div className={s.heroDisc} style={{ position: "absolute", bottom: 0, borderRadius: "50%", background: ROSE, opacity: 0.9 }} />
            <svg className={`${s.ring} ${s.heroRing}`} aria-hidden="true" style={{ position: "absolute", bottom: -35 }} viewBox="0 0 540 540">
              <circle cx="270" cy="270" r="262" fill="none" stroke="#F3B6C6" strokeWidth="1.5" strokeDasharray="4 10" />
            </svg>
            <Image src="/dr-soad.png" alt="د. سعاد حسن" width={430} height={560} priority className={s.heroPhoto} style={{ position: "relative", display: "block" }} />
            <div className={`${s.float} ${s.chipTop}`} style={{ position: "absolute", top: 110, right: -6, padding: "14px 16px", borderRadius: 18, background: "rgba(252,239,243,.14)", backdropFilter: "blur(14px)", border: "1px solid rgba(252,239,243,.28)", display: "flex", alignItems: "center", gap: 12 }}>
              <svg aria-hidden="true" width="46" height="46" viewBox="0 0 46 46">
                <circle cx="23" cy="23" r="19" fill="none" stroke="rgba(252,239,243,.2)" strokeWidth="5" />
                <circle cx="23" cy="23" r="19" fill="none" stroke="#7EE0B0" strokeWidth="5" strokeDasharray="110 120" strokeLinecap="round" transform="rotate(-90 23 23)" />
              </svg>
              <span dir="ltr" style={{ display: "flex", flexDirection: "column", lineHeight: 1.3 }}>
                <span style={{ fontSize: 12, color: "#F3B6C6" }}>Mock score</span>
                <strong className="ds-num" style={{ fontSize: 22 }}>
                  760<span style={{ fontSize: 13, color: "#E9C9D3" }}> / 800</span>
                </strong>
              </span>
            </div>
            <div className={`${s.float2} ${s.chipLeft}`} style={{ position: "absolute", top: 300, left: -10, padding: "12px 16px", borderRadius: 16, background: "#FCEFF3", color: PLUM, boxShadow: "0 20px 40px -20px rgba(0,0,0,.5)" }}>
              <div style={{ fontSize: 12, color: "#8A4A64" }}>من صفحة النتيجة</div>
              <div dir="ltr" style={{ fontSize: 15, fontWeight: 600, marginTop: 2 }}>Quadratics · 100%</div>
            </div>
            <div className={s.float} style={{ position: "absolute", bottom: 70, right: 10, padding: "10px 14px", borderRadius: 999, background: PLUM, border: "1px solid rgba(243,182,198,.35)", fontSize: 13, display: "flex", gap: 8, alignItems: "center", animationDelay: "-2s" }}>
              <span style={{ width: 8, height: 8, borderRadius: "50%", background: "#F2C46B" }} />
              شرح بالأمثلة · خطوة بخطوة
            </div>
          </div>
        </div>
      </section>

      {/* -------------------------------------------------------------- tracks ---- */}
      <section id="tracks" style={{ maxWidth: 1240, margin: "0 auto", padding: "110px 32px 40px" }}>
        <Kicker>الامتحانات</Kicker>
        <h2 className={s.h2} style={{ margin: "8px 0 0", fontWeight: 700 }}>بتذاكر لأنهي امتحان؟</h2>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(340px,100%),1fr))", gap: 24, marginTop: 40 }}>
          <article className={s.lift} style={{ position: "relative", overflow: "hidden", borderRadius: 32, background: PLUM, color: "#FCEFF3", padding: 36, minHeight: 300 }}>
            <div style={{ position: "absolute", left: -60, bottom: -60, width: 260, height: 260, borderRadius: "50%", background: ROSE, opacity: 0.35 }} />
            <div className="ds-num" style={{ fontSize: 72, fontWeight: 700, lineHeight: 1, color: "#F3B6C6" }}>EST</div>
            <h3 dir="ltr" style={{ margin: "16px 0 6px", fontSize: 26, fontWeight: 600, textAlign: "right" }}>EST I Math</h3>
            <p style={{ margin: 0, fontSize: 16, lineHeight: 1.8, color: "#E9C9D3", maxWidth: 420, position: "relative" }}>
              منهج EST I Math كامل: الجبر، وتحليل البيانات، والـ Higher Math. وبعد المنهج بنتدرّب على امتحانات EST اللي نزلت قبل كده، 50 سؤال في موديول واحد.
            </p>
            <div style={{ display: "flex", gap: 8, marginTop: 22, flexWrap: "wrap", position: "relative" }}>
              <Chip dark>Basic Algebra</Chip>
              <Chip dark>Data Analysis</Chip>
              <Chip dark>Higher Math</Chip>
            </div>
          </article>
          <article className={s.lift} style={{ position: "relative", overflow: "hidden", borderRadius: 32, background: "#FCEFF3", color: PLUM, padding: 36, minHeight: 300, border: "1px solid #F3D3DD" }}>
            <div style={{ position: "absolute", left: -60, bottom: -60, width: 260, height: 260, borderRadius: "50%", background: "#F3B6C6", opacity: 0.6 }} />
            <div className="ds-num" style={{ fontSize: 72, fontWeight: 700, lineHeight: 1, color: ROSE }}>SAT</div>
            <h3 dir="ltr" style={{ margin: "16px 0 6px", fontSize: 26, fontWeight: 600, textAlign: "right" }}>SAT Math</h3>
            <p style={{ margin: 0, fontSize: 16, lineHeight: 1.8, color: "#6B3E58", maxWidth: 420, position: "relative" }}>
              منهج SAT Math كامل: Algebra وAdvanced Math والهندسة وتحليل البيانات. وبنتدرّب على شكل الامتحان الديجيتال بموديولين والآلة الحاسبة.
            </p>
            <div style={{ display: "flex", gap: 8, marginTop: 22, flexWrap: "wrap", position: "relative" }}>
              <Chip>Algebra</Chip>
              <Chip>Advanced Math</Chip>
              <Chip>Geometry & Trig</Chip>
            </div>
          </article>
        </div>
      </section>

      {/* ----------------------------------------------------------------- how ---- */}
      <section id="how" style={{ maxWidth: 1240, margin: "0 auto", padding: "80px 32px" }}>
        <Kicker>المذاكرة</Kicker>
        <h2 className={s.h2} style={{ margin: "8px 0 0", fontWeight: 700 }}>المذاكرة ماشية إزاي</h2>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(260px,100%),1fr))", gap: 20, marginTop: 40 }}>
          <Step n="01" title="البيزكس" badgeBg={PLUM} badgeFg="#F3B6C6" body="شرح المنهج من الأساس، درس درس، بأمثلة واضحة. بعد كل درس كويز قصير تتأكد بيه إنك فهمت، والحصص متسجلة ترجعلها في أي وقت." />
          <Step n="02" title="الأدفانسد" badgeBg={ROSE} badgeFg="var(--theme-on-accent)" body="بعد ما تخلص المنهج، بتحل امتحانات حقيقية من السنين اللي فاتت بنفس الوقت وعدد الأسئلة، عشان يوم الامتحان ميبقاش فيه مفاجآت." />
          <Step n="03" title="بعد كل امتحان" badgeBg="#F3B6C6" badgeFg={PLUM} body="بتشوف غلطت في إيه ومن أنهي درس. والأسئلة اللي غلطت فيها بتتجمع عندك عشان تحلها تاني." />
        </div>
      </section>

      {/* ----------------------------------------------------------- analytics ---- */}
      <section id="analytics" style={{ background: DEEP, color: "#FCEFF3", position: "relative", overflow: "hidden" }}>
        <div style={{ position: "absolute", width: 520, height: 520, borderRadius: "50%", background: ROSE, opacity: 0.22, filter: "blur(90px)", right: -120, top: -120 }} />
        <div style={{ position: "relative", maxWidth: 1240, margin: "0 auto", padding: "100px 32px", display: "flex", flexWrap: "wrap", gap: 48, alignItems: "center" }}>
          <div style={{ flex: "1 1 380px", minWidth: 0 }}>
            <Kicker color="#F3B6C6">بعد الامتحان</Kicker>
            <h2 className={s.h2} style={{ margin: "8px 0 16px", fontWeight: 700, lineHeight: 1.3 }}>
              بعد كل امتحان
              <br />
              هتعرف تراجع إيه
            </h2>
            <p style={{ margin: 0, fontSize: 17, lineHeight: 1.9, color: "#E9C9D3", maxWidth: 460 }}>
              الدرجة لوحدها مش كفاية. صفحة النتيجة بتوريك نسبتك في كل درس، والإجابة الصح لكل سؤال، وفي الموك سكور تقديري من 800.
            </p>
          </div>
          <div className={s.lift} style={{ flex: "1 1 520px", minWidth: 0, borderRadius: 32, background: "rgba(252,239,243,.07)", border: "1px solid rgba(243,182,198,.25)", backdropFilter: "blur(10px)", padding: 28 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 22, flexWrap: "wrap" }}>
              <svg aria-hidden="true" width="130" height="130" viewBox="0 0 130 130">
                <circle cx="65" cy="65" r="54" fill="none" stroke="rgba(252,239,243,.12)" strokeWidth="14" />
                <circle cx="65" cy="65" r="54" fill="none" stroke="#7EE0B0" strokeWidth="14" strokeDasharray="312 340" strokeLinecap="round" transform="rotate(-90 65 65)" />
                <text x="65" y="72" textAnchor="middle" fill="#FCEFF3" fontFamily="var(--font-num)" fontSize="28" fontWeight="700">92%</text>
              </svg>
              <div style={{ flex: 1, minWidth: 180 }}>
                <div dir="ltr" style={{ fontSize: 13, color: "#F3B6C6", textAlign: "right" }}>Dec EST Mock</div>
                <div className="ds-num" dir="ltr" style={{ fontSize: 44, fontWeight: 700, lineHeight: 1.1, textAlign: "right" }}>
                  760<span style={{ fontSize: 18, color: "#E9C9D3" }}> / 800</span>
                </div>
                <div style={{ display: "flex", gap: 8, marginTop: 10, flexWrap: "wrap", fontSize: 13 }}>
                  <span style={{ padding: "5px 12px", borderRadius: 999, background: "rgba(126,224,176,.15)", color: "#9BEBC4" }}>46 صح</span>
                  <span style={{ padding: "5px 12px", borderRadius: 999, background: "rgba(255,120,120,.15)", color: "#FFB1B1" }}>4 غلط</span>
                </div>
              </div>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 14, marginTop: 24, fontSize: 14 }}>
              <Bar label="Solving Equations" value={100} color="#7EE0B0" text="#9BEBC4" />
              <Bar label="Equation of Line" value={50} color="#F2C46B" text="#F7D58A" />
              <Bar label="Direct / Inverse" value={0} color="#FF7B7B" text="#FFB1B1" />
            </div>
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------ platform ---- */}
      <section style={{ maxWidth: 1240, margin: "0 auto", padding: "100px 32px 40px" }}>
        <Kicker>المنصة</Kicker>
        <h2 className={s.h2} style={{ margin: "8px 0 0", fontWeight: 700 }}>هتلاقي إيه جوه المنصة</h2>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(240px,100%),1fr))", gap: 18, marginTop: 36 }}>
          <Feature
            title="الحصص متسجلة"
            body="لو فاتتك حصة أو عايز تعيد جزء، الفيديو بيكون في الدروس بعد الحصة."
            icon={<><rect x="3" y="6" width="13" height="12" rx="2" /><path d="m16 10 5-3v10l-5-3" /></>}
          />
          <Feature
            title="أخطائي"
            body="كل سؤال بتغلط فيه بيتحفظ عندك، وتقدر تعمل منه كويز مراجعة."
            icon={<><circle cx="12" cy="12" r="9" /><path d="M9 9l6 6M15 9l-6 6" /></>}
          />
          <Feature
            title="نقط وترتيب"
            body="نقطك في الجروب وترتيبك قدام زمايلك، ومعاها ستيكرات من مس سعاد."
            icon={<path d="M12 3l2.6 5.5 6 .8-4.4 4.2 1.1 6L12 16.6 6.7 19.5l1.1-6-4.4-4.2 6-.8z" />}
          />
          <Feature
            title="لولي الأمر"
            body="حساب خاص يشوف منه الحضور والدرجات والتقرير الشهري من موبايله."
            icon={<><circle cx="9" cy="8" r="3.5" /><path d="M2 20c1-3.5 3.6-5 7-5s6 1.5 7 5M16 4.5a3.5 3.5 0 0 1 0 7M18 15c2 .6 3.4 2.2 4 5" /></>}
          />
        </div>
      </section>

      {/* ------------------------------------------------------------- results ---- */}
      <section id="results" style={{ maxWidth: 1240, margin: "0 auto", padding: "60px 32px 100px" }}>
        <Kicker>نتايج الطلبة</Kicker>
        <h2 className={s.h2} style={{ margin: "8px 0 0", fontWeight: 700 }}>طلبتنا في الامتحان الحقيقي</h2>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(220px,100%),1fr))", gap: 18, marginTop: 36 }}>
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className={s.lift} style={{ borderRadius: 26, padding: 24, background: "#fff", border: "1px solid #F3D3DD" }}>
              <div className="ds-num" style={{ fontSize: 40, fontWeight: 700, color: ROSE }}>[السكور]</div>
              <div style={{ fontSize: 16, fontWeight: 600, marginTop: 6 }}>[اسم الطالب]</div>
              <div style={{ fontSize: 13, color: "#8A4A64", marginTop: 2 }}>[EST / SAT · الشهر والسنة]</div>
            </div>
          ))}
        </div>
      </section>

      {/* ---------------------------------------------------------------- book ---- */}
      <section id="book" style={{ maxWidth: 1240, margin: "0 auto 60px", padding: "0 32px" }}>
        <div style={{ position: "relative", overflow: "hidden", borderRadius: 40, background: ROSE, color: "var(--theme-on-accent)", padding: "64px clamp(24px,5vw,48px)", display: "flex", flexWrap: "wrap", alignItems: "center", gap: 28 }}>
          <div style={{ position: "absolute", width: 380, height: 380, borderRadius: "50%", background: PLUM, opacity: 0.25, left: -80, top: -140 }} />
          <div style={{ position: "relative", flex: "1 1 420px", minWidth: 0 }}>
            <h2 className={s.h2} style={{ margin: 0, fontWeight: 700, lineHeight: 1.25 }}>عايز تحجز أو تسأل عن المواعيد؟</h2>
            <p style={{ margin: "12px 0 0", fontSize: 18, opacity: 0.9 }}>ابعتلنا على واتساب ونرد عليك بكل التفاصيل.</p>
          </div>
          <WhatsAppLink className={s.btn} style={{ position: "relative", display: "inline-flex", alignItems: "center", gap: 10, padding: "18px 32px", borderRadius: 999, background: DEEP, color: "#fff", fontSize: 18, fontWeight: 600 }}>
            كلّمنا على واتساب
          </WhatsAppLink>
        </div>
      </section>

      <footer style={{ maxWidth: 1240, margin: "0 auto", padding: "30px 32px 50px", display: "flex", justifyContent: "space-between", gap: 16, flexWrap: "wrap", fontSize: 14, color: "#8A4A64", borderTop: "1px solid #F3D3DD" }}>
        <span dir="ltr">Dr. Soad Hassan · Maths Instructor · EST, SAT</span>
        <span>[روابط السوشيال ميديا]</span>
      </footer>
    </div>
  );
}
