mock_provider "aws" {
  mock_data "aws_availability_zones" {
    defaults = { names = ["ap-southeast-1a", "ap-southeast-1b"] }
  }
}
variables {
  account = "123456789012"
  keys    = { for key in ["edge", "ticket", "db", "redis", "jwt", "demo"] : key => sha256(key) }
}
run "bootstrap" {
  variables { live = false }
  command = plan
  assert {
    condition     = length(aws_ecs_service.svc) == 0 && length(aws_subnet.s) == 8
    error_message = "Bootstrap must keep services offline"
  }
}
run "serve" {
  command = plan
  variables { live = true }
  assert {
    condition     = length(aws_ecs_service.svc) == 3 && aws_appautoscaling_target.app["api"].max_capacity == 4
    error_message = "Invalid capacity"
  }
}
