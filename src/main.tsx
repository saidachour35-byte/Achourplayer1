// Achour Player entry point
import {createRoot} from 'react-dom/client';
import '@fontsource/montserrat/400.css';
import '@fontsource/montserrat/500.css';
import '@fontsource/montserrat/600.css';
import '@fontsource/montserrat/700.css';
import '@fontsource/noto-sans-arabic/400.css';
import '@fontsource/noto-sans-arabic/500.css';
import '@fontsource/noto-sans-arabic/600.css';
import '@fontsource/noto-sans-arabic/700.css';
import App from './App.tsx';
import './index.css';
import { initBootDiagnostics, recordStartupDiag } from './utils/diagnosticService';

initBootDiagnostics();
createRoot(document.getElementById('root')!).render(<App />);
recordStartupDiag('react_app', 'REACT_ROOT_MOUNTED', 'React root mounted directly after native launch screen');
