import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  basePath: process.env.PUBLIC_BASE_PATH || undefined,
  env: { NEXT_PUBLIC_BASE_PATH: process.env.PUBLIC_BASE_PATH ?? "" },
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
