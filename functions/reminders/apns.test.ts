import { describe, expect, test } from "bun:test";
import { generateKeyPairSync } from "node:crypto";
import { parseAPNsAuthKey } from "./apns";

const { privateKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
const der = privateKey.export({ format: "der", type: "pkcs8" });
const pem = privateKey.export({ format: "pem", type: "pkcs8" });

function expectSameKey(value: string) {
	const parsed = parseAPNsAuthKey(value);
	expect(parsed.asymmetricKeyType).toBe("ec");
	expect(parsed.export({ format: "der", type: "pkcs8" })).toEqual(der);
}

describe("parseAPNsAuthKey", () => {
	test("accepts a PEM private key", () => {
		expectSameKey(pem);
	});

	test("accepts PEM newlines escaped for an environment variable", () => {
		expectSameKey(pem.replace(/\n/g, "\\n"));
	});

	test("accepts a Base64-encoded PKCS#8 private key", () => {
		expectSameKey(Buffer.from(der).toString("base64"));
	});
});
