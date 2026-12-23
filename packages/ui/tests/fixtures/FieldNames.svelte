<script lang='ts'>
  import { FormField, ScheduleInput } from '../../src/lib/components/compounds/index.js'
  import { Checkbox, Radio, Rating, Switch } from '../../src/lib/components/primitives/index.js'

  const { name }: { name: string } = $props()
</script>

<form>
  <FormField {name}><Checkbox checked /></FormField>
  <FormField name='visible'><Switch checked /></FormField>
  <FormField name='grade'><Rating value={3} /></FormField>
  <FormField name='size'><Radio options={[
    { value: 'xs', label: 'XS' },
  ]} value='xs' /></FormField>
  <FormField name='when'><ScheduleInput value='2030-01-02T12:01:00+08:00' /></FormField>
</form>
