# AWS CloudWatch & ECS Window Evidence (`web`)

- **Window (UTC):** `2026-12-13T03:20:00Z` -> `2026-12-13T03:27:00Z` (period=60s)
- **Collected At (UTC):** `2026-12-13T03:28:21Z`
- **Profile / Region / Account:** `tixflow` / `ap-southeast-1` / `********4773`

## 1. Time Coverage & Data Completeness Validation

- **Expected 60s Buckets:** `7` (`2026-12-13T03:20:00Z` inclusive -> `2026-12-13T03:27:00Z` exclusive)
- **Metrics by Coverage Status:** complete=`64`, partial=`19`, no_datapoints (sparse/zero-event or not emitted)=`9`
- **Partial-Coverage Metrics:**
  - `alb_elb_5xx` (ALB ELB 5XX Sum): 1/7 points (14.29%), range=`2026-12-13T03:24:00Z`..`2026-12-13T03:24:00Z`, missing=6 (2026-12-13T03:20:00Z, 2026-12-13T03:21:00Z, 2026-12-13T03:22:00Z, 2026-12-13T03:23:00Z, 2026-12-13T03:25:00Z, 2026-12-13T03:26:00Z)
  - `alb_target_2xx` (ALB Target 2XX Sum): 4/7 points (57.14%), range=`2026-12-13T03:22:00Z`..`2026-12-13T03:25:00Z`, missing=3 (2026-12-13T03:20:00Z, 2026-12-13T03:21:00Z, 2026-12-13T03:26:00Z)
  - `alb_rt_avg` (ALB TargetResponseTime Avg (s)): 4/7 points (57.14%), range=`2026-12-13T03:22:00Z`..`2026-12-13T03:25:00Z`, missing=3 (2026-12-13T03:20:00Z, 2026-12-13T03:21:00Z, 2026-12-13T03:26:00Z)
  - `alb_rt_p50` (ALB TargetResponseTime p50 (s)): 4/7 points (57.14%), range=`2026-12-13T03:22:00Z`..`2026-12-13T03:25:00Z`, missing=3 (2026-12-13T03:20:00Z, 2026-12-13T03:21:00Z, 2026-12-13T03:26:00Z)
  - `alb_rt_p90` (ALB TargetResponseTime p90 (s)): 4/7 points (57.14%), range=`2026-12-13T03:22:00Z`..`2026-12-13T03:25:00Z`, missing=3 (2026-12-13T03:20:00Z, 2026-12-13T03:21:00Z, 2026-12-13T03:26:00Z)
  - `alb_rt_p95` (ALB TargetResponseTime p95 (s)): 4/7 points (57.14%), range=`2026-12-13T03:22:00Z`..`2026-12-13T03:25:00Z`, missing=3 (2026-12-13T03:20:00Z, 2026-12-13T03:21:00Z, 2026-12-13T03:26:00Z)
  - `alb_rt_p99` (ALB TargetResponseTime p99 (s)): 4/7 points (57.14%), range=`2026-12-13T03:22:00Z`..`2026-12-13T03:25:00Z`, missing=3 (2026-12-13T03:20:00Z, 2026-12-13T03:21:00Z, 2026-12-13T03:26:00Z)
  - `alb_rt_max` (ALB TargetResponseTime Max (s)): 4/7 points (57.14%), range=`2026-12-13T03:22:00Z`..`2026-12-13T03:25:00Z`, missing=3 (2026-12-13T03:20:00Z, 2026-12-13T03:21:00Z, 2026-12-13T03:26:00Z)
  - `alb_active_conn_avg` (ALB ActiveConnectionCount Avg): 4/7 points (57.14%), range=`2026-12-13T03:22:00Z`..`2026-12-13T03:25:00Z`, missing=3 (2026-12-13T03:20:00Z, 2026-12-13T03:21:00Z, 2026-12-13T03:26:00Z)
  - `alb_active_conn_max` (ALB ActiveConnectionCount Max): 4/7 points (57.14%), range=`2026-12-13T03:22:00Z`..`2026-12-13T03:25:00Z`, missing=3 (2026-12-13T03:20:00Z, 2026-12-13T03:21:00Z, 2026-12-13T03:26:00Z)
  - `tg_tixflow72_api_2xx` (TG tixflow72-api Target 2XX Sum): 4/7 points (57.14%), range=`2026-12-13T03:22:00Z`..`2026-12-13T03:25:00Z`, missing=3 (2026-12-13T03:20:00Z, 2026-12-13T03:21:00Z, 2026-12-13T03:26:00Z)
  - `tg_tixflow72_api_rt_avg` (TG tixflow72-api RT Avg (s)): 4/7 points (57.14%), range=`2026-12-13T03:22:00Z`..`2026-12-13T03:25:00Z`, missing=3 (2026-12-13T03:20:00Z, 2026-12-13T03:21:00Z, 2026-12-13T03:26:00Z)
  - `tg_tixflow72_api_rt_p95` (TG tixflow72-api RT p95 (s)): 4/7 points (57.14%), range=`2026-12-13T03:22:00Z`..`2026-12-13T03:25:00Z`, missing=3 (2026-12-13T03:20:00Z, 2026-12-13T03:21:00Z, 2026-12-13T03:26:00Z)
  - `tg_tixflow72_api_rt_p99` (TG tixflow72-api RT p99 (s)): 4/7 points (57.14%), range=`2026-12-13T03:22:00Z`..`2026-12-13T03:25:00Z`, missing=3 (2026-12-13T03:20:00Z, 2026-12-13T03:21:00Z, 2026-12-13T03:26:00Z)
  - `tg_tixflow72_web_2xx` (TG tixflow72-web Target 2XX Sum): 4/7 points (57.14%), range=`2026-12-13T03:22:00Z`..`2026-12-13T03:25:00Z`, missing=3 (2026-12-13T03:20:00Z, 2026-12-13T03:21:00Z, 2026-12-13T03:26:00Z)
  - `tg_tixflow72_web_rt_avg` (TG tixflow72-web RT Avg (s)): 4/7 points (57.14%), range=`2026-12-13T03:22:00Z`..`2026-12-13T03:25:00Z`, missing=3 (2026-12-13T03:20:00Z, 2026-12-13T03:21:00Z, 2026-12-13T03:26:00Z)
  - `tg_tixflow72_web_rt_p95` (TG tixflow72-web RT p95 (s)): 4/7 points (57.14%), range=`2026-12-13T03:22:00Z`..`2026-12-13T03:25:00Z`, missing=3 (2026-12-13T03:20:00Z, 2026-12-13T03:21:00Z, 2026-12-13T03:26:00Z)
  - `tg_tixflow72_web_rt_p99` (TG tixflow72-web RT p99 (s)): 4/7 points (57.14%), range=`2026-12-13T03:22:00Z`..`2026-12-13T03:25:00Z`, missing=3 (2026-12-13T03:20:00Z, 2026-12-13T03:21:00Z, 2026-12-13T03:26:00Z)
  - `rds_cpu_credit_min` (RDS CPUCreditBalance Min): 2/7 points (28.57%), range=`2026-12-13T03:20:00Z`..`2026-12-13T03:25:00Z`, missing=5 (2026-12-13T03:21:00Z, 2026-12-13T03:22:00Z, 2026-12-13T03:23:00Z, 2026-12-13T03:24:00Z, 2026-12-13T03:26:00Z)
- **No-Datapoint Metrics (CloudWatch sparse/unemitted — distinct from explicit `0`):** `alb_elb_4xx`, `alb_target_5xx`, `alb_target_4xx`, `alb_target_conn_err`, `alb_rejected_conn`, `tg_tixflow72_api_5xx`, `tg_tixflow72_api_4xx`, `tg_tixflow72_web_5xx`, `tg_tixflow72_web_4xx`

## 2. Key CloudWatch Metrics (60s Period)

| Metric | Coverage | Points (Zero/NonZero) | First -> Last (UTC) | Min | Avg | Max | Sum |
| --- | --- | --- | --- | ---: | ---: | ---: | ---: |
| ECS api CPU Avg (%) | `complete` | 7/7 (0/7) | `2026-12-13T03:20:00Z`..`2026-12-13T03:26:00Z` | 0.0427 | 0.1817 | 0.4044 | 1.2719 |
| ECS api CPU Max (%) | `complete` | 7/7 (0/7) | `2026-12-13T03:20:00Z`..`2026-12-13T03:26:00Z` | 0.0861 | 0.4229 | 0.8777 | 2.96 |
| ECS api Mem Avg (%) | `complete` | 7/7 (0/7) | `2026-12-13T03:20:00Z`..`2026-12-13T03:26:00Z` | 16.8457 | 16.8457 | 16.8457 | 117.9199 |
| ECS api Mem Max (%) | `complete` | 7/7 (0/7) | `2026-12-13T03:20:00Z`..`2026-12-13T03:26:00Z` | 17.5781 | 17.5781 | 17.5781 | 123.0469 |
| ECS tix-perf-46d29a CPU Avg (%) | `complete` | 7/7 (0/7) | `2026-12-13T03:20:00Z`..`2026-12-13T03:26:00Z` | 0.004 | 39.7947 | 99.9776 | 278.5626 |
| ECS tix-perf-46d29a CPU Max (%) | `complete` | 7/7 (0/7) | `2026-12-13T03:20:00Z`..`2026-12-13T03:26:00Z` | 0.0083 | 43.3762 | 100 | 303.6333 |
| ECS tix-perf-46d29a Mem Avg (%) | `complete` | 7/7 (0/7) | `2026-12-13T03:20:00Z`..`2026-12-13T03:26:00Z` | 1.5625 | 2.6623 | 3.125 | 18.6361 |
| ECS tix-perf-46d29a Mem Max (%) | `complete` | 7/7 (0/7) | `2026-12-13T03:20:00Z`..`2026-12-13T03:26:00Z` | 2.9297 | 3.0692 | 3.125 | 21.4844 |
| ECS web CPU Avg (%) | `complete` | 7/7 (0/7) | `2026-12-13T03:20:00Z`..`2026-12-13T03:26:00Z` | 0.6017 | 17.4749 | 37.6918 | 122.3245 |
| ECS web CPU Max (%) | `complete` | 7/7 (0/7) | `2026-12-13T03:20:00Z`..`2026-12-13T03:26:00Z` | 0.6836 | 21.9935 | 44.4878 | 153.9547 |
| ECS web Mem Avg (%) | `complete` | 7/7 (0/7) | `2026-12-13T03:20:00Z`..`2026-12-13T03:26:00Z` | 27.6367 | 34.2332 | 41.2272 | 239.6322 |
| ECS web Mem Max (%) | `complete` | 7/7 (0/7) | `2026-12-13T03:20:00Z`..`2026-12-13T03:26:00Z` | 27.7344 | 35.6166 | 41.9922 | 249.3164 |
| ECS worker CPU Avg (%) | `complete` | 7/7 (0/7) | `2026-12-13T03:20:00Z`..`2026-12-13T03:26:00Z` | 0.1156 | 0.1364 | 0.1768 | 0.9549 |
| ECS worker CPU Max (%) | `complete` | 7/7 (0/7) | `2026-12-13T03:20:00Z`..`2026-12-13T03:26:00Z` | 0.1358 | 0.1797 | 0.2912 | 1.2581 |
| ECS worker Mem Avg (%) | `complete` | 7/7 (0/7) | `2026-12-13T03:20:00Z`..`2026-12-13T03:26:00Z` | 21.875 | 21.9866 | 22.0703 | 153.9062 |
| ECS worker Mem Max (%) | `complete` | 7/7 (0/7) | `2026-12-13T03:20:00Z`..`2026-12-13T03:26:00Z` | 21.875 | 21.9866 | 22.0703 | 153.9062 |
| ALB RequestCount Sum | `complete` | 7/7 (3/4) | `2026-12-13T03:20:00Z`..`2026-12-13T03:26:00Z` | 0 | 862.1429 | 1915 | 6035 |
| ALB ELB 5XX Sum | `partial` | 1/7 (0/1) | `2026-12-13T03:24:00Z`..`2026-12-13T03:24:00Z` | 1 | 1 | 1 | 1 |
| ALB ELB 4XX Sum | `no_datapoints` | 0/7 (0/0) | no datapoints | n/a | n/a | n/a | n/a |
| ALB Target 5XX Sum | `no_datapoints` | 0/7 (0/0) | no datapoints | n/a | n/a | n/a | n/a |
| ALB Target 4XX Sum | `no_datapoints` | 0/7 (0/0) | no datapoints | n/a | n/a | n/a | n/a |
| ALB Target 2XX Sum | `partial` | 4/7 (0/4) | `2026-12-13T03:22:00Z`..`2026-12-13T03:25:00Z` | 1078 | 1508.5 | 1915 | 6034 |
| ALB TargetResponseTime Avg (s) | `partial` | 4/7 (0/4) | `2026-12-13T03:22:00Z`..`2026-12-13T03:25:00Z` | 0.0094 | 0.0118 | 0.0133 | 0.0473 |
| ALB TargetResponseTime p50 (s) | `partial` | 4/7 (0/4) | `2026-12-13T03:22:00Z`..`2026-12-13T03:25:00Z` | 0.0039 | 0.004 | 0.0041 | 0.0161 |
| ALB TargetResponseTime p90 (s) | `partial` | 4/7 (0/4) | `2026-12-13T03:22:00Z`..`2026-12-13T03:25:00Z` | 0.011 | 0.0114 | 0.0116 | 0.0454 |
| ALB TargetResponseTime p95 (s) | `partial` | 4/7 (0/4) | `2026-12-13T03:22:00Z`..`2026-12-13T03:25:00Z` | 0.0152 | 0.0253 | 0.0328 | 0.1011 |
| ALB TargetResponseTime p99 (s) | `partial` | 4/7 (0/4) | `2026-12-13T03:22:00Z`..`2026-12-13T03:25:00Z` | 0.1375 | 0.2256 | 0.2958 | 0.9024 |
| ALB TargetResponseTime Max (s) | `partial` | 4/7 (0/4) | `2026-12-13T03:22:00Z`..`2026-12-13T03:25:00Z` | 0.3703 | 0.4866 | 0.5676 | 1.9465 |
| ALB ActiveConnectionCount Avg | `partial` | 4/7 (0/4) | `2026-12-13T03:22:00Z`..`2026-12-13T03:25:00Z` | 11.8333 | 15.0667 | 17.6 | 60.2667 |
| ALB ActiveConnectionCount Max | `partial` | 4/7 (4/0) | `2026-12-13T03:22:00Z`..`2026-12-13T03:25:00Z` | 0 | 0 | 0 | 0 |
| ALB TargetConnectionErrorCount Sum | `no_datapoints` | 0/7 (0/0) | no datapoints | n/a | n/a | n/a | n/a |
| ALB RejectedConnectionCount Sum | `no_datapoints` | 0/7 (0/0) | no datapoints | n/a | n/a | n/a | n/a |
| TG tixflow72-api HealthyHostCount Min | `complete` | 7/7 (0/7) | `2026-12-13T03:20:00Z`..`2026-12-13T03:26:00Z` | 2 | 2 | 2 | 14 |
| TG tixflow72-api HealthyHostCount Avg | `complete` | 7/7 (0/7) | `2026-12-13T03:20:00Z`..`2026-12-13T03:26:00Z` | 2 | 2 | 2 | 14 |
| TG tixflow72-api HealthyHostCount Max | `complete` | 7/7 (0/7) | `2026-12-13T03:20:00Z`..`2026-12-13T03:26:00Z` | 2 | 2 | 2 | 14 |
| TG tixflow72-api UnHealthyHostCount Max | `complete` | 7/7 (7/0) | `2026-12-13T03:20:00Z`..`2026-12-13T03:26:00Z` | 0 | 0 | 0 | 0 |
| TG tixflow72-api RequestCount Sum | `complete` | 7/7 (3/4) | `2026-12-13T03:20:00Z`..`2026-12-13T03:26:00Z` | 0 | 6 | 12 | 42 |
| TG tixflow72-api Target 5XX Sum | `no_datapoints` | 0/7 (0/0) | no datapoints | n/a | n/a | n/a | n/a |
| TG tixflow72-api Target 4XX Sum | `no_datapoints` | 0/7 (0/0) | no datapoints | n/a | n/a | n/a | n/a |
| TG tixflow72-api Target 2XX Sum | `partial` | 4/7 (0/4) | `2026-12-13T03:22:00Z`..`2026-12-13T03:25:00Z` | 7 | 10.5 | 12 | 42 |
| TG tixflow72-api RT Avg (s) | `partial` | 4/7 (0/4) | `2026-12-13T03:22:00Z`..`2026-12-13T03:25:00Z` | 0.0246 | 0.0346 | 0.0589 | 0.1384 |
| TG tixflow72-api RT p95 (s) | `partial` | 4/7 (0/4) | `2026-12-13T03:22:00Z`..`2026-12-13T03:25:00Z` | 0.0332 | 0.0731 | 0.1417 | 0.2923 |
| TG tixflow72-api RT p99 (s) | `partial` | 4/7 (0/4) | `2026-12-13T03:22:00Z`..`2026-12-13T03:25:00Z` | 0.034 | 0.0749 | 0.1446 | 0.2997 |
| TG tixflow72-web HealthyHostCount Min | `complete` | 7/7 (0/7) | `2026-12-13T03:20:00Z`..`2026-12-13T03:26:00Z` | 2 | 2 | 2 | 14 |
| TG tixflow72-web HealthyHostCount Avg | `complete` | 7/7 (0/7) | `2026-12-13T03:20:00Z`..`2026-12-13T03:26:00Z` | 2 | 2 | 2 | 14 |
| TG tixflow72-web HealthyHostCount Max | `complete` | 7/7 (0/7) | `2026-12-13T03:20:00Z`..`2026-12-13T03:26:00Z` | 2 | 2 | 2 | 14 |
| TG tixflow72-web UnHealthyHostCount Max | `complete` | 7/7 (7/0) | `2026-12-13T03:20:00Z`..`2026-12-13T03:26:00Z` | 0 | 0 | 0 | 0 |
| TG tixflow72-web RequestCount Sum | `complete` | 7/7 (3/4) | `2026-12-13T03:20:00Z`..`2026-12-13T03:26:00Z` | 0 | 856.1429 | 1903 | 5993 |
| TG tixflow72-web Target 5XX Sum | `no_datapoints` | 0/7 (0/0) | no datapoints | n/a | n/a | n/a | n/a |
| TG tixflow72-web Target 4XX Sum | `no_datapoints` | 0/7 (0/0) | no datapoints | n/a | n/a | n/a | n/a |
| TG tixflow72-web Target 2XX Sum | `partial` | 4/7 (0/4) | `2026-12-13T03:22:00Z`..`2026-12-13T03:25:00Z` | 1071 | 1498 | 1903 | 5992 |
| TG tixflow72-web RT Avg (s) | `partial` | 4/7 (0/4) | `2026-12-13T03:22:00Z`..`2026-12-13T03:25:00Z` | 0.0093 | 0.0117 | 0.013 | 0.0467 |
| TG tixflow72-web RT p95 (s) | `partial` | 4/7 (0/4) | `2026-12-13T03:22:00Z`..`2026-12-13T03:25:00Z` | 0.0137 | 0.0216 | 0.028 | 0.0866 |
| TG tixflow72-web RT p99 (s) | `partial` | 4/7 (0/4) | `2026-12-13T03:22:00Z`..`2026-12-13T03:25:00Z` | 0.1383 | 0.2268 | 0.2978 | 0.9071 |
| RDS DatabaseConnections Avg | `complete` | 7/7 (0/7) | `2026-12-13T03:20:00Z`..`2026-12-13T03:26:00Z` | 1 | 1 | 1 | 7 |
| RDS DatabaseConnections Max | `complete` | 7/7 (0/7) | `2026-12-13T03:20:00Z`..`2026-12-13T03:26:00Z` | 1 | 1 | 1 | 7 |
| RDS CPUUtilization Avg (%) | `complete` | 7/7 (0/7) | `2026-12-13T03:20:00Z`..`2026-12-13T03:26:00Z` | 3.9553 | 4.5273 | 5.7809 | 31.6909 |
| RDS CPUUtilization Max (%) | `complete` | 7/7 (0/7) | `2026-12-13T03:20:00Z`..`2026-12-13T03:26:00Z` | 3.9553 | 4.5273 | 5.7809 | 31.6909 |
| RDS FreeableMemory Min (B) | `complete` | 7/7 (0/7) | `2026-12-13T03:20:00Z`..`2026-12-13T03:26:00Z` | 189812736 | 198988361.1429 | 219680768 | 1392918528 |
| RDS FreeStorageSpace Min (B) | `complete` | 7/7 (0/7) | `2026-12-13T03:20:00Z`..`2026-12-13T03:26:00Z` | 19454005248 | 19473417947.4286 | 19521392640 | 136313925632 |
| RDS ReadIOPS Avg | `complete` | 7/7 (3/4) | `2026-12-13T03:20:00Z`..`2026-12-13T03:26:00Z` | 0 | 0.0619 | 0.1999 | 0.433 |
| RDS WriteIOPS Avg | `complete` | 7/7 (0/7) | `2026-12-13T03:20:00Z`..`2026-12-13T03:26:00Z` | 0.1833 | 4.3352 | 10.1665 | 30.3465 |
| RDS ReadLatency Avg (s) | `complete` | 7/7 (7/0) | `2026-12-13T03:20:00Z`..`2026-12-13T03:26:00Z` | 0 | 0 | 0 | 0 |
| RDS WriteLatency Avg (s) | `complete` | 7/7 (2/5) | `2026-12-13T03:20:00Z`..`2026-12-13T03:26:00Z` | 0 | 0.0013 | 0.0028 | 0.009 |
| RDS SwapUsage Max (B) | `complete` | 7/7 (0/7) | `2026-12-13T03:20:00Z`..`2026-12-13T03:26:00Z` | 499712 | 502637.7143 | 503808 | 3518464 |
| RDS CPUCreditBalance Min | `partial` | 2/7 (0/2) | `2026-12-13T03:20:00Z`..`2026-12-13T03:25:00Z` | 6.2966 | 6.577 | 6.8575 | 13.1541 |
| Valkey tixflow72-001 CPU Avg (%) | `complete` | 7/7 (0/7) | `2026-12-13T03:20:00Z`..`2026-12-13T03:26:00Z` | 3.2155 | 3.5022 | 3.8415 | 24.5153 |
| Valkey tixflow72-001 CPU Max (%) | `complete` | 7/7 (0/7) | `2026-12-13T03:20:00Z`..`2026-12-13T03:26:00Z` | 3.2155 | 3.5022 | 3.8415 | 24.5153 |
| Valkey tixflow72-001 EngineCPU Avg (%) | `complete` | 7/7 (0/7) | `2026-12-13T03:20:00Z`..`2026-12-13T03:26:00Z` | 0.7167 | 0.7453 | 0.7833 | 5.2172 |
| Valkey tixflow72-001 EngineCPU Max (%) | `complete` | 7/7 (0/7) | `2026-12-13T03:20:00Z`..`2026-12-13T03:26:00Z` | 0.7167 | 0.7453 | 0.7833 | 5.2172 |
| Valkey tixflow72-001 MemUsage Max (%) | `complete` | 7/7 (0/7) | `2026-12-13T03:20:00Z`..`2026-12-13T03:26:00Z` | 0.9277 | 0.9289 | 0.93 | 6.5025 |
| Valkey tixflow72-001 FreeableMemory Min (B) | `complete` | 7/7 (0/7) | `2026-12-13T03:20:00Z`..`2026-12-13T03:26:00Z` | 1318551552 | 1322512384 | 1325154304 | 9257586688 |
| Valkey tixflow72-001 CurrConnections Avg | `complete` | 7/7 (0/7) | `2026-12-13T03:20:00Z`..`2026-12-13T03:26:00Z` | 16 | 16.2857 | 17 | 114 |
| Valkey tixflow72-001 CurrConnections Max | `complete` | 7/7 (0/7) | `2026-12-13T03:20:00Z`..`2026-12-13T03:26:00Z` | 16 | 16.2857 | 17 | 114 |
| Valkey tixflow72-001 CacheHits Sum | `complete` | 7/7 (7/0) | `2026-12-13T03:20:00Z`..`2026-12-13T03:26:00Z` | 0 | 0 | 0 | 0 |
| Valkey tixflow72-001 CacheMisses Sum | `complete` | 7/7 (7/0) | `2026-12-13T03:20:00Z`..`2026-12-13T03:26:00Z` | 0 | 0 | 0 | 0 |
| Valkey tixflow72-001 Evictions Sum | `complete` | 7/7 (7/0) | `2026-12-13T03:20:00Z`..`2026-12-13T03:26:00Z` | 0 | 0 | 0 | 0 |
| Valkey tixflow72-001 CurrItems Max | `complete` | 7/7 (7/0) | `2026-12-13T03:20:00Z`..`2026-12-13T03:26:00Z` | 0 | 0 | 0 | 0 |
| Valkey tixflow72-001 ReplicationLag Max (s) | `complete` | 7/7 (7/0) | `2026-12-13T03:20:00Z`..`2026-12-13T03:26:00Z` | 0 | 0 | 0 | 0 |
| Valkey tixflow72-002 CPU Avg (%) | `complete` | 7/7 (0/7) | `2026-12-13T03:20:00Z`..`2026-12-13T03:26:00Z` | 3.0959 | 3.3587 | 3.6988 | 23.5108 |
| Valkey tixflow72-002 CPU Max (%) | `complete` | 7/7 (0/7) | `2026-12-13T03:20:00Z`..`2026-12-13T03:26:00Z` | 3.0959 | 3.3587 | 3.6988 | 23.5108 |
| Valkey tixflow72-002 EngineCPU Avg (%) | `complete` | 7/7 (0/7) | `2026-12-13T03:20:00Z`..`2026-12-13T03:26:00Z` | 0.7313 | 0.7335 | 0.7363 | 5.1347 |
| Valkey tixflow72-002 EngineCPU Max (%) | `complete` | 7/7 (0/7) | `2026-12-13T03:20:00Z`..`2026-12-13T03:26:00Z` | 0.7313 | 0.7335 | 0.7363 | 5.1347 |
| Valkey tixflow72-002 MemUsage Max (%) | `complete` | 7/7 (0/7) | `2026-12-13T03:20:00Z`..`2026-12-13T03:26:00Z` | 0.9255 | 0.9273 | 0.9288 | 6.4907 |
| Valkey tixflow72-002 FreeableMemory Min (B) | `complete` | 7/7 (0/7) | `2026-12-13T03:20:00Z`..`2026-12-13T03:26:00Z` | 1329692672 | 1332028562.2857 | 1334370304 | 9324199936 |
| Valkey tixflow72-002 CurrConnections Avg | `complete` | 7/7 (0/7) | `2026-12-13T03:20:00Z`..`2026-12-13T03:26:00Z` | 6 | 6 | 6 | 42 |
| Valkey tixflow72-002 CurrConnections Max | `complete` | 7/7 (0/7) | `2026-12-13T03:20:00Z`..`2026-12-13T03:26:00Z` | 6 | 6 | 6 | 42 |
| Valkey tixflow72-002 CacheHits Sum | `complete` | 7/7 (7/0) | `2026-12-13T03:20:00Z`..`2026-12-13T03:26:00Z` | 0 | 0 | 0 | 0 |
| Valkey tixflow72-002 CacheMisses Sum | `complete` | 7/7 (7/0) | `2026-12-13T03:20:00Z`..`2026-12-13T03:26:00Z` | 0 | 0 | 0 | 0 |
| Valkey tixflow72-002 Evictions Sum | `complete` | 7/7 (7/0) | `2026-12-13T03:20:00Z`..`2026-12-13T03:26:00Z` | 0 | 0 | 0 | 0 |
| Valkey tixflow72-002 CurrItems Max | `complete` | 7/7 (7/0) | `2026-12-13T03:20:00Z`..`2026-12-13T03:26:00Z` | 0 | 0 | 0 | 0 |
| Valkey tixflow72-002 ReplicationLag Max (s) | `complete` | 7/7 (1/6) | `2026-12-13T03:20:00Z`..`2026-12-13T03:26:00Z` | 0 | 0.0009 | 0.001 | 0.006 |

## 3. ECS Task Changes & Stopped Tasks

- **Baseline Compared:** `2026-12-13T03:17:21Z`
- **Added Running Task IDs:** `['d7d1a4c782b44406859c2ee771088f52']`
- **Removed Baseline Task IDs:** `[]`
- **Unchanged Running Task IDs:** 6
- **Stopped Tasks in Window:** 2
  - `9a4c0f5d6ba44c499e3c191219378816` (`family:tixflow72-distweb-tmp`): started=`2026-12-13T03:22:11Z` stopped=`2026-12-13T03:26:10Z` stopCode=`EssentialContainerExited` reason=`Essential container in task exited` containers=[gen:exit=0]
  - `e2c1ef03576540fe89b811fa95e7d8e3` (`family:tixflow72-distweb-tmp`): started=`2026-12-13T03:21:59Z` stopped=`2026-12-13T03:26:01Z` stopCode=`EssentialContainerExited` reason=`Essential container in task exited` containers=[gen:exit=0]

## 4. Scale Events & ECS Service Events in Window

- **Application Auto Scaling Activities in Window:** 1
  - `2026-12-13T03:23:52Z` | `service/tixflow72/tix-perf-46d29a` | `Successful` | Setting desired count to 2.
- **ECS Service Events in Window:** 2
  - `2026-12-13T03:23:54Z` | `tix-perf-46d29a` | (service tix-perf-46d29a) has started 1 tasks: (task d7d1a4c782b44406859c2ee771088f52).
  - `2026-12-13T03:25:01Z` | `tix-perf-46d29a` | (service tix-perf-46d29a) has reached a steady state.
- **CloudWatch Alarm History Items in Window:** 5
  - `2026-12-13T03:20:38Z` | `TargetTracking-service/tixflow72/tix-perf-46d29a-AlarmLow-fc865550-2faf-40db-82ac-cc7be8afcec0` | `StateUpdate` | Alarm updated from INSUFFICIENT_DATA to OK
  - `2026-12-13T03:20:52Z` | `TargetTracking-service/tixflow72/tix-perf-46d29a-AlarmHigh-4e0ef21d-d10e-4d5b-8fb8-8161061e16bc` | `StateUpdate` | Alarm updated from INSUFFICIENT_DATA to OK
  - `2026-12-13T03:23:52Z` | `TargetTracking-service/tixflow72/tix-perf-46d29a-AlarmHigh-4e0ef21d-d10e-4d5b-8fb8-8161061e16bc` | `Action` | Successfully executed action arn:aws:autoscaling:ap-southeast-1:********4773:scalingPolicy:88f9115a-80c9-4cd1-9d86-0487cace9a93:resource/ecs/service/tixflow72/tix-perf-46d29a:policyName/tix-perf-46d29a:createdBy/0cf4a4ac-7e63-42c7-af9b-e6deb1abc7d4
  - `2026-12-13T03:23:52Z` | `TargetTracking-service/tixflow72/tix-perf-46d29a-AlarmHigh-4e0ef21d-d10e-4d5b-8fb8-8161061e16bc` | `StateUpdate` | Alarm updated from OK to ALARM
  - `2026-12-13T03:26:52Z` | `TargetTracking-service/tixflow72/tix-perf-46d29a-AlarmHigh-4e0ef21d-d10e-4d5b-8fb8-8161061e16bc` | `StateUpdate` | Alarm updated from ALARM to OK

## 5. Post-Window Live State Snapshot

| Service | Desired | Running | Pending |
| --- | ---: | ---: | ---: |
| `api` | 2 | 2 | 0 |
| `tix-perf-46d29a` | 2 | 2 | 0 |
| `web` | 2 | 2 | 0 |
| `worker` | 1 | 1 | 0 |

| Target Group | Total | States |
| --- | ---: | --- |
| `tixflow72-api` | 2 | healthy=2 |
| `tixflow72-web` | 2 | healthy=2 |

