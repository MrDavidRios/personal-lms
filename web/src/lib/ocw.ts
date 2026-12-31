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
function resourceModality(types: string[]): string {
  const joined = types.join(" ").toLowerCase();
  if (/video/.test(joined)) return "Video";
  if (/notes?/.test(joined)) return "Notes";
  return "Resource";
}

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
  return rows;
}

// Quizzes, exams, and midterms close the current unit in calendar order.
function closesUnit(session: string): boolean {
  return /^(?:Q\d|QZ|Quiz|Exam|Midterm|Final)\b/i.test(session.replace(/\s+/g, " ").trim());
}

type CalendarRow = { lecture: number; keyDates: string[] };

// Key-date cells hold events like "Homework 1 due" or "Lab 1 out". Recitation
// and quiz rows belong to the most recent lecture row.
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
  return rows;
}

function normalizeAssessmentText(value: string): string {
  return value
    .toLowerCase()
    .replace(/\bproblem\s+sets?\b|\bpsets?\b|\bps\b|\bhw\b/g, "homework")
    .replace(/\blaboratory(?:\s+assignments?)?\b|\blabs?\b/g, "lab")
    .replace(/\bquizzes\b/g, "quiz")
    .replace(/\bexams\b/g, "exam")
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
  // assignments and exams, without turning section names into units.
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
  const lectureAssignments = new Map<number, OcwImportAssignment>();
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
      const resourceEntry = link
        ? { label: kind === "lecture" ? resourceModality(types) : "Resource", url: link }
        : null;
      if (kind === "reading") {
        addReading({ title, description, resources: resourceEntry ? [resourceEntry] : [] });
        continue;
      }

      // OCW publishes a lecture's notes and video as separate resources. Fold
      // them into one lecture so the two modalities live on the same card.
      const lectureMatch = kind === "lecture" ? /^Lecture\s+(\d+)\b/i.exec(title) : null;
      const lectureNumber = lectureMatch?.[1] !== undefined ? Number(lectureMatch[1]) : null;
      if (lectureNumber !== null) {
        const existing = lectureAssignments.get(lectureNumber);
        if (existing) {
          if (resourceEntry && !existing.resources.some((item) => item.url === resourceEntry.url)) {
            existing.resources.push(resourceEntry);
          }
          if (!existing.description && description) existing.description = description;
          continue;
        }
        const created: OcwImportAssignment = {
          title,
          kind,
          description,
          resources: resourceEntry ? [resourceEntry] : [],
          unitIndex: null,
          readingIndexes: [],
        };
        lectureAssignments.set(lectureNumber, created);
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

  // The Readings page table is prose rather than resources. Create one
  // reading per distinct chapter and attach L# and R# rows to the lecture
  // resources whose titles say "Lecture N". Recitation readings are
  // supplementary; one whose lecture isn't in the ZIP stays unlinked.
  const pageHtml = (slug: string): string => {
    const parsedPage = RawPageSchema.safeParse(json(`pages/${slug}/data.json`));
    const page = parsedPage.success ? parsedPage.data : null;
    return typeof page?.content === "string" ? page.content : "";
  };
  const readingHtml = pageHtml("readings");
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
    const match = /^Lecture\s+(\d+)\b/i.exec(assignment.title);
    if (!match) continue;
    const indexes = lectureReadings.get(Number(match[1]));
    if (!indexes) continue;
    assignment.readingIndexes = [...new Set([...assignment.readingIndexes, ...indexes])].sort(
      (a, b) => a - b,
    );
  }

  // Session tables are the course's own syllabus: each lecture session names
  // the subject it covers. Calendar quiz/exam rows split the ordered lectures
  // into units; a course without those rows falls back to chunks of five.
  // Readings subjects fill any gaps, while calendar rows win on conflicts.
  const calendarHtml = pageHtml("calendar");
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
    const match = /^Lecture\s+(\d+)\b/i.exec(assignment.title);
    if (match?.[1] !== undefined) lectureNumbersInCourse.add(Number(match[1]));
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
      } else if (closesUnit(row.session)) {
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
    const match = /^Lecture\s+(\d+)\b/i.exec(assignment.title);
    const lecture = match?.[1] !== undefined ? Number(match[1]) : null;
    if (lecture === null) continue;
    assignment.unitIndex = unitIndexByLecture.get(lecture) ?? null;
    checkpointByAssignment.set(assignment, lecture);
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
        if (/\bout\b/.test(entry) && !/\bdue\b/.test(entry)) continue;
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
    manifest: { title, description, sourceUrl, thumbnailUrl, units: derivedUnits, readings, assignments },
    warnings,
  };
}
