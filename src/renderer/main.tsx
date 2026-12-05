import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { PrintView } from './components/PrintView';
import './index.css';

const isPrintMode = new URLSearchParams(window.location.search).get('print') === '1';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>{isPrintMode ? <PrintView /> : <App />}</React.StrictMode>,
);
