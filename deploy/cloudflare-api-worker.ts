import { DurableObject } from 'cloudflare:workers';

interface Env {
  CLINICBOOK_API: DurableObjectNamespace<ClinicBookContainer>;
  DATABASE_URL: string;
  JWT_ACCESS_SECRET: string;
  JWT_REFRESH_SECRET: string;
  PAYMENT_WEBHOOK_SECRET: string;
  FRONTEND_ORIGIN: string;
}

export class ClinicBookContainer extends DurableObject<Env> {
  async fetch(request: Request): Promise<Response> {
    const container = this.ctx.container;
    if (!container) return new Response('Container unavailable', { status: 503 });

    if (!container.running) {
      container.start({
        image: container.images.base,
        enableInternet: true,
        env: {
          NODE_ENV: 'production',
          APP_ENV: 'production',
          PORT: '3000',
          DATABASE_URL: this.env.DATABASE_URL,
          JWT_ACCESS_SECRET: this.env.JWT_ACCESS_SECRET,
          JWT_REFRESH_SECRET: this.env.JWT_REFRESH_SECRET,
          PAYMENT_WEBHOOK_SECRET: this.env.PAYMENT_WEBHOOK_SECRET,
          FRONTEND_ORIGIN: this.env.FRONTEND_ORIGIN,
        },
      });
    }

    const incoming = new URL(request.url);
    const upstream = new Request(
      `http://container:3000${incoming.pathname}${incoming.search}`,
      request,
    );
    return container.getTcpPort(3000).fetch(upstream);
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const id = env.CLINICBOOK_API.idFromName('clinicbook-api');
    return env.CLINICBOOK_API.get(id).fetch(request);
  },
};
