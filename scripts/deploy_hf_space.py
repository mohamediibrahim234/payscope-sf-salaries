"""Deploy this project to a Hugging Face Docker Space.

    pip install huggingface_hub
    hf auth login                      # once, paste a token with "write" access
    python scripts/deploy_hf_space.py  # optional: --space <user>/<name>

Only what the Dockerfile needs is uploaded (app/, model/, static/, Dockerfile, requirements.txt).
The Space README gets the YAML header Spaces needs; screenshots are linked from GitHub.
"""
import argparse
import shutil
import tempfile
from pathlib import Path

from huggingface_hub import HfApi

ROOT = Path(__file__).resolve().parent.parent
GITHUB_REPO = "mohamediibrahim234/payscope-sf-salaries"
DEFAULT_NAME = "PayScope"
HEADER = """---
title: PayScope - SF Salary Estimator
emoji: 💰
colorFrom: purple
colorTo: yellow
sdk: docker
app_port: 7860
pinned: false
short_description: Estimate San Francisco city salaries over a 3D skyline
---

"""
INCLUDE = ["app", "model", "static", "Dockerfile", "requirements.txt", ".dockerignore"]


def main() -> None:
    api = HfApi()
    user = api.whoami()["name"]
    parser = argparse.ArgumentParser()
    parser.add_argument("--space", default=f"{user}/{DEFAULT_NAME}")
    space = parser.parse_args().space

    api.create_repo(space, repo_type="space", space_sdk="docker", exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        out = Path(tmp)
        for name in INCLUDE:
            src = ROOT / name
            if src.is_dir():
                shutil.copytree(src, out / name, ignore=shutil.ignore_patterns("__pycache__", "*.pyc"))
            else:
                shutil.copy2(src, out / name)
        readme = (ROOT / "README.md").read_text(encoding="utf-8").replace(
            "docs/images/", f"https://raw.githubusercontent.com/{GITHUB_REPO}/main/docs/images/")
        (out / "README.md").write_text(HEADER + readme, encoding="utf-8")
        api.upload_folder(folder_path=out, repo_id=space, repo_type="space",
                          commit_message="Deploy from GitHub " + GITHUB_REPO, delete_patterns=["*"])
    host = space.replace("/", "-").replace("_", "-").lower()
    print(f"Space:  https://huggingface.co/spaces/{space}")
    print(f"App:    https://{host}.hf.space   (first build takes ~3-5 minutes)")


if __name__ == "__main__":
    main()
