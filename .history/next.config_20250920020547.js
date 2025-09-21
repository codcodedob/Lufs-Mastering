/** @type {import('next').NextConfig} */
const nextConfig = {
  // Ensure server code loads ffmpeg from node_modules at runtime
  experimental: {
    serverComponentsExternalPackages: ['ffmpeg-static'],
  },
};

module.exports = nextConfig;
