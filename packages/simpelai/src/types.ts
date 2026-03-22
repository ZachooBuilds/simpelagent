export type Agent = "nova" | "scout" | "rag";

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
export interface CustomTool {
  /** Name the agent will see (e.g. "getLoopInformation") */
  name: string;
  /** Description of what data this tool provides — helps the agent decide when to use it */
  description: string;
  /** Function that returns the tool's data as a string (sync or async) */
  handler: () => string | Promise<string>;
}

export interface SimpelAIConfig {
  /** Your Convex deployment URL (defaults to SimpelAI cloud) */
  url?: string;
}

export interface GenerateOptions {
  /** Which agent to use for generation */
  agent: Agent;
  /** The prompt / question to send */
  prompt: string;
  /** RAG namespace (only used when agent is "rag") */
  namespace?: string;
  /** Custom tools the agent can use — handlers are executed locally and results passed as context */
  tools?: CustomTool[];
}

export interface GenerateResult {
  text: string;
}

export interface GenerateUIOptions {
  /** The text, data, or context to visualise as a rich UI */
  content: string;
  /** Optional custom rendering instructions to guide the output */
  renderInstructions?: string;
  /** The openui-lang component schema prompt — passed automatically by Visualise, or supply your own */
  systemPrompt?: string;
}

export interface GenerateUIResult {
  /** The openui-lang DSL string — pass to <Visualise content={dsl} /> to render */
  dsl: string;
}

export interface GenerateAndVisualiseOptions {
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

export interface ChatConfig {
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

export interface VisualiseProps {
  /** The OpenUI DSL content to render */
  content: string;
  /** Whether the content is still streaming */
  isStreaming?: boolean;
  /** Theme mode */
  theme?: "light" | "dark";
  /** Callback when a URL action is triggered */
  onOpenUrl?: (url: string) => void;
}
