"""下载、发布和校验各模型的固定权重快照。"""

import json
import os
import tempfile
import uuid
from pathlib import Path, PurePosixPath

MARKER = ".hai-model-weights.json"
SNAPSHOTS = ".hai-weights"
REQUIRED_FILES = json.loads(Path(__file__).with_name("required-weight-files.json").read_text(encoding="utf-8"))


def load_manifest(path: Path) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))


def model_sources(manifest: dict, use_modelscope: bool = True) -> list[dict]:
    model = manifest["model"]
    scope = model.get("modelscope", {})
    sources = [{
        "provider": "huggingface",
        "id": os.environ.get("HAI_MODEL_ID") or model["id"],
        "revision": os.environ.get("HAI_MODEL_REVISION") or model["revision"],
    }]
    if use_modelscope and scope:
        sources.insert(0, {
            "provider": "modelscope",
            "id": os.environ.get("HAI_MODELSCOPE_ID") or scope["id"],
            "revision": os.environ.get("HAI_MODELSCOPE_REVISION") or scope["revision"],
        })
    return sources


def checked_relative(name: str) -> PurePosixPath:
    if not name or "\\" in name or ":" in name or any(part in ("", ".", "..") for part in name.split("/")):
        raise ValueError("Invalid weight filename")
    return PurePosixPath(name)


def checked_file(root: Path, name: str) -> Path:
    path = root
    for part in checked_relative(name).parts:
        path = path / part
        if path.is_symlink():
            raise ValueError("Symlinks are not supported in weight snapshots")
    if not path.is_file():
        raise ValueError("Weight inventory file is missing")
    return path


def verify_model_files(root: Path, model: str) -> list[str]:
    rules = REQUIRED_FILES[model]
    required = list(rules["files"])
    for prefix in rules["safetensorsDirectories"]:
        index_name = f"{prefix}model.safetensors.index.json"
        if (root / index_name).is_file():
            index = json.loads(checked_file(root, index_name).read_text(encoding="utf-8"))
            shards = index.get("weight_map", {})
            if not isinstance(shards, dict) or not shards or not all(isinstance(name, str) for name in shards.values()):
                raise ValueError("Safetensors index contains no weights")
            required.append(index_name)
            required.extend(f"{prefix}{name}" for name in set(shards.values()))
        else:
            required.append(f"{prefix}model.safetensors")
    for name in required:
        if checked_file(root, name).stat().st_size <= 0:
            raise ValueError("Required model file is empty")
    return required


def complete_snapshot(path: Path, model: str, source: dict | None = None) -> bool:
    try:
        if path.is_symlink():
            return False
        marker = json.loads(checked_file(path, MARKER).read_text(encoding="utf-8"))
        if type(marker["version"]) is not int or marker["version"] != 1 or marker["model"] != model:
            return False
        actual = marker["source"]
        if actual["provider"] not in ("huggingface", "modelscope") or not actual["id"] or not actual["revision"]:
            return False
        if source is not None and actual != source:
            return False
        files = marker["files"]
        if not files or any(type(size) is not int or checked_file(path, name).stat().st_size != size for name, size in files.items()):
            return False
        return all(name in files for name in verify_model_files(path, model))
    except (AttributeError, KeyError, OSError, TypeError, ValueError):
        return False


def find_snapshot(cache: Path, model: str, sources: list[dict]) -> Path | None:
    if cache.is_symlink() or not cache.is_dir():
        return None
    candidates = sorted(cache.iterdir())
    for source in sources:
        for path in candidates:
            if path.name.startswith(source["provider"] + "-") and complete_snapshot(path, model, source):
                return path
    return None


def download_snapshot(source: dict, destination: Path) -> None:
    if source["provider"] == "modelscope":
        from modelscope.hub.snapshot_download import snapshot_download

        snapshot_download(source["id"], revision=source["revision"], local_dir=str(destination))
    else:
        os.environ.setdefault("HF_ENDPOINT", "https://hf-mirror.com")
        from huggingface_hub import snapshot_download

        snapshot_download(repo_id=source["id"], revision=source["revision"], local_dir=str(destination))


def publish_snapshot(cache: Path, model: str, source: dict) -> Path:
    with tempfile.TemporaryDirectory(prefix=".pending-", dir=cache) as pending:
        staged = Path(pending) / "weights"
        staged.mkdir()
        download_snapshot(source, staged)
        verify_model_files(staged, model)
        files = {}
        for path in staged.rglob("*"):
            if path.is_symlink():
                raise ValueError("Symlinks are not supported in weight snapshots")
            if path.is_file():
                name = path.relative_to(staged).as_posix()
                checked_relative(name)
                if name == MARKER:
                    raise ValueError("The download contains a reserved weight inventory file")
                files[name] = path.stat().st_size
        (staged / MARKER).write_text(json.dumps({
            "version": 1, "model": model, "source": source, "files": files,
        }), encoding="utf-8")
        # 发布前完成的其他进程可直接复用。即使同时发布，目录始终只包含单一来源。
        existing = find_snapshot(cache, model, [source])
        if existing is not None:
            return existing
        published = cache / f"{source['provider']}-{uuid.uuid4().hex}"
        staged.rename(published)
        return published


def ensure_weights(root: Path, manifest: dict, *, use_modelscope: bool = True, offline: bool = False) -> Path:
    model = manifest["name"]
    if complete_snapshot(root, model):
        return root
    sources = model_sources(manifest, use_modelscope)
    cache = root / SNAPSHOTS
    prepared = find_snapshot(cache, model, sources)
    if prepared is not None:
        return prepared
    if offline:
        raise RuntimeError(f"Bundled model weights are incomplete: {root}")
    if root.is_symlink() or cache.is_symlink():
        raise ValueError("Invalid model weight cache directory")
    cache.mkdir(parents=True, exist_ok=True)
    for source in sources:
        try:
            print(f"[weights] downloading {source['provider']} {source['id']} at {source['revision']}")
            return publish_snapshot(cache, model, source)
        except Exception as error:  # noqa: BLE001 - 主来源失败后使用独立的后备目录
            if source == sources[-1]:
                raise
            print(f"[weights] {source['provider']} failed ({type(error).__name__}); trying the fallback source")
    raise RuntimeError("No model weight source is configured")


def prepare_model(path: Path) -> None:
    manifest = load_manifest(path)
    output = Path(os.environ.get("HAI_MODEL_OUTPUT_DIR") or path.parents[2] / ".cache" / manifest["name"])
    prepared = ensure_weights(output, manifest, offline=os.environ.get("HF_HUB_OFFLINE") == "1")
    print(f"[prepare] Done: {prepared}")
