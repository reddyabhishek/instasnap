"""Run from the protected host directory. Send only fixed operational messages."""
import json
from pathlib import Path
import shutil
import subprocess
import time
from urllib.request import urlopen
import boto3

now = time.time()
sent = Path("last-alert")
if sent.exists() and now - sent.stat().st_mtime < 3600:
    raise SystemExit()

issues = []
backup = Path("last-backup")
if not backup.exists() or now - backup.stat().st_mtime > 7200:
    issues.append("No verified backup in two hours.")
disk = shutil.disk_usage("/")
used = disk.used / disk.total
if used >= .8:
    issues.append("Disk usage at least 90%." if used >= .9 else "Disk usage at least 80%.")
try:
    host = Path("hostname").read_text().strip()
    with urlopen(f"https://{host}/api/v1/ready", timeout=8) as response:
        if not json.load(response)["ok"]:
            issues.append("API or worker unavailable.")
except (OSError, ValueError, KeyError):
    issues.append("HTTPS readiness failed.")
try:
    container = subprocess.check_output(["docker","ps","-q",
        "--filter","label=com.docker.compose.project=instasnap-shoot",
        "--filter","label=com.docker.compose.service=db"], text=True, timeout=10).strip()
    query = """SELECT EXISTS(SELECT FROM asset WHERE status='failed' AND
               created > now()-interval '1 day' AND created < now()-interval '10 minutes'),
               EXISTS(SELECT FROM asset WHERE status IN ('queued','processing') AND
               created < now()-interval '1 hour')"""
    failed, backlog = subprocess.check_output(["docker","exec",container,"psql","-XAtq","-U",
        "film","-c",query], text=True, timeout=12).strip().split("|")
    if failed == "t":
        issues.append("Media processing failed.")
    if backlog == "t":
        issues.append("Media queue delayed for over one hour.")
except (ValueError, OSError, subprocess.SubprocessError):
    issues.append("Database check unavailable.")
if issues:
    project = Path("bucket").read_text().strip().split("-")[2]
    boto3.client("sns",region_name="ap-south-1").publish(
        TopicArn=f"arn:aws:sns:ap-south-1:{project}:InstaSnapOperations",
        Subject="InstaSnap shoot health", Message="\n".join(issues))
    sent.touch()
