import './ui/styles.css';
import { GameApp } from './engine/GameApp';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
const uiRoot = document.getElementById('ui-root');

if (!canvas || !uiRoot) {
  throw new Error('Không tìm thấy #game-canvas hoặc #ui-root để khởi chạy Chuyến Xe 23:30.');
}

// Register Service Worker ONLY in production so Vite HMR never hits stale caches
if ('serviceWorker' in navigator) {
  if (import.meta.env.PROD) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {
        // Non-fatal in private browsing or unsupported schemes
      });
    });
  } else {
    navigator.serviceWorker.getRegistrations().then((regs) => {
      for (const r of regs) void r.unregister();
    });
  }
}

new GameApp(canvas, uiRoot);
