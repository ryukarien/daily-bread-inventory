import { Navigate, Outlet } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'

export default function ProtectedRoute({ staffOnly = false, adminOnly = false }) {
  const { user } = useAuth()
  if (!user) return <Navigate to="/login" replace />
  if (staffOnly && user.role !== 'staff') return <Navigate to="/inventory" replace />
  if (adminOnly && user.role !== 'admin') return <Navigate to="/sale" replace />
  return <Outlet />
}
