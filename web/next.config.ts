import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  basePath: process.env.PUBLIC_BASE_PATH || undefined,
  allowedDevOrigins: process.env.DEV_ORIGINS?.split(",").filter(Boolean),
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
