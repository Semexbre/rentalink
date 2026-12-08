import { NextResponse } from "next/server";

// TODO: Verify the Chapa/Telebirr signature before processing any event.
export async function POST() {
  return NextResponse.json({ error: 'Payment webhook is not implemented yet.' }, { status: 501 });
}
