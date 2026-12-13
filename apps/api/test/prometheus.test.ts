import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import type { INestApplication } from '@nestjs/common';
import { expect, it } from 'vitest';
import { BookingMetrics } from '../src/booking/booking-metrics';
import { MetricsService } from '../src/common/http/metrics.service';
import { startMetrics } from '../src/monitoring/prometheus';

it('serves only Prometheus counters and gauges on the separate listener', async () => {
  const http = new MetricsService();
  const booking = new BookingMetrics();
  http.recordRequest(409);
  booking.record(false);
  const app = {
    get: (type: unknown) =>
      type === MetricsService
        ? http
        : type === BookingMetrics
          ? booking
          : { snapshot: () => ({ socketConnections: 3 }) },
  } as unknown as INestApplication;
  const server = startMetrics(app, 0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const response = await fetch(base + '/metrics');
    expect(response.status).toBe(200);
    const body = await response.text();
    expect(body).toContain('tixflow_http_requests_total{status="409"} 1');
    expect(body).toContain('tixflow_holds_total{result="failed"} 1');
    expect(body).toContain('tixflow_sockets 3');
    expect((await fetch(base + '/api/v1/metrics')).status).toBe(404);
  } finally {
    server.close();
  }
});
