import { Pool } from "pg";
import { attachDatabasePool } from "@neon/functions";
import { parseTriggerDelivery } from "@neon/functions/triggers";
import { and, eq, inArray, isNull, lte, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { APNsClient, isTokenDead } from "./apns";
import {
	assignments,
	deviceTokens,
	reminders,
	type APNsEnvironment,
	type Assignment,
	type AssignmentKind,
	type DeviceToken,
	type Reminder,
} from "../../src/db/schema";
import type { Tx } from "../../src";
import { notificationTitle } from "./notification";

const pool = new Pool({ connectionString: process.env["DATABASE_URL"], max: 5 });
attachDatabasePool(pool);
const db = drizzle({ client: pool });

type DueRow = {
	reminderInternalId: Reminder["internalId"];
	reminderId: Reminder["id"];
	assignmentTitle: Assignment["title"];
	assignmentKind: AssignmentKind;
	deviceInternalId: DeviceToken["internalId"] | null;
	token: DeviceToken["token"] | null;
	environment: APNsEnvironment | null;
};

type DeviceTarget = Pick<DeviceToken, "internalId" | "token" | "environment">;

type ReminderGroup = {
	internalId: Reminder["internalId"]; // DB key used for updates
	id: Reminder["id"];                 // public id, used for logging/grouping
	title: string;                      // assignment title, sent as the alert body
	kind: AssignmentKind;               // decides the alert title
	devices: DeviceTarget[];
};

type DispatchOutcome = {
	delivered: Reminder["internalId"][];
	retryLater: Reminder["internalId"][];
	skipped: Reminder["internalId"][]; // no active devices: nothing to send, don't retry
	deadDeviceIds: DeviceToken["internalId"][];
};

type RunSummary = {
	sent: number;
	retryLater: number;
	skipped: number;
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
		return await db.transaction(async (tx) => {
			const due = await loadDueReminders(tx);
			if (due.length === 0) {
				console.log("no reminders due", { invocationId });
				return { sent: 0, retryLater: 0, skipped: 0, invalidatedDevices: 0 };
			}

			console.log("deploying notifications", { invocationId, count: due.length });
			const outcome = await notifyDevices(due, apnsClient, invocationId);
			await recordOutcomes(tx, outcome);

			return {
				sent: outcome.delivered.length,
				retryLater: outcome.retryLater.length,
				skipped: outcome.skipped.length,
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

async function loadDueReminders(tx: Tx): Promise<ReminderGroup[]> {
	// One row per (due reminder, active device). Lock only the reminder rows so
	// an overlapping tick skips reminders this one is handling.
	const rows = await tx
		.select({
			reminderInternalId: reminders.internalId,
			reminderId: reminders.id,
			assignmentTitle: assignments.title,
			assignmentKind: assignments.kind,
			deviceInternalId: deviceTokens.internalId,
			token: deviceTokens.token,
			environment: deviceTokens.environment,
		})
		.from(reminders)
		.innerJoin(assignments, eq(assignments.internalId, reminders.assignmentInternalId))
		.leftJoin(
			deviceTokens,
			and(
				eq(deviceTokens.userInternalId, reminders.userInternalId),
				isNull(deviceTokens.invalidatedAt),
			),
		)
		.where(and(
			eq(reminders.status, "pending"),
			eq(assignments.hidden, false),
			eq(assignments.extra, false),
			lte(reminders.fireAt, new Date()),
		))
		.orderBy(reminders.fireAt, reminders.internalId)
		.for("update", { of: reminders, skipLocked: true });

	return groupRowsByReminder(rows);
}

function groupRowsByReminder(rows: DueRow[]): ReminderGroup[] {
	const groups = new Map<string, ReminderGroup>();
	for (const row of rows) {
		let reminder = groups.get(row.reminderId);
		if (!reminder) {
			reminder = {
				internalId: row.reminderInternalId,
				id: row.reminderId,
				title: row.assignmentTitle,
				kind: row.assignmentKind,
				devices: [],
			};
			groups.set(row.reminderId, reminder);
		}
		const device = toDeviceTarget(row);
		if (device) reminder.devices.push(device);
	}
	return [...groups.values()];
}

// Returns null for the LEFT JOIN row of a reminder with no active devices.
function toDeviceTarget(row: DueRow): DeviceTarget | null {
	if (!row.deviceInternalId || !row.token || !row.environment) return null;
	return {
		internalId: row.deviceInternalId,
		token: row.token,
		environment: row.environment,
	};
}

async function recordOutcomes(
	tx: Tx,
	outcome: DispatchOutcome,
): Promise<void> {
	if (outcome.deadDeviceIds.length > 0) {
		await tx
			.update(deviceTokens)
			.set({ invalidatedAt: new Date() })
			.where(inArray(deviceTokens.internalId, outcome.deadDeviceIds));
	}

	const attempted = [...outcome.delivered, ...outcome.retryLater];
	if (attempted.length > 0) {
		await tx
			.update(reminders)
			.set({ attempts: sql`${reminders.attempts} + 1` })
			.where(inArray(reminders.internalId, attempted));
	}

	if (outcome.delivered.length > 0) {
		await tx
			.update(reminders)
			.set({ status: "sent" })
			.where(inArray(reminders.internalId, outcome.delivered));
	}

	if (outcome.skipped.length > 0) {
		await tx
			.update(reminders)
			.set({ status: "cancelled" })
			.where(inArray(reminders.internalId, outcome.skipped));
	}
}

// --- APNs dispatch ---

async function notifyDevices(
	remindersDue: ReminderGroup[],
	apns: APNsClient,
	invocationId: string,
): Promise<DispatchOutcome> {
	const outcome: DispatchOutcome = { delivered: [], retryLater: [], skipped: [], deadDeviceIds: [] };

	for (const reminder of remindersDue) {
		if (reminder.devices.length === 0) {
			outcome.skipped.push(reminder.internalId);
			continue;
		}
		const result = await notifyOneReminder(reminder, apns, invocationId);
		outcome.deadDeviceIds.push(...result.deadDeviceIds);
		(result.delivered ? outcome.delivered : outcome.retryLater).push(reminder.internalId);
	}
	return outcome;
}

async function notifyOneReminder(
	reminder: ReminderGroup,
	apns: APNsClient,
	invocationId: string,
): Promise<{ delivered: boolean; deadDeviceIds: DeviceToken["internalId"][] }> {
	let delivered = false;
	const deadDeviceIds: DeviceToken["internalId"][] = [];

	for (const device of reminder.devices) {
		const result = await apns.send(
			device.environment,
			device.token,
			notificationTitle(reminder.kind),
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
