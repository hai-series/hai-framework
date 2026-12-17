/** ACP 交互控件和结构化字段类型，兼容原 AI 场景入口。 */
export type {
  AcpCommand,
  AcpConfigOption,
  AcpElicitationField,
  AcpElicitationRequest,
  AcpElicitationResponse,
  AcpElicitationValue,
  AcpPermissionOption,
  AcpPlanEntry,
  AcpSessionSummary,
  AcpToolStatus,
} from './components/scenes/ai/acp/acp-types.js'
export { default as AcpCommandMenu } from './components/scenes/ai/acp/AcpCommandMenu.svelte'
export { default as AcpConfigOptions } from './components/scenes/ai/acp/AcpConfigOptions.svelte'
export { default as AcpDiff } from './components/scenes/ai/acp/AcpDiff.svelte'
export { default as AcpElicitation } from './components/scenes/ai/acp/AcpElicitation.svelte'
export { default as AcpPermission } from './components/scenes/ai/acp/AcpPermission.svelte'
export { default as AcpPlan } from './components/scenes/ai/acp/AcpPlan.svelte'
export { default as AcpSessionList } from './components/scenes/ai/acp/AcpSessionList.svelte'
export { default as AcpStopButton } from './components/scenes/ai/acp/AcpStopButton.svelte'
export { default as AcpTerminal } from './components/scenes/ai/acp/AcpTerminal.svelte'
export { default as AcpThought } from './components/scenes/ai/acp/AcpThought.svelte'
export { default as AcpToolCard } from './components/scenes/ai/acp/AcpToolCard.svelte'
