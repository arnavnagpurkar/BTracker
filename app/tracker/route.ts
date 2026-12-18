import { auth } from "@clerk/nextjs/server";
import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const BUILD_V = (process.env.VERCEL_GIT_COMMIT_SHA || "dev").slice(0, 8);

export async function GET(req: NextRequest) {
  const { userId } = await auth();
  if (!userId) return new Response("Unauthorized", { status: 401 });
  const dest = new URL(
    `/tracker.html?v=${BUILD_V}#u=${encodeURIComponent(userId)}`,
    req.url
  );
  return NextResponse.redirect(dest, 307);
}
