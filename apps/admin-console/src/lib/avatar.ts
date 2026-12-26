/** 存量 JPEG 兼容两种后缀，新上传统一生成 .jpg。 */
export const avatarExtensions = new Map([
  ['image/png', '.png'],
  ['image/jpeg', '.jpg'],
  ['image/webp', '.webp'],
  ['image/gif', '.gif'],
])

export const avatarAccept = [
  ...avatarExtensions.keys(),
].join(',')
