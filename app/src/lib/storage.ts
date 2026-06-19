import { createClient } from '@supabase/supabase-js';
import { readFile, writeFile, mkdir } from 'fs/promises';
import path from 'path';

const IMAGE_BUCKET = 'car-photos';
const VIDEO_BUCKET = 'rendered-videos';

function getSupabaseClient() {
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !key) return null;

  return createClient(url, key);
}

export async function uploadImageBuffer(
  buffer: Buffer,
  filename: string,
  mimeType: string
): Promise<string> {
  const supabase = getSupabaseClient();

  if (supabase) {
    const { error } = await supabase.storage
      .from(IMAGE_BUCKET)
      .upload(filename, buffer, {
        contentType: mimeType,
        upsert: true,
      });

    if (error) {
      throw new Error(`Supabase upload failed: ${error.message}`);
    }

    return filename;
  }

  const fullPath = path.join(process.cwd(), 'public/uploads', filename);
  await mkdir(path.dirname(fullPath), { recursive: true });
  await writeFile(fullPath, buffer);

  return `/uploads/${filename}`;
}

export async function createSignedImageUrl(
  pathOrUrl: string,
  expiresInSeconds = 60 * 60
): Promise<string> {
  if (
    pathOrUrl.startsWith('http://') ||
    pathOrUrl.startsWith('https://') ||
    pathOrUrl.startsWith('/uploads/')
  ) {
    return pathOrUrl;
  }

  const supabase = getSupabaseClient();
  if (!supabase) {
    return `/uploads/${pathOrUrl}`;
  }

  const { data, error } = await supabase.storage
    .from(IMAGE_BUCKET)
    .createSignedUrl(pathOrUrl, expiresInSeconds);

  if (error || !data?.signedUrl) {
    throw new Error(`Signed image URL failed: ${error?.message ?? 'Unknown error'}`);
  }

  return data.signedUrl;
}

export async function uploadRenderedVideo(
  localPath: string,
  filename: string
): Promise<string> {
  const supabase = getSupabaseClient();

  if (supabase) {
    const buffer = await readFile(localPath);

    const { error } = await supabase.storage
      .from(VIDEO_BUCKET)
      .upload(filename, buffer, {
        contentType: 'video/mp4',
        upsert: true,
      });

    if (error) {
      throw new Error(`Supabase upload failed: ${error.message}`);
    }

    return filename;
  }

  return `/output/${filename}`;
}

export async function createSignedVideoUrl(
  pathOrUrl: string,
  expiresInSeconds = 60 * 30
): Promise<string> {
  if (
    pathOrUrl.startsWith('http://') ||
    pathOrUrl.startsWith('https://') ||
    pathOrUrl.startsWith('/output/')
  ) {
    return pathOrUrl;
  }

  const supabase = getSupabaseClient();
  if (!supabase) {
    return `/output/${pathOrUrl}`;
  }

  const { data, error } = await supabase.storage
    .from(VIDEO_BUCKET)
    .createSignedUrl(pathOrUrl, expiresInSeconds);

  if (error || !data?.signedUrl) {
    throw new Error(`Signed video URL failed: ${error?.message ?? 'Unknown error'}`);
  }

  return data.signedUrl;
}