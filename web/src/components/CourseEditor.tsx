import { Plus } from "lucide-react";
import { toast } from "sonner";
import AddStudent from "@/components/AddStudent";
import AssignmentCard from "@/components/AssignmentCard";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { Label } from "@/components/ui/Label";
import { Textarea } from "@/components/ui/Textarea";
import { useCourseEditor } from "@/hooks/useCourseEditor";
import type { AssignmentDto, CourseDto } from "@shared/model";

type Props = {
  course: CourseDto;
  assignments: AssignmentDto[];
  onSaved: () => Promise<void>;
};

// Teacher view. State and persistence are handled by useCourseEditor.
export default function CourseEditor({ course, assignments, onSaved }: Props) {
  const editor = useCourseEditor({ course, assignments, onSaved });
  const link = `${window.location.origin}/courses/${course.id}`;

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(link);
      toast.success("Link copied");
    } catch {
      toast.error("Could not copy; select the link and copy it manually");
    }
  }

  return (
    // Full-height column: the form area scrolls, the save footer stays pinned
    // to the bottom of the window no matter how many assignments there are.
    <div className="flex h-full min-h-0 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-6 sm:px-6 lg:px-8">
        {/* Wide screens: settings stay in a sticky rail while the assignment
            list, the part that actually gets long, scrolls beside it. */}
        <div className="flex flex-col gap-6 lg:grid lg:grid-cols-[22rem_minmax(0,1fr)] lg:items-start lg:gap-8">
          <aside className="flex flex-col gap-6 lg:sticky lg:top-0">
            <Card>
              <CardHeader>
                <CardTitle>Course details</CardTitle>
                <CardDescription>
                  Share this link so people can join:{" "}
                  <button type="button" onClick={copyLink} className="break-all text-left underline">
                    {link}
                  </button>
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-4">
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
              </CardContent>
            </Card>

            <AddStudent courseId={course.id} />
          </aside>

          <section className="flex min-w-0 flex-col gap-3">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold">Assignments</h2>
              <Button variant="outline" size="sm" onClick={editor.addDraft}>
                <Plus /> Add assignment
              </Button>
            </div>
            {editor.drafts.length === 0 && <p className="text-muted-foreground">No assignments yet.</p>}
            {editor.drafts.length > 0 && (
              <div className="grid items-start gap-3 2xl:grid-cols-2">
                {editor.drafts.map((draft) => (
                  <AssignmentCard
                    key={draft.key}
                    draft={draft}
                    onChange={(next) => editor.updateDraft(draft.key, next)}
                    onRemove={() => editor.removeDraft(draft.key)}
                  />
                ))}
              </div>
            )}
          </section>
        </div>
      </div>

      <div className="flex shrink-0 items-center justify-end gap-3 border-t bg-background px-4 py-3 sm:px-6 lg:px-8">
        {editor.dirty && !editor.saving && <span className="text-sm text-muted-foreground">Unsaved changes</span>}
        <Button onClick={editor.save} disabled={!editor.dirty || editor.saving}>
          {editor.saving ? "Saving…" : "Save"}
        </Button>
      </div>
    </div>
  );
}
