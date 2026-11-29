import { ArrowLeft, BookOpen, ClipboardList, FolderKanban, Plus } from "lucide-react";
import { Tabs } from "radix-ui";
import { useState } from "react";
import { Link } from "react-router";
import AssignmentCard from "@/components/AssignmentCard";
import CourseSharing from "@/components/CourseSharing";
import { EditorSettingsCard } from "@/components/EditorSettingsCard";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Label } from "@/components/ui/Label";
import { Textarea } from "@/components/ui/Textarea";
import { useCourseEditor } from "@/hooks/useCourseEditor";
import type { AssignmentDto, AssignmentKind, CourseDto } from "@shared/model";

const TABS = [
  {
    kind: "reading",
    label: "Readings",
    icon: BookOpen,
    addLabel: "Add reading",
    empty: "Add a reading with optional dates and student reminders.",
  },
  {
    kind: "homework",
    label: "Assignments",
    icon: ClipboardList,
    addLabel: "Add assignment",
    empty: "Add an assignment with optional dates and student reminders.",
  },
  {
    kind: "project",
    label: "Projects",
    icon: FolderKanban,
    addLabel: "Add project",
    empty: "Add a project with optional dates and student reminders.",
  },
] as const;

type Props = {
  course: CourseDto;
  assignments: AssignmentDto[];
  onSaved: () => Promise<void>;
};

// Teacher view. State and persistence are handled by useCourseEditor.
export default function CourseEditor({ course, assignments, onSaved }: Props) {
  const editor = useCourseEditor({ course, assignments, onSaved });
  const [activeKind, setActiveKind] = useState<AssignmentKind>(
    () => TABS.find((tab) => assignments.some((assignment) => assignment.kind === tab.kind))?.kind ?? "homework",
  );
  const activeIndex = Math.max(0, TABS.findIndex((tab) => tab.kind === activeKind));

  return (
    // Only the form area scrolls; course context and save actions stay visible.
    <div className="flex h-full min-h-0 flex-col">
      <header className="shrink-0 border-b bg-background px-4 py-3 sm:px-6 lg:px-8">
        <div className="mx-auto flex w-full max-w-7xl items-center gap-4">
          <Link
            to="/"
            className="inline-flex shrink-0 items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft aria-hidden="true" className="size-4" /> Courses
          </Link>
          <h1
            className="min-w-0 truncate border-l pl-4 text-lg font-semibold"
            title={`Edit “${editor.title.trim() || "Untitled course"}”`}
          >
            Edit “{editor.title.trim() || "Untitled course"}”
          </h1>
        </div>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-6 sm:px-6 lg:px-8">
        <div className="mx-auto w-full max-w-7xl">
          <div className="flex flex-col gap-6 lg:grid lg:grid-cols-[19rem_minmax(0,1fr)] lg:items-start lg:gap-8">
            <aside className="flex flex-col gap-4 lg:sticky lg:top-6">
              <EditorSettingsCard title="Course details" description="This information is visible to course members.">
                <div className="flex flex-col gap-4">
                  <div className="flex flex-col gap-2">
                    <Label htmlFor="title">Title</Label>
                    <Input id="title" value={editor.title} onChange={(e) => editor.setTitle(e.target.value)} />
                  </div>
                  <div className="flex flex-col gap-2">
                    <Label htmlFor="description">Description</Label>
                    <Textarea
                      id="description"
                      value={editor.description}
                      onChange={(e) => editor.setDescription(e.target.value)}
                    />
                  </div>
                </div>
              </EditorSettingsCard>

              <CourseSharing courseId={course.id} />
            </aside>

            <section aria-labelledby="assignments-heading" className="flex w-full max-w-4xl min-w-0 flex-col gap-4">
              <h2 id="assignments-heading" className="sr-only">
                Assignments
              </h2>

              <Tabs.Root value={activeKind} onValueChange={(value) => setActiveKind(value as AssignmentKind)}>
                <Tabs.List
                  aria-label="Assignment type"
                  className="relative flex items-center gap-1 rounded-lg bg-muted p-1"
                >
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-y-1 left-1 w-[calc((100%-1rem)/3)] rounded-md bg-card shadow-sm transition-transform duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none"
                    style={{ transform: `translateX(${activeIndex * 100}%) translateX(${activeIndex * 4}px)` }}
                  />
                  {TABS.map((tab) => {
                    const count = editor.drafts.filter((draft) => draft.kind === tab.kind).length;
                    return (
                      <Tabs.Trigger
                        key={tab.kind}
                        value={tab.kind}
                        className="relative z-10 inline-flex min-w-0 flex-1 items-center justify-center gap-1 rounded-md px-2 py-1.5 text-xs font-medium whitespace-nowrap text-muted-foreground transition-colors hover:text-foreground data-[state=active]:text-foreground sm:gap-1.5 sm:px-3 sm:text-sm"
                      >
                        {tab.label}
                        <span className="hidden tabular-nums sm:inline">({count})</span>
                      </Tabs.Trigger>
                    );
                    })}
                </Tabs.List>

                {TABS.map((tab) => {
                  const Icon = tab.icon;
                  const drafts = editor.drafts.filter((draft) => draft.kind === tab.kind);
                  return (
                    <Tabs.Content
                      key={tab.kind}
                      value={tab.kind}
                      forceMount
                      className="mt-4 flex flex-col gap-4 data-[state=inactive]:hidden"
                    >
                      {drafts.length === 0 ? (
                        <div className="flex flex-col items-center rounded-xl border bg-card px-6 py-12 text-center">
                          <div className="rounded-full bg-secondary p-3 text-primary">
                            <Icon aria-hidden="true" className="size-6" />
                          </div>
                          <h3 className="mt-4 font-medium">No {tab.label.toLowerCase()} yet</h3>
                          <p className="mt-1 max-w-sm text-sm text-muted-foreground">{tab.empty}</p>
                          <Button className="mt-5" onClick={() => editor.addDraft(tab.kind)}>
                            <Plus /> {tab.addLabel}
                          </Button>
                        </div>
                      ) : (
                        <>
                          {drafts.map((draft) => (
                            <AssignmentCard
                              key={draft.key}
                              draft={draft}
                              onChange={(next) => editor.updateDraft(draft.key, next)}
                              onRemove={() => editor.removeDraft(draft.key)}
                            />
                          ))}
                          <Button
                            variant="outline"
                            onClick={() => editor.addDraft(tab.kind)}
                            aria-label={tab.addLabel}
                            className="h-10 w-full text-muted-foreground hover:text-foreground"
                          >
                            <Plus /> {tab.addLabel}
                          </Button>
                        </>
                      )}
                    </Tabs.Content>
                  );
                })}
              </Tabs.Root>
            </section>
          </div>
        </div>
      </div>

      <footer className="flex shrink-0 flex-col gap-3 border-t bg-background px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
        <p aria-live="polite" className="text-sm text-muted-foreground">
          {editor.saving ? "Saving changes…" : editor.dirty ? editor.changeSummary : "All changes saved"}
        </p>
        <div className="flex items-center justify-end gap-2">
          {editor.dirty && (
            <Button variant="ghost" onClick={editor.discard} disabled={editor.saving}>
              Discard
            </Button>
          )}
          <Button onClick={editor.save} disabled={!editor.dirty || editor.saving}>
            {editor.saving ? "Saving…" : "Save changes"}
          </Button>
        </div>
      </footer>
    </div>
  );
}
