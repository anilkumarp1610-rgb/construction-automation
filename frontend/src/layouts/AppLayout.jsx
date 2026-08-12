import { useEffect, useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { LayoutDashboard, FolderKanban, FileText, Calculator, BarChart3, Database, LogOut, Building2, Users as UsersIcon, Sun, Moon, Menu } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAuth } from '@/context/AuthContext';
import { useTheme } from '@/context/ThemeContext';

const navItems = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/projects', label: 'Projects', icon: FolderKanban },
  { to: '/specifications', label: 'Specifications', icon: FileText },
  { to: '/rate-analysis', label: 'Rate Analysis', icon: Calculator },
  { to: '/analytics', label: 'Analytics', icon: BarChart3 },
  { to: '/reference-data', label: 'Reference Data', icon: Database }
];

// Bootstrap's `md` breakpoint — sidebar auto-collapses to an overlay drawer below this width.
const MOBILE_BREAKPOINT = 768;

function useIsMobile() {
  const [isMobile, setIsMobile] = useState(() => window.innerWidth < MOBILE_BREAKPOINT);
  useEffect(() => {
    function onResize() {
      setIsMobile(window.innerWidth < MOBILE_BREAKPOINT);
    }
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  return isMobile;
}

export default function AppLayout() {
  const { user, isAdmin, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const isMobile = useIsMobile();
  const [userMenuOpen, setUserMenuOpen] = useState(false);

  // Desktop and mobile keep separate manual-toggle preferences — a user pinning the
  // sidebar open on desktop shouldn't defeat the auto-collapse the next time they load
  // this on a phone. With no stored preference yet, mobile defaults collapsed (drawer)
  // and desktop defaults open, matching Bootstrap's `md` collapse behavior.
  const storageKey = isMobile ? 'specrate_sidebar_open_mobile' : 'specrate_sidebar_open_desktop';
  const [sidebarOpen, setSidebarOpen] = useState(() => {
    const stored = localStorage.getItem(storageKey);
    if (stored !== null) return stored === 'true';
    return !isMobile;
  });

  useEffect(() => {
    const stored = localStorage.getItem(storageKey);
    setSidebarOpen(stored !== null ? stored === 'true' : !isMobile);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isMobile]);

  useEffect(() => {
    localStorage.setItem(storageKey, String(sidebarOpen));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sidebarOpen, storageKey]);

  function handleLogout() {
    logout();
    navigate('/login');
  }

  function handleNavClick() {
    if (isMobile) setSidebarOpen(false);
  }

  const items = isAdmin ? [...navItems, { to: '/users', label: 'Users', icon: UsersIcon }] : navItems;

  return (
    <div className="flex min-h-screen bg-background">
      {isMobile && sidebarOpen && (
        <div className="fixed inset-0 z-30 bg-black/50" onClick={() => setSidebarOpen(false)} />
      )}

      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-40 flex w-56 flex-col border-r border-border bg-card px-3 py-4 transition-transform duration-200',
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        )}
      >
        <div className="mb-6 flex items-center gap-2 px-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-md bg-primary/15 text-primary">
            <Building2 className="h-4 w-4" />
          </div>
          <span className="text-sm font-bold tracking-wide text-primary">SPECRATE AI</span>
        </div>
        <nav className="flex flex-col gap-1">
          {items.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              onClick={handleNavClick}
              className={({ isActive }) =>
                cn(
                  'flex items-center gap-2 rounded-md px-3 py-2 text-sm text-muted-foreground hover:bg-secondary hover:text-foreground',
                  isActive && 'bg-primary/15 text-primary'
                )
              }
            >
              <Icon className="h-4 w-4" />
              {label}
            </NavLink>
          ))}
        </nav>
      </aside>

      <main className={cn('flex flex-1 flex-col overflow-y-auto transition-[margin] duration-200', !isMobile && sidebarOpen ? 'ml-56' : 'ml-0')}>
        <header className="relative z-50 flex items-center justify-between border-b border-border bg-background px-6 py-3">
          <button
            onClick={() => setSidebarOpen((o) => !o)}
            title={sidebarOpen ? 'Hide navigation' : 'Show navigation'}
            className="rounded-md p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground"
          >
            <Menu className="h-4 w-4" />
          </button>
          <div className="flex items-center gap-2">
            <button
              onClick={toggleTheme}
              title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              className="rounded-md p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            <div className="relative">
              <button
                onClick={() => setUserMenuOpen((o) => !o)}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-secondary text-xs font-semibold text-foreground hover:ring-2 hover:ring-primary/40"
                title={user?.user_name || 'User'}
              >
                {user?.user_name?.[0]?.toUpperCase() || 'U'}
              </button>
              {userMenuOpen && (
                <>
                  <div className="fixed inset-0 z-10" onClick={() => setUserMenuOpen(false)} />
                  <div className="absolute right-0 top-full z-20 mt-2 w-56 rounded-md border border-border bg-card p-1 shadow-lg">
                    <div className="flex flex-col gap-0.5 px-3 py-2">
                      <span className="text-sm font-medium">{user?.user_name || 'User'}</span>
                      <span className="text-xs text-muted-foreground">{user?.email}</span>
                    </div>
                    <div className="my-1 border-t border-border" />
                    <button
                      onClick={handleLogout}
                      className="flex w-full items-center gap-2 rounded-sm px-3 py-1.5 text-left text-sm text-destructive hover:bg-destructive/10"
                    >
                      <LogOut className="h-4 w-4" />
                      Logout
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </header>
        <div className="flex-1 p-6">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
