export function progressiveResponse(
  work: (emit: (delta: string) => void, signal: AbortSignal) => Promise<Response>,
  failure: (error: unknown) => Response,
  cors: Record<string, string>,
) {
  const abort = new AbortController();
  return new Response(new ReadableStream<Uint8Array>({
    start(controller) {
      const encoder = new TextEncoder();
      const send = (event: object) => {
        if (!abort.signal.aborted) controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
      };
      void (async () => {
        const result = await work(delta => send({ delta }), abort.signal).catch(failure);
        send({ ...await result.json(), status: result.status });
      })().catch(() => {
        send({ error: 'La respuesta se interrumpió. Tu pregunta sigue en el historial.', status: 502 });
      }).finally(() => {
        if (!abort.signal.aborted) controller.close();
      });
    },
    cancel() { abort.abort(); },
  }), { headers: { ...cors, 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store, no-transform' } });
}
