import { PageRise } from "@/components/motion/page-rise";

// The parent pages return fragments laid out by the shell's <main> column, so the wrapper keeps it.
export default function Template({ children }: { children: React.ReactNode }) {
  return <PageRise className="flex flex-1 flex-col gap-4">{children}</PageRise>;
}
