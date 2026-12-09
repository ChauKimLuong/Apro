import { createRoot } from 'react-dom/client';
import { App } from './App';
import { mountWorkspaceBridge } from './workspace-bridge';
import './styles.css';
import './workspace-theme.css';

const root = document.getElementById('root')!;
mountWorkspaceBridge(root);
createRoot(root).render(<App />);
