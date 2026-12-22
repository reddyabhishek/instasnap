"""GitHub OIDC release driver. No persistent AWS credentials or public binaries."""
from datetime import datetime, timezone, timedelta
import hashlib
import json
import os
from pathlib import Path
import socket
import uuid
import re
from botocore.exceptions import ClientError
import sys
import time
from urllib import request, error

import boto3

env = os.environ
project, target, host = (env[k].strip() for k in ('AWS_PROJECT', 'SHOOT_INSTANCE', 'SHOOT_HOST'))
region = 'ap-south-1'
mode = env['MODE']


def session(role):
    url = env['ACTIONS_ID_TOKEN_REQUEST_URL'] + '&audience=sts.amazonaws.com'
    req = request.Request(url, headers={'Authorization': 'Bearer ' + env['ACTIONS_ID_TOKEN_REQUEST_TOKEN']})
    with request.urlopen(req, timeout=15) as response:
        token = json.load(response)['value']
    cred = boto3.client('sts', region_name=region).assume_role_with_web_identity(
        RoleArn=f'arn:aws:iam::{project}:role/InstaSnap-{role}',
        WebIdentityToken=token, RoleSessionName='shoot-' + env['GITHUB_RUN_ID'],
        DurationSeconds=3600)['Credentials']
    return boto3.Session(aws_access_key_id=cred['AccessKeyId'],
                         aws_secret_access_key=cred['SecretAccessKey'],
                         aws_session_token=cred['SessionToken'], region_name=region)


def check_plan(aws):
    plan = aws.client('freetier', region_name='us-east-1').get_account_plan_state()
    credit = plan['accountPlanRemainingCredits']
    if not (plan['accountId'] == project and plan['accountPlanType'] == 'FREE'
            and plan['accountPlanStatus'] == 'ACTIVE' and credit['unit'] == 'USD'
            and float(credit['amount']) >= 25
            and plan['accountPlanExpirationDate'] > datetime.now(timezone.utc) + timedelta(days=30)):
        sys.exit('Review Free plan coverage and export to local before continuing.')


def publish():
    publisher = session('publish')
    check_plan(publisher)
    with (Path(env['RUNNER_TEMP']) / 'release.tar').open('rb') as bundle:
        digest = hashlib.file_digest(bundle, 'sha256').hexdigest()
        bundle.seek(0)
        publisher.client('s3').put_object(Bucket=f'instasnap-shoot-{project}-aps1',
            Key=f'releases/{digest}.tar', Body=bundle, ServerSideEncryption='AES256',
            ExpectedBucketOwner=project, IfNoneMatch='*')
    return digest


def wait_for(check, attempts, message):
    for _ in range(attempts):
        if check():
            return
        time.sleep(5)
    sys.exit(message)


def verified():
    try:
        with request.urlopen(f'https://{host}/api/v1/ready', timeout=5) as r:
            if not json.load(r)['ok']:
                return False
        with request.urlopen(f'https://{host}/', timeout=5) as r:
            if b'<html' not in r.read().lower():
                return False
        try:
            request.urlopen(f'https://{host}/api/v1/admin/release/cloud', timeout=5)
        except error.HTTPError as exc:
            return exc.code == 401
        sys.exit('Download unexpectedly public')
    except (OSError, ValueError):
        return False


def dispatch(aws, ssm, operation):
    # Only the fixed association can acknowledge a matching single-use request.
    s3 = aws.client("s3")
    bucket = f"instasnap-shoot-{project}-aps1"
    nonce = uuid.uuid4().hex
    s3.put_object(Bucket=bucket, Key="control/request.json", ExpectedBucketOwner=project,
                  Body=json.dumps(dict(operation=operation,nonce=nonce)).encode())
    ssm.start_associations_once(AssociationIds=[env["SHOOT_ASSOCIATION"].strip()])

    def acknowledged():
        try:
            r = s3.get_object(Bucket=bucket, Key="control/result.json", ExpectedBucketOwner=project)
        except ClientError as exc:
            if exc.response["Error"]["Code"] in ("NoSuchKey","AccessDenied"):
                return False
            raise
        status = json.load(r["Body"])
        if status["nonce"] != nonce:
            return False
        if status["exit"] or (mode == 'deploy' and status["revision"] != env["GITHUB_SHA"]):
            sys.exit("Host rejected operation or failed verification. Inspect protected host logs.")
        return True

    wait_for(acknowledged, 180, "No matching terminal response from State Manager")


def main():
    if not (re.fullmatch(r"\d{12}", project) and re.fullmatch(r"i-[a-f0-9]+",target)
            and host and env.get("SHOOT_ASSOCIATION","").strip()):
        sys.exit('Check the main-only shoot environment configuration')
    if mode not in ('deploy', 'resume', 'stop'):
        sys.exit('Unknown operation')
    aws = session('deploy')
    ec2, ssm = aws.client('ec2'), aws.client('ssm')

    def instance():
        return ec2.describe_instances(InstanceIds=[target])['Reservations'][0]['Instances'][0]

    def state():
        return instance()['State']['Name']

    if mode != 'stop':
        check_plan(aws)
        if instance()['PublicIpAddress'] != socket.gethostbyname(host):
            sys.exit('Check the DNS A record.')
    if sys.argv[1] == 'check':
        return
    if state() == 'stopping':
        wait_for(lambda: state() == 'stopped', 65, 'Waiting for shutdown timed out')
    if state() == 'stopped':
        if mode == 'stop':
            return
        ec2.start_instances(InstanceIds=[target])
    wait_for(lambda: state() == 'running', 60, 'EC2 startup timed out')

    def online():
        rows = ssm.describe_instance_information(Filters=[{'Key':'InstanceIds','Values':[target]}])
        return any(x['PingStatus'] == 'Online' for x in rows['InstanceInformationList'])

    wait_for(online, 60, 'SSM offline')
    operation = publish() if mode == 'deploy' else mode
    command = ssm.send_command(DocumentName='InstaSnapRelease', InstanceIds=[target],
                               Parameters={'Digest':[operation]}, TimeoutSeconds=120)['Command']

    def complete():
        try:
            response = ssm.get_command_invocation(CommandId=command['CommandId'], InstanceId=target)
        except ssm.exceptions.InvocationDoesNotExist:
            return False
        if response['Status'] in ('Pending','InProgress','Delayed'):
            return False
        if response['StatusDetails'] == 'AccessDenied' and response['ResponseCode'] == -1:
            dispatch(aws, ssm, operation)
            return True
        if response['Status'] != 'Success' or response['ResponseCode'] != 0:
            sys.exit('Release command failed. Inspect Systems Manager. ' + response['StatusDetails'])
        if mode == 'deploy' and 'ACTIVE ' + env['GITHUB_SHA'] not in response['StandardOutputContent'].splitlines():
            sys.exit('Host revision mismatch')
        return True

    wait_for(complete, 210, 'No terminal SSM result')
    if mode == 'stop':
        wait_for(lambda: state() == 'stopped', 70, 'Shutdown incomplete')
        summary = 'Backup completed and server stopped.'
    else:
        wait_for(verified, 36, 'HTTPS readiness or owner access check failed')
        summary = (f'[Control center](https://{host}/) · '
                   f'[Android APK after owner sign-in](https://{host}/api/v1/admin/release/cloud)')
    with open(env['GITHUB_STEP_SUMMARY'], 'a') as output:
        print(summary, file=output)


if __name__ == '__main__':
    main()
