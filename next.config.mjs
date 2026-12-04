/** @type {import('next').NextConfig} */
const secure = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "same-origin" },
];
const nextConfig = {
  async headers() {
    return [
      {
        source: "/tracker",
        headers: [
          ...secure,
          { key: "Cache-Control", value: "private, max-age=300, stale-while-revalidate=600" },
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
