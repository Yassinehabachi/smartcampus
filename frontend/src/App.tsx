import { useState } from 'react';
import { Navigate, NavLink, Outlet, Route, Routes, useNavigate } from 'react-router-dom';
import { Activity, Bot, CalendarCheck, DoorOpen, LayoutDashboard, LogOut, MessageSquare } from 'lucide-react';
import { getSession, setSession, type Session } from '@/lib/api';
import { charliePrefs, useCharliePrefs } from '@/lib/charlie';
import { cn } from '@/lib/utils';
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

function Shell({ session, onLogout }: { session: Session; onLogout: () => void }) {
  const charlie = useCharliePrefs();
  return (
    <div className="grid min-h-screen md:grid-cols-[240px_1fr]">
      <aside className="flex flex-col gap-6 bg-slate-900 p-4 text-slate-300 md:sticky md:top-0 md:h-screen">
        <div className="flex items-center gap-2 px-2 text-lg font-bold text-white">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-primary text-xs">SC</span> SmartCampus
        </div>
        <nav className="flex flex-col gap-1">
          {links.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end}
              className={({ isActive }) => cn('flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium hover:bg-slate-800', isActive && 'bg-primary text-white hover:bg-primary')}>
              <Icon className="h-4 w-4" /> {label}
            </NavLink>
          ))}
        </nav>
        <div className="mt-auto flex items-center gap-3 px-2">
          <div className="grid h-9 w-9 place-items-center rounded-full bg-primary font-semibold text-white">
            {session.username[0].toUpperCase()}
          </div>
          <div className="min-w-0 flex-1 text-sm">
            <div className="truncate font-medium capitalize text-white">{session.username}</div>
            <div className="text-xs text-slate-400">{session.role}</div>
          </div>
          <button
            type="button"
            onClick={() => charliePrefs.set({ enabled: !charlie.enabled })}
            aria-pressed={charlie.enabled}
            title={charlie.enabled ? 'Cacher Charlie' : 'Afficher Charlie'}
            aria-label={charlie.enabled ? 'Cacher Charlie' : 'Afficher Charlie'}
            className={cn('rounded-md p-2 hover:bg-slate-800', charlie.enabled && 'text-white')}>
            <Bot className="h-4 w-4" />
          </button>
          <button onClick={onLogout} title="Se déconnecter" className="rounded-md p-2 hover:bg-slate-800"><LogOut className="h-4 w-4" /></button>
        </div>
      </aside>
      {/* pb-24 keeps the last card clear of the floating companion. */}
      <main className="mx-auto w-full max-w-6xl p-6 pb-24 md:p-10 md:pb-28"><Outlet /></main>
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
