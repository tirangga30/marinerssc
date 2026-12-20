import { NextResponse } from 'next/server';
import { getAdminSession } from '@/lib/auth';
import {
  getAllPaymentRecords,
  savePaymentRecord,
  deletePaymentRecord,
  PaymentRecordType,
} from '@/lib/payments';

export const dynamic = 'force-dynamic';

export async function GET() {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const records = await getAllPaymentRecords();
    return NextResponse.json({ records });
  } catch (err) {
    console.error('GET /api/admin/payments error:', err);
    return NextResponse.json({ error: 'Gagal memuat catatan pembayaran' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await req.json();
    const rawType = String(body?.type || 'MATCH').toUpperCase();
    const type: PaymentRecordType =
      rawType === 'JERSEY' ? 'JERSEY' : rawType === 'OTHER' ? 'OTHER' : 'MATCH';

    const title = String(body?.title || '').trim();
    if (!title) {
      return NextResponse.json({ error: 'Judul catatan pembayaran wajib diisi' }, { status: 400 });
    }

    const record = await savePaymentRecord({
      id: body?.id || null,
      type,
      title,
      matchId: body?.matchId || null,
      seasonName: body?.seasonName || null,
      config: body?.config && typeof body.config === 'object' ? body.config : {},
      items: Array.isArray(body?.items) ? body.items : [],
    });

    const records = await getAllPaymentRecords();
    return NextResponse.json({ success: true, record, records });
  } catch (err) {
    console.error('POST /api/admin/payments error:', err);
    return NextResponse.json({ error: 'Gagal menyimpan catatan pembayaran' }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(req.url);
    const id = String(searchParams.get('id') || '').trim();
    if (!id) {
      return NextResponse.json({ error: 'ID catatan tidak valid' }, { status: 400 });
    }

    await deletePaymentRecord(id);
    const records = await getAllPaymentRecords();
    return NextResponse.json({ success: true, records });
  } catch (err) {
    console.error('DELETE /api/admin/payments error:', err);
    return NextResponse.json({ error: 'Gagal menghapus catatan pembayaran' }, { status: 500 });
  }
}
