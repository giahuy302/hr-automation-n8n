import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter, Outlet, Route, Routes } from 'react-router-dom';
import './styles.css';
import Shell from './components/Shell.jsx';
import { ToastProvider } from './components/ui.jsx';
import { MoveProvider } from './components/MoveFlow.jsx';
import { StoreProvider } from './store.jsx';
import { AuthProvider } from './auth.jsx';
import Overview from './pages/Overview.jsx';
import Candidates from './pages/Candidates.jsx';
import CandidateDetail from './pages/CandidateDetail.jsx';
import Jobs from './pages/Jobs.jsx';
import Interviews from './pages/Interviews.jsx';
import Employees from './pages/Employees.jsx';
import OnboardingReview from './pages/OnboardingReview.jsx';
import OnboardingProgress from './pages/OnboardingProgress.jsx';
import Training from './pages/Training.jsx';
import Feedback from './pages/Feedback.jsx';
import SupportActions from './pages/SupportActions.jsx';
import Kpi from './pages/Kpi.jsx';
import Settings from './pages/Settings.jsx';
import { BaoCao, ChonLich, PhanHoiTuan, UngTuyen } from './pages/CongKhai.jsx';
import HoiDap, { HoiDapCongKhai } from './pages/HoiDap.jsx';
import TroLy from './pages/TroLy.jsx';
import TrangChu from './pages/TrangChu.jsx';

// Cổng HR: phải đăng nhập mới tải dữ liệu
const Portal = () => <AuthProvider><StoreProvider><MoveProvider><Outlet /></MoveProvider></StoreProvider></AuthProvider>;

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ToastProvider>
      <HashRouter>
        <Routes>
          <Route index element={<TrangChu />} />
          <Route path="ung-tuyen" element={<UngTuyen />} />
          <Route path="chon-lich" element={<ChonLich />} />
          <Route path="bao-cao" element={<BaoCao />} />
          <Route path="phan-hoi-tuan" element={<PhanHoiTuan />} />
          <Route path="hoi-dap" element={<HoiDapCongKhai />} />
          <Route element={<Portal />}>
            <Route element={<Shell />}>
              <Route path="tong-quan" element={<Overview />} />
              <Route path="ung-vien" element={<Candidates />} />
              <Route path="ung-vien/:id" element={<CandidateDetail />} />
              <Route path="vi-tri" element={<Jobs />} />
              <Route path="lich-phong-van" element={<Interviews />} />
              <Route path="nhan-vien" element={<Employees />} />
              <Route path="tro-ly" element={<TroLy />} />
              <Route path="onboarding" element={<OnboardingReview />} />
              <Route path="onboarding/tien-do" element={<OnboardingProgress />} />
              <Route path="onboarding/dao-tao" element={<Training />} />
              <Route path="onboarding/hoi-dap" element={<HoiDap />} />
              <Route path="phan-hoi" element={<Feedback />} />
              <Route path="viec-ho-tro" element={<SupportActions />} />
              <Route path="kpi" element={<Kpi />} />
              <Route path="cai-dat" element={<Settings />} />
              <Route path="*" element={<Overview />} />
            </Route>
          </Route>
        </Routes>
      </HashRouter>
    </ToastProvider>
  </StrictMode>,
);
