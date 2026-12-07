import React, { useCallback, useEffect, useMemo, useState } from "react";
import { CONTENT_TYPES, FIELD_SCHEMA, getContentTypeCapability, isPublishingPlatform } from "../../lib/contentTypes";
import { buildScheduledAt, parseImportedPosts, validatePost } from "../../lib/validation";
import { usePostContext } from "../../context/PostContext";
import { useToast } from "../common/Toast";
import { PlatformIcon, platformDataMap } from "../common/PlatformIcon";
import { FormDialog, useRequestClose } from "@/components/app/FormDialog";
import { DialogBody, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Plus, Trash2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { FormField } from "@/components/app/FormField";
import { DatePicker } from "@/components/app/DatePicker";
import { normalizeUrl } from "@/lib/postForm";
import { formatDate, formatTime, timeZoneName } from "@/lib/dates";
import type { Platform, Post } from "../../types/post";

const SUPPORTED_PLATFORMS: Platform[] = ["ig", "th", "fb", "yt"];
const MAX_ITEMS = 10;

type ReuseDraft = {
  key: string;
  platform: Platform;
  contentType: string;
  title: string;
  topic: string;
  content: string;
  description: string;
  caption: string;
  mediaUrl: string;
  date: string;
  time: string;
};

interface ReuseSchedulerModalProps {
  open: boolean;
  sourcePost: Post | null;
  onClose: () => void;
}

function localDate(date = new Date()): string {
  const offset = date.getTimezoneOffset() * 60000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 10);
}

function sourceText(source?: Partial<Post> | ReuseDraft | null): string {
  return source?.caption || source?.content || source?.description || source?.title || source?.topic || "";
}

function makeDraft(source?: Partial<Post> | ReuseDraft | null, targetPlatform?: Platform, date?: string): ReuseDraft {
  const platform = SUPPORTED_PLATFORMS.includes(targetPlatform || source?.platform as Platform)
    ? (targetPlatform || source?.platform) as Platform
    : "ig";
  const text = sourceText(source);
  const samePlatform = source?.platform === platform;
  return {
    key: crypto.randomUUID(),
    platform,
    contentType: samePlatform && source?.contentType && isPublishingPlatform(platform)
      ? getContentTypeCapability(platform, source.contentType)?.name || source.contentType
      : CONTENT_TYPES[platform][0],
    title: platform === "yt" ? (source?.title || source?.topic || text.slice(0, 100)) : (samePlatform ? source?.title || "" : ""),
    topic: platform === "ig" || platform === "fb" || platform === "th" ? (source?.topic || source?.title || "") : "",
    content: platform === "fb" || platform === "th" ? text : (samePlatform ? source?.content || "" : ""),
    description: platform === "yt" ? (source?.description || text) : (samePlatform ? source?.description || "" : ""),
    caption: platform === "ig" ? text : (samePlatform ? source?.caption || "" : ""),
    mediaUrl: source?.mediaUrl || "",
    date: date || source?.date || localDate(),
    time: source?.time || "10:00",
  };
}

function editablePayload(draft: ReuseDraft): Omit<Post, "id" | "createdAt" | "updatedAt"> {
  return {
    platform: draft.platform,
    contentType: draft.contentType,
    title: draft.title || undefined,
    topic: draft.topic || undefined,
    content: draft.content || undefined,
    description: draft.description || undefined,
    caption: draft.caption || undefined,
    mediaUrl: draft.mediaUrl || null,
    date: draft.date,
    time: draft.time,
    scheduledAt: buildScheduledAt(draft.date, draft.time),
    status: "scheduled",
  };
}

export const ReuseSchedulerModal: React.FC<ReuseSchedulerModalProps> = ({ open, sourcePost, onClose }) => {
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  return (
    <FormDialog open={open} onClose={onClose} dirty={dirty} busy={saving} className="sm:max-w-3xl">
      <ReuseForm sourcePost={sourcePost} onClose={onClose} onDirtyChange={setDirty} onSavingChange={setSaving} />
    </FormDialog>
  );
};

const ReuseForm: React.FC<{ sourcePost: Post | null; onClose: () => void; onDirtyChange: (dirty: boolean) => void; onSavingChange: (saving: boolean) => void }> = ({ sourcePost, onClose, onDirtyChange, onSavingChange }) => {
  const requestClose = useRequestClose();
  const { bulkAddPosts } = usePostContext();
  const { showToast } = useToast();
  const [drafts, setDrafts] = useState<ReuseDraft[]>([makeDraft(sourcePost)]);
  const [step, setStep] = useState<"edit" | "preview">("edit");
  const [activeTool, setActiveTool] = useState<"manual" | "json">("manual");
  const [jsonText, setJsonText] = useState("");
  const [jsonErrors, setJsonErrors] = useState<string[]>([]);
  const [jsonWarnings, setJsonWarnings] = useState<string[]>([]);
  const [validationErrors, setValidationErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [initial] = useState(() => JSON.stringify(drafts.map(({ key: _key, ...rest }) => rest)));
  const dirty = Boolean(jsonText.trim()) || JSON.stringify(drafts.map(({ key: _key, ...rest }) => rest)) !== initial;
  useEffect(() => { onDirtyChange(dirty); }, [dirty, onDirtyChange]);
  useEffect(() => { onSavingChange(saving); }, [saving, onSavingChange]);

  const updateDraft = useCallback((key: string, changes: Partial<ReuseDraft>) => {
    setDrafts((items) => items.map((item) => item.key === key ? { ...item, ...changes } : item));
    setValidationErrors([]);
  }, []);

  const changePlatform = useCallback((draft: ReuseDraft, platform: Platform) => {
    const adapted = makeDraft(draft, platform, draft.date);
    updateDraft(draft.key, { ...adapted, key: draft.key, time: draft.time, mediaUrl: draft.mediaUrl });
  }, [updateDraft]);

  const addItem = useCallback(() => {
    if (drafts.length >= MAX_ITEMS) return;
    setDrafts((items) => [...items, makeDraft(items[0] || sourcePost, items[0]?.platform, items[0]?.date)]);
  }, [drafts.length, sourcePost]);

  const validateDrafts = useCallback((): string[] => {
    const errors: string[] = [];
    if (!drafts.length) errors.push("Add at least one post.");
    if (drafts.length > MAX_ITEMS) errors.push(`A scheduling operation can contain at most ${MAX_ITEMS} posts.`);
    drafts.forEach((draft, index) => {
      const result = validatePost(editablePayload(draft));
      result.errors.forEach((error) => errors.push(`Post ${index + 1}: ${error}`));
      if (!draft.time) errors.push(`Post ${index + 1}: time is required.`);
      if (!buildScheduledAt(draft.date, draft.time)) errors.push(`Post ${index + 1}: date and time are invalid.`);
      if (draft.mediaUrl) {
        try {
          const url = new URL(draft.mediaUrl);
          if (!/^https?:$/.test(url.protocol)) throw new Error();
        } catch {
          errors.push(`Post ${index + 1}: media URL must be an HTTP or HTTPS URL.`);
        }
      }
    });
    return errors;
  }, [drafts]);

  const review = useCallback(() => {
    const errors = validateDrafts();
    setValidationErrors(errors);
    if (!errors.length) setStep("preview");
  }, [validateDrafts]);

  const confirm = useCallback(async () => {
    const errors = validateDrafts();
    if (errors.length) {
      setValidationErrors(errors);
      setStep("edit");
      return;
    }
    setSaving(true);
    const created = await bulkAddPosts(drafts.map(editablePayload));
    setSaving(false);
    if (created.length === drafts.length) {
      showToast("Schedule created", `${created.length} independent post${created.length === 1 ? "" : "s"} added.`, "success");
      onClose();
    } else {
      showToast("Schedule not saved", "The posts could not all be created. Review the error and try again.", "error");
    }
  }, [bulkAddPosts, drafts, onClose, showToast, validateDrafts]);

  const loadJson = useCallback(() => {
    const result = parseImportedPosts(jsonText);
    const errors = [...result.errors];
    if (result.items.length > MAX_ITEMS) errors.push(`JSON contains ${result.items.length} posts; the maximum is ${MAX_ITEMS}.`);
    result.items.forEach((post, index) => {
      if (!SUPPORTED_PLATFORMS.includes(post.platform)) errors.push(`Row ${index + 1}: Phase 5 supports Instagram, Threads, Facebook and YouTube only.`);
    });
    setJsonErrors(errors);
    setJsonWarnings(result.warnings);
    if (errors.length) return;
    setDrafts(result.items.map((post) => makeDraft({
      platform: post.platform,
      contentType: post.contentType,
      title: post.title,
      topic: post.topic,
      content: post.content,
      description: post.description,
      caption: post.caption,
      mediaUrl: post.mediaUrl,
      date: post.date,
      time: post.time || "10:00",
    })));
    setActiveTool("manual");
    setStep("edit");
    showToast("JSON loaded", `${result.items.length} post${result.items.length === 1 ? "" : "s"} loaded for editing.`, "success");
  }, [jsonText, showToast]);

  const previewRows = useMemo(() => drafts.map((draft, index) => ({
    ...draft,
    index: index + 1,
    text: draft.title || draft.caption || draft.content || draft.description || draft.topic || "—",
  })), [drafts]);

  return (
    <>
      <DialogHeader>
        <DialogTitle>Reuse and schedule</DialogTitle>
        <DialogDescription>
          {sourcePost ? "Create new posts from this content. The original and its history stay unchanged." : `Prepare up to ${MAX_ITEMS} posts, then review them before saving.`}
        </DialogDescription>
      </DialogHeader>
      {step === "edit" ? (
        <>
          <DialogBody className="grid gap-4">
            <Tabs value={activeTool} onValueChange={(value) => setActiveTool(value as "manual" | "json")}>
              <TabsList aria-label="Input method"><TabsTrigger value="manual">Form</TabsTrigger><TabsTrigger value="json">JSON</TabsTrigger></TabsList>
            </Tabs>

            {activeTool === "json" && (
              <div className="step-panel grid gap-3">
                <FormField label="Scheduling JSON" hint="An array of posts. Loaded posts open in the form for review.">
                  {(control) => <Textarea {...control} className="min-h-40 font-mono text-xs" value={jsonText} onChange={(event) => setJsonText(event.target.value)} placeholder='[{"platform":"ig","contentType":"Post","caption":"...","mediaUrl":"https://...","date":"2026-10-01","time":"10:00"}]' />}
                </FormField>
                <Button type="button" variant="secondary" className="w-fit" onClick={loadJson} disabled={!jsonText.trim()}>Check and load</Button>
                {!!jsonErrors.length && <ul role="alert" className="field-error list-disc pl-5 text-sm text-destructive">{jsonErrors.map((error, index) => <li key={index}>{error}</li>)}</ul>}
                {!!jsonWarnings.length && <ul className="list-disc pl-5 text-sm text-warning">{jsonWarnings.map((warning, index) => <li key={index}>{warning}</li>)}</ul>}
              </div>
            )}

            {activeTool === "manual" && (
              <div className="step-panel grid gap-3">
                <ol className="stagger grid gap-3">
                  {drafts.map((draft, index) => {
                    const fields = FIELD_SCHEMA[draft.platform].filter((field) => field.type !== "select");
                    return (
                      <li className="row-enter grid gap-4 rounded-lg border border-border bg-panel-alt p-4" key={draft.key}>
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="text-sm font-bold">Post {index + 1}</h3>
                          {drafts.length > 1 && <Button type="button" variant="ghost" size="icon-sm" className="delete-dip" aria-label={`Remove post ${index + 1}`} onClick={() => setDrafts((items) => items.filter((item) => item.key !== draft.key))}><Trash2 aria-hidden="true" /></Button>}
                        </div>
                        <div className="grid gap-4 sm:grid-cols-[auto_minmax(0,1fr)]">
                          <FormField label="Platform">{(control) => (
                            <ToggleGroup {...control} type="single" value={draft.platform} onValueChange={(value) => value && changePlatform(draft, value as Platform)}>
                              {SUPPORTED_PLATFORMS.map((platform) => <ToggleGroupItem key={platform} value={platform} aria-label={platformDataMap[platform].name}><PlatformIcon platform={platform} /></ToggleGroupItem>)}
                            </ToggleGroup>
                          )}</FormField>
                          <FormField label="Type">{(control) => (
                            <Select value={draft.contentType} onValueChange={(contentType) => updateDraft(draft.key, { contentType })}>
                              <SelectTrigger {...control}><SelectValue /></SelectTrigger>
                              <SelectContent>{CONTENT_TYPES[draft.platform].map((option) => <SelectItem key={option} value={option}>{option}</SelectItem>)}</SelectContent>
                            </Select>
                          )}</FormField>
                        </div>
                        {fields.map((field) => (
                          <FormField key={field.key} label={field.label}>
                            {(control) => field.type === "textarea"
                              ? <Textarea {...control} rows={3} value={String(draft[field.key as keyof ReuseDraft] || "")} onChange={(event) => updateDraft(draft.key, { [field.key]: event.target.value })} />
                              : <Input {...control} value={String(draft[field.key as keyof ReuseDraft] || "")} onChange={(event) => updateDraft(draft.key, { [field.key]: event.target.value })} />}
                          </FormField>
                        ))}
                        <FormField label="Media URL">{(control) => <Input {...control} inputMode="url" value={draft.mediaUrl} onChange={(event) => updateDraft(draft.key, { mediaUrl: event.target.value })} onBlur={(event) => updateDraft(draft.key, { mediaUrl: normalizeUrl(event.target.value) })} placeholder="https://…" />}</FormField>
                        <div className="grid gap-4 sm:grid-cols-2">
                          <FormField label="Date">{(control) => <DatePicker {...control} value={draft.date} onChange={(date) => updateDraft(draft.key, { date })} />}</FormField>
                          <FormField label="Time" hint={timeZoneName()}>{(control) => <Input {...control} type="time" value={draft.time} onChange={(event) => updateDraft(draft.key, { time: event.target.value })} />}</FormField>
                        </div>
                      </li>
                    );
                  })}
                </ol>
                <Button type="button" variant="secondary" className="w-fit" onClick={addItem} disabled={drafts.length >= MAX_ITEMS}><Plus aria-hidden="true" />Add another post <span className="text-subtle tabular-nums">{drafts.length}/{MAX_ITEMS}</span></Button>
              </div>
            )}

            {!!validationErrors.length && <ul role="alert" className="field-error list-disc rounded-lg border border-[var(--status-failed-border)] bg-destructive-surface py-2 pl-8 pr-3 text-sm text-destructive">{validationErrors.map((error, index) => <li key={index}>{error}</li>)}</ul>}
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={requestClose}>Cancel</Button>
            <Button type="button" onClick={review}>Review</Button>
          </DialogFooter>
        </>
      ) : (
        <>
          <DialogBody className="grid gap-3">
            <p className="text-sm text-muted-foreground"><strong className="text-foreground">{drafts.length} {drafts.length === 1 ? "post" : "posts"} ready.</strong> Nothing is saved until you schedule.</p>
            <ul className="stagger grid gap-2">
              {previewRows.map((draft) => (
                <li className="row-enter flex min-w-0 items-start gap-3 rounded-lg border border-border bg-panel-alt p-3" key={draft.key}>
                  <PlatformIcon platform={draft.platform} className="mt-0.5" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">{platformDataMap[draft.platform].name} · {draft.contentType}</p>
                    <p className="text-xs tabular-nums text-muted-foreground">{formatDate(draft.date)}, {formatTime(draft.time)}{draft.mediaUrl ? " · with media" : ""}</p>
                    <p className="mt-1 line-clamp-3 whitespace-pre-wrap text-sm [overflow-wrap:anywhere]">{draft.text}</p>
                  </div>
                </li>
              ))}
            </ul>
          </DialogBody>
          <DialogFooter className="justify-between">
            <Button type="button" variant="ghost" onClick={() => setStep("edit")}>Back to edit</Button>
            <Button type="button" className="launch-dip" onClick={confirm} loading={saving}>Schedule {drafts.length} {drafts.length === 1 ? "post" : "posts"}</Button>
          </DialogFooter>
        </>
      )}
    </>
  );
};
