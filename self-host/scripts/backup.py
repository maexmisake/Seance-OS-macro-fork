#!/usr/bin/env python3
"""Save a stopped workspace or recover it under an unused Compose project name."""

import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import sys
from uuid import uuid4


HOME = Path(__file__).resolve().parents[1]


def docker(*args):
    return subprocess.check_output(["docker", *args], cwd=HOME, text=True).strip()


def stopped(project, volumes):
    filters = [arg for name in volumes.values() for arg in ("--filter", f"volume={name}")]
    ids = set(docker("ps", "-aq", *filters).split())
    ids.update(docker("ps", "-aq", "--filter", f"label=com.docker.compose.project={project}").split())
    if not ids:
        return []
    states = docker("inspect", "--format", "{{.Id}} {{.State.Status}} {{.State.StartedAt}}", *ids)
    if any(line.split()[1] not in ("exited", "created") for line in states.splitlines()):
        sys.exit("A container is using the data. Stop the workspace first.")
    return sorted(states.splitlines())


def archive(volumes, image, file, operation):
    # Only named volumes enter this container. Stream the archive to the host
    # without unpacking Linux permissions, links or file names on Windows.
    args = ["docker", "run", "--rm", "-i", "--network", "none", "--read-only"]
    for key, name in volumes.items():
        mode = "" if operation == "extract" else ",readonly"
        args += ["--mount", f"type=volume,src={name},dst=/data/{key},volume-nocopy{mode}"]
    args.append(image)
    if operation == "extract":
        # Each volume already has an empty root. Let tar restore its owner
        # and permissions too, which --keep-old-files would skip.
        args += [
            "sh", "-ec",
            'entry=$(find /data -mindepth 2 -print -quit); test -z "$entry"; '
            'touch /data/secrets/.restore-incomplete; exec "$@"',
            "sh",
        ]
    elif operation == "create":
        args += [
            "sh", "-ec",
            'test ! -e /data/secrets/.restore-incomplete; '
            'test -s /data/secrets/values/postgres_password; '
            'test -s /data/openbao/bootstrap.json; exec "$@"',
            "sh",
        ]
    args += ["tar", "--numeric-owner", "--sparse", "-C", "/data", f"--{operation}", "-zf", "-"]
    if operation == "create":
        subprocess.run([*args, "--", *volumes], stdout=file, stdin=subprocess.DEVNULL, check=True)
    else:
        file.seek(0)
        if operation == "extract":
            args += ["--same-owner", "--same-permissions"]
        subprocess.run(args, stdin=file, check=True)


def checksum(file):
    file.seek(0)
    return hashlib.file_digest(file, "sha256").hexdigest()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["save", "restore"])
    parser.add_argument("directory", type=Path)
    parser.add_argument("--project", help="source for save, unused destination for restore")
    args = parser.parse_args()
    if sys.version_info < (3, 11):
        parser.error("Use Python 3.11 or later.")
    folder = args.directory.resolve()
    if folder.is_relative_to(HOME.parent):
        parser.error("Choose a private directory outside the checkout.")
    if args.action == "restore" and not args.project:
        parser.error("Restore needs --project with a new project name.")

    project = ["-p", args.project] if args.project else []
    config = json.loads(docker("compose", *project, "config", "--format", "json"))
    name = config["name"]
    volumes = {key: info["name"] for key, info in config["volumes"].items()}
    if not {"secrets", "openbao"}.issubset(volumes) or any(
        volume != f"{name}_{key}" for key, volume in volumes.items()
    ):
        sys.exit("Only the standard project volumes are supported.")
    # The workspace already has this image, including GNU tar.
    image = config["services"]["postgres"]["image"]
    data = folder / "workspace.tar.gz"
    manifest = folder / "manifest.json"
    existing = set(docker("volume", "ls", "-q").splitlines())

    if args.action == "save":
        if not existing.issuperset(volumes.values()):
            sys.exit(f"Missing volumes for {name}. Check the project name before making a backup.")
        before = stopped(name, volumes)
        folder.mkdir(mode=0o700, parents=True, exist_ok=False)
        with data.open("x+b") as file:
            archive(volumes, image, file, "create")
            digest = checksum(file)
        if stopped(name, volumes) != before:
            sys.exit("The workspace changed during backup. Do not use this copy.")
        # This file marks a complete backup. An interrupted save cannot be restored.
        manifest.write_text(json.dumps({
            "project": name, "volumes": sorted(volumes), "sha256": digest,
        }, indent=2) + "\n", encoding="utf-8")
        print(f"Saved {len(volumes)} volumes from {name} in {folder}.")
        return

    if existing.intersection(volumes.values()) or docker(
        "ps", "-aq", "--filter", f"label=com.docker.compose.project={name}"
    ):
        sys.exit("Destination already exists. Use a new project name. Nothing was overwritten.")
    saved = json.loads(manifest.read_text(encoding="utf-8"))
    if saved.get("volumes") != sorted(volumes):
        sys.exit("The backup and this release have different volumes.")
    with data.open("rb") as file:
        if checksum(file) != saved.get("sha256"):
            sys.exit("Backup checksum mismatch. No volumes were created.")
        # Docker returns an existing volume on a name collision. Check our own
        # label before writing, even if another process started during verification.
        attempt = str(uuid4())
        for key, volume in volumes.items():
            docker("volume", "create", "--label", f"com.docker.compose.project={name}",
                   "--label", f"com.docker.compose.volume={key}",
                   "--label", f"seance.restore={attempt}", volume)
        labels = docker("volume", "inspect", "--format", "{{json .Labels}}", *volumes.values())
        if any(json.loads(line).get("seance.restore") != attempt for line in labels.splitlines()):
            sys.exit("A destination volume already exists. No data was extracted.")
        if stopped(name, volumes):
            sys.exit("A container now uses the destination. No data was extracted.")
        print(f"Restoring {name}. If interrupted, leave it stopped and retry with a new name.", flush=True)
        archive(volumes, image, file, "extract")
        archive(volumes, image, file, "compare")
        docker("run", "--rm", "--network", "none", "--read-only", "--mount",
               f"type=volume,src={volumes['secrets']},dst=/secrets,volume-nocopy",
               image, "unlink", "/secrets/.restore-incomplete")
    print(f"Restored and verified {len(volumes)} volumes for {name}. The workspace is still stopped.")


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        sys.exit("Interrupted. Do not start a partial restore. Retry with a new name.")
    except subprocess.CalledProcessError as error:
        sys.exit(f"Docker failed with status {error.returncode}. Do not start an incomplete restore.")
    except (OSError, ValueError) as error:
        sys.exit(f"Backup operation failed: {error}")
