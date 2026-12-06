import Link from "next/link";
import { SignUp, ClerkLoaded } from "@clerk/nextjs";

export default function Page() {
  return (
    <div
      style={{
        minHeight: "100vh",
        display: "grid",
        placeItems: "center",
        padding: 16,
        background:
          "radial-gradient(900px 500px at 10% -10%, rgba(167,139,250,.18), transparent 60%), radial-gradient(800px 500px at 100% 0%, rgba(76,201,240,.12), transparent 60%), #0e1218",
      }}
    >
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 14 }}>
        <SignUp signInUrl="/sign-in" />
        <ClerkLoaded>
          <p style={{ margin: 0, fontSize: 13.5, color: "#94a3b8" }}>
            Already have an account?{" "}
            <Link
              href="/sign-in"
              style={{ color: "#a78bfa", fontWeight: 600, textDecoration: "none" }}
            >
              Sign in
            </Link>
          </p>
        </ClerkLoaded>
      </div>
    </div>
  );
}
