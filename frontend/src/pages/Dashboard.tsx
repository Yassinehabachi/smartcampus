import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { api, SLOTS, type Session } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TD, TH } from '@/components/ui/table';

export default function Dashboard({ session }: { session: Session }) {
  const rooms = useQuery({ queryKey: ['rooms'], queryFn: api.rooms });
  const res = useQuery({ queryKey: ['reservations'], queryFn: api.reservations });
  const today = new Date().toISOString().slice(0, 10);
  const R = rooms.data ?? [];
  const V = res.data ?? [];
  const todays = V.filter((v) => v.date === today).length;
  const usage = R.length ? Math.round((todays / (R.length * SLOTS.length)) * 100) : 0;
  const roomName = (id: number) => R.find((r) => r.id === id)?.name ?? `Salle ${id}`;
  const upcoming = V.filter((v) => v.date >= today)
    .sort((a, b) => (a.date + a.timeSlot).localeCompare(b.date + b.timeSlot)).slice(0, 5);
  const stats = [
    { label: 'Salles', value: R.length },
    { label: 'Places totales', value: R.reduce((s, r) => s + r.capacity, 0) },
    { label: "Réservations aujourd'hui", value: todays },
  ];
  return (
    <div className="grid gap-6">
      <header className="flex items-center justify-between">
        <div><h1 className="text-2xl font-bold capitalize">Bonjour, {session.username}</h1>
          <p className="text-muted-foreground">Voici l'état du campus aujourd'hui.</p></div>
        <Button asChild><Link to="/reservations">Nouvelle réservation</Link></Button>
      </header>
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map((s) => (
          <Card key={s.label}><CardContent className="p-6">
            <p className="text-sm text-muted-foreground">{s.label}</p><p className="mt-1 text-3xl font-bold">{s.value}</p></CardContent></Card>))}
        <Card><CardContent className="p-6">
          <p className="text-sm text-muted-foreground">Taux d'occupation</p><p className="mt-1 text-3xl font-bold">{usage}%</p>
          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-secondary"><div className="h-full bg-primary" style={{ width: `${usage}%` }} /></div>
        </CardContent></Card>
      </section>
      <Card>
        <CardHeader><CardTitle>Prochaines réservations</CardTitle></CardHeader>
        <CardContent>
          {upcoming.length === 0 ? <p className="text-muted-foreground">Aucune réservation à venir.</p> : (
            <Table><thead><tr><TH>Date</TH><TH>Créneau</TH><TH>Salle</TH><TH>Par</TH></tr></thead>
              <tbody>{upcoming.map((v) => (
                <tr key={v.id}><TD>{v.date}</TD><TD>{v.timeSlot}</TD><TD>{roomName(v.roomId)}</TD><TD className="capitalize">{v.reservedBy}</TD></tr>))}</tbody></Table>)}
        </CardContent>
      </Card>
    </div>
  );
}
