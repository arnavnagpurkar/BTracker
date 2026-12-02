import { auth } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";

export const noStoreHeaders = {
  "cache-control": "no-store",
} as const;

export function jsonResponse<T>(data: T, status = 200): NextResponse {
  return NextResponse.json(data, {
    status,
    headers: noStoreHeaders,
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
