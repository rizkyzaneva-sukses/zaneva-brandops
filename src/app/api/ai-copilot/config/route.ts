import { NextRequest, NextResponse } from 'next/server';
import { getIronSession } from 'iron-session';
import { cookies } from 'next/headers';
import { prisma } from '@/lib/prisma';
import { sessionOptions, SessionData } from '@/lib/session';
import {
  callOpenRouterChat,
  getAiCopilotConfigServer,
  toPublicAiConfig,
} from '@/lib/aiCopilot';

const ALLOWED_GET_ROLES = ['owner', 'admin', 'brand_manager'] as const;
const ALLOWED_POST_ROLES = ['owner', 'admin'] as const;

export async function GET() {
  const session = await getIronSession<SessionData>(await cookies(), sessionOptions);
  if (!session.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  if (!ALLOWED_GET_ROLES.includes(session.user.role as (typeof ALLOWED_GET_ROLES)[number])) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const cfg = await getAiCopilotConfigServer();
  return NextResponse.json(toPublicAiConfig(cfg));
}

export async function POST(req: NextRequest) {
  const session = await getIronSession<SessionData>(await cookies(), sessionOptions);
  if (!session.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  if (!ALLOWED_POST_ROLES.includes(session.user.role as (typeof ALLOWED_POST_ROLES)[number])) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ error: 'Payload tidak valid' }, { status: 400 });
  }

  const current = await getAiCopilotConfigServer();

  const rawIncomingKey = typeof body.api_key === 'string' ? body.api_key.trim() : '';
  const hasRealIncomingKey = Boolean(rawIncomingKey && !rawIncomingKey.includes('••••'));
  const candidateBaseUrl =
    typeof body.base_url === 'string' && body.base_url.trim()
      ? body.base_url.trim().replace(/\/+$/, '')
      : current.baseUrl;
  const candidateModel =
    typeof body.model === 'string' && body.model.trim() ? body.model.trim() : current.model;

  if (body.test_connection === true) {
    const candidateApiKey = body.clear_api_key === true
      ? ''
      : hasRealIncomingKey
        ? rawIncomingKey
        : current.apiKey;

    if (!candidateApiKey) {
      return NextResponse.json(
        { ok: false, error: 'API Key OpenRouter belum diisi atau belum tersedia di server.' },
        { status: 400 }
      );
    }

    const startedAt = Date.now();
    try {
      const result = await callOpenRouterChat({
        baseUrl: candidateBaseUrl,
        apiKey: candidateApiKey,
        model: candidateModel,
        messages: [{ role: 'user', content: 'Balas tepat dengan: OK ZANEVA AI' }],
        maxTokens: 40,
        temperature: 0,
      });

      return NextResponse.json({
        ok: true,
        model: result.model || candidateModel,
        latency_ms: Date.now() - startedAt,
        reply: result.content,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Koneksi ke OpenRouter gagal';
      return NextResponse.json({ ok: false, error: message }, { status: 502 });
    }
  }

  const existingRow = await prisma.aiCopilotConfig
    .findUnique({ where: { id: 'default' } })
    .catch(() => null);

  const nextEnabled = body.enabled !== undefined ? Boolean(body.enabled) : current.enabled;
  const nextProvider =
    typeof body.provider === 'string' && body.provider.trim()
      ? body.provider.trim()
      : current.provider;

  let nextDbApiKey: string | null = existingRow?.api_key ?? null;
  if (body.clear_api_key === true) {
    nextDbApiKey = null;
  } else if (hasRealIncomingKey) {
    nextDbApiKey = rawIncomingKey;
  }

  let nextKnowledgeBase: string | null = existingRow?.knowledge_base ?? null;
  if (typeof body.knowledge_base === 'string') {
    nextKnowledgeBase = body.knowledge_base.trim() || null;
  }

  await prisma.aiCopilotConfig.upsert({
    where: { id: 'default' },
    create: {
      id: 'default',
      enabled: nextEnabled,
      provider: nextProvider,
      base_url: candidateBaseUrl,
      api_key: nextDbApiKey,
      model: candidateModel,
      knowledge_base: nextKnowledgeBase,
      updated_by: session.user.full_name,
    },
    update: {
      enabled: nextEnabled,
      provider: nextProvider,
      base_url: candidateBaseUrl,
      api_key: nextDbApiKey,
      model: candidateModel,
      knowledge_base: nextKnowledgeBase,
      updated_by: session.user.full_name,
    },
  });

  const updatedCfg = await getAiCopilotConfigServer();
  return NextResponse.json({ config: toPublicAiConfig(updatedCfg) });
}
