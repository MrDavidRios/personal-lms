import {
  ArrowLeft,
  BookOpen,
  ChevronsDownUp,
  ChevronsUpDown,
  ClipboardList,
  Eye,
  FolderKanban,
  Plus,
} from "lucide-react";
import { Tabs } from "radix-ui";
import { useCallback, useMemo, useState } from "react";
import { Link } from "react-router";
import AssignmentCard from "@/components/AssignmentCard";
import CourseSharing from "@/components/CourseSharing";
import CourseTopics from "@/components/CourseTopics";
import { EditorSettingsCard } from "@/components/EditorSettingsCard";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Label } from "@/components/ui/Label";
import { Textarea } from "@/components/ui/Textarea";
import { useCourseEditor } from "@/hooks/useCourseEditor";
import type { Draft } from "@/lib/drafts";
import type { AssignmentDto, AssignmentKind, CourseDto, TopicDto } from "@shared/model";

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
  topics: TopicDto[];
  onSaved: () => Promise<void>;
  /** Offered only to a person who also holds the student role in this course. */
  onSwitchView?: () => void;
};

// Teacher view. State and persistence are handled by useCourseEditor.
export default function CourseEditor({ course, assignments, topics, onSaved, onSwitchView }: Props) {
  const editor = useCourseEditor({ course, assignments, topics, onSaved });
  const [activeKind, setActiveKind] = useState<AssignmentKind>(
    () => TABS.find((tab) => assignments.some((assignment) => assignment.kind === tab.kind))?.kind ?? "homework",
  );
  const activeIndex = Math.max(0, TABS.findIndex((tab) => tab.kind === activeKind));

  const readingKey = editor.drafts
    .filter((draft) => draft.kind === "reading" && draft.id)
    .map((draft) => `${draft.id}:${draft.title}`)
    .join("|");
  const savedReadings = useMemo(
    () =>
      editor.drafts
        .filter((draft) => draft.kind === "reading" && draft.id)
        .map((draft) => ({ id: draft.id!, title: draft.title.trim() || "Untitled reading" })),
    [readingKey],
  );

  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(() => new Set());
  const isOpen = (key: string) => !collapsed.has(key);

  const setDraftOpen = useCallback((key: string, open: boolean) => {
    setCollapsed((current) => {
      if (current.has(key) === !open) return current;
      const next = new Set(current);
      if (open) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);

  const setAllOpen = useCallback((keys: string[], open: boolean) => {
    setCollapsed((current) => {
      const next = new Set(current);
      for (const key of keys) {
        if (open) next.delete(key);
        else next.add(key);
      }
      return next;
    });
  }, []);

  function renderGroup(id: string, title: string | null, groupDrafts: Draft[]) {
    const allCollapsed = groupDrafts.every((draft) => !isOpen(draft.key));
    const toggleLabel = allCollapsed ? "Expand all" : "Collapse all";
    return (
      <section key={id} className="flex flex-col">
        <div className="sticky top-0 z-10 -mx-4 mb-2 flex min-h-9 items-center justify-between gap-2 bg-background px-4 pt-1 pb-1 sm:-mx-6 sm:px-6 lg:-mx-7 lg:px-7">
          {title && <h3 className="text-sm font-medium text-muted-foreground">{title}</h3>}
          <Button
            variant="ghost"
            size="icon-sm"
            className="ml-auto text-muted-foreground active:translate-y-0! active:bg-border"
            onClick={() => setAllOpen(groupDrafts.map((draft) => draft.key), allCollapsed)}
            aria-label={toggleLabel}
            title={toggleLabel}
          >
            {allCollapsed ? <ChevronsUpDown aria-hidden="true" /> : <ChevronsDownUp aria-hidden="true" />}
          </Button>
        </div>
        <div className="flex flex-col gap-2">
          {groupDrafts.map((draft) => (
            <AssignmentCard
              key={draft.key}
              draft={draft}
              topics={editor.topicDrafts}
              readings={savedReadings}
              open={isOpen(draft.key)}
              status={editor.draftStatusByKey.get(draft.key)}
              onOpenChange={setDraftOpen}
              onChange={editor.updateDraft}
              onRemove={editor.removeDraft}
            />
          ))}
        </div>
      </section>
    );
  }

  return (
    // Only the form area scrolls; course context and save actions stay visible.
    <div className="flex h-full min-h-0 flex-col">
      <header className="shrink-0 border-b bg-background px-4 py-3 sm:px-6 lg:px-8">
        <div className="mx-auto flex w-full items-center gap-4">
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
          {onSwitchView && (
            <Button
              variant="outline"
              size="sm"
              className="ml-auto shrink-0"
              onClick={onSwitchView}
              disabled={editor.dirty}
              title={
                editor.dirty
                  ? "Save or discard your changes to see the student view"
                  : "See the course the way a student does"
              }
            >
              <Eye aria-hidden="true" /> Student view
            </Button>
          )}
        </div>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 sm:px-6 lg:px-8">
        <div className="w-full py-6">
          {/* The sidebar keeps to the left edge and the assignments take every
              remaining pixel; wide screens should not waste them on margins. */}
          <div className="flex flex-col gap-6 lg:grid lg:grid-cols-[20rem_minmax(0,1fr)] lg:items-start lg:gap-8 2xl:grid-cols-[24rem_minmax(0,1fr)]">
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

              <CourseTopics
                topics={editor.topicDrafts}
                onAdd={editor.addTopic}
                onUpdate={editor.updateTopic}
                onRemove={editor.removeTopic}
              />

              <CourseSharing courseId={course.id} roles={course.roles} onChanged={onSaved} />
            </aside>

            <section aria-labelledby="assignments-heading" className="flex w-full min-w-0 flex-col gap-4">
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
                          {editor.topicDrafts.map((topic) => {
                            const topicAssignments = drafts.filter((draft) => draft.topicKey === topic.key);
                            if (!topicAssignments.length) return null;
                            return renderGroup(
                              `topic-${topic.key}`,
                              topic.title.trim() || "Untitled topic",
                              topicAssignments,
                            );
                          })}
                          {(() => {
                            const knownKeys = new Set(editor.topicDrafts.map((topic) => topic.key));
                            const uncategorized = drafts.filter(
                              (draft) => !draft.topicKey || !knownKeys.has(draft.topicKey),
                            );
                            if (!uncategorized.length) return null;
                            return renderGroup(
                              "uncategorized",
                              editor.topicDrafts.length > 0 ? "Uncategorized" : null,
                              uncategorized,
                            );
                          })()}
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
