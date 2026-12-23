import { createFileRoute } from "@tanstack/react-router";

// Endereço que o CONECTA chama: POST /api/public/conecta/encomendas (ver src/lib/conecta.server.ts)
export const Route = createFileRoute("/api/public/conecta/encomendas")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { receberEncomendasDoConecta } = await import("@/lib/conecta.server");
        return receberEncomendasDoConecta(request);
      },
    },
  },
});
