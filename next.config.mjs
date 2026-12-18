/** @type {import('next').NextConfig} */
const isProd = process.env.NODE_ENV === "production";
const secure = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "same-origin" },
];
const nextConfig = {
  async headers() {
    return [
      {
        source: "/tracker.html",
        headers: [
          ...secure,
          {
            key: "Cache-Control",
            value: isProd ? "public, max-age=31536000, immutable" : "private, no-store",
          },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
        ],
      },
      {
        source: "/tracker",
        headers: [
          ...secure,
          { key: "Cache-Control", value: "private, no-store" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
        ],
      },
      {
        source: "/",
        headers: [
          ...secure,
          { key: "Cache-Control", value: "private, no-store" },
          { key: "X-Frame-Options", value: "DENY" },
        ],
      },
    ];
  },
};
export default nextConfig;
