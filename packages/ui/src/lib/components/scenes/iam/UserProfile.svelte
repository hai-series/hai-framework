<!--
  @component UserProfile
  =============================================================================
  @h-ai/ui - UserProfile 组件
  =============================================================================
  用户个人信息展示/编辑组件

  使用 Svelte 5 Runes ($props, $state, $derived)
  使用 primitives/compounds 组件：Input, Button, Textarea, Avatar, Alert
  =============================================================================

  @example
  ```ts
  import { mount, unmount } from 'svelte'
  import type { ComponentProps } from 'svelte'
  import { UserProfile } from '@h-ai/ui'
  const props: ComponentProps<typeof UserProfile> = { user: { id: 'u1', username: 'ada', email: 'ada@example.com' }, fields: ['username', 'email'], editable: true }
  const component = mount(UserProfile, { target: document.body, props })
  await unmount(component)
  ```
-->
<script lang='ts'>
  import type { DataAttributes } from '../../../types.js'
  import type { UserProfileField, UserProfileProps, UserProfileSubmitData } from '../types.js'
  import { tick, untrack } from 'svelte'
  import { uiM } from '../../../messages.js'
  import { toast, useToastFeedback } from '../../../toast.svelte.js'
  import { cn, getDataAttributes } from '../../../utils.js'
  import FormField from '../../compounds/FormField.svelte'
  import FormLayout from '../../compounds/FormLayout.svelte'
  import Avatar from '../../primitives/Avatar.svelte'
  import BareInput from '../../primitives/BareInput.svelte'
  import Button from '../../primitives/Button.svelte'
  import Input from '../../primitives/Input.svelte'
  import Textarea from '../../primitives/Textarea.svelte'

  const {
    user,
    editable = false,
    alwaysEditable = false,
    loading = false,
    columns = 1,
    labelPosition = 'top',
    labelWidth = '8rem',
    fields = [
      'avatar',
      'username',
      'email',
      'displayName',
      'phone',
    ],
    fieldConstraints = {},
    avatarUploadUrl,
    avatarAccept = 'image/*',
    avatarHint,
    class: className = '',
    errors = {},
    onsubmit,
    onavatarchange,
    ...restProps
  }: UserProfileProps & DataAttributes = $props()

  const dataAttributes = $derived(getDataAttributes(restProps))
  const avatarInputId = $props.id()
  let editMode = $state(false)
  let submitting = $state(false)
  const busy = $derived(loading || submitting)
  function readProfile(): Required<UserProfileSubmitData> {
    return {
      username: user?.username || '',
      email: user?.email || '',
      displayName: user?.displayName || user?.nickname || '',
      phone: user?.phone || '',
      bio: user?.bio || '',
    }
  }

  let baseline = untrack(readProfile)
  let identity = untrack(() => user?.id ?? user?.username)
  let formData = $state<Required<UserProfileSubmitData>>({ ...baseline })

  /** 保存时去掉首尾空白，刷新草稿也按相同的值判断是否已编辑。 */
  function changedValue(value: string, previous: string) {
    const normalized = value.trim()
    return normalized === previous.trim()
      ? undefined
      : normalized
  }

  // 头像或偏好刷新只同步未编辑的字段。切换账号时不得带入旧账号的草稿。
  $effect(() => {
    const next = readProfile()
    const nextIdentity = user?.id ?? user?.username
    const draft = untrack(() => ({ ...formData }))
    for (const key of Object.keys(next) as (keyof UserProfileSubmitData)[]) {
      if (!user || nextIdentity !== identity || changedValue(draft[key], baseline[key]) === undefined)
        draft[key] = next[key]
    }
    identity = nextIdentity
    baseline = next
    formData = draft
  })

  const containerClass = $derived(
    cn(
      'user-profile',
      className,
    ),
  )

  // 获取字段标签
  function getFieldLabel(field: UserProfileField): string {
    const labelMap: Record<UserProfileField, () => string> = {
      avatar: () => uiM('user_profile_avatar'),
      username: () => uiM('user_profile_username'),
      email: () => uiM('user_profile_email'),
      nickname: () => uiM('user_profile_nickname'),
      displayName: () => uiM('user_profile_display_name'),
      phone: () => uiM('user_profile_phone'),
      bio: () => uiM('user_profile_bio'),
    }
    return labelMap[field]?.() || field
  }

  /**
   * 将展示字段名映射为提交数据字段名。
   *
   * @param field 展示字段名
   * @returns 提交数据中的字段名
   */
  function getModelKey(field: UserProfileField): keyof UserProfileSubmitData {
    if (field === 'nickname' || field === 'displayName') {
      return 'displayName'
    }
    if (field === 'email') {
      return 'email'
    }
    if (field === 'phone') {
      return 'phone'
    }
    if (field === 'bio') {
      return 'bio'
    }
    return 'username'
  }

  /**
   * 进入编辑态（仅 alwaysEditable=false 时生效）。
   */
  function startEdit() {
    editMode = true
  }

  /**
   * 退出编辑态，并使用当前用户数据重置表单。
   */
  function cancelEdit() {
    editMode = false
    formData = { ...baseline }
  }

  /**
   * 提交资料数据，成功后退出编辑态。
   *
   * @param e 表单提交事件
   * @returns 无返回值
   */
  async function handleSubmit(e: SubmitEvent & { currentTarget: HTMLFormElement }) {
    e.preventDefault()
    if (busy)
      return

    const changes: UserProfileSubmitData = {}
    for (const field of fields) {
      if (field === 'avatar')
        continue
      const key = getModelKey(field)
      const value = changedValue(formData[key], baseline[key])
      if (value === undefined)
        continue
      // 只对将要提交的控件执行原生校验，避免历史值阻塞无关字段的保存。
      const control = e.currentTarget.elements.namedItem(key)
      if ((control instanceof HTMLInputElement || control instanceof HTMLTextAreaElement) && !control.reportValidity())
        return
      changes[key] = value
    }
    if (!Object.keys(changes).length) {
      cancelEdit()
      return
    }

    submitting = true
    try {
      const previous = baseline
      const saved = await onsubmit?.(changes)
      await tick()
      if (saved === true) {
        // 优先采用宿主回填的规范化数据，未回填时只接受刚提交的字段。
        if (previous === baseline) {
          baseline = {
            ...baseline,
            ...changes,
          }
        }
        cancelEdit()
      }
    }
    catch {
      // 回调抛错时保留草稿，统一用 Toast 提供可重试的失败说明。
      toast.error(uiM('crud_submit_failed'))
    }
    finally {
      submitting = false
    }
  }

  /**
   * 将选中的头像文件透传给父组件回调。
   *
   * @param e 文件输入事件
   */
  function handleAvatarChange(e: Event & { currentTarget: HTMLInputElement }) {
    const file = e.currentTarget.files?.[0]
    if (file) {
      if (avatarUploadUrl !== undefined)
        onavatarchange?.(file, avatarUploadUrl)
      else
        onavatarchange?.(file)
      e.currentTarget.value = ''
    }
  }
  useToastFeedback(() => errors.general)
  useToastFeedback(() => errors.avatar)
</script>

<div {...dataAttributes} class={containerClass}>
  <form novalidate onsubmit={handleSubmit}>
    <FormLayout {columns} {labelPosition} {labelWidth}>
      {#each fields as field (field)}
        {const modelKey = $derived(getModelKey(field))}
        {#if field === 'avatar'}
          <!-- 头像 -->
          <div class='flex flex-wrap items-center gap-4 border-b border-base-content/8 pb-5'>
            <Avatar
              src={user?.avatarUrl ?? user?.avatar}
              alt={uiM('user_profile_avatar')}
              name={user?.displayName || user?.nickname || user?.username}
              size='lg'
              class='shadow-sm'
            />
            {#if editable && (editMode || alwaysEditable)}
              <div class='min-w-0 flex-1 basis-48'>
                <BareInput
                  id={avatarInputId}
                  type='file'
                  class='hidden'
                  accept={avatarAccept}
                  disabled={busy}
                  onchange={handleAvatarChange}
                />
                <Button type='button' variant='outline' size='sm' disabled={busy} onclick={() => document.getElementById(avatarInputId)?.click()}>{uiM('user_profile_upload_avatar')}</Button>
                {#if !errors.avatar}
                  <p class='text-xs text-base-content/60 mt-1'>{avatarHint ?? uiM('user_profile_avatar_hint')}</p>
                {/if}
              </div>
            {/if}
          </div>
        {:else}
          <!-- 其他字段 -->
          <FormField label={getFieldLabel(field)} required={fieldConstraints[field]?.required} colSpan={field === 'bio'
            ? 2
            : 'auto'}>
            {#if editable && (editMode || alwaysEditable)}
              {#if field === 'bio'}
                <Textarea
                  {...fieldConstraints[field]}
                  name={modelKey}
                  rows={3}
                  bind:value={formData[modelKey]}
                  disabled={busy}
                  error={errors[field]}
                />
              {:else}
                <Input
                  {...fieldConstraints[field]}
                  type={field === 'email'
                    ? 'email'
                    : field === 'phone'
                    ? 'tel'
                    : 'text'}
                  name={modelKey}
                  bind:value={formData[modelKey]}
                  disabled={busy}
                  error={errors[field]}
                />
              {/if}
            {:else}
              <p class='py-2 px-1 text-base-content'>
                {formData[modelKey] || '-'}
              </p>
            {/if}
          </FormField>
        {/if}
      {/each}

      <!-- 通用错误 -->

      <!-- 操作按钮 -->
      {#if editable}
        <div class='flex gap-2 pt-4'>
          {#if editMode || alwaysEditable}
            <Button
              type='submit'
              variant='primary'
              loading={busy}
              disabled={busy}
            >
              {uiM('user_profile_save')}
            </Button>
            <Button
              type='button'
              variant='ghost'
              onclick={cancelEdit}
              disabled={busy}
            >
              {uiM('user_profile_cancel')}
            </Button>
          {/if}
          {#if !editMode && !alwaysEditable}
            <Button
              type='button'
              variant='outline'
              onclick={startEdit}
            >
              {uiM('user_profile_edit')}
            </Button>
          {/if}
        </div>
      {/if}
    </FormLayout>
  </form>
</div>
