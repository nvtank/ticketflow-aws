variable "live" {
  type    = bool
  default = false
}
locals {
  secrets = {
    DATABASE_URL       = "postgresql://tixflow:${var.keys["db"]}@${aws_db_instance.db.address}:5432/tickets?sslmode=verify-full&sslrootcert=/opt/rds.pem"
    REDIS_URL          = "rediss://:${var.keys["redis"]}@${aws_elasticache_replication_group.cache.primary_endpoint_address}:6379"
    JWT_SECRET         = var.keys["jwt"]
    TICKET_SIGNING_KEY = var.keys["ticket"]
    DEMO_PASSWORD      = var.keys["demo"]
  }
  services = { api = 4000, web = 3000, worker = 0 }
}
resource "aws_ssm_parameter" "secret" {
  for_each = toset(nonsensitive(keys(local.secrets)))
  name     = "/tixflow72/${each.value}"
  type     = "SecureString"
  value    = local.secrets[each.value]
}
resource "aws_iam_role_policy_attachment" "exec" {
  role       = aws_iam_role.role["execution"].name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AmazonECSTaskExecutionRolePolicy"
}
resource "aws_iam_role_policy" "secrets" {
  role   = aws_iam_role.role["execution"].id
  policy = jsonencode({ Version = "2012-10-17", Statement = [{ Effect = "Allow", Action = ["ssm:GetParameters"], Resource = concat([for p in aws_ssm_parameter.secret : p.arn], values(local.payos_parameters)) }] })
}
resource "aws_ecs_cluster" "app" { name = local.name }
resource "aws_ecs_task_definition" "app" {
  for_each                 = merge(local.services, { init = 0 })
  family                   = "${local.name}-${each.key}"
  requires_compatibilities = ["FARGATE"]
  network_mode             = "awsvpc"
  cpu                      = contains(["api", "init"], each.key) ? "512" : "256"
  memory                   = contains(["api", "init"], each.key) ? "1024" : "512"
  execution_role_arn       = aws_iam_role.role["execution"].arn
  container_definitions = jsonencode([{
    name         = each.key, image = local.image, essential = true,
    portMappings = each.value == 0 ? [] : [{ containerPort = each.value }],
    command      = each.key == "web" ? ["node", "apps/web/node_modules/next/dist/bin/next", "start", "apps/web", "-H", "0.0.0.0"] : each.key == "init" ? ["sh", "-ec", "cd apps/api && node node_modules/prisma/build/index.js migrate deploy && NODE_ENV=test node dist/seed.js && TIXFLOW_AWS_DEMO_SEED=1 NODE_ENV=test node dist/discovery/seed-concerts.js"] : ["node", "apps/api/dist/main.js"],
    environment  = [for k, v in merge({ NODE_ENV = "production", TIXFLOW_ECS = "true", SOCKET_REDIS_ADAPTER = "true", CORS_ORIGINS = local.site, PAYMENT_RETURN_ORIGIN = local.site, PAYMENT_PROVIDER = var.payos_enabled && contains(["api", "worker"], each.key) ? "payos" : "disabled" }, each.key == "worker" ? {} : { HOLD_RECONCILE_INTERVAL_MS = "0", PAYMENT_RECONCILE_INTERVAL_MS = "0", NOTIFICATION_INTERVAL_MS = "0" }) : { name = k, value = v }],
    secrets = concat(
      [for k, p in aws_ssm_parameter.secret : { name = k, valueFrom = p.arn } if each.key != "web" && (k != "DEMO_PASSWORD" || each.key == "init")],
      [for k, arn in local.payos_parameters : { name = k, valueFrom = arn } if contains(["api", "worker"], each.key)]
    ),
    logConfiguration = { logDriver = "awslogs", options = { "awslogs-group" = aws_cloudwatch_log_group.app.name, "awslogs-region" = "ap-southeast-1", "awslogs-stream-prefix" = "ecs" } }
  }])
}
resource "aws_ecs_service" "svc" {
  for_each                           = var.live ? local.services : {}
  name                               = each.key
  cluster                            = aws_ecs_cluster.app.id
  task_definition                    = aws_ecs_task_definition.app[each.key].arn
  desired_count                      = each.key == "worker" ? 1 : 2
  launch_type                        = "FARGATE"
  deployment_maximum_percent         = each.key == "worker" ? 100 : 200
  deployment_minimum_healthy_percent = each.key == "worker" ? 0 : 100
  health_check_grace_period_seconds  = each.key == "worker" ? null : 120
  network_configuration {
    subnets         = slice(aws_subnet.s[*].id, 2, 4)
    security_groups = [aws_security_group.sg[each.key == "web" ? "web" : "api"].id]
  }
  dynamic "load_balancer" {
    for_each = each.value == 0 ? [] : [each.value]
    content {
      container_name   = each.key
      container_port   = each.value
      target_group_arn = aws_lb_target_group.app[each.key].arn
    }
  }
  lifecycle { ignore_changes = [desired_count] }
  depends_on = [aws_lb_listener_rule.app, aws_iam_role_policy.secrets, aws_iam_role_policy_attachment.exec]
}
resource "aws_appautoscaling_target" "app" {
  for_each           = var.live ? { web = 4, api = 4 } : {}
  min_capacity       = 2
  max_capacity       = each.value
  resource_id        = "service/${aws_ecs_cluster.app.name}/${aws_ecs_service.svc[each.key].name}"
  scalable_dimension = "ecs:service:DesiredCount"
  service_namespace  = "ecs"
}
resource "aws_appautoscaling_policy" "cpu" {
  for_each           = aws_appautoscaling_target.app
  name               = "tixflow72-${each.key}"
  policy_type        = "TargetTrackingScaling"
  resource_id        = each.value.resource_id
  scalable_dimension = each.value.scalable_dimension
  service_namespace  = "ecs"
  target_tracking_scaling_policy_configuration {
    target_value       = 55
    scale_in_cooldown  = 180
    scale_out_cooldown = 45
    predefined_metric_specification { predefined_metric_type = "ECSServiceAverageCPUUtilization" }
  }
}
output "init_network" { value = jsonencode({ awsvpcConfiguration = { subnets = slice(aws_subnet.s[*].id, 2, 4), securityGroups = [aws_security_group.sg["api"].id] } }) }
output "init_task" { value = aws_ecs_task_definition.app["init"].arn }
