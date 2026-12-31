<script lang='ts'>

  import type { ChangePasswordFormData, UserProfileSubmitData } from '@h-ai/ui'
  import type { PageData } from './$types'
  import { refreshAll } from '$app/navigation'
  import { page } from '$app/state'
  import { ui } from '@h-ai/ui'

  import { avatarAccept } from '#lib/avatar.js'
  import { EMAIL_REGEX, USERNAME_REGEX } from '#lib/crud/account-rules.js'
  import * as m from '#lib/paraglide/messages.js'
  import { changeProfilePassword, updateProfile, uploadProfileAvatar } from '#lib/services/profile-api.js'

  interface Props {
    data: PageData
  }

  const { data }: Props = $props()
  const passwordSection = $derived(page.url.hash === '#password')

  // 从 IAM 配置读取密码最小长度（通过 layout server data 传递）
  const MIN_PASSWORD_LENGTH = $derived(data.iamPublicConfig?.password?.minLength ?? 8)

  /**
   * 将接口返回的 profile 结构转换为页面使用的用户模型。
   *
   * @param profile 页面加载返回的资料对象
   * @returns 页面展示与提交使用的用户模型
   */
  function toProfileUser(profile: PageData['profile']) {
    return {
      id: profile.id,
      username: profile.username,
      email: profile.email,
      displayName: profile.display_name,
      phone: profile.phone,
      avatarUrl: profile.avatar,
    }
  }

  let profileUser = $derived(toProfileUser(data.profile))

  let profileErrors = $state<Record<string, string>>({})
  let passwordErrors = $state<Record<string, string>>({})

  let profileLoading = $state(false)
  let passwordLoading = $state(false)

  /** 刷新布局和会话失败时，已提交的资料仍然有效。 */
  async function refreshAfterSave() {
    try {
      await refreshAll()
      ui.toast.success(m.common_success())
    }
    catch {
      ui.toast.warning(m.profile_saved_refresh_failed())
    }
  }

  /**
   * 服务端完成头像上传与绑定后刷新页面。
   *
   * @param file 用户选择的头像文件
   * @returns 无返回值
   */
  async function handleAvatarChange(file: File) {
    if (profileLoading) {
      return
    }

    profileLoading = true
    profileErrors = {}

    try {
      const uploadResponse = await uploadProfileAvatar(file)
      const uploadBody = await uploadResponse.json()
      if (!uploadResponse.ok || !uploadBody.success) {
        profileErrors = {
          general: ui.errorMessage(uploadBody.error, m.common_error()),
        }
        return
      }

      profileUser = { ...profileUser, avatarUrl: uploadBody.data.avatar }
      await refreshAfterSave()
    }
    catch {
      profileErrors = {
        general: m.common_network_error(),
      }
    }
    finally {
      profileLoading = false
    }
  }

  /**
   * 进行前端校验并提交资料表单。
   *
   * @param formData 资料表单数据
   * @returns 保存成功为 true；失败或忙碌时为 false，并保留编辑草稿
   */
  async function handleProfileSubmit(formData: UserProfileSubmitData): Promise<boolean> {
    if (profileLoading) {
      return false
    }

    profileLoading = true
    profileErrors = {}

    try {
      const { username, displayName, email, phone } = formData
      const response = await updateProfile({
        username,
        display_name: displayName,
        email,
        phone,
      })
      const body = await response.json()
      if (!response.ok || !body.success) {
        const field = body.error?.ext?.field
        const message = ui.errorMessage(body.error, m.common_error())
        profileErrors = field === 'username' || field === 'email' || field === 'phone'
          ? { [field]: message }
          : { general: message }
        return false
      }

      profileUser = {
        ...profileUser,
        username: body.data?.user?.username ?? '',
        email: body.data?.user?.email ?? '',
        displayName: body.data?.user?.display_name ?? '',
        phone: body.data?.user?.phone ?? '',
        avatarUrl: body.data?.user?.avatar ?? '',
      }
      await refreshAfterSave()
      return true
    }
    catch {
      profileErrors = {
        general: m.common_network_error(),
      }
      return false
    }
    finally {
      profileLoading = false
    }
  }

  /**
   * 进行前端校验并提交改密表单。
   *
   * @param formData 改密表单数据
   * @returns 无返回值
   */
  async function handlePasswordSubmit(formData: ChangePasswordFormData) {
    if (passwordLoading) {
      return
    }

    passwordLoading = true
    passwordErrors = {}

    if (!data.profile.localPasswordPending && !formData.oldPassword) {
      passwordErrors = {
        oldPassword: m.api_common_required_fields(),
      }
      passwordLoading = false
      return
    }

    if (formData.newPassword.length < MIN_PASSWORD_LENGTH) {
      passwordErrors = {
        newPassword: m.api_auth_password_too_short(),
      }
      passwordLoading = false
      return
    }

    if (formData.newPassword !== formData.confirmPassword) {
      passwordErrors = {
        confirmPassword: m.api_auth_password_mismatch(),
      }
      passwordLoading = false
      return
    }

    try {
      const result = await changeProfilePassword({
        old_password: formData.oldPassword ?? '',
        new_password: formData.newPassword,
        confirm_password: formData.confirmPassword,
      })

      if (!result.success) {
        passwordErrors = {
          general: ui.authErrorMessage(result.error),
        }
        return
      }

      ui.toast.success(m.common_success())
      if (result.data.reloginRequired && typeof window !== 'undefined') {
        window.setTimeout(() => {
          window.location.assign('/auth/login')
        }, 300)
      }
    }
    catch {
      passwordErrors = {
        general: m.common_network_error(),
      }
    }
    finally {
      passwordLoading = false
    }
  }
</script>

<svelte:head>
  <title>{passwordSection
    ? m.guide_password_title()
    : m.nav_profile()} - {m.app_title()}</title>
</svelte:head>

<!-- 两个菜单项共享页面，切换时保留尚未提交的草稿。 -->
<section class='w-full min-w-0' hidden={passwordSection} data-guide='admin-profile-form'>
  <UserProfile
    columns={2}
    user={profileUser}
    editable
    alwaysEditable
    fields={[
      'avatar',
      'username',
      'email',
      'displayName',
      'phone',
    ]}
    fieldConstraints={{
      username: {
        required: true,
        pattern: USERNAME_REGEX.source,
        validationMessage: () => m.api_auth_username_format_invalid(),
      },
      email: {
        pattern: EMAIL_REGEX.source,
        validationMessage: () => m.api_auth_email_invalid(),
      },
    }}
    errors={profileErrors}
    loading={profileLoading}
    onsubmit={handleProfileSubmit}
    {avatarAccept}
    avatarHint={m.profile_avatar_formats()}
    onavatarchange={handleAvatarChange}
  />
</section>

<section class='w-full min-w-0' hidden={!passwordSection} data-testid='profile-password-card' data-guide='admin-password'>
  <div class='mb-5 flex flex-wrap items-center gap-x-5 gap-y-1 border-b border-base-content/8 pb-4 text-sm text-base-content/70'>
    <span class='font-medium text-base-content'>{m.profile_password_rules_title()}</span>
    {#if !data.iamPublicConfig?.password}
      <span>{m.profile_password_rule_min_length({ minLength: MIN_PASSWORD_LENGTH })}</span>
    {/if}
    {#if !data.profile.localPasswordPending}
      <span>{m.profile_password_rule_not_same()}</span>
    {/if}
    <span>{m.profile_password_rule_confirm_match()}</span>
  </div>
  <ChangePasswordForm
    requireOldPassword={!data.profile.localPasswordPending}
    passwordPolicy={data.iamPublicConfig?.password}
    class='w-full sm:[&_button[type=submit]]:justify-self-start'
    loading={passwordLoading}
    errors={passwordErrors}
    minPasswordLength={MIN_PASSWORD_LENGTH}
    onsubmit={handlePasswordSubmit}
  />
</section>
