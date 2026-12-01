import "server-only";
import { getAiProvider } from "@/lib/ai";
import { arrangePrompt, readSuggestion, suggestionSchema, type AssistantInput } from "@/lib/store/assistant";

/** True only when an AI provider is fully configured. Nothing is imitated when it isn't. */
export function assistantReady(): boolean {
  try { getAiProvider(); return true; } catch { return false; }
}

export async function suggestArrangement(input: AssistantInput) {
  const ai = getAiProvider();
  const { data, usage } = await ai.generateStructuredOutput(arrangePrompt(input), suggestionSchema);
  return { suggestion: readSuggestion(data, input), usage, provider: ai.id, model: ai.model };
}
