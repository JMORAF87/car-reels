import { NextRequest, NextResponse } from 'next/server';
import { v4 as uuidv4 } from 'uuid';
import { uploadImageBuffer } from '@/lib/storage';
import { checkRateLimit } from '@/lib/rate-limit';
import { writeAuditLog } from '@/lib/audit';
import { requireAuthAndAccess } from '@/lib/access-control';

export const runtime = 'nodejs';

const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024;
const MAX_FILES = 10;

export async function POST(req: NextRequest) {
  let auditUserId: string | null = null;
  let auditMetadata: Record<string, unknown> = {};

  try {
    const auth = await requireAuthAndAccess();

    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    auditUserId = auth.user.id;

    const rate = await checkRateLimit(`upload:${auth.user.id}`, 20, 60_000);
    if (!rate.success) {
      return NextResponse.json(
        { error: 'Too many upload requests. Please wait a minute and try again.' },
        { status: 429 }
      );
    }

    const form = await req.formData();
    const files = form.getAll('images').filter((f): f is File => f instanceof File);

    if (!files.length) {
      return NextResponse.json({ error: 'No files uploaded.' }, { status: 400 });
    }

    if (files.length > MAX_FILES) {
      return NextResponse.json(
        { error: `Too many files. Maximum ${MAX_FILES} images allowed.` },
        { status: 400 }
      );
    }

    const paths: string[] = [];

    auditMetadata = {
      count: files.length,
      fileNames: files.map((file) => file.name),
      fileTypes: files.map((file) => file.type),
    };

    for (const file of files) {
      if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
        return NextResponse.json(
          { error: 'Unsupported file type. Only JPEG, PNG, and WebP images are allowed.' },
          { status: 400 }
        );
      }

      if (file.size > MAX_FILE_SIZE_BYTES) {
        return NextResponse.json(
          { error: 'File too large. Each image must be 10 MB or smaller.' },
          { status: 400 }
        );
      }

      const bytes = await file.arrayBuffer();
      const buffer = Buffer.from(bytes);
      const ext = file.name.split('.').pop()?.toLowerCase() || 'jpg';
      const filename = `${auth.user.id}/${uuidv4()}.${ext}`;
      const storedPath = await uploadImageBuffer(buffer, filename, file.type);
      paths.push(storedPath);
    }

    await writeAuditLog({
      userId: auditUserId,
      action: 'upload_images',
      status: 'success',
      metadata: {
        ...auditMetadata,
        uploadedCount: paths.length,
      },
    });

    return NextResponse.json({ paths });
  } catch (err) {
    console.error('[upload]', err);

    await writeAuditLog({
      userId: auditUserId,
      action: 'upload_images',
      status: 'failure',
      metadata: {
        ...auditMetadata,
        message: err instanceof Error ? err.message : 'Upload failed',
      },
    });

    return NextResponse.json({ error: 'Upload failed.' }, { status: 500 });
  }
}