import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwind from '@tailwindcss/vite';
import { tanstackRouter } from '@tanstack/router-plugin/vite';
import { fileURLToPath } from 'node:url';
export default defineConfig({
    resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
    plugins: [tanstackRouter({ target: 'react', autoCodeSplitting: true }), react(), tailwind()],
    server: {
        // Keep the browser Host. The string form sets changeOrigin, which rewrites Host to :4317, so Origin no longer matches and the API rejects the write.
        proxy: { '/api': { target: 'http://127.0.0.1:4317', changeOrigin: false } },
    },
});
