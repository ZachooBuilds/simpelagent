"use client";

// OpenUI component styles — must be included for rendered components to display correctly
import "@openuidev/react-ui/components.css";
import "@openuidev/react-ui/styles/index.css";

export type { ChatConfig, VisualiseProps, GenerateUIOptions, GenerateUIResult, GenerateAndVisualiseOptions } from "./types";

// Re-export the headless client for convenience
export { SimpelAI } from "./index";

// ---------------------------------------------------------------------------
// Visualise — render OpenUI DSL content
// ---------------------------------------------------------------------------

import {
  useState,
  useRef,
  useEffect,
  useCallback,
  Component,
  type ReactNode,
} from "react";
import { defaultLibrary, ThemeProvider, Button as OpenUIButton } from "@openuidev/react-ui";
import { Renderer, type ActionEvent, defineComponent, createLibrary, useTriggerAction } from "@openuidev/lang-react";
import { z } from "zod";

// ---------------------------------------------------------------------------
// Custom component library (matches main project)
// ---------------------------------------------------------------------------

const LinkButtonSchema = z.object({
  label: z.string(),
  url: z.string(),
  variant: z.enum(["primary", "secondary", "tertiary"]).optional(),
  size: z.enum(["extra-small", "small", "medium", "large"]).optional(),
});

const variantMap: Record<string, string> = {
  primary: "primary",
  secondary: "secondary",
  ghost: "tertiary",
  tertiary: "tertiary",
};

const LinkButton = defineComponent({
  name: "LinkButton",
  props: LinkButtonSchema,
  description:
    "A button that opens a URL in a new tab. Use for external links, source references, and navigation.",
  component: ({ props }) => {
    const triggerAction = useTriggerAction();
    return (
      <OpenUIButton
        variant={(variantMap[props.variant ?? "primary"] ?? "primary") as any}
        size={props.size || "medium"}
        onClick={() => {
          triggerAction(props.label, `User clicked LinkButton: ${props.url}`, undefined, {
            type: "open_url",
            params: { url: props.url },
          });
        }}
      >
        {props.label}
      </OpenUIButton>
    );
  },
});

const allDefaultComponents = Object.values(defaultLibrary.components);

const customLibrary = createLibrary({
  root: "Stack",
  componentGroups: [
    ...(defaultLibrary.componentGroups ?? []),
    {
      name: "Links",
      components: ["LinkButton"],
      notes: [
        "Use LinkButton when you need to open an external URL in a new tab.",
        "Do NOT use Button for links — Button sends a chat message, it does not open URLs.",
      ],
    },
  ],
  components: [...allDefaultComponents, LinkButton],
});

/**
 * The openui-lang component schema prompt. Pass this as `systemPrompt` to
 * `generateUI()` so the model knows the correct DSL format.
 * Exported for advanced use — `useSimpelAI()` includes it automatically.
 */
export const libraryPrompt = customLibrary.prompt();

import type { VisualiseProps, ChatConfig, GenerateAndVisualiseOptions, CustomTool } from "./types";
import { SimpelAI } from "./index";
import type { GenerateOptions, GenerateResult, GenerateUIOptions, GenerateUIResult } from "./types";

/**
 * React hook that wraps the SimpelAI client and auto-includes the library
 * prompt so generated DSL always matches the `<Visualise />` component schema.
 *
 * @example
 * ```tsx
 * const ai = useSimpelAI();
 *
 * const { dsl } = await ai.generateAndVisualise({
 *   agent: "nova",
 *   prompt: "Show property trends",
 * });
 * ```
 */
export function useSimpelAI(url?: string) {
  const client = useRef(new SimpelAI(url ? { url } : {})).current;

  const generate = useCallback(
    (options: GenerateOptions): Promise<GenerateResult> => client.generate(options),
    [client],
  );

  const generateUI = useCallback(
    (options: GenerateUIOptions): Promise<GenerateUIResult> =>
      client.generateUI({
        ...options,
        systemPrompt: options.systemPrompt ?? libraryPrompt,
      }),
    [client],
  );

  const generateAndVisualise = useCallback(
    async (options: GenerateAndVisualiseOptions): Promise<GenerateUIResult> => {
      const { text } = await client.generate({
        agent: options.agent,
        prompt: options.prompt,
        ...(options.namespace ? { namespace: options.namespace } : {}),
        ...(options.tools ? { tools: options.tools } : {}),
      });
      return client.generateUI({
        content: text,
        systemPrompt: libraryPrompt,
        ...(options.renderInstructions ? { renderInstructions: options.renderInstructions } : {}),
      });
    },
    [client],
  );

  return { generate, generateUI, generateAndVisualise };
}

class RendererErrorBoundary extends Component<
  { children: ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) {
      return (
        <p style={{ color: "var(--smpCopy)", fontSize: 14 }}>
          Failed to render UI preview.
        </p>
      );
    }
    return this.props.children;
  }
}

/**
 * Render OpenUI DSL content as rich visual UI.
 *
 * @example
 * ```tsx
 * import { Visualise } from "@simpelai/sdk/react";
 *
 * <Visualise content={dslString} />
 * ```
 */
export function Visualise({
  content,
  isStreaming = false,
  theme = "light",
  onOpenUrl,
}: VisualiseProps) {
  const handleAction = (event: ActionEvent) => {
    if (event.type === "open_url" && event.params?.url) {
      if (onOpenUrl) {
        onOpenUrl(event.params.url);
      } else {
        window.open(event.params.url, "_blank", "noopener,noreferrer");
      }
    }
  };

  return (
    <ThemeProvider mode={theme}>
      <RendererErrorBoundary>
        <div
          onError={(e) => {
            const t = e.target as HTMLElement;
            if (t.tagName === "IMG") {
              e.stopPropagation();
              (t as HTMLImageElement).style.display = "none";
            }
          }}
        >
          <Renderer
            response={content}
            library={customLibrary}
            isStreaming={isStreaming}
            onAction={handleAction}
          />
        </div>
      </RendererErrorBoundary>
    </ThemeProvider>
  );
}

// ---------------------------------------------------------------------------
// Chat — full chat component with built-in Convex provider
// ---------------------------------------------------------------------------

import { ConvexProvider, ConvexReactClient } from "convex/react";

const DEFAULT_CONVEX_URL = "https://silent-axolotl-612.eu-west-1.convex.cloud";

// Cache Convex clients by URL so we don't create duplicates
const clientCache = new Map<string, ConvexReactClient>();
function getConvexClient(url: string): ConvexReactClient {
  let client = clientCache.get(url);
  if (!client) {
    client = new ConvexReactClient(url);
    clientCache.set(url, client);
  }
  return client;
}

/**
 * Drop-in chat component. Just import and use — no config needed.
 *
 * @example
 * ```tsx
 * import { Chat } from "@simpelai/sdk/react";
 *
 * // General AI chat
 * <Chat />
 *
 * // Support chat with knowledge base
 * <Chat mode="support" namespace="general" />
 * ```
 */
export function Chat({
  url = DEFAULT_CONVEX_URL,
  mode = "nova",
  namespace = "general",
  title,
  accentColor,
  tools,
}: ChatConfig) {
  const client = getConvexClient(url);

  return (
    <ConvexProvider client={client}>
      <ChatPanel
        mode={mode}
        namespace={namespace}
        title={title}
        accentColor={accentColor}
        tools={tools}
      />
    </ConvexProvider>
  );
}

// ---------------------------------------------------------------------------
// Internal chat implementation (must be inside ConvexProvider)
// ---------------------------------------------------------------------------

import { useAction, useQuery } from "convex/react";
import { useUIMessages } from "@convex-dev/agent/react";
import {
  defaultPromptOptions,
} from "@openuidev/react-ui/genui-lib";
import {
  Send,
  Square,
  RefreshCw,
  Sparkles,
  HelpCircle,
  Check,
  Loader2,
  Search,
  LayoutDashboard,
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";

import { anyApi } from "convex/server";

// Use anyApi so consumers don't need codegen or manual injection.
// anyApi dynamically resolves function paths at runtime via the Convex client.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const _api: any = anyApi;

const systemPrompt = customLibrary.prompt(defaultPromptOptions);

type ProcessingStatus = {
  status: "idle" | "gathering" | "rendering";
  activeTools?: string[];
  completedTools?: string[];
  statusMessage?: string;
} | null;

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  isStreaming: boolean;
}

async function resolveCustomTools(tools?: CustomTool[]): Promise<Array<{ name: string; description: string; data: string }> | undefined> {
  if (!tools || tools.length === 0) return undefined;
  const resolved = await Promise.all(
    tools.map(async (tool) => ({
      name: tool.name,
      description: tool.description,
      data: await tool.handler(),
    })),
  );
  return resolved;
}

function useChatHook(mode: "nova" | "support", namespace: string, tools?: CustomTool[]) {
  const [threadId, setThreadId] = useState<string | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState("");

  const api = _api;

  const createNovaThread = useAction(api.ai.agent.createThread);
  const sendNovaMessage = useAction(api.ai.agent.sendMessage);
  const createSupportThread = useAction(api.ai.agent.createSupportThread);
  const sendSupportMessage = useAction(api.ai.agent.sendSupportMessage);

  const { results: allMessages } = useUIMessages(
    api.ai.agentQueries.listThreadMessages,
    threadId ? { threadId } : "skip",
    { initialNumItems: 50, stream: true },
  );

  const processingStatus: ProcessingStatus = useQuery(
    api.ai.agentQueries.getProcessingStatus,
    threadId ? { mainThreadId: threadId } : "skip",
  ) ?? null;

  const messages: ChatMessage[] = [];
  let i = 0;
  while (i < allMessages.length) {
    const msg = allMessages[i] as any;
    if (msg.role === "user") {
      const text = (msg.parts as Array<{ type: string; text?: string }>)
        .filter((p) => p.type === "text")
        .map((p) => p.text ?? "")
        .join("");
      messages.push({ id: msg.id, role: "user", text, isStreaming: false });

      const nextIdx = i + 1;
      if (nextIdx < allMessages.length && allMessages[nextIdx].role === "assistant") {
        const assistant = allMessages[nextIdx] as any;
        const assistantText = (assistant.parts as Array<{ type: string; text?: string }>)
          .filter((p) => p.type === "text")
          .map((p) => p.text ?? "")
          .join("");
        const isLast = assistant.id === (allMessages[allMessages.length - 1] as any)?.id;
        const isStreamingMsg =
          isLast && (assistant.status === "streaming" || assistant.status === "pending");
        messages.push({
          id: assistant.id,
          role: "assistant",
          text: assistantText,
          isStreaming: isStreamingMsg,
        });
        i = nextIdx + 1;
      } else {
        if (isSending) {
          messages.push({
            id: `pending-${msg.id}`,
            role: "assistant",
            text: "",
            isStreaming: true,
          });
        }
        i++;
      }
    } else {
      i++;
    }
  }

  const lastMsg = allMessages[allMessages.length - 1] as any;
  const isActive =
    isSending || lastMsg?.status === "streaming" || lastMsg?.status === "pending";

  const send = useCallback(
    async (prompt: string) => {
      if (!prompt.trim() || isActive) return;
      setError("");
      setIsSending(true);
      try {
        let currentThreadId = threadId;
        if (!currentThreadId) {
          if (mode === "support") {
            const result = await createSupportThread({ namespace });
            currentThreadId = result.threadId;
          } else {
            const result = await createNovaThread({});
            currentThreadId = result.threadId;
          }
          setThreadId(currentThreadId);
        }

        // Resolve custom tool handlers client-side before sending
        const toolResults = await resolveCustomTools(tools);

        if (mode === "support") {
          await sendSupportMessage({
            threadId: currentThreadId,
            prompt,
            namespace,
            systemPrompt,
            ...(toolResults ? { toolResults } : {}),
          });
        } else {
          await sendNovaMessage({
            threadId: currentThreadId,
            prompt,
            systemPrompt,
            ...(toolResults ? { toolResults } : {}),
          });
        }
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : "Unknown error");
      } finally {
        setIsSending(false);
      }
    },
    [
      isActive, threadId, mode, namespace, tools,
      createNovaThread, sendNovaMessage,
      createSupportThread, sendSupportMessage,
    ],
  );

  const stop = useCallback(() => setIsSending(false), []);
  const reset = useCallback(() => {
    setThreadId(null);
    setIsSending(false);
    setError("");
  }, []);

  return { messages, isStreaming: isActive, processingStatus, send, stop, error, reset };
}

// ---------------------------------------------------------------------------
// Processing card (inline — no separate file needed)
// ---------------------------------------------------------------------------

const TOOL_LABELS: Record<string, string> = { webSearch: "Web", ragSearch: "Knowledge base" };

function ProcessingCard({ processingStatus, isSending }: { processingStatus: ProcessingStatus; isSending: boolean }) {
  const isGathering = processingStatus?.status === "gathering";
  const isRendering = processingStatus?.status === "rendering";
  if (!isSending && !isGathering && !isRendering) return null;

  const activeTools = processingStatus?.activeTools ?? [];
  const completedTools = processingStatus?.completedTools ?? [];
  const statusMessage =
    processingStatus?.statusMessage ??
    (isGathering ? "Gathering data\u2026" : isRendering ? "Building your view\u2026" : "Processing\u2026");

  return (
    <AnimatePresence mode="wait">
      <motion.div
        key="processing"
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -4 }}
        style={{ maxWidth: 448, width: "100%" }}
      >
        <div
          style={{
            background: "var(--background)",
            border: "1px solid var(--smp-grey-400)",
            borderRadius: 12,
            boxShadow: "0 1px 2px rgba(0,0,0,0.05)",
            overflow: "hidden",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "16px 16px 12px" }}>
            <div
              style={{
                width: 20, height: 20, borderRadius: "50%",
                background: "var(--smpBlue)", color: "var(--background)",
                display: "flex", alignItems: "center", justifyContent: "center",
              }}
            >
              <Sparkles style={{ width: 12, height: 12 }} />
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 14, fontWeight: 500, color: "var(--smp-grey-800)" }}>
                {isRendering ? <LayoutDashboard style={{ width: 14, height: 14 }} /> : <Search style={{ width: 14, height: 14 }} />}
                <span>{isRendering ? "Generating UI" : "Researching"}</span>
              </div>
              <p style={{ marginTop: 2, fontSize: 12, color: "var(--smpCopy)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {statusMessage}
              </p>
            </div>
            <Loader2 style={{ width: 16, height: 16, color: "var(--smpGreyBlue)", animation: "spin 1s linear infinite" }} />
          </div>
          <div style={{ padding: "0 16px", height: 4, background: "var(--smp-grey-400)", borderRadius: 2, overflow: "hidden", position: "relative" }}>
            <motion.div
              style={{
                position: "absolute", top: 0, bottom: 0, left: 0, width: "33%",
                background: "linear-gradient(to right, transparent, var(--smp-blue-500), transparent)",
              }}
              animate={{ x: ["-100%", "400%"] }}
              transition={{ duration: 1.8, repeat: Infinity, ease: "easeInOut" }}
            />
          </div>
          {(completedTools.length > 0 || activeTools.length > 0) && (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6, padding: "12px 16px 16px" }}>
              {completedTools.map((tool) => (
                <span
                  key={`done-${tool}`}
                  style={{
                    display: "inline-flex", alignItems: "center", gap: 4,
                    padding: "2px 8px", borderRadius: 9999,
                    background: "var(--smp-green-300)", color: "var(--smp-green-800)",
                    fontSize: 11, fontWeight: 500,
                  }}
                >
                  <Check style={{ width: 10, height: 10 }} />
                  {TOOL_LABELS[tool] ?? tool}
                </span>
              ))}
              {activeTools.map((tool) => (
                <span
                  key={`active-${tool}`}
                  style={{
                    display: "inline-flex", alignItems: "center", gap: 4,
                    padding: "2px 8px", borderRadius: 9999,
                    background: "var(--smp-yellow-300)", color: "var(--smp-yellow-800)",
                    fontSize: 11, fontWeight: 500,
                  }}
                >
                  <Loader2 style={{ width: 10, height: 10, animation: "spin 1s linear infinite" }} />
                  {TOOL_LABELS[tool] ?? tool}
                </span>
              ))}
            </div>
          )}
        </div>
      </motion.div>
    </AnimatePresence>
  );
}

// ---------------------------------------------------------------------------
// ChatPanel — the actual chat UI (use inside your own ConvexProvider)
// ---------------------------------------------------------------------------

export interface ChatPanelProps {
  mode?: "nova" | "support";
  namespace?: string;
  title?: string;
  accentColor?: string;
  tools?: CustomTool[];
}

export function ChatPanel({
  mode = "nova",
  namespace = "general",
  title: customTitle,
  accentColor: customAccent,
  tools,
}: ChatPanelProps) {
  const { messages, isStreaming, processingStatus, send, stop, error, reset } =
    useChatHook(mode, namespace, tools);
  const [input, setInput] = useState("");
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const isSupport = mode === "support";
  const accentColor = customAccent ?? "var(--smpBlue)";
  const accentBg = "var(--smp-blue-300)";
  const HeaderIcon = isSupport ? HelpCircle : Sparkles;
  const headerTitle = customTitle ?? (isSupport ? "Support" : "Nova");
  const emptyTitle = isSupport ? "How can we help?" : "How can I help?";
  const emptyDesc = isSupport
    ? "Ask a question and I\u2019ll search our knowledge base to find the best answer."
    : "Ask me anything \u2014 I can search the web and generate rich visualizations.";
  const placeholder = isSupport
    ? "Describe your issue\u2026 (Cmd+Enter to send)"
    : "Ask anything\u2026 (Cmd+Enter to send)";

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, processingStatus]);

  useEffect(() => {
    setTimeout(() => inputRef.current?.focus(), 100);
  }, []);

  const handleSend = async () => {
    const text = input.trim();
    if (!text || isStreaming) return;
    setInput("");
    if (inputRef.current) inputRef.current.style.height = "auto";
    await send(text);
    inputRef.current?.focus();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
      e.preventDefault();
      void handleSend();
    }
  };

  const handleReset = () => {
    reset();
    setInput("");
    setTimeout(() => inputRef.current?.focus(), 100);
  };

  const handleAction = (event: ActionEvent) => {
    if (event.type === "open_url" && event.params?.url) {
      window.open(event.params.url, "_blank", "noopener,noreferrer");
    } else if (event.type === "continue_conversation" && event.humanFriendlyMessage) {
      void send(event.humanFriendlyMessage);
    }
  };

  const hasStreamingText = messages.some((m) => m.role === "assistant" && m.isStreaming && m.text);
  const showProcessingCard = isStreaming && !hasStreamingText;

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", background: "var(--smp-grey-200)" }}>
      {/* Header */}
      <header style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "12px 24px", background: "var(--background)", borderBottom: "1px solid var(--smp-grey-400)" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <div style={{ width: 32, height: 32, borderRadius: 8, background: accentColor, color: "var(--background)", display: "flex", alignItems: "center", justifyContent: "center" }}>
            <HeaderIcon style={{ width: 16, height: 16 }} />
          </div>
          <span style={{ fontSize: 18, fontWeight: 600, color: "var(--smp-grey-800)" }}>{headerTitle}</span>
          {isSupport && (
            <span style={{ background: accentBg, color: accentColor, borderRadius: 9999, padding: "2px 8px", fontSize: 12 }}>
              {namespace}
            </span>
          )}
        </div>
        {messages.length > 0 && (
          <button
            onClick={handleReset}
            style={{ display: "flex", alignItems: "center", gap: 6, padding: "6px 12px", borderRadius: 8, border: "none", background: "transparent", color: "var(--smpCopy)", cursor: "pointer", fontSize: 14 }}
          >
            <RefreshCw style={{ width: 14, height: 14 }} /> New chat
          </button>
        )}
      </header>

      {/* Messages */}
      <div style={{ flex: 1, overflowY: "auto", padding: "24px 16px" }}>
        <div style={{ maxWidth: 768, margin: "0 auto", display: "flex", flexDirection: "column", gap: 16 }}>
          {messages.length === 0 && !isStreaming && (
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 12, padding: "96px 0", textAlign: "center" }}>
              <div style={{ width: 48, height: 48, borderRadius: "50%", background: accentBg, display: "flex", alignItems: "center", justifyContent: "center" }}>
                <HeaderIcon style={{ width: 24, height: 24, color: accentColor }} />
              </div>
              <h2 style={{ fontSize: 18, fontWeight: 500, color: "var(--smp-grey-800)", margin: 0 }}>{emptyTitle}</h2>
              <p style={{ fontSize: 14, color: "var(--smpCopy)", margin: 0 }}>{emptyDesc}</p>
            </div>
          )}

          {messages.map((msg) => {
            if (msg.role === "user") {
              return (
                <div key={msg.id} style={{ display: "flex", justifyContent: "flex-end" }}>
                  <div style={{ maxWidth: "80%", borderRadius: "16px 16px 6px 16px", padding: "10px 16px", background: accentColor, color: "var(--background)", fontSize: 14 }}>
                    {msg.text}
                  </div>
                </div>
              );
            }
            return (
              <div key={msg.id} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {msg.isStreaming && !msg.text && (
                  <ProcessingCard processingStatus={processingStatus} isSending={isStreaming} />
                )}
                {msg.text && (
                  <div style={{ width: "100%", overflow: "hidden", borderRadius: 12, padding: 16, background: "var(--background)", border: "1px solid var(--smp-grey-400)", boxShadow: "0 1px 2px rgba(0,0,0,0.05)" }}>
                    <ThemeProvider mode="light">
                      <RendererErrorBoundary>
                        <div
                          onError={(e) => {
                            const t = e.target as HTMLElement;
                            if (t.tagName === "IMG") {
                              e.stopPropagation();
                              (t as HTMLImageElement).style.display = "none";
                            }
                          }}
                        >
                          <Renderer
                            response={msg.text}
                            library={customLibrary}
                            isStreaming={msg.isStreaming}
                            onAction={handleAction}
                          />
                        </div>
                      </RendererErrorBoundary>
                    </ThemeProvider>
                  </div>
                )}
              </div>
            );
          })}

          {showProcessingCard && !messages.some((m) => m.role === "assistant" && m.isStreaming) && (
            <ProcessingCard processingStatus={processingStatus} isSending={isStreaming} />
          )}

          <div ref={messagesEndRef} />
        </div>
      </div>

      {/* Error */}
      {error && (
        <div style={{ maxWidth: 768, margin: "0 auto", padding: "0 16px" }}>
          <p style={{ background: "var(--smp-red-200)", color: "var(--destructive)", borderRadius: 8, padding: "8px 12px", fontSize: 12 }}>{error}</p>
        </div>
      )}

      {/* Input */}
      <div style={{ padding: 16, background: "var(--background)", borderTop: "1px solid var(--smp-grey-400)" }}>
        <div style={{ maxWidth: 768, margin: "0 auto", display: "flex", alignItems: "flex-end", gap: 12 }}>
          <textarea
            ref={inputRef}
            value={input}
            onChange={(e) => {
              setInput(e.target.value);
              e.target.style.height = "auto";
              e.target.style.height = `${e.target.scrollHeight}px`;
            }}
            onKeyDown={handleKeyDown}
            placeholder={placeholder}
            rows={1}
            disabled={isStreaming}
            style={{
              flex: 1, minHeight: 44, maxHeight: 128, resize: "none",
              borderRadius: 12, padding: "12px 16px", fontSize: 14,
              border: "1px solid var(--smp-grey-500)", background: "var(--smp-grey-200)", color: "var(--smp-grey-800)",
              outline: "none", fontFamily: "inherit",
            }}
          />
          {isStreaming ? (
            <button
              onClick={stop}
              style={{
                width: 44, height: 44, flexShrink: 0, borderRadius: 12,
                border: "1px solid var(--smp-grey-500)", background: "var(--background)", color: "var(--smp-grey-600)",
                cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center",
              }}
            >
              <Square style={{ width: 16, height: 16 }} />
            </button>
          ) : (
            <button
              onClick={() => void handleSend()}
              disabled={!input.trim()}
              style={{
                width: 44, height: 44, flexShrink: 0, borderRadius: 12,
                border: "none", background: input.trim() ? accentColor : "var(--smp-grey-500)",
                color: "var(--background)", cursor: input.trim() ? "pointer" : "default",
                display: "flex", alignItems: "center", justifyContent: "center",
                opacity: input.trim() ? 1 : 0.4,
              }}
            >
              <Send style={{ width: 16, height: 16 }} />
            </button>
          )}
        </div>
      </div>

      {/* Keyframe for spinner */}
      <style>{`@keyframes spin { to { transform: rotate(360deg) } }`}</style>
    </div>
  );
}
