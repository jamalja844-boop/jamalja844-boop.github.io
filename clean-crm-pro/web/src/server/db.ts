import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, Prisma } from "@/generated/prisma/client";
const g = globalThis as unknown as { __db?: PrismaClient };
export const db = g.__db ?? new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL, max: Number(process.env.DB_POOL ?? 12) }), transactionOptions: { timeout: 20000, maxWait: 10000 } });
if (process.env.NODE_ENV !== "production") g.__db = db;
export type Tx = Prisma.TransactionClient;
export { Prisma };
