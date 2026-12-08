import * as React from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Collapsible as CollapsiblePrimitive } from "radix-ui";
import { ChevronRight, Copy, ExternalLink, Trash2 } from "lucide-react";
import type { Post } from "@/types/post";
import { CONTENT_TYPES } from "@/lib/contentTypes";
import { formatMetric, metricNumber, latestSnapshotsByPost } from "@/lib/metrics";
import { formatDate, formatDateTime, formatTime, timeZoneName } from "@/lib/dates";
import { formValuesToChanges, POST_STATUSES, postFormSchema, postToFormValues, textFieldFor, type PostFormInput, type PostFormValues } from "@/lib/postForm";
import { usePostSnapshots } from "@/hooks/usePosts";
import { platformDataMap, PlatformIcon } from "@/components/common/PlatformIcon";
import { FormDialog, useRequestClose } from "@/components/app/FormDialog";
import { DatePicker } from "@/components/app/DatePicker";
import { StatusBadge } from "@/components/app/StatusBadge";
import { PlatformLabel } from "@/components/app/PlatformLabel";
import { Button } from "@/components/ui/button";
import { DialogBody, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { getStatusLabel } from "@/types/post";

const EDITABLE_PLATFORMS = ["ig", "th", "fb", "yt"] as const;
const TEXT_LABEL = { caption: "Caption", content: "Content", description: "Description" } as const;

interface EditPostDialogProps {
  post: Post | null;
  open: boolean;
  onClose: () => void;
  onSave: (id: string, changes: Partial<Post>) => Promise<void>;
  onDelete: (post: Post) => void;
  onReuse: (post: Post) => void;
}

/** Edit a scheduled post, or view a published one (read-only, with performance). */
export function EditPostDialog({ post, open, onClose, onSave, onDelete, onReuse }: EditPostDialogProps) {
  const [dirty, setDirty] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const liveDirty = React.useRef<() => boolean>(() => false);
  if (!post) return null;
  const published = post.status === "published";
  return (
    <FormDialog open={open} onClose={onClose} dirty={!published && dirty} isDirty={() => !published && liveDirty.current()} busy={saving} className="sm:max-w-xl">
      <DialogHeader>
        <DialogTitle className="flex min-w-0 items-center gap-2">
          <PlatformIcon platform={post.platform} />
          <span className="truncate">{published ? "Published post" : "Edit post"}</span>
        </DialogTitle>
        <DialogDescription className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <StatusBadge status={post.status} />
          <span>{platformDataMap[post.platform].name} · {post.contentType || "Post"}</span>
        </DialogDescription>
      </DialogHeader>
      {published
        ? <PublishedDetails post={post} onReuse={onReuse} />
        : <EditForm key={post.id} post={post} dirtyRef={liveDirty} onDirtyChange={setDirty} onSavingChange={setSaving} onSave={onSave} onDelete={onDelete} onReuse={onReuse} onClose={onClose} />}
    </FormDialog>
  );
}

function EditForm({ post, dirtyRef, onDirtyChange, onSavingChange, onSave, onDelete, onReuse, onClose }: {
  post: Post;
  dirtyRef: React.MutableRefObject<() => boolean>;
  onDirtyChange: (dirty: boolean) => void;
  onSavingChange: (saving: boolean) => void;
  onSave: EditPostDialogProps["onSave"];
  onDelete: EditPostDialogProps["onDelete"];
  onReuse: EditPostDialogProps["onReuse"];
  onClose: () => void;
}) {
  const requestClose = useRequestClose();
  const form = useForm<PostFormInput, unknown, PostFormValues>({ resolver: zodResolver(postFormSchema), defaultValues: postToFormValues(post) });
  const { isDirty, isSubmitting } = form.formState;
  dirtyRef.current = () => form.formState.isDirty || Object.keys(form.formState.dirtyFields).length > 0;
  React.useEffect(() => onDirtyChange(isDirty), [isDirty, onDirtyChange]);
  React.useEffect(() => onSavingChange(isSubmitting), [isSubmitting, onSavingChange]);
  React.useEffect(() => () => { onDirtyChange(false); onSavingChange(false); }, [onDirtyChange, onSavingChange]);

  const platform = useWatch({ control: form.control, name: "platform" });
  const textKey = textFieldFor(platform, platform === post.platform ? post : undefined);
  const platforms = (EDITABLE_PLATFORMS as readonly string[]).includes(post.platform) ? EDITABLE_PLATFORMS : [...EDITABLE_PLATFORMS, post.platform];
  const contentTypes = CONTENT_TYPES[platform] || [];

  const submit = form.handleSubmit(async (values) => {
    await onSave(post.id, formValuesToChanges(values, post));
    onClose();
  }, () => {
    // Exaggerated feedback: shake the first invalid field.
    requestAnimationFrame(() => document.querySelector<HTMLElement>("[data-slot=dialog-content] [aria-invalid=true]")?.focus());
  });

  return (
    <Form {...form}>
      <form onSubmit={submit} className="contents" noValidate>
        <DialogBody className="grid gap-4">
          <FormField control={form.control} name="platform" render={({ field }) => (
            <FormItem>
              <FormLabel>Platform</FormLabel>
              <FormControl>
                <ToggleGroup type="single" value={field.value} onValueChange={(value) => { if (value) { field.onChange(value); form.setValue("contentType", "", { shouldDirty: true }); } }} className="w-full sm:w-fit">
                  {platforms.map((key) => (
                    <ToggleGroupItem key={key} value={key} aria-label={platformDataMap[key].name} className="flex-1 sm:flex-none">
                      <PlatformIcon platform={key} />
                      <span className="hidden sm:inline">{platformDataMap[key].name}</span>
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
              </FormControl>
              <FormMessage />
            </FormItem>
          )} />

          <div className="grid gap-4 sm:grid-cols-[1fr_8rem_10rem]">
            <FormField control={form.control} name="date" render={({ field }) => (
              <FormItem>
                <FormLabel>Date</FormLabel>
                <FormControl><DatePicker value={field.value} onChange={field.onChange} /></FormControl>
                <FormMessage />
              </FormItem>
            )} />
            <FormField control={form.control} name="time" render={({ field }) => (
              <FormItem>
                <FormLabel>Time</FormLabel>
                <FormControl><Input type="time" {...field} /></FormControl>
                <FormMessage>{timeZoneName()}</FormMessage>
              </FormItem>
            )} />
            <FormField control={form.control} name="contentType" render={({ field }) => (
              <FormItem>
                <FormLabel>Type</FormLabel>
                <Select value={field.value} onValueChange={field.onChange}>
                  <FormControl><SelectTrigger><SelectValue placeholder="Choose…" /></SelectTrigger></FormControl>
                  <SelectContent>{contentTypes.map((type) => <SelectItem key={type} value={type}>{type}</SelectItem>)}</SelectContent>
                </Select>
                <FormMessage />
              </FormItem>
            )} />
          </div>

          {platform === "yt" ? (
            <FormField control={form.control} name="title" render={({ field }) => (
              <FormItem>
                <FormLabel>Title</FormLabel>
                <FormControl><Input {...field} /></FormControl>
                <FormMessage />
              </FormItem>
            )} />
          ) : (
            <FormField control={form.control} name="topic" render={({ field }) => (
              <FormItem>
                <FormLabel>Topic</FormLabel>
                <FormControl><Input placeholder="Optional, for your reference" {...field} /></FormControl>
                <FormMessage />
              </FormItem>
            )} />
          )}

          <FormField control={form.control} name="text" render={({ field }) => (
            <FormItem>
              <FormLabel>{TEXT_LABEL[textKey]}</FormLabel>
              <FormControl><Textarea rows={5} {...field} /></FormControl>
              <FormMessage />
            </FormItem>
          )} />

          <FormField control={form.control} name="mediaUrl" render={({ field }) => (
            <FormItem>
              <FormLabel>Media URL</FormLabel>
              <FormControl><Input inputMode="url" placeholder="https://…" {...field} /></FormControl>
              <FormMessage />
            </FormItem>
          )} />

          <FormField control={form.control} name="status" render={({ field }) => (
            <FormItem className="sm:max-w-56">
              <FormLabel>Status</FormLabel>
              <Select value={field.value} onValueChange={field.onChange}>
                <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
                <SelectContent>{POST_STATUSES.map((status) => <SelectItem key={status} value={status}>{getStatusLabel(status)}</SelectItem>)}</SelectContent>
              </Select>
              <FormMessage />
            </FormItem>
          )} />

          <PerformanceSection post={post} />
        </DialogBody>
        <DialogFooter className="justify-between">
          <div className="flex gap-2">
            <Button type="button" variant="ghost" size="sm" className="delete-dip text-destructive hover:text-destructive" onClick={() => onDelete(post)}>
              <Trash2 aria-hidden="true" />Delete
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={() => onReuse(post)}>
              <Copy aria-hidden="true" />Reuse
            </Button>
          </div>
          <div className="flex gap-2">
            <Button type="button" variant="secondary" onClick={requestClose}>Cancel</Button>
            <Button type="submit" loading={isSubmitting} disabled={!isDirty}>Save changes</Button>
          </div>
        </DialogFooter>
      </form>
    </Form>
  );
}

function DetailRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[8rem_minmax(0,1fr)] gap-3 py-1.5 text-sm">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}

function PublishedDetails({ post, onReuse }: { post: Post; onReuse: (post: Post) => void }) {
  const requestClose = useRequestClose();
  const text = post.description || post.caption || post.content || "";
  return (
    <>
      <DialogBody className="grid gap-4">
        <dl className="divide-y divide-border rounded-lg border border-border px-3">
          <DetailRow label="Platform"><PlatformLabel platform={post.platform} detail={post.contentType} /></DetailRow>
          <DetailRow label="Published">{formatDateTime(post.publishedAt)}</DetailRow>
          <DetailRow label="Scheduled">{formatDate(post.date)} {post.time ? formatTime(post.time) : ""}</DetailRow>
          <DetailRow label="Post ID"><span className="font-mono text-xs">{post.platformPostId || "—"}</span></DetailRow>
        </dl>
        {(post.title || post.topic) && <section><h3 className="mb-1 text-xs font-semibold text-muted-foreground">{post.title ? "Title" : "Topic"}</h3><p className="text-sm [overflow-wrap:anywhere]">{post.title || post.topic}</p></section>}
        {text && <section><h3 className="mb-1 text-xs font-semibold text-muted-foreground">{post.description ? "Description" : post.caption ? "Caption" : "Content"}</h3><p className="max-h-60 overflow-y-auto whitespace-pre-wrap rounded-md border border-border bg-panel-alt p-3 text-sm leading-relaxed [overflow-wrap:anywhere]">{text}</p></section>}
        {post.mediaUrl && <section><h3 className="mb-1 text-xs font-semibold text-muted-foreground">Media</h3><a href={post.mediaUrl} target="_blank" rel="noopener noreferrer" className="block truncate text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">{post.mediaUrl}</a></section>}
        <PerformanceSection post={post} defaultOpen />
      </DialogBody>
      <DialogFooter className="justify-between">
        <Button type="button" variant="ghost" size="sm" onClick={() => onReuse(post)}><Copy aria-hidden="true" />Reuse</Button>
        <div className="flex gap-2">
          {post.socialUrl && <Button asChild variant="secondary"><a href={post.socialUrl} target="_blank" rel="noopener noreferrer"><ExternalLink aria-hidden="true" />Open post</a></Button>}
          <Button type="button" onClick={requestClose}>Done</Button>
        </div>
      </DialogFooter>
    </>
  );
}

/** Current metrics plus snapshot history, fetched only when expanded. */
function PerformanceSection({ post, defaultOpen = false }: { post: Post; defaultOpen?: boolean }) {
  const [open, setOpen] = React.useState(defaultOpen);
  const { snapshots, loading } = usePostSnapshots(open ? post.id : null);
  const latest = latestSnapshotsByPost(snapshots).get(post.id);
  const platformMetrics = Object.entries(latest?.platformMetrics || {}).slice(0, 8);
  const metrics: [string, string][] = [
    ["Views", formatMetric(metricNumber(post, "views"))],
    [post.platform === "fb" ? "Reactions" : "Likes", formatMetric(metricNumber(post, "likes"))],
    ["Comments", formatMetric(metricNumber(post, "comments"))],
    ["Shares", post.shares == null ? "—" : formatMetric(post.shares)],
  ];
  return (
    <CollapsiblePrimitive.Root open={open} onOpenChange={setOpen} className="rounded-lg border border-border">
      <CollapsiblePrimitive.Trigger className="group flex min-h-10 w-full items-center gap-2 rounded-lg bg-transparent px-3 text-left text-sm font-semibold hover:bg-accent">
        <ChevronRight className="size-4 text-muted-foreground transition-transform duration-standard ease-out group-data-[state=open]:rotate-90" aria-hidden="true" />
        Performance
        {post.metricsUpdatedAt && <span className="ml-auto text-xs font-normal text-subtle">Updated {formatDateTime(post.metricsUpdatedAt)}</span>}
      </CollapsiblePrimitive.Trigger>
      <CollapsiblePrimitive.Content className="collapsible-content overflow-hidden">
        <div className="grid gap-3 border-t border-border p-3">
          <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {metrics.map(([label, value]) => (
              <div key={label} className="rounded-md bg-panel-alt px-3 py-2">
                <dt className="text-2xs font-semibold text-muted-foreground">{label}</dt>
                <dd className="text-md font-bold tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>
          {platformMetrics.length > 0 && (
            <dl className="grid gap-x-4 sm:grid-cols-2">
              {platformMetrics.map(([key, value]) => <DetailRow key={key} label={key}>{typeof value === "number" ? value.toLocaleString() : String(value)}</DetailRow>)}
            </dl>
          )}
          <div className="overflow-x-auto">
            <p className="mb-1 text-xs font-semibold text-muted-foreground">Snapshot history</p>
            {loading ? <p className="text-xs text-subtle">Loading…</p> : snapshots.length === 0 ? (
              <p className="text-xs text-subtle">No snapshots yet. Run a metrics sync from the calendar.</p>
            ) : (
              <table className="w-full text-xs tabular-nums">
                <thead><tr className="text-left text-muted-foreground"><th className="py-1 font-semibold">Captured</th><th className="text-right font-semibold">Views</th><th className="text-right font-semibold">Likes</th><th className="text-right font-semibold">Comments</th><th className="text-right font-semibold">Shares</th></tr></thead>
                <tbody>{snapshots.map((snapshot) => (
                  <tr key={snapshot.id} className="border-t border-border"><td className="whitespace-nowrap py-1">{formatDateTime(snapshot.capturedAt)}</td><td className="text-right">{snapshot.views}</td><td className="text-right">{snapshot.likes}</td><td className="text-right">{snapshot.comments}</td><td className="text-right">{snapshot.shares}</td></tr>
                ))}</tbody>
              </table>
            )}
          </div>
        </div>
      </CollapsiblePrimitive.Content>
    </CollapsiblePrimitive.Root>
  );
}
