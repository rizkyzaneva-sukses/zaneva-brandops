import { NextRequest, NextResponse } from 'next/server';
import { getIronSession } from 'iron-session';
import { cookies } from 'next/headers';
import { prisma } from '@/lib/prisma';
import { sessionOptions, SessionData } from '@/lib/session';

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getIronSession<SessionData>(await cookies(), sessionOptions);
  if (!session.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { id } = await context.params;
  if (!id) {
    return NextResponse.json({ error: 'ID file tidak valid' }, { status: 400 });
  }

  const proof = await prisma.uploadedProof.findUnique({ where: { id } });
  if (!proof) {
    return NextResponse.json({ error: 'File bukti tidak ditemukan' }, { status: 404 });
  }

  const safeFilename = proof.filename.replace(/["\r\n]/g, '');

  return new NextResponse(new Uint8Array(proof.data), {
    status: 200,
    headers: {
      'Content-Type': proof.mime_type,
      'Content-Disposition': `inline; filename="${safeFilename}"`,
      'Cache-Control': 'private, max-age=86400',
    },
  });
}
