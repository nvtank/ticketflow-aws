locals {
  name   = "tixflow72"
  layers = ["public", "app", "data", "obs"]
  azs    = slice(data.aws_availability_zones.available.names, 0, 2)
}
data "aws_availability_zones" "available" { state = "available" }
resource "aws_vpc" "main" {
  cidr_block           = "10.0.0.0/16"
  enable_dns_hostnames = true
  tags                 = { Name = local.name }
}
resource "aws_internet_gateway" "main" { vpc_id = aws_vpc.main.id }
resource "aws_subnet" "s" {
  count             = 8
  vpc_id            = aws_vpc.main.id
  availability_zone = local.azs[count.index % 2]
  cidr_block        = cidrsubnet(aws_vpc.main.cidr_block, 8, floor(count.index / 2) * 10 + count.index % 2)
  tags              = { Name = "${local.name}-${local.layers[floor(count.index / 2)]}-${count.index % 2}" }
}
resource "aws_eip" "nat" {
  count  = 2
  domain = "vpc"
}
resource "aws_nat_gateway" "nat" {
  count         = 2
  allocation_id = aws_eip.nat[count.index].id
  subnet_id     = aws_subnet.s[count.index].id
  depends_on    = [aws_internet_gateway.main]
}
resource "aws_route_table" "rt" {
  count  = 4
  vpc_id = aws_vpc.main.id
}
resource "aws_route" "internet" {
  route_table_id         = aws_route_table.rt[0].id
  destination_cidr_block = "0.0.0.0/0"
  gateway_id             = aws_internet_gateway.main.id
}
resource "aws_route" "private" {
  count                  = 2
  route_table_id         = aws_route_table.rt[count.index + 1].id
  destination_cidr_block = "0.0.0.0/0"
  nat_gateway_id         = aws_nat_gateway.nat[count.index].id
}
resource "aws_route_table_association" "rt" {
  count          = 8
  subnet_id      = aws_subnet.s[count.index].id
  route_table_id = aws_route_table.rt[[0, 0, 1, 2, 3, 3, 1, 2][count.index]].id
}
resource "aws_vpc_endpoint" "s3" {
  vpc_id          = aws_vpc.main.id
  service_name    = "com.amazonaws.ap-southeast-1.s3"
  route_table_ids = slice(aws_route_table.rt[*].id, 1, 3)
}
resource "aws_security_group" "sg" {
  for_each = toset(["alb", "api", "web", "db", "obs"])
  vpc_id   = aws_vpc.main.id
  name     = "${local.name}-${each.key}"
  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }
}
data "aws_ec2_managed_prefix_list" "cf" { name = "com.amazonaws.global.cloudfront.origin-facing" }
resource "aws_vpc_security_group_ingress_rule" "edge" {
  security_group_id = aws_security_group.sg["alb"].id
  prefix_list_id    = data.aws_ec2_managed_prefix_list.cf.id
  from_port         = 80
  to_port           = 80
  ip_protocol       = "tcp"
}
resource "aws_vpc_security_group_ingress_rule" "internal" {
  for_each                     = { "3000" = ["web", "alb"], "4000" = ["api", "alb"], "9101" = ["api", "obs"], "5432" = ["db", "api"], "6379" = ["db", "api"] }
  security_group_id            = aws_security_group.sg[each.value[0]].id
  referenced_security_group_id = aws_security_group.sg[each.value[1]].id
  from_port                    = tonumber(each.key)
  to_port                      = tonumber(each.key)
  ip_protocol                  = "tcp"
}
variable "keys" {
  type      = map(string)
  sensitive = true
}
resource "aws_db_subnet_group" "db" {
  name       = local.name
  subnet_ids = slice(aws_subnet.s[*].id, 4, 6)
}
resource "terraform_data" "snapshot_suffix" {
  input = formatdate("YYYYMMDDhhmmss", timestamp())
  lifecycle {
    ignore_changes = [input]
  }
}
resource "aws_db_instance" "db" {
  identifier                = local.name
  engine                    = "postgres"
  engine_version            = "16"
  instance_class            = "db.t4g.micro"
  allocated_storage         = 20
  storage_type              = "gp3"
  storage_encrypted         = true
  multi_az                  = false
  username                  = "tixflow"
  password                  = var.keys["db"]
  db_name                   = "tickets"
  db_subnet_group_name      = aws_db_subnet_group.db.name
  vpc_security_group_ids    = [aws_security_group.sg["db"].id]
  publicly_accessible       = false
  backup_retention_period   = 1
  skip_final_snapshot       = false
  final_snapshot_identifier = "tixflow72-final-${terraform_data.snapshot_suffix.output}-${substr(sha256(var.account), 0, 8)}"
}
resource "aws_elasticache_subnet_group" "db" {
  name       = local.name
  subnet_ids = slice(aws_subnet.s[*].id, 4, 6)
}
resource "aws_elasticache_replication_group" "cache" {
  replication_group_id       = local.name
  description                = "Tixflow waiting room"
  engine                     = "valkey"
  node_type                  = "cache.t4g.small"
  num_cache_clusters         = 2
  automatic_failover_enabled = true
  multi_az_enabled           = true
  at_rest_encryption_enabled = true
  transit_encryption_enabled = true
  auth_token                 = var.keys["redis"]
  subnet_group_name          = aws_elasticache_subnet_group.db.name
  security_group_ids         = [aws_security_group.sg["db"].id]
}
