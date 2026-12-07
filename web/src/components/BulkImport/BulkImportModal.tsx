import React, { useRef, useState } from "react";
import type { AddPostDetailedResult, NewPost } from "../../context/PostContext";
import type { Post } from "../../types/post";
import {
  BULK_JSON_TEMPLATE,
  MAX_BULK_JSON_POSTS,
  validateBulkJson,
  type BulkJsonPreviewRow,
  type BulkJsonValidationResult,
} from "../../lib/bulkJsonWorkflow";
import {
  destinationActionLabel,
  destinationToPost,
  sanitizeProcessError,
  type DestinationProcessResult,
} from "../../lib/createPostWorkflow";
import { platformDataMap } from "../common/PlatformIcon";
import { DialogBody, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useRequestClose } from "@/components/app/FormDialog";
import { FileUp, RotateCcw } from "lucide-react";
import { Textarea } from "@/components/ui/textarea";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { TruncatedText } from "@/components/app/TruncatedText";
import { ProcessResults } from "@/components/CreatePost/ProcessResults";

interface BulkImportModalProps {
  posts: Post[];
  onCreate: (post: NewPost) => Promise<AddPostDetailedResult>;
  onProcessingChange?: (processing: boolean) => void;
  onDirtyChange?: (dirty: boolean) => void;
}

type Phase = "input" | "preview" | "results";

const rowText = (row: BulkJsonPreviewRow) =>
  row.values.title || row.values.caption || row.values.content || row.values.description || "—";

const mediaLabel = (row: BulkJsonPreviewRow) => {
  if (row.mediaUrls.length) return `${row.mediaUrls.length} image URLs${row.errors.length ? " (check errors)" : ""}`;
  if (!row.mediaUrl) return "None";
  if (row.media) return `${row.media.type === "image" ? "Image" : "Video"} URL`;
  return "Unverified URL";
};

export const BulkImportModal: React.FC<BulkImportModalProps> = ({
  posts,
  onCreate,
  onProcessingChange,
  onDirtyChange,
}) => {
  const requestClose = useRequestClose();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [jsonText, setJsonText] = useState(BULK_JSON_TEMPLATE);
  const [phase, setPhase] = useState<Phase>("input");
  const [validation, setValidation] = useState<BulkJsonValidationResult | null>(null);
  const [validating, setValidating] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [results, setResults] = useState<DestinationProcessResult[]>([]);

  const updateJson = (value: string) => {
    if (processing) return;
    setJsonText(value);
    setValidation(null);
    setPhase("input");
    setResults([]);
  };

  const readJsonFile = (file?: File) => {
    if (!file || processing) return;
    const reader = new FileReader();
    reader.onload = () => updateJson(String(reader.result || ""));
    reader.readAsText(file);
  };

  const validate = async () => {
    if (!jsonText.trim() || validating || processing) return;
    setValidating(true);
    setResults([]);
    try {
      const result = await validateBulkJson(jsonText, posts);
      setValidation(result);
      setPhase("preview");
    } finally {
      setValidating(false);
    }
  };

  const processRows = async () => {
    if (!validation?.valid || processing) return;
    const processable = validation.rows.filter(
      (row): row is BulkJsonPreviewRow & { destination: NonNullable<BulkJsonPreviewRow["destination"]> } => Boolean(row.destination),
    );
    setProcessing(true);
    onProcessingChange?.(true);
    setPhase("results");
    setResults(processable.map((row) => ({ destinationKey: row.destination.key, state: "queued", message: "Pending" })));
    const createdIds = new Map<number, string>(); // JSON row -> planner post ID, for replyToRow

    for (const row of processable) {
      const key = row.destination.key;
      setResults((current) => current.map((result) => result.destinationKey === key
        ? { ...result, state: "processing", message: "Creating planner record…" }
        : result));
      try {
        const parentId = row.replyToRow ? createdIds.get(row.replyToRow) : undefined;
        if (row.replyToRow && !parentId) throw new Error(`Reply parent row ${row.replyToRow} was not created.`);
        const post = destinationToPost(parentId ? { ...row.destination, replyToPostId: parentId } : row.destination, row.media);
        const outcome = await onCreate(post);
        createdIds.set(row.row, outcome.post.id);
        if (outcome.nativeAttempted && !outcome.nativeSucceeded) {
          setResults((current) => current.map((result) => result.destinationKey === key
            ? { ...result, state: "failed", message: "Planner record created; native submission failed", postId: outcome.post.id, error: sanitizeProcessError(outcome.error) }
            : result));
        } else {
          const action = row.action ? destinationActionLabel(row.action) : "Planner record created";
          setResults((current) => current.map((result) => result.destinationKey === key
            ? { ...result, state: "success", message: action, postId: outcome.post.id }
            : result));
        }
      } catch (error) {
        setResults((current) => current.map((result) => result.destinationKey === key
          ? { ...result, state: "failed", message: "Creation failed", error: sanitizeProcessError(error) }
          : result));
      }
    }

    setProcessing(false);
    onProcessingChange?.(false);
  };

  const dirty = phase !== "results" && jsonText !== BULK_JSON_TEMPLATE;
  React.useEffect(() => { onDirtyChange?.(dirty); }, [dirty, onDirtyChange]);


  return (
    <>
      <DialogBody>
        {phase === "input" && (
          <div className="step-panel grid gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" variant="secondary" size="sm" onClick={() => fileInputRef.current?.click()}><FileUp aria-hidden="true" />Load .json file</Button>
              <Button type="button" variant="ghost" size="sm" onClick={() => updateJson(BULK_JSON_TEMPLATE)}><RotateCcw aria-hidden="true" />Reset example</Button>
              <input ref={fileInputRef} type="file" accept=".json,application/json" hidden onChange={(event) => readJsonFile(event.target.files?.[0])} />
              <p className="ml-auto text-xs text-subtle">schemaVersion 1 · up to {MAX_BULK_JSON_POSTS} posts · public media URLs only</p>
            </div>
            <Textarea className="min-h-80 font-mono text-xs leading-relaxed [tab-size:2]" value={jsonText} onChange={(event) => updateJson(event.target.value)} spellCheck={false} aria-label="Bulk scheduling JSON" />
            <details className="rounded-md border border-border px-3 py-2 text-xs text-muted-foreground">
              <summary className="cursor-pointer text-sm font-semibold text-foreground">Field reference</summary>
              <p className="mt-2 leading-relaxed">Root: <code>schemaVersion</code>, <code>posts</code>. Each post: <code>platform</code>, <code>contentType</code>, the text fields for that platform, <code>date</code>, <code>time</code>, and optionally <code>mediaUrl</code> (one image or video) or <code>mediaUrls</code> (Facebook multiple images, Instagram or Threads carousel: two or more image URLs in order). Threads only: <code>pollOptions</code> (2–4 options, up to 25 characters), <code>replies</code> (<code>{"{"} content, time, date? {"}"}</code>, date defaults to the post's) and one reply target: <code>replyToRow</code> (an earlier row), <code>replyToPostId</code> (planner post) or <code>replyToId</code> (Threads post ID). Unknown fields are rejected.</p>
            </details>
          </div>
        )}

        {phase === "preview" && validation && (
          <div className="step-panel grid gap-3">
            <p className="text-sm text-muted-foreground">Nothing is saved yet. {validation.valid ? "Everything checks out." : "Fix every error, then validate again."}</p>
            {validation.rootErrors.length > 0 && <ul role="alert" className="field-error list-disc rounded-lg border border-[var(--status-failed-border)] bg-destructive-surface py-2 pl-8 pr-3 text-sm text-destructive">{validation.rootErrors.map((error) => <li key={error}>{error}</li>)}</ul>}
            <Table wrapperClassName="max-h-[50dvh] overflow-y-auto" className="min-w-[960px] table-fixed text-xs">
              <colgroup><col className="w-12" /><col className="w-24" /><col className="w-32" /><col className="w-28" /><col /><col className="w-24" /><col className="w-16" /><col className="w-36" /><col className="w-56" /></colgroup>
              <TableHeader className="sticky top-0 z-sticky">
                <TableRow className="hover:bg-transparent"><TableHead>Row</TableHead><TableHead>Platform</TableHead><TableHead>Type</TableHead><TableHead>Media</TableHead><TableHead>Text</TableHead><TableHead>Date</TableHead><TableHead>Time</TableHead><TableHead>Action</TableHead><TableHead>Status</TableHead></TableRow>
              </TableHeader>
              <TableBody>
                {validation.rows.map((row) => (
                  <TableRow key={row.row} className={row.errors.length ? "bg-destructive-surface/40" : undefined}>
                    <TableCell className="tabular-nums">{row.row}</TableCell>
                    <TableCell className="truncate">{row.destination ? platformDataMap[row.destination.platform].name : row.values.platform || "—"}</TableCell>
                    <TableCell className="truncate">{row.destination?.contentType || row.values.contentType || "—"}{row.replyToRow ? ` · reply to row ${row.replyToRow}` : row.destination?.replyToPostId || row.destination?.replyToId ? " · reply" : ""}</TableCell>
                    <TableCell className="truncate">{mediaLabel(row)}</TableCell>
                    <TableCell><TruncatedText text={rowText(row)} /></TableCell>
                    <TableCell className="whitespace-nowrap tabular-nums">{row.values.date || "—"}</TableCell>
                    <TableCell className="tabular-nums">{row.values.time || "—"}</TableCell>
                    <TableCell className="truncate">{row.action ? destinationActionLabel(row.action) : "—"}</TableCell>
                    <TableCell>
                      <span className={row.errors.length ? "font-semibold text-destructive" : "font-semibold text-success"}>{row.errors.length ? "Error" : "Ready"}</span>
                      {row.errors.map((error) => <span className="block text-destructive [overflow-wrap:anywhere]" key={error}>{error}</span>)}
                      {row.warnings.map((warning) => <span className="block text-warning [overflow-wrap:anywhere]" key={warning}>{warning}</span>)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}

        {phase === "results" && validation && (
          <ProcessResults processing={processing} rows={validation.rows.map((row) => ({
            key: String(row.row),
            platform: row.destination?.platform,
            title: `Row ${row.row} · ${row.destination ? platformDataMap[row.destination.platform].name : row.values.platform} · ${row.destination?.contentType || row.values.contentType}`,
            result: results.find((item) => item.destinationKey === row.destination?.key),
          }))} />
        )}
      </DialogBody>

      <DialogFooter className="justify-between">
        <div>{phase === "preview" && <Button type="button" variant="ghost" onClick={() => setPhase("input")}>Edit JSON</Button>}</div>
        <div className="flex gap-2">
          {phase !== "results" && <Button type="button" variant="secondary" onClick={requestClose}>Cancel</Button>}
          {phase === "input" && <Button type="button" onClick={validate} disabled={!jsonText.trim()} loading={validating}>Validate and preview</Button>}
          {phase === "preview" && <Button type="button" className="launch-dip" onClick={processRows} disabled={!validation?.valid}>Schedule {validation?.rows.length ?? 0} posts</Button>}
          {phase === "results" && <Button type="button" onClick={requestClose} loading={processing}>Done</Button>}
        </div>
      </DialogFooter>
    </>
  );
};
