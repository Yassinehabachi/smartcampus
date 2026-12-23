import { FormEvent, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { CalendarCheck, DoorOpen, Users } from 'lucide-react';
import { api, ApiError, type Session } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

/** A small, real-looking fragment of the product, shown inside the dark panel. */
function SchedulePreview() {
  const rows = [
    { slot: '08:30', room: 'Amphithéâtre A', places: '180 places', state: 'Libre' },
    { slot: '10:30', room: 'Salle TP DevOps', places: '30 places', state: 'Réservé' },
    { slot: '14:30', room: 'Laboratoire Réseau', places: '24 places', state: 'Libre' },
  ];
  return (
    <div className="mt-10 w-full max-w-sm rounded-lg bg-white p-4 pb-5 text-[#111111]">
      <div className="flex items-center justify-between">
        <p className="text-[13px] font-semibold">Créneaux du jour</p>
        <span className="text-[11px] font-medium text-[#6b7280]">Aperçu</span>
      </div>
      <ul className="mt-3">
        {rows.map((r) => (
          <li key={r.slot} className="flex items-center gap-3 border-b border-[#e5e7eb] py-3 last:border-b-0 last:pb-0">
            <span className="w-11 shrink-0 text-[13px] font-medium tabular-nums text-[#374151]">{r.slot}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] font-medium">{r.room}</span>
              <span className="flex items-center gap-1 text-[11px] text-[#6b7280]"><Users className="h-3 w-3" /> {r.places}</span>
            </span>
            <span className={
              r.state === 'Libre'
                ? 'rounded-full bg-[#ecfdf5] px-2 py-0.5 text-[11px] font-medium text-[#047857]'
                : 'rounded-full bg-[#f5f5f5] px-2 py-0.5 text-[11px] font-medium text-[#6b7280]'
            }>{r.state}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function Login({ onLogin }: { onLogin: (s: Session) => void }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const m = useMutation({ mutationFn: () => api.login(username, password), onSuccess: onLogin });
  const submit = (e: FormEvent) => { e.preventDefault(); m.mutate(); };
  const err = m.error && ((m.error as ApiError).status === 401 ? 'Identifiants incorrects.' : 'Serveur injoignable.');
  return (
    <div className="grid min-h-screen lg:grid-cols-[1.1fr_1fr]">
      <div className="relative hidden flex-col justify-center overflow-hidden bg-[#101010] p-16 lg:flex">
        <div className="flex items-center gap-2.5 text-white">
          <span className="grid h-7 w-7 place-items-center rounded-md bg-white text-[11px] font-semibold text-[#111111]">SC</span>
          <span className="text-[15px] font-semibold">SmartCampus</span>
        </div>
        <h1 className="mt-10 max-w-md text-[44px] font-semibold leading-[1.05] tracking-[-0.045em] text-white">
          Réservez la bonne salle, au bon moment.
        </h1>
        <p className="mt-4 max-w-sm text-[15px] leading-relaxed text-[#a1a1aa]">
          Amphis, salles TP et laboratoires du campus, en temps réel.
        </p>
        <SchedulePreview />
        <div className="mt-8 flex items-center gap-6 text-[13px] text-[#d4d4d8]">
          <span className="flex items-center gap-1.5"><DoorOpen className="h-3.5 w-3.5" /> Salles du campus</span>
          <span className="flex items-center gap-1.5"><CalendarCheck className="h-3.5 w-3.5" /> Créneaux en direct</span>
        </div>
      </div>

      <div className="grid place-items-center px-5 py-10">
        <div className="w-full max-w-sm">
          <div className="mb-8 flex items-center gap-2.5 lg:hidden">
            <span className="grid h-7 w-7 place-items-center rounded-md bg-primary text-[11px] font-semibold text-primary-foreground">SC</span>
            <span className="text-[15px] font-semibold">SmartCampus</span>
          </div>
          <h2 className="text-[26px] font-semibold leading-8 tracking-display">Connexion</h2>
          <p className="mt-1 text-sm text-muted-foreground">Utilisez votre compte du campus.</p>
          <Card className="mt-6">
            <CardContent className="p-5 md:p-5">
              <form onSubmit={submit} className="grid gap-4">
                <div className="grid gap-1.5">
                  <Label htmlFor="u" className="text-[13px] font-medium text-muted-foreground">Nom d'utilisateur</Label>
                  <Input id="u" value={username} onChange={(e) => setUsername(e.target.value)} autoFocus required />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="p" className="text-[13px] font-medium text-muted-foreground">Mot de passe</Label>
                  <Input id="p" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
                </div>
                {err && <p role="alert" className="rounded-md border border-destructive/20 bg-destructive/5 px-3 py-2 text-[13px] font-medium text-destructive">{err}</p>}
                <Button className="mt-1 w-full" disabled={m.isPending}>{m.isPending ? 'Connexion…' : 'Se connecter'}</Button>
              </form>
            </CardContent>
          </Card>
          <p className="mt-6 text-xs leading-5 text-muted-soft">
            Comptes de démonstration : yassine, mouad, demo. Mot de passe défini par APP_USERS_PASSWORD.
          </p>
        </div>
      </div>
    </div>
  );
}
