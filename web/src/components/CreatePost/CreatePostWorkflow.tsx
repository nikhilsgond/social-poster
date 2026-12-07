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
import { CreateWorkflowTabs, type CreateWorkflowMode } from "./CreateWorkflowTabs";
import { MultipleImagesSource } from "./MultipleImagesSource";

interface CreatePostWorkflowProps {
  posts: Post[];
  initialDate?: string;
  initialPlatform?: PublishingPlatform;
  onCreate: (post: NewPost) => Promise<AddPostDetailedResult>;
  onClose: () => void;
  onProcessingChange?: (processing: boolean) => void;
  onModeChange?: (mode: CreateWorkflowMode) => void;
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
  onClose,
  onProcessingChange,
  onModeChange,
}) => {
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
    `${post.date} ${post.time.slice(0, 5)} · ${post.contentType} · ${(post.content || post.caption || "No text").slice(0, 48)}`;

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
      const validated = await validateRemoteMediaUrl(mediaUrlInput);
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
    if (contentMode !== "text" && !media) {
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

  const renderMediaPreview = () => {
    if (contentMode === "multiple-images") return null;
    if (!activeMedia || !mediaPreview) return null;
    return (
      <div className="create-media-preview">
        {activeMedia.type === "image"
          ? <img src={mediaPreview} alt="Selected media" />
          : <video src={mediaPreview} controls preload="metadata" />}
        <div><strong>{activeMedia.type === "image" ? "Image" : "Video"}</strong><span>{activeMedia.origin === "upload" ? "Uploaded once to Cloudinary" : "Verified public URL"}</span></div>
      </div>
    );
  };

  const successful = results.filter((result) => result.state === "success").length;
  const failed = results.filter((result) => result.state === "failed").length;

  return (
    <div className="overlay" onMouseDown={(event) => {
      if (event.target === event.currentTarget && !processing) onClose();
    }}>
      <section className="panel create-workflow" role="dialog" aria-modal="true" aria-labelledby="create-title">
        <header className="create-header">
          <div><h3 id="create-title">Create Post</h3><p className="sub">Create one or more independent destination posts.</p></div>
          <button type="button" className="cal-preview-close" onClick={onClose} disabled={processing}>×</button>
        </header>

        <CreateWorkflowTabs active="single" onChange={(mode) => onModeChange?.(mode)} disabled={processing} />

        <ol className="create-steps" aria-label="Create Post progress">
          {STEPS.map((item, index) => (
            <li key={item.key} className={`${item.key === step ? "active" : ""}${index < currentStepIndex ? " complete" : ""}`}>
              <span>{index + 1}</span>{item.label}
            </li>
          ))}
        </ol>

        <div className="create-body">
          {step === "content" && (
            <div>
              <h4>Choose the source content</h4>
              <div className="create-mode-picker">
                <button type="button" className={contentMode === "text" ? "active" : ""} onClick={() => selectMode("text")}>Text only</button>
                <button type="button" className={contentMode === "upload" ? "active" : ""} onClick={() => selectMode("upload")}>Upload media</button>
                <button type="button" className={contentMode === "url" ? "active" : ""} onClick={() => selectMode("url")}>Public media URL</button>
                <button type="button" className={contentMode === "multiple-images" ? "active" : ""} onClick={() => selectMode("multiple-images")}>Multiple images / Carousel</button>
              </div>

              {contentMode === "text" && <div className="create-note">Text-only content can be sent to Threads Text, Threads Poll or Facebook Text. Enter the platform-specific text later.</div>}
              {contentMode === "upload" && (
                <div className="create-source-box">
                  <input ref={fileInputRef} type="file" accept={getSupportedTypes().join(",")} onChange={handleFile} hidden />
                  <button type="button" className="btn-secondary" onClick={() => fileInputRef.current?.click()} disabled={uploading}>
                    {uploading ? "Uploading to Cloudinary…" : media?.origin === "upload" ? "Replace uploaded media" : "Choose image or video"}
                  </button>
                  {uploading && <div className="create-upload-progress"><span /></div>}
                  <small>The file is validated using its browser MIME type and uploaded once for all destinations.</small>
                </div>
              )}
              {contentMode === "url" && (
                <div className="create-source-box">
                  <label>Existing public media URL</label>
                  <div className="create-url-row">
                    <input type="text" value={mediaUrlInput} onChange={(event) => {
                      setMediaUrlInput(event.target.value);
                      setMedia(null);
                      setMediaPreview(null);
                      setContentError("");
                    }} placeholder="https://…" />
                    <button type="button" className="btn-secondary" onClick={validateUrl} disabled={validatingUrl || !mediaUrlInput.trim()}>
                      {validatingUrl ? "Checking…" : "Validate"}
                    </button>
                  </div>
                  <small>Type is determined from response metadata or a browser media probe, not only the filename.</small>
                </div>
              )}
              {renderMediaPreview()}
              {contentError && <div className="create-errors">{contentError}</div>}
            </div>
          )}

          <div hidden={step !== "content" || contentMode !== "multiple-images"}>
            <MultipleImagesSource onChange={setImages} onBusy={setUploading} />
          </div>

          {step === "platforms" && (
            <div>
              <h4>Select destinations</h4>
              <p className="create-help">Each selection creates a separate planner post. The same source media is reused.</p>
              <div className="destination-options">
                {options.map((option) => {
                  const selected = selectedKeys.includes(option.key);
                  return (
                    <button type="button" key={option.key} className={selected ? "selected" : ""} onClick={() => {
                      setSelectedKeys((current) => selected ? current.filter((key) => key !== option.key) : [...current, option.key]);
                    }}>
                      <PlatformIcon platform={option.platform} iconOnly />
                      <span><strong>{platformDataMap[option.platform].name}</strong><small>{option.contentType}</small></span>
                      <span className="destination-check">{selected ? "✓" : "+"}</span>
                    </button>
                  );
                })}
              </div>
              {!selectedKeys.length && <div className="create-note">Select at least one destination.</div>}
            </div>
          )}

          {step === "details" && (
            <div>
              <h4>Platform details</h4>
              <div className="destination-details">
                {destinations.map((destination) => {
                  const capability = PLATFORM_CAPABILITIES[destination.platform];
                  const errors = detailErrors[destination.key] || [];
                  const pollOptions = destination.pollOptions?.length ? destination.pollOptions : ["", ""];
                  const replies = destination.replies || [];
                  const setReply = (index: number, changes: Partial<ReplyDraft>) => updateDestination(destination.key, {
                    replies: replies.map((reply, i) => i === index ? { ...reply, ...changes } : reply),
                  });
                  return (
                    <section className="destination-card" key={destination.key}>
                      <div className="destination-card-title"><PlatformIcon platform={destination.platform} iconOnly /><strong>{capability.name} · {destination.contentType}</strong></div>
                      {capability.fields.title !== "unsupported" && (
                        <><label>Title{capability.fields.title === "required" ? " *" : ""}</label><input type="text" value={destination.title} onChange={(event) => updateDestination(destination.key, { title: event.target.value })} /></>
                      )}
                      {destination.platform === "ig" && (
                        <><label>Caption</label><textarea value={destination.caption} onChange={(event) => updateDestination(destination.key, { caption: event.target.value })} /></>
                      )}
                      {(destination.platform === "th" || destination.platform === "fb") && (
                        <><label>{destination.contentType === "Poll" ? "Question *" : `Content${destination.contentType === "Text" ? " *" : ""}`}</label><textarea value={destination.content} onChange={(event) => updateDestination(destination.key, { content: event.target.value })} /></>
                      )}
                      {destination.platform === "th" && destination.contentType === "Poll" && (
                        <div className="poll-options">
                          <label>Poll options * <small>2-4 options, up to 25 characters each</small></label>
                          {pollOptions.map((option, index) => (
                            <div className="create-url-row" key={index}>
                              <input type="text" maxLength={25} value={option} placeholder={`Option ${index + 1}`} aria-label={`Poll option ${index + 1}`}
                                onChange={(event) => updateDestination(destination.key, { pollOptions: pollOptions.map((value, i) => i === index ? event.target.value : value) })} />
                              {pollOptions.length > 2 && <button type="button" className="btn-secondary" aria-label={`Remove option ${index + 1}`}
                                onClick={() => updateDestination(destination.key, { pollOptions: pollOptions.filter((_, i) => i !== index) })}>Remove</button>}
                            </div>
                          ))}
                          {pollOptions.length < 4 && <button type="button" className="btn-secondary" onClick={() => updateDestination(destination.key, { pollOptions: [...pollOptions, ""] })}>Add option</button>}
                        </div>
                      )}
                      {destination.platform === "th" && (
                        <div className="reply-target">
                          <label htmlFor={`reply-${destination.key}`}>Reply to <small>optional</small></label>
                          <select id={`reply-${destination.key}`} value={destination.replyToPostId || ""}
                            onChange={(event) => updateDestination(destination.key, { replyToPostId: event.target.value, replyToId: "" })}>
                            <option value="">Not a reply</option>
                            {threadsParents.map((post) => <option key={post.id} value={post.id}>{parentLabel(post)}</option>)}
                          </select>
                          {!destination.replyToPostId && (
                            <input type="text" inputMode="numeric" aria-label="Threads post ID to reply to" placeholder="or paste a Threads post ID"
                              value={destination.replyToId || ""} onChange={(event) => updateDestination(destination.key, { replyToId: event.target.value })} />
                          )}
                          {(destination.replyToPostId || destination.replyToId) && <small>Publishes as a reply. A planner parent must be published first.</small>}
                        </div>
                      )}
                      {destination.platform === "yt" && (
                        <><label>Description</label><textarea value={destination.description} onChange={(event) => updateDestination(destination.key, { description: event.target.value })} /></>
                      )}
                      <div className="destination-schedule">
                        <div><label>Date *</label><input type="date" value={destination.date} onChange={(event) => updateDestination(destination.key, { date: event.target.value })} /></div>
                        <div><label>Time *</label><input type="time" value={destination.time} onChange={(event) => updateDestination(destination.key, { time: event.target.value })} /></div>
                      </div>
                      {destination.platform === "th" && (
                        <div className="thread-replies">
                          <label>Replies to this post <small>scheduled together, published after it</small></label>
                          {replies.map((reply, index) => (
                            <div className="thread-reply" key={index}>
                              <div className="thread-reply-head"><strong>Reply {index + 1}</strong>
                                <button type="button" className="btn-secondary btn-mini" onClick={() => updateDestination(destination.key, { replies: replies.filter((_, i) => i !== index) })}>Remove</button>
                              </div>
                              <textarea aria-label={`Reply ${index + 1} text`} value={reply.content} placeholder="Reply text"
                                onChange={(event) => setReply(index, { content: event.target.value })} />
                              <div className="destination-schedule">
                                <div><label>Date *</label><input type="date" aria-label={`Reply ${index + 1} date`} value={reply.date} onChange={(event) => setReply(index, { date: event.target.value })} /></div>
                                <div><label>Time *</label><input type="time" aria-label={`Reply ${index + 1} time`} value={reply.time} onChange={(event) => setReply(index, { time: event.target.value })} /></div>
                              </div>
                            </div>
                          ))}
                          <button type="button" className="btn-secondary" onClick={() => updateDestination(destination.key, {
                            replies: [...replies, { content: "", date: replies.at(-1)?.date || destination.date, time: "" }],
                          })}>Add reply</button>
                        </div>
                      )}
                      {destination.contentType === "Story Video" && capability.limits.storyVideoMaxBytes && (
                        <small>Story Video limit: {(capability.limits.storyVideoMaxBytes / 1024 / 1024).toFixed(0)} MB</small>
                      )}
                      {errors.length > 0 && <ul className="create-errors">{errors.map((error) => <li key={error}>{error}</li>)}</ul>}
                    </section>
                  );
                })}
              </div>
            </div>
          )}

          {step === "review" && (
            <div>
              <h4>Review and confirm</h4>
              {conflicts.length > 0 && (
                <div className="create-conflicts"><strong>Duplicate conflicts must be resolved</strong>{conflicts.map((conflict) => <div key={`${conflict.destinationKey}-${conflict.message}`}>{conflict.destinationKey}: {conflict.message}</div>)}</div>
              )}
              <div className="review-destinations">
                {destinations.map((destination) => {
                  const validation = validateDestination(destination, activeMedia, Date.now(), posts);
                  const parent = threadsParents.find((post) => post.id === destination.replyToPostId);
                  const action = validation.scheduledAt ? destinationAction(destination, validation.scheduledAt) : "planner-scheduled";
                  return (
                    <section className="review-card" key={destination.key}>
                      <div className="destination-card-title"><PlatformIcon platform={destination.platform} iconOnly /><strong>{platformDataMap[destination.platform].name} · {destination.contentType}</strong></div>
                      {activeMedia && <div className="review-media">{activeMedia.items
                        ? activeMedia.items.map((image, index) => <img key={`${index}-${image.url}`} src={image.url} alt={`Image ${index + 1}`} />)
                        : activeMedia.type === "image" ? <img src={activeMedia.url} alt="" /> : <video src={activeMedia.url} preload="metadata" />}</div>}
                      <p>{previewText(destination)}</p>
                      {destination.contentType === "Poll" && <p>{pollOptionsText(destination)}</p>}
                      <dl><div><dt>Date</dt><dd>{destination.date}</dd></div><div><dt>Time</dt><dd>{destination.time}</dd></div><div><dt>Action</dt><dd>{destinationActionLabel(action)}</dd></div>
                        {(parent || destination.replyToId) && <div><dt>Reply to</dt><dd>{parent ? parentLabel(parent) : `Threads post ${destination.replyToId}`}</dd></div>}
                        {(destination.replies || []).map((reply, index) => <div key={index}><dt>Reply {index + 1}</dt><dd>{reply.date} {reply.time} · {reply.content}</dd></div>)}</dl>
                    </section>
                  );
                })}
              </div>
            </div>
          )}

          {step === "results" && (
            <div>
              <h4>{processing ? "Processing destinations" : "Create Post complete"}</h4>
              <div className="result-summary"><strong>Successful: {successful}</strong><strong>Failed: {failed}</strong></div>
              <div className="create-results">
                {results.map((result) => {
                  const destination = destinations.find((item) => item.key === result.destinationKey)!;
                  return (
                    <div className={`create-result ${result.state}`} key={result.destinationKey}>
                      <PlatformIcon platform={destination.platform} iconOnly />
                      <div><strong>{platformDataMap[destination.platform].name} · {destination.contentType}</strong><span>{result.message}</span>{result.error && <small>{result.error}</small>}{result.postId && <small>Planner post: {result.postId}</small>}</div>
                      <span className="result-state">{result.state === "processing" ? "…" : result.state === "success" ? "✓" : result.state === "failed" ? "!" : "·"}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <footer className="panel-actions create-actions">
          <div>
            {step !== "content" && step !== "results" && <button type="button" className="btn-secondary" onClick={() => setStep(STEPS[currentStepIndex - 1].key)}>Back</button>}
          </div>
          <div className="right">
            {step !== "results" && <button type="button" className="btn-secondary" onClick={onClose} disabled={processing}>Cancel</button>}
            {step === "content" && <button type="button" className="btn-primary" onClick={goToPlatforms} disabled={uploading || validatingUrl}>Next</button>}
            {step === "platforms" && <button type="button" className="btn-primary" onClick={goToDetails} disabled={!selectedKeys.length}>Next</button>}
            {step === "details" && <button type="button" className="btn-primary" onClick={goToReview}>Review</button>}
            {step === "review" && <button type="button" className="btn-primary" onClick={processDestinations} disabled={conflicts.length > 0}>Confirm and process</button>}
            {step === "results" && !processing && <button type="button" className="btn-primary" onClick={onClose}>Close</button>}
          </div>
        </footer>
      </section>
    </div>
  );
};
