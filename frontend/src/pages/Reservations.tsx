import { FormEvent, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarDays } from 'lucide-react';
import { api, ApiError, SLOTS, type Session } from '@/lib/api';
import { charlieBus } from '@/lib/charlie';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PageHeader } from '@/components/ui/page-header';
import { Select } from '@/components/ui/select';
import { Table, TD, TH } from '@/components/ui/table';
import { cn } from '@/lib/utils';

const shortDate = (iso: string) => {
  const date = new Date(`${iso}T00:00:00`);
  return Number.isNaN(date.getTime())
    ? iso
    : date.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });
};

export default function Reservations({ session }: { session: Session }) {
  const qc = useQueryClient();
  const rooms = useQuery({ queryKey: ['rooms'], queryFn: api.rooms });
  const res = useQuery({ queryKey: ['reservations'], queryFn: api.reservations });
  const today = new Date().toISOString().slice(0, 10);
  const [roomId, setRoomId] = useState('');
  const [date, setDate] = useState(today);
  const [slot, setSlot] = useState(SLOTS[0]);
  const reload = () => qc.invalidateQueries({ queryKey: ['reservations'] });
  const reserve = useMutation({
    mutationFn: () => api.reserve({ roomId: Number(roomId), reservedBy: session.username, date, timeSlot: slot }),
    onSuccess: () => {
      reload();
      charlieBus.emit({ mood: 'happy', message: 'Réservation enregistrée. Je la garde à l’œil.' });
    },
    onError: () => charlieBus.emit({ mood: 'error', message: 'Cette réservation n’a pas pu être enregistrée.' }),
  });
  const cancel = useMutation({
    mutationFn: (id: number) => api.cancel(id),
    onSuccess: () => {
      reload();
      charlieBus.emit({ mood: 'happy', message: 'Réservation annulée.' });
    },
  });
  const V = res.data ?? [];
  const taken = (s: string) => V.some((v) => v.roomId === Number(roomId) && v.date === date && v.timeSlot === s);
  const roomName = (id: number) => rooms.data?.find((r) => r.id === id)?.name ?? `Salle ${id}`;
  const submit = (e: FormEvent) => { e.preventDefault(); reserve.mutate(); };
  const list = [...V].sort((a, b) => (b.date + b.timeSlot).localeCompare(a.date + a.timeSlot));
  const err = reserve.error && ((reserve.error as ApiError).status === 409 ? 'Ce créneau est déjà pris.' : (reserve.error as Error).message);
  return (
    <div className="grid gap-6">
      <PageHeader title="Réservations" description="Choisissez une salle, une date et un créneau." />

      <Card>
        <CardHeader>
          <CardTitle>Nouvelle réservation</CardTitle>
          <p className="text-[13px] text-muted-foreground">
            Les créneaux déjà pris pour la salle et la date choisies sont barrés.
          </p>
        </CardHeader>
        <CardContent>
          <form onSubmit={submit} className="grid gap-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label htmlFor="room" className="text-[13px] font-medium text-muted-foreground">Salle</Label>
                <Select id="room" value={roomId} onChange={(e) => { setRoomId(e.target.value); reserve.reset(); }} required>
                  <option value="">Choisir…</option>
                  {(rooms.data ?? []).map((r) => <option key={r.id} value={r.id}>{r.name} ({r.capacity})</option>)}
                </Select>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="date" className="text-[13px] font-medium text-muted-foreground">Date</Label>
                <Input id="date" type="date" min={today} value={date} onChange={(e) => { setDate(e.target.value); reserve.reset(); }} required />
              </div>
            </div>

            <div className="grid gap-1.5">
              <span className="text-[13px] font-medium text-muted-foreground">Créneau</span>
              {/* Pill group: the active slot is a white pill inside a soft wrapper. */}
              <div className="flex flex-wrap gap-1 rounded-lg border border-border bg-secondary/70 p-1" role="group" aria-label="Créneau">
                {SLOTS.map((s) => {
                  const isTaken = !!roomId && taken(s);
                  return (
                    <button type="button" key={s} disabled={isTaken} onClick={() => setSlot(s)}
                      aria-pressed={s === slot}
                      className={cn(
                        'rounded-md px-3 py-1.5 text-[13px] font-medium tabular-nums transition-colors',
                        s === slot ? 'bg-card text-foreground shadow-pill' : 'text-muted-foreground hover:text-foreground',
                        isTaken && 'cursor-not-allowed text-muted-soft line-through hover:text-muted-soft',
                      )}>{s}</button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 border-t border-border pt-4">
              <Button disabled={!roomId || reserve.isPending}>Réserver</Button>
              {reserve.isSuccess && <p className="text-sm font-medium text-success">Réservation confirmée.</p>}
              {err && <p className="text-sm font-medium text-destructive">{err}</p>}
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex-row items-center justify-between gap-3">
          <CardTitle>Toutes les réservations</CardTitle>
          <span className="flex items-center gap-1.5 text-[13px] text-muted-foreground">
            <CalendarDays className="h-3.5 w-3.5" /> {list.length} au total
          </span>
        </CardHeader>
        <CardContent>
          {list.length === 0 ? <p className="py-6 text-sm text-muted-foreground">Aucune réservation pour l'instant.</p> : (
            <Table>
              <thead><tr><TH>Date</TH><TH>Créneau</TH><TH>Salle</TH><TH>Par</TH><TH><span className="sr-only">Actions</span></TH></tr></thead>
              <tbody>{list.map((v) => (
                <tr key={v.id}>
                  <TD className="whitespace-nowrap capitalize">{shortDate(v.date)}</TD>
                  <TD className="whitespace-nowrap tabular-nums text-muted-foreground">{v.timeSlot}</TD>
                  <TD className="font-medium">{roomName(v.roomId)}</TD>
                  <TD className="capitalize text-muted-foreground">{v.reservedBy}</TD>
                  <TD className="text-right">
                    <Button variant="ghost" size="sm" className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                      onClick={() => cancel.mutate(v.id)}>Annuler</Button>
                  </TD>
                </tr>))}</tbody>
            </Table>)}
        </CardContent>
      </Card>
    </div>
  );
}
