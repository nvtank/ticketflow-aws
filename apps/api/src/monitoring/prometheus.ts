import { createServer } from 'node:http';
import type { INestApplication } from '@nestjs/common';
import { BookingMetrics } from '../booking/booking-metrics';
import { MetricsService } from '../common/http/metrics.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';

export function startMetrics(app: INestApplication, port = 9101, host = '0.0.0.0') {
  const metrics = app.get(MetricsService);
  const booking = app.get(BookingMetrics);
  const realtime = app.get(RealtimeGateway);
  const server = createServer((req, res) => {
    if (req.method !== 'GET' || req.url !== '/metrics') {
      res.writeHead(404).end();
      return;
    }
    const { seatHoldsSucceeded, seatHoldsFailed } = booking.snapshot();
    const { requestsByStatus } = metrics.snapshot();
    const lines = [
      '# TYPE tixflow_http_requests_total counter',
      ...Object.entries(requestsByStatus).map(
        ([status, count]) => `tixflow_http_requests_total{status="${status}"} ${count}`,
      ),
      '# TYPE tixflow_holds_total counter',
      `tixflow_holds_total{result="success"} ${seatHoldsSucceeded}`,
      `tixflow_holds_total{result="failed"} ${seatHoldsFailed}`,
      '# TYPE tixflow_sockets gauge',
      `tixflow_sockets ${realtime.snapshot().socketConnections}`,
    ];
    res.writeHead(200, { 'Content-Type': 'text/plain; version=0.0.4; charset=utf-8' });
    res.end(lines.join('\n') + '\n');
  });
  server.listen(port, host);
  return server;
}
