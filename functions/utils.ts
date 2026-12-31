import type { Pool, PoolClient } from "pg";
import type { Database, Tx } from "../src";
import { users } from "../src/db/schema";
import { eq, sql } from "drizzle-orm";
import { cors } from "hono/cors";
import { z } from "zod";

export async function withTransaction<T>(pool: Pool, fn: (db: PoolClient) => Promise<T>): Promise<T> {
    const db = await pool.connect();
    try {
        await db.query("BEGIN");
        const result = await fn(db);
        await db.query("COMMIT");
        return result;
    } catch (err) {
        await db.query("ROLLBACK").catch(() => { });
        throw err;
    } finally {
        db.release();
    }
}

export async function resolveUser(
    db: Database | Tx,
    username: unknown,
): Promise<bigint | null> {
    // Usernames are stored with whatever casing was used at sign-up, so both
    // sides of the comparison have to be lowercased here.
    const name = typeof username === "string" ? username.trim().toLowerCase() : "";
    if (!name) return null;

    const [row] = await db
        .select({ internalId: users.internalId })
        .from(users)
        .where(eq(sql`lower(${users.username})`, name));

    return row?.internalId ?? null;
}


export function isUuid(value: string): boolean {
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

// Browser clients call these functions directly. Allowed origins come from the
// CORS_ORIGINS env var (comma-separated); the default is the local Vite dev server.
export function corsMiddleware() {
    const origins = (process.env["CORS_ORIGINS"] ?? "http://localhost:5173")
        .split(",")
        .map((o) => o.trim())
        .filter(Boolean);
    return cors({ origin: origins });
}

// Safely narrows untrusted JSON into a string-keyed record.
export function asRecord(value: unknown): Record<string, unknown> {
    const parsed = z.record(z.string(), z.unknown()).safeParse(value);
    return parsed.success ? parsed.data : {};
}
