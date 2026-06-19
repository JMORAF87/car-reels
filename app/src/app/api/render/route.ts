import { NextRequest, NextResponse } from 'next/server';
import { bundle } from '@remotion/bundler';
import { renderRequestSchema } from '@/lib/validators';
import { renderMedia, selectComposition } from '@remotion/renderer';
import { createClient as createAdminClient } from '@supabase/supabase-js';
import path from 'path';
import { mkdir, stat } from 'fs/promises';
import { v4 as uuidv4 } from 'uuid';
import type { MultiCarReelProps } from '@/lib/types';
import {
  uploadRenderedVideo,
  createSignedImageUrl,
  createSignedVideoUrl,
} from '@/lib/storage';
import { checkRateLimit } from '@/lib/rate-limit';
import { writeAuditLog } from '@/lib/audit';
import { requireAuthAndAccess } from '@/lib/access-control';

export const runtime = 'nodejs';
export const maxDuration = 300;

function getAdminClient() {
  const supabaseUrl =
    process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !serviceKey) return null;

  return createAdminClient(supabaseUrl, serviceKey);
}

export async function POST(req: NextRequest) {
  let auditUserId: string | null = null;
  let auditMetadata: Record<string, unknown> = {};

  try {
    const auth = await requireAuthAndAccess({ requireRender: true });

    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    auditUserId = auth.user.id;

    const rate = await checkRateLimit(`render:${auth.user.id}`, 3, 15 * 60_000);
    if (!rate.success) {
      return NextResponse.json(
        { error: 'Render limit reached. Please wait before rendering again.' },
        { status: 429 }
      );
    }

    const admin = getAdminClient();
    if (!admin) {
      return NextResponse.json(
        { error: 'Server configuration error: access control unavailable.' },
        { status: 500 }
      );
    }

    const { data: access, error: accessError } = await admin
      .from('user_access')
      .select('can_render, render_quota, role, status, plan, expires_at')
      .eq('id', auth.user.id)
      .single();

    if (accessError || !access) {
      return NextResponse.json(
        { error: 'Access not approved. Contact support to request access.' },
        { status: 403 }
      );
    }

    if (access.render_quota !== null && access.render_quota <= 0) {
      return NextResponse.json(
        { error: 'Render quota exhausted. Contact support to add more.' },
        { status: 403 }
      );
    }

    const parsed = renderRequestSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid render request.', details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const props = parsed.data;

    if (!props?.vehicles?.length) {
      return NextResponse.json(
        { error: 'At least one vehicle is required.' },
        { status: 400 }
      );
    }

    auditMetadata = {
      vehicleCount: props.vehicles.length,
      dealership: props.dealership,
      transitionPackId: props.transitionPackId,
    };

    const signedVehicles = await Promise.all(
      props.vehicles.map(async (vehicle) => ({
        ...vehicle,
        images: await Promise.all(
          vehicle.images.map((storedPath) => createSignedImageUrl(storedPath, 60 * 60))
        ),
      }))
    );

    const remotionProps = {
      ...props,
      theme: {
        ...props.theme,
        intensity: props.theme.intensity === 'subtle' ? 'subtle' : 'balanced',
      },
      vehicles: signedVehicles,
    } as unknown as Record<string, unknown>;

    const bundleLocation = await bundle({
      entryPoint: path.join(process.cwd(), 'src/remotion/index.ts'),
      webpackOverride: (config) => config,
    });

    const composition = await selectComposition({
      serveUrl: bundleLocation,
      id: 'MultiCarReel',
      inputProps: remotionProps,
    });

    const outputFilename = `reel-${uuidv4()}.mp4`;
    const tmpDir = path.join(process.cwd(), 'tmp');

    await mkdir(tmpDir, { recursive: true });

    const outputPath = path.join(tmpDir, outputFilename);

    await renderMedia({
      composition,
      serveUrl: bundleLocation,
      codec: 'h264',
      outputLocation: outputPath,
      inputProps: remotionProps,
      concurrency: 1,
      x264Preset: 'veryfast',
      ffmpegOverride: ({ args }) => [
        ...args.slice(0, -1),
        '-threads:v',
        '2',
        args[args.length - 1],
      ],
    });

    const fileStats = await stat(outputPath);
    const outputSizeMb = Number((fileStats.size / 1024 / 1024).toFixed(2));

    const storedVideoPath = await uploadRenderedVideo(outputPath, outputFilename);
    const signedVideoUrl = await createSignedVideoUrl(storedVideoPath, 60 * 30);

    if (access.render_quota !== null) {
      await admin
        .from('user_access')
        .update({ render_quota: access.render_quota - 1 })
        .eq('id', auth.user.id);
    }

    await writeAuditLog({
      userId: auditUserId,
      action: 'render_video',
      status: 'success',
      metadata: {
        ...auditMetadata,
        outputFilename,
        outputSizeMb,
      },
    });

    return NextResponse.json({
      url: signedVideoUrl,
      path: storedVideoPath,
    });
  } catch (err) {
    console.error('[render]', err);

    await writeAuditLog({
      userId: auditUserId,
      action: 'render_video',
      status: 'failure',
      metadata: {
        ...auditMetadata,
        message: err instanceof Error ? err.message : 'Render failed',
      },
    });

    const message = err instanceof Error ? err.message : 'Render failed';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}