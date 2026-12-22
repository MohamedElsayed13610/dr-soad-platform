"use client";

import { CheckCircle2, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useZoomStatus, useZoomTest } from "@/hooks/use-zoom";

/**
 * Zoom on الإعدادات (brief R2.1): only whether it is connected, and a test button. The app's values
 * live in the server's environment (docs/DEPLOYMENT.md §14), never here.
 */
export function ZoomCard() {
  const status = useZoomStatus();
  const test = useZoomTest();
  const data = test.data ?? status.data;
  // Connected = the values are set and, when tested, Zoom answered.
  const connected = Boolean(data?.configured) && data?.connected !== false;

  return (
    <Card className="max-w-xl">
      <CardHeader><CardTitle>Zoom</CardTitle></CardHeader>
      {status.isLoading ? (
        <Skeleton className="h-12 w-56" />
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="flex items-center gap-2 text-body font-semibold" role="status">
            {connected ? <CheckCircle2 size={20} className="text-success-fg" aria-hidden /> : <XCircle size={20} className="text-danger-fg" aria-hidden />}
            {connected ? "Zoom متوصل" : "Zoom مش متوصل"}
          </p>
          <Button variant="secondary" onClick={() => test.mutate()} loading={test.isPending} disabled={!data?.configured}>
            جرّبي الاتصال
          </Button>
        </div>
      )}
    </Card>
  );
}
