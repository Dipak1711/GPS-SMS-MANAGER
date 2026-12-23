import { useEffect, type ReactNode } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AppProvider, useApp } from './context/AppContext'
import { Layout } from './components/Layout'
import { startEngine } from './simulation/engine'
import { can, isAdmin } from './services/access'
import type { Permission } from './types'
import { EmptyState } from './components/ui'
import { Lock } from 'lucide-react'
import Login from './pages/Login'
import Dashboard from './pages/Dashboard'
import Devices from './pages/Devices'
import DeviceDetail from './pages/DeviceDetail'
import SendSms from './pages/SendSms'
import Queue from './pages/Queue'
import Conversations from './pages/Conversations'
import Brands from './pages/Brands'
import Models from './pages/Models'
import Commands, { CommandFormPage } from './pages/Commands'
import Gateway from './pages/Gateway'
import Reports from './pages/Reports'
import Users from './pages/Users'
import Activity from './pages/Activity'
import Settings from './pages/Settings'
import DropdownLists from './pages/DropdownLists'
import Profile from './pages/Profile'

function Guard({ admin, perm, children }: { admin?: boolean; perm?: Permission; children: ReactNode }) {
  const { user } = useApp()
  if (!user) return <Navigate to="/login" replace />
  if ((admin && !isAdmin(user)) || (perm && !can(user, perm))) {
    return <EmptyState icon={<Lock />} title="Access restricted" message="Your account does not have permission to view this page. Contact your Super Admin." />
  }
  return <>{children}</>
}

function Shell() {
  const { user } = useApp()
  return user ? <Layout /> : <Navigate to="/login" replace />
}

export default function App() {
  useEffect(() => startEngine(), [])
  return (
    <AppProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route element={<Shell />}>
            <Route index element={<Dashboard />} />
            <Route path="devices" element={<Devices />} />
            <Route path="devices/:id" element={<DeviceDetail />} />
            <Route path="sms/send" element={<Guard perm="sms.send"><SendSms /></Guard>} />
            <Route path="queue" element={<Queue />} />
            <Route path="conversations" element={<Conversations />} />
            <Route path="brands" element={<Guard admin><Brands /></Guard>} />
            <Route path="models" element={<Guard admin><Models /></Guard>} />
            <Route path="commands" element={<Guard admin><Commands /></Guard>} />
            <Route path="commands/new" element={<Guard admin><CommandFormPage mode="new" /></Guard>} />
            <Route path="commands/:id/edit" element={<Guard admin><CommandFormPage mode="edit" /></Guard>} />
            <Route path="commands/:id/copy" element={<Guard admin><CommandFormPage mode="copy" /></Guard>} />
            <Route path="gateway" element={<Guard admin><Gateway /></Guard>} />
            <Route path="reports" element={<Guard perm="reports.view"><Reports /></Guard>} />
            <Route path="users" element={<Guard admin><Users /></Guard>} />
            <Route path="activity" element={<Guard admin><Activity /></Guard>} />
            <Route path="dropdowns" element={<Guard admin><DropdownLists /></Guard>} />
            <Route path="settings" element={<Guard admin><Settings /></Guard>} />
            <Route path="profile" element={<Profile />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AppProvider>
  )
}
