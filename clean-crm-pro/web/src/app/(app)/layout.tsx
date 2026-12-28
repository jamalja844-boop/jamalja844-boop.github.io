import { Suspense, type ReactNode } from "react";
import { Gate } from "@/components/shell";
export default function L({ children }: { children: ReactNode }) { return <Suspense><Gate>{children}</Gate></Suspense>; }
