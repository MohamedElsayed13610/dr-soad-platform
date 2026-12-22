"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";

export interface ParentChild {
  id: number;
  full_name: string;
}

/** The parent's linked children (SPEC §12). */
export function useMyChildren() {
  return useQuery({ queryKey: ["parent", "children"], queryFn: () => api.get<ParentChild[]>("/parent/children") });
}
