/** 通过 Python 权重准备入口验证缓存，下载由本地合成文件替代。 */
import { Buffer } from 'node:buffer'
import { execFileSync, spawnSync } from 'node:child_process'
import { copyFile, mkdir, mkdtemp, readFile, rm, symlink, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { expect, it } from 'vitest'

const helperDir = fileURLToPath(new URL('../models/support/', import.meta.url))
const python = process.platform === 'win32'
  ? 'python'
  : 'python3'
const prelude = `import json, os, subprocess, sys, tempfile, time
from pathlib import Path
sys.path.insert(0, sys.argv[1])
import model_weights as weights
for key in ("HAI_MODEL_ID", "HAI_MODEL_REVISION", "HAI_MODELSCOPE_ID", "HAI_MODELSCOPE_REVISION"):
    os.environ.pop(key, None)
manifest = {"name": "qwen3-4b", "model": {
    "id": "demo/huggingface", "revision": "revision-hf",
    "modelscope": {"id": "demo/modelscope", "revision": "revision-ms"},
}}
required = ("config.json", "tokenizer.json", "tokenizer_config.json", "model.safetensors")
def write_weights(directory, data):
    for name in required:
        (directory / name).write_bytes(data)
`

function run(script: string): string {
  return execFileSync(python, [
    '-B',
    '-c',
    prelude + script,
    helperDir,
  ], {
    encoding: 'utf8',
    timeout: 15_000,
    windowsHide: true,
  })
}

it('只发布完整来源，离线拒绝旧目录并可在线恢复损坏的同修订快照', () => {
  const output = run(`downloads = []
def download(source, destination):
    downloads.append(source["revision"])
    if source["provider"] == "modelscope":
        (destination / "source-only.txt").write_text("failed primary")
        (destination / "config.json").write_text("{}")
        return
    write_weights(destination, b"complete")
weights.download_snapshot = download
with tempfile.TemporaryDirectory() as temporary:
    root = Path(temporary)
    (root / "config.json").write_text("{}")
    try:
        weights.ensure_weights(root, manifest, offline=True)
        raise AssertionError("Legacy cache without an inventory was used")
    except RuntimeError:
        assert downloads == []
    first = weights.ensure_weights(root, manifest)
    assert downloads == ["revision-ms", "revision-hf"]
    assert not (first / "source-only.txt").exists()
    assert list(first.parent.iterdir()) == [first]
    assert weights.ensure_weights(root, manifest, offline=True) == first
    assert len(downloads) == 2
    # 完成凭证必须覆盖实际推理所需的每个文件。
    receipt_path = first / weights.MARKER
    original_receipt = receipt_path.read_text()
    receipt = json.loads(original_receipt)
    receipt["files"].pop("model.safetensors")
    receipt_path.write_text(json.dumps(receipt))
    assert not weights.complete_snapshot(first, manifest["name"])
    receipt_path.write_text("invalid receipt")
    assert not weights.complete_snapshot(first, manifest["name"])
    receipt_path.write_text(original_receipt)
    (first / "model.safetensors").write_bytes(b"x")
    try:
        weights.ensure_weights(root, manifest, offline=True)
        raise AssertionError("Truncated snapshot was used offline")
    except RuntimeError:
        assert len(downloads) == 2
    second = weights.ensure_weights(root, manifest)
    assert second != first and (second / "model.safetensors").read_bytes() == b"complete"
    assert (first / "model.safetensors").read_bytes() == b"x"
    assert downloads == ["revision-ms", "revision-hf", "revision-ms", "revision-hf"]
    assert not any(path.name.startswith(".pending-") for path in first.parent.iterdir())
print("verified recovery")
`)
  expect(output).toContain('verified recovery')
})

it('两个准备进程同时得到同修订权重时不会覆盖已经发布的目录', () => {
  const worker = `${prelude}root = Path(sys.argv[2])
worker = sys.argv[3]
def download(source, destination):
    write_weights(destination, worker.encode())
    (root / (worker + ".ready")).touch()
    deadline = time.monotonic() + 10
    while not all((root / (name + ".ready")).is_file() for name in ("worker-a", "worker-b")):
        if time.monotonic() >= deadline:
            raise RuntimeError("Second preparation did not start")
        time.sleep(0.01)
weights.download_snapshot = download
print(weights.ensure_weights(root, manifest))
`
  const output = run(`worker = ${JSON.stringify(worker)}
with tempfile.TemporaryDirectory() as temporary:
    root = Path(temporary)
    workers = [
        subprocess.Popen([sys.executable, "-B", "-c", worker, sys.argv[1], temporary, name], stdout=subprocess.PIPE, text=True)
        for name in ("worker-a", "worker-b")
    ]
    try:
        results = [Path(child.communicate(timeout=12)[0].strip().splitlines()[-1]) for child in workers]
        assert all(child.returncode == 0 for child in workers)
        assert all(weights.complete_snapshot(result, manifest["name"]) for result in results)
        for result in results:
            contents = {(result / name).read_bytes() for name in required}
            assert contents in ({b"worker-a"}, {b"worker-b"})
        assert not any(path.name.startswith(".pending-") for path in results[0].parent.iterdir())
    finally:
        for child in workers:
            if child.poll() is None:
                child.kill()
            child.wait()
print("verified concurrent preparation")
`)
  expect(output).toContain('verified concurrent preparation')
})

it('打包检查拒绝坏凭证、未登记分片、删文件和截断权重', async () => {
  const models = new URL('../models/', import.meta.url)
  const temporaryRoot = fileURLToPath(new URL('../../../tmp/', import.meta.url))
  await mkdir(temporaryRoot, { recursive: true })
  const temporary = await mkdtemp(join(temporaryRoot, 'ai-weight-build-'))
  try {
    const manifestPath = new URL('images/qwen3-4b/model.json', models)
    const manifest = JSON.parse(await readFile(manifestPath, 'utf8'))
    const source = { provider: 'huggingface', id: manifest.model.id, revision: manifest.model.revision }
    const snapshot = join(temporary, '.cache', 'qwen3-4b', '.hai-weights', 'huggingface-verified')
    for (const path of ['support', 'images/qwen3-4b'])
      await mkdir(join(temporary, path), { recursive: true })
    await mkdir(snapshot, { recursive: true })
    const build = join(temporary, 'build.mjs')
    await copyFile(new URL('build.mjs', models), build)
    await copyFile(new URL('support/required-weight-files.json', models), join(temporary, 'support', 'required-weight-files.json'))
    await copyFile(manifestPath, join(temporary, 'images', 'qwen3-4b', 'model.json'))
    const files = {
      'config.json': '{}',
      'tokenizer.json': '{}',
      'tokenizer_config.json': '{}',
      'model.safetensors.index.json': JSON.stringify({
        weight_map: { first: 'model-1.safetensors', second: 'model-2.safetensors' },
      }),
      'model-1.safetensors': 'first weights',
      'model-2.safetensors': 'second weights',
    }
    await Promise.all(Object.entries(files).map(([name, data]) => writeFile(join(snapshot, name), data)))
    const sizes = Object.fromEntries(Object.entries(files).map(([name, data]) => [
      name,
      Buffer.byteLength(data),
    ]))
    const marker = join(snapshot, '.hai-model-weights.json')
    const saved = {
      version: 1,
      model: manifest.name,
      source,
      files: sizes,
    }
    const stderr = () => spawnSync(process.execPath, [
      build,
      'build',
      'qwen3-4b',
      '--bundle-model',
      '--engine',
      'invalid',
    ], {
      cwd: temporary,
      encoding: 'utf8',
      timeout: 10_000,
      env: {
        ...process.env,
        HAI_MODEL_ID: '',
        HAI_MODEL_REVISION: '',
        HAI_MODELSCOPE_ID: '',
        HAI_MODELSCOPE_REVISION: '',
      },
    }).stderr

    await writeFile(marker, JSON.stringify(saved))
    expect(stderr()).toContain('Invalid --engine: invalid')
    if (process.platform !== 'win32') {
      const other = join(temporary, 'other.json')
      await copyFile(marker, other)
      await unlink(marker)
      await symlink(other, marker)
      expect(stderr()).toContain('requires verified model weights')
      await unlink(marker)
    }
    await writeFile(marker, 'invalid inventory')
    expect(stderr()).toContain('requires verified model weights')
    await writeFile(marker, JSON.stringify({
      ...saved,
      files: {
        ...sizes,
        'model-2.safetensors': undefined,
      },
    }))
    expect(stderr()).toContain('requires verified model weights')
    await writeFile(marker, JSON.stringify(saved))
    await writeFile(join(snapshot, 'model-2.safetensors'), 'truncated')
    expect(stderr()).toContain('requires verified model weights')
    await unlink(join(snapshot, 'model-2.safetensors'))
    expect(stderr()).toContain('requires verified model weights')
  }
  finally {
    await rm(temporary, { recursive: true, force: true })
  }
})
