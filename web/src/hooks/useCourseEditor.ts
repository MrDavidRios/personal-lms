import { useCallback, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import {
  applyTopic,
  newDraft,
  newTopicDraft,
  planSave,
  planTopicSave,
  removeDrafts,
  toDraft,
  toFields,
  toTopicDraft,
  type Draft,
  type DraftStatus,
  type TopicDraft,
} from "@/lib/drafts";
import { errorMessage } from "@/lib/errors";
import { useUsername } from "@/session";
import type { AssignmentDto, AssignmentKind, CourseDto, TopicDto } from "@shared/model";

type Options = {
  course: CourseDto;
  assignments: AssignmentDto[];
  topics: TopicDto[];
  onSaved: () => Promise<void>;
};

// Editor state and persistence live outside the view. Every assignment remains
// a local draft until save() sends the planned changes to the API.
export function useCourseEditor({ course, assignments, topics, onSaved }: Options) {
  const username = useUsername();
  const [title, setTitle] = useState(course.title);
  const [description, setDescription] = useState(course.description ?? "");
  const [thumbnailUrl, setThumbnailUrl] = useState(course.thumbnailUrl ?? "");
  const [drafts, setDrafts] = useState<Draft[]>(() => assignments.map(toDraft));
  const [topicDrafts, setTopicDrafts] = useState<TopicDraft[]>(() => topics.map(toTopicDraft));
  const [saving, setSaving] = useState(false);
  // Only the latest bulk edit is undoable: starting another commits the first.
  const undoToast = useRef<string | number | null>(null);

  const detailsChanged =
    title.trim() !== course.title ||
    (description.trim() || null) !== course.description ||
    (thumbnailUrl.trim() || null) !== course.thumbnailUrl;
  const plan = useMemo(() => planSave(drafts, assignments), [drafts, assignments]);
  // Which drafts still differ from the saved course, so cards can say so.
  const draftStatusByKey = useMemo(() => {
    const statuses = new Map<string, DraftStatus>();
    for (const draft of plan.create) statuses.set(draft.key, "new");
    for (const draft of plan.update) statuses.set(draft.key, "edited");
    return statuses;
  }, [plan]);
  const topicPlan = useMemo(() => planTopicSave(topicDrafts, topics), [topicDrafts, topics]);
  const topicChangeCount = topicPlan.create.length + topicPlan.update.length + topicPlan.remove.length;
  const dirty =
    detailsChanged || topicChangeCount > 0 || plan.create.length + plan.update.length + plan.remove.length > 0;
  const changeSummary = [
    detailsChanged ? "Course details" : null,
    topicChangeCount ? `${topicChangeCount} topic${topicChangeCount === 1 ? "" : "s"}` : null,
    plan.create.length ? `${plan.create.length} new` : null,
    plan.update.length ? `${plan.update.length} edited` : null,
    plan.remove.length ? `${plan.remove.length} removed` : null,
  ].filter(Boolean).join(" · ");

  const addDraft = useCallback((kind: AssignmentKind = "homework", topicKey: string | null = null) => {
    setDrafts((current) => [...current, newDraft(kind, topicKey)]);
  }, []);

  // Readings are created inline from the lecture/assignment that owns them and
  // linked immediately; existing readings can be shared between any parents.
  const addReadingTo = useCallback((parentKey: string) => {
    setDrafts((current) => {
      const reading = newDraft("reading");
      return [
        ...current.map((draft) =>
          draft.key === parentKey
            ? { ...draft, readingIds: [...new Set([...draft.readingIds, reading.key])] }
            : draft,
        ),
        reading,
      ];
    });
  }, []);

  const linkReading = useCallback((parentKey: string, readingKey: string) => {
    setDrafts((current) =>
      current.map((draft) =>
        draft.key === parentKey && !draft.readingIds.includes(readingKey)
          ? { ...draft, readingIds: [...draft.readingIds, readingKey] }
          : draft,
      ),
    );
  }, []);

  const unlinkReading = useCallback((parentKey: string, readingKey: string) => {
    setDrafts((current) =>
      current.map((draft) =>
        draft.key === parentKey
          ? { ...draft, readingIds: draft.readingIds.filter((ref) => ref !== readingKey) }
          : draft,
      ),
    );
  }, []);

  const addTopic = useCallback(() => {
    setTopicDrafts((current) => [
      ...current,
      newTopicDraft(current.reduce((max, topic) => Math.max(max, topic.position), -1) + 1),
    ]);
  }, []);

  const updateTopic = useCallback((key: string, patch: Partial<Pick<TopicDraft, "title" | "position">>) => {
    setTopicDrafts((current) =>
      current.map((topic) => (topic.key === key ? { ...topic, ...patch } : topic)),
    );
  }, []);

  const removeTopic = useCallback((key: string) => {
    setTopicDrafts((current) => current.filter((topic) => topic.key !== key));
    setDrafts((current) =>
      current.map((draft) => (draft.topicKey === key ? { ...draft, topicKey: null } : draft)),
    );
  }, []);

  const updateDraft = useCallback((key: string, next: Draft) => {
    setDrafts((current) => current.map((draft) => (draft.key === key ? next : draft)));
  }, []);

  const clearUndo = useCallback(() => {
    if (undoToast.current === null) return;
    toast.dismiss(undoToast.current);
    undoToast.current = null;
  }, []);

  // Each bulk edit gets its own three-second window. Starting another edit, or
  // saving/discarding, commits the previous one and closes that window.
  const queueUndo = useCallback(
    (message: string, restore: () => void) => {
      clearUndo();
      undoToast.current = toast(message, {
        duration: 3000,
        action: {
          label: "Undo",
          onClick: () => {
            undoToast.current = null;
            restore();
          },
        },
      });
    },
    [clearUndo],
  );

  // Bulk changes update drafts immediately, before save, so the footer summary
  // and the existing save plan pick them up without a new persistence path.
  const moveToTopic = useCallback(
    (keys: ReadonlySet<string>, topicKey: string | null) => {
      const count = drafts.filter((draft) => keys.has(draft.key)).length;
      if (!count) return;
      const before = drafts;
      setDrafts(applyTopic(before, keys, topicKey));
      const topic = topicKey ? topicDrafts.find((item) => item.key === topicKey) : undefined;
      const target = topicKey ? `“${topic?.title.trim() || "Untitled topic"}”` : "No topic";
      queueUndo(
        `Moved ${count} ${count === 1 ? "assignment" : "assignments"} to ${target}`,
        () => setDrafts(before),
      );
    },
    [drafts, topicDrafts, queueUndo],
  );

  const removeMany = useCallback(
    (keys: ReadonlySet<string>) => {
      const count = drafts.filter((draft) => keys.has(draft.key)).length;
      if (!count) return;
      const before = drafts;
      setDrafts(removeDrafts(before, keys));
      queueUndo(
        `Removed ${count} ${count === 1 ? "assignment" : "assignments"}`,
        () => setDrafts(before),
      );
    },
    [drafts, queueUndo],
  );

  const removeDraft = useCallback((key: string) => {
    setDrafts((current) => removeDrafts(current, new Set([key])));
  }, []);

  const discard = useCallback(() => {
    clearUndo();
    setTitle(course.title);
    setDescription(course.description ?? "");
    setThumbnailUrl(course.thumbnailUrl ?? "");
    setDrafts(assignments.map(toDraft));
    setTopicDrafts(topics.map(toTopicDraft));
  }, [clearUndo, course, assignments, topics]);

  async function save() {
    if (!title.trim()) {
      toast.error("The course needs a title");
      return;
    }
    if (topicDrafts.some((topic) => !topic.title.trim())) {
      toast.error("Every topic needs a title");
      return;
    }
    const topicNames = topicDrafts.map((topic) => topic.title.trim().toLowerCase());
    if (new Set(topicNames).size !== topicNames.length) {
      toast.error("Topic names must be unique in this course");
      return;
    }
    if (drafts.some((draft) => draft.kind === "reading" && !draft.title.trim())) {
      toast.error("Every reading needs a title");
      return;
    }
    if (drafts.some((draft) => draft.kind !== "reading" && !draft.title.trim())) {
      toast.error("Every assignment needs a title");
      return;
    }

    clearUndo();
    setSaving(true);
    try {
      if (detailsChanged) {
        await api.updateCourse(username, course.id, {
          title: title.trim(),
          description: description.trim() || null,
          thumbnailUrl: thumbnailUrl.trim() || null,
        });
      }

      const topicIds = new Map<string, string>();
      for (const topic of topicDrafts) {
        if (topic.id) topicIds.set(topic.key, topic.id);
      }
      for (const topic of topicPlan.create) {
        const created = await api.createTopic(username, course.id, topic.title.trim());
        topicIds.set(topic.key, created.id);
        setTopicDrafts((current) =>
          current.map((draft) => (draft.key === topic.key ? { ...draft, id: created.id } : draft)),
        );
      }
      for (const topic of topicPlan.update) {
        if (topic.id === undefined) throw new Error("topic update missing id");
        const updated = await api.updateTopic(username, course.id, topic.id, {
          title: topic.title.trim(),
          position: topic.position,
        });
        topicIds.set(topic.key, updated.id);
      }

      const topicIdFor = (key: string | null) => (key === null ? null : topicIds.get(key) ?? null);

      // A new reading may be linked by a new or edited parent in the same save.
      // Create readings first, then resolve draft keys to the ids the server
      // assigned before sending parent fields.
      const readingIdByKey = new Map<string, string>();
      for (const draft of drafts) {
        if (draft.kind === "reading" && draft.id) readingIdByKey.set(draft.key, draft.id);
      }
      const readingIdFor = (ref: string) => readingIdByKey.get(ref) ?? ref;

      for (const draft of plan.create.filter((item) => item.kind === "reading")) {
        const created = await api.createAssignment(username, course.id, toFields(draft, null));
        readingIdByKey.set(draft.key, created.id);
        setDrafts((current) =>
          current.map((item) => (item.key === draft.key ? { ...item, id: created.id } : item)),
        );
      }
      for (const draft of plan.create.filter((item) => item.kind !== "reading")) {
        const created = await api.createAssignment(
          username,
          course.id,
          toFields(draft, topicIdFor(draft.topicKey), readingIdFor),
        );
        setDrafts((current) =>
          current.map((item) => (item.key === draft.key ? { ...item, id: created.id } : item)),
        );
      }
      for (const draft of plan.update.filter((item) => item.kind === "reading")) {
        if (draft.id === undefined) throw new Error("reading update missing id");
        await api.updateAssignment(username, draft.id, toFields(draft, null));
      }
      for (const draft of plan.update.filter((item) => item.kind !== "reading")) {
        if (draft.id === undefined) throw new Error("assignment update missing id");
        await api.updateAssignment(
          username,
          draft.id,
          toFields(draft, topicIdFor(draft.topicKey), readingIdFor),
        );
      }
      for (const assignment of plan.remove) await api.deleteAssignment(username, assignment.id);
      for (const topic of topicPlan.remove) {
        await api.deleteTopic(username, course.id, topic.id);
      }
      toast.success("Saved");
    } catch (err) {
      toast.error(errorMessage(err, "Could not save"));
    } finally {
      // Reload either way so the page shows what the server actually has.
      await onSaved();
      setSaving(false);
    }
  }

  return {
    title,
    description,
    thumbnailUrl,
    drafts,
    draftStatusByKey,
    saving,
    dirty,
    changeSummary,
    topicDrafts,
    discard,
    addTopic,
    updateTopic,
    removeTopic,
    setTitle,
    setDescription,
    setThumbnailUrl,
    addDraft,
    addReadingTo,
    linkReading,
    unlinkReading,
    updateDraft,
    removeDraft,
    moveToTopic,
    removeMany,
    save,
  };
}
