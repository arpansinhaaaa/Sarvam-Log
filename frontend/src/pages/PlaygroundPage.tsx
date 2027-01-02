import { type ChangeEvent, useEffect, useMemo, useRef, useState } from "react";

import { Badge } from "../components/Badge";
import { CopyButton } from "../components/CopyButton";
import { PageHeader } from "../components/PageHeader";
import { useSeo } from "../components/Seo";
import { getModels } from "../services/api";
import type { ModelCapabilityTag, ModelItem } from "../types";

const KEY_STORAGE = "sarvam-log:playground-key";
const SARVAM_BASE = "https://api.sarvam.ai";

type EndpointId = "chat" | "translate" | "tts";

interface EndpointDef {
  id: EndpointId;
  label: string;
  path: string;
  defaultBody: (model: string) => Record<string, unknown>;
}

interface ModelOption {
  /** API model id sent in the request body. */
  id: string;
  model: ModelItem;
  deprecated: boolean;
  vision: boolean;
}

const ENDPOINTS: EndpointDef[] = [
  {
    id: "chat",
    label: "Chat completions",
    path: "/v2/chat/completions",
    defaultBody: (model) => ({
      model,
      messages: [{ role: "user", content: "Hello" }],
    }),
  },
  {
    id: "translate",
    label: "Translate",
    path: "/translate",
    defaultBody: (model) => ({
      input: "Hello",
      source_language_code: "en-IN",
      target_language_code: "hi-IN",
      model,
    }),
  },
  {
    id: "tts",
    label: "Text to speech",
    path: "/text-to-speech",
    defaultBody: (model) => ({
      text: "Hello from Sarvam Log",
      target_language_code: "en-IN",
      model,
    }),
  },
];

const SELECT_CLASS = "select-field rounded py-2 pl-3.5 pr-11 text-sm text-ink";

const CAPABILITY_BY_MODALITY: Record<string, ModelCapabilityTag> = {
  text: "chat",
  vision: "vision",
  tts: "tts",
  asr: "stt",
  stt: "stt",
  translation: "translate",
  translate: "translate",
  embeddings: "embeddings",
};

/** Capability tags from the shared catalogue; falls back to modalities for older payloads. */
function capabilityTags(model: ModelItem): ModelCapabilityTag[] {
  if (model.capability_tags && model.capability_tags.length > 0) return model.capability_tags;
  const tags = new Set<ModelCapabilityTag>();
  for (const modality of model.modalities) {
    const tag = CAPABILITY_BY_MODALITY[modality.toLowerCase()];
    if (tag) tags.add(tag);
  }
  if (tags.has("vision")) tags.add("chat");
  return [...tags];
}

function isDeprecatedModel(model: ModelItem): boolean {
  if (typeof model.is_deprecated === "boolean") return model.is_deprecated;
  return /deprecat/i.test(
    `${model.name} ${model.description ?? ""} ${model.capabilities.join(" ")}`,
  );
}

function documentedApiIds(model: ModelItem): string[] {
  if (model.api_model_ids && model.api_model_ids.length > 0) return model.api_model_ids;
  return [model.model_id];
}

/**
 * Options whose catalogue capability matches the endpoint, in stable API-id order.
 *
 * Chat keeps one option per catalogue model (its primary documented API id) so
 * the picker mirrors the Models page. TTS and translate expand every documented
 * API id, so a single Bulbul page exposes its documented versions.
 */
function modelOptionsForEndpoint(endpointId: EndpointId, models: ModelItem[]): ModelOption[] {
  const options: ModelOption[] = [];
  for (const model of models) {
    const tags = capabilityTags(model);
    const matches =
      endpointId === "chat"
        ? tags.includes("chat") || tags.includes("vision")
        : endpointId === "translate"
          ? tags.includes("translate") &&
            !tags.includes("stt") &&
            !tags.includes("vision") &&
            !/^(saaras|saarika)/i.test(model.model_id)
          : endpointId === "tts"
            ? tags.includes("tts")
            : false;
    if (!matches) continue;
    const apiIds = documentedApiIds(model);
    const ids = endpointId === "chat" ? [apiIds[0]] : apiIds;
    for (const id of ids) {
      if (!id) continue;
      options.push({
        id,
        model,
        deprecated: isDeprecatedModel(model),
        vision: tags.includes("vision"),
      });
    }
  }
  return options.sort((left, right) => left.id.localeCompare(right.id));
}

function modelOptionLabel(option: ModelOption): string {
  return `${option.id}${option.deprecated ? " (DEPRECATED)" : ""}`;
}

function readStoredKey(): string {
  try {
    return window.sessionStorage.getItem(KEY_STORAGE) ?? "";
  } catch {
    return "";
  }
}

function decodeAudio(audios: unknown): string | null {
  if (!Array.isArray(audios) || typeof audios[0] !== "string") return null;
  try {
    const binary = window.atob(audios[0]);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) {
      bytes[index] = binary.charCodeAt(index);
    }
    return URL.createObjectURL(new Blob([bytes], { type: "audio/wav" }));
  } catch {
    return null;
  }
}

function isInlineImageDataUrl(value: string): boolean {
  return /^data:image\/[a-z0-9.+-]+;base64,/i.test(value.trim());
}

/** Text of the first user message in the current JSON body, or "Hello". */
function currentChatText(bodyText: string): string {
  try {
    const parsed = JSON.parse(bodyText) as {
      messages?: Array<{ role?: string; content?: unknown }>;
    };
    const user = parsed.messages?.find((message) => message.role === "user");
    if (typeof user?.content === "string") return user.content;
    if (Array.isArray(user?.content)) {
      const textPart = user.content.find(
        (part) =>
          part &&
          typeof part === "object" &&
          (part as { type?: string }).type === "text",
      ) as { text?: string } | undefined;
      if (textPart?.text) return textPart.text;
    }
  } catch {
    // Fall through to the default text.
  }
  return "Hello";
}

/**
 * Chat Completions V2 body. Vision models accept an OpenAI-compatible content
 * array with an inline base64 `image_url` part; remote HTTP(S) URLs are rejected.
 */
function buildChatBody(
  model: string,
  text: string,
  imageDataUrl: string | null,
): Record<string, unknown> {
  if (!imageDataUrl) {
    return { model, messages: [{ role: "user", content: text }] };
  }
  return {
    model,
    messages: [
      {
        role: "user",
        content: [
          { type: "text", text },
          { type: "image_url", image_url: { url: imageDataUrl } },
        ],
      },
    ],
  };
}

/** API playground: the user's own key stays in this browser tab and goes only to Sarvam. */
export function PlaygroundPage() {
  useSeo({
    title: "Sarvam AI API Playground — Bring Your Own Key | Sarvam Log",
    description:
      "Try Sarvam AI chat, translation and text-to-speech endpoints with your own API key. The key stays in your browser tab and is never stored or logged by Sarvam Log.",
    path: "/playground",
  });

  const [apiKey, setApiKey] = useState(readStoredKey);
  const [models, setModels] = useState<ModelItem[]>([]);
  const [model, setModel] = useState("");
  const [endpointId, setEndpointId] = useState<EndpointId>("chat");
  const [bodyText, setBodyText] = useState(() =>
    JSON.stringify(ENDPOINTS[0].defaultBody(""), null, 2),
  );
  const [imageDataUrl, setImageDataUrl] = useState<string | null>(null);
  const [imageName, setImageName] = useState("");
  const [imageUrlInput, setImageUrlInput] = useState("");
  const [imageError, setImageError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [status, setStatus] = useState<number | null>(null);
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [responseText, setResponseText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const keyInputRef = useRef<HTMLInputElement>(null);

  const endpoint = useMemo(
    () => ENDPOINTS.find((item) => item.id === endpointId) ?? ENDPOINTS[0],
    [endpointId],
  );
  const availableOptions = useMemo(
    () => modelOptionsForEndpoint(endpointId, models),
    [endpointId, models],
  );
  const selectedOption = availableOptions.find((option) => option.id === model);
  const isVision = endpointId === "chat" && Boolean(selectedOption?.vision);

  // Keep the selected model valid for the endpoint (e.g. TTS models for TTS).
  useEffect(() => {
    if (availableOptions.length === 0) return;
    if (!availableOptions.some((option) => option.id === model)) {
      const nextModel = availableOptions[0].id;
      setModel(nextModel);
      setImageDataUrl(null);
      setImageName("");
      setImageUrlInput("");
      setImageError(null);
      setBodyText(JSON.stringify(endpoint.defaultBody(nextModel), null, 2));
    }
  }, [availableOptions, model, endpoint]);

  useEffect(() => {
    let cancelled = false;
    getModels({ page: 1, perPage: 100 })
      .then((result) => {
        if (cancelled) return;
        setModels(result.items);
      })
      .catch(() => {
        // The model list is optional; the playground still works with the default id.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    return () => {
      if (audioUrlRef.current) URL.revokeObjectURL(audioUrlRef.current);
    };
  }, []);

  function updateKey(value: string) {
    setApiKey(value);
    try {
      if (value) window.sessionStorage.setItem(KEY_STORAGE, value);
      else window.sessionStorage.removeItem(KEY_STORAGE);
    } catch {
      // Storage unavailable: keep the key in memory for this tab only.
    }
  }

  function clearKey() {
    updateKey("");
    // Also clear the DOM value so browser autofill cannot leave dots behind.
    if (keyInputRef.current) keyInputRef.current.value = "";
  }

  function clearImageState() {
    setImageDataUrl(null);
    setImageName("");
    setImageUrlInput("");
    setImageError(null);
  }

  function selectEndpoint(nextId: EndpointId) {
    setEndpointId(nextId);
    const next = ENDPOINTS.find((item) => item.id === nextId) ?? ENDPOINTS[0];
    const candidates = modelOptionsForEndpoint(nextId, models);
    const nextModel = candidates.some((option) => option.id === model)
      ? model
      : (candidates[0]?.id ?? "");
    setModel(nextModel);
    clearImageState();
    setBodyText(JSON.stringify(next.defaultBody(nextModel), null, 2));
    setStatus(null);
    setLatencyMs(null);
    setResponseText("");
    setError(null);
  }

  function selectModel(nextModel: string) {
    setModel(nextModel);
    const nextOption = availableOptions.find((option) => option.id === nextModel);
    const nextIsVision = endpointId === "chat" && Boolean(nextOption?.vision);
    if (!nextIsVision) {
      clearImageState();
      setBodyText(JSON.stringify(endpoint.defaultBody(nextModel), null, 2));
      return;
    }
    const text = currentChatText(bodyText);
    setBodyText(JSON.stringify(buildChatBody(nextModel, text, imageDataUrl), null, 2));
  }

  function applyImage(dataUrl: string, name: string) {
    const trimmed = dataUrl.trim();
    if (!isInlineImageDataUrl(trimmed)) {
      setImageError(
        "Use an inline base64 image data URL (data:image/...;base64,...). Remote image URLs are rejected by the API.",
      );
      return;
    }
    setImageError(null);
    setImageDataUrl(trimmed);
    setImageName(name || "pasted image");
    const text = currentChatText(bodyText);
    setBodyText(JSON.stringify(buildChatBody(model, text, trimmed), null, 2));
  }

  function removeImage() {
    clearImageState();
    const text = currentChatText(bodyText);
    setBodyText(JSON.stringify(buildChatBody(model, text, null), null, 2));
  }

  function handleImageFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setImageError("Choose an image file.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") applyImage(reader.result, file.name);
    };
    reader.onerror = () => setImageError("The image could not be read.");
    reader.readAsDataURL(file);
  }

  async function send() {
    setError(null);
    setStatus(null);
    setLatencyMs(null);
    setResponseText("");
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
      setAudioUrl(null);
    }
    if (!apiKey.trim()) {
      setError("Enter your Sarvam API key first. It stays in this browser tab only.");
      return;
    }
    let payload: unknown;
    try {
      payload = JSON.parse(bodyText);
    } catch {
      setError("The request body is not valid JSON.");
      return;
    }
    setSending(true);
    const started = performance.now();
    try {
      const response = await fetch(`${SARVAM_BASE}${endpoint.path}`, {
        method: "POST",
        headers: {
          "api-subscription-key": apiKey.trim(),
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });
      setLatencyMs(Math.round(performance.now() - started));
      setStatus(response.status);
      const text = await response.text();
      let parsed: unknown = null;
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = null;
      }
      setResponseText(parsed ? JSON.stringify(parsed, null, 2) : text);
      if (response.ok && parsed && typeof parsed === "object") {
        const url = decodeAudio((parsed as Record<string, unknown>).audios);
        if (url) {
          audioUrlRef.current = url;
          setAudioUrl(url);
        }
      }
    } catch {
      setError(
        "The request to api.sarvam.ai failed. Check your connection and key; the browser may also be blocked by CORS.",
      );
    } finally {
      setSending(false);
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="Playground"
        title="API Playground"
        description="Send a request to Sarvam AI with your own API key. The key is kept in this browser tab only and is sent directly to api.sarvam.ai — Sarvam Log never stores or logs it."
      />

      <div className="space-y-5">
        <section className="rounded-xl border border-line bg-surface p-5 shadow-soft">
          <label htmlFor="playground-key" className="block text-sm font-medium text-ink">
            Your Sarvam API key
          </label>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <input
              id="playground-key"
              ref={keyInputRef}
              type="password"
              autoComplete="new-password"
              spellCheck={false}
              value={apiKey}
              onChange={(event) => updateKey(event.target.value)}
              placeholder="api-subscription-key"
              className="input-field max-w-md flex-1"
            />
            <button type="button" onClick={clearKey} className="btn-secondary">
              Clear key
            </button>
          </div>
          <p className="mt-2 text-xs text-muted">
            Stored in sessionStorage for this tab only. Closing the tab clears it. No request with
            your key is sent to Sarvam Log.
          </p>
        </section>

        <section className="rounded-xl border border-line bg-surface p-5 shadow-soft">
          <div className="flex flex-wrap items-center gap-2.5">
            <label className="flex items-center gap-2 text-sm text-muted">
              <span>Endpoint</span>
              <select
                aria-label="Endpoint"
                value={endpointId}
                onChange={(event) => selectEndpoint(event.target.value as EndpointId)}
                className={SELECT_CLASS}
              >
                {ENDPOINTS.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-2 text-sm text-muted">
              <span>Model</span>
              <select
                aria-label="Model"
                value={model}
                onChange={(event) => selectModel(event.target.value)}
                className={SELECT_CLASS}
              >
                {availableOptions.length === 0 ? (
                  <option value={model}>{model || "No matching models"}</option>
                ) : (
                  availableOptions.map((option) => (
                    <option key={option.id} value={option.id}>
                      {modelOptionLabel(option)}
                    </option>
                  ))
                )}
              </select>
            </label>
            <span className="font-mono text-xs text-faint">POST {endpoint.path}</span>
          </div>

          {isVision ? (
            <div className="mt-4 rounded-xl border border-line bg-surface-2 p-3">
              <p className="text-sm font-medium text-ink">Image input (vision model)</p>
              <p className="mt-1 text-xs text-muted">
                Sarvam vision models accept inline base64 images only. Remote image URLs are
                rejected by the API. The image is sent directly to api.sarvam.ai with your key and
                is not stored.
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <label className="btn-secondary cursor-pointer">
                  <span>Choose image</span>
                  <input
                    type="file"
                    accept="image/*"
                    aria-label="Upload image for vision model"
                    onChange={handleImageFile}
                    className="sr-only"
                  />
                </label>
                {imageDataUrl ? (
                  <button type="button" onClick={removeImage} className="btn-secondary">
                    Remove image
                  </button>
                ) : null}
              </div>
              <label htmlFor="playground-image-url" className="mt-2 block text-xs text-muted">
                Or paste an inline image data URL
              </label>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <input
                  id="playground-image-url"
                  type="text"
                  spellCheck={false}
                  placeholder="data:image/png;base64,..."
                  value={imageUrlInput}
                  onChange={(event) => setImageUrlInput(event.target.value)}
                  className="input-field min-w-0 flex-1 font-mono text-xs"
                />
                <button
                  type="button"
                  onClick={() => applyImage(imageUrlInput, "pasted image")}
                  className="btn-secondary"
                >
                  Use image
                </button>
              </div>
              {imageError ? (
                <p role="alert" className="mt-2 text-xs text-bad">
                  {imageError}
                </p>
              ) : null}
              {imageDataUrl ? (
                <div className="mt-2">
                  <img
                    src={imageDataUrl}
                    alt="Selected image preview"
                    className="max-h-40 rounded-lg border border-line"
                  />
                  <p className="mt-1 text-xs text-faint">{imageName}</p>
                </div>
              ) : null}
            </div>
          ) : null}

          <label htmlFor="playground-body" className="mt-4 block text-sm font-medium text-ink">
            Request body (JSON)
          </label>
          <textarea
            id="playground-body"
            rows={8}
            spellCheck={false}
            value={bodyText}
            onChange={(event) => setBodyText(event.target.value)}
            className="input-field mt-1.5 w-full font-mono text-xs"
          />

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => void send()} disabled={sending} className="btn-primary">
              {sending ? "Sending…" : "Send request"}
            </button>
            <CopyButton text={bodyText} label="Copy request body" />
          </div>
        </section>

        {error ? (
          <p role="alert" className="rounded-xl border border-bad/30 bg-bad-soft px-4 py-3 text-sm text-bad">
            {error}
          </p>
        ) : null}

        {status !== null ? (
          <section className="rounded-xl border border-line bg-surface p-5 shadow-soft">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={status < 400 ? "ok" : "bad"}>HTTP {status}</Badge>
              {latencyMs !== null ? <Badge>{latencyMs} ms</Badge> : null}
            </div>
            {audioUrl ? (
              <audio controls src={audioUrl} className="mt-3 w-full max-w-md">
                Your browser does not support audio playback.
              </audio>
            ) : null}
            <pre className="mt-3 max-h-96 max-w-full overflow-auto rounded-lg border border-line bg-surface-2 p-3 font-mono text-xs leading-relaxed text-ink">
              <code>{responseText}</code>
            </pre>
          </section>
        ) : null}
      </div>
    </div>
  );
}
