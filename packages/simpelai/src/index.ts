export type {
  Agent,
  SimpelAIConfig,
  GenerateOptions,
  GenerateResult,
  GenerateUIOptions,
  GenerateUIResult,
  GenerateAndVisualiseOptions,
  ChatConfig,
  VisualiseProps,
  CustomTool,
} from "./types";

import type {
  SimpelAIConfig,
  GenerateOptions,
  GenerateResult,
  GenerateUIOptions,
  GenerateUIResult,
  GenerateAndVisualiseOptions,
  CustomTool,
} from "./types";

/** Resolved tool data sent to the backend (name + description + result) */
interface ResolvedTool {
  name: string;
  description: string;
  data: string;
}

/**
 * Execute all custom tool handlers and collect their results.
 * Runs all handlers in parallel for performance.
 */
async function resolveTools(tools?: CustomTool[]): Promise<ResolvedTool[]> {
  if (!tools || tools.length === 0) return [];
  return Promise.all(
    tools.map(async (tool) => ({
      name: tool.name,
      description: tool.description,
      data: await tool.handler(),
    })),
  );
}

/**
 * SimpelAI client for headless text generation.
 *
 * @example
 * ```ts
 * import { SimpelAI } from "@simpelai/sdk";
 *
 * const ai = new SimpelAI({ url: "https://your-deployment.convex.cloud" });
 *
 * const result = await ai.generate({
 *   agent: "nova",
 *   prompt: "What are the latest property trends in Cape Town?",
 * });
 *
 * console.log(result.text);
 * ```
 */
const DEFAULT_SITE_URL = "https://silent-axolotl-612.eu-west-1.convex.site";

export class SimpelAI {
  private baseUrl: string;

  constructor(config: SimpelAIConfig = {}) {
    // Normalize: ensure no trailing slash, use the site URL for HTTP actions
    this.baseUrl = (config.url ?? DEFAULT_SITE_URL).replace(/\/$/, "");
  }

  /**
   * Generate text using a SimpelAI agent.
   *
   * @param options.agent - "nova" (web search), "scout" (fast), or "rag" (knowledge base)
   * @param options.prompt - The user's question or instruction
   * @param options.namespace - RAG namespace (only for agent: "rag")
   */
  async generate(options: GenerateOptions): Promise<GenerateResult> {
    const toolResults = await resolveTools(options.tools);

    const res = await fetch(`${this.baseUrl}/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        agent: options.agent,
        prompt: options.prompt,
        ...(options.namespace ? { namespace: options.namespace } : {}),
        ...(toolResults.length > 0 ? { toolResults } : {}),
      }),
    });

    if (!res.ok) {
      const body = await res.json().catch(() => ({ error: "Request failed" }));
      throw new Error((body as { error?: string }).error ?? `HTTP ${res.status}`);
    }

    const data = (await res.json()) as { text: string };
    return { text: data.text };
  }

  /**
   * Generate openui-lang DSL from text, data, or context.
   * Pass the returned `dsl` to `<Visualise content={dsl} />` to render it.
   *
   * @param options.content - The text/data to visualise
   * @param options.renderInstructions - Optional custom rendering instructions
   */
  async generateUI(options: GenerateUIOptions): Promise<GenerateUIResult> {
    const res = await fetch(`${this.baseUrl}/generate-ui`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        content: options.content,
        ...(options.renderInstructions
          ? { renderInstructions: options.renderInstructions }
          : {}),
        ...(options.systemPrompt
          ? { systemPrompt: options.systemPrompt }
          : {}),
      }),
    });

    if (!res.ok) {
      const body = await res.json().catch(() => ({ error: "Request failed" }));
      throw new Error((body as { error?: string }).error ?? `HTTP ${res.status}`);
    }

    const data = (await res.json()) as { dsl: string };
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
  async generateAndVisualise(
    options: GenerateAndVisualiseOptions,
  ): Promise<GenerateUIResult> {
    // Stage 1: agent gathers context (with custom tools if provided)
    const { text } = await this.generate({
      agent: options.agent,
      prompt: options.prompt,
      ...(options.namespace ? { namespace: options.namespace } : {}),
      ...(options.tools ? { tools: options.tools } : {}),
    });

    // Stage 2: convert gathered context to DSL
    return this.generateUI({
      content: text,
      ...(options.renderInstructions
        ? { renderInstructions: options.renderInstructions }
        : {}),
    });
  }
}
