import { drizzle } from "drizzle-orm/node-postgres";
import type { Pool } from "pg";

export function createDb(pool: Pool) {
    return drizzle({ client: pool });
}

export type Database = ReturnType<typeof createDb>;
export type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];
