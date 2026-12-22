"use client";

import { UsersRound } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { GroupFormDialog, type GroupFormValues } from "@/components/groups/group-form-dialog";
import { GroupLaneCard } from "@/components/groups/group-lane-card";
import { GroupPanel } from "@/components/groups/group-panel";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { useCreateGroup, useGroupsBoard } from "@/hooks/use-groups";
import { ApiError } from "@/lib/api";
import type { GroupCard } from "@/lib/types";

function LaneHeader({ step, title, hint, dark }: { step: number; title: string; hint: string; dark?: boolean }) {
  return (
    <div className="flex items-center gap-2 px-1.5 pb-3 pt-1">
      <span
        className={`flex size-7 items-center justify-center rounded-[9px] font-num text-[13px] font-bold ${
          dark ? "bg-accent text-on-accent" : "bg-primary text-primary-fg"
        }`}
      >
        {step}
      </span>
      <strong className="text-base">{title}</strong>
      <span className={`ms-auto text-xs ${dark ? "text-on-dark-accent" : "text-text-muted"}`}>{hint}</span>
    </div>
  );
}

function EmptyLane({ dark }: { dark?: boolean }) {
  return (
    <div className={`rounded-[20px] border-[1.5px] border-dashed p-4 text-[13px] ${dark ? "border-on-dark-line text-on-dark-muted" : "border-border text-text-muted"}`}>
      لسه مفيش جروبات هنا
    </div>
  );
}

/** Groups screen (design/Admin-Groups.dc.html): Basics and Advanced lanes, and the picked group's panel. */
export default function AdminGroupsPage() {
  const { data, isLoading, error, refetch } = useGroupsBoard();
  const createGroup = useCreateGroup();
  const [picked, setPicked] = useState<number | null>(null);
  const [createOpen, setCreateOpen] = useState(false);

  const all: GroupCard[] = data ? [...data.basics, ...data.advanced, ...data.no_course] : [];
  // The picked group, or the first one (also after the picked group was deleted elsewhere).
  const selectedId = all.some((g) => g.id === picked) ? picked : (all[0]?.id ?? null);

  function create(payload: GroupFormValues) {
    createGroup.mutate(payload, {
      onSuccess: (group) => {
        setCreateOpen(false);
        setPicked(group.id);
        toast.success(`اتعمل جروب ${group.name}`);
      },
    });
  }

  const card = (g: GroupCard, tone: "light" | "dark", i: number) => (
    <GroupLaneCard key={g.id} card={g} tone={tone} selected={g.id === selectedId} onSelect={() => setPicked(g.id)} delay={i * 60} />
  );

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <div className="text-[13px] text-text-muted">الطلبة</div>
          <h1 className="mt-0.5 text-[28px] font-bold">الجروبات</h1>
          <p className="mt-1 text-[13px] text-text-muted">كل جروب بتتحدد مرحلته وهو بيتعمل: بيزكس أو أدفانسد</p>
        </div>
        <button
          type="button"
          onClick={() => {
            createGroup.reset();
            setCreateOpen(true);
          }}
          className="ds-press h-11 rounded-[14px] bg-accent px-5 text-sm font-semibold text-on-accent"
        >
          + جروب جديد
        </button>
      </div>

      {error ? (
        <div className="mt-6">
          <ErrorState message={error instanceof ApiError ? error.message : "تعذر تحميل الجروبات"} onRetry={() => refetch()} />
        </div>
      ) : isLoading || !data ? (
        <div className="mt-[22px] grid gap-4 lg:grid-cols-2">
          {[1, 2].map((i) => <Skeleton key={i} className="h-80 w-full rounded-[28px]" />)}
        </div>
      ) : all.length === 0 ? (
        <div className="mt-6">
          <EmptyState
            icon={UsersRound}
            title="لسه مفيش جروبات"
            description="اعملي جروب واختاري التراك والمرحلة، وبعدين ضيفي الطلبة."
          />
        </div>
      ) : (
        <div className="mt-[22px] flex flex-wrap items-start gap-5">
          <div className="flex min-w-0 flex-[1_1_560px] flex-col gap-4">
            <div className="grid gap-4 md:grid-cols-2">
              <section aria-label="البيزكس" className="rounded-[28px] bg-primary-soft p-4">
                <LaneHeader step={1} title="البيزكس" hint="شرح الدروس + كويزات" />
                <div className="flex flex-col gap-3">
                  {data.basics.length ? data.basics.map((g, i) => card(g, "light", i)) : <EmptyLane />}
                </div>
              </section>
              <section aria-label="الأدفانسد" className="rounded-[28px] bg-deep p-4 text-on-dark">
                <LaneHeader step={2} title="الأدفانسد" hint="موك من امتحانات حقيقية" dark />
                <div className="flex flex-col gap-3">
                  {data.advanced.length ? data.advanced.map((g, i) => card(g, "dark", i)) : null}
                  <div className="rounded-[20px] border-[1.5px] border-dashed border-on-dark-line p-4 text-[13px] leading-[1.7] text-on-dark-muted">
                    الجروب لما يخلص البيزكس، تدوسي &quot;رقّي للأدفانسد&quot; فيتنقل هو وطلبته، ونتايج البيزكس بتفضل محفوظة.
                  </div>
                </div>
              </section>
            </div>

            {data.no_course.length ? (
              <section aria-label="جروبات من غير مرحلة" className="rounded-[28px] border border-dashed border-border p-4">
                <div className="px-1.5 pb-3">
                  <strong className="text-base">جروبات من غير مرحلة</strong>
                  <p className="mt-0.5 text-xs text-text-muted">اختاري التراك والمرحلة من «عدّلي الجروب» عشان الطلبة يشوفوا دروسها.</p>
                </div>
                <div className="grid gap-3 md:grid-cols-2">{data.no_course.map((g, i) => card(g, "light", i))}</div>
              </section>
            ) : null}
          </div>

          <div className="min-w-0 flex-[0_1_380px] lg:sticky lg:top-6 lg:min-w-[300px]">
            {selectedId !== null ? <GroupPanel key={selectedId} groupId={selectedId} groups={all} /> : null}
          </div>
        </div>
      )}

      <GroupFormDialog
        key={createOpen ? "open" : "closed"}
        open={createOpen}
        onOpenChange={setCreateOpen}
        title="جروب جديد"
        pending={createGroup.isPending}
        error={createGroup.error}
        onSubmit={create}
      />
    </div>
  );
}
