import { Hono } from "hono";
import { Pool } from "pg";
import { attachDatabasePool } from "@neon/functions";
import type { APNsEnvironment } from "../../src/db/schema";
import { asRecord } from "../utils";
import { z } from "zod";

const pool = new Pool({ connectionString: process.env["DATABASE_URL"], max: 5 });
attachDatabasePool(pool);

const RegisterDeviceBodySchema = z.object({
    username: z.unknown(),
    token: z.string().regex(/^[0-9a-f]{64}$/i),
    environment: z.enum(["sandbox", "production"]),
});

const app = new Hono();

// POST /device-tokens
app.post("/device-tokens", async (c) => {
    const raw: unknown = await c.req.json().catch(() => null);
    if (raw === null || typeof raw !== "object") {
        return c.json({ error: "invalid json" }, 400);
    }
    const body = asRecord(raw);

    const parsedToken = RegisterDeviceBodySchema.shape.token.safeParse(body["token"]);
    if (!parsedToken.success) {
        return c.json({ error: "bad token" }, 400);
    }
    const parsedEnvironment = RegisterDeviceBodySchema.shape.environment.safeParse(body["environment"]);
    if (!parsedEnvironment.success) {
        return c.json({ error: "bad environment" }, 400);
    }
    const token = parsedToken.data;
    const environment: APNsEnvironment = parsedEnvironment.data;

    const userInternalId = await resolveUser(body["username"]);
    if (!userInternalId) {
        return c.json({ error: "unknown user" }, 404);
    }

    // Upsert: tokens change on reinstall / re-registration, and a fresh
    // registration revives a token APNs previously reported as dead.
    await pool.query(
        `INSERT INTO device_tokens (user_internal_id, token, environment)
		 VALUES ($1, $2, $3)
		 ON CONFLICT (token)
		 DO UPDATE SET user_internal_id = EXCLUDED.user_internal_id,
		               environment      = EXCLUDED.environment,
		               invalidated_at   = NULL`,
        [userInternalId, token.toLowerCase(), environment],
    );

    return c.json({ ok: true }, 201);
});

app.onError((err, c) => {
    console.error("register device failed", err);
    return c.json({ error: "internal error" }, 500);
});

// TEMPORARY: username is the identity, 1:1 with users.internal_id.
async function resolveUser(username: unknown): Promise<string | null> {
    if (typeof username !== "string" || !username.trim()) return null;

    const { rows } = await pool.query<{ internal_id: string }>(
        `SELECT internal_id
		   FROM users
		  WHERE lower(username) = lower($1)`,
        [username.trim()],
    );
    return rows[0]?.internal_id ?? null;
}

export default app;
