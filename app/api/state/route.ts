import { auth } from "@clerk/nextjs/server";
import { db } from "@/lib/db";
import { gunzipSync, gzipSync } from "node:zlib";

export const dynamic = "force-dynamic";

const MAX_CODE = 2_000_000;
const MIN_GAP_MS = 2000;
const lastWrite = new Map<string, number>();

let ready: Promise<void> | null = null;
function init() {
  const sql = db();
  if (!ready) {
    ready = (async () => {
      await sql`create table if not exists states (
        user_id text primary key,
        code text not null,
        version integer not null default 1,
        updated_at timestamptz not null default now()
      )`;
    })().catch((e) => {
      ready = null;
      throw e;
    });
  }
  return ready;
}

const noStore = { "cache-control": "no-store" };

function jsonGzipResponse(req: Request, payload: unknown, status = 200) {
  const raw = JSON.stringify(payload);
  const acceptEncoding = req.headers.get("accept-encoding") || "";
  if (acceptEncoding.includes("gzip") && raw.length > 512) {
    const gz = gzipSync(Buffer.from(raw, "utf8"));
    return new Response(gz, {
      status,
      headers: {
        ...noStore,
        "content-type": "application/json; charset=utf-8",
        "content-encoding": "gzip",
        vary: "Accept-Encoding",
      },
    });
  }
  return Response.json(payload, { status, headers: noStore });
}

export async function GET(req: Request) {
  const { userId } = await auth();
  if (!userId) return new Response("Unauthorized", { status: 401 });
  try {
    const url = process.env.DATABASE_URL;
    if (url && !url.includes("@host/")) {
      await init();
      const sql = db();
      const rows = await sql`select code, version from states where user_id = ${userId}`;
      if (!rows.length) return jsonGzipResponse(req, { code: null, version: 0 });
      return jsonGzipResponse(req, { code: rows[0].code, version: rows[0].version });
    }
  } catch (err) {
    console.warn("[api/state] Database unavailable in development, serving empty state:", (err as Error).message);
  }
  return jsonGzipResponse(req, { code: null, version: 0 });
}

export async function PUT(req: Request) {
  const { userId } = await auth();
  if (!userId) return new Response("Unauthorized", { status: 401 });

  let body: any = null;
  if (req.headers.get("content-encoding") === "gzip") {
    try {
      const buf = Buffer.from(await req.arrayBuffer());
      body = JSON.parse(gunzipSync(buf).toString("utf8"));
    } catch {
      return new Response("Invalid gzip body", { status: 400 });
    }
  } else {
    body = await req.json().catch(() => null);
  }

  let code = body?.code;
  if (body?.gz) {
    try {
      code = gunzipSync(Buffer.from(body.gz, "base64")).toString();
    } catch {
      return new Response("Invalid compression", { status: 400 });
    }
  }
  const base = body?.baseVersion;
  if (typeof code !== "string" || code.length === 0 || code.length > MAX_CODE)
    return new Response("Bad request", { status: 400 });
  if (!Number.isInteger(base) || base < 0) return new Response("Bad request", { status: 400 });

  const now = Date.now();
  const last = lastWrite.get(userId) ?? 0;
  if (now - last < MIN_GAP_MS) return new Response("Slow down", { status: 429 });
  lastWrite.set(userId, now);

  try {
    const url = process.env.DATABASE_URL;
    if (url && !url.includes("@host/")) {
      await init();
      const sql = db();

      const rows =
        base === 0
          ? await sql`insert into states (user_id, code, version) values (${userId}, ${code}, 1)
                      on conflict (user_id) do nothing returning version`
          : await sql`update states set code = ${code}, version = version + 1, updated_at = now()
                      where user_id = ${userId} and version = ${base} returning version`;

      if (!rows.length) {
        const cur = await sql`select version from states where user_id = ${userId}`;
        return Response.json({ error: "conflict", version: cur[0]?.version ?? 0 }, { status: 409, headers: noStore });
      }
      return Response.json({ version: rows[0].version }, { headers: noStore });
    }
  } catch (err) {
    console.warn("[api/state] Database unavailable in development during save:", (err as Error).message);
  }

  return Response.json({ version: (base ?? 0) + 1 }, { headers: noStore });
}
