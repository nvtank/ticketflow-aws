# AWS CloudWatch & ECS Baseline Evidence

- **Captured At (UTC):** `2026-12-13T02:44:40Z`
- **Profile / Region / Account:** `tixflow` / `ap-southeast-1` / `********4773`
- **Baseline Metric Lookback (60s):** `2026-12-13T02:29:40Z` -> `2026-12-13T02:44:40Z`

## 1. ECS Services & Running Tasks

| Service | Status | Launch | Task Definition | Desired | Running | Pending |
| --- | --- | --- | --- | ---: | ---: | ---: |
| `api` | ACTIVE | FARGATE | `tixflow72-api:3` | 2 | 2 | 0 |
| `web` | ACTIVE | FARGATE | `tixflow72-web:2` | 2 | 2 | 0 |
| `worker` | ACTIVE | FARGATE | `tixflow72-worker:3` | 1 | 1 | 0 |

### Running Task IDs & Restart Counts

| Group | Task ID | Task Def | AZ | CPU/Mem | Status | Started (UTC) | Container Restarts |
| --- | --- | --- | --- | --- | --- | --- | ---: |
| `service:api` | `868f2ba82e134740a3f7013e9ba8ca98` | `tixflow72-api:3` | `ap-southeast-1a` | 512/1024 | RUNNING | `2026-12-13T02:08:29Z` | 0 |
| `service:api` | `8cd412c0805649808b1dac668d823380` | `tixflow72-api:3` | `ap-southeast-1b` | 512/1024 | RUNNING | `2026-12-13T02:08:39Z` | 0 |
| `service:web` | `c244fce2dded4b538d8bcc8b65e21f7c` | `tixflow72-web:2` | `ap-southeast-1a` | 256/512 | RUNNING | `2026-12-13T02:08:24Z` | 0 |
| `service:web` | `cb53bf4a70ec47fb9178c43c88863e69` | `tixflow72-web:2` | `ap-southeast-1b` | 256/512 | RUNNING | `2026-12-13T02:08:45Z` | 0 |
| `service:worker` | `748dd9bc2f7940b19bdb53d3ad1f2e7e` | `tixflow72-worker:3` | `ap-southeast-1b` | 256/512 | RUNNING | `2026-12-13T02:08:08Z` | 0 |

- **Stopped Tasks Visible in ECS:** 1 total (0 service tasks)
  - `dd3280306f8f4aeca841dfc42e090a08` (`family:tixflow72-init`): stopped `2026-12-13T02:05:59Z`, stopCode=`EssentialContainerExited`, containers=[init:exit=0]

## 2. ALB & Target Group Health

- **ALB:** `tixflow72` (`application`, `internet-facing`, state=`active`, AZs=ap-southeast-1a, ap-southeast-1b)

| Target Group | Port | Health Path | Total | States |
| --- | ---: | --- | ---: | --- |
| `tixflow72-api` | 4000 | `/api/v1/health/live` | 2 | healthy=2 |
| `tixflow72-web` | 3000 | `/` | 2 | healthy=2 |

## 3. ECS Application Auto Scaling & Alarms

| Resource | Min | Max | Scaling Policy | Metric | Target | In/Out Cooldown (s) |
| --- | ---: | ---: | --- | --- | ---: | --- |
| `service/tixflow72/api` | 2 | 4 | `tixflow72-api` | `ECSServiceAverageCPUUtilization` | 55.0 | 180/45 |
| `service/tixflow72/web` | 2 | 4 | `tixflow72-web` | `ECSServiceAverageCPUUtilization` | 55.0 | 180/45 |

- **Recent Scaling Activities:** 0
- **CloudWatch Alarms:**
  - `TargetTracking-service/tixflow72/api-AlarmHigh-f5cb0b92-9d35-40d4-93fe-d77dee82d9c9`: state=`OK` (updated `2026-12-13T02:11:56Z`, threshold=55.0)
  - `TargetTracking-service/tixflow72/api-AlarmLow-0364e63f-036d-4891-a4be-6d88470506d3`: state=`ALARM` (updated `2026-12-13T02:25:15Z`, threshold=49.5)
  - `TargetTracking-service/tixflow72/web-AlarmHigh-0bb157f2-3839-43f4-97c8-f45663735016`: state=`OK` (updated `2026-12-13T02:11:35Z`, threshold=55.0)
  - `TargetTracking-service/tixflow72/web-AlarmLow-3fb83ba2-9578-4aaa-bfcc-8cd4d734608b`: state=`ALARM` (updated `2026-12-13T02:25:01Z`, threshold=49.5)

## 4. RDS Baseline

- **Instance:** `tixflow72` | `postgres 16.13` | `db.t4g.micro` | status=`available` | AZ=`ap-southeast-1b` | MultiAZ=`False` | storage=`20GiB` (gp3, max=NoneGiB)

## 5. ElastiCache Valkey Baseline

- **Replication Group:** `tixflow72` | status=`available` | nodeType=`cache.t4g.small` | multiAZ=`enabled` | autoFailover=`enabled`

| Cluster ID | Role | Engine | Node Type | AZ | Status |
| --- | --- | --- | --- | --- | --- |
| `tixflow72-001` | primary | `valkey 9.1.0` | `cache.t4g.small` | `ap-southeast-1a` | available |
| `tixflow72-002` | replica | `valkey 9.1.0` | `cache.t4g.small` | `ap-southeast-1b` | available |

## 6. Recent 15-Minute CloudWatch Snapshot (60s Period)

| Metric | Points | Min | Avg | Max | Sum | Latest |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| ECS api CPU Avg (%) | 15 | 0.0501 | 0.1286 | 1.153 | 1.9283 | 1.153 |
| ECS api CPU Max (%) | 15 | 0.0984 | 0.3588 | 3.7256 | 5.3822 | 3.7256 |
| ECS api Mem Avg (%) | 15 | 12.9883 | 13.0377 | 13.1673 | 195.5648 | 13.1673 |
| ECS api Mem Max (%) | 15 | 14.2578 | 14.2773 | 14.5508 | 214.1601 | 14.5508 |
| ECS web CPU Avg (%) | 15 | 0.3018 | 0.6347 | 1.7737 | 9.5211 | 1.7737 |
| ECS web CPU Max (%) | 15 | 0.6235 | 1.3091 | 5.6951 | 19.6363 | 5.6951 |
| ECS web Mem Avg (%) | 15 | 25.8789 | 26.0992 | 26.2695 | 391.4876 | 26.2695 |
| ECS web Mem Max (%) | 15 | 26.5625 | 26.7448 | 26.7578 | 401.1719 | 26.7578 |
| ECS worker CPU Avg (%) | 15 | 0.1184 | 0.1626 | 0.2749 | 2.4388 | 0.1184 |
| ECS worker CPU Max (%) | 15 | 0.1423 | 0.217 | 0.49 | 3.2546 | 0.1423 |
| ECS worker Mem Avg (%) | 15 | 21.4844 | 21.5625 | 21.6797 | 323.4375 | 21.6797 |
| ECS worker Mem Max (%) | 15 | 21.4844 | 21.5625 | 21.6797 | 323.4375 | 21.6797 |
| ALB RequestCount Sum | 15 | 0 | 1 | 15 | 15 | 15 |
| ALB Target 2XX Sum | 1 | 15 | 15 | 15 | 15 | 15 |
| ALB TargetResponseTime Avg (s) | 1 | 0.1216 | 0.1216 | 0.1216 | 0.1216 | 0.1216 |
| ALB TargetResponseTime p50 (s) | 1 | 0.0211 | 0.0211 | 0.0211 | 0.0211 | 0.0211 |
| ALB TargetResponseTime p90 (s) | 1 | 0.2762 | 0.2762 | 0.2762 | 0.2762 | 0.2762 |
| ALB TargetResponseTime p95 (s) | 1 | 1.2102 | 1.2102 | 1.2102 | 1.2102 | 1.2102 |
| ALB TargetResponseTime p99 (s) | 1 | 1.2107 | 1.2107 | 1.2107 | 1.2107 | 1.2107 |
| ALB TargetResponseTime Max (s) | 1 | 1.2108 | 1.2108 | 1.2108 | 1.2108 | 1.2108 |
| ALB ActiveConnectionCount Avg | 1 | 3.75 | 3.75 | 3.75 | 3.75 | 3.75 |
| ALB ActiveConnectionCount Max | 1 | 0 | 0 | 0 | 0 | 0 |
| TG tixflow72-api HealthyHostCount Min | 15 | 2 | 2 | 2 | 30 | 2 |
| TG tixflow72-api HealthyHostCount Avg | 15 | 2 | 2 | 2 | 30 | 2 |
| TG tixflow72-api HealthyHostCount Max | 15 | 2 | 2 | 2 | 30 | 2 |
| TG tixflow72-api UnHealthyHostCount Max | 15 | 0 | 0 | 0 | 0 | 0 |
| TG tixflow72-api RequestCount Sum | 15 | 0 | 0.6 | 9 | 9 | 9 |
| TG tixflow72-api Target 2XX Sum | 1 | 9 | 9 | 9 | 9 | 9 |
| TG tixflow72-api RT Avg (s) | 1 | 0.0634 | 0.0634 | 0.0634 | 0.0634 | 0.0634 |
| TG tixflow72-api RT p95 (s) | 1 | 0.2714 | 0.2714 | 0.2714 | 0.2714 | 0.2714 |
| TG tixflow72-api RT p99 (s) | 1 | 0.2769 | 0.2769 | 0.2769 | 0.2769 | 0.2769 |
| TG tixflow72-web HealthyHostCount Min | 15 | 2 | 2 | 2 | 30 | 2 |
| TG tixflow72-web HealthyHostCount Avg | 15 | 2 | 2 | 2 | 30 | 2 |
| TG tixflow72-web HealthyHostCount Max | 15 | 2 | 2 | 2 | 30 | 2 |
| TG tixflow72-web UnHealthyHostCount Max | 15 | 0 | 0 | 0 | 0 | 0 |
| TG tixflow72-web RequestCount Sum | 15 | 0 | 0.4 | 6 | 6 | 6 |
| TG tixflow72-web Target 2XX Sum | 1 | 6 | 6 | 6 | 6 | 6 |
| TG tixflow72-web RT Avg (s) | 1 | 0.2089 | 0.2089 | 0.2089 | 0.2089 | 0.2089 |
| TG tixflow72-web RT p95 (s) | 1 | 1.2106 | 1.2106 | 1.2106 | 1.2106 | 1.2106 |
| TG tixflow72-web RT p99 (s) | 1 | 1.2108 | 1.2108 | 1.2108 | 1.2108 | 1.2108 |
| RDS DatabaseConnections Avg | 15 | 1 | 1 | 1 | 15 | 1 |
| RDS DatabaseConnections Max | 15 | 1 | 1 | 1 | 15 | 1 |
| RDS CPUUtilization Avg (%) | 15 | 4.06 | 4.5851 | 5.5222 | 68.7767 | 4.375 |
| RDS CPUUtilization Max (%) | 15 | 4.06 | 4.5851 | 5.5222 | 68.7767 | 4.375 |
| RDS FreeableMemory Min (B) | 15 | 205123584 | 208725606.4 | 214937600 | 3130884096 | 206905344 |
| RDS FreeStorageSpace Min (B) | 15 | 19991019520 | 20098632089.6 | 20192624640 | 301479481344 | 19991252992 |
| RDS ReadIOPS Avg | 15 | 0 | 0.1622 | 0.8165 | 2.4329 | 0.15 |
| RDS WriteIOPS Avg | 15 | 0.1832 | 4.0574 | 19.3448 | 60.8605 | 0.6167 |
| RDS ReadLatency Avg (s) | 15 | 0 | 0.0004 | 0.005 | 0.0056 | 0.0006 |
| RDS WriteLatency Avg (s) | 15 | 0 | 0.0006 | 0.0032 | 0.009 | 0 |
| RDS SwapUsage Max (B) | 15 | 491520 | 501896.5333 | 507904 | 7528448 | 495616 |
| RDS CPUCreditBalance Min | 3 | 1.3029 | 1.8455 | 2.3811 | 5.5365 | 2.3811 |
| Valkey tixflow72-001 CPU Avg (%) | 15 | 3.2833 | 3.6112 | 4.0039 | 54.168 | 3.6607 |
| Valkey tixflow72-001 CPU Max (%) | 15 | 3.2833 | 3.6112 | 4.0039 | 54.168 | 3.6607 |
| Valkey tixflow72-001 EngineCPU Avg (%) | 15 | 0.7 | 0.7134 | 0.7333 | 10.7008 | 0.7167 |
| Valkey tixflow72-001 EngineCPU Max (%) | 15 | 0.7 | 0.7134 | 0.7333 | 10.7008 | 0.7167 |
| Valkey tixflow72-001 MemUsage Max (%) | 15 | 0.9115 | 0.914 | 0.9157 | 13.7099 | 0.9153 |
| Valkey tixflow72-001 FreeableMemory Min (B) | 15 | 1371942912 | 1376528247.4667 | 1380950016 | 20647923712 | 1373491200 |
| Valkey tixflow72-001 CurrConnections Avg | 15 | 16 | 16.2 | 17 | 243 | 16 |
| Valkey tixflow72-001 CurrConnections Max | 15 | 16 | 16.2 | 17 | 243 | 16 |
| Valkey tixflow72-001 CacheHits Sum | 15 | 0 | 0 | 0 | 0 | 0 |
| Valkey tixflow72-001 CacheMisses Sum | 15 | 0 | 0 | 0 | 0 | 0 |
| Valkey tixflow72-001 Evictions Sum | 15 | 0 | 0 | 0 | 0 | 0 |
| Valkey tixflow72-001 CurrItems Max | 15 | 0 | 0 | 0 | 0 | 0 |
| Valkey tixflow72-001 ReplicationLag Max (s) | 15 | 0 | 0 | 0 | 0 | 0 |
| Valkey tixflow72-002 CPU Avg (%) | 15 | 3.0374 | 3.5016 | 4.0167 | 52.5233 | 3.7417 |
| Valkey tixflow72-002 CPU Max (%) | 15 | 3.0374 | 3.5016 | 4.0167 | 52.5233 | 3.7417 |
| Valkey tixflow72-002 EngineCPU Avg (%) | 15 | 0.7164 | 0.7335 | 0.7515 | 11.0024 | 0.7498 |
| Valkey tixflow72-002 EngineCPU Max (%) | 15 | 0.7164 | 0.7335 | 0.7515 | 11.0024 | 0.7498 |
| Valkey tixflow72-002 MemUsage Max (%) | 15 | 0.9107 | 0.9131 | 0.9144 | 13.6961 | 0.9144 |
| Valkey tixflow72-002 FreeableMemory Min (B) | 15 | 1338400768 | 1348523622.4 | 1353752576 | 20227854336 | 1338400768 |
| Valkey tixflow72-002 CurrConnections Avg | 15 | 6 | 6 | 6 | 90 | 6 |
| Valkey tixflow72-002 CurrConnections Max | 15 | 6 | 6 | 6 | 90 | 6 |
| Valkey tixflow72-002 CacheHits Sum | 15 | 0 | 0 | 0 | 0 | 0 |
| Valkey tixflow72-002 CacheMisses Sum | 15 | 0 | 0 | 0 | 0 | 0 |
| Valkey tixflow72-002 Evictions Sum | 15 | 0 | 0 | 0 | 0 | 0 |
| Valkey tixflow72-002 CurrItems Max | 15 | 0 | 0 | 0 | 0 | 0 |
| Valkey tixflow72-002 ReplicationLag Max (s) | 15 | 0 | 0.0007 | 0.001 | 0.011 | 0 |

