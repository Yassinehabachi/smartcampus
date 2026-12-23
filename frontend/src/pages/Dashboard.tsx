import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { api, SLOTS, type Session } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/page-header';
import { Table, TD, TH } from '@/components/ui/table';

const shortDate = (iso: string) => {
  const date = new Date(`${iso}T00:00:00`);
  return Number.isNaN(date.getTime())
    ? iso
    : date.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });
};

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
    { label: 'Salles', value: String(R.length), hint: 'sur le campus' },
    { label: 'Places totales', value: String(R.reduce((s, r) => s + r.capacity, 0)), hint: 'toutes salles' },
    { label: "Réservations aujourd'hui", value: String(todays), hint: 'créneaux pris' },
  ];
  return (
    <div className="grid gap-6">
      <PageHeader
        title={`Bonjour, ${session.username}`}
        titleClassName="capitalize"
        description="Voici l'état du campus aujourd'hui."
        actions={<Button asChild><Link to="/reservations">Nouvelle réservation</Link></Button>}
      />
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map((s) => (
          <Card key={s.label}><CardContent className="p-5 md:p-5">
            <p className="text-[13px] font-medium text-muted-foreground">{s.label}</p>
            <p className="mt-2 text-[28px] font-semibold leading-9 tracking-display tabular-nums">{s.value}</p>
            <p className="mt-0.5 text-xs text-muted-soft">{s.hint}</p>
          </CardContent></Card>))}
        <Card><CardContent className="p-5 md:p-5">
          <p className="text-[13px] font-medium text-muted-foreground">Taux d'occupation</p>
          <p className="mt-2 text-[28px] font-semibold leading-9 tracking-display tabular-nums">{usage}%</p>
          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-secondary" role="img" aria-label={`Occupation ${usage} %`}>
            <div className="h-full rounded-full bg-primary transition-[width] duration-500" style={{ width: `${usage}%` }} />
          </div>
        </CardContent></Card>
      </section>
      <Card>
        <CardHeader className="flex-row items-center justify-between gap-3">
          <div>
            <CardTitle>Prochaines réservations</CardTitle>
            <p className="mt-0.5 text-[13px] text-muted-foreground">Les cinq prochains créneaux réservés.</p>
          </div>
          <Button asChild variant="ghost" size="sm" className="shrink-0">
            <Link to="/reservations">Tout voir <ArrowRight className="h-3.5 w-3.5" /></Link>
          </Button>
        </CardHeader>
        <CardContent>
          {upcoming.length === 0 ? (
            <p className="py-6 text-sm text-muted-foreground">Aucune réservation à venir.</p>
          ) : (
            <Table><thead><tr><TH>Date</TH><TH>Créneau</TH><TH>Salle</TH><TH>Par</TH></tr></thead>
              <tbody>{upcoming.map((v) => (
                <tr key={v.id}>
                  <TD className="whitespace-nowrap capitalize">{shortDate(v.date)}</TD>
                  <TD className="whitespace-nowrap tabular-nums text-muted-foreground">{v.timeSlot}</TD>
                  <TD className="font-medium">{roomName(v.roomId)}</TD>
                  <TD className="capitalize text-muted-foreground">{v.reservedBy}</TD>
                </tr>))}</tbody></Table>)}
        </CardContent>
      </Card>
    </div>
  );
}
