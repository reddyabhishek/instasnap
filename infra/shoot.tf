variable "hostname" {
  type = string
  validation {
    condition     = can(regex("^[a-z0-9.-]+$", var.hostname))
    error_message = "Supply the verified DNS name."
  }
}
variable "owner_verifier" {
  sensitive = true
  type      = string
  validation {
    condition     = can(regex("^[a-f0-9]{64}:[a-f0-9]{128}$", var.owner_verifier))
    error_message = "Expected an owner password verifier only."
  }
}
variable "backup_recipient" { type = string }
variable "subnet_id" { type = string }
variable "vpc_id" { type = string }
variable "ami_id" { type = string }
locals {
  bucket     = "instasnap-shoot-${var.project_number}-aps1"
  policy_dir = "${path.module}/shoot/policies"
  github     = replace(file("${local.policy_dir}/githubTrust.json"), "PROJECT", var.project_number)
}
resource "aws_s3_bucket" "private" {
  bucket = local.bucket
  lifecycle { prevent_destroy = true }
}
resource "aws_s3_bucket_versioning" "private" {
  bucket = aws_s3_bucket.private.id
  versioning_configuration { status = "Enabled" }
}
resource "aws_s3_bucket_public_access_block" "private" {
  bucket                  = aws_s3_bucket.private.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}
resource "aws_s3_bucket_lifecycle_configuration" "releases" {
  bucket = aws_s3_bucket.private.id
  rule {
    id     = "expire-release-transport"
    status = "Enabled"
    filter { prefix = "releases/" }
    expiration { days = 2 }
    noncurrent_version_expiration { noncurrent_days = 1 }
    abort_incomplete_multipart_upload { days_after_initiation = 1 }
  }
}
resource "aws_iam_role" "host" {
  name               = "InstaSnapHost"
  assume_role_policy = file("${local.policy_dir}/hostTrust.json")
}
resource "aws_iam_role_policy_attachment" "ssm" {
  role       = aws_iam_role.host.name
  policy_arn = "arn:aws:iam::aws:policy/AmazonSSMManagedInstanceCore"
}
resource "aws_iam_role_policy" "storage" {
  name   = "InstaSnapStorage"
  role   = aws_iam_role.host.name
  policy = replace(replace(file("${local.policy_dir}/hostIO.json"), "BUCKET", local.bucket), "PROJECT", var.project_number)
}
resource "aws_iam_instance_profile" "host" {
  name = "InstaSnapHost"
  role = aws_iam_role.host.name
}
resource "aws_iam_openid_connect_provider" "github" {
  url            = "https://token.actions.githubusercontent.com"
  client_id_list = ["sts.amazonaws.com"]
}
resource "aws_iam_role" "pipeline" {
  depends_on         = [aws_iam_openid_connect_provider.github]
  for_each           = toset(["publish", "deploy"])
  name               = "InstaSnap-${each.key}"
  assume_role_policy = local.github
}
resource "aws_iam_role_policy" "publish" {
  name   = "ReleaseUpload"
  role   = aws_iam_role.pipeline["publish"].name
  policy = replace(file("${local.policy_dir}/publish.json"), "BUCKET", local.bucket)
}
resource "aws_iam_role_policy" "deploy" {
  name   = "ReleaseCommand"
  role   = aws_iam_role.pipeline["deploy"].name
  policy = replace(replace(replace(replace(file("${local.policy_dir}/deploy.json"), "PROJECT", var.project_number), "INSTANCE", aws_instance.shoot.id), "BUCKET", local.bucket), "ASSOC", aws_ssm_association.dispatch.association_id)
}
resource "aws_security_group" "https" {
  name        = "instasnap-shoot-web"
  description = "TLS and ACME only"
  vpc_id      = var.vpc_id
  dynamic "ingress" {
    for_each = [80, 443]
    content {
      protocol    = "tcp"
      from_port   = ingress.value
      to_port     = ingress.value
      cidr_blocks = ["0.0.0.0/0"]
    }
  }
  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }
}
resource "aws_instance" "shoot" {
  depends_on                           = [aws_iam_role_policy_attachment.ssm, aws_iam_role_policy.storage, aws_s3_bucket_public_access_block.private]
  ami                                  = var.ami_id
  instance_type                        = "t3.small"
  subnet_id                            = var.subnet_id
  associate_public_ip_address          = true
  vpc_security_group_ids               = [aws_security_group.https.id]
  iam_instance_profile                 = aws_iam_instance_profile.host.name
  disable_api_termination              = true
  instance_initiated_shutdown_behavior = "stop"
  tags                                 = { Name = "instasnap-shoot" }
  monitoring                           = false
  credit_specification { cpu_credits = "standard" }
  metadata_options {
    http_tokens                 = "required"
    http_put_response_hop_limit = 1
  }
  root_block_device {
    encrypted             = true
    volume_size           = 30
    volume_type           = "gp3"
    delete_on_termination = false
  }
  user_data = templatefile("${path.module}/shoot/bootstrap.tftpl", {
    bucket = local.bucket, hostname = var.hostname, verifier = var.owner_verifier, recipient = var.backup_recipient
  })
  lifecycle {
    prevent_destroy = true
    precondition {
      condition     = var.cloud_authorized
      error_message = "Require an approved Free plan deployment."
    }
  }
}
resource "aws_eip_association" "host" {
  allocation_id = aws_eip.shoot.id
  instance_id   = aws_instance.shoot.id
}
resource "aws_ssm_document" "release" {
  name            = "InstaSnapRelease"
  document_type   = "Command"
  document_format = "JSON"
  content = jsonencode({
    schemaVersion = "2.2"
    description   = "Start verified InstaSnap release or stop between shoots"
    parameters = {
      Digest = { type = "String", allowedPattern = "^([a-f0-9]{64}|stop|resume)$" }
    }
    mainSteps = [{
      action = "aws:runShellScript", name = "activate"
      inputs = {
        timeoutSeconds = "900"
        runCommand     = ["set -eu", "cloud-init status --wait >/dev/null || test -f /opt/instasnap/ready", "exec /opt/instasnap/receive '{{ Digest }}'"]
      }
    }]
  })
}
output "server_id" { value = aws_instance.shoot.id }

resource "aws_sns_topic" "operations" {
  name              = "InstaSnapOperations"
  kms_master_key_id = "alias/aws/sns"
}

resource "aws_ssm_association" "prepare" {
  name             = "AWS-RunShellScript"
  association_name = "InstaSnapBackupTools"
  targets {
    key    = "InstanceIds"
    values = [aws_instance.shoot.id]
  }
  parameters                       = { commands = file("${path.module}/shoot/prepare-host") }
  wait_for_success_timeout_seconds = 180
}

resource "aws_ssm_association" "dispatch" {
  depends_on       = [aws_ssm_association.prepare, aws_iam_role_policy.storage]
  name             = "AWS-RunShellScript"
  association_name = "InstaSnapDispatch"
  targets {
    key    = "InstanceIds"
    values = [aws_instance.shoot.id]
  }
  parameters                       = { commands = file("${path.module}/shoot/dispatch") }
  wait_for_success_timeout_seconds = 180
}
output "dispatch" { value = aws_ssm_association.dispatch.association_id }
