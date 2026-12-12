import { createMDX } from 'fumadocs-mdx/next';
import { dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));

const withMDX = createMDX();

/** @type {import('next').NextConfig} */
const config = {
  reactStrictMode: true,
  output: 'standalone',
  outputFileTracingRoot: __dirname,
  // 秘密と動画の棚をイメージに入れない。Pixabay の API キーは実行環境の環境変数 PIXABAY_API_KEY で渡す
  outputFileTracingExcludes: {
    '*': ['.video-cache/**', '.env', '.env.*'],
  },
};

export default withMDX(config);
