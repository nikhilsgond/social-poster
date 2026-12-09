import React, { useMemo, useRef, useState } from "react";
import { PlatformIcon, platformDataMap } from "../common/PlatformIcon";
import type { Post } from "../../types/post";
import type { AddPostDetailedResult, NewPost } from "../../context/PostContext";
import {
  PLATFORM_CAPABILITIES,
  type PublishingPlatform,
} from "../../lib/contentTypes";
import {
  compatibleDestinations,
  createDestinationDraft,
  destinationAction,
  destinationActionLabel,
  destinationToPost,
  findDuplicateConflicts,
  normalizeSourceIdentity,
  multipleImagesSource,
  replyDestinations,
  sanitizeProcessError,
  validateDestination,
  validateRemoteMediaUrl,
  type CreateMediaSource,
  type DestinationDraft,
  type DestinationProcessResult,
  type ReplyDraft,
} from "../../lib/createPostWorkflow";
import {
  getSupportedTypes,
  isImageFile,
  uploadMediaFile,
  validateMediaFile,
} from "../../lib/cloudinary";
import { Check, FileText, ImagePlus, Images, Link2, MessageSquareReply, Plus, Trash2, Upload } from "lucide-react";
import { DialogBody, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { RadioCard, RadioGroup } from "@/components/ui/radio-group";
import { useRequestClose } from "@/components/app/FormDialog";
import { FormField } from "@/components/app/FormField";
import { DatePicker } from "@/components/app/DatePicker";
import { TagInput } from "@/components/app/TagInput";
import { StepIndicator } from "./StepIndicator";
import { ProcessResults } from "./ProcessResults";
import { ReplyTargetPicker } from "./ReplyTargetPicker";
import { normalizeUrl } from "@/lib/postForm";
import { formatDate, formatTime, timeZoneName } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { MultipleImagesSource } from "./MultipleImagesSource";

interface CreatePostWorkflowProps {
  posts: Post[];
  initialDate?: string;
  initialPlatform?: PublishingPlatform;
  onCreate: (post: NewPost) => Promise<AddPostDetailedResult>;
  onProcessingChange?: (processing: boolean) => void;
  onDirtyChange?: (dirty: boolean) => void;
}

type Step = "content" | "platforms" | "details" | "review" | "results";
type ContentMode = "text" | "upload" | "url" | "multiple-images";

const STEPS: { key: Step; label: string }[] = [
  { key: "content", label: "Content" },
  { key: "platforms", label: "Platforms" },
  { key: "details", label: "Platform details" },
  { key: "review", label: "Review" },
  { key: "results", label: "Results" },
];

const todayLocal = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
};

const pollOptionsText = (destination: DestinationDraft) =>
  (destination.pollOptions || []).filter((option) => option.trim()).map((option, index) => `${index + 1}. ${option.trim()}`).join("   ");

const previewText = (destination: DestinationDraft) =>
  destination.title || destination.caption || destination.content || destination.description || "No text";

export const CreatePostWorkflow: React.FC<CreatePostWorkflowProps> = ({
  posts,
  initialDate,
  initialPlatform,
  onCreate,
  onProcessingChange,
  onDirtyChange,
}) => {
  const requestClose = useRequestClose();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [step, setStep] = useState<Step>("content");
  const [contentMode, setContentMode] = useState<ContentMode>("text");
  const [media, setMedia] = useState<CreateMediaSource | null>(null);
  const [images, setImages] = useState<CreateMediaSource[]>([]);
  const [mediaUrlInput, setMediaUrlInput] = useState("");
  const [mediaPreview, setMediaPreview] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [validatingUrl, setValidatingUrl] = useState(false);
  const [contentError, setContentError] = useState("");
  const [selectedKeys, setSelectedKeys] = useState<string[]>([]);
  const [destinations, setDestinations] = useState<DestinationDraft[]>([]);
  const [detailErrors, setDetailErrors] = useState<Record<string, string[]>>({});
  const [processing, setProcessing] = useState(false);
  const [results, setResults] = useState<DestinationProcessResult[]>([]);

  const multipleMedia = useMemo(() => multipleImagesSource(images), [images]);
  const activeMedia = contentMode === "text" ? null : contentMode === "multiple-images" ? multipleMedia : media;
  const options = useMemo(() => compatibleDestinations(activeMedia?.type || null, contentMode === "multiple-images"), [activeMedia?.type, contentMode]);
  const conflicts = useMemo(
    () => findDuplicateConflicts(destinations, activeMedia, posts),
    [destinations, activeMedia, posts],
  );
  const currentStepIndex = STEPS.findIndex((item) => item.key === step);
  // Planner Threads posts a new Threads post can reply to, newest first.
  const threadsParents = useMemo(() => posts
    .filter((post) => post.platform === "th" && post.status !== "draft" && post.status !== "failed")
    .sort((a, b) => (b.scheduledAt || "").localeCompare(a.scheduledAt || ""))
    .slice(0, 50), [posts]);
  const parentLabel = (post: Post) =>
    `${formatDate(post.date, { short: true })} ${formatTime(post.time)} · ${post.contentType} · ${post.content || post.caption || "No text"}`;

  const selectMode = (mode: ContentMode) => {
    if (processing || uploading) return;
    setContentMode(mode);
    setContentError("");
  };

  const handleFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const validation = validateMediaFile(file);
    if (!validation.valid) {
      setContentError(validation.error || "Invalid media file.");
      return;
    }

    setUploading(true);
    setContentError("");
    const localPreview = URL.createObjectURL(file);
    setMediaPreview(localPreview);
    try {
      const uploaded = await uploadMediaFile(file, { folder: "social_planner" });
      const type = isImageFile(file) ? "image" : "video";
      URL.revokeObjectURL(localPreview);
      setMediaPreview(uploaded.secure_url);
      setMedia({
        url: uploaded.secure_url,
        type,
        identity: normalizeSourceIdentity(uploaded.secure_url),
        origin: "upload",
        publicId: uploaded.public_id,
        bytes: uploaded.bytes || file.size,
      });
    } catch (error) {
      setMedia(null);
      setMediaPreview(null);
      URL.revokeObjectURL(localPreview);
      setContentError(sanitizeProcessError(error));
    } finally {
      setUploading(false);
    }
  };

  const validateUrl = async () => {
    setValidatingUrl(true);
    setContentError("");
    try {
      const url = normalizeUrl(mediaUrlInput);
      setMediaUrlInput(url);
      const validated = await validateRemoteMediaUrl(url);
      setMedia(validated);
      setMediaPreview(validated.url);
    } catch (error) {
      setMedia(null);
      setMediaPreview(null);
      setContentError(sanitizeProcessError(error));
    } finally {
      setValidatingUrl(false);
    }
  };

  const goToPlatforms = () => {
    if (contentMode === "multiple-images" && images.length < 2) {
      setContentError("Upload at least two images before continuing.");
      return;
    }
    if (contentMode !== "text" && contentMode !== "multiple-images" && !media) {
      setContentError(contentMode === "upload" ? "Upload media successfully before continuing." : "Validate the media URL before continuing.");
      return;
    }
    const compatibleKeys = new Set(options.map((option) => option.key));
    let nextSelected = selectedKeys.filter((key) => compatibleKeys.has(key));
    if (!nextSelected.length && initialPlatform) {
      const preferred = options.find((option) => option.platform === initialPlatform);
      if (preferred) nextSelected = [preferred.key];
    }
    setSelectedKeys(nextSelected);
    setStep("platforms");
  };

  const goToDetails = () => {
    if (!selectedKeys.length) return;
    const defaultDate = initialDate || todayLocal();
    setDestinations((current) => selectedKeys.map((key) => {
      const existing = current.find((destination) => destination.key === key);
      const option = options.find((item) => item.key === key)!;
      return existing || createDestinationDraft(option, defaultDate);
    }));
    setDetailErrors({});
    setStep("details");
  };

  const updateDestination = (key: string, changes: Partial<DestinationDraft>) => {
    setDestinations((current) => current.map((destination) =>
      destination.key === key ? { ...destination, ...changes } : destination));
    setDetailErrors((current) => ({ ...current, [key]: [] }));
  };

  const validateAllDetails = () => {
    const errors: Record<string, string[]> = {};
    destinations.forEach((destination) => {
      const result = validateDestination(destination, activeMedia, Date.now(), posts);
      if (result.errors.length) errors[destination.key] = result.errors;
    });
    setDetailErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const goToReview = () => {
    if (!validateAllDetails()) return;
    setStep("review");
  };

  const processDestinations = async () => {
    if (!validateAllDetails() || conflicts.length) {
      if (conflicts.length) setStep("review");
      else setStep("details");
      return;
    }

    setProcessing(true);
    onProcessingChange?.(true);
    setStep("results");
    setResults(destinations.map((destination) => ({
      destinationKey: destination.key,
      state: "queued",
      message: "Waiting",
    })));

    for (const destination of destinations) {
      setResults((current) => current.map((result) => result.destinationKey === destination.key
        ? { ...result, state: "processing", message: "Creating planner record…" }
        : result));
      try {
        const postData = destinationToPost(destination, activeMedia);
        const action = destinationAction(destination, postData.scheduledAt!);
        const outcome = await onCreate(postData);
        if (outcome.nativeAttempted && !outcome.nativeSucceeded) {
          setResults((current) => current.map((result) => result.destinationKey === destination.key
            ? {
                ...result,
                state: "failed",
                message: "Planner record created; native submission failed",
                postId: outcome.post.id,
                error: sanitizeProcessError(outcome.error),
              }
            : result));
          continue;
        }

        const baseMessage = action === "planner-scheduled"
          ? "Created / scheduled in planner"
          : action === "facebook-immediate"
            ? "Immediate publishing successful"
            : "Native scheduling successful";
        // Replies are created after the parent so they can point at its planner ID.
        const replies = replyDestinations(destination);
        const replyErrors: string[] = [];
        for (const [index, reply] of replies.entries()) {
          try {
            await onCreate(destinationToPost({ ...reply, replyToPostId: outcome.post.id }, null));
          } catch (error) {
            replyErrors.push(`Reply ${index + 1}: ${sanitizeProcessError(error)}`);
          }
        }
        const message = replies.length
          ? `${baseMessage} with ${replies.length - replyErrors.length} of ${replies.length} ${replies.length === 1 ? "reply" : "replies"}`
          : baseMessage;
        setResults((current) => current.map((result) => result.destinationKey === destination.key
          ? replyErrors.length
            ? { ...result, state: "failed", message, postId: outcome.post.id, error: replyErrors.join(" ") }
            : { ...result, state: "success", message, postId: outcome.post.id }
          : result));
      } catch (error) {
        setResults((current) => current.map((result) => result.destinationKey === destination.key
          ? { ...result, state: "failed", message: "Creation failed", error: sanitizeProcessError(error) }
          : result));
      }
    }

    setProcessing(false);
    onProcessingChange?.(false);
  };

  const dirty = step !== "results" && (step !== "content" || Boolean(media) || images.length > 0 || Boolean(mediaUrlInput.trim()));
  React.useEffect(() => { onDirtyChange?.(dirty); }, [dirty, onDirtyChange]);

  const mediaPreviewBlock = contentMode !== "multiple-images" && activeMedia && mediaPreview ? (
    <div className="enter-fade mt-3 flex items-center gap-3 rounded-lg border border-border p-2.5">
      {activeMedia.type === "image"
        ? <img src={mediaPreview} alt="Selected media" className="h-16 w-20 shrink-0 rounded-md bg-black object-cover" />
        : <video src={mediaPreview} controls preload="metadata" className="h-16 w-24 shrink-0 rounded-md bg-black object-cover" />}
      <div className="min-w-0">
        <p className="flex items-center gap-1.5 text-sm font-semibold"><Check className="check-draw size-4 text-success" aria-hidden="true" />{activeMedia.type === "image" ? "Image ready" : "Video ready"}</p>
        <p className="text-xs text-muted-foreground">{activeMedia.origin === "upload" ? "Uploaded once, reused for every platform" : "Public URL checked"}</p>
      </div>
    </div>
  ) : null;

  return (
    <>
      <DialogBody>
        <StepIndicator steps={STEPS.map((item) => item.label)} current={currentStepIndex} />

        {step === "content" && (
          <div className="step-panel grid gap-4">
            <RadioGroup aria-label="Source content" value={contentMode} onValueChange={(value) => selectMode(value as ContentMode)} className="grid-cols-2 sm:grid-cols-4">
              <RadioCard value="text"><FileText className="size-4" aria-hidden="true" />Text only</RadioCard>
              <RadioCard value="upload"><Upload className="size-4" aria-hidden="true" />Upload</RadioCard>
              <RadioCard value="url"><Link2 className="size-4" aria-hidden="true" />Media URL</RadioCard>
              <RadioCard value="multiple-images"><Images className="size-4" aria-hidden="true" />Carousel</RadioCard>
            </RadioGroup>

            {contentMode === "text" && <p className="rounded-lg border border-border bg-panel-alt p-3 text-sm text-muted-foreground">Text-only posts go to Threads (text or poll) or Facebook. You write the text per platform in step 3.</p>}
            {contentMode === "upload" && (
              <div className="rounded-lg border border-dashed border-border p-4">
                <input ref={fileInputRef} type="file" accept={getSupportedTypes().join(",")} onChange={handleFile} hidden />
                <div className="flex flex-wrap items-center gap-3">
                  <Button type="button" variant="secondary" onClick={() => fileInputRef.current?.click()} loading={uploading}>
                    <ImagePlus aria-hidden="true" />{media?.origin === "upload" ? "Replace media" : "Choose image or video"}
                  </Button>
                  <p className="text-xs text-subtle">Uploaded once, then reused for every platform you pick.</p>
                </div>
                {uploading && <Progress className="mt-3" aria-label="Uploading" />}
              </div>
            )}
            {contentMode === "url" && (
              <FormField label="Public media URL" hint="Paste a link with or without https://. We check the file type from the server, not the name.">
                {(control) => (
                  <div className="flex gap-2">
                    <Input {...control} inputMode="url" value={mediaUrlInput} placeholder="https://…" onChange={(event) => {
                      setMediaUrlInput(event.target.value);
                      setMedia(null);
                      setMediaPreview(null);
                      setContentError("");
                    }} onKeyDown={(event) => { if (event.key === "Enter" && mediaUrlInput.trim()) { event.preventDefault(); void validateUrl(); } }} />
                    <Button type="button" variant="secondary" onClick={validateUrl} disabled={!mediaUrlInput.trim()} loading={validatingUrl}>Check</Button>
                  </div>
                )}
              </FormField>
            )}
            {mediaPreviewBlock}
            {contentError && <p role="alert" className="field-error text-sm font-medium text-destructive">{contentError}</p>}
          </div>
        )}

        <div hidden={step !== "content" || contentMode !== "multiple-images"}>
          <MultipleImagesSource onChange={setImages} onBusy={setUploading} />
        </div>

        {step === "platforms" && (
          <div className="step-panel grid gap-3">
            <p className="text-sm text-muted-foreground">Each one becomes its own post. The same media is reused.</p>
            <div className="stagger grid gap-2 sm:grid-cols-2">
              {options.map((option) => {
                const selected = selectedKeys.includes(option.key);
                return (
                  <button
                    type="button"
                    key={option.key}
                    aria-pressed={selected}
                    onClick={() => setSelectedKeys((current) => selected ? current.filter((key) => key !== option.key) : [...current, option.key])}
                    className={cn("flex min-h-14 min-w-0 items-center gap-3 rounded-lg border border-border bg-panel-alt px-3 text-left outline-none transition-[border-color,background-color,transform] duration-micro ease-out active:scale-[.98] hover:border-border-strong focus-visible:ring-2 focus-visible:ring-ring", selected && "border-foreground bg-panel")}
                  >
                    <PlatformIcon platform={option.platform} />
                    <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{platformDataMap[option.platform].name}</span><span className="block truncate text-xs text-muted-foreground">{option.contentType}</span></span>
                    <span className={cn("flex size-5 shrink-0 items-center justify-center rounded-full border border-border-strong transition-colors duration-micro", selected && "border-primary bg-primary text-primary-foreground")}>
                      {selected && <Check className="check-pop size-3" strokeWidth={3} aria-hidden="true" />}
                    </span>
                  </button>
                );
              })}
            </div>
            {!selectedKeys.length && <p className="text-sm text-subtle">Pick at least one.</p>}
          </div>
        )}

        {step === "details" && (
          <div className="step-panel grid gap-3">
            {destinations.map((destination) => {
              const capability = PLATFORM_CAPABILITIES[destination.platform];
              const errors = detailErrors[destination.key] || [];
              const replies = destination.replies || [];
              const setReply = (index: number, changes: Partial<ReplyDraft>) => updateDestination(destination.key, {
                replies: replies.map((reply, i) => i === index ? { ...reply, ...changes } : reply),
              });
              const textField = destination.platform === "ig" ? "caption" : destination.platform === "yt" ? "description" : "content";
              const textLabel = destination.contentType === "Poll" ? "Question" : textField === "caption" ? "Caption" : textField === "description" ? "Description" : "Text";
              const textRequired = destination.contentType === "Poll" || (destination.contentType === "Text" && textField === "content");
              return (
                <section className={cn("grid gap-4 rounded-lg border border-border bg-panel-alt p-4", errors.length > 0 && "border-[var(--status-failed-border)]")} key={destination.key}>
                  <h3 className="flex min-w-0 items-center gap-2 text-sm font-bold"><PlatformIcon platform={destination.platform} /><span className="truncate">{capability.name} · {destination.contentType}</span></h3>
                  {capability.fields.title !== "unsupported" && (
                    <FormField label="Title" required={capability.fields.title === "required"}>{(control) => <Input {...control} value={destination.title} onChange={(event) => updateDestination(destination.key, { title: event.target.value })} />}</FormField>
                  )}
                  <FormField label={textLabel} required={textRequired}>
                    {(control) => <Textarea {...control} rows={4} value={destination[textField]} onChange={(event) => updateDestination(destination.key, { [textField]: event.target.value })} />}
                  </FormField>
                  {destination.platform === "th" && destination.contentType === "Poll" && (
                    <FormField label="Poll options" required hint="2–4 options, up to 25 characters each. Press Enter after each one.">
                      {(control) => <TagInput {...control} value={(destination.pollOptions || []).filter(Boolean)} onChange={(pollOptions) => updateDestination(destination.key, { pollOptions })} max={4} maxLength={25} separators={[]} placeholder="Add an option" />}
                    </FormField>
                  )}
                  <div className="grid gap-4 sm:grid-cols-2">
                    <FormField label="Date" required>{(control) => <DatePicker {...control} value={destination.date} onChange={(date) => updateDestination(destination.key, { date })} />}</FormField>
                    <FormField label="Time" required hint={timeZoneName()}>{(control) => <Input {...control} type="time" value={destination.time} onChange={(event) => updateDestination(destination.key, { time: event.target.value })} />}</FormField>
                  </div>
                  {destination.platform === "th" && (
                    <details className="group rounded-md border border-border bg-panel px-3 py-2 [&[open]]:pb-3">
                      <summary className="flex min-h-8 cursor-pointer list-none items-center gap-2 text-sm font-semibold text-muted-foreground hover:text-foreground">
                        <MessageSquareReply className="size-4" aria-hidden="true" />Replies and threading
                        {(replies.length > 0 || destination.replyToPostId || destination.replyToId) && <span className="ml-auto text-xs text-foreground">{replies.length ? `${replies.length} ${replies.length === 1 ? "reply" : "replies"}` : "Reply"}</span>}
                      </summary>
                      <div className="mt-3 grid gap-4">
                        <FormField label="Post this as a reply to" hint={destination.replyToPostId || destination.replyToId ? "Posts once the parent is live; waits if the parent is late." : "Optional."}>
                          {(control) => <ReplyTargetPicker {...control} posts={threadsParents} label={parentLabel} value={destination.replyToPostId || ""} externalId={destination.replyToId || ""}
                            onChange={(replyToPostId, replyToId) => updateDestination(destination.key, { replyToPostId, replyToId })} />}
                        </FormField>
                        <div className="grid gap-2">
                          <Label>Replies to this post</Label>
                          {replies.map((reply, index) => (
                            <div className="row-enter grid gap-3 rounded-md border border-border p-3" key={index}>
                              <div className="flex items-center justify-between text-xs font-semibold">Reply {index + 1}
                                <Button type="button" variant="ghost" size="icon-sm" className="delete-dip" aria-label={`Remove reply ${index + 1}`} onClick={() => updateDestination(destination.key, { replies: replies.filter((_, i) => i !== index) })}><Trash2 aria-hidden="true" /></Button>
                              </div>
                              <Textarea aria-label={`Reply ${index + 1} text`} rows={2} value={reply.content} placeholder="Reply text" onChange={(event) => setReply(index, { content: event.target.value })} />
                              <div className="grid gap-3 sm:grid-cols-2">
                                <DatePicker aria-label={`Reply ${index + 1} date`} value={reply.date} onChange={(date) => setReply(index, { date })} />
                                <Input type="time" aria-label={`Reply ${index + 1} time`} value={reply.time} onChange={(event) => setReply(index, { time: event.target.value })} />
                              </div>
                            </div>
                          ))}
                          <Button type="button" variant="secondary" size="sm" className="w-fit" onClick={() => updateDestination(destination.key, {
                            replies: [...replies, { content: "", date: replies.at(-1)?.date || destination.date, time: "" }],
                          })}><Plus aria-hidden="true" />Add reply</Button>
                        </div>
                      </div>
                    </details>
                  )}
                  {destination.contentType === "Story Video" && capability.limits.storyVideoMaxBytes && (
                    <p className="text-xs text-subtle">Story video limit: {(capability.limits.storyVideoMaxBytes / 1024 / 1024).toFixed(0)} MB</p>
                  )}
                  {errors.length > 0 && <ul role="alert" className="field-error grid list-disc gap-1 pl-5 text-sm text-destructive">{errors.map((error) => <li key={error}>{error}</li>)}</ul>}
                </section>
              );
            })}
          </div>
        )}

        {step === "review" && (
          <div className="step-panel grid gap-3">
            {conflicts.length > 0 && (
              <div role="alert" className="field-error rounded-lg border border-[var(--status-failed-border)] bg-destructive-surface p-3 text-sm text-destructive">
                <p className="font-semibold">Fix these duplicates first</p>
                <ul className="mt-1 list-disc pl-5">{conflicts.map((conflict) => <li key={`${conflict.destinationKey}-${conflict.message}`}>{conflict.message}</li>)}</ul>
              </div>
            )}
            <p className="text-sm text-muted-foreground">Nothing is saved until you schedule. Times are in {timeZoneName()}.</p>
            {destinations.map((destination) => {
              const validation = validateDestination(destination, activeMedia, Date.now(), posts);
              const parent = threadsParents.find((post) => post.id === destination.replyToPostId);
              const action = validation.scheduledAt ? destinationAction(destination, validation.scheduledAt) : "planner-scheduled";
              return (
                <section className="flex min-w-0 gap-4 rounded-lg border border-border bg-panel-alt p-4" key={destination.key}>
                  <div className="min-w-0 flex-1">
                    <h3 className="mb-2 flex min-w-0 items-center gap-2 text-sm font-bold"><PlatformIcon platform={destination.platform} /><span className="truncate">{platformDataMap[destination.platform].name} · {destination.contentType}</span></h3>
                    <p className="line-clamp-4 whitespace-pre-wrap text-sm [overflow-wrap:anywhere]">{previewText(destination)}</p>
                    {destination.contentType === "Poll" && <p className="mt-1 text-sm text-muted-foreground">{pollOptionsText(destination)}</p>}
                    <dl className="mt-3 grid grid-cols-[5rem_minmax(0,1fr)] gap-x-3 gap-y-1 text-xs">
                      <dt className="text-muted-foreground">When</dt><dd>{formatDate(destination.date)}, {formatTime(destination.time)}</dd>
                      <dt className="text-muted-foreground">How</dt><dd>{destinationActionLabel(action)}</dd>
                      {(parent || destination.replyToId) && <><dt className="text-muted-foreground">Reply to</dt><dd className="truncate">{parent ? parentLabel(parent) : `Threads post ${destination.replyToId}`}</dd></>}
                      {(destination.replies || []).map((reply, index) => <React.Fragment key={index}><dt className="text-muted-foreground">Reply {index + 1}</dt><dd className="truncate">{formatDate(reply.date, { short: true })} {formatTime(reply.time)} · {reply.content}</dd></React.Fragment>)}
                    </dl>
                  </div>
                  {activeMedia && <div className="flex shrink-0 flex-col gap-1">{activeMedia.items
                    ? activeMedia.items.slice(0, 3).map((image, index) => <img key={`${index}-${image.url}`} src={image.url} alt={`Image ${index + 1}`} className="h-12 w-16 rounded-md bg-black object-cover" />)
                    : activeMedia.type === "image" ? <img src={activeMedia.url} alt="" className="h-16 w-20 rounded-md bg-black object-cover" /> : <video src={activeMedia.url} preload="metadata" className="h-16 w-20 rounded-md bg-black object-cover" />}</div>}
                </section>
              );
            })}
          </div>
        )}

        {step === "results" && (
          <ProcessResults processing={processing} rows={results.map((result) => {
            const destination = destinations.find((item) => item.key === result.destinationKey)!;
            return { key: result.destinationKey, platform: destination.platform, title: `${platformDataMap[destination.platform].name} · ${destination.contentType}`, result };
          })} />
        )}
      </DialogBody>

      <DialogFooter className="justify-between">
        <div>
          {step !== "content" && step !== "results" && <Button type="button" variant="ghost" onClick={() => setStep(STEPS[currentStepIndex - 1].key)}>Back</Button>}
        </div>
        <div className="flex gap-2">
          {step !== "results" && <Button type="button" variant="secondary" onClick={requestClose} disabled={processing}>Cancel</Button>}
          {step === "content" && <Button type="button" onClick={goToPlatforms} disabled={uploading || validatingUrl}>Next</Button>}
          {step === "platforms" && <Button type="button" onClick={goToDetails} disabled={!selectedKeys.length}>Next</Button>}
          {step === "details" && <Button type="button" onClick={goToReview}>Review</Button>}
          {step === "review" && <Button type="button" className="launch-dip" onClick={processDestinations} disabled={conflicts.length > 0}>Schedule {destinations.length} {destinations.length === 1 ? "post" : "posts"}</Button>}
          {step === "results" && <Button type="button" onClick={requestClose} loading={processing}>Done</Button>}
        </div>
      </DialogFooter>
    </>
  );
};
