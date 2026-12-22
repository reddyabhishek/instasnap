terraform {
  required_version = ">= 1.13.5, < 2.0.0"
  required_providers {
    aws = { source = "hashicorp/aws", version = "6.75.0" }
  }
}
variable "project_number" {
  type      = string
  sensitive = true
}
variable "cloud_authorized" {
  type    = bool
  default = false
}
provider "aws" {
  region              = "ap-south-1"
  allowed_account_ids = [var.project_number]
  default_tags {
    tags = { Project = "InstaSnap", Environment = "production", Owner = "reddyabhishek", ManagedBy = "Terraform" }
  }
}
resource "aws_eip" "shoot" {
  domain = "vpc"
  tags   = { Name = "instasnap-shoot" }
  lifecycle {
    prevent_destroy = true
    precondition {
      condition     = var.cloud_authorized
      error_message = "Refresh Free plan and balance before provisioning."
    }
  }
}
output "shoot_ip" { value = aws_eip.shoot.public_ip }
