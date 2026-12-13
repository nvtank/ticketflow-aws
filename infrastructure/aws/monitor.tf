data "aws_ssm_parameter" "ami" { name = "/aws/service/ami-amazon-linux-latest/al2023-ami-kernel-default-x86_64" }
resource "aws_iam_role_policy_attachment" "ssm" {
  role       = aws_iam_role.role["obs"].name
  policy_arn = "arn:aws:iam::aws:policy/AmazonSSMManagedInstanceCore"
}
resource "aws_iam_role_policy" "observe" {
  role = aws_iam_role.role["obs"].id
  policy = jsonencode({ Version = "2012-10-17", Statement = [
    { Effect = "Allow", Action = ["ecs:ListTasks", "ecs:DescribeTasks"], Resource = "*", Condition = { ArnEquals = { "ecs:cluster" = aws_ecs_cluster.app.arn } } },
  { Effect = "Allow", Action = ["cloudwatch:GetMetricData", "cloudwatch:ListMetrics", "ec2:DescribeRegions"], Resource = "*" }] })
}
resource "aws_iam_instance_profile" "obs" {
  name = local.name
  role = aws_iam_role.role["obs"].name
}
resource "aws_instance" "obs" {
  ami                    = data.aws_ssm_parameter.ami.value
  instance_type          = "t3.small"
  subnet_id              = aws_subnet.s[6].id
  iam_instance_profile   = aws_iam_instance_profile.obs.name
  vpc_security_group_ids = [aws_security_group.sg["obs"].id]
  metadata_options { http_tokens = "required" }
  root_block_device {
    volume_type = "gp3"
    volume_size = 30
    encrypted   = true
  }
  tags                        = { Name = "tixflow72-monitor" }
  user_data                   = file("monitor.sh")
  user_data_replace_on_change = true
  depends_on                  = [aws_route.private, aws_route_table_association.rt, aws_iam_role_policy_attachment.ssm]
}
output "monitor" { value = aws_instance.obs.id }
