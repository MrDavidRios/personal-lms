import { useState } from "react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { newDraft, planSave, toDraft, toFields, type Draft } from "@/lib/drafts";
import { errorMessage } from "@/lib/errors";
import { useUsername } from "@/session";
import type { AssignmentDto, CourseDto } from "@shared/model";

type Options = {
  course: CourseDto;
  assignments: AssignmentDto[];
  onSaved: () => Promise<void>;
};

// Editor state and persistence live outside the view. Every assignment remains
// a local draft until save() sends the planned changes to the API.
export function useCourseEditor({ course, assignments, onSaved }: Options) {
  const username = useUsername();
  const [title, setTitle] = useState(course.title);
  const [description, setDescription] = useState(course.description ?? "");
  const [drafts, setDrafts] = useState<Draft[]>(() => assignments.map(toDraft));
  const [saving, setSaving] = useState(false);

  const detailsChanged = title.trim() !== course.title || (description.trim() || null) !== course.description;
  const plan = planSave(drafts, assignments);
  const dirty = detailsChanged || plan.create.length + plan.update.length + plan.remove.length > 0;

  function addDraft() {
    setDrafts((current) => [...current, newDraft()]);
  }

  function updateDraft(key: string, next: Draft) {
    setDrafts((current) => current.map((draft) => (draft.key === key ? next : draft)));
  }

  function removeDraft(key: string) {
    setDrafts((current) => current.filter((draft) => draft.key !== key));
  }

  async function save() {
    if (!title.trim()) {
      toast.error("The course needs a title");
      return;
    }
    if (drafts.some((draft) => !draft.title.trim())) {
      toast.error("Every assignment needs a title");
      return;
    }

    setSaving(true);
    try {
      if (detailsChanged) {
        await api.updateCourse(username, course.id, {
          title: title.trim(),
          description: description.trim() || null,
        });
      }
      for (const draft of plan.create) await api.createAssignment(username, course.id, toFields(draft));
      for (const draft of plan.update) await api.updateAssignment(username, draft.id!, toFields(draft));
      for (const assignment of plan.remove) await api.deleteAssignment(username, assignment.id);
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
    drafts,
    saving,
    dirty,
    setTitle,
    setDescription,
    addDraft,
    updateDraft,
    removeDraft,
    save,
  };
}
