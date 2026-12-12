/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  output: 'export',          // static site → hosted on an S3 website bucket
  images: { unoptimized: true },
  trailingSlash: true,
};

module.exports = nextConfig;
