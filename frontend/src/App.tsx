import { useState } from 'react';
import { Navigate, NavLink, Outlet, Route, Routes, useNavigate } from 'react-router-dom';
import { Activity, Bot, CalendarCheck, DoorOpen, LayoutDashboard, LogOut, MessageSquare } from 'lucide-react';
import { getSession, setSession, type Session } from '@/lib/api';
import { charliePrefs, useCharliePrefs } from '@/lib/charlie';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import Login from '@/pages/Login';
import Dashboard from '@/pages/Dashboard';
import Rooms from '@/pages/Rooms';
import Reservations from '@/pages/Reservations';
import Assistant from '@/pages/Assistant';
import System from '@/pages/System';
import { Charlie } from '@/components/charlie/Charlie';

const links = [
  { to: '/', label: 'Tableau de bord', icon: LayoutDashboard, end: true },
  { to: '/rooms', label: 'Salles', icon: DoorOpen, end: false },
  { to: '/reservations', label: 'Réservations', icon: CalendarCheck, end: false },
  { to: '/assistant', label: 'Assistant', icon: MessageSquare, end: false },
  { to: '/system', label: 'Système', icon: Activity, end: false },
];

const navItem = 'flex items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground';
const navItemActive = 'bg-secondary text-foreground';

function Wordmark() {
  return (
    <div className="flex items-center gap-2.5">
      <span className="grid h-7 w-7 place-items-center rounded-md bg-primary text-[11px] font-semibold text-primary-foreground">SC</span>
      <span className="text-[15px] font-semibold tracking-[-0.01em]">SmartCampus</span>
    </div>
  );
}

function Shell({ session, onLogout }: { session: Session; onLogout: () => void }) {
  const charlie = useCharliePrefs();
  const toggleCharlie = () => charliePrefs.set({ enabled: !charlie.enabled });
  const charlieLabel = charlie.enabled ? 'Cacher Charlie' : 'Afficher Charlie';

  return (
    <div className="min-h-screen md:grid md:grid-cols-[248px_1fr]">
      {/* Desktop rail: white surface, one hairline, no shadow. */}
      <aside className="hidden flex-col gap-6 border-r border-border bg-card p-4 md:sticky md:top-0 md:flex md:h-screen">
        <div className="px-2 py-1"><Wordmark /></div>
        <nav className="flex flex-col gap-0.5" aria-label="Navigation principale">
          {links.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end}
              className={({ isActive }) => cn(navItem, isActive && navItemActive)}>
              <Icon className="h-4 w-4 shrink-0" /> {label}
            </NavLink>
          ))}
        </nav>
        <div className="mt-auto flex items-center gap-2 border-t border-border pt-4">
          <div className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-secondary text-[13px] font-medium">
            {session.username[0].toUpperCase()}
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-[13px] font-medium capitalize">{session.username}</div>
            <div className="text-xs text-muted-foreground">{session.role}</div>
          </div>
          <Button variant="ghost" size="icon" onClick={toggleCharlie} aria-pressed={charlie.enabled}
            title={charlieLabel} aria-label={charlieLabel} className={cn(charlie.enabled && 'text-foreground')}>
            <Bot className="h-4 w-4" />
          </Button>
          <Button variant="ghost" size="icon" onClick={onLogout} title="Se déconnecter" aria-label="Se déconnecter">
            <LogOut className="h-4 w-4" />
          </Button>
        </div>
      </aside>

      {/* Mobile: one bar, the same five destinations as a scrollable pill row. */}
      <header className="sticky top-0 z-20 border-b border-border bg-card md:hidden">
        <div className="flex items-center justify-between px-4 py-3">
          <Wordmark />
          <div className="flex items-center gap-1">
            <Button variant="ghost" size="icon" onClick={toggleCharlie} aria-pressed={charlie.enabled}
              title={charlieLabel} aria-label={charlieLabel} className={cn(charlie.enabled && 'text-foreground')}>
              <Bot className="h-4 w-4" />
            </Button>
            <Button variant="ghost" size="icon" onClick={onLogout} title="Se déconnecter" aria-label="Se déconnecter">
              <LogOut className="h-4 w-4" />
            </Button>
          </div>
        </div>
        <nav className="-mx-px flex gap-1 overflow-x-auto px-3 pb-2 [scrollbar-width:none]" aria-label="Navigation principale">
          {links.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end}
              className={({ isActive }) => cn(
                'flex shrink-0 items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[13px] font-medium text-muted-foreground transition-colors',
                isActive && 'bg-secondary text-foreground',
              )}>
              <Icon className="h-3.5 w-3.5 shrink-0" /> {label}
            </NavLink>
          ))}
        </nav>
      </header>

      {/* pb-24 keeps the last card clear of the floating companion. */}
      <main className="mx-auto w-full max-w-6xl px-5 pb-24 pt-7 md:px-10 md:pb-28 md:pt-10"><Outlet /></main>
      <Charlie />
    </div>
  );
}

export default function App() {
  const [session, setSess] = useState<Session | null>(getSession());
  const navigate = useNavigate();
  const login = (s: Session) => { setSession(s); setSess(s); navigate('/'); };
  const logout = () => { setSession(null); setSess(null); navigate('/login'); };

  if (!session) {
    return (
      <Routes>
        <Route path="/login" element={<Login onLogin={login} />} />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    );
  }
  return (
    <Routes>
      <Route element={<Shell session={session} onLogout={logout} />}>
        <Route index element={<Dashboard session={session} />} />
        <Route path="rooms" element={<Rooms />} />
        <Route path="reservations" element={<Reservations session={session} />} />
        <Route path="assistant" element={<Assistant />} />
        <Route path="system" element={<System />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
      <Route path="/login" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
