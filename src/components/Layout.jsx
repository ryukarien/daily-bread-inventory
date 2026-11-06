import { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { Bell, ClipboardList, Gauge, LogOut, Menu, PackageCheck, ShoppingBasket, Tags, X } from 'lucide-react'
import { useAuth } from '../hooks/useAuth'
import { getUnreadMenuActivity, markMenuActivityRead } from '../services/localDb'
import { isSupabaseConfigured } from '../services/supabaseClient'

export default function Layout() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [menuOpen, setMenuOpen] = useState(false)
  const [notifications, setNotifications] = useState([])
  const [notificationError, setNotificationError] = useState('')
  const linkClass = ({ isActive }) => `nav-link ${isActive ? 'nav-link-active' : ''}`

  useEffect(() => {
    if (user?.role !== 'staff') return undefined
    let active = true
    async function refreshNotifications() {
      try {
        const unread = await getUnreadMenuActivity(user.id)
        if (active) {
          setNotifications(unread)
          setNotificationError('')
        }
      } catch (error) {
        if (active) setNotificationError(error.message || 'Could not load menu updates.')
      }
    }
    refreshNotifications()
    const timer = window.setInterval(refreshNotifications, 3000)
    return () => {
      active = false
      window.clearInterval(timer)
    }
  }, [user])

  useEffect(() => {
    setMenuOpen(false)
  }, [location.pathname])

  async function signOut() {
    setMenuOpen(false)
    try {
      await logout()
    } catch (error) {
      setNotificationError(error.message || 'Could not fully sign out of the shared database.')
    }
    navigate('/login')
  }

  async function dismissNotification(id) {
    try {
      await markMenuActivityRead(id, user.id)
      setNotifications((items) => items.filter((item) => item.id !== id))
    } catch (error) {
      setNotificationError(error.message || 'Could not dismiss this menu update.')
    }
  }

  return (
    <div className="min-h-screen">
      <header className="site-header">
        <div className="header-inner">
          <NavLink to={user?.role === 'admin' ? '/admin' : '/sale'} className="brand-link" aria-label="Daily Bread home">
            <img className="header-logo" src="./logo.svg" alt="Daily Bread toast mascot and DB logo" />
          </NavLink>
          <div className={`header-controls ${menuOpen ? 'header-controls-open' : ''}`}>
            <nav id="primary-navigation" className="main-nav" aria-label="Main menu">
              {user?.role === 'admin' && <>
                <NavLink to="/admin" className={linkClass}><Gauge size={19} /> Admin view</NavLink>
                <NavLink to="/report" className={linkClass}><ClipboardList size={19} /> Daily report</NavLink>
              </>}
              {user?.role === 'staff' && <>
                <NavLink to="/sale" className={linkClass}><ShoppingBasket size={19} /> New sale</NavLink>
                <NavLink to="/day" className={linkClass}><PackageCheck size={19} /> Open / close day</NavLink>
                <NavLink to="/report" className={linkClass}><ClipboardList size={19} /> Daily report</NavLink>
              </>}
              <NavLink to="/inventory" className={linkClass}><Tags size={19} /> {user?.role === 'admin' ? 'Menu items & stock' : 'Prices and stock'}</NavLink>
            </nav>
            <div className="user-tools">
              <span className="role-pill">{user?.role === 'admin' ? 'Admin' : 'Staff'}</span>
              <button type="button" className="logout-button" onClick={signOut}><LogOut size={18} /><span>Log out</span></button>
            </div>
          </div>
          <button
            type="button"
            className="menu-toggle"
            aria-label={menuOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={menuOpen}
            aria-controls="primary-navigation"
            onClick={() => setMenuOpen((isOpen) => !isOpen)}
          >
            {menuOpen ? <X size={23} /> : <Menu size={23} />}
          </button>
        </div>
      </header>
      <main className="page-shell">
        {!isSupabaseConfigured && <div className="info-banner local-storage-warning" role="status">Local device mode: data entered here does not sync to another device. Configure Supabase to share sales and stock.</div>}
        {notificationError && <div className="error-banner" role="alert">{notificationError}</div>}
        {notifications.length > 0 && <section className="menu-notifications" aria-label="Menu updates">
          <div className="menu-notifications-heading"><Bell size={18} /><strong>Menu updates</strong><span>{notifications.length} new</span></div>
          {notifications.map((notice) => <div className="menu-notification" key={notice.id}>
            <span>{notice.message}</span>
            <button type="button" className="text-button" onClick={() => dismissNotification(notice.id)}>Got it</button>
          </div>)}
        </section>}
        <Outlet />
      </main>
      <footer className="site-footer">Daily Bread · Shop sales &amp; stock</footer>
    </div>
  )
}
