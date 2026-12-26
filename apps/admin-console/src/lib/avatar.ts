/** 头像格式与对象键后缀一一对应。 */
export const avatarExtensions = new Map([
  ['image/png', '.png'],
  ['image/jpeg', '.jpg'],
  ['image/webp', '.webp'],
  ['image/gif', '.gif'],
])

export const avatarAccept = [
  ...avatarExtensions.keys(),
].join(',')
