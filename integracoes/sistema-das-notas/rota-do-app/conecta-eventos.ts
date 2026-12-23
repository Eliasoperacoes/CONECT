import { createFileRoute } from "@tanstack/react-router";

// Endereço que o CONECTA chama: GET /api/public/conecta/eventos (ver src/lib/conecta.server.ts)
export const Route = createFileRoute("/api/public/conecta/eventos")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { entregarEventosAoConecta } = await import("@/lib/conecta.server");
        return entregarEventosAoConecta(request);
      },
    },
  },
});
