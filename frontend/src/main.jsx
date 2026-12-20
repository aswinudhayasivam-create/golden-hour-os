import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import './index.css';

// The app mounts itself, exactly as the shipped bundle did, so the built output is a drop-in
// replacement for public/team.
createRoot(document.getElementById('root')).render(<App />);
