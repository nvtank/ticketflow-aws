resource "aws_lb" "lb" {
  name                       = local.name
  subnets                    = slice(aws_subnet.s[*].id, 0, 2)
  security_groups            = [aws_security_group.sg["alb"].id]
  idle_timeout               = 120
  drop_invalid_header_fields = true
  depends_on                 = [aws_internet_gateway.main]
}
resource "aws_lb_target_group" "app" {
  for_each             = { web = 3000, api = 4000 }
  name                 = "${local.name}-${each.key}"
  port                 = each.value
  protocol             = "HTTP"
  target_type          = "ip"
  vpc_id               = aws_vpc.main.id
  deregistration_delay = 30
  health_check {
    path              = each.key == "api" ? "/api/v1/health/live" : "/"
    matcher           = "200-399"
    interval          = 20
    healthy_threshold = 2
  }
}
resource "aws_lb_listener" "http" {
  load_balancer_arn = aws_lb.lb.arn
  port              = 80
  protocol          = "HTTP"
  default_action {
    type = "fixed-response"
    fixed_response {
      content_type = "text/plain"
      status_code  = "403"
    }
  }
}
resource "aws_lb_listener_rule" "app" {
  for_each     = aws_lb_target_group.app
  listener_arn = aws_lb_listener.http.arn
  priority     = each.key == "api" ? 10 : 20
  action {
    type             = "forward"
    target_group_arn = each.value.arn
  }
  condition {
    http_header {
      http_header_name = "X-Tix-Origin"
      values           = [var.keys["edge"]]
    }
  }
  condition {
    path_pattern { values = each.key == "api" ? ["/api/v1/*", "/socket.io/*"] : ["/*"] }
  }
}
data "aws_cloudfront_cache_policy" "off" { name = "Managed-CachingDisabled" }
data "aws_cloudfront_cache_policy" "on" { name = "Managed-CachingOptimized" }
data "aws_cloudfront_origin_request_policy" "all" { name = "Managed-AllViewer" }
resource "aws_cloudfront_distribution" "edge" {
  enabled         = true
  comment         = local.name
  is_ipv6_enabled = true
  origin {
    origin_id   = "alb"
    domain_name = aws_lb.lb.dns_name
    custom_header {
      name  = "X-Tix-Origin"
      value = var.keys["edge"]
    }
    custom_origin_config {
      http_port              = 80
      https_port             = 443
      origin_protocol_policy = "http-only"
      origin_ssl_protocols   = ["TLSv1.2"]
    }
  }
  default_cache_behavior {
    target_origin_id         = "alb"
    viewer_protocol_policy   = "redirect-to-https"
    allowed_methods          = ["GET", "HEAD", "OPTIONS", "POST", "DELETE", "PUT", "PATCH"]
    cached_methods           = ["GET", "HEAD"]
    cache_policy_id          = data.aws_cloudfront_cache_policy.off.id
    origin_request_policy_id = data.aws_cloudfront_origin_request_policy.all.id
    compress                 = true
  }
  dynamic "ordered_cache_behavior" {
    for_each = ["/_next/static/*", "/images/*"]
    content {
      path_pattern           = ordered_cache_behavior.value
      target_origin_id       = "alb"
      viewer_protocol_policy = "redirect-to-https"
      allowed_methods        = ["GET", "HEAD"]
      cached_methods         = ["GET", "HEAD"]
      compress               = true
      cache_policy_id        = data.aws_cloudfront_cache_policy.on.id
    }
  }
  restrictions {
    geo_restriction { restriction_type = "none" }
  }
  viewer_certificate { cloudfront_default_certificate = true }
}
locals { site = "https://${aws_cloudfront_distribution.edge.domain_name}" }
output "site" { value = local.site }
