import React, { useMemo, useState } from "react";
import type { AddPostDetailedResult, NewPost } from "../../context/PostContext";
import type { Post } from "../../types/post";
import {
  PLATFORM_CAPABILITIES,
  getContentTypeCapability,
  type PublishingPlatform,
} from "../../lib/contentTypes";
import {
  destinationAction,
  destinationActionLabel,
  destinationToPost,
  findDuplicateConflictsForCandidates,
  sanitizeProcessError,
  validateDestination,
  validateRemoteMediaUrl,
  type CreateMediaSource,
  type DestinationDraft,
  type DestinationProcessResult,
} from "../../lib/createPostWorkflow";
import {
  addDaysToLocalDate,
  deriveStrategySlots,
  loadStrategies,
  MAX_STRATEGY_DESTINATIONS,
  saveStrategies,
  validateStrategy,
  type PublishingStrategy,
  type StrategyRule,
  type StrategySlotDefinition,
} from "../../lib/strategyWorkflow";
import { getSupportedTypes, isImageFile, isVideoFile, uploadMediaFile, validateMediaFile } from "../../lib/cloudinary";
import { PlatformIcon, platformDataMap } from "../common/PlatformIcon";
import { DialogBody, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useRequestClose } from "@/components/app/FormDialog";
import { showToast } from "@/components/common/Toast";
import { Check, ImagePlus, Link2, Pencil, Plus, Trash2, Upload } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { FormField } from "@/components/app/FormField";
import { DatePicker } from "@/components/app/DatePicker";
import { TruncatedText } from "@/components/app/TruncatedText";
import { StepIndicator } from "./StepIndicator";
import { ProcessResults } from "./ProcessResults";
import { formatDate, formatTime } from "@/lib/dates";
import { cn } from "@/lib/utils";

interface StrategyWorkflowProps {
  posts: Post[];
  onCreate: (post: NewPost) => Promise<AddPostDetailedResult>;
  onProcessingChange?: (processing: boolean) => void;
  onDirtyChange?: (dirty: boolean) => void;
}

type Step = "strategy" | "slots" | "metadata" | "review" | "results";
type SlotMode = "upload" | "url";
interface SlotValue {
  definition: StrategySlotDefinition;
  mode: SlotMode;
  text: string;
  urlInput: string;
  media: CreateMediaSource | null;
  busy: boolean;
  error: string;
}
interface GeneratedDestination extends DestinationDraft {
  ruleId: string;
  slotName: string;
}

const PLATFORMS = Object.keys(PLATFORM_CAPABILITIES) as PublishingPlatform[];
const todayLocal = () => {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
};
const validLocalDate = (value: string) => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return date.getFullYear() === Number(match[1]) && date.getMonth() === Number(match[2]) - 1 && date.getDate() === Number(match[3]);
};
const newRule = (): StrategyRule => ({ id: crypto.randomUUID(), slotName: "MainImage", platform: "ig", contentType: "Image", dayOffset: 0, time: "10:00" });
const slotKey = (name: string) => name.trim().toLowerCase();
const previewText = (destination: DestinationDraft) => destination.title || destination.caption || destination.content || destination.description || "—";

function metadataFields(platform: PublishingPlatform): Array<"title" | "caption" | "content" | "description"> {
  if (platform === "ig") return ["caption"];
  if (platform === "th" || platform === "fb") return ["content"];
  return ["title", "description"];
}

export const StrategyWorkflow: React.FC<StrategyWorkflowProps> = ({ posts, onCreate, onProcessingChange, onDirtyChange }) => {
  const requestClose = useRequestClose();
  const [strategies, setStrategies] = useState<PublishingStrategy[]>(loadStrategies);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [strategyName, setStrategyName] = useState("");
  const [rules, setRules] = useState<StrategyRule[]>([newRule()]);
  const [strategyErrors, setStrategyErrors] = useState<string[]>([]);
  const [activeStrategy, setActiveStrategy] = useState<PublishingStrategy | null>(null);
  const [step, setStep] = useState<Step>("strategy");
  const [baseDate, setBaseDate] = useState(todayLocal());
  const [slots, setSlots] = useState<Record<string, SlotValue>>({});
  const [slotErrors, setSlotErrors] = useState<string[]>([]);
  const [destinations, setDestinations] = useState<GeneratedDestination[]>([]);
  const [metadataJson, setMetadataJson] = useState("");
  const [metadataErrors, setMetadataErrors] = useState<string[]>([]);
  const [metadataNotice, setMetadataNotice] = useState("");
  const [processing, setProcessing] = useState(false);
  const [results, setResults] = useState<DestinationProcessResult[]>([]);

  const persist = (next: PublishingStrategy[]) => {
    setStrategies(next);
    saveStrategies(next);
  };

  const resetEditor = () => {
    setEditingId(null);
    setStrategyName("");
    setRules([newRule()]);
    setStrategyErrors([]);
  };

  const saveStrategy = () => {
    const normalizedRules = rules.map((rule) => ({ ...rule, slotName: rule.slotName.trim(), contentType: getContentTypeCapability(rule.platform, rule.contentType)?.name || rule.contentType }));
    const errors = validateStrategy(strategyName, normalizedRules);
    setStrategyErrors(errors);
    if (errors.length) return;
    const now = new Date().toISOString();
    if (editingId) {
      persist(strategies.map((strategy) => strategy.id === editingId
        ? { ...strategy, name: strategyName.trim(), rules: normalizedRules, updatedAt: now }
        : strategy));
    } else {
      persist([...strategies, { id: crypto.randomUUID(), name: strategyName.trim(), rules: normalizedRules, createdAt: now, updatedAt: now }]);
    }
    resetEditor();
  };

  const editStrategy = (strategy: PublishingStrategy) => {
    setEditingId(strategy.id);
    setStrategyName(strategy.name);
    setRules(strategy.rules.map((rule) => ({ ...rule })));
    setStrategyErrors([]);
  };

  const deleteStrategy = (strategy: PublishingStrategy) => {
    const previous = strategies;
    persist(strategies.filter((item) => item.id !== strategy.id));
    if (editingId === strategy.id) resetEditor();
    showToast("Strategy deleted", strategy.name, "info", 6000, { label: "Undo", onClick: () => persist(previous) });
  };

  const useStrategy = (strategy: PublishingStrategy) => {
    const definitions = deriveStrategySlots(strategy.rules);
    const nextSlots: Record<string, SlotValue> = {};
    definitions.forEach((definition) => {
      nextSlots[slotKey(definition.name)] = { definition, mode: "upload", text: "", urlInput: "", media: null, busy: false, error: "" };
    });
    setActiveStrategy(strategy);
    setBaseDate(todayLocal());
    setSlots(nextSlots);
    setSlotErrors([]);
    setDestinations([]);
    setMetadataJson("");
    setMetadataErrors([]);
    setMetadataNotice("");
    setResults([]);
    setStep("slots");
  };

  const updateSlot = (key: string, changes: Partial<SlotValue>) => setSlots((current) => ({ ...current, [key]: { ...current[key], ...changes } }));

  const uploadSlotFile = async (key: string, file?: File) => {
    if (!file) return;
    const slot = slots[key];
    const validation = validateMediaFile(file);
    if (!validation.valid) return updateSlot(key, { media: null, error: validation.error || "Invalid media file." });
    const detected = isImageFile(file) ? "image" : isVideoFile(file) ? "video" : null;
    if (detected !== slot.definition.type) return updateSlot(key, { media: null, error: `${slot.definition.name} requires ${slot.definition.type} media.` });
    updateSlot(key, { busy: true, error: "" });
    try {
      const uploaded = await uploadMediaFile(file, { folder: "social_planner" });
      updateSlot(key, { busy: false, media: { url: uploaded.secure_url, publicId: uploaded.public_id, bytes: uploaded.bytes, identity: uploaded.secure_url, type: detected, origin: "upload" }, urlInput: uploaded.secure_url });
    } catch (error) {
      updateSlot(key, { busy: false, media: null, error: sanitizeProcessError(error) });
    }
  };

  const validateSlotUrl = async (key: string) => {
    const slot = slots[key];
    updateSlot(key, { busy: true, media: null, error: "" });
    try {
      const media = await validateRemoteMediaUrl(slot.urlInput);
      if (media.type !== slot.definition.type) throw new Error(`${slot.definition.name} requires ${slot.definition.type} media, but the URL contains ${media.type}.`);
      updateSlot(key, { busy: false, media });
    } catch (error) {
      updateSlot(key, { busy: false, media: null, error: sanitizeProcessError(error) });
    }
  };

  const generateDestinations = () => {
    if (!activeStrategy) return;
    const errors: string[] = [];
    if (!validLocalDate(baseDate)) errors.push("Choose a valid base date.");
    Object.values(slots).forEach((slot) => {
      if (slot.definition.type === "text" && !slot.text.trim()) errors.push(`${slot.definition.name}: text is required.`);
      if (slot.definition.type !== "text" && !slot.media) errors.push(`${slot.definition.name}: validate or upload ${slot.definition.type} media.`);
      if (slot.busy) errors.push(`${slot.definition.name}: media validation is still in progress.`);
    });
    setSlotErrors(errors);
    if (errors.length) return;

    setDestinations(activeStrategy.rules.map((rule) => {
      const previous = destinations.find((destination) => destination.ruleId === rule.id);
      const type = getContentTypeCapability(rule.platform, rule.contentType)!;
      const slot = slots[slotKey(rule.slotName)];
      return {
        key: `strategy-rule-${rule.id}`,
        ruleId: rule.id,
        slotName: rule.slotName,
        platform: rule.platform,
        contentType: type.name,
        mediaType: type.mediaType,
        title: previous?.title || "",
        caption: previous?.caption || "",
        content: slot.definition.type === "text" ? slot.text.trim() : previous?.content || "",
        description: previous?.description || "",
        date: addDaysToLocalDate(baseDate, rule.dayOffset),
        time: rule.time,
      };
    }));
    setMetadataErrors([]);
    setMetadataNotice("");
    setStep("metadata");
  };

  const updateDestination = (key: string, changes: Partial<GeneratedDestination>) => {
    setDestinations((current) => current.map((destination) => destination.key === key ? { ...destination, ...changes } : destination));
  };

  const applyMetadataJson = () => {
    const errors: string[] = [];
    let parsed: unknown;
    try { parsed = JSON.parse(metadataJson); } catch (error) {
      setMetadataErrors([`Metadata JSON could not be parsed: ${error instanceof Error ? error.message : "Invalid JSON."}`]);
      return;
    }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return setMetadataErrors(["Metadata JSON root must be an object."]);
    const root = parsed as Record<string, unknown>;
    const unknownRoot = Object.keys(root).filter((key) => key !== "schemaVersion" && key !== "slots");
    if (unknownRoot.length) errors.push(`Unknown root field(s): ${unknownRoot.join(", ")}.`);
    if (root.schemaVersion !== 1) errors.push("schemaVersion must be 1.");
    if (!root.slots || typeof root.slots !== "object" || Array.isArray(root.slots)) errors.push("slots must be an object.");
    const changes = new Map<string, Partial<GeneratedDestination>>();
    if (!errors.length) {
      Object.entries(root.slots as Record<string, unknown>).forEach(([slotName, rawSlot]) => {
        if (!slots[slotKey(slotName)]) { errors.push(`Unknown slot "${slotName}".`); return; }
        if (!rawSlot || typeof rawSlot !== "object" || Array.isArray(rawSlot)) { errors.push(`${slotName} must be an object.`); return; }
        const slotObject = rawSlot as Record<string, unknown>;
        if (Object.keys(slotObject).some((key) => key !== "destinations")) errors.push(`${slotName}: only destinations is supported.`);
        if (!Array.isArray(slotObject.destinations)) { errors.push(`${slotName}.destinations must be an array.`); return; }
        slotObject.destinations.forEach((rawEntry, index) => {
          const label = `${slotName}.destinations[${index}]`;
          if (!rawEntry || typeof rawEntry !== "object" || Array.isArray(rawEntry)) { errors.push(`${label} must be an object.`); return; }
          const entry = rawEntry as Record<string, unknown>;
          const allowed = new Set(["platform", "contentType", "dayOffset", "time", "title", "caption", "content", "description"]);
          const unknown = Object.keys(entry).filter((key) => !allowed.has(key));
          if (unknown.length) errors.push(`${label}: unknown field(s): ${unknown.join(", ")}.`);
          if (typeof entry.platform !== "string" || typeof entry.contentType !== "string" || typeof entry.dayOffset !== "number" || typeof entry.time !== "string") {
            errors.push(`${label}: platform, contentType, dayOffset and time are required.`); return;
          }
          const matches = activeStrategy?.rules.filter((rule) => slotKey(rule.slotName) === slotKey(slotName) && rule.platform === entry.platform
            && getContentTypeCapability(rule.platform, rule.contentType)?.name === getContentTypeCapability(rule.platform, entry.contentType as string)?.name
            && rule.dayOffset === entry.dayOffset && rule.time === entry.time) || [];
          if (matches.length !== 1) { errors.push(`${label}: destination match is ${matches.length ? "ambiguous" : "not in this strategy"}.`); return; }
          const destination = destinations.find((item) => item.ruleId === matches[0].id)!;
          const supported = new Set(metadataFields(destination.platform));
          const update: Partial<GeneratedDestination> = {};
          (["title", "caption", "content", "description"] as const).forEach((field) => {
            if (entry[field] === undefined) return;
            if (typeof entry[field] !== "string") errors.push(`${label}.${field} must be a string.`);
            else if (!supported.has(field)) errors.push(`${label}.${field} is unsupported for ${platformDataMap[destination.platform].name}.`);
            else update[field] = entry[field] as string;
          });
          changes.set(destination.key, update);
        });
      });
    }
    setMetadataErrors(errors);
    if (errors.length) { setMetadataNotice(""); return; }
    setDestinations((current) => current.map((destination) => ({ ...destination, ...(changes.get(destination.key) || {}) })));
    setMetadataNotice(`Populated metadata for ${changes.size} destination${changes.size === 1 ? "" : "s"}. Review and edit the fields below.`);
  };

  const validationRows = useMemo(() => destinations.map((destination) => {
    const media = slots[slotKey(destination.slotName)]?.media || null;
    const validation = validateDestination(destination, media);
    return { destination, media, validation, action: validation.scheduledAt ? destinationAction(destination, validation.scheduledAt) : undefined };
  }), [destinations, slots]);
  const conflicts = useMemo(() => findDuplicateConflictsForCandidates(
    destinations.map((destination) => ({ destination, mediaUrl: slots[slotKey(destination.slotName)]?.media?.url || null })), posts,
  ), [destinations, slots, posts]);
  const hasReviewErrors = validationRows.some((row) => row.validation.errors.length > 0) || conflicts.length > 0;

  const processDestinations = async () => {
    if (processing || hasReviewErrors) return;
    setProcessing(true);
    onProcessingChange?.(true);
    setStep("results");
    setResults(destinations.map((destination) => ({ destinationKey: destination.key, state: "queued", message: "Pending" })));
    for (const destination of destinations) {
      setResults((current) => current.map((result) => result.destinationKey === destination.key ? { ...result, state: "processing", message: "Creating planner record…" } : result));
      try {
        const media = slots[slotKey(destination.slotName)]?.media || null;
        const post = destinationToPost(destination, media);
        const outcome = await onCreate(post);
        if (outcome.nativeAttempted && !outcome.nativeSucceeded) {
          setResults((current) => current.map((result) => result.destinationKey === destination.key
            ? { ...result, state: "failed", message: "Planner record created; native submission failed", postId: outcome.post.id, error: sanitizeProcessError(outcome.error) } : result));
        } else {
          const action = destinationAction(destination, post.scheduledAt!);
          setResults((current) => current.map((result) => result.destinationKey === destination.key
            ? { ...result, state: "success", message: destinationActionLabel(action), postId: outcome.post.id } : result));
        }
      } catch (error) {
        setResults((current) => current.map((result) => result.destinationKey === destination.key
          ? { ...result, state: "failed", message: "Creation failed", error: sanitizeProcessError(error) } : result));
      }
    }
    setProcessing(false);
    onProcessingChange?.(false);
  };

  const dirty = (step !== "strategy" && step !== "results") || (step === "strategy" && Boolean(strategyName.trim()));
  React.useEffect(() => { onDirtyChange?.(dirty); }, [dirty, onDirtyChange]);


  return (
    <>
      <DialogBody>
        <StepIndicator steps={["Strategy", "Content", "Text", "Review", "Results"]} current={["strategy", "slots", "metadata", "review", "results"].indexOf(step)} />

        {step === "strategy" && <div className="step-panel grid gap-5 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.3fr)]">
          <section className="grid content-start gap-3">
            <div><h3 className="text-sm font-bold">Saved strategies</h3><p className="text-xs text-muted-foreground">A strategy stores where and when to post. You add the content each time.</p></div>
            {strategies.length === 0 && <p className="rounded-lg border border-dashed border-border p-4 text-center text-sm text-muted-foreground">No strategies yet. Create one on the right.</p>}
            <ul className="stagger grid gap-2">{strategies.map((strategy) => {
              const slotCount = deriveStrategySlots(strategy.rules).length;
              return <li className="row-enter flex min-w-0 items-center gap-2 rounded-lg border border-border bg-panel-alt p-3" key={strategy.id}>
                <div className="min-w-0 flex-1"><TruncatedText text={strategy.name} className="text-sm font-semibold" /><p className="text-xs text-muted-foreground">{strategy.rules.length} {strategy.rules.length === 1 ? "destination" : "destinations"} · {slotCount} {slotCount === 1 ? "slot" : "slots"}</p></div>
                <Button type="button" size="sm" onClick={() => useStrategy(strategy)}>Use</Button>
                <Button type="button" variant="ghost" size="icon-sm" aria-label={`Edit ${strategy.name}`} onClick={() => editStrategy(strategy)}><Pencil aria-hidden="true" /></Button>
                <Button type="button" variant="ghost" size="icon-sm" className="delete-dip text-destructive hover:text-destructive" aria-label={`Delete ${strategy.name}`} onClick={() => deleteStrategy(strategy)}><Trash2 aria-hidden="true" /></Button>
              </li>;
            })}</ul>
          </section>
          <section className="grid content-start gap-4 rounded-lg border border-border bg-panel-alt p-4">
            <h3 className="text-sm font-bold">{editingId ? "Edit strategy" : "New strategy"}</h3>
            <FormField label="Name">{(control) => <Input {...control} value={strategyName} onChange={(event) => setStrategyName(event.target.value)} placeholder="e.g. Excel reel distribution" />}</FormField>
            <ol className="grid gap-3">{rules.map((rule, index) => {
              const capability = getContentTypeCapability(rule.platform, rule.contentType);
              return <li className="row-enter grid gap-3 rounded-md border border-border bg-panel p-3" key={rule.id}>
                <div className="flex items-center justify-between text-xs font-bold">Destination {index + 1}
                  {rules.length > 1 && <Button type="button" variant="ghost" size="icon-sm" className="delete-dip" aria-label={`Remove destination ${index + 1}`} onClick={() => setRules((current) => current.filter((item) => item.id !== rule.id))}><Trash2 aria-hidden="true" /></Button>}
                </div>
                <div className="grid gap-3 sm:grid-cols-3">
                  <FormField label="Slot" hint={`Needs ${capability?.mediaType === "none" ? "text" : capability?.mediaType || "media"}`}>{(control) => <Input {...control} value={rule.slotName} onChange={(event) => setRules((current) => current.map((item) => item.id === rule.id ? { ...item, slotName: event.target.value } : item))} />}</FormField>
                  <FormField label="Platform">{(control) => (
                    <Select value={rule.platform} onValueChange={(value) => { const platform = value as PublishingPlatform; setRules((current) => current.map((item) => item.id === rule.id ? { ...item, platform, contentType: PLATFORM_CAPABILITIES[platform].contentTypes[0].name } : item)); }}>
                      <SelectTrigger {...control}><SelectValue /></SelectTrigger>
                      <SelectContent>{PLATFORMS.map((platform) => <SelectItem key={platform} value={platform}><PlatformIcon platform={platform} />{platformDataMap[platform].name}</SelectItem>)}</SelectContent>
                    </Select>
                  )}</FormField>
                  <FormField label="Type">{(control) => (
                    <Select value={rule.contentType} onValueChange={(value) => setRules((current) => current.map((item) => item.id === rule.id ? { ...item, contentType: value } : item))}>
                      <SelectTrigger {...control}><SelectValue /></SelectTrigger>
                      <SelectContent>{PLATFORM_CAPABILITIES[rule.platform].contentTypes.map((type) => <SelectItem key={type.name} value={type.name}>{type.name}</SelectItem>)}</SelectContent>
                    </Select>
                  )}</FormField>
                  <FormField label="Days after start">{(control) => <Input {...control} type="number" inputMode="numeric" min={0} value={rule.dayOffset} onChange={(event) => setRules((current) => current.map((item) => item.id === rule.id ? { ...item, dayOffset: Math.max(0, Number(event.target.value) || 0) } : item))} />}</FormField>
                  <FormField label="Time">{(control) => <Input {...control} type="time" value={rule.time} onChange={(event) => setRules((current) => current.map((item) => item.id === rule.id ? { ...item, time: event.target.value } : item))} />}</FormField>
                </div>
              </li>;
            })}</ol>
            {strategyErrors.length > 0 && <ul role="alert" className="field-error list-disc pl-5 text-sm text-destructive">{strategyErrors.map((error) => <li key={error}>{error}</li>)}</ul>}
            <div className="flex flex-wrap justify-end gap-2">
              <Button type="button" variant="secondary" disabled={rules.length >= MAX_STRATEGY_DESTINATIONS} onClick={() => setRules((current) => [...current, newRule()])}><Plus aria-hidden="true" />Add destination</Button>
              {editingId && <Button type="button" variant="ghost" onClick={resetEditor}>Cancel edit</Button>}
              <Button type="button" onClick={saveStrategy}>{editingId ? "Save changes" : "Save strategy"}</Button>
            </div>
          </section>
        </div>}

        {step === "slots" && activeStrategy && <div className="step-panel grid gap-4">
          <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_14rem] sm:items-end">
            <div className="min-w-0"><h3 className="truncate text-md font-bold">{activeStrategy.name}</h3><p className="text-sm text-muted-foreground">Add content for each slot. One upload is reused by every destination that uses the slot.</p></div>
            <FormField label="Start date">{(control) => <DatePicker {...control} value={baseDate} onChange={setBaseDate} />}</FormField>
          </div>
          <div className="grid gap-3">{Object.entries(slots).map(([key, slot]) => <section className="grid gap-3 rounded-lg border border-border bg-panel-alt p-4" key={key}>
            <h4 className="flex min-w-0 items-center gap-2 text-sm font-bold"><span className="truncate">{slot.definition.name}</span><span className="ml-auto shrink-0 text-xs font-normal text-muted-foreground">{slot.definition.type} · {slot.definition.ruleCount} {slot.definition.ruleCount === 1 ? "destination" : "destinations"}</span></h4>
            {slot.definition.type === "text" ? <Textarea aria-label={`${slot.definition.name} text`} value={slot.text} onChange={(event) => updateSlot(key, { text: event.target.value, error: "" })} placeholder="Text for this slot" /> : <>
              <ToggleGroup type="single" aria-label="Source" value={slot.mode} onValueChange={(value) => value && updateSlot(key, { mode: value as SlotMode, media: null, error: "" })} className="w-fit">
                <ToggleGroupItem value="upload"><Upload className="size-3.5" aria-hidden="true" />Upload</ToggleGroupItem>
                <ToggleGroupItem value="url"><Link2 className="size-3.5" aria-hidden="true" />URL</ToggleGroupItem>
              </ToggleGroup>
              {slot.mode === "upload"
                ? <div className="flex flex-wrap items-center gap-3"><label className={cn(buttonVariants({ variant: "secondary" }), "cursor-pointer", slot.busy && "pointer-events-none opacity-50")}><ImagePlus aria-hidden="true" />Choose {slot.definition.type}<input type="file" className="sr-only" accept={getSupportedTypes().join(",")} disabled={slot.busy} onChange={(event) => uploadSlotFile(key, event.target.files?.[0])} /></label></div>
                : <div className="flex gap-2"><Input aria-label={`${slot.definition.name} URL`} inputMode="url" value={slot.urlInput} onChange={(event) => updateSlot(key, { urlInput: event.target.value, media: null, error: "" })} placeholder="https://…" /><Button type="button" variant="secondary" disabled={!slot.urlInput.trim()} loading={slot.busy} onClick={() => validateSlotUrl(key)}>Check</Button></div>}
              {slot.busy && <Progress aria-label="Working" />}
              {slot.media && <div className="enter-fade flex items-center gap-3 rounded-md border border-border p-2">{slot.media.type === "image" ? <img src={slot.media.url} alt="" className="h-12 w-16 rounded-md bg-black object-cover" /> : <video src={slot.media.url} preload="metadata" className="h-12 w-16 rounded-md bg-black object-cover" />}<div className="min-w-0"><p className="flex items-center gap-1.5 text-sm font-semibold"><Check className="check-draw size-4 text-success" aria-hidden="true" />{slot.media.type === "image" ? "Image ready" : "Video ready"}</p><p className="text-xs text-muted-foreground">{slot.media.origin === "upload" ? "Uploaded once" : "Public URL"}</p></div></div>}
            </>}
            {slot.error && <p role="alert" className="field-error text-sm text-destructive">{slot.error}</p>}
          </section>)}</div>
          {slotErrors.length > 0 && <ul role="alert" className="field-error list-disc pl-5 text-sm text-destructive">{slotErrors.map((error) => <li key={error}>{error}</li>)}</ul>}
        </div>}

        {step === "metadata" && <div className="step-panel grid gap-4">
          <p className="text-sm text-muted-foreground">Write the text for each post. Each one stays editable.</p>
          <details className="rounded-lg border border-border bg-panel-alt px-3 py-2">
            <summary className="cursor-pointer text-sm font-semibold">Fill from JSON (optional)</summary>
            <div className="mt-3 grid gap-3">
              <p className="text-xs text-muted-foreground">Destinations are matched by slot, platform, type, day offset and time. This only fills fields; it never creates posts.</p>
              <Textarea className="min-h-32 font-mono text-xs" aria-label="Metadata JSON" value={metadataJson} onChange={(event) => { setMetadataJson(event.target.value); setMetadataErrors([]); setMetadataNotice(""); }} placeholder={'{"schemaVersion":1,"slots":{"MainVideo":{"destinations":[{"platform":"ig","contentType":"Reel","dayOffset":0,"time":"09:30","caption":"..."}]}}}'} />
              <Button type="button" variant="secondary" className="w-fit" disabled={!metadataJson.trim()} onClick={applyMetadataJson}>Check and fill</Button>
              {metadataNotice && <p className="success-pulse rounded-md border border-[var(--status-published-border)] p-2 text-sm">{metadataNotice}</p>}
              {metadataErrors.length > 0 && <ul role="alert" className="field-error list-disc pl-5 text-sm text-destructive">{metadataErrors.map((error) => <li key={error}>{error}</li>)}</ul>}
            </div>
          </details>
          <div className="grid gap-3">{destinations.map((destination) => <section className="grid gap-3 rounded-lg border border-border bg-panel-alt p-4" key={destination.key}>
            <h4 className="flex min-w-0 items-center gap-2 text-sm font-bold"><PlatformIcon platform={destination.platform} /><span className="truncate">{platformDataMap[destination.platform].name} · {destination.contentType}</span><span className="ml-auto shrink-0 text-xs font-normal tabular-nums text-muted-foreground">{formatDate(destination.date, { short: true })}, {formatTime(destination.time)} · {destination.slotName}</span></h4>
            {metadataFields(destination.platform).map((field) => (
              <FormField key={field} label={field.charAt(0).toUpperCase() + field.slice(1)} required={field === "title" || (field === "content" && destination.contentType === "Text")}>
                {(control) => field === "title"
                  ? <Input {...control} value={destination[field]} onChange={(event) => updateDestination(destination.key, { [field]: event.target.value })} />
                  : <Textarea {...control} rows={3} value={destination[field]} onChange={(event) => updateDestination(destination.key, { [field]: event.target.value })} />}
              </FormField>
            ))}
          </section>)}</div>
        </div>}

        {step === "review" && <div className="step-panel grid gap-3">
          <p className="text-sm text-muted-foreground">Nothing is saved until you schedule.</p>
          {conflicts.length > 0 && <div role="alert" className="field-error rounded-lg border border-[var(--status-failed-border)] bg-destructive-surface p-3 text-sm text-destructive"><p className="font-semibold">Fix these duplicates first</p><ul className="mt-1 list-disc pl-5">{conflicts.map((conflict) => { const destination = destinations.find((item) => item.key === conflict.destinationKey); return <li key={`${conflict.destinationKey}-${conflict.message}`}>{destination ? `${platformDataMap[destination.platform].name} ${destination.contentType} (${destination.slotName})` : "Destination"}: {conflict.source === "current operation" ? "duplicates another generated post for the same date." : conflict.message}</li>; })}</ul></div>}
          <div className="grid gap-3 md:grid-cols-2">{validationRows.map(({ destination, media, validation, action }) => <section className={cn("flex min-w-0 gap-3 rounded-lg border border-border bg-panel-alt p-4", validation.errors.length > 0 && "border-[var(--status-failed-border)]")} key={destination.key}>
            <div className="min-w-0 flex-1">
              <h4 className="mb-2 flex min-w-0 items-center gap-2 text-sm font-bold"><PlatformIcon platform={destination.platform} /><span className="truncate">{platformDataMap[destination.platform].name} · {destination.contentType}</span></h4>
              <p className="line-clamp-3 text-sm [overflow-wrap:anywhere]">{previewText(destination)}</p>
              <dl className="mt-2 grid grid-cols-[4.5rem_minmax(0,1fr)] gap-x-3 gap-y-1 text-xs">
                <dt className="text-muted-foreground">When</dt><dd>{formatDate(destination.date)}, {formatTime(destination.time)}</dd>
                <dt className="text-muted-foreground">How</dt><dd>{action ? destinationActionLabel(action) : "Invalid schedule"}</dd>
                <dt className="text-muted-foreground">Slot</dt><dd className="truncate">{destination.slotName}</dd>
              </dl>
              {validation.errors.length > 0 && <ul role="alert" className="mt-2 list-disc pl-5 text-xs text-destructive">{validation.errors.map((error) => <li key={error}>{error}</li>)}</ul>}
            </div>
            {media && (media.type === "image" ? <img src={media.url} alt="" className="h-14 w-16 shrink-0 rounded-md bg-black object-cover" /> : <video src={media.url} preload="metadata" className="h-14 w-16 shrink-0 rounded-md bg-black object-cover" />)}
          </section>)}</div>
        </div>}

        {step === "results" && <ProcessResults processing={processing} rows={results.map((result) => {
          const destination = destinations.find((item) => item.key === result.destinationKey)!;
          return { key: result.destinationKey, platform: destination.platform, title: `${platformDataMap[destination.platform].name} · ${destination.contentType} (${destination.slotName})`, result };
        })} />}
      </DialogBody>

      <DialogFooter className="justify-between">
        <div>
          {step === "slots" && <Button type="button" variant="ghost" onClick={() => setStep("strategy")}>Back</Button>}
          {step === "metadata" && <Button type="button" variant="ghost" onClick={() => setStep("slots")}>Back</Button>}
          {step === "review" && <Button type="button" variant="ghost" onClick={() => setStep("metadata")}>Edit metadata</Button>}
        </div>
        <div className="flex gap-2">
          {step !== "results" && <Button type="button" variant="secondary" onClick={requestClose} disabled={processing}>Cancel</Button>}
          {step === "slots" && <Button type="button" onClick={generateDestinations}>Next</Button>}
          {step === "metadata" && <Button type="button" onClick={() => setStep("review")}>Review</Button>}
          {step === "review" && <Button type="button" className="launch-dip" disabled={hasReviewErrors} onClick={processDestinations}>Schedule {destinations.length} {destinations.length === 1 ? "post" : "posts"}</Button>}
          {step === "results" && <Button type="button" onClick={requestClose} loading={processing}>Done</Button>}
        </div>
      </DialogFooter>
    </>
  );
};
