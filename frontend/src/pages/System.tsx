import { useQuery } from '@tanstack/react-query';
import { Activity, Bot, Database, GitCommitHorizontal, RefreshCw, Server, Volume2, VolumeX } from 'lucide-react';
import { api, type SystemStatus } from '@/lib/api';
import { useApiTelemetry, perfStore } from '@/lib/perf';
import { charliePrefs, useCharliePrefs } from '@/lib/charlie';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TD, TH } from '@/components/ui/table';
import { cn } from '@/lib/utils';

function uptime(seconds: number): string {
  if (seconds < 60) return `${seconds} s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours < 24) return `${hours} h ${rest.toString().padStart(2, '0')}`;
  return `${Math.floor(hours / 24)} j ${hours % 24} h`;
}

function when(iso: string | null): string {
  if (!iso) return 'inconnu';
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' });
}

function Pill({ ok, label }: { ok: boolean; label: string }) {
  return (
    <span className={cn('inline-flex w-fit items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[12px] font-medium',
      ok ? 'border-success/25 bg-success/10 text-success' : 'border-destructive/25 bg-destructive/10 text-destructive')}>
      <span className={cn('h-1.5 w-1.5 rounded-full', ok ? 'bg-success' : 'bg-destructive')} />
      {label}
    </span>
  );
}

/** Last 24 calls as bars: height = duration, colour = success. */
function Sparkline({ samples }: { samples: { ms: number; ok: boolean }[] }) {
  if (samples.length === 0) {
    return <p className="text-sm text-muted-foreground">Aucun appel mesuré pour l'instant.</p>;
  }
  const max = Math.max(...samples.map((sample) => sample.ms), 1);
  return (
    <div className="flex h-16 items-end gap-1" aria-hidden>
      {samples.map((sample, index) => (
        <div key={index}
          title={`${Math.round(sample.ms)} ms`}
          className={cn('max-w-[22px] flex-1 rounded-t-sm', sample.ok ? 'bg-foreground/75' : 'bg-destructive/70')}
          style={{ height: `${Math.max(6, (sample.ms / max) * 100)}%` }} />
      ))}
    </div>
  );
}

function Stat({ icon: Icon, title, children }: { icon: typeof Server; title: string; children: React.ReactNode }) {
  return (
    <Card>
      <CardHeader className="flex-row items-center gap-2 space-y-0">
        <Icon className="h-4 w-4 text-muted-foreground" />
        <CardTitle className="text-[13px] font-medium text-muted-foreground">{title}</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-1 pt-0">{children}</CardContent>
    </Card>
  );
}

/**
 * Developer view of the running system: what the API and the database answer, which build is
 * deployed, and what this browser session actually waited for. Everything here is read-only.
 */
export default function System() {
  const status = useQuery({
    queryKey: ['system'],
    queryFn: api.systemStatus,
    refetchInterval: 10000,
    retry: 0,
  });
  const telemetry = useApiTelemetry();
  const prefs = useCharliePrefs();
  const data: SystemStatus | undefined = status.data;
  const healthy = data ? data.api.status === 'UP' && data.database.status === 'UP' : false;

  const perRoute = Object.values(
    telemetry.recent.reduce<Record<string, { path: string; count: number; last: number; ok: boolean }>>((acc, sample) => {
      const row = acc[sample.path] ?? { path: sample.path, count: 0, last: 0, ok: true };
      acc[sample.path] = { path: sample.path, count: row.count + 1, last: Math.round(sample.ms), ok: sample.ok };
      return acc;
    }, {}),
  ).sort((a, b) => b.count - a.count);

  return (
    <div className="grid gap-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[26px] font-semibold leading-8 tracking-display md:text-[28px]">Système</h1>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-muted-foreground">
            État réel de l'API, de la base et de la dernière construction. Rafraîchi toutes les 10 secondes.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void status.refetch()} disabled={status.isFetching}>
          <RefreshCw className={cn('h-4 w-4', status.isFetching && 'animate-spin')} /> Rafraîchir
        </Button>
      </header>

      {status.isError && (
        <p role="alert" className="rounded-md border border-destructive/25 bg-destructive/5 px-4 py-3 text-sm text-destructive">
          Impossible de lire l'état du serveur : {String((status.error as Error).message)}
        </p>
      )}

      <div className={cn('rounded-lg border px-4 py-3 text-sm font-medium',
        healthy ? 'border-success/30 bg-success/5 text-foreground' : 'border-warning/40 bg-warning/5 text-foreground')}>
        {data
          ? (healthy ? 'Tout est opérationnel : API et base de données répondent.' : 'Service dégradé : au moins une dépendance ne répond pas.')
          : 'Lecture de l’état du serveur…'}
      </div>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat icon={Server} title="API">
          {data ? (
            <>
              <Pill ok={data.api.status === 'UP'} label={data.api.status} />
              <p className="text-sm text-muted-foreground">En ligne depuis {uptime(data.api.uptimeSeconds)}</p>
              <p className="text-xs text-muted-foreground">Java {data.api.javaVersion}</p>
            </>
          ) : <p className="text-sm text-muted-foreground">—</p>}
        </Stat>

        <Stat icon={Database} title="Base de données">
          {data ? (
            <>
              <Pill ok={data.database.status === 'UP'} label={data.database.status} />
              <p className="text-sm text-muted-foreground">Requête de contrôle : {data.database.latencyMs} ms</p>
              <p className="truncate text-xs text-muted-foreground" title={data.database.product}>{data.database.product}</p>
            </>
          ) : <p className="text-sm text-muted-foreground">—</p>}
        </Stat>

        <Stat icon={GitCommitHorizontal} title="Build">
          {data ? (
            <>
              <p className="text-lg font-semibold">{data.build.version}</p>
              <p className="text-sm text-muted-foreground">
                commit <code className="rounded border border-border bg-secondary px-1 text-[12px]">{data.build.commit.slice(0, 7)}</code>
              </p>
              <p className="text-xs text-muted-foreground">Construit le {when(data.build.time)}</p>
            </>
          ) : <p className="text-sm text-muted-foreground">—</p>}
        </Stat>

        <Stat icon={Bot} title="Assistant">
          {data ? (
            <>
              <Pill ok={data.assistant.configured} label={data.assistant.configured ? 'configuré' : 'sans clé'} />
              <p className="text-sm text-muted-foreground">{data.assistant.model || 'aucun modèle'}</p>
              <p className="text-xs text-muted-foreground">
                {data.assistant.configured ? 'Groq (clé présente)' : 'Définir ASSISTANT_LLM_API_KEY'}
              </p>
            </>
          ) : <p className="text-sm text-muted-foreground">—</p>}
        </Stat>
      </section>

      <Card>
        <CardHeader className="flex-row items-center justify-between space-y-0">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-muted-foreground" />
            <CardTitle className="text-[13px] font-medium text-muted-foreground">
              Latence des appels API (cette session)
            </CardTitle>
          </div>
          <Button variant="ghost" size="sm" onClick={() => perfStore.reset()}>Réinitialiser</Button>
        </CardHeader>
        <CardContent className="grid gap-4">
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            {[
              { label: 'Appels', value: String(telemetry.count) },
              { label: 'médiane (p50)', value: telemetry.p50 === null ? '—' : `${Math.round(telemetry.p50)} ms` },
              { label: 'p95', value: telemetry.p95 === null ? '—' : `${Math.round(telemetry.p95)} ms` },
              { label: 'erreurs', value: String(telemetry.errors) },
            ].map((item) => (
              <div key={item.label}>
                <p className="text-[13px] font-medium text-muted-foreground">{item.label}</p>
                <p className="text-xl font-semibold">{item.value}</p>
              </div>
            ))}
          </div>
          <Sparkline samples={telemetry.recent} />
          {perRoute.length > 0 && (
            <Table>
              <thead><tr><TH>Route</TH><TH>Appels</TH><TH>Dernier</TH><TH>État</TH></tr></thead>
              <tbody>
                {perRoute.map((row) => (
                  <tr key={row.path}>
                    <TD><code className="text-xs">{row.path}</code></TD>
                    <TD>{row.count}</TD>
                    <TD>{row.last} ms</TD>
                    <TD><Pill ok={row.ok} label={row.ok ? 'ok' : 'erreur'} /></TD>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Compagnon Charlie</CardTitle></CardHeader>
        <CardContent className="flex flex-wrap items-center gap-3">
          <Button variant={prefs.enabled ? 'default' : 'outline'} size="sm"
            onClick={() => charliePrefs.set({ enabled: !prefs.enabled })}>
            <Bot className="h-4 w-4" /> {prefs.enabled ? 'Charlie est affiché' : 'Afficher Charlie'}
          </Button>
          <Button variant="outline" size="sm" onClick={() => charliePrefs.set({ voice: !prefs.voice })}>
            {prefs.voice ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
            {prefs.voice ? 'Voix activée' : 'Voix coupée'}
          </Button>
          <p className="text-sm text-muted-foreground">
            Le choix est enregistré dans ce navigateur. La voix utilise le moteur du navigateur : aucun service externe.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
