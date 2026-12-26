import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';

window.addEventListener('error', (e) => { const m = document.getElementById('bootmsg'); if (m) m.textContent = `기동 오류: ${e.message}`; });
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
