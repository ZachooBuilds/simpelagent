import * as react_jsx_runtime from 'react/jsx-runtime';

type Agent = "nova" | "scout" | "rag";
/**
 * A custom tool the AI agent can use during generation.
 * The SDK executes the handler locally and passes the result as named
 * context to the agent, which decides whether to incorporate it.
 *
 * @example
 * ```ts
 * const tools: CustomTool[] = [
 *   {
 *     name: "getLoopInformation",
 *     description: "Returns the user's current loop/workflow data",
 *     handler: () => JSON.stringify(myLoopData),
 *   },
 *   {
 *     name: "getCurrentUser",
 *     description: "Returns info about the logged-in user",
 *     handler: async () => {
 *       const user = await fetchUser();
 *       return JSON.stringify(user);
 *     },
 *   },
 * ];
 * ```
 */
interface CustomTool {
    /** Name the agent will see (e.g. "getLoopInformation") */
    name: string;
    /** Description of what data this tool provides — helps the agent decide when to use it */
    description: string;
    /** Function that returns the tool's data as a string (sync or async) */
    handler: () => string | Promise<string>;
}
interface SimpelAIConfig {
    /** Your Convex deployment URL (defaults to SimpelAI cloud) */
    url?: string;
}
interface GenerateOptions {
    /** Which agent to use for generation */
    agent: Agent;
    /** The prompt / question to send */
    prompt: string;
    /** RAG namespace (only used when agent is "rag") */
    namespace?: string;
    /** Custom tools the agent can use — handlers are executed locally and results passed as context */
    tools?: CustomTool[];
}
interface GenerateResult {
    text: string;
}
interface GenerateUIOptions {
    /** The text, data, or context to visualise as a rich UI */
    content: string;
    /** Optional custom rendering instructions to guide the output */
    renderInstructions?: string;
    /** The openui-lang component schema prompt — passed automatically by Visualise, or supply your own */
    systemPrompt?: string;
}
interface GenerateUIResult {
    /** The openui-lang DSL string — pass to <Visualise content={dsl} /> to render */
    dsl: string;
}
interface GenerateAndVisualiseOptions {
    /** Which agent to use for gathering context */
    agent: Agent;
    /** The prompt / question to send */
    prompt: string;
    /** RAG namespace (only used when agent is "rag") */
    namespace?: string;
    /** Optional custom rendering instructions to guide DSL output */
    renderInstructions?: string;
    /** Custom tools the agent can use — handlers are executed locally and results passed as context */
    tools?: CustomTool[];
}
interface ChatConfig {
    /** Convex deployment URL (defaults to SimpelAI cloud) */
    url?: string;
    /** Chat mode — "nova" for general AI, "support" for knowledge-base chat */
    mode?: "nova" | "support";
    /** RAG namespace (required when mode is "support") */
    namespace?: string;
    /** Custom title shown in the chat header */
    title?: string;
    /** Accent color hex (default: blue for nova, purple for support) */
    accentColor?: string;
    /** Custom tools the agent can use — handlers are executed locally and results passed as context */
    tools?: CustomTool[];
}
interface VisualiseProps {
    /** The OpenUI DSL content to render */
    content: string;
    /** Whether the content is still streaming */
    isStreaming?: boolean;
    /** Theme mode */
    theme?: "light" | "dark";
    /** Callback when a URL action is triggered */
    onOpenUrl?: (url: string) => void;
}

declare class SimpelAI {
    private baseUrl;
    constructor(config?: SimpelAIConfig);
    /**
     * Generate text using a SimpelAI agent.
     *
     * @param options.agent - "nova" (web search), "scout" (fast), or "rag" (knowledge base)
     * @param options.prompt - The user's question or instruction
     * @param options.namespace - RAG namespace (only for agent: "rag")
     */
    generate(options: GenerateOptions): Promise<GenerateResult>;
    /**
     * Generate openui-lang DSL from text, data, or context.
     * Pass the returned `dsl` to `<Visualise content={dsl} />` to render it.
     *
     * @param options.content - The text/data to visualise
     * @param options.renderInstructions - Optional custom rendering instructions
     */
    generateUI(options: GenerateUIOptions): Promise<GenerateUIResult>;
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
    generateAndVisualise(options: GenerateAndVisualiseOptions): Promise<GenerateUIResult>;
}

/**
 * The openui-lang component schema prompt. Pass this as `systemPrompt` to
 * `generateUI()` so the model knows the correct DSL format.
 * Exported for advanced use — `useSimpelAI()` includes it automatically.
 */
declare const libraryPrompt: string;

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
declare function useSimpelAI(url?: string): {
    generate: (options: GenerateOptions) => Promise<GenerateResult>;
    generateUI: (options: GenerateUIOptions) => Promise<GenerateUIResult>;
    generateAndVisualise: (options: GenerateAndVisualiseOptions) => Promise<GenerateUIResult>;
};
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
declare function Visualise({ content, isStreaming, theme, onOpenUrl, }: VisualiseProps): react_jsx_runtime.JSX.Element;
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
declare function Chat({ url, mode, namespace, title, accentColor, tools, }: ChatConfig): react_jsx_runtime.JSX.Element;
interface ChatPanelProps {
    mode?: "nova" | "support";
    namespace?: string;
    title?: string;
    accentColor?: string;
    tools?: CustomTool[];
}
declare function ChatPanel({ mode, namespace, title: customTitle, accentColor: customAccent, tools, }: ChatPanelProps): react_jsx_runtime.JSX.Element;

export { Chat, type ChatConfig, ChatPanel, type ChatPanelProps, type GenerateAndVisualiseOptions, type GenerateUIOptions, type GenerateUIResult, SimpelAI, Visualise, type VisualiseProps, libraryPrompt, useSimpelAI };
