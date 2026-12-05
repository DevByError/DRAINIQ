// The browser always talks to the same origin (/api/...). Next forwards that to the
// FastAPI service, so there is no CORS to configure and one public URL to deploy.
const backend = process.env.BACKEND_URL || "http://localhost:8000";

/** @type {import('next').NextConfig} */
const nextConfig = {
  output: "standalone",
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${backend}/api/:path*` }];
  },
};
export default nextConfig;
