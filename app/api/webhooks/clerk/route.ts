import { verifyWebhook } from "@clerk/nextjs/webhooks";
import { db } from "@/lib/db";
import { ensureSchema } from "@/lib/gh/schema";
import type { NextRequest } from "next/server";

export const dynamic = "force-dynamic";

// Optional. A user.deleted webhook hides the Grindhouse profile without deleting the user's logs.
export async function POST(req: NextRequest) {
  let evt;
  try {
    evt = await verifyWebhook(req);
  } catch {
    return new Response("Invalid signature", { status: 400 });
  }
  if (evt.type === "user.deleted" && evt.data.id) {
    await ensureSchema();
    await db()`
      update gh_profiles
      set is_deleted = true
      where user_id = ${evt.data.id}
    `;
  }
  return new Response("ok");
}
