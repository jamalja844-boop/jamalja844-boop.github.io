import type { SocialAccount, SocialPost, SocialTarget } from "@/generated/prisma/client";
import type { SocialMetrics } from "@/shared/social";
import type { mediaOf } from "./media";

export type Job = { post: SocialPost; target: SocialTarget; account: SocialAccount; text: string; media: Awaited<ReturnType<typeof mediaOf>>; step: any; /** Bewaart de voortgang, zodat een herstart nooit tot een dubbel bericht leidt. */ save: (step: any) => Promise<void> };
export type StepResult = { done: { id: string; url?: string | null } } | { wait: number };
export type Imported = { externalId: string; url: string | null; text: string; format: string; at: Date; metrics: SocialMetrics };
export type NewComment = { externalId: string; parentId: string | null; author: string | null; own: boolean; text: string; url?: string | null; hidden: boolean; at: Date; targetExternalId: string | null };
export type Adapter = {
  /** Eén stap richting geplaatst. Vlak vóór de onomkeerbare opdracht wordt `step.sent` bewaard. */
  publish(j: Job): Promise<StepResult>;
  history(a: SocialAccount, since: Date): Promise<Imported[]>;
  comments(a: SocialAccount, posts: { externalId: string }[]): Promise<NewComment[]>;
  reply(a: SocialAccount, c: { externalId: string; parentId: string | null; targetExternalId: string | null }, text: string): Promise<string | null>;
  hide?(a: SocialAccount, commentId: string, hidden: boolean): Promise<void>;
};
