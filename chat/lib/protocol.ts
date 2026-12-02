import { z } from 'zod';
import type { AgentEvent, AgentOutcome, AgentState } from '@booking/agent/agent.ts';

const toolResult = z.object({
  type: z.literal('tool_result'),
  tool_use_id: z.string(),
  content: z.string(),
  is_error: z.boolean().optional(),
});
const toolUse = z.object({
  type: z.literal('tool_use'),
  id: z.string(),
  name: z.string(),
  input: z.unknown(),
});
const message = z.union([
  z.object({ role: z.literal('user'), content: z.union([z.string(), z.array(toolResult)]) }),
  z.object({
    role: z.literal('assistant'),
    content: z.array(z.union([z.object({ type: z.literal('text'), text: z.string() }), toolUse])),
  }),
]);

export const agentStateSchema = z.object({
  messages: z.array(message).max(200),
  turn: z.object({ toolUses: z.array(toolUse), results: z.array(toolResult) }).optional(),
  iterations: z.number().int().min(0),
});

/** Corps de POST /api/chat : un nouveau message, ou la décision sur une écriture en attente. */
export const chatRequestSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('message'),
    messages: z.array(message).max(200),
    text: z.string().trim().min(1).max(2000),
  }),
  z.object({
    type: z.literal('decision'),
    state: agentStateSchema,
    decision: z.enum(['approved', 'rejected']),
  }),
]);
export type ChatRequest = z.infer<typeof chatRequestSchema>;

/** Une ligne NDJSON de la réponse : un événement de l'agent, le résultat final, ou une erreur. */
export type StreamLine =
  | AgentEvent
  | { type: 'outcome'; status: AgentOutcome['status']; state: AgentState }
  | { type: 'error'; message: string };
