import { Home, History, Users, Settings, UserPlus } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, Outlet, useLocation, useNavigate } from "react-router-dom";

const navItems = [
  { to: "/dashboard", base: "/dashboard", label: "Home", icon: Home },
  { to: "/history/all", base: "/history", label: "History", icon: History },
  { to: "/caregivers/all", base: "/caregivers", label: "Caregivers", icon: Users },
  { to: "/join", base: "/join", label: "Join", icon: UserPlus },
  { to: "/settings", base: "/settings", label: "Settings", icon: Settings },
];

export function AppShell() {
  const [offline, setOffline] = useState(!navigator.onLine);
  const [time, setTime] = useState(new Date());
  
  const nav = useNavigate();
  const location = useLocation();
  const [touchStart, setTouchStart] = useState<{ x: number, y: number } | null>(null);
  const [touchEnd, setTouchEnd] = useState<{ x: number, y: number } | null>(null);
  const minSwipeDistance = 60;

  useEffect(() => {
    const onOnline = () => setOffline(false);
    const onOffline = () => setOffline(true);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  useEffect(() => {
    const timer = setInterval(() => setTime(new Date()), 60000);
    return () => clearInterval(timer);
  }, []);

  const onTouchStart = (e: React.TouchEvent) => {
    setTouchEnd(null);
    setTouchStart({ x: e.targetTouches[0].clientX, y: e.targetTouches[0].clientY });
  };

  const onTouchMove = (e: React.TouchEvent) => {
    setTouchEnd({ x: e.targetTouches[0].clientX, y: e.targetTouches[0].clientY });
  };

  const onTouchEnd = () => {
    if (!touchStart || !touchEnd) return;
    
    const distanceX = touchStart.x - touchEnd.x;
    const distanceY = touchStart.y - touchEnd.y;
    
    // Ignore swipe if it's more vertical than horizontal (scrolling)
    if (Math.abs(distanceY) * 2 > Math.abs(distanceX)) return;

    const isLeftSwipe = distanceX > minSwipeDistance;
    const isRightSwipe = distanceX < -minSwipeDistance;

    if (isLeftSwipe || isRightSwipe) {
      const currentIndex = navItems.findIndex(item => location.pathname.startsWith(item.base));
      if (currentIndex !== -1) {
        if (isLeftSwipe && currentIndex < navItems.length - 1) {
          nav(navItems[currentIndex + 1].to);
        } else if (isRightSwipe && currentIndex > 0) {
          nav(navItems[currentIndex - 1].to);
        }
      }
    }
  };

  return (
    <div className="app-shell" onTouchStart={onTouchStart} onTouchMove={onTouchMove} onTouchEnd={onTouchEnd}>
      {/* Status bar simulation */}
      <div className="status-bar">
        <span className="status-bar-time">
          {time.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
        </span>
        <div className="status-bar-icons">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor">
            <path d="M1 9l2 2c4.97-4.97 13.03-4.97 18 0l2-2C16.93 2.93 7.08 2.93 1 9zm8 8l3 3 3-3c-1.65-1.66-4.34-1.66-6 0zm-4-4l2 2c2.76-2.76 7.24-2.76 10 0l2-2C15.14 9.14 8.87 9.14 5 13z" />
          </svg>
          <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor">
            <path d="M15.67 4H14V2h-4v2H8.33C7.6 4 7 4.6 7 5.33v15.33C7 21.4 7.6 22 8.33 22h7.33c.74 0 1.34-.6 1.34-1.33V5.33C17 4.6 16.4 4 15.67 4z" />
          </svg>
        </div>
      </div>

      {/* Offline banner */}
      {offline && (
        <div className="offline-banner">
          You're offline — changes will sync when reconnected.
        </div>
      )}

      {/* Header */}
      <header className="app-header">
        <Link to="/dashboard" className="app-header-logo" style={{ display: 'flex', alignItems: 'center', gap: '10px', textDecoration: 'none' }}>
          <img src="/logo.jpg" alt="Medi Track Logo" style={{ width: '36px', height: '36px', objectFit: 'contain', flexShrink: 0, borderRadius: '8px' }} />
          <h1 style={{ fontSize: '22px', fontWeight: 800, color: '#0f172a', margin: 0, letterSpacing: '-0.5px' }}>Medi Track</h1>
        </Link>
      </header>

      {/* Scrollable main content */}
      <main className="app-main">
        <div className="page-enter" key={location.pathname}>
          <Outlet />
        </div>
      </main>

      {/* Bottom navigation — inside the flex container */}
      <nav className="app-nav">
        {navItems.map((item) => {
          const isActive = location.pathname.startsWith(item.base);
          return (
            <Link
              key={item.to}
              to={item.to}
              className={`app-nav-item ${isActive ? "app-nav-item-active" : ""}`}
            >
              <item.icon size={20} />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
