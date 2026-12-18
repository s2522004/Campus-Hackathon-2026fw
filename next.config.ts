import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  logging: { incomingRequests: false }, // OAuth codes must not appear in dev request logs.
};

export default nextConfig;
