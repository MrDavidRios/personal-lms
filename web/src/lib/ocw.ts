import { strFromU8, unzipSync } from "fflate";
import { z } from "zod";
import type {
  AssignmentKind,
  OcwImportAssignment,
  OcwImportManifest,
  OcwImportReading,
} from "@shared/model";

export type OcwImportPreview = {
  manifest: OcwImportManifest;
  warnings: string[];
};

// Section pages in the order the OCW course site shows them. Sections not
// listed here follow alphabetically, then video galleries.
const SECTION_ORDER = [
  "syllabus",
  "calendar",
  "lecture-notes",
  "readings",
  "labs",
  "assignments",
  "exams",
  "tools",
];

// OCW publishes resources by type rather than by kind. Lecture videos and
// lecture notes are lectures; the textbook readings page is a reading;
// problem sets and exams are homework; labs are projects.
const KIND_BY_RESOURCE_TYPE: Record<string, AssignmentKind> = {
  "Lecture Videos": "lecture",
  "Lecture Notes": "lecture",
  Readings: "reading",
  "Problem Sets": "homework",
  "Laboratory Assignments": "project",
  Exams: "homework",
};

const OCW_ORIGIN = "https://ocw.mit.edu";

const RawResourceSchema = z.object({
  title: z.unknown().optional(),
  description: z.unknown().optional(),
  learning_resource_types: z.unknown().optional(),
});

const RawPageSchema = z.object({
  title: z.unknown().optional(),
  content: z.unknown().optional(),
});

const RawRootSchema = z.object({
  course_title: z.unknown().optional(),
  primary_course_number: z.unknown().optional(),
  course_description: z.unknown().optional(),
  site_url_path: z.unknown().optional(),
  image_src: z.unknown().optional(),
});

const text = (value: unknown): string => (typeof value === "string" ? value.trim() : "");

// Links to resource pages look like "../../resources/hw1/index.html" in the
// ZIP's HTML fragments. Capture the slug in document order.
function resourceSlugs(html: string): string[] {
  const slugs: string[] = [];
  const pattern = /href=["'][^"']*resources\/([^/"']+)\/index\.html["']/g;
  for (const match of html.matchAll(pattern)) {
    const slug = match[1];
    if (slug !== undefined) slugs.push(slug);
  }
  return slugs;
}

// Video galleries repeat the same resources as cards ("video-link") and also
// mention some in prose. Prefer the cards, which are the gallery's own order.
function videoCardSlugs(html: string): string[] {
  const slugs: string[] = [];
  const pattern = /class=["'][^"']*\bvideo-link\b[^"']*["'][^>]*href=["'][^"']*resources\/([^/"']+)\/index\.html["']/g;
  for (const match of html.matchAll(pattern)) {
    const slug = match[1];
    if (slug !== undefined) slugs.push(slug);
  }
  return slugs.length ? slugs : resourceSlugs(html);
}

function cleanDescription(value: unknown): string | null {
  const description = text(value).replace(/\s+/g, " ");
  if (!description) return null;
  return description.length > 1000 ? `${description.slice(0, 997)}…` : description;
}

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  rsquo: "’",
  lsquo: "‘",
  ldquo: "“",
  rdquo: "”",
  ndash: "–",
  mdash: "—",
  hellip: "…",
};

function decodeEntities(value: string): string {
  return value.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, code: string) => {
    if (code[0] === "#") {
      const hex = code[1]?.toLowerCase() === "x";
      const codePoint = Number.parseInt(code.slice(hex ? 2 : 1), hex ? 16 : 10);
      return Number.isFinite(codePoint) ? String.fromCodePoint(codePoint) : match;
    }
    return NAMED_ENTITIES[code.toLowerCase()] ?? match;
  });
}

function htmlText(html: string): string {
  return decodeEntities(html.replace(/<br\s*\/?>/gi, " ").replace(/<[^>]*>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
}

type ReadingTableRow = { session: string; topic: string; reading: string };

// Table rows only name a textbook chapter. The Readings page intro usually
// links the required textbook PDF, which is the best reading link we have.
function textbookPdfLink(html: string, baseUrl: string): string | null {
  for (const match of html.matchAll(/<a\b[^>]*\bhref=["']([^"']+)["'][^>]*>/gi)) {
    const rawHref = match[1];
    if (rawHref === undefined) continue;
    const href = decodeEntities(rawHref).trim();
    if (!/\.pdf(?:[?#].*)?$/i.test(href)) continue;
    try {
      return new URL(href, baseUrl).toString();
    } catch {
      continue;
    }
  }
  return null;
}

// The Readings page often holds a session table (SES # / TOPICS / READINGS)
// instead of linked resources. Each L# row points at that lecture's material,
// which is the only lecture/reading association OCW exports.
function parseReadingsTable(html: string): ReadingTableRow[] {
  const rows: ReadingTableRow[] = [];
  for (const row of html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const rowHtml = row[1];
    if (rowHtml === undefined) continue;
    const cells = [...rowHtml.matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((cell) =>
      htmlText(cell[1] ?? ""),
    );
    if (cells.length < 3) continue;
    const [session, topic, reading] = cells;
    if (session === undefined || topic === undefined || reading === undefined) continue;
    if (!/^[A-Za-z]+\d+[A-Za-z0-9]*$/.test(session)) continue;
    if (!reading) continue;
    rows.push({ session, topic, reading });
  }
  return rows;
}

// Reads the ZIP MIT OpenCourseWare serves from a course's "Download course"
// link. Every section and resource ships a data.json, so no HTML scraping (and
// no per-resource network requests) is needed.
export function parseOcwZip(zip: Uint8Array): OcwImportPreview {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(zip, {
      filter: (file) => /(^|\/)data\.json$/.test(file.name),
    });
  } catch {
    throw new Error("Could not read that file. Choose the ZIP downloaded from MIT OpenCourseWare.");
  }

  const json = (path: string): unknown => {
    const data = files[path];
    if (!data) return null;
    try {
      return JSON.parse(strFromU8(data));
    } catch {
      return null;
    }
  };

  const rawRoot = json("data.json");
  const parsedRoot = RawRootSchema.safeParse(rawRoot);
  const root = parsedRoot.success ? parsedRoot.data : null;
  const siteUrlPath = text(root?.site_url_path).replace(/^\/+|\/+$/g, "");
  const courseTitle = text(root?.course_title);
  if (!root || !siteUrlPath || !courseTitle) {
    throw new Error("This ZIP doesn't look like an MIT OpenCourseWare course export.");
  }

  const sourceUrl = `${OCW_ORIGIN}/${siteUrlPath}`;
  const resourceLink = (slug: string) => `${sourceUrl}/resources/${slug}/`;
  const courseNumber = text(root.primary_course_number);
  const title = [courseNumber, courseTitle].filter(Boolean).join(" ");
  const description = text(root.course_description) || null;
  const imageSrc = text(root.image_src);
  let thumbnailUrl: string | null = null;
  if (imageSrc) {
    try {
      const url = new URL(imageSrc, `${OCW_ORIGIN}/`);
      if (url.protocol === "https:" || url.protocol === "http:") thumbnailUrl = url.toString();
    } catch {
      // Missing or malformed course image: import without a thumbnail.
    }
  }

  const paths = Object.keys(files);
  const pageSlugs: string[] = [];
  const gallerySlugs: string[] = [];
  for (const path of paths) {
    const page = /^pages\/([^/]+)\/data\.json$/.exec(path);
    if (page?.[1] !== undefined) pageSlugs.push(page[1]);
    const gallery = /^video_galleries\/([^/]+)\/data\.json$/.exec(path);
    if (gallery?.[1] !== undefined) gallerySlugs.push(gallery[1]);
  }
  const orderIndex = (slug: string) => {
    const index = SECTION_ORDER.indexOf(slug);
    return index === -1 ? SECTION_ORDER.length : index;
  };
  pageSlugs.sort((a, b) => orderIndex(a) - orderIndex(b) || a.localeCompare(b));
  gallerySlugs.sort();

  type Section = { title: string; slugs: string[]; key: string };
  const sections: Section[] = [];

  for (const slug of pageSlugs) {
    const parsedPage = RawPageSchema.safeParse(json(`pages/${slug}/data.json`));
    const page = parsedPage.success ? parsedPage.data : null;
    const slugs = resourceSlugs(typeof page?.content === "string" ? page.content : "");
    if (!slugs.length) continue;
    sections.push({ title: text(page?.title) || slug, slugs, key: slug });
  }
  // Keep the gallery's lectures adjacent to the lecture notes page, before
  // assignments and exams, without turning section names into topics.
  const lectureNotes = sections.find((section) => section.key === "lecture-notes");
  for (const slug of gallerySlugs) {
    const parsedPage = RawPageSchema.safeParse(json(`video_galleries/${slug}/data.json`));
    const page = parsedPage.success ? parsedPage.data : null;
    const slugs = videoCardSlugs(typeof page?.content === "string" ? page.content : "");
    if (!slugs.length) continue;
    if (lectureNotes) {
      lectureNotes.slugs.push(...slugs);
    } else {
      sections.push({ title: text(page?.title) || slug, slugs, key: `video_galleries/${slug}` });
    }
  }

  const assignments: OcwImportAssignment[] = [];
  const readings: OcwImportReading[] = [];
  const readingIndexByTitle = new Map<string, number>();
  const addReading = (reading: OcwImportReading): number => {
    const key = reading.title.replace(/\s+/g, " ").trim().toLowerCase();
    const existing = readingIndexByTitle.get(key);
    if (existing !== undefined) return existing;
    const index = readings.length;
    readings.push(reading);
    readingIndexByTitle.set(key, index);
    return index;
  };
  const seenResources = new Set<string>();
  let missing = 0;
  let unknownTypes = 0;

  for (const section of sections) {
    const items: OcwImportAssignment[] = [];

    for (const slug of section.slugs) {
      if (seenResources.has(slug)) continue;
      seenResources.add(slug);

      const parsedResource = RawResourceSchema.safeParse(json(`resources/${slug}/data.json`));
      const resource = parsedResource.success ? parsedResource.data : null;
      if (!resource) {
        missing += 1;
        continue;
      }

      const types = Array.isArray(resource.learning_resource_types)
        ? resource.learning_resource_types.filter((type): type is string => typeof type === "string")
        : [];
      let kind: AssignmentKind | undefined;
      for (const type of types) {
        kind = KIND_BY_RESOURCE_TYPE[type];
        if (kind) break;
      }
      if (!kind) {
        kind = "reading";
        unknownTypes += 1;
      }

      const title = text(resource.title) || slug;
      const description = cleanDescription(resource.description);
      const link = resourceLink(slug);
      if (kind === "reading") {
        addReading({ title, description, link });
        continue;
      }

      items.push({
        title,
        kind,
        description,
        link,
        topicIndex: null,
        readingIndexes: [],
      });
    }

    if (items.length) assignments.push(...items);
  }

  // The Readings page table is prose rather than resources. Create one
  // reading per distinct chapter and attach L# rows to the lecture resources
  // whose titles say "Lecture N". Recitation rows (R#) stay unlinked.
  const parsedReadingPage = RawPageSchema.safeParse(json("pages/readings/data.json"));
  const readingPage = parsedReadingPage.success ? parsedReadingPage.data : null;
  const readingHtml = typeof readingPage?.content === "string" ? readingPage.content : "";
  const tableRows = parseReadingsTable(readingHtml);
  const textbookLink = textbookPdfLink(readingHtml, `${sourceUrl}/`);
  const lectureReadings = new Map<number, Set<number>>();
  for (const row of tableRows) {
    const readingIndex = addReading({ title: row.reading, description: null, link: textbookLink });
    const match = /^L(\d+)/i.exec(row.session);
    if (!match) continue;
    const lectureNumber = Number(match[1]);
    const indexes = lectureReadings.get(lectureNumber) ?? new Set<number>();
    indexes.add(readingIndex);
    lectureReadings.set(lectureNumber, indexes);
  }
  for (const assignment of assignments) {
    if (assignment.kind !== "lecture") continue;
    const match = /^Lecture\s+(\d+)\b/i.exec(assignment.title);
    if (!match) continue;
    const indexes = lectureReadings.get(Number(match[1]));
    if (!indexes) continue;
    assignment.readingIndexes = [...new Set([...assignment.readingIndexes, ...indexes])].sort(
      (a, b) => a - b,
    );
  }

  if (!assignments.length && !readings.length) {
    throw new Error("No course resources were found in this ZIP.");
  }

  const warnings: string[] = [];
  if (unknownTypes) {
    warnings.push(
      `${unknownTypes} resource${unknownTypes === 1 ? "" : "s"} had an unrecognized type and ${
        unknownTypes === 1 ? "was" : "were"
      } imported as readings.`,
    );
  }
  if (missing) {
    warnings.push(
      `${missing} referenced resource${missing === 1 ? " was" : "s were"} missing from the ZIP and skipped.`,
    );
  }

  return {
    manifest: { title, description, sourceUrl, thumbnailUrl, topics: [], readings, assignments },
    warnings,
  };
}
