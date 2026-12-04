import { FormEvent, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Search, Trash2, Users } from 'lucide-react';
import { api } from '@/lib/api';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';

const kind = (c: number) => (c >= 100 ? 'Amphithéâtre' : c >= 30 ? 'Salle TP' : 'Laboratoire');

export default function Rooms() {
  const qc = useQueryClient();
  const rooms = useQuery({ queryKey: ['rooms'], queryFn: api.rooms });
  const [q, setQ] = useState('');
  const [name, setName] = useState('');
  const [capacity, setCapacity] = useState('30');
  const done = () => qc.invalidateQueries({ queryKey: ['rooms'] });
  const add = useMutation({ mutationFn: () => api.addRoom({ name, capacity: Number(capacity) }), onSuccess: () => { setName(''); done(); } });
  const del = useMutation({ mutationFn: (id: number) => api.deleteRoom(id), onSuccess: () => { done(); qc.invalidateQueries({ queryKey: ['reservations'] }); } });
  const shown = (rooms.data ?? []).filter((r) => r.name.toLowerCase().includes(q.toLowerCase()));
  const submit = (e: FormEvent) => { e.preventDefault(); add.mutate(); };
  return (
    <div className="grid gap-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="text-2xl font-bold">Salles</h1><p className="text-muted-foreground">{rooms.data?.length ?? 0} salles sur le campus</p></div>
        <div className="relative w-64"><Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
          <Input className="pl-9" placeholder="Rechercher une salle…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      </header>
      {rooms.isLoading && <p className="text-muted-foreground">Chargement…</p>}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {shown.map((r) => (
          <Card key={r.id}><CardContent className="p-6">
            <Badge>{kind(r.capacity)}</Badge>
            <h3 className="mt-3 text-lg font-semibold">{r.name}</h3>
            <p className="mt-1 flex items-center gap-1 text-sm text-muted-foreground"><Users className="h-4 w-4" /> {r.capacity} places</p>
            <Button variant="destructive" size="sm" className="mt-3 -ml-3"
              onClick={() => window.confirm(`Supprimer « ${r.name} » ?`) && del.mutate(r.id)}><Trash2 className="h-4 w-4" /> Supprimer</Button>
          </CardContent></Card>))}
      </section>
      <Card>
        <CardHeader><CardTitle>Ajouter une salle</CardTitle></CardHeader>
        <CardContent>
          <form onSubmit={submit} className="flex flex-wrap gap-3">
            <Input className="min-w-56 flex-1" placeholder="Nom de la salle" value={name} onChange={(e) => setName(e.target.value)} required />
            <Input className="w-28" type="number" min={1} value={capacity} onChange={(e) => setCapacity(e.target.value)} required />
            <Button disabled={add.isPending}>Ajouter</Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
