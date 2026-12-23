import { FormEvent, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError, SLOTS, type Session } from '@/lib/api';
import { charlieBus } from '@/lib/charlie';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Table, TD, TH } from '@/components/ui/table';
import { cn } from '@/lib/utils';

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
      <header><h1 className="text-2xl font-bold">Réservations</h1>
        <p className="text-muted-foreground">Choisissez une salle, une date et un créneau.</p></header>
      <Card><CardContent className="p-6">
        <form onSubmit={submit} className="grid gap-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2"><Label htmlFor="room">Salle</Label>
              <Select id="room" value={roomId} onChange={(e) => { setRoomId(e.target.value); reserve.reset(); }} required>
                <option value="">Choisir…</option>
                {(rooms.data ?? []).map((r) => <option key={r.id} value={r.id}>{r.name} ({r.capacity})</option>)}
              </Select></div>
            <div className="grid gap-2"><Label htmlFor="date">Date</Label>
              <Input id="date" type="date" min={today} value={date} onChange={(e) => { setDate(e.target.value); reserve.reset(); }} required /></div>
          </div>
          <div className="flex flex-wrap gap-2">
            {SLOTS.map((s) => (
              <button type="button" key={s} disabled={!!roomId && taken(s)} onClick={() => setSlot(s)}
                className={cn('rounded-md border px-4 py-2 text-sm font-medium disabled:cursor-not-allowed disabled:bg-secondary disabled:text-muted-foreground disabled:line-through',
                  s === slot ? 'border-primary bg-primary text-primary-foreground' : 'bg-card hover:bg-secondary')}>{s}</button>))}
          </div>
          <div className="flex items-center gap-4">
            <Button disabled={!roomId || reserve.isPending}>Réserver</Button>
            {reserve.isSuccess && <p className="text-sm font-medium text-green-600">Réservation confirmée.</p>}
            {err && <p className="text-sm font-medium text-destructive">{err}</p>}
          </div>
        </form>
      </CardContent></Card>
      <Card>
        <CardHeader><CardTitle>Toutes les réservations</CardTitle></CardHeader>
        <CardContent>
          <Table><thead><tr><TH>Date</TH><TH>Créneau</TH><TH>Salle</TH><TH>Par</TH><TH /></tr></thead>
            <tbody>{list.map((v) => (
              <tr key={v.id}><TD>{v.date}</TD><TD>{v.timeSlot}</TD><TD>{roomName(v.roomId)}</TD><TD className="capitalize">{v.reservedBy}</TD>
                <TD><Button variant="destructive" size="sm" onClick={() => cancel.mutate(v.id)}>Annuler</Button></TD></tr>))}</tbody></Table>
        </CardContent>
      </Card>
    </div>
  );
}
