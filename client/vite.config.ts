import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

// mode 'single' → 모든 JS/CSS/데이터를 하나의 HTML로 인라인(DEMO MODE, 오프라인·아티팩트용)
// 기본 모드 → 서버(FastAPI)가 /client/dist 를 정적 서빙하는 온라인 클라이언트
export default defineConfig(({ mode }) => ({
  plugins: mode === 'single' ? [react(), viteSingleFile()] : [react()],
  base: './',
  define: {
    __BUILD_MODE__: JSON.stringify(mode === 'single' ? 'single' : 'server'),
    __BUILD_TIME__: JSON.stringify(new Date().toISOString()),
  },
  build: {
    outDir: mode === 'single' ? 'dist-single' : 'dist',
    chunkSizeWarningLimit: 4000,
    assetsInlineLimit: mode === 'single' ? 100000000 : 4096,
  },
  server: { proxy: { '/api': 'http://127.0.0.1:8000', '/ws': { target: 'ws://127.0.0.1:8000', ws: true } } },
  test: { environment: 'node', include: ['tests/**/*.test.ts'] },
}));
