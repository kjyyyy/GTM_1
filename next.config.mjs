/** @type {import('next').NextConfig} */
const nextConfig = {
  transpilePackages: ["@signal-engine/core", "@signal-engine/connectors"],
  // We lint via the root ESLint config in CI (`pnpm lint`); skip Next's own
  // lint pass during `next build` to avoid a duplicate/conflicting run.
  eslint: { ignoreDuringBuilds: true },
};

export default nextConfig;
