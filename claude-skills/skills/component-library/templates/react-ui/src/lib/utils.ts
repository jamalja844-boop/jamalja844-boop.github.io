import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

/** Combineert Tailwind-klassen zonder conflicten (shadcn/ui-conventie). */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
