import copy
from datetime import datetime, timezone
from hashlib import sha256
from io import BytesIO
import tempfile
import unittest
from pathlib import Path
from stat import S_IFLNK
from zipfile import ZipFile, ZipInfo
from unittest.mock import patch

import verify_authorization_envelope as e

NOW = datetime(2026, 1, 1, 2, tzinfo=timezone.utc)
REPO = {"id": 201, "full_name": "dutchiono/trainerdemo1"}
WHEN = "2026-01-01T01:00:00Z"
EXPIRY = "2026-01-02T00:00:00Z"
SOURCE, WORKFLOW_COMMIT = "a"*40, "b"*40
APPROVAL_WF, BUILD_WF = ".github/workflows/trainer-production-authorize.yml", ".github/workflows/pin.example.yml"

def run(n, sha, branch, event, workflow_id, path):
    return {"repository": dict(REPO), "head_repository": dict(REPO), "id": n, "run_attempt": 1,
        "workflow_id": workflow_id, "path": path+"@"+branch, "head_sha": sha, "head_branch": branch, "event": event,
        "status": "completed", "conclusion": "success", "updated_at": WHEN,
        "actor": {"id": 100}, "triggering_actor": {"id": 100}}

def job(run, name):
    return {"id": 500+run["id"], "run_id": run["id"], "head_sha": run["head_sha"], "name": name,
            "run_attempt": 1, "status": "completed", "conclusion": "success"}

def artifact(run, ident, name, digest):
    return {"id": ident, "expired": False, "expires_at": EXPIRY, "name": name, "digest": "sha256:"+digest,
        "workflow_run": {"id": run["id"], "repository_id": REPO["id"], "head_repository_id": REPO["id"],
                         "head_sha": run["head_sha"], "head_branch": run["head_branch"]}}

def archive(payload, name=e.ENTRY, extra=False):
    h = BytesIO()
    with ZipFile(h, "w") as zip_:
        zip_.writestr(name, payload)
        if extra:
            zip_.writestr("surprise", "bad")
    return h.getvalue()

class Envelope(unittest.TestCase):
    def setUp(self):
        self.req={"source_sha":SOURCE,"candidate_run_id":8,"candidate_artifact_id":42,"candidate_zip_sha256":"c"*64,
                  "native_tree_sha256":"d"*64,"staging_proof_sha256":"e"*64,"encrypted_restore_sha256":"f"*64,
                  "broker_approval_sha256":"b"*64}
        self.policy={"repo":REPO["full_name"],"repo_id":REPO["id"],"request":self.req,"reviewer_ids":{101},
            "authorization_job":"authorize-production", "authorization_workflow_id":31, "authorization_workflow_path":APPROVAL_WF,
            "authorization_workflow_revision":WORKFLOW_COMMIT,"environment_id":600,
            "candidate_job":"native-build","candidate_workflow_id":30,"candidate_workflow_path":BUILD_WF,
            "candidate_branch":"pilot","candidate_event":"push","candidate_artifact_name":"native-exact"}
        auth=run(9,WORKFLOW_COMMIT,"main","workflow_dispatch",31,APPROVAL_WF)
        build=run(8,SOURCE,"pilot","push",30,BUILD_WF)
        self.encoded=e.encode(self.req,9,WORKFLOW_COMMIT)
        self.blob=archive(self.encoded)
        self.api={"authorization_run":auth,"candidate_run":build,"authorization_jobs":[job(auth,"authorize-production")],
                  "candidate_jobs":[job(build,"native-build")],
                  "authorization_artifact":artifact(auth,43,"trainer-production-authorization-9",sha256(self.blob).hexdigest()),
                  "candidate_artifact":artifact(build,42,"native-exact","c"*64),
                  "reviews":[{"state":"approved","user":{"id":101,"type":"User"},"environments":[{"id":600,"name":e.ENVIRONMENT}]}]}
    def verify(self, api=None, blob=None):
        return e.verify_envelope(archive=self.blob if blob is None else blob,approval_run_id=9,approval_artifact_id=43,
                                 trusted_policy=self.policy,trusted_github=self.api if api is None else api,now=NOW)
    def test_exact_independently_approved(self):
        self.assertEqual(self.verify(),self.req)
    def test_no_or_bad_review_and_attempts_fail(self):
        for change in ("none","self","staging","wrong-env-id","wrong-human","bot","rejected","multiple","attempt","fallback-job","failed-job"):
            with self.subTest(change=change):
                api=copy.deepcopy(self.api)
                row=api["reviews"][0]
                if change=="none": api["reviews"]=[]
                if change=="self": api["authorization_run"]["actor"]["id"]=101
                if change=="staging": row["environments"][0]["name"]="trainer-staging-release"
                if change=="wrong-env-id": row["environments"][0]["id"]+=1
                if change=="wrong-human": row["user"]["id"]=102
                if change=="bot": row["user"]["type"]="Bot"
                if change=="rejected": row["state"]="rejected"
                if change=="multiple": api["reviews"].append(row)
                if change=="attempt": api["authorization_run"]["run_attempt"]=2
                if change=="fallback-job": api["authorization_jobs"][0]["name"]="upload-only"
                if change=="failed-job": api["candidate_jobs"][0]["conclusion"]="failure"
                with self.assertRaises(e.Refused): self.verify(api)
    def test_wrong_source_build_fork_expired_or_changed_workflow_fail(self):
        for section,key,val in [
            ("candidate_run","head_branch","main"),("candidate_run","head_sha","0"*40),("candidate_artifact","digest","sha256:"+"0"*64),
            ("candidate_artifact","expired",True),("candidate_artifact","expires_at","2025-01-01T00:00:00Z"),("authorization_run","event","push"),
            ("authorization_run","updated_at","2025-01-01T00:00:00Z"),("authorization_run","workflow_id",99),
            ("authorization_run","head_repository",{"id":202,"full_name":"dutchiono/trainerdemo1"}),
            ("authorization_run","path",".github/workflows/other.yml@main"),("authorization_run","head_sha","0"*40),
        ]:
            with self.subTest(section=section,key=key):
                api=copy.deepcopy(self.api); api[section][key]=val
                with self.assertRaises(e.Refused): self.verify(api)
    def test_matching_api_digest_still_refuses_archive_substitution(self):
        symlink=ZipInfo(e.ENTRY);symlink.create_system=3;symlink.external_attr=(S_IFLNK|0o777)<<16
        for forged in (archive(self.encoded,symlink),archive(self.encoded+b"\n"),archive(self.encoded,"../authorization.json"),
                       archive(self.encoded,extra=True),archive(b"A"*8192),
                       archive(e.encode({**self.req,"staging_proof_sha256":"0"*64},9,WORKFLOW_COMMIT))):
            api=copy.deepcopy(self.api)
            api["authorization_artifact"]["digest"]="sha256:"+sha256(forged).hexdigest()
            with self.assertRaises(e.Refused): self.verify(api,forged)
        with self.assertRaises(e.Refused): self.verify(blob=self.blob+b"tampered")
    def test_real_template_emits_only_original_default_branch_request(self):
        env={key.upper():str(val) for key,val in self.req.items()}
        env.update({"GITHUB_REPOSITORY":REPO["full_name"],"GITHUB_REF":"refs/heads/main","GITHUB_SHA":WORKFLOW_COMMIT,
                    "GITHUB_EVENT_NAME":"workflow_dispatch","GITHUB_RUN_ATTEMPT":"1","GITHUB_RUN_ID":"9",
                    "GITHUB_WORKFLOW_REF":REPO["full_name"]+"/"+APPROVAL_WF+"@refs/heads/main"})
        with tempfile.TemporaryDirectory() as directory, patch.dict("os.environ",env,clear=True):
            file=Path(directory)/e.ENTRY
            e.emit_fixture_template(file)
            self.assertEqual(file.read_bytes(),self.encoded)
            file.unlink()
            with patch.dict("os.environ",{"GITHUB_RUN_ATTEMPT":"2"}), self.assertRaises(e.Refused):
                e.emit_fixture_template(file)
            self.assertFalse(file.exists())

if __name__=="__main__": unittest.main()
