terraform {
  required_version = ">= 1.9.0, < 2.0.0"
  required_providers {
    aws = { source = "hashicorp/aws", version = "5.100.0" }
  }
}
variable "owner" { type = string }
variable "project_number" { type = string }
variable "instance_type" { type = string }
variable "root_gib" { type = number }
variable "data_gib" { type = number }
provider "aws" {
  region              = "ap-south-1"
  allowed_account_ids = [var.project_number]
  default_tags {
    tags = { Project = "InstaSnap", Environment = "production", Owner = var.owner, ManagedBy = "Terraform" }
  }
}
# No operator input can enable cloud resources until a reviewed change replaces this gate.
variable "cloud_authorized" {
  type    = bool
  default = false
  validation {
    condition     = !var.cloud_authorized
    error_message = "No verified cloud envelope. See docs/free-tier-deployment-plan.md."
  }
}
variable "bucket" { type = string }
variable "subnet_id" { type = string }
variable "security_group_id" { type = string }
variable "instance_profile" { type = string }
variable "ami_id" { type = string }
resource "aws_s3_bucket" "media" {
  count  = var.cloud_authorized ? 1 : 0
  bucket = var.bucket
  lifecycle { prevent_destroy = true }
}
resource "aws_s3_bucket_public_access_block" "media" {
  count                   = var.cloud_authorized ? 1 : 0
  bucket                  = aws_s3_bucket.media[0].id
  block_public_acls       = true
  ignore_public_acls      = true
  block_public_policy     = true
  restrict_public_buckets = true
}
resource "aws_s3_bucket_versioning" "media" {
  count  = var.cloud_authorized ? 1 : 0
  bucket = aws_s3_bucket.media[0].id
  versioning_configuration { status = "Enabled" }
}
resource "aws_ecr_repository" "app" {
  count                = var.cloud_authorized ? 1 : 0
  name                 = "instasnap"
  image_tag_mutability = "IMMUTABLE"
  image_scanning_configuration { scan_on_push = true }
}
resource "aws_instance" "app" {
  count         = var.cloud_authorized ? 1 : 0
  ami           = var.ami_id
  instance_type = var.instance_type
  monitoring    = false
  dynamic "credit_specification" {
    for_each = startswith(var.instance_type, "t") ? [1] : []
    content { cpu_credits = "standard" }
  }
  subnet_id              = var.subnet_id
  iam_instance_profile   = var.instance_profile
  vpc_security_group_ids = [var.security_group_id]
  metadata_options {
    http_tokens                 = "required"
    http_put_response_hop_limit = 2
  }
  root_block_device {
    encrypted   = true
    volume_type = "gp3"
    volume_size = var.root_gib
  }
}
resource "aws_ebs_volume" "data" {
  count             = var.cloud_authorized ? 1 : 0
  availability_zone = aws_instance.app[0].availability_zone
  encrypted         = true
  type              = "gp3"
  size              = var.data_gib
  lifecycle { prevent_destroy = true }
}
resource "aws_volume_attachment" "data" {
  count       = var.cloud_authorized ? 1 : 0
  device_name = "/dev/sdf"
  instance_id = aws_instance.app[0].id
  volume_id   = aws_ebs_volume.data[0].id
}
