import { afterEach, describe, expect, test } from "bun:test";
import { Hono } from "hono";
import { corsMiddleware } from "./utils";

const saved = process.env["CORS_ORIGINS"];
afterEach(() => {
    if (saved === undefined) delete process.env["CORS_ORIGINS"];
    else process.env["CORS_ORIGINS"] = saved;
});

function preflight(origin: string) {
    const app = new Hono();
    app.use("*", corsMiddleware());
    app.patch("/x", (c) => c.json({ ok: true }));
    return app.request("/x", {
        method: "OPTIONS",
        headers: {
            Origin: origin,
            "Access-Control-Request-Method": "PATCH",
            "Access-Control-Request-Headers": "content-type",
        },
    });
}

describe("corsMiddleware", () => {
    test("allows the local Vite dev server by default", async () => {
        delete process.env["CORS_ORIGINS"];
        const res = await preflight("http://localhost:5173");
        expect(res.headers.get("access-control-allow-origin")).toBe("http://localhost:5173");
        expect(res.headers.get("access-control-allow-methods")).toContain("PATCH");
    });

    test("does not allow an unlisted origin", async () => {
        delete process.env["CORS_ORIGINS"];
        const res = await preflight("https://evil.example");
        expect(res.headers.get("access-control-allow-origin")).not.toBe("https://evil.example");
    });

    test("reads a comma-separated allow-list from CORS_ORIGINS", async () => {
        process.env["CORS_ORIGINS"] = "https://a.example, https://b.example";
        const res = await preflight("https://b.example");
        expect(res.headers.get("access-control-allow-origin")).toBe("https://b.example");
    });
});
