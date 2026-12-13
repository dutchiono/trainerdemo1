"""Pure verification for a future production authorization emitter; no deployment or credentials."""
from datetime import datetime, timedelta, timezone
from hashlib import sha256
from io import BytesIO
import json
import os
from pathlib import Path
import re
import stat
import sys
from zipfile import ZipFile

MAX_ENVELOPE = 4096
MAX_AUTH_ARCHIVE = 32768
DIGEST = re.compile(r"[a-f0-9]{64}")
SOURCE = re.compile(r"[a-f0-9]{40}")
REQUEST_KEYS = {"source_sha", "candidate_run_id", "candidate_artifact_id", "candidate_zip_sha256",
                "native_tree_sha256", "staging_proof_sha256", "encrypted_restore_sha256", "broker_approval_sha256"}
ENVIRONMENT = "trainer-production-release"
ENTRY = "authorization.json"

class Refused(ValueError):
    """The candidate must not be treated as authorized."""

def require(ok):
    if not ok:
        raise Refused("Production authorization evidence did not match.")

def numeric(value):
    return type(value) is int and 0 < value < 2**63

def validate_request(request):
    require(type(request) is dict and request.keys() == REQUEST_KEYS)
    for key, value in request.items():
        if key.endswith("_id"):
            require(numeric(value))
        else:
            regex = SOURCE if key == "source_sha" else DIGEST
            require(type(value) is str and regex.fullmatch(value))
    return request

def encode(request, run_id, workflow_revision):
    require(numeric(run_id) and type(workflow_revision) is str and SOURCE.fullmatch(workflow_revision))
    return (json.dumps({
        "version": 1, "environment": ENVIRONMENT, "authorization_run_id": run_id,
        "workflow_revision": workflow_revision, "request": validate_request(request),
    }, sort_keys=True, separators=(",", ":"), ensure_ascii=True) + "\n").encode("ascii")

def verify_run(run, policy, kind, branch, event, head_sha, now, max_age):
    require(run["repository"]["id"] == policy["repo_id"] and run["repository"]["full_name"] == policy["repo"])
    require(run["head_repository"]["id"] == policy["repo_id"] and run["head_repository"]["full_name"] == policy["repo"])
    require(numeric(run["id"]) and type(run["run_attempt"]) is int and run["run_attempt"] == 1)
    require(run["workflow_id"] == policy[kind+"_workflow_id"])
    require(run["path"] in (policy[kind+"_workflow_path"], policy[kind+"_workflow_path"]+"@"+branch))
    require(run["head_sha"] == head_sha and run["head_branch"] == branch and run["event"] == event)
    require(run["status"] == "completed" and run["conclusion"] == "success")
    updated = datetime.fromisoformat(run["updated_at"])
    require(updated.utcoffset() == timedelta(0) and now-max_age <= updated <= now)

def verify_job(jobs, run, name):
    require(type(jobs) is list and len(jobs) <= 100)
    hits = [job for job in jobs if job["name"] == name]
    require(len(hits) == 1)
    job = hits[0]
    require(numeric(job["id"]) and job["run_id"] == run["id"] and job["head_sha"] == run["head_sha"])
    require(job["run_attempt"] == 1 and job["status"] == "completed" and job["conclusion"] == "success")

def verify_artifact(metadata, run, artifact_id, name, digest, now):
    require(numeric(artifact_id) and metadata["id"] == artifact_id and metadata["name"] == name)
    require(metadata["expired"] is False and metadata["digest"] == "sha256:"+digest)
    expires = datetime.fromisoformat(metadata["expires_at"])
    require(expires.utcoffset() == timedelta(0) and expires > now)
    bound = metadata["workflow_run"]
    require(bound["id"] == run["id"] and bound["repository_id"] == run["repository"]["id"])
    require(bound["head_repository_id"] == run["head_repository"]["id"] and bound["head_sha"] == run["head_sha"])
    require(bound["head_branch"] == run["head_branch"])

def verify_review(reviews, policy, run):
    require(type(reviews) is list and len(reviews) <= 100)
    for review in reviews:
        require(type(review["environments"]) is list)
    matching = [entry for entry in reviews if any(
        env["id"] == policy["environment_id"] and env["name"] == ENVIRONMENT
        for env in entry["environments"]
    )]
    require(len(matching) == 1)
    human = matching[0]["user"]
    require(matching[0]["state"] == "approved" and human["type"] == "User" and numeric(human["id"]))
    require(human["id"] in policy["reviewer_ids"])
    require(human["id"] not in {run["actor"]["id"], run["triggering_actor"]["id"]})

def verify_envelope(*, archive, approval_run_id, approval_artifact_id, trusted_policy, trusted_github, now):
    """Compare bytes against root/operator-authenticated, fresh and complete GitHub responses.

    This module does not acquire/authenticate those responses; candidate-provided
    evidence MUST NOT be passed as trusted_github or trusted_policy. A success
    only yields the independently pinned request, never invokes a release.
    """
    try:
        policy = trusted_policy
        api = trusted_github
        require(now.utcoffset() == timedelta(0))
        require(numeric(policy["repo_id"]) and numeric(policy["environment_id"]) and numeric(approval_run_id))
        require(type(archive) is bytes and 0 < len(archive) <= MAX_AUTH_ARCHIVE)
        expected = validate_request(policy["request"])
        run, build = api["authorization_run"], api["candidate_run"]
        require(run["id"] == approval_run_id and build["id"] == expected["candidate_run_id"] and build["id"] != run["id"])
        verify_run(run, policy, "authorization", "main", "workflow_dispatch", policy["authorization_workflow_revision"], now, timedelta(hours=6))
        verify_run(build, policy, "candidate", policy["candidate_branch"], policy["candidate_event"], expected["source_sha"], now, timedelta(days=7))
        verify_job(api["authorization_jobs"], run, policy["authorization_job"])
        verify_job(api["candidate_jobs"], build, policy["candidate_job"])
        verify_review(api["reviews"], policy, run)
        verify_artifact(api["authorization_artifact"], run, approval_artifact_id,
                        "trainer-production-authorization-"+str(run["id"]), sha256(archive).hexdigest(), now)
        verify_artifact(api["candidate_artifact"], build, expected["candidate_artifact_id"],
                        policy["candidate_artifact_name"], expected["candidate_zip_sha256"], now)
        with ZipFile(BytesIO(archive)) as package:
            items = package.infolist()
            require(len(items) == 1 and items[0].filename == ENTRY and 0 < items[0].file_size <= MAX_ENVELOPE)
            file_kind = stat.S_IFMT(items[0].external_attr >> 16)
            require(file_kind in (0, stat.S_IFREG) and not items[0].is_dir() and not items[0].flag_bits & 1)
            payload = package.read(items[0])
        require(payload == encode(expected, approval_run_id, policy["authorization_workflow_revision"]))
        return dict(expected)
    except Exception:
        raise Refused("Production authorization evidence did not match.") from None

def emit_fixture_template(path):
    require(os.environ.get("GITHUB_EVENT_NAME") == "workflow_dispatch")
    require(os.environ.get("GITHUB_REPOSITORY") == "dutchiono/trainerdemo1")
    require(os.environ.get("GITHUB_REF") == "refs/heads/main" and os.environ.get("GITHUB_RUN_ATTEMPT") == "1")
    require(os.environ.get("GITHUB_WORKFLOW_REF") == "dutchiono/trainerdemo1/.github/workflows/trainer-production-authorize.yml@refs/heads/main")
    request = {key: int(os.environ[key.upper()]) if key.endswith("_id") else os.environ[key.upper()] for key in REQUEST_KEYS}
    final = Path(path)
    with final.open("xb") as handle:
        handle.write(encode(request, int(os.environ["GITHUB_RUN_ID"]), os.environ["GITHUB_SHA"]))

if __name__ == "__main__":
    try:
        require(len(sys.argv) == 3 and sys.argv[1] == "--emit")
        emit_fixture_template(sys.argv[2])
    except Exception:
        raise SystemExit("Production authorization artifact was not emitted.") from None
