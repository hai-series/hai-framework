import { reldb } from '@h-ai/reldb'
import { describe, expect, it } from 'vitest'
import {
  createPartnerLead,
  ensurePartnerTables,
  listPartnerLeads,
  PartnerAdminLoginSchema,
  PartnerLeadQuerySchema,
  PartnerLeadSchema,
} from './partner-service.js'

describe('partner-service schemas', () => {
  it('完整保存并回读 3000 字留言，拒绝超长输入', async () => {
    const payload = {
      companyName: 'Hai Enterprise',
      contactName: 'Alice',
      email: 'alice@example.com',
      phone: '13800138000',
      cooperationType: 'solution',
      budgetRange: '100k-500k',
      message: '文'.repeat(3000),
      source: 'website',
    }
    expect(PartnerLeadSchema.safeParse({ ...payload, message: `${payload.message}文` }).success).toBe(false)
    const input = PartnerLeadSchema.parse(payload)
    expect((await reldb.init({ type: 'sqlite', database: ':memory:' })).success).toBe(true)
    try {
      await ensurePartnerTables()
      expect((await createPartnerLead(input)).success).toBe(true)
      const leads = await listPartnerLeads(PartnerLeadQuerySchema.parse({}))
      expect(leads).toMatchObject({
        success: true,
        data: {
          items: [
            { message: payload.message },
          ],
        },
      })
    }
    finally {
      await reldb.close()
    }
  })

  it('rejects invalid admin login payload', () => {
    const result = PartnerAdminLoginSchema.safeParse({
      username: 'ad',
      password: '123',
    })

    expect(result.success).toBe(false)
  })

  it('normalizes query pagination defaults', () => {
    const result = PartnerLeadQuerySchema.parse({})

    expect(result.page).toBe(1)
    expect(result.pageSize).toBe(20)
    expect(result.status).toBeUndefined()
  })
})
