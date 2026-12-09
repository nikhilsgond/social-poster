import { useEffect, useMemo, useRef, useState } from "react";
import { hasCloudinaryConfig, isImageFile, isVideoFile, uploadMediaFile, validateMediaFile } from "../../lib/cloudinary";
import { useToast } from "../common/Toast";
import { CheckCircle2, CircleDashed, Copy, Download, ImagePlus, Loader2, RotateCcw, UploadCloud, X, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { PageHeader } from "@/components/app/PageHeader";
import { TruncatedText } from "@/components/app/TruncatedText";
import { cn } from "@/lib/utils";

const MAX_MEDIA = 100;
const CONCURRENCY = 4;
type Status = "Ready" | "Uploading" | "Uploaded" | "Failed";
interface MediaResult {
  fileName: string;
  url: string;
  publicId: string;
  type: string;
  format: string;
  width: number;
  height: number;
  bytes: number;
}
interface SelectedImage {
  id: string;
  file: File;
  preview: string;
  status: Status;
  error?: string;
  result?: MediaResult;
}

function uploadError(error: unknown): string {
  const message = error instanceof Error ? error.message : "Upload failed. Please retry.";
  // The shared helper includes Cloudinary's JSON error body in its error message.
  const bodyStart = message.indexOf("{");
  if (bodyStart >= 0) {
    try {
      const body = JSON.parse(message.slice(bodyStart));
      if (typeof body.error?.message === "string") return body.error.message.slice(0, 240);
    } catch { /* Fall back to the original error. */ }
  }
  return message.slice(0, 240);
}

export function MediaUpload() {
  const { showToast } = useToast();
  const [images, setImages] = useState<SelectedImage[]>([]);
  const imagesRef = useRef<SelectedImage[]>([]);
  const mounted = useRef(true);
  const runningRef = useRef(false);
  const picker = useRef<HTMLInputElement>(null);
  const [running, setRunning] = useState(false);
  const [dragging, setDragging] = useState(false);
  const dragDepth = useRef(0);
  const [messages, setMessages] = useState<string[]>([]);
  const [progress, setProgress] = useState({ completed: 0, total: 0 });
  const configured = hasCloudinaryConfig();

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      imagesRef.current.forEach((image) => URL.revokeObjectURL(image.preview));
    };
  }, []);

  function updateImages(next: SelectedImage[]) {
    imagesRef.current = next;
    setImages(next);
  }

  function patchImage(id: string, patch: Partial<SelectedImage>) {
    if (!mounted.current) return;
    updateImages(imagesRef.current.map((image) => image.id === id ? { ...image, ...patch } : image));
  }

  function addFiles(files: File[]) {
    if (runningRef.current) return;
    const next = [...imagesRef.current];
    const identities = new Set(next.map((image) => image.id));
    const errors: string[] = [];
    let duplicates = 0;
    let excess = 0;
    for (const file of files) {
      const validation = validateMediaFile(file);
      if (!validation.valid || (!isImageFile(file) && !isVideoFile(file)) || file.size === 0) {
        errors.push(`${file.name}: ${file.size === 0 ? "File is empty." : !validation.valid ? validation.error : "Image or video media only."}`);
        continue;
      }
      const id = JSON.stringify([file.name, file.size, file.lastModified]);
      if (identities.has(id)) { duplicates++; continue; }
      if (next.length >= MAX_MEDIA) { excess++; continue; }
      next.push({ id, file, preview: URL.createObjectURL(file), status: "Ready" });
      identities.add(id);
    }
    if (duplicates) errors.push(`${duplicates} duplicate file(s) skipped.`);
    if (excess) errors.push(`${excess} excess media file(s) skipped. Maximum ${MAX_MEDIA} per batch.`);
    updateImages(next);
    setMessages(errors);
  }

  function removeImage(id: string) {
    if (runningRef.current) return;
    const image = imagesRef.current.find((item) => item.id === id);
    if (image?.status !== "Ready") return;
    URL.revokeObjectURL(image.preview);
    updateImages(imagesRef.current.filter((item) => item.id !== id));
  }

  function resetBatch() {
    if (runningRef.current) return;
    imagesRef.current.forEach((image) => URL.revokeObjectURL(image.preview));
    updateImages([]);
    setMessages([]);
    setProgress({ completed: 0, total: 0 });
    setDragging(false);
    dragDepth.current = 0;
    if (picker.current) picker.current.value = "";
  }

  async function upload(status: "Ready" | "Failed") {
    if (runningRef.current || !configured) return;
    const queue = imagesRef.current.filter((image) => image.status === status);
    if (!queue.length) return;
    runningRef.current = true;
    setRunning(true);
    setProgress({ completed: 0, total: queue.length });
    let cursor = 0;
    let completed = 0;
    async function worker() {
      while (mounted.current && cursor < queue.length) {
        const image = queue[cursor++];
        patchImage(image.id, { status: "Uploading", error: undefined });
        try {
          const result = await uploadMediaFile(image.file, { folder: "social_planner" });
          if (!result.secure_url?.startsWith("https://") || !result.public_id || !result.format
            || typeof result.width !== "number" || typeof result.height !== "number"
            || typeof result.bytes !== "number") {
            throw new Error("Cloudinary returned incomplete media metadata. Please retry.");
          }
          patchImage(image.id, { status: "Uploaded", result: {
            fileName: image.file.name, url: result.secure_url, publicId: result.public_id,
            type: result.resource_type, format: result.format, width: result.width,
            height: result.height, bytes: result.bytes,
          } });
        } catch (error) {
          patchImage(image.id, { status: "Failed", error: uploadError(error) });
        } finally {
          completed++;
          if (mounted.current) setProgress({ completed, total: queue.length });
        }
      }
    }
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, queue.length) }, () => worker()));
    runningRef.current = false;
    if (mounted.current) setRunning(false);
  }

  const media = useMemo(() => images.flatMap((image) => image.status === "Uploaded" && image.result ? [image.result] : []), [images]);
  const json = useMemo(() => JSON.stringify({ media }, null, 2), [media]);
  const ready = images.filter((image) => image.status === "Ready").length;
  const failed = images.filter((image) => image.status === "Failed").length;

  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      if (mounted.current) showToast("Copied", "Copied to clipboard.", "success", 1800);
    } catch {
      if (mounted.current) showToast("Copy failed", "Clipboard unavailable. Select and copy the output manually.", "error");
    }
  }

  function downloadJson() {
    const now = new Date();
    const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    const url = URL.createObjectURL(new Blob([json], { type: "application/json;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `media-upload-${date}.json`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  }

  const fileSize = (bytes: number) => bytes < 1024 * 1024 ? `${(bytes / 1024).toFixed(1)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  const STATUS_LABEL: Record<Status, string> = { Ready: "Ready", Uploading: "Uploading", Uploaded: "Uploaded", Failed: "Failed" };

  return <section aria-labelledby="media-title">
    <PageHeader
      title={<span id="media-title">Media</span>}
      description="Upload images and videos to Cloudinary, then copy their URLs or download the list as JSON."
      actions={images.length > 0 && <Button variant="secondary" disabled={running} onClick={resetBatch}><RotateCcw aria-hidden="true" />New batch</Button>}
    />
    {!configured && <p role="alert" className="mb-4 rounded-lg border border-[var(--status-failed-border)] bg-destructive-surface p-3 text-sm text-destructive">Cloudinary is not configured. Set VITE_CLOUDINARY_CLOUD_NAME and VITE_CLOUDINARY_UPLOAD_PRESET to enable uploads.</p>}
    <div
      className={cn("mb-4 flex flex-col items-center gap-3 rounded-lg border border-dashed border-border bg-panel px-4 py-10 text-center transition-[border-color,background-color,transform] duration-standard ease-out", dragging && "scale-[1.01] border-foreground bg-panel-alt")}
      onDragEnter={(event) => { event.preventDefault(); dragDepth.current++; if (!runningRef.current) setDragging(true); }}
      onDragOver={(event) => { event.preventDefault(); event.dataTransfer.dropEffect = running ? "none" : "copy"; }}
      onDragLeave={(event) => { event.preventDefault(); dragDepth.current = Math.max(0, dragDepth.current - 1); if (!dragDepth.current) setDragging(false); }}
      onDrop={(event) => { event.preventDefault(); dragDepth.current = 0; setDragging(false); addFiles(Array.from(event.dataTransfer.files)); }}
    >
      <span className="flex size-11 items-center justify-center rounded-full bg-panel-alt text-muted-foreground"><UploadCloud className="size-5" aria-hidden="true" /></span>
      <div>
        <p className="text-sm font-bold">Drop images or videos here</p>
        <p className="mt-1 text-xs text-muted-foreground">JPEG, PNG, WebP, GIF, BMP, MP4, WebM, MOV, AVI · up to {MAX_MEDIA} files · 100 MB each</p>
      </div>
      <Button variant="secondary" disabled={running || images.length >= MAX_MEDIA} onClick={() => picker.current?.click()}><ImagePlus aria-hidden="true" />Choose files</Button>
      <input ref={picker} type="file" multiple accept="image/*,video/*" hidden disabled={running} onChange={(event) => { addFiles(Array.from(event.target.files || [])); event.target.value = ""; }} />
    </div>
    {messages.length > 0 && <div role="alert" className="field-error mb-4 rounded-lg border border-[var(--status-publishing-border)] bg-panel-alt p-3 text-sm"><p className="font-semibold">Some files were skipped</p><ul className="mt-1 max-h-40 list-disc overflow-y-auto pl-5 text-muted-foreground [overflow-wrap:anywhere]">{messages.map((message, index) => <li key={index}>{message}</li>)}</ul></div>}

    {images.length > 0 && <>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h2 className="mr-auto text-md font-bold">Selected <span className="text-sm font-normal tabular-nums text-muted-foreground">{images.length}/{MAX_MEDIA}</span></h2>
        <Button variant="ghost" disabled={running} onClick={resetBatch}>Clear all</Button>
        {failed > 0 && <Button variant="secondary" disabled={running || !configured} onClick={() => void upload("Failed")}><RotateCcw aria-hidden="true" />Retry {failed} failed</Button>}
        <Button className="launch-dip" disabled={!ready || !configured} loading={running} onClick={() => void upload("Ready")}><UploadCloud aria-hidden="true" />Upload {ready > 0 ? ready : ""}</Button>
      </div>
      {progress.total > 0 && <div className="mb-3 grid gap-1.5"><Progress value={(progress.completed / progress.total) * 100} aria-label="Upload progress" /><p className="text-xs tabular-nums text-muted-foreground" role="status">{running ? "Uploading" : "Finished"} {progress.completed}/{progress.total} · {media.length} uploaded · {failed} failed</p></div>}
      <ul className="stagger grid gap-2 sm:grid-cols-2">{images.map((image) => {
        const video = isVideoFile(image.file);
        const StatusIcon = image.status === "Uploaded" ? CheckCircle2 : image.status === "Failed" ? XCircle : image.status === "Uploading" ? Loader2 : CircleDashed;
        return <li key={image.id} className={cn("row-enter flex min-w-0 items-center gap-3 rounded-lg border border-border bg-panel p-2.5", image.status === "Failed" && "border-[var(--status-failed-border)]", image.status === "Uploaded" && "success-pulse")}>
          {video
            ? <video src={image.preview} preload="metadata" playsInline aria-label={`Preview of ${image.file.name}`} className="h-12 w-16 shrink-0 rounded-md bg-panel-alt object-cover" />
            : <img src={image.preview} alt="" loading="lazy" className="size-12 shrink-0 rounded-md bg-panel-alt object-cover" />}
          <div className="min-w-0 flex-1">
            <TruncatedText text={image.file.name} className="text-sm font-semibold" />
            <p className="text-xs text-muted-foreground">{video ? "Video" : "Image"} · {fileSize(image.file.size)}</p>
            {image.error && <p className="text-xs text-destructive [overflow-wrap:anywhere]">{image.error}</p>}
          </div>
          <span className={cn("flex shrink-0 items-center gap-1 text-xs font-semibold", image.status === "Uploaded" ? "text-success" : image.status === "Failed" ? "text-destructive" : "text-muted-foreground")}>
            <StatusIcon className={cn("size-4", image.status === "Uploading" && "animate-spin")} aria-hidden="true" />{STATUS_LABEL[image.status]}
          </span>
          {image.status === "Ready" && <Button variant="ghost" size="icon-sm" className="delete-dip" disabled={running} aria-label={`Remove ${image.file.name}`} onClick={() => removeImage(image.id)}><X aria-hidden="true" /></Button>}
          {image.result && <Tooltip><TooltipTrigger asChild><Button variant="ghost" size="icon-sm" aria-label={`Copy URL of ${image.file.name}`} onClick={() => void copy(image.result!.url)}><Copy aria-hidden="true" /></Button></TooltipTrigger><TooltipContent>Copy URL</TooltipContent></Tooltip>}
        </li>;
      })}</ul>
    </>}

    {media.length > 0 && <section className="mt-6 grid gap-2" aria-labelledby="media-json">
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="media-json" className="mr-auto text-md font-bold">JSON <span className="text-sm font-normal tabular-nums text-muted-foreground">{media.length} {media.length === 1 ? "file" : "files"}</span></h2>
        <Button variant="secondary" onClick={() => void copy(json)}><Copy aria-hidden="true" />Copy</Button>
        <Button variant="secondary" onClick={downloadJson}><Download aria-hidden="true" />Download</Button>
      </div>
      <pre tabIndex={0} aria-label="Generated media JSON" className="max-h-96 overflow-auto rounded-lg border border-border bg-panel p-4 font-mono text-xs leading-relaxed outline-none focus-visible:ring-2 focus-visible:ring-ring"><code>{json}</code></pre>
      <p className="text-xs text-subtle">This batch lives only in this tab. Download the JSON before you reload or close it.</p>
    </section>}
  </section>;
}
