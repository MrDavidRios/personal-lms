import { connect, constants as h2, type ClientHttp2Session } from "node:http2";
import { createPrivateKey, createSign } from "node:crypto";
import { z } from "zod";
import type { APNsEnvironment } from "../../src/db/schema";

export type PushResult =
	| { ok: true }
	| { ok: false; status: number; reason?: string };

const HOSTS: Record<APNsEnvironment, string> = {
	production: "https://api.push.apple.com",
	sandbox: "https://api.sandbox.push.apple.com",
};

// Apple rejects provider tokens older than 60 minutes and throttles refreshes
// more often than every 20 minutes, so reuse one token for 50 minutes.
const TOKEN_TTL_SECONDS = 50 * 60;

function requiredEnv(name: string): string {
	const value = process.env[name];
	if (!value) throw new Error(`missing env var ${name}`);
	return value;
}

let cachedToken: { value: string; issuedAt: number } | undefined;

export function parseAPNsAuthKey(value: string) {
	const normalized = value.replace(/\\n/g, "\n").trim();
	if (normalized.startsWith("-----BEGIN")) return createPrivateKey(normalized);

	// Also accept the Base64-only PKCS#8 body copied from inside a .p8 file.
	return createPrivateKey({
		key: Buffer.from(normalized, "base64"),
		format: "der",
		type: "pkcs8",
	});
}

// Provider token: ES256 JWT signed with the .p8 auth key. `dsaEncoding: "ieee-p1363"`
// makes the signature raw r||s, which is what JWS requires (not DER).
function providerToken(): string {
	const now = Math.floor(Date.now() / 1000);
	if (cachedToken && now - cachedToken.issuedAt < TOKEN_TTL_SECONDS) {
		return cachedToken.value;
	}

	const header = Buffer.from(
		JSON.stringify({ alg: "ES256", kid: requiredEnv("APNS_KEY_ID") }),
	).toString("base64url");
	const claims = Buffer.from(
		JSON.stringify({ iss: requiredEnv("APNS_TEAM_ID"), iat: now }),
	).toString("base64url");
	const signingInput = `${header}.${claims}`;

	const key = parseAPNsAuthKey(requiredEnv("APNS_AUTH_KEY"));
	const signature = createSign("SHA256")
		.update(signingInput)
		.sign({ key, dsaEncoding: "ieee-p1363" })
		.toString("base64url");

	const value = `${signingInput}.${signature}`;
	cachedToken = { value, issuedAt: now };
	return value;
}

export class APNsClient {
	private readonly sessions = new Map<APNsEnvironment, ClientHttp2Session>();
	private readonly topic = requiredEnv("APNS_BUNDLE_ID");

	private session(environment: APNsEnvironment): ClientHttp2Session {
		let session = this.sessions.get(environment);
		if (!session || session.closed || session.destroyed) {
			session = connect(HOSTS[environment]);
			session.on("error", () => this.sessions.delete(environment));
			this.sessions.set(environment, session);
		}
		return session;
	}

	send(
		environment: APNsEnvironment,
		deviceToken: string,
		alertTitle: string,
		alertBody: string,
	): Promise<PushResult> {
		const body = JSON.stringify({
			aps: { alert: { title: alertTitle, body: alertBody }, sound: "default" },
		});

		return new Promise((resolve) => {
			let req;
			try {
				req = this.session(environment).request({
					[h2.HTTP2_HEADER_METHOD]: "POST",
					[h2.HTTP2_HEADER_PATH]: `/3/device/${deviceToken}`,
					authorization: `bearer ${providerToken()}`,
					"apns-topic": this.topic,
					"apns-push-type": "alert",
					"apns-priority": "10",
					"content-type": "application/json",
				});
			} catch (err) {
				resolve({ ok: false, status: 0, reason: String(err) });
				return;
			}

			let status = 0;
			let responseBody = "";
			req.on("response", (headers) => {
				status = Number(headers[h2.HTTP2_HEADER_STATUS]);
			});
			req.setEncoding("utf8");
			req.on("data", (chunk: Buffer | string) => {
				responseBody += typeof chunk === "string" ? chunk : chunk.toString("utf8");
			});
			req.on("end", () => {
				if (status === 200) {
					resolve({ ok: true });
					return;
				}
				let reason: string | undefined;
				try {
					const parsed: unknown = JSON.parse(responseBody);
					const result = z.object({ reason: z.string() }).safeParse(parsed);
					if (result.success) reason = result.data.reason;
				} catch {
					// APNs sometimes returns an empty body; keep the status only.
				}
				resolve(reason === undefined ? { ok: false, status } : { ok: false, status, reason });
			});
			req.on("error", (err) =>
				resolve({ ok: false, status: 0, reason: err.message }),
			);

			req.end(body);
		});
	}

	close(): void {
		for (const session of this.sessions.values()) session.close();
		this.sessions.clear();
	}
}

// APNs says these mean the token will never work again.
export function isTokenDead(result: PushResult): boolean {
	return (
		!result.ok &&
		(result.status === 410 ||
			result.reason === "Unregistered" ||
			result.reason === "BadDeviceToken")
	);
}
