/**
 * @h-ai/capacitor — 相机 / 相册
 *
 * 封装 `@capacitor/camera` 插件，提供拍照与相册选择能力。
 *
 * @module capacitor-camera
 */

import type { HaiResult } from '@h-ai/core'
import type { PhotoOptions, PhotoResult } from './capacitor-types.js'
import { core } from '@h-ai/core'
import { capacitorM } from './capacitor-i18n.js'
import { HaiCapacitorError } from './capacitor-types.js'

/** 照片来源映射（内部使用） */
const SOURCE_MAP = {
  camera: 'Camera',
  photos: 'Photos',
  prompt: 'Prompt',
} as const

/** 结果类型映射（内部使用） */
const RESULT_TYPE_MAP = {
  uri: 'Uri',
  base64: 'Base64',
  dataUrl: 'DataUrl',
} as const

/**
 * 拍照或选取相册图片
 *
 * 需要安装 `@capacitor/camera` 插件。
 *
 * @param options - 照片选项
 * @returns 照片结果
 * @example
 * ```ts
 * import { capacitor } from '@h-ai/capacitor'
 *
 * const initialized = await capacitor.init()
 * if (!initialized.success) throw new Error(initialized.error.message)
 * try {
 *   const result = await capacitor.camera.takePhoto({ source: 'photos', width: 1200 })
 *   if (!result.success) throw new Error(result.error.message)
 *   void result.data
 * } finally {
 *   const closed = await capacitor.close()
 *   if (!closed.success) throw new Error(closed.error.message)
 * }
 * ```
 */
export async function takePhoto(options?: PhotoOptions): Promise<HaiResult<PhotoResult>> {
  try {
    const { Camera, CameraSource, CameraResultType } = await import('@capacitor/camera')

    const source = options?.source ?? 'prompt'
    const resultType = options?.resultType ?? 'uri'

    const photo = await Camera.getPhoto({
      quality: options?.quality ?? 90,
      source: CameraSource[SOURCE_MAP[source] as keyof typeof CameraSource],
      resultType: CameraResultType[RESULT_TYPE_MAP[resultType] as keyof typeof CameraResultType],
      width: options?.width,
      height: options?.height,
    })

    // 插件各结果字段都是可选的，仅检查调用方选中的形式。
    const data = resultType === 'base64'
      ? photo.base64String
      : resultType === 'dataUrl'
        ? photo.dataUrl
        : photo.webPath
    if (typeof data !== 'string' || !data.trim())
      return core.err(HaiCapacitorError.CAMERA_FAILED, capacitorM('capacitor_cameraFailed'))

    return core.ok({
      data,
      format: photo.format,
    })
  }
  catch (cause) {
    return core.err(
      HaiCapacitorError.CAMERA_FAILED,
      capacitorM('capacitor_cameraFailed'),
      cause,
    )
  }
}
