import { NextRequest, NextResponse } from 'next/server';
import { getIronSession } from 'iron-session';
import { cookies } from 'next/headers';
import { prisma } from '@/lib/prisma';
import { sessionOptions, SessionData } from '@/lib/session';

// PATCH /api/users/[id] — Update user name/active status (owner) or telegram_chat_id (owner/admin)
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getIronSession<SessionData>(await cookies(), sessionOptions);
    if (!session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    if (!['owner', 'admin'].includes(session.user.role)) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const isOwner = session.user.role === 'owner';
    const { id } = await params;
    const body = (await req.json().catch(() => ({}))) as {
      full_name?: unknown;
      is_active?: unknown;
      telegram_chat_id?: unknown;
    };

    const user = await prisma.user.findUnique({ where: { id } });
    if (!user) {
      return NextResponse.json({ error: 'User tidak ditemukan' }, { status: 404 });
    }

    const hasFullName = typeof body.full_name === 'string';
    const hasIsActive = typeof body.is_active === 'boolean';
    const hasTelegramChatId = body.telegram_chat_id !== undefined;

    if (!isOwner) {
      if (hasFullName || hasIsActive || !hasTelegramChatId) {
        return NextResponse.json(
          { error: 'Forbidden — hanya owner yang boleh mengubah nama atau status aktif user' },
          { status: 403 }
        );
      }
      if (user.role === 'owner') {
        return NextResponse.json({ error: 'Admin tidak boleh mengubah akun owner' }, { status: 403 });
      }
    }

    const updates: { is_active?: boolean; full_name?: string; telegram_chat_id?: string | null } = {};

    if (hasTelegramChatId) {
      updates.telegram_chat_id =
        body.telegram_chat_id === null ? null : String(body.telegram_chat_id).trim() || null;
    }

    if (hasFullName) {
      const fullName = (body.full_name as string).trim();
      if (!fullName) {
        return NextResponse.json({ error: 'Nama user tidak boleh kosong' }, { status: 400 });
      }
      updates.full_name = fullName;
    }

    if (hasIsActive) {
      if (id === session.user.id && body.is_active === false) {
        return NextResponse.json({ error: 'Tidak bisa menonaktifkan akun sendiri' }, { status: 400 });
      }
      updates.is_active = body.is_active as boolean;
    } else if (!hasFullName && !hasTelegramChatId) {
      if (id === session.user.id) {
        return NextResponse.json({ error: 'Tidak bisa menonaktifkan akun sendiri' }, { status: 400 });
      }
      updates.is_active = !user.is_active;
    }

    const updated = await prisma.user.update({
      where: { id },
      data: updates,
      select: {
        id: true,
        email: true,
        full_name: true,
        role: true,
        brand_id: true,
        brand_name: true,
        telegram_chat_id: true,
        is_active: true,
      },
    });

    if (id === session.user.id && updated.full_name !== session.user.full_name) {
      session.user.full_name = updated.full_name;
      await session.save();
    }

    return NextResponse.json(updated);
  } catch (error) {
    console.error('Update user error:', error);
    return NextResponse.json({ error: 'Gagal mengubah data user' }, { status: 500 });
  }
}

// DELETE /api/users/[id] — Delete user permanently (owner only)
export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getIronSession<SessionData>(await cookies(), sessionOptions);
    if (!session.user || session.user.role !== 'owner') {
      return NextResponse.json({ error: 'Forbidden — hanya owner' }, { status: 403 });
    }

    const { id } = await params;

    if (id === session.user.id) {
      return NextResponse.json({ error: 'Tidak bisa menghapus akun sendiri' }, { status: 400 });
    }

    const user = await prisma.user.findUnique({ where: { id } });
    if (!user) {
      return NextResponse.json({ error: 'User tidak ditemukan' }, { status: 404 });
    }

    await prisma.standup.deleteMany({ where: { user_id: id } });
    await prisma.dailyReport.deleteMany({ where: { user_id: id } });
    await prisma.user.delete({ where: { id } });

    return NextResponse.json({ message: `User "${user.full_name}" berhasil dihapus` });
  } catch (error) {
    console.error('Delete user error:', error);
    return NextResponse.json({ error: 'Gagal menghapus user' }, { status: 500 });
  }
}
