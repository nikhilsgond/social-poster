import React, { useCallback, useEffect, useMemo, useState } from "react";
import { CONTENT_TYPES, FIELD_SCHEMA, getContentTypeCapability, isPublishingPlatform } from "../../lib/contentTypes";
import { buildScheduledAt, parseImportedPosts, validatePost } from "../../lib/validation";
import { usePostContext } from "../../context/PostContext";
import { useToast } from "../common/Toast";
import { PlatformIcon, platformDataMap } from "../common/PlatformIcon";
import { FormDialog, useRequestClose } from "@/components/app/FormDialog";
import { DialogBody, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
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
          <DialogBody>
            <div className="reuse-tabs">
              <button type="button" className={activeTool === "manual" ? "active" : ""} onClick={() => setActiveTool("manual")}>Manual</button>
              <button type="button" className={activeTool === "json" ? "active" : ""} onClick={() => setActiveTool("json")}>JSON</button>
            </div>

            {activeTool === "json" && (
              <div className="reuse-tool">
                <label>Scheduling JSON</label>
                <textarea className="json-code" value={jsonText} onChange={(event) => setJsonText(event.target.value)} placeholder='[{"platform":"ig","contentType":"Post","caption":"...","mediaUrl":"https://...","date":"2026-10-01","time":"10:00"}]' />
                <button type="button" className="btn-secondary" onClick={loadJson} disabled={!jsonText.trim()}>Validate &amp; load for editing</button>
                {!!jsonErrors.length && <div className="bulk-errors">{jsonErrors.map((error, index) => <div className="error" key={index}>{error}</div>)}</div>}
                {!!jsonWarnings.length && <div className="bulk-errors reuse-warnings">{jsonWarnings.map((warning, index) => <div className="error" key={index}>{warning}</div>)}</div>}
              </div>
            )}

            {activeTool === "manual" && (
              <>
                <div className="reuse-count">{drafts.length} of {MAX_ITEMS} posts</div>
                <div className="reuse-items">
                  {drafts.map((draft, index) => {
                    const fields = FIELD_SCHEMA[draft.platform];
                    return (
                      <section className="reuse-item" key={draft.key}>
                        <div className="reuse-item-head">
                          <strong>Post {index + 1}</strong>
                          {drafts.length > 1 && <button type="button" className="btn-danger btn-mini" onClick={() => setDrafts((items) => items.filter((item) => item.key !== draft.key))}>Remove</button>}
                        </div>
                        <div className="reuse-form-grid">
                          <div className="reuse-span-2">
                            <label>Platform</label>
                            <div className="platform-picker">
                              {SUPPORTED_PLATFORMS.map((platform) => <button key={platform} type="button" className={`platform-pick-btn${draft.platform === platform ? " active" : ""}`} onClick={() => changePlatform(draft, platform)}><PlatformIcon platform={platform} iconOnly /> {platformDataMap[platform].name}</button>)}
                            </div>
                          </div>
                          {fields.map((field) => (
                            <div className={field.type === "textarea" ? "reuse-span-2" : ""} key={field.key}>
                              <label>{field.label}</label>
                              {field.type === "select" ? (
                                <select value={draft.contentType} onChange={(event) => updateDraft(draft.key, { contentType: event.target.value })}>{field.options?.map((option) => <option key={option}>{option}</option>)}</select>
                              ) : field.type === "textarea" ? (
                                <textarea value={String(draft[field.key as keyof ReuseDraft] || "")} onChange={(event) => updateDraft(draft.key, { [field.key]: event.target.value })} />
                              ) : (
                                <input type="text" value={String(draft[field.key as keyof ReuseDraft] || "")} onChange={(event) => updateDraft(draft.key, { [field.key]: event.target.value })} />
                              )}
                            </div>
                          ))}
                          <div className="reuse-span-2"><label>Media URL</label><input type="text" value={draft.mediaUrl} onChange={(event) => updateDraft(draft.key, { mediaUrl: event.target.value })} placeholder="https://..." /></div>
                          <div><label>Date</label><input type="date" value={draft.date} onChange={(event) => updateDraft(draft.key, { date: event.target.value })} /></div>
                          <div><label>Time</label><input type="time" value={draft.time} onChange={(event) => updateDraft(draft.key, { time: event.target.value })} /></div>
                        </div>
                      </section>
                    );
                  })}
                </div>
                <button type="button" className="btn-secondary" onClick={addItem} disabled={drafts.length >= MAX_ITEMS}>Add another post</button>
              </>
            )}

            {!!validationErrors.length && <div className="bulk-errors">{validationErrors.map((error, index) => <div className="error" key={index}>{error}</div>)}</div>}
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={requestClose}>Cancel</Button>
            <Button type="button" onClick={review}>Review schedule</Button>
          </DialogFooter>
        </>
      ) : (
        <>
          <DialogBody>
            <div className="bulk-ok"><strong>{drafts.length} post{drafts.length === 1 ? "" : "s"} ready.</strong> Nothing is saved until you confirm.</div>
            <div className="reuse-preview-list">
              {previewRows.map((draft) => (
                <div className="reuse-preview" key={draft.key}>
                  <PlatformIcon platform={draft.platform} iconOnly />
                  <div><strong>{platformDataMap[draft.platform].name} · {draft.contentType}</strong><span>{draft.date} at {draft.time}</span><p>{draft.text}</p>{draft.mediaUrl && <small>Uses source media URL</small>}</div>
                  <button type="button" className="btn-secondary btn-mini" onClick={() => setStep("edit")}>Edit</button>
                </div>
              ))}
            </div>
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
