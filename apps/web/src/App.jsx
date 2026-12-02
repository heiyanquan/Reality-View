import { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import TopNav from './components/TopNav.jsx';

const RealityViewPage = lazy(() => import('./pages/RealityViewPage.jsx'));
const Gta6Page = lazy(() => import('./pages/Gta6Page.jsx'));
const AboutPage = lazy(() => import('./pages/AboutPage.jsx'));

function PageFallback() {
  return <div className="page-loading">正在加载页面…</div>;
}

export default function App() {
  return (
    <BrowserRouter>
      <TopNav />
      <Suspense fallback={<PageFallback />}>
        <Routes>
          <Route path="/" element={<RealityViewPage />} />
          <Route path="/gta6" element={<Gta6Page />} />
          <Route path="/about" element={<AboutPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}
