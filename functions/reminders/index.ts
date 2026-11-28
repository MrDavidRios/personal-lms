import { Pool, type PoolClient } from "pg";
import { attachDatabasePool } from "@neon/functions";
import { parseTriggerDelivery } from "@neon/functions/triggers";
import { APNsClient, isTokenDead } from "./apns";
import { APNsEnvironment } from "../types";

const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 5 });
attachDatabasePool(pool);

// TODO: improve w/ types directly from DB w/ ORM (e.g. Drizzle)
type DueRow = {
	reminder_internal_id: string;
	reminder_id: string;
	assignment_title: string;
	device_internal_id: string | null;
	token: string | null;
	environment: APNsEnvironment | null;
};

type DeviceTarget = {
	internalId: string;
	token: string;
	environment: APNsEnvironment;
};

type ReminderGroup = {
	internalId: string; // DB key used for updates
	id: string;           // public id, used for logging/grouping
	title: string;
	devices: DeviceTarget[];
};

type DispatchOutcome = {
	delivered: string[];
	undelivered: string[];
	deadDeviceIds: string[];
};

type RunSummary = {
	sent: number;
	retryLater: number;
	invalidatedDevices: number;
};

type AuthResult =
	| { ok: true; invocationId: string }
	| { ok: false; response: Response };

export default async function handler(request: Request): Promise<Response> {
	const auth = await authenticateTrigger(request);
	if (!auth.ok) return auth.response;

	try {
		const summary = await runReminderSweep(auth.invocationId);
		return Response.json({ invocationId: auth.invocationId, ...summary });
	} catch (err) {
		console.error("reminder run failed", { invocationId: auth.invocationId, err });
		return new Response("internal error", { status: 500 });
	}
}

// --- Orchestration ---

async function runReminderSweep(invocationId: string): Promise<RunSummary> {
	const apnsClient = new APNsClient();
	try {
		return await withTransaction(async (db) => {
			const reminders = await loadDueReminders(db);
			if (reminders.length === 0) {
				console.log("no reminders due", { invocationId });
				return { sent: 0, retryLater: 0, invalidatedDevices: 0 };
			}

			console.log("deploying notifications", { invocationId, count: reminders.length });
			const outcome = await notifyDevices(reminders, apnsClient, invocationId);
			await recordOutcomes(db, reminders, outcome);

			return {
				sent: outcome.delivered.length,
				retryLater: outcome.undelivered.length,
				invalidatedDevices: outcome.deadDeviceIds.length,
			};
		});
	} finally {
		apnsClient.close();
	}
}

// --- Trigger auth ---

async function authenticateTrigger(request: Request): Promise<AuthResult> {
	// Rejects anything that isn't a Neon trigger delivery, since the URL is public.
	const parsed = await parseTriggerDelivery(request);
	if (!parsed.ok) {
		const status = parsed.error === "invalid_body" ? 400 : 401;
		return { ok: false, response: new Response(parsed.error, { status }) };
	}
	if (parsed.invocation.type !== "schedule") {
		return { ok: false, response: new Response("unsupported trigger type", { status: 400 }) };
	}
	return { ok: true, invocationId: parsed.invocation.invocationId };
}

// --- Database helpers ---

async function withTransaction<T>(fn: (db: PoolClient) => Promise<T>): Promise<T> {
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

async function loadDueReminders(db: PoolClient): Promise<ReminderGroup[]> {
	// One row per (due reminder, active device). Lock only the reminder rows so
	// an overlapping tick skips reminders this one is handling.
	const { rows } = await db.query<DueRow>(
		`SELECT r.internal_id AS reminder_internal_id,
		        r.id AS reminder_id,
		        a.title AS assignment_title,
		        d.internal_id AS device_internal_id,
		        d.token,
		        d.environment
		   FROM reminders r
		   JOIN assignments a ON a.internal_id = r.assignment_internal_id
		   LEFT JOIN device_tokens d
		          ON d.user_internal_id = r.user_internal_id
		         AND d.invalidated_at IS NULL
		  WHERE r.status = 'pending'
		    AND r.fire_at <= now()
		  ORDER BY r.fire_at, r.internal_id
		    FOR UPDATE OF r SKIP LOCKED`,
	);

	return groupRowsByReminder(rows);
}

function groupRowsByReminder(rows: DueRow[]): ReminderGroup[] {
	const reminders = new Map<string, ReminderGroup>();
	for (const row of rows) {
		let reminder = reminders.get(row.reminder_id);
		if (!reminder) {
			reminder = {
				internalId: row.reminder_internal_id,
				id: row.reminder_id,
				title: row.assignment_title,
				devices: [],
			};
			reminders.set(row.reminder_id, reminder);
		}
		const device = toDeviceTarget(row);
		if (device) reminder.devices.push(device);
	}
	return [...reminders.values()];
}

// Returns null for the LEFT JOIN row of a reminder with no active devices.
function toDeviceTarget(row: DueRow): DeviceTarget | null {
	if (!row.device_internal_id || !row.token || !row.environment) return null;
	return {
		internalId: row.device_internal_id,
		token: row.token,
		environment: row.environment,
	};
}

async function recordOutcomes(
	db: PoolClient,
	reminders: ReminderGroup[],
	outcome: DispatchOutcome,
): Promise<void> {
	if (outcome.deadDeviceIds.length > 0) {
		await db.query(
			`UPDATE device_tokens
			    SET invalidated_at = now()
			  WHERE internal_id = ANY($1::bigint[])`,
			[outcome.deadDeviceIds],
		);
	}

	// Every due reminder counts an attempt; only delivered ones leave 'pending'.
	await db.query(
		`UPDATE reminders
		    SET attempts = attempts + 1,
		        status = CASE WHEN internal_id = ANY($2::bigint[]) THEN 'sent' ELSE status END
		  WHERE internal_id = ANY($1::bigint[])`,
		[reminders.map((r) => r.internalId), outcome.delivered],
	);
}

// --- APNs dispatch ---

async function notifyDevices(
	reminders: ReminderGroup[],
	apns: APNsClient,
	invocationId: string,
): Promise<DispatchOutcome> {
	const outcome: DispatchOutcome = { delivered: [], undelivered: [], deadDeviceIds: [] };

	for (const reminder of reminders) {
		// No active devices: nothing can be delivered, so there is nothing to retry.
		if (reminder.devices.length === 0) {
			outcome.delivered.push(reminder.internalId);
			continue;
		}
		const result = await notifyOneReminder(reminder, apns, invocationId);
		outcome.deadDeviceIds.push(...result.deadDeviceIds);
		(result.delivered ? outcome.delivered : outcome.undelivered).push(reminder.internalId);
	}
	return outcome;
}

async function notifyOneReminder(
	reminder: ReminderGroup,
	apns: APNsClient,
	invocationId: string,
): Promise<{ delivered: boolean; deadDeviceIds: string[] }> {
	let delivered = false;
	const deadDeviceIds: string[] = [];

	for (const device of reminder.devices) {
		const result = await apns.send(
			device.environment,
			device.token,
			"Assignment reminder",
			reminder.title,
		);
		if (result.ok) {
			delivered = true;
		} else if (isTokenDead(result)) {
			deadDeviceIds.push(device.internalId);
		} else {
			console.error("APNs send failed", {
				invocationId,
				reminderId: reminder.id,
				status: result.status,
				reason: result.reason,
			});
		}
	}
	return { delivered, deadDeviceIds };
}
