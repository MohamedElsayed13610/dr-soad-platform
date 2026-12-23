import type { Metadata, Viewport } from "next";
import { lalezar, playpen, readex, spaceGrotesk } from "@/lib/fonts";
import { themeBootstrapScript } from "@/lib/theme-script";
import { Providers } from "@/app/providers";
import "@/styles/globals.css";

export const metadata: Metadata = {
  title: "Dr. Soad Hassan · EST & SAT Math",
  description: "د. سعاد بتشرح الماث خطوة بخطوة، بأمثلة شبه اللي بتيجي في الامتحان.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#fff8f5" },
    { media: "(prefers-color-scheme: dark)", color: "#150a1b" },
  ],
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ar" dir="rtl" className={`${readex.variable} ${spaceGrotesk.variable} ${lalezar.variable} ${playpen.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeBootstrapScript }} />
      </head>
      <body suppressHydrationWarning>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
