import { LUMI_SERIES_SEED, LUMI_TOOL_SEEDS } from '@/lib/lumi-seed-data'

describe('approved Lumi Series base data', () => {
  it('contains the approved series entitlement', () => {
    expect(LUMI_SERIES_SEED).toMatchObject({
      code: 'LUMI_SERIES',
      slug: 'lumi-series',
      requiredEntitlementCode: 'LUMI_SERIES',
    })
  })

  it('contains exactly seven Web Apps and three Skills', () => {
    expect(LUMI_TOOL_SEEDS).toHaveLength(10)
    expect(LUMI_TOOL_SEEDS.filter((tool) => tool.type === 'WEB_APP')).toHaveLength(7)
    expect(LUMI_TOOL_SEEDS.filter((tool) => tool.type === 'SKILL')).toHaveLength(3)
  })

  it('contains only the ten approved tools', () => {
    expect(LUMI_TOOL_SEEDS.map((tool) => tool.name)).toEqual([
      'Lumi～今天去哪玩？',
      'Lumi～今天煮什麼？',
      'Lumi 今天吃哪間？',
      '肉肉減脂餐點設計師',
      '幼兒園聯絡本小幫手',
      '幼教期末評語工具',
      'Q 萌大頭貼製作助手',
      'LINE 貼圖企劃製作助手',
      'AI 商品社群銷售工作室',
      'AI 商務訊息小助理',
    ])
  })

  it('does not invent a Skill runtime URL', () => {
    for (const tool of LUMI_TOOL_SEEDS.filter((item) => item.type === 'SKILL')) {
      expect(tool.runtimeType).toBe('SKILL_RUNTIME')
      expect(tool.launchUrl).toBeNull()
    }
  })

  it('preserves the approved external Web App launch URLs', () => {
    const externalWebAppUrls = Object.fromEntries(
      LUMI_TOOL_SEEDS
        .filter((tool) => tool.runtimeType === 'EXTERNAL_WEB_APP')
        .map((tool) => [tool.slug, tool.launchUrl]),
    )

    expect(externalWebAppUrls).toEqual({
      'today-where-to-go': 'https://lumi-north-travel.yangchingyuan.chatgpt.site/',
      'what-to-cook': 'https://lumi-kitchen.yangchingyuan.chatgpt.site/',
      'where-to-eat': 'https://lumi-restaurant.ai.studio/',
      'rourou-fit-meal': 'https://rourou-fit-meal.ai.studio/',
      'kindergarten-contact-book': 'https://preschool-contact-helper-2026.yangchingyuan.chatgpt.site/',
      'kindergarten-term-comments': 'https://preschool-term-comment-helper.yangchingyuan.chatgpt.site/',
      'qmeng-avatar': 'https://qmeng-avatar.yangchingyuan.chatgpt.site/',
    })
  })

  it('keeps the Lumi Kids grouping unchanged', () => {
    expect(
      LUMI_TOOL_SEEDS
        .filter((tool) => tool.category === 'kids')
        .map((tool) => tool.slug),
    ).toEqual(['kindergarten-contact-book', 'kindergarten-term-comments'])
  })

  it('keeps qMeng in draft and unpublished', () => {
    expect(LUMI_TOOL_SEEDS.find((tool) => tool.slug === 'qmeng-avatar')).toMatchObject({
      status: 'DRAFT',
      isPublished: false,
    })
  })
})
