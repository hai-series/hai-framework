/**
 * 合法 SQL 标识符正则
 *
 * 仅允许字母、数字、下划线，且必须以字母或下划线开头。
 * 本层限制 128 字符；具体数据库可能有更短上限，仍需遵守其标识符规则。
 * @example 模块内部上下文
 * ```ts
 * const valid = VALID_IDENTIFIER_RE.test('orders')
 * ```
 */
export const VALID_IDENTIFIER_RE = /^[a-z_]\w{0,127}$/i
