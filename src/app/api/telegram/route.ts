import { NextResponse } from "next/server";

// TODO: Verify and process Telegram bot webhook updates.
export async function POST() {
  return NextResponse.json({ error: 'Telegram webhook is not implemented yet.' }, { status: 501 });
}
