/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Workspace packages ship raw TypeScript ESM; Next must transpile them.
  transpilePackages: ["@mtg/shared", "@mtg/catalog"],
};

export default nextConfig;
