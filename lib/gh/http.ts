import { auth } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import { gzipSync } from "node:zlib";

export const noStoreHeaders = {
  "cache-control": "no-store",
} as const;

export function jsonResponse<T>(data: T, status = 200): NextResponse {
  return NextResponse.json(data, {
    status,
    headers: noStoreHeaders,
  });
}

export function gzipJsonResponse<T>(
  req: Request,
  data: T,
  options?: { status?: number; cacheControl?: string; etag?: string }
): NextResponse {
  const status = options?.status ?? 200;
  const cacheControl = options?.cacheControl ?? "no-store";
  const json = JSON.stringify(data);
  const acceptEncoding = req.headers.get("accept-encoding") || "";
  const extraHeaders: Record<string, string> = options?.etag ? { etag: options.etag } : {};

  if (acceptEncoding.includes("gzip") && Buffer.byteLength(json, "utf8") > 512) {
    const compressed = gzipSync(Buffer.from(json, "utf8"));
    return new NextResponse(compressed, {
      status,
      headers: {
        "content-type": "application/json; charset=utf-8",
        "content-encoding": "gzip",
        "cache-control": cacheControl,
        vary: "Accept-Encoding",
        ...extraHeaders,
      },
    });
  }

  return new NextResponse(json, {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": cacheControl,
      vary: "Accept-Encoding",
      ...extraHeaders,
    },
  });
}

export function errorResponse(
  message: string,
  status = 400,
  extra: Record<string, unknown> = {}
): NextResponse {
  return NextResponse.json(
    { error: message, ...extra },
    {
      status,
      headers: noStoreHeaders,
    }
  );
}

export async function getAuthUserId(): Promise<string | null> {
  const { userId } = await auth();
  return userId ?? null;
}

export async function requireAuthUser(): Promise<
  { userId: string; errorResponse?: undefined } | { userId?: undefined; errorResponse: NextResponse }
> {
  const { userId } = await auth();
  if (!userId) {
    return {
      errorResponse: errorResponse("unauthorized", 401),
    };
  }
  return { userId };
}
