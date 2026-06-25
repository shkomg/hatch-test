import { sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";

export async function withTenant<TSchema extends Record<string, unknown>, TValue>(
  db: NodePgDatabase<TSchema>,
  operatorId: string,
  callback: (tx: NodePgDatabase<TSchema>) => Promise<TValue>,
): Promise<TValue> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.current_operator_id', ${operatorId}, true)`);
    return callback(tx);
  });
}
