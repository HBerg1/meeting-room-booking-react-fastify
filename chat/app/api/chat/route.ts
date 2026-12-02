import { createChatHandler } from '../../../lib/chatHandler.ts';
import { openLiveSession } from '../../../lib/session.ts';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export const POST = createChatHandler(openLiveSession);
