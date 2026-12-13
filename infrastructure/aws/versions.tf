terraform {
  required_version = ">= 1.10"
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "6.72.0"
    }
  }
}
variable "account" { type = string }
provider "aws" {
  region              = "ap-southeast-1"
  allowed_account_ids = [var.account]
  default_tags { tags = { Project = "tixflow72" } }
}
