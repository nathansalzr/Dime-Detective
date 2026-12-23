import { defineConfig, mergeConfig } from 'vite';
import base from './vite.config.js';

// The normal client, pointed at the demo API (server/scripts/demo.js).
// Open http://127.0.0.1:5273, not localhost: browsers share cookies across ports, so on
// localhost the demo could log you out of your normal dev session.
export default mergeConfig(
  base,
  defineConfig({
    // The demo is there to show the app, so it starts with Motion on. Anything chosen in the
    // app after that is kept. The real app follows the device.
    plugins: [
      {
        name: 'demo-motion',
        transformIndexHtml: () => [
          {
            tag: 'script',
            injectTo: 'head-prepend',
            children: "try { localStorage['dime-detective:motion'] ??= 'on' } catch {}",
          },
        ],
      },
    ],
    server: {
      host: '127.0.0.1',
      port: 5273,
      strictPort: true,
      proxy: { '/api': 'http://127.0.0.1:5055' },
    },
  }),
);
