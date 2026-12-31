// Applies every unapplied file in src/db/migrations, in filename order.
//
// `neon deploy` only ships function bundles, so schema changes have to be
// applied separately: `bun run db:migrate`.
//
// Bookkeeping lives in `schema_migrations` (name + sha256 of the file). A file
// that was applied with different contents is an error: migrations are
// append-only, edit a new file instead.
//
// The .sql files are written to be idempotent (CREATE ... IF NOT EXISTS,
// ADD COLUMN IF NOT EXISTS) so a database that was migrated by hand before
// this runner existed converges on a plain run. Each migration still runs in
// one transaction, together with its bookkeeping row.

import "dotenv/config";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { Pool, type PoolClient } from "pg";

const DIR = path.resolve(import.meta.dirname, "../src/db/migrations");
const url = process.env["DATABASE_URL_UNPOOLED"] ?? process.env["DATABASE_URL"];
if (!url) {
    console.error("DATABASE_URL (or DATABASE_URL_UNPOOLED) is not set");
    process.exit(1);
}

// Migrations own no transaction control; the runner provides it.
const stripTransactionControl = (sql: string) =>
    sql.replace(/^\s*(BEGIN|COMMIT|ROLLBACK)\s*;\s*$/gim, "").trim();

const checksum = (sql: string) => createHash("sha256").update(sql).digest("hex");

async function applied(db: PoolClient): Promise<Map<string, string>> {
    await db.query(`
        CREATE TABLE IF NOT EXISTS schema_migrations (
            name       text        PRIMARY KEY,
            checksum   text        NOT NULL,
            applied_at timestamptz NOT NULL DEFAULT now()
        )
    `);
    const { rows } = await db.query<{ name: string; checksum: string }>(
        "SELECT name, checksum FROM schema_migrations",
    );
    return new Map(rows.map((r) => [r.name, r.checksum]));
}

const pool = new Pool({ connectionString: url, max: 1 });
const db = await pool.connect();

try {
    const done = await applied(db);
    const files = readdirSync(DIR).filter((f) => f.endsWith(".sql")).sort();
    if (!files.length) console.log("no migrations found in", DIR);

    let ran = 0;
    for (const file of files) {
        const sql = stripTransactionControl(readFileSync(path.join(DIR, file), "utf8"));
        const hash = checksum(sql);

        const previous = done.get(file);
        if (previous !== undefined) {
            if (previous !== hash) {
                throw new Error(`${file} changed after it was applied; add a new migration instead`);
            }
            continue;
        }

        process.stdout.write(`applying ${file} ... `);
        await db.query("BEGIN");
        try {
            await db.query(sql);
            await db.query("INSERT INTO schema_migrations (name, checksum) VALUES ($1, $2)", [file, hash]);
            await db.query("COMMIT");
            console.log("ok");
            ran++;
        } catch (err) {
            await db.query("ROLLBACK").catch(() => { });
            throw new Error(`${file} failed: ${err instanceof Error ? err.message : String(err)}`, { cause: err });
        }
    }

    console.log(ran ? `applied ${ran} migration(s)` : "already up to date");
} finally {
    db.release();
    await pool.end();
}
