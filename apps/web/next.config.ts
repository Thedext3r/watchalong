import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The shared protocol package ships TypeScript source.
  transpilePackages: ["@watchalong/shared"],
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
