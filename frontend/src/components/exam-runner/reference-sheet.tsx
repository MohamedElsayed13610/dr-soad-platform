"use client";

import { DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

/** "القوانين" (SPEC §6.3): the formula sheet uploaded in settings. */
export function ReferenceSheet({ url }: { url: string }) {
  return (
    <DialogContent className="sm:max-w-3xl">
      <DialogHeader>
        <DialogTitle>ورقة القوانين</DialogTitle>
        <DialogDescription>الوقت لسه شغال وإنت بتبص عليها.</DialogDescription>
      </DialogHeader>
      {/* eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL */}
      <img src={url} alt="ورقة القوانين" className="max-h-[70vh] w-full rounded-lg object-contain" />
    </DialogContent>
  );
}
