#!/usr/bin/env python3
"""Prepares the database, storage, queues and search before the services start.

Runs before every start. Every step only adds what is missing, so nothing that
already holds data is changed.
"""

import base64
import json
import os
from pathlib import Path
import subprocess
import sys
import textwrap
from urllib.parse import quote_plus
from uuid import UUID

import boto3
from botocore.config import Config
from confluent_kafka.admin import AdminClient, NewTopic
import psycopg2

APP = Path("/app")
sys.path.insert(0, str(APP / "infra/local/openbao"))
from bootstrap import LocalOpenBao, bootstrap_root, provision_team  # noqa: E402

RESOURCES = json.loads((APP / "resources.json").read_text())
WORD_BUCKET = "docx-upload"
FINALIZER = "document-upload-finalizer-queue"
UPLOAD_BUCKETS = {
    FINALIZER: ("doc-storage", WORD_BUCKET),
    "static-file-s3-event-notification-queue": ("static-file-storage",),
}


def aws(service):
    config = Config(s3={"addressing_style": "path"}, retries={"max_attempts": 5})
    return boto3.client(service, endpoint_url=os.environ["LOCAL_AWS_URL"], config=config)


def migrate_database():
    subprocess.run(
        ["sqlx", "migrate", "run", "--source", APP / "migrations"],
        check=True,
        stdout=subprocess.DEVNULL,
    )


def check_deferred_data():
    """Don't orphan data whose deletion still requires the full stack."""
    with psycopg2.connect(os.environ["DATABASE_URL"]) as database, database.cursor() as cursor:
        cursor.execute("SET LOCAL statement_timeout = '5s'")
        cursor.execute("""
            SELECT EXISTS (SELECT FROM agent_session)
                OR EXISTS (SELECT FROM scheduled_action)
                OR EXISTS (SELECT FROM agent_mailboxes)
                OR EXISTS (SELECT FROM email_links)
        """)
        if cursor.fetchone()[0]:
            sys.exit("This installation has agent, routine or mailbox data. "
                     "Keep the volumes and restart the previous version. See self-host/README.md.")


def create_buckets(s3):
    cors = {
        "AllowedOrigins": ["*"],
        "AllowedMethods": ["GET", "PUT", "POST", "DELETE", "HEAD"],
        "AllowedHeaders": ["*"],
        "ExposeHeaders": ["ETag"],
        "MaxAgeSeconds": 3600,
    }
    existing = {bucket["Name"] for bucket in s3.list_buckets()["Buckets"]}
    for name in RESOURCES["buckets"]:
        if name not in existing:
            s3.create_bucket(Bucket=name)
        s3.put_bucket_cors(Bucket=name, CORSConfiguration={"CORSRules": [cors]})


def create_queues(sqs):
    urls = {}
    for name in RESOURCES["queues"]:
        fifo = {"FifoQueue": "true"} if name.endswith(".fifo") else {}
        try:
            urls[name] = sqs.get_queue_url(QueueName=name)["QueueUrl"]
        except sqs.exceptions.QueueDoesNotExist:
            urls[name] = sqs.create_queue(QueueName=name, Attributes=fifo)["QueueUrl"]
    for name, attributes in RESOURCES["queues"].items():
        if attributes:
            sqs.set_queue_attributes(QueueUrl=urls[name], Attributes=attributes)
    return urls


def announce_uploads(s3, sqs, queue_urls):
    """Storage tells the service behind each queue that a file arrived."""
    for queue, buckets in UPLOAD_BUCKETS.items():
        queue_arn = f"arn:aws:sqs:us-east-1:000000000000:{queue}"
        policy = {
            "Version": "2012-10-17",
            "Statement": [{
                "Effect": "Allow",
                "Principal": "*",
                "Action": "sqs:SendMessage",
                "Resource": queue_arn,
                "Condition": {"ArnEquals": {
                    "aws:SourceArn": [f"arn:aws:s3:::{bucket}" for bucket in buckets],
                }},
            }],
        }
        sqs.set_queue_attributes(
            QueueUrl=queue_urls[queue], Attributes={"Policy": json.dumps(policy)}
        )
        for bucket in buckets:
            s3.put_bucket_notification_configuration(
                Bucket=bucket,
                NotificationConfiguration={"QueueConfigurations": [{
                    "Id": queue,
                    "QueueArn": queue_arn,
                    "Events": ["s3:ObjectCreated:*"],
                }]},
                # Or it sends a test message, which the services log as an error.
                SkipDestinationValidation=True,
            )

    # Uploads interrupted before the upgrade have no queue event. The worker
    # checks ownership and readiness again, so redelivery is harmless.
    for page in s3.get_paginator("list_objects_v2").paginate(Bucket=WORD_BUCKET):
        for item in page.get("Contents", []):
            event = {
                "eventName": "ObjectCreated:Put",
                "s3": {"bucket": {"name": WORD_BUCKET}, "object": {"key": quote_plus(item["Key"])}},
            }
            sqs.send_message(QueueUrl=queue_urls[FINALIZER], MessageBody=json.dumps({"Records": [event]}))


def create_tables(dynamodb):
    def schema(names):
        return [
            {"AttributeName": name, "KeyType": key_type}
            for name, key_type in zip(names, ["HASH", "RANGE"])
        ]

    existing = dynamodb.list_tables()["TableNames"]
    for name, table in RESOURCES["tables"].items():
        if name in existing:
            continue
        indexes = {}
        if index := table.get("index"):
            indexes["GlobalSecondaryIndexes"] = [{
                "IndexName": index["name"],
                "KeySchema": schema(index["keys"]),
                "Projection": {"ProjectionType": "ALL"},
            }]
        dynamodb.create_table(
            TableName=name,
            AttributeDefinitions=[
                {"AttributeName": key, "AttributeType": "S"} for key in table["keys"]
            ],
            KeySchema=schema(table["keys"]),
            BillingMode="PAY_PER_REQUEST",
            **indexes,
        )


def create_encryption_keys(kms):
    # Look the alias up first: a second key under the same name would leave
    # everything encrypted with the first one unreadable.
    existing = {
        alias["AliasName"]
        for page in kms.get_paginator("list_aliases").paginate()
        for alias in page["Aliases"]
    }
    signing = {"KeySpec": "ECC_NIST_P256", "KeyUsage": "SIGN_VERIFY"}
    for purpose, options in (("encrypt", {}), ("sign", signing)):
        for alias in RESOURCES["kms"][purpose]:
            if alias not in existing:
                key = kms.create_key(Description=alias, **options)["KeyMetadata"]
                kms.create_alias(AliasName=alias, TargetKeyId=key["KeyId"])


def create_topics():
    admin = AdminClient({"bootstrap.servers": os.environ["KAFKA_BROKERS"]})
    existing = admin.list_topics(timeout=30).topics
    missing = [
        NewTopic(name, num_partitions=6, replication_factor=1)
        for name in json.loads((APP / "kafka-topics.json").read_text())
        if name not in existing
    ]
    if missing:
        for created in admin.create_topics(missing).values():
            created.result()


def create_search_indices():
    subprocess.run(
        ["bun", "run", "scripts/create_indices.ts"],
        cwd=APP / "opensearch-helpers",
        env={**os.environ, "DRY_RUN": "false"},
        check=True,
        stdout=subprocess.DEVNULL,
    )


def open_password_vaults(kms):
    """Lets the storage service open a vault for each new team, and brings the
    existing ones up to date."""
    with psycopg2.connect(os.environ["DATABASE_URL"]) as database, database.cursor() as cursor:
        cursor.execute("SELECT id FROM team ORDER BY id")
        teams = [UUID(str(row[0])) for row in cursor.fetchall()]
    public_key = kms.get_public_key(KeyId=os.environ["PASSWORDS_JWT_KMS_KEY_ID"])["PublicKey"]
    # Lines of 64 characters, like the storage service: the vault compares the text
    # of the two, and turns down a new team's vault when it differs.
    lines = textwrap.wrap(base64.b64encode(public_key).decode(), 64)
    pem = "\n".join(["-----BEGIN PUBLIC KEY-----", *lines, "-----END PUBLIC KEY-----"])
    trusted = [pem], os.environ["PASSWORDS_JWT_ISSUER"], ["ES256"]
    root_token = json.loads(Path("/openbao/file/bootstrap.json").read_text())["root_token"]
    client = LocalOpenBao(os.environ["OPENBAO_ADDRESS"], root_token)
    bootstrap_root(client, *trusted, pem, *trusted[1:])
    for team in teams:
        provision_team(client, team, *trusted, overwrite=True)


def main():
    s3, sqs, kms = aws("s3"), aws("sqs"), aws("kms")

    def storage():
        create_buckets(s3)
        announce_uploads(s3, sqs, create_queues(sqs))
        create_tables(aws("dynamodb"))
        create_encryption_keys(kms)

    for name, step in (
        ("database", migrate_database),
        ("account cleanup check", check_deferred_data),
        ("file storage, queues and keys", storage),
        ("event topics", create_topics),
        ("search", create_search_indices),
        ("password vaults", lambda: open_password_vaults(kms)),
    ):
        print(f"Preparing {name}", flush=True)
        step()
    print("Ready", flush=True)


main()
