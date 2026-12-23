<script lang='ts'>
  import { CronExpressionBuilder, FormField, ScheduleInput, TagInput } from '../../src/lib/components/compounds/index.js'
  import { Checkbox, Radio, Rating, Switch } from '../../src/lib/components/primitives/index.js'
  import { AvatarUpload, FileUpload, ImageUpload } from '../../src/lib/components/scenes/storage/index.js'

  const { name }: { name: string } = $props()
  const sizes = [
    { value: 'xs', label: 'XS' },
    { value: 'xl', label: 'XL' },
  ]
</script>

<form>
  <FormField {name}><Checkbox checked /></FormField>
  <FormField name='visible'><Switch checked /></FormField>
  <FormField name='grade'><Rating value={3} /></FormField>
  <FormField name='size'><Radio options={sizes} value='xs' /></FormField>
  <FormField name='outerGrade'><Rating name='score' half value={2.5} /></FormField>
  <FormField name='outerSize'><Radio name='fit' options={sizes} value='xs' /></FormField>
  <FormField name='disabledCron'><CronExpressionBuilder disabled value='0 10 * * *' /></FormField>
  <FormField name='tags'><TagInput tags={['blue']} maxTags={2} /></FormField>
  <FormField name='disabledTags'><TagInput tags={['old']} disabled /></FormField>
  <FormField name='attachment'><FileUpload autoUpload={false} /></FormField>
  <FormField name='cover'><ImageUpload /></FormField>
  <FormField name='avatar'><AvatarUpload /></FormField>
  <FormField name='when'><ScheduleInput value='2030-01-02T12:01:00+08:00' /></FormField>
</form>
