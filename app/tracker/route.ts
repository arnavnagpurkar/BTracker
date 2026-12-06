import { auth } from "@clerk/nextjs/server";
import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const { userId } = await auth();
  if (!userId) return new Response("Unauthorized", { status: 401 });
  const dest = new URL(`/tracker.html#u=${encodeURIComponent(userId)}`, req.url);
  return NextResponse.redirect(dest, 307);
}
