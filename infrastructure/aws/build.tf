resource "aws_s3_bucket" "src" { bucket_prefix = "tixflow72-src-" }
resource "aws_s3_bucket_public_access_block" "src" {
  bucket                  = aws_s3_bucket.src.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}
locals {
  zip = "../../.local/source.zip"
  tag = substr(filesha256(local.zip), 0, 16)
}
resource "aws_s3_object" "src" {
  bucket      = aws_s3_bucket.src.id
  key         = "source.zip"
  source      = local.zip
  source_hash = filesha256(local.zip)
}
resource "aws_ecr_repository" "app" {
  name         = local.name
  force_delete = true
}
resource "aws_cloudwatch_log_group" "app" {
  name              = "/tixflow72/demo"
  retention_in_days = 5
}
resource "aws_iam_role" "role" {
  for_each           = { build = "codebuild", execution = "ecs-tasks", obs = "ec2" }
  name               = "${local.name}-${each.key}"
  assume_role_policy = jsonencode({ Version = "2012-10-17", Statement = [{ Action = "sts:AssumeRole", Effect = "Allow", Principal = { Service = "${each.value}.amazonaws.com" } }] })
}
resource "aws_iam_role_policy" "build" {
  role = aws_iam_role.role["build"].id
  policy = jsonencode({ Version = "2012-10-17", Statement = [
    { Effect = "Allow", Action = ["logs:CreateLogStream", "logs:PutLogEvents"], Resource = "${aws_cloudwatch_log_group.app.arn}:*" },
    { Effect = "Allow", Action = ["s3:GetObject", "s3:GetObjectVersion"], Resource = aws_s3_object.src.arn },
    { Effect = "Allow", Action = ["s3:GetBucketLocation", "s3:GetBucketAcl"], Resource = aws_s3_bucket.src.arn },
    { Effect = "Allow", Action = ["ecr:GetAuthorizationToken"], Resource = "*" },
    { Effect = "Allow", Action = ["ecr:BatchCheckLayerAvailability", "ecr:CompleteLayerUpload", "ecr:InitiateLayerUpload", "ecr:PutImage", "ecr:UploadLayerPart"], Resource = aws_ecr_repository.app.arn }
  ] })
}
resource "aws_codebuild_project" "app" {
  name          = local.name
  service_role  = aws_iam_role.role["build"].arn
  build_timeout = 25
  artifacts { type = "NO_ARTIFACTS" }
  environment {
    type            = "LINUX_CONTAINER"
    compute_type    = "BUILD_GENERAL1_MEDIUM"
    image           = "aws/codebuild/standard:7.0"
    privileged_mode = true
  }
  logs_config {
    cloudwatch_logs {
      group_name  = aws_cloudwatch_log_group.app.name
      stream_name = "build"
    }
  }
  source {
    type     = "S3"
    location = "${aws_s3_bucket.src.id}/${aws_s3_object.src.key}"
    buildspec = yamlencode({ version = "0.2", phases = { build = { commands = [
      "aws ecr get-login-password | docker login --username AWS --password-stdin ${split("/", aws_ecr_repository.app.repository_url)[0]}",
      "docker build -f infrastructure/aws/Dockerfile --build-arg SITE=${local.site} -t ${local.image} .",
      "docker push ${local.image}"
    ] } } })
  }
  depends_on = [aws_iam_role_policy.build]
}
locals { image = "${aws_ecr_repository.app.repository_url}:${local.tag}" }
output "tag" { value = local.tag }
