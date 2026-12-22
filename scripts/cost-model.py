"""Offline sensitivity calculation. Never calls AWS or supplies Terraform inputs."""
from datetime import date, timedelta
from decimal import Decimal as D
from pathlib import Path
import json

start = date(2026, 12, 19)
days = 30
hours = days * 24
print(start, "through", start + timedelta(days=days), "(exclusive)", hours, "hours")
# AWS Price List, Mumbai, 19 Dec 2026. Gross stress case before shared discounts.
rates = {
    "AmazonEC2 m7i-flex.large": (hours, "0.10075"),
    "AmazonEC2 APS3-EBS:VolumeUsage.gp3": (20 + 100 + 50 + 20, "0.0912"),
    "AmazonEC2 APS3-EBS:SnapshotUsage": (0, "0.05"),
    "AmazonVPC APS3-PublicIPv4:InUseAddress": (hours, "0.005"),
    "AmazonS3 APS3-TimedStorage-ByteHrs": (100 + 50 + 10 + 5, "0.025"),
    "AmazonS3 APS3-Requests-Tier1": (20000, "0.000005"),
    "AmazonS3 APS3-Requests-Tier2": (200000, "0.0000004"),
    "AmazonECR APS3-TimedStorage-ByteHrs": (3, "0.10"),
    "AmazonCloudWatch APS3-DataProcessing-Bytes": (0, "0.67"),
    "AWSDataTransfer APS3-DataTransfer-Out-Bytes": (5 * 100, "0.1093"),
}
total = D(0)
for name, (qty, price) in rates.items():
    total += qty * D(price)
    print(name, qty, qty * D(price))
print("Gross USD", total, "excluding transfer", total - 500 * D("0.1093"))
for months in (1, 2):
    print("With full unused shared transfer in", months, "months",total-months*100*D("0.1093"))
print("Smaller 2 GiB VM, same storage and two months of free transfer",
      total-200*D("0.1093")-hours*(D("0.10075")-D("0.0224")))
print("Local only: incremental AWS gross, credits consumed, out of pocket", 0, 0, 0)
print("Local two copies plus scratch GB", 2*(100+50)+20,
      "11 full backup points GB before DB", (7+4)*(100+50))
file = Path(".private/assessment/aws.json")
if file.exists():
    proof = json.loads(file.read_text())
    plan = proof["plan"]["return_value"]
    state = plan["GetAccountPlanState"]
    assert state["accountId"] == plan["GetCallerIdentity"]
    prices = dict(proof["rates"]["return_value"], **proof["egress"]["return_value"])
    for name, (_, rate) in rates.items():
        assert any(D(x[1]) == D(rate) and x[2] == "0" for x in prices[name])
    credit = D(str(state["accountPlanRemainingCredits"]["amount"]))
    print(state["accountPlanType"], state["accountPlanStatus"], state["accountPlanExpirationDate"])
    print("Balance USD", credit, "gap even if all eligible at gross rates", max(0,total-credit))
    print("After illustrative 20% reserve", credit*D(".8"), "allocatable today", 0)

for runtime in (8,120,720):
    gross = runtime*D("0.0224")+30*D(".0912")+720*D(".005")+8*D(".025")+10000*D(".0000054")
    print("Shoot, before excess transfer", runtime, "hours, USD", gross)
