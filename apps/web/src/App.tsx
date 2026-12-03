import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { DisplayPage } from './pages/DisplayPage.js';
import { AdminPage } from './pages/AdminPage.js';
import { BankPage } from './pages/BankPage.js';
import { PlayPage } from './pages/PlayPage.js';
import { PolicePage } from './pages/PolicePage.js';
import { APP_BASE_PATH } from './basePath.js';

export const App: React.FC = () => {
  return (
    <BrowserRouter basename={APP_BASE_PATH || undefined}>
      <Routes>
        <Route path="/display" element={<DisplayPage />} />
        <Route path="/admin" element={<AdminPage />} />
        <Route path="/bank" element={<BankPage />} />
        <Route path="/police" element={<PolicePage />} />
        <Route path="/play" element={<PlayPage />} />
        <Route path="*" element={<Navigate to="/display" replace />} />
      </Routes>
    </BrowserRouter>
  );
};
