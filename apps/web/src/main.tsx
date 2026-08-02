import React from 'react'; import {createRoot} from 'react-dom/client'; import './style.css';
function App(){return <main><h1>Axiom</h1><p>AI-powered operations for growing businesses.</p><button>Get started</button></main>} createRoot(document.getElementById('root')!).render(<App/>);
