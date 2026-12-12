import { NextRequest, NextResponse } from 'next/server';
import { getIronSession } from 'iron-session';
import { cookies } from 'next/headers';
import { prisma } from '@/lib/prisma';
import { sessionOptions, SessionData } from '@/lib/session';

const ALLOWED_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
  'application/pdf',
]);

const MAX_FILE_SIZE_BYTES = 2 * 1024 * 1024; // 2 MB

export async function POST(req: NextRequest) {
  const session = await getIronSession<SessionData>(await cookies(), sessionOptions);
  if (!session.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return NextResponse.json(
      { error: 'Format permintaan tidak valid. Gunakan multipart/form-data.' },
      { status: 400 }
    );
  }

  const file = formData.get('file');
  if (!file || !(file instanceof File)) {
    return NextResponse.json({ error: 'File bukti wajib dipilih.' }, { status: 400 });
  }

  const mimeType = (file.type || '').toLowerCase();
  if (!ALLOWED_MIME_TYPES.has(mimeType)) {
    return NextResponse.json(
      {
        error:
          'Format file tidak didukung. Hanya gambar (PNG, JPG, JPEG, WebP, GIF) atau PDF yang diperbolehkan.',
      },
      { status: 400 }
    );
  }

  if (file.size <= 0) {
    return NextResponse.json({ error: 'File kosong tidak dapat diunggah.' }, { status: 400 });
  }

  if (file.size > MAX_FILE_SIZE_BYTES) {
    return NextResponse.json(
      { error: 'Ukuran file terlalu besar. Maksimal ukuran file bukti adalah 2 MB.' },
      { status: 400 }
    );
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const filename = (file.name || 'bukti').trim() || 'bukti';

  const row = await prisma.uploadedProof.create({
    data: {
      filename,
      mime_type: mimeType,
      size_bytes: file.size,
      data: buffer,
      uploaded_by_id: session.user.id,
      uploaded_by_name: session.user.full_name,
    },
  });

  return NextResponse.json({
    id: row.id,
    url: `/api/uploads/${row.id}`,
    filename: row.filename,
    mime_type: row.mime_type,
    size_bytes: row.size_bytes,
  });
}
