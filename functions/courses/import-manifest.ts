import { z } from "zod";
import { assignmentKindSchema } from "@shared/schemas";

export type ParsedManifest = {
    title: string;
    description: string | null;
    sourceUrl: string | null;
    thumbnailUrl: string | null;
    topics: { title: string }[];
    readings: {
        title: string;
        description: string | null;
        resources: { label: string; url: string }[];
    }[];
    assignments: {
        title: string;
        kind: "lecture" | "homework" | "project" | "exam";
        description: string | null;
        resources: { label: string; url: string }[];
        topicIndex: number | null;
        readingIndexes: number[];
    }[];
};

const MAX_TITLE = 300;
const MAX_DESCRIPTION = 10_000;
const MAX_LINK = 2_000;
const MAX_TOPICS = 100;
const MAX_ASSIGNMENTS = 2_000;
const MAX_READINGS = 2_000;
const MAX_RESOURCES = 20;
const MAX_RESOURCE_LABEL = 100;

const isHttpUrl = (value: string): boolean => {
    try {
        const url = new URL(value);
        return url.protocol === "http:" || url.protocol === "https:";
    } catch {
        return false;
    }
};

const titleSchema = z.string().trim().min(1).max(MAX_TITLE);
const nullableTextSchema = (max: number) =>
    z.union([z.null(), z.string().trim().max(max)])
        .optional()
        .transform((value) => (value === undefined || value === null || value === "" ? null : value));
const nullableHttpUrlSchema = (max: number) =>
    nullableTextSchema(max).refine((value) => value === null || isHttpUrl(value));
const httpUrlSchema = (max: number) =>
    z.string().trim().min(1).max(max).refine(isHttpUrl);
const resourceSchema = z.object({
    label: z.string().trim().min(1).max(MAX_RESOURCE_LABEL),
    url: httpUrlSchema(MAX_LINK),
});

const rawManifestSchema = z.object({
    title: titleSchema,
    description: nullableTextSchema(MAX_DESCRIPTION),
    sourceUrl: nullableHttpUrlSchema(MAX_LINK),
    thumbnailUrl: nullableHttpUrlSchema(MAX_LINK),
    topics: z.array(z.object({ title: titleSchema })).max(MAX_TOPICS),
    readings: z.array(z.object({
        title: titleSchema,
        description: nullableTextSchema(MAX_DESCRIPTION),
        resources: z.array(resourceSchema).max(MAX_RESOURCES).optional().default([]),
    })).max(MAX_READINGS).optional().default([]),
    assignments: z.array(z.object({
        title: titleSchema,
        kind: assignmentKindSchema.exclude(["reading"]),
        description: nullableTextSchema(MAX_DESCRIPTION),
        resources: z.array(resourceSchema).max(MAX_RESOURCES).optional().default([]),
        topicIndex: z.number().int().min(0).nullable().optional().transform((value) => value ?? null),
        readingIndexes: z.array(z.number().int().min(0)).max(MAX_READINGS).optional().default([]),
    })).max(MAX_ASSIGNMENTS),
});

function errorMessage(issues: z.core.$ZodIssue[]): string {
    const issue = issues[0];
    if (!issue) return "bad manifest";
    const [root, index, field] = issue.path;
    if (root === undefined) return "bad manifest";
    if (root === "title") return "bad title";
    if (root === "description") return "bad description";
    if (root === "sourceUrl") return "bad sourceUrl";
    if (root === "thumbnailUrl") return "bad thumbnailUrl";
    if (root === "topics") {
        if (typeof index !== "number") return "bad topics";
        return "bad topic title";
    }
    if (root === "readings") {
        if (typeof index !== "number") return "bad readings";
        if (field === "title") return "bad reading title";
        if (field === "description") return "bad reading description";
        if (field === "resources") return "bad reading resources";
        return "bad readings";
    }
    if (root === "assignments") {
        if (typeof index !== "number") return "bad assignments";
        if (field === "title") return "bad assignment title";
        if (field === "kind") return "bad kind";
        if (field === "description") return "bad assignment description";
        if (field === "resources") return "bad resources";
        if (field === "topicIndex") return "bad topicIndex";
        if (field === "readingIndexes") return "bad readingIndexes";
        return "bad assignments";
    }
    return "bad manifest";
}

// Validates the manifest an OCW import sends. Unknown or malformed input is
// rejected as a whole: an import is one transaction, so half a course would be
// worse than a clear error.
export function parseImportManifest(value: unknown): ParsedManifest | { error: string } {
    const parsed = rawManifestSchema.safeParse(value);
    if (!parsed.success) return { error: errorMessage(parsed.error.issues) };
    const manifest = parsed.data;

    const seenTitles = new Set<string>();
    for (const topic of manifest.topics) {
        const key = topic.title.toLowerCase();
        if (seenTitles.has(key)) return { error: "duplicate topic title" };
        seenTitles.add(key);
    }

    const readings: ParsedManifest["readings"] = manifest.readings.map((reading) => ({
        title: reading.title,
        description: reading.description,
        resources: reading.resources,
    }));

    const assignments: ParsedManifest["assignments"] = [];
    for (const assignment of manifest.assignments) {
        const { topicIndex } = assignment;
        if (topicIndex !== null && topicIndex >= manifest.topics.length) {
            return { error: "bad topicIndex" };
        }

        const readingIndexes: number[] = [];
        const seenReadingIndexes = new Set<number>();
        for (const index of assignment.readingIndexes) {
            if (index >= readings.length) return { error: "bad readingIndexes" };
            if (seenReadingIndexes.has(index)) continue;
            seenReadingIndexes.add(index);
            readingIndexes.push(index);
        }

        assignments.push({
            title: assignment.title,
            kind: assignment.kind,
            description: assignment.description,
            resources: assignment.resources,
            topicIndex,
            readingIndexes,
        });
    }

    return {
        title: manifest.title,
        description: manifest.description,
        sourceUrl: manifest.sourceUrl,
        thumbnailUrl: manifest.thumbnailUrl,
        topics: manifest.topics,
        readings,
        assignments,
    };
}
