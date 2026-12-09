import { createFileRoute } from "@tanstack/react-router";
import type { AsaasWebhookPayload } from "@/features/bakery/asaas.server";

export const Route = createFileRoute("/api/webhooks/asaas")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { verifyAsaasWebhookToken, handleAsaasWebhook } = await import(
          "@/features/bakery/asaas.server"
        );

        if (!verifyAsaasWebhookToken(request.headers.get("asaas-access-token"))) {
          return Response.json(
            { ok: false, error: "unauthorized" },
            { status: 401 },
          );
        }

        let payload: AsaasWebhookPayload;
        try {
          payload = (await request.json()) as AsaasWebhookPayload;
        } catch {
          return Response.json(
            { ok: false, error: "invalid-json" },
            { status: 400 },
          );
        }

        try {
          const result = await handleAsaasWebhook(payload);
          return Response.json({ ok: true, ...result });
        } catch (error) {
          // Evento válido mas falha interna: respondemos 200 para a Asaas não
          // entrar em retentativas infinitas; o erro fica no log do servidor.
          console.error(
            "[asaas] webhook error",
            error instanceof Error ? error.message : error,
          );
          return Response.json({ ok: true, ignored: true });
        }
      },
    },
  },
});
