import adapterCloudflare from '@sveltejs/adapter-cloudflare';
import adapterVercel from '@sveltejs/adapter-vercel';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';

const useVercel = process.env.VERCEL === '1'
  || Boolean(process.env.VERCEL_ENV)
  || process.env.DEPLOY_TARGET === 'vercel';

const config = {
  preprocess: vitePreprocess(),
  kit: {
    csrf: {
      trustedOrigins: ['https://drugstore-ly.devkub.com']
    },
    adapter: useVercel
      ? adapterVercel({ runtime: 'nodejs22.x' })
      : adapterCloudflare()
  }
};

export default config;
