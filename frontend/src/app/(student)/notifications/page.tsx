"use client";

import { Bell, CheckCheck } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ErrorState } from "@/components/ui/error-state";
import { Pagination } from "@/components/ui/pagination";
import { Skeleton } from "@/components/ui/skeleton";
import { useMarkAllNotificationsRead, useMarkNotificationRead, useMyNotifications } from "@/hooks/use-notifications";
import { ApiError } from "@/lib/api";
import { formatCairo } from "@/lib/cairo-time";
import type { StudentNotificationOut } from "@/lib/types";
import { cn } from "@/lib/utils";
import { textDir } from "@/lib/objects";

/** Dr. Soad's announcements to her, her stage or her group (PHASE-R R6): an unread one is a button
 *  that marks it read; a read one is just the message. */
export default function NotificationsPage() {
  const [page, setPage] = useState(1);
  const { data, isLoading, error, refetch } = useMyNotifications(page);
  const markRead = useMarkNotificationRead();
  const markAllRead = useMarkAllNotificationsRead();

  const items = data?.items ?? [];
  const unread = items.filter((n) => !n.is_read).length;

  return (
    <div className="mx-auto flex max-w-[760px] flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-[40px] font-normal leading-tight">الإشعارات</h1>
          {items.length ? (
            <p className="font-hand text-lg font-semibold text-text-muted">{unread ? `عندك ${unread} جديد` : "قريت كل حاجة"}</p>
          ) : null}
        </div>
        {unread ? (
          <Button variant="secondary" onClick={() => markAllRead.mutate()} loading={markAllRead.isPending} className="min-h-11">
            <CheckCheck size={16} aria-hidden /> علّم الكل إنه اتقرا
          </Button>
        ) : null}
      </div>

      {error ? (
        <ErrorState message={error instanceof ApiError ? error.message : "مقدرناش نحمّل الإشعارات، جرّب تاني"} onRetry={() => refetch()} />
      ) : isLoading ? (
        <div aria-busy="true" className="flex flex-col gap-2.5">
          {[1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-24 w-full rounded-[20px]" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-[24px] border border-border bg-surface px-6 py-14 text-center">
          <Bell size={28} aria-hidden className="text-text-muted" />
          <h2 className="text-lg font-semibold">مفيش إشعارات لسه</h2>
          <p className="text-sm text-text-muted">أي رسالة جديدة من د. سعاد هتظهر هنا.</p>
        </div>
      ) : (
        <ul className="flex flex-col gap-2.5">
          {items.map((n) => (
            <li key={n.id}>
              {n.is_read ? (
                <article className="rounded-[20px] border border-border bg-surface p-4">
                  <Body n={n} />
                </article>
              ) : (
                <button
                  type="button"
                  onClick={() => markRead.mutate(n.id)}
                  className="ds-press block w-full rounded-[20px] border border-accent/40 border-s-[6px] border-s-accent bg-primary-soft p-4 text-start"
                >
                  <Body n={n} unread />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {data && data.total > data.page_size ? (
        <Pagination page={data.page} pageSize={data.page_size} total={data.total} onPageChange={setPage} />
      ) : null}
    </div>
  );
}

function Body({ n, unread }: { n: StudentNotificationOut; unread?: boolean }) {
  return (
    <>
      <span className="flex items-start justify-between gap-2">
        <strong className={cn("text-base", unread ? "font-bold" : "font-semibold")}>
          <bdi>{n.title}</bdi>
        </strong>
        {unread ? <span className="flex-none rounded-full bg-accent px-2.5 py-0.5 text-xs font-bold text-on-accent">جديد</span> : null}
      </span>
      {n.body ? (
        <span className="mt-1 block whitespace-pre-line text-sm leading-relaxed text-text-muted">
          <bdi>{n.body}</bdi>
        </span>
      ) : null}
      <span className="mt-2 block text-xs text-text-muted">
        {formatCairo(n.created_at)}
        {n.group_name ? <> · <bdi dir={textDir(n.group_name)}>{n.group_name}</bdi></> : null}
      </span>
      {unread ? <span className="sr-only">، دوس عشان تعلّمه إنه اتقرا</span> : null}
    </>
  );
}
