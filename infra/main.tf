terraform {
  required_version = ">= 1.9.0, < 2.0.0"
  required_providers {
    aws = { source = "hashicorp/aws", version = "5.100.0" }
  }
}
provider "aws" { region = "ap-south-1" }
variable "bucket" { type = string }
variable "subnet_id" { type = string }
variable "security_group_id" { type = string }
variable "instance_profile" { type = string }
variable "ami_id" { type = string }
resource "aws_s3_bucket" "media" {
  bucket = var.bucket
  lifecycle { prevent_destroy = true }
}
resource "aws_s3_bucket_public_access_block" "media" {
  bucket = aws_s3_bucket.media.id
  block_public_acls = true
  ignore_public_acls = true
  block_public_policy = true
  restrict_public_buckets = true
}
resource "aws_s3_bucket_versioning" "media" {
  bucket = aws_s3_bucket.media.id
  versioning_configuration { status = "Enabled" }
}
resource "aws_ecr_repository" "app" {
  name = "instasnap"
  image_tag_mutability = "IMMUTABLE"
  image_scanning_configuration { scan_on_push = true }
}
resource "aws_instance" "app" {
  ami = var.ami_id
  instance_type = "t3.medium"
  subnet_id = var.subnet_id
  iam_instance_profile = var.instance_profile
  vpc_security_group_ids = [var.security_group_id]
  metadata_options {
    http_tokens = "required"
    http_put_response_hop_limit = 2
  }
  root_block_device { encrypted = true }
}
resource "aws_ebs_volume" "data" {
  availability_zone = aws_instance.app.availability_zone
  encrypted = true
  type = "gp3"
  size = 160
  lifecycle { prevent_destroy = true }
}
resource "aws_volume_attachment" "data" {
  device_name = "/dev/sdf"
  instance_id = aws_instance.app.id
  volume_id = aws_ebs_volume.data.id
}
