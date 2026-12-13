# WebSocket Seat-View Concurrency Load Test Summary

- **Result**: PASS
- **Target**: https://d1umvs3letd44x.cloudfront.net (Terraform verified: true)
- **Event**: `demo-anh-trai-say-hi` (`e5c69298-c044-4624-9a29-10cda7af21c9`) — read-only `event:join` ack only, no holds or writes
- **Principal**: Single shared authorized seeded demo CUSTOMER principal across all connections (one normal login, no tokens/passwords/user identifiers stored)
- **Window (UTC)**: 2026-12-13T02:50:35.604Z -> 2026-12-13T02:58:43.503Z (487.9s)
- **Ramp rate**: 14 new sockets/sec (limit <= 15/sec)
- **Peak connected / joined**: 2000 / 2000 (attempted: 2000)
- **Failures**: connectErrors=0, joinErrors=0, unexpectedDisconnects=0, failureRate=0%
- **Latency**: connect p50=202.11ms p95=272.72ms | join p50=59.81ms p95=79.51ms
- **Health checks**: 97/97 ok
- **Teardown**: remainingConnected=0, remainingJoined=0, postHealthImmediate=ok (625.16ms), postHealthSettled=ok (167.93ms)

## Stage Summary

| Stage | Target | Hold (s) | Peak Conn | Peak Joined | Conn Err | Join Err | Unexp Disc | Cum Fail % | Conn p95 (ms) | Join p95 (ms) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| S1_100 | 100 | 45 | 100 | 100 | 0 | 0 | 0 | 0% | 263.73 | 79.33 |
| S2_500 | 500 | 45 | 500 | 500 | 0 | 0 | 0 | 0% | 239.49 | 71.23 |
| S3_1000 | 1000 | 45 | 1000 | 1000 | 0 | 0 | 0 | 0% | 371.42 | 77.75 |
| S4_1500 | 1500 | 45 | 1500 | 1500 | 0 | 0 | 0 | 0% | 243.98 | 74.39 |
| S5_2000 | 2000 | 150 | 2000 | 2000 | 0 | 0 | 0 | 0% | 296.93 | 90.5 |
