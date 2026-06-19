import { NextRequest, NextResponse } from 'next/server';
import { generateCarCopy } from '@/lib/claude';
import { generateRequestSchema } from '@/lib/validators';
import { checkRateLimit } from '@/lib/rate-limit';
import { writeAuditLog } from '@/lib/audit';
import { requireAuthAndAccess } from '@/lib/access-control';
import type { GenerateRequest } from '@/lib/types';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  let auditUserId: string | null = null;
  let auditMetadata: Record<string, unknown> = {};

  try {
    const auth = await requireAuthAndAccess();

    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    auditUserId = auth.user.id;

    const rate = await checkRateLimit(`generate:${auth.user.id}`, 10, 60_000);
    if (!rate.success) {
      return NextResponse.json(
        { error: 'Too many generate requests. Please wait a minute and try again.' },
        { status: 429 }
      );
    }

    const parsed = generateRequestSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid generate request.', details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const body: GenerateRequest = {
      year: parsed.data.year,
      make: parsed.data.make,
      model: parsed.data.model,
      price: parsed.data.price,
      mileage: parsed.data.mileage ?? '',
      features: parsed.data.features ?? '',
      notes: parsed.data.notes ?? '',
      dealership: parsed.data.dealership ?? '',
      presetId: parsed.data.presetId as GenerateRequest['presetId'],
      ctaNote: parsed.data.ctaNote,
      salespersonLabel: parsed.data.salespersonLabel,
      location: parsed.data.location,
      dmKeyword: parsed.data.dmKeyword,
    };

    auditMetadata = {
      make: body.make,
      model: body.model,
      year: body.year,
      presetId: body.presetId,
      dealership: body.dealership,
      mileage: body.mileage,
      features: body.features,
    };

    const copy = await generateCarCopy(body);

    await writeAuditLog({
      userId: auditUserId,
      action: 'generate_copy',
      status: 'success',
      metadata: auditMetadata,
    });

    return NextResponse.json(copy);
  } catch (err) {
    console.error('[generate]', err);

    await writeAuditLog({
      userId: auditUserId,
      action: 'generate_copy',
      status: 'failure',
      metadata: {
        ...auditMetadata,
        message: err instanceof Error ? err.message : 'Generation failed',
      },
    });

    const raw = err instanceof Error ? err.message : 'Generation failed';
    const friendly = raw.includes('credit balance is too low')
      ? 'Your Anthropic API credit balance is too low. Add credits in Anthropic billing.'
      : raw.includes('Could not resolve authentication') || raw.includes('authentication')
        ? 'ANTHROPIC_API_KEY is missing or invalid in your .env.local file.'
        : 'Copy generation failed. Please try again.';

    return NextResponse.json({ error: friendly }, { status: 500 });
  }
}