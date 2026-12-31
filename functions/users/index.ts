import { Hono } from "hono";
import { Pool } from "pg";
import { attachDatabasePool } from "@neon/functions";
import { asRecord, corsMiddleware } from "../utils";
import { usernameSchema } from "@shared/schemas";

const pool = new Pool({ connectionString: process.env["DATABASE_URL"], max: 5 });
attachDatabasePool(pool);

const app = new Hono();
app.use("*", corsMiddleware());

// GET /users?username=foo -> 200 if exists, 404 if not
app.get("/users", async (c) => {
    const userInternalId = await resolveUser(c.req.query("username"));
    return userInternalId
        ? c.json({ ok: true }, 200)
        : c.json({ error: "unknown user" }, 404);
});

// POST /users { "username": "foo" } -> 201 if created, 200 if already existed
app.post("/users", async (c) => {
    const body = asRecord(await c.req.json().catch(() => null));
    const parsedUsername = usernameSchema.safeParse(body["username"]);
    if (!parsedUsername.success) return c.json({ error: "bad username" }, 400);
    const username = parsedUsername.data;

    const { rows } = await pool.query<{ internal_id: string }>(
        `INSERT INTO users (username)
		 VALUES ($1)
		 ON CONFLICT (username) DO NOTHING
		 RETURNING internal_id`,
        [username],
    );
    return c.json({ ok: true, created: rows.length > 0 }, rows.length > 0 ? 201 : 200);
});

app.onError((err, c) => {
    console.error("users function failed", err);
    return c.json({ error: "internal error" }, 500);
});

// TEMPORARY: username is the identity, 1:1 with users.internal_id
async function resolveUser(username: unknown): Promise<string | null> {
    if (typeof username !== "string" || !username.trim()) return null;
    const { rows } = await pool.query<{ internal_id: string }>(
        `SELECT internal_id FROM users WHERE lower(username) = lower($1)`,
        [username.trim()],
    );
    return rows[0]?.internal_id ?? null;
}

export default app;
