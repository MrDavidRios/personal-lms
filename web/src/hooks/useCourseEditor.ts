import { useCallback, useEffect, useMemo, useReducer, useRef } from "react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import {
  planSave,
  planTopicSave,
  toFields,
  type Draft,
  type DraftStatus,
  type TopicDraft,
} from "@/lib/drafts";
import { createEditorState, editorReducer, type EditorSource } from "@/lib/editor-state";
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
  const source = useMemo<EditorSource>(() => ({ course, assignments, topics }), [course, assignments, topics]);
  const [state, dispatch] = useReducer(editorReducer, source, createEditorState);
  const syncedSource = useRef(source);
  const undoToast = useRef<string | number | null>(null);

  // Edits are locked while saving, so a server refresh can replace the whole
  // editor snapshot without losing in-progress work.
  useEffect(() => {
    if (syncedSource.current === source) return;
    syncedSource.current = source;
    dispatch({ type: "reset", source });
  }, [source]);

  const { title, description, thumbnailUrl, drafts, topicDrafts, saving } = state;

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

  const setTitle = useCallback((value: string) => dispatch({ type: "details/title", value }), []);
  const setDescription = useCallback((value: string) => dispatch({ type: "details/description", value }), []);
  const setThumbnailUrl = useCallback((value: string) => dispatch({ type: "details/thumbnailUrl", value }), []);

  const addDraft = useCallback((kind: AssignmentKind = "homework", topicKey: string | null = null) => {
    dispatch({ type: "draft/add", kind, topicKey });
  }, []);

  // Readings are created inline from the lecture/assignment that owns them and
  // linked immediately; existing readings can be shared between any parents.
  const addReadingTo = useCallback((parentKey: string) => {
    dispatch({ type: "draft/addReadingTo", parentKey });
  }, []);

  const linkReading = useCallback((parentKey: string, readingKey: string) => {
    dispatch({ type: "draft/linkReading", parentKey, readingKey });
  }, []);

  const unlinkReading = useCallback((parentKey: string, readingKey: string) => {
    dispatch({ type: "draft/unlinkReading", parentKey, readingKey });
  }, []);

  const addTopic = useCallback(() => dispatch({ type: "topic/add" }), []);

  const updateTopic = useCallback((key: string, patch: Partial<Pick<TopicDraft, "title" | "position">>) => {
    dispatch({ type: "topic/update", key, patch });
  }, []);

  const removeTopic = useCallback((key: string) => {
    dispatch({ type: "topic/remove", key });
  }, []);

  const updateDraft = useCallback((key: string, next: Draft) => {
    dispatch({ type: "draft/update", key, draft: next });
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
      dispatch({ type: "draft/moveToTopic", keys, topicKey });
      const topic = topicKey ? topicDrafts.find((item) => item.key === topicKey) : undefined;
      const target = topicKey ? `“${topic?.title.trim() || "Untitled topic"}”` : "No topic";
      queueUndo(
        `Moved ${count} ${count === 1 ? "assignment" : "assignments"} to ${target}`,
        () => dispatch({ type: "draft/replace", drafts: before }),
      );
    },
    [drafts, topicDrafts, queueUndo],
  );

  const setHiddenMany = useCallback(
    (keys: ReadonlySet<string>, hidden: boolean) => {
      const count = drafts.filter((draft) => keys.has(draft.key) && draft.kind !== "reading").length;
      if (!count) return;
      const before = drafts;
      dispatch({ type: "draft/setHidden", keys, hidden });
      queueUndo(
        `${hidden ? "Hid" : "Showed"} ${count} ${count === 1 ? "assignment" : "assignments"} ${
          hidden ? "from" : "to"
        } students`,
        () => dispatch({ type: "draft/replace", drafts: before }),
      );
    },
    [drafts, queueUndo],
  );

  const removeMany = useCallback(
    (keys: ReadonlySet<string>) => {
      const count = drafts.filter((draft) => keys.has(draft.key)).length;
      if (!count) return;
      const before = drafts;
      dispatch({ type: "draft/removeMany", keys });
      queueUndo(
        `Removed ${count} ${count === 1 ? "assignment" : "assignments"}`,
        () => dispatch({ type: "draft/replace", drafts: before }),
      );
    },
    [drafts, queueUndo],
  );

  const removeDraft = useCallback((key: string) => {
    dispatch({ type: "draft/remove", key });
  }, []);

  const discard = useCallback(() => {
    clearUndo();
    dispatch({ type: "reset", source });
  }, [clearUndo, source]);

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
    dispatch({ type: "saving/set", saving: true });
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
        if (topic.id !== null) topicIds.set(topic.key, topic.id);
      }
      for (const topic of topicPlan.create) {
        const created = await api.createTopic(username, course.id, topic.title.trim());
        topicIds.set(topic.key, created.id);
        dispatch({ type: "topic/markSaved", key: topic.key, id: created.id });
      }
      for (const topic of topicPlan.update) {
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
      const lectureIdByKey = new Map<string, string>();
      for (const draft of drafts) {
        if (draft.kind === "reading" && draft.id !== null) readingIdByKey.set(draft.key, draft.id);
        if (draft.kind === "lecture" && draft.id !== null) lectureIdByKey.set(draft.key, draft.id);
      }
      const readingIdFor = (ref: string) => readingIdByKey.get(ref) ?? ref;
      const topicLinkFor = (ref: string) => topicIds.get(ref) ?? ref;
      const lectureIdFor = (ref: string) => lectureIdByKey.get(ref) ?? ref;

      for (const draft of plan.create.filter((item) => item.kind === "reading")) {
        const created = await api.createAssignment(username, course.id, toFields(draft, null));
        readingIdByKey.set(draft.key, created.id);
        dispatch({ type: "draft/markSaved", key: draft.key, id: created.id });
      }
      // Create lectures before exams so an exam can link a lecture added in the
      // same save.
      for (const draft of plan.create.filter((item) => item.kind !== "reading" && item.kind !== "exam")) {
        const created = await api.createAssignment(
          username,
          course.id,
          toFields(draft, topicIdFor(draft.topicKey), readingIdFor, topicLinkFor, lectureIdFor),
        );
        if (draft.kind === "lecture") lectureIdByKey.set(draft.key, created.id);
        dispatch({ type: "draft/markSaved", key: draft.key, id: created.id });
      }
      for (const draft of plan.create.filter((item) => item.kind === "exam")) {
        await api.createAssignment(
          username,
          course.id,
          toFields(draft, topicIdFor(draft.topicKey), readingIdFor, topicLinkFor, lectureIdFor),
        );
      }
      for (const draft of plan.update.filter((item) => item.kind === "reading")) {
        await api.updateAssignment(username, draft.id, toFields(draft, null));
      }
      for (const draft of plan.update.filter((item) => item.kind !== "reading" && item.kind !== "exam")) {
        await api.updateAssignment(
          username,
          draft.id,
          toFields(draft, topicIdFor(draft.topicKey), readingIdFor, topicLinkFor, lectureIdFor),
        );
      }
      for (const draft of plan.update.filter((item) => item.kind === "exam")) {
        await api.updateAssignment(
          username,
          draft.id,
          toFields(draft, topicIdFor(draft.topicKey), readingIdFor, topicLinkFor, lectureIdFor),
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
      try {
        await onSaved();
      } catch (err) {
        toast.error(errorMessage(err, "Could not reload course"));
      }
      dispatch({ type: "saving/set", saving: false });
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
    setHiddenMany,
    removeMany,
    save,
  };
}
