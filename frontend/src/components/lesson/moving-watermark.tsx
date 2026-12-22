"use client";

import { useEffect, useState } from "react";

/**
 * A faint label with the student's code and name that moves over the lesson video every few
 * seconds (SECURITY.md B4). It can't stop a screen recording, but any leaked copy shows who
 * recorded it. pointer-events-none keeps the player usable underneath. It jumps to a random spot
 * (design Student-Lessons draws a fixed drift path; a random one is harder to crop out).
 */
export function MovingWatermark({ text }: { text: string }) {
  const [position, setPosition] = useState({ top: 10, left: 8 });

  useEffect(() => {
    const id = window.setInterval(() => {
      setPosition({ top: 6 + Math.random() * 78, left: 4 + Math.random() * 66 });
    }, 7000);
    return () => window.clearInterval(id);
  }, []);

  if (!text) return null;
  return (
    <div
      aria-hidden
      dir="ltr"
      className="pointer-events-none absolute z-30 select-none whitespace-nowrap rounded px-1.5 font-num text-[13px] font-semibold text-[rgba(252,239,243,.42)] transition-[top,left] duration-[1500ms] ease-in-out"
      style={{ top: `${position.top}%`, left: `${position.left}%`, textShadow: "0 1px 2px rgb(0 0 0 / 0.5)" }}
    >
      {text}
    </div>
  );
}
