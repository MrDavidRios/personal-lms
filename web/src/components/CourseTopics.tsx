import { Plus, Trash2 } from "lucide-react";
import { useEffect, useRef } from "react";
import { EditorSettingsCard } from "@/components/EditorSettingsCard";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import type { TopicDraft } from "@/lib/drafts";

type Props = {
  topics: TopicDraft[];
  onAdd: () => void;
  onUpdate: (key: string, patch: Partial<Pick<TopicDraft, "title">>) => void;
  onRemove: (key: string) => void;
};

export default function CourseTopics({ topics, onAdd, onUpdate, onRemove }: Props) {
  const inputs = useRef(new Map<string, HTMLInputElement>());
  const focusNewTopic = useRef(false);
  const canAdd = topics.length === 0 || Boolean(topics.at(-1)?.title.trim());

  useEffect(() => {
    if (!focusNewTopic.current) return;
    const last = topics.at(-1);
    if (last) inputs.current.get(last.key)?.focus();
    focusNewTopic.current = false;
  }, [topics]);

  function addTopic() {
    if (!canAdd) return;
    focusNewTopic.current = true;
    onAdd();
  }

  return (
    <EditorSettingsCard title="Topics" description="Group readings, assignments, and projects by subject.">
      <div className="flex flex-col gap-2">
        {topics.map((topic, index) => (
          <div key={topic.key} className="flex items-center gap-2">
            <Input
              ref={(element) => {
                if (element) inputs.current.set(topic.key, element);
                else inputs.current.delete(topic.key);
              }}
              value={topic.title}
              onChange={(event) => onUpdate(topic.key, { title: event.target.value })}
              onKeyDown={(event) => {
                if (event.key !== "Enter") return;
                event.preventDefault();
                addTopic();
              }}
              placeholder={`Topic ${index + 1}`}
              aria-label={`Topic ${index + 1} title`}
            />
            <Button
              variant="ghost"
              size="icon"
              onClick={() => onRemove(topic.key)}
              aria-label={`Remove ${topic.title.trim() || `topic ${index + 1}`}`}
            >
              <Trash2 />
            </Button>
          </div>
        ))}
        <Button variant="outline" size="sm" onClick={addTopic} disabled={!canAdd}>
          <Plus /> Add topic
        </Button>
      </div>
    </EditorSettingsCard>
  );
}
