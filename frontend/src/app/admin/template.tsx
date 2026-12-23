import { PageRise } from "@/components/motion/page-rise";

export default function Template({ children }: { children: React.ReactNode }) {
  return <PageRise>{children}</PageRise>;
}
