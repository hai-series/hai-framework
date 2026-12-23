import type { ArtifactDocument, ArtifactSaveRequest, ArtifactSaveResponse, ArtifactSummary } from '@h-ai/ui'

/** 示例仅在当前组件内保留修改，重置场景即丢弃。 */
export function createArtifacts(items: readonly ArtifactSummary[], content: Record<string, string>) {
  const documents = new Map<string, ArtifactDocument>(
    items.map(item => [
      item.id,
      { ...item, content: content[item.id] ?? '' },
    ]),
  )
  async function onread(id: string) {
    const item = documents.get(id)
    if (!item)
      throw new RangeError('Unknown sample document')
    return item
  }
  async function onsave({ id, baseVersion, content }: ArtifactSaveRequest): Promise<ArtifactSaveResponse> {
    const item = documents.get(id)
    if (!item || item.version !== baseVersion || !item.editable)
      return { status: 'conflict', currentVersion: item?.version ?? 0 }
    const document = { ...item, content, version: baseVersion + 1 }
    documents.set(id, document)
    return { status: 'saved', document }
  }
  return { onread, onsave }
}
