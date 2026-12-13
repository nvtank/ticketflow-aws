# AWS CloudWatch & ECS Baseline Evidence

- **Captured At (UTC):** `2026-12-13T03:17:21Z`
- **Profile / Region / Account:** `tixflow` / `ap-southeast-1` / `********4773`
- **Baseline Metric Lookback (60s):** `2026-12-13T03:02:21Z` -> `2026-12-13T03:17:21Z`

## 1. ECS Services & Running Tasks

| Service | Status | Launch | Task Definition | Desired | Running | Pending |
| --- | --- | --- | --- | ---: | ---: | ---: |
| `api` | ACTIVE | FARGATE | `tixflow72-api:3` | 2 | 2 | 0 |
| `tix-perf-46d29a` | ACTIVE | FARGATE | `tix-perf-46d29a:1` | 1 | 1 | 0 |
| `web` | ACTIVE | FARGATE | `tixflow72-web:2` | 2 | 2 | 0 |
| `worker` | ACTIVE | FARGATE | `tixflow72-worker:3` | 1 | 1 | 0 |

### Running Task IDs & Restart Counts

| Group | Task ID | Task Def | AZ | CPU/Mem | Status | Started (UTC) | Container Restarts |
| --- | --- | --- | --- | --- | --- | --- | ---: |
| `service:api` | `868f2ba82e134740a3f7013e9ba8ca98` | `tixflow72-api:3` | `ap-southeast-1a` | 512/1024 | RUNNING | `2026-12-13T02:08:29Z` | 0 |
| `service:api` | `8cd412c0805649808b1dac668d823380` | `tixflow72-api:3` | `ap-southeast-1b` | 512/1024 | RUNNING | `2026-12-13T02:08:39Z` | 0 |
| `service:tix-perf-46d29a` | `0f927e1d565848928eadd59995f68333` | `tix-perf-46d29a:1` | `ap-southeast-1b` | 256/512 | RUNNING | `2026-12-13T03:17:22Z` | 0 |
| `service:web` | `c244fce2dded4b538d8bcc8b65e21f7c` | `tixflow72-web:2` | `ap-southeast-1a` | 256/512 | RUNNING | `2026-12-13T02:08:24Z` | 0 |
| `service:web` | `cb53bf4a70ec47fb9178c43c88863e69` | `tixflow72-web:2` | `ap-southeast-1b` | 256/512 | RUNNING | `2026-12-13T02:08:45Z` | 0 |
| `service:worker` | `748dd9bc2f7940b19bdb53d3ad1f2e7e` | `tixflow72-worker:3` | `ap-southeast-1b` | 256/512 | RUNNING | `2026-12-13T02:08:08Z` | 0 |

- **Stopped Tasks Visible in ECS:** 0 total (0 service tasks)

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
| `service/tixflow72/tix-perf-46d29a` | 1 | 2 | `tix-perf-46d29a` | `ECSServiceAverageCPUUtilization` | 55.0 | 180/45 |
| `service/tixflow72/web` | 2 | 4 | `tixflow72-web` | `ECSServiceAverageCPUUtilization` | 55.0 | 180/45 |

- **Recent Scaling Activities:** 0
- **CloudWatch Alarms:**
  - `TargetTracking-service/tixflow72/api-AlarmHigh-f5cb0b92-9d35-40d4-93fe-d77dee82d9c9`: state=`OK` (updated `2026-12-13T02:11:56Z`, threshold=55.0)
  - `TargetTracking-service/tixflow72/api-AlarmLow-0364e63f-036d-4891-a4be-6d88470506d3`: state=`ALARM` (updated `2026-12-13T02:25:15Z`, threshold=49.5)
  - `TargetTracking-service/tixflow72/tix-perf-46d29a-AlarmHigh-4e0ef21d-d10e-4d5b-8fb8-8161061e16bc`: state=`INSUFFICIENT_DATA` (updated `2026-12-13T03:16:10Z`, threshold=55.0)
  - `TargetTracking-service/tixflow72/tix-perf-46d29a-AlarmLow-fc865550-2faf-40db-82ac-cc7be8afcec0`: state=`INSUFFICIENT_DATA` (updated `2026-12-13T03:16:10Z`, threshold=49.5)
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
| ECS api CPU Avg (%) | 14 | 0.0399 | 0.0442 | 0.0507 | 0.6189 | 0.045 |
| ECS api CPU Max (%) | 14 | 0.081 | 0.0937 | 0.1101 | 1.312 | 0.0959 |
| ECS api Mem Avg (%) | 14 | 16.8457 | 16.8457 | 16.8457 | 235.8398 | 16.8457 |
| ECS api Mem Max (%) | 14 | 17.5781 | 17.5781 | 17.5781 | 246.0938 | 17.5781 |
| ECS web CPU Avg (%) | 14 | 0.5875 | 0.6734 | 1.2378 | 9.4275 | 0.5905 |
| ECS web CPU Max (%) | 14 | 0.7012 | 1.0584 | 4.2161 | 14.8183 | 0.7739 |
| ECS web Mem Avg (%) | 14 | 27.5391 | 27.5914 | 27.6367 | 386.2793 | 27.6367 |
| ECS web Mem Max (%) | 14 | 27.5391 | 27.6507 | 27.7344 | 387.1094 | 27.7344 |
| ECS worker CPU Avg (%) | 14 | 0.1137 | 0.1256 | 0.155 | 1.758 | 0.1309 |
| ECS worker CPU Max (%) | 14 | 0.1339 | 0.1559 | 0.2161 | 2.1825 | 0.1664 |
| ECS worker Mem Avg (%) | 14 | 21.875 | 21.875 | 21.875 | 306.25 | 21.875 |
| ECS worker Mem Max (%) | 14 | 21.875 | 21.875 | 21.875 | 306.25 | 21.875 |
| ALB RequestCount Sum | 15 | 0 | 0 | 0 | 0 | 0 |
| TG tixflow72-api HealthyHostCount Min | 15 | 2 | 2 | 2 | 30 | 2 |
| TG tixflow72-api HealthyHostCount Avg | 15 | 2 | 2 | 2 | 30 | 2 |
| TG tixflow72-api HealthyHostCount Max | 15 | 2 | 2 | 2 | 30 | 2 |
| TG tixflow72-api UnHealthyHostCount Max | 15 | 0 | 0 | 0 | 0 | 0 |
| TG tixflow72-api RequestCount Sum | 15 | 0 | 0 | 0 | 0 | 0 |
| TG tixflow72-web HealthyHostCount Min | 15 | 2 | 2 | 2 | 30 | 2 |
| TG tixflow72-web HealthyHostCount Avg | 15 | 2 | 2 | 2 | 30 | 2 |
| TG tixflow72-web HealthyHostCount Max | 15 | 2 | 2 | 2 | 30 | 2 |
| TG tixflow72-web UnHealthyHostCount Max | 15 | 0 | 0 | 0 | 0 | 0 |
| TG tixflow72-web RequestCount Sum | 15 | 0 | 0 | 0 | 0 | 0 |
| RDS DatabaseConnections Avg | 15 | 1 | 1 | 1 | 15 | 1 |
| RDS DatabaseConnections Max | 15 | 1 | 1 | 1 | 15 | 1 |
| RDS CPUUtilization Avg (%) | 14 | 3.9853 | 4.4137 | 5.1429 | 61.7915 | 4.0857 |
| RDS CPUUtilization Max (%) | 14 | 3.9853 | 4.4137 | 5.1429 | 61.7915 | 4.0857 |
| RDS FreeableMemory Min (B) | 15 | 189243392 | 194558907.7333 | 207966208 | 2918383616 | 190795776 |
| RDS FreeStorageSpace Min (B) | 15 | 19588222976 | 19655573230.9333 | 19722719232 | 294833598464 | 19588222976 |
| RDS ReadIOPS Avg | 15 | 0 | 0.1345 | 0.7338 | 2.0169 | 0 |
| RDS WriteIOPS Avg | 15 | 0.1832 | 4.1221 | 10.3052 | 61.8312 | 10.3052 |
| RDS ReadLatency Avg (s) | 15 | 0 | 0.0004 | 0.005 | 0.006 | 0 |
| RDS WriteLatency Avg (s) | 15 | 0 | 0.0012 | 0.0042 | 0.0186 | 0.0032 |
| RDS SwapUsage Max (B) | 15 | 495616 | 499438.9333 | 503808 | 7491584 | 499712 |
| RDS CPUCreditBalance Min | 3 | 4.6295 | 5.1824 | 5.7382 | 15.5472 | 5.7382 |
| Valkey tixflow72-001 CPU Avg (%) | 14 | 3.2083 | 3.5102 | 3.9583 | 49.1423 | 3.3595 |
| Valkey tixflow72-001 CPU Max (%) | 14 | 3.2083 | 3.5102 | 3.9583 | 49.1423 | 3.3595 |
| Valkey tixflow72-001 EngineCPU Avg (%) | 15 | 0.6985 | 0.7101 | 0.7183 | 10.6509 | 0.7167 |
| Valkey tixflow72-001 EngineCPU Max (%) | 15 | 0.6985 | 0.7101 | 0.7183 | 10.6509 | 0.7167 |
| Valkey tixflow72-001 MemUsage Max (%) | 15 | 0.9221 | 0.9252 | 0.928 | 13.8773 | 0.928 |
| Valkey tixflow72-001 FreeableMemory Min (B) | 15 | 1322328064 | 1325788364.8 | 1329016832 | 19886825472 | 1322328064 |
| Valkey tixflow72-001 CurrConnections Avg | 15 | 16 | 16.4 | 17 | 246 | 17 |
| Valkey tixflow72-001 CurrConnections Max | 15 | 16 | 16.4 | 17 | 246 | 17 |
| Valkey tixflow72-001 CacheHits Sum | 15 | 0 | 0 | 0 | 0 | 0 |
| Valkey tixflow72-001 CacheMisses Sum | 15 | 0 | 0 | 0 | 0 | 0 |
| Valkey tixflow72-001 Evictions Sum | 15 | 0 | 0 | 0 | 0 | 0 |
| Valkey tixflow72-001 CurrItems Max | 15 | 0 | 0 | 0 | 0 | 0 |
| Valkey tixflow72-001 ReplicationLag Max (s) | 15 | 0 | 0 | 0 | 0 | 0 |
| Valkey tixflow72-002 CPU Avg (%) | 15 | 3.0583 | 3.4151 | 3.9221 | 51.2266 | 3.25 |
| Valkey tixflow72-002 CPU Max (%) | 15 | 3.0583 | 3.4151 | 3.9221 | 51.2266 | 3.25 |
| Valkey tixflow72-002 EngineCPU Avg (%) | 15 | 0.7165 | 0.7333 | 0.7498 | 10.9998 | 0.7315 |
| Valkey tixflow72-002 EngineCPU Max (%) | 15 | 0.7165 | 0.7333 | 0.7498 | 10.9998 | 0.7315 |
| Valkey tixflow72-002 MemUsage Max (%) | 15 | 0.92 | 0.9231 | 0.9264 | 13.8462 | 0.9254 |
| Valkey tixflow72-002 FreeableMemory Min (B) | 15 | 1332899840 | 1334791372.8 | 1337147392 | 20021870592 | 1332899840 |
| Valkey tixflow72-002 CurrConnections Avg | 15 | 6 | 6 | 6 | 90 | 6 |
| Valkey tixflow72-002 CurrConnections Max | 15 | 6 | 6 | 6 | 90 | 6 |
| Valkey tixflow72-002 CacheHits Sum | 15 | 0 | 0 | 0 | 0 | 0 |
| Valkey tixflow72-002 CacheMisses Sum | 15 | 0 | 0 | 0 | 0 | 0 |
| Valkey tixflow72-002 Evictions Sum | 15 | 0 | 0 | 0 | 0 | 0 |
| Valkey tixflow72-002 CurrItems Max | 15 | 0 | 0 | 0 | 0 | 0 |
| Valkey tixflow72-002 ReplicationLag Max (s) | 15 | 0 | 0.0007 | 0.001 | 0.01 | 0.001 |

