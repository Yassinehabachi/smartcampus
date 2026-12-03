import { FormEvent, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { api, ApiError, type Session } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

export default function Login({ onLogin }: { onLogin: (s: Session) => void }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const m = useMutation({ mutationFn: () => api.login(username, password), onSuccess: onLogin });
  const submit = (e: FormEvent) => { e.preventDefault(); m.mutate(); };
  const err = m.error && ((m.error as ApiError).status === 401 ? 'Identifiants incorrects.' : 'Serveur injoignable.');
  return (
    <div className="grid min-h-screen lg:grid-cols-[1.2fr_1fr]">
      <div className="hidden flex-col justify-center bg-gradient-to-br from-indigo-900 to-violet-600 p-16 text-white lg:flex">
        <h1 className="text-5xl font-bold leading-tight">Réservez la bonne salle,<br />au bon moment.</h1>
        <p className="mt-4 text-lg text-white/80">Amphis, salles TP et laboratoires du campus, en temps réel.</p>
      </div>
      <div className="grid place-items-center p-6">
        <Card className="w-full max-w-sm">
          <CardHeader>
            <div className="mb-2 flex items-center gap-2 font-bold">
              <span className="grid h-8 w-8 place-items-center rounded-lg bg-primary text-xs text-white">SC</span> SmartCampus
            </div>
            <CardTitle className="text-2xl">Connexion</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={submit} className="grid gap-4">
              <div className="grid gap-2"><Label htmlFor="u">Nom d'utilisateur</Label>
                <Input id="u" value={username} onChange={(e) => setUsername(e.target.value)} autoFocus required /></div>
              <div className="grid gap-2"><Label htmlFor="p">Mot de passe</Label>
                <Input id="p" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required /></div>
              {err && <p className="rounded-md bg-destructive/10 p-2 text-sm text-destructive">{err}</p>}
              <Button disabled={m.isPending}>{m.isPending ? 'Connexion…' : 'Se connecter'}</Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
