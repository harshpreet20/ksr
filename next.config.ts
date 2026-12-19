import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Keep pdfjs-dist out of accidental server bundling if ever referenced
  serverExternalPackages: ["pdfjs-dist"],
};

export default nextConfig;
