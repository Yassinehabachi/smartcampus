import { AssistantChat } from '@/components/AssistantChat';

export default function Assistant() {
  return (
    <div className="grid gap-6">
      <header>
        <h1 className="text-2xl font-bold">Assistant</h1>
        <p className="text-muted-foreground">
          Posez une question en langage naturel : l'assistant lit les salles et les réservations réelles,
          et peut préparer une réservation ou une annulation à confirmer.
        </p>
      </header>

      <AssistantChat />
    </div>
  );
}
