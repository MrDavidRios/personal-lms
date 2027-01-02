import { strFromU8, unzipSync } from "fflate";
import { z } from "zod";
import type {
  AssignmentKind,
  OcwImportAssignment,
  OcwImportManifest,
  OcwImportReading,
  OcwImportUnit,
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
// problem sets are homework; labs are projects; exams and quizzes are exams.
const KIND_BY_RESOURCE_TYPE: Record<string, AssignmentKind> = {
  "Lecture Videos": "lecture",
  "Lecture Notes": "lecture",
  Readings: "reading",
  "Problem Sets": "homework",
  "Laboratory Assignments": "project",
  Exams: "exam",
  Quizzes: "exam",
};

// A lecture resource's type tells the student which modality the link opens.
function resourceModality(types: string[], video = false): string {
  const joined = types.join(" ").toLowerCase();
  if (video || /video/.test(joined)) return "Video";
  if (/notes?/.test(joined)) return "Notes";
  return "Resource";
}

const OCW_ORIGIN = "https://ocw.mit.edu";

const RawResourceSchema = z.object({
  title: z.unknown().optional(),
  description: z.unknown().optional(),
  learning_resource_types: z.unknown().optional(),
  resourcetype: z.unknown().optional(),
  video_files: z.unknown().optional(),
});

const RawPageSchema = z.object({
  title: z.unknown().optional(),
  description: z.unknown().optional(),
  content: z.unknown().optional(),
});

const RawRootSchema = z.object({
  course_title: z.unknown().optional(),
  primary_course_number: z.unknown().optional(),
  course_description: z.unknown().optional(),
  site_url_path: z.unknown().optional(),
  image_src: z.unknown().optional(),
});

const RawListSchema = z.object({
  title: z.unknown().optional(),
  resources: z
    .object({
      content: z.unknown().optional(),
    })
    .optional(),
});

const text = (value: unknown): string => (typeof value === "string" ? value.trim() : "");

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function isVideoResource(
  types: string[],
  resource: { resourcetype?: unknown; video_files?: unknown },
): boolean {
  if (types.some((type) => /video/i.test(type))) return true;
  if (text(resource.resourcetype).toLowerCase() === "video") return true;
  const videoFiles = isRecord(resource.video_files) ? resource.video_files : null;
  const archiveUrl = videoFiles?.["archive_url"];
  return typeof archiveUrl === "string" && archiveUrl.trim() !== "";
}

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

type ReadingTableRow = { session: string; subject: string; reading: string };

function cellHtml(rowHtml: string): string[] {
  return [...rowHtml.matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((cell) => cell[1] ?? "");
}

function cellTexts(rowHtml: string): string[] {
  return cellHtml(rowHtml).map(htmlText);
}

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
    const cells = cellTexts(rowHtml);
    if (cells.length < 3) continue;
    const [session, subject, reading] = cells;
    if (session === undefined || subject === undefined || reading === undefined) continue;
    if (!/^[A-Za-z]+\d+[A-Za-z0-9]*$/.test(session)) continue;
    if (!reading) continue;
    rows.push({ session, subject, reading });
  }
  return rows;
}

// Session cells look like "L1", "Lec 2", "R3" or a bare lecture number.
const SESSION_CELL = /^(?:[A-Za-z]{1,6}\.?\s*)?\d+(?:\.\d+)?$/;

function parseLectureNumber(session: string): number | null {
  const normalized = session.replace(/\s+/g, " ").trim();
  const prefixed = /^(?:L|Lec\.?|Lecture)\s*0*(\d+)\b/i.exec(normalized);
  if (prefixed?.[1] !== undefined) return Number(prefixed[1]);
  if (/^0*\d+$/.test(normalized)) return Number(normalized);
  return null;
}

const MAX_UNIT_TITLE = 300;

function unitTitle(subject: string, lectures: number[]): string {
  const clean = subject.replace(/\s+/g, " ").trim();
  const fallback = lectures.length
    ? lectures.length === 1
      ? `Lecture ${lectures[0]}`
      : `Lectures ${lectures[0]}–${lectures.at(-1)}`
    : "Untitled unit";
  const title = clean || fallback;
  return title.length > MAX_UNIT_TITLE ? `${title.slice(0, MAX_UNIT_TITLE - 1)}…` : title;
}

type SessionSubjectRow = {
  session: string;
  lecture: number | null;
  subject: string;
};

// Session tables on the calendar and readings pages pair a session with its
// subject (LEC # / TOPICS / KEY DATES, SES # / TOPICS / READINGS). Headers are
// matched so both layouts work without depending on column order.
function sessionBlocks(html: string): string[] {
  return html
    .split(/<\/(?:p|div|li|tr|h[1-6])>|<br\s*\/?>/i)
    .map((block) => htmlText(block))
    .filter(Boolean);
}

// Newer exports can publish the calendar as "Session 3: Topic; homework due"
// paragraphs instead of a table.
function parseSessionProse(html: string): SessionSubjectRow[] {
  const rows: SessionSubjectRow[] = [];
  for (const line of sessionBlocks(html)) {
    const match = /^Session\s+0*(\d+)\s*:\s*(.+)$/i.exec(line);
    if (match?.[1] === undefined || match[2] === undefined) continue;
    const subject = match[2].split(";")[0]?.trim() ?? "";
    if (!subject) continue;
    const number = Number(match[1]);
    rows.push({ session: String(number), lecture: number, subject });
  }
  return rows;
}

function parseSessionSubjectRows(html: string): SessionSubjectRow[] {
  const rows: SessionSubjectRow[] = [];
  for (const table of html.matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/gi)) {
    const tableRows = [...(table[1] ?? "").matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)];
    const headerCells = tableRows[0] ? cellTexts(tableRows[0][1] ?? "") : [];
    if (!headerCells.length) continue;
    const sessionCol = headerCells.findIndex(
      (cell) => /ses|lec|class/i.test(cell) || cell.trim() === "#",
    );
    const subjectCol = headerCells.findIndex((cell) => /topic|subject/i.test(cell));
    if (sessionCol === -1 || subjectCol === -1) continue;
    for (const row of tableRows.slice(1)) {
      const cells = cellTexts(row[1] ?? "");
      const session = cells[sessionCol];
      const subject = cells[subjectCol];
      if (!session || !subject) continue;
      const normalized = session.replace(/\s+/g, " ").trim();
      if (!SESSION_CELL.test(normalized)) continue;
      rows.push({
        session: normalized,
        lecture: parseLectureNumber(normalized),
        subject,
      });
    }
  }
  return rows.length ? rows : parseSessionProse(html);
}

// Quizzes, exams, and midterms close the current unit in calendar order.
function closesUnit(session: string): boolean {
  return /^(?:Q\d|QZ|Quiz|Exam|Midterm|Final)\b/i.test(session.replace(/\s+/g, " ").trim());
}

type CalendarRow = { lecture: number; keyDates: string[] };

// Key-date cells hold events like "Homework 1 due" or "Lab 1 out". Recitation
// and quiz rows belong to the most recent lecture row.
function parseCalendarProse(html: string): CalendarRow[] {
  const rows: CalendarRow[] = [];
  for (const line of sessionBlocks(html)) {
    const match = /^Session\s+0*(\d+)\s*:\s*(.+)$/i.exec(line);
    if (match?.[1] === undefined || match[2] === undefined) continue;
    const keyDates = match[2]
      .split(";")
      .slice(1)
      .map((entry) => entry.trim())
      .filter(Boolean);
    if (keyDates.length) rows.push({ lecture: Number(match[1]), keyDates });
  }
  return rows;
}

function parseCalendarRows(html: string): CalendarRow[] {
  const rows: CalendarRow[] = [];
  for (const table of html.matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/gi)) {
    const tableRows = [...(table[1] ?? "").matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)];
    const headerCells = tableRows[0] ? cellTexts(tableRows[0][1] ?? "") : [];
    if (!headerCells.length) continue;
    const sessionCol = headerCells.findIndex(
      (cell) => /ses|lec|class/i.test(cell) || cell.trim() === "#",
    );
    const keyDatesCol = headerCells.findIndex((cell) => /key\s*dates?|dates?/i.test(cell));
    if (sessionCol === -1 || keyDatesCol === -1) continue;
    let currentLecture: number | null = null;
    for (const row of tableRows.slice(1)) {
      const rawCells = cellHtml(row[1] ?? "");
      const cells = rawCells.map(htmlText);
      const session = cells[sessionCol];
      if (!session) continue;
      const normalized = session.replace(/\s+/g, " ").trim();
      if (!SESSION_CELL.test(normalized)) continue;
      const lecture = parseLectureNumber(normalized);
      if (lecture !== null) currentLecture = lecture;
      if (currentLecture === null) continue;
      const keyDates = (rawCells[keyDatesCol] ?? "")
        .split(/<br\s*\/?>|<\/(?:p|li|div)>|<(?:p|li|div)\b[^>]*>/i)
        .flatMap((chunk) => htmlText(chunk).split(";"))
        .map((entry) => entry.trim())
        .filter(Boolean);
      if (keyDates.length) rows.push({ lecture: currentLecture, keyDates });
    }
  }
  return rows.length ? rows : parseCalendarProse(html);
}

function normalizeAssessmentText(value: string): string {
  return value
    .toLowerCase()
    .replace(/\bproblem\s+sets?\b|\bpsets?\b|\bps\b|\bhw\b/g, "homework")
    .replace(/\blaboratory(?:\s+assignments?)?\b|\blabs?\b/g, "lab")
    .replace(/\bquizzes\b/g, "quiz")
    .replace(/\bexams\b/g, "exam")
    .replace(/\b(homework|lab|quiz|exam|project)\s+assignments?\b/g, "$1")
    .replace(/[^a-z0-9\s/&,]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const ASSESSMENT_TYPES = ["homework", "lab", "quiz", "exam", "project", "paper", "essay"];

type AssessmentKey = { type: string; numbers: number[]; text: string };

function assessmentKey(title: string): AssessmentKey | null {
  const text = normalizeAssessmentText(title);
  if (!text) return null;
  const keyword = new RegExp(`\\b(${ASSESSMENT_TYPES.join("|")})\\b`).exec(text);
  if (!keyword) return { type: text.split(" ")[0] ?? "", numbers: [], text };
  const type = keyword[1] ?? "";
  const after = text.slice(keyword.index + keyword[0].length);
  const list = /^\s*(\d+(?:\s*[/&,]\s*\d+)*)/.exec(after)?.[1];
  const numbers = list ? [...list.matchAll(/\d+/g)].map((match) => Number(match[0])) : [];
  return { type, numbers, text };
}

function entryMentionsAssessment(key: AssessmentKey, entry: string): boolean {
  if (!key.numbers.length) return entry.includes(key.text);
  const type = key.type.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(`\\b${type}\\b\\s*(\\d+(?:\\s*[/&,]\\s*\\d+)*)`, "g");
  const numbers = [...entry.matchAll(pattern)].flatMap((match) =>
    [...(match[1] ?? "").matchAll(/\d+/g)].map((number) => Number(number[0])),
  );
  return key.numbers.some((number) => numbers.includes(number));
}

function assignmentKindForTitle(
  title: string,
): Exclude<AssignmentKind, "lecture" | "reading"> | null {
  const normalized = normalizeAssessmentText(title);
  const keyword = new RegExp(`\\b(${ASSESSMENT_TYPES.join("|")})\\b`).exec(normalized)?.[1];
  if (!keyword) return null;
  if (keyword === "homework") return "homework";
  if (keyword === "quiz" || keyword === "exam") return "exam";
  if (keyword === "lab" || keyword === "project") return "project";
  return "homework";
}

// Some courses keep their assignments only as external links on the
// Assignments page (e.g. Colab notebooks) instead of as downloadable
// resources. Each card heading (Homework 1, Project Proposal, ...) becomes an
// assignment; section headings with child headings are containers and are
// skipped.
function parseAssignmentCards(html: string, pageUrl: string): OcwImportAssignment[] {
  const headings = [...html.matchAll(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi)].map(
    (match) => {
      const start = match.index;
      return {
        level: Number(match[1]),
        title: htmlText(match[2] ?? ""),
        start,
        end: start + match[0].length,
      };
    },
  );
  let pageOrigin: string | null = null;
  try {
    pageOrigin = new URL(pageUrl).origin;
  } catch {
    // Keep parsing; relative links will fail to resolve and be skipped.
  }

  const cards: OcwImportAssignment[] = [];
  for (let index = 0; index < headings.length; index += 1) {
    const heading = headings[index];
    if (!heading?.title) continue;
    const next = headings[index + 1];
    if (next && next.level > heading.level) continue;
    const kind = assignmentKindForTitle(heading.title);
    if (!kind) continue;
    const body = html.slice(heading.end, next ? next.start : html.length);

    const resources: OcwImportAssignment["resources"] = [];
    for (const link of body.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
      const attrs = link[1] ?? "";
      const rawHref = /\bhref=["']([^"']+)["']/i.exec(attrs)?.[1];
      if (!rawHref) continue;
      let url: URL;
      try {
        url = new URL(decodeEntities(rawHref).trim(), pageUrl);
      } catch {
        continue;
      }
      if (url.protocol !== "https:" && url.protocol !== "http:") continue;
      // Internal OCW resource/page links are handled by the resource lists.
      if (pageOrigin && url.origin === pageOrigin) continue;
      const label = htmlText(link[2] ?? "") || url.toString();
      if (!resources.some((resource) => resource.url === url.toString())) {
        resources.push({ label, url: url.toString() });
      }
    }

    const paragraphs = [...body.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)]
      .map((paragraph) =>
        htmlText((paragraph[1] ?? "").replace(/<a\b[^>]*>[\s\S]*?<\/a>/gi, " ")),
      )
      .filter(Boolean);
    const rawDescription = paragraphs.length
      ? paragraphs.join(" ")
      : htmlText(body.replace(/<a\b[^>]*>[\s\S]*?<\/a>/gi, " "));

    cards.push({
      title: heading.title,
      kind,
      description: cleanDescription(rawDescription),
      resources,
      unitIndex: null,
      readingIndexes: [],
    });
  }
  return cards;
}

type LectureInfo = {
  key: string;
  number: number;
  title: string;
};

// OCW has shipped several title conventions. "Lecture 1: ..." is the classic
// form; newer exports prefix the course ("15.773 (S24): Lecture 01: ...") or
// title gallery videos "1: ...". Normalize all of them to one lecture.
function parseLectureTitle(title: string): LectureInfo | null {
  const lecture = /\bLecture\s+0*(\d+(?:\.\d+)?)\s*([A-Z])?(?=\s*(?:[:.]|$))/i.exec(title);
  if (lecture?.[1] !== undefined) {
    const numberText = lecture[1];
    const suffix = (lecture[2] ?? "").toUpperCase();
    const rest = title
      .slice(lecture.index + lecture[0].length)
      .replace(/^\s*[:.\-–—]\s*/, "")
      .trim();
    const label = `${numberText}${suffix}`;
    return {
      key: label.toLowerCase(),
      number: Number.parseInt(numberText, 10),
      title: rest ? `Lecture ${label}: ${rest}` : `Lecture ${label}`,
    };
  }
  const video = /^\s*0*(\d+(?:\.\d+)?)\s*:\s*(.+)$/.exec(title);
  if (video?.[1] !== undefined && video[2] !== undefined) {
    const numberText = video[1];
    return {
      key: numberText.toLowerCase(),
      number: Number.parseInt(numberText, 10),
      title: `Lecture ${numberText}: ${video[2].trim()}`,
    };
  }
  return null;
}

function orderIndex(slug: string): number {
  const index = SECTION_ORDER.indexOf(slug);
  return index === -1 ? SECTION_ORDER.length : index;
}

type CourseResourceRef = { slug: string; data?: unknown };

type CourseSectionSource = {
  key: string;
  title: string;
  refs: CourseResourceRef[];
  // Nested-page exports group a session's lecture videos/notes under the page
  // that links them, and place the page in its parent unit.
  page?: { description: string | null; unitTitle: string };
};

type CourseSource = {
  sections: CourseSectionSource[];
  readingsHtml: string;
  calendarHtml: string;
  // Some exports carry their own unit structure instead of calendar/readings
  // session tables.
  units?: string[];
};

type CourseArchive = {
  paths: string[];
  json: (path: string) => unknown;
};

type CourseStrategy = {
  name: "legacy" | "structured" | "nested";
  matches: (archive: CourseArchive) => boolean;
  read: (archive: CourseArchive) => CourseSource;
};

function pageHtmlFromArchive(archive: CourseArchive, slug: string): string {
  const parsedPage = RawPageSchema.safeParse(archive.json(`pages/${slug}/data.json`));
  const page = parsedPage.success ? parsedPage.data : null;
  return typeof page?.content === "string" ? page.content : "";
}

// Older OCW exports link every resource from page/gallery HTML, which is what
// the parser originally understood.
const LEGACY_STRATEGY: CourseStrategy = {
  name: "legacy",
  matches: () => true,
  read: (archive) => {
    const pageSlugs: string[] = [];
    const gallerySlugs: string[] = [];
    for (const path of archive.paths) {
      const page = /^pages\/([^/]+)\/data\.json$/.exec(path);
      if (page?.[1] !== undefined) pageSlugs.push(page[1]);
      const gallery = /^video_galleries\/([^/]+)\/data\.json$/.exec(path);
      if (gallery?.[1] !== undefined) gallerySlugs.push(gallery[1]);
    }
    pageSlugs.sort((a, b) => orderIndex(a) - orderIndex(b) || a.localeCompare(b));
    gallerySlugs.sort();

    const sections: CourseSectionSource[] = [];
    for (const slug of pageSlugs) {
      const parsedPage = RawPageSchema.safeParse(archive.json(`pages/${slug}/data.json`));
      const page = parsedPage.success ? parsedPage.data : null;
      const slugs = resourceSlugs(typeof page?.content === "string" ? page.content : "");
      if (!slugs.length) continue;
      sections.push({
        title: text(page?.title) || slug,
        refs: slugs.map((resourceSlug) => ({ slug: resourceSlug })),
        key: slug,
      });
    }

    const lectureNotes = sections.find((section) => section.key === "lecture-notes");
    for (const slug of gallerySlugs) {
      const parsedPage = RawPageSchema.safeParse(
        archive.json(`video_galleries/${slug}/data.json`),
      );
      const page = parsedPage.success ? parsedPage.data : null;
      const slugs = videoCardSlugs(typeof page?.content === "string" ? page.content : "");
      if (!slugs.length) continue;
      const refs = slugs.map((resourceSlug) => ({ slug: resourceSlug }));
      if (lectureNotes) {
        lectureNotes.refs.push(...refs);
      } else {
        sections.push({
          title: text(page?.title) || slug,
          refs,
          key: `video_galleries/${slug}`,
        });
      }
    }

    const readingHtml = pageHtmlFromArchive(archive, "readings");
    const calendarHtml = pageHtmlFromArchive(archive, "calendar");
    return {
      sections,
      readingsHtml: readingHtml,
      calendarHtml: calendarHtml || pageHtmlFromArchive(archive, "schedule"),
    };
  },
};

// Newer OCW exports stop linking resources from page HTML. Resources live in
// lists/<name>/data.json as UUIDs resolved through content_map.json, and video
// galleries carry a structured "videos" array instead of <a> cards.
const STRUCTURED_STRATEGY: CourseStrategy = {
  name: "structured",
  matches: (archive) =>
    archive.paths.some((path) => /^lists\/[^/]+\/data\.json$/.test(path)) ||
    archive.paths.some((path) => {
      if (!/^video_galleries\/[^/]+\/data\.json$/.test(path)) return false;
      const raw = archive.json(path);
      return isRecord(raw) && Array.isArray(raw["videos"]);
    }),
  read: (archive) => {
    const slugByUid = new Map<string, string>();
    const rawMap = archive.json("content_map.json");
    if (isRecord(rawMap)) {
      for (const [uid, target] of Object.entries(rawMap)) {
        if (typeof target !== "string") continue;
        const match = /^\/?resources\/([^/]+)\/data\.json$/.exec(target.trim());
        if (match?.[1] !== undefined) slugByUid.set(uid, match[1]);
      }
    }

    const listSlugs = archive.paths
      .map((path) => /^lists\/([^/]+)\/data\.json$/.exec(path)?.[1])
      .filter((slug): slug is string => slug !== undefined)
      .sort((a, b) => orderIndex(a) - orderIndex(b) || a.localeCompare(b));
    const sections: CourseSectionSource[] = [];
    for (const slug of listSlugs) {
      const parsedList = RawListSchema.safeParse(archive.json(`lists/${slug}/data.json`));
      const list = parsedList.success ? parsedList.data : null;
      const uids = list?.resources?.content;
      if (!Array.isArray(uids)) continue;
      const refs: CourseResourceRef[] = [];
      for (const uid of uids) {
        if (typeof uid !== "string") continue;
        const resourceSlug = slugByUid.get(uid);
        if (resourceSlug) refs.push({ slug: resourceSlug });
      }
      if (!refs.length) continue;
      sections.push({ key: slug, title: text(list?.title) || slug, refs });
    }

    const gallerySlugs = archive.paths
      .map((path) => /^video_galleries\/([^/]+)\/data\.json$/.exec(path)?.[1])
      .filter((slug): slug is string => slug !== undefined)
      .sort();
    const lectureNotes = sections.find((section) => section.key === "lecture-notes");
    for (const slug of gallerySlugs) {
      const rawGallery = archive.json(`video_galleries/${slug}/data.json`);
      const parsedGallery = RawPageSchema.safeParse(rawGallery);
      const gallery = parsedGallery.success ? parsedGallery.data : null;
      const videos = isRecord(rawGallery) ? rawGallery["videos"] : undefined;
      const refs: CourseResourceRef[] = [];
      if (Array.isArray(videos)) {
        for (const video of videos) {
          if (!isRecord(video)) continue;
          const uid = video["uid"];
          const resourceSlug = typeof uid === "string" ? slugByUid.get(uid) : undefined;
          if (resourceSlug) refs.push({ slug: resourceSlug, data: video });
        }
      } else {
        const slugs = videoCardSlugs(
          typeof gallery?.content === "string" ? gallery.content : "",
        );
        for (const resourceSlug of slugs) refs.push({ slug: resourceSlug });
      }
      if (!refs.length) continue;
      if (lectureNotes) {
        lectureNotes.refs.push(...refs);
      } else {
        sections.push({
          title: text(gallery?.title) || slug,
          refs,
          key: `video_galleries/${slug}`,
        });
      }
    }

    const readingHtml = pageHtmlFromArchive(archive, "readings");
    const calendarHtml = pageHtmlFromArchive(archive, "calendar");
    return {
      sections,
      readingsHtml: readingHtml,
      calendarHtml: calendarHtml || pageHtmlFromArchive(archive, "schedule"),
    };
  },
};

type ArchivePage = {
  path: string;
  title: string;
  description: string | null;
  content: string;
  previous: string | null;
  next: string | null;
};

function pageNavLinks(html: string): { previous: string | null; next: string | null } {
  const nav = /<p>\s*«([\s\S]*?)»\s*<\/p>/i.exec(html)?.[1] ?? "";
  let previous: string | null = null;
  let next: string | null = null;
  for (const match of nav.matchAll(/<a\b[^>]*\bhref=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    const href = decodeEntities(match[1] ?? "").trim();
    const label = htmlText(match[2] ?? "").toLowerCase();
    if (label === "previous") previous = href;
    else if (label === "next") next = href;
  }
  return { previous, next };
}

function resolvePagePath(href: string, fromPath: string): string | null {
  if (!href) return null;
  try {
    const url = new URL(href, `${OCW_ORIGIN}/pages/${fromPath}/`);
    if (url.origin !== OCW_ORIGIN) return null;
    const match =
      /^\/pages\/(.+?)\/index\.html$/.exec(url.pathname) ??
      /^\/pages\/(.+?)\/?$/.exec(url.pathname);
    if (match?.[1] === undefined) return null;
    return decodeURIComponent(match[1]).replace(/\/+$/, "");
  } catch {
    return null;
  }
}

function readArchivePages(archive: CourseArchive): ArchivePage[] {
  const pages: ArchivePage[] = [];
  for (const path of archive.paths) {
    const match = /^pages\/(.+)\/data\.json$/.exec(path);
    if (match?.[1] === undefined) continue;
    const pagePath = match[1];
    const parsed = RawPageSchema.safeParse(archive.json(path));
    const page = parsed.success ? parsed.data : null;
    const content = typeof page?.content === "string" ? page.content : "";
    const nav = pageNavLinks(content);
    pages.push({
      path: pagePath,
      title: text(page?.title),
      description: cleanDescription(page?.description),
      content,
      previous: nav.previous ? resolvePagePath(nav.previous, pagePath) : null,
      next: nav.next ? resolvePagePath(nav.next, pagePath) : null,
    });
  }
  return pages;
}

function archivePageOrder(pages: ArchivePage[]): Map<string, number> {
  const byPath = new Map(pages.map((page) => [page.path, page]));
  const starts = pages
    .filter((page) => !page.previous || !byPath.has(page.previous))
    .sort((a, b) => a.path.localeCompare(b.path));
  const order = new Map<string, number>();
  let nextIndex = 0;
  const visit = (start: ArchivePage) => {
    let current: ArchivePage | undefined = start;
    while (current && !order.has(current.path)) {
      order.set(current.path, nextIndex);
      nextIndex += 1;
      current = current.next ? byPath.get(current.next) : undefined;
    }
  };
  for (const start of starts) visit(start);
  for (const page of [...pages].sort((a, b) => a.path.localeCompare(b.path))) visit(page);
  return order;
}

// Some exports keep the course as nested section/session pages instead of flat
// section pages plus video galleries. Each session page links its own
// resources, and its Previous/Next links encode the course order.
const NESTED_PAGES_STRATEGY: CourseStrategy = {
  name: "nested",
  matches: (archive) =>
    archive.paths.some((path) => /^pages\/[^/]+\/[^/]+\/data\.json$/.test(path)),
  read: (archive) => {
    const pages = readArchivePages(archive);
    const order = archivePageOrder(pages);
    const sectionTitleBySlug = new Map(
      pages
        .filter((page) => !page.path.includes("/"))
        .map((page) => [page.path, page.title || page.path]),
    );
    const nestedPages = pages
      .filter((page) => /^[^/]+\/[^/]+$/.test(page.path))
      .sort(
        (a, b) =>
          (order.get(a.path) ?? Number.MAX_SAFE_INTEGER) -
            (order.get(b.path) ?? Number.MAX_SAFE_INTEGER) ||
          a.path.localeCompare(b.path),
      );

    const sections: CourseSectionSource[] = [];
    const units: string[] = [];
    for (const page of nestedPages) {
      const slugs = resourceSlugs(page.content);
      if (!slugs.length) continue;
      const [sectionSlug] = page.path.split("/");
      if (sectionSlug === undefined) continue;
      const unitTitle = sectionTitleBySlug.get(sectionSlug) ?? sectionSlug;
      const unitKey = unitTitle.trim().toLowerCase();
      if (!units.some((unit) => unit.trim().toLowerCase() === unitKey)) units.push(unitTitle);
      sections.push({
        key: page.path,
        title: page.title || page.path.split("/").slice(1).join(" "),
        refs: slugs.map((slug) => ({ slug })),
        page: { description: page.description, unitTitle },
      });
    }
    return { sections, readingsHtml: "", calendarHtml: "", units };
  },
};

const COURSE_STRATEGIES: CourseStrategy[] = [
  STRUCTURED_STRATEGY,
  NESTED_PAGES_STRATEGY,
  LEGACY_STRATEGY,
];

// Reads the ZIP MIT OpenCourseWare serves from a course's "Download course"
// link. Every section and resource ships a data.json, so no HTML scraping (and
// no per-resource network requests) is needed.
export function parseOcwZip(zip: Uint8Array): OcwImportPreview {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(zip, {
      filter: (file) => /(^|\/)(?:data|content_map)\.json$/.test(file.name),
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
  // Course ZIPs still reference the image as ./static_resources/<file>, which
  // isn't served at the site root. OCW hosts it under the course path instead.
  const rawImageSrc = text(root.image_src);
  const staticImage = /^(?:\.\/|\/)?static_resources\/(.+)$/.exec(rawImageSrc);
  const imageSrc = staticImage?.[1]
    ? `${OCW_ORIGIN}/${siteUrlPath}/${staticImage[1]}`
    : rawImageSrc;
  let thumbnailUrl: string | null = null;
  if (imageSrc) {
    try {
      const url = new URL(imageSrc, `${OCW_ORIGIN}/`);
      if (url.protocol === "https:" || url.protocol === "http:") thumbnailUrl = url.toString();
    } catch {
      // Missing or malformed course image: import without a thumbnail.
    }
  }

  const archive: CourseArchive = {
    paths: Object.keys(files),
    json,
  };
  const strategy = COURSE_STRATEGIES.find((candidate) => candidate.matches(archive));
  if (!strategy) throw new Error("This ZIP doesn't look like an MIT OpenCourseWare course export.");
  const source = strategy.read(archive);
  const sections = source.sections;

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
  const lectureAssignments = new Map<string, OcwImportAssignment>();
  const unitIndexByTitle = new Map<string, number>();
  if (source.units) {
    source.units.forEach((unitTitle, index) => {
      unitIndexByTitle.set(unitTitle.trim().toLowerCase(), index);
    });
  }
  let missing = 0;
  let unknownTypes = 0;

  for (const section of sections) {
    const items: OcwImportAssignment[] = [];
    const sectionUnitIndex =
      section.page === undefined
        ? null
        : unitIndexByTitle.get(section.page.unitTitle.trim().toLowerCase()) ?? null;
    let pageLecture: OcwImportAssignment | null = null;

    for (const ref of section.refs) {
      const slug = ref.slug;
      if (seenResources.has(slug)) continue;
      seenResources.add(slug);

      const rawResource = ref.data ?? json(`resources/${slug}/data.json`);
      const parsedResource = RawResourceSchema.safeParse(rawResource);
      const resource = parsedResource.success ? parsedResource.data : null;
      if (!resource) {
        missing += 1;
        continue;
      }

      const types = Array.isArray(resource.learning_resource_types)
        ? resource.learning_resource_types.filter((type): type is string => typeof type === "string")
        : [];
      const videoResource = isVideoResource(types, resource);
      let kind: AssignmentKind | undefined;
      for (const type of types) {
        kind = KIND_BY_RESOURCE_TYPE[type];
        if (kind) break;
      }
      if (!kind && section.page && videoResource) kind = "lecture";
      if (!kind) {
        kind = "reading";
        unknownTypes += 1;
      }

      const title = text(resource.title) || slug;
      const description = cleanDescription(resource.description);
      const link = resourceLink(slug);
      const resourceEntry = link
        ? {
            label:
              kind === "lecture" ? resourceModality(types, videoResource) : "Resource",
            url: link,
          }
        : null;
      if (kind === "reading") {
        addReading({ title, description, resources: resourceEntry ? [resourceEntry] : [] });
        continue;
      }

      if (section.page) {
        if (kind === "lecture") {
          if (!pageLecture) {
            pageLecture = {
              title: section.title,
              kind,
              description: section.page.description ?? description,
              resources: [],
              unitIndex: sectionUnitIndex,
              readingIndexes: [],
            };
            items.push(pageLecture);
          } else if (!pageLecture.description && description) {
            pageLecture.description = description;
          }
          if (
            resourceEntry &&
            !pageLecture.resources.some((item) => item.url === resourceEntry.url)
          ) {
            pageLecture.resources.push(resourceEntry);
          }
          continue;
        }
        items.push({
          title,
          kind,
          description,
          resources: resourceEntry ? [resourceEntry] : [],
          unitIndex: sectionUnitIndex,
          readingIndexes: [],
        });
        continue;
      }

      // OCW publishes a lecture's notes and video as separate resources. Fold
      // them into one lecture so the two modalities live on the same card.
      const lectureInfo = kind === "lecture" ? parseLectureTitle(title) : null;
      if (lectureInfo) {
        const existing = lectureAssignments.get(lectureInfo.key);
        if (existing) {
          if (resourceEntry && !existing.resources.some((item) => item.url === resourceEntry.url)) {
            existing.resources.push(resourceEntry);
          }
          if (!existing.description && description) existing.description = description;
          continue;
        }
        const created: OcwImportAssignment = {
          title: lectureInfo.title,
          kind,
          description,
          resources: resourceEntry ? [resourceEntry] : [],
          unitIndex: null,
          readingIndexes: [],
        };
        lectureAssignments.set(lectureInfo.key, created);
        items.push(created);
        continue;
      }

      items.push({
        title,
        kind,
        description,
        resources: resourceEntry ? [resourceEntry] : [],
        unitIndex: null,
        readingIndexes: [],
      });
    }

    if (items.length) assignments.push(...items);
  }

  const assignmentByTitle = new Map<string, OcwImportAssignment>();
  const titleKey = (value: string) => value.replace(/\s+/g, " ").trim().toLowerCase();
  for (const assignment of assignments) assignmentByTitle.set(titleKey(assignment.title), assignment);
  const assignmentsPage = pageHtmlFromArchive(archive, "assignments");
  for (const card of parseAssignmentCards(assignmentsPage, `${sourceUrl}/pages/assignments/`)) {
    const key = titleKey(card.title);
    const existing = assignmentByTitle.get(key);
    if (existing) {
      for (const resource of card.resources) {
        if (!existing.resources.some((item) => item.url === resource.url)) {
          existing.resources.push(resource);
        }
      }
      if (!existing.description && card.description) existing.description = card.description;
      continue;
    }
    assignments.push(card);
    assignmentByTitle.set(key, card);
  }

  const units: OcwImportUnit[] = source.units
    ? source.units.map((title) => ({ title }))
    : [];
  if (!source.units) {
    // The Readings page table is prose rather than resources. Create one
    // reading per distinct chapter and attach L# and R# rows to the lecture
    // resources whose titles say "Lecture N". Recitation readings are
    // supplementary; one whose lecture isn't in the ZIP stays unlinked.
    const readingHtml = source.readingsHtml;
    const tableRows = parseReadingsTable(readingHtml);
    const textbookLink = textbookPdfLink(readingHtml, `${sourceUrl}/`);
    const lectureReadings = new Map<number, Set<number>>();
    for (const row of tableRows) {
      const readingIndex = addReading({
        title: row.reading,
        description: null,
        resources: textbookLink ? [{ label: "Resource", url: textbookLink }] : [],
      });
      // Recitation sessions carry the same lecture number (R4a -> Lecture 4).
      const match = /^[LR](\d+)/i.exec(row.session);
      if (!match) continue;
      const lectureNumber = Number(match[1]);
      const indexes = lectureReadings.get(lectureNumber) ?? new Set<number>();
      indexes.add(readingIndex);
      lectureReadings.set(lectureNumber, indexes);
    }
    for (const assignment of assignments) {
      if (assignment.kind !== "lecture") continue;
      const info = parseLectureTitle(assignment.title);
      if (!info) continue;
      const indexes = lectureReadings.get(info.number);
      if (!indexes) continue;
      assignment.readingIndexes = [...new Set([...assignment.readingIndexes, ...indexes])].sort(
        (a, b) => a - b,
      );
    }

    // Session tables are the course's own syllabus: each lecture session names
    // the subject it covers. Calendar quiz/exam rows split the ordered lectures
    // into units; a course without those rows falls back to chunks of five.
    // Readings subjects fill any gaps, while calendar rows win on conflicts.
    const calendarHtml = source.calendarHtml;
    const calendarRows = parseSessionSubjectRows(calendarHtml);
    const readingRows = parseSessionSubjectRows(readingHtml);
    const lectureSubjects = new Map<number, string>();
    for (const row of [...calendarRows, ...readingRows]) {
      if (row.lecture === null || lectureSubjects.has(row.lecture)) continue;
      const subject = row.subject.replace(/\s+/g, " ").trim();
      if (subject) lectureSubjects.set(row.lecture, subject);
    }
    const lectureNumbersInCourse = new Set<number>();
    for (const assignment of assignments) {
      const info = parseLectureTitle(assignment.title);
      if (info) lectureNumbersInCourse.add(info.number);
    }

    const groups: number[][] = [];
    const seenLectures = new Set<number>();
    let hadBoundary = false;
    if (calendarRows.length) {
      let current: number[] = [];
      for (const row of calendarRows) {
        if (row.lecture !== null && lectureNumbersInCourse.has(row.lecture)) {
          if (!seenLectures.has(row.lecture)) {
            seenLectures.add(row.lecture);
            current.push(row.lecture);
          }
        } else if (closesUnit(row.session) || closesUnit(row.subject)) {
          hadBoundary = true;
          if (current.length) {
            groups.push(current);
            current = [];
          }
        }
      }
      if (current.length) groups.push(current);
    } else {
      for (const row of readingRows) {
        if (row.lecture === null || !lectureNumbersInCourse.has(row.lecture)) continue;
        if (seenLectures.has(row.lecture)) continue;
        seenLectures.add(row.lecture);
        groups.push([row.lecture]);
      }
    }
    if (!hadBoundary && groups.length) {
      const flattened = groups.flat();
      groups.length = 0;
      for (let index = 0; index < flattened.length; index += 5) {
        groups.push(flattened.slice(index, index + 5));
      }
    }

    const unitIndexByLecture = new Map<number, number>();
    const derivedUnits: OcwImportUnit[] = groups.map((group, index) => {
      for (const lecture of group) unitIndexByLecture.set(lecture, index);
      const first = group[0];
      return {
        title: unitTitle(first !== undefined ? lectureSubjects.get(first) ?? "" : "", group),
      };
    });
    // Where each item belongs on the course timeline: a lecture's own number,
    // or the lecture session where an assessment is due. Sorting by this anchor
    // interleaves homeworks and exams between the lectures they check in on,
    // instead of leaving every assessment after the unit's lectures.
    const checkpointByAssignment = new Map<OcwImportAssignment, number>();
    for (const assignment of assignments) {
      if (assignment.kind !== "lecture") continue;
      const info = parseLectureTitle(assignment.title);
      if (!info) continue;
      assignment.unitIndex = unitIndexByLecture.get(info.number) ?? null;
      checkpointByAssignment.set(assignment, info.number);
    }

    // Calendar key dates ("Homework 1 due", "Quiz 1") pull assessments into the
    // session where they are due. "Out" entries only announce a handout and are
    // skipped, and anything unmatched stays uncategorized.
    const assessments = assignments
      .filter((assignment) => assignment.kind !== "lecture")
      .flatMap((assignment) => {
        const key = assessmentKey(assignment.title);
        return key ? [{ assignment, key }] : [];
      });
    if (assessments.length) {
      for (const row of parseCalendarRows(calendarHtml)) {
        const unitIndex = unitIndexByLecture.get(row.lecture);
        if (unitIndex === undefined) continue;
        for (const rawEntry of row.keyDates) {
          const entry = normalizeAssessmentText(rawEntry);
          if (!entry) continue;
          if (/\b(?:out|posted)\b/.test(entry) && !/\bdue\b/.test(entry)) continue;
          for (const { assignment, key } of assessments) {
            if (assignment.unitIndex !== null) continue;
            if (entryMentionsAssessment(key, entry)) {
              assignment.unitIndex = unitIndex;
              checkpointByAssignment.set(assignment, row.lecture);
            }
          }
        }
      }
    }

    // Units own the display order, and within a unit items follow the timeline.
    // Courses without derived units keep the section order the manifest had.
    if (derivedUnits.length > 0) {
      const ordered = assignments
        .map((assignment, index) => ({ assignment, index }))
        .sort((a, b) => {
          const unitA = a.assignment.unitIndex ?? Infinity;
          const unitB = b.assignment.unitIndex ?? Infinity;
          if (unitA !== unitB) return unitA - unitB;
          const checkpointA = checkpointByAssignment.get(a.assignment) ?? Infinity;
          const checkpointB = checkpointByAssignment.get(b.assignment) ?? Infinity;
          if (checkpointA !== checkpointB) return checkpointA - checkpointB;
          const lectureRankA = a.assignment.kind === "lecture" ? 0 : 1;
          const lectureRankB = b.assignment.kind === "lecture" ? 0 : 1;
          if (lectureRankA !== lectureRankB) return lectureRankA - lectureRankB;
          return a.index - b.index;
        })
        .map((item) => item.assignment);
      assignments.splice(0, assignments.length, ...ordered);
    }

    units.push(...derivedUnits);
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
    manifest: { title, description, sourceUrl, thumbnailUrl, units, readings, assignments },
    warnings,
  };
}
