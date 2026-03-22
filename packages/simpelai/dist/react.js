"use client";

// src/react.tsx
import "@openuidev/react-ui/components.css";
import "@openuidev/react-ui/styles/index.css";

// src/index.ts
async function resolveTools(tools) {
  if (!tools || tools.length === 0) return [];
  return Promise.all(
    tools.map(async (tool) => ({
      name: tool.name,
      description: tool.description,
      data: await tool.handler()
    }))
  );
}
var DEFAULT_SITE_URL = "https://silent-axolotl-612.eu-west-1.convex.site";
var SimpelAI = class {
  constructor(config = {}) {
    this.baseUrl = (config.url ?? DEFAULT_SITE_URL).replace(/\/$/, "");
  }
  /**
   * Generate text using a SimpelAI agent.
   *
   * @param options.agent - "nova" (web search), "scout" (fast), or "rag" (knowledge base)
   * @param options.prompt - The user's question or instruction
   * @param options.namespace - RAG namespace (only for agent: "rag")
   */
  async generate(options) {
    const toolResults = await resolveTools(options.tools);
    const res = await fetch(`${this.baseUrl}/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        agent: options.agent,
        prompt: options.prompt,
        ...options.namespace ? { namespace: options.namespace } : {},
        ...toolResults.length > 0 ? { toolResults } : {}
      })
    });
    if (!res.ok) {
      const body = await res.json().catch(() => ({ error: "Request failed" }));
      throw new Error(body.error ?? `HTTP ${res.status}`);
    }
    const data = await res.json();
    return { text: data.text };
  }
  /**
   * Generate openui-lang DSL from text, data, or context.
   * Pass the returned `dsl` to `<Visualise content={dsl} />` to render it.
   *
   * @param options.content - The text/data to visualise
   * @param options.renderInstructions - Optional custom rendering instructions
   */
  async generateUI(options) {
    const res = await fetch(`${this.baseUrl}/generate-ui`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        content: options.content,
        ...options.renderInstructions ? { renderInstructions: options.renderInstructions } : {},
        ...options.systemPrompt ? { systemPrompt: options.systemPrompt } : {}
      })
    });
    if (!res.ok) {
      const body = await res.json().catch(() => ({ error: "Request failed" }));
      throw new Error(body.error ?? `HTTP ${res.status}`);
    }
    const data = await res.json();
    return { dsl: data.dsl };
  }
  /**
   * Full pipeline: agent gathers context → generates DSL ready for `<Visualise />`.
   * Same two-stage flow as the chat component but in a single call.
   *
   * @example
   * ```ts
   * const { dsl } = await ai.generateAndVisualise({
   *   agent: "nova",
   *   prompt: "Show me property trends in Cape Town",
   * });
   * // render with <Visualise content={dsl} />
   * ```
   */
  async generateAndVisualise(options) {
    const { text } = await this.generate({
      agent: options.agent,
      prompt: options.prompt,
      ...options.namespace ? { namespace: options.namespace } : {},
      ...options.tools ? { tools: options.tools } : {}
    });
    return this.generateUI({
      content: text,
      ...options.renderInstructions ? { renderInstructions: options.renderInstructions } : {}
    });
  }
};

// src/react.tsx
import {
  useState,
  useRef,
  useEffect,
  useCallback,
  Component
} from "react";
import { defaultLibrary, ThemeProvider, Button as OpenUIButton } from "@openuidev/react-ui";
import { Renderer, defineComponent, createLibrary, useTriggerAction } from "@openuidev/lang-react";
import { z } from "zod";
import { ConvexProvider, ConvexReactClient } from "convex/react";
import { useAction, useQuery } from "convex/react";
import { useUIMessages } from "@convex-dev/agent/react";
import {
  defaultPromptOptions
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
  LayoutDashboard
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { anyApi } from "convex/server";
import { jsx, jsxs } from "react/jsx-runtime";
var LinkButtonSchema = z.object({
  label: z.string(),
  url: z.string(),
  variant: z.enum(["primary", "secondary", "tertiary"]).optional(),
  size: z.enum(["extra-small", "small", "medium", "large"]).optional()
});
var variantMap = {
  primary: "primary",
  secondary: "secondary",
  ghost: "tertiary",
  tertiary: "tertiary"
};
var LinkButton = defineComponent({
  name: "LinkButton",
  props: LinkButtonSchema,
  description: "A button that opens a URL in a new tab. Use for external links, source references, and navigation.",
  component: ({ props }) => {
    const triggerAction = useTriggerAction();
    return /* @__PURE__ */ jsx(
      OpenUIButton,
      {
        variant: variantMap[props.variant ?? "primary"] ?? "primary",
        size: props.size || "medium",
        onClick: () => {
          triggerAction(props.label, `User clicked LinkButton: ${props.url}`, void 0, {
            type: "open_url",
            params: { url: props.url }
          });
        },
        children: props.label
      }
    );
  }
});
var allDefaultComponents = Object.values(defaultLibrary.components);
var customLibrary = createLibrary({
  root: "Stack",
  componentGroups: [
    ...defaultLibrary.componentGroups ?? [],
    {
      name: "Links",
      components: ["LinkButton"],
      notes: [
        "Use LinkButton when you need to open an external URL in a new tab.",
        "Do NOT use Button for links \u2014 Button sends a chat message, it does not open URLs."
      ]
    }
  ],
  components: [...allDefaultComponents, LinkButton]
});
var libraryPrompt = customLibrary.prompt();
function useSimpelAI(url) {
  const client = useRef(new SimpelAI(url ? { url } : {})).current;
  const generate = useCallback(
    (options) => client.generate(options),
    [client]
  );
  const generateUI = useCallback(
    (options) => client.generateUI({
      ...options,
      systemPrompt: options.systemPrompt ?? libraryPrompt
    }),
    [client]
  );
  const generateAndVisualise = useCallback(
    async (options) => {
      const { text } = await client.generate({
        agent: options.agent,
        prompt: options.prompt,
        ...options.namespace ? { namespace: options.namespace } : {},
        ...options.tools ? { tools: options.tools } : {}
      });
      return client.generateUI({
        content: text,
        systemPrompt: libraryPrompt,
        ...options.renderInstructions ? { renderInstructions: options.renderInstructions } : {}
      });
    },
    [client]
  );
  return { generate, generateUI, generateAndVisualise };
}
var RendererErrorBoundary = class extends Component {
  constructor() {
    super(...arguments);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) {
      return /* @__PURE__ */ jsx("p", { style: { color: "#6b7280", fontSize: 14 }, children: "Failed to render UI preview." });
    }
    return this.props.children;
  }
};
function Visualise({
  content,
  isStreaming = false,
  theme = "light",
  onOpenUrl
}) {
  const handleAction = (event) => {
    if (event.type === "open_url" && event.params?.url) {
      if (onOpenUrl) {
        onOpenUrl(event.params.url);
      } else {
        window.open(event.params.url, "_blank", "noopener,noreferrer");
      }
    }
  };
  return /* @__PURE__ */ jsx(ThemeProvider, { mode: theme, children: /* @__PURE__ */ jsx(RendererErrorBoundary, { children: /* @__PURE__ */ jsx(
    "div",
    {
      onError: (e) => {
        const t = e.target;
        if (t.tagName === "IMG") {
          e.stopPropagation();
          t.style.display = "none";
        }
      },
      children: /* @__PURE__ */ jsx(
        Renderer,
        {
          response: content,
          library: customLibrary,
          isStreaming,
          onAction: handleAction
        }
      )
    }
  ) }) });
}
var DEFAULT_CONVEX_URL = "https://silent-axolotl-612.eu-west-1.convex.cloud";
var clientCache = /* @__PURE__ */ new Map();
function getConvexClient(url) {
  let client = clientCache.get(url);
  if (!client) {
    client = new ConvexReactClient(url);
    clientCache.set(url, client);
  }
  return client;
}
function Chat({
  url = DEFAULT_CONVEX_URL,
  mode = "nova",
  namespace = "general",
  title,
  accentColor,
  tools
}) {
  const client = getConvexClient(url);
  return /* @__PURE__ */ jsx(ConvexProvider, { client, children: /* @__PURE__ */ jsx(
    ChatPanel,
    {
      mode,
      namespace,
      title,
      accentColor,
      tools
    }
  ) });
}
var _api = anyApi;
var systemPrompt = customLibrary.prompt(defaultPromptOptions);
async function resolveCustomTools(tools) {
  if (!tools || tools.length === 0) return void 0;
  const resolved = await Promise.all(
    tools.map(async (tool) => ({
      name: tool.name,
      description: tool.description,
      data: await tool.handler()
    }))
  );
  return resolved;
}
function useChatHook(mode, namespace, tools) {
  const [threadId, setThreadId] = useState(null);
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
    { initialNumItems: 50, stream: true }
  );
  const processingStatus = useQuery(
    api.ai.agentQueries.getProcessingStatus,
    threadId ? { mainThreadId: threadId } : "skip"
  ) ?? null;
  const messages = [];
  let i = 0;
  while (i < allMessages.length) {
    const msg = allMessages[i];
    if (msg.role === "user") {
      const text = msg.parts.filter((p) => p.type === "text").map((p) => p.text ?? "").join("");
      messages.push({ id: msg.id, role: "user", text, isStreaming: false });
      const nextIdx = i + 1;
      if (nextIdx < allMessages.length && allMessages[nextIdx].role === "assistant") {
        const assistant = allMessages[nextIdx];
        const assistantText = assistant.parts.filter((p) => p.type === "text").map((p) => p.text ?? "").join("");
        const isLast = assistant.id === allMessages[allMessages.length - 1]?.id;
        const isStreamingMsg = isLast && (assistant.status === "streaming" || assistant.status === "pending");
        messages.push({
          id: assistant.id,
          role: "assistant",
          text: assistantText,
          isStreaming: isStreamingMsg
        });
        i = nextIdx + 1;
      } else {
        if (isSending) {
          messages.push({
            id: `pending-${msg.id}`,
            role: "assistant",
            text: "",
            isStreaming: true
          });
        }
        i++;
      }
    } else {
      i++;
    }
  }
  const lastMsg = allMessages[allMessages.length - 1];
  const isActive = isSending || lastMsg?.status === "streaming" || lastMsg?.status === "pending";
  const send = useCallback(
    async (prompt) => {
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
        const toolResults = await resolveCustomTools(tools);
        if (mode === "support") {
          await sendSupportMessage({
            threadId: currentThreadId,
            prompt,
            namespace,
            systemPrompt,
            ...toolResults ? { toolResults } : {}
          });
        } else {
          await sendNovaMessage({
            threadId: currentThreadId,
            prompt,
            systemPrompt,
            ...toolResults ? { toolResults } : {}
          });
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Unknown error");
      } finally {
        setIsSending(false);
      }
    },
    [
      isActive,
      threadId,
      mode,
      namespace,
      tools,
      createNovaThread,
      sendNovaMessage,
      createSupportThread,
      sendSupportMessage
    ]
  );
  const stop = useCallback(() => setIsSending(false), []);
  const reset = useCallback(() => {
    setThreadId(null);
    setIsSending(false);
    setError("");
  }, []);
  return { messages, isStreaming: isActive, processingStatus, send, stop, error, reset };
}
var TOOL_LABELS = { webSearch: "Web", ragSearch: "Knowledge base" };
function ProcessingCard({ processingStatus, isSending }) {
  const isGathering = processingStatus?.status === "gathering";
  const isRendering = processingStatus?.status === "rendering";
  if (!isSending && !isGathering && !isRendering) return null;
  const activeTools = processingStatus?.activeTools ?? [];
  const completedTools = processingStatus?.completedTools ?? [];
  const statusMessage = processingStatus?.statusMessage ?? (isGathering ? "Gathering data\u2026" : isRendering ? "Building your view\u2026" : "Processing\u2026");
  return /* @__PURE__ */ jsx(AnimatePresence, { mode: "wait", children: /* @__PURE__ */ jsx(
    motion.div,
    {
      initial: { opacity: 0, y: 8 },
      animate: { opacity: 1, y: 0 },
      exit: { opacity: 0, y: -4 },
      style: { maxWidth: 448, width: "100%" },
      children: /* @__PURE__ */ jsxs(
        "div",
        {
          style: {
            background: "#fff",
            border: "1px solid #e5e7eb",
            borderRadius: 12,
            boxShadow: "0 1px 2px rgba(0,0,0,0.05)",
            overflow: "hidden"
          },
          children: [
            /* @__PURE__ */ jsxs("div", { style: { display: "flex", alignItems: "center", gap: 12, padding: "16px 16px 12px" }, children: [
              /* @__PURE__ */ jsx(
                "div",
                {
                  style: {
                    width: 20,
                    height: 20,
                    borderRadius: "50%",
                    background: "#2563eb",
                    color: "#fff",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center"
                  },
                  children: /* @__PURE__ */ jsx(Sparkles, { style: { width: 12, height: 12 } })
                }
              ),
              /* @__PURE__ */ jsxs("div", { style: { flex: 1, minWidth: 0 }, children: [
                /* @__PURE__ */ jsxs("div", { style: { display: "flex", alignItems: "center", gap: 6, fontSize: 14, fontWeight: 500, color: "#111827" }, children: [
                  isRendering ? /* @__PURE__ */ jsx(LayoutDashboard, { style: { width: 14, height: 14 } }) : /* @__PURE__ */ jsx(Search, { style: { width: 14, height: 14 } }),
                  /* @__PURE__ */ jsx("span", { children: isRendering ? "Generating UI" : "Researching" })
                ] }),
                /* @__PURE__ */ jsx("p", { style: { marginTop: 2, fontSize: 12, color: "#6b7280", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }, children: statusMessage })
              ] }),
              /* @__PURE__ */ jsx(Loader2, { style: { width: 16, height: 16, color: "#9ca3af", animation: "spin 1s linear infinite" } })
            ] }),
            /* @__PURE__ */ jsx("div", { style: { padding: "0 16px", height: 4, background: "#e5e7eb", borderRadius: 2, overflow: "hidden", position: "relative" }, children: /* @__PURE__ */ jsx(
              motion.div,
              {
                style: {
                  position: "absolute",
                  top: 0,
                  bottom: 0,
                  left: 0,
                  width: "33%",
                  background: "linear-gradient(to right, transparent, rgba(96,165,250,0.4), transparent)"
                },
                animate: { x: ["-100%", "400%"] },
                transition: { duration: 1.8, repeat: Infinity, ease: "easeInOut" }
              }
            ) }),
            (completedTools.length > 0 || activeTools.length > 0) && /* @__PURE__ */ jsxs("div", { style: { display: "flex", flexWrap: "wrap", gap: 6, padding: "12px 16px 16px" }, children: [
              completedTools.map((tool) => /* @__PURE__ */ jsxs(
                "span",
                {
                  style: {
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 4,
                    padding: "2px 8px",
                    borderRadius: 9999,
                    background: "#ecfdf5",
                    color: "#047857",
                    fontSize: 11,
                    fontWeight: 500
                  },
                  children: [
                    /* @__PURE__ */ jsx(Check, { style: { width: 10, height: 10 } }),
                    TOOL_LABELS[tool] ?? tool
                  ]
                },
                `done-${tool}`
              )),
              activeTools.map((tool) => /* @__PURE__ */ jsxs(
                "span",
                {
                  style: {
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 4,
                    padding: "2px 8px",
                    borderRadius: 9999,
                    background: "#fffbeb",
                    color: "#b45309",
                    fontSize: 11,
                    fontWeight: 500
                  },
                  children: [
                    /* @__PURE__ */ jsx(Loader2, { style: { width: 10, height: 10, animation: "spin 1s linear infinite" } }),
                    TOOL_LABELS[tool] ?? tool
                  ]
                },
                `active-${tool}`
              ))
            ] })
          ]
        }
      )
    },
    "processing"
  ) });
}
function ChatPanel({
  mode = "nova",
  namespace = "general",
  title: customTitle,
  accentColor: customAccent,
  tools
}) {
  const { messages, isStreaming, processingStatus, send, stop, error, reset } = useChatHook(mode, namespace, tools);
  const [input, setInput] = useState("");
  const inputRef = useRef(null);
  const messagesEndRef = useRef(null);
  const isSupport = mode === "support";
  const accentColor = customAccent ?? (isSupport ? "#7c3aed" : "#2563eb");
  const accentBg = isSupport ? "#f3e8ff" : "#dbeafe";
  const HeaderIcon = isSupport ? HelpCircle : Sparkles;
  const headerTitle = customTitle ?? (isSupport ? "Support" : "Nova");
  const emptyTitle = isSupport ? "How can we help?" : "How can I help?";
  const emptyDesc = isSupport ? "Ask a question and I\u2019ll search our knowledge base to find the best answer." : "Ask me anything \u2014 I can search the web and generate rich visualizations.";
  const placeholder = isSupport ? "Describe your issue\u2026 (Cmd+Enter to send)" : "Ask anything\u2026 (Cmd+Enter to send)";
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
  const handleKeyDown = (e) => {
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
  const handleAction = (event) => {
    if (event.type === "open_url" && event.params?.url) {
      window.open(event.params.url, "_blank", "noopener,noreferrer");
    } else if (event.type === "continue_conversation" && event.humanFriendlyMessage) {
      void send(event.humanFriendlyMessage);
    }
  };
  const hasStreamingText = messages.some((m) => m.role === "assistant" && m.isStreaming && m.text);
  const showProcessingCard = isStreaming && !hasStreamingText;
  return /* @__PURE__ */ jsxs("div", { style: { display: "flex", flexDirection: "column", height: "100%", background: "#fafafa" }, children: [
    /* @__PURE__ */ jsxs("header", { style: { display: "flex", alignItems: "center", justifyContent: "space-between", padding: "12px 24px", background: "#fff", borderBottom: "1px solid #e5e7eb" }, children: [
      /* @__PURE__ */ jsxs("div", { style: { display: "flex", alignItems: "center", gap: 8 }, children: [
        /* @__PURE__ */ jsx("div", { style: { width: 32, height: 32, borderRadius: 8, background: accentColor, color: "#fff", display: "flex", alignItems: "center", justifyContent: "center" }, children: /* @__PURE__ */ jsx(HeaderIcon, { style: { width: 16, height: 16 } }) }),
        /* @__PURE__ */ jsx("span", { style: { fontSize: 18, fontWeight: 600, color: "#111827" }, children: headerTitle }),
        isSupport && /* @__PURE__ */ jsx("span", { style: { background: accentBg, color: accentColor, borderRadius: 9999, padding: "2px 8px", fontSize: 12 }, children: namespace })
      ] }),
      messages.length > 0 && /* @__PURE__ */ jsxs(
        "button",
        {
          onClick: handleReset,
          style: { display: "flex", alignItems: "center", gap: 6, padding: "6px 12px", borderRadius: 8, border: "none", background: "transparent", color: "#6b7280", cursor: "pointer", fontSize: 14 },
          children: [
            /* @__PURE__ */ jsx(RefreshCw, { style: { width: 14, height: 14 } }),
            " New chat"
          ]
        }
      )
    ] }),
    /* @__PURE__ */ jsx("div", { style: { flex: 1, overflowY: "auto", padding: "24px 16px" }, children: /* @__PURE__ */ jsxs("div", { style: { maxWidth: 768, margin: "0 auto", display: "flex", flexDirection: "column", gap: 16 }, children: [
      messages.length === 0 && !isStreaming && /* @__PURE__ */ jsxs("div", { style: { display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 12, padding: "96px 0", textAlign: "center" }, children: [
        /* @__PURE__ */ jsx("div", { style: { width: 48, height: 48, borderRadius: "50%", background: accentBg, display: "flex", alignItems: "center", justifyContent: "center" }, children: /* @__PURE__ */ jsx(HeaderIcon, { style: { width: 24, height: 24, color: accentColor } }) }),
        /* @__PURE__ */ jsx("h2", { style: { fontSize: 18, fontWeight: 500, color: "#111827", margin: 0 }, children: emptyTitle }),
        /* @__PURE__ */ jsx("p", { style: { fontSize: 14, color: "#6b7280", margin: 0 }, children: emptyDesc })
      ] }),
      messages.map((msg) => {
        if (msg.role === "user") {
          return /* @__PURE__ */ jsx("div", { style: { display: "flex", justifyContent: "flex-end" }, children: /* @__PURE__ */ jsx("div", { style: { maxWidth: "80%", borderRadius: "16px 16px 6px 16px", padding: "10px 16px", background: accentColor, color: "#fff", fontSize: 14 }, children: msg.text }) }, msg.id);
        }
        return /* @__PURE__ */ jsxs("div", { style: { display: "flex", flexDirection: "column", gap: 8 }, children: [
          msg.isStreaming && !msg.text && /* @__PURE__ */ jsx(ProcessingCard, { processingStatus, isSending: isStreaming }),
          msg.text && /* @__PURE__ */ jsx("div", { style: { width: "100%", overflow: "hidden", borderRadius: 12, padding: 16, background: "#fff", border: "1px solid #e5e7eb", boxShadow: "0 1px 2px rgba(0,0,0,0.05)" }, children: /* @__PURE__ */ jsx(ThemeProvider, { mode: "light", children: /* @__PURE__ */ jsx(RendererErrorBoundary, { children: /* @__PURE__ */ jsx(
            "div",
            {
              onError: (e) => {
                const t = e.target;
                if (t.tagName === "IMG") {
                  e.stopPropagation();
                  t.style.display = "none";
                }
              },
              children: /* @__PURE__ */ jsx(
                Renderer,
                {
                  response: msg.text,
                  library: customLibrary,
                  isStreaming: msg.isStreaming,
                  onAction: handleAction
                }
              )
            }
          ) }) }) })
        ] }, msg.id);
      }),
      showProcessingCard && !messages.some((m) => m.role === "assistant" && m.isStreaming) && /* @__PURE__ */ jsx(ProcessingCard, { processingStatus, isSending: isStreaming }),
      /* @__PURE__ */ jsx("div", { ref: messagesEndRef })
    ] }) }),
    error && /* @__PURE__ */ jsx("div", { style: { maxWidth: 768, margin: "0 auto", padding: "0 16px" }, children: /* @__PURE__ */ jsx("p", { style: { background: "#fef2f2", color: "#dc2626", borderRadius: 8, padding: "8px 12px", fontSize: 12 }, children: error }) }),
    /* @__PURE__ */ jsx("div", { style: { padding: 16, background: "#fff", borderTop: "1px solid #e5e7eb" }, children: /* @__PURE__ */ jsxs("div", { style: { maxWidth: 768, margin: "0 auto", display: "flex", alignItems: "flex-end", gap: 12 }, children: [
      /* @__PURE__ */ jsx(
        "textarea",
        {
          ref: inputRef,
          value: input,
          onChange: (e) => {
            setInput(e.target.value);
            e.target.style.height = "auto";
            e.target.style.height = `${e.target.scrollHeight}px`;
          },
          onKeyDown: handleKeyDown,
          placeholder,
          rows: 1,
          disabled: isStreaming,
          style: {
            flex: 1,
            minHeight: 44,
            maxHeight: 128,
            resize: "none",
            borderRadius: 12,
            padding: "12px 16px",
            fontSize: 14,
            border: "1px solid #d1d5db",
            background: "#f9fafb",
            color: "#111827",
            outline: "none",
            fontFamily: "inherit"
          }
        }
      ),
      isStreaming ? /* @__PURE__ */ jsx(
        "button",
        {
          onClick: stop,
          style: {
            width: 44,
            height: 44,
            flexShrink: 0,
            borderRadius: 12,
            border: "1px solid #d1d5db",
            background: "#fff",
            color: "#4b5563",
            cursor: "pointer",
            display: "flex",
            alignItems: "center",
            justifyContent: "center"
          },
          children: /* @__PURE__ */ jsx(Square, { style: { width: 16, height: 16 } })
        }
      ) : /* @__PURE__ */ jsx(
        "button",
        {
          onClick: () => void handleSend(),
          disabled: !input.trim(),
          style: {
            width: 44,
            height: 44,
            flexShrink: 0,
            borderRadius: 12,
            border: "none",
            background: input.trim() ? accentColor : "#d1d5db",
            color: "#fff",
            cursor: input.trim() ? "pointer" : "default",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            opacity: input.trim() ? 1 : 0.4
          },
          children: /* @__PURE__ */ jsx(Send, { style: { width: 16, height: 16 } })
        }
      )
    ] }) }),
    /* @__PURE__ */ jsx("style", { children: `@keyframes spin { to { transform: rotate(360deg) } }` })
  ] });
}
export {
  Chat,
  ChatPanel,
  SimpelAI,
  Visualise,
  libraryPrompt,
  useSimpelAI
};
