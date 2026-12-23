import { FormEvent, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Search, Trash2, Users } from 'lucide-react';
import { api } from '@/lib/api';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { PageHeader } from '@/components/ui/page-header';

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
      <PageHeader
        title="Salles"
        description={`${rooms.data?.length ?? 0} salles sur le campus, amphithéâtres, salles TP et laboratoires.`}
        actions={
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-soft" />
            <Input className="pl-9" placeholder="Rechercher une salle…" aria-label="Rechercher une salle"
              value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
        }
      />
      {rooms.isLoading && <p className="text-sm text-muted-foreground">Chargement…</p>}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {shown.map((r) => (
          <Card key={r.id}><CardContent className="p-5">
            <div className="flex items-start justify-between gap-2">
              <Badge>{kind(r.capacity)}</Badge>
              <Button variant="ghost" size="icon" className="-mr-2 -mt-1 hover:bg-destructive/10 hover:text-destructive"
                aria-label={`Supprimer ${r.name}`} title={`Supprimer ${r.name}`}
                onClick={() => window.confirm(`Supprimer « ${r.name} » ?`) && del.mutate(r.id)}>
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
            <h3 className="mt-3 text-[16px] font-semibold leading-6">{r.name}</h3>
            <p className="mt-1 flex items-center gap-1.5 text-[13px] text-muted-foreground">
              <Users className="h-3.5 w-3.5" /> {r.capacity} places
            </p>
          </CardContent></Card>))}
        {!rooms.isLoading && shown.length === 0 && (
          <Card className="sm:col-span-2 lg:col-span-3"><CardContent className="p-8 text-center text-sm text-muted-foreground">
            Aucune salle ne correspond à « {q} ».
          </CardContent></Card>
        )}
      </section>
      <Card>
        <CardHeader>
          <CardTitle>Ajouter une salle</CardTitle>
          <p className="text-[13px] text-muted-foreground">Le nom et la capacité suffisent ; le type se déduit de la capacité.</p>
        </CardHeader>
        <CardContent>
          <form onSubmit={submit} className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <Input className="flex-1" placeholder="Nom de la salle" aria-label="Nom de la salle"
              value={name} onChange={(e) => setName(e.target.value)} required />
            <Input className="sm:w-32" type="number" min={1} aria-label="Capacité" placeholder="Places"
              value={capacity} onChange={(e) => setCapacity(e.target.value)} required />
            <Button disabled={add.isPending} className="sm:w-auto">Ajouter</Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
