import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  devIndicators: false, // Keep the fixed mobile navigation unobstructed in local previews.
  logging: { incomingRequests: false }, // OAuth codes must not appear in dev request logs.
};

export default nextConfig;
