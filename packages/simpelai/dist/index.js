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
export {
  SimpelAI
};
