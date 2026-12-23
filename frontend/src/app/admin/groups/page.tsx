"use client";

import { UsersRound } from "lucide-react";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { GroupFormDialog, type GroupFormValues } from "@/components/groups/group-form-dialog";
import { GroupBox, Shelf } from "@/components/objects/group-box";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { useCreateGroup, useGroupsBoard } from "@/hooks/use-groups";
import { groupBox } from "@/lib/admin-home";
import { ApiError } from "@/lib/api";
import { morphName } from "@/lib/motion";
import type { GroupCard } from "@/lib/types";

/** «الجروبات» (PHASE-R R6, design v2 Main `groups`): a shelf per stage, a box per group; the box opens
 *  the group's file. */
export default function AdminGroupsPage() {
  const { data, isLoading, error, refetch } = useGroupsBoard();
  const createGroup = useCreateGroup();
  const router = useRouter();
  const [createOpen, setCreateOpen] = useState(false);

  function create(payload: GroupFormValues) {
    createGroup.mutate(payload, {
      onSuccess: (group) => {
        setCreateOpen(false);
        toast.success(`اتعمل جروب ${group.name}`);
        router.push(`/admin/groups/${group.id}`);
      },
    });
  }

  const boxes = (list: GroupCard[]) =>
    list.map((g, i) => <GroupBox key={g.id} {...groupBox(g)} href={`/admin/groups/${g.id}`} morph={morphName("group", g.id)} index={i} />);
  const total = data ? data.basics.length + data.advanced.length + data.no_course.length : 0;

  return (
    <div className="flex flex-col gap-[18px]">
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="m-0 font-display text-[40px] font-normal leading-tight">الجروبات</h1>
          <p className="mt-1 text-[15px] text-text-muted">كل جروب بيتحدد مرحلته وهو بيتعمل. دوسي على أي جروب تفتحي ملفه.</p>
        </div>
        <button
          type="button"
          onClick={() => {
            createGroup.reset();
            setCreateOpen(true);
          }}
          className="ds-press min-h-12 rounded-[15px] bg-accent px-5 text-[15px] font-semibold text-on-accent"
        >
          + جروب جديد
        </button>
      </div>

      {error ? (
        <ErrorState message={error instanceof ApiError ? error.message : "مقدرناش نحمّل الجروبات، جرّبي تاني"} onRetry={() => refetch()} />
      ) : isLoading || !data ? (
        <div className="flex flex-col gap-[18px]">
          {[1, 2].map((i) => <Skeleton key={i} className="h-[360px] w-full rounded-[28px]" />)}
        </div>
      ) : total === 0 ? (
        <EmptyState icon={UsersRound} title="لسه مفيش جروبات" description="اعملي جروب واختاري التراك والمرحلة، وبعدين ضيفي الطلبة." />
      ) : (
        <>
          <Shelf n={1} title="البيزكس" sub="شرح الدروس + كويزات" tone="basics">{boxes(data.basics)}</Shelf>
          <Shelf n={2} title="الأدفانسد" sub="موك من امتحانات حقيقية" tone="advanced" index={1}>{boxes(data.advanced)}</Shelf>
          {data.no_course.length ? (
            <Shelf n={3} title="من غير مرحلة" sub="اختاري مرحلتهم من «عدّلي الجروب»" tone="basics" index={2}>{boxes(data.no_course)}</Shelf>
          ) : null}
        </>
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
