/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  transpilePackages: ["maplibre-gl"],
  async rewrites() {
    const backendUrl = (
      process.env.BACKEND_URL ||
      process.env.NEXT_PUBLIC_API_URL ||
      (process.env.NODE_ENV === "development" ? "http://127.0.0.1:8000" : "")
    ).replace(/\/$/, "");

    if (!backendUrl) {
      return [];
    }

    const apiBase = backendUrl.endsWith("/api/v1")
      ? backendUrl
      : `${backendUrl}/api/v1`;

    return [
      {
        source: "/api/v1/:path*",
        destination: `${apiBase}/:path*`,
      },
    ];
  },
};

module.exports = nextConfig;
