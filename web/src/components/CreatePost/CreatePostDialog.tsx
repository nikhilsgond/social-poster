import * as React from "react";
import type { Post } from "@/types/post";
import type { AddPostDetailedResult, NewPost } from "@/context/PostContext";
import { isPublishingPlatform } from "@/lib/contentTypes";
import { FormDialog } from "@/components/app/FormDialog";
import { DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { CreatePostWorkflow } from "./CreatePostWorkflow";
import { BulkImportModal } from "../BulkImport/BulkImportModal";
import { StrategyWorkflow } from "./StrategyWorkflow";

export type CreateWorkflowMode = "single" | "json" | "strategy";

interface CreatePostDialogProps {
  open: boolean;
  mode: CreateWorkflowMode;
  onModeChange: (mode: CreateWorkflowMode) => void;
  preset?: { date?: string; platform?: Post["platform"] } | null;
  posts: Post[];
  onCreate: (post: NewPost) => Promise<AddPostDetailedResult>;
  onClose: () => void;
}

const DESCRIPTIONS: Record<CreateWorkflowMode, string> = {
  single: "One piece of content, scheduled to one or more platforms.",
  json: "Validate and schedule many posts from a JSON file.",
  strategy: "Reuse a saved set of destinations and times.",
};

/**
 * One dialog for all three create workflows. Each stays mounted while the
 * dialog is open, so switching tabs keeps what was typed.
 */
export function CreatePostDialog({ open, mode, onModeChange, preset, posts, onCreate, onClose }: CreatePostDialogProps) {
  const [dirty, setDirty] = React.useState<Record<CreateWorkflowMode, boolean>>({ single: false, json: false, strategy: false });
  const [busy, setBusy] = React.useState(false);
  const setDirtyFor = React.useCallback((key: CreateWorkflowMode) => (value: boolean) => setDirty((current) => current[key] === value ? current : { ...current, [key]: value }), []);
  const singleDirty = React.useMemo(() => setDirtyFor("single"), [setDirtyFor]);
  const jsonDirty = React.useMemo(() => setDirtyFor("json"), [setDirtyFor]);
  const strategyDirty = React.useMemo(() => setDirtyFor("strategy"), [setDirtyFor]);

  return (
    <FormDialog open={open} onClose={onClose} dirty={dirty.single || dirty.json || dirty.strategy} busy={busy} className={cn("sm:transition-[max-width] sm:duration-large", mode === "single" ? "sm:max-w-3xl" : "sm:max-w-6xl")}>
      <Tabs value={mode} onValueChange={(value) => onModeChange(value as CreateWorkflowMode)} className="flex min-h-0 flex-1 flex-col">
        <DialogHeader className="gap-3">
          <div>
            <DialogTitle>Create post</DialogTitle>
            <DialogDescription>{DESCRIPTIONS[mode]}</DialogDescription>
          </div>
          <TabsList aria-label="Create workflow" className="w-fit">
            <TabsTrigger value="single" disabled={busy}>Single</TabsTrigger>
            <TabsTrigger value="json" disabled={busy}>JSON</TabsTrigger>
            <TabsTrigger value="strategy" disabled={busy}>Strategy</TabsTrigger>
          </TabsList>
        </DialogHeader>
        <TabsContent value="single" forceMount className="flex min-h-0 flex-1 flex-col data-[state=inactive]:hidden">
          <CreatePostWorkflow
            posts={posts}
            initialDate={preset?.date}
            initialPlatform={preset?.platform && isPublishingPlatform(preset.platform) ? preset.platform : undefined}
            onCreate={onCreate}
            onProcessingChange={setBusy}
            onDirtyChange={singleDirty}
          />
        </TabsContent>
        <TabsContent value="json" forceMount className="flex min-h-0 flex-1 flex-col data-[state=inactive]:hidden">
          <BulkImportModal posts={posts} onCreate={onCreate} onProcessingChange={setBusy} onDirtyChange={jsonDirty} />
        </TabsContent>
        <TabsContent value="strategy" forceMount className="flex min-h-0 flex-1 flex-col data-[state=inactive]:hidden">
          <StrategyWorkflow posts={posts} onCreate={onCreate} onProcessingChange={setBusy} onDirtyChange={strategyDirty} />
        </TabsContent>
      </Tabs>
    </FormDialog>
  );
}
