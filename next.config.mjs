/** @type {import('next').NextConfig} */
const nextConfig = {
  // Standalone output for Linux/Docker deployments; skip symlink tracing on Windows dev machines
  ...(process.platform !== 'win32' || process.env.NEXT_STANDALONE === '1'
    ? { output: 'standalone' }
    : {}),
  serverExternalPackages: ['@prisma/client', 'bcryptjs', 'pptxgenjs', 'pdf-lib'],
};

export default nextConfig;
