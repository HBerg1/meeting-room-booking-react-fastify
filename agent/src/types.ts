export interface TextBlock {
  type: 'text';
  text: string;
}
export interface ToolUseBlock {
  type: 'tool_use';
  id: string;
  name: string;
  input: unknown;
}
export interface ToolResultBlock {
  type: 'tool_result';
  tool_use_id: string;
  content: string;
  is_error?: boolean;
}
export type AssistantBlock = TextBlock | ToolUseBlock;

export type Message =
  | { role: 'user'; content: string | ToolResultBlock[] }
  | { role: 'assistant'; content: AssistantBlock[] };

export interface ToolDef {
  name: string;
  description?: string;
  inputSchema: Record<string, unknown>;
}

/** Appel au modèle (implémenté par l'API Anthropic, simulé dans les tests). */
export interface LlmClient {
  complete(params: {
    system: string;
    messages: Message[];
    tools: ToolDef[];
  }): Promise<AssistantBlock[]>;
}

/** Accès aux outils (implémenté par un client MCP, simulé dans les tests). */
export interface ToolHost {
  listTools(): Promise<ToolDef[]>;
  callTool(name: string, args: unknown): Promise<{ text: string; isError: boolean }>;
}

export type AgentEvent =
  | { type: 'text'; text: string }
  | { type: 'tool_call'; id: string; name: string; input: unknown }
  | { type: 'tool_result'; id: string; name: string; text: string; isError: boolean }
  | { type: 'confirmation_required'; id: string; name: string; input: unknown };

/** État sérialisable d'une conversation, y compris en pause sur une confirmation. */
export interface AgentState {
  messages: Message[];
  /** Tour en cours : appels d'outils demandés par le modèle et résultats déjà obtenus. */
  turn?: { toolUses: ToolUseBlock[]; results: ToolResultBlock[] };
  iterations: number;
}

export type AgentOutcome =
  | { status: 'done'; state: AgentState }
  | { status: 'max_iterations'; state: AgentState }
  | {
      status: 'confirmation_required';
      state: AgentState;
      pending: { id: string; name: string; input: unknown };
    };

export type Decision = 'approved' | 'rejected';
