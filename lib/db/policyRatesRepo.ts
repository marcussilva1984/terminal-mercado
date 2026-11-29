import { getDb } from "./client";
import { forexPolicyRates } from "./schema";
import { eq } from "drizzle-orm";

export interface PolicyRate {
  currency: string;
  rate: number;
  status: string;
  source: string;
  confirmedAt: Date;
  updatedAt: Date;
}

export async function getAllPolicyRates(): Promise<PolicyRate[]> {
  const db = getDb();
  return db.select().from(forexPolicyRates);
}

export async function upsertPolicyRate(
  currency: string,
  rate: number,
  status: "confirmado" | "estimado" | "manual",
  source: string
): Promise<void> {
  const db = getDb();
  await db
    .insert(forexPolicyRates)
    .values({ currency, rate, status, source, confirmedAt: new Date(), updatedAt: new Date() })
    .onConflictDoUpdate({
      target: forexPolicyRates.currency,
      set: { rate, status, source, updatedAt: new Date() },
    });
}

export async function getPolicyRate(currency: string): Promise<PolicyRate | null> {
  const db = getDb();
  const rows = await db.select().from(forexPolicyRates).where(eq(forexPolicyRates.currency, currency));
  return rows[0] ?? null;
}
