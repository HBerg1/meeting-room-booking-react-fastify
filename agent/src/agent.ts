import { WRITE_TOOL_SCHEMAS, WRITE_TOOLS } from '@booking/mcp/schemas.ts';
import type {
  AgentEvent,
  AgentOutcome,
  AgentState,
  Decision,
  LlmClient,
  ToolHost,
  ToolResultBlock,
  ToolUseBlock,
} from './types.ts';

export * from './types.ts';

export const MAX_ITERATIONS = 8;

export interface AgentDeps {
  llm: LlmClient;
  host: ToolHost;
  system: string;
  emit?: (event: AgentEvent) => void;
  maxIterations?: number;
}

export function systemPrompt(now: Date, userName?: string): string {
  const paris = new Intl.DateTimeFormat('fr-FR', {
    timeZone: 'Europe/Paris',
    dateStyle: 'full',
    timeStyle: 'short',
  }).format(now);
  return [
    `Tu aides ${userName ?? "l'utilisateur"} à gérer ses réservations de salles de réunion avec les outils fournis (réserver, consulter, modifier, annuler ses propres réservations).`,
    `Date et heure actuelles : ${now.toISOString()} (UTC), soit ${paris} à Paris.`,
    "L'utilisateur parle en heure de Paris (UTC+1 l'hiver, UTC+2 l'été) ; les outils attendent des instants UTC avec le suffixe Z, sur une grille de 15 minutes, 8 h maximum.",
    "Vérifie la disponibilité (check_availability) avant de proposer une salle. Avant de modifier ou d'annuler, appelle list_my_bookings pour obtenir l'identifiant. Les outils qui écrivent (create_booking, update_booking, cancel_booking) ne sont exécutés qu'après confirmation de l'utilisateur : n'appelle que pour l'action précise demandée.",
    'Si une demande est ambiguë (durée, nombre de personnes), choisis une valeur raisonnable et dis-la. Réponds en français, brièvement.',
  ].join('\n');
}

const REFUSED = "L'utilisateur a refusé cette action. Ne la relance pas ; propose une alternative.";

/** Démarre (ou poursuit) une conversation avec un nouveau message utilisateur. */
export function start(
  deps: AgentDeps,
  history: AgentState['messages'],
  text: string,
): Promise<AgentOutcome> {
  return drive(deps, { messages: [...history, { role: 'user', content: text }], iterations: 0 });
}

/**
 * Reprend après une demande de confirmation. L'outil d'écriture n'est exécuté que si `decision`
 * vaut `approved` ; ses arguments sont revalidés ici, sans faire confiance à l'état reçu.
 */
export async function resume(
  deps: AgentDeps,
  state: AgentState,
  decision: Decision,
): Promise<AgentOutcome> {
  const turn = state.turn;
  const tool = turn?.toolUses[turn.results.length];
  if (!turn || !tool || !WRITE_TOOLS.includes(tool.name)) {
    throw new Error('Aucune action en attente de confirmation.');
  }
  const next: AgentState = structuredClone(state);
  const current = next.turn!;
  if (decision === 'approved') {
    const args = parseWriteArgs(tool);
    if (!args.success) {
      current.results.push(errorResult(tool, `Arguments invalides : ${args.error}`));
    } else {
      deps.emit?.({ type: 'tool_call', id: tool.id, name: tool.name, input: args.data });
      current.results.push(await execute(deps, tool, args.data));
    }
  } else {
    current.results.push(errorResult(tool, REFUSED));
    deps.emit?.({
      type: 'tool_result',
      id: tool.id,
      name: tool.name,
      text: REFUSED,
      isError: true,
    });
  }
  return drive(deps, next);
}

function parseWriteArgs(tool: ToolUseBlock) {
  const schema = WRITE_TOOL_SCHEMAS[tool.name as keyof typeof WRITE_TOOL_SCHEMAS];
  const parsed = schema.safeParse(tool.input);
  return parsed.success
    ? { success: true as const, data: parsed.data }
    : {
        success: false as const,
        error: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '),
      };
}

function errorResult(tool: ToolUseBlock, content: string): ToolResultBlock {
  return { type: 'tool_result', tool_use_id: tool.id, content, is_error: true };
}

async function execute(
  deps: AgentDeps,
  tool: ToolUseBlock,
  args: unknown,
): Promise<ToolResultBlock> {
  const result = await deps.host.callTool(tool.name, args);
  deps.emit?.({
    type: 'tool_result',
    id: tool.id,
    name: tool.name,
    text: result.text,
    isError: result.isError,
  });
  return {
    type: 'tool_result',
    tool_use_id: tool.id,
    content: result.text,
    ...(result.isError ? { is_error: true } : {}),
  };
}

async function drive(deps: AgentDeps, input: AgentState): Promise<AgentOutcome> {
  const state: AgentState = structuredClone(input);
  const max = deps.maxIterations ?? MAX_ITERATIONS;
  const tools = await deps.host.listTools();
  const known = new Set(tools.map((t) => t.name));

  for (;;) {
    if (!state.turn) {
      if (state.iterations >= max) return { status: 'max_iterations', state };
      state.iterations += 1;
      const blocks = await deps.llm.complete({
        system: deps.system,
        messages: state.messages,
        tools,
      });
      state.messages.push({ role: 'assistant', content: blocks });
      for (const block of blocks) {
        if (block.type === 'text' && block.text) deps.emit?.({ type: 'text', text: block.text });
      }
      const toolUses = blocks.filter((b): b is ToolUseBlock => b.type === 'tool_use');
      if (toolUses.length === 0) return { status: 'done', state };
      state.turn = { toolUses, results: [] };
    }

    const { toolUses, results } = state.turn;
    while (results.length < toolUses.length) {
      const tool = toolUses[results.length]!;
      if (!known.has(tool.name)) {
        results.push(errorResult(tool, `Outil inconnu : ${tool.name}`));
        continue;
      }
      if (WRITE_TOOLS.includes(tool.name)) {
        const args = parseWriteArgs(tool);
        if (!args.success) {
          results.push(errorResult(tool, `Arguments invalides : ${args.error}`));
          continue;
        }
        // Garde-fou : on s'arrête ici, rien n'est écrit tant qu'un humain n'a pas confirmé.
        deps.emit?.({
          type: 'confirmation_required',
          id: tool.id,
          name: tool.name,
          input: args.data,
        });
        return {
          status: 'confirmation_required',
          state,
          pending: { id: tool.id, name: tool.name, input: args.data },
        };
      }
      deps.emit?.({ type: 'tool_call', id: tool.id, name: tool.name, input: tool.input });
      results.push(await execute(deps, tool, tool.input));
    }
    state.messages.push({ role: 'user', content: results });
    state.turn = undefined;
  }
}
